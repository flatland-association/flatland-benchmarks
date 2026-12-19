# Load scores' sources and result references per table instead of one joined product (#772)

> **Status:** plan of 2026-12-18, revised 2026-12-19 (all statements of the pattern, §3), built 2026-12-19 (S-1–S-10). Based on `main` `bdb7dc74` (v0.22.0, same as the remote `main`). Issue
> [#772](https://github.com/flatland-association/flatland-benchmarks/issues/772) ("Backend: a test's leaderboard takes
> 3–5 s, almost all in the one SQL query that loads the whole benchmark"). Branch `perf/772-score-sources-per-table`
> (S-1–S-10 committed; review findings F-1–F-8 fixed in 886cc20c, S-4–S-10 in one commit), PR [#774](https://github.com/flatland-association/flatland-benchmarks/pull/774). Open questions: Q-3 (§9.1, blocks no step).
>
> **Why:** the test page waits 3–5 s for its leaderboard. Almost all of that time goes into the one SQL statement that
> loads a benchmark's definitions, submissions and results as a joined product. The time grows with the number of
> published submissions and scenarios. Seven statements in the backend share the pattern: the six loaders behind the
> leaderboards, campaign overviews and submission scores, and the check of every results upload.

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

Issue [#772](https://github.com/flatland-association/flatland-benchmarks/issues/772), shortened:

> The test page (`/suites/<suite>/<benchmark>/tests/<test>`) waits 3–5 s for
> `GET /results/benchmarks/<benchmark_id>/tests/<test_id>`. […] for a benchmark with 8 tests, 181 scenarios (one test
> has 150) and 15 published submissions […]
>
> | Phase | v0.22.0 | v0.21.0 |
> |---|---|---|
> | `getBenchmarkTestLeaderboard` until `buildBenchmarkLeaderboard`: only `loadLeaderboardSources` | 4.65 s | 2.76 s |
> | `buildLeaderboard` and filtering: about 4 000 `calculateSubmission*Score` calls | 0.74 s | 0.33 s |
>
> **Proposal**
> 1. **Load each table on its own** instead of the joined product […]. Same `SubmissionScoreSources` as today, so
>    nothing changes for the callers and the API; no `DISTINCT` on JSON needed. Apply it to all six loaders.
> 2. **Optional, after 1:** for one test's leaderboard, load and score only that test and the submissions that ran it.
>    […] how that total and its rank are computed with less data has to be checked first.
> 3. Check that the join columns are indexed (`results.submission_id`, `results.scenario_id`).
>
> The existing tests […] could compare the old and the new loader's output, so the rewrite keeps the same sources.

Requirements:

- **REQ-1** Every statement of the pattern loads each table on its own, without the joined product and without
  `DISTINCT` on JSON (issue proposal 1): the six `load*Sources` loaders of `AggregatorService` and, added on
  2026-12-19 by chenkins ("same pattern in other queries as well"), `ResultsController.checkValidity` (§3).
- **REQ-2** The statements return the same data as today: the same elements in the same order. The only difference
  is the `null` placeholders, which every caller already skips (§3, §4.3). Nothing changes for the API.
- **REQ-3** The join columns are checked for indexes (issue proposal 3); the result is recorded (§4.5, Q-3).
- **REQ-4** ~~Scoring only one test (issue proposal 2).~~ Not in this PR (Q-1): follow-up in §1.4.

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

| ID | Priority | Quality goal | Scenario |
|---|---|---|---|
| NFR-1 | 1 | Fast sources | Each of the seven statements runs in under 100 ms for the issue-sized benchmark (§4.2) on a developer machine; `loadLeaderboardSources`' takes 4.6–7.5 s today on the same machine and data. |
| NFR-2 | 2 | Same results | Every leaderboard, score and overview endpoint returns the same body as before the change, and a results upload gets the same answer, for the seed data and the synthetic benchmark. |

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| Issue author, reviewer | chenkins | The test page loads in well under a second; no change to the API. |
| Users of FAB, AI4REALNET and competition pages | - | Leaderboards, campaign overviews and submission pages load faster and show the same numbers. |
| Orchestrators uploading results (`fab-clientlib`) | - | Uploads are accepted or rejected as before. |
| API clients (`fab-clientlib`, scripts) | - | Same response bodies. |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| Score only the requested test for a test leaderboard (issue proposal 2). | Changes the submission totals' ranks, or needs as much data as today (Q-1); after S-1 the remaining time is in memory, not in loading. | Q-1 | - | - |
| Indexes on `submissions.benchmark_id` and `results.submission_id`. | Not needed today: `results` is reached through its primary key, `submissions` is small (Q-3). | Q-3 | - | - |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | No API change | technical | `ts/common/api-endpoints.ts` and the swagger docs stay as they are; `fab-clientlib` is generated from them. |
| C-2 | Postgres via `SqlService` tagged templates | technical | Queries stay `postgres` tagged templates (`SqlService.query`), parameters bound, no string building. |
| C-3 | No Docker in the sandbox | organisational | The integration tests (`test/integration/`, testcontainers) run only in CI and on the user's machine. Locally the SQL is checked against a Postgres 19 in `$WS/cache/pg` (§4.2). |
| C-4 | Conventional Commits, one commit per step | conventions | Release notes come from the commit messages (release-please); `perf` commits land under "Performance Improvements". |

### 2.1 Limitations

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

- A test leaderboard still scores every published submission of the benchmark and drops the ones that didn't run the
  test (follow-up in §1.4, Q-1).

### 2.2 Assumptions

*What must hold for the design to be correct, but is not checked in code.*

Not checked in code; they hold by construction of the `definitions/gen_*.py` scripts and the result upload.

- A scenario belongs to one test, as in the old query, which also joins results on `scenario_id` and
  `submission_id` only (see #767 for enforcing the hierarchy).
- A loaded `sources.results` array doesn't change after the first `findResults` lookup (its index would be stale).
  Holds: the arrays come from one statement and are only read (`findResults`' doc comment).
- No caller relies on the `null` placeholders in the source arrays. Checked on `bdb7dc74`: every reader goes through
  `find*` (`?.id`) or `.filter((x) => !!x)`.

## 3. Context and scope (checked 2026-12-18 on `main` `bdb7dc74`)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

**All statements of the pattern** (searched 2026-12-19 with `git grep` for `json_agg`, `jsonb_agg`, `array_agg`,
`DISTINCT` and `JOIN` over the whole repo; outside `ts/backend/src/app` there are only migrations and the `definitions/gen_*.py` seed generators, no queries): seven
statements build a joined product of the hierarchy and make it unique again with `json_agg(DISTINCT …)`.

- `ts/backend/src/app/features/services/aggregator-service.mts`, `AggregatorService`: six loaders, each
  `FROM <root> LEFT JOIN … LEFT JOIN results`, then `json_agg(DISTINCT to_jsonb(<table>))` per column.

  | Loader | Root, filter | Columns | Used by (`results.controller.mts`) |
  |---|---|---|---|
  | `loadSubmissionScenarioScoreSources` | `scenarios` by IDs; results of one submission | scenarios, fields, results | `GET /results/submissions/:submission_id/scenarios/:scenario_ids` |
  | `loadSubmissionTestScoreSources` | `tests` by IDs; results of one submission | tests, scenarios, fields, results | `GET /results/submissions/:submission_id/tests/:test_ids` |
  | `loadSubmissionScoreSources` | `submissions` by IDs (published or not) → their benchmarks' tests | + submissions, benchmarks | `GET /results/submissions/:submission_ids` |
  | `loadLeaderboardSources` | `benchmarks` by IDs → their published submissions | as above | `GET /results/benchmarks/:benchmark_ids`, `GET /results/benchmarks/:benchmark_id/tests/:test_ids` |
  | `loadCampaignItemOverviewSources` | as `loadLeaderboardSources`, fields also from `campaign_field_ids` | as above | `GET /results/campaign-items/:benchmark_ids` |
  | `loadCampaignOverviewSources` | `suites` by IDs → their benchmarks → as above | + suites | `GET /results/campaigns/:suite_ids` |

- `ts/backend/src/app/features/controller/results.controller.mts`, `ResultsController.checkValidity`: the seventh,
  called by `postTestResults` (`POST /results/submissions/:submission_id/tests/:test_ids`) on every results upload.
  `FROM submissions LEFT JOIN tests LEFT JOIN scenarios LEFT JOIN fields`, then
  `json_agg(DISTINCT jsonb_build_object(…))` of a few columns per table (no results). It checks the chain
  submission → test → scenario → field of each uploaded row with `find`/`filter`, so the order doesn't matter there;
  an unknown submission gives `NULL` columns, read with `?.`, and answers 400.
- **Not the pattern** (1:1 lookups of a child's parent or a row's existence, no product, no `DISTINCT` on JSON):
  `BenchmarkController.getBenchmarks`/`getBenchmarkById` (`LEFT JOIN suites` for `suite_id`), the setup lookups of
  `ResultsController` (`getSubmissionScore`, `getSubmissionTestScore`, `getLeaderboard`, `getTestLeaderboard`), and
  in `SubmissionController` the latest status (`LEFT JOIN LATERAL … LIMIT 1`, `submission_statuses_idx`), the
  reference and ownership checks (`UNNEST(…) LEFT JOIN`), the deadline check and `getStubmissionStatuses`. They stay.

- The joins multiply the rows (submissions × scenarios × fields × results); `DISTINCT` on `jsonb` then sorts and
  compares whole JSON objects to make them unique again. Reproduced on 2026-12-18/19 with the synthetic benchmark of
  §4.2: 4.2–7.5 s for each loader that reads a benchmark's published submissions (§4.2).
- Side effects of the pattern that the aggregator's callers see today:
  - Each array is sorted by `jsonb` order (the sort `DISTINCT` does). Leaderboard ties (stable `sort` by rank) and
    `buildCampaignItemOverview`'s "first item with rank 1" depend on that order.
  - A LEFT JOIN without a match adds one `null` element (e.g. `results` has a trailing `null` whenever a submission
    lacks a result for some scenario). Hence `(X | null)[]` in `SubmissionScenarioScoreSources` and its subtypes.
  - Unknown root IDs give one row of `NULL` columns, not an empty result; `sources.benchmarks.find` then throws a
    `TypeError`, so the endpoint answers 500 (Q-5).
- Scoring in memory: `calculateSubmissionScenarioScore` filters all of `sources.results` for every scenario of every
  submission, and `find*` scan their arrays linearly. For the issue-sized benchmark that is about 2 700 scans of
  4 800 results, the second line of the issue's table (Q-2).
- Indexes (`ts/backend/src/migration/schema/`): `results` has only its primary key `(scenario_id, test_id,
  submission_id, key)` (V3, renamed in V6); `submissions` only its primary key `id`. The `V1` indexes on `results`
  belong to the old, since replaced table.
- Tests: `aggregator-service.spec.ts` (unit: aggregation functions, `rankBoard`, `calculateSubmissionScore` on
  hand-written sources); `test/integration/aggregator-service.spec.ts` (only "throws when Postgres is offline");
  `test/integration/results.controller.spec.ts` (every endpoint above against the seed data: ranks, scores, slimming;
  for uploads "should allow posting new results", "should reject posting results that already exist", "should reject
  posting results for scenarios a restricted submission did not request").

Scope: the seven statements' SQL and the results lookup in `calculateSubmissionScenarioScore`. Scoring, ranking,
the checks in `checkValidity`, the statements that are not the pattern and the API stay as they are.

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| NFR-1 | Each statement under 100 ms | One statement per loader (and for `checkValidity`) with one CTE per table, each filtered by the IDs of its parent CTE; no joined product, no `DISTINCT`. | §4.3, §4.6 |
| NFR-2 | Same response bodies | Keep `json_agg(to_jsonb(…))` (`jsonb_build_object(…)` in `checkValidity`) and order each array by that value, the order `DISTINCT` produced; compare old and new output on seed and synthetic data. | §4.3, §4.6, §4.2 |

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 Same sources, same order.** The statements keep their result types and the arrays' element order; the
  callers, the scoring code and the upload checks don't change. Only the `null` placeholders go (REQ-2).
- **DP-2 One statement per loader.** Each loader (and `checkValidity`) stays one round trip, as today; the CTEs follow the hierarchy
  (suite → benchmark → test → scenario → field, submission → result).
- **DP-3 JSON built in Postgres, as today.** `to_jsonb` keeps the row shape the callers get today (timestamps as
  ISO strings, `jsonb` columns as objects); selecting plain rows would turn timestamps into `Date` objects.
- **DP-4 No schema change unless measured.** Indexes only where `EXPLAIN` shows a scan that grows with the data
  (Q-3).

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| Row → JSON, aggregated per table | `json_agg(to_jsonb(…))`, as today | Plain row queries mapped in TypeScript (DP-3). |
| One round trip per loader | One statement, CTEs instead of joins | One query per table (up to seven round trips). |
| Stable element order | `ORDER BY <aggregated value>` inside `json_agg`, the order `DISTINCT` gave | Sorting in TypeScript. |
| Regression check | `results.controller.spec.ts` against the seed data, incl. its upload specs | A second, new test fixture (Q-4). |

Not new on purpose: API endpoints and bodies, the `*Sources` interfaces, scoring and ranking, the upload checks, the
schema (Q-3).

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

Measured on a Postgres 19 in `$WS/cache/pg`, in a copy (`bench772`) of the migrated seed database, with one synthetic
benchmark the size of the issue's: 8 tests, 181 scenarios (one test 150), 380 fields, 15 published submissions (5 ran
all tests, 10 only the large one), 4 810 results
([synthetic-benchmark.sql](score-sources-per-table/synthetic-benchmark.sql)), plus one suite holding it.
[compare.sh](score-sources-per-table/compare.sh) writes each statement as on `main` and as rewritten (by
[statements.py](score-sources-per-table/statements.py)), compares them per column (old without `null`s equal to new,
as text, so also in order) and times each 3 times with `\timing` in `psql`:
`PATH=$WS/cache/pg/bin:$PATH sh docs/plans/score-sources-per-table/compare.sh <benchmark id> -h <socket dir> -p 55432 -U benchmarks -d bench772`.
No screenshots: nothing visible changes but the time.

Prototype results of 2026-12-19 (statements in `statements.py`):

| Statement | Request measured | Equal | Before (ms) | After (ms) |
|---|---|---|---|---|
| `loadLeaderboardSources` | the benchmark | ✅ all 6 columns | 4 565–6 440 | 24–28 |
| `loadCampaignItemOverviewSources` | the benchmark | ✅ all 6 | 4 197–4 498 | 24–32 |
| `loadCampaignOverviewSources` | the suite | ✅ all 7 | 4 836–5 629 | 24–25 |
| `loadSubmissionScoreSources` | all 15 submissions | ✅ all 6 | 4 192–4 542 | 23–25 |
| `loadSubmissionScoreSources` | 1 submission (all tests) | ✅ all 6 | 193–199 | 7 |
| `loadSubmissionTestScoreSources` | 1 submission, 8 tests | ✅ all 4 | 104–119 | 6–12 |
| `loadSubmissionScenarioScoreSources` | 1 submission, 150 scenarios | ✅ all 3 | 9–13 | 5–6 |
| `ResultsController.checkValidity` | 1 submission (all tests) | ✅ all 4 | 14–15 | 4–6 |

The built code, checked on 2026-12-19 with a throwaway spec in the Linux mirror (not committed) against the local
Postgres, seed database and `bench772`; main's statements taken from `git show main:<file>`:

| Check | Result |
|---|---|
| Every loader for every benchmark, suite and submission, all at once, and an unknown ID, against main's statement | ✅ 744 calls equal (348 seed, 396 `bench772`); the 6 unknown-ID calls were all-`NULL` on main, now `[]`. |
| `checkValidity`'s statement for every submission and an unknown one, against main's | ✅ 213 equal. |
| Every public `AggregatorService` method (leaderboards, test leaderboards, campaign overviews, submission and test scores), with main's statements and main's results scan (spied in) against the built code | ✅ 559 equal (263 seed, 296 `bench772`). |
| Public methods on `bench772`, main vs built (one run) | test leaderboard 6 297 → 76 ms; benchmark leaderboard 6 629 → 198 ms; campaign item 5 728 → 66 ms; campaign overview (all suites) 7 483 → 87 ms; all submission scores 7 256 → 76 ms. |
| S-2 alone: `buildLeaderboard` on the same sources, scan vs `findResults`, 3 runs | 197–378 → 23–29 ms, output equal. |
| `results.controller.spec.ts` (integration) on a fresh seed database (`fresh772`, all migrations), mirror's `setup.mts` pointed at it | ✅ 46 passed, the 4 new unknown-ID tests included; with main's `aggregator-service.mts` the 4 new ones fail (500). |
| `npm run check`, `npm run test-unit`, Prettier, ESLint (mirror) | ✅ 123 unit tests passed. |

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | Seven statements per table | Code review of S-1 and S-3; `npm run check`. | ✅ built, `npm run check` green (2026-12-19). | - |
| REQ-2 | Same data, same order | Per statement, `compare.sh` on `bench772`, and the same comparison for seed IDs on the seed database. CI: `results.controller.spec.ts` unchanged and green. | ✅ Built code equal to main for every loader, `checkValidity` and public method, seed and `bench772` (2026-12-19, tables above). | - |
| REQ-3 | Indexes checked | `EXPLAIN ANALYZE` of the new statements. | ✅ `results` via `results_pkey` (`scenario_id` leads), `submissions` by sequential scan (small table) (2026-12-18). | - |
| REQ-4 | One test only | Not in this PR (Q-1). | - | - |
| NFR-1 | Under 100 ms | `compare.sh`'s timings, 3 runs each. | ✅ Prototypes: 4–32 ms each, before up to 6 440 ms; built test leaderboard 76 ms end to end (2026-12-19, tables above). | - |
| NFR-2 | Same response bodies | As REQ-2; plus Q-5's unknown-ID case and the upload specs for `checkValidity`. | ✅ `results.controller.spec.ts` 46/46 on a fresh seed database (2026-12-19); CI to confirm. | - |

### 4.3 Loaders per table (REQ-1, REQ-2; Q-5)

Every loader becomes one statement of CTEs, one per table, then one column per table. `loadLeaderboardSources`:

```sql
WITH b AS (SELECT * FROM benchmarks WHERE id = ANY(${benchmarkIds})),
s AS (SELECT * FROM submissions WHERE benchmark_id IN (SELECT id FROM b) AND published = true),
t AS (SELECT * FROM tests WHERE id IN (SELECT unnest(test_ids) FROM b)),
sc AS (SELECT * FROM scenarios WHERE id IN (SELECT unnest(scenario_ids) FROM t)),
f AS (SELECT * FROM fields WHERE id IN (SELECT unnest(field_ids) FROM sc UNION SELECT unnest(field_ids) FROM t
                                        UNION SELECT unnest(field_ids) FROM b)),
r AS (SELECT * FROM results WHERE submission_id IN (SELECT id FROM s) AND scenario_id IN (SELECT id FROM sc))
SELECT
  COALESCE((SELECT json_agg(to_jsonb(b) ORDER BY to_jsonb(b)) FROM b), '[]') AS benchmarks,
  …                                                                         -- same for s, t, sc, f, r
```

- `IN (subquery)` is a semi-join: each row at most once, so no `DISTINCT` is needed.
- `ORDER BY to_jsonb(x)` gives the order `json_agg(DISTINCT to_jsonb(x))` gave (checked: equal text per column).
- `COALESCE(…, '[]')`: an empty table gives `[]`, not `NULL`. Today an empty LEFT JOIN gives `[null]`, which callers
  treat like `[]`; unknown root IDs give `NULL` columns and a 500 (Q-5).
- The other loaders differ only in their root and filters: `suites` → `benchmarks` (campaign overview), fields also
  from `campaign_field_ids` (both campaign loaders), `submissions` by IDs without `published` (submission score),
  `tests` or `scenarios` by IDs with one `submissionId` for `results` (test and scenario score).
- Whether the six statements share a helper (postgres.js fragments) or stay written out is left to S-1's review;
  the plan only fixes the SQL's shape. `checkValidity` (§4.6) stays on its own: other columns, other file.

### 4.4 Results lookup in memory (Q-2)

`calculateSubmissionScenarioScore` finds a scenario's results with the new `AggregatorService.findResults`, through
a map keyed by submission and scenario, built on the first lookup once per `sources.results` array (a
`WeakMap<(ResultRow | null)[], Map<string, ResultRow[]>>` in the service, so it goes with the request's sources),
instead of filtering all results each time. Same results in the same order, so the scores stay equal; the unit
spec's hand-written sources keep working.

### 4.5 Indexes (REQ-3; Q-3)

`EXPLAIN ANALYZE` of the new `loadLeaderboardSources` statement on `bench772`: results are read by a bitmap index
scan on `results_pkey` per scenario; `submissions` by a sequential scan (113 rows). Neither grows with the data in a
way that needs a new index now (Q-3).

### 4.6 References of uploaded results (REQ-1, REQ-2)

`ResultsController.checkValidity` gets the same shape, with its own columns:

```sql
WITH s AS (SELECT id, test_ids, scenario_ids FROM submissions WHERE id = ANY(${submissionIds})),
t AS (SELECT id, scenario_ids FROM tests WHERE id IN (SELECT unnest(test_ids) FROM s)),
sc AS (SELECT id, field_ids FROM scenarios WHERE id IN (SELECT unnest(scenario_ids) FROM t)),
f AS (SELECT id, key FROM fields WHERE id IN (SELECT unnest(field_ids) FROM sc))
SELECT
  COALESCE((SELECT json_agg(to_jsonb(s) ORDER BY to_jsonb(s)) FROM s), '[]') AS submissions,
  …                                                                         -- same for t, sc, f
```

- Each CTE selects only the columns the old `jsonb_build_object(…)` named, so `to_jsonb` of its row is the same
  object, as in the loaders. Same objects, same order (checked: equal text per column); the checks after it stay as
  they are.
- `COALESCE(…, '[]')` here too: an unknown submission gives `[]` instead of `NULL`; `sources.submissions?.find`
  returns `undefined` either way, so the answer stays 400 "Referenced submission does not exist". The type's
  `| null` stays (harmless) or goes, as S-3's review decides.

### 4.7 Review findings (phase 2)

The code review of 2026-12-19 (§9.3) found no bug in the built behaviour. Its findings tighten what the change relies
on: results correlated per submission (F-1), the unknown-ID behaviour tested for every endpoint (F-2), the results
index read-only (F-3, F-4), types that say the arrays have no `null`s (F-5), one place for the shared CTEs (F-6), the
measurement script's side effects documented (F-7), and the remaining linear lookups (F-8, from `main`). Steps S-4 to
S-10 (§11.1, phase 2).

## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 Backend: results endpoints

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

```mermaid
flowchart LR
  RC["ResultsController 🟨"] --> AS["AggregatorService 🟨"]
  RC -->|"checkValidity: result references"| SQL
  AS -->|"1 load sources"| SQL["SqlService ⬜"]
  SQL --> PG[("Postgres ⬜")]
  AS -->|"2 score, 3 rank"| AS
```

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); 🟨 modified, ⬜ unchanged.

**Motivation:** the aggregator's three stages (load, score, process) stay; only stage 1's SQL changes, and the
results lookup inside stage 2 (Q-2, DP-1). In `ResultsController` only the statement of `checkValidity` changes, not
its checks.

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| `AggregatorService` | Loads definitions, submissions and results, scores them up the hierarchy and builds leaderboards and overviews. Not for access control or slimming, which stay in `ResultsController`. | 🟨 modified: leaderboards, campaign overviews and submission scores load in milliseconds instead of seconds, with the same numbers. |
| `ResultsController` | Serves the results endpoints, slims them per setup and role, and checks uploaded results against the submission's tests, scenarios and fields. Not for scoring, which is `AggregatorService`'s. | 🟨 modified: a results upload is checked with fewer rows read, with the same answer. |

No data model change: the `*Sources` interfaces and the API types stay as they are.

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `main` `bdb7dc74`. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | Loading a hierarchy as one statement of per-table CTEs, each array ordered by its aggregated value, `COALESCE`d to `[]`. | §4.3, §4.6 |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

None for callers: the API bodies and the `*Sources` interfaces stay. Visible only inside the backend: the source
arrays lose their `null` placeholders (every reader skips them already, §2.2). A results request for unknown IDs
answers 200 with empty items instead of 500 (Q-5); no migration needed, no caller relies on the 500. A results
upload keeps its answers (§4.6).

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

✅ ~~**(Q-1) Score only the requested test for a test leaderboard (issue proposal 2) in this PR?**~~ **Decided 2026-12-18:** a), a follow-up (§1.4).
- a) No; follow-up. After S-1 the statement takes ~25 ms; the rest is scoring in memory (Q-2).
- b) Yes, loading only the submissions that ran the test. Their totals (`scorings`) would then be ranked among
  those submissions only, not among all of the benchmark's: the response changes.
- c) Yes, keeping the totals' ranks: needs every published submission's total, i.e. the same data as today; saves
  little.

*Proposal:* a). The test page reads only the test's scorings, but the API returns the totals too (C-1).

