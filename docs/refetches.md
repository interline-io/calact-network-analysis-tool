# Refetches after a run

> How a loaded scenario reloads one slice of its data when a setting changes, without a new run.

After a browse run loads, a change to a setting such as the stop buffer radius doesn't start a new run. It starts a refetch, which reloads one slice of the loaded data and leaves the rest untouched. Four refetches share one engine, `useStreamingRefetch`: buffer, cluster, stop census and census values. Each one watches its triggers, waits out a 500 ms debounce, plans a request from the loaded data and the run's config, and streams one server phase into the run's receiver. A change during a run waits for the run to end, and a new run or a clear aborts any refetch in flight, so a refetch never writes while its scenario's run streams.

## One refetch

Each of the four refetches runs this machine on its own, with its own timer, deferral and request. The diagram follows one change from its trigger to the end of its request. A change made while a request streams starts its own pass through the machine, and when that pass's plan sends a request or clears the slice, the plan aborts the earlier request first.

```mermaid
stateDiagram-v2
  direction TB

  state "Idle" as Idle
  state "A change waits" as Waiting {
    state "Deferred" as Deferred
    state "Debouncing" as Debouncing
    Deferred: Waits for the scenario's run to end.
    Debouncing: A 500 ms timer runs.<br>Each new change restarts the timer.
    Deferred --> Debouncing: the run ends
  }
  state plan <<choice>>
  state "In flight" as InFlight
  state "Published" as Published
  state "Failed" as Failed
  state "Aborted" as Aborted
  state "Settled" as Settled

  Idle: No change waits.
  InFlight: refetchInFlight + 1.<br>Streams one phase into the run's receiver.<br>The loading modal opens unless the refetch is quiet.
  Published: The receiver's data becomes the scenario's data,<br>unless a new run or a clear has replaced the receiver.
  Failed: Sets the scenario's error, which the loading modal shows.<br>The cluster refetch clears its clusters.
  Aborted: Its remaining events are dropped,<br>and it changes no shared state.
  Settled: refetchInFlight − 1.<br>The last refetch to settle, with no run streaming,<br>closes the modal unless something failed.

  [*] --> Idle
  Idle --> Deferred: a trigger changes<br>while a run streams
  Idle --> Debouncing: a trigger changes,<br>with data loaded
  Waiting --> Idle: a new run or a clear
  Debouncing --> plan: 500 ms pass<br>with no change
  plan --> Idle: skip, or clear<br>the slice
  plan --> InFlight: request
  InFlight --> Published: the stream<br>sends complete
  InFlight --> Failed: an HTTP error,<br>an error event,<br>or an early end
  InFlight --> Aborted: a newer plan,<br>a new run, or a clear
  Published --> Settled
  Failed --> Settled
  Aborted --> Settled
  Settled --> [*]

  classDef step fill:#eeeeee,stroke:#888888,color:#111111
  classDef refetch fill:#cfe0fb,stroke:#2f5fa8,stroke-width:2px,color:#111111
  classDef failed fill:#f8d4dc,stroke:#b4405a,color:#111111
  classDef done fill:#d4efd9,stroke:#2e8b47,color:#111111
  class Idle,Debouncing,Deferred,Settled step
  class InFlight refetch
  class Failed,Aborted failed
  class Published done
```

While a refetch streams, the map and reports keep drawing the scenario's published data. The buffer and stop census refetches drop their slice and publish before they send the request, so the page draws without that slice until the new one arrives. The census values refetch does the same when the loaded geographies' layer differs from the Aggregate by layer. The cluster refetch keeps the old clusters drawn. When a refetch publishes, the scenario's data becomes a new copy of the receiver's data, the result filter runs again, and the map and reports redraw from the new result.

A refetch shares its scenario's loading modal and failure state with the run. For the buffer, cluster and stop census refetches, the modal opens on the refetch's own message, such as "Recomputing buffer demographics...", then shows the stream's progress on a one-phase plan. The census values refetch runs quietly, since any filter change can trigger the refetch, and opens the modal only when something has failed. An HTTP error, a server error event, or a stream that ends without `complete` sets the scenario's `error`. Requests that fail after their retries arrive as `requestErrors`: the refetch still publishes, and the modal lists the failed requests. Either kind of failure holds the modal open until the user closes the modal. A refetch that starts while the modal is closed clears the earlier failures first.

