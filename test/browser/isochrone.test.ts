import { readFileSync } from 'node:fs'
import { test, expect, type Download, type Page, type Route } from '@playwright/test'
import { isochroneRecording } from '../isochrone-recordings'
import { PORTLAND_BBOX } from './helpers'

// Access analysis (#486). It runs only against a loaded browse query, so
// each test runs one on the local tlserver test database. tlrouter can't run
// in the test stack, so its one endpoint answers with responses recorded from
// the real router (scripts/record-isochrone-fixtures.ts).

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

// Opens /tne on downtown Portland with `params` (an access analysis's, say)
// and runs the browse query. Resolves to the query's start date, which the
// run pins into the URL.
async function runQuery (page: Page, params = ''): Promise<string> {
  await page.goto(`/tne?bbox=${PORTLAND_BBOX}${params ? `&${params}` : ''}`)
  await expect(page.getByText('Transit Network Explorer')).toBeVisible({ timeout: 30000 })
  await page.getByRole('button', { name: 'Run Browse Query' }).click()
  await expect(page.getByText('Browsing query data loaded successfully')).toBeVisible({ timeout: 120000 })
  await expect(page).toHaveURL(/startDate=/)
  return new URL(page.url()).searchParams.get('startDate')!
}

const panel = (page: Page) => page.locator('.cal-access-panel')
const legend = (page: Page) => page.locator('.cal-map-pane').first().locator('.cal-map-legend')
const map = (page: Page) => page.locator('.cal-map-pane').first().locator('canvas.maplibregl-canvas')
const menu = (page: Page) => page.locator('.cal-access-menu-popup')

// Each test runs a browse query first.
test.describe.configure({ timeout: 150000 })

