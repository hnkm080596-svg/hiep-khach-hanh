<script setup lang="ts">
// Master-detail 7 Martial Domains scroll: launches live 3D Bi Canh Arena fights (zero 1-click clear cheats).
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import type { DungeonDef } from '@/core/contracts/dungeonReward'
import { DUNGEON_ARENA_BLUEPRINTS, type DungeonArenaSnapshot } from '@/core/dungeon/DungeonArenaRuntime'
import { getRealmTierIndex, type RealmId } from '@/core/foundation/realm'
import type { M6ActionCommand, M6UiSnapshot } from '@/core/orchestration/SessionM6Actions'
import type { PianxiangId } from '@/core/pianxiang/pianxiang'
import { wuxiaSealIconUrl } from '@/ui/wuxiaChrome'
import { buildDungeonRewardSlots, type RewardSlotEntry } from '@/ui/wuxiaRewardSlots'

interface Props {
  m6Snapshot: M6UiSnapshot
  playerRealmId: RealmId
  arenaSnapshot?: DungeonArenaSnapshot | null
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'action', cmd: M6ActionCommand): void
  (e: 'enterDungeonArena', dungeonId: string): void
  (e: 'openOffers'): void
}>()
const { t, te, locale } = useI18n()

const DUNGEON_NATURE_SEAL: Readonly<Record<string, PianxiangId>> = {
  dungeon_tang_kinh_cac: 'gang',
  dungeon_huyet_tri_luyen_cot: 'yang',
  dungeon_co_lo_ren: 'yang',
  dungeon_duoc_vuong_coc: 'du',
  dungeon_tu_bao_son_trang: 'gang',
  dungeon_vo_lam_loi_dai_tuan: 'rou',
  dungeon_tu_tuong_dai_boss: 'yin',
}

const selectedDungeonId = ref<string>(props.m6Snapshot.dungeons[0]?.dungeonId ?? '')

watch(
  () => props.m6Snapshot.dungeons,
  (list) => {
    if (list.length === 0) return
    if (!list.some((d) => d.dungeonId === selectedDungeonId.value)) {
      selectedDungeonId.value = list[0]!.dungeonId
    }
  },
  { immediate: true },
)

const selectedDungeon = computed<DungeonDef | null>(
  () =>
    props.m6Snapshot.dungeons.find((d) => d.dungeonId === selectedDungeonId.value) ??
    props.m6Snapshot.dungeons[0] ??
    null,
)

const playerRealmIdx = computed(() => getRealmTierIndex(props.playerRealmId))
const clearCounts = computed(() => props.m6Snapshot.dungeonReward.dungeonClearCounts)

const liveArenaInCombat = computed(() => {
  const st = props.arenaSnapshot?.stage
  return st === 'wave_1_elites' || st === 'wave_2_elites' || st === 'wave_3_boss'
})

const isAnyDungeonRunBusy = computed(() => {
  const st = props.arenaSnapshot?.stage
  return Boolean(
    activeDungeon.value ||
      liveArenaInCombat.value ||
      st === 'victory' ||
      st === 'defeat',
  )
})

const exitVictoryLabel = computed(() => {
  if (te('dungeon.exitArenaBtn')) return t('dungeon.exitArenaBtn')
  return locale.value === 'en' ? 'Leave Dungeon' : 'R\u1eddi B\u00ed C\u1ea3nh'
})

const activeDungeon = computed<DungeonDef | null>(() => {
  const activeId = liveArenaInCombat.value
    ? props.arenaSnapshot?.dungeonId
    : props.m6Snapshot.dungeonReward.activeDungeonId
  if (!activeId) return null
  return props.m6Snapshot.dungeons.find((d) => d.dungeonId === activeId) ?? null
})

const pendingDungeonOffers = computed(() =>
  props.m6Snapshot.dungeonReward.pendingOffers.filter((o) => o.sourceKind === 'dungeon'),
)
const pendingOfferCount = computed(() => props.m6Snapshot.dungeonReward.pendingOffers.length)

const hasRealVictoryChest = computed(() => {
  if (props.arenaSnapshot?.stage === 'victory' && props.arenaSnapshot.chestClaimUnlocked) return true
  if (!selectedDungeon.value) return false
  return pendingDungeonOffers.value.some((o) => o.sourceId === selectedDungeon.value!.dungeonId)
})

