<script setup lang="ts">
// Integrated Huyen Kim V3 HUD overlay:
// Top-Left 3-line Player Status + Buffs, Top-Center Boss/Target frame, Bottom-Center symmetrical dock ([Utility] [Diamonds] [QuickRack]).
import { computed, ref } from 'vue'
import { getActivePinia } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useStageDensity } from '@/composables/gameUiFrame'
import { useWorldHudStore } from '@/stores/worldHudStore'
import type { SkillSlotHudContract } from '@/core/combat/WeaponCastValidator'
import type { ControlSchemeId, SkillSlotId } from '@/core/contracts/combat'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import type { WorldActorVisualState, WorldSkillSlotHudState } from '@/core/contracts/worldRuntime'
import CombatConsumableQuickbar from './CombatConsumableQuickbar.vue'
import CombatVitalsHud from './CombatVitalsHud.vue'
import DungeonArenaHudPill from './DungeonArenaHudPill.vue'
import HudHorizontalBar3Slice from './HudHorizontalBar3Slice.vue'
import HudUtilityTray from './HudUtilityTray.vue'
import SkillBarHud from './SkillBarHud.vue'
import { useHpHitGhost } from './useHpHitGhost'
import WorldBossBarHud from './WorldBossBarHud.vue'

interface InteractPromptInfo {
  readonly kind: 'npc' | 'relay' | 'portal' | 'boat' | 'islandSpot' | 'resourceNode' | 'encounterSpot' | 'incenseShrine' | 'fishingDock'
  readonly id: string
  readonly label?: string
}

const props = withDefaults(
  defineProps<{
    playerDisplayName: string
    hp: number
    maxHp: number
    mp: number
    maxMp: number
    battleStamina?: number
    maxBattleStamina?: number
    autoStaminaCost?: number
    attackSpeed?: number
    controlScheme?: ControlSchemeId
    ward: number
    alive: boolean
    isInCombat: boolean
    isResting: boolean
    isCultivatingChuThien?: boolean
    combatExp: number
    insightPool: number
    chuThienRemainderSeconds: number
    selectedTarget: WorldActorVisualState | null
    enemies?: readonly WorldActorVisualState[]
    playerPos?: { readonly x: number; readonly y: number } | null
    skillSlots: readonly WorldSkillSlotHudState[]
    skillBarContracts?: readonly SkillSlotHudContract[]
    autoCombatEnabled: boolean
    autoAttackEnabled?: boolean
    mountRideEnabled?: boolean
    nearestInteractable?: InteractPromptInfo | null
    canPulseGuidingWind?: boolean
    targetWindupPct?: number
    targetCastingLabel?: string | null
    dockOpen?: boolean
    topTargetOffsetPx?: number
    equipment?: EquipmentSlice | null
  }>(),
  {
    battleStamina: 80,
    maxBattleStamina: 80,
    autoStaminaCost: 6,
    attackSpeed: 1,
    controlScheme: 'mouse_keyboard',
    isCultivatingChuThien: false,
    enemies: () => [],
    playerPos: null,
    skillBarContracts: () => [],
    autoAttackEnabled: true,
    mountRideEnabled: true,
    nearestInteractable: null,
    canPulseGuidingWind: false,
    targetWindupPct: 0,
    targetCastingLabel: null,
    dockOpen: false,
    topTargetOffsetPx: 54,
    equipment: null,
  },
)

const emit = defineEmits<{
  (e: 'respawn'): void
  (e: 'castSkill', slotId: SkillSlotId): void
  (e: 'toggleRest'): void
  (e: 'toggleAutoCombat'): void
  (e: 'toggleAutoAttack'): void
  (e: 'toggleMount'): void
  (e: 'interact'): void
  (e: 'pulseWind'): void
  (e: 'cycleTarget'): void
  (e: 'clearTarget'): void
  (e: 'useConsumable', itemId: string): void
  (e: 'assignQuickbarSlot', slotIndex: number, itemId: string | null): void
  (e: 'retreatDungeonArena'): void
  (e: 'openDungeonOffers'): void
}>()

