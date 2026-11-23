<script setup lang="ts">
// Character Body Refinement, 2-decimal Ngu Can stats, Quan The toggle, daily drills, Talents, and Breakthrough entry.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BreakthroughGateEligibility } from '@/core/contracts/breakthrough'
import {
  MAX_EQUIPPED_TALENTS,
  NGU_CAN_TRAINING_GAME_IDS,
  TRAINING_DAILY_SUCCESS_CAP,
  type NguCanTrainingGameId,
  type ProgressionSlice,
  type TalentDef,
} from '@/core/contracts/progression'
import type { FiveBaseStats } from '@/core/contracts/stats'

interface Props {
  baseStats: FiveBaseStats
  effectiveStatCap: number
  progression: ProgressionSlice
  breakthroughEligibility: BreakthroughGateEligibility
  talentDefs: readonly TalentDef[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'toggleQuanThe', enabled: boolean): void
  (e: 'advanceBodyChapter', chapter: 'body_refinement' | 'meridians' | 'nine_turns_qi' | 'five_organs'): void
  (e: 'advanceHiddenTrial'): void
  (e: 'completeTrainingGame', gameId: NguCanTrainingGameId): void
  (e: 'rollStarterTalent'): void
  (e: 'chooseTalent', talentId: string): void
  (e: 'startBreakthrough', equipmentSuppressed: boolean): void
}>()

const { t } = useI18n()
const suppressedChallenge = ref(false)

const statEntries = computed(() => [
  { key: 'strength', value: props.baseStats.strength },
  { key: 'dexterity', value: props.baseStats.dexterity },
  { key: 'intelligence', value: props.baseStats.intelligence },
  { key: 'attunement', value: props.baseStats.attunement },
  { key: 'vitality', value: props.baseStats.vitality },
])

const fiveOrgansDone = computed(() =>
  Object.values(props.progression.bodyChapters.fiveOrgansProgress).reduce((sum, v) => sum + v, 0),
)

const talentById = computed(() => {
  const map = new Map<string, TalentDef>()
  for (const item of props.talentDefs) map.set(item.talentId, item)
  return map
})

const canEnterArena = computed(
  () =>
    props.breakthroughEligibility.eligibleStandard ||
    props.breakthroughEligibility.eligibleExtreme,
)
</script>

