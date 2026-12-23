<script setup lang="ts">
// Simple unified Top-Center Boss Bar matching Huyen Kim Concept V3:
// Name centered above -> Diamond Nature Seal at left of HP bar -> 1 single thin Qi/Break sub-bar (no MP) -> circular Aura medallions below.
import { computed, watch } from 'vue'
import { getActivePinia } from 'pinia'
import { useI18n } from 'vue-i18n'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import { wuxiaHudV3Url, type HudV3AssetId } from '@/ui/wuxiaChrome'
import HudHorizontalBar3Slice from './HudHorizontalBar3Slice.vue'
import { useHpHitGhost } from './useHpHitGhost'

const props = withDefaults(
  defineProps<{
    boss: WorldActorVisualState
    isSelectedTarget?: boolean
    topOffsetPx?: number
    targetWindupPct?: number
    targetCastingLabel?: string | null
  }>(),
  {
    isSelectedTarget: false,
    topOffsetPx: 54,
    targetWindupPct: 0,
    targetCastingLabel: null,
  },
)

const emit = defineEmits<{
  (e: 'cycleTarget'): void
  (e: 'clearTarget'): void
}>()

const { t, te } = useI18n()

function pctNum(value: number, max: number): number {
  if (max <= 0 || !Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, (value / max) * 100))
}

const bossSealUrl = wuxiaHudV3Url('boss-nature-seal')

const AURA_ICON_BY_ID: Readonly<Record<string, HudV3AssetId>> = {
  doc_vu: 'boss-aura-1',
  tat_phong: 'boss-aura-1',
  ban_tu: 'boss-aura-1',
  phan_chan: 'boss-aura-2',
  thiet_huyet: 'boss-aura-2',
  lu_nhuoc: 'boss-aura-2',
  cuong_bao: 'boss-aura-3',
  ho_khang: 'boss-aura-3',
  tuyet_kich: 'boss-aura-3',
}
const FALLBACK_AURA_ICONS: readonly HudV3AssetId[] = ['boss-aura-1', 'boss-aura-2', 'boss-aura-3']

const PIANXIANG_BY_ELEMENT: Readonly<Record<string, 'gang' | 'rou' | 'yang' | 'yin' | 'du'>> = {
  metal: 'gang',
  earth: 'rou',
  fire: 'yang',
  water: 'yin',
  wood: 'du',
  physical: 'gang',
}

const bossPianxiangKey = computed(() => {
  const el = props.boss.element ?? 'physical'
  return PIANXIANG_BY_ELEMENT[el] ?? 'gang'
})

const bossPianxiangLabel = computed(() => {
  const key = `v3.pianxiang.${bossPianxiangKey.value}`
  return te(key) ? t(key) : bossPianxiangKey.value
})

const bossDisplayName = computed(() => {
  const b = props.boss
  if (b.displayName && te(b.displayName)) return t(b.displayName)
  if (b.nameKey && te(b.nameKey)) return t(b.nameKey)
  return b.displayName
})

const hpPct = computed(() => pctNum(props.boss.hp, props.boss.maxHp))
const wardPct = computed(() => pctNum(props.boss.ward, props.boss.maxHp))
const hasBreakGauge = computed(() => Boolean(props.boss.maxBreakGauge && props.boss.maxBreakGauge > 0))
const breakPct = computed(() =>
  hasBreakGauge.value ? pctNum(props.boss.breakGauge ?? props.boss.maxBreakGauge!, props.boss.maxBreakGauge!) : 0,
)

const isPhase2 = computed(() => (props.boss.bossPhase ?? 1) >= 2 || Boolean(props.boss.enragedActive))

const hpReadout = computed(() => {
  const base = `${Math.round(props.boss.hp)} / ${Math.round(props.boss.maxHp)}`
  return props.boss.ward > 0 ? `${base} + ${t('hud.combatV3.bossBar.shieldLabel')} ${Math.round(props.boss.ward)}` : base
})

const breakTooltip = computed(() =>
  props.boss.isBroken
    ? t('hud.combatV3.bossBar.staggered')
    : `${t('hud.combatV3.bossBar.breakGauge')}: ${Math.round(props.boss.breakGauge ?? 0)} / ${props.boss.maxBreakGauge ?? 0}`,
)

