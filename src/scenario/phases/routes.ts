// Phase 3: fetch route details for the route ids discovered by the stops
// phase. Returns the agency ids the buffer passes roll up to.

import { chunkArray, type GraphQLClient } from '~~/src/core'
import { routeQuery, type RouteGql } from '~~/src/tl'
import { phaseQueue, type PhaseEmit, type PhaseOpts } from './common'

// Emission batch size for streamed routes.
const PROGRESS_LIMIT_ROUTES = 10

// Route ids per GraphQL request.
const ROUTE_FETCH_BATCH_SIZE = 100

export interface RoutesPhaseConfig {
  routeIds: number[]
  batchSize?: number
  // Fetch each route's shape. Defaults to true; the map needs it. Off for
  // consumers that only classify routes, since it is 98% of the response.
  includeGeometry?: boolean
}

export interface RoutesPhaseResult {
  agencyIds: number[]
}

export async function runRoutesPhase (
  config: RoutesPhaseConfig,
  client: GraphQLClient,
  emit: PhaseEmit,
  opts: PhaseOpts = {},
): Promise<RoutesPhaseResult> {
  const agencyIds: Set<number> = new Set()
  let routeCount = 0

  const { queue, progressEvent, done } = phaseQueue<number[]>('routes', emit, ids => fetchRouteBatch(ids), opts)

  async function fetchRouteBatch (ids: number[]): Promise<void> {
    if (ids.length === 0) {
      return
    }
    const response = await client.query<{ routes: RouteGql[] }>(routeQuery, {
      ids,
      include_geometry: config.includeGeometry !== false,
    })
    const routeData = response.data?.routes || []
    routeCount += routeData.length

    // Send progress updates in batches using the generic helper function
    for (const routeBatch of chunkArray(routeData, PROGRESS_LIMIT_ROUTES)) {
      await emit({ ...progressEvent(), partialData: { routes: routeBatch } })
    }

    for (const r of routeData) {
      const aid = r.agency?.id
      if (aid != null) {
        agencyIds.add(aid)
      }
    }
  }

  for (const chunk of chunkArray(config.routeIds, config.batchSize ?? ROUTE_FETCH_BATCH_SIZE)) {
    queue.enqueueOne(chunk)
  }
  await queue.run()
  console.log(`[routes] ${routeCount} routes from ${agencyIds.size} agencies`)
  done()

  return { agencyIds: [...agencyIds] }
}
