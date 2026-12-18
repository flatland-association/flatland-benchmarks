import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing'
import { BenchmarkDefinitionRow } from '@common/interfaces'
import { AuthService } from '../../features/auth/auth.service'
import { PublishSubmissionComponent } from './publish-submission.component'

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

function render(deadline: string | null, isAdmin: boolean, published = true) {
  TestBed.configureTestingModule({
    imports: [PublishSubmissionComponent],
    providers: [{ provide: AuthService, useValue: { isAdmin } }],
  })
  const fixture = TestBed.createComponent(PublishSubmissionComponent)
  fixture.componentRef.setInput('benchmark', benchmarkWithDeadline(deadline))
  fixture.componentRef.setInput('published', published)
  fixture.detectChanges()
  return fixture
}

function button(fixture: ComponentFixture<PublishSubmissionComponent>): HTMLButtonElement {
  return fixture.nativeElement.querySelector('button')
}

function note(fixture: ComponentFixture<PublishSubmissionComponent>): HTMLElement | null {
  return fixture.nativeElement.querySelector('[data-publish-deadline-passed]')
}

describe('PublishSubmissionComponent', () => {
  const past = new Date(Date.now() - HOUR).toISOString()
  const future = new Date(Date.now() + HOUR).toISOString()

  for (const published of [true, false]) {
    const verb = published ? 'unpublish' : 'publish'
    const label = published ? 'Unpublish submission' : 'Publish submission'

    describe(`on a ${published ? 'published' : 'unpublished'} submission`, () => {
      it(`should label the button "${label}" with its data attribute`, () => {
        const fixture = render(null, false, published)
        expect(button(fixture).textContent?.trim()).toBe(label)
        expect(button(fixture).hasAttribute(`data-btn-${verb}`)).toBeTrue()
        expect(button(fixture).hasAttribute(`data-btn-${published ? 'publish' : 'unpublish'}`)).toBeFalse()
      })

      for (const isAdmin of [false, true]) {
        const who = isAdmin ? 'admins' : 'non-admins'

        it(`should offer the button without a note to ${who} without a deadline`, () => {
          const fixture = render(null, isAdmin, published)
          expect(button(fixture).disabled).toBeFalse()
          expect(note(fixture)).toBeNull()
        })

        it(`should offer the button without a note to ${who} before the deadline`, () => {
          const fixture = render(future, isAdmin, published)
          expect(button(fixture).disabled).toBeFalse()
          expect(note(fixture)).toBeNull()
        })
      }

      it('should disable the button for non-admins after the deadline, with a note linked to it', () => {
        const fixture = render(past, false, published)
        expect(button(fixture).disabled).toBeTrue()
        expect(note(fixture)?.textContent).toContain(`Submissions can no longer be ${verb}ed.`)
        expect(button(fixture).getAttribute('aria-describedby')).toBe(note(fixture)!.id)
      })

      it('should keep the button enabled for admins after the deadline, with a note', () => {
        const fixture = render(past, true, published)
        expect(button(fixture).disabled).toBeFalse()
        expect(note(fixture)?.textContent).toContain(`As an admin, you can still ${verb}.`)
      })

      it(`should emit published: ${!published} on click`, () => {
        const fixture = render(null, false, published)
        const emitted = jasmine.createSpy('publishedChange')
        fixture.componentInstance.publishedChange.subscribe(emitted)
        button(fixture).click()
        expect(emitted).toHaveBeenCalledOnceWith(!published)
      })
    })
  }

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
