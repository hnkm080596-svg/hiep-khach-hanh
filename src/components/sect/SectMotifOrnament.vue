<script setup lang="ts">
// Bespoke handcrafted SVG 5-sect medallion crests with multi-stop metallic gradients and optional bare altar mode.
import { useId } from 'vue'
import type { SectMotifId } from './sectPresentationThemes'

const uid = useId()

withDefaults(
  defineProps<{
    motif: SectMotifId
    size?: 'sm' | 'md' | number
    tone?: 'accent' | 'focal'
    active?: boolean
    locked?: boolean
    bare?: boolean
  }>(),
  {
    size: 'md',
    tone: 'accent',
    active: false,
    locked: false,
    bare: false,
  },
)
</script>

<template>
  <span
    class="sect-motif"
    :class="[
      typeof size === 'string' ? `sect-motif--${size}` : '',
      tone === 'focal' ? 'sect-motif--focal' : '',
      { 'is-active': active, 'is-locked': locked },
    ]"
    :style="typeof size === 'number' ? { width: `${size}px`, height: `${size}px` } : undefined"
    aria-hidden="true"
  >
    <!-- Thieu Lam: Upright Orthogonal Buddhist Chu Van Medallion (unified with emblem-van-thieu-lam.svg) -->
    <svg v-if="motif === 'lotus_bell'" viewBox="0 0 48 48" fill="none">
      <defs>
        <linearGradient :id="`${uid}-gold-hi`" x1="12" y1="12" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#fff4c4" />
          <stop offset="52%" stop-color="#ebb952" />
          <stop offset="100%" stop-color="#9e6616" />
        </linearGradient>
      </defs>
      <circle
        v-if="!bare"
        cx="24"
        cy="24"
        r="20.5"
        stroke="currentColor"
        stroke-width="1"
        opacity="0.48"
      />
      <circle
        cx="24"
        cy="24"
        r="16.5"
        :stroke="locked ? 'currentColor' : `url(#${uid}-gold-hi)`"
        stroke-width="2"
        :fill="locked ? 'rgba(32, 28, 22, 0.35)' : 'rgba(112, 24, 16, 0.58)'"
      />
      <circle
        cx="24"
        cy="24"
        r="13.5"
        :stroke="locked ? 'currentColor' : '#d9a648'"
        stroke-width="0.9"
        opacity="0.42"
        fill="none"
      />
      <path
        d="M12 12H26.25V21.75H31.5V12H36V26.25H26.25V31.5H36V36H21.75V26.25H16.5V36H12V21.75H21.75V16.5H12Z"
        :fill="locked ? 'currentColor' : `url(#${uid}-gold-hi)`"
        stroke="#2b1305"
        stroke-width="1.15"
        stroke-linejoin="miter"
      />
    </svg>

    <!-- Vo Dang: Taiji Yin-Yang & Eight Trigram Cardinal Ring -->
    <svg v-else-if="motif === 'taiji_crane'" viewBox="0 0 48 48" fill="none">
      <circle cx="24" cy="24" r="20.5" stroke="currentColor" stroke-width="1.1" opacity="0.48" />
      <g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.76">
        <path d="M21 5.5H27M21 42.5H27M5.5 21V27M42.5 21V27" />
        <path d="M10.5 12.5L13.5 9.5M37.5 12.5L34.5 9.5M10.5 35.5L13.5 38.5M37.5 35.5L34.5 38.5" />
      </g>
      <circle cx="24" cy="24" r="13.5" fill="#131922" stroke="currentColor" stroke-width="1.4" />
      <path d="M24 10.5A13.5 13.5 0 0 1 24 37.5A6.75 6.75 0 0 1 24 24A6.75 6.75 0 0 0 24 10.5Z" fill="currentColor" opacity="0.95" />
      <circle cx="24" cy="17.25" r="2.2" fill="currentColor" />
      <circle cx="24" cy="30.75" r="2.2" fill="#131922" stroke="currentColor" stroke-width="1" />
    </svg>

    <!-- Ngu Doc: Poison Blossom & Miao Alchemy Cauldron -->
    <svg v-else-if="motif === 'miao_cauldron'" viewBox="0 0 48 48" fill="none">
      <polygon points="24,4.5 40.5,14 40.5,34 24,43.5 7.5,34 7.5,14" stroke="currentColor" stroke-width="1.3" opacity="0.78" />
      <polygon points="24,8 37,15.5 37,32.5 24,40 11,32.5 11,15.5" stroke="currentColor" stroke-width="0.8" opacity="0.4" />
      <path d="M24 10.5C27 14.5 27 19 24 23C21 19 21 14.5 24 10.5Z" fill="currentColor" opacity="0.72" />
      <path d="M14.5 23.5C14.5 18 33.5 18 33.5 23.5C33.5 31 28.5 35.5 24 35.5C19.5 35.5 14.5 31 14.5 23.5Z" stroke="currentColor" stroke-width="1.4" fill="currentColor" fill-opacity="0.22" />
      <path d="M17.5 38.5L20 34.5M30.5 38.5L28 34.5M12.5 23H14.5M33.5 23H35.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
    </svg>

    <!-- Dao Hoa Dao: Five-Petal Peach Blossom -->
    <svg v-else-if="motif === 'peach_bagua'" viewBox="0 0 48 48" fill="none">
      <circle cx="24" cy="24" r="19.5" stroke="currentColor" stroke-width="1.1" stroke-dasharray="4 2.5" opacity="0.62" />
      <circle cx="24" cy="14" r="5.2" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.3" />
      <circle cx="33.5" cy="21" r="5.2" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.3" />
      <circle cx="29.8" cy="32" r="5.2" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.3" />
      <circle cx="18.2" cy="32" r="5.2" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.3" />
      <circle cx="14.5" cy="21" r="5.2" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.3" />
      <circle cx="24" cy="24" r="3" fill="currentColor" />
    </svg>

    <!-- Cai Bang: Knotted Bamboo & Brotherhood Wine Gourd -->
    <svg v-else viewBox="0 0 48 48" fill="none">
      <path d="M16 8V40M13 18H19M13 29.5H19" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
      <path d="M16 14.5C21 12.5 24.5 10 27.5 8C24.5 12 21 15 16 16Z" fill="currentColor" opacity="0.78" />
      <circle cx="31.5" cy="18" r="5" stroke="currentColor" stroke-width="1.4" fill="currentColor" fill-opacity="0.22" />
      <circle cx="31.5" cy="30.5" r="7.5" stroke="currentColor" stroke-width="1.4" fill="currentColor" fill-opacity="0.26" />
      <path d="M27.5 23H35.5M29.5 12.5H33.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
    </svg>
  </span>
</template>

<style scoped>
.sect-motif {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--sect-accent, #f3c95f);
}
.sect-motif--focal {
  color: var(--sect-motif-focal, var(--sect-accent-strong, #ffe5a3));
}
.sect-motif.is-active {
  color: var(--sect-accent-strong, #ffe5a3);
}
.sect-motif.is-locked {
  color: #96a0b0;
  opacity: 0.78;
}
.sect-motif--sm {
  width: 24px;
  height: 24px;
}
.sect-motif--md {
  width: 38px;
  height: 38px;
}
.sect-motif svg {
  width: 100%;
  height: 100%;
}
</style>
