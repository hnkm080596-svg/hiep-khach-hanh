// Canonical registry mapping every M2 world drawer ID to its Module Owner, i18n title, icon, and lazy component (Owner 19).
import { defineAsyncComponent, type Component } from 'vue'
import type { M2DrawerId } from '@/stores/worldHudStore'
import { wuxiaControlSvgUrl, wuxiaControlUrl, wuxiaSourceUrl, wuxiaWorldMapUrl } from '@/ui/wuxiaChrome'

function lazyDrawer(loader: () => Promise<Component>): Component {
  return defineAsyncComponent({ loader, suspensible: false })
}

export interface WorldDrawerRegistryEntry {
  readonly id: M2DrawerId
  readonly ownerId: string
  readonly titleKey: string
  readonly iconName: string
  readonly component: Component
}

const REGISTRY: Record<M2DrawerId, WorldDrawerRegistryEntry> = {
  heart_methods: {
    id: 'heart_methods',
    ownerId: 'owner_02',
    titleKey: 'hud.m2.heartMethods',
    iconName: 'technique',
    component: lazyDrawer(() => import('@/components/progression/HeartMethodPanel.vue')),
  },
  progression: {
    id: 'progression',
    ownerId: 'owner_03',
    titleKey: 'hud.m2.character',
    iconName: 'character',
    component: lazyDrawer(
      () => import('@/components/progression/CharacterProgressionPanel.vue'),
    ),
  },
  realm: {
    id: 'realm',
    ownerId: 'owner_03',
    titleKey: 'hud.m2.realm',
    iconName: 'realm',
    component: lazyDrawer(
      () => import('@/components/progression/RealmBreakthroughPanel.vue'),
    ),
  },
  body: {
    id: 'body',
    ownerId: 'owner_03',
    titleKey: 'hud.m2.body',
    iconName: 'body',
    component: lazyDrawer(
      () => import('@/components/progression/BodyMeridiansPanel.vue'),
    ),
  },
  martial_arts: {
    id: 'martial_arts',
    ownerId: 'owner_02',
    titleKey: 'hud.m2.martialArts',
    iconName: 'skill',
    component: lazyDrawer(
      () => import('@/components/progression/MartialArtsSkillPanel.vue'),
    ),
  },
  equipment: {
    id: 'equipment',
    ownerId: 'owner_10',
    titleKey: 'hud.m2.equipment',
    iconName: 'equipment',
    component: lazyDrawer(() => import('@/components/equipment/EquipmentPanel.vue')),
  },
  cong_tuong_forge: {
    id: 'cong_tuong_forge',
    ownerId: 'owner_10',
    titleKey: 'hud.m2.congTuongForge',
    iconName: 'production',
    component: lazyDrawer(
      () => import('@/components/equipment/CongTuongForgePanel.vue'),
    ),
  },
  jianghu_chronicle: {
    id: 'jianghu_chronicle',
    ownerId: 'owner_14',
    titleKey: 'hud.m2.jianghuChronicle',
    iconName: 'quest',
    component: lazyDrawer(
      () => import('@/components/jianghu/JiangHuChroniclePanel.vue'),
    ),
  },
  dungeon_bestiary: {
    id: 'dungeon_bestiary',
    ownerId: 'owner_15',
    titleKey: 'hud.m2.dungeonBestiary',
    iconName: 'exploration',
    component: lazyDrawer(
      () => import('@/components/dungeon/DungeonBestiaryPanel.vue'),
    ),
  },
  merchant: {
    id: 'merchant',
    ownerId: 'owner_10',
    titleKey: 'hud.m2.merchant',
    iconName: 'vendor',
    component: lazyDrawer(() => import('./CommerceHallPanel.vue')),
  },
  sect: {
    id: 'sect',
    ownerId: 'owner_05',
    titleKey: 'hud.m2.sect',
    iconName: 'sect',
    component: lazyDrawer(() => import('@/components/sect/SectPanel.vue')),
  },
}

export function resolveWorldDrawerEntry(drawerId: M2DrawerId): WorldDrawerRegistryEntry {
  return REGISTRY[drawerId]
}

let primaryDrawersPrefetched = false

function preloadImageUrl(url: string): void {
  if (typeof Image === 'undefined') return
  const img = new Image()
  img.decoding = 'async'
  img.src = url
}

function scheduleIdleTask(cb: () => void, timeoutMs: number, fallbackDelayMs: number): void {
  const win = window as Window & { requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number }
  if (typeof win.requestIdleCallback === 'function') win.requestIdleCallback(cb, { timeout: timeoutMs })
  else window.setTimeout(cb, fallbackDelayMs)
}

/** Warm drawer chunks and shared parchment/chrome textures across staggered idle windows so tab opens stay snappy. */
export function prefetchPrimaryWorldDrawers(): void {
  if (primaryDrawersPrefetched || typeof window === 'undefined') return
  primaryDrawersPrefetched = true
  const slices: ReadonlyArray<() => void> = [
    () => { void import('./WorldM2DrawerHost.vue'); void import('./WorldM3Overlays.vue') },
    () => { void import('./RelayTravelModal.vue'); void import('@/components/progression/CharacterProgressionPanel.vue') },
    () => { void import('@/components/progression/HeartMethodPanel.vue'); void import('@/components/progression/MartialArtsSkillPanel.vue') },
    () => { void import('@/components/equipment/EquipmentPanel.vue'); void import('@/components/dungeon/DungeonBestiaryPanel.vue') },
    () => { void import('@/components/progression/RealmBreakthroughPanel.vue'); void import('@/components/progression/BodyMeridiansPanel.vue') },
    () => { void import('@/components/jianghu/JiangHuChroniclePanel.vue'); void import('@/components/sect/SectPanel.vue') },
    () => { void import('@/components/equipment/CongTuongForgePanel.vue'); void import('./CommerceHallPanel.vue') },
    () => { preloadImageUrl(wuxiaSourceUrl('shared-paper-page-v1')); preloadImageUrl(wuxiaControlUrl('navigation-backing-dark-v2')) },
    () => { preloadImageUrl(wuxiaControlSvgUrl('btn9-primary')); preloadImageUrl(wuxiaControlSvgUrl('btn9-secondary')) },
    () => { preloadImageUrl(wuxiaWorldMapUrl()) },
  ]
  const runSlice = (idx: number): void => {
    slices[idx]?.()
    if (idx + 1 < slices.length) {
      window.setTimeout(() => scheduleIdleTask(() => runSlice(idx + 1), 2500, 400), 900)
    }
  }
  window.setTimeout(() => scheduleIdleTask(() => runSlice(0), 2500, 400), 4000)
}
