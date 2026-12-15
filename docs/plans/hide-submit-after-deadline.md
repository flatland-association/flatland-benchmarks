# Disable "Submit solution" once a benchmark's deadline has passed (#752)

> **Status:** plan of 2026-12-15, built by 2026-12-15. Based on `main` `1208d1d3` (release 0.21.0 and a dependency bump; first written on `ca531c0a`). Issue
> [#752](https://github.com/flatland-association/flatland-benchmarks/issues/752) ("ECML 2026 is closed, but shows
> button to submit solutions.", chenkins). Branch `fix/752-hide-submit-after-deadline`, no PR yet.
> Open questions: none (§9.1).
>
> **Why:** the ECML 2026 Real-World Baselines Challenge ended on 2026-06-29 (AoE). Production has its deadline set,
> and the backend refuses late submissions, but the frontend never reads the deadline and still shows "Submit
> solution".

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

> ECML 2026 is closed, but shows button to submit solutions.
>
> (Screenshot: the benchmark page "Real-World Baselines Challenge", "AI4REALNET Railway Competition 2026", with the
> "Submit solution" button, [1-competition-before.png](hide-submit-after-deadline/1-competition-before.png).)

Requirements:

- **REQ-1** Once a benchmark's `deadline` has passed, the "Submit solution" button for it is disabled for non-admins,
  on every page that has one: the suite page of a single-benchmark competition, the benchmark page and the test page
  (campaign KPI). (2026-12-15, chenkins; first "the button should disappear", changed the same day to "show it
  disabled", Q-2.)
- **REQ-2** Above the disabled button, the page says when the deadline passed and that submissions are closed: "The
  submission deadline passed on 30/06/2026 12:00 UTC. New submissions are no longer accepted." (Dropped and reinstated
  2026-12-15, Q-2.)
- **REQ-3** A benchmark without a deadline, or with one in the future, shows the button as before.
- **REQ-4** ~~The ECML 2026 benchmark gets its deadline by a data migration.~~ Dropped 2026-12-15 by Q-1: production
  has it set by hand (`2026-06-30 12:00:00.819812+00`).
- **REQ-5** Admins keep the button after the deadline, as the backend accepts their submissions, with a warning next
  to it: "The submission deadline passed on 30/06/2026 12:00 UTC. As an admin, you can still submit." (2026-12-15,
  chenkins, Q-3.)

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

| ID | Priority | Quality goal | Scenario |
|---|---|---|---|
| NFR-1 | 1 | Frontend and backend agree | The button is disabled exactly when `POST /submissions` would answer 410 for a non-admin: same field, same rule (`deadline` set and in the past). |
| NFR-2 | 2 | No change for open benchmarks | Every benchmark without a deadline (ECML's "Warm-up round", all of FAB's and AI4REALNET's) looks and behaves as before. |

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| Reporter, operator of the deployments | chenkins | A benchmark past its deadline no longer invites submissions, and says so. |
| Participants | - | No button that leads to a "Submission deadline has passed." error. |
| Admins | - | Can still submit after the deadline from the UI, and are told that it has passed. |
| FAB frontend/backend maintainers | FAB maintainers | A small change that reuses the existing deadline. |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| Say before the deadline when submissions close ("Submissions close on …"). | Not asked by the issue. | REQ-2 | - | - |
| Keep deadlines in the repo's definitions (`gen_sql_benchmark`, seed data), not only in the deployed database. | Set by hand per deployment today; enough for this fix (Q-1). | Q-1 | - | - |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | Deadlines are deployment data. | organisational | No migration sets `benchmarks.deadline`; operators set it by SQL per deployment (ECML 2026 in production: `2026-06-30 12:00:00.819812+00`). The frontend reads whatever is set. |
| C-2 | `ts/common/api-endpoints.ts` is the API contract. | convention | `BenchmarkDefinitionRow.deadline` is already part of it and returned by `GET /benchmarks/:ids`; no contract change. |
| C-3 | Conventional Commits, one commit per step, green on its own. | convention | `CLAUDE.md`, "Development conventions". |

### 2.1 Limitations

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

- The frontend's admin check reads the access token as the browser has it; roles changed in Keycloak show only after
  the token is refreshed. Harmless: the backend checks again on `POST`.
- The page decides with the browser's clock, the backend with the database's: with a skewed client clock they disagree
  around the deadline, and the backend decides (410, shown as "HTTP Error 410 - Gone … - Submission deadline has
  passed."). Noted in `isDeadlinePassed`'s doc comment (F-6).

### 2.2 Assumptions

Not checked in code; they hold by construction of the deployments.

- Operators set `benchmarks.deadline` on each deployment that needs one (C-1).
- The browser's clock is roughly right (minutes, not days).
- The frontend's `clientId` equals the backend's `keycloak.audience` in every deployment (`fab` today), so both read
  the same `resource_access[...].roles`.
- Users reload the page to see a deadline changed by hand: `ResourceService` caches benchmark definitions for the
  whole browser session (`maxAge: Infinity`); said in `docs/ADMINISTRATION.md` (F-3).

## 3. Context and scope (checked 2026-12-15 on `main` `ca531c0a`)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

Context:

- `benchmarks.deadline TIMESTAMPTZ NULL` (`ts/backend/src/migration/schema/V19__add_submission_deadline.sql`, #571 /
  #643). `BenchmarkController` returns it in `GET /benchmarks` and `GET /benchmarks/:ids`
  (`ts/backend/src/app/features/controller/benchmark.controller.mts:61`, `:127`); `BenchmarkDefinitionRow.deadline?:
  string | null` (`ts/common/interfaces.ts:83`).
- `SubmissionController.isDeadlinePassed` (`ts/backend/src/app/features/controller/submission.controller.mts:1060`):
  `deadline IS NOT NULL AND NOW() > deadline`. `POST /submissions` and `POST /submissions/skip_enqueue` answer 410
  "Submission deadline has passed." for non-admins (`deadlinePassed && !isAdmin`, `:135-139`, `:317-321`); admins
  pass. `isAdmin` is `AuthService.authorization(req, auth, ['Admin'])`: `Admin` in the access token's
  `resource_access[audience].roles`, `audience` `fab` (`ts/backend/src/config/config.jsonc:25`). Integration tests in
  `ts/backend/test/integration/submission.controller.spec.ts:563` ff. test the admin bypass only for `skip_enqueue`
  (`:591`), not for `POST /submissions`.
- The frontend's `AuthService.claims` (`ts/frontend/src/app/features/auth/auth.service.ts:104`) reads the ID token;
  nothing in the frontend reads the access token's roles. Its `clientId` is `fab`
  (`ts/frontend/src/environments/environment.ts:6`), the backend's audience.
- The frontend never reads `deadline`. "Submit solution" is shown unconditionally in:
  - `ts/frontend/src/app/views/benchmark/benchmark.view.html:16` (`COMPETITION`) — the issue's screenshot — and `:24`
    (`DEFAULT`);
  - `ts/frontend/src/app/views/suite/suite.view.html:23` (`COMPETITION` with exactly one benchmark, `firstBenchmark`);
  - `ts/frontend/src/app/views/test/test.view.html:13` (`CAMPAIGN`, `data-btn-new-submission`, used by Cypress).
- Production's ECML suite `6240c685-…` has two benchmarks: `c85d5fc2-15da-4a62-8e14-28d1261c29bd` "Real-World
  Baselines Challenge" (deadline `2026-06-30 12:00:00.819812+00`) and `fd6dc299-9d3d-410d-a17c-338dc1cf3752`
  "Warm-up round" (no deadline). So its suite page shows the rounds list, not the button. The repo's seed data
  (`V13.6__competition.sql`) has only the first benchmark, without a deadline.

Before: [1-competition-before.png](hide-submit-after-deadline/1-competition-before.png) (from the issue).

Scope: the change reads `deadline` in the three views. The backend's deadline check, the API, the schema and the
seed data stay as they are.

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| NFR-1 | Button disabled exactly when the backend answers 410 | One helper `isDeadlinePassed` in `ts/common`, the backend's rule, used by all three views. | §4.3 |
| NFR-2 | No change for open benchmarks | `deadline` `null`/absent → not passed; the button stays. | §4.3 |

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 The benchmark's deadline is the single source of "closed".** No new flag on suites or benchmarks; the
  frontend reads the field the backend already enforces. (Q-1)
- **DP-2 The backend stays the gate.** Disabling the button is a convenience; a late `POST` is still refused with 410.
- **DP-3 The button follows the backend's gate.** After the deadline, whoever the backend still accepts (admins)
  keeps the button enabled; everyone else sees it disabled. Both get a note naming the deadline. (Q-2, Q-3)

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| Know whether a benchmark is closed | `benchmarks.deadline` (V19, #571), set per deployment | a `closed`/`archived` flag on `suites`, or a text in `contents` |
| Decide "passed" | the backend's rule `deadline IS NOT NULL AND NOW() > deadline`, mirrored in a `ts/common` helper | three inline date comparisons in the templates |
| Decide "admin" | the backend's rule, `Admin` in the access token's `resource_access[audience].roles`, via `OAuthService.getAccessToken()` | the ID token's `claims.roles`, which the backend doesn't use |
| Show the date | Angular's `date` pipe, as in `submission.view.html` | a custom formatter |

Not new on purpose: no endpoint, no schema change, no API contract change, no migration; one new note with two endings (participants, admins) (REQ-2, REQ-5).

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

Screenshots: `realworldbaselines` customization, English. Before: production, from the issue. After: this branch's
development build (`ng build --configuration development`) against a mock API that serves the ECML suite and benchmark
from `definitions/benchmarks/ecml2026/ecml2026.json` with production's deadline (`2026-06-30T12:00:00.819Z`), shot
with headless Chromium over the DevTools protocol; for the admin shot, an unsigned access token with
`resource_access.fab.roles: ["User", "Admin"]` in `sessionStorage` (so the header still says "Login"). Scripts not
committed (session scratchpad, 2026-12-15).

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | "Submit solution" disabled for non-admins after the deadline | `isDeadlinePassed` unit test (past date → `true`); benchmark page and single-benchmark suite page of the ECML benchmark in the running app. | ✅ unit tests; participant page with the disabled button (2026-12-15) | [1-competition-before.png](hide-submit-after-deadline/1-competition-before.png), [2-competition-after.png](hide-submit-after-deadline/2-competition-after.png) |
| REQ-2 | Note "… New submissions are no longer accepted." above the disabled button | Participant page in the app. | ✅ (2026-12-15) | [2-competition-after.png](hide-submit-after-deadline/2-competition-after.png) |
| REQ-3 | Button stays without or before a deadline | `isDeadlinePassed` unit tests (`null`, `undefined`, future → `false`); FAB demo benchmark page unchanged; Cypress `spec.cy.ts` (campaign test page) still green. | ✅ unit tests (2026-12-15); Cypress: CI | - |
| REQ-4 | Dropped (Q-1). | - | - | - |
| REQ-5 | Admins keep the button, with the warning | `AuthService.isAdmin` spec (access token with/without `Admin` in `resource_access.fab.roles`, no token); benchmark page as admin in the running app; backend integration test: admin may `POST /submissions` after the deadline (today only `skip_enqueue` is tested). | ✅ `isAdmin` specs; admin page with button and warning (2026-12-15); backend integration test: CI (needs Postgres) | [3-competition-after-admin.png](hide-submit-after-deadline/3-competition-after-admin.png) |
| NFR-1 | Same rule as the backend | Unit test at the boundary (`deadline == now` → `false`, as `NOW() > deadline`). | ✅ (2026-12-15) | - |
| NFR-2 | No change for open benchmarks | as REQ-3. | as REQ-3 | - |

### 4.3 Disable the button (REQ-1, REQ-2, REQ-3, REQ-5; Q-2, Q-3)

- `ts/common/utility-functions.ts` gets `isDeadlinePassed(deadline: string | null | undefined, now = new Date()):
  boolean`: `false` without a deadline, else `now > new Date(deadline)`. Unit-tested in
  `ts/common/utility-functions.spec.ts` (run by the backend's Vitest `unit` project, which includes
  `../common/**/*.spec.ts`).
- The frontend's `AuthService` gets `isAdmin`: decodes the access token (`OAuthService.getAccessToken()`, JWT
  payload) and checks `Admin` in `resource_access[environment.clientId].roles`; `false` without a token. The result is
  cached per token string, so change detection doesn't decode it again (F-5).
- A new `SubmitSolutionComponent` (`app-submit-solution`, input `benchmark`, output `newSubmission`) holds the note and
  the button; `SuiteView` (with `firstBenchmark`), `BenchmarkView` (twice) and `TestView` use it instead of their own
  button (F-1):
  - not passed: the button as today;
  - passed: `<p data-deadline-passed>The submission deadline passed on {{ deadline | date:'dd/MM/yyyy HH:mm':'UTC' }}
    UTC. …</p>` above the button, ending "As an admin, you can still submit." for admins (REQ-5) and "New submissions
    are no longer accepted." for everyone else (REQ-2);
  - the button gets `[disabled]="deadlinePassed && !isAdmin"` and Tailwind's `disabled:` styles (faded, no hover,
    `cursor-not-allowed`), and `aria-describedby` pointing to the note (F-7);
  - before a future deadline, a timer re-renders the component when it passes, so a page left open stops offering the
    button (F-2); delays above `setTimeout`'s maximum (2^31-1 ms, about 24.8 days) are chained.
- `ts/backend/test/integration/submission.controller.spec.ts` gets the missing case "admin may `POST /submissions`
  after the deadline", next to the `skip_enqueue` one (`:591`).
- `docs/ADMINISTRATION.md` gets a short paragraph: what `benchmarks.deadline` does (backend 410 for non-admins, the
  frontend disables "Submit solution" for non-admins, with a note, and tells admins they can still submit) and how to set it (SQL on the deployment's database).

## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 Frontend views and the deadline

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

```mermaid
flowchart LR
  DB[("benchmarks.deadline")] --> BC["BenchmarkController<br/>GET /benchmarks/:ids"]
  DB --> SC["SubmissionController<br/>POST /submissions: 410"]
  BC --> RS["ResourceService"]
  RS --> SV["SuiteView"]
  RS --> BV["BenchmarkView"]
  RS --> TV["TestView"]
  SV --> SS["SubmitSolutionComponent"]
  BV --> SS
  TV --> SS
  U["isDeadlinePassed<br/>(ts/common)"] --> SS
  AS["AuthService (frontend)<br/>isAdmin"] --> SS
  style SS fill:#d3f9d8,stroke:#2b8a3e,stroke-width:2px,color:#000
  style AS fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
  style U fill:#d3f9d8,stroke:#2b8a3e,stroke-width:2px,color:#000
  style SV fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
  style BV fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
  style TV fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
  style DB fill:#f1f3f5,stroke:#868e96,color:#000
  style BC fill:#f1f3f5,stroke:#868e96,color:#000
  style SC fill:#f1f3f5,stroke:#868e96,color:#000
  style RS fill:#f1f3f5,stroke:#868e96,color:#000
```

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); green solid = 🟩 added, yellow
dashed = 🟨 modified, grey = ⬜ unchanged.

**Motivation:** the rule lives once in `ts/common`, next to the contract both sides share (DP-1, NFR-1); the views only
place one `SubmitSolutionComponent`, which decides how the button looks (F-1). The backend stays the gate (DP-2).

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| `isDeadlinePassed` | Tells whether a benchmark's submission deadline is over, by the backend's rule. Not an authorization check; the backend decides. | 🟩 added: the frontend can tell a closed benchmark from an open one. |
| `AuthService` (frontend) | Signs the user in and tells the views who they are. Not the gate; the backend authorizes every request. | 🟨 modified: the views can tell an admin, by the same role the backend checks. |
| `SubmitSolutionComponent` | The "Submit solution" button of a benchmark, with the deadline note. Not for validating or sending submissions (the modal and the backend do that). | 🟩 added: after the deadline, participants see "Submit solution" disabled under a note naming the deadline; admins keep it enabled, with their own note. |
| `SuiteView`, `BenchmarkView`, `TestView` | Show a suite, benchmark or test with its leaderboard, and offer to submit. Not for validating submissions. | 🟨 modified: they show the new `SubmitSolutionComponent` instead of their own button. |
| `SubmissionController` | Accepts submissions; refuses late ones for non-admins. | ⬜ unchanged |

No data model change: `benchmarks.deadline` and `BenchmarkDefinitionRow.deadline` exist (§3).

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `main` `ca531c0a`. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | The frontend disables an action the backend would refuse, by a shared `ts/common` predicate with the backend's rule. | §4.3 |
| PAT-2 | The frontend reads roles from the access token's `resource_access[clientId].roles` (`AuthService.isAdmin`), as the backend does. | §4.3, Q-3 |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

None: no API, schema, payload or data changes.

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

✅ ~~**(Q-1) How does the ECML benchmark get its deadline?**~~ **Decided 2026-12-15:** it already has one: production
has `deadline = 2026-06-30 12:00:00.819812+00` for `c85d5fc2-…`, set by hand. No migration; the fix is frontend-only.

✅ ~~**(Q-2) What replaces the button?**~~ **Decided 2026-12-15:** ~~nothing; the button disappears ("if deadline is
set, the button should disappear")~~, revisited the same day after the screenshots: the button stays, disabled, with
a note naming the deadline ("show it disabled with … text as in admin indicating the deadline, submission not possible
any more"); option b) with the note of a) above the button instead of a tooltip.

✅ ~~**(Q-3) Do admins still see the button after the deadline?**~~ **Decided 2026-12-15:** b), with a warning
naming the deadline ("keep it but warn with the deadline, as admin you can still submit", chenkins); REQ-5.

The backend accepts their submissions after the
deadline on both endpoints (§3). The frontend has no admin check today: `AuthService.claims.roles` reads the ID token,
not the access token's `resource_access[audience].roles` the backend checks.
- a) No, same page for everyone; admins submit via the API or `fab-clientlib`. Smallest change; the UI hides what
  the backend allows.
- b) Yes: a new `AuthService.isAdmin` in the frontend decodes the access token (`OAuthService.getAccessToken()`) and
  checks `Admin` in `resource_access[clientId].roles` (`clientId` `fab` = the backend's audience); the views hide the
  button only for non-admins (`deadlinePassed && !isAdmin`). Mirrors the backend exactly; about ten lines plus a spec
  in `auth.service.spec.ts`. Assumes the frontend's `clientId` equals the backend's `keycloak.audience` in every
  deployment.

*Proposal:* b), so the UI and the backend agree (NFR-1).

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-15 | ✅ Q-1: no migration; production's hand-set deadline is the data (§3, C-1). | The deadline is already set where it matters; a migration would overwrite it. Not taken: a data migration, a deadline in the definitions generator. | REQ-4 dropped; seed data stays without deadline; follow-up for deadlines in the definitions. |
| 2026-12-15 | ~~✅ Q-2: the button disappears, nothing replaces it (§4.3).~~ Replaced by the later decision of 2026-12-15 below. | The reporter's rule. Not taken: a "closed" note, a disabled button. | REQ-2 dropped; no new user-facing text; note as follow-up. |
| 2026-12-15 | ✅ Q-2 revisited: the button stays, disabled for non-admins, under a note naming the deadline (§4.3). | Seen in the after screenshots: a vanished button doesn't tell participants why they can't submit; the admin note's layout fits both. Not taken: hiding the button, a tooltip. | REQ-2 reinstated; one note with two endings; the follow-up "submissions closed note" is done. |
| 2026-12-15 | ✅ Q-3: admins keep the button after the deadline, with a warning naming it (REQ-5, DP-3). | The backend accepts admins' late submissions on both endpoints; the UI should offer what the backend allows. Not taken: hiding it for everyone. | New `AuthService.isAdmin` reading the access token (PAT-2); assumes `clientId` = audience; one admin-only text; missing backend test for `POST /submissions` added. |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

PR [#753](https://github.com/flatland-association/flatland-benchmarks/pull/753), based on `main` `1208d1d3` (rebased 2026-12-15 from `ca531c0a`), checked
at 6d4bbdf9 on 2026-12-15. Code review findings (F-1–F-7) were added on 2026-12-15, at 6d4bbdf9; their line numbers
refer to it. No PR review threads, conversation comments or reviews; no TODOs added in the PR. Fixed: ✅ fixed, ⏭️ open and taken over by a follow-up (§1.4), — dropped, ⚠️ resolved on GitHub without a
code change and without a reason, ✅ ❌ fixed in the code but its PR comment not resolved yet. "resolved" in Source
marks threads resolved and checkboxes ticked on GitHub.

| Fixed | ID | Source | Category | Severity | Finding | Commit message |
|---|---|---|---|---|---|---|
| ✅ | F-1 | code review | design | medium | `ts/frontend/src/app/views/benchmark/benchmark.view.html:16-26,34-44`, `ts/frontend/src/app/views/suite/suite.view.html:23-35`, `ts/frontend/src/app/views/test/test.view.html:13-23`, `ts/frontend/src/app/views/{benchmark,suite,test}/*.view.ts` (`deadlinePassed`, `isAdmin`): the note and the button are copied four times, the two getters and the `AuthService` injection three times, and no test covers the template logic (disabled for non-admins, note text per role). A later edit to one copy, e.g. flipping `[disabled]` in the suite view, fails no test. Fix: one `SubmitSolutionComponent` (input: the benchmark; output: the click) holding the note, the button and both checks, with a spec for no deadline / future / past, each as admin and not. Fixed in 84bb1b2d (S-3). | refactor(frontend): move the deadline note and the "Submit solution" button into one tested component. |
| ✅ | F-2 | code review | robustness | low | `ts/frontend/src/app/views/benchmark/benchmark.view.ts:45`, `suite.view.ts:48`, `test.view.ts:44`: `deadlinePassed` reads the clock only when change detection runs. A page left open across the deadline keeps the button enabled; the click opens the modal and the `POST` answers 410, shown by the global handler as "HTTP Error 410 - Gone … - Submission deadline has passed." (`error-handler.service.ts:23-27`). Listed in §2.1. Fix: a timer to the deadline that marks the view for check (part of F-1's component). Fixed in 84bb1b2d (S-3). | refactor(frontend): move the deadline note and the "Submit solution" button into one tested component. |
| ✅ | F-3 | code review | docs | low | `ts/frontend/src/app/features/resource/resource.service.ts:85-88`: benchmark definitions are cached with `maxAge: Infinity`, so a deadline changed or cleared in the database shows only after a full page reload. §2.2 assumes the cache is "short enough", which is wrong, and `docs/ADMINISTRATION.md` doesn't say it. Fix: say in both that users see a changed deadline after reloading the page (a finite `maxAge` would also refetch every other definition). Fixed in ba6744b5 (S-4). | docs: explain how the frontend picks up deadline changes and admin roles. |
| ✅ | F-4 | code review | docs | low | `ts/frontend/src/app/features/auth/auth.service.ts:123`: `isAdmin` reads `resource_access[authConfig.clientId]`, the backend `resource_access[keycloak.audience]` (`auth-service.mts:87`). Both are `fab` today; a deployment with another backend audience shows admins the disabled button although the backend accepts them. An assumption in §2.2, but not in `docs/ADMINISTRATION.md`. Fix: document that the two must match. Fixed in ba6744b5 (S-4). | docs: explain how the frontend picks up deadline changes and admin roles. |
| ✅ | F-5 | code review | performance | low | `ts/frontend/src/app/features/auth/auth.service.ts:122-135`: `isAdmin` splits, base64-decodes and parses the access token on every read; each view reads it up to twice per change-detection cycle. Not wrong, only wasted work. Fix: cache the result per token string. Fixed in 84bb1b2d (S-3). | refactor(frontend): move the deadline note and the "Submit solution" button into one tested component. |
| ✅ | F-6 | code review | docs | low | `ts/common/utility-functions.ts:28-30`: the doc comment says "the same rule the backend uses", but the frontend uses the browser's clock and the backend the database's `NOW()`; with a skewed client clock they disagree near the deadline (§2.2 assumes the clock is roughly right). Fix: say so in the comment. Fixed in ba6744b5 (S-4). | docs: explain how the frontend picks up deadline changes and admin roles. |
| ✅ | F-7 | code review | accessibility | low | `ts/frontend/src/app/views/benchmark/benchmark.view.html:26,44`, `suite.view.html:33`, `test.view.html:23`: the disabled button is not linked to the note that explains it, so a screen reader announces a dimmed "Submit solution" without the reason. Fix: an `id` on the note and `[attr.aria-describedby]` on the button (part of F-1's component). Fixed in 84bb1b2d (S-3). | refactor(frontend): move the deadline note and the "Submit solution" button into one tested component. |

**Issue references:** the PR closes [#752](https://github.com/flatland-association/flatland-benchmarks/issues/752)
("Closes #752" in 64e8d8bb); no code or comment in the PR references it.

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

- **Deadline** (`benchmarks.deadline`, `BenchmarkDefinitionRow.deadline`): the moment after which non-admins can no
  longer submit to a benchmark. Per benchmark (a "Round" in `COMPETITION` setup), not per suite or test. Not the
  orchestrator's running-time limits.
- **AoE** (Anywhere on Earth): UTC-12; "June 29th AoE" ends at 2026-06-30T12:00:00Z.

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-1 | - | `isDeadlinePassed` in `ts/common` and `AuthService.isAdmin` with unit tests; the three views disable "Submit solution" after the deadline for non-admins, with a note naming the deadline (admins: still enabled, with their own note); backend test for an admin's late `POST /submissions`; deadline paragraph in `docs/ADMINISTRATION.md` (§4.3). | bug | medium | `fix(frontend): disable "Submit solution" once the benchmark's deadline has passed, except for admins.` | 64e8d8bb | - | - |
| ✅ S-2 | - | After screenshots `2-competition-after.png` (participant) and `3-competition-after-admin.png`, §4.2 results. | docs | low | `docs(plans): plan disabling "Submit solution" after the deadline, with before and after screenshots.` | 6d4bbdf9 | S-1 | - |
| ✅ S-3 | F-1, F-2, F-5, F-7 | `SubmitSolutionComponent` with spec replaces the four copies of note and button; a timer re-renders it when the deadline passes; `aria-describedby` to the note; `AuthService.isAdmin` cached per token, with a spec (§4.3). | refactor | medium | `refactor(frontend): move the deadline note and the "Submit solution" button into one tested component.` | 84bb1b2d | S-1 | - |
| ✅ S-4 | F-3, F-4, F-6 | `docs/ADMINISTRATION.md`: a changed deadline shows after a page reload, the frontend's client ID must equal the backend's audience; `isDeadlinePassed`'s doc comment names the clock. | docs | low | `docs: explain how the frontend picks up deadline changes and admin roles.` | ba6744b5 | S-1 | - |

## 12. Change inventory

*Every file the change adds, modifies, renames or removes, and what stays unchanged on purpose.*

### 12.1 New files

*The files the change adds, and what each adds.*

| File | Adds |
|---|---|
| `ts/frontend/src/app/components/submit-solution/submit-solution.component.ts`, `.html` | `SubmitSolutionComponent`: note, button, deadline timer, `aria-describedby` (S-3). |
| `ts/frontend/src/app/components/submit-solution/submit-solution.component.spec.ts` | Its tests: no/future/past deadline as admin and not, click, deadline passing while open (S-3). |
| `docs/plans/hide-submit-after-deadline/2-competition-after.png` | After screenshot, participant (S-2). |
| `docs/plans/hide-submit-after-deadline/3-competition-after-admin.png` | After screenshot, admin (S-2). |

### 12.2 Modified files

*The files the change modifies, and what changes in each.*

| File | Changes |
|---|---|
| `ts/common/utility-functions.ts` | `isDeadlinePassed` (S-1); its doc comment names the clock (S-4). |
| `ts/common/utility-functions.spec.ts` | Its tests: `null`, `undefined`, past, future, boundary (S-1). |
| `ts/frontend/src/app/features/auth/auth.service.ts` | `isAdmin` from the access token (S-1), cached per token (S-3). |
| `ts/frontend/src/app/features/auth/auth.service.spec.ts` | Its tests (S-1), a new token after a refresh (S-3). |
| `ts/backend/test/integration/submission.controller.spec.ts` | Admin may `POST /submissions` after the deadline (S-1). |
| `ts/frontend/src/app/views/benchmark/benchmark.view.ts`, `.html` | Both buttons (`COMPETITION`, `DEFAULT`) disabled after the deadline for non-admins, with the note (S-1); `app-submit-solution` instead (S-3). |
| `ts/frontend/src/app/views/suite/suite.view.ts`, `.html` | Same, from `firstBenchmark` (S-1, S-3). |
| `ts/frontend/src/app/views/test/test.view.ts`, `.html` | Same for the `CAMPAIGN` button (S-1, S-3). |
| `docs/ADMINISTRATION.md` | How `benchmarks.deadline` works and how to set it (S-1); page reload, client ID = audience (S-4). |

Unchanged on purpose: `submission.controller.mts` (the 410 check and its admin bypass), `benchmark.controller.mts`, `ts/common/interfaces.ts`,
`api-endpoints.ts`, the schema and `docs/ARCHITECTURE.md`'s ER diagram (no schema change), the seed data and the
`definitions/` generators (Q-1), `NewSubmissionModalComponent`.
