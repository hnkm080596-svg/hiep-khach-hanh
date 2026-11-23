<script setup lang="ts">
// 5-Tier Wuxia Quest Journal and Online Random Encounter Director view.
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { resolveZoneTitleKey } from '@/components/world/worldZoneTitles'
import type { RealmId } from '@/core/foundation/realm'
import type {
  WuxiaContentSlice,
  WuxiaQuestDef,
  WuxiaRewardBundle,
} from '@/core/contracts/wuxiaContent'
import type { M5ActionCommand, M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import RandomEncounterBanner from './RandomEncounterBanner.vue'

type ActiveQuestProgress = WuxiaContentSlice['activeQuests'][number]

type QuestFilterTab =
  | 'all'
  | 'main_story'
  | 'unique_side'
  | 'random'
  | 'sect_profession'
  | 'recurring'

interface Props {
  m5Snapshot: M5UiSnapshot
  currentZoneId: string
  playerRealmId: RealmId
  playerSectId: string | null
  nowMs: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M5ActionCommand): void }>()
const { t, te } = useI18n()

const activeTierFilter = ref<QuestFilterTab>('all')
const selectedBranches = reactive<Record<string, string>>({})

const encounters = computed(() => props.m5Snapshot.wuxiaContent.randomEncounters)

const FILTER_TABS: readonly { readonly id: QuestFilterTab; readonly labelKey: string }[] = [
  { id: 'all', labelKey: 'jianghu.quests.filters.all' },
  { id: 'main_story', labelKey: 'jianghu.quests.filters.main_story' },
  { id: 'unique_side', labelKey: 'jianghu.quests.filters.unique_side' },
  { id: 'random', labelKey: 'jianghu.quests.filters.random' },
  { id: 'sect_profession', labelKey: 'jianghu.quests.filters.sect_profession' },
  { id: 'recurring', labelKey: 'jianghu.quests.filters.recurring' },
]

function matchesFilter(q: WuxiaQuestDef, tab: QuestFilterTab): boolean {
  if (tab === 'all') return true
  if (tab === 'random') return q.tier === 'random_common' || q.tier === 'random_legendary'
  if (tab === 'sect_profession') return q.tier === 'sect_story' || q.tier === 'profession_mastery'
  if (tab === 'recurring') return q.tier === 'recurring_daily' || q.tier === 'recurring_weekly'
  return q.tier === tab
}

const filteredQuests = computed(() =>
  props.m5Snapshot.availableQuests.filter((q) => matchesFilter(q, activeTierFilter.value)),
)

function findActiveQuest(questId: string): ActiveQuestProgress | undefined {
  return props.m5Snapshot.wuxiaContent.activeQuests.find((q) => q.questId === questId)
}

function isQuestClaimed(q: WuxiaQuestDef): boolean {
  const wc = props.m5Snapshot.wuxiaContent
  if (q.tier === 'recurring_daily') return wc.recurringSchedule.claimedDailyIds.includes(q.questId)
  if (q.tier === 'recurring_weekly') return wc.recurringSchedule.claimedWeeklyIds.includes(q.questId)
  return Boolean(wc.questReceipts[q.questId])
}

function isRandomEncounterTier(q: WuxiaQuestDef): boolean {
  return q.tier === 'random_common' || q.tier === 'random_legendary'
}

function isQuestReady(q: WuxiaQuestDef, active: ActiveQuestProgress): boolean {
  return active.readyToClaim || (Boolean(q.targetZoneId) && q.targetZoneId === props.currentZoneId)
}

function resolveBranchId(q: WuxiaQuestDef, active?: ActiveQuestProgress): string | undefined {
  if (!q.branches || q.branches.length === 0) return undefined
  return selectedBranches[q.questId] ?? active?.selectedBranchId ?? q.branches[0]?.branchId
}

function selectBranch(q: WuxiaQuestDef, branchId: string, active?: ActiveQuestProgress): void {
  selectedBranches[q.questId] = branchId
  if (active) {
    emit('action', { kind: 'quest_advance', questId: q.questId, delta: 0, branchId })
  }
}

