import { describe, it, expect } from 'vitest'
import { mapMode } from '../../app/composables/mapMode'

const before = { queryRun: false, showQueryArea: true }
const after = { queryRun: true, showQueryArea: true }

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
  })

  describe('on the other tabs', () => {
    it('selects features, and shows the area as the setting says', () => {
      for (const s of [before, after]) {
        expect(mapMode({ tab: 'map', ...s })).toEqual({
          click: ['features'],
          contextMenu: [],
          queryArea: 'show',
        })
        expect(mapMode({ tab: 'map', ...s, showQueryArea: false }).queryArea).toBe('hide')
      }
    })

    it('selects features from every tab but the Query tab', () => {
      for (const tab of ['filter', 'map', 'report', 'analysis']) {
        expect(mapMode({ tab, ...after }).click).toEqual(['features'])
      }
    })
  })

  it('gives the comparison\'s map features only, and follows the setting', () => {
    expect(mapMode({ tab: 'query', ...before, comparison: true })).toEqual({
      click: ['features'],
      contextMenu: [],
      queryArea: 'show',
    })
    expect(mapMode({ tab: 'map', ...after, showQueryArea: false, comparison: true }).queryArea).toBe('hide')
  })
})
