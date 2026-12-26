<script setup lang="ts">
// 3-column Giang Ho Chi scroll layout with slim Nhan Du & Anomaly strips and octagonal SlotView rewards.
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import WuxiaTabButton from '@/components/common/WuxiaTabButton.vue'
import { resolveZoneTitleKey } from '@/components/world/worldZoneTitles'
import { RANDOM_COMMON_DAILY_CAP, type WuxiaContentSlice, type WuxiaQuestDef } from '@/core/contracts/wuxiaContent'
import type { RealmId } from '@/core/foundation/realm'
import type { M5ActionCommand, M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import { buildQuestRewardSlots, type RewardSlotEntry } from '@/ui/wuxiaRewardSlots'
import DailyNhanDuBoard from './DailyNhanDuBoard.vue'
import RandomEncounterBanner from './RandomEncounterBanner.vue'

type ActiveQuestProgress = WuxiaContentSlice['activeQuests'][number]
type QuestFilterTab = 'all' | 'recurring_daily' | 'recurring_weekly' | 'random'

interface Props {
  m5Snapshot: M5UiSnapshot
  currentZoneId: string
  playerRealmId: RealmId
  playerSectId: string | null
  nowMs?: number
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'action', cmd: M5ActionCommand): void
}>()
const { t, te } = useI18n()

const ARCHIVE_EMPTY_FALLBACK =
  'Chưa ghi nhận kỳ ngộ nào. Hãy lưu ý lời đồn trong Nhật Ký Giang Hồ và tự mình khám phá tại giang hồ.'
const ARCHIVE_GENERIC_EMPTY_FALLBACK = 'Chưa có hành trình khả dụng trong mục này.'
const ARCHIVE_TITLE_FALLBACK = 'Hồ Sơ Kỳ Ngộ Giang Hồ'
const ARCHIVE_DESC_FALLBACK =
  'Cơ duyên giang hồ không định trước. Khi lời đồn thoáng qua trong Nhật Ký Giang Hồ, hãy lần theo manh mối tại các bản đồ để trực tiếp tương tác.'
const ARCHIVE_COUNT_FALLBACK = 'Đã khám phá: {done} / {total} · Kỳ Ngộ thường hôm nay: {today} / {cap}'

function tr(key: string, fallback: string, params?: Record<string, string | number>): string {
  if (te(key)) return params ? t(key, params) : t(key)
  if (!params) return fallback
  return Object.entries(params).reduce(
    (acc, [k, v]) => acc.replaceAll(`{${k}}`, String(v)),
    fallback,
  )
}

const activeTierFilter = ref<QuestFilterTab>(initialFilter())
function initialFilter(): QuestFilterTab {
  const rows = props.m5Snapshot.availableQuests.filter(isVisibleInJournal)
  const active = rows.find(q => {
    const progress = findActiveQuest(q.questId)
    return progress && (progress.readyToClaim || progress.progressCount > 0)
  })
  if (active?.tier === 'recurring_weekly') return 'recurring_weekly'
  if (active?.tier === 'recurring_daily') return 'recurring_daily'
  return rows.some(isRandomEncounterTier) ? 'random' : 'recurring_daily'
}
const selectedQuestId = ref<string | null>(null)
const selectedBranches = reactive<Record<string, string>>({})
const encounters = computed(() => props.m5Snapshot.wuxiaContent.randomEncounters)

const FILTER_TABS: readonly { readonly id: QuestFilterTab; readonly labelKey: string }[] = [
  { id: 'recurring_daily', labelKey: 'jianghu.quests.filters.daily' },
  { id: 'recurring_weekly', labelKey: 'jianghu.quests.filters.weekly' },
  { id: 'random', labelKey: 'jianghu.quests.filters.random' },
  { id: 'all', labelKey: 'jianghu.quests.filters.all' },
]

function isRandomEncounterTier(q: WuxiaQuestDef): boolean {
  return q.tier === 'random_common' || q.tier === 'random_legendary'
}

function isEncounterDiscovered(q: WuxiaQuestDef): boolean {
  const wc = props.m5Snapshot.wuxiaContent
  if (wc.questReceipts[q.questId]) return true
  return wc.randomEncounters.claimedServerWindowIds.some((winId) => winId.endsWith(`_${q.questId}`))
}

