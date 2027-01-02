# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

CALACT Network Analysis Tool — a Nuxt 4 (Vue 3) SPA for browsing, analyzing, and visualizing transit networks across California, Oregon, and Washington. Built for CALACT and partner agencies (ODOT, WSDOT). Users query transit data (stops, routes, schedules, flex services) through a geographic interface with filtering, analysis, and reporting. Uses TypeScript with strict mode and strict Vue templates.

## Commands

```bash
pnpm dev          # Dev server at localhost:3000
pnpm dev:op       # Dev server with a 1Password Environment's variables (op run)
pnpm build        # Production build
pnpm start        # Launch production server
pnpm lint         # ESLint (flat config)
pnpm test         # Vitest with coverage (single run)
pnpm test:watch   # Vitest in watch mode
pnpm check        # Lint (with --fix) + typecheck
pnpm calact       # Run CLI tool (tsx src/cli/calact.ts)
```

To use local copies of dependencies: run `pnpm link ../catenary` or `pnpm link ../tlv2-apps/packages/tlv2-auth` here.

## Architecture

### Framework & Config
- **Nuxt 4** with SSR disabled (`ssr: false`) — runs as an SPA
- **TypeScript strict mode** with `strictTemplates: true` for Vue template prop checking
- **Bulma CSS** via SCSS (`app/assets/main.scss`)
- **Node.js v24** (see `.nvmrc`)
- **Auth0** login gate with role `tl_calact_nat` required for access

### Key Dependencies
- **`@interline-io/catenary`** — Vue 3 UI component library (Bulma-based): buttons, forms, modals, tables, notifications, etc. Registered globally via plugin with `Cat` prefix.
- **`@interline-io/tlv2-auth`** — Nuxt 4 module providing Auth0 server-side sessions, CSRF protection, and API proxy (`/api/proxy/{backend}/...`). Provides `useUser()`, `useLogin()`, `useLogout()`, `useApiEndpoint()` composables.

### Data Flow
- **Transitland GraphQL API** is the primary data source, accessed through tlv2-auth's proxy system
- Frontend sends scenario parameters (bbox, date range, filters) to **server API routes** (`server/api/`)
- Server routes invoke core logic in `src/scenario/` and `src/analysis/` to fetch and process data
- Results stream back to the client as **NDJSON** (newline-delimited JSON) via `ReadableStream`
- Frontend renders results on MapLibre GL maps and data grids with filtering, export (CSV/GeoJSON), and reporting

