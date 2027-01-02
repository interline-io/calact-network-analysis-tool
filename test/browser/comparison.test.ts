import { test, expect, type Page } from '@playwright/test'
import { loadScenario, openRail } from './helpers'

// Part of helpers.ts's Portland query, so the two maps' results differ
const COMPARED_BBOX = '-122.68200,45.51600,-122.67400,45.52400'
const COMPARED_QUERY = `bbox=${COMPARED_BBOX}&startDate=2025-11-17&endDate=2025-11-23`

// Loads another query beside the one that's loaded, by its link
async function compareWithLink (page: Page, query: string) {
  await openRail(page, 'Filter')
  await page.getByRole('button', { name: 'Query options' }).click()
  await page.getByText('Load comparison...').click()
  await page.getByLabel('Link to another query').fill(new URL(`/tne?${query}`, page.url()).href)
  await page.getByRole('button', { name: 'Compare with the linked query' }).click()
  await expect(page.getByText('Loaded "Linked query" to compare')).toBeVisible({ timeout: 120000 })
}

test('each map of a comparison shows its own query\'s details and link', async ({ page, context }) => {
  test.setTimeout(240000)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await loadScenario(page, 'showAggAreas=true')
  await compareWithLink(page, COMPARED_QUERY)
  const panes = page.locator('.cal-map-pane')
  await expect(panes).toHaveCount(2)

  // Opens a map's census details, and returns how many areas they list
  async function censusDetails (pane: number, title: string): Promise<number> {
    await panes.nth(pane).getByText('View all details').click()
    const modal = page.getByRole('dialog', { name: title })
    await expect(modal).toBeVisible()
    const count = Number.parseInt(await modal.getByText(/fetched for this query/).innerText())
    await page.keyboard.press('Escape')
    await expect(modal).toBeHidden()
    return count
  }
  const current = await censusDetails(0, 'Census Details: Current query')
  const compared = await censusDetails(1, 'Census Details: Linked query')
  expect(compared).toBeGreaterThan(0)
  expect(compared).toBeLessThan(current)

  // Copies a map's link, and returns its query
  async function sharedQuery (pane: number): Promise<URLSearchParams> {
    await panes.nth(pane).getByRole('button', { name: 'Share' }).click()
    await panes.nth(pane).getByRole('button', { name: 'Copy URL to Clipboard' }).click()
    return new URL(await page.evaluate(() => navigator.clipboard.readText())).searchParams
  }
  const link = await sharedQuery(1)
  expect(link.get('bbox')).toBe(COMPARED_BBOX)
  // A display setting both maps share
  expect(link.get('showAggAreas')).toBe('true')
  expect((await sharedQuery(0)).get('bbox')).not.toBe(COMPARED_BBOX)
})
