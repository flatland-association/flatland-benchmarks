import { SpanKind, SpanStatusCode, trace } from '@opentelemetry/api'
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace'
import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { loadConfig } from '../config/config.mjs'
import { SqlService, traceQuery } from './sql-service.mjs'

describe('SQL Service', () => {
  beforeAll(() => {
    const config = loadConfig()

    // All tests in this unit test test the services error behavior.
    // To enforce that, set an unreachable port.
    config.postgres.host = 'nix.com'
    config.postgres.port = 1 // do not use 0 - would fall back to default

    SqlService.create(config)
  })

  it('is instantiated despite faulty config', () => {
    const sql = SqlService.getInstance()
    expect(sql).toBeTruthy()
  })

  it('aborts and throws error on error', async () => {
    const sql = SqlService.getInstance()
    await expect(async () => {
      await sql.query`SELECT * FROM fields`
    }).rejects.toThrow()
  })
})

describe('SQL Service traces', () => {
  const exporter = new InMemorySpanExporter()

  beforeAll(() => {
    trace.setGlobalTracerProvider(new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }))
  })

  afterAll(() => trace.disable())

  beforeEach(() => exporter.reset())

  it('traces a query with its statement, without the parameter values', async () => {
    const statement = { string: 'select * from fields where id = $1' } as postgres.Statement
    const result = Object.assign([], { statement })
    await traceQuery('benchmarks', () => Promise.resolve(result))

    const [span] = exporter.getFinishedSpans()
    expect(span.name).toBe('SELECT')
    expect(span.kind).toBe(SpanKind.CLIENT)
    expect(span.attributes).toEqual({
      'db.system': 'postgresql',
      'db.name': 'benchmarks',
      'db.statement': 'select * from fields where id = $1',
    })
  })

  it('marks a failed query with its SQLSTATE only, not its message or values', async () => {
    const error = Object.assign(new Error('invalid input syntax for type uuid: "secret-value"'), {
      code: '22P02',
      query: 'select * from submissions where id = $1',
      parameters: ['secret-value'],
    })
    await expect(traceQuery('benchmarks', () => Promise.reject(error))).rejects.toBe(error)

    const [span] = exporter.getFinishedSpans()
    expect(span.status).toEqual({ code: SpanStatusCode.ERROR, message: '22P02' })
    expect(span.attributes['db.statement']).toBe('select * from submissions where id = $1')
    expect(JSON.stringify(span.attributes)).not.toContain('secret-value')
    expect(span.events).toHaveLength(0)
  })
})
