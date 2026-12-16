import { TestBed } from '@angular/core/testing'

import { provideHttpClient } from '@angular/common/http'
import { Router } from '@angular/router'
import { OAuthEvent, OAuthService, OAuthSuccessEvent } from 'angular-oauth2-oidc'
import { firstValueFrom, Subject } from 'rxjs'
import { AuthService } from './auth.service'

interface Context {
  service: AuthService
  oauthServiceStub: Partial<OAuthService> & { refreshToken: jasmine.Spy; initCodeFlow: jasmine.Spy }
  oauthServiceEvents: Subject<OAuthEvent>
  routerSpy: jasmine.SpyObj<Router>
}

function setupTestBed(options?: {
  initialAccessToken?: boolean
  refreshToken?: string
  refreshSucceeds?: boolean
  loadFails?: boolean
  accessToken?: string
}): Context {
  // stub OAuthService
  const oauthServiceEvents = new Subject<OAuthEvent>()
  let validAccessToken = options?.initialAccessToken ?? false
  const oauthServiceStub = {
    configure: () => undefined,
    setupAutomaticSilentRefresh: () => undefined,
    loadDiscoveryDocumentAndTryLogin: async () => {
      if (options?.loadFails) throw new Error('discovery document not loaded')
      return true
    },
    hasValidAccessToken: () => validAccessToken,
    getAccessToken: () => options?.accessToken ?? '',
    getRefreshToken: () => options?.refreshToken ?? '',
    refreshToken: jasmine.createSpy('refreshToken').and.callFake(async () => {
      if (!options?.refreshSucceeds) {
        oauthServiceEvents.next(new OAuthSuccessEvent('token_refresh_error'))
        throw new Error('invalid_grant')
      }
      validAccessToken = true
      oauthServiceEvents.next(new OAuthSuccessEvent('token_received'))
      return {}
    }),
    initImplicitFlowInPopup: async (..._args: unknown[]) => true,
    initCodeFlow: jasmine.createSpy('initCodeFlow'),
    state: undefined as string | undefined,
    events: oauthServiceEvents,
  }
  // spy on router
  const routerSpy = jasmine.createSpyObj('Router', ['navigate'])
  routerSpy.navigate.and.resolveTo(true)

  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      { provide: OAuthService, useValue: oauthServiceStub },
      { provide: Router, useValue: routerSpy },
    ],
  })
  const service = TestBed.inject(AuthService)

  return {
    service,
    oauthServiceStub,
    oauthServiceEvents,
    routerSpy,
  }
}

