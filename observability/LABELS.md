# Labels and fields

The names every stage uses, so the same queries and dashboards work locally, on Kubernetes and on the VM. Set by
`alloy/pipeline.alloy` and the log sources (`alloy/sources-*.alloy`), and by the services' tracing
(`ts/backend/src/instrumentation/instrumentation.mts`, the orchestrators' `telemetry.py`).

## Logs (Loki)

| Name | Kind | Values | Set by |
|---|---|---|---|
| `stage` | label | `local`, `int`, `prod`, … (env `STAGE` of Alloy) | `pipeline.alloy` |
| `app` | label | compose service (Docker) or the pod's `app.kubernetes.io/name`/`app` label (Kubernetes) | `sources-*.alloy` |
| `container` | label | container name | `sources-*.alloy` |
| `namespace`, `pod` | label | Kubernetes only | `sources-kubernetes.alloy` |
| `submission_id` | label | Kubernetes only: the orchestration Job pods' label `orchestration` | `sources-kubernetes.alloy` |
| `trace_id` | structured metadata | 32 hex digits, from `trace_id=…` in the line (backend logger) | `pipeline.alloy` |
| `submission_id` | structured metadata | UUID, from `submission_id=…` in the line (backend, orchestrators) | `pipeline.alloy` |
| `http_method`, `http_path`, `http_status` | structured metadata | FAB backend request/response lines and access-log lines in the common format (e.g. Tomcat's): `POST`, `/submissions/<id>/statuses` (without query string), `200`; `http_status` is empty on FAB's `Request` line | `pipeline.alloy` |

`{stage="local"} | submission_id="<id>"` finds a submission's lines whether `submission_id` is a label or structured
metadata. No label has unbounded values except `submission_id` on Kubernetes, bounded by the orchestration Jobs' TTL.

Failed backend calls: `{stage="local"} | http_status=~"5.."`; one route: `{stage="local"} | http_method="POST" | http_path=~"/submissions/.*/statuses"`. In Logs Drilldown these show up under *Fields*.

## Traces (Tempo)

| Name | Where | Values |
|---|---|---|
| `service.name` | resource | `fab-backend-<customization>`, `flatland3-benchmarks-orchestrator`, `ai4realnet-orchestrator-railway`, and other services sending to the stack (env `OTEL_SERVICE_NAME`) |
| `deployment.environment` | resource | the stage (env `OTEL_RESOURCE_ATTRIBUTES`, overwritten by Alloy with its `STAGE`) |
| `fab.frontend.url` | resource | the backends only: their frontend's URL, for the link to a submission's page in "FAB/AI4REALNET: submissions" (env `OTEL_RESOURCE_ATTRIBUTES`; `FAB_FRONTEND_URL` in the compose file) |
| `submission_id` | span | on the backend's request span, the Celery task span, the orchestration span and every scenario span |
| `benchmark_id`, `suite_id` | span | on the backend's request span that creates a submission (`POST /submissions`, `/submissions/skip_enqueue`), for the frontend link in "FAB/AI4REALNET: submissions" |
| `test_id`, `scenario_id` | span | on the scenario spans `scenario <scenario_id>` |
| `outcome` | span | scenario spans: `Complete` or the termination cause |
| `db.system`, `db.name`, `db.statement` | span | the backend's database spans; the statement without values, errors only with their SQLSTATE |

## Metrics (Prometheus)

From the spans (Alloy's `spanmetrics` and `servicegraph` connectors), with the external label `stage`:

- `traces_span_metrics_calls_total`, `traces_span_metrics_duration_milliseconds_bucket` by `service_name`, `span_name`,
  `span_kind`, `status_code`, `http_response_status_code`, `deployment_environment`;
- `traces_service_graph_request_total` and friends, for Grafana's service map.

Scraped (`prometheus/prometheus-local.yaml`; a deployment's Prometheus sets the same labels `stage` and `app`):

- `keycloak_user_events_total` by `realm`, `client_id`, `idp`, `event`, `error` (Keycloak's user event metrics,
  README "Keycloak"), and Keycloak's other metrics of its management port.
