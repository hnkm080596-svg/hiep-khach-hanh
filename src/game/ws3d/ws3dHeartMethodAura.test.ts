import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import vfxManifest from '../../../public/assets/ws3d/vfx/manifest.json'
import { HEART_METHOD_SCROLLS_V3 } from '@/data/xinfa/xinfaCatalogV3'
import { Ws3dAssetCache } from './ws3dAssets'
import { syncLiveTunerPreviewDrivers, Ws3dBossPreviewDriver } from './ws3dBossPreviewDriver'
import { Ws3dHeartMethodAuraController } from './ws3dHeartMethodAura'
import {
  HEART_METHOD_AURA_ORDERED_IDS,
  HEART_METHOD_AURA_SPECS,
  resolveEffectiveHeartMethodAura,
  resolveHeartMethodAuraSpec,
  resolveWs3dHeartAndLangBaState,
} from './ws3dHeartMethodAuraSpecs'
import { createHeroAgileMotionState, triggerLangBaMicroSidestep } from './ws3dHeroAgileMotion'
import { DEFAULT_WS3D_LIVE_TUNER_OVERRIDES } from './ws3dLivingWorldTypes'
import { RIG2D_WORLD_ELEV_RAD, smoothHeroMortalIdleFrameIndex } from './ws3dRig2dMath'
import { Ws3dSkillPreviewDriver } from './ws3dSkillPreviewDriver'
import { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dVfxLayer } from './ws3dVfxLayer'

