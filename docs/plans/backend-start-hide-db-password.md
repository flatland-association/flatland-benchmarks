# Keep the Postgres password, other credentials and submitters' data out of the backend's logs

> **Status:** plan of 2026-12-18, draft. Based on `main` `a3812acd` (same as the remote `main` as of the user's last
> fetch). From the security review of 2026-12-17 (finding V-4, F-1 here). Split off from
> [flatland3-submission-isolation-and-secrets.md](flatland3-submission-isolation-and-secrets.md), which keeps V-1 to
> V-3 for later. Target: FAB release 0.21.1. No issue (Q-1); branch `fix/backend-start-hide-db-password` (S-1, S-2 committed), no PR yet.
> Open questions: §9.1.
>
> **Why:** the published backend image prints the Postgres password into its container log every time it starts.
> Anyone who can read the logs (or a log store) of a FAB deployment, including the ones serving the ai4realnet
> benchmarks, gets the database password. The backend's own log also shows submission data URLs, which may carry
> registry credentials, on database errors and at `DEBUG`.

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

No issue (Q-1). From the security review of 2026-12-17 (draft S-2 of that review, part 2):

> The published backend image (`ghcr.io/flatland-association/fab-backend`) starts with `start.sh`. It sets
> `set -euxo pipefail` (L2) and never turns `-x` off, then runs `flyway ... -password=${POSTGRES_PASSWORD} migrate`
> (L9). Bash xtrace prints the expanded command, password included, to the container log on every start and restart.

Requirements:

- **REQ-1** The backend image doesn't print the Postgres password when it starts (F-1).
- **REQ-2** The migration and the start of the backend behave as before: same flyway call, same arguments to
  `main.min.mjs`, the script still stops on the first error.
- **REQ-3** The fix ships in FAB release 0.21.1, in the image `ghcr.io/flatland-association/fab-backend:v0.21.1`
  (user, 2026-12-18).
- **REQ-4** Nothing else in the backend logs credentials, passwords or other security-relevant data (user,
  2026-12-18: "double check in the whole backend"). Result of the check: §3, "Backend logging".

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

None beyond the repo's.

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| Maintainers of flatland-benchmarks | flatland-association | The password no longer reaches the logs, from release 0.21.1 on. |
| Operators of the FAB deployments | flatland-association | No change to their configuration; they rotate the password afterwards (§1.4). |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| Rotate the Postgres password of every deployment that ran the image, and clear old logs where possible. | An operations task, after `v0.21.1` is deployed (§7); existing logs still hold the password. | F-1 | - | - |
| The dev `flyway` service in `docker-compose.yml:43` passes `-password=` on its command line. | Local dev and CI only, with a dev password; nothing prints the command. | - | - | untracked |
| The flatland3 orchestrator's secrets in logs (V-3). | flatland3 submissions don't run at the moment. | - | - | [flatland3-submission-isolation-and-secrets.md](flatland3-submission-isolation-and-secrets.md) |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | The image's entrypoint stays `start.sh` | technical | `deployment/backend/Dockerfile:54-60`; deployments pass arguments through it to the backend (`node main.min.mjs $@`, `22f8b509`). |
| C-2 | Flyway CLI as installed in the image | technical | `deployment/backend/Dockerfile:28-30` (`FLYWAY_VERSION`); it reads its settings from `FLYWAY_*` environment variables as well as from `-key=value` arguments. |

### 2.1 Limitations (`log-redaction.mts`'s doc comments)

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

- The logger redacts by key name only. A credential inside a string, e.g. a message built with a template string or
  an error message that quotes a value, is printed as it is. Checked 2026-12-18: no such log call in the backend
  (§3); new log calls pass data as separate arguments, not in the message text (DP-2). No `TODO`.
- Objects other than plain objects, arrays and errors (class instances, `Map`s) are printed unredacted. None of the
  backend's log calls passes one with a redacted key. No `TODO`.

### 2.2 Assumptions

Not checked in code; they hold by construction of the image.

