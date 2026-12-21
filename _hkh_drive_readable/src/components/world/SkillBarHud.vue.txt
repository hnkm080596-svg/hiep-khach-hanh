<script setup lang="ts">
// Centered Huyen Kim V3 2-Equal-Diamond Skill Cluster ([1] Auto + [Space] Than Phap) + hover tooltip.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import { useStageDensity } from '@/composables/gameUiFrame'
import type { SkillSlotHudContract } from '@/core/combat/WeaponCastValidator'
import type { ControlSchemeId, SkillSlotId } from '@/core/contracts/combat'
import type { WorldSkillSlotHudState } from '@/core/contracts/worldRuntime'
import { createDefaultMartialSectRegistry } from '@/core/sect/defaultSectRegistry'
import { resolveV3MartialSkill } from '@/core/xinfa/V3SkillAndPassiveRegistry'
import type { SkillSlotKey } from '@/core/xinfa/XinfaContracts'
import { HUD_V3_MANIFEST, wuxiaHudV3Url, wuxiaSkillIconUrl } from '@/ui/wuxiaChrome'
import { resolveHudSlotFullLabel, resolveSkillIconName } from './controlSchemeLabels'

const HUD_SECT_REGISTRY = createDefaultMartialSectRegistry()

interface Props {
  skillSlots: readonly WorldSkillSlotHudState[]
  skillBarContracts?: readonly SkillSlotHudContract[]
  controlScheme?: ControlSchemeId
  battleStamina?: number
  autoStaminaCost?: number
  attackSpeed?: number
  autoAttackEnabled?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  skillBarContracts: () => [],
  controlScheme: 'mouse_keyboard',
  battleStamina: 80,
  autoStaminaCost: 6,
  attackSpeed: 1,
  autoAttackEnabled: true,
})

const emit = defineEmits<{
  (e: 'castSkill', slotId: SkillSlotId): void
  (e: 'toggleAutoAttack'): void
}>()

const { t, te } = useI18n()
const stageDensity = useStageDensity()
const sepDot = ' \u00b7 '

const hoveredTarget = ref<'auto' | 'agile' | null>(null)

const SLOT_KEY_BY_ID: Readonly<Record<SkillSlotId, SkillSlotKey>> = {
  auto: 'slot1',
  special: 'slot2',
  agile: 'slot3',
  ultimate: 'slot4',
}

const slotAuto = computed(() => props.skillSlots.find((s) => s.slotId === 'auto') ?? props.skillSlots[0] ?? null)
const slotAgile = computed(() => props.skillSlots.find((s) => s.slotId === 'agile') ?? props.skillSlots[2] ?? null)

const contractByKey = computed(() => {
  const map = new Map<SkillSlotKey, SkillSlotHudContract>()
  for (const c of props.skillBarContracts) map.set(c.slotKey, c)
  return map
})

const isLowAutoStamina = computed(() => props.battleStamina < props.autoStaminaCost)

const centerArtUrl = wuxiaHudV3Url('dock-center-diamonds')
const manifestSlots = HUD_V3_MANIFEST.dock.centerDiamonds.slots

function diamondStyle(idx: number): Record<string, string> {
  const s = manifestSlots[idx]!
  return {
    left: `${s.cxPct}%`,
    top: `${s.cyPct}%`,
    width: `${s.widthPct}%`,
    height: `${s.heightPct}%`,
  }
}

function tr(key: string, fallbackKey: string, params?: Record<string, string | number>): string {
  if (te(key)) return params ? t(key, params) : t(key)
  return params ? t(fallbackKey, params) : t(fallbackKey)
}

function getSlotContract(slotId: SkillSlotId): SkillSlotHudContract | null {
  return contractByKey.value.get(SLOT_KEY_BY_ID[slotId]) ?? null
}

