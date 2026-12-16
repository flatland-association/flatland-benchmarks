# Accept new Keycloak signing keys without a backend restart (#740)

> **Status:** plan of 2026-12-15, built by 2026-12-15 (tests green, uncommitted, unreviewed). Based on `main` `1208d1d3`. Issue
> [#740](https://github.com/flatland-association/flatland-benchmarks/issues/740) ("Backend caches the first Keycloak
> signing key forever, so tokens fail with "invalid signature" after a key rotation", chenkins). Branch
> `fix/740-jwks-key-rotation`, PR: none yet. Open questions: none (§9.1).
>
> **Why:** after a signing key rotation in Keycloak every request fails with "invalid signature" until each backend
> deployment (fab, fab-int, ai4realnet, ai4realnet-int, …) is restarted by hand. The backend should pick up the new
> key by itself.

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

> `AuthService.getKey` […] stores the first public key it fetches in `this.publicKey`. Every later token is verified
> against that key, and its `kid` header is never checked […] When the realm's signing key changes (a key rotation in
> Keycloak, or a new active key provider), every request fails until the backend is restarted […]
>
> **Proposed fix:** Drop the self-made cache. `jwks-rsa` already caches keys per `kid` and fetches the key set again
> when an unknown `kid` comes in. Create the client once […]
>
> **Tests:** A token signed with key A verifies. Then the key set served by the mocked endpoint switches to key B, and
> a token signed with B (with B's `kid`) verifies without restarting the service. A token with an unknown `kid` is
> rejected, and the number of key set fetches stays within the rate limit.
>
> **Acceptance criteria:** After a signing key rotation in Keycloak, new tokens are accepted without restarting the
> backend. Tokens signed with a key that is no longer in the key set are rejected.

Requirements:

- **REQ-1** After a signing key rotation in Keycloak, tokens signed with the new key are accepted without a restart.
- **REQ-2** Tokens signed with a key that is no longer in the key set are rejected (once its cache entry expired, §2.1).
- **REQ-3** Tokens with an unknown `kid` are rejected, and the key set fetches they cause are rate limited.
- **REQ-4** Unit tests show REQ-1 to REQ-3 against a served key set that changes.
- **REQ-5** A key rotation is logged once per process at warning level (added 2026-12-16 by chenkins, Q-1).

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

| ID | Priority | Quality goal | Scenario |
|---|---|---|---|
| NFR-1 | 1 | Bounded load on Keycloak | A client sending tokens with random `kid`s makes the backend fetch the key set at most 10 times per minute. |
| NFR-2 | 2 | No extra latency for known keys | A token whose `kid` was seen in the last 10 minutes is verified without a request to Keycloak. |

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| Reporter, operator of the deployments | chenkins | Key rotations in Keycloak need no `kubectl rollout restart` of the backends. |
| Backend maintainers / reviewers | FAB maintainers | A small fix with tests, no change to the API or the configuration. |
| Users of the web UI and `fab-clientlib` | - | No "invalid signature" errors after a key rotation. |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| Revoke a removed key at once instead of after the cache's 10 minutes. | Needs a cache flush on rotation or a shorter `cacheMaxAge`; key removal after a compromise is rare and done together with a restart anyway. | §2.1 | - | - |
| Make cache age and rate limit configurable in `config.jsonc`. | The library defaults fit Keycloak's rotation; no deployment needs other values yet (Q-1). | Q-1 | - | - |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | `jwks-rsa` `^3.2.0` (installed 3.2.2) and `jsonwebtoken` `^9.0.3` stay. | technical | Both are already dependencies; the fix uses only options `jwks-rsa` documents. |
| C-2 | `AuthService.authentication(req)` keeps its signature and result `[payload, error]`. | technical | `Controller` and the test adapters (`controller.test-adapter.mts`, `server.spec.ts`, `controller.spec.ts`) rely on it. |
| C-3 | Keycloak's key set stays at `<url>/realms/<realm>/protocol/openid-connect/certs`. | technical | Standard OIDC endpoint; built from `config.keycloak.url`/`realm` as before. |

### 2.1 Limitations

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

The code keeps no list of its own (no `TODO`s); the constructor's comment names the cache and the rate limit.

- A key removed from the key set is still accepted for up to 10 minutes (`jwks-rsa`'s `cacheMaxAge` default) after it
  was last fetched. §1.4, first row.
- A flood of tokens with unknown `kid`s uses up the 10 fetches per minute; a legitimately new key arriving in that
  minute is rejected ("Too many requests to the JWKS endpoint") until the next minute. The backend fetches only on
  demand, so this can hit right after a rotation.
- The cache holds 5 keys (`cacheMaxEntries` default); more active keys than that cause extra fetches, not errors.

### 2.2 Assumptions

*What must hold for the design to be correct, but is not checked in code.*

Not checked in code; they hold by construction of Keycloak's realm keys and of the deployments.

- Keycloak sets a `kid` on every token and every key of the key set (it does for all its key providers). A token
  without `kid` is accepted only while the key set has exactly one key (`jwks-rsa`'s rule).
- Keycloak changes the signing key only by an admin or setup action (a new or regenerated key provider, a changed
  priority, a disabled key, a re-created realm); it has no scheduled rotation. So the warning (REQ-5) means such an
  action, not a fault.
- One `AuthService` per process (`AuthService.create(config)` in `main.mts`); each backend replica has its own cache
  and its own rate limit.

## 3. Context and scope (checked 2026-12-15 on `main` `1208d1d3`)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

- `ts/backend/src/app/features/services/auth-service.mts`, `AuthService`:
  - `getKey(header, callback)` is the key callback of `jwt.verify`. If `this.publicKey` is set it returns it, whatever
    `header.kid` says. Otherwise it creates a new `JwksClient` (`jwksUri`, `timeout`), calls
    `getSigningKey(header.kid)` and keeps the result in `this.publicKey` until the process ends.
  - `authentication(req)` reads the bearer token and resolves `[payload, null]` or `[null, error]`;
    `authorization(...)` checks roles. Both stay.
- `jwks-rsa` 3.2.2 `JwksClient`: with `cache: true` (its default) it memoizes `getSigningKey` per `kid`
  (`lru-memoizer`, 5 entries, 10 min; errors are not cached); with `rateLimit: true` the uncached calls go through a
  token bucket (`jwksRequestsPerMinute`, default 10). Both wrappers are bound per instance in the constructor, which
  is why a client created per call (as today) has an empty cache every time.
- `auth-service.spec.ts` mocks `JwksClient.prototype.getSigningKey` with `mockResolvedValueOnce`. Once the client is
  built in the constructor, that prototype spy no longer reaches the instance's wrapped `getSigningKey`.
- Callers: `Controller` via `AuthService.getInstance().authentication(...)`; tests mock `authentication` or
  `getInstance`, never `getKey`.

Scope: the change replaces `getKey`'s cache and moves the `JwksClient` into the constructor; `authentication` and
`authorization` only read it. The configuration (`config.jsonc`'s `keycloak`) is unchanged.

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

Use `jwks-rsa` as it is meant to be used: one `JwksClient` per `AuthService`, with its per-`kid` cache and rate
limit, as the issue proposes.

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| NFR-1 | Random `kid`s | `rateLimit: true`, `jwksRequestsPerMinute: 10` | §4.3 |
| NFR-2 | Known `kid` | `cache: true`, one client per service | §4.3 |

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 The token's `kid` selects the key.** No key is used for a token that names another `kid`.
- **DP-2 Key caching belongs to `jwks-rsa`.** `AuthService` keeps no key state of its own, only the client. (Q-1)
- **DP-3 Library defaults unless a deployment needs otherwise.** Cache size and age are `jwks-rsa`'s; only the rate
  limit is spelled out, as `AuthService.JWKS_REQUESTS_PER_MINUTE`, so the test can name it. (Q-1)

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| Cache keys per `kid` with expiry | `jwks-rsa`'s `cache` option (`lru-memoizer`) | the field `publicKey`, or a map of our own |
| Bound fetches for unknown `kid`s | `jwks-rsa`'s `rateLimit` option (`limiter`) | a throttle of our own |
| Serve a changing key set in tests | `node:http` server on a random port, `node:crypto` RSA keys | a new dev dependency (`nock`, `msw`) (Q-2) |

Not new on purpose: no new configuration keys, no new endpoint, no new dependency; `authentication`'s result shape and
error messages (`jsonwebtoken`'s) stay.

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

Screenshots: none, nothing visible changes. All checks are unit tests in `auth-service.spec.ts` (vitest), run by
`npm run test-unit` in `ts/backend/` and CI's backend job. Run 2026-12-15: 91 of 91 unit tests pass, `npm run check`
(swagger, `tsc`, ESLint) clean. Against `main`'s `auth-service.mts` the three new tests fail (B rejected, removed A
accepted, no rate limit), so they cover the bug.

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | New key accepted without restart | "should accept tokens signed with a new key without restart" | pass | - |
| REQ-2 | Removed key rejected | "should reject tokens signed with a removed key once its cache entry expired" (fakes `Date` 11 min ahead) | pass | - |
| REQ-3 | Unknown `kid` rejected, fetches limited | "should reject tokens with an unknown kid and rate limit the key set fetches" (20 tokens, exactly 10 fetches) | pass | - |
| REQ-4 | Tests | the three tests above, plus the existing table adapted (§4.4) | pass | - |
| REQ-5 | Rotation logged as warning | REQ-1's test spies on `Logger.prototype.warn`: no warning for the first key, one for key B, none for later tokens | pass | - |
| NFR-1 | ≤ 10 fetches per minute | REQ-3's test | pass | - |
| NFR-2 | Known `kid` without fetch | REQ-1's test (third token: fetch count stays 2) | pass | - |

### 4.3 One `JwksClient` per `AuthService` (REQ-1, REQ-2, REQ-3; Q-1)

- The constructor builds `jwksUri` and `this.jwks = new JwksClient({ jwksUri, timeout, cache: true, rateLimit: true,
  jwksRequestsPerMinute: AuthService.JWKS_REQUESTS_PER_MINUTE })`.
- `getKey` calls `this.jwks.getSigningKey(header.kid)` and hands the public key or the error to `jwt.verify`'s
  callback.
- `logNewSigningKey(kid)` keeps the `kid`s used so far (`usedKids`): the first one is logged as info, every later new
  one as warning ("new signing key … (key rotation in Keycloak?), keys used before: …"), once per process (REQ-5). Only
  keys found in Keycloak's key set reach it, so the set stays as small as the realm's keys over the process's life.
- The error log now names the `kid` and logs the error as text (`${err}`): `JSON.stringify` of an `Error` drops its
  message. The info logs "fetching/fetched public key" go, since the client decides when it fetches.

### 4.4 Tests (REQ-4; Q-2)

- New `describe('signing key rotation')`: a `node:http` server on `127.0.0.1:0` serves `{ keys: [...] }` from
  `servedKeys` and counts requests; three RSA keys (`key-a`, `key-b`, `key-unknown`) from `generateKeyPairSync`; each
  test builds its own `new AuthService(config)`, so cache and rate limit start empty.
- Existing table: the spy moves from `JwksClient.prototype.getSigningKey` to `getSigningKeys` (called through `this`
  below the per-instance wrappers), as `mockResolvedValue` with a `mockRestore()` after each case, so no leftover
  `Once` value leaks into the next test.

## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 Backend authentication

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); 🟨 modified, ⬜ unchanged.

```mermaid
flowchart LR
  Controller["⬜ Controller"] -->|"authentication(req)"| AuthService["🟨 AuthService"]
  AuthService -->|"jwt.verify(token, getKey)"| Jwt["⬜ jsonwebtoken"]
  AuthService -->|"getSigningKey(kid)"| Jwks["⬜ JwksClient (one per service, cache and rate limit)"]
  Jwks -->|"GET certs"| Keycloak["⬜ Keycloak"]
```

**Motivation:** the key cache moves from `AuthService` into the library that already has one (DP-2).

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| `AuthService` | Verifies bearer tokens and checks roles for the controllers. Not for issuing tokens or managing users, which stays with Keycloak. | 🟨 modified: tokens signed with a new Keycloak key are accepted without a restart. |
| `JwksClient` (`jwks-rsa`) | Fetches and caches Keycloak's public signing keys by `kid`. | ⬜ unchanged |

## 6. Runtime view

*How the components work together at runtime: the flows and modes the change adds or changes, when it changes behaviour.*

### 6.1 Verifying a token (REQ-1, REQ-2, REQ-3)

*One flow or mode, as a sequence or state diagram.*

Notation: [sequence diagram in Mermaid](https://mermaid.js.org/syntax/sequenceDiagram.html).

```mermaid
sequenceDiagram
  participant Controller
  participant AuthService
  participant jsonwebtoken
  participant JwksClient
  participant Keycloak
  Controller->>AuthService: authentication(req)
  AuthService->>jsonwebtoken: verify(token, getKey)
  jsonwebtoken->>AuthService: getKey(header)
  AuthService->>JwksClient: getSigningKey(kid)
  alt kid cached (less than 10 min)
    JwksClient-->>AuthService: cached key
  else not cached and rate limit not reached
    JwksClient->>Keycloak: GET certs
    Keycloak-->>JwksClient: key set
    JwksClient-->>AuthService: key, or "Unable to find a signing key"
  else rate limit reached
    JwksClient-->>AuthService: "Too many requests to the JWKS endpoint"
  end
  AuthService-->>jsonwebtoken: key or error
  jsonwebtoken-->>AuthService: payload or error
  AuthService-->>Controller: payload and error
```

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `main` `1208d1d3`. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | Backend unit tests serve an external HTTP endpoint from a `node:http` server in the spec, instead of mocking the client library. | §4.4 |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

None for callers: `authentication` and `authorization` keep their signatures and results.

- `AuthService`'s private `publicKey` field is gone; nothing outside the class read it.
- The constructor now reads `config.keycloak.url`/`realm`/`timeout`; every construction site (`main.mts`,
  `controller.test-adapter.mts`, `auth-service.spec.ts`) passes a full configuration already.
- Tests spying on `JwksClient.prototype.getSigningKey` no longer reach the client; only `auth-service.spec.ts` did,
  and it moves to `getSigningKeys` (§4.4).

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

✅ ~~**(Q-1) Cache and rate limit settings: library defaults in code, or configurable?**~~ **Decided 2026-12-16:** a),
plus a warning log on key rotation (REQ-5).
- a) `cache: true` with `jwks-rsa`'s defaults (5 keys, 10 min), 10 fetches per minute as a constant, as the issue
  proposes. No configuration change.
- b) New `config.jsonc` keys (`keycloak.jwksCacheMaxAge`, `keycloak.jwksRequestsPerMinute`) for each deployment.

*Proposal:* a), built so. A new key is picked up at once (unknown `kid`), so the 10 minutes only delay the removal
of an old key (§2.1); b) can follow when a deployment needs it (§1.4).

