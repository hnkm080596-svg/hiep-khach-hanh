/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import { devPortForRoot } from './scripts/dev-port.ts'

const devPort = Number(
  process.env.DEV_PORT ?? devPortForRoot(fileURLToPath(new URL('.', import.meta.url))),
)

export default defineConfig({
  base: './',
  plugins: [vue(), vueDevTools()],
  server: {
    port: devPort,
    strictPort: true,
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Split heavy libraries and static data out of the entry chunk so index-*.js stays under 900KB.
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (/[\\/]node_modules[\\/]phaser[\\/]/.test(id)) {
              return 'phaser'
            }
            if (/[\\/]node_modules[\\/]three[\\/]/.test(id)) {
              return 'three'
            }
            if (
              /[\\/]node_modules[\\/](vue|@vue|pinia|vue-i18n|@intlify|@floating-ui)[\\/]/.test(
                id,
              )
            ) {
              return 'vendor'
            }
            if (
              /[\\/]node_modules[\\/](tone|standardized-audio-context|automation-events|tslib)[\\/]/.test(
                id,
              )
            ) {
              return 'audio-vendor'
            }
            return undefined
          }
          if (/[\\/]src[\\/](data|locales)[\\/]/.test(id)) {
            return 'game-data'
          }
          if (/[\\/]src[\\/]core[\\/]world-combat[\\/]/.test(id)) {
            return 'world-combat'
          }
          if (/[\\/]src[\\/]core[\\/]/.test(id)) {
            return 'game-core'
          }
          return undefined
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: [
      'src/**/*.test.ts',
      'tests/architecture/**/*.test.ts',
      'tests/property/**/*.test.ts',
      'tests/simulation/**/*.test.ts',
    ],
  },
})
