<script setup lang="ts">
// JX1 5-Tier Bestiary, 6 Elite Auras, Beggar Sect Early Intel Feed,
// Daily Assassin Contracts (3/UTC-day), and 5 Elemental Golden World Bosses.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Jx1AuraDef } from '@/core/contracts/dungeonReward'
import type { M6ActionCommand, M6UiSnapshot } from '@/core/orchestration/SessionM6Actions'

interface Props {
  m6Snapshot: M6UiSnapshot
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M6ActionCommand): void }>()
const { t, te } = useI18n()

const selectedAssassinTier = ref<number>(0)

const activeContract = computed(() => props.m6Snapshot.dungeonReward.activeAssassinContract)
const usedContracts = computed(() => props.m6Snapshot.dungeonReward.dailyAssassinContractsUsed)

function formatAuraStats(aura: Jx1AuraDef): string {
  const parts: string[] = []
  if (aura.maxHpBonusPct > 0) {
    parts.push(`+${Math.round(aura.maxHpBonusPct * 100)}% ${t('bestiary.statHp')}`)
  }
  if (aura.speedBonusPct > 0) {
    parts.push(`+${Math.round(aura.speedBonusPct * 100)}% ${t('bestiary.statSpeed')}`)
  }
  if (aura.meleeReflectPct > 0) {
    parts.push(`${Math.round(aura.meleeReflectPct * 100)}% ${t('bestiary.statReflect')}`)
  }
  if (aura.enrageBelowHpRatio > 0) {
    parts.push(`${t('bestiary.statEnrage')} <${Math.round(aura.enrageBelowHpRatio * 100)}%`)
  }
  return parts.join(' | ')
}

function formatBossZone(zoneId: string): string {
  const key = `bestiary.bossZones.${zoneId}`
  return te(key) ? t(key) : zoneId
}
</script>

<template>
  <div class="bestiary-tab">
    <section
      v-if="m6Snapshot.canAccessBeggarIntel"
      class="card intel-card"
      data-testid="beggar-intel-callout"
    >
      <div class="row-between">
        <h3>{{ t('bestiary.beggarIntelTitle') }}</h3>
        <span class="intel-badge">{{ t('bestiary.beggarIntelBadge') }}</span>
      </div>
      <p class="desc">{{ t('bestiary.beggarIntelDesc') }}</p>
      <div class="intel-list">
        <span v-for="boss in m6Snapshot.goldenWorldBosses" :key="`intel_${boss.bossId}`" class="intel-pill">
          {{ t(boss.nameKey) }} | {{ t(`elements.${boss.element}`) }} | {{ formatBossZone(boss.zoneId) }}
        </span>
      </div>
    </section>

    <section class="card">
      <div class="row-between">
        <h3>{{ t('bestiary.assassinTitle') }}</h3>
        <span class="meta">
          {{ t('bestiary.assassinUsage', { used: usedContracts, cap: m6Snapshot.dailyAssassinCap }) }}
        </span>
      </div>
      <div v-if="activeContract" class="active-contract">
        <strong>{{ t(activeContract.targetNameKey) }}</strong>
        <button
          type="button"
          class="act-btn primary"
          data-testid="btn-complete-assassin"
          @click="emit('action', { kind: 'assassin_complete' })"
        >
          {{ t('bestiary.completeAssassinBtn') }}
        </button>
      </div>
      <div v-else class="btn-row">
        <select v-model.number="selectedAssassinTier" class="tier-select" data-testid="select-assassin-tier">
          <option :value="0">{{ t('bestiary.assassin.tier_0') }}</option>
          <option :value="1">{{ t('bestiary.assassin.tier_1') }}</option>
          <option :value="2">{{ t('bestiary.assassin.tier_2') }}</option>
          <option :value="3">{{ t('bestiary.assassin.tier_3') }}</option>
        </select>
        <button
          type="button"
          class="act-btn primary"
          :disabled="usedContracts >= m6Snapshot.dailyAssassinCap"
          data-testid="btn-accept-assassin"
          @click="emit('action', { kind: 'assassin_accept', zoneTierIndex: selectedAssassinTier })"
        >
          {{ t('bestiary.acceptAssassinBtn') }}
        </button>
        <button
          type="button"
          class="act-btn"
          disabled
          data-testid="btn-complete-assassin"
        >
          {{ t('bestiary.completeAssassinBtn') }}
        </button>
      </div>
    </section>

    <section class="card">
      <h3>{{ t('bestiary.goldenBossesTitle') }}</h3>
      <div class="boss-grid">
        <article
          v-for="boss in m6Snapshot.goldenWorldBosses"
          :key="boss.bossId"
          class="sub-card"
          :data-testid="`boss-card-${boss.bossId}`"
        >
          <div class="row-between">
            <strong>{{ t(boss.nameKey) }}</strong>
            <span class="tag-pill">{{ t(`elements.${boss.element}`) }}</span>
          </div>
          <span class="meta">{{ formatBossZone(boss.zoneId) }}</span>
          <div class="row-between">
            <span class="meta">
              {{ t('dungeon.claimCostLabel', { cost: boss.baseStaminaCost }) }}
            </span>
            <button
              type="button"
              class="act-btn primary"
              :data-testid="`btn-challenge-world-boss-${boss.bossId}`"
              @click="emit('action', { kind: 'golden_boss_contribute', bossId: boss.bossId, damageDealt: 1500 })"
            >
              {{ t('bestiary.challengeBossBtn') }}
            </button>
          </div>
        </article>
      </div>
    </section>

    <section class="card">
      <h3>{{ t('bestiary.tiersTitle') }}</h3>
      <div class="pill-grid">
        <span v-for="tier in m6Snapshot.mobTiers" :key="tier" class="tag-pill">
          {{ t(`bestiary.tiers.${tier}`) }}
        </span>
      </div>
      <h3>{{ t('bestiary.aurasTitle') }}</h3>
      <div class="aura-grid">
        <article v-for="aura in m6Snapshot.jx1Auras" :key="aura.auraId" class="sub-card">
          <strong>{{ t(aura.nameKey) }}</strong>
          <p class="desc">{{ t(aura.descriptionKey) }}</p>
          <span class="meta">{{ formatAuraStats(aura) }}</span>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.bestiary-tab {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card,
.sub-card {
  padding: 9px 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sub-card {
  background: #111814;
  border-color: #2b3a31;
}
.intel-card {
  border-color: #d6b262;
  background: #231e13;
}
.active-contract,
.row-between,
.btn-row,
.pill-grid,
.intel-list {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.btn-row,
.pill-grid,
.intel-list {
  justify-content: flex-start;
}
.boss-grid,
.aura-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 7px;
}
.card h3 {
  margin: 0;
  font-size: 13px;
  color: #e6c678;
}
.desc,
.meta {
  margin: 0;
  font-size: 11px;
  color: #b7cabd;
}
.tag-pill,
.intel-badge,
.intel-pill {
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 10px;
  border: 1px solid #485e4f;
  background: #131a16;
  color: #d7e4da;
}
.intel-badge {
  border-color: #d6b262;
  color: #f4d68c;
}
.tier-select {
  padding: 4px 6px;
  border: 1px solid #485e4f;
  border-radius: 4px;
  background: #18211c;
  color: #efe5cf;
  font-size: 11px;
}
.act-btn {
  padding: 4px 8px;
  border: 1px solid #485e4f;
  border-radius: 4px;
  background: #1f2b24;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
.act-btn.primary {
  border-color: #d6b262;
  color: #f4d68c;
  background: #302816;
}
.act-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
