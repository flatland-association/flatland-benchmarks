"""
Integration test of the compose profile `observability` (observability/README.md): submits to the flatland3 benchmark
and checks that the submission's traces, logs and span metrics arrive, read through Grafana's datasource proxy (so the
provisioned datasources are tested too).

    cd evaluation/flatland3_benchmarks
    OAUTHLIB_INSECURE_TRANSPORT=1 PYTHONPATH=../../test_common:orchestrator pytest -s test_containers_observability.py

How the stack is handled (`test_common/docker_compose_fixture.py`):

- default, "up and down": stops a stack that is already up, starts it fresh, stops it after the test;
- `KEEP_RUNNING=true`, "keep running": reuses the stack if it is fully up, else starts it; leaves it up afterwards, to
  explore the results in Grafana (the log ends with links for each submission). The reuse does not check the env the
  stack was started with: one started without `.env.observability` traces nothing, so stop it first;
- `ATTENDED=true`: never starts or stops anything (stack started by hand).

Stop it from the repo root: `docker compose --env-file .env.observability --profile full --profile observability down`.
"""
import json
import logging
import os
import time
import urllib.parse
from typing import Callable, Dict, List, Optional, TypeVar

import pytest
import requests

from fab_clientlib import SubmissionsPostRequest
from orchestrator_docker_compose import DockerComposeFlatlandBenchmarksOrchestrator
from test_util.container_helpers import DLA_SUBMISSION_IMAGE, authenticate, wait_for_completion

logger = logging.getLogger(__name__)

ENV_FILE = ".env.observability"
PROFILES = ["full", "observability"]

GRAFANA_URL = os.environ.get("GRAFANA_URL", "http://localhost:3000")
BENCHMARK_ID = "f669fb8d-80ac-4ba7-8875-0a33ed5d30b9"
TEST_0 = "4ecdb9f4-e2ff-41ff-9857-abe649c19c50"  # 2 scenarios
TEST_1 = "5206f2ee-d0a9-405b-8da3-93625e169811"  # 3 scenarios
BACKEND_SERVICE = "fab-backend-fab"
ORCHESTRATOR_SERVICE = "flatland3-benchmarks-orchestrator"
# Alloy batches, Tempo flushes, Prometheus gets remote writes: allow for some delay
TIMEOUT_SECONDS = float(os.environ.get("OBSERVABILITY_TIMEOUT_SECONDS", "180"))

T = TypeVar("T")


@pytest.mark.usefixtures("test_containers_fixture")
@pytest.mark.parametrize("tests", [[TEST_0], [TEST_0, TEST_1]], ids=["short-Test_0", "long-Test_0,Test_1"])
def test_submission_traces_logs_and_metrics(tests: List[str]):
  start_ns = time.time_ns()
  submission_id = _submit(tests)
  wait_for_completion(submission_id)
  scenario_ids = [s for t in tests for s in DockerComposeFlatlandBenchmarksOrchestrator.TEST_TO_SCENARIO_IDS[t]]

  # traces: one trace from the backend's request to every scenario
  trace_id, spans = _eventually(lambda: _submission_trace(submission_id, start_ns, len(scenario_ids)), "trace of the submission with all scenarios")
  services = {s["service"] for s in spans}
  assert BACKEND_SERVICE in services, f"backend span missing in trace {trace_id}: the backend -> Celery link is broken ({services})"
  assert ORCHESTRATOR_SERVICE in services, services
  scenario_spans = {s["name"]: s for s in spans if s["name"].startswith("scenario ")}
  assert set(scenario_spans) == {f"scenario {s}" for s in scenario_ids}
  for span in scenario_spans.values():
    assert span["attributes"].get("submission_id") == submission_id
    assert span["attributes"].get("outcome") == "Complete"
  assert any(s["attributes"].get("db.system") == "postgresql" for s in spans if s["service"] == BACKEND_SERVICE), "no database span"

  # logs: the submission's lines from backend and orchestrator, and the backend's lines linked to the trace
  apps = _eventually(lambda: _log_apps(f'{{stage="local"}} | submission_id="{submission_id}"', start_ns, {"fab-backend", "flatland3-benchmarks-orchestrator"}),
                     "log lines with submission_id from backend and orchestrator")
  logger.info(f"log lines with submission_id={submission_id} from {apps}")
  _eventually(lambda: _log_apps(f'{{stage="local", app="fab-backend"}} | trace_id="{trace_id}"', start_ns, {"fab-backend"}), "backend log lines with trace_id")

  # metrics: span metrics of the scenarios and the backend's requests
  _eventually(lambda: _metric_at_least(
    f'sum(traces_span_metrics_calls_total{{stage="local", service_name="{ORCHESTRATOR_SERVICE}", span_name=~"scenario .*"}})', len(scenario_ids)),
    "scenario span metrics")
  _eventually(lambda: _metric_at_least(f'sum(traces_span_metrics_calls_total{{stage="local", service_name="{BACKEND_SERVICE}", span_kind="SPAN_KIND_SERVER"}})', 1),
              "backend request span metrics")

  # Keycloak's user event metrics are scraped: the token request of _submit is a client_login event
  _eventually(lambda: _metric_at_least('sum(keycloak_user_events_total{stage="local", realm="flatland", event="client_login"})', 1),
              "Keycloak user event metrics")
  # ... and the same token request is a line of Keycloak's HTTP access log
  _eventually(lambda: _log_apps('{stage="local", app="keycloak"} |= "org.keycloak.http.access-log" |= "POST /realms/flatland/protocol/openid-connect/token"',
                                start_ns, {"keycloak"}), "Keycloak access log line of the token request")

  # dashboards are provisioned
  for uid in ("fab-requests", "fab-submissions", "nge-requests", "keycloak-events"):
    assert _grafana_get(f"/api/dashboards/uid/{uid}").status_code == 200, uid

  _log_links(submission_id, trace_id)


