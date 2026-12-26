// End-to-end verification of the 10 redrawn Wandering Sword Jianghu Beast mounts:
// Rig2D sheet bundle integrity, 128x128 UI icons, companion selection speed preservation, and 3D overlay/seat sync.

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import beastSheetRaw from '../../../public/assets/ws3d/rig2d/sheets/mount_beasts_wuxia.sheet.json'
import heroSheetRaw from '../../../public/assets/ws3d/rig2d/sheets/hero_mortal_auth.sheet.json'
import manifestRaw from '../../../public/assets/ws3d/rig2d/manifest.json'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { MOUNT_BEAST_CATALOG, MOUNT_TIER_CATALOG } from '@/data/equipment/mountCatalog'
import { resolveMountIconUrl } from '@/ui/wuxiaItemIcons'
import { createActorBinding, createActorSharedAssets } from './ws3dActorUi'
import { createContactShadowTexture } from './ws3dActorCanvas'
import { BEAST_MOUNT_SHEET_PACK_ID, resolveHeroMountVisualConfig } from './ws3dMountCoatVisuals'
import { parseRig2dManifest, parseRig2dSheetPart, Ws3dRig2dAssetStore } from './ws3dRig2dLoader'
import { Ws3dRig2dSheetRenderer } from './ws3dRig2dSheetRenderer'

