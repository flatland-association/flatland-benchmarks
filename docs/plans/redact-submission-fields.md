# Return submitters' data and status messages only to the submitter and admins (#759)

> **Status:** plan of 2026-12-16, draft. Based on `main` `02b3aa7` (local `origin/main` as of the user's last fetch).
> Issue [#759](https://github.com/flatland-association/flatland-benchmarks/issues/759) ("Public API returns
> submitters' submission data URLs, user IDs and status messages to anyone", chenkins). Branch
> `759-redact-submission-fields`, PR [#761](https://github.com/flatland-association/flatland-benchmarks/pull/761). Open questions: none (§9.1).
>
> **Why:** the submission endpoints return every column of published submissions, and the full status history of
> any submission, to anyone, also without logging in. A submission data URL can be a private download of a
> submitter's model; status messages can carry evaluation details. Only the submitter and admins should see them.

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

> The submission endpoints return data that only the submitter (and admins) should see, to anyone, also without
> logging in. […]
>
> 1. Return `submission_data_url`, `code_repository`, `submitted_by`, `submitted_by_username` and `scenario_ids` only
>    to the submitter and to admins; for everyone else leave them out (or `null`). One helper that redacts a
>    `SubmissionRow` by caller, used by every submission endpoint, so a new endpoint can't forget it.
> 2. `GET /submissions/:submission_ids/statuses`: the full history only to the submitter and admins; others get only
>    the latest status of published submissions, without the message, and nothing for unpublished ones.
> 3. Integration tests (`ts/backend/test/integration/`) for anonymous, other-user, owner and admin callers.
> 4. Check the frontend still works for other users without these fields […].

Requirements:

- **REQ-1** Anonymous callers and other users get no `submission_data_url`, `code_repository`, `submitted_by`,
  `submitted_by_username` or `scenario_ids` from any submission endpoint (`GET /submissions`,
  `GET /submissions/:submission_ids`).
- **REQ-2** The submitter and admins get these fields as today, from every submission endpoint.
- **REQ-3** `GET /submissions/:submission_ids/statuses` returns the full history (with messages) only to the
  submitter and admins. Others get the latest status of a published submission, without its message, and nothing
  for an unpublished one.
- **REQ-4** One redaction function, used by every endpoint that returns submission rows.
- **REQ-5** Integration tests for anonymous, other-user, owner and admin callers.
- **REQ-6** The frontend keeps working for other users and anonymous visitors (leaderboards, submission page,
  scenario page).
- **REQ-7** The UI never shows a hidden or missing value as `null` or as an empty cell, but as "N/A" (added by chenkins,
  2026-12-16). Today that is the status message on other users' submission pages; #760 follows the same rule.
- **REQ-8** The results of an unpublished submission are only for its submitter and admins, as the submission itself
  (`GET /submissions/:submission_ids`) and its statuses (added from F-1, 2026-12-16).

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

| ID | Priority | Quality goal | Scenario |
|---|---|---|---|
| NFR-1 | 1 | Secure by default | A new endpoint that returns submission rows without calling the redaction is caught by the integration tests of §4.2, not by a reader of the live API. |
| NFR-2 | 2 | Compatible for owners and clients | The submitter's own pages, the orchestrators and fab-clientlib work unchanged: the fields are still there for them, and fab-clientlib's models already treat them as optional. |

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| Issue author, maintainer | chenkins | The exposure on both live sites closed, before #760 shows the data URL to the submitter. |
| Submitters | FAB users | Their data URLs, user IDs and evaluation messages stay private; their own pages show everything as today. |
| Operators, orchestrators | FAB admins, orchestrator clients | Admins and the submitter's own client still read everything (e.g. the railway integration test reads its own submission's statuses). |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| Show the submitted data to the submitter, unpublish, links in "My submissions". | UI work, needs this fix first. | §3 | - | [#760](https://github.com/flatland-association/flatland-benchmarks/issues/760) |
| Rotate or expire submission data URLs that were exposed so far. | Outside FAB: the URLs belong to the submitters; worth telling them. | §2.2 | - | - |
| Release fab-clientlib with S-8 and bump the `fab-clientlib==0.19.2` pins (ai4realnet-orchestrators `requirements.txt` and `power_grid/pyproject.toml`, `evaluation/flatland3_benchmarks/orchestrator/requirements.txt`). | The release follows the merge (release-please); the pins are in another repo or read nothing affected (§8.2). | §8.2 | F-6 | - |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | `GET /submissions`, `GET /submissions/:submission_ids` and the statuses endpoint stay public | technical | Leaderboards and submission pages work without login; the change hides fields, it doesn't add a login. |
| C-2 | Responses are arrays (dev.002), `id` lists comma-separated (dev.005) | convention | `docs/DEVELOPMENT.md`; an unknown or hidden ID yields no element, not an error. |
| C-3 | `ts/common/api-endpoints.ts` is the contract of backend and frontend | technical | A type change there must compile on both sides. |
| C-4 | Roles come from the Keycloak JWT (`resource_access[audience].roles`); `Admin` via `AuthService.authorization` | technical | As every other ownership check in `submission.controller.mts`. |

### 2.1 Limitations

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

- Data URLs, user IDs and status messages exposed until the fix is deployed may have been copied already
  (follow-up in §1.4).
- fab-clientlib up to the release with S-8 (0.19.2 is pinned today) sends no token on the results and statuses
  `GET`s, so its callers read even their own unpublished submissions' results and status history as anonymous (§8.2,
  F-6).

### 2.2 Assumptions

*What must hold for the design to be correct, but is not checked in code.*

Not checked in code; they hold by construction of the deployments.

- The orchestrators post statuses with an `Admin` client or as the submitter (as today, `postSubmissionStatus`), and
  read no results or statuses in production (checked 2026-12-17, §8.2); only the integration tests read them.
- Whoever completes or reviews other users' unpublished submissions (e.g. a human factors researcher for an
  interactive-loop KPI) has the `Admin` role; otherwise they no longer see those submissions' results (REQ-8).
- No external tool relies on reading other users' submission data URLs or status messages through the public API.

## 3. Context and scope (checked 2026-12-16 on `main` `02b3aa7`)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

`ts/backend/src/app/features/controller/submission.controller.mts`:

| Endpoint | Handler | Rows | Who gets them today |
|---|---|---|---|
| `GET /submissions?benchmark_ids=` | `getSubmissions` | published, `SELECT *` | anyone |
| `GET /submissions/:submission_ids` | `getSubmissionByUuid` | published, or own (`submitted_by = auth.sub`), `SELECT *` | anyone (own unpublished only with login) |
| `GET /submissions/own` | `getOwnSubmissions` | own, `SELECT *` | `User` |
| `GET /submissions/all` | `getAllSubmissions` | all, `SELECT *` | `Admin` |
| `PATCH /submissions/:submission_ids` | `patchSubmissionByUuid` | patched, `RETURNING *` | owner or `Admin` |
| `GET /submissions/:submission_ids/statuses` | `getStubmissionStatuses` | all statuses of the IDs, with messages | anyone, no check at all |

- Verified on ai4realnet.flatland.cloud and fab.flatland.cloud with anonymous requests (2026-12-16): the list
  endpoint returns all published submissions with `submission_data_url` (25 of 25 in the Real-World Baselines
  Challenge); the statuses endpoint returns an unpublished submission's messages.
- The base `Controller` authenticates every request and passes `auth` (or `null`) to the handler
  (`controller.mts:156-187`); `getSubmissionByUuid` calls `authentication` a second time itself.
- Types (`ts/common/interfaces.ts`): `SubmissionRow.submission_data_url: string` (required, also the `POST` body via
  `StripId<SubmissionRow>`); the other fields are optional and nullable. `SubmissionStatusRow.message: string | null`.
- Readers of the fields:
  - frontend: `submitted_by` only, to decide `ownSubmission` (`views/submission/submission.view.ts:73`,
    `views/submission-scenario-results/submission-scenario-results.view.ts:84`); the statuses table on the
    submission page (`submission.view.html:24-39`);
  - `results.controller.mts` reads `submissions.scenario_ids` in SQL, never from these responses;
  - fab-clientlib: `submission_data_url`, `submitted_by` are `Optional` in its models
    (`submissions_get200_response_all_of_body_inner.py:37,41`);
  - ai4realnet-orchestrators: the railway integration test reads its own submission's statuses with the client that
    submitted it; `test_submission.py` (manual) lists submissions.
- Tests: `ts/backend/test/integration/submission.controller.spec.ts` (JWTs `testUserJwt`, `testOtherUserJwt`,
  `testAdminJwt` with the same `sub` as `testUserJwt`, and no user).

Scope: the six handlers above and their tests, the status message cell (REQ-7), and the three results endpoints for
submissions (REQ-8, `results.controller.mts:98,189,372`); no schema change, no frontend logic change.

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| NFR-1 | a new endpoint forgets the redaction | one function in the controller, applied to every response with submission rows; tests per caller | §4.3 |
| NFR-2 | owners and clients unchanged | redact only for callers who are neither owner nor admin; redacted fields are `null` (Q-1) | §4.3, §4.4 |

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 The caller decides what a row shows, not the query.** Queries stay `SELECT *`; one function redacts each row
  by caller before `respond`. (REQ-4)
- **DP-2 Owner or admin, as for writes.** The same rule as `patchSubmissionByUuid` and `postSubmissionStatus`:
  `submitted_by = auth.sub` or `Admin`. (C-4)
- **DP-3 Redact every response, also where it is a no-op today.** `/own`, `/all` and `PATCH` go through the function
  too, so changing their filters later can't leak. (NFR-1)
- **DP-4 Hide, don't fail.** Public endpoints stay public (C-1); hidden fields are `null` (Q-1), hidden statuses are
  left out of the array (C-2).

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| Who is the caller | `auth` passed by the base `Controller` to every handler | a second `authentication` call |
| Is the caller admin | `AuthService.authorization(req, auth, ['Admin'])` | a new role or claim |
| Ownership | `submitted_by = auth.sub`, as in the write handlers | a new ownership table |
| Tests per caller | `ControllerTestAdapter` and its JWTs | new fixtures |

Not new on purpose: no new endpoint, no schema change, no new role; the routes and their public access stay.

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

Screenshots: none; the visible effect (statuses on other users' submission pages) is checked by the integration
tests and by opening a published submission without login on the local stack. The integration tests ran on
2026-12-16 with `test-integration-no-setup` against a local PostgreSQL with the Flyway migrations applied.

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | Fields hidden from others | `GET /submissions` and `GET /submissions/:id` of a published submission, as no user and as `testOtherUserJwt`: the five fields are `null` | ✅ integration tests | - |
| REQ-2 | Owner and admin see them | the same requests as `testUserJwt` (owner) and as `testAdminJwt` on another user's submission: the fields are set; `/own`, `/all`, `PATCH` unchanged | ✅ integration tests | - |
| REQ-3 | Statuses by caller | owner: full history (the existing test); admin on another user's submission: full; other user and no user on a published submission: one status, `message` `null`; on an unpublished one: `[]` | ✅ integration tests | - |
| REQ-4 | One function | code review: every handler returning submission rows calls `redactSubmissions`; the rows above fail when it is skipped | ✅ the five handlers call it | - |
| REQ-5 | Tests per caller | the rows above | ✅ integration tests | - |
| REQ-6 | Frontend for others | frontend unit tests; a published submission's page without login on the local stack shows results and the latest status | ✅ frontend unit tests 51 of 51; the page check on the local stack is open | - |
| REQ-7 | "N/A" instead of `null` | the status table's message cell falls back to "N/A" (`submission.view.html`) | ✅ code review | - |
| REQ-8 | Results of unpublished submissions | the three results endpoints for the unpublished seed submission, as no user and another user: empty or 404; as its submitter and as an admin: the scores | ✅ integration tests; both "hide" tests fail with the check removed | - |
| NFR-1 | Secure by default | the tests fail if a handler skips the redaction (checked by removing the call once) | ✅ 6 of the new tests fail with the redaction removed | - |
| NFR-2 | Compatible | the existing integration tests (owner, admin) and the e2e test pass unchanged; the clientlib and railway integration tests in CI | ✅ integration tests 140 of 143 (the 3 failures need RabbitMQ, untouched code); e2e ✅ in CI; ❌ `test-clientlib` (fixed by S-8, CI rerun open) and `test-ai4realnet-orchestrator-railway` (S-9) failed in CI at 9861b0a (F-6) | - |

### 4.3 Redacting submission rows (REQ-1, REQ-2, REQ-4; Q-1)

- `redactSubmissions(req, auth, rows)` in `submission.controller.mts`: for each row whose `submitted_by` is not
  `auth?.sub`, and unless the caller is `Admin`, set `submission_data_url`, `code_repository`, `submitted_by`,
  `submitted_by_username` and `scenario_ids` to `null` (Q-1). The other fields, including the latest `status`,
  stay.
- Called before `respond` in `getSubmissions`, `getSubmissionByUuid`, `getOwnSubmissions`, `getAllSubmissions` and
  `patchSubmissionByUuid` (DP-3). `getSubmissionByUuid` uses the `auth` it is given instead of calling
  `authentication` again.
- `SubmissionRow.submission_data_url` becomes `string | null` in `ts/common/interfaces.ts`, as the other redacted
  fields already are (Q-1); the backend still requires it on `POST` (swagger `required`, column `NOT NULL`).
- Swagger JSDoc of the two public `GET`s: the five fields are `nullable` and "only for the submitter and admins".

### 4.4 Statuses by caller (REQ-3)

- `getStubmissionStatuses` reads the submissions' `submitted_by` and `published` with the statuses. For each
  submission: owner or `Admin` get all its statuses; others get only the newest, with `message` `null`, if the
  submission is published, and none otherwise.
- The frontend's status table then shows one row (the latest status) on other users' pages; the owner's page is
  unchanged. A missing message shows as "N/A" (REQ-7), for the owner too (e.g. the automatic `SUBMITTED`). #760
  builds on this.

### 4.5 Results of unpublished submissions (REQ-8; F-1)

- `readableSubmissionIds(req, auth, ids)` keeps the IDs of published submissions, the caller's own, and all of them
  for admins. The three results endpoints for one or more submissions use it: the overall results leave unreadable
  submissions out; the test and scenario results answer as for a missing submission (404, dev.002).
- The leaderboards and campaign overviews already count only published submissions (`AggregatorService`); unchanged.
- The access helpers (`SUBMITTER_ONLY_FIELDS`, `isAdmin`, `isSubmitter`, `redactSubmissions`,
  `readableSubmissionIds`) live in `submission-access.mts`, shared by the submission and results controllers and the
  tests (F-2, F-5); the admin role is checked once per request.

## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 Submission endpoints

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

```mermaid
flowchart LR
  C["Caller (browser, client)"] --> B["Controller base ⬜<br/>authenticates, passes auth"]
  B --> H["SubmissionController handlers 🟨"]
  H --> Q["SqlService queries ⬜"]
  H --> R["redactSubmissions 🟩"]
  R --> O["response array"]
  H --> S["getStubmissionStatuses 🟨<br/>statuses by caller"]
  S --> O
```

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); 🟩 added, 🟨 modified, ⬜ unchanged.

**Motivation:** the rows are filtered by SQL (which submissions), the fields by caller (what they show); keeping the
second in one function next to the handlers makes it hard to forget (DP-1, DP-3).

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| `redactSubmissions` | Decides which fields of a submission the caller may see. Not for deciding which submissions are listed; the queries do that. | 🟩 added: other users and anonymous visitors no longer see a submission's data URL, repository, submitter or scenario restriction. |
| `SubmissionController` handlers | Serve and change submissions. Not for scoring or results. | 🟨 modified: every response with submissions goes through the redaction. |
| `submission-access` | Decides who may read a submission, its submitter-only fields and its results. Not for writes; the handlers check those. | 🟩 added: one place for the read rules of submissions, statuses and results. |
| `ResultsController` submission results | Serve the scores of one or more submissions. Not the leaderboards. | 🟨 modified: the scores of an unpublished submission are only for its submitter and admins. |
| `getStubmissionStatuses` | Serves a submission's status history. Not for posting statuses. | 🟨 modified: only the submitter and admins see the history and messages; others see the latest status of published submissions. |

**Important interfaces:** `GET /submissions`, `GET /submissions/:submission_ids` (fields `null` for others),
`GET /submissions/:submission_ids/statuses` (fewer elements, `message` `null` for others).

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `main` `02b3aa7`. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | Field-level redaction of a resource by caller (owner or admin), applied to every response with that resource. | §4.3, DP-1, DP-3 |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

None for the submitter, admins and the orchestrators (they see everything as before, §2.2). For anonymous callers and
other users:

- `GET /submissions`, `GET /submissions/:submission_ids`: `submission_data_url`, `code_repository`,
  `submitted_by`, `submitted_by_username`, `scenario_ids` are `null`. Known readers: none (§3); fab-clientlib's
  models accept `null`. Compatibility is deliberately not kept: the exposure is the bug.
- `GET /submissions/:submission_ids/statuses`: only the latest status, without message, of published submissions;
  nothing for unpublished ones. The frontend shows that one row (§4.4).
- `GET /results/submissions/:submission_ids` leaves out, and the test and scenario results endpoints answer 404 for,
  unpublished submissions of other users. Affected: users without the `Admin` role who view or evaluate others'
  unpublished submissions, e.g. a human factors researcher completing an interactive-loop submission (§2.2). The
  orchestrators read no results in production; their integration tests read them with the client that submitted
  (needs a token, S-8, S-9) or after publishing. S-5.
- TypeScript: `SubmissionRow.submission_data_url` is `string | null`; code that reads it must handle `null` (none in
  the repo today). Steps S-2 and S-3.
- fab-clientlib before S-8 sends no token on `GET /results/submissions/...` and `GET /submissions/:submission_ids/statuses`
  (their swagger declared no `security`), so its callers count as anonymous there: for their own unpublished
  submission they get `[]` or 404, and for their own published one only the latest status, without message.
  Migration: the clientlib release with S-8; with an older version, pass the header per call
  (`_headers={"Authorization": f"Bearer {token}"}`). F-6.

Impact radius (checked 2026-12-17 at e719a52d; CI of #761 at 9861b0a):

| Caller | Uses | With this PR | Works? |
|---|---|---|---|
| Orchestrators in production (railway, flatland3; fab-clientlib 0.19.2) | `POST` submissions, results and statuses, `PATCH` submissions; all send the token | unchanged | ✅ |
| Old fab-clientlib reading submissions | `GET /submissions`, `GET /submissions/:submission_ids` | others' submitter-only fields `null`; the models already declare them `Optional` | ✅ |
| Old fab-clientlib reading results or statuses | the three results `GET`s, `GET .../statuses`, without token | anonymous: own unpublished submission `[]`/404, statuses only the latest, without message | ❌ until the release with S-8 |
| fab-clientlib's own integration test (`test_containers_fab_rest_api.py::test_submission_roundtrip`) | reads results of its own unpublished submission | 404 in CI at 9861b0a | ✅ with S-8 |
| ai4realnet-orchestrators railway integration test (`test_containers_railway.py:221,229`, fab-clientlib 0.19.2) | reads results and statuses of its own unpublished submission | fails in CI at 9861b0a | ❌ S-9 |
| flatland3 integration tests | publish before reading (`test_containers_flatland_benchmarks.py:88`) | unchanged | ✅ in CI |
| FAB frontend | its OAuth interceptor sends the token to every API URL (`ts/frontend/src/main.ts:10`) | unchanged for the submitter and admins | ✅ `test-frontend`, `test-e2e` in CI |

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

✅ ~~**(Q-1) How do hidden fields look in the response?**~~ **Decided 2026-12-16:** a), `null` (chenkins).
- a) `null`: the keys stay, the shape of `SubmissionRow` stays (only `submission_data_url` becomes nullable); swagger
  marks them nullable; fab-clientlib already reads them as `Optional`.
