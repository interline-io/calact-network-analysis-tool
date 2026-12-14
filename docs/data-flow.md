# Scenario data flow

> Describes the current scenario-fetching pipeline. Useful as a reference when adding new phases or debugging streaming behavior. The diagrams are Mermaid, which GitHub renders, as does VS Code's Markdown preview with the Markdown Preview Mermaid Support extension.

## Big picture

A browse run starts on the page and streams back to the browser as NDJSON. `useScenario.runQuery` runs the preflight, then `useScenarioRun` creates a `ScenarioDataReceiver` and hands the run to `useScenarioStream`. `useOpenStream` posts the run's `ScenarioConfig` to `server/api/scenario.post.ts`, which runs `ScenarioFetcher` inside the stream envelope, `runProgressStream`. The envelope writes each progress event as one JSON line, and `ScenarioStreamReceiver` reads each line into the receiver.

- SSR is disabled (`ssr: false`), so the page is a pure SPA. The Nitro route holds the GraphQL API key and runs the phases on the server.
- The route types the stream `application/json`, not `application/x-ndjson`: the edge compresses only the content types on its default list, and that list leaves out NDJSON.
- In the debug menu's direct and hybrid fetch modes, `useOpenStream` starts a worker, `app/workers/stream-run.worker.ts`, which runs the same `streamScenario` from `src/stream-runs.ts` in the browser. The worker sends its GraphQL requests through the API proxy, to the hybrid backend in hybrid mode.
- A comparison takes the same path on a second `useScenario`, with its own stream state.
- The WSDOT reports share `useScenarioStream`, `useOpenStream`, the envelope and `ScenarioFetcher`. They post to `server/api/wsdot.post.ts`, read the stream into a `WSDOTReportDataReceiver`, and call the page's preflight inside their fetch, so a query that fails the preflight declines the fetch.

### A run that loads

Run Browse Query calls the page's `runQuery`, which hands the run to `useScenario.runQuery`. The preflight runs first, then the page opens the Map tab and `useScenarioStream` opens the loading modal. The route runs the phases in the run's plan and streams their results back as they arrive. The receiver merges each event's `partialData`, and `foldProgress` updates the modal. The data loads only after the stream ends with `complete`, and `useScenarioRun` then filters the data into `scenarioFilterResult`, which the map and reports draw.

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  participant Page as tne.vue
  participant Scn as useScenario<br>runQuery · preflight
  participant Run as useScenarioRun
  participant Str as useScenarioStream<br>runQuery · run
  participant Open as useOpenStream
  participant API as scenario.post.ts
  participant Fetch as ScenarioFetcher<br>and its phases
  participant Rcv as ScenarioDataReceiver

  Page->>Scn: runQuery(successToast, onStart)
  Scn->>Scn: preflight()
  Note over Scn: Waits for the area, then<br>checkInputs() through Apollo
  Scn->>Page: onStart(): open the Map tab
  Scn->>Run: runQuery(successToast)
  Run->>Str: runQuery(fetchScenario, successToast)
  Note over Str: ++queryToken,<br>open the loading modal
  Str->>Run: fetch(), which is fetchScenario()
  Note over Run: hasSearchArea(),<br>pinScenarioInputs(), then<br>a new receiver as scenarioReceiver
  Run->>Str: run(receiver, 'scenario', config)
  Note over Str: Abort any previous run,<br>then resetState()
  Str->>Open: openStream('scenario', config, signal)
  Open->>API: POST /api/scenario
  Note over Open,API: Direct and hybrid fetch modes run<br>the same streamScenario()<br>in a browser worker instead
  Open-->>Str: response.body
  rect rgb(207, 224, 251)
    Str->>Rcv: processStream(body, gateReceiver(receiver, signal))
    Note over API: streamScenario() runs<br>the envelope, runProgressStream()
    API->>Rcv: 'ready', with the phase plan
    API->>Fetch: fetch()
    loop each phase in the plan, feed-versions first
      Fetch->>Rcv: emit(progress), one NDJSON line each
      Rcv->>Run: onProgress(progress)
      Run->>Str: foldProgress(progress)
    end
    Fetch-->>API: no refusal
    API->>Rcv: 'complete', then close
    Rcv-->>Str: { success: true }
  end
  rect rgb(212, 239, 217)
    Note over Str: 'Finalizing results...', then afterPaint()
    Str->>Rcv: onComplete()
    Rcv->>Run: scenarioData = getCurrentData()
    Note over Run: The result filter sets scenarioFilterResult,<br>which the map and reports draw
    Str-->>Run: true
    Note over Run: runInputs =<br>the pinned inputs
    Run-->>Str: true
    Str->>Page: Success toast, close the modal
  end
  Scn-->>Page: { problems: [] }
