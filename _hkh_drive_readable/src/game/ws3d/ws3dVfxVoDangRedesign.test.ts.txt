// WS3D presentation tests for Wave 4 Vo Dang 6-skill VFX redesigns, shader ribbon craft,
// pooled Big Dipper sky swords, flat spinning expanding Bagua projectiles, attack-speed
// VFX scaling, Boss preview anim sync, and Skill preview timing fixes.

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { SkillVfxEvent, WorldActorVisualState, WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import { tokenizeWuxiaProjectionText } from '@/ui/wuxiaCalligraphyProjection'
import { Ws3dBossPreviewDriver } from './ws3dBossPreviewDriver'
import { Ws3dSkillPreviewDriver } from './ws3dSkillPreviewDriver'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { resolveOverheadWeaponSpec } from './ws3dVfxOverheadWeapon'
import { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import { Ws3dVfxVoDangSineSlashPool } from './ws3dVfxVoDangSineSlash'
import { Ws3dVfxVoDangSkySwordsPool } from './ws3dVfxVoDangSkySwords'

function mkVfxEvent(overrides: Partial<SkillVfxEvent> & { readonly id: string; readonly burstKind: string }): SkillVfxEvent {
  return {
    seq: 1,
    kind: 'skill_burst',
    vfxPackId: null,
    x: 620,
    y: 500,
    fromX: 500,
    fromY: 500,
    rotationRad: 0,
    radiusPx: 88,
    worldScale: 1,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: 'water',
    delayMs: 0,
    ttlMs: 520,
    ...overrides,
  }
}

function mkPreviewPlayer(): WorldActorVisualState {
  return {
    id: 'player',
    kind: 'player',
    templateId: 'hero',
    displayName: 'Hero',
    spritePackId: 'vo_mon_nam_ba026',
    x: 500,
    y: 500,
    facing: 'east',
    aimAngleRad: 0,
    pose: 'idle',
    hp: 2000,
    maxHp: 2000,
    mp: 400,
    maxMp: 400,
    ward: 0,
    earthArmor: 0,
    alive: true,
    isResting: false,
    isMoving: false,
    moveSpeedPxPerSec: 0,
    isSelectedTarget: false,
    hitFlashRemainingMs: 0,
    element: 'physical',
    activeSeals: [],
  }
}

describe('Wave 4 WS3D Vo Dang redesigns & Part B preview/AS sync', () => {
  it('A1: Ws3dVfxVoDangSineSlashPool follows ws3d-vfx-shader-craft and transitions draw -> sine wave -> exact snap flash -> dissolve', () => {
    const pool = new Ws3dVfxVoDangSineSlashPool()
    const firstMesh = pool.root.children[0] as THREE.Mesh
    const mat = firstMesh.material as THREE.ShaderMaterial
    const posAttr = firstMesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const distAttr = firstMesh.geometry.getAttribute('aDistM') as THREE.BufferAttribute

    expect(posAttr.usage).toBe(THREE.DynamicDrawUsage)
    expect(distAttr).toBeDefined()
    expect(mat.toneMapped).toBe(false)
    expect(mat.blending).toBe(THREE.NormalBlending)
    expect(mat.uniforms.uHalfWidthM!.value as number).toBeLessThanOrEqual(0.085)
    expect(mat.uniforms.uHalfWidthM!.value as number).toBeCloseTo(0.072, 3)
    expect(mat.fragmentShader).toContain('fwidth(')
    expect(mat.fragmentShader).not.toContain('tonemapping_fragment')
    expect(mat.fragmentShader).not.toContain('colorspace_fragment')

    pool.spawn({
      startWx: 0, startY: 1, startWz: 0,
      endWx: 2.4, endY: 1, endWz: 0,
      snapSec: 0.333, attackSpeedScale: 1.0, flipSign: 1,
    })
    expect(pool.getActiveCount()).toBe(1)

    pool.update(0.05)
    expect(mat.uniforms.uDrawHead!.value as number).toBeGreaterThan(0.15)
    expect(mat.uniforms.uDrawHead!.value as number).toBeLessThan(0.95)
    expect(mat.uniforms.uSnapTighten!.value as number).toBe(0)

    pool.update(0.09)
    pool.update(0.08)
    expect(mat.uniforms.uDrawHead!.value as number).toBe(1)
    let maxDevY = 0
    for (let i = 0; i < posAttr.count; i += 1) {
      maxDevY = Math.max(maxDevY, Math.abs(posAttr.getY(i) - 1))
    }
    expect(maxDevY).toBeGreaterThan(0.08)

    pool.update(0.07)
    pool.update(0.07)
    expect(mat.uniforms.uHdrCore!.value as number).toBeCloseTo(1.85, 2)
    expect(mat.uniforms.uSnapTighten!.value as number).toBe(1)
    let maxDevAfterSnap = 0
    for (let i = 0; i < posAttr.count; i += 1) {
      maxDevAfterSnap = Math.max(maxDevAfterSnap, Math.abs(posAttr.getY(i) - 1))
    }
    expect(maxDevAfterSnap).toBeLessThan(0.01)

    for (let i = 0; i < 6; i += 1) pool.update(0.05)
    expect(pool.getActiveCount()).toBe(0)
    pool.dispose()

    // Verify controller spawns varied non-repeating random slant angles [-1.05, +1.05] in camera plane bisecting target.
    const vfxLayer = new Ws3dVfxLayer(null)
    const vdCtrl = vfxLayer.getVoDangPixelVfxController()
    const sineSlots = (vdCtrl.getSineSlashPool() as unknown as {
      slots: { active: boolean; startX: number; startY: number; startZ: number; endX: number; endY: number; endZ: number; perpX: number; perpY: number; perpZ: number }[]
    }).slots
    const slantAngles: number[] = []
    for (let k = 0; k < 6; k += 1) {
      vfxLayer.enqueueEvents([mkVfxEvent({ id: `nn_rand_${k}`, burstKind: 'vd_than_mon_slash', fromX: 500, fromY: 500, x: 580, y: 500, rotationRad: 0 })])
      vfxLayer.update(0.01, 500, 500, 0)
      const latest = sineSlots.find((s) => s.active)
      expect(latest).toBeDefined()
      const dx = latest!.endX - latest!.startX
      const dy = latest!.endY - latest!.startY
      const dz = latest!.endZ - latest!.startZ
      const ang = Math.atan2(dy, Math.hypot(dx, dz))
      expect(Math.abs(ang)).toBeLessThanOrEqual(1.06)
      // Facing East (camYaw=0) must never collapse edge-on: broad screen-X span and zero perpZ.
      expect(Math.abs(dx)).toBeGreaterThanOrEqual(1.1)
      expect(Math.abs(latest!.perpZ)).toBeLessThan(0.01)
      expect(Math.hypot(latest!.perpX, latest!.perpY, latest!.perpZ)).toBeCloseTo(1.0, 3)
      // Midpoint strictly bisects target position at waist/chest height (~1.12m above ground).
      expect((latest!.startY + latest!.endY) * 0.5).toBeCloseTo(1.12, 2)
      slantAngles.push(ang)
      for (let u = 0; u < 14; u += 1) vfxLayer.update(0.05, 500, 500, 0)
    }
    const distinctAngles = new Set(slantAngles.map((a) => a.toFixed(3)))
    expect(distinctAngles.size).toBeGreaterThanOrEqual(4)
    for (let k = 1; k < slantAngles.length; k += 1) {
      expect(Math.abs(slantAngles[k]! - slantAngles[k - 1]!)).toBeGreaterThanOrEqual(0.419)
    }
    vfxLayer.dispose()
  })

  it('A1 display projection & Vo Y stamp: guards "Nhieu Nhu Chi Kiem" from mis-badging "Nhu" and labels stamp "Nhieu Nhu"', () => {
    const segs = tokenizeWuxiaProjectionText('Nhi\u1ec5u Nhu Ch\u1ec9 Ki\u1ebfm')
    expect(segs.some((s) => s.type === 'word' && s.key === 'rou')).toBe(false)
    const segsPhap = tokenizeWuxiaProjectionText('Nhi\u1ec5u Nhu Ch\u1ec9 Ki\u1ebfm Ph\u00e1p')
    expect(segsPhap.some((s) => s.type === 'word' && (s.key === 'rou' || s.key === 'kiem'))).toBe(false)
    const standalone = tokenizeWuxiaProjectionText('S\u00e1t th\u01b0\u01a1ng h\u1ec7 Nhu')
    expect(standalone.some((s) => s.type === 'word' && s.key === 'rou')).toBe(true)

    const stamp = resolveOverheadWeaponSpec(mkVfxEvent({ id: 'nn_1', burstKind: 'vd_than_mon_slash' }), 'sword')
    expect(stamp).not.toBeNull()
    expect(stamp!.fxId).toBe('combat/voy-stamp-than-mon')
    expect(stamp!.label).toBe('Nhi\u1ec5u Nhu')
  })

  it('A2..A6: renders Mien translucent Taiji, single flat Bat Quai ring, Big Dipper sky swords, flat spinning Bagua cone, and 2-phase Thai Cuc Quyen', () => {
    const vfx = new Ws3dVfxLayer(null)
    const vdCtrl = vfx.getVoDangPixelVfxController()

    // A2: Mien Chuong clean cast + subtle translucent Taiji imprint strictly on vd_mien_taiji_imprint_hit (opacity 0.72, hdr 0.92).
    vfx.enqueueEvents([mkVfxEvent({ id: 'mien_cast', burstKind: 'vd_quyen_mien_palm' })])
    vfx.update(0.04, 500, 500, 0)
    expect(vdCtrl.getFlipbookPool().getActiveSlots().filter((s) => s.fxId === 'combat/vd-quyen-mien-palm')).toHaveLength(0)
    vfx.enqueueEvents([mkVfxEvent({ id: 'mien_hit', burstKind: 'vd_mien_taiji_imprint_hit' })])
    vfx.update(0.04, 500, 500, 0)
    const mienSlot = vdCtrl.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/vd-quyen-mien-palm')
    expect(mienSlot).toBeDefined()
    expect(mienSlot!.opacity).toBeCloseTo(0.72, 2)
    expect(mienSlot!.hdr).toBeCloseTo(0.92, 2)

    for (let i = 0; i < 12; i += 1) vfx.update(0.06, 500, 500, 0)

    // A3: Bat Quai Du Than Chuong spawns strictly ONE flat-ground ring and NEVER dispatches retired upright vd-bat-quai-yinyang-flash!
    vfx.enqueueEvents([mkVfxEvent({ id: 'bq_yin', burstKind: 'vd_quyen_bat_quai_yin' })])
    vfx.update(0.04, 500, 500, 0)
    const bqActive = vdCtrl.getFlipbookPool().getActiveSlots()
    expect(bqActive).toHaveLength(1)
    expect(bqActive[0]!.fxId).toBe('combat/vd-quyen-bat-quai-yin')
    expect(bqActive[0]!.orientation).toBe('ground_flat')
    vfx.enqueueEvents([mkVfxEvent({ id: 'bq_det', burstKind: 'vd_bat_quai_yinyang_burst' })])
    vfx.update(0.04, 500, 500, 0)
    expect(vdCtrl.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/vd-bat-quai-yinyang-flash')).toBe(false)
    expect(vdCtrl.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/vd-bat-quai-yinyang-burst' && s.orientation === 'ground_flat')).toBe(true)

    for (let i = 0; i < 14; i += 1) vfx.update(0.06, 500, 500, 0)

    // A4: Thinner B&W Yin-Yang sky beams with ZERO shadow/Big Dipper ground lines + landing-only Bagua (1.75m regular, ~2.4m 7th beam).
    const fb = new Ws3dVfxPixelFlipbookPool(null)
    const skyPool = new Ws3dVfxVoDangSkySwordsPool(fb, new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1))
    expect(skyPool.root.children.filter((c) => c.renderOrder === 17)).toHaveLength(0)
    expect(skyPool.root.children.filter((c) => c.renderOrder === 16)).toHaveLength(0)
    const beamMesh = skyPool.root.children.find((c) => c.renderOrder === 24) as THREE.Mesh
    const beamMat = beamMesh.material as THREE.ShaderMaterial
    expect(beamMat.toneMapped).toBe(false)
    expect(beamMat.fragmentShader).toContain('fwidth(')
    expect(beamMat.fragmentShader).toContain('mix(0.18, 0.10, vUv.y)')
    expect(beamMat.fragmentShader).toContain('mix(0.32, 0.22, vUv.y)')
    expect(beamMat.fragmentShader).not.toContain('uMap')
    expect(beamMat.fragmentShader).not.toContain('tonemapping_fragment')
    for (let i = 0; i < 7; i += 1) {
      skyPool.spawnSword({
        wx: 10 + (i - 3) * 0.18, groundY: 0, wz: 5 + ((i % 3) - 1) * 0.18,
        anchorWx: 10, anchorWz: 5, starIndex: i, flightSec: 0.28, attackSpeedScale: 1,
      })
    }
    expect(skyPool.getActiveCount()).toBe(7)
    skyPool.update(0.18, 0)
    expect(beamMesh.scale.x).toBeLessThanOrEqual(0.41)
    skyPool.dispose()
    fb.dispose()

    vfx.enqueueEvents([mkVfxEvent({ id: 'cv_hit_1', burstKind: 'vd_cv_sky_sword_impact', radiusPx: 50, worldScale: 1.0 })])
    vfx.update(0.04, 500, 500, 0)
    const cvGroundHit = vdCtrl.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/vd-cv-sword-hit')
    expect(cvGroundHit).toBeDefined()
    expect(cvGroundHit!.orientation).toBe('ground_flat')
    expect(cvGroundHit!.widthM).toBeCloseTo(1.75, 2)

    for (let i = 0; i < 12; i += 1) vfx.update(0.06, 500, 500, 0)

    vfx.enqueueEvents([mkVfxEvent({ id: 'cv_hit_7', burstKind: 'vd_cv_sky_sword_impact', radiusPx: 50, worldScale: 1.38 })])
    vfx.update(0.04, 500, 500, 0)
    const cv7Hit = vdCtrl.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/vd-cv-sword-hit')
    expect(cv7Hit).toBeDefined()
    expect(cv7Hit!.widthM).toBeGreaterThan(2.3)

    for (let i = 0; i < 12; i += 1) vfx.update(0.06, 500, 500, 0)

    // A5: Thai Cuc Kiem counter-rotating outer Cuu Cung (-5.2 rad/s) + inner Taiji (+6.8 rad/s) and ZERO vertical Bagua hit billboard!
    const projSmall: WorldProjectileVisualState = {
      projectileId: 'tck_p1', ownerId: 'player', skillId: 'vo_dang_thai_cuc_kiem',
      x: 540, y: 500, vx: 340, vy: 0, rotationRad: 0, radiusPx: 26, element: 'earth',
    }
    vfx.update(0.05, 500, 500, 0, { activeProjectiles: [projSmall] })
    const pSlot1 = vdCtrl.getProjectilePool().getActiveSlots().find((s) => s.projId === 'tck_p1')!
    expect(pSlot1.groundFlat).toBe(true)
    expect(pSlot1.fxId).toBe('combat/vd-thai-cuc-kiem-cuucung-outer')
    expect(pSlot1.spinSpeedRadPerSec).toBeCloseTo(-5.2, 2)
    expect(pSlot1.secondaryLayer?.fxId).toBe('combat/vd-thai-cuc-kiem-taiji-inner')
    expect(pSlot1.secondaryLayer?.spinSpeedRadPerSec).toBeCloseTo(6.8, 2)
    expect(pSlot1.secondaryMesh.visible).toBe(true)
    const wSmall = pSlot1.lengthM

    vfx.update(0.10, 500, 500, 0, { activeProjectiles: [{ ...projSmall, x: 640, radiusPx: 92 }] })
    expect(pSlot1.lengthM).toBeGreaterThan(wSmall * 3)
    expect(pSlot1.mesh.rotation.y).toBeLessThan(0)
    expect(pSlot1.secondaryMesh.rotation.y).toBeGreaterThan(0)
    expect(pSlot1.secondaryMesh.scale.x).toBeCloseTo(pSlot1.lengthM * 0.62, 3)

    vfx.enqueueEvents([mkVfxEvent({ id: 'tck_hit', burstKind: 'vd_thai_cuc_kiem_bagua_hit' })])
    vfx.update(0.04, 500, 500, 0)
    expect(vdCtrl.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/vd-thai-cuc-kiem-bagua-hit')).toBe(false)

    for (let i = 0; i < 12; i += 1) vfx.update(0.06, 500, 500, 0)

    // A6: Thai Cuc Quyen Phase 1 spawns vd-tcq-vortex-gather; Phase 2 spawns 3 rising horizontal Taiji rings (LOW -> MID -> HIGH) with ZERO vd-thai-cuc-quyen-vortex billboard!
    vfx.enqueueEvents([mkVfxEvent({ id: 'tcq_p1', burstKind: 'vd_quyen_thai_cuc_palm', contactDelayMs: 375 })])
    vfx.update(0.04, 500, 500, 0)
    expect(vdCtrl.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/vd-tcq-vortex-gather' && s.orientation === 'ground_flat')).toBe(true)

    vfx.enqueueEvents([
      mkVfxEvent({ id: 'tcq_t1', burstKind: 'vd_thai_cuc_quyen_tier_1' }),
      mkVfxEvent({ id: 'tcq_t2', burstKind: 'vd_thai_cuc_quyen_tier_2' }),
      mkVfxEvent({ id: 'tcq_t3', burstKind: 'vd_thai_cuc_quyen_tier_3' }),
    ])
    vfx.update(0.04, 500, 500, 0)
    const tcqSlots = vdCtrl.getFlipbookPool().getActiveSlots()
    const tcqRings = tcqSlots.filter((s) => s.fxId === 'combat/vd-thai-cuc-quyen-ground' && s.orientation === 'ground_flat')
    expect(tcqRings).toHaveLength(3)
    expect(tcqSlots.some((s) => s.fxId === 'combat/vd-thai-cuc-quyen-vortex')).toBe(false)
    const sortedByY = [...tcqRings].sort((a, b) => a.wy - b.wy)
    expect(sortedByY[1]!.wy - sortedByY[0]!.wy).toBeGreaterThan(0.45)
    expect(sortedByY[2]!.wy - sortedByY[1]!.wy).toBeGreaterThan(0.45)
    expect(sortedByY[0]!.widthM).toBeLessThan(sortedByY[1]!.widthM)
    expect(sortedByY[1]!.widthM).toBeLessThan(sortedByY[2]!.widthM)

    vfx.dispose()
  })

  it('Part B: forwards playerAttackSpeed into VFX controllers, syncs BossPreviewDriver animTimeScale & activeAnimSeq, and fixes SkillPreviewDriver timings', () => {
    // 1) Player attack speed forwarding shortens VFX ttl cleanly at 1.8x AS.
    const vfxFast = new Ws3dVfxLayer(null)
    vfxFast.setPlayerAttackSpeed(1.8)
    vfxFast.enqueueEvents([mkVfxEvent({ id: 'bq_fast', burstKind: 'vd_quyen_bat_quai_yin' })])
    vfxFast.update(0.02, 500, 500, 0)
    const fastSlot = vfxFast.getVoDangPixelVfxController().getFlipbookPool().getActiveSlots()[0]!
    expect(fastSlot.ttlSec).toBeLessThan(0.32)
    vfxFast.dispose()

    // 2) BossPreviewDriver uses resolveEnemyAnimSyncPlan, bumps activeAnimSeq, emits animTimeScale, and holds pose='attack' through recovery.
    const bossDriver = new Ws3dBossPreviewDriver()
    const player = mkPreviewPlayer()
    bossDriver.trigger('poison_ground_zone', player)
    const s0 = bossDriver.step(0.05, player)
    expect(s0.active).toBe(true)
    const boss0 = s0.previewEnemies[0]!
    expect(boss0.animTimeScale).toBeGreaterThan(1)
    expect(boss0.activeAnimSeq).toBe(1)
    expect(boss0.pose).toBe('attack')
    expect(boss0.windupProgressPct).toBeGreaterThan(0)

    bossDriver.trigger('poison_ground_zone', player)
    const s1 = bossDriver.step(0.05, player)
    expect(s1.previewEnemies[0]!.activeAnimSeq).toBe(2)

    let sawBurst = false
    for (let i = 0; i < 24; i += 1) {
      const st = bossDriver.step(0.05, player)
      if (st.events.length > 0) {
        sawBurst = true
        expect(st.previewEnemies[0]!.pose).toBe('attack')
        break
      }
    }
    expect(sawBurst).toBe(true)

    // 3) SkillPreviewDriver previews 7 scattered Chan Vo beams (1.38x 7th impact, zero vd_that_tinh_lien_chau),
    //    expanding Thai Cuc Kiem -> Chan Vo arrival sky beam, and 2-phase Thai Cuc Quyen.
    const skillDriver = new Ws3dSkillPreviewDriver()
    skillDriver.trigger('vd_chan_vo_that_tiet_kiem', 'auto', player, 0)
    const cvEvs: SkillVfxEvent[] = []
    for (let i = 0; i < 30; i += 1) {
      cvEvs.push(...skillDriver.step(0.05, player).events)
    }
    const cvPrevImpacts = cvEvs.filter((e) => e.burstKind === 'vd_cv_sky_sword_impact')
    expect(cvEvs.filter((e) => e.burstKind === 'vd_cv_sky_sword_drop')).toHaveLength(7)
    expect(cvPrevImpacts).toHaveLength(7)
    expect(cvPrevImpacts[6]!.worldScale).toBeCloseTo(1.38, 3)
    expect(cvEvs.some((e) => e.burstKind === 'vd_that_tinh_lien_chau')).toBe(false)

    skillDriver.trigger('vo_dang_thai_cuc_kiem', 'auto', player, 0)
    const tckRadii: number[] = []
    const tckPrevEvs: SkillVfxEvent[] = []
    for (let i = 0; i < 24; i += 1) {
      const res = skillDriver.step(0.05, player)
      if (res.projectiles[0]) tckRadii.push(res.projectiles[0].radiusPx)
      tckPrevEvs.push(...res.events)
    }
    expect(tckRadii.length).toBeGreaterThanOrEqual(4)
    expect(tckRadii[tckRadii.length - 1]!).toBeGreaterThan(tckRadii[0]! + 25)
    expect(tckPrevEvs.filter((e) => e.burstKind === 'vd_cv_sky_sword_drop')).toHaveLength(1)
    expect(tckPrevEvs.filter((e) => e.burstKind === 'vd_cv_sky_sword_impact')).toHaveLength(1)
    expect(tckPrevEvs.some((e) => e.burstKind === 'vd_thai_cuc_kiem_bagua_hit')).toBe(false)

    skillDriver.trigger('vo_dang_thai_cuc_quyen', 'auto', player, 0)
    const tcqEvs: SkillVfxEvent[] = []
    for (let i = 0; i < 20; i += 1) {
      tcqEvs.push(...skillDriver.step(0.05, player).events)
    }
    expect(tcqEvs.some((e) => e.burstKind === 'vd_quyen_thai_cuc_palm')).toBe(true)
    expect(tcqEvs.some((e) => e.burstKind === 'vd_thai_cuc_quyen_tier_1')).toBe(true)
    expect(tcqEvs.some((e) => e.burstKind === 'vd_thai_cuc_quyen_tier_2')).toBe(true)
    expect(tcqEvs.some((e) => e.burstKind === 'vd_thai_cuc_quyen_tier_3')).toBe(true)

    // skill_only & climax previews on Thai Cuc Quyen keep all 3 rising tiers consistent (never dropping Tier 1).
    skillDriver.trigger('vo_dang_thai_cuc_quyen', 'skill_only', player, 0)
    const tcqSkillOnlyEvs: SkillVfxEvent[] = []
    for (let i = 0; i < 20; i += 1) tcqSkillOnlyEvs.push(...skillDriver.step(0.05, player).events)
    expect(tcqSkillOnlyEvs.some((e) => e.burstKind === 'vd_thai_cuc_quyen_tier_1')).toBe(true)
    expect(tcqSkillOnlyEvs.some((e) => e.burstKind === 'vd_thai_cuc_quyen_tier_2')).toBe(true)
    expect(tcqSkillOnlyEvs.some((e) => e.burstKind === 'vd_thai_cuc_quyen_tier_3')).toBe(true)

    skillDriver.trigger('vo_dang_thai_cuc_quyen', 'climax', player, 0)
    const tcqClimaxEvs: SkillVfxEvent[] = []
    for (let i = 0; i < 24; i += 1) tcqClimaxEvs.push(...skillDriver.step(0.05, player).events)
    const tcqClimaxFinal = tcqClimaxEvs.find((e) => e.burstKind === 'vd_thai_cuc_quyen_climax')
    expect(tcqClimaxFinal).toBeDefined()
    expect(resolveOverheadWeaponSpec(tcqClimaxFinal!, 'fist')?.fxId).toBe('combat/voy-stamp-climax-thai-cuc-quyen')
  })

  it('regressions: valid GLSL smoothstep ordering, non-contaminating overlapping Big Dipper casts, Boss preview idle reset, telegraph peak hold, and full VFX AS scaling', () => {
    // 1) Strict GLSL ES 3.00 smoothstep(edge0 < edge1) invariants in new shaders.
    const sinePool = new Ws3dVfxVoDangSineSlashPool()
    const sineMat = (sinePool.root.children[0] as THREE.Mesh).material as THREE.ShaderMaterial
    expect(sineMat.vertexShader).not.toContain('smoothstep(min(1.0')
    sinePool.dispose()

    const fb = new Ws3dVfxPixelFlipbookPool(null)
    const skyPool = new Ws3dVfxVoDangSkySwordsPool(fb, new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1))
    const beamMat = (skyPool.root.children.find((c) => c.renderOrder === 24) as THREE.Mesh).material as THREE.ShaderMaterial
    expect(beamMat.fragmentShader).not.toContain('smoothstep(1.0, 0.94')
    expect(skyPool.root.children.filter((c) => c.renderOrder === 16 || c.renderOrder === 17)).toHaveLength(0)

    // 2) Overlapping back-to-back sky beam casts run cleanly across all 14 pooled slots without edge/shadow clutter.
    for (let i = 0; i < 7; i += 1) {
      skyPool.spawnSword({ wx: 10 + i * 0.12, groundY: 0, wz: 5, anchorWx: 10, anchorWz: 5, starIndex: i, flightSec: 0.28, attackSpeedScale: 1 })
    }
    for (let i = 0; i < 7; i += 1) {
      skyPool.spawnSword({ wx: 10 + i * 0.12, groundY: 0.5, wz: 5.2, anchorWx: 10, anchorWz: 5, starIndex: i, flightSec: 0.28, attackSpeedScale: 1 })
    }
    expect(skyPool.getActiveCount()).toBe(14)
    skyPool.dispose()
    fb.dispose()

    // 3) BossPreviewDriver clears activeAnimClip when pose returns to idle after recovery.
    const bossDriver = new Ws3dBossPreviewDriver()
    const player = mkPreviewPlayer()
    bossDriver.trigger('circle_aoe', player)
    let sawIdleAfterAttack = false
    for (let i = 0; i < 45; i += 1) {
      const step = bossDriver.step(0.05, player)
      const b = step.previewEnemies[0]
      if (b && b.pose === 'idle') {
        sawIdleAfterAttack = true
        expect(b.activeAnimClip).toBeUndefined()
        break
      }
    }
    expect(sawIdleAfterAttack).toBe(true)

    // 4) BossTelegraph preserves 100%-full peak ring flash on natural windup finish, but cancels immediately on break/early interrupt.
    const vfx = new Ws3dVfxLayer(null)
    const teleMgr = vfx.getBossTelegraphManager()
    const teleEvt = mkVfxEvent({
      id: 'tele_sk_boss_sync_1_1',
      kind: 'telegraph',
      burstKind: 'enemy_telegraph_crimson',
      activeTelegraphKind: 'crimson_heavy',
      telegraphShape: 'circle_aoe',
      telegraphDurationMs: 1000,
    })
    const clearedBoss: WorldActorVisualState = {
      ...mkPreviewPlayer(), id: 'boss_sync_1', kind: 'enemy', tier: 'boss', pose: 'attack', isBroken: false,
    }
    teleMgr.spawnTelegraph(teleEvt, 0, 0, () => 0)
    for (let i = 0; i < 3; i += 1) teleMgr.update(0.08)
    teleMgr.syncActiveEnemies([clearedBoss])
    expect(teleMgr.getActiveCount()).toBe(0)

    teleMgr.spawnTelegraph(teleEvt, 0, 0, () => 0)
    for (let i = 0; i < 20; i += 1) teleMgr.update(0.05)
    teleMgr.syncActiveEnemies([clearedBoss])
    expect(teleMgr.getActiveCount()).toBe(1)
    expect(teleMgr.getActiveSlots()[0]!.progress01).toBe(1)
    teleMgr.syncActiveEnemies([{ ...clearedBoss, isBroken: true }])
    expect(teleMgr.getActiveCount()).toBe(0)

    // 5) setPlayerAttackSpeed scales BasicSix, GiangHo, and ThieuLam VFX and resets cleanly to 1.0 on null.
    vfx.setPlayerAttackSpeed(1.8)
    vfx.enqueueEvents([
      mkVfxEvent({ id: 'as_basic_kiem', burstKind: 'basic_kiem_crescent' }),
      mkVfxEvent({ id: 'as_gh_tm', burstKind: 'gh_toai_mach_burst' }),
      mkVfxEvent({ id: 'as_tl_vd', burstKind: 'tl_staff_vi_da' }),
    ])
    vfx.update(0.01, 500, 500, 0)
    const basicSlash = vfx.getBasicAndAgileVfxController().getBasicSixController().getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/sword-slash')
    const ghBurst = vfx.getGiangHoVfxController().getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/gh-toai-mach-burst')
    const tlSlam = vfx.getThieuLamVfxController().getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/tl-staff-vi-da')
    expect(basicSlash!.ttlSec).toBeLessThan(0.32)
    expect(ghBurst!.ttlSec).toBeLessThan(0.38)
    expect(tlSlam!.ttlSec).toBeLessThan(0.35)

    for (let i = 0; i < 16; i += 1) vfx.update(0.06, 500, 500, 0)
    vfx.setPlayerAttackSpeed(null)
    vfx.enqueueEvents([mkVfxEvent({ id: 'as_reset_kiem', burstKind: 'basic_kiem_crescent' })])
    vfx.update(0.01, 500, 500, 0)
    const resetSlash = vfx.getBasicAndAgileVfxController().getBasicSixController().getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/sword-slash')
    expect(resetSlash!.ttlSec).toBeCloseTo(0.46, 2)
    vfx.dispose()
  })
})
