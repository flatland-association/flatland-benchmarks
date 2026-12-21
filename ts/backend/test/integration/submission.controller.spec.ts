import { SubmissionRow } from '@common/interfaces'
import { StripId } from '@common/utility-types'
import { StatusCodes } from 'http-status-codes'
import { MockInstance } from 'vitest'
import { Controller } from '../../src/app/features/controller/controller.mjs'
import { SUBMITTER_ONLY_FIELDS } from '../../src/app/features/controller/submission-access.mjs'
import { SubmissionController } from '../../src/app/features/controller/submission.controller.mjs'
import { Logger } from '../../src/app/features/logger/logger.mjs'
import { CeleryService, TaskNotConfirmedError } from '../../src/app/features/services/celery-client-service.mjs'
import { SqlService } from '../../src/app/features/services/sql-service.mjs'
import { traceSubmissions } from '../../src/app/features/telemetry/telemetry.mjs'
import {
  assertApiResponse,
  ControllerTestAdapter,
  setupControllerTestEnvironment,
  testAdminJwt,
  testNoRoleJwt,
  testOtherUserJwt,
  testUserJwt,
} from '../controller.test-adapter.mjs'
import { getTestConfig } from './setup.mjs'

Logger.setOptions({ '--log-level': 'OFF' })

// as if the backend ran with OpenTelemetry (src/instrumentation/instrumentation.mts): the handlers then look up the
// suite and mark the span, which is checked through the mocked traceSubmissions
vi.mock('../../src/app/features/telemetry/telemetry.mjs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/app/features/telemetry/telemetry.mjs')>()),
  isTracing: () => true,
  traceSubmissions: vi.fn(),
}))

const testSubmission: StripId<SubmissionRow> = {
  benchmark_id: '20ccc7c1-034c-4880-8946-bffc3fed1359',
  test_ids: ['557d9a00-7e6d-410b-9bca-a017ca7fe3aa'],
  name: 'test',
  submission_data_url: 'none',
}

const testSubmissionWithTags: StripId<SubmissionRow> = {
  benchmark_id: '20ccc7c1-034c-4880-8946-bffc3fed1359',
  test_ids: ['557d9a00-7e6d-410b-9bca-a017ca7fe3aa'],
  name: 'test',
  submission_data_url: 'none',
  tags: 'ml',
}

// an admin who did not submit the test submissions (testAdminJwt shares testUserJwt's sub)
const testOtherAdminJwt = { ...testAdminJwt, sub: '00000000-0000-0000-0000-000000000003' }

function expectSubmitterOnlyFieldsRedacted(submission: SubmissionRow | undefined) {
  expect(submission).toBeDefined()
  for (const field of SUBMITTER_ONLY_FIELDS) {
    expect(submission?.[field], field).toBeNull()
  }
}

const testQueue = 'blabla' // Set in ts\backend\src\migration\data\V8.1__override_queue.sql

// one of the two scenarios of test 557d9a00-... (ts\backend\src\migration\data\V3.1__new_demo_data.sql)
const testScenarioId = '1ae61e4f-201b-4e97-a399-5c33fb75c57e'

const testRestrictedSubmission: StripId<SubmissionRow> = {
  ...testSubmission,
  scenario_ids: { [testSubmission.test_ids[0]]: [testScenarioId] },
}

