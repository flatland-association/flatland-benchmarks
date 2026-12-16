import { DatePipe } from '@angular/common'
import { Component, inject, OnInit } from '@angular/core'
import { RouterModule } from '@angular/router'
import { BenchmarkDefinitionRow, SubmissionRow, SuiteDefinitionRow, TestDefinitionRow } from '@common/interfaces'
import { isScored } from '@common/scoring-utils'
import { ContentComponent } from '@flatland-association/flatland-ui'
import { SiteHeadingComponent } from '../../components/site-heading/site-heading.component'
import { TableCell, TableColumn, TableComponent, TableRow } from '../../components/table/table.component'
import { AuthService } from '../../features/auth/auth.service'
import { Customization, CustomizationService } from '../../features/customization/customization.service'
import { ResourceService } from '../../features/resource/resource.service'
import { PublicResourcePipe } from '../../pipes/public-resource/public-resource.pipe'

@Component({
  selector: 'view-my-submissions',
  imports: [RouterModule, ContentComponent, PublicResourcePipe, SiteHeadingComponent, TableComponent],
  providers: [DatePipe],
  templateUrl: './my-submissions.view.html',
  styleUrl: './my-submissions.view.scss',
})
export class MySubmissionsView implements OnInit {
  private authService = inject(AuthService)
  private resourceService = inject(ResourceService)
  private customizationService = inject(CustomizationService)
  private datePipe = inject(DatePipe)

  customization?: Customization

  columns: TableColumn[] = [
    { title: 'Submission', sortable: 'text', filterable: true },
    { title: 'Submitted for', sortable: 'text', filterable: true },
    { title: 'Submission data', sortable: 'text', filterable: true },
    { title: 'Submitted', sortable: 'date' },
    { title: 'Track/Tags', sortable: 'text', filterable: true },
    { title: 'Status', sortable: 'text', filterable: true },
    { title: 'Score', align: 'right', sortable: 'score' },
  ]
  rows: TableRow[] = []

  ngOnInit(): void {
    this.customizationService.getCustomization().then((customization) => {
      this.customization = customization
    })
    this.resourceService.load('/submissions/own').then(async (submissions) => {
      if (!submissions?.length) {
        this.rows = []
        return
      }
      const scores = await this.resourceService.loadGrouped('/results/submissions/:submission_ids', {
        params: { submission_ids: submissions.map((s) => s.id) },
      })
      const benchmarks = await this.resourceService.loadGrouped('/definitions/benchmarks/:benchmark_ids', {
        params: { benchmark_ids: submissions?.map((s) => s.benchmark_id) ?? [] },
      })
      const suites = await this.resourceService.loadGrouped('/definitions/suites/:suite_ids', {
        params: { suite_ids: benchmarks?.filter((b) => !!b.suite_id).map((b) => b.suite_id!) ?? [] },
      })
      const tests = await this.resourceService.loadGrouped('/definitions/tests/:test_ids', {
        params: { test_ids: submissions.flatMap((s) => s.test_ids) },
      })
      await this.resourceService.load('/definitions/fields/:field_ids', {
        params: { field_ids: benchmarks?.flatMap((b) => b.field_ids) ?? [] },
      })
      this.rows = await Promise.all(
        submissions?.map(async (submission) => {
          const score = scores?.find((s) => s?.submission_id === submission.id)
          const benchmark = benchmarks?.find((b) => b.id === submission.benchmark_id)
          const suite = suites?.find((s) => s.id === benchmark?.suite_id)
          const submittedAtStr = submission.submitted_at
            ? `${this.datePipe.transform(submission.submitted_at, 'dd/MM/yyyy HH:mm')} [${this.datePipe.transform(submission.submitted_at, 'z')}]`
            : ''
          const statusStr = submission.status ?? 'SUBMITTED'
          const isSubmissionScored = isScored(score)
          return {
            routerLink:
              suite && benchmark ? ['/', 'suites', suite.id, benchmark.id, 'submissions', submission.id] : undefined,
            cells: [
              { text: submission.name },
              submittedForCell(submission, suite, benchmark, tests ?? []),
              { text: submission.submission_data_url || 'N/A' },
              { text: submittedAtStr },
              { text: submission.tags || 'N/A' },
              { text: statusStr },
              isSubmissionScored ? { scorings: score!.scorings } : { text: '⚠️' },
            ],
          }
        }) ?? [],
      )
    })
  }
}

/**
 * The "Submitted for" cell: `<suite> / <benchmark> / <tests>`, each name linking to its page. Without the suite, the
 * benchmark or one of the tests, the cell shows only the text, with "N/A" for what is missing.
 */
export function submittedForCell(
  submission: SubmissionRow,
  suite: SuiteDefinitionRow | undefined,
  benchmark: BenchmarkDefinitionRow | undefined,
  tests: (TestDefinitionRow | undefined)[],
): TableCell {
  const submissionTests = submission.test_ids.map((id) => tests.find((t) => t?.id === id))
  const testNames = submissionTests.map((t) => t?.name ?? 'N/A').join(', ')
  const text = `${suite?.name ?? 'N/A'} / ${benchmark?.name ?? 'N/A'} / ${testNames}`
  if (!suite || !benchmark || submissionTests.some((t) => !t)) {
    return { text }
  }
  const benchmarkLink = ['/', 'suites', suite.id, benchmark.id]
  return {
    text,
    links: [
      { text: suite.name, routerLink: ['/', 'suites', suite.id] },
      { text: benchmark.name, routerLink: benchmarkLink, separator: ' / ' },
      ...submissionTests.map((test, i) => ({
        text: test!.name,
        routerLink: [...benchmarkLink, 'tests', test!.id],
        separator: i === 0 ? ' / ' : ', ',
      })),
    ],
  }
}