describe('Redrawn Wandering Sword Jianghu Beast Mounts (10 species)', () => {
  it('validates mount_beasts_wuxia.sheet.json, <=2048px atlas, manifest registration, and all 10 UI icons', () => {
    const manifest = parseRig2dManifest(manifestRaw)
    expect(manifest).not.toBeNull()
    expect(manifest!.actors[BEAST_MOUNT_SHEET_PACK_ID]).toBeDefined()

    const parsed = parseRig2dSheetPart(beastSheetRaw)
    expect(parsed).not.toBeNull()
    for (const page of parsed!.pages) {
      expect(page.width).toBeLessThanOrEqual(2048)
      expect(page.height).toBeLessThanOrEqual(2048)
      expect(page.image).toMatch(/^atlases\/sheets\/mount_beasts_wuxia_p\d+\.png$/)
      expect(page.bytes ?? 0).toBeGreaterThan(0)
    }

    expect(MOUNT_BEAST_CATALOG).toHaveLength(10)
    for (const beast of MOUNT_BEAST_CATALOG) {
      const sp = parsed!.mountSpeciesOverlays?.[beast.mountId]
      expect(sp, `missing overlay spec for ${beast.mountId}`).toBeDefined()
      expect(Object.keys(sp!.overlayByFrameDir)).toHaveLength(232)
      expect(Object.keys(sp!.riderOffsetByFrameDir ?? {})).toHaveLength(232)
      expect(sp!.overlayByFrameDir['776']![9]).toBe(1) // South D: mount head in front of rider
      expect(sp!.overlayByFrameDir['778']![9]).toBe(0) // East R: rider in front of mount

      expect(resolveMountIconUrl(beast.mountId, beast.unlockTier)).toBe(
        `/assets/ui/wuxia-ui/icons/items/mounts/${beast.mountId}.png`,
      )
    }
  })

  it('preserves highest tier moveSpeedBonus when switching between unlocked Warhorses and Jianghu Beasts', () => {
    const nowMs = 5_000_000
    const clock = new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs })
    const coord = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    coord.bootOrRestore(nowMs)
    const slices = coord.getDetachedSlices()
    slices.world.currentZoneId = 'town_gia_hung'
    slices.equipment!.silver = 200_000
    for (const t of MOUNT_TIER_CATALOG) {
      for (const [m, q] of Object.entries(t.materialCosts)) {
        slices.equipment!.materials[m] = (slices.equipment!.materials[m] ?? 0) + q * 2
      }
    }
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs)
    const baseOoc = coord.exportV3UiContracts('solo').unitStats.assembled.outOfCombatMoveSpeed

    for (let tier = 1; tier <= 4; tier += 1) {
      expect(coord.upgradeMount().ok).toBe(true)
    }
    const tier4Bonus = MOUNT_TIER_CATALOG[3]!.moveSpeedBonus

    // Switch to Tier 1 Donkey, Tier 3 Stag, Tier 4 Camel outside safe town while keeping Tier 4 speed (+17%)
    const wildSlices = coord.getDetachedSlices()
    wildSlices.world.currentZoneId = 'wild_nam_lam'
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: wildSlices }, nowMs)

    for (const beastId of ['thanh_lu_giang_ho', 'linh_loc_tien_son', 'lac_da_tay_vuc'] as const) {
      expect(coord.selectMount(beastId).ok).toBe(true)
      expect(coord.getDetachedSlices().equipment!.mountState).toEqual({ tier: 4, mountId: beastId })
      const curOoc = coord.exportV3UiContracts('solo').unitStats.assembled.outOfCombatMoveSpeed
      expect(curOoc - baseOoc).toBeCloseTo(tier4Bonus, 4)
      expect(resolveHeroMountVisualConfig(4, beastId)).toEqual({
        beastSpeciesId: beastId,
        coatHex: 0xffffff,
        coatStrength: 0,
      })
    }
    // Locked Tier 10 Tiger cannot be selected at Tier 4
    expect(coord.selectMount('khieu_son_manh_ho').reason).toBe('mount_tier_locked')
  })

  it('swaps 3D overlay texture and applies per-species rider saddle offset in Ws3dRig2dSheetRenderer', () => {
    const heroDef = parseRig2dSheetPart(heroSheetRaw)!
    const beastDef = parseRig2dSheetPart(beastSheetRaw)!
    const manifest = parseRig2dManifest(manifestRaw)!
    const texP0 = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    const texHorse = new THREE.DataTexture(new Uint8Array([200, 120, 80, 255]), 1, 1)
    const texBeast = new THREE.DataTexture(new Uint8Array([80, 160, 200, 255]), 1, 1)

    const store = new Ws3dRig2dAssetStore()
    const fakeStore = store as unknown as {
      getSheetSync: (id: string) => unknown
    }
    const heroBundle = {
      manifest,
      def: heroDef,
      textures: [texP0, texHorse],
      clips: new Map(Object.entries(heroDef.clips)),
    }
    const beastBundle = {
      manifest,
      def: beastDef,
      textures: [texBeast],
      clips: new Map(Object.entries(beastDef.clips)),
    }
    fakeStore.getSheetSync = (id: string) => (id === BEAST_MOUNT_SHEET_PACK_ID ? beastBundle : heroBundle)

    const renderer = new Ws3dRig2dSheetRenderer(store)
    const binding = createActorBinding('hero', createActorSharedAssets(createContactShadowTexture()), null, 0)

    renderer.stepActor({
      id: 'hero', packId: 'hero_mortal_auth', binding, pose: 'mount_idle',
      facing: 'east', camYawRad: 0, dtSec: 0, visible: true, isHero: true,
    })
    const quadMesh = binding.group.getObjectByName('Rig2dQuad_hero') as THREE.Mesh
    const ovMesh = quadMesh.getObjectByName('Rig2dOverlayQuad_hero') as THREE.Mesh
    expect((ovMesh.material as THREE.MeshBasicMaterial).map).toBe(texHorse)
    const horseRiderY0 = (quadMesh.geometry.getAttribute('position') as THREE.BufferAttribute).getY(0)

    renderer.stepActor({
      id: 'hero', packId: 'hero_mortal_auth', binding, pose: 'mount_idle',
      facing: 'east', camYawRad: 0, dtSec: 0, visible: true, isHero: true,
      mountOverlaySpeciesId: 'thanh_lu_giang_ho',
    })
    expect((ovMesh.material as THREE.MeshBasicMaterial).map).toBe(texBeast)
    const donkeyRiderY0 = (quadMesh.geometry.getAttribute('position') as THREE.BufferAttribute).getY(0)
    expect(donkeyRiderY0).toBeLessThan(horseRiderY0) // Donkey saddle sits lower than tall warhorse
  })
})
