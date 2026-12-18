<script setup lang="ts">
// Paginated 3x3 Cao Vo Achievements tab: claimable-first sorting, zero scroll, clean bottom pager.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import type { WuxiaRewardBundle } from '@/core/contracts/wuxiaContent'
import type { M5ActionCommand, M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import { buildQuestRewardSlots, type RewardSlotEntry } from '@/ui/wuxiaRewardSlots'

const ACHIEVEMENTS_PER_PAGE = 9

interface Props {
  m5Snapshot: M5UiSnapshot
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M5ActionCommand): void }>()
const { t, te } = useI18n()

function tr(key: string, fallback: string, params?: Record<string, string | number>): string {
  if (te(key)) return params ? t(key, params) : t(key)
  if (!params) return fallback
  return Object.entries(params).reduce(
    (acc, [k, v]) => acc.replaceAll(`{${k}}`, String(v)),
    fallback,
  )
}

const pageIndex = ref(0)

const claimLabel = computed(() => t('jianghu.quests.claimBtn'))
const claimedLabel = computed(() => tr('jianghu.achievements.claimedTag', 'Đã Nhận'))
const lockedLabel = computed(() => tr('jianghu.achievements.lockedBtn', 'Chưa Đạt'))
const prevGlyph = '\u2039'
const nextGlyph = '\u203A'
const prevPageAriaLabel = computed(() => tr('equipment.bagUi.pagePrev', 'Trang Trước'))
const nextPageAriaLabel = computed(() => tr('equipment.bagUi.pageNext', 'Trang Sau'))

const sortedAchievements = computed(() => {
  const ready: typeof props.m5Snapshot.achievements[number][] = []
  const inProgress: typeof props.m5Snapshot.achievements[number][] = []
  const claimed: typeof props.m5Snapshot.achievements[number][] = []
  for (const ach of props.m5Snapshot.achievements) {
    if (ach.unlocked && !ach.claimed) ready.push(ach)
    else if (ach.claimed) claimed.push(ach)
    else inProgress.push(ach)
  }
  return [...ready, ...inProgress, ...claimed]
})

const pageCount = computed(() =>
  Math.max(1, Math.ceil(sortedAchievements.value.length / ACHIEVEMENTS_PER_PAGE)),
)

watch(pageCount, (count) => {
  if (pageIndex.value >= count) {
    pageIndex.value = Math.max(0, count - 1)
  }
})

const pagedAchievements = computed(() => {
  const start = pageIndex.value * ACHIEVEMENTS_PER_PAGE
  return sortedAchievements.value.slice(start, start + ACHIEVEMENTS_PER_PAGE)
})

function progressPct(progress: number, target: number): number {
  return Math.max(0, Math.min(100, Math.round((Math.min(progress, target) / Math.max(1, target)) * 100)))
}

function resolveRewardSlots(rewards: WuxiaRewardBundle): readonly RewardSlotEntry[] {
  return buildQuestRewardSlots(rewards, (k, p) => t(k, p ?? {}), te)
}
</script>