✅ ~~**(Q-2) Also fix the in-memory results scan (§4.4) in this PR?**~~ **Decided 2026-12-18:** a), as S-2.
- a) Yes, as S-2: a map per `sources`, same results and order; measured before and after.
- b) No; follow-up.

*Proposal:* a). It is the issue's second line (0.33–0.74 s) and grows the same way as the query did.

💡 **(Q-3) Add indexes (issue proposal 3)?**
- a) No migration; record the `EXPLAIN` result (§4.5) and leave indexes to a follow-up if production plans show
  scans of `results`.
- b) Add `results (submission_id)` and `submissions (benchmark_id)` in a `V22` migration.

*Proposal:* a). The new statements reach `results` through its primary key; `submissions` is small (DP-4). Blocks no step.

✅ ~~**(Q-4) How to guard that the new loaders return the same sources?**~~ **Decided 2026-12-18:** a), local comparison per loader, the existing controller specs in CI. Applies to `checkValidity` too since 2026-12-19 (its upload specs).
- a) Locally, once, per loader: old and new statement compared on the seed database and `bench772` (§4.2); in CI,
  the existing `results.controller.spec.ts`, which checks every endpoint's ranks and scores on the seed data.
- b) As a), plus an integration spec that keeps the old six statements as a reference and compares them with the
  loaders for the seed IDs.

