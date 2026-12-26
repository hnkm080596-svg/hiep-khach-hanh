<script setup lang="ts">
// Bespoke handcrafted SVG glyphs for duty icons, vermilion/silver chops, and lotus meter ornaments.
import { useId } from 'vue'

const uid = useId()

withDefaults(
  defineProps<{
    kind: 'duty' | 'seal' | 'lotus_emblem'
    variant?: string
    label?: string
    size?: number
  }>(),
  {
    variant: 'scroll',
    label: '',
    size: 28,
  },
)
</script>

<template>
  <!-- 5 Duty Glyphs -->
  <span
    v-if="kind === 'duty'"
    class="glyph-wrap glyph-duty"
    :style="{ width: `${size}px`, height: `${size}px` }"
    aria-hidden="true"
  >
    <svg v-if="variant === 'broom'" viewBox="0 0 36 36" fill="none">
      <path d="M27.5 5.5L16.5 19.5" stroke="#e6b756" stroke-width="2.2" stroke-linecap="round" />
      <path d="M13.5 18L19 22L13.5 31L6.5 25.5L13.5 18Z" fill="rgba(230, 183, 86, 0.34)" stroke="#f3cf76" stroke-width="1.35" stroke-linejoin="round" />
      <path d="M10.5 27.5L14 21.5M12.5 29L16 23M8.5 26L12 20.5" stroke="#ffe5a3" stroke-width="1" opacity="0.9" />
    </svg>

    <svg v-else-if="variant === 'censer'" viewBox="0 0 36 36" fill="none">
      <path d="M14 11C13 8.8 15 7.2 14 5M22 11C23 8.8 21 7.2 22 5" stroke="#ffe49e" stroke-width="1.2" stroke-linecap="round" opacity="0.72" />
      <path d="M18 13.5V8" stroke="#f0c464" stroke-width="1.4" stroke-linecap="round" />
      <path d="M9.5 15H26.5C26.5 22 22.8 26 18 26C13.2 26 9.5 22 9.5 15Z" fill="rgba(222, 166, 68, 0.3)" stroke="#f0c464" stroke-width="1.4" />
      <path d="M8 16.5C6.2 16.5 6.2 20 9.5 20M28 16.5C29.8 16.5 29.8 20 26.5 20" stroke="#f0c464" stroke-width="1.35" stroke-linecap="round" />
      <path d="M12.5 29.5L14.5 25.5M23.5 29.5L21.5 25.5M18 30V26" stroke="#f0c464" stroke-width="1.6" stroke-linecap="round" />
    </svg>

    <svg v-else-if="variant === 'trail'" viewBox="0 0 36 36" fill="none">
      <circle cx="18" cy="18" r="15.5" fill="rgba(20, 28, 38, 0.85)" stroke="currentColor" stroke-width="1.15" opacity="0.65" />
      <path d="M7.5 24.5L14 14L19 19.5L24 11.5L28.5 24.5Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
      <path d="M12.5 27.5C15.5 24.5 20 24.5 24.5 22" stroke="#8de8c2" stroke-width="1.3" stroke-linecap="round" />
    </svg>

    <svg v-else-if="variant === 'contemplate'" viewBox="0 0 36 36" fill="none">
      <circle cx="18" cy="18" r="15.5" fill="rgba(20, 28, 38, 0.85)" stroke="currentColor" stroke-width="1.15" opacity="0.65" />
      <circle cx="18" cy="11.5" r="2.8" fill="currentColor" opacity="0.95" />
      <path d="M18 15C14.2 15.8 12.8 19.4 12.8 22.5L9.2 26H26.8L23.2 22.5C23.2 19.4 21.8 15.8 18 15Z" fill="currentColor" opacity="0.9" />
    </svg>

    <svg v-else viewBox="0 0 36 36" fill="none">
      <circle cx="18" cy="18" r="15.5" fill="rgba(20, 28, 38, 0.85)" stroke="currentColor" stroke-width="1.15" opacity="0.65" />
      <rect x="11.5" y="9" width="13" height="18" rx="1.5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.3" />
      <path d="M10 10.5H26M10 25.5H26" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      <path d="M14.5 15H21.5M14.5 18.5H21.5M14.5 22H19" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
    </svg>
  </span>

  <!-- Vermilion & Monochrome Taiji Chops -->
  <span
    v-else-if="kind === 'seal'"
    class="glyph-seal"
    :class="`glyph-seal--${variant}`"
    :aria-label="label || undefined"
  >
    <template v-if="variant === 'vajra_round'">
      <svg viewBox="0 0 20 20" width="15" height="15" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="7.8" stroke="#f5c95e" stroke-width="1.2" />
        <path d="M10 2.8L12.1 7.9L17.2 10L12.1 12.1L10 17.2L7.9 12.1L2.8 10L7.9 7.9L10 2.8Z" fill="rgba(245, 201, 94, 0.28)" stroke="#ffe5a3" stroke-width="1.1" stroke-linejoin="round" />
        <circle cx="10" cy="10" r="2.0" fill="#ffe5a3" />
      </svg>
      <span>{{ label }}</span>
    </template>
    <template v-else-if="variant === 'vermilion_round'">
      <svg viewBox="0 0 20 20" width="14" height="14" fill="none" aria-hidden="true">
        <rect x="2.5" y="2.5" width="15" height="15" rx="2.5" stroke="currentColor" stroke-width="1.3" fill="rgba(196, 62, 46, 0.18)" />
        <path d="M6.5 7H13.5M10 5.5V14.5M6.8 10.5H13.2M6.5 13.8H13.5" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" />
      </svg>
      <span>{{ label }}</span>
    </template>
    <template v-else-if="variant === 'taiji_round'">
      <svg viewBox="0 0 20 20" width="15" height="15" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" stroke="currentColor" stroke-width="1.2" />
        <path d="M10 1.5A8.5 8.5 0 0 1 10 18.5A4.25 4.25 0 0 1 10 10A4.25 4.25 0 0 0 10 1.5Z" fill="currentColor" />
        <circle cx="10" cy="5.75" r="1.4" fill="currentColor" />
        <circle cx="10" cy="14.25" r="1.4" fill="#161e28" />
      </svg>
      <span>{{ label }}</span>
    </template>
    <template v-else>
      <svg viewBox="0 0 28 28" width="22" height="22" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="24" height="24" rx="2" stroke="#b63729" stroke-width="1.8" fill="rgba(182, 55, 41, 0.08)" />
        <path
          d="M7 7.5H21M10.5 7.5V19.5M17.5 7.5V19.5M7.5 13.5H20.5M7.5 19.5H20.5M14 5.5V13.5M8 22.5H20"
          stroke="#b63729"
          stroke-width="1.35"
          stroke-linecap="round"
        />
      </svg>
    </template>
  </span>

  <!-- Sculpted Golden Lotus Meter Ornament -->
  <span v-else class="glyph-wrap glyph-lotus-bar" :style="{ width: `${size}px`, height: `${size}px` }" aria-hidden="true">
    <svg viewBox="0 0 40 34" fill="none">
      <defs>
        <linearGradient :id="`${uid}-lotus`" x1="20" y1="3" x2="20" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#fff8d4" />
          <stop offset="55%" stop-color="#efc054" />
          <stop offset="100%" stop-color="#9e6414" />
        </linearGradient>
      </defs>
      <path d="M20 28C10 28 4 24 2 18.5C8 18.5 14 21.5 20 28Z" :fill="`url(#${uid}-lotus)`" stroke="#7d4b0e" stroke-width="0.9" />
      <path d="M20 28C30 28 36 24 38 18.5C32 18.5 26 21.5 20 28Z" :fill="`url(#${uid}-lotus)`" stroke="#7d4b0e" stroke-width="0.9" />
      <path d="M20 27C13 24.5 8 18.5 7 11.5C13 13 17 18.5 20 27Z" :fill="`url(#${uid}-lotus)`" stroke="#7d4b0e" stroke-width="0.9" />
      <path d="M20 27C27 24.5 32 18.5 33 11.5C27 13 23 18.5 20 27Z" :fill="`url(#${uid}-lotus)`" stroke="#7d4b0e" stroke-width="0.9" />
      <path d="M20 3.5C24 11 24 19 20 27C16 19 16 11 20 3.5Z" :fill="`url(#${uid}-lotus)`" stroke="#7d4b0e" stroke-width="1" />
      <path d="M11 29.5H29" stroke="#ffe599" stroke-width="1.6" stroke-linecap="round" />
    </svg>
  </span>
</template>

<style scoped>
.glyph-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.glyph-wrap svg {
  width: 100%;
  height: 100%;
}
.glyph-duty {
  color: var(--sect-accent, #e7c06a);
}

.glyph-seal--vajra_round {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid rgba(224, 172, 68, 0.64);
  background: linear-gradient(180deg, rgba(44, 28, 10, 0.86), rgba(22, 14, 5, 0.92));
  box-shadow: inset 0 1px 0 rgba(255, 232, 168, 0.18);
  color: #ffe5a3;
  font-size: 11.5px;
  font-weight: 700;
  line-height: 1.2;
  flex-shrink: 0;
}

.glyph-seal--vermilion_round {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid rgba(212, 96, 78, 0.58);
  background: rgba(46, 18, 16, 0.78);
  color: #ffb6a8;
  font-size: 11.5px;
  font-weight: 700;
  line-height: 1.2;
  flex-shrink: 0;
}

.glyph-seal--taiji_round {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid rgba(182, 196, 212, 0.56);
  background: rgba(24, 32, 42, 0.74);
  color: #e6eff8;
  font-size: 11.5px;
  font-weight: 700;
  line-height: 1.2;
}

.glyph-seal--vermilion_square {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
</style>
