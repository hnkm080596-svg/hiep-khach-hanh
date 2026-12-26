// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { WuxiaRewardBundle } from '@/core/contracts/wuxiaContent'
import type { PrologueGuideAction, PrologueMilestoneId } from '@/core/quest/PrologueGuideSystem'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import type { M5ActionCommand } from '@/core/orchestration/SessionM5Actions'
import JiangHuChroniclePanel from './JiangHuChroniclePanel.vue'
import SectQuestJournalTab from './SectQuestJournalTab.vue'
import { createDefaultMartialSectRegistry } from '@/core/sect/defaultSectRegistry'

function createBaseTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
}

function mountChronicle(component: Component, propsObj: Record<string, unknown>) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const host = document.createElement('div')
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(pinia).use(createBaseTestI18n())
  app.mount(host)
  return { host, state, unmount: () => app.unmount() }
}

describe('JiangHuChroniclePanel ("So Nhap Giang Ho" 6-Step Non-Blocking Prologue UI)', () => {
  it('guides a returning character to the real bandit and leaves the chapter after all six receipts', async () => {
    const coord = new SessionCoordinator({ storage: { loadRaw: () => null, saveRaw: () => {} } })
    coord.bootOrRestore()
    const m5Snapshot = coord.getM5Snapshot()
    const receipts = m5Snapshot.wuxiaContent.questReceipts
    for (let i = 1; i <= 3; i++) receipts['PROLOGUE_0' + i] = { claimedAtMs: 10 }
    const guide = vi.fn()
    const props = { m5Snapshot, currentZoneId: 'town_gia_hung', playerRealmId: 'postnatal',
      playerSectId: null, nowMs: 20, onGuideToWorldTarget: guide }
    const first = mountChronicle(JiangHuChroniclePanel, props)
    first.host.querySelector<HTMLButtonElement>('[data-testid="prologue-next"]')!.click()
    expect(guide).toHaveBeenCalledWith('zone_starter_courtyard', { x: 3294, y: 1275 })
    first.unmount()
    for (let i = 4; i <= 6; i++) receipts['PROLOGUE_0' + i] = { claimedAtMs: 15 }
    const done = mountChronicle(JiangHuChroniclePanel, props)
    await nextTick()
    expect(done.host.querySelector('[data-testid="prologue-guide-panel"]')).toBeNull()
    expect(done.host.querySelector('[data-testid="daily-nhan-du-board"]')).not.toBeNull()
    done.unmount()
  })

  it('renders summary card on quests tab, all 6 prologue milestones, Guiding Wind [F] buttons, and starter reward claims with zero intlify warnings', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const wallMs = 1_750_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
      random: () => 0.5,
    })
    coord.bootOrRestore()

    const openedPanels: string[] = []
    const guideActions: PrologueGuideAction[] = []
    const claimedEvents: Array<{ stepId: PrologueMilestoneId; rewards: WuxiaRewardBundle }> = []

    const mounted = mountChronicle(JiangHuChroniclePanel, {
      m5Snapshot: coord.getM5Snapshot(),
      currentZoneId: 'tieu_vien_gia_vien',
      playerRealmId: 'postnatal',
      playerSectId: null,
      marketSlotBonus: 0,
      nowMs: wallMs,
      v3Contracts: coord.exportV3UiContracts('solo'),
      onOpenPanel: (p: string) => openedPanels.push(p),
      onGuidePrologueStep: (a: PrologueGuideAction) => guideActions.push(a),
      onClaimPrologueStep: (e: { stepId: PrologueMilestoneId; rewards: WuxiaRewardBundle }) =>
        claimedEvents.push(e),
    })

    expect(mounted.host.querySelector('[data-testid="prologue-next"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="daily-nhan-du-board"]')).toBeNull()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="m5-tab-quests"]')?.click()
    await nextTick()

    expect(mounted.host.querySelector('[data-testid="daily-nhan-du-board"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="prologue-summary-card"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="prologue-ready-badge"]')?.textContent?.trim()).toBe('1')
    expect(mounted.host.querySelector('[data-testid="server-encounter-box"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="active-encounter-box"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-encounter-claim"]')).toBeNull()
    expect(mounted.host.textContent ?? '').not.toContain('|')

    // Random encounter filter hides undiscovered RQ-* titles & rewards until discovered in 3D
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="quest-filter-random"]')?.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="quest-random-empty-archive"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="quest-card-RQ-COM-01"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="quest-card-RQ-LEG-01"]')).toBeNull()

    // Switch to dedicated "So Nhap Giang Ho" tab
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="m5-tab-prologue"]')?.click()
    await nextTick()

    expect(mounted.host.querySelector('[data-testid="prologue-guide-panel"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="prologue-non-blocking-badge"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="prologue-progress-bar"]')).not.toBeNull()
    expect(mounted.host.textContent ?? '').not.toContain('|')

    // All 6 milestone cards render in a 3x2 grid with merged 3-state status/claim (zero .step-footer and zero manual guide buttons).
    expect(mounted.host.querySelectorAll('.step-footer')).toHaveLength(0)
    for (const id of [
      'PROLOGUE_01',
      'PROLOGUE_02',
      'PROLOGUE_03',
      'PROLOGUE_04',
      'PROLOGUE_05',
      'PROLOGUE_06',
    ]) {
      expect(mounted.host.querySelector(`[data-testid="prologue-step-${id}"]`)).not.toBeNull()
      expect(mounted.host.querySelector(`[data-testid="btn-prologue-guide-${id}"]`)).toBeNull()
    }
    expect(mounted.host.querySelector('[data-testid="prologue-status-PROLOGUE_02"]')?.textContent?.trim()).toBe('Đang Thực Hiện')
    expect(mounted.host.querySelector('[data-testid="btn-prologue-summary-guide"]')).toBeNull()
    expect(guideActions.length).toBe(0)
    expect(openedPanels).toEqual([])

    // Claim ready milestone PROLOGUE_01 via merged status/claim pill
    const claimBtn = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="btn-prologue-claim-PROLOGUE_01"]',
    )
    expect(claimBtn).not.toBeNull()
    expect(claimBtn?.textContent?.trim()).toBe('Nhận Thưởng')
    claimBtn?.click()
    await nextTick()
    expect(claimedEvents.length).toBe(1)
    expect(claimedEvents[0]?.stepId).toBe('PROLOGUE_01')
    expect(claimedEvents[0]?.rewards.silver).toBe(80)
    expect(claimedEvents[0]?.rewards.materials).toEqual({ cam_thao: 3 })
    expect(mounted.host.querySelector('[data-testid="btn-prologue-claim-PROLOGUE_01"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="prologue-status-PROLOGUE_01"]')?.textContent?.trim()).toBe('Hoàn Thành')
    expect(mounted.host.querySelector('[data-testid="prologue-count-pill"]')?.textContent?.trim()).toBe('1/6')

    // Verify 5-tab split: Achievements (3x3 paginated 9+9+9, no summary bar, claimable-first) & Titles (zero spoiler list when empty).
    expect(mounted.host.querySelector('[data-testid="m5-tab-titles"]')).not.toBeNull()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="m5-tab-achievements"]')?.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="achievements-tab-panel"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="achievements-summary-line"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="badge-consignment-slot-bonus"]')).toBeNull()
    expect(mounted.host.querySelectorAll('[data-testid^="achievement-card-"]')).toHaveLength(9)
    expect(mounted.host.querySelector('[data-testid="ach-page-label"]')?.textContent?.trim()).toBe('1/3')
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="ach-page-next"]')?.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="ach-page-label"]')?.textContent?.trim()).toBe('2/3')
    expect(mounted.host.querySelectorAll('[data-testid^="achievement-card-"]')).toHaveLength(9)
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="ach-page-next"]')?.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="ach-page-label"]')?.textContent?.trim()).toBe('3/3')
    expect(mounted.host.querySelectorAll('[data-testid^="achievement-card-"]')).toHaveLength(9)
    expect(mounted.host.querySelector<HTMLButtonElement>('[data-testid="ach-page-next"]')?.disabled).toBe(true)
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="ach-page-prev"]')?.click()
    await nextTick()

    mounted.host.querySelector<HTMLButtonElement>('[data-testid="m5-tab-titles"]')?.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="titles-tab-panel"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="titles-empty-state"]')).not.toBeNull()
    expect(mounted.host.querySelectorAll('[data-testid^="title-card-"]')).toHaveLength(0)

    mounted.unmount()
    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('merges 3-state claim on quest rows, sorts claimable late-catalog achievements onto Page 1, and renders unlocked-only titles', async () => {
    const wallMs = 1_750_500_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
      random: () => 0.5,
    })
    coord.bootOrRestore()

    coord.getM5Snapshot()
    const slices = coord.getDetachedSlices()
    // Seed 10 kills so the last catalog item (#12 ach_combat_slayer) becomes claimable.
    slices.natalWeapon!.telemetry.killsTotal = 10
    // Unlock a title to verify TitleTab unlocked-only rendering.
    slices.wuxiaContent!.unlockedTitleIds = ['title_tan_thu_giang_ho']
    // Seed DQ-01 readyToClaim inside coordinator slices so real claim_quest succeeds while DQ-02 stays active.
    const dq1Entry = slices.wuxiaContent!.activeQuests.find((q) => q.questId === 'DQ-01')
    expect(dq1Entry).toBeDefined()
    dq1Entry!.progressCount = 5
    dq1Entry!.readyToClaim = true
    coord.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)

    const actions: M5ActionCommand[] = []
    const mounted = mountChronicle(JiangHuChroniclePanel, {
      m5Snapshot: coord.getM5Snapshot(),
      currentZoneId: 'zone_starter_courtyard',
      playerRealmId: 'postnatal',
      playerSectId: null,
      marketSlotBonus: 0,
      nowMs: wallMs,
      v3Contracts: coord.exportV3UiContracts('solo'),
      onAction: (cmd: M5ActionCommand) => {
        actions.push(cmd)
        const outcome = coord.performM5Action(cmd)
        expect(outcome.ok).toBe(true)
        mounted.state.m5Snapshot = coord.getM5Snapshot()
      },
    })

    expect(mounted.host.querySelector('[data-testid="prologue-next"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="daily-nhan-du-board"]')).toBeNull()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="m5-tab-quests"]')?.click()
    await nextTick()
    // Quest row 3-state transition: active ("Dang Thuc Hien") on DQ-02, ready clickable ("Nhan Thuong") -> claimed ("Hoan Thanh") on DQ-01.
    expect(mounted.host.querySelector('[data-testid="quest-card-DQ-02"] .state-pill.is-active')?.textContent?.trim()).toBe('Đang Thực Hiện')
    expect(mounted.host.querySelector('[data-testid="btn-quest-row-claim-DQ-02"]')).toBeNull()

    const rowClaimBtn = mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-quest-row-claim-DQ-01"]')
    expect(rowClaimBtn).not.toBeNull()
    expect(rowClaimBtn?.textContent?.trim()).toBe('Nhận Thưởng')
    rowClaimBtn?.click()
    await nextTick()
    expect(actions.at(-1)).toEqual({ kind: 'quest_claim', questId: 'DQ-01', branchId: undefined })
    expect(mounted.host.querySelector('[data-testid="btn-quest-row-claim-DQ-01"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="quest-card-DQ-01"] .state-pill.is-done')?.textContent?.trim()).toBe('Hoàn Thành')

    // Late-catalog achievement #12 (ach_combat_slayer) auto-sorts onto Page 1 when claimable.
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="m5-tab-achievements"]')?.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="ach-page-label"]')?.textContent?.trim()).toBe('1/3')
    const firstPageIds = Array.from(mounted.host.querySelectorAll('[data-testid^="achievement-card-"]')).map((el) =>
      el.getAttribute('data-testid'),
    )
    expect(firstPageIds[0]).toBe('achievement-card-ach_combat_slayer')
    const claimSlayerBtn = mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-achievement-claim-ach_combat_slayer"]')
    expect(claimSlayerBtn?.textContent?.trim()).toBe('Nhận Thưởng')
    claimSlayerBtn?.click()
    await nextTick()
    expect(actions.at(-1)).toEqual({ kind: 'achievement_claim', achievementId: 'ach_combat_slayer' })

    // Titles tab displays unlocked title card only (1 card, not locked titles), supports equip & unequip.
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="m5-tab-titles"]')?.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="titles-empty-state"]')).toBeNull()
    expect(mounted.host.querySelectorAll('[data-testid^="title-card-"]')).toHaveLength(1)
    expect(mounted.host.querySelector('[data-testid="btn-unequip-title"]')).toBeNull()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-equip-title-title_tan_thu_giang_ho"]')?.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="btn-unequip-title"]')).not.toBeNull()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-unequip-title"]')?.click()
    await nextTick()
    expect(actions.at(-1)).toEqual({ kind: 'title_equip', titleId: null })

    mounted.unmount()
  })
})