const { t, te } = useI18n()
const hudStore = getActivePinia() ? useWorldHudStore() : null
const kyNgoChallengeActive = computed(() => Boolean(hudStore?.isKyNgoChallengeOpen))
const stageDensity = useStageDensity()

function pctNum(value: number, max: number): number {
  if (max <= 0 || !Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, (value / max) * 100))
}

function tr(key: string, fallbackKey: string, params?: Record<string, string | number>): string {
  if (te(key)) return params ? t(key, params) : t(key)
  return params ? t(fallbackKey, params) : t(fallbackKey)
}

const BOSS_AUTO_PIN_RANGE_PX = 640

const pinnedBoss = computed<WorldActorVisualState | null>(() => {
  if (props.selectedTarget?.tier === 'boss') return props.selectedTarget
  const list = props.enemies ?? []
  const p = props.playerPos
  let best: WorldActorVisualState | null = null
  let bestScore = Infinity
  for (const e of list) {
    if (e.tier !== 'boss' || !e.alive) continue
    const dist = p ? Math.hypot(e.x - p.x, e.y - p.y) : 0
    const activeInFight =
      e.hp < e.maxHp || Boolean(e.activeTelegraphKind) || (e.windupProgressPct ?? 0) > 0 || (e.bossPhase ?? 1) >= 2
    if (!activeInFight && p && dist > BOSS_AUTO_PIN_RANGE_PX) continue
    const score = activeInFight ? dist * 0.25 : dist
    if (score < bestScore) { bestScore = score; best = e }
  }
  return best
})

const pinnedBossIsSelected = computed(() =>
  Boolean(pinnedBoss.value && props.selectedTarget && pinnedBoss.value.id === props.selectedTarget.id),
)

const showStandardTargetFrame = computed(() => Boolean(props.selectedTarget && !pinnedBossIsSelected.value))

const standardTargetOffsetPx = computed(() =>
  pinnedBoss.value ? props.topTargetOffsetPx + 102 : props.topTargetOffsetPx,
)

const targetHpPct = computed(() =>
  props.selectedTarget ? pctNum(props.selectedTarget.hp, props.selectedTarget.maxHp) : 0,
)
const targetWardPct = computed(() =>
  props.selectedTarget ? pctNum(props.selectedTarget.ward, props.selectedTarget.maxHp) : 0,
)

const targetBreakPct = computed(() => {
  const tgt = props.selectedTarget
  if (!tgt || !tgt.maxBreakGauge || tgt.maxBreakGauge <= 0) return 0
  return pctNum(tgt.breakGauge ?? tgt.maxBreakGauge, tgt.maxBreakGauge)
})

const hasTargetBreakGauge = computed(() => Boolean(props.selectedTarget?.maxBreakGauge && props.selectedTarget.maxBreakGauge > 0))

const targetIsWindingUp = computed(() => {
  const tgt = props.selectedTarget
  if (!tgt || !tgt.alive) return false
  return tgt.pose === 'attack' || (props.targetWindupPct ?? 0) > 0 || Boolean(props.targetCastingLabel)
})

const effectiveWindupPct = computed(() => {
  if ((props.targetWindupPct ?? 0) > 0) return Math.min(100, Math.max(8, props.targetWindupPct!))
  return props.selectedTarget?.pose === 'attack' ? 75 : 0
})

const targetTierLabel = computed(() => {
  const tier = props.selectedTarget?.tier ?? 'normal'
  if (tier === 'boss' || tier === 'leader') return t('ux.defeatReport.tiers.boss')
  if (tier === 'elite') return t('ux.defeatReport.tiers.elite')
  return t('ux.defeatReport.tiers.normal')
})

const targetDisplayName = computed(() => {
  const tgt = props.selectedTarget
  if (!tgt) return ''
  if (tgt.displayName && te(tgt.displayName)) return t(tgt.displayName)
  if (tgt.nameKey && te(tgt.nameKey)) return t(tgt.nameKey)
  return tgt.displayName
})

const resolvedTargetCastingLabel = computed(() => {
  if (props.targetCastingLabel) return te(props.targetCastingLabel) ? t(props.targetCastingLabel) : props.targetCastingLabel
  const key = props.selectedTarget?.activeSkillNameKey
  if (key && te(key)) return t(key)
  return tr('hud.combatV3.windupLabel', 'hud.inCombat')
})