- Flyway 11.5.0 (`Dockerfile:24`) reads `FLYWAY_PASSWORD` like `-password=` ([Flyway's environment
  variables](https://documentation.red-gate.com/flyway/reference/environment-variables)). Not covered by CI: the
  compose stack starts the backend with `start_reverseproxy.sh` instead (§3), so the first real check is the first
  deployment of the new image (§4.2).
- Nothing else in the image prints the environment.

## 3. Context and scope (checked 2026-12-18 on `main` `a3812acd`)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

`deployment/backend/start.sh` (11 lines) is the entrypoint of the backend image (`Dockerfile:60`):
- `:2` `set -euxo pipefail`: `-x` traces every command with its variables expanded, for the whole script;
- `:4-6` copies the customization's public files;
- `:9` `flyway -url=… -user=${POSTGRES_USER} -password=${POSTGRES_PASSWORD} migrate …`;
- `:10-11` starts `node main.min.mjs $@`.

`deployment/backend/start_reverseproxy.sh` also sets `-x`, but its flyway call is commented out (`:6`). The compose
stack (dev and CI) mounts it over `start.sh` for `fab-backend` (`docker-compose.yml:239`) and migrates in its own
`flyway` service (`:43`), so CI never runs `start.sh`.

**Backend logging (checked 2026-12-18, REQ-4).** Every log call in `ts/backend/src` (logger and `console`), and the
objects they print:
- No credentials or passwords. The Postgres password is only passed to `postgres()` (`sql-service.mts:116-123`); the
  broker URL holds only host and port (`celery-client-service.mts:124`); tokens are never logged, only that
  verification failed with the `jsonwebtoken` error, which holds no token (`auth-service.mts:102`,
  `controller.mts:170`); the signing keys appear only by key ID (`auth-service.mts:28`). `config.mts:22` prints a
  missing config section's defaults, which are the public dev values (`defaults.mts`).
- The default level is `INFO` (`logger.mts:20`). Two kinds of submitters' data still reach the log:
  - F-2: `SqlService` sets `debug: true` (`sql-service.mts:121`), so postgres.js 3.4.7 makes `query`, `parameters` and
    `args` enumerable on its errors, and `controller.mts:209` logs a failed statement's parameters at `ERROR`: e.g.
    the `submission_data_url` of a submission that failed to insert.
  - F-3: at `DEBUG`, every request body and response body (`controller.mts:82`, `:109`, `:154`) and a queued task's
    payload (`submission.controller.mts:213`, moved to `DEBUG` on purpose in `daf7a1d`), with submission data URLs.
    Only dev and CI run at `ALL` (`start_reverseproxy.sh:10`).
- Every log call goes through `Logger.log` (`logger.mts`), which prints objects with log4js (`util.inspect`) or, with
  `--log-stringify`, as JSON; an error as its text and stack in the latter case.

Scope: `start.sh` (F-1) and the `Logger` (F-2, F-3; Q-2). The image, the Dockerfile and the deployments'
configuration stay as they are.

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| - | - | Hand the password to flyway in its environment, set before the trace starts, instead of on its command line. | §4.3 |
| - | - | Redact every log message in one place, the `Logger`, instead of at each log call. | §4.4 |

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 Secrets are never formatted into text.** A secret goes to a program through its environment, not through a
  command line that a trace, `ps` or an error message can show. (F-1)
- **DP-2 The log shows no more than any caller of the API may read.** The `Logger` leaves out the fields only a
  submission's submitter and admins may read, and credentials by name, at every level, for every log call. Data goes
  into a log call as an argument, not into the message text, so the logger can redact it. (F-2, F-3; Q-2)

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| Give flyway the password | Flyway's own `FLYWAY_PASSWORD` environment variable | A flyway config file written at start |
| Which submission fields are private | `SUBMITTER_ONLY_FIELDS` (`submission-access.mts`, #759), copied into `REDACTED_LOG_KEYS` and kept in step by a test, since the logger can't import the controller layer (`submission-access` → `AuthService` → `Logger` would be a cycle) | A second, independent list |
| Where to redact | `Logger.log`, which every log call goes through | Redacting at each log call (`controller.mts`, `submission.controller.mts`, `server.mts`, …) |
| Keep the failed statement in errors | postgres.js `debug: true`, as today; only `parameters`/`args` are left out | Turning `debug` off, which also loses `query` |

Not new on purpose: the environment variables the deployments set (`POSTGRES_*`, `CUSTOMIZATION`), the image's
entrypoint, the flyway version, the logger's options and log format, the log calls themselves (except the task
payload's, §4.4).

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

Screenshots: none, nothing visible changes.

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | No password in the log | Run `start.sh` with stub `flyway` and `node` commands that print their arguments and `FLYWAY_PASSWORD`: the output holds no password, while the trace shows every other command (`+ cp …`, `+ flyway -url=… -user=… migrate …`, `+ unset FLYWAY_PASSWORD`, `+ node …`). | ✅ 2026-12-18, stubs (the old script printed it in its `+ flyway` trace line) | - |
| REQ-2 | Same behaviour | The same run: flyway gets the same arguments minus `-password=` and `FLYWAY_PASSWORD` set; `node` gets the script's arguments, without `FLYWAY_PASSWORD`; a failing `flyway` stops the script. After the release, the first deployment of `v0.21.1` migrates (CI doesn't run `start.sh`, §3). | ✅ 2026-12-18, stubs (failing flyway: exit 3, `node` not started); deployment open | - |
| REQ-3 | In 0.21.1 | After the release: the `fab-backend:v0.21.1` image's `start.sh` exports `FLYWAY_PASSWORD` before `set -x` and has no `-password=`. | - | - |
| REQ-4 | Nothing else logged | Review of every log call in `ts/backend/src` (§3, "Backend logging"). Unit tests (`logger.spec.ts`, "Logger redaction"): with and without `--log-stringify`, at `TRACE`, `DEBUG` and `ERROR`, a logged submission and a postgres.js debug error print no submission data URL, code repository, password or client secret; the error keeps its class, message, stack and `query`; the logged objects are not changed; cycles work; every `SUBMITTER_ONLY_FIELDS` entry is redacted. | ✅ 2026-12-18 review; ✅ 2026-12-18 unit tests (118 passed), `check` clean | - |

### 4.3 `start.sh` (REQ-1, REQ-2)

```diff
 #! /bin/bash
-set -euxo pipefail
+set -euo pipefail
+# hand the password to flyway in its environment before tracing starts, so the trace never shows it
+export FLYWAY_PASSWORD="${POSTGRES_PASSWORD}"
+set -x
 …
-flyway -url=jdbc:postgresql://${POSTGRES_HOST}:${POSTGRES_PORT}/${POSTGRES_DB} -schemas=public -user=${POSTGRES_USER} -password=${POSTGRES_PASSWORD} migrate -connectRetries=60 -baselineOnMigrate=true
+flyway -url=jdbc:postgresql://${POSTGRES_HOST}:${POSTGRES_PORT}/${POSTGRES_DB} -schemas=public -user=${POSTGRES_USER} migrate -connectRetries=60 -baselineOnMigrate=true
+unset FLYWAY_PASSWORD
 cd /usr/src/app/dist/backend/app
```

- The trace stays for every command, the flyway call included (user, 2026-12-18): only the password leaves it.
- The password is exported before `set -x`, because the trace prints every variable assignment with its value,
  `FLYWAY_PASSWORD="…" flyway …` as a prefix too.
- `unset FLYWAY_PASSWORD` after the migration keeps it out of the backend's environment; its trace line shows only the
  name.
- `-e`, `-u` and `pipefail` stay, so a failed migration still stops the container (REQ-2).

### 4.4 Log redaction (REQ-4; Q-2)

- New module `logger/log-redaction.mts`: `redactForLog(message)` returns a copy of a log message:
  - plain objects, arrays and errors are copied, at any depth (cut off below 10 levels, cycles kept);
  - the value of a key in `REDACTED_LOG_KEYS` (lower-cased comparison) becomes `[redacted]`: the five
    `SUBMITTER_ONLY_FIELDS` (`submission_data_url`, `code_repository`, `submitted_by`, `submitted_by_username`,
    `scenario_ids`) and the credential names `password`, `secret`, `client_secret`, `token`, `access_token`,
    `refresh_token`, `authorization`;
  - an error keeps its class, message and stack (V8's `stack` accessor is copied as a value) and its `query`, but
    loses `parameters` and `args` (F-2);
  - everything else (strings, numbers, dates, class instances) stays as it is; the message itself is never changed.
- `Logger.log` returns early for levels that aren't printed, then passes every message through `redactForLog` before
  either output mode. That covers the request, response and error logs of `controller.mts` and `server.mts` (F-2, F-3).
- `submission.controller.mts`: the task payload is logged as an object instead of `JSON.stringify`, so it is redacted
  too (F-3).
- `sql-service.mts`: `debug: true` stays; its comment now says why.
## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 Backend image

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); 🟩 added, 🟨 modified, ⬜ unchanged.

```mermaid
flowchart LR
  START["🟨 start.sh"] --> FLY["⬜ flyway migrate"]
  START --> NODE["⬜ backend (main.min.mjs)"]
  FLY --> PG[("⬜ Postgres")]
  NODE --> LOG["🟨 Logger"]
  LOG --> RED["🟩 log redaction"]
```

**Motivation:** the start script stays the single place that migrates and starts; only how it passes the password
changes. Inside the backend, every log call already goes through the `Logger`, so redacting there covers all of them
(DP-2).

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| `start.sh` | Copies the customization's files, migrates the database and starts the backend in the published image. Not for configuration, which comes from the environment. | 🟨 modified: the database password no longer appears in the container log. |
| `Logger` | Prints the backend's log messages at the configured level and format. Not for deciding what a caller may read through the API, which `submission-access.mts` does. | 🟨 modified: no log level shows submission data URLs, code repositories, submitters or credentials, nor a failed statement's parameters. |
| log redaction (`log-redaction.mts`) | Says which keys and error properties never go into the log, and copies a message without them. Not a filter for strings. | 🟩 added: the logs show `[redacted]` in place of private values. |

## 7. Deployment view

*Where the components run and how they are delivered, when the change touches it.*

- Delivered in the backend image `ghcr.io/flatland-association/fab-backend:v0.21.1`, built by `release-please.yml`
  when the 0.21.1 release is created.
- The operators update their deployments to `v0.21.1`; no change to their environment variables. Then they rotate the
  Postgres password (§1.4).

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `main`. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | The `Logger` redacts every message by key name before printing it; log calls pass data as arguments. | §4.4, DP-2 |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

None for callers: the image's environment variables and arguments stay the same. Visible in the logs only:
- the container log's `+ flyway …` trace line no longer shows `-password=…`, and a new `+ unset FLYWAY_PASSWORD`
  line follows it; the other trace lines and flyway's and the backend's own output stay;
- the backend's log shows `[redacted]` for the redacted keys at every level, and database errors without
  `parameters`/`args`; the task payload's `DEBUG` line prints an object instead of a JSON string. Anyone who reads
  these values from the logs (dev, debugging) reads them in the database or through the API instead.

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

~~**(Q-1) Public issue and PR, or private?**~~ **Decided 2026-12-18:** no issue; a public PR.
- a) Public issue and PR now. The fix reveals only that old logs hold the password.
- b) Private security advisory.

