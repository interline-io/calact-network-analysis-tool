# Query area

> How a query's area resolves, from the URL's parameters and the user's actions to the one area each run searches, with the checks along the way.

The URL's `geomSource` picks one of four modes, and each mode fills some of the three area fields in `useScenario`'s `scenarioConfig`: `bbox`, `geographyIds` and `polygon`. The config always carries a bbox, so a run takes the polygon when there is one, the geography ids when there are any, and the bbox otherwise. A custom area comes from a file on the Query tab or loads from the user's Interline account, and every run's preflight waits until the area has loaded. A comparison never takes the page's file, and a WSDOT report copies the page's area once Run Report passes the preflight. The run's feed search refuses census geographies that aren't all in its dataset.

## Modes

The Query tab's *Select geography by* menu sets `geomSource` in the URL. Each mode writes its own inputs, and `useScenario` turns them into the config's area fields. Leaving adminBoundary mode clears `geographyIds`, and leaving custom mode clears `savedGeographies`. No mode clears the URL's `bbox`, and the canned bbox stands in when the URL has none, so the config carries a bbox in every mode. A comparison's parameters work the same way over its own query, held in memory.

```mermaid
---
config:
  flowchart:
    wrappingWidth: 280
---
flowchart LR
  GS["<b>geomSource</b><br>The URL's area mode, picked on the Query tab. bbox when the URL has none."]

  CB["<b>Canned bbox</b><br>The URL's example, downtown-portland by default, gives the bbox when the URL has none. The debug menu's Preset bounding box sets example and clears the URL's bbox. Outside adminBoundary mode, a run records example when its query has no bbox."]

  subgraph Modes["Modes"]
    M1["<b>bbox</b>: Dragging bounding box<br>The map's drag handles write the URL's bbox."]
    M2["<b>mapExtent</b>: Covering extent of map<br>Each map move writes the URL's bbox, except as the next diagram shows."]
    M3["<b>adminBoundary</b>: Administrative boundaries (US Census)<br>Boundaries clicked on the map or picked from the search make the URL's geographyIds."]
    M4["<b>custom</b>: Saved or uploaded boundaries<br>A file uploaded on the Query tab, kept for the browser tab's session and never in the URL. Or the saved boundaries that the URL's savedGeographies lists."]
  end

  subgraph Config["The area in useScenario's scenarioConfig"]
    C1["<b>bbox</b><br>The URL's bbox, or else the canned bbox. Set in every mode."]
    C2["<b>geographyIds</b>: queryGeographyIds<br>adminBoundary: the URL's geographyIds. custom: the ids of the chosen saved sets. Any other mode: none."]
    C3["<b>polygon</b>: queryPolygon<br>custom only: the file's chosen features, or the chosen saved uploads, merged."]
  end

  GS --> M1
  GS --> M2
  GS --> M3
  GS --> M4
  CB --> C1
  M1 --> C1
  M2 --> C1
  M3 --> C2
  M4 -->|saved sets| C2
  M4 -->|a file, or saved uploads| C3

  classDef step fill:#eeeeee,stroke:#888888,color:#111111
  classDef area fill:#cfe0fb,stroke:#2f5fa8,stroke-width:2px,color:#111111
  class GS,M1,M2,M3,M4,CB step
  class C1,C2,C3 area
```

## When the map writes the area

`querySubmitted` in tne.vue records that a browse run has started, and from then on the map leaves the area alone in every mode. A map-extent link holds its own bbox from the start. The map fits that bbox on load, and the fit's padded view depends on the window, so the page keeps the link's bbox until the user moves the map or picks another mode.

```mermaid
stateDiagram-v2
  direction LR
  state "Before a browse run" as Open {
    state "Link held" as Held
    state "Tracking" as Tracking
    [*] --> Held: the page opens on a<br>mapExtent link<br>with a bbox
    [*] --> Tracking: any other<br>page load
    Held --> Tracking: the user moves<br>the map, or picks<br>another mode
    Held: Map moves the user didn't make,
    Held: such as the first fit and resizes,
    Held: leave the link's bbox alone.
    Tracking: In mapExtent mode, each map move
    Tracking: writes the URL's bbox, and picking
    Tracking: the mode writes the current extent.
  }
  state "After a browse run starts" as Submitted
  [*] --> Open
  Open --> Submitted: a browse run passes<br>the preflight and starts
  Submitted --> Open: Reset, a switch to<br>or from the hybrid<br>backend, or a new<br>canned bbox
  Submitted: No drag handles and no boundaries
  Submitted: to click, and map moves don't
  Submitted: write the URL's bbox.
  note left of Open
    bbox mode shows the drag handles on the Query tab.
    adminBoundary mode offers the boundaries in view to click.
  end note

  classDef step fill:#eeeeee,stroke:#888888,color:#111111
  class Held,Tracking,Submitted step
```

