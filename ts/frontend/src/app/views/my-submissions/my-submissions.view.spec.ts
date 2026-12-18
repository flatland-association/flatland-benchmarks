import { TestBed } from '@angular/core/testing'
import { provideRouter } from '@angular/router'
import { BenchmarkDefinitionRow, SubmissionRow, SuiteDefinitionRow, TestDefinitionRow } from '@common/interfaces'
import { AuthService } from '../../features/auth/auth.service'
import { CustomizationService } from '../../features/customization/customization.service'
import { ResourceService } from '../../features/resource/resource.service'
import { MySubmissionsView, submittedForCell } from './my-submissions.view'

const suite = { id: 's', name: 'Campaign' } as SuiteDefinitionRow
const benchmark = { id: 'b', name: 'Objective', suite_id: 's', field_ids: [] } as unknown as BenchmarkDefinitionRow
const kpi1 = { id: 't1', name: 'KPI 1' } as TestDefinitionRow
const kpi2 = { id: 't2', name: 'KPI 2' } as TestDefinitionRow
const submission: SubmissionRow = {
  id: 'x',
  benchmark_id: 'b',
  test_ids: ['t1', 't2'],
  name: 'mine',
  submission_data_url: 'https://example.com/model.zip',
  tags: null,
}

describe('submittedForCell', () => {
  it('should link campaign, objective and each KPI', () => {
    const cell = submittedForCell(submission, suite, benchmark, [kpi1, kpi2])
    expect(cell.text).toBe('Campaign / Objective / KPI 1, KPI 2')
    expect(cell.links?.map((l) => [l.separator ?? '', l.text, l.routerLink.join('/')])).toEqual([
      ['', 'Campaign', '//suites/s'],
      [' / ', 'Objective', '//suites/s/b'],
      [' / ', 'KPI 1', '//suites/s/b/tests/t1'],
      [', ', 'KPI 2', '//suites/s/b/tests/t2'],
    ])
  })

  it('should show text only, with N/A, when a definition is missing', () => {
    const cell = submittedForCell(submission, suite, benchmark, [kpi1])
    expect(cell.text).toBe('Campaign / Objective / KPI 1, N/A')
    expect(cell.links).toBeUndefined()
  })
})

describe('MySubmissionsView', () => {
  async function renderView(row: SubmissionRow) {
    const resourceService = {
      load: (endpoint: string) => Promise.resolve(endpoint === '/submissions/own' ? [row] : []),
      loadGrouped: (endpoint: string) =>
        Promise.resolve(
          {
            '/results/submissions/:submission_ids': [],
            '/definitions/benchmarks/:benchmark_ids': [benchmark],
            '/definitions/suites/:suite_ids': [suite],
            '/definitions/tests/:test_ids': [kpi1, kpi2],
          }[endpoint],
        ),
    }
    TestBed.configureTestingModule({
      imports: [MySubmissionsView],
      providers: [
        provideRouter([]),
        { provide: ResourceService, useValue: resourceService },
        { provide: AuthService, useValue: {} },
        { provide: CustomizationService, useValue: { getCustomization: () => Promise.resolve(undefined) } },
      ],
    })
    const fixture = TestBed.createComponent(MySubmissionsView)
    fixture.detectChanges()
    await fixture.whenStable()
    await new Promise((resolve) => setTimeout(resolve))
    return fixture.componentInstance
  }

  it('should show the submission data URL and the KPIs', async () => {
    const view = await renderView(submission)
    const titles = view.columns.map((c) => c.title)
    const row = view.rows[0]
    expect(row.cells[titles.indexOf('Submitted for')].text).toBe('Campaign / Objective / KPI 1, KPI 2')
    expect(row.cells[titles.indexOf('Submission data')].text).toBe('https://example.com/model.zip')
    expect(row.routerLink).toEqual(['/', 'suites', 's', 'b', 'submissions', 'x'])
  })

  it('should show "N/A" for an empty data URL and empty tags', async () => {
    const view = await renderView({ ...submission, submission_data_url: '', tags: '' })
    const titles = view.columns.map((c) => c.title)
    expect(view.rows[0].cells[titles.indexOf('Submission data')].text).toBe('N/A')
    expect(view.rows[0].cells[titles.indexOf('Track/Tags')].text).toBe('N/A')
  })
})
