<script setup lang="ts">
// Direct-launch Du Tien Dao Cliff Mining 8x6 Match-3 wrapper (v3.8: zero outer station popup).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import { canAddStorageStack } from '@/core/equipment/InventoryBagCatalog'
import { MINING_MINIGAME_HOAT_LUC_COST } from '@/core/homestead/HomesteadSystem'
import {
  resolveKhaiKhoangPoolCandidates,
  type KhaiKhoangGrade,
} from '@/core/homestead/KhaiKhoangMatch3Engine'
import KhaiKhoangMatch3Modal from './homestead/KhaiKhoangMatch3Modal.vue'

const props = withDefaults(
  defineProps<{
    readonly congTuongScore: number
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

const runNonce = ref(0)
const mineralCandidates = computed(() => resolveKhaiKhoangPoolCandidates(props.congTuongScore))
const dailyRemaining = computed(() => Math.max(0, Math.floor(props.activityEnergy / MINING_MINIGAME_HOAT_LUC_COST)))
const hasWarehouseSpace = computed(() => {
  if (!props.equipment) return true
  return mineralCandidates.value.some((c) =>
    canAddStorageStack({ equipment: props.equipment!, itemId: c.materialId, amount: 1 }),
  )
})
const canLaunch = computed(
  () =>
    dailyRemaining.value > 0 &&
    props.activityEnergy + 1e-6 >= MINING_MINIGAME_HOAT_LUC_COST &&
    hasWarehouseSpace.value,
)
const quotaSummaryText = computed(() =>
  tr('homestead.miningMatch3.quotaSummary', {
    remaining: dailyRemaining.value,
    cost: MINING_MINIGAME_HOAT_LUC_COST,
    score: Math.floor(props.congTuongScore),
  }),
)

function handleModalComplete(payload: {
  readonly grade: KhaiKhoangGrade
  readonly clearedByTile: Readonly<Record<string, number>>
  readonly veinBursts: number
  readonly coreDetonations: number
}): void {
  emit('completeMining', payload)
  runNonce.value += 1
}
</script>

<template>
  <KhaiKhoangMatch3Modal
    :key="runNonce"
    :cong-tuong-score="congTuongScore"
    :can-start="canLaunch"
    :quota-text="quotaSummaryText"
    :last-rewards="lastRewards"
    @close="emit('close')"
    @complete="handleModalComplete"
  />
</template>
