<script setup lang="ts">
// Floating Song-Ming Wuxia HUD pill rendered inside Bi Canh 3D instances.
// Zero backdrop-filter, zero drop-shadow, zero layout transitions, and ASCII-only template.

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import type { DungeonArenaSnapshot } from '@/core/dungeon/DungeonArenaRuntime'

const props = defineProps<{
  readonly arenaSnapshot: DungeonArenaSnapshot | null
}>()

const emit = defineEmits<{
  (e: 'retreat'): void
  (e: 'openOffers'): void
}>()

const { t, te, locale } = useI18n()

const isVisible = computed(() => {
  const st = props.arenaSnapshot?.stage
  return (
    st === 'wave_1_elites' ||
    st === 'wave_2_elites' ||
    st === 'wave_3_boss' ||
    st === 'victory'
  )
})

const isVictory = computed(() => props.arenaSnapshot?.stage === 'victory')
const isBossStage = computed(() => props.arenaSnapshot?.stage === 'wave_3_boss')

const dungeonTitle = computed(() => {
  const key = props.arenaSnapshot?.dungeonNameKey
  if (!key) return props.arenaSnapshot?.dungeonId ?? ''
  return te(key) ? t(key) : key
})

const waveLabel = computed(() => {
  const snap = props.arenaSnapshot
  if (!snap) return ''
  const idx = snap.stageIndex
  const total = snap.totalStages
  const stageText = te('dungeon.arenaStageLabel')
    ? t('dungeon.arenaStageLabel', { current: idx, total })
    : `${idx}/${total}`
  const subKey = `dungeon.stages.${snap.stage}`
  const subText = te(subKey) ? t(subKey) : snap.stage
  return `${stageText} \u00b7 ${subText}`
})

const statusLine = computed(() => {
  const snap = props.arenaSnapshot
  if (!snap) return ''
  if (snap.stage === 'victory') {
    return te('dungeon.status.cleared') ? t('dungeon.status.cleared') : t('dungeon.stages.victory')
  }
  if (snap.stage === 'wave_3_boss') {
    const phaseText = te('dungeon.bossPhaseBadge')
      ? t('dungeon.bossPhaseBadge', { phase: snap.bossPhase ?? 1 })
      : `${snap.bossPhase ?? 1}/2`
    return `${phaseText} \u00b7 ${Math.round(snap.bossHp)}/${Math.round(snap.bossMaxHp)}`
  }
  return te('dungeon.arenaEnemiesRemaining')
    ? t('dungeon.arenaEnemiesRemaining', {
        alive: snap.livingEnemyCount,
        total: snap.totalWaveEnemyCount,
      })
    : `${snap.livingEnemyCount}/${snap.totalWaveEnemyCount}`
})

const bossHpPct = computed(() => {
  const max = Math.max(1, props.arenaSnapshot?.bossMaxHp ?? 1)
  return Math.min(100, Math.max(0, Math.round(((props.arenaSnapshot?.bossHp ?? 0) / max) * 100)))
})

const leaveButtonLabel = computed(() => {
  if (isVictory.value) {
    if (te('dungeon.exitArenaBtn')) return t('dungeon.exitArenaBtn')
    return locale.value === 'en' ? 'Leave Dungeon' : 'R\u1eddi B\u00ed C\u1ea3nh'
  }
  return t('dungeon.leaveRunBtn')
})

const offersButtonLabel = computed(() =>
  te('dungeon.openRewardOffersBtn')
    ? t('dungeon.openRewardOffersBtn', { count: 1 })
    : 'Offers',
)
</script>

<template>
  <aside
    v-if="isVisible && arenaSnapshot"
    class="dungeon-hud-pill"
    :class="{ 'is-victory': isVictory, 'is-boss': isBossStage }"
    data-testid="dungeon-arena-hud-pill"
  >
    <div class="pill-head">
      <strong class="pill-title" data-testid="dungeon-hud-title">{{ dungeonTitle }}</strong>
      <span class="pill-wave" data-testid="dungeon-hud-wave">{{ waveLabel }}</span>
    </div>

    <div class="pill-body">
      <span class="pill-status" data-testid="dungeon-hud-status">{{ statusLine }}</span>
      <div v-if="isBossStage" class="pill-boss-track" aria-hidden="true">
        <span class="pill-boss-fill" :style="{ transform: `scaleX(${bossHpPct / 100})` }" />
      </div>
    </div>

    <div class="pill-actions">
      <WuxiaButton
        v-if="isVictory && arenaSnapshot.chestClaimUnlocked"
        variant="primary"
        size="sm"
        data-testid="btn-dungeon-hud-offers"
        @click="emit('openOffers')"
      >
        {{ offersButtonLabel }}
      </WuxiaButton>
      <WuxiaButton
        variant="secondary"
        size="sm"
        data-testid="btn-dungeon-hud-retreat"
        @click="emit('retreat')"
      >
        {{ leaveButtonLabel }}
      </WuxiaButton>
    </div>
  </aside>
</template>

<style scoped>
.dungeon-hud-pill {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 248px;
  max-width: 312px;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid rgba(212, 168, 86, 0.72);
  background: rgba(16, 22, 18, 0.94);
  color: #f6e7c6;
  pointer-events: auto;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.48);
  font-family: var(--hk-font-ui, serif);
}

.dungeon-hud-pill.is-boss {
  border-color: rgba(217, 100, 79, 0.85);
}

.dungeon-hud-pill.is-victory {
  border-color: #46c79e;
  background: rgba(17, 41, 33, 0.95);
}

.pill-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.pill-title {
  font-family: var(--hk-font-display, var(--hk-font-ui, serif));
  font-size: 13.5px;
  color: #ffe39c;
  letter-spacing: 0.01em;
}

.pill-wave {
  font-size: 11px;
  color: #d6c59e;
  white-space: nowrap;
}

.pill-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.pill-status {
  font-size: 12px;
  font-weight: 600;
  color: #e9f2e6;
}

.pill-boss-track {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  overflow: hidden;
}

.pill-boss-fill {
  display: block;
  width: 100%;
  height: 100%;
  transform-origin: left center;
  background: linear-gradient(90deg, #b53528, #e89643);
}

.pill-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}
</style>
