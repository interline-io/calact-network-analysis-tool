import { describe, it, expect } from 'vitest'
import { mapMode } from '../../app/composables/mapMode'

const before = { queryRun: false, queryLoaded: false, showQueryArea: true }
const after = { queryRun: true, queryLoaded: true, showQueryArea: true }

describe('mapMode', () => {
  describe('on the Query tab', () => {
    it('edits the query area before a query, where clicks pick boundaries ahead of features', () => {
      expect(mapMode({ tab: 'query', ...before })).toEqual({
        click: ['geographies', 'features'],
        contextMenu: ['geographies'],
        queryArea: 'edit',
      })
    })

    it('shows the area once a query has run, even with Show query area off', () => {
      expect(mapMode({ tab: 'query', ...after, showQueryArea: false }).queryArea).toBe('show')
    })

    it('offers an access analysis on right-click once a query has loaded', () => {
      expect(mapMode({ tab: 'query', ...after }).contextMenu).toEqual(['geographies', 'accessMenu'])
    })
  })

  describe('on the other tabs', () => {
    it('selects features, and shows the area as the setting says', () => {
      for (const s of [before, after]) {
        expect(mapMode({ tab: 'map', ...s }).click).toEqual(['features'])
        expect(mapMode({ tab: 'map', ...s }).queryArea).toBe('show')
        expect(mapMode({ tab: 'map', ...s, showQueryArea: false }).queryArea).toBe('hide')
      }
    })

    it('offers an access analysis only once a query has loaded', () => {
      expect(mapMode({ tab: 'map', ...before }).contextMenu).toEqual([])
      expect(mapMode({ tab: 'map', ...after }).contextMenu).toEqual(['accessMenu'])
      // A run still loading has no query yet to run against.
      expect(mapMode({ tab: 'map', ...after, queryLoaded: false }).contextMenu).toEqual([])
    })

    it('selects features from every tab but the Query tab', () => {
      for (const tab of ['filter', 'map', 'report', 'analysis']) {
        expect(mapMode({ tab, ...after }).click).toEqual(['features'])
      }
    })
  })

  it('gives the comparison\'s map features only, and follows the setting', () => {
    expect(mapMode({ tab: 'map', ...after, comparison: true })).toEqual({
      click: ['features'],
      contextMenu: [],
      queryArea: 'show',
    })
    expect(mapMode({ tab: 'map', ...after, showQueryArea: false, comparison: true }).queryArea).toBe('hide')
  })
})