function resolveWuxiaSkillIcon(slot: WorldSkillSlotHudState | null): string {
  const c = slot ? getSlotContract(slot.slotId) : null
  const sid = c?.skillId ?? slot?.skillId ?? null
  const entry = sid ? resolveV3MartialSkill(sid, HUD_SECT_REGISTRY) : undefined
  return wuxiaSkillIconUrl(resolveSkillIconName(slot, entry))
}

function isEmptySkillSlot(slot: WorldSkillSlotHudState | null): boolean {
  return !slot || !slot.skillId || slot.skillId.startsWith('empty_slot_')
}

function isSlotUnavailable(slot: WorldSkillSlotHudState | null): boolean {
  return Boolean(slot && (slot.locked || isEmptySkillSlot(slot)))
}

function slotCdPct(slot: WorldSkillSlotHudState | null): number {
  if (!slot || slot.cooldownSec <= 0 || slot.remainingCooldownSec <= 0) return 0
  return Math.max(0, Math.min(100, (slot.remainingCooldownSec / slot.cooldownSec) * 100))
}

function slotBadgeLabel(slot: WorldSkillSlotHudState | null): string | null {
  if (!slot) return null
  const c = getSlotContract(slot.slotId)
  if (!c) return null
  if (c.castBlockReason === 'wrong_weapon') return tr('hud.combatV3.wrongWeaponBadge', 'combat.callout.wrongWeapon')
  if (c.castBlockReason === 'sect_locked') return tr('hud.combatV3.sectLockedBadge', 'combat.callout.slotLocked')
  if (c.castBlockReason === 'low_mp' && !slot.isToggleActive) return tr('hud.combatV3.lowMpBadge', 'hud.mpLabel')
  if (c.offNaturePenalty) return tr('hud.combatV3.offNatureBadge', 'hud.autoCombat')
  return null
}

function slotBadgeShortGlyph(slot: WorldSkillSlotHudState | null): { text: string; tone: 'off' | 'blocked' } | null {
  if (!slot) return null
  const c = getSlotContract(slot.slotId)
  if (!c) return null
  const label = slotBadgeLabel(slot)
  if (!label) return null
  if (c.castBlockReason) return { text: label, tone: 'blocked' }
  if (c.offNaturePenalty) return { text: label, tone: 'off' }
  return null
}

function isAutoRunnerActive(): boolean {
  const s = slotAuto.value
  return Boolean(props.autoAttackEnabled && s && !isSlotUnavailable(s) && !s.isPassive)
}

const isAgileActive = computed(() => {
  const s = slotAgile.value
  return Boolean(s && !isSlotUnavailable(s) && (s.isActive || s.isToggleActive))
})

const isAgileFusionActive = computed(() => Boolean(slotAgile.value?.isFusionActive))

const autoAttackStatusText = computed(() =>
  props.autoAttackEnabled
    ? tr('hud.combatV3.autoAttackOn', 'hud.combatV3.tooltip.ready')
    : tr('hud.combatV3.autoAttackOff', 'hud.combatV3.tooltip.locked'),
)

function slotFullLabel(slot: WorldSkillSlotHudState | null, slotId: SkillSlotId): string {
  return resolveHudSlotFullLabel(slot, slotId, props.controlScheme)
}

function resolveLockedSlotTitle(slot: WorldSkillSlotHudState): string {
  if (slot.slotId === 'agile') {
    return te('hud.combatV3.emptyAgileSlot') ? t('hud.combatV3.emptyAgileSlot') : t('hud.skillSlotLockedHint')
  }
  return t('hud.skillSlotLockedHint')
}

function quadAriaText(slot: WorldSkillSlotHudState): string {
  const label = isSlotUnavailable(slot) ? resolveLockedSlotTitle(slot) : t(slot.nameKey)
  return `[${slotFullLabel(slot, slot.slotId)}] ${label}`
}

