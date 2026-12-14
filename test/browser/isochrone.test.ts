import { readFileSync } from 'node:fs'
import { test, expect, type Download, type Page, type Route } from '@playwright/test'
import { isochroneRecording } from '../isochrone-recordings'
import { PORTLAND_BBOX } from './helpers'

// Isochrones (#486). tlrouter can't run in the test stack, so its one
// endpoint answers with responses recorded from the real router
// (scripts/record-isochrone-fixtures.ts). No scenario is needed: the panel
// opens from the URL, or from the map.

const PLACE = '45.518898,-122.679303'

// Answer every isochrone request with `name`'s recording, and keep the
// requests for the test to read.
async function routeIsochrone (page: Page, name: string): Promise<URL[]> {
  const requests: URL[] = []
  const { status, body } = isochroneRecording(name)
  await page.route('**/routing/isochrone?**', async (route: Route) => {
    requests.push(new URL(route.request().url()))
    await route.fulfill({ status, contentType: 'application/json', body })
  })
  return requests
}

const panel = (page: Page) => page.locator('.cal-isochrone-panel')
const legend = (page: Page) => page.locator('.cal-map-legend')

test.describe('Isochrone panel', () => {
  test('opens from the URL and shows the bands', async ({ page }) => {
    const requests = await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?isoPlace=${PLACE}&isoDate=2026-10-27`)
    // Coordinates go in the place box, not the heading.
    await expect(panel(page).getByLabel('Latitude, longitude')).toHaveValue(PLACE, { timeout: 15000 })
    await expect(panel(page)).not.toContainText('Access analysis: 45')
    // The bands arrived; the travel time buttons key them, darkest first, and
    // the legend keys only the place.
    await expect(panel(page).getByRole('button', { name: 'Zoom to access extent' })).toBeEnabled()
    await expect(panel(page).getByRole('button', { name: '15 minutes' })).toHaveCSS('background-color', 'rgb(0, 68, 27)')
    await expect(legend(page).getByText('Origin point')).toBeVisible()
    await expect(legend(page)).not.toContainText('Within')
    const q = requests.at(-1)!.searchParams
    expect(q.get('fromPlace')).toBe(PLACE)
    expect(q.get('date')).toBe('2026-10-27')
    expect(q.getAll('cutoff')).toEqual(['15m', '30m', '45m'])
    expect(q.get('ignoreRealtimeUpdates')).toBe('true')
    expect(q.has('walkingSpeed')).toBe(false)
  })

  test('settings change the request and the URL', async ({ page }) => {
    const requests = await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?isoPlace=${PLACE}&isoDate=2026-10-27`)
    await expect(panel(page).getByRole('button', { name: 'Zoom to access extent' })).toBeEnabled({ timeout: 15000 })

    await panel(page).getByRole('button', { name: '60 minutes' }).click()
    await expect(page).toHaveURL(/isoCutoffs=15%2C30%2C45%2C60|isoCutoffs=15,30,45,60/)
    await expect.poll(() => requests.at(-1)!.searchParams.getAll('cutoff')).toEqual(['15m', '30m', '45m', '60m'])

    await panel(page).getByRole('button', { name: 'Arriving at' }).click()
    await expect(page).toHaveURL(/isoArriveBy=true/)
    await expect.poll(() => requests.at(-1)!.searchParams.get('toPlace')).toBe(PLACE)
    expect(requests.at(-1)!.searchParams.get('arriveBy')).toBe('true')
    await expect(legend(page).getByText('Destination point')).toBeVisible()

    await panel(page).getByRole('button', { name: 'Bus' }).click()
    await expect.poll(() => requests.at(-1)!.searchParams.get('mode')).toBe('TRANSIT,tram,subway,rail,ferry')
    await expect(panel(page).getByRole('button', { name: 'Bus' })).toHaveAttribute('aria-pressed', 'false')

    await panel(page).getByRole('button', { name: 'Walk only' }).click()
    await expect(panel(page).getByRole('button', { name: 'Transit' })).toHaveAttribute('aria-pressed', 'false')
    await expect(panel(page).getByRole('button', { name: 'Bus' })).toBeDisabled()
    await expect(page).toHaveURL(/isoMode=walk/)
    await expect.poll(() => requests.at(-1)!.searchParams.get('mode')).toBe('WALK')

    await panel(page).getByRole('button', { name: 'Transit' }).click()
    await expect(page).not.toHaveURL(/isoMode/)
    await expect.poll(() => requests.at(-1)!.searchParams.get('mode')).toBe('TRANSIT')
    await expect(panel(page).getByRole('button', { name: 'Bus' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('downloads the bands and place from the panel and from the Share panel', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?isoPlace=${PLACE}&isoDate=2026-10-27`)
    const actions = panel(page).locator('.cal-isochrone-actions')
    await expect(actions.getByRole('button', { name: 'Zoom to access extent' })).toBeEnabled({ timeout: 15000 })
    const fromPanel = page.waitForEvent('download')
    await actions.getByRole('button', { name: 'GeoJSON' }).click()
    const panelFile = await fromPanel
    expect(panelFile.suggestedFilename()).toBe('access-analysis-2026-10-27-0800.geojson')
    await page.getByRole('button', { name: 'Share' }).click()
    const fromShare = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download access analysis as GeoJSON' }).click()
    const shareFile = await fromShare
    expect(shareFile.suggestedFilename()).toBe(panelFile.suggestedFilename())
    const read = async (d: Download) => JSON.parse(readFileSync(await d.path(), 'utf8'))
    const shared = await read(shareFile)
    expect(shared).toEqual(await read(panelFile))
    const place = shared.features.at(-1)
    expect(place.geometry.coordinates).toEqual([-122.679303, 45.518898])
    expect(place.properties).toMatchObject({ date: '2026-10-27', time: '08:00' })
  })

  test('moves to typed coordinates, and refuses ones that do not parse', async ({ page }) => {
    const requests = await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?isoPlace=${PLACE}`)
    const input = panel(page).getByLabel('Latitude, longitude')
    await expect(input).toBeVisible({ timeout: 15000 })
    await input.fill('45.53, -122.66')
    await input.press('Enter')
    await expect(page).toHaveURL(/isoPlace=45\.530000(%2C|,)-122\.660000/)
    await expect.poll(() => requests.at(-1)?.searchParams.get('fromPlace')).toBe('45.530000,-122.660000')
    await input.fill('not a place')
    await input.press('Enter')
    await expect(page).toHaveURL(/isoPlace=45\.530000(%2C|,)-122\.660000/)
  })

  test('adds a typed travel time, colored as its band', async ({ page }) => {
    const requests = await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?isoPlace=${PLACE}`)
    await panel(page).getByRole('button', { name: 'Add a travel time' }).click({ timeout: 15000 })
    const input = panel(page).getByLabel('Travel time to add')
    await input.fill('soon')
    await input.press('Enter')
    await expect(panel(page).getByText('A time from 1 minute to 4 hours')).toBeVisible()
    await input.fill('2h')
    await input.press('Enter')
    await expect(page).toHaveURL(/isoCutoffs=15(%2C|,)30(%2C|,)45(%2C|,)120/)
    await expect.poll(() => requests.at(-1)?.searchParams.getAll('cutoff')).toEqual(['15m', '30m', '45m', '120m'])
    const added = panel(page).getByRole('button', { name: '120 minutes' })
    await expect(added).toHaveText('2h')
    await expect(added).toHaveAttribute('aria-pressed', 'true')
    // The longest of four bands: the lightest green, with dark text.
    await expect(added).toHaveCSS('background-color', 'rgb(115, 195, 120)')
  })

  test('never drops a travel time for another, at the router\'s limit of eight', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?isoPlace=${PLACE}&isoCutoffs=10,15,30,45,60,100,120,240`)
    await expect(panel(page).getByRole('button', { name: '240 minutes' })).toHaveAttribute('aria-pressed', 'true', { timeout: 15000 })
    await expect(panel(page).getByRole('button', { name: '90 minutes' })).toBeDisabled()
    await expect(panel(page).getByRole('button', { name: 'Add a travel time' })).toBeDisabled()
    // Nine times and + wrap within the panel rather than running off it.
    const panelBox = (await panel(page).boundingBox())!
    for (const name of ['240 minutes', 'Add a travel time']) {
      const box = (await panel(page).getByRole('button', { name }).boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(panelBox.x + panelBox.width)
    }
    // Unchoosing one makes room again.
    await panel(page).getByRole('button', { name: '100 minutes' }).click()
    await expect(panel(page).getByRole('button', { name: '90 minutes' })).toBeEnabled()
  })

  test('returns to the scenario\'s route types from walking alone', async ({ page }) => {
    const requests = await routeIsochrone(page, 'bus-only')
    // The scenario is filtered to buses.
    await page.goto(`/tne?isoPlace=${PLACE}&selectedRouteTypes=3`)
    await expect.poll(() => requests.at(-1)?.searchParams.get('mode'), { timeout: 15000 }).toBe('TRANSIT,bus')
    await panel(page).getByRole('button', { name: 'Walk only' }).click()
    await expect.poll(() => requests.at(-1)?.searchParams.get('mode')).toBe('WALK')
    await panel(page).getByRole('button', { name: 'Transit' }).click()
    await expect.poll(() => requests.at(-1)?.searchParams.get('mode')).toBe('TRANSIT,bus')
    await expect(page).not.toHaveURL(/isoMode/)
  })

  test('shows the date in use again when the date is cleared', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?isoPlace=${PLACE}&isoDate=2026-10-27`)
    const date = panel(page).getByPlaceholder('YYYY-MM-DD')
    await expect(date).toHaveValue('2026-10-27', { timeout: 15000 })
    await date.fill('')
    await date.blur()
    await expect(date).toHaveValue('2026-10-27')
  })

  test('falls back from a time a clock can\'t show', async ({ page }) => {
    const requests = await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?isoPlace=${PLACE}&isoTime=99:99`)
    await expect(panel(page).locator('input[type="time"]')).toHaveValue('08:00', { timeout: 15000 })
    await expect.poll(() => requests.at(-1)?.searchParams.get('time')).toBe('08:00:00')
  })

  test('keeps flagging unreadable coordinates through other changes', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?isoPlace=${PLACE}`)
    const input = panel(page).getByLabel('Latitude, longitude')
    await expect(input).toBeVisible({ timeout: 15000 })
    await input.fill('45.5,')
    await input.press('Enter')
    await expect(input).toHaveClass(/is-danger/)
    await expect(page).toHaveURL(new RegExp(`isoPlace=${PLACE.replace(',', '(%2C|,)')}`))
    await panel(page).getByRole('button', { name: '60 minutes' }).click()
    await expect(page).toHaveURL(/isoCutoffs=/)
    await expect(input).toHaveClass(/is-danger/)
  })

  test('closes the typed travel time once there\'s no room for it', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?isoPlace=${PLACE}&isoCutoffs=10,15,30,45,60,100,120`)
    await panel(page).getByRole('button', { name: 'Add a travel time' }).click({ timeout: 15000 })
    await expect(panel(page).getByLabel('Travel time to add')).toBeVisible()
    await panel(page).getByRole('button', { name: '90 minutes' }).click()
    await expect(panel(page).getByLabel('Travel time to add')).toHaveCount(0)
  })

  test('says when nothing is reachable', async ({ page }) => {
    await page.route('**/routing/isochrone?**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        type: 'FeatureCollection',
        features: [{ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [] }, properties: { contour: 15, time: 900 } }],
      }),
    }))
    await page.goto(`/tne?isoPlace=${PLACE}&isoCutoffs=15`)
    await expect(panel(page).getByText('Nothing reachable within these settings.')).toBeVisible({ timeout: 15000 })
    await expect(panel(page).getByRole('button', { name: 'Zoom to access extent' })).toBeDisabled()
  })

  test('covers the results while a slow request runs; cancel, then retry', async ({ page }) => {
    const { status, body } = isochroneRecording('leaving-from')
    let slow = true
    await page.route('**/routing/isochrone?**', async (route) => {
      if (slow) {
        await new Promise(resolve => setTimeout(resolve, 4000))
      }
      await route.fulfill({ status, contentType: 'application/json', body }).catch(() => {})
    })
    await page.goto(`/tne?isoPlace=${PLACE}`)
    const overlay = panel(page).locator('.cat-loading')
    await expect(overlay).toBeVisible({ timeout: 15000 })
    // Settings stay clickable under a running request.
    await expect(panel(page).getByRole('button', { name: '60 minutes' })).toBeEnabled()
    await overlay.locator('.cat-loading-background').click({ position: { x: 5, y: 5 } })
    await expect(overlay).toHaveCount(0)
    await expect(panel(page).getByText('Calculation cancelled.')).toBeVisible()
    await expect(panel(page).getByRole('button', { name: 'Zoom to access extent' })).toBeDisabled()
    slow = false
    await panel(page).getByRole('button', { name: 'Retry' }).click()
    await expect(panel(page).getByRole('button', { name: 'Zoom to access extent' })).toBeEnabled()
    await expect(panel(page).getByText('Calculation cancelled.')).toHaveCount(0)
  })

  test('shows the whole calendar when the date picker opens', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?isoPlace=${PLACE}`)
    await panel(page).getByRole('button', { name: /Choose date/ }).click({ timeout: 15000 })
    const calendar = panel(page).getByRole('dialog', { name: 'Choose date' })
    await expect(calendar).toBeVisible()
    // Not clipped by the panel's scrolling body: its last row is on screen.
    await expect(calendar.getByRole('row').last()).toBeInViewport()
    const body = panel(page).locator('.message-body')
    await expect(body).toHaveCSS('overflow-y', 'visible')
    await page.keyboard.press('Escape')
    await expect(body).toHaveCSS('overflow-y', 'auto')
  })

  test('shows the time in use again when the time is cleared', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?isoPlace=${PLACE}&isoTime=09:15`)
    const time = panel(page).locator('input[type="time"]')
    await expect(time).toHaveValue('09:15', { timeout: 15000 })
    await time.fill('')
    await time.blur()
    await expect(time).toHaveValue('09:15')
  })

  test('shows the router error', async ({ page }) => {
    await routeIsochrone(page, 'bad-date')
    await page.goto(`/tne?isoPlace=${PLACE}&isoDate=2026-10-27`)
    await expect(panel(page).getByText(/Could not run the access analysis/)).toBeVisible({ timeout: 15000 })
  })

  test('closes once confirmed, clearing the URL', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?isoPlace=${PLACE}&isoCutoffs=10,20`)
    await expect(panel(page)).toBeVisible({ timeout: 15000 })
    const confirm = page.getByRole('dialog', { name: 'Clear the access analysis?' })
    // Cancel leaves it as it was.
    await panel(page).getByRole('button', { name: 'Dismiss message' }).click()
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(confirm).toBeHidden()
    await expect(panel(page)).toBeVisible()
    await expect(page).toHaveURL(/isoPlace=.*isoCutoffs=10(%2C|,)20/)
    await panel(page).getByRole('button', { name: 'Dismiss message' }).click()
    await confirm.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(panel(page)).toHaveCount(0)
    await expect(page).not.toHaveURL(/isoPlace|isoCutoffs/)
  })

  test('opens from the map\'s right-click menu', async ({ page }) => {
    const requests = await routeIsochrone(page, 'arriving-at')
    await page.goto('/tne')
    await expect(page.getByText('Transit Network Explorer')).toBeVisible({ timeout: 15000 })
    // The current query's map, the first pane; a comparison adds a second.
    const canvas = page.locator('.cal-map-pane').first().locator('canvas.maplibregl-canvas')
    await expect(canvas).toBeVisible()
    const box = (await canvas.boundingBox())!
    // Right of the query panel, left of the sidebar.
    await canvas.click({ button: 'right', position: { x: box.width * 0.55, y: box.height * 0.5 } })
    await expect(page.locator('.cal-isochrone-menu-popup .dropdown-item')).toHaveCount(2)
    await page.getByRole('menuitem', { name: 'Access analysis to here' }).click()
    await expect(panel(page)).toBeVisible()
    await expect(page).toHaveURL(/isoPlace=.*isoArriveBy=true|isoArriveBy=true.*isoPlace=/)
    await expect.poll(() => requests.at(-1)?.searchParams.has('toPlace')).toBe(true)
  })
})

// Before a query, the Map tab's clicks set the place (mapInteraction.ts):
// reached from the home page, or by closing the Query panel.
test.describe('Access analysis from the map, before a query', () => {
  const map = (page: Page) => page.locator('.cal-map-pane').first().locator('canvas.maplibregl-canvas')
  const hint = (page: Page) => page.locator('.cal-map-place-hint')
  const isoPlace = (page: Page) => new URL(page.url()).searchParams.get('isoPlace')

  test('opens on the map from the home page, where clicks set and move the place', async ({ page }) => {
    const requests = await routeIsochrone(page, 'leaving-from')
    await page.goto('/')
    await page.getByRole('link', { name: 'Start an Access Analysis' }).click()
    await expect(hint(page)).toBeVisible({ timeout: 15000 })
    await expect(page.locator('.cal-query')).toHaveCount(0)
    // Read once and dropped.
    await expect(page).not.toHaveURL(/start=/)
    const box = (await map(page).boundingBox())!
    await map(page).click({ position: { x: box.width * 0.3, y: box.height * 0.5 } })
    await expect(panel(page)).toBeVisible()
    await expect(hint(page)).toHaveCount(0)
    await expect.poll(() => requests.length).toBeGreaterThan(0)
    // The URL can follow the panel by a moment.
    await expect(page).toHaveURL(/isoPlace=/)
    const first = isoPlace(page)
    await map(page).click({ position: { x: box.width * 0.4, y: box.height * 0.6 } })
    await expect.poll(() => isoPlace(page)).not.toBe(first)
  })

  test('closes the Query panel for the map, by its close button or the rail', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await page.goto('/tne')
    await expect(page.getByText('Transit Network Explorer')).toBeVisible({ timeout: 15000 })
    await page.getByRole('button', { name: 'Close the Query panel' }).click()
    await expect(page.locator('.cal-query')).toHaveCount(0)
    await expect(hint(page)).toBeVisible()
    // The Map tab is open before a query; Query reopens the panel, and
    // closes it again.
    const rail = page.getByRole('button', { name: 'Query', exact: true })
    await rail.click()
    await expect(hint(page)).toHaveCount(0)
    await rail.click()
    await expect(hint(page)).toBeVisible()
  })

  test('hides the query area off the Query tab, and keeps it for when the panel opens again', async ({ page }) => {
    const mapLegend = page.locator('.cal-map-pane').first().locator('.cal-map-legend')
    await page.goto(`/tne?bbox=${PORTLAND_BBOX}`)
    await expect(page.getByText('Transit Network Explorer')).toBeVisible({ timeout: 15000 })
    await expect(mapLegend).toContainText('Bounding Box for Query')
    await expect(mapLegend).toContainText('SW Bounding Box Corner')
    await page.getByRole('button', { name: 'Close the Query panel' }).click()
    await expect(hint(page)).toBeVisible()
    await expect(mapLegend).not.toContainText('Bounding Box for Query')
    await expect(page).toHaveURL(new RegExp(`bbox=${PORTLAND_BBOX.replaceAll(',', '(,|%2C)')}`))
    await page.getByRole('button', { name: 'Query', exact: true }).click()
    await expect(mapLegend).toContainText('Bounding Box for Query')
  })

  test('starts from the map\'s center by keyboard', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await page.goto('/tne')
    await expect(page.getByText('Transit Network Explorer')).toBeVisible({ timeout: 15000 })
    await page.getByRole('button', { name: 'Close the Query panel' }).click()
    const center = hint(page).getByRole('button', { name: 'Access analysis from map center' })
    await center.focus()
    await page.keyboard.press('Enter')
    await expect(panel(page)).toBeVisible()
    await expect(page).toHaveURL(/isoPlace=/)
  })

  test('leaves clicks to stops and routes once a query has run', async ({ page }) => {
    test.setTimeout(180000)
    await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?bbox=${PORTLAND_BBOX}`)
    await expect(page.getByText('Transit Network Explorer')).toBeVisible({ timeout: 30000 })
    await page.getByRole('button', { name: 'Run Browse Query' }).click()
    await expect(page.getByText('Browsing query data loaded successfully')).toBeVisible({ timeout: 120000 })
    // A run opens the Map tab.
    await expect(page.locator('.cal-query')).toHaveCount(0)
    await expect(hint(page)).toHaveCount(0)
    const box = (await map(page).boundingBox())!
    await map(page).click({ position: { x: box.width * 0.3, y: box.height * 0.5 } })
    // Longer than a place pick waits for a double-click.
    await page.waitForTimeout(800)
    await expect(panel(page)).toHaveCount(0)
    expect(isoPlace(page)).toBeNull()
  })
})
