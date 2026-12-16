import { DatePipe } from '@angular/common'
import { Component, Input } from '@angular/core'
import { RouterModule } from '@angular/router'
import { BenchmarkDefinitionRow, SubmissionRow, SuiteDefinitionRow, TestDefinitionRow } from '@common/interfaces'

/**
 * What the submitter entered in "Submit solution": when, for which tests, the submission data URL, the code
 * repository and the tags. Only for the submitter's own submissions: the page decides, and the API returns the data
 * URL and the repository only to the submitter and admins. A missing value shows as "N/A".
 */
@Component({
  selector: 'app-submitted-data',
  imports: [DatePipe, RouterModule],
  templateUrl: './submitted-data.component.html',
})
export class SubmittedDataComponent {
  @Input() suite?: SuiteDefinitionRow
  @Input() benchmark?: BenchmarkDefinitionRow
  @Input() submission?: SubmissionRow
  /** The submission's tests, in the order of its `test_ids`. */
  @Input() tests: TestDefinitionRow[] = []

  /** "KPI" in a validation campaign, "Test" otherwise (README, "Nomenclature"). */
  get testsLabel() {
    return this.suite?.setup === 'CAMPAIGN' ? 'KPI' : 'Test'
  }

  /** "Track" in a competition, "Tags" otherwise, as in "Submit solution". */
  get tagsLabel() {
    return this.suite?.setup === 'COMPETITION' ? 'Track' : 'Tags'
  }

  testLink(test: TestDefinitionRow) {
    return ['/', 'suites', this.suite?.id, this.benchmark?.id, 'tests', test.id]
  }
}
