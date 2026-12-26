<script setup lang="ts">
// 2-Tab Martial Sect panel inside dark obsidian-gold modal shell (Tab 1 Gioi Thieu, Tab 2 Tong Mon).
// Rule A13 pure: zero concrete sectId equality branching or switch statements.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaHelpButton from '@/components/common/WuxiaHelpButton.vue'
import { watchSystemNotification } from '@/composables/useSystemNotification'
import type { WuxiaTooltipPayload } from '@/composables/useTooltip'
import type { SectPanelAction } from '@/components/world/dispatchM3Action'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { SectUiSnapshot } from '@/core/orchestration/SessionM3Actions'
import type { SectExitFormationId, SectExitTrialSnapshot } from '@/core/sect/SectExitTrialRuntime'
import SectIntroTab from './SectIntroTab.vue'
import SectSanctumTab from './SectSanctumTab.vue'

interface Props {
  sectSnapshot: SectUiSnapshot
  progression: ProgressionSlice
  currentZoneId?: string
  guidedZoneId?: string | null
  statusMessageKey?: string | null
  rejoinCooldownDays?: number
  nowMs?: number
  v3Contracts?: V3OwnerUiContractsBundle | null
  activeSectExitTrial?: SectExitTrialSnapshot | null
  helpTooltip?: WuxiaTooltipPayload | null
  closable?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  currentZoneId: undefined,
  guidedZoneId: null,
  statusMessageKey: null,
  rejoinCooldownDays: 7,
  nowMs: undefined,
  v3Contracts: null,
  activeSectExitTrial: null,
  helpTooltip: null,
  closable: false,
})

const emit = defineEmits<{
  (e: 'action', payload: SectPanelAction): void
  (e: 'guideZone', zoneId: string, npcId?: string | null): void
  (e: 'startSectExitTrial', formationId: SectExitFormationId): void
  (e: 'close'): void
}>()

const { t, te } = useI18n()

function tr(key: string): string {
  return te(key) ? t(key) : key
}

const activeSectId = computed(() => props.sectSnapshot.sect.activeSectId)
const activeTab = ref<'intro' | 'sanctum'>(activeSectId.value ? 'sanctum' : 'intro')

watch(activeSectId, (next, prev) => {
  if (next && !prev) {
    activeTab.value = 'sanctum'
  } else if (!next && activeTab.value === 'sanctum') {
    activeTab.value = 'intro'
  }
})

function openSanctumTab(): void {
  if (!activeSectId.value) return
  activeTab.value = 'sanctum'
}

watchSystemNotification(
  () => (props.statusMessageKey ? tr(props.statusMessageKey) : null),
  'info',
  'sect',
)
</script>

