import { DatePipe } from '@angular/common'
import { ChangeDetectorRef, Component, EventEmitter, inject, Input, OnChanges, OnDestroy, Output } from '@angular/core'
import { BenchmarkDefinitionRow } from '@common/interfaces'
import { isDeadlinePassed } from '@common/utility-functions'
import { AuthService } from '../../features/auth/auth.service'
import { DeadlineTimer } from '../../features/deadline/deadline-timer'

let nextId = 0

/**
 * The "Publish submission" or "Unpublish submission" button of an own submission, by its current `published` state.
 * After the benchmark's deadline, it shows a note naming the deadline and disables the button for non-admins, as
 * "Submit solution" does (`SubmitSolutionComponent`); admins keep it enabled. Not the gate: the backend refuses late
 * publishing and unpublishing itself.
 */
@Component({
  selector: 'app-publish-submission',
  imports: [DatePipe],
  templateUrl: './publish-submission.component.html',
})
export class PublishSubmissionComponent implements OnChanges, OnDestroy {
  private authService = inject(AuthService)
  private changeDetectorRef = inject(ChangeDetectorRef)
  /** Re-renders when the deadline passes, so a page left open doesn't keep offering the button. */
  private deadlineTimer = new DeadlineTimer(() => this.changeDetectorRef.markForCheck())

  @Input() benchmark?: BenchmarkDefinitionRow
  /** Whether the submission is published now: the button offers the opposite. */
  @Input() published = false
  /** Emitted with the new `published` value when the (enabled) button is clicked. */
  @Output() publishedChange = new EventEmitter<boolean>()

  readonly noteId = `publish-deadline-note-${nextId++}`

  /** The button's verb: what a click does. */
  get action() {
    return this.published ? 'unpublish' : 'publish'
  }

  /** Whether the benchmark's deadline has passed, judged by the browser's clock. */
  get deadlinePassed() {
    return isDeadlinePassed(this.benchmark?.deadline)
  }

  get isAdmin() {
    return this.authService.isAdmin
  }

  ngOnChanges() {
    this.deadlineTimer.watch(this.benchmark?.deadline)
  }

  ngOnDestroy() {
    this.deadlineTimer.stop()
  }
}
