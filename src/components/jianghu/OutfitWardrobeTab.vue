<script setup lang="ts">
// Outfit Gacha Wardrobe (0 P2W combat stats, 30/90/180 pity, Silk exchange, Full Model Swap).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { OUTFIT_PITY_THRESHOLDS } from '@/core/contracts/wuxiaContent'
import type { M5ActionCommand, M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'

interface Props {
  m5Snapshot: M5UiSnapshot
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M5ActionCommand): void }>()
const { t } = useI18n()

const gacha = computed(() => props.m5Snapshot.wuxiaContent.cosmeticGacha)
const recentPullsDesc = computed(() => [...gacha.value.recentPulls].reverse().slice(0, 10))
const catalogById = computed(
  () => new Map(props.m5Snapshot.outfitCatalog.map((entry) => [entry.outfitId, entry])),
)

function isOwned(outfitId: string): boolean {
  return gacha.value.ownedOutfitIds.includes(outfitId)
}
</script>

<template>
  <div class="wardrobe-tab">
    <section class="card">
      <div class="row-between">
        <div>
          <h3>{{ t('jianghu.wardrobe.bannerTitle') }}</h3>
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
        <div class="badge-group">
          <span class="zero-p2w-badge" data-testid="badge-zero-p2w">
            {{ t('jianghu.wardrobe.zeroP2wBadge') }}
          </span>
          <span class="swap-badge">{{ t('jianghu.wardrobe.fullModelSwapNote') }}</span>
        </div>
      </div>

      <div class="pity-row">
        <span class="pity-pill">
          {{ t('jianghu.wardrobe.pityDia', { cur: gacha.pitySinceDia, max: OUTFIT_PITY_THRESHOLDS.dia }) }}
        </span>
        <span class="pity-pill">
          {{ t('jianghu.wardrobe.pityThien', { cur: gacha.pitySinceThien, max: OUTFIT_PITY_THRESHOLDS.thien }) }}
        </span>
        <span class="pity-pill">
          {{
            t('jianghu.wardrobe.pityTuyetThe', {
              cur: gacha.pitySinceTuyetThe,
              max: OUTFIT_PITY_THRESHOLDS.tuyet_the,
            })
          }}
        </span>
      </div>

      <div class="btn-row">
        <button
          type="button"
          class="act-btn primary"
          :disabled="gacha.outfitTokens < 1"
          data-testid="btn-gacha-pull-1"
          @click="emit('action', { kind: 'gacha_pull', count: 1 })"
        >
          {{ t('jianghu.wardrobe.pullOneBtn') }}
        </button>
        <button
          type="button"
          class="act-btn primary"
          :disabled="gacha.outfitTokens < 10"
          data-testid="btn-gacha-pull-10"
          @click="emit('action', { kind: 'gacha_pull', count: 10 })"
        >
          {{ t('jianghu.wardrobe.pullTenBtn') }}
        </button>
      </div>
    </section>

    <section v-if="recentPullsDesc.length > 0" class="card">
      <h3>{{ t('jianghu.wardrobe.recentPullsTitle') }}</h3>
      <div class="pull-log" data-testid="gacha-recent-pulls">
        <span v-for="entry in recentPullsDesc" :key="entry.pullIndex" class="pull-chip">
          #{{ entry.pullIndex }}
          {{ catalogById.get(entry.outfitId) ? t(catalogById.get(entry.outfitId)!.nameKey) : entry.outfitId }}
          ({{ t(`cosmetics.rarities.${entry.rarity}`) }})
          <template v-if="entry.wasDuplicate">
            -> +{{ entry.silkAwarded }} {{ t('jianghu.rewards.cosmeticSilk') }}
          </template>
        </span>
      </div>
    </section>

    <div class="outfit-grid">
      <article
        v-for="outfit in m5Snapshot.outfitCatalog"
        :key="outfit.outfitId"
        class="outfit-card"
        :class="{ 'is-equipped': gacha.equippedOutfitId === outfit.outfitId }"
        :data-testid="`outfit-card-${outfit.outfitId}`"
      >
        <div class="row-between">
          <strong>{{ t(outfit.nameKey) }}</strong>
          <span class="rarity-pill" :data-rarity="outfit.rarity">
            {{ t(`cosmetics.rarities.${outfit.rarity}`) }}
          </span>
        </div>
        <p class="desc">{{ t(outfit.descriptionKey) }}</p>
        <div class="row-between">
          <span class="meta">
            {{ t('jianghu.wardrobe.spritePackLabel') }}: <code>{{ outfit.spritePackId }}</code>
          </span>
          <span v-if="gacha.equippedOutfitId === outfit.outfitId" class="equipped-tag">
            {{ t('jianghu.wardrobe.equippedTag') }}
          </span>
        </div>
        <div class="row-between">
          <span class="meta">
            {{ t('jianghu.wardrobe.silkCostLabel', { cost: outfit.silkExchangeCost, dup: outfit.duplicateSilkYield }) }}
          </span>
          <button
            v-if="isOwned(outfit.outfitId)"
            type="button"
            class="act-btn primary"
            :disabled="gacha.equippedOutfitId === outfit.outfitId"
            :data-testid="`btn-equip-outfit-${outfit.outfitId}`"
            @click="emit('action', { kind: 'outfit_equip', outfitId: outfit.outfitId })"
          >
            {{
              gacha.equippedOutfitId === outfit.outfitId
                ? t('jianghu.wardrobe.equippedTag')
                : t('jianghu.wardrobe.equipOutfitBtn')
            }}
          </button>
          <button
            v-else
            type="button"
            class="act-btn"
            :disabled="gacha.cosmeticSilk < outfit.silkExchangeCost"
            :data-testid="`btn-exchange-silk-${outfit.outfitId}`"
            @click="emit('action', { kind: 'gacha_exchange_silk', outfitId: outfit.outfitId })"
          >
            {{ t('jianghu.wardrobe.exchangeSilkBtn', { cost: outfit.silkExchangeCost }) }}
          </button>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.wardrobe-tab {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card,
.outfit-card {
  padding: 9px 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.outfit-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 8px;
}
.outfit-card.is-equipped {
  border-color: #d6b262;
  background: #201e14;
}
.row-between,
.badge-group,
.pity-row,
.btn-row,
.pull-log {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.badge-group,
.pity-row,
.btn-row,
.pull-log {
  justify-content: flex-start;
}
.card h3 {
  margin: 0;
  font-size: 13px;
  color: #e6c678;
}
.hint,
.meta,
.desc {
  margin: 0;
  font-size: 11px;
  color: #b7cabd;
}
.zero-p2w-badge,
.swap-badge,
.pity-pill,
.pull-chip,
.rarity-pill,
.equipped-tag {
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 10px;
  border: 1px solid #485e4f;
  background: #131a16;
  color: #d7e4da;
}
.zero-p2w-badge {
  border-color: #537c5b;
  color: #9ae0a8;
}
.swap-badge,
.equipped-tag {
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