def _submit(tests: List[str]) -> str:
  res = authenticate().submissions_post(SubmissionsPostRequest(
    benchmark_id=BENCHMARK_ID,
    name="observability-integration-test",
    submission_data_url=DLA_SUBMISSION_IMAGE,
    test_ids=tests,
  ))
  submission_id = str(res.body.id)
  logger.info(f"submitted submission_id={submission_id} for tests {tests}")
  return submission_id


def _grafana_get(path: str, params: Optional[Dict[str, str]] = None) -> requests.Response:
  return requests.get(f"{GRAFANA_URL}{path}", params=params, headers={"Accept": "application/json"}, timeout=30)


def _proxy(uid: str, path: str, params: Dict[str, str]) -> dict:
  response = _grafana_get(f"/api/datasources/proxy/uid/{uid}{path}", params)
  response.raise_for_status()
  return response.json()


def _eventually(check: Callable[[], Optional[T]], what: str) -> T:
  """Calls `check` until it returns a value other than None or False, or fails after TIMEOUT_SECONDS."""
  deadline = time.time() + TIMEOUT_SECONDS
  last_error = None
  while time.time() < deadline:
    try:
      result = check()
      if result:
        return result
    except (requests.RequestException, ValueError, KeyError) as e:
      last_error = e
    time.sleep(5)
  pytest.fail(f"no {what} after {TIMEOUT_SECONDS:.0f}s (last error: {last_error})")


def _submission_trace(submission_id: str, start_ns: int, n_scenarios: int):
  """The trace holding the submission's scenario spans, as (trace_id, spans), or None while incomplete."""
  found = _proxy("tempo", "/api/search", {
    "q": f'{{ span.submission_id = "{submission_id}" }}',
    "start": str(start_ns // 1_000_000_000 - 60),
    "end": str(int(time.time()) + 60),
    "limit": "20",
  })
  for summary in found.get("traces", []):
    trace_id = summary["traceID"]
    spans = _spans(_proxy("tempo", f"/api/traces/{trace_id}", {}))
    if sum(1 for s in spans if s["name"].startswith("scenario ")) >= n_scenarios:
      return trace_id, spans
  return None


def _spans(trace: dict) -> List[dict]:
  """Flattens Tempo's OTLP JSON into [{service, name, attributes}]."""

  def attrs(items):
    return {a["key"]: next(iter(a.get("value", {}).values()), None) for a in items or []}

  result = []
  for batch in trace.get("batches") or trace.get("resourceSpans") or trace.get("trace", {}).get("resourceSpans", []):
    service = attrs(batch.get("resource", {}).get("attributes")).get("service.name")
    for scope in batch.get("scopeSpans") or batch.get("instrumentationLibrarySpans") or []:
      for span in scope.get("spans", []):
        result.append({"service": service, "name": span.get("name", ""), "attributes": attrs(span.get("attributes"))})
  return result


def _log_apps(query: str, start_ns: int, expected_apps: set):
  """The `app` labels of the matching log streams, if they cover `expected_apps`, else None."""
  data = _proxy("loki", "/loki/api/v1/query_range", {
    "query": query, "start": str(start_ns - 60_000_000_000), "end": str(time.time_ns() + 60_000_000_000), "limit": "1000",
  })
  apps = {stream["stream"].get("app") for stream in data["data"]["result"] if stream.get("values")}
  return apps if expected_apps <= apps else None


def _metric_at_least(query: str, minimum: float) -> bool:
  data = _proxy("prometheus", "/api/v1/query", {"query": query})
  values = [float(r["value"][1]) for r in data["data"]["result"]]
  logger.info(f"{query} = {values}")
  return bool(values) and values[0] >= minimum


def _log_links(submission_id: str, trace_id: str) -> None:
  """Grafana links to explore the submission, e.g. with KEEP_RUNNING=true."""
  logs = {"datasource": "loki", "queries": [{"refId": "A", "expr": f'{{stage="local"}} | submission_id="{submission_id}"'}], "range": {"from": "now-1h", "to": "now"}}
  traces = {"datasource": "tempo", "queries": [{"refId": "A", "queryType": "traceql", "query": trace_id}], "range": {"from": "now-1h", "to": "now"}}
  logger.warning(
    f"\nsubmission_id={submission_id} trace_id={trace_id}\n"
    f"  logs:        {GRAFANA_URL}/explore?left={urllib.parse.quote(json.dumps(logs))}\n"
    f"  trace:       {GRAFANA_URL}/explore?left={urllib.parse.quote(json.dumps(traces))}\n"
    f"  submissions: {GRAFANA_URL}/d/fab-submissions?var-stage=local&var-submission_id={submission_id}\n"
    f"  requests:    {GRAFANA_URL}/d/fab-requests?var-stage=local")
