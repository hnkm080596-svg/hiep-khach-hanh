<script setup lang="ts">
// Tab 1 (Gioi Thieu) of 2-Tab Sect Panel: 5-sect medallion bar & bespoke atmospheric per-sect showcase.
import { computed, onActivated, onBeforeUnmount, onDeactivated, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTooltip } from '@/composables/useTooltip'
import type { SectPanelAction } from '@/components/world/dispatchM3Action'
import { resolveZoneTitleKey } from '@/components/world/worldZoneTitles'
import type { SectSlice } from '@/core/contracts/sect'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { SectUiSnapshot } from '@/core/orchestration/SessionM3Actions'
import type { WeaponMasteryKey } from '@/core/stats/CompactRealmCaps'
import { resolveWeaponProjection } from '@/ui/wuxiaCalligraphyProjection'
import SectBackdropStage from './SectBackdropStage.vue'
import SectEnrollmentAside from './SectEnrollmentAside.vue'
import SectIconGlyph from './SectIconGlyph.vue'
import SectIntroMedallionBar from './SectIntroMedallionBar.vue'
import SectMartialPathsPreview from './SectMartialPathsPreview.vue'
import SectMotifOrnament from './SectMotifOrnament.vue'
import SectOrnateFrame from './SectOrnateFrame.vue'
import {
  getSectPresentationTheme,
  resolveSectIdByHqZone,
  resolveSectStarterKitWeaponBranch,
} from './sectPresentationThemes'

type SectSummaryMeta = SectUiSnapshot['availableSects'][number]

interface Props {
  sectSlice: SectSlice
  availableSects: readonly SectSummaryMeta[]
  currentZoneId?: string
  guidedZoneId?: string | null
  nowMs?: number
  v3Contracts?: V3OwnerUiContractsBundle | null
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'action', payload: SectPanelAction): void
  (e: 'guideZone', zoneId: string, npcId?: string | null): void
}>()

const { t, te, locale } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()
const branchSelection = reactive<Record<string, string>>({})
const starterKitSelection = reactive<Record<string, string>>({})

function isSectLocked(sect: SectSummaryMeta): boolean {
  return sect.availability === 'locked_coming_soon'
}

function resolveFirstOpenSectId(): string {
  return (
    props.availableSects.find((s) => !isSectLocked(s))?.sectId ??
    props.availableSects[0]?.sectId ??
    'thieu_lam'
  )
}

function resolveInitialSelectedSectId(): string {
  const fromZone = resolveSectIdByHqZone(props.currentZoneId)
  if (fromZone) {
    const matched = props.availableSects.find((s) => s.sectId === fromZone && !isSectLocked(s))
    if (matched) return matched.sectId
  }
  const active = props.sectSlice.activeSectId
  if (active) {
    const matched = props.availableSects.find((s) => s.sectId === active && !isSectLocked(s))
    if (matched) return matched.sectId
  }
  return resolveFirstOpenSectId()
}

const selectedSectId = ref<string>(resolveInitialSelectedSectId())

watch(
  () => props.currentZoneId,
  (zoneId) => {
    const matchedId = resolveSectIdByHqZone(zoneId)
    if (!matchedId) return
    const matched = props.availableSects.find((s) => s.sectId === matchedId && !isSectLocked(s))
    if (matched) selectedSectId.value = matched.sectId
  },
)

onActivated(() => {
  const matchedId = resolveSectIdByHqZone(props.currentZoneId)
  if (!matchedId) return
  const matched = props.availableSects.find((s) => s.sectId === matchedId && !isSectLocked(s))
  if (matched) selectedSectId.value = matched.sectId
})

const selectedSect = computed<SectSummaryMeta | null>(
  () =>
    props.availableSects.find((s) => s.sectId === selectedSectId.value && !isSectLocked(s)) ??
    props.availableSects.find((s) => !isSectLocked(s)) ??
    props.availableSects[0] ??
    null,
)

function selectSect(sect: SectSummaryMeta): void {
  if (isSectLocked(sect)) return
  selectedSectId.value = sect.sectId
}

const selectedTheme = computed(() => getSectPresentationTheme(selectedSect.value?.sectId))
const activeSectId = computed(() => props.sectSlice.activeSectId)
const isSymmetricalAltar = computed(() => selectedTheme.value.layoutMode === 'altar_symmetrical')

