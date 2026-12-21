import { context, trace } from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { isTracing, traceLogFields, traceSubmissions } from './telemetry.mjs'

describe('telemetry', () => {
  const exporter = new InMemorySpanExporter()
  const contextManager = new AsyncLocalStorageContextManager()

  beforeAll(() => {
    context.setGlobalContextManager(contextManager.enable())
    trace.setGlobalTracerProvider(new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }))
  })

  afterAll(() => {
    trace.disable()
    context.disable()
  })

  beforeEach(() => exporter.reset())

  it('gives no log fields outside a span', () => {
    expect(traceLogFields()).toBe('')
  })

  it('gives the active span IDs as log fields', () => {
    trace.getTracer('test').startActiveSpan('request', (span) => {
      const { traceId, spanId } = span.spanContext()
      expect(traceLogFields()).toBe(` trace_id=${traceId} span_id=${spanId}`)
      span.end()
    })
  })

  it('marks the active span with the submission IDs', () => {
    trace.getTracer('test').startActiveSpan('request', (span) => {
      traceSubmissions('a,b')
      traceSubmissions(undefined)
      span.end()
    })
    expect(exporter.getFinishedSpans()[0].attributes['submission_id']).toBe('a,b')
  })

  it('marks the active span with the submission scope', () => {
    trace.getTracer('test').startActiveSpan('request', (span) => {
      traceSubmissions('a', { benchmarkId: 'b', suiteId: 's' })
      span.end()
    })
    const attributes = exporter.getFinishedSpans()[0].attributes
    expect(attributes['submission_id']).toBe('a')
    expect(attributes['benchmark_id']).toBe('b')
    expect(attributes['suite_id']).toBe('s')
  })

  it('leaves out an unknown suite', () => {
    trace.getTracer('test').startActiveSpan('request', (span) => {
      traceSubmissions('a', { benchmarkId: 'b', suiteId: undefined })
      span.end()
    })
    expect(exporter.getFinishedSpans()[0].attributes).not.toHaveProperty('suite_id')
  })

  it('tells whether a span records', () => {
    expect(isTracing()).toBe(false)
    trace.getTracer('test').startActiveSpan('request', (span) => {
      expect(isTracing()).toBe(true)
      span.end()
    })
  })

  it('does nothing outside a span', () => {
    expect(() => traceSubmissions('a')).not.toThrow()
    expect(exporter.getFinishedSpans()).toHaveLength(0)
  })
})
