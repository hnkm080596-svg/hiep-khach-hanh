<script setup lang="ts">
// M4 Natal Weapon manager: non-destructive 5-type & 3-path swaps, 4 stages, 5 grades, and 13 Ming Ji.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import {
  MAX_NATAL_WEAPON_LEVEL,
  MAX_NATAL_WEAPON_STAGE,
  NATAL_WEAPON_GRADES as GRADE_ORDER,
  NATAL_WEAPON_PATHS,
  NATAL_WEAPON_TYPES,
} from '@/core/contracts/natalWeapon'
import type { RealmId } from '@/core/foundation/realm'
import type { M4ActionCommand, M4UiSnapshot } from '@/core/orchestration/SessionM4Actions'
import {
  NATAL_WEAPON_ARCHETYPES,
  NATAL_WEAPON_GRADES,
  NATAL_WEAPON_LEVEL_EXP_TABLE,
  NATAL_WEAPON_STAGES,
} from '@/data/natal-weapon/natalWeaponCatalog'
import NatalMingJiSection from './NatalMingJiSection.vue'

interface Props {
  m4Snapshot: M4UiSnapshot
  equipment: EquipmentSlice
  playerRealmId: RealmId
  statusKey?: string | null
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M4ActionCommand): void }>()
const { t } = useI18n()

const nw = computed(() => props.m4Snapshot.natalWeapon)
const currentStageSpec = computed(
  () => NATAL_WEAPON_STAGES.find((s) => s.stage === nw.value.stage) ?? NATAL_WEAPON_STAGES[0]!,
)
const nextStageSpec = computed(
  () => NATAL_WEAPON_STAGES.find((s) => s.stage === nw.value.stage + 1) ?? null,
)
const currentGradeSpec = computed(() => NATAL_WEAPON_GRADES[nw.value.grade])
const nextGrade = computed(() => {
  const idx = GRADE_ORDER.indexOf(nw.value.grade)
  return idx >= 0 && idx + 1 < GRADE_ORDER.length ? GRADE_ORDER[idx + 1]! : null
})

const currentFloorExp = computed(() => NATAL_WEAPON_LEVEL_EXP_TABLE[nw.value.level - 1] ?? 0)
const nextLevelExp = computed(() =>
  nw.value.level < MAX_NATAL_WEAPON_LEVEL
    ? (NATAL_WEAPON_LEVEL_EXP_TABLE[nw.value.level] ?? null)
    : null,
)
const expProgressPct = computed(() => {
  if (nextLevelExp.value === null) return 100
  const span = Math.max(1, nextLevelExp.value - currentFloorExp.value)
  return Math.min(100, Math.max(0, Math.round(((nw.value.exp - currentFloorExp.value) / span) * 100)))
})

const stoneCount = computed(() => props.equipment.materials.doan_bao_thach ?? 0)
const refinedIronCount = computed(() => props.equipment.materials.tinh_luyen_thiet ?? 0)
</script>

