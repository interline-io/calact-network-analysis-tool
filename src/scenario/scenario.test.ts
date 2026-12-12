import { describe, it, expect, vi, type Mock } from 'vitest'
import type { ScenarioConfig } from './scenario'
import { ScenarioFetcher, scenarioPhasePlan } from './scenario'
import { createFailureReporter } from './phases'
import { parseDate, type Bbox, type GraphQLClient, SCENARIO_DEFAULTS } from '~~/src/core'
import type { FeedGql, FlexLocationGql } from '~~/src/tl'

/**
 * Mock GraphQL client for testing without real API calls
 */
export class MockGraphQLClient implements GraphQLClient {
  public mockQuery: Mock

  constructor () {
    this.mockQuery = vi.fn()
  }

  async query<T = any>(query: any, variables?: any): Promise<{ data?: T }> {
    return this.mockQuery(query, variables)
  }
}

describe('ScenarioFetcher', () => {
  const mockClient: MockGraphQLClient = new MockGraphQLClient()
  const config: ScenarioConfig = {
    reportName: 'Test Scenario',
    bbox: {
      sw: { lat: 45.4, lon: -122.8 },
      ne: { lat: 45.7, lon: -122.5 },
      valid: true
    } as Bbox,
    startDate: parseDate('2024-07-03'),
    endDate: parseDate('2024-07-10'),
    geographyIds: [],
    geoDatasetName: SCENARIO_DEFAULTS.geoDatasetName,
  }

  function makeFeedGql (id: string): FeedGql {
    return {
      id,
      onestop_id: `f-${id}`,
      feed_state: {
        feed_version: {
          id,
          sha1: `sha${id}`,
          feed: { id: parseInt(id, 10), onestop_id: `f-${id}` }
        }
      }
    }
  }

  const stopsResponse = {
    data: {
      stops: [{
        id: 1,
        stop_id: 'stop_1',
        stop_name: 'Test Stop',
        location_type: 0,
        geometry: { type: 'Point', coordinates: [-122.6, 45.5] },
        route_stops: []
      }]
    }
  }

  it('should handle GraphQL errors', async () => {
    // Fatal errors propagate out of fetch(); reporting them on the stream is
    // the envelope's job, not the fetcher's.
    const mockError = new Error('GraphQL Error')
    mockClient.mockQuery.mockRejectedValue(mockError)

    const fetcher = new ScenarioFetcher(config, mockClient)

    await expect(fetcher.fetch()).rejects.toThrow('GraphQL Error')
  })

  describe('feed version pagination', () => {
    const paginationConfig: ScenarioConfig = { ...config, includeFixedRoute: false, includeFlexAreas: false }

    it('makes a single query when fewer than 100 feeds are returned', async () => {
      const client = new MockGraphQLClient()
      const feeds = Array.from({ length: 5 }, (_, i) => makeFeedGql(String(i + 1)))
      client.mockQuery.mockResolvedValue({ data: { feeds } })

      const fetcher = new ScenarioFetcher(paginationConfig, client)
      await fetcher.fetch()

      expect(client.mockQuery).toHaveBeenCalledTimes(1)
    })

    it('paginates when the first page is full (100 feeds)', async () => {
      const client = new MockGraphQLClient()
      const page1 = Array.from({ length: 100 }, (_, i) => makeFeedGql(String(i + 1)))
      const page2 = Array.from({ length: 3 }, (_, i) => makeFeedGql(String(101 + i)))
      client.mockQuery
        .mockResolvedValueOnce({ data: { feeds: page1 } })
        .mockResolvedValueOnce({ data: { feeds: page2 } })

      const progressCb = vi.fn()
      const fetcher = new ScenarioFetcher(paginationConfig, client, progressCb)
      await fetcher.fetch()

      expect(client.mockQuery).toHaveBeenCalledTimes(2)
      expect(client.mockQuery.mock.calls[1]![1]).toMatchObject({ after: 100 })
      const allFvSha1s = progressCb.mock.calls
        .flatMap(([p]) => (p.partialData?.feedVersions ?? []).map((fv: { sha1: string }) => fv.sha1))
      expect(allFvSha1s).toHaveLength(103)
    })

    it('throws on a non-integer pagination cursor', async () => {
      const client = new MockGraphQLClient()
      const page = [
        ...Array.from({ length: 99 }, (_, i) => makeFeedGql(String(i + 1))),
        makeFeedGql('not-a-number'),
      ]
      client.mockQuery.mockResolvedValue({ data: { feeds: page } })

      const fetcher = new ScenarioFetcher(paginationConfig, client)
      await expect(fetcher.fetch()).rejects.toThrow('Invalid pagination cursor')
    })
  })

  describe('feed version search area', () => {
    // Geography ids from another dataset resolve to no geometry, as when the
    // WSDOT panel picks a different TIGER vintage than the query page.
    it('falls back to the bbox when the geography ids resolve to no geometry', async () => {
      const client = new MockGraphQLClient()
      client.mockQuery
        .mockResolvedValueOnce({ data: { census_datasets: [{ geographies: [] }] } })
        .mockResolvedValueOnce({ data: { feeds: [] } })

      const areaConfig: ScenarioConfig = { ...config, geographyIds: [11], includeFixedRoute: false, includeFlexAreas: false }
      await new ScenarioFetcher(areaConfig, client).fetch()

      expect(client.mockQuery).toHaveBeenCalledTimes(2)
      expect(client.mockQuery.mock.calls[1]![1].where.bbox).toEqual({ min_lon: -122.8, min_lat: 45.4, max_lon: -122.5, max_lat: 45.7 })
    })
  })

  describe('concurrent flex fetching', () => {
    function makeFlexLocationGql (): FlexLocationGql {
      return {
        id: 1,
        location_id: 'loc-1',
        feed_onestop_id: 'f-test',
        geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] },
        stop_times: [{
          pickup_type: 0,
          drop_off_type: 0,
          trip: {
            trip_id: 'trip-1',
            route: {
              id: 1,
              route_id: 'route-1',
              route_type: 3,
              agency: { agency_id: 'agency-1', agency_name: 'Test Agency' }
            }
          }
        }]
      }
    }

    const flexConfig: ScenarioConfig = { ...config, includeFixedRoute: false, includeFlexAreas: true }

    const threeFeedsResponse = { data: { feeds: [makeFeedGql('1'), makeFeedGql('2'), makeFeedGql('3')] } }

    function flexResponse (withLocations: boolean) {
      return {
        data: {
          feed_versions: [{
            id: 1,
            sha1: 'sha1',
            feed: { id: 1, onestop_id: 'f-test' },
            locations: withLocations ? [makeFlexLocationGql()] : []
          }]
        }
      }
    }

    it('streams flex areas per feed, skipping feeds with no active locations', async () => {
      const client = new MockGraphQLClient()
      // Each feed version gets two queries: flexLocationQuery + flexStopTimesQuery
      const emptyStopTimesResponse = { data: { feed_versions: [{ locations: [] }] } }
      client.mockQuery
        .mockResolvedValueOnce(threeFeedsResponse) // feed versions
        .mockResolvedValueOnce(flexResponse(true)) // fv1: has flex areas
        .mockResolvedValueOnce(flexResponse(false)) // fv2: no locations
        .mockResolvedValueOnce(flexResponse(true)) // fv3: has flex areas
        .mockResolvedValue(emptyStopTimesResponse) // stop-times queries (one per fv)

      const progressCb = vi.fn()
      const fetcher = new ScenarioFetcher(flexConfig, client, progressCb)
      await fetcher.fetch()

      const flexProgressCalls = progressCb.mock.calls.filter(([p]) => p.partialData?.flexAreas?.length > 0)
      expect(flexProgressCalls).toHaveLength(2)
    })

    it('reports per-feed errors but completes processing of remaining feeds', async () => {
      const client = new MockGraphQLClient()
      // Each feed version gets two queries: flexLocationQuery + flexStopTimesQuery.
      // fv2 errors on the location query so its stop-times query is never issued.
      const emptyStopTimesResponse = { data: { feed_versions: [{ locations: [] }] } }
      client.mockQuery
        .mockResolvedValueOnce(threeFeedsResponse) // feed versions
        .mockResolvedValueOnce(flexResponse(true)) // fv1: success (location)
        .mockRejectedValueOnce(new Error('network timeout')) // fv2: error (location)
        .mockResolvedValueOnce(flexResponse(true)) // fv3: success (location)
        .mockResolvedValue(emptyStopTimesResponse) // fv1 + fv3 stop-times queries

      // Composed the way the envelope composes it: the failure reporter is the
      // run's, and the fetcher receives its onError as the per-task hook.
      const progressCb = vi.fn()
      const failures = createFailureReporter(client, p => progressCb(p), () => 'flex-areas')
      const fetcher = new ScenarioFetcher(flexConfig, client, progressCb, { onError: failures.onError })
      await fetcher.fetch()
      failures.dispose()

      // A per-feed failure is reported on the progress stream, not as a fatal
      // error, so the remaining feeds still finish.
      const reported = progressCb.mock.calls.flatMap(([p]) => p.requestErrors ?? [])
      expect(reported).toHaveLength(1)
      expect(reported[0].message).toBe('network timeout')
      const flexProgressCalls = progressCb.mock.calls.filter(([p]) => p.partialData?.flexAreas?.length > 0)
      expect(flexProgressCalls).toHaveLength(2)
    })
  })

  describe('departures', () => {
    // The route -> trips query is the only one taking route ids plus a stop filter.
    function departureCalls (client: MockGraphQLClient) {
      return client.mockQuery.mock.calls
        .map(([, vars]) => vars)
        .filter(vars => vars && 'ids' in vars && 'stopIds' in vars && 'dates' in vars)
    }

    // A stop served by the given routes, so the stops phase yields route ids.
    function stop (id: number, routeIds: number[]) {
      return {
        ...stopsResponse.data.stops[0],
        id,
        route_stops: routeIds.map(rid => ({ route_id: rid, agency_id: 1 })),
      }
    }

    it('fetches departures by default', async () => {
      const client = new MockGraphQLClient()
      client.mockQuery
        .mockResolvedValueOnce({ data: { feeds: [makeFeedGql('1')] } })
        .mockResolvedValueOnce({ data: { stops: [stop(1, [10])] } })
        .mockResolvedValue({ data: {} }) // departure queries

      const fetcher = new ScenarioFetcher({ ...config, includeFlexAreas: false }, client)
      await fetcher.fetch()

      // The 8-day range chunks into two 7-day departure windows
      expect(departureCalls(client)).toHaveLength(2)
    })

    it('sends only a route\'s own stops', async () => {
      const client = new MockGraphQLClient()
      client.mockQuery
        .mockResolvedValueOnce({ data: { feeds: [makeFeedGql('1')] } })
        .mockResolvedValueOnce({ data: { stops: [stop(1, [10]), stop(2, [10, 20]), stop(3, [20])] } })
        .mockResolvedValue({ data: {} })

      const fetcher = new ScenarioFetcher({ ...config, includeFlexAreas: false }, client)
      await fetcher.fetch()

      const tripCalls = departureCalls(client)
      // 2 routes x 2 seven-day windows over the 8-day range
      expect(tripCalls).toHaveLength(4)
      for (const vars of tripCalls) {
        expect(vars.stopIds).toEqual(vars.ids[0] === 10 ? [1, 2] : [2, 3])
      }
    })
  })

  describe('includeCensus', () => {
    // tableDatasetName + aggregateLayer enable the census-values stage.
    const censusConfig: ScenarioConfig = {
      ...config,
      includeFixedRoute: false,
      includeFlexAreas: false,
      tableDatasetName: 'acsdt5y2021',
      aggregateLayer: 'tract',
    }

    // stopBufferRadius + tableDatasetName (no aggregateLayer) enable only
    // the buffer passes.
    const bufferConfig: ScenarioConfig = {
      ...config,
      includeFlexAreas: false,
      tableDatasetName: 'acsdt5y2021',
      stopBufferRadius: 400,
    }

    it('fetches census values by default', async () => {
      const client = new MockGraphQLClient()
      client.mockQuery
        .mockResolvedValueOnce({ data: { feeds: [makeFeedGql('1')] } })
        .mockResolvedValue({ data: {} })

      const fetcher = new ScenarioFetcher(censusConfig, client)
      await fetcher.fetch()

      expect(client.mockQuery).toHaveBeenCalledTimes(2)
      expect(client.mockQuery.mock.calls[1]![1]).toMatchObject({ tableNames: expect.any(Array) })
    })

    it('skips census values when includeCensus is false', async () => {
      const client = new MockGraphQLClient()
      client.mockQuery.mockResolvedValueOnce({ data: { feeds: [makeFeedGql('1')] } })

      const fetcher = new ScenarioFetcher({ ...censusConfig, includeCensus: false }, client)
      await fetcher.fetch()

      expect(client.mockQuery).toHaveBeenCalledTimes(1)
    })

    it('runs buffer passes by default', async () => {
      const client = new MockGraphQLClient()
      client.mockQuery
        .mockResolvedValueOnce({ data: { feeds: [makeFeedGql('1')] } })
        .mockResolvedValueOnce(stopsResponse)
        .mockResolvedValue({ data: {} })

      const fetcher = new ScenarioFetcher(bufferConfig, client)
      await fetcher.fetch()

      // feeds + stops + per-stop buffer chunk + aggregation union
      expect(client.mockQuery).toHaveBeenCalledTimes(4)
    })

    it('skips buffer passes when includeCensus is false', async () => {
      const client = new MockGraphQLClient()
      client.mockQuery
        .mockResolvedValueOnce({ data: { feeds: [makeFeedGql('1')] } })
        .mockResolvedValueOnce(stopsResponse)

      const fetcher = new ScenarioFetcher({ ...bufferConfig, includeCensus: false }, client)
      await fetcher.fetch()

      expect(client.mockQuery).toHaveBeenCalledTimes(2)
    })
  })

  describe('scenarioPhasePlan', () => {
    // The plan is also the execution gate (PHASE_ENABLED), so these
    // permutations pin which phases run for a given config.
    const fullConfig: ScenarioConfig = {
      ...config,
      tableDatasetName: 'acsdt5y2021',
      aggregateLayer: 'tract',
      stopBufferRadius: 400,
    }

    it('includes every phase for a fully-enabled config', () => {
      expect(scenarioPhasePlan(fullConfig)).toEqual(
        ['feed-versions', 'stops', 'stop-census', 'routes', 'similar-routes', 'departures', 'buffers', 'flex-areas', 'fares', 'census-values'])
    })

    it('drops all fixed-route phases when includeFixedRoute is false, keeping fares for flex', () => {
      expect(scenarioPhasePlan({ ...fullConfig, includeFixedRoute: false })).toEqual(
        ['feed-versions', 'flex-areas', 'fares', 'census-values'])
    })

    it('drops fares only when both fixed-route and flex are off', () => {
      expect(scenarioPhasePlan({ ...fullConfig, includeFixedRoute: false, includeFlexAreas: false })).toEqual(
        ['feed-versions', 'census-values'])
    })

    it('drops buffers and census-values when includeCensus is false', () => {
      expect(scenarioPhasePlan({ ...fullConfig, includeCensus: false })).toEqual(
        ['feed-versions', 'stops', 'stop-census', 'routes', 'similar-routes', 'departures', 'flex-areas', 'fares'])
    })

    it('drops buffers but keeps census-values when radius is 0', () => {
      expect(scenarioPhasePlan({ ...fullConfig, stopBufferRadius: 0 })).toEqual(
        ['feed-versions', 'stops', 'stop-census', 'routes', 'similar-routes', 'departures', 'flex-areas', 'fares', 'census-values'])
    })

    it('drops the aggregation-layer phases but keeps buffers without an aggregateLayer', () => {
      expect(scenarioPhasePlan({ ...fullConfig, aggregateLayer: undefined })).toEqual(
        ['feed-versions', 'stops', 'routes', 'similar-routes', 'departures', 'buffers', 'flex-areas', 'fares'])
    })

    it('drops similar-routes when detectDuplicateRoutes is false', () => {
      expect(scenarioPhasePlan({ ...fullConfig, detectDuplicateRoutes: false })).toEqual(
        ['feed-versions', 'stops', 'stop-census', 'routes', 'departures', 'buffers', 'flex-areas', 'fares', 'census-values'])
    })

    it('drops flex when includeFlexAreas is false', () => {
      expect(scenarioPhasePlan({ ...fullConfig, includeFlexAreas: false })).toEqual(
        ['feed-versions', 'stops', 'stop-census', 'routes', 'similar-routes', 'departures', 'buffers', 'fares', 'census-values'])
    })
  })

  it('runs per-phase completion ticks for every planned phase', async () => {
    const client = new MockGraphQLClient()
    client.mockQuery
      .mockResolvedValueOnce({ data: { feeds: [makeFeedGql('1')] } })
      .mockResolvedValueOnce(stopsResponse)
      .mockResolvedValue({ data: { stops: [] } }) // departure queries

    // Announcing the plan is the stream envelope's job; the fetcher's is
    // executing it, with the derived plan as the default.
    const plan = scenarioPhasePlan({ ...config, includeFlexAreas: false })
    expect(plan).toEqual(['feed-versions', 'stops', 'routes', 'similar-routes', 'departures', 'fares'])

    const progressCb = vi.fn()
    const fetcher = new ScenarioFetcher({ ...config, includeFlexAreas: false }, client, progressCb)
    await fetcher.fetch()

    const events = progressCb.mock.calls.map(([p]) => p)
    // Every planned phase reports a completed progress slice
    for (const phase of plan) {
      const done = events.some(p =>
        p.phaseProgress?.phase === phase
        && p.phaseProgress.total > 0
        && p.phaseProgress.completed >= p.phaseProgress.total)
      expect(done, `phase ${phase} should reach completion`).toBe(true)
    }
  })

  it('should call progress callback during fetch', async () => {
    // Mock first call returns one stop, second call returns empty to end recursion
    mockClient.mockQuery
      .mockResolvedValueOnce({ data: { stops: [
        {
          id: 1,
          stop_id: 'stop_1',
          stop_name: 'Test Stop',
          location_type: 0,
          geometry: { type: 'Point', coordinates: [-122.6, 45.5] },
          route_stops: []
        }
      ] } })
      .mockResolvedValue({ data: { stops: [] } }) // All subsequent calls return empty

    const progressCallback = vi.fn()
    const fetcher = new ScenarioFetcher(config, mockClient, progressCallback)

    await fetcher.fetch()

    expect(progressCallback).toHaveBeenCalled()
    // Completion is the stream envelope's frame, not the fetcher's: the
    // fetcher never claims the run is done, since an analysis stage may still
    // be layered after its phases.
    expect(progressCallback).not.toHaveBeenCalledWith(
      expect.objectContaining({ currentStage: 'complete' })
    )
  })
})
