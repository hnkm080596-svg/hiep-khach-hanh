<script setup lang="ts">
// Top-Left HUD Status Bar (no avatar): Carved W2 bamboo stalks chassis + matte mineral fills + multi-row Buff medallions.
import { computed, getCurrentInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStageDensity } from '@/composables/gameUiFrame'
import type { M4UiSnapshot } from '@/core/orchestration/SessionM4Actions'
import { useWorldHudStore } from '@/stores/worldHudStore'
import { HUD_V3_MANIFEST, wuxiaHudV3Url } from '@/ui/wuxiaChrome'
import { buildCombatHudMedallions, partitionMedallionRows } from './combatHudBuffs'
import { useHpHitGhost } from './useHpHitGhost'

type ActiveConsumableBuffEntry = M4UiSnapshot['professionEconomy']['activeConsumableBuffs'][number]
type BambooBarKey = keyof typeof HUD_V3_MANIFEST.vitalsBamboo.bars

interface Props {
  playerDisplayName: string
  hp: number
  maxHp: number
  mp: number
  maxMp: number
  battleStamina?: number
  maxBattleStamina?: number
  ward: number
  alive: boolean
  isInCombat: boolean
  isResting: boolean
  isCultivatingChuThien?: boolean
  autoCombatEnabled: boolean
  mountTier?: number
  mountRideEnabled?: boolean
  canPulseGuidingWind?: boolean
  combatExp?: number
  insightPool?: number
  chuThienRemainderSeconds: number
  activeConsumableBuffs?: readonly ActiveConsumableBuffEntry[]
  activeXinfaPassiveIds?: readonly string[]
  activeSongBuffId?: string | null
  activeSongExpiresAtMs?: number
  nowMs?: number
  poisonedRemainingSec?: number
  internalInjuryRemainingSec?: number
}

const props = withDefaults(defineProps<Props>(), {
  battleStamina: 80,
  maxBattleStamina: 80,
  isCultivatingChuThien: false,
  mountTier: 0,
  mountRideEnabled: true,
  canPulseGuidingWind: false,
  combatExp: 0,
  insightPool: 0,
  activeConsumableBuffs: undefined,
  activeXinfaPassiveIds: undefined,
  activeSongBuffId: undefined,
  activeSongExpiresAtMs: undefined,
  nowMs: undefined,
  poisonedRemainingSec: undefined,
  internalInjuryRemainingSec: undefined,
})

const { t, te } = useI18n()
const stageDensity = useStageDensity()
const hasPinia = Boolean(getCurrentInstance()?.appContext.config.globalProperties.$pinia)
const hudStore = hasPinia ? useWorldHudStore() : null

function pctNum(value: number, max: number): number {
  if (max <= 0 || !Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, (value / max) * 100))
}

const bambooSpec = HUD_V3_MANIFEST.vitalsBamboo
const bambooChassisUrl = wuxiaHudV3Url('bamboo-vitals-chassis')
const fillUrls: Readonly<Record<BambooBarKey, string>> = {
  hp: wuxiaHudV3Url('fill-bamboo-crimson'),
  mp: wuxiaHudV3Url('fill-bamboo-azure'),
  stamina: wuxiaHudV3Url('fill-bamboo-amber'),
}

const hpPct = computed(() => pctNum(props.hp, props.maxHp))
const wardPct = computed(() => pctNum(props.ward, props.maxHp))
const mpPct = computed(() => pctNum(props.mp, props.maxMp))
const battleStaminaPct = computed(() => pctNum(props.battleStamina, props.maxBattleStamina))
const chuThienScaleX = computed(() => (pctNum(props.chuThienRemainderSeconds, 1440) / 100).toFixed(4))

const hpHit = useHpHitGhost(() => hpPct.value)
const showHpGhost = computed(() => hpHit.ghostPct > hpPct.value + 0.25)

const staminaLabel = computed(() =>
  te('hud.battleStaminaLabel') ? t('hud.battleStaminaLabel') : t('hud.staminaLabel'),
)

const hpBaseReadout = computed(() => `${Math.ceil(props.hp)}/${Math.ceil(props.maxHp)}`)
const hpWardSuffix = computed(() => (props.ward > 0 ? ` (+${Math.ceil(props.ward)})` : ''))
const mpReadout = computed(() => `${Math.floor(props.mp)}/${Math.floor(props.maxMp)}`)
const staminaReadout = computed(() => `${Math.floor(props.battleStamina)}/${Math.floor(props.maxBattleStamina)}`)

