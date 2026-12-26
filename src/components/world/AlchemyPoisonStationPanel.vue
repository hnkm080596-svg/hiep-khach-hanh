<script setup lang="ts">
// Dedicated Lo Dan (y_thuat) & Doc That (doc_thuat) crafting panel (Wave 3: x1/x3/x5 batch + crafting minigames).
// Strictly craft-only EXP with real medicinal/toxic herbs, Hoat Luc, and Silver (zero no-material practice button).
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import { canAddStorageStack } from '@/core/equipment/InventoryBagCatalog'
import {
  CRAFT_BATCH_SIZES,
  type CraftBatchSize,
  type CraftMinigameGrade,
} from '@/core/homestead/CraftMinigameGradePolicy'
import { resolveSixArtRequiredTier } from '@/core/six-arts/SixArtsSystem'
import {
  listRecipesByProfession,
  type AlchemyPoisonProfessionId,
  type AlchemyPoisonRecipeDef,
} from '@/data/professions/alchemyPoisonRecipes'
import { getRealHerbIconPath } from '@/data/professions/realHerbsCatalog'
import { resolveItemIconUrlById } from '@/ui/wuxiaItemIcons'
import DocThatDistillModal from './homestead/DocThatDistillModal.vue'
import LoDanAlchemyModal from './homestead/LoDanAlchemyModal.vue'

const props = defineProps<{
  readonly profession: AlchemyPoisonProfessionId
  readonly professionScore: number
  readonly activityEnergy: number
  readonly equipment: EquipmentSlice | null
}>()

