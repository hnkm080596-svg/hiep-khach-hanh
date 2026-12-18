<script setup lang="ts">
// Pure Cosmetic Wardrobe (0 combat stats, 30/90/180 pity, Silk exchange, octagonal SlotViews, zero raw technical IDs).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import type { EquipmentRarity } from '@/core/contracts/equipment'
import type { M5ActionCommand, M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import { wuxiaControlUrl } from '@/ui/wuxiaChrome'

const OUTFIT_SLOT_ICON = wuxiaControlUrl('equipment-slot-armor-v1')
const COSMETIC_TO_SLOT_RARITY: Readonly<Record<string, EquipmentRarity>> = {
  pham: 'common',
  huyen: 'uncommon',
  dia: 'rare',
  thien: 'epic',
  tuyet_the: 'legendary',
}

function mapOutfitRarity(rarity: string): EquipmentRarity {
  return COSMETIC_TO_SLOT_RARITY[rarity] ?? 'common'
}

interface Props {
  m5Snapshot: M5UiSnapshot
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M5ActionCommand): void }>()
const { t } = useI18n()

const gacha = computed(() => props.m5Snapshot.wuxiaContent.cosmeticGacha)
const recentPullsDesc = computed(() =>
  [...gacha.value.recentPulls].sort((a, b) => b.pullIndex - a.pullIndex).slice(0, 10),
)
const catalogById = computed(
  () => new Map(props.m5Snapshot.outfitCatalog.map((entry) => [entry.outfitId, entry])),
)

function isOwned(outfitId: string): boolean {
  return gacha.value.ownedOutfitIds.includes(outfitId)
}
</script>

