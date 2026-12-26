"""
OpenTelemetry tracing for the Flatland 3 benchmarks orchestrator.

Does nothing unless `OTEL_TRACES_EXPORTER` is set: `otlp` sends spans by OTLP/HTTP to `OTEL_EXPORTER_OTLP_ENDPOINT`,
`console` prints them (to check the trace context without a collector). Service name and resource attributes come
from `OTEL_SERVICE_NAME` and `OTEL_RESOURCE_ATTRIBUTES`, as everywhere (flatland-benchmarks `observability/README.md`).

The trace of a submission (flatland-benchmarks `observability/README.md`, "Traces of an evaluation"):

- the Celery worker continues the backend's trace from the task message's `traceparent` header (Celery's
  instrumentation, started per worker process by `setup_tracing`);
- `queue_consumer` hands the context on to the orchestration Job in its env as `TRACEPARENT` (`traceparent_env`), and
  `orchestration_job.py` continues it from there (`context_from_env`);
- every scenario gets a span of its own around its container or Job (`scenario_span`). The participant's container
  itself gets no trace context and no SDK: it runs untrusted code.

Every log line of a Celery task ends with `submission_id=<id>` (`log_submission_id`), so Loki finds a submission's
lines (flatland-benchmarks `observability/alloy/pipeline.alloy`).
"""
import logging
import os
from contextlib import contextmanager
from typing import Dict, Iterator, Optional

from celery.app.log import TaskFormatter
from opentelemetry import context, trace
from opentelemetry.context import Context
from opentelemetry.trace import Span, Status, StatusCode
from opentelemetry.trace.propagation.tracecontext import TraceContextTextMapPropagator

logger = logging.getLogger(__name__)

DEFAULT_SERVICE_NAME = "flatland3-benchmarks-orchestrator"
TRACEPARENT = "TRACEPARENT"
SUBMISSION_ID_LOG_SUFFIX = " submission_id=%(task_id)s"

_propagator = TraceContextTextMapPropagator()
_tracer = trace.get_tracer(__name__)
_provider = None


def setup_tracing(instrument_celery: bool = True) -> bool:
  """
  Starts the SDK if `OTEL_TRACES_EXPORTER` names an exporter; call it once per process (in a Celery worker from the
  `worker_process_init` signal, as the batch exporter's thread doesn't survive a fork).

  Returns whether tracing runs.
  """
  global _provider
  exporter_name = os.environ.get("OTEL_TRACES_EXPORTER", "none").strip().lower()
  if exporter_name in ("", "none") or _provider is not None:
    return _provider is not None

  from opentelemetry.sdk.resources import Resource, SERVICE_NAME
  from opentelemetry.sdk.trace import TracerProvider
  from opentelemetry.sdk.trace.export import BatchSpanProcessor, ConsoleSpanExporter, SimpleSpanProcessor

  if exporter_name == "console":
    processor = SimpleSpanProcessor(ConsoleSpanExporter())
  elif exporter_name == "otlp":
    from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
    processor = BatchSpanProcessor(OTLPSpanExporter())
  else:
    logger.warning(f"OTEL_TRACES_EXPORTER={exporter_name} not supported (otlp, console, none): tracing stays off.")
    return False

  # OTEL_SERVICE_NAME and OTEL_RESOURCE_ATTRIBUTES are read by Resource.create; the default name only fills a gap
  resource = Resource.create({SERVICE_NAME: os.environ.get("OTEL_SERVICE_NAME", DEFAULT_SERVICE_NAME)})
  _provider = TracerProvider(resource=resource)
  _provider.add_span_processor(processor)
  trace.set_tracer_provider(_provider)

  if instrument_celery:
    from opentelemetry.instrumentation.celery import CeleryInstrumentor
    CeleryInstrumentor().instrument()
  return True


def log_submission_id(logger: logging.Logger, fmt: str, use_color: bool = False) -> None:
  """
  Gives the logger's handlers Celery's `TaskFormatter` with `fmt` followed by `submission_id=<Celery task id>`: the task
  ID is the submission ID (the backend sends the task with it), "???" outside a task, which Alloy ignores. Call it from
  Celery's `after_setup_logger` (the root logger, which the modules' loggers use) and `after_setup_task_logger`
  (Celery's task logger, `get_task_logger`).
  """
  for handler in logger.handlers:
    handler.setFormatter(TaskFormatter(fmt + SUBMISSION_ID_LOG_SUFFIX, use_color=use_color))


def shutdown_tracing() -> None:
  """Flushes the last spans; for short-lived processes such as the orchestration Job."""
  if _provider is not None:
    _provider.shutdown()


def mark_submission(submission_id: str) -> None:
  """Sets `submission_id` on the current span (the Celery task's), so its trace is found by it."""
  trace.get_current_span().set_attribute("submission_id", submission_id)


def traceparent_env() -> Dict[str, str]:
  """The current span's context as `{"TRACEPARENT": ...}` for a Job's env, or `{}` outside a trace."""
  carrier: Dict[str, str] = {}
  _propagator.inject(carrier)
  return {TRACEPARENT: carrier["traceparent"]} if "traceparent" in carrier else {}


def context_from_env(env: Optional[Dict[str, str]] = None) -> Context:
  """The context handed on in `TRACEPARENT` (by `traceparent_env`), or the current context if there is none."""
  value = (os.environ if env is None else env).get(TRACEPARENT)
  if not value:
    return context.get_current()
  return _propagator.extract({"traceparent": value})


@contextmanager
def orchestration_span(submission_id: str, env: Optional[Dict[str, str]] = None) -> Iterator[Span]:
  """
  A span `orchestration <submission_id>` for the orchestration Job, continuing the trace handed on in `TRACEPARENT`
  (`context_from_env`), or a new trace if there is none.
  """
  token = context.attach(context_from_env(env))
  try:
    with _tracer.start_as_current_span(
      f"orchestration {submission_id}",
      attributes={"submission_id": submission_id},
      record_exception=False,
      set_status_on_exception=False,
    ) as span:
      try:
        yield span
      except BaseException as e:
        span.set_status(Status(StatusCode.ERROR, type(e).__name__))
        raise
  finally:
    context.detach(token)


@contextmanager
def scenario_span(submission_id: str, test_id: str, scenario_id: str) -> Iterator[Span]:
  """
  A span around one scenario's run (container or Job), `scenario <scenario_id>`. The caller sets `outcome` (e.g.
  `Complete`, `Failed`, a termination cause) with `span.set_attribute`; an exception marks the span as failed.
  """
  # exceptions only by their type: their messages may quote the submission data URL, which can carry credentials
  with _tracer.start_as_current_span(
    f"scenario {scenario_id}",
    attributes={"submission_id": submission_id, "test_id": test_id, "scenario_id": scenario_id},
    record_exception=False,
    set_status_on_exception=False,
  ) as span:
    try:
      yield span
    except BaseException as e:
      span.set_status(Status(StatusCode.ERROR, type(e).__name__))
      raise