const hoveredSlot = computed<WorldSkillSlotHudState | null>(() => {
  if (hoveredTarget.value === 'auto') return slotAuto.value
  if (hoveredTarget.value === 'agile') return slotAgile.value
  return null
})

const hoveredSlotDesc = computed<string | null>(() => {
  if (!hoveredSlot.value || isSlotUnavailable(hoveredSlot.value)) return null
  const c = getSlotContract(hoveredSlot.value.slotId)
  const sid = c?.skillId ?? hoveredSlot.value.skillId
  const entry = sid ? resolveV3MartialSkill(sid, HUD_SECT_REGISTRY) : undefined
  if (entry && te(entry.descKey)) return t(entry.descKey)
  return null
})

const hoveredAutoCadenceSec = computed<string | null>(() => {
  if (!hoveredSlot.value || hoveredSlot.value.slotId !== 'auto' || isSlotUnavailable(hoveredSlot.value)) return null
  const c = getSlotContract('auto')
  const sid = c?.skillId ?? hoveredSlot.value.skillId
  const entry = sid ? resolveV3MartialSkill(sid, HUD_SECT_REGISTRY) : undefined
  const baseCadence = entry?.combatSkillDef?.stages?.[0]?.stageCadenceSec ?? 0.7
  const safeAs = Number.isFinite(props.attackSpeed) && props.attackSpeed > 0.1 ? props.attackSpeed : 1
  const eff = Math.max(0.22, baseCadence / safeAs)
  return eff.toFixed(2)
})

const hoveredEffectiveMpCost = computed<number>(() => {
  if (!hoveredSlot.value) return 0
  if (hoveredSlot.value.isToggleActive) return 0
  const entry = resolveV3MartialSkill(hoveredSlot.value.skillId, HUD_SECT_REGISTRY)
  if (entry?.combatSkillDef?.toggleStanceSpec) return hoveredSlot.value.mpCost
  const c = getSlotContract(hoveredSlot.value.slotId)
  return c?.effectiveMpCost ?? hoveredSlot.value.mpCost
})

const agileChargeText = computed<string | null>(() => {
  const s = slotAgile.value
  if (!s || isSlotUnavailable(s) || (s.maxCharges ?? 1) <= 1) return null
  return `${s.charges ?? s.maxCharges}/${s.maxCharges}`
})
</script>

