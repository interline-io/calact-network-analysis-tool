import { describe, expect, it } from 'vitest'
import { applyClusterTransferTime, type AgencyDeparture } from './cluster-filters'
import type { StopCluster } from './cluster-groups'

describe('applyClusterTransferTime', () => {
  const cluster: StopCluster = {
    id: 'cluster:1',
    anchorStopId: 1,
    membership: 'agency',
    memberStopIds: [1, 2, 3],
    agencyIds: [10, 20],
    routeIds: [101, 202],
    maxDistanceMeters: 200,
    name: 'Main St',
    names: [],
  }
  const at = (agencyId: number, hour: number, minute = 0) => ({ agencyId, time: hour * 3600 + minute * 60 })
  // Whether the cluster stays, given each stop's departures in turn.
  const stays = (minutes: number | undefined, ...stops: AgencyDeparture[][]) =>
    applyClusterTransferTime([cluster], minutes, new Map(stops.map((departures, i) => [i + 1, departures]))).length > 0

  it('returns clusters unchanged when the threshold is falsy', () => {
    expect(applyClusterTransferTime([cluster], undefined, new Map())).toEqual([cluster])
  })

  it('keeps a cluster where two agencies depart within the limit, with all its stops', () => {
    const departures = new Map([[1, [at(10, 8)]], [2, [at(20, 8, 10)]], [3, [at(10, 20)]]])
    expect(applyClusterTransferTime([cluster], 15, departures)).toEqual([cluster])
  })

  it('hides a cluster whose agencies never depart within the limit', () => {
    expect(stays(15, [at(10, 8)], [at(20, 9)])).toBe(false)
    expect(stays(15, [at(10, 8)])).toBe(false)
  })

  it('does not count two departures of one agency, even where another shares the stop', () => {
    expect(stays(15, [at(10, 8)], [at(10, 8, 5), at(20, 20)])).toBe(false)
  })

  it('counts agencies that share a stop', () => {
    expect(stays(15, [at(10, 8), at(20, 8, 2)], [at(10, 12), at(20, 12, 30)])).toBe(true)
  })
})
