import { describe, expect, it } from 'vitest'
import { routesById, type BufferGeographyIntersection, type RouteGql, type Stop } from '../../tl'
import type { StopCluster } from '../phases/cluster-groups'
import { buildStopClusterColumns, stopClusterCsv } from './clusters'

function makeStop (id: number, agencyId: number, visits: number): Stop {
  return {
    id,
    stop_id: `S${id}`,
    stop_name: `Stop ${id}`,
    geometry: { type: 'Point', coordinates: [-122 - id, 45] },
    route_stops: [{ route_id: id * 10, agency_id: agencyId }],
    visits: { total: { visit_count: visits } },
  } as unknown as Stop
}

function makeRoute (id: number, agency: string): RouteGql {
  return { id, route_id: `r${id}`, route_type: 3, route_short_name: String(id), agency: { agency_name: agency } } as unknown as RouteGql
}

function makeCluster (id: number, memberStopIds: number[], rest: Partial<StopCluster> = {}): StopCluster {
  const routeStops = memberStopIds.flatMap(stopId => stops.get(stopId)!.route_stops)
  const [agencyIds, routeIds] = [[...new Set(routeStops.map(rs => rs.agency_id))], [...new Set(routeStops.map(rs => rs.route_id))]]
  return { id: `cluster:${id}`, anchorStopId: id, membership: 'distance', memberStopIds, agencyIds, routeIds, maxDistanceMeters: 100, name: `Cluster ${id}`, ...rest }
}

// Stops 1 and 3 are one agency's.
const stops = new Map([makeStop(1, 1, 5), makeStop(2, 2, 7), makeStop(3, 1, 11), makeStop(4, 3, 1)].map(s => [s.id, s]))
const routes = routesById([makeRoute(10, 'TriMet'), makeRoute(20, 'C-TRAN'), makeRoute(30, 'TriMet'), makeRoute(40, 'Amtrak')])

describe('stopClusterCsv', () => {
  it('counts everything at the cluster\'s stops', () => {
    const [row] = stopClusterCsv([makeCluster(1, [1, 2, 3])], stops, routes)
    expect(row).toMatchObject({
      cluster: 'Cluster 1',
      agencies_count: 2,
      agencies: 'C-TRAN, TriMet',
      stops_count: 3,
      routes_count: 3,
      route_names: '10, 20, 30',
      visit_count_total: 23,
      stop_names: 'Stop 1 (S1); Stop 2 (S2); Stop 3 (S3)',
      center_lon: -123,
      center_lat: 45,
    })
  })

  it('puts the clusters with the most agencies first, then the most visits', () => {
    const rows = stopClusterCsv([makeCluster(4, [4, 2]), makeCluster(1, [1, 2, 3]), makeCluster(2, [1, 2, 4])], stops, routes)
    expect(rows.map(r => r.cluster)).toEqual(['Cluster 2', 'Cluster 1', 'Cluster 4'])
  })

  it('names its places, and the place it is near', () => {
    const [row] = stopClusterCsv([makeCluster(1, [1, 2], { nearName: 'Union Station', places: { place: ['Portland', 'Gresham'], county: ['Multnomah'] } })], stops, routes)
    expect(row).toMatchObject({ cluster: 'Cluster 1, near Union Station', near: 'Union Station', places: 'Portland; Gresham', counties: 'Multnomah', urban_areas: '' })
  })

  it('apportions demographics to the ground around the cluster, and leaves them blank where none loaded', () => {
    const tract: BufferGeographyIntersection = { geoid: '1', layer: 'tract', geometryArea: 100, intersectionArea: 25, values: { b01003_001: 400 } }
    const rows = stopClusterCsv([makeCluster(1, [1, 2]), makeCluster(4, [4, 2])], stops, routes, new Map([['cluster:1', [tract]]]))
    expect(rows.find(r => r.id === 'cluster:1')?.total_population).toBe(100)
    expect(rows.find(r => r.id === 'cluster:4')).toHaveProperty('total_population', null)
  })
})

describe('buildStopClusterColumns', () => {
  it('has census columns only with a stop radius', () => {
    const keys = (census: boolean) => buildStopClusterColumns(true, census).map(c => c.key)
    expect(keys(true)).toContain('total_population')
    expect(keys(false)).not.toContain('total_population')
  })
})
