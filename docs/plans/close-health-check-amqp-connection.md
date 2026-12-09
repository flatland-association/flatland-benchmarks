# Close the broker connection after each health check (#744)

> **Status:** plan of 2026-12-09, draft. Based on `main` `3073de38` (release 0.20.0). Issue
> [#744](https://github.com/flatland-association/flatland-benchmarks/issues/744) ("Backend: every /health/live call
> leaks a RabbitMQ connection (CeleryService.isReady never closes it)", chenkins). Branch
> `fix/744-health-check-amqp-connection-leak`, PR: none yet. Open questions: none (§9.1).
>
> **Why:** every `GET /health/live` and every submission leaves one more open connection on the RabbitMQ broker. On
> the int deployments (probe every 5 s) the broker hit its memory watermark after about 4.5 h, became unready and took
> the backend's API down with it. The deployments now probe by TCP as a workaround; they can go back to
> `/health/live` once the check no longer leaks.

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

> `CeleryService.isReady()` opens a new AMQP connection to check that the broker is reachable, and never closes it
> […] It is called on every `GET /health/live` […] and before every task sent to Celery […]. So each health check,
> and each submission, leaves one more open connection on the broker.
>
> **Expected behavior:** The health check opens a connection, confirms it works, and closes it again (or reuses one
> connection), so the number of broker connections stays constant however often `/health/live` is called.
>
> **Test:** an integration test that calls `isReady()` (or `/health/live`) n times and asserts that the broker's
> connection count (management API `GET /api/connections`) does not grow, e.g. in
> `ts/backend/test/integration/health.controller.spec.ts`.

Requirements:

- **REQ-1** `CeleryService.isReady()` leaves no open broker connection behind, whether called by `/health/live` or by
  `sendTask`.
- **REQ-2** `/health/live` keeps its contract: 200 with both checks `UP` when the broker is reachable, 503 with
  `CeleryService` `DOWN` when it is not.
- **REQ-3** An integration test calls the check n times and shows that the broker's connections do not grow.

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

| ID | Priority | Quality goal | Scenario |
|---|---|---|---|
| NFR-1 | 1 | Bounded broker resources | A probe calling `/health/live` every 5 s for 24 h leaves the broker's connection count where it was before the first call. |
| NFR-2 | 2 | The check still tests reachability | A broker that is down or unreachable makes the next `/health/live` answer 503, not a cached "UP". |

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| Reporter, operator of the int deployments | chenkins | Probes can go back to `/health/live` without taking the broker down. |
| Backend maintainers / reviewers | FAB maintainers | A small fix with a regression test, no change to the API. |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| Switch the int deployments' readiness probes back from TCP to `/health/live`. | Deployment config, another repo; only after this fix is released. | Issue's workaround | - | - |
| `postSubmission` calls `celery.sendTask(...)` without `await`: its `try`/`catch` never sees a broker error, the request answers 200 anyway, and the rejection is unhandled. | Separate bug in `submission.controller.mts`, changes the API's error behaviour. | §3 | - | - |
| `sendTask`'s per-task Celery client holds its two connections (broker and result backend) until the task's result arrives; a task that never reports a result keeps them open. | Bounded by running tasks, not by probe rate; needs its own design (timeout or shared client). | §2.1 | - | - |
| A timeout on the check's `amqp.connect`, so a broker that accepts TCP but never answers cannot hang `/health/live`. | Pre-existing, not part of the leak. | §2.1 | - | - |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | `amqplib` 0.8.0 and `celery-node` 0.5.9 stay | Technical | Pinned in the root `package.json`; a library upgrade is not needed for the fix. |
| C-2 | `/health/live`'s response stays as it is | Technical | `ts/common/api-endpoints.ts`, swagger and `fab-clientlib` describe it; probes and `run-ci-press.mts` rely on it. |
| C-3 | Integration tests run against the `docker-compose.yml` stack | Technical | `ts/backend/test/integration/setup.mts` starts it with `.env` + `.env.test` (broker on 25672, management API on 35672). Not runnable in this sandbox (no Docker); CI runs them. |
| C-4 | Conventional commits, trunk-based | Convention | `CLAUDE.md`, release-please. |

### 2.1 Limitations

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

- `isReady()` still has no connect timeout: a broker that accepts TCP but never completes the AMQP handshake hangs
  `/health/live` (pre-existing; follow-up in §1.4).
- `sendTask` still opens and closes one extra connection per submission for its fail-fast check, besides the Celery
  client's own two (pre-existing; follow-up in §1.4 for the client's).

### 2.2 Assumptions

Not checked in code; they hold by construction of `CeleryService.isReady()` and the test stack.

