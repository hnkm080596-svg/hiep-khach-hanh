<script setup lang="ts">
// Bottom-Right 1:1 tutienidle L-Shape Sliding Icon Dock with 5-state Hoang Kim Thuy Mac buttons.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStageDensity } from '@/composables/gameUiFrame'
import type { M2DrawerId } from '@/stores/worldHudStore'
import { wuxiaDockIconStateVars, wuxiaDockIconUrl } from '@/ui/wuxiaChrome'

export type ToolbarBadgeMap = Readonly<Partial<Record<M2DrawerId, number | boolean>>>

interface DockItem {
  readonly id: M2DrawerId
  readonly iconName: string
  readonly hotkey?: string
  readonly testId: string
  readonly locked?: boolean
}

const props = withDefaults(defineProps<{
  collapsed: boolean
  activeDrawer: M2DrawerId | null
  badges?: ToolbarBadgeMap
}>(), {
  badges: () => ({}),
})

const emit = defineEmits<{
  (e: 'toggleCollapse'): void
  (e: 'toggleDrawer', drawerId: M2DrawerId): void
}>()

const { t } = useI18n()
const stageDensity = useStageDensity()

const HORIZONTAL_ITEMS: readonly DockItem[] = [
  { id: 'progression', iconName: 'character', hotkey: 'C', testId: 'btn-drawer-progression' },
  { id: 'realm', iconName: 'realm', testId: 'btn-drawer-realm' },
  { id: 'body', iconName: 'body', hotkey: 'N', testId: 'btn-drawer-body' },
  { id: 'heart_methods', iconName: 'technique', hotkey: 'K', testId: 'btn-drawer-heart_methods' },
  { id: 'martial_arts', iconName: 'skill', testId: 'btn-drawer-martial_arts' },
  { id: 'equipment', iconName: 'inventory', hotkey: 'B', testId: 'btn-drawer-equipment' },
]

const VERTICAL_ITEMS: readonly DockItem[] = [
  { id: 'sect', iconName: 'sect', testId: 'btn-drawer-sect' },
  { id: 'dungeon_bestiary', iconName: 'dungeon', testId: 'btn-drawer-dungeon_bestiary' },
  { id: 'jianghu_chronicle', iconName: 'quest', hotkey: 'J', testId: 'btn-drawer-jianghu_chronicle' },
]

function isItemActive(item: DockItem): boolean {
  return props.activeDrawer === item.id
}

function itemStateName(item: DockItem): 'normal' | 'active' | 'locked' {
  if (item.locked) return 'locked'
  return isItemActive(item) ? 'active' : 'normal'
}

function badgeText(id: DockItem['id']): string | null {
  const raw = props.badges?.[id]
  if (raw === true) return '!'
  if (typeof raw === 'number' && raw > 0) return raw > 9 ? '9+' : String(raw)
  return null
}

const masterHasBadge = computed(() => {
  if (!props.collapsed) return false
  return [...HORIZONTAL_ITEMS, ...VERTICAL_ITEMS].some((item) => badgeText(item.id) !== null)
})

function handleItemClick(item: DockItem): void {
  if (item.locked) return
  emit('toggleDrawer', item.id)
}
</script>