<template>
  <section class="nw-panel" data-testid="natal-weapon-panel">
    <p v-if="statusKey" class="status-banner" data-testid="natal-status-banner">
      {{ t(statusKey) }}
    </p>

    <div class="nw-grid">
      <article class="card">
        <div class="row-between">
          <h3>{{ t('natalWeapon.typeTitle') }}</h3>
          <span class="meta">{{ t(`realms.${playerRealmId}`) }}</span>
        </div>
        <p class="hint">{{ t('natalWeapon.swapPreserveHint') }}</p>
        <div class="btn-row">
          <button
            v-for="wType in NATAL_WEAPON_TYPES"
            :key="wType"
            type="button"
            class="sel-btn"
            :class="{ 'is-active': nw.weaponType === wType }"
            :data-testid="`natal-type-${wType}`"
            @click="emit('action', { kind: 'natal_select', weaponType: wType })"
          >
            {{ t(NATAL_WEAPON_ARCHETYPES[wType].nameKey) }}
          </button>
        </div>
        <p class="desc-line">{{ t(NATAL_WEAPON_ARCHETYPES[nw.weaponType].descriptionKey) }}</p>

        <h3>{{ t('natalWeapon.pathTitle') }}</h3>
        <div class="btn-row">
          <button
            v-for="path in NATAL_WEAPON_PATHS"
            :key="path"
            type="button"
            class="sel-btn"
            :class="{ 'is-active': nw.selectedPath === path }"
            :data-testid="`natal-path-${path}`"
            @click="emit('action', { kind: 'natal_select', selectedPath: path })"
          >
            {{ t(`natalWeapon.paths.${path}`) }}
          </button>
        </div>
      </article>

      <article class="card">
        <div class="row-between">
          <h3>
            {{ t('natalWeapon.stageBadge', { stage: nw.stage, name: t(currentStageSpec.nameKey) }) }}
          </h3>
          <span class="gold-pill">
            {{ t('natalWeapon.gradeBadge', {
              grade: t(currentGradeSpec.nameKey),
              mult: currentGradeSpec.statMultiplier.toFixed(2),
            }) }}
          </span>
        </div>

        <div class="exp-box">
          <div class="row-between">
            <span>{{ t('natalWeapon.levelLabel', { level: nw.level, max: MAX_NATAL_WEAPON_LEVEL }) }}</span>
            <span>
              {{
                nextLevelExp !== null
                  ? t('natalWeapon.expFraction', { cur: nw.exp, next: nextLevelExp })
                  : t('natalWeapon.expMax')
              }}
            </span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" :style="{ width: `${expProgressPct}%` }" />
          </div>
        </div>

        <div class="stage-track">
          <span
            v-for="spec in NATAL_WEAPON_STAGES"
            :key="spec.stage"
            class="stage-chip"
            :class="{ 'is-unlocked': nw.stage >= spec.stage }"
          >
            {{ spec.stage }}. {{ t(spec.nameKey) }}
          </span>
        </div>

        <div class="mat-row">
          <span>{{ t('materials.tinh_luyen_thiet') }}: {{ refinedIronCount }}</span>
          <span>{{ t('materials.doan_bao_thach') }}: {{ stoneCount }}</span>
        </div>

        <div class="action-row">
          <button
            type="button"
            class="act-btn"
            :disabled="nw.stage >= MAX_NATAL_WEAPON_STAGE"
            data-testid="btn-natal-advance-stage"
            @click="emit('action', { kind: 'natal_advance_stage' })"
          >
            {{
              nextStageSpec
                ? t('natalWeapon.advanceStageBtn', {
                    stage: nextStageSpec.stage,
                    realm: t(`realms.${nextStageSpec.minRealmId}`),
                    level: nextStageSpec.minLevel,
                  })
                : t('natalWeapon.maxStageBtn')
            }}
          </button>
          <button
            type="button"
            class="act-btn"
            :disabled="!nextGrade || currentGradeSpec.upgradeStoneCost === null"
            data-testid="btn-natal-upgrade-grade"
            @click="emit('action', { kind: 'natal_upgrade_grade' })"
          >
            {{
              nextGrade && currentGradeSpec.upgradeStoneCost !== null
                ? t('natalWeapon.upgradeGradeBtn', {
                    grade: t(NATAL_WEAPON_GRADES[nextGrade].nameKey),
                    cost: currentGradeSpec.upgradeStoneCost,
                  })
                : t('natalWeapon.maxGradeBtn')
            }}
          </button>
        </div>

        <div v-if="nextStageSpec" class="cost-hint">
          <span v-for="(qty, matId) in nextStageSpec.materialCosts" :key="matId" class="cost-chip">
            {{ t(`materials.${matId}`) }} x{{ qty }}
          </span>
        </div>
      </article>
    </div>

    <NatalMingJiSection
      :natal-weapon="nw"
      :candidates="m4Snapshot.mingJiCandidates"
      @crystallize="(characterId) => emit('action', { kind: 'natal_crystallize_mingji', characterId })"
    />
  </section>
</template>

<style scoped>
.nw-panel {
  color: #efe5cf;
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.status-banner {
  margin: 0;
  padding: 6px 10px;
  border-radius: 5px;
  border: 1px solid #8a4e40;
  background: rgba(58, 28, 22, 0.9);
  color: #f6b5a5;
}
.nw-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 10px;
}
.card {
  padding: 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card h3 {
  margin: 0;
  font-size: 13px;
  color: #e6c678;
}
.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.hint,
.desc-line,
.meta {
  margin: 0;
  font-size: 11px;
  color: #a9bdb0;
}
.btn-row,
.stage-track,
.action-row,
.mat-row,
.cost-hint {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.sel-btn,
.act-btn {
  padding: 4px 9px;
  border: 1px solid #485e4f;
  border-radius: 4px;
  background: #1f2b24;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
.sel-btn.is-active {
  border-color: #d6b262;
  background: #302816;
  color: #f4d68c;
}
.act-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.gold-pill,
.stage-chip,
.cost-chip {
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid #485e4f;
  background: #121a15;
  font-size: 11px;
}
.stage-chip.is-unlocked {
  border-color: #6b9664;
  color: #cde8c7;
}
.exp-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
}
.bar-track {
  height: 7px;
  border-radius: 99px;
  background: #0e1410;
  overflow: hidden;
  border: 1px solid #2b3b31;
}
.bar-fill {
  height: 100%;
  background: linear-gradient(90deg, #569173, #d6b262);
}
</style>