- `connection.close()` releases the connection on the broker: amqplib sends `connection.close` and waits for
  `close-ok`.
- The test broker's management API accepts `guest`/`guest` from the host (the `rabbitmq:3.13.7-management` image sets
  `loopback_users.guest = false`; the AMQP tests already log in as `guest` from the host).
- The management API lists a closed connection as gone within a few seconds (it is event-driven); the test polls for
  it (§4.4).

## 3. Context and scope (checked 2026-12-09 on `main` `3073de38`)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

- `ts/backend/src/app/features/services/celery-client-service.mts`, `CeleryService.isReady()` (lines 56–60): returns
  `amqp.connect(url)` and drops the connection. A `TODO` proposes `celery.createClient(...).isReady()` instead.
- Its callers:
  - `HealthController.getHealth` (`health.controller.mts`, lines 70–77): only `.catch`es the promise to set
    `CeleryService` `DOWN`; the resolved value is unused.
  - `CeleryService.sendTask` (line 27): `await this.isReady()` to fail fast, then creates a `celery-node` client
    whose broker and backend each open their own connection, closed by `client.disconnect()` once the result
    arrives.
  - `postSubmission` (`submission.controller.mts`, ~line 190) calls `sendTask` without `await` (follow-up, §1.4).
- `celery-node`'s `Client.isReady()` (`node_modules/celery-node/dist/app/base.js`) waits for both its broker and its
  backend connection: two connections per check, closed only by `disconnect()`.
- Tests: `test/integration/health.controller.spec.ts` (unreachable broker → 503, unreachable DB → 503, healthy → 200),
  `test/integration/celery-client-service.spec.ts` (`sendTask` online and offline). Neither looks at the broker's
  connections. `setup.mts`'s `loadEnv()` (not exported) is the only place that knows the management port.
- No `docker-compose.yml` healthcheck calls `/health/live` (`fab-backend` checks `/api-docs`); `run-ci-press.mts`
  waits for it once at startup.

Scope: the change fixes `isReady()` and adds a regression test. It does not touch `sendTask`'s Celery client,
`postSubmission`, the endpoint contract or the deployments.

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| NFR-1 | 24 h of 5 s probes leave no connections | `isReady()` closes the connection it opened before it resolves (Q-1). | §4.3 |
| NFR-2 | A dead broker answers 503 | A fresh connection per check, no cached state (Q-1). | §4.3 |

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 Whoever opens a connection closes it.** `isReady()` opens its own connection, so it closes it before it
  resolves; callers get no handle to manage. (Q-1)
- **DP-2 A health check tests the broker now.** Each call opens a fresh connection; no long-lived connection whose
  state could be stale until a heartbeat fails. (Q-1)
- **DP-3 Test what the broker sees.** The regression test counts connections on the broker (management API), not
  calls on a mock, as the issue asks. (Q-2)

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| Check that the broker is reachable | `amqplib`'s `connect()` + `Connection.close()`, as today plus the close | `celery-node`'s `Client.isReady()` (two connections per check, plus a `disconnect()`), a long-lived shared connection |
| Count the broker's connections in a test | RabbitMQ management API `GET /api/connections`, already exposed by the test stack on `RABBITMQ_MANAGEMENT_PORT` | `rabbitmqctl` in the container (needs Docker exec from the test), a mocked `amqplib` |
| Test stack and ports | `setup.mts`'s `loadEnv()` (`.env` + `.env.test`) | a new env file or hard-coded port |

Not new on purpose: no new endpoint, setting, env variable, dependency or config key; `/health/live`'s payload stays.

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

Screenshots: none, the change is not visible.

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | No connection left behind | New test in `health.controller.spec.ts` (§4.4): n calls, then no connection named as the check's remains. Fails on `main`, passes on the branch. | 💡 | - |
| REQ-2 | Contract unchanged | Existing `health.controller.spec.ts` tests (503 unreachable broker, 503 unreachable DB, 200 healthy) and `celery-client-service.spec.ts` stay green. | 💡 | - |
| REQ-3 | Regression test | Same as REQ-1, run by CI's backend integration job. | 💡 | - |
| NFR-1 | Bounded connections | REQ-1's test with n = 20. | 💡 | - |
| NFR-2 | Dead broker → 503 | Existing "unreachable broker" test. | 💡 | - |

### 4.3 Close the connection in `isReady()` (REQ-1, REQ-2; Q-1)

*One part of the change: what changes and why, with the requirements and decisions it implements.*

