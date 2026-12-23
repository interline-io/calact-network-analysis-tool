import { expect, type Page } from '@playwright/test'

// Downtown Portland, in the week the browse goldens pin
// (src/scenario/browse-goldens.test.ts), so results don't depend on the day
// the tests run.
export const PORTLAND_QUERY = 'bbox=-122.69075,45.51358,-122.66809,45.53306&startDate=2025-11-17&endDate=2025-11-23'

// Opens the app on the Portland query, with any further URL parameters. Waits
// for the page itself: map tile requests can keep the network busy.
export async function openExplorer (page: Page, params = '') {
  await page.goto(`/tne?${PORTLAND_QUERY}${params ? `&${params}` : ''}`)
  await expect(page.getByRole('button', { name: 'Run Browse Query' })).toBeEnabled({ timeout: 30000 })
}

// Opens the app as openExplorer does, and runs the browse query.
export async function loadScenario (page: Page, params = '') {
  await openExplorer(page, params)
  await page.getByRole('button', { name: 'Run Browse Query' }).click()
  await expect(page.getByText('Browsing query data loaded successfully')).toBeVisible({ timeout: 120000 })
}

// What each left-rail tab shows. The map shows beside or behind the others.
const RAIL_PANELS = { Query: '.cal-tab-query', Filter: '.cal-filter', Report: '.cal-report' }

// Opens a left-rail tab. The rail's buttons toggle, so an open tab is left as
// it is.
export async function openRail (page: Page, label: keyof typeof RAIL_PANELS | 'Map') {
  const button = page.getByRole('button', { name: label, exact: true })
  if (label === 'Map') {
    await button.click()
    await expect(page.locator(Object.values(RAIL_PANELS).join(', '))).toHaveCount(0)
    return
  }
  const panel = page.locator(RAIL_PANELS[label])
  if (!await panel.isVisible()) {
    await button.click()
  }
  await expect(panel).toBeVisible()
}

// Opens a section of the Filter tab, and returns its panel.
export async function openFilterSection (page: Page, label: string) {
  await openRail(page, 'Filter')
  const tab = page.locator('.cal-filter').getByRole('tab', { name: label })
  if (await tab.getAttribute('aria-selected') !== 'true') {
    await tab.click()
  }
  const panel = page.locator('.cal-filter-sub')
  await expect(panel).toBeVisible()
  return panel
}

// Opens a Reports table, once it has rows.
export async function openReportTab (page: Page, label: string) {
  await openRail(page, 'Report')
  await page.locator('.cal-report .cat-tabs').getByText(label, { exact: true }).click()
  await expect(page.locator('.cal-report-table tbody tr').nth(1)).toBeVisible({ timeout: 10000 })
}
