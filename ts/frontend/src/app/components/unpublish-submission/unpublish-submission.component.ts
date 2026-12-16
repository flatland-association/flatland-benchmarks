import { DatePipe } from '@angular/common'
import { ChangeDetectorRef, Component, EventEmitter, inject, Input, OnChanges, OnDestroy, Output } from '@angular/core'
import { BenchmarkDefinitionRow } from '@common/interfaces'
import { isDeadlinePassed } from '@common/utility-functions'
import { AuthService } from '../../features/auth/auth.service'
import { DeadlineTimer } from '../../features/deadline/deadline-timer'

let nextId = 0

/**
 * The "Unpublish submission" button of an own published submission. After the benchmark's deadline, it shows a note
 * naming the deadline and disables the button for non-admins, as "Submit solution" does
 * (`SubmitSolutionComponent`); admins keep it enabled. Not the gate: the backend refuses late unpublishing itself.
 */
@Component({
  selector: 'app-unpublish-submission',
  imports: [DatePipe],
  templateUrl: './unpublish-submission.component.html',
})
export class UnpublishSubmissionComponent implements OnChanges, OnDestroy {
  private authService = inject(AuthService)
  private changeDetectorRef = inject(ChangeDetectorRef)
  /** Re-renders when the deadline passes, so a page left open doesn't keep offering the button. */
  private deadlineTimer = new DeadlineTimer(() => this.changeDetectorRef.markForCheck())

  @Input() benchmark?: BenchmarkDefinitionRow
  /** Emitted when the (enabled) button is clicked. */
  @Output() unpublish = new EventEmitter<void>()

  readonly noteId = `unpublish-deadline-note-${nextId++}`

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
