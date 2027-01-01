import { describe, it, expect } from 'vitest'
import { StopDepartureCache, RouteDepartureIndex } from '../../tl/departure-cache'
import { describeRowDays, subjectTrips, tripTableColumns, tripTableRows, tripTimeLabel } from './subject-trips'

// 2026-10-19 is a Monday.
const SUN_BEFORE = '2026-10-18'
const MON = '2026-10-19'
const TUE = '2026-10-20'
const WED = '2026-10-21'
const SAT = '2026-10-24'
const SUN = '2026-10-25'

function day (s: string): Date {
  return new Date(`${s}T00:00:00`)
}

function hms (h: number, m = 0): number {
  return h * 3600 + m * 60
}

// stopId, date, departure, tripId, directionId, routeId
type Dep = [number, string, number, number, number, number]

function cacheOf (deps: Dep[]): StopDepartureCache {
  const cache = new StopDepartureCache()
  for (const [stopId, date, time, tripId, dir, routeId] of deps) {
    cache.addFromWire(stopId, date, time, tripId, dir, routeId)
  }
  return cache
}

describe('subjectTrips', () => {
  it('counts a stop\'s in-window visits as the Stops report does, one row per repeated trip', () => {
    const cache = cacheOf([
      [1, MON, hms(7), 100, 0, 10],
      [1, TUE, hms(7), 100, 0, 10],
      [1, MON, hms(8), 101, 1, 11],
      // Out of the window.
      [1, MON, hms(22), 102, 0, 10],
      // Another stop.
      [2, MON, hms(7), 200, 0, 10],
    ])
    const r = subjectTrips({ kind: 'stop', stopId: 1 }, {
      dates: [day(MON), day(TUE)],
      startTime: hms(6),
      endTime: hms(10),
      stopDepartureCache: cache,
    })
    expect(r.count).toBe(3)
    expect(r.dateCount).toBe(2)
    expect(r.averagePerHour).toBeCloseTo(3 / (4 * 2))
    expect(r.firstTime).toBe(hms(7))
    expect(r.lastTime).toBe(hms(8))
    expect(r.routeCounts).toEqual([{ routeId: 10, count: 2 }, { routeId: 11, count: 1 }])
    expect(r.rows.map(row => [row.tripId, row.dates])).toEqual([
      [100, [MON, TUE]],
      [101, [MON]],
    ])
  })

  it('includes window boundaries, as stopVisits does', () => {
    const cache = cacheOf([
      [1, MON, hms(6), 100, 0, 10],
      [1, MON, hms(10), 101, 0, 10],
    ])
    const r = subjectTrips({ kind: 'stop', stopId: 1 }, {
      dates: [day(MON)],
      startTime: hms(6),
      endTime: hms(10),
      stopDepartureCache: cache,
    })
    expect(r.count).toBe(2)
  })

  it('lists a stop\'s visits after midnight on their own service date', () => {
    const cache = cacheOf([
      // Sunday's trip, which leaves at 12:30 AM on Monday.
      [1, SUN_BEFORE, hms(24, 30), 100, 0, 10],
      [1, MON, hms(23, 30), 101, 0, 10],
      // Monday's trip, which leaves at 12:30 AM on Tuesday.
      [1, MON, hms(24, 30), 100, 0, 10],
      [1, TUE, hms(7), 102, 0, 10],
    ])
    const visits = (startTime: number, endTime: number) => subjectTrips({ kind: 'stop', stopId: 1 }, {
      dates: [day(MON)], startTime, endTime, stopDepartureCache: cache,
    }).rows.map(row => [row.tripId, row.time, row.dates])
    expect(visits(0, hms(24))).toEqual([[101, hms(23, 30), [MON]], [100, hms(24, 30), [MON]]])
    expect(visits(hms(23), hms(25))).toEqual([[101, hms(23, 30), [MON]], [100, hms(24, 30), [MON]]])
    expect(visits(0, hms(1))).toEqual([[100, hms(24, 30), [MON]]])
  })

  it('pools a cluster\'s member stops, keeping each visit to its stop', () => {
    const cache = cacheOf([
      [1, MON, hms(7), 100, 0, 10],
      [2, MON, hms(7, 5), 200, 0, 20],
      [3, MON, hms(7, 10), 300, 0, 30],
    ])
    const r = subjectTrips({ kind: 'cluster', clusterId: 'c1', stopIds: [1, 2] }, {
      dates: [day(MON)],
      startTime: 0,
      endTime: hms(24),
      stopDepartureCache: cache,
    })
    expect(r.count).toBe(2)
    expect(r.rows.map(row => [row.stopId, row.routeId])).toEqual([[1, 10], [2, 20]])
  })

  it('counts a route\'s trips by any in-window departure, timed at the first and last in-area stops', () => {
    const cache = cacheOf([
      // Trip 100 starts before the window and reaches stop 2 inside it.
      [1, MON, hms(5, 50), 100, 0, 10],
      [2, MON, hms(6, 10), 100, 0, 10],
      // Trip 101 runs entirely after the window.
      [1, MON, hms(11), 101, 0, 10],
      // Trip 102 runs the other way.
      [2, MON, hms(7), 102, 1, 10],
      [1, MON, hms(7, 20), 102, 1, 10],
    ])
    const r = subjectTrips({ kind: 'route', routeId: 10 }, {
      dates: [day(MON)],
      startTime: hms(6),
      endTime: hms(10),
      stopDepartureCache: cache,
      routeIndex: RouteDepartureIndex.fromCache(cache),
    })
    expect(r.count).toBe(2)
    expect(r.rows.map(row => [row.tripId, row.stopId, row.time, row.directionId, row.lastStopId, row.lastTime])).toEqual([
      [100, 1, hms(5, 50), 0, 2, hms(6, 10)],
      [102, 2, hms(7), 1, 1, hms(7, 20)],
    ])
  })
})

