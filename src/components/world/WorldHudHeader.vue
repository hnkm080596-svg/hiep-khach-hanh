<script setup lang="ts">
// Read-only top bar projecting Realm, Sect, Zone, simulation tick clock, and Phaser readiness.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ZoneId } from '@/core/foundation/ids'
import type { RealmId } from '@/core/foundation/realm'
import { getWorldZone } from '@/core/world/WorldZoneRegistry'
import { resolveZoneTitleKey } from './worldZoneTitles'

interface Props {
  activeRealmId: RealmId
  activeSectId: string | null
  currentZoneId: ZoneId
  equippedTitleId?: string | null
  simTickCount: number
  simElapsedSeconds: number
  phaserReady: boolean
}

const props = defineProps<Props>()
const { t, te } = useI18n()

const realmLabel = computed(() => t(`realms.${props.activeRealmId}`))
const sectLabel = computed(() =>
  props.activeSectId === null ? t('sect.sectless') : t(`sects.${props.activeSectId}.name`),
)
const titleLabel = computed(() => {
  if (!props.equippedTitleId) return null
  const key = `titles.${props.equippedTitleId}.name`
  return te(key) ? t(key) : props.equippedTitleId
})
const zoneLabel = computed(() => {
  const key = resolveZoneTitleKey(props.currentZoneId)
  return key && te(key) ? t(key) : (getWorldZone(props.currentZoneId)?.name ?? t('world.starterCourtyard'))
})
const statusLabel = computed(() =>
  props.phaserReady ? t('world.statusReady') : t('world.statusBooting'),
)
</script>

<template>
  <header class="wuxia-hud-bar">
    <div class="wuxia-brand">
      <h1 class="wuxia-title">{{ t('app.title') }}</h1>
      <span class="wuxia-subtitle">{{ t('app.subtitle') }}</span>
    </div>
    <div class="wuxia-meta" data-testid="hud-meta">
      <span v-if="titleLabel" class="wuxia-pill wuxia-title-pill" data-testid="hud-player-title">
        {{ titleLabel }}
      </span>
      <span class="wuxia-pill" data-testid="hud-realm">{{ realmLabel }}</span>
      <span class="wuxia-pill" data-testid="hud-sect">{{ sectLabel }}</span>
      <span class="wuxia-pill" data-testid="hud-zone">{{ zoneLabel }}</span>
      <span
        class="wuxia-pill"
        data-testid="hud-sim-clock"
        :data-tick-count="String(simTickCount)"
        :data-sim-seconds="simElapsedSeconds.toFixed(2)"
      >
        {{ t('world.simClock', { ticks: simTickCount }) }}
      </span>
      <span class="wuxia-status" :data-ready="phaserReady ? 'true' : 'false'">
        {{ statusLabel }}
      </span>
    </div>
  </header>
</template>

<style scoped>
.wuxia-hud-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 18px;
  border-bottom: 1px solid #2e3832;
  background: #161c19;
}
.wuxia-brand {
  display: flex;
  align-items: baseline;
  gap: 12px;
}
.wuxia-title {
  margin: 0;
  font-size: 18px;
  letter-spacing: 0.04em;
  color: #e6c178;
}
.wuxia-subtitle {
  font-size: 12px;
  color: #9ba89f;
}
.wuxia-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}
.wuxia-pill {
  padding: 3px 10px;
  border: 1px solid #3c4b42;
  border-radius: 4px;
  background: #1d2521;
}
.wuxia-title-pill {
  border-color: #b58d40;
  color: #f4d68c;
  background: #2b2314;
}
.wuxia-status {
  color: #9ba89f;
}
.wuxia-status[data-ready='true'] {
  color: #8fd19e;
}
</style>
