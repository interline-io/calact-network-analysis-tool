# Documentation site

The Network Analysis Tool documentation, built with [Zensical](https://zensical.org). It is a Python project that shares the repository with the app but not its tooling: the app's `pnpm install`, ESLint, typecheck, tests and deploys never touch this folder, and nothing here depends on the app's `node_modules`.

## Local use

Requires Python 3.11 or newer.

```bash
cd documentation
pnpm run setup   # or: python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
pnpm run dev     # live preview at http://localhost:8000
pnpm run build   # writes the static site to documentation/site/
```

`package.json` only wraps these commands; it has no dependencies and is not a pnpm workspace member. The zensical version is pinned in `requirements.txt`.

## CI

`.github/workflows/documentation.yml` builds the site on pull requests and pushes to `main` that change `documentation/**` (or that workflow file), and uploads the result as the `documentation-site` artifact. Code-only changes never trigger it.

In the other direction, the app's `lint.yml` and `test.yml` skip their jobs, and `deploy-staging.yml` does not run, when a change touches only `documentation/` files.

## Hosting (not set up yet)

The build output is a self-contained static folder with relative links, so either option works without content changes. Set `site_url` in `zensical.toml` to the final URL first.

- **GitHub Pages on a subdomain**: add a deploy job to the documentation workflow using `actions/upload-pages-artifact` and `actions/deploy-pages` (permissions `pages: write`, `id-token: write`), set Pages to "GitHub Actions" in the repository settings, and add a custom domain with a DNS CNAME.
- **Served by the app host**: build the site and copy `documentation/site/` into the app's deploy output under a `/docs/` path, then set `site_url` to the matching path. That is a change to the app's deploy workflows and is deliberately left for later.
