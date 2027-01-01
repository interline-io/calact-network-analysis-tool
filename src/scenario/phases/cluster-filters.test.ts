import { describe, expect, it } from 'vitest'
import { StopDepartureCache, type Stop } from '~~/src/tl'
import { applyClusterTransferTime, deriveFilteredStopClusters } from './cluster-filters'
import type { StopCluster, StopClusterMeta } from './cluster-groups'

const DIST = 200

describe('applyClusterTransferTime', () => {
  const cluster: StopCluster = {
    id: 'cluster:1',
    anchorStopId: 1,
    memberStopIds: [1, 2],
    agencyIds: [10, 20],
    routeIds: [101, 202],
    maxDistanceMeters: DIST,
    name: 'Main St',
    names: [],
  }
  const meta = new Map<number, StopClusterMeta>([
    [1, { agencyIds: [10], routeIds: [101] }],
    [2, { agencyIds: [20], routeIds: [202] }],
    [3, { agencyIds: [30], routeIds: [303] }],
  ])

  it('returns clusters unchanged when the threshold is falsy', () => {
    const out = applyClusterTransferTime([cluster], undefined, new Map(), meta)
    expect(out).toEqual([cluster])
  })

  it('keeps a cluster whose members depart within the window', () => {
    // 8:00:00 and 8:10:00 — 10 min apart, within a 15 min window.
    const dep = new Map<number, number[]>([
      [1, [8 * 3600]],
      [2, [8 * 3600 + 600]],
    ])
    const out = applyClusterTransferTime([cluster], 15, dep, meta)
    expect(out).toHaveLength(1)
    expect(out[0]?.memberStopIds).toEqual([1, 2])
  })

  it('drops a cluster whose members never depart within the window', () => {
    // 8:00 and 9:00 — 60 min apart, outside a 15 min window.
    const dep = new Map<number, number[]>([
      [1, [8 * 3600]],
      [2, [9 * 3600]],
    ])
    const out = applyClusterTransferTime([cluster], 15, dep, meta)
    expect(out).toHaveLength(0)
  })

  it('prunes a member with no in-window partner and drops the cluster below 2 agencies', () => {
    const three: StopCluster = {
      ...cluster,
      memberStopIds: [1, 2, 3],
      agencyIds: [10, 20, 30],
    }
    // Stops 1 and 2 are adjacent in time; stop 3 is far off and must be pruned.
    const dep = new Map<number, number[]>([
      [1, [8 * 3600]],
      [2, [8 * 3600 + 300]],
      [3, [20 * 3600]],
    ])
    const out = applyClusterTransferTime([three], 15, dep, meta)
    expect(out).toHaveLength(1)
    expect(out[0]?.memberStopIds).toEqual([1, 2])
    expect(out[0]?.agencyIds).toEqual([10, 20])
  })

  it('keeps the anchor, and so the circle and name, when the prune drops its stop', () => {
    const three: StopCluster = {
      ...cluster,
      memberStopIds: [1, 2, 3],
      agencyIds: [10, 20, 30],
    }
    // The anchor, stop 1, has no partner within the window; stops 2 and 3 do.
    const dep = new Map<number, number[]>([
      [1, [20 * 3600]],
      [2, [8 * 3600]],
      [3, [8 * 3600 + 300]],
    ])
    const out = applyClusterTransferTime([three], 15, dep, meta)
    expect(out).toHaveLength(1)
    expect(out[0]?.memberStopIds).toEqual([2, 3])
    expect(out[0]?.anchorStopId).toBe(1)
    expect(out[0]?.name).toBe('Main St')
  })

  it('drops a cluster when a member has no departures at all', () => {
    const dep = new Map<number, number[]>([
      [1, [8 * 3600]],
      // stop 2 has no departures
    ])
    const out = applyClusterTransferTime([cluster], 15, dep, meta)
    expect(out).toHaveLength(0)
  })
})

describe('deriveFilteredStopClusters', () => {
  // 2026-10-23 is a Friday.
  const FRI = new Date(2026, 9, 23)
  const SAT = new Date(2026, 9, 24)
  const cluster: StopCluster = {
    id: 'cluster:1',
    anchorStopId: 1,
    memberStopIds: [1, 2],
    agencyIds: [10, 20],
    routeIds: [101, 202],
    maxDistanceMeters: DIST,
    name: 'Main St',
    names: [],
  }
  const stop = (id: number, agencyId: number, routeId: number) => ({ id, route_stops: [{ route_id: routeId, agency_id: agencyId }] }) as Stop
  const stops = [stop(1, 10, 101), stop(2, 20, 202)]

  it('matches departures by when they leave, across service dates', () => {
    const cache = new StopDepartureCache()
    // Both leave early on Saturday: Friday's trip at 12:10, Saturday's at 12:15.
    cache.addFromWire(1, '2026-10-23', 24 * 3600 + 600, 1, 0, 101)
    cache.addFromWire(2, '2026-10-24', 900, 2, 0, 202)
    const kept = (dates: Date[], start: string, end: string) => deriveFilteredStopClusters([cluster], 10, stops, cache, dates, undefined, start, end).length
    expect(kept([FRI, SAT], '00:00:00', '24:00:00')).toBe(1)
    expect(kept([SAT], '00:00:00', '01:00:00')).toBe(1)
    expect(kept([FRI], '23:00:00', '01:00:00')).toBe(1)
    expect(kept([FRI], '00:00:00', '01:00:00')).toBe(0)
  })

  it('leaves apart trips a day apart at the same hour', () => {
    const cache = new StopDepartureCache()
    cache.addFromWire(1, '2026-10-23', 24 * 3600 + 600, 1, 0, 101)
    cache.addFromWire(2, '2026-10-23', 900, 2, 0, 202)
    expect(deriveFilteredStopClusters([cluster], 10, stops, cache, [FRI, SAT], undefined, '00:00:00', '24:00:00')).toEqual([])
  })
})