function isVisibleInJournal(q: WuxiaQuestDef): boolean {
  if (!isRandomEncounterTier(q)) return true
  return isEncounterDiscovered(q)
}

function matchesFilter(q: WuxiaQuestDef, tab: QuestFilterTab): boolean {
  if (!isVisibleInJournal(q)) return false
  if (tab === 'all') return true
  if (tab === 'random') return isRandomEncounterTier(q)
  return q.tier === tab
}

const filteredQuests = computed(() =>
  props.m5Snapshot.availableQuests.filter((q) => matchesFilter(q, activeTierFilter.value)),
)

const discoveredEncounterCount = computed(
  () =>
    props.m5Snapshot.availableQuests.filter(
      (q) => isRandomEncounterTier(q) && isEncounterDiscovered(q),
    ).length,
)

const totalEncounterCount = computed(
  () => props.m5Snapshot.availableQuests.filter((q) => isRandomEncounterTier(q)).length,
)

const archiveEmptyText = computed(() =>
  activeTierFilter.value === 'random'
    ? tr('jianghu.quests.randomEmptyArchive', ARCHIVE_EMPTY_FALLBACK)
    : tr('jianghu.quests.emptyListHint', ARCHIVE_GENERIC_EMPTY_FALLBACK),
)
const archiveTitleText = computed(() => tr('jianghu.quests.randomArchiveTitle', ARCHIVE_TITLE_FALLBACK))
const archiveDescText = computed(() => tr('jianghu.quests.randomArchiveDesc', ARCHIVE_DESC_FALLBACK))
const archiveSummaryText = computed(() =>
  tr('jianghu.quests.randomDiscoveredCount', ARCHIVE_COUNT_FALLBACK, {
    done: discoveredEncounterCount.value,
    total: totalEncounterCount.value,
    today: encounters.value.commonClaimedToday,
    cap: RANDOM_COMMON_DAILY_CAP,
  }),
)
const inProgressStateText = computed(() =>
  tr('jianghu.quests.stateInProgress', tr('prologue.status.active', 'Đang Thực Hiện')),
)
const completedStateText = computed(() =>
  tr('jianghu.quests.stateCompleted', tr('prologue.status.claimed', 'Hoàn Thành')),
)

watch(
  filteredQuests,
  (list) => {
    if (list.length === 0) {
      selectedQuestId.value = null
      return
    }
    if (!selectedQuestId.value || !list.some((q) => q.questId === selectedQuestId.value)) {
      const ongoing = list.find(q => {
        const progress = findActiveQuest(q.questId)
        return progress && (progress.readyToClaim || progress.progressCount > 0)
      })
      selectedQuestId.value = (ongoing ?? list[0]!).questId
    }
  },
  { immediate: true },
)

const selectedQuest = computed<WuxiaQuestDef | null>(
  () => filteredQuests.value.find((q) => q.questId === selectedQuestId.value) ?? filteredQuests.value[0] ?? null,
)

function filterCount(tab: QuestFilterTab): number {
  return props.m5Snapshot.availableQuests.filter((q) => matchesFilter(q, tab)).length
}

function findActiveQuest(questId: string): ActiveQuestProgress | undefined {
  return props.m5Snapshot.wuxiaContent.activeQuests.find((q) => q.questId === questId)
}

function isQuestClaimed(q: WuxiaQuestDef): boolean {
  const wc = props.m5Snapshot.wuxiaContent
  if (q.tier === 'recurring_daily') return wc.recurringSchedule.claimedDailyIds.includes(q.questId)
  if (q.tier === 'recurring_weekly') return wc.recurringSchedule.claimedWeeklyIds.includes(q.questId)
  if (isRandomEncounterTier(q)) return isEncounterDiscovered(q)
  return Boolean(wc.questReceipts[q.questId])
}

function isQuestReady(q: WuxiaQuestDef, active: ActiveQuestProgress): boolean {
  return active.readyToClaim || active.progressCount >= Math.max(1, q.targetCount)
}

function questProgressCount(q: WuxiaQuestDef): number {
  if (isQuestClaimed(q)) return q.targetCount
  const active = findActiveQuest(q.questId)
  if (!active) return 0
  return isQuestReady(q, active) ? q.targetCount : active.progressCount
}