function getUniqueBranches(sect: SectSummaryMeta): readonly string[] {
  const seen = new Set<string>()
  for (const rank of sect.ranksAndDuties) {
    if (rank.branch) seen.add(rank.branch)
  }
  return [...seen]
}

function getSelectedBranch(sect: SectSummaryMeta): string | undefined {
  const branches = getUniqueBranches(sect)
  if (branches.length === 0) return undefined
  const picked = branchSelection[sect.sectId]
  return picked && branches.includes(picked) ? picked : branches[0]
}

function getSelectedStarterBox(sect: SectSummaryMeta): string | undefined {
  const boxes = sect.content?.combatBoxes ?? []
  if (boxes.length === 0) return undefined
  const picked = starterKitSelection[sect.sectId]
  return picked && boxes.some((b) => b.id === picked) ? picked : boxes[0]!.id
}

const preferredWeaponBranch = computed(() =>
  selectedSect.value ? resolveSectStarterKitWeaponBranch(getSelectedStarterBox(selectedSect.value)) : null,
)

function formatZoneTitle(zoneId: string): string {
  const key = resolveZoneTitleKey(zoneId)
  return key && te(key) ? t(key) : zoneId
}

function formatNpcName(nameKey: string): string {
  return te(nameKey) ? t(nameKey) : nameKey
}

function formatWeaponLabel(wp: WeaponMasteryKey): string {
  if (locale.value === 'vi') return resolveWeaponProjection(wp).word
  return t(`v3.weapons.${wp}`)
}