```

### How a run ends

A run shows its success toast only when its stream ends with `complete` and no request failed. The diagrams below show every other way a run ends, grouped by when the run stops. A run that fails loads nothing, unless its only failures are requests, and the page keeps the results it already had. A failure after the request goes out holds the loading modal open and makes the modal closable, so the user sees the report.

#### Before the stream opens

When the preflight finds problems, nothing runs: the page's `reportCheck` lists the problems in a notice, or shows a toast when a check's request fails. A comparison that fails the preflight exits instead: a notice lists its problems and offers to open the query in a new tab, or a toast shows the error. A clear during the preflight also stops the run, since `useScenario.runQuery` checks its `clears` count once the preflight resolves. `fetchScenario` declines a config without a search area. A request that fails to open throws through `run` and `fetchScenario`, and `useScenarioStream.runQuery` catches the error. In direct and hybrid fetch modes, `openStream` returns the worker's stream at once, so a failure to start arrives as a read error on the stream.

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  participant Page as tne.vue
  participant Scn as useScenario<br>runQuery · preflight
  participant Run as useScenarioRun
  participant Str as useScenarioStream<br>runQuery · run
  participant Open as useOpenStream
  participant API as scenario.post.ts

  Page->>Scn: runQuery(successToast, onStart)
  Scn->>Scn: preflight()
  break the preflight finds problems, or a check's request fails
    rect rgb(248, 212, 220)
      Scn-->>Page: { problems } or { error }
      Note over Page: reportCheck(): a notice<br>lists the problems, or a<br>toast shows the error
    end
  end
  break clear() ran during the preflight
    Scn-->>Page: { problems: [] }, and nothing runs
  end
  Scn->>Run: runQuery(successToast)
  Run->>Str: runQuery(fetchScenario, successToast)
  Str->>Run: fetch()
  break fetchScenario() declines a config with no search area
    Run-->>Str: false
    rect rgb(248, 212, 220)
      Str->>Page: Close the modal, with no toast
    end
  end
  Run->>Str: run(receiver, 'scenario', config)
  Str->>Open: openStream('scenario', config, signal)
  Open->>API: POST /api/scenario
  break the request fails: an error status, no body, or a network error
    Open-->>Str: throws
    Str-->>Run: run() rethrows
    Run-->>Str: fetchScenario() rethrows
    rect rgb(248, 212, 220)
      Str->>Page: runQuery() catches the throw and sets error.<br>The modal stays open with the message.
    end
  end
```

#### On the stream