describe('Sect quest journal locked promotion', () => {
  it('renders the authoritative realm requirement and disables accept and guidance until unlocked', async () => {
    const now = 1_800_000_000_000
    const coord = new SessionCoordinator({ timeAuthority: new TimeAuthority({ wallNow: () => now, monotonicNow: () => 0 }) })
    coord.bootOrRestore(now)
    const def = createDefaultMartialSectRegistry().findSectQuest('SQ-VD-04')!
    expect(def.requiredRealmId).toBe('grandmaster')
    expect(viLocale.sectQuests.vo_dang.sq_vd_04.summary).toContain('Tông Sư')
    expect(viLocale.sectQuests.vo_dang.sq_vd_04.summary).not.toContain('Tiên Thiên')
    expect(en.sectQuests.vo_dang.sq_vd_04.summary).toContain('Grandmaster')
    expect(en.sectQuests.vo_dang.sq_vd_04.summary).not.toContain('Innate')
    expect(viLocale.sectQuests.vo_dang.sq_vd_19a.summary).toContain('Đại Tông Sư')
    expect(en.sectQuests.vo_dang.sq_vd_19a.summary).toContain('Great Grandmaster')
    const base = coord.getM5Snapshot()
    const guidance = def.steps[0]!.guidance
    const onAction = vi.fn()
    const onGuide = vi.fn()
    const mount = mountChronicle(SectQuestJournalTab, {
      snapshot: { ...base, sectQuests: [{ def, guidance, nearby: false, action: 'locked', lockReason: 'realm_requirement_unmet' }] },
      onAction, onGuide,
    })
    try {
      expect(mount.host.querySelector('[data-testid="sect-quest-lock-reason"]')?.textContent).toBe('Cần đạt cảnh giới Tông Sư.')
      expect(mount.host.textContent).toContain('Cảnh giới yêu cầu: Tông Sư')
      const buttons = () => Array.from(mount.host.querySelectorAll<HTMLButtonElement>('.quest-buttons button'))
      expect(buttons()).toHaveLength(1)
      expect(buttons()[0]?.disabled).toBe(true)
      buttons()[0]?.click()
      expect(onAction).not.toHaveBeenCalled()
      expect(onGuide).not.toHaveBeenCalled()
      mount.state.snapshot = { ...base, sectQuests: [{ def, guidance, nearby: true, action: 'accept' }] }
      await nextTick()
      expect(mount.host.querySelector('[data-testid="sect-quest-lock-reason"]')).toBeNull()
      const accept = buttons().find(b => b.textContent?.includes('Nhận nhiệm vụ'))
      expect(accept?.disabled).toBe(false)
      accept?.click()
      expect(onAction).toHaveBeenCalledWith({ kind: 'quest_accept', questId: 'SQ-VD-04' })
    } finally { mount.unmount() }
  })
})
