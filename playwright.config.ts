import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'
import { devPortForRoot } from './scripts/dev-port.ts'

const DEV_PORT = String(
  process.env.DEV_PORT ?? devPortForRoot(fileURLToPath(new URL('.', import.meta.url))),
)

// Respect explicit PLAYWRIGHT_CHANNEL; default to msedge on Windows CI and bundled Chromium elsewhere.
const EXPLICIT_CHANNEL = process.env.PLAYWRIGHT_CHANNEL?.trim()
const BROWSER_CHANNEL = EXPLICIT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined)
const BASE_DEVICE =
  BROWSER_CHANNEL === 'msedge' ? devices['Desktop Edge'] : devices['Desktop Chrome']

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  use: {
    ...BASE_DEVICE,
    ...(BROWSER_CHANNEL ? { channel: BROWSER_CHANNEL } : {}),
    // Use localhost rather than 127.0.0.1 because Vite binds ::1 on Windows by default.
    baseURL: `http://localhost:${DEV_PORT}`,
    viewport: { width: 1600, height: 900 },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev',
    url: `http://localhost:${DEV_PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
    env: {
      DISABLE_VUE_DEVTOOLS: '1',
    },
  },
})
