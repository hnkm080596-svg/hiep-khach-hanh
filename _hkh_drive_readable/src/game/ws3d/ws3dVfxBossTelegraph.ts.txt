// Terrain-conformed HD-2D pixel-art ground telegraph manager for bosses and elites.
// Renders 2 strict visual tiers (amber_directional, crimson_heavy) across all 7 Slice A hitbox shapes,
// charging 0% -> 100% over telegraphDurationMs with crisp world-space texel quantization and instant cancel.

import * as THREE from 'three'
import type {
  EnemyTelegraphShapeKind,
  EnemyTelegraphVisualKind,
  SkillVfxEvent,
  WorldActorVisualState,
} from '@/core/contracts/worldRuntime'
import {
  logicalAngleToWorldDir,
  resolveThrustLineHalfWidthM,
} from '@/core/world-combat/spatial/worldCombatMeters'
import { resolveTelegraphRadiusM, vfxPxToWorldMeters } from './ws3dVfxScalePolicy'

const NOOP_RAYCAST = (): void => undefined
const POOL_SIZE = 16
const GRID_SEGMENTS = 16
const TEXEL_DENSITY_PX_PER_M = 32.0
const GROUND_Y_LIFT_M = 0.048

const SHAPE_TO_CODE: Readonly<Record<EnemyTelegraphShapeKind, number>> = {
  circle_aoe: 0,
  poison_ground_zone: 1,
  expanding_ring: 2,
  melee_cleave: 3,
  cone_aoe: 4,
  thrust_line: 5,
  projectile_volley: 6,
}

const TELEGRAPH_VERT = /* glsl */ `
varying vec2 vLocalM;
void main() {
  vLocalM = vec2(position.x, position.z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const TELEGRAPH_FRAG = /* glsl */ `
uniform float uShape;
uniform float uTier;
uniform float uPoison;
uniform float uRadiusM;
uniform float uInnerRadiusM;
uniform float uHalfArcRad;
uniform float uHalfWidthM;
uniform vec2 uDirXZ;
uniform float uProgress;
uniform float uElapsed;
uniform float uTexelDensity;
varying vec2 vLocalM;

float bayer4(vec2 cell) {
  vec2 c = mod(floor(cell), 4.0);
  int idx = int(c.x) + int(c.y) * 4;
  if (idx == 0) return 0.0 / 16.0;
  if (idx == 1) return 8.0 / 16.0;
  if (idx == 2) return 2.0 / 16.0;
  if (idx == 3) return 10.0 / 16.0;
  if (idx == 4) return 12.0 / 16.0;
  if (idx == 5) return 4.0 / 16.0;
  if (idx == 6) return 14.0 / 16.0;
  if (idx == 7) return 6.0 / 16.0;
  if (idx == 8) return 3.0 / 16.0;
  if (idx == 9) return 11.0 / 16.0;
  if (idx == 10) return 1.0 / 16.0;
  if (idx == 11) return 9.0 / 16.0;
  if (idx == 12) return 15.0 / 16.0;
  if (idx == 13) return 7.0 / 16.0;
  if (idx == 14) return 13.0 / 16.0;
  return 5.0 / 16.0;
}

