// Phase 3: the aggregation layer's census geography for each stop. Depends
// only on the stop ids, so it runs alongside routes and departures rather than
// gating them the way riding on the stop query did.

import { censusGeographyName, chunkArray, type GraphQLClient } from '~~/src/core'
import { stopCensusQuery, type StopCensusGeography } from '~~/src/tl'
import { phaseQueue, type PhaseEmit, type PhaseOpts } from './common'

// Ids per request. The server's root `stops` limit maxes out here and truncates
// silently above it, and it applies whether or not ids are given.
export const STOP_ID_BATCH_SIZE = 1000

export interface StopCensusPhaseConfig {
  stopIds: number[]
  geoDatasetName: string
  // The single layer to fetch. Every consumer reads one layer, so a layer
  // change re-runs this phase rather than the whole scenario.
  censusLayer: string
}

// One batch of stops' geographies at one layer, named. One entry per stop asked
// about, including stops in no geography of the layer. That makes a short
// response detectable: the nested limit is a cap across the server's whole
// dataloader batch, not a per-stop one, so truncation would otherwise look like
// a region with no census at all.
export async function fetchStopCensusGeographies (
  { stopIds, geoDatasetName, censusLayer }: StopCensusPhaseConfig,
  client: GraphQLClient,
): Promise<[number, StopCensusGeography[]][]> {
  const response = await client.query<{
    stops: { id: number, census_geographies: StopCensusGeography[] }[]
  }>(stopCensusQuery, {
    ids: stopIds,
    limit: stopIds.length,
    dataset: geoDatasetName,
    layer: censusLayer,
  })
  const stops = response.data?.stops || []
  if (stops.length !== stopIds.length) {
    console.warn(`[stop-census] asked for ${stopIds.length} stops, got ${stops.length} — ${censusLayer} results may be truncated`)
  }
  return stops.map(stop => [stop.id, (stop.census_geographies || []).map(g => ({
    ...g,
    name: censusGeographyName(g.layer_name, g.geoid, g.name),
  }))])
}

export async function runStopCensusPhase (
  config: StopCensusPhaseConfig,
  client: GraphQLClient,
  emit: PhaseEmit,
  opts: PhaseOpts = {},
): Promise<void> {
  const { queue, progressEvent, done } = phaseQueue<number[]>('stop-census', emit, chunk => fetchChunk(chunk), opts)

  async function fetchChunk (stopIds: number[]): Promise<void> {
    const entries = await fetchStopCensusGeographies({ ...config, stopIds }, client)
    await emit({ ...progressEvent(), partialData: { stopCensusGeographies: entries } })
  }

  queue.enqueue(chunkArray(config.stopIds, STOP_ID_BATCH_SIZE))
  await queue.run()
  console.log(`[stop-census] ${config.censusLayer} geographies for ${config.stopIds.length} stops`)
  await done()
}
