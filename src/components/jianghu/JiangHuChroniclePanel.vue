<script setup lang="ts">
// M5 JiangHu Chronicle drawer hosting the 4 canonical quest groups (Daily, Weekly, Natural Ky Ngo,
// One-time Achievements), the non-blocking Chapter 0 Prologue ("So Nhap Giang Ho", PROLOGUE_01..06),
// and a cleanly locked Tu Y Phuc + Gacha tab (v3.2 #6 + A5 + #8).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { STARTER_ZONE_SPAWNS } from '@/data/enemies/wave1Mobs'
import { DU_TIEN_DAO_BOAT_DOCK_POSITION, DU_TIEN_DAO_ZONE_DEF, DU_TIEN_DAO_ZONE_ID } from '@/data/maps/duTienDaoZoneManifest'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaTabButton from '@/components/common/WuxiaTabButton.vue'
import { watchSystemNotification } from '@/composables/useSystemNotification'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import { RANDOM_COMMON_DAILY_CAP, type WuxiaRewardBundle } from '@/core/contracts/wuxiaContent'
import type { RealmId } from '@/core/foundation/realm'
import type { M5ActionCommand, M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import {
  claimPrologueMilestone,
  evaluatePrologueMilestones,
  extractPrologueSignalsFromUiState,
  type PrologueMilestoneId,
} from '@/core/quest/PrologueGuideSystem'
import { buildQuestRewardSlots, type RewardSlotEntry } from '@/ui/wuxiaRewardSlots'
import AchievementTab from './AchievementTab.vue'
import OutfitWardrobeTab from './OutfitWardrobeTab.vue'
import QuestJournalTab from './QuestJournalTab.vue'
import SectQuestJournalTab from './SectQuestJournalTab.vue'
import TitleTab from './TitleTab.vue'

interface Props {
  m5Snapshot: M5UiSnapshot
  startInSectQuests?: boolean
  currentZoneId: string
  playerRealmId: RealmId
  playerSectId: string | null
  marketSlotBonus?: number
  nowMs: number
  statusKey?: string | null
  v3Contracts?: V3OwnerUiContractsBundle | null
  wardrobeUnlocked?: boolean
  visitedZoneIds?: readonly string[]
  dungeonsEnteredCount?: number
  enemiesDefeatedCount?: number
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'action', cmd: M5ActionCommand): void
  (e: 'guideToWorldTarget', zoneId: string, point: { x: number; y: number }): void
  (e: 'guideZone', zoneId: string): void
  (e: 'openPanel', panelId: 'heart_methods' | 'dungeon_bestiary' | 'sect'): void
  (e: 'claimPrologueStep', payload: { stepId: PrologueMilestoneId; rewards: WuxiaRewardBundle }): void
}>()
const { t, te } = useI18n()

const localClaimedPrologueIds = ref<string[]>([])

function tr(key: string, fallback: string, params?: Record<string, string | number>): string {
  if (te(key)) return params ? t(key, params) : t(key)
  return fallback
}

const achievementsTabLabel = computed(() => tr('jianghu.tabs.achievementsOnly', 'Thành Tựu'))
const titlesTabLabel = computed(() => tr('jianghu.tabs.titles', 'Danh Hiệu'))
const unlockedTitleCount = computed(() => props.m5Snapshot.wuxiaContent.unlockedTitleIds.length)
const prologueTabLabel = computed(() => tr('prologue.tabLabel', 'Sơ Nhập Giang Hồ'))
const prologueChapterTitleLabel = computed(() => tr('prologue.chapterTitle', 'Sơ Nhập Giang Hồ'))
const prologueClaimLabel = computed(() => tr('prologue.claimBtn', 'Nhận Thưởng'))
const prologueActiveLabel = computed(() => tr('prologue.status.active', 'Đang Thực Hiện'))
const prologueClaimedLabel = computed(() => tr('prologue.status.claimed', 'Hoàn Thành'))

watchSystemNotification(
  () => (props.statusKey ? (te(props.statusKey) ? t(props.statusKey) : props.statusKey) : null),
  'info',
  'm5',
)

const claimableAchievementCount = computed(
  () => props.m5Snapshot.achievements.filter((a) => a.unlocked && !a.claimed).length,
)

