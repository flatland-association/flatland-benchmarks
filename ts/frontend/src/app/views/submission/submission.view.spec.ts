import { Component, Input } from '@angular/core'
import { ComponentFixture, TestBed } from '@angular/core/testing'
import { ActivatedRoute } from '@angular/router'
import {
  BenchmarkDefinitionRow,
  SubmissionRow,
  SubmissionScore,
  SuiteDefinitionRow,
  TestDefinitionRow,
} from '@common/interfaces'
import { of } from 'rxjs'
import { SubmissionResultsComponent } from '../../components/submission-results/submission-results.component'
import { ApiService } from '../../features/api/api.service'
import { AuthService } from '../../features/auth/auth.service'
import { CustomizationService } from '../../features/customization/customization.service'
import { ResourceService } from '../../features/resource/resource.service'
import { SubmissionView } from './submission.view'

/** Stands in for the results table, which has its own loading and is not under test here. */
@Component({ selector: 'app-submission-results', template: '' })
class SubmissionResultsStubComponent {
  @Input() suite?: SuiteDefinitionRow
  @Input() benchmark?: BenchmarkDefinitionRow
  @Input() submission?: SubmissionRow
}

const OWNER = 'owner-sub'
const suite = { id: 's', name: 'Campaign', setup: 'CAMPAIGN' } as SuiteDefinitionRow
const benchmark = { id: 'b', name: 'Objective', suite_id: 's', deadline: null } as unknown as BenchmarkDefinitionRow
const kpi = { id: 't1', name: 'KPI 1' } as TestDefinitionRow
const submission: SubmissionRow = {
  id: 'x',
  benchmark_id: 'b',
  test_ids: ['t1'],
  name: 'mine',
  submission_data_url: 'https://example.com/model.zip',
  submitted_by: OWNER,
  published: true,
}

const scoredScore = {
  submission_id: 'x',
  scorings: [{ field_id: 'f', field_key: 'primary', score: 1 }],
  test_scorings: [],
} as SubmissionScore

async function render(userUuid: string, published = true, scored = false) {
  const loaded: string[] = []
  const resourceService = {
    load: (endpoint: string) => {
      loaded.push(endpoint)
      const data: Record<string, unknown[]> = {
        '/definitions/suites/:suite_ids': [suite],
        '/definitions/benchmarks/:benchmark_ids': [benchmark],
        '/submissions/:submission_ids': [{ ...submission, published }],
        '/submissions/:submission_ids/statuses': [],
        '/results/submissions/:submission_ids': scored ? [scoredScore] : [],
        '/definitions/tests/:test_ids': [kpi],
      }
      return Promise.resolve(data[endpoint])
    },
  }
  const apiService = {
    patch: jasmine
      .createSpy('patch')
      .and.callFake((_endpoint: string, { body }: { body: Partial<SubmissionRow> }) =>
        Promise.resolve({ body: [{ ...submission, ...body }] }),
      ),
  }
  TestBed.configureTestingModule({
    imports: [SubmissionView],
    providers: [
      { provide: ResourceService, useValue: resourceService },
      { provide: ApiService, useValue: apiService },
      { provide: AuthService, useValue: { userUuid, isAdmin: false } },
      { provide: CustomizationService, useValue: { getCustomization: () => Promise.resolve(undefined) } },
      { provide: ActivatedRoute, useValue: { params: of({ suite_id: 's', benchmark_id: 'b', submission_id: 'x' }) } },
    ],
  })
  TestBed.overrideComponent(SubmissionView, {
    remove: { imports: [SubmissionResultsComponent] },
    add: { imports: [SubmissionResultsStubComponent] },
  })
  const fixture = TestBed.createComponent(SubmissionView)
  await settle(fixture)
  return { fixture, loaded, apiService }
}

async function settle(fixture: ComponentFixture<SubmissionView>) {
  fixture.detectChanges()
  await fixture.whenStable()
  await new Promise((resolve) => setTimeout(resolve))
  fixture.detectChanges()
}

function query(fixture: ComponentFixture<SubmissionView>, selector: string): HTMLElement | null {
  return fixture.nativeElement.querySelector(selector)
}

describe('SubmissionView', () => {
  it('should show the submitted data and the unpublish button on an own published submission', async () => {
    const { fixture, loaded } = await render(OWNER)
    expect(query(fixture, '[data-submitted-data]')).not.toBeNull()
    expect(query(fixture, '[data-submitted-tests]')?.textContent?.trim()).toBe('KPI 1')
    expect(query(fixture, '[data-btn-unpublish]')).not.toBeNull()
    expect(loaded).toContain('/definitions/tests/:test_ids')
  })

  it("should show neither, nor load the tests, on another user's submission", async () => {
    const { fixture, loaded } = await render('someone-else')
    expect(query(fixture, '[data-submitted-data]')).toBeNull()
    expect(query(fixture, '[data-btn-unpublish]')).toBeNull()
    expect(loaded).not.toContain('/definitions/tests/:test_ids')
  })

  it('should not offer unpublishing an unpublished submission', async () => {
    const { fixture } = await render(OWNER, false)
    expect(query(fixture, '[data-submitted-data]')).not.toBeNull()
    expect(query(fixture, '[data-btn-unpublish]')).toBeNull()
  })

  it('should not offer publishing an unscored submission', async () => {
    const { fixture } = await render(OWNER, false)
    expect(query(fixture, '[data-btn-publish]')).toBeNull()
  })

  it('should publish a scored submission on click', async () => {
    const { fixture, apiService } = await render(OWNER, false, true)
    query(fixture, '[data-btn-publish]')!.click()
    await settle(fixture)
    expect(apiService.patch).toHaveBeenCalledOnceWith('/submissions/:submission_ids', {
      params: { submission_ids: 'x' },
      body: { published: true },
    })
    expect(query(fixture, '[data-btn-publish]')).toBeNull()
    expect(query(fixture, '[data-btn-unpublish]')).not.toBeNull()
  })

  it('should unpublish the submission on click', async () => {
    const { fixture, apiService } = await render(OWNER)
    query(fixture, '[data-btn-unpublish]')!.click()
    await settle(fixture)
    expect(apiService.patch).toHaveBeenCalledOnceWith('/submissions/:submission_ids', {
      params: { submission_ids: 'x' },
      body: { published: false },
    })
    expect(fixture.componentInstance.submission?.published).toBeFalse()
    expect(query(fixture, '[data-btn-unpublish]')).toBeNull()
    expect(query(fixture, '[data-submitted-published]')?.textContent?.trim()).toBe('no')
  })
})
