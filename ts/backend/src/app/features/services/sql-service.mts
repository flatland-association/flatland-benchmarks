import { Span, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api'
import postgres from 'postgres'
import { configuration } from '../config/config.mjs'
import { Service } from './service.mjs'

// a no-op tracer unless the OpenTelemetry SDK runs (src/instrumentation/)
const tracer = trace.getTracer('fab-backend-sql')

/**
 * Runs one query in a client span of its own, since postgres.js has no OpenTelemetry instrumentation. The span
 * carries the statement as sent, with its parameters as placeholders (`$1`), never their values: tokens and
 * submitters' data stay out of the traces. An error sets only its SQLSTATE code, since Postgres' messages can quote
 * values.
 * @param database Database name, for `db.name`.
 * @param run Starts the query; called inside the span, so the query runs in its context.
 */
export function traceQuery<R extends { statement: postgres.Statement }>(
  database: string,
  run: () => Promise<R>,
): Promise<R> {
  return tracer.startActiveSpan(
    'postgresql',
    { kind: SpanKind.CLIENT, attributes: { 'db.system': 'postgresql', 'db.name': database } },
    (span) =>
      run().then(
        (result) => {
          setStatement(span, result.statement?.string)
          span.end()
          return result
        },
        (error: unknown) => {
          // with `debug: true`, postgres.js adds the failed statement as `query` (and its values as `parameters`)
          setStatement(span, (error as { query?: unknown }).query)
          const code = (error as { code?: unknown }).code
          span.setStatus({ code: SpanStatusCode.ERROR, message: typeof code === 'string' ? code : 'query failed' })
          span.end()
          throw error
        },
      ),
  )
}

function setStatement(span: Span, statement: unknown) {
  if (typeof statement !== 'string') return
  span.setAttribute('db.statement', statement)
  // e.g. "SELECT", the span's name as OpenTelemetry's conventions suggest
  const operation = /^\s*(\w+)/.exec(statement)?.[1]
  if (operation) span.updateName(operation.toUpperCase())
}

/**
 * Interface wrapping postgres' sql template tag in `query`, which is itself
 * also a template tag, but returns the resulting rows.
 */
export interface WrappedSql<SQL extends postgres.Sql> {
  // must extends object | undefined otherwise it's not usable in RowList
  /**
   * Template tag to make SQL queries. Side effects depend on implementation.
   * @throws postgres.Error
   * @example
   * ```ts
   * sql.query`DROP DATABASE benchmarks`
   * ```
   * @see {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Template_literals#tagged_templates | Tagged Templates}
   */
  query<T extends object | undefined = postgres.Row>(
    strings: TemplateStringsArray,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...params: postgres.ParameterOrFragment<any>[]
  ): Promise<postgres.RowList<T[]>>
  fragment: SQL
}

/**
 * Service class providing common SQL functionality.
 */
export class SqlService extends Service implements WrappedSql<postgres.Sql> {
  /**
   * Postgres notices that occurred during `query`. Is reset to `undefined`
   * upon invoking `query` or `transaction`.
   */
  notices?: postgres.Notice[]

  /**
   * Postgres statements from `query`. Is reset to `undefined` upon invoking
   * `query` or `transaction`.
   */
  statements?: postgres.Statement[]

  /**
   * Template tag to make SQL queries. All notices raised during query execution
   * are written to {@link notices}, which in turn are emptied at the start of
   * `query`.
   * @throws postgres.Error
   * @example
   * ```ts
   * sqlService.query`DROP DATABASE benchmarks`
   * ```
   * @see {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Template_literals#tagged_templates | Tagged Templates}
   */
  query<T extends object | undefined = postgres.Row>(
    strings: TemplateStringsArray,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...params: postgres.ParameterOrFragment<any>[]
  ): Promise<postgres.RowList<T[]>> {
    this.notices = undefined
    this.statements = undefined
    return traceQuery(this.config.postgres.database, () =>
      this._query<T[]>(strings, ...params).then((q) => {
        this.statements ??= []
        this.statements.push(q.statement)
        return q
      }),
    )
  }

  private _query

  /**
   * Alias for the original postgres template tag for nested queries.
   */
  fragment

  /**
   * Begins a transaction. The transaction queries are executed in the callback.
   * The use of `sql.query` within the callback won't reset {@link notices} or
   * {@link statements} for debugging purposes.
   * @param transactions Callback with a WrappedSql object for this transaction.
   * @example
   * ```ts
   * // The re-use of `sql` is intentional - prevents accidentally accessing
   * // parent sql from within transaction.
   * await sql.transaction(async (sql) => {
   *   await sql.query`INSERT INTO results ${sql.fragment(results)}`
   * })
   * ```
   */
  async transaction(transactions: (sql: WrappedSql<postgres.TransactionSql>) => Promise<unknown>) {
    this.notices = undefined
    this.statements = undefined
    await this._query.begin(async (postgresql) => {
      const wrappedSql: WrappedSql<postgres.TransactionSql> = {
        query: <T extends object | undefined>(
          strings: TemplateStringsArray,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ...params: postgres.ParameterOrFragment<any>[]
        ) => {
          return traceQuery(this.config.postgres.database, () =>
            postgresql<T[]>(strings, ...params).then((q) => {
              this.statements ??= []
              this.statements.push(q.statement)
              return q
            }),
          )
        },
        fragment: postgresql,
      }
      await transactions(wrappedSql)
    })
  }

  constructor(config: configuration) {
    super(config)

    this._query = postgres({
      host: this.config.postgres.host,
      port: this.config.postgres.port,
      user: this.config.postgres.user,
      password: this.config.postgres.password,
      database: this.config.postgres.database,
      // adds the failed statement to errors; the logger leaves out its parameters (log-redaction.mts)
      debug: true,
      connection: { TimeZone: 'UTC' },
      // default onnotice console.logs, overwrite that to push to notices
      // notices is emptied upon query()
      onnotice: (notice) => {
        this.notices ??= []
        this.notices.push(notice)
      },
    })

    this.fragment = this._query
  }
}

/**
 * Returns an object based off current SqlService state.
 * @param sql SqlService instance
 */
export function dbgSqlState(sql: SqlService) {
  return {
    notices: sql.notices,
    statement: sql.statements,
  }
}
