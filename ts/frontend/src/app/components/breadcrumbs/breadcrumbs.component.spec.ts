import { TestBed } from '@angular/core/testing'
import { provideRouter, Router } from '@angular/router'

import { routes } from '../../app.routes'
import { ResourceService } from '../../features/resource/resource.service'
import { BreadcrumbsComponent } from './breadcrumbs.component'

const names: Record<string, string> = {
  s: 'Campaign',
  b: 'Objective',
  t1: 'KPI 1',
  c: 'Scenario',
  one: 'Single-KPI submission',
  comp: 'Competition',
  round: 'Round',
  l1: 'Level 1',
  l2: 'Level 2',
  allLevels: 'Round submission',
  oneLevel: 'Round submission of a one-test round',
  bs: 'Suite',
  bb: 'Benchmark',
  d1: 'Test 1',
  sel: 'Submission of one selected test',
  two: 'Campaign submission of two KPIs',
  unknownKpi: 'Submission for an unknown KPI',
  slow: 'Slow submission',
}
const testIds: Record<string, string[]> = {
  one: ['t1'],
  allLevels: ['l1', 'l2', 'l3', 'l4', 'l5', 'l6'],
  oneLevel: ['l1'],
  sel: ['d1'],
  two: ['t1', 't2'],
  unknownKpi: ['t9abcdefgh'],
}
const setups: Record<string, string> = { s: 'CAMPAIGN', comp: 'COMPETITION', bs: 'DEFAULT' }

