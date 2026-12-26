<script setup lang="ts">
// Dedicated Du Tien Dao station panel for Tuu Phuong (Wave 3 x1/x3/x5 distilling minigame)
// and Cau Ca (fishing gathering, 0 Six Arts EXP).
import { computed, ref } from 'vue'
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
  ISLAND_FISH_CATALOG,
  ISLAND_FISHING_HOAT_LUC_COST,
  WUXIA_VEGETARIAN_RECIPES,
  WUXIA_WINE_RECIPES,
  type WuxiaVegetarianDishRecipeDef,
  type WuxiaWineRecipeDef,
} from '@/data/professions/wineFishSilkCatalog'
import { getFishingDockById } from '@/data/world/fishingDockCatalog'
import TuuPhuongDistillModal from './homestead/TuuPhuongDistillModal.vue'
import { resolveItemIconUrlById } from '@/ui/wuxiaItemIcons'

const props = defineProps<{
  readonly spotId: 'art_tuu_nghe' | 'art_cau_ca'
  readonly tuuNgheScore: number
  readonly activityEnergy: number
  readonly equipment: EquipmentSlice | null
  readonly foodStatGained: number
  readonly blocksAlcoholConsumables?: boolean
  readonly blocksMeatConsumables?: boolean
  readonly activeFishingDockId?: string | null
  readonly spiritShoalCooldownSec?: number
}>()