function formatRewardParts(rewards: WuxiaRewardBundle): string[] {
  const parts: string[] = []
  if (rewards.silver) parts.push(`+${rewards.silver} ${t('jianghu.rewards.silver')}`)
  if (rewards.insightCurrent) parts.push(`+${rewards.insightCurrent} ${t('jianghu.rewards.insight')}`)
  if (rewards.combatExp) parts.push(`+${rewards.combatExp} ${t('jianghu.rewards.combatExp')}`)
  if (rewards.professionExp) parts.push(`+${rewards.professionExp} ${t('jianghu.rewards.profExp')}`)
  if (rewards.outfitTokens) parts.push(`+${rewards.outfitTokens} ${t('jianghu.rewards.outfitTokens')}`)
  if (rewards.cosmeticSilk) parts.push(`+${rewards.cosmeticSilk} ${t('jianghu.rewards.cosmeticSilk')}`)
  if (rewards.titleId) {
    const key = `titles.${rewards.titleId}.name`
    parts.push(`${t('jianghu.rewards.titlePrefix')}: ${te(key) ? t(key) : rewards.titleId}`)
  }
  if (rewards.marketSlotBonusDelta) {
    parts.push(`+${rewards.marketSlotBonusDelta} ${t('jianghu.rewards.marketSlots')}`)
  }
  return parts
}

function resolveQuestRewards(q: WuxiaQuestDef, active?: ActiveQuestProgress): string[] {
  const chosenId = resolveBranchId(q, active)
  const branch = chosenId ? q.branches?.find((b) => b.branchId === chosenId) : undefined
  return formatRewardParts(branch ? branch.rewards : q.rewards)
}

function formatZoneName(zoneId: string): string {
  const key = resolveZoneTitleKey(zoneId)
  return key && te(key) ? t(key) : zoneId
}
</script>

