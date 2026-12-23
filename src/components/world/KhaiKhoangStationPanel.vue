<script setup lang="ts">
// Du Tien Dao Cliff Mining Match-3 station panel (Wave 2: replaces art_nuoi_tam).
// 6 runs/UTC day + 10 Hoat Luc, drops scaled by cong_tuong (0/50/100/150), 0 Six Arts EXP.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import { canAddStorageStack } from '@/core/equipment/InventoryBagCatalog'
import { MINING_MINIGAME_HOAT_LUC_COST } from '@/core/homestead/HomesteadSystem'
import type { KhaiKhoangGrade } from '@/core/homestead/KhaiKhoangMatch3Engine'
import KhaiKhoangMatch3Modal from './homestead/KhaiKhoangMatch3Modal.vue'
import { resolveItemIconUrlById } from '@/ui/wuxiaItemIcons'

const DROP_TIERS: readonly {
  readonly minScore: number
  readonly materials: readonly string[]
  readonly bonus: string
}[] = [
  { minScore: 0, materials: ['quang_sat', 'than_cui', 'go_tho'], bonus: 'tinh_luyen_thiet' },
  { minScore: 50, materials: ['tinh_luyen_thiet', 'go_than', 'nuoc_toi_thep'], bonus: 'doan_bao_thach' },
  { minScore: 100, materials: ['huyen_thiet_tinh', 'doan_bao_thach', 'tinh_luyen_thiet'], bonus: 'thien_tinh_thiet' },
  { minScore: 150, materials: ['thien_tinh_thiet', 'huyen_thiet_tinh', 'doan_bao_thach'], bonus: 'hoa_vi_phoi' },
]

const props = withDefaults(
  defineProps<{
    readonly congTuongScore: number
    readonly activityEnergy: number
    readonly dailyRunCount: number
    readonly dailyRunCap: number
    readonly equipment: EquipmentSlice | null
    readonly lastRewards?: Readonly<Record<string, number>> | null
  }>(),
  {
    lastRewards: null,
  },
)

const emit = defineEmits<{
  (
    e: 'completeMining',
    payload: {
      readonly grade: KhaiKhoangGrade
      readonly clearedByTile: Readonly<Record<string, number>>
      readonly veinBursts: number
      readonly coreDetonations: number
    },
  ): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const modalOpen = ref(false)

const currentTier = computed(() => {
  const s = Math.floor(props.congTuongScore)
  let matched = DROP_TIERS[0]!
  for (const tier of DROP_TIERS) {
    if (s >= tier.minScore) matched = tier
  }
  return matched
})

const dailyRemaining = computed(() => Math.max(0, props.dailyRunCap - props.dailyRunCount))
const hasWarehouseSpace = computed(() => {
  if (!props.equipment) return true
  return currentTier.value.materials.some((itemId) =>
    canAddStorageStack({ equipment: props.equipment!, itemId, amount: 1 }),
  )
})
const canLaunch = computed(
  () =>
    dailyRemaining.value > 0 &&
    props.activityEnergy + 1e-6 >= MINING_MINIGAME_HOAT_LUC_COST &&
    hasWarehouseSpace.value,
)
const ownedQty = (matId: string) => Math.max(0, Math.floor(props.equipment?.materials[matId] ?? 0))
const lastRewardEntries = computed(() => Object.entries(props.lastRewards ?? {}).filter(([, q]) => q > 0))

function handleModalComplete(payload: {
  readonly grade: KhaiKhoangGrade
  readonly clearedByTile: Readonly<Record<string, number>>
  readonly veinBursts: number
  readonly coreDetonations: number
}): void {
  modalOpen.value = false
  emit('completeMining', payload)
}
</script>

<template>
  <div class="km-section" data-testid="station-mining-panel">
    <div class="km-banner">
      <div class="km-meta">
        <strong class="km-title">{{ tr('homestead.miningMatch3.stationTitle') }}</strong>
        <span class="km-sub">
          {{ tr('homestead.miningMatch3.quotaSummary', { remaining: dailyRemaining, cap: dailyRunCap, cost: MINING_MINIGAME_HOAT_LUC_COST, score: Math.floor(congTuongScore) }) }}
        </span>
      </div>
      <WuxiaActionButton
        :filter-art="false"
        :gold="canLaunch"
        :disabled="!canLaunch"
        data-testid="btn-open-mining-match3"
        @click="modalOpen = true"
      >
        {{ tr('homestead.miningMatch3.openBtn') }}
      </WuxiaActionButton>
    </div>

    <div class="km-card">
      <strong class="km-card-title">{{ tr('homestead.miningMatch3.tierDropsTitle', { minScore: currentTier.minScore }) }}</strong>
      <div class="km-chip-row">
        <span v-for="matId in currentTier.materials" :key="matId" class="km-chip">
          <img
            v-if="resolveItemIconUrlById(matId)"
            :src="resolveItemIconUrlById(matId)!"
            alt=""
            aria-hidden="true"
            class="km-chip-icon"
          />
          {{ tr(`materials.${matId}`) }}: x{{ ownedQty(matId) }}
        </span>
        <span class="km-chip is-rare">
          <img
            v-if="resolveItemIconUrlById(currentTier.bonus)"
            :src="resolveItemIconUrlById(currentTier.bonus)!"
            alt=""
            aria-hidden="true"
            class="km-chip-icon"
          />
          {{ tr('homestead.miningMatch3.rareBonusTag', { item: tr(`materials.${currentTier.bonus}`) }) }}
        </span>
      </div>
    </div>

    <div v-if="lastRewardEntries.length > 0" class="km-card is-rewards" data-testid="mining-last-rewards">
      <strong class="km-card-title">{{ tr('homestead.miningMatch3.lastRewardsLabel') }}</strong>
      <div class="km-chip-row">
        <span v-for="[matId, qty] in lastRewardEntries" :key="matId" class="km-chip is-gain">
          <img
            v-if="resolveItemIconUrlById(matId)"
            :src="resolveItemIconUrlById(matId)!"
            alt=""
            aria-hidden="true"
            class="km-chip-icon"
          />
          {{ tr(`materials.${matId}`) }} x{{ qty }}
        </span>
      </div>
    </div>

    <KhaiKhoangMatch3Modal
      v-if="modalOpen"
      :cong-tuong-score="congTuongScore"
      @close="modalOpen = false"
      @complete="handleModalComplete"
    />
  </div>
</template>

<style scoped>
.km-section { display: flex; flex-direction: column; gap: 8px; }
.km-banner { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 11px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.5); background: rgba(242, 232, 209, 0.78); }
.km-meta { display: flex; flex-direction: column; gap: 3px; }
.km-title { font-size: 13.5px; color: #2f2112; }
.km-sub { font-size: 11.5px; color: #5c4526; }
.km-card { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.42); background: rgba(255, 250, 238, 0.8); }
.km-card.is-rewards { border-style: dashed; border-color: rgba(44, 122, 87, 0.5); background: rgba(232, 246, 238, 0.55); }
.km-card-title { font-size: 12px; color: #463218; }
.km-chip-row { display: flex; flex-wrap: wrap; gap: 5px; }
.km-chip { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; padding: 2px 7px; border-radius: 4px; background: rgba(226, 212, 180, 0.65); color: #3d2e1b; }
.km-chip-icon { width: 16px; height: 16px; object-fit: contain; flex-shrink: 0; }
.km-chip.is-rare { background: rgba(182, 122, 34, 0.16); color: #6d470d; font-weight: 700; }
.km-chip.is-gain { background: rgba(44, 122, 87, 0.16); color: #194d35; font-weight: 700; }
</style>