test.describe('Access analysis panel', () => {
  test('opens from a link once its query has run, against the query\'s start date', async ({ page }) => {
    const requests = await routeIsochrone(page, 'leaving-from')
    await page.goto(`/tne?bbox=${PORTLAND_BBOX}&isoPlace=${PLACE}`)
    await expect(page.getByText('Transit Network Explorer')).toBeVisible({ timeout: 30000 })
    // Nothing to run against yet.
    await expect(panel(page)).toHaveCount(0)
    expect(requests).toHaveLength(0)
    const startDate = await runQuery(page, `isoPlace=${PLACE}`)
    // Coordinates go in the place box, not the heading.
    await expect(panel(page).getByLabel('Latitude, longitude')).toHaveValue(PLACE)
    await expect(panel(page)).not.toContainText('Access analysis: 45')
    // The date is the query's, shown and not chosen.
    const date = panel(page).getByLabel('Date, the browse query\'s start date')
    await expect(date).toHaveValue(startDate)
    await expect(date).toHaveAttribute('readonly', '')
    // The bands arrived; the travel time buttons key them, darkest first.
    await expect(panel(page).getByRole('button', { name: 'Zoom to access extent' })).toBeEnabled()
    await expect(panel(page).getByRole('button', { name: '15 minutes' })).toHaveCSS('background-color', 'rgb(0, 68, 27)')
    // The legend steps aside for the panel; opened, it keys the place.
    await expect(legend(page).getByText('Origin point')).toBeHidden()
    await legend(page).getByRole('button', { name: 'Legend' }).click()
    await expect(legend(page).getByText('Origin point')).toBeVisible()
    const q = requests.at(-1)!.searchParams
    expect(q.get('fromPlace')).toBe(PLACE)
    expect(q.get('date')).toBe(startDate)
    expect(q.getAll('cutoff')).toEqual(['15m', '30m', '45m'])
    expect(q.get('ignoreRealtimeUpdates')).toBe('true')
    expect(q.has('walkingSpeed')).toBe(false)
  })

  test('settings change the request and the URL', async ({ page }) => {
    const requests = await routeIsochrone(page, 'leaving-from')
    await runQuery(page, `isoPlace=${PLACE}`)
    await expect(panel(page).getByRole('button', { name: 'Zoom to access extent' })).toBeEnabled({ timeout: 15000 })
    // Open the legend, which steps aside for the panel, to read its place key.
    await legend(page).getByRole('button', { name: 'Legend' }).click()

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
    const startDate = await runQuery(page, `isoPlace=${PLACE}`)
    const actions = panel(page).locator('.cal-access-actions')
    await expect(actions.getByRole('button', { name: 'Zoom to access extent' })).toBeEnabled({ timeout: 15000 })
    const fromPanel = page.waitForEvent('download')
    await actions.getByRole('button', { name: 'GeoJSON' }).click()
    const panelFile = await fromPanel
    expect(panelFile.suggestedFilename()).toBe(`access-analysis-${startDate}-0800.geojson`)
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
    expect(place.properties).toMatchObject({ date: startDate, time: '08:00' })
  })

  test('moves to typed coordinates, and refuses ones that do not parse', async ({ page }) => {
    const requests = await routeIsochrone(page, 'leaving-from')
    await runQuery(page, `isoPlace=${PLACE}`)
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
    await runQuery(page, `isoPlace=${PLACE}`)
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
    await runQuery(page, `isoPlace=${PLACE}&isoCutoffs=10,15,30,45,60,100,120,240`)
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
    await runQuery(page, `isoPlace=${PLACE}&selectedRouteTypes=3`)
    await expect.poll(() => requests.at(-1)?.searchParams.get('mode'), { timeout: 15000 }).toBe('TRANSIT,bus')
    await panel(page).getByRole('button', { name: 'Walk only' }).click()
    await expect.poll(() => requests.at(-1)?.searchParams.get('mode')).toBe('WALK')
    await panel(page).getByRole('button', { name: 'Transit' }).click()
    await expect.poll(() => requests.at(-1)?.searchParams.get('mode')).toBe('TRANSIT,bus')
    await expect(page).not.toHaveURL(/isoMode/)
  })

  test('falls back from a time a clock can\'t show', async ({ page }) => {
    const requests = await routeIsochrone(page, 'leaving-from')
    await runQuery(page, `isoPlace=${PLACE}&isoTime=99:99`)
    await expect(panel(page).locator('input[type="time"]')).toHaveValue('08:00', { timeout: 15000 })
    await expect.poll(() => requests.at(-1)?.searchParams.get('time')).toBe('08:00:00')
  })

  test('shows the time in use again when the time is cleared', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await runQuery(page, `isoPlace=${PLACE}&isoTime=09:15`)
    const time = panel(page).locator('input[type="time"]')
    await expect(time).toHaveValue('09:15', { timeout: 15000 })
    await time.fill('')
    await time.blur()
    await expect(time).toHaveValue('09:15')
  })

  test('keeps flagging unreadable coordinates through other changes', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await runQuery(page, `isoPlace=${PLACE}`)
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
    await runQuery(page, `isoPlace=${PLACE}&isoCutoffs=10,15,30,45,60,100,120`)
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
    await runQuery(page, `isoPlace=${PLACE}&isoCutoffs=15`)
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
    await runQuery(page, `isoPlace=${PLACE}`)
    const overlay = panel(page).locator('.cat-loading')
    await expect(overlay).toBeVisible({ timeout: 15000 })
    // Settings stay clickable under a running request.
    await expect(panel(page).getByRole('button', { name: '60 minutes' })).toBeEnabled()
    // The cover takes a click; its Cancel button takes a key too.
    await panel(page).getByRole('button', { name: 'Cancel', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(overlay).toHaveCount(0)
    await expect(panel(page).getByText('Calculation cancelled.')).toBeVisible()
    await expect(panel(page).getByRole('button', { name: 'Zoom to access extent' })).toBeDisabled()
    slow = false
    await panel(page).getByRole('button', { name: 'Retry' }).click()
    await expect(panel(page).getByRole('button', { name: 'Zoom to access extent' })).toBeEnabled()
    await expect(panel(page).getByText('Calculation cancelled.')).toHaveCount(0)
  })

  test('shows the router error', async ({ page }) => {
    await routeIsochrone(page, 'bad-date')
    await runQuery(page, `isoPlace=${PLACE}`)
    await expect(panel(page).getByText(/Could not run the access analysis/)).toBeVisible({ timeout: 15000 })
  })

  test('closes once confirmed, clearing the URL', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await runQuery(page, `isoPlace=${PLACE}&isoCutoffs=10,20`)
    await expect(panel(page)).toBeVisible({ timeout: 15000 })
    const confirm = page.getByRole('dialog', { name: 'Clear?' })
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
})

test.describe('Starting an access analysis', () => {
  test('is offered by the map\'s right-click menu once a query has loaded, not before', async ({ page }) => {
    const requests = await routeIsochrone(page, 'arriving-at')
    await page.goto(`/tne?bbox=${PORTLAND_BBOX}`)
    await expect(page.getByText('Transit Network Explorer')).toBeVisible({ timeout: 30000 })
    await expect(map(page)).toBeVisible()
    let box = (await map(page).boundingBox())!
    // Right of the query panel.
    await map(page).click({ button: 'right', position: { x: box.width * 0.75, y: box.height * 0.5 } })
    await expect(menu(page)).toHaveCount(0)
    await runQuery(page)
    box = (await map(page).boundingBox())!
    // Left of the sidebar; a run opens the Map tab.
    await map(page).click({ button: 'right', position: { x: box.width * 0.35, y: box.height * 0.5 } })
    await expect(menu(page).locator('.dropdown-item')).toHaveCount(2)
    await page.getByRole('menuitem', { name: 'Access analysis to here' }).click()
    await expect(panel(page)).toBeVisible()
    await expect(page).toHaveURL(/isoPlace=.*isoArriveBy=true|isoArriveBy=true.*isoPlace=/)
    await expect.poll(() => requests.at(-1)?.searchParams.has('toPlace')).toBe(true)
  })

  test('ends with its query: a reset closes it and clears its settings', async ({ page }) => {
    await routeIsochrone(page, 'leaving-from')
    await runQuery(page, `isoPlace=${PLACE}&isoCutoffs=10,20`)
    await expect(panel(page)).toBeVisible({ timeout: 15000 })
    await page.getByRole('button', { name: 'Query', exact: true }).click()
    await page.getByRole('button', { name: 'Reset and start a new query' }).click()
    await expect(panel(page)).toHaveCount(0)
    await expect(page).not.toHaveURL(/isoPlace|isoCutoffs/)
  })
})
