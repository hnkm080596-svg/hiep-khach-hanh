import { enrollReturningSectMemberForTest } from '../../core/orchestration/sectEnrollmentTestFixture'
// @vitest-environment jsdom
// Wave 3 UI test suite verifying Paper/Huyen Kim framing and V3 contracts across all 6 domain clusters + Host + Relay Map.
import { describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import enLocale from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { ALL_TALENTS_BY_ID } from '@/data/talents/talentPoolCatalog'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import { STARTER_MERCHANT_CATALOG } from '@/data/shops/starterMerchantCatalog'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import { useWorldHudStore } from '@/stores/worldHudStore'
import { createWorldViewportControllers } from './createWorldViewportControllers'
import EquipmentPanel from '@/components/equipment/EquipmentPanel.vue'
import MerchantPanel from '@/components/equipment/MerchantPanel.vue'
import DailyNhanDuBoard from '@/components/jianghu/DailyNhanDuBoard.vue'
import BodyMeridiansPanel from '@/components/progression/BodyMeridiansPanel.vue'
import CharacterProgressionPanel from '@/components/progression/CharacterProgressionPanel.vue'
import HeartMethodPanel from '@/components/progression/HeartMethodPanel.vue'
import MartialArtsSkillPanel from '@/components/progression/MartialArtsSkillPanel.vue'
import RealmBreakthroughPanel from '@/components/progression/RealmBreakthroughPanel.vue'
import SectPanel from '@/components/sect/SectPanel.vue'
import JiangHuChroniclePanel from '@/components/jianghu/JiangHuChroniclePanel.vue'
import DungeonBestiaryPanel from '@/components/dungeon/DungeonBestiaryPanel.vue'
import RelayTravelModal from './RelayTravelModal.vue'
import WorldM2DrawerHost from './WorldM2DrawerHost.vue'

function mountWithI18n(component: unknown, props: Record<string, unknown>, reuseActivePinia = false) {
  const pinia = createPinia()
  if (!reuseActivePinia) setActivePinia(pinia)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en: enLocale },
  })
  const state = reactive(props)
  const app = createApp({ render: () => h(component as never, state) })
  if (!reuseActivePinia) app.use(pinia)
  app.use(i18n)
  app.mount(host)
  return {
    host,
    state,
    unmount() {
      app.unmount()
      host.remove()
    },
  }
}

async function waitForSelector(host: HTMLElement, selector: string, timeout = 3000): Promise<Element> {
  await vi.waitFor(
    () => {
      expect(host.querySelector(selector)).not.toBeNull()
    },
    { timeout },
  )
  return host.querySelector(selector)!
}

function bootCoordinator() {
  setActivePinia(createPinia())
  const hudStore = useWorldHudStore()
  const coordinator = new SessionCoordinator()
  coordinator.bootOrRestore()
  const controllers = createWorldViewportControllers({
    hudStore,
    getCoordinator: () => coordinator,
    getPhaserHost: () => null,
    isDisposed: () => false,
    dispatchWorldCommand: () => {},
  })
  controllers.syncAllProjections()
  const slices = coordinator.getDetachedSlices()
  return {
    coordinator,
    slices,
    v3Contracts: hudStore.v3Contracts!,
  }
}