const equippedTitleLabel = computed(() => {
  const id = props.m5Snapshot.wuxiaContent.equippedTitleId
  if (!id) return null
  const key = `titles.${id}.name`
  return te(key) ? t(key) : id
})

const dailyEncounterUsed = computed(
  () => props.m5Snapshot.wuxiaContent.randomEncounters.commonClaimedToday,
)

const prologueSignals = computed(() =>
  extractPrologueSignalsFromUiState({
    currentZoneId: props.currentZoneId,
    visitedZoneIds: props.visitedZoneIds,
    activeSectId: props.playerSectId,
    v3Contracts: props.v3Contracts,
    questReceipts: props.m5Snapshot.wuxiaContent.questReceipts,
    localClaimedStepIds: localClaimedPrologueIds.value,
    dungeonsEnteredCount: props.dungeonsEnteredCount,
    enemiesDefeatedCount: props.enemiesDefeatedCount,
  }),
)

const prologueEval = computed(() => evaluatePrologueMilestones(prologueSignals.value))

const activeTab = ref<'quests' | 'sect_quests' | 'prologue' | 'achievements' | 'titles' | 'wardrobe'>(
  props.startInSectQuests ? 'sect_quests'
    : prologueEval.value.completedCount < prologueEval.value.totalCount ? 'prologue'
      : props.m5Snapshot.sectQuests?.some(row => props.m5Snapshot.wuxiaContent.activeQuests.some(q => q.questId === row.def.questId)) ? 'sect_quests' : 'quests',
)
const nextStep = computed(() => prologueEval.value.steps.find(step => step.status === 'active')?.def)
function followStep(): void {
  const step = nextStep.value
  if (!step) return
  if (step.guidePanelId) return emit('openPanel', step.guidePanelId)
  if (step.stepId === 'PROLOGUE_02') {
    const drill = DU_TIEN_DAO_ZONE_DEF.islandSpots?.find(s => s.spotId === 'drill_dien_vo')
    if (drill) return emit('guideToWorldTarget', DU_TIEN_DAO_ZONE_ID, drill.position)
  }
  if (step.stepId === 'PROLOGUE_03' && props.currentZoneId === DU_TIEN_DAO_ZONE_ID) {
    return emit('guideToWorldTarget', DU_TIEN_DAO_ZONE_ID, DU_TIEN_DAO_BOAT_DOCK_POSITION)
  }
  if (step.stepId === 'PROLOGUE_04') {
    const foe = STARTER_ZONE_SPAWNS.find(s => s.spawnId === 'spawn_thanh_phong_son_tac_west')
    if (foe) return emit('guideToWorldTarget', foe.zoneId, foe.position)
  }
  if (step.guideZoneId) emit('guideZone', step.guideZoneId)
}

function resolvePrologueRewards(rewards: WuxiaRewardBundle): readonly RewardSlotEntry[] {
  return buildQuestRewardSlots(rewards, (k, p) => (te(k) ? t(k, p ?? {}) : k), te)
}

function handleClaimPrologue(stepId: PrologueMilestoneId): void {
  const outcome = claimPrologueMilestone({
    stepId,
    signals: prologueSignals.value,
    nowMs: props.nowMs,
  })
  if (!outcome.ok || !outcome.rewards) return
  if (!localClaimedPrologueIds.value.includes(stepId)) {
    localClaimedPrologueIds.value = [...localClaimedPrologueIds.value, stepId]
  }
  emit('claimPrologueStep', { stepId, rewards: outcome.rewards })
}
</script>

