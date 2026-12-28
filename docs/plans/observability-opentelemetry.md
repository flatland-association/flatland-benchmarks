# Trace FAB and its orchestrators with OpenTelemetry, and see logs, traces and metrics locally

> **Status:** plan of 2026-12-20, built by 2026-12-20; revised 2026-12-21 after the first local runs of S-5's test
> (F-1–F-3, S-6–S-8); extended 2026-12-23 by Keycloak's login events (S-10) and the Netzgrafik-Editor (NGE)
> backend's traces and request log without a new image (S-11); 2026-12-24 Keycloak's HTTP access log (S-10); 2026-12-26 a startup hang with the loader hook on node 23.5 (F-4, fixed by S-15); 2026-12-27 NGE's compose profile and dashboard moved to the infrastructure repo (S-19). Based on `main` `383d503`. No issue
> yet. Branch `feat/observability-opentelemetry`; companion branch `feat/railway-opentelemetry` in
> `ai4realnet-orchestrators` (S-9 there, §1.4). Open questions: §9.1.
>
> **Why:** when an evaluation fails or is slow, the trail is spread over the backend's log, RabbitMQ, the
> orchestrator's log and the Kubernetes Jobs, joined by hand through the submission ID. One trace per submission,
> from the submit request to the last scenario, with the logs linked to it, makes that one click; the same pipeline
> runs locally (compose profile `observability`) and on the deployed stages.

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

Goal (no issue yet): observability of FAB's request and evaluation flow, as far as it goes in the local compose setup,
with configuration that the deployed stages reuse unchanged.

Requirements:

- **REQ-1** The backend traces its HTTP requests, its database queries and the Celery tasks it publishes, and is
  silent (no SDK started) unless `OTEL_TRACES_EXPORTER` is set.
- **REQ-2** The backend's log lines carry `trace_id=… span_id=…` while a span is active, so Loki links them to the trace.
- **REQ-3** A submission's trace continues in the orchestrator: the flatland3 orchestrator's Celery task, its
  orchestration Job (Kubernetes) and one span per scenario, all carrying `submission_id`.
- **REQ-4** A compose profile `observability` runs Alloy, Loki, Tempo, Prometheus and Grafana, with the containers'
  logs, the traces and the span metrics, linked in Grafana (log → trace, trace → logs, service map).
- **REQ-5** One Alloy pipeline (`observability/alloy/pipeline.alloy`) for every stage; a stage differs only in its
  log source (Docker or Kubernetes) and in env (targets, `STAGE`).
- **REQ-6** Two dashboards, shared by every backend sending to the stack (FAB and AI4REALNET on prod), each shown
  apart or together: requests and errors of the backends, and submissions (the submissions of a time range with links
  to their traces, logs and frontend page; scenarios run and failed, durations; one submission's traces and logs).
- **REQ-7** Keycloak's user events are counted as metrics (logins, failed logins by error, sign-ups, by realm and
  client) and logged as lines (successes too, and the admin events), every HTTP request to Keycloak is a line of its
  access log (user, 2026-12-24: "only access log, no traces"), and a dashboard shows logins, failed logins, sign-ups,
  admin activity and the requests.
- **REQ-8** The NGE backend (Spring Boot, published image) is traced and logs one line per request, configured at run
  time only: no new image, no code change.
- **REQ-9** A dashboard "NGE: requests and errors" with the same panels as "FAB/AI4REALNET: requests and errors", plus the
  responses by status from the request log.
- REQ-8 and REQ-9 left this PR on 2026-12-27 (S-19): NGE is not part of FAB, and its deployment lives in the
  infrastructure repo, which now holds the agent setup and the dashboard. This PR keeps the generic pipeline rules they
  needed (access-log fields, health-check filter, §4.8).

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

