# Observability

Logs, traces and metrics of FAB and its orchestrators, with one Alloy pipeline for every stage. Locally, the compose
profile `observability` runs it with Loki, Tempo, Prometheus and Grafana; a deployment points the same pipeline at its
own stores (env of Alloy, see `alloy/pipeline.alloy`). Names of labels and fields: [LABELS.md](LABELS.md).

## Run it locally

```bash
docker compose --env-file .env.observability --profile full --profile observability up -d --build
```

- Grafana: <http://localhost:3000> (no login; `GRAFANA_PORT` changes the port), dashboards in the folder "Flatland":
  "FAB/AI4REALNET: requests and errors" and "FAB/AI4REALNET: submissions" (`grafana/dashboards/`).
- Without `.env.observability`, the services don't trace (`OTEL_TRACES_EXPORTER=none`); Alloy still collects the
  containers' logs.
- With `--profile tsdevwithorchestrators` instead of `full`, the backend runs on the host (`npm run start.*`): start
  it with `OTEL_TRACES_EXPORTER=otlp OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318` (Alloy's OTLP/HTTP port,
  `ALLOY_OTLP_HTTP_PORT`).

## Walkthrough

The integration test `evaluation/flatland3_benchmarks/test_containers_observability.py` does the whole walk: it brings
the stack up, submits a short evaluation (Test_0, 2 scenarios) and a longer one (Test_0 and Test_1, 5 scenarios), and
asserts that each submission's trace (backend → Celery → every scenario), its log lines (by `submission_id` and by
`trace_id`) and the span metrics arrive, and that the dashboards are provisioned. With `KEEP_RUNNING=true` it reuses a
stack that is up (or starts one) and leaves it running; the log ends with Grafana links per submission:

```bash
cd evaluation/flatland3_benchmarks && KEEP_RUNNING=true OAUTHLIB_INSECURE_TRANSPORT=1 PYTHONPATH=../../test_common:orchestrator pytest -s test_containers_observability.py
```

(Python deps: `requirements-dev.txt` and `orchestrator/requirements.txt` of that folder. The flatland3 orchestrator
runs all scenarios of a test; a single-scenario run needs `scenario_ids`, which only the railway orchestrator honours.)

By hand, after the `docker compose ... up` above:

| What | Where | Login |
|---|---|---|
| FAB frontend | <http://localhost> | `user` / `user`, or `admin` / `admin` (local Keycloak realm) |
| FAB API | <http://localhost:8000> | bearer token, see below |
| Keycloak | <http://localhost:8081> | |
| Grafana | <http://localhost:3000> | none |

Submit from the frontend (the flatland3 benchmark `f669fb8d-80ac-4ba7-8875-0a33ed5d30b9`, image
`DLA_SUBMISSION_IMAGE` of `evaluation/flatland3_benchmarks/test_util/container_helpers.py`), or with curl, using the
local client-credentials client (its secret is the local demo value of `docker/keycloak/flatland-realm.json`):

```bash
TOKEN=$(curl -s -d grant_type=client_credentials -d client_id=fab-client-credentials -d client_secret=top-secret http://localhost:8081/realms/flatland/protocol/openid-connect/token | python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')
curl -s -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"name":"observability-walkthrough","benchmark_id":"f669fb8d-80ac-4ba7-8875-0a33ed5d30b9","submission_data_url":"ghcr.io/flatland-association/flatland-baselines-deadlock-avoidance-heuristic@sha256:bbf551c0af44d8db4651e4c2a2929e65287f69ed5d909211923184cf043f20e3","test_ids":["4ecdb9f4-e2ff-41ff-9857-abe649c19c50"]}' http://localhost:8000/submissions
```

The answer's `body.id` is the `submission_id`. Add `"5206f2ee-d0a9-405b-8da3-93625e169811"` to `test_ids` for the
longer run. Then in Grafana: "FAB/AI4REALNET: submissions" with that `submission_id` (its traces and logs), or Explore → Loki
`{stage="local"} | submission_id="<id>"`, and from a backend line's `trace_id` to the trace.

## Queries