const hpTooltip = computed(() => {
  const line = `${t('hud.hpLabel')}: ${Math.ceil(props.hp)} / ${Math.ceil(props.maxHp)}`
  return props.ward > 0 ? `${line} (${t('hud.wardLabel')}: ${Math.ceil(props.ward)})` : line
})
const mpTooltip = computed(() => `${t('hud.mpLabel')}: ${Math.floor(props.mp)} / ${Math.floor(props.maxMp)}`)
const staminaTooltip = computed(() => `${staminaLabel.value}: ${Math.floor(props.battleStamina)} / ${Math.floor(props.maxBattleStamina)}`)

function apertureStyle(key: BambooBarKey): Record<string, string> {
  const b = bambooSpec.bars[key]
  return {
    left: `${b.leftPct}%`,
    top: `${b.topPct}%`,
    width: `${b.widthPct}%`,
    height: `${b.heightPct}%`,
    clipPath: `polygon(0 0, ${100 - b.tipBevelPct}% 0, 100% 100%, 0 100%)`,
  }
}

function readoutStyle(key: BambooBarKey): Record<string, string> {
  const b = bambooSpec.bars[key]
  return {
    left: `${b.readoutLeftPct}%`,
    top: `${b.readoutCyPct}%`,
  }
}

const chassisAspectStyle = computed(() => ({
  '--bv-aspect': `${bambooSpec.w} / ${bambooSpec.h}`,
  '--bv-aspect-num': String(bambooSpec.w / bambooSpec.h),
  '--bv-buff-indent': `${bambooSpec.buffIndentPct}%`,
}))

const medallions = computed(() => {
  const pavilion = hudStore?.v3Contracts?.sixArtsHomestead?.musicChessPavilion as
    | { readonly activeSongBuffId?: string | null; readonly activeSongExpiresAtMs?: number; readonly selectedBgmTrackId?: string | null }
    | undefined
  const xinfaRaw = hudStore?.v3Contracts?.xinfaAndSkillBar as { readonly autoActivePassiveIds?: readonly string[] } | null | undefined
  return buildCombatHudMedallions({
    alive: props.alive,
    nowMs: props.nowMs ?? hudStore?.m4NowMs ?? 0,
    poisonedRemainingSec: props.alive ? (props.poisonedRemainingSec ?? hudStore?.playerPoisonedRemainingSec ?? 0) : 0,
    internalInjuryRemainingSec: props.alive ? (props.internalInjuryRemainingSec ?? hudStore?.playerInternalInjuryRemainingSec ?? 0) : 0,
    activeConsumableBuffs: props.activeConsumableBuffs ?? hudStore?.m4Snapshot?.professionEconomy?.activeConsumableBuffs ?? [],
    activeSongBuffId: props.activeSongBuffId !== undefined ? props.activeSongBuffId : (pavilion?.activeSongBuffId ?? null),
    activeSongExpiresAtMs: props.activeSongExpiresAtMs !== undefined ? props.activeSongExpiresAtMs : (pavilion?.activeSongExpiresAtMs ?? 0),
    selectedBgmTrackId: pavilion?.selectedBgmTrackId ?? null,
    activeXinfaPassiveIds: props.activeXinfaPassiveIds ?? xinfaRaw?.autoActivePassiveIds ?? [],
    translate: (key) => t(key),
    hasKey: (key) => te(key),
  })
})

const medallionRows = computed(() => partitionMedallionRows(medallions.value))
const showStatusStrip = computed(() => !props.alive || props.isResting || props.isInCombat || medallions.value.length > 0)
</script>

