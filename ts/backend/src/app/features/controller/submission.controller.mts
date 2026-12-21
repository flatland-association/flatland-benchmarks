import { AuthRole, SubmissionRow, SubmissionStatusRow, TestDefinitionRow } from '@common/interfaces.js'
import { StripId } from '@common/utility-types'
import { StatusCodes } from 'http-status-codes'
import { JwtPayload } from 'jsonwebtoken'
import { configuration } from '../config/config.mjs'
import { Logger } from '../logger/logger.mjs'
import { AuthService } from '../services/auth-service.mjs'
import { CeleryService, TaskNotConfirmedError } from '../services/celery-client-service.mjs'
import { SqlService } from '../services/sql-service.mjs'
import { isTracing, traceSubmissions } from '../telemetry/telemetry.mjs'
import { ControllerError } from './controller-utils.mjs'
import { Controller, GetHandler, PatchHandler, PostHandler } from './controller.mjs'
import { isAdmin, isSubmitter, redactSubmissions } from './submission-access.mjs'

const logger = new Logger('submission-controller')

type ResourceFieldAccess<T> = { [K in keyof T]?: AuthRole[] }

const PATCHABLE_FIELDS: ResourceFieldAccess<SubmissionRow> = {
  name: ['User'],
  description: ['User'],
  code_repository: ['User'],
  tags: ['User'],
  published: ['User'],
}

export class SubmissionController extends Controller {
  constructor(config: configuration) {
    super(config)

    this.attachPost('/submissions', this.postSubmission, { authorizedRoles: ['User'] })
    this.attachPost('/submissions/skip_enqueue', this.postSubmissionSkipEnqueue, { authorizedRoles: ['User'] })
    this.attachGet('/submissions', this.getSubmissions)
    this.attachGet('/submissions/own', this.getOwnSubmissions, { authorizedRoles: ['User'] })
    this.attachGet('/submissions/all', this.getAllSubmissions, { authorizedRoles: ['Admin'] })
    this.attachGet('/submissions/:submission_ids', this.getSubmissionByUuid)
    this.attachPatch('/submissions/:submission_ids', this.patchSubmissionByUuid, { authorizedRoles: ['User'] })
    this.attachPost('/submissions/:submission_ids/statuses', this.postSubmissionStatus, { authorizedRoles: ['User'] })
    this.attachGet('/submissions/:submission_ids/statuses', this.getStubmissionStatuses)
  }