const interactPromptText = computed(() => {
  const item = props.nearestInteractable
  if (!item) return ''
  const kindKey = `hud.combatV3.interactKinds.${item.kind}`
  const targetName = item.label && item.label.trim().length > 0 ? item.label : tr(kindKey, 'hud.targetTitle')
  if (te('hud.combatV3.interactPrefix')) return t('hud.combatV3.interactPrefix', { target: targetName })
  return `[E] ${targetName}`
})

const lessonDismissed = ref(false)
const learning = computed(() => hudStore?.currentZoneId === 'zone_starter_courtyard'
  && hudStore.enemyKillsTotal === 0 && !lessonDismissed.value && props.alive && !hudStore.activeM2Drawer)
const agileReady = computed(() => props.skillSlots.some(slot => slot.slotId === 'agile' &&
  !slot.locked && slot.skillId && !slot.skillId.startsWith('empty_slot_')))

const targetHit = useHpHitGhost(() => targetHpPct.value, () => props.selectedTarget?.id ?? null)
</script>

<template>
  <div class="world-combat-hud-overlay" :data-stage-density="stageDensity" data-testid="world-combat-hud-overlay">
    <aside v-if="learning" class="field-lesson" data-testid="field-lesson">
      <button type="button" :aria-label="t('prologue.letter.skip')" @click="lessonDismissed = true">&#215;</button>
      <strong>{{ t(autoAttackEnabled ? 'hud.lesson.auto' : controlScheme === 'keyboard_only' ? 'hud.lesson.keys' : 'hud.lesson.manual') }}</strong>
      {{ t(autoCombatEnabled ? 'hud.lesson.huntOn' : 'hud.lesson.huntOff') }}
      <br>{{ t(targetIsWindingUp ? 'hud.lesson.move' : 'hud.lesson.range') }}
      <span v-if="!agileReady">{{ t('hud.lesson.agile') }}</span>
    </aside>
    <!-- Top-Left Simple 3-Line Player Status + Buff Medallions (zero avatar) -->
    <CombatVitalsHud
      :player-display-name="playerDisplayName"
      :hp="hp"
      :max-hp="maxHp"
      :mp="mp"
      :max-mp="maxMp"
      :battle-stamina="battleStamina"
      :max-battle-stamina="maxBattleStamina"
      :ward="ward"
      :alive="alive"
      :is-in-combat="isInCombat"
      :is-resting="isResting"
      :is-cultivating-chu-thien="isCultivatingChuThien"
      :auto-combat-enabled="autoCombatEnabled"
      :mount-tier="equipment?.mountState?.tier ?? 0"
      :mount-ride-enabled="mountRideEnabled"
      :combat-exp="combatExp"
      :insight-pool="insightPool"
      :chu-thien-remainder-seconds="chuThienRemainderSeconds"
    />

    <!-- Auto-Pinned Top-Center Unified Boss Bar -->
    <WorldBossBarHud
      v-if="pinnedBoss"
      :boss="pinnedBoss"
      :is-selected-target="pinnedBossIsSelected"
      :top-offset-px="topTargetOffsetPx"
      :target-windup-pct="pinnedBossIsSelected ? targetWindupPct : (pinnedBoss.windupProgressPct ?? 0)"
      :target-casting-label="pinnedBossIsSelected ? targetCastingLabel : null"
      @cycle-target="emit('cycleTarget')"
      @clear-target="emit('clearTarget')"
    />

    <!-- Top-Center Locked Standard Target Frame (3-slice unified language, non-boss targets) -->
    <section
      v-if="showStandardTargetFrame && selectedTarget"
      class="target-frame"
      :class="`target-frame--${selectedTarget.tier ?? 'normal'}`"
      :style="{ top: `${standardTargetOffsetPx}px` }"
      data-testid="hud-target-frame"
    >
      <header class="target-top">
        <span class="sr-only" data-testid="target-tier-badge">{{ targetTierLabel }}</span>
        <strong class="target-name">{{ targetDisplayName }}</strong>
        <span v-if="!selectedTarget.alive" class="target-dead-pill">{{ t('hud.targetFallen') }}</span>
        <div class="target-actions">
          <button type="button" class="target-mini-btn" data-testid="btn-cycle-target" @click="emit('cycleTarget')">
            {{ tr('hud.combatV3.cycleTargetBtn', 'hud.targetTitle') }}
          </button>
          <button type="button" class="target-mini-btn" data-testid="btn-clear-target" @click="emit('clearTarget')">
            X
          </button>
        </div>
      </header>

      <div class="target-hp-row">
        <HudHorizontalBar3Slice
          variant="std"
          tone="hp"
          :pct="targetHpPct"
          :ghost-pct="targetHit.ghostPct"
          :ward-pct="targetWardPct"
          :hit-flash="targetHit.isFlash"
          :heavy-hit-shake="targetHit.isHeavyShake"
          :readout="`${Math.ceil(selectedTarget.hp)} / ${Math.ceil(selectedTarget.maxHp)}`"
          ghost-test-id="target-hp-ghost"
        />
      </div>

      <div v-if="hasTargetBreakGauge" class="target-break-row" data-testid="target-break-gauge">
        <HudHorizontalBar3Slice
          variant="thin"
          :tone="selectedTarget.isBroken ? 'broken' : 'qi'"
          :pct="selectedTarget.isBroken ? 100 : targetBreakPct"
        />
        <span class="sr-only">
          {{ selectedTarget.isBroken ? tr('hud.combatV3.postureBrokenLabel', 'combat.callout.postureBroken') : targetBreakPct }}
        </span>
      </div>

      <div v-if="targetIsWindingUp" class="target-windup-row" data-testid="target-windup-bar">
        <div class="target-windup-track">
          <div class="target-windup-fill" :style="{ transform: `scaleX(${effectiveWindupPct / 100})` }" />
        </div>
        <span class="target-windup-text">{{ resolvedTargetCastingLabel }}</span>
      </div>
    </section>

    <!-- Top-Right Dungeon Bi Canh Status Pill cleanly below Minimap + BGM -->
    <div class="dungeon-arena-hud-slot">
      <DungeonArenaHudPill
        :arena-snapshot="hudStore?.activeDungeonArena ?? null"
        @retreat="emit('retreatDungeonArena')"
        @open-offers="emit('openDungeonOffers')"
      />
    </div>

    <!-- Bottom-Center Symmetric Action Dock: [Utility Tray] -- [2 Equal Diamonds] -- [Quick Rack] -->
    <div v-if="!kyNgoChallengeActive" class="bottom-hud-anchor" :class="{ 'is-dock-open': dockOpen }">
      <button
        v-if="nearestInteractable"
        type="button"
        class="world-interact-prompt"
        data-testid="world-interact-prompt"
        @click="emit('interact')"
      >
        {{ interactPromptText }}
      </button>

      <div
        class="bottom-combat-cluster"
        :class="{ 'is-dock-open': dockOpen }"
        data-testid="world-combat-bottom-cluster"
      >
        <HudUtilityTray
          :is-resting="isResting"
          :is-cultivating-chu-thien="isCultivatingChuThien"
          :auto-combat-enabled="autoCombatEnabled"
          :mount-tier="equipment?.mountState?.tier ?? 0"
          :mount-ride-enabled="mountRideEnabled"
          @toggle-rest="emit('toggleRest')"
          @toggle-auto-combat="emit('toggleAutoCombat')"
          @toggle-mount="emit('toggleMount')"
        />

        <SkillBarHud
          :skill-slots="skillSlots"
          :skill-bar-contracts="skillBarContracts"
          :control-scheme="controlScheme"
          :battle-stamina="battleStamina"
          :auto-stamina-cost="autoStaminaCost"
          :attack-speed="attackSpeed"
          :auto-attack-enabled="autoAttackEnabled"
          @cast-skill="(id) => emit('castSkill', id)"
          @toggle-auto-attack="emit('toggleAutoAttack')"
        />

        <CombatConsumableQuickbar
          :equipment="equipment ?? null"
          @use-consumable="(id) => emit('useConsumable', id)"
          @assign-slot="(slotIndex, itemId) => emit('assignQuickbarSlot', slotIndex, itemId)"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.world-combat-hud-overlay { position: absolute; inset: 0; pointer-events: none; z-index: 12; }