function questProgressPct(q: WuxiaQuestDef): number {
  return Math.max(0, Math.min(100, Math.round((questProgressCount(q) / Math.max(1, q.targetCount)) * 100)))
}

function resolveBranchId(q: WuxiaQuestDef, active?: ActiveQuestProgress): string | undefined {
  if (!q.branches || q.branches.length === 0) return undefined
  return selectedBranches[q.questId] ?? active?.selectedBranchId ?? q.branches[0]?.branchId
}

function selectBranch(q: WuxiaQuestDef, branchId: string, active?: ActiveQuestProgress): void {
  selectedBranches[q.questId] = branchId
  if (active) emit('action', { kind: 'quest_select_branch', questId: q.questId, branchId })
}

function resolveRewardSlots(q: WuxiaQuestDef, active?: ActiveQuestProgress): readonly RewardSlotEntry[] {
  const chosenId = resolveBranchId(q, active)
  const branch = chosenId ? q.branches?.find((b) => b.branchId === chosenId) : undefined
  return buildQuestRewardSlots(branch ? branch.rewards : q.rewards, (k, p) => t(k, p ?? {}), te)
}

function summarizeBranchRewards(q: WuxiaQuestDef, branchId: string): string {
  const branch = q.branches?.find((b) => b.branchId === branchId)
  if (!branch) return ''
  return buildQuestRewardSlots(branch.rewards, (k, p) => t(k, p ?? {}), te)
    .map((s) => s.label)
    .join(' \u00b7 ')
}

function formatZoneName(zoneId: string): string {
  const key = resolveZoneTitleKey(zoneId)
  return key && te(key) ? t(key) : zoneId
}
</script>

