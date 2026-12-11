# Define the railway scenarios that the AF-051 and RS-058 runners use

> **Status:** plan of 2026-12-10, built 2026-12-10. Based on `main` 3073de38 (the remote `main` a8546953 adds only the #745
> merge, which touches no file of this plan) and `ai4realnet-orchestrators` `main` 772cb98. No issue. Branch
> `fix/ai4realnet-railway-scenario-definitions` (in both repos), no PR yet. Open questions: none.
>
> **Why:** a railway submission for KPI-AF-051 runs all 70 scenarios and then fails at the upload, because FAB rejects
> the whole batch with "Referenced scenario is not available". FAB defines one scenario with one score field for that
> test, while the orchestrator runs 70 other scenarios with three score fields. KPI-RS-058 has the same mismatch.

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

No issue. The goal, from the railway orchestrator's log on `main` (2026-12-09):

> Task Railway[24006fa1-…] raised unexpected: TaskExecutionError('Run submission 24006fa1-… for test
> ['b2e91a79-1390-414f-bf5d-8a6fd93c6080'] on submission data URL
> ghcr.io/flatland-association/flatland-baselines-random:v4.3.0-py3.12 failed with (400) … Referenced scenario is not
> available')

Requirements:

- **REQ-1** FAB defines every scenario that the KPI-AF-051 railway runner runs, with every score key it uploads
  (`primary`, `punctuality`, `success_rate`).
- **REQ-2** The same for KPI-RS-058 (`primary`, `gained_success_rate`, `gained_punctuality`).
- **REQ-3** The orchestrator's scenario IDs for both tests are the ones FAB defines, so their uploads are accepted.
- **REQ-4** The deployments get the new definitions.

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

| ID | Priority | Quality goal | Scenario |
|---|---|---|---|
| NFR-1 | 1 | No other test changes. | The regenerated SQL differs from `main` only in the rows of KPI-AF-051 and KPI-RS-058 (railway). |
| NFR-2 | 2 | A drift like this is caught before a deployment. | A scenario ID that two railway test runners share, or that a runner can't load, fails the orchestrator's unit tests. |

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| FAB maintainer, operator of the deployments | Christian Eichenberger | AF-051 and RS-058 railway runs end with results; a nightly end-to-end run can use them (#746). |
| KPI-AF-051 railway author | Marius Captari (orchestrator PRs #36, #45, #60) | The 70 scenarios and the three scores stay as implemented. |
| KPI-RS-058 railway author | Sebastiaan De Peuter (orchestrator PR #33) | The 50 scenarios and the three scores stay as implemented. |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| A CI check that compares the orchestrator's definitions with FAB's (`orchestrators.txt` or `ai4realnet_definitions.json`). | Crosses the two repos; NFR-2's unit test catches the shared-ID case already. | §2.2 | - | - |
| Re-check the other KPIs' runners against the CSV after each new KPI. | Done by hand for all domains on 2026-12-10 (§3), only AF-051 and RS-058 differ. | §3 | - | - |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | `definitions/ai4realnet/KPIs_database_cards.csv` is the source of FAB's ai4realnet definitions. | convention | `gen_ai4realnet_benchmarks_sql.py` generates `ai4realnet_definitions.json`/`.sql`, `orchestrators.txt` and the truncated `V13.2__ai4realnet_example.sql` from it (`CLAUDE.md`, "Benchmark/competition definitions"). |
| C-2 | A scenario row belongs to one test. | technical | `scenarios.field_ids` is one list per scenario ID, and `checkValidity` of the results controller checks each score key against it. The CSV has no scenario ID in two tests (checked 2026-12-10). |
| C-3 | Deployment images carry the schema only. | organisational | `deployment/backend/Dockerfile` ("If required, mount demo data at run time"). The definitions reach a deployment by an operator applying `ai4realnet_definitions.sql`, whose statements are upserts (`ON CONFLICT … DO UPDATE`). |
| C-4 | Two repos. | organisational | The runners and their scenario lists live in `ai4realnet-orchestrators`; a second PR there. |

### 2.1 Limitations

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

- Nothing in CI compares the two repos' definitions; NFR-2 catches only IDs shared between tests or missing from a
  runner's scenario map (follow-up in §1.4).

### 2.2 Assumptions

*What must hold for the design to be correct, but is not checked in code.*

Not checked in code; they hold by construction of the definitions workflow (C-1, C-3).

- The deployments define KPI-AF-051 and KPI-RS-058 as the repo's `ai4realnet_definitions.sql` does (one scenario,
  `primary` only). Checked before applying (§4.2, REQ-4).
- No results are stored for these two tests' scenarios: every upload so far was rejected as a whole.
- The scenario files (`Test_XX/Level_Y.pkl`) on the orchestrator's scenario volume stay as they are; only the IDs
  that point to them change.

## 3. Context and scope (checked 2026-12-10 on `main` 3073de38 and `ai4realnet-orchestrators` `main` 772cb98)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

- **FAB definitions:** `definitions/ai4realnet/KPIs_database_cards.csv` has one row per scenario field. KPI-AF-051
  railway (test `b2e91a79-…`) and KPI-RS-058 railway (test `1cbf44c3-…`) have one row each: one scenario
  (`1f2b1af1-…` and one other), one field `primary`, test aggregation `MEAN`, benchmark aggregation `NANMEAN`.
- **Generator:** `gen_ai4realnet_benchmarks_sql.py`'s `main()` writes the JSON, the SQL, `orchestrators.txt` (the
  `Orchestrator(test_runners={…})` code with each test's scenario IDs) and `V13.2__ai4realnet_example.sql` (two
  scenarios per test, for the docker-compose stack). Its `explode_row(csv, start_row, num_scenarios,
  additional_keys, primary_override)` turns one CSV row into `num_scenarios` scenarios with fresh UUIDs and one row
  per extra score key. It reads the CSV with `index_col=[0]` and concatenates with `ignore_index=True`, which drops
  the `ID` column: as it stands, it can't be run on today's CSV (dry run, 2026-12-10). A plain
  `read_csv`/`to_csv(index=False)` round trip leaves the CSV byte for byte unchanged.
- **Generated files vs. the CSV:** regenerating from `main`'s unchanged CSV gives the same `ai4realnet_definitions.sql`
  statements (only DF-016's are formatted differently), but a different `V13.2__ai4realnet_example.sql`: its NF-045
  part was edited by hand to keep scenario `e28dc7e5` (the one `integrationtests/orchestrator_definitions.py`
  lists) instead of the generated second scenario.
- **Orchestrator** (`ai4realnet_orchestrators/railway/`):
  - `orchestrator_definitions.py` lists 70 scenario IDs for AF-051 and 50 for RS-058.
  - `test_runner_kpi_af_051_railway.py`'s `load_scenario_data` maps each ID to `Test_{00,01,02,03,04,06,08}/Level_{0-9}.pkl`;
    `run_scenario` returns `primary`, `punctuality`, `success_rate`.
  - `test_runner_kpi_rs_058_railway.py`'s `load_scenario_data` maps 50 IDs to `.pkl` files; `run_scenario` returns
    `primary`, `gained_success_rate`, `gained_punctuality`.
  - Where the IDs come from: orchestrator PR #12 (2025-09-24) took both tests from FAB's `orchestrators.txt`,
    commented out, with FAB's single scenario each (`1f2b1af1`, `7a1c9dac`). PR #33 (RS-058, 2026-06-03) replaced
    that by 50 of KPI-PF-026's scenario IDs, PR #36 (AF-051, 2026-06-22) by 70 of KPI-NF-045's then 150; each ID
    maps to the same `.pkl` as in the runner it was taken from. Neither PR changed FAB's CSV.
  - FAB later cut NF-045 to 50 (#683) and DF-016 to 25 (#715), and gave DF-016 24 of the old NF-045 IDs (#699): today
    35 of AF-051's IDs are scenarios of DF-016 or NF-045, the other 35 are in no FAB test. All 50 of RS-058's are
    PF-026's (e.g. `5a60713d`, PF-026's "Scenario 000" since 2025-08-27). None of the 120 is a scenario of its own
    test in FAB.
  - `integrationtests/orchestrator_definitions.py` lists two of the AF-051 IDs; the railway integration test runs
    only KPI-PF-026.
- **Comparison of all domains** (runners on `main` against the CSV, by the generator's own parser): every other
  railway, ATM and power grid test matches exactly.
- **FAB's checks** (`results.controller.mts`, `checkValidity`): a result's scenario must be in the test's
  `scenario_ids` ("Referenced scenario is not available"), and its key in the scenario's fields. The orchestrator
  uploads one batch per test (`orchestrator.py`), so one unknown scenario loses all results of the test.

Scope: the CSV rows and generated files of the two tests here, and the two runners' scenario IDs in the orchestrator.
The runners' logic, the other tests and FAB's code stay as they are.

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| NFR-1 | Only two tests change. | Expand the two CSV rows with the existing `explode_row`, then regenerate. | §4.3 |
| NFR-2 | Drift caught. | A unit test in the orchestrator over all railway runners. | §4.4 |

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 FAB's CSV owns the IDs, the orchestrator follows.** New scenario IDs come from the CSV, and
  `orchestrators.txt` carries them into the orchestrator, as for every other test. (Q-1)
- **DP-2 Every key a runner uploads is a scenario field.** FAB checks keys per scenario, so the CSV gets one row per
  scenario and key; the runners keep their outputs. (Q-2)
- **DP-3 One scenario belongs to one test** (C-2). The reused IDs get new ones; the other tests keep theirs.

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| 70 and 50 scenarios with three keys each | `explode_row(…, additional_keys=…)`, with a one-line fix | Hand-written CSV rows or a new script |
| Getting the IDs into the orchestrator | The generated `orchestrators.txt` | Copying IDs by hand from the SQL |
| Updating a deployment | Applying `ai4realnet_definitions.sql` (upserts) | A new migration or an admin endpoint |

Not new on purpose: FAB's schema, API and checks; the test and benchmark aggregations (`primary`, `MEAN`/`NANMEAN`);
the runners' scenario files and logic.

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

No screenshots: nothing in the UI changes beyond the scenario counts.

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | AF-051's scenarios and keys in FAB. | The comparison of §3 (runner IDs against the CSV, by the generator's parser) shows no mismatch; the CSV has three keys per AF-051 scenario. | ✅ 2026-12-10: 70 scenarios × `primary`, `punctuality`, `success_rate`; no mismatch in any domain. | - |
| REQ-2 | RS-058's scenarios and keys in FAB. | As REQ-1. | ✅ 2026-12-10: 50 scenarios × `primary`, `gained_success_rate`, `gained_punctuality`. | - |
| REQ-3 | The orchestrator uses FAB's IDs. | `orchestrator_definitions.py` equals the regenerated `orchestrators.txt` for the two tests; unit tests (§4.4). | ✅ locally: same IDs in the same order; railway unit tests 93 passed. | - |
| REQ-4 | Deployments updated. | Before: `GET /tests/b2e91a79-…` and `/tests/1cbf44c3-…` show one scenario. After applying the SQL and deploying the orchestrator: an AF-051 submission restricted to one scenario (#746) ends with results. | 💡 | - |
| NFR-1 | Only two tests change. | Generator data before and after: only these two tests differ; the SQL diffs touch only their statements. | ✅ 2026-12-10: 156 tests, 2 changed; in both SQL files only the 2 tests' and 2 placeholder scenarios' statements change, all others byte for byte the same. | - |
| NFR-2 | Drift caught. | The new unit test fails on `main`'s definitions (shared IDs) and passes on the branch. | ✅ locally: on `main` "Scenario bb6302f1-… is in tests 6ff3c588-… and b2e91a79-…"; passes on the branch. | - |

### 4.3 FAB definitions (REQ-1, REQ-2, NFR-1; Q-1, Q-2)

- Fix `explode_row` to keep the `ID` column: `pd.read_csv(csv)` instead of `index_col=[0]`; its callers write with
  `to_csv(csv, index=False)` (both are in `if False:` blocks of `main()`, which stay switched off).
- Expand the two CSV rows, RS-058's first (it is below AF-051's, so AF-051's row index doesn't move), by a one-off
  call of `explode_row` (not committed):
  - RS-058: 50 scenarios, `additional_keys` `gained_success_rate`, `gained_punctuality`.
  - AF-051: 70 scenarios, `additional_keys` `punctuality`, `success_rate`.
  - `primary` stays the first key, so the test field and its aggregation stay `primary`. The first scenario keeps
    FAB's current ID (`1f2b1af1`, `7a1c9dac`); the others get new UUIDs.
- Run the generator. Commit the CSV, the JSON and `orchestrators.txt` as generated; of the two SQL files, only the
  hunks of the two tests, so the existing hand edit in V13.2 (NF-045) and the formatting of DF-016 stay (NFR-1).
- Dry run (2026-12-10, scratch copy): only KPI-AF-051 and KPI-RS-058 (railway) change in the generator's data; 156
  tests before and after; all other statements stay in the same order.

### 4.4 Orchestrator (REQ-3, NFR-2; Q-1)

- In `orchestrator_definitions.py`, take the two tests' `scenario_ids` from `orchestrators.txt`.
- In both runners' `load_scenario_data`, replace the keys in order: the i-th new ID maps to the file the i-th old ID
  mapped to (`Test_00/Level_0.pkl` first).
- In `integrationtests/orchestrator_definitions.py`, use AF-051's first two new IDs (the ones V13.2 keeps).
- A unit test over `railway_orchestrator.test_runners`: no scenario ID in two test runners, and every scenario ID of
  AF-051 and RS-058 resolves in its runner's `load_scenario_data`.

### 4.5 Diff sketch

Illustrative: the new UUIDs come from the dry run, the real ones from the generator run of S-1.

FAB, `definitions/ai4realnet/gen_ai4realnet_benchmarks_sql.py`:

```diff
 def explode_row(csv, start_row: int, num_scenarios: int, additional_keys=None, primary_override=None):
-  df = pd.read_csv(csv, index_col=[0])
+  df = pd.read_csv(csv)  # keep the ID column; write back with to_csv(csv, index=False)
```

FAB, `definitions/ai4realnet/orchestrators.txt` (generated; same for the JSON and the SQL):

```diff
         # KPI-AF-051: AI-Agent Scalability Testing (Railway)
         "b2e91a79-1390-414f-bf5d-8a6fd93c6080": TestRunner_KPI_AF_051_Railway(
-            test_id="b2e91a79-…", scenario_ids=['1f2b1af1-dc36-49ae-9322-e61656951545'], benchmark_id="16706c82-…"
+            test_id="b2e91a79-…", scenario_ids=['1f2b1af1-dc36-49ae-9322-e61656951545', 'e8133acc-0f76-…', 'e08dfca1-31f4-…', …70 IDs], benchmark_id="16706c82-…"
         ),
```

FAB, `definitions/ai4realnet/KPIs_database_cards.csv`: AF-051's one row becomes 210 (70 scenarios × `primary`,
`punctuality`, `success_rate`), RS-058's one row 150 (50 × `primary`, `gained_success_rate`, `gained_punctuality`);
scenario names `Scenario 000` … `Scenario 069`. Dry run: 2 hunks, +2121 lines (multi-line descriptions).

FAB, `ai4realnet_definitions.sql` (and the two tests' hunks in V13.2, with their first two scenarios):

```diff
 INSERT INTO tests (id, name, description, field_ids, scenario_ids, loop, queue)
-    VALUES ('b2e91a79-…', 'KPI-AF-051: …', '…', array['efee7a16-…']::uuid[], array['1f2b1af1-…']::uuid[], 'CLOSED', 'Railway')
+    VALUES ('b2e91a79-…', 'KPI-AF-051: …', '…', array['efee7a16-…']::uuid[], array['1f2b1af1-…', 'e8133acc-…', …70]::uuid[], 'CLOSED', 'Railway')
     ON CONFLICT(id) DO UPDATE SET …, scenario_ids=EXCLUDED.scenario_ids, …;
+INSERT INTO fields … VALUES ('<new>', 'punctuality', 'Secondary scenario score (raw values): punctuality', …);
+INSERT INTO scenarios … VALUES ('e8133acc-…', 'Scenario 001 - …', '…', array['<primary>', '<punctuality>', '<success_rate>']::uuid[]);
```

`ai4realnet-orchestrators`, `railway/orchestrator_definitions.py` (from `orchestrators.txt`):

```diff
     "b2e91a79-1390-414f-bf5d-8a6fd93c6080": TestRunner_KPI_AF_051_Railway(
       test_id="b2e91a79-1390-414f-bf5d-8a6fd93c6080", scenario_ids=[
         # Test_00: 2 cities, 7 agents
-        'bb6302f1-0dc2-43ed-976b-4e5d3126006a', 'f84dcf0c-4bde-460b-9139-ea76e3694267', …
+        '1f2b1af1-dc36-49ae-9322-e61656951545', 'e8133acc-0f76-…', …
```

`ai4realnet-orchestrators`, `railway/test_runner_kpi_af_051_railway.py` (same for RS-058; the i-th new ID takes the
i-th file, the files and comments stay):

```diff
     return {
       # Test_00: 2 cities, 7 agents, 30x30
-      "bb6302f1-0dc2-43ed-976b-4e5d3126006a": ["Test_00/Level_0.pkl", {'n_cities': 2, 'n_agents': 7}],
-      "f84dcf0c-4bde-460b-9139-ea76e3694267": ["Test_00/Level_1.pkl", {'n_cities': 2, 'n_agents': 7}],
+      "1f2b1af1-dc36-49ae-9322-e61656951545": ["Test_00/Level_0.pkl", {'n_cities': 2, 'n_agents': 7}],
+      "e8133acc-0f76-…": ["Test_00/Level_1.pkl", {'n_cities': 2, 'n_agents': 7}],
```

`ai4realnet-orchestrators`, new unit test (PAT-1):

```python
def test_railway_scenario_ids_unique_and_loadable():
    seen = {}
    for test_id, runner in railway_orchestrator.test_runners.items():
        for scenario_id in runner.scenario_ids:
            assert seen.setdefault(scenario_id, test_id) == test_id, f"{scenario_id} in {seen[scenario_id]} and {test_id}"
    for test_id in ("b2e91a79-1390-414f-bf5d-8a6fd93c6080", "1cbf44c3-0c82-4f9e-9857-c7c1d96d3ab9"):  # AF-051, RS-058
        runner = railway_orchestrator.test_runners[test_id]
        for scenario_id in runner.scenario_ids:
            runner.load_scenario_data(scenario_id)  # KeyError if not mapped
```

## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 Definitions flow

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

```mermaid
flowchart LR
  csv["KPIs_database_cards.csv (modified)"] --> gen["gen_ai4realnet_benchmarks_sql.py (unchanged)"]
  gen --> sql["ai4realnet_definitions.sql and V13.2 (modified)"]
  gen --> txt["orchestrators.txt (modified)"]
  sql --> db[("FAB database (updated by the operator)")]
  txt --> od["orchestrator_definitions.py (modified)"]
  od --> runners["AF-051 and RS-058 runners (modified IDs)"]
  runners -- "results" --> db
  style csv fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
  style sql fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
  style txt fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
  style od fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
  style runners fill:#fff3bf,stroke:#e67700,stroke-width:2px,stroke-dasharray:4 2,color:#000
  style gen fill:#f1f3f5,stroke:#868e96,color:#000
  style db fill:#f1f3f5,stroke:#868e96,color:#000
```

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); yellow, dashed: modified; grey:
unchanged.

**Motivation:** the CSV stays the one source (C-1, DP-1); both repos get their part from the generator.

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| `KPIs_database_cards.csv` | The ai4realnet suites, KPIs, tests, scenarios and score fields. Not the scenario files or the runners' logic. | 🟨 modified: AF-051 and RS-058 railway have all their scenarios and score keys. |
| Generated definitions (`ai4realnet_definitions.json`/`.sql`, `V13.2__ai4realnet_example.sql`, `orchestrators.txt`) | What FAB loads and what the orchestrator copies. Not edited by hand. | 🟨 modified: regenerated. |
| `railway/orchestrator_definitions.py` (orchestrator) | Which runner runs which scenarios per railway test. Not the scenario files. | 🟨 modified: AF-051 and RS-058 use FAB's IDs. |
| AF-051 and RS-058 railway runners (orchestrator) | Run one KPI's scenarios and compute its scores. Not where the IDs come from. | 🟨 modified: their scenario maps use FAB's IDs, the files stay. |

## 7. Deployment view

*Where the components run and how they are delivered, when the change touches it.*

- FAB: the operator applies the regenerated `ai4realnet_definitions.sql` to each ai4realnet deployment's database
  (upserts; C-3). This adds the new scenarios and fields and updates the two tests' `scenario_ids`. It doesn't remove
  the unused scenario rows of the old definition.
- Orchestrator: the railway worker is redeployed with the orchestrator PR.
- Order: either first. Until both are in place, uploads of the two tests stay rejected, as today.

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `main`. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | A unit test in the orchestrator that railway runners share no scenario IDs and can load all of theirs. | §4.4 |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

- The scenario IDs of KPI-AF-051 and KPI-RS-058 (railway) change in the orchestrator. Nothing refers to the old IDs
  as these tests' scenarios: FAB never accepted them, and no results are stored (§2.2). Migration: the deployment
  order of §7.

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

✅ ~~**(Q-1) Which scenario IDs should the two tests use?**~~ **Decided 2026-12-10:** a), fix both sides: new,
unique IDs from FAB's CSV, used by the orchestrator.
- a) New IDs from the CSV (`explode_row`); the orchestrator takes them over. Keeps one scenario per test (C-2) and
  the CSV as the source (C-1). Needs the orchestrator PR.
