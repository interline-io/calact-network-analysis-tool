import { test, expect, type Page } from '@playwright/test'
import { PORTLAND_BBOX } from './helpers'

// How the map draws the query area for the state of the page (mapMode.ts),
// read from its legend, which keys what the map draws.

const legend = (page: Page) => page.locator('.cal-map-pane').first().locator('.cal-map-legend')

// As crossref.test.ts does, without waiting for the network to go idle.
async function runQuery (page: Page, extra = '') {
  await page.goto(`/tne?bbox=${PORTLAND_BBOX}${extra}`)
  await expect(page.getByText('Transit Network Explorer')).toBeVisible({ timeout: 30000 })
  await page.getByRole('button', { name: 'Run Browse Query' }).click()
  await expect(page.getByText('Browsing query data loaded successfully')).toBeVisible({ timeout: 120000 })
}

test.describe('Query area on the map', () => {
  test('is edited on the Query tab before a query: the box and its corners', async ({ page }) => {
    await page.goto(`/tne?bbox=${PORTLAND_BBOX}`)
    await expect(legend(page)).toContainText('Bounding Box for Query', { timeout: 15000 })
    await expect(legend(page)).toContainText('SW Bounding Box Corner')
  })

  test('shows without its corners once a query has run', async ({ page }) => {
    test.setTimeout(180000)
    await runQuery(page)
    await expect(legend(page)).toContainText('Bounding Box for Query')
    await expect(legend(page)).not.toContainText('SW Bounding Box Corner')
  })

  test('follows Show query area off the Query tab, and shows on it whatever the setting', async ({ page }) => {
    test.setTimeout(180000)
    await runQuery(page, '&showBbox=false')
    await expect(legend(page)).not.toContainText('Bounding Box for Query')
    await page.getByRole('button', { name: 'Query', exact: true }).click()
    await expect(legend(page)).toContainText('Bounding Box for Query')
  })
})
