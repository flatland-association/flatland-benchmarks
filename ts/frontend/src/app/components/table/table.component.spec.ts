import { Component } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { provideRouter, Router } from '@angular/router'
import { TableColumn, TableComponent, TableRow } from './table.component'

@Component({ template: '' })
class BlankComponent {}

const columns: TableColumn[] = [{ title: 'Submitted for', sortable: 'text', filterable: true }]

function render(rows: TableRow[]) {
  TestBed.configureTestingModule({
    imports: [TableComponent],
    providers: [provideRouter([{ path: '**', component: BlankComponent }])],
  })
  const fixture = TestBed.createComponent(TableComponent)
  fixture.componentRef.setInput('columns', columns)
  fixture.componentRef.setInput('rows', rows)
  fixture.detectChanges()
  return fixture
}

const linkedRow: TableRow = {
  routerLink: ['/', 'suites', 's', 'b', 'submissions', 'x'],
  cells: [
    {
      text: 'Campaign / Objective / KPI',
      links: [
        { text: 'Campaign', routerLink: ['/', 'suites', 's'] },
        { text: 'Objective', routerLink: ['/', 'suites', 's', 'b'], separator: ' / ' },
        { text: 'KPI', routerLink: ['/', 'suites', 's', 'b', 'tests', 't'], separator: ' / ' },
      ],
    },
  ],
}

describe('TableComponent', () => {
  it('should show a plain text cell as text', () => {
    const fixture = render([{ cells: [{ text: 'plain' }] }])
    const cell: HTMLElement = fixture.nativeElement.querySelector('td')
    expect(cell.textContent?.trim()).toBe('plain')
    expect(cell.querySelector('[data-cell-link]')).toBeNull()
  })

  it('should show one link per name of a cell with links, with their separators', () => {
    const fixture = render([linkedRow])
    const links: HTMLAnchorElement[] = Array.from(fixture.nativeElement.querySelectorAll('[data-cell-link]'))
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Campaign', 'Objective', 'KPI'])
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/suites/s', '/suites/s/b', '/suites/s/b/tests/t'])
    const cell: HTMLElement = fixture.nativeElement.querySelector('td')
    expect(cell.textContent?.replace(/\s+/g, ' ').trim()).toBe('Campaign / Objective / KPI')
  })

  it("should open the cell link's page, not the row's, when a cell link is clicked", async () => {
    const fixture = render([linkedRow])
    const router = TestBed.inject(Router)
    const navigate = spyOn(router, 'navigateByUrl').and.resolveTo(true)
    const kpiLink: HTMLAnchorElement = fixture.nativeElement.querySelectorAll('[data-cell-link]')[2]
    kpiLink.click()
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(router.serializeUrl(navigate.calls.mostRecent().args[0] as never)).toBe('/suites/s/b/tests/t')
  })

  it('should filter a cell with links by its text', () => {
    const fixture = render([linkedRow, { cells: [{ text: 'Other / Round / Test' }] }])
    const component = fixture.componentInstance
    component.filtering[0] = { enabled: true, terms: ['kpi'] }
    component.sortAndFilterRows()
    expect(component.displayRows).toEqual([linkedRow])
  })
})
