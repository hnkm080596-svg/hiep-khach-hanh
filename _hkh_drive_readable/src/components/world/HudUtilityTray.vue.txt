<script setup lang="ts">
// Bottom-Center left wing: 3 symmetrical carved Huyen Kim circular utility sockets ([Z] socket 0, [G] socket 1, [H] socket 2).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStageDensity } from '@/composables/gameUiFrame'
import { HUD_V3_MANIFEST, wuxiaHudV3Url } from '@/ui/wuxiaChrome'

withDefaults(
  defineProps<{
    isResting: boolean
    isCultivatingChuThien?: boolean
    autoCombatEnabled: boolean
    mountTier?: number
    mountRideEnabled?: boolean
  }>(),
  {
    isCultivatingChuThien: false,
    mountTier: 0,
    mountRideEnabled: true,
  },
)

const emit = defineEmits<{
  (e: 'toggleRest'): void
  (e: 'toggleAutoCombat'): void
  (e: 'toggleMount'): void
}>()

const { t, te } = useI18n()
const stageDensity = useStageDensity()

const trayBgUrl = wuxiaHudV3Url('dock-left-tray')
const mountTitle = computed(() => (te('hud.mountToggle') ? t('hud.mountToggle') : '[H]'))
const chuThienTitle = computed(() =>
  te('hud.chuThienToggleBtn') ? t('hud.chuThienToggleBtn') : t('homestead.chuThienTitle'),
)

const sockets = HUD_V3_MANIFEST.dock.leftTray.sockets
function socketStyle(idx: number): Record<string, string> {
  const s = sockets[idx]!
  return {
    left: `${s.cxPct}%`,
    top: `${s.cyPct}%`,
    width: `${s.diamWidthPct}%`,
    height: `${s.diamHeightPct}%`,
  }
}

const TRAY_ITEMS = [
  {
    id: 'rest',
    socketIdx: 0,
    testId: 'btn-toggle-rest',
    icon: wuxiaHudV3Url('util-rest-z'),
    caption: '[Z]',
  },
  {
    id: 'auto',
    socketIdx: 1,
    testId: 'btn-toggle-auto',
    icon: wuxiaHudV3Url('util-auto-g'),
    caption: '[G]',
  },
] as const
</script>

<template>
  <div class="hud-utility-tray" :data-stage-density="stageDensity" data-testid="hud-utility-tray">
    <img class="tray-art" :src="trayBgUrl" alt="" aria-hidden="true" />

    <button
      v-for="item in TRAY_ITEMS"
      :key="item.id"
      type="button"
      class="tray-medallion-btn"
      :class="{
        'is-active': item.id === 'rest' && isResting && !isCultivatingChuThien,
        'is-active-gold': (item.id === 'rest' && isResting && isCultivatingChuThien) || (item.id === 'auto' && autoCombatEnabled),
      }"
      :style="socketStyle(item.socketIdx)"
      :data-testid="item.testId"
      :title="item.id === 'rest' ? `${t('hud.restToggle')} / ${chuThienTitle}` : `[G] ${t('hud.autoCombat')}`"
      :aria-label="item.id === 'rest' ? t('hud.restToggle') : t('hud.autoCombat')"
      :aria-pressed="item.id === 'auto' ? autoCombatEnabled : isResting"
      @click="item.id === 'rest' ? emit('toggleRest') : emit('toggleAutoCombat')"
    >
      <img class="tray-medallion-img" :src="item.icon" alt="" />
      <span class="sr-only">{{ item.caption }}</span>
    </button>

    <button
      v-if="mountTier >= 1"
      type="button"
      class="tray-medallion-btn"
      :class="{ 'is-active-gold': mountRideEnabled }"
      :style="socketStyle(2)"
      data-testid="btn-toggle-mount"
      :title="mountTitle"
      :aria-label="mountTitle"
      :aria-pressed="mountRideEnabled"
      @click="emit('toggleMount')"
    >
      <img class="tray-medallion-img" :src="wuxiaHudV3Url('util-mount-h')" alt="" />
      <span class="sr-only">[H]</span>
    </button>

    <span
      v-else
      class="tray-medallion-btn is-unowned"
      :style="socketStyle(2)"
      :title="mountTitle"
      aria-hidden="true"
    >
      <img class="tray-medallion-img" :src="wuxiaHudV3Url('util-mount-h')" alt="" />
    </span>

    <span
      v-for="item in TRAY_ITEMS"
      :key="`cap-${item.id}`"
      class="tray-key-caption"
      :style="{ left: `${sockets[item.socketIdx]!.cxPct}%` }"
      aria-hidden="true"
    >
      {{ item.caption }}
    </span>
    <span
      class="tray-key-caption"
      :class="{ 'is-dim': mountTier < 1 }"
      :style="{ left: `${sockets[2]!.cxPct}%` }"
      aria-hidden="true"
    >
      [H]
    </span>
  </div>
</template>

<style scoped>
.hud-utility-tray {
  --tray-h: 54px;
  position: relative;
  height: var(--tray-h);
  aspect-ratio: 872 / 216;
  flex-shrink: 0;
  pointer-events: auto;
}

.hud-utility-tray[data-stage-density='compact'] {
  --tray-h: 48px;
}

.hud-utility-tray[data-stage-density='tight'] {
  --tray-h: 43px;
}

.tray-art {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
  pointer-events: none;
}

.tray-medallion-btn {
  position: absolute;
  transform: translate(-50%, -50%);
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.14s ease, filter 0.14s ease, opacity 0.14s ease;
}

.tray-medallion-btn:not(.is-unowned):hover {
  transform: translate(-50%, calc(-50% - 1px));
  filter: brightness(1.16);
}

.tray-medallion-btn.is-active {
  box-shadow: 0 0 8px rgba(102, 200, 158, 0.85);
  filter: brightness(1.12);
}

.tray-medallion-btn.is-active-gold {
  box-shadow: 0 0 9px rgba(244, 217, 139, 0.9);
  filter: brightness(1.15);
}

.tray-medallion-btn.is-unowned {
  cursor: default;
  opacity: 0.28;
  filter: grayscale(0.8);
  pointer-events: none;
}

.tray-medallion-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.tray-key-caption {
  position: absolute;
  top: calc(100% + 2px);
  transform: translateX(-50%);
  font-family: var(--hk-font-display);
  font-size: 9px;
  font-weight: 700;
  line-height: 1;
  color: #dfd2b0;
  text-shadow: 0 1px 2px #000, 0 0 4px rgba(0, 0, 0, 0.95);
  white-space: nowrap;
  pointer-events: none;
}

.tray-key-caption.is-dim {
  opacity: 0.4;
}

.hud-utility-tray[data-stage-density='tight'] .tray-key-caption {
  font-size: 8px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}
</style>
