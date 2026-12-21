<script setup lang="ts">
// Ornate double-hairline lacquer & Xuan-paper card chrome with SVG corner filigree and optional overlapping title plaque.
import type { SectFrameVariant } from './sectPresentationThemes'

withDefaults(
  defineProps<{
    variant?: SectFrameVariant
    plaqueTitle?: string
    plaqueBadge?: string
    plaqueBadgeTestId?: string
    paperBgUrl?: string
    compact?: boolean
  }>(),
  {
    variant: 'gold',
    plaqueTitle: undefined,
    plaqueBadge: undefined,
    plaqueBadgeTestId: undefined,
    paperBgUrl: undefined,
    compact: false,
  },
)
</script>

<template>
  <div
    class="ornate-frame"
    :class="[`is-${variant}`, { 'has-plaque': Boolean(plaqueTitle), 'is-compact': compact }]"
    :style="
      variant === 'xuan_paper' && paperBgUrl
        ? { backgroundImage: `linear-gradient(180deg, rgba(246, 249, 251, 0.14), rgba(236, 242, 246, 0.22)), url('${paperBgUrl}')` }
        : undefined
    "
  >
    <span class="ornate-inner-rule" aria-hidden="true" />

    <!-- Four-corner SVG filigree brackets -->
    <svg class="ornate-corner is-tl" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 20V5L5 2H20M6 16V7L7 6H16" fill="none" stroke="currentColor" stroke-width="1.4" />
      <rect x="3" y="3" width="3" height="3" fill="currentColor" />
    </svg>
    <svg class="ornate-corner is-tr" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M22 20V5L19 2H4M18 16V7L17 6H8" fill="none" stroke="currentColor" stroke-width="1.4" />
      <rect x="18" y="3" width="3" height="3" fill="currentColor" />
    </svg>
    <svg class="ornate-corner is-bl" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 4V19L5 22H20M6 8V17L7 18H16" fill="none" stroke="currentColor" stroke-width="1.4" />
      <rect x="3" y="18" width="3" height="3" fill="currentColor" />
    </svg>
    <svg class="ornate-corner is-br" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M22 4V19L19 22H4M18 8V17L17 18H8" fill="none" stroke="currentColor" stroke-width="1.4" />
      <rect x="18" y="18" width="3" height="3" fill="currentColor" />
    </svg>

    <!-- Optional centered overlapping title plaque -->
    <div v-if="plaqueTitle" class="ornate-plaque">
      <span class="plaque-diamond" aria-hidden="true">&#9670;</span>
      <h4 class="plaque-title">{{ plaqueTitle }}</h4>
      <span
        v-if="plaqueBadge"
        class="plaque-badge"
        :data-testid="plaqueBadgeTestId"
      >
        {{ plaqueBadge }}
      </span>
      <span class="plaque-diamond" aria-hidden="true">&#9670;</span>
    </div>

    <div class="ornate-content">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.ornate-frame {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 12px 13px;
  border-radius: 5px;
  box-shadow: inset 0 0 20px rgba(0, 0, 0, 0.34);
}
.ornate-frame.is-compact {
  padding: 9px 11px;
}
.ornate-frame.has-plaque {
  margin-top: 10px;
  padding-top: 17px;
}

.ornate-frame.is-gold {
  background: var(--sect-card-bg, linear-gradient(180deg, rgba(20, 14, 7, 0.72), rgba(12, 8, 4, 0.82)));
  border: 1px solid rgba(215, 158, 52, 0.72);
  color: var(--sect-text, #f7ebd0);
}
.ornate-frame.is-gold .ornate-inner-rule {
  border-color: rgba(215, 158, 52, 0.24);
}
.ornate-frame.is-gold .ornate-corner {
  color: #e4b558;
}

.ornate-frame.is-silver {
  background: var(--sect-card-bg, linear-gradient(180deg, rgba(16, 22, 30, 0.76), rgba(11, 16, 22, 0.84)));
  border: 1px solid rgba(182, 194, 208, 0.56);
  color: var(--sect-text, #eef2f6);
}
.ornate-frame.is-silver .ornate-inner-rule {
  border-color: rgba(182, 194, 208, 0.2);
}
.ornate-frame.is-silver .ornate-corner {
  color: #becbd8;
}

.ornate-frame.is-xuan_paper {
  background-color: #edf1f4;
  background-size: cover;
  background-position: center;
  border: 1px solid rgba(40, 48, 58, 0.48);
  color: #161b22;
  box-shadow:
    inset 0 0 14px rgba(180, 190, 200, 0.35),
    0 6px 18px rgba(0, 0, 0, 0.28);
}
.ornate-frame.is-xuan_paper .ornate-inner-rule {
  border-color: rgba(40, 48, 58, 0.16);
}
.ornate-frame.is-xuan_paper .ornate-corner {
  color: #444f5e;
}

.ornate-inner-rule {
  position: absolute;
  inset: 4px;
  border: 1px solid transparent;
  border-radius: 3px;
  pointer-events: none;
}

.ornate-corner {
  position: absolute;
  width: 19px;
  height: 19px;
  pointer-events: none;
  z-index: 2;
}
.ornate-corner.is-tl { top: 2px; left: 2px; }
.ornate-corner.is-tr { top: 2px; right: 2px; }
.ornate-corner.is-bl { bottom: 2px; left: 2px; }
.ornate-corner.is-br { bottom: 2px; right: 2px; }

.ornate-plaque {
  position: absolute;
  top: -12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 3;
  isolation: isolate;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 15px;
  white-space: nowrap;
}
.ornate-plaque::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -2;
  background: linear-gradient(180deg, #f3cd6e 0%, #b5822a 100%);
  clip-path: polygon(
    9px 0,
    calc(100% - 9px) 0,
    100% 50%,
    calc(100% - 9px) 100%,
    9px 100%,
    0 50%
  );
}
.ornate-plaque::after {
  content: '';
  position: absolute;
  inset: 1.5px;
  z-index: -1;
  background: linear-gradient(180deg, #2a1d0d 0%, #140d06 100%);
  clip-path: polygon(
    8.5px 0,
    calc(100% - 8.5px) 0,
    100% 50%,
    calc(100% - 8.5px) 100%,
    8.5px 100%,
    0 50%
  );
}
.ornate-frame.is-silver .ornate-plaque::before {
  background: linear-gradient(180deg, #d7e0ea 0%, #7d8b9b 100%);
}
.ornate-frame.is-silver .ornate-plaque::after {
  background: linear-gradient(180deg, #1d2530 0%, #10151c 100%);
}
.plaque-diamond {
  font-size: 7px;
  color: #e4b558;
  opacity: 0.85;
}
.ornate-frame.is-silver .plaque-diamond {
  color: #cdd7e2;
}
.plaque-title {
  margin: 0;
  font-family: var(--pc-font-body, 'PC Paper Serif', serif);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  color: #ffe4a0;
  letter-spacing: 0.01em;
}
.ornate-frame.is-silver .plaque-title {
  color: #eef3f8;
}
.plaque-badge {
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid rgba(215, 158, 52, 0.52);
  background: rgba(215, 158, 52, 0.16);
  color: #ffe7a8;
  font-size: 10.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.ornate-content {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  gap: 6px;
}
</style>
