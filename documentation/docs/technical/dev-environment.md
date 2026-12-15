---
icon: lucide/terminal
---

# Setting up a dev environment

## Requirements

- Node.js, the version in `.nvmrc`
- pnpm, the version pinned in `package.json`
- Git LFS (test fixture data)
- Docker (local Transitland test server)
- A GitHub token that can read packages, set as `NODE_AUTH_TOKEN`, to install the `@interline-io` packages

## Steps

1. Clone the repo.
2. Run `nvm use` and set `NODE_AUTH_TOKEN`.
3. Install dependencies:

    ```sh
    pnpm install
    ```

4. Start the local test services. This downloads fixture dumps (about 252 MB), builds a Transitland server image, and starts PostGIS and the server on `localhost:28080`:

    ```sh
    cd docker
    ./reset-test-services.sh
    ./check-test-services.sh # waits until services are healthy
    ```

5. From the repo root, point the app at the local server (this also turns login off):

    ```sh
    source docker/docker-env.sh
    ```

6. Start the dev server:

    ```sh
    pnpm dev
    ```

    The app is at <http://localhost:3000>.

!!! warning "Do not keep a `.env` file"

    Nuxt loads `.env` automatically and it can silently change which server the app talks to. Set variables from your shell or a secrets manager instead.

## Using a hosted Transitland API

Set the Transitland base URL and API key and the Protomaps key (see `.env.example` for names). To test real login, enable the login gate and require-login settings and provide the Auth0 settings.

## Everyday commands

| Command | Purpose |
| ------- | ------- |
| `pnpm dev` | Dev server |
| `pnpm build` / `pnpm start` | Production build and run |
| `pnpm check` | Lint with auto-fix, then typecheck |
| `pnpm test` | Unit and integration tests (needs Docker services) |
| `pnpm test:browser` | Playwright browser tests |
| `pnpm calact` | Command line tool |

## Open Questions

- Can outside contributors access the `@interline-io` packages?
- Can outside contributors get Transitland and Protomaps keys? How will we manage future access to Transitland?
- What are the minimum Docker resources and supported operating systems?
