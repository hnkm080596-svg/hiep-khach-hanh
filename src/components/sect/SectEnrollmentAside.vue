<script setup lang="ts">
// Right/lower-right sect branch, starter combat kit selector, and Mountain Gate enrollment CTA (v3.2 #13 + A7).
import { computed, onBeforeUnmount, onDeactivated } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import { useTooltip } from '@/composables/useTooltip'
import type { SectPanelAction } from '@/components/world/dispatchM3Action'
import type { EquipmentRarity } from '@/core/contracts/equipment'
import type { SectUiSnapshot } from '@/core/orchestration/SessionM3Actions'
import type { XinfaQuality } from '@/core/xinfa/XinfaContracts'
import { XINFA_SCROLLS_BY_ID } from '@/data/xinfa/xinfaCatalogV3'
import { wuxiaXinfaBookUrl } from '@/ui/wuxiaChrome'
import SectOrnateFrame from './SectOrnateFrame.vue'
import { resolveSectStarterKitScrollId } from './sectPresentationThemes'

type SectSummaryMeta = SectUiSnapshot['availableSects'][number]

interface Props {
  sect: SectSummaryMeta
  activeSectId: string | null
  rejoinCooldownUntilMs: number
  nowMs?: number
  currentZoneId?: string
  branches: readonly string[]
  selectedBranch?: string
  selectedStarterBox?: string
  frameVariant?: 'gold' | 'silver'
  compact?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  nowMs: undefined,
  currentZoneId: undefined,
  selectedBranch: undefined,
  selectedStarterBox: undefined,
  frameVariant: 'gold',
  compact: false,
})

