<script setup lang="ts">
// Runtime tab: mounts Phaser hosting RuntimePreviewScene with compiled bundle shapes
// registered in production lookup maps BEFORE create(). Supports live non-authoritative
// art backdrop swap and story-gated cross-zone portal transitions via real usePortal().

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Phaser from 'phaser'
import {
  RuntimePreviewScene,
  type RuntimePreviewSceneData,
  type RuntimePreviewZoneEntry,
} from '../adapters/phaser/RuntimePreviewScene'
import { useEditorDoc } from '../authoring/useEditorDoc'
import { compileScene, validateCrossScenePortalContracts } from '../compiler/compile'
import type { CompiledMapRuntimeBundle } from '../compiler/bundleTypes'
import { buildProductionShapes } from '../adapters/world-runtime/productionShapes'
import { registerSyntheticZone, unregisterSyntheticZone } from '../adapters/world-runtime/testInjection'
import type { VisualBackdropKind } from '../domain/sceneDocument'
import {
  validateWuxiaSpritePackManifest,
  type WuxiaSpritePackManifest,
  type WuxiaSpritePackSummary,
} from '../domain/wuxiaSpritePack'
import {
  createSyntheticAnnexDocument,
  createSyntheticSpikeDocument,
  SYNTHETIC_ANNEX_SCENE_ID,
  SYNTHETIC_SCENE_ID,
} from '../../fixtures/syntheticSpike'

const store = useEditorDoc()
const containerRef = ref<HTMLDivElement | null>(null)
const backdropOverride = ref<VisualBackdropKind>(store.doc.visualBackdrop?.kind ?? 'none')
const storyFlags = ref<Record<string, boolean>>({})
const availableStoryFlags = ref<readonly string[]>([])
const runtimeStatus = ref('initializing')
const sceneReady = ref(false)
const activeZoneId = ref('')
const availablePortals = ref<{ readonly id: string; readonly label: string }[]>([])
const availableSpritePacks = ref<readonly WuxiaSpritePackSummary[]>([])
const selectedPackId = ref('')
const selectedPose = ref('auto')
const selectedPackManifest = ref<WuxiaSpritePackManifest | null>(null)

let game: Phaser.Game | null = null
let activeScene: RuntimePreviewScene | null = null
let registeredZoneIds: string[] = []
let lastBootedPublishRev: string | null = null
let bootSeq = 0
let packLoadSeq = 0
let mounted = false
const activeBundlesByZone = new Map<string, RuntimePreviewZoneEntry>()

function getActiveScene(): RuntimePreviewScene | null {
  if (!game) return null
  if (!activeScene) {
    activeScene = game.scene.getScene(RuntimePreviewScene.KEY) as RuntimePreviewScene | null
  }
  return activeScene
}

function updatePortalButtons(zoneId: string): void {
  const entry = activeBundlesByZone.get(zoneId)
  availablePortals.value = (entry?.bundle.portals ?? []).map((p) => ({
    id: p.id,
    label: p.requiredStoryFlag ? `${p.label} [${p.requiredStoryFlag}]` : p.label,
  }))
}

