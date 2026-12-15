---
icon: lucide/blocks
---

# Architecture

NAT is a web app for browsing, analyzing, and mapping transit service (stops, routes, schedules, GTFS-Flex, census overlays). A user picks an area and a date range; NAT fetches the data for that area and shows maps, tables, and reports.

!!! note "NAT stores no transit data"

    All transit and census data comes from the Transitland API. The only persistent user data is saved geographies (stored in the Interline Web App) and a few browser `localStorage` items.

## Main pieces

- **Browser app**: single-page Vue 3 / Nuxt 4 app (server-side rendering off), using MapLibre for maps.
- **Server routes**: small Nitro endpoints in `server/api` that run the heavy data fetching and keep API credentials off the browser.
- **Transitland GraphQL API**: the data source.
- **Auth0**: login. Access requires the `tl_calact_nat` role.
- **Interline Web App (IWA)**: stores each user's saved geographies.
- **Protomaps**: basemap tiles.

[insert polished architecture diagram? Probably doesn't matter]

## How a request flows

1. The user sets up a query in the browser. Area, dates, and filters live in the page URL.
2. The browser sends one `POST` to a server route, for example `/api/scenario`.
3. The route builds a GraphQL client using the user's Auth0 token plus the server's API key.
4. The route runs a multi-step "phase" pipeline (feed versions, stops, routes, departures, flex, census, ...) with limited concurrency.
5. Each phase streams its data back as newline-delimited JSON (NDJSON).
6. The browser builds up the data and renders maps, data grids, and reports. Filtering after the fetch happens in the browser.

## Code layout

| Path | Contents |
| ---- | -------- |
| `app/` | Browser app: pages (main page `tne.vue`), components, composables |
| `server/` | Nitro routes and helpers (auth, GraphQL client, IWA client) |
| `src/scenario/` | Scenario pipeline phases, filtering, reports |
| `src/analysis/` | WSDOT, VisionEval, and NTD analyses |
| `src/cli/` | Command line tool |
| `docker/` | Local Transitland server plus PostGIS |
| `test/`, `testdata/` | Tests and fixtures (large dumps in Git LFS) |

## Open Questions

- Confirm the request flow against `server/api/scenario.post.ts` and `server/utils/phase-stream.ts`.
- Decide whether to document the experimental "direct" fetch mode (browser web worker).
- Confirm how feed version import button and job tracking will work (is job tracking just for debug?)
