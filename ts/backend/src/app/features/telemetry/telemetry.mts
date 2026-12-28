import { isSpanContextValid, trace } from '@opentelemetry/api'

// All of these read or write the active span through OpenTelemetry's API: without the SDK
// (src/instrumentation/instrumentation.mts) there is no active span, and they do nothing.

/**
 * The active span's IDs as log fields, ` trace_id=<32 hex> span_id=<16 hex>`, or an empty string outside a span.
 * The logger's layout appends them to every line, so a log line leads to its trace (Grafana's Loki data source finds
 * `trace_id=` in the line).
 */
export function traceLogFields(): string {
  const spanContext = trace.getActiveSpan()?.spanContext()
  if (!spanContext || !isSpanContextValid(spanContext)) return ''
  return ` trace_id=${spanContext.traceId} span_id=${spanContext.spanId}`
}

/** Whether a span records the current request, i.e. whether extra work for span attributes pays off. */
export function isTracing(): boolean {
  return trace.getActiveSpan()?.isRecording() ?? false
}

/** Where a submission belongs: its benchmark, and the suite holding that benchmark, for the frontend link. */
export interface SubmissionScope {
  benchmarkId?: string
  suiteId?: string
}

/**
 * Marks the active span with the submissions a request is about (`submission_id`, comma-separated for several), so
 * a trace is found by the submission ID (`{ span.submission_id = "<id>" }` in TraceQL). With a scope, also with
 * `benchmark_id` and `suite_id`, from which Grafana builds the submission's frontend URL
 * (`/suites/<suite_id>/<benchmark_id>/submissions/<submission_id>`, the "FAB: evaluations" dashboard).
 * @param ids One ID, or a comma-separated list as in `/submissions/:submission_ids` (dev.005).
 * @param scope The submission's benchmark and suite, where known.
 */
export function traceSubmissions(ids: string | undefined, scope?: SubmissionScope): void {
  if (!ids) return
  const span = trace.getActiveSpan()
  if (!span) return
  span.setAttribute('submission_id', ids)
  if (scope?.benchmarkId) span.setAttribute('benchmark_id', scope.benchmarkId)
  if (scope?.suiteId) span.setAttribute('suite_id', scope.suiteId)
}