<template>
  <aside
    class="vitals-v3"
    :class="{ 'is-in-combat': isInCombat, 'is-dead': !alive, 'is-resting': isResting }"
    :data-stage-density="stageDensity"
    :style="chassisAspectStyle"
    data-testid="hud-combat-vitals"
  >
    <span class="sr-only">{{ playerDisplayName }}</span>

    <div
      class="bamboo-vitals"
      :class="{
        'is-heavy-shake': hpHit.isHeavyShake,
        'is-hit-flash': hpHit.isFlash,
        'is-low-pulse': alive && hpPct > 0 && hpPct < 30,
      }"
    >
      <img class="bamboo-vitals__chassis" :src="bambooChassisUrl" alt="" />

      <!-- Top Stalk: Health (Chu Sa Cinnabar) -->
      <div class="bamboo-trough bamboo-trough--hp" :style="apertureStyle('hp')" :title="hpTooltip">
        <div
          v-if="showHpGhost"
          class="bamboo-trough__ghost"
          data-testid="player-hp-ghost"
          :style="{ width: `${hpHit.ghostPct.toFixed(2)}%` }"
        />
        <div
          class="bamboo-trough__fill bamboo-trough__fill--hp"
          :style="{ transform: `scaleX(${(hpPct / 100).toFixed(4)})`, backgroundImage: `url('${fillUrls.hp}')` }"
        >
          <span v-if="hpPct > 4" class="bamboo-trough__qi-sheen bamboo-trough__qi-sheen--hp" aria-hidden="true" />
        </div>
        <div
          v-if="wardPct > 0"
          class="bamboo-trough__ward"
          data-testid="player-ward-pill"
          :style="{ width: `${wardPct.toFixed(2)}%` }"
        />
        <span
          v-for="npct in bambooSpec.bars.hp.nodePcts"
          :key="`hp-n-${npct}`"
          class="bamboo-trough__node"
          :style="{ left: `${npct}%` }"
          aria-hidden="true"
        />
      </div>
      <span class="bamboo-readout bamboo-readout--hp" :style="readoutStyle('hp')" :title="hpTooltip">
        <span>{{ hpBaseReadout }}</span><span v-if="hpWardSuffix" class="bamboo-readout__ward">{{ hpWardSuffix }}</span>
      </span>

      <!-- Middle Stalk: Inner Qi / MP (Vien Son Thanh Indigo) -->
      <div class="bamboo-trough bamboo-trough--mp" :style="apertureStyle('mp')" :title="mpTooltip">
        <div
          class="bamboo-trough__fill bamboo-trough__fill--mp"
          :style="{ transform: `scaleX(${(mpPct / 100).toFixed(4)})`, backgroundImage: `url('${fillUrls.mp}')` }"
        >
          <span v-if="mpPct > 4" class="bamboo-trough__qi-sheen bamboo-trough__qi-sheen--mp" aria-hidden="true" />
        </div>
        <span
          v-for="npct in bambooSpec.bars.mp.nodePcts"
          :key="`mp-n-${npct}`"
          class="bamboo-trough__node"
          :style="{ left: `${npct}%` }"
          aria-hidden="true"
        />
      </div>
      <span class="bamboo-readout bamboo-readout--mp" :style="readoutStyle('mp')" :title="mpTooltip">
        {{ mpReadout }}
      </span>

      <!-- Bottom Stalk: Battle Stamina (Dang Hoang Ochre) -->
      <div
        class="bamboo-trough bamboo-trough--stamina"
        :style="apertureStyle('stamina')"
        :title="staminaTooltip"
        data-testid="player-battle-stamina-bar"
      >
        <div
          class="bamboo-trough__fill bamboo-trough__fill--stamina"
          :style="{ transform: `scaleX(${(battleStaminaPct / 100).toFixed(4)})`, backgroundImage: `url('${fillUrls.stamina}')` }"
        >
          <span v-if="battleStaminaPct > 4" class="bamboo-trough__qi-sheen bamboo-trough__qi-sheen--stamina" aria-hidden="true" />
        </div>
        <span
          v-for="npct in bambooSpec.bars.stamina.nodePcts"
          :key="`st-n-${npct}`"
          class="bamboo-trough__node"
          :style="{ left: `${npct}%` }"
          aria-hidden="true"
        />
      </div>
      <span class="bamboo-readout bamboo-readout--stamina" :style="readoutStyle('stamina')" :title="staminaTooltip">
        {{ staminaReadout }}
      </span>
    </div>

    <div class="vitals-v3__below">
      <div
        class="chuthien-filament"
        :class="{ 'is-cultivating': isCultivatingChuThien }"
        data-testid="vitals-chuthien-filament"
        :title="`${t('hud.chuThienLabel')}: ${Math.floor(chuThienRemainderSeconds)} / 1440`"
      >
        <div class="chuthien-filament__fill" :style="{ transform: `scaleX(${chuThienScaleX})` }" />
      </div>

      <!-- Borderless Buff/Debuff Rows below 3rd bamboo stalk, clear of left silk tassels -->
      <div v-if="showStatusStrip" class="vitals-v3__buff-area" data-testid="vitals-status-strip">
        <div v-if="!alive || isResting" class="state-badges">
          <span v-if="!alive" class="state-pill state-pill--danger">{{ t('hud.fallen') }}</span>
          <span v-else-if="isResting" class="state-pill state-pill--rest">{{ t('hud.resting') }}</span>
        </div>
        <span v-else-if="isInCombat" class="sr-only">{{ t('hud.inCombat') }}</span>

        <div v-if="medallionRows.length > 0" class="medallion-rows" data-testid="vitals-buff-strip">
          <div v-for="(row, rIdx) in medallionRows" :key="rIdx" class="medallion-row">
            <div
              v-for="item in row"
              :key="item.id"
              class="hud-medallion"
              :class="`is-${item.kind}`"
              :title="item.tooltip"
              :data-testid="item.testId"
            >
              <img class="hud-medallion__img" :src="item.iconUrl" alt="" />
              <span class="sr-only">{{ item.label }} {{ item.remainingText ?? '' }}</span>
              <span v-if="item.remainingText" class="hud-medallion__rem">{{ item.remainingText }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.vitals-v3 {
  --bv-w: 236px;
  --bv-h: calc(var(--bv-w) / var(--bv-aspect-num));
  position: absolute;
  top: 10px;
  left: 12px;
  z-index: 16;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  pointer-events: none;
}

.vitals-v3[data-stage-density='compact'] {
  --bv-w: 214px;
}

.vitals-v3[data-stage-density='tight'] {
  --bv-w: 192px;
  top: 8px;
  left: 10px;
}

.bamboo-vitals {
  position: relative;
  width: var(--bv-w);
  aspect-ratio: var(--bv-aspect);
  pointer-events: auto;
  overflow: visible;
}

.bamboo-vitals.is-heavy-shake {
  animation: bv-shake 0.16s ease-out;
}

.bamboo-vitals__chassis {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
  pointer-events: none;
}

.bamboo-trough {
  position: absolute;
  z-index: 2;
  overflow: hidden;
  border-radius: 1px;
  pointer-events: auto;
}

.bamboo-trough__ghost {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  z-index: 1;
  background: linear-gradient(180deg, rgba(240, 200, 118, 0.92), rgba(208, 122, 42, 0.92) 55%, rgba(132, 58, 18, 0.9));
  border-right: 1px solid rgba(250, 226, 168, 0.85);
}

.bamboo-trough__fill {
  position: relative;
  z-index: 2;
  width: 100%;
  height: 100%;
  transform-origin: left center;
  background-repeat: repeat-x;
  background-size: auto 100%;
  background-position: left center;
  box-shadow: inset 0 1px 1px rgba(255, 240, 200, 0.14), inset 0 -1px 2px rgba(0, 0, 0, 0.35);
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), filter 0.14s ease;
  overflow: hidden;
}

