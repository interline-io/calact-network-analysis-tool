// Standalone similar-routes phase: compares the trips of explicit route ids
// with those of the routes in other feeds sharing their route Onestop IDs
// (the routes phase's similarRouteCandidateIds).

import { createError } from 'h3'
import type { SimilarRoutesPhaseConfig } from '~~/src/scenario'
import { runSimilarRoutesPhase } from '~~/src/scenario'
import { streamPhaseResponse } from '~~/server/utils/phase-stream'

export default defineEventHandler(async (event) => {
  const config: SimilarRoutesPhaseConfig = await readBody(event)

  if (!Array.isArray(config.routeIds)) {
    throw createError({ statusCode: 400, statusMessage: 'routeIds must be an array' })
  }

  return streamPhaseResponse(event, 'similar-routes', 'Starting similar-routes phase', (client, emit, onError) =>
    runSimilarRoutesPhase(config, client, emit, { onError }))
})
