# Close the broker connections of every evaluation task (#765)

> **Status:** plan of 2026-12-17, draft. Based on `main` `4185850d` (rebased on 2026-12-17, after #761 was merged). Issue
> [#765](https://github.com/flatland-association/flatland-benchmarks/issues/765) ("Backend: every submission whose
> task ends in FAILURE or never gets a result keeps two RabbitMQ connections open (CeleryService.sendTask)",
> chenkins). Branch `765-close-celery-task-connections`, PR
> [#766](https://github.com/flatland-association/flatland-benchmarks/pull/766). Open questions: none (§9.1).
>
> **Why:** each submission that starts an evaluation leaves two connections open on the RabbitMQ broker until the
> backend restarts. On the int deployments that added up to 140–190 connections within days; left alone they reach
> the broker's memory alarm, which blocks publishers and takes the backend's health check down, as in #744.

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

> `CeleryService.sendTask()` creates a `celery-node` client per submission and closes it only in the success path
> [...]. They stay open for the lifetime of the backend process when: 1. the task ends in `FAILURE` or `REVOKED` [...];
> 2. the task never gets a result (no worker consumes the queue, the worker dies, or the result expires) [...].
>
> Proposal: close the client in every outcome; give `get()` a timeout, or don't wait for the result in the backend at
> all [...]; `await` the readiness check before answering `POST /submissions` [...], and attach a `.catch()` that logs
> the task's final error; optionally reuse one client per queue; test: [...] the broker's connection count [...] is
> back to its value before.

Requirements:

- **REQ-1** Sending an evaluation task leaves no broker connection open, whatever becomes of the task (success,
  failure, no worker, no result).
- **REQ-2** The backend does not wait without limit for anything after the task is sent.
- **REQ-3** `POST /submissions` answers only after the task is in the broker's queue; when the broker can't take it,
  the request answers an error (as the code comment in `postSubmission` intends).
- **REQ-4** No unhandled promise rejection from sending a task; errors are logged.
- **REQ-5** A regression test shows that no task connection is left behind.

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

| ID | Priority | Quality goal | Scenario |
|---|---|---|---|
| NFR-1 | 1 | Bounded connections | After 20 tasks sent to a queue without a worker, no task connection of the backend is open. |
| NFR-2 | 2 | Compatible task messages | The Python Celery workers (railway, flatland3) receive and run the tasks as before; their CI integration jobs pass unchanged. |
| NFR-3 | 3 | Diagnosable | A task connection shows on the broker under its own name, like `fab-backend-is-ready` since #745. |

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| Operations of the int and prod deployments | chenkins | The broker no longer fills up with leaked connections; no restarts needed to clear them. |
| Orchestrator maintainers (railway, flatland3, ATM, power grid) | ai4realnet-orchestrators maintainers | Their workers receive the same task messages. |
| Submitters | users of FAB | A submission that can't be queued says so, instead of a success that never starts. |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| Close the connections leaked so far on the deployments (restart the backend once the fix is deployed). | Operations, not code. | §2.2 | - | - |
| Decide whether submissions that fail for technical reasons (not queued, image pull timeout) count against the daily limit. | A competition rule, wider than this PR; Q-2 keeps today's rule. | Q-2 | F-6 | [#666](https://github.com/flatland-association/flatland-benchmarks/issues/666) |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | The task message must stay Celery protocol v2, as celery-node 0.5.9 builds it | technical | The Python workers in this repo and in ai4realnet-orchestrators parse it; they are not changed. |
| C-2 | `amqplib` 0.8.0 | technical | Already a dependency (`isReady()`); the confirm channel (`createConfirmChannel`, `waitForConfirms`) is in 0.8. |
| C-3 | The workers' result backend is `rpc://` | organisational | `docker-compose.yml` and the orchestrators' READMEs set `BACKEND_URL=rpc://`; the deployments follow them (§3). |

### 2.1 Limitations

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

- The backend no longer learns a task's Celery outcome; a worker that crashes before it posts a status leaves the
  submission at its last status, as today in practice (§3). Statuses and results come through the API only.
- A confirm that doesn't come after publishing (a timeout or a dropped connection) gives the submission a `FAILURE`
  status and a 503, although the broker may have taken the task and the worker may run it; the status text says so
  ("Could not confirm that the evaluation was queued; please check this submission before submitting again."), and
  the worker's statuses then follow the `FAILURE` (comment at the `catch` in `postSubmission`; S-10, S-16).
- The timeout of `sendTask` (10 s for connecting, queueing and closing together, at least 1 s for the close) and of
  `isReady()`'s connect is fixed in code, not configurable.

### 2.2 Assumptions

*What must hold for the design to be correct, but is not checked in code.*

Not checked in code; they hold by construction of the orchestrators and deployments.

- The orchestrators report a submission's statuses and results through the FAB API, never only as the Celery task's
  return value.
- The number of submissions is small (a few per minute at most), so one short connection per task is cheap (Q-3).
- Connections leaked before the fix is deployed stay until the backend restarts (follow-up in §1.4).

## 3. Context and scope (checked 2026-12-17 on `main` `926bc1a6`)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

- `ts/backend/src/app/features/services/celery-client-service.mts`, `CeleryService`:
  - `sendTask(queue, payload, uuid)` awaits `isReady()`, then `celery.createClient(broker, backend, queue)` (two
    AMQP connections, unnamed), `client.sendTask(queue, [], payload, uuid)`, and returns
    `result.get().then(data => { client.disconnect(); return data })`.
  - `isReady()` opens and closes one connection named `fab-backend-is-ready` (#745); `HealthController` calls it
    too.
- celery-node 0.5.9 (`node_modules/celery-node/dist/app/`):
  - `Client.sendTask` returns at once; the publish runs in the background (`sendTaskMessage` does not return the
    promise of `isReady().then(() => broker.publish(...))`), so a caller can't wait for it.
  - `AsyncResult.get(timeout?)` polls the result every 500 ms and resolves only on `SUCCESS`, `FAILURE` or
    `REVOKED`; `FAILURE`/`REVOKED` reject (`isErrorStatus`), so `disconnect()` is skipped. Without a timeout it
    polls forever.
  - The message: properties `correlationId: <task id>`, `replyTo: ""`, `contentType: application/json`,
    `contentEncoding: utf-8`, `deliveryMode: 2`, headers `{ lang: "js", task: <name>, id: <task id> }`, body
    `[args, kwargs, {}]`, published to the default exchange with the queue as routing key, after
    `assertQueue(queue, { durable: true, autoDelete: false })`.
- The workers use `rpc://` as result backend (`docker-compose.yml:347,430`; the orchestrators' READMEs for the
  deployments). Celery 5.5's `RPCBackend.store_result` returns without publishing when the message has no `reply_to`
  (`if not routing_key: return`), and celery-node sends `replyTo: ""`. So the backend never gets a result from a
  Python worker: **every** submission with a non-offline test leaks its two connections, not only failed ones. This
  fits the observed counts (about 190 connections after 6 days). Reproduced on 2026-12-17 against RabbitMQ 3.13.7
  (the version of `docker/rabbitmq/Dockerfile`) and a Celery 5.5.2 worker with `rpc://`: the worker ran all 5 tasks
  sent the way `main` sends them, none got a result (`get(10000)` timed out), and 10 connections stayed open. The issue's case 1 holds for an `amqp` result
  backend; its case 2 is the normal case here.
- `ts/backend/src/app/features/controller/submission.controller.mts`, `postSubmission` (`:192-219`): inserts the
  submission and its `SUBMITTED` status, then calls `celery.sendTask(queue, payload, id)` **without `await`** inside
  `try`/`catch`, and answers `{ id }` at once. The `catch` never runs; a broker outage answers success and later
  causes an unhandled rejection.
- Nothing uses the task's result: `postSubmission` ignores it; only `celery-client-service.spec.ts` asserts it (with a
  celery-node worker, which stores results in the queue celery-node polls).
- Tests: `celery-client-service.spec.ts` (online: result `'fancy'` from a celery-node worker; offline: rejects with
  `getaddrinfo ENOTFOUND`), `submission.controller.spec.ts` spies on `CeleryService.prototype.sendTask` (real call),
  `health.controller.spec.ts` counts connections by name through the management API
  (`getRabbitMqManagementUrl()` in `setup.mts`).

Scope: `CeleryService.sendTask`, its call in `postSubmission`, and their tests. `isReady()`, the health check, the
workers and the message format stay as they are.

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| NFR-1 Bounded connections | 20 tasks without a worker leave no connection | Publish on one connection and close it in `finally`; don't wait for a result | §4.3, Q-1 |
| NFR-2 Compatible task messages | Python workers run the tasks as before | The same protocol v2 message celery-node builds, field by field | §4.3, C-1 |
| NFR-3 Diagnosable | Task connections show by name | `connection_name: fab-backend-send-task` | §4.3 |

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 The backend only queues tasks.** It does not wait for a task's Celery result; the orchestrators report
  statuses and results through the API (§2.2). (Q-1)
- **DP-2 Every connection the backend opens to the broker is closed in the same call,** in `finally`, as
  `isReady()` does since #745. (Q-1, Q-3)
- **DP-3 A submission request succeeds only when its task is queued:** the broker confirmed the message. (Q-2)

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| Open, name and close a broker connection | `amqplib` as in `isReady()` (`clientProperties.connection_name`) | A celery-node client, whose publish can't be awaited |
| Know the broker took the message | amqplib's confirm channel (`waitForConfirms`) | Polling for a result that never comes with `rpc://` |
| Task message format | celery-node's protocol v2 message (§3), field by field | A new format or a Celery library for Node |
| Record that a submission could not start | `submission_statuses` with `FAILURE` and a message | A new status or column (Q-2) |
| Regression test | `health.controller.spec.ts`'s count by connection name, `getRabbitMqManagementUrl()` | A new test helper |

Not new on purpose: the `POST /submissions` request and response, the task message, `isReady()` and the health
check, the queue naming (benchmark ID or the test's `queue`), the worker code.

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

Screenshots: none, the change is not visible. Local runs on 2026-12-17: backend `check`, unit tests, and the full
backend integration suite (136 of 136, `integration-no-setup`) against RabbitMQ 3.13.7 and PostgreSQL with the Flyway
migrations applied.

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | No connection left | New test in `celery-client-service.spec.ts`: 20 `sendTask` calls to a queue without a worker, then no connection named `fab-backend-send-task` (polled, as in `health.controller.spec.ts`). The name is new, so the test can't fail on `main`; there the leak shows as two unnamed connections per call (`rabbitmqctl list_connections`, as in #765). | ✅ local, 2026-12-17 (CI open) | - |
| REQ-2 | No endless wait | `sendTask` resolves with no worker on the queue (the test above finishes). | ✅ local | - |
| REQ-3 | Answer after queueing | `submission.controller.spec.ts`: `sendTask` rejecting → the request answers 503 and the submission gets a `FAILURE` status (Q-2); resolving → 200 as before. | ✅ local, 2026-12-17 (CI open) | - |
| REQ-4 | No unhandled rejection | Code review: `sendTask` is awaited in `try`/`catch`; no `get()` remains. | ✅ code review: `sendTask` is awaited in `try`/`catch` (S-3), no `get()` remains (S-2) | - |
| REQ-5 | Regression test | REQ-1's test, in CI's backend integration job. | ✅ local (CI open) | - |
| NFR-1 | Bounded connections | REQ-1's test with n = 20. | ✅ local | - |
| NFR-2 | Compatible messages | `celery-client-service.spec.ts`: a celery-node worker receives the payload; CI's `test-flatland3-benchmarks` and `test-ai4realnet-orchestrator-railway` run Python workers end to end. | ✅ local: the celery-node worker test, and a Celery 5.5.2 worker with `rpc://` ran 5 tasks with the payload as kwargs; Python CI jobs open | - |
| NFR-3 | Diagnosable | REQ-1's test filters by the name. | ✅ local | - |

### 4.3 Queue a task on one confirmed, closed connection (REQ-1, REQ-2, REQ-4; Q-1, Q-3)

*One part of the change: what changes and why, with the requirements and decisions it implements.*

```ts
async sendTask(queue: string, payload: json, uuid: string): Promise<void> {
  const connection = await amqp.connect(this.brokerUrl(), {
    clientProperties: { connection_name: 'fab-backend-send-task' },
  })
  try {
    const channel = await connection.createConfirmChannel()
    await channel.assertQueue(queue, { durable: true, autoDelete: false })
    // Celery protocol v2, as celery-node 0.5.9 builds it; no reply_to, as the workers' rpc:// backend stores nothing then
    channel.publish('', queue, Buffer.from(JSON.stringify([[], payload, {}])), {
      contentType: 'application/json',
      contentEncoding: 'utf-8',
      deliveryMode: 2,
      correlationId: uuid,
      replyTo: '',
      headers: { lang: 'js', task: queue, id: uuid },
    })
    await channel.waitForConfirms()
  } finally {
    await connection.close()
  }
}
```

- A failing `connect()` rejects as before ("fail fast"), so the separate `isReady()` call in `sendTask` goes: one
  connection per task instead of three.
- `sendTask` returns `Promise<void>`: nothing reads the result (§3, §8.2).
- `celery-node` is no longer imported by production code; only the spec's worker uses it, so it moves to
  `devDependencies` (S-15). The backend image still contains it, as it copies all of `node_modules`.
- amqplib emits `error` on a failing connection or channel, and Node ends the process on an `error` event without a
  listener (reproduced with a queue declared with other properties: `PRECONDITION_FAILED`). `sendTask` adds a
  listener to both that only logs; the awaited call that failed rejects anyway (S-5).
- A broker in a memory or disk alarm blocks publishers: it never confirms and doesn't read the close. `sendTask`
  bounds connecting (amqplib's `timeout` socket option), publishing and closing by one deadline, `taskTimeoutMs`
  (10 s), so the request answers within about 10 s (S-6, S-17). Checked against the local broker with its memory
  alarm set.
- When queueing fails, the connection is dropped at once (its socket destroyed) instead of closed: a broker that
  failed the task may not answer a close. After a queued task a graceful close gets the time left, at least a tenth
  of `taskTimeoutMs`, and a close that doesn't finish drops the connection (S-17).
- Once published, only a nack (amqplib: "message nacked") says that the broker didn't take the task. A timeout or a
  closed channel ("channel closed") leaves it open: `sendTask` then rejects with `TaskNotConfirmedError`, and the
  controller words the status accordingly (S-16, §4.4).
- `sendTask` and `isReady()` open their named connections through one private `connect(name, timeout)`, both with
  `taskTimeoutMs`, so the health check doesn't wait minutes for a host that drops packets (S-11, S-18).

### 4.4 Answer `POST /submissions` after queueing (REQ-3, REQ-4; Q-2)

*One part of the change: what changes and why, with the requirements and decisions it implements.*

- `await celery.sendTask(queue, payload, id)` inside the existing `try`; on success answer `{ id }` as before.
- On failure: log the error, add a `FAILURE` status with the fixed message "Could not queue the evaluation; please
  try again later.", and answer 503 Service Unavailable with the same text and the submission's ID (Q-2). The
  error itself goes to the log only: it names the broker's host and port (S-7).
- A `TaskNotConfirmedError` (§4.3) gets the text "Could not confirm that the evaluation was queued; please check
  this submission before submitting again." instead, as the worker may still run the task (S-16).
- If that status can't be stored either (e.g. the database is down too), log it and still answer 503 with the ID
  (S-8).
- The info log names the task, its tests and the queue; the full payload, with the submission data URL that may
  carry credentials, only goes to the debug log (S-19).
- The frontend's "new submission" dialog shows the error as before, then opens the kept submission, so the submitter
  sees its `FAILURE` status instead of retrying blindly (S-20).
- An insert that returns no ID throws a `ControllerError` (500) inside the transaction, in `postSubmission` and in
  the `skip_enqueue` handler; a `return` there only left the callback, and the handler went on without an ID and
  answered twice (S-13, also on `main`).

## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 Backend and broker

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

```mermaid
flowchart LR
    user["Submitter"] -->|"POST /submissions"| sub["SubmissionController 🟨"]
    sub -->|sendTask| cs["CeleryService 🟨"]
    hc["HealthController ⬜"] -->|isReady| cs
    cs -->|"connect, publish, confirm, close"| rmq[("RabbitMQ broker ⬜")]
    rmq -->|task| worker["Celery workers ⬜"]
    worker -->|"statuses and results, via the API"| api["FAB API ⬜"]
    test["celery-client-service.spec.ts 🟨"] -->|"GET /api/connections"| rmq
    style sub fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style cs fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style test fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style user fill:#f1f3f5,stroke:#868e96,color:#000
    style hc fill:#f1f3f5,stroke:#868e96,color:#000
    style rmq fill:#f1f3f5,stroke:#868e96,color:#000
    style worker fill:#f1f3f5,stroke:#868e96,color:#000
    style api fill:#f1f3f5,stroke:#868e96,color:#000
```

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); 🟨 modified (yellow, dashed),
⬜ unchanged (grey).

**Motivation:** the leak is in the one method that opens the task connections, so the fix stays there (DP-2); the
controller only starts awaiting it (DP-3).

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| `CeleryService` | Hands evaluation tasks to the Celery workers over RabbitMQ and tells whether the broker is reachable. Not for evaluating, nor for collecting statuses or results, which come through the API. | 🟨 modified: queuing a task no longer leaves connections open on the broker. |
| `SubmissionController` | Accepts submissions and starts their evaluation. Not for running it. | 🟨 modified: a submission that can't be queued answers an error and is marked failed, instead of succeeding and never starting. |
| `celery-client-service.spec.ts` | Integration tests of `CeleryService.sendTask`. Not for the health check, which `health.controller.spec.ts` covers. | 🟨 modified: catches the leak if it comes back. |
| `HealthController` | Answers `/health/live` from the database and broker checks. | ⬜ unchanged |

## 6. Runtime view (optional)

*How the components work together at runtime: the flows and modes the change adds or changes, when it changes behaviour.*

### 6.1 Submitting with a non-offline test (REQ-1–REQ-4; Q-1, Q-2)

*One flow or mode, as a sequence or state diagram.*

```mermaid
sequenceDiagram
    participant U as Submitter
    participant S as SubmissionController
    participant C as CeleryService
    participant R as RabbitMQ broker
    U->>S: POST /submissions
    S->>S: insert submission and status SUBMITTED
    S->>C: sendTask
    C->>R: open connection named fab-backend-send-task
    alt broker reachable
        C->>R: publish task message on a confirm channel
        R-->>C: confirm
        C->>R: close connection
        C-->>S: resolved
        S-->>U: 200 with the submission id
    else broker unreachable or no confirm
        R-->>C: error
        C->>R: close connection if open
        C-->>S: rejected
        S->>S: insert status FAILURE with the error
        S-->>U: 503
    end
```

Notation: [sequence diagram in Mermaid](https://mermaid.js.org/syntax/sequenceDiagram.html). New compared with
`main`: the named connection, the confirm and the close; the `FAILURE` status and the 503 (today the request answers
200 before the broker is reached, and the two celery-node connections stay open).

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `main` `4185850d`. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | The backend writes Celery task messages itself (protocol v2) instead of through celery-node. | §4.3, Q-1 |
| PAT-2 | Fire and confirm: the backend never waits for a task's Celery result. | §4.1 DP-1 |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

None for API callers: `POST /submissions` keeps its request and success response. Changed behaviour:

- `POST /submissions` answers 503 (was 200) when the broker can't take the task, and the submission gets a `FAILURE`
  status with a fixed message (Q-2). Before, the request succeeded and the submission stayed `SUBMITTED` forever.
  S-3, S-7.
- `CeleryService.sendTask` returns `Promise<void>` instead of the task's result. Internal; only
  `celery-client-service.spec.ts` read the result, and it changes in S-2.

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

✅ ~~**(Q-1) How does `sendTask` publish so that it can wait for the publish and close every connection?**~~
**Decided 2026-12-17:** a), amqplib directly (chenkins).
- a) amqplib directly: one named connection, a confirm channel, the celery-node message field by field (§4.3). About
  25 lines; the format is pinned by C-1 and covered by the workers' CI jobs (NFR-2).
- b) Keep celery-node: `await client.isReady()`, then publish through its internal `client.broker.publish(...)` with
  `client.createTaskMessage(...)`, then `disconnect()`. Relies on members that are not part of its API, and still
  opens two connections (broker and result backend).
- c) Keep celery-node's `get()` with a timeout and `.finally(disconnect)`, as the issue proposes. With `rpc://` the
  result never comes (§3), so every task holds two connections for the full timeout; a timeout long enough for an
  evaluation (hours) leaves many connections open.