<template>
  <div class="quest-tab">
    <RandomEncounterBanner
      :random-encounters="encounters"
      :now-ms="nowMs"
      @action="(cmd) => emit('action', cmd)"
    />

    <div class="filter-bar">
      <button
        v-for="tab in FILTER_TABS"
        :key="tab.id"
        type="button"
        class="chip-btn"
        :class="{ 'is-active': activeTierFilter === tab.id }"
        :data-testid="`quest-filter-${tab.id}`"
        @click="activeTierFilter = tab.id"
      >
        {{ t(tab.labelKey) }}
      </button>
    </div>

    <div class="quest-list">
      <article v-for="q in filteredQuests" :key="q.questId" class="quest-row" :data-testid="`quest-card-${q.questId}`">
        <div class="row-between">
          <div class="title-line">
            <span class="tier-pill">{{ t(`jianghu.quests.tiers.${q.tier}`) }}</span>
            <span class="act-pill">{{ t('jianghu.quests.actLabel', { act: q.act }) }}</span>
            <strong>{{ t(q.nameKey) }}</strong>
          </div>
          <span v-if="isQuestClaimed(q)" class="state-pill is-done">
            {{ t('jianghu.quests.claimedTag') }}
          </span>
          <span v-else-if="findActiveQuest(q.questId)" class="state-pill is-active">
            {{
              t('jianghu.quests.progressTag', {
                done: findActiveQuest(q.questId)!.progressCount,
                target: q.targetCount,
              })
            }}
          </span>
        </div>

        <p class="desc">{{ t(q.descriptionKey) }}</p>

        <div class="req-row" v-if="q.targetZoneId || q.requiredRealmId || q.requiredSectId || q.requiredProfessionElement">
          <span v-if="q.targetZoneId" class="meta">
            {{ t('jianghu.quests.reqZone') }}: {{ formatZoneName(q.targetZoneId) }}
          </span>
          <span v-if="q.requiredRealmId" class="meta">
            {{ t('jianghu.quests.reqRealm') }}: {{ t(`realms.${q.requiredRealmId}`) }}
          </span>
          <span v-if="q.requiredSectId" class="meta">
            {{ t('jianghu.quests.reqSect') }}: {{ t(`sects.${q.requiredSectId}.name`) }}
          </span>
          <span v-if="q.requiredProfessionElement" class="meta">
            {{ t('jianghu.quests.reqProf') }}: {{ t(`professions.elements.${q.requiredProfessionElement}`) }}
          </span>
        </div>

        <div v-if="q.branches?.length && !isQuestClaimed(q)" class="branch-box">
          <button
            v-for="br in q.branches"
            :key="br.branchId"
            type="button"
            class="chip-btn"
            :class="{ 'is-active': resolveBranchId(q, findActiveQuest(q.questId)) === br.branchId }"
            :data-testid="`btn-quest-branch-${q.questId}-${br.branchId}`"
            @click="selectBranch(q, br.branchId, findActiveQuest(q.questId))"
          >
            {{ t(br.nameKey) }}
          </button>
        </div>

        <div class="row-between">
          <span class="reward-line">
            {{ resolveQuestRewards(q, findActiveQuest(q.questId)).join(' | ') }}
          </span>
          <div class="btn-row" v-if="!isQuestClaimed(q)">
            <span v-if="isRandomEncounterTier(q)" class="meta">
              {{ t('jianghu.quests.encounterOnlyHint') }}
            </span>
            <template v-else-if="findActiveQuest(q.questId)">
              <button
                v-if="!isQuestReady(q, findActiveQuest(q.questId)!)"
                type="button"
                class="act-btn"
                :data-testid="`btn-quest-advance-${q.questId}`"
                @click="
                  emit('action', {
                    kind: 'quest_advance',
                    questId: q.questId,
                    delta: 1,
                    branchId: resolveBranchId(q, findActiveQuest(q.questId)),
                  })
                "
              >
                {{ t('jianghu.quests.advanceBtn') }}
              </button>
              <button
                type="button"
                class="act-btn primary"
                :disabled="!isQuestReady(q, findActiveQuest(q.questId)!)"
                :data-testid="`btn-quest-claim-${q.questId}`"
                @click="
                  emit('action', {
                    kind: 'quest_claim',
                    questId: q.questId,
                    branchId: resolveBranchId(q, findActiveQuest(q.questId)),
                  })
                "
              >
                {{ t('jianghu.quests.claimBtn') }}
              </button>
            </template>
            <button
              v-else
              type="button"
              class="act-btn"
              :data-testid="`btn-quest-accept-${q.questId}`"
              @click="emit('action', { kind: 'quest_accept', questId: q.questId })"
            >
              {{ t('jianghu.quests.acceptBtn') }}
            </button>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.quest-tab,
.quest-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card,
.quest-row {
  padding: 9px 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.active-encounter {
  padding: 8px;
  border: 1px solid #c49b46;
  border-radius: 5px;
  background: #231f14;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.row-between {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.filter-bar,
.pill-group,
.title-line,
.req-row,
.branch-box,
.btn-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.card h3 {
  margin: 0;
  font-size: 13px;
  color: #e6c678;
}
.hint,
.meta,
.desc,
.reward-line {
  margin: 0;
  font-size: 11px;
  color: #b7cabd;
}
.reward-line {
  color: #e2cb8d;
}
.tier-pill,
.act-pill,
.badge-zero,
.state-pill {
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 10px;
  border: 1px solid #485e4f;
  background: #131a16;
  color: #d7e4da;
}
.badge-zero {
  border-color: #6a562d;
  color: #edd082;
}
.state-pill.is-done {
  border-color: #537c5b;
  color: #9ae0a8;
}
.state-pill.is-active {
  border-color: #b58d40;
  color: #f4d68c;
}
.chip-btn,
.act-btn {
  padding: 4px 8px;
  border: 1px solid #485e4f;
  border-radius: 4px;
  background: #1f2b24;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
.chip-btn.is-active,
.act-btn.primary {
  border-color: #d6b262;
  color: #f4d68c;
  background: #302816;
}
.act-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