void main() {
  float px = 1.0 / max(8.0, uTexelDensity);
  vec2 cell = floor(vLocalM * uTexelDensity);
  vec2 p = (cell + 0.5) * px;

  float r = length(p);
  vec2 fwd = normalize(uDirXZ);
  vec2 right = vec2(-fwd.y, fwd.x);
  float along = dot(p, fwd);
  float across = dot(p, right);
  float angDiff = abs(atan(across, along));

  float shapeId = floor(uShape + 0.5);
  float sdf = 1.0;
  float chargeCoord = 0.0;
  float patternAccent = 0.0;

  if (shapeId < 0.5) {
    // 0: circle_aoe
    sdf = r - uRadiusM;
    chargeCoord = r / max(0.1, uRadiusM);
    float ringTick = abs(mod(r, 0.55) - 0.275);
    if (ringTick < px * 0.6 && mod(cell.x + cell.y, 4.0) < 2.0) patternAccent = 0.35;
  } else if (shapeId < 1.5) {
    // 1: poison_ground_zone (scalloped organic pixel edge)
    float ang = atan(p.y, p.x);
    float scallop = px * 1.4 * sin(ang * 10.0 + floor(uElapsed * 6.0) * 0.5);
    float effR = uRadiusM + scallop;
    sdf = r - effR;
    chargeCoord = r / max(0.1, effR);
    float bubbleHash = fract(sin(dot(floor(cell * 0.25), vec2(12.9898, 78.233))) * 43758.5453);
    if (bubbleHash > 0.91 && mod(cell.x, 4.0) < 2.0 && mod(cell.y, 4.0) < 2.0) patternAccent = 0.7;
  } else if (shapeId < 2.5) {
    // 2: expanding_ring (true hollow donut: clear safe inner circle < uInnerRadiusM)
    float innerR = clamp(uInnerRadiusM, 0.2, max(0.25, uRadiusM - 0.35));
    float distOuter = r - uRadiusM;
    float distInner = innerR - r;
    sdf = max(distOuter, distInner);
    chargeCoord = (r - innerR) / max(0.15, uRadiusM - innerR);
    float midDist = abs(r - 0.5 * (innerR + uRadiusM));
    if (midDist < px * 0.75 && mod(cell.x - cell.y, 6.0) < 3.0) patternAccent = 0.45;
  } else if (shapeId < 4.5) {
    // 3: melee_cleave, 4: cone_aoe
    float distR = r - uRadiusM;
    float sideDist = (angDiff - uHalfArcRad) * max(r, px * 2.0);
    float backClip = -along - px * 1.5;
    sdf = max(distR, max(sideDist, uHalfArcRad < 1.55 ? backClip : -10.0));
    chargeCoord = r / max(0.1, uRadiusM);
    if (shapeId > 3.5) {
      // Cone spoke ticks
      float rayMod = abs(mod(angDiff, max(0.22, uHalfArcRad * 0.33)));
      if (rayMod * max(r, 0.2) < px * 0.7 && mod(floor(r * uTexelDensity), 6.0) < 3.0) patternAccent = 0.4;
    }
  } else if (shapeId < 5.5) {
    // 5: thrust_line (oriented directional corridor)
    float dBack = -along;
    float dFront = along - uRadiusM;
    float dSide = abs(across) - uHalfWidthM;
    sdf = max(max(dBack, dFront), dSide);
    chargeCoord = along / max(0.1, uRadiusM);
    // Crisp forward pixel chevrons
    float chev = mod(along * 2.4 - abs(across) * 1.6 - floor(uElapsed * 8.0) * 0.25, 1.0);
    if (chev < 0.14 && abs(across) < uHalfWidthM - px * 2.0) patternAccent = 0.55;
  } else {
    // 6: projectile_volley (spread fan corridor with crisp firing lanes)
    float distR = r - uRadiusM;
    float sideDist = (angDiff - uHalfArcRad) * max(r, px * 2.0);
    float backClip = -along - px;
    sdf = max(distR, max(sideDist, backClip));
    chargeCoord = r / max(0.1, uRadiusM);
    float laneCount = 2.0;
    float laneAng = abs(mod(angDiff + uHalfArcRad / (laneCount * 2.0), max(0.14, uHalfArcRad / laneCount)) - uHalfArcRad / (laneCount * 2.0));
    if (laneAng * max(r, 0.25) < px * 0.85 && mod(floor(r * uTexelDensity * 0.5), 4.0) < 2.0) patternAccent = 0.65;
  }

  float outlineBand = px * 1.25;
  if (sdf > outlineBand) discard;

  float progress = clamp(uProgress, 0.0, 1.0);
  float pulseEnd = progress >= 0.88 ? (0.5 + 0.5 * sin(uElapsed * 42.0)) : 0.0;
  float bayer = bayer4(cell);

  // Strict 2-tier sRGB palette converted to linear space for HalfFloat HDR -> sRGB output fidelity.
  bool isCrimson = uTier > 0.5;
  vec3 sInkOutline = isCrimson ? vec3(0.14, 0.02, 0.07) : vec3(0.18, 0.07, 0.01);
  vec3 sRimColor = isCrimson ? vec3(1.0, 0.24, 0.48) : vec3(1.0, 0.80, 0.24);
  vec3 sBaseFill = isCrimson ? vec3(0.56, 0.06, 0.24) : vec3(0.84, 0.42, 0.05);
  vec3 sChargeFill = isCrimson ? vec3(0.86, 0.13, 0.34) : vec3(1.0, 0.62, 0.11);
  vec3 sWaveEdge = isCrimson ? vec3(1.0, 0.66, 0.78) : vec3(1.0, 0.92, 0.56);

  if (uPoison > 0.5) {
    sBaseFill = vec3(0.24, 0.08, 0.36);
    sChargeFill = vec3(0.16, 0.76, 0.34);
    sWaveEdge = vec3(0.58, 1.0, 0.66);
  }

  vec3 inkOutline = pow(sInkOutline, vec3(2.2));
  vec3 rimColor = pow(sRimColor, vec3(2.2));
  vec3 baseFill = pow(sBaseFill, vec3(2.2));
  vec3 chargeFill = pow(sChargeFill, vec3(2.2));
  vec3 waveEdge = pow(sWaveEdge, vec3(2.2));

  // 1px dark sel-out ink perimeter outside the colored rim for crisp bright-ground contrast
  if (sdf > 0.0) {
    gl_FragColor = vec4(inkOutline, 0.90);
    return;
  }

  float rimThickness = px * (isCrimson ? 2.6 : 2.2);
  if (sdf > -rimThickness) {
    vec3 finalRim = mix(rimColor, waveEdge, pulseEnd * 0.68);
    float rimHdr = 1.0 + pulseEnd * 0.18;
    gl_FragColor = vec4(finalRim * rimHdr, 0.96);
    return;
  }

  // Interior charging fill: crisp 0% -> 100% progress sweep + leading wave crest + Bayer pixel hatch
  float waveWidth = 0.075;
  bool isLeadingEdge = abs(chargeCoord - progress) <= waveWidth && progress > 0.02;
  bool isCharged = chargeCoord <= progress;

  if (isLeadingEdge) {
    gl_FragColor = vec4(waveEdge * (1.0 + pulseEnd * 0.14), 0.88);
    return;
  }

  if (isCharged) {
    float hatchMask = bayer < 0.62 ? 1.0 : 0.0;
    vec3 col = mix(baseFill, chargeFill, 0.62 + 0.38 * hatchMask);
    if (patternAccent > 0.2) col = mix(col, rimColor, patternAccent * 0.68);
    float alpha = mix(0.42, 0.62, hatchMask) + pulseEnd * 0.12;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.80));
    return;
  }

  // Uncharged full-shape footprint preview (readable Bayer diagonal hatch from frame 0)
  float diagHatch = mod(cell.x + cell.y, 4.0) < 1.0 ? 1.0 : 0.0;
  float footMask = (bayer < 0.28 || diagHatch > 0.5 || patternAccent > 0.3) ? 1.0 : 0.0;
  if (footMask < 0.5) discard;
  vec3 footCol = patternAccent > 0.3 ? mix(baseFill, rimColor, 0.58) : baseFill;
  gl_FragColor = vec4(footCol, patternAccent > 0.3 ? 0.44 : 0.32);
}
`

export interface BossTelegraphSlotState {
  readonly mesh: THREE.Mesh
  readonly geo: THREE.PlaneGeometry
  readonly mat: THREE.ShaderMaterial
  active: boolean
  eventId: string
  actorId: string | null
  shape: EnemyTelegraphShapeKind
  tier: EnemyTelegraphVisualKind
  isPoisonAccent: boolean
  wx: number
  wz: number
  radiusM: number
  innerRadiusM: number
  halfArcRad: number
  halfWidthM: number
  dirWx: number
  dirWz: number
  elapsedSec: number
  durationSec: number
  progress01: number
}

export function extractTelegraphActorId(eventId: string): string | null {
  const prefixes = ['tele_bphase_', 'tele_sk_', 'tele_']
  for (const prefix of prefixes) {
    if (!eventId.startsWith(prefix)) continue
    const tail = eventId.slice(prefix.length)
    const lastUnderscore = tail.lastIndexOf('_')
    if (lastUnderscore <= 0) return tail || null
    const suffix = tail.slice(lastUnderscore + 1)
    if (/^\d+$/.test(suffix)) {
      const actorId = tail.slice(0, lastUnderscore)
      return actorId.length > 0 ? actorId : null
    }
    return tail
  }
  return null
}

function resolveTelegraphShape(evt: SkillVfxEvent): EnemyTelegraphShapeKind {
  if (evt.telegraphShape) return evt.telegraphShape
  if (evt.burstKind.includes('poison')) return 'poison_ground_zone'
  if (evt.burstKind.includes('ring')) return 'expanding_ring'
  if (evt.burstKind.includes('line') || evt.burstKind.includes('thrust')) return 'thrust_line'
  if (evt.burstKind.includes('cone')) return 'cone_aoe'
  if (evt.burstKind.includes('volley')) return 'projectile_volley'
  if (evt.burstKind.includes('cleave')) return 'melee_cleave'
  return 'circle_aoe'
}

function resolveTelegraphTier(evt: SkillVfxEvent, shape: EnemyTelegraphShapeKind): EnemyTelegraphVisualKind {
  if (evt.activeTelegraphKind) return evt.activeTelegraphKind
  if (
    evt.burstKind === 'enemy_telegraph_amber'
    || evt.burstKind === 'enemy_telegraph_gold'
  ) {
    return 'amber_directional'
  }
  if (
    evt.burstKind === 'enemy_telegraph_crimson'
    || evt.burstKind === 'boss_phase2_shockwave'
    || shape === 'expanding_ring'
    || shape === 'circle_aoe'
    || shape === 'poison_ground_zone'
  ) {
    return 'crimson_heavy'
  }
  return 'amber_directional'
}

function createSlotMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uShape: { value: 0 },
      uTier: { value: 0 },
      uPoison: { value: 0 },
      uRadiusM: { value: 2.0 },
      uInnerRadiusM: { value: 0.0 },
      uHalfArcRad: { value: Math.PI / 4 },
      uHalfWidthM: { value: 0.75 },
      uDirXZ: { value: new THREE.Vector2(1, 0) },
      uProgress: { value: 0 },
      uElapsed: { value: 0 },
      uTexelDensity: { value: TEXEL_DENSITY_PX_PER_M },
    },
    vertexShader: TELEGRAPH_VERT,
    fragmentShader: TELEGRAPH_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  })
}

export class Ws3dVfxBossTelegraphManager {
  public readonly root = new THREE.Group()
  private readonly slots: BossTelegraphSlotState[] = []
  private disposed = false

  constructor() {
    this.root.name = 'WS3D_BossTelegraphs'
    this.root.raycast = NOOP_RAYCAST
    for (let i = 0; i < POOL_SIZE; i += 1) {
      const geo = new THREE.PlaneGeometry(2, 2, GRID_SEGMENTS, GRID_SEGMENTS)
      geo.rotateX(-Math.PI / 2)
      const mat = createSlotMaterial()
      const mesh = new THREE.Mesh(geo, mat)
      mesh.visible = false
      mesh.renderOrder = 14
      mesh.frustumCulled = false
      mesh.raycast = NOOP_RAYCAST
      this.root.add(mesh)
      this.slots.push({
        mesh,
        geo,
        mat,
        active: false,
        eventId: '',
        actorId: null,
        shape: 'circle_aoe',
        tier: 'amber_directional',
        isPoisonAccent: false,
        wx: 0,
        wz: 0,
        radiusM: 2,
        innerRadiusM: 0,
        halfArcRad: Math.PI / 4,
        halfWidthM: 0.75,
        dirWx: 1,
        dirWz: 0,
        elapsedSec: 0,
        durationSec: 0.6,
        progress01: 0,
      })
    }
  }

  public spawnTelegraph(
    evt: SkillVfxEvent,
    wx: number,
    wz: number,
    groundHeightFn: (x: number, z: number) => number,
  ): BossTelegraphSlotState | null {
    if (this.disposed) return null
    const actorId = extractTelegraphActorId(evt.id)
    // Replace any stale telegraph belonging to the same actor so overlapping casts stay crisp.
    if (actorId) this.cancelForActor(actorId)

    const slot = this.acquireSlot()
    const shape = resolveTelegraphShape(evt)
    const tier = resolveTelegraphTier(evt, shape)
    const isPoisonAccent =
      evt.element === 'wood'
      && (shape === 'poison_ground_zone' || tier === 'crimson_heavy' || evt.burstKind.includes('poison'))
    const rawRadiusPx = shape === 'projectile_volley' && evt.radiusPx < 90 ? 220 : evt.radiusPx
    const radiusM = resolveTelegraphRadiusM(rawRadiusPx)
    const rawInnerM = evt.telegraphInnerRadiusPx !== undefined ? vfxPxToWorldMeters(evt.telegraphInnerRadiusPx) : 0
    const innerRadiusM = shape === 'expanding_ring'
      ? Math.max(0.45, Math.min(radiusM - 0.35, rawInnerM > 0 ? rawInnerM : radiusM * 0.48))
      : 0

    const defaultArcDeg = shape === 'thrust_line' ? 42 : shape === 'projectile_volley' ? 44 : 95
    const arcDeg = Math.max(12, Math.min(360, evt.telegraphArcAngleDeg ?? defaultArcDeg))
    const halfArcRad = (arcDeg * 0.5 * Math.PI) / 180
    const halfWidthM = resolveThrustLineHalfWidthM(rawRadiusPx, arcDeg)
    const { dirWx, dirWz } = logicalAngleToWorldDir(evt.rotationRad)
    const durationMs = evt.telegraphDurationMs ?? evt.ttlMs
    const durationSec = Math.max(0.16, durationMs * 0.001)

    slot.active = true
    slot.eventId = evt.id
    slot.actorId = actorId
    slot.shape = shape
    slot.tier = tier
    slot.isPoisonAccent = isPoisonAccent
    slot.wx = wx
    slot.wz = wz
    slot.radiusM = radiusM
    slot.innerRadiusM = innerRadiusM
    slot.halfArcRad = halfArcRad
    slot.halfWidthM = halfWidthM
    slot.dirWx = dirWx
    slot.dirWz = dirWz
    slot.elapsedSec = 0
    slot.durationSec = durationSec
    slot.progress01 = 0

    this.conformGeometry(slot, groundHeightFn)
    this.syncUniforms(slot)
    slot.mesh.position.set(wx, 0, wz)
    slot.mesh.visible = true
    return slot
  }

  public syncActiveEnemies(enemies: readonly WorldActorVisualState[]): void {
    if (this.disposed) return
    for (const slot of this.slots) {
      if (!slot.active || !slot.actorId) continue
      const enemy = enemies.find((e) => e.id === slot.actorId)
      if (!enemy || !enemy.alive || enemy.pose === 'die') {
        this.deactivateSlot(slot)
        continue
      }
      const hasTelegraph = Boolean(enemy.activeTelegraphKind) || (enemy.windupProgressPct ?? 0) > 0
      const nearNaturalFinish = slot.elapsedSec >= Math.max(0.08, slot.durationSec - 0.05)
      if (enemy.isBroken || (!hasTelegraph && slot.elapsedSec > 0.04 && !nearNaturalFinish)) {
        this.deactivateSlot(slot)
      }
    }
  }

  public cancelForActor(actorId: string): void {
    for (const slot of this.slots) {
      if (slot.active && slot.actorId === actorId) {
        this.deactivateSlot(slot)
      }
    }
  }

  public clearAll(): void {
    for (const slot of this.slots) {
      if (slot.active) this.deactivateSlot(slot)
    }
  }

  public update(dtSec: number): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec))
    for (const slot of this.slots) {
      if (!slot.active) continue
      slot.elapsedSec += dt
      slot.progress01 = Math.min(1, slot.elapsedSec / slot.durationSec)
      this.syncUniforms(slot)
      if (slot.elapsedSec >= slot.durationSec + 0.04) {
        this.deactivateSlot(slot)
      }
    }
  }

  public getActiveCount(): number {
    let count = 0
    for (const s of this.slots) if (s.active) count += 1
    return count
  }

  public getActiveSlots(): readonly BossTelegraphSlotState[] {
    return this.slots.filter((s) => s.active)
  }

  private acquireSlot(): BossTelegraphSlotState {
    const free = this.slots.find((s) => !s.active)
    if (free) return free
    let oldest = this.slots[0]!
    for (const s of this.slots) {
      if (s.elapsedSec > oldest.elapsedSec) oldest = s
    }
    return oldest
  }

  private deactivateSlot(slot: BossTelegraphSlotState): void {
    slot.active = false
    slot.actorId = null
    slot.progress01 = 0
    slot.mesh.visible = false
  }

  private conformGeometry(slot: BossTelegraphSlotState, groundHeightFn: (x: number, z: number) => number): void {
    const halfExtent = slot.radiusM + 0.16
    const posAttr = slot.geo.getAttribute('position') as THREE.BufferAttribute
    const vertsPerSide = GRID_SEGMENTS + 1
    for (let iz = 0; iz < vertsPerSide; iz += 1) {
      const vz = ((iz / GRID_SEGMENTS) * 2 - 1) * halfExtent
      for (let ix = 0; ix < vertsPerSide; ix += 1) {
        const vx = ((ix / GRID_SEGMENTS) * 2 - 1) * halfExtent
        const idx = iz * vertsPerSide + ix
        const y = groundHeightFn(slot.wx + vx, slot.wz + vz)
        posAttr.setXYZ(idx, vx, (Number.isFinite(y) ? y : 0) + GROUND_Y_LIFT_M, vz)
      }
    }
    posAttr.needsUpdate = true
    slot.geo.computeBoundingSphere()
  }

  private syncUniforms(slot: BossTelegraphSlotState): void {
    const u = slot.mat.uniforms
    u.uShape!.value = SHAPE_TO_CODE[slot.shape]
    u.uTier!.value = slot.tier === 'crimson_heavy' ? 1 : 0
    u.uPoison!.value = slot.isPoisonAccent ? 1 : 0
    u.uRadiusM!.value = slot.radiusM
    u.uInnerRadiusM!.value = slot.innerRadiusM
    u.uHalfArcRad!.value = slot.halfArcRad
    u.uHalfWidthM!.value = slot.halfWidthM
    ;(u.uDirXZ!.value as THREE.Vector2).set(slot.dirWx, slot.dirWz)
    u.uProgress!.value = slot.progress01
    u.uElapsed!.value = slot.elapsedSec
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const s of this.slots) {
      s.geo.dispose()
      s.mat.dispose()
    }
    this.slots.length = 0
    this.root.parent?.remove(this.root)
  }
}
