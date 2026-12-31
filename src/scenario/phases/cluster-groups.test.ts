import { describe, expect, it } from 'vitest'
import { deriveStopClusters, type ClusterInputStop, type ClusterMembership } from './cluster-groups'

/**
 * Build a ClusterInputStop. Neighbors are listed one-directionally in the tests;
 * deriveStopClusters treats adjacency as undirected.
 */
function stop (
  id: number,
  agencyIds: number[],
  neighborIds: number[],
  routeIds: number[] = agencyIds.map(a => a * 100 + id),
): ClusterInputStop {
  return { id, agencyIds, routeIds, neighborIds }
}

const DIST = 200

describe('deriveStopClusters', () => {
  it('clusters two nearby stops from different agencies', () => {
    const clusters = deriveStopClusters([
      stop(1, [10], [2]),
      stop(2, [20], [1]),
    ], DIST)
    expect(clusters).toHaveLength(1)
    expect(clusters[0]?.memberStopIds).toEqual([1, 2])
    expect(clusters[0]?.agencyIds).toEqual([10, 20])
    expect(clusters[0]?.maxDistanceMeters).toBe(DIST)
  })

  it('does not cluster nearby stops from the same agency', () => {
    const clusters = deriveStopClusters([
      stop(1, [10], [2]),
      stop(2, [10], [1]),
    ], DIST)
    expect(clusters).toHaveLength(0)
  })

  it('does not cluster stops that are not within distance', () => {
    const clusters = deriveStopClusters([
      stop(1, [10], []),
      stop(2, [20], []),
    ], DIST)
    expect(clusters).toHaveLength(0)
  })

  it('includes only one stop per agency (distinct stop per agency)', () => {
    // Agency 10 has two nearby stops (1, 2); agency 20 has one (3). All mutual.
    const clusters = deriveStopClusters([
      stop(1, [10], [2, 3]),
      stop(2, [10], [1, 3]),
      stop(3, [20], [1, 2]),
    ], DIST)
    expect(clusters).toHaveLength(1)
    // One agency-10 stop + the agency-20 stop = 2 members, 2 agencies.
    expect(clusters[0]?.memberStopIds).toHaveLength(2)
    expect(clusters[0]?.agencyIds).toEqual([10, 20])
    expect(clusters[0]?.memberStopIds).toContain(3)
  })

  it('keeps clusters disjoint — a stop belongs to at most one cluster', () => {
    // Stop 3 (agency 30) bridges two pairs but can only join one cluster.
    const clusters = deriveStopClusters([
      stop(1, [10], [2]),
      stop(2, [20], [1, 3]),
      stop(3, [30], [2, 4]),
      stop(4, [40], [3]),
    ], DIST)
    const allMembers = clusters.flatMap(c => c.memberStopIds)
    expect(new Set(allMembers).size).toBe(allMembers.length)
  })

  it('prefers the larger cluster when groupings compete', () => {
    // Anchor 1 reaches 2,3,4 (agencies 10/20/30/40) — a 4-agency hub.
    // Stop 5 (agency 20) is only near stop 4; the big hub should win.
    const clusters = deriveStopClusters([
      stop(1, [10], [2, 3, 4]),
      stop(2, [20], [1]),
      stop(3, [30], [1]),
      stop(4, [40], [1, 5]),
      stop(5, [20], [4]),
    ], DIST)
    const big = clusters.find(c => c.anchorStopId === 1)
    expect(big?.memberStopIds).toEqual([1, 2, 3, 4])
    expect(big?.agencyIds).toEqual([10, 20, 30, 40])
  })

  it('treats a multi-agency stop as covering all its agencies', () => {
    const clusters = deriveStopClusters([
      stop(1, [10, 20], [2]),
      stop(2, [30], [1]),
    ], DIST)
    expect(clusters).toHaveLength(1)
    expect(clusters[0]?.agencyIds).toEqual([10, 20, 30])
  })

  it('drops a stop whose only agency is already covered by a multi-agency member', () => {
    // Stop 1 serves agencies 10 + 20; stop 2 serves only 20 (already covered by
    // stop 1); stop 3 adds agency 30. Stop 2 brings nothing new, so it is excluded.
    const clusters = deriveStopClusters([
      stop(1, [10, 20], [2, 3]),
      stop(2, [20], [1, 3]),
      stop(3, [30], [1, 2]),
    ], DIST)
    expect(clusters).toHaveLength(1)
    expect(clusters[0]?.memberStopIds).toEqual([1, 3])
    expect(clusters[0]?.agencyIds).toEqual([10, 20, 30])
  })

  it('centers a cluster on one of its own stops', () => {
    // Stop 2 is agency 10's busier stop, so it represents agency 10 in every
    // ball, stop 1's included. The lowest-id tie-break alone would anchor the
    // cluster on stop 1 and draw its circle around a stop it does not hold.
    const clusters = deriveStopClusters([
      stop(1, [10], [2, 3], [101]),
      stop(2, [10], [1, 3], [102, 103]),
      stop(3, [20], [1, 2], [201]),
    ], DIST)
    expect(clusters).toHaveLength(1)
    expect(clusters[0]?.memberStopIds).toEqual([2, 3])
    expect(clusters[0]?.anchorStopId).toBe(2)
  })

  it('keeps a cross-agency pair whose stops each lose to a busier sibling', () => {
    // A chain Y - X - Z - W, each within distance only of its neighbors: X and
    // Z are the cross-agency pair, but in X's ball agency 10 is Y's (busier),
    // and in Z's ball agency 20 is W's. Starting from the anchor keeps the pair.
    const clusters = deriveStopClusters([
      stop(1, [10], [2], [101, 102, 103]), // Y
      stop(2, [10], [1, 3], [104]), // X
      stop(3, [20], [2, 4], [201]), // Z
      stop(4, [20], [3], [202, 203, 204]), // W
    ], DIST)
    expect(clusters).toHaveLength(1)
    expect(clusters[0]?.memberStopIds).toEqual([2, 3])
    expect(clusters[0]?.memberStopIds).toContain(clusters[0]?.anchorStopId)
  })

  it('gives a cluster of unnamed stops a generic name', () => {
    const clusters = deriveStopClusters([
      stop(1, [10], [2]),
      stop(2, [20], [1]),
    ], DIST)
    expect(clusters[0]?.name).toBe('Stop cluster 1')
  })

  it('names a cluster for its members, a station\'s name before a stop\'s own', () => {
    const [cluster] = deriveStopClusters([
      { ...stop(1, [10], [2, 3]), name: 'Bay 4', parentName: 'Tacoma Dome Station', feedOnestopId: 'f-a', point: [-122.43, 47.24] },
      { ...stop(2, [20], [1, 3]), name: 'Tacoma', feedOnestopId: 'f-b', point: [-122.43, 47.24] },
      { ...stop(3, [30], [1, 2]), name: 'Tacoma Dome Station', feedOnestopId: 'f-c', point: [-122.431, 47.24] },
    ], DIST)
    expect(cluster?.name).toBe('Tacoma Dome Station')
    expect(cluster?.names.map(n => [n.name, n.feeds, n.meters])).toEqual([['Tacoma Dome Station', 2, 0], ['Tacoma', 1, 0]])
  })

  it('keeps a stop that shares an agency but also contributes a new one', () => {
    // Stop 1 serves 10 + 20, stop 2 serves 20 + 30. Stop 2 shares agency 20 but
    // adds 30, so it is admitted as a member.
    const clusters = deriveStopClusters([
      stop(1, [10, 20], [2]),
      stop(2, [20, 30], [1]),
    ], DIST)
    expect(clusters).toHaveLength(1)
    expect(clusters[0]?.memberStopIds).toEqual([1, 2])
    expect(clusters[0]?.agencyIds).toEqual([10, 20, 30])
  })
})