<template>
  <aside
    class="wuxia-ldock-cluster"
    :class="{ 'is-collapsed': collapsed }"
    :data-stage-density="stageDensity"
    data-df-ui
    :data-dock-open="collapsed ? 'false' : 'true'"
    data-testid="hud-m2-toolbar"
  >
    <nav class="wuxia-ldock-lshape" :aria-hidden="collapsed ? 'true' : undefined">
      <!-- Vertical Arm extending upward along right edge -->
      <div class="wuxia-ldock-arm wuxia-ldock-arm--vertical" data-testid="home-dock-row-top">
        <button
          v-for="(item, idx) in VERTICAL_ITEMS"
          :key="item.id"
          type="button"
          class="wuxia-dock-btn wuxia-dock-btn--vertical"
          :class="{ 'is-active': isItemActive(item), 'is-locked': Boolean(item.locked) }"
          :style="{ '--dock-stagger': VERTICAL_ITEMS.length - 1 - idx, ...wuxiaDockIconStateVars(item.iconName) }"
          :disabled="Boolean(item.locked)"
          :data-dock-id="item.id"
          :data-testid="item.testId"
          :title="item.hotkey ? `[${item.hotkey}] ${t(`hud.dock.${item.id}`)}` : t(`hud.dock.${item.id}`)"
          @click="handleItemClick(item)"
        >
          <span class="wuxia-dock-btn__art" aria-hidden="true">
            <img class="wuxia-dock-btn__img" :src="wuxiaDockIconUrl(item.iconName, itemStateName(item))" alt="" />
            <span
              v-if="item.hotkey"
              class="wuxia-dock-btn__hotkey"
              :data-testid="`dock-hotkey-${item.id}`"
            >[{{ item.hotkey }}]</span>
            <span
              v-if="badgeText(item.id)"
              class="wuxia-dock-btn__badge"
              :data-testid="`badge-drawer-${item.id}`"
            >{{ badgeText(item.id) }}</span>
          </span>
          <span class="wuxia-dock-btn__label">{{ t(`hud.dock.${item.id}`) }}</span>
        </button>
      </div>

      <!-- Horizontal Arm extending left along bottom edge -->
      <div class="wuxia-ldock-arm wuxia-ldock-arm--horizontal" data-testid="home-dock-row-bottom">
        <button
          v-for="(item, idx) in HORIZONTAL_ITEMS"
          :key="item.id"
          type="button"
          class="wuxia-dock-btn wuxia-dock-btn--horizontal"
          :class="{ 'is-active': isItemActive(item), 'is-locked': Boolean(item.locked) }"
          :style="{ '--dock-stagger': HORIZONTAL_ITEMS.length - 1 - idx, ...wuxiaDockIconStateVars(item.iconName) }"
          :disabled="Boolean(item.locked)"
          :data-dock-id="item.id"
          :data-testid="item.testId"
          :title="item.hotkey ? `[${item.hotkey}] ${t(`hud.dock.${item.id}`)}` : t(`hud.dock.${item.id}`)"
          @click="handleItemClick(item)"
        >
          <span class="wuxia-dock-btn__art" aria-hidden="true">
            <img class="wuxia-dock-btn__img" :src="wuxiaDockIconUrl(item.iconName, itemStateName(item))" alt="" />
            <span
              v-if="item.hotkey"
              class="wuxia-dock-btn__hotkey"
              :data-testid="`dock-hotkey-${item.id}`"
            >[{{ item.hotkey }}]</span>
            <span
              v-if="badgeText(item.id)"
              class="wuxia-dock-btn__badge"
              :data-testid="`badge-drawer-${item.id}`"
            >{{ badgeText(item.id) }}</span>
          </span>
          <span class="wuxia-dock-btn__label">{{ t(`hud.dock.${item.id}`) }}</span>
        </button>
      </div>
    </nav>

    <!-- Golden Cloud Master Toggle ([Tab]) at Bottom-Right Vertex -->
    <button
      type="button"
      class="wuxia-dock-master"
      :class="{ 'is-open': !collapsed }"
      :style="wuxiaDockIconStateVars('compass')"
      data-testid="home-dock-master-toggle"
      :aria-label="t('hud.dock.masterToggleAria')"
      :aria-expanded="!collapsed ? 'true' : 'false'"
      :title="t('hud.dock.masterToggleAria')"
      @click.stop="emit('toggleCollapse')"
    >
      <span class="wuxia-dock-master__art" aria-hidden="true">
        <img class="wuxia-dock-master__img" :src="wuxiaDockIconUrl('compass', collapsed ? 'normal' : 'active')" alt="" />
        <span
          v-if="masterHasBadge"
          class="wuxia-dock-master__badge"
          data-testid="home-dock-master-badge"
          aria-hidden="true"
        />
      </span>
      <span class="wuxia-dock-master__label" data-testid="dock-master-label">{{ t('hud.dockMenuLabel') }}</span>
    </button>
  </aside>
</template>

<style scoped>
.wuxia-ldock-cluster {
  position: absolute;
  right: 14px;
  bottom: 12px;
  width: 82px;
  height: 76px;
  z-index: 26;
  pointer-events: none;
}

.wuxia-ldock-lshape {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 0;
  height: 0;
  pointer-events: none;
}

.wuxia-ldock-arm {
  position: absolute;
  display: flex;
  pointer-events: auto;
}

.wuxia-ldock-arm--horizontal {
  right: 92px;
  bottom: 0;
  flex-direction: row;
  align-items: flex-end;
  gap: 3px;
}

.wuxia-ldock-arm--vertical {
  right: 0;
  bottom: 84px;
  width: 68px;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}

