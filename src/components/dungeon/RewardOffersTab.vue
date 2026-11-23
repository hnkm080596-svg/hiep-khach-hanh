<script setup lang="ts">
// ClaimResourcePool 72h pending battle reward offers queue with 1x/2x/3x tiered Stamina claims
// and 0-Stamina dismissal. Zero completed gear drops strictly enforced.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  MAX_PENDING_REWARD_OFFERS,
  REWARD_CLAIM_TIERS,
  type PendingBattleRewardOffer,
} from '@/core/contracts/dungeonReward'
import type { M6ActionCommand, M6UiSnapshot } from '@/core/orchestration/SessionM6Actions'

interface Props {
  m6Snapshot: M6UiSnapshot
  nowMs: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M6ActionCommand): void }>()
const { t, te } = useI18n()

const offers = computed(() => props.m6Snapshot.dungeonReward.pendingOffers)

function resolveOfferTitle(offer: PendingBattleRewardOffer): string {
  return te(offer.titleKey) ? t(offer.titleKey) : offer.titleKey
}

function formatOfferHoursLeft(offer: PendingBattleRewardOffer): number {
  return Math.max(0, Math.ceil((offer.expiresAtMs - props.nowMs) / 3_600_000))
}

function formatOfferRewards(offer: PendingBattleRewardOffer): string {
  const parts: string[] = []
  if (offer.rewards.silver > 0) parts.push(`+${offer.rewards.silver} ${t('jianghu.rewards.silver')}`)
  if (offer.rewards.combatExp > 0) parts.push(`+${offer.rewards.combatExp} ${t('jianghu.rewards.combatExp')}`)
  if (offer.rewards.outfitTokens > 0) parts.push(`+${offer.rewards.outfitTokens} ${t('jianghu.rewards.outfitTokens')}`)
  for (const [matId, qty] of Object.entries(offer.rewards.materials)) {
    const key = `materials.${matId}`
    parts.push(`${te(key) ? t(key) : matId} x${qty}`)
  }
  for (const gemId of offer.rewards.gemIds) {
    const key = `equipment.gems.${gemId}.name`
    parts.push(te(key) ? t(key) : gemId)
  }
  return parts.join(' | ')
}
</script>

<template>
  <div class="offers-tab">
    <section class="card">
      <div class="row-between">
        <h3>{{ t('offers.queueTitle') }}</h3>
        <span class="meta">
          {{ t('offers.queueCount', { count: offers.length, max: MAX_PENDING_REWARD_OFFERS }) }}
        </span>
      </div>
      <p class="desc">{{ t('offers.queueDesc') }}</p>
    </section>

    <p v-if="offers.length === 0" class="empty-hint" data-testid="offers-empty-state">
      {{ t('offers.emptyHint') }}
    </p>

    <div class="offer-list">
      <article
        v-for="offer in offers"
        :key="offer.offerId"
        class="offer-card"
        :data-testid="`offer-card-${offer.offerId}`"
      >
        <div class="row-between">
          <div>
            <span class="source-pill">{{ t(`offers.sources.${offer.sourceKind}`) }}</span>
            <strong>{{ resolveOfferTitle(offer) }}</strong>
          </div>
          <span class="meta">
            {{ t('offers.ttlHoursLeft', { hours: formatOfferHoursLeft(offer) }) }}
          </span>
        </div>

        <p class="reward-line">{{ formatOfferRewards(offer) }}</p>

        <div class="btn-row">
          <button
            v-for="tier in REWARD_CLAIM_TIERS"
            :key="tier"
            type="button"
            class="act-btn primary"
            :disabled="m6Snapshot.staminaCurrent < offer.baseStaminaCost * tier"
            :data-testid="`btn-claim-offer-${offer.offerId}-${tier}`"
            @click="emit('action', { kind: 'reward_claim', offerId: offer.offerId, tier })"
          >
            {{
              t('offers.claimTierBtn', {
                tier,
                cost: offer.baseStaminaCost * tier,
              })
            }}
          </button>
          <button
            type="button"
            class="act-btn"
            :data-testid="`btn-dismiss-offer-${offer.offerId}`"
            @click="emit('action', { kind: 'reward_dismiss', offerId: offer.offerId })"
          >
            {{ t('offers.dismissBtn') }}
          </button>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.offers-tab,
.offer-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card,
.offer-card {
  padding: 9px 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.row-between,
.btn-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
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
.empty-hint {
  margin: 0;
  font-size: 11px;
  color: #b7cabd;
}
.reward-line {
  margin: 0;
  font-size: 11px;
  color: #e2cb8d;
}
.source-pill {
  margin-right: 6px;
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 10px;
  border: 1px solid #485e4f;
  background: #131a16;
  color: #d7e4da;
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