describe('ws3dHeartMethodAura', () => {
  it('covers and activates all 15 bespoke-designed canonical heart_method scrolls (T1..T5, archetypes 0..14)', () => {
    const manifest = vfxManifest as { readonly textures: readonly { readonly id: string }[] }
    const validTexIds = new Set(manifest.textures.map((t) => t.id))
    const seenFlowPaths = new Set<string>()
    const seenArchetypes = new Set<number>()

    for (const scroll of HEART_METHOD_SCROLLS_V3) {
      const spec = resolveHeartMethodAuraSpec(scroll.scrollId)
      expect(spec, `Missing aura spec for ${scroll.scrollId}`).not.toBeNull()
      expect(spec?.designed, `Expected ${scroll.scrollId} to be designed`).toBe(true)
      expect(spec?.tier).toBe(scroll.tier)
      expect(spec?.auraFlowTexPath).toMatch(/^assets\/hd2d\/auras\/aura_[a-z0-9_]+\.webp$/)
      seenFlowPaths.add(spec!.auraFlowTexPath)
      seenArchetypes.add(spec!.shroudArchetype)
      if (spec?.outerTex) expect(validTexIds.has(spec.outerTex)).toBe(true)
      if (spec?.innerTex) expect(validTexIds.has(spec.innerTex)).toBe(true)
      if (spec?.wallTex) expect(validTexIds.has(spec.wallTex)).toBe(true)
      if (spec?.moteTex) expect(validTexIds.has(spec.moteTex)).toBe(true)
    }

    expect(Object.keys(HEART_METHOD_AURA_SPECS)).toHaveLength(17)
    expect(HEART_METHOD_AURA_ORDERED_IDS).toHaveLength(17)
    expect(seenFlowPaths.size).toBe(17)
    expect(Array.from(seenArchetypes).sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17,
    ])
    const designedIds = Object.values(HEART_METHOD_AURA_SPECS).filter((s) => s.designed).map((s) => s.scrollId)
    expect(designedIds).toHaveLength(17)
    expect(resolveHeartMethodAuraSpec('thieu_lam_la_han_phuc_ma_cong')?.scrollId).toBe('thieu_lam_thien_tong_van_thu')
    expect(resolveHeartMethodAuraSpec('nga_mi_cuu_duong_cong')).toMatchObject({
      scrollId: 'nga_mi_cuu_duong_cong',
      shroudArchetype: 15,
      designed: true,
    })

    const thaiCuc = resolveHeartMethodAuraSpec('vo_dang_thai_cuc_than_cong')!
    expect(thaiCuc.monochrome).toBe(true)
    expect(thaiCuc.inkHex).toBe(0x050608)
    expect(thaiCuc.accentHex).toBe(0xf4f6fa)
    expect(thaiCuc.reactiveHex).toBe(0xffffff)

    const bacMinh = resolveHeartMethodAuraSpec('giang_ho_bac_minh_than_cong')!
    expect(bacMinh.tier).toBe(5)
    expect(bacMinh.outerRadiusM).toBe(1.56)
    expect(bacMinh.innerOpacityRatio).toBe(0)
    expect(bacMinh.monochrome).toBe(true)
    expect(bacMinh.fusionAuraFlowTexPath).toBe('assets/hd2d/auras/aura_giang_ho_bac_minh_fusion.webp')
  })

  it('renders bespoke pixel-plume auras for all 15 scrolls with zero equip flare and strict night-lantern exclusion', () => {
    const bank = new Ws3dVfxAssetBank(null)
    const ctrl = new Ws3dHeartMethodAuraController(bank)

    // Clean-slate invariant: ONLY 1 single sprite-clinging quad mesh (zero 3D wall/dome/ribbons/motes).
    expect(ctrl.root.children).toHaveLength(1)
    const mat = ctrl.getSpriteAuraMaterial()
    expect(mat.toneMapped).toBe(false)
    expect(mat.depthWrite).toBe(false)
    expect(mat.blending).toBe(THREE.CustomBlending)
    expect(mat.blendSrc).toBe(THREE.OneFactor)
    expect(mat.blendDst).toBe(THREE.OneMinusSrcAlphaFactor)
    expect(mat.fragmentShader).not.toContain('#include <tonemapping_fragment>')
    expect(mat.fragmentShader).not.toContain('#include <colorspace_fragment>')
    expect(mat.fragmentShader).not.toContain('isEdge1')
    expect(mat.fragmentShader).toContain('sampleHeroBodyAlpha')
    expect(mat.fragmentShader).toContain('plumeEmit')
    expect(mat.fragmentShader).toContain('evalArchetypeMotes')
    expect(mat.fragmentShader).toContain('evalBespokeOuterArchetype')
    expect(mat.fragmentShader).toContain('lateralGuard')
    // Ensure NOSTRA-faithful bespoke envelopes, shared Cuu Duong fire, clean Kim Chung SDF dome, Astral downward shaft, and smooth Bac Minh spiral:
    for (const token of [
      'uPropSide',
      'localSubPx',
      'evalCuuDuongBlazingFire',
      'innerBellQi',
      'frostPlume',
      'slashEdge',
      'marbledField',
      'confluence',
      'yangPol',
      'softColumn',
      'downShimmer',
      'starRim',
      'lotusMandala',
      'dharmaRibbon',
      'spiralArm',
    ]) {
      expect(mat.fragmentShader).toContain(token)
    }
    for (const banned of ['finialRim', 'swordFilament', 'silverTendril', 'goldArc', 'astralSculpt', 'bellHalfW']) {
      expect(mat.fragmentShader).not.toContain(banned)
    }

    const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat)
    ctrl.update({
      dtSec: 0.35,
      heroWx: 10,
      heroY: 1.2,
      heroWz: -4,
      camYawRad: 0.4,
      aura: { scrollId: 'co_ban_noi_cong', tier: 1, reactiveIntensity01: 0.25, reactivePulseSeq: 1, stackRatio01: 0 },
      inCombat: false,
      isResting: true,
      alive: true,
      vanished: false,
      heroSilhouetteBounds: {
        bottomY: 0,
        topY: 1.48,
        widthM: 0.78,
        spriteFrame: {
          texture: dummyTex,
          atlasWidthPx: 2048,
          atlasHeightPx: 2048,
          u0: 0.125,
          v0: 0.25,
          u1: 0.15625,
          v1: 0.296875,
          x0: -0.39,
          y0: 0,
          x1: 0.39,
          y1: 1.48,
          texelM: 0.0318,
          worldX: 10.02,
          worldY: 1.22,
          worldZ: -3.98,
          rotX: -RIG2D_WORLD_ELEV_RAD,
          rotY: 0.4,
        },
      },
    })

    expect(ctrl.isActive()).toBe(true)
    expect(ctrl.getLastGroundDiameterM()).toBe(0)
    expect(ctrl.getStats()).toMatchObject({
      activeScrollId: 'co_ban_noi_cong',
      tier: 1,
      archetype: 0,
      spriteBound: true,
    })
    expect(ctrl.root.position.x).toBeCloseTo(10.02, 3)
    expect(ctrl.root.position.y).toBeCloseTo(1.22, 3)
    expect(ctrl.root.position.z).toBeCloseTo(-3.98, 3)
    expect(mat.uniforms.uHasSprite!.value).toBe(1)
    expect(mat.uniforms.uPropSide!.value).toBe(0)
    expect(mat.uniforms.uPulse01!.value).toBe(0)
    expect((mat.uniforms.uCellBounds!.value as THREE.Vector4).x).toBeCloseTo(0.125, 4)

    // Verify Scroll #2 (Shaolin T2 Thien Tong Van Thu) during asymmetric night lantern_idle frame (x0=-0.456, x1=+0.957):
    // Spine UV locks strictly to localX=0 and lateral quad width clamps around hero body instead of stretching over lantern!
    ctrl.update({
      dtSec: 0.35,
      heroWx: 10,
      heroY: 1.2,
      heroWz: -4,
      camYawRad: 0.4,
      aura: { scrollId: 'thieu_lam_thien_tong_van_thu', tier: 2, reactiveIntensity01: 0.2, reactivePulseSeq: 1, stackRatio01: 0 },
      inCombat: false,
      isResting: false,
      alive: true,
      vanished: false,
      heroSilhouetteBounds: {
        bottomY: 0,
        topY: 1.504,
        widthM: 1.413,
        spriteFrame: {
          texture: dummyTex,
          atlasWidthPx: 1024,
          atlasHeightPx: 1144,
          u0: 0.893555,
          v0: 0.282343,
          u1: 0.922852,
          v1: 0.312937,
          x0: -0.456,
          y0: 0,
          x1: 0.957,
          y1: 1.504,
          texelM: 0.0456,
          worldX: 10.02,
          worldY: 1.22,
          worldZ: -3.98,
          rotX: -RIG2D_WORLD_ELEV_RAD,
          rotY: 0.4,
        },
      },
    })
    expect(ctrl.getStats()).toMatchObject({
      activeScrollId: 'thieu_lam_thien_tong_van_thu',
      tier: 2,
      archetype: 1,
      spriteBound: true,
    })
    expect(mat.uniforms.uPulse01!.value).toBe(0)
    expect(mat.uniforms.uPropSide!.value).toBe(1)
    const expectedSpineU = 0.893555 + (0.456 / 1.413) * (0.922852 - 0.893555)
    expect((mat.uniforms.uSpineFootUv!.value as THREE.Vector2).x).toBeCloseTo(expectedSpineU, 5)
    const clampedLanternWidthM = ctrl.getBodyShroudDimensionsM().widthM
    expect(clampedLanternWidthM).toBeLessThanOrEqual(2.13)

    // Reactive pulse increments boost luminosity without expanding quad width:
    ctrl.update({
      dtSec: 0.05,
      heroWx: 10,
      heroY: 1.2,
      heroWz: -4,
      camYawRad: 0.4,
      aura: { scrollId: 'thieu_lam_thien_tong_van_thu', tier: 2, reactiveIntensity01: 0.5, reactivePulseSeq: 2, stackRatio01: 0.4 },
      inCombat: true,
      isResting: false,
      alive: true,
      vanished: false,
    })
    expect(mat.uniforms.uPulse01!.value).toBeGreaterThan(0)

    // Verify all 15 ordered T1..T5 Heart Methods activate cleanly with zero initial flare and exact tier/archetype/fusion uniforms:
    for (const scrollId of HEART_METHOD_AURA_ORDERED_IDS) {
      const spec = resolveHeartMethodAuraSpec(scrollId)!
      const isBacMinh = scrollId === 'giang_ho_bac_minh_than_cong'
      ctrl.update({
        dtSec: 0.35,
        heroWx: 10,
        heroY: 1.2,
        heroWz: -4,
        camYawRad: 0.4,
        aura: { scrollId, tier: spec.tier, reactiveIntensity01: 0.45, reactivePulseSeq: 5, stackRatio01: 0.65 },
        inCombat: true,
        isResting: false,
        alive: true,
        vanished: false,
        fusionActive: isBacMinh,
      })
      expect(ctrl.isActive(), `Expected ${scrollId} active`).toBe(true)
      expect(ctrl.getActiveCount()).toBe(1)
      expect(ctrl.getStats()).toMatchObject({
        activeScrollId: scrollId,
        tier: spec.tier,
        archetype: spec.shroudArchetype,
        fusionActive: isBacMinh,
      })
      expect(mat.uniforms.uTier!.value).toBe(spec.tier)
      expect(mat.uniforms.uArchetype!.value).toBe(spec.shroudArchetype)
      expect(mat.uniforms.uStack01!.value).toBeCloseTo(0.65, 3)
      expect(mat.uniforms.uFusion01!.value).toBe(isBacMinh ? 1 : 0)
      expect(mat.uniforms.uPulse01!.value).toBe(0)

      const groundMat = ctrl.getGroundSealMaterial()
      if (scrollId === 'vo_dang_thai_cuc_than_cong' || scrollId === 'vo_dang_tien_thien_thai_cuc_dien') {
        expect(ctrl.getLastGroundDiameterM()).toBeCloseTo(1.32, 2)
        expect(groundMat.uniforms.uMode!.value).toBe(1)
        expect((groundMat.uniforms.uOuterYaw!.value as number) * (groundMat.uniforms.uInnerYaw!.value as number)).toBeLessThan(0)
      } else if (scrollId === 'thieu_lam_dich_can_kinh' || scrollId === 'thieu_lam_tay_tuy_kinh') {
        expect(ctrl.getLastGroundDiameterM()).toBeCloseTo(1.36, 2)
        expect(groundMat.uniforms.uMode!.value).toBe(2)
        expect((groundMat.uniforms.uOuterYaw!.value as number) * (groundMat.uniforms.uInnerYaw!.value as number)).toBeLessThan(0)
      } else {
        expect(ctrl.getLastGroundDiameterM()).toBe(0)
      }

      if (scrollId === 'thieu_lam_kim_chung_trao') {
        expect(ctrl.isKimChungBell3dActive()).toBe(true)
        expect(ctrl.getKimChungBell3dMaterial()?.fragmentShader).toContain('sutraGlyph')
        expect(ctrl.getKimChungBell3dMaterial()?.fragmentShader).toContain('studMasks')
      } else {
        expect(ctrl.isKimChungBell3dActive()).toBe(false)
      }
    }

    dummyTex.dispose()
    ctrl.dispose()
    bank.dispose()
  })

  it('enforces zero boot preload and preserves underfoot Lang Ba Cuu Cung Do expanding to 2.4m on Bac Minh fusion', () => {
    const requestedUrls: string[] = []
    const cache = new Ws3dAssetCache({
      fetchFn: (async () => new Response('{}', { status: 404 })) as unknown as typeof fetch,
      loadImageFn: async (url) => {
        requestedUrls.push(url)
        return { naturalWidth: 256, naturalHeight: 256 } as unknown as HTMLImageElement
      },
    })
    const vfx = new Ws3dVfxLayer(cache)

    vfx.update(0.05, 500, 500, 0, { playerHeartMethodAura: null, playerLangBaStanceActive: false })
    expect(requestedUrls.filter((u) => u.includes('/auras/'))).toEqual([])

    vfx.update(0.05, 500, 500, 0.35, {
      playerHeartMethodAura: { scrollId: 'giang_ho_bac_minh_than_cong', tier: 5, reactiveIntensity01: 0.4, reactivePulseSeq: 1, stackRatio01: 0.5 },
      playerLangBaStanceActive: true,
      playerLangBaPalaceRadiusM: 1.7,
      playerLangBaFusionActive: true,
      heroGroundY: 0.5,
      playerFootY: 2.15,
    })
    const cuuCung = vfx.getBasicAndAgileVfxController().getThanPhapController().getCuuCungController()
    expect(cuuCung.isActive()).toBe(false)
    expect(cuuCung.getMesh().visible).toBe(false)
    expect(requestedUrls.filter((u) => u.includes('/auras/'))).toEqual([])

    const receivedOffsets: number[] = []
    vfx.setLangBaMicroSidestepListener((_dx, _dz, offsetM) => { receivedOffsets.push(offsetM) })
    vfx.enqueueEvents([{
      id: 'vfx_fused_sidestep_1',
      seq: 99,
      kind: 'skill_burst',
      burstKind: 'lang_ba_micro_sidestep',
      vfxPackId: null,
      x: 500 + 106,
      y: 500,
      fromX: 500,
      fromY: 500,
      rotationRad: 0,
      radiusPx: Math.round(2.4 * 46),
      worldScale: 1,
      anchorPlane: 'ground_25d',
      verticalOffsetPx: 0,
      element: 'water',
      amount: 2.304,
      delayMs: 0,
      ttlMs: 280,
    }])
    expect(receivedOffsets).toEqual([2.304])
    const agileState = createHeroAgileMotionState()
    triggerLangBaMicroSidestep(agileState, 1, 0, 2.304, 0.28)
    expect(agileState.sidestepOffsetM).toBeCloseTo(2.304, 3)

    vfx.dispose()
    cache.disposeAll()
  })

  it('doubles F9 skill preview dodge range for Lang Ba when Bac Minh is selected and resolves preview overrides cleanly', () => {
    const skillPreview = new Ws3dSkillPreviewDriver()
    const bossPreview = new Ws3dBossPreviewDriver()
    const dummyPlayer = {
      id: 'player', kind: 'player' as const, templateId: 'vo_mon_nam', spritePackId: 'vo_mon_nam_ba026', displayName: 'Hero',
      x: 500, y: 500, facing: 'east' as const, aimAngleRad: 0, pose: 'idle' as const,
      hp: 1000, maxHp: 1000, mp: 400, maxMp: 400, ward: 0, earthArmor: 0, alive: true,
      moveSpeedPxPerSec: 120, isMoving: false, isResting: false, isSelectedTarget: false,
      hitFlashRemainingMs: 0, activeSeals: [],
    }
    syncLiveTunerPreviewDrivers({
      overrides: {
        ...DEFAULT_WS3D_LIVE_TUNER_OVERRIDES,
        enabled: true,
        heartAuraPreviewScrollId: 'giang_ho_bac_minh_than_cong',
        skillPreviewSkillId: 'skill_gh_lang_ba_vi_bo',
        skillPreviewTriggerSeq: 1,
      },
      player: dummyPlayer,
      heroVisualYawRad: 0,
      skillPreview,
      bossPreview,
      lastSkillSeq: 0,
      lastBossSeq: 0,
      clearBossTelegraphs: () => undefined,
      playCombatSfx: () => undefined,
    })
    const step0 = skillPreview.step(0.05, dummyPlayer)
    expect(step0.playerForActorLayer.langBaStanceActive).toBe(true)
    expect(step0.playerForActorLayer.langBaPalaceRadiusM).toBeCloseTo(1.7, 2)

    const live = {
      scrollId: 'co_ban_noi_cong',
      tier: 1,
      reactiveIntensity01: 0.15,
      reactivePulseSeq: 2,
      stackRatio01: 0.1,
    }
    expect(resolveEffectiveHeartMethodAura(live, null)).toEqual(live)
    expect(resolveEffectiveHeartMethodAura(live, { heartAuraPreviewScrollId: 'off' })).toBeNull()
    expect(
      resolveEffectiveHeartMethodAura(live, {
        heartAuraPreviewScrollId: 'giang_ho_thai_huyen_than_cong',
        heartAuraPreviewReactive01: 0.8,
        heartAuraPreviewPulseSeq: 3,
      }),
    ).toEqual({
      scrollId: 'giang_ho_thai_huyen_than_cong',
      tier: 5,
      reactiveIntensity01: 0.8,
      reactivePulseSeq: 3,
      stackRatio01: 0.8,
    })

    // Below Dao mastery (liveAura === null), body aura stays null while underfoot Lang Ba x Bac Minh fusion stays active:
    expect(
      resolveWs3dHeartAndLangBaState({
        liveAura: null,
        overrides: null,
        langBaStanceActive: true,
        langBaPalaceRadiusM: 1.7,
        langBaBacMinhFusionActive: true,
      }),
    ).toEqual({
      playerHeartMethodAura: null,
      playerLangBaStanceActive: true,
      playerLangBaPalaceRadiusM: 1.7,
      playerLangBaFusionActive: true,
    })
  })

  it('eliminates hero mortal 4-frame idle squat/head-jerk and locks aura quad height across idle breathing', () => {
    for (const clip of ['idle', 'lantern_idle', 'umbrella_idle', 'idle_relaxed_03']) {
      expect([0, 1, 2, 3].map((f) => smoothHeroMortalIdleFrameIndex('hero_mortal_auth', clip, f, 4))).toEqual([
        0, 0, 1, 1,
      ])
    }
    expect([0, 1, 2, 3].map((f) => smoothHeroMortalIdleFrameIndex('hero_mortal_auth', 'walk', f, 4))).toEqual([
      0, 1, 2, 3,
    ])
    expect([0, 1, 2, 3].map((f) => smoothHeroMortalIdleFrameIndex('bandit_01', 'idle', f, 4))).toEqual([
      0, 1, 2, 3,
    ])

    const bank = new Ws3dVfxAssetBank(null)
    const ctrl = new Ws3dHeartMethodAuraController(bank)
    const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat)
    const updateAtTopY = (y1: number): number => {
      ctrl.update({
        dtSec: 0.5,
        heroWx: 0,
        heroY: 0,
        heroWz: 0,
        camYawRad: 0,
        aura: { scrollId: 'giang_ho_thai_huyen_than_cong', tier: 5, reactiveIntensity01: 0.2, reactivePulseSeq: 1, stackRatio01: 0 },
        inCombat: false,
        isResting: false,
        alive: true,
        vanished: false,
        heroSilhouetteBounds: {
          bottomY: 0,
          topY: y1,
          widthM: 0.912,
          spriteFrame: {
            texture: dummyTex,
            atlasWidthPx: 1024,
            atlasHeightPx: 1144,
            u0: 0.1,
            v0: 0.1,
            u1: 0.1 + 20 / 1024,
            v1: 0.1 + y1 / 0.0456 / 1144,
            x0: -0.456,
            y0: 0,
            x1: 0.456,
            y1,
            texelM: 0.0456,
            worldX: 0,
            worldY: 0,
            worldZ: 0,
            rotX: -RIG2D_WORLD_ELEV_RAD,
            rotY: 0,
          },
        },
      })
      return ctrl.getBodyShroudDimensionsM().heightM
    }

    const hInhale = updateAtTopY(1.5044)
    const hExhale = updateAtTopY(1.4588)
    expect(hInhale).toBeCloseTo(hExhale, 6)

    // Simulate 8-frame walk/run stride where silhouetteBottomY lifts 0..2px and spriteFrame.worldY texel-snaps:
    // Kim Chung Bell 3D world Y and XZ must stay 100% smooth without vertical bobbing!
    const footLifts = [0, 0.0456, 0.0912, 0.0456, 0, 0.0456, 0.0912, 0]
    const texelJitters = [0, 0.0456, -0.0228, 0.0456, -0.0456, 0.0228, 0.0456, 0]
    for (let i = 0; i < footLifts.length; i += 1) {
      const lift = footLifts[i]!
      const jit = texelJitters[i]!
      const smoothX = 12 + i * 0.18
      ctrl.update({
        dtSec: 0.05,
        heroWx: smoothX + jit,
        heroY: 0.5 + lift,
        heroWz: -3 - jit,
        smoothHeroWx: smoothX,
        smoothHeroWz: -3,
        heroGroundY: 0.5,
        camYawRad: 0.3,
        aura: { scrollId: 'thieu_lam_kim_chung_trao', tier: 3, reactiveIntensity01: 0.2, reactivePulseSeq: 1, stackRatio01: 0 },
        inCombat: false,
        isResting: false,
        alive: true,
        vanished: false,
        heroSilhouetteBounds: {
          bottomY: lift,
          topY: 1.5044,
          widthM: 0.912,
          spriteFrame: {
            texture: dummyTex,
            atlasWidthPx: 1024,
            atlasHeightPx: 1144,
            u0: 0.1,
            v0: 0.1,
            u1: 0.1 + 20 / 1024,
            v1: 0.1 + 33 / 1144,
            x0: -0.456,
            y0: lift,
            x1: 0.456,
            y1: 1.5044,
            texelM: 0.0456,
            worldX: smoothX + jit,
            worldY: 0.5 + jit,
            worldZ: -3 - jit,
            rotX: -RIG2D_WORLD_ELEV_RAD,
            rotY: 0.3,
          },
        },
      })
      const bellGroup = ctrl.root.children.find((c) => c.name === 'WS3D_KimChungBell3dGroup')!
      expect(bellGroup).toBeDefined()
      expect(ctrl.getKimChungBell3dWorldY()).toBeCloseTo(0.5, 6)
      expect(ctrl.root.position.y + bellGroup.position.y).toBeCloseTo(0.5, 6)
      expect(ctrl.root.position.x + bellGroup.position.x).toBeCloseTo(smoothX, 6)
      expect(ctrl.root.position.z + bellGroup.position.z).toBeCloseTo(-3, 6)
    }

    dummyTex.dispose()
    ctrl.dispose()
    bank.dispose()
  })
})