describe('AuthService', () => {
  describe('OAuth integration', () => {
    let context: Context

    beforeEach(() => {
      context = setupTestBed()
    })

    it('should be created', () => {
      expect(context.service).toBeTruthy()
    })

    it('should update auth state on login/logout', async () => {
      context.oauthServiceEvents.next(new OAuthSuccessEvent('token_received'))
      expect(await firstValueFrom(context.service.getAuthState())).toBe('loggedin')
      context.oauthServiceEvents.next(new OAuthSuccessEvent('logout'))
      expect(await firstValueFrom(context.service.getAuthState())).toBe('loggedout')
    })

    it('should redirect on login only when a state was passed', async () => {
      // try once with state
      context.oauthServiceStub.state = '/some-route'
      context.oauthServiceEvents.next(new OAuthSuccessEvent('token_received'))
      // This little trick is used to make the engine hand over to the task queue,
      // where observable callbacks are called:
      await Promise.resolve()
      expect(context.routerSpy.navigate).toHaveBeenCalledTimes(1)
      expect(context.routerSpy.navigate).toHaveBeenCalledWith(jasmine.stringMatching('/some-route'))
      //... once without
      context.oauthServiceStub.state = undefined
      context.oauthServiceEvents.next(new OAuthSuccessEvent('token_received'))
      await Promise.resolve()
      expect(context.routerSpy.navigate).toHaveBeenCalledTimes(1)
      //... and again once with
      context.oauthServiceStub.state = '/some-other-route'
      context.oauthServiceEvents.next(new OAuthSuccessEvent('token_received'))
      await Promise.resolve()
      expect(context.routerSpy.navigate).toHaveBeenCalledTimes(2)
      expect(context.routerSpy.navigate).toHaveBeenCalledWith(jasmine.stringMatching('/some-other-route'))
    })
  })

  describe('OAuth integration with automatic refresh', () => {
    let context: Context

    beforeEach(() => {
      context = setupTestBed({ initialAccessToken: true })
    })

    it('should have loggedin state after creation', async () => {
      expect(await firstValueFrom(context.service.getAuthState())).toBe('loggedin')
    })
  })

  describe('redirect after login', () => {
    let context: Context

    beforeEach(() => {
      context = setupTestBed()
    })

    it('should navigate after login', async () => {
      spyOnProperty(UserActivation.prototype, 'isActive').and.returnValue(true)
      spyOn(window, 'open').and.returnValue(null)
      await context.service.logIn('/test-route')
      expect(context.routerSpy.navigate).toHaveBeenCalledWith(['/test-route'])
    })

    it('should navigate only once after login, not again on a token refresh', async () => {
      context.oauthServiceStub.state = '/some-route'
      context.oauthServiceEvents.next(new OAuthSuccessEvent('token_received'))
      context.oauthServiceEvents.next(new OAuthSuccessEvent('token_received'))
      await Promise.resolve()
      expect(context.routerSpy.navigate).toHaveBeenCalledTimes(1)
    })
  })

  describe('isAdmin', () => {
    // unsigned JWT with the given payload, base64url-encoded as Keycloak does
    function fakeToken(payload: object) {
      const encode = (part: object) =>
        btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(part))))
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, '')
      return `${encode({ alg: 'none' })}.${encode(payload)}.`
    }

    it('should be true with Admin in resource_access of the client', () => {
      const accessToken = fakeToken({ name: 'Zoë', resource_access: { fab: { roles: ['User', 'Admin'] } } })
      expect(setupTestBed({ accessToken }).service.isAdmin).toBeTrue()
    })

    it('should be false without Admin in resource_access of the client', () => {
      const accessToken = fakeToken({ resource_access: { fab: { roles: ['User'] } } })
      expect(setupTestBed({ accessToken }).service.isAdmin).toBeFalse()
    })

    it('should be false with Admin only for another client or as realm role', () => {
      const accessToken = fakeToken({
        realm_access: { roles: ['Admin'] },
        resource_access: { other: { roles: ['Admin'] } },
      })
      expect(setupTestBed({ accessToken }).service.isAdmin).toBeFalse()
    })

    it('should follow a new access token, e.g. after a refresh', () => {
      const context = setupTestBed({ accessToken: fakeToken({ resource_access: { fab: { roles: ['User'] } } }) })
      expect(context.service.isAdmin).toBeFalse()
      const adminToken = fakeToken({ resource_access: { fab: { roles: ['User', 'Admin'] } } })
      context.oauthServiceStub.getAccessToken = () => adminToken
      expect(context.service.isAdmin).toBeTrue()
    })

    it('should be false without or with a malformed access token', () => {
      expect(setupTestBed({ accessToken: '' }).service.isAdmin).toBeFalse()
      TestBed.resetTestingModule()
      expect(setupTestBed({ accessToken: 'not-a-jwt' }).service.isAdmin).toBeFalse()
    })
  })

  describe('login without a user action', () => {
    let context: Context

    beforeEach(() => {
      context = setupTestBed()
    })

    it('should redirect the page to the login form instead of opening a popup', async () => {
      spyOnProperty(UserActivation.prototype, 'isActive').and.returnValue(false)
      const openSpy = spyOn(window, 'open')
      const settled = jasmine.createSpy('settled')
      context.service.logIn('/my-submissions').then(settled, settled)
      await new Promise((resolve) => setTimeout(resolve))
      expect(openSpy).not.toHaveBeenCalled()
      expect(context.oauthServiceStub.initCodeFlow).toHaveBeenCalledWith('/my-submissions')
      // the page leaves for the login form: callers must not go on
      expect(settled).not.toHaveBeenCalled()
    })
  })

  describe('restoring the login after a page load', () => {
    it('should refresh an expired access token with the refresh token', async () => {
      const context = setupTestBed({ refreshToken: 'r', refreshSucceeds: true })
      await context.service.ready
      expect(context.oauthServiceStub.refreshToken).toHaveBeenCalledTimes(1)
      expect(context.service.isLoggedIn()).toBe(true)
      expect(await firstValueFrom(context.service.getAuthState())).toBe('loggedin')
    })

    it('should be logged out when the refresh fails', async () => {
      const context = setupTestBed({ refreshToken: 'r', refreshSucceeds: false })
      await context.service.ready
      expect(context.oauthServiceStub.refreshToken).toHaveBeenCalledTimes(1)
      expect(await firstValueFrom(context.service.getAuthState())).toBe('loggedout')
    })

    it('should be logged out without a refresh token', async () => {
      const context = setupTestBed()
      await context.service.ready
      expect(context.oauthServiceStub.refreshToken).not.toHaveBeenCalled()
      expect(await firstValueFrom(context.service.getAuthState())).toBe('loggedout')
    })

    it('should not refresh a valid access token', async () => {
      const context = setupTestBed({ initialAccessToken: true, refreshToken: 'r' })
      await context.service.ready
      expect(context.oauthServiceStub.refreshToken).not.toHaveBeenCalled()
      expect(await firstValueFrom(context.service.getAuthState())).toBe('loggedin')
    })

    it('should resolve, logged out, when the discovery document cannot be loaded', async () => {
      spyOn(console, 'warn')
      const context = setupTestBed({ loadFails: true, refreshToken: 'r' })
      await context.service.ready
      expect(context.oauthServiceStub.refreshToken).not.toHaveBeenCalled()
      expect(await firstValueFrom(context.service.getAuthState())).toBe('loggedout')
    })
  })
})
