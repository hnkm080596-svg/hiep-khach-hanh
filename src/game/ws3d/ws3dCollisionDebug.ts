// Toggleable F3 3D collision debug wireframe overlay for surfaces, blockers, and aggro radii.

import * as THREE from 'three'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import { getWorldSpawnsForZone } from '@/data/enemies/wave1Mobs'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'

const NOOP_RAYCAST = (): void => undefined

function makeLoopLine(
  points: readonly (readonly [number, number])[],
  yOffset: number,
  color: number,
  opacity: number,
  getGroundHeight: (wx: number, wz: number) => number,
  coordMapper: Ws3dCoordMapper,
): THREE.LineLoop {
  const verts: number[] = []
  const count = points.length
  for (let i = 0; i < count; i += 1) {
    const a = points[i]!
    const b = points[(i + 1) % count]!
    const p0 = coordMapper.coreToWorldXZ(a[0], a[1])
    const p1 = coordMapper.coreToWorldXZ(b[0], b[1])
    const distM = Math.hypot(p1.wx - p0.wx, p1.wz - p0.wz)
    const steps = Math.max(1, Math.ceil(distM / 1.5))
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps
      const wx = p0.wx + (p1.wx - p0.wx) * t
      const wz = p0.wz + (p1.wz - p0.wz) * t
      verts.push(wx, getGroundHeight(wx, wz) + yOffset, wz)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity })
  const line = new THREE.LineLoop(geo, mat)
  line.raycast = NOOP_RAYCAST
  return line
}