## Saved boundaries

In custom mode, `useQueryGeography` loads each saved boundary in the URL's `savedGeographies` from the user's Interline account, through the app's `/api/iwa/geographies` routes. It keeps each loaded boundary by id for the session, and `savedGeographyLoading` is true while any chosen boundary is still loading: the Query tab says so, and a run's preflight waits. Access doesn't gate the load. `loadAccess` reads the plan's permissions from `/api/iwa/me` once per session, or again after a failed check, and the Query tab shows the saved-boundary picker only with list access and its Save buttons only with save access. A chosen boundary loads regardless, and the account route refuses one the plan can't load.

```mermaid
stateDiagram-v2
  direction TB
  state "Not chosen" as Idle
  state "Chosen" as Chosen {
    state "Loading" as Loading
    state "Loaded" as Loaded
    state "Can't be used" as Failed
    [*] --> Loading: not loaded<br>this session
    [*] --> Loaded: loaded earlier<br>this session, or just<br>saved from a file
    Loading --> Loaded: a saved upload<br>or a saved set
    Loading --> Failed: the request fails,<br>or the content<br>is neither
    Loading: savedGeographyLoading is true.
    Loaded: A saved upload keeps its polygon,
    Loaded: and a saved set its document.
    Failed: A danger message on the Query tab
    Failed: and in a run's preflight says why.
    Failed: • a 404, as it isn't in the user's account
    Failed: • another failure, with the account's message
    Failed: • neither kind, unreadable by this version
  }
  [*] --> Idle
  Idle --> Chosen: in custom mode, the URL's<br>savedGeographies names<br>the boundary
  Chosen --> Idle: unchosen, which forgets<br>a failure, while the session<br>keeps a loaded boundary

  classDef step fill:#eeeeee,stroke:#888888,color:#111111
  classDef cantRun fill:#f8d4dc,stroke:#b4405a,color:#111111
  class Idle,Loading,Loaded step
  class Failed cantRun
```

## A custom area

`useQueryGeography` resolves a custom area to a polygon or to geography ids, never both, and an area that resolves to neither can't run. A file on the Query tab comes first, and saved boundaries resolve once every chosen one has loaded or failed. The saved-boundary picker offers only boundaries that combine with the first one chosen, but a URL can name any mix.

```mermaid
---
config:
  flowchart:
    wrappingWidth: 280
---
flowchart TB
  F["<b>A file on the Query tab?</b><br>Only the URL's useScenario gets the file (upload), so a comparison's custom area is only ever its saved boundaries."]
  FP["<b>The file's polygon</b><br>Its chosen features, rounded and simplified as its options say, merged into one MultiPolygon. The file takes the place of any chosen saved boundaries."]
  S["<b>Saved boundaries</b><br>Each one in the URL's savedGeographies, once all have loaded or failed."]
  UP["<b>Polygon</b><br>The saved uploads' polygons, listed together with no union. Several bring a warning that census figures count overlaps twice."]
  SETS["<b>Geography ids</b><br>The saved sets' ids, without repeats. Once the sets' geographies load, a warning names any whose geoid has changed since the set was saved."]
  SYNC["<b>Dataset sync</b><br>An immediate watch sets geoDatasetName to the sets' dataset, as their ids name geographies in that dataset alone. It runs for a set loaded earlier in the session too."]
  NONE["<b>No polygon and no ids</b><br>The Query tab says why, and a run's preflight refuses the area."]

  F -->|yes| FP
  F -->|no| S
  FP -->|no features chosen| NONE
  S -->|all saved uploads| UP
  S -->|all saved sets, one dataset| SETS
  SETS --> SYNC
  S -->|none chosen, a load failed, uploads mixed with sets, or sets from two datasets| NONE

  classDef step fill:#eeeeee,stroke:#888888,color:#111111
  classDef area fill:#cfe0fb,stroke:#2f5fa8,stroke-width:2px,color:#111111
  classDef cantRun fill:#f8d4dc,stroke:#b4405a,color:#111111
  class F,S,SYNC step
  class FP,UP,SETS area
  class NONE cantRun
```

## A run

Every run from the browser passes the preflight first: Run Browse Query, Compare, and both WSDOT reports. The preflight waits for the area and refuses a custom area that resolved to nothing. Past the preflight, `hasSearchArea` always passes, because the config always carries a bbox, so a run with no polygon and no ids searches the bbox. Each query takes one form of the area, in the order `queryAreaVariables` sets, and the feed search refuses census geographies that aren't all in the run's dataset. [Query flow](query-flow.md) shows the preflight's other checks.

