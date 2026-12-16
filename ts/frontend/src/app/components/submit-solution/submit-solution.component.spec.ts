import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing'
import { BenchmarkDefinitionRow } from '@common/interfaces'
import { AuthService } from '../../features/auth/auth.service'
import { SubmitSolutionComponent } from './submit-solution.component'

const HOUR = 3600e3

function benchmarkWithDeadline(deadline: string | null): BenchmarkDefinitionRow {
  return {
    id: 'b',
    name: 'Round',
    description: '',
    contents: null,
    field_ids: [],
    campaign_field_ids: [],
    test_ids: [],
    suite_id: 's',
    deadline,
  }
}

function render(deadline: string | null, isAdmin: boolean) {
  TestBed.configureTestingModule({
    imports: [SubmitSolutionComponent],
    providers: [{ provide: AuthService, useValue: { isAdmin } }],
  })
  const fixture = TestBed.createComponent(SubmitSolutionComponent)
  fixture.componentRef.setInput('benchmark', benchmarkWithDeadline(deadline))
  fixture.detectChanges()
  return fixture
}

function button(fixture: ComponentFixture<SubmitSolutionComponent>): HTMLButtonElement {
  return fixture.nativeElement.querySelector('[data-btn-new-submission]')
}

function note(fixture: ComponentFixture<SubmitSolutionComponent>): HTMLElement | null {
  return fixture.nativeElement.querySelector('[data-deadline-passed]')
}

describe('SubmitSolutionComponent', () => {
  const past = new Date(Date.now() - HOUR).toISOString()
  const future = new Date(Date.now() + HOUR).toISOString()

  for (const isAdmin of [false, true]) {
    const who = isAdmin ? 'admins' : 'non-admins'

    it(`should offer the button without a note to ${who} without a deadline`, () => {
      const fixture = render(null, isAdmin)
      expect(button(fixture).disabled).toBeFalse()
      expect(note(fixture)).toBeNull()
    })

    it(`should offer the button without a note to ${who} before the deadline`, () => {
      const fixture = render(future, isAdmin)
      expect(button(fixture).disabled).toBeFalse()
      expect(note(fixture)).toBeNull()
    })
  }

  it('should disable the button for non-admins after the deadline, with a note linked to it', () => {
    const fixture = render(past, false)
    expect(button(fixture).disabled).toBeTrue()
    expect(note(fixture)?.textContent).toContain('New submissions are no longer accepted.')
    expect(button(fixture).getAttribute('aria-describedby')).toBe(note(fixture)!.id)
  })

  it('should keep the button enabled for admins after the deadline, with a note', () => {
    const fixture = render(past, true)
    expect(button(fixture).disabled).toBeFalse()
    expect(note(fixture)?.textContent).toContain('As an admin, you can still submit.')
  })

  it('should emit newSubmission on click', () => {
    const fixture = render(null, false)
    const emitted = jasmine.createSpy('newSubmission')
    fixture.componentInstance.newSubmission.subscribe(emitted)
    button(fixture).click()
    expect(emitted).toHaveBeenCalledTimes(1)
  })

  it('should disable the button when the deadline passes while the page is open', fakeAsync(() => {
    // fakeAsync fakes Date.now() and the timers; tick() moves both forward
    const fixture = render(new Date(Date.now() + HOUR).toISOString(), false)
    // no manual detectChanges() from here on: the component's own timer has to re-render it
    fixture.autoDetectChanges()
    tick(HOUR - 1000)
    expect(button(fixture).disabled).toBeFalse()
    tick(1001)
    expect(button(fixture).disabled).toBeTrue()
    expect(note(fixture)).not.toBeNull()
    fixture.destroy()
  }))
})
