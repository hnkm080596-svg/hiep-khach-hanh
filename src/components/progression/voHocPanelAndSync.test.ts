import { enrollReturningSectMemberForTest } from '../../core/orchestration/sectEnrollmentTestFixture'
// @vitest-environment jsdom
// End-to-end verification suite for the 3-column Huyen Kim Vo Hoc panel (A1-A4 + Wave 36):
// A1 3-col layout & zero raw ID leakage across basic cast skills + Xinfa skills,
// A2 role-locked slots [1..4][Q] in both core & UI,
// A3 Cast-Count Basic Skill progress UI (100/300/900/2700 -> Cao Cap) + 5-Tier Xinfa Mastery + auto-active passives,
// A4 live sync from xinfaV3 loadout -> SkillBarHud.vue -> WorldCombatRuntime cast/parry/damage.

import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { EventBus } from '@/core/foundation/eventBus'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { buyFromStarterMerchant, equipItemFromBag } from '@/core/equipment/EquipmentSystem'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { UNIT_STATS_MODULE_ID } from '@/core/stats/UnitStatsModule'
import { XINFA_MODULE_ID } from '@/core/xinfa/XinfaModule'
import {
  DEFAULT_STARTER_BASIC_SKILL_ID,
  STARTER_XINFA_SCROLL_ID,
  type XinfaPersistedState,
} from '@/core/xinfa/XinfaContracts'
import { EntityVitalsSystem } from '@/core/combat/EntityVitalsSystem'
import { resolveV3PlayerActionHit } from '@/core/combat/wuxiaCombatBridge'
import { createInitialCombatEntity } from '@/core/world-combat/WorldCombatSpawnSync'
import { useWorldHudStore } from '@/stores/worldHudStore'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import {
  drainCoordinatorUiFeedbackEvents,
  emitHomesteadActionSuccessFeedback,
  emitIslandActivityOutcomeFeedback,
} from '@/components/world/useWorldHomesteadFeedbackHelper'
import { createWorldHomesteadController } from '@/components/world/useWorldHomesteadController'
import { resolveChuThienToggleToastKey } from '@/components/world/useWorldViewportMount'
import type { WorldEnemyActor } from '@/core/world-combat/WorldCombatEnemyAi'
import type { MutableActionPlayer } from '@/core/world-combat/WorldCombatSnapshot'
import { DEFAULT_FIVE_BASE_STATS } from '@/core/contracts/stats'
import { NPC_TEACHING_PROFILES } from '@/data/npcs/npcTeachingCatalog'
import { createDefaultMartialSectRegistry } from '@/core/sect/defaultSectRegistry'
import { listAllV3SharedPassives, resolveV3MartialSkill } from '@/core/xinfa/V3SkillAndPassiveRegistry'
import { XINFA_SCROLLS_BY_ID } from '@/data/xinfa/xinfaCatalogV3'
import { buildVoHocSlotTooltip } from './voHocTooltips'
import { buildVoHocPanelViewModel } from './voHocViewModel'
import { useTooltip } from '@/composables/useTooltip'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import SkillBarHud from '@/components/world/SkillBarHud.vue'
import WorldM2DrawerHost from '@/components/world/WorldM2DrawerHost.vue'
import MartialArtsSkillPanel from './MartialArtsSkillPanel.vue'
import VoHocSkillInspector from './VoHocSkillInspector.vue'
import VoHocSkillLibrary from './VoHocSkillLibrary.vue'

function mountReactiveComp(component: Component, propsObj: Record<string, unknown>) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(pinia).use(i18n)
  app.mount(host)
  return {
    host,
    state,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}

function collectAllNpcTaughtScrollIds(): string[] {
  const ids: string[] = []
  for (const p of NPC_TEACHING_PROFILES) {
    ids.push(p.questChain.rewardScrollId)
    ids.push(p.directTeaching.scrollId)
    ids.push(p.masterLegacy.scrollId)
  }
  return Array.from(new Set(ids))
}

function acquireScroll(session: SessionCoordinator, scrollId: string) {
  return session.dispatchKernelCommand({
    moduleId: XINFA_MODULE_ID,
    action: 'acquire_scroll',
    payload: { scrollId },
  })
}

async function waitForEl(host: HTMLElement, selector: string): Promise<HTMLElement> {
  for (let i = 0; i < 200; i++) {
    await nextTick()
    const el = host.querySelector(selector) as HTMLElement | null
    if (el) return el
    await new Promise((r) => setTimeout(r, 10))
  }
  throw new Error(`Timed out waiting for selector: ${selector}`)
}

