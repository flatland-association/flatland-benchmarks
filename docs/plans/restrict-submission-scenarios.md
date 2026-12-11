# Let admins restrict a submission to some scenarios of each test (#746)

> **Status:** plan of 2026-12-09, draft. Based on `main` `3073de38` (release 0.20.0) and `ai4realnet-orchestrators`
> `main` `772cb98`. Issue
> [#746](https://github.com/flatland-association/flatland-benchmarks/issues/746) ("Allow admins to restrict a submission
> to a subset of each test's scenarios (e.g. for integration tests)", chenkins). Branch
> `feat/746-restrict-submission-scenarios` (in both repos), PRs
> [#748](https://github.com/flatland-association/flatland-benchmarks/pull/748) (Phase 1) and
> [ai4realnet-orchestrators#69](https://github.com/flatland-association/ai4realnet-orchestrators/pull/69) (Phase 2). Open questions: none (§9.1).
>
> **Why:** an end-to-end test of a deployment (FAB → broker → orchestrator → results back to FAB) needs one real,
> cheap evaluation. Today a submission always runs every scenario of its tests (railway: 25 to 150 scenarios), far too
> long for a nightly run. Copying tests into one-scenario CI variants works, but needs one copy per benchmark in two
> repositories.

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

> Admins may restrict a submission to a subset of the scenarios of the tests it runs, the same pattern one level below
> `test_ids`.
>
> `POST /submissions` (and the offline variant) gets an optional field, a map from test ID to scenario IDs […]
> Validation: every key is in `test_ids`, every scenario ID is in that test's `scenario_ids`; a test without a key runs
> all its scenarios […] Admin only: a non-admin request with `scenario_ids` is rejected (403) […] `GET
> /submissions/{ids}` returns the field […] A nullable `scenario_ids` column (JSONB) on `submissions` […] FAB passes the
> map in the task payload next to `tests` […] The orchestrator (ai4realnet-orchestrators, all domains: railway, ATM,
> power grid) runs only those scenarios […] a restricted submission can't be published […] the UI marks it as partial
> ("1 of 150 scenarios") […] fab-clientlib regenerated.

Requirements:

- **REQ-1** `POST /submissions` and `POST /submissions/skip_enqueue` accept an optional `scenario_ids` map from test ID
  to a non-empty list of scenario IDs. Every key is in `test_ids`; every scenario ID belongs to that test. Otherwise
  400. A test without a key runs all its scenarios; without the field nothing changes.
- **REQ-2** Only `Admin` may send `scenario_ids`; others get 403.
- **REQ-3** The map is stored with the submission and returned by every `GET /submissions…` endpoint.
- **REQ-4** The Celery task payload carries the map next to `tests`.
- **REQ-5** A restricted submission can't be published (`PATCH` with `published: true` → 400), so it never appears on
  a leaderboard.
- **REQ-6** ~~The UI marks a restricted submission as partial ("1 of 150 scenarios") on its page.~~ Dropped
  2026-12-09 by Q-5: backend only, no UI change.
- **REQ-7** `fab-clientlib` is regenerated with the new field.
- **REQ-8** The ai4realnet orchestrators (railway, ATM, power grid) run only the requested scenarios and fail the task
  for a scenario ID their definition doesn't know (`TaskExecutionError`).
- **REQ-9** An orchestrator that ignores the restriction doesn't go unnoticed (Q-1).

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

| ID | Priority | Quality goal | Scenario |
|---|---|---|---|
| NFR-1 | 1 | Backwards compatible | Existing clients and orchestrators that never send or read `scenario_ids` behave exactly as before. |
| NFR-2 | 2 | No misleading scores | A one-scenario run of a 150-scenario test never shows up on a leaderboard or as a published result. |
| NFR-3 | 3 | Cheap integration run | A nightly end-to-end test of the railway queue runs one scenario of KPI-PF-026, not 150. |

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| Reporter, operator of the deployments | chenkins | A cheap, real evaluation for nightly end-to-end checks and quick checks of new images or orchestrator releases. |
| FAB backend/frontend maintainers | FAB maintainers | An additive API change following the existing `test_ids` pattern, with tests. |
| Orchestrator maintainers (railway, ATM, power grid) | ai4realnet domain owners | One small, shared change in `Orchestrator`, no per-domain work. |
| Participants (submitters) | - | Nothing changes for them; leaderboards stay comparable. |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| Mark restricted submissions as partial runs in the UI ("1 of 150 scenarios") and hide "Publish submission" for them. | Backend only (Q-5). | REQ-6, §2.1 | - | untracked |
| A "restrict scenarios" control in the frontend's submission form. | Admins use the API (CI, scripts); no UI need named. | Q-5 | - | untracked |
| The nightly end-to-end test of a deployment that uses the feature. | Needs this PR and the orchestrator PR released and deployed; in progress, the reason for these PRs. | §1.1 motivation | - | untracked |
| Restriction support in the `flatland3_benchmarks` orchestrator (`orchestrator_common.py`). | Not named by the issue; its tests run 1 to few scenarios. Ignoring the map fails visibly by Q-1. | §3 | - | untracked |
| Test scores over the requested scenarios only (fields with `MEAN`/`SUM`/`MEDIAN` show no score for a partial run). | Restricted runs are never ranked; see Q-2. | §2.1 | - | untracked |
| Implement KPI-AF-029 (`run_scenario` raises `NotImplementedError`). | Another repo, another issue. | Issue motivation | - | untracked |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | API conventions `dev.001`–`dev.005` | Convention | `docs/DEVELOPMENT.md`; resources returned as arrays, typed via `ts/common/api-endpoints.ts`. |
| C-2 | Schema changes by Flyway migration, ER diagram updated in the same change | Convention | `CLAUDE.md`, "Database migrations"; next free schema version is `V21`. |
| C-3 | `fab-clientlib` is generated (OpenAPI Generator 7.15.0) from the backend's swagger | Technical | `CLAUDE.md`, "fab-clientlib". |
| C-4 | The orchestrator code lives in another repo (`flatland-association/ai4realnet-orchestrators`), released and deployed on its own | Organisational | Its change is a separate PR (Phase 2); FAB can't assume all deployed orchestrators have it. |
| C-5 | Celery tasks take `(submission_data_url, tests=None, **kwargs)` | Technical | Railway, ATM, power grid and `flatland3_benchmarks` tasks all accept unknown keyword arguments, so a new payload key is ignored, not an error. |
| C-6 | Conventional commits, trunk-based | Convention | `CLAUDE.md`. |

### 2.1 Limitations

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

- A partial run's test score is `null` for fields aggregated with `MEAN`, `SUM` or `MEDIAN`, because the aggregator
  walks all of the test's scenarios and the unrequested ones have no result; `NANMEAN`/`NANSUM`/`NANMEDIAN` fields
  aggregate over the requested scenarios (Q-2, follow-up in §1.4).
- An orchestrator without restriction support runs every scenario before its first upload is rejected: the mismatch is
  visible (task `FAILURE`), but only after the full run's time (Q-1).
- The `flatland3_benchmarks` orchestrator ignores the restriction (follow-up in §1.4).
- The UI doesn't mark partial runs, and still offers "Publish submission" on an own, scored restricted submission;
  publishing then fails with the backend's 400 (Q-5, follow-up in §1.4).

### 2.2 Assumptions

Not checked in code; they hold by construction of the submission flow and the deployment.

- Only admins (CI accounts, operators) create restricted submissions; participants never see the field in a form.
- Test definitions (`tests.scenario_ids`) don't change between submitting and uploading results.
- Each test's orchestrator uploads results per test, after the test's scenarios ran (`Orchestrator.run`), so a rejected
  upload fails the task.

## 3. Context and scope (checked 2026-12-09 on `main` `3073de38`)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

- **Submission API** (`ts/backend/src/app/features/controller/submission.controller.mts`):
  - `postSubmission` (`POST /submissions`, role `User`) checks completeness and validity (`checkCompleteness`,
    `checkValidity`: benchmark exists, tests exist and belong to it), then the daily limit and the deadline, both
    waived for `Admin` (`isAdmin = authService.authorization(req, auth, ['Admin'])`). It inserts the row, a `SUBMITTED`
    status, and sends `{ submission_data_url, tests }` to Celery (queue: the test's `queue` override, else the
    benchmark ID).
  - `postSubmissionSkipEnqueue` (`POST /submissions/skip_enqueue`) is the same without Celery: the issue's "offline
    variant".
  - `GET /submissions`, `/own`, `/all`, `/{ids}` select `*` from `submissions`, so a new column is returned as is.
  - `patchSubmissionByUuid`: `PATCHABLE_FIELDS` allows `published` for `User` (own submissions) and `Admin`.
- **Types**: `SubmissionRow` in `ts/common/interfaces.ts` is the request and response type of all submission endpoints
  (`api-endpoints.ts`); `TestDefinitionRow.scenario_ids: string[]` holds a test's scenarios.
- **Schema**: `submissions` (`V3`, renamed in `V6`, extended in `V14`, `V15`, `V18`, `V20`), last migration
  `V20__use_utc_timestamps.sql`.
- **Results upload** (`results.controller.mts`, `checkValidity`): each result's test must be in the submission's
  `test_ids`, its scenario in the test's `scenario_ids`, its key a field of the scenario; otherwise 400.
- **Scoring** (`aggregator-service.mts`, `calculateSubmissionTestScore`): walks `test.scenario_ids`; a scenario without
  results scores `null`, which `MEAN`/`SUM`/`MEDIAN` propagate and the `NAN*` functions skip. Leaderboards include
  published submissions only.
- **Frontend**: `views/submission/submission.view.ts` shows a submission and its scores; it offers "publish" when the
  submission is scored, unpublished and own (`canPublishSubmission`).
- **Orchestrators** (`ai4realnet-orchestrators`): each domain's Celery task (`railway`, `atm`, `power_grid`) calls the
  shared `Orchestrator.run(submission_id, submission_data_url, tests)`, which runs each test's `TestRunner.run()` over
  its `scenario_ids` (fixed per runner, module-level instances reused across tasks) and uploads results per test.
  None of them reads a `scenario_ids` payload key today: all three tasks swallow unknown keys through `**kwargs`
  (checked on the repo's `main` `772cb98`, 2026-12-09). No runner overrides `TestRunner.run`. Scenarios per test:
  ATM 1 in all 49 runners, power grid 1 in all 56, railway 1 to 150 (KPI-DF-016 25, KPI-NF-045 50, KPI-AF-051 70,
  KPI-PF-026 150, the KPI-0xx robustness tests 1). So a restriction only shortens railway runs; for ATM and power
  grid it can only repeat the one scenario.
- **Docs**: `docs/ARCHITECTURE.md` ER diagram (`submissions` entity), `docs/USER_GUIDE.md`.

### 3.1 Data model: current

Source: `ts/common/interfaces.ts`, `V3__new_benchmark_schema.sql` and later migrations, `submission.controller.mts`
(payload).

```mermaid
classDiagram
    class SubmissionRow {
        «unchanged»
        id · benchmark_id · name · …
        test_ids: string[]
        published: boolean
    }
    class TestDefinitionRow {
        «unchanged»
        id · name · loop · queue · …
        scenario_ids: string[]
    }
    class CeleryPayload {
        «unchanged»
        submission_data_url: string
        tests: string[]
    }
    SubmissionRow ..> TestDefinitionRow : test_ids
    CeleryPayload ..> SubmissionRow : sent for
    style SubmissionRow fill:#f1f3f5,stroke:#868e96,color:#000
    style TestDefinitionRow fill:#f1f3f5,stroke:#868e96,color:#000
    style CeleryPayload fill:#f1f3f5,stroke:#868e96,color:#000
```

Notation: [UML class diagram in Mermaid](https://mermaid.js.org/syntax/classDiagram.html); grey «unchanged».
`CeleryPayload` is the task's keyword arguments, not a class in the code.

Scope: the change adds one optional field through API, storage, payload, results check and publish rule,
and the orchestrators' filter (Phase 2, other repo). It doesn't change scoring, leaderboards, the frontend (Q-5)
or the `flatland3_benchmarks` orchestrator (§1.4).

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| NFR-1 | Old clients and orchestrators unaffected | Optional field, nullable column, extra payload key that tasks ignore through `**kwargs`. | §4.3, §4.4 |
| NFR-2 | No partial score on a leaderboard | Restricted submissions can't be published; leaderboards show published only. | §4.5 |
| NFR-3 | One-scenario nightly run | Orchestrator filters each test's scenarios by the map. | §4.7 |
| REQ-9 | An ignoring orchestrator is noticed | FAB rejects results for unrequested scenarios (Q-1). | §4.5 |

Two phases, two PRs: Phase 1 in this repo (API, storage, payload, rules, client; no UI, Q-5), Phase 2 in
`ai4realnet-orchestrators` (filter). They can merge in either order: Phase 1 alone sends a key nobody reads, and
Phase 2 alone never receives one (Q-3).

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 One level below `test_ids`, same pattern.** The restriction is optional data on the submission, validated like
  `test_ids`, stored with it, sent with it. No new resource or endpoint.
- **DP-2 FAB decides what may run, the orchestrator decides how.** FAB validates the map against the definitions and
  passes it on; the orchestrator only filters, and rejects IDs its own definition doesn't know.
- **DP-3 Partial runs stay private.** A restricted submission is never published, so scores over a subset never meet
  full runs on a leaderboard. (Q-2)
- **DP-4 FAB checks results against what it asked for.** The results upload already checks test and scenario against
  the submission; the restriction narrows that check, which also catches orchestrators that ignore it. (Q-1)
- **DP-5 Admin-only through the existing role check.** The same `isAdmin` check that waives the daily limit and the
  deadline.

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| Choose what a submission runs | `submissions.test_ids`, one level down | CI-only copies of tests in the definitions and the orchestrator |
| Admin check | `authService.authorization(req, auth, ['Admin'])` in `postSubmission` | a new role or scope |
| Validation errors | `ControllerError` with 400/403, as `checkValidity` | a new error format |
| Hand the restriction to the orchestrator | the Celery task's keyword arguments (`**kwargs` already accepted) | a new task name or queue |
| Detect an orchestrator that ignores it | `results.controller.mts`' `checkValidity` reference chain | a reported list of run scenarios, a per-queue capability flag |
| Keep partial scores off leaderboards | "published only" leaderboards + publish rule | a new "partial" status or a leaderboard filter |
| Filter scenarios in the orchestrator | `TestRunner.run()` over a scenario list | per-domain changes |

Not new on purpose: no new endpoint, Celery task, queue, role, config key or environment variable; no change to
scoring, leaderboards or the results format.

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

Screenshots: none, the change is backend only (Q-5).

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | Field accepted and validated | `submission.controller.spec.ts`: valid map 200; key not in `test_ids` 400; scenario not in test 400; empty list 400; duplicate scenario, `{}`, `[]` 400 (F-1); `false`/`""` from a user 400 (F-1); no field as before; same for `skip_enqueue`. | 💡 | - |
| REQ-2 | Admin only | `submission.controller.spec.ts`: `testUserJwt` with map 403, `testAdminJwt` 200. | 💡 | - |
| REQ-3 | Stored and returned | `submission.controller.spec.ts`: `GET /submissions/{id}` returns the map; `null` without it. | 💡 | - |
| REQ-4 | Payload | `submission.controller.spec.ts`: `sendTask` spy receives `scenario_ids` (only when set). | 💡 | - |
| REQ-5 | No publishing | `submission.controller.spec.ts`: `PATCH published: true` on a restricted submission 400, also for admin. | 💡 | - |
| REQ-6 | ~~Partial mark~~ dropped (Q-5) | - | - | - |
| REQ-7 | Client | `fab-clientlib` regenerated; `SubmissionsPostRequest.scenario_ids` exists; `test-clientlib` green. | 💡 | - |
| REQ-8 | Orchestrator filter | `ai4realnet-orchestrators`: `test_orchestrator.py`: restriction runs exactly those scenarios; unknown ID raises `TaskExecutionError`; no restriction runs all. | 💡 | - |
| REQ-9 | Ignoring orchestrator noticed | `results.controller.spec.ts`: result for an unrequested scenario 400. | 💡 | - |
| NFR-1 | Compatible | Existing backend, clientlib and orchestrator tests stay green. | 💡 | - |
| NFR-2 | No partial score ranked | REQ-5's test. | 💡 | - |
| NFR-3 | Cheap run | Manual: a restricted railway submission on a dev stack (`tsdevwithorchestrators`) runs one scenario. | 💡 | - |

### 4.3 API and storage (REQ-1–REQ-3; Q-4)

*One part of the change: what changes and why, with the requirements and decisions it implements.*

- `SubmissionRow.scenario_ids?: Record<string, string[]> | null` in `ts/common/interfaces.ts`; the endpoints' types
  follow.
- Migration `V21__add_submission_scenario_ids.sql`: `ALTER TABLE submissions ADD COLUMN scenario_ids JSONB NULL;`.
- `postSubmission` and `postSubmissionSkipEnqueue`:
  - a non-admin request with `scenario_ids` (any value but `null`/absent) → 403, before inserting (next to the
    daily-limit and deadline checks);
  - `checkValidity` gets a fourth check: `scenario_ids` is a non-empty object (not an array, not a falsy value), every
    key in `test_ids`, every list non-empty and without duplicates, every ID in that test's
    `scenario_ids` (one query over `tests` where `id = ANY(keys)`) → 400 `ControllerError` naming the mismatches;
  - the insert writes `${req.body.scenario_ids ?? null}` (JSONB).
- `scenario_ids` is not in `PATCHABLE_FIELDS`, so it can't be changed later.
- Swagger JSDoc of the POST bodies and GET responses gets the field (`type: object`, `additionalProperties: array of
  uuid`, `nullable: true`).

### 4.4 Celery payload (REQ-4)

*One part of the change: what changes and why, with the requirements and decisions it implements.*

`postSubmission` adds `scenario_ids` to the payload only when set, so unrestricted payloads stay byte-for-byte as
today:

```diff
 {
   "submission_data_url": "ghcr.io/flatland-association/flatland-baselines-deadlock-avoidance-heuristic:v4.3.0-py3.12",
   "tests": ["98ceb866-5479-47e6-a735-81292de8ca65"],
+  "scenario_ids": {"98ceb866-5479-47e6-a735-81292de8ca65": ["5a60713d-01f2-4d32-9867-21904629e254"]}  // added, only when restricted
 }
```

### 4.5 Publish rule and results check (REQ-5, REQ-9; Q-1)

*One part of the change: what changes and why, with the requirements and decisions it implements.*

- `patchSubmissionByUuid`: `published: true` for a submission with `scenario_ids` → 400 `ControllerError` ("Restricted
  submission cannot be published"), for every role.
- `results.controller.mts` `checkValidity`: the sources query also loads `submissions.scenario_ids`; when the
  submission restricts the result's test, the scenario must be in that list, else 400 "Referenced scenario is not
  requested". An orchestrator without Phase 2 uploads results for all scenarios, gets 400, and the task ends in
  `FAILURE`.

### 4.6 Partial mark in the submission page (REQ-6; Q-5)

*One part of the change: what changes and why, with the requirements and decisions it implements.*

Dropped 2026-12-09: the change is backend only (Q-5); follow-up in §1.4.

### 4.7 Orchestrator filter, Phase 2 in `ai4realnet-orchestrators` (REQ-8; Q-3)

*One part of the change: what changes and why, with the requirements and decisions it implements.*

- Each domain task (`railway`, `atm`, `power_grid`) passes `scenario_ids=kwargs.get("scenario_ids")` to
  `Orchestrator.run`.
- `Orchestrator.run(..., scenario_ids: Dict[str, List[str]] = None)`: for each test, `requested =
  scenario_ids.get(test_id)` if given; unknown IDs (not in `test_runner.scenario_ids`) → `TaskExecutionError`, before
  the runner's `init`; then `test_runner.run(scenario_ids=requested)`, or plain `test_runner.run()` for an unrestricted
  test, so runners that override `run()` without the parameter keep working (none today). An empty list counts as no
  restriction there; FAB never sends one (REQ-1).
- `TestRunner.run(self, scenario_ids: List[str] = None)` iterates `scenario_ids or self.scenario_ids`. The runner's own
  list is not changed, because runner instances are module-level and reused by later tasks.
- No domain overrides `TestRunner.run` (checked on `772cb98`), so the change is in the two shared files and the three
  task functions.

## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 Submission flow

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

```mermaid
flowchart LR
    admin["Admin client or CI"] -->|"POST /submissions with scenario_ids"| sc["SubmissionController 🟨"]
    sc -->|"insert row"| db[("submissions table 🟨")]
    sc -->|"task payload with scenario_ids"| cel["CeleryService ⬜"]
    cel --> orch["Orchestrator (ai4realnet) 🟨"]
    orch -->|"results of requested scenarios"| rc["ResultsController 🟨"]
    rc --> db
    style sc fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style db fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style orch fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style rc fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style cel fill:#f1f3f5,stroke:#868e96,color:#000
    style admin fill:#f1f3f5,stroke:#868e96,color:#000
```

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); 🟨 modified (yellow, dashed),
⬜ unchanged (grey).

**Motivation:** the restriction travels the same path as `test_ids` (DP-1); each component keeps its job: FAB
validates and guards publishing (DP-3, DP-4), the orchestrator filters (DP-2).

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| `SubmissionController` | Accepts submissions, hands them to the evaluation queue, lists and updates them. Not for scoring. | 🟨 modified: admins can run a submission on some scenarios of a test; such a submission can't be published. |
| `ResultsController` | Accepts and serves a submission's raw results. Not for deciding what runs. | 🟨 modified: rejects results for scenarios the submission didn't ask for. |
| `submissions` table / `SubmissionRow` | The submission's record: what was submitted, for which tests. | 🟨 modified: also records which scenarios were requested. |
| `fab-clientlib` | Generated Python client of the FAB API. | 🟨 modified: clients can send and read the restriction. |
| `Orchestrator` / `TestRunner` (`ai4realnet-orchestrators`) | Runs a submission's tests and uploads their results. Not for validating against FAB's definitions. | 🟨 modified: runs only the requested scenarios. |
| `CeleryService` | Sends the task. | ⬜ unchanged |

**Important interfaces:** `POST /submissions` and `/submissions/skip_enqueue` request body, all `GET /submissions…`
responses (new optional field); the Celery task's keyword arguments (new optional key); `POST
/results/submissions/{id}/tests/{ids}` (new 400 case).

### 5.2 Data model: planned

*The planned data model of the submission flow.*

```mermaid
classDiagram
    namespace Common {
        class SubmissionRow {
            «modified»
            id · benchmark_id · name · …
            test_ids: string[]
            +scenario_ids: Record~string, string[]~ | null
            published: boolean
        }
        class TestDefinitionRow {
            «unchanged»
            id · name · loop · queue · …
            scenario_ids: string[]
        }
    }
    namespace Celery {
        class CeleryPayload {
            «modified»
            submission_data_url: string
            tests: string[]
            +scenario_ids: Record~string, string[]~
        }
    }
    SubmissionRow ..> TestDefinitionRow : test_ids
    SubmissionRow ..> TestDefinitionRow : scenario_ids subset of its scenario_ids
    CeleryPayload ..> SubmissionRow : sent for
    style SubmissionRow fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style CeleryPayload fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style TestDefinitionRow fill:#f1f3f5,stroke:#868e96,color:#000
```

Notation: [UML class diagram in Mermaid](https://mermaid.js.org/syntax/classDiagram.html); yellow dashed «modified»
(new fields with `+`), grey «unchanged». `scenario_ids` in the payload is present only when the submission sets it.

Example 1, `GET /submissions/{id}` body (values illustrative):

```diff
 [{
   "id": "e0f6f0d0-1c1e-4c34-9b70-2a0f1d1b5d11",
   "benchmark_id": "3b1bdca6-ed90-4938-bd63-fd657aa7dcd7",
   "test_ids": ["98ceb866-5479-47e6-a735-81292de8ca65"],
+  "scenario_ids": {"98ceb866-5479-47e6-a735-81292de8ca65": ["5a60713d-01f2-4d32-9867-21904629e254"]},  // added, null when not restricted
   "name": "[ci] PF-026 first scenario",
   "published": false
 }]
```

Example 2, the task payload: §4.4. The test ID joins the map's keys to `test_ids` and to `tests`. Nothing is removed.

**What changes, and why:**

| | Change | Why |
|---|---|---|
| 🟨 | A submission can name, per test, the scenarios to run. | A cheap, real evaluation for integration tests. |
| 🟨 | The evaluation task gets that list. | So the orchestrator runs only those scenarios. |
| 🟨 | Such a submission can't be published. | Its scores cover fewer scenarios than a full run's. |

**Kept small on purpose:**

- No new table: a JSONB column, as the map is only read with its submission.
- No "partial" status or leaderboard filter: the publish rule keeps partial runs off leaderboards.
- No reported list of run scenarios: the results check covers it (Q-1).

## 6. Runtime view

*How the components work together at runtime: the flows and modes the change adds or changes, when it changes behaviour.*

### 6.1 Restricted submission (REQ-1–REQ-5, REQ-8, REQ-9; Q-1)

*One flow or mode, as a sequence or state diagram.*

```mermaid
sequenceDiagram
    participant A as Admin client
    participant S as SubmissionController
    participant Q as Celery queue
    participant O as Orchestrator (ai4realnet)
    participant R as ResultsController
    A->>S: POST /submissions with test_ids and scenario_ids
    S->>S: admin check, then validate map against tests
    S->>Q: task with tests and scenario_ids
    S-->>A: 200 with submission id
    Q->>O: run task
    alt orchestrator supports the restriction
        O->>O: run requested scenarios only
        O->>R: results of requested scenarios
        R-->>O: 200
    else older orchestrator ignores it
        O->>O: run all scenarios
        O->>R: results of all scenarios
        R-->>O: 400 scenario not requested
        O->>S: status FAILURE
    end
    A->>S: PATCH published true
    S-->>A: 400 restricted submission cannot be published
```

Notation: [sequence diagram in Mermaid](https://mermaid.js.org/syntax/sequenceDiagram.html).

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `main` `3073de38`. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | A JSONB column on `submissions` (all other columns are scalars or arrays). | §4.3, Q-4 |
| PAT-2 | An optional Celery payload key besides `submission_data_url` and `tests`, sent only when set. | §4.4 |
| PAT-3 | A submission property that forbids publishing. | §4.5 |
| PAT-4 | A field only `Admin` may set on `POST` (before, `Admin` only waived limits). | §4.3 |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

None for callers: the field is optional, the column nullable, the payload key sent only when set, and every request
without it behaves as before. Visible only to:

- strict clients that reject unknown response fields: `GET /submissions…` responses carry `scenario_ids` (`null` for
  all existing rows). `fab-clientlib` is regenerated in the same PR; the frontend reads `SubmissionRow`.
- orchestrators without Phase 2, only for restricted submissions: their result uploads are rejected (400) and the task
  fails, by design (Q-1).

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

✅ ~~**(Q-1) How does an orchestrator that ignores the restriction become visible?**~~ **Decided 2026-12-09:** a), FAB rejects results for unrequested scenarios.
- a) FAB rejects results for unrequested scenarios (§4.5). Reuses the existing results check, no orchestrator change
  needed; the old orchestrator's task fails, but only after running all scenarios of its first test.
- b) The orchestrator reports the scenarios it ran (task result or status message) and FAB marks a mismatch. FAB
  doesn't read task results today (`sendTask` only logs them), so this needs a new channel, and old orchestrators
  report nothing.
- c) FAB offers the field only for queues whose orchestrator declares support (a new per-test or config flag). Needs
  setup per deployment; can drift from what is really deployed.

*Proposal:* a). It is the smallest and needs nothing from old orchestrators; the wasted run happens only while an
outdated orchestrator is deployed, and then fails loudly.

✅ ~~**(Q-2) What test score does a partial run show?**~~ **Decided 2026-12-09:** a), as today.
- a) As today: the aggregator walks all of the test's scenarios; `NAN*` fields aggregate over the requested ones,
  `MEAN`/`SUM`/`MEDIAN` fields show no score. No scoring change.
- b) The aggregator walks only the requested scenarios when the submission restricts the test. Meaningful scores for
  all fields, but the scoring sources then need the submission at test level, and a "score" over 1 of 150 scenarios
  is easier to mistake for a real one.

*Proposal:* a). Partial runs are for checking that the path works, not for comparing scores, and they are never
published (DP-3). b) stays a follow-up (§1.4).

✅ ~~**(Q-3) Where does the orchestrator change go?**~~ **Decided 2026-12-09:** a), a Phase 2 PR in `ai4realnet-orchestrators`, started in parallel with Phase 1.
- a) A separate PR in `ai4realnet-orchestrators` (Phase 2), designed here (§4.7), merged in either order.
- b) Leave it out; open an issue in that repo.

*Proposal:* a). The feature is useless for the nightly test without it, and the design is small; one plan keeps both
sides consistent. Who decides: the ai4realnet domain owners for the orchestrator repo.

✅ ~~**(Q-4) Field name: `scenario_ids` (a map) on the submission?**~~ **Decided 2026-12-09:** a), `scenario_ids`.
- a) `scenario_ids`, as in the issue. Reads well next to `test_ids`, but `TestDefinitionRow.scenario_ids` is a flat
  list, so the same name has two shapes in `ts/common`.
- b) `test_scenario_ids`. Says it is keyed by test; one more name to learn, and it differs from the issue and from
  the payload the orchestrators will read.

*Proposal:* a). The type (`Record<string, string[]>`) and the swagger make the shape clear; the issue's name is
already what the orchestrator side expects.

✅ ~~**(Q-5) Does the change touch the UI (partial-run mark, hidden publish button, REQ-6)?**~~ **Decided 2026-12-09:**
no, backend only.

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-09 | ✅ Q-1: FAB rejects results for scenarios a restricted submission didn't request (§4.5). | Reuses the results check; needs nothing from old orchestrators. Not a reported list of run scenarios (new channel, FAB reads no task results), not a per-queue support flag (setup that drifts). | An outdated orchestrator fails loudly, after running the first test in full (§2.1). As no orchestrator supports the restriction before Phase 2 is deployed, restricted railway submissions fail until then. |
| 2026-12-09 | ✅ Q-3: the orchestrator change is a separate PR in `ai4realnet-orchestrators` (Phase 2, §4.7), started in parallel with Phase 1, same branch name. | Only railway gains from it (ATM and power grid have one scenario per test), but the change is shared and small; one plan keeps both sides consistent. Not just an issue. | The PRs merge in either order; the nightly test needs both deployed. |
| 2026-12-09 | ✅ Q-2: a partial run's test score is computed as today; no aggregator change (§2.1). | Partial runs check the path, not scores, and are never published (DP-3). Not aggregating over the requested scenarios only (more aggregator code, a 1-of-150 score is easy to mistake for a real one). | `MEAN`/`SUM`/`MEDIAN` fields show no score for partial runs (§2.1); follow-up in §1.4. |
| 2026-12-09 | ✅ Q-4: the field is called `scenario_ids`, a map from test ID to scenario IDs (§4.3). | The issue's name, next to `test_ids`, and the payload key the orchestrators will read. Not `test_scenario_ids`. | The same name has two shapes in `ts/common` (`TestDefinitionRow.scenario_ids` is a list); the type and swagger say which. S-1 and S-5 unblocked by it. |
| 2026-12-09 | ✅ Q-5: backend only, no UI change; REQ-6 and its step are dropped. | Decided by the user when the steps were implemented. | The UI shows a restricted submission like any other and may offer "Publish submission", which the backend rejects (§2.1); follow-up in §1.4. |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

PRs [#748](https://github.com/flatland-association/flatland-benchmarks/pull/748) (based on `main` 3073de38, checked at
c910d32c) and [ai4realnet-orchestrators#69](https://github.com/flatland-association/ai4realnet-orchestrators/pull/69)
(based on `main` 772cb98, checked at abde596), 2026-12-09: no review threads, conversation comments, review bodies or
added TODOs yet, so no findings. Re-checked 2026-12-11 on #748 at 79b5a90: F-1 from CleverManu's review thread
(approved review, empty body). The thread mentions "the other comment" on the two admin checks; no such comment is
posted, so its point (`!= null` in both admin checks) is folded into F-1.

| Fixed | ID | Source | Category | Severity | Finding | Commit message |
|---|---|---|---|---|---|---|
| ✅ e781b40 | F-1 | [CleverManu, `submission.controller.mts:1148`](https://github.com/flatland-association/flatland-benchmarks/pull/748#discussion_r4888673926) | correctness | medium | The `scenario_ids` checks test truthiness, not presence: `{}` or `[]` from an admin passes and stores an unrestricted run marked as restricted (can't be published, Celery gets `scenario_ids: {}`); `false`/`""` from any user skip both the 403 and the validation but are stored as non-NULL JSONB, so the user's own submission can't be published; duplicate scenario IDs pass. | `fix(backend): accept only a non-empty map of distinct scenario IDs as a submission's scenario restriction.` |

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

- **Test** (`tests`, `TestDefinitionRow`): a KPI or round's evaluation unit, with its scenarios
  (`TestDefinitionRow.scenario_ids`). Not a unit test.
- **Scenario** (`scenarios`, `ScenarioDefinitionRow`): one evaluation case of a test; results are per scenario.
- **Restriction** (`SubmissionRow.scenario_ids`): the map from test ID to the scenario IDs a submission runs. A test
  without a key runs all its scenarios. Not the test definition's `scenario_ids` list.
- **Restricted submission, partial run**: a submission with `scenario_ids` set. Never published.
- **Task payload** (Celery task keyword arguments): `submission_data_url`, `tests`, and now `scenario_ids`.
- **Orchestrator** (`Orchestrator`, `TestRunner` in `ai4realnet-orchestrators`): the Celery worker code that runs a
  submission's tests per domain and uploads results. Not FAB's backend.
- **Offline variant** (`POST /submissions/skip_enqueue`): inserts a submission without sending a task.

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

#### Phase 1: FAB (this repo) ✅

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-1 | - | Migration `V21`, `SubmissionRow.scenario_ids`, admin check, validation and storage in both POST handlers, payload key, swagger, integration tests, ER diagram in `ARCHITECTURE.md` (§4.3, §4.4). | feature | medium | `feat(backend): let admins restrict a submission to some scenarios of each test.` | c04e337 | - | - |
| ✅ S-2 | - | Publish rule and results check, with tests (§4.5). | feature | medium | `feat(backend): keep restricted submissions unpublished and reject results for unrequested scenarios.` | 551c67f | S-1 | - |
| ✅ S-4 | - | Regenerate `fab-clientlib` (also brings the missing `submissions_all_get`); document the field in `docs/USER_GUIDE.md` (admin section). | docs | low | `feat(clientlib): regenerate for the submission scenario restriction.` | d98230d | S-1 | - |
| ✅ S-6 | F-1 | Validate presence, not truthiness: `!= null` in both admin checks and the payload; `checkValidity` rejects anything but a non-empty object and lists with duplicates; tests for `{}`, `[]`, duplicates, and `false`/`""` from a user; `USER_GUIDE.md` (§4.3). | correctness | medium | `fix(backend): accept only a non-empty map of distinct scenario IDs as a submission's scenario restriction.` | e781b40 | S-1 | - |

#### Phase 2: `ai4realnet-orchestrators` (separate PR) ✅

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-5 | - | `Orchestrator.run(scenario_ids=…)`, `TestRunner.run(scenario_ids=…)`, the three tasks pass `kwargs["scenario_ids"]`; tests in `test_orchestrator.py` and `test_test_runner.py` (§4.7). | feature | medium | `feat: run only the scenarios a submission requests.` | abde596 (in `ai4realnet-orchestrators`) | - | - |

## 12. Change inventory

*Every file the change adds, modifies, renames or removes, and what stays unchanged on purpose.*

### 12.1 New files

*The files the change adds, and what each adds.*

| File | Adds |
|---|---|
| `docs/plans/restrict-submission-scenarios.md` | This plan. |
| `ts/backend/src/migration/schema/V21__add_submission_scenario_ids.sql` | `submissions.scenario_ids JSONB NULL`. |

### 12.2 Modified files

*The files the change modifies, and what changes in each.*

| File | Changes |
|---|---|
| `ts/common/interfaces.ts` | `SubmissionRow.scenario_ids?: Record<string, string[]> \| null`. |
| `ts/backend/src/app/features/controller/submission.controller.mts` | `postSubmission`, `postSubmissionSkipEnqueue`: admin check, insert, payload key; `checkValidity`: map check; `patchSubmissionByUuid`: publish rule; swagger JSDoc. |
| `ts/backend/src/app/features/controller/results.controller.mts` | `checkValidity`: loads `submissions.scenario_ids`, rejects unrequested scenarios. |
| `ts/backend/test/integration/submission.controller.spec.ts` | Tests for REQ-1–REQ-5. |
| `ts/backend/test/integration/results.controller.spec.ts` | Test for REQ-9. |
| `docs/ARCHITECTURE.md` | ER diagram: `submissions.scenario_ids`. |
| `docs/USER_GUIDE.md` | The admin-only field and its publish rule. |
| `fab-clientlib/…` (generated) | `SubmissionsPostRequest.scenario_ids` and the response models; `submissions_all_get`, which the committed client lacked. |
| `ai4realnet-orchestrators`: `ai4realnet_orchestrators/orchestrator.py`, `test_runner.py`, `railway/orchestrator.py`, `atm/orchestrator.py`, `power_grid/orchestrator.py`, `test_orchestrator.py`, `test_test_runner.py` | Phase 2 (§4.7). |

Unchanged on purpose: `aggregator-service.mts` (Q-2), leaderboards, `CeleryService`, the frontend (Q-5), the
`flatland3_benchmarks` orchestrator, `definitions/`, the results format.