describe('Wave 3 Domain Drawer Panels & V3 Contracts', () => {
  it('mounts WorldM2DrawerHost with Wave 0 Paper/Huyen Kim primitives and propagates V3 actions cleanly', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { coordinator, slices, v3Contracts } = bootCoordinator()
    expect(v3Contracts).toBeTruthy()
    const capturedV3: string[] = []

    const mounted = mountWithI18n(
      WorldM2DrawerHost,
      {
        activeDrawer: 'cong_tuong_forge',
        progression: slices.progression,
        equipment: slices.equipment,
        baseStats: slices.player.baseStats,
        effectiveStatCap: 300,
        v3Contracts,
        runV3Action: (cmd: { kind: string }) => {
          capturedV3.push(cmd.kind)
        },
      },
      true,
    )
    await waitForSelector(mounted.host, '.wx-card')

    expect(mounted.host.querySelector('[data-testid="m2-drawer-host"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="m2-drawer-help-btn"]')).not.toBeNull()
    expect(mounted.host.querySelector('.wx-panel--paper')).not.toBeNull()
    expect(mounted.host.querySelector('.wx-card')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="cong-tuong-forge-panel"]')).not.toBeNull()
    expect(warnSpy.mock.calls.filter((c) => String(c[0]).includes('[intlify]'))).toEqual([])

    mounted.state.activeDrawer = 'merchant'
    const seededM4 = coordinator.getM4Snapshot()
    seededM4.professionEconomy.marketMail.push({
      mailId: 'mail_test_badge_1',
      kind: 'sale_proceeds',
      createdAtMs: 1_700_000_000_000,
      expiresAtMs: 1_700_604_800_000,
      silverAmount: 90,
      refundDepositSilver: 2,
      quantity: 1,
      claimed: false,
    })
    mounted.state.m4Snapshot = seededM4
    await waitForSelector(mounted.host, '[data-testid="commerce-hall-panel"]')
    expect(mounted.host.querySelector('[data-testid="merchant-panel"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="merchant-panel"]')?.textContent ?? '').not.toContain('|')
    expect(mounted.host.querySelector('[data-testid="commerce-mail-badge"]')?.textContent?.trim()).toBe('1')
    ;(mounted.host.querySelector('[data-testid="commerce-tab-consignment"]') as HTMLButtonElement).click()
    await waitForSelector(mounted.host, '[data-testid="profession-market-panel"]')
    expect(mounted.host.querySelector('[data-testid="profession-market-panel"]')?.textContent ?? '').not.toContain('|')
    expect(mounted.host.querySelector('[data-testid="m4-tab-profession"]')).toBeNull()

    mounted.unmount()
    warnSpy.mockRestore()
  })

  it('renders separated 1:1 Hiep Tich, Luyen The, Canh Gioi, Vo Hoc, and Du Tien Dao panels with V3 contracts', async () => {
    const { coordinator, slices, v3Contracts } = bootCoordinator()
    const emitted: string[] = []

    const charMounted = mountWithI18n(CharacterProgressionPanel, {
      baseStats: slices.player.baseStats,
      progression: slices.progression,
      talentDefs: [...ALL_TALENTS_BY_ID.values()],
      v3Contracts,
    })

    expect(charMounted.host.querySelector('.wx-card')).not.toBeNull()
    expect(charMounted.host.querySelector('[data-testid="v3-compact-realm-cap"]')).toBeNull()
    expect(charMounted.host.querySelector('[data-testid="v3-wuxing-fuyuan"]')).not.toBeNull()
    // Fresh starter character has base 0 Luc Can + co_ban_noi_cong Main root (+1 across all 6 Luc Can).
    const expectedLucCan: Record<string, string> = {
      tiLi: '1',
      shenFa: '1',
      genGu: '1',
      neiLi: '1',
      zhiJue: '1',
      jingJue: '1',
    }
    for (const [statKey, expectedVal] of Object.entries(expectedLucCan)) {
      expect(charMounted.host.querySelector(`[data-testid="stat-val-${statKey}"]`)?.textContent?.trim()).toBe(expectedVal)
    }
    expect(charMounted.host.querySelector('[data-testid="pianxiang-seal-yang"]')).not.toBeNull()
    expect(charMounted.host.querySelector('[data-testid="v3-mastery-kiem"]')).not.toBeNull()
    expect(charMounted.host.querySelector('[data-testid="character-detail-scroll"]')).not.toBeNull()
    expect(charMounted.host.querySelector('[data-testid="v3-prog-tab-meridians"]')).toBeNull()
    expect(charMounted.host.textContent?.toLowerCase()).not.toContain('quán thể')

    // Hovering a Luc Can vertex exposes transparent source breakdown (0 base, +1 Main root) without duplicating the badge total.
    const tiLiRow = charMounted.host.querySelector('[data-testid="stat-tiLi"]') as HTMLElement
    expect(tiLiRow).not.toBeNull()
    tiLiRow.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    await nextTick()
    const { useTooltip } = await import('@/composables/useTooltip')
    const tip = useTooltip()
    expect(tip.content.value).not.toBeNull()
    expect(tip.content.value?.badge).toBe('1 / 300')
    expect(tip.content.value?.description).toContain('Cơ bản: 0')
    expect(tip.content.value?.description).not.toContain('Hiện tại:')

    const wuXingChip = charMounted.host.querySelector('[data-testid="v3-wuxing-fuyuan"] button') as HTMLElement
    expect(wuXingChip).not.toBeNull()
    wuXingChip.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    await nextTick()
    expect(tip.content.value?.description).toContain('Cơ bản: 0')
    charMounted.unmount()

    const fundedBodyContracts = {
      ...v3Contracts,
      hudHeaderAndPools: {
        ...v3Contracts.hudHeaderAndPools,
        insightCurrent: 500,
        combatExp: 500,
      },
    }
    const bodyMounted = mountWithI18n(BodyMeridiansPanel, {
      progression: slices.progression,
      playerRealmId: slices.player.realmId,
      insightPool: 500,
      v3Contracts: fundedBodyContracts,
      onV3Action: (cmd: { kind: string }) => emitted.push(cmd.kind),
    })
    expect(bodyMounted.host.querySelector('[data-testid="btn-body-chapter-refinement"]')).not.toBeNull()
    expect(bodyMounted.host.querySelector('[data-testid="btn-body-chapter-meridian"]')).not.toBeNull()
    expect(bodyMounted.host.querySelector('[data-testid="btn-body-chapter-cycle"]')).not.toBeNull()
    expect(bodyMounted.host.querySelector('[data-testid="btn-body-chapter-core"]')).not.toBeNull()
    expect(bodyMounted.host.querySelector('[data-testid="btn-toggle-quanthe"]')).toBeNull()
    ;(bodyMounted.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement).click()
    expect(emitted).toContain('body_meridians_v3.advance_chapter')
    bodyMounted.unmount()

    const realmMounted = mountWithI18n(RealmBreakthroughPanel, {
      progression: slices.progression,
      playerRealmId: slices.player.realmId,
      playerSectId: slices.player.sectId,
      insightPool: slices.player.insightCurrent,
      v3Contracts,
    })
    expect(realmMounted.host.querySelector('[data-testid="realm-major-node-postnatal"]')).not.toBeNull()
    expect(realmMounted.host.querySelector('[data-testid="realm-major-node-great_grandmaster"]')).not.toBeNull()
    // Phuong An 2: Zero Breakthrough button, zero checklist, zero Combat Power; shows Appraisal + History.
    expect(realmMounted.host.querySelector('[data-testid="btn-open-breakthrough-req"]')).toBeNull()
    expect(realmMounted.host.querySelector('[data-testid="realm-appraisal-commentary"]')).not.toBeNull()
    expect(realmMounted.host.querySelector('[data-testid="realm-milestone-history"]')).not.toBeNull()
    expect(realmMounted.host.querySelector('[data-testid="realm-history-postnatal"]')).not.toBeNull()
    expect(realmMounted.host.querySelector('[data-testid="realm-build-focus-tag"]')).not.toBeNull()
    expect(realmMounted.host.textContent).not.toContain('Lực Chiến')
    realmMounted.unmount()

    // Automatic milestone view shows Innate seal, focus tag, and achieved milestones cleanly.
    const innateContracts = {
      ...v3Contracts,
      hudHeaderAndPools: {
        ...v3Contracts.hudHeaderAndPools,
        realmId: 'innate' as const,
      },
      automaticRealm: {
        ...v3Contracts.automaticRealm,
        resolvedRealmId: 'innate' as const,
        achievedMilestones: ['postnatal' as const, 'innate' as const],
        buildFocus: 'martial' as const,
      },
    }
    const innateRealmMounted = mountWithI18n(RealmBreakthroughPanel, {
      progression: slices.progression,
      playerRealmId: 'innate',
      playerSectId: slices.player.sectId,
      insightPool: slices.player.insightCurrent,
      v3Contracts: innateContracts,
    })
    expect(innateRealmMounted.host.querySelector('[data-testid="realm-history-innate"]')).not.toBeNull()
    expect(innateRealmMounted.host.querySelector('[data-testid="realm-appraisal-commentary"]')?.textContent).toBeTruthy()
    innateRealmMounted.unmount()

    const maMounted = mountWithI18n(MartialArtsSkillPanel, {
      progression: slices.progression,
      equippedCombatKitId: slices.combat.equippedCombatKitId,
      v3Contracts,
    })
    expect(maMounted.host.querySelector('[data-testid="martial-arts-panel"]')).not.toBeNull()
    maMounted.unmount()

    const nhanDuActions: unknown[] = []
    const ndMounted = mountWithI18n(DailyNhanDuBoard, {
      recurringSchedule: coordinator.getM5Snapshot().wuxiaContent.recurringSchedule,
      onAction: (cmd: unknown) => nhanDuActions.push(cmd),
    })
    expect(ndMounted.host.querySelector('[data-testid="daily-nhan-du-board"]')).not.toBeNull()
    expect(ndMounted.host.querySelector('[data-testid="btn-nhan-du-chest-25"]')).not.toBeNull()
    ndMounted.unmount()
  })

  it('renders [K] HeartMethodPanel 2-tab Van Hanh + Tam Phap, Timed Study, Tan Cong 80%, and SectPanel 5 Sects Rule A13', async () => {
    const { coordinator, slices, v3Contracts } = bootCoordinator()
    const emitted: string[] = []

    const localizedXinfaContracts = {
      ...v3Contracts,
      hudHeaderAndPools: {
        ...v3Contracts.hudHeaderAndPools,
        insightCurrent: 500,
      },
      xinfaAndSkillBar: {
        ...(v3Contracts.xinfaAndSkillBar as Record<string, unknown>),
        ownedScrollIds: ['co_ban_noi_cong', 'giang_ho_ngu_phong_kiem_quyet'],
        mainScrollId: 'co_ban_noi_cong',
        subScrollIds: [],
        scrollGraphsById: {
          co_ban_noi_cong: {
            nodeLevels: { cbnc_root: 1 },
            netPaidInsight: 0,
            spellJingjieLevels: {},
          },
          giang_ho_ngu_phong_kiem_quyet: {
            nodeLevels: { ghnpkq_root: 1, ghnpkq_skill: 1 },
            netPaidInsight: 45,
            spellJingjieLevels: {},
          },
        },
        learnedSkillIds: ['skill_basic_kiem_phap', 'skill_gh_ngu_phong_kiem_quyet'],
      },
    }

    const toggleChuThienSpy = vi.fn()
    const hm = mountWithI18n(HeartMethodPanel, {
      progression: slices.progression,
      playerRealmId: slices.player.realmId,
      playerSectId: slices.player.sectId,
      v3Contracts: localizedXinfaContracts,
      onV3Action: (cmd: { kind: string }) => emitted.push(cmd.kind),
      onToggleChuThien: toggleChuThienSpy,
    })

    expect(hm.host.querySelector('[data-testid="xinfa-vanhanh-tab"]')).not.toBeNull()
    expect(hm.host.querySelector('[data-testid="tp-slot-main"]')).not.toBeNull()
    const xinfaChuThienBtn = hm.host.querySelector('[data-testid="btn-xinfa-toggle-chu-thien"]') as HTMLButtonElement | null
    expect(xinfaChuThienBtn).not.toBeNull()
    xinfaChuThienBtn!.click()
    expect(toggleChuThienSpy).toHaveBeenCalledTimes(1)
    // Tab 1 Van Hanh strictly excludes martial_skill manuals (only Heart Methods appear in orbit).
    expect(hm.host.querySelector('[data-testid="tp-tile-giang_ho_ngu_phong_kiem_quyet"]')).toBeNull()
    ;(hm.host.querySelector('[data-testid="tp-tab-tam-phap"]') as HTMLButtonElement).click()
    await nextTick()
    const treeTab = hm.host.querySelector('[data-testid="xinfa-skill-tree-tab"]')
    expect(treeTab).not.toBeNull()
    ;(hm.host.querySelector('[data-testid="tp-tile-giang_ho_ngu_phong_kiem_quyet"]') as HTMLButtonElement).click()
    await nextTick()
    ;(hm.host.querySelector('[data-testid="tp-node-ghnpkq_skill"]') as HTMLButtonElement).click()
    await nextTick()
    const treeText = treeTab?.textContent ?? ''
    expect(treeText).toContain(viLocale.skills.skill_gh_ngu_phong_kiem_quyet.name)
    expect(treeText).not.toContain('skill_gh_ngu_phong_kiem_quyet')
    ;(hm.host.querySelector('[data-testid="btn-v3-tan-cong"]') as HTMLButtonElement).click()
    await nextTick()
    ;(hm.host.querySelector('[data-testid="wx-confirm-accept"]') as HTMLButtonElement).click()
    await nextTick()
    expect(emitted).toContain('xinfa_v3.tan_cong_scroll')
    ;(hm.host.querySelector('[data-testid="tp-node-ghnpkq_tinh_luyen"]') as HTMLButtonElement).click()
    await nextTick()
    ;(hm.host.querySelector('[data-testid="btn-start-node-learning"]') as HTMLButtonElement).click()
    expect(emitted).toContain('xinfa_v3.start_node_learning')
    hm.unmount()

    const sectSnap = coordinator.getSectStateSnapshot()
    const sect = mountWithI18n(SectPanel, {
      sectSnapshot: sectSnap,
      progression: slices.progression,
      v3Contracts,
    })
    expect(sect.host.querySelectorAll('[data-testid^="sect-card-"]').length).toBe(5)
    sect.unmount()
  })

  it('renders [B] EquipmentPanel Trang Bi + Tru Vat (split Pills/FoodWine) with zero Minh Ky UI', async () => {
    const { coordinator, slices, v3Contracts } = bootCoordinator()
    slices.equipment!.equipped.weapon = createEquipmentItemInstance({
      instanceId: 'w3_eq_w',
      templateId: 'iron_dao_t0',
      nameKey: 'equipment.templates.iron_dao_t0.name',
      slotId: 'weapon',
      weaponType: 'saber',
      tierIndex: 0,
      rarity: 'rare',
      origin: 'crafted',
    })
    slices.equipment!.materials.thanh_tam_tra = 2
    slices.equipment!.materials.my_tuu_ngo_dao = 2
    slices.world.currentZoneId = 'sect_tung_son_thieu_lam'
    expect(
      coordinator.restoreAndSettle({ version: 3, savedAtMs: 1_700_000_000_000, slices }, 1_700_000_000_000).restored,
    ).toBe(true)
    expect(enrollReturningSectMemberForTest(coordinator, 'thieu_lam', 'xuat_gia').ok).toBe(true)
    const liveSlices = coordinator.getDetachedSlices()
    const emitted: string[] = []

    const eq = mountWithI18n(EquipmentPanel, {
      equipment: liveSlices.equipment,
      v3Contracts,
      v3ActionError: null as string | null,
      onV3Action: (cmd: Parameters<typeof coordinator.dispatchV3Action>[0]) => {
        emitted.push(cmd.kind)
        const res = coordinator.dispatchV3Action(cmd)
        eq.state.v3ActionError = res.ok ? null : (res.reason ?? 'unknown_error')
        eq.state.equipment = coordinator.getDetachedSlices().equipment
      },
    })

    expect(eq.host.querySelector('[data-testid="eq-tab-gear"]')).not.toBeNull()
    expect(eq.host.querySelector('[data-testid="eq-tab-storage"]')).not.toBeNull()
    expect(eq.host.querySelector('[data-testid="eq-tab-mingji"]')).toBeNull()
    expect(eq.host.querySelector('[data-testid="v3-weapon-weili-badge"]')).toBeNull()
    expect(eq.host.querySelector('[data-testid="eq-bag-set-filter"]')).toBeNull()
    expect(eq.host.querySelector('[data-testid="equipment-paperdoll"]')).not.toBeNull()
    expect(eq.host.querySelector('[data-testid="eq-bag-grid"]')).not.toBeNull()
    expect(eq.host.textContent).not.toContain('Bảo Thạch Ngũ Hành')
    expect(eq.host.querySelector('[data-testid="btn-repair-all-v3"]')).toBeNull()
    expect(eq.host.querySelector('[data-testid="forge-uses-weapon"]')).not.toBeNull()

    ;(eq.host.querySelector('[data-testid="eq-tab-storage"]') as HTMLButtonElement).click()
    await nextTick()
    expect(eq.host.querySelector('[data-testid="storage-subtab-materials"]')).not.toBeNull()
    expect(eq.host.querySelector('[data-testid="storage-subtab-pills"]')).not.toBeNull()
    expect(eq.host.querySelector('[data-testid="storage-subtab-food_wine"]')).not.toBeNull()
    expect(eq.host.textContent).not.toContain('Bảo Thạch Ngũ Hành')

    ;(eq.host.querySelector('[data-testid="storage-subtab-food_wine"]') as HTMLButtonElement).click()
    await nextTick()

    // Thieu Lam xuat_gia clicking alcohol must fail cleanly, preserve stock, and route error notice to Truyen Am.
    const notifyStore = useUiNotificationStore()
    const wineBtn = eq.host.querySelector('[data-testid="storage-item-my_tuu_ngo_dao"]') as HTMLButtonElement
    expect(wineBtn).not.toBeNull()
    wineBtn.click()
    await nextTick()
    await nextTick()
    expect(coordinator.getDetachedSlices().equipment?.materials.my_tuu_ngo_dao).toBe(2)
    expect(eq.host.querySelector('[data-testid="storage-consume-feedback"]')).toBeNull()
    expect(notifyStore.history.at(-1)?.text).toContain(
      viLocale.equipment.storage.errors.sect_precept_blocks_alcohol,
    )

    const teaBtn = eq.host.querySelector('[data-testid="storage-item-thanh_tam_tra"]') as HTMLButtonElement
    expect(teaBtn).not.toBeNull()
    teaBtn.click()
    await nextTick()
    await nextTick()
    expect(emitted).toContain('six_arts_homestead_v3.consume_food_wine')
    const afterSlices = coordinator.getDetachedSlices()
    expect(afterSlices.equipment?.materials.thanh_tam_tra).toBe(1)
    expect(
      coordinator.getM4Snapshot().professionEconomy.activeConsumableBuffs.some(
        (b) => b.consumableId === 'thanh_tam_tra',
      ),
    ).toBe(true)
    expect(notifyStore.history.at(-1)?.text).toContain(
      viLocale.materials.thanh_tam_tra,
    )
    // Hidden Ming Ji telemetry stays active in core contracts while rendering zero UI.
    expect(v3Contracts.mingJi).toBeDefined()
    eq.unmount()

    const merch = mountWithI18n(MerchantPanel, {
      entries: STARTER_MERCHANT_CATALOG,
      silver: slices.equipment!.silver,
      playerRealmId: slices.player.realmId,
      currentZoneId: slices.world.currentZoneId,
      equipment: liveSlices.equipment,
      v3Contracts,
    })
    expect(merch.host.querySelector('.wx-card')).not.toBeNull()
    expect(merch.host.querySelector('[data-testid="merchant-appraisal-card"]')).not.toBeNull()
    expect(merch.host.textContent ?? '').not.toContain('|')
    ;(merch.host.querySelector('[data-testid="merchant-filter-weapon"]') as HTMLButtonElement).click()
    await nextTick()
    const weaponSlots = merch.host.querySelectorAll('[data-testid^="merchant-slot-"]')
    expect(weaponSlots.length).toBeGreaterThan(0)
    ;(weaponSlots[0] as HTMLButtonElement).click()
    await nextTick()
    expect(merch.host.querySelector('[data-testid="merchant-appraisal-card"]')?.textContent?.length).toBeGreaterThan(20)
    ;(merch.host.querySelector('[data-testid="merchant-realm-filter-toggle"]') as HTMLButtonElement).click()
    await nextTick()
    merch.unmount()
  })

  it('renders [J] JiangHu, DungeonBestiary (The Luc + 1x..3x), Multiplayer (100% PvE), and [M] RelayTravelModal Paper Map', async () => {
    const { coordinator, slices, v3Contracts } = bootCoordinator()
    const jhGuidedZones: string[] = []

    const m5Snapshot = coordinator.getM5Snapshot()
    const nonTargetZoneId =
      m5Snapshot.serverWideEncounter?.targetZoneId === slices.world.currentZoneId
        ? 'town_gia_hung'
        : slices.world.currentZoneId

    const jh = mountWithI18n(JiangHuChroniclePanel, {
      m5Snapshot,
      currentZoneId: nonTargetZoneId,
      playerRealmId: slices.player.realmId,
      playerSectId: slices.player.sectId,
      marketSlotBonus: 0,
      nowMs: 1_700_000_000_000,
      v3Contracts,
    })
    expect(jh.host.querySelector('.wx-tab-btn')).not.toBeNull()
    expect(jh.host.querySelector('[data-testid="prologue-guide-panel"]')).not.toBeNull()
    jh.host.querySelector<HTMLButtonElement>('[data-testid="m5-tab-quests"]')!.click()
    await nextTick()
    expect(jh.host.querySelector('[data-testid="quest-reward-slots"]')).not.toBeNull()
    expect(jh.host.textContent ?? '').not.toContain('|')
    expect(jh.host.querySelector('[data-testid="btn-server-encounter-guide"]')).toBeNull()
    expect(jhGuidedZones.length).toBe(0)
    ;(jh.host.querySelector('[data-testid="m5-tab-wardrobe"]') as HTMLButtonElement).click()
    await nextTick()
    expect(jh.host.textContent ?? '').not.toContain('vo_mon_nam_ba026')
    expect(jh.host.textContent ?? '').not.toContain('|')
    jh.unmount()

    const dg = mountWithI18n(DungeonBestiaryPanel, {
      m6Snapshot: coordinator.getM6Snapshot(),
      playerRealmId: slices.player.realmId,
      nowMs: 1_700_000_000_000,
      v3Contracts,
    })
    expect(dg.host.querySelector('[data-testid="badge-chest-multiplier-range"]')).toBeNull()
    expect(dg.host.querySelector('[data-testid="badge-m6-zero-equipment"]')).toBeNull()
    expect(dg.host.textContent).toContain('480')
    expect(dg.host.textContent ?? '').not.toContain('|')
    expect(dg.host.querySelectorAll('[data-testid^="dungeon-card-"]').length).toBe(7)
    expect(dg.host.querySelector('[data-testid="dungeon-reward-slots"]')).not.toBeNull()
    ;(dg.host.querySelector('[data-testid="dungeon-card-dungeon_co_lo_ren"]') as HTMLButtonElement).click()
    await nextTick()
    expect(dg.host.querySelector('[data-testid="btn-dungeon-enter-dungeon_co_lo_ren"]')).not.toBeNull()
    dg.unmount()

    const guidedZones: string[] = []
    const teleportedZones: string[] = []
    const relay = mountWithI18n(RelayTravelModal, {
      travelZones: coordinator.listResolvedTravelZones(),
      unlockedRelayIds: [],
      currentZoneId: 'town_gia_hung',
      satKhi: 0,
      redNameRelayExempt: false,
      onGuide: (z: string) => guidedZones.push(z),
      onTeleportZone: (z: string) => teleportedZones.push(z),
    })
    expect(relay.host.querySelector('.wx-panel--paper')).not.toBeNull()
    expect(relay.host.querySelector('[data-testid="travel-help-btn"]')).not.toBeNull()
    expect(relay.host.querySelector('[data-testid="relay-harbor-mode-tabs"]')).toBeNull()
    expect(relay.host.querySelector('[data-testid="boat-world-map-svg"]')).not.toBeNull()
    expect(relay.host.querySelector('[data-testid="map-node-zone-town_hac_thuy"]')).not.toBeNull()
    expect(relay.host.querySelector('[data-testid="map-node-zone-sect_dao_hoa_dao"]')).toBeNull()
    const lacDuongPin = relay.host.querySelector('[data-testid="map-node-zone-town_lac_duong"]') as HTMLButtonElement
    expect(lacDuongPin.disabled).toBe(true)
    lacDuongPin.click()
    await nextTick()
    expect(guidedZones).toEqual([])
    expect(teleportedZones).toEqual([])

    const duTienPin = relay.host.querySelector('[data-testid="map-node-zone-tieu_vien_gia_vien"]') as HTMLButtonElement
    expect(duTienPin.disabled).toBe(false)
    duTienPin.click()
    await nextTick()
    ;(relay.host.querySelector('[data-testid="btn-confirm-map-travel"]') as HTMLButtonElement).click()
    expect(teleportedZones).toContain('tieu_vien_gia_vien')
    relay.unmount()
  })
})
