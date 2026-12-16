# Log in again when a login-guarded page is reloaded with an expired token (#754)

> **Status:** plan of 2026-12-15, built by 2026-12-15. Based on `main` `1208d1d3`. Issue
> [#754](https://github.com/flatland-association/flatland-benchmarks/issues/754) ("Reloading a login-guarded page
> with an expired token shows an empty page instead of the login"). Branch `fix/754-login-on-expired-token`, PR
> [#755](https://github.com/flatland-association/flatland-benchmarks/pull/755). Open questions: §9.1 (Q-1, Q-2: implemented as proposed, to be confirmed in review).
>
> **Why:** a user who reloads "My submissions" after the access token expired sees an empty page, with no login and no
> error message. The access token lives 5 minutes (local realm), so this happens after any break. The user has to
> know to click "Login" and then navigate back.

## 1. Introduction and goals

*What the change is for: the requirements, the qualities that matter, who has a stake, and what it leaves out.*

### 1.1 Requirements overview (functional requirements)

*The issue's text and the numbered requirements the rest of the plan refers to.*

> When the access token has expired, reloading a page that needs a login (`/my-submissions`) shows an empty page.
> The header says "Login", and the URL changes to `/`. There is no redirect to Keycloak and no error message.
> […] **Expected:** the Keycloak login opens (or the token is refreshed silently), and "My submissions" is shown
> afterwards.

Requirements:

- **REQ-1** A reload of a login-guarded page with an expired access token and a valid refresh token renews the token
  silently and shows the page.
- **REQ-2** If the token can't be renewed, the Keycloak login opens, and after the login the user is back on the page
  they reloaded.
- **REQ-3** The guard decides only after the login is restored (discovery document loaded, a login redirect
  processed, the refresh tried).
- **REQ-4** A login that can't complete (popup blocked or closed) causes no uncaught error.
- **REQ-5** At startup without a valid token, the auth state is "logged out".
- **REQ-6** (found while building, Q-2) After a login, the app navigates to the page of the login once, not again on
  every later token refresh.

### 1.2 Quality goals (non-functional requirements)

*The few qualities the design must reach, each with a concrete scenario.*

| ID | Priority | Quality goal | Scenario |
|---|---|---|---|
| NFR-1 | 1 | No change for a click on "Login" | A logged-out user clicks "Login": the popup opens as before, the page stays as it is. |
| NFR-2 | 2 | No change with a valid token | A reload with a valid token shows the page with no extra request to Keycloak. |

### 1.3 Stakeholders

*Who asks for the change, decides on it, reviews it or works with the result, and what they expect.*

| Role | Name | Expectations |
|---|---|---|
| Participants | FAB users | Reloading or returning to a page keeps them logged in, or leads them to the login. |
| Platform admins | FAB operators | The Keycloak client allows the redirect URIs the frontend uses (§2.2). |

### 1.4 Follow-ups (not in this PR)

*What this PR leaves out, why, and where it goes later.*

| Follow-up | Why not in this PR | From | Findings | Issue |
|---|---|---|---|---|
| Show a message when the login popup is blocked or closed (today only a console warning). | Rare after a click; not asked by the issue. | REQ-4 | - | - |
| Let API requests wait for `AuthService.ready`, so a request at startup never carries an expired token. | Public endpoints ignore an expired token; protected ones answer 401, which now leads to the login (§4.5). | §2.1 | - | - |
| An end-to-end test of the full-page login round trip against Keycloak (Cypress). | Needs the docker stack; checked by unit tests and the mock here. | §4.2 | - | - |

## 2. Constraints

*What limits the design from outside: platform, organisation and conventions.*

| ID | Constraint | Kind | Explanation |
|---|---|---|---|
| C-1 | Browsers open popups only during a user action (transient activation). | technical | [MDN: transient activation](https://developer.mozilla.org/en-US/docs/Glossary/Transient_activation). A route guard on a page load, or a 401 handler, runs without one. |
| C-2 | angular-oauth2-oidc 20.0.2 | technical | Its automatic silent refresh only sets timers for tokens that are still valid (`setupExpirationTimers`); its interceptor sends the stored access token even when it has expired. |
| C-3 | Keycloak client `fab`, code flow with PKCE, scope `offline_access` | organisational | The redirect URIs are configured per deployment in Keycloak, not in this repo. |

### 2.1 Limitations

*What the built code gets wrong or ignores, each with the TODO or issue that tracks it.*

- A blocked or closed login popup only logs a console warning (§1.4).
- API requests sent before `ready` resolves still carry the expired token. Public endpoints ignore it; a protected
  one answers 401 and the 401 handler starts the login (§1.4).
- The full-page login leaves the page: unsaved input on it is lost. It happens only when no popup may open, where
  before nothing happened at all.
- The end-to-end test fakes the user action (`UserActivation.prototype.isActive`), as Cypress clicks are synthetic:
  it covers the popup login, not the full-page login (§1.4).

### 2.2 Assumptions

Not checked in code; they hold by construction of the Keycloak client's configuration.

- The client `fab` allows the app's origin as a redirect URI, besides `<origin>/silent-refresh.html` (documented in
  `docs/ADMINISTRATION.md`, "Login (Keycloak client)"). The local realm allows `http://localhost:4200/*`; production
  must be checked by an admin before the merge.

## 3. Context and scope (checked 2026-12-15 on `main` `1208d1d3`)

*The code on the base branch that the change works in, as it is before the change, and where the change stops.*

- `AuthGuard.canActivate` (`ts/frontend/src/app/guards/auth.guard.ts`) guards only `/my-submissions`. Without a valid
  token it calls `AuthService.logIn(state.url)` without awaiting it, and returns `false`.
- `AuthService` (`ts/frontend/src/app/features/auth/auth.service.ts`):
  - the constructor starts `loadDiscoveryDocumentAndTryLogin()` without keeping its promise, and
    `setupAutomaticSilentRefresh()`;
  - `logIn(state)` opens `about:blank` as a popup and runs `initImplicitFlowInPopup` in it (the code flow, despite the
    name), then navigates to `state`;
  - on `token_received` it emits `loggedin` and navigates to `oauthService.state` if set; it never clears that state.
- `ErrorHandlerService` calls `logIn()` on every unhandled HTTP 401.
- `NewSubmissionModalComponent` awaits `logIn()` when the modal opens without a login (after a click).
- Backend: `Controller` answers 401 only on endpoints with `authorizedRoles`; public endpoints ignore an invalid token.

On a reload with an expired token, the guard runs before the discovery document has loaded, no refresh is tried, and
both `window.open` calls are blocked (C-1). The navigation is cancelled, and the content stays empty:

<img src="login-on-expired-token/1-reload-expired-before.png" width="600">

Scope: the change touches the frontend's login only (`AuthService`, `AuthGuard`, `ErrorHandlerService`). Backend,
routes and the Keycloak realm stay as they are.

## 4. Solution strategy

*The fundamental choices and why, the rules the design follows, how it is verified, and the design of each part.*

| Quality goal | Scenario | Solution approach | Details |
|---|---|---|---|
| NFR-1 | Click on "Login" | The popup stays for user actions; only without one the page is redirected. | §4.4 |
| NFR-2 | Reload with a valid token | The refresh runs only for an expired token with a refresh token. | §4.3 |

### 4.1 Design principles

*The rules the design follows, each with its decision, the concepts it reuses instead of building new ones, and what
is not new on purpose.*

- **DP-1 Restore before deciding.** Whoever decides on the login at startup awaits `AuthService.ready` first. (REQ-3)
- **DP-2 The browser decides popup or redirect.** `logIn()` asks `navigator.userActivation.isActive`; callers don't
  pass a mode. (Q-1)
- **DP-3 Refresh before login.** An expired access token is renewed with the refresh token before the user is asked
  to log in. (REQ-1)

Reused concepts:

| Need | Reused concept | Instead of |
|---|---|---|
| Renew an expired token | `OAuthService.refreshToken()` with the stored refresh token | a silent login in an iframe |
| Full-page login | `OAuthService.initCodeFlow(state)` | a new login page with a button |
| Back to the page after the login | the existing `token_received` handler navigating to `oauthService.state` | a stored return URL |
| Detect a user action | `navigator.userActivation` (browser API) | tracking clicks in the app |

Not new on purpose: routes, the guard's place, the Keycloak realm, `environment.authConfig`.

### 4.2 Verification

*How each requirement and quality goal is shown to work: tests, CI checks, before and after screenshots.*

Screenshots: `realworldbaselines` customization, English; a development build against a mock FAB API and a mock
Keycloak (discovery document, token endpoint, login page), headless Chromium; the session storage holds an access
token that expired 10 minutes before and a refresh token. Before on `main` `1208d1d3`, after on this branch.

| ID | Requirement | Test or check | Result | Screenshots |
|---|---|---|---|---|
| REQ-1 | Silent refresh on reload | `auth.service.spec.ts` "should refresh an expired access token …"; browser: token endpoint accepts | ✅ One `POST …/token`, "My submissions" shown, user name in the header. | before: [1](login-on-expired-token/1-reload-expired-before.png), after: [2](login-on-expired-token/2-reload-expired-refreshed-after.png) |
| REQ-2 | Login when no refresh | spec "should redirect the page to the login form …"; browser: token endpoint rejects | ✅ The page goes to Keycloak's `…/auth` with `redirect_uri=http://localhost:4200` and state `/my-submissions`, no popup. The way back is the existing `token_received` navigation (spec "should navigate after login"); not run end to end (§1.4). | after: [3](login-on-expired-token/3-reload-expired-login-redirect-after.png) (mock login page) |
| REQ-3 | Guard waits | `auth.guard.spec.ts` "should decide only once the login is restored …" | ✅ | - |
| REQ-4 | No uncaught error | guard spec "should not throw when the login does not complete"; browser log | ✅ No `OAuthErrorEvent` in the console. | - |
| REQ-5 | Logged out at startup | specs "should be logged out …" (no refresh token, refresh fails, discovery fails) | ✅ | - |
| REQ-6 | Navigate once | spec "should navigate only once after login, not again on a token refresh" | ✅ | - |
| NFR-1 | Click on "Login" unchanged | spec "should navigate after login" (with user activation: popup) | ✅ | - |
| NFR-2 | Valid token unchanged | spec "should not refresh a valid access token"; browser reload with a valid token | ✅ No token request. | - |

Also checked: frontend lint, all 35 frontend unit tests, the production build (only the bundle-budget warning, as on
`main`).

### 4.3 Restoring the login at startup (REQ-1, REQ-3, REQ-5)

`AuthService.ready` chains `loadDiscoveryDocumentAndTryLogin()`, then `refreshExpiredAccessToken()` (only without a
valid access token and with a refresh token), and finally emits `loggedout` if there is still no valid token. It
never rejects: a failure logs a warning and leaves the user logged out. The guard awaits it.

### 4.4 Popup or full-page login (REQ-2, REQ-4; Q-1)

`logIn(state)` opens the popup only during a user action (`mayOpenPopup()`); otherwise it calls
`initCodeFlow(state)`. After the login, Keycloak redirects to the app's origin, `loadDiscoveryDocumentAndTryLogin()`
exchanges the code, and the `token_received` handler navigates to `state`. Browsers without `navigator.userActivation`
keep the popup, as before. The guard catches a rejected popup login.

### 4.5 After a 401 response

`ErrorHandlerService` passes the current path (`location.pathname`) to `logIn()`, so the full-page login comes back to
the page, and catches a rejected popup login.

### 4.6 Navigating after the login once (REQ-6; Q-2)

The `token_received` handler clears `oauthService.state` after navigating. angular-oauth2-oidc sets that state only
when it processes a login response, and keeps it otherwise, so before this change every automatic refresh (every few
minutes) navigated back to the page where the user had logged in.

## 5. Building block view

*The components the change adds or changes: an overview, why the system is split this way, what each is responsible
for, the important interfaces, and the planned data model.*

### 5.1 Frontend login

*One white box: its building blocks, why it is split this way, and the interfaces between them.*

```mermaid
flowchart LR
  G["AuthGuard 🟨"] -->|awaits ready, logIn| A["AuthService 🟨"]
  E["ErrorHandlerService 🟨"] -->|logIn on 401| A
  M["NewSubmissionModalComponent ⬜"] -->|logIn| A
  A -->|refreshToken, initCodeFlow, popup| O["OAuthService ⬜ (angular-oauth2-oidc)"]
  O --> K["Keycloak ⬜"]
```

Notation: [flowchart in Mermaid](https://mermaid.js.org/syntax/flowchart.html); 🟨 modified, ⬜ unchanged.

**Motivation:** the login logic stays in `AuthService` (DP-2); the guard and the error handler only ask it to log in.

**Contained building blocks:**

| Component | Responsibility | Change |
|---|---|---|
| `AuthService` | Keeps the user's login and starts the login flow. Not for authorizing requests; the backend does that. | 🟨 modified: a reload with an expired token renews it or leads to the login; a login without a click opens in the whole page. |
| `AuthGuard` | Lets only logged-in users open guarded pages. Not for roles. | 🟨 modified: decides after the login is restored, so a reload no longer ends on an empty page. |
| `ErrorHandlerService` | Handles HTTP errors no caller handled. Not for errors a view handles itself. | 🟨 modified: after a 401 the login comes back to the current page. |
| `NewSubmissionModalComponent` | Asks for a login before a submission. | 🟨 modified: after a full-page login the user comes back to the page of the form, and the form no longer flashes up while the page leaves (S-5). |

**Important interfaces:** `AuthService.ready: Promise<void>` (new, awaited by `AuthGuard`); `AuthService.logIn(state)`
now redirects the page instead of opening a popup when there is no user action (its promise then never settles, as the page leaves; S-5).

## 6. Runtime view

*How the components work together at runtime: the flows and modes the change adds or changes, when it changes behaviour.*

### 6.1 Reload of a guarded page with an expired token (REQ-1, REQ-2, REQ-3)

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as AuthService
  participant G as AuthGuard
  participant K as Keycloak
  B->>A: page load (constructor)
  A->>K: discovery document
  G->>A: await ready
  A->>K: refresh token grant
  alt refresh succeeds
    K-->>A: new access token
    A-->>G: ready (logged in)
    G-->>B: show the page
  else refresh fails
    K-->>A: invalid grant
    A-->>G: ready (logged out)
    G->>A: logIn with the page URL
    A->>B: redirect the page to the Keycloak login
    K-->>B: back to the app with a code
    A->>K: code exchange
    A->>B: navigate to the page URL
  end
```

Notation: [sequence diagram in Mermaid](https://mermaid.js.org/syntax/sequenceDiagram.html).

## 8. Crosscutting concepts

*What the change introduces that other code will follow, and what it changes for existing callers.*

### 8.1 New patterns

*What is new compared with the base branch.*

Compared with `main` `1208d1d3`. What is reused, and what is not new on purpose, is in §4.1.

| ID | New | Defined in |
|---|---|---|
| PAT-1 | Code deciding on the login at startup awaits `AuthService.ready`. | §4.3 |
| PAT-2 | `logIn()` picks popup or full-page login by the browser's user activation. | §4.4, Q-1 |

### 8.2 Breaking changes

*What breaks for whom, and the migration path.*

None for users and callers: `logIn()` keeps its signature. Without a user action its promise now never settles
while the page leaves for Keycloak (before: it rejected with `popup_blocked`). Deployments need the app's origin as a
Keycloak redirect URI (§2.2).

## 9. Decisions

*The decisions behind the plan: the questions still open, the decisions taken, and how each review finding was settled.*

### 9.1 Open questions

*Choices not made yet, each with its options and a proposal.*

💡 **(Q-1) What happens on a guarded page when the token can't be renewed?**
- a) Redirect the whole page to the Keycloak login, and come back to the page. With a live Keycloak session (SSO), the
  user comes back without typing anything. Needs the origin as redirect URI (§2.2).
- b) Show a "Login required" page with a "Login" button that opens the popup. No Keycloak change, but one more click.

*Proposal:* a), as it brings the user back without a click when the Keycloak session is alive. Implemented as a), to
be confirmed in review.

💡 **(Q-2) Fix the repeated navigation after every token refresh (REQ-6) in this PR?** It is a separate bug, found while
reading the `token_received` handler, not reproduced in the browser.
- a) Yes, as its own commit (S-2), so it can be dropped on its own.
- b) No, as a follow-up issue.

*Proposal:* a), one line and a test. Implemented as a), to be confirmed in review.

### 9.2 Decision log

*Every decision by date, with why it was taken and what follows from it.*

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-15 | 💡 Q-1: full-page login when no popup may open (proposal, to be confirmed). | Popups are blocked without a user action (C-1); SSO brings the user back without a click. | §2.2 assumption; admin guide section; unsaved input is lost (§2.1). |
| 2026-12-15 | 💡 Q-2: clear the login state after navigating, in S-2 (proposal, to be confirmed). | Each refresh navigated back to the login page. | REQ-6, S-2. |

### 9.3 Code Review Findings

*Findings from code reviews, PR comments and TODOs, with their status and the commits that fix them.*

PR [#755](https://github.com/flatland-association/flatland-benchmarks/pull/755), based on `main` 1208d1d3. F-1 and F-2
were added on 2026-12-16 from CI run 49674105343 (`test-e2e`), at 40175f6; their line numbers refer to it. Fixed: ✅.

| Fixed | ID | Source | Category | Severity | Finding | Commit message |
|---|---|---|---|---|---|---|
| ✅ | F-1 | CI `test-e2e` | test-coverage | high | `ts/frontend/cypress/e2e/spec.cy.ts:25-27`: "Complete roundtrip" fails with "`cy.type()` failed because it targeted a disabled element" on `[data-input-submission-name]`. `cy.kcLogin` only opens Keycloak's session, so the app is logged out when the test clicks "New submission". Cypress clicks are synthetic, so `navigator.userActivation.isActive` is false and `logIn()` redirects the page instead of opening the popup that `main` opened there (§4.4). The test now fakes the user action a real click gives, as the unit tests do. Fixed in d75849b (S-4). | test(frontend): let the end-to-end test log in through the popup, as a real click does. |
| ✅ | F-2 | CI `test-e2e` | bug | low | `ts/frontend/src/app/components/new-submission-modal/new-submission-modal.component.ts:47-50`: when `logIn()` redirects the page (no user action left, e.g. after a slow click handler), its promise resolves at once and the modal shows its form while the page leaves for Keycloak; after the login the user lands on `/`, not back on the modal. Fix: `logIn()` returns a promise that does not settle when it redirects, and the modal passes its page as `state`. Fixed in ff95069 (S-5). | fix(frontend): keep the submission form hidden while the page leaves for the login. |

## 10. Glossary

*The domain and technical words the plan uses, with their code symbols.*

- **Access token** (`oauthService.getAccessToken()`): the token sent to the API; lives 5 minutes in the local realm.
- **Refresh token** (`oauthService.getRefreshToken()`): renews the access token without a login, from the scope
  `offline_access`. Not the Keycloak session.
- **Restored login** (`AuthService.ready`): the login state after the app started, once a refresh was tried.
- **Popup login** (`initImplicitFlowInPopup`): the Keycloak login in a popup; despite the name, the code flow.
- **Full-page login** (`initCodeFlow`): the whole page goes to Keycloak and comes back to the app's origin.
- **User activation** (`navigator.userActivation.isActive`): the browser's flag for "during a user action", which
  allows popups.
- **Login state** (`oauthService.state`): the page to return to after a login. Not the auth state (`AuthState`).

## 11. Execution plan and status

*The commits that build the change, in order, and which of them are done: the source of the PR's status.*

### 11.1 Steps

*One row per commit: what it does, the findings it fixes, its message, and its SHAs once committed.*

| ID | Findings | Step | Category | Severity | Commit message | Commit(s) | Needs | Blocked by |
|---|---|---|---|---|---|---|---|---|
| ✅ S-1 | - | `AuthService.ready` with the refresh, `logIn()` with popup or full-page login, the guard awaiting `ready`, the 401 handler passing the path; specs; admin guide section. | bug | high | fix(frontend): renew an expired token or open the login when a login-guarded page is reloaded. | 8bf6b5b4 | - | Q-1 |
| ✅ S-2 | - | Clear the login state after navigating; spec. | bug | medium | fix(frontend): navigate to the page of the login once, not again on every token refresh. | aef181d2 | - | Q-2 |
| ✅ S-3 | - | This plan, with before and after screenshots. | docs | low | docs(plans): plan the login on a reload with an expired token, with before and after screenshots. | 40175f6 | S-1 | - |
| ✅ S-4 | F-1 | The end-to-end test fakes the user action before the app loads. | test-coverage | high | test(frontend): let the end-to-end test log in through the popup, as a real click does. | d75849b | S-1 | - |
| ✅ S-5 | F-2 | `logIn()` does not settle when it redirects; the modal passes its page as `state`; specs. | bug | low | fix(frontend): keep the submission form hidden while the page leaves for the login. | ff95069 | S-1 | - |

## 12. Change inventory

*Every file the change adds, modifies, renames or removes, and what stays unchanged on purpose.*

### 12.1 New files

*The files the change adds, and what each adds.*

| File | Adds |
|---|---|
| `docs/plans/login-on-expired-token.md` | This plan. |
| `docs/plans/login-on-expired-token/*.png` | Before and after screenshots (§4.2). |
| `ts/frontend/src/app/components/new-submission-modal/new-submission-modal.component.spec.ts` | Specs: form hidden while the login redirects, page passed as `state`, form after a popup login (S-5). |

### 12.2 Modified files

*The files the change modifies, and what changes in each.*

| File | Changes |
|---|---|
| `ts/frontend/src/app/features/auth/auth.service.ts` | `ready`, `refreshExpiredAccessToken()`, `mayOpenPopup()`, `logIn()` with `initCodeFlow`, `loggedout` at startup (S-1); state cleared in `token_received` (S-2); `logIn()` never settles when it redirects (S-5). |
| `ts/frontend/src/app/features/auth/auth.service.spec.ts` | Stub with refresh and code flow; specs for §4.3, §4.4 (S-1) and §4.6 (S-2). |
| `ts/frontend/src/app/guards/auth.guard.ts` | Awaits `ready`; catches a rejected login. |
| `ts/frontend/src/app/guards/auth.guard.spec.ts` | Specs for waiting and for a rejected login. |
| `ts/frontend/src/app/features/error-handler/error-handler.service.ts` | `logIn(location.pathname)`, rejection caught. |
| `ts/frontend/src/app/features/error-handler/error-handler.service.spec.ts` | `logIn` resolves; checks the path. |
| `docs/ADMINISTRATION.md` | "Login (Keycloak client)": the redirect URIs the client must allow. |
| `ts/frontend/cypress/e2e/spec.cy.ts` | Fakes the user action before the app loads (S-4). |
| `ts/frontend/src/app/components/new-submission-modal/new-submission-modal.component.ts` | Passes its page to `logIn()` (S-5). |

Unchanged on purpose: routes, `environment*.ts`, `silent-refresh.html`, the Keycloak realm export, the backend.
