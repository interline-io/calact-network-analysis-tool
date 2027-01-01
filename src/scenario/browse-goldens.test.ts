import { describe, it, expect, beforeAll } from 'vitest'
import {
  runScenarioFetcher,
  applyScenarioResultFilter,
  getSelectedDateRange,
  type ScenarioConfig,
  type ScenarioFilterResult,
} from '~~/src/scenario'
import { routeHeadways } from './route-headway'
import { stopVisits } from './stop-visits'
import { RouteDepartureIndex } from '~~/src/tl/departure-cache'
import type { RouteGql } from '~~/src/tl'
import {
  apiFetch,
  BasicGraphQLClient,
  parseBbox,
  parseDate,
  SCENARIO_DEFAULTS,
} from '~~/src/core'

// The browse flow's values, pinned against the fixture tlserver — the trips and
// visits behind the Report tab's columns.
//
// Browse is the default flow and its numbers had no live coverage: every test
// under src/scenario except the census and buffer ones drives pure functions
// over hand-written data. The phases underneath it — departures, stops, routes,
// and the calendar-date handling all three share — are also the ones most
// heavily reworked, so this is where an unintended change would show up
// without any existing test noticing.
//
// Recorded on this implementation so a branch that reworks those phases can be
// checked against it. Needs the fixture services:
// `./docker/reset-test-services.sh`. Ungated, like scenario-census.test.ts.

function noopController (): ReadableStreamDefaultController {
  return {
    enqueue () {},
    close () {},
    error () {},
    get desiredSize () { return 1 },
  } as unknown as ReadableStreamDefaultController
}

// Same bbox and week as the WSDOT goldens, so all three reports are pinned
// over identical input.
const config: ScenarioConfig = {
  ...SCENARIO_DEFAULTS,
  reportName: 'browse-goldens',
  bbox: parseBbox('-122.69075,45.51358,-122.66809,45.53306'),
  startDate: parseDate('2025-11-17'),
  endDate: parseDate('2025-11-23'),
  // Demographics are pinned by scenario-census.test.ts; this is about service.
  includeCensus: false,
  stopBufferRadius: 0,
}

let filtered: ScenarioFilterResult
// The same data with duplicate routes shown.
let duplicatesShown: ScenarioFilterResult
let dates: Date[]

beforeAll(async () => {
  const client = new BasicGraphQLClient(
    (process.env.TRANSITLAND_API_BASE || 'http://localhost:28080') + '/query',
    apiFetch(''),
  )
  const data = await runScenarioFetcher(noopController(), config, client)
  filtered = applyScenarioResultFilter(data, config, {})
  duplicatesShown = applyScenarioResultFilter(data, config, { hideDuplicateRoutes: false })
  dates = getSelectedDateRange(config)
}, 300000)

// Departures per day, per direction, for one route — the shape the headway and
// trips-per-day columns are computed from. The index is what the report builds
// once and reuses; without it every route reads as having no service.
function dailyCounts (routeId: string): { dir0: number[], dir1: number[] } {
  const route = filtered.routes.find(r => r.route_id === routeId)!
  const index = RouteDepartureIndex.fromCache(filtered.stopDepartureCache)
  const departures = routeHeadways(route, dates, '00:00:00', '24:00:00', index)
  return {
    dir0: departures.dir0.map(day => day.length),
    dir1: departures.dir1.map(day => day.length),
  }
}

// Recorded from this implementation against the fixture dumps. They move when
// the dumps are rebuilt; re-record deliberately, by reading what changed in
// the feeds, rather than pasting what a run printed.
//
// Hiding duplicate routes (on by default) takes out one route and one stop
// here: Columbia County Rider's route 1 is in both its own feed and Tillamook's,
// running the same trips, and Tillamook's duplicate goes with the one stop in the
// area that only it serves. With duplicates shown the routes and stops are one
// higher each.
const GOLDEN_COUNTS = { routes: 55, stops: 176, agencies: 10, dates: 7 }
const GOLDEN_HIDDEN = [{
  route: 'Columbia County Rider 1 from f-c20-tillamook~or~us',
  kept: ['Columbia County Rider 1 from f-c20-columbiacountyrider'],
}]

