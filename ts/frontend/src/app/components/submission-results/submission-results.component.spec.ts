import { TestBed } from '@angular/core/testing'
import { BenchmarkDefinitionRow, SubmissionRow, SuiteDefinitionRow } from '@common/interfaces'

import { CustomizationService } from '../../features/customization/customization.service'
import { ResourceService } from '../../features/resource/resource.service'
import { SubmissionResultsComponent } from './submission-results.component'

describe('SubmissionResultsComponent', () => {
  it('should link each test row to its test page and each scenario row to its results', async () => {
    const submissionScore = {
      scorings: [{ score: 1 }],
      test_scorings: [
        {
          test_id: 't1',
          scorings: [{ score: 1 }],
          scenario_scorings: [{ scenario_id: 'c1', scorings: [{ score: 1 }] }],
        },
      ],
    }
    const resources: Record<string, unknown> = {
      '/results/submissions/:submission_ids': submissionScore,
      '/definitions/tests/:test_ids': { id: 't1', name: 'KPI 1', field_ids: [] },
      '/definitions/scenarios/:scenario_ids': { id: 'c1', name: 'Scenario 1', field_ids: [] },
    }
    const resourceServiceStub = {
      load: (endpoint: string) => Promise.resolve([resources[endpoint]]),
      loadGrouped: (endpoint: string) => Promise.resolve(resources[endpoint] ? [resources[endpoint]] : []),
    }
    TestBed.configureTestingModule({
      imports: [SubmissionResultsComponent],
      providers: [
        { provide: ResourceService, useValue: resourceServiceStub },
        { provide: CustomizationService, useValue: { getCustomization: () => Promise.resolve(undefined) } },
      ],
    })
    const component = TestBed.createComponent(SubmissionResultsComponent).componentInstance
    component.suite = { id: 's', setup: 'CAMPAIGN' } as SuiteDefinitionRow
    component.benchmark = { id: 'b' } as BenchmarkDefinitionRow
    component.submission = { id: 'sub' } as SubmissionRow
    await component.buildBoard()
    expect(component.rows.map((row) => row.routerLink)).toEqual([
      ['/', 'suites', 's', 'b', 'tests', 't1'],
      ['/', 'suites', 's', 'b', 'submissions', 'sub', 't1', 'c1'],
    ])
  })

  it('should not link a test row whose test failed to load', async () => {
    const submissionScore = {
      scorings: [{ score: 1 }],
      test_scorings: [{ test_id: 't1', scorings: [{ score: 1 }], scenario_scorings: [] }],
    }
    const resourceServiceStub = {
      load: (endpoint: string) =>
        Promise.resolve(endpoint === '/results/submissions/:submission_ids' ? [submissionScore] : []),
      loadGrouped: () => Promise.resolve([]),
    }
    TestBed.configureTestingModule({
      imports: [SubmissionResultsComponent],
      providers: [
        { provide: ResourceService, useValue: resourceServiceStub },
        { provide: CustomizationService, useValue: { getCustomization: () => Promise.resolve(undefined) } },
      ],
    })
    const component = TestBed.createComponent(SubmissionResultsComponent).componentInstance
    component.suite = { id: 's', setup: 'CAMPAIGN' } as SuiteDefinitionRow
    component.benchmark = { id: 'b' } as BenchmarkDefinitionRow
    component.submission = { id: 'sub' } as SubmissionRow
    await component.buildBoard()
    expect(component.rows.map((row) => row.routerLink)).toEqual([undefined])
  })
})
