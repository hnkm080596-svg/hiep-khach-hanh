<script setup lang="ts">
// Corner build/version watermark displayed across title, character creation, and world HUD.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

declare const __APP_VERSION__: string | undefined

const props = withDefaults(
  defineProps<{
    inWorld?: boolean
    versionOverride?: string
  }>(),
  {
    inWorld: false,
    versionOverride: undefined,
  },
)

const { t, te } = useI18n()

const resolvedVersion = computed(() => {
  const override = props.versionOverride?.trim()
  if (override) return override
  if (typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim().length > 0) {
    return __APP_VERSION__.trim()
  }
  return '0.1.0'
})

const versionText = computed(() =>
  te('app.versionBadge')
    ? t('app.versionBadge', { version: resolvedVersion.value })
    : `v${resolvedVersion.value}`,
)
</script>

<template>
  <div
    class="app-version-badge"
    :class="{ 'is-in-world': inWorld }"
    data-testid="app-version-badge"
    aria-live="off"
  >
    {{ versionText }}
  </div>
</template>

<style scoped>
.app-version-badge {
  position: fixed;
  right: 14px;
  bottom: 10px;
  z-index: 82;
  padding: 2px 10px;
  border-radius: 999px;
  border: 1px solid rgba(201, 154, 74, 0.38);
  background: rgba(18, 14, 9, 0.62);
  color: #efe1c2;
  font-family: var(--hk-font-ui, 'PC Paper Serif', serif);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: 0.03em;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.88);
  pointer-events: none;
  user-select: none;
  white-space: nowrap;
}

.app-version-badge.is-in-world {
  right: auto;
  left: 16px;
  bottom: 1px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: rgba(239, 225, 194, 0.68);
  font-size: 9.5px;
  line-height: 1;
  text-shadow:
    0 1px 2px rgba(0, 0, 0, 0.96),
    0 0 6px rgba(0, 0, 0, 0.85);
}
</style>
