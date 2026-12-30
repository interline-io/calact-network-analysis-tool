// The Stop Clusters report: one row per cluster, counting the stops it holds,
// as many as the cluster membership setting takes. No stop is in two clusters.

import { apportionBuffer, routeTypeNames, type TableColumn } from '../../core'
import type { BufferGeographyIntersection, RouteGql, Stop } from '../../tl'
import type { StopCluster } from '../phases/stop-clusters'
import { buildCensusColumns } from './tables'
import { routeLabel } from './transfers'

// The fewest agencies a cluster needs to stay when the report lists only those
// where several meet, as TNExT's key hubs do.
export const CLUSTER_SEVERAL_AGENCIES = 3

export interface StopClusterCsv {
  id: string
  cluster: string
  near: string
  agencies_count: number
  agencies: string
  stops_count: number
  routes_count: number
  routes_modes: string
  visit_count_total: number
  places: string
  counties: string
  urban_areas: string
  route_names: string
  stop_names: string
  // The cluster's center, for the CSV.
  center_lon?: number
  center_lat?: number
  [key: string]: string | number | null | undefined
}

export function buildStopClusterColumns (allDay: boolean, includeCensus: boolean): TableColumn[] {
  const acrossDays = allDay ? 'across all calendar days' : 'across all calendar days and hours'
  const cols: TableColumn[] = [
    { key: 'cluster', label: 'Cluster', sortable: true, tooltip: 'What most of the member stops\' feeds call the place.' },
    { key: 'transfers', label: 'Transfers', sortable: false },
    { key: 'agencies_count', label: 'Agencies', sortable: true, numeric: true, tooltip: 'Number of distinct agencies meeting at this cluster.' },
    { key: 'stops_count', label: 'Stops', sortable: true, numeric: true, tooltip: 'Number of stops in the cluster, as set under Stop Clustering in the Filter tab.' },
    { key: 'routes_count', label: 'Routes', sortable: true, numeric: true, tooltip: 'Routes serving any of the cluster\'s stops. Not currently filtered by the route, agency, or timeframe filters.' },
    { key: 'visit_count_total', label: 'Total Visits During Time Period', sortable: true, numeric: true, tooltip: `The sum of all visits at the cluster's stops by any route ${acrossDays} included within the current filters. Not currently filtered by the route or agency filters.` },
    { key: 'near', label: 'Near', sortable: true, tooltip: 'A better-known place just outside the cluster, where more feeds agree on its name than on the cluster\'s own.' },
    { key: 'agencies', label: 'Agency Names', sortable: true },
    { key: 'routes_modes', label: 'Modes', sortable: true },
    { key: 'places', label: 'Places', sortable: true, tooltip: 'Census places, such as cities and towns, that the cluster\'s stops are in.' },
    { key: 'counties', label: 'Counties', sortable: true },
    { key: 'urban_areas', label: 'Urban Areas', sortable: true, tooltip: 'Census urban areas that the cluster\'s stops are in. Blank outside them, or where the census dataset has none.' },
  ]
  if (includeCensus) {
    cols.push(...buildCensusColumns(true))
  }
  cols.push(
    { key: 'route_names', label: 'Route Names', sortable: false },
    { key: 'stop_names', label: 'Stop Names', sortable: false },
  )
  return cols
}

// The clusters as report rows, those with the most agencies and then the most
// visits first. Demographics cover the ground within the stop radius of any of
// a cluster's stops, as they were loaded.
export function stopClusterCsv (
  clusters: StopCluster[],
  stopById: Map<number, Stop>,
  routeLookup: Map<number, RouteGql>,
  bufferGeographies?: Map<string, BufferGeographyIntersection[]>,
): StopClusterCsv[] {
  const names = (values: Iterable<string>) => [...new Set(values)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(', ')
  return clusters.map((cluster): StopClusterCsv => {
    const stops = cluster.memberStopIds.map(id => stopById.get(id)).filter(s => !!s)
    const routeStops = stops.flatMap(s => s.route_stops || [])
    const routes = [...new Set(routeStops.map(rs => rs.route_id))].map(id => routeLookup.get(id)).filter(r => !!r)
    const [lon, lat] = stopById.get(cluster.anchorStopId)?.geometry?.coordinates ?? []
    const buffer = bufferGeographies?.get(cluster.id)
    return {
      id: cluster.id,
      cluster: cluster.name,
      near: cluster.nearName ?? '',
      // Counted by id: two feeds can name different agencies the same thing.
      agencies_count: new Set(routeStops.map(rs => rs.agency_id)).size,
      agencies: names(routes.map(r => r.agency.agency_name).filter(Boolean)),
      stops_count: stops.length,
      routes_count: new Set(routeStops.map(rs => rs.route_id)).size,
      routes_modes: names(routes.map(r => routeTypeNames.get(r.route_type) || 'Unknown')),
      visit_count_total: stops.reduce((sum, s) => sum + (s.visits?.total?.visit_count || 0), 0),
      places: (cluster.places?.place ?? []).join('; '),
      counties: (cluster.places?.county ?? []).join('; '),
      urban_areas: (cluster.places?.uac20 ?? []).join('; '),
      route_names: names(routes.map(r => routeLabel(r))),
      stop_names: stops.map(s => s.stop_name ? `${s.stop_name} (${s.stop_id})` : s.stop_id).join('; '),
      center_lon: lon,
      center_lat: lat,
      ...(buffer?.length ? apportionBuffer(buffer).values : {}),
    }
  }).sort((a, b) => b.agencies_count - a.agencies_count || b.visit_count_total - a.visit_count_total || a.cluster.localeCompare(b.cluster))
}