*Proposal:* a), and rotate the password right after the deployment (§1.4), which makes the old logs worthless.

~~**(Q-2) Submitters' data in the log (F-2, F-3): fix in this PR, or later?**~~ **Decided 2026-12-18:** both in this
PR (user: "implement f1--f3"), by redacting in the `Logger` (§4.4).
- a) Later, as follow-ups: neither is a credential, F-3 is `DEBUG` only, and 0.21.1 should stay small.
- b) F-2 now: log only the error's message, code and query, not `parameters`/`args`.

*Proposal:* a).

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-18 | ✅ V-4 gets its own plan and is fixed now; V-1 to V-3 stay in [flatland3-submission-isolation-and-secrets.md](flatland3-submission-isolation-and-secrets.md) for later (user: "flatland3 submissions do not run at all currently, only ai4realnet orchestrators are relevant"; "split plan into v1-v3 (latter) and v4 now"). | The backend serves the ai4realnet benchmarks too, so V-4 is live; V-1 to V-3 aren't while flatland3 is off. | One small PR, independent of the flatland3 work. |
| 2026-12-18 | ✅ No issue; a public PR (Q-1). | The changelog of 0.21.1 publishes the fix anyway. | S-1 is not blocked. |
| 2026-12-18 | ✅ `start.sh` keeps its trace, without the password: `FLYWAY_PASSWORD` is exported before `set -x` (user: "is there an easy way to log everything (flyway call) except the password?"; §4.3). | The trace helps when a deployment fails to start. Dropping `-x` (the first version) lost it; a `FLYWAY_PASSWORD="…"` prefix would still be traced. | S-1; REQ-1 and REQ-2 checked again with stubs. |
| 2026-12-18 | ✅ F-2 and F-3 are fixed in this PR, in the `Logger` (Q-2, §4.4). | The user asked for it; one place covers every log call, also future ones, instead of each call site. | S-2; PAT-1; the log shows `[redacted]` (§8.2); limitations §2.1. |
| 2026-12-18 | ✅ The fix ships in release 0.21.1 (user). | The 0.21.1 release is already pending; the image is what the deployments run. | S-1 is a `fix` commit (the user takes care of the release order); REQ-3. |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