const effectiveWindupPct = computed(() => {
  const raw = Math.max(props.targetWindupPct ?? 0, props.boss.windupProgressPct ?? 0)
  if (raw > 0) return Math.min(100, Math.max(4, raw))
  if (props.boss.bossPhase === undefined && props.boss.windupProgressPct === undefined && props.boss.pose === 'attack' && props.boss.alive) {
    return 75
  }
  return 0
})

const isCasting = computed(() => {
  if (!props.boss.alive || props.boss.isBroken) return false
  return (
    effectiveWindupPct.value > 0
    || Boolean(props.boss.activeTelegraphKind)
    || Boolean(props.boss.activeSkillNameKey)
    || Boolean(props.targetCastingLabel)
  )
})

const castTier = computed<'amber' | 'crimson'>(() =>
  props.boss.activeTelegraphKind === 'crimson_heavy' || props.boss.activeSkillId === 'boss_phase2_shockwave'
    ? 'crimson'
    : 'amber',
)

const castSkillLabel = computed(() => {
  if (props.targetCastingLabel) {
    return te(props.targetCastingLabel) ? t(props.targetCastingLabel) : props.targetCastingLabel
  }
  const key = props.boss.activeSkillNameKey
  if (key && te(key)) return t(key)
  return t('hud.combatV3.bossBar.castingFallback')
})

const auraBadges = computed(() =>
  (props.boss.jx1Auras ?? []).map((id, idx) => {
    const nameKey = `auras.${id}.name`
    const descKey = `auras.${id}.desc`
    const name = te(nameKey) ? t(nameKey) : id
    const desc = te(descKey) ? t(descKey) : ''
    const iconId = AURA_ICON_BY_ID[id] ?? FALLBACK_AURA_ICONS[idx % FALLBACK_AURA_ICONS.length]!
    return {
      id,
      name,
      tooltip: desc ? `${name}\n${desc}` : name,
      iconUrl: wuxiaHudV3Url(iconId),
    }
  }),
)

const hitState = useHpHitGhost(() => hpPct.value, () => props.boss.id)

let prevObservedBossId = props.boss.id
let prevObservedPhase = props.boss.bossPhase ?? 1
let loggedPhase2BossId: string | null = null

function announcePhase2ToJournal(): void {
  if (loggedPhase2BossId === props.boss.id || !getActivePinia()) return
  loggedPhase2BossId = props.boss.id
  useUiNotificationStore().pushSystemNotice(
    `${t('hud.combatV3.bossBar.phase2BannerTitle')} — ${t('hud.combatV3.bossBar.phase2BannerSubtitle', { name: bossDisplayName.value })}`,
    'warning',
  )
}

if ((props.boss.bossPhase ?? 1) >= 2 && props.boss.activeSkillId === 'boss_phase2_shockwave') {
  announcePhase2ToJournal()
}

watch(
  () => [props.boss.id, props.boss.bossPhase ?? 1, props.boss.activeSkillId ?? ''] as const,
  ([nextId, nextPhase, nextSkill]) => {
    const sameBoss = nextId === prevObservedBossId
    if (!sameBoss) loggedPhase2BossId = null
    const transitionedToPhase2 = sameBoss && prevObservedPhase < 2 && nextPhase >= 2
    const previewShockwave = nextPhase >= 2 && nextSkill === 'boss_phase2_shockwave' && loggedPhase2BossId !== nextId
    prevObservedBossId = nextId
    prevObservedPhase = nextPhase
    if (transitionedToPhase2 || previewShockwave) announcePhase2ToJournal()
  },
)
</script>

