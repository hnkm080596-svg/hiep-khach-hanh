// Shared Wave 6E 3D Ritual Helper for Ky Ngo #7C (Dong Phu Vo Luong Son):
// 1. Holds active Hero kneel ritual anchor on the Bo Doan cushion facing North (_U) toward Ngoc Tuong.
// 2. Smoothly slides JadeMaiden_Statue_Main laterally when 100/100 kneels complete, revealing the silk scroll light.
// Keeps Ws3dWorldHost.ts at 0 net added lines (<= 695 LOC).

import type * as THREE from 'three'
import type { CompassDirection } from '@/core/foundation/spatial25d'

export interface KyNgoKneelRitualAnchor {
  readonly zoneId: string
  readonly wx: number
  readonly wz: number
  readonly facing: CompassDirection
}

interface JadeStatueSlideState {
  active: boolean
  elapsedSec: number
  durationSec: number
  startX: number | null
  targetOffsetX: number
  completed: boolean
  lastWorldX: number | null
}

const JADE_MAIDEN_STATUE_ACTOR_ID = 'JadeMaiden_Statue_Main'

let activeKneelAnchor: KyNgoKneelRitualAnchor | null = null
const statueSlide: JadeStatueSlideState = {
  active: false,
  elapsedSec: 0,
  durationSec: 1.4,
  startX: null,
  targetOffsetX: 1.65,
  completed: false,
  lastWorldX: null,
}

export function setKyNgoKneelRitualAnchor(anchor: KyNgoKneelRitualAnchor | null): void {
  activeKneelAnchor = anchor ? { ...anchor } : null
}

export function getKyNgoKneelRitualAnchor(zoneId: string): KyNgoKneelRitualAnchor | null {
  if (!activeKneelAnchor || activeKneelAnchor.zoneId !== zoneId) return null
  return activeKneelAnchor
}

export function isKyNgoKneelRitualActiveForZone(zoneId: string): boolean {
  return Boolean(activeKneelAnchor && activeKneelAnchor.zoneId === zoneId)
}

export function triggerJadeStatueSlide(offsetX = 1.65, durationSec = 1.4): void {
  if (statueSlide.completed && statueSlide.startX !== null) return
  statueSlide.active = true
  statueSlide.elapsedSec = 0
  statueSlide.durationSec = Math.max(0.25, Number.isFinite(durationSec) ? durationSec : 1.4)
  statueSlide.targetOffsetX = Number.isFinite(offsetX) ? offsetX : 1.65
  statueSlide.completed = false
}

export function resetKyNgoRitualSceneState(): void {
  activeKneelAnchor = null
  statueSlide.active = false
  statueSlide.elapsedSec = 0
  statueSlide.startX = null
  statueSlide.completed = false
  statueSlide.lastWorldX = null
}

export function getKyNgoJadeStatueWorldX(): number | null {
  return statueSlide.lastWorldX
}

export function stepKyNgoRitualZoneEffects(
  zoneRoot: THREE.Object3D | null | undefined,
  dtSec: number,
): void {
  if (!statueSlide.active || !zoneRoot) return
  const statue = zoneRoot.getObjectByName(JADE_MAIDEN_STATUE_ACTOR_ID)
  if (!statue) return
  if (statueSlide.startX === null) {
    statueSlide.startX = statue.position.x
  }
  statueSlide.elapsedSec = Math.min(statueSlide.durationSec, statueSlide.elapsedSec + Math.max(0, dtSec))
  const u = Math.max(0, Math.min(1, statueSlide.elapsedSec / statueSlide.durationSec))
  const eased = u * u * (3 - 2 * u)
  statue.position.x = statueSlide.startX + statueSlide.targetOffsetX * eased
  // Static proto actors & their child meshes are frozen with matrixAutoUpdate=false AND matrixWorldAutoUpdate=false;
  // unfreeze the statue subtree so Three.js actually recomputes matrixWorld on the group and every child mesh!
  statue.traverse((obj) => {
    obj.matrixAutoUpdate = true
    obj.matrixWorldAutoUpdate = true
  })
  statue.updateMatrix()
  statue.updateMatrixWorld(true)
  statueSlide.lastWorldX = statue.matrixWorld.elements[12] ?? statue.position.x
  if (u >= 1) {
    statueSlide.active = false
    statueSlide.completed = true
  }
}
