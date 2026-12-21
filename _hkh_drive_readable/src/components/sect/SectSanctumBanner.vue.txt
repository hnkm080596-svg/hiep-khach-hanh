<script setup lang="ts">
// Ceremonial Sanctum top banner supporting translucent temple-bell framing and Yin-to-Yang sumi-e sweeps (Rule A13 pure).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SectMotifOrnament from './SectMotifOrnament.vue'
import type { SectPresentationTheme } from './sectPresentationThemes'

const props = defineProps<{
  sectId: string
  theme: SectPresentationTheme
  activeBranch?: string | null
  rankId?: string | null
  contribution: number
}>()

const { t, te } = useI18n()

const bannerInlineStyle = computed(() => {
  if (!props.theme.sanctumBannerBgUrl) return undefined
  return {
    backgroundImage: `linear-gradient(90deg, rgba(11, 15, 21, 0.84) 0%, rgba(16, 22, 30, 0.22) 38%, rgba(215, 222, 230, 0.22) 68%, rgba(236, 241, 245, 0.72) 100%), url('${props.theme.sanctumBannerBgUrl}')`,
  }
})

const branchLabel = computed(() =>
  props.activeBranch ? t(`sects.${props.sectId}.branches.${props.activeBranch}.name`) : null,
)
const rankLabel = computed(() => (props.rankId ? t(`sects.ranks.${props.rankId}`) : null))
const conceptBadgeLabel = computed(() =>
  te(`sects.${props.sectId}.conceptBadge`) ? t(`sects.${props.sectId}.conceptBadge`) : '',
)
</script>

<template>
  <header
    class="sanctum-banner"
    :class="theme.sanctumBannerBgUrl ? 'is-sumie-sweep' : 'is-ornate-lacquer'"
    :style="bannerInlineStyle"
  >
    <svg class="banner-scroll is-tl" viewBox="0 0 22 22" aria-hidden="true">
      <path d="M2 18V5L5 2H18" fill="none" stroke="currentColor" stroke-width="1.3" />
    </svg>
    <svg class="banner-scroll is-tr" viewBox="0 0 22 22" aria-hidden="true">
      <path d="M20 18V5L17 2H4" fill="none" stroke="currentColor" stroke-width="1.3" />
    </svg>
    <svg class="banner-scroll is-bl" viewBox="0 0 22 22" aria-hidden="true">
      <path d="M2 4V17L5 20H18" fill="none" stroke="currentColor" stroke-width="1.3" />
    </svg>
    <svg class="banner-scroll is-br" viewBox="0 0 22 22" aria-hidden="true">
      <path d="M20 4V17L17 20H4" fill="none" stroke="currentColor" stroke-width="1.3" />
    </svg>

    <div class="banner-left">
      <img
        v-if="theme.sanctumBannerSpriteUrl"
        :src="theme.sanctumBannerSpriteUrl"
        :alt="t(`sects.${sectId}.name`)"
        class="banner-sprite-emblem"
      />
      <SectMotifOrnament
        v-else
        :motif="theme.motif"
        :size="42"
        active
      />
      <div class="banner-title-wrap">
        <h3
          class="sanctum-title"
          :class="{ 'is-italic-serif': theme.titleFontStyle === 'italic_serif' }"
        >
          {{ t(`sects.${sectId}.name`) }}
        </h3>
        <span v-if="conceptBadgeLabel" class="sanctum-sub">{{ conceptBadgeLabel }}</span>
      </div>
    </div>

    <div class="banner-pills">
      <span v-if="branchLabel" class="sanctum-pill">
        {{ branchLabel }}
      </span>
      <span v-if="rankLabel" class="sanctum-pill">
        {{ rankLabel }}
      </span>
      <span class="sanctum-pill is-accent">
        {{ t('sects.contributionLabel', { val: Math.floor(contribution) }) }}
      </span>
    </div>
  </header>
</template>

<style scoped>
.sanctum-banner {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 14px;
  border-radius: 5px;
  min-height: 58px;
  flex-shrink: 0;
}

.sanctum-banner.is-ornate-lacquer {
  background: linear-gradient(
    90deg,
    rgba(16, 11, 5, 0.82) 0%,
    rgba(18, 12, 6, 0.04) 36%,
    rgba(18, 12, 6, 0.04) 64%,
    rgba(16, 11, 5, 0.82) 100%
  );
  border: 1px solid rgba(215, 158, 52, 0.54);
  box-shadow: inset 0 0 0 1px rgba(215, 158, 52, 0.14);
}

.sanctum-banner.is-sumie-sweep {
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  border: 1px solid rgba(182, 194, 208, 0.52);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
}

.banner-scroll {
  position: absolute;
  width: 15px;
  height: 15px;
  color: var(--sect-border, #d79e34);
  opacity: 0.78;
  pointer-events: none;
}
.banner-scroll.is-tl { top: 2px; left: 2px; }
.banner-scroll.is-tr { top: 2px; right: 2px; }
.banner-scroll.is-bl { bottom: 2px; left: 2px; }
.banner-scroll.is-br { bottom: 2px; right: 2px; }

.banner-left {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.banner-sprite-emblem {
  width: 46px;
  height: 46px;
  object-fit: contain;
  flex-shrink: 0;
}

.banner-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.sanctum-title {
  margin: 0;
  font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', serif);
  font-size: 29px;
  font-weight: 400;
  line-height: 1.15;
  color: var(--sect-accent-strong, #ffe5a3);
}
.sanctum-title.is-italic-serif {
  font-family: var(--pc-font-body, 'PC Paper Serif', serif);
  font-style: italic;
  font-weight: 700;
  font-size: 25px;
  letter-spacing: 0.01em;
}
.is-ornate-lacquer .sanctum-title {
  background: var(--sect-callig-bg, linear-gradient(180deg, #fff0ba 0%, #e6b450 56%, #b67b20 100%));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.is-sumie-sweep .sanctum-title {
  color: #f3f7fb;
}

.sanctum-sub {
  font-size: 11px;
  color: var(--sect-muted, #cbb88f);
  letter-spacing: 0.02em;
}
.is-sumie-sweep .sanctum-sub {
  color: #c2cedb;
}

.banner-pills {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.sanctum-pill {
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid rgba(215, 158, 52, 0.48);
  background: rgba(14, 11, 7, 0.78);
  color: #f4e2b8;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
}
.sanctum-pill.is-accent {
  border-color: #e2b14d;
  background: rgba(128, 88, 26, 0.34);
  color: #ffeaad;
}

.is-sumie-sweep .sanctum-pill,
.is-sumie-sweep .sanctum-pill.is-accent {
  background: rgba(247, 250, 252, 0.92);
  color: #161b22;
  border-color: rgba(42, 52, 66, 0.36);
}
</style>