- b) Left out: smaller responses, but `SubmissionRow` needs a second, reduced response type in `api-endpoints.ts` for
  the public `GET`s, and every reader must handle missing keys.

*Proposal:* a), simpler and the same for all five fields.

✅ ~~**(Q-2) How does the railway integration test read its own unpublished submission?** (S-9)~~ **Decided
2026-12-17:** a), pass the token per call; #761 is not marked breaking (chenkins).
- a) Pass the token per call (`_headers=...`): works with fab-clientlib 0.19.2 and later, keeps testing the
  submitter's view of an unpublished submission.
- b) Publish before reading, as the flatland3 tests do: no header, but no longer tests the unpublished case.

*Proposal:* a); and mark #761 as breaking for old fab-clientlib callers (§8.2) in its PR description.

None open.

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-16 | ✅ Fields and statuses as in issue #759 (chenkins): five fields for owner and admins only; other callers get the latest status of published submissions, without message. | The exposure verified on both live sites (§3). | REQ-1–REQ-3; breaking for anonymous API readers (§8.2). |
| 2026-12-16 | ✅ The UI shows "N/A" for a hidden or missing value, never `null` or an empty cell (chenkins, REQ-7). | A blank or `null` reads as an error. | The status message cell changes in S-3; #760 follows the rule. |
| 2026-12-17 | ✅ The railway integration test passes the token per call (`_headers`) when reading (Q-2 a), chenkins). | Works with fab-clientlib 0.19.2 and later, and keeps testing the submitter's view of an unpublished submission. | S-9 in ai4realnet-orchestrators, merged there before #761, since #761's CI checks out its `main`. |
| 2026-12-17 | ✅ #761 is not marked breaking (no `!`, no `BREAKING CHANGE:` footer), though old fab-clientlib callers lose access to their own unpublished submissions' results and status history (§8.2) (chenkins). | Only wanted if it bumps 0.21.0 to 0.22.0; with `bump-minor-pre-major: false` in `release-please-config.json` it would bump to 1.0.0. | The change shows as a fix in the changelog; §8.2 documents the impact and the migration. |
| 2026-12-16 | ✅ Hidden fields are `null`, not left out (Q-1, §4.3). | Keeps one `SubmissionRow` type for all callers; fab-clientlib already reads the fields as `Optional`. Leaving them out would need a second response type. | `submission_data_url` becomes nullable in `ts/common/interfaces.ts` (§8.2). |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

