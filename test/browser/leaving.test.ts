import { test, expect, type Dialog, type Page } from '@playwright/test'
import { openExplorer } from './helpers'

// Refreshes as the browser's button does, without waiting for a page that may
// not load, and returns the prompt it brings up.
async function refresh (page: Page): Promise<Dialog> {
  const dialog = page.waitForEvent('dialog')
  await page.evaluate(() => { setTimeout(() => location.reload(), 0) })
  return dialog
}

test('leaving asks first while a query runs or is loaded, and only then (#491)', async ({ page }) => {
  test.setTimeout(180000)
  await openExplorer(page)

  // A run in progress
  await page.getByRole('button', { name: 'Run Browse Query' }).click()
  await expect(page.getByText('Loading', { exact: true })).toBeVisible()
  let dialog = await refresh(page)
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss()

  // The run carried on, and its results ask too
  await expect(page.getByText('Browsing query data loaded successfully')).toBeVisible({ timeout: 120000 })
  dialog = await refresh(page)
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss()
  await expect(page.getByRole('button', { name: 'Report', exact: true })).toBeEnabled()

  // Another page of the app
  const home = page.getByRole('link', { name: 'Home' })
  page.once('dialog', (d) => {
    expect(d.type()).toBe('confirm')
    expect(d.message()).toContain('You have query results loaded')
    return d.dismiss()
  })
  await home.click()
  await expect(page).toHaveURL(/\/tne\?/)
  page.once('dialog', d => d.accept())
  await home.click()
  await expect(page).toHaveURL(/\/$/)

  // Back with nothing loaded, there is nothing to ask about
  let asked = false
  page.on('dialog', (d) => {
    asked = true
    return d.accept()
  })
  await page.locator('a[href="/tne"]').click()
  await expect(page.getByRole('button', { name: 'Run Browse Query' })).toBeEnabled()
  await home.click()
  await expect(page).toHaveURL(/\/$/)
  expect(asked).toBe(false)
})