| ID | Priority | Quality goal | Scenario |
|---|---|---|---|
| NFR-1 | 1 | No secrets in telemetry | A failing query whose values hold a password: the span has the statement without values and the SQLSTATE only; a failing scenario's span names the exception type, not its message (which may quote the submission data URL). |
| NFR-2 | 2 | Off costs nothing | Without `OTEL_TRACES_EXPORTER`, the backend loads no SDK and the orchestrators start no provider; the tests run as before. |
| NFR-3 | 3 | Untrusted code stays outside | A participant's container or scenario Job gets no `TRACEPARENT`, no `OTEL_*` env and no SDK. |

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| Operators of the stages | FAB maintainers | Find a submission's trail by its ID; see error rates without reading logs. |
| Developers | FAB and orchestrator contributors | The same view locally, with one compose flag. |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| Railway orchestrator tracing (Celery task, span per scenario). | Other repo: `ai4realnet-orchestrators`, branch `feat/railway-opentelemetry`. The compose env for it is in this PR. | §4.6 | - | [ai4realnet-orchestrators#96](https://github.com/flatland-association/ai4realnet-orchestrators/pull/96) |
| The local realm JSON gets Keycloak 25's client scope `basic` (the `sub` claim), so the local account console works. | Not observability; the realm file predates it, and FAB's own clients don't need it. | §2.1 | - | - |
| Deployed stages: Alloy on Kubernetes and on the VM, stores, Grafana with login. | Infrastructure, outside this repo; uses `pipeline.alloy` and `sources-*.alloy` from here. | REQ-5 | - | untracked |
| Alerts (error rate, failed evaluations). | Needs a few weeks of data to pick thresholds. | §4.5 | - | - |
| Tracing of ATM and power-grid orchestrators. | Same helper as railway, once that is merged. | §4.6 | - | - |
| Run `test_containers_observability.py` in CI (`checks.yml` matrix `it`). | Five more images per run; first see it green locally. | S-5 | - | - |
| Single-scenario flatland3 runs (`scenario_ids` in the flatland3 orchestrator). | The railway orchestrator honours it, the flatland3 one runs all scenarios of a test; the short run uses Test_0 (2 scenarios). | S-5 | - | - |
| Filter the log panels by backend. | Locally both backends' containers have `app="fab-backend"`; on Kubernetes they are `app="fab-backend"` and `app="ai4realnet-backend"` (S-14 shows both), and only the namespace tells two fab-like releases apart, a label not agreed in `LABELS.md` yet. | §4.5 | - | - |
| Admins see another user's unpublished submission (the dashboard's frontend link shows "not found" for the test's submissions). | Access rule of `GET /submissions/:id`, not observability. | §4.5 | - | [#773](https://github.com/flatland-association/flatland-benchmarks/issues/773) |
| Persist Alloy's read positions (`/var/lib/alloy/data`) locally. | A recreated Alloy rereads the containers' logs, and Loki drops them as old or duplicate: noise, no loss. | §2.1 | - | - |
| NGE: the Java agent as an init container, the access log and the dashboard "NGE: requests and errors". | Not FAB's: moved to the infrastructure repo on 2026-12-27, next to NGE's deployment values (S-19); the chart got the init containers. | §4.8 | - | [netzgrafik-editor-helm-charts#15](https://github.com/flatland-association/netzgrafik-editor-helm-charts/pull/15) |
| Keycloak on the deployed stages: the env of §4.7 and a scrape of port 9000. | Infrastructure, outside this repo. | §4.7 | - | - |
| Admin activity as a metric. | Keycloak counts only user events; admin events exist only as log lines. | §4.7 | - | - |
| Frontend (browser) tracing. | Browser spans need a public OTLP endpoint and CORS; little gain before the backend view is used. | §3 | - | - |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | The backend is an ESM bundle (esbuild, `packages: 'external'`). | technical | Auto-instrumentation must hook ESM imports: `register('@opentelemetry/instrumentation/hook.mjs')` before the SDK, loaded with `node --import`. |
| C-2 | postgres.js has no OpenTelemetry instrumentation. | technical | Database spans are written by hand in `SqlService` (Q-2). |
| C-3 | Celery's prefork pool. | technical | The SDK starts per worker process (`worker_process_init`); a provider started before the fork loses its export thread. |
| C-4 | Participants' code is untrusted. | organisational | No trace context or telemetry endpoint reaches it (NFR-3). |
| C-5 | Public repo. | organisational | No stage hostnames, addresses or bucket names here; deployments set them by env. |
| C-6 | Node ≥ 22.15 for `@opentelemetry/sdk-node` 0.303. | technical | CI runs Node 22.x, the images Node 23.5. |

### 2.1 Limitations

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

- The configs of Alloy, Loki, Tempo, Prometheus and Grafana run locally (2026-12-21), but S-5's test has not passed
  end to end yet (§4.2, REQ-4 row). It is not in CI's matrix yet (§1.4).
- The backend → Celery link relies on the amqplib instrumentation's `traceparent` header reaching Celery's
  `task.request`; asserted by S-5's test, not yet green (§4.2, REQ-4 row).
- `http_method`, `http_path`, `http_status` exist only on the backend's DEBUG request/response lines: a backend
  logging at INFO has none, and a 404 leaves no line at all. Lines logged before Alloy loaded the extraction keep
  none; a recreated Alloy rereads old lines without adding them (§4.4, §1.4).
- The Celery workers' lines outside a task end with `submission_id=???`, which Alloy ignores: also the lines Celery's
  main process writes about a task (`received`, time limits, a lost worker), which name it only as `Task <name>[<id>]`
  (§4.6). Lines of a thread the task starts would too; the flatland3 and railway orchestrators start none.
- A log message of several lines (the pandas tables of `trains arrived:` and `trains dones infos:`) becomes one Loki
  entry per line, and only its last line ends with `submission_id=<id>` (§4.6). An Alloy `stage.multiline` joining
  lines that don't start with `[` would fix it for all containers; not done.
- A submission's output can name another submission: Alloy takes a line's last `submission_id=` (the orchestrators'
  suffix) and the first `trace_id=` (before the backend's message), and the railway orchestrator turns these fields in
  a container's output into `<field>:` (ai4realnet-orchestrators PR #96). Still open: the lines that a submission pod
  writes itself on Kubernetes (the flatland3 benchmarks), which Alloy reads as they are; a line ending with another
  ID is filed under it. Fix later: no extraction for the submission pods (a pod label, `stage.match`).
- The scenario span measures the orchestrator's wait for the container or Job, including its image pull.
- Database spans cover `SqlService.query` and transactions; other postgres.js calls (none today) would be untraced.
- Admin events name the admin's realm (`master`), not the changed one, and `resourcePath` has no realm: the admin
  panels show all realms' admin activity, whatever the `realm` filter (checked locally 2026-12-23).
- Keycloak's admin activity is counted from log lines, not from a metric: lines older than Loki's retention, or lost by
  Alloy, are not counted (§4.7). `keycloak_user_events_total` restarts at 0 with Keycloak (a counter; `increase()`
  handles it).
- The Keycloak and NGE parts ran locally on 2026-12-23 (logins, failed logins, client logins as metrics and lines; NGE's
  spans, access log and `trace_id` in its lines; a sign-up; an admin's change of a user) (§4.2, REQ-7–REQ-9 rows).
- The local realm JSON has no client scope `basic` (Keycloak 25+), so its tokens lack `sub` and the local account
  console fails ("Something went wrong"); sign-ups are tried on the registration URL instead (`observability/README.md`).
  Not this PR's: the realm file predates it (§1.4).
- Keycloak's access lines have no duration: `%D` prints `-`, as Keycloak doesn't record a request's start (Quarkus'
  `record-request-start-time` is no Keycloak option); slow Keycloak requests show up only in the callers' spans.

### 2.2 Assumptions

*What must hold for the design to be correct, but is not checked in code.*

Not checked in code; they hold by construction of the compose file and the deployments' env.

- Alloy is reachable from the backend and the orchestrators at `OTEL_EXPORTER_OTLP_ENDPOINT` (compose: `alloy:4318`).
- `STAGE` is set on Alloy; services' `deployment.environment` is overwritten by it.
- Log lines name submissions as `submission_id=<uuid>`: the backend's send-task line and every line of a flatland3 or
  railway task (§4.6); the orchestration Job's lines by its pod's label `orchestration=<submission_id>`
  (`sources-kubernetes.alloy`). Other lines are not found by submission (§2.1).
- Keycloak 26.x: the feature `user-event-metrics` and the `jboss-logging` listener's line format
  (`type="…", realmName="…"`, admin events with `operationType="…"`, `resourceType="…"`) stay as in 26.x; the realm
  keeps `jboss-logging` in its event listeners (its default).


## 3. Context and scope (checked 2026-12-20 on `main` `383d503`)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

- Backend: `ts/backend/esbuild.mjs` bundles `src/app/main.mts` to `main.min.mjs`; `deployment/backend/start.sh` and
  `start_reverseproxy.sh` start it with `node main.min.mjs`. `SqlService` runs postgres.js tagged templates;
  `CeleryService` publishes with amqplib; `logger.mts` formats lines with a log4js pattern layout. No telemetry.
- Orchestrators: `evaluation/flatland3_benchmarks/orchestrator/` — `queue_consumer.py` (Celery, Kubernetes) starts the
  orchestration Job (`orchestration_job.py`), which runs `K8sFlatlandBenchmarksOrchestrator`;
  `orchestrator_docker_compose.py` (Celery, compose) runs the same base class `FlatlandBenchmarksOrchestrator`
  (`orchestrator_common.py`), whose `_run_submission_test` loops over the scenarios.
- `docker-compose.yml`: profiles `tsdev`, `tsdevwithorchestrators`, `full`, `debug`; no observability services.

Scope: the backend's startup, `SqlService`, the logger, the controllers' submission handling, the flatland3
orchestrator, the compose file and a new `observability/` folder. Frontend, API, database schema and the evaluation
results are not touched.

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| NFR-1 | secrets in spans | statements without values, SQLSTATE only, exception types only, no exception events | §4.3, §4.6 |
| NFR-2 | off costs nothing | the SDK is imported only when `OTEL_TRACES_EXPORTER` names an exporter | §4.3 |
| NFR-3 | untrusted code | trace context only into the orchestration Job, never into scenario Jobs or containers | §4.6 |

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 Standard env configures everything.** `OTEL_TRACES_EXPORTER`, `OTEL_EXPORTER_OTLP_ENDPOINT`,
  `OTEL_SERVICE_NAME`, `OTEL_RESOURCE_ATTRIBUTES`; no FAB-specific settings. (Q-1)
- **DP-2 One pipeline, many stages.** The stage-specific parts are the log source file and env; the pipeline file is
  the same everywhere. (REQ-5)
- **DP-3 Telemetry never sees values or messages.** Spans carry statements, IDs and types, never parameters,
  exception messages or URLs. (NFR-1, Q-2)
- **DP-4 No telemetry into untrusted code.** The trace stops at the orchestrator's span around a scenario. (NFR-3)
- **DP-5 Unbounded IDs are not Loki labels** (except `submission_id` on Kubernetes, from the Job's existing label):
  `trace_id` and `submission_id` are structured metadata. (Q-3)

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| Trace context across RabbitMQ | amqplib instrumentation (publish) and Celery instrumentation (consume), W3C `traceparent` | own headers in `CeleryService` |
| Trace context into a Job | env `TRACEPARENT` (W3C trace context in env) | a new Job argument |
| Log ↔ trace link | `trace_id` in the line, extracted by Alloy | OTLP logs from the backend |
| RED metrics | Alloy's `spanmetrics` connector | Prometheus client code in the backend |
| Container logs | Alloy's `loki.source.docker` / `loki.source.kubernetes` | a log shipper per service |
| Keycloak login counts | Keycloak's own user event metrics on its management port | an event listener extension, or counting log lines |

Not new on purpose: API endpoints, database schema, log format (only the `%x{trace}` token added), Celery task
signatures, the orchestrators' results and statuses.

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

Screenshots: none yet; Grafana views to be added after the local compose run (REQ-4 row).

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | backend spans | `sql-service.spec.ts` "SQL Service traces"; smoke run with `OTEL_TRACES_EXPORTER=console` (Express and HTTP spans) | ✅ (136 unit tests, check, build) | - |
| REQ-2 | trace fields in logs | `logger.spec.ts` "Logger trace fields", `telemetry.spec.ts` | ✅ | - |
| REQ-3 | orchestrator trace | `orchestrator/test_telemetry.py` (round trip, Job env, scenario spans), `test_orchestrator.py` | ✅ 12 passed | - |
| REQ-4 | compose profile | `test_containers_observability.py` (S-5): submits Test_0 and Test_0+Test_1, asserts the trace from backend to every scenario, the log lines by `submission_id` and `trace_id`, the span metrics, all through Grafana's datasource proxy | 💡 run locally 2026-12-21, not green yet: the runs found F-1–F-3; with S-8 the orchestrator runs every scenario | - |
| REQ-5 | one pipeline | inspection: `pipeline.alloy` reads targets only from env | ✅ | - |
| REQ-6 | dashboards | `test_containers_observability.py` checks they are provisioned; their panels by eye with `KEEP_RUNNING=true` | 💡 not run | - |
| REQ-7 | Keycloak events | `test_containers_observability.py`: `keycloak_user_events_total{event="client_login"}` arrives, the token request's access line in Loki, dashboard provisioned; by hand: wrong and right password, a sign-up, a user created in the admin console, Grafana's login, then the dashboard; access lines without query string, `/resources/` left out | 💡 by hand on 2026-12-23: `login`, `login` with `invalid_user_credentials`, `client_login`, `register` counted, their lines and an admin `UPDATE` of a user in Loki; 2026-12-24: access lines for discovery, JWKS, token (200, 401) and the login page, without query string, none for `/resources/`, counted by endpoint in Loki; the test and the dashboard by eye not run | - |
| REQ-8 | NGE traced, request log | by hand with `--profile nge`: `/actuator/health`, `/v1/projects` without token (401); traces of `nge-backend` in Tempo, access lines with `http_status` in Loki | ✅ by hand on 2026-12-23: agent 2.34.0 loaded, span metrics of `nge-backend`, access lines with method, path, status (200, 401) and duration in ms, `trace_id` in the lines | - |
| REQ-9 | NGE dashboard | moved to the infrastructure repo (S-19) | - | - |
| NFR-1 | no secrets | `sql-service.spec.ts` (no value, SQLSTATE only, no events), `test_telemetry.py` (exception type only) | ✅ | - |
| NFR-2 | off | `test_setup_tracing_is_off_without_exporter`; smoke run without env: no output | ✅ | - |
| NFR-3 | untrusted code | `test_scenario_job_gets_no_trace_context` | ✅ | - |

### 4.3 Backend (REQ-1, REQ-2; Q-1, Q-2)

*Instrumentation, database spans and trace fields in log lines.*

- `src/instrumentation/instrumentation.mts`, a second esbuild entry point, loaded by `node --import
  ./instrumentation.mjs`. It returns at once unless `OTEL_TRACES_EXPORTER` is set and not `none`; otherwise it
  registers the ESM hook, starts `NodeSDK` with the HTTP (ignoring `/health` and `/api-docs`), Express and amqplib
  instrumentations and shuts down on SIGTERM. Service name: `OTEL_SERVICE_NAME`, else `fab-backend-<CUSTOMIZATION>`.
- `SqlService`: `traceQuery` wraps every query in a CLIENT span `postgresql` renamed to the statement's first word,
  with `db.system`, `db.name`, `db.statement` (the template with `$n` placeholders); on error the status names the
  SQLSTATE only.
- `telemetry.mts`: `traceLogFields()` (the logger's `%x{trace}` token) and `traceSubmissions(ids)`, called by the
  controller wrapper for `submission_id`/`submission_ids` path params and by `postSubmission`.

### 4.4 Observability profile and shared Alloy pipeline (REQ-4, REQ-5; Q-3)

*What runs locally and what the stages reuse.*

- `observability/alloy/pipeline.alloy`: OTLP receiver (4317, 4318) → resource `deployment.environment` = `STAGE` →
  `spanmetrics` + `servicegraph` → batch → Tempo (OTLP/gRPC) and Prometheus (remote write); logs: `loki.process`
  extracts `trace_id` and `submission_id` into structured metadata, adds label `stage`, → Loki. From the backend's
  request/response lines (`GET /submissions/<id>: Response 200`, `…: Error response 404`) it also extracts
  `http_method`, `http_path` (without query string) and `http_status` into structured metadata, never labels (the path
  holds IDs); the README shows how to find one API call's lines in Explore.
- `sources-docker.alloy` (compose, VM) and `sources-kubernetes.alloy` (pods through the API, `orchestration` label →
  `submission_id`).
- Compose profile `observability`: `alloy`, `loki`, `tempo`, `prometheus`, `grafana` (anonymous admin, local only),
  pinned images, three named volumes. `.env.observability` turns tracing on in fab-backend and the orchestrators.
- Grafana datasources with fixed uids `loki`, `tempo`, `prometheus` and their links.

### 4.5 Dashboards (REQ-6)

*Two dashboards, from span metrics and logs only.*

- "FAB/AI4REALNET: requests and errors": request rate, error rate and p95 latency per route, database queries per statement,
  the backend's ERROR/WARN lines.
- Both carry the variable `backend` (multi-select, "All"): the backends by service name (`fab-backend-<customization>`),
  so FAB and AI4REALNET, which share the prod stack, are shown apart or together; request panels per backend and
  route. Not the log panels yet (§1.4).
- "FAB/AI4REALNET: submissions" (uid `fab-submissions`, was "FAB: evaluations"): a table of the submissions posted in the time
  range (TraceQL on the request spans with `benchmark_id`), its `submission_id` linking to the dashboard filtered to
  it, to its logs and traces in Explore (Grafana internal links to `loki` and `tempo`), and to the submission's
  frontend page; scenarios finished and failed per orchestrator, p50/p95 scenario duration,
  Celery tasks per queue, and for a picked or entered `submission_id` its traces (TraceQL) and logs.
- The frontend link needs the submission's suite and benchmark and the backend's frontend URL: the backend sets
  `benchmark_id` and `suite_id` on the request span that creates a submission (the suite by one query, only when
  traced), and carries its frontend's URL as the resource attribute `fab.frontend.url` (`OTEL_RESOURCE_ATTRIBUTES`,
  per deployment; PAT-7).

### 4.6 Orchestrators (REQ-3; Q-4)

*The trace from the Celery task to the scenarios.*

- `orchestrator/telemetry.py`: `setup_tracing()` (off without `OTEL_TRACES_EXPORTER`; `otlp` or `console`; Celery
  instrumentation), `mark_submission()`, `traceparent_env()`/`context_from_env()`, `orchestration_span()`,
  `scenario_span()`, `shutdown_tracing()`.
- `queue_consumer.py` and `orchestrator_docker_compose.py` start tracing in `worker_process_init` and mark the task
  span with `submission_id`.
- `orchestration_job.py` puts `TRACEPARENT` and the `OTEL_*` env into the orchestration Job; the Job continues the
  trace in `orchestration <submission_id>` and flushes at exit. The scenario Jobs it starts get neither.
- `orchestrator_common.py` wraps each scenario's container or Job in `scenario <scenario_id>` with `test_id`,
  `scenario_id`, `submission_id` and `outcome`.
- Every log line of a Celery task ends with `submission_id=<id>` (`telemetry.log_submission_id`, S-13):
  `queue_consumer.py` and `orchestrator_docker_compose.py` give the root logger's handlers (`after_setup_logger`, the
  modules' loggers) and Celery's task logger (`after_setup_task_logger`) Celery's `TaskFormatter`, with
  `submission_id=%(task_id)s` at the end of their format. The task ID is the submission ID, so this needs no filter and
  no context variable. `print()` in a task is covered too: Celery redirects it to a logger. Subprocess output is logged
  line by line in the task, without the line's own `\n` (`log_subprocess_output`), so the suffix stays on its line.
- The railway orchestrator (other repo) gets the same helper; the compose file here already sets its env. Its log
  lines end with `submission_id=` the same way (ai4realnet-orchestrators `fba9b87`).

### 4.7 Keycloak login events (REQ-7)

*Logins, failures, sign-ups and admin activity, from Keycloak's own metrics and event log, without a Keycloak
extension.*

- Env of the `keycloak` service: `KC_FEATURES=user-event-metrics`, `KC_EVENT_METRICS_USER_ENABLED=true`,
  `KC_EVENT_METRICS_USER_TAGS=realm,idp,clientId` give `keycloak_user_events_total{realm, client_id, idp, event,
  error}` on the management port 9000 (`/metrics`, already on through `KC_METRICS_ENABLED`). A failed login counts as
  `event="login"` with its `error`; a success has `error=""` (Keycloak 27: `none`; the queries match both).
- `KC_SPI_EVENTS_LISTENER__JBOSS_LOGGING__SUCCESS_LEVEL=info`: the realm's `jboss-logging` listener logs successes
  too (default DEBUG; failures are WARN). It also logs the admin events (`operationType`, `resourceType`,
  `resourcePath`). Both listeners run without "Save events": nothing is stored in Keycloak's database.
- HTTP access log: `KC_HTTP_ACCESS_LOG_ENABLED=true`, one INFO line per request (category
  `org.keycloak.http.access-log`), so the requests that are no event are visible too: Grafana's, FAB's and NGE's
  token and JWKS requests, discovery, reading Admin API calls. Pattern `%h "%m %R" %s %b "%{i,User-Agent}"`: the
  path without the query string (`%R`; `%U` and `%r` include it, and a login's query holds `state`, `nonce`,
  `session_code`; checked 2026-12-24), no duration (`%D` prints `-`: Keycloak doesn't record the request's start);
  `KC_HTTP_ACCESS_LOG_EXCLUDE=/resources/.*` leaves out the theme's static files. Runtime options, no build. Not
  taken: traces (`KC_TRACING_ENABLED`, a build option; requests are enough for now).
- Prometheus scrapes `keycloak:9000` (`prometheus-local.yaml`, job `keycloak`, labels `stage`, `app`).
- Dashboard "Keycloak: logins, sign-ups and admin activity" (uid `keycloak-events`), variables `stage`, `realm`:
  totals of logins, failed logins, sign-ups (metrics) and admin actions (log lines); logins by client, failures by
  error and client, sign-ups by identity provider, admin actions by operation and resource; the lines of failed
  logins, sign-ups and admin events; from the access log the requests by method and status, the OIDC and discovery
  requests by realm, endpoint and status, and the lines with status 4xx or 5xx.
- The local realm allows self-registration (`registrationAllowed`), so sign-ups can be tried.
- The event lines hold user IDs and IP addresses, the access lines IP addresses, user agents and Admin API paths with
  user IDs: personal data, kept as long as Loki keeps logs.

### 4.8 Other services' access logs and health checks (REQ-8)

*What the shared pipeline does for services that FAB doesn't build, such as NGE's Java backend.*

- NGE's compose profile `nge` and its dashboard (S-11, S-17) left this repo on 2026-12-27 (S-19): NGE is deployed from
  the infrastructure repo, which adds the agent by an init container and provisions the dashboard next to FAB's.
- `pipeline.alloy`: a second regex stage reads `http_method`, `http_path`, `http_status` from access-log lines (a
  quoted request line followed by a status), so FAB's request lines and any service's access log share the fields.
- `pipeline.alloy`: a filter drops server spans of health checks (`/health…`, `/actuator/health…`) before the span
  metrics and Tempo, for services that can't skip them themselves, such as a Java agent (S-16). It works per span, so
  it also drops database client spans without a statement (connection checks, e.g. Spring Boot's health check):
  otherwise they stay behind as traces without a root (S-18).

## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 FAB with observability

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

```mermaid
flowchart LR
  backend["fab-backend 🟨"] -->|AMQP + traceparent| rabbit["RabbitMQ ⬜"]
  rabbit --> orch["orchestrators 🟨"]
  orch -->|TRACEPARENT env| job["orchestration Job 🟨"]
  job --> scen["scenario Jobs and containers ⬜"]
  backend -->|OTLP| alloy["Alloy 🟩"]
  orch -->|OTLP| alloy
  job -->|OTLP| alloy
  alloy -->|traces| tempo["Tempo 🟩"]
  alloy -->|span metrics| prom["Prometheus 🟩"]
  alloy -->|container logs| loki["Loki 🟩"]
  grafana["Grafana 🟩"] --> tempo
  grafana --> prom
  grafana --> loki
```

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); 🟩 added, 🟨 modified, ⬜ unchanged.

**Motivation:** the services only emit (OTLP, stdout); Alloy alone knows the stores and the stage (DP-1, DP-2), so a
stage swaps stores without touching a service.

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| fab-backend | Serves the API and publishes evaluation tasks. Not a telemetry store. | 🟨 modified: its requests, queries and published tasks show up as traces, its log lines link to them. |
| flatland3 orchestrator | Runs a submission's scenarios. Not for the participants' code's telemetry. | 🟨 modified: each submission's evaluation continues the backend's trace, one span per scenario. |
| Alloy | Collects logs and OTLP, derives metrics, writes to the stores of its stage. Not a store. | 🟩 added: one pipeline for local and deployed stages. |
| Loki, Tempo, Prometheus | Store logs, traces, metrics (local profile only). Not for the deployed stages' retention. | 🟩 added: local stores, 7 days. |
| Grafana | Shows dashboards and links logs, traces and metrics. Not an alerting system yet. | 🟩 added: two dashboards and linked datasources. |

**Important interfaces:** OTLP/HTTP to `alloy:4318`; W3C `traceparent` in AMQP headers and in the env
`TRACEPARENT`; the log fields `trace_id=`, `submission_id=` (`observability/LABELS.md`).

## 6. Runtime view

*How the components work together at runtime: the flows and modes the change adds or changes, when it changes behaviour.*

### 6.1 Trace of a submission on Kubernetes (REQ-3)

*From the submit request to the scenarios.*

```mermaid
sequenceDiagram
  participant B as fab-backend
  participant R as RabbitMQ
  participant Q as queue consumer (Celery)
  participant J as orchestration Job
  participant S as scenario Job
  B->>B: span POST /submissions with submission_id
  B->>R: publish task, header traceparent
  R->>Q: deliver task
  Q->>Q: span run task (continues trace), submission_id
  Q->>J: create Job with env TRACEPARENT
  J->>J: span orchestration (continues trace)
  loop each scenario
    J->>S: create Job (no trace context)
    J->>J: span scenario with outcome
  end
```

Notation: [sequence diagram in Mermaid](https://mermaid.js.org/syntax/sequenceDiagram.html).

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `main` `383d503`. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | Backend started with `node --import ./instrumentation.mjs`; the hook decides itself whether to trace. | §4.3, Q-1 |
| PAT-2 | Database spans by hand through `traceQuery`, statements without values. | §4.3, Q-2 |
| PAT-3 | Log lines carry `trace_id=… span_id=…`; IDs as `submission_id=<uuid>`. | §4.3, LABELS.md |
| PAT-4 | Trace context into a Kubernetes Job as env `TRACEPARENT`, never into a scenario Job. | §4.6, Q-4 |
| PAT-5 | Tracing in a Celery worker starts in `worker_process_init`. | §4.6 |
| PAT-6 | Compose fixture lifecycles: "up and down" (default), "keep running" (`KEEP_RUNNING=true`), `ATTENDED=true`. | S-5, `docker_compose_fixture.py` |
| PAT-8 | A Java service traced by the OpenTelemetry Java agent copied in at start (one-shot copy service or init container, shared volume, `JAVA_TOOL_OPTIONS`), not built into its image. | §4.8 |
| PAT-9 | Access-log lines (`"GET /path HTTP/1.1" 200`) give the same `http_*` fields as FAB's request lines. | §4.8, LABELS.md |
| PAT-10 | Services' own metrics scraped by Prometheus with the labels `stage` and `app`, next to the remote-written span metrics. | §4.7, `prometheus-local.yaml` |
| PAT-7 | A deployment's frontend URL as the backend's resource attribute `fab.frontend.url`, for dashboard links per row. | §4.5, LABELS.md |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

None for callers. Deployments that start the backend with their own command (not `start.sh`) still run, untraced,
until they add `--import ./instrumentation.mjs`. The log line gains ` trace_id=… span_id=…` before `:` only while a
span is active, that is only with tracing on. The local Keycloak realm now allows self-registration (a "Register" link
on its login page; local demo realm only, S-10).

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

✅ **(Q-5) Tempo 2.10 or 3.x locally?**
- a) `grafana/tempo:2.10.11`: the monolithic config used here is the long-documented one.
- b) 3.x: current, but its config changed and couldn't be checked here.

*Decided 2026-12-25 (user): b), `grafana/tempo:3.1.2` (latest, 2026-12-10), here and on prod.* 2.10 still gets
security backports, but prod starts empty now and 3.x has no way back to 2.x: starting on 3 avoids a migration with
data. `tempo-local.yaml` rewritten: no `ingester`, `compactor` (3.1.2 refuses them), retention in `backend_scheduler`
and `backend_worker`; checked with the 3.1.2 binary (`-config.verify`, started, `/ready`, `block_retention: 168h` in
`/status/config`). `tempo-cli migrate config` drops the retention, so not used.

*Proposal:* a) for now; move with the deployed stages' Tempo version.

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-20 | ✅ Q-1: the instrumentation checks `OTEL_TRACES_EXPORTER` itself; the start scripts always use `--import`. | One start command for every stage; off means no SDK import. | `start.sh`, `start_reverseproxy.sh`, `private:serve` changed (PAT-1). |
| 2026-12-20 | ✅ Q-2: database spans by hand. | postgres.js has no instrumentation; wrapping `SqlService` keeps values out. | `traceQuery` (PAT-2). |
| 2026-12-20 | ✅ Q-3: `trace_id` and `submission_id` as structured metadata, not labels. | Unbounded values blow up Loki's index. | LogQL `| submission_id="…"` (LABELS.md). |
| 2026-12-20 | ✅ Q-4: no telemetry into untrusted containers; Jobs get `TRACEPARENT` in env. | Untrusted code must not reach the collector or learn the trace. | Scenario spans measure from outside (§2.1). |
| 2026-12-23 | ✅ Keycloak's login events from its own user event metrics and the `jboss-logging` listener's lines; admin activity from the lines. | Built into Keycloak 26, no extension and no event store; admin events have no metric. | S-10; §2.1 (admin activity from lines). |
| 2026-12-24 | ✅ Keycloak's HTTP access log on, without the query string; no Keycloak traces. | User: "only access log, no traces", after "do we log all api calls, in particular OIDC requests to Grafana?": events cover logins and token exchanges, not JWKS, discovery or reading Admin API calls. Traces need a build option and add little for now. | S-10; the infrastructure plan's Keycloak step gets the same env. |
| 2026-12-23 | ✅ NGE traced by the Java agent copied in at start, as an init container in our fork of the NGE chart would (option c) of the infrastructure plan's question). | No new image and no OpenTelemetry Operator; the chart is ours. | S-11; PAT-8; the chart change is a follow-up (§1.4). |
| 2026-12-27 | ✅ NGE's compose profile and dashboard leave this PR for the infrastructure repo; the generic pipeline rules stay. | User: "#778 is fab right? it should have anything related to nge?!"; NGE is not FAB's, and a move to NGE's own compose repo would duplicate the whole stack. | S-19; REQ-8, REQ-9 out of this PR; §1.4. |
| 2026-12-25 | ✅ Q-5 b): Tempo 3.1.2 locally (and on prod, infrastructure plan 12). | User: "tempo 3.x", after its status (3.1.2 of 2026-12-10, 2.10 only backports) and advantages (current, no later migration with data, TraceQL metrics GA, vParquet5). | `tempo-local.yaml` in the 3.x form; the local Tempo volume is reset once (2.x blocks are readable, but nothing there is worth keeping). |
| 2026-12-26 | ✅ The dashboards shared by both backends are named "FAB/AI4REALNET: …" and carry the tag `ai4realnet` next to `fab` (S-14). | User, after asking whether AI4REALNET's submissions have a dashboard or tag of their own: they share FAB's dashboards (the same image, the `backend` variable picks the service). The title and the tag make that visible; a separate copy would drift. | uids stay `fab-requests`, `fab-submissions`, so links, the README and the integration test are unchanged. |
| 2026-12-26 | ✅ The backend image runs node 22 LTS instead of 23.5 (S-15, F-4). | node 23.5 hung at one start in five with the loader hook; 22 is what CI's backend tests use, and an LTS line. Node 24 LTS would also do, but would diverge from CI. Dropping the ESM hook was the fallback, at the cost of Express's route spans. | The frontend image stays on 23.5 (no hook there); a new image is needed before the merge. |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

