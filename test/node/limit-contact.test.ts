import { describe, it, expect } from 'vitest'
import { limitContact } from '../../server/utils/limit-contact'

describe('limitContact', () => {
  it('is the project\'s for access through its team, whatever else the user holds', () => {
    expect(limitContact([{ team_id: null }, { team_id: 5 }, { team_id: 4 }])).toBe('GTFS@wsdot.wa.gov')
  })

  it('is Interline\'s for any other access', () => {
    expect(limitContact([{ team_id: null }])).toBe('support@interline.io')
    expect(limitContact([{ team_id: 5 }])).toBe('support@interline.io')
    expect(limitContact([])).toBe('support@interline.io')
  })
})
