// Pure 3D scene-to-audio spatial emitter extractor for proto scenes and v2 manifests.

import { isIndoorOrDungeonZoneId } from '@/game/ws3d/ws3dLivingWorldTypes'
import type { Ws3dWutongScene } from '@/game/ws3d/ws3dProtoSchema'
import type { Ws3dSceneManifest } from '@/game/ws3d/ws3dSchema'
import {
  classifyAudioEmitterToken,
  pushClusteredEmitter,
  type SpatialEmitterSpec,
  type ZoneSpatialAudioLayout,
} from './ws3dSpatialEmitterTypes'

export interface PlungePoint3d {
  readonly wx: number
  readonly wy: number
  readonly wz: number
}

function addProtoActorEmitters(scene: Ws3dWutongScene, emitters: SpatialEmitterSpec[]): number {
  let bambooCount = 0
  for (const actor of scene.staticActors) {
    const slotLower = actor.meshSlot.toLowerCase()
    if (slotLower.includes('bamboo')) bambooCount += 1
    const meshDef = scene.meshes[actor.meshSlot]
    const kind = meshDef?.isWaterfall
      ? 'waterfall'
      : (classifyAudioEmitterToken(actor.meshSlot) ?? classifyAudioEmitterToken(actor.id))
    if (kind) pushClusteredEmitter(emitters, kind, actor.id, actor.pos[0], actor.pos[1], actor.pos[2])
  }
  for (const batch of scene.instancedBatches) {
    if (batch.meshSlot.toLowerCase().includes('bamboo')) bambooCount += batch.transforms.length
    const kind = classifyAudioEmitterToken(batch.meshSlot)
    if (!kind) continue
    for (let i = 0; i < batch.transforms.length; i += 1) {
      const t = batch.transforms[i]!
      pushClusteredEmitter(emitters, kind, `${batch.meshSlot}_${i}`, t[0], t[1], t[2])
    }
  }
  return bambooCount
}

export function extractSpatialLayoutFromProtoScene(
  zoneId: string,
  scene: Ws3dWutongScene,
  waterfallPlunge?: PlungePoint3d | null,
): ZoneSpatialAudioLayout {
  const emitters: SpatialEmitterSpec[] = []
  if (waterfallPlunge) {
    pushClusteredEmitter(emitters, 'waterfall', 'plunge', waterfallPlunge.wx, waterfallPlunge.wy, waterfallPlunge.wz)
  }
  const bambooCount = addProtoActorEmitters(scene, emitters)
  for (let i = 0; i < (scene.hearthZones?.length ?? 0); i += 1) {
    const h = scene.hearthZones![i]!
    pushClusteredEmitter(emitters, 'fire', `hearth_${i}`, h.wx, h.wy, h.wz)
  }
  for (const wp of scene.waterPlanes) {
    pushClusteredEmitter(emitters, 'stream', wp.id, wp.center[0], wp.waterY, wp.center[2])
    if (wp.size[0] > 18 || wp.size[1] > 18) {
      const hx = wp.size[0] * 0.28
      const hz = wp.size[1] * 0.28
      pushClusteredEmitter(emitters, 'stream', `${wp.id}_nw`, wp.center[0] - hx, wp.waterY, wp.center[2] - hz)
      pushClusteredEmitter(emitters, 'stream', `${wp.id}_se`, wp.center[0] + hx, wp.waterY, wp.center[2] + hz)
    }
  }
  return {
    zoneId,
    isIndoor: isIndoorOrDungeonZoneId(zoneId),
    bambooDensity01: Math.min(1, bambooCount / 18),
    emitters,
  }
}

export function extractSpatialLayoutFromManifest(scene3d: Ws3dSceneManifest): ZoneSpatialAudioLayout {
  const emitters: SpatialEmitterSpec[] = []
  for (const item of [...scene3d.props, ...scene3d.buildings]) {
    const kind = classifyAudioEmitterToken(`${item.id} ${item.model}`)
    if (kind) pushClusteredEmitter(emitters, kind, item.id, item.wx, item.wy, item.wz)
  }
  const waterY = scene3d.waterSurfaceY ?? -0.25
  for (const st of scene3d.streams) {
    for (let i = 0; i < st.points.length; i += 1) {
      const pt = st.points[i]!
      pushClusteredEmitter(emitters, 'stream', `${st.id}_${i}`, pt[0], waterY, pt[1])
    }
  }
  let bambooCount = 0
  for (const f of scene3d.foliage2d) {
    if (f.sprite.toLowerCase().includes('bamboo') || f.id.toLowerCase().includes('bamboo')) bambooCount += 1
  }
  return {
    zoneId: scene3d.zoneId,
    isIndoor: isIndoorOrDungeonZoneId(scene3d.zoneId),
    bambooDensity01: Math.min(1, bambooCount / 22),
    emitters,
  }
}
