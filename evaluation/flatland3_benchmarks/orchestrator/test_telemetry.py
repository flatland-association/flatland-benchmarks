import pytest
from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from opentelemetry.trace import StatusCode

import telemetry
from orchestration_job import make_orchestration_job_definition
from orchestrator import K8sFlatlandBenchmarksOrchestrator

_exporter = InMemorySpanExporter()
trace.set_tracer_provider(TracerProvider())
trace.get_tracer_provider().add_span_processor(SimpleSpanProcessor(_exporter))
_tracer = trace.get_tracer("test")


@pytest.fixture(autouse=True)
def reset_exporter():
  _exporter.clear()


def _orch_config():
  return {
    "submission_id": "subi",
    "orchestrator_image": "orchestrator:test",
    "service_account_name": "orchestrator",
    "orchestration_job_active_deadline_seconds": 60,
    "submissions_pvc": "submissions",
    "orchestration_job_k8s_resource_allocation": None,
    "kubernetes_namespace": "ns",
    "submission_data_url": "ghcr.io/agent",
  }


def test_no_traceparent_outside_a_trace():
  assert telemetry.traceparent_env() == {}


def test_traceparent_round_trip():
  with _tracer.start_as_current_span("celery task") as task_span:
    env = telemetry.traceparent_env()
  assert set(env) == {"TRACEPARENT"}

  with telemetry.orchestration_span("subi", env=env):
    pass
  orchestration = next(s for s in _exporter.get_finished_spans() if s.name == "orchestration subi")
  assert orchestration.context.trace_id == task_span.get_span_context().trace_id
  assert orchestration.parent.span_id == task_span.get_span_context().span_id
  assert orchestration.attributes["submission_id"] == "subi"


def test_orchestration_job_gets_the_trace_context_and_exporter(monkeypatch):
  monkeypatch.setenv("OTEL_TRACES_EXPORTER", "otlp")
  monkeypatch.setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://alloy:4318")
  with _tracer.start_as_current_span("celery task"):
    definition = make_orchestration_job_definition(_orch_config())
  env = {e["name"]: e["value"] for e in definition["spec"]["template"]["spec"]["containers"][0]["env"]}
  assert env["TRACEPARENT"].startswith("00-")
  assert env["OTEL_TRACES_EXPORTER"] == "otlp"
  assert env["OTEL_EXPORTER_OTLP_ENDPOINT"] == "http://alloy:4318"


def test_scenario_job_gets_no_trace_context():
  orchestrator = K8sFlatlandBenchmarksOrchestrator(
    submission_id="subi", batch_api=None, core_api=None, aws_endpoint_url=None, aws_access_key_id="ignore-me",
    aws_secret_access_key="ignore-me", s3_bucket=None, kubernetes_namespace="ns", active_deadline_seconds=60,
    submissions_pvc="submissions", environments_pvc="environments", environments_zip="envs.zip",
  )
  with _tracer.start_as_current_span("orchestration"):
    definition = orchestrator._make_submission_definition("ghcr.io/agent", "test", "scenario", "scenario.pkl")
  for container in definition["spec"]["template"]["spec"]["containers"]:
    assert all(not e["name"].startswith(("TRACEPARENT", "OTEL_")) for e in container.get("env") or [])


def test_scenario_span_outcome_and_failure():
  with telemetry.scenario_span("subi", "test", "s1") as span:
    span.set_attribute("outcome", "Complete")
  with pytest.raises(ValueError):
    with telemetry.scenario_span("subi", "test", "s2"):
      raise ValueError("token=secret")

  ok, failed = _exporter.get_finished_spans()
  assert ok.name == "scenario s1"
  assert dict(ok.attributes) == {"submission_id": "subi", "test_id": "test", "scenario_id": "s1", "outcome": "Complete"}
  assert failed.status.status_code == StatusCode.ERROR
  assert failed.status.description == "ValueError"
  assert failed.events == ()


def test_setup_tracing_is_off_without_exporter(monkeypatch):
  monkeypatch.delenv("OTEL_TRACES_EXPORTER", raising=False)
  assert telemetry.setup_tracing() is False


def test_log_submission_id_ends_task_lines_with_the_task_id():
  import io
  import logging
  from celery import Celery
  stream = io.StringIO()
  handler = logging.StreamHandler(stream)
  test_logger = logging.getLogger("test_log_submission_id")
  test_logger.handlers, test_logger.propagate = [handler], False
  test_logger.setLevel(logging.INFO)
  telemetry.log_submission_id(test_logger, "%(message)s")
  app = Celery("test", set_as_current=False)
  app.conf.task_always_eager = True

  @app.task(bind=True)
  def task(self):
    test_logger.info("inside")

  test_logger.info("outside")
  task.apply(task_id="f1c0b9e6-1d2a-4c3b-9e8f-0a1b2c3d4e5f")
  assert stream.getvalue().splitlines() == ["outside submission_id=???", "inside submission_id=f1c0b9e6-1d2a-4c3b-9e8f-0a1b2c3d4e5f"]
