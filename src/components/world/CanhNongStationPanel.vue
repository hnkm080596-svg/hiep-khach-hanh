<script setup lang="ts">
// Direct-launch Du Tien Dao Canh Nong 6x5 One-Stroke wrapper ("Nhat But Dien Canh", v3.8: zero outer station popup).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import { canAddStorageStack } from '@/core/equipment/InventoryBagCatalog'
import {
  resolveCanhNongPossibleDrops,
  type CanhNongGrade,
  type CanhNongPoolId,
} from '@/core/homestead/CanhNongSickleEngine'
import { FARM_MINIGAME_HOAT_LUC_COST } from '@/core/homestead/HomesteadSystem'
import type { SixArtKey } from '@/core/stats/CompactRealmCaps'
import CanhNongSickleModal from './homestead/CanhNongSickleModal.vue'

const props = withDefaults(
  defineProps<{
    readonly sixArts: Partial<Record<SixArtKey, { readonly score: number; readonly exp: number }>>
    readonly activityEnergy: number
    readonly dailyRunCount?: number
    readonly dailyRunCap?: number
    readonly equipment: EquipmentSlice | null
    readonly lastRewards?: Readonly<Record<string, number>> | null
  }>(),
  {
    dailyRunCount: 0,
    dailyRunCap: 0,
    lastRewards: null,
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (
    e: 'completeFarm',
    payload: {
      readonly poolId: CanhNongPoolId
      readonly grade: CanhNongGrade
      readonly harvestedByMaterial: Readonly<Record<string, number>>
      readonly hoanhTaoBursts: number
    },
  ): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const selectedPool = ref<CanhNongPoolId>('wine_grain')
const runNonce = ref(0)
const selectedMastery = computed(() =>
  selectedPool.value === 'wine_grain'
    ? Math.floor(props.sixArts.tuu_nghe?.score ?? 0)
    : Math.floor(props.sixArts.cong_tuong?.score ?? 0),
)
const dailyRemaining = computed(() => Math.max(0, Math.floor(props.activityEnergy / FARM_MINIGAME_HOAT_LUC_COST)))
const hasSpace = computed(() => {
  if (!props.equipment) return true
  return resolveCanhNongPossibleDrops(selectedPool.value, selectedMastery.value).some((c) =>
    canAddStorageStack({ equipment: props.equipment!, itemId: c.materialId, amount: 1 }),
  )
})
const canLaunch = computed(
  () => dailyRemaining.value > 0 && props.activityEnergy + 1e-6 >= FARM_MINIGAME_HOAT_LUC_COST && hasSpace.value,
)
const quotaSummaryText = computed(() =>
  tr('homestead.farmSickle.quotaSummary', {
    remaining: dailyRemaining.value,
    cost: FARM_MINIGAME_HOAT_LUC_COST,
  }),
)

function handleModalComplete(payload: {
  readonly poolId: CanhNongPoolId
  readonly grade: CanhNongGrade
  readonly harvestedByMaterial: Readonly<Record<string, number>>
  readonly hoanhTaoBursts: number
}): void {
  emit('completeFarm', payload)
  runNonce.value += 1
}
</script>

<template>
  <CanhNongSickleModal
    :key="`${selectedPool}-${runNonce}`"
    :pool-id="selectedPool"
    :mastery-score="selectedMastery"
    :allow-pool-switch="true"
    :can-start="canLaunch"
    :quota-text="quotaSummaryText"
    :last-rewards="lastRewards"
    @select-pool="(p) => (selectedPool = p)"
    @close="emit('close')"
    @complete="handleModalComplete"
  />
</template>
