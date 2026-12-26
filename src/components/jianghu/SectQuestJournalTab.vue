<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import SlotView from '@/components/common/SlotView.vue'
import { resolveZoneTitleKey } from '@/components/world/worldZoneTitles'
import type { M5ActionCommand, M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import { buildQuestRewardSlots } from '@/ui/wuxiaRewardSlots'

const props = defineProps<{ snapshot: M5UiSnapshot }>()
const emit = defineEmits<{
  (e: 'action', cmd: M5ActionCommand): void
  (e: 'guide', zoneId: string, point: { x: number; y: number }): void
}>()
const { t, te } = useI18n()
const selectedId = ref('')
const choiceId = ref('')
const entries = computed(() => props.snapshot.sectQuests ?? [])
const selected = computed(() => entries.value.find((e) => e.def.questId === selectedId.value) ?? entries.value[0])
const active = computed(() => props.snapshot.wuxiaContent.activeQuests.find((q) => q.questId === selected.value?.def.questId))
const step = computed(() => active.value && !active.value.readyToClaim ? selected.value?.def.steps[active.value.currentStepIndex ?? 0] : undefined)
watch(() => [selected.value?.def.questId, step.value?.stepId], () => {
  choiceId.value = step.value ? active.value?.stepChoicesByStepId?.[step.value.stepId] ?? '' : ''
}, { immediate: true })
const lockHint = computed(() => {
  const entry = selected.value
  if (!entry?.lockReason) return ''
  const pred = entry.def.unlockPredicate
  const key = 'sectQuestJournal.lockReasons.' + entry.lockReason
  return t(te(key) ? key : 'sectQuestJournal.lockReasons.other', {
    realm: entry.def.requiredRealmId ? t('realms.' + entry.def.requiredRealmId) : '',
    contribution: pred.minContribution ?? 0,
    rank: pred.minRankIndex ?? 0,
    scrolls: pred.minOwnedSectScrolls ?? 0,
    affinity: pred.minNpcAffinity?.score ?? 0,
  })
})
const rewardSlots = computed(() => selected.value ? buildQuestRewardSlots(selected.value.def.rewards, (key, params) => t(key, params ?? {}), te) : [])
function perform() {
  const entry = selected.value
  if (!entry || entry.action === 'locked' || !entry.nearby) return
  if (entry.action === 'accept') emit('action', { kind: 'quest_accept', questId: entry.def.questId })
  else if (entry.action === 'claim') emit('action', { kind: 'quest_claim', questId: entry.def.questId })
  else if (entry.action === 'interact' && step.value) emit('action', { kind: 'quest_interact', questId: entry.def.questId, stepId: step.value.stepId, choiceId: choiceId.value || undefined })
}
function choose(id: string) {
  choiceId.value = id
  if (selected.value?.action === 'combat') emit('action', { kind: 'quest_select_branch', questId: selected.value.def.questId, branchId: id })
}
function guide() {
  if (selected.value?.action === 'locked') return
  const target = selected.value?.guidance
  if (target?.fallbackPosition) emit('guide', target.zoneId, target.fallbackPosition)
}
</script>

<template>
  <div class="sect-quest-grid" data-testid="sect-quest-journal">
    <WuxiaCard :title="t('sectQuestJournal.title')" class="quest-list">
      <p v-if="!entries.length">{{ t('sectQuestJournal.empty') }}</p>
      <button
v-for="entry in entries" :key="entry.def.questId" type="button"
        :data-testid="'sect-quest-' + entry.def.questId" :class="{ selected: selected?.def.questId === entry.def.questId }"
        @click="selectedId = entry.def.questId"
>
        <strong>{{ t(entry.def.nameKey) }}</strong>
        <small>{{ t('sects.' + entry.def.sectId + '.name') }} &middot; {{ t('sectQuestJournal.' + entry.action) }}</small>
      </button>
    </WuxiaCard>
    <WuxiaCard v-if="selected" :title="t(selected.def.nameKey)" class="quest-detail">
      <p>{{ t(selected.def.summaryKey) }}</p>
      <p v-if="selected.action === 'locked'" class="quest-lock" data-testid="sect-quest-lock-reason">{{ lockHint }}</p>
      <p v-if="selected.def.requiredRealmId">{{ t('sectQuestJournal.requiredRealm', { realm: t('realms.' + selected.def.requiredRealmId) }) }}</p>
      <p v-if="step" class="quest-step"><strong>{{ (active?.currentStepIndex ?? 0) + 1 }}/{{ selected.def.steps.length }} &middot; {{ t(step.titleKey) }}</strong><br>{{ t(step.descriptionKey) }}<br>{{ active?.progressCount ?? 0 }}/{{ step.targetCount }}</p>
      <p v-if="selected.action === 'accept' || selected.action === 'claim'">{{ t('sectQuestJournal.visitNpc') }}</p>
      <p>{{ t('sectQuestJournal.location') }}: {{ t(resolveZoneTitleKey(selected.guidance.zoneId) ?? selected.guidance.zoneId) }}</p>
      <div v-if="step?.choices?.length" class="choices">
        <button v-for="choice in step.choices" :key="choice.choiceId" type="button" :disabled="selected.action === 'combat' && !!active?.progressCount && !!active.stepChoicesByStepId?.[step.stepId] && choiceId !== choice.choiceId" :class="{ selected: choiceId === choice.choiceId }" @click="choose(choice.choiceId)">{{ t(choice.labelKey) }}</button>
        <p v-if="choiceId">{{ t(step.choices.find(c => c.choiceId === choiceId)?.responseKey ?? '') }}</p>
      </div>
      <p v-if="selected.action === 'combat'">{{ t('sectQuestJournal.combatHint') }}</p>
      <p v-else-if="selected.action !== 'locked' && !selected.nearby">{{ t('sectQuestJournal.moveCloser') }}</p>
      <div class="quest-buttons">
        <WuxiaActionButton v-if="selected.action !== 'locked' && selected.guidance.fallbackPosition" @click="guide">{{ t('sectQuestJournal.guide') }}</WuxiaActionButton>
        <WuxiaActionButton v-if="selected.action !== 'combat'" :disabled="selected.action === 'locked' || !selected.nearby || Boolean(step?.choices?.length && !choiceId)" @click="perform">{{ t('sectQuestJournal.' + selected.action) }}</WuxiaActionButton>
      </div>
      <div class="quest-rewards">
        <SlotView v-for="reward in rewardSlots" :key="reward.key" :icon="reward.icon" :rarity="reward.rarity" :count="reward.count" :label="reward.label" :description="reward.description" size="sm" />
      </div>
    </WuxiaCard>
  </div>
</template>

<style scoped>
.sect-quest-grid { display: grid; grid-template-columns: minmax(180px, 1fr) minmax(240px, 2fr); gap: 12px; min-height: 0; height: 100%; overflow: auto; }
.quest-list, .quest-detail { overflow: auto; }
.quest-list button, .choices button { display:block; width:100%; text-align:left; padding:9px; border:1px solid #806a424d; background:#1c1713; color:inherit; margin:4px 0; cursor:pointer; }
.quest-list button.selected, .choices button.selected { border-color:#cfa766; background:#48351e; }
.quest-list small { display:block; opacity:.8; margin-top:4px; }
.quest-lock { padding: 10px; border-left: 2px solid #c69b56; color: #e4bb84; }
.quest-step { padding:10px; border-left:2px solid #c69b56; }
.quest-buttons, .quest-rewards { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
</style>