<template>
  <section
    class="boss-hud-root"
    :class="{ 'is-phase2': isPhase2, 'is-broken': boss.isBroken }"
    :style="{ top: `${topOffsetPx}px` }"
    :data-testid="isSelectedTarget ? 'hud-target-frame' : 'hud-boss-pin-frame'"
  >
    <div class="boss-v3" data-testid="hud-boss-bar">
      <!-- Boss Title Centered Above Bar -->
      <header class="boss-v3__head">
        <span class="sr-only" data-testid="target-tier-badge">{{ t('hud.combatV3.bossBar.seal') }}</span>
        <span class="sr-only" data-testid="boss-phase-badge">
          {{ isPhase2 ? t('hud.combatV3.bossBar.phase2') : t('hud.combatV3.bossBar.phase1') }}
        </span>
        <span v-if="boss.enragedActive" class="sr-only" data-testid="boss-enrage-badge">
          {{ t('hud.combatV3.bossBar.enraged') }}
        </span>

        <strong class="boss-v3__name" :class="{ 'is-phase2': isPhase2 }" data-testid="boss-bar-name">
          {{ bossDisplayName }}
        </strong>
        <span v-if="!boss.alive" class="boss-v3__dead">{{ t('hud.targetFallen') }}</span>

        <div v-if="isSelectedTarget" class="boss-v3__actions">
          <button type="button" class="boss-mini-btn" data-testid="btn-cycle-target" @click="emit('cycleTarget')">
            {{ te('hud.combatV3.cycleTargetBtn') ? t('hud.combatV3.cycleTargetBtn') : t('hud.targetTitle') }}
          </button>
          <button type="button" class="boss-mini-btn" data-testid="btn-clear-target" @click="emit('clearTarget')">
            X
          </button>
        </div>
      </header>

      <!-- Nature Diamond Seal + Straight HP Bar + Single Thin Qi Sub-Bar -->
      <div class="boss-v3__row">
        <div
          class="boss-v3__seal"
          :class="`is-${bossPianxiangKey}`"
          data-testid="boss-pianxiang-seal"
          :title="`${t('hud.combatV3.bossBar.seal')} - ${bossPianxiangLabel}`"
        >
          <img :src="bossSealUrl" alt="" class="boss-v3__seal-art" aria-hidden="true" />
          <span class="boss-v3__seal-text">{{ bossPianxiangLabel }}</span>
        </div>

        <div class="boss-v3__bars">
          <div class="boss-v3__hp">
            <HudHorizontalBar3Slice
              variant="std"
              :tone="isPhase2 ? 'phase2' : 'hp'"
              :pct="hpPct"
              :ghost-pct="hitState.ghostPct"
              :ward-pct="wardPct"
              :hit-flash="hitState.isFlash"
              :heavy-hit-shake="hitState.isHeavyShake"
              :readout="hpReadout"
              readout-test-id="boss-hp-text"
              ghost-test-id="target-hp-ghost"
              ward-test-id="boss-ward-bar"
            />
          </div>

          <div v-if="hasBreakGauge" class="boss-v3__qi" data-testid="target-break-gauge" :title="breakTooltip">
            <HudHorizontalBar3Slice
              variant="thin"
              :tone="boss.isBroken ? 'broken' : 'qi'"
              :pct="boss.isBroken ? 100 : breakPct"
              :qi-shimmer="!boss.isBroken"
            />
            <span class="sr-only">
              {{ boss.isBroken ? t('hud.combatV3.bossBar.staggered') : t('hud.combatV3.bossBar.breakGauge') }}
            </span>
          </div>

          <div v-if="isCasting" class="boss-v3__cast" :class="`is-${castTier}`" data-testid="target-windup-bar">
            <div class="boss-v3__cast-track">
              <span
                class="boss-v3__cast-fill"
                :class="`is-${castTier}`"
                data-testid="boss-cast-bar-fill"
                :style="{ transform: `scaleX(${effectiveWindupPct / 100})` }"
              />
            </div>
            <span class="boss-v3__cast-label" data-testid="boss-cast-skill-name">{{ castSkillLabel }}</span>
          </div>
        </div>
      </div>

      <!-- Centered Circular Boss Aura Medallions Directly Underneath -->
      <div v-if="auraBadges.length > 0" class="boss-v3__auras" data-testid="boss-jx1-auras">
        <span
          v-for="aura in auraBadges"
          :key="aura.id"
          class="boss-aura-medallion"
          :class="`is-${aura.id}`"
          :title="aura.tooltip"
          :data-testid="`boss-aura-${aura.id}`"
        >
          <img :src="aura.iconUrl" alt="" class="boss-aura-medallion__art" />
          <span class="sr-only">{{ aura.name }}</span>
        </span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.boss-hud-root {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  z-index: 16;
  width: min(410px, calc(100% - 460px));
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  pointer-events: none;
}

.boss-v3 {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  pointer-events: auto;
}

.boss-v3__head {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 0 46px 3px 38px;
  min-height: 18px;
}