describe('describeRowDays', () => {
  const week = ['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', SAT, SUN]

  it('names every day', () => {
    expect(describeRowDays(week, week)).toBe('Every day')
  })

  it('names a run of weekdays as a range', () => {
    expect(describeRowDays(week.slice(0, 5), week)).toBe('Mon–Fri')
  })

  it('names two days apart from a range', () => {
    expect(describeRowDays([SAT, SUN], week)).toBe('Sat, Sun')
    expect(describeRowDays([MON, TUE, SUN], week)).toBe('Mon, Tue, Sun')
  })

  it('counts dates when the row misses some of its weekdays', () => {
    const twoWeeks = [...week, '2026-10-26']
    expect(describeRowDays([MON], twoWeeks)).toBe('1 of 8 days')
  })

  it('names the weekdays of a weekday-scoped range rather than every day', () => {
    const weekdays = week.slice(0, 5)
    expect(describeRowDays(weekdays, weekdays)).toBe('Mon–Fri')
  })
})

describe('tripTableRows', () => {
  it('writes each row as a full CSV record, blank where details have not loaded', () => {
    const rows = tripTableRows([
      { key: 'a', tripId: 100, routeId: 10, directionId: 1, stopId: 1, time: hms(7, 35), dates: [MON, TUE] },
      { key: 'b', tripId: 101, routeId: 10, directionId: 0, stopId: 1, time: hms(8), dates: [MON] },
    ], {
      routes: new Map([[10, { route_id: 'R10', route_short_name: '10', route_long_name: 'Tenth', agency_name: 'TriMet' }]]),
      stops: new Map([[1, { stop_id: 'S1', stop_name: 'Main & 1st' }]]),
      tripDetails: new Map([[100, { id: 100, tripId: 't100', headsign: 'Downtown', stopHeadsigns: new Map(), startTime: hms(7), endTime: hms(8, 5), stopCount: 30, stopTimes: [] }]]),
      describedDates: [MON, TUE],
    })
    expect(rows[0]).toEqual({
      time: '07:35:00',
      stop_id: 'S1',
      stop_name: 'Main & 1st',
      route_id: 'R10',
      route_short_name: '10',
      route_long_name: 'Tenth',
      route_color: '',
      route_text_color: '',
      agency_name: 'TriMet',
      headsign: 'Downtown',
      direction_id: 1,
      trip_id: 't100',
      trip_start: '07:00:00',
      trip_end: '08:05:00',
      stop_count: 30,
      days: 'Mon, Tue',
      dates: `${MON} ${TUE}`,
    })
    expect(rows[1]).toMatchObject({ headsign: '', trip_id: '', trip_start: '', stop_count: '', days: 'Mon' })
    expect(rows[0]).not.toHaveProperty('area_end')
  })
})