<template>
  <section class="sect-panel" data-testid="sect-panel">
    <header class="sect-top-bar">
      <nav class="sect-tab-row" role="tablist">
        <button
          type="button"
          role="tab"
          class="sect-tab-btn"
          :class="{ 'is-selected': activeTab === 'intro' }"
          :aria-selected="activeTab === 'intro'"
          data-testid="sect-tab-intro"
          @click="activeTab = 'intro'"
        >
          <span>{{ t('sects.tabs.intro') }}</span>
        </button>

        <button
          type="button"
          role="tab"
          class="sect-tab-btn"
          :class="{ 'is-selected': activeTab === 'sanctum', 'is-locked': !activeSectId }"
          :aria-selected="activeTab === 'sanctum'"
          :disabled="!activeSectId"
          :title="!activeSectId ? t('sects.tabs.sanctumLockedHint') : undefined"
          data-testid="sect-tab-sanctum"
          @click="openSanctumTab"
        >
          <span>
            {{
              activeSectId
                ? `${t('sects.tabs.sanctum')} \u00b7 ${t(`sects.${activeSectId}.name`)}`
                : t('sects.tabs.sanctum')
            }}
          </span>
          <svg
            v-if="!activeSectId"
            class="tab-lock-svg"
            viewBox="0 0 16 16"
            width="12"
            height="12"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M5 6V4.5a3 3 0 0 1 6 0V6h1a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 12 14H4a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 4 6h1Zm1.5 0h3V4.5a1.5 1.5 0 0 0-3 0V6Z" />
          </svg>
        </button>
      </nav>

      <div class="sect-top-actions">
        <span class="affiliation-pill" data-testid="sect-affiliation-pill">
          {{
            activeSectId
              ? t('sects.statusEnrolledBadge', { sect: t(`sects.${activeSectId}.name`) })
              : t('sects.statusSectlessBadge')
          }}
        </span>

        <WuxiaHelpButton
          v-if="helpTooltip"
          :tooltip="helpTooltip"
          variant="dark"
          test-id="m2-drawer-help-btn"
        />

        <button
          v-if="closable"
          type="button"
          class="sect-close-btn"
          :aria-label="t('hud.m2.close')"
          data-testid="m2-drawer-close-btn"
          @click="emit('close')"
        >
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <path
              d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
            />
          </svg>
        </button>
      </div>
    </header>

    <SectIntroTab
      v-if="activeTab === 'intro'"
      :sect-slice="sectSnapshot.sect"
      :available-sects="sectSnapshot.availableSects"
      :current-zone-id="currentZoneId"
      :guided-zone-id="guidedZoneId"
      :now-ms="nowMs ?? v3Contracts?.generatedAtMs"
      :v3-contracts="v3Contracts"
      @action="(payload) => emit('action', payload)"
      @guide-zone="(zoneId, npcId) => emit('guideZone', zoneId, npcId)"
    />

    <SectSanctumTab
      v-else-if="activeSectId"
      :sect-snapshot="sectSnapshot"
      :progression="progression"
      :rejoin-cooldown-days="rejoinCooldownDays"
      :v3-contracts="v3Contracts"
      :active-sect-exit-trial="activeSectExitTrial"
      @action="(payload) => emit('action', payload)"
      @guide-zone="(zoneId, npcId) => emit('guideZone', zoneId, npcId)"
      @start-sect-exit-trial="(formationId) => emit('startSectExitTrial', formationId)"
    />
  </section>
</template>

<style scoped>
.sect-panel {
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sect-top-bar {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 2px 6px 8px;
  border-bottom: 1px solid rgba(215, 158, 52, 0.34);
  flex-shrink: 0;
}

.sect-tab-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.sect-tab-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 18px;
  border-radius: 4px 4px 2px 2px;
  border: 1px solid rgba(196, 156, 82, 0.38);
  background: linear-gradient(180deg, rgba(28, 30, 34, 0.94), rgba(16, 18, 21, 0.98));
  color: #c8b68e;
  font-family: var(--pc-font-body, 'PC Paper Serif', serif);
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 140ms ease, color 140ms ease, opacity 140ms ease, transform 120ms ease;
}

.sect-tab-btn:not(:disabled):hover {
  border-color: rgba(232, 185, 90, 0.82);
  color: #faebbf;
}

.sect-tab-btn.is-selected {
  border-color: #f4d37b;
  background: linear-gradient(180deg, #efd084 0%, #c8963c 58%, #96681d 100%);
  color: #1f1404;
  text-shadow: 0 1px 0 rgba(255, 244, 206, 0.35);
  box-shadow:
    inset 0 1px 0 rgba(255, 250, 224, 0.72),
    inset 0 -1px 0 rgba(88, 56, 12, 0.65),
    0 2px 8px rgba(0, 0, 0, 0.45);
}

.sect-tab-btn.is-locked,
.sect-tab-btn:disabled {
  opacity: 0.56;
  cursor: not-allowed;
  border-color: rgba(142, 150, 162, 0.28);
  color: #9ba4b2;
}

.tab-lock-svg {
  opacity: 0.85;
  flex-shrink: 0;
}

.sect-top-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.affiliation-pill {
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(215, 158, 52, 0.62);
  background: linear-gradient(180deg, rgba(28, 22, 14, 0.94), rgba(16, 13, 9, 0.96));
  color: #f4da96;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
  box-shadow: inset 0 0 0 1px rgba(255, 224, 152, 0.14);
}

.sect-close-btn {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 4px;
  border: 1px solid rgba(215, 158, 52, 0.56);
  background: linear-gradient(180deg, rgba(32, 24, 15, 0.94), rgba(18, 13, 8, 0.98));
  color: #f0d28b;
  cursor: pointer;
  transition: border-color 140ms ease, color 140ms ease, transform 120ms ease;
}

.sect-close-btn:hover {
  border-color: #ffe298;
  color: #fff6d9;
  transform: scale(1.05);
}
</style>
