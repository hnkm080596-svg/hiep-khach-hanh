// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { M5ActionCommand } from '@/core/orchestration/SessionM5Actions'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import CongTuongForgePanel from '@/components/equipment/CongTuongForgePanel.vue'
import JiangHuChroniclePanel from '@/components/jianghu/JiangHuChroniclePanel.vue'
import ConsignmentMarketTab from '@/components/profession/ConsignmentMarketTab.vue'
import ConsignmentPostForm from '@/components/profession/ConsignmentPostForm.vue'
import WorldHudHeader from './WorldHudHeader.vue'
import WorldZoneMinimap from './WorldZoneMinimap.vue'
import { createWorldM5Controller } from './useWorldM5Controller'

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
}

function mountReactiveComp(component: Component, propsObj: Record<string, unknown>) {
  const host = document.createElement('div')
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(createTestI18n())
  app.mount(host)
  return { host, state, unmount: () => app.unmount() }
}

describe('M5 JiangHu Chronicle UI, Titles, Gacha Swap, Wave 2 HUD & M4 UI Polish', () => {
  it('completes quests, branching side quest, random encounter, achievements, titles, and full model swap with 0 missing i18n keys', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()

    const wallMs = 1_700_000_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
      random: () => 0.5,
    })
    coordinator.bootOrRestore()

    // Grant 2 relays unlocked + 20 silver/silk via natural achievement path for deterministic testing.
    const seeded = coordinator.getDetachedSlices()
    seeded.world.unlockedRelayStationIds = ['relay_thanh_phong_nam_mon', 'relay_town_gia_hung']
    const saved = { ...coordinator.saveNow(), slices: seeded }
    let env: unknown = saved
    const liveCoord = new SessionCoordinator({
      timeAuthority: coordinator.timeAuthority,
      random: () => 0.5,
      storage: { loadRaw: () => env, saveRaw: (e) => (env = e) },
    })
    liveCoord.bootOrRestore()

    const m5Controller = createWorldM5Controller({
      hudStore,
      getCoordinator: () => liveCoord,
      onAfterMutation: () => {},
    })
    m5Controller.openOrToggleDrawer()
    expect(hudStore.activeM2Drawer).toBe('jianghu_chronicle')
    expect(hudStore.m5Snapshot).not.toBeNull()

    const mounted = mountReactiveComp(JiangHuChroniclePanel, {
      m5Snapshot: hudStore.m5Snapshot,
      currentZoneId: 'zone_starter_courtyard',
      playerRealmId: 'postnatal',
      playerSectId: null,
      marketSlotBonus: 0,
      nowMs: wallMs,
      statusKey: hudStore.m5StatusKey,
      wardrobeUnlocked: false,
      onAction: (cmd: M5ActionCommand) => {
        m5Controller.handleM5Action(cmd)
        mounted.state.m5Snapshot = hudStore.m5Snapshot
        mounted.state.statusKey = hudStore.m5StatusKey
      },
    })

    expect(mounted.host.querySelector('[data-testid="prologue-guide-panel"]')).not.toBeNull()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="m5-tab-quests"]')?.click()
    await nextTick()
    // Quest tab checks: Daily Nhan Du board, 4 canonical categories, ZERO rumor echo boxes or "Nhan Ky Ngo" claim UI (#6 + B2).
    expect(mounted.host.querySelector('[data-testid="daily-nhan-du-board"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="badge-zero-equipment-rolls"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="server-encounter-box"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="active-encounter-box"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-server-encounter-claim"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-encounter-claim"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-encounter-dismiss"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="quest-filter-main_story"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-trigger-encounter"]')).toBeNull()

    // Undiscovered RQ-* encounters remain hidden inside quest-filter-random until discovered in 3D.
    ;(mounted.host.querySelector('[data-testid="quest-filter-random"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="quest-random-empty-archive"]')).not.toBeNull()
    expect(mounted.host.querySelector('.quest-empty-cap')?.textContent).toContain('0 / 2')
    expect(mounted.host.querySelector('.quest-empty-cap')?.textContent).not.toContain('0 / 5')
    expect(mounted.host.querySelector('[data-testid="quest-card-RQ-COM-01"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="quest-card-RQ-LEG-01"]')).toBeNull()
    ;(mounted.host.querySelector('[data-testid="quest-filter-recurring_daily"]') as HTMLButtonElement).click()
    await nextTick()

    // Core branching UQ-01 works cleanly via M5 actions while live UI stays on the 4 canonical groups.
    expect(m5Controller.handleM5Action({ kind: 'quest_accept', questId: 'UQ-01' }).ok).toBe(true)
    expect(m5Controller.handleM5Action({ kind: 'quest_claim', questId: 'UQ-01', branchId: 'duel_honor' }).ok).toBe(true)
    mounted.state.m5Snapshot = hudStore.m5Snapshot
    await nextTick()
    expect(hudStore.m5Snapshot?.wuxiaContent.unlockedTitleIds).toContain('title_doc_hanh_hiep')

    // Online random encounter roll + claim using deterministic common roll resolves cleanly and reveals discovered legendary cards in archive.
    const encCoord = new SessionCoordinator({
      timeAuthority: coordinator.timeAuthority,
      random: () => 0.15,
    })
    encCoord.bootOrRestore()
    expect(encCoord.performM5Action({ kind: 'encounter_trigger_online', activitySource: 'zone_transition' }).ok).toBe(true)
    expect(encCoord.performM5Action({ kind: 'encounter_resolve', action: 'claim' }).ok).toBe(true)
    expect(encCoord.getM5Snapshot().wuxiaContent.randomEncounters.commonClaimedToday).toBe(1)

    const legMounted = mountReactiveComp(JiangHuChroniclePanel, {
      m5Snapshot: {
        ...encCoord.getM5Snapshot(),
        wuxiaContent: {
          ...encCoord.getM5Snapshot().wuxiaContent,
          questReceipts: {
            ...encCoord.getM5Snapshot().wuxiaContent.questReceipts,
            'RQ-LEG-01': { questId: 'RQ-LEG-01', claimedAtMs: wallMs },
          },
        },
      },
      currentZoneId: 'zone_starter_courtyard',
      playerRealmId: 'postnatal',
      playerSectId: null,
      marketSlotBonus: 0,
      nowMs: wallMs,
      wardrobeUnlocked: false,
      onAction: () => {},
    })
    legMounted.host.querySelector<HTMLButtonElement>('[data-testid="m5-tab-quests"]')?.click()
    await nextTick()
    ;(legMounted.host.querySelector('[data-testid="quest-filter-random"]') as HTMLButtonElement).click()
    await nextTick()
    expect(legMounted.host.querySelector('[data-testid="quest-card-RQ-LEG-01"]')).not.toBeNull()
    expect(legMounted.host.querySelector('[data-testid="quest-card-RQ-LEG-02"]')).toBeNull()
    legMounted.unmount()

    // Achievements tab: 3x3 paginated grid (9 per page), summary bar removed, claim action works, and Titles live in dedicated m5-tab-titles.
    ;(mounted.host.querySelector('[data-testid="m5-tab-achievements"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="badge-consignment-slot-bonus"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="achievements-summary-line"]')).toBeNull()
    expect(mounted.host.querySelectorAll('[data-testid^="achievement-card-"]')).toHaveLength(9)
    expect(mounted.host.querySelector('[data-testid="ach-page-label"]')?.textContent?.trim()).toBe('1/3')
    const insightBeforeAch = liveCoord.getDetachedSlices().player.insightCurrent
    ;(mounted.host.querySelector('[data-testid="btn-achievement-claim-ach_relay_pioneer"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m5Snapshot?.wuxiaContent.cosmeticGacha.cosmeticSilk).toBe(0)
    expect(hudStore.m5Snapshot?.wuxiaContent.cosmeticGacha.outfitTokens).toBe(0)
    expect(liveCoord.getDetachedSlices().player.insightCurrent).toBeGreaterThanOrEqual(insightBeforeAch + 80)

    // Dedicated Titles tab: equip unlocked title & unequip toggle cleanly.
    ;(mounted.host.querySelector('[data-testid="m5-tab-titles"]') as HTMLButtonElement).click()
    await nextTick()
    ;(mounted.host.querySelector('[data-testid="btn-equip-title-title_doc_hanh_hiep"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m5Snapshot?.wuxiaContent.equippedTitleId).toBe('title_doc_hanh_hiep')
    expect(mounted.host.querySelector('[data-testid="btn-unequip-title"]')).not.toBeNull()

    // Wardrobe tab is cleanly locked ("Chua Mo") by default under v3.2 #8; unlocked preview still passes 0-P2W + full model swap.
    ;(mounted.host.querySelector('[data-testid="m5-tab-wardrobe"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="wardrobe-locked-placeholder"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-gacha-pull-1"]')).toBeNull()

    // First-Launch Wardrobe/Gacha lock: even if preview UI buttons render, backend SessionM5Actions rejects gacha_pull, gacha_exchange_silk, and outfit_equip cleanly!
    const wardrobeSeed = liveCoord.getDetachedSlices()
    wardrobeSeed.wuxiaContent!.cosmeticGacha.outfitTokens = 3
    wardrobeSeed.wuxiaContent!.cosmeticGacha.cosmeticSilk = 40
    liveCoord.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: wardrobeSeed }, wallMs)
    m5Controller.syncM5Projection()
    mounted.state.m5Snapshot = hudStore.m5Snapshot
    mounted.state.wardrobeUnlocked = true
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="badge-zero-p2w"]')).not.toBeNull()
    const tokensBefore = hudStore.m5Snapshot?.wuxiaContent.cosmeticGacha.outfitTokens ?? 0
    const initialOutfitId = liveCoord.getDetachedSlices().player.outfitId
    const initialSpritePackId = liveCoord.getSnapshot().player.spritePackId
    ;(mounted.host.querySelector('[data-testid="btn-gacha-pull-1"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m5Snapshot?.wuxiaContent.cosmeticGacha.outfitTokens).toBe(tokensBefore)
    expect(mounted.host.querySelector('[data-testid="gacha-recent-pulls"]')).toBeNull()

    const exchangeNuBtn = mounted.host.querySelector(
      '[data-testid="btn-exchange-silk-outfit_vo_mon_nu_default"]',
    ) as HTMLButtonElement | null
    if (exchangeNuBtn) {
      exchangeNuBtn.click()
      await nextTick()
    }
    expect(hudStore.m5Snapshot?.wuxiaContent.cosmeticGacha.cosmeticSilk).toBe(40)
    expect(mounted.host.querySelector('[data-testid="btn-equip-outfit-outfit_vo_mon_nu_default"]')).toBeNull()
    expect(m5Controller.handleM5Action({ kind: 'outfit_equip', outfitId: 'outfit_vo_mon_nu_default' })).toEqual({
      ok: false,
      reason: 'wardrobe_gacha_locked',
    })
    expect(liveCoord.getSnapshot().player.spritePackId).toBe(initialSpritePackId)
    expect(liveCoord.getDetachedSlices().player.outfitId).toBe(initialOutfitId)
    mounted.unmount()

    // HUD Header: Concept B omits Top-Right Realm/Sect/Title pill cleanly while preserving clock & currencies.
    const header = mountReactiveComp(WorldHudHeader, {
      activeRealmId: 'innate',
      activeSectId: 'vo_dang',
      equippedTitleId: hudStore.m5Snapshot?.wuxiaContent.equippedTitleId,
    })
    expect(header.host.querySelector('[data-testid="hud-identity-seal"]')).toBeNull()
    expect(header.host.querySelector('[data-testid="hud-player-title"]')).toBeNull()
    expect(header.host.querySelector('[data-testid="hud-sect"]')).toBeNull()
    expect(header.host.querySelector('[data-testid="hud-world-clock"]')).not.toBeNull()
    header.unmount()

    const zoneDef = (await import('@/core/world/WorldZoneRegistry')).getWorldZone
    const minimap = mountReactiveComp(WorldZoneMinimap, {
      zone: zoneDef('town_lac_duong')!,
      playerPos: { x: 100, y: 100 },
    })
    expect(minimap.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(
      viLocale.world.lacDuongTown,
    )
    minimap.state.zone = zoneDef('road_so_cap_giang_nam')!
    await nextTick()
    expect(minimap.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(
      viLocale.world.roadSoCap,
    )
    minimap.state.zone = zoneDef('sect_vo_dang')!
    await nextTick()
    expect(minimap.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(
      viLocale.world.voDangSect,
    )
    minimap.unmount()

    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('locks ConsignmentMarketTab in Guest mode with zero fake seeded local listings', () => {
    const coord = new SessionCoordinator()
    coord.bootOrRestore()
    const m4Snap = coord.getM4Snapshot()
    const slices = coord.getDetachedSlices()
    expect(m4Snap.activeMarketListings.length).toBe(0)

    const marketHost = mountReactiveComp(ConsignmentMarketTab, {
      m4Snapshot: m4Snap,
      equipment: slices.equipment,
      m4NowMs: coord.timeAuthority.now(),
      onlineSessionActive: false,
    })
    expect(marketHost.host.querySelector('[data-testid="consignment-guest-lock-card"]')).not.toBeNull()
    marketHost.unmount()
  })

  it('supports V3 Six Arts PQ-* acceptance/progress via Real Forging, clamps ConsignmentPostForm qty, and renders expired equipment mail names', async () => {
    const coord = new SessionCoordinator()
    coord.bootOrRestore()
    const slices = coord.getDetachedSlices()
    slices.equipment!.silver = 2_000
    slices.equipment!.materials.quang_sat = 20
    slices.equipment!.materials.than_cui = 20
    slices.equipment!.materials.bp_basic_weapon_postnatal = 3
    slices.equipment!.bag.push({
      instanceId: 'eq_mail_return_1',
      templateId: 'iron_dao_t0',
      nameKey: 'equipment.templates.iron_dao_t0.name',
      slotId: 'weapon',
      weaponType: 'saber',
      tierIndex: 0,
      rarity: 'common',
      baseModifiers: [],
      subAffixes: [],
      origin: 'merchant',
    })
    const env = { ...coord.saveNow(), slices }
    const liveCoord = new SessionCoordinator({
      storage: { loadRaw: () => env, saveRaw: () => {} },
    })
    liveCoord.bootOrRestore()

    // 1. All 5 PQ-* Six Arts quests accept cleanly and progress via Real Forging (zero fake practice button!).
    for (const qId of ['PQ-KIM', 'PQ-MOC', 'PQ-THUY', 'PQ-HOA', 'PQ-THO'] as const) {
      expect(liveCoord.performM5Action({ kind: 'quest_accept', questId: qId })).toEqual({ ok: true })
    }
    let forgeSeq = 0
    const forgeTownHost = mountReactiveComp(CongTuongForgePanel, {
      equipment: liveCoord.getDetachedSlices().equipment,
      currentZoneId: 'town_gia_hung',
      v3Contracts: liveCoord.exportV3UiContracts('solo'),
      onForgeEquipment: (payload: { blueprintId: string; slotId?: 'weapon' | 'helmet' | 'armor' | 'boots' | 'ring' | 'necklace'; weaponType?: 'fist' | 'sword' | 'saber' | 'spear_staff' | 'dual_dagger' | 'hidden_flute'; mineralId?: string }) => {
        forgeSeq += 1
        expect(liveCoord.forgeEquipment({ ...payload, instanceId: `m5_real_forge_${forgeSeq}` }).ok).toBe(true)
        forgeTownHost.state.equipment = liveCoord.getDetachedSlices().equipment
        forgeTownHost.state.v3Contracts = liveCoord.exportV3UiContracts('solo')
      },
    })
    // Fake practice button is completely purged.
    expect(forgeTownHost.host.querySelector('[data-testid="btn-forge-practice-cong-tuong"]')).toBeNull()
    ;(forgeTownHost.host.querySelector('[data-testid="forge-mode-craft"]') as HTMLButtonElement).click()
    await nextTick()
    const craftBtn = forgeTownHost.host.querySelector<HTMLButtonElement>('[data-testid="btn-forge-craft-equipment"]')!
    expect(craftBtn).not.toBeNull()
    let fakeNow = 2_000
    const queue: FrameRequestCallback[] = []
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow)
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { queue.push(cb); return queue.length })
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    for (let i = 0; i < 3; i += 1) {
      craftBtn.click()
      await nextTick()
      ;(forgeTownHost.host.querySelector('[data-testid="btn-craft-start"]') as HTMLButtonElement).click()
      await nextTick()
      for (let tick = 0; tick < 80 && forgeTownHost.host.querySelector('[data-testid="craft-countdown-overlay"]'); tick += 1) {
        fakeNow += 50
        queue.shift()?.(fakeNow)
        await nextTick()
      }
      for (let s = 0; s < 6; s += 1) {
        for (let tick = 0; tick < 30; tick += 1) {
          fakeNow += 40
          queue.shift()?.(fakeNow)
          await nextTick()
          const ind = Number(forgeTownHost.host.querySelector('[data-testid="forge-minigame-indicator"]')?.getAttribute('data-indicator') ?? 0)
          if (ind >= 0.35 && ind <= 0.65) break
        }
        forgeTownHost.host.querySelector<HTMLButtonElement>('[data-testid="btn-forge-minigame-action"]')?.click()
        await nextTick()
      }
      forgeTownHost.host.querySelector<HTMLButtonElement>('[data-testid="btn-forge-minigame-claim"]')?.click()
      await nextTick()
    }
    perfSpy.mockRestore()
    rafSpy.mockRestore()
    cancelSpy.mockRestore()
    forgeTownHost.unmount()

    const pqKim = liveCoord.getM5Snapshot().wuxiaContent.activeQuests.find((q) => q.questId === 'PQ-KIM')
    expect(pqKim?.progressCount).toBe(3)
    expect(pqKim?.readyToClaim).toBe(true)
    expect(liveCoord.performM5Action({ kind: 'quest_claim', questId: 'PQ-KIM' }).ok).toBe(true)

    // 2. Wave 1 Launch Lock gates ConsignmentMarketTab cleanly, while ConsignmentPostForm clamps over-stock qty and resets to 1 on equipment switch.
    const m4Snap = liveCoord.getM4Snapshot()
    m4Snap.professionEconomy.marketMail.push({
      mailId: 'mail_expired_eq_1',
      kind: 'expired_return',
      silverAmount: 0,
      refundDepositSilver: 0,
      quantity: 1,
      equipmentItem: liveCoord.getDetachedSlices().equipment!.bag[0],
      createdAtMs: 1_000,
      expiresAtMs: 100_000_000,
      claimed: false,
    })
    const remainingIron = liveCoord.getDetachedSlices().equipment!.materials.quang_sat ?? 0
    const marketHost = mountReactiveComp(ConsignmentMarketTab, {
      m4Snapshot: m4Snap,
      equipment: liveCoord.getDetachedSlices().equipment,
      m4NowMs: 2_000,
      mailPopoverOpen: true,
      onlineSessionActive: true,
    })
    expect(marketHost.host.querySelector('[data-testid="consignment-guest-lock-card"]')).not.toBeNull()
    marketHost.unmount()

    const postFormHost = mountReactiveComp(ConsignmentPostForm, {
      equipment: liveCoord.getDetachedSlices().equipment!,
      m4NowMs: 2_000,
    })
    const qtyInput = postFormHost.host.querySelector<HTMLInputElement>('[data-testid="input-listing-qty"]')!
    qtyInput.value = '99'
    qtyInput.dispatchEvent(new Event('input'))
    await nextTick()
    expect(Number(qtyInput.value)).toBe(remainingIron)

    ;(postFormHost.host.querySelector('[data-testid="btn-listing-kind-equipment"]') as HTMLButtonElement).click()
    await nextTick()
    expect(Number(qtyInput.value)).toBe(1)
    postFormHost.unmount()
  })
})
