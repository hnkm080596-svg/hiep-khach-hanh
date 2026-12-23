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
} from './ws3dHeartMethodAuraSpecs'
import { createHeroAgileMotionState, triggerLangBaMicroSidestep } from './ws3dHeroAgileMotion'
import { DEFAULT_WS3D_LIVE_TUNER_OVERRIDES } from './ws3dLivingWorldTypes'
import { Ws3dSkillPreviewDriver } from './ws3dSkillPreviewDriver'
import { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dVfxLayer } from './ws3dVfxLayer'

describe('ws3dHeartMethodAura', () => {
  it('covers all 15 canonical heart_method scrolls with unique WC3 flow-phase WebP paths and valid manifest IDs', () => {
    const manifest = vfxManifest as { readonly textures: readonly { readonly id: string }[] }
    const validTexIds = new Set(manifest.textures.map((t) => t.id))
    const seenFlowPaths = new Set<string>()
    const seenArchetypes = new Set<number>()

    for (const scroll of HEART_METHOD_SCROLLS_V3) {
      const spec = resolveHeartMethodAuraSpec(scroll.scrollId)
      expect(spec, `Missing aura spec for ${scroll.scrollId}`).not.toBeNull()
      expect(spec?.tier).toBe(scroll.tier)
      expect(spec?.auraFlowTexPath).toMatch(/^assets\/hd2d\/auras\/aura_[a-z0-9_]+\.webp$/)
      seenFlowPaths.add(spec!.auraFlowTexPath)
      seenArchetypes.add(spec!.shroudArchetype)
      if (spec?.outerTex) expect(validTexIds.has(spec.outerTex)).toBe(true)
      if (spec?.innerTex) expect(validTexIds.has(spec.innerTex)).toBe(true)
      if (spec?.wallTex) expect(validTexIds.has(spec.wallTex)).toBe(true)
      if (spec?.moteTex) expect(validTexIds.has(spec.moteTex)).toBe(true)
    }

    expect(Object.keys(HEART_METHOD_AURA_SPECS)).toHaveLength(15)
    expect(HEART_METHOD_AURA_ORDERED_IDS).toHaveLength(15)
    expect(seenFlowPaths.size).toBe(15)
    expect(seenArchetypes.size).toBe(15)
    for (let i = 1; i < HEART_METHOD_AURA_ORDERED_IDS.length; i += 1) {
      const prev = HEART_METHOD_AURA_SPECS[HEART_METHOD_AURA_ORDERED_IDS[i - 1]!]!
      const curr = HEART_METHOD_AURA_SPECS[HEART_METHOD_AURA_ORDERED_IDS[i]!]!
      expect(prev.tier <= curr.tier).toBe(true)
    }
    expect(resolveHeartMethodAuraSpec('thieu_lam_la_han_phuc_ma_cong')?.scrollId).toBe('thieu_lam_thien_tong_van_thu')

    const bacMinh = resolveHeartMethodAuraSpec('giang_ho_bac_minh_than_cong')!
    expect(bacMinh.tier).toBe(5)
    expect(bacMinh.outerRadiusM).toBe(1.56)
    expect(bacMinh.innerOpacityRatio).toBe(0)
    expect(bacMinh.monochrome).toBe(true)
    expect(bacMinh.fusionAuraFlowTexPath).toBe('assets/hd2d/auras/aura_giang_ho_bac_minh_fusion.webp')
  })

  it('enforces strict zero boot preload, zero ground circle on Heart Methods (body shroud), persistent underfoot Cuu Cung Do expanding to 2.4m on Bac Minh fusion, and airborne foot tracking', () => {
    const requestedUrls: string[] = []
    const cache = new Ws3dAssetCache({
      fetchFn: (async () => new Response('{}', { status: 404 })) as unknown as typeof fetch,
      loadImageFn: async (url) => {
        requestedUrls.push(url)
        return { naturalWidth: 256, naturalHeight: 256 } as unknown as HTMLImageElement
      },
    })
    const vfx = new Ws3dVfxLayer(cache)

    // Boot idle frame with NO Heart Method equipped and Lang Ba OFF -> ZERO aura WebP loads!
    vfx.update(0.05, 500, 500, 0, { playerHeartMethodAura: null, playerLangBaStanceActive: false })
    expect(requestedUrls.filter((u) => u.includes('/auras/'))).toEqual([])

    // Equip Bac Minh alone -> lazy-loads ONLY aura_giang_ho_bac_minh_than_cong.webp onto upright body shroud (0 ground circle)!
    vfx.update(0.3, 500, 500, 0.35, {
      playerHeartMethodAura: { scrollId: 'giang_ho_bac_minh_than_cong', tier: 5, reactiveIntensity01: 0, reactivePulseSeq: 0, stackRatio01: 0 },
      playerLangBaStanceActive: false,
      heroGroundY: 0.5,
      playerFootY: 0.5,
    })
    const auraCtrl = vfx.getHeartMethodAuraController()
    expect(requestedUrls.filter((u) => u.includes('/auras/'))).toEqual(['/assets/hd2d/auras/aura_giang_ho_bac_minh_than_cong.webp'])
    expect(auraCtrl.getLastGroundDiameterM()).toBe(0)
    expect(auraCtrl.getBodyShroudDimensionsM().widthM).toBeGreaterThan(1.3)
    expect(auraCtrl.getBodyShroudDimensionsM().heightM).toBeGreaterThan(1.7)
    expect(auraCtrl.getBodyShroudMaterial().uniforms.uFusion01!.value).toBe(0)
    expect(auraCtrl.getBodyShroudMaterial().uniforms.uMonochrome!.value).toBe(1)

    // Activate Lang Ba Vi Bo with Bac Minh Main -> keeps Cuu Cung Do active underfoot, expands radius to 2.4m (4.8m diam), and tracks airborne foot Y!
    vfx.update(0.05, 500, 500, 0.35, {
      playerHeartMethodAura: { scrollId: 'giang_ho_bac_minh_than_cong', tier: 5, reactiveIntensity01: 0.4, reactivePulseSeq: 1, stackRatio01: 0.5 },
      playerLangBaStanceActive: true,
      playerLangBaPalaceRadiusM: 2.4,
      playerLangBaFusionActive: true,
      heroGroundY: 0.5,
      playerFootY: 2.15,
    })
    const cuuCung = vfx.getBasicAndAgileVfxController().getThanPhapController().getCuuCungController()
    expect(cuuCung.isActive()).toBe(true)
    expect(cuuCung.getMesh().visible).toBe(true)
    expect(cuuCung.getLastRadiusM()).toBeCloseTo(2.4, 2)
    expect(cuuCung.getLastDiameterM()).toBeCloseTo(4.8, 2)
    expect(cuuCung.getMesh().position.y).toBeCloseTo(2.15, 3)
    expect(auraCtrl.root.position.y).toBeCloseTo(2.15, 3)
    expect(cuuCung.getShaderMaterial().uniforms.uFusion01!.value).toBe(1)
    expect(requestedUrls.filter((u) => u.includes('/auras/'))).toEqual([
      '/assets/hd2d/auras/aura_giang_ho_bac_minh_than_cong.webp',
      '/assets/hd2d/auras/aura_giang_ho_bac_minh_fusion.webp',
    ])
    expect(auraCtrl.getLastGroundDiameterM()).toBe(0)
    expect(auraCtrl.getBodyShroudMaterial().uniforms.uFusion01!.value).toBe(1)
    expect(auraCtrl.getStats().fusionActive).toBe(true)

    // Both body meridian resonance (Bac Minh) and perimeter socket nodes (Lang Ba) align to k*PI/4 + PI/8 with NaN-safe pow!
    expect(auraCtrl.getBodyShroudMaterial().fragmentShader).toContain('mod(ang + TWO_PI, QUARTER_PI) - EIGHTH_PI')
    expect(auraCtrl.getBodyShroudMaterial().fragmentShader).toContain('pow(max(1e-4, flowWave), 0.74)')
    expect(cuuCung.getShaderMaterial().fragmentShader).toContain('mod(ang + 6.2831853, 0.78539816) - 0.39269908')
    expect(cuuCung.getShaderMaterial().fragmentShader).toContain('pow(max(1e-4, flowWave), 0.74)')

    // Fused 2.304m micro-sidestep MUST NOT be clamped to 1.15m/1.25m in ws3dVfxThanPhap or ws3dHeroAgileMotion!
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

  it('doubles F9 skill preview dodge range for Lang Ba when Bac Minh aura is previewed, and recovers after transient flow-WebP load failure', async () => {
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
    expect(step0.playerForActorLayer.langBaPalaceRadiusM).toBeCloseTo(2.4, 2)
    const collected = [
      ...skillPreview.step(0.08, dummyPlayer).events,
      ...skillPreview.step(0.08, dummyPlayer).events,
      ...skillPreview.step(0.08, dummyPlayer).events,
    ]
    const sidestepEvt = collected.find((e) => e.burstKind === 'lang_ba_micro_sidestep')
    expect(sidestepEvt?.amount).toBeCloseTo(1.56, 2)

    // Transient network failure recovery: 1st fetch rejects -> after 2.1s retry succeeds and activates uHasMap = 1!
    let attempts = 0
    const cache = new Ws3dAssetCache({
      fetchFn: (async () => new Response('{}', { status: 404 })) as unknown as typeof fetch,
      loadImageFn: async () => {
        attempts += 1
        if (attempts === 1) throw new Error('transient network blip')
        return { naturalWidth: 256, naturalHeight: 256 } as unknown as HTMLImageElement
      },
    })
    const bank = new Ws3dVfxAssetBank(cache)
    const ctrl = new Ws3dHeartMethodAuraController(bank)
    const auraInput = {
      dtSec: 0.1, heroWx: 0, heroY: 0, heroWz: 0, camYawRad: 0,
      aura: { scrollId: 'giang_ho_bac_minh_than_cong', tier: 5, reactiveIntensity01: 0, reactivePulseSeq: 0, stackRatio01: 0 },
      inCombat: false, isResting: false, alive: true, vanished: false,
    }
    ctrl.update(auraInput)
    await new Promise((r) => setTimeout(r, 10))
    expect(attempts).toBe(1)
    expect(ctrl.getGroundSealMaterial().uniforms.uHasMap!.value).toBe(0)
    // Advance > 2.0s retry cooldown -> retries & succeeds!
    for (let i = 0; i < 24; i += 1) ctrl.update(auraInput)
    await new Promise((r) => setTimeout(r, 10))
    ctrl.update(auraInput)
    expect(attempts).toBe(2)
    expect(ctrl.getGroundSealMaterial().uniforms.uHasMap!.value).toBe(1)
    ctrl.dispose()
    bank.dispose()
    cache.disposeAll()
  })

  it('scales WS vertical wall, protective dome, ribbons, motes T1->T5 with toneMapped disabled', () => {
    const bank = new Ws3dVfxAssetBank(null)
    const ctrl = new Ws3dHeartMethodAuraController(bank)

    ctrl.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        expect(obj.material.toneMapped).toBe(false)
        expect(obj.material.fragmentShader).not.toContain('#include <tonemapping_fragment>')
        expect(obj.material.fragmentShader).not.toContain('#include <colorspace_fragment>')
      }
    })

    // T1 Co Ban Noi Cong: subtle low mist wall, 0 ribbons, 2 motes, no shield dome
    ctrl.update({
      dtSec: 0.4, heroWx: 0, heroY: 0, heroWz: 0, camYawRad: 0,
      aura: { scrollId: 'co_ban_noi_cong', tier: 1, reactiveIntensity01: 0, reactivePulseSeq: 0, stackRatio01: 0 },
      inCombat: false, isResting: false, alive: true, vanished: false,
    })
    expect(ctrl.isActive()).toBe(true)
    expect(ctrl.getStats()).toMatchObject({
      activeScrollId: 'co_ban_noi_cong',
      tier: 1,
      wallVisible: true,
      domeVisible: false,
      pixelSnap: false,
      visibleRibbonCount: 0,
      visibleMoteCount: 2,
    })

    // T3 Kim Chung Trao: always displays subtle bell dome at rest + reveals protective ribbon on reactive surge
    ctrl.update({
      dtSec: 0.4, heroWx: 0, heroY: 0, heroWz: 0, camYawRad: 0,
      aura: { scrollId: 'thieu_lam_kim_chung_trao', tier: 3, reactiveIntensity01: 0, reactivePulseSeq: 0, stackRatio01: 0 },
      inCombat: false, isResting: false, alive: true, vanished: false,
    })
    expect(ctrl.getStats()).toMatchObject({
      wallVisible: true,
      domeVisible: true,
      visibleRibbonCount: 0,
      visibleMoteCount: 6,
    })

    ctrl.update({
      dtSec: 0.05, heroWx: 0, heroY: 0, heroWz: 0, camYawRad: 0,
      aura: { scrollId: 'thieu_lam_kim_chung_trao', tier: 3, reactiveIntensity01: 0.85, reactivePulseSeq: 1, stackRatio01: 0.9 },
      inCombat: true, isResting: false, alive: true, vanished: false, pixelSnap: true,
    })
    expect(ctrl.getStats()).toMatchObject({ visibleRibbonCount: 1, domeVisible: true, surgeVisible: true, pixelSnap: true })

    // T5 Dich Can Kinh: reactive dome hidden at rest, revealed on reactive surge + 2 ribbons + 10 motes
    ctrl.update({
      dtSec: 0.4, heroWx: 2, heroY: 0.5, heroWz: -3, camYawRad: 0.2,
      aura: { scrollId: 'thieu_lam_dich_can_kinh', tier: 5, reactiveIntensity01: 0, reactivePulseSeq: 0, stackRatio01: 0 },
      inCombat: false, isResting: false, alive: true, vanished: false,
    })
    expect(ctrl.getStats()).toMatchObject({
      activeScrollId: 'thieu_lam_dich_can_kinh',
      tier: 5,
      wallVisible: true,
      domeVisible: false,
      visibleRibbonCount: 2,
      visibleMoteCount: 10,
    })

    ctrl.update({
      dtSec: 0.05, heroWx: 2, heroY: 0.5, heroWz: -3, camYawRad: 0.2,
      aura: { scrollId: 'thieu_lam_dich_can_kinh', tier: 5, reactiveIntensity01: 0.75, reactivePulseSeq: 1, stackRatio01: 0.8 },
      inCombat: true, isResting: false, alive: true, vanished: false,
    })
    expect(ctrl.getStats()).toMatchObject({ domeVisible: true, surgeVisible: true })

    // Fades out cleanly over ~0.25s when unequipped
    for (let i = 0; i < 4; i += 1) {
      ctrl.update({
        dtSec: 0.1, heroWx: 2, heroY: 0.5, heroWz: -3, camYawRad: 0.2,
        aura: null, inCombat: false, isResting: false, alive: true, vanished: false,
      })
    }
    expect(ctrl.isActive()).toBe(false)
    expect(ctrl.getActiveCount()).toBe(0)

    // Strictly monotonic T1 < T2 < T3 < T4 < T5 body aura dimensions across all 5 cultivation tiers!
    const tierSamples = [
      'co_ban_noi_cong',
      'vo_dang_noi_dan_tam_phap',
      'vo_dang_cuu_duong_cong',
      'vo_dang_thai_cuc_than_cong',
      'vo_dang_thuan_duong_vo_cuc',
    ] as const
    let prevW = 0
    let prevH = 0
    for (let tIdx = 0; tIdx < tierSamples.length; tIdx += 1) {
      ctrl.update({
        dtSec: 0.4, heroWx: 0, heroY: 0, heroWz: 0, camYawRad: 0,
        aura: { scrollId: tierSamples[tIdx]!, tier: (tIdx + 1) as 1 | 2 | 3 | 4 | 5, reactiveIntensity01: 0, reactivePulseSeq: 0, stackRatio01: 0 },
        inCombat: false, isResting: false, alive: true, vanished: false,
      })
      const dims = ctrl.getBodyShroudDimensionsM()
      expect(dims.widthM).toBeGreaterThan(prevW)
      expect(dims.heightM).toBeGreaterThan(prevH)
      prevW = dims.widthM
      prevH = dims.heightM
    }

    ctrl.dispose()
    bank.dispose()
  })

  it('resolves live tuner aura preview overrides cleanly without mutating base live state', () => {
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
    expect(
      resolveEffectiveHeartMethodAura(live, {
        heartAuraPreviewScrollId: null,
        heartAuraPreviewReactive01: 0.65,
        heartAuraPreviewPulseSeq: 1,
      }),
    ).toEqual({
      scrollId: 'co_ban_noi_cong',
      tier: 1,
      reactiveIntensity01: 0.65,
      reactivePulseSeq: 3,
      stackRatio01: 0.65,
    })
  })
})
