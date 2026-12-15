import { DatePipe } from '@angular/common'
import { Component, inject, OnDestroy, OnInit } from '@angular/core'
import { ActivatedRoute, RouterModule } from '@angular/router'
import { BenchmarkDefinitionRow, SuiteDefinitionRow } from '@common/interfaces'
import { isDeadlinePassed } from '@common/utility-functions'
import { ContentComponent } from '@flatland-association/flatland-ui'
import { Subscription } from 'rxjs'
import { BenchmarkOverviewComponent } from '../../components/benchmark-overview/benchmark-overview.component'
import { CampaignItemOverviewComponent } from '../../components/campaign-item-overview/campaign-item-overview.component'
import { NewSubmissionModalComponent } from '../../components/new-submission-modal/new-submission-modal.component'
import { SiteHeadingComponent } from '../../components/site-heading/site-heading.component'
import { AuthService } from '../../features/auth/auth.service'
import { Customization, CustomizationService } from '../../features/customization/customization.service'
import { ResourceService } from '../../features/resource/resource.service'
import { PublicResourcePipe } from '../../pipes/public-resource/public-resource.pipe'

@Component({
  selector: 'view-benchmark',
  imports: [
    DatePipe,
    RouterModule,
    ContentComponent,
    SiteHeadingComponent,
    PublicResourcePipe,
    CampaignItemOverviewComponent,
    BenchmarkOverviewComponent,
    NewSubmissionModalComponent,
  ],
  templateUrl: './benchmark.view.html',
  styleUrl: './benchmark.view.scss',
})
export class BenchmarkView implements OnInit, OnDestroy {
  private resourceService = inject(ResourceService)
  private authService = inject(AuthService)
  private customizationService = inject(CustomizationService)
  private route = inject(ActivatedRoute)
  private paramsSubscription?: Subscription

  suite?: SuiteDefinitionRow
  benchmark?: BenchmarkDefinitionRow
  customization?: Customization
  showNewSubmissionModal = false

  /** Whether the submission deadline of the benchmark has passed (the backend then accepts submissions from admins only). */
  get deadlinePassed() {
    return isDeadlinePassed(this.benchmark?.deadline)
  }

  get isAdmin() {
    return this.authService.isAdmin
  }

  ngOnInit(): void {
    this.customizationService.getCustomization().then((customization) => {
      this.customization = customization
    })
    this.paramsSubscription = this.route.params.subscribe(({ suite_id, benchmark_id }) => {
      this.resourceService
        .load('/definitions/suites/:suite_ids', { params: { suite_ids: suite_id } })
        .then((suites) => {
          this.suite = suites?.at(0)
        })
      this.resourceService
        .load('/definitions/benchmarks/:benchmark_ids', { params: { benchmark_ids: benchmark_id } })
        .then((benchmark) => {
          this.benchmark = benchmark?.at(0)
        })
    })
  }

  ngOnDestroy(): void {
    this.paramsSubscription?.unsubscribe()
  }
}
