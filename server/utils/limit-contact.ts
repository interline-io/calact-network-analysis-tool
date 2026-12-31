// Whom a user should ask about their usage limit, from the orders on their
// Interline account.

export interface IwaActiveOrder {
  // The team the order is shared with, when the user belongs to it
  team_id: number | null
}

// Who runs each team that gives its members access to this tool
const TEAM_CONTACTS: Record<number, string> = {
  4: 'GTFS@wsdot.wa.gov',
}

// For access that didn't come through one of those teams
const DEFAULT_CONTACT = 'support@interline.io'

export function limitContact (orders: IwaActiveOrder[]): string {
  for (const { team_id: teamId } of orders) {
    const contact = teamId !== null && TEAM_CONTACTS[teamId]
    if (contact) {
      return contact
    }
  }
  return DEFAULT_CONTACT
}