```ts
async isReady(): Promise<void> {
  const connection = await amqp.connect(`amqp://${this.config.amqp.host}:${this.config.amqp.port}`, {
    clientProperties: { connection_name: 'fab-backend-is-ready' }, // Q-2
  })
  await connection.close()
}
```

- A failing `connect()` rejects as before, so both callers behave as before.
- The return type narrows from `Promise<unknown>` (an open `Connection`) to `Promise<void>`; no caller uses the value
  (§8.2).
- The stale `TODO` (use `celery.createClient(...).isReady()`) is removed, with the reason in the doc comment (two
  connections and a `disconnect()` per check).

### 4.4 Regression test (REQ-3; Q-2)

*One part of the change: what changes and why, with the requirements and decisions it implements.*

In `ts/backend/test/integration/health.controller.spec.ts`:

1. call `GET /health/live` 20 times through `ControllerTestAdapter`, each answering 200;
2. poll `GET http://localhost:<RABBITMQ_MANAGEMENT_PORT>/api/connections` (basic auth `guest`/`guest`) for up to
   ~10 s until no connection has `client_properties.connection_name == 'fab-backend-is-ready'`;
3. fail if one remains.

Filtering by the connection name keeps the test independent of other integration test files running in parallel
(e.g. `celery-client-service.spec.ts`'s worker). `setup.mts` exports a helper that returns the management API's base
URL from `loadEnv()`.

## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 Backend and broker

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

```mermaid
flowchart LR
    probe["Probe or monitor"] -->|"GET /health/live"| hc["HealthController ⬜"]
    sub["SubmissionController ⬜"] -->|sendTask| cs["CeleryService 🟨"]
    hc -->|isReady| cs
    cs -->|"connect, then close"| rmq[("RabbitMQ broker ⬜")]
    test["health.controller.spec.ts 🟨"] -->|"GET /api/connections"| rmq
    style cs fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style test fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style hc fill:#f1f3f5,stroke:#868e96,color:#000
    style sub fill:#f1f3f5,stroke:#868e96,color:#000
    style rmq fill:#f1f3f5,stroke:#868e96,color:#000
    style probe fill:#f1f3f5,stroke:#868e96,color:#000
```

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); 🟨 modified (yellow, dashed),
⬜ unchanged (grey).

**Motivation:** the leak is in the one method that opens the connection, so the fix stays there (DP-1); callers
are unchanged.

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| `CeleryService` | Hands evaluation tasks to the Celery workers over RabbitMQ and tells whether the broker is reachable. Not for evaluating or storing results. | 🟨 modified: checking the broker no longer leaves a connection open, so probes can call `/health/live` as often as they like. |
| `health.controller.spec.ts` | Integration tests of `/health/live`. Not for testing `sendTask`, which `celery-client-service.spec.ts` covers. | 🟨 modified: catches the leak if it comes back. |
| `setup.mts` | Starts the test stack and builds the test config from `.env` + `.env.test`. | 🟨 modified: tells tests where the broker's management API is. |
| `HealthController` | Answers `/health/live` from the database and broker checks. | ⬜ unchanged |

## 6. Runtime view (optional)

*How the components work together at runtime: the flows and modes the change adds or changes, when it changes behaviour.*

### 6.1 Health check (REQ-1, REQ-2; Q-1)

*One flow or mode, as a sequence or state diagram.*

```mermaid
sequenceDiagram
    participant P as Probe
    participant H as HealthController
    participant C as CeleryService
    participant R as RabbitMQ broker
    P->>H: GET /health/live
    H->>C: isReady
    C->>R: open connection named fab-backend-is-ready
    alt broker reachable
        R-->>C: connection open
        C->>R: close connection
        R-->>C: close ok
        C-->>H: resolved
        H-->>P: 200, CeleryService UP
    else broker unreachable
        R-->>C: connection error
        C-->>H: rejected
        H-->>P: 503, CeleryService DOWN
    end
```

Notation: [sequence diagram in Mermaid](https://mermaid.js.org/syntax/sequenceDiagram.html). New compared with
`main`: the connection's name and the "close connection" exchange.

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `main` `3073de38`. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | The backend names its health-check broker connection (`connection_name` `fab-backend-is-ready`), visible in the RabbitMQ management UI and used by the test. | §4.3, Q-2 |
| PAT-2 | Integration tests may read the broker's state through the management API. | §4.4, Q-2 |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

None for callers: `/health/live`'s status codes and payload stay, and `isReady()` still rejects when the broker is
unreachable. Visible only to type checks: `isReady()` returns `Promise<void>` instead of `Promise<unknown>` (the open
connection); its only users, `HealthController.getHealth` and `CeleryService.sendTask`, ignore the value.

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

✅ ~~**(Q-1) How does `isReady()` check the broker without leaking?**~~ **Decided 2026-12-09:** a), connect, then close.
- a) Connect, then close (the issue's proposed fix). One short-lived connection per check; tests reachability now.
- b) `celery.createClient(...).isReady()`, then `disconnect()` (the code's `TODO`). Two connections per check
  (broker and result backend), more work for the same answer.
- c) One long-lived connection, check its state. No churn, but needs reconnect and `error` handling, and reports
  "UP" until a heartbeat notices a dead broker (against NFR-2).

