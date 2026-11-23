import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { mcsProjectStorePlugin } from './server/projectStorePlugin'

// Standalone Map Creation Studio dev app (R0 ADR-008).
// Runs from the game toolchain (game/node_modules) without its own package install:
//   npx vite --config tools/map-creation-studio/vite.studio.config.ts
// Aliases:
//   @    -> game/src            (READ-ONLY production imports: parity/provider only, ADR-008 allowlist)
//   @mcs -> studio src
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [vue(), mcsProjectStorePlugin()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('../../src', import.meta.url)),
      '@mcs': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5180,
    strictPort: false,
  },
  build: {
    outDir: '../../dist/map-creation-studio',
    emptyOutDir: true,
  },
})