*Proposal:* a): it is the only option that closes the connection as soon as the task is queued.

✅ ~~**(Q-2) What happens to the submission when its task can't be queued?**~~ **Decided 2026-12-17:** a), 503 and a
`FAILURE` status (chenkins).
- a) Answer 503, add a `FAILURE` status with the error as message. The submitter sees why it never started and may
  submit again; the daily limit counts it (as any submission).
- b) Answer 500 (the controller's default error), leave the submission `SUBMITTED`. Today's intent, but the
  submission waits forever.
- c) Delete the submission again and answer 503. No trace, but deleting in the error path needs a second transaction.

*Proposal:* a).

✅ ~~**(Q-3) One connection per task, or one long-lived connection for all tasks?**~~ **Decided 2026-12-17:** a), one
per task (chenkins).
- a) One per task, closed in `finally` (§4.3): no reconnect logic; submissions are rare (§2.2).
- b) One shared connection and channel, opened lazily: fewer handshakes, but needs reconnect and error handling
  after broker restarts, and a leak again if it is reopened without closing.

*Proposal:* a).

None open.

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-17 | ✅ `sendTask` publishes with amqplib on a named confirm channel and closes the connection in `finally`; no Celery result is awaited (Q-1 a), chenkins). | With the workers' `rpc://` backend no result ever comes (§3); celery-node's publish can't be awaited, and its internals are not API; a timeout would hold the connections for hours. | S-2; the backend writes the task message itself (PAT-1, C-1); `sendTask` returns `Promise<void>` (§8.2); `celery-node` only in tests (§1.4). |
| 2026-12-17 | ✅ A submission whose task can't be queued answers 503 and gets a `FAILURE` status with the error (Q-2 a), chenkins). | The submitter sees why it never started; leaving it `SUBMITTED` waits forever; deleting it needs a second transaction in the error path. | S-3; changed behaviour for `POST /submissions` (§8.2); the daily limit counts such a submission; confirmed on 2026-12-17 against F-6, the general question is [#666](https://github.com/flatland-association/flatland-benchmarks/issues/666). |
| 2026-12-17 | ✅ The `FAILURE` status and the 503 of a submission that can't be queued carry a fixed text, not the error (F-4, chenkins: "fix all findings"). | The error names the broker's host and port, and a submission's statuses can be read by others; the log keeps the error. | Refines Q-2's "with the error"; S-7. |
| 2026-12-17 | ✅ A submission whose task the broker may have taken without confirming it gets `FAILURE` with a text that says so, not "not queued" (F-15, chenkins: "fix all findings"; first of the finding's two proposals). | Keeps one rule for the submitter (503 and `FAILURE`), with no new status value; leaving it `SUBMITTED` for an admin would need a way to find such submissions. | S-16; the worker's statuses may follow the `FAILURE` (§2.1). |
| 2026-12-17 | ✅ One connection per task (Q-3 a), chenkins). | Submissions are rare (§2.2); a shared connection needs reconnect handling and could leak again. | S-2; one handshake per submission. |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