.bamboo-vitals.is-hit-flash .bamboo-trough__fill--hp {
  filter: brightness(1.3) saturate(1.1);
}

.bamboo-vitals.is-low-pulse .bamboo-trough__fill--hp {
  animation: bv-low-pulse 1.15s ease-in-out infinite;
}

.bamboo-trough__qi-sheen {
  position: absolute;
  inset: 0;
  width: 42%;
  background: linear-gradient(105deg, transparent 10%, rgba(255, 245, 210, 0.34) 50%, transparent 90%);
  animation: bv-qi-flow 3.2s linear infinite;
}
.bamboo-trough__qi-sheen--hp {
  background: linear-gradient(105deg, transparent 10%, rgba(255, 236, 205, 0.36) 50%, transparent 90%);
  animation-delay: 0s;
}
.bamboo-trough__qi-sheen--mp {
  background: linear-gradient(105deg, transparent 10%, rgba(235, 248, 255, 0.36) 50%, transparent 90%);
  animation-delay: -1.1s;
}
.bamboo-trough__qi-sheen--stamina {
  background: linear-gradient(105deg, transparent 10%, rgba(255, 252, 224, 0.44) 50%, transparent 90%);
  animation-delay: -2.2s;
}

.bamboo-trough__ward {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  z-index: 3;
  background: linear-gradient(180deg, rgba(226, 242, 255, 0.44), rgba(244, 217, 139, 0.24));
  border-top: 1px solid rgba(255, 252, 232, 0.72);
  box-shadow: inset 0 -1px 0 rgba(164, 216, 255, 0.38);
}

.bamboo-trough__node {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  transform: translateX(-50%);
  z-index: 4;
  background: linear-gradient(180deg, rgba(224, 186, 112, 0.45), rgba(32, 22, 14, 0.68) 45%, rgba(224, 186, 112, 0.38));
  pointer-events: none;
}