All through Grafana (<http://localhost:3000>, Explore, with the datasource named below): Loki, Tempo and Prometheus have
no port on the host. `<submission_id>` and `<trace_id>`: the integration test logs both per submission.

Dashboards:

- "FAB/AI4REALNET: submissions": <http://localhost:3000/d/fab-submissions?var-stage=local&var-submission_id=SUBMISSION_ID>
  (replace `SUBMISSION_ID`). Without an ID, its table "Submissions in the time range" lists the submissions posted to
  the selected backends; a `submission_id` there links to its traces and logs on the dashboard or in Explore, and to its page in
  the frontend. For this the backend marks the request's span with `submission_id`, `benchmark_id` and `suite_id`, and
  carries its frontend's URL as the resource attribute `fab.frontend.url` (`FAB_FRONTEND_URL`, `http://localhost` by
  default; on Kubernetes in the chart's `OTEL_RESOURCE_ATTRIBUTES`);
- "FAB/AI4REALNET: requests and errors": <http://localhost:3000/d/fab-requests?var-stage=local>; a click on a line of
  its span-metric panels opens that route's traces ("Traces of this route"), as on the NGE dashboard;
- "NGE: requests and errors": <http://localhost:3000/d/nge-requests?var-stage=local>, the same panels for the
  Netzgrafik-Editor backend, plus its slow and failed requests as traces and its access log ([NGE](#nge));
- "Keycloak: logins, sign-ups and admin activity": <http://localhost:3000/d/keycloak-events?var-stage=local>
  ([Keycloak](#keycloak)).

Both have the variable `backend`: one backend or several (FAB deployments by service name, e.g.
`fab-backend-realworldbaselines` and `fab-backend-ai4realnet` on prod, `fab-backend-fab` locally), so FAB and AI4REALNET
are shown apart or together. The log panels are not filtered by it yet: locally both backends' containers carry
`app="fab-backend"`.

Logs (Loki, LogQL). The first two are the integration test's checks:

```text
{stage="local"} | submission_id="<submission_id>"
{stage="local", app="fab-backend"} | trace_id="<trace_id>"
{stage="local", app="fab-backend"}
{stage="local", app="flatland3-benchmarks-orchestrator"} |= "ERROR"
sum by (app) (count_over_time({stage="local"}[5m]))
```

Where to enter them: Grafana → *Explore* (compass icon in the left menu, or <http://localhost:3000/explore>) → pick the
datasource (`Loki` for logs, `Tempo` for traces) in the dropdown at the top left of the query pane → switch the query
editor from *Builder* to *Code* (toggle on the right of the query row) → paste the query → set the time range (top
right) → *Run query*. Not in a dashboard panel: there, editing a panel's query changes the dashboard.

Logs of one backend API call, e.g. `GET http://localhost:8000/submissions/<submission_id>` (the backend logs the path
only, so the port, or the frontend's `/api` prefix, does not matter). The backend writes a `Request` line and a
`Response <status>` or `Error response <status>` line per call; Alloy stores their method, path (without query string)
and status as `http_method`, `http_path` and `http_status` (`LABELS.md`), for lines logged since that extraction was
added. These lines are DEBUG: a backend logging at INFO writes only errors, and a 404 not at all:

```text
{stage="local"} | http_path="/submissions/<submission_id>"
{stage="local"} | http_path=~"/submissions/<submission_id>.*" | http_method="GET"
{stage="local"} | http_status=~"5.."
{stage="local", app=~"fab-backend.*"} |= "/submissions/<submission_id>"
```

The last one, a plain text search, also finds older lines and the `Handler terminated with error` line (which has no
status). From any of these lines, its `trace_id` leads to the whole call: `{stage="local"} | trace_id="<trace_id>"` in
Loki, or the trace ID in Tempo (with the call's SQL spans). In *Drilldown → Logs*, the same filters are under the
service `fab-backend` → *Fields* → `http_path` / `http_status`.

Traces (Tempo, TraceQL; a bare trace ID opens that trace). The first two are the integration test's checks:

```text
{ span.submission_id = "<submission_id>" }
<trace_id>
{ resource.service.name = "flatland3-benchmarks-orchestrator" && name =~ "scenario .*" }
{ resource.service.name = "fab-backend-fab" && span.db.system = "postgresql" }
{ span.outcome != "Complete" }
{ span.submission_id != "" && span.benchmark_id != "" } | select(span.submission_id, span.benchmark_id, span.suite_id)
{ name =~ "run/.*" } | select(span.submission_id, span.messaging.message.id)
```

A Celery worker's span is named `run/<task name>`, and FAB names a task after its queue, the benchmark ID unless a
single test has its own `queue`: all runs of a benchmark share that name. The last query lists them by submission
(`messaging.message.id`, the Celery task ID, is the submission ID).

Metrics (Prometheus, PromQL; span metrics, which Alloy derives from the traces). The first two are the integration
test's checks:

```text
sum(traces_span_metrics_calls_total{stage="local", service_name="flatland3-benchmarks-orchestrator", span_name=~"scenario .*"})
sum(traces_span_metrics_calls_total{stage="local", service_name="fab-backend-fab", span_kind="SPAN_KIND_SERVER"})
sum by (service_name, span_name) (rate(traces_span_metrics_calls_total{stage="local"}[5m]))
histogram_quantile(0.95, sum by (le, span_name) (rate(traces_span_metrics_duration_seconds_bucket{stage="local", span_kind="SPAN_KIND_SERVER"}[5m])))
```

## What is traced

| Service | Spans | Code |
|---|---|---|
| fab-backend | HTTP requests (Express routes), database queries (by hand: postgres.js has no instrumentation), Celery task publishing (amqplib) | `ts/backend/src/instrumentation/instrumentation.mts`, `sql-service.mts` |
| flatland3 orchestrator | the Celery task, the orchestration Job (Kubernetes), one span per scenario | `evaluation/flatland3_benchmarks/orchestrator/telemetry.py` |
| railway orchestrator | the Celery task, one span per scenario | `ai4realnet-orchestrators`: `ai4realnet_orchestrators/telemetry.py` |

Tracing is off unless `OTEL_TRACES_EXPORTER` is set (`otlp`, or `console` to print the spans).

### Traces of an evaluation

One trace from the submit request to the last scenario:

1. the backend's request span carries `submission_id`; publishing the Celery task puts the trace context into the
   message (`traceparent` header);
2. the orchestrator's Celery task continues it;
3. on Kubernetes, the queue consumer hands it to the orchestration Job in the env `TRACEPARENT`;
4. every scenario gets a span `scenario <scenario_id>` around its container or Job.

The participants' containers get no trace context and no SDK: they run untrusted code.

## Keycloak

Keycloak (26.x) reports its user events twice, both without a change to the realm's event settings ("Save events"
stays off, nothing is stored in Keycloak's database):

- as **metrics**: `keycloak_user_events_total` by `realm`, `client_id`, `idp`, `event` (`login`, `client_login`,
  `register`, `logout`, `code_to_token`, …; a failed `LOGIN_ERROR` counts as `login` with its `error`, e.g.
  `invalid_user_credentials`) and `error` (empty, from Keycloak 27 `none`, when it succeeded). Enabled by
  `KC_FEATURES=user-event-metrics`, `KC_EVENT_METRICS_USER_ENABLED=true` and `KC_EVENT_METRICS_USER_TAGS`, served on
  the management port 9000 at `/metrics` (`KC_METRICS_ENABLED`), scraped by Prometheus
  (`prometheus/prometheus-local.yaml`, job `keycloak`, labels `stage` and `app`);
- as **log lines** of the realm's `jboss-logging` listener: `type="LOGIN", realmName="flatland", clientId="fab",
  userId=..., ipAddress=...`; failures (`LOGIN_ERROR`, with `error=...`) are WARN, successes INFO
  (`KC_SPI_EVENTS_LISTENER__JBOSS_LOGGING__SUCCESS_LEVEL=info`, default DEBUG). Admin events (a user, client or role
  created, changed or deleted through the admin console or API) are lines with `operationType="CREATE"`,
  `resourceType="USER"`, `resourcePath=...`: the admin activity has no metric. Their `realmName` is the admin's realm
  (`master`), not the realm that was changed (checked 2026-12-23: a user of `flatland` changed in the admin console
  gives `realmName="master"`, `resourcePath="users/<id>"`), so the dashboard's admin panels ignore the `realm` filter.

Every HTTP request to Keycloak (logins, token and JWKS requests of FAB, NGE and Grafana, discovery, Admin API calls,
also reading ones) is a line of its **HTTP access log**, category `org.keycloak.http.access-log`, at INFO:
`172.18.0.1 "POST /realms/flatland/protocol/openid-connect/token" 200 1416 "python-requests/2.32.3"` (client
address, method, path, status, bytes, user agent; no duration: `%D` prints `-`, Keycloak doesn't record the request's
start). Enabled by `KC_HTTP_ACCESS_LOG_ENABLED`, with the pattern `KC_HTTP_ACCESS_LOG_PATTERN` in
`docker-compose.yml`: the path without its query string (`%R`; `%U` and `%r` include it, and the query of a login
holds `state`, `nonce`, `session_code` and maybe `login_hint`), and without the theme's static files
(`KC_HTTP_ACCESS_LOG_EXCLUDE=/resources/.*`). Keycloak masks the `Authorization` header and its session cookies
anyway; the pattern logs neither. Requests to the management port 9000 (`/metrics`, `/health`) are not logged.

The dashboard "Keycloak: logins, sign-ups and admin activity" shows logins by client, failed logins by error and
client, sign-ups (`register`) and the admin actions, with the lines of the failures, sign-ups and admin events, and
from the access log the requests by method and status, the OIDC and discovery requests by realm, endpoint and status,
and the lines with status 4xx or 5xx. The event lines hold user IDs and IP addresses, the access log's lines IP
addresses, user agents and paths with user IDs (Admin API): personal data, kept as long as Loki keeps logs. Behind a
load balancer without the PROXY protocol, `ipAddress` and the access log's address are the load balancer's.

The local realm allows self-registration (`registrationAllowed` in `docker/keycloak/flatland-realm.json`), so a
sign-up can be tried on its registration page,
<http://localhost:8081/realms/flatland/protocol/openid-connect/registrations?client_id=fab&response_type=code&scope=openid&redirect_uri=http://localhost:4200/>.
The realm JSON is imported once, into the volume `flatland-benchmarks-keycloak`: a Keycloak started before this
setting needs the volume removed, or the setting changed in the admin console. The account console
(<http://localhost:8081/realms/flatland/account>) shows "Something went wrong": the realm JSON predates Keycloak 25's
client scope `basic`, so its tokens lack `sub`. To try the rest: log in to <http://localhost> with a wrong and
then the right password (`user` / `user`), and create a user in the admin console (<http://localhost:8081>,
`admin` / `flatland`, realm `flatland`).

```text
sum by (event, error, client_id) (increase(keycloak_user_events_total{stage="local"}[1h]))
{stage="local", app="keycloak"} |= "type=\"LOGIN_ERROR\""
{stage="local", app="keycloak"} |= "operationType="
{stage="local", app="keycloak"} |= "org.keycloak.http.access-log" |= "/protocol/openid-connect/"
```

## NGE

The Netzgrafik-Editor backend (Spring Boot) gets traces and a request log without a new image:

- **traces:** the OpenTelemetry Java agent (`opentelemetry-javaagent.jar`, from the image
  `ghcr.io/open-telemetry/opentelemetry-operator/autoinstrumentation-java`) is copied into a shared volume before
  the backend starts (compose service `otel-javaagent`; a deployment does the same with an init container and an
  `emptyDir`) and loaded by `JAVA_TOOL_OPTIONS=-javaagent:/otel/javaagent.jar`. It traces the HTTP requests (Spring
  MVC routes as span names), the JDBC queries and outgoing calls, sends them to Alloy (`OTEL_*`, service name
  `nge-backend`) and puts `trace_id`/`span_id` into the log lines (`LOGGING_PATTERN_CONSOLE`). Off unless
  `OTEL_JAVAAGENT_ENABLED=true` (`.env.observability`);
- **request log:** Tomcat's access log, written to stdout (`SERVER_TOMCAT_ACCESSLOG_*`), one line per request:
  `172.18.0.1 [23/Dec/2026:10:00:00 +0000] "GET /v1/projects HTTP/1.1" 401 - 12ms "curl/8.7.1"`. Alloy reads
  method, path and status from it into `http_method`, `http_path`, `http_status`, as for FAB's lines.

Run it with the profile `nge` (its own Postgres, the local Keycloak's realm `flatland` as token issuer, port
`NGE_BACKEND_PORT`, 8090 by default):

```bash
docker compose --env-file .env.observability --profile full --profile observability --profile nge up -d
curl -s http://localhost:8090/actuator/health
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8090/v1/projects    # 401 without a token
```

Then "NGE: requests and errors" (<http://localhost:3000/d/nge-requests?var-stage=local>), or:

```text
{stage="local", app="nge-backend"} | http_status=~".+"
{ resource.service.name = "nge-backend" }
```

## Files

| File | For |
|---|---|
| `alloy/pipeline.alloy` | the shared pipeline: OTLP in, span metrics and service graph, Loki/Tempo/Prometheus out |
| `alloy/sources-docker.alloy` | container logs on docker compose (local, VM) |
| `alloy/sources-kubernetes.alloy` | pod logs on Kubernetes |
| `loki/`, `tempo/`, `prometheus/` | local single-node stores (7 days) |
| `grafana/datasources.yaml` | datasources with fixed uids `loki`, `tempo`, `prometheus` and the links between them |
| `grafana/dashboards.yaml`, `grafana/dashboards/` | the dashboards |