const victoryDungeonNameKey = computed<string | null>(() => {
  if (props.arenaSnapshot?.stage === 'victory' && props.arenaSnapshot.dungeonNameKey) {
    return props.arenaSnapshot.dungeonNameKey
  }
  return selectedDungeon.value?.nameKey ?? null
})

const bossHpPct = computed(() => {
  const max = Math.max(1, props.arenaSnapshot?.bossMaxHp ?? 1)
  return Math.min(100, Math.max(0, Math.round(((props.arenaSnapshot?.bossHp ?? 0) / max) * 100)))
})

function handleEnterDungeon(dungeon: DungeonDef): void {
  emit('enterDungeonArena', dungeon.dungeonId)
}

function handleAbandonActiveDungeon(): void {
  emit('action', { kind: 'dungeon_abandon' })
}

function isRecommendedRealmMet(minRealmId: RealmId): boolean {
  return playerRealmIdx.value >= getRealmTierIndex(minRealmId)
}

function resolveNatureSealUrl(dungeonId: string): string {
  const nature = DUNGEON_NATURE_SEAL[dungeonId] ?? 'gang'
  return wuxiaSealIconUrl(`pianxiang-${nature}-active`)
}

function hasTanTuScrollChance(dungeonId: string): boolean {
  return (DUNGEON_ARENA_BLUEPRINTS[dungeonId]?.tanTuScrollDropChance ?? 0) > 0
}

function resolveRewardSlots(dg: DungeonDef): readonly RewardSlotEntry[] {
  const previewMaterials: Record<string, number> = { ...dg.rewards.materials }
  for (const drop of dg.rareDrops ?? []) {
    if (!(drop.materialId in previewMaterials)) {
      previewMaterials[drop.materialId] = drop.maxQty
    }
  }
  return buildDungeonRewardSlots({ ...dg.rewards, materials: previewMaterials }, (k, p) => t(k, p ?? {}), te)
}

function resolveScrollLabel(scrollId: string): string {
  const key = `xinfa.scrolls.${scrollId}`
  return te(key) ? t(key) : scrollId
}
</script>

