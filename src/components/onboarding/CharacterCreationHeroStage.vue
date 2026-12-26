<script setup lang="ts">
// Single centered Shan-Shui showcase plaque rendering the live Pham Nhan Auth Scene sprite (hero_mortal_auth).
// Zero text overlays and zero gender selector cards on the stage.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { HERO_MORTAL_AUTH_PACK_ID } from '@/game/ws3d/ws3dHeroSheetResolver'
import {
  mountCharacterPreviewStage,
  type CharacterPreviewStageHandle,
} from '@/game/ws3d/ws3dCharacterPreviewStage'
import { wuxiaRuntimeUrl } from '@/ui/wuxiaChrome'

const heroPreviewHost = ref<HTMLElement | null>(null)
let heroStage: CharacterPreviewStageHandle | null = null

const cloudUrl = wuxiaRuntimeUrl('cloud-ornament@2x')
const activeCardBg = '/assets/ui/creation-v4/art/bg_card_active_shan_shui.jpg'

onMounted(() => {
  if (heroPreviewHost.value) {
    heroStage = mountCharacterPreviewStage(heroPreviewHost.value, {
      packId: HERO_MORTAL_AUTH_PACK_ID,
      poseMode: 'selected',
      framing: 'full',
      clipName: 'idle',
      dirIdx: 0,
    })
  }
})

onBeforeUnmount(() => {
  heroStage?.dispose()
  heroStage = null
})
</script>

<template>
  <section class="hero-single-stage" data-testid="char-creation-preview">
    <svg class="hero-ambient-ring" viewBox="0 0 500 500" aria-hidden="true">
      <circle cx="250" cy="250" r="228" fill="none" stroke="#b3853b" stroke-width="4" stroke-dasharray="280 12 84 10 24 6 160 12" />
      <circle cx="250" cy="250" r="214" fill="none" stroke="#c79e54" stroke-width="1.5" stroke-dasharray="120 8 40 10" />
    </svg>
    <img class="hero-cloud-deco top-left" :src="cloudUrl" alt="" aria-hidden="true" />
    <img class="hero-cloud-deco bot-right" :src="cloudUrl" alt="" aria-hidden="true" />

    <div class="cards-track">
      <div class="hero-plaque-card is-active" data-testid="hero-mortal-showcase">
        <div class="plaque-shell">
          <div class="plaque-clip">
            <img class="plaque-bg" :src="activeCardBg" alt="" />
            <div class="hero-aura-glow" />
          </div>
          <svg class="plaque-svg-frame" viewBox="0 0 396 544" preserveAspectRatio="none" aria-hidden="true">
            <polygon
              points="10,10 386,10 386,534 10,534"
              fill="none"
              stroke="#c49337"
              stroke-width="2.8"
              stroke-linejoin="round"
            />
            <polygon
              points="19,19 377,19 377,525 19,525"
              fill="none"
              stroke="#f0cf80"
              stroke-width="1.2"
              stroke-linejoin="round"
              opacity="0.94"
            />
            <path
              d="M 19,44 L 19,19 L 44,19 M 352,19 L 377,19 L 377,44 M 19,500 L 19,525 L 44,525 M 352,525 L 377,525 L 377,500"
              fill="none"
              stroke="#c49337"
              stroke-width="2.6"
              stroke-linecap="square"
            />
          </svg>
        </div>
        <div ref="heroPreviewHost" class="hero-popout" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.hero-single-stage { position: absolute; left: 26px; top: 106px; width: 636px; height: 672px; z-index: 3; }
.hero-ambient-ring { position: absolute; left: 50%; top: 51%; transform: translate(-50%, -50%); width: 584px; height: 584px; opacity: 0.28; pointer-events: none; z-index: 1; }
.hero-cloud-deco { position: absolute; width: 170px; height: 82px; object-fit: contain; opacity: 0.44; pointer-events: none; z-index: 2; }
.hero-cloud-deco.top-left { left: 16px; top: 22px; }
.hero-cloud-deco.bot-right { right: 16px; bottom: 24px; }
.cards-track { position: absolute; left: 8px; right: 8px; top: 42px; bottom: 18px; display: flex; align-items: center; justify-content: center; }
.hero-plaque-card { position: relative; width: 396px; height: 544px; flex-shrink: 0; z-index: 8; }
.plaque-shell { position: absolute; inset: 0; pointer-events: none; filter: drop-shadow(0 18px 26px rgba(84, 54, 14, 0.3)) drop-shadow(0 0 16px rgba(235, 186, 82, 0.25)); }
.plaque-clip { position: absolute; inset: 10px; overflow: hidden; border-radius: 2px; }
.plaque-bg { width: 100%; height: 100%; object-fit: cover; display: block; }
.plaque-svg-frame { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 5; }
.hero-aura-glow { position: absolute; left: 50%; top: 52%; transform: translate(-50%, -50%); width: 290px; height: 360px; border-radius: 50%; background: radial-gradient(circle, rgba(255, 224, 146, 0.58) 0%, rgba(232, 178, 76, 0.16) 56%, transparent 74%); pointer-events: none; z-index: 2; }
.hero-popout { position: absolute; left: 50%; top: 52%; transform: translate(-50%, -50%); width: 288px; height: 288px; pointer-events: none; z-index: 7; image-rendering: pixelated; }
</style>