describe('cluster membership', () => {
  // Stops in a line, each near the next. Agency 10 but for stop 2; stop 5 has
  // no routes.
  const line = [stop(1, [10], [2, 3]), stop(2, [20], [3]), stop(3, [10], [4]), stop(4, [10], []), stop(5, [], [1])]
  const membersOf = (membership?: ClusterMembership, stops = line) => deriveStopClusters(stops, DIST, membership).map(c => c.memberStopIds)

  it('takes one stop per agency unless told otherwise', () => {
    expect(membersOf()).toEqual([[1, 2]])
  })

  it('takes every stop near the anchor, but none without routes', () => {
    expect(membersOf('distance')).toEqual([[1, 2, 3]])
  })

  it('chains stops past the distance, but none without routes', () => {
    expect(membersOf('chained')).toEqual([[1, 2, 3, 4]])
  })

  it('needs two agencies, however many stops', () => {
    const one = [stop(1, [10], [2]), stop(2, [10], [3]), stop(3, [10], [])]
    expect(membersOf('distance', one)).toEqual([])
    expect(membersOf('chained', one)).toEqual([])
  })

  it('puts a stop near two anchors in one cluster only', () => {
    const members = membersOf('distance', [stop(1, [10], [2, 5]), stop(2, [20], []), stop(3, [10], [4, 5]), stop(4, [20], []), stop(5, [10], [])]).flat()
    expect(members).toHaveLength(5)
    expect(new Set(members).size).toBe(5)
  })
})
