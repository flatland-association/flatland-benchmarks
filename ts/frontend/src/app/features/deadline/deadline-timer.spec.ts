import { fakeAsync, tick } from '@angular/core/testing'
import { DeadlineTimer } from './deadline-timer'

const HOUR = 3600e3
const DAY = 24 * HOUR

describe('DeadlineTimer', () => {
  it('should call back once, when the deadline passes', fakeAsync(() => {
    const onPass = jasmine.createSpy('onPass')
    const timer = new DeadlineTimer(onPass)
    timer.watch(new Date(Date.now() + HOUR).toISOString())
    tick(HOUR - 1000)
    expect(onPass).not.toHaveBeenCalled()
    tick(1001)
    expect(onPass).toHaveBeenCalledTimes(1)
    tick(HOUR)
    expect(onPass).toHaveBeenCalledTimes(1)
  }))

  it('should wait for a deadline beyond the longest setTimeout delay', fakeAsync(() => {
    const onPass = jasmine.createSpy('onPass')
    const timer = new DeadlineTimer(onPass)
    timer.watch(new Date(Date.now() + 30 * DAY).toISOString())
    tick(25 * DAY)
    expect(onPass).not.toHaveBeenCalled()
    tick(5 * DAY + 1)
    expect(onPass).toHaveBeenCalledTimes(1)
  }))

  it('should not call back without a deadline, after one, or once stopped', fakeAsync(() => {
    const onPass = jasmine.createSpy('onPass')
    const timer = new DeadlineTimer(onPass)
    timer.watch(null)
    timer.watch(new Date(Date.now() - HOUR).toISOString())
    timer.watch(new Date(Date.now() + HOUR).toISOString())
    timer.stop()
    tick(2 * HOUR)
    expect(onPass).not.toHaveBeenCalled()
  }))
})
