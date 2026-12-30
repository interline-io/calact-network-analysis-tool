import { describe, expect, it } from 'vitest'
import { routesById, type RouteGql, type Stop } from '../../tl'
import type { StopCluster } from '../phases/cluster-groups'
import { stopClusterCsv } from './clusters'

describe('stopClusterCsv', () => {
  function makeStop (id: number, name: string): Stop {
    return {
      id,
      stop_id: `S${id}`,
      stop_name: name,
      route_stops: [{ route_id: id * 10, agency_id: id }],
    } as unknown as Stop
  }

  function makeRoute (stopId: number, agency: string): RouteGql {
    return {
      id: stopId * 10,
      route_id: agency,
      route_type: 3,
      route_short_name: agency,
      route_long_name: '',
      agency: { id: stopId, agency_id: agency, agency_name: agency },
    } as unknown as RouteGql
  }

  it('flattens a cluster into a report row with agency/stop/route counts', () => {
    const cluster: StopCluster = {
      id: 'cluster:1',
      anchorStopId: 1,
      memberStopIds: [1, 2],
      agencyIds: [10, 20],
      routeIds: [10, 20],
      maxDistanceMeters: 200,
      name: 'First St',
      names: [],
    }
    const stopById = new Map<number, Stop>([
      [1, makeStop(1, 'First & Main')],
      [2, makeStop(2, 'First & Oak')],
    ])
    const routeLookup = routesById([makeRoute(1, 'TriMet'), makeRoute(2, 'C-Tran')])
    const rows = stopClusterCsv([cluster], stopById, routeLookup)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.cluster).toBe('First St')
    expect(rows[0]?.agencies_count).toBe(2)
    expect(rows[0]?.stops_count).toBe(2)
    expect(rows[0]?.routes_count).toBe(2)
    expect(rows[0]?.agencies).toContain('TriMet')
    expect(rows[0]?.member_stops).toContain('First & Main (S1)')
  })
})
