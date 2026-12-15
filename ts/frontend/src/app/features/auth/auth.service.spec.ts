import { TestBed } from '@angular/core/testing'

import { provideHttpClient } from '@angular/common/http'
import { Router } from '@angular/router'
import { OAuthEvent, OAuthService, OAuthSuccessEvent } from 'angular-oauth2-oidc'
import { firstValueFrom, Subject } from 'rxjs'
import { AuthService } from './auth.service'

interface Context {
  service: AuthService
  oauthServiceStub: Partial<OAuthService>
  oauthServiceEvents: Subject<OAuthEvent>
  routerSpy: jasmine.SpyObj<Router>
}

function setupTestBed(options?: { initialAccessToken?: boolean; accessToken?: string }): Context {
  // stub OAuthService
  const oauthServiceEvents = new Subject<OAuthEvent>()
  const oauthServiceStub = {
    configure: () => undefined,
    setupAutomaticSilentRefresh: () => undefined,
    loadDiscoveryDocumentAndTryLogin: async () => true,
    hasValidAccessToken: () => options?.initialAccessToken ?? false,
    getAccessToken: () => options?.accessToken ?? '',
    initImplicitFlowInPopup: async (..._args: unknown[]) => true,
    state: undefined,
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
      spyOn(window, 'open').and.returnValue(null)
      await context.service.logIn('/test-route')
      expect(context.routerSpy.navigate).toHaveBeenCalledWith(['/test-route'])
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
})
