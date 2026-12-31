// The email address to show a signed-in user who reaches their usage limit. The
// orders it's chosen from stay on the server.

import { iwaFetch } from '~~/server/utils/iwa'
import { limitContact, type IwaActiveOrder } from '~~/server/utils/limit-contact'

export default defineEventHandler(async (event): Promise<{ email: string }> => {
  const { active_orders: orders } = await iwaFetch<{ active_orders: IwaActiveOrder[] }>(event, '/active_orders')
  return { email: limitContact(orders) }
})
