// The Stop Clusters report: its columns, and one row per cluster.

import { routeTypeNames, type TableColumn } from '../../core'
import type { RouteGql, Stop } from '../../tl'
import type { StopCluster } from '../phases/cluster-groups'
import { CLUSTER_NAMING_RULE } from '../phases/cluster-names'

// one row per cross-agency transfer-hub cluster.
export const stopClusterColumns: TableColumn[] = [
  {
    key: 'cluster',
    label: 'Cluster',
    sortable: true,
    tooltip: `${CLUSTER_NAMING_RULE} A row's menu shows how its name was chosen.`,
  },
  {
    key: 'agencies_count',
    label: 'Agencies',
    sortable: true,
    tooltip: 'Number of distinct agencies meeting at this cluster.',
  },
  { key: 'agencies', label: 'Agency Names', sortable: true },
  {
    key: 'stops_count',
    label: 'Stops',
    sortable: true,
    tooltip: 'Number of member stops in the cluster.',
  },
  { key: 'routes_count', label: 'Routes', sortable: true },
  { key: 'routes_modes', label: 'Modes', sortable: true },
  { key: 'member_stops', label: 'Member Stops', sortable: false },
]

export interface StopClusterCsv {
  id: string
  cluster: string
  agencies_count: number
  agencies: string
  stops_count: number
  routes_count: number
  routes_modes: string
  member_stops: string
  [key: string]: string | number
}

/**
 * Flatten clusters into report rows, resolving member stop ids to names and
 * deriving agency/route/mode sets from the already-loaded stop data.
 */
export function stopClusterCsv (
  clusters: StopCluster[],
  stopById: Map<number, Stop>,
  routeLookup: Map<number, RouteGql>,
): StopClusterCsv[] {
  return clusters.map((cluster): StopClusterCsv => {
    const agencies = new Set<string>()
    const agencyIds = new Set<number>()
    const modes = new Set<number>()
    const routeIds = new Set<number>()
    const memberStops: string[] = []
    for (const sid of cluster.memberStopIds) {
      const stop = stopById.get(sid)
      if (!stop) {
        continue
      }
      memberStops.push(stop.stop_name ? `${stop.stop_name} (${stop.stop_id})` : stop.stop_id)
      for (const rs of stop.route_stops || []) {
        routeIds.add(rs.route_id)
        // Counted by id: two feeds can name different agencies the same thing.
        agencyIds.add(rs.agency_id)
        const route = routeLookup.get(rs.route_id)
        if (!route) {
          continue
        }
        if (route.agency.agency_name) {
          agencies.add(route.agency.agency_name)
        }
        modes.add(route.route_type)
      }
    }
    return {
      id: cluster.id,
      cluster: cluster.name,
      agencies_count: agencyIds.size,
      agencies: [...agencies].join(', '),
      stops_count: cluster.memberStopIds.length,
      routes_count: routeIds.size,
      routes_modes: [...modes].map(m => routeTypeNames.get(m) || 'Unknown').join(', '),
      member_stops: memberStops.join('; '),
    }
  })
}
