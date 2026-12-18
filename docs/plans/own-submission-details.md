# Show submitters what they submitted, link it, and let them unpublish (#760)

> **Status:** plan of 2026-12-16, draft. Based on `759-redact-submission-fields` 9861b0a (PR
> [#761](https://github.com/flatland-association/flatland-benchmarks/pull/761), open, on `main` 02b3aa7). Issue
> [#760](https://github.com/flatland-association/flatland-benchmarks/issues/760) ("Own submissions: show the submitted
> data, link campaign/objective/KPI in "My submissions", and allow unpublishing", chenkins). Branch
> `760-own-submission-details`, PR [#762](https://github.com/flatland-association/flatland-benchmarks/pull/762). Open questions: none (§9.1).
>
> **Why:** after submitting, a submitter can't see what they submitted (data URL, repository, tags, KPI), can't get
> from "My submissions" to the campaign, objective or KPI, and can't take back a published submission. #761 makes the
> API return the submitted data only to the submitter, so the UI can show it to them.

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

> For the submitter's own submissions (`submitted_by` = the logged-in user […]):
>
> 1. "My submissions": a column "Submission data" with the submission data URL; "Submitted for" shows the KPI(s) too
>    […]; links to the campaign, the objective and the KPI pages from that column, besides the row's link to the
>    submission. This needs a per-cell link in `TableComponent` […].
> 2. Submission page, a "Submitted data" block for own submissions: submitted at, KPI(s) (linked to their pages),
>    submission data URL, code repository (if set), tags/track, published.
> 3. Status: keep the full status section for own submissions, published or not (as today).
> 4. Unpublish: an "Unpublish submission" button for own published submissions […]. Once the benchmark is closed,
>    i.e. its `deadline` has passed […], the button is disabled and greyed out, with a note, the same way "Submit
>    solution" is […]. The backend rejects unpublishing after the deadline too […]; admins may still unpublish […].
>    Benchmarks without a deadline […] stay open.
>
> Nomenclature follows the suite setup […]; "Track" vs. "Tags" as in `new-submission-modal.component.ts`'s
> `getTagsName()`.

Requirements:

- **REQ-1** "My submissions" has a "Submission data" column with the submission data URL.
- **REQ-2** "Submitted for" in "My submissions" reads `<suite> / <benchmark> / <test(s)>`, several tests
  comma-separated, each name linking to its page; clicking a name opens that page, not the submission.
- **REQ-3** The submission page shows the submitter a "Submitted data" block: submitted at, KPI(s) linked to their
  pages, submission data URL, code repository, tags/track, published. Other users don't see it.
- **REQ-4** The submitter sees the full status history of their submissions, published or not.
- **REQ-5** The submitter can unpublish an own published submission while its benchmark is open.
- **REQ-6** After the benchmark's deadline, "Unpublish submission" is disabled and greyed out with a note naming the
  deadline; admins keep it enabled.
- **REQ-7** The API rejects unpublishing after the deadline with 410 Gone, except for admins.
- **REQ-8** Labels follow the suite setup: "KPI" in `CAMPAIGN`, "Test" otherwise; "Track" in `COMPETITION`, "Tags"
  otherwise. A missing value shows as "N/A" (as in #761).
- **REQ-9** Publishing is closed by the deadline as unpublishing is: after it, the API answers 410 Gone and "Publish
  submission" is disabled with the same note, except for admins (Q-2 revisited, chenkins 2026-12-18).

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

| ID | Priority | Quality goal | Scenario |
|---|---|---|---|
| NFR-1 | 1 | Private by construction | ✅ code review
| NFR-2 | 2 | Consistent with "Submit solution" | ✅ same rule, note and timer as `SubmitSolutionComponent`

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| Issue author, maintainer | chenkins | Submitters see and manage their own submissions without asking an admin. |
| Submitters | FAB users | See what they submitted, find the KPI again, take back a published submission while the benchmark is open. |
| Admins | FAB admins | Can still unpublish after the deadline (e.g. to withdraw a faulty entry). |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| Breadcrumb back to the KPI from a submission. | Its own issue. | §3 | - | [#758](https://github.com/flatland-association/flatland-benchmarks/issues/758) |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | Builds on #761 | organisational | Without it the data URL is public anyway; this branch is based on #761's branch and is rebased once #761 is merged (§11.2). |
| C-2 | The table supports one link per row | technical | `TableRow.routerLink`; per-cell links must not trigger it (REQ-2). |
| C-3 | No i18n in the frontend | convention | Labels are English literals, as elsewhere. |
| C-4 | Frontend tests in Karma/Jasmine, backend in Vitest | convention | Tests are run in the Linux mirror (`$WS/cache/ts-mirror`). |

### 2.1 Limitations

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

- The deadline is judged by the browser's clock for the button and by the database's clock for the API, as for
  "Submit solution" (`isDeadlinePassed`'s docstring); around the deadline they can disagree, the backend decides.
- A submission for tests of several benchmarks can't exist; "Submitted for" assumes one benchmark per submission.

### 2.2 Assumptions

*What must hold for the design to be correct, but is not checked in code.*

Not checked in code; they hold by construction of the API (#761).

- `GET /submissions/:id` returns `submitted_by` only to the submitter and admins, so `ownSubmission` is false for
  everyone else and the "Submitted data" block stays hidden. An admin viewing someone else's submission is not its
  submitter, so the block stays hidden for admins too.
- A benchmark's `deadline` doesn't move back after it passed.

## 3. Context and scope (checked 2026-12-16 on `759-redact-submission-fields` 9861b0a)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

- `ts/frontend/src/app/views/my-submissions/my-submissions.view.ts`: columns Submission, Submitted for, Submitted,
  Track/Tags, Status, Score; "Submitted for" is `<suite> / <benchmark>`; the row links to the submission.
- `ts/frontend/src/app/components/table/table.component.{ts,html}`: `TableCell` is text, scorings or input;
  `TableRow.routerLink` on the `<tr>`; sorting and filtering read `cell.text`.
- `ts/frontend/src/app/views/submission/submission.view.{ts,html}`: heading, description, results, "Publish
  submission" (own, scored, unpublished), "Status" table. `ownSubmission` compares `submitted_by` with the user.
- `ts/frontend/src/app/components/submit-solution/`: the deadline note and the disabled button (`isDeadlinePassed`,
  `AuthService.isAdmin`, a timer that re-renders at the deadline).
- `ts/backend/src/app/features/controller/submission.controller.mts`: `patchSubmissionByUuid` lets the owner change
  `published` (`PATCHABLE_FIELDS`), refuses publishing restricted submissions; `isDeadlinePassed(benchmarkId)` and 410
  for late `POST`s.
- Status history: #761 already returns the full history to the submitter (REQ-4 needs no change).
- Before (mockups and live pages, from the issue):

  | Page | Before | Desired |
  |---|---|---|
  | "My submissions" | ![](own-submission-details/1-my-submissions-current.png) | ![](own-submission-details/2-my-submissions-desired.png) |
  | Submission, open objective | ![](own-submission-details/3-submission-current.png) | ![](own-submission-details/4-submission-desired.png) |
  | Submission, closed benchmark | ![](own-submission-details/5-closed-current.png) | ![](own-submission-details/6-closed-desired.png) |

Scope: the table, "My submissions", the submission page, and the `PATCH` handler's deadline check. No schema or API
shape change.

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| NFR-1 | other users never see the data URL | render the block only for `ownSubmission`; the API hides the fields anyway | ✅ code review
| NFR-2 | unpublish behaves like "Submit solution" | the same `isDeadlinePassed` rule, note and admin exemption; backend check next to the `POST` one | ✅ same rule, note and timer as `SubmitSolutionComponent`

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 The backend decides, the UI explains.** The API refuses late publishing and unpublishing; the button only
  mirrors it. (NFR-2)
- **DP-2 Show own data only to the owner.** Both by the API (#761) and by rendering the block only for
  `ownSubmission`. (NFR-1)
- **DP-3 Small presentational components with inputs.** The "Submitted data" block and the publish/unpublish button are
  components fed by the submission page, so they are testable without the page's resource loading. (Q-3)
- **DP-4 Text stays the cell's value.** A cell with links keeps its `text` for sorting and filtering; links are only
  how it is shown. (Q-1)

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| Deadline rule | `isDeadlinePassed` (`ts/common/utility-functions.ts`) in the UI, `SubmissionController.isDeadlinePassed` in the API | a second rule |
| Admin exemption | `AuthService.isAdmin` (UI), `authorization(..., ['Admin'])` (API) | a new role |
| Note and button style | "Submit solution"'s note and `disabled:` classes | a new style |
| Publishing, unpublishing | `PATCH /submissions/:id` with `published` | a new endpoint |
| Labels per setup | `getTagsName()`'s rule ("Track" in `COMPETITION`) | a nomenclature service |
| Test names | `ResourceService` `/definitions/tests/:test_ids` (cached) | a joined API response |

Not new on purpose: no new endpoint, no schema change, no change to the status section, no generic "deadline button"
component (Q-4): the two buttons share only the timer (`DeadlineTimer`, F-4).

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

Screenshots: the issue's mockups (§3) are the before and desired state; after screenshots need a running stack with
a logged-in user and are taken in review. Checked on 2026-12-16 in the Linux mirror: frontend tests 70 of 70, production build
and `ng lint`; backend `check`, integration tests 148 of 151 against a local PostgreSQL (the 3 failures need
RabbitMQ). With F-1–F-4 fixed (2026-12-16): frontend tests 78 of 78, production build, `ng lint`; backend `check`,
integration tests 149 of 152 (same 3 RabbitMQ failures). Mutation checks: showing "Submitted data" to everyone fails
the page spec; dropping the `published` condition fails the new integration test. With REQ-9 (2026-12-18): frontend
tests 107 of 107, `ng lint`; backend `check`, unit tests 112 of 112, integration tests 160 of 161 against a local
PostgreSQL and RabbitMQ (the failure, "should allow posting new results", answers 409 for results left in the local
database by earlier runs; not touched by this PR).

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | "Submission data" column | `my-submissions.view.spec.ts`: the row's cell holds the URL | ✅ spec | 2 |
| REQ-2 | "Submitted for" with links | `table.component.spec.ts`: a cell with links renders one link per name, a click on one doesn't navigate the row; `my-submissions.view.spec.ts`: text and link targets | ✅ specs (links, separators, no row navigation, filter by text) | 2 |
| REQ-3 | "Submitted data" block | `submitted-data.component.spec.ts`: fields, "N/A", test links; the page renders it only for `ownSubmission` (code review) | ✅ spec; page renders it for `ownSubmission` only | 4 |
| REQ-4 | Full status history | #761's integration tests (owner: full history) | ✅ #761's tests | - |
| REQ-5 | Unpublish while open | `unpublish-submission.component.spec.ts`: enabled before the deadline and without one; integration test: owner unpublishes | ✅ spec; integration test | 4 |
| REQ-6 | Disabled after the deadline | `unpublish-submission.component.spec.ts`: disabled with note for non-admins, enabled with admin note | ✅ spec (incl. the deadline passing while open) | 6 |
| REQ-7 | API rejects late unpublishing | integration tests: 410 for the owner after the deadline, OK for an admin, publishing still OK | ✅ 4 integration tests; the 410 test fails with the check removed | - |
| REQ-8 | Labels per setup, "N/A" | `submitted-data.component.spec.ts` for `CAMPAIGN` and `COMPETITION` | ✅ spec | - |
| REQ-9 | Publishing closed by the deadline | integration tests: 410 for the owner, OK for an admin; `publish-submission.component.spec.ts` for both states; `submission.view.spec.ts`: publish on click | ✅ 2 integration tests; specs | - |
| NFR-1 | Private by construction | block only for `ownSubmission`; #761's redaction tests | ✅ code review | - |
| NFR-2 | Like "Submit solution" | same rule and note; backend tests as for `POST` | ✅ same rule, note and timer as `SubmitSolutionComponent` | - |

### 4.3 "My submissions" and table links (REQ-1, REQ-2; Q-1)

- `TableCell`'s text variant gets an optional `links: { text: string; routerLink: string[] }[]`. The cell shows the
  links joined by " / " (or ", " between tests, as given by the caller: each link carries its own `separator`
  before it); `text` stays the value for sorting and filtering. A link's click calls `stopPropagation()`, so the
  row's `routerLink` doesn't fire.
- `MySubmissionsView` loads the tests (`/definitions/tests/:test_ids`) with the benchmarks and suites and builds
  "Submitted for" as suite / benchmark / tests, each linked: `/suites/<suite>`, `/suites/<suite>/<benchmark>`,
  `/suites/<suite>/<benchmark>/tests/<test>`. A new column "Submission data" holds `submission_data_url`
  (filterable, sortable as text).

### 4.4 "Submitted data" on the submission page (REQ-3, REQ-4, REQ-8; Q-3)

- `SubmittedDataComponent` (inputs: `suite`, `benchmark`, `submission`, `tests`) renders a definition list:
  "Submitted" (date as in "My submissions"), "KPI"/"Test" (linked names), "Submission data", "Code repository",
  "Track"/"Tags", "Published" ("yes"/"no"); a missing value is "N/A".
- `SubmissionView` loads the submission's tests and renders the component only when `ownSubmission`.
- The status section stays as it is: #761 returns the full history to the submitter (REQ-4).

### 4.5 Publishing and unpublishing (REQ-5–REQ-7, REQ-9; Q-2, Q-4)

- Backend: in `patchSubmissionByUuid`, when the body sets `published` and the caller isn't an admin, any of the
  submissions whose benchmark's deadline passed and whose `published` differs from the new value makes the request
  fail with 410 Gone ("Submission deadline has passed."), as for late `POST`s.
- Frontend: `PublishSubmissionComponent` (inputs `benchmark` and `published`, output `publishedChange` with the new
  value), shown for own published submissions ("Unpublish submission") and own scored unpublished ones ("Publish
  submission"). After the deadline it shows "The submission deadline passed on `<date>` UTC." plus "As an admin, you
  can still (un)publish." or "Submissions can no longer be (un)published.", and disables the button for non-admins;
  it re-renders when the deadline passes, through the `DeadlineTimer` it shares with `SubmitSolutionComponent` (F-4).
  It replaces S-5's `UnpublishSubmissionComponent` and the page's own publish button; `data-btn-publish` and
  `data-btn-unpublish` stay.
- Setting the value a submission already has stays allowed after the deadline (a no-op, F-2).
- `SubmissionView.setPublished()` patches `published` with the emitted value.

## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 Own submission pages

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

```mermaid
flowchart LR
  MS["MySubmissionsView 🟨"] --> T["TableComponent 🟨<br/>per-cell links"]
  SV["SubmissionView 🟨"] --> SD["SubmittedDataComponent 🟩"]
  SV --> UP["PublishSubmissionComponent 🟩"]
  SV --> SS["Status table ⬜"]
  UP -. "same rule" .-> SUB["SubmitSolutionComponent ⬜"]
  SV --> API["PATCH /submissions/:id 🟨<br/>410 after deadline"]
```

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); 🟩 added, 🟨 modified, ⬜ unchanged.

**Motivation:** the page and the list load the data; small components render it, so they can be tested with inputs
alone (DP-3). The API keeps the deadline rule (DP-1).

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| `TableComponent` | Shows rows of cells with sorting, filtering and a link per row. Not for loading data. | 🟨 modified: a cell can link each of its names to its own page. |
| `MySubmissionsView` | Lists the user's own submissions. Not for other users' submissions. | 🟨 modified: shows the data URL and the KPI, and links campaign, objective and KPI. |
| `SubmittedDataComponent` | Shows what the submitter entered in "Submit solution". Not for results or statuses. | 🟩 added: submitters see their data URL, repository, tags and KPI on the submission page. |
| `PublishSubmissionComponent` | The "Publish submission" / "Unpublish submission" button with its deadline note. Not the gate: the API decides. | 🟩 added: submitters can take back a published submission while the benchmark is open; neither after it. |
| `SubmissionView` | Shows one submission. Not for editing it beyond publishing. | 🟨 modified: shows the two components above for own submissions. |
| `SubmissionController` `PATCH` | Changes a submission's name, tags, publication. Not for results. | 🟨 modified: publishing and unpublishing after the deadline are refused, except for admins. |

**Important interfaces:** `PATCH /submissions/:submission_ids` answers 410 Gone for a change of `published` after
the deadline (non-admins).

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `759-redact-submission-fields` 9861b0a. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | Per-cell links in `TableComponent`, next to the row link, with the cell text kept for sorting and filtering. | §4.3, Q-1 |
| PAT-2 | Publishing and unpublishing are closed by the benchmark deadline, as submitting is. | §4.5, Q-2 |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

For non-admin clients that publish or unpublish after a benchmark's deadline: `PATCH /submissions/:id` with a
changed `published` now answers 410 Gone. Known callers: the frontend (it disables the button then), and clients
that publish through fab-clientlib (e.g. `ai4realnet-orchestrators`' `railway/test_submission.py`, the clientlib's
own container test): none of their benchmarks has a deadline in the seed data. Compatibility deliberately not kept:
closed leaderboards must stay as they are. S-4, S-10.

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

✅ ~~**(Q-1) How does a cell link several names?**~~ **Decided 2026-12-16:** a) (proposal taken for the
implementation, chenkins reviews).
- a) A text cell with an optional list of links, each with its separator; `text` stays for sorting and filtering.
- b) Separate columns for campaign, objective and KPI, each a single-link cell: more columns, a wide table.

✅ ~~**(Q-2) Is publishing also closed by the deadline?**~~ **Decided 2026-12-16:** a) (proposal taken, chenkins
reviews).
- a) No, only unpublishing, as the issue asks; publishing after the deadline stays possible (follow-up in §1.4).
- b) Both: no new entries on a closed leaderboard; changes today's behaviour beyond the issue.
- (Q-2) revisited 2026-12-18: b), chenkins: "admins yes, users no" for publishing too, in this PR (REQ-9, S-10,
  S-11). The follow-up is dropped from §1.4.

✅ ~~**(Q-3) Where do the "Submitted data" block and the unpublish button live?**~~ **Decided 2026-12-16:** a)
(proposal taken, chenkins reviews).
- a) Two small components fed by `SubmissionView`, testable with inputs.
- b) Inline in `SubmissionView`: fewer files, but the page has no spec and loads its data itself.

