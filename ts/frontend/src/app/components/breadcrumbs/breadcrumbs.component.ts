import { Component, inject, OnDestroy, OnInit } from '@angular/core'
import { NavigationEnd, Params, Router, RouterModule } from '@angular/router'
import { filter, Subscription } from 'rxjs'
import { ResourceService } from '../../features/resource/resource.service'

interface Breadcrumb {
  label: string
  link: string[]
}

export interface BreadcrumbData {
  breadcrumbs: (symbol | string)[]
}

// implementation needs do be done in class BreadcrumbsComponent
export const Breadcrumb = {
  EXACT: Symbol(),
  HIDDEN: Symbol(),
  suite: Symbol(),
  benchmark: Symbol(),
  test: Symbol(),
  scenario: Symbol(),
  submission: Symbol(),
  // the KPI of a CAMPAIGN submission (on the `submissions` segment, before the submission)
  campaignTest: Symbol(),
  // the test under a submission (linking within the submission), hidden where `campaignTest` shows it before
  testUnderSubmission: Symbol(),
}

// resolvers are async functions that get the segment and the route's params, and either return
// - a string to be displayed, linking to the url up to this segment
// - a breadcrumb, for a link that is not a prefix of the current url
// - `null` to hide the breadcrumb entirely
type BreadcrumbNameResolvers = Record<symbol, (segment: string, params: Params) => Promise<string | Breadcrumb | null>>

@Component({
  selector: 'app-breadcrumbs',
  imports: [RouterModule],
  templateUrl: './breadcrumbs.component.html',
  styleUrl: './breadcrumbs.component.scss',
})
export class BreadcrumbsComponent implements OnInit, OnDestroy {
  private resourceService = inject(ResourceService)
  private router = inject(Router)
  private routerSubscription?: Subscription

  breadcrumbs: Breadcrumb[] = []
  // counts the navigations, so that the names of an earlier page, resolving late, don't replace the current crumbs
  private navigations = 0

  ngOnInit(): void {
    this.routerSubscription = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        this.buildBreadcrumbs()
      })
  }

  ngOnDestroy(): void {
    this.routerSubscription?.unsubscribe()
  }

  private buildBreadcrumbs() {
    // traverse the url tree (*) to collect segments and crumbs definitions
    const segments: string[] = []
    const breadcrumbNames: BreadcrumbData['breadcrumbs'] = []
    const params: Params = {}
    const navigation = ++this.navigations
    let urlGroup = this.router.routerState.snapshot.root
    while (urlGroup) {
      segments.push(...urlGroup.url.map((url) => url.path).filter((s) => s))
      breadcrumbNames.push(...((urlGroup.data as BreadcrumbData)['breadcrumbs'] ?? []))
      Object.assign(params, urlGroup.params)
      // * traverse primary outlet only (hence the [0])
      urlGroup = urlGroup.children[0]
    }
    // resolve all names in parallel
    Promise.all(
      segments.map((segment, index) => {
        const name = breadcrumbNames[index]
        if (typeof name === 'string') {
          return name
        }
        const resolver = this.breadcrumbNameResolvers[name] ?? this.breadcrumbNameResolvers[Breadcrumb.HIDDEN]
        return resolver(segment, params)
      }),
    ).then((names) => {
      // a later navigation has started, its crumbs win
      if (navigation !== this.navigations) {
        return
      }
      //... once done, update breadcrumbs
      this.breadcrumbs = segments
        .map((segment, index) => {
          const name = names[index]
          if (name === null) {
            return undefined
          } else if (typeof name !== 'string') {
            return name
          } else {
            return {
              label: name,
              link: ['/', ...segments.slice(0, index + 1)],
            }
          }
        })
        .filter((c) => !!c)
    })
  }

  // ---
  // Implementation of name resolvers

  breadcrumbNameResolvers: BreadcrumbNameResolvers = {
    [Breadcrumb.EXACT]: async (segment: string) => segment,
    [Breadcrumb.HIDDEN]: async (_segment: string) => null,
    [Breadcrumb.suite]: (segment: string) =>
      this.nameOf(
        this.resourceService.load('/definitions/suites/:suite_ids', { params: { suite_ids: segment } }),
        segment,
      ),
    [Breadcrumb.benchmark]: (segment: string) =>
      this.nameOf(
        this.resourceService.load('/definitions/benchmarks/:benchmark_ids', { params: { benchmark_ids: segment } }),
        segment,
      ),
    [Breadcrumb.test]: (segment: string) => this.testName(segment),
    [Breadcrumb.scenario]: (segment: string) =>
      this.nameOf(
        this.resourceService.load('/definitions/scenarios/:scenario_ids', { params: { scenario_ids: segment } }),
        segment,
      ),
    [Breadcrumb.submission]: (segment: string) =>
      this.nameOf(
        this.resourceService.load('/submissions/:submission_ids', { params: { submission_ids: segment } }),
        segment,
      ),
    [Breadcrumb.campaignTest]: async (_segment: string, params: Params) => {
      const testId = await this.campaignTestId(params)
      return testId ? this.testBreadcrumb(testId, params) : null
    },
    [Breadcrumb.testUnderSubmission]: async (segment: string, params: Params) => {
      return (await this.campaignTestId(params)) ? null : this.testName(segment)
    },
  }

  // The name of a resource, falling back to its uuid[0...8] when it is not found or fails to load
  private async nameOf(resources: Promise<{ name?: string | null }[] | undefined>, id: string): Promise<string> {
    try {
      return (await resources)?.at(0)?.name ?? id.slice(0, 8)
    } catch {
      return id.slice(0, 8)
    }
  }

  private testName(testId: string): Promise<string> {
    return this.nameOf(
      this.resourceService.load('/definitions/tests/:test_ids', { params: { test_ids: testId } }),
      testId,
    )
  }

  // The KPI of a CAMPAIGN submission, which is made for exactly one KPI (see NewSubmissionModalComponent.submit).
  // Submissions of other setups are made for the benchmark, even when it or the submission has only one test.
  // Without the suite or the submission (not found, failed to load), there is no KPI crumb before the submission.
  private async campaignTestId(params: Params): Promise<string | undefined> {
    const [suite, submission] = await Promise.all([
      this.resourceService.load('/definitions/suites/:suite_ids', { params: { suite_ids: params['suite_id'] } }),
      this.resourceService.load('/submissions/:submission_ids', {
        params: { submission_ids: params['submission_id'] },
      }),
    ]).catch(() => [undefined, undefined])
    const testIds = suite?.at(0)?.setup === 'CAMPAIGN' ? (submission?.at(0)?.test_ids ?? []) : []
    return testIds.length === 1 ? testIds[0] : undefined
  }

  // the crumb of a campaign submission's KPI links to the KPI's page, not into the submission
  private async testBreadcrumb(testId: string, params: Params): Promise<Breadcrumb> {
    return {
      label: await this.testName(testId),
      link: ['/', 'suites', params['suite_id'], params['benchmark_id'], 'tests', testId],
    }
  }
}
