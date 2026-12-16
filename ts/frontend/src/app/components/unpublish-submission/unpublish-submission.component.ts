import { DatePipe } from '@angular/common'
import { ChangeDetectorRef, Component, EventEmitter, inject, Input, OnChanges, OnDestroy, Output } from '@angular/core'
import { BenchmarkDefinitionRow } from '@common/interfaces'
import { isDeadlinePassed } from '@common/utility-functions'
import { AuthService } from '../../features/auth/auth.service'

// setTimeout fires at once for delays above 2^31-1 ms (~24.8 days), see
// https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout#maximum_delay_value
const MAX_TIMEOUT_MS = 2 ** 31 - 1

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
  private deadlineTimer?: ReturnType<typeof setTimeout>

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
    this.scheduleDeadlineCheck()
  }

  ngOnDestroy() {
    clearTimeout(this.deadlineTimer)
  }

  /** Re-renders when the deadline passes, so a page left open doesn't keep offering the button. */
  private scheduleDeadlineCheck() {
    clearTimeout(this.deadlineTimer)
    const deadline = this.benchmark?.deadline
    if (!deadline || this.deadlinePassed) return
    const delay = new Date(deadline).getTime() - Date.now() + 1
    this.deadlineTimer = setTimeout(
      () => {
        this.changeDetectorRef.markForCheck()
        this.scheduleDeadlineCheck()
      },
      Math.min(Math.max(delay, 0), MAX_TIMEOUT_MS),
    )
  }
}