PR [#766](https://github.com/flatland-association/flatland-benchmarks/pull/766), based on `main` 4185850. F-1 comes
from the issue-references check on 2026-12-17, at c04c501. Code review findings (F-2–F-14) were added on 2026-12-17,
at c04c501; their line numbers refer to it. Code review findings (F-15–F-22) were added on 2026-12-17, at ba1ba20; their line numbers refer to it. No PR review threads, conversation comments or reviews
yet; no TODOs added in the PR. Fixed: ✅ fixed, ⏭️ taken over by a follow-up (§1.4), — dropped, `⚠️` resolved on
GitHub without a code change and without a reason; empty is open.

| Fixed | ID | Source | Category | Severity | Finding | Commit message |
|---|---|---|---|---|---|---|
| ✅ | F-1 | code review | style | low | `ts/backend/src/app/features/services/celery-client-service.mts:21`: the `sendTask` docstring cites #765, which this PR closes; a closed issue's number in the code points readers to history rather than to the reason. The reason is already in the docstring. (`isReady()` cites #744 the same way.) Fixed in 8114beb (S-4). | docs(backend): drop the issue number from the sendTask docstring. |
| ✅ | F-2 | code review | robustness | high | `ts/backend/src/app/features/services/celery-client-service.mts:33,37`: no `error` listener on the connection or the channel. amqplib 0.8 emits `error` when the server closes the channel (`channel.js:233,426`) or the connection fails (`connection.js:344,353,428`), and Node throws an unhandled `error` event: the backend process exits instead of answering 503. Reproduced on 2026-12-17: a queue declared before with `durable: false` makes `assertQueue` fail with `PRECONDITION_FAILED`, and the process exits with code 1. On `main` celery-node's channels had no listener either. Fix: `connection.on('error', ...)` and `channel.on('error', ...)` that log; the pending awaits reject anyway. Fixed in e335500 (S-5). | fix(backend): log broker connection and channel errors while queueing a task, instead of crashing the backend. |
| ✅ | F-3 | code review | robustness | high | `ts/backend/src/app/features/services/celery-client-service.mts:33,50`: neither `amqp.connect` nor `waitForConfirms` has a timeout, and `postSubmission` now awaits them. When the broker blocks publishers (memory or disk alarm, as in #744), the confirm never comes: the request hangs and keeps its `fab-backend-send-task` connection open. A host that drops packets makes the connect wait for the OS timeout. On `main` the request didn't wait. Fix: a connect `timeout` and a timer racing `waitForConfirms`; on expiry close the connection and reject. Fixed in 36c66f4 (S-6). | fix(backend): give up queueing a task after a timeout, so a blocked broker doesn't hang submissions. |
| ✅ | F-4 | code review | security | medium | `ts/backend/src/app/features/controller/submission.controller.mts:217-222`: the `FAILURE` status message and the 503 response carry the raw error, e.g. `connect ECONNREFUSED 10.0.0.5:5672` or the broker's host name. On `main` status messages are returned to anyone (#759; #761, merged on 2026-12-17 after this review, limits the full status history to the submitter and admins), so internal addresses become public. Fix: a fixed message ("Could not queue the evaluation; please try again later."), the details in the log only. Fixed in f4883a7 (S-7). | fix(backend): keep broker details out of the status of a submission that could not be queued. |
| ✅ | F-5 | code review | test-coverage | medium | `ts/backend/test/integration/submission.controller.spec.ts:57,589`: `vi.spyOn(CeleryService.prototype, 'sendTask')` only spies, so every `POST /submissions` test calls the real `sendTask`. Now that it is awaited, the controller tests need a reachable broker (503 otherwise) and leave durable tasks in benchmark queues that no worker reads; they pile up across local reruns. On `main` the tasks were published as well, but a broker outage didn't fail the tests. Fix: `.mockResolvedValue(undefined)` on both spies. Fixed in 10a9500 (S-9). | test(backend): mock queueing in the submission controller tests, so they don't publish to the broker. |
| ✅ | F-7 | code review | correctness | low | `ts/backend/src/app/features/controller/submission.controller.mts:213`: every rejection of `sendTask` counts as "not queued", also a connection that drops after the broker took the message but before its confirm. Then the worker runs the task anyway, and the statuses read `SUBMITTED`, `FAILURE`, `STARTED`, `SUCCESS`; the submitter, told to retry, may submit twice. Narrow window; fix: document it, or word the status as uncertain when only the confirm failed. Fixed in 075e399 (S-10). | docs(backend): note that a lost confirm can mark a queued task's submission as failed. |
| ✅ | F-8 | code review | robustness | low | `ts/backend/src/app/features/controller/submission.controller.mts:218-221`: if the `FAILURE` status insert throws (database down as well), the request answers a generic 500 without the ID and the submission stays `SUBMITTED`. Fix: catch and log the insert's error, and still answer 503 with `{ id }`. Fixed in e993ac6 (S-8). | fix(backend): answer 503 with the submission ID even when its failure status can't be stored. |
| ✅ | F-9 | code review | test-coverage | low | `ts/backend/test/integration/celery-client-service.spec.ts:35`: the leak test covers only successful publishes; no test shows that a failing `assertQueue` or publish closes the connection (and, with F-2, that the process survives). Fix: a test that declares the queue with other properties first, expects `sendTask` to reject, and no `fab-backend-send-task` connection to remain. Fixed in e335500 (S-5). | test(backend): check that a failing task publish closes its broker connection. |
| ✅ | F-10 | code review | design | low | `ts/backend/src/app/features/services/celery-client-service.mts:33,64`: `sendTask` and `isReady` build the same broker URL and open a named connection the same way. Fix: a private `connect(name)` helper used by both. Fixed in b8c86ee (S-11). | refactor(backend): open named broker connections in one place. |
| ✅ | F-11 | code review | style | low | `ts/backend/test/integration/celery-client-service.spec.ts:50`: the management API's response is cast to an array without checking `response.ok`; a 401 or 404 (wrong port, credentials) fails as `connections.filter is not a function`. `health.controller.spec.ts:72` has the same pattern. Fix: assert `response.ok` first, in a shared helper next to `getRabbitMqManagementUrl()`. Fixed in 28ae178 (S-12). | test(backend): fail clearly when the broker's management API can't be read. |
| ✅ | F-12 | code review | bug | low | `ts/backend/src/app/features/controller/submission.controller.mts:172-174`: the `return` after "could not insert submission" only leaves the transaction callback; the handler goes on with `id` undefined, sends the task, and answers a second time (`ERR_HTTP_HEADERS_SENT`); with this PR it also tries to insert a `FAILURE` status for it. On `main` the same, without the status insert. Fix: throw a `ControllerError` in the callback instead. Fixed in 99d28f5 (S-13). | fix(backend): stop a submission request whose insert returned no ID. |
| ✅ | F-13 | code review | style | low | `ts/backend/src/app/features/controller/submission.controller.mts:210`: `Sending ${payload} to celery ...` logs `[object Object]`. On `main` the same. Fix: `JSON.stringify(payload)`. Fixed in 7d79942 (S-14). | fix(backend): log the payload of a queued task. |
| ✅ | F-14 | code review | build | low | `package.json:39`: `celery-node` stays in `dependencies` although only the spec's worker uses it now. Corrected: moving it doesn't take it out of the backend image, whose `npm ci` installs dev dependencies too and which copies all of `node_modules`; the move only declares it test-only. Fixed in 663d53c (S-15). | build(deps): move celery-node to devDependencies. |
| ✅ | F-15 | code review | correctness | medium | `ts/backend/src/app/features/services/celery-client-service.mts:41`, `ts/backend/src/app/features/controller/submission.controller.mts:216-218`: a confirm timeout is treated as "not queued", but the publish frame may already sit in the broker's socket buffer. A broker under a short memory alarm reads it once the alarm clears (within the close's 10 s or later), queues the task, and the worker runs it, while the submission got `FAILURE`, a 503 and "please try again later"; the retry evaluates the same model twice. F-7 documents only the dropped-connection case; S-6's timeout makes this one more likely. Fix: on a publish timeout, word the status as uncertain ("Could not confirm that the evaluation was queued ...") and widen the comment, or keep `SUBMITTED` and leave the decision to an admin. Fixed in 302215b (S-16). | fix(backend): mark a submission whose task the broker didn't confirm in time as uncertain, not as not queued. |
| ✅ | F-16 | code review | robustness | low | `ts/backend/src/app/features/services/celery-client-service.mts:35,41,46`: connecting, publishing and closing each get their own 10 s, one after the other, so a request can take about 30 s before it answers 503. A reverse proxy with a shorter read timeout answers 504 first, and the client gets neither the 503 nor the submission ID. Fix: one deadline across the three, or destroy the socket right away when the publish already failed or timed out (also helps F-15). Fixed in 07b5841 (S-17). | fix(backend): bound queueing a task by one overall deadline. |
| ✅ | F-18 | code review | robustness | low | `ts/backend/src/app/features/services/celery-client-service.mts:84`: `isReady()` connects without a timeout, so `/health/live` waits for the OS TCP timeout (minutes) when the broker's host drops packets. On `main` the same; S-11's `connect(name, timeout?)` makes the fix one argument. Fix: pass `taskTimeoutMs` (or a health-specific timeout). Fixed in c952efa (S-18). | fix(backend): give the broker health check a connect timeout. |
| ✅ | F-17 | code review | security | low | `ts/backend/src/app/features/controller/submission.controller.mts:211`: since S-14 the info log shows the full payload, including `submission_data_url`, which #761 now hides from everyone but the submitter and admins. An image URL with embedded credentials (`https://user:token@registry/...`) ends up in the backend's info log. Before, the line logged `[object Object]`. Fix: log the queue and the test IDs at info, and the full payload at debug. Fixed in daf7a1d (S-19). | fix(backend): keep submission data URLs out of the info log when queueing a task. |
| ✅ | F-19 | code review | design | low | `ts/frontend/src/app/components/new-submission-modal/new-submission-modal.component.ts:170,180`: on the new 503 the frontend never reads the submission ID in the body: `apiService.post` rejects, the global error handler shows a toast, and the modal stays open. The user doesn't learn that a `FAILURE` submission was kept, and each retry adds another. On `main` a broker failure gave a 500 without an ID and the same toast. Fix: catch the 503 and navigate to the kept submission, or say that it was kept. Fixed in dd29d94 (S-20). | fix(frontend): show the submission that was kept when its evaluation could not be queued. |
| ✅ | F-20 | code review | docs | low | `ts/backend/src/app/features/controller/submission.controller.mts:107-108`, `fab-clientlib/openapi.json`: the swagger gains the 503 response of `POST /submissions`, but the committed `openapi.json` and the generated clientlib don't; on `main` the two were identical. CI regenerates the clientlib itself, so nothing fails, but the committed clientlib drifts. Fix: regenerate `openapi.json` and the clientlib. Fixed in 29f333f (S-21). | build(clientlib): regenerate the client for the 503 answer of posting a submission. |
| ✅ | F-21 | code review | style | low | `ts/backend/test/integration/submission.controller.spec.ts:284-286`: the new `test.each` sits between the comment "data set in V4.1__ai4realnet_example.sql / V5.2__publishable_submission.sql" and the test it describes ("should list published submissions (no user)"). Fix: move the new tests above the comment. Fixed in 2b461c8 (S-22). | test(backend): keep the seed data comment on the test it describes. |
| ✅ | F-22 | code review | test-coverage | low | `ts/backend/test/integration/submission.controller.spec.ts:303`: the test waits a fixed 500 ms before checking that no task was sent; on a slow machine the old handler's late `sendTask` could come after it, so the test would pass without catching the bug, and every run pays the wait. Fix: wait until the handler has finished (e.g. a spy on `respond` or the controller's handler promise) instead of a fixed time. Fixed in a9840a8 (S-23). | test(backend): wait for the submission handler instead of a fixed time. |
| — | F-6 | code review | design | medium | `ts/backend/src/app/features/controller/submission.controller.mts:123`: `isDailyLimitReached` counts a submission that could not be queued, so with a daily limit of 1 a submitter who got 503 during a broker outage gets 429 on retry. Q-2's decision accepts this ("the daily limit counts it"); this finding asks to reconsider it. Fix: leave submissions whose newest status is this `FAILURE` out of the count. Dropped: kept as decided in Q-2 a): such a submission counts, as worker-side failures do today; whether technical failures should count is [#666](https://github.com/flatland-association/flatland-benchmarks/issues/666) (chenkins, 2026-12-17). | fix(backend): don't count submissions that could not be queued against the daily limit. |

