// Phase 3: fetch route details for the route ids discovered by the stops
// phase. Returns the agency ids the buffer passes roll up to, and the routes
// the similar-routes phase compares.

import { chunkArray, groupBy, type GraphQLClient } from '~~/src/core'
import { getFeedOnestopId, routeQuery, type RouteGql } from '~~/src/tl'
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
  // Routes whose route Onestop ID a route from another feed shares, which may
  // be duplicates of one route; the similar-routes phase compares their trips.
  similarRouteCandidateIds: number[]
}

// The routes whose route Onestop ID routes from more than one feed carry.
function similarRouteCandidates (routes: Pick<RouteGql, 'id' | 'onestop_id' | 'feed_version'>[]): number[] {
  return [...groupBy(routes.filter(r => r.onestop_id), r => r.onestop_id).values()]
    .filter(group => new Set(group.map(getFeedOnestopId)).size > 1)
    .flatMap(group => group.map(r => r.id))
    .sort((a, b) => a - b)
}

export async function runRoutesPhase (
  config: RoutesPhaseConfig,
  client: GraphQLClient,
  emit: PhaseEmit,
  opts: PhaseOpts = {},
): Promise<RoutesPhaseResult> {
  const agencyIds: Set<number> = new Set()
  // Just what candidate selection reads, kept across batches since a route's
  // duplicates can arrive in another batch.
  const loaded: Pick<RouteGql, 'id' | 'onestop_id' | 'feed_version'>[] = []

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

    // Send progress updates in batches using the generic helper function
    for (const routeBatch of chunkArray(routeData, PROGRESS_LIMIT_ROUTES)) {
      await emit({ ...progressEvent(), partialData: { routes: routeBatch } })
    }

    for (const r of routeData) {
      loaded.push({ id: r.id, onestop_id: r.onestop_id, feed_version: r.feed_version })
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
  console.log(`[routes] ${loaded.length} routes from ${agencyIds.size} agencies`)
  done()

  return { agencyIds: [...agencyIds], similarRouteCandidateIds: similarRouteCandidates(loaded) }
}
