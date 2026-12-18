<script setup lang="ts">
// Focused Titles tab displaying ONLY unlocked titles (zero spoiler list of locked titles).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import type { M5ActionCommand, M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import { wuxiaIconUrl } from '@/ui/wuxiaChrome'

interface Props {
  m5Snapshot: M5UiSnapshot
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M5ActionCommand): void }>()
const { t, te } = useI18n()

const titleSealIcon = wuxiaIconUrl('realm')
const unlockedTitles = computed(() => props.m5Snapshot.wuxiaContent.unlockedTitleIds)
const equippedTitleId = computed(() => props.m5Snapshot.wuxiaContent.equippedTitleId)

function tr(key: string, fallback: string, params?: Record<string, string | number>): string {
  if (te(key)) return params ? t(key, params) : t(key)
  if (!params) return fallback
  return Object.entries(params).reduce(
    (acc, [k, v]) => acc.replaceAll(`{${k}}`, String(v)),
    fallback,
  )
}

function formatTitleName(titleId: string): string {
  const key = `titles.${titleId}.name`
  return te(key) ? t(key) : titleId
}

const unlockedSummaryText = computed(() =>
  tr('jianghu.titles.unlockedSummary', 'Đã mở khóa: {count} Danh Hiệu', {
    count: unlockedTitles.value.length,
  }),
)
const equipBtnLabel = computed(() => tr('jianghu.titles.equipBtn', 'Đeo Danh Hiệu'))
const equippedTagLabel = computed(() => tr('jianghu.titles.equippedTag', 'Đang Đeo'))
const emptyTitleText = computed(() =>
  tr('jianghu.titles.emptyTitle', 'Chưa Mở Khóa Danh Hiệu'),
)
</script>

<template>
  <section class="titles-tab" data-testid="titles-tab-panel">
    <WuxiaCard class="titles-header-card">
      <div class="titles-header-row">
        <div class="titles-equipped-info">
          <span class="meta">
            {{ t('jianghu.achievements.equippedTitleLabel') }}:
            <strong class="gold-text" data-testid="titles-equipped-name">
              {{ equippedTitleId ? formatTitleName(equippedTitleId) : t('jianghu.achievements.noTitleEquipped') }}
            </strong>
          </span>
        </div>

        <div class="titles-header-actions">
          <span class="count-pill" data-testid="titles-unlocked-count">{{ unlockedSummaryText }}</span>
          <WuxiaButton
            v-if="equippedTitleId"
            variant="secondary"
            size="sm"
            data-testid="btn-unequip-title"
            @click="emit('action', { kind: 'title_equip', titleId: null })"
          >
            {{ t('jianghu.achievements.unequipTitleBtn') }}
          </WuxiaButton>
        </div>
      </div>
    </WuxiaCard>

    <div v-if="unlockedTitles.length > 0" class="titles-grid" data-testid="titles-unlocked-grid">
      <WuxiaCard
        v-for="titleId in unlockedTitles"
        :key="titleId"
        class="title-card"
        :class="{ 'is-equipped': equippedTitleId === titleId }"
        :data-testid="`title-card-${titleId}`"
      >
        <div class="title-card-head">
          <img class="title-seal-icon" :src="titleSealIcon" alt="" aria-hidden="true" />
          <div class="title-card-copy">
            <strong class="title-card-name">{{ formatTitleName(titleId) }}</strong>
            <span v-if="equippedTitleId === titleId" class="title-active-tag">
              {{ equippedTagLabel }}
            </span>
          </div>
        </div>

        <div class="title-card-footer">
          <WuxiaActionButton
            :filter-art="false"
            :gold="equippedTitleId !== titleId"
            :disabled="equippedTitleId === titleId"
            :data-testid="`btn-equip-title-${titleId}`"
            @click="emit('action', { kind: 'title_equip', titleId })"
          >
            {{ equippedTitleId === titleId ? equippedTagLabel : equipBtnLabel }}
          </WuxiaActionButton>
        </div>
      </WuxiaCard>
    </div>

    <WuxiaCard v-else class="titles-empty-card" data-testid="titles-empty-state">
      <div class="titles-empty-inner">
        <img class="titles-empty-seal" :src="titleSealIcon" alt="" aria-hidden="true" />
        <strong class="titles-empty-title">{{ emptyTitleText }}</strong>
        <p class="titles-empty-desc">{{ t('jianghu.achievements.noTitlesUnlockedHint') }}</p>
      </div>
    </WuxiaCard>
  </section>
</template>

<style scoped>
.titles-tab {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.titles-header-card.wx-card {
  flex: 0 0 auto;
  min-height: 44px;
  padding: 14px 18px;
}
.titles-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.titles-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.meta {
  font-size: 12.5px;
  color: #d7c7a7;
}
.gold-text {
  color: #ffe39c;
}
.count-pill {
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid rgba(178, 138, 67, 0.52);
  background: rgba(20, 26, 21, 0.85);
  color: #f6dc93;
  font-size: 11px;
  font-weight: 700;
}
.titles-grid {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-auto-rows: max-content;
  gap: 8px;
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.titles-grid::-webkit-scrollbar {
  display: none;
}
.title-card.wx-card {
  min-height: 92px;
  padding: 15px 17px 15px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
}
.title-card.is-equipped {
  border-color: #f0c45a;
  box-shadow: inset 0 0 12px rgba(235, 188, 86, 0.16);
}
.title-card-head {
  display: flex;
  align-items: center;
  gap: 9px;
}
.title-seal-icon {
  width: 28px;
  height: 28px;
  flex: none;
  object-fit: contain;
}
.title-card-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.title-card-name {
  font-size: 13.5px;
  color: #ffe39c;
  line-height: 1.3;
}
.title-active-tag {
  width: fit-content;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid #3fa68b;
  background: rgba(63, 166, 139, 0.18);
  color: #8eead0;
  font-size: 10px;
  font-weight: 700;
}
.title-card-footer {
  display: flex;
  justify-content: flex-end;
}
.titles-empty-card.wx-card {
  flex: 1 1 auto;
  min-height: 180px;
  display: grid;
  place-items: center;
  padding: 28px 20px;
}
.titles-empty-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  text-align: center;
  max-width: 420px;
}
.titles-empty-seal {
  width: 36px;
  height: 36px;
  opacity: 0.72;
  object-fit: contain;
}
.titles-empty-title {
  font-size: 15px;
  color: #ffe39c;
}
.titles-empty-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.48;
  color: #cbbba0;
}
</style>