.bamboo-readout {
  position: absolute;
  z-index: 5;
  transform: translateY(-50%);
  font-family: var(--hk-font-display);
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.01em;
  color: #f6edd6;
  text-shadow: 0 1px 2px #000, 0 0 4px #000, 0 0 8px rgba(0, 0, 0, 0.96);
  white-space: nowrap;
  pointer-events: none;
}

.bamboo-readout--hp { font-size: 10.5px; }
.bamboo-readout--mp { font-size: 9.5px; }
.bamboo-readout--stamina { font-size: 9px; }

.bamboo-readout__ward {
  color: #f4d98b;
  font-size: 0.9em;
}

.vitals-v3[data-stage-density='compact'] .bamboo-readout--hp { font-size: 9.5px; }
.vitals-v3[data-stage-density='compact'] .bamboo-readout--mp { font-size: 8.8px; }
.vitals-v3[data-stage-density='compact'] .bamboo-readout--stamina { font-size: 8.2px; }

.vitals-v3[data-stage-density='tight'] .bamboo-readout--hp { font-size: 9px; }
.vitals-v3[data-stage-density='tight'] .bamboo-readout--mp { font-size: 8.2px; }
.vitals-v3[data-stage-density='tight'] .bamboo-readout--stamina { font-size: 7.8px; }

/* Tuck Chu Thien line + Buff medallion rows neatly under the 3rd bamboo stalk, clear of the left tassels */
.vitals-v3__below {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  margin-top: calc(var(--bv-h) * -0.18);
  margin-left: calc(var(--bv-w) * 0.165);
  pointer-events: auto;
}

.chuthien-filament {
  width: 132px;
  height: 2px;
  border-radius: 2px;
  background: rgba(15, 16, 15, 0.72);
  overflow: hidden;
  opacity: 0.74;
  transition: opacity 0.2s ease;
}

.chuthien-filament.is-cultivating {
  opacity: 1;
  box-shadow: 0 0 6px rgba(244, 217, 139, 0.65);
}

.chuthien-filament__fill {
  width: 100%;
  height: 100%;
  transform-origin: left center;
  background: linear-gradient(90deg, #c99a4a, #f4d98b);
  transition: transform 0.35s ease;
}

.vitals-v3__buff-area {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  margin-top: 5px;
}

.state-badges {
  display: flex;
  gap: 4px;
}

.state-pill {
  padding: 1px 6px;
  border-radius: 3px;
  font-size: 9.5px;
  font-weight: 700;
  border: 1px solid rgba(232, 195, 90, 0.65);
  background: rgba(19, 21, 18, 0.92);
  color: #f4d98b;
}

.state-pill--danger {
  border-color: rgba(230, 82, 75, 0.85);
  color: #ffd3d0;
  background: rgba(88, 22, 22, 0.94);
}

.medallion-rows {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.medallion-row {
  display: flex;
  align-items: flex-start;
  gap: 5px;
}

.hud-medallion {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  cursor: default;
}

.hud-medallion.is-debuff .hud-medallion__img {
  border-radius: 50%;
  box-shadow: 0 0 6px rgba(210, 62, 62, 0.82);
}

.hud-medallion__img {
  width: 26px;
  height: 26px;
  object-fit: contain;
  display: block;
}

.vitals-v3[data-stage-density='compact'] .hud-medallion__img {
  width: 24px;
  height: 24px;
}

.vitals-v3[data-stage-density='tight'] .hud-medallion__img {
  width: 22px;
  height: 22px;
}

.hud-medallion__rem {
  font-family: var(--hk-font-mono);
  font-size: 8px;
  font-weight: 700;
  line-height: 1;
  color: #efe2be;
  text-shadow: 0 1px 2px #000, 0 0 4px rgba(0, 0, 0, 0.98);
}

@keyframes bv-shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-2px); }
  55% { transform: translateX(2px); }
  80% { transform: translateX(-1px); }
}

@keyframes bv-low-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.65; }
}

@keyframes bv-qi-flow {
  from { transform: translateX(-120%); }
  to { transform: translateX(300%); }
}

@media (prefers-reduced-motion: reduce) {
  .bamboo-vitals.is-heavy-shake,
  .bamboo-vitals.is-low-pulse .bamboo-trough__fill--hp,
  .bamboo-trough__qi-sheen {
    animation: none;
  }
  .bamboo-trough__fill {
    transition: none;
  }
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
