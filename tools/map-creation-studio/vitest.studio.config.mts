import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

// Studio unit/integration tests (R0 ADR-008). Kept in a dedicated config like
// vitest.lab.config.mts so committed studio work cannot perturb the game gate;
// game architecture guards for MCS live under tests/architecture (default gate).
//   npx vitest run --config tools/map-creation-studio/vitest.studio.config.mts
export default defineConfig({
  plugins: [vue()],
  // Pin vitest root to the studio package so `tests/**` never matches the game suite.
  root: fileURLToPath(new URL('.', import.meta.url)),
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('../../src', import.meta.url)),
      '@mcs': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