<template>
  <div class="skill-diamond-dock" :data-stage-density="stageDensity" data-testid="hud-skill-bar">
    <!-- Hover Tooltip above Cluster -->
    <div v-if="hoveredSlot" class="skill-hover-tooltip" data-testid="skill-hover-tooltip">
      <div class="tip-head">
        <strong>[{{ slotFullLabel(hoveredSlot, hoveredSlot.slotId) }}] {{ isSlotUnavailable(hoveredSlot) ? resolveLockedSlotTitle(hoveredSlot) : t(hoveredSlot.nameKey) }}</strong>
        <span v-if="slotBadgeLabel(hoveredSlot)" class="tip-tag">
          <WuxiaRichText :text="slotBadgeLabel(hoveredSlot) ?? ''" />
        </span>
      </div>
      <p v-if="hoveredSlotDesc" class="tip-desc">
        <WuxiaRichText :text="hoveredSlotDesc" />
      </p>
      <p class="tip-meta">
        <span v-if="isSlotUnavailable(hoveredSlot)"><WuxiaRichText :text="t('hud.combatV3.tooltip.locked')" /></span>
        <template v-else>
          <span v-if="hoveredAutoCadenceSec" data-testid="skill-auto-cadence-meta">{{ tr('hud.combatV3.tooltip.autoInterval', 'hud.combatV3.tooltip.ready', { sec: hoveredAutoCadenceSec }) }}</span>
          <span v-else>{{ hoveredSlot.remainingCooldownSec > 0 ? t('hud.combatV3.tooltip.cooldown', { sec: hoveredSlot.remainingCooldownSec.toFixed(1) }) : t('hud.combatV3.tooltip.ready') }}</span>
          <span v-if="(hoveredSlot.maxCharges ?? 1) > 1">{{ sepDot }}{{ hoveredSlot.charges ?? hoveredSlot.maxCharges }}/{{ hoveredSlot.maxCharges }}</span>
          <span>{{ sepDot }}<WuxiaRichText :text="t('hud.combatV3.tooltip.mpCost', { mp: hoveredEffectiveMpCost })" /></span>
          <span v-if="hoveredSlot.slotId === 'auto'">{{ sepDot }}{{ autoAttackStatusText }}</span>
        </template>
      </p>
    </div>

    <!-- Huyen Kim V3 Interlocking Equal-Sized Dual Skill Diamonds (z1 Underlay -> z4 Filigree -> z6 Overlay) -->
    <div class="ds-cluster ds-cluster--dual" data-testid="world-combat-ds-cluster">
      <!-- Layer 1 Underlay: Clipped Skill Icon + Obsidian Well Backing strictly beneath gold filigree -->
      <div
        class="ds-cell ds-cell--underlay ds-cell--auto"
        :class="{ 'is-locked': isSlotUnavailable(slotAuto), 'is-low-stamina': isLowAutoStamina }"
        :style="diamondStyle(0)"
      >
        <div v-if="slotAuto && !isEmptySkillSlot(slotAuto)" class="ds-icon-clip">
          <svg class="ds-icon-svg" viewBox="0 0 100 100" aria-hidden="true">
            <defs>
              <clipPath id="hkh-ds-slot-auto"><polygon points="50,0 100,50 50,100 0,50" /></clipPath>
            </defs>
            <image :href="resolveWuxiaSkillIcon(slotAuto)" clip-path="url(#hkh-ds-slot-auto)" x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid slice" />
          </svg>
          <div v-if="slotCdPct(slotAuto) > 0" class="ds-cd-overlay" :style="{ height: `${slotCdPct(slotAuto)}%` }" />
          <span v-if="slotAuto.remainingCooldownSec > 0.05" class="ds-cd-num">{{ slotAuto.remainingCooldownSec.toFixed(1) }}</span>
        </div>
        <div v-else class="ds-empty-well" aria-hidden="true" />
      </div>

      <div
        class="ds-cell ds-cell--underlay ds-cell--agile"
        :class="{ 'is-locked': isSlotUnavailable(slotAgile), 'is-toggle-active': Boolean(isAgileActive) }"
        :style="diamondStyle(1)"
      >
        <div v-if="slotAgile && !isEmptySkillSlot(slotAgile)" class="ds-icon-clip">
          <svg class="ds-icon-svg" viewBox="0 0 100 100" aria-hidden="true">
            <defs>
              <clipPath id="hkh-ds-slot-agile"><polygon points="50,0 100,50 50,100 0,50" /></clipPath>
            </defs>
            <image :href="resolveWuxiaSkillIcon(slotAgile)" clip-path="url(#hkh-ds-slot-agile)" x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid slice" />
          </svg>
          <div v-if="slotCdPct(slotAgile) > 0" class="ds-cd-overlay" :style="{ height: `${slotCdPct(slotAgile)}%` }" />
          <span v-if="slotAgile.remainingCooldownSec > 0.05" class="ds-cd-num">{{ slotAgile.remainingCooldownSec.toFixed(1) }}</span>
        </div>
        <div v-else class="ds-empty-well" data-testid="skill-agile-empty-well" aria-hidden="true" />
      </div>

      <!-- Layer 4 Filigree Bezel Frame (diamond interiors punched transparent) -->
      <img class="ds-backdrop-art" :src="centerArtUrl" alt="" aria-hidden="true" />

      <!-- Layer 5 Bronze Groove Twin-Comet Light Beam SVG (masked strictly to recessed groove channels) -->
      <svg
        class="ds-groove-fx-svg"
        viewBox="0 0 602 294"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <defs>
          <mask id="hkh-groove-mask-auto" maskUnits="userSpaceOnUse" x="0" y="0" width="602" height="294">
            <rect x="0" y="0" width="602" height="294" fill="#000000" />
            <rect x="153.19" y="79.60" width="111.72" height="9.90" rx="1.2" transform="rotate(45 209.05 84.55)" fill="#ffffff" />
            <rect x="153.19" y="203.90" width="111.72" height="9.90" rx="1.2" transform="rotate(-45 209.05 208.85)" fill="#ffffff" />
            <rect x="28.89" y="203.90" width="111.72" height="9.90" rx="1.2" transform="rotate(45 84.75 208.85)" fill="#ffffff" />
            <rect x="28.89" y="79.60" width="111.72" height="9.90" rx="1.2" transform="rotate(-45 84.75 84.55)" fill="#ffffff" />
          </mask>
          <mask id="hkh-groove-mask-agile" maskUnits="userSpaceOnUse" x="0" y="0" width="602" height="294">
            <rect x="0" y="0" width="602" height="294" fill="#000000" />
            <rect x="462.24" y="79.45" width="111.72" height="9.90" rx="1.2" transform="rotate(45 518.10 84.40)" fill="#ffffff" />
            <rect x="462.24" y="203.85" width="111.72" height="9.90" rx="1.2" transform="rotate(-45 518.10 208.80)" fill="#ffffff" />
            <rect x="337.84" y="203.85" width="111.72" height="9.90" rx="1.2" transform="rotate(45 393.70 208.80)" fill="#ffffff" />
            <rect x="337.84" y="79.45" width="111.72" height="9.90" rx="1.2" transform="rotate(-45 393.70 84.40)" fill="#ffffff" />
          </mask>
          <linearGradient id="hkh-fusion-trail" gradientUnits="userSpaceOnUse" x1="331.5" y1="22.2" x2="580.3" y2="271.0">
            <stop offset="0%" stop-color="#f5a623" />
            <stop offset="50%" stop-color="#38bdf8" />
            <stop offset="100%" stop-color="#2ed8b6" />
          </linearGradient>
          <linearGradient id="hkh-fusion-core" gradientUnits="userSpaceOnUse" x1="331.5" y1="22.2" x2="580.3" y2="271.0">
            <stop offset="0%" stop-color="#fff1b8" />
            <stop offset="50%" stop-color="#e0f7ff" />
            <stop offset="100%" stop-color="#c6fff5" />
          </linearGradient>
        </defs>

        <g
          v-if="isAutoRunnerActive()"
          class="ds-groove-beam ds-groove-beam--auto"
          mask="url(#hkh-groove-mask-auto)"
          data-testid="hud-auto-aura"
        >
          <polygon
            class="ds-groove-base ds-groove-base--auto"
            points="146.9,22.4 271.2,146.7 146.9,271.0 22.6,146.7"
          />
          <polygon
            class="ds-comet-glow ds-comet-glow--auto"
            points="146.9,22.4 271.2,146.7 146.9,271.0 22.6,146.7"
          />
          <polygon
            class="ds-comet-core ds-comet-core--auto"
            points="146.9,22.4 271.2,146.7 146.9,271.0 22.6,146.7"
          />
        </g>

        <g
          v-if="isAgileActive"
          class="ds-groove-beam ds-groove-beam--agile"
          :class="{ 'is-fusion': isAgileFusionActive }"
          mask="url(#hkh-groove-mask-agile)"
          data-testid="skill-agile-toggle-active"
        >
          <polygon
            class="ds-groove-base ds-groove-base--agile"
            points="455.9,22.2 580.3,146.6 455.9,271.0 331.5,146.6"
          />
          <polygon
            class="ds-comet-glow ds-comet-glow--agile"
            points="455.9,22.2 580.3,146.6 455.9,271.0 331.5,146.6"
          />
          <polygon
            class="ds-comet-core ds-comet-core--agile"
            points="455.9,22.2 580.3,146.6 455.9,271.0 331.5,146.6"
          />
        </g>
      </svg>

      <!-- Layer 6 Overlay: Badges, Charge Pills & Hit Buttons -->
      <div
        class="ds-cell ds-cell--overlay ds-cell--auto"
        :class="{ 'is-locked': isSlotUnavailable(slotAuto), 'is-ready': Boolean(slotAuto?.isReady) }"
        :style="diamondStyle(0)"
      >
        <span
          v-if="slotAuto && slotBadgeShortGlyph(slotAuto)"
          class="v3-slot-glint is-auto"
          :class="`is-${slotBadgeShortGlyph(slotAuto)!.tone}`"
          :data-testid="`skill-v3-badge-${slotAuto.slotId}`"
          :title="slotBadgeLabel(slotAuto) ?? ''"
        >{{ slotBadgeShortGlyph(slotAuto)!.text }}</span>
        <button
          v-if="slotAuto"
          type="button"
          class="ds-hit"
          :data-locked="isSlotUnavailable(slotAuto) ? 'true' : 'false'"
          :data-passive="slotAuto.isPassive ? 'true' : 'false'"
          :disabled="Boolean(isSlotUnavailable(slotAuto) || slotAuto.isPassive)"
          data-testid="skill-slot-auto"
          :aria-pressed="autoAttackEnabled"
          :title="quadAriaText(slotAuto)"
          @mouseenter="hoveredTarget = 'auto'"
          @mouseleave="hoveredTarget = null"
          @click="emit('toggleAutoAttack')"
        >
          <span class="sr-only">{{ quadAriaText(slotAuto) }}</span>
        </button>
      </div>

      <div
        class="ds-cell ds-cell--overlay ds-cell--agile"
        :class="{ 'is-locked': isSlotUnavailable(slotAgile), 'is-ready': Boolean(slotAgile?.isReady) }"
        :style="diamondStyle(1)"
      >
        <span v-if="agileChargeText" class="agile-charge-pill" data-testid="skill-agile-charges">{{ agileChargeText }}</span>
        <span v-else-if="slotAgile?.isToggleActive" class="agile-toggle-pill" data-testid="skill-agile-toggle-badge">{{ t('hud.combatV3.stanceActiveBadge') }}</span>
        <span
          v-if="slotAgile && slotBadgeShortGlyph(slotAgile)"
          class="v3-slot-glint is-agile"
          :class="`is-${slotBadgeShortGlyph(slotAgile)!.tone}`"
          :data-testid="`skill-v3-badge-${slotAgile.slotId}`"
          :title="slotBadgeLabel(slotAgile) ?? ''"
        >{{ slotBadgeShortGlyph(slotAgile)!.text }}</span>
        <button
          v-if="slotAgile"
          type="button"
          class="ds-hit"
          :data-locked="isSlotUnavailable(slotAgile) ? 'true' : 'false'"
          :data-passive="slotAgile.isPassive ? 'true' : 'false'"
          :disabled="Boolean(isSlotUnavailable(slotAgile) || slotAgile.isPassive)"
          data-testid="skill-slot-agile"
          :title="quadAriaText(slotAgile)"
          @mouseenter="hoveredTarget = 'agile'"
          @mouseleave="hoveredTarget = null"
          @click="emit('castSkill', 'agile')"
        >
          <span class="sr-only">{{ quadAriaText(slotAgile) }}</span>
        </button>
      </div>

      <span class="ds-key-caption" :style="{ left: `${manifestSlots[0]!.cxPct}%` }">{{ tr('hud.combatV3.skillCaptionAuto', 'hud.combatV3.skillCaptionAuto') }}</span>
      <span class="ds-key-caption" :style="{ left: `${manifestSlots[1]!.cxPct}%` }">{{ tr('hud.combatV3.skillCaptionAgile', 'hud.combatV3.skillCaptionAgile') }}</span>
    </div>
  </div>