The envelope, `runProgressStream`, ends every stream with one `complete` or `error` event, unless the stream stops first. The feed-versions phase refuses a frozen run whose feed versions aren't available. A run that searches for feeds around census geographies stops when the geographies aren't all in its geography dataset. `ScenarioFetcher.fetch` returns the refusal before any other phase starts, and the envelope sends the reason in an `error` event. A phase that throws ends the stream the same way. When a request fails after its retries, the envelope's failure reporter sends a `requestErrors` event. Most requests run in a phase's queue, which moves on to its next task, so the run finishes and its data loads. A failed request that its phase needs, such as the feed-versions search, fails the phase instead. `runInputs` stays unset after any of these failures, so the Save query item stays disabled until a run loads with no failures. The WSDOT reports end the same ways.

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  participant Page as tne.vue
  participant Run as useScenarioRun
  participant Str as useScenarioStream<br>runQuery · run
  participant API as scenario.post.ts
  participant Fetch as ScenarioFetcher<br>and its phases
  participant Rcv as ScenarioDataReceiver

  Str->>Rcv: processStream(body, gateReceiver(receiver, signal))
  API->>Fetch: fetch()
  alt feed-versions refuses the run, or a phase throws
    Fetch-->>API: FeedVersionsRefusal, or the error
    API->>Rcv: 'error' event with the reason, then close
    Rcv->>Run: onError(progress.error)
    Run->>Str: error = { message }
    Rcv-->>Str: { success: false }
    Str-->>Run: false, so nothing loads
  else the response stops early, or the connection drops
    API--xRcv: no 'complete' or 'error' event
    Rcv-->>Str: { success: false }
    Note over Str: onError sets error for a read error.<br>A quiet end gets the generic<br>'Stream ended unexpectedly…'
    Str-->>Run: false, so nothing loads
  else a request fails after its retries, and its phase continues
    API->>Rcv: requestErrors event, from the failure reporter
    Rcv->>Run: onProgress(progress)
    Run->>Str: foldProgress() appends to requestErrors
    API->>Rcv: 'complete', then close
    Rcv-->>Str: { success: true }
    Str->>Rcv: onComplete(), so the data loads
    Str-->>Run: true, but runInputs stays unset
  end
  Run-->>Str: true
  rect rgb(248, 212, 220)
    Str->>Page: No success toast, and the modal stays open,<br>closable, with the failure report
  end
```

#### A newer run, or a clear

A run also ends when another run or a clear takes its place. A newer `runQuery` on the same scenario bumps `queryToken`, and its `run` aborts the old run's `AbortController`. `useScenario.clear` stops a run the same way through `useScenarioStream.cancel`, then drops the scenario's data. The page clears its scenario for Reset and start a new query, when the user confirms leaving the page with results loaded, and when the fetch mode switches to or from the hybrid backend. It clears the comparison's scenario before another comparison loads, and when the comparison exits. No control cancels a run directly: the loading modal can't close until a run fails. An abort cancels the browser's request in BFF mode, and terminates the worker in direct and hybrid modes.

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  participant Page as tne.vue
  participant Scn as useScenario<br>runQuery · preflight
  participant Run as useScenarioRun
  participant Str as useScenarioStream<br>runQuery · run
  participant Rcv as ScenarioDataReceiver

  Note over Str,Rcv: Run A streams, and A's runQuery() awaits fetchScenario()
  alt a newer run, B, starts on the same scenario
    Scn->>Run: runQuery(successToast), once B's preflight passes
    Run->>Str: runQuery(fetchScenario, successToast)
    Note over Str: ++queryToken
    Str->>Run: fetch()
    Run->>Str: run(B's receiver, 'scenario', config)
    Note over Str: Abort A's controller,<br>then stream B
  else the page clears the scenario
    Page->>Scn: clear()
    Scn->>Run: cancel()
    Run->>Str: cancel()
    Note over Str: Abort A's controller, ++queryToken,<br>close the modal, resetState()
    Note over Run: Drop scenarioReceiver, runConfig,<br>runInputs and loadingData
    Note over Scn: Drop scenarioData and scenarioFilterResult,<br>reset the census clip
  end
  rect rgb(207, 224, 251)
    Str--xRcv: gateReceiver drops the rest of A's events, its abort error included
    Str-->>Run: A's run() returns false
    Run-->>Str: A's fetchScenario() returns true
    Note over Str: A's runQuery() finds<br>a newer queryToken, and leaves<br>the modal and toasts alone
  end
```

## ScenarioConfig (request shape)

`ScenarioConfig` (defined in `src/scenario/scenario.ts`) is the single object that drives every phase:

| Field | Used by |
|---|---|
| `bbox`, `geographyIds` or `polygon` (the query area) | feed-versions (the bbox to search for feeds), stops and stop-clusters (location filter), census-values |
| `startDate` / `endDate` | departures and similar-routes (calendar dates, in 7-day windows), fares (time-limited fares), flex-areas (active service date, and flex departure dates) |
| `aggregateLayer` + `tableDatasetName` + `geoDatasetName` | census-values (skipped unless `tableDatasetName` and `aggregateLayer` are both set), stop-census (skipped without `aggregateLayer`) |
| `includeFixedRoute` (default true) | gates stops, stop-census, routes, similar-routes, departures, buffers and stop-clusters |
| `includeFlexAreas` (default true) | gates flex-areas; fares skips only when this and `includeFixedRoute` are both false |
| `includeCensus` (default true) | gates census-values and buffers |
| `detectDuplicateRoutes` (default true) | gates similar-routes |
| `stopBufferRadius` | buffers (skipped at 0), and the census-values clip to the stop buffers |
| `stopClusterDistance` | stop-clusters (skipped at 0) |
| `feedVersionOverrides`, `excludedFeeds`, `exactFeedVersions` | feed-versions: the picker's choices, and a frozen query's exact versions |
| `stopLimit` | tuning knob for stop pagination |

## ScenarioFetcher orchestration

`ScenarioFetcher.fetch()` (`src/scenario/scenario.ts`) runs the phases in its plan, in this order. A browse run's plan comes from `scenarioPhasePlan(config)`, and a WSDOT run declares its own.

1. **`feed-versions`** runs first and alone, since every other phase queries by its feed versions. When it refuses the run, `fetch()` returns the refusal and no other phase starts.
2. **`stops`**, when the run includes fixed routes. Its stop and route ids start the other fixed-route phases in `fetchFixedRoute()`:
   - **`departures`**, **`stop-census`** and **`routes`** start together, and **`similar-routes`** follows `routes`.
   - **`buffers`** runs once all four finish, then **`stop-clusters`**.
3. **`fares`** starts once `stops` finishes, alongside the other fixed-route phases, or at once when the run skips fixed routes. The routes serving flex areas join once `flex-areas` finds them.
4. **`flex-areas`** and **`census-values`** run together once the fixed-route phases finish. With a stop buffer radius, census values clip against the scenario's stops.
5. `fetch()` awaits these as one group, then returns. The envelope, not the fetcher, sends the final `complete` event.

Concurrency: each queue-driven phase runs its tasks in a `TaskQueue` capped at `PHASE_MAX_CONCURRENT_REQUESTS = 8` requests in flight, most through `phaseQueue` (`src/scenario/phases/common.ts`), which adds the phase's progress events. Each phase has its own task type and task function.

## Phases