const emit = defineEmits<{
  (
    e: 'craftRecipe',
    payload: {
      readonly recipeId: string
      readonly batchCount: CraftBatchSize
      readonly receipt: object
      readonly minigameGrade: CraftMinigameGrade
    },
  ): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const selectedBatch = ref<CraftBatchSize>(1)
const activeRecipe = ref<AlchemyPoisonRecipeDef | null>(null)

watch(
  () => props.profession,
  () => {
    selectedBatch.value = 1
    activeRecipe.value = null
  },
)

function formatReqProfTier(requiredProfLevel: number): string {
  const req = resolveSixArtRequiredTier(requiredProfLevel)
  return req.subPct > 0
    ? tr('homestead.alchemy.reqProfLevelPct', { tier: req.tier, pct: req.subPct })
    : tr('homestead.alchemy.reqProfLevel', { tier: req.tier })
}
const recipes = computed<readonly AlchemyPoisonRecipeDef[]>(() => listRecipesByProfession(props.profession))
const silver = computed(() => Math.floor(props.equipment?.silver ?? 0))
const materials = computed(() => props.equipment?.materials ?? {})

function ownedCount(itemId: string): number {
  return Math.max(0, Math.floor(materials.value[itemId] ?? 0))
}

function canCraft(recipe: AlchemyPoisonRecipeDef): boolean {
  const b = selectedBatch.value
  if (props.professionScore < recipe.requiredProfLevel) return false
  if (props.activityEnergy + 1e-6 < recipe.hoatLucCost * b) return false
  if (silver.value < recipe.silverCost * b) return false
  if (
    props.equipment &&
    !canAddStorageStack({
      equipment: props.equipment,
      itemId: recipe.outputItemId,
      amount: recipe.outputQty * b,
    })
  ) {
    return false
  }
  return recipe.ingredients.every((ing) => ownedCount(ing.itemId) >= ing.qty * b)
}

function openCraftMinigame(recipe: AlchemyPoisonRecipeDef): void {
  if (!canCraft(recipe)) return
  activeRecipe.value = recipe
}

function handleMinigameComplete(payload: { readonly receipt: object; readonly grade: CraftMinigameGrade }): void {
  const recipe = activeRecipe.value
  activeRecipe.value = null
  if (!recipe) return
  emit('craftRecipe', {
    recipeId: recipe.id,
    batchCount: selectedBatch.value,
    receipt: payload.receipt,
    minigameGrade: payload.grade,
  })
}

function recipeIcon(recipe: AlchemyPoisonRecipeDef): string {
  return resolveItemIconUrlById(recipe.outputItemId) ?? recipe.iconPath
}

function ingredientIcon(itemId: string): string {
  return (
    resolveItemIconUrlById(itemId) ??
    getRealHerbIconPath(itemId) ??
    '/assets/ui/wuxia-ui/icons/herbs/cam_thao.png'
  )
}

const activeIngredients = computed(() =>
  activeRecipe.value?.ingredients.map((ing) => ({
    itemId: ing.itemId,
    name: tr(`materials.${ing.itemId}`),
    iconPath: ingredientIcon(ing.itemId),
  })),
)
</script>

<template>
  <div class="alchemy-section" :data-testid="`alchemy-panel-${profession}`">
    <div class="alchemy-batch-bar">
      <span class="alchemy-batch-lbl">{{ tr('homestead.craftMinigames.batchLabel') }}</span>
      <div class="alchemy-batch-btns">
        <button
          v-for="batch in CRAFT_BATCH_SIZES"
          :key="batch"
          type="button"
          class="alchemy-batch-btn"
          :class="{ 'is-active': selectedBatch === batch }"
          :data-testid="`btn-alchemy-batch-${batch}`"
          @click="selectedBatch = batch"
        >
          x{{ batch }}
        </button>
      </div>
    </div>

    <div class="alchemy-list">
      <div
        v-for="recipe in recipes"
        :key="recipe.id"
        class="alchemy-row"
        :data-testid="`alchemy-recipe-${recipe.id}`"
      >
        <img :src="recipeIcon(recipe)" :alt="tr(recipe.nameKey)" class="alchemy-icon" />
        <div class="alchemy-meta">
          <div class="alchemy-title-row">
            <strong class="alchemy-name">{{ tr(recipe.nameKey) }}</strong>
            <span class="alchemy-qty">x{{ recipe.outputQty * selectedBatch }}</span>
            <span class="alchemy-badge">{{ tr(`homestead.alchemy.categories.${recipe.category}`) }}</span>
            <span v-if="professionScore < recipe.requiredProfLevel" class="alchemy-lock">
              {{ formatReqProfTier(recipe.requiredProfLevel) }}
            </span>
          </div>
          <div class="alchemy-ing-row">
            <span
              v-for="ing in recipe.ingredients"
              :key="`${recipe.id}-${ing.itemId}`"
              class="alchemy-ing"
              :class="{ 'is-missing': ownedCount(ing.itemId) < ing.qty * selectedBatch }"
            >
              <img :src="ingredientIcon(ing.itemId)" :alt="tr(`materials.${ing.itemId}`)" class="alchemy-ing-icon" />
              <span>{{ tr(`materials.${ing.itemId}`) }} {{ ownedCount(ing.itemId) }}/{{ ing.qty * selectedBatch }}</span>
            </span>
          </div>
          <div class="alchemy-cost-row">
            <span>{{ tr('homestead.alchemy.costSummary', { hoatLuc: recipe.hoatLucCost * selectedBatch, silver: recipe.silverCost * selectedBatch, exp: recipe.profExpGain * selectedBatch }) }}</span>
            <span>{{ tr('homestead.alchemy.ownedOutput', { qty: ownedCount(recipe.outputItemId) }) }}</span>
          </div>
        </div>
        <WuxiaActionButton
          :filter-art="false"
          :gold="canCraft(recipe)"
          :disabled="!canCraft(recipe)"
          :data-testid="`btn-craft-${recipe.id}`"
          @click="openCraftMinigame(recipe)"
        >
          {{ tr('homestead.alchemy.craftBtn') }}
        </WuxiaActionButton>
      </div>
    </div>

    <LoDanAlchemyModal
      v-if="activeRecipe && profession === 'y_thuat'"
      :recipe-name="tr(activeRecipe.nameKey)"
      :batch-count="selectedBatch"
      :recipe-icon-path="recipeIcon(activeRecipe)"
      :ingredients="activeIngredients"
      @close="activeRecipe = null"
      @complete="handleMinigameComplete"
    />
    <DocThatDistillModal
      v-else-if="activeRecipe && profession === 'doc_thuat'"
      :recipe-name="tr(activeRecipe.nameKey)"
      :batch-count="selectedBatch"
      :recipe-icon-path="recipeIcon(activeRecipe)"
      @close="activeRecipe = null"
      @complete="handleMinigameComplete"
    />
  </div>
</template>

<style scoped>
.alchemy-section { display: flex; flex-direction: column; gap: 8px; }
.alchemy-batch-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 9px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.42); background: rgba(242, 232, 209, 0.72); }
.alchemy-batch-lbl { font-size: 12px; font-weight: 700; color: #463218; }
.alchemy-batch-btns { display: flex; gap: 6px; }
.alchemy-batch-btn { padding: 3px 10px; border-radius: 5px; border: 1px solid rgba(139, 104, 52, 0.52); background: rgba(255, 250, 238, 0.85); font-size: 12px; font-weight: 700; color: #463218; cursor: pointer; }
.alchemy-batch-btn.is-active { background: #2c7a57; border-color: #1f5c41; color: #fffaf0; }
.alchemy-list { display: flex; flex-direction: column; gap: 6px; max-height: 330px; overflow-y: auto; padding-right: 2px; }
.alchemy-row {
  display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; align-items: center; gap: 10px;
  padding: 7px 10px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.42); background: rgba(255, 250, 238, 0.78);
}
.alchemy-icon { width: 42px; height: 42px; border-radius: 5px; object-fit: cover; border: 1px solid rgba(139, 104, 52, 0.6); background: #141916; }
.alchemy-meta { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.alchemy-title-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12.5px; }
.alchemy-name { color: #2f2112; }
.alchemy-qty { font-size: 11px; font-weight: 700; color: #6c4d18; }
.alchemy-badge { font-size: 10.5px; padding: 1px 6px; border-radius: 999px; background: rgba(48, 86, 67, 0.14); color: #20523d; font-weight: 700; }
.alchemy-lock { font-size: 10.5px; color: #8c2419; font-weight: 700; }
.alchemy-ing-row { display: flex; flex-wrap: wrap; gap: 6px; }
.alchemy-ing {
  display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: #3d2e1b;
  padding: 1px 6px; border-radius: 4px; background: rgba(226, 212, 180, 0.65);
}
.alchemy-ing.is-missing { color: #8c2419; background: rgba(196, 72, 54, 0.12); }
.alchemy-ing-icon { width: 16px; height: 16px; border-radius: 3px; object-fit: cover; }
.alchemy-cost-row { display: flex; justify-content: space-between; gap: 8px; font-size: 11px; color: #5f4b2f; }
</style>