<template>
  <div class="dungeon-master-grid" data-testid="dungeon-master-detail">
    <!-- Left Column: That Dai Bi Canh 7-Dungeon Selector -->
    <WuxiaCard as="aside" :title="t('dungeon.selectorTitle')" class="selector-card">
      <div class="selector-list" role="listbox">
        <button
          v-for="(dg, idx) in m6Snapshot.dungeons"
          :key="dg.dungeonId"
          type="button"
          role="option"
          class="dg-row"
          :class="{
            'is-selected': selectedDungeon?.dungeonId === dg.dungeonId,
            'is-threat': !isRecommendedRealmMet(dg.minRealmId),
          }"
          :aria-selected="selectedDungeon?.dungeonId === dg.dungeonId"
          :data-testid="`dungeon-card-${dg.dungeonId}`"
          @click="selectedDungeonId = dg.dungeonId"
        >
          <div class="dg-row-top">
            <strong class="dg-row-name">{{ idx + 1 }}. {{ t(dg.nameKey) }}</strong>
            <span v-if="activeDungeon?.dungeonId === dg.dungeonId" class="row-pill is-active-run">
              {{ t('dungeon.activeShortTag') }}
            </span>
            <span v-else-if="!isRecommendedRealmMet(dg.minRealmId)" class="row-pill is-threat" data-testid="dungeon-row-threat-pill">
              {{ t('dungeon.threatShortTag') }}
            </span>
            <span v-else-if="dg.isWeeklyRanked" class="row-pill is-weekly">
              {{ t('dungeon.weeklyShortTag') }}
            </span>
            <span v-else-if="(clearCounts[dg.dungeonId] ?? 0) > 0" class="row-pill is-cleared">
              {{ t('dungeon.clearedShortTag', { count: clearCounts[dg.dungeonId] ?? 0 }) }}
            </span>
            <span v-else-if="dg.allowCoop" class="row-pill">
              {{ t('dungeon.coopTag') }}
            </span>
          </div>
          <span class="dg-row-sub">
            {{ t(`realms.${dg.minRealmId}`) }} &middot; {{ t('dungeon.claimCostLabel', { cost: dg.baseStaminaCost }) }}
          </span>
        </button>
      </div>
    </WuxiaCard>

    <!-- Right Column: Selected Domain Detail Scroll -->
    <WuxiaCard v-if="selectedDungeon" as="section" class="detail-card" data-testid="dungeon-detail-scroll">
      <header class="detail-head">
        <div class="detail-head-copy">
          <div class="pill-row">
            <span
              class="meta-pill"
              :class="isRecommendedRealmMet(selectedDungeon.minRealmId) ? 'is-jade' : 'is-threat'"
              :data-testid="!isRecommendedRealmMet(selectedDungeon.minRealmId) ? 'dungeon-threat-seal' : undefined"
            >
              {{
                isRecommendedRealmMet(selectedDungeon.minRealmId)
                  ? t(`realms.${selectedDungeon.minRealmId}`)
                  : t('dungeon.threatSealBadge', { realm: t(`realms.${selectedDungeon.minRealmId}`) })
              }}
            </span>
            <span class="meta-pill">
              {{ selectedDungeon.allowCoop ? t('dungeon.coopTag') : t('dungeon.soloTag') }}
            </span>
            <span v-if="hasTanTuScrollChance(selectedDungeon.dungeonId)" class="meta-pill is-scroll">
              {{ t('dungeon.tanTuScrollChanceTag') }}
            </span>
          </div>
          <h3 class="detail-title">{{ t(selectedDungeon.nameKey) }}</h3>
          <p class="detail-desc">{{ t(selectedDungeon.descriptionKey) }}</p>
        </div>
        <img
          :src="resolveNatureSealUrl(selectedDungeon.dungeonId)"
          :alt="t(selectedDungeon.nameKey)"
          class="detail-seal"
        />
      </header>

      <div class="rule-chips">
        <span class="rule-chip">
          {{
            t('dungeon.claimTiersRule', {
              x1: selectedDungeon.baseStaminaCost,
              x2: selectedDungeon.baseStaminaCost * 2,
              x3: selectedDungeon.baseStaminaCost * 3,
            })
          }}
        </span>
      </div>

      <div class="loot-block">
        <span class="loot-heading">{{ t('dungeon.chestItemsTitle') }}</span>
        <div class="loot-slots" data-testid="dungeon-reward-slots">
          <SlotView
            v-for="slot in resolveRewardSlots(selectedDungeon)"
            :key="slot.key"
            variant="item"
            size="md"
            :icon="slot.icon"
            :rarity="slot.rarity"
            :count="slot.count"
            :label="slot.label"
            :description="slot.description"
          />
        </div>
      </div>

      <!-- Live 3D Arena Status Banner (zero 1-click clear button) -->
      <div v-if="activeDungeon" class="active-run-banner" data-testid="active-dungeon-banner">
        <div class="active-run-copy">
          <span class="active-run-badge">{{ t('dungeon.activeRunBadge') }}</span>
          <span class="active-run-text">
            {{ t('dungeon.activeRunPrompt', { name: t(activeDungeon.nameKey) }) }}
          </span>
          <template v-if="liveArenaInCombat && arenaSnapshot">
            <span class="stage-pill" data-testid="dungeon-live-stage">
              {{ t('dungeon.arenaStageLabel', { current: arenaSnapshot.stageIndex, total: arenaSnapshot.totalStages }) }}
              &middot;
              {{ t(`dungeon.stages.${arenaSnapshot.stage}`) }}
            </span>
            <span v-if="arenaSnapshot.stage === 'wave_3_boss'" class="stage-pill is-boss" data-testid="dungeon-boss-phase">
              {{ t('dungeon.bossPhaseBadge', { phase: arenaSnapshot.bossPhase ?? 1 }) }}
              &middot;
              {{ Math.round(arenaSnapshot.bossHp) }}/{{ Math.round(arenaSnapshot.bossMaxHp) }}
            </span>
            <span v-else class="stage-pill" data-testid="dungeon-wave-remaining">
              {{
                t('dungeon.arenaEnemiesRemaining', {
                  alive: arenaSnapshot.livingEnemyCount,
                  total: arenaSnapshot.totalWaveEnemyCount,
                })
              }}
            </span>
            <div v-if="arenaSnapshot.stage === 'wave_3_boss'" class="boss-hp-track" aria-hidden="true">
              <span class="boss-hp-fill" :style="{ width: `${bossHpPct}%` }" />
            </div>
          </template>
          <span v-else class="arena-live-hint">{{ t('dungeon.liveFightRequiredHint') }}</span>
        </div>
        <div class="active-run-actions">
          <WuxiaButton
            variant="secondary"
            size="sm"
            data-testid="btn-dungeon-abandon-active"
            @click="handleAbandonActiveDungeon"
          >
            {{ t('dungeon.leaveRunBtn') }}
          </WuxiaButton>
        </div>
      </div>

      <!-- Victory Chest Claim Banner (shown ONLY after real 3D arena victory or real pending offer) -->
      <div
        v-else-if="hasRealVictoryChest && victoryDungeonNameKey"
        class="cleared-run-banner"
        data-testid="dungeon-cleared-banner"
      >
        <div class="active-run-copy">
          <span class="active-run-text">
            {{ t('dungeon.clearedChestReadyHint', { name: t(victoryDungeonNameKey), count: pendingOfferCount }) }}
          </span>
          <span
            v-if="arenaSnapshot?.bonusTanTuScrollId"
            class="scroll-drop-pill"
            data-testid="dungeon-bonus-scroll-pill"
          >
            {{ t('dungeon.bonusScrollDropped', { name: resolveScrollLabel(arenaSnapshot.bonusTanTuScrollId) }) }}
          </span>
        </div>
        <div class="active-run-actions">
          <WuxiaActionButton
            :filter-art="false"
            :gold="true"
            data-testid="btn-dungeon-open-offers"
            @click="emit('openOffers')"
          >
            {{ t('dungeon.openRewardOffersBtn', { count: Math.max(1, pendingOfferCount) }) }}
          </WuxiaActionButton>
          <WuxiaButton
            v-if="arenaSnapshot?.stage === 'victory'"
            variant="secondary"
            size="sm"
            data-testid="btn-dungeon-victory-leave"
            @click="handleAbandonActiveDungeon"
          >
            {{ exitVictoryLabel }}
          </WuxiaButton>
        </div>
      </div>

      <footer class="detail-footer">
        <span class="weekly-dmg" data-testid="weekly-world-boss-damage">
          {{ t('dungeon.weeklyDamageLabel', { dmg: m6Snapshot.dungeonReward.weeklyWorldBossDamage }) }}
        </span>
        <WuxiaActionButton
          :filter-art="false"
          :gold="!isAnyDungeonRunBusy"
          :disabled="isAnyDungeonRunBusy"
          :data-testid="`btn-dungeon-enter-${selectedDungeon.dungeonId}`"
          @click="handleEnterDungeon(selectedDungeon)"
        >
          {{
            isAnyDungeonRunBusy
              ? t('dungeon.inActiveRunBtn')
              : t('dungeon.enterBtn')
          }}
        </WuxiaActionButton>
      </footer>
    </WuxiaCard>
  </div>
