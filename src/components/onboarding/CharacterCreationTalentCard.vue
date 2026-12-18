<script setup lang="ts">
// Expanded 6-Origin (Xuat Than) selector card on Scene 01B (zero fate roll, seal-only Luc Can bonuses,
// fixed Origin passive, starter Heart Method book, basic weapon skill, and starter weapon).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  getOriginById,
  ORIGINS_CATALOG,
  type OriginId,
} from '@/data/character/originsCatalog'
import {
  wuxiaLucCanSealUrl,
  wuxiaXinfaBookUrl,
  type WuxiaLucCanStatKey,
} from '@/ui/wuxiaChrome'

const props = defineProps<{
  originId: OriginId
}>()

const emit = defineEmits<{
  (e: 'selectOrigin', originId: OriginId): void
  (e: 'hoverOrigin', originId: OriginId | null): void
}>()

const { t } = useI18n()

const LUC_CAN_ORDER: readonly WuxiaLucCanStatKey[] = [
  'tiLi',
  'shenFa',
  'genGu',
  'neiLi',
  'zhiJue',
  'jingJue',
]

const selectedOrigin = computed(() => getOriginById(props.originId))

const lucCanBonusSeals = computed(() => {
  const bonus = selectedOrigin.value.fixedLucCan
  return LUC_CAN_ORDER.flatMap((key) => {
    const val = bonus[key]
    if (typeof val !== 'number' || val <= 0) return []
    return [{ key, val, sealUrl: wuxiaLucCanSealUrl(key, 'active') }]
  })
})

const starterHeartBookUrl = computed(() =>
  wuxiaXinfaBookUrl('yang', selectedOrigin.value.starterKit.heartMethodId),
)
</script>

