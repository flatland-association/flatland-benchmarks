import { isDeadlinePassed } from '@common/utility-functions'

// setTimeout fires at once for delays above 2^31-1 ms (~24.8 days), see
// https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout#maximum_delay_value
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/**
 * Calls `onPass` once a deadline has passed (by the browser's clock), so a page left open can re-render a button
 * that the deadline closes. Long waits are split into steps of at most `MAX_TIMEOUT_MS`. Used by "Submit solution"
 * and "Publish/Unpublish submission".
 */
export class DeadlineTimer {
  private timer?: ReturnType<typeof setTimeout>

  constructor(private readonly onPass: () => void) {}

  /** Watches `deadline`, replacing the one watched before. Does nothing without a deadline or once it has passed. */
  watch(deadline: string | null | undefined) {
    this.stop()
    if (!deadline || isDeadlinePassed(deadline)) return
    const delay = new Date(deadline).getTime() - Date.now() + 1
    this.timer = setTimeout(
      () => {
        if (isDeadlinePassed(deadline)) {
          this.onPass()
        } else {
          this.watch(deadline)
        }
      },
      Math.min(Math.max(delay, 0), MAX_TIMEOUT_MS),
    )
  }

  stop() {
    clearTimeout(this.timer)
    this.timer = undefined
  }
}
