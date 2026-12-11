// Standalone feed-versions phase: the feed versions a run uses. Output feeds
// the stops and flex phases.

import { createError } from 'h3'
import type { FeedVersionsPhaseConfig } from '~~/src/scenario'
import { hasSearchArea } from '~~/src/core'
import { runFeedVersionsPhase } from '~~/src/scenario'
import { streamPhaseResponse } from '~~/server/utils/phase-stream'

export default defineEventHandler(async (event) => {
  const config: FeedVersionsPhaseConfig = await readBody(event)

  if (!hasSearchArea(config)) {
    throw createError({ statusCode: 400, statusMessage: 'One of bbox, geographyIds or polygon must be provided' })
  }
  if (!config.geoDatasetName) {
    throw createError({ statusCode: 400, statusMessage: 'geoDatasetName is required' })
  }

  return streamPhaseResponse(event, 'feed-versions', 'Starting feed-versions phase', async (client, emit, _onError, refuse) => {
    const resolved = await runFeedVersionsPhase(config, client, emit)
    if ('problem' in resolved) {
      refuse(resolved.problem)
    }
  })
})