<template>
  <div class="quest-tab">
    <DailyNhanDuBoard
      :recurring-schedule="m5Snapshot.wuxiaContent.recurringSchedule"
      @action="(cmd) => emit('action', cmd)"
    />

    <RandomEncounterBanner />

    <div class="quest-master-grid" data-testid="quest-master-detail">
      <!-- Column 1: Category Filter Rail + Serendipity Pity Box -->
      <aside class="quest-cat-col">
        <nav class="quest-cat-rail" :aria-label="t('jianghu.quests.filters.all')">
          <WuxiaTabButton
            v-for="tab in FILTER_TABS"
            :key="tab.id"
            class="quest-cat-btn"
            :selected="activeTierFilter === tab.id"
            :data-testid="`quest-filter-${tab.id}`"
            @click="activeTierFilter = tab.id"
          >
            <span class="quest-cat-label">{{ t(tab.labelKey) }}</span>
            <span class="quest-cat-count">{{ filterCount(tab.id) }}</span>
          </WuxiaTabButton>
        </nav>

        <WuxiaCard class="pity-box">
          <strong class="pity-title">{{ t('jianghu.quests.pityCardTitle') }}</strong>
          <p class="pity-val">
            {{ t('jianghu.quests.pityProgress', { pity: Math.round(encounters.legendaryPityScore) }) }}
          </p>
        </WuxiaCard>
      </aside>

      <!-- Column 2: Quest List -->
      <WuxiaCard as="section" :title="t('jianghu.quests.listTitle')" class="quest-list-card">
        <div class="quest-list" role="listbox">
          <div
            v-for="q in filteredQuests"
            :key="q.questId"
            role="option"
            tabindex="0"
            class="quest-row-item"
            :class="{ 'is-selected': selectedQuest?.questId === q.questId, 'is-claimed': isQuestClaimed(q) }"
            :aria-selected="selectedQuest?.questId === q.questId"
            :data-testid="`quest-card-${q.questId}`"
            @click="selectedQuestId = q.questId"
            @keydown.enter.self.prevent="selectedQuestId = q.questId"
            @keydown.space.self.prevent="selectedQuestId = q.questId"
          >
            <div class="quest-row-top">
              <strong class="quest-row-name">{{ t(q.nameKey) }}</strong>
              <span v-if="isQuestClaimed(q)" class="state-pill is-done">{{ completedStateText }}</span>
              <button
                v-else-if="!isRandomEncounterTier(q) && findActiveQuest(q.questId) && isQuestReady(q, findActiveQuest(q.questId)!)"
                type="button"
                class="state-pill is-ready-claim"
                :data-testid="`btn-quest-row-claim-${q.questId}`"
                @click.stop="
                  emit('action', {
                    kind: 'quest_claim',
                    questId: q.questId,
                    branchId: resolveBranchId(q, findActiveQuest(q.questId)),
                  })
                "
              >
                {{ t('jianghu.quests.claimBtn') }}
              </button>
              <span v-else-if="findActiveQuest(q.questId)" class="state-pill is-active">
                {{ inProgressStateText }}
              </span>
              <span v-else-if="q.tier === 'random_legendary'" class="state-pill is-legendary">
                {{ t('jianghu.quests.tiers.random_legendary') }}
              </span>
            </div>
            <div class="quest-row-meta">
              <span class="row-sub">
                {{ t(`jianghu.quests.tiers.${q.tier}`) }} &middot; {{ t('jianghu.quests.actLabel', { act: q.act }) }}
                <template v-if="q.targetZoneId"> &middot; {{ formatZoneName(q.targetZoneId) }}</template>
              </span>
              <span class="row-count">{{ questProgressCount(q) }} / {{ q.targetCount }}</span>
            </div>
            <div class="mini-bar"><span class="mini-fill" :style="{ width: `${questProgressPct(q)}%` }" /></div>
          </div>
          <div
            v-if="filteredQuests.length === 0"
            class="quest-empty-archive"
            data-testid="quest-random-empty-archive"
          >
            <p class="quest-empty-text">{{ archiveEmptyText }}</p>
            <p v-if="activeTierFilter === 'random'" class="quest-empty-cap">{{ archiveSummaryText }}</p>
          </div>
        </div>
      </WuxiaCard>

      <!-- Column 3: Detail Inspector -->
      <WuxiaCard as="aside" class="quest-detail-card" data-testid="quest-detail-inspector">
        <template v-if="selectedQuest">
          <div class="detail-top">
            <div class="pill-row">
              <span class="tier-pill">{{ t(`jianghu.quests.tiers.${selectedQuest.tier}`) }}</span>
              <span class="act-pill">{{ t('jianghu.quests.actLabel', { act: selectedQuest.act }) }}</span>
            </div>
            <span v-if="selectedQuest.targetZoneId" class="loc-meta">
              {{ t('jianghu.quests.reqZone') }}: {{ formatZoneName(selectedQuest.targetZoneId) }}
            </span>
          </div>

          <h3 class="detail-title">{{ t(selectedQuest.nameKey) }}</h3>
          <p class="desc"><WuxiaRichText :text="t(selectedQuest.descriptionKey)" /></p>

          <div v-if="selectedQuest.branches?.length && !isQuestClaimed(selectedQuest)" class="branch-grid">
            <button
              v-for="br in selectedQuest.branches"
              :key="br.branchId"
              type="button"
              class="branch-card"
              :class="{
                'is-selected': resolveBranchId(selectedQuest, findActiveQuest(selectedQuest.questId)) === br.branchId,
              }"
              :data-testid="`btn-quest-branch-${selectedQuest.questId}-${br.branchId}`"
              @click="selectBranch(selectedQuest, br.branchId, findActiveQuest(selectedQuest.questId))"
            >
              <strong class="branch-name">
                {{ resolveBranchId(selectedQuest, findActiveQuest(selectedQuest.questId)) === br.branchId ? '\u25c6' : '\u25c7' }}
                {{ t(br.nameKey) }}
              </strong>
              <span v-if="te(br.descriptionKey)" class="branch-desc">{{ t(br.descriptionKey) }}</span>
              <span class="branch-rewards">{{ summarizeBranchRewards(selectedQuest, br.branchId) }}</span>
            </button>
          </div>

          <div class="reward-block">
            <span class="reward-heading">{{ t('jianghu.quests.rewardsPreviewTitle') }}</span>
            <div class="reward-slot-row" data-testid="quest-reward-slots">
              <SlotView
                v-for="slot in resolveRewardSlots(selectedQuest, findActiveQuest(selectedQuest.questId))"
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
          </div>

          <footer class="detail-footer">
            <div class="req-list">
              <span v-if="selectedQuest.requiredRealmId" class="meta">
                {{ t('jianghu.quests.reqRealm') }}: <strong>{{ t(`realms.${selectedQuest.requiredRealmId}`) }}</strong>
              </span>
              <span v-if="selectedQuest.requiredSectId" class="meta">
                {{ t('jianghu.quests.reqSect') }}: <strong>{{ t(`sects.${selectedQuest.requiredSectId}.name`) }}</strong>
              </span>
              <span v-if="selectedQuest.requiredSixArtKey || selectedQuest.requiredProfessionElement" class="meta">
                {{ t('jianghu.quests.reqProf') }}:
                <strong>{{
                  t(`homestead.sixArtsNames.${selectedQuest.requiredSixArtKey ?? ({
                    metal: 'cong_tuong',
                    wood: 'doc_thuat',
                    water: 'y_thuat',
                    fire: 'tuu_nghe',
                    earth: 'cong_tuong',
                  } as const)[selectedQuest.requiredProfessionElement!] ?? 'cong_tuong'}`)
                }}</strong>
              </span>
            </div>

            <div class="cta-row">
              <template v-if="!isQuestClaimed(selectedQuest)">
                <span v-if="isRandomEncounterTier(selectedQuest)" class="meta">
                  {{ t('jianghu.quests.encounterOnlyHint') }}
                </span>
                <WuxiaActionButton
                  v-else-if="findActiveQuest(selectedQuest.questId)"
                  :filter-art="false"
                  :gold="isQuestReady(selectedQuest, findActiveQuest(selectedQuest.questId)!)"
                  :disabled="!isQuestReady(selectedQuest, findActiveQuest(selectedQuest.questId)!)"
                  :data-testid="`btn-quest-claim-${selectedQuest.questId}`"
                  @click="
                    emit('action', {
                      kind: 'quest_claim',
                      questId: selectedQuest.questId,
                      branchId: resolveBranchId(selectedQuest, findActiveQuest(selectedQuest.questId)),
                    })
                  "
                >
                  {{ t('jianghu.quests.claimBtn') }}
                </WuxiaActionButton>
                <WuxiaActionButton
                  v-else
                  :filter-art="false"
                  :gold="true"
                  :data-testid="`btn-quest-accept-${selectedQuest.questId}`"
                  @click="emit('action', { kind: 'quest_accept', questId: selectedQuest.questId })"
                >
                  {{ t('jianghu.quests.acceptBtn') }}
                </WuxiaActionButton>
              </template>
            </div>
          </footer>
        </template>
        <template v-else>
          <div class="quest-archive-overview" data-testid="quest-random-archive-overview">
            <h3 class="detail-title">{{ archiveTitleText }}</h3>
            <p class="desc">{{ archiveDescText }}</p>
            <p class="meta">{{ archiveSummaryText }}</p>
          </div>
        </template>
      </WuxiaCard>
    </div>
  </div>