✅ ~~**(Q-4) One generic "deadline button" for "Submit solution" and "Unpublish submission"?**~~ **Decided
2026-12-16:** b) (proposal taken, chenkins reviews).
- a) Generalise `SubmitSolutionComponent` with inputs for label and texts.
- b) A second component with the same rule: two uses, different texts and actions; generalise at a third.
- (Q-4) revisited 2026-12-16: F-4 found the deadline timer repeated in both components; chenkins asked to fix it. The
  two buttons stay separate components (b), but share the timer as `DeadlineTimer`.

None open.

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-16 | ✅ Per-cell links as a link list in text cells (Q-1, §4.3). | Keeps one "Submitted for" column, sorting and filtering by text. | `TableCell` gains `links`; PAT-1. |
| 2026-12-16 | ✅ Only unpublishing is closed by the deadline (Q-2, §4.5). | The issue's scope; publishing after the deadline is a separate decision. | ~~Follow-up in §1.4~~; PAT-2. Replaced on 2026-12-18 (Q-2 revisited). |
| 2026-12-16 | ✅ Two presentational components (Q-3, §4.4, §4.5). | Testable without the page's loading. | Two new components with specs. |
| 2026-12-16 | ✅ No generic deadline button yet (Q-4). | Two uses with different texts; KISS. | ~~The deadline timer is repeated once.~~ Replaced by the next row (2026-12-16). |
| 2026-12-16 | ✅ The two buttons share the deadline timer (Q-4 revisited, F-4). | A fix to the timer was easily missed in one of two copies; the buttons' texts and actions still differ. | `DeadlineTimer` in `features/deadline/`; `SubmitSolutionComponent` changes, without a change in behaviour. |
| 2026-12-18 | ✅ Publishing is closed by the deadline too, except for admins (Q-2 revisited, REQ-9). | chenkins: "admins yes, users no", in this PR; no new entries on a closed leaderboard. | S-10 (API), S-11 (one publish/unpublish component); §8.2 grows; the §1.4 follow-up is dropped. |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