<template>
  <section class="prog-panel" data-testid="character-progression-panel">
    <div class="prog-grid">
      <article class="card">
        <div class="row-between">
          <h3>{{ t('body.nguCanTitle') }}</h3>
          <span class="meta">{{ t('body.capLabel', { cap: effectiveStatCap.toFixed(2) }) }}</span>
        </div>
        <div class="stats-rows">
          <div v-for="item in statEntries" :key="item.key" class="stat-row">
            <span>{{ t(`stats.${item.key}`) }}</span>
            <strong :data-testid="`stat-${item.key}`">{{ item.value.toFixed(2) }}</strong>
          </div>
        </div>
      </article>

      <article class="card">
        <div class="row-between">
          <h3>{{ t('body.chaptersTitle') }}</h3>
          <span class="pill">
            {{ t('body.hiddenExtreme') }}: {{ progression.completedHiddenBodyRealms.length }} ({{ t('body.hiddenBonusPerRealm') }})
          </span>
        </div>
        <div class="row-between">
          <span>{{ t('body.hiddenExtreme') }}</span>
          <button
            type="button"
            class="action-btn"
            data-testid="btn-advance-hidden-trial"
            @click="emit('advanceHiddenTrial')"
          >
            {{ t('body.advanceHiddenBtn') }}
          </button>
        </div>
        <div class="chapter-list">
          <div class="row-between">
            <span>{{ t('body.bodyRefinement') }} ({{ progression.bodyChapters.refinementTier }}/6)</span>
            <button type="button" class="action-btn" @click="emit('advanceBodyChapter', 'body_refinement')">+</button>
          </div>
          <div class="row-between">
            <span>{{ t('body.meridians') }} ({{ progression.bodyChapters.unlockedMeridianIds.length }}/8)</span>
            <button type="button" class="action-btn" @click="emit('advanceBodyChapter', 'meridians')">+</button>
          </div>
          <div class="row-between">
            <span>{{ t('body.nineTurnsQi') }} ({{ progression.bodyChapters.nineTurnsSteps }}/36)</span>
            <button type="button" class="action-btn" @click="emit('advanceBodyChapter', 'nine_turns_qi')">+</button>
          </div>
          <div class="row-between">
            <span>{{ t('body.fiveOrgans') }} ({{ fiveOrgansDone }}/15)</span>
            <button type="button" class="action-btn" @click="emit('advanceBodyChapter', 'five_organs')">+</button>
          </div>
        </div>

        <div class="quanthe-box">
          <div class="row-between">
            <strong>{{ t('body.quanTheTitle') }}</strong>
            <button
              type="button"
              class="toggle-btn"
              :class="{ 'is-on': progression.bodyChapters.quanTheEnabled }"
              data-testid="btn-toggle-quanthe"
              @click="emit('toggleQuanThe', !progression.bodyChapters.quanTheEnabled)"
            >
              {{ progression.bodyChapters.quanTheEnabled ? t('body.quanTheOn') : t('body.quanTheOff') }}
            </button>
          </div>
          <p class="desc">{{ t('body.quanTheDesc') }}</p>
        </div>
      </article>

      <article class="card">
        <div class="row-between">
          <h3>{{ t('body.trainingTitle') }}</h3>
          <span class="meta">
            {{
              t('body.dailyCount', {
                used: progression.nguCanTrainingDaily.successesToday,
                cap: TRAINING_DAILY_SUCCESS_CAP,
              })
            }}
          </span>
        </div>
        <p class="desc">{{ t('body.staminaLawNote') }}</p>
        <div class="training-list">
          <div v-for="gameId in NGU_CAN_TRAINING_GAME_IDS" :key="gameId" class="row-between">
            <span>{{ t(`body.games.${gameId}`) }}</span>
            <button
              type="button"
              class="action-btn"
              :disabled="progression.nguCanTrainingDaily.successesToday >= TRAINING_DAILY_SUCCESS_CAP"
              :data-testid="`btn-train-${gameId}`"
              @click="emit('completeTrainingGame', gameId)"
            >
              {{ t('body.practiceBtn') }}
            </button>
          </div>
        </div>
      </article>

      <article class="card">
        <div class="row-between">
          <h3>{{ t('talents.title') }}</h3>
          <span class="meta">
            {{
              t('talents.equippedSlots', {
                used: progression.selectedTalentIds.length,
                cap: MAX_EQUIPPED_TALENTS,
              })
            }}
          </span>
        </div>
        <p class="desc">{{ t('talents.equalWeightNote') }}</p>
        <div
          v-if="
            progression.selectedTalentIds.length === 0 &&
            progression.pendingBreakthroughTalentChoices.length === 0 &&
            !progression.ordinaryAptitudeStarterSeedRolled
          "
        >
          <button
            type="button"
            class="action-btn"
            data-testid="btn-roll-starter-talent"
            @click="emit('rollStarterTalent')"
          >
            {{ t('talents.rollStarterBtn') }}
          </button>
        </div>
        <div class="talent-list">
          <div v-for="tid in progression.selectedTalentIds" :key="tid" class="talent-pill">
            <strong>{{ talentById.get(tid) ? t(talentById.get(tid)!.nameKey) : tid }}</strong>
            <span v-if="talentById.get(tid)?.isEasterEgg" class="meta">
              {{ t('talents.easterEggHint') }}
            </span>
          </div>
        </div>

        <div v-if="progression.pendingBreakthroughTalentChoices.length > 0" class="choice-box">
          <strong>{{ t('talents.pendingChoiceTitle') }}</strong>
          <div class="choice-list">
            <button
              v-for="choiceId in progression.pendingBreakthroughTalentChoices"
              :key="choiceId"
              type="button"
              class="action-btn"
              @click="emit('chooseTalent', choiceId)"
            >
              {{ talentById.get(choiceId) ? t(talentById.get(choiceId)!.nameKey) : choiceId }}
            </button>
          </div>
        </div>

        <div class="breakthrough-box">
          <label class="checkbox-row">
            <input v-model="suppressedChallenge" type="checkbox" />
            <span>{{ t('body.suppressedModeToggle') }}</span>
          </label>
          <p class="desc">{{ t('body.suppressedModeHint') }}</p>
          <button
            type="button"
            class="breakthrough-btn"
            :disabled="!canEnterArena"
            data-testid="btn-enter-breakthrough"
            @click="emit('startBreakthrough', suppressedChallenge)"
          >
            {{
              canEnterArena
                ? t('body.breakthroughBtn')
                : t('body.breakthroughNeedInsight', { missing: Math.ceil(breakthroughEligibility.missingInsight) })
            }}
          </button>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.prog-panel {
  color: #efe5cf;
  font-size: 12px;
}
.prog-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.card {
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid #35443a;
  background: #18201b;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.card h3 {
  margin: 0;
  font-size: 14px;
  color: #f0d285;
}
.row-between {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.stats-rows,
.chapter-list,
.training-list,
.talent-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.stat-row {
  display: flex;
  justify-content: space-between;
  padding: 3px 6px;
  background: #1f2923;
  border-radius: 4px;
}
.quanthe-box,
.breakthrough-box,
.choice-box {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid #2e3b33;
}
.toggle-btn,
.action-btn {
  padding: 3px 9px;
  border-radius: 4px;
  border: 1px solid #75643b;
  background: #292216;
  color: #f5db9b;
  cursor: pointer;
}
.toggle-btn.is-on {
  border-color: #7ee0a8;
  background: #1d3c2d;
  color: #a9f5cb;
}
.breakthrough-btn {
  width: 100%;
  margin-top: 6px;
  padding: 7px 10px;
  border-radius: 5px;
  border: 1px solid #d4b062;
  background: #3a2f18;
  color: #fce2a2;
  font-weight: 600;
  cursor: pointer;
}
.breakthrough-btn:disabled,
.action-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.talent-pill {
  padding: 4px 8px;
  border-radius: 4px;
  border: 1px solid #485b4f;
  background: #1e2822;
  display: flex;
  flex-direction: column;
}
.checkbox-row {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}
.desc,
.meta {
  margin: 0;
  font-size: 11px;
  color: #9cb0a1;
}
.pill {
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid #45594c;
  background: #202b24;
  font-size: 11px;
}
</style>
