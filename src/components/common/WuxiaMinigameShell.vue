<script setup lang="ts">
// Canonical 960x620 design-space Wuxia minigame & station shell (Owner 19).
// Unifies all 10 stage minigames + IslandStationModal onto two authentic art themes:
// - "paper": Nha Nhac Tuyen Giay (parchment, double gold border, cinnabar seal)
// - "obsidian": Huyen Kim Bi Thach (InkNineSlice dark lacquer stele, bronze corners, jade accents)
// Eliminates vw/vh distortion inside SceneDesignCanvas and locks 3 bands for zero layout shift.
import { computed } from 'vue'
import type { WuxiaTooltipPayload } from '@/composables/useTooltip'
import { wuxiaSourceUrl } from '@/ui/wuxiaChrome'
import InkNineSlice from './InkNineSlice.vue'
import WuxiaHelpButton from './WuxiaHelpButton.vue'

const props = withDefaults(
  defineProps<{
    variant?: 'paper' | 'obsidian'
    backdropMode?: 'seamless' | 'standalone'
    layout?: 'full' | 'split'
    cutoutStage?: boolean
    zIndex?: number
    badge?: string
    title?: string
    subtitle?: string
    titleId?: string
    testId?: string
    panelTestId?: string
    ariaLabel?: string
    ariaLabelledby?: string
    helpTooltip?: WuxiaTooltipPayload | null
    helpTestId?: string
  }>(),
  {
    variant: 'paper',
    backdropMode: 'seamless',
    layout: 'full',
    cutoutStage: false,
    zIndex: 46,
    badge: undefined,
    title: undefined,
    subtitle: undefined,
    titleId: undefined,
    testId: undefined,
    panelTestId: undefined,
    ariaLabel: undefined,
    ariaLabelledby: undefined,
    helpTooltip: null,
    helpTestId: undefined,
  },
)

const emit = defineEmits<{ (e: 'backdropClick'): void }>()

const paperBackdrop = wuxiaSourceUrl('shared-paper-page-v1')
const shellStyle = computed(() =>
  props.variant === 'paper' && !props.cutoutStage
    ? { backgroundImage: `url('${paperBackdrop}')` }
    : undefined,
)
const cutoutBandStyle = computed(() =>
  props.cutoutStage && props.variant === 'paper'
    ? { backgroundImage: `url('${paperBackdrop}')` }
    : undefined,
)
</script>

<template>
  <div
    class="wx-mg-backdrop"
    :class="[`wx-mg-backdrop--${backdropMode}`, { 'is-cutout': cutoutStage }]"
    :style="{ zIndex }"
    role="dialog"
    aria-modal="true"
    :aria-label="ariaLabel"
    :aria-labelledby="ariaLabelledby ?? (!ariaLabel ? titleId : undefined)"
    :data-testid="testId"
    @click.self="emit('backdropClick')"
  >
    <section
      class="wx-mg-shell"
      :class="[`wx-mg-shell--${variant}`, { 'is-cutout': cutoutStage }]"
      :style="shellStyle"
      :data-testid="panelTestId"
    >
      <template v-if="variant === 'obsidian'">
        <InkNineSlice v-if="!cutoutStage" chrome-id="surface-m-panel" layer="surface" />
        <InkNineSlice chrome-id="frame-m-modal" layer="frame" :thickness="18" />
        <span class="wx-mg-obsidian-inner" aria-hidden="true" />
      </template>
      <svg v-for="pos in ['tl', 'tr', 'bl', 'br']" :key="pos" class="wx-mg-corner" :class="`is-${pos}`" viewBox="0 0 28 28" aria-hidden="true">
        <path d="M2 26V6a4 4 0 0 1 4-4h20M7 14V7h7" fill="none" stroke="currentColor" stroke-width="1.6" />
      </svg>

      <header class="wx-mg-head" :style="cutoutBandStyle">
        <div class="wx-mg-head-main">
          <slot name="header">
            <div class="wx-mg-heading">
              <span v-if="badge" class="wx-mg-badge">{{ badge }}</span>
              <h3 v-if="title" :id="titleId" class="wx-mg-title">{{ title }}</h3>
              <span v-if="subtitle" class="wx-mg-subtitle">{{ subtitle }}</span>
            </div>
          </slot>
        </div>
        <div v-if="$slots.actions || helpTooltip" class="wx-mg-head-actions">
          <WuxiaHelpButton
            v-if="helpTooltip"
            :tooltip="helpTooltip"
            :variant="variant === 'paper' ? 'paper' : 'dark'"
            :test-id="helpTestId"
          />
          <slot name="actions" />
        </div>
      </header>

      <div class="wx-mg-stage" :class="{ 'wx-mg-stage--split': layout === 'split' && Boolean($slots.sidebar) }">
        <div class="wx-mg-stage-primary">
          <slot />
        </div>
        <aside v-if="layout === 'split' && $slots.sidebar" class="wx-mg-stage-sidebar" :style="cutoutBandStyle">
          <slot name="sidebar" />
        </aside>
        <slot name="overlay" />
      </div>

      <footer v-if="$slots.footer" class="wx-mg-foot" :style="cutoutBandStyle">
        <slot name="footer" />
      </footer>
    </section>
  </div>
