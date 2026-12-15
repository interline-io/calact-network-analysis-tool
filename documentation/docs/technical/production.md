---
icon: lucide/server
---

# Running NAT in production

## Where it runs today

- TODO: Details of prod and staging server setup that is useful to know

## External services

| Service | Used for | Needs |
| ------- | -------- | ----- |
| Transitland v2 API | All transit and census data | API key |
| Auth0 | Login | Tenant, application, API audience, `tl_calact_nat` role |
| Protomaps | Basemap tiles | API key |
| Interline Web App | Saved geographies | None (production only) |
| GitHub Packages | Installing `@interline-io` packages at build time | Token |
| Cloudflare | Hosting | API token and account ID in GitHub secrets |

## Configuration

Runtime settings are environment variables:

=== "Transitland"

    ```sh
    NUXT_TLV2PROXY_BACKENDS_DEFAULT_BASE   # API URL
    NUXT_TLV2PROXY_BACKENDS_DEFAULT_APIKEY # API key
    ```

=== "Auth0"

    ```sh
    NUXT_AUTH0_DOMAIN
    NUXT_AUTH0_CLIENT_ID
    NUXT_AUTH0_CLIENT_SECRET
    NUXT_AUTH0_SESSION_SECRET
    NUXT_AUTH0_APP_BASE_URL
    NUXT_AUTH0_AUDIENCE
    ```

=== "Maps and other"

    ```sh
    NUXT_PUBLIC_TLV2_PROTOMAPS_APIKEY # map tiles
    NUXT_PUBLIC_IWA_BASE_URL          # optional
    ```

## Build and release

- Build with `pnpm build`, using the Node version in `.nvmrc`.
- To release, publish a GitHub release. The production workflow builds and deploys it.
- Pull requests run the Lint and Test checks.

## Open Questions

- Where are runtime secrets configured, and who manages them? Who will manage them once we are in prod? Will Interline be staying on a maintenance contract?
- Which Transitland API plan and rate limits does production use?
- Who provisions Auth0 users and the `tl_calact_nat` role?
- What will the prod and staging domains be in final publish?
- Is there monitoring, alerting, or a rollback process?