*Proposal:* a). b) keeps the slow SQL in the repo as test code; the controller specs already fail on a changed
score or rank.

✅ ~~**(Q-5) Unknown IDs: empty result or 500, as today?**~~ **Decided 2026-12-18:** a), empty result, 200, with an integration test.
- a) `COALESCE(…, '[]')`: unknown IDs give empty sources, so the endpoints answer 200 with an empty leaderboard or
  overview, as the loaders' own `?? { … : [] }` fallbacks intend. Plus an integration test.
- b) Keep `NULL` columns, so they still throw.

*Proposal:* a). A 500 from a `TypeError` is no deliberate answer.

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-18 | ✅ A test leaderboard keeps scoring all published submissions of the benchmark; scoring one test only is a follow-up (Q-1, §1.4). | Loading only the test's submissions changes the totals' ranks in the response (C-1); keeping them needs the same data as today. | REQ-4 not built; limitation in §2.1. |
| 2026-12-18 | ✅ The in-memory results scan is fixed in this PR (Q-2, §4.4). | It is the issue's second line and grows like the query did. | S-2. |
| 2026-12-18 | ✅ Same sources checked by a local old/new comparison per loader, plus the existing `results.controller.spec.ts` in CI (Q-4, §4.2). | A reference spec would keep the slow SQL in the repo as test code; the controller specs fail on a changed score or rank. | No new reference spec; the comparison's result goes into §4.2. |
| 2026-12-18 | ✅ Unknown IDs give empty sources and a 200 (Q-5, §4.3). | Today's 500 comes from a `TypeError`, not a deliberate answer; the loaders' `?? { … : [] }` fallbacks intend empty sources. | `COALESCE(…, '[]')` per column; integration test in S-1; behaviour change in §8.2. |
| 2026-12-19 | ✅ The plan covers every statement of the pattern in the repo, not only the six loaders the issue names (chenkins: "same pattern in other queries as well"; REQ-1, §3). | The search found one more, `ResultsController.checkValidity`, on every results upload; the other joins are 1:1 lookups. | S-3; `ResultsController` modified (§5.1); measured with the others (§4.2). Q-4 and Q-5 apply to it unchanged. |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

