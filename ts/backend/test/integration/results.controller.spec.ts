import { CampaignItemOverview, CampaignOverview, Leaderboard } from '@common/interfaces'
import { StatusCodes } from 'http-status-codes'
import { ResultsController } from '../../src/app/features/controller/results.controller.mjs'
import { Logger } from '../../src/app/features/logger/logger.mjs'
import { SqlService } from '../../src/app/features/services/sql-service.mjs'
import {
  assertApiResponse,
  ControllerTestAdapter,
  setupControllerTestEnvironment,
  testAdminJwt,
  testUserJwt,
} from '../controller.test-adapter.mjs'
import { getTestConfig } from './setup.mjs'

Logger.setOptions({ '--log-level': 'OFF' })

const scorableSubmissionOptions = {
  params: {
    submission_id: '4c5bd494-c5c8-4efc-9553-5a28794c5e5f',
    test_ids: '99f5a8f8-38d9-4a8c-9630-4789b0225ec0',
  },
  body: {
    data: [{ scenario_id: 'b074d47e-a769-4ecc-b61a-c7efdd39d12a', scores: { primary: 1.0 } }],
  },
}

describe.sequential('Results controller', () => {
  let controller: ControllerTestAdapter

  beforeAll(async () => {
    const testConfig = await getTestConfig()
    setupControllerTestEnvironment(testConfig)
    controller = new ControllerTestAdapter(ResultsController, testConfig)
  })

  test.each([
    { mismatch: 'key', key: 'notprimary' },
    { mismatch: 'scenario', scenario_id: '00000000-0000-0000-0000-000000000000' },
    { mismatch: 'test', test_ids: '00000000-0000-0000-0000-000000000000' },
    { mismatch: 'submission', submission_id: '00000000-0000-0000-0000-000000000000' },
  ])('should reject posting faulty results ($mismatch mismatch)', async (testCase) => {
    const options = structuredClone(scorableSubmissionOptions)
    if (testCase.key) {
      options.body.data[0]['scores'] = { [testCase.key]: 1.0 } as { primary: number }
    }
    if (testCase.scenario_id) {
      options.body.data[0]['scenario_id'] = testCase.scenario_id
    }
    if (testCase.test_ids) {
      options.params.test_ids = testCase.test_ids
    }
    if (testCase.submission_id) {
      options.params.submission_id = testCase.submission_id
    }
    const res = await controller.testPost('/results/submissions/:submission_id/tests/:test_ids', options, testUserJwt)
    assertApiResponse(res, StatusCodes.BAD_REQUEST)
    expect(res.body.error.text).toBeTruthy()
  })

  test('should reject posting results for scenarios a restricted submission did not request', async () => {
    // copy of the scorable submission, restricted to another scenario of its test
    const [restricted] = await SqlService.getInstance().query`
      INSERT INTO submissions (benchmark_id, test_ids, scenario_ids, name, submission_data_url, submitted_at)
      SELECT benchmark_id, test_ids,
        ${{ [scorableSubmissionOptions.params.test_ids]: ['00000000-0000-0000-0000-000000000000'] }}::jsonb,
        'restricted', submission_data_url, current_timestamp
      FROM submissions WHERE id = ${scorableSubmissionOptions.params.submission_id}
      RETURNING id
    `
    const options = structuredClone(scorableSubmissionOptions)
    options.params.submission_id = restricted['id']
    const res = await controller.testPost('/results/submissions/:submission_id/tests/:test_ids', options, testUserJwt)
    assertApiResponse(res, StatusCodes.BAD_REQUEST)
    expect(res.body.error.text).toContain('not requested')
  })

  test('should allow posting new results', async () => {
    const options = structuredClone(scorableSubmissionOptions)
    const res = await controller.testPost('/results/submissions/:submission_id/tests/:test_ids', options, testUserJwt)
    assertApiResponse(res, StatusCodes.CREATED)
    expect(res.body.body).toEqual({})
  })

  test('should reject posting results that already exist', async () => {
    const options = structuredClone(scorableSubmissionOptions)
    const res = await controller.testPost('/results/submissions/:submission_id/tests/:test_ids', options, testUserJwt)
    assertApiResponse(res, StatusCodes.CONFLICT)
    expect(res.body.error.text).toContain('results could not be inserted')
  })

  test('should return submission total score', async () => {
    const res = await controller.testGet(
      '/results/submissions/:submission_ids',
      { params: { submission_ids: 'cd4d44bc-d40e-4173-bccb-f04e0be1b2ae' } },
      testUserJwt,
    )
    assertApiResponse(res, 200)
    expect(res.body.body.at(0)?.scorings[0]?.score).toBeCloseTo(0.86, 2)
  })

  test('should return submission test score', async () => {
    const res = await controller.testGet(
      '/results/submissions/:submission_id/tests/:test_ids',
      {
        params: {
          submission_id: 'cd4d44bc-d40e-4173-bccb-f04e0be1b2ae',
          test_ids: 'aeabd5b9-4e86-4c7a-859f-a32ff1be5516',
        },
      },
      testUserJwt,
    )
    assertApiResponse(res, 200)
    expect(res.body.body.at(0)?.scorings[0]?.score).toBeCloseTo(0.86)
  })

  test('should return submission scenario score', async () => {
    const res = await controller.testGet(
      '/results/submissions/:submission_id/scenarios/:scenario_ids',
      {
        params: {
          submission_id: 'ca001ce9-f10f-4dea-a299-2a0efce0f00d',
          scenario_ids: '94547c7d-80ec-47ac-9146-80da362b79fa',
        },
      },
      testUserJwt,
    )
    assertApiResponse(res, 200)
    expect(res.body.body).toHaveLength(1)
    expect(res.body.body.at(0)?.scorings[0]?.score).toBeCloseTo(0.45, 2)
  })

  // unpublished submission with results, submitted by the local dev user (V4.1, V5.2 in ts/backend/src/migration/data/)
  const unpublished = {
    submission_id: '06ad18b5-e697-4684-aa7b-76b5c82c4307',
    test_ids: 'aeabd5b9-4e86-4c7a-859f-a32ff1be5516',
    scenario_ids: '8fba6834-cd86-4bca-b3b5-f14d6c54d92f',
  }
  const unpublishedSubmitterJwt = { ...testUserJwt, sub: '53e2038c-0c5f-4536-9a3c-71c82f49119a' }

  test.for([
    ['no user', null],
    ['other user', testUserJwt],
  ] as const)('should hide results of an unpublished submission (%s)', async ([, jwt]) => {
    const total = await controller.testGet(
      '/results/submissions/:submission_ids',
      { params: { submission_ids: unpublished.submission_id } },
      jwt,
    )
    assertApiResponse(total)
    expect(total.body.body).toHaveLength(0)
    const tests = await controller.testGet(
      '/results/submissions/:submission_id/tests/:test_ids',
      { params: { submission_id: unpublished.submission_id, test_ids: unpublished.test_ids } },
      jwt,
    )
    assertApiResponse(tests, StatusCodes.NOT_FOUND)
    expect(tests.body.body).toHaveLength(0)
    const scenarios = await controller.testGet(
      '/results/submissions/:submission_id/scenarios/:scenario_ids',
      { params: { submission_id: unpublished.submission_id, scenario_ids: unpublished.scenario_ids } },
      jwt,
    )
    assertApiResponse(scenarios, StatusCodes.NOT_FOUND)
    expect(scenarios.body.body).toHaveLength(0)
  })

  test.for([
    ['submitter', unpublishedSubmitterJwt],
    ['admin', testAdminJwt],
  ] as const)('should return results of an unpublished submission (%s)', async ([, jwt]) => {
    const total = await controller.testGet(
      '/results/submissions/:submission_ids',
      { params: { submission_ids: unpublished.submission_id } },
      jwt,
    )
    assertApiResponse(total)
    expect(total.body.body).toHaveLength(1)
    const tests = await controller.testGet(
      '/results/submissions/:submission_id/tests/:test_ids',
      { params: { submission_id: unpublished.submission_id, test_ids: unpublished.test_ids } },
      jwt,
    )
    assertApiResponse(tests)
    expect(tests.body.body).toHaveLength(1)
    const scenarios = await controller.testGet(
      '/results/submissions/:submission_id/scenarios/:scenario_ids',
      { params: { submission_id: unpublished.submission_id, scenario_ids: unpublished.scenario_ids } },
      jwt,
    )
    assertApiResponse(scenarios)
    expect(scenarios.body.body.at(0)?.scorings[0]?.score).toBeCloseTo(0.99, 2)
  })

  test('should return slimmed submission results for user in competition setting', async () => {
    const res = await controller.testGet(
      '/results/submissions/:submission_ids',
      {
        params: {
          submission_ids: 'c912c1fc-faa0-486c-b6f6-7f3411e4f307',
        },
      },
      testUserJwt,
    )
    assertApiResponse(res, 200)
    expect(res.body.body).toHaveLength(1)
    expect(res.body.body.at(0)?.scorings[0]?.score).toBeCloseTo(0.8 + 0.33, 2)
    expect(res.body.body.at(0)?.scorings[1]?.score).toBeCloseTo(0.9, 2)
    expect(res.body.body.at(0)?.test_scorings).toHaveLength(0)
  })

  test('should return full submission results for admin despite competition setting', async () => {
    const res = await controller.testGet(
      '/results/submissions/:submission_ids',
      {
        params: {
          submission_ids: 'c912c1fc-faa0-486c-b6f6-7f3411e4f307',
        },
      },
      testAdminJwt,
    )
    assertApiResponse(res, 200)
    expect(res.body.body).toHaveLength(1)
    expect(res.body.body.at(0)?.scorings[0]?.score).toBeCloseTo(0.8 + 0.33, 2)
    expect(res.body.body.at(0)?.scorings[1]?.score).toBeCloseTo(0.9, 2)
    expect(res.body.body.at(0)?.test_scorings).toHaveLength(1)
    expect(res.body.body.at(0)?.test_scorings[0].scenario_scorings).toHaveLength(5)
    expect(res.body.body.at(0)?.test_scorings[0].scenario_scorings[0].scorings[0].score).toBeCloseTo(0.8, 2)
    expect(res.body.body.at(0)?.test_scorings[0].scenario_scorings[0].scorings[1].score).toBeCloseTo(1.0, 2)
    expect(res.body.body.at(0)?.test_scorings[0].scenario_scorings[1].scorings[0].score).toBeCloseTo(0.33, 2)
    expect(res.body.body.at(0)?.test_scorings[0].scenario_scorings[1].scorings[1].score).toBeCloseTo(0.8, 2)
    expect(res.body.body.at(0)?.test_scorings[0].scenario_scorings[2].scorings[0].score).toBeNull()
    expect(res.body.body.at(0)?.test_scorings[0].scenario_scorings[2].scorings[1].score).toBeNull()
  })

  test('should return slimmed benchmark leaderboard for user in competition setting', async () => {
    const res = await controller.testGet(
      '/results/benchmarks/:benchmark_ids',
      {
        params: {
          benchmark_ids: 'c85d5fc2-15da-4a62-8e14-28d1261c29bd',
        },
      },
      testUserJwt,
    )
    assertApiResponse(res, 200)
    expect(res.body.body).toHaveLength(1)
    res.body.body.at(0)?.items.forEach((item) => {
      expect(item.test_scorings).toHaveLength(0)
    })
  })

  test('should return full benchmark leaderboard for admin despite competition setting', async () => {
    const res = await controller.testGet(
      '/results/benchmarks/:benchmark_ids',
      {
        params: {
          benchmark_ids: 'c85d5fc2-15da-4a62-8e14-28d1261c29bd',
        },
      },
      testAdminJwt,
    )
    assertApiResponse(res, 200)
    expect(res.body.body).toHaveLength(1)
    res.body.body.at(0)?.items.forEach((item) => {
      expect(item.test_scorings.length).toBeGreaterThan(0)
    })
  })

  test('should return slimmed test leaderboard for user in competition setting', async () => {
    const res = await controller.testGet(
      '/results/benchmarks/:benchmark_id/tests/:test_ids',
      {
        params: {
          benchmark_id: 'c85d5fc2-15da-4a62-8e14-28d1261c29bd',
          test_ids: '39ae35d8-4b0f-467f-9ec4-ee19c3558c7f',
        },
      },
      testUserJwt,
    )
    assertApiResponse(res, 200)
    expect(res.body.body).toHaveLength(1)
    res.body.body.at(0)?.items.forEach((item) => {
      expect(item.test_scorings).toHaveLength(0)
    })
  })

  test('should return full test leaderboard for admin despite competition setting', async () => {
    const res = await controller.testGet(
      '/results/benchmarks/:benchmark_id/tests/:test_ids',
      {
        params: {
          benchmark_id: 'c85d5fc2-15da-4a62-8e14-28d1261c29bd',
          test_ids: '39ae35d8-4b0f-467f-9ec4-ee19c3558c7f',
        },
      },
      testAdminJwt,
    )
    assertApiResponse(res, 200)
    expect(res.body.body).toHaveLength(1)
    res.body.body.at(0)?.items.forEach((item) => {
      expect(item.test_scorings.length).toBeGreaterThan(0)
    })
  })

  // Benchmark leaderboard does not make valid sense with campaign test data,
  // but for testing purposes (checking if the aggregator returns consistent
  // values), probing this leaderboard is good enough.
  describe('should return benchmark leaderboard', async () => {
    let board: Leaderboard | undefined

    beforeAll(async () => {
      const res = await controller.testGet(
        '/results/benchmarks/:benchmark_ids',
        {
          params: {
            benchmark_ids: 'c5145011-ce69-4679-8694-e1dbeb1ee4bb',
          },
        },
        testUserJwt,
      )
      assertApiResponse(res)
      board = res.body.body.at(0)
      // benchmark leaderboard contains more than one per test
      expect(board?.items).toHaveLength(9)
    })

    // leaderboard is sorted by submission score
    test.each([
      { rank: 1, submission_id: 'd3408a40-c7b5-4d34-9f89-fd0322114273', score: 0.92 },
      { rank: 2, submission_id: '0f4ecf0f-c0a8-4141-9b28-1cb488808e14', score: 0.9 },
      { rank: 3, submission_id: 'cd4d44bc-d40e-4173-bccb-f04e0be1b2ae', score: 0.86 },
      { rank: 4, submission_id: 'fb655288-2b79-4a1f-a9a7-bf449ffa3f70', score: 0.81 },
      { rank: 5, submission_id: 'c0781558-f35a-4f06-8bf4-6cff18b165e0', score: 0.72 },
      { rank: 6, submission_id: '392b0c0a-5ea0-45c9-86c7-50d16c35271b', score: 0.63 },
      { rank: 7, submission_id: '398684ee-fb13-4a73-95ac-f5a6584bb9ea', score: 0.53 },
      { rank: 8, submission_id: 'ca001ce9-f10f-4dea-a299-2a0efce0f00d', score: 0.45 },
      { rank: 9, submission_id: '5fa91da5-127b-408c-8863-a3ac670030b3', score: 0.2 },
    ])('having $submission_id on rank $rank with score $score', (testCase) => {
      // rank must match index (off by one)
      const submission = board?.items[testCase.rank - 1]
      expect(submission?.submission_id).toBe(testCase.submission_id)
      expect(submission?.scorings[0]?.score).toBeCloseTo(testCase.score, 2)
      expect(submission?.scorings[0]?.rank).toBe(testCase.rank)
    })
  })

  describe('should return test leaderboard', async () => {
    let board: Leaderboard | undefined

    beforeAll(async () => {
      const res = await controller.testGet(
        '/results/benchmarks/:benchmark_id/tests/:test_ids',
        {
          params: {
            benchmark_id: 'c5145011-ce69-4679-8694-e1dbeb1ee4bb',
            test_ids: 'aeabd5b9-4e86-4c7a-859f-a32ff1be5516',
          },
        },
        testUserJwt,
      )
      assertApiResponse(res)
      board = res.body.body.at(0)
      expect(board?.items).toHaveLength(2)
    })

    // leaderboard is sorted by submission score (which is mistakenly weighed,
    // but since the weighs are almost equal, weighing does not have any effect
    // on order)
    test.each([
      { rank: 1, submission_id: 'cd4d44bc-d40e-4173-bccb-f04e0be1b2ae', score: 0.86 },
      { rank: 2, submission_id: '5fa91da5-127b-408c-8863-a3ac670030b3', score: 0.2 },
    ])('having $submission_id on rank $rank', (testCase) => {
      // rank must match index (off by one)
      const submission = board?.items[testCase.rank - 1]
      expect(submission?.submission_id).toBe(testCase.submission_id)
      // only requested test should be present
      expect(submission?.test_scorings).toHaveLength(1)
      expect(submission?.test_scorings.at(0)?.test_id).toBe('aeabd5b9-4e86-4c7a-859f-a32ff1be5516')
      expect(submission?.test_scorings.at(0)?.scorings[0]?.score).toBeCloseTo(testCase.score, 2)
      expect(submission?.test_scorings.at(0)?.scorings[0]?.rank).toBe(testCase.rank)
    })
  })

  describe('should return campaign item board', async () => {
    let board: CampaignItemOverview | undefined

    beforeAll(async () => {
      const res = await controller.testGet(
        '/results/campaign-items/:benchmark_ids',
        {
          params: {
            benchmark_ids: 'c5145011-ce69-4679-8694-e1dbeb1ee4bb',
          },
        },
        testUserJwt,
      )
      assertApiResponse(res)
      board = res.body.body.at(0)
      expect(board?.items).toHaveLength(8)
    })

    // leaderboard is sorted by test
    test.each([
      { index: 0, test_id: 'aeabd5b9-4e86-4c7a-859f-a32ff1be5516', score: 0.86 },
      { index: 1, test_id: '42fbb160-a300-43f7-9268-e290f6daad9c', score: 0.45 },
      { index: 2, test_id: 'a40240d3-580e-4bad-a90d-608743600422', score: 0.9 },
      { index: 3, test_id: 'cba954e0-a48b-473a-bf9d-d12a1b5e946f', score: 0.92 },
      { index: 4, test_id: '7f5bf3a1-ac9e-443f-8607-eaa51d80c85e', score: 0.63 },
      { index: 5, test_id: '4f0ea3a1-71df-4528-ac0e-b3df1488e970', score: 0.72 },
      { index: 6, test_id: '687a01f3-4dc5-4926-a862-7f307c3df597', score: 0.53 },
      { index: 7, test_id: '836bfb70-1366-4e27-aca5-2bd0aeaeb366', score: 0.81 },
    ])('having $score for kpi $test_id', (testCase) => {
      const kpi = board?.items[testCase.index]
      expect(kpi?.test_id).toBe(testCase.test_id)
      expect(kpi?.scorings![0]?.score).toBeCloseTo(testCase.score, 2)
      // per definition, items only ever contain top submission
      expect(kpi?.scorings![0]?.rank).toBe(1)
    })
  })

  test('should return empty campaign item board where no submissions were made', async () => {
    const res = await controller.testGet(
      '/results/campaign-items/:benchmark_ids',
      {
        params: {
          benchmark_ids: '74b5d783-54cd-4161-a974-8865118dc2f7',
        },
      },
      testUserJwt,
    )
    assertApiResponse(res)
    // five tests for benchmark defined,
    expect(res.body.body.at(0)?.items).toHaveLength(5)
    //... all of them having no submission (and therefore no score)
    expect(res.body.body.at(0)?.items.every((scoring) => scoring.scorings === null)).toBeTruthy()
  })

  // unknown IDs load empty sources (issue #772), so the boards are empty instead of failing
  describe('should return empty boards for unknown IDs', () => {
    const unknownId = '00000000-0000-0000-0000-00000000dead'

    test('benchmark leaderboard', async () => {
      const res = await controller.testGet(
        '/results/benchmarks/:benchmark_ids',
        { params: { benchmark_ids: unknownId } },
        testUserJwt,
      )
      assertApiResponse(res)
      expect(res.body.body).toEqual([{ benchmark_id: unknownId, items: [] }])
    })

    test('test leaderboard', async () => {
      const res = await controller.testGet(
        '/results/benchmarks/:benchmark_id/tests/:test_ids',
        { params: { benchmark_id: unknownId, test_ids: unknownId } },
        testUserJwt,
      )
      assertApiResponse(res)
      expect(res.body.body).toEqual([{ benchmark_id: unknownId, test_id: unknownId, items: [] }])
    })

    test('campaign item board', async () => {
      const res = await controller.testGet(
        '/results/campaign-items/:benchmark_ids',
        { params: { benchmark_ids: unknownId } },
        testUserJwt,
      )
      assertApiResponse(res)
      expect(res.body.body).toEqual([{ benchmark_id: unknownId, items: [], scorings: [] }])
    })

    test('campaign leaderboard', async () => {
      const res = await controller.testGet(
        '/results/campaigns/:suite_ids',
        { params: { suite_ids: unknownId } },
        testUserJwt,
      )
      assertApiResponse(res)
      expect(res.body.body).toEqual([{ suite_id: unknownId, items: [] }])
    })

    // a known submission, read as admin, so it is readable whether published or not
    test('test results of a known submission', async () => {
      const submissionId = scorableSubmissionOptions.params.submission_id
      const res = await controller.testGet(
        '/results/submissions/:submission_id/tests/:test_ids',
        { params: { submission_id: submissionId, test_ids: unknownId } },
        testAdminJwt,
      )
      assertApiResponse(res)
      expect(res.body.body).toEqual([{ test_id: unknownId, scorings: [], scenario_scorings: [] }])
    })

    test('scenario results of a known submission', async () => {
      const submissionId = scorableSubmissionOptions.params.submission_id
      const res = await controller.testGet(
        '/results/submissions/:submission_id/scenarios/:scenario_ids',
        { params: { submission_id: submissionId, scenario_ids: unknownId } },
        testAdminJwt,
      )
      assertApiResponse(res)
      expect(res.body.body).toEqual([{ scenario_id: unknownId, scorings: [] }])
    })
  })

  describe('should return aggregated campaign leaderboard', () => {
    let overview: CampaignOverview | undefined

    beforeAll(async () => {
      const res = await controller.testGet(
        '/results/campaigns/:suite_ids',
        {
          params: { suite_ids: '0ca46887-897a-463f-bf83-c6cd6269a976' },
        },
        testUserJwt,
      )
      assertApiResponse(res)
      overview = res.body.body.at(0)
      expect(overview).toBeTruthy()
    })

    // suite might contain additional benchmarks - for test, check that
    // "effectiveness" and "resilience" are present and are scored correctly
    test.each([
      // comparing by something else than uuid would require additional calls
      { uuid: 'c5145011-ce69-4679-8694-e1dbeb1ee4bb', score: 0.71 },
      { uuid: '1df5f920-ed2c-4873-957b-723b4b5d81b1', score: 0.82 },
    ])('should score $uuid with $score', (testCase) => {
      const benchmark = overview?.items.find(
        // comparing by something else than uuid would require additional calls
        (item) => item.benchmark_id === testCase.uuid,
      )
      expect(benchmark).toBeTruthy()
      expect(benchmark?.scorings[0]?.score).toBeCloseTo(testCase.score, 2)
    })
  })
})