describe('Vo Hoc 3-Column Huyen Kim Panel & Runtime Split-Brain Elimination (A1-A4 + Wave 36)', () => {
  it('A1-A3: renders 3 columns, Cast-Count Basic Skill progress UI (100/300/900/2700 -> Cao Cap), role locks, and 5-Tier Xinfa mastery', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let wallMs = 1_700_000_000_000
    let monoMs = 0
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
      random: () => 0.5,
    })
    session.bootOrRestore()
    const learnTimed = (scrollId: string, nodeId: string) => {
      const start = session.dispatchV3Action({ kind: 'xinfa_v3.start_node_learning', scrollId, nodeId })
      expect(start.ok, `start_node_learning failed for ${scrollId}/${nodeId}: ${start.reason}`).toBe(true)
      const endsAtMs = (start.data?.job as { endsAtMs: number }).endsAtMs
      const dt = Math.max(1_000, endsAtMs - wallMs + 1_000)
      wallMs += dt
      monoMs += dt
      session.stepFrame(1_000)
    }
    const seeded = session.getDetachedSlices()
    seeded.player.insightCurrent = 100_000
    seeded.player.totalInsightGained = 100_000
    seeded.player.combatExp = 100_000
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seeded }, wallMs)

    // Unlock psv_co_ban on co_ban_noi_cong (auto-active passive on Main/Sub).
    learnTimed(STARTER_XINFA_SCROLL_ID, 'cbnc_luyen_hinh')
    learnTimed(STARTER_XINFA_SCROLL_ID, 'cbnc_khinh_than')
    learnTimed(STARTER_XINFA_SCROLL_ID, 'cbnc_duong_huyet')
    learnTimed(STARTER_XINFA_SCROLL_ID, 'cbnc_linh_giac')
    learnTimed(STARTER_XINFA_SCROLL_ID, 'cbnc_psv_co_ban')

    // All NPC teaching profiles impart live canonical Heart Method scrolls (zero loose skills).
    const npcScrollIds = collectAllNpcTaughtScrollIds()
    expect(npcScrollIds.length).toBeGreaterThanOrEqual(4)
    for (const scrollId of npcScrollIds) {
      expect(XINFA_SCROLLS_BY_ID.has(scrollId)).toBe(true)
      expect(acquireScroll(session, scrollId).ok).toBe(true)
    }

    // Unlock real v3.4 Martial Manual DAG skills across [1] Auto (Vo, Tran+Intrinsic Parry) and [3] Than Phap.
    expect(acquireScroll(session, 'bk_tl_la_han_quyen').ok).toBe(true)
    learnTimed('bk_tl_la_han_quyen', 'bktllhq_root')
    learnTimed('bk_tl_la_han_quyen', 'bktllhq_skill')
    expect(acquireScroll(session, 'bk_vd_the_van_tung').ok).toBe(true)
    learnTimed('bk_vd_the_van_tung', 'bkvdvt_root')
    learnTimed('bk_vd_the_van_tung', 'bkvdvt_skill')
    expect(acquireScroll(session, 'bk_vd_thai_cuc_kiem').ok).toBe(true)
    learnTimed('bk_vd_thai_cuc_kiem', 'bkvdtck_root')
    learnTimed('bk_vd_thai_cuc_kiem', 'bkvdtck_skill')

    const slices = session.getDetachedSlices()
    const emitted: unknown[] = []
    const mounted = mountReactiveComp(MartialArtsSkillPanel, {
      progression: slices.progression,
      equippedCombatKitId: slices.combat.equippedCombatKitId,
      v3Contracts: session.exportV3UiContracts(),
      v3ActionError: null,
      onV3Action: (cmd: unknown) => {
        emitted.push(cmd)
        const res = session.dispatchV3Action(cmd as never)
        mounted.state.v3Contracts = session.exportV3UiContracts()
        mounted.state.v3ActionError = res.ok ? null : (res.reason ?? 'unknown_error')
      },
    })
    await nextTick()

    // A1: 3 Huyen Kim columns present; center stage omits title/footer and shows shortened Binh/Tinh seals.
    expect(mounted.host.querySelector('[data-testid="vohoc-skill-library"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-skill-grid"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-center-stage"]')).not.toBeNull()
    expect(mounted.host.querySelector('.vh-stage-header')).toBeNull()
    expect(mounted.host.querySelector('.vh-formation-footer')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-held-weapon"] img')?.getAttribute('src')).toMatch(
      /\/wuxia-seals\/weapon-quyen-active\.png\?v=\d+$/,
    )
    expect(mounted.host.querySelector('[data-testid="vohoc-ds-cluster"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-slot-slotQ"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-skill-inspector"]')).not.toBeNull()

    // M3 ink corner tags stamp cleanly on SlotView grid (Top-Left Vo/Tuyet/Tran/Than, Top-Right Van on equipped, zero Phan tag).
    const basicTile = mounted.host.querySelector(
      `[data-testid="vohoc-codex-skill-${DEFAULT_STARTER_BASIC_SKILL_ID}"]`,
    ) as HTMLElement
    expect(basicTile.querySelector('[data-tag-id="vo"]')).not.toBeNull()
    expect(basicTile.querySelector('[data-tag-id="van"]')).not.toBeNull()
    const thaiCucTileInit = mounted.host.querySelector(
      '[data-testid="vohoc-codex-skill-vo_dang_thai_cuc_kiem"]',
    ) as HTMLElement
    expect(thaiCucTileInit.querySelector('[data-tag-id="tran"]')).not.toBeNull()
    expect(thaiCucTileInit.querySelector('[data-tag-id="phan"]')).toBeNull()
    expect(thaiCucTileInit.querySelector('[data-tag-id="van"]')).toBeNull()

    // Initially unselected: no slot selected, empty Noi Thi & progression hints, zero Thao CTA.
    expect(mounted.host.querySelector('[data-testid="vohoc-inspector-empty"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-progression-empty"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-detached-unequip-btn"]')).toBeNull()
    for (const sk of ['slot1', 'slot3'] as const) {
      expect(mounted.host.querySelector(`[data-testid="vohoc-slot-${sk}"]`)?.getAttribute('aria-pressed')).toBe('false')
    }

    // Empty Than tooltip explains exact role without "O Trong · Bam ghep" wording.
    const slot3Btn = mounted.host.querySelector('[data-testid="vohoc-slot-slot3"]') as HTMLButtonElement
    slot3Btn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.title).toContain('Thân · Kỹ năng Thân Pháp')
    expect(useTooltip().content.value?.badge).toBe('Thân pháp')
    expect(useTooltip().content.value?.description ?? '').not.toContain('Ô Trống · Bấm ghép')
    expect(useTooltip().content.value?.description ?? '').toContain('[Space]')
    slot3Btn.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))

    // Hovering diamond slot opens shared floating Tooltip with basic skill name and clears cleanly on leave.
    const slot1Btn = mounted.host.querySelector('[data-testid="vohoc-slot-slot1"]') as HTMLButtonElement
    slot1Btn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.title).toContain('Quyền Pháp Cơ Bản')
    slot1Btn.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(useTooltip().content.value).toBeNull()

    // Toggle selection on slot1 shows Thao CTA; clicking same slot again or stage backdrop clears selection.
    slot1Btn.click()
    await nextTick()
    expect(slot1Btn.getAttribute('aria-pressed')).toBe('true')
    expect(mounted.host.querySelector('[data-testid="vohoc-detached-unequip-btn"]')).not.toBeNull()
    slot1Btn.click()
    await nextTick()
    expect(slot1Btn.getAttribute('aria-pressed')).toBe('false')
    expect(mounted.host.querySelector('[data-testid="vohoc-detached-unequip-btn"]')).toBeNull()

    slot1Btn.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="vohoc-detached-unequip-btn"]')).not.toBeNull()
    const stageArena = mounted.host.querySelector('[data-testid="vohoc-ds-cluster"]') as HTMLElement
    stageArena.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="vohoc-detached-unequip-btn"]')).toBeNull()

    // Filter switch clears active selection cleanly.
    slot1Btn.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="vohoc-detached-unequip-btn"]')).not.toBeNull()
    ;(mounted.host.querySelector('[data-testid="vohoc-filter-role-slot3"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="vohoc-detached-unequip-btn"]')).toBeNull()
    ;(mounted.host.querySelector('[data-testid="vohoc-filter-role-all"]') as HTMLButtonElement).click()
    await nextTick()

    // Wave 36 & Item 17 & Item 18: Square Vo/Phan/Than stage, connected meridian track, and plain Vietnamese Noi Thi copy.
    ;(mounted.host.querySelector(`[data-testid="vohoc-codex-skill-${DEFAULT_STARTER_BASIC_SKILL_ID}"]`) as HTMLElement).click()
    await nextTick()
    const inspectorEl = mounted.host.querySelector('[data-testid="vohoc-skill-inspector"]') as HTMLElement
    expect(mounted.host.querySelector('[data-testid="vohoc-insp-name"]')?.textContent).toBe('Quyền Pháp Cơ Bản')
    expect(mounted.host.querySelector('[data-testid="vohoc-insp-type-row"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-insp-type-row"] .wx-gold-word')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-insp-mp-row"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-formula-card"]')?.classList.contains('is-on-nature')).toBe(true)
    expect(mounted.host.querySelector('[data-testid="vohoc-formula-card"]')?.classList.contains('is-off-nature')).toBe(false)
    expect(inspectorEl.querySelector('.insp-nature-pill')).toBeNull()
    expect(inspectorEl.textContent).not.toContain('Thuận hệ')
    expect(inspectorEl.textContent).not.toContain('Nghịch hệ')
    expect(inspectorEl.textContent).not.toContain('Tốc Đánh')
    expect(inspectorEl.textContent).not.toContain('2.3558')
    expect(inspectorEl.textContent).not.toContain('4.7117')
    expect(inspectorEl.textContent).not.toContain('px')
    expect(inspectorEl.textContent).not.toContain('i-frame')
    expect(inspectorEl.textContent).not.toContain('Nền kình')
    expect(inspectorEl.textContent).not.toContain('Cộng thêm')
    expect(inspectorEl.textContent).not.toContain('Ngoại Kình')
    expect(inspectorEl.querySelector('[data-testid="vohoc-formula-expr"]')?.textContent).toContain('Dựa trên: Ngoại công · Tý Lực & Binh Khí')
    expect(inspectorEl.querySelector('[data-testid="vohoc-insp-desc"]')?.textContent).not.toContain('Cao Cấp')
    expect(inspectorEl.querySelector('[data-testid="vohoc-insp-advanced-desc"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-progression-card"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-active-tier-crest"]')).not.toBeNull()
    expect(mounted.host.querySelector('.vh-meridian-rail-fill')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-cast-progress-bar"]')?.getAttribute('aria-valuenow')).toBe('0')
    expect(mounted.host.querySelector('[data-testid="vohoc-upgrade-basic-btn"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-jingjie-tier-1"]')?.classList.contains('met')).toBe(true)
    expect(mounted.host.querySelector('[data-testid="vohoc-jingjie-tier-2"]')?.classList.contains('met')).toBe(false)

    // Advance cast count to 2700 -> click Nang Bac 4 times -> Lv 2..4 hide Cao Cap text; Lv 5 reveals advancedUnlockedDesc.
    const castSeeded = session.getDetachedSlices()
    const xfCast = castSeeded.xinfaV3 as XinfaPersistedState
    xfCast.basicSkillCastCountsById = { [DEFAULT_STARTER_BASIC_SKILL_ID]: 2700 }
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: castSeeded }, wallMs)
    mounted.state.v3Contracts = session.exportV3UiContracts()
    await nextTick()
    for (let lv = 1; lv < 5; lv += 1) {
      const upgradeBtn = mounted.host.querySelector('[data-testid="vohoc-upgrade-basic-btn"]') as HTMLButtonElement | null
      expect(upgradeBtn).not.toBeNull()
      upgradeBtn!.click()
      await nextTick()
      if (lv < 4) {
        expect(mounted.host.querySelector('[data-testid="vohoc-insp-desc"]')?.textContent).not.toContain('Cao Cấp')
        expect(mounted.host.querySelector('[data-testid="vohoc-insp-advanced-desc"]')).toBeNull()
      }
    }
    expect(mounted.host.querySelector('[data-testid="vohoc-insp-name"]')?.textContent).toBe('Quyền Pháp Cao Cấp')
    expect(mounted.host.querySelector('[data-testid="vohoc-insp-desc"]')?.textContent).not.toContain('Cao Cấp')
    expect(mounted.host.querySelector('[data-testid="vohoc-insp-advanced-desc"]')?.textContent).toContain('Đạt Cao Cấp')
    expect(mounted.host.querySelector('[data-testid="vohoc-cast-maxed-tag"]')?.textContent).toContain(
      viLocale.v3.voHoc.tierMaxBadge,
    )
    expect(mounted.host.querySelector('[data-testid="vohoc-jingjie-tier-5"]')?.classList.contains('met')).toBe(true)

    // A3: Bi Kip skill 5-Tier Mastery is gated by combat cast count (fails before threshold, succeeds after casts seeded).
    const laHanTile = mounted.host.querySelector('[data-testid="vohoc-codex-skill-la_han_phuc_ho_quyen"]') as HTMLElement
    laHanTile.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="vohoc-progression-card"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-jingjie-tier-1"]')?.classList.contains('met')).toBe(true)
    expect(mounted.host.querySelector('[data-testid="vohoc-jingjie-tier-2"]')?.classList.contains('met')).toBe(false)
    learnTimed('bk_tl_la_han_quyen', 'bktllhq_root')
    expect(
      session.dispatchV3Action({
        kind: 'xinfa_v3.start_node_learning',
        scrollId: 'bk_tl_la_han_quyen',
        nodeId: 'bktllhq_skill',
      }),
    ).toEqual({ ok: false, reason: 'insufficient_skill_casts' })
    const castSeededBiKip = session.getDetachedSlices()
    const xfBiKip = castSeededBiKip.xinfaV3 as XinfaPersistedState
    xfBiKip.skillCastCountsById = { ...(xfBiKip.skillCastCountsById ?? {}), la_han_phuc_ho_quyen: 100 }
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: castSeededBiKip }, wallMs)
    learnTimed('bk_tl_la_han_quyen', 'bktllhq_skill')
    mounted.state.v3Contracts = session.exportV3UiContracts()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="vohoc-jingjie-tier-2"]')?.classList.contains('met')).toBe(true)

    // A2 Role Lock & Detached CTA UI: while slot1 is active, clicking a slot3 Than Phap skill steers to slot3 & shows vohoc-detached-equip-btn above [Than].
    ;(mounted.host.querySelector('[data-testid="vohoc-slot-slot1"]') as HTMLButtonElement).click()
    await nextTick()
    ;(mounted.host.querySelector('[data-testid="vohoc-codex-skill-the_van_dap_khong"]') as HTMLElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="vohoc-formula-card"]')).not.toBeNull()
    expect(inspectorEl.querySelector('.insp-nature-pill')).toBeNull()
    expect(inspectorEl.textContent).not.toContain('Thuận hệ')
    expect(inspectorEl.textContent).not.toContain('Nghịch hệ')
    expect(inspectorEl.textContent).not.toContain('Tốc Đánh')
    const equipDetached = mounted.host.querySelector('[data-testid="vohoc-detached-equip-btn"]') as HTMLButtonElement
    expect(equipDetached).not.toBeNull()
    equipDetached.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="vohoc-slot-slot3"]')?.textContent).toContain('Thê Vân Tung')

    // Unequip [3] via detached unequip CTA -> verifies empty slot state -> re-mount via detached equip CTA.
    ;(mounted.host.querySelector('[data-testid="vohoc-slot-slot3"]') as HTMLButtonElement).click()
    await nextTick()
    ;(mounted.host.querySelector('[data-testid="vohoc-detached-unequip-btn"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="vohoc-slot-slot3"]')?.parentElement?.classList.contains('is-empty')).toBe(
      true,
    )
    ;(mounted.host.querySelector('[data-testid="vohoc-codex-skill-the_van_dap_khong"]') as HTMLElement).click()
    await nextTick()
    ;(mounted.host.querySelector('[data-testid="vohoc-detached-equip-btn"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="vohoc-slot-slot3"]')?.textContent).toContain('Thê Vân Tung')

    // Huong A: Shared Passive Pool tray removed from Vo Hoc; unlocked passive node (cbnc_psv_co_ban -> psv_co_ban) activates automatically!
    expect(mounted.host.querySelector('[data-testid="vohoc-shared-passive-pool"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="vohoc-passive-cap-badge"]')).toBeNull()
    const autoIds = (session.exportV3UiContracts().xinfaAndSkillBar?.autoActivePassiveIds as string[] | undefined) ?? []
    expect(autoIds).toContain('psv_co_ban')

    // WorldM2DrawerHost omits Vo Hoc subtitle crumb/header pills and mounts the corner (?) help button.
    const hostMounted = mountReactiveComp(WorldM2DrawerHost, {
      activeDrawer: 'martial_arts',
      progression: slices.progression,
      equippedCombatKitId: slices.combat.equippedCombatKitId,
      v3Contracts: session.exportV3UiContracts(),
    })
    await nextTick()
    expect(hostMounted.host.querySelector('.m2-drawer-crumb')).toBeNull()
    expect(hostMounted.host.querySelector('[data-testid="vohoc-header-status-pills"]')).toBeNull()
    const helpBtn = hostMounted.host.querySelector('[data-testid="m2-drawer-help-btn"]') as HTMLButtonElement | null
    expect(helpBtn).not.toBeNull()
    expect(helpBtn?.textContent?.trim()).toBe('?')
    helpBtn?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.maxWidthPx).toBe(460)
    helpBtn?.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(useTooltip().content.value).toBeNull()
    hostMounted.unmount()

    // Zero missing i18n keys.
    expect(warnSpy.mock.calls.filter((c) => String(c[0]).includes('[intlify]'))).toEqual([])
    expect(emitted.length).toBeGreaterThanOrEqual(3)

    mounted.unmount()
    warnSpy.mockRestore()
  })

  it('A4: eliminates Split-Brain between xinfaV3 loadout, SkillBarHud.vue, WorldCombatRuntime cast/parry [Q], and V3 damage scaling', async () => {
    setActivePinia(createPinia())
    let wallMs = 1_700_000_000_000
    let monoMs = 0
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
      random: () => 0.5,
    })
    session.bootOrRestore()
    const learnTimed = (scrollId: string, nodeId: string) => {
      const start = session.dispatchV3Action({ kind: 'xinfa_v3.start_node_learning', scrollId, nodeId })
      expect(start.ok, `start_node_learning failed for ${scrollId}/${nodeId}: ${start.reason}`).toBe(true)
      const endsAtMs = (start.data?.job as { endsAtMs: number }).endsAtMs
      const dt = Math.max(1_000, endsAtMs - wallMs + 1_000)
      wallMs += dt
      monoMs += dt
      session.stepFrame(1_000)
    }
    const funded = session.getDetachedSlices()
    funded.player.insightCurrent = 100_000
    funded.player.totalInsightGained = 100_000
    funded.player.combatExp = 100_000
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: funded }, wallMs)

    // Fresh boot invariant: slot1 Origin basic skill unlocked, slot3 empty & locked, slot2/slot4 locked empty sentinels.
    const bootSnap = session.getSnapshot()
    expect(bootSnap.skillSlots.find((s) => s.slotId === 'auto')?.locked).toBe(false)
    expect(bootSnap.skillSlots.find((s) => s.slotId === 'agile')?.locked).toBe(true)
    expect(bootSnap.skillSlots.find((s) => s.slotId === 'special')?.locked).toBe(true)
    expect(bootSnap.skillSlots.find((s) => s.slotId === 'special')?.skillId).toBe('empty_slot_special')
    expect(bootSnap.skillSlots.find((s) => s.slotId === 'ultimate')?.locked).toBe(true)
    expect(bootSnap.skillSlots.find((s) => s.slotId === 'ultimate')?.skillId).toBe('empty_slot_ultimate')

    // Learn Martial Manual skills across [1] Auto (Thai Cuc Kiem with intrinsic [Q] Parry) and [3] Than Phap.
    expect(acquireScroll(session, 'bk_vd_the_van_tung').ok).toBe(true)
    learnTimed('bk_vd_the_van_tung', 'bkvdvt_root')
    learnTimed('bk_vd_the_van_tung', 'bkvdvt_skill')

    expect(acquireScroll(session, 'bk_vd_thai_cuc_kiem').ok).toBe(true)
    learnTimed('bk_vd_thai_cuc_kiem', 'bkvdtck_root')
    learnTimed('bk_vd_thai_cuc_kiem', 'bkvdtck_skill')

    expect(session.dispatchV3Action({ kind: 'xinfa_v3.equip_skill', slotKey: 'slot3', skillId: 'the_van_dap_khong' }).ok).toBe(true)
    expect(session.dispatchV3Action({ kind: 'xinfa_v3.equip_skill', slotKey: 'slot1', skillId: 'vo_dang_thai_cuc_kiem' }).ok).toBe(true)

    const syncedSnap = session.getSnapshot()
    const syncedContracts = session.exportV3UiContracts()
    const hud = mountReactiveComp(SkillBarHud, {
      skillSlots: syncedSnap.skillSlots,
      skillBarContracts: syncedContracts.skillBarHud,
    })
    await nextTick()

    expect(hud.host.querySelector('[data-testid="skill-slot-auto"]')?.getAttribute('data-locked')).toBe('false')
    expect(hud.host.querySelector('[data-testid="skill-slot-auto"]')?.textContent).toContain('Thái Cực Kiếm Pháp')
    expect(hud.host.querySelector('[data-testid="skill-slot-agile"]')?.getAttribute('data-locked')).toBe('false')
    expect(hud.host.querySelector('[data-testid="skill-slot-agile"]')?.textContent).toContain('Thê Vân Tung')

    // [Q] Parry slot is completely retired from SkillBarHud even when Thai Cuc Kiem is equipped!
    expect(hud.host.querySelector('[data-testid="skill-slot-parry"]')).toBeNull()
    expect(hud.host.querySelector('.parry-diamond-wrap')).toBeNull()
    expect(syncedContracts.skillBarHud.find((s) => s.slotKey === 'slot1')?.castBlockReason).toBe('wrong_weapon')

    // Live cast of [3] The Van Tung (any weapon) fires & puts slot3 on cooldown!
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' })
    const afterCastSnap = session.getSnapshot()
    expect(afterCastSnap.skillSlots.find((s) => s.slotId === 'agile')?.remainingCooldownSec).toBeGreaterThan(0)

    // Equipping a sword (kiem) via merchant + equipBagItem clears wrong_weapon block on [1] Thai Cuc Kiem!
    const sWithSilver = session.getDetachedSlices()
    sWithSilver.equipment!.silver = 500
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: sWithSilver }, wallMs)
    const bought = session.buyFromMerchant('shop_postnatal_weapon_chan_vo_sword', 'inst_test_chan_vo_sword')
    expect(bought.ok).toBe(true)
    expect(session.equipBagItem('inst_test_chan_vo_sword').ok).toBe(true)

    const kiemContracts = session.exportV3UiContracts()
    hud.state.skillSlots = session.getSnapshot().skillSlots
    hud.state.skillBarContracts = kiemContracts.skillBarHud
    await nextTick()
    expect(kiemContracts.skillBarHud.find((s) => s.slotKey === 'slot1')?.castBlockReason).toBeNull()
    expect(hud.host.querySelector('[data-testid="skill-slot-parry"]')).toBeNull()
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
    session.stepFrame(100)

    // In-combat stat lock rejects skill unequip while combat stance is active, then succeeds once combat clears.
    expect(session.dispatchV3Action({ kind: 'xinfa_v3.equip_skill', slotKey: 'slot3', skillId: null }).ok).toBe(false)
    for (let i = 0; i < 14; i += 1) session.stepFrame(500)
    expect(session.dispatchV3Action({ kind: 'xinfa_v3.equip_skill', slotKey: 'slot3', skillId: null }).ok).toBe(true)
    expect(session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)?.equippedSkillLoadout.slot3).toBeNull()

    hud.unmount()
  })

  it('A4 error wiring & Mastery damage scaling: WorldM2DrawerHost surfaces slot_role_mismatch and Lv 5 deals 2.0x Lv 1 damage', async () => {
    let wallMs = 1_700_000_000_000
    let monoMs = 0
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
      random: () => 0.5,
    })
    session.bootOrRestore()
    const learnTimed = (scrollId: string, nodeId: string) => {
      const start = session.dispatchV3Action({ kind: 'xinfa_v3.start_node_learning', scrollId, nodeId })
      expect(start.ok).toBe(true)
      const endsAtMs = (start.data?.job as { endsAtMs: number }).endsAtMs
      const dt = Math.max(1_000, endsAtMs - wallMs + 1_000)
      wallMs += dt
      monoMs += dt
      session.stepFrame(1_000)
    }
    const funded = session.getDetachedSlices()
    funded.player.insightCurrent = 8_000
    funded.player.totalInsightGained = 8_000
    funded.player.combatExp = 8_000
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: funded }, wallMs)
    expect(acquireScroll(session, 'bk_vd_the_van_tung').ok).toBe(true)
    learnTimed('bk_vd_the_van_tung', 'bkvdvt_root')
    learnTimed('bk_vd_the_van_tung', 'bkvdvt_skill')

    const slices = session.getDetachedSlices()
    const drawer = mountReactiveComp(WorldM2DrawerHost, {
      activeDrawer: 'martial_arts',
      progression: slices.progression,
      combat: slices.combat,
      v3Contracts: session.exportV3UiContracts(),
      runV3Action: (cmd: unknown) => {
        const res = session.dispatchV3Action(cmd as never)
        drawer.state.v3Contracts = session.exportV3UiContracts()
        return res
      },
    })
    await nextTick()

    const drawerPanel = await waitForEl(drawer.host, '[data-testid="martial-arts-panel"]')
    expect(drawerPanel).not.toBeNull()
    const res = session.dispatchV3Action({ kind: 'xinfa_v3.equip_skill', slotKey: 'slot1', skillId: 'the_van_dap_khong' })
    expect(res).toEqual({ ok: false, reason: 'slot_role_mismatch' })
    ;(drawer.host.querySelector('[data-testid="vohoc-codex-skill-the_van_dap_khong"]') as HTMLElement).click()
    await nextTick()
    const equipDetached = drawer.host.querySelector('[data-testid="vohoc-detached-equip-btn"]') as HTMLButtonElement | null
    expect(equipDetached).not.toBeNull()
    equipDetached!.click()
    await nextTick()
    expect(drawer.host.querySelector('[data-testid="vohoc-slot-slot3"]')?.textContent).toContain('Thê Vân Tung')
    drawer.unmount()

    // Verify Lv 5 strictly scales V3 hit damage 2.0x over Lv 1 using canonical live basic skill.
    const basicSkillDef = resolveV3MartialSkill(DEFAULT_STARTER_BASIC_SKILL_ID)!.combatSkillDef!
    const vitals = new EntityVitalsSystem(new EventBus(), () => 1)
    const attacker = session.getAssembledV3Stats()
    const makePlayer = (): MutableActionPlayer => ({
      id: 'player',
      kind: 'player',
      position: { x: 100, y: 100 },
      facing: 'east',
      aimAngleRad: 0,
      bodyRadiusPx: 16,
      actorState: 'idle',
      combatEntity: createInitialCombatEntity({
        id: 'player',
        templateId: 'vo_mon_nam',
        name: 'Hero',
        type: 'player',
        baseStats: { ...DEFAULT_FIVE_BASE_STATS },
        zoneTierIndex: 0,
        realmIndex: 0,
      }),
      isMoving: false,
      isResting: false,
      attackPoseRemainingSec: 0,
      hurtFlashRemainingMs: 0,
      cooldownBySlot: new Map(),
    })
    const makeEnemy = (): WorldEnemyActor => ({
      id: 'enemy_1',
      kind: 'enemy_actor',
      displayName: 'Moc Nhan',
      homePosition: { x: 130, y: 100 },
      position: { x: 130, y: 100 },
      facing: 'west',
      aimAngleRad: Math.PI,
      bodyRadiusPx: 16,
      actorState: 'idle',
      combatEntity: createInitialCombatEntity({
        id: 'enemy_1',
        templateId: 'moc_nhan_dummy',
        name: 'Moc Nhan',
        type: 'enemy',
        baseStats: { ...DEFAULT_FIVE_BASE_STATS, vitality: 500 },
        zoneTierIndex: 0,
        realmIndex: 0,
      }),
      spawnSpec: {
        spawnId: 'sp_dummy',
        zoneId: 'hac_thuy_town',
        templateId: 'moc_nhan_dummy',
        spritePackId: 'son_tac_bc003',
        nameKey: 'enemy.dummy',
        tier: 'normal',
        realmId: 'postnatal',
        zoneTierIndex: 0,
        element: 'physical',
        behaviorType: 'passive',
        position: { x: 130, y: 100 },
        count: 1,
        spawnRadiusPx: 32,
        aggroRadiusPx: 200,
        attackRangePx: 60,
        leashRadiusPx: 400,
        respawnMs: 10_000,
      },
      patrolWaypoints: [{ x: 130, y: 100 }],
      patrolWaypointIndex: 0,
      patrolWaitUntilMs: 0,
      basicCooldownRemainingSec: 0,
      windupElapsedSec: 0,
      windupDurationSec: 0.35,
      attackRecoverySec: 0,
      lastPathProgressAtMs: 0,
      lastProgressDistPx: 0,
      lastCombatTimestampMs: 0,
      hitFlashRemainingMs: 0,
      breakGauge: 100,
      maxBreakGauge: 100,
      brokenRemainingSec: 0,
      hurtAnimRemainingSec: 0,
      dummyOutOfCombatSec: 0,
      isMoving: false,
      currentMoveSpeedPxPerSec: 0,
    })

    const hitLv1 = resolveV3PlayerActionHit({
      attacker,
      player: makePlayer(),
      target: makeEnemy(),
      zoneTierIndex: 0,
      skill: basicSkillDef,
      isBackstab: false,
      extraDamageMultiplier: 1,
      defenderIsStunned: false,
      hitGroupId: 'hg_1',
      minTargetHp: 0,
      rolls: { hit01: 0.05, block01: 0.99, crit01: 0.99, critTier01: 0.5 },
      vitals,
      skillNodeLevel: 1,
    })
    const hitLv5 = resolveV3PlayerActionHit({
      attacker,
      player: makePlayer(),
      target: makeEnemy(),
      zoneTierIndex: 0,
      skill: basicSkillDef,
      isBackstab: false,
      extraDamageMultiplier: 1,
      defenderIsStunned: false,
      hitGroupId: 'hg_5',
      minTargetHp: 0,
      rolls: { hit01: 0.05, block01: 0.99, crit01: 0.99, critTier01: 0.5 },
      vitals,
      skillNodeLevel: 5,
    })
    expect(hitLv5.v3Result.finalDamage).toBeGreaterThan(hitLv1.v3Result.finalDamage)
    expect(hitLv5.v3Result.finalDamage / hitLv1.v3Result.finalDamage).toBeCloseTo(2.0, 1)
  })

  it('Verification fixes: sect passives carry real V3 stats, 5-tier mastery shows 1.00x..2.00x, rou Pianxiang applies cleanly, and 3-tag M3 corner ink renders', async () => {
    let wallMs = 1_760_000_000_000
    let monoMs = 0
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
      random: () => 0.5,
    })
    session.bootOrRestore()
    session.dispatchKernelCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_insight', payload: { amount: 8_000 } })
    const sectRegistry = createDefaultMartialSectRegistry()
    const allSectPassives = sectRegistry.listAllPassives()
    expect(allSectPassives.length).toBeGreaterThanOrEqual(20)

    const panel = mountReactiveComp(MartialArtsSkillPanel, {
      v3Contracts: session.exportV3UiContracts('solo'),
      progression: session.getDetachedSlices().progression,
      equippedCombatKitId: session.getDetachedSlices().combat.equippedCombatKitId,
    })
    await nextTick()
    expect(panel.host.querySelector('[data-testid="vohoc-shared-passive-pool"]')).toBeNull()
    const panelText = panel.host.textContent ?? ''
    expect(panelText).not.toContain('thieu_lam')
    expect(panelText).not.toContain('vo_dang')

    const allV3Passives = listAllV3SharedPassives(sectRegistry)
    for (const p of allSectPassives) {
      const v3Def = allV3Passives.find((x) => x.passiveId === p.passiveId)
      expect(v3Def, `Missing V3 passive def for ${p.passiveId}`).toBeDefined()
      const statKeys =
        Object.keys(v3Def!.flatStats ?? {}).length +
        Object.keys(v3Def!.pctStats ?? {}).length +
        Object.keys(v3Def!.pianXiang ?? {}).length
      expect(statKeys, `Empty V3 stats on ${p.passiveId}`).toBeGreaterThan(0)
    }

    const vmSnap = buildVoHocPanelViewModel({
      v3Contracts: session.exportV3UiContracts('solo'),
      progression: session.getDetachedSlices().progression,
      equippedCombatKitId: session.getDetachedSlices().combat.equippedCombatKitId,
      selectedSlotKey: 'slot1',
      selectedSkillId: DEFAULT_STARTER_BASIC_SKILL_ID,
      roleFilter: 'all',
      onlyMatchingRole: false,
    })
    expect(vmSnap.equippedSlotCount).toBeGreaterThanOrEqual(1)

    // 5-tier mastery displays clean Wuxia meridian track without raw 1.00x..2.00x multipliers, and Noi Thi shows 3-line header + gold nature word.
    const slot1PanelBtn = panel.host.querySelector('[data-testid="vohoc-slot-slot1"]') as HTMLButtonElement
    slot1PanelBtn.click()
    await nextTick()
    const inspectorText = panel.host.querySelector('[data-testid="vohoc-skill-inspector"]')?.textContent ?? ''
    expect(inspectorText).toContain('Quyền Pháp Cơ Bản')
    expect(inspectorText).toContain('Võ Kỹ')
    expect(panel.host.querySelector('[data-testid="vohoc-insp-type-row"] .wx-gold-word')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="vohoc-skill-inspector"] .insp-nature-pill')).toBeNull()
    expect(inspectorText).not.toContain('Thuận hệ')
    expect(inspectorText).not.toContain('Nghịch hệ')
    expect(inspectorText).not.toContain('Tốc Đánh')
    expect(inspectorText).not.toContain('Nền kình')
    expect(inspectorText).not.toContain('Cộng thêm')
    expect(panel.host.querySelector('[data-testid="vohoc-formula-card"]')).not.toBeNull()
    expect(inspectorText).not.toContain('1.00x')
    expect(inspectorText).not.toContain('1.25x')
    expect(inspectorText).not.toContain('1.50x')
    expect(inspectorText).not.toContain('1.75x')
    expect(inspectorText).not.toContain('2.00x')
    expect(inspectorText).not.toContain('+30% Uy lực')
    for (const lv of [1, 2, 3, 4, 5] as const) {
      const emblem = panel.host.querySelector(`[data-testid="vohoc-jingjie-tier-${lv}"]`) as HTMLElement
      expect(emblem?.getAttribute('aria-label')).toBe(viLocale.v3.voHoc.masteryTiers[`lv${lv}`])
    }
    const tier2El = panel.host.querySelector('[data-testid="vohoc-jingjie-tier-2"]') as HTMLElement
    tier2El.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.title).toBe(viLocale.v3.voHoc.masteryTiers.lv2)
    const tier2Lines = (useTooltip().content.value?.descriptionLines ?? []).map((l) => l.text).join('\n')
    expect(tier2Lines).toContain(viLocale.v3.voHoc.powerRatioShort)
    expect(tier2Lines).not.toContain('1.25x')
    tier2El.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(useTooltip().content.value).toBeNull()
    panel.unmount()

    // Learn the_van_dap_khong (rou Pianxiang) and verify HUD + combat bridge honor its Pianxiang cleanly.
    const learnTimed = (scrollId: string, nodeId: string) => {
      const start = session.dispatchV3Action({ kind: 'xinfa_v3.start_node_learning', scrollId, nodeId })
      expect(start.ok).toBe(true)
      const endsAtMs = (start.data?.job as { endsAtMs: number }).endsAtMs
      const dt = Math.max(1_000, endsAtMs - wallMs + 1_000)
      wallMs += dt
      monoMs += dt
      session.stepFrame(1_000)
    }
    const postEnroll = session.getDetachedSlices()
    postEnroll.world.currentZoneId = 'sect_tung_son_thieu_lam'
    postEnroll.player.insightCurrent = 12_000
    postEnroll.player.totalInsightGained = 12_000
    postEnroll.player.combatExp = 12_000
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: postEnroll }, wallMs)
    expect(enrollReturningSectMemberForTest(session, 'thieu_lam', 'xuat_gia').ok).toBe(true)
    expect(acquireScroll(session, 'bk_vd_the_van_tung').ok).toBe(true)
    learnTimed('bk_vd_the_van_tung', 'bkvdvt_root')
    learnTimed('bk_vd_the_van_tung', 'bkvdvt_skill')
    expect(
      session.dispatchV3Action({ kind: 'xinfa_v3.equip_skill', slotKey: 'slot3', skillId: 'the_van_dap_khong' }).ok,
    ).toBe(true)
    const liveAgileSlot = session.getSnapshot().skillSlots.find((s) => s.slotId === 'agile')
    expect(liveAgileSlot?.skillId).toBe('the_van_dap_khong')

    const v3AgileHud = session.exportV3UiContracts('solo').skillBarHud.find((s) => s.slotKey === 'slot3')
    const catalogEntry = resolveV3MartialSkill('the_van_dap_khong', sectRegistry)!
    expect(v3AgileHud?.pianxiangType).toBe('rou')
    expect(catalogEntry.pianxiangType).toBe('rou')

    const attacker = session.getAssembledV3Stats()
    const player: MutableActionPlayer = {
      id: 'player',
      kind: 'player',
      position: { x: 0, y: 0 },
      facing: 'east',
      aimAngleRad: 0,
      bodyRadiusPx: 16,
      actorState: 'idle',
      combatEntity: createInitialCombatEntity({
        id: 'player',
        templateId: 'vo_mon_nam',
        name: 'Hero',
        type: 'player',
        baseStats: { ...DEFAULT_FIVE_BASE_STATS },
        zoneTierIndex: 0,
        realmIndex: 0,
      }),
      isMoving: false,
      isResting: false,
      attackPoseRemainingSec: 0,
      hurtFlashRemainingMs: 0,
      cooldownBySlot: new Map(),
    }
    const mkEnemy = (id: string): WorldEnemyActor => ({
      id,
      kind: 'enemy_actor',
      displayName: 'Moc Nhan',
      homePosition: { x: 60, y: 0 },
      position: { x: 60, y: 0 },
      facing: 'west',
      aimAngleRad: Math.PI,
      bodyRadiusPx: 16,
      actorState: 'idle',
      combatEntity: createInitialCombatEntity({
        id,
        templateId: 'moc_nhan_dummy',
        name: 'Moc Nhan',
        type: 'enemy',
        baseStats: { ...DEFAULT_FIVE_BASE_STATS, vitality: 500 },
        zoneTierIndex: 0,
        realmIndex: 0,
      }),
      spawnSpec: {
        spawnId: 'sp_dummy',
        zoneId: 'hac_thuy_town',
        templateId: 'moc_nhan_dummy',
        spritePackId: 'son_tac_bc003',
        nameKey: 'enemy.dummy',
        tier: 'normal',
        realmId: 'postnatal',
        zoneTierIndex: 0,
        element: 'physical',
        behaviorType: 'passive',
        position: { x: 60, y: 0 },
        count: 1,
        spawnRadiusPx: 32,
        aggroRadiusPx: 200,
        attackRangePx: 60,
        leashRadiusPx: 400,
        respawnMs: 10_000,
      },
      patrolWaypoints: [{ x: 60, y: 0 }],
      patrolWaypointIndex: 0,
      patrolWaitUntilMs: 0,
      basicCooldownRemainingSec: 0,
      windupElapsedSec: 0,
      windupDurationSec: 0.35,
      attackRecoverySec: 0,
      lastPathProgressAtMs: 0,
      lastProgressDistPx: 0,
      lastCombatTimestampMs: 0,
      hitFlashRemainingMs: 0,
      breakGauge: 100,
      maxBreakGauge: 100,
      brokenRemainingSec: 0,
      hurtAnimRemainingSec: 0,
      dummyOutOfCombatSec: 0,
      isMoving: false,
      currentMoveSpeedPxPerSec: 0,
    })
    const vitals = new EntityVitalsSystem(new EventBus(), () => 1_000)
    const rouStrikeEntry = resolveV3MartialSkill('vo_dang_mien_chuong', sectRegistry)!
    expect(rouStrikeEntry.pianxiangType).toBe('rou')
    const attackerRou = { ...attacker, mainPianxiang: 'rou' as const, tiLi: 40, neiLi: 40 }
    const hitRou = resolveV3PlayerActionHit({
      attacker: attackerRou,
      player,
      target: mkEnemy('dummy_rou'),
      zoneTierIndex: 0,
      skill: rouStrikeEntry.combatSkillDef!,
      isBackstab: false,
      extraDamageMultiplier: 1,
      defenderIsStunned: false,
      hitGroupId: 'hit_rou',
      minTargetHp: 0,
      rolls: { hit01: 0.5, block01: 0.99, crit01: 0.99, critTier01: 0.5 },
      vitals,
      pianxiangOverride: rouStrikeEntry.pianxiangType,
    })
    const hitYin = resolveV3PlayerActionHit({
      attacker: attackerRou,
      player,
      target: mkEnemy('dummy_yin'),
      zoneTierIndex: 0,
      skill: rouStrikeEntry.combatSkillDef!,
      isBackstab: false,
      extraDamageMultiplier: 1,
      defenderIsStunned: false,
      hitGroupId: 'hit_yin',
      minTargetHp: 0,
      rolls: { hit01: 0.5, block01: 0.99, crit01: 0.99, critTier01: 0.5 },
      vitals,
      pianxiangOverride: 'yin',
    })
    expect(hitRou.v3Result.offNaturePenaltyApplied).toBe(false)
    expect(hitYin.v3Result.offNaturePenaltyApplied).toBe(true)
    expect(hitRou.v3Result.finalDamage).toBeGreaterThan(hitYin.v3Result.finalDamage)

    // Simultaneous 2-tag M3 corner ink rendering (Top-Left Tran + Top-Right Van, zero Phan) on 1 SlotView tile.
    const baseTileVm = vmSnap.learnedSkills[0]!
    const twoTagSkill = {
      ...baseTileVm,
      skillId: 'test_two_tag_skill',
      typeTagId: 'tran' as const,
      equippedInSlot: 'slot1' as const,
    }
    const libMounted = mountReactiveComp(VoHocSkillLibrary, {
      skills: [twoTagSkill],
      selectedSkillId: 'test_two_tag_skill',
    })
    await nextTick()
    const tileEl = libMounted.host.querySelector('[data-testid="vohoc-codex-skill-test_two_tag_skill"]') as HTMLElement
    expect(tileEl).not.toBeNull()
    expect(tileEl.querySelector('[data-tag-id="tran"]')?.getAttribute('src')).toMatch(/tag-tran\.png\?v=\d+$/)
    expect(tileEl.querySelector('[data-tag-id="phan"]')).toBeNull()
    expect(tileEl.querySelector('[data-tag-id="van"]')?.getAttribute('src')).toMatch(/tag-van\.png\?v=\d+$/)
    libMounted.unmount()
  })

  it('purges legacy Wu Xing fallback skills on sect join, updates empty-slot callout, and keeps SkillBarHud clean without Universal Dash', async () => {
    setActivePinia(createPinia())
    const wallMs = 1_700_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.5,
    })
    session.bootOrRestore()

    const preJoin = session.getDetachedSlices()
    preJoin.world.currentZoneId = 'sect_tung_son_thieu_lam'
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: preJoin }, wallMs)
    expect(enrollReturningSectMemberForTest(session, 'thieu_lam', 'xuat_gia').ok).toBe(true)

    const postJoinSnap = session.getSnapshot()
    const purgedIds = ['vo_mon_liem_hoa_chuong', 'vo_mon_lac_bo_than_phap', 'vo_mon_cuu_cung_chan_dia']
    const agileSlot = postJoinSnap.skillSlots.find((s) => s.slotId === 'agile')
    expect(agileSlot?.locked).toBe(true)
    expect(purgedIds).not.toContain(agileSlot?.skillId)
    expect(postJoinSnap.skillSlots.find((s) => s.slotId === 'special')?.locked).toBe(true)
    expect(postJoinSnap.skillSlots.find((s) => s.slotId === 'special')?.skillId).toBe('empty_slot_special')
    expect(postJoinSnap.skillSlots.find((s) => s.slotId === 'ultimate')?.locked).toBe(true)
    expect(postJoinSnap.skillSlots.find((s) => s.slotId === 'ultimate')?.skillId).toBe('empty_slot_ultimate')

    const vmPostJoin = buildVoHocPanelViewModel({
      v3Contracts: session.exportV3UiContracts('solo'),
      progression: session.getDetachedSlices().progression,
      equippedCombatKitId: session.getDetachedSlices().combat.equippedCombatKitId,
      selectedSlotKey: 'slot3',
      selectedSkillId: null,
    })
    expect(vmPostJoin.diamondSlots.map((s) => s.meta.slotKey)).toEqual(['slot1', 'slot3'])
    expect(vmPostJoin.diamondSlots.find((s) => s.meta.slotKey === 'slot3')?.skill).toBeNull()
    for (const badId of purgedIds) {
      expect(vmPostJoin.learnedSkills.some((s) => s.skillId === badId)).toBe(false)
    }

    session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' })
    const afterCast = session.stepFrame(50)
    const lockCallout = afterCast.vfxEvents.find((ev) => ev.burstKind === 'slot_locked')
    expect(lockCallout?.labelText).toBe('Chưa trang bị chiêu thức ở ô này!')

    const hud = mountReactiveComp(SkillBarHud, {
      skillSlots: postJoinSnap.skillSlots,
      skillBarContracts: session.exportV3UiContracts('solo').skillBarHud,
      parryCooldownSec: 0,
    })
    await nextTick()
    expect(hud.host.querySelector('[data-testid="hud-dash-indicator"]')).toBeNull()
    expect(hud.host.querySelector('[data-testid="btn-hud-dash"]')).toBeNull()
    expect(hud.host.querySelector('[data-testid="skill-slot-auto"]')).not.toBeNull()
    hud.unmount()
  })

  it('syncs Tat Phong Luu Anh dynamic -25% MP discount into skillBarHud + SkillBarHud.vue, rejects stale slotQ, and matches Vo Hoc / HUD skill icons', async () => {
    setActivePinia(createPinia())
    let wallMs = 1_700_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.5,
    })
    session.bootOrRestore()

    const slices = session.getDetachedSlices()
    slices.player.realmId = 'great_grandmaster'
    const eq = slices.equipment!
    eq.silver = 5_000
    expect(
      buyFromStarterMerchant({
        slice: eq,
        entryId: 'shop_postnatal_weapon_chan_vo_sword',
        playerRealmId: 'postnatal',
        instanceId: 'sync_kiem_1',
      }).ok,
    ).toBe(true)
    expect(equipItemFromBag(eq, 'sync_kiem_1').ok).toBe(true)

    const xSlice = slices.xinfaV3!
    for (const sid of ['giang_ho_thien_nhan_quyet', 'bk_vd_thai_cuc_kiem', 'bk_vd_the_van_tung']) {
      if (!xSlice.ownedScrollIds.includes(sid)) xSlice.ownedScrollIds.push(sid)
    }
    xSlice.xinfaDeck = { mainScrollId: 'giang_ho_thien_nhan_quyet', subScrollIds: [] }
    xSlice.scrollGraphsById = {
      ...xSlice.scrollGraphsById,
      giang_ho_thien_nhan_quyet: {
        nodeLevels: { ghtn_root: 1, ghtn_psv_tat_phong: 1 },
        netPaidInsight: 0,
        netPaidCombatExp: 0,
        spellJingjieLevels: {},
      },
      bk_vd_thai_cuc_kiem: {
        nodeLevels: { bkvdtck_root: 1, bkvdtck_skill: 1 },
        netPaidInsight: 0,
        netPaidCombatExp: 0,
        spellJingjieLevels: {},
      },
      bk_vd_the_van_tung: {
        nodeLevels: { bkvdvt_root: 1, bkvdvt_skill: 1 },
        netPaidInsight: 0,
        netPaidCombatExp: 0,
        spellJingjieLevels: {},
      },
    }
    xSlice.unlockedPassiveIds = ['passive_gh_tat_phong_luu_anh']
    xSlice.learnedSkillIds = ['skill_basic_kiem_phap', 'vo_dang_thai_cuc_kiem', 'the_van_dap_khong']
    // Start with stale slotQ while slot1 is a non-parry skill -> HUD contract MUST reject stale slotQ!
    xSlice.equippedSkillLoadout = {
      slot1: 'skill_basic_kiem_phap',
      slot2: null,
      slot3: 'the_van_dap_khong',
      slot4: null,
      slotQ: 'vo_dang_thai_cuc_kiem',
    }
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)

    const staleContracts = session.exportV3UiContracts('solo')
    expect(staleContracts.skillBarHud.map((s) => s.slotKey)).toEqual(['slot1', 'slot2', 'slot3', 'slot4'])
    expect(staleContracts.skillBarHud.find((s) => s.slotKey === ('slotQ' as never))).toBeUndefined()

    // Now equip vo_dang_thai_cuc_kiem (base 22 MP) into slot1 and cast [3] Than Phap to trigger Tat Phong Luu Anh (-25% -> 17 MP for 4s).
    expect(session.dispatchV3Action({ kind: 'xinfa_v3.equip_skill', slotKey: 'slot1', skillId: 'vo_dang_thai_cuc_kiem' }).ok).toBe(true)
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' })
    wallMs += 50
    session.stepFrame(50)

    const playerEntity = session.combatRuntime.getPlayerCombatEntity()!
    // Set currentMp = 17 (strictly below static 22 MP, equal to dynamic Tat Phong discounted 17 MP).
    playerEntity.currentMp = 17
    const liveSnap = session.getSnapshot()
    const liveContracts = session.exportV3UiContracts('solo')
    const snapAuto = liveSnap.skillSlots.find((s) => s.slotId === 'auto')!
    const contractAuto = liveContracts.skillBarHud.find((s) => s.slotKey === 'slot1')!

    expect(snapAuto.mpCost).toBe(17)
    expect(snapAuto.isReady).toBe(true)
    expect(contractAuto.effectiveMpCost).toBe(17)
    expect(contractAuto.castBlockReason).toBeNull()

    // Mount SkillBarHud.vue: MUST NOT render a false low_mp badge, tooltip MUST show 17 MP, and the bespoke icon MUST match Vo Hoc.
    const hud = mountReactiveComp(SkillBarHud, {
      skillSlots: liveSnap.skillSlots,
      skillBarContracts: liveContracts.skillBarHud,
      parryCooldownSec: 0,
      attackSpeed: liveSnap.player.attackSpeed ?? 1,
    })
    await nextTick()
    const autoBadge = hud.host.querySelector('[data-testid="skill-v3-badge-auto"]')
    expect(autoBadge?.classList.contains('is-blocked')).not.toBe(true)
    const autoImgHref = hud.host.querySelector('#hkh-ds-slot-auto')?.parentElement?.parentElement?.querySelector('image')?.getAttribute('href') ?? ''
    expect(autoImgHref).toBe('/assets/ui/wuxia-skills/skill_vo_dang_thai_cuc_kiem.png?v=2')
    hud.host.querySelector('[data-testid="skill-slot-auto"]')?.dispatchEvent(new MouseEvent('mouseenter'))
    await nextTick()
    expect(hud.host.querySelector('[data-testid="skill-hover-tooltip"]')?.textContent).toContain('17')
    hud.unmount()

    // Verify Vo Hoc panel uses the exact same bespoke iconName for vo_dang_thai_cuc_kiem.
    const vm = buildVoHocPanelViewModel({
      v3Contracts: liveContracts,
      progression: session.getDetachedSlices().progression,
      equippedCombatKitId: session.getDetachedSlices().combat.equippedCombatKitId,
      selectedSlotKey: 'slot1',
      selectedSkillId: 'vo_dang_thai_cuc_kiem',
    })
    expect(vm.selectedSkill?.iconName).toBe('skill_vo_dang_thai_cuc_kiem')

    // Reactive Item 18 check on VoHocSkillInspector: is-on-nature vs is-off-nature toggle cleanly on [data-testid="vohoc-formula-card"].
    const kiemSkillVm = vm.learnedSkills.find((s) => s.skillId === 'skill_basic_kiem_phap')!
    const inspMounted = mountReactiveComp(VoHocSkillInspector, {
      skill: { ...kiemSkillVm, formulaPreview: undefined, skillNodeLevel: 2 },
      heldWeapon: 'kiem' as const,
      mainPianxiang: kiemSkillVm.pianxiangType,
      selectedSlotKey: 'slot1' as const,
      jingjieTiers: vm.jingjieTiers,
    })
    await nextTick()
    const formulaCard = inspMounted.host.querySelector('[data-testid="vohoc-formula-card"]') as HTMLElement
    expect(formulaCard.classList.contains('is-on-nature')).toBe(true)
    expect(formulaCard.classList.contains('is-off-nature')).toBe(false)
    expect(inspMounted.host.querySelector('.insp-nature-pill')).toBeNull()
    expect(inspMounted.host.textContent).not.toContain('Thuận hệ')
    expect(inspMounted.host.textContent).not.toContain('Nghịch hệ')
    expect(inspMounted.host.textContent).not.toContain('Tốc Đánh')
    expect(inspMounted.host.querySelector('[data-testid="vohoc-insp-desc"]')?.textContent).not.toContain('Cao Cấp')
    expect(inspMounted.host.querySelector('[data-testid="vohoc-insp-advanced-desc"]')).toBeNull()

    inspMounted.state.mainPianxiang = 'rou'
    await nextTick()
    expect(formulaCard.classList.contains('is-off-nature')).toBe(true)
    expect(formulaCard.classList.contains('is-on-nature')).toBe(false)
    inspMounted.unmount()

    // Live panel check with equipped Thai Cuc Kiem in [Vo]: zero slotQ diamond, selecting Thai Cuc Kiem shows gold Nhu calligraphy.
    const liveSlices = session.getDetachedSlices()
    const voHocPanel = mountReactiveComp(MartialArtsSkillPanel, {
      progression: liveSlices.progression,
      equippedCombatKitId: liveSlices.combat.equippedCombatKitId,
      v3Contracts: liveContracts,
      v3ActionError: null,
      onV3Action: () => undefined,
    })
    await nextTick()
    expect(voHocPanel.host.querySelector('[data-testid="vohoc-slot-slotQ"]')).toBeNull()

    const thaiCucTile = voHocPanel.host.querySelector('[data-testid="vohoc-codex-skill-vo_dang_thai_cuc_kiem"]') as HTMLElement
    thaiCucTile.click()
    await nextTick()
    expect(voHocPanel.host.querySelector('[data-testid="vohoc-insp-type-row"] .wx-gold-word')?.textContent).toBe('Nhu')
    expect(voHocPanel.host.querySelector('[data-testid="vohoc-formula-expr"]')?.textContent ?? '').not.toContain('Nền kình')
    voHocPanel.unmount()

    // Explicit Duong gold calligraphy check in VoHocSkillInspector (VI renders WuxiaCalligraphyWord 'Duong' with dbar-inline spacing).
    const yangInsp = mountReactiveComp(VoHocSkillInspector, {
      skill: { ...kiemSkillVm, pianxiangType: 'yang' as const, formulaPreview: undefined, skillNodeLevel: 2 },
      heldWeapon: 'kiem' as const,
      mainPianxiang: 'yang' as const,
      selectedSlotKey: 'slot1' as const,
      jingjieTiers: vm.jingjieTiers,
    })
    await nextTick()
    const yangWord = yangInsp.host.querySelector('[data-testid="vohoc-insp-type-row"] .wx-gold-word')
    expect(yangWord?.textContent).toBe('Dương')
    yangInsp.unmount()

    // Internal skill with Du nature renders preceded-by-text gold Word without clipping 'Dua tren: Noi cong'.
    const internalDuInsp = mountReactiveComp(VoHocSkillInspector, {
      skill: { ...kiemSkillVm, damageType: 'internal' as const, pianxiangType: 'du' as const, formulaPreview: undefined, skillNodeLevel: 2 },
      heldWeapon: 'kiem' as const,
      mainPianxiang: 'du' as const,
      selectedSlotKey: 'slot1' as const,
      jingjieTiers: vm.jingjieTiers,
    })
    await nextTick()
    const exprEl = internalDuInsp.host.querySelector('[data-testid="vohoc-formula-expr"]')
    expect(exprEl?.textContent).toContain('Dựa trên: Nội công')
    expect(exprEl?.querySelector('.wx-gold-word')?.textContent).toBe('Độc')
    expect(exprEl?.querySelector('.wx-gold-word')?.classList.contains('wx-gold-word--dbar-inline')).toBe(true)
    internalDuInsp.unmount()

    // Direct slot1 tooltip check with hudContract === null (must show Vo Ky & slot1 MP cost cleanly).
    const trViDirect = (k: string, p?: Record<string, string | number>) => {
      const parts = k.split('.')
      let cur: unknown = viLocale
      for (const part of parts) cur = cur && typeof cur === 'object' ? (cur as Record<string, unknown>)[part] : undefined
      if (typeof cur !== 'string') return k
      return p ? cur.replace(/\{(\w+)\}/g, (_, g) => String(p[g] ?? `{${g}}`)) : cur
    }
    const kiemTipNullContract = buildVoHocSlotTooltip(
      {
        meta: { slotKey: 'slot1', shortKey: 'Võ', hotkeyKey: 'v3.voHoc.slotRoles.slot1', roleNameKey: 'v3.voHoc.slotRoles.slot1' },
        skill: vm.learnedSkills.find((s) => s.skillId === 'vo_dang_thai_cuc_kiem')!,
        hudContract: null,
        wrongWeapon: false,
        canUnequip: true,
      },
      trViDirect,
    )
    expect(kiemTipNullContract.badge).toContain('Võ Kỹ')
    expect(kiemTipNullContract.description).toContain('Nội Lực')

    // KeepAlive drawer switch test (WorldM2DrawerHost): switching heart_methods <-> martial_arts clears selection & Thao on both.
    const kaHost = mountReactiveComp(WorldM2DrawerHost, {
      activeDrawer: 'heart_methods',
      progression: liveSlices.progression,
      equippedCombatKitId: liveSlices.combat.equippedCombatKitId,
      v3Contracts: liveContracts,
    })
    const mainSlotBtn = await waitForEl(kaHost.host, '[data-testid="tp-slot-main"] button')
    mainSlotBtn.click()
    await nextTick()
    expect(kaHost.host.querySelector('[data-testid="tp-cta-unequip-main"]')).not.toBeNull()

    kaHost.state.activeDrawer = 'martial_arts'
    const voSlot1Btn = await waitForEl(kaHost.host, '[data-testid="vohoc-slot-slot1"]')
    expect(kaHost.host.querySelector('[data-testid="vohoc-detached-unequip-btn"]')).toBeNull()
    expect(kaHost.host.querySelector('[data-testid="vohoc-inspector-empty"]')).not.toBeNull()
    voSlot1Btn.click()
    await nextTick()
    expect(kaHost.host.querySelector('[data-testid="vohoc-detached-unequip-btn"]')).not.toBeNull()

    kaHost.state.activeDrawer = 'heart_methods'
    await waitForEl(kaHost.host, '[data-testid="tp-slot-main"]')
    expect(kaHost.host.querySelector('[data-testid="tp-cta-unequip-main"]')).toBeNull()

    kaHost.state.activeDrawer = 'martial_arts'
    await waitForEl(kaHost.host, '[data-testid="vohoc-slot-slot1"]')
    expect(kaHost.host.querySelector('[data-testid="vohoc-detached-unequip-btn"]')).toBeNull()
    expect(kaHost.host.querySelector('[data-testid="vohoc-inspector-empty"]')).not.toBeNull()
    kaHost.unmount()
  })

  it('emits [Thu hoach] logs, floating 3D callouts, and fixes Ky Ngo store dismiss/reset state', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const notifyStore = useUiNotificationStore()

    hudStore.syncKyNgoState({
      spawnId: 'sp_kn_01',
      stepId: 'KN01',
      zoneId: 'du_tien_dao',
      position: { x: 200, y: 200 },
      spawnedAtMs: 1_000,
      expiresAtMs: 99_000,
      engaged: false,
      npcNameKey: 'kyNgo.npc',
      promptKey: 'kyNgo.prompt',
    } as never)
    hudStore.dismissKyNgoAmbientToast('sp_kn_01')
    expect(hudStore.kyNgoAmbientToastDismissedSpawnId).toBe('sp_kn_01')
    hudStore.dismissKyNgoAmbientToast(null)
    expect(hudStore.kyNgoAmbientToastDismissedSpawnId).toBeNull()
    hudStore.markKyNgoSpawnLogged('sp_kn_01')
    hudStore.markM5RumorLogged('rm_01')
    expect(hudStore.hasLoggedKyNgoSpawn('sp_kn_01')).toBe(true)
    expect(hudStore.hasLoggedM5Rumor('rm_01')).toBe(true)
    hudStore.resetKyNgoUiState()
    expect(hudStore.kyNgoActiveSpawn).toBeNull()
    expect(hudStore.kyNgoAmbientToastDismissedSpawnId).toBeNull()
    expect(hudStore.loggedKyNgoSpawnIds).toEqual([])
    expect(hudStore.loggedM5RumorKeys).toEqual([])

    const wallMs = 1_760_800_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
      random: () => 0.4,
    })
    session.startNewCharacter({
      characterName: 'TestFeedback',
      originId: 'du_hiep',
      gender: 'female',
      wuXing: 6,
      fuYuan: 4,
      hairId: 'default',
      outfitId: 'default',
    })
    const calloutSpy = vi.spyOn(session.combatRuntime, 'pushActivityCallout')

    emitIslandActivityOutcomeFeedback({
      coordinator: session,
      audioMuted: true,
      outcome: {
        ok: true,
        status: 'completed',
        seq: 1,
        spotId: 'drill_nganh_cong',
        kind: 'duong_thanh',
        animActionKey: 'drill_nganh_cong',
        completedAtMs: wallMs,
        debitedPoolKey: 'cultivationSpirit',
        debitedAmount: 20,
        moodCost: 8,
        appliedStatGains: { tiLi: 0.85, genGu: 0.85 },
      },
    })
    expect(notifyStore.history.some((e) => e.channel === 'loot' && e.text?.includes('+0.8'))).toBe(true)
    expect(calloutSpy).toHaveBeenCalledWith(expect.stringContaining('+0.8'))

    emitIslandActivityOutcomeFeedback({
      coordinator: session,
      audioMuted: true,
      outcome: {
        ok: false,
        status: 'cancelled',
        seq: 2,
        spotId: 'drill_khinh_cong',
        kind: 'duong_thanh',
        animActionKey: 'drill_khinh_cong',
        completedAtMs: wallMs + 1000,
      },
    })
    expect(notifyStore.history.some((e) => e.channel === 'system' && e.text?.includes('drill_khinh_cong'))).toBe(true)

    emitHomesteadActionSuccessFeedback({
      coordinator: session,
      audioMuted: true,
      action: { kind: 'solve_chess', steleId: 'tran_lung' },
      data: { sixArtExpGained: 60, wuXingGained: 2, moodDelta: 14 },
    })
    expect(notifyStore.history.some((e) => e.channel === 'loot' && e.text?.includes('+2') && e.text?.includes('+60 EXP'))).toBe(true)

    emitHomesteadActionSuccessFeedback({
      coordinator: session,
      audioMuted: true,
      action: { kind: 'play_music', songBuffId: 'thanh_tam_pho' },
      data: { sixArtExpGained: 75, moodDelta: 18 },
    })
    expect(notifyStore.history.some((e) => e.channel === 'loot' && e.text?.includes('+75 EXP'))).toBe(true)

    emitHomesteadActionSuccessFeedback({
      coordinator: session,
      audioMuted: true,
      action: { kind: 'craft_alchemy_poison', recipeId: 'rec_kim_sang', batchCount: 1, minigameGrade: 'good' },
      data: { profession: 'y_thuat', outputItemId: 'kim_sang_duoc', outputQty: 2, expGained: 40 },
    })
    expect(notifyStore.history.some((e) => e.channel === 'loot' && e.text?.includes('+40 EXP'))).toBe(true)

    emitHomesteadActionSuccessFeedback({
      coordinator: session,
      audioMuted: true,
      action: { kind: 'brew_island_wine', recipeId: 'rec_ruou_hau_nhi', batchCount: 1, minigameGrade: 'perfect' },
      data: { profession: 'tuu_nghe', outputItemId: 'ruou_hau_nhi', outputQty: 1, expGained: 55 },
    })
    expect(notifyStore.history.some((e) => e.channel === 'loot' && e.text?.includes('+55 EXP'))).toBe(true)

    emitHomesteadActionSuccessFeedback({
      coordinator: session,
      audioMuted: true,
      action: { kind: 'complete_garden_match2', poolId: 'herb', grade: 'good', matchedMaterialIds: ['cam_thao'] },
      data: { rewards: { cam_thao: 3 } },
    })
    expect(notifyStore.history.some((e) => e.channel === 'loot' && e.text?.includes('+3'))).toBe(true)

    emitHomesteadActionSuccessFeedback({
      coordinator: session,
      audioMuted: true,
      action: { kind: 'complete_mining_match3', grade: 'perfect', clearedByTile: {}, veinBursts: 1, coreDetonations: 0 },
      data: { rewards: { tinh_thiet: 4 } },
    })
    expect(notifyStore.history.some((e) => e.channel === 'loot' && e.text?.includes('+4'))).toBe(true)

    emitHomesteadActionSuccessFeedback({
      coordinator: session,
      audioMuted: true,
      action: { kind: 'catch_island_fish', minigameGrade: 'perfect' },
      data: { fishId: 'ca_chep_vang', qty: 1 },
    })
    expect(notifyStore.history.some((e) => e.channel === 'loot' && e.text?.includes('+1'))).toBe(true)

    emitHomesteadActionSuccessFeedback({
      coordinator: session,
      audioMuted: true,
      action: { kind: 'sell_island_fish', fishId: 'ca_chep_vang', qty: 1 },
      data: { silverGained: 35 },
    })
    expect(notifyStore.history.some((e) => e.channel === 'loot' && e.text?.includes('+35'))).toBe(true)

    emitHomesteadActionSuccessFeedback({
      coordinator: session,
      audioMuted: true,
      action: { kind: 'consume_food_wine', itemId: 'kim_sang_duoc' },
      data: { hpRestored: 180 },
    })
    expect(notifyStore.history.some((e) => e.channel === 'loot' && e.text?.includes('+180 HP'))).toBe(true)

    // Verify Lv 1 -> Lv 2 basic skill level-up (both record_skill_cast and upgradeBasicSkill) emits chat log + callout
    const starterBasicId = session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!.learnedSkillIds.find((id) => id.startsWith('skill_basic_')) ?? DEFAULT_STARTER_BASIC_SKILL_ID
    session.drainUiFeedbackEvents()
    for (let i = 0; i < 100; i += 1) {
      session.kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'record_skill_cast', payload: { skillId: starterBasicId } })
    }
    const countBeforeBasicDrain = notifyStore.history.length
    drainCoordinatorUiFeedbackEvents({ coordinator: session, audioMuted: true })
    expect(notifyStore.history.length).toBeGreaterThan(countBeforeBasicDrain)
    const upgradeRes = session.upgradeBasicSkill(starterBasicId)
    expect(upgradeRes.ok).toBe(true)

    // Verify controller syncV3Projection catches fast seq=1 drill completion and logs error once (without travelToastKey)
    let currentWallMs = wallMs + 5_000
    const ctrlSession = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => currentWallMs, monotonicNow: () => 0 }),
      random: () => 0.4,
    })
    ctrlSession.startNewCharacter({
      characterName: 'CtrlTester',
      originId: 'du_hiep',
      gender: 'female',
      wuXing: 6,
      fuYuan: 4,
      hairId: 'default',
      outfitId: 'default',
    })
    const homesteadCtrl = createWorldHomesteadController({
      hudStore,
      getCoordinator: () => ctrlSession,
      onAfterMutation: () => {},
    })
    homesteadCtrl.syncV3Projection()
    hudStore.setTravelToastKey(null)
    const errRes = homesteadCtrl.handleHomesteadAction({ kind: 'start_spot', spotId: 'invalid_spot_x' })
    expect(errRes.ok).toBe(false)
    expect(hudStore.homesteadStatusKey).toBe('homestead.errors.unknown_island_spot')
    expect(hudStore.travelToastKey).toBeNull()

    const preDrillHistCount = notifyStore.history.length
    const drillStart = ctrlSession.dispatchKernelCommand({
      moduleId: 'six_arts_homestead_v3',
      action: 'start_island_activity',
      payload: { spotId: 'drill_nganh_cong' },
    })
    expect(drillStart.ok).toBe(true)
    for (let t = 0; t < 25; t += 1) {
      currentWallMs += 200
      ctrlSession.stepFrame(200)
    }
    homesteadCtrl.syncV3Projection()
    expect(notifyStore.history.slice(preDrillHistCount).some((e) => e.channel === 'loot')).toBe(true)

    // Verify Chu Thien cap warning toast fallback resolution carries clean non-empty text
    const capToast = resolveChuThienToggleToastKey('daily_online_chu_thien_cap_reached')
    expect(capToast.key).toBe('homestead.chuThienErrors.daily_online_chu_thien_cap_reached')
    expect(capToast.fallbackText).toContain('4 giờ/ngày')
    calloutSpy.mockRestore()
  })
})