PR [#774](https://github.com/flatland-association/flatland-benchmarks/pull/774), based on `main` bdb7dc74. Code
review findings (F-1–F-8) were added on 2026-12-19, at 7ae25a2a; their line numbers refer to it (`/code-review` at
medium: F-1, F-3–F-5, F-8; the custom review's own checks: F-2, F-5's dead fallbacks, F-6, F-7). F-1–F-8 were
fixed together in 886cc20c (S-4–S-10, one commit). PR review (CleverManu, approved, 2026-12-19): one review thread
(F-9); no conversation comments, review bodies or TODOs. In Fixed: ✅ fixed, ⏭️ taken over by a
follow-up (§1.4), empty for open; "resolved" in Source marks threads resolved and checkboxes ticked on GitHub; ⚠️
marks a comment resolved on GitHub without a code change and without a reason; ❌ next to ✅ a finding fixed in the
code whose PR comment is not resolved yet.

| Fixed | ID | Source | Category | Severity | Finding | Commit message |
|---|---|---|---|---|---|---|
| ✅ | F-1 | code review | robustness | Low | `ts/backend/src/app/features/services/aggregator-service.mts:271,316,359,403`: the `r` CTE loads the results of every submission in `s` for every scenario in `sc`. The old join only loaded a submission's results for the scenarios of its own benchmark. With submissions of several benchmarks (`getSubmissionScore` of several IDs, a leaderboard of several benchmarks, a campaign overview), a submission's result rows for another benchmark's scenarios would now be loaded. Not reachable through the API (the upload check only accepts scenarios of the submission's tests, the submission check only tests of its benchmark), and scoring ignores them, as `findResults` is keyed by submission and scenario; the multi-benchmark comparisons were equal. Fix: correlate `r` per submission, `(submission_id, scenario_id) IN (SELECT s.id, unnest(t.scenario_ids) FROM s JOIN b ON b.id = s.benchmark_id JOIN t ON t.id = ANY(b.test_ids))`. Fixed in 886cc20c (S-4). | `fix(backend): load a submission's results only for its own benchmark, and index and type the loaded sources.` |
| ✅ | F-2 | code review | test-coverage | Low | `ts/backend/test/integration/results.controller.spec.ts:441-485`: the new tests cover unknown benchmark and suite IDs only. Unknown test or scenario IDs of a known, readable submission (`GET /results/submissions/:submission_id/tests/:test_ids`, `…/scenarios/:scenario_ids`) also reached `NULL` sources on `main` (a `TypeError`, 500) and now answer empty scorings (200), untested. Fix: two integration tests. Fixed in 886cc20c (S-5). | `fix(backend): load a submission's results only for its own benchmark, and index and type the loaded sources.` |
| ✅ | F-3 | code review | robustness | Low | `ts/backend/src/app/features/services/aggregator-service.mts:509`: `findResults` returns the array stored in its index. A caller that sorts or pushes to it changes what every later lookup for the same submission and scenario returns, e.g. which value `aggregateScore`'s `results.find` picks. No caller does today. Fix: return `readonly ResultRow[]` and freeze the indexed arrays. Fixed in 886cc20c (S-6). | `fix(backend): load a submission's results only for its own benchmark, and index and type the loaded sources.` |
| ✅ | F-4 | code review | robustness | Low | `ts/backend/src/app/features/services/aggregator-service.mts:493-507`: the index is built once per `sources.results` array and never rebuilt; a change to the array after the first lookup is ignored. Only the doc comment says so; no check, no test. Fix, with F-3: freeze `sources.results` when the index is built, so a later change throws instead of being ignored. Fixed in 886cc20c (S-6). | `fix(backend): load a submission's results only for its own benchmark, and index and type the loaded sources.` |
| ✅ | F-5 | code review | type-hints | Low | `ts/backend/src/app/features/services/aggregator-service.mts:26-28,212,237,281,326,369,414,498`, `ts/backend/src/app/features/controller/results.controller.mts:786-789,805,814`: the statements now always return one row of arrays without `null`s, but the types still say `(X \| null)[]` and `[] \| null`, the loaders keep their `sources ?? { … }` fallbacks, `findResults` skips `null`s, and `checkValidity` reads with `?.`. Dead code, and a later regression to `null` would not be caught by the compiler. Fix: narrow the types, drop the fallbacks and the `?.`; the unit spec's hand-written sources lose their `null` entries. Fixed in 886cc20c (S-7). | `fix(backend): load a submission's results only for its own benchmark, and index and type the loaded sources.` |
| ✅ | F-6 | code review | design | Low | `ts/backend/src/app/features/services/aggregator-service.mts:250-421`: the four loaders that read submissions repeat the same `t`, `sc`, `f` and `r` CTEs (13 lines each) and the same `COALESCE(json_agg(…))` column lines (six or seven each); the plan left a shared helper to this review (§4.3). Fix: one private method, `benchmarkSourcesQuery`, that follows the loaders' own `b` and `s` CTEs and builds the rest (flags: add `campaign_field_ids`, select `suites`). Fixed in 886cc20c (S-8). | `fix(backend): load a submission's results only for its own benchmark, and index and type the loaded sources.` |
| ✅ | F-7 | code review | docs | Low | `docs/plans/score-sources-per-table/compare.sh:7,10`: the script inserts a suite (`Suite772`) into the database it compares on and leaves its statements in a `mktemp -d` folder, but its header says neither. Fix: say both in the header. Fixed in 886cc20c (S-9). | `fix(backend): load a submission's results only for its own benchmark, and index and type the loaded sources.` |
| ✅ | F-8 | code review | performance | Low | `ts/backend/src/app/features/services/aggregator-service.mts:430-475`: `findField`, `findScenario`, `findTest`, `findSubmission` and `findBenchmark` still scan their arrays on every lookup; only the results got an index. For the issue-sized benchmark, scoring takes 23-29 ms in total with this PR (§4.2), so the gain left is small. On `main` the same scans ran as well. Fix: the same per-array index for them (and `findSuite`), `findById`. Fixed in 886cc20c (S-10). | `fix(backend): load a submission's results only for its own benchmark, and index and type the loaded sources.` |
| ✅ ❌ | F-9 | PR review [r4987718197](https://github.com/flatland-association/flatland-benchmarks/pull/774#discussion_r4987718197) (CleverManu) | process | Low | `docs/plans/score-sources-per-table/compare.sh:1`: the PR description's last "Carried out" row names 886cc20c, but the commit was not on the remote branch yet (head 7ae25a2a). Fix: none in the code; 886cc20c was pushed after the comment and is the PR's head now, so the row stays. Reply in the thread. | - |

Issue references: the PR relates to #772 (it leaves the issue's proposal 2 to a follow-up, §1.4). The code refers to
#772 in four comments (`aggregator-service.mts`: `benchmarkSourcesQuery`, `findById`, `findResults`;
`results.controller.mts`: `checkValidity`) as the reason for the design, not as open work.

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