.dungeon-arena-hud-slot {
  position: absolute;
  top: 202px;
  right: 14px;
  z-index: 16;
  pointer-events: none;
}

.world-combat-hud-overlay[data-stage-density='compact'] .dungeon-arena-hud-slot {
  top: 192px;
}

.world-combat-hud-overlay[data-stage-density='tight'] .dungeon-arena-hud-slot {
  top: 184px;
  right: 10px;
}

.target-frame {
  position: absolute;
  top: 54px;
  left: 50%;
  transform: translateX(-50%);
  width: min(340px, calc(100% - 460px));
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}

.target-top {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 0 46px 2px;
}

.target-name {
  font-family: var(--hk-font-display);
  font-size: 13.5px;
  font-weight: 800;
  color: #f4e6c4;
  text-shadow: 0 1px 4px #000, 0 0 8px rgba(0, 0, 0, 0.95);
  white-space: nowrap;
}

.target-dead-pill { margin-left: 6px; font-size: 10px; color: #fca5a5; }
.target-actions { position: absolute; right: 0; top: 50%; transform: translateY(-50%); display: flex; gap: 3px; }
.target-mini-btn {
  padding: 1px 5px;
  border-radius: 3px;
  border: 1px solid rgba(212, 168, 83, 0.52);
  background: rgba(16, 18, 15, 0.9);
  color: #ebd6a6;
  font-size: 9px;
  cursor: pointer;
}

.target-hp-row { width: 100%; }
.target-hp-row :deep(.hx-bar) { --hx-bar-h: 22px; }
.target-break-row { width: calc(100% - 16px); }
.target-windup-row { display: flex; align-items: center; gap: 6px; width: calc(100% - 22px); }
.target-windup-track { flex: 1; height: 4px; border-radius: 999px; background: rgba(16, 12, 10, 0.9); border: 1px solid rgba(251, 146, 60, 0.65); overflow: hidden; }
.target-windup-fill { width: 100%; height: 100%; transform-origin: left center; transition: transform 0.05s linear; background: linear-gradient(90deg, #d97706, #fbbf24); }
.target-windup-text { font-size: 9.5px; font-weight: 700; color: #ffe59e; text-shadow: 0 1px 2px #000; white-space: nowrap; }

.bottom-hud-anchor {
  position: absolute;
  left: 50%;
  bottom: 18px;
  margin-left: 0;
  transform: translateX(-50%);
  z-index: 16;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  pointer-events: none;
  transition: margin-left 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}

.world-interact-prompt {
  pointer-events: auto;
  padding: 5px 14px;
  border-radius: 999px;
  border: 1px solid #ffd97d;
  background: rgba(16, 22, 18, 0.94);
  color: #ffe39c;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.6);
}

.bottom-combat-cluster {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0;
  pointer-events: none;
}

.bottom-combat-cluster :deep(.hud-utility-tray) {
  margin-right: -4px;
}

.bottom-combat-cluster :deep(.combat-consumable-rack) {
  margin-left: -4px;
}

.world-combat-hud-overlay[data-stage-density='compact'] .bottom-hud-anchor {
  bottom: 16px;
}

.world-combat-hud-overlay[data-stage-density='compact'] .bottom-hud-anchor.is-dock-open {
  margin-left: -58px;
}

.world-combat-hud-overlay[data-stage-density='tight'] .bottom-hud-anchor {
  bottom: 14px;
}

.world-combat-hud-overlay[data-stage-density='tight'] .bottom-hud-anchor.is-dock-open {
  margin-left: -52px;
}

.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
.field-lesson { position:absolute; left:50%; transform:translateX(-50%); bottom:155px; width:min(530px,48%); color:#f5e9cb; padding:9px 16px; line-height:1.4; font-size:16px; background:#141d1def; border:1px solid #ad905c; text-align:center }
.world-combat-hud-overlay:has(:deep(.skill-hover-tooltip)) .field-lesson { visibility:hidden }
.field-lesson strong { color:#ffd583 }
.field-lesson button { pointer-events:auto; float:right; color:#ffdfa9; background:transparent; border:0; font-size:22px; cursor:pointer }
</style>