async function bootGame(): Promise<void> {
  if (!containerRef.value) return
  destroyGame()
  const currentBootSeq = ++bootSeq
  if (!store.compileState?.bundle || store.compileState.stale) {
    store.compile()
  }
  const activeBundle = store.compileState?.bundle
  if (!activeBundle) {
    lastBootedPublishRev = null
    runtimeStatus.value = 'compile failed - fix errors in Editor before Runtime preview'
    return
  }

  lastBootedPublishRev = activeBundle.publishRevision
  const bundlesBySceneId = new Map<string, CompiledMapRuntimeBundle>()
  bundlesBySceneId.set(activeBundle.sceneId, activeBundle)

  const hasCrossScenePortals = activeBundle.portals.some((p) => p.targetSceneId !== activeBundle.sceneId)
  if (hasCrossScenePortals && typeof fetch === 'function') {
    await store.refreshProjectList()
    if (currentBootSeq !== bootSeq || !containerRef.value) return
  }

  // Transitive BFS peer resolution: prefer saved disk projects first (fail closed if broken), then synthetic fixtures only when absent from disk.
  const queue: string[] = activeBundle.portals
    .map((p) => p.targetSceneId)
    .filter((id) => id !== activeBundle.sceneId)
  const visitedTargets = new Set<string>([activeBundle.sceneId])
  while (queue.length > 0) {
    const targetId = queue.shift()!
    if (visitedTargets.has(targetId)) continue
    visitedTargets.add(targetId)
    let peerBundle: CompiledMapRuntimeBundle | null = null
    const existsOnDisk = store.savedProjects.some((p) => p.sceneId === targetId)
    if (existsOnDisk && typeof fetch === 'function') {
      try {
        const res = await fetch(`/api/mcs/projects/${encodeURIComponent(targetId)}`)
        if (currentBootSeq !== bootSeq || !containerRef.value) return
        if (!res.ok) {
          lastBootedPublishRev = null
          runtimeStatus.value = `cross-scene portal error: failed loading saved peer '${targetId}' (HTTP ${res.status})`
          return
        }
        const data = (await res.json()) as { doc?: Parameters<typeof compileScene>[0] }
        if (currentBootSeq !== bootSeq || !containerRef.value) return
        if (!data.doc) {
          lastBootedPublishRev = null
          runtimeStatus.value = `cross-scene portal error: saved peer '${targetId}' returned empty document`
          return
        }
        const compiled = compileScene(data.doc)
        if (!compiled.report.ok || !compiled.bundle) {
          lastBootedPublishRev = null
          runtimeStatus.value = `cross-scene portal error: saved peer '${targetId}' failed compilation (${compiled.report.errors[0]?.message ?? 'invalid bundle'})`
          return
        }
        peerBundle = compiled.bundle
      } catch (err: unknown) {
        if (currentBootSeq !== bootSeq || !containerRef.value) return
        lastBootedPublishRev = null
        runtimeStatus.value = `cross-scene portal error: failed loading saved peer '${targetId}' (${err instanceof Error ? err.message : 'network error'})`
        return
      }
    }
    if (!peerBundle && !existsOnDisk && (targetId === SYNTHETIC_SCENE_ID || targetId === SYNTHETIC_ANNEX_SCENE_ID)) {
      const synthDoc =
        targetId === SYNTHETIC_SCENE_ID
          ? createSyntheticSpikeDocument()
          : createSyntheticAnnexDocument()
      const compiled = compileScene(synthDoc)
      if (compiled.bundle) peerBundle = compiled.bundle
    }
    if (peerBundle) {
      bundlesBySceneId.set(peerBundle.sceneId, peerBundle)
      for (const p of peerBundle.portals) {
        if (!visitedTargets.has(p.targetSceneId)) queue.push(p.targetSceneId)
      }
    }
  }
  if (currentBootSeq !== bootSeq || !containerRef.value) return

  if (activeBundle.portals.some((p) => p.targetSceneId !== activeBundle.sceneId)) {
    const portalErrors = validateCrossScenePortalContracts(bundlesBySceneId)
    if (portalErrors.length > 0) {
      lastBootedPublishRev = null
      runtimeStatus.value = `cross-scene portal error: ${portalErrors[0]!.message}`
      return
    }
  }

  activeBundlesByZone.clear()
  const collectedFlags = new Set<string>()
  try {
    for (const bundle of bundlesBySceneId.values()) {
      const shapes = buildProductionShapes(bundle, bundlesBySceneId)
      registerSyntheticZone({
        zoneId: bundle.sceneId,
        zoneDef: shapes.zoneDef,
        manifestDef: shapes.manifestDef,
      })
      registeredZoneIds.push(bundle.sceneId)
      activeBundlesByZone.set(bundle.sceneId, { bundle, zoneDef: shapes.zoneDef })
      for (const portal of bundle.portals) {
        if (portal.requiredStoryFlag) collectedFlags.add(portal.requiredStoryFlag)
      }
    }
  } catch (error: unknown) {
    destroyGame()
    runtimeStatus.value = error instanceof Error ? error.message : 'Failed to register runtime zone'
    return
  }

  activeZoneId.value = activeBundle.sceneId
  const sortedFlags = [...collectedFlags].sort()
  availableStoryFlags.value = sortedFlags
  storyFlags.value = Object.fromEntries(sortedFlags.map((flag) => [flag, false]))
  backdropOverride.value = store.doc.visualBackdrop?.kind ?? 'none'
  updatePortalButtons(activeBundle.sceneId)

  const sceneData: RuntimePreviewSceneData = {
    initialZoneId: activeBundle.sceneId,
    zones: activeBundlesByZone,
    initialBackdropKind: backdropOverride.value,
    onStateChange: (state) => {
      const wasReady = sceneReady.value
      sceneReady.value = true
      activeZoneId.value = state.zoneId
      runtimeStatus.value = `${state.zoneId} (${state.position.x}, ${state.position.y}) - ${state.status}`
      updatePortalButtons(state.zoneId)
      if (!wasReady) {
        const scene = getActiveScene()
        if (scene) {
          scene.setBackdropKind(backdropOverride.value)
          for (const [flag, enabled] of Object.entries(storyFlags.value)) {
            if (enabled) scene.setStoryFlag(flag, true)
          }
          if (selectedPackManifest.value && selectedPackId.value) {
            scene.setActorSpritePack({
              packId: selectedPackId.value,
              manifest: selectedPackManifest.value,
              poseOverride: selectedPose.value,
            })
          }
        }
      }
    },
  }

  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: containerRef.value,
    width: activeBundle.zoneWidth,
    height: activeBundle.zoneHeight,
    backgroundColor: '#101418',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [],
  })
  game.scene.add(RuntimePreviewScene.KEY, RuntimePreviewScene, true, sceneData)
}