✅ ~~**(Q-2) How do the tests serve a changing key set?**~~ **Decided 2026-12-16:** a), the local `node:http` server.
- a) A `node:http` server in the spec on a random port, real `JwksClient` fetch, cache and rate limit.
- b) Mock `JwksClient.prototype.getSigningKeys` per test; no network, but cache and rate limit are tested only
  indirectly and the mock must build `SigningKey` objects.
- c) Add `nock` or `msw` as a dev dependency.

*Proposal:* a), built so; the existing table keeps a mock (b) because its tokens are HS256 with a shared secret,
which a JWKS cannot serve.

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-16 | ✅ Q-1: `jwks-rsa`'s cache defaults and 10 fetches per minute stay in code; a new signing key is logged as warning (§4.3). | A new key is picked up at once either way; the cache age only delays rejecting a removed key, and no deployment needs other values. The settings would be backend-only (`config.jsonc` is not exposed to the frontend). Not b), `config.jsonc` keys: four edits and a "Using defaults" startup warning on every deployment without them. | Configurability stays a follow-up (§1.4). Operators see rotations in the backend log (REQ-5). |
| 2026-12-16 | ✅ Q-2: the rotation tests serve the key set from a `node:http` server in the spec (§4.4). | Goes through `jwks-rsa`'s real fetch, cache and rate limit, so the fetch count is observable; no new dependency. Not a `getSigningKeys` mock per test (cache and rate limit only indirect), not `nock`/`msw` (same coverage, new dependency). | PAT-1. The existing HS256 table keeps its `getSigningKeys` mock. S-1 waits only for Q-1. |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

