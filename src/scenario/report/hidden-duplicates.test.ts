import { describe, it, expect } from 'vitest'
import { hiddenDuplicateStopsNote, duplicateTripsLabel } from './hidden-duplicates'
import type { HiddenDuplicate } from '../duplicate-routes'
import type { RemovedRouteStop } from '../route-removal'
import type { StopGql } from '../../tl'

const area = (geoid: string) => ({ id: Number(geoid), name: '', geoid, layer_name: 'tract' })

function removedStop (id: number, removed: boolean, visits: number, geoid: string): RemovedRouteStop {
  const stop = { id, stop_id: `stop-${id}`, stop_name: `Stop ${id}`, feed_version: { feed: { onestop_id: 'f-b' } } } as StopGql
  return { stop, removed, visits, routeIds: [2], areas: [area(geoid)] }
}

// Route 2, Agency 2's R2, hidden behind route 1.
const hidden = { route: { id: 2, route_id: 'r2', route_short_name: 'R2', route_long_name: '', agency_name: 'Agency 2' }, keptRouteIds: [1], trips: 10, matchedTrips: 10 } as unknown as HiddenDuplicate

describe('duplicateTripsLabel', () => {
  it('says how many of a hidden duplicate\'s trips the kept route runs', () => {
    expect(duplicateTripsLabel({ trips: 8, matchedTrips: 8 })).toBe('all 8 of its trips also run by')
    expect(duplicateTripsLabel({ trips: 10, matchedTrips: 9 })).toBe('9 of its 10 trips also run by')
  })
})

describe('hiddenDuplicateStopsNote', () => {
  it('says what hidden duplicates took from the stops and their areas', () => {
    const note = hiddenDuplicateStopsNote(
      { hiddenDuplicateRoutes: [hidden], hiddenDuplicateStops: [removedStop(10, true, 10, '10'), removedStop(20, false, 5, '9'), removedStop(30, false, 3, '10')] },
      new Map([['9', 'Census Tract 9'], ['10', 'Census Tract 10']]),
    )
    expect(note).toEqual({
      stopsSummary: '1 stop only hidden duplicate routes serve is left out, with 10 visits. 2 stops other routes also serve count 8 visits fewer without them.',
      // Areas in numeric order.
      areasSummary: 'Hidden duplicate routes take 1 stop and 18 visits out of Census Tract 9, Census Tract 10.',
      removed: [{ id: 10, name: 'Stop 10', stopId: 'stop-10', feed: 'f-b', routes: 'Agency 2 R2' }],
    })
  })

  it('says nothing when hidden duplicates took no stops', () => {
    expect(hiddenDuplicateStopsNote({ hiddenDuplicateRoutes: [hidden], hiddenDuplicateStops: [] }, new Map())).toBeUndefined()
  })
})
