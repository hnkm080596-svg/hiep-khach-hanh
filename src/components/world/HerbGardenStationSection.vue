<script setup lang="ts">
// Direct-launch Du Tien Dao Herb Garden 5x4 Match-2 wrapper (v3.8: zero outer station popup).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { GARDEN_MINIGAME_HOAT_LUC_COST } from '@/core/homestead/HomesteadSystem'
import type { VuonDuocGrade, VuonDuocPoolId } from '@/core/homestead/VuonDuocMatch2Engine'
import type { SixArtKey } from '@/core/stats/CompactRealmCaps'
import VuonDuocMatch2Modal from './homestead/VuonDuocMatch2Modal.vue'

const props = withDefaults(
  defineProps<{
    readonly sixArts: Partial<Record<SixArtKey, { readonly score: number; readonly exp: number }>>
    readonly activityEnergy: number
    readonly dailyRunCount?: number
    readonly dailyRunCap?: number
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
    e: 'completeMatch2',
    payload: { readonly poolId: VuonDuocPoolId; readonly grade: VuonDuocGrade; readonly matchedMaterialIds: readonly string[] },
  ): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const selectedPool = ref<VuonDuocPoolId>('herb')
const runNonce = ref(0)

const selectedMastery = computed(() =>
  selectedPool.value === 'herb'
    ? Math.floor(props.sixArts.y_thuat?.score ?? 0)
    : Math.floor(props.sixArts.doc_thuat?.score ?? 0),
)
const dailyRemaining = computed(() => Math.max(0, Math.floor(props.activityEnergy / GARDEN_MINIGAME_HOAT_LUC_COST)))
const canLaunch = computed(
  () => dailyRemaining.value > 0 && props.activityEnergy + 1e-6 >= GARDEN_MINIGAME_HOAT_LUC_COST,
)
const quotaSummaryText = computed(() =>
  tr('homestead.gardenMatch2.quotaSummary', {
    remaining: dailyRemaining.value,
    cost: GARDEN_MINIGAME_HOAT_LUC_COST,
  }),
)

function handleModalComplete(payload: {
  readonly poolId: VuonDuocPoolId
  readonly grade: VuonDuocGrade
  readonly matchedMaterialIds: readonly string[]
}): void {
  emit('completeMatch2', payload)
  runNonce.value += 1
}
</script>

<template>
  <VuonDuocMatch2Modal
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