const emit = defineEmits<{
  (e: 'selectBranch', branch: string): void
  (e: 'selectStarterBox', boxId: string): void
  (e: 'action', payload: SectPanelAction): void
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()

const isLockedComingSoon = computed(() => props.sect.availability === 'locked_coming_soon')
const isCooldownActive = computed(() => {
  const now = props.nowMs ?? 0
  return props.rejoinCooldownUntilMs > now
})
const isAtMountainGate = computed(() => props.currentZoneId === props.sect.hubZoneId)
const canEnrollNow = computed(
  () => !isLockedComingSoon.value && !props.activeSectId && !isCooldownActive.value && (isAtMountainGate.value || props.sect.entryQuestRequired),
)

const starterKitLabel = computed(() =>
  te('sects.short.starterKitLabel') ? t('sects.short.starterKitLabel') : 'Bộ Nhập Môn',
)
const gateWarningShort = computed(() =>
  te('sects.short.mustVisitGate') ? t('sects.short.mustVisitGate') : 'Cần đến Sơn Môn bản phái để bái nhập',
)

function resolveBookRarity(quality: XinfaQuality | number | undefined): EquipmentRarity {
  if (!quality || quality <= 1) return 'common'
  if (quality === 2) return 'uncommon'
  if (quality === 3) return 'rare'
  if (quality === 4) return 'epic'
  return 'legendary'
}

function resolveKitBookSlot(boxId: string): { readonly icon: string; readonly rarity: EquipmentRarity } {
  const scrollId = resolveSectStarterKitScrollId(boxId)
  const def = scrollId ? XINFA_SCROLLS_BY_ID.get(scrollId) : undefined
  if (!def) {
    return { icon: wuxiaXinfaBookUrl('gang', 'co_ban_noi_cong'), rarity: 'common' }
  }
  return {
    icon: wuxiaXinfaBookUrl(def.primaryPianxiang, def.scrollId),
    rarity: resolveBookRarity(def.quality),
  }
}

function showBranchTooltip(ev: MouseEvent | FocusEvent, branch: string): void {
  const el = ev.currentTarget as HTMLElement | null
  const nameKey = `sects.${props.sect.sectId}.branches.${branch}.name`
  const descKey = `sects.${props.sect.sectId}.branches.${branch}.desc`
  showTooltip(el, {
    title: t(nameKey),
    badge: props.selectedBranch === branch ? t('sects.sanctum.activeChoiceTag') : undefined,
    description: te(descKey) ? t(descKey) : undefined,
  })
}

function showKitTooltip(ev: MouseEvent | FocusEvent, nameKey: string, descKey: string, boxId: string): void {
  const el = ev.currentTarget as HTMLElement | null
  showTooltip(el, {
    title: t(nameKey),
    badge: props.selectedStarterBox === boxId ? t('sects.sanctum.activeChoiceTag') : undefined,
    description: te(descKey) ? t(descKey) : undefined,
  })
}

function showGateTooltip(ev: MouseEvent | FocusEvent): void {
  const el = ev.currentTarget as HTMLElement | null
  showTooltip(el, {
    title: t('sects.hqLocationLabel'),
    description: t('sects.mustVisitMountainGateHint'),
  })
}

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <aside class="discipline-card" :class="`is-${frameVariant}`">
    <SectOrnateFrame :variant="frameVariant" :compact="compact" class="discipline-frame">
      <template v-if="isLockedComingSoon">
        <div class="locked-sect-box" :data-testid="`sect-locked-box-${sect.sectId}`">
          <span class="coming-soon-pill" :data-testid="`sect-coming-soon-${sect.sectId}`">
            {{ t('sects.comingSoonBadge') }}
          </span>
          <p class="locked-sect-desc">{{ t('sects.comingSoonDesc') }}</p>
          <button
            type="button"
            class="sect-cta-btn"
            disabled
            :data-testid="`btn-enroll-${sect.sectId}`"
          >
            {{ t('sects.comingSoonBadge') }}
          </button>
        </div>
      </template>

      <template v-else>
        <h4 class="discipline-heading">
          {{ branches.length > 0 ? t('sects.chooseBranchAndKitTitle') : t('sects.chooseKitOnlyTitle') }}
        </h4>

        <div v-if="branches.length > 0" class="branch-stack">
          <button
            v-for="branch in branches"
            :key="branch"
            type="button"
            class="branch-bar"
            :class="{ 'is-selected': selectedBranch === branch }"
            :data-testid="`btn-branch-${sect.sectId}-${branch}`"
            @click="emit('selectBranch', branch)"
            @mouseenter="showBranchTooltip($event, branch)"
            @focus="showBranchTooltip($event, branch)"
            @mouseleave="hideTooltip"
            @blur="hideTooltip"
          >
            <span class="branch-diamond" aria-hidden="true">{{ selectedBranch === branch ? '\u25c6' : '\u25c7' }}</span>
            <strong class="branch-title">{{ t(`sects.${sect.sectId}.branches.${branch}.name`) }}</strong>
          </button>
        </div>

        <div v-if="sect.content && sect.content.combatBoxes.length > 0" class="kit-section">
          <span class="sub-lbl">{{ starterKitLabel }}</span>
          <div class="kit-list">
            <button
              v-for="box in sect.content.combatBoxes"
              :key="box.id"
              type="button"
              class="kit-item"
              :class="{ 'is-selected': selectedStarterBox === box.id }"
              :data-testid="`btn-starter-kit-${box.id}`"
              @click="emit('selectStarterBox', box.id)"
              @mouseenter="showKitTooltip($event, box.nameKey, box.descriptionKey, box.id)"
              @focus="showKitTooltip($event, box.nameKey, box.descriptionKey, box.id)"
              @mouseleave="hideTooltip"
              @blur="hideTooltip"
            >
              <span class="kit-book-tile" :class="{ 'is-selected': selectedStarterBox === box.id }">
                <SlotView
                  variant="item"
                  size="sm"
                  fill-container
                  suppress-tooltip
                  :rarity="resolveKitBookSlot(box.id).rarity"
                  :icon="resolveKitBookSlot(box.id).icon"
                  :label="t(box.nameKey)"
                  class="kit-book-slot"
                />
              </span>
              <span class="kit-copy">
                <strong>{{ t(box.nameKey) }}</strong>
              </span>
              <span v-if="selectedStarterBox === box.id" class="picked-tag">
                {{ t('sects.sanctum.activeChoiceTag') }}
              </span>
            </button>
          </div>
        </div>

        <p v-if="isCooldownActive" class="warn-line" data-testid="sect-rejoin-cooldown-notice">
          {{ t('sects.cooldownNotice') }}
        </p>

        <footer class="enroll-footer">
          <template v-if="!activeSectId">
            <span
              v-if="!isAtMountainGate && !sect.entryQuestRequired"
              class="warn-pill"
              data-testid="sect-mountain-gate-required"
              @mouseenter="showGateTooltip($event)"
              @mouseleave="hideTooltip"
            >
              {{ gateWarningShort }}
            </span>
            <span v-else class="enroll-hint">{{ t(sect.entryQuestRequired ? 'sectQuestJournal.entryRequired' : 'sects.enrollReplaceHint') }}</span>

            <button
              type="button"
              class="sect-cta-btn"
              :class="[`is-${frameVariant}`, { 'is-ready': canEnrollNow }]"
              :disabled="!canEnrollNow"
              :data-testid="`btn-enroll-${sect.sectId}`"
              @click="
                emit('action', {
                  kind: sect.entryQuestRequired ? 'open_entry_quests' : 'enroll_sect',
                  sectId: sect.sectId,
                  branch: selectedBranch,
                  starterCombatKitId: selectedStarterBox,
                })
              "
            >
              {{ sect.entryQuestRequired ? t('sectQuestJournal.title') : t('sects.enrollSpecificBtn', { sect: t(`sects.${sect.sectId}.name`) }) }}
            </button>
          </template>
          <p v-else class="joined-note">
            {{ t('sects.alreadyJoinedNote', { sect: t(`sects.${activeSectId}.name`) }) }}
          </p>
        </footer>
      </template>
    </SectOrnateFrame>
  </aside>
</template>

<style scoped>
.discipline-card { position: relative; z-index: 1; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.discipline-frame { flex: 1 1 auto; }
.locked-sect-box { margin: auto 0; display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; padding: 18px 12px; }
.coming-soon-pill { padding: 4px 12px; border-radius: 999px; border: 1px solid var(--sect-border); background: var(--sect-badge-bg); color: var(--sect-badge-text); font-size: 12px; font-weight: 700; }
.locked-sect-desc { margin: 0; font-size: 12px; color: var(--sect-muted); line-height: 1.5; }
.discipline-heading { margin: 0; font-family: var(--pc-font-body, 'PC Paper Serif', serif); font-size: 13.5px; font-weight: 700; color: var(--sect-accent-strong); text-align: center; padding-bottom: 6px; border-bottom: 1px solid var(--sect-border-soft); }

.branch-stack { display: flex; flex-direction: column; gap: 6px; }
.branch-bar { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 11px; border-radius: 4px; border: 1px solid var(--sect-border-soft); background: rgba(18, 13, 8, 0.55); color: var(--sect-muted); text-align: left; cursor: pointer; transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease; }
.branch-bar:hover { border-color: var(--sect-border); color: var(--sect-text); }
.branch-bar.is-selected { border-color: #ebc063; background: linear-gradient(90deg, rgba(164, 114, 34, 0.36) 0%, rgba(74, 49, 16, 0.56) 100%); color: #fff2c6; box-shadow: inset 0 1px 0 rgba(255, 232, 168, 0.28); }
.branch-diamond { font-size: 11px; color: var(--sect-accent); flex-shrink: 0; }
.branch-title { font-size: 13px; font-weight: 700; }

.kit-section { display: flex; flex-direction: column; gap: 5px; }
.sub-lbl { font-size: 11.5px; color: var(--sect-muted); font-weight: 700; letter-spacing: 0.02em; }
.kit-list { display: flex; flex-direction: column; gap: 5px; }
.kit-item { display: flex; align-items: center; gap: 8px; padding: 4px 8px; min-height: 36px; border-radius: 4px; border: 1px solid var(--sect-border-soft); background: rgba(16, 20, 24, 0.48); color: var(--sect-text); text-align: left; cursor: pointer; transition: border-color 140ms ease, background-color 140ms ease; }
.kit-item:hover { border-color: var(--sect-border); }
.kit-item.is-selected { border-color: var(--sect-border); background: var(--sect-badge-bg); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14); }
.kit-book-tile { width: 32px; height: 32px; flex-shrink: 0; }
.kit-book-slot { padding: 2px; }
.kit-book-slot :deep(.wx-slot__img) { width: 82%; height: 82%; object-fit: cover; border-radius: 3px; }
.kit-copy { flex: 1 1 auto; min-width: 0; font-size: 12.5px; line-height: 1.25; }
.kit-copy strong { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.picked-tag { padding: 1px 7px; border-radius: 999px; border: 1px solid var(--sect-border); color: var(--sect-badge-text); font-size: 10px; font-weight: 700; white-space: nowrap; flex-shrink: 0; }

.enroll-footer { margin-top: auto; padding-top: 7px; border-top: 1px solid var(--sect-border-soft); display: flex; flex-direction: column; align-items: center; gap: 6px; }
.warn-pill { font-size: 11px; color: #f38b78; font-weight: 700; text-align: center; line-height: 1.3; cursor: help; }
.enroll-hint, .joined-note { margin: 0; font-size: 11px; color: var(--sect-muted); text-align: center; line-height: 1.35; }
.warn-line { margin: 0; font-size: 11px; color: #f38b78; font-weight: 700; text-align: center; }

.sect-cta-btn {
  width: 100%; min-height: 36px; padding: 6px 20px; border-radius: 3px;
  clip-path: polygon(11px 0, calc(100% - 11px) 0, 100% 50%, calc(100% - 11px) 100%, 11px 100%, 0 50%);
  font-family: var(--pc-font-body, 'PC Paper Serif', serif); font-size: 13.5px; font-weight: 700; cursor: pointer;
  transition: transform 120ms ease, opacity 140ms ease, border-color 140ms ease;
}
.sect-cta-btn.is-gold { border: 1.5px solid #f0c766; background: linear-gradient(180deg, #ecd084 0%, #c6943a 58%, #986b1d 100%); color: #1f1305; box-shadow: inset 0 1px 0 rgba(255, 248, 220, 0.65); }
.sect-cta-btn.is-silver { border: 1.5px solid #dce5ee; background: linear-gradient(180deg, #f1f5f8 0%, #c4ced8 58%, #98a6b4 100%); color: #141b24; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72); }
.sect-cta-btn:not(:disabled):hover { transform: translateY(-1px); }
.sect-cta-btn:disabled { opacity: 0.76; cursor: not-allowed; border: 1px solid rgba(206, 166, 94, 0.56); background: linear-gradient(180deg, rgba(84, 64, 34, 0.88), rgba(46, 35, 19, 0.94)); color: #ead8ae; }
.sect-cta-btn.is-silver:disabled { border-color: rgba(182, 196, 212, 0.56); background: linear-gradient(180deg, rgba(64, 76, 88, 0.88), rgba(36, 44, 53, 0.94)); color: #dce5ef; }
</style>
