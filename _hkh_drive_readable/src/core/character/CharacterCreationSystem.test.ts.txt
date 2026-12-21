import { describe, expect, it } from 'vitest'
import { isPlayerBareHanded } from '../equipment/UnarmedMastery'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createInitialSessionSlices, parseAndValidateRestoreBundle } from '../orchestration/SessionRestoreHelper'
import { EQUIPMENT_V3_MODULE_ID, type EquipmentV3State } from '../equipment/EquipmentV3Module'
import { ORIGINS_CATALOG } from '../../data/character/originsCatalog'
import { STARTER_ZONE_DEF } from '../../data/maps/starterZoneManifest'
import { VO_MON_BASIC_KIT_ID } from '../../data/martial-arts/voMonBasicKit'
import { resolveMerchantScrollId, STARTER_MERCHANT_CATALOG } from '../../data/shops/starterMerchantCatalog'
import { buyFromStarterMerchant, createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import {
  applyCharacterCreationToSlices,
  FEMALE_HAIR_IDS,
  FEMALE_OUTFIT_IDS,
  getHairIdsForGender,
  getOutfitIdsForGender,
  MALE_HAIR_IDS,
  MALE_OUTFIT_IDS,
  pickRandomWuxiaName,
  rollCharacterCreationFate,
  resolveSpritePackIdForGender,
} from './CharacterCreationSystem'
import { STARTER_XINFA_ROOT_NODE_ID, STARTER_XINFA_SCROLL_ID } from '../xinfa/XinfaContracts'

describe('CharacterCreationSystem', () => {
  it('picks curated male and female Wuxia names and resolves gender sprite packs, 12 hairs, and 20 outfits', () => {
    expect(resolveSpritePackIdForGender('male')).toBe('vo_mon_nam_ba026')
    expect(resolveSpritePackIdForGender('female')).toBe('vo_mon_nu_dd001')
    expect(MALE_HAIR_IDS).toHaveLength(6)
    expect(FEMALE_HAIR_IDS).toHaveLength(6)
    expect(MALE_OUTFIT_IDS).toHaveLength(10)
    expect(FEMALE_OUTFIT_IDS).toHaveLength(10)
    expect(getHairIdsForGender('female')).toEqual(FEMALE_HAIR_IDS)
    expect(getOutfitIdsForGender('male')).toEqual(MALE_OUTFIT_IDS)

    // Verify all 6 Origins define completely unique per-gender (outfitId, hairId) wardrobes with zero sharing.
    for (const gender of ['male', 'female'] as const) {
      const outfits = ORIGINS_CATALOG.map((o) => o.wardrobe[gender].outfitId)
      const hairs = ORIGINS_CATALOG.map((o) => o.wardrobe[gender].hairId)
      expect(new Set(outfits).size).toBe(6)
      expect(new Set(hairs).size).toBe(6)
    }

    const maleName = pickRandomWuxiaName('male', () => 0.1)
    const femaleName = pickRandomWuxiaName('female', () => 0.5)
    expect(maleName.length).toBeGreaterThanOrEqual(4)
    expect(femaleName.length).toBeGreaterThanOrEqual(4)
    expect(maleName).not.toBe(femaleName)
  })

  it('rolls Ngo Tinh + Phuc Duyen = 10 cleanly and avoids repeating previous wuXing on reroll', () => {
    expect(ORIGINS_CATALOG).toHaveLength(6)
    const first = rollCharacterCreationFate(() => 0.3)
    expect(first.wuXing + first.fuYuan).toBe(10)
    expect(first.wuXing).toBeGreaterThanOrEqual(0)
    expect(first.fuYuan).toBeGreaterThanOrEqual(0)

    const second = rollCharacterCreationFate(() => 0.3, first.wuXing)
    expect(second.wuXing + second.fuYuan).toBe(10)
    expect(second.wuXing).not.toBe(first.wuXing)
  })

  it('applies Xuat Than Luc Can bonuses (base 0) + Ngo Tinh/Phuc Duyen = 10 and preserves save bundle schema validity', () => {
    const registry = createDefaultMartialSectRegistry()
    const nowMs = 1_700_000_000_000

    for (const gender of ['male', 'female'] as const) {
      const slices = createInitialSessionSlices(nowMs, STARTER_ZONE_DEF)
      const isFemale = gender === 'female'
      applyCharacterCreationToSlices(slices, {
        characterName: '  Lục Thanh Phong  ',
        gender,
        hairId: isFemale ? 'hair_da004' : 'hair_ba010',
        outfitId: isFemale ? 'outfit_da004' : 'outfit_ba007',
        originId: isFemale ? 'thuong_gia' : 'vo_gia',
        wuXing: 6,
        fuYuan: 4,
      })

      expect(slices.player.characterName).toBe('Lục Thanh Phong')
      expect(slices.player.characterCreated).toBe(true)
      expect(slices.player.originId).toBe(isFemale ? 'thuong_gia' : 'vo_gia')
      expect(slices.player.starterWeaponType).toBeUndefined()
      expect(slices.player.spritePackId).toBe('hero_mortal_auth')
      expect(slices.unitStatsV3?.layer0BaseStats.wuXing).toBe(6)
      expect(slices.unitStatsV3?.layer0BaseStats.fuYuan).toBe(4)
      expect(slices.unitStatsV3?.layer0WeaponMasteries).toEqual({
        quyen: 0, kiem: 0, dao: 0, con: 0, amkhi: 0, amluat: 0,
      })
      if (isFemale) {
        // thuong_gia: +3 jingJue, +3 zhiJue, +2 shenFa, +2 neiLi & +150 starter Silver
        expect(slices.unitStatsV3?.layer0BaseStats.tiLi).toBe(0)
        expect(slices.unitStatsV3?.layer0BaseStats.genGu).toBe(0)
        expect(slices.unitStatsV3?.layer0BaseStats.jingJue).toBe(3)
        expect(slices.unitStatsV3?.layer0BaseStats.zhiJue).toBe(3)
        expect(slices.equipment?.silver).toBe(150)
      } else {
        // vo_gia: +4 genGu, +4 tiLi, +2 shenFa
        expect(slices.unitStatsV3?.layer0BaseStats.genGu).toBe(4)
        expect(slices.unitStatsV3?.layer0BaseStats.tiLi).toBe(4)
        expect(slices.unitStatsV3?.layer0BaseStats.shenFa).toBe(2)
        expect(slices.unitStatsV3?.layer0BaseStats.neiLi).toBe(0)
      }
      expect(slices.combat.equippedCombatKitId).toBe(VO_MON_BASIC_KIT_ID)
      expect(slices.progression?.ownedCombatHeartMethodIds).toContain(VO_MON_BASIC_KIT_ID)
      expect(slices.progression?.selectedTalentIds).toEqual([])
      const expectedWeaponId = isFemale ? 'thien_co_kim_bong_t0' : 'chan_vo_co_kiem_t0'
      const expectedWeaponType = isFemale ? 'spear_staff' : 'sword'
      expect(slices.equipment?.equipped.weapon?.templateId).toBe(expectedWeaponId)
      expect(slices.equipment?.equipped.weapon?.weaponType).toBe(expectedWeaponType)
      expect(slices.equipment?.equipmentPages?.['0']?.weapon?.templateId).toBe(expectedWeaponId)
      expect(isPlayerBareHanded(slices.equipment)).toBe(false)
      expect(slices.xinfaV3?.xinfaDeck.mainScrollId).toBe(STARTER_XINFA_SCROLL_ID)
      expect(slices.xinfaV3?.scrollGraphsById[STARTER_XINFA_SCROLL_ID]?.nodeLevels).toEqual({
        [STARTER_XINFA_ROOT_NODE_ID]: 1,
      })
      if (isFemale) {
        expect(slices.xinfaV3?.equippedSkillLoadout).toEqual({
          slot1: 'skill_basic_con_phap',
          slot2: null,
          slot3: null,
          slot4: null,
          slotQ: null,
        })
      } else {
        expect(slices.xinfaV3?.equippedSkillLoadout).toEqual({
          slot1: 'skill_basic_kiem_phap',
          slot2: null,
          slot3: null,
          slot4: null,
          slotQ: null,
        })
      }

      const verified = parseAndValidateRestoreBundle(
        { version: 3, savedAtMs: nowMs, slices },
        registry,
      )
      expect(verified.ok, verified.errors.join('; ')).toBe(true)
    }

    // Verify all 6 Origins receive matching Postnatal weapon, co_ban_noi_cong, ONLY [1] basic skill, fixed wardrobe, and silent post-creation fate roll when omitted.
    const expectedOriginMap: Readonly<Record<string, { weapon: string; skill: string }>> = {
      phat_dao_duyen: { weapon: 'starter_fist_t0', skill: 'skill_basic_quyen_phap' },
      du_hiep: { weapon: 'iron_dao_t0', skill: 'skill_basic_dao_phap' },
      y_gia: { weapon: 'starter_dual_dagger_t0', skill: 'skill_basic_am_khi' },
      thuong_gia: { weapon: 'thien_co_kim_bong_t0', skill: 'skill_basic_con_phap' },
      thu_sinh: { weapon: 'starter_hidden_flute_t0', skill: 'skill_basic_tieu_phap' },
      vo_gia: { weapon: 'chan_vo_co_kiem_t0', skill: 'skill_basic_kiem_phap' },
    }
    for (const origin of ORIGINS_CATALOG) {
      for (const gender of ['male', 'female'] as const) {
        const slices = createInitialSessionSlices(nowMs, STARTER_ZONE_DEF)
        applyCharacterCreationToSlices(
          slices,
          {
            characterName: `Hero ${origin.id}`,
            gender,
            originId: origin.id,
          },
          () => 0.35,
        )
        const kit = origin.starterKit
        const expected = expectedOriginMap[origin.id]!
        expect(kit.starterWeaponTemplateId).toBe(expected.weapon)
        expect(kit.autoSkillId).toBe(expected.skill)
        expect(slices.equipment?.equipped.weapon?.templateId).toBe(expected.weapon)
        expect(slices.equipment?.equipped.weapon?.weaponType).toBe(kit.weaponQualification)
        expect(slices.player.hairId).toBe(origin.wardrobe[gender].hairId)
        expect(slices.player.outfitId).toBe(origin.wardrobe[gender].outfitId)
        expect(slices.xinfaV3?.xinfaDeck.mainScrollId).toBe(STARTER_XINFA_SCROLL_ID)
        expect(slices.xinfaV3?.scrollGraphsById[STARTER_XINFA_SCROLL_ID]?.nodeLevels).toEqual({
          [STARTER_XINFA_ROOT_NODE_ID]: 1,
        })
        expect(slices.xinfaV3?.learnedSkillIds).toEqual([expected.skill])
        expect(slices.xinfaV3?.equippedSkillLoadout).toEqual({
          slot1: expected.skill,
          slot2: null,
          slot3: null,
          slot4: null,
          slotQ: null,
        })
        const wx = slices.unitStatsV3!.layer0BaseStats.wuXing
        const fy = slices.unitStatsV3!.layer0BaseStats.fuYuan
        expect(wx + fy).toBe(10)
        expect(wx).toBeGreaterThanOrEqual(0)
        expect(fy).toBeGreaterThanOrEqual(0)
      }
    }

    // Verify Thuong Hoi offers the 3 tier-2 Giang Ho Heart Method scroll manuals at 280-350 Silver with bespoke book icons.
    const manualScrollIds = [
      'giang_ho_ngu_phong_kiem_quyet',
      'giang_ho_cuong_phong_dao_phap',
      'giang_ho_huyen_am_tieu_phap',
    ] as const
    const merchantSlice = createDefaultEquipmentSlice(1200)
    for (const scrollId of manualScrollIds) {
      const entry = STARTER_MERCHANT_CATALOG.find((e) => resolveMerchantScrollId(e.entryId) === scrollId)
      expect(entry, `Missing Thuong Hoi scroll manual for ${scrollId}`).toBeDefined()
      expect(entry!.iconPath).toBe(`/assets/ui/wuxia-ui/xinfa/books/${scrollId}.png`)
      expect(entry!.silverPrice).toBeGreaterThanOrEqual(280)
      expect(entry!.silverPrice).toBeLessThanOrEqual(350)
      const res = buyFromStarterMerchant({
        slice: merchantSlice,
        entryId: entry!.entryId,
        playerRealmId: 'postnatal',
        instanceId: `inst_${scrollId}`,
      })
      expect(res.ok).toBe(true)
    }

    expect(() =>
      applyCharacterCreationToSlices(createInitialSessionSlices(nowMs, STARTER_ZONE_DEF), {
        characterName: 'Sai Trang Phục',
        gender: 'female',
        hairId: 'hair_ba010',
        outfitId: 'outfit_da004',
        originId: 'vo_gia',
        wuXing: 5,
        fuYuan: 5,
      }),
    ).toThrow()
  })

  it('wires SessionCoordinator.startNewCharacter into GameKernel V3, WS3D visuals, and starter combat', () => {
    const voGiaOrigin = ORIGINS_CATALOG.find((o) => o.id === 'vo_gia')!
    for (const gender of ['male', 'female'] as const) {
      const coordinator = new SessionCoordinator()
      const isFemale = gender === 'female'
      const draft = {
        characterName: 'Mộ Trường Ca',
        gender,
        originId: 'vo_gia' as const,
      }
      const envelope = coordinator.startNewCharacter(draft, 1_700_000_000_000)
      expect(envelope.version).toBe(3)
      const detached = coordinator.getDetachedSlices()
      expect(detached.combat.equippedCombatKitId).toBe(VO_MON_BASIC_KIT_ID)
      expect(detached.wuxiaContent?.cosmeticGacha.equippedOutfitId).toBe(
        isFemale ? 'outfit_vo_mon_nu_default' : 'outfit_vo_mon_nam_default',
      )
      expect(detached.wuxiaContent?.cosmeticGacha.outfitTokens).toBe(0)
      expect(detached.wuxiaContent?.cosmeticGacha.cosmeticSilk).toBe(0)
      expect((detached.unitStatsV3?.layer0BaseStats.wuXing ?? 0) + (detached.unitStatsV3?.layer0BaseStats.fuYuan ?? 0)).toBe(10)

      const eqV3 = coordinator.kernel.getDetachedSlice<EquipmentV3State>(EQUIPMENT_V3_MODULE_ID)!
      expect(eqV3.equipped.weapon?.weaponType).toBe('kiem')

      const initialSnap = coordinator.getSnapshot()
      expect(initialSnap.zoneId).toBe('tieu_vien_gia_vien')
      expect(initialSnap.player.displayName).toBe('Mộ Trường Ca')
      expect(initialSnap.player.hairId).toBe(voGiaOrigin.wardrobe[gender].hairId)
      expect(initialSnap.player.outfitId).toBe(voGiaOrigin.wardrobe[gender].outfitId)
      expect(initialSnap.skillSlots.find((s) => s.slotId === 'auto')?.skillId).toBe('skill_basic_kiem_phap')
      expect(initialSnap.skillSlots.find((s) => s.slotId === 'auto')?.locked).toBe(false)
      expect(initialSnap.skillSlots.find((s) => s.slotId === 'special')?.locked).toBe(true)
      expect(initialSnap.skillSlots.find((s) => s.slotId === 'agile')?.locked).toBe(true)
      expect(initialSnap.skillSlots.find((s) => s.slotId === 'ultimate')?.locked).toBe(true)

      // Boat travel requires a harbor destination; horse relays cannot leave the island directly.
      expect(coordinator.teleportViaBoat('zone_starter_courtyard')).toEqual({
        ok: false,
        reason: 'destination_has_no_boat_harbor',
      })
      const withMainlandRelay = coordinator.getDetachedSlices()
      withMainlandRelay.world.unlockedRelayStationIds.push('relay_thanh_phong_nam_mon')
      if (withMainlandRelay.equipment) withMainlandRelay.equipment.silver = 50
      expect(
        coordinator.restoreAndSettle(
          { version: 3, savedAtMs: 1_700_000_000_000, slices: withMainlandRelay },
          1_700_000_000_000,
        ).restored,
      ).toBe(true)
      expect(coordinator.fastTravelRelay('relay_thanh_phong_nam_mon')).toEqual({
        ok: false,
        reason: 'island_requires_boat_travel',
      })
      // Sail from Du Tien Dao to Gia Hung harbor, then horse-relay to Thanh Phong Thon dojo.
      expect(coordinator.teleportViaBoat('town_gia_hung')).toEqual({
        ok: true,
        destinationZoneId: 'town_gia_hung',
      })
      expect(coordinator.getDetachedSlices().equipment?.silver).toBe(50)
      expect(coordinator.fastTravelRelay('relay_thanh_phong_nam_mon')).toEqual({
        ok: true,
        destinationZoneId: 'zone_starter_courtyard',
      })
      const combatSnap = coordinator.getSnapshot()
      const dummy = combatSnap.enemies.find((e) => e.templateId === 'moc_nhan_za001') ?? combatSnap.enemies[0]!
      coordinator.dispatchCommand({ kind: 'select_target', actorId: dummy.id, engage: true })
      coordinator.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true })

      let landedDamage = false
      let sawWrongWeapon = false
      for (let i = 0; i < 160; i += 1) {
        const snap = coordinator.stepFrame(50)
        if (snap.vfxEvents.some((ev) => ev.burstKind === 'wrong_weapon')) sawWrongWeapon = true
        const liveDummy = snap.enemies.find((e) => e.id === dummy.id)
        if (liveDummy && liveDummy.hp < liveDummy.maxHp) {
          landedDamage = true
          break
        }
      }
      expect(sawWrongWeapon).toBe(false)
      expect(landedDamage).toBe(true)
    }
  })
})
