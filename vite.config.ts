/// <reference types="vitest/config" />
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import { devPortForRoot } from './scripts/dev-port.ts'

const projectRoot = fileURLToPath(new URL('.', import.meta.url))

function resolveAppVersionLabel(): string {
  const pkgRaw = readFileSync(new URL('./package.json', import.meta.url), 'utf8')
  const pkg = JSON.parse(pkgRaw) as { readonly version?: string }
  const baseVersion = (pkg.version ?? '0.1.0').trim() || '0.1.0'
  try {
    const shortSha = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      cwd: projectRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    }).trim()
    return shortSha ? `${baseVersion} (${shortSha})` : baseVersion
  } catch {
    return baseVersion
  }
}

const devPort = Number(
  process.env.DEV_PORT ?? devPortForRoot(projectRoot),
)

const enableDevTools = process.env.DISABLE_VUE_DEVTOOLS !== '1' && !process.env.CI

export default defineConfig(({ command }) => ({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(resolveAppVersionLabel()),
    __WS3D_ASSET_REV__: JSON.stringify(
      command === 'build' ? new Date().toISOString().replace(/\D/g, '').slice(0, 14) : '',
    ),
  },
  plugins: [vue(), ...(enableDevTools ? [vueDevTools()] : [])],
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
            return undefined
          }
          if (/[\\/]src[\\/]locales[\\/]en\.json$/.test(id)) {
            return 'locale-en'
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
    testTimeout: 15_000,
    include: [
      'src/**/*.test.ts',
      'tests/architecture/**/*.test.ts',
      'tests/property/**/*.test.ts',
      'tests/simulation/**/*.test.ts',
    ],
  },
}))