function destroyGame(): void {
  bootSeq += 1
  sceneReady.value = false
  activeScene = null
  lastBootedPublishRev = null
  game?.destroy(true)
  game = null
  for (const zoneId of registeredZoneIds) {
    unregisterSyntheticZone(zoneId)
  }
  registeredZoneIds = []
  activeBundlesByZone.clear()
}

function onBackdropChange(event: Event): void {
  const kind = (event.target as HTMLSelectElement).value as VisualBackdropKind
  backdropOverride.value = kind
  getActiveScene()?.setBackdropKind(kind)
}

function toggleStoryFlag(flag: string): void {
  const next = !storyFlags.value[flag]
  storyFlags.value = { ...storyFlags.value, [flag]: next }
  getActiveScene()?.setStoryFlag(flag, next)
}

function onTriggerPortal(portalId: string): void {
  getActiveScene()?.triggerPortal(portalId)
}

async function refreshSpritePacks(): Promise<void> {
  if (typeof fetch !== 'function') return
  try {
    const res = await fetch('/api/mcs/sprite-packs')
    if (!mounted || !res.ok) return
    const data = (await res.json()) as { packs?: unknown }
    if (!mounted || !Array.isArray(data.packs)) return
    const parsed: WuxiaSpritePackSummary[] = []
    for (const item of data.packs) {
      if (item && typeof item === 'object' && typeof (item as WuxiaSpritePackSummary).packId === 'string') {
        parsed.push(item as WuxiaSpritePackSummary)
      }
    }
    availableSpritePacks.value = parsed
  } catch {
    // Graceful no-op when studio server endpoint is absent in isolated unit tests.
  }
}

