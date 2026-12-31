import { test, expect, type Page } from '@playwright/test'
import { loadScenario, openFilterSection, openRail, openReportTab } from './helpers'

// That each control reaches the results. What a filter keeps is tested in
// src/scenario/scenario-filter.test.ts, and the tables' columns in
// src/scenario/report/tables.test.ts.
test.describe('Filters on a loaded query', () => {
  let page: Page

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180000)
    page = await browser.newPage()
    await loadScenario(page)
  })

  test.afterAll(async () => {
    await page.close()
  })

  const counts = () => page.locator('.cal-filter-summary-counts')

  // Marked routes and stops, from "52 of 55 routes" and "156 of 176 stops"
  async function markedCounts () {
    const text = await counts().innerText()
    const [, routes, stops] = text.match(/(\d+) of \d+ routes\s+(\d+) of \d+ stops/)!
    return { routes: Number(routes), stops: Number(stops) }
  }

  test('unchecking a mode lowers the counts, and Clear all restores them', async () => {
    const panel = await openFilterSection(page, 'Modes & Agencies')
    const before = await markedCounts()
    await panel.locator('.mode-checkboxes').getByLabel('Bus').uncheck()
    await expect.poll(async () => (await markedCounts()).routes).toBeLessThan(before.routes)
    expect((await markedCounts()).stops).toBeLessThan(before.stops)

    await page.getByRole('button', { name: 'Clear all' }).click()
    await expect.poll(markedCounts).toEqual(before)
  })

  test('turning off All Day sets a time window, which the legend and tables follow (#239)', async () => {
    await (await openFilterSection(page, 'Fixed-Route Services')).getByLabel('Stop visits').check()
    await openRail(page, 'Map')
    await expect(page.getByText('Total visits:', { exact: true })).toBeVisible()

    await (await openFilterSection(page, 'Timeframes')).getByLabel('All Day').uncheck()
    await expect(page).toHaveURL(/startTime=06:00:00/)
    await expect(page).toHaveURL(/endTime=10:00:00/)
    await openRail(page, 'Map')
    await expect(page.getByText('Total visits in window:', { exact: true })).toBeVisible()
    await openReportTab(page, 'Routes')
    await expect(page.locator('.cal-report-table thead')).toContainText('Average Trips per Hour')
  })

  test('the census overlay follows its Map Display controls', async () => {
    await (await openFilterSection(page, 'Map Display')).getByLabel('Show census data').check()
    await expect(page).toHaveURL(/showAggAreas=true/)
    const overlayLegend = page.locator('.cal-map-legend .choropleth-legend')
    await expect(overlayLegend).toBeVisible({ timeout: 15000 })

    // Fewer areas reach outside the stop buffers, so the legend's classes change.
    const classes = overlayLegend.locator('.cal-choropleth-bucket')
    const before = await classes.allInnerTexts()
    await page.locator('.cal-filter-sub').getByLabel('Outside buffers only').check()
    await expect(page).toHaveURL(/aggClip=outside/)
    await expect.poll(() => classes.allInnerTexts()).not.toEqual(before)

    await page.locator('.cal-filter-sub').getByLabel('Show census data').uncheck()
    await expect(overlayLegend).toHaveCount(0)
  })
})