.boss-v3__name {
  font-family: var(--hk-font-display);
  font-size: 14px;
  font-weight: 800;
  color: #f4e6c4;
  text-shadow: 0 1px 4px #000, 0 0 10px rgba(0, 0, 0, 0.96);
  white-space: nowrap;
}

.boss-v3__name.is-phase2 {
  color: #ffd7c4;
  text-shadow: 0 0 10px rgba(220, 48, 86, 0.72), 0 1px 4px #000;
}

.boss-v3__dead {
  margin-left: 6px;
  font-size: 10px;
  font-weight: 700;
  color: #fca5a5;
  text-shadow: 0 1px 3px #000;
}

.boss-v3__actions {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-55%);
  display: flex;
  gap: 3px;
}

.boss-mini-btn {
  padding: 1px 5px;
  border-radius: 3px;
  border: 1px solid rgba(232, 195, 90, 0.55);
  background: rgba(16, 18, 15, 0.88);
  color: #f4d98b;
  font-size: 9px;
  font-weight: 700;
  cursor: pointer;
}

.boss-v3__row {
  position: relative;
  display: flex;
  align-items: flex-start;
  width: 100%;
}

.boss-v3__seal {
  position: relative;
  width: 44px;
  height: 44px;
  margin-top: -10px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 4;
}

.boss-v3__seal-art {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
  pointer-events: none;
}

.boss-v3__seal-text {
  position: absolute;
  font-family: var(--hk-font-display);
  font-size: 9.5px;
  font-weight: 800;
  line-height: 1;
  color: #fff2cf;
  text-shadow: 0 1px 3px #000, 0 0 4px #000;
}

.boss-v3__seal.is-gang .boss-v3__seal-text { color: #ffe7a6; }
.boss-v3__seal.is-rou .boss-v3__seal-text { color: #e9d9b4; }
.boss-v3__seal.is-yang .boss-v3__seal-text { color: #ffb996; }
.boss-v3__seal.is-yin .boss-v3__seal-text { color: #a8e4ff; }
.boss-v3__seal.is-du .boss-v3__seal-text { color: #9bf2b8; }

.boss-v3__bars {
  flex: 1 1 auto;
  min-width: 0;
  margin-left: -14px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.boss-v3__hp {
  width: 100%;
}
.boss-v3__hp :deep(.hx-bar) {
  --hx-bar-h: 24px;
}
.boss-v3__hp :deep(.hx-bar__readout) {
  font-size: 10.5px;
}

.boss-hud-root.is-phase2 .boss-v3__hp :deep(.hx-bar__mid) {
  box-shadow: 0 0 10px rgba(235, 58, 92, 0.72);
}
.boss-hud-root.is-phase2 .boss-v3__hp :deep(.hx-bar__aperture) {
  box-shadow: inset 0 0 8px rgba(255, 68, 102, 0.78);
}

.boss-v3__qi {
  width: calc(100% - 14px);
  margin-left: 8px;
}

.boss-v3__cast {
  display: flex;
  align-items: center;
  gap: 6px;
  width: calc(100% - 22px);
  margin: 1px 0 0 10px;
}

.boss-v3__cast-track {
  flex: 1;
  height: 4px;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(12, 10, 9, 0.9);
  border: 1px solid rgba(232, 195, 90, 0.55);
}

.boss-v3__cast.is-crimson .boss-v3__cast-track {
  border-color: rgba(255, 86, 132, 0.85);
}

.boss-v3__cast-fill {
  display: block;
  width: 100%;
  height: 100%;
  transform-origin: left center;
  transition: transform 0.05s linear;
}
.boss-v3__cast-fill.is-amber {
  background: linear-gradient(90deg, #d97a16, #ffae2b, #ffe58a);
}
.boss-v3__cast-fill.is-crimson {
  background: linear-gradient(90deg, #98143e, #d82658, #ff6b9d);
}

.boss-v3__cast-label {
  font-size: 9.5px;
  font-weight: 700;
  color: #ffe29a;
  text-shadow: 0 1px 2px #000;
  white-space: nowrap;
}
.boss-v3__cast.is-crimson .boss-v3__cast-label {
  color: #ff9bc0;
}

.boss-v3__auras {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 4px;
}

.boss-aura-medallion {
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: default;
}

.boss-aura-medallion__art {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}
</style>