function showHqTooltip(ev: MouseEvent | FocusEvent): void {
  const el = ev.currentTarget as HTMLElement | null
  const theme = selectedTheme.value
  const atHere = props.currentZoneId === theme.hqZoneId
  showTooltip(el, {
    title: `${t('sects.hqLocationLabel')}: ${formatZoneTitle(theme.hqZoneId)}`,
    badge: atHere ? t('sects.alreadyAtSectHint') : undefined,
    description: `${t('sects.envoyLabel')}: ${formatNpcName(theme.envoyNameKey)}`,
  })
}

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <section class="intro-wrap" data-testid="sect-enroll-view">
    <SectIntroMedallionBar
      :available-sects="availableSects"
      :selected-sect-id="selectedSect?.sectId"
      @select="selectSect"
    />

    <div
      v-if="selectedSect"
      class="intro-stage"
      :data-sect-theme="selectedSect.sectId"
      :data-sect-layout="selectedTheme.layoutMode"
      :style="selectedTheme.cssVars"
      data-testid="sect-intro-showcase"
    >
      <SectBackdropStage
        :backdrop-image-url="selectedTheme.backdropImageUrl"
        :motion-style="selectedTheme.backdropMotion"
        :veil-css="selectedTheme.backdropVeil"
        :backdrop-opacity="selectedTheme.backdropOpacity"
        :backdrop-blur-px="selectedTheme.backdropBlurPx"
      />

      <article class="dossier-card">
        <SectOrnateFrame
          :variant="selectedTheme.frameVariant"
          :compact="!isSymmetricalAltar"
          class="dossier-frame"
        >
          <template v-if="isSymmetricalAltar">
            <div class="altar-dossier-main">
              <header class="altar-dossier-head">
                <div v-if="selectedTheme.emblemImageUrl" class="altar-emblem-ring">
                  <img
                    :src="selectedTheme.emblemImageUrl"
                    :alt="t(`sects.${selectedSect.sectId}.name`)"
                    class="altar-emblem-img"
                  />
                </div>
                <SectMotifOrnament v-else :motif="selectedTheme.motif" :size="48" active bare />
                <h3
                  class="dossier-name"
                  :class="selectedTheme.titleFontStyle === 'italic_serif' ? 'is-italic-serif' : 'is-callig'"
                >
                  {{ t(`sects.${selectedSect.sectId}.name`) }}
                </h3>
                <div class="altar-badge-row">
                  <span class="concept-tag">{{ t(`sects.${selectedSect.sectId}.conceptBadge`) }}</span>
                  <SectIconGlyph
                    kind="seal"
                    :variant="selectedTheme.natureSealVariant"
                    :label="selectedTheme.natureSealChar"
                  />
                </div>
              </header>
              <div class="altar-weapon-row">
                <template v-for="(wp, wIdx) in selectedTheme.weapons" :key="wp">
                  <span v-if="wIdx > 0" class="weapon-dot" aria-hidden="true">&#8226;</span>
                  <span class="weapon-pill">{{ formatWeaponLabel(wp) }}</span>
                </template>
              </div>
              <p class="lore-copy is-centered">
                {{ t(`sects.${selectedSect.sectId}.lore`) }}
              </p>
            </div>
          </template>

          <template v-else>
            <header class="asym-dossier-head">
              <SectMotifOrnament :motif="selectedTheme.motif" :size="36" active />
              <h3
                class="dossier-name"
                :class="selectedTheme.titleFontStyle === 'italic_serif' ? 'is-italic-serif' : 'is-callig'"
              >
                {{ t(`sects.${selectedSect.sectId}.name`) }}
              </h3>
            </header>
            <div class="asym-badge-row">
              <span class="concept-tag">{{ t(`sects.${selectedSect.sectId}.conceptBadge`) }}</span>
              <SectIconGlyph
                kind="seal"
                :variant="selectedTheme.natureSealVariant"
                :label="selectedTheme.natureSealChar"
              />
              <span class="weapon-pill">
                <template v-for="(wp, wIdx) in selectedTheme.weapons" :key="wp">
                  <template v-if="wIdx > 0"> &middot; </template>
                  {{ formatWeaponLabel(wp) }}
                </template>
              </span>
            </div>
            <p class="lore-copy">
              {{ t(`sects.${selectedSect.sectId}.lore`) }}
            </p>
          </template>

          <SectMartialPathsPreview
            :sect-id="selectedSect.sectId"
            :preferred-branch="preferredWeaponBranch"
          />

          <footer
            class="dossier-gate-footer"
            :class="{ 'is-centered': isSymmetricalAltar }"
            role="button"
            tabindex="0"
            data-testid="btn-sect-guide-hq"
            @click="emit('guideZone', selectedTheme.hqZoneId)"
            @keydown.enter.prevent="emit('guideZone', selectedTheme.hqZoneId)"
            @mouseenter="showHqTooltip($event)"
            @focus="showHqTooltip($event)"
            @mouseleave="hideTooltip"
            @blur="hideTooltip"
          >
            <span>{{ formatZoneTitle(selectedTheme.hqZoneId) }} &middot; {{ formatNpcName(selectedTheme.envoyNameKey) }}</span>
            <span v-if="currentZoneId === selectedTheme.hqZoneId" class="here-dot" aria-hidden="true">&#9679;</span>
          </footer>
        </SectOrnateFrame>
      </article>

      <SectEnrollmentAside
        :sect="selectedSect"
        :active-sect-id="activeSectId"
        :rejoin-cooldown-until-ms="sectSlice.rejoinCooldownUntilMs"
        :now-ms="nowMs ?? v3Contracts?.generatedAtMs"
        :current-zone-id="currentZoneId"
        :branches="getUniqueBranches(selectedSect)"
        :selected-branch="getSelectedBranch(selectedSect)"
        :selected-starter-box="getSelectedStarterBox(selectedSect)"
        :frame-variant="selectedTheme.frameVariant"
        :compact="!isSymmetricalAltar"
        @select-branch="(b) => (branchSelection[selectedSect!.sectId] = b)"
        @select-starter-box="(boxId) => (starterKitSelection[selectedSect!.sectId] = boxId)"
        @action="emit('action', $event)"
      />
    </div>
  </section>
</template>

