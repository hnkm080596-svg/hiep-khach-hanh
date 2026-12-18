<script setup lang="ts">
// Canh Gioi panel (Phuong An 2): Automatic realm seal, Jianghu appraisal commentary, and milestone history (Zero Breakthrough gate / Combat Power).
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import { getRealmTierIndex, LIVE_REALM_IDS, type RealmId } from '@/core/foundation/realm'
import { evaluateAutomaticRealmProgress, type AutomaticRealmProgressInfo } from '@/core/stats/SelfCultivatedStats'
import type { WuxiaLucCanStatKey } from '@/ui/wuxiaChrome'
import RealmFocusCard from './RealmFocusCard.vue'
import RealmTimelineRail from './RealmTimelineRail.vue'

const props = withDefaults(
  defineProps<{
    progression?: ProgressionSlice | null
    playerRealmId?: RealmId
    playerSectId?: string | null
    insightPool?: number
    v3Contracts?: V3OwnerUiContractsBundle | null
  }>(),
  {
    progression: null,
    playerRealmId: 'postnatal',
    playerSectId: null,
    insightPool: 0,
    v3Contracts: null,
  },
)

const { t } = useI18n()

const realmId = computed<RealmId>(
  () => props.v3Contracts?.automaticRealm?.resolvedRealmId ?? props.v3Contracts?.hudHeaderAndPools.realmId ?? props.playerRealmId,
)
const normalizedCurrentRealmId = computed<RealmId>(() =>
  (LIVE_REALM_IDS as readonly string[]).includes(realmId.value) ? realmId.value : 'great_grandmaster',
)
const selectedRealmId = ref<RealmId>(normalizedCurrentRealmId.value)

watch(normalizedCurrentRealmId, (nextRealm) => {
  selectedRealmId.value = nextRealm
})

const automaticRealm = computed<AutomaticRealmProgressInfo>(
  () =>
    props.v3Contracts?.automaticRealm ??
    evaluateAutomaticRealmProgress(null, null, null, normalizedCurrentRealmId.value),
)

const lucCanValues = computed<Readonly<Record<WuxiaLucCanStatKey, number>>>(() => {
  const s = automaticRealm.value.selfStats
  return {
    tiLi: Math.floor(s.tiLi),
    shenFa: Math.floor(s.shenFa),
    genGu: Math.floor(s.genGu),
    neiLi: Math.floor(s.neiLi),
    zhiJue: Math.floor(s.zhiJue),
    jingJue: Math.floor(s.jingJue),
  }
})

const achievedMilestones = computed<readonly RealmId[]>(() => {
  const currentIdx = getRealmTierIndex(normalizedCurrentRealmId.value)
  const set = new Set<RealmId>(automaticRealm.value.achievedMilestones)
  for (const r of LIVE_REALM_IDS) {
    if (getRealmTierIndex(r) <= currentIdx) set.add(r)
  }
  return LIVE_REALM_IDS.filter((r) => set.has(r))
})

const isViewingFutureRealm = computed(
  () => getRealmTierIndex(selectedRealmId.value) > getRealmTierIndex(normalizedCurrentRealmId.value),
)

const appraisalMainLine = computed(() =>
  t(`realm.appraisal.lines.${selectedRealmId.value}.${automaticRealm.value.buildFocus}`),
)
</script>

<template>
  <section class="realm-paper-scene" data-testid="realm-breakthrough-panel">
    <div class="realm-timeline">
      <RealmTimelineRail
        :current-realm-id="normalizedCurrentRealmId"
        :selected-realm-id="selectedRealmId"
        @select="selectedRealmId = $event"
      >
        <RealmFocusCard
          :key="selectedRealmId"
          :focused-realm-id="selectedRealmId"
          :current-realm-id="normalizedCurrentRealmId"
          :build-focus="automaticRealm.buildFocus"
          :luc-can-values="lucCanValues"
        />
      </RealmTimelineRail>
    </div>

    <div class="realm-chronicle-grid">
      <section class="realm-appraisal-card" data-testid="realm-appraisal-commentary">
        <header class="realm-card-head">
          <h3>{{ t('realm.appraisal.title') }}</h3>
          <span class="realm-focus-chip">
            {{ t(`realm.appraisal.focusTags.${automaticRealm.buildFocus}`) }}
          </span>
        </header>
        <p class="realm-appraisal-prose">{{ appraisalMainLine }}</p>
        <p class="realm-appraisal-note">
          {{ isViewingFutureRealm ? t('realm.appraisal.futureNote') : t('realm.appraisal.organicNote') }}
        </p>
      </section>

      <section class="realm-history-card" data-testid="realm-milestone-history">
        <h3>{{ t('realm.history.title') }}</h3>
        <ul class="realm-history-list">
          <li
            v-for="milestone in achievedMilestones"
            :key="milestone"
            class="realm-history-item"
            :class="{ 'is-current': milestone === normalizedCurrentRealmId }"
            :data-testid="`realm-history-${milestone}`"
          >
            <span class="realm-history-seal">{{ t(`realms.${milestone}`) }}</span>
            <span class="realm-history-desc">{{ t(`realm.history.entries.${milestone}`) }}</span>
          </li>
        </ul>
      </section>
    </div>
  </section>
</template>

<style scoped>
.realm-paper-scene {
  position: relative;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  color: #392c1d;
  font-family: var(--hk-font-display, 'PC Paper Serif', serif);
}

.realm-timeline {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  isolation: isolate;
  overflow: clip;
}

.realm-chronicle-grid {
  flex: none;
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 12px;
  border-top: 1px solid #a98a4b;
  padding: 12px 16px;
  background: linear-gradient(180deg, rgba(244, 233, 208, 0.86), rgba(244, 233, 208, 0.96));
  border-radius: 4px;
}

.realm-appraisal-card,
.realm-history-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.realm-history-card {
  border-left: 1px solid rgba(169, 138, 75, 0.45);
  padding-left: 12px;
}

.realm-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.realm-appraisal-card h3,
.realm-history-card h3 {
  margin: 0;
  font-size: 16.5px;
  font-weight: 700;
  color: #2f2213;
}

.realm-focus-chip {
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(154, 114, 48, 0.16);
  border: 1px solid rgba(154, 114, 48, 0.45);
  font-size: 12px;
  font-weight: 700;
  color: #5b3811;
}

.realm-appraisal-prose {
  margin: 0;
  font-size: 14px;
  line-height: 1.48;
  color: #3b2d1b;
}

.realm-appraisal-note {
  margin: 0;
  font-size: 12.5px;
  font-style: italic;
  color: #654b27;
}

.realm-history-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.realm-history-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 13px;
  color: #46351f;
}

.realm-history-item.is-current .realm-history-seal {
  background: #24241c;
  color: #ebd6a6;
}

.realm-history-seal {
  flex: none;
  padding: 1px 8px;
  border-radius: 3px;
  border: 1px solid #a48142;
  font-size: 12px;
  font-weight: 700;
  background: rgba(235, 214, 166, 0.42);
  color: #432b10;
}

.realm-history-desc {
  line-height: 1.35;
}

@media (max-width: 780px) {
  .realm-chronicle-grid {
    grid-template-columns: 1fr;
  }

  .realm-history-card {
    border-left: 0;
    border-top: 1px solid rgba(169, 138, 75, 0.45);
    padding-left: 0;
    padding-top: 10px;
  }
}
</style>