- b) The orchestrator's IDs, added to FAB. 85 of them are other tests' scenarios, which would need the union of both
  tests' keys as fields, and a generator change: today it upserts a scenario once per test, the last one wins.
  Only a FAB PR, but scenarios would mean different things in different tests.
- c) As b), but new IDs only for the 85 shared ones. Two sources of IDs for one test.

*Proposal:* a).

✅ ~~**(Q-2) Which score keys does FAB define for the two tests?**~~ **Decided 2026-12-10:** a), all keys the runners
return.
- a) All keys the runners return (three each), as for NF-045. The runners stay as they are.
- b) Only `primary`, and the runners stop returning the other two. Fewer fields, but drops scores the authors
  report.

*Proposal:* a).

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-10 | ✅ Q-2: FAB defines all three keys each runner returns (§4.3). | FAB checks each key; the runners stay as they are, as for NF-045 and DF-016. Not taken: only `primary` and runners trimmed. | Three field rows per scenario in the CSV. |
| 2026-12-10 | ✅ Q-1: new, unique scenario IDs for AF-051 and RS-058 from FAB's CSV; the orchestrator takes them over (§4.3, §4.4). | Keeps one scenario per test (C-2) and the CSV as the source (C-1); the KPIs keep all their files and scores. Not taken: b) the orchestrator's IDs in FAB (scenarios shared across tests, generator change); c) mixed IDs; an orchestrator-only fix (one FAB scenario per test, changes what the KPIs measure). | Two PRs (S-1, S-2); the orchestrator's IDs for the two tests change (§8.2); `explode_row` gets a one-line fix. |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

