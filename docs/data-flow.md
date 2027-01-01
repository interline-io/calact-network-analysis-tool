# Scenario data flow

> Describes the current scenario-fetching pipeline. Useful as a reference when adding new passes or debugging streaming behavior.

## Big picture

```
Browser SPA              Nitro server endpoint            Transitland GraphQL
─────────────            ───────────────────────          ──────────────────
useScenarioRun
  ┌──────────────┐  POST  ┌────────────────────┐  query  ┌──────────────┐
  │ POST /api/   │ ─────▶ │ scenario.post.ts   │ ──────▶ │  /query      │
  │ scenario     │        │   streamScenario() │ ◀────── │              │
  │              │ ◀───── │                    │  data   └──────────────┘
  └──────────────┘ NDJSON └────────────────────┘
       │                       (ScenarioFetcher
       ▼                        + ScenarioStreamSender)
  ScenarioStreamReceiver
       │
       ▼
  ScenarioDataReceiver
  (accumulates stops/routes/
   feedVersions/departures/
   flex/censusGeographies)
       │
       ▼
  Reactive props on
  pages/tne.vue → cal-* components
```

- Browser kicks off a single POST to `server/api/scenario.post.ts` with a `ScenarioConfig`.
- The endpoint wraps `streamScenario(controller, config, client)` from `src/scenario/scenario.ts` and sets `content-type: application/x-ndjson`.
- The server side runs `ScenarioFetcher.fetch()`. Each progress event is serialized as one JSON line and pushed through the stream by `ScenarioStreamSender`.
- The browser's `ScenarioStreamReceiver` parses NDJSON line-by-line and dispatches into a `ScenarioDataReceiver`, which accumulates partial results into the typed maps/arrays the UI renders from.
- SSR is disabled (`ssr: false`) — this is a pure SPA. The Nitro endpoint exists only to (a) hold the GraphQL API key and (b) compose the multi-pass fetch logic in one place.

## ScenarioConfig (request shape)

`ScenarioConfig` (defined in `src/scenario/scenario.ts`) is the single object that drives every pass:

| Field | Used by |
|---|---|
| `bbox` or `geographyIds` | feed-versions (resolves bbox), stops (location filter), census-values |
| `startDate` / `endDate` | schedules (per-day date matrix), flex-areas (active service date) |
| `aggregateLayer` + `tableDatasetName` + `geoDatasetName` | census-values (skipped if either is unset) |
| `includeFixedRoute` (default true) | gates stops + routes + schedules |
| `includeFlexAreas` (default true) | gates flex-areas |
| `stopLimit` | tuning knob for stop pagination |

## ScenarioFetcher orchestration

`fetchMain()` (`src/scenario/scenario.ts:549`) runs passes in this order:

1. **`fetchFeedVersions()`** — sequential, must run first, since the stops and flex passes query by its feed versions.
2. If `includeFixedRoute`:
   - Enqueue one `stopFetchQueue` task per feed version. **All three queues below run concurrently**: stop fetches enqueue route fetches and stop-departure fetches as they discover IDs, so the queues drain in parallel.
   - **Stops + Routes + Schedules** all run concurrently from there.
   - Awaited via `stopFetchQueue.wait()`, `routeFetchQueue.wait()`, `stopDepartureQueue.wait()`.
3. **Flex-areas** and **census-values** run concurrently via `Promise.all([fetchFlexAreas(), fetchCensusValues()])`, since neither depends on the other.
4. Final `updateProgress('complete', false)`.

Concurrency: one `TaskQueue<T>` per queue-driven pass, each capped at `maxConcurrentRequests = 8`. Each queue has its own task type and its own dispatcher method.

## Passes