Every request settles the same way, whether it published, failed or was aborted: it lowers `refetchInFlight`. The last refetch to settle, with no run streaming, clears the progress and closes the modal unless something failed. A quiet refetch that settles while a failure stands and the modal is closed opens the modal under its own message.

## Refetches and runs

A scenario's run and its refetches share the receiver, the run's config (`runConfig`) and the loading modal. Each refetch watches the receiver, so a new run or a clear, which replaces the receiver, stops the refetches without calling them. The diagram shows a refetch in flight when a run starts, a change that waits out the run, and a clear.

```mermaid
sequenceDiagram
  actor U as User
  participant P as tne.vue
  participant S as useScenario
  participant R as useScenarioRun
  participant E as useStreamingRefetch
  participant B as Server

  Note over E,B: A refetch streams into the run's receiver, such as<br>the census values refetch, which runs without the modal.
  U->>P: Run Browse Query
  P->>S: runQuery()
  S->>S: preflight()
  S->>R: runQuery()
  R->>R: Open the modal, set runConfig,<br>and install a new receiver
  R-)E: The receiver changes (sync watch)
  E-xB: Abort the request
  E->>E: Drop the debounce timer<br>and any deferred change
  R->>R: runInFlight + 1, reset the modal state,<br>and stream the run
  Note over E,B: The aborted refetch drops its events and lowers<br>refetchInFlight. It leaves the modal to the run.
  Note over E,B: A trigger changes while the run streams, as the<br>marked stops do when the run publishes its data.
  E->>E: Defer the change
  R->>R: The run finishes: runInFlight − 1
  R-)E: runInFlight drops to 0 (watch)
  E->>E: Debounce 500 ms, then plan from<br>the new run's data and config
  opt The plan sends a request
    E->>B: refetchInFlight + 1, then open the phase's stream
    B--)E: ready, the phase's events, complete
    E->>R: Each event into the shared receiver,<br>whose callbacks fold progress into the modal
    E->>S: Publish the receiver's data,<br>then refetchInFlight − 1
  end

  Note over U,B: A clear
  U->>P: Reset the query, leave the page,<br>or switch the GraphQL backend
  P->>S: clear()
  S->>R: cancel()
  R->>R: Abort the run, close the modal, reset its state,<br>and drop runConfig and the receiver
  R-)E: The receiver changes (sync watch)
  E-xB: Abort any request
  E->>E: Drop the debounce timer<br>and any deferred change
  S->>S: Drop the data and the filtered result,<br>and reset the census clip
```

`refetchInFlight` counts a scenario's refetch requests in flight. Refetches can run side by side: an Aggregate by change triggers the stop census and census values refetches together, and the buffer refetch as well when the buffer layer follows the Aggregate by layer. Each raises the count when it sends its request and lowers the count when the request settles, aborted or not, so the modal closes only when the last one settles. `tne.vue` also waits for `runInFlight` and `refetchInFlight` to reach zero before it drops a Transfer Analyst subject that the loaded stops or clusters lack.

A comparison is its own scenario. `tne.vue` calls `useScenario` a second time for the comparison, so the comparison has its own receiver, run, refetches, counts and failure state, and its refetches wait on its own run only. Loading or exiting a comparison clears the comparison's scenario the same way as a reset clears the page's. The comparison takes Aggregate by, Show Agg. Areas and the clip mode from the page's URL (`COMPARISON_SHARED_KEYS`), so a change to Aggregate by or Show Agg. Areas in the compare drawer can start refetches in both scenarios. When both scenarios open the loading modal, the modal shows a section for each.

## The four refetches

[Scenario parameters](scenario-parameters.md) lists every key and what a change to the key starts. Each refetch reuses a phase that a full run also runs inside `ScenarioFetcher`, and builds its request from the loaded data and the run's config, with only its own settings at their current values. In BFF mode the browser posts to the route in `server/api`; in direct and hybrid modes a worker runs the same phase from `src/stream-runs.ts`. Each route checks the body, then wraps its phase in the stream envelope (`streamPhaseResponse`), which announces a one-phase plan and ends with `complete` or `error`.