None yet.

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

- **KPI** (`ID` column, e.g. `KPI-AF-051`): a key performance indicator of the AI4REALNET campaign. One KPI has one
  test per domain (railway, ATM, power grid). Not a test ID.
- **Test** (`tests` row, `TEST_ID`): one KPI in one domain, with its scenarios and its aggregated field.
- **Scenario** (`scenarios` row, `SCENARIO_ID`): one run of a test, with its score fields. In the runners, the key
  of `load_scenario_data`, which points to a scenario file. Not the scenario file itself.
- **Score field** (`fields` row, `SCENARIO_FIELD_NAME`): a key a runner uploads for a scenario, e.g. `primary`.
- **Test runner** (`TestRunner_KPI_…_Railway`): the orchestrator class that runs one test's scenarios.
- **Orchestrator definitions** (`railway_orchestrator` in `orchestrator_definitions.py`): the test runners per test
  ID with their scenario IDs. `orchestrators.txt` is the generated copy in this repo.

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

#### Phase 1: FAB (this repo) ✅

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-1 | - | Fix `explode_row`, expand the two CSV rows and regenerate the definitions (§4.3). | fix | high | `fix(definitions): define all railway scenarios and score keys of KPI-AF-051 and KPI-RS-058.` | 6ca5d526 | - | - |