| Fixed | ID | Source | Category | Severity | Finding | Commit message |
|---|---|---|---|---|---|---|
| ✅ | F-1 | local run of S-5, 2026-12-21 | bug | low | `docker-compose.yml`: the Postgres health check's `CMD-SHELL` runs only its first string, so `pg_isready` connects as the OS user `root`, and Postgres logs `role "root" does not exist` every 30 s. Step S-6, fixed by 3048928. | `fix(docker): pass the user and database to pg_isready so the Postgres health check stops logging role root errors.` |
| ✅ | F-2 | local run of S-5, 2026-12-21 | bug | medium | `docker/fab-frontend/additional-entrypoint.sh`: the local frontend calls the API at `api-localhost`, which neither resolves nor is the backend; the walkthrough's frontend pages stay empty. Step S-7, fixed by a3afb7c. | `fix(docker): point the local frontend's API calls at the backend's published port 8000.` |
| ✅ | F-3 | local run of S-5, 2026-12-21 | bug | high | `orchestrator_docker_compose.py`: no `print-flatland-version.log` (on K8s the init container writes it), so the evaluation fails; once written, the cleanup's `rmtree` fails on that file (`NotADirectoryError`). Step S-8, fixed by 571a82d. | `fix(orchestrator): record the submission's Flatland version before the run in the docker compose orchestrator, as the K8s one does.` |
| ✅ | F-4 | test on Kubernetes, 2026-12-26 | bug | high | `deployment/backend/Dockerfile`, `ts/backend/src/instrumentation/instrumentation.mts`: with tracing on, the backend on node 23.5 hangs in about one start in five while loading the app through OpenTelemetry's loader hook (`register()` with `import-in-the-middle`): no output, an idle event loop, no listening port, until the liveness or startup probe kills it. In 40 starts with the real config and database, 4 of 20 hung with `OTEL_TRACES_EXPORTER=otlp`, 0 of 20 with `none`; flyway was not involved. A hung start also ignores SIGTERM: the handler waits for `sdk.shutdown()`, which never finishes, so only the SIGKILL ends it. Fixed in d9d67fb (S-15): with node 22.24, 20 of 20 test starts with the hook came up, and the backends' traces still start at the reverse proxy. | `fix(backend): run the backend image on node 22 LTS, which CI tests, and exit 5 s after SIGTERM even if OpenTelemetry's shutdown hangs.` |

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