<template>
  <section class="origin-dossier-band" data-testid="origin-fate-card">
    <div class="origin-header">
      <span class="sec-diamond" aria-hidden="true">&#9670;</span>
      <h2 class="sec-title">{{ t('onboarding.creation.originLabel') }}</h2>
      <div class="sec-rule" />
      <span class="origin-picked-name" data-testid="selected-origin-name">
        {{ t(selectedOrigin.nameKey) }}
      </span>
    </div>

    <div class="origin-grid" role="radiogroup" :aria-label="t('onboarding.creation.originLabel')">
      <button
        v-for="origin in ORIGINS_CATALOG"
        :key="origin.id"
        type="button"
        role="radio"
        class="origin-chip"
        :class="{ 'is-active': origin.id === originId }"
        :aria-checked="origin.id === originId"
        :data-testid="`btn-origin-${origin.id}`"
        @pointerenter="emit('hoverOrigin', origin.id)"
        @pointerleave="emit('hoverOrigin', null)"
        @focus="emit('hoverOrigin', origin.id)"
        @blur="emit('hoverOrigin', null)"
        @click="emit('selectOrigin', origin.id)"
      >
        <span class="origin-chip-title">{{ t(origin.nameKey) }}</span>
        <span class="origin-chip-sub">{{ t(origin.subtitleKey) }}</span>
      </button>
    </div>

    <div class="origin-summary">
      <p class="origin-lore">{{ t(selectedOrigin.descKey) }}</p>

      <div class="origin-seals-row">
        <span class="meta-kicker">{{ t('onboarding.creation.fixedLucCanLabel') }}</span>
        <div class="seals-list" data-testid="selected-origin-luccan">
          <span
            v-for="entry in lucCanBonusSeals"
            :key="entry.key"
            class="luccan-seal-chip"
            :title="t(`v3.xinfa.ui.statRows.${entry.key}`)"
            :aria-label="`${t(`v3.xinfa.ui.statRows.${entry.key}`)} +${entry.val}`"
            :data-testid="`origin-luccan-${entry.key}`"
          >
            <img :src="entry.sealUrl" alt="" class="luccan-seal-img" />
            <strong class="luccan-seal-val">+{{ entry.val }}</strong>
          </span>
        </div>
      </div>

      <div class="origin-passive-box">
        <div class="origin-passive-head">
          <span class="meta-kicker">{{ t('onboarding.creation.originPassiveLabel') }}</span>
          <span class="origin-passive-tag" data-testid="selected-origin-passive">
            {{ t(selectedOrigin.passiveNameKey) }}
          </span>
        </div>
        <p class="origin-passive-desc">{{ t(selectedOrigin.passiveDescKey) }}</p>
      </div>

      <div class="origin-kit-grid" data-testid="selected-origin-starter-kit">
        <div class="kit-cell kit-cell--book">
          <img :src="starterHeartBookUrl" alt="" class="kit-book-thumb" />
          <div class="kit-cell-copy">
            <span class="kit-label">{{ t('onboarding.creation.starterHeartMethodLabel') }}</span>
            <strong class="kit-value" data-testid="selected-origin-heart-method">
              {{ t(`xinfa.scrolls.${selectedOrigin.starterKit.heartMethodId}`) }}
            </strong>
          </div>
        </div>

        <div class="kit-cell">
          <span class="kit-label">{{ t('onboarding.creation.starterBasicSkillLabel') }}</span>
          <strong class="kit-value" data-testid="selected-origin-basic-skill">
            {{ t(`skills.${selectedOrigin.starterKit.autoSkillId}.name`) }}
          </strong>
        </div>

        <div class="kit-cell">
          <span class="kit-label">{{ t('onboarding.creation.starterWeaponLabel') }}</span>
          <strong class="kit-value" data-testid="selected-origin-weapon">
            {{ t(selectedOrigin.starterKit.starterWeaponNameKey) }}
          </strong>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.origin-dossier-band {
  flex: 1;
  min-height: 0;
  border-top: 1px solid rgba(196, 155, 75, 0.45);
  padding: 12px 6px 8px;
  display: flex;
  flex-direction: column;
  gap: 11px;
}
.origin-header {
  display: flex;
  align-items: center;
  gap: 9px;
}
.sec-diamond { color: #d8a64e; font-size: 11px; line-height: 1; }
.sec-title { margin: 0; font: 700 15px var(--pc-font-body); color: #f6e7c6; letter-spacing: 0.03em; }
.sec-rule { flex: 1; height: 1px; background: linear-gradient(90deg, rgba(214, 174, 96, 0.72), rgba(214, 174, 96, 0.08)); }
.origin-picked-name { font: 700 14px var(--pc-font-body); color: #f5ce7c; white-space: nowrap; }
.origin-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 9px;
}
.origin-chip {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 9px 11px;
  border-radius: 4px;
  border: 1px solid rgba(206, 168, 96, 0.42);
  background: linear-gradient(180deg, rgba(24, 26, 20, 0.62), rgba(14, 16, 12, 0.72));
  color: #d6c59f;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.14s ease, background 0.14s ease, transform 0.14s ease, box-shadow 0.14s ease;
}
.origin-chip:hover:not(.is-active) {
  border-color: rgba(240, 206, 128, 0.78);
  color: #fff2d4;
  transform: translateY(-1px);
}
.wuxing-tradeoff-note {
  margin: 2px 0 0;
  padding: 6px 9px;
  border-radius: 4px;
  border: 1px solid rgba(214, 174, 96, 0.35);
  background: rgba(18, 22, 16, 0.56);
  color: #e4cf9f;
  font-size: 11.5px;
  line-height: 1.4;
}
.origin-chip.is-active {
  border-color: #f5cf78;
  background: linear-gradient(180deg, rgba(188, 138, 52, 0.36), rgba(34, 38, 24, 0.76));
  color: #fff6dc;
  box-shadow: inset 0 0 12px rgba(245, 200, 102, 0.3), 0 4px 10px rgba(0, 0, 0, 0.35);
}
.origin-chip-title {
  font: 700 13.5px/1.15 var(--pc-font-body);
  color: inherit;
}
.origin-chip-sub {
  font: 400 11px/1.22 var(--pc-font-body);
  color: #bfb08e;
}
.origin-chip.is-active .origin-chip-sub {
  color: #ebd9ad;
}
.origin-summary {
  flex: 1;
  min-height: 0;
  padding: 12px 14px;
  border-radius: 5px;
  background: rgba(14, 16, 13, 0.56);
  border: 1px solid rgba(196, 155, 75, 0.38);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
}
.origin-lore {
  margin: 0;
  font: 400 12.5px/1.38 var(--pc-font-body);
  color: #dfd0ae;
}
.origin-seals-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 10px;
  border-radius: 4px;
  background: rgba(24, 22, 16, 0.62);
  border: 1px solid rgba(196, 155, 75, 0.25);
}
.meta-kicker {
  font: 700 11px/1.2 var(--pc-font-body);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #c8a86a;
  white-space: nowrap;
}
.seals-list {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.luccan-seal-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px 2px 4px;
  border-radius: 999px;
  border: 1px solid rgba(226, 184, 96, 0.52);
  background: rgba(38, 30, 18, 0.72);
}
.luccan-seal-img {
  width: 28px;
  height: 28px;
  object-fit: contain;
  display: block;
}
.luccan-seal-val {
  font: 800 13.5px/1 var(--pc-font-body);
  color: #ffe29a;
}
.origin-passive-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.origin-passive-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.origin-passive-tag {
  padding: 2px 9px;
  border-radius: 3px;
  border: 1px solid rgba(154, 224, 174, 0.48);
  background: rgba(24, 62, 42, 0.52);
  color: #9de6b5;
  font: 700 12px/1.2 var(--pc-font-body);
}
.origin-passive-desc {
  margin: 0;
  font: 400 12.5px/1.35 var(--pc-font-body);
  color: #e4d5b2;
}
.origin-kit-grid {
  display: grid;
  grid-template-columns: 1.25fr 1fr 1fr;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(196, 155, 75, 0.28);
}
.kit-cell {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  padding: 6px 9px;
  border-radius: 4px;
  background: rgba(24, 24, 18, 0.68);
  border: 1px solid rgba(196, 155, 75, 0.3);
  min-width: 0;
}
.kit-cell--book {
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
}
.kit-book-thumb {
  width: 34px;
  height: 34px;
  object-fit: contain;
  flex-shrink: 0;
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.55));
}
.kit-cell-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.kit-label {
  font: 600 10.5px/1.1 var(--pc-font-body);
  color: #bca578;
}
.kit-value {
  font: 700 12px/1.2 var(--pc-font-body);
  color: #f7e6bf;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