- **Sources** (`SubmissionScoreSources` and its sub- and supertypes): the rows a score needs, as arrays per table.
  Not the scores themselves.
- **Loader** (`load*Sources`): the `AggregatorService` method that reads the sources for one kind of request in one
  SQL statement.
- **Joined product:** the rows of today's `LEFT JOIN` chain, one per submission × scenario × field × result.
- **Statement of the pattern:** a statement that builds a joined product and makes it unique again with
  `json_agg(DISTINCT …)`: the six loaders and `checkValidity`'s (§3). Not a plain 1:1 `JOIN` lookup.
- **Placeholder `null`:** the `null` element a LEFT JOIN without a match adds to a `json_agg` array.

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

#### Phase 1: Load per table ✅

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-1 | - | The six loaders as per-table CTEs (§4.3); old/new comparison per loader (§4.2); integration test for unknown IDs (Q-5). | performance | High | `perf(backend): load the aggregator's sources per table instead of one joined product.` | 48b03a71 | - | - |
| ✅ S-2 | - | Results lookup by submission and scenario (§4.4); measured before and after. | performance | Medium | `perf(backend): look up a scenario's results by key instead of scanning all results.` | f130ae02 | S-1 | - |
| ✅ S-3 | - | `checkValidity`'s statement as per-table CTEs (§4.6); old/new comparison (§4.2); the upload specs stay green. | performance | Low | `perf(backend): load the references of uploaded results per table instead of one joined product.` | ac05da47 | - | - |

