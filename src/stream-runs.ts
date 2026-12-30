// The run behind each streaming BFF endpoint, keyed by the endpoint's path
// under /api. Only direct mode's worker uses this table; production serves
// the route files in server/api, which each entry mirrors.
//
// TODO: before direct mode ships, make one registry serve both modes. Until
// then an entry can drift from its route file, which affects only direct
// mode, and direct mode skips the routes' request validation.

import { logMemory, requestStream, type GraphQLClient } from '~~/src/core'
import {
  runBufferPasses,
  runCensusValuesPhase,
  runDeparturesPhase,
  runFaresPhase,
  runFeedVersionsPhase,
  runFlexPhase,
  runProgressStream,
  runRoutesPhase,
  runSimilarRoutesPhase,
  runStopCensusPhase,
  runStopClustersPhase,
  runStopsPhase,
  streamScenario,
  type BufferFetchConfig,
  type CensusValuesPhaseConfig,
  type DeparturesPhaseConfig,
  type FaresPhaseConfig,
  type FeedVersionsPhaseConfig,
  type FlexPhaseConfig,
  type ProgressEmit,
  type RoutesPhaseConfig,
  type ScenarioConfig,
  type ScenarioPhaseName,
  type SimilarRoutesPhaseConfig,
  type StopCensusPhaseConfig,
  type StopClusterFetchConfig,
  type StopsPhaseConfig,
} from '~~/src/scenario'
import {
  runAnalysis,
  runWsdotLevelGeometryPhase,
  type WSDOTLevelGeometryConfig,
  type WSDOTReportConfig,
} from '~~/src/analysis/wsdot'
import { runVisionEvalAnalysisStreaming, type VisionEvalConfig } from '~~/src/analysis/visioneval'

// Reads one request body and writes the run's NDJSON into the controller.
export type StreamRun = (body: any, client: GraphQLClient, controller: ReadableStreamDefaultController) => Promise<void>

// Wraps a run that reports its own failure on the stream and closes it before
// rethrowing. The rethrow stops here, logged under `tag`: reaching
// producerStream's error backstop would discard the queued error event.
function reported<B> (
  tag: string,
  run: (body: B, client: GraphQLClient, controller: ReadableStreamDefaultController) => Promise<unknown>,
): StreamRun {
  return async (body, client, controller) => {
    await run(body, client, controller).catch(err => console.error(`[${tag}] run failed:`, err))
  }
}

// One phase inside the shared envelope; the phase is the stream's announced plan.
function phase<B> (
  name: ScenarioPhaseName,
  startMessage: string,
  run: (body: B, client: GraphQLClient, emit: ProgressEmit, onError: (error: any) => void) => Promise<unknown>,
): StreamRun {
  return reported(name, (body: B, client, controller) =>
    runProgressStream(requestStream(controller), client, { startMessage, phasePlan: [name] },
      (emit, onError) => run(body, client, emit, onError)))
}

// Each endpoint's run, by the endpoint's path under /api.
export const streamRuns = {
  'scenario': reported('scenario', async (config: ScenarioConfig, client, controller) => {
    await streamScenario(controller, config, client)
    logMemory('stream-complete')
  }),
  'wsdot': reported('wsdot', ({ config }: { config: WSDOTReportConfig }, client, controller) =>
    runAnalysis(controller, config, client)),
  'wsdot-level-geometry': phase('wsdot-geographies', 'Fetching stop buffer outlines', (config: WSDOTLevelGeometryConfig, client, emit) =>
    runWsdotLevelGeometryPhase(config, client, emit)),
  'visioneval': reported('visioneval', ({ config }: { config: VisionEvalConfig }, client, controller) =>
    runVisionEvalAnalysisStreaming(controller, config, client)),
  'buffer-geographies': phase('buffers', 'Starting buffer refetch', async (config: BufferFetchConfig, client, emit, onError) => {
    await runBufferPasses(config, client, emit, { onError })
    logMemory('buffer-stream-complete')
  }),
  'stop-clusters': phase('stop-clusters', 'Recomputing stop clusters', async (config: StopClusterFetchConfig, client, emit, onError) => {
    await runStopClustersPhase(config, client, emit, { onError })
    logMemory('stop-clusters-stream-complete')
  }),
  'scenario/census-values': phase('census-values', 'Starting census-values phase', (config: CensusValuesPhaseConfig, client, emit, onError) =>
    runCensusValuesPhase(config, client, emit, { onError })),
  'scenario/departures': phase('departures', 'Starting departures phase', (config: DeparturesPhaseConfig, client, emit, onError) =>
    runDeparturesPhase(config, client, emit, { onError })),
  'scenario/fares': phase('fares', 'Starting fares phase', (config: FaresPhaseConfig, client, emit, onError) =>
    runFaresPhase({
      ...config,
      feedVersionRouteIds: config.feedVersionRouteIds || {},
      routeStopIds: config.routeStopIds || {},
    }, client, emit, { onError })),
  'scenario/feed-versions': phase('feed-versions', 'Starting feed-versions phase', (config: FeedVersionsPhaseConfig, client, emit) =>
    runFeedVersionsPhase(config, client, emit)),
  'scenario/flex': phase('flex-areas', 'Starting flex phase', (config: FlexPhaseConfig, client, emit, onError) =>
    runFlexPhase(config, client, emit, { onError })),
  'scenario/routes': phase('routes', 'Starting routes phase', (config: RoutesPhaseConfig, client, emit, onError) =>
    runRoutesPhase(config, client, emit, { onError })),
  'scenario/similar-routes': phase('similar-routes', 'Starting similar-routes phase', (config: SimilarRoutesPhaseConfig, client, emit, onError) =>
    runSimilarRoutesPhase(config, client, emit, { onError })),
  'scenario/stop-census': phase('stop-census', 'Starting stop census phase', (config: StopCensusPhaseConfig, client, emit, onError) =>
    runStopCensusPhase(config, client, emit, { onError })),
  'scenario/stops': phase('stops', 'Starting stops phase', (config: StopsPhaseConfig, client, emit, onError) =>
    runStopsPhase(config, client, emit, { onError })),
} satisfies Record<string, StreamRun>

// A BFF endpoint's path under /api.
export type StreamEndpoint = keyof typeof streamRuns
