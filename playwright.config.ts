import { defineConfig, devices } from '@playwright/test'

// Set PORT to test beside a dev server already on 3000, which would otherwise
// be the server tested. A second `pnpm dev` needs its own checkout.
const baseURL = `http://localhost:${process.env.PORT || 3000}`

export default defineConfig({
  testDir: './test/browser',
  outputDir: './tmp/test-results',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: './tmp/playwright-report', open: 'never' }]],
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        headless: !!process.env.CI,
        launchOptions: {
          // CI runners have no GPU, and the map needs WebGL
          args: process.env.CI ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [],
        },
      },
    },
  ],
  webServer: {
    // CI builds the app first, and tests the build
    command: process.env.CI ? 'pnpm start' : 'pnpm dev',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120 * 1000,
    env: {
      // Disable Auth0 login gate for browser tests
      NUXT_PUBLIC_TLV2_LOGIN_GATE: 'false',
      NUXT_PUBLIC_TLV2_REQUIRE_LOGIN: 'false',
      // Point at the fixture tlserver (docker/docker-compose.services.yaml)
      NUXT_TLV2PROXY_BACKENDS_DEFAULT_BASE: process.env.NUXT_TLV2PROXY_BACKENDS_DEFAULT_BASE || 'http://localhost:28080',
    },
  },
})
