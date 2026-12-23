import { test, expect } from '@playwright/test'
import { loadScenario, openExplorer, openRail, openReportTab } from './helpers'

test('a browse query runs, and fills each tab', async ({ page }) => {
  test.setTimeout(180000)
  await openExplorer(page)
  // The other tabs need a loaded query.
  await expect(page.getByRole('button', { name: /^Report \(.+\)$/ })).toHaveAttribute('aria-disabled', 'true')

  await loadScenario(page)
  await expect(page.locator('.cal-map-legend')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible()

  await openReportTab(page, 'Routes')
  await expect(page.getByText(/Showing 1-20 of \d+ results/)).toBeVisible()

  await openRail(page, 'Filter')
  await expect(page.locator('.cal-filter-summary-counts')).toContainText(/\d+ of \d+ routes/)

  await openRail(page, 'Query')
  await expect(page.getByText('A browse query is currently loaded')).toBeVisible()
})

// The disabled run buttons must expose why they are disabled (#390): a visible
// reason below them, wired to both buttons via aria-describedby.
test('a query that can\'t run says why, until it can', async ({ page }) => {
  await openExplorer(page)
  const runButton = page.getByRole('button', { name: 'Run Browse Query' })
  const reason = page.locator('#cal-query-blocked-reason')
  await expect(reason).toHaveText('')

  // Administrative boundaries with nothing selected blocks the query.
  await page.getByLabel(/Select geography by/).selectOption('adminBoundary')
  await expect(runButton).toBeDisabled()
  await expect(reason).toContainText('select at least one administrative boundary')
  await expect(runButton).toHaveAttribute('aria-describedby', 'cal-query-blocked-reason')

  // Switching back to the bounding box clears the blocker.
  await page.getByLabel(/Select geography by/).selectOption('bbox')
  await expect(runButton).toBeEnabled()
  await expect(reason).toHaveText('')
})
