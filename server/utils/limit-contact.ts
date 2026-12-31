// Whom a user should ask about their usage limit, from the orders on their
// Interline account.

export interface IwaActiveOrder {
  // The subscription plan's slug
  plan: string
  // The team the order is shared with, when the user belongs to it
  team_id: number | null
}

const NAT_PLAN = 'transitland_for_calact_nat'

// Who runs each team that gives its members access to this tool
const TEAM_CONTACTS: Record<number, string> = {
  4: 'GTFS@wsdot.wa.gov', // CALACT NAT project
}

// For access that didn't come through one of those teams
const DEFAULT_CONTACT = 'support@interline.io'

export function limitContact (orders: IwaActiveOrder[]): string {
  for (const { plan, team_id: teamId } of orders) {
    const contact = plan === NAT_PLAN && teamId !== null && TEAM_CONTACTS[teamId]
    if (contact) {
      return contact
    }
  }
  return DEFAULT_CONTACT
}