| Refetch | Fetches | Triggers | Route and phase | Writes | While it streams |
|---|---|---|---|---|---|
| Buffer, `useBufferRefetch` | ACS values within the buffer radius of each loaded stop, route and agency, and within the union of every stop's buffer | Stop buffer radius and buffer layer (`stopBufferRadius`, `stopBufferLayer`). The buffer layer follows Aggregate by unless the query sets its own. | `buffer-geographies`, `runBufferPasses` (`buffers`) | `stopBufferGeographies`, `routeBufferGeographies`, `agencyBufferGeographies`, `aggregationBufferGeographies` | Drops its slice first, and the modal opens. |
| Cluster, `useClusterRefetch` | The stops in the run's feed versions and query area, with their neighbors within the new distance, grouped into transfer-hub clusters | Cluster distance (`stopClusterDistance`) | `stop-clusters`, `runStopClustersPhase` (`stop-clusters`) | `stopClusters`, replaced whole | Keeps the old clusters drawn, and the modal opens. A failure clears the clusters. |
| Stop census, `useStopCensusRefetch` | Each loaded stop's census geography in the new layer | Aggregate by (`aggregateLayer`) | `scenario/stop-census`, `runStopCensusPhase` (`stop-census`) | `stopCensusGeographies`, which the result filter joins onto each stop | Drops its slice first, and the modal opens. |
| Census values, `useAggregateRefetch` | ACS values for the layer's geographies in the run's query area and, with a buffer radius, their clips to the marked stops' buffers and to the area outside the buffers | Aggregate by, stop buffer radius, the stops the filters mark, and a clipped census overlay turning on, latched until a clear | `scenario/census-values`, `runCensusValuesPhase` (`census-values`) | `censusGeographies`, keyed by GEOID | Runs quietly, with no modal unless something fails. Drops its slice first only when the layer changed. |

A plan sends no request in these cases:

- A buffer radius or cluster distance of 0 turns the feature off: the plan drops the slice and publishes.
- The plan skips when the run left the phase out (`phaseEnabled`). A run without fixed routes has no buffers, clusters or stop census to reload, and a run without census data has no buffers or census values.
- The stop census plan skips a run with no stops.
- The census values plan skips a request that the loaded values already cover: the same layer, radius, outlines and stops. A run's own census values cover every stop the run loaded.

## Where it lives

- `app/composables/useStreamingRefetch.ts`: `useStreamingRefetch`, the engine. Its watch on the triggers defers or schedules each change, `schedule` debounces, `refetch` plans, aborts, streams, publishes and settles, and a watch on the receiver drops pending changes and aborts the request in flight when a run or a clear replaces the receiver.
- `app/composables/useBufferRefetch.ts`, `useClusterRefetch.ts`, `useStopCensusRefetch.ts` and `useAggregateRefetch.ts`: each refetch's settings, endpoint, plan and slice. `useAggregateRefetch` also tracks what the loaded census values cover, and latches the clipped outlines once a clipped overlay wants them.
- `app/composables/useScenario.ts`: `useScenario` builds the shared `refetchDeps` and the four refetches for one scenario, and `clear` cancels the run and resets the census clip.
- `app/composables/useScenarioRun.ts`: `useScenarioRun` owns the receiver, `runConfig`, `runInFlight` and `refetchInFlight`, and `cancel` drops the receiver. Its receiver callbacks serve each refetch too: `onProgress` folds a refetch's events into the modal state, `onError` records an error the stream reports, and `onComplete` publishes the data when the stream ends.
- `app/composables/useScenarioStream.ts`: the modal state that a run and its refetches share, and `foldProgress`.
- `app/composables/useOpenStream.ts`: `useOpenStream` opens a refetch's stream in the session's fetch mode.
- `server/api/buffer-geographies.post.ts`, `server/api/stop-clusters.post.ts`, `server/api/scenario/stop-census.post.ts` and `server/api/scenario/census-values.post.ts`: each checks its body and streams one phase through `streamPhaseResponse` in `server/utils/phase-stream.ts`.
- `src/scenario/scenario.ts`: `ScenarioDataReceiver` merges each slice, and its `clear…` methods drop one; `phaseEnabled` gates the plans.
- `src/core/stream.ts`: `gateReceiver` drops an aborted refetch's events.
- `app/pages/tne.vue` and `app/components/cal/scenario-loading.vue`: the loading modal, with a section for each scenario.