</template>

<style scoped>
.skill-diamond-dock {
  --diamonds-h: 73.5px;
  position: relative;
  display: flex;
  align-items: center;
  flex-shrink: 0;
  pointer-events: auto;
}
.skill-diamond-dock[data-stage-density='compact'] { --diamonds-h: 65.3px; }
.skill-diamond-dock[data-stage-density='tight'] { --diamonds-h: 58.5px; }

.skill-hover-tooltip {
  position: absolute; left: 50%; bottom: calc(100% + 10px); transform: translateX(-50%); z-index: 30;
  min-width: 210px; max-width: 290px; padding: 9px 12px; border-radius: 6px;
  border: 1.5px solid #e8c35a; background: rgba(15, 17, 15, 0.96);
  color: #f3e6ca; box-shadow: 0 8px 20px rgba(0, 0, 0, 0.78); pointer-events: none;
}
.tip-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-family: var(--hk-font-display); font-size: 11.5px; color: #ffe39c; }
.tip-tag { padding: 1px 5px; border-radius: 3px; background: rgba(180, 120, 28, 0.35); color: #ffd778; font-size: 9px; font-weight: 700; white-space: nowrap; flex-shrink: 0; }
.tip-desc, .tip-meta { margin: 3px 0 0; font-size: 10px; color: #c2cabf; }

.ds-cluster--dual {
  position: relative;
  height: var(--diamonds-h);
  aspect-ratio: 602 / 294;
  flex-shrink: 0;
  z-index: 3;
  isolation: isolate;
}
.ds-backdrop-art {
  position: relative;
  z-index: 4;
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
  pointer-events: none;
}
.ds-groove-fx-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 5;
  pointer-events: none;
  mix-blend-mode: screen;
}
.ds-cell {
  position: absolute;
  transform: translate(-50%, -50%);
  display: flex;
  align-items: center;
  justify-content: center;
}
.ds-cell--underlay { z-index: 1; pointer-events: none; }
.ds-cell--overlay { z-index: 6; pointer-events: none; }
.ds-cell.is-low-stamina .ds-icon-clip { opacity: 0.48; filter: saturate(0.45); }
.ds-cell.is-locked .ds-icon-clip { opacity: 0.56; filter: saturate(0.42); }
.ds-icon-clip {
  position: absolute;
  inset: 3%;
  clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #141614;
  z-index: 2;
}
.ds-empty-well {
  position: absolute;
  inset: 1.5%;
  clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
  background: radial-gradient(circle at 50% 42%, rgba(30, 33, 30, 0.96) 0%, rgba(18, 20, 18, 0.98) 72%, rgba(11, 12, 11, 1) 100%);
  box-shadow: inset 0 0 8px rgba(0, 0, 0, 0.88);
  z-index: 1;
}
.ds-icon-svg { width: 100%; height: 100%; display: block; }
.ds-cd-overlay { position: absolute; left: 0; right: 0; bottom: 0; background: rgba(6, 7, 6, 0.78); pointer-events: none; z-index: 2; }
.ds-cd-num { position: absolute; z-index: 3; font-family: var(--hk-font-mono); font-size: 10.5px; font-weight: 800; color: #fff7dc; text-shadow: 0 1px 3px #000; }
.ds-groove-base,
.ds-comet-glow,
.ds-comet-core {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.ds-groove-base { stroke-width: 8; opacity: 0.22; }
.ds-comet-glow { stroke-width: 10; opacity: 0.76; }
.ds-comet-core { stroke-width: 5; opacity: 0.98; }
.ds-groove-base--auto,
.ds-comet-glow--auto { stroke: #f5a623; }
.ds-comet-core--auto { stroke: #fff1b8; }
.ds-groove-base--agile,
.ds-comet-glow--agile { stroke: #2ed8b6; }
.ds-comet-core--agile { stroke: #c6fff5; }
.ds-groove-beam--agile.is-fusion .ds-groove-base--agile,
.ds-groove-beam--agile.is-fusion .ds-comet-glow--agile { stroke: url(#hkh-fusion-trail); }
.ds-groove-beam--agile.is-fusion .ds-comet-core--agile { stroke: url(#hkh-fusion-core); }
.ds-comet-glow--auto {
  stroke-dasharray: 116 235.575;
  animation: hkh-groove-auto-glow 2.4s linear infinite;
}
.ds-comet-core--auto {
  stroke-dasharray: 44 307.575;
  animation: hkh-groove-auto-core 2.4s linear infinite;
}
.ds-comet-glow--agile {
  stroke-dasharray: 116 235.855;
  animation: hkh-groove-agile-glow 2.1s linear infinite;
}
.ds-comet-core--agile {
  stroke-dasharray: 44 307.855;
  animation: hkh-groove-agile-core 2.1s linear infinite;
}
@keyframes hkh-groove-auto-glow {
  from { stroke-dashoffset: 0; }
  to { stroke-dashoffset: -703.15; }
}
@keyframes hkh-groove-auto-core {
  from { stroke-dashoffset: -72; }
  to { stroke-dashoffset: -775.15; }
}
@keyframes hkh-groove-agile-glow {
  from { stroke-dashoffset: 0; }
  to { stroke-dashoffset: -703.71; }
}
@keyframes hkh-groove-agile-core {
  from { stroke-dashoffset: -72; }
  to { stroke-dashoffset: -775.71; }
}
@media (prefers-reduced-motion: reduce) {
  .ds-comet-glow,
  .ds-comet-core { animation: none; }
}

.ds-key-caption {
  position: absolute;
  top: calc(100% + 2px);
  transform: translateX(-50%);
  font-family: var(--hk-font-display);
  font-size: 9px;
  font-weight: 700;
  line-height: 1;
  color: #f4d98b;
  text-shadow: 0 1px 2px #000, 0 0 4px rgba(0, 0, 0, 0.96);
  white-space: nowrap;
  pointer-events: none;
}
.skill-diamond-dock[data-stage-density='tight'] .ds-key-caption { font-size: 8px; }

.agile-charge-pill {
  position: absolute; right: 2%; top: 2%; padding: 0 4px; border-radius: 8px;
  background: rgba(12, 34, 42, 0.94); border: 1px solid rgba(114, 224, 212, 0.85);
  color: #cffcf6; font-size: 8px; font-weight: 800; line-height: 1.2; pointer-events: none; z-index: 4;
}
.agile-toggle-pill {
  position: absolute; right: 2%; top: 2%; padding: 0 4px; border-radius: 8px;
  background: rgba(14, 72, 82, 0.94); border: 1px solid rgba(128, 244, 240, 0.9);
  color: #dffefb; font-size: 7.8px; font-weight: 800; pointer-events: none; z-index: 4;
}
.v3-slot-glint { position: absolute; left: 50%; top: -11px; transform: translateX(-50%); padding: 1px 4px; border-radius: 3px; font-size: 8px; font-weight: 800; line-height: 1.1; white-space: nowrap; pointer-events: none; z-index: 5; }
.v3-slot-glint.is-off { background: rgba(168, 76, 10, 0.92); color: #fde68a; border: 1px solid #f59e0b; }
.v3-slot-glint.is-blocked { background: rgba(140, 24, 24, 0.94); color: #fecaca; border: 1px solid #ef4444; }
.ds-hit { position: absolute; inset: 4%; padding: 0; border: 0; background: transparent; cursor: pointer; pointer-events: auto; clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%); z-index: 6; }
.ds-hit:disabled { cursor: not-allowed; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
</style>
