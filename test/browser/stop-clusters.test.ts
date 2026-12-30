import { expect, test } from '@playwright/test'
import { loadScenario, openFilterSection, openRail } from './helpers'

test('the Stop Clusters tab turns on clustering, and a cluster opens in the Transfer Analyst with all its stops', async ({ page }) => {
  await loadScenario(page)
  await openRail(page, 'Report')
  const tabs = page.locator('.cal-report .cat-tabs').first()
  await tabs.getByText('Stop Clusters', { exact: true }).click()
  await page.getByRole('button', { name: 'Turn on stop clusters' }).click()

  const rows = page.locator('.cal-report-table tbody tr:not(.cal-datagrid-shim)')
  await expect(rows.first()).toBeVisible({ timeout: 30000 })
  const count = page.getByText(/^Showing 1-\d+ of \d+ results$/)
  const all = await count.innerText()
  await page.getByText('Only clusters with 3 or more agencies').click()
  await expect(count).not.toHaveText(all)

  // The analyst's stops badge counts the stops the row does, at least: it adds
  // the other platforms of their stations.
  const name = (await rows.first().locator('td').first().innerText()).trim()
  const stops = Number(await rows.first().locator('td').nth(3).innerText())
  await rows.first().getByRole('button', { name: 'Analyze transfers' }).click()
  await expect(page.locator('.cal-transfer-report-row select').first().locator('option:checked')).toContainText(name)
  const badge = await page.getByRole('button', { name: /Stops & platforms/ }).locator('.tag').getAttribute('title')
  expect(Number.parseInt(badge!)).toBeGreaterThanOrEqual(stops)
})

test('chaining a downtown into one cluster asks before keeping it', async ({ page }) => {
  await loadScenario(page, 'clusterDistance=200&clusterStops=chained')
  const dialog = page.getByRole('dialog').filter({ hasText: 'Keep chaining stops?' })
  await expect(dialog).toContainText(/Chaining put \d+ stops in one cluster/)
  await dialog.getByRole('button', { name: 'Use all stops within the distance' }).click()
  await expect(page).toHaveURL(/clusterStops=distance/)
  await expect(dialog).toBeHidden()

  // The one dropdown turns clustering off too, and hides what then has no use.
  const panel = await openFilterSection(page, 'Fixed-Route Services')
  const mode = panel.getByRole('combobox', { name: 'Stop clustering' })
  await expect(mode).toHaveValue('distance')
  await expect(panel.getByText('Max distance', { exact: true })).toBeVisible()
  await mode.selectOption('off')
  await expect(page).not.toHaveURL(/clusterDistance|clusterStops/)
  await expect(panel.getByText('Max distance', { exact: true })).toBeHidden()
})