- **Trace** (W3C `trace_id`): all spans of one submission's flow. Not a log.
- **Span**: one timed operation (a request, a query, a scenario), with attributes.
- **`traceparent`**: the W3C header (or env `TRACEPARENT`) that carries the trace context between processes.
- **Stage** (`STAGE`, `deployment.environment`): `local`, `int`, `prod`, …; one Alloy per stage.
- **Span metrics** (`traces_span_metrics_*`): request counts and durations derived from spans by Alloy. Not
  application metrics.
- **Structured metadata**: per-line key/values in Loki, filterable but not indexed as labels.
- **User event** (Keycloak): a login, failed login (`LOGIN_ERROR`), sign-up (`REGISTER`), logout, … of a user or client;
  counted in `keycloak_user_events_total`. Not an admin event.
- **Admin event** (Keycloak): a change through the admin console or API (`operationType`, `resourceType`); logged only.
- **NGE**: the Netzgrafik-Editor; here its backend (Spring Boot, image `netzgrafik-editor-backend`).
- **Java agent** (`opentelemetry-javaagent.jar`): instruments a JVM at start through `-javaagent`, without code changes.

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-6 | F-1 | Postgres health check: one `CMD-SHELL` string with `$$POSTGRES_USER` and `$$POSTGRES_DB`. | bug | low | `fix(docker): pass the user and database to pg_isready so the Postgres health check stops logging role root errors.` | 3048928 | - | - |
| ✅ S-7 | F-2 | Local frontend: `additional-entrypoint.sh` rewrites `apiBase` to `http://localhost:8000`, as it does the Keycloak issuer. | bug | medium | `fix(docker): point the local frontend's API calls at the backend's published port 8000.` | a3afb7c | - | - |
| ✅ S-8 | F-3 | docker compose orchestrator: write `print-flatland-version.log` with the submission's image before the run (a failure fails the scenario, as on K8s); the cleanup deletes files as well as folders. | bug | high | `fix(orchestrator): record the submission's Flatland version before the run in the docker compose orchestrator, as the K8s one does.` | 571a82d | - | - |
| ✅ S-1 | - | Backend tracing: instrumentation entry point, start scripts, database spans, trace fields in logs, `submission_id` on spans, and `benchmark_id`, `suite_id` on the span that creates a submission. | feature | - | `feat(backend): trace requests, queries and published tasks with OpenTelemetry, off unless OTEL_TRACES_EXPORTER is set.` | 02c3676 | - | - |
| ✅ S-2 | - | `observability/` (Alloy pipeline and sources, local stores, Grafana datasources), compose profile `observability`, `OTEL_*` env, `.env.observability`, README (with the queries for one API call's logs and where to enter them), LABELS; `http_method`, `http_path`, `http_status` from the backend's request/response lines. | feature | - | `feat(observability): add the compose profile observability with one Alloy pipeline for every stage.` | c711101 | S-1 | Q-5 |
| ✅ S-3 | - | Dashboards "FAB: requests and errors" and "FAB: submissions", with the `backend` filter (the backend sets `benchmark_id`, `suite_id` on the submission-creating span in S-1); `fab.frontend.url` in the compose env; per row, links to the submission's logs and traces in Explore. | feature | - | `feat(observability): add Grafana dashboards for requests and submissions, per backend, linked to traces, logs and the frontend.` | 37c6cd6 | S-2 | - |
| ✅ S-4 | - | flatland3 orchestrator tracing: `telemetry.py`, Celery, `TRACEPARENT` into the orchestration Job, scenario spans, requirements, Dockerfiles. | feature | - | `feat(orchestrator): continue the submission's trace in the flatland3 orchestrator, one span per scenario.` | f2771b1 | S-2 | - |
| ✅ S-5 | - | Integration test of the profile `observability` (short and long submission); the compose fixture gets module-level `PROFILES` and the lifecycle `KEEP_RUNNING=true` (reuse a stack that is up, else start it, never stop it); `.env.observability` becomes a full env file; README walkthrough. | test | - | `test(observability): assert that a submission's traces, logs and span metrics arrive, optionally keeping the stack running.` | 5f47e26 | S-3, S-4 | - |
| ✅ S-10 | - | Keycloak: user event metrics and success lines (env), HTTP access log without query strings (env), Prometheus scrape of port 9000, dashboard "Keycloak: logins, sign-ups and admin activity", the dashboards' Grafana folder renamed from "FAB" to "Flatland" (it now holds NGE's and Keycloak's too), self-registration in the local realm, the integration test checks the `client_login` metric, the token request's access line and the dashboards, README section, LABELS. | feature | - | `feat(observability): count and log Keycloak's logins, failed logins, sign-ups, admin events and HTTP requests, with a dashboard.` | d34cbf9 | S-5 | - |
| ✅ S-11 | - | NGE: compose profile `nge` (Postgres, agent copy, backend with agent, log pattern and access log), access-log regex in `pipeline.alloy`, dashboard "NGE: requests and errors", README section, LABELS. | feature | - | `feat(observability): trace the NGE backend with the OpenTelemetry Java agent and log its requests, without a new image.` | 18db4f8 | S-5 | - |
| ✅ S-13 | - | flatland3 orchestrator: every log line of a task ends with `submission_id=<id>` (`log_submission_id` in `telemetry.py`, hooked into `after_setup_logger` and `after_setup_task_logger` of both Celery entry points), as the railway orchestrator's. | feature | - | `feat(orchestrator): end every log line of a flatland3 task with submission_id=<id>, so Loki finds a submission's whole log.` | b7ee505 | S-4 | - |
| ✅ S-12 | - | Tempo 3.1.2 (Q-5): compose image, `tempo-local.yaml` in the 3.x form (retention in `backend_scheduler` and `backend_worker`); the integration test run again | chore | - | `chore(observability): run Tempo 3.1.2 locally, as on prod.` | fe6176a | S-2 | - |
| ✅ S-14 | - | The dashboards shared by FAB and AI4REALNET: titles "FAB/AI4REALNET: requests and errors" and "FAB/AI4REALNET: submissions" (uids unchanged, so links keep working), the tag `ai4realnet` next to `fab`, and the error-log panel filtered by `app=~"(fab|ai4realnet)-backend.*"`: on Kubernetes ai4realnet's backend pods are labelled `app=ai4realnet-backend` (the subchart's alias), so `fab-backend.*` showed none of their lines | feature | - | `feat(observability): name the shared dashboards FAB/AI4REALNET, tag them ai4realnet, and show both backends' error lines on Kubernetes.` | dc6fea1 | S-3 | - |
| ✅ S-15 | F-4 | Backend image on `node:22.24.0-alpine3.25` (both stages) instead of `node:23.5.0-alpine3.20`: node 22 is the LTS line CI's backend tests run on, node 23 is out of support; the SIGTERM handler exits after 5 s at the latest. Verified by 20 starts with tracing on and the new image, none hung (as F-4's test). | bug | high | `fix(backend): run the backend image on node 22 LTS, which CI tests, and exit 5 s after SIGTERM even if OpenTelemetry's shutdown hangs.` | d9d67fb | S-1 | - |
| ✅ S-16 | - | `pipeline.alloy`: drop server spans of health checks (`/health…`, `/actuator/health…`) before the span metrics and Tempo; on a deployment NGE's two probes gave about 17,000 traces a day, which buried the requests and inflated the request rates. FAB's backend already skips them in `instrumentation.mts`; the access log keeps them. | feature | low | `feat(observability): drop the health checks' spans before the span metrics and Tempo.` | 5b512c4 | S-11 | - |
| ✅ S-17 | - | From the request dashboards to the traces: on the span-metric panels of "NGE: requests and errors" and "FAB/AI4REALNET: requests and errors" a data link per line, "Traces of this route" (the error panels also "failed only"), opening the route's traces in Explore in the dashboard's time range; on the NGE dashboard a Tempo table of the slow (over 1 s) and failed requests, one row per trace. No exemplars (user, 2026-12-27). | feature | low | `feat(observability): open the traces behind the request dashboards' lines, and list NGE's slow and failed requests.` | e05fe52 | S-11 | - |
| ✅ S-18 | - | `pipeline.alloy`: the health filter also drops database client spans without a statement; on a deployment, Spring Boot's health check left one such span per probe as a trace without a root after S-16 dropped the probe's server span. | fix | low | `fix(observability): drop the database connection checks that a dropped health check would leave behind as rootless traces.` | ad6f774 | S-16 | - |
| ✅ S-19 | - | NGE out of this PR: compose profile `nge`, `OTEL_JAVAAGENT_ENABLED`, the README section, the dashboard `nge-requests.json` (now in the infrastructure repo) and its check in the integration test removed; the pipeline's and `LABELS.md`'s wording made generic. | refactor | - | `refactor(observability): move NGE's compose profile and dashboard out of this repo, keeping the generic pipeline rules.` | 4d04b70 | S-11 | - |
| ✅ S-20 | - | Grafana's Prometheus data source gets `timeInterval: 60s`: Alloy writes span metrics once a minute, so with the default 15 s the request panels' `rate(…[$__rate_interval])` saw one sample in its 1-minute window and stayed empty (seen on a deployment with NGE's requests: 10 samples per 10 min, rate over 1m empty, over 5m a value). | bug | medium | `fix(observability): let Grafana know that span metrics come once a minute, so the request panels' rates aren't empty.` | 9cec4db | S-3 | - |

## 12. Change inventory

*Every file the change adds, modifies, renames or removes, and what stays unchanged on purpose.*

### 12.1 New files

*The files the change adds, and what each adds.*

| File | Adds |
|---|---|
| `ts/backend/src/instrumentation/instrumentation.mts` | SDK start behind `OTEL_TRACES_EXPORTER` (S-1); exit 5 s after SIGTERM at the latest (S-15) |
| `ts/backend/src/app/features/telemetry/telemetry.mts`, `telemetry.spec.ts` | `traceLogFields`, `isTracing`, `traceSubmissions`, also with the submission's benchmark and suite (S-1) |
| `observability/alloy/pipeline.alloy`, `sources-docker.alloy`, `sources-kubernetes.alloy` | shared pipeline and log sources (S-2); access-log fields (S-11); health filter (S-16, S-18) |
| `observability/loki/loki-local.yaml`, `tempo/tempo-local.yaml`, `prometheus/prometheus-local.yaml` | local stores (S-2); Keycloak scrape (S-10); Tempo 3 form (S-12) |
| `observability/grafana/datasources.yaml`, `dashboards.yaml` | datasources and dashboard provider (S-2) |
| `observability/README.md`, `LABELS.md` | how to run it; labels and fields (S-2); section "Keycloak" (S-10) |
| `.env.observability` | a copy of `.env` that turns tracing on, like `.env.test.*` (S-2, S-5); `OTEL_JAVAAGENT_ENABLED` (S-11, removed in S-19) |
| `observability/grafana/dashboards/fab-requests.json`, `fab-submissions.json` | dashboards (S-3) |
| `evaluation/flatland3_benchmarks/orchestrator/telemetry.py`, `test_telemetry.py` | orchestrator tracing helper and tests (S-4); `log_submission_id` (S-13) |
| `evaluation/flatland3_benchmarks/test_containers_observability.py` | integration test of the profile `observability` (S-5); Keycloak metric, the new dashboards (S-10) |
| `observability/grafana/dashboards/keycloak-events.json` | dashboard "Keycloak: logins, sign-ups and admin activity" (S-10) |

### 12.2 Modified files

*The files the change modifies, and what changes in each.*

| File | Changes |
|---|---|
| `package.json`, `package-lock.json` | OpenTelemetry dependencies (S-1) |
| `ts/backend/esbuild.mjs`, `ts/backend/package.json`, `ts/backend/tsconfig.check.json` | second entry point `instrumentation`, copied and loaded with `--import` (S-1) |
| `deployment/backend/start.sh`, `start_reverseproxy.sh` | `node --import ./instrumentation.mjs` (S-1) |
| `deployment/backend/Dockerfile` | `node:22.24.0-alpine3.25` (S-15) |
| `ts/backend/src/app/features/services/sql-service.mts`, `.spec.ts` | `traceQuery`, database spans (S-1) |
| `ts/backend/src/app/features/logger/logger.mts`, `.spec.ts` | `%x{trace}` token (S-1) |
| `ts/backend/src/app/features/controller/controller.mts`, `submission.controller.mts` | `traceSubmissions`; `submission_id=` in the send-task log line; `findSuiteId`, the new submission's span with `benchmark_id`, `suite_id` (S-1) |
| `ts/backend/test/integration/submission.controller.spec.ts` | the new submission's span gets its benchmark and suite (S-1) |
| `test_common/docker_compose_fixture.py`, `test_docker_compose_fixture.py` | module-level `PROFILES`; `KEEP_RUNNING=true` reuses a stack that is up and leaves it running (S-5) |
| `docker-compose.yml` | Postgres health check (S-6); profile `observability`, `OTEL_*` env of fab-backend and both orchestrators, `telemetry.py` mount (S-2, S-4); `fab.frontend.url` (S-3); Keycloak event and access log env (S-10) |
| `docker/keycloak/flatland-realm.json` | `registrationAllowed` (S-10) |
| `observability/grafana/dashboards.yaml` | folder "Flatland" instead of "FAB" (S-10) |
| `docker/fab-frontend/additional-entrypoint.sh` | local frontend calls the backend at `http://localhost:8000` (S-7) |
| `evaluation/flatland3_benchmarks/orchestrator/orchestrator_docker_compose.py` | `print-flatland-version.log` before the run, cleanup of files (S-8); tracing (S-4); `submission_id=` on every task line (S-13) |
| `evaluation/flatland3_benchmarks/orchestrator/queue_consumer.py`, `orchestration_job.py`, `orchestrator_common.py` | tracing (S-4); `submission_id=` on every task line in `queue_consumer.py` (S-13) |
| `evaluation/flatland3_benchmarks/orchestrator/requirements.txt`, `Dockerfile`; `docker/flatland3_benchmarks/orchestrator/Dockerfile` | OpenTelemetry packages, `telemetry.py` in the image; the local image installs the current requirements on top of the deps image (S-4) |

Unchanged on purpose: API, database schema, the frontend's code (S-7 only rewrites the local image's built bundle), the participants' images and the scenario Job definition
(`submission_job.yaml`).