  /**
   * @swagger
   * /submissions:
   *  post:
   *    description: Inserts new submission.
   *    security:
   *      - oauth2: [user]
   *    requestBody:
   *      required: true
   *      content:
   *        application/json:
   *          schema:
   *            type: object
   *            properties:
   *              name:
   *                type: string
   *                description: Display name of submission.
   *              benchmark_id:
   *                type: string
   *                format: uuid
   *                description: ID of benchmark this submission belongs to.
   *              submission_data_url:
   *                type: string
   *                description: URL of submission executable image.
   *              code_repository:
   *                type: string
   *                description: URL of submission code repository.
   *              tags:
   *                type: string
   *                description: tags.
   *              test_ids:
   *                type: array
   *                items:
   *                  type: string
   *                  format: uuid
   *                description: IDs of tests to run.
   *              scenario_ids:
   *                type: object
   *                nullable: true
   *                additionalProperties:
   *                  type: array
   *                  items:
   *                    type: string
   *                    format: uuid
   *                description: Admin only. Scenario IDs to run, per test ID (each key must be in test_ids). A test without a key runs all its scenarios.
   *            required:
   *              - name
   *              - benchmark_id
   *              - test_ids
   *    responses:
   *      200:
   *        description: Created.
   *        content:
   *          application/json:
   *            schema:
   *              allOf:
   *                - $ref: "#/components/schemas/ApiResponse"
   *                - type: object
   *                  properties:
   *                    body:
   *                        type: object
   *                        properties:
   *                          id:
   *                            type: string
   *                            format: uuid
   *                            description: ID of submission.
   *      503:
   *        description: The evaluation could not be queued. The submission is kept with a FAILURE status, and its ID is in the body.
   */
  postSubmission: PostHandler<'/submissions'> = async (req, res, _next, _auth) => {
    const auth = _auth!
    this.checkCompleteness(req.body)
    await this.checkValidity(req.body)
    // save submission in db
    const sql = SqlService.getInstance()

    const authService = AuthService.getInstance()
    const isAdmin = authService.authorization(req, auth, ['Admin'])
    // only admins may restrict a submission to some scenarios (e.g. for integration tests)
    if (req.body.scenario_ids != null && !isAdmin) {
      throw new ControllerError('Only admins may restrict scenarios', 'scenario_ids', StatusCodes.FORBIDDEN)
    }

    const [dailyLimitReached, lastSubmitted] = await this.isDailyLimitReached(sql, auth)
    // allow users with Admin role to POST submissions beyond daily limit
    if (dailyLimitReached && !isAdmin) {
      this.respondError(
        req,
        res,
        { text: `Daily limit reached. Submitted at ${lastSubmitted}.` },
        undefined,
        undefined,
        StatusCodes.TOO_MANY_REQUESTS,
      )
      return
    }

    const deadlinePassed = await this.isDeadlinePassed(req.body.benchmark_id, sql)
    if (deadlinePassed && !isAdmin) {
      this.respondError(req, res, { text: 'Submission deadline has passed.' }, undefined, undefined, StatusCodes.GONE)
      return
    }

    let id!: string
    await sql.transaction(async (sql) => {
      const idRow = await sql.query`
      INSERT INTO submissions (
        benchmark_id,
        test_ids,
        scenario_ids,
        name,
        submission_data_url,
        code_repository,
        tags,
        submitted_at,
        submitted_by,
        submitted_by_username
      ) VALUES (
        ${req.body.benchmark_id},
        ${req.body.test_ids},
        ${req.body.scenario_ids ?? null},
        ${req.body.name},
        ${req.body.submission_data_url},
        ${req.body.code_repository ?? null},
        ${req.body.tags ?? null},
        current_timestamp,
        ${auth.sub ?? null},
        ${auth['preferred_username'] ?? null}
      )
      RETURNING id
    `
      id = idRow.at(0)?.['id']
      if (!id) {
        // a return would only leave the transaction's callback, and the handler would go on without an ID
        throw new ControllerError('could not insert submission', undefined)
      }
      await sql.query`
      INSERT INTO submission_statuses (
        submission_id,
        status,
        timestamp
      ) VALUES (
        ${id},
        'SUBMITTED',
        current_timestamp
      )
    `
    })
    // every submission, also OFFLINE-only ones, so the "FAB: evaluations" dashboard lists it with its frontend link;
    // the suite only when traced, as it costs a query
    if (isTracing()) {
      const suiteId = await this.findSuiteId(req.body.benchmark_id, sql)
      traceSubmissions(id, { benchmarkId: req.body.benchmark_id, suiteId })
    }
    // get tests
    const tests = await sql.query<TestDefinitionRow>`
        SELECT * FROM tests
        WHERE id=ANY(${req.body.test_ids})
        LIMIT ${req.body.test_ids!.length}
      `
    // if required (not all OFFLINE), send message with test names to evaluator
    if (tests.some((test) => test.loop !== 'OFFLINE')) {
      const celery = CeleryService.getInstance()
      const payload = {
        submission_data_url: req.body.submission_data_url,
        // TODO we should only send non-OFFLINE tests
        tests: tests.map((test) => test.id),
        // only when restricted, so unrestricted payloads stay as before
        ...(req.body.scenario_ids != null ? { scenario_ids: req.body.scenario_ids } : {}),
      }
      let queue
      if (tests.length == 1 && tests[0].queue) {
        queue = tests[0].queue
      } else {
        queue = req.body.benchmark_id as string
      }
      // the ID as a field, so the line is found by it in the central logs (observability/LABELS.md)
      logger.info(
        `Sending task submission_id=${id} for tests ${payload.tests.join(', ')} to celery into queue ${queue}.`,
      )
      // as an object, so the logger redacts the submission data URL, which may carry credentials
      logger.debug(`Payload of task ${id}:`, payload)
      try {
        // request succeeds once the broker took the task
        await celery.sendTask(queue, payload, id)
      } catch (error) {
        // say so in the submission's statuses and in the response. Without a confirm the broker may still have taken
        // the task: then the worker runs it, and its statuses follow this FAILURE, so the text asks to check first.
        logger.error(`Could not queue the evaluation of submission ${id} in queue ${queue}.`, error)
        // fixed texts: the error names the broker's host and port, and status messages may be read by others
        const message =
          error instanceof TaskNotConfirmedError
            ? 'Could not confirm that the evaluation was queued; please check this submission before submitting again.'
            : 'Could not queue the evaluation; please try again later.'
        // still answer 503 with the ID when the status can't be stored either (e.g. the database is down too)
        await sql.query`
          INSERT INTO submission_statuses (submission_id, status, message, timestamp)
          VALUES (${id}, 'FAILURE', ${message}, current_timestamp)
        `.catch((statusError) => logger.error(`Could not store the FAILURE status of submission ${id}.`, statusError))
        this.respondError(req, res, { text: message }, { id }, undefined, StatusCodes.SERVICE_UNAVAILABLE)
        return
      }
      this.respond(req, res, { id }, payload)
    } else {
      logger.info('All tests are offline loop, no celery task sent.')
      this.respond(req, res, { id })
    }
  }