.is-collapsed .wuxia-ldock-arm {
  pointer-events: none;
}

.wuxia-dock-btn {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  width: 60px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #f2e3c2;
  cursor: pointer;
  transform: translate3d(0, 0, 0) scale(1);
  opacity: 1;
  transition:
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1) calc(var(--dock-stagger, 0) * 18ms),
    opacity 180ms ease calc(var(--dock-stagger, 0) * 18ms);
}

.wuxia-dock-btn--horizontal {
  width: 59px;
}

.is-collapsed .wuxia-dock-btn--horizontal {
  transform: translate3d(42px, 0, 0) scale(0.75);
  opacity: 0;
  pointer-events: none;
}

.is-collapsed .wuxia-dock-btn--vertical {
  transform: translate3d(0, 42px, 0) scale(0.75);
  opacity: 0;
  pointer-events: none;
}

.wuxia-dock-btn__art {
  position: relative;
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  background-image: var(--dock-icon-normal);
  background-size: contain;
  background-position: center;
  background-repeat: no-repeat;
  transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1), filter 150ms ease;
}

.wuxia-dock-btn__img {
  width: 48px;
  height: 48px;
  object-fit: contain;
  opacity: 0;
  pointer-events: none;
}

.wuxia-dock-btn__label {
  display: block;
  width: 100%;
  text-align: center;
  font-family: var(--hk-font-display);
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1.15;
  color: #f0dec0;
  text-shadow:
    0 1px 2px rgba(0, 0, 0, 0.96),
    0 0 6px rgba(0, 0, 0, 0.88),
    0 0 10px rgba(12, 8, 4, 0.72);
  white-space: nowrap;
  overflow: visible;
  text-overflow: clip;
  pointer-events: none;
  transition: color 140ms ease, text-shadow 140ms ease;
}

.wuxia-dock-btn:not(:disabled):hover .wuxia-dock-btn__art {
  background-image: var(--dock-icon-hover);
  transform: translateY(-3px) scale(1.07);
}

.wuxia-dock-btn:not(:disabled):hover .wuxia-dock-btn__label {
  color: #fff5d6;
  text-shadow: 0 0 8px rgba(255, 214, 118, 0.65), 0 1px 2px rgba(0, 0, 0, 0.96);
}

.wuxia-dock-btn.is-active .wuxia-dock-btn__art {
  background-image: var(--dock-icon-active);
  transform: scale(1.06);
}

.wuxia-dock-btn.is-active .wuxia-dock-btn__label {
  color: #ffe28a;
  text-shadow: 0 0 8px rgba(130, 240, 195, 0.65), 0 0 12px rgba(255, 210, 96, 0.55), 0 1px 2px #000;
}

.wuxia-dock-btn:not(:disabled):active .wuxia-dock-btn__art {
  background-image: var(--dock-icon-pressed);
  transform: translateY(1px) scale(0.95);
}

.wuxia-dock-btn.is-locked,
.wuxia-dock-btn:disabled {
  cursor: default;
}

.wuxia-dock-btn.is-locked .wuxia-dock-btn__art,
.wuxia-dock-btn:disabled .wuxia-dock-btn__art {
  background-image: var(--dock-icon-locked);
}

.wuxia-dock-btn.is-locked .wuxia-dock-btn__label,
.wuxia-dock-btn:disabled .wuxia-dock-btn__label {
  color: #968b78;
  opacity: 0.76;
}

.wuxia-dock-master {
  position: absolute;
  right: 0;
  bottom: 2px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  width: 82px;
  height: 76px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  pointer-events: auto;
}

.wuxia-dock-master__art {
  position: relative;
  width: 60px;
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
  background-image: var(--dock-icon-normal);
  background-size: contain;
  background-position: center;
  background-repeat: no-repeat;
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), filter 160ms ease;
}

.wuxia-dock-master__img {
  width: 56px;
  height: 56px;
  object-fit: contain;
  opacity: 0;
  pointer-events: none;
}

.wuxia-dock-master__label {
  display: block;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(14, 17, 15, 0.84);
  border: 1px solid rgba(196, 156, 78, 0.5);
  color: #f4dfb4;
  font-family: var(--hk-font-display);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  text-shadow: 0 1px 2px #000;
  pointer-events: none;
}

.wuxia-dock-master.is-open .wuxia-dock-master__art {
  background-image: var(--dock-icon-active);
  transform: scale(1.06);
}

