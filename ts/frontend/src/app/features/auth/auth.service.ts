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
    this.oauthService.loadDiscoveryDocumentAndTryLogin()
    // Update auth state when auth service events occur
    this.oauthService.events.subscribe((e) => {
      switch (e.type) {
        // successfully logged in when a token is received
        case 'token_received': {
          this._authState.next('loggedin')
          // if a state was passed, use that for redirect
          const state = decodeURIComponent(this.oauthService.state || '')
          if (state && state !== '/') {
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
   * Starts the login flow. This function will redirect the user to the login
   * form.
   * @param state State passed around during login, used as redirect url on success.
   * @returns {Promise} Promise resolving when login succeeded.
   */
  async logIn(state?: string) {
    const keycloakTab = window.open('about:blank', 'keycloakTab')!
    await this.oauthService.initImplicitFlowInPopup({ windowRef: keycloakTab }).then(() => {
      if (state && state !== '/') {
        this.router.navigate([state])
      }
    })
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