  /**
   * @swagger
   * /submissions/skip_enqueue:
   *  post:
   *    description: Inserts new submission without enqueuing evaluation (for testing purposes).
   *    security:
   *      - oauth2: [user]
   *    requestBody:
   *      required: true
   *      content:
   *        application/json:
   *          schema:
   *            type: object
   *            properties:
   *              name:
   *                type: string
   *                description: Display name of submission.
   *              benchmark_id:
   *                type: string
   *                format: uuid
   *                description: ID of benchmark this submission belongs to.
   *              submission_data_url:
   *                type: string
   *                description: URL of submission executable image.
   *              code_repository:
   *                type: string
   *                description: URL of submission code repository.
   *              tags:
   *                type: string
   *                description: tags.
   *              test_ids:
   *                type: array
   *                items:
   *                  type: string
   *                  format: uuid
   *                description: IDs of tests to run.
   *              scenario_ids:
   *                type: object
   *                nullable: true
   *                additionalProperties:
   *                  type: array
   *                  items:
   *                    type: string
   *                    format: uuid
   *                description: Admin only. Scenario IDs to run, per test ID (each key must be in test_ids). A test without a key runs all its scenarios.
   *            required:
   *              - name
   *              - benchmark_id
   *              - test_ids
   *    responses:
   *      200:
   *        description: Created.
   *        content:
   *          application/json:
   *            schema:
   *              allOf:
   *                - $ref: "#/components/schemas/ApiResponse"
   *                - type: object
   *                  properties:
   *                    body:
   *                        type: object
   *                        properties:
   *                          id:
   *                            type: string
   *                            format: uuid
   *                            description: ID of submission.
   */
  postSubmissionSkipEnqueue: PostHandler<'/submissions/skip_enqueue'> = async (req, res, _next, _auth) => {
    const auth = _auth!
    this.checkCompleteness(req.body)
    await this.checkValidity(req.body)
    // save submission in db
    const sql = SqlService.getInstance()

    const authService = AuthService.getInstance()
    const isAdmin = authService.authorization(req, auth, ['Admin'])
    // only admins may restrict a submission to some scenarios (e.g. for integration tests)
    if (req.body.scenario_ids != null && !isAdmin) {
      throw new ControllerError('Only admins may restrict scenarios', 'scenario_ids', StatusCodes.FORBIDDEN)
    }
    const [dailyLimitReached, lastSubmitted] = await this.isDailyLimitReached(sql, auth)
    // allow users with Admin role to POST submissions beyond daily limit
    if (dailyLimitReached && !isAdmin) {
      this.respondError(
        req,
        res,
        { text: `Daily limit reached. Submitted at ${lastSubmitted}.` },
        undefined,
        undefined,
        StatusCodes.TOO_MANY_REQUESTS,
      )
      return
    }

    const deadlinePassed = await this.isDeadlinePassed(req.body.benchmark_id, sql)
    if (deadlinePassed && !isAdmin) {
      this.respondError(req, res, { text: 'Submission deadline has passed.' }, undefined, undefined, StatusCodes.GONE)
      return
    }

    let id!: string
    await sql.transaction(async (sql) => {
      const idRow = await sql.query`
      INSERT INTO submissions (
        benchmark_id,
        test_ids,
        scenario_ids,
        name,
        submission_data_url,
        code_repository,
        tags,
        submitted_at,
        submitted_by,
        submitted_by_username
      ) VALUES (
        ${req.body.benchmark_id},
        ${req.body.test_ids},
        ${req.body.scenario_ids ?? null},
        ${req.body.name},
        ${req.body.submission_data_url},
        ${req.body.code_repository ?? null},
        ${req.body.tags ?? null},
        current_timestamp,
        ${auth.sub ?? null},
        ${auth['preferred_username'] ?? null}
      )
      RETURNING id
    `
      id = idRow.at(0)?.['id']
      if (!id) {
        // a return would only leave the transaction's callback, and the handler would go on without an ID
        throw new ControllerError('could not insert submission', undefined)
      }
      await sql.query`
      INSERT INTO submission_statuses (
        submission_id,
        status,
        timestamp
      ) VALUES (
        ${id},
        'SUBMITTED',
        current_timestamp
      )
    `
    })
    // as in postSubmission: the dashboard lists every submission with its frontend link
    if (isTracing()) {
      const suiteId = await this.findSuiteId(req.body.benchmark_id, sql)
      traceSubmissions(id, { benchmarkId: req.body.benchmark_id, suiteId })
    }
    logger.info('All tests are offline loop, no celery task sent.')
    this.respond(req, res, { id })
  }