*Proposal:* a), the smallest change that meets REQ-1 and NFR-2; at a 5 s probe interval the churn is negligible.

✅ ~~**(Q-2) How does the regression test tell the check's connections from others?**~~ **Decided 2026-12-09:** a), name the connection in `isReady()` (production code, all deployments) and assert through the management API that none with that name remains.
- a) Name the connection (`clientProperties.connection_name`, supported by `amqplib` 0.8) and assert that none with
  that name remains (§4.4). Robust against parallel test files; the name also helps operators in the management UI.
- b) Compare the broker's total connection count before and after n calls. No code change for the test, but flaky
  when other test files open or close connections at the same time.
- c) Unit test with a mocked `amqplib`, asserting `close()` per `connect()`. Deterministic and runs without Docker,
  but does not show what the broker sees.

*Proposal:* a). c) could be added on top if a test without Docker is wanted. A test-only variant of a) (the test wraps `amqp.connect` with `vi.spyOn` to add the name) was considered and not taken: it couples the test to how `isReady()` calls `amqplib`, and the name also helps operators.

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-09 | ✅ Q-1: `isReady()` connects, then closes the connection before it resolves (§4.3). | Smallest change that meets REQ-1 and NFR-2. Not `celery-node`'s `Client.isReady()` (two connections and a `disconnect()` per check), not a long-lived connection (reconnect handling, stale "UP"). | One connection opened and closed per probe; the code's `TODO` goes. S-1 waits only for Q-2. |
| 2026-12-09 | ✅ Q-2: `isReady()` names its connection `fab-backend-is-ready`; the integration test asserts through the management API that none with that name remains after 20 calls (§4.4). | Robust against parallel test files and checks what the broker sees, as the issue asks. Not a total-count comparison (flaky in parallel runs), not only a mocked unit test (does not show the broker's view), not a test-only name via `vi.spyOn` (couples the test to the `amqplib` call). | The name is set in production code, so every deployment's health-check connections carry it in the RabbitMQ UI (PAT-1). The test needs Docker and runs in CI's integration job only. S-1 is unblocked. |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

None yet (no PR).

| Fixed | ID | Source | Category | Severity | Finding | Commit message |
|---|---|---|---|---|---|---|

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

- **Broker** (RabbitMQ, `config.amqp`): the message queue between the backend and the Celery workers. Not the Celery
  result backend, which here is the same RabbitMQ but a separate connection.
- **Health check** (`GET /health/live`, `HealthController.getHealth`): the endpoint probes call; checks the database
  and the broker. Despite its name it serves as readiness probe on the deployments.
- **Readiness check** (`CeleryService.isReady()`): opens a broker connection to see whether the broker is reachable.
  Not `celery-node`'s `Client.isReady()`.
- **Connection name** (`clientProperties.connection_name`): an AMQP client property the broker shows in its
  management UI and API.
- **Management API** (`RABBITMQ_MANAGEMENT_PORT`, `/api/connections`): RabbitMQ's HTTP API, used by the test to list
  connections.

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| 💡 S-1 | - | Close the connection in `isReady()`, name it, drop the stale `TODO` (§4.3); add the regression test and the management-URL helper (§4.4). | bug | high | `fix(backend): close the broker connection after each health check.` |  | - | - |

## 12. Change inventory

*Every file the change adds, modifies, renames or removes, and what stays unchanged on purpose.*

### 12.1 New files

*The files the change adds, and what each adds.*

| File | Adds |
|---|---|
| `docs/plans/close-health-check-amqp-connection.md` | This plan. |

### 12.2 Modified files

*The files the change modifies, and what changes in each.*

| File | Changes |
|---|---|
| `ts/backend/src/app/features/services/celery-client-service.mts` | `CeleryService.isReady()`: names the connection, closes it, returns `Promise<void>`; `TODO` replaced by a doc comment. |
| `ts/backend/test/integration/health.controller.spec.ts` | New test: 20 calls, then no `fab-backend-is-ready` connection on the broker. |
| `ts/backend/test/integration/setup.mts` | Exported helper returning the management API's base URL from `loadEnv()`. |

Unchanged on purpose: `health.controller.mts`, `submission.controller.mts`, `CeleryService.sendTask`,
`ts/common/api-endpoints.ts`, swagger, `fab-clientlib`, `docker-compose.yml`, `.env*`, `package.json`.