<template>
  <section class="jianghu-panel" data-testid="jianghu-chronicle-panel">
    <header class="jh-top-bar">
      <nav class="subtab-bar" role="tablist">
        <WuxiaTabButton
          :selected="activeTab === 'quests'"
          data-testid="m5-tab-quests"
          @click="activeTab = 'quests'"
        >
          {{ t('jianghu.tabs.quests') }}
        </WuxiaTabButton>
        <WuxiaTabButton :selected="activeTab === 'sect_quests'" data-testid="m5-tab-sect-quests" @click="activeTab = 'sect_quests'">
          {{ t('sectQuestJournal.title') }}
        </WuxiaTabButton>
        <WuxiaTabButton
          :selected="activeTab === 'prologue'"
          data-testid="m5-tab-prologue"
          @click="activeTab = 'prologue'"
        >
          <span>{{ prologueTabLabel }}</span>
          <span
            v-if="prologueEval.readyCount > 0"
            class="tab-badge"
            data-testid="prologue-ready-badge"
          >
            {{ prologueEval.readyCount }}
          </span>
          <span v-else class="tab-progress-pill" data-testid="prologue-count-pill">
            {{ prologueEval.completedCount }}/{{ prologueEval.totalCount }}
          </span>
        </WuxiaTabButton>
        <WuxiaTabButton
          :selected="activeTab === 'achievements'"
          data-testid="m5-tab-achievements"
          @click="activeTab = 'achievements'"
        >
          <span>{{ achievementsTabLabel }}</span>
          <span v-if="claimableAchievementCount > 0" class="tab-badge">
            {{ claimableAchievementCount > 9 ? '9+' : claimableAchievementCount }}
          </span>
        </WuxiaTabButton>
        <WuxiaTabButton
          :selected="activeTab === 'titles'"
          data-testid="m5-tab-titles"
          @click="activeTab = 'titles'"
        >
          <span>{{ titlesTabLabel }}</span>
          <span v-if="unlockedTitleCount > 0" class="tab-progress-pill" data-testid="titles-tab-count-pill">
            {{ unlockedTitleCount }}
          </span>
        </WuxiaTabButton>
        <WuxiaTabButton
          :selected="activeTab === 'wardrobe'"
          data-testid="m5-tab-wardrobe"
          @click="activeTab = 'wardrobe'"
        >
          <span>{{ t('jianghu.tabs.wardrobe') }}</span>
          <span class="tab-coming-soon" data-testid="wardrobe-tab-coming-soon">
            {{ t('sects.comingSoonBadge') }}
          </span>
        </WuxiaTabButton>
      </nav>

      <div class="jh-top-meta">
        <span v-if="equippedTitleLabel" class="meta-pill meta-pill--gold">
          {{ t('jianghu.headerTitleBadge', { title: equippedTitleLabel }) }}
        </span>
        <span v-if="activeTab === 'quests'" class="meta-pill meta-pill--jade">
          {{
            t('jianghu.headerEncounterCounter', {
              used: dailyEncounterUsed,
              cap: RANDOM_COMMON_DAILY_CAP,
            })
          }}
        </span>
      </div>
    </header>

    <template v-if="activeTab === 'quests'">
      <QuestJournalTab
        :m5-snapshot="m5Snapshot"
        :current-zone-id="currentZoneId"
        :player-realm-id="playerRealmId"
        :player-sect-id="playerSectId"
        :now-ms="nowMs"
        @action="(cmd) => emit('action', cmd)"
      />
    </template>

    <SectQuestJournalTab v-else-if="activeTab === 'sect_quests'" :snapshot="m5Snapshot" @action="cmd => emit('action', cmd)" @guide="(zoneId, point) => emit('guideToWorldTarget', zoneId, point)" />

    <section
      v-else-if="activeTab === 'prologue'"
      class="prologue-panel"
      data-testid="prologue-guide-panel"
    >
      <WuxiaCard class="prologue-hero-card">
        <div class="prologue-hero-row">
          <button v-if="nextStep" class="journey-guide" data-testid="prologue-next" @click="followStep">{{ t('prologue.next.' + nextStep.stepId) }}</button>
          <h3 v-else class="prologue-hero-title">{{ prologueChapterTitleLabel }}</h3>
          <div class="prologue-bar-row">
            <div class="prologue-bar-track" data-testid="prologue-progress-bar">
              <span class="prologue-bar-fill" :style="{ width: `${prologueEval.progressPct}%` }" />
            </div>
            <span class="prologue-bar-text">
              {{ prologueEval.completedCount }}/{{ prologueEval.totalCount }} ({{ prologueEval.progressPct }}%)
            </span>
          </div>
        </div>
      </WuxiaCard>

      <div class="prologue-grid">
        <WuxiaCard
          v-for="step in prologueEval.steps"
          :key="step.def.stepId"
          class="prologue-step-card"
          :class="{
            'is-ready': step.status === 'ready',
            'is-claimed': step.status === 'claimed',
          }"
          :data-testid="`prologue-step-${step.def.stepId}`"
        >
          <header class="step-head">
            <div class="step-id-group">
              <span class="step-num">0{{ step.def.order }}</span>
              <strong class="step-title">{{ tr(step.def.nameKey, step.def.stepId) }}</strong>
            </div>
            <button
              v-if="step.status === 'ready'"
              type="button"
              class="step-status-pill is-ready-claim"
              :data-testid="`btn-prologue-claim-${step.def.stepId}`"
              @click="handleClaimPrologue(step.def.stepId)"
            >
              {{ prologueClaimLabel }}
            </button>
            <span
              v-else
              class="step-status-pill"
              :class="`is-${step.status}`"
              :data-testid="`prologue-status-${step.def.stepId}`"
            >
              {{ step.status === 'claimed' ? prologueClaimedLabel : prologueActiveLabel }}
            </span>
          </header>

          <p class="step-desc">{{ tr(step.def.descriptionKey, step.def.stepId) }}</p>
          <p class="step-hint">{{ tr(step.def.hintKey, step.def.guideLabelKey) }}</p>

          <div class="step-reward-row" :data-testid="`prologue-rewards-${step.def.stepId}`">
            <SlotView
              v-for="slot in resolvePrologueRewards(step.def.rewards)"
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
        </WuxiaCard>
      </div>
    </section>

    <AchievementTab
      v-else-if="activeTab === 'achievements'"
      :m5-snapshot="m5Snapshot"
      @action="(cmd) => emit('action', cmd)"
    />

    <TitleTab
      v-else-if="activeTab === 'titles'"
      :m5-snapshot="m5Snapshot"
      @action="(cmd) => emit('action', cmd)"
    />

    <OutfitWardrobeTab
      v-else-if="wardrobeUnlocked"
      :m5-snapshot="m5Snapshot"
      @action="(cmd) => emit('action', cmd)"
    />

    <WuxiaCard v-else class="wardrobe-locked-card" data-testid="wardrobe-locked-placeholder">
      <div class="wardrobe-locked-inner">
        <span class="locked-pill" data-testid="wardrobe-locked-badge">
          {{ t('sects.comingSoonBadge') }}
        </span>
        <strong class="locked-title">{{ t('jianghu.wardrobe.lockedTitle') }}</strong>
        <p class="locked-desc">{{ t('jianghu.wardrobe.lockedDesc') }}</p>
      </div>
    </WuxiaCard>
  </section>
