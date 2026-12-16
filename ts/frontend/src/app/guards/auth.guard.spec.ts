import { TestBed } from '@angular/core/testing'

import { AuthService } from '../features/auth/auth.service'
import { AuthGuard } from './auth.guard'

describe('AuthGuard', () => {
  let authServiceStub: { ready: Promise<void>; isLoggedIn: () => unknown; logIn: (url: string) => Promise<void> }
  let guard: AuthGuard

  beforeEach(() => {
    authServiceStub = {
      ready: Promise.resolve(),
      isLoggedIn: () => true,
      logIn: async (_url: string) => {
        /* */
      },
    }
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: authServiceStub }],
    })
    guard = TestBed.inject(AuthGuard)
  })

  it('should be created', () => {
    expect(guard).toBeTruthy()
  })

  it('should return true if logged in', async () => {
    //@ts-expect-error ActivatedRouteSnapshot
    expect(await guard.canActivate({}, { url: '/test' })).toBe(true)
  })

  it('should start login flow if not logged in', async () => {
    spyOn(authServiceStub, 'isLoggedIn').and.returnValue(false)
    const logInSpy = spyOn(authServiceStub, 'logIn').and.resolveTo()
    //@ts-expect-error ActivatedRouteSnapshot
    await guard.canActivate({}, { url: '/test' })
    expect(logInSpy).toHaveBeenCalledTimes(1)
    expect(logInSpy).toHaveBeenCalledWith('/test')
  })

  it('should decide only once the login is restored after a page load', async () => {
    let restore!: () => void
    authServiceStub.ready = new Promise((resolve) => (restore = resolve))
    const isLoggedInSpy = spyOn(authServiceStub, 'isLoggedIn').and.returnValue(true)
    //@ts-expect-error ActivatedRouteSnapshot
    const result = guard.canActivate({}, { url: '/test' })
    await Promise.resolve()
    expect(isLoggedInSpy).not.toHaveBeenCalled()
    restore()
    expect(await result).toBe(true)
  })

  it('should not throw when the login does not complete', async () => {
    spyOn(authServiceStub, 'isLoggedIn').and.returnValue(false)
    spyOn(authServiceStub, 'logIn').and.rejectWith(new Error('popup_blocked'))
    spyOn(console, 'warn')
    //@ts-expect-error ActivatedRouteSnapshot
    expect(await guard.canActivate({}, { url: '/test' })).toBe(false)
    await Promise.resolve()
    expect(console.warn).toHaveBeenCalled()
  })
})