.wuxia-dock-master:hover .wuxia-dock-master__art {
  background-image: var(--dock-icon-hover);
  transform: translateY(-2px) scale(1.08);
}

.wuxia-dock-master:active .wuxia-dock-master__art {
  background-image: var(--dock-icon-pressed);
  transform: translateY(1px) scale(0.95);
}

.wuxia-dock-btn__hotkey {
  position: absolute;
  left: 0;
  bottom: 0;
  padding: 0 3px;
  border-radius: 4px;
  background: rgba(12, 15, 13, 0.86);
  border: 1px solid rgba(210, 168, 86, 0.56);
  color: #f4dfb4;
  font-family: var(--hk-font-ui);
  font-size: 8.5px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0.02em;
  pointer-events: none;
}

.wuxia-dock-btn__badge,
.wuxia-dock-master__badge {
  position: absolute;
  top: 2px;
  right: 2px;
  min-width: 14px;
  height: 14px;
  padding: 0 3px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: radial-gradient(circle at 35% 35%, #ff8a65, #d32f2f 70%);
  border: 1.5px solid #fbe4a4;
  box-shadow: 0 0 6px rgba(244, 67, 54, 0.85);
  color: #fff6e0;
  font-size: 9px;
  font-weight: 800;
  pointer-events: none;
}

.wuxia-dock-master__badge {
  top: 4px;
  right: 4px;
  min-width: 11px;
  width: 11px;
  height: 11px;
  padding: 0;
}

@media (prefers-reduced-motion: reduce) {
  .wuxia-dock-btn,
  .wuxia-dock-btn__art,
  .wuxia-dock-master__art {
    transition: none;
  }
}

.wuxia-ldock-cluster[data-stage-density='compact'] { width: 78px; }
.wuxia-ldock-cluster[data-stage-density='compact'] .wuxia-dock-master { width: 78px; }
.wuxia-ldock-cluster[data-stage-density='compact'] .wuxia-ldock-arm--vertical { bottom: 70px; width: 62px; gap: 2px; }
.wuxia-ldock-cluster[data-stage-density='compact'] .wuxia-ldock-arm--horizontal { right: 88px; gap: 3px; }
.wuxia-ldock-cluster[data-stage-density='compact'] .wuxia-dock-btn { width: 60px; }
.wuxia-ldock-cluster[data-stage-density='compact'] .wuxia-dock-btn--horizontal { width: 58px; }
.wuxia-ldock-cluster[data-stage-density='compact'] .wuxia-dock-btn__art,
.wuxia-ldock-cluster[data-stage-density='compact'] .wuxia-dock-btn__img { width: 48px; height: 48px; }
.wuxia-ldock-cluster[data-stage-density='compact'] .wuxia-dock-btn__label { font-size: 10px; }

.wuxia-ldock-cluster[data-stage-density='tight'] { right: 10px; bottom: 10px; width: 70px; height: 60px; }
.wuxia-ldock-cluster[data-stage-density='tight'] .wuxia-dock-master { width: 70px; height: 60px; }
.wuxia-ldock-cluster[data-stage-density='tight'] .wuxia-dock-master__art { width: 52px; height: 52px; }
.wuxia-ldock-cluster[data-stage-density='tight'] .wuxia-dock-master__img { width: 48px; height: 48px; }
.wuxia-ldock-cluster[data-stage-density='tight'] .wuxia-dock-master__label { font-size: 9px; padding: 1px 4px; }
.wuxia-ldock-cluster[data-stage-density='tight'] .wuxia-ldock-arm--vertical { bottom: 62px; width: 56px; gap: 1px; }
.wuxia-ldock-cluster[data-stage-density='tight'] .wuxia-ldock-arm--horizontal { right: 78px; gap: 2px; }
.wuxia-ldock-cluster[data-stage-density='tight'] .wuxia-dock-btn { width: 56px; }
.wuxia-ldock-cluster[data-stage-density='tight'] .wuxia-dock-btn--horizontal { width: 54px; }
.wuxia-ldock-cluster[data-stage-density='tight'] .wuxia-dock-btn__art,
.wuxia-ldock-cluster[data-stage-density='tight'] .wuxia-dock-btn__img { width: 42px; height: 42px; }
.wuxia-ldock-cluster[data-stage-density='tight'] .wuxia-dock-btn__label { font-size: 9.5px; }
</style>
