<script setup lang="ts">
// Routes subtle once-per-spawn cryptic Ky Ngo & M5 rumors into Nhat Ky Giang Ho with zero visible DOM.
import { computed, watch } from 'vue'
import { getActivePinia } from 'pinia'
import { useI18n } from 'vue-i18n'
import type { KyNgoActiveSpawn } from '@/core/ky-ngo/KyNgoContracts'
import type { M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import { useWorldHudStore } from '@/stores/worldHudStore'
import { formatCrypticKyNgoRumor } from './kyNgoRumorCatalog'

interface HudRumorDedupeStore {
  readonly hasLoggedKyNgoSpawn?: (spawnId: string) => boolean
  readonly markKyNgoSpawnLogged?: (spawnId: string) => void
  readonly hasLoggedM5Rumor?: (key: string) => boolean
  readonly markM5RumorLogged?: (key: string) => void
}

const standaloneLoggedSpawns = new Set<string>()
const standaloneLoggedM5 = new Set<string>()
const piniaLoggedSpawns = new WeakMap<object, Set<string>>()
const piniaLoggedM5 = new WeakMap<object, Set<string>>()

function getScopedSet(map: WeakMap<object, Set<string>>, standalone: Set<string>): Set<string> {
  const pinia = getActivePinia()
  if (!pinia) return standalone
  let set = map.get(pinia)
  if (!set) {
    set = new Set<string>()
    map.set(pinia, set)
  }
  return set
}

const props = defineProps<{
  readonly activeSpawn?: KyNgoActiveSpawn | null
  readonly dismissedSpawnId?: string | null
  readonly currentZoneId?: string
  readonly m5Snapshot?: M5UiSnapshot | null
}>()

const { t, te } = useI18n()
const hudStore = getActivePinia() ? useWorldHudStore() : null
const dedupeStore = hudStore as (typeof hudStore & HudRumorDedupeStore) | null

function tr(key: string, fallback: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : fallback
}

function hasLoggedSpawn(spawnId: string): boolean {
  if (typeof dedupeStore?.hasLoggedKyNgoSpawn === 'function') {
    return dedupeStore.hasLoggedKyNgoSpawn(spawnId)
  }
  return getScopedSet(piniaLoggedSpawns, standaloneLoggedSpawns).has(spawnId)
}

function markSpawnLogged(spawnId: string): void {
  if (typeof dedupeStore?.markKyNgoSpawnLogged === 'function') {
    dedupeStore.markKyNgoSpawnLogged(spawnId)
    return
  }
  getScopedSet(piniaLoggedSpawns, standaloneLoggedSpawns).add(spawnId)
}

function hasLoggedRumor(key: string): boolean {
  if (typeof dedupeStore?.hasLoggedM5Rumor === 'function') {
    return dedupeStore.hasLoggedM5Rumor(key)
  }
  return getScopedSet(piniaLoggedM5, standaloneLoggedM5).has(key)
}

function markRumorLogged(key: string): void {
  if (typeof dedupeStore?.markM5RumorLogged === 'function') {
    dedupeStore.markM5RumorLogged(key)
    return
  }
  getScopedSet(piniaLoggedM5, standaloneLoggedM5).add(key)
}

const resolvedActiveSpawn = computed(() =>
  props.activeSpawn !== undefined ? props.activeSpawn : (hudStore?.kyNgoActiveSpawn ?? null),
)
const resolvedM5Snapshot = computed(() =>
  props.m5Snapshot !== undefined ? props.m5Snapshot : (hudStore?.m5Snapshot ?? null),
)
const resolvedZoneId = computed(() => props.currentZoneId ?? hudStore?.currentZoneId ?? '')

function pushCrypticSystemRumor(
  badgeKey: string,
  badgeFallback: string,
  id: string,
  zoneId: string,
): void {
  if (!getActivePinia()) return
  const badge = tr(badgeKey, badgeFallback)
  const rumor = formatCrypticKyNgoRumor({
    id,
    zoneId,
    translate: (k, p) => tr(k, k, p),
    hasKey: (k) => te(k),
  })
  useUiNotificationStore().pushChatEntry({
    channel: 'system',
    text: `[${badge}] ${rumor}`,
    tone: 'info',
  })
}

watch(
  () => resolvedActiveSpawn.value,
  (spawn) => {
    if (!spawn?.spawnId || props.dismissedSpawnId === spawn.spawnId) return
    if (hasLoggedSpawn(spawn.spawnId)) return
    markSpawnLogged(spawn.spawnId)
    pushCrypticSystemRumor('kyNgo.worldBadge', 'K\u1ef3 Ng\u1ed9', spawn.stepId, spawn.zoneId)
  },
  { immediate: true },
)

watch(
  () =>
    [
      resolvedM5Snapshot.value?.serverWideEncounter,
      resolvedM5Snapshot.value?.wuxiaContent?.randomEncounters?.activeEncounter,
    ] as const,
  ([sw, activeEnc]) => {
    if (
      sw &&
      (sw.phase === 'rumor' || sw.phase === 'active') &&
      !sw.claimedByPlayer &&
      sw.windowId &&
      sw.targetZoneId
    ) {
      if (!hasLoggedRumor(sw.windowId)) {
        markRumorLogged(sw.windowId)
        pushCrypticSystemRumor(
          'jianghu.quests.serverEncounter.badge',
          'D\u1ecb T\u01b0\u1ee3ng Giang H\u1ed3',
          sw.encounterId,
          sw.targetZoneId,
        )
      }
    }
    if (activeEnc?.encounterId) {
      const rumorKey = `${activeEnc.encounterId}:${activeEnc.spawnedAtMs}`
      if (!hasLoggedRumor(rumorKey)) {
        markRumorLogged(rumorKey)
        const zoneId = activeEnc.zoneId || resolvedZoneId.value || 'zone_starter_courtyard'
        pushCrypticSystemRumor('kyNgo.worldBadge', 'K\u1ef3 Ng\u1ed9', activeEnc.encounterId, zoneId)
      }
    }
  },
  { immediate: true },
)
</script>

<template>
  <span v-if="false" aria-hidden="true" />
</template>