</template>

<style scoped>
.dungeon-master-grid { display: grid; grid-template-columns: 315px minmax(0, 1fr); gap: 10px; min-height: 376px; }
.selector-card.wx-card { display: flex; flex-direction: column; min-height: 0; }
.selector-list { display: flex; flex-direction: column; gap: 5px; max-height: 376px; overflow-y: auto; scrollbar-width: none; -ms-overflow-style: none; }
.selector-list > * { flex-shrink: 0; }
.selector-list::-webkit-scrollbar { display: none; }
.dg-row { width: 100%; text-align: left; padding: 6px 9px; border-radius: 6px; border: 1px solid rgba(178, 138, 67, 0.28); background: rgba(16, 22, 18, 0.9); color: #f3e4c4; display: flex; flex-direction: column; gap: 2px; cursor: pointer; }
.dg-row:hover { border-color: rgba(235, 195, 110, 0.68); }
.dg-row.is-selected { border-color: #f0c45a; background: rgba(58, 44, 18, 0.92); box-shadow: inset 0 0 10px rgba(235, 188, 86, 0.16); }
.dg-row.is-threat { border-color: rgba(181, 68, 50, 0.56); }
.dg-row-top, .detail-head, .detail-footer { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.detail-head { align-items: flex-start; flex-wrap: nowrap; }
.dg-row-name { font-size: 12.5px; color: #fff2cf; }
.dg-row-sub { font-size: 10.5px; color: #bfb093; }
.row-pill { padding: 2px 7px; border-radius: 999px; border: 1px solid rgba(178, 138, 67, 0.45); font-size: 10px; color: #f6dc93; white-space: nowrap; }
.row-pill.is-active-run { border-color: #46c79e; color: #9cf8dc; background: rgba(42, 134, 105, 0.28); }
.row-pill.is-cleared { border-color: #3fa68b; color: #82ebd0; background: rgba(63, 166, 139, 0.16); }
.row-pill.is-weekly { border-color: #c95846; color: #ffb9a8; background: rgba(181, 68, 50, 0.2); }
.row-pill.is-threat { border-color: #c94638; color: #ffc6b8; background: rgba(168, 42, 32, 0.34); font-weight: 700; }
.detail-card.wx-card { display: flex; flex-direction: column; gap: 7px; padding: 11px 16px; min-height: 0; }
.detail-head-copy { display: flex; flex-direction: column; gap: 4px; flex: 1 1 auto; }
.detail-seal { width: 44px; height: 44px; object-fit: contain; flex-shrink: 0; }
.pill-row, .rule-chips, .loot-slots { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.meta-pill { padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(178, 138, 67, 0.48); background: rgba(255, 255, 255, 0.04); color: #f8dfa2; font-size: 11px; }
.meta-pill.is-jade { border-color: #3fa68b; color: #82ebd0; background: rgba(63, 166, 139, 0.16); }
.meta-pill.is-threat { border-color: #c94638; color: #ffd0c4; background: rgba(168, 42, 32, 0.32); font-weight: 700; }
.meta-pill.is-scroll { border-color: #e4ba57; color: #ffe59e; background: rgba(178, 138, 67, 0.22); }
.detail-title { margin: 1px 0 0; font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', serif); font-size: 25px; font-weight: 400; line-height: 1.32; padding-block: 2px; color: #ffe39c; }
.detail-desc { margin: 0; font-size: 12px; color: #e2d4b4; line-height: 1.42; }
.rule-chip { padding: 3px 9px; border-radius: 5px; border: 1px solid rgba(178, 138, 67, 0.34); background: rgba(12, 17, 14, 0.84); color: #e7d7b7; font-size: 11px; font-weight: 600; }
.loot-block { display: flex; flex-direction: column; gap: 5px; }
.loot-heading { font-size: 12px; color: #d8c6a2; font-weight: 600; }
.active-run-banner, .cleared-run-banner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; padding: 7px 10px; border-radius: 6px; border: 1px solid #46c79e; background: rgba(20, 56, 46, 0.86); }
.cleared-run-banner { border-color: #e4ba57; background: rgba(58, 44, 18, 0.86); }
.active-run-copy { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; flex: 1 1 220px; }
.active-run-badge, .stage-pill, .scroll-drop-pill { padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 700; white-space: nowrap; }
.active-run-badge { border: 1px solid #67e0b0; background: rgba(63, 166, 139, 0.22); color: #a1f7db; }
.stage-pill { border: 1px solid rgba(235, 195, 110, 0.55); background: rgba(18, 28, 22, 0.85); color: #f6dc93; }
.stage-pill.is-boss { border-color: #d9644f; background: rgba(112, 29, 22, 0.72); color: #ffd0c4; }
.scroll-drop-pill { border: 1px solid #f0c45a; background: rgba(132, 92, 22, 0.4); color: #fff1bf; }
.boss-hp-track { width: 100%; height: 6px; border-radius: 999px; background: rgba(255, 255, 255, 0.14); overflow: hidden; }
.boss-hp-fill { display: block; height: 100%; background: linear-gradient(90deg, #b53528, #e89643); }
.active-run-text { font-size: 12px; color: #f3e4c4; font-weight: 600; }
.arena-live-hint { font-size: 11px; color: #b7e8d6; }
.active-run-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.boss-tip-box { padding: 7px 10px; border-radius: 6px; border: 1px solid rgba(178, 138, 67, 0.35); background: rgba(14, 20, 17, 0.85); color: #e6d7b7; font-size: 11.5px; line-height: 1.4; }
.boss-tip-lbl { color: #f6dc93; margin-right: 4px; }
.detail-footer { margin-top: auto; padding-top: 7px; border-top: 1px solid rgba(178, 138, 67, 0.25); }
.weekly-dmg { font-size: 12px; color: #f6dc93; font-weight: 700; }
</style>
