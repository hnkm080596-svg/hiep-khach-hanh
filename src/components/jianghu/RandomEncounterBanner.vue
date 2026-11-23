<script setup lang="ts">
// Online Random Jianghu Encounter Director banner showing daily common cap,
// legendary pity score, active timed encounter, and zero-gear-roll rule badge.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RANDOM_COMMON_DAILY_CAP, type RandomEncounterPersistedState } from '@/core/contracts/wuxiaContent'
import type { M5ActionCommand } from '@/core/orchestration/SessionM5Actions'

interface Props {
  randomEncounters: RandomEncounterPersistedState
  nowMs: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M5ActionCommand): void }>()
const { t } = useI18n()

const activeEncounter = computed(() => props.randomEncounters.activeEncounter)
const encounterSecondsLeft = computed(() => {
  const active = activeEncounter.value
  if (!active) return 0
  return Math.max(0, Math.ceil((active.expiresAtMs - props.nowMs) / 1000))
})
</script>

<template>
  <section class="card encounter-card">
    <div class="row-between">
      <div>
        <h3>{{ t('jianghu.quests.encounterTitle') }}</h3>
        <p class="hint">
          {{
            t('jianghu.quests.encounterStats', {
              used: randomEncounters.commonClaimedToday,
              cap: RANDOM_COMMON_DAILY_CAP,
              pity: Math.round(randomEncounters.legendaryPityScore),
            })
          }}
        </p>
      </div>
      <div class="pill-group">
        <span class="badge-zero" data-testid="badge-zero-equipment-rolls">
          {{ t('jianghu.quests.zeroEquipmentRollsNote') }}
        </span>
        <button
          type="button"
          class="act-btn"
          data-testid="btn-trigger-encounter"
          @click="emit('action', { kind: 'encounter_trigger_online', activitySource: 'combat_or_profession' })"
        >
          {{ t('jianghu.quests.triggerEncounterBtn') }}
        </button>
      </div>
    </div>

    <article v-if="activeEncounter" class="active-encounter" data-testid="active-encounter-box">
      <div class="row-between">
        <div>
          <span class="tier-pill">{{ t(`jianghu.quests.tiers.${activeEncounter.tier}`) }}</span>
          <strong>{{ t(`quests.${activeEncounter.encounterId}.name`) }}</strong>
        </div>
        <span class="meta">
          {{ t('jianghu.quests.encounterTimer', { sec: encounterSecondsLeft }) }}
        </span>
      </div>
      <p class="desc">{{ t(`quests.${activeEncounter.encounterId}.desc`) }}</p>
      <div class="btn-row">
        <button
          type="button"
          class="act-btn primary"
          data-testid="btn-encounter-claim"
          @click="emit('action', { kind: 'encounter_resolve', action: 'claim' })"
        >
          {{ t('jianghu.quests.claimEncounterBtn') }}
        </button>
        <button
          type="button"
          class="act-btn"
          data-testid="btn-encounter-dismiss"
          @click="emit('action', { kind: 'encounter_resolve', action: 'dismiss' })"
        >
          {{ t('jianghu.quests.dismissEncounterBtn') }}
        </button>
      </div>
    </article>
  </section>
</template>

<style scoped>
.card {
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
.pill-group,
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
.desc {
  margin: 0;
  font-size: 11px;
  color: #b7cabd;
}
.tier-pill,
.badge-zero {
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
.act-btn {
  padding: 4px 8px;
  border: 1px solid #485e4f;
  border-radius: 4px;
  background: #1f2b24;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
.act-btn.primary {
  border-color: #d6b262;
  color: #f4d68c;
  background: #302816;
}
</style>
