import { TestBed } from '@angular/core/testing'
import { Router } from '@angular/router'

import { ApiService } from '../../features/api/api.service'
import { AuthService } from '../../features/auth/auth.service'
import { CustomizationService } from '../../features/customization/customization.service'
import { ResourceService } from '../../features/resource/resource.service'
import { NewSubmissionModalComponent } from './new-submission-modal.component'

describe('NewSubmissionModalComponent', () => {
  let authServiceStub: jasmine.SpyObj<AuthService>

  function create() {
    TestBed.configureTestingModule({
      imports: [NewSubmissionModalComponent],
      providers: [
        { provide: AuthService, useValue: authServiceStub },
        { provide: ApiService, useValue: {} },
        { provide: ResourceService, useValue: {} },
        { provide: CustomizationService, useValue: { getCustomization: () => Promise.resolve(undefined) } },
        { provide: Router, useValue: { routerState: { snapshot: { url: '/suites/s/benchmarks/b' } } } },
      ],
    })
    const fixture = TestBed.createComponent(NewSubmissionModalComponent)
    fixture.detectChanges()
    return fixture.componentInstance
  }

  beforeEach(() => {
    authServiceStub = jasmine.createSpyObj<AuthService>('AuthService', ['isLoggedIn', 'logIn'])
  })

  it('should show the form at once when logged in', async () => {
    authServiceStub.isLoggedIn.and.returnValue(true)
    const component = create()
    await new Promise((resolve) => setTimeout(resolve))
    expect(authServiceStub.logIn).not.toHaveBeenCalled()
    expect(component.showForm).toBe(true)
  })

  it('should keep the form hidden while the page leaves for the login, and come back to this page', async () => {
    authServiceStub.isLoggedIn.and.returnValue(false)
    // a redirect to the login form: logIn never settles
    authServiceStub.logIn.and.returnValue(new Promise<never>(() => undefined))
    const component = create()
    await new Promise((resolve) => setTimeout(resolve))
    expect(authServiceStub.logIn).toHaveBeenCalledWith('/suites/s/benchmarks/b')
    expect(component.showForm).toBe(false)
  })

  it('should show the form after the login in the popup', async () => {
    authServiceStub.isLoggedIn.and.returnValue(false)
    authServiceStub.logIn.and.resolveTo()
    const component = create()
    await new Promise((resolve) => setTimeout(resolve))
    expect(component.showForm).toBe(true)
  })
})
