<script setup lang="ts">
// Generic Martial Sect management view (Rule A13: zero concrete sectId branching).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { SectUiSnapshot } from '@/core/orchestration/SessionM3Actions'
import type { SectPanelAction } from '@/components/world/dispatchM3Action'
import SectEnrollCard from './SectEnrollCard.vue'

interface Props {
  sectSnapshot: SectUiSnapshot
  progression: ProgressionSlice
  statusMessageKey?: string | null
  rejoinCooldownDays?: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', payload: SectPanelAction): void }>()

const { t } = useI18n()
const confirmBetrayOpen = ref(false)

const activeSectId = computed(() => props.sectSnapshot.sect.activeSectId)
const activeSectMeta = computed(() => {
  const id = activeSectId.value
  return id ? props.sectSnapshot.availableSects.find((s) => s.sectId === id) : undefined
})

const activePersistedState = computed<Record<string, unknown>>(() => {
  const id = activeSectId.value
  if (!id) return {}
  return props.sectSnapshot.sect.sectStateById[id] ?? {}
})

const activeBranch = computed<string | null>(() => {
  const raw = activePersistedState.value.branch
  return typeof raw === 'string' && raw.length > 0 ? raw : null
})

const hasConvertibleBranch = computed(() => activeBranch.value === 'tuc_gia')

const gaugeFillPercent = computed(() => {
  const cap = Math.max(1, props.sectSnapshot.gauge.capValue)
  return Math.min(100, Math.max(0, Math.round((props.sectSnapshot.gauge.primaryValue / cap) * 100)))
})

function isItemLearned(kind: 'cult' | 'box' | 'passive', id: string): boolean {
  if (kind === 'cult') return props.progression.ownedCultivationHeartMethodIds.includes(id)
  if (kind === 'box') return props.progression.ownedCombatHeartMethodIds.includes(id)
  return props.progression.unlockedPassiveIds.includes(id)
}

function submitBetrayConfirmed(): void {
  confirmBetrayOpen.value = false
  emit('action', { kind: 'betray_sect', reason: 'voluntary' })
}
</script>

<template>
  <section class="sect-panel" data-testid="sect-panel">
    <p v-if="statusMessageKey" class="status-banner" data-testid="sect-status-banner">
      {{ t(statusMessageKey) }}
    </p>

    <SectEnrollCard
      v-if="!activeSectId"
      :sect-slice="sectSnapshot.sect"
      :available-sects="sectSnapshot.availableSects"
      @action="(payload) => emit('action', payload)"
    />

    <div v-else class="sect-active-wrap" data-testid="sect-active-view">
      <article class="card">
        <div class="row-between">
          <div>
            <h3>{{ t(`sects.${activeSectId}.name`) }}</h3>
            <span v-if="activeBranch" class="meta">
              {{
                t('sects.currentBranch', {
                  branch: t(`sects.${activeSectId}.branches.${activeBranch}.name`),
                })
              }}
            </span>
          </div>
          <div class="pill-group">
            <span v-if="sectSnapshot.sect.rankId" class="pill">
              {{ t('sects.currentRank', { rank: t(`sects.ranks.${sectSnapshot.sect.rankId}`) }) }}
            </span>
            <span class="pill">
              {{ t('sects.contributionLabel', { val: Math.floor(sectSnapshot.sect.contribution) }) }}
            </span>
            <span class="pill">
              {{ t('sects.satKhiLabel', { val: Math.floor(sectSnapshot.sect.satKhi) }) }}
            </span>
          </div>
        </div>

        <div class="row-between">
          <button
            type="button"
            class="action-btn"
            data-testid="btn-sect-promote"
            @click="emit('action', { kind: 'promote_rank' })"
          >
            {{ t('sects.promoteBtn') }}
          </button>
        </div>
      </article>

      <article class="card">
        <div class="row-between">
          <strong>{{ t('sects.gaugeSection') }}: {{ t(sectSnapshot.gauge.gaugeNameKey) }}</strong>
          <span class="pill" :data-state="sectSnapshot.gauge.stateId">
            {{ t(`sects.gaugeStates.${sectSnapshot.gauge.stateId}`) }}
          </span>
        </div>
        <div class="meter-track">
          <div class="meter-fill" :style="{ width: `${gaugeFillPercent}%` }"></div>
        </div>
        <p class="desc">
          {{
            t('sects.gaugeBalance', {
              state: t(`sects.gaugeStates.${sectSnapshot.gauge.stateId}`),
              primary: Math.round(sectSnapshot.gauge.primaryValue),
              cap: sectSnapshot.gauge.capValue,
              secondary: sectSnapshot.gauge.secondaryValue,
              margin: sectSnapshot.gauge.marginValue,
            })
          }}
        </p>
      </article>

      <article class="card">
        <h4>{{ t('sects.dutiesTitle') }}</h4>
        <div class="duty-grid">
          <button
            type="button"
            class="action-btn"
            data-testid="btn-duty-weekly-chore"
            @click="emit('action', { kind: 'duty', dutyId: 'weekly_chore' })"
          >
            {{ t('sects.dutyWeeklyChore') }}
          </button>
          <button
            type="button"
            class="action-btn"
            data-testid="btn-duty-chant"
            @click="emit('action', { kind: 'duty', dutyId: 'chant' })"
          >
            {{ t('sects.dutyChant') }}
          </button>
          <button
            type="button"
            class="action-btn"
            data-testid="btn-duty-penance"
            @click="emit('action', { kind: 'duty', dutyId: 'penance' })"
          >
            {{ t('sects.dutyPenance') }}
          </button>
          <button
            v-if="hasConvertibleBranch"
            type="button"
            class="action-btn"
            data-testid="btn-duty-convert-xuat-gia"
            @click="emit('action', { kind: 'duty', dutyId: 'convert_to_xuat_gia' })"
          >
            {{ t('sects.dutyConvertXuatGia') }}
          </button>
          <button
            type="button"
            class="action-btn"
            data-testid="btn-duty-clear-lawful-exit"
            @click="emit('action', { kind: 'duty', dutyId: 'clear_lawful_exit' })"
          >
            {{ t('sects.dutyLawfulExitClear') }}
          </button>
        </div>
      </article>

