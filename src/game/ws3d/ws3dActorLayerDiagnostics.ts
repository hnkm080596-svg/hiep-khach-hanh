// Actor layer diagnostic builders (NPC nodes and hero renderer diagnostics).
// Split out of ws3dActorLayer to keep that file under the QA LOC gate.

import type * as THREE from 'three'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import type { Ws3dNpcNodeDiagnostic, Ws3dPlayerRendererDiagnostic } from './ws3dActorUi'

export interface ActorLayerDiagnosticHost {
  readonly npcs: readonly {
    readonly npcId: string
    readonly packId: string
    readonly phaseOffsetSec: number
    readonly container: { readonly x: number; readonly y: number }
    readonly activeAction: string
    readonly facing: CompassDirection
  }[]
  readonly sheetRenderer: {
    getSlotDiagnostic(slotId: string): { readonly visible?: boolean; readonly clipName?: string } | null | undefined
    isHeroXrayActive(): boolean
    getHeroStepCount(): number
  }
  readonly rig2dPool: {
    getSlotDiagnostic(slotId: string): { readonly visible?: boolean; readonly clipName?: string } | null | undefined
    isHeroXrayActive(): boolean
    getHeroStepCount(): number
  }
  readonly heroContainer: { readonly x: number; readonly y: number }
  readonly heroBodySpriteRef: { readonly texture: { readonly key: string } }
  readonly heroLoadedPackRef: { readonly packId: string } | null
  readonly heroSilhouetteMesh: THREE.Mesh
  readonly heroGroupPosition: THREE.Vector3
  readonly heroLastAction: string
  readonly heroDesiredWeaponVisible: boolean | undefined
  readonly heroDesiredModularWeaponId: string | null | undefined
  readonly groundHeightFn: (wx: number, wz: number) => number
}

export function buildNpcNodesDiagnostic(host: ActorLayerDiagnosticHost): readonly Ws3dNpcNodeDiagnostic[] {
  return host.npcs.map((n) => ({
    npcId: n.npcId,
    packId: n.packId,
    phaseOffsetSec: n.phaseOffsetSec,
    container: n.container,
    activeAction: n.activeAction,
    facing: n.facing,
    isCelActive: Boolean(
      host.sheetRenderer.getSlotDiagnostic(`npc_${n.npcId}`)?.visible ||
        host.rig2dPool.getSlotDiagnostic(`npc_${n.npcId}`)?.visible,
    ),
  }))
}

export function buildPlayerRendererDiagnostic(host: ActorLayerDiagnosticHost): Ws3dPlayerRendererDiagnostic {
  return {
    container: host.heroContainer,
    bodySprite: host.heroBodySpriteRef,
    loadedPack: host.heroLoadedPackRef,
    silhouetteSprite: host.heroSilhouetteMesh,
    is3dCelActive: () =>
      Boolean(
        host.sheetRenderer.getSlotDiagnostic('hero')?.visible ||
          host.rig2dPool.getSlotDiagnostic('hero')?.visible,
      ),
    is3dXrayActive: () => host.sheetRenderer.isHeroXrayActive() || host.rig2dPool.isHeroXrayActive(),
    getHeroMixerStepCount: () => host.sheetRenderer.getHeroStepCount() + host.rig2dPool.getHeroStepCount(),
    getHeroGroundY: () => host.groundHeightFn(host.heroGroupPosition.x, host.heroGroupPosition.z),
    getHeroActiveAction: () =>
      host.sheetRenderer.getSlotDiagnostic('hero')?.clipName ??
      host.rig2dPool.getSlotDiagnostic('hero')?.clipName ??
      host.heroLastAction,
    isHeroWeaponVisible: () => Boolean(host.heroDesiredWeaponVisible || host.heroDesiredModularWeaponId),
  }
}