PR [#761](https://github.com/flatland-association/flatland-benchmarks/pull/761), based on `main` 02b3aa7. Code review
findings (F-1–F-5) were added on 2026-12-16, at 729a4b5; their line numbers refer to it. Fixed: ✅ fixed, ⏭️ taken
over by a follow-up (§1.4), `—` dropped, `⚠️` resolved on GitHub without a code change and without a reason; empty
is open. "resolved" in Source marks threads resolved and checkboxes ticked on GitHub; ❌ next to ✅ marks a finding
fixed in the code whose PR comment is not resolved yet.

| Fixed | ID | Source | Category | Severity | Finding | Commit message |
|---|---|---|---|---|---|---|
| ✅ | F-1 | code review | security | medium | `ts/backend/src/app/features/controller/results.controller.mts:98,189,372`: the results endpoints return the scores of an unpublished submission to anyone who knows its ID; they don't check `published` or the submitter, as `getSubmissionByUuid` and now the statuses do. Not changed by this PR (on `main` too); the IDs are random UUIDs, so it needs a leaked ID. Fixed in 5fc4cae (S-5). | fix(backend): return results of unpublished submissions only to the submitter and admins. |
| ✅ | F-2 | code review | performance | low | `ts/backend/src/app/features/controller/submission.controller.mts:39-42,48,1138`: `isSubmitterOrAdmin` checks the admin role once per row, so a list of 500 submissions makes 500 role checks and 500 debug log lines for anonymous callers. Check the role once per request and pass the result. Fixed in d65295e (S-4). | refactor(backend): check the admin role once per request when redacting submissions. |
| ✅ | F-3 | code review | test-coverage | low | `ts/backend/test/integration/submission.controller.spec.ts:364,389,612`: the `test.each` tests `return` when the submission wasn't created, so they pass silently instead of being skipped like the other tests. Use `test.for`, which passes the test context, and call `skip()`. Fixed in e6a84a0 (S-6). | test(backend): skip the caller tests when the test submission is missing, as the other tests do. |
| ✅ | F-4 | code review | docs | low | `ts/backend/src/app/features/controller/submission.controller.mts:1118`: the swagger of `GET /submissions/{submission_ids}/statuses` doesn't mark `message` as nullable, though it is `null` for other callers now (and for statuses posted without one). fab-clientlib's model already accepts `null` (`Optional`), so only the docs are off. Fixed in bf3eaa8 (S-7). | docs(backend): mark the status message nullable in the statuses API docs. |
| ✅ | F-6 | CI | compatibility | medium | `ts/backend/src/app/features/controller/results.controller.mts:33,135,333`: the results `GET`s declared no `security` in swagger, so fab-clientlib sends no token and its callers read their own unpublished submission's results as anonymous: `test-clientlib` fails with 404 (`test_containers_fab_rest_api.py:193`), and old clientlib versions break the same way (§8.2). Fixed in e719a52d (S-8) for the clientlib from this repo; the railway test on 0.19.2 is F-7. | fix(backend): let the clientlib send the token to the results and statuses GETs, so submitters read their unpublished submission's results. |
| ✅ | F-7 | CI | compatibility | medium | `ai4realnet-orchestrators/railway/integrationtests/test_containers_railway.py:221,229` (external repo): the railway test reads results and statuses of its own unpublished submission with fab-clientlib 0.19.2, which sends no token there; `test-ai4realnet-orchestrator-railway` fails at 9861b0a. Q-2 a), S-9; fixed in ai4realnet-orchestrators 527a7d7. | test(railway): pass the token when reading the submission's results and statuses, for unpublished submissions. |
| ✅ | F-5 | code review | style | low | `ts/backend/test/integration/submission.controller.spec.ts:40`: the test repeats the list of submitter-only fields instead of importing the controller's, so a field added to one list is missed by the other. Export the list and import it in the test. Fixed in d65295e (S-4). | refactor(backend): share the list of submitter-only fields between the controller and its tests. |

