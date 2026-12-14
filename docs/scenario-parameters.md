# Scenario parameters

> What a change to each scenario parameter does: whether it waits for the next run, refetches, refilters, redraws or sends a request of its own.

Each scenario parameter is a key in a query, the page's URL query or a comparison's query held in memory, and `createScenarioParams` puts each key in one of four groups by what a change does. An input makes a different scenario, which the next run fetches. A fetch setting waits for the next run, refetches one slice of the loaded data, or redraws the census overlay. Most filters refilter the loaded data in the browser, and display settings redraw. Some keys also send a request of their own. A comparison shares the twelve keys in `COMPARISON_SHARED_KEYS` with the page's query, so a change to one of them reaches both scenarios.

```mermaid
---
config:
  flowchart:
    wrappingWidth: 230
---
flowchart LR
  K["<b>A URL key changes</b><br>setQuery writes the key, usually through a parameter ref's setter."]
  G{"<b>Which group?</b><br>createScenarioParams"}
  Q1{"<b>Which fetch setting?</b>"}
  Q2{"<b>Which filter?</b>"}

  N["<b>Next run</b><br>Nothing fetches now. The next run reads the new value; refetches keep the run's."]
  R["<b>Refetch</b><br>A refetch composable recomputes one slice of the loaded data, 500 ms after the last change. Before a scenario loads, the next run reads the setting instead."]
  B["<b>Refilter</b><br>The browser reruns applyScenarioResultFilter, or markFlexAreas for the flex filters."]
  W["<b>Redraw</b><br>The map, legend or reports recompute from the loaded data."]
  O["<b>Own request</b><br>A request outside the run and refetches: boundary lookups, or an overlay's outlines."]

  K --> G
  G -->|"input: a different scenario"| N
  G -->|"fetch setting"| Q1
  G -->|"filter"| Q2
  G -->|"display"| W
  G -->|"boundaries, geoDatasetName, geomLayer"| O
  Q1 -->|"Data to Load toggles"| N
  Q1 -->|"radius, layers, cluster distance, a clipped overlay"| R
  Q1 -->|"census overlay"| W
  Q2 -->|"scenarioFilter, flex filters"| B
  Q2 -->|"fixedRouteEnabled, flexServicesEnabled, flexColorBy"| W
  B -->|"marked stops change"| R
  B -->|"marked routes change"| O
  W -->|"an overlay's outlines"| O

  classDef step fill:#eeeeee,stroke:#888888,color:#111111
  classDef nextRun fill:#cfe0fb,stroke:#2f5fa8,stroke-width:2px,color:#111111
  classDef request fill:#fde7c4,stroke:#b8741a,color:#111111
  classDef browser fill:#d4efd9,stroke:#2e8b47,color:#111111
  class K,G,Q1,Q2 step
  class N nextRun
  class R,O request
  class B,W browser
```

The table lists every key the four groups read, in each group's own order. Where the parameter ref has another name, the Key column gives the ref's name after the key. In the Recorded by a run column, "written" means `pinScenarioInputs` writes the key into the URL, defaults included, as a browse run or a report run starts. "Compared" means `inputsMatchRun` compares the key, through `sameInputValues`, with the values of the browse run that loaded the data, when that run had no failures; Save query needs every compared key to match. The Query tab locks its controls while a scenario is loaded, so inputs and the Data to Load toggles change before a run, or after Reset and start a new query clears the scenario. One note applies across rows: the Filter tab's Clear all resets many keys at once (note 7).

