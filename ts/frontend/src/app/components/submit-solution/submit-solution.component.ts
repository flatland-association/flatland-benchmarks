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
 * The "Submit solution" button of a benchmark. After the benchmark's deadline, it shows a note naming the
 * deadline and disables the button for non-admins; admins keep it enabled, as the backend still accepts
 * their submissions. Not the gate: the backend refuses late submissions itself.
 */
@Component({
  selector: 'app-submit-solution',
  imports: [DatePipe],
  templateUrl: './submit-solution.component.html',
  // keep note and button centred, as they were when placed directly in the page's centred content column
  host: { class: 'flex flex-col items-center' },
})
export class SubmitSolutionComponent implements OnChanges, OnDestroy {
  private authService = inject(AuthService)
  private changeDetectorRef = inject(ChangeDetectorRef)
  private deadlineTimer?: ReturnType<typeof setTimeout>

  @Input() benchmark?: BenchmarkDefinitionRow
  /** Emitted when the (enabled) button is clicked. */
  @Output() newSubmission = new EventEmitter<void>()

  readonly noteId = `deadline-note-${nextId++}`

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