</template>

<style scoped>
.wx-mg-backdrop {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  visibility: visible;
  pointer-events: auto;
}
.wx-mg-backdrop--seamless {
  background: rgba(8, 10, 9, 0.12);
}
.wx-mg-backdrop--standalone {
  background: radial-gradient(ellipse at 50% 46%, rgba(16, 20, 19, 0.64) 0%, rgba(7, 9, 10, 0.86) 100%);
}
.wx-mg-shell {
  position: relative;
  isolation: isolate;
  width: min(960px, calc(100% - 20px));
  height: min(620px, calc(100% - 20px));
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-family: var(--hk-font-ui);
}
.wx-mg-shell--paper {
  border: 3px double #b28a43;
  border-radius: 4px;
  background-color: #f2e4c8;
  background-position: center;
  background-size: cover;
  background-repeat: no-repeat;
  color: #302519;
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.56), inset 0 0 0 1px rgba(255, 248, 232, 0.55);
}
.wx-mg-shell--obsidian {
  border: 1.5px solid #cf9e42;
  border-radius: 5px;
  background:
    radial-gradient(ellipse 68% 36% at 50% 0%, rgba(164, 118, 42, 0.18) 0%, rgba(14, 17, 20, 0) 72%),
    linear-gradient(180deg, #12171b 0%, #090c0f 100%);
  color: #f4e6c4;
  box-shadow: inset 0 0 32px rgba(0, 0, 0, 0.72), 0 24px 60px rgba(0, 0, 0, 0.76);
}
.wx-mg-obsidian-inner {
  position: absolute;
  inset: 4px;
  border: 1px solid rgba(215, 158, 52, 0.38);
  border-radius: 3px;
  pointer-events: none;
  z-index: 1;
}
.wx-mg-corner {
  position: absolute;
  width: 24px;
  height: 24px;
  pointer-events: none;
  z-index: 2;
}
.wx-mg-shell--paper .wx-mg-corner { color: rgba(152, 108, 42, 0.72); }
.wx-mg-shell--obsidian .wx-mg-corner { color: #e4b65a; }
.wx-mg-corner.is-tl { top: 4px; left: 4px; }
.wx-mg-corner.is-tr { top: 4px; right: 4px; transform: scaleX(-1); }
.wx-mg-corner.is-bl { bottom: 4px; left: 4px; transform: scaleY(-1); }
.wx-mg-corner.is-br { bottom: 4px; right: 4px; transform: scale(-1, -1); }

.wx-mg-head {
  position: relative;
  z-index: 3;
  height: 54px;
  min-height: 54px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 18px;
}
.wx-mg-shell--paper .wx-mg-head {
  border-bottom: 1px solid rgba(178, 138, 67, 0.62);
  background: linear-gradient(180deg, rgba(255, 250, 236, 0.38), rgba(235, 218, 186, 0.16));
}
.wx-mg-shell--obsidian .wx-mg-head {
  border-bottom: 1px solid rgba(215, 158, 52, 0.36);
  background: linear-gradient(180deg, rgba(32, 28, 20, 0.48), rgba(14, 18, 22, 0.12));
}
.wx-mg-head-main { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; }
.wx-mg-heading { display: flex; align-items: center; gap: 10px; min-width: 0; flex-wrap: nowrap; }
.wx-mg-badge {
  flex-shrink: 0;
  padding: 2px 9px;
  border-radius: 3px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.wx-mg-shell--paper .wx-mg-badge {
  border: 1px solid rgba(154, 48, 36, 0.55);
  background: linear-gradient(180deg, #a63429, #82231a);
  color: #fdf3df;
}
.wx-mg-shell--obsidian .wx-mg-badge {
  border: 1px solid rgba(126, 227, 184, 0.46);
  background: rgba(24, 62, 50, 0.62);
  color: #a8f4d4;
}
.wx-mg-title {
  margin: 0;
  font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', var(--hk-font-display));
  font-weight: 400;
  font-size: 28px;
  line-height: 1.1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wx-mg-shell--paper .wx-mg-title { color: #2f2214; }
.wx-mg-shell--obsidian .wx-mg-title { color: #f6df9e; }
.wx-mg-subtitle {
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wx-mg-shell--paper .wx-mg-subtitle { color: #6b5330; }
.wx-mg-shell--obsidian .wx-mg-subtitle { color: #b9ab8d; }
.wx-mg-head-actions { flex-shrink: 0; display: inline-flex; align-items: center; gap: 8px; }

.wx-mg-stage {
  position: relative;
  z-index: 3;
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 10px 16px;
  overflow: hidden;
}
.wx-mg-stage--split {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 272px;
  gap: 14px;
}
.wx-mg-stage-primary {
  position: relative;
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.wx-mg-stage-sidebar {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
}
.wx-mg-foot {
  position: relative;
  z-index: 3;
  height: 54px;
  min-height: 54px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 18px;
}
.wx-mg-shell--paper .wx-mg-foot {
  border-top: 1px solid rgba(178, 138, 67, 0.48);
  background: rgba(235, 220, 189, 0.42);
}
.wx-mg-shell--obsidian .wx-mg-foot {
  border-top: 1px solid rgba(215, 158, 52, 0.3);
  background: rgba(10, 14, 17, 0.56);
}
.wx-mg-backdrop.is-cutout { background: transparent; }
.wx-mg-shell.is-cutout {
  background: transparent;
  box-shadow: 0 0 0 2400px rgba(7, 9, 10, 0.72), 0 24px 60px rgba(0, 0, 0, 0.78);
}
.wx-mg-shell--paper.is-cutout .wx-mg-head,
.wx-mg-shell--paper.is-cutout .wx-mg-foot {
  background-color: #efe1c2;
  background-size: cover;
  background-position: center;
}
.wx-mg-shell--paper.is-cutout .wx-mg-stage-primary {
  background: transparent;
  border: 2px solid rgba(178, 138, 67, 0.78);
  border-radius: 5px;
  box-shadow: 0 0 0 28px #ebd9b4, inset 0 0 18px rgba(0, 0, 0, 0.36);
}
.wx-mg-shell--paper.is-cutout .wx-mg-stage-sidebar {
  position: relative;
  z-index: 2;
  padding: 6px 8px;
  border-radius: 5px;
  border: 1px solid rgba(178, 138, 67, 0.45);
  background-color: #f1e3c5;
  background-size: cover;
  background-position: center;
}
.wx-mg-shell--obsidian.is-cutout .wx-mg-head,
.wx-mg-shell--obsidian.is-cutout .wx-mg-foot {
  background: #101519;
}
.wx-mg-shell--obsidian.is-cutout .wx-mg-stage-primary {
  background: transparent;
  border: 1.5px solid rgba(215, 158, 52, 0.58);
  border-radius: 5px;
  box-shadow: 0 0 0 28px #0f1418, inset 0 0 22px rgba(0, 0, 0, 0.58);
}
.wx-mg-shell--obsidian.is-cutout .wx-mg-stage-sidebar {
  position: relative;
  z-index: 2;
  padding: 6px 8px;
  border-radius: 5px;
  border: 1px solid rgba(215, 158, 52, 0.32);
  background: #11171c;
}
</style>
