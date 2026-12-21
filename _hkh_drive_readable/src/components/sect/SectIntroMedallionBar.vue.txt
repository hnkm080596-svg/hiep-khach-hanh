<script setup lang="ts">
// Top 5-sect medallion selector strip for SectIntroTab (Rule A13 pure).
import { useI18n } from 'vue-i18n'
import type { SectUiSnapshot } from '@/core/orchestration/SessionM3Actions'
import SectMotifOrnament from './SectMotifOrnament.vue'
import { getSectPresentationTheme } from './sectPresentationThemes'

type SectSummaryMeta = SectUiSnapshot['availableSects'][number]

defineProps<{
  availableSects: readonly SectSummaryMeta[]
  selectedSectId?: string | null
}>()

const emit = defineEmits<{ (e: 'select', sect: SectSummaryMeta): void }>()
const { t } = useI18n()

function isSectLocked(sect: SectSummaryMeta): boolean {
  return sect.availability === 'locked_coming_soon'
}
</script>

<template>
  <div class="medallion-bar" role="tablist">
    <button
      v-for="sect in availableSects"
      :key="sect.sectId"
      type="button"
      role="tab"
      class="medallion-btn"
      :class="{
        'is-selected': selectedSectId === sect.sectId,
        'is-coming-soon': isSectLocked(sect),
      }"
      :style="getSectPresentationTheme(sect.sectId).cssVars"
      :disabled="isSectLocked(sect)"
      :aria-disabled="isSectLocked(sect)"
      :aria-selected="selectedSectId === sect.sectId"
      :data-testid="`sect-card-${sect.sectId}`"
      @click="emit('select', sect)"
    >
      <img
        v-if="getSectPresentationTheme(sect.sectId).emblemImageUrl && !isSectLocked(sect)"
        :src="getSectPresentationTheme(sect.sectId).emblemImageUrl"
        alt=""
        aria-hidden="true"
        class="medallion-emblem-img"
      />
      <SectMotifOrnament
        v-else
        :motif="getSectPresentationTheme(sect.sectId).motif"
        :size="34"
        :active="selectedSectId === sect.sectId"
        :locked="isSectLocked(sect)"
      />
      <span class="medallion-copy">
        <strong class="medallion-name">{{ t(`sects.${sect.sectId}.name`) }}</strong>
        <span
          class="medallion-sub"
          :data-testid="isSectLocked(sect) ? `sect-coming-soon-${sect.sectId}` : undefined"
        >
          {{ isSectLocked(sect) ? t('sects.comingSoonBadge') : t(`sects.alignments.${sect.alignment}`) }}
        </span>
      </span>
      <span v-if="isSectLocked(sect)" class="medallion-lock" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor">
          <path d="M5 6V4.5a3 3 0 0 1 6 0V6h1a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 12 14H4a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 4 6h1Zm1.5 0h3V4.5a1.5 1.5 0 0 0-3 0V6Z" />
        </svg>
      </span>
    </button>
  </div>
</template>

<style scoped>
.medallion-bar { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; flex-shrink: 0; }
.medallion-btn {
  display: flex; align-items: center; gap: 8px; padding: 6px 10px; min-height: 48px; border-radius: 5px; text-align: left;
  border: 1px solid rgba(164, 152, 130, 0.34);
  background: linear-gradient(180deg, rgba(22, 26, 30, 0.88), rgba(14, 17, 21, 0.94));
  color: var(--sect-text); cursor: pointer;
  transition: border-color 140ms ease, transform 120ms ease, opacity 140ms ease;
}
.medallion-btn:not(:disabled):hover { border-color: var(--sect-border); transform: translateY(-1px); }
.medallion-btn.is-selected {
  border-color: var(--sect-border); background: var(--sect-card-bg);
  box-shadow: inset 0 1px 0 rgba(255, 240, 200, 0.22), 0 0 0 1px var(--sect-border), 0 6px 14px rgba(0, 0, 0, 0.38);
}
.medallion-btn.is-coming-soon, .medallion-btn:disabled {
  background: linear-gradient(180deg, rgba(28, 32, 38, 0.78), rgba(18, 21, 26, 0.88));
  border-color: rgba(142, 152, 166, 0.28); opacity: 0.72; cursor: not-allowed; box-shadow: none;
}
.medallion-btn.is-coming-soon .medallion-name, .medallion-btn:disabled .medallion-name { color: #aeb7c4; }
.medallion-btn.is-coming-soon .medallion-sub, .medallion-btn:disabled .medallion-sub { color: #848e9c; }
.medallion-lock { margin-left: auto; display: inline-flex; align-items: center; color: #8f98a6; flex-shrink: 0; }
.medallion-copy { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.medallion-emblem-img { width: 34px; height: 34px; object-fit: contain; flex-shrink: 0; }
.medallion-name { font-size: 12.5px; color: var(--sect-accent-strong); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.medallion-sub { font-size: 10.5px; color: var(--sect-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