#### Phase 2: Review findings ✅

The code review findings of §9.3, one step each (F-3 and F-4 share one), fixes first, then refactorings and docs.
All seven were committed together, in 886cc20c (`fix(backend): …`), at the user's request.

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-4 | F-1 | Correlate the `r` CTE per submission with its own benchmark's scenarios, in the four loaders that read submissions; rerun the comparison with submissions of several benchmarks. | robustness | Low | `fix(backend): load a submission's results only for the scenarios of its own benchmark.` | 886cc20c | - | - |
| ✅ S-5 | F-2 | Integration tests for unknown test and scenario IDs of a known submission. | test-coverage | Low | `test(backend): cover unknown test and scenario IDs of a known submission.` | 886cc20c | - | - |
| ✅ S-6 | F-3, F-4 | `findResults` returns `readonly ResultRow[]` and freezes `sources.results` and its indexed arrays; a unit spec that a change after the first lookup throws. | robustness | Low | `refactor(backend): keep the loaded results and their index read-only.` | 886cc20c | - | - |
| ✅ S-7 | F-5 | Narrow the sources' types to arrays without `null`; drop the `?? { … }` fallbacks, `findResults`' null check and `checkValidity`'s `?.`. | type-hints | Low | `refactor(backend): type the loaded sources as arrays without nulls.` | 886cc20c | S-6 | - |
| ✅ S-8 | F-6 | One private method builds the shared CTEs and columns of the four loaders that read submissions. | design | Low | `refactor(backend): share the CTEs of the aggregator's loaders.` | 886cc20c | S-4 | - |
| ✅ S-9 | F-7 | `compare.sh`'s header says that it adds a suite and where it leaves the statements; `statements.py`'s results CTE follows S-4. | docs | Low | `docs(plans): say what compare.sh writes.` | 886cc20c | - | - |
| ✅ S-10 | F-8 | A per-array index for `findField`, `findScenario`, `findTest`, `findSubmission`, `findBenchmark`, as for the results; measured before and after. | performance | Low | `perf(backend): look up the definitions the aggregator scores by ID instead of scanning them.` | 886cc20c | S-6 | - |