<template>
  <section class="ach-tab" data-testid="achievements-tab-panel">
    <div class="ach-grid" data-testid="achievements-page-grid">
      <WuxiaCard
        v-for="ach in pagedAchievements"
        :key="ach.achievementId"
        class="ach-card"
        :class="{
          'is-ready': ach.unlocked && !ach.claimed,
          'is-claimed': ach.claimed,
        }"
        :data-testid="`achievement-card-${ach.achievementId}`"
      >
        <div class="ach-head">
          <div class="title-col">
            <strong class="ach-name">{{ t(ach.nameKey) }}</strong>
            <span class="cat-pill">{{ t(`jianghu.achievements.categories.${ach.category}`) }}</span>
          </div>
          <span class="progress-num">{{ Math.min(ach.progress, ach.targetCount) }} / {{ ach.targetCount }}</span>
        </div>

        <p class="desc">{{ t(ach.descriptionKey) }}</p>

        <div class="ach-bar">
          <span class="ach-fill" :style="{ width: `${progressPct(ach.progress, ach.targetCount)}%` }" />
        </div>

        <div class="ach-footer">
          <div class="reward-slots">
            <SlotView
              v-for="slot in resolveRewardSlots(ach.rewards)"
              :key="slot.key"
              variant="item"
              size="sm"
              :icon="slot.icon"
              :rarity="slot.rarity"
              :count="slot.count"
              :label="slot.label"
              :description="slot.description"
            />
          </div>

          <span
            v-if="ach.claimed"
            class="ach-state-pill is-claimed"
            :data-testid="`ach-status-${ach.achievementId}`"
          >
            {{ claimedLabel }}
          </span>
          <button
            v-else-if="ach.unlocked"
            type="button"
            class="ach-state-pill is-ready-claim"
            :data-testid="`btn-achievement-claim-${ach.achievementId}`"
            @click="emit('action', { kind: 'achievement_claim', achievementId: ach.achievementId })"
          >
            {{ claimLabel }}
          </button>
          <span
            v-else
            class="ach-state-pill is-locked"
            :data-testid="`ach-status-${ach.achievementId}`"
          >
            {{ lockedLabel }}
          </span>
        </div>
      </WuxiaCard>
    </div>

    <div class="ach-pager" data-testid="ach-bottom-pager">
      <button
        type="button"
        class="ach-page-btn"
        data-testid="ach-page-prev"
        :disabled="pageIndex <= 0"
        :aria-label="prevPageAriaLabel"
        @click="pageIndex = Math.max(0, pageIndex - 1)"
      >
        {{ prevGlyph }}
      </button>
      <span class="ach-page-label" data-testid="ach-page-label">
        {{ pageIndex + 1 }}/{{ pageCount }}
      </span>
      <button
        type="button"
        class="ach-page-btn"
        data-testid="ach-page-next"
        :disabled="pageIndex >= pageCount - 1"
        :aria-label="nextPageAriaLabel"
        @click="pageIndex = Math.min(pageCount - 1, pageIndex + 1)"
      >
        {{ nextGlyph }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.ach-tab { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 6px; }
.cat-pill { padding: 1px 6px; border-radius: 999px; border: 1px solid rgba(178, 138, 67, 0.48); color: #f8dfa2; font-size: 9.5px; font-weight: 700; white-space: nowrap; }
.ach-grid { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: repeat(3, minmax(0, 1fr)); gap: 7px; }
.ach-card.wx-card { height: 100%; min-height: 0; display: flex; flex-direction: column; gap: 4px; padding: 15px 17px 15px; }
.ach-card.is-ready { border-color: #f0c45a; box-shadow: inset 0 0 12px rgba(235, 188, 86, 0.14); }
.ach-card.is-claimed { opacity: 0.8; }
.ach-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 6px; }
.title-col { min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.ach-name { font-size: 12.5px; color: #ffe39c; line-height: 1.2; }
.progress-num { flex: 0 0 auto; font-size: 10.5px; color: #e2d4b4; font-variant-numeric: tabular-nums; font-weight: 700; }
.desc { margin: 0; font-size: 11px; line-height: 1.3; color: #d7c7a7; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.ach-bar { margin-top: auto; height: 5px; border-radius: 999px; background: rgba(14, 20, 17, 0.92); border: 1px solid rgba(196, 156, 82, 0.34); overflow: hidden; flex: 0 0 auto; }
.ach-fill { display: block; height: 100%; background: linear-gradient(90deg, #4b9c79, #e8be59); }
.ach-footer { margin-top: 2px; padding-top: 2px; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.reward-slots { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.reward-slots :deep(.wx-slot) { width: 32px; height: 32px; }
.ach-state-pill { flex: 0 0 auto; padding: 3px 9px; border-radius: 999px; border: 1px solid rgba(178, 138, 67, 0.45); font: 700 10.5px/1.2 var(--hk-font-ui); white-space: nowrap; }
.ach-state-pill.is-locked { background: rgba(20, 26, 22, 0.85); color: #b7a889; }
.ach-state-pill.is-ready-claim { border-color: #f4cd68; background: linear-gradient(180deg, #ecd082 0%, #c89636 100%); color: #2b1806; font-weight: 800; cursor: pointer; transition: filter 120ms ease; }
.ach-state-pill.is-ready-claim:hover { filter: brightness(1.08); }
.ach-state-pill.is-claimed { border-color: #3fa68b; background: rgba(63, 166, 139, 0.16); color: #7ce2c5; }
.ach-pager { flex: 0 0 auto; height: 28px; display: flex; align-items: center; justify-content: center; gap: 6px; }
.ach-page-btn { width: 24px; height: 24px; padding: 0; border-radius: 4px; border: 1px solid rgba(196, 156, 78, 0.72); background: rgba(22, 28, 24, 0.94); color: #f6e6be; font-size: 14px; font-weight: 700; line-height: 1; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.ach-page-btn:hover:not(:disabled) { border-color: #e6be6a; background: rgba(42, 50, 44, 0.95); color: #fff2ce; }
.ach-page-btn:disabled { opacity: 0.56; color: rgba(239, 224, 184, 0.42); cursor: not-allowed; }
.ach-page-label { min-width: 40px; height: 24px; padding: 0 8px; border-radius: 4px; border: 1px solid rgba(178, 138, 67, 0.58); background: rgba(22, 28, 24, 0.92); line-height: 1; text-align: center; display: inline-flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; color: #f6dc93; font-variant-numeric: tabular-nums; }
</style>
