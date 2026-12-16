import { Injectable, inject } from '@angular/core'
import { Router } from '@angular/router'
import { OAuthService } from 'angular-oauth2-oidc'
import { Observable, ReplaySubject } from 'rxjs'
import { environment } from '../../../environments/environment'

export type AuthState = 'loggedin' | 'loggedout'

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  oauthService = inject(OAuthService)
  private router = inject(Router)

  private _authState = new ReplaySubject<AuthState>(1)
  /** `isAdmin` of the last access token read, so the token is decoded once, not on every change detection. */
  private adminCache?: { token: string; isAdmin: boolean }
  /**
   * Resolves when the login state is known after the app starts: the discovery document is loaded, a login redirect
   * is processed, and an expired access token is refreshed if there is a refresh token. Never rejects.
   * Await it before deciding on `isLoggedIn()` at startup, e.g. in a route guard.
   */
  ready: Promise<void> = Promise.resolve()

  constructor() {
    // expose service for debugging purposes
    //@ts-expect-error any
    window['authService'] = this
    // silently fail if no config was provided
    if (!environment.authConfig) return
    this.oauthService.configure(environment.authConfig)
    this.oauthService.setupAutomaticSilentRefresh()
    // Try logging user in, don't start login flow if it doesn't work.
    // To start the login flow, call `logIn()`.
    this.ready = this.oauthService
      .loadDiscoveryDocumentAndTryLogin()
      .then(() => this.refreshExpiredAccessToken())
      .catch((error) => console.warn('Could not restore the login', error))
      .then(() => {
        if (!this.isLoggedIn()) this._authState.next('loggedout')
      })
    // Update auth state when auth service events occur
    this.oauthService.events.subscribe((e) => {
      switch (e.type) {
        // successfully logged in when a token is received
        case 'token_received': {
          this._authState.next('loggedin')
          // if a state was passed, use that for redirect
          const state = decodeURIComponent(this.oauthService.state || '')
          if (state && state !== '/') {
            // only once: later tokens (automatic refresh) keep the user where they are
            this.oauthService.state = ''
            this.router.navigate([state])
          }
          break
        }
        // logged out on explicit logout and token errors
        case 'logout':
        case 'token_error':
        case 'token_validation_error':
        case 'token_refresh_error': {
          this._authState.next('loggedout')
          break
        }
      }
    })
    // It's also possible that the locally stored token is still valid, treat
    // this as being logged in
    if (this.isLoggedIn()) {
      this._authState.next('loggedin')
    }
  }

  /**
   * Returns the `AuthState` as observable.
   */
  getAuthState() {
    return this._authState as Observable<AuthState>
  }

  /**
   * Returns whether the user is logged in.
   */
  isLoggedIn() {
    // assume user is logged in if in possession of valid token
    return this.oauthService.hasValidAccessToken()
  }

  /**
   * Refreshes an expired access token with the stored refresh token (scope `offline_access`).
   * The automatic silent refresh only renews tokens that are still valid, so after a reload with an
   * expired access token nothing else would. A failed refresh emits `token_refresh_error`.
   */
  private async refreshExpiredAccessToken() {
    if (this.isLoggedIn() || !this.oauthService.getRefreshToken()) return
    try {
      await this.oauthService.refreshToken()
    } catch {
      // refresh token expired or revoked: the user stays logged out
    }
  }

  /**
   * Starts the login flow. After a user action (a click), the login form opens in a popup and the
   * app stays as it is. Otherwise, e.g. in a route guard on a page load or after a 401 response,
   * browsers block popups, so the whole page is redirected to the login form and comes back to
   * `state` (see `token_received`).
   * @param state State passed around during login, used as redirect url on success.
   * @returns {Promise} Promise resolving when login succeeded in the popup; rejects with
   * `popup_blocked` or `popup_closed` from angular-oauth2-oidc. When the page is redirected, it
   * never settles: the page leaves, so callers must not go on as if the user were logged in.
   */
  async logIn(state?: string) {
    if (!this.mayOpenPopup()) {
      this.oauthService.initCodeFlow(state ?? '')
      return new Promise<never>(() => undefined)
    }
    const keycloakTab = window.open('about:blank', 'keycloakTab')!
    await this.oauthService.initImplicitFlowInPopup({ windowRef: keycloakTab }).then(() => {
      if (state && state !== '/') {
        this.router.navigate([state])
      }
    })
  }

  /**
   * Whether the browser lets the app open the login popup now: only during a user action
   * (transient activation, https://developer.mozilla.org/en-US/docs/Glossary/Transient_activation).
   * Browsers without `navigator.userActivation` keep the popup, as before.
   */
  private mayOpenPopup() {
    return navigator.userActivation?.isActive ?? true
  }

  /**
   * Logs user out and redirects them to home.
   */
  logOut() {
    return this.oauthService.logOut(false)
  }

  /**
   * Returns the UUID of currently logged in user.
   */
  get userUuid(): string | undefined {
    const claims = this.oauthService.getIdentityClaims()
    return claims?.['sub']
  }

  get claims(): { email: string; name: string; roles: string[] } {
    return this.oauthService.getIdentityClaims() as {
      email: string
      name: string
      roles: string[]
    }
  }

  get scopes(): string[] {
    return this.oauthService.getGrantedScopes() as string[]
  }

  /**
   * Returns whether the user has the `Admin` role, read from the access token's
   * `resource_access[clientId].roles` like the backend does (`AuthService.authorization`,
   * with `clientId` being the backend's `keycloak.audience`).
   * Only for showing or hiding UI; the backend authorizes every request itself.
   */
  get isAdmin(): boolean {
    const token = this.oauthService.getAccessToken()
    if (this.adminCache?.token !== token) {
      this.adminCache = { token, isAdmin: this.hasAdminRole(token) }
    }
    return this.adminCache.isAdmin
  }

  private hasAdminRole(token: string): boolean {
    const clientId = environment.authConfig?.clientId
    if (!clientId || !token) return false
    try {
      const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
      const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0))
      const claims = JSON.parse(new TextDecoder().decode(bytes))
      const roles = claims?.resource_access?.[clientId]?.roles
      return Array.isArray(roles) && roles.includes('Admin')
    } catch {
      return false
    }
  }
}