## 12. Change inventory

*Every file the change adds, modifies, renames or removes, and what stays unchanged on purpose.*

### 12.1 New files

*The files the change adds, and what each adds.*

| File | Adds |
|---|---|
| `docs/plans/score-sources-per-table.md` | This plan. |
| `docs/plans/score-sources-per-table/synthetic-benchmark.sql` | The issue-sized benchmark for the measurement (§4.2). |
| `docs/plans/score-sources-per-table/statements.py` | Writes each of the seven statements before and after, and their comparison (§4.2). |
| `docs/plans/score-sources-per-table/compare.sh` | Runs the comparisons and timings (§4.2). |

### 12.2 Modified files

*The files the change modifies, and what changes in each.*

| File | Changes |
|---|---|
| `ts/backend/src/app/features/services/aggregator-service.mts` | S-1: the six `load*Sources` statements. S-2: `findResults` and its `resultsIndex`, used by `calculateSubmissionScenarioScore`. |
| `ts/backend/src/app/features/controller/results.controller.mts` | S-3: `checkValidity`'s statement. |
| `ts/backend/test/integration/results.controller.spec.ts` | S-1: "should return empty boards for unknown IDs": benchmark and test leaderboard, campaign item board, campaign leaderboard (Q-5). |
| `ts/backend/src/app/features/services/aggregator-service.spec.ts` | S-2: `findResults` against the scan it replaces (several submissions, scenarios, a `null`), and one index per results array. |

Unchanged on purpose: the statements that are not the pattern (§3: `benchmark.controller.mts`,
`submission.controller.mts`, the setup lookups in `results.controller.mts`), `ts/common/api-endpoints.ts`, the
swagger docs, the schema migrations, `docs/ARCHITECTURE.md` (no schema change).