None yet (no PR).

| Fixed | ID | Source | Category | Severity | Finding | Commit message |
|---|---|---|---|---|---|---|

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

- **Key set** (JWKS, Keycloak's `.../protocol/openid-connect/certs`): the realm's public keys as JSON. Not the
  private keys, which never leave Keycloak.
- **`kid`** (`header.kid`): the key ID in a token's header and in each key of the key set; selects the key to verify
  with.
- **Key rotation**: Keycloak signs new tokens with a new key; the old one stays in the key set (passive) for a while,
  then is removed. Not a change of the realm or the audience.

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| 💡 S-1 | - | One `JwksClient` per `AuthService` with cache and rate limit (§4.3); rotation, removal and rate limit tests, existing table moved to `getSigningKeys` (§4.4); warning on a new signing key (REQ-5). | bug | high | `fix(backend): verify tokens with the signing key named by their kid, so key rotations need no restart.` |  | - | - |

## 12. Change inventory

*Every file the change adds, modifies, renames or removes, and what stays unchanged on purpose.*

### 12.1 New files

*The files the change adds, and what each adds.*

| File | Adds |
|---|---|
| `docs/plans/jwks-key-rotation.md` | This plan. |

### 12.2 Modified files

*The files the change modifies, and what changes in each.*

| File | Changes |
|---|---|
| `ts/backend/src/app/features/services/auth-service.mts` | `AuthService`: `publicKey` removed; `jwksUri`, `jwks`, `usedKids`, `logNewSigningKey` and `JWKS_REQUESTS_PER_MINUTE` added, client built in the constructor; `getKey` asks the client per `kid`, logs a new key (warning after the first) and errors as text. |
| `ts/backend/src/app/features/services/auth-service.spec.ts` | Table spies on `getSigningKeys` and restores it; new `describe('signing key rotation')` with a local key set server and three tests; the rotation test checks the warning. |

Unchanged on purpose: `config.jsonc`/`defaults.mts` (no new keys), `package.json` (no new dependency),
`authentication`/`authorization`, `Controller`, the test adapters.
