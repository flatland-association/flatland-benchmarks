import { DatePipe } from '@angular/common'
import { ChangeDetectorRef, Component, EventEmitter, inject, Input, OnChanges, OnDestroy, Output } from '@angular/core'
import { BenchmarkDefinitionRow } from '@common/interfaces'
import { isDeadlinePassed } from '@common/utility-functions'
import { AuthService } from '../../features/auth/auth.service'
import { DeadlineTimer } from '../../features/deadline/deadline-timer'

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
  /** Re-renders when the deadline passes, so a page left open doesn't keep offering the button. */
  private deadlineTimer = new DeadlineTimer(() => this.changeDetectorRef.markForCheck())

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
    this.deadlineTimer.watch(this.benchmark?.deadline)
  }

  ngOnDestroy() {
    this.deadlineTimer.stop()
  }
}