async function onSpritePackChange(event: Event): Promise<void> {
  const nextPackId = (event.target as HTMLSelectElement).value
  selectedPackId.value = nextPackId
  selectedPose.value = 'auto'
  const currentSeq = ++packLoadSeq
  if (!nextPackId) {
    selectedPackManifest.value = null
    getActiveScene()?.setActorSpritePack(null)
    return
  }
  if (typeof fetch !== 'function') return
  try {
    const res = await fetch(`/api/mcs/sprite-packs/${encodeURIComponent(nextPackId)}/manifest`)
    if (!mounted || currentSeq !== packLoadSeq) return
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`)
    }
    const payload = (await res.json()) as { manifest?: unknown }
    if (!mounted || currentSeq !== packLoadSeq) return
    const manifest = validateWuxiaSpritePackManifest(payload.manifest)
    selectedPackManifest.value = manifest
    getActiveScene()?.setActorSpritePack({
      packId: nextPackId,
      manifest,
      poseOverride: selectedPose.value,
    })
  } catch (err: unknown) {
    if (!mounted || currentSeq !== packLoadSeq) return
    selectedPackId.value = ''
    selectedPackManifest.value = null
    getActiveScene()?.setActorSpritePack(null)
    runtimeStatus.value = `sprite pack '${nextPackId}' unavailable (${err instanceof Error ? err.message : 'invalid manifest'})`
  }
}

function onPoseChange(event: Event): void {
  const nextPose = (event.target as HTMLSelectElement).value
  selectedPose.value = nextPose
  getActiveScene()?.setActorPoseOverride(nextPose)
}

const currentPortalButtons = computed(() => availablePortals.value)
const selectedPackActionNames = computed(() =>
  selectedPackManifest.value ? Object.keys(selectedPackManifest.value.actions) : [],
)

onMounted(() => {
  mounted = true
  void refreshSpritePacks()
  void bootGame()
})
onBeforeUnmount(() => {
  mounted = false
  packLoadSeq += 1
  destroyGame()
})

watch(() => store.compileState?.bundle?.publishRevision, (rev) => {
  if (!rev) {
    destroyGame()
    lastBootedPublishRev = null
    return
  }
  if (rev !== lastBootedPublishRev) bootGame()
})
</script>

<template>
  <div class="runtime-tab">
    <div class="controls">
      <label class="control">
        <span>Art backdrop (visual-only swap):</span>
        <select :value="backdropOverride" class="select" @change="onBackdropChange">
          <option value="none">none</option>
          <option value="solid">solid slate</option>
          <option value="checker">checker tiles</option>
          <option value="fakeRoadOverlay">fake road over holes (anti-dual check)</option>
          <option v-if="backdropOverride === 'imageDataUrl'" value="imageDataUrl">custom image</option>
        </select>
      </label>
      <label class="control">
        <span>Actor sprite:</span>
        <select
          id="actor-sprite-select"
          :value="selectedPackId"
          class="select-actor"
          @change="onSpritePackChange"
        >
          <option value="">Dot (default)</option>
          <option
            v-for="pack in availableSpritePacks"
            :key="pack.packId"
            :value="pack.packId"
          >
            {{ pack.displayName }} ({{ pack.cellSize }}px)
          </option>
        </select>
      </label>
      <label v-if="selectedPackManifest" class="control">
        <span>Pose:</span>
        <select
          id="actor-pose-select"
          :value="selectedPose"
          class="select-pose"
          @change="onPoseChange"
        >
          <option value="auto">Auto (idle / walk)</option>
          <option
            v-for="actName in selectedPackActionNames"
            :key="actName"
            :value="actName"
          >
            {{ actName }}
          </option>
        </select>
      </label>
      <label v-for="flag in availableStoryFlags" :key="flag" class="check">
        <input type="checkbox" :checked="Boolean(storyFlags[flag])" @change="toggleStoryFlag(flag)" />
        story flag: {{ flag }}
      </label>
      <button
        v-for="portal in currentPortalButtons"
        :key="portal.id"
        type="button"
        class="btn"
        :disabled="!sceneReady"
        @click="onTriggerPortal(portal.id)"
      >
        Use {{ portal.label }}
      </button>
    </div>
    <p class="hint">
      Phaser preview driving REAL production <code>movePlayer</code> + <code>usePortal</code>.
      Status: <strong>{{ runtimeStatus }}</strong>
    </p>
    <div ref="containerRef" class="game-container" />
    <p v-if="!store.compileState?.bundle" class="hint warning">No compiled bundle - compile in the Editor tab first.</p>
  </div>
</template>

<style scoped>
.runtime-tab {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 12px;
  gap: 8px;
  overflow: auto;
  background: #0b0e12;
}
.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  background: #121820;
  border: 1px solid #2c3640;
  padding: 8px 12px;
  border-radius: 4px;
  font-size: 12px;
  color: #cfe3d8;
}
.control {
  display: flex;
  align-items: center;
  gap: 6px;
}
.select,
.select-actor,
.select-pose {
  padding: 4px 8px;
  background: #1a2330;
  color: #cfe3d8;
  border: 1px solid #2c3640;
  border-radius: 4px;
  font-size: 12px;
}
.check {
  display: flex;
  align-items: center;
  gap: 6px;
}
.btn {
  padding: 5px 10px;
  background: #1a2330;
  color: #ffab6b;
  border: 1px solid #593e28;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
}
.hint {
  color: #7e93a5;
  font-size: 12px;
  margin: 0;
  max-width: 900px;
}
.hint.warning {
  color: #ffca28;
}
.game-container {
  width: 900px;
  max-width: 100%;
  border: 1px solid #2c3640;
  border-radius: 4px;
}
</style>
