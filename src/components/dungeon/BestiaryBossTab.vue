<script setup lang="ts">
// Live 3D World Bestiary: 5 Golden World Bosses & Daily Assassin Contracts using Guiding Wind [F]
// (zero 1-click damageDealt or assassin_complete cheat buttons).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import { resolveZoneTitleKey } from '@/components/world/worldZoneTitles'
import { PIANXIANG_TO_LEGACY_ELEMENT } from '@/core/combat/weaponKeyBridge'
import { buildV3EnemyResolvedStats } from '@/core/combat/EnemyStatsV3'
import type { GoldenWorldBossDef, Jx1AuraDef } from '@/core/contracts/dungeonReward'
import type { M6ActionCommand, M6UiSnapshot } from '@/core/orchestration/SessionM6Actions'
import { resolveRealmIdFromZoneTier } from '@/data/dungeons/wuxiaDungeonsCatalog'
import { WAVE1_ENEMY_TEMPLATES } from '@/data/enemies/wave1Mobs'
import {
  ASSASSIN_TIER_LOCATORS,
  GOLDEN_WORLD_BOSS_LOCATORS,
} from '@/data/enemies/wave6WildernessSpawns'
import { wuxiaSealIconUrl } from '@/ui/wuxiaChrome'

export interface WorldGuidePosition {
  readonly x: number
  readonly y: number
}

export interface WorldBossLiveStatus {
  readonly bossId: string
  readonly zoneId: string
  readonly position: WorldGuidePosition
  readonly status: 'alive' | 'respawning'
  readonly hp: number
  readonly maxHp: number
  readonly respawnRemainingSec: number
}

export interface WorldAssassinLiveStatus {
  readonly contractId: string
  readonly zoneId: string
  readonly position: WorldGuidePosition
  readonly status: 'spawned' | 'defeated'
  readonly hp: number
  readonly maxHp: number
}

function computeFallbackBossMaxHp(boss: GoldenWorldBossDef, zoneId: string): number {
  const tpl = WAVE1_ENEMY_TEMPLATES[boss.bossId]
  const realmId = tpl?.realmId ?? resolveRealmIdFromZoneTier(boss.zoneTierIndex)
  return buildV3EnemyResolvedStats({
    realmId,
    tier: 'boss',
    zoneTierIndex: boss.zoneTierIndex,
    zoneId,
    element: tpl?.element ?? PIANXIANG_TO_LEGACY_ELEMENT[boss.pianxiang],
    archetypeRole: tpl?.archetypeRole ?? 'world_boss',
    jx1Auras: tpl?.jx1Auras,
    hpBandFactor: tpl?.hpBandFactor,
    maxHpBonus: tpl?.maxHpBonus ?? 0,
    speedOverride: tpl?.speed,
  }).stats.maxHp
}

interface Props {
  m6Snapshot: M6UiSnapshot
  worldBossStatuses?: readonly WorldBossLiveStatus[]
  activeAssassinLiveStatus?: WorldAssassinLiveStatus | null
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'action', cmd: M6ActionCommand): void
  (e: 'guideToWorldTarget', zoneId: string, position: WorldGuidePosition): void
}>()
const { t, te } = useI18n()

const selectedAssassinTier = ref<number>(0)
const activeContract = computed(() => props.m6Snapshot.dungeonReward.activeAssassinContract)
const usedContracts = computed(() => props.m6Snapshot.dungeonReward.dailyAssassinContractsUsed)

const bossStatusById = computed(() => {
  const map = new Map<string, WorldBossLiveStatus>()
  for (const st of props.worldBossStatuses ?? []) {
    map.set(st.bossId, st)
  }
  return map
})

function resolveBossLive(boss: GoldenWorldBossDef): WorldBossLiveStatus {
  const provided = bossStatusById.value.get(boss.bossId)
  if (provided) return provided
  const loc = GOLDEN_WORLD_BOSS_LOCATORS[boss.bossId]
  const zoneId = loc?.zoneId ?? boss.zoneId
  const maxHp = computeFallbackBossMaxHp(boss, zoneId)
  return {
    bossId: boss.bossId,
    zoneId,
    position: loc?.position ?? { x: 2400, y: 1400 },
    status: 'alive',
    hp: maxHp,
    maxHp,
    respawnRemainingSec: 0,
  }
}

const activeAssassinTarget = computed<WorldAssassinLiveStatus | null>(() => {
  const contract = activeContract.value
  if (!contract) return null
  if (props.activeAssassinLiveStatus && props.activeAssassinLiveStatus.contractId === contract.contractId) {
    return props.activeAssassinLiveStatus
  }
  const tierIdx = Math.max(0, Math.min(ASSASSIN_TIER_LOCATORS.length - 1, Math.trunc(contract.zoneTierIndex)))
  const fallback = ASSASSIN_TIER_LOCATORS[tierIdx] ?? ASSASSIN_TIER_LOCATORS[0]!
  const maxHp = buildV3EnemyResolvedStats({
    realmId: fallback.realmId,
    tier: tierIdx >= 3 ? 'boss' : 'elite',
    zoneTierIndex: tierIdx,
    zoneId: fallback.zoneId,
  }).stats.maxHp
  return {
    contractId: contract.contractId,
    zoneId: fallback.zoneId,
    position: fallback.position,
    status: 'spawned',
    hp: maxHp,
    maxHp,
  }
})

