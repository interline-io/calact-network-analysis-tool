import { gql } from 'graphql-tag'
import { formatGtfsTimeFull, apportionBuffer } from '../core'
import type { BufferGeographyIntersection } from './stop-buffer'
import type { AgencyGql } from './agency'
import { fareReportFields, type FareReportFields, type RouteFareSummary } from './fare'
import type { RouteTripFrequency } from './departure'

//////////
// Routes
//////////

export const routeQuery = gql`
query Routes($ids: [Int!], $where: RouteFilter, $include_geometry: Boolean! = true) {
  routes(limit: 1000, ids: $ids, where: $where) {
    id
    # Routes in different feeds that share it may be copies of one route; the
    # routes phase picks them out for the similar-routes phase to compare.
    onestop_id
    route_id
    route_short_name
    route_long_name
    route_type
    route_color
    route_text_color
    route_sort_order
    route_url
    route_desc
    continuous_pickup
    continuous_drop_off    
    # Skipped by consumers that never draw the route. It is 98% of this
    # query's bytes (49 KB per route on average, 1.4 MB at the tail) and the
    # parsed coordinate arrays cost several times that on the heap.
    geometry @include(if: $include_geometry)
    feed_version {
      sha1
      # When the version's timetable starts: the duplicate route collapse keeps
      # a newer edition over an older copy.
      earliest_calendar_date
      feed {
        onestop_id
      }
    }
    agency {
      id
      agency_id
      agency_name
      agency_email
      agency_url
      agency_timezone
      agency_lang
      agency_phone
      agency_fare_url
    }
  }
}`

// Where and when each trip of some routes starts, on some calendar dates, for
// comparing routes with their copies in other feeds (the similar-routes phase).
// The dates and the service-window fallback are the departures phase's
// (routeTripsQuery), so the comparison sees the trips the views draw.
export const routeTripStartsQuery = gql`
query RouteTripStarts($ids: [Int!], $dates: [Date!], $limit: Int) {
  routes(ids: $ids, limit: $limit) {
    id
    onestop_id
    feed_version {
      feed {
        onestop_id
      }
    }
    agency {
      agency_timezone
    }
    trips(limit: 100000, where: {dates: $dates, use_service_window: true}) {
      id
      service_dates
      # The first stop time, in stop sequence order.
      stop_times(limit: 1) {
        departure_time
        stop {
          id
          geometry
        }
      }
      frequencies {
        start_time
        end_time
        headway_secs
        # The anchor frequencySchedule measures starts from, as in
        # routeTripsQuery.
        trip {
          stop_times(limit: 1) {
            departure_time
          }
        }
      }
    }
  }
}`

export interface RouteTripStartsTrip {
  id: number
  service_dates: string[]
  stop_times: {
    // Null when the feed leaves it blank, as a flex trip serving a location does.
    departure_time: string | null
    stop: { id: number, geometry: GeoJSON.Point }
  }[]
  frequencies?: RouteTripFrequency[]
}

export interface RouteTripStartsRoute {
  id: number
  onestop_id?: string | null
  feed_version: { feed: { onestop_id: string } }
  agency?: { agency_timezone?: string | null } | null
  trips: RouteTripStartsTrip[]
}

export interface RouteGtfs {
  // GTFS properties
  route_id: string
  route_short_name: string
  route_long_name: string
  route_type: number
  route_color?: string
  route_text_color?: string
  route_sort_order?: number
  route_url?: string
  route_desc?: string
  continuous_pickup?: number
  continuous_drop_off?: number
}

export type RouteGql = {
  id: number
  // Absent when the routes phase ran with includeGeometry off.
  geometry?: GeoJSON.MultiLineString
  // Absent from routes fetched by older queries.
  onestop_id?: string | null
  // routeQuery selects every agency field, and the agency CSV exports them.
  agency: AgencyGql
  feed_version: {
    sha1: string
    // YYYY-MM-DD; absent from routes fetched by older queries.
    earliest_calendar_date?: string | null
    feed: {
      onestop_id: string
    }
  }
  __typename?: string // GraphQL compatibility
} & RouteGtfs