  /**
   * @swagger
   * /submissions:
   *  get:
   *    description: Lists all published submissions.
   *    parameters:
   *      - in: query
   *        name: benchmark_ids
   *        schema:
   *          type: array
   *          items:
   *            type: string
   *            format: uuid
   *        description: Filter submissions by benchmark.
   *        explode: false
   *    responses:
   *      200:
   *        description: Requested submissions.
   *        content:
   *          application/json:
   *            schema:
   *              allOf:
   *                - $ref: "#/components/schemas/ApiResponse"
   *                - type: object
   *                  properties:
   *                    body:
   *                      type: array
   *                      items:
   *                        type: object
   *                        properties:
   *                          id:
   *                            type: string
   *                            format: uuid
   *                          benchmark_id:
   *                            type: string
   *                            format: uuid
   *                          test_ids:
   *                            type: array
   *                            items:
   *                              type: string
   *                              format: uuid
   *                          scenario_ids:
   *                            type: object
   *                            nullable: true
   *                            additionalProperties:
   *                              type: array
   *                              items:
   *                                type: string
   *                                format: uuid
   *                            description: Scenario IDs run, per test ID; null when not restricted. Only for the submitter and admins, null for others.
   *                          name:
   *                            type: string
   *                          description:
   *                            type: string
   *                          submission_data_url:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          code_repository:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          tags:
   *                            type: string
   *                          submitted_at:
   *                            type: string
   *                          submitted_by:
   *                            type: string
   *                            format: uuid
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          submitted_by_username:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          status:
   *                            type: string
   *                          published:
   *                            type: boolean
   */
  getSubmissions: GetHandler<'/submissions'> = async (req, res, _next, auth) => {
    const benchmarkIds = req.query['benchmark_ids']?.split(',')

    const sql = SqlService.getInstance()

    // per default, list for all benchmarks
    let whereBenchmark = sql.fragment`1=1`
    if (benchmarkIds) {
      whereBenchmark = sql.fragment`benchmark_id = ANY(${benchmarkIds})`
    }

    const submissions = await sql.query<SubmissionRow>`
        SELECT * FROM submissions
        LEFT JOIN LATERAL (
          SELECT status FROM submission_statuses
          WHERE submission_statuses.submission_id = submissions.id
          ORDER BY timestamp DESC
          LIMIT 1
        ) AS status ON true
        WHERE
          published = true AND
          ${whereBenchmark}
      `
    this.respond(req, res, redactSubmissions(req, auth, submissions))
  }

  /**
   * @swagger
   * /submissions/own:
   *  get:
   *    description: Lists own submissions.
   *    security:
   *      - oauth2: [user]
   *    responses:
   *      200:
   *        description: Requested submissions.
   *        content:
   *          application/json:
   *            schema:
   *              allOf:
   *                - $ref: "#/components/schemas/ApiResponse"
   *                - type: object
   *                  properties:
   *                    body:
   *                      type: array
   *                      items:
   *                        type: object
   *                        properties:
   *                          id:
   *                            type: string
   *                            format: uuid
   *                          benchmark_id:
   *                            type: string
   *                            format: uuid
   *                          test_ids:
   *                            type: array
   *                            items:
   *                              type: string
   *                              format: uuid
   *                          scenario_ids:
   *                            type: object
   *                            nullable: true
   *                            additionalProperties:
   *                              type: array
   *                              items:
   *                                type: string
   *                                format: uuid
   *                            description: Scenario IDs run, per test ID; null when not restricted. Only for the submitter and admins, null for others.
   *                          name:
   *                            type: string
   *                          description:
   *                            type: string
   *                          submission_data_url:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          code_repository:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          tags:
   *                            type: string
   *                          submitted_at:
   *                            type: string
   *                          submitted_by:
   *                            type: string
   *                            format: uuid
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          submitted_by_username:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          status:
   *                            type: string
   *                          published:
   *                            type: boolean
   */
  getOwnSubmissions: GetHandler<'/submissions/own'> = async (req, res, _next, _auth) => {
    const auth = _auth!
    const sql = SqlService.getInstance()

    const submissions = await sql.query<SubmissionRow>`
        SELECT * FROM submissions
        LEFT JOIN LATERAL (
          SELECT status FROM submission_statuses
          WHERE submission_statuses.submission_id = submissions.id
          ORDER BY timestamp DESC
          LIMIT 1
        ) AS status ON true
        WHERE
          submitted_by = ${auth.sub}
      `
    this.respond(req, res, redactSubmissions(req, auth, submissions))
  }

  /**
   * @swagger
   * /submissions/all:
   *  get:
   *    description: Lists all (incl. unpublished) submissions for benchmarks as admin.
   *    parameters:
   *      - in: query
   *        name: benchmark_ids
   *        schema:
   *          type: array
   *          items:
   *            type: string
   *            format: uuid
   *        description: Filter submissions by benchmark.
   *        explode: false
   *    security:
   *      - oauth2: [admin]
   *    responses:
   *      200:
   *        description: Requested submissions.
   *        content:
   *          application/json:
   *            schema:
   *              allOf:
   *                - $ref: "#/components/schemas/ApiResponse"
   *                - type: object
   *                  properties:
   *                    body:
   *                      type: array
   *                      items:
   *                        type: object
   *                        properties:
   *                          id:
   *                            type: string
   *                            format: uuid
   *                          benchmark_id:
   *                            type: string
   *                            format: uuid
   *                          test_ids:
   *                            type: array
   *                            items:
   *                              type: string
   *                              format: uuid
   *                          scenario_ids:
   *                            type: object
   *                            nullable: true
   *                            additionalProperties:
   *                              type: array
   *                              items:
   *                                type: string
   *                                format: uuid
   *                            description: Scenario IDs run, per test ID; null when not restricted. Only for the submitter and admins, null for others.
   *                          name:
   *                            type: string
   *                          description:
   *                            type: string
   *                          submission_data_url:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          code_repository:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          tags:
   *                            type: string
   *                          submitted_at:
   *                            type: string
   *                          submitted_by:
   *                            type: string
   *                            format: uuid
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          submitted_by_username:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          status:
   *                            type: string
   *                          published:
   *                            type: boolean
   */
  getAllSubmissions: GetHandler<'/submissions/all'> = async (req, res, _next, auth) => {
    const benchmarkIds = req.query['benchmark_ids']?.split(',')

    const sql = SqlService.getInstance()

    // per default, list for all benchmarks
    let whereBenchmark = sql.fragment`1=1`
    if (benchmarkIds) {
      whereBenchmark = sql.fragment`benchmark_id = ANY(${benchmarkIds})`
    }

    const submissions = await sql.query<SubmissionRow>`
        SELECT * FROM submissions
        WHERE
          ${whereBenchmark}
      `
    this.respond(req, res, redactSubmissions(req, auth, submissions))
  }

