<script setup lang="ts">
// Sectless recruitment card listing registered sects, entry trial steps, branches, and starter kit pick.
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SectSlice } from '@/core/contracts/sect'
import type { SectUiSnapshot } from '@/core/orchestration/SessionM3Actions'
import type { SectPanelAction } from '@/components/world/dispatchM3Action'

type SectSummaryMeta = SectUiSnapshot['availableSects'][number]

interface Props {
  sectSlice: SectSlice
  availableSects: readonly SectSummaryMeta[]
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', payload: SectPanelAction): void }>()

const { t } = useI18n()
const branchSelection = reactive<Record<string, string>>({})
const starterKitSelection = reactive<Record<string, string>>({})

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

function getTrialDoneCount(sectId: string): number {
  return props.sectSlice.trialProgressBySect[sectId]?.stepsCompleted ?? 0
}
</script>

<template>
  <section class="enroll-wrap" data-testid="sect-enroll-view">
    <div class="intro-box">
      <h3>{{ t('sects.sectlessTitle') }}</h3>
      <p class="desc">{{ t('sects.sectlessDesc') }}</p>
      <p v-if="sectSlice.rejoinCooldownUntilMs > 0" class="warn-line">
        {{ t('sects.cooldownNotice') }}
      </p>
    </div>

    <h4>{{ t('sects.availableTitle') }}</h4>
    <article
      v-for="sect in availableSects"
      :key="sect.sectId"
      class="sect-card"
      :data-testid="`sect-card-${sect.sectId}`"
    >
      <div class="row-between">
        <div>
          <strong>{{ t(`sects.${sect.sectId}.name`) }}</strong>
          <span class="meta"> | {{ t(`elements.${sect.sectElement}`) }}</span>
        </div>
        <span class="pill">
          {{
            t('sects.trialProgress', {
              done: Math.min(getTrialDoneCount(sect.sectId), sect.trialQuestIds.length),
              total: sect.trialQuestIds.length,
            })
          }}
        </span>
      </div>
      <p class="desc">{{ t(`sects.${sect.sectId}.tagline`) }}</p>

      <div class="trial-row">
        <span
          v-for="(questId, idx) in sect.trialQuestIds"
          :key="questId"
          class="step-pill"
          :class="{ 'is-done': idx < getTrialDoneCount(sect.sectId) }"
        >
          {{ t(`sects.${sect.sectId}.trials.${questId}`) }}
        </span>
        <button
          type="button"
          class="action-btn"
          :disabled="getTrialDoneCount(sect.sectId) >= sect.trialQuestIds.length"
          :data-testid="`btn-trial-${sect.sectId}`"
          @click="
            emit('action', {
              kind: 'advance_trial',
              sectId: sect.sectId,
              steps: 1,
              branch: getSelectedBranch(sect),
            })
          "
        >
          {{ t('sects.trialBtn') }}
        </button>
      </div>

      <div v-if="getUniqueBranches(sect).length > 0" class="sub-block">
        <strong>{{ t('sects.chooseBranch') }}</strong>
        <div class="branch-grid">
          <button
            v-for="branch in getUniqueBranches(sect)"
            :key="branch"
            type="button"
            class="branch-card"
            :class="{ 'is-selected': getSelectedBranch(sect) === branch }"
            :data-testid="`btn-branch-${sect.sectId}-${branch}`"
            @click="branchSelection[sect.sectId] = branch"
          >
            <strong>{{ t(`sects.${sect.sectId}.branches.${branch}.name`) }}</strong>
            <span class="branch-desc">{{ t(`sects.${sect.sectId}.branches.${branch}.desc`) }}</span>
          </button>
        </div>
      </div>

      <div v-if="sect.content && sect.content.combatBoxes.length > 0" class="sub-block">
        <strong>{{ t('sects.chooseStarterBox') }}</strong>
        <div class="kit-row">
          <button
            v-for="box in sect.content.combatBoxes"
            :key="box.id"
            type="button"
            class="kit-pill"
            :class="{ 'is-selected': getSelectedStarterBox(sect) === box.id }"
            :data-testid="`btn-starter-kit-${box.id}`"
            @click="starterKitSelection[sect.sectId] = box.id"
          >
            {{ t(box.nameKey) }}
          </button>
        </div>
      </div>

      <div class="enroll-footer">
        <button
          type="button"
          class="primary-btn"
          :disabled="getTrialDoneCount(sect.sectId) < sect.trialQuestIds.length"
          :data-testid="`btn-enroll-${sect.sectId}`"
          @click="
            emit('action', {
              kind: 'enroll_sect',
              sectId: sect.sectId,
              branch: getSelectedBranch(sect),
              starterCombatKitId: getSelectedStarterBox(sect),
            })
          "
        >
          {{ t('sects.enrollBtn') }}
        </button>
      </div>
    </article>

    <div v-if="sectSlice.betrayalRecords.length > 0" class="history-box">
      <strong>{{ t('sects.betrayalHistoryTitle') }} ({{ sectSlice.betrayalRecords.length }})</strong>
    </div>
  </section>
</template>

<style scoped>
.enroll-wrap,
.sect-card,
.sub-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.intro-box,
.sect-card,
.history-box {
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid #35443a;
  background: #18201b;
}
.intro-box h3,
.enroll-wrap h4 {
  margin: 0;
  color: #f0d285;
}
.desc,
.meta {
  margin: 0;
  font-size: 11px;
  color: #9fb0a4;
}
.warn-line {
  margin: 4px 0 0;
  font-size: 11px;
  color: #eb8e79;
}
.row-between,
.trial-row,
.kit-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
}
.pill,
.step-pill,
.kit-pill {
  padding: 3px 8px;
  border-radius: 4px;
  border: 1px solid #415247;
  background: #1f2923;
  color: #dfeadf;
  font-size: 11px;
}
.step-pill.is-done {
  border-color: #6ab582;
  color: #9de0b0;
}
.branch-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.branch-card {
  text-align: left;
  padding: 8px;
  border-radius: 5px;
  border: 1px solid #3b4b41;
  background: #141b17;
  color: #efe5cf;
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: pointer;
}
.branch-card.is-selected,
.kit-pill.is-selected {
  border-color: #d6b262;
  background: #2b2416;
  color: #fae09a;
}
.branch-desc {
  font-size: 11px;
  color: #a8b7ac;
}
.action-btn,
.primary-btn {
  padding: 5px 10px;
  border-radius: 4px;
  border: 1px solid #8a7342;
  background: #2f2615;
  color: #fae19e;
  cursor: pointer;
  font-size: 11px;
}
.action-btn:disabled,
.primary-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.enroll-footer {
  display: flex;
  justify-content: flex-end;
}
</style>