<template>
  <div class="wardrobe-tab">
    <WuxiaCard class="wardrobe-banner">
      <div class="banner-top">
        <div class="banner-copy">
          <strong class="banner-title">{{ t('jianghu.wardrobe.bannerTitle') }}</strong>
          <p class="hint">
            {{
              t('jianghu.wardrobe.pitySummary', {
                dia: gacha.pitySinceDia,
                thien: gacha.pitySinceThien,
                tuyet: gacha.pitySinceTuyetThe,
                silk: gacha.cosmeticSilk,
              })
            }}
          </p>
          <p class="hint">
            {{
              t('jianghu.wardrobe.currencyLine', {
                tokens: gacha.outfitTokens,
                silk: gacha.cosmeticSilk,
                pulls: gacha.totalPulls,
              })
            }}
          </p>
        </div>

        <div class="banner-actions">
          <span class="zero-p2w-badge" data-testid="badge-zero-p2w">
            {{ t('jianghu.wardrobe.zeroP2wBadge') }}
          </span>
          <div class="btn-row">
            <WuxiaActionButton
              :filter-art="false"
              :gold="gacha.outfitTokens >= 1"
              :disabled="gacha.outfitTokens < 1"
              data-testid="btn-gacha-pull-1"
              @click="emit('action', { kind: 'gacha_pull', count: 1 })"
            >
              {{ t('jianghu.wardrobe.pullOneShort') }}
            </WuxiaActionButton>
            <WuxiaActionButton
              :filter-art="false"
              :gold="gacha.outfitTokens >= 10"
              :disabled="gacha.outfitTokens < 10"
              data-testid="btn-gacha-pull-10"
              @click="emit('action', { kind: 'gacha_pull', count: 10 })"
            >
              {{ t('jianghu.wardrobe.pullTenShort') }}
            </WuxiaActionButton>
          </div>
        </div>
      </div>
    </WuxiaCard>

    <WuxiaCard v-if="recentPullsDesc.length > 0" :title="t('jianghu.wardrobe.recentPullsTitle')">
      <div class="pull-log" data-testid="gacha-recent-pulls">
        <span v-for="entry in recentPullsDesc" :key="entry.pullIndex" class="pull-chip">
          #{{ entry.pullIndex }}
          {{ catalogById.get(entry.outfitId) ? t(catalogById.get(entry.outfitId)!.nameKey) : entry.outfitId }}
          ({{ t(`cosmetics.rarities.${entry.rarity}`) }})
          <template v-if="entry.wasDuplicate">
            &rarr; +{{ entry.silkAwarded }} {{ t('jianghu.rewards.cosmeticSilk') }}
          </template>
        </span>
      </div>
    </WuxiaCard>

    <div class="outfit-grid">
      <WuxiaCard
        v-for="outfit in m5Snapshot.outfitCatalog"
        :key="outfit.outfitId"
        class="outfit-card"
        :data-testid="`outfit-card-${outfit.outfitId}`"
      >
        <div class="outfit-head">
          <SlotView
            variant="equipment"
            :icon="OUTFIT_SLOT_ICON"
            :rarity="mapOutfitRarity(outfit.rarity)"
            :label="t(outfit.nameKey)"
            :description="t(`cosmetics.rarities.${outfit.rarity}`)"
            :selected="gacha.equippedOutfitId === outfit.outfitId"
            size="md"
          />
          <div class="outfit-title-col">
            <strong class="outfit-name">{{ t(outfit.nameKey) }}</strong>
            <div class="tag-row">
              <span class="rarity-pill" :data-rarity="outfit.rarity">
                {{ t(`cosmetics.rarities.${outfit.rarity}`) }}
              </span>
              <span v-if="gacha.equippedOutfitId === outfit.outfitId" class="equipped-tag">
                {{ t('jianghu.wardrobe.equippedTag') }}
              </span>
            </div>
          </div>
        </div>
        <p class="desc">{{ t(outfit.descriptionKey) }}</p>
        <div class="outfit-footer">
          <span class="meta">
            {{
              t('jianghu.wardrobe.silkCostLabel', {
                cost: outfit.silkExchangeCost,
                dup: outfit.duplicateSilkYield,
              })
            }}
          </span>
          <WuxiaActionButton
            v-if="isOwned(outfit.outfitId)"
            :filter-art="false"
            :gold="gacha.equippedOutfitId !== outfit.outfitId"
            :disabled="gacha.equippedOutfitId === outfit.outfitId"
            :data-testid="`btn-equip-outfit-${outfit.outfitId}`"
            @click="emit('action', { kind: 'outfit_equip', outfitId: outfit.outfitId })"
          >
            {{
              gacha.equippedOutfitId === outfit.outfitId
                ? t('jianghu.wardrobe.equippedTag')
                : t('jianghu.wardrobe.equipOutfitBtn')
            }}
          </WuxiaActionButton>
          <WuxiaButton
            v-else
            variant="secondary"
            size="sm"
            :disabled="gacha.cosmeticSilk < outfit.silkExchangeCost"
            :data-testid="`btn-exchange-silk-${outfit.outfitId}`"
            @click="emit('action', { kind: 'gacha_exchange_silk', outfitId: outfit.outfitId })"
          >
            {{ t('jianghu.wardrobe.exchangeSilkBtn', { cost: outfit.silkExchangeCost }) }}
          </WuxiaButton>
        </div>
      </WuxiaCard>
    </div>
  </div>
</template>

<style scoped>
.wardrobe-tab { display: flex; flex-direction: column; gap: 8px; }
.wardrobe-banner.wx-card { padding: 12px 14px; }
.banner-top, .outfit-footer, .btn-row, .pull-log, .tag-row {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px; justify-content: space-between;
}
.btn-row, .pull-log, .tag-row { justify-content: flex-start; gap: 6px; }
.banner-copy { display: flex; flex-direction: column; gap: 3px; }
.banner-title { font-size: 14px; color: #ffe39c; }
.banner-actions { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.zero-p2w-badge, .pull-chip, .rarity-pill {
  padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(178, 138, 67, 0.48);
  font-size: 11px; color: #f8dfa2;
}
.zero-p2w-badge { border-color: #3fa68b; color: #8eead0; background: rgba(63, 166, 139, 0.16); font-weight: 700; }
.outfit-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(275px, 1fr)); gap: 8px; }
.outfit-card.wx-card { display: flex; flex-direction: column; gap: 7px; padding: 11px 13px; }
.outfit-head { display: flex; align-items: center; gap: 10px; }
.outfit-title-col { display: flex; flex-direction: column; gap: 4px; }
.outfit-name { font-size: 13.5px; color: #ffe39c; }
.equipped-tag { color: #7ce2c5; font-weight: 700; font-size: 11px; }
.outfit-footer { margin-top: auto; padding-top: 4px; }
.hint, .desc, .meta { margin: 0; font-size: 11.5px; color: #cbbba0; }
</style>