Issue references: the PR fixes #759 ("Fixes #759" in the PR body); no code or comment on the branch references it.

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

- **Submitter** (`submissions.submitted_by`, the Keycloak `sub` of who posted it): the owner of a submission. Not the
  orchestrator client that runs it.
- **Admin** (`Admin` in `resource_access[audience].roles`): may read and change every submission. Not every
  technical client.
- **Redact**: set a field to `null` in a response for callers who may not see it. Not deleting or changing stored
  data.
- **Published** (`submissions.published`): listed on leaderboards and readable by anyone. Not "scored".

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-1 | - | This plan. | docs | low | docs(plans): plan returning submitters' data and status messages only to the submitter and admins. | 1d324bd | - | - |
| ✅ S-2 | - | `redactSubmissions` in every handler returning submissions, `submission_data_url` nullable, swagger, integration tests per caller, `docs/ARCHITECTURE.md` access rows; breaking for anonymous readers (§8.2). | security | high | fix(backend): return submission data URLs, repositories and submitters only to the submitter and admins. | dbe9402 | S-1 | - |
| ✅ S-3 | - | Statuses by caller, "N/A" for a missing message (REQ-7), integration tests, `docs/ARCHITECTURE.md` row; breaking for anonymous readers (§8.2). | security | high | fix(backend): return the full status history only to the submitter and admins. | 729a4b5 | S-1 | - |
| ✅ S-4 | F-2, F-5 | Move the read rules into `submission-access.mts`, check the admin role once per request, import the field list in the tests. | refactor | low | refactor(backend): check the admin role once per request when redacting submissions. | d65295e | S-3 | - |
| ✅ S-5 | F-1 | Results of unpublished submissions only for the submitter and admins (§4.5), integration tests; breaking for non-admin readers of others' unpublished results (§8.2). | security | medium | fix(backend): return results of unpublished submissions only to the submitter and admins. | 5fc4cae | S-4 | - |
| ✅ S-6 | F-3 | `test.for` with `skip()` for the caller tests. | test-coverage | low | test(backend): skip the caller tests when the test submission is missing, as the other tests do. | e6a84a0 | S-4 | - |
| ✅ S-7 | F-4 | Status `message` nullable in the statuses API docs. | docs | low | docs(backend): mark the status message nullable in the statuses API docs. | bf3eaa8 | S-3 | - |
| ✅ S-8 | F-6 | Optional token (`security: [{}, oauth2]`) on the three results `GET`s; fab-clientlib regenerated: token on them and on the statuses `GET`, the submitter-only fields and the status message nullable; `submissions_submission_ids_statuses_post` returns `SubmissionsSubmissionIdsStatusesPost200Response` (same fields). | compatibility | medium | fix(backend): let the clientlib send the token to the results and statuses GETs, so submitters read their unpublished submission's results. | e719a52d | S-5 | - |
| ✅ S-9 | F-7 | In ai4realnet-orchestrators, branch `759-railway-test-token` (from `origin/main` 42d442a): the railway integration test passes the token when reading (Q-2 a)); merge there before #761 (its CI checks out `main`). | test-coverage | medium | test(railway): pass the token when reading the submission's results and statuses, for unpublished submissions. | ai4realnet-orchestrators 527a7d7 | - | - |

