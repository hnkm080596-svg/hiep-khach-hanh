<script setup lang="ts">
// 7 Cao Vo 2.5D Dungeons (0 entry Stamina, 0 daily cap, 0 sweep) and Weekly World Boss tracker.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PendingOfferRewards } from '@/core/contracts/dungeonReward'
import { getRealmTierIndex, type RealmId } from '@/core/foundation/realm'
import type { M6ActionCommand, M6UiSnapshot } from '@/core/orchestration/SessionM6Actions'

interface Props {
  m6Snapshot: M6UiSnapshot
  playerRealmId: RealmId
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M6ActionCommand): void }>()
const { t, te } = useI18n()

const playerRealmIdx = computed(() => getRealmTierIndex(props.playerRealmId))
const activeDungeonId = computed(() => props.m6Snapshot.dungeonReward.activeDungeonId)
const clearCounts = computed(() => props.m6Snapshot.dungeonReward.dungeonClearCounts)

function formatMaterialName(matId: string): string {
  const key = `materials.${matId}`
  return te(key) ? t(key) : matId
}

function formatGemName(gemId: string): string {
  const key = `equipment.gems.${gemId}.name`
  return te(key) ? t(key) : gemId
}

function summarizeRewards(rewards: PendingOfferRewards): string {
  const parts: string[] = []
  if (rewards.silver > 0) parts.push(`+${rewards.silver} ${t('jianghu.rewards.silver')}`)
  if (rewards.combatExp > 0) parts.push(`+${rewards.combatExp} ${t('jianghu.rewards.combatExp')}`)
  if (rewards.outfitTokens > 0) parts.push(`+${rewards.outfitTokens} ${t('jianghu.rewards.outfitTokens')}`)
  for (const [matId, qty] of Object.entries(rewards.materials)) {
    parts.push(`${formatMaterialName(matId)} x${qty}`)
  }
  for (const gemId of rewards.gemIds) {
    parts.push(formatGemName(gemId))
  }
  return parts.join(' | ')
}

function meetsRealmReq(minRealmId: RealmId): boolean {
  return playerRealmIdx.value >= getRealmTierIndex(minRealmId)
}
</script>

<template>
  <div class="dungeon-run-tab">
    <section class="card rules-banner">
      <div class="row-between">
        <h3>{{ t('dungeon.rulesTitle') }}</h3>
        <span class="weekly-pill" data-testid="weekly-world-boss-damage">
          {{ t('dungeon.weeklyDamageLabel', { dmg: m6Snapshot.dungeonReward.weeklyWorldBossDamage }) }}
        </span>
      </div>
      <div class="pill-row">
        <span class="law-pill">{{ t('dungeon.zeroEntryStaminaPill') }}</span>
        <span class="law-pill">{{ t('dungeon.unlimitedDailyPill') }}</span>
        <span class="law-pill">{{ t('dungeon.noSweepPill') }}</span>
      </div>
    </section>

    <div class="dungeon-list">
      <article
        v-for="dg in m6Snapshot.dungeons"
        :key="dg.dungeonId"
        class="dungeon-card"
        :class="{ 'is-active': activeDungeonId === dg.dungeonId }"
        :data-testid="`dungeon-card-${dg.dungeonId}`"
      >
        <div class="row-between">
          <div class="title-line">
            <strong>{{ t(dg.nameKey) }}</strong>
            <span class="tag-pill">{{ t(`realms.${dg.minRealmId}`) }}</span>
            <span v-if="dg.allowCoop" class="tag-pill">{{ t('dungeon.coopTag') }}</span>
            <span v-if="dg.isWeeklyRanked" class="tag-pill is-gold">{{ t('dungeon.weeklyRankedTag') }}</span>
          </div>
          <span class="meta">
            {{ t('dungeon.clearsLabel', { count: clearCounts[dg.dungeonId] ?? 0 }) }}
          </span>
        </div>

        <p class="desc">{{ t(dg.descriptionKey) }}</p>

        <div class="row-between">
          <span class="reward-line">
            {{ t('dungeon.claimCostLabel', { cost: dg.baseStaminaCost }) }} | {{ summarizeRewards(dg.rewards) }}
          </span>
          <div class="btn-row">
            <button
              type="button"
              class="act-btn"
              :disabled="!meetsRealmReq(dg.minRealmId)"
              :data-testid="`btn-dungeon-enter-${dg.dungeonId}`"
              @click="emit('action', { kind: 'dungeon_enter', dungeonId: dg.dungeonId })"
            >
              {{ t('dungeon.enterBtn') }}
            </button>
            <button
              type="button"
              class="act-btn primary"
              :data-testid="`btn-dungeon-complete-${dg.dungeonId}`"
              @click="emit('action', { kind: 'dungeon_complete', dungeonId: dg.dungeonId })"
            >
              {{ t('dungeon.completeBtn') }}
            </button>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.dungeon-run-tab,
.dungeon-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card,
.dungeon-card {
  padding: 9px 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dungeon-card.is-active {
  border-color: #d6b262;
  background: #211e14;
}
.row-between,
.pill-row,
.title-line,
.btn-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.pill-row,
.title-line,
.btn-row {
  justify-content: flex-start;
}
.card h3 {
  margin: 0;
  font-size: 13px;
  color: #e6c678;
}
.desc,
.meta,
.reward-line {
  margin: 0;
  font-size: 11px;
  color: #b7cabd;
}
.reward-line {
  color: #e2cb8d;
}
.law-pill,
.tag-pill,
.weekly-pill {
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 10px;
  border: 1px solid #485e4f;
  background: #131a16;
  color: #d7e4da;
}
.law-pill {
  border-color: #537c5b;
  color: #9ae0a8;
}
.tag-pill.is-gold,
.weekly-pill {
  border-color: #b58d40;
  color: #f4d68c;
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
