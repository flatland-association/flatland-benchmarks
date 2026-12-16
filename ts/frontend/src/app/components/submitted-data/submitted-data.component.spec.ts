import { TestBed } from '@angular/core/testing'
import { provideRouter } from '@angular/router'
import { BenchmarkDefinitionRow, SubmissionRow, SuiteDefinitionRow, TestDefinitionRow } from '@common/interfaces'
import { SubmittedDataComponent } from './submitted-data.component'

const benchmark = { id: 'b', name: 'Objective' } as BenchmarkDefinitionRow
const tests = [{ id: 't1', name: 'KPI 1' } as TestDefinitionRow, { id: 't2', name: 'KPI 2' } as TestDefinitionRow]
const submission: SubmissionRow = {
  id: 'x',
  benchmark_id: 'b',
  test_ids: ['t1', 't2'],
  name: 'mine',
  submission_data_url: 'https://example.com/model.zip',
  code_repository: '',
  tags: 'ml',
  submitted_at: '2026-12-16T10:00:00Z',
  published: true,
}

function render(setup: SuiteDefinitionRow['setup'], overrides: Partial<SubmissionRow> = {}) {
  TestBed.configureTestingModule({ imports: [SubmittedDataComponent], providers: [provideRouter([])] })
  const fixture = TestBed.createComponent(SubmittedDataComponent)
  fixture.componentInstance.suite = { id: 's', name: 'Campaign', setup } as SuiteDefinitionRow
  fixture.componentInstance.benchmark = benchmark
  fixture.componentInstance.submission = { ...submission, ...overrides }
  fixture.componentInstance.tests = tests
  fixture.detectChanges()
  const root: HTMLElement = fixture.nativeElement
  const text = (selector: string) => root.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim()
  const label = (selector: string) =>
    root.querySelector(selector)?.parentElement?.querySelector('th')?.textContent?.trim()
  return { root, text, label }
}

describe('SubmittedDataComponent', () => {
  it('should show what was submitted, with "N/A" for an empty code repository', () => {
    const { root, text } = render('CAMPAIGN')
    expect(text('[data-submitted-data-url]')).toBe('https://example.com/model.zip')
    expect(text('[data-submitted-code-repository]')).toBe('N/A')
    expect(text('[data-submitted-tags]')).toBe('ml')
    expect(text('[data-submitted-published]')).toBe('yes')
    expect(text('[data-submitted-at]')).toContain('16/12/2026')
    const links: HTMLAnchorElement[] = Array.from(root.querySelectorAll('[data-submitted-tests] a'))
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/suites/s/b/tests/t1', '/suites/s/b/tests/t2'])
    expect(text('[data-submitted-tests]')).toBe('KPI 1, KPI 2')
  })

  it('should name tests "KPI" and tags "Tags" in a campaign', () => {
    const { label } = render('CAMPAIGN')
    expect(label('[data-submitted-tests]')).toBe('KPI')
    expect(label('[data-submitted-tags]')).toBe('Tags')
  })

  it('should name tests "Test" and tags "Track" in a competition', () => {
    const { label } = render('COMPETITION')
    expect(label('[data-submitted-tests]')).toBe('Test')
    expect(label('[data-submitted-tags]')).toBe('Track')
  })

  it('should show "N/A" for missing tags and an unpublished submission as "no"', () => {
    const { text } = render('DEFAULT', { tags: null, published: false })
    expect(text('[data-submitted-tags]')).toBe('N/A')
    expect(text('[data-submitted-published]')).toBe('no')
  })
})
