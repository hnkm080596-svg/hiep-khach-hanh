<script setup lang="ts">
// Du Tien Dao Herb Garden Match-2 station panel (Wave 2: replaces 6 timed plots).
// Offers 3 selectable pools scaled by y_thuat, doc_thuat, and max(tuu_nghe, cong_tuong), 6 runs/UTC day, 10 HL/run.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import { GARDEN_MINIGAME_HOAT_LUC_COST } from '@/core/homestead/HomesteadSystem'
import {
  resolveVuonDuocPoolCandidates,
  type VuonDuocGrade,
  type VuonDuocPoolId,
} from '@/core/homestead/VuonDuocMatch2Engine'
import type { SixArtKey } from '@/core/stats/CompactRealmCaps'
import VuonDuocMatch2Modal from './homestead/VuonDuocMatch2Modal.vue'

const props = withDefaults(
  defineProps<{
    readonly sixArts: Partial<Record<SixArtKey, { readonly score: number; readonly exp: number }>>
    readonly activityEnergy: number
    readonly dailyRunCount: number
    readonly dailyRunCap: number
    readonly lastRewards?: Readonly<Record<string, number>> | null
  }>(),
  {
    lastRewards: null,
  },
)

const emit = defineEmits<{
  (
    e: 'completeMatch2',
    payload: { readonly poolId: VuonDuocPoolId; readonly grade: VuonDuocGrade; readonly matchedMaterialIds: readonly string[] },
  ): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const selectedPool = ref<VuonDuocPoolId>('herb')
const modalOpen = ref(false)

function masteryForPool(poolId: VuonDuocPoolId): number {
  if (poolId === 'herb') return Math.floor(props.sixArts.y_thuat?.score ?? 0)
  if (poolId === 'poison') return Math.floor(props.sixArts.doc_thuat?.score ?? 0)
  return Math.floor(Math.max(props.sixArts.tuu_nghe?.score ?? 0, props.sixArts.cong_tuong?.score ?? 0))
}

const poolCards = computed(() =>
  (['herb', 'poison', 'crop_silk'] as const).map((poolId) => {
    const mastery = masteryForPool(poolId)
    return {
      poolId,
      mastery,
      candidates: resolveVuonDuocPoolCandidates(poolId, mastery),
    }
  }),
)

const selectedMastery = computed(() => masteryForPool(selectedPool.value))
const dailyRemaining = computed(() => Math.max(0, props.dailyRunCap - props.dailyRunCount))
const canLaunch = computed(
  () => dailyRemaining.value > 0 && props.activityEnergy + 1e-6 >= GARDEN_MINIGAME_HOAT_LUC_COST,
)
const lastRewardEntries = computed(() => Object.entries(props.lastRewards ?? {}).filter(([, q]) => q > 0))

function handleModalComplete(payload: {
  readonly poolId: VuonDuocPoolId
  readonly grade: VuonDuocGrade
  readonly matchedMaterialIds: readonly string[]
}): void {
  modalOpen.value = false
  emit('completeMatch2', payload)
}
</script>

<template>
  <div class="hg-section" data-testid="herb-garden-section">
    <div class="hg-banner">
      <div class="hg-meta">
        <strong class="hg-title">{{ tr('homestead.gardenMatch2.stationTitle') }}</strong>
        <span class="hg-sub">
          {{ tr('homestead.gardenMatch2.quotaSummary', { remaining: dailyRemaining, cap: dailyRunCap, cost: GARDEN_MINIGAME_HOAT_LUC_COST }) }}
        </span>
      </div>
      <WuxiaActionButton
        :filter-art="false"
        :gold="canLaunch"
        :disabled="!canLaunch"
        data-testid="btn-open-garden-match2"
        @click="modalOpen = true"
      >
        {{ tr('homestead.gardenMatch2.openBtn') }}
      </WuxiaActionButton>
    </div>

    <div class="hg-pools" data-testid="garden-pool-selector">
      <button
        v-for="card in poolCards"
        :key="card.poolId"
        type="button"
        class="hg-pool-card"
        :class="{ 'is-selected': selectedPool === card.poolId }"
        :data-testid="`btn-garden-pool-${card.poolId}`"
        @click="selectedPool = card.poolId"
      >
        <div class="hg-pool-top">
          <strong>{{ tr(`homestead.gardenMatch2.pools.${card.poolId}.title`) }}</strong>
          <span class="hg-scale-chip">{{ tr(`homestead.gardenMatch2.pools.${card.poolId}.scaleLabel`, { lv: card.mastery }) }}</span>
        </div>
        <span class="hg-pool-desc">{{ tr(`homestead.gardenMatch2.pools.${card.poolId}.desc`) }}</span>
        <div class="hg-preview-row">
          <span v-for="item in card.candidates.slice(0, 5)" :key="item.materialId" class="hg-mat-chip">
            {{ tr(item.nameKey) }}
          </span>
        </div>
      </button>
    </div>

    <div v-if="lastRewardEntries.length > 0" class="hg-last-rewards" data-testid="garden-last-rewards">
      <strong>{{ tr('homestead.gardenMatch2.lastRewardsLabel') }}</strong>
      <div class="hg-preview-row">
        <span v-for="[matId, qty] in lastRewardEntries" :key="matId" class="hg-mat-chip is-gain">
          {{ tr(`materials.${matId}`) }} x{{ qty }}
        </span>
      </div>
    </div>

    <Teleport to="body">
      <VuonDuocMatch2Modal
        v-if="modalOpen"
        :pool-id="selectedPool"
        :mastery-score="selectedMastery"
        @close="modalOpen = false"
        @complete="handleModalComplete"
      />
    </Teleport>
  </div>
</template>

<style scoped>
.hg-section { display: flex; flex-direction: column; gap: 8px; }
.hg-banner { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 11px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.5); background: rgba(242, 232, 209, 0.78); }
.hg-meta { display: flex; flex-direction: column; gap: 3px; }
.hg-title { font-size: 13.5px; color: #2f2112; }
.hg-sub { font-size: 11.5px; color: #5c4526; }
.hg-pools { display: flex; flex-direction: column; gap: 6px; }
.hg-pool-card { display: flex; flex-direction: column; gap: 5px; padding: 8px 10px; border-radius: 6px; border: 1.5px solid rgba(139, 104, 52, 0.44); background: rgba(255, 250, 238, 0.8); text-align: left; cursor: pointer; color: #352616; }
.hg-pool-card.is-selected { border-color: #2c7a57; background: rgba(232, 246, 238, 0.92); box-shadow: inset 0 0 0 1px rgba(44, 122, 87, 0.25); }
.hg-pool-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12.5px; }
.hg-scale-chip { font-size: 10.5px; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: rgba(44, 122, 87, 0.14); color: #194d35; }
.hg-pool-desc { font-size: 11px; color: #5e492c; }
.hg-preview-row { display: flex; flex-wrap: wrap; gap: 5px; }
.hg-mat-chip { font-size: 10.5px; padding: 1px 6px; border-radius: 4px; background: rgba(226, 212, 180, 0.65); color: #3d2e1b; }
.hg-mat-chip.is-gain { background: rgba(44, 122, 87, 0.16); color: #194d35; font-weight: 700; }
.hg-last-rewards { display: flex; flex-direction: column; gap: 4px; padding: 7px 10px; border-radius: 6px; border: 1px dashed rgba(44, 122, 87, 0.45); background: rgba(232, 246, 238, 0.55); font-size: 11.5px; }
</style>