function formatCountdown(sec: number): string {
  const safe = Math.max(0, Math.ceil(sec))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function hpPercent(hp: number, maxHp: number): number {
  return Math.min(100, Math.max(0, Math.round((hp / Math.max(1, maxHp)) * 100)))
}

function formatAuraStats(aura: Jx1AuraDef): string {
  const parts: string[] = []
  if (aura.maxHpBonusPct > 0) parts.push(`+${Math.round(aura.maxHpBonusPct * 100)}% ${t('bestiary.statHp')}`)
  if (aura.speedBonusPct > 0) parts.push(`+${Math.round(aura.speedBonusPct * 100)}% ${t('bestiary.statSpeed')}`)
  if (aura.meleeReflectPct > 0) parts.push(`${Math.round(aura.meleeReflectPct * 100)}% ${t('bestiary.statReflect')}`)
  if (aura.enrageBelowHpRatio > 0) parts.push(`${t('bestiary.statEnrage')} <${Math.round(aura.enrageBelowHpRatio * 100)}%`)
  return parts.join(' \u00b7 ')
}

function formatBossZone(zoneId: string): string {
  const worldKey = resolveZoneTitleKey(zoneId)
  if (worldKey && te(worldKey)) return t(worldKey)
  const key = `bestiary.bossZones.${zoneId}`
  return te(key) ? t(key) : zoneId
}

function formatBossNature(pianxiang: GoldenWorldBossDef['pianxiang']): string {
  return t(`v3.pianxiang.${pianxiang}`)
}
</script>

<template>
  <div class="bestiary-tab">
    <WuxiaCard
      v-if="m6Snapshot.canAccessBeggarIntel"
      :title="t('bestiary.beggarIntelTitle')"
      data-testid="beggar-intel-callout"
    >
      <div class="row-between mb-6">
        <p class="desc">{{ t('bestiary.beggarIntelDesc') }}</p>
        <span class="intel-badge">{{ t('bestiary.beggarIntelBadge') }}</span>
      </div>
      <div class="intel-list">
        <span v-for="boss in m6Snapshot.goldenWorldBosses" :key="`intel_${boss.bossId}`" class="intel-pill">
          {{ t(boss.nameKey) }} &middot;
          <WuxiaRichText :text="formatBossNature(boss.pianxiang)" :preceded-by-text="true" /> &middot;
          {{ formatBossZone(resolveBossLive(boss).zoneId) }}
        </span>
      </div>
    </WuxiaCard>

    <WuxiaCard :title="t('bestiary.goldenBossesTitle')">
      <div class="boss-grid">
        <article
          v-for="boss in m6Snapshot.goldenWorldBosses"
          :key="boss.bossId"
          class="boss-card"
          :data-testid="`boss-card-${boss.bossId}`"
        >
          <img
            :src="wuxiaSealIconUrl(`pianxiang-${boss.pianxiang}-active`)"
            :alt="formatBossNature(boss.pianxiang)"
            class="boss-seal"
          />
          <div class="boss-copy">
            <div class="boss-title-row">
              <strong class="boss-name">{{ t(boss.nameKey) }}</strong>
              <span
                class="spawn-pill"
                :class="resolveBossLive(boss).status === 'alive' ? 'is-alive' : 'is-respawning'"
                :data-testid="`boss-live-status-${boss.bossId}`"
              >
                {{
                  resolveBossLive(boss).status === 'alive'
                    ? t('bestiary.liveSpawnAlive')
                    : t('bestiary.liveRespawnIn', { time: formatCountdown(resolveBossLive(boss).respawnRemainingSec) })
                }}
              </span>
            </div>
            <span class="meta">
              {{ formatBossZone(resolveBossLive(boss).zoneId) }} &middot;
              {{ t('dungeon.claimCostLabel', { cost: boss.baseStaminaCost }) }}
            </span>
            <div v-if="resolveBossLive(boss).status === 'alive'" class="hp-row">
              <div class="hp-track" aria-hidden="true">
                <span class="hp-fill" :style="{ width: `${hpPercent(resolveBossLive(boss).hp, resolveBossLive(boss).maxHp)}%` }" />
              </div>
              <span class="hp-text">
                {{ Math.round(resolveBossLive(boss).hp) }}/{{ Math.round(resolveBossLive(boss).maxHp) }}
              </span>
            </div>
          </div>
        </article>
      </div>
    </WuxiaCard>

    <WuxiaCard :title="t('bestiary.assassinTitle')">
      <div class="assassin-row">
        <span class="meta">
          {{ t('bestiary.assassinUsage', { used: usedContracts, cap: m6Snapshot.dailyAssassinCap }) }}
        </span>
        <div v-if="activeContract && activeAssassinTarget" class="active-contract" data-testid="active-assassin-box">
          <div class="assassin-copy">
            <div class="boss-title-row">
              <strong class="contract-name">{{ t(activeContract.targetNameKey) }}</strong>
              <span class="spawn-pill" :class="activeAssassinTarget.status === 'spawned' ? 'is-alive' : 'is-respawning'" data-testid="assassin-live-status">
                {{
                  activeAssassinTarget.status === 'spawned'
                    ? t('bestiary.assassinSpawnedTag')
                    : t('bestiary.assassinDefeatedTag')
                }}
              </span>
            </div>
            <span class="meta">
              {{ formatBossZone(activeAssassinTarget.zoneId) }} &middot;
              {{ Math.round(activeAssassinTarget.hp) }}/{{ Math.round(activeAssassinTarget.maxHp) }}
            </span>
          </div>
        </div>
        <div v-else class="btn-row">
          <select v-model.number="selectedAssassinTier" class="tier-select" data-testid="select-assassin-tier">
            <option :value="0">{{ t('bestiary.assassin.tier_0') }}</option>
            <option :value="1">{{ t('bestiary.assassin.tier_1') }}</option>
            <option :value="2">{{ t('bestiary.assassin.tier_2') }}</option>
            <option :value="3">{{ t('bestiary.assassin.tier_3') }}</option>
          </select>
          <WuxiaActionButton
            :filter-art="false"
            :disabled="usedContracts >= m6Snapshot.dailyAssassinCap"
            data-testid="btn-accept-assassin"
            @click="emit('action', { kind: 'assassin_accept', zoneTierIndex: selectedAssassinTier })"
          >
            {{ t('bestiary.acceptAssassinBtn') }}
          </WuxiaActionButton>
        </div>
      </div>
    </WuxiaCard>

    <WuxiaCard :title="t('bestiary.aurasTitle')">
      <div class="pill-grid mb-6">
        <span v-for="tier in m6Snapshot.mobTiers" :key="tier" class="tag-pill">
          {{ t(`bestiary.tiers.${tier}`) }}
        </span>
      </div>
      <div class="aura-grid">
        <article v-for="aura in m6Snapshot.jx1Auras" :key="aura.auraId" class="aura-card">
          <strong class="aura-name">{{ t(aura.nameKey) }}</strong>
          <p class="desc">{{ t(aura.descriptionKey) }}</p>
          <span class="meta">{{ formatAuraStats(aura) }}</span>
        </article>
      </div>
    </WuxiaCard>
  </div>
</template>

<style scoped>
.bestiary-tab { display: flex; flex-direction: column; gap: 8px; }
.row-between, .intel-list, .btn-row, .pill-grid, .active-contract, .assassin-row, .boss-title-row {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px; justify-content: space-between;
}
.intel-list, .btn-row, .pill-grid { justify-content: flex-start; }
.mb-6 { margin-bottom: 6px; }
.intel-badge, .intel-pill, .tag-pill {
  padding: 2px 9px; border-radius: 999px; border: 1px solid rgba(178, 138, 67, 0.45);
  color: #f8dfa2; font-size: 11px;
}
.spawn-pill { padding: 1px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; white-space: nowrap; }
.spawn-pill.is-alive { border: 1px solid #46c79e; background: rgba(42, 134, 105, 0.28); color: #9cf8dc; }
.spawn-pill.is-respawning { border: 1px solid #d4a652; background: rgba(112, 82, 24, 0.34); color: #ffe29e; }
.boss-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.boss-card {
  display: flex; align-items: center; gap: 10px; padding: 8px 11px; border-radius: 6px;
  border: 1px solid rgba(178, 138, 67, 0.3); background: rgba(15, 21, 18, 0.88);
}
.boss-cta { white-space: nowrap; flex-shrink: 0; }
.boss-seal { width: 34px; height: 34px; object-fit: contain; flex-shrink: 0; }
.boss-copy, .assassin-copy { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.boss-name, .contract-name, .aura-name { font-size: 13px; color: #ffe39c; }
.hp-row { display: flex; align-items: center; gap: 6px; }
.hp-track { flex: 1 1 auto; height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.14); overflow: hidden; }
.hp-fill { display: block; height: 100%; background: linear-gradient(90deg, #b53528, #e8a443); }
.hp-text { font-size: 10px; color: #e2d4b4; font-variant-numeric: tabular-nums; white-space: nowrap; }
.tier-select {
  padding: 5px 8px; border-radius: 5px; border: 1px solid #b28a43;
  background: #141c17; color: #f3e4c4; font-size: 11.5px;
}
.aura-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 7px; }
.aura-card {
  padding: 8px 10px; border: 1px solid rgba(178, 138, 67, 0.28); border-radius: 6px;
  background: rgba(15, 21, 18, 0.84); display: flex; flex-direction: column; gap: 3px;
}
.desc, .meta { margin: 0; font-size: 11px; color: #cbbba0; }
</style>
