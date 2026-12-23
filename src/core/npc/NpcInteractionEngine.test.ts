import { describe, expect, it, vi } from 'vitest'
import {
  NPC_GIFT_ITEM_CATALOG,
  NPC_DIALOGUE_PROFILES,
  resolveNpcDialogueProfile,
} from '@/data/npcs/npcDialogueRegistry'
import {
  buildNpcPortSummary,
  clampNpcAffinity,
  evaluateImpartOffers,
  evaluateNpcCondition,
  evaluateNpcGift,
  executeNpcImpartOffer,
  initiateNpcFriendlySpar,
  resolveDialogueNode,
  resolveGiftCategory,
  selectDialogueChoice,
} from './NpcInteractionEngine'
import type { NpcDialogueContext } from './NpcDialogueContracts'

function makeContext(overrides: Partial<NpcDialogueContext> = {}): NpcDialogueContext {
  return {
    playerRealmId: 'postnatal',
    activeSectId: null,
    playerOriginId: 'vo_gia',
    affinity: 0,
    completedPrologueStepIds: [],
    ownedScrollIds: [],
    ...overrides,
  }
}

describe('NpcInteractionEngine (5-Port Modular NPC Shell)', () => {
  it('registers all 6 canonical specialist service NPCs plus a clean fallback profile for parked world NPCs', () => {
    expect(NPC_DIALOGUE_PROFILES.length).toBe(6)
    const serviceKinds = new Set(NPC_DIALOGUE_PROFILES.map((p) => p.serviceKind))
    expect(serviceKinds).toEqual(
      new Set([
        'merchant',
        'forge',
        'mount_merchant',
        'escort_agency',
        'relay_station',
        'sect_gate',
      ]),
    )

    // Canonical & alias lookups
    expect(resolveNpcDialogueProfile('npc_gia_hung_merchant').serviceKind).toBe('merchant')
    expect(resolveNpcDialogueProfile('npc_lac_duong_merchant').serviceKind).toBe('merchant')
    expect(resolveNpcDialogueProfile('npc_master_metal').serviceKind).toBe('forge')
    expect(resolveNpcDialogueProfile('npc_ma_phu').serviceKind).toBe('mount_merchant')
    expect(resolveNpcDialogueProfile('npc_lac_duong_escort').serviceKind).toBe('escort_agency')
    expect(resolveNpcDialogueProfile('npc_tram_dich').serviceKind).toBe('relay_station')
    expect(resolveNpcDialogueProfile('npc_gia_hung_thieu_lam_envoy').serviceKind).toBe('sect_gate')
    expect(resolveNpcDialogueProfile('npc_vo_dang_truong_mon').serviceKind).toBe('sect_gate')

    // Fallback profile for any parked world NPC
    const fallback = resolveNpcDialogueProfile('npc_parked_wanderer_99', {
      nameKey: 'npc.thanh_phong_tieu_nhi.name',
      dialogKey: 'npc.thanh_phong_tieu_nhi.dialog',
    })
    expect(fallback.isFallback).toBe(true)
    expect(fallback.dialogueNodes.length).toBeGreaterThanOrEqual(2)
    expect(fallback.giftPreferences.enabled).toBe(true)
    expect(fallback.serviceKind).toBeNull()
  })

  it('evaluates all organic & affiliation condition predicates cleanly without realm gates', () => {
    const predicate = {
      minSelfNeiLi: 45,
      requiredSectId: 'vo_dang',
      minAffinity: 45,
      requiredOriginId: 'thu_sinh' as const,
      requiredPrologueStep: 'PROLOGUE_03',
    }

    const failed = evaluateNpcCondition(predicate, makeContext({ selfNeiLi: 10 }))
    expect(failed.met).toBe(false)
    expect(failed.unmetReasons).toEqual([
      'stat_too_low',
      'sect_mismatch',
      'affinity_too_low',
      'origin_mismatch',
      'prologue_step_incomplete',
    ])

    const passed = evaluateNpcCondition(
      predicate,
      makeContext({
        selfNeiLi: 45,
        activeSectId: 'vo_dang',
        affinity: 50,
        playerOriginId: 'thu_sinh',
        completedPrologueStepIds: ['PROLOGUE_01', 'PROLOGUE_03'],
      }),
    )
    expect(passed.met).toBe(true)
    expect(passed.unmetReasons).toEqual([])
  })

  it('Port 1: resolves multi-turn branching dialogue, gates conditional choices, and applies choice affinity deltas', () => {
    const merchant = resolveNpcDialogueProfile('npc_gia_hung_merchant')

    // Non-merchant origin sees originSalute choice as unavailable
    const nonMerchantCtx = makeContext({ playerOriginId: 'vo_gia', affinity: 10 })
    const rootNonMerchant = resolveDialogueNode(merchant, nonMerchantCtx)
    const originChoiceLocked = rootNonMerchant.choices.find(
      (c) => c.choice.choiceId === 'origin_merchant_salute',
    )
    expect(originChoiceLocked?.available).toBe(false)
    expect(originChoiceLocked?.unmetReasons).toEqual(['origin_mismatch'])

    const blockedPick = selectDialogueChoice({
      profile: merchant,
      ctx: nonMerchantCtx,
      currentNodeId: 'merchant_root',
      choiceId: 'origin_merchant_salute',
    })
    expect(blockedPick.ok).toBe(false)
    expect(blockedPick.reason).toBe('choice_condition_unmet')

    // Thuong Gia origin unlocks the salute choice and gains +6 affinity
    const merchantCtx = makeContext({ playerOriginId: 'thuong_gia', affinity: 10 })
    const okPick = selectDialogueChoice({
      profile: merchant,
      ctx: merchantCtx,
      currentNodeId: 'merchant_root',
      choiceId: 'origin_merchant_salute',
    })
    expect(okPick.ok).toBe(true)
    expect(okPick.nextNodeId).toBe('merchant_origin_kin')
    expect(okPick.newAffinity).toBe(16)
    expect(okPick.affinityDelta).toBe(6)

    // Service trigger choice emits triggerPort='service'
    const servicePick = selectDialogueChoice({
      profile: merchant,
      ctx: merchantCtx,
      currentNodeId: 'merchant_root',
      choiceId: 'open_shop_service',
    })
    expect(servicePick.ok).toBe(true)
    expect(servicePick.triggerPort).toBe('service')
  })

  it('Port 2: matches gifts across all 5 categories, scales affinity, returns bespoke reactions, and clamps 0..100', () => {
    expect(resolveGiftCategory('ruou_nu_nhi_hong', NPC_GIFT_ITEM_CATALOG)).toBe('wines')
    expect(resolveGiftCategory('cam_thao', NPC_GIFT_ITEM_CATALOG)).toBe('herbs')
    expect(resolveGiftCategory('ca_chep_thanh_giang', NPC_GIFT_ITEM_CATALOG)).toBe('fish')
    expect(resolveGiftCategory('tinh_luyen_thiet', NPC_GIFT_ITEM_CATALOG)).toBe('forging_ores')
    expect(resolveGiftCategory('lua_tuyet', NPC_GIFT_ITEM_CATALOG)).toBe('silk')
    expect(clampNpcAffinity(-20)).toBe(0)
    expect(clampNpcAffinity(150)).toBe(100)

    const forge = resolveNpcDialogueProfile('npc_master_metal')
    // Favorite category (forging_ores)
    const favRes = evaluateNpcGift({
      profile: forge,
      materialId: 'tinh_luyen_thiet',
      currentAffinity: 12,
      giftCatalog: NPC_GIFT_ITEM_CATALOG,
    })
    expect(favRes.ok).toBe(true)
    expect(favRes.tier).toBe('favorite')
    expect(favRes.affinityDelta).toBe(18)
    expect(favRes.newAffinity).toBe(30)
    expect(favRes.reactionKey).toBe('npc.dialogue.profiles.forge.gifts.favorite')

    // Liked category (silk)
    const likedRes = evaluateNpcGift({
      profile: forge,
      materialId: 'to_tam',
      currentAffinity: 30,
      giftCatalog: NPC_GIFT_ITEM_CATALOG,
    })
    expect(likedRes.ok).toBe(true)
    expect(likedRes.tier).toBe('liked')
    expect(likedRes.affinityDelta).toBe(10)
    expect(likedRes.newAffinity).toBe(40)

    // Neutral category (fish)
    const neutralRes = evaluateNpcGift({
      profile: forge,
      materialId: 'ca_chep_thanh_giang',
      currentAffinity: 98,
      giftCatalog: NPC_GIFT_ITEM_CATALOG,
    })
    expect(neutralRes.ok).toBe(true)
    expect(neutralRes.tier).toBe('neutral')
    expect(neutralRes.newAffinity).toBe(100)
    expect(neutralRes.affinityDelta).toBe(2)

    // Unknown item rejected cleanly
    const unknownRes = evaluateNpcGift({
      profile: forge,
      materialId: 'nonexistent_stone',
      currentAffinity: 10,
      giftCatalog: NPC_GIFT_ITEM_CATALOG,
    })
    expect(unknownRes.ok).toBe(false)
    expect(unknownRes.reason).toBe('unknown_gift_item')
  })

  it('Port 3: initiates 1-HP friendly spar requests with stopAtHp=1 and enforces spar minAffinity', () => {
    const merchant = resolveNpcDialogueProfile('npc_gia_hung_merchant')
    expect(initiateNpcFriendlySpar(merchant, makeContext())).toEqual({
      ok: false,
      reason: 'spar_unavailable',
    })

    const forge = resolveNpcDialogueProfile('npc_master_metal')
    const locked = initiateNpcFriendlySpar(forge, makeContext({ affinity: 5 }))
    expect(locked.ok).toBe(false)
    if (!locked.ok) {
      expect(locked.reason).toBe('affinity_too_low')
      expect(locked.requiredAffinity).toBe(10)
    }

    const ready = initiateNpcFriendlySpar(forge, makeContext({ affinity: 15 }))
    expect(ready.ok).toBe(true)
    if (ready.ok) {
      expect(ready.request).toEqual({
        kind: 'request_npc_spar',
        npcId: 'npc_master_metal',
        opponentId: 'spar_forge_master',
        stopAtHp: 1,
        recommendedRealm: 'postnatal',
      })
    }
  })

  it('Port 4: evaluates conditional impart offers and invokes decoupled impartHeartMethodScroll(scrollId)', () => {
    const forge = resolveNpcDialogueProfile('npc_master_metal')
    const impartPort = vi.fn(() => ({ ok: true }))

    // Unmet condition (needs affinity >= 30 and PROLOGUE_04)
    const unmetCtx = makeContext({ affinity: 20, completedPrologueStepIds: [] })
    const evalUnmet = evaluateImpartOffers(forge, unmetCtx)
    expect(evalUnmet[0]?.eligible).toBe(false)
    expect(evalUnmet[0]?.unmetReasons).toEqual(['affinity_too_low', 'prologue_step_incomplete'])

    const failExec = executeNpcImpartOffer({
      profile: forge,
      offerId: 'forge_impart_huyen_nguyen',
      ctx: unmetCtx,
      impartHeartMethodScroll: impartPort,
    })
    expect(failExec.ok).toBe(false)
    expect(failExec.reason).toBe('impart_condition_unmet')
    expect(impartPort).not.toHaveBeenCalled()

    // Met condition calls decoupled port cleanly
    const metCtx = makeContext({
      affinity: 35,
      completedPrologueStepIds: ['PROLOGUE_04'],
      ownedScrollIds: ['co_ban_noi_cong'],
    })
    const okExec = executeNpcImpartOffer({
      profile: forge,
      offerId: 'forge_impart_huyen_nguyen',
      ctx: metCtx,
      impartHeartMethodScroll: impartPort,
    })
    expect(okExec).toEqual({ ok: true, scrollId: 'giang_ho_cuong_phong_dao_phap' })
    expect(impartPort).toHaveBeenCalledTimes(1)
    expect(impartPort).toHaveBeenCalledWith('giang_ho_cuong_phong_dao_phap')

    // Already owned scroll rejected without calling port again
    const ownedExec = executeNpcImpartOffer({
      profile: forge,
      offerId: 'forge_impart_huyen_nguyen',
      ctx: makeContext({
        affinity: 60,
        completedPrologueStepIds: ['PROLOGUE_04'],
        ownedScrollIds: ['giang_ho_cuong_phong_dao_phap'],
      }),
      impartHeartMethodScroll: impartPort,
    })
    expect(ownedExec.ok).toBe(false)
    expect(ownedExec.reason).toBe('scroll_already_owned')
    expect(impartPort).toHaveBeenCalledTimes(1)
  })

  it('Port 5 & Summary: exposes all active port capabilities in one clean projection', () => {
    const sectEnvoy = resolveNpcDialogueProfile('npc_gia_hung_thieu_lam_envoy')
    const sectlessSummary = buildNpcPortSummary(
      sectEnvoy,
      makeContext({ playerRealmId: 'innate', affinity: 65, ownedScrollIds: [] }),
    )
    expect(sectlessSummary.hasDialogue).toBe(true)
    expect(sectlessSummary.canGift).toBe(true)
    expect(sectlessSummary.hasSpar).toBe(true)
    expect(sectlessSummary.canSparNow).toBe(true)
    expect(sectlessSummary.hasImpartOffers).toBe(true)
    expect(sectlessSummary.eligibleImpartCount).toBe(0)
    expect(sectlessSummary.serviceKind).toBe('sect_gate')
    expect(sectlessSummary.serviceActionKind).toBe('open_sect_recruitment')

    const shaolinSummary = buildNpcPortSummary(
      sectEnvoy,
      makeContext({ playerRealmId: 'innate', activeSectId: 'thieu_lam', affinity: 65, ownedScrollIds: [] }),
    )
    expect(shaolinSummary.eligibleImpartCount).toBe(1)
    expect(shaolinSummary.impartOffers.find((o) => o.offer.scrollId === 'thieu_lam_thien_tong_van_thu')?.eligible).toBe(true)
    expect(shaolinSummary.impartOffers.find((o) => o.offer.scrollId === 'vo_dang_noi_dan_tam_phap')).toBeUndefined()

    const wudangEnvoy = resolveNpcDialogueProfile('npc_vo_dang_truong_mon')
    const wudangBlocked = buildNpcPortSummary(
      wudangEnvoy,
      makeContext({ playerRealmId: 'innate', activeSectId: 'vo_dang', affinity: 65, selfNeiLi: 10, ownedScrollIds: [] }),
    )
    expect(wudangBlocked.eligibleImpartCount).toBe(0)

    const wudangSummary = buildNpcPortSummary(
      wudangEnvoy,
      makeContext({ playerRealmId: 'innate', activeSectId: 'vo_dang', affinity: 65, selfNeiLi: 45, ownedScrollIds: [] }),
    )
    expect(wudangSummary.eligibleImpartCount).toBe(1)
    expect(wudangSummary.impartOffers.find((o) => o.offer.scrollId === 'vo_dang_noi_dan_tam_phap')?.eligible).toBe(true)
    expect(wudangSummary.impartOffers.find((o) => o.offer.scrollId === 'thieu_lam_thien_tong_van_thu')).toBeUndefined()
  })
})