From the security review of 2026-12-17 on `main` `4185850` (F-1: V-4 there; F-4 in the flatland3 plan before the
split), and the check of the backend's logging on 2026-12-18 (F-2, F-3; §3).

| Fixed | ID | Source | Category | Severity | Finding | Commit message |
|---|---|---|---|---|---|---|
| ✅ | F-1 | security review V-4 | secrets in logs | Medium | `deployment/backend/start.sh:2`, `:9`: `set -x` prints the flyway command with the Postgres password on every start. | `fix(deployment): keep the Postgres password out of the backend start script's trace.` |
| ✅ | F-2 | logging check 2026-12-18 | sensitive data in logs | Low | `sql-service.mts:121` (`debug: true`) with `controller.mts:209`: a failed statement's parameters, e.g. a submission data URL, are logged at `ERROR`. Not a credential. Fixed by S-2 (Q-2), `0a5d5c88`. | `fix(backend): keep credentials and submitters' data out of the log at every level.` |
| ✅ | F-3 | logging check 2026-12-18 | sensitive data in logs | Low | `controller.mts:82`, `:109`, `:154`, `submission.controller.mts:213`: at `DEBUG`, request and response bodies and task payloads with submission data URLs. Off at the default `INFO`. Fixed by S-2 (Q-2), `0a5d5c88`. | `fix(backend): keep credentials and submitters' data out of the log at every level.` |

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