describe('subjectTrips for a route', () => {
  it('lists a trip across midnight as one run per service day', () => {
    const cache = cacheOf([
      // The run before the range, whose end falls on Monday.
      [3, MON, hms(24, 2), 100, 0, 10],
      [1, MON, hms(23, 53), 100, 0, 10],
      [3, TUE, hms(24, 2), 100, 0, 10],
      [1, TUE, hms(23, 53), 100, 0, 10],
      [3, WED, hms(24, 2), 100, 0, 10],
    ])
    const r = subjectTrips({ kind: 'route', routeId: 10 }, {
      dates: [day(MON), day(TUE)],
      startTime: 0,
      endTime: hms(24),
      stopDepartureCache: cache,
      routeIndex: RouteDepartureIndex.fromCache(cache),
    })
    expect(r.rows.map(row => [row.time, row.lastTime, row.dates])).toEqual([
      [hms(23, 53), hms(24, 2), [MON, TUE]],
    ])
  })
})

describe('subjectTrips with excluded trips', () => {
  const cache = cacheOf([
    // Counted: in the window on Monday.
    [1, MON, hms(7), 100, 0, 10],
    // Outside the 06:00-10:00 window.
    [1, MON, hms(11), 101, 0, 10],
    // On Saturday, outside the selected weekdays.
    [1, SAT, hms(7), 102, 0, 10],
  ])
  const opts = {
    dates: [day(MON)],
    startTime: hms(6),
    endTime: hms(10),
    stopDepartureCache: cache,
    routeIndex: RouteDepartureIndex.fromCache(cache),
    excludedDates: [day(SAT)],
  }

  it('leaves them out unless asked', () => {
    const r = subjectTrips({ kind: 'route', routeId: 10 }, opts)
    expect(r.rows.map(row => row.tripId)).toEqual([100])
  })

  it('lists them with why, without counting them', () => {
    const r = subjectTrips({ kind: 'route', routeId: 10 }, { ...opts, includeExcluded: true })
    expect(r.count).toBe(1)
    expect(r.firstTime).toBe(hms(7))
    expect(r.lastTime).toBe(hms(7))
    expect(r.rows.map(row => [row.tripId, row.excluded, row.dates])).toEqual([
      [100, undefined, [MON]],
      [102, 'weekday', [SAT]],
      [101, 'time', [MON]],
    ])
  })

  it('gives every table row the reason column, so the CSV has it', () => {
    const r = subjectTrips({ kind: 'route', routeId: 10 }, { ...opts, includeExcluded: true })
    const rows = tripTableRows(r.rows, { routes: new Map(), stops: new Map(), tripDetails: new Map(), describedDates: [MON, SAT], includeExcluded: true })
    expect(rows.map(row => row.excluded)).toEqual(['', 'Not a selected weekday', 'Outside time window'])
    expect(tripTableColumns('route', true, true).map(c => c.key).at(-1)).toBe('excluded')
  })
})

describe('tripTableRows for a route', () => {
  it('adds each trip\'s last in-area departure and stop', () => {
    const [row] = tripTableRows([
      { key: 'a', tripId: 100, routeId: 10, directionId: 0, stopId: 1, time: hms(7), lastStopId: 2, lastTime: hms(7, 40), dates: [MON] },
    ], {
      routes: new Map(),
      stops: new Map([[1, { stop_id: 'S1' }], [2, { stop_id: 'S2', stop_name: 'Transit Center' }]]),
      tripDetails: new Map(),
      describedDates: [MON],
    })
    expect(row).toMatchObject({ time: '07:00:00', area_end: '07:40:00', area_end_stop_id: 'S2', area_end_stop_name: 'Transit Center' })
  })
})

describe('tripTableColumns', () => {
  it('adds a Stop column for a cluster and Days for more than one date', () => {
    expect(tripTableColumns('cluster', true).map(c => c.key)).toEqual(
      ['time', 'stop_name', 'route_short_name', 'headsign', 'trip_start', 'stop_count', 'days'],
    )
    expect(tripTableColumns('stop', false).map(c => c.key)).toEqual(
      ['time', 'route_short_name', 'headsign', 'trip_start', 'stop_count'],
    )
  })

  it('adds Last in Area for a route', () => {
    expect(tripTableColumns('route', false).map(c => c.key)).toEqual(
      ['time', 'route_short_name', 'headsign', 'area_end', 'trip_start', 'stop_count'],
    )
  })
})

describe('tripTimeLabel', () => {
  it('drops the seconds and keeps after-midnight hours', () => {
    expect(tripTimeLabel('07:35:00')).toBe('07:35')
    expect(tripTimeLabel('25:10:00')).toBe('25:10')
  })

  it('is blank for a missing time', () => {
    expect(tripTimeLabel(undefined)).toBe('')
    expect(tripTimeLabel('')).toBe('')
  })
})