describe.sequential('Submission controller', () => {
  let controller: ControllerTestAdapter
  let submissionUuid: string
  let restrictedSubmissionUuid: string
  let celeryMock: MockInstance

  beforeAll(async () => {
    const testConfig = await getTestConfig()
    setupControllerTestEnvironment(testConfig)
    controller = new ControllerTestAdapter(SubmissionController, testConfig)
    // don't publish to the broker: the tests check what is sent, CeleryService's own tests check the sending
    celeryMock = vi.spyOn(CeleryService.prototype, 'sendTask').mockResolvedValue(undefined)
  })

  afterAll(() => {
    celeryMock.mockReset()
  })

  test('should reject post submissions from unauthorized users', async () => {
    const res = await controller.testPost('/submissions', { body: testSubmission })
    assertApiResponse(res, 401)
  })

  test('should reject post submission with missing required properties', async () => {
    const faultySubmission = structuredClone(testSubmission)
    faultySubmission.benchmark_id = ''
    const res = await controller.testPost('/submissions', { body: faultySubmission }, testUserJwt)
    assertApiResponse(res, StatusCodes.BAD_REQUEST)
  })

  test('should reject post submission with invalid link (inexistent benchmark)', async () => {
    const faultySubmission = structuredClone(testSubmission)
    // using test_id as benchmark_id
    faultySubmission.benchmark_id = '557d9a00-7e6d-410b-9bca-a017ca7fe3aa'
    const res = await controller.testPost('/submissions', { body: faultySubmission }, testUserJwt)
    assertApiResponse(res, StatusCodes.BAD_REQUEST)
  })

  test('should reject post submission with invalid link (inexistent test)', async () => {
    const faultySubmission = structuredClone(testSubmission)
    // using benchmark_id as test_id
    faultySubmission.test_ids = ['20ccc7c1-034c-4880-8946-bffc3fed1359']
    const res = await controller.testPost('/submissions', { body: faultySubmission }, testUserJwt)
    assertApiResponse(res, StatusCodes.BAD_REQUEST)
  })

  test('should reject post submission with invalid link (test not in benchmark)', async () => {
    const faultySubmission = structuredClone(testSubmission)
    // using test_id from ts\backend\src\migration\data\V4.1__ai4realnet_example.sql
    faultySubmission.test_ids = ['aeabd5b9-4e86-4c7a-859f-a32ff1be5516']
    const res = await controller.testPost('/submissions', { body: faultySubmission }, testUserJwt)
    assertApiResponse(res, StatusCodes.BAD_REQUEST)
  })

  test('should allow post submissions', async () => {
    const res = await controller.testPost('/submissions', { body: testSubmission }, testUserJwt)
    assertApiResponse(res)
    submissionUuid = res.body.body.id
    // Asserting this after setting submissionUuid, otherwise failing this would
    // cause other tests relying on it to fail too:
    expect(celeryMock).toHaveBeenCalledWith(
      testQueue,
      expect.objectContaining({
        submission_data_url: testSubmission.submission_data_url,
        tests: testSubmission.test_ids,
      }),
      expect.anything(),
    )
  })

  test('should allow post submissions with skipping enqueuing message', async () => {
    // Vitest 4's vi.spyOn returns the existing mock (with prior call history) if already spied,
    // so re-spying here would not reset the count from the previous test; clear it explicitly instead.
    celeryMock.mockClear()
    const res = await controller.testPost('/submissions/skip_enqueue', { body: testSubmission }, testUserJwt)
    assertApiResponse(res)
    submissionUuid = res.body.body.id
    expect(celeryMock).toHaveBeenCalledTimes(0)
  })

  test('should mark the span with the submission, its benchmark and its suite', async () => {
    vi.mocked(traceSubmissions).mockClear()
    for (const path of ['/submissions', '/submissions/skip_enqueue'] as const) {
      const res = await controller.testPost(path, { body: testSubmission }, testUserJwt)
      assertApiResponse(res)
      // the suite holding the benchmark (ts/backend/src/migration/data/V13.5__demo_data_suite.sql)
      expect(traceSubmissions).toHaveBeenCalledWith(res.body.body.id, {
        benchmarkId: testSubmission.benchmark_id,
        suiteId: '845e4cff-cf74-4382-9829-0facf11c5794',
      })
    }
  })

  test('should allow post submissions with tags', async () => {
    const res = await controller.testPost('/submissions', { body: testSubmissionWithTags }, testUserJwt)
    assertApiResponse(res)
    submissionUuid = res.body.body.id
    // Asserting this after setting submissionUuid, otherwise failing this would
    // cause other tests relying on it to fail too:
    expect(celeryMock).toHaveBeenCalledWith(
      testQueue,
      expect.objectContaining({
        submission_data_url: testSubmission.submission_data_url,
        tests: testSubmission.test_ids,
      }),
      expect.anything(),
    )

    const resSubmissions = await controller.testGet(
      '/submissions/:submission_ids',
      {
        params: { submission_ids: res.body.body.id },
      },
      testUserJwt,
    )
    assertApiResponse(resSubmissions)
    expect(resSubmissions.body.body.at(0)?.tags).toBe('ml')
  })

  test('should reject scenario restriction from non-admin', async () => {
    const res = await controller.testPost('/submissions', { body: testRestrictedSubmission }, testUserJwt)
    assertApiResponse(res, StatusCodes.FORBIDDEN)
  })

  test.each([
    ['test not in test_ids', { 'aeabd5b9-4e86-4c7a-859f-a32ff1be5516': [testScenarioId] }],
    ['scenario not in test', { [testSubmission.test_ids[0]]: ['20ccc7c1-034c-4880-8946-bffc3fed1359'] }],
    ['empty scenario list', { [testSubmission.test_ids[0]]: [] }],
    ['duplicate scenario', { [testSubmission.test_ids[0]]: [testScenarioId, testScenarioId] }],
    ['empty object', {} as Record<string, string[]>],
    ['array', [] as unknown as Record<string, string[]>],
  ])('should reject invalid scenario restriction (%s)', async (_, scenario_ids) => {
    const res = await controller.testPost(
      '/submissions',
      { body: { ...testRestrictedSubmission, scenario_ids } },
      testAdminJwt,
    )
    assertApiResponse(res, StatusCodes.BAD_REQUEST)
  })

  test.each([
    ['false', false],
    ['empty string', ''],
  ])('should reject a falsy scenario restriction from non-admin (%s)', async (_, scenario_ids) => {
    const res = await controller.testPost(
      '/submissions',
      { body: { ...testSubmission, scenario_ids } as unknown as typeof testSubmission },
      testUserJwt,
    )
    assertApiResponse(res, StatusCodes.BAD_REQUEST)
  })

  test('should allow scenario restriction from admin, store it and send it', async () => {
    celeryMock.mockClear()
    const res = await controller.testPost('/submissions', { body: testRestrictedSubmission }, testAdminJwt)
    assertApiResponse(res)
    restrictedSubmissionUuid = res.body.body.id
    expect(celeryMock).toHaveBeenCalledWith(
      testQueue,
      expect.objectContaining({ scenario_ids: testRestrictedSubmission.scenario_ids }),
      expect.anything(),
    )
    const resSubmissions = await controller.testGet(
      '/submissions/:submission_ids',
      { params: { submission_ids: res.body.body.id } },
      testAdminJwt,
    )
    assertApiResponse(resSubmissions)
    expect(resSubmissions.body.body.at(0)?.scenario_ids).toEqual(testRestrictedSubmission.scenario_ids)
  })

  test('should deny publishing a restricted submission, also for admin', async ({ skip }) => {
    if (!restrictedSubmissionUuid) skip()
    const res = await controller.testPatch(
      '/submissions/:submission_ids',
      { params: { submission_ids: restrictedSubmissionUuid }, body: { published: true } },
      testAdminJwt,
    )
    assertApiResponse(res, StatusCodes.BAD_REQUEST)
  })

  test('should allow scenario restriction with skipping enqueuing message', async () => {
    const res = await controller.testPost('/submissions/skip_enqueue', { body: testRestrictedSubmission }, testAdminJwt)
    assertApiResponse(res)
  })

  test('should neither store nor send a restriction when not given', async () => {
    celeryMock.mockClear()
    const res = await controller.testPost('/submissions', { body: testSubmission }, testAdminJwt)
    assertApiResponse(res)
    expect(celeryMock.mock.calls.at(0)?.[1]).not.toHaveProperty('scenario_ids')
    const resSubmissions = await controller.testGet(
      '/submissions/:submission_ids',
      { params: { submission_ids: res.body.body.id } },
      testAdminJwt,
    )
    assertApiResponse(resSubmissions)
    expect(resSubmissions.body.body.at(0)?.scenario_ids).toBeNull()
  })

  test('should answer 503 and mark the submission failed when its task cannot be queued', async () => {
    celeryMock.mockRejectedValueOnce(new Error('broker unreachable'))
    const res = await controller.testPost('/submissions', { body: testSubmission }, testAdminJwt)
    expect(res.status).toBe(503)
    const id = res.body?.body?.id
    expect(id).toBeTruthy()
    // the submission is kept, with the reason as its newest status
    const resStatuses = await controller.testGet(
      '/submissions/:submission_ids/statuses',
      { params: { submission_ids: id! } },
      testAdminJwt,
    )
    assertApiResponse(resStatuses)
    expect(resStatuses.body.body.at(0)).toMatchObject({
      status: 'FAILURE',
      message: 'Could not queue the evaluation; please try again later.',
    })
    expect(resStatuses.body.body.at(1)).toMatchObject({ status: 'SUBMITTED' })
  })

  test('should ask to check the submission when the broker may have taken its task', async () => {
    celeryMock.mockRejectedValueOnce(new TaskNotConfirmedError('no confirm'))
    const res = await controller.testPost('/submissions', { body: testSubmission }, testAdminJwt)
    expect(res.status).toBe(503)
    const resStatuses = await controller.testGet(
      '/submissions/:submission_ids/statuses',
      { params: { submission_ids: res.body!.body!.id } },
      testAdminJwt,
    )
    assertApiResponse(resStatuses)
    expect(resStatuses.body.body.at(0)).toMatchObject({
      status: 'FAILURE',
      message:
        'Could not confirm that the evaluation was queued; please check this submission before submitting again.',
    })
  })

  test('should answer 503 with the ID also when the failure status cannot be stored', async () => {
    celeryMock.mockRejectedValueOnce(new Error('broker unreachable'))
    // the database refuses only the FAILURE status
    const sql = SqlService.getInstance()
    const query = sql.query.bind(sql)
    const querySpy = vi
      .spyOn(sql, 'query')
      .mockImplementation(((strings: TemplateStringsArray, ...params: unknown[]) =>
        strings.join('').includes("'FAILURE'")
          ? Promise.reject(new Error('database unreachable'))
          : query(strings, ...(params as never[]))) as typeof sql.query)
    try {
      const res = await controller.testPost('/submissions', { body: testSubmission }, testAdminJwt)
      expect(res.status).toBe(503)
      expect(res.body?.body?.id).toBeTruthy()
    } finally {
      querySpy.mockRestore()
    }
  })
  test.each(['/submissions', '/submissions/skip_enqueue'] as const)(
    'should answer 500 once and send no task when %s stores no ID',
    async (endpoint) => {
      // the insert returns no row
      const sql = SqlService.getInstance()
      const transactionSpy = vi.spyOn(sql, 'transaction').mockImplementation(async (transactions) => {
        await transactions({ query: async () => [], fragment: undefined } as unknown as Parameters<
          typeof transactions
        >[0])
      })
      // a handler that went on after the transaction would read the tests (queued) or answer again (skip_enqueue)
      // in the same run of microtasks, so before the client gets the response: no timer needed
      const querySpy = vi.spyOn(sql, 'query')
      const respondSpy = vi.spyOn(Controller.prototype, 'respond')
      celeryMock.mockClear()
      try {
        const res = await controller.testPost(endpoint, { body: testSubmission }, testAdminJwt)
        expect(res.status).toBe(500)
        expect(res.body).toMatchObject({ error: { text: 'could not insert submission' } })
        expect(querySpy.mock.calls.filter(([strings]) => strings.join('').includes('FROM tests'))).toEqual([])
        expect(respondSpy).not.toHaveBeenCalled()
        expect(celeryMock).not.toHaveBeenCalled()
      } finally {
        transactionSpy.mockRestore()
        querySpy.mockRestore()
        respondSpy.mockRestore()
      }
    },
  )

  // data set in
  // - ts\backend\src\migration\data\V4.1__ai4realnet_example.sql
  // - ts\backend\src\migration\data\V5.2__publishable_submission.sql
  test('should list published submissions (no user)', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testGet('/submissions', {})
    assertApiResponse(res)
    const submissionIds = res.body.body.map((s) => s.id)
    // Have faith that if one published is contained and one unpublished not
    // contained the controller is sufficiently tested
    expect(submissionIds).toContain('cd4d44bc-d40e-4173-bccb-f04e0be1b2ae')
    expect(submissionIds).not.toContain('06ad18b5-e697-4684-aa7b-76b5c82c4307')
  })

  // data set in
  // - ts/backend/src/migration/data/V4.1__ai4realnet_example.sql
  test('should list submissions for benchmark', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testGet('/submissions', {
      query: { benchmark_ids: '1df5f920-ed2c-4873-957b-723b4b5d81b1' },
    })
    assertApiResponse(res)
    const submissionIds = res.body.body.map((s) => s.id)
    expect(submissionIds).toContain('a8bb32be-a596-4636-898d-7e1fe7c7492d')
  })

  // data set in
  // - ts/backend/src/migration/data/V18.7__competition_submissions.sql
  test('should list all submissions for benchmark if admin', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testGet(
      '/submissions/all',
      {
        query: { benchmark_ids: 'c85d5fc2-15da-4a62-8e14-28d1261c29bd' },
      },
      testAdminJwt,
    )
    assertApiResponse(res)
    const submissionIds = res.body.body.map((s) => s.id)
    expect(submissionIds).toContain('c912c1fc-faa0-486c-b6f6-7f3411e4f307')
  })

  test('should deny listing all submissions for benchmark if only user', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testGet(
      '/submissions/all',
      {
        query: { benchmark_ids: 'c85d5fc2-15da-4a62-8e14-28d1261c29bd' },
      },
      testUserJwt,
    )
    assertApiResponse(res, StatusCodes.FORBIDDEN)
  })

  test('should deny listing own submissions (no user)', async () => {
    const res = await controller.testGet('/submissions/own', {})
    assertApiResponse(res, StatusCodes.UNAUTHORIZED)
    expect(res.body.body).toBeUndefined()
  })

  test('should list own submissions (user required)', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testGet('/submissions/own', {}, testUserJwt)
    assertApiResponse(res)
    const submissionIds = res.body.body.map((s) => s.id)
    expect(submissionIds).toContain(submissionUuid)
  })

  test('should return published submission (no user)', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testGet('/submissions/:submission_ids', {
      params: { submission_ids: 'cd4d44bc-d40e-4173-bccb-f04e0be1b2ae' },
    })
    assertApiResponse(res)
    expect(res.body.body).toHaveLength(1)
  })

  test('should deny returning unpublished submission (no user)', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testGet('/submissions/:submission_ids', { params: { submission_ids: submissionUuid } })
    assertApiResponse(res, StatusCodes.NOT_FOUND)
    expect(res.body.body).toHaveLength(0)
  })

  test('should return unpublished own submission (user required)', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testGet(
      '/submissions/:submission_ids',
      { params: { submission_ids: submissionUuid } },
      testUserJwt,
    )
    assertApiResponse(res)
    expect(res.body.body).toHaveLength(1)
  })

  test('should allow publishing submissions', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testPatch(
      '/submissions/:submission_ids',
      {
        params: { submission_ids: submissionUuid },
        body: { published: true },
      },
      testUserJwt,
    )
    assertApiResponse(res)
    expect(res.body.body).toHaveLength(1)
    expect(res.body.body.at(0)?.published).toBeTruthy()
  })

  test.for([
    ['no user', undefined],
    ['other user', testOtherUserJwt],
  ] as const)('should hide submitter-only fields of a published submission (%s)', async ([, jwt], { skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testGet(
      '/submissions/:submission_ids',
      { params: { submission_ids: submissionUuid } },
      jwt,
    )
    assertApiResponse(res)
    expect(res.body.body).toHaveLength(1)
    expectSubmitterOnlyFieldsRedacted(res.body.body.at(0))
    expect(res.body.body.at(0)?.name).toBe(testSubmission.name)
  })

  test('should hide submitter-only fields when listing published submissions (no user)', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testGet('/submissions', { query: { benchmark_ids: testSubmission.benchmark_id } })
    assertApiResponse(res)
    expect(res.body.body.length).toBeGreaterThan(0)
    expectSubmitterOnlyFieldsRedacted(res.body.body.find((s) => s.id === submissionUuid))
    res.body.body.forEach((submission) => expectSubmitterOnlyFieldsRedacted(submission))
  })

  test.for([
    ['submitter', testUserJwt],
    ['admin', testOtherAdminJwt],
  ] as const)('should return submitter-only fields of a published submission (%s)', async ([, jwt], { skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testGet(
      '/submissions/:submission_ids',
      { params: { submission_ids: submissionUuid } },
      jwt,
    )
    assertApiResponse(res)
    expect(res.body.body.at(0)?.submission_data_url).toBe(testSubmission.submission_data_url)
    expect(res.body.body.at(0)?.submitted_by).toBe(testUserJwt.sub)
  })

  test('should allow patching submission tags', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testPatch(
      '/submissions/:submission_ids',
      {
        params: { submission_ids: submissionUuid },
        body: { tags: 'abcd' },
      },
      testUserJwt,
    )
    assertApiResponse(res)
    expect(res.body.body).toHaveLength(1)
    expect(res.body.body.at(0)?.tags).toEqual('abcd')
  })

  test('should deny patching submission', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testPatch(
      '/submissions/:submission_ids',
      {
        params: { submission_ids: submissionUuid },
        body: { tags: 'abcd' },
      },
      testNoRoleJwt,
    )
    assertApiResponse(res, StatusCodes.FORBIDDEN)
    expect(res.body.body).toBeUndefined()
  })

  test('should allow patching submissions with empty body', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testPatch(
      '/submissions/:submission_ids',
      {
        params: { submission_ids: submissionUuid },
        body: {},
      },
      testUserJwt,
    )
    assertApiResponse(res)
  })

  test('should deny patching other user submission tags', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testPatch(
      '/submissions/:submission_ids',
      {
        params: { submission_ids: submissionUuid },
        body: { tags: 'abcd' },
      },
      testOtherUserJwt,
    )
    assertApiResponse(res, StatusCodes.FORBIDDEN)
    expect(res.body.body).toBeUndefined()
  })

  test('should allow admin to patch other user submission tags', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testPatch(
      '/submissions/:submission_ids',
      {
        params: { submission_ids: submissionUuid },
        body: { tags: 'efg' },
      },
      testAdminJwt,
    )
    assertApiResponse(res)
    expect(res.body.body).toHaveLength(1)
    expect(res.body.body.at(0)?.tags).toEqual('efg')
  })

  test('should prevent submissions if daily limit 0', async () => {
    const testConfig = await getTestConfig()
    testConfig.submissions = { global: { dailyLimit: 0 } }
    controller = new ControllerTestAdapter(SubmissionController, testConfig)
    const res = await controller.testPost('/submissions', { body: testSubmission }, testUserJwt)
    assertApiResponse(res, StatusCodes.TOO_MANY_REQUESTS)
  })

  test('should not prevent posting submissions if admin even if daily limit 0', async () => {
    const testConfig = await getTestConfig()
    testConfig.submissions = { global: { dailyLimit: 0 } }
    controller = new ControllerTestAdapter(SubmissionController, testConfig)
    const res = await controller.testPost('/submissions', { body: testSubmission }, testAdminJwt)
    assertApiResponse(res)
  })

  test('should not prevent posting skip_enqueue submissions if admin even if daily limit 0', async () => {
    const testConfig = await getTestConfig()
    testConfig.submissions = { global: { dailyLimit: 0 } }
    controller = new ControllerTestAdapter(SubmissionController, testConfig)
    const res = await controller.testPost('/submissions/skip_enqueue', { body: testSubmission }, testAdminJwt)
    assertApiResponse(res)
  })

  test('should not prevent submissions if daily limit null', async () => {
    const testConfig = await getTestConfig()
    testConfig.submissions = { global: { dailyLimit: null } }
    controller = new ControllerTestAdapter(SubmissionController, testConfig)
    const res = await controller.testPost('/submissions', { body: testSubmission }, testUserJwt)
    assertApiResponse(res)
  })

  test('should prevent submissions beyond daily limit', async () => {
    const testConfig = await getTestConfig()
    testConfig.submissions = { global: { dailyLimit: 999 } }
    controller = new ControllerTestAdapter(SubmissionController, testConfig)
    const res = await controller.testPost('/submissions', { body: testSubmission }, testUserJwt)
    assertApiResponse(res)
  })

  test('should deny unauthenticated access to POST submission status', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testPost(
      `/submissions/:submission_ids/statuses`,
      {
        params: { submission_ids: submissionUuid },
        body: { status: 'STARTED', message: 'unauthorized attempt' },
      },
      null,
    )
    assertApiResponse(res, StatusCodes.UNAUTHORIZED)
  })

  test('should deny posting status to another user submission', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testPost(
      `/submissions/:submission_ids/statuses`,
      {
        params: { submission_ids: submissionUuid },
        body: { status: 'STARTED', message: 'hijack attempt' },
      },
      testOtherUserJwt,
    )
    assertApiResponse(res, StatusCodes.FORBIDDEN)
  })

  test('should allow admin to post status to any submission', async () => {
    const submission = await controller.testPost('/submissions', { body: testSubmission }, testUserJwt)
    assertApiResponse(submission)
    const submissionUuid = submission.body.body.id

    const res = await controller.testPost(
      `/submissions/:submission_ids/statuses`,
      {
        params: { submission_ids: submissionUuid },
        body: { status: 'STARTED', message: 'admin override' },
      },
      testAdminJwt,
    )
    assertApiResponse(res)
    expect(res.body.body).toHaveLength(1)
    expect(res.body.body.at(0)?.status).toBe('STARTED')
  })

  test('should allow updating submission status', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testPost(
      `/submissions/:submission_ids/statuses`,
      {
        params: { submission_ids: submissionUuid },
        body: { status: 'STARTED', message: 'taking off' },
      },
      testUserJwt,
    )
    assertApiResponse(res)
    expect(res.body.body).toHaveLength(1)
    expect(res.body.body.at(0)?.status).toBe('STARTED')
    expect(res.body.body.at(0)?.message).toBe('taking off')
  })

  test('should allow inserting same submission status twice', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testPost(
      `/submissions/:submission_ids/statuses`,
      {
        params: { submission_ids: submissionUuid },
        body: { status: 'STARTED', message: 'continuing' },
      },
      testUserJwt,
    )
    assertApiResponse(res)
    expect(res.body.body).toHaveLength(1)
    expect(res.body.body.at(0)?.status).toBe('STARTED')
    expect(res.body.body.at(0)?.message).toBe('continuing')
  })

  test('should list submission statuses', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testGet(
      `/submissions/:submission_ids/statuses`,
      {
        params: { submission_ids: submissionUuid },
      },
      testUserJwt,
    )
    assertApiResponse(res)
    // also tests
    // - SUBMITTED was auto-inserted on creation and
    // - statuses are returned in anti-chronological order
    expect(res.body.body).toHaveLength(3)
    expect(res.body.body.at(0)?.status).toBe('STARTED')
    expect(res.body.body.at(0)?.message).toBe('continuing')
    expect(res.body.body.at(1)?.status).toBe('STARTED')
    expect(res.body.body.at(1)?.message).toBe('taking off')
    expect(res.body.body.at(2)?.status).toBe('SUBMITTED')
  })

  test.for([
    ['no user', undefined],
    ['other user', testOtherUserJwt],
  ] as const)(
    'should list only the latest status, without message, of a published submission (%s)',
    async ([, jwt], { skip }) => {
      if (!submissionUuid) skip()
      const res = await controller.testGet(
        `/submissions/:submission_ids/statuses`,
        { params: { submission_ids: submissionUuid } },
        jwt,
      )
      assertApiResponse(res)
      expect(res.body.body).toHaveLength(1)
      expect(res.body.body.at(0)?.status).toBe('STARTED')
      expect(res.body.body.at(0)?.message).toBeNull()
    },
  )

  test('should list all statuses with messages to an admin who did not submit', async ({ skip }) => {
    if (!submissionUuid) skip()
    const res = await controller.testGet(
      `/submissions/:submission_ids/statuses`,
      { params: { submission_ids: submissionUuid } },
      testOtherAdminJwt,
    )
    assertApiResponse(res)
    expect(res.body.body).toHaveLength(3)
    expect(res.body.body.at(0)?.message).toBe('continuing')
  })

  test('should list no statuses of an unpublished submission to another user', async ({ skip }) => {
    if (!restrictedSubmissionUuid) skip()
    const own = await controller.testGet(
      `/submissions/:submission_ids/statuses`,
      { params: { submission_ids: restrictedSubmissionUuid } },
      testUserJwt,
    )
    assertApiResponse(own)
    expect(own.body.body.length).toBeGreaterThan(0)
    const other = await controller.testGet(
      `/submissions/:submission_ids/statuses`,
      { params: { submission_ids: restrictedSubmissionUuid } },
      testOtherUserJwt,
    )
    assertApiResponse(other)
    expect(other.body.body).toHaveLength(0)
  })

  test('should fail post submissions with two large value', async () => {
    const testSubmission: StripId<SubmissionRow> = {
      benchmark_id: '20ccc7c1-034c-4880-8946-bffc3fed1359',
      test_ids: ['557d9a00-7e6d-410b-9bca-a017ca7fe3aa'],
      name: 'testtesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttesttest',
      submission_data_url: 'none',
    }

    const res = await controller.testPost('/submissions', { body: testSubmission }, testUserJwt)
    assertApiResponse(res, StatusCodes.UNPROCESSABLE_ENTITY)
  })

  describe('submission deadline', () => {
    const deadlineBenchmarkId = '20ccc7c1-034c-4880-8946-bffc3fed1359'
    let deadlineController: ControllerTestAdapter

    beforeAll(async () => {
      const testConfig = await getTestConfig()
      deadlineController = new ControllerTestAdapter(SubmissionController, testConfig)
      vi.spyOn(CeleryService.prototype, 'sendTask').mockResolvedValue(undefined)
    })

    afterEach(async () => {
      const sql = SqlService.getInstance()
      await sql.query`UPDATE benchmarks SET deadline = NULL WHERE id = ${deadlineBenchmarkId}`
    })

    test('should reject POST /submissions when deadline is in the past', async () => {
      const sql = SqlService.getInstance()
      await sql.query`UPDATE benchmarks SET deadline = NOW() - INTERVAL '1 second' WHERE id = ${deadlineBenchmarkId}`
      const res = await deadlineController.testPost('/submissions', { body: testSubmission }, testUserJwt)
      assertApiResponse(res, StatusCodes.GONE)
    })

    test('should reject POST /submissions/skip_enqueue when deadline is in the past', async () => {
      const sql = SqlService.getInstance()
      await sql.query`UPDATE benchmarks SET deadline = NOW() - INTERVAL '1 second' WHERE id = ${deadlineBenchmarkId}`
      const res = await deadlineController.testPost('/submissions/skip_enqueue', { body: testSubmission }, testUserJwt)
      assertApiResponse(res, StatusCodes.GONE)
    })

    test('should allow admin to POST /submissions after deadline has passed', async () => {
      const sql = SqlService.getInstance()
      await sql.query`UPDATE benchmarks SET deadline = NOW() - INTERVAL '1 second' WHERE id = ${deadlineBenchmarkId}`
      const res = await deadlineController.testPost('/submissions', { body: testSubmission }, testAdminJwt)
      assertApiResponse(res)
    })

    test('should allow admin to POST /submissions/skip_enqueue after deadline has passed', async () => {
      const sql = SqlService.getInstance()
      await sql.query`UPDATE benchmarks SET deadline = NOW() - INTERVAL '1 second' WHERE id = ${deadlineBenchmarkId}`
      const res = await deadlineController.testPost('/submissions/skip_enqueue', { body: testSubmission }, testAdminJwt)
      assertApiResponse(res)
    })

    test('should allow POST /submissions/skip_enqueue when deadline is in the future', async () => {
      const sql = SqlService.getInstance()
      await sql.query`UPDATE benchmarks SET deadline = NOW() + INTERVAL '1 day' WHERE id = ${deadlineBenchmarkId}`
      const res = await deadlineController.testPost('/submissions/skip_enqueue', { body: testSubmission }, testUserJwt)
      assertApiResponse(res)
    })

    test('should allow POST /submissions/skip_enqueue when no deadline is set', async () => {
      const res = await deadlineController.testPost('/submissions/skip_enqueue', { body: testSubmission }, testUserJwt)
      assertApiResponse(res)
    })

    async function createUnpublishedSubmission() {
      const createRes = await deadlineController.testPost(
        '/submissions/skip_enqueue',
        { body: testSubmission },
        testUserJwt,
      )
      assertApiResponse(createRes)
      return createRes.body.body.id
    }

    async function createPublishedSubmission() {
      const id = await createUnpublishedSubmission()
      const publishRes = await deadlineController.testPatch(
        '/submissions/:submission_ids',
        { params: { submission_ids: id }, body: { published: true } },
        testUserJwt,
      )
      assertApiResponse(publishRes)
      return id
    }

    test('should allow the submitter to unpublish before the deadline', async () => {
      const sql = SqlService.getInstance()
      const id = await createPublishedSubmission()
      await sql.query`UPDATE benchmarks SET deadline = NOW() + INTERVAL '1 day' WHERE id = ${deadlineBenchmarkId}`
      const res = await deadlineController.testPatch(
        '/submissions/:submission_ids',
        { params: { submission_ids: id }, body: { published: false } },
        testUserJwt,
      )
      assertApiResponse(res)
      expect(res.body.body.at(0)?.published).toBe(false)
    })

    test('should reject unpublishing after the deadline', async () => {
      const sql = SqlService.getInstance()
      const id = await createPublishedSubmission()
      await sql.query`UPDATE benchmarks SET deadline = NOW() - INTERVAL '1 second' WHERE id = ${deadlineBenchmarkId}`
      const res = await deadlineController.testPatch(
        '/submissions/:submission_ids',
        { params: { submission_ids: id }, body: { published: false } },
        testUserJwt,
      )
      assertApiResponse(res, StatusCodes.GONE)
      const [row] = await sql.query<{ published: boolean }>`SELECT published FROM submissions WHERE id = ${id}`
      expect(row.published).toBe(true)
    })

    test('should accept unpublishing an unpublished submission after the deadline', async () => {
      const sql = SqlService.getInstance()
      const id = await createUnpublishedSubmission()
      await sql.query`UPDATE benchmarks SET deadline = NOW() - INTERVAL '1 second' WHERE id = ${deadlineBenchmarkId}`
      const res = await deadlineController.testPatch(
        '/submissions/:submission_ids',
        { params: { submission_ids: id }, body: { published: false, tags: 'late' } },
        testUserJwt,
      )
      assertApiResponse(res)
      expect(res.body.body.at(0)?.published).toBe(false)
      expect(res.body.body.at(0)?.tags).toBe('late')
    })

    test('should allow admin to unpublish after the deadline', async () => {
      const sql = SqlService.getInstance()
      const id = await createPublishedSubmission()
      await sql.query`UPDATE benchmarks SET deadline = NOW() - INTERVAL '1 second' WHERE id = ${deadlineBenchmarkId}`
      const res = await deadlineController.testPatch(
        '/submissions/:submission_ids',
        { params: { submission_ids: id }, body: { published: false } },
        testAdminJwt,
      )
      assertApiResponse(res)
      expect(res.body.body.at(0)?.published).toBe(false)
    })

    test('should still allow other changes to a published submission after the deadline', async () => {
      const sql = SqlService.getInstance()
      const id = await createPublishedSubmission()
      await sql.query`UPDATE benchmarks SET deadline = NOW() - INTERVAL '1 second' WHERE id = ${deadlineBenchmarkId}`
      const res = await deadlineController.testPatch(
        '/submissions/:submission_ids',
        { params: { submission_ids: id }, body: { published: true, tags: 'late' } },
        testUserJwt,
      )
      assertApiResponse(res)
      expect(res.body.body.at(0)?.tags).toBe('late')
    })

    test('should reject publishing after the deadline', async () => {
      const sql = SqlService.getInstance()
      const id = await createUnpublishedSubmission()
      await sql.query`UPDATE benchmarks SET deadline = NOW() - INTERVAL '1 second' WHERE id = ${deadlineBenchmarkId}`
      const res = await deadlineController.testPatch(
        '/submissions/:submission_ids',
        { params: { submission_ids: id }, body: { published: true } },
        testUserJwt,
      )
      assertApiResponse(res, StatusCodes.GONE)
      const [row] = await sql.query<{ published: boolean }>`SELECT published FROM submissions WHERE id = ${id}`
      expect(row.published).toBe(false)
    })

    test('should allow admin to publish after the deadline', async () => {
      const sql = SqlService.getInstance()
      const id = await createUnpublishedSubmission()
      await sql.query`UPDATE benchmarks SET deadline = NOW() - INTERVAL '1 second' WHERE id = ${deadlineBenchmarkId}`
      const res = await deadlineController.testPatch(
        '/submissions/:submission_ids',
        { params: { submission_ids: id }, body: { published: true } },
        testAdminJwt,
      )
      assertApiResponse(res)
      expect(res.body.body.at(0)?.published).toBe(true)
    })

    test('should allow POST status update after deadline has passed', async () => {
      const sql = SqlService.getInstance()
      // create submission before setting past deadline
      const createRes = await deadlineController.testPost(
        '/submissions/skip_enqueue',
        { body: testSubmission },
        testUserJwt,
      )
      assertApiResponse(createRes)
      const deadlineSubmissionUuid = createRes.body.body.id
      // now set a past deadline
      await sql.query`UPDATE benchmarks SET deadline = NOW() - INTERVAL '1 second' WHERE id = ${deadlineBenchmarkId}`
      // status update must still succeed
      const res = await deadlineController.testPost(
        '/submissions/:submission_ids/statuses',
        {
          params: { submission_ids: deadlineSubmissionUuid },
          body: {
            status: 'STARTED',
            message: null,
          },
        },
        testUserJwt,
      )
      assertApiResponse(res)
      expect(res.body.body.at(0)?.status).toBe('STARTED')
    })
  })
})