// A route by agency, name and feed, which stay put when the dumps are rebuilt.
function routeName (route: Pick<RouteGql, 'agency' | 'route_short_name' | 'feed_version'>): string {
  return `${route.agency.agency_name} ${route.route_short_name} from ${route.feed_version.feed.onestop_id}`
}

// Departures per service day for the three busiest routes, Monday through
// Sunday, each night's trips past midnight included. The weekday/weekend
// structure is visible in the numbers, so a date range that slipped by a day —
// the failure this codebase has already had twice — moves them rather than
// merely changing a total.
const GOLDEN_ROUTES: Record<string, { dir0: number[], dir1: number[] }> = {
  2: {
    dir0: [95, 95, 95, 95, 95, 88, 88],
    dir1: [95, 95, 95, 95, 95, 88, 88],
  },
  6: {
    dir0: [79, 79, 79, 79, 79, 61, 61],
    dir1: [75, 75, 75, 75, 75, 61, 61],
  },
  14: {
    dir0: [74, 74, 74, 74, 74, 64, 64],
    dir1: [73, 73, 73, 73, 73, 64, 64],
  },
}

describe('browse goldens (integration)', () => {
  it('fetches the pinned routes, stops and agencies', () => {
    expect({
      routes: filtered.routes.length,
      stops: filtered.stops.length,
      agencies: filtered.agencies.length,
      dates: dates.length,
    }).toEqual(GOLDEN_COUNTS)
  })

  it('collapses the pinned duplicate routes, and only those', () => {
    const byId = new Map(filtered.routes.map(r => [r.id, r]))
    expect(filtered.hiddenDuplicateRoutes.map(d => ({
      route: routeName(d.route),
      kept: d.keptRouteIds.map(id => routeName(byId.get(id)!)),
    }))).toEqual(GOLDEN_HIDDEN)
    expect({
      routes: duplicatesShown.routes.length,
      stops: duplicatesShown.stops.length,
      agencies: duplicatesShown.agencies.length,
    }).toEqual({ routes: GOLDEN_COUNTS.routes + 1, stops: GOLDEN_COUNTS.stops + 1, agencies: GOLDEN_COUNTS.agencies })
    expect(duplicatesShown.hiddenDuplicateRoutes).toEqual([])
  })

  it('computes the pinned departures per day for the busiest routes', () => {
    for (const [routeId, expected] of Object.entries(GOLDEN_ROUTES)) {
      expect(dailyCounts(routeId), `route ${routeId}`).toEqual(expected)
    }
  })

  it('computes the pinned stop visit summary', () => {
    const stop = filtered.stops.find(s => s.stop_id === '7594')
    expect(stop, 'stop 7594 missing from the browse result').toBeDefined()
    const visits = stopVisits(
      stop!, undefined, dates, '00:00:00', '24:00:00', filtered.stopDepartureCache,
    )
    expect(visits.total.visit_count).toBe(1770)
    // Weekdays and weekend days differ, so a range that slipped a day shows up
    // here as well as in the per-route arrays.
    expect(visits.monday.visit_count).toBe(260)
    expect(visits.tuesday.visit_count).toBe(260)
    expect(visits.saturday.visit_count).toBe(235)
  })

  it('shows late service in a window across midnight, up to the last date', () => {
    // Sunday's trips after midnight leave on the Monday after the query's range.
    const visitsIn = (start: string, end: string, day: Date) => filtered.stops.reduce(
      (sum, s) => sum + stopVisits(s, undefined, [day], start, end, filtered.stopDepartureCache).total.visit_count, 0)
    const sunday = dates.at(-1)!
    const beforeMidnight = visitsIn('23:00:00', '23:59:59', sunday)
    const across = visitsIn('23:00:00', '01:00:00', sunday)
    expect(beforeMidnight).toBeGreaterThan(0)
    expect(across).toBeGreaterThan(beforeMidnight)
  })

  it('keeps every route and stop the filter returned addressable', () => {
    // Holds for any fixture: the report indexes departures by route and stop,
    // so an entity the filter surfaces without an id is a row the UI cannot
    // draw.
    expect(filtered.routes.every(r => r.route_id)).toBe(true)
    expect(filtered.stops.every(s => s.stop_id)).toBe(true)
  })
})