</template>

<style scoped>
.jianghu-panel { flex: 1 1 auto; height: 100%; min-height: 0; overflow-y: auto; scrollbar-width: none; -ms-overflow-style: none; display: flex; flex-direction: column; gap: 6px; }
.jianghu-panel::-webkit-scrollbar { display: none; }
.jh-top-bar { flex: 0 0 auto; display: flex; flex-wrap: nowrap; align-items: center; justify-content: space-between; gap: 6px; padding-bottom: 5px; border-bottom: 1px solid rgba(178, 138, 67, 0.45); min-width: 0; }
.subtab-bar, .jh-top-meta { display: flex; flex-wrap: nowrap; align-items: center; gap: 4px; min-width: 0; }
.jh-top-meta { flex-shrink: 1; }
.subtab-bar :deep(.wx-tab-btn) { height: 30px; padding: 0 9px; font-size: 12.5px; }
.tab-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 16px; height: 16px; margin-left: 5px; padding: 0 4px; border-radius: 999px; border: 1px solid #f7dc96; background: #b53528; color: #fff6e0; font-size: 9.5px; font-weight: 800; line-height: 1; }
.tab-progress-pill { margin-left: 5px; padding: 1px 5px; border-radius: 999px; border: 1px solid rgba(178, 138, 67, 0.55); background: rgba(20, 26, 21, 0.85); color: #e2cfa4; font-size: 9.5px; font-weight: 700; font-variant-numeric: tabular-nums; }
.tab-coming-soon { margin-left: 5px; padding: 1px 5px; border-radius: 999px; border: 1px solid rgba(178, 138, 67, 0.65); background: rgba(20, 26, 21, 0.85); color: #f6dc93; font-size: 9.5px; font-weight: 700; }
.meta-pill { padding: 3px 9px; border-radius: 999px; border: 1px solid rgba(178, 138, 67, 0.55); background: rgba(20, 26, 21, 0.92); color: #f3e4c4; font-size: 11px; font-weight: 700; white-space: nowrap; max-width: 160px; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.meta-pill--gold { color: #f6dc93; border-color: rgba(218, 174, 86, 0.72); }
.meta-pill--jade { color: #9be8cf; border-color: rgba(68, 172, 138, 0.65); }
.step-head { display: flex; align-items: center; justify-content: space-between; gap: 5px; flex-wrap: nowrap; }
.step-id-group, .step-reward-row { display: flex; align-items: center; gap: 5px; min-width: 0; }
.step-reward-row { flex-wrap: wrap; margin-top: auto; padding-top: 3px; }
.prologue-panel { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 7px; }
.prologue-hero-card.wx-card { flex: 0 0 auto; min-height: 46px; padding: 13px 18px; display: flex; flex-direction: column; justify-content: center; }
.prologue-hero-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
.prologue-hero-title { margin: 0; font-size: 16px; color: #ffe39c; white-space: nowrap; }
.prologue-bar-row { flex: 1 1 auto; max-width: 460px; display: flex; align-items: center; gap: 10px; }
.prologue-bar-track { flex: 1 1 auto; height: 8px; border-radius: 999px; background: rgba(14, 20, 17, 0.92); border: 1px solid rgba(196, 156, 82, 0.34); overflow: hidden; }
.prologue-bar-fill { display: block; height: 100%; background: linear-gradient(90deg, #4b9c79, #e5b74e); }
.prologue-bar-text { font-size: 12.5px; font-weight: 700; color: #f6dc93; font-variant-numeric: tabular-nums; white-space: nowrap; }
.prologue-grid { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: repeat(2, minmax(0, 1fr)); gap: 8px; }
.prologue-step-card.wx-card { height: 100%; min-height: 0; padding: 15px 17px 15px; display: flex; flex-direction: column; gap: 5px; }
.prologue-step-card.is-ready { border-color: #f0c45a; box-shadow: inset 0 0 12px rgba(235, 188, 86, 0.14); }
.prologue-step-card.is-claimed { opacity: 0.78; }
.step-num { flex: none; display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; border: 1px solid #d4a853; background: rgba(46, 36, 16, 0.9); color: #ffe39c; font-size: 10.5px; font-weight: 800; }
.step-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 1.25; color: #fff2cf; }
.step-status-pill { flex: 0 0 auto; padding: 2px 8px; border-radius: 999px; font: 700 10.5px/1.25 var(--hk-font-ui); border: 1px solid rgba(178, 138, 67, 0.45); background: rgba(20, 26, 22, 0.85); color: #dfcfa8; white-space: nowrap; }
.step-status-pill.is-ready-claim { border-color: #f4cd68; background: linear-gradient(180deg, #ecd082 0%, #c89636 100%); color: #2b1806; font-weight: 800; cursor: pointer; transition: filter 120ms ease; }
.step-status-pill.is-ready-claim:hover { filter: brightness(1.08); }
.step-status-pill.is-claimed { border-color: #3fa68b; background: rgba(63, 166, 139, 0.16); color: #8be6cb; }
.step-desc { margin: 0; font-size: 12.5px; color: #efe2c4; line-height: 1.38; }
.step-hint { margin: 0; font-size: 11.5px; color: #b9aa8e; line-height: 1.34; }
.wardrobe-locked-card.wx-card { padding: 36px 24px; }
.wardrobe-locked-inner { display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; max-width: 440px; margin: 0 auto; }
.locked-pill { padding: 4px 14px; border-radius: 999px; border: 1px solid #d4a853; background: rgba(212, 168, 83, 0.16); color: #ffe39c; font-size: 12px; font-weight: 700; }
.locked-title { font-size: 16px; color: #ffe8b0; }
.locked-desc { margin: 0; font-size: 12.5px; color: #cbbba0; line-height: 1.5; }
.journey-guide { background:#294640; border:1px solid #d3ac63; padding:6px 12px; color:#ffe4a3; font:inherit; cursor:pointer }
.journey-guide:hover { background:#426352 }
</style>