| Key | Group | What a change does | Recorded by a run | Shared with a comparison | Notes |
|---|---|---|---|---|---|
| `example` (`cannedBbox`) | input | Next run. Clears `bbox`, so the canned box applies. | Written¹, compared | No | The debug menu edits the key. |
| `bbox` | input | Next run. The map refits to a box set elsewhere. | Compared | No | The map's box editor and map-extent mode write the key before a run. |
| `geomSource` | input | Next run. Leaving a mode clears its selection. Own request: Administrative boundaries mode loads the boundaries in view. | Compared | No | Leaving `adminBoundary` clears `geographyIds`, and leaving `custom` clears `savedGeographies`. Switching to `mapExtent` writes `bbox` from the map. |
| `geographyIds` | input | Next run. Own request: the boundaries' outlines and the layer list (`useCensusGeographyLayers`). | Compared | No | |
| `savedGeographies` | input | Next run. Own request: loads each chosen saved boundary the session hasn't loaded yet (`useQueryGeography`). | Compared | No | A saved set of administrative boundaries writes its dataset to `geoDatasetName`. |
| `startDate` | input | Next run. | Written, compared | No | The Feed Archive modal writes both dates and `fvids` in one write. In single-day mode, the Query tab sets `endDate` to match. |
| `endDate` | input | Next run. | Written, compared | No | |
| `geoDatasetName` | input | Next run. Own request: the layer list, boundary search and viewport boundaries use the new dataset. | Written, compared | No | |
| `tableDatasetName` | input | Next run. The map's dataset label changes at once. | Written, compared | No | |
| `fvids` | input | Next run. | Compared | No | Save query replaces the list with the run's feed versions. |
| `fvidsOnly` | input | Next run. | Compared | No | Only a confirmed Unfreeze clears the flag⁶. |
| `fetchMode` | input | The next run or refetch opens its stream the new way. A switch to or from the hybrid backend clears the loaded results⁵. | No | No⁵ | A session setting kept in the URL⁵. |
| `includeFixedRoute` | fetch setting | Next run. | No | No | Refetches read the run's value through `phaseEnabled`. |
| `includeFlexAreas` | fetch setting | Next run. | No | No | |
| `includeCensus` | fetch setting | Next run. | No | No | Refetches read the run's value through `phaseEnabled`. |
| `detectDuplicateRoutes` | fetch setting | Next run. The Duplicate Routes filter tag follows at once. | No | No | The Filters disable Hide duplicate routes when this setting is false. |
| `stopBufferRadius` | fetch setting | Refetch: buffer and census values. Own request: the stop buffer overlay, while the overlay shows. | No | No | At 0, the buffer refetch clears its slice without a request. |
| `stopBufferLayer` | fetch setting | Refetch: buffer. | No | No | When the key is absent, the layer follows `aggregateLayer`³. |
| `clusterDistance` | fetch setting | Refetch: cluster. | No | No | Config field `stopClusterDistance`. At 0, the cluster refetch clears the clusters without a request. The Transfer Analyst's enable button writes 100 m. |
| `aggregateLayer` | fetch setting | Refetch: stop census and census values, and buffer while `stopBufferLayer` is absent³. | No | Yes | Tract by default. |
| `showAggAreas` | fetch setting | Redraw: the census overlay. Own request: outlines the loaded data lacks. Can start the census values refetch⁴. | No | Yes | The next run fetches clipped outlines while a clipped overlay shows. See on map and Census Details show the overlay. |
| `aggClip` (`aggClipMode`) | fetch setting | Redraw: the overlay's clip. Own request: outlines the loaded data lacks. Can start the census values refetch⁴. | No | Yes | `buffer` by default. The default `choroplethElement` follows the clip. |
| `startTime` | filter | Refilter². The flex areas, trip views and Transfer Analyst follow. | No | No | All Day removes both times. The Transfer Analyst edits both times too. |
| `endTime` | filter | Refilter². The flex areas, trip views and Transfer Analyst follow. | No | No | |
| `selectedWeekdayMode` | filter | Refilter². The trip views and Transfer Analyst follow. | No | No | Any by default. |
| `selectedRouteTypes` | filter | Refilter². | No | No | |
| `selectedAgencies` | filter | Refilter². | No | No | |
| `selectedWeekdays` | filter | Refilter². The trip views and Transfer Analyst follow. | No | No | |
| `frequencyUnder` | filter | Refilter². | No | No | |
| `frequencyOver` | filter | Refilter². | No | No | |
| `stopVisitsUnder` | filter | Refilter². | No | No | |
| `stopVisitsOver` | filter | Refilter². | No | No | |
| `fareCategories` (`selectedFareCategories`) | filter | Refilter². | No | No | |
| `fareMax` | filter | Refilter². | No | No | |
| `fareMin` | filter | Refilter². | No | No | |
| `fixedRouteEnabled` | filter | Redraw: false hides fixed-route features on the map and in Reports. | No | No | Not in `scenarioFilter`. Unlike `includeFixedRoute`, this setting fetches nothing. |
| `flexServicesEnabled` | filter | Redraw: the map draws flex areas only when the setting is true. | No | No | Off by default. Not in `scenarioFilter`. See on map sets the key for a flex area. |
| `flexAdvanceNotice` | filter | Refilters the flex areas (`markFlexAreas`). | No | No | Not in `scenarioFilter`. |
| `flexAreaTypesSelected` | filter | Refilters the flex areas (`markFlexAreas`). | No | No | Not in `scenarioFilter`. |
| `flexRiderEligibility` | filter | Refilters the flex areas (`markFlexAreas`). | No | No | Not in `scenarioFilter`. |
| `flexColorBy` | filter | Redraw: flex area colors. | No | No | Agency by default. |
| `clusterMaxTransferMinutes` | filter | Refilter²: prunes clusters by transfer time. | No | No | 0 disables the prune. Clear all leaves the value⁷. |
| `hideDuplicateRoutes` | filter | Refilter². | No | No | On by default. |
| `showStopBuffer` | display | Own request: the stop buffer overlay's outlines, while the radius is over 0. | No | Yes | |
| `choroplethElement` | display | Redraw: the overlay's shading. | No | Yes | The default follows `aggClip`; an explicit pick stays in the URL. The census panel sets the element too. |
| `shadeByDensity` | display | Redraw: the overlay's shading. | No | Yes | On by default. |
| `onlyWithStops` | display | Redraw: the overlay and the Stops (Aggregated) table drop geographies without marked stops. | No | Yes | |
| `dataDisplayMode` | display | Redraw: map colors. The Reports tab follows. | No | Yes | Picking a Reports tab sets the mode. |
| `hideUnmarked` | display | Redraw: hides features the filters exclude. | No | Yes | On by default. |
| `baseMap` | display | Nothing: only its own radio reads the key. | No | Yes | Only Streets is available. |
| `unitSystem` | display | Redraw: units and density shading. | No | Yes | |
| `showBbox` | display | Redraw: the query area's outline. | No | Yes | The page's map shows the outline on the Query tab anyway. |
| `geomLayer` | display | Own request: the Query tab's boundary search and viewport boundaries. | No | No | Display's one exception: it neither narrows nor draws results, and a comparison keeps its own. |