PR [#762](https://github.com/flatland-association/flatland-benchmarks/pull/762), no review comments yet; the branch is based on `main` a3812ac (#761 merged). Code review findings (F-1–F-4) were added on 2026-12-16, at a9cc70b;
their line numbers refer to it. Fixed: ✅ fixed, ⏭️ taken over by a follow-up, — dropped; empty means open.

| Fixed | ID | Source | Category | Severity | Finding | Commit message |
|---|---|---|---|---|---|---|
| ✅ | F-1 | code review | test-coverage | medium | `ts/frontend/src/app/views/submission/submission.view.ts:79,112,120`, `submission.view.html:24-33`: `SubmissionView` has no spec. Nothing tests that "Submitted data" and "Unpublish submission" show only on own submissions, that the tests are loaded only for them, or that the button patches `published: false`. A regression showing the block on others' pages, or unpublishing the wrong way, passes CI (the e2e test only publishes). Add `submission.view.spec.ts` with own and foreign submissions. Fixed in 7a74dc8 (S-6). | test(frontend): cover the submitted data and unpublishing on the submission page. |
| ✅ | F-2 | code review | bug | low | `ts/backend/src/app/features/controller/submission.controller.mts:913-917`: after the deadline, a non-admin PATCH with `published: false` answers 410 also when the submission is already unpublished, so a no-op fails, and with it a PATCH that changes the tags too. Refuse only submissions that are still published (`AND submissions.published` in the query), and add an integration test. Fixed in 4e13c83 (S-7). | fix(backend): refuse late unpublishing only for submissions that are still published. |
| ✅ | F-3 | code review | style | low | `ts/frontend/src/app/views/my-submissions/my-submissions.view.ts:80,82`: `?? 'N/A'` leaves an empty data URL or empty tags as an empty cell, while "Submitted data" (`submitted-data.component.html`) shows "N/A" for them (`\|\|`). Use `\|\| 'N/A'` in both places, as REQ-8 asks. Fixed in 1c8da4d (S-8). | fix(frontend): show "N/A" for an empty submission data URL or empty tags in "My submissions". |
| ✅ | F-4 | code review | design | low | `ts/frontend/src/app/components/unpublish-submission/unpublish-submission.component.ts:9-64`: repeats `SubmitSolutionComponent`'s deadline getter, `MAX_TIMEOUT_MS`, note ID and timer (`submit-solution.component.ts:9-64`). A fix to one (e.g. the timer) is easily missed in the other. Extract the timer into a shared helper (e.g. `deadline-timer.ts`) used by both. This reverses Q-4. Fixed in a2aa294 (S-9); Q-4 revisited (§9.1). | refactor(frontend): share the deadline timer of "Submit solution" and "Unpublish submission". |

Issue references: PR #762 closes #760; no code or TODO references #760.

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

- **Own submission** (`ownSubmission`, `submitted_by` = the user's `sub`): a submission the logged-in user made. Not
  one an admin may see.
- **Submitted data**: what was entered in "Submit solution": data URL, code repository, tags, tests. Not results.
- **Deadline** (`benchmarks.deadline`): after it, the benchmark is closed for new submissions and unpublishing. Not
  the end of evaluation.
- **Suite / benchmark / test** (`suites`, `benchmarks`, `tests`): "Validation Campaign / Evaluation Objective / KPI" in
  `CAMPAIGN`, "Competition / Round / Test" in `COMPETITION`.

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-1 | - | This plan, with the issue's mockups. | docs | low | docs(plans): plan showing submitters their submitted data, links and unpublishing. | e843324 | - | - |
| ✅ S-2 | - | Per-cell links in the table; "My submissions" with KPI, links and "Submission data"; specs. | feature | medium | feat(frontend): show the submission data URL and link campaign, objective and KPI in "My submissions". | 44caaff | S-1 | - |
| ✅ S-3 | - | `SubmittedDataComponent` on own submission pages; spec. | feature | medium | feat(frontend): show submitters what they submitted on the submission page. | 83ee959 | S-1 | - |
| ✅ S-4 | - | Refuse unpublishing after the deadline for non-admins; integration tests; breaking for late unpublishing (§8.2). | feature | medium | feat(backend): refuse unpublishing a submission after its benchmark's deadline, except for admins. | d62518b | S-1 | - |
| ✅ S-5 | - | `UnpublishSubmissionComponent` on own published submissions; spec; user guide. | feature | medium | feat(frontend): let submitters unpublish their submission while the benchmark is open. | a9cc70b | S-4 | - |
| ✅ S-6 | F-1 | Spec for `SubmissionView`: own vs. foreign submission, unpublish patch. | test-coverage | medium | test(frontend): cover the submitted data and unpublishing on the submission page. | 7a74dc8 | S-5 | - |
| ✅ S-7 | F-2 | Late unpublishing refused only for still-published submissions; integration test. | bug | low | fix(backend): refuse late unpublishing only for submissions that are still published. | 4e13c83 | S-4 | - |
| ✅ S-8 | F-3 | "N/A" for empty data URL and tags in "My submissions". | style | low | fix(frontend): show "N/A" for an empty submission data URL or empty tags in "My submissions". | 1c8da4d | S-2 | - |
| ✅ S-9 | F-4 | Shared deadline timer for both buttons. | design | low | refactor(frontend): share the deadline timer of "Submit solution" and "Unpublish submission". | a2aa294 | S-5 | - |
| ✅ S-10 | - | Refuse publishing after the deadline for non-admins (a change of `published` either way); integration tests; breaking for late publishing (§8.2). | feature | medium | feat(backend): refuse publishing a submission after its benchmark's deadline, except for admins. | 17e4e29 | S-7 | - |
| ✅ S-11 | - | `UnpublishSubmissionComponent` becomes `PublishSubmissionComponent` for both directions, replacing the page's own publish button; specs; user guide. | feature | medium | feat(frontend): disable "Publish submission" after the benchmark's deadline, as "Unpublish submission". | 84571bc | S-9, S-10 | - |

### 11.2 Rebase and merge

*How the branch is rebased or merged when it builds on other open PRs, and the known conflicts.*

- Chain: `main` ← #761 (`759-redact-submission-fields`) ← this branch.
- Once #761 is merged: `git rebase --onto origin/main 9861b0a 760-own-submission-details`. Known overlap:
  `submission.controller.mts` and its spec (#761 changed other handlers; this branch only `patchSubmissionByUuid` and
  the deadline tests).

## 12. Change inventory

*Every file the change adds, modifies, renames or removes, and what stays unchanged on purpose.*

### 12.1 New files

*The files the change adds, and what each adds.*

| File | Adds |
|---|---|
| `docs/plans/own-submission-details.md`, `docs/plans/own-submission-details/*.png` | This plan and the issue's mockups. |
| `ts/frontend/src/app/components/table/table.component.spec.ts` | Per-cell links. |
| `ts/frontend/src/app/views/my-submissions/my-submissions.view.spec.ts` | "Submitted for" and "Submission data". |
| `ts/frontend/src/app/components/submitted-data/submitted-data.component.{ts,html,spec.ts}` | The "Submitted data" block. |
| `ts/frontend/src/app/components/publish-submission/publish-submission.component.{ts,html,spec.ts}` | The publish/unpublish button and its deadline note (S-5 added it as `unpublish-submission`, S-11 renames it). |
| `ts/frontend/src/app/features/deadline/deadline-timer{,.spec}.ts` | The timer both buttons use to re-render when the deadline passes (F-4). |
| `ts/frontend/src/app/views/submission/submission.view.spec.ts` | The page: own vs. other users' submissions, unpublishing (F-1), publishing (S-11). |

### 12.2 Modified files

*The files the change modifies, and what changes in each.*

| File | Changes |
|---|---|
| `ts/frontend/src/app/components/table/table.component.{ts,html}` | `TableCell` text variant with `links`; links with `stopPropagation`. |
| `ts/frontend/src/app/views/my-submissions/my-submissions.view.ts` | Tests loaded; "Submitted for" links; "Submission data" column; "N/A" for empty values (F-3). |
| `ts/frontend/src/app/components/submit-solution/submit-solution.component.ts` | Uses `DeadlineTimer` instead of its own timer (F-4). |
| `ts/frontend/src/app/views/submission/submission.view.{ts,html}` | Loads the tests; renders the two components for own submissions; `setPublished()`. |
| `ts/backend/src/app/features/controller/submission.controller.mts` | `patchSubmissionByUuid`: 410 for a late change of `published` by non-admins; swagger. |
| `ts/backend/test/integration/submission.controller.spec.ts` | Publishing and unpublishing around the deadline. |
| `ts/frontend/src/app/features/deadline/deadline-timer.ts` | Doc comment names "Publish/Unpublish submission" (S-11). |
| `docs/USER_GUIDE.md` | Participants: see own submitted data, publish and unpublish until the deadline. |

Unchanged on purpose: the status section, `SubmitSolutionComponent`'s behaviour, the API's response shapes, the schema.