</template>

<style scoped>
.quest-tab { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 6px; }
.quest-master-grid { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: 150px 392px minmax(0, 1fr); gap: 8px; }
.quest-cat-col { display: flex; flex-direction: column; justify-content: space-between; gap: 6px; min-height: 0; }
.quest-cat-rail { display: flex; flex-direction: column; gap: 5px; }
.quest-cat-btn { width: 100%; height: 32px; justify-content: space-between; padding: 0 10px; font-size: 12px; }
.quest-cat-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.quest-cat-count { font-size: 11px; opacity: 0.88; margin-left: 6px; font-variant-numeric: tabular-nums; }
.pity-box.wx-card { padding: 14px 16px; min-height: 44px; display: flex; flex-direction: column; gap: 3px; }
.pity-title { color: #f6dc93; font-size: 11.5px; }
.pity-val { margin: 0; font-size: 11px; color: #f3e4c4; font-weight: 700; }
.quest-list-card.wx-card { display: flex; flex-direction: column; min-height: 0; padding: 40px 16px 16px; overflow: hidden; }
.quest-detail-card.wx-card { display: flex; flex-direction: column; gap: 7px; padding: 16px 18px; min-height: 0; overflow-y: auto; scrollbar-width: none; -ms-overflow-style: none; }
.quest-detail-card.wx-card::-webkit-scrollbar { display: none; }
.quest-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-width: none; -ms-overflow-style: none; display: flex; flex-direction: column; gap: 5px; }
.quest-list > * { flex-shrink: 0; }
.quest-list::-webkit-scrollbar { display: none; }
.quest-row-item { width: 100%; box-sizing: border-box; text-align: left; padding: 7px 10px; border-radius: 5px; border: 1px solid rgba(178, 138, 67, 0.3); background: rgba(18, 25, 21, 0.88); color: #f3e4c4; display: flex; flex-direction: column; gap: 3px; cursor: pointer; }
.quest-row-item:hover { border-color: rgba(235, 195, 110, 0.68); }
.quest-row-item.is-selected { border-color: #f0c45a; background: rgba(56, 43, 18, 0.92); box-shadow: inset 0 0 10px rgba(235, 188, 86, 0.16); }
.quest-row-item.is-claimed { opacity: 0.78; }
.quest-row-item:focus-visible { outline: 1.5px solid #f0c45a; outline-offset: 1px; }
.quest-row-top, .quest-row-meta, .detail-top, .detail-footer { display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap; }
.quest-row-top { flex-wrap: nowrap; }
.quest-row-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: #fff2cf; }
.row-sub, .row-count, .loc-meta { font-size: 10.5px; color: #bfb093; }
.row-count { font-variant-numeric: tabular-nums; font-weight: 700; }
.mini-bar { height: 4px; border-radius: 999px; background: rgba(14, 20, 17, 0.92); border: 1px solid rgba(196, 156, 82, 0.28); overflow: hidden; }
.mini-fill { display: block; height: 100%; background: linear-gradient(90deg, #4b9c79, #e5b74e); }
.pill-row, .req-list, .cta-row, .reward-slot-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.tier-pill, .act-pill, .state-pill { padding: 2px 7px; border-radius: 999px; border: 1px solid rgba(178, 138, 67, 0.45); font: 700 10px/1.25 var(--hk-font-ui); color: #f8dfa2; white-space: nowrap; flex-shrink: 0; }
.state-pill.is-active { border-color: rgba(178, 138, 67, 0.45); background: rgba(20, 26, 22, 0.85); color: #dfcfa8; }
.state-pill.is-ready-claim { border-color: #f4cd68; background: linear-gradient(180deg, #ecd082 0%, #c89636 100%); color: #2b1806; font-weight: 800; cursor: pointer; transition: filter 120ms ease; }
.state-pill.is-ready-claim:hover { filter: brightness(1.08); }
.state-pill.is-done { border-color: #3fa68b; color: #7ce2c5; background: rgba(63, 166, 139, 0.16); }
.state-pill.is-legendary { border-color: #d66853; color: #ffb9a8; background: rgba(181, 68, 50, 0.2); }
.detail-title { margin: 0; font-size: 16.5px; color: #ffe39c; line-height: 1.28; }
.desc { margin: 0; font-size: 12px; line-height: 1.44; color: #e2d4b4; }
.branch-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 7px; }
.branch-card { text-align: left; padding: 7px 9px; border-radius: 6px; border: 1px solid rgba(178, 138, 67, 0.35); background: rgba(14, 20, 17, 0.86); color: #e6d7b7; display: flex; flex-direction: column; gap: 3px; cursor: pointer; }
.branch-card.is-selected { border-color: #f0c45a; background: rgba(68, 52, 20, 0.65); color: #fff2cf; }
.branch-name { font-size: 12px; color: #f7d98c; }
.branch-desc { font-size: 10.5px; color: #e2d4b4; line-height: 1.32; }
.branch-rewards { font-size: 10px; color: #cbbba0; }
.reward-block { display: flex; flex-direction: column; gap: 5px; }
.reward-heading { font-size: 11px; color: #d8c6a2; font-weight: 600; }
.detail-footer { margin-top: auto; padding-top: 6px; border-top: 1px solid rgba(178, 138, 67, 0.25); }
.meta { font-size: 11px; color: #cbbba0; }
.meta strong { color: #f6dc93; }
.quest-empty-archive { padding: 12px 10px; border-radius: 6px; border: 1px dashed rgba(178, 138, 67, 0.35); background: rgba(18, 25, 21, 0.68); display: flex; flex-direction: column; gap: 5px; }
.quest-empty-text { margin: 0; font-size: 11.5px; line-height: 1.44; color: #e2d4b4; }
.quest-empty-cap { margin: 0; font-size: 11px; color: #c7b490; font-variant-numeric: tabular-nums; }
.quest-archive-overview { display: flex; flex-direction: column; gap: 8px; padding: 4px 2px; }
</style>
