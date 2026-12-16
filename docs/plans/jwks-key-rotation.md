# Verify tokens only with the signing keys pinned in the configuration (#740)

> **Status:** plan of 2026-12-15, revised 2026-12-16 (pinned keys, Q-1 revisited), built by 2026-12-16 (S-1 to
> S-7 committed). Based on `main` `02b3aa7` (rebased 2026-12-16 from `1208d1d3`). Issue
> [#740](https://github.com/flatland-association/flatland-benchmarks/issues/740) ("Backend caches the first Keycloak
> signing key forever, so tokens fail with "invalid signature" after a key rotation", chenkins). Branch
> `fix/740-jwks-key-rotation`, PR [#756](https://github.com/flatland-association/flatland-benchmarks/pull/756). Open
> questions: none (§9.1).
>
> **Why:** the backend keeps the first Keycloak key it fetched and ignores the token's `kid`, so after a key rotation
> every request fails with "invalid signature" until each deployment is restarted, and nobody sees it coming. With
> the keys pinned in the configuration, a rotation becomes a planned rollout: the new key is deployed before Keycloak
> signs with it, and the backend never fetches keys at runtime.

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

> `AuthService.getKey` […] stores the first public key it fetches in `this.publicKey`. Every later token is verified
> against that key, and its `kid` header is never checked […] When the realm's signing key changes (a key rotation in
> Keycloak, or a new active key provider), every request fails until the backend is restarted […]
>
> **Acceptance criteria:** After a signing key rotation in Keycloak, new tokens are accepted without restarting the
> backend. Tokens signed with a key that is no longer in the key set are rejected.

Requirements (changed 2026-12-16 by Q-1 revisited: the issue's first acceptance criterion is replaced by a planned
rollout, REQ-1):

- **REQ-1** A token is verified with the key its `kid` names, from the keys pinned in `keycloak.signingKeys`. A new
  Keycloak key is accepted once it is pinned and rolled out, without a code change; old and new key work side by side
  during a rotation.
- **REQ-2** Tokens with a `kid` that is not pinned (or without `kid`) are rejected, without contacting Keycloak.
- **REQ-3** The backend refuses to start when `keycloak.signingKeys` is empty or holds a value that is not a public
  key.
- **REQ-4** Unit tests show REQ-1 to REQ-3.
- **REQ-5** ~~A key rotation is logged once per process at warning level~~ (added 2026-12-16, superseded the same day
  by Q-1 revisited): the backend logs the pinned `kid`s at startup, and warns when a key does not hash to its `kid`.
- **REQ-6** The rotation procedure is documented for administrators (added 2026-12-16 with Q-1 revisited).

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

| ID | Priority | Quality goal | Scenario |
|---|---|---|---|
| NFR-1 | 1 | No runtime dependency on Keycloak for verification | Keycloak is down or slow: tokens it issued before keep verifying; tokens with junk `kid`s cause no request to Keycloak. |
| NFR-2 | 2 | Misconfiguration fails loudly | A deployment rolled out without `keycloak.signingKeys` does not start, instead of rejecting every token. |

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| Reporter, operator of the deployments | chenkins | Key rotations are a documented, controlled rollout instead of an outage. |
| Backend maintainers / reviewers | FAB maintainers | A small fix with tests; one new configuration key. |
| Users of the web UI and `fab-clientlib` | - | No "invalid signature" errors after a key rotation. |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| Remove `keycloak.url`, `realm` and `timeout` from the backend's configuration. | The backend no longer reads them; `ts/backend/test/integration/setup.mts` still rewrites `keycloak.url`, and the deployments' configurations carry them. A cleanup across repos. | §2.1 | F-13 | - |
| Check the token's issuer (`iss`) against the realm's public issuer URL. | Unchecked on `main` too; needs a new setting, as the public issuer differs from the internal `keycloak.url` in Docker. | review | F-14 | - |
| Log rejected tokens below error level, so junk tokens cannot flood the error log. | Same on `main`; a logging policy for the whole backend. | review | F-15 | - |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | `jsonwebtoken` `^9.0.3` stays the verifier. | technical | Its key callback gets the token header, so the `kid` lookup fits in; it refuses `HS*` tokens for an RSA public key. |
| C-2 | `AuthService.authentication(req)` keeps its signature and result `[payload, error]`. | technical | `Controller` and the test adapters rely on it. |
| C-3 | The backend's settings come from `config.jsonc` only, merged with `defaults.mts`. | technical | There is no environment variable mechanism (only `FAB_VERSION`); each deployment mounts its own `config.jsonc`. |
| C-4 | Each deployment's `config.jsonc` lives outside this repo. | organisational | The operator adds the key to every deployment before rolling out this change (§8.2). |

### 2.1 Limitations

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

The code keeps no list of its own (no `TODO`s).

- A key activated in Keycloak before it is pinned and rolled out makes every new token fail, as today. The procedure
  in `docs/ADMINISTRATION.md` prevents it; nothing checks it.
- A removed or compromised key is rejected only once each backend runs with the new configuration.
- `keycloak.url`, `realm` and `timeout` stay in the configuration but are unused by the backend (§1.4).

### 2.2 Assumptions

*What must hold for the design to be correct, but is not checked in code.*

Not checked in code; they hold by construction of Keycloak's realm keys and of the deployments.

- Keycloak sets a `kid` on every token (it does for all its key providers).
- Keycloak changes the signing key only by an admin action (a new or regenerated key provider, a changed priority, a
  disabled key, a re-created realm); it has no scheduled rotation
  ([Keycloak: Rotating keys](https://www.keycloak.org/docs/latest/server_admin/index.html#rotating-keys)). So every
  rotation can be prepared by a rollout.
- The local stack imports `docker/keycloak/flatland-realm.json`, whose RSA key carries no explicit `kid`; Keycloak
  derives it as base64url SHA-256 of the public key's SubjectPublicKeyInfo (`KeyUtils.createKeyId` in Keycloak's
  source). The pinned local `kid` relies on that; CI's integration tests check it.

## 3. Context and scope (checked 2026-12-15 on `main` `1208d1d3`)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

- `ts/backend/src/app/features/services/auth-service.mts`, `AuthService`:
  - `getKey(header, callback)` is the key callback of `jwt.verify`. If `this.publicKey` is set it returns it, whatever
    `header.kid` says. Otherwise it creates a `JwksClient` (`jwks-rsa`) for `<keycloak.url>/realms/<realm>/protocol/
    openid-connect/certs`, fetches the key for `header.kid` and keeps it until the process ends. This is the only
    call from the backend to Keycloak; nothing else reads `config.keycloak.url`/`realm`/`timeout`.
  - `authentication(req)` reads the bearer token and resolves `[payload, null]` or `[null, error]`;
    `authorization(...)` checks roles. Both stay.
- `defaults.mts` and `config.jsonc` hold `keycloak.url`, `realm`, `audience`, `timeout`; `loadConfig` fills missing
  keys from the defaults. `docker/config-demo.jsonc` is the backend's configuration in `docker-compose.yml`;
  `docker/config-isolated-services.jsonc` is a variant of it. The image ships no `config.jsonc`.
- Tests: `auth-service.spec.ts` (HS256 tokens, mocked `JwksClient`); the integration tests build their configuration
  from the defaults (`getTestConfig()` in `test/integration/setup.mts`) and create an `AuthService`;
  `config.spec.ts` checks that `config.jsonc` equals the defaults.
- `jwks-rsa` is a root dependency used only by `AuthService`.

Scope: the change replaces the key lookup and its configuration; `authentication` and `authorization` only use it.
The frontend's login (`angular-oauth2-oidc` against Keycloak) is not touched.

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

The realm's public keys are configuration, like the database password: pinned per deployment, read and checked at
startup, never fetched. A rotation is the procedure of §4.4.

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| NFR-1 | Keycloak down, junk `kid`s | Keys from `config.jsonc`, a `kid` → key map in memory | §4.3 |
| NFR-2 | Configuration without keys | Constructor throws, `main.mts` exits | §4.3 |

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 The token's `kid` selects the key.** No key is used for a token that names another `kid`, or none.
- **DP-2 The deployment decides which keys it trusts.** The backend never learns keys at runtime; a new key is trusted
  only after it is pinned and rolled out. (Q-1 revisited)
- **DP-3 Fail at startup, not per request.** A missing or malformed key stops the backend with an error naming the
  setting. (Q-1 revisited)

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| Per-deployment key list | `config.jsonc` with `defaults.mts` (`loadConfig`) | an environment variable mechanism of its own |
| Key parsing and checks | `node:crypto` `createPublicKey` (SubjectPublicKeyInfo DER) | `jwks-rsa`, a JWK parser |
| Algorithm check | `jsonwebtoken`'s key type check (RSA key → RS/PS algorithms only) | an `algorithms` list of our own |
| Key format | the "Public key" Keycloak's admin console shows (base64 SubjectPublicKeyInfo; PEM also accepted) | JWK or certificate formats |

Not new on purpose: no new endpoint, no new dependency (one removed), `authentication`'s result shape and
`jsonwebtoken`'s error messages stay.

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

Screenshots: none, nothing visible changes. Unit tests in `auth-service.spec.ts` and `config.spec.ts` (vitest), run
by `npm run test-unit` in `ts/backend/` and CI's backend job; the integration tests and the compose-based jobs run
against the local realm with its pinned key. Run 2026-12-16: 97 of 97 unit tests pass, `npm run check` and
`npm run build` clean. Integration tests not run locally (no Docker); CI shows whether the pinned local `kid` matches
Keycloak's.

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | Token verified with the pinned key its `kid` names | "should accept valid token", "should accept tokens of every pinned key, e.g. the old and the new one during a rotation", "should accept a key given as PEM"; CI's integration and compose jobs | unit: pass; CI: pending | - |
| REQ-2 | Unpinned or missing `kid` rejected | "should reject token with a kid that is not pinned", "should reject token without kid", "should reject tokens of a key removed from the configuration", "should reject forged token" | pass | - |
| REQ-3 | Refuses to start | "should refuse to start without signing keys", "should refuse to start with a value that is not a public key" | pass | - |
| REQ-4 | Tests | the tests above, plus "should reject token signed with HS256 and a pinned public key as secret", "should quote the kid of a rejected token in its error" | pass | - |
| REQ-5 | Startup log, `kid` check | "should warn when a key does not hash to its kid" | pass | - |
| REQ-6 | Rotation documented | `docs/ADMINISTRATION.md`, "Rotating Keycloak's signing key" | review | - |
| NFR-1 | No call to Keycloak | `jwks-rsa` removed; `AuthService` imports no HTTP client | pass | - |
| NFR-2 | Fails loudly | REQ-3's tests; `main.mts` creates `AuthService` at startup | pass | - |

### 4.3 Pinned keys in `AuthService` (REQ-1, REQ-2, REQ-3, REQ-5; Q-1)

- `defaults.mts`: `keycloak.signingKeys: {}` (`Record<string, string>`, `kid` → base64 SubjectPublicKeyInfo). The
  default is empty on purpose, so a deployment without keys fails (DP-3).
- `AuthService`'s constructor parses each value with `createPublicKey` (PEM headers and whitespace stripped first)
  into `signingKeys: Map<string, KeyObject>`, throws on an empty list or a value that is not a public key, warns when
  a key's base64url SHA-256 differs from its `kid`, and logs the pinned `kid`s.
- `getKey` looks up `header.kid` and calls back with the key, or with "no signing key with kid `<kid as JSON>` in
  keycloak.signingKeys". The JSON quoting keeps a `kid` with newlines out of the log lines (F-3).
- `jwks-rsa` is removed from `package.json` (S-3).

### 4.4 Rotation procedure (REQ-6)

`docs/ADMINISTRATION.md`, "Rotating Keycloak's signing key": add the new key in Keycloak with a lower priority, pin
it in every deployment next to the old one and roll out, raise its priority, and remove the old key after the access
tokens signed with it expired. A compromised key is removed from Keycloak and from the configuration at once.

### 4.5 Tests (REQ-4)

- `auth-service.spec.ts`: RSA key pairs with `kid`s derived as Keycloak does; every case builds its own
  `AuthService` from `configWith(pinned(...))`; `vi.restoreAllMocks()` after each test (F-4).
- `test/integration/setup.mts`: `getTestConfig()` pins the key of `docker/keycloak/flatland-realm.json`, derived from
  its certificate, so the key is not copied into the tests.
- `config.spec.ts`: `config.jsonc` matches the defaults except for its one pinned key.

## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 Backend authentication

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); 🟨 modified, ⬜ unchanged.

```mermaid
flowchart LR
  Config["🟨 config.jsonc (keycloak.signingKeys)"] -->|"at startup"| AuthService["🟨 AuthService"]
  Controller["⬜ Controller"] -->|"authentication(req)"| AuthService
  AuthService -->|"jwt.verify(token, getKey)"| Jwt["⬜ jsonwebtoken"]
  Keycloak["⬜ Keycloak"] -.->|"tokens, via the browser"| Controller
```

**Motivation:** the keys move from a runtime fetch into the configuration the deployment already owns (DP-2).

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| `AuthService` | Verifies bearer tokens and checks roles for the controllers. Not for issuing tokens or managing users, which stays with Keycloak. | 🟨 modified: accepts tokens of every pinned key, so a rotation is a rollout instead of an outage; refuses to start without keys. |
| `keycloak.signingKeys` (`config.jsonc`, `defaults.mts`) | The realm public keys a deployment trusts, by `kid`. Not the Keycloak URL or credentials. | 🟩 added: operators choose which keys are trusted. |

**Important interfaces:** `config.jsonc`, `keycloak.signingKeys`:

```diff
 "keycloak": {
   "url": "http://localhost:8081",
   "realm": "flatland",
   "audience": "fab",
+  "signingKeys": {                                            // added
+    "6-4Sb6R5hEDz9RTp7rslN-1vPwZZXF-QhwBMXedVigM": "MIIBIjANBg…IDAQAB"
+  },
   "timeout": 30000
 }
```

The key is the local realm's (shortened here). Nothing is removed.

## 6. Runtime view

*How the components work together at runtime: the flows and modes the change adds or changes, when it changes behaviour.*

### 6.1 Startup and verifying a token (REQ-1, REQ-2, REQ-3)

*One flow or mode, as a sequence or state diagram.*

Notation: [sequence diagram in Mermaid](https://mermaid.js.org/syntax/sequenceDiagram.html).

```mermaid
sequenceDiagram
  participant main
  participant AuthService
  participant Controller
  participant jsonwebtoken
  main->>AuthService: create(config)
  alt signingKeys empty or not a public key
    AuthService-->>main: throws, the backend does not start
  else valid
    AuthService-->>main: kid to key map, pinned kids logged
  end
  Controller->>AuthService: authentication(req)
  AuthService->>jsonwebtoken: verify(token, getKey)
  jsonwebtoken->>AuthService: getKey(header)
  alt kid pinned
    AuthService-->>jsonwebtoken: public key
    jsonwebtoken-->>AuthService: payload, or signature, expiry or audience error
  else kid not pinned or missing
    AuthService-->>jsonwebtoken: error naming the quoted kid
    jsonwebtoken-->>AuthService: error
  end
  AuthService-->>Controller: payload and error
```

## 7. Deployment view

*Where the components run and how they are delivered, when the change touches it.*

- Every backend deployment (fab, fab-int, ai4realnet, ai4realnet-int, …) needs `keycloak.signingKeys` in its mounted
  `config.jsonc` before it runs this version (§8.2): the realm's current key, copied from Keycloak's admin console.
- `docker-compose.yml`'s backend mounts `docker/config-demo.jsonc`, which pins the local realm's key; the image itself
  ships no configuration and does not start without one.

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `main` `02b3aa7`. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | A configuration value without a usable default: the service validates it at startup and throws, so `main.mts` exits. | §4.3 |
| PAT-2 | The integration tests derive configuration from the files the test stack imports (the realm's key from `flatland-realm.json`) instead of copying it. | §4.5 |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

- **Deployments: `keycloak.signingKeys` is required.** A backend whose `config.jsonc` lacks it no longer starts
  ("keycloak.signingKeys is empty: …"). Who: every deployment, and local setups with their own `config.jsonc` (the
  dev server copies `config.jsonc` only if none exists). Migration: before rolling out, add the realm's current
  `kid` and public key (Realm settings → Keys) to each deployment's `config.jsonc`; the repo's `config.jsonc`,
  `docker/config-demo.jsonc` and `docker/config-isolated-services.jsonc` pin the local realm's key (S-2).
  Compatibility is not kept on purpose (Q-1 revisited: a silent fallback would hide the misconfiguration).
- **Behaviour: keys are no longer fetched.** A new Keycloak key is rejected until it is pinned and rolled out;
  `docs/ADMINISTRATION.md` describes the procedure (S-2).
- **Dependency: `jwks-rsa` is removed** (S-3). Nothing else in the repo imports it.
- None for callers: `authentication` and `authorization` keep their signatures and results.

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

✅ ~~**(Q-1) Cache and rate limit settings: library defaults in code, or configurable?**~~ **Decided 2026-12-16:** a),
plus a warning log on key rotation. Revisited the same day, see below.

✅ ~~**(Q-2) How do the tests serve a changing key set?**~~ **Decided 2026-12-16:** a), a local `node:http` server.
Superseded the same day: with pinned keys nothing is served.

✅ ~~**(Q-1) revisited 2026-12-16: how does the backend get Keycloak's keys without an unauthenticated lockout
(F-2)?**~~ **Decided 2026-12-16:** d), the public keys pinned in `config.jsonc` (`keycloak.signingKeys`, `kid` →
base64 public key); the backend refuses to start without them. Options were: a) a whole-key-set cache with a fetch
cooldown, b) `jose`'s `createRemoteJWKSet`, c) `jwks-rsa` without rate limit, d) pinned keys (public keys or only
`kid`s).

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-16 | ~~✅ Q-1: `jwks-rsa`'s cache defaults and 10 fetches per minute stay in code; a new signing key is logged as warning.~~ Replaced by Q-1 revisited (2026-12-16). | A new key would be picked up at once; no deployment needed other values. | - |
| 2026-12-16 | ~~✅ Q-2: the rotation tests serve the key set from a `node:http` server.~~ Replaced by Q-1 revisited (2026-12-16). | Real fetch, cache and rate limit under test. | - |
| 2026-12-16 | ✅ Q-1 revisited: pin the realm's public keys in `config.jsonc`; fail at startup without them (§4.3, §4.4). | F-2: `jwks-rsa`'s rate limit below its per-`kid` cache let anyone lock all users out. Keycloak rotates only by admin action, every three to six months as recommended, so a planned rollout per rotation is acceptable, and the deployment then controls which keys it trusts. Public keys rather than only `kid`s: the same rotation work, but no runtime call to Keycloak and no `jwks-rsa`. Not a), b) or c): they keep a runtime fetch whose limits need tuning; not a silent fallback when unset: it would hide the misconfiguration. | Breaking for deployments (§8.2); rotation procedure in `docs/ADMINISTRATION.md`; `jwks-rsa` removed; the issue's "without restarting" becomes "after a rollout" (REQ-1); REQ-5 superseded; F-2, F-3, F-5, F-6, F-7 fixed by S-2. |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

