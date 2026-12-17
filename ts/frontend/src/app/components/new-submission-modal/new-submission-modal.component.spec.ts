import { HttpErrorResponse } from '@angular/common/http'
import { ErrorHandler } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { Router } from '@angular/router'
import { BenchmarkDefinitionRow, SuiteDefinitionRow, TestDefinitionRow } from '@common/interfaces'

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

  describe('submit', () => {
    let apiServiceStub: { post: jasmine.Spy }
    let routerStub: { routerState: object; navigateByUrl: jasmine.Spy }
    let errorHandlerStub: jasmine.SpyObj<ErrorHandler>

    function createForSubmit() {
      authServiceStub.isLoggedIn.and.returnValue(true)
      apiServiceStub = { post: jasmine.createSpy('post') }
      routerStub = { routerState: { snapshot: { url: '/suites/s/benchmarks/b' } }, navigateByUrl: jasmine.createSpy() }
      errorHandlerStub = jasmine.createSpyObj<ErrorHandler>('ErrorHandler', ['handleError'])
      TestBed.configureTestingModule({
        imports: [NewSubmissionModalComponent],
        providers: [
          { provide: AuthService, useValue: authServiceStub },
          { provide: ApiService, useValue: apiServiceStub },
          { provide: ResourceService, useValue: {} },
          { provide: CustomizationService, useValue: { getCustomization: () => Promise.resolve(undefined) } },
          { provide: Router, useValue: routerStub },
          { provide: ErrorHandler, useValue: errorHandlerStub },
        ],
      })
      const component = TestBed.createComponent(NewSubmissionModalComponent).componentInstance
      component.suite = { id: 's', setup: 'COMPETITION' } as SuiteDefinitionRow
      component.benchmark = { id: 'b' } as BenchmarkDefinitionRow
      component.tests = [{ id: 't' }] as TestDefinitionRow[]
      return component
    }

    it('should show the submission', async () => {
      const component = createForSubmit()
      apiServiceStub.post.and.resolveTo({ body: { id: 'id' } })
      await component.submit()
      expect(routerStub.navigateByUrl).toHaveBeenCalledWith('suites/s/b/submissions/id')
    })

    it('should show the error and the kept submission when the evaluation could not be queued', async () => {
      const component = createForSubmit()
      const error = new HttpErrorResponse({ status: 503, error: { body: { id: 'id' }, error: { text: 'later' } } })
      apiServiceStub.post.and.rejectWith(error)
      await component.submit()
      expect(errorHandlerStub.handleError).toHaveBeenCalledWith(error)
      expect(routerStub.navigateByUrl).toHaveBeenCalledWith('suites/s/b/submissions/id')
    })

    it('should leave other errors to the global handler', async () => {
      const component = createForSubmit()
      const error = new HttpErrorResponse({ status: 500, error: { error: { text: 'broken' } } })
      apiServiceStub.post.and.rejectWith(error)
      await expectAsync(component.submit()).toBeRejectedWith(error)
      expect(routerStub.navigateByUrl).not.toHaveBeenCalled()
    })
  })
})
