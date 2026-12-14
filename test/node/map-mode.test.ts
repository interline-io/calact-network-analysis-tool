import { describe, it, expect } from 'vitest'
import { mapMode } from '../../app/composables/mapMode'

const before = { queryRun: false, showQueryArea: true }
const after = { queryRun: true, showQueryArea: true }

describe('mapMode', () => {
  describe('before a query', () => {
    it('edits the query area on the Query tab, where clicks pick boundaries ahead of features', () => {
      expect(mapMode({ tab: 'query', ...before })).toEqual({
        click: ['geographies', 'features'],
        contextMenu: ['geographies', 'accessMenu'],
        queryArea: 'edit',
      })
    })

    it('hides the query area on the Map tab, where a click sets the isochrone\'s place', () => {
      expect(mapMode({ tab: 'map', ...before })).toEqual({
        click: ['place'],
        contextMenu: ['accessMenu'],
        queryArea: 'hide',
      })
    })

    it('hides the query area whatever the Show query area setting', () => {
      for (const tab of ['map', 'analysis']) {
        expect(mapMode({ tab, queryRun: false, showQueryArea: true }).queryArea).toBe('hide')
      }
    })
  })

  describe('once a query has run', () => {
    it('shows the area on the Query tab, even with Show query area off', () => {
      expect(mapMode({ tab: 'query', queryRun: true, showQueryArea: false }).queryArea).toBe('show')
    })

    it('selects features on the Map tab, and shows the area as the setting says', () => {
      expect(mapMode({ tab: 'map', ...after })).toEqual({
        click: ['features'],
        contextMenu: ['accessMenu'],
        queryArea: 'show',
      })
      expect(mapMode({ tab: 'map', queryRun: true, showQueryArea: false }).queryArea).toBe('hide')
    })

    it('selects features from the other tabs', () => {
      for (const tab of ['filter', 'report', 'analysis']) {
        expect(mapMode({ tab, ...after }).click).toEqual(['features'])
      }
    })
  })

  it('leaves access analysis to the page\'s map, not the comparison\'s, and follows the setting', () => {
    expect(mapMode({ tab: 'map', ...after, comparison: true })).toEqual({
      click: ['features'],
      contextMenu: [],
      queryArea: 'show',
    })
    expect(mapMode({ tab: 'map', queryRun: true, showQueryArea: false, comparison: true }).queryArea).toBe('hide')
  })
})