Issue references: the PR fixes #765 ("Fixes #765" in the PR body, S-1); the `sendTask` docstring references it (F-1).

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

- **Task** (Celery task message, `sendTask`): the message that starts a submission's evaluation on a worker, named
  after its queue. Not the submission itself.
- **Queue** (`queue` in `postSubmission`): the benchmark ID, or the single test's `queue` override. Task name and
  queue name are the same.
- **Result backend** (`BACKEND_URL`, `rpc://`): where Celery workers store a task's return value. Not the FAB API,
  where the orchestrators post statuses and results.
- **Confirm** (amqplib confirm channel, `waitForConfirms`): the broker's acknowledgement that it took a published
  message. Not the worker's acknowledgement that it ran the task.
- **Task connection** (`connection_name: fab-backend-send-task`): the connection `sendTask` opens. Not the health
  check's `fab-backend-is-ready`.

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-1 | - | This plan. | docs | low | docs(plans): plan closing the broker connections of every evaluation task. | a6fe4ef | - | - |
| ✅ S-2 | - | `sendTask` on one named, confirmed connection, closed in `finally`, without waiting for a result (§4.3); `celery-client-service.spec.ts`: the worker receives the payload, the offline test stays, a new test for no leftover connections (REQ-1, REQ-5). | bug | high | fix(backend): queue evaluation tasks on one broker connection and close it, instead of waiting for a result that never comes. | 9137773 | S-1 | - |
| ✅ S-3 | - | `postSubmission` awaits `sendTask`; on failure a `FAILURE` status and 503 (§4.4); tests in `submission.controller.spec.ts`; breaking behaviour in §8.2. | bug | medium | fix(backend): answer a submission only once its evaluation task is queued, and mark it failed otherwise. | 24fc494 | S-2 | - |
| ✅ S-4 | F-1 | Drop "(#765)" from the `sendTask` docstring. | docs | low | docs(backend): drop the issue number from the sendTask docstring. | 8114beb | S-2 | - |
| ✅ S-5 | F-2, F-9 | `error` listeners on the task's connection and channel that only log (§4.3); integration test: a queue declared with other properties makes `sendTask` reject with `PRECONDITION_FAILED`, the process keeps running and no task connection remains (fails without the listeners). | robustness | high | fix(backend): log broker connection and channel errors while queueing a task, instead of crashing the backend. | e335500 | S-2 | - |
| ✅ S-6 | F-3 | `taskTimeoutMs` (10 s) bounds connecting, publishing and closing; a close that times out destroys the socket (§4.3); new unit test `celery-client-service.spec.ts` with amqplib mocked: the message, a broker that neither confirms nor closes, a failing publish. | robustness | high | fix(backend): give up queueing a task after a timeout, so a blocked broker doesn't hang submissions. | 36c66f4 | S-5 | - |
| ✅ S-7 | F-4 | Fixed status and response text for a task that can't be queued; the error only in the log (§4.4); test expectation updated. | security | medium | fix(backend): keep broker details out of the status of a submission that could not be queued. | f4883a7 | S-3 | - |
| ✅ S-8 | F-8 | A failing `FAILURE` status insert is logged, and the request still answers 503 with the ID (§4.4); test with the status insert rejected. | robustness | low | fix(backend): answer 503 with the submission ID even when its failure status can't be stored. | e993ac6 | S-7 | - |
| ✅ S-9 | F-5 | The submission controller tests mock `sendTask` (`mockResolvedValue`) instead of publishing to the broker. | test-coverage | medium | test(backend): mock queueing in the submission controller tests, so they don't publish to the broker. | 10a9500 | S-3 | - |
| ✅ S-10 | F-7 | Comment at the `catch` in `postSubmission`: a lost confirm marks a queued task's submission failed (§2.1). | correctness | low | docs(backend): note that a lost confirm can mark a queued task's submission as failed. | 075e399 | S-3 | - |
| ✅ S-11 | F-10 | `sendTask` and `isReady()` open their named connections through a private `connect(name, timeout?)` (§4.3). | design | low | refactor(backend): open named broker connections in one place. | b8c86ee | S-6 | - |
| ✅ S-12 | F-11 | `waitForNoBrokerConnections(name)` in the integration `setup.mts` polls the management API, checks `response.ok`, and replaces the copies in `celery-client-service.spec.ts` and `health.controller.spec.ts`. | style | low | test(backend): fail clearly when the broker's management API can't be read. | 28ae178 | S-5 | - |
| ✅ S-13 | F-12 | An insert without an ID throws a `ControllerError` in the transaction, in `postSubmission` and the `skip_enqueue` handler (§4.4); test for both endpoints with the transaction mocked (the `/submissions` case fails on the old code). | bug | low | fix(backend): stop a submission request whose insert returned no ID. | 99d28f5 | S-3 | - |
| ✅ S-14 | F-13 | Log the queued payload with `JSON.stringify`. | style | low | fix(backend): log the payload of a queued task. | 7d79942 | S-3 | - |
| ✅ S-15 | F-14 | `celery-node` to `devDependencies` in `package.json`; `package-lock.json` only marks it and its dependencies `dev` (§4.3). | build | low | build(deps): move celery-node to devDependencies. | 663d53c | S-2 | - |
| ✅ S-16 | F-15 | `TaskNotConfirmedError` when the broker may have taken the task (a timeout or a closed channel after publishing, not a nack); the controller's status text for it (§4.3, §4.4); unit tests for the timeout, the closed channel, a timeout before publishing and a nack; controller test for the text. | correctness | medium | fix(backend): mark a submission whose task the broker didn't confirm in time as uncertain, not as not queued. | 302215b | S-10 | - |
| ✅ S-17 | F-16 | One deadline for connecting, queueing and closing; a failed queueing drops the connection at once, a queued task closes with the time left, at least a tenth of the timeout (§4.3); unit tests. | robustness | low | fix(backend): bound queueing a task by one overall deadline. | 07b5841 | S-16 | - |
| ✅ S-18 | F-18 | `isReady()` connects with `taskTimeoutMs`; `connect`'s timeout is required (§4.3); unit test. | robustness | low | fix(backend): give the broker health check a connect timeout. | c952efa | S-11 | - |
| ✅ S-19 | F-17 | Info log: task, tests and queue; the full payload at debug (§4.4). | security | low | fix(backend): keep submission data URLs out of the info log when queueing a task. | daf7a1d | S-14 | - |
| ✅ S-20 | F-19 | The "new submission" dialog catches a 503 with an ID, shows the error through the global error handler, and opens the kept submission (§4.4); three component tests. | design | low | fix(frontend): show the submission that was kept when its evaluation could not be queued. | dd29d94 | S-3 | - |
| ✅ S-21 | F-20 | `fab-clientlib/openapi.json` from the swagger, and the generated `default_api.py` and `docs/DefaultApi.md` (the 503 answer only; the generator's `test/` stubs are not added, as in #761). | docs | low | build(clientlib): regenerate the client for the 503 answer of posting a submission. | 29f333f | S-3 | - |
| ✅ S-22 | F-21 | Move the no-ID tests above the seed data comment. | style | low | test(backend): keep the seed data comment on the test it describes. | 2b461c8 | S-13 | - |
| ✅ S-23 | F-22 | The no-ID tests check that the handler neither reads the tests nor answers again, instead of waiting 500 ms; both endpoints now fail on the old code. | test-coverage | low | test(backend): wait for the submission handler instead of a fixed time. | a9840a8 | S-22 | - |

## 12. Change inventory

*Every file the change adds, modifies, renames or removes, and what stays unchanged on purpose.*

### 12.1 New files

*The files the change adds, and what each adds.*

| File | Adds |
|---|---|
| `docs/plans/close-celery-task-connections.md` | This plan. |
| `ts/backend/src/app/features/services/celery-client-service.spec.ts` | Unit tests of `sendTask` with amqplib mocked: the message, the timeouts, the close after a failing publish (S-6). Unconfirmed task, nack, timeout before publishing (S-16); one deadline, dropped connections (S-17); `isReady`'s timeout (S-18). |

### 12.2 Modified files

*The files the change modifies, and what changes in each.*

| File | Changes |
|---|---|
| `ts/backend/src/app/features/services/celery-client-service.mts` | `sendTask` publishes with amqplib on a named confirm channel and closes the connection in `finally`; returns `Promise<void>`; no `celery-node` import. `error` listeners (S-5); `taskTimeoutMs`, `publishTask`, `withTimeout` (S-6); private `connect` (S-11). `TaskNotConfirmedError` (S-16); one deadline, drop on failure (S-17); `isReady` with a timeout (S-18). |
| `ts/backend/src/app/features/controller/submission.controller.mts` | `postSubmission` awaits `sendTask`; on failure a `FAILURE` status and 503, documented in its swagger JSDoc; fixed text (S-7); status insert failure logged (S-8); lost-confirm comment (S-10); `ControllerError` for an insert without ID, also in the `skip_enqueue` handler (S-13); payload logged as JSON (S-14). Text for an unconfirmed task (S-16); payload at debug only (S-19). |
| `ts/backend/test/integration/celery-client-service.spec.ts` | The online test checks the payload a celery-node worker receives; new tests: no `fab-backend-send-task` connection remains, also after the broker refuses the task (S-5). |
| `ts/backend/test/integration/submission.controller.spec.ts` | `sendTask` rejecting: 503 and a `FAILURE` status; the status insert failing too (S-8); `sendTask` mocked (S-9); an insert without ID (S-13). Text for an unconfirmed task (S-16); no-ID tests moved (S-22) and without a fixed wait (S-23). |
| `ts/backend/test/integration/setup.mts` | `waitForNoBrokerConnections(name)` (S-12). |
| `ts/backend/test/integration/health.controller.spec.ts` | Uses `waitForNoBrokerConnections` (S-12). |
| `package.json`, `package-lock.json` | `celery-node` in `devDependencies` (S-15). |
| `ts/frontend/src/app/components/new-submission-modal/new-submission-modal.component.ts`, `.spec.ts` | `submit()` opens the kept submission after a 503 with an ID; tests (S-20). |
| `fab-clientlib/openapi.json`, `fab-clientlib/fab_clientlib/api/default_api.py`, `fab-clientlib/docs/DefaultApi.md` | The 503 answer of `POST /submissions` (S-21). |

Unchanged on purpose: `HealthController`, the task message format, the workers, `docker-compose.yml`,
`deployment/backend/Dockerfile`.