<style scoped>
.intro-wrap { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 8px; }
.intro-stage {
  position: relative; overflow: hidden; flex: 1 1 auto; min-height: 0;
  display: grid; grid-template-columns: 1.05fr 1fr; gap: 12px; padding: 14px 16px;
  border-radius: 6px; border: 1.5px solid var(--sect-border); background: var(--sect-stage-bg);
  box-shadow: inset 0 0 28px rgba(0, 0, 0, 0.36);
}
.dossier-card { position: relative; z-index: 1; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.dossier-frame { flex: 1 1 auto; }

.intro-stage[data-sect-layout='altar_symmetrical'] { grid-template-columns: 1fr 0.66fr 1fr; gap: 12px; padding: 14px 16px; align-items: stretch; }
.intro-stage[data-sect-layout='altar_symmetrical'] .dossier-card { grid-column: 1; }
.intro-stage[data-sect-layout='altar_symmetrical'] :deep(.discipline-card) { grid-column: 3; }

.intro-stage[data-sect-layout='taiji_dual_polarity'] {
  grid-template-columns: 0.94fr 0.22fr 0.84fr; grid-template-rows: auto 1fr; gap: 10px 12px; padding: 15px 17px; align-items: start;
}
.intro-stage[data-sect-layout='taiji_dual_polarity'] .dossier-card {
  grid-column: 1; grid-row: 1 / span 2; --sect-card-bg: var(--sect-intro-dossier-bg, rgba(15, 20, 27, 0.68));
}
.intro-stage[data-sect-layout='taiji_dual_polarity'] :deep(.discipline-card) { grid-column: 3; grid-row: 1 / span 2; align-self: end; }

.altar-dossier-main { margin: auto 0; display: flex; flex-direction: column; align-items: center; gap: 8px; }
.altar-dossier-head { display: flex; flex-direction: column; align-items: center; gap: 5px; text-align: center; }
.altar-emblem-ring { display: grid; place-items: center; width: 66px; height: 66px; border-radius: 50%; background: radial-gradient(circle, rgba(235, 178, 68, 0.24) 0%, rgba(160, 96, 20, 0.06) 62%, rgba(0, 0, 0, 0) 78%); }
.altar-emblem-img { width: 58px; height: 58px; object-fit: contain; }
.altar-badge-row { display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
.altar-weapon-row { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.weapon-dot { color: var(--sect-accent); font-size: 12px; opacity: 0.82; }
.asym-dossier-head { display: flex; align-items: center; gap: 9px; }
.asym-badge-row { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; }

.dossier-name { margin: 0; font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', serif); font-size: 36px; font-weight: 400; line-height: 1.15; color: var(--sect-accent-strong); }
.dossier-name.is-callig { background: var(--sect-callig-bg); -webkit-background-clip: text; background-clip: text; color: transparent; }
.dossier-name.is-italic-serif { font-family: var(--pc-font-body, 'PC Paper Serif', serif); font-style: italic; font-weight: 700; font-size: 29px; letter-spacing: 0.01em; background: var(--sect-intro-callig-bg, linear-gradient(180deg, #ffffff 0%, #dde6ef 62%, #a8b7c6 100%)); -webkit-background-clip: text; background-clip: text; color: transparent; }
.concept-tag { display: inline-flex; align-items: center; padding: 3px 11px; border-radius: 999px; border: 1px solid var(--sect-border-soft); background: rgba(14, 17, 21, 0.74); color: var(--sect-text); font-size: 11px; font-weight: 700; }
.weapon-pill { display: inline-flex; align-items: center; padding: 3px 12px; line-height: 1.3; border-radius: 999px; border: 1px solid var(--sect-border-soft); background: rgba(12, 14, 18, 0.68); color: var(--sect-text); font-size: 11.5px; font-weight: 700; }
.lore-copy { margin: 3px 0 0; font-size: 12px; line-height: 1.54; color: var(--sect-text); opacity: 0.94; }
.lore-copy.is-centered { text-align: center; margin-top: 4px; }
.dossier-gate-footer { margin-top: auto; padding-top: 8px; border-top: 1px solid var(--sect-border-soft); display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--sect-muted); cursor: help; }
.dossier-gate-footer.is-centered { justify-content: center; text-align: center; }
.here-dot { color: #6ce3b8; font-size: 9px; }

@media (max-width: 820px) {
  .intro-stage[data-sect-layout='altar_symmetrical'], .intro-stage[data-sect-layout='taiji_dual_polarity'] { grid-template-columns: 1fr; grid-template-rows: auto; }
  .intro-stage[data-sect-layout='altar_symmetrical'] .dossier-card,
  .intro-stage[data-sect-layout='altar_symmetrical'] :deep(.discipline-card),
  .intro-stage[data-sect-layout='taiji_dual_polarity'] .dossier-card,
  .intro-stage[data-sect-layout='taiji_dual_polarity'] :deep(.discipline-card) { grid-column: 1; grid-row: auto; }
}
</style>