  /**
   * @swagger
   * /submissions/{submission_ids}:
   *  get:
   *    description: Get submissions.
   *    security:
   *      - {}
   *      - oauth2: [user]
   *    parameters:
   *      - in: path
   *        name: submission_ids
   *        description: Comma-separated list of submission IDs.
   *        required: true
   *        schema:
   *          type: array
   *          items:
   *            type: string
   *            format: uuid
   *    responses:
   *      200:
   *        description: Requested submissions.
   *        content:
   *          application/json:
   *            schema:
   *              allOf:
   *                - $ref: "#/components/schemas/ApiResponse"
   *                - type: object
   *                  properties:
   *                    body:
   *                      type: array
   *                      items:
   *                        type: object
   *                        properties:
   *                          id:
   *                            type: string
   *                            format: uuid
   *                          benchmark_id:
   *                            type: string
   *                            format: uuid
   *                          test_ids:
   *                            type: array
   *                            items:
   *                              type: string
   *                              format: uuid
   *                          scenario_ids:
   *                            type: object
   *                            nullable: true
   *                            additionalProperties:
   *                              type: array
   *                              items:
   *                                type: string
   *                                format: uuid
   *                            description: Scenario IDs run, per test ID; null when not restricted. Only for the submitter and admins, null for others.
   *                          name:
   *                            type: string
   *                          description:
   *                            type: string
   *                          submission_data_url:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          code_repository:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          tags:
   *                            type: string
   *                          submitted_at:
   *                            type: string
   *                          submitted_by:
   *                            type: string
   *                            format: uuid
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          submitted_by_username:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          status:
   *                            type: string
   *                          published:
   *                            type: boolean
   */
  getSubmissionByUuid: GetHandler<'/submissions/:submission_ids'> = async (req, res, _next, auth) => {
    const uuids = req.params.submission_ids.split(',')
    const sql = SqlService.getInstance()
    // per default, list only public submissions
    let wherePublished = sql.fragment`published = true`
    if (auth?.sub) {
      wherePublished = sql.fragment`(published = true OR submitted_by = ${auth.sub})`
    }
    // id=ANY - dev.003
    const submissions = await sql.query<SubmissionRow>`
        SELECT * FROM submissions
        LEFT JOIN LATERAL (
          SELECT status FROM submission_statuses
          WHERE submission_statuses.submission_id = submissions.id
          ORDER BY timestamp DESC
          LIMIT 1
        ) AS status ON true
        WHERE
          id=ANY(${uuids}) AND
          ${wherePublished}
        LIMIT ${uuids.length}
      `
    // return array - dev.002
    this.respondAfterPresenceCheck(req, res, redactSubmissions(req, auth, submissions), uuids)
  }

