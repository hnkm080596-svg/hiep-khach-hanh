// Weighted real-asset progress tracker, nearby NPC/enemy Rig2D pre-warmer, and 2-frame settle helper.

import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import { resolveZoneAudioProfile } from '@/game/audio/WorldAmbientAudioController'
import type { WuxiaAudioBridge } from '@/game/audio/WuxiaAudioBridge'
import type { Ws3dAssetCache } from './ws3dAssets'
import { resolveNpcActorPackId } from './ws3dNpcVisualCatalog'
import { getProtoZoneRoute } from './ws3dProtoCatalog'
import { loadProtoZonePayload } from './ws3dProtoMeshBank'

export const POST_REVEAL_WARMUP_DELAY_MS = 680
const NEARBY_ACTOR_PREWARM_RADIUS_PX = 1250
const NEARBY_PREWARM_MAX_PACKS = 5
const NEARBY_PREWARM_TIMEOUT_MS = 850

export interface WeightedZoneLoadTracker {
  readonly beginTerrainStage: () => void
  readonly beginActorsStage: () => void
  readonly reportActorUnit: (done: number, total: number) => void
  readonly beginShadersStage: () => void
  readonly finishReady: () => void
  readonly detach: () => void
}

export function createWeightedZoneLoadTracker(
  assetCache: Ws3dAssetCache,
  initialBoot: boolean,
  onProgress?: (progress: number, stageKey: string) => void,
): WeightedZoneLoadTracker {
  let highest = initialBoot ? 0.16 : 0.14
  let activeStage = initialBoot ? 'loading.stages.prepare' : 'loading.stages.disposePrev'
  let inTerrain = false

  const emit = (raw: number, stageKey: string): void => {
    activeStage = stageKey
    highest = Math.max(highest, Math.min(1, raw))
    onProgress?.(Number(highest.toFixed(3)), activeStage)
  }

  emit(highest, activeStage)

  return {
    beginTerrainStage(): void {
      inTerrain = true
      emit(0.20, 'loading.stages.terrain')
      assetCache.setLoadActivityListener((completed, total) => {
        if (!inTerrain || total <= 0) return
        const denom = Math.max(total, completed + 2, 6)
        const frac = Math.min(1, completed / denom)
        emit(0.20 + frac * 0.46, 'loading.stages.terrain')
      })
    },
    beginActorsStage(): void {
      inTerrain = false
      assetCache.setLoadActivityListener(null)
      emit(0.68, 'loading.stages.actors')
    },
    reportActorUnit(done: number, total: number): void {
      const frac = total > 0 ? Math.min(1, done / total) : 1
      emit(0.68 + frac * 0.18, 'loading.stages.actors')
    },
    beginShadersStage(): void {
      inTerrain = false
      assetCache.setLoadActivityListener(null)
      emit(0.90, 'loading.stages.shaders')
    },
    finishReady(): void {
      inTerrain = false
      assetCache.setLoadActivityListener(null)
      highest = 1
      onProgress?.(1, 'loading.stages.ready')
    },
    detach(): void {
      inTerrain = false
      assetCache.setLoadActivityListener(null)
    },
  }
}

export function collectNearbyZonePackIds(
  zoneDef: WorldZoneDef,
  playerPos: { readonly x: number; readonly y: number },
  enemies: readonly { readonly x: number; readonly y: number; readonly spritePackId: string }[] = [],
): string[] {
  const candidates: Array<{ readonly packId: string; readonly dist: number }> = []
  const seen = new Set<string>()

  for (const npc of zoneDef.npcPlacements ?? []) {
    const packId = resolveNpcActorPackId(npc.npcId, npc.role)
    if (!packId || seen.has(packId)) continue
    const dist = Math.hypot(npc.position.x - playerPos.x, npc.position.y - playerPos.y)
    if (dist <= NEARBY_ACTOR_PREWARM_RADIUS_PX) {
      seen.add(packId)
      candidates.push({ packId, dist })
    }
  }
  for (const sp of enemies) {
    const packId = sp.spritePackId.trim()
    if (!packId || seen.has(packId)) continue
    const dist = Math.hypot(sp.x - playerPos.x, sp.y - playerPos.y)
    if (dist <= NEARBY_ACTOR_PREWARM_RADIUS_PX) {
      seen.add(packId)
      candidates.push({ packId, dist })
    }
  }
  candidates.sort((a, b) => a.dist - b.dist)
  return candidates.slice(0, NEARBY_PREWARM_MAX_PACKS).map((c) => c.packId)
}

export async function warmZoneNearbyActorsAndAudio(input: {
  readonly zoneDef: WorldZoneDef
  readonly playerPos: { readonly x: number; readonly y: number }
  readonly enemies?: readonly { readonly x: number; readonly y: number; readonly spritePackId: string }[]
  readonly preloadPack?: (packId: string) => Promise<unknown> | void
  readonly audioBridge?: WuxiaAudioBridge | null
  readonly tracker: WeightedZoneLoadTracker
}): Promise<void> {
  const packIds = collectNearbyZonePackIds(input.zoneDef, input.playerPos, input.enemies)
  const profile = resolveZoneAudioProfile(input.zoneDef.id)
  const tasks: Array<Promise<unknown>> = []

  if (input.preloadPack) {
    for (const id of packIds) {
      tasks.push(Promise.resolve(input.preloadPack(id)).catch(() => undefined))
    }
  }
  if (input.audioBridge && !input.audioBridge.getStatus().muted && input.audioBridge.getStatus().manifestLoaded) {
    tasks.push(input.audioBridge.loadEntryBufferById(profile.ambientId).catch(() => null))
  }
  if (tasks.length === 0) {
    input.tracker.reportActorUnit(1, 1)
    return
  }

  let done = 0
  const tracked = tasks.map((p) =>
    p.finally(() => {
      done += 1
      input.tracker.reportActorUnit(done, tasks.length)
    }),
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    Promise.all(tracked),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, NEARBY_PREWARM_TIMEOUT_MS)
    }),
  ])
  if (timer !== undefined) clearTimeout(timer)
}

export async function settleRenderedFrames(frameCount = 1): Promise<void> {
  const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent ?? '')
  if (isJsdom || typeof requestAnimationFrame !== 'function') return
  for (let i = 0; i < frameCount; i += 1) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  }
}

export function prefetchDestinationZoneAssets(input: {
  readonly assetCache: Ws3dAssetCache
  readonly zoneDef: WorldZoneDef
  readonly zoneSlug: string
  readonly preloadPack?: (packId: string) => void
  readonly audioBridge?: WuxiaAudioBridge | null
}): void {
  const route = getProtoZoneRoute(input.zoneDef.id)
  if (route) void loadProtoZonePayload(input.assetCache, route).catch(() => null)
  else void input.assetCache.loadWs3dSceneManifest(input.zoneSlug || input.zoneDef.id).catch(() => null)
  const packs = collectNearbyZonePackIds(input.zoneDef, input.zoneDef.safeSpawn)
  if (input.preloadPack) for (const id of packs) input.preloadPack(id)
  if (input.audioBridge && !input.audioBridge.getStatus().muted && input.audioBridge.getStatus().manifestLoaded) {
    const profile = resolveZoneAudioProfile(input.zoneDef.id)
    void input.audioBridge.loadEntryBufferById(profile.ambientId).catch(() => null)
  }
}

export function yieldTransitionFrame(initialBoot: boolean): Promise<void> {
  return initialBoot ? Promise.resolve() : settleRenderedFrames(1)
}