**Notes**

1. `scenarioInputsToPin` writes `example` whenever the area is neither Administrative boundaries nor an explicit `bbox`: a canned area, a custom area, and map-extent mode before the map reports an extent.
2. When the run loaded census values, a refilter that changes the marked stops starts the census values refetch, quietly, since the census clip follows the marked stops (`markedStopIds`). A refilter that changes the marked routes sends a new stop buffer overlay request while the overlay shows.
3. When the query holds no `stopBufferLayer`, the buffer layer reads `aggregateLayer`, so a change to `aggregateLayer` also starts the buffer refetch. A comparison's buffer layer follows the URL's `aggregateLayer` the same way.
4. `useAggregateRefetch` latches the clipped outlines. The first time the overlay shows a clipped mode (`showAggAreas` true, `aggClip` other than `unclipped`), the census values refetch fetches the outlines, unless the run already did. Switching the overlay off or back to unclipped keeps them until the scenario clears. The full outlines of geographies without a clipped outline come from their own request in `useScenario`.
5. The debug menu sets the fetch mode, a session setting kept in the URL. `SCENARIO_INPUT_KEYS` omits the key, so a run neither writes nor compares the key, and Save query drops the key too. Each run and refetch reads the mode as its stream opens (`useOpenStream`), and Apollo's client reads the key from the URL itself. A switch to or from the hybrid backend clears the loaded results (`clearScenario` in tne.vue) and resets Apollo's cache, which refetches the active queries. The comparison's `useScenario` takes the page's fetch mode directly, and opening a query in a new tab keeps the mode.
6. Save query sets `fvidsOnly` and replaces `fvids` with the feed versions the run used (`savedQueryDocument`). Only the Query tab's Unfreeze, which the user confirms, clears the flag; no other code path writes the key. While the flag is set, the first change to another input brings a heads-up notice (the `inputValues` watch in tne.vue).
7. The Filter tab's Clear all (`resetFilters` in tne.vue) resets every filter and display key except `clusterMaxTransferMinutes` and `geomLayer`, and five fetch settings: `stopBufferRadius`, `stopBufferLayer`, `aggregateLayer`, `showAggAreas` and `aggClip`. So Clear all can start the buffer, stop census and census values refetches.

The page also reads six URL keys of its own, outside the scenario parameters: `advancedReport`; the Transfer Analyst's `transferAt`, `transferStops` and `transferDate`; and `transferView` and `transferSettings`, which a Transfer Analyst link carries and the page reads once, then removes. A run doesn't record these keys, and a comparison doesn't share them.

## Where it lives

- Inputs: `createScenarioInputs`, `SCENARIO_INPUT_KEYS`, `sameInputValues` and `pinScenarioInputs` in `app/composables/scenarioInputs.ts`, with `scenarioInputsToPin` in `scenarioInputsToPin.ts`.
- Fetch settings: `createScenarioFetchSettings` in `app/composables/scenarioFetchSettings.ts`.
- Filters: `createScenarioFilters` in `app/composables/scenarioFilters.ts`.
- Display: `createScenarioDisplay` in `app/composables/scenarioDisplay.ts`.
- Groups and sharing: `createScenarioParams` and `COMPARISON_SHARED_KEYS` in `scenarioParams.ts`; `PendingQuery`, `querySource`, `sharedKeysSource` and `memoryQuery` in `pendingQuery.ts`; `useUrlQuery`.
- The run: `useScenario` builds `scenarioConfig`, `scenarioFilter` and `inputsMatchRun`, and `useScenarioRun` pins the inputs, keeps `runInputs` and reruns `applyScenarioResultFilter`.
- Refetches: `useBufferRefetch`, `useClusterRefetch`, `useStopCensusRefetch` and `useAggregateRefetch` (the census values refetch), each built on `useStreamingRefetch`. [Refetches after a run](refetches.md) draws how a refetch runs.
- Own requests: `useStopBufferFeatures`, `useCensusGeographyLayers`, `useQueryGeography`, the overlay outline query in `useScenario`, and the boundary queries in `app/pages/tne.vue` and `app/components/cal/query.vue`.
- The page: `app/pages/tne.vue` builds the comparison's parameters and wires the fetch-mode watch, the frozen heads-up and Clear all.
