import { describe, it, expect } from 'vitest'
import { limitContact } from '../../server/utils/limit-contact'

const NAT = 'transitland_for_calact_nat'

describe('limitContact', () => {
  it('is the project\'s for access through its team, whatever else the user holds', () => {
    expect(limitContact([
      { plan: 'another_plan', team_id: null },
      { plan: NAT, team_id: null },
      { plan: NAT, team_id: 4 },
    ])).toBe('GTFS@wsdot.wa.gov')
  })

  it('is Interline\'s for any other access', () => {
    expect(limitContact([{ plan: NAT, team_id: null }])).toBe('support@interline.io')
    expect(limitContact([{ plan: NAT, team_id: 5 }])).toBe('support@interline.io')
    // The team's, but for another product
    expect(limitContact([{ plan: 'another_plan', team_id: 4 }])).toBe('support@interline.io')
    expect(limitContact([])).toBe('support@interline.io')
  })
})
