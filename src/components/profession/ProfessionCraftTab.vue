<script setup lang="ts">
// Five Wu Xing Professions (0 Stamina strictly), finite batch jobs, manual minigame craft, and consumables.
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import {
  DAILY_CONVOY_ORDER_CAP,
  PROFESSION_ELEMENTS,
  type ProfessionEconomySlice,
  type ProfessionElement,
  type ProfessionRecipeDef,
} from '@/core/contracts/professionEconomy'
import type { M4ActionCommand, M4UiSnapshot } from '@/core/orchestration/SessionM4Actions'
import { EQUIPMENT_SET_CATALOG } from '@/data/equipment/equipmentSetsCatalog'
import { WU_XING_GEM_CATALOG } from '@/data/equipment/gemsAndItemsCatalog'
import { PROFESSION_RECIPES } from '@/data/professions/wuXingProfessionCatalog'
import ProfessionActiveJobsBox from './ProfessionActiveJobsBox.vue'
import ProfessionConsumablesBox from './ProfessionConsumablesBox.vue'

interface Props {
  m4Snapshot: M4UiSnapshot
  equipment: EquipmentSlice
  m4NowMs: number
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'action', cmd: M4ActionCommand): void
  (e: 'openHeartMethods'): void
}>()

const { t, te } = useI18n()

let localOpSeq = 1
const selectedElementFilter = ref<'all' | ProfessionElement>('all')
const batchQtyByRecipe = reactive<Record<string, number>>({})
const manualScoreByRecipe = reactive<Record<string, number>>({})
const assistGemByRecipe = reactive<Record<string, string>>({})
const targetSetByRecipe = reactive<Record<string, string>>({})

const activeElement = computed(() => props.m4Snapshot.activeProfessionElement)
const economy = computed<ProfessionEconomySlice>(() => props.m4Snapshot.professionEconomy)

const filteredRecipes = computed(() => {
  if (selectedElementFilter.value === 'all') return PROFESSION_RECIPES
  return PROFESSION_RECIPES.filter((r) => r.element === selectedElementFilter.value)
})

const availableAssistGems = computed(() =>
  WU_XING_GEM_CATALOG.filter((gem) => (props.equipment.ownedGems[gem.gemId] ?? 0) > 0),
)

function matName(matId: string): string {
  const key = `materials.${matId}`
  return te(key) ? t(key) : matId
}

function getBatchQty(recipeId: string): number {
  return batchQtyByRecipe[recipeId] ?? 1
}

function setBatchQty(recipeId: string, raw: number): void {
  const safe = Number.isFinite(raw) ? Math.max(1, Math.min(20, Math.trunc(raw))) : 1
  batchQtyByRecipe[recipeId] = safe
}

function getManualScore(recipeId: string): number {
  return manualScoreByRecipe[recipeId] ?? 0.85
}

function setManualScore(recipeId: string, raw: number): void {
  manualScoreByRecipe[recipeId] = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0.85
}

function startJob(recipe: ProfessionRecipeDef): void {
  localOpSeq += 1
  const assistGemId = assistGemByRecipe[recipe.recipeId] || undefined
  const targetSetId = targetSetByRecipe[recipe.recipeId] || undefined
  emit('action', {
    kind: 'profession_start_job',
    recipeId: recipe.recipeId,
    quantity: getBatchQty(recipe.recipeId),
    jobId: `job_${recipe.recipeId}_${Math.trunc(props.m4NowMs)}_${localOpSeq}`,
    ...(assistGemId ? { assistGemId } : {}),
    ...(targetSetId ? { targetSetId } : {}),
  })
}

function runManualCraft(recipe: ProfessionRecipeDef): void {
  localOpSeq += 1
  emit('action', {
    kind: 'profession_manual_craft',
    recipeId: recipe.recipeId,
    minigameScore01: getManualScore(recipe.recipeId),
    instanceIdPrefix: `manual_${Math.trunc(props.m4NowMs)}_${localOpSeq}`,
  })
}
</script>

