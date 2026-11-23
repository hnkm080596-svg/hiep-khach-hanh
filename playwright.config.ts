import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'
import { devPortForRoot } from './scripts/dev-port.ts'

const DEV_PORT = String(
  process.env.DEV_PORT ?? devPortForRoot(fileURLToPath(new URL('.', import.meta.url))),
)

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  use: {
    ...devices['Desktop Edge'],
    channel: 'msedge',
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
  },
})