### State ownership & data flow
- Data fetching lives in the container page (`app/pages/tne.vue`) or composables it calls. The main scenario results stream in from the `/api/scenario` endpoint as NDJSON over `fetch` — the Transitland GraphQL queries run **server-side** in `server/api/` → `src/scenario`, not via client Apollo. Supporting data fetched client-side with Apollo `useQuery` (census layers, choropleth/buffer geometry, viewport geographies) is kept here too. Fetched and derived results flow down to child components as plain props.
- The main data-flow components (filter, report, map, census panel) — and any composables/helpers they use — must be driveable from plain props, so they render and test without a live scenario stream or a seeded Apollo cache. Composables/helpers that *process props or derive new values from props* are fine anywhere; the constraint is no fetching or direct Apollo-cache access (nothing that can't be passed in as plain data).
- Pages pass scenario parameters down explicitly. tne.vue reads the URL with `useUrlQuery()` and builds the scenario's parameters with `createScenarioParams` (`app/composables/scenarioParams.ts`): `inputs`, `fetchSettings`, `filters` and `display`, computed refs over one query. A parameter's group says what changing it does. Inputs choose a scenario's data: its area, dates, census datasets and feed versions, so a change makes a different scenario. Fetch settings choose what a run fetches from those inputs, so a change can call for new data but never makes a different scenario; the Query tab's include toggles take effect at the next run, though the default for which service types show follows them at once. Filters and display narrow and draw the results without changing the data, though either can prompt a request of its own: the census clip follows the marked stops, and the stop buffer overlay fetches its outlines. A comparison shares the display settings and the census overlay's fetch settings with the page's query (`COMPARISON_SHARED_KEYS`), so both maps display alike, and each query keeps its own inputs, filters and other fetch settings. Display's one exception is `geomLayer`, the layer the Query tab's boundary search offers: it neither narrows nor draws results, and a comparison doesn't share the setting. Put a new parameter in the group that matches what changing it does. Components that edit parameters take the whole set as a `scenarioParams` prop, views that only show a value or two take plain props, and composables take the refs they read, except `useScenario`, which takes the whole set. Nothing below a page calls `useUrlQuery()`, so a second parameter set, built with `querySource` over its own `PendingQuery`, can sit beside the URL's.
- Exception: self-contained interactive widgets that fetch their own options — the feed-version and census-dataset pickers, and query.vue's geography typeahead — may own their Apollo queries; their data isn't part of the scenario-result graph. The saved-geography picker, the comparison picker and its saved-query list, the save modal and the profile managers likewise read and write the user's saved boundaries and queries themselves (`app/composables/useUserAssets.ts`); loading a chosen boundary into the query area stays in `useScenario` (`useQueryGeography`).
- Keep `tne.vue` as the composition root. `useScenario` (`app/composables/useScenario.ts`) builds one scenario's data graph from a parameter set: its query area, config and filter, run and refetches, and the features and rows the map and reports draw. tne.vue calls `useScenario` and wires the page's tabs, panels and modals to the result, so the app's data flow reads in those two files. It calls `useScenario` a second time for a comparison: another query's parameters, held in memory, whose shared settings come from the URL's through `sharedKeysSource`, so both maps display alike. Only the URL's `useScenario` call gets the file being uploaded on the Query tab (`upload`), so a comparison's area is only ever its saved boundaries. A comparison whose query fails its checks doesn't run; the page offers to open that query in a new tab, which starts from a fresh state, as the profile page's Load does. Every run from the browser passes one preflight first, `useScenario`'s `preflight`, once the query's area has loaded: it checks the area, the census datasets, the census geographies against the geography dataset, and every feed version the query lists, the same way for a new query and a saved one. A scenario's `runQuery` calls it before a browse run, for the page's query and a comparison's alike, and returns the problems instead of running; the page lists them in a notice. The WSDOT reports call the page's preflight as their base, then their own checks. A run may check more as it goes: the server refuses census geographies that aren't all in a run's dataset, rather than search the box, and frozen feed versions it can't use.

### Directory Structure
- `app/pages/` — File-based routes: `index.vue` (home), `tne.vue` (Transit Network Explorer — the main app), `help.vue`, `admin/profile.vue`
- `app/components/cal/` — Main UI: query builder, map, data grid, filtering, reports, CSV/GeoJSON download, map sharing
- `app/components/cal/transfer/` — Transfer Analyst: its report, settings, stops and platforms map, and trip tags
- `app/components/cal/access/` — Access analysis: its panel, and the settings and map overlays that compare two on a split map. `useAccessAnalysis` runs one against the loaded browse query, `useAccessComparison` runs the page's and a second beside it, and `useTransitlandIsochroneApi` asks the router for its bands, with requests built and read by `src/tl/isochrone.ts`
- `app/components/cal/compare/` — Comparison: the picker that loads another query, saved or from a link, and the drawer of the settings both maps share
- `app/components/cal/user-asset/` — What users keep in their Interline account, shared by saved boundaries and saved queries: the save modal and the profile page's manager
- `app/components/cal/saved-geography/` — Saved boundaries: the Query tab's picker, and the profile page's manager
- `app/components/cal/saved-query/` — Saved queries, each a page's URL query: the comparison picker's list, and the profile page's manager
- `app/components/analysis/` — Analysis-specific views: WSDOT service levels, WSDOT stops/routes, VisionEval
- `app/composables/` — `useNavGuard` (declares work to ask about before the user discards it), `useFlexAreaFormatting`, `useDebugMenu`, `useToastNotification`
- `app/layouts/` — `default` (sidebar + login-gated content area)
- `src/core/` — Shared utilities: GraphQL client, date/time helpers, geometry, streaming, constants, colors, task queue
- `src/tl/` — Transitland API integration: stops, routes, departures, agencies, feed versions, census geographies, GTFS-Flex
- `src/scenario/` — Scenario data fetching, filtering (by agency, route type, date, time), route headway/frequency calculations
- `src/analysis/` — Analysis modules: `wsdot/` (service levels 1–6), `wsdot-stops-routes/`, `visioneval/`, `ntd/`
- `src/cli/` — CLI entry points for running scenarios and analyses outside the browser
- `server/api/` — Nitro endpoints: `scenario.post.ts`, `wsdot.post.ts`, `visioneval.post.ts`, `examples.get.ts`
- `testdata/` — Test fixtures (GTFS feeds, WSDOT scenario data)
- `public/examples/` — Canned example queries
- `documentation/` — Separate zensical (Python) docs site with its own `zensical.toml`, `requirements.txt` and `package.json`. Not part of the Nuxt app: excluded from ESLint and tsconfig, and built only by `.github/workflows/documentation.yml`. See `documentation/README.md`.

### Analysis Types
- **Scenario (Browse)**: Explore stops, routes, and schedules within a bounding box and date range
- **WSDOT Service Levels**: Classify routes by service quality (Level 1–6 + night service)
- **WSDOT Stops & Routes**: Detailed stop/route availability analysis
- **VisionEval**: Future scenario planning integration
- **NTD**: National Transit Database reporting

### Key Domain Concepts
- **Scenario**: A query combining geographic bounds (bbox), date range, and configuration (fixed-route/flex toggles, aggregation layer)
- **GTFS-Flex**: Demand-responsive transit support with pickup/dropoff area types and advance notice categories
- **Canned bounding boxes**: Predefined geographic areas (Portland, Seattle, Bend, Eugene, Salem, WA, OR) in `src/core/constants.ts`
- **Census geography integration**: Tract/blockgroup overlays for demographic analysis
- **Service dates**: Departures are stored, sent and counted by GTFS service date, with times past 24:00:00 after midnight, for stops and routes alike: Friday means Friday's schedule, including its buses after midnight. Only comparing real moments (transfers, and the WSDOT levels' calendar hours) uses local time, and `src/tl/local-time.ts` is the only code that converts between the two. Never work out a calendar date from GTFS seconds anywhere else. `docs/data-flow.md` has the detail.
- **Frozen feed versions**: Saving a query writes the feed versions its run used into `fvids` and sets `fvidsOnly=true`, so the saved query runs exactly those versions, and its run stops rather than drop one that's gone or isn't imported. Users rely on a frozen set staying as saved: only the Query tab's Unfreeze, which the user confirms, clears `fvidsOnly`. No input edit or other code path may clear the flag.

