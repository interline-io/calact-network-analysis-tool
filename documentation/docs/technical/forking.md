---
icon: lucide/git-fork
---

# Forking and customizing

## What a fork needs

- Access to the `@interline-io/catenary` and `@interline-io/tlv2-auth` packages, or replacements.
- A Transitland v2 GraphQL API and key. NAT uses newer API features, so a self-hosted backend must be at least the version pinned in `docker/tlserver/tlserver.docker`.
- An Auth0 tenant and application, or the login gate and require-login settings turned off.
- A Protomaps key, or a different basemap source (`app/utils/basemap.ts`).
- A host. The workflows in `.github/workflows` deploy to Interline's Cloudflare projects and need editing.
- Access to the Interline Web App, if saved geographies should work.

!!! warning "No alternative saved-geography backend"

    Without Interline Web App access, a fork loses saved geographies. [confirm how the UI behaves when IWA is unreachable]

## Where to customize

| To change | Look at |
| --------- | ------- |
| Backend API URL and key | `NUXT_TLV2PROXY_BACKENDS_DEFAULT_*` variables |
| Who can use the app | `app/layouts/default.vue`, `tlv2Auth` settings in `nuxt.config.ts` |
| Preset regions and defaults | `src/core/constants.ts` |
| Branding and text | `app/assets`, `main-header.vue`, `main-footer.vue`, `help.vue`, `index.vue` |
| Analyses | `src/analysis`, `app/components/analysis`, `server/api` |
| Data pipeline | `src/scenario/phases` |
| Deployment | `.github/workflows` |

## Open Questions

- Is a fork expected to keep using Interline-hosted services, or should the docs describe a fully independent setup?
- Is there Auth0 setup documentation forkers can follow?
