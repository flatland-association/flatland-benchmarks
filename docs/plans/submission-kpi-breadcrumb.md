# Link a submission to its KPI page: crumb and results table (#758)

> **Status:** plan of 2026-12-16, built and committed by 2026-12-17 (`003b22f4`, `53beaf3a`). Based on `main` `4185850d` (moved on 2026-12-17 from
> `02b3aa70`; #756 and #761 came in, none of their files overlaps this change). Issue
> [#758](https://github.com/flatland-association/flatland-benchmarks/issues/758) ("Submission page has no way back to
> its KPI (test): add a breadcrumb"). Branch `fix/758-submission-kpi-breadcrumb`, PR [#769](https://github.com/flatland-association/flatland-benchmarks/pull/769). Open questions: none. Revised 2026-12-17: pages and API
> checked against the results access goal (§3, DP-7, §5.1).
>
> **Why:** a user who opens a submission from "My submissions" has no way to the KPI the submission was made for: the
> breadcrumbs end in Validation Campaign / Evaluation Objective / submission, and the results table's KPI rows are not
> links. On the submission scenario page, the KPI crumb leads back to the submission instead of the KPI.

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

> On a submission page there is no link to the KPI (test) the submission was made for. The breadcrumbs show only
> Validation Campaign / Evaluation Objective / submission. […]
>
> 1. Link each KPI row of the submission's results table to its KPI page (`/suites/:suite_id/:benchmark_id/tests/:test_id`).
> 2. On the submission page, show a KPI crumb when the submission has exactly one test (`submission.test_ids`), as for
>    `CAMPAIGN` single-KPI submissions: Validation Campaign / Evaluation Objective / KPI / submission. This needs
>    `BreadcrumbsComponent` to support a crumb whose link is not a prefix of the current URL […].
> 3. Let the KPI crumb on the scenario results page link to the KPI page instead of the redirect to the submission.
>
> Acceptance: from a submission opened via "My submissions", the KPI page is one click away (crumb or results table).
> The KPI crumb on the scenario results page opens the KPI page. Submissions with several tests still show their
> crumbs without a KPI crumb, and each KPI row links to its page.

Requirements:

- **REQ-1** Each KPI row of the submission's results table links to its KPI page.
- **REQ-2** The submission page of a `CAMPAIGN` submission (exactly one test) shows the crumbs Validation Campaign /
  Evaluation Objective / KPI / submission; the KPI crumb opens the KPI page.
- **REQ-3** The KPI crumb on the submission scenario page opens the KPI page. Narrowed 2026-12-16 in review to
  `CAMPAIGN`, where the KPI crumb now sits before the submission (REQ-5): in the other setups the test crumb sits under
  the submission and keeps linking within it, as on `main` (no new drill-down outside `DEFAULT`).
- **REQ-4** A submission made for the whole benchmark shows no test crumb (its crumbs stay as they are): a
  `COMPETITION` submission such as ecml2026's (all tests of the round), also when the round has only one test, and a
  `DEFAULT` submission, also when only one test was selected. Added 2026-12-16 in review: submissions with several
  tests are the ecml2026 case, not an AI4REALNET one.
- **REQ-5** The submission scenario page shows the KPI (test) exactly once. In `CAMPAIGN` (AI4REALNET), before the
  submission, as on the submission page: Validation Campaign / Evaluation Objective / KPI / submission / scenario. In
  the other setups (fab: ecml2026's `COMPETITION`, `DEFAULT`), unchanged, under the submission: Suite / Round
  (Benchmark) / submission / Test / scenario, also when the round (benchmark) or the submission has only one test.
  Added 2026-12-16 in review.

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

| ID | Priority | Quality goal | Scenario |
|---|---|---|---|
| NFR-1 | 1 | URLs stay as they are | A bookmarked submission or scenario URL, and the old KPI crumb target `…/submissions/:submission_id/:test_id`, open the same page as before. |
| NFR-2 | 2 | No extra requests | The KPI crumb reuses the submission and test the page loads anyway (`ResourceService` cache); opening a submission sends no additional request. |

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| Issue author, reviewer | Christian Eichenberger | The KPI page is one click away from every submission. |
| Users of the AI4REALNET campaign hub | - | Find their way from a submission (e.g. from "My submissions") to its KPI and its other submissions. |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| Short scenario names in the AI4REALNET definitions: no KPI description and no literal `<br/>` in scenario names (`cards_importer.py`, `gen_sql_scenario`), shipped as a new data migration. | Data, not frontend; needs a data migration. Proposed in the issue's comment as possibly its own issue. | Issue comment ("Also seen") | - | - |
| Results access per setup (the goal in §3): the backend restricts posting and reading results as the goal says, the fab and ai4realnet service accounts get `Admin`, and the pages follow (§5.1, "Access per page"): in `COMPETITION` no manual scoring, the test and submission scenario pages redirect for non-admins, and `Admin` sees the results table; in `CAMPAIGN`/`DEFAULT` manual scoring for owner and `Admin`. | Not part of the issue; a backend access-control fix of `main`, which this PR neither causes nor worsens: it adds no link to results a reader may not see under the goal (DP-7). | §5.1, review of the screenshots | - | [#768](https://github.com/flatland-association/flatland-benchmarks/issues/768); the submitter-only fields, status messages and others' unpublished results: [#759](https://github.com/flatland-association/flatland-benchmarks/issues/759), fixed by [#761](https://github.com/flatland-association/flatland-benchmarks/pull/761) |
| "My submissions": links per cell. Its "Submitted for" column shows Suite / Benchmark as plain text, and in `CAMPAIGN` not the KPI; link the suite and the benchmark to their pages, and in `CAMPAIGN` add the KPI linking to its page; a click elsewhere in the row still opens the submission. | `TableComponent` links whole rows only (`TableRow.routerLink`), so links inside a cell need a new cell kind; the issue's acceptance (the KPI one click away from a submission opened there) is met by the submission page's KPI crumb. | Review (2026-12-16) | - | [#760](https://github.com/flatland-association/flatland-benchmarks/issues/760), built in [#762](https://github.com/flatland-association/flatland-benchmarks/pull/762) |
| The end-to-end test goes from the published submission to its KPI through the new crumb, instead of the Evaluation Objective. | Cypress needs the Docker stack, which can't run in the sandbox; the unit tests cover the links. | §4.2 | - | - |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | Frontend only | Technical | `SubmissionRow.test_ids` and `GET /submissions/:submission_ids` already give the submission's tests; no backend or API change is needed. |
| C-2 | URLs of existing pages stay | Technical | Links in e-mails, bookmarks and the e2e test use today's submission and scenario URLs (NFR-1). |
| C-3 | Repo conventions | Convention | `CLAUDE.md`: Conventional Commits, tests co-located as `*.spec.ts`. |

### 2.1 Limitations

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

- Outside `CAMPAIGN` there is no test crumb on the submission page, also for a `DEFAULT` submission of one selected
  test (REQ-4). Its tests are reached through the results table; `COMPETITION` pages show no results table, there the
  way is the round's page. No `TODO`.
- Outside `CAMPAIGN`, the test crumb under the submission still links to `…/submissions/:submission_id/:test_id`,
  which redirects to the submission page: there is no page of one submission's results for one test, in any setup
  (the backend's `GET /results/submissions/:submission_id/tests/:test_ids` exists, but no page reads it). In
  `COMPETITION` the submission page hides the detailed results on purpose (`f23d8783` "Hide detailed results in
  COMPETITION setup"): under the access goal (§3) only `Admin` sees them there. A page of one submission's results for
  one test is not built (decided 2026-12-16). No `TODO`.
- The KPI rows show no link styling, only the pointer cursor, as the scenario rows already do (`TableComponent`). No
  `TODO`.

### 2.2 Assumptions

Not checked in code; they hold by construction of the routes in `app.routes.ts`.

- Every route that uses `Breadcrumb.test`, `Breadcrumb.campaignTest` or `Breadcrumb.testUnderSubmission` has the
  params `suite_id` and `benchmark_id`, and the latter two also `submission_id`.
- A `CAMPAIGN` submission has exactly one test, and only `CAMPAIGN` submissions are made for one KPI:
  `NewSubmissionModalComponent.submit()` sends one test in `CAMPAIGN`, all of the benchmark's tests in `COMPETITION`
  and the selected ones in `DEFAULT`. Submissions posted through the API (e.g. by an orchestrator) follow the same
  convention; the backend doesn't check it. Checked 2026-12-16 in the seed data (`ts/backend/src/migration/data/`):
  every `CAMPAIGN` submission has one test (`V3.2`, the 14 of `V4.1`), while the `CAMPAIGN` objectives have 5 to 24
  KPIs each; the one `COMPETITION` submission (`V18.7`) has one test, as its dev round (`V13.6`) has only one.
- A submission's tests belong to the benchmark in its URL (the submission's `benchmark_id`), so
  `/suites/:suite_id/:benchmark_id/tests/:test_id` is its KPI's page.

## 3. Context and scope (checked 2026-12-16 on `main` `02b3aa70`, rechecked 2026-12-17 on `4185850d`)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

- `ts/frontend/src/app/app.routes.ts`: the submission route `suites/:suite_id/:benchmark_id/submissions/:submission_id`
  has the crumbs `[suite, benchmark, HIDDEN, submission]` (one per URL segment; `HIDDEN` hides the `submissions`
  segment). The scenario route `…/submissions/:submission_id/:test_id/:scenario_id` has
  `[suite, benchmark, HIDDEN, submission, test, scenario]`; `…/submissions/:submission_id/:test_id` redirects to the
  submission.
- `components/breadcrumbs/breadcrumbs.component.ts`: `BreadcrumbsComponent` builds one crumb per URL segment. A
  resolver (`breadcrumbNameResolvers`, keyed by the `Breadcrumb` symbols) gets only the segment and returns a label or
  `null`; the link is always the URL up to that segment. So the KPI crumb on the submission scenario page links to
  `…/submissions/:submission_id/:test_id`, i.e. back to the submission, and the submission page, whose URL has no
  test, can't show a KPI crumb.
- `components/submission-results/submission-results.component.ts`: `SubmissionResultsComponent.buildBoard()` makes
  one row per test (no `routerLink`) and one per scenario (linking to the scenario results).
- Links to a submission (`test-overview`, `benchmark-overview`, `my-submissions`) carry no test ID; they stay as they
  are.
- `ResourceService.load` caches resources by endpoint and ID; `SubmissionView` loads the suite and the submission,
  and `SubmissionResultsComponent` the tests.
- The setups name the levels differently (Nomenclature table in the root `README.md`): `suite` / `benchmark` /
  `test` / `scenario` is Validation Campaign / Evaluation Objective / KPI / Scenario in `CAMPAIGN` (AI4REALNET),
  Competition / Round / Test / Scenario in `COMPETITION` (ecml2026 on fab.flatland.cloud) and Suite / Benchmark /
  Test / Scenario in `DEFAULT`.
- `NewSubmissionModalComponent.submit()` decides the submission's tests by the suite's setup: one KPI in `CAMPAIGN`,
  all tests of the round in `COMPETITION` (ecml2026: one round, "Test 0" to "Test 6"), the selected tests in
  `DEFAULT`. The dev seed `V18.7__competition_submissions.sql` has an ecml2026 submission with one test, as the dev
  data keeps only one test of the round. `submission-results.component.html` shows the results table only in
  `DEFAULT` and `CAMPAIGN`.

- **Results access goal** (decided 2026-12-17 in review; the fix is a follow-up, §1.4, [#768](https://github.com/flatland-association/flatland-benchmarks/issues/768), where statuses, the submission's owner-only fields and the role rules
  are added). Who may post and read results, per setup:

  | Setup | Post results and statuses | Read results |
  |---|---|---|
  | `COMPETITION` | `Admin` only | `Admin`: all levels of every submission. Others: the benchmark level (round score) of their own and of published submissions. |
  | `CAMPAIGN`, `DEFAULT` | `Admin`; the owner only for `OFFLINE` tests and manually scored `INTERACTIVE` fields | `Admin`: everything. Others: all levels (benchmark, test, scenario) of their own and of published submissions. |

  Service accounts (fab, ai4realnet) post for submissions they don't own, so they get `Admin`; `Admin` implies `User`. On `main`
  `4185850d`: `GET /submissions/:submission_ids` returns published and own submissions only, also to admins
  (`submission.controller.mts:753`); the leaderboards and campaign overviews count published submissions only
  (`aggregator-service.mts:110-180`); since #761 the per-submission results endpoints answer only for published, own
  or (for admins) any submission (`readableSubmissionIds`, `submission-access.mts`). Still open (#768): the scenario
  results are not slimmed in `COMPETITION` (`results.controller.mts:387`), and any `User` can post results for any
  submission (`:21`).

Before, on a single-KPI submission (mock data modelled on the issue's example):

![submission page before](submission-kpi-breadcrumb/campaign-4-submission-before.png)

Scope: the change touches `BreadcrumbsComponent`, the submission and scenario routes' crumbs and the results table's
test rows. It
changes no URL, no API and no other view.

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| NFR-1 URLs stay | Bookmarked URLs work | The KPI crumb's link no longer has to be a URL prefix: a resolver may return a label and a link. No test ID goes into the submission URL. | §4.3, DP-1 |
| NFR-2 No extra requests | One submission opened | The resolvers load through `ResourceService`, which serves the submission and tests the page loads anyway. | §4.3 |

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 The URL stays the source of the crumbs; the link may point elsewhere.** A resolver returns either a label
  (linked to the URL prefix, as before) or a label with its own link. The submission URL gets no test ID (NFR-1).
- **DP-2 A crumb before the submission leaves the submission; a crumb under it stays within it.** The KPI crumb of a
  `CAMPAIGN` submission opens the KPI page (`testBreadcrumb`), on the submission and the submission scenario page. The test crumb
  under a submission of the other setups keeps `main`'s link into the submission, so the change adds no drill-down
  into tests and scenarios (decided 2026-12-16).
- **DP-3 The single-test crumb takes the slot of the hidden `submissions` segment.** The crumbs stay one per segment;
  the order Campaign / Objective / KPI / submission comes out of the segment order without reordering.
- **DP-4 The results table links rows the way it already links scenario rows** (`TableRow.routerLink`).
- **DP-5 The suite's setup decides whether a submission is made for one KPI,** not the number of its tests: only
  `CAMPAIGN` submissions get the KPI crumb before the submission, as `NewSubmissionModalComponent.submit()` makes only
  these for one KPI. A `COMPETITION` round with one test, or a `DEFAULT` submission of one selected test, is still a
  benchmark-level submission (REQ-4).
- **DP-6 The KPI (test) crumb appears once:** before the submission for a `CAMPAIGN` submission, under it otherwise.
  One check (`campaignTestId`) decides both places, so they are exact complements (REQ-5). Outside `CAMPAIGN` the
  crumbs stay as on `main`.

- **DP-7 No link this change adds leads to results the reader may not see under the access goal (§3).** The new
  links go to the KPI (test) page, whose leaderboard lists published submissions only, and only in `CAMPAIGN` and
  `DEFAULT`, where all levels of published submissions are readable; `COMPETITION` gets no new link. The KPI crumb
  needs the submission (`GET /submissions/:submission_ids`, published or own): for a submission the reader may not see,
  it shows nothing. Where a page itself disagrees with the goal, the fix is the follow-up (§1.4), not this change.

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| A crumb with a label and a link | The component's own `Breadcrumb` interface (`label`, `link`) as a resolver result | A new resolver type or a second resolver map |
| The IDs a crumb's link needs | The route's params (`ActivatedRouteSnapshot.params`), collected along the traversal | Parsing them out of the URL segments |
| The submission's tests | `SubmissionRow.test_ids` via `ResourceService` (cached) | A new endpoint or a test ID in the URL |
| Whether a submission is made for one KPI | `SuiteDefinitionRow.setup === 'CAMPAIGN'`, the rule of `NewSubmissionModalComponent.submit()` | Counting the tests (wrong for one-test rounds), a new flag on the submission |
| A link on a table row | `TableRow.routerLink` | A link inside the cell |

Not new on purpose: routes and URLs, the redirect `…/submissions/:submission_id/:test_id`, the API, the links to
submissions from the other views.

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

Screenshots: English, development builds served with a mock FAB API, headless Chromium 1400×1100, logged out. Before
on `main` `02b3aa70`, after on this branch; when both are byte-identical, one file `…-before-after.png`. Each shot has
a strip with the page's URL on top (headless Chromium has no address bar). In the changed shots, a red frame marks the crumbs
that differ between before and after. Scores, fields and IDs not taken from the
repo are mock values. No page is added or removed, so there are no after-only or before-only shots.

- `CAMPAIGN` (`ai4realnet` customization): campaign "First Validation Campaign", objective "Robustness" with KPIs
  KPI-RS-058 and KPI-RS-059, the single-KPI submission "ExplainingActionAlternativesAgent ai4realnet_small" for
  KPI-RS-058 (modelled on the issue's example; its scenario's field `primary` as in `V13.2`).
- `COMPETITION` (`fab` customization, as on fab.flatland.cloud): suite, round, tests and scenarios from
  `definitions/benchmarks/ecml2026/ecml2026.json` (scenario names are their UUIDs there, as in `V13.6`); the
  submissions "ECML 2026 submission" (all 7 tests, track RL) and "Submission 1" (only Test 0, as the dev seed
  `V18.7`, track OR). The test and submission scenario pages are reached from nowhere in the UI (§6.1); their shots
  open them by URL.
- `DEFAULT` (`fab` customization): suite "Flatland 3 Benchmarks", benchmark "Round 1", tests Test 0 (2 scenarios) and
  Test 1 (3 scenarios), as the seed `V6.1__fab_example.sql`; the submission "Deadlock avoidance heuristic" for both
  tests. Its submission scenario page shows all the scenario's fields; the results table shows only the primary score.

Screenshots per page (🟨: changed):

| Page | URL | `CAMPAIGN` (AI4REALNET) | `COMPETITION` (ecml2026 on fab) | `DEFAULT` (not in use) |
|---|---|---|---|---|
| Home | `/home` | [before = after](submission-kpi-breadcrumb/home-ai4realnet-before-after.png) | [before = after](submission-kpi-breadcrumb/home-fab-before-after.png) (same page as `DEFAULT`) | [before = after](submission-kpi-breadcrumb/home-fab-before-after.png) |
| Suite | `/suites/:suite_id` | [before = after](submission-kpi-breadcrumb/campaign-1-suite-before-after.png) | [before = after](submission-kpi-breadcrumb/competition-1-suite-before-after.png) | [before = after](submission-kpi-breadcrumb/default-1-suite-before-after.png) |
| Benchmark | `/suites/:suite_id/:benchmark_id` | [before = after](submission-kpi-breadcrumb/campaign-2-benchmark-before-after.png) | [before = after](submission-kpi-breadcrumb/competition-2-benchmark-before-after.png) | [before = after](submission-kpi-breadcrumb/default-2-benchmark-before-after.png) |
| Test | `/suites/:suite_id/:benchmark_id/tests/:test_id` | [before = after](submission-kpi-breadcrumb/campaign-3-test-before-after.png) | [before = after](submission-kpi-breadcrumb/competition-3-test-before-after.png) (URL only; its order shows the test rank, see §1.4) | [before = after](submission-kpi-breadcrumb/default-3-test-before-after.png) |
| Submission | `/suites/:suite_id/:benchmark_id/submissions/:submission_id` | 🟨 [before](submission-kpi-breadcrumb/campaign-4-submission-before.png), [after](submission-kpi-breadcrumb/campaign-4-submission-after.png) | [before = after](submission-kpi-breadcrumb/competition-4-submission-before-after.png) | [before = after](submission-kpi-breadcrumb/default-4-submission-before-after.png) (new test-row links, not visible) |
| Submission test | `/suites/:suite_id/:benchmark_id/submissions/:submission_id/:test_id` | no page (redirects to the submission page) | no page (redirects) | no page (redirects) |
| Submission scenario | `/suites/:suite_id/:benchmark_id/submissions/:submission_id/:test_id/:scenario_id` | 🟨 [before](submission-kpi-breadcrumb/campaign-5-submission-scenario-before.png), [after](submission-kpi-breadcrumb/campaign-5-submission-scenario-after.png) | [before = after](submission-kpi-breadcrumb/competition-5-submission-scenario-before-after.png) (URL only; shows the scenario scores it shouldn't, see §1.4) | [before = after](submission-kpi-breadcrumb/default-5-submission-scenario-before-after.png) |
| My submissions | `/my-submissions` | not shot: needs a login, which the mock doesn't provide; unchanged | as `CAMPAIGN` | as `CAMPAIGN` |

Navigation: on each page, every crumb's link was read from the rendered DOM (`--dump-dom`) and opened; the heading of
the opened page was compared with the crumb.

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | KPI rows link to the KPI page | `submission-results.component.spec.ts` "should link each test row to its test page …"; DOM | ✅ `data-link` `/suites/…/b3810191/tests/t75cc934` on the KPI row; in `DEFAULT` on the rows "Test 0" and "Test 1" (`COMPETITION` pages show no results table). | after: [campaign 4](submission-kpi-breadcrumb/campaign-4-submission-after.png), [default 4](submission-kpi-breadcrumb/default-4-submission-before-after.png) (not visible: pointer cursor only) |
| REQ-2 | KPI crumb on campaign submissions | `breadcrumbs.component.spec.ts` "should show the KPI crumb, linking to its page, on the page of a campaign submission"; navigation | ✅ First Validation Campaign / Robustness / KPI-RS-058: … / ExplainingActionAlternativesAgent ai4realnet_small; the KPI crumb opens the page "KPI-RS-058: …". | before: [campaign 4](submission-kpi-breadcrumb/campaign-4-submission-before.png), after: [campaign 4](submission-kpi-breadcrumb/campaign-4-submission-after.png) |
| REQ-3 | KPI crumb on the submission scenario page opens the KPI page (`CAMPAIGN`) | spec "should show the KPI crumb before, not under, …"; navigation | ✅ AI4REALNET: the KPI crumb opens "KPI-RS-058: …" (before: `…/submissions/s609ffb7/t75cc934`, back to the submission). | before: [campaign 5](submission-kpi-breadcrumb/campaign-5-submission-scenario-before.png), after: [campaign 5](submission-kpi-breadcrumb/campaign-5-submission-scenario-after.png) |
| REQ-4 | No test crumb on benchmark-level submissions | specs "should show no test crumb on the page of a competition submission …", "… also when its round has only one test"; navigation | ✅ Real-World Baselines Challenge / Real-World Baselines Challenge / submission, as before, for all 7 tests and for one test. | before and after: [competition 4](submission-kpi-breadcrumb/competition-4-submission-before-after.png) (same) |
| REQ-5 | KPI (test) once on the submission scenario page | specs "should show the KPI crumb before, not under, the campaign submission …", "should show the test crumb under a competition submission of a one-test round", "should keep the test crumb under a competition submission linking within the submission", "should keep the test crumb under a default submission of one selected test"; navigation | ✅ AI4REALNET: First Validation Campaign / Robustness / KPI-RS-058: … / submission / Scenario 1 (before: the KPI after the submission); every crumb opens the page it names. ecml2026 with one test: Challenge / Round / Submission 1 / Test 0 / `ee155de0-…`, crumbs and links identical to `main`; `DEFAULT`: Flatland 3 Benchmarks / Round 1 / Deadlock avoidance heuristic / Test 1 / Test 1 Level 1, as on `main`. | before: [campaign 5](submission-kpi-breadcrumb/campaign-5-submission-scenario-before.png), after: [campaign 5](submission-kpi-breadcrumb/campaign-5-submission-scenario-after.png); `DEFAULT`: [default 5](submission-kpi-breadcrumb/default-5-submission-scenario-before-after.png) (same) |
| NFR-1 | URLs stay | spec "should keep the crumbs of the KPI page"; `app.routes.ts` paths unchanged | ✅ | - |
| NFR-2 | No extra requests | Mock API log of the single-KPI submission page, before and after | ✅ The same 10 requests, each once (the suite, the submission and the test included). | - |

The new specs fail on `main` where they test a change (REQ-1, REQ-2, REQ-3, and REQ-5 in `CAMPAIGN`); the ones for
REQ-4, the other setups' submission scenario pages and the KPI page's crumbs pass there, as these must not change. Also checked:
frontend lint, all 66 frontend unit tests, the production build (only the bundle-budget warning, as on
`main`). The end-to-end test (`cypress/e2e/spec.cy.ts`) is unchanged and not run here (no Docker); it doesn't touch
the changed crumbs, and its `[data-link]` lookups by scenario name don't match the KPI rows.

After, campaign submission and its submission scenario page:

![submission page after](submission-kpi-breadcrumb/campaign-4-submission-after.png)

![submission scenario page after](submission-kpi-breadcrumb/campaign-5-submission-scenario-after.png)

### 4.3 Crumbs with their own link (REQ-2, REQ-3, REQ-4, REQ-5)

- `BreadcrumbNameResolvers` get `(segment, params)` and may return `string | Breadcrumb | null`. `buildBreadcrumbs()`
  merges the params of the route snapshots on its way down, and uses a returned `Breadcrumb` as it is.
- `nameOf(resources, id)` gives every resource crumb its name, falling back to the ID's first 8 characters when the
  resource is not found or fails to load (on `main` a failed load left the previous page's crumbs); `testName(testId)`
  uses it for the test, shared by `Breadcrumb.test` (labels as on `main`) and `testBreadcrumb`.
- `testBreadcrumb(testId, params)` returns the test's name with the link
  `/suites/:suite_id/:benchmark_id/tests/:test_id` (REQ-2, REQ-3).
- `buildBreadcrumbs()` counts the navigations and drops names that resolve after a later navigation started, so a
  slow page can't overwrite the crumbs of the current one (F-5).
- `campaignTestId(params)` loads the suite by `params.suite_id` and the submission by `params.submission_id` (both
  cached) and returns the test ID for a `CAMPAIGN` suite and a submission with exactly one test, else `undefined`
  (DP-5), also when one of them fails to load.
- New symbol `Breadcrumb.campaignTest`: `testBreadcrumb(...)` of that test, else `null` (REQ-4). The submission and
  scenario routes put it on the `submissions` segment, in place of `HIDDEN` (REQ-2, DP-3).
- New symbol `Breadcrumb.testUnderSubmission`, on the scenario route's `:test_id` segment in place of
  `Breadcrumb.test`: `null` where `campaignTestId` found the test, else what `Breadcrumb.test` returns, i.e. the test's
  name linked into the submission, as on `main` (REQ-5, DP-2, DP-6).

### 4.4 KPI rows link to the KPI page (REQ-1)

`SubmissionResultsComponent.buildBoard()` sets `routerLink: ['/', 'suites', suite.id, benchmark.id, 'tests', test.id]`
on each test row (none when the test failed to load).

## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 Submission page and submission scenario page

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

```mermaid
flowchart LR
    routes["app.routes.ts (submission and scenario routes)"]
    crumbs["BreadcrumbsComponent"]
    results["SubmissionResultsComponent"]
    resources["ResourceService"]
    kpi["TestView (KPI page)"]
    routes -->|crumb symbols per segment| crumbs
    crumbs -->|submission and test| resources
    results -->|tests and scenarios| resources
    crumbs -.->|KPI crumb links to| kpi
    results -.->|KPI row links to| kpi
    style routes fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style crumbs fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style results fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style resources fill:#f1f3f5,stroke:#868e96,color:#000
    style kpi fill:#f1f3f5,stroke:#868e96,color:#000
```

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); yellow, dashed: modified; grey:
unchanged; dotted arrows: links the user follows.

**Motivation:** the crumbs stay with `BreadcrumbsComponent` and the routes' crumb symbols (DP-1, DP-3); the results
table stays with `SubmissionResultsComponent` (DP-4). Neither view (`SubmissionView`, `SubmissionScenarioResultsView`)
changes.

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| `BreadcrumbsComponent` | Shows where the current page sits in the campaign, objective, KPI and submission hierarchy. Not for navigation that the page itself offers (tables, buttons). | 🟨 modified: a campaign submission shows its KPI crumb before the submission, on its page and its submission scenario pages, and it opens the KPI page. Other setups' crumbs stay as they are. |
| `app.routes.ts` (submission and scenario routes) | Maps URLs to views and says which crumb each URL segment shows. Not for loading data. | 🟨 modified: both pages show a campaign submission's KPI before the submission instead of under it. |
| `SubmissionResultsComponent` | Shows a submission's scores per KPI and scenario. Not for publishing or the status log, which stay with `SubmissionView`. | 🟨 modified: a click on a KPI row opens the KPI page. |
| `ResourceService` | Loads and caches resources. | ⬜ unchanged |
| `TestView` (KPI page) | Shows a KPI and its submissions. | ⬜ unchanged |

**Crumbs per page and setup** (level names as in the root `README.md`'s Nomenclature table; **bold**: what this
change adds or moves; "reached from": the links in the UI that open the page):

| Page (URL) | Results API the page loads | `CAMPAIGN` (AI4REALNET) | `COMPETITION` (ecml2026 on fab) | `DEFAULT` (not in use) |
|---|---|---|---|---|
| Suite (`/suites/:suite_id`) | `/results/campaigns/:suite_ids` (`CAMPAIGN`), `/results/benchmarks/:benchmark_ids` (others) | Validation Campaign<br>unchanged | Competition<br>unchanged | Suite<br>unchanged |
| Benchmark (`/suites/:suite_id/:benchmark_id`) | `/results/campaign-items/:benchmark_ids` (`CAMPAIGN`), `/results/benchmarks/:benchmark_ids` (others) | Validation Campaign / Evaluation Objective<br>unchanged; lists the KPIs | Competition / Round<br>unchanged; lists the submissions | Suite / Benchmark<br>unchanged; lists the submissions |
| Test (`/suites/:suite_id/:benchmark_id/tests/:test_id`) | `/results/benchmarks/:benchmark_id/tests/:test_ids` | Validation Campaign / Evaluation Objective / KPI<br>unchanged; ranked submissions for the KPI and a submit button; reached from the objective page, now also from the submission page's KPI crumb and results table | Competition / Round / Test<br>unchanged; ranked submissions for the test; reached from nowhere (URL only) | Suite / Benchmark / Test<br>unchanged; ranked submissions for the test (`test.view.html`'s `@else` branch); reached from nowhere on `main` (the suite page links to benchmarks, the benchmark page to submissions), now from the submission page's results table (REQ-1) |
| Submission (`/suites/:suite_id/:benchmark_id/submissions/:submission_id`) | `/results/submissions/:submission_ids` | before: Validation Campaign / Evaluation Objective / submission<br>after: Validation Campaign / Evaluation Objective / **KPI** / submission | Competition / Round / submission<br>unchanged; shows only the total score (`f23d8783`) | Suite / Benchmark / submission<br>unchanged; results table per test and scenario |
| Submission test (`/suites/:suite_id/:benchmark_id/submissions/:submission_id/:test_id`) | none: no page; `GET /results/submissions/:submission_id/tests/:test_ids` (`SubmissionTestScore[]`) exists in the backend, but no page reads it | no page: redirects to the submission page (`pathMatch: 'full'`)<br>unchanged; not linked any more (the KPI crumb under the submission is gone) | no page: redirects to the submission page<br>unchanged; the Test crumb of the submission scenario page links here | no page: redirects to the submission page (whose results table lists each test with its scenarios)<br>unchanged; the Test crumb of the submission scenario page links here |
| Submission scenario (`/suites/:suite_id/:benchmark_id/submissions/:submission_id/:test_id/:scenario_id`; `SubmissionScenarioResultsView`) | `/results/submissions/:submission_id/scenarios/:scenario_ids` (no test in the path; scores are posted to `/results/submissions/:submission_id/tests/:test_ids`) | before: Validation Campaign / Evaluation Objective / submission / KPI (back to the submission) / scenario<br>after: Validation Campaign / Evaluation Objective / **KPI** (KPI page) / submission / scenario | Competition / Round / submission / Test (to the submission page) / scenario<br>unchanged; reached from nowhere (URL only), but shows the per-scenario scores the backend should not return (§1.4) | Suite / Benchmark / submission / Test (to the submission page) / scenario<br>unchanged; reached from the submission page's results table |

Links to each page (every `routerLink` in the frontend, crumbs aside; "results table" is always the submission
page's, `SubmissionResultsComponent`, shown in `CAMPAIGN` and `DEFAULT` only):

- Suite page: from the home page's suite cards.
- Benchmark page: from the suite page (`CAMPAIGN`: campaign overview; `DEFAULT`, and `COMPETITION` with several
  rounds: suite overview).
- Test page: from the `CAMPAIGN` objective page (campaign item overview); new: from the results table's test rows
  (REQ-1) and the KPI crumb of a campaign submission (REQ-2).
- Submission page: from the benchmark page (`COMPETITION`, `DEFAULT`: benchmark overview), the `COMPETITION` suite
  page with one round (benchmark overview of that round), the test page (test overview, all setups) and
  "My submissions" (all setups, logged in).
- Submission test URL: from no page (redirects to the submission page).
- Submission scenario page: from the results table's scenario rows only, so never in `COMPETITION`.

**Access per page** under the goal (§3), for a reader who is not `Admin` unless said otherwise; ✅: as the goal says;
❌: differs on `main` (follow-up, §1.4); this change touches none of the ❌:

| Page | `CAMPAIGN`, `DEFAULT` | `COMPETITION` | This change |
|---|---|---|---|
| Suite, benchmark, test pages (leaderboards, campaign overviews) | ✅ published submissions, all levels | ✅ published submissions, round score; ❌ the test page (URL only) sorts by the test's rank | New links to the test page in `CAMPAIGN` and `DEFAULT` only (DP-7). |
| Submission page | ✅ own and published submissions (`GET /submissions/:submission_ids`); ✅ its results API too, since #761 | ✅ round score only; ❌ `Admin` doesn't see the results table either (hidden by setup, `f23d8783`) | The KPI crumb uses the submission resource, so it follows its published-or-own rule. |
| Submission scenario page | ✅ its results API only for own and published submissions, since #761; ❌ manual scoring for the owner only, not for `Admin` | ❌ opens by URL and shows the scenario scores; ❌ offers manual scoring to the owner | Only the `CAMPAIGN` KPI crumb moves; no new link to the page. |
| My submissions | ✅ own submissions | ✅ own submissions, round score | - |

The crumbs follow the frontend URL, not the API: the URL nests benchmark under suite, and tests and submissions under
the benchmark, as the definitions do (`suite.benchmark_ids`, `benchmark.test_ids`). The API is flat for definitions
(`/definitions/tests/:test_ids`, by ID) and keys results by benchmark or submission; scenario results sit under the
submission without the test. The `CAMPAIGN` order after the change (KPI before the submission) follows what a
campaign submission is (made for one KPI, §2.2), not the URL, whose submission path has no KPI (DP-1).

**Important interfaces:** `BreadcrumbNameResolvers`: `(segment: string, params: Params) => Promise<string | Breadcrumb | null>`
(was `(segment: string) => Promise<string | null>`), internal to `BreadcrumbsComponent`. New symbols
`Breadcrumb.campaignTest` and `Breadcrumb.testUnderSubmission` for `BreadcrumbData.breadcrumbs`.

## 6. Runtime view

*How the components work together at runtime: the flows and modes the change adds or changes, when it changes behaviour.*

### 6.1 Page transitions per setup (REQ-1, REQ-2, REQ-3, REQ-5)

*Which page leads to which, and by what (a click on a row, card or button, or a crumb), in each setup; the links are
listed in §5.1.*

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html). Boxes are pages; solid arrows are
clicks (a table row, a card, a button, the header menu), dotted arrows are crumbs. Arrows: green, labelled "(new …)": added by this
change; red, labelled "(removed …)": removed by it (the label carries the status where colours don't show). Boxes, as in §5.1: yellow, dashed orange border: a page this change modifies (its crumbs
or its links); grey: unchanged; white with a dashed border: a page reached from nowhere in the UI (URL only); white
with a dotted border: a URL that only redirects. No page is added. The test page exists in every setup on `main`; in
`DEFAULT` it was reached from nowhere there, and is now reached from the results table. The header menu (Home, "My submissions" when logged in) is on every page.

`CAMPAIGN` (AI4REALNET): the only setup whose transitions change.

```mermaid
flowchart TD
    header["Header (every page)"]
    home["Home"]
    mine["My submissions"]
    suite["Validation Campaign page"]
    bench["Evaluation Objective page"]
    test["KPI page"]
    sub["Submission page"]
    subtest["Submission test URL (redirect)"]
    scen["Submission scenario page"]
    header -->|"menu: Home"| home
    header -->|"menu: My submissions (logged in)"| mine
    home -->|"card"| suite
    suite -->|"row: objective"| bench
    bench -->|"row: KPI"| test
    test -->|"row: submission"| sub
    test -->|"button: submit"| sub
    mine -->|"row: submission"| sub
    sub -->|"row: scenario"| scen
    sub -->|"row: KPI (new)"| test
    sub -.->|"crumb: KPI (new)"| test
    scen -.->|"crumb: KPI (new, before the submission)"| test
    scen -.->|"crumb: KPI (removed, was under the submission)"| subtest
    subtest -->|"redirect"| sub
    bench -.->|"crumb"| suite
    test -.->|"crumb"| suite
    test -.->|"crumb"| bench
    sub -.->|"crumb"| suite
    sub -.->|"crumb"| bench
    scen -.->|"crumb"| suite
    scen -.->|"crumb"| bench
    scen -.->|"crumb"| sub
    linkStyle 9 stroke:#2b8a3e,color:#2b8a3e
    linkStyle 10 stroke:#2b8a3e,color:#2b8a3e
    linkStyle 11 stroke:#2b8a3e,color:#2b8a3e
    linkStyle 12 stroke:#c92a2a,color:#c92a2a
    style header fill:#f1f3f5,stroke:#868e96,color:#000
    style home fill:#f1f3f5,stroke:#868e96,color:#000
    style mine fill:#f1f3f5,stroke:#868e96,color:#000
    style suite fill:#f1f3f5,stroke:#868e96,color:#000
    style bench fill:#f1f3f5,stroke:#868e96,color:#000
    style test fill:#f1f3f5,stroke:#868e96,color:#000
    style sub fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style subtest fill:#ffffff,stroke:#868e96,stroke-dasharray:1 3,color:#000
    style scen fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
```

`COMPETITION` (ecml2026 on fab): unchanged. With one round (ecml2026), the competition page lists the submissions
itself, and the round page is reached by crumbs only. Under the access goal (§3) the URL-only test and submission
scenario pages are for `Admin` only; redirecting them for others is the follow-up (§1.4), which this diagram doesn't
show.

```mermaid
flowchart TD
    header["Header (every page)"]
    home["Home"]
    mine["My submissions"]
    suite["Competition page"]
    bench["Round page"]
    test["Test page"]
    sub["Submission page"]
    subtest["Submission test URL (redirect)"]
    scen["Submission scenario page"]
    header -->|"menu: Home"| home
    header -->|"menu: My submissions (logged in)"| mine
    home -->|"card"| suite
    suite -->|"row: submission (one round)"| sub
    suite -->|"button: submit (one round)"| sub
    suite -->|"row: round (several rounds)"| bench
    bench -->|"row: submission"| sub
    bench -->|"button: submit"| sub
    test -->|"row: submission"| sub
    mine -->|"row: submission"| sub
    scen -.->|"crumb: Test"| subtest
    subtest -->|"redirect"| sub
    bench -.->|"crumb"| suite
    test -.->|"crumb"| suite
    test -.->|"crumb"| bench
    sub -.->|"crumb"| suite
    sub -.->|"crumb"| bench
    scen -.->|"crumb"| suite
    scen -.->|"crumb"| bench
    scen -.->|"crumb"| sub
    style header fill:#f1f3f5,stroke:#868e96,color:#000
    style home fill:#f1f3f5,stroke:#868e96,color:#000
    style mine fill:#f1f3f5,stroke:#868e96,color:#000
    style suite fill:#f1f3f5,stroke:#868e96,color:#000
    style bench fill:#f1f3f5,stroke:#868e96,color:#000
    style test fill:#ffffff,stroke:#868e96,stroke-dasharray:4 2,color:#000
    style sub fill:#f1f3f5,stroke:#868e96,color:#000
    style subtest fill:#ffffff,stroke:#868e96,stroke-dasharray:1 3,color:#000
    style scen fill:#ffffff,stroke:#868e96,stroke-dasharray:4 2,color:#000
```

`DEFAULT` (not in use): only the results table's test rows are new.

```mermaid
flowchart TD
    header["Header (every page)"]
    home["Home"]
    mine["My submissions"]
    suite["Suite page"]
    bench["Benchmark page"]
    test["Test page (URL only on main)"]
    sub["Submission page"]
    subtest["Submission test URL (redirect)"]
    scen["Submission scenario page"]
    header -->|"menu: Home"| home
    header -->|"menu: My submissions (logged in)"| mine
    home -->|"card"| suite
    suite -->|"row: benchmark"| bench
    bench -->|"row: submission"| sub
    bench -->|"button: submit"| sub
    test -->|"row: submission"| sub
    mine -->|"row: submission"| sub
    sub -->|"row: scenario"| scen
    sub -->|"row: test (new)"| test
    scen -.->|"crumb: Test"| subtest
    subtest -->|"redirect"| sub
    bench -.->|"crumb"| suite
    test -.->|"crumb"| suite
    test -.->|"crumb"| bench
    sub -.->|"crumb"| suite
    sub -.->|"crumb"| bench
    scen -.->|"crumb"| suite
    scen -.->|"crumb"| bench
    scen -.->|"crumb"| sub
    linkStyle 9 stroke:#2b8a3e,color:#2b8a3e
    style header fill:#f1f3f5,stroke:#868e96,color:#000
    style home fill:#f1f3f5,stroke:#868e96,color:#000
    style mine fill:#f1f3f5,stroke:#868e96,color:#000
    style suite fill:#f1f3f5,stroke:#868e96,color:#000
    style bench fill:#f1f3f5,stroke:#868e96,color:#000
    style test fill:#f1f3f5,stroke:#868e96,color:#000
    style sub fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
    style subtest fill:#ffffff,stroke:#868e96,stroke-dasharray:1 3,color:#000
    style scen fill:#f1f3f5,stroke:#868e96,color:#000
```

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `main` `4185850d`. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | A crumb resolver may return a label with its own link, and gets the route's params. | §4.3, DP-1 |
| PAT-2 | A crumb on a hidden segment that shows data of a later segment (`Breadcrumb.campaignTest`), and its complement that hides a segment's crumb when it was shown earlier (`Breadcrumb.testUnderSubmission`). | §4.3, DP-3, DP-6 |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

None for users: no URL changes, and the redirect `…/submissions/:submission_id/:test_id` stays. The resolver signature
is internal to `BreadcrumbsComponent` (no other user in the repo); existing resolvers ignore the new `params` argument.

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

None. The issue decides the crumb's position, the single-test rule and the link targets.

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-16 | ✅ No test ID in the submission URL; the KPI crumb gets its own link instead (DP-1). | Keeps bookmarked URLs and every link to a submission as they are (NFR-1). A URL with the test would need changing three views' links and a redirect for the old URL. | Resolvers get the params and may return a link (PAT-1). |
| 2026-12-16 | ✅ The KPI crumb only for `CAMPAIGN` submissions, decided by the suite's setup, not by the number of tests (DP-5, REQ-4). Raised in review: ecml2026 submissions are made for the round. | ecml2026's dev seed has a submission with one test, as its dev round has only one; counting tests would show a "Test 0" crumb there, and for a `DEFAULT` submission of one selected test. The setup is the rule the submission form already follows. | One more (cached) resource load in the resolver; an assumption on submissions posted through the API (§2.2). |
| 2026-12-16 | ✅ On the submission scenario page the KPI (test) appears once: before the submission in `CAMPAIGN`, under it in the other setups, also with one test (REQ-5, DP-6). Raised in review. | In AI4REALNET a submission is made for one KPI (checked in the seed data, §2.2), so the KPI belongs above the submission, as on the submission page; on fab (ecml2026, `DEFAULT`) a submission is made for the benchmark and its tests sit under it. | A second symbol, `Breadcrumb.testUnderSubmission`, sharing `campaignTestId` with `Breadcrumb.campaignTest`. |
| 2026-12-16 | ✅ Outside `CAMPAIGN` the test crumb under the submission keeps linking into the submission (`main`'s redirect to the submission page), not to the test page (DP-2, REQ-3 narrowed). Raised in review: a crumb under the submission belongs to the submission. Revises the first version, where every test crumb opened the test page. | Today `COMPETITION` shows only the round score (`f23d8783` hides the details); drill-down into tests and scenarios is for `DEFAULT` only, which is not in use. A page of one submission's results for one test was not built. | ecml2026 and `DEFAULT` crumbs stay as on `main`; only AI4REALNET's change. Fewer screenshots (§4.2). |
| 2026-12-16 | ✅ The single-test crumb sits on the hidden `submissions` segment (DP-3). | Gives the order of the issue (Campaign / Objective / KPI / submission) with one crumb per segment, without reordering in the component. | PAT-2. |
| 2026-12-17 | ✅ Results access goal (§3): in `COMPETITION` only `Admin` posts and reads test and scenario results, others read the round score of their own and published submissions; in `CAMPAIGN`/`DEFAULT` `Admin` or the owner posts, others read all levels of their own and published submissions; the fab and ai4realnet service accounts get `Admin`. This change follows it (DP-7); the backend and the pages that differ are a follow-up. Raised in review of the `COMPETITION` screenshots. | The `COMPETITION` submission scenario page opens by URL and shows scores the round page hides, because `GET /results/submissions/:submission_id/scenarios/:scenario_ids` is not slimmed, and any `User` can post results for any submission. | A follow-up issue (§1.4); the plan's per-page access check (§5.1). Replaces the wording "drill-down into tests and scenarios is for `DEFAULT` only" of 2026-12-16 for `COMPETITION`: there `Admin` may drill down. |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

Code review findings (1-5) were added on 2026-12-17, at the uncommitted working tree on `02b3aa70`; their line numbers
refer to it.
Code review findings (6-7) were added on 2026-12-17, at `90a95e6a`; their line numbers refer to it.

| Fixed | ID | Source | Category | Severity | Finding | Commit message |
|---|---|---|---|---|---|---|
| ✅ | F-1 | code review | test-coverage | low | `ts/frontend/src/app/components/breadcrumbs/breadcrumbs.component.spec.ts:52-131`, `ts/frontend/src/app/components/submission-results/submission-results.component.spec.ts:9`: untested cases of the new code: a `CAMPAIGN` submission with other than one test (posted through the API, §2.2), where no KPI crumb goes before the submission and the test crumb stays under it (the complement rule of DP-6); the fallback label `testId.slice(0, 8)` of `testBreadcrumb` when the test doesn't load; a test row without a loaded test, which gets no `routerLink`. A later change could break any of them unnoticed. Fixed in 003b22f4. | test(frontend): cover campaign submissions with several tests, unknown tests and unloaded test rows in the crumb and results table specs. |
| ✅ | F-2 | code review | design | low | `ts/frontend/src/app/components/breadcrumbs/breadcrumbs.component.ts:126-134,175-187`: `testBreadcrumb` repeats `Breadcrumb.test`'s load of the test and its name fallback; the five resource resolvers (`:110-152`) repeat the same load, `?.at(0)`, `name ?? segment.slice(0, 8)` pattern. A change to the fallback (e.g. a longer ID prefix) has to be made in six places. Suggest one helper `resourceName(endpoint, id)` used by all, `testBreadcrumb` included. Fixed in 003b22f4. | refactor(frontend): load the crumbs' resource names through one helper. |
| ✅ | F-3 | code review | naming | low | `ts/frontend/src/app/components/breadcrumbs/breadcrumbs.component.ts:25,155`, `ts/frontend/src/app/app.routes.ts:74,89`: `Breadcrumb.submissionTest` reads like the "submission test URL" `…/submissions/:submission_id/:test_id` (plan §5.1, glossary), which this crumb no longer links to; the helper deciding it is called `campaignTestId`. Suggest `Breadcrumb.campaignTest`, so the symbol and its helper share one name. Fixed in 003b22f4. | refactor(frontend): name the campaign submission's KPI crumb after the campaign. |
| ✅ | F-4 | code review | naming | low | `ts/frontend/src/app/components/breadcrumbs/breadcrumbs.component.spec.ts:52`: the spec "should show the KPI crumb, linking to its page, on the page of a submission with one test" names the rule this change dropped (one test); the rule is the `CAMPAIGN` setup (DP-5), and a one-test `COMPETITION` or `DEFAULT` submission gets no KPI crumb (`:69`, `:107`). Suggest "… on the page of a campaign submission". Fixed in 003b22f4. | test(frontend): name the KPI crumb spec after the campaign rule. |
| ✅ | F-5 | code review | robustness | low | `ts/frontend/src/app/components/breadcrumbs/breadcrumbs.component.ts:75-101`: `buildBreadcrumbs` neither cancels an older navigation's resolution nor catches a failed load: when a slow load of the previous page resolves after the current page's, it overwrites the current crumbs; when a load fails (`ResourceService` rejects), the crumbs of the previous page stay, with an unhandled rejection. This change adds the suite and submission loads to the `submissions` segment (cached, already loaded by the other crumbs), so it adds no new failure case. On `main` the component behaved the same. Suggest a navigation counter that drops stale results, and a `catch` that falls back to the segment. Fixed in 003b22f4. | fix(frontend): keep the crumbs of the current page when an earlier page's names resolve late or fail. |
| ✅ | F-6 | code review | test-coverage | low | `ts/frontend/src/app/components/breadcrumbs/breadcrumbs.component.spec.ts:184-195`: the spec "should keep the crumbs of the current page when the names of an earlier page resolve later" relies on real timers (the slow load resolves after 20 ms, the check waits 40 ms). On a slow CI machine the second navigation can start only after the slow names arrived; the spec then still passes, but no longer tests the race, so a regression of F-5 could pass unnoticed. Suggest `fakeAsync` with `tick`, or a slow load resolved by the spec itself after the second navigation. Fixed in 53beaf3a. | test(frontend): resolve the earlier page's names after the second navigation in the crumbs race spec. |
| ✅ | F-7 | code review | docs | low | `docs/plans/submission-kpi-breadcrumb.md:654`: step S-2's Commit(s) cell is empty and marked 💡, while the PR's "Carried out" lists it as 90a95e6a; the plan is in that commit, so it couldn't name itself. Fill in 90a95e6a and ✅ with the next plan commit. Fixed by S-4 (the plan commit that records it). | docs(plans): record the plan's own commit, the PR and the second review in the submission KPI plan. |

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

The setups' names for the levels: Nomenclature table in the root `README.md`.

- **KPI** (`TestDefinitionRow`, "test" in the code and API, route `…/tests/:test_id`): what a submission is evaluated
  on. In the `CAMPAIGN` setup a test is shown as a KPI. Not a scenario, which is one run within a test.
- **Evaluation Objective** (`BenchmarkDefinitionRow`, "benchmark"): groups KPIs in the `CAMPAIGN` setup.
- **Validation Campaign** (`SuiteDefinitionRow`, "suite"): groups Evaluation Objectives.
- **Single-KPI submission** (campaign submission): a submission in a `CAMPAIGN` suite; its `test_ids` has exactly one
  entry. Not a `COMPETITION` or `DEFAULT` submission with one test, which is made for the benchmark (round).
- **Round** (`BenchmarkDefinitionRow` in `COMPETITION` setup): e.g. ecml2026's "Real-World Baselines Challenge";
  submissions are made for all its tests.
- **Submission page** (`SubmissionView`, `/suites/:suite_id/:benchmark_id/submissions/:submission_id`): one
  submission, its total score and, in `CAMPAIGN` and `DEFAULT`, its results table per test and scenario. Not the
  submission scenario page.
- **Submission scenario page** (`SubmissionScenarioResultsView`,
  `/suites/:suite_id/:benchmark_id/submissions/:submission_id/:test_id/:scenario_id`): one submission's results for
  one scenario. The issue calls it the "scenario results page". There is no submission test page in between (§5.1).
- **Crumb** (`Breadcrumb` interface, `label` and `link`): one entry of the breadcrumbs. Its resolver is chosen by the
  route's crumb symbol (`Breadcrumb.suite`, `Breadcrumb.test`, …) for the matching URL segment.

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-1 | F-1–F-5 | Crumbs with their own link, the KPI crumb before campaign submissions (and not under them) linking to the KPI page, KPI rows linked; specs (§4.3, §4.4). | Bug | Medium | `fix(frontend): link a submission to its KPI page from the breadcrumbs and the results table.` | 003b22f4 | - | - |
| ✅ S-2 | - | This plan with its screenshots. | Docs | Low | `docs(plans): plan the links from a submission to its KPI page, with before and after screenshots.` | 90a95e6a | S-1 | - |
| ✅ S-3 | F-6 | The race spec of the crumbs resolves the earlier page's names after the second navigation, instead of relying on timers. | Test | Low | `test(frontend): resolve the earlier page's names after the second navigation in the crumbs race spec.` | 53beaf3a | S-1 | - |
| 💡 S-4 | F-7 | The plan records its own commit, the PR and the second review. | Docs | Low | `docs(plans): record the plan's own commit, the PR and the second review in the submission KPI plan.` |  | S-3 | - |

## 12. Change inventory

*Every file the change adds or modifies, with the symbols and what changes.*

### 12.1 New files

| Path | Symbols | Adds |
|---|---|---|
| `ts/frontend/src/app/components/breadcrumbs/breadcrumbs.component.spec.ts` | - | Crumbs on the campaign submission page, competition submission pages (all tests, one-test round), default submission page of one selected test, submission scenario pages (campaign, competition with all tests and with one test, default with one selected test) and the KPI page, against the real `routes`. |
| `ts/frontend/src/app/components/submission-results/submission-results.component.spec.ts` | - | The links of a test row and a scenario row. |
| `docs/plans/submission-kpi-breadcrumb.md` | - | This plan. |
| `docs/plans/submission-kpi-breadcrumb/*.png` | - | Before and after screenshots (§4.2). |

### 12.2 Modified files

| Path | Symbols | Changes |
|---|---|---|
| `ts/frontend/src/app/components/breadcrumbs/breadcrumbs.component.ts` | `Breadcrumb.campaignTest`, `Breadcrumb.testUnderSubmission`, `BreadcrumbNameResolvers`, `breadcrumbNameResolvers`, `buildBreadcrumbs`, `navigations`, `nameOf`, `testName`, `testBreadcrumb`, `campaignTestId` | Resolvers get the params and may return a crumb with its own link; the KPI crumb before `CAMPAIGN` submissions, linking to the KPI page, and not under them; other setups' test crumb under the submission as on `main`. Resource names through one helper, with the ID fallback also for failed loads; names of an earlier navigation no longer replace the current crumbs. |
| `ts/frontend/src/app/app.routes.ts` | submission and scenario routes' `data.breadcrumbs` | `Breadcrumb.campaignTest` instead of `HIDDEN` on the `submissions` segment; on the scenario route `Breadcrumb.testUnderSubmission` instead of `Breadcrumb.test`. |
| `ts/frontend/src/app/components/submission-results/submission-results.component.ts` | `buildBoard` | `routerLink` on test rows. |

Unchanged on purpose: the routes' paths and the redirect, `SubmissionView`, `SubmissionScenarioResultsView`,
`TableComponent`, the links to submissions in `test-overview`, `benchmark-overview` and `my-submissions`, the backend
and `ts/common`, `cypress/e2e/spec.cy.ts` (§1.4).