      <article v-if="activeSectMeta?.content" class="card">
        <h4>{{ t('sects.unlockSectionTitle') }}</h4>
        <div class="unlock-list">
          <div
            v-for="cult in activeSectMeta.content.cultivationMethods"
            :key="cult.id"
            class="row-between"
          >
            <span>{{ t(cult.nameKey) }}</span>
            <span v-if="isItemLearned('cult', cult.id)" class="learned-tag">
              {{ t('sects.unlockedTag') }}
            </span>
            <button
              v-else
              type="button"
              class="action-btn"
              :data-testid="`btn-unlock-sect-${cult.id}`"
              @click="emit('action', { kind: 'unlock_sect_item', itemId: cult.id })"
            >
              {{ t('sects.unlockBtn') }}
            </button>
          </div>
          <div
            v-for="box in activeSectMeta.content.combatBoxes"
            :key="box.id"
            class="row-between"
          >
            <span>{{ t(box.nameKey) }}</span>
            <span v-if="isItemLearned('box', box.id)" class="learned-tag">
              {{ t('sects.unlockedTag') }}
            </span>
            <button
              v-else
              type="button"
              class="action-btn"
              :data-testid="`btn-unlock-sect-${box.id}`"
              @click="emit('action', { kind: 'unlock_sect_item', itemId: box.id })"
            >
              {{ t('sects.unlockBtn') }}
            </button>
          </div>
          <div
            v-for="passive in activeSectMeta.content.passives"
            :key="passive.passiveId"
            class="row-between"
          >
            <span>{{ t(passive.nameKey) }}</span>
            <span v-if="isItemLearned('passive', passive.passiveId)" class="learned-tag">
              {{ t('sects.unlockedTag') }}
            </span>
            <button
              v-else
              type="button"
              class="action-btn"
              :data-testid="`btn-unlock-sect-${passive.passiveId}`"
              @click="emit('action', { kind: 'unlock_sect_item', itemId: passive.passiveId })"
            >
              {{ t('sects.unlockBtn') }}
            </button>
          </div>
        </div>
      </article>

      <article class="card">
        <div class="row-between">
          <button
            type="button"
            class="action-btn"
            data-testid="btn-sect-leave-lawfully"
            @click="emit('action', { kind: 'leave_lawfully' })"
          >
            {{ t('sects.leaveLawfullyBtn') }}
          </button>
          <button
            type="button"
            class="danger-btn"
            data-testid="btn-sect-betray-open"
            @click="confirmBetrayOpen = true"
          >
            {{ t('sects.betrayBtn') }}
          </button>
        </div>

        <div v-if="confirmBetrayOpen" class="confirm-box" data-testid="sect-betray-confirm">
          <strong>{{ t('sects.betrayConfirmTitle') }}</strong>
          <p class="desc">{{ t('sects.betrayConfirmDesc', { days: rejoinCooldownDays ?? 7 }) }}</p>
          <div class="pill-group">
            <button
              type="button"
              class="danger-btn"
              data-testid="btn-sect-betray-confirm"
              @click="submitBetrayConfirmed"
            >
              {{ t('sects.betrayConfirmBtn') }}
            </button>
            <button
              type="button"
              class="action-btn"
              data-testid="btn-sect-betray-cancel"
              @click="confirmBetrayOpen = false"
            >
              {{ t('sects.betrayCancelBtn') }}
            </button>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.sect-panel,
.sect-active-wrap,
.unlock-list,
.confirm-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sect-panel {
  color: #efe5cf;
  font-size: 12px;
}
.card,
.confirm-box {
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid #35443a;
  background: #18201b;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.card h3,
.card h4 {
  margin: 0;
  color: #f0d285;
}
.row-between,
.pill-group {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
}
.duty-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.pill,
.learned-tag {
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid #425449;
  background: #202a24;
  font-size: 11px;
}
.learned-tag {
  color: #8fd19e;
  border-color: #4b7d59;
}
.meter-track {
  height: 8px;
  border-radius: 4px;
  background: #0f1512;
  border: 1px solid #334238;
  overflow: hidden;
}
.meter-fill {
  height: 100%;
  background: linear-gradient(90deg, #b88c3f, #ebd08c);
}
.status-banner {
  margin: 0;
  padding: 6px 10px;
  border-radius: 5px;
  border: 1px solid #8a4e40;
  background: #2a1815;
  color: #f4a896;
}
.desc,
.meta {
  margin: 0;
  font-size: 11px;
  color: #9fb0a4;
}
.action-btn,
.danger-btn {
  padding: 5px 10px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 11px;
}
.action-btn {
  border: 1px solid #8a7342;
  background: #2f2615;
  color: #fae19e;
}
.danger-btn {
  border: 1px solid #8f4739;
  background: #3a1a15;
  color: #f7b5a5;
}
</style>