- **xtrace** (`set -x`): bash prints each command, variables expanded, before running it. Not flyway's own logging.
- **`FLYWAY_PASSWORD`**: the environment variable flyway reads its database password from. Not `POSTGRES_PASSWORD`,
  which the deployments set and the script hands over.

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-1 | F-1 | `start.sh`: flyway password via `FLYWAY_PASSWORD`, exported before the trace starts (§4.3). | security | Medium | `fix(deployment): keep the Postgres password out of the backend start script's trace.` | 91936f08 | - | - |
| ✅ S-2 | F-2, F-3 | `log-redaction.mts`; `Logger.log` redacts every message; task payload logged as an object; unit tests (§4.4). | security | Low | `fix(backend): keep credentials and submitters' data out of the log at every level.` | 0a5d5c88 | - | - |

## 12. Change inventory

*Every file the change adds, modifies, renames or removes, and what stays unchanged on purpose.*

### 12.1 New files

*The files the change adds, and what each adds.*

| File | Adds |
|---|---|
| `ts/backend/src/app/features/logger/log-redaction.mts` | `REDACTED`, `REDACTED_LOG_KEYS`, `redactForLog` (S-2). |

### 12.2 Modified files

*The files the change modifies, and what changes in each.*

| File | Changes |
|---|---|
| `deployment/backend/start.sh` | `FLYWAY_PASSWORD` exported before `set -x` instead of `-password=`, unset after the migration (S-1). |
| `ts/backend/src/app/features/logger/logger.mts` | `log`: returns early below the level, redacts every message (S-2). |
| `ts/backend/src/app/features/logger/logger.spec.ts` | "Logger redaction" tests (S-2). |
| `ts/backend/src/app/features/controller/submission.controller.mts` | Task payload logged as an object (S-2). |
| `ts/backend/src/app/features/services/sql-service.mts` | Comment on `debug: true` (S-2). |

Unchanged on purpose: `deployment/backend/Dockerfile`, `deployment/backend/start_reverseproxy.sh` (its flyway call is
commented out), the dev `flyway` service in `docker-compose.yml` (§1.4), `submission-access.mts`, the other log
calls, the logger's options and format.
