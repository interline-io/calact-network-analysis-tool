import { parseHMS, type TimeWindow } from '../core'
import type { StopTime } from './departure'
import { isoToOrdinal, ordinalToIso } from './feed-version'

const SECONDS_PER_DAY = 86400

// Compact cache item for stop departures, using flat numeric fields instead of
// nested objects for ~57% memory reduction.
//
// Items are filed under the calendar date the departure falls on, but
// departureTime keeps the feed's own seconds, so an after-midnight departure
// reads 24:00:00 or later rather than being reduced into the day. pickupType is
// the GTFS value, null when the feed omits it; 1 means no pickup available
// (drop-off only), e.g. a loop's return to its terminal.
export class StopTimeCacheItem {
  constructor (
    public readonly departureTime: number,
    public readonly tripId: number,
    public readonly directionId: number,
    public readonly routeId: number,
    public readonly pickupType: number | null = null
  ) {}

  // Convert a GraphQL StopTime response to a compact cache item. The result
  // keeps the feed's raw departure time, which may run past 24:00:00.
  static fromStopTime (st: StopTime): StopTimeCacheItem {
    return new StopTimeCacheItem(
      parseHMS(st.departure_time),
      st.trip.id,
      st.trip.direction_id,
      st.trip.route.id,
      st.pickup_type ?? null
    )
  }
}

// Two-level cache for stop departures: stopId -> calendar date ->
// StopTimeCacheItem[]. The primary structure for departure lookups by stop.
export class StopDepartureCache {
  cache: Map<number, Map<string, StopTimeCacheItem[]>> = new Map()

  get (id: number, date: string): StopTimeCacheItem[] {
    const a = this.cache.get(id) || new Map()
    return a.get(date) || []
  }

  // Visits a stop's departures in a date's time window, by the clock. Each comes
  // with its seconds since that date's midnight, which pass 86400 where the
  // window runs into the next day.
  forEachInWindow (id: number, date: string, { startTime, endTime }: TimeWindow, visit: (st: StopTimeCacheItem, time: number) => void): void {
    for (const st of this.get(id, date)) {
      const time = st.departureTime % SECONDS_PER_DAY
      if (time >= startTime && time <= endTime) {
        visit(st, time)
      }
    }
    if (endTime <= SECONDS_PER_DAY) {
      return
    }
    for (const st of this.get(id, ordinalToIso(isoToOrdinal(date) + 1))) {
      const time = SECONDS_PER_DAY + st.departureTime % SECONDS_PER_DAY
      if (time <= endTime) {
        visit(st, time)
      }
    }
  }

  // False until departures have been loaded. Lets filters tell "no service"
  // apart from "no departure data fetched".
  hasDepartures (): boolean {
    return this.cache.size > 0
  }

  // Add stop times from a GraphQL response, converting to compact form.
  add (id: number, date: string, value: StopTime[]) {
    if (value.length === 0) {
      return
    }
    const a = this.cache.get(id) || new Map()
    const b = a.get(date) || []
    for (const st of value) {
      b.push(StopTimeCacheItem.fromStopTime(st))
    }
    a.set(date, b)
    this.cache.set(id, a)
  }

  // Add a departure straight from wire-format values, skipping the
  // intermediate object. Cheaper for streaming data.
  addFromWire (stopId: number, date: string, departureTime: number, tripId: number, directionId: number, routeId: number, pickupType: number | null = null) {
    const a = this.cache.get(stopId) || new Map()
    const b = a.get(date) || []
    b.push(new StopTimeCacheItem(departureTime, tripId, directionId, routeId, pickupType))
    a.set(date, b)
    this.cache.set(stopId, a)
  }

  hasService (id: number, date: string): boolean {
    const a = this.cache.get(id)
    if (!a) {
      return false
    }
    return (a.get(date) || []).length > 0
  }

  // True when no departures have been loaded at all — distinct from a
  // particular stop having no service.
  isEmpty (): boolean {
    return this.cache.size === 0
  }

  // A copy without some routes' departures, which only the given stops carry:
  // their date maps are filtered, and every other stop's are shared with this
  // cache.
  withoutRoutes (routeIds: ReadonlySet<number>, stopIds: Iterable<number>): StopDepartureCache {
    const ret = new StopDepartureCache()
    ret.cache = new Map(this.cache)
    for (const stopId of stopIds) {
      const dateMap = this.cache.get(stopId)
      if (!dateMap) {
        continue
      }
      const filtered = new Map<string, StopTimeCacheItem[]>()
      for (const [date, items] of dateMap) {
        const keep = items.filter(st => !routeIds.has(st.routeId))
        if (keep.length > 0) {
          filtered.set(date, keep)
        }
      }
      if (filtered.size > 0) {
        ret.cache.set(stopId, filtered)
      } else {
        ret.cache.delete(stopId)
      }
    }
    return ret
  }
}

// Inverted index for route-based departure lookups:
// "routeId|service date" -> stopId -> StopTimeCacheItem[]. Built on demand from a
// StopDepartureCache so its memory cost is only paid when route queries are used.
//
// Filed by service date, unlike the cache: a trip that runs past midnight keeps
// all its departures on the date it belongs to, so one night's run never mixes
// with the next night's.
export class RouteDepartureIndex {
  // Separate caches for each direction
  private cache0: Map<string, Map<number, StopTimeCacheItem[]>> = new Map()
  private cache1: Map<string, Map<number, StopTimeCacheItem[]>> = new Map()

  private constructor () {}

  // Build the index from a StopDepartureCache, iterating all departures once.
  static fromCache (sdCache: StopDepartureCache): RouteDepartureIndex {
    const index = new RouteDepartureIndex()
    for (const [stopId, dateMap] of sdCache.cache.entries()) {
      for (const [date, departures] of dateMap.entries()) {
        // Service dates by how many days before the calendar date they fall.
        const serviceDates = [date]
        for (const st of departures) {
          const days = Math.max(0, Math.floor(st.departureTime / SECONDS_PER_DAY))
          const serviceDate = serviceDates[days] ??= ordinalToIso(isoToOrdinal(date) - days)
          index.add(st.routeId, stopId, serviceDate, st.directionId, st)
        }
      }
    }
    return index
  }

  private add (routeId: number, stopId: number, serviceDate: string, directionId: number, stopTime: StopTimeCacheItem): void {
    const key = `${routeId}|${serviceDate}`
    const cache = directionId ? this.cache1 : this.cache0
    const a = cache.get(key) || new Map()
    const b = a.get(stopId) || []
    b.push(stopTime)
    a.set(stopId, b)
    cache.set(key, a)
  }

  // False when built from an empty StopDepartureCache.
  hasDepartures (): boolean {
    return this.cache0.size > 0 || this.cache1.size > 0
  }

  // All departures for a route on a service date, grouped by stop.
  getRouteDate (routeId: number, dir: number, serviceDate: string): Map<number, StopTimeCacheItem[]> {
    const key = `${routeId}|${serviceDate}`
    const cache = dir ? this.cache1 : this.cache0
    return cache.get(key) || new Map<number, StopTimeCacheItem[]>()
  }
}