## 12. Change inventory

*Every file the change adds, modifies, renames or removes, and what stays unchanged on purpose.*

### 12.1 New files

*The files the change adds, and what each adds.*

| File | Adds |
|---|---|
| `docs/plans/redact-submission-fields.md` | This plan. |
| `ts/backend/src/app/features/controller/submission-access.mts` | `SUBMITTER_ONLY_FIELDS`, `isAdmin`, `isSubmitter`, `redactSubmissions`, `readableSubmissionIds` (§4.5). |

### 12.2 Modified files

*The files the change modifies, and what changes in each.*

| File | Changes |
|---|---|
| `ts/backend/src/app/features/controller/submission.controller.mts` | `redactSubmissions`, called in the five handlers; `getStubmissionStatuses` by caller; swagger JSDoc; `getSubmissionByUuid` uses the passed `auth`. |
| `ts/backend/src/app/features/controller/results.controller.mts` | `getSubmissionResults`, `getTestResults`, `getScenarioResults` use `readableSubmissionIds` and the `auth` passed by the base controller; swagger descriptions. |
| `ts/backend/test/integration/results.controller.spec.ts` | Results of an unpublished submission per caller. |
| `ts/common/interfaces.ts` | `SubmissionRow.submission_data_url: string \| null`. |
| `ts/backend/test/integration/submission.controller.spec.ts` | Tests for no user, other user, owner and admin, per endpoint. |
| `ts/frontend/src/app/views/submission/submission.view.html` | Status message cell: "N/A" instead of an empty cell. |
| `fab-clientlib/openapi.json`, `fab-clientlib/fab_clientlib/api/default_api.py`, `fab-clientlib/fab_clientlib/models/` (submission, statuses), `fab-clientlib/fab_clientlib/__init__.py`, `fab-clientlib/README.md`, `fab-clientlib/docs/` | Regenerated from the swagger (S-8); two new docs for `SubmissionsSubmissionIdsStatusesPost200Response`. |
| `docs/ARCHITECTURE.md` | "Setups" table: rows for reading submission details, status messages and results of unpublished submissions. |

Unchanged on purpose: the rest of the frontend (it reads only `submitted_by`, for its owner), the database schema, the
routes and their roles, the orchestrators' production code (§8.2). The railway integration test changes in the
external repo (S-9).