<template>
  <div class="craft-tab">
    <section class="card">
      <div class="row-between">
        <div>
          <strong>
            {{
              activeElement
                ? t('professions.activeElementLabel', {
                    element: t(`professions.elements.${activeElement}`),
                    level: economy.professionLevels[activeElement],
                    exp: economy.professionExpByElement[activeElement],
                  })
                : t('professions.noProfessionBound')
            }}
          </strong>
        </div>
        <button
          v-if="!activeElement"
          type="button"
          class="act-btn"
          data-testid="btn-open-heart-methods-from-prof"
          @click="emit('openHeartMethods')"
        >
          {{ t('professions.openHeartMethodsBtn') }}
        </button>
      </div>
      <div class="pill-row">
        <span class="pill">
          {{ t('professions.utcSilverCap', {
            used: m4Snapshot.silverDailyUsed,
            cap: m4Snapshot.silverDailyCap,
          }) }}
        </span>
        <span class="pill">
          {{ t('professions.dailyConvoyLabel', {
            used: economy.dailyConvoyCount,
            cap: DAILY_CONVOY_ORDER_CAP,
          }) }}
        </span>
      </div>
      <div class="filter-row">
        <button
          type="button"
          class="chip-btn"
          :class="{ 'is-active': selectedElementFilter === 'all' }"
          @click="selectedElementFilter = 'all'"
        >
          {{ t('professions.allElementsFilter') }}
        </button>
        <button
          v-for="el in PROFESSION_ELEMENTS"
          :key="el"
          type="button"
          class="chip-btn"
          :class="{ 'is-active': selectedElementFilter === el }"
          @click="selectedElementFilter = el"
        >
          {{ t(`professions.elements.${el}`) }} Lv{{ economy.professionLevels[el] }}
        </button>
      </div>
    </section>

    <ProfessionActiveJobsBox
      :economy="economy"
      :m4-now-ms="m4NowMs"
      @action="(cmd) => emit('action', cmd)"
    />

    <section class="card">
      <h3>{{ t('professions.recipesTitle') }}</h3>
      <div class="recipe-list">
        <article v-for="recipe in filteredRecipes" :key="recipe.recipeId" class="recipe-row">
          <div class="row-between">
            <strong>
              [{{ t(`professions.elements.${recipe.element}`) }}] {{ t(recipe.nameKey) }}
            </strong>
            <span class="meta">
              Lv{{ recipe.requiredProfLevel }} | {{ recipe.durationSeconds }}s
            </span>
          </div>
          <div class="io-line">
            <span>{{ t('professions.inputsLabel') }}:</span>
            <span v-for="(qty, matId) in recipe.inputMaterials" :key="matId" class="io-chip">
              {{ matName(String(matId)) }} {{ equipment.materials[String(matId)] ?? 0 }}/{{ qty }}
            </span>
            <span>| {{ t('professions.outputsLabel') }}:</span>
            <span v-for="(qty, matId) in recipe.outputMaterials" :key="`out_${matId}`" class="io-chip">
              {{ matName(String(matId)) }} x{{ qty }}
            </span>
            <span v-if="recipe.craftEquipment" class="io-chip">
              {{ t(`equipment.slots.${recipe.craftEquipment.slotId}`) }} T{{ recipe.craftEquipment.tierIndex }}
            </span>
            <span v-if="recipe.rewardSilver" class="io-chip">
              +{{ recipe.rewardSilver }} {{ t('professions.silverUnit') }}
            </span>
          </div>

          <div v-if="recipe.craftEquipment?.allowGemForgeAssist" class="assist-row">
            <select
              :value="assistGemByRecipe[recipe.recipeId] ?? ''"
              class="mini-select"
              :data-testid="`select-assist-gem-${recipe.recipeId}`"
              @change="assistGemByRecipe[recipe.recipeId] = ($event.target as HTMLSelectElement).value"
            >
              <option value="">{{ t('professions.noGemAssist') }}</option>
              <option v-for="gem in availableAssistGems" :key="gem.gemId" :value="gem.gemId">
                {{ t(gem.nameKey) }} ({{ equipment.ownedGems[gem.gemId] ?? 0 }})
              </option>
            </select>
            <select
              v-if="recipe.craftEquipment.setIdPool?.length"
              :value="targetSetByRecipe[recipe.recipeId] ?? ''"
              class="mini-select"
              :data-testid="`select-target-set-${recipe.recipeId}`"
              @change="targetSetByRecipe[recipe.recipeId] = ($event.target as HTMLSelectElement).value"
            >
              <option value="">{{ t('professions.defaultSetOption') }}</option>
              <option v-for="setId in recipe.craftEquipment.setIdPool" :key="setId" :value="setId">
                {{
                  EQUIPMENT_SET_CATALOG.find((s) => s.setId === setId)
                    ? t(EQUIPMENT_SET_CATALOG.find((s) => s.setId === setId)!.nameKey)
                    : setId
                }}
              </option>
            </select>
          </div>

          <div class="ctrl-row">
            <label class="mini-label">
              {{ t('professions.manualQualityLabel', { pct: Math.round(getManualScore(recipe.recipeId) * 100) }) }}
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                :value="getManualScore(recipe.recipeId)"
                :data-testid="`slider-craft-score-${recipe.recipeId}`"
                @input="setManualScore(recipe.recipeId, Number(($event.target as HTMLInputElement).value))"
              />
            </label>
            <button
              type="button"
              class="act-btn"
              :data-testid="`btn-manual-craft-${recipe.recipeId}`"
              @click="runManualCraft(recipe)"
            >
              {{ t('professions.manualCraftBtn') }}
            </button>
            <label class="mini-label">
              {{ t('professions.batchQtyLabel') }}
              <input
                type="number"
                min="1"
                max="20"
                class="qty-input"
                :value="getBatchQty(recipe.recipeId)"
                :data-testid="`input-job-qty-${recipe.recipeId}`"
                @input="setBatchQty(recipe.recipeId, Number(($event.target as HTMLInputElement).value))"
              />
            </label>
            <button
              type="button"
              class="act-btn"
              :data-testid="`btn-start-job-${recipe.recipeId}`"
              @click="startJob(recipe)"
            >
              {{ t('professions.startJobBtn') }}
            </button>
          </div>
        </article>
      </div>
    </section>

    <ProfessionConsumablesBox
      :equipment="equipment"
      :economy="economy"
      :m4-now-ms="m4NowMs"
      @action="(cmd) => emit('action', cmd)"
    />
  </div>
</template>

<style scoped>
.craft-tab {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.card {
  padding: 9px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 7px;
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
.pill-row,
.filter-row,
.io-line,
.assist-row,
.ctrl-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: 11px;
}
.pill,
.io-chip {
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid #3c4f42;
  background: #121a15;
}
.hint,
.meta {
  font-size: 11px;
  color: #a9bdb0;
}
.chip-btn,
.act-btn {
  padding: 3px 8px;
  border: 1px solid #485e4f;
  border-radius: 4px;
  background: #1f2b24;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
.chip-btn.is-active {
  border-color: #d6b262;
  color: #f4d68c;
  background: #302816;
}
.act-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.recipe-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.recipe-row {
  padding: 7px;
  border: 1px solid #2b3a31;
  border-radius: 5px;
  background: #111814;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.mini-select,
.qty-input {
  padding: 3px 6px;
  border: 1px solid #415147;
  border-radius: 4px;
  background: #18211c;
  color: #efe5cf;
  font-size: 11px;
}
.mini-select {
  min-width: 145px;
}
.qty-input {
  width: 48px;
}
.mini-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
</style>