```mermaid
---
config:
  flowchart:
    wrappingWidth: 280
---
flowchart TB
  T1["<b>Run Browse Query</b><br>The page's query. The Query tab enables the button only when the mode's area is set: a valid bbox, a boundary, a file with features chosen, or saved boundaries that loaded and combine."]
  T2["<b>Compare</b><br>A saved or linked query, in a second useScenario with no file. Its area and census datasets are its own: it shares only COMPARISON_SHARED_KEYS with the page's query."]
  T3["<b>WSDOT Run Report</b><br>Either WSDOT report. useWsdotReport runs the page's preflight first."]

  P["<b>Preflight</b>: useScenario's preflight and checkQuery<br>• Waits until savedGeographyLoading is false<br>• A custom area with no polygon and no ids can't run<br>• checkInputs: when the area goes as geography ids, every id is in geoDatasetName<br>• Checks again when the inputs changed meanwhile"]

  C["<b>Can't run</b><br>Nothing runs. A notice lists the problems: the area's danger messages, or that the area is an uploaded file that wasn't saved, or what checkInputs found. A check that fails to finish shows in a toast."]

  W["<b>The report takes the area</b><br>queryArea copies the page's bbox, geographyIds and polygon into the report's config, which the panel built when it mounted. The report's TIGER picker locks while that area goes as geography ids."]

  H["<b>hasSearchArea</b><br>A bbox, a geography id or a polygon. The browser checks, and in BFF mode the scenario and wsdot routes check again. The config always carries a bbox, so every run passes."]

  V["<b>One form per query</b>: queryAreaVariables<br>The polygon's parts if there are any, else the geography ids if there are any, else the bbox."]

  FV["<b>Feed-versions phase</b><br>A frozen query takes its listed versions, with no feed search. Otherwise the feed search covers the bbox that resolveSearchBbox picks: the polygon's bbox, the bbox around the geographies, which it looks up in geoDatasetName, or the bbox."]

  X["<b>Refused</b><br>Some of the geographies aren't in geoDatasetName. The run stops and says how many."]

  R["<b>Runs</b><br>The stops, stop-cluster and census phases filter by the one form queryAreaVariables picks."]

  T1 & T2 & T3 --> P
  P -->|problems| C
  P -->|passes, WSDOT| W
  P -->|passes, browse or compare| H
  W --> H
  H --> V
  V --> FV
  FV -->|a search, with ids not all in geoDatasetName| X
  FV -->|feed versions found| R

  classDef step fill:#eeeeee,stroke:#888888,color:#111111
  classDef area fill:#cfe0fb,stroke:#2f5fa8,stroke-width:2px,color:#111111
  classDef cantRun fill:#f8d4dc,stroke:#b4405a,color:#111111
  classDef runs fill:#d4efd9,stroke:#2e8b47,color:#111111
  class T1,T2,T3,P,W,H,FV step
  class V area
  class C,X cantRun
  class R runs
```

## Where it lives

- `app/composables/scenarioInputs.ts`: `createScenarioInputs` reads and writes the URL's `geomSource`, `bbox`, `example`, `geographyIds` and `savedGeographies`.
- `app/components/cal/query.vue`: the mode picker, the boundary search, the custom-area panel, the mode watch that clears ids, and `validQueryParams`.
- `app/pages/tne.vue`: `querySubmitted`, `holdLinkedExtent` and `setMapExtent`; the boundaries in view and `toggleGeography`; the two `useScenario` calls, where only the page's gets `upload`.
- `app/components/cal/map.vue` and `app/composables/useBboxEditor.ts`: the drag handles (`commitBbox`) and the extent the map reports.
- `app/composables/useUploadedGeography.ts` and `src/core/geography-upload.ts`: the file on the Query tab, cleaned up by `processUpload`.
- `app/composables/useQueryGeography.ts`: `loadOne`, `savedGeographyLoading`, `queryPolygon`, `queryGeographyIds`, the messages and the dataset sync.
- `app/composables/useUserAssets.ts` and `app/components/cal/saved-geography/picker.vue`: `loadAccess`, `useSavedGeographies`, and the picker's `combinable`.
- `app/composables/useScenario.ts` and `src/scenario/check-inputs.ts`: `scenarioConfig`, `preflight`, `checkQuery`, `runQuery` and `checkInputs`.
- `app/composables/useWsdotReport.ts`: the report's config, `geoDatasetLockedReason` and `fetchReport`.
- `src/core/geom.ts`: `queryArea`, `hasSearchArea`, `queryAreaVariables`, `stopLocationFilter` and `mergePolygons`.
- `src/scenario/phases/feed-versions.ts` and `src/tl/census.ts`: `runFeedVersionsPhase`, `resolveSearchBbox` and `missingGeographiesProblem`.