| # | Stage name | Method | Concurrency | What it does |
|---|---|---|---|---|
| 1 | `feed-versions` | `fetchFeedVersions()` | sequential, 1 query (or 2 if `geographyIds` is set — fetches admin polygons first, then bbox-derived feed versions) | Finds the active `FeedVersion`s for the query area and date range. For admin-boundary queries it searches for feeds within a bbox computed around the boundaries; the stops and census passes send the `geographyIds` themselves. |
| 2 | `stops` | `fetchStops(task)` via `stopFetchQueue` | up to 8 in flight | Per feed version, paginates `stops(limit, after, where: {feed_version_sha1, location: {bbox|geography_ids}})`. Each page batches `PROGRESS_LIMIT_STOPS = 1000` stops per progress event. Each stop carries nested `route_stops` so we discover route IDs without an extra hop. Census geographies used to ride along here too; they are now pass 3, so route IDs are not held up by them. |
| 3 | `stop-census` | `runStopCensusPhase()` | up to 8 in flight, concurrent with routes and schedules | Only the aggregation layer's geography for each stop, via `stops(ids: [...])` batched at 1000 — the server's maximum, and its default is 100 whether or not ids are given. Depends only on the stop ids, so it overlaps routes and schedules rather than gating them. Skipped without an `aggregateLayer`; changing that layer re-runs this pass alone. |
| 4 | `routes` | `fetchRoutes(task)` via `routeFetchQueue` | up to 8 in flight | One query per route ID batch (a single `routes(ids: [...])` per feed version). Routes-IDs come from the stops step's `route_stops`. `fetchedRouteIds` deduplicates pre-emptively so the same route isn't re-requested. |
| 5 | `similar-routes` | `runSimilarRoutesPhase()` | up to 8 in flight, after routes; concurrent with schedules | Compares the routes whose route Onestop ID a route from another feed shares, so the result filter can hide duplicates of a route (`duplicate-routes.ts`). One query per `(route batch, date-window)` task, on the schedules pass's dates, selects each trip's service dates, first stop time and stop, and frequencies. `route-match.ts` pairs trip runs by start (as moments in the agency's timezone) and first stop, and relates each pair of routes. The pass emits `similarRoutes` once, even when empty. Skipped when the query turns off `detectDuplicateRoutes`. |
| 6 | `schedules` | `fetchRouteTrips(task)` via the departures queue | up to 8 in flight | One query per `(route batch, date-window)` task, entering via `route -> trips -> stop_times`. Routes are batched at `TRIP_ROUTE_BATCH_SIZE = 1`, dates chunked into 7-day windows, and each request filters stop times to just the stops that route serves in the scenario. Trips state their `service_dates` once; the client fans them back out into `StopDepartureTuple` (a memory-tight `[stop_id, service_date, time_seconds, trip_id, direction, route_id, pickup_type]` array) and accumulates them into `StopDepartureCache`. Trip-ID strings are stripped from the wire format and shipped separately in a sidecar `tripIdStrings` map (one entry per unique trip). |
| 7 | `flex-areas` | `fetchFlexArea(fv)` via `flexFetchQueue` | up to 8 in flight, concurrent with census-values | One pass per feed version: fetches GTFS-Flex `Location` objects + slim multi-date `stop_times` to populate `FlexDepartureCache`. Same week-window chunking as schedules. |
| 8 | `census-values` | `fetchCensusValues()` | one query, concurrent with flex-areas | When `tableDatasetName` + `aggregateLayer` are both set: calls `fetchCensusIntersection` at the user's `aggregateLayer`, returning per-geography `intersection_area` + raw ACS values for `REQUIRED_ACS_TABLES`. The intersection is with the query area: the bbox, or for admin-boundary queries the union of the `geographyIds`, which the server computes. Skipped otherwise. Powers the choropleth, aggregation table, and census details panel. |

Terminal stages on the wire: `complete` (final event), `ready` (initial event with `config`), `extra` (out-of-band debug payloads).

### Departures are dated by GTFS service date

GTFS counts a trip's stop times from the start of its *service date*, and runs past `24:00:00` after midnight. A bus leaving at 1 AM on Saturday, on Friday's schedule, is Friday's `25:00:00`. Trips can start after midnight as well as run past it.

Departures keep both values as the feed gives them, from the API through the wire format, `StopDepartureCache` and `RouteDepartureIndex`. Two rules say how to read them:

- **Counting service goes by service date.** Stop visits, trip counts, headways, trip lists, and the day and time filters all read a date's own schedule, for stops and routes alike. Friday means Friday's schedule, including its buses after midnight.
- **Connecting service goes by local time.** The Transfer Analyst and the stop clusters' transfer time compare when two buses are really at a stop, which can pair Friday's `24:10:00` with Saturday's `00:15:00`.

`src/tl/local-time.ts` is the only code that converts between the two. `localTime` turns a service date and GTFS seconds into a count of seconds that runs on from one date to the next, so Friday's `25:00:00` and Saturday's `01:00:00` are equal. `calendarDate` and `calendarTime` give the calendar date and the time of day. Code that needs a real date or time calls these rather than working out its own.

A time-of-day window (`TimeWindow`) tests the hour of the clock. An end no later than the start is on the next day, so its seconds pass `86400`. When counting service, `inTimeWindow` matches `24:30:00` both in 11 PM to 1 AM and in 12 AM to 1 AM. `windowMidnight` gives the midnight of the day whose window holds a time, in GTFS seconds or local time.

Consequences worth knowing:

- The API's `dates` argument takes calendar dates, and returns the trips running on them with their service dates. The departures phase asks for a range's calendar dates and the day after, for the last service date's trips past midnight. Each request keeps only what departs on its own dates, so a departure comes from one request. Explicit `dates` are fetched as given.
- The cache therefore also holds service outside a range: the night before its first date, and the day after its last. Only code that compares local times reads those departures.
- Anything bucketing by hour must fold 24+ back into range rather than taking `floor(seconds / 3600)` directly. WSDOT's `parseHour` does this.
- WSDOT's levels count by calendar date and hour: `WSDOTFrequencyAggregator` files each departure under `calendarDate`. Its night segments span midnight by counting hours from midnight of the analyzed weekday and running past 24, resolving hours `>= 24` against the following day's data at `hour % 24`.

## Streaming wire protocol

- One JSON object per line (NDJSON). Each object is a `ScenarioProgress` with `currentStage`, optional `currentStageMessage`, optional progress counters, and optional `partialData` (any of `stops`, `stopCensusGeographies`, `routes`, `feedVersions`, `stopDepartures`, `flexAreas`, `flexDepartures`, `tripIdStrings`, `censusGeographies`).
- Sender side: `ScenarioStreamSender` (in `src/scenario/scenario.ts`) is the queue's `onProgress` adapter — it wraps each progress event into a JSON line and writes it to the response stream.
- Receiver side: `ScenarioStreamReceiver` reads NDJSON via `multiplexStream`, hands events to `ScenarioDataReceiver` which merges incoming partials into the accumulated `ScenarioData`. Two-stream multiplexing (`runScenarioFetcher`) lets a single fetch simultaneously stream to the network *and* accumulate locally.
- The wire format intentionally drops large strings. Two examples:
  - `StopDepartureTuple` is a 6-element array (no `__typename`, no nested objects). Trip IDs are integers; the `tripId → string` mapping is shipped as a sidecar map.
  - Census `geometries` are not included in `census-values`. Geometries come from `geographyLayerQuery` later, on demand, only for the layer the choropleth is rendering.

## Caches and memory shape

The receiver maintains:

- `stops: StopGql[]`, `routes: RouteGql[]`, `feedVersions: FeedVersion[]` — append-only arrays.
- `stopDepartureCache: StopDepartureCache` — internally a `Map` of stop id to service date to departures, for fast per-stop lookup.
- `flexDepartureCache: FlexDepartureCache` — same shape for flex.
- `flexAreas: FlexAreaFeature[]`.
- `tripIdStrings: Map<number, string>` (sidecar).
- `censusGeographies: Map<string, CensusGeographyData>` keyed by GEOID.

Memory tracking via `logMemory(stage)` calls bookend each pass (`fetchMain-start`, `after-feed-versions`, `after-stops`, `after-routes`, `after-departures`, `after-flex-and-census`, `fetchMain-complete`).

## Progress UI

The browser maps each `currentStage` to a status line in `cal-scenario-loading.vue`. Stage transitions drive the progress text; `feedVersionProgress` and `stopDepartureProgress` counters drive any percentage indicators.

## Where to plug in a new pass

If you're adding a new pass:

1. Define a new value for `ScenarioProgress['currentStage']` (the union literal in `src/scenario/scenario.ts`).
2. Add a private async method on `ScenarioFetcher` that calls `this.updateProgress(stage, true, partialData?)` and emits its results.
3. Decide where it fits in `fetchMain()`:
   - Sequential after `fetchFeedVersions` if you need its feed versions.
   - Concurrent in the existing `Promise.all([fetchFlexAreas, fetchCensusValues])` block if you need only the config's query area.
   - Inside the fixed-route block (after `stopFetchQueue.wait()`) if you need the full stop/route/agency set.
4. If the pass dispatches many small queries, follow the `TaskQueue<T>` + `chunkArray` pattern used by stops/routes/schedules/flex.
5. Extend `ScenarioData` and the receiver's merge logic for the new partial-data field. Keep the wire format slim (drop strings/geometries that aren't needed downstream).
6. Add a status line for the new stage in `cal-scenario-loading.vue`.

## Key files

- `src/scenario/scenario.ts` — ScenarioFetcher, streaming senders/receivers, all pass definitions.
- `src/scenario/scenario-filter.ts` — post-fetch client-side filtering (frequency, agency, time-of-day, weekday, fare).
- `src/core/stream.ts` — generic stream multiplexing primitives.
- `src/core/task-queue.ts` — concurrency-capped task queue used by every pass that fans out.
- `src/core/census-intersection.ts` — the shared `fetchCensusIntersection` helper used by `fetchCensusValues` and the WSDOT analysis.
- `server/api/scenario.post.ts` — the Nitro endpoint that wraps `streamScenario`.
- `app/composables/useScenarioRun.ts` and `useScenarioStream.ts` — a browse run in the browser: POST to the endpoint and consume the NDJSON stream.