| # | Phase | Function | Concurrency | What it does |
|---|---|---|---|---|
| 1 | `feed-versions` | `runFeedVersionsPhase()` | sequential, before every other phase | Finds the feed versions the run uses. A frozen query (`exactFeedVersions`) looks up exactly the versions it lists, by id. Otherwise the phase searches for feeds in a bbox, 100 feeds a page: a bbox around the query polygon, a bbox around the census geographies (`geographyIds`), which it fetches first, or the user's bbox. It then applies the picker's overrides and exclusions, and warns about an override it can't resolve. It refuses a frozen run when a listed version is missing or not imported, and a search around census geographies when the geographies aren't all in the geography dataset. The stops and census phases send the query area themselves. |
| 2 | `stops` | `runStopsPhase()` | up to 8 in flight | Per feed version, paginates `stops(limit, after, where: {location_type: 0, feed_version_sha1, location})`, where `location` holds the query area's bbox, geography ids or polygon (`stopLocationFilter`). Each page batches `PROGRESS_LIMIT_STOPS = 1000` stops per progress event. Each stop carries nested `route_stops` so we discover route IDs without an extra hop. Census geographies used to ride along here too; they are now phase 3, so route IDs are not held up by them. |
| 3 | `stop-census` | `runStopCensusPhase()` | up to 8 in flight, concurrent with routes and departures | Only the aggregation layer's geography for each stop, via `stops(ids: [...])` batched at 1000 — the server's maximum, and its default is 100 whether or not ids are given. Depends only on the stop ids, so it overlaps routes and departures rather than gating them. Skipped without an `aggregateLayer`; changing that layer re-runs this phase alone. |
| 4 | `routes` | `runRoutesPhase()` | up to 8 in flight | One `routes(ids: [...])` query per batch of 100 route IDs (`ROUTE_FETCH_BATCH_SIZE`). The stops phase collects the IDs from each stop's `route_stops`, without duplicates. Returns the agency ids for the buffer passes, and the routes whose route Onestop ID a route from another feed shares, for similar-routes. `includeRouteGeometry: false` leaves out the route shapes. |
| 5 | `similar-routes` | `runSimilarRoutesPhase()` | up to 8 in flight, after routes; concurrent with departures | Compares the routes whose route Onestop ID a route from another feed shares, so the result filter can hide duplicates of a route (`duplicate-routes.ts`). One query per `(route batch, date-window)` task, on the departures phase's dates, selects each trip's service dates, first stop time and stop, and frequencies. `route-match.ts` pairs trip runs by start (as moments in the agency's timezone) and first stop, and relates each pair of routes. The phase emits `similarRoutes` once, even when empty. When a request fails, the phase emits none, and the result filter hides no duplicates. Skipped when the query turns off `detectDuplicateRoutes`. |
| 6 | `departures` | `runDeparturesPhase()` | up to 8 in flight | One query per `(route batch, date-window)` task, entering via `route -> trips -> stop_times`. Routes are batched at `TRIP_ROUTE_BATCH_SIZE = 1`, dates chunked into 7-day windows, and each request filters stop times to just the stops that route serves in the scenario. Trips state their `service_dates` once; the phase fans them back out into `StopDepartureTuple` (a memory-tight `[stop_id, date, time_seconds, trip_id, direction, route_id, pickup_type]` array), and the receiver files them in `StopDepartureCache`. Trip-ID strings are stripped from the wire format and shipped separately in a sidecar `tripIdStrings` map (one entry per unique trip). |
| 7 | `buffers` | `runBufferPasses()` | up to 8 in flight per pass, once departures, stop-census, routes and similar-routes finish | The census demographics within `stopBufferRadius` of each stop, each route and each agency, one pass per kind, then one union over every stop's buffer for the aggregation table. Runs only when the query has a stop buffer radius and a demographics dataset, and includes census values. |
| 8 | `stop-clusters` | `runStopClustersPhase()` | up to 8 in flight, after buffers | Pages through the scenario's stops with their `nearby_stops` within `stopClusterDistance`, groups nearby stops into clusters that could act as transfer hubs (`deriveStopClusters`), and emits the clusters as one set. Skipped when `stopClusterDistance` is 0. |
| 9 | `flex-areas` | `runFlexPhase()` | up to 8 in flight, concurrent with census-values, once the fixed-route phases finish | One task per feed version: fetches GTFS-Flex `Location` objects + slim multi-date `stop_times` to populate `FlexDepartureCache`. Same week-window chunking as departures. Returns the routes serving each feed version's flex areas, for fares. |
| 10 | `fares` | `runFaresPhase()` | up to 8 in flight, starting when stops finishes, alongside the fixed-route phases | A standard-fare summary for each route, which the phase derives from each feed version's GTFS Fares v1 and v2 tables, so only the summaries cross the wire. Each feed version gets one task for its fixed routes, then one for the routes serving its flex areas, once flex-areas finds them. Runs when the query includes fixed routes or flex areas. |
| 11 | `census-values` | `runCensusValuesPhase()` | concurrent with flex-areas, once the fixed-route phases finish | When `tableDatasetName` + `aggregateLayer` are both set (skipped otherwise): calls `fetchCensusIntersection` at the user's `aggregateLayer`, returning per-geography `intersection_area` + raw ACS values for `REQUIRED_ACS_TABLES`. The intersection is with the query area: the bbox, for admin-boundary queries the union of the `geographyIds`, which the server computes, or for a polygon the sum over its parts, one query per part. With a stop buffer radius, a second pass clips each geography to the stop buffers within the query area, and a third, with `includeOutsideClip`, to the query area outside the buffers. A failed clip keeps the query-area values and reports the failure. Powers the choropleth, aggregation table, and census details panel. |

Envelope stages on the wire: `ready` (the first event, with `config` and `phasePlan`), then one `complete` (the run finished) or `error` (the run failed or was refused) as the last event.

### Departures are dated by calendar day, not GTFS service day

GTFS counts a trip's stop times from the midnight its *service day* began, and runs past `24:00:00` for trips that continue after midnight. The departures phase resolves the *date* onto the wall calendar — a `25:00:00` departure on a Monday service day is filed under the Tuesday — but keeps the feed's *time*. So `StopDepartureTuple`'s date is the day the departure actually happens, and its time still reads `90000`, not `3600`.

The split is deliberate: consumers treat `86400` as the end of a day, so keeping the raw seconds is what makes a `00:00:00`-`24:00:00` window exclude an after-midnight trip rather than counting it as an early-morning one. It also means `seconds >= 86400` identifies a departure as belonging to the previous service day, which is the only marker available for telling an overnight break apart from a headway.

Three consequences worth knowing:

- Anything bucketing by hour must fold 24+ back into range rather than taking `floor(seconds / 3600)` directly. WSDOT's `parseHour` does this.
- Sorting a date's departures by their stored seconds is not wall-clock order: `05:00` (18000) sorts before `24:30` (88200). Sort by `seconds % 86400` when order matters.
- A window that should span midnight has to reach across two dates. WSDOT's night segments do this by counting hours from midnight of the analyzed weekday and running past 24, resolving hours `>= 24` against the following day's data at `hour % 24`.

## Streaming wire protocol

- One JSON object per line (NDJSON). Each object is a `ScenarioProgress` with `currentStage` (a phase name, or one of the envelope's `ready`, `complete` and `error`), and optionally `currentStageMessage`, `phaseProgress` (the phase's completed and total tasks), `partialData` (the phase's results, typed in `ScenarioProgress['partialData']`), `warnings` (which the browser shows as toasts), `requestErrors` and `error`. The `ready` event also carries `config` and `phasePlan`.
- Sender side: `runProgressStream` (`src/scenario/progress-stream.ts`) is the envelope every run shares. It sends `ready` first, reports requests that fail after their retries (`createFailureReporter`), and ends the stream with one `complete` or `error` event before closing the stream. Its `GenericStreamSender` (`src/core/stream.ts`) writes each event as one JSON line. Writes queue one behind another, and each waits up to 30 seconds for the reader to drain the stream, so a fast producer waits for a slow consumer.
- Receiver side: `ScenarioStreamReceiver.processStream` (a `GenericStreamReceiver`) parses the body line by line and calls the receiver's `onProgress` for each event, then `onError` for an event that carries an `error`. It reports `success: true` only when a `complete` event arrived. `ScenarioDataReceiver` merges each event's `partialData` into the accumulated `ScenarioData`. The CLI path, `runScenarioFetcher`, tees the stream with `multiplexStream`, so one run both streams its output and accumulates the data in process.
- The wire format intentionally drops large strings. Two examples:
  - `StopDepartureTuple` is a 7-element array (no `__typename`, no nested objects). Trip IDs are integers; the `tripId → string` mapping is shipped as a sidecar map.
  - The census-values phase sends no whole-geography outlines, and sends clipped outlines only when `includeIntersectionGeometry` is set. `useScenario` fetches whole outlines with `geographyLayerQuery` later, on demand, only while the census overlay shows, and only for geographies without a clipped outline in the current clip mode.

## Caches and memory shape

The receiver maintains:

- `stops: StopGql[]`, `routes: RouteGql[]`, `feedVersions: FeedVersion[]` — append-only arrays.
- `stopDepartureCache: StopDepartureCache` — internally a `Map<stopId, Map<date, StopTimeCacheItem[]>>` for fast lookup by stop and date.
- `flexDepartureCache: FlexDepartureCache` — a `Map<locationId, Set<date>>`: the dates with service at each flex location.
- `flexAreas: FlexAreaFeature[]`.
- `tripIdStrings: Map<number, string>` (sidecar).
- `censusGeographies: Map<string, CensusGeographyData>` keyed by GEOID.
- Maps keyed by id for the other phases' results: `stopCensusGeographies`, the stop, route and agency buffer geographies, and `routeFares`. `aggregationBufferGeographies` is an append-only array. `stopClusters` and `similarRoutes` arrive whole and replace the previous value.

When `DEBUG_MEMORY` is set, `ScenarioFetcher` logs memory use between phases with `logMemory(stage)` (`fetchMain-start`, `after-feed-versions`, `after-stops`, `after-departures`, `after-buffer-passes`, `after-stop-clusters`, `after-flex-and-census`, `fetchMain-complete`).

## Progress UI

`app/components/cal/scenario-loading.vue` draws each run in the loading modal. Its status line shows an event's `currentStageMessage`, or a label for its `currentStage` (`formatStage`). The progress bar weights each phase in the run's announced `phasePlan` by `SCENARIO_PHASE_WEIGHTS`, and fills each phase's share from its `phaseProgress` (`trackPhaseProgress` and `phaseProgressPercent` in `src/scenario/phase-progress.ts`). `useScenarioStream.foldProgress` folds every event into this state, so the bar misses no event. The modal also shows the run's error, its failed requests, and running counts of the stops, routes, departures, fares and flex areas the run loads.

## Where to plug in a new phase

If you're adding a new phase:

1. Name the phase: add the name to `ScenarioPhaseName`, `SCENARIO_PHASE_ORDER` and `SCENARIO_PHASE_WEIGHTS` in `src/scenario/phases/common.ts`, and give it a predicate in `PHASE_ENABLED` (`src/scenario/scenario.ts`), which derives a browse run's plan.
2. Write it in `src/scenario/phases/` as a function over a JSON-serializable config, `(config, client, emit, opts)`, like `runStopsPhase`, and export it from `phases/index.ts`. Emit its results as `partialData`, and close its progress slice with `done()` or `phaseDone()`.
3. Decide where it fits in `ScenarioFetcher.fetch()`:
   - Sequential after `feed-versions` if you need its feed versions.
   - Chained after `fixedRoutePromise`, beside `flex-areas` and `census-values`, if you need only the feed versions and the query area. Add its promise to the group `fetch()` awaits.
   - Inside `fetchFixedRoute()` if you need the stops phase's stop or route ids, or the routes phase's agency ids.
4. If the phase dispatches many small queries, follow the `phaseQueue` + `chunkArray` pattern used by stops, routes, departures and flex.
5. Extend `ScenarioData` and `ScenarioDataReceiver.onProgress` for the new partial-data field. Keep the wire format slim (drop strings/geometries that aren't needed downstream).
6. Add a label for the new phase to `formatStage` in `app/components/cal/scenario-loading.vue`. The labels cover every `currentStage`, so the build fails without one.
7. Give it a standalone endpoint, as the other phases have: a route in `server/api/scenario/` that calls `streamPhaseResponse`, and the matching entry in `src/stream-runs.ts`.

## Key files

- `src/scenario/scenario.ts` — `ScenarioConfig`, `ScenarioProgress`, the phase plan, `ScenarioFetcher`, the receivers, and the `streamScenario` and `runScenarioFetcher` entry points.
- `src/scenario/phases/` — one file per phase, and `common.ts`: phase names, order and weights, `phaseQueue`, and the failure reporter.
- `src/scenario/progress-stream.ts` — `runProgressStream`, the stream envelope every run shares.
- `src/scenario/check-inputs.ts` — `checkInputs`, the preflight's checks.
- `src/scenario/scenario-filter.ts` — post-fetch client-side filtering (frequency, agency, time-of-day, weekday, fare).
- `src/core/stream.ts` — the NDJSON sender and reader, `gateReceiver`, and the helpers that relay a stream from a worker.
- `src/core/task-queue.ts` — concurrency-capped task queue used by every phase that fans out.
- `src/tl/census-intersection.ts` — the shared `fetchCensusIntersection` helper used by the census-values phase, the buffer passes and the WSDOT analysis.
- `server/api/scenario.post.ts` — the Nitro endpoint that wraps `streamScenario`.
- `server/utils/phase-stream.ts` — the streaming endpoints' headers and response wrappers.
- `src/stream-runs.ts` and `app/workers/stream-run.worker.ts` — the same runs in a browser worker, for the direct and hybrid fetch modes.
- `app/composables/useScenario.ts`, `useScenarioRun.ts`, `useScenarioStream.ts` and `useOpenStream.ts` — the browser side of a run: the preflight, the receiver, the loading modal and toasts, and the request.