## Verifying Changes

After making edits, run `pnpm check` to verify correctness (lint with auto-fix + typecheck). **Always run this before presenting work as done or ready for testing** — never skip the typecheck step.

## Testing against the live server

`docker/docker-compose.services.yaml` runs a real Transitland server (tlserver, built from the transitland-lib commit pinned in `docker/tlserver/tlserver.docker`) on fixture GTFS and census data, published at `localhost:28080`. `cd docker && ./reset-test-services.sh` rebuilds and restores it; `./check-test-services.sh` waits until it's healthy. CI starts the same services before the tests.

**Always `source docker/docker-env.sh` first.** It points the shell at the stack: the GraphQL base the test suite and CLI use, the dev server's API proxy, and the Auth0 gate (off). Source it before `pnpm dev`, `pnpm test`, `pnpm test:browser` or the CLI. Don't hand-set these variables or point a config at another server.

**Never use mocks for what this server covers.** Mocked GraphQL responses have no value here: they only confirm the client sent what it meant to send, and catch nothing the server would reject or answer wrong. Test new API fields, filters and query shapes against the live server, as the integration suites in `src/scenario/scenario-census.test.ts` do. A change that needs a newer transitland-lib bumps the tlserver pin in the same branch. (The outside clip's mocked tests passed while the fixture server rejected `stop_buffer.exclude`.)

## Git & PRs

Never create a PR or merge a PR automatically. Opening and merging PRs is always a 100% manual action by the repo owner. You may prepare branches, commits, and PR descriptions (see "PR Summary" below), but stop short of `gh pr create` or `gh pr merge` unless explicitly instructed in the current turn.

## Working from GitHub issues

Critical information from collaborators is often in the issue follow-up comments, not only the original description. When asked to work on an issue, always read the full comment thread — including wireframes, design mockups, attached images, clarifications, and user feedback — and consider them alongside the original description. Use `gh issue view <num> --comments` and fetch any image attachments (e.g. `curl` the `github.com/user-attachments/...` URLs) so you can view them before planning or implementing.

## Code Conventions
- Vue 3 Composition API with `<script setup lang="ts">`
- 2-space indentation, LF line endings
- ESLint rules inlined in `eslint.config.ts` (stylistic and TypeScript rules)
- Always use braces `{}` for `if`/`for`/`while` blocks — never single-line returns without braces
- Tests use `filename.test.ts` pattern alongside source files in `src/`
- Playwright tests (`test/browser/`, `pnpm test:browser`) cover only what needs a real browser: that controls reach the results, and moves between the map, tables and panels. Logic, wording and defaults are tested in Vitest, and not repeated in the browser. CI runs both.
- Package manager: pnpm (v10.x)
- CSS class names on our own components are prefixed with `cal-` (e.g. `cal-map-sidebar`, `cal-census-details-header`). Do not introduce unprefixed class names for component-internal styling — they can collide with Bulma, Catenary, or other libraries.
- A major feature's components live in their own directory under `app/components/cal/`, as the Transfer Analyst's do in `cal/transfer/`. Name the files without the directory's prefix: Nuxt prefixes the path, so `cal/transfer/report.vue` is `<cal-transfer-report>`.

## Logging
- Every console line starts with a lowercase tag in brackets: a scenario phase's plan name (`[stops]`, `[fares]`), a run's endpoint (`[scenario]`, `[wsdot]`), or the module's name (`[gql]`, `[iwa]`, `[trip-details]`). The message starts lowercase unless it opens with a name that has its own case, and carries no emoji.
- A phase logs one summary line when it finishes, not a line per feed version, page or batch. `TL_LOG=trace` covers per-request detail.
- A line that names a feed names its version too, as `onestop_id:sha1`, or `onestop_id:id` where the code holds the feed version's id.
- Warnings and errors pass the error object as the last argument rather than interpolating its message.
- The CLI's output in `src/cli/` is its interface, not logging, and keeps its own format.

## Geometry operations: server-side only

Avoid client-side geometry operations (union, buffer, intersection, difference, area, etc.) — including via turf.js or any other JS geometry library. These libraries are not production-grade and cannot be trusted to agree closely with the calculations done in PostGIS on the backend. Always perform geometric work server-side via the Transitland GraphQL API (e.g. `stop_buffer`, `intersection_area`, `intersection_geometry`) and consume the results on the client. If a feature appears to require client-side geometry, treat that as a signal to extend the backend or adjust the design — not to introduce client-side geometric math.

**Exception:** shrinking an uploaded boundary (#477, `src/core/geography-upload.ts`) — rounding its coordinates, and simplifying it as a TopoJSON topology so shared borders stay shared. This prepares the input the server then repairs, clips and measures; it never stands in for a result PostGIS computes.

**Exception:** computing a bounding box around features client-side (min/max of coordinates, e.g. `@turf/bbox` or hand-rolled) is fine — it's arithmetic, not a geometric calculation, and the result only needs to be approximate (e.g. for padding a query area or framing a map view). The ban is on operations whose correctness depends on agreeing with PostGIS.

**Exception:** a haversine distance between two points is fine client-side. Don't present a bounding box as a way around this rule where the question is a distance. When the Transitland API can answer it directly, as a stops search with `location.near` does, prefer the API.

## GraphQL documents: static literals only

Every GraphQL query is a static `gql` literal, with its values passed as variables. Never build a document at runtime: no generated aliases, repeated fields, field lists, fragments or variable declarations, and no `gql(…)` called on an assembled string, even when only indices vary. This is absolutely forbidden. When one request can't express what a feature needs, the API lacks a capability: add it in transitland-lib, with a tlserver pin bump, or send one static request per item.

## Transitland operators: not without review

calact works with GTFS agencies (`agency` on routes, `agencies` on feed versions) and never with Transitland's operator concept. That covers the GraphQL `Operator` type and everything that reaches one: `operators` queries, `Agency.operator`, `Feed.associated_operators`, and operator Onestop IDs, including `operator_onestop_id` filters and `Agency.onestop_id`, which can hold its operator's ID. Bringing in any of them needs a serious discussion with the repo owner and vetting first; don't add one on your own initiative, even where it looks like a better fit than agencies.

## Environment Variables

Interline doesn't use `.env` files: Nuxt loads one on its own, so a stray file silently changes which server the app uses. Set the environment from sources you load on purpose: `source docker/docker-env.sh` for the local docker stack, and 1Password Environments for API keys.

Load a 1Password Environment with `op run`, not as a local `.env` file. `pnpm dev:op` runs the dev server under `op run --environment "$CALACT_OP_ENVIRONMENT"`, with the Environment's ID in that variable. A local `.env` file from 1Password is a named pipe that looks changed every time it is read, and the Nuxt CLI restarts the dev server whenever `.env` changes, so the server restarts in a loop; turn the local `.env` file off in the Environment. Variables from the Environment take precedence over the shell's, including those `docker/docker-env.sh` sets.

Key variables:
- `TRANSITLAND_API_BASE` — GraphQL API endpoint (used by CLI)
- `NUXT_TLV2PROXY_BACKENDS_DEFAULT_BASE` / `NUXT_TLV2PROXY_BACKENDS_DEFAULT_APIKEY` — Transitland API base URL and apikey, for the proxy and the server API. tlv2-auth's proxy forwards only the caller's credential, so `server/plugins/proxy-apikey.ts` adds the apikey
- `NUXT_TLV2PROXY_BACKENDS_HYBRID_BASE` / `NUXT_TLV2PROXY_BACKENDS_HYBRID_APIKEY` — base URL and apikey for the hybrid backend, a separate implementation of the Transitland API. In the debug menu's hybrid mode, the browser sends every GraphQL request to this backend, Apollo's as well as a run's. `docker/docker-env.sh` sets the base, and the apikey comes from 1Password.
- `NUXT_PUBLIC_TLV2_PROTOMAPS_APIKEY` — Map tiles API key
- `NUXT_PUBLIC_TLV2_LOGIN_GATE` / `NUXT_PUBLIC_TLV2_REQUIRE_LOGIN` — Set to `true` to test production auth behavior

## PR Summary

When asked to "generate PR summary", run `git diff main...HEAD` and `git log main..HEAD --oneline` to analyze all changes on the current branch, then output a GitHub-flavored markdown PR description wrapped in a fenced code block so it can be copy-pasted. No emojis, no checklists. Use this structure:

```
## Summary
<high-level one paragraph description of the PR>

## User-facing changes
<high-level description of changes to user interface, less focused on code details>

### <user-facing changes theme 1>
<bulleted list of user-facing changes>

### <user-facing changes theme 2>
<bulleted list of user-facing changes>

## Implementation details

### <theme 1>
<bulleted details>

### <theme 2>
<bulleted details>

## User test plan
<manual verification steps relevant to the changes; do not include pnpm test/lint/typecheck as those are handled by CI>
```