export interface RouteDerived {
  [key: string]: any
  marked: boolean
  route_name: string
  agency_name: string
  route_mode: string
  average_frequency?: number
  fastest_frequency?: number
  slowest_frequency?: number
  average_trips_per_day?: number
  average_trips_per_hour?: number
  earliest_trip_start?: number
  earliest_trip_end?: number
  latest_trip_start?: number
  latest_trip_end?: number
  // Issue #368 frequency caveats (set in routeSetDerived).
  frequency_irregular?: boolean
  frequency_directions_differ?: boolean
  // Standard-fare summary from the fares phase (#454); absent until it loads.
  fare?: RouteFareSummary
}

export type RouteCsv = RouteGtfs & {
  id: number
  marked: boolean
  route_name: string
  agency_name: string
  route_mode: string
  average_frequency?: number
  fastest_frequency?: number
  slowest_frequency?: number
  average_trips_per_day?: number
  average_trips_per_hour?: number
  earliest_trip_start?: number
  earliest_trip_end?: number
  latest_trip_start?: number
  latest_trip_end?: number
  earliest_trip_start_time?: string
  earliest_trip_end_time?: string
  latest_trip_start_time?: string
  latest_trip_end_time?: string
  frequency_irregular?: boolean
  frequency_directions_differ?: boolean
} & FareReportFields

// Routes keyed by id. Stops carry only route ids, so consumers join through this.
export function routesById<T extends RouteGql> (routes: T[]): Map<number, T> {
  return new Map(routes.map(route => [route.id, route]))
}

export type Route = RouteGql & RouteDerived

////////////////////
// Route csv
////////////////////

export function routeToRouteCsv (route: Route, bufferGeographies?: BufferGeographyIntersection[]): RouteCsv {
  const row: RouteCsv = {
    id: route.id,
    marked: route.marked,
    average_frequency: route.average_frequency ? Math.round(route.average_frequency) : undefined,
    fastest_frequency: route.fastest_frequency ? Math.round(route.fastest_frequency) : undefined,
    slowest_frequency: route.slowest_frequency ? Math.round(route.slowest_frequency) : undefined,
    average_trips_per_day: route.average_trips_per_day != null ? Math.round(route.average_trips_per_day * 100) / 100 : undefined,
    average_trips_per_hour: route.average_trips_per_hour != null ? Math.round(route.average_trips_per_hour * 100) / 100 : undefined,
    earliest_trip_start: route.earliest_trip_start,
    earliest_trip_end: route.earliest_trip_end,
    latest_trip_start: route.latest_trip_start,
    latest_trip_end: route.latest_trip_end,
    earliest_trip_start_time: formatGtfsTimeFull(route.earliest_trip_start) || undefined,
    earliest_trip_end_time: formatGtfsTimeFull(route.earliest_trip_end) || undefined,
    latest_trip_start_time: formatGtfsTimeFull(route.latest_trip_start) || undefined,
    latest_trip_end_time: formatGtfsTimeFull(route.latest_trip_end) || undefined,
    frequency_irregular: route.frequency_irregular,
    frequency_directions_differ: route.frequency_directions_differ,
    ...fareReportFields(route.fare),
    agency_name: route.agency_name,
    route_mode: route.route_mode,
    route_name: route.route_name,
    // GTFS properties
    route_id: route.route_id,
    route_long_name: route.route_long_name,
    route_short_name: route.route_short_name,
    route_type: route.route_type,
    route_color: route.route_color,
    route_text_color: route.route_text_color,
    route_url: route.route_url,
    route_desc: route.route_desc,
    route_sort_order: route.route_sort_order,
    continuous_drop_off: route.continuous_drop_off,
    continuous_pickup: route.continuous_pickup,
  }
  return bufferGeographies?.length
    ? { ...row, ...apportionBuffer(bufferGeographies).values }
    : row
}
