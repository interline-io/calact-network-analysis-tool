import { describe, it, expect } from 'vitest'
import { compareRoutes, matchTrips, relate, type RouteTripRelationship, type TripRun } from './route-match'

// Two ends of a line, about 14 km apart, and a point 30 m from the first.
const endA = [-123.26, 44.56]
const endA30m = [-123.26, 44.56027]
const endB = [-123.10, 44.63]

// A run starting at h:m:s on an arbitrary day; matchTrips sees only moments.
function at (h: number, m: number, s: number, firstStop: GeoJSON.Position): TripRun {
  return { start: 1_700_000_000 + h * 3600 + m * 60 + s, firstStop }
}

describe('matchTrips', () => {
  it('matches identical trips one to one', () => {
    const a = [at(8, 0, 0, endA), at(9, 0, 0, endA)]
    const b = [at(9, 0, 0, endA30m), at(8, 0, 0, endA30m)]
    expect(matchTrips(a, b)).toBe(2)
  })

  it('matches starts within the tolerance only', () => {
    const a = [at(8, 0, 30, endA)]
    expect(matchTrips(a, [at(8, 0, 0, endA)])).toBe(1)
    expect(matchTrips(a, [at(8, 1, 31, endA)])).toBe(0)
  })

  it('does not match a trip from the other end of the line at the same time', () => {
    expect(matchTrips([at(8, 0, 0, endA)], [at(8, 0, 0, endB)])).toBe(0)
  })

  it('matches one trip of b to at most one trip of a', () => {
    const a = [at(8, 0, 0, endA), at(8, 0, 50, endA)]
    expect(matchTrips(a, [at(8, 0, 20, endA)])).toBe(1)
  })

  it('pairs as many trips as possible, the same count either way', () => {
    // Pairing 08:00:00 with 08:00:30, the closer start, would leave 08:01:00
    // without a partner.
    const a = [at(8, 0, 0, endA), at(8, 1, 0, endA)]
    const b = [at(8, 0, 30, endA), at(7, 59, 10, endA)]
    expect(matchTrips(a, b)).toBe(2)
    expect(matchTrips(b, a)).toBe(2)
  })

  it('pairs headways under the tolerance in order', () => {
    const a: TripRun[] = []
    const b: TripRun[] = []
    for (let i = 0; i < 30; i++) {
      a.push(at(7, 0, i * 90, endA))
      b.push(at(7, 0, i * 90 + 40, endA30m))
    }
    expect(matchTrips(a, b)).toBe(30)
    expect(matchTrips(b, a)).toBe(30)
  })
})

describe('relate', () => {
  const cases: [trips: number, other: number, matched: number, otherMatched: number, want: RouteTripRelationship][] = [
    [0, 0, 0, 0, 'NO_TRIPS'],
    [0, 5, 0, 0, 'NO_TRIPS'],
    [5, 0, 0, 0, 'OTHER_NO_TRIPS'],
    [5, 5, 0, 0, 'DISJOINT'],
    [10, 10, 10, 10, 'SAME_TRIPS'],
    // Two editions of one timetable a day apart: 572 of 579 and of 595.
    [579, 595, 572, 572, 'SAME_TRIPS'],
    // Coast to Valley Express: 6 trips, all among the other's 11.
    [6, 11, 6, 6, 'SUBSET'],
    [11, 6, 6, 6, 'SUPERSET'],
    [10, 10, 5, 5, 'PARTIAL'],
    // After-midnight trips matched across the compared dates' edges can leave
    // the two counts apart.
    [10, 10, 10, 9, 'SAME_TRIPS'],
    [10, 10, 10, 8, 'SUBSET'],
  ]
  it.each(cases)('%i trips, %i other, %i and %i matched: %s', (trips, other, matched, otherMatched, want) => {
    expect(relate(trips, other, matched, otherMatched)).toBe(want)
  })
})

describe('compareRoutes', () => {
  it('matches a run past midnight with its match on the next date', () => {
    // b writes a's 24:15 run as 00:15 on the day after the compared date,
    // which b may match but which is not one of its trips.
    const a = { counted: [at(8, 0, 0, endA), at(24, 15, 0, endA)], around: [] }
    const b = { counted: [at(8, 0, 0, endA30m)], around: [at(24, 15, 20, endA30m)] }
    expect(compareRoutes(a, b)).toEqual({ trips: 2, otherTrips: 1, matchedTrips: 2, relationship: 'SAME_TRIPS' })
  })

  it('reports a subset from the smaller side', () => {
    const a = { counted: [at(8, 0, 0, endA)], around: [] }
    const b = { counted: [at(8, 0, 0, endA), at(9, 0, 0, endA)], around: [] }
    expect(compareRoutes(a, b)).toEqual({ trips: 1, otherTrips: 2, matchedTrips: 1, relationship: 'SUBSET' })
    expect(compareRoutes(b, a).relationship).toBe('SUPERSET')
  })
})