describe('BreadcrumbsComponent', () => {
  // resources by id; `broken` fails to load, `slow` waits until the spec calls `releaseSlow`
  function setUp() {
    const slowLoads: (() => void)[] = []
    const releaseSlow = () => slowLoads.splice(0).forEach((release) => release())
    const resourceServiceStub = {
      load: (_endpoint: string, options: { params: Record<string, string> }) => {
        const id = Object.values(options.params)[0]
        const resource = [{ id, name: names[id], test_ids: testIds[id], setup: setups[id] }]
        if (id === 'broken') {
          return Promise.reject(new Error('load failed'))
        } else if (id === 'slow') {
          return new Promise((resolve) => slowLoads.push(() => resolve(resource)))
        }
        return Promise.resolve(resource)
      },
    }
    TestBed.configureTestingModule({
      imports: [BreadcrumbsComponent],
      providers: [provideRouter(routes), { provide: ResourceService, useValue: resourceServiceStub }],
    })
    const fixture = TestBed.createComponent(BreadcrumbsComponent)
    fixture.detectChanges()
    const crumbs = () => fixture.componentInstance.breadcrumbs.map((crumb) => [crumb.label, crumb.link.join('/')])
    return { router: TestBed.inject(Router), crumbs, releaseSlow }
  }

  async function crumbsAt(url: string) {
    const { router, crumbs } = setUp()
    await router.navigateByUrl(url)
    await new Promise((resolve) => setTimeout(resolve))
    return crumbs()
  }

  it('should show the KPI crumb, linking to its page, on the page of a campaign submission', async () => {
    expect(await crumbsAt('/suites/s/b/submissions/one')).toEqual([
      ['Campaign', '//suites/s'],
      ['Objective', '//suites/s/b'],
      ['KPI 1', '//suites/s/b/tests/t1'],
      ['Single-KPI submission', '//suites/s/b/submissions/one'],
    ])
  })

  it('should show no test crumb on the page of a competition submission, made for the round', async () => {
    expect(await crumbsAt('/suites/comp/round/submissions/allLevels')).toEqual([
      ['Competition', '//suites/comp'],
      ['Round', '//suites/comp/round'],
      ['Round submission', '//suites/comp/round/submissions/allLevels'],
    ])
  })

  it('should show no test crumb for a competition submission, also when its round has only one test', async () => {
    expect(await crumbsAt('/suites/comp/round/submissions/oneLevel')).toEqual([
      ['Competition', '//suites/comp'],
      ['Round', '//suites/comp/round'],
      ['Round submission of a one-test round', '//suites/comp/round/submissions/oneLevel'],
    ])
  })

  it('should show the test crumb under a competition submission of a one-test round', async () => {
    expect(await crumbsAt('/suites/comp/round/submissions/oneLevel/l1/c')).toEqual([
      ['Competition', '//suites/comp'],
      ['Round', '//suites/comp/round'],
      ['Round submission of a one-test round', '//suites/comp/round/submissions/oneLevel'],
      ['Level 1', '//suites/comp/round/submissions/oneLevel/l1'],
      ['Scenario', '//suites/comp/round/submissions/oneLevel/l1/c'],
    ])
  })

  it('should show the KPI crumb before, not under, the campaign submission on the scenario results page', async () => {
    expect(await crumbsAt('/suites/s/b/submissions/one/t1/c')).toEqual([
      ['Campaign', '//suites/s'],
      ['Objective', '//suites/s/b'],
      ['KPI 1', '//suites/s/b/tests/t1'],
      ['Single-KPI submission', '//suites/s/b/submissions/one'],
      ['Scenario', '//suites/s/b/submissions/one/t1/c'],
    ])
  })

  it('should keep the test crumb under a competition submission linking within the submission', async () => {
    expect(await crumbsAt('/suites/comp/round/submissions/allLevels/l2/c')).toEqual([
      ['Competition', '//suites/comp'],
      ['Round', '//suites/comp/round'],
      ['Round submission', '//suites/comp/round/submissions/allLevels'],
      ['Level 2', '//suites/comp/round/submissions/allLevels/l2'],
      ['Scenario', '//suites/comp/round/submissions/allLevels/l2/c'],
    ])
  })

  it('should show no test crumb on the page of a default submission of one selected test', async () => {
    expect(await crumbsAt('/suites/bs/bb/submissions/sel')).toEqual([
      ['Suite', '//suites/bs'],
      ['Benchmark', '//suites/bs/bb'],
      ['Submission of one selected test', '//suites/bs/bb/submissions/sel'],
    ])
  })

  it('should keep the test crumb under a default submission of one selected test', async () => {
    expect(await crumbsAt('/suites/bs/bb/submissions/sel/d1/c')).toEqual([
      ['Suite', '//suites/bs'],
      ['Benchmark', '//suites/bs/bb'],
      ['Submission of one selected test', '//suites/bs/bb/submissions/sel'],
      ['Test 1', '//suites/bs/bb/submissions/sel/d1'],
      ['Scenario', '//suites/bs/bb/submissions/sel/d1/c'],
    ])
  })

  it('should keep the crumbs of the KPI page', async () => {
    expect(await crumbsAt('/suites/s/b/tests/t1')).toEqual([
      ['Campaign', '//suites/s'],
      ['Objective', '//suites/s/b'],
      ['KPI 1', '//suites/s/b/tests/t1'],
    ])
  })

  it('should show no KPI crumb before a campaign submission with two tests, but the test crumb under it', async () => {
    expect(await crumbsAt('/suites/s/b/submissions/two')).toEqual([
      ['Campaign', '//suites/s'],
      ['Objective', '//suites/s/b'],
      ['Campaign submission of two KPIs', '//suites/s/b/submissions/two'],
    ])
    TestBed.resetTestingModule()
    expect(await crumbsAt('/suites/s/b/submissions/two/t1/c')).toEqual([
      ['Campaign', '//suites/s'],
      ['Objective', '//suites/s/b'],
      ['Campaign submission of two KPIs', '//suites/s/b/submissions/two'],
      ['KPI 1', '//suites/s/b/submissions/two/t1'],
      ['Scenario', '//suites/s/b/submissions/two/t1/c'],
    ])
  })

  it('should label the KPI crumb with the start of its id when the KPI is not found', async () => {
    expect(await crumbsAt('/suites/s/b/submissions/unknownKpi')).toEqual([
      ['Campaign', '//suites/s'],
      ['Objective', '//suites/s/b'],
      ['t9abcdef', '//suites/s/b/tests/t9abcdefgh'],
      ['Submission for an unknown KPI', '//suites/s/b/submissions/unknownKpi'],
    ])
  })

  it('should label a crumb with the start of its id, and show no KPI crumb, when its resource fails to load', async () => {
    expect(await crumbsAt('/suites/s/b/submissions/broken')).toEqual([
      ['Campaign', '//suites/s'],
      ['Objective', '//suites/s/b'],
      ['broken', '//suites/s/b/submissions/broken'],
    ])
  })

  it('should keep the crumbs of the current page when the names of an earlier page resolve later', async () => {
    const { router, crumbs, releaseSlow } = setUp()
    await router.navigateByUrl('/suites/s/b/submissions/slow')
    await router.navigateByUrl('/suites/s/b/tests/t1')
    await new Promise((resolve) => setTimeout(resolve))
    // the earlier page's names arrive only now, after the current page's crumbs
    releaseSlow()
    await new Promise((resolve) => setTimeout(resolve))
    expect(crumbs()).toEqual([
      ['Campaign', '//suites/s'],
      ['Objective', '//suites/s/b'],
      ['KPI 1', '//suites/s/b/tests/t1'],
    ])
  })
})
