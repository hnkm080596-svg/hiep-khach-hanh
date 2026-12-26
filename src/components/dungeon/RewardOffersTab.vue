<script setup lang="ts">
// Redesigned 72h pending battle reward offers queue with octagonal SlotView rewards and x1/x2/x3 Stamina claim buttons.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import {
  MAX_PENDING_REWARD_OFFERS,
  REWARD_CLAIM_TIERS,
  type PendingBattleRewardOffer,
} from '@/core/contracts/dungeonReward'
import type { M6ActionCommand, M6UiSnapshot } from '@/core/orchestration/SessionM6Actions'
import { buildDungeonRewardSlots, type RewardSlotEntry } from '@/ui/wuxiaRewardSlots'

interface Props {
  m6Snapshot: M6UiSnapshot
  staminaCurrent?: number
  nowMs: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M6ActionCommand): void }>()
const { t, te } = useI18n()

const offers = computed(() => props.m6Snapshot.dungeonReward.pendingOffers)
const effectiveStamina = computed(() =>
  typeof props.staminaCurrent === 'number' ? props.staminaCurrent : props.m6Snapshot.staminaCurrent,
)

function resolveOfferTitle(offer: PendingBattleRewardOffer): string {
  return te(offer.titleKey) ? t(offer.titleKey) : offer.titleKey
}

function formatOfferHoursLeft(offer: PendingBattleRewardOffer): number {
  return Math.max(0, Math.ceil((offer.expiresAtMs - props.nowMs) / 3_600_000))
}

function resolveOfferSlots(offer: PendingBattleRewardOffer): readonly RewardSlotEntry[] {
  return buildDungeonRewardSlots(offer.rewards, (k, p) => t(k, p ?? {}), te)
}
</script>

<template>
  <div class="offers-tab">
    <WuxiaCard :title="t('offers.queueTitle')">
      <p class="meta">{{ t('offers.staminaRule') }}</p>
      <div class="row-between">
        <span class="holding-badge">
          {{ t('offers.holdingShort', { count: offers.length, max: MAX_PENDING_REWARD_OFFERS }) }}
        </span>
      </div>
      <p v-if="offers.length >= MAX_PENDING_REWARD_OFFERS" class="meta" role="status">{{ t('offers.queueFullHint') }}</p>
    </WuxiaCard>

    <p v-if="offers.length === 0" class="empty-hint" data-testid="offers-empty-state">
      {{ t('offers.emptyHint') }}
    </p>

    <div class="offer-list">
      <WuxiaCard
        v-for="offer in offers"
        :key="offer.offerId"
        class="offer-card"
        :data-testid="`offer-card-${offer.offerId}`"
      >
        <div class="row-between">
          <div class="title-group">
            <span class="source-pill">{{ t(`offers.sources.${offer.sourceKind}`) }}</span>
            <strong class="offer-title">{{ resolveOfferTitle(offer) }}</strong>
          </div>
          <span class="meta">{{ t('offers.ttlHoursLeft', { hours: formatOfferHoursLeft(offer) }) }}</span>
        </div>

        <p v-if="offer.rareRollPending" class="meta">{{ t('offers.rareRollHint') }}</p>
        <div class="offer-bottom">
          <div class="offer-slots">
            <SlotView
              v-for="slot in resolveOfferSlots(offer)"
              :key="slot.key"
              variant="item"
              size="sm"
              :icon="slot.icon"
              :rarity="slot.rarity"
              :count="slot.count"
              :label="slot.label"
              :description="slot.description"
            />
          </div>

          <div class="btn-row">
            <WuxiaActionButton
              v-for="tier in REWARD_CLAIM_TIERS"
              :key="tier"
              :filter-art="false"
              :gold="tier === 3 && effectiveStamina + 1e-6 >= offer.baseStaminaCost * tier"
              :disabled="effectiveStamina + 1e-6 < offer.baseStaminaCost * tier"
              :data-testid="`btn-claim-offer-${offer.offerId}-${tier}`"
              @click="emit('action', { kind: 'reward_claim', offerId: offer.offerId, tier })"
            >
              {{ t('offers.xTierShort', { tier, cost: offer.baseStaminaCost * tier }) }}
            </WuxiaActionButton>
            <WuxiaButton
              variant="danger"
              size="sm"
              :data-testid="`btn-dismiss-offer-${offer.offerId}`"
              @click="emit('action', { kind: 'reward_dismiss', offerId: offer.offerId })"
            >
              {{ t('offers.dismissShortBtn') }}
            </WuxiaButton>
          </div>
        </div>
      </WuxiaCard>
    </div>
  </div>
</template>

<style scoped>
.offers-tab, .offer-list { display: flex; flex-direction: column; gap: 8px; }
.row-between, .offer-bottom, .btn-row, .title-group, .offer-slots {
  display: flex; flex-wrap: wrap; align-items: center; gap: 7px; justify-content: space-between;
}
.title-group, .offer-slots, .btn-row { justify-content: flex-start; }
.offer-card.wx-card { display: flex; flex-direction: column; gap: 9px; padding: 12px 14px; }
.holding-badge {
  padding: 2px 9px; border-radius: 999px; border: 1px solid #3fa68b;
  background: rgba(63, 166, 139, 0.16); color: #82ebd0; font-size: 11px; font-weight: 700;
}
.source-pill {
  padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(214, 173, 88, 0.6);
  background: rgba(214, 173, 88, 0.16); color: #f8dfa2; font-size: 10.5px; font-weight: 700;
}
.offer-title { font-size: 13.5px; color: #ffe39c; }
.empty-hint { margin: 8px auto; color: #5a4630; font-size: 12.5px; font-weight: 700; }
.meta { margin: 0; font-size: 11.5px; color: #cbbba0; }
</style>