  /**
   * @swagger
   * /submissions/{submission_ids}:
   *  description: Publish submissions.
   *  patch:
   *    security:
   *      - oauth2: [user]
   *    parameters:
   *      - in: path
   *        name: submission_ids
   *        description: Comma-separated list of IDs.
   *        required: true
   *        schema:
   *          type: array
   *          items:
   *            type: string
   *            format: uuid
   *    requestBody:
   *      required: true
   *      content:
   *        application/json:
   *          schema:
   *            type: object
   *            properties:
   *              name:
   *                type: string
   *                description: Display name of submission.
   *              code_repository:
   *                type: string
   *                description: URL of submission code repository.
   *              published:
   *                type: boolean
   *                description: Whether submission is published.
   *    responses:
   *      410:
   *        description: Publishing or unpublishing after the benchmark's deadline (allowed for admins only).
   *      200:
   *        description: Submission patched.
   *        content:
   *          application/json:
   *            schema:
   *              allOf:
   *                - $ref: "#/components/schemas/ApiResponse"
   *                - type: object
   *                  properties:
   *                    body:
   *                      type: array
   *                      items:
   *                        type: object
   *                        properties:
   *                          id:
   *                            type: string
   *                            format: uuid
   *                          benchmark_id:
   *                            type: string
   *                            format: uuid
   *                          test_ids:
   *                            type: array
   *                            items:
   *                              type: string
   *                              format: uuid
   *                          scenario_ids:
   *                            type: object
   *                            nullable: true
   *                            additionalProperties:
   *                              type: array
   *                              items:
   *                                type: string
   *                                format: uuid
   *                            description: Scenario IDs run, per test ID; null when not restricted. Only for the submitter and admins, null for others.
   *                          name:
   *                            type: string
   *                          description:
   *                            type: string
   *                          submission_data_url:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          code_repository:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          tags:
   *                            type: string
   *                          submitted_at:
   *                            type: string
   *                          submitted_by:
   *                            type: string
   *                            format: uuid
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          submitted_by_username:
   *                            type: string
   *                            nullable: true
   *                            description: Only for the submitter and admins, null for others.
   *                          status:
   *                            type: string
   *                          published:
   *                            type: boolean
   */
  patchSubmissionByUuid: PatchHandler<'/submissions/:submission_ids'> = async (req, res, _next, _auth) => {
    logger.info(`patchSubmissionByUuid`)
    const auth = _auth!
    const authService = AuthService.getInstance()
    const uuids = req.params.submission_ids.split(',')
    logger.info(`patchSubmissionByUuid list ${uuids}`)
    const sql = SqlService.getInstance()
    // unless Admin, assert User only patches own submissions
    if (!authService.authorization(req, auth, ['Admin'])) {
      const submissionMismatches = await sql.query`
        SELECT reference
        FROM UNNEST(${uuids}::uuid[]) AS reference
        LEFT JOIN submissions ON id = reference
        WHERE id IS NULL OR submitted_by IS DISTINCT FROM ${auth.sub}
      `
      if (submissionMismatches.length) {
        throw new ControllerError('Cannot update submission', submissionMismatches, StatusCodes.FORBIDDEN)
      }
    }
    // assert only patchable fields are provided
    const submissionRow = req.body
    if (Object.keys(submissionRow).length > 0) {
      const keys = Object.keys(submissionRow) as (keyof SubmissionRow)[]
      keys.forEach((key) => {
        if (!(key in PATCHABLE_FIELDS)) {
          throw new ControllerError('Field is not patchable', key, StatusCodes.BAD_REQUEST)
        }
        // at least one of user's roles must be included in field access definition
        const authorizedRoles = PATCHABLE_FIELDS[key] || ([] as AuthRole[])
        if (!authService.authorization(req, auth, authorizedRoles)) {
          throw new ControllerError('Cannot patch field', key, StatusCodes.FORBIDDEN)
        }
      })
      // once a benchmark's deadline passed, its submissions stay published or unpublished, unless an admin changes
      // that; setting the value a submission already has passes without an error
      if (typeof submissionRow.published === 'boolean' && !authService.authorization(req, auth, ['Admin'])) {
        const closed = await sql.query`
          SELECT submissions.id FROM submissions
          JOIN benchmarks ON benchmarks.id = submissions.benchmark_id
          WHERE submissions.id=ANY(${uuids}) AND submissions.published IS DISTINCT FROM ${submissionRow.published}
            AND benchmarks.deadline IS NOT NULL AND NOW() > benchmarks.deadline
        `
        if (closed.length) {
          this.respondError(
            req,
            res,
            { text: 'Submission deadline has passed.' },
            undefined,
            undefined,
            StatusCodes.GONE,
          )
          return
        }
      }
      // restricted submissions ran only some scenarios, so their scores must not be published
      if (submissionRow.published) {
        const restricted = await sql.query`
          SELECT id FROM submissions
          WHERE id=ANY(${uuids}) AND scenario_ids IS NOT NULL
        `
        if (restricted.length) {
          throw new ControllerError(
            'Restricted submission cannot be published',
            restricted.map((r) => r['id']),
            StatusCodes.BAD_REQUEST,
          )
        }
      }
      const submissions = await sql.query<SubmissionRow>`
        UPDATE submissions SET ${sql.fragment(submissionRow)}
          WHERE id=ANY(${uuids})
          RETURNING *
      `
      logger.info(`rows ${submissions}`)
      // return array - dev.002
      this.respond(req, res, redactSubmissions(req, auth, submissions))
    } else {
      this.respond(req, res, [])
    }
  }