#### Phase 2: `ai4realnet-orchestrators` (separate PR) ✅

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-2 | - | Use FAB's scenario IDs in the two runners and the definitions; add the unit test (§4.4). | fix | high | `fix(railway): use FAB's scenario IDs for KPI-AF-051 and KPI-RS-058.` | 7334b3d (in `ai4realnet-orchestrators`) | S-1 | - |

After both: apply the SQL and redeploy (§7), then check REQ-4.

## 12. Change inventory

*Every file the change adds, modifies, renames or removes, and what stays unchanged on purpose.*

### 12.1 New files

*The files the change adds, and what each adds.*

| File | Adds |
|---|---|
| `docs/plans/ai4realnet-railway-scenario-definitions.md` | This plan. |
| `ai4realnet-orchestrators`: `ai4realnet_orchestrators/railway/test_orchestrator_definitions.py` | The unit tests of §4.4. |

### 12.2 Modified files

*The files the change modifies, and what changes in each.*

| File | Changes |
|---|---|
| `definitions/ai4realnet/KPIs_database_cards.csv` | 70 × 3 rows for AF-051 and 50 × 3 rows for RS-058 (railway), instead of one each. |
| `definitions/ai4realnet/gen_ai4realnet_benchmarks_sql.py` | `explode_row` keeps the `ID` column; its two callers in `main()` write with `index=False`. |
| `definitions/ai4realnet/ai4realnet_definitions.json`, `orchestrators.txt` | Regenerated. |
| `definitions/ai4realnet/ai4realnet_definitions.sql` | The two tests' statements, regenerated. |
| `ts/backend/src/migration/data/V13.2__ai4realnet_example.sql` | The two tests' statements, regenerated (two scenarios each, three fields per scenario); the NF-045 hand edit stays. |
| `ai4realnet-orchestrators`: `railway/orchestrator_definitions.py` | The two tests' `scenario_ids`. |
| `ai4realnet-orchestrators`: `railway/test_runner_kpi_af_051_railway.py`, `test_runner_kpi_rs_058_railway.py` | The keys of `load_scenario_data`. |
| `ai4realnet-orchestrators`: `railway/integrationtests/orchestrator_definitions.py` | AF-051's two scenario IDs. |

Unchanged on purpose: FAB's backend code, schema and API; `gen_benchmarks_common.py` and the generator's `main()`; the other tests' rows; the runners' scoring logic and scenario files.
