import { test, expect } from '@playwright/test'
import { openExplorer } from './helpers'

// Spokane County, across Washington from the default downtown Portland box:
// its id in the fixture database, and a point in it
const SPOKANE = { id: 361806, lon: -117.4, lat: 47.6 }

test('a link that names administrative boundaries opens the map on them', async ({ page }) => {
  // The Query tab asks for the boundaries in view, so its latest request says
  // where the map is.
  let view: { min_lon: number, min_lat: number, max_lon: number, max_lat: number } | undefined
  page.on('request', (request) => {
    const body = request.postData() ?? ''
    if (body.includes('GeographyBbox')) {
      view = JSON.parse(body).variables.bbox
    }
  })
  await openExplorer(page, `geomSource=adminBoundary&geomLayer=county&geographyIds=${SPOKANE.id}`)
  await expect(page.getByRole('button', { name: /^Remove Spokane/ })).toBeVisible()
  // Without basemap tiles, the map reports its view only once a further move
  // has let it load. Zooming out and back in stays far from Spokane, were the
  // map still on Portland.
  await expect(async () => {
    await page.getByRole('button', { name: 'Zoom out' }).click()
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await expect.poll(() => !!view
      && view.min_lon < SPOKANE.lon && SPOKANE.lon < view.max_lon
      && view.min_lat < SPOKANE.lat && SPOKANE.lat < view.max_lat, { timeout: 2000 }).toBe(true)
  }).toPass({ timeout: 15000 })
})