  /**
   * @swagger
   * /submissions/{submission_ids}/statuses:
   *  post:
   *    description: Inserts new submission status.
   *    security:
   *      - oauth2: [user]
   *    parameters:
   *      - in: path
   *        name: submission_ids
   *        description: Submission ID.
   *        required: true
   *        schema:
   *          type: array
   *          items:
   *            type: string
   *            format: uuid
   *    requestBody:
   *      required: true
   *      content:
   *        application/json:
   *          schema:
   *            type: object
   *            properties:
   *              status:
   *                type: string
   *                description: New submission status.
   *                enum: [SUBMITTED, STARTED, SUCCESS, FAILURE]
   *              message:
   *                type: string
   *                description: Submission status message.
   *            required:
   *              - status
   *    responses:
   *      200:
   *        description: Created.
   *        content:
   *          application/json:
   *            schema:
   *              allOf:
   *                - $ref: "#/components/schemas/ApiResponse"
   *                - type: object
   *                  properties:
   *                    body:
   *                      type: array
   *                      items:
   *                        type: object
   *                        properties:
   *                          submission_id:
   *                            type: string
   *                            format: uuid
   *                            description: ID of submission.
   *                          status:
   *                            type: string
   *                            description: Submission status.
   *                            enum: [SUBMITTED, STARTED, SUCCESS, FAILURE]
   *                          message:
   *                            type: string
   *                            description: Submission status message.
   *                          timestamp:
   *                            type: string
   */
  postSubmissionStatus: PostHandler<'/submissions/:submission_ids/statuses'> = async (req, res, _next, _auth) => {
    const auth = _auth!
    const authService = AuthService.getInstance()
    const uuids = req.params.submission_ids.split(',')
    const status = req.body.status
    const message = req.body?.message
    const sql = SqlService.getInstance()
    // valid if submissions exist
    const submissionMismatches = await sql.query`
      SELECT reference
      FROM UNNEST(${uuids}::uuid[]) AS reference
      LEFT JOIN submissions ON id = reference
      WHERE id IS NULL
    `
    if (submissionMismatches.length) {
      throw new ControllerError('Referenced submission does not exist', submissionMismatches, StatusCodes.BAD_REQUEST)
    }
    // unless Admin, assert User only posts status to own submissions
    if (!authService.authorization(req, auth, ['Admin'])) {
      const ownershipMismatches = await sql.query`
        SELECT reference
        FROM UNNEST(${uuids}::uuid[]) AS reference
               LEFT JOIN submissions ON id = reference
        WHERE submitted_by IS DISTINCT
        FROM ${auth.sub}
      `
      if (ownershipMismatches.length) {
        throw new ControllerError('Cannot update submission', ownershipMismatches, StatusCodes.FORBIDDEN)
      }
    }
    const statusInserts = uuids.map((uuid) => {
      return {
        submission_id: uuid,
        status: status,
        message: message ?? null,
        timestamp: sql.fragment`current_timestamp`,
      }
    })
    const statusRows = await sql.query<SubmissionStatusRow>`
      INSERT INTO submission_statuses ${sql.fragment(statusInserts, ['submission_id', 'status', 'message', 'timestamp'])}
      RETURNING *
    `
    this.respond(req, res, statusRows)
  }

  /**
   * @swagger
   * /submissions/{submission_ids}/statuses:
   *  get:
   *    description: Returns submission statuses, newest first. The submitter and admins get all statuses with their
   *      messages; others get only the newest status of a published submission, without its message, and nothing for
   *      an unpublished one.
   *    security:
   *      - {}
   *      - oauth2: [user]
   *    parameters:
   *      - in: path
   *        name: submission_ids
   *        description: Submission ID.
   *        required: true
   *        schema:
   *          type: array
   *          items:
   *            type: string
   *            format: uuid
   *    responses:
   *      200:
   *        description: Requested statuses.
   *        content:
   *          application/json:
   *            schema:
   *              allOf:
   *                - $ref: "#/components/schemas/ApiResponse"
   *                - type: object
   *                  properties:
   *                    body:
   *                      type: array
   *                      items:
   *                        type: object
   *                        properties:
   *                          submission_id:
   *                            type: string
   *                            format: uuid
   *                            description: ID of submission.
   *                          status:
   *                            type: string
   *                            description: Submission status.
   *                            enum: [SUBMITTED, STARTED, SUCCESS, FAILURE]
   *                          message:
   *                            type: string
   *                            nullable: true
   *                            description: Submission status message; null when there is none, and for callers other than the submitter and admins.
   *                          timestamp:
   *                            type: string
   */
  getStubmissionStatuses: GetHandler<'/submissions/:submission_ids/statuses'> = async (req, res, _next, auth) => {
    const uuids = req.params.submission_ids.split(',')
    const sql = SqlService.getInstance()
    const rows = await sql.query<SubmissionStatusRow & { submitted_by: string | null; published: boolean | null }>`
      SELECT submission_statuses.*, submissions.submitted_by, submissions.published
      FROM submission_statuses
      JOIN submissions ON submissions.id = submission_statuses.submission_id
      WHERE submission_id=ANY(${uuids})
      ORDER BY timestamp DESC
    `
    // newest first, so the first row seen per submission is its latest status
    const admin = isAdmin(req, auth)
    const seen = new Set<string>()
    const statusRows: SubmissionStatusRow[] = []
    for (const { submitted_by, published, ...status } of rows) {
      if (admin || isSubmitter(auth, submitted_by)) {
        statusRows.push(status)
      } else if (published && !seen.has(status.submission_id)) {
        statusRows.push({ ...status, message: null })
      }
      seen.add(status.submission_id)
    }
    this.respond(req, res, statusRows)
  }

  /**
   * The suite holding the benchmark, or `undefined`. Suites keep their benchmarks' IDs (`suites.benchmark_ids`), and
   * a benchmark belongs to one suite by convention only (CLAUDE.md, #767), so this takes the first match.
   */
  private async findSuiteId(benchmarkId: string, sql: SqlService): Promise<string | undefined> {
    const rows = await sql.query<{ id: string }>`
      SELECT id FROM suites
      WHERE ${benchmarkId} = ANY(benchmark_ids)
      LIMIT 1
    `
    return rows[0]?.id
  }