function makeCircleGeo(radiusM: number, segments = 24): THREE.BufferGeometry {
  const verts: number[] = []
  for (let i = 0; i < segments; i += 1) {
    const a = (i / segments) * Math.PI * 2
    verts.push(Math.cos(a) * radiusM, 0, Math.sin(a) * radiusM)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  return geo
}

export class Ws3dCollisionDebugOverlay {
  public readonly root = new THREE.Group()
  private readonly staticGroup = new THREE.Group()
  private readonly dynamicGroup = new THREE.Group()
  private readonly staticDisposables: { dispose: () => void }[] = []
  private readonly unitCircleGeo = makeCircleGeo(1, 28)
  private readonly playerMat = new THREE.LineBasicMaterial({ color: 0x48d8ff })
  private readonly enemyMat = new THREE.LineBasicMaterial({ color: 0xffd166 })
  private readonly playerRing: THREE.LineLoop
  private readonly enemyRings: THREE.LineLoop[] = []
  private coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER
  private visible: boolean
  private disposed = false

  constructor(initialVisible = false) {
    this.visible = initialVisible
    this.root.name = 'WS3D_CollisionDebugOverlay'
    this.root.visible = initialVisible
    this.root.raycast = NOOP_RAYCAST

    this.playerRing = new THREE.LineLoop(this.unitCircleGeo, this.playerMat)
    this.playerRing.raycast = NOOP_RAYCAST
    const rPlayer = 16 / this.coordMapper.pxPerMeterX
    this.playerRing.scale.set(rPlayer, 1, rPlayer)
    this.dynamicGroup.add(this.playerRing)
    this.root.add(this.staticGroup, this.dynamicGroup)
  }

  public setVisible(visible: boolean): void {
    this.visible = visible
    this.root.visible = visible
  }

  public isVisible(): boolean {
    return this.visible
  }

  public buildStatic(
    zoneDef: WorldZoneDef,
    groundManifest: WorldZoneGroundManifestDef,
    getGroundHeight: (wx: number, wz: number) => number = () => 0,
    coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER,
  ): void {
    if (this.disposed) return
    this.coordMapper = coordMapper
    const rPlayer = 16 / coordMapper.pxPerMeterX
    this.playerRing.scale.set(rPlayer, 1, rPlayer)
    this.clearStatic()

    for (const surface of groundManifest.walkableSurfaces) {
      if (surface.points.length < 3) continue
      const loop = makeLoopLine(surface.points, 0.08, 0x44e58a, 0.85, getGroundHeight, coordMapper)
      this.staticGroup.add(loop)
      this.staticDisposables.push(loop.geometry, loop.material as THREE.Material)
    }

    for (const obstacle of groundManifest.walkableObstacles) {
      if (obstacle.points.length < 3) continue
      const loop = makeLoopLine(obstacle.points, 0.09, 0xff5a5a, 0.92, getGroundHeight, coordMapper)
      this.staticGroup.add(loop)
      this.staticDisposables.push(loop.geometry, loop.material as THREE.Material)
    }

    const spawnPos = coordMapper.coreToWorldXZ(zoneDef.safeSpawn.x, zoneDef.safeSpawn.y)
    const spawnMat = new THREE.LineBasicMaterial({ color: 0x48d8ff })
    const spawnRing = new THREE.LineLoop(this.unitCircleGeo, spawnMat)
    spawnRing.position.set(spawnPos.wx, getGroundHeight(spawnPos.wx, spawnPos.wz) + 0.1, spawnPos.wz)
    spawnRing.scale.set(0.45, 1, 0.45)
    this.staticGroup.add(spawnRing)
    this.staticDisposables.push(spawnMat)

    const relayMat = new THREE.LineBasicMaterial({ color: 0xf5d27a })
    for (const relay of zoneDef.relayStations) {
      const rp = coordMapper.coreToWorldXZ(relay.position.x, relay.position.y)
      const ring = new THREE.LineLoop(this.unitCircleGeo, relayMat)
      ring.position.set(rp.wx, getGroundHeight(rp.wx, rp.wz) + 0.1, rp.wz)
      ring.scale.set(0.55, 1, 0.55)
      this.staticGroup.add(ring)
    }
    this.staticDisposables.push(relayMat)

    const aggroMat = new THREE.LineBasicMaterial({ color: 0xff8f44, transparent: true, opacity: 0.45 })
    for (const spawn of getWorldSpawnsForZone(zoneDef.id)) {
      const ep = coordMapper.coreToWorldXZ(spawn.position.x, spawn.position.y)
      const ring = new THREE.LineLoop(this.unitCircleGeo, aggroMat)
      const rAggro = Math.max(0.4, spawn.aggroRadiusPx / coordMapper.pxPerMeterX)
      ring.position.set(ep.wx, getGroundHeight(ep.wx, ep.wz) + 0.07, ep.wz)
      ring.scale.set(rAggro, 1, rAggro)
      this.staticGroup.add(ring)
    }
    this.staticDisposables.push(aggroMat)
  }

  public update(snapshot: WorldCombatStateSnapshot, getGroundHeight: (wx: number, wz: number) => number = () => 0): void {
    if (this.disposed || !this.visible) return
    const pPos = this.coordMapper.coreToWorldXZ(snapshot.player.x, snapshot.player.y)
    this.playerRing.position.set(pPos.wx, getGroundHeight(pPos.wx, pPos.wz) + 0.11, pPos.wz)

    const rEnemy = 14 / this.coordMapper.pxPerMeterX
    while (this.enemyRings.length < snapshot.enemies.length) {
      const ring = new THREE.LineLoop(this.unitCircleGeo, this.enemyMat)
      ring.scale.set(rEnemy, 1, rEnemy)
      ring.raycast = NOOP_RAYCAST
      this.enemyRings.push(ring)
      this.dynamicGroup.add(ring)
    }

    for (let i = 0; i < this.enemyRings.length; i += 1) {
      const ring = this.enemyRings[i]!
      const enemy = snapshot.enemies[i]
      if (!enemy) {
        ring.visible = false
        continue
      }
      ring.visible = true
      ring.scale.set(rEnemy, 1, rEnemy)
      const ePos = this.coordMapper.coreToWorldXZ(enemy.x, enemy.y)
      ring.position.set(ePos.wx, getGroundHeight(ePos.wx, ePos.wz) + 0.11, ePos.wz)
    }
  }

  private clearStatic(): void {
    while (this.staticGroup.children.length > 0) this.staticGroup.remove(this.staticGroup.children[0]!)
    for (const d of this.staticDisposables) d.dispose()
    this.staticDisposables.length = 0
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.clearStatic()
    this.unitCircleGeo.dispose()
    this.playerMat.dispose()
    this.enemyMat.dispose()
    this.root.parent?.remove(this.root)
  }
}
