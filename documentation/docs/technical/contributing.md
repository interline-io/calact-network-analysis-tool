---
icon: lucide/git-pull-request
---

# Contributing

[insert welcome and policy on outside contributions]

## Workflow

1. Find or open a GitHub issue.
2. Branch from `main`.
3. Run `pnpm check` and `pnpm test` (against the Docker test services).
4. Open a pull request to `main`. It runs the Lint and Test workflows, and the branch gets a Cloudflare preview deployment.

Releases are published by maintainers as GitHub releases.

## Code conventions

!!! info "Testing policy"

    Integration tests run against the real Transitland test server, not mocked GraphQL responses. If a change needs a newer `transitland-lib`, update the pin in `docker/tlserver/tlserver.docker` in the same branch.