  private async isDeadlinePassed(benchmarkId: string, sql: SqlService): Promise<boolean> {
    const rows = await sql.query<{ deadline_passed: boolean }>`
      SELECT (deadline IS NOT NULL AND NOW() > deadline) AS deadline_passed
      FROM benchmarks
      WHERE id = ${benchmarkId}
    `
    return rows[0]?.deadline_passed ?? false
  }

  private async isDailyLimitReached(sql: SqlService, auth: JwtPayload) {
    const dailyLimitReached = false
    if (
      this.config?.submissions?.global?.dailyLimit != undefined &&
      this.config?.submissions?.global?.dailyLimit != null
    ) {
      // https://stackoverflow.com/questions/1888544/how-to-select-records-from-last-24-hours-using-sql
      const submissions = await sql.query<SubmissionRow>`
        SELECT *
        FROM submissions
        WHERE submitted_by = ${auth.sub} AND submitted_at >= NOW() - '1 day':: INTERVAL
        ORDER BY submitted_at ASC
      `
      if (submissions.length >= this.config.submissions.global.dailyLimit) {
        return [true, submissions.map((s) => s?.submitted_at).join(', ')]
      }
    }
    return [dailyLimitReached, '']
  }

  /**
   * Checks if the provided `resource` is complete.
   * @param resource Resource to check for completeness.
   * @throws {ControllerError} When check failed.
   */
  checkCompleteness(resource: StripId<SubmissionRow>) {
    // Check presence of required fields using simple nullish check to catch
    // empty strings as well.
    const missingFields: (keyof typeof resource)[] = []
    if (!resource.name) missingFields.push('name')
    if (!resource.benchmark_id) missingFields.push('benchmark_id')
    if (!resource.test_ids || resource.test_ids.length === 0) missingFields.push('test_ids')
    if (missingFields.length) {
      throw new ControllerError('Required field is missing value', missingFields, StatusCodes.BAD_REQUEST)
    }
  }

  // not using `validate` to keep the `checkX` pattern up
  /**
   * Checks if all values in the provided `resource` are valid.
   * @param resource Resource to validate.
   * @throws {ControllerError} When check failed.
   */
  async checkValidity(resource: StripId<SubmissionRow>) {
    const sql = SqlService.getInstance()
    // returns an array of all ids (in benchmark_id) without matching db row
    const benchmarkMismatches = await sql.query`
      SELECT reference
      FROM UNNEST(${[resource.benchmark_id]}::uuid[]) AS reference
      LEFT JOIN benchmarks ON id = reference
      WHERE id IS NULL
    `
    if (benchmarkMismatches.length) {
      throw new ControllerError('Referenced benchmark does not exist', benchmarkMismatches, StatusCodes.BAD_REQUEST)
    }
    const testMismatches = await sql.query`
      SELECT reference
      FROM UNNEST(${resource.test_ids}::uuid[]) AS reference
      LEFT JOIN tests ON id = reference
      WHERE id IS NULL
    `
    if (testMismatches.length) {
      throw new ControllerError('Referenced test does not exist', testMismatches, StatusCodes.BAD_REQUEST)
    }
    const testBenchRelMismatches = await sql.query`
      SELECT reference
      FROM UNNEST(${resource.test_ids}::uuid[]) AS reference
      LEFT JOIN tests ON id = reference
      LEFT JOIN benchmarks ON tests.id = ANY(benchmarks.test_ids)
      WHERE benchmarks.id != ${resource.benchmark_id}
    `
    if (testBenchRelMismatches.length) {
      throw new ControllerError(
        'Referenced test does not exist in benchmark',
        testBenchRelMismatches,
        StatusCodes.BAD_REQUEST,
      )
    }
    // a restriction is a non-empty object; every restricted test must be in test_ids, with a non-empty list of its
    // own scenarios, without duplicates
    if (resource.scenario_ids != null) {
      if (
        typeof resource.scenario_ids !== 'object' ||
        Array.isArray(resource.scenario_ids) ||
        Object.keys(resource.scenario_ids).length === 0
      ) {
        throw new ControllerError(
          'Restricted scenarios must map test IDs to scenario IDs',
          'scenario_ids',
          StatusCodes.BAD_REQUEST,
        )
      }
      const restrictedTestIds = Object.keys(resource.scenario_ids)
      const tests = await sql.query<TestDefinitionRow>`
        SELECT * FROM tests
        WHERE id=ANY(${restrictedTestIds.filter((testId) => resource.test_ids.includes(testId))})
      `
      const scenarioMismatches = restrictedTestIds.flatMap((testId) => {
        const scenarioIds = resource.scenario_ids![testId]
        const test = tests.find((t) => t.id === testId)
        if (
          !test ||
          !Array.isArray(scenarioIds) ||
          scenarioIds.length === 0 ||
          new Set(scenarioIds).size !== scenarioIds.length
        )
          return [{ test: testId }]
        return scenarioIds
          .filter((scenarioId) => !test.scenario_ids.includes(scenarioId))
          .map((scenarioId) => ({ test: testId, scenario: scenarioId }))
      })
      if (scenarioMismatches.length) {
        throw new ControllerError(
          'Restricted scenarios do not match the tests',
          scenarioMismatches,
          StatusCodes.BAD_REQUEST,
        )
      }
    }
  }
}