PR [#756](https://github.com/flatland-association/flatland-benchmarks/pull/756), based on `main` 02b3aa7 (rebased from 1208d1d3 on 2026-12-16; SHAs below are the rebased ones), checked at
4b17754 on 2026-12-16. No review threads, conversation comments or reviews yet; the PR adds no TODOs. F-1 comes from
the issue-reference check. Code review findings (F-2–F-7) were added on 2026-12-16, at 4b17754; their line numbers
refer to it. Code review findings (F-8–F-15) were added on 2026-12-16, at 2fa14f4; their line numbers refer to it. F-16 was
added on 2026-12-16 from CI run 49812819805 (`test-e2e`), at 2fbf5d8.
Fixed: ✅ fixed, ⏭️ taken over by a follow-up (§1.4), empty while open; "resolved" in
Source marks threads resolved and checkboxes ticked on GitHub; ⚠️ marks a comment resolved on GitHub without a code
change and without a reason; ❌ next to ✅ marks a finding fixed in the code whose PR comment is not resolved yet.

| Fixed | ID | Source | Category | Severity | Finding | Commit message |
|---|---|---|---|---|---|---|
| ✅ | F-1 | issue reference | style | low | `ts/backend/src/app/features/services/auth-service.spec.ts:144`: the comment above `describe('signing key rotation')` starts with "Issue #740:", but the PR closes #740, so the code should not refer to it. Fixed in 37483c7 (S-2) (the rewritten spec has no such comment). | `fix(backend): verify tokens only with the signing keys pinned in the configuration.` |
| ✅ | F-2 | code review | security | high | `ts/backend/src/app/features/services/auth-service.mts:27-33`: anyone without a login can lock all users out. `jwks-rsa`'s rate limiter sits below its cache, and a fetch caches only the requested `kid`. `jwt.verify` asks for the key before it checks the signature, so more than 10 tokens per minute with random `kid`s keep the bucket empty; when the current key's entry expires (every 10 minutes) or Keycloak rotates, its re-fetch fails and every request fails while the flood lasts. `main` had no such lockout. Reversed Q-1 and DP-2; Q-1 revisited decided pinned keys. Fixed in 37483c7 (S-2) (no fetch at all). | `fix(backend): verify tokens only with the signing keys pinned in the configuration.` |
| ✅ | F-3 | code review | security | low | `ts/backend/src/app/features/services/auth-service.mts:45`: the token's `kid` comes from the client and is logged as-is at error level; newlines in it forge log lines, and every bad token writes two error lines. Fixed in 37483c7 (S-2) (one error, `kid` JSON-quoted). | `fix(backend): verify tokens only with the signing keys pinned in the configuration.` |
| ✅ | F-4 | code review | test-coverage | low | `ts/backend/src/app/features/services/auth-service.spec.ts:141,207`: spies restored only if every assertion passes; the table shares one `AuthService` and its key cache, so case order matters. Fixed in 37483c7 (S-2) (`afterEach` restores, one `AuthService` per case). | `fix(backend): verify tokens only with the signing keys pinned in the configuration.` |
| ✅ | F-5 | code review | robustness | low | `ts/backend/src/app/features/services/auth-service.mts:41`: the "new signing key" warning is written before the signature check, so a forged token naming another key of the key set triggers it. Fixed in 37483c7 (S-2) (the runtime warning goes; pinned `kid`s are logged at startup). | `fix(backend): verify tokens only with the signing keys pinned in the configuration.` |
| ✅ | F-6 | code review | type-hints | low | `ts/backend/src/app/features/services/auth-service.mts:52`: `logNewSigningKey(kid: string)` gets `undefined` for a key without `kid`. Fixed in 37483c7 (S-2) (method removed; a token without `kid` is rejected). | `fix(backend): verify tokens only with the signing keys pinned in the configuration.` |
| ✅ | F-7 | code review | design | low | `ts/backend/src/app/features/services/auth-service.mts:24-30`, `auth-service.spec.ts:217`: the 10-minute cache age is only `jwks-rsa`'s default. Fixed in 37483c7 (S-2) (no cache any more). | `fix(backend): verify tokens only with the signing keys pinned in the configuration.` |
| ✅ | F-9 | code review | robustness | low | `ts/backend/src/app/features/services/auth-service.mts:25-41`: a value that is not a string (`"signingKeys": { "abc": null }`) crashes startup with `TypeError: value.replace is not a function`, which names neither the setting nor the `kid`; an array or string `signingKeys` is turned into entries by index. A pasted certificate (Keycloak's "Certificate" button) or a `BEGIN RSA PUBLIC KEY` (PKCS#1) fails with an ASN.1 error that does not say what is expected. Fix: check that `signingKeys` is a plain object and each value a string, and say "expected the base64 SubjectPublicKeyInfo ('Public key', not 'Certificate')" in the error. Fixed in d08da4d (S-4). | `fix(backend): name the setting and the expected format when a pinned signing key cannot be read.` |
| ✅ | F-10 | code review | docs | low | `docs/ADMINISTRATION.md:43`: lists `config.jsonc` and `docker/config-demo.jsonc` as the files that pin the local realm's key, but `docker/config-isolated-services.jsonc` pins it too; after a realm key change that file would be missed. The admin console labels ("Realm settings → Keys → Providers", "Public key") in the same file and in `ts/backend/src/app/features/config/defaults.mts:26-28` are written from memory, not checked against Keycloak 26.8. Fix: name all three files; check the labels in the running admin console. Fixed in 3c7acb1 (S-6). The admin console labels are still unchecked against a running Keycloak 26.8. | `docs(backend): name every configuration that pins the local realm's signing key.` |
| ✅ | F-11 | code review | design | low | `ts/backend/src/app/features/services/auth-service.mts:44`, `ts/backend/test/integration/setup.mts:66-75`, `ts/backend/src/app/features/services/auth-service.spec.ts:21-24`: Keycloak's `kid` derivation (base64url SHA-256 of the SubjectPublicKeyInfo) is written three times. `getTestRealmSigningKeys` also fails with a bare `TypeError` when the realm file has no `rsa-generated` provider. Fix: export one `keycloakKeyId(spki: Buffer)` from `auth-service.mts`, use it in all three places, and throw a named error for a missing provider. Fixed in a5f8a60 (S-5). | `refactor(backend): derive Keycloak's key ID in one place.` |
| ✅ | F-12 | code review | style | low | `ts/backend/src/config/config.jsonc:27-28`, `docker/config-demo.jsonc:27-28`, `docker/config-isolated-services.jsonc:35-36`: the new comment stands above `signingKeys`, while these files put a key's comment after it (`// must be present in JWT's aud` after `audience`); in `config.jsonc` and `config-demo.jsonc` it follows audience's comment directly, so the two read as one. Fix: move it after the `signingKeys` block. Fixed in 3c7acb1 (S-6). | `style(backend): put the signing keys' comment after the setting, as for the other settings.` |
| ✅ | F-16 | CI `test-e2e` | bug | high | `ts/backend/package.json:16`: `test-e2e` fails: the backend stops at startup with "keycloak.signingKeys is empty". `private:serve` copies `config.jsonc` with `cp -n … "$_"`; `$_` is the last argument of the previous command only in bash. npm runs scripts with `sh`, which is dash on the Ubuntu runner, where `$_` is the shell's path (`/usr/bin/dash`), so `cp -n` skips the existing file and copies nothing. The e2e backend has always run on the defaults, which worked until the signing keys had to be pinned. Fix: copy to `backend-serve/config`. Fixed in ee2ad8c (S-7). | fix(backend): copy the configuration into the end-to-end test's backend also when npm runs scripts with dash. |
| ⏭️ | F-13 | code review | design | low | `ts/backend/src/app/features/config/defaults.mts:22-25`: `keycloak.timeout`, `url` and `realm` are no longer read by the backend, but stay in the defaults and the three configurations without a note; an operator raising `timeout` sees no effect. Taken over by the follow-up "Remove `keycloak.url`, `realm` and `timeout`" (§1.4). | `refactor(backend): remove the Keycloak settings the backend no longer reads.` |
| ⏭️ | F-14 | code review | security | low | `ts/backend/src/app/features/services/auth-service.mts:101`: `jwt.verify` checks the audience but not the issuer (`iss`); any token of a realm whose key is pinned and whose `aud` is `fab` is accepted, whatever issuer URL it carries. On `main` as well. Checking `iss` needs the public issuer URL, which differs from the internal `keycloak.url` in Docker, so it is a new setting. Pinning `algorithms` is not needed: `jsonwebtoken` already allows only RSA algorithms for an RSA key. Taken over by the follow-up "Check the token's issuer" (§1.4). | `fix(backend): reject tokens from another issuer than the configured Keycloak realm.` |
| ⏭️ | F-15 | code review | security | low | `ts/backend/src/app/features/services/auth-service.mts:86-88`: every rejected token is logged at error level, so an unauthenticated client can flood the log with junk tokens. On `main` as well. Fix: log rejected tokens at warn or debug level, keeping errors for misconfiguration. Taken over by the follow-up "Log rejected tokens below error level" (§1.4). | `fix(backend): log rejected tokens below error level.` |
| — | F-8 | code review | design | medium | 37483c7's commit message (`ts/backend/src/app/features/services/auth-service.mts:21`): the change stops every deployment without `keycloak.signingKeys` from starting, but the commit is a plain `fix(backend):`, so release-please makes it a patch release (0.21.1) and the changelog gives no warning. This reverses the decision of 2026-12-16 to drop the `BREAKING CHANGE:` footer (which would make 1.0.0, as `bump-minor-pre-major` is `false`). Options: keep it and warn in the release notes by hand; `feat(backend):` for a minor release (0.22.0) with the migration note in the body; or the footer after all. Dropped: kept as `fix(backend):`; 0.21.1 and 0.22.0 are both fine (chenkins, 2026-12-16). | `fix(backend): verify tokens only with the signing keys pinned in the configuration.` |

**Issue references:** the PR closes [#740](https://github.com/flatland-association/flatland-benchmarks/issues/740)
(commit message "Closes #740."). No code refers to it any more (F-1, fixed in 37483c7).

Not a finding of the PR: an uncommitted edit of `docker-compose.yml` (a pasted prompt in the Keycloak comment) is
outside the branch and stays out of every commit.

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

- **Signing key** (`keycloak.signingKeys`, `AuthService.signingKeys`): a realm key pair whose private half Keycloak
  signs tokens with; the backend holds only the public half. Not the HMAC or encryption keys of the realm.
- **`kid`** (`header.kid`): the key ID in a token's header; selects the pinned key to verify with. Keycloak derives it
  from the public key unless the key was imported with an explicit one.
- **Pinned key**: a public key listed in a deployment's `keycloak.signingKeys`; only these are trusted.
- **Key rotation**: replacing the realm's active signing key (§4.4). Not a change of the realm or the audience.
- **Key set** (JWKS, `.../protocol/openid-connect/certs`): Keycloak's published public keys; the backend no longer
  reads it.

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-1 | - | One `JwksClient` per `AuthService` with cache and rate limit; rotation tests; warning on a new signing key. Superseded by S-2. | bug | high | `fix(backend): verify tokens with the signing key named by their kid, so key rotations need no restart.` | 4b17754 | - | - |
| ✅ S-2 | F-1–F-7 | Pinned keys: `keycloak.signingKeys` in the defaults and the three configurations, `AuthService` checks them at startup and looks up the `kid` (§4.3); spec rewritten, integration setup and `config.spec.ts` adapted (§4.5); rotation procedure in `docs/ADMINISTRATION.md` (§4.4). Breaking for deployments (§8.2), migration documented there. | security | high | `fix(backend): verify tokens only with the signing keys pinned in the configuration.` | 37483c7 | S-1 | - |
| ✅ S-3 | - | Remove `jwks-rsa` from `package.json` and the lockfile. | build | low | `build(deps): remove jwks-rsa, the backend no longer fetches keys.` | 2fa14f4 | S-2 | - |
| ✅ S-4 | F-9 | Check that `keycloak.signingKeys` is an object of strings, and name the expected format ("Public key", not "Certificate") in the startup error; tests for `null`, an array and a certificate. | robustness | low | `fix(backend): name the setting and the expected format when a pinned signing key cannot be read.` | d08da4d | S-2 | - |
| ✅ S-5 | F-11 | Export `keycloakKeyId(spki)` from `auth-service.mts` and use it in `AuthService`, the integration setup and the spec; a named error when the realm file has no `rsa-generated` provider. | design | low | `refactor(backend): derive Keycloak's key ID in one place.` | a5f8a60 | S-4 | - |
| ✅ S-6 | F-10, F-12 | Name all three configurations that pin the local key in `docs/ADMINISTRATION.md`; check the admin console labels; move the configurations' `signingKeys` comment after the setting. | docs | low | `docs(backend): name every configuration that pins the local realm's signing key.` | 3c7acb1 | S-2 | - |
| ✅ S-7 | F-16 | Name the configuration's target directory in `private:serve` instead of `$_`. | bug | high | `fix(backend): copy the configuration into the end-to-end test's backend also when npm runs scripts with dash.` | ee2ad8c | S-2 | - |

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
| `ts/backend/package.json` | `private:serve` copies `config.jsonc` to `backend-serve/config`, not to `$_` (S-7). |
| `ts/backend/src/app/features/services/auth-service.mts` | `AuthService`: `publicKey` and the `JwksClient` removed; `signingKeys` map and `parseSigningKeys` added, checked in the constructor; `getKey` looks up the pinned key by `kid`. |
| `ts/backend/src/app/features/config/defaults.mts` | `keycloak.signingKeys: {}`. |
| `ts/backend/src/config/config.jsonc`, `docker/config-demo.jsonc`, `docker/config-isolated-services.jsonc` | `keycloak.signingKeys` with the local realm's key. |
| `ts/backend/src/app/features/services/auth-service.spec.ts` | Rewritten for pinned RSA keys; one `AuthService` per case; startup and `kid` tests. |
| `ts/backend/src/app/features/config/config.spec.ts` | `config.jsonc` matches the defaults except for its pinned key. |
| `ts/backend/test/integration/setup.mts` | `getTestConfig()` pins the test realm's key, derived from `flatland-realm.json`. |
| `docs/ADMINISTRATION.md` | "Rotating Keycloak's signing key". |
| `package.json`, `package-lock.json` | `jwks-rsa` removed (S-3). |

Unchanged on purpose: `authentication`/`authorization`, `Controller`, the test adapters, `docker-compose.yml`,
`docker/keycloak/flatland-realm.json`, the frontend.