const emit = defineEmits<{
  (
    e: 'brewWine',
    payload: {
      readonly recipeId: string
      readonly batchCount: CraftBatchSize
      readonly minigameGrade: CraftMinigameGrade
    },
  ): void
  (e: 'catchFish'): void
  (e: 'sellFish', fishId: string): void
  (e: 'consumeFoodWine', itemId: string): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const selectedBatch = ref<CraftBatchSize>(1)
const activeWineRecipe = ref<WuxiaWineRecipeDef | null>(null)
const silver = computed(() => Math.floor(props.equipment?.silver ?? 0))
const materials = computed(() => props.equipment?.materials ?? {})
const ownedCount = (itemId: string) => Math.max(0, Math.floor(materials.value[itemId] ?? 0))

function formatBrewReqTier(requiredProfLevel: number): string {
  const req = resolveSixArtRequiredTier(requiredProfLevel)
  return req.subPct > 0
    ? tr('homestead.brewery.reqLevelPct', { tier: req.tier, pct: req.subPct })
    : tr('homestead.brewery.reqLevel', { tier: req.tier })
}

function canBrew(recipe: WuxiaWineRecipeDef | WuxiaVegetarianDishRecipeDef): boolean {
  const b = selectedBatch.value
  if (props.tuuNgheScore < recipe.requiredProfLevel) return false
  if (props.activityEnergy + 1e-6 < recipe.hoatLucCost * b || silver.value < recipe.silverCost * b) return false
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

function openBrewMinigame(recipe: WuxiaWineRecipeDef): void {
  if (!canBrew(recipe)) return
  activeWineRecipe.value = recipe
}

function prepareVegetarianDish(dish: WuxiaVegetarianDishRecipeDef): void {
  if (!canBrew(dish)) return
  emit('brewWine', {
    recipeId: dish.id,
    batchCount: selectedBatch.value,
    minigameGrade: 'good',
  })
}

function handleBrewComplete(payload: { readonly grade: CraftMinigameGrade }): void {
  const recipe = activeWineRecipe.value
  activeWineRecipe.value = null
  if (!recipe) return
  emit('brewWine', {
    recipeId: recipe.id,
    batchCount: selectedBatch.value,
    minigameGrade: payload.grade,
  })
}

const activeDock = computed(() => getFishingDockById(props.activeFishingDockId))
const shoalCooldownSec = computed(() => Math.max(0, Math.floor(props.spiritShoalCooldownSec ?? 0)))
const canCastLine = computed(
  () => props.activityEnergy + 1e-6 >= ISLAND_FISHING_HOAT_LUC_COST && shoalCooldownSec.value <= 0,
)
const isRegionalSpecialty = (fishId: string): boolean => (activeDock.value?.speciesWeightMultipliers[fishId] ?? 1) > 1

const WINE_OUTPUT_IDS = new Set([
  ...WUXIA_WINE_RECIPES.map((r) => r.outputItemId),
  ...WUXIA_VEGETARIAN_RECIPES.map((r) => r.outputItemId),
])
const ALCOHOL_OUTPUT_IDS = new Set(WUXIA_WINE_RECIPES.map((r) => r.outputItemId))
const ownedWinesAndTea = computed(() =>
  Object.entries(materials.value)
    .filter(([id, count]) => count > 0 && WINE_OUTPUT_IDS.has(id))
    .map(([id, count]) => ({ id, count: Math.floor(count), isAlcohol: ALCOHOL_OUTPUT_IDS.has(id) })),
)
</script>

<template>
  <div v-if="spotId === 'art_tuu_nghe'" class="bfs-section" data-testid="station-brewery-panel">
    <p v-if="blocksAlcoholConsumables" class="bfs-precept-warn" data-testid="brewery-alcohol-precept-warn">
      {{ tr('homestead.brewery.shaolinPreceptWarning') }}
    </p>
    <div class="bfs-batch-bar">
      <span class="bfs-batch-lbl">{{ tr('homestead.craftMinigames.batchLabel') }}</span>
      <div class="bfs-batch-btns">
        <button
          v-for="batch in CRAFT_BATCH_SIZES"
          :key="batch"
          type="button"
          class="bfs-batch-btn"
          :class="{ 'is-active': selectedBatch === batch }"
          :data-testid="`btn-brew-batch-${batch}`"
          @click="selectedBatch = batch"
        >
          x{{ batch }}
        </button>
      </div>
    </div>

    <div class="bfs-list">
      <div v-for="recipe in WUXIA_WINE_RECIPES" :key="recipe.id" class="bfs-card" :data-testid="`wine-recipe-${recipe.id}`">
        <img
          v-if="resolveItemIconUrlById(recipe.outputItemId)"
          :src="resolveItemIconUrlById(recipe.outputItemId)!"
          alt=""
          aria-hidden="true"
          class="bfs-thumb"
        />
        <div class="bfs-meta">
          <div class="bfs-title-row">
            <strong class="bfs-name">{{ tr(recipe.nameKey) }} x{{ recipe.outputQty * selectedBatch }}</strong>
            <span class="bfs-exp-badge" :data-testid="`wine-exp-badge-${recipe.id}`">
              {{ tr('homestead.brewery.expBadge', { exp: recipe.profExpGain * selectedBatch }) }}
            </span>
            <span class="bfs-tag bfs-tag--alc">{{ tr('homestead.brewery.alcoholTag') }}</span>
            <span v-if="tuuNgheScore < recipe.requiredProfLevel" class="bfs-lock">
              {{ formatBrewReqTier(recipe.requiredProfLevel) }}
            </span>
          </div>
          <div class="bfs-ing-row">
            <span
              v-for="ing in recipe.ingredients"
              :key="`${recipe.id}-${ing.itemId}`"
              class="bfs-ing"
              :class="{ 'is-missing': ownedCount(ing.itemId) < ing.qty * selectedBatch }"
            >
              <img v-if="resolveItemIconUrlById(ing.itemId)" :src="resolveItemIconUrlById(ing.itemId)!" alt="" aria-hidden="true" class="bfs-mini-icon" />
              {{ tr(`materials.${ing.itemId}`) }} {{ ownedCount(ing.itemId) }}/{{ ing.qty * selectedBatch }}
            </span>
          </div>
          <div class="bfs-sub-row">
            <span>{{ tr('homestead.brewery.costSummary', { hoatLuc: recipe.hoatLucCost * selectedBatch, silver: recipe.silverCost * selectedBatch, mood: recipe.moodRecovery }) }}</span>
            <span>{{ tr('homestead.brewery.ownedCount', { qty: ownedCount(recipe.outputItemId) }) }}</span>
          </div>
        </div>
        <WuxiaActionButton
          :filter-art="false"
          :gold="canBrew(recipe)"
          :disabled="!canBrew(recipe)"
          :data-testid="`btn-brew-${recipe.id}`"
          @click="openBrewMinigame(recipe)"
        >
          {{ tr('homestead.brewery.brewBtn') }}
        </WuxiaActionButton>
      </div>
      <div
        v-for="dish in WUXIA_VEGETARIAN_RECIPES"
        :key="dish.id"
        class="bfs-card"
        :data-testid="`veg-recipe-${dish.id}`"
      >
        <img
          v-if="resolveItemIconUrlById(dish.outputItemId)"
          :src="resolveItemIconUrlById(dish.outputItemId)!"
          alt=""
          aria-hidden="true"
          class="bfs-thumb"
        />
        <div class="bfs-meta">
          <div class="bfs-title-row">
            <strong class="bfs-name">{{ tr(dish.nameKey) }} x{{ dish.outputQty * selectedBatch }}</strong>
            <span class="bfs-exp-badge" :data-testid="`veg-exp-badge-${dish.id}`">
              {{ tr('homestead.brewery.expBadge', { exp: dish.profExpGain * selectedBatch }) }}
            </span>
            <span class="bfs-tag bfs-tag--veg" :data-testid="`veg-tag-${dish.id}`">
              {{ tr('homestead.brewery.vegetarianTag') }}
            </span>
            <span v-if="tuuNgheScore < dish.requiredProfLevel" class="bfs-lock">
              {{ formatBrewReqTier(dish.requiredProfLevel) }}
            </span>
          </div>
          <div class="bfs-ing-row">
            <span
              v-for="ing in dish.ingredients"
              :key="`${dish.id}-${ing.itemId}`"
              class="bfs-ing"
              :class="{ 'is-missing': ownedCount(ing.itemId) < ing.qty * selectedBatch }"
            >
              <img v-if="resolveItemIconUrlById(ing.itemId)" :src="resolveItemIconUrlById(ing.itemId)!" alt="" aria-hidden="true" class="bfs-mini-icon" />
              {{ tr(`materials.${ing.itemId}`) }} {{ ownedCount(ing.itemId) }}/{{ ing.qty * selectedBatch }}
            </span>
          </div>
          <div class="bfs-sub-row">
            <span>{{ tr('homestead.brewery.costSummary', { hoatLuc: dish.hoatLucCost * selectedBatch, silver: dish.silverCost * selectedBatch, mood: dish.moodRecovery }) }}</span>
            <span>{{ tr('homestead.brewery.ownedCount', { qty: ownedCount(dish.outputItemId) }) }}</span>
          </div>
        </div>
        <WuxiaActionButton
          :filter-art="false"
          :gold="canBrew(dish)"
          :disabled="!canBrew(dish)"
          :data-testid="`btn-brew-${dish.id}`"
          @click="prepareVegetarianDish(dish)"
        >
          {{ tr('homestead.brewery.brewDishBtn') }}
        </WuxiaActionButton>
      </div>
    </div>

    <TuuPhuongDistillModal
      v-if="activeWineRecipe"
      :recipe-name="tr(activeWineRecipe.nameKey)"
      :batch-count="selectedBatch"
      @close="activeWineRecipe = null"
      @complete="handleBrewComplete"
    />

    <div class="bfs-divider">
      <h4 class="bfs-subtitle">{{ tr('homestead.station.wineTitle', { gained: foodStatGained, cap: 12 }) }}</h4>
      <p v-if="ownedWinesAndTea.length === 0" class="bfs-hint">{{ tr('homestead.station.noOwnedWineFood') }}</p>
      <div v-else class="bfs-owned-list">
        <div v-for="entry in ownedWinesAndTea" :key="entry.id" class="bfs-owned-row">
          <span class="bfs-owned-label">
            <img v-if="resolveItemIconUrlById(entry.id)" :src="resolveItemIconUrlById(entry.id)!" alt="" aria-hidden="true" class="bfs-mini-icon bfs-mini-icon--owned" />
            {{ tr(`materials.${entry.id}`) }} (x{{ entry.count }})
            <span
              v-if="entry.isAlcohol && blocksAlcoholConsumables"
              class="bfs-precept-chip"
              :data-testid="`precept-lock-alcohol-${entry.id}`"
            >
              {{ tr('homestead.brewery.alcoholTag') }}
            </span>
          </span>
          <WuxiaActionButton
            :filter-art="false"
            :gold="false"
            :disabled="entry.isAlcohol && Boolean(blocksAlcoholConsumables)"
            :data-testid="`btn-consume-item-${entry.id}`"
            @click="emit('consumeFoodWine', entry.id)"
          >
            {{ tr('homestead.station.consumeBtn') }}
          </WuxiaActionButton>
        </div>
      </div>
    </div>
  </div>

  <div v-else class="bfs-section" data-testid="station-fishing-panel">
    <p v-if="blocksMeatConsumables" class="bfs-precept-warn" data-testid="fishing-meat-precept-warn">
      {{ tr('homestead.fishing.shaolinPreceptWarning') }}
    </p>
    <div class="bfs-banner">
      <div class="bfs-meta">
        <div class="bfs-title-row">
          <strong class="bfs-name">{{ activeDock ? tr(activeDock.nameKey) : tr('homestead.fishing.title') }}</strong>
          <span v-if="activeDock?.tier === 'spirit_shoal'" class="bfs-exp-badge" data-testid="fishing-spirit-shoal-badge">
            {{ tr('homestead.fishing.spiritShoalBadge') }}
          </span>
          <span v-if="shoalCooldownSec > 0" class="bfs-lock" data-testid="fishing-spirit-shoal-cooldown">
            {{ tr('homestead.fishing.spiritShoalCooldown', { sec: shoalCooldownSec }) }}
          </span>
        </div>
        <span class="bfs-sub-text">
          {{ tr('homestead.fishing.costSummary', { hoatLuc: ISLAND_FISHING_HOAT_LUC_COST }) }}
        </span>
      </div>
      <WuxiaActionButton
        :filter-art="false"
        :gold="canCastLine"
        :disabled="!canCastLine"
        data-testid="btn-cast-fishing-line"
        @click="emit('catchFish')"
      >
        {{ shoalCooldownSec > 0 ? tr('homestead.fishing.spiritShoalCooldown', { sec: shoalCooldownSec }) : tr('homestead.fishing.castBtn') }}
      </WuxiaActionButton>
    </div>

    <div class="bfs-list">
      <div v-for="fish in ISLAND_FISH_CATALOG" :key="fish.id" class="bfs-card" :data-testid="`fish-species-${fish.id}`">
        <img
          v-if="resolveItemIconUrlById(fish.id)"
          :src="resolveItemIconUrlById(fish.id)!"
          alt=""
          aria-hidden="true"
          class="bfs-thumb"
        />
        <div class="bfs-meta">
          <div class="bfs-title-row">
            <strong class="bfs-name">{{ tr(fish.nameKey) }}</strong>
            <span class="bfs-tag">{{ tr(`equipment.rarities.${fish.rarity}`) }}</span>
            <span v-if="isRegionalSpecialty(fish.id)" class="bfs-exp-badge" :data-testid="`fish-specialty-badge-${fish.id}`">{{ tr('homestead.fishing.specialtyBadge') }}</span>
            <span class="bfs-qty-badge">x{{ ownedCount(fish.id) }}</span>
          </div>
          <div class="bfs-sub-row">
            <span>{{ tr('homestead.fishing.speciesStats', { sell: fish.sellSilver, mood: fish.moodRecovery, hp: fish.hpRecovery }) }}</span>
          </div>
        </div>
        <div v-if="ownedCount(fish.id) > 0" class="bfs-row-actions">
          <span v-if="blocksMeatConsumables" class="bfs-precept-chip" :data-testid="`precept-lock-meat-${fish.id}`">
            {{ tr('homestead.fishing.meatRestrictedBadge') }}
          </span>
          <WuxiaActionButton
            :filter-art="false"
            :gold="false"
            :disabled="Boolean(blocksMeatConsumables)"
            :data-testid="`btn-eat-fish-${fish.id}`"
            @click="emit('consumeFoodWine', fish.id)"
          >
            {{ tr('homestead.fishing.eatBtn') }}
          </WuxiaActionButton>
          <WuxiaActionButton :filter-art="false" :gold="true" :data-testid="`btn-sell-fish-${fish.id}`" @click="emit('sellFish', fish.id)">
            {{ tr('homestead.fishing.sellBtn', { silver: fish.sellSilver }) }}
          </WuxiaActionButton>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.bfs-section { display: flex; flex-direction: column; gap: 8px; }
.bfs-batch-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 9px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.42); background: rgba(242, 232, 209, 0.72); }
.bfs-batch-lbl { font-size: 12px; font-weight: 700; color: #463218; }
.bfs-batch-btns { display: flex; gap: 6px; }
.bfs-batch-btn { padding: 3px 10px; border-radius: 5px; border: 1px solid rgba(139, 104, 52, 0.52); background: rgba(255, 250, 238, 0.85); font-size: 12px; font-weight: 700; color: #463218; cursor: pointer; }
.bfs-batch-btn.is-active { background: #2c7a57; border-color: #1f5c41; color: #fffaf0; }
.bfs-hint { margin: 0; font-size: 11.5px; color: #5b4324; }
.bfs-banner {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 9px 11px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.5);
  background: rgba(242, 232, 209, 0.78);
}
.bfs-list { display: flex; flex-direction: column; gap: 6px; max-height: 290px; overflow-y: auto; padding-right: 2px; }
.bfs-card {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 7px 10px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.42);
  background: rgba(255, 250, 238, 0.78);
}
.bfs-thumb {
  width: 36px; height: 36px; object-fit: contain; flex-shrink: 0; border-radius: 5px;
  border: 1px solid rgba(139, 104, 52, 0.48); background: rgba(20, 24, 22, 0.88); padding: 2px;
}
.bfs-card--block { flex-direction: column; align-items: flex-start; gap: 6px; }
.bfs-meta { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1; }
.bfs-title-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12.5px; }
.bfs-name { color: #2f2112; font-size: 13px; }
.bfs-exp-badge { font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 999px; background: rgba(33, 110, 71, 0.16); color: #1a5c3a; }
.bfs-tag { font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 999px; background: rgba(139, 104, 52, 0.16); color: #5e4118; }
.bfs-tag--alc { background: rgba(164, 72, 34, 0.14); color: #7e2f12; }
.bfs-tag--veg { background: rgba(34, 122, 74, 0.16); color: #165e37; }
.bfs-precept-warn {
  margin: 0;
  padding: 7px 10px;
  border-radius: 6px;
  border: 1px solid rgba(176, 84, 38, 0.55);
  background: rgba(255, 236, 208, 0.88);
  color: #7c2b0e;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.4;
}
.bfs-precept-chip {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(164, 52, 34, 0.15);
  color: #8c2419;
  margin-left: 4px;
}
.bfs-qty-badge { font-size: 11px; font-weight: 700; color: #225c42; }
.bfs-lock { font-size: 10.5px; font-weight: 700; color: #8c2419; }
.bfs-sub-text { font-size: 11.5px; color: #5c4526; }
.bfs-ing-row { display: flex; flex-wrap: wrap; gap: 6px; }
.bfs-ing { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: #3d2e1b; padding: 1px 6px; border-radius: 4px; background: rgba(226, 212, 180, 0.65); }
.bfs-mini-icon { width: 15px; height: 15px; object-fit: contain; flex-shrink: 0; border-radius: 3px; background: rgba(20, 24, 22, 0.72); }
.bfs-mini-icon--owned { width: 22px; height: 22px; padding: 1px; border: 1px solid rgba(139, 104, 52, 0.42); }
.bfs-owned-label { display: inline-flex; align-items: center; gap: 6px; min-width: 0; flex-wrap: wrap; }
.bfs-ing.is-missing { color: #8c2419; background: rgba(196, 72, 54, 0.12); }
.bfs-sub-row { display: flex; justify-content: space-between; gap: 8px; font-size: 11px; color: #5f4b2f; flex-wrap: wrap; }
.bfs-row-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
.bfs-divider { display: flex; flex-direction: column; gap: 6px; padding-top: 8px; border-top: 1px dashed rgba(139, 104, 52, 0.38); }
.bfs-subtitle { margin: 0; font-size: 13px; color: #463218; }
.bfs-owned-list { display: flex; flex-direction: column; gap: 5px; max-height: 110px; overflow-y: auto; }
.bfs-owned-row {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 5px 8px; border-radius: 5px; border: 1px solid rgba(139, 104, 52, 0.35);
  background: rgba(255, 250, 238, 0.7); font-size: 12px;
}
</style>
