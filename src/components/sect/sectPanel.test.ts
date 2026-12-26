import { enrollReturningSectMemberForTest } from '../../core/orchestration/sectEnrollmentTestFixture'
// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, nextTick, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { DU_TIEN_DAO_ZONE_ID } from '@/core/homestead/DuTienDaoIslandCatalog'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import { createWorldViewportControllers } from '@/components/world/createWorldViewportControllers'
import WorldM2DrawerHost from '@/components/world/WorldM2DrawerHost.vue'
import SectCodexCard from './SectCodexCard.vue'
import SectPanel from './SectPanel.vue'
import { getSectPresentationTheme, resolveSectDutyVisual } from './sectPresentationThemes'

function mountPanel(component: Component, props: Record<string, unknown>, locale: 'vi' | 'en' = 'vi') {
  const pinia = createPinia()
  setActivePinia(pinia)
  const i18n = createI18n({
    legacy: false,
    locale,
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  const app = createApp(component, props).use(pinia).use(i18n)
  app.mount(host)
  return { host, unmount: () => app.unmount() }
}

const EXPECTED_SECT_THEMES = [
  {
    sectId: 'thieu_lam',
    layout: 'altar_symmetrical',
    hqZoneId: 'sect_tung_son_thieu_lam',
    envoyNpcId: 'npc_thieu_lam_huyen_tu',
    backdropUrl: '/assets/ui/sect/thieu-lam-silhouette-bg.webp',
    sanctumBackdropUrl: '/assets/ui/sect/thieu-lam-sanctum-bg.webp',
    live: true,
  },
  {
    sectId: 'vo_dang',
    layout: 'taiji_dual_polarity',
    hqZoneId: 'sect_vo_dang',
    envoyNpcId: 'npc_vo_dang_truong_mon',
    backdropUrl: '/assets/ui/sect/vo-dang-silhouette-bg.webp',
    sanctumBackdropUrl: '/assets/ui/sect/vo-dang-silhouette-bg.webp',
    live: true,
  },
  {
    sectId: 'ngu_doc',
    layout: 'arcane_asymmetric',
    hqZoneId: 'sect_ngu_doc',
    envoyNpcId: 'npc_ngu_doc_lam_phuong_hoang',
    backdropUrl: null,
    sanctumBackdropUrl: null,
    live: false,
  },
  {
    sectId: 'dao_hoa_dao',
    layout: 'pavilion_gallery',
    hqZoneId: 'sect_dao_hoa_dao',
    envoyNpcId: 'npc_dao_hoa_hoang_duoc_su',
    backdropUrl: null,
    sanctumBackdropUrl: null,
    live: false,
  },
  {
    sectId: 'cai_bang',
    layout: 'brotherhood_ledger',
    hqZoneId: 'sect_cai_bang',
    envoyNpcId: 'npc_cai_bang_kieu_phong',
    backdropUrl: null,
    sanctumBackdropUrl: null,
    live: false,
  },
] as const

describe('M3 & 2-Tab Bespoke 5-Sect SectPanel UI + Guiding Wind', () => {
  it('enforces locked Tab 2 while sectless, unlocks after enrollment, and supports duties + 2-step betrayal confirm', async () => {
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()
    const onAction = vi.fn()

    const mountedSectless = mountPanel(SectPanel, {
      sectSnapshot: coordinator.getSectStateSnapshot(),
      progression: coordinator.getDetachedSlices().progression,
      onAction,
    })

    const introTab = mountedSectless.host.querySelector<HTMLButtonElement>('[data-testid="sect-tab-intro"]')
    const sanctumTab = mountedSectless.host.querySelector<HTMLButtonElement>('[data-testid="sect-tab-sanctum"]')
    expect(introTab).not.toBeNull()
    expect(sanctumTab).not.toBeNull()
    expect(sanctumTab?.disabled).toBe(true)
    expect(mountedSectless.host.querySelector('[data-testid="sect-sanctum-lock-reason"]')).toBeNull()

    // Clicking locked Tab 2 must not reveal the enrolled sanctum.
    sanctumTab?.click()
    await nextTick()
    expect(mountedSectless.host.querySelector('[data-testid="sect-enroll-view"]')).not.toBeNull()
    expect(mountedSectless.host.querySelector('[data-testid="sect-active-view"]')).toBeNull()

    expect(mountedSectless.host.textContent).not.toContain('A13')
    expect(mountedSectless.host.textContent).not.toContain('|')
    expect(mountedSectless.host.textContent).not.toMatch(/Hành (Kim|Mộc|Thủy|Hỏa|Thổ)|\|\s*(Kim|Mộc|Thủy|Hỏa|Thổ)/)
    expect(mountedSectless.host.querySelector('[data-testid="sect-card-thieu_lam"]')).not.toBeNull()
    expect(mountedSectless.host.querySelector('[data-testid="btn-branch-thieu_lam-xuat_gia"]')).not.toBeNull()
    expect(mountedSectless.host.querySelector('[data-testid="btn-branch-thieu_lam-tuc_gia"]')).not.toBeNull()

    // Fresh recruitment opens the real quest journal; it cannot directly enroll from afar.
    expect(mountedSectless.host.querySelector('[data-testid="btn-trial-thieu_lam"]')).toBeNull()
    const questEntry = mountedSectless.host.querySelector<HTMLButtonElement>('[data-testid="btn-enroll-thieu_lam"]')!
    expect(questEntry.disabled).toBe(false)
    questEntry.click()
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ kind: 'open_entry_quests', sectId: 'thieu_lam' }))
    mountedSectless.unmount()

    // Visit Shaolin Mountain Gate -> enroll into Shaolin -> Tab 2 unlocks automatically and renders bespoke Sanctum.
    const atShaolin = coordinator.getDetachedSlices()
    atShaolin.world.currentZoneId = 'sect_tung_son_thieu_lam'
    const atShaolinNow = coordinator.timeAuthority.now()
    coordinator.restoreAndSettle({ version: 3, savedAtMs: atShaolinNow, slices: atShaolin }, atShaolinNow)
    const enrolled = enrollReturningSectMemberForTest(coordinator, 'thieu_lam', 'tuc_gia', 'shaolin_nhien_moc_tu_bi')
    expect(enrolled.ok).toBe(true)

    const onActiveAction = vi.fn()
    const mountedActive = mountPanel(SectPanel, {
      sectSnapshot: coordinator.getSectStateSnapshot(),
      progression: coordinator.getDetachedSlices().progression,
      onAction: onActiveAction,
    })

    const unlockedSanctumTab = mountedActive.host.querySelector<HTMLButtonElement>('[data-testid="sect-tab-sanctum"]')
    expect(unlockedSanctumTab?.disabled).toBe(false)
    expect(mountedActive.host.querySelector('[data-testid="sect-sanctum-lock-reason"]')).toBeNull()
    expect(mountedActive.host.querySelector('[data-testid="sect-active-view"]')).not.toBeNull()
    expect(mountedActive.host.textContent).not.toContain('A13')
    expect(mountedActive.host.textContent).not.toContain('|')
    expect(mountedActive.host.querySelector('[data-testid="btn-duty-convert-xuat-gia"]')).not.toBeNull()
    expect(mountedActive.host.querySelector('[data-testid="btn-duty-clear-lawful-exit"]')).not.toBeNull()
    const sutraBtn = mountedActive.host.querySelector<HTMLButtonElement>('[data-testid="btn-duty-sutra-chant"]')
    expect(sutraBtn).not.toBeNull()
    expect(sutraBtn?.disabled).toBe(false)
    sutraBtn?.click()
    expect(onActiveAction).toHaveBeenCalledWith({ kind: 'duty', dutyId: 'sutra_chant_mood' })
    // 0-cost instant buttons (weekly_chore, chant, penance) were removed in v3.2; auto duties handle sect gauges.
    expect(mountedActive.host.querySelector('[data-testid="btn-duty-weekly-chore"]')).toBeNull()
    expect(mountedActive.host.querySelector('[data-testid="btn-duty-chant"]')).toBeNull()
    expect(mountedActive.host.querySelector('[data-testid="btn-duty-penance"]')).toBeNull()
    expect(mountedActive.host.querySelector('[data-testid="sect-betray-confirm"]')).toBeNull()

    mountedActive.host.querySelector<HTMLButtonElement>('[data-testid="btn-sect-betray-open"]')?.click()
    await nextTick()
    expect(mountedActive.host.querySelector('[data-testid="sect-betray-confirm"]')).not.toBeNull()

    mountedActive.host.querySelector<HTMLButtonElement>('[data-testid="btn-sect-betray-confirm"]')?.click()
    expect(onActiveAction).toHaveBeenCalledWith({ kind: 'betray_sect', reason: 'voluntary' })

    // Enrolled player can still browse Tab 1 (Introduction) without losing Sanctum access.
    mountedActive.host.querySelector<HTMLButtonElement>('[data-testid="sect-tab-intro"]')?.click()
    await nextTick()
    expect(mountedActive.host.querySelector('[data-testid="sect-enroll-view"]')).not.toBeNull()
    mountedActive.unmount()
  })

  it('renders 5 bespoke per-sect themes/layouts and emits canonical Guiding Wind targets for every sect', async () => {
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()
    const onGuideZone = vi.fn()

    const mounted = mountPanel(SectPanel, {
      sectSnapshot: coordinator.getSectStateSnapshot(),
      progression: coordinator.getDetachedSlices().progression,
      currentZoneId: 'zone_starter_courtyard',
      onAction: () => {},
      onGuideZone,
    })

    const themeBorderTokens = new Set<string>(
      EXPECTED_SECT_THEMES.map((expected) => getSectPresentationTheme(expected.sectId).cssVars['--sect-border'] ?? ''),
    )
    expect(themeBorderTokens.size).toBe(5)

    const borderTokens = new Set<string>()
    for (const expected of EXPECTED_SECT_THEMES) {
      const sectCard = mounted.host.querySelector<HTMLButtonElement>(`[data-testid="sect-card-${expected.sectId}"]`)
      expect(sectCard).not.toBeNull()

      if (!expected.live) {
        expect(sectCard?.disabled).toBe(true)
        expect(sectCard?.classList.contains('is-coming-soon')).toBe(true)
        expect(mounted.host.querySelector(`[data-testid="sect-coming-soon-${expected.sectId}"]`)?.textContent?.trim()).toBe(
          viLocale.sects.comingSoonBadge,
        )
        const beforeTheme = mounted.host
          .querySelector<HTMLElement>('[data-testid="sect-intro-showcase"]')
          ?.getAttribute('data-sect-theme')
        sectCard?.click()
        await nextTick()
        const afterTheme = mounted.host
          .querySelector<HTMLElement>('[data-testid="sect-intro-showcase"]')
          ?.getAttribute('data-sect-theme')
        expect(afterTheme).toBe(beforeTheme)
        expect(afterTheme).not.toBe(expected.sectId)
        expect(mounted.host.querySelector(`[data-testid="btn-guide-sect-${expected.sectId}"]`)).toBeNull()
        continue
      }

      expect(sectCard?.disabled).toBe(false)
      sectCard?.click()
      await nextTick()

      const showcase = mounted.host.querySelector<HTMLElement>('[data-testid="sect-intro-showcase"]')
      expect(showcase?.getAttribute('data-sect-theme')).toBe(expected.sectId)
      expect(showcase?.getAttribute('data-sect-layout')).toBe(expected.layout)
      expect(showcase?.querySelector('[data-testid="sect-backdrop-image"]')?.getAttribute('src')).toBe(expected.backdropUrl)
      expect(showcase?.querySelectorAll('.weapon-icon').length).toBe(0)
      expect(showcase?.querySelectorAll('.dossier-card .wx-gold-word').length).toBe(0)
      const heading = showcase?.querySelector('.discipline-heading')?.textContent?.trim() ?? ''
      if (expected.sectId === 'thieu_lam') {
        expect(heading).toBe(viLocale.sects.chooseBranchAndKitTitle)
        expect(showcase?.textContent).not.toContain('không PK')
        expect(showcase?.querySelector('.altar-dossier-head .sect-motif circle[r="21"]')).toBeNull()
        expect(showcase?.querySelector('.altar-emblem-img')?.getAttribute('src')).toBe('/assets/ui/sect/emblem-van-thieu-lam.svg')
        expect(mounted.host.querySelector('[data-testid="sect-card-thieu_lam"] .medallion-emblem-img')?.getAttribute('src')).toBe(
          '/assets/ui/sect/emblem-van-thieu-lam.svg',
        )
        expect(showcase?.querySelector('.dossier-name')?.classList.contains('is-callig')).toBe(true)
      } else if (expected.sectId === 'vo_dang') {
        expect(heading).toBe(viLocale.sects.chooseKitOnlyTitle)
        expect(showcase?.querySelector('.dossier-name')?.classList.contains('is-italic-serif')).toBe(true)
        expect(showcase?.querySelector('.glyph-seal--taiji_round')?.textContent).toContain('Nhu')
      }
      const kitBookImgs = [...(showcase?.querySelectorAll('.kit-book-tile img') ?? [])].map(
        (img) => img.getAttribute('src') ?? '',
      )
      expect(kitBookImgs.length).toBeGreaterThanOrEqual(3)
      for (const src of kitBookImgs) {
        expect(src).toMatch(/^\/assets\/ui\/wuxia-ui\/xinfa\/books\/bk_.*\.png$/)
      }
      const borderVar = showcase?.style.getPropertyValue('--sect-border').trim() ?? ''
      expect(borderVar.length).toBeGreaterThan(0)
      borderTokens.add(borderVar)

      expect(mounted.host.querySelector(`[data-testid="btn-guide-sect-${expected.sectId}"]`)).toBeNull()
    }
    expect(onGuideZone).not.toHaveBeenCalled()

    // Live sects render distinct palette accents and cannot be switched to locked sects.
    expect(borderTokens.size).toBe(2)
    mounted.unmount()

    // Enrolled Sanctum Tab 2 applies bespoke themes for live sects (thieu_lam & vo_dang); the other 3 are locked "Chua Mo".
    for (const expected of EXPECTED_SECT_THEMES) {
      const coord = new SessionCoordinator()
      coord.bootOrRestore()
      const atGate = coord.getDetachedSlices()
      atGate.world.currentZoneId = expected.hqZoneId
      const gateNow = coord.timeAuthority.now()
      coord.restoreAndSettle({ version: 3, savedAtMs: gateNow, slices: atGate }, gateNow)
      if (expected.sectId !== 'thieu_lam' && expected.sectId !== 'vo_dang') {
        expect(coord.enrollSect(expected.sectId)).toEqual({ ok: false, reason: 'sect_not_open_yet' })
        continue
      }
      expect(enrollReturningSectMemberForTest(coord, expected.sectId).ok).toBe(true)
      const sanctum = mountPanel(SectPanel, {
        sectSnapshot: coord.getSectStateSnapshot(),
        progression: coord.getDetachedSlices().progression,
        onAction: () => {},
      })
      const view = sanctum.host.querySelector<HTMLElement>('[data-testid="sect-active-view"]')
      expect(view?.getAttribute('data-sect-theme')).toBe(expected.sectId)
      expect(view?.getAttribute('data-sect-layout')).toBe(expected.layout)
      expect(view?.querySelector('[data-testid="sect-backdrop-image"]')?.getAttribute('src')).toBe(
        expected.sanctumBackdropUrl,
      )
      const imgSrcList = [...sanctum.host.querySelectorAll('img')].map((img) => img.getAttribute('src') ?? '')
      expect(imgSrcList.some((s) => s.includes('pianxiang-') || s.includes('icons/skill.png'))).toBe(false)
      if (expected.sectId === 'thieu_lam') {
        expect(imgSrcList).not.toContain('/assets/ui/sect/emblem-bell-thieu-lam.webp')
        expect(imgSrcList).not.toContain('/assets/ui/sect/emblem-dharmachakra.webp')
        expect(imgSrcList).toContain('/assets/ui/sect/emblem-van-thieu-lam.svg')
        expect(sanctum.host.querySelector('.banner-sprite-emblem')?.getAttribute('src')).toBe(
          '/assets/ui/sect/emblem-van-thieu-lam.svg',
        )
        expect(sanctum.host.querySelector('.rank-emblem-lg')?.getAttribute('src')).toBe(
          '/assets/ui/sect/emblem-van-thieu-lam.svg',
        )
      } else if (expected.sectId === 'vo_dang') {
        expect(imgSrcList).toContain('/assets/ui/sect/emblem-jade-pendant.webp')
        expect(sanctum.host.querySelector('.sanctum-banner')?.getAttribute('style') ?? '').toContain(
          '/assets/ui/sect/vo-dang-banner-pine.webp',
        )
        expect(sanctum.host.querySelector('.ornate-frame.is-xuan_paper')?.getAttribute('style') ?? '').toContain(
          '/assets/ui/sect/vo-dang-xuan-paper.webp',
        )
      }
      expect(sanctum.host.textContent).not.toContain('|')
      expect(sanctum.host.querySelector('[data-testid="sect-codex-count"]')?.textContent).toMatch(/\d+\/\d+/)
      // Wave 36: Sect Sanctum presents Heart Method scrolls ONLY with unique Ong Do book covers (zero loose combatBoxes).
      expect(sanctum.host.querySelectorAll('[data-testid^="btn-unlock-sect-"]')).toHaveLength(0)
      const codexRows = [...sanctum.host.querySelectorAll<HTMLElement>('[data-testid^="sect-v3-codex-"]')]
      expect(codexRows.length).toBeGreaterThanOrEqual(5)
      const bookSrcs = new Set<string>()
      for (const row of codexRows) {
        const scrollId = (row.getAttribute('data-testid') ?? '').replace('sect-v3-codex-', '')
        const imgSrc = row.querySelector('img')?.getAttribute('src') ?? ''
        expect(imgSrc).toBe(`/assets/ui/wuxia-ui/xinfa/books/${scrollId}.png`)
        bookSrcs.add(imgSrc)
      }
      expect(bookSrcs.size).toBe(codexRows.length)
      const expectedSecondaryLabels: Readonly<Record<string, string>> = {
        thieu_lam: 'Gánh Lệ Khí',
        vo_dang: 'Hiệp Nghĩa Tâm',
        ngu_doc: 'Bậc Bổn Mệnh Cổ',
        dao_hoa_dao: 'Cửu Hoa Hoàn',
        cai_bang: 'Số Bố Đại',
      }
      expect(sanctum.host.textContent).toContain(expectedSecondaryLabels[expected.sectId])
      if (expected.sectId !== 'thieu_lam') {
        expect(sanctum.host.textContent).not.toContain('Phật Pháp')
        expect(sanctum.host.textContent).not.toContain('Phật Quang Hộ Thể')
        expect(sanctum.host.textContent).not.toContain('Tàng Kinh Các')
        expect(sanctum.host.textContent).not.toContain('Gánh Lệ Khí')
      }
      if (expected.sectId === 'vo_dang') {
        expect(sanctum.host.textContent).not.toContain('Lệ Khí')
      }

      sanctum.unmount()
    }
  })

  it('routes selectGuidingTarget to mainland portal or island boat dock and pulses Guiding Wind [F]', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const setTargetSpy = vi.fn()
    const pulseSpy = vi.fn(() => true)
    const mockHost = {
      setGuidingWindTarget: setTargetSpy,
      triggerGuidingWindPulse: pulseSpy,
    } as unknown as MountedPhaserHost

    const mainlandCoord = new SessionCoordinator()
    mainlandCoord.bootOrRestore()
    hudStore.setActiveM2Drawer('sect')
    const mainlandCtrls = createWorldViewportControllers({
      hudStore,
      getCoordinator: () => mainlandCoord,
      getPhaserHost: () => mockHost,
      isDisposed: () => false,
      dispatchWorldCommand: vi.fn(),
    })
    mainlandCtrls.selectGuidingTarget('sect_tung_son_thieu_lam', 'npc_thieu_lam_huyen_tu')
    expect(hudStore.activeM2Drawer).toBe('sect')
    expect(hudStore.guidedZoneId).toBe('sect_tung_son_thieu_lam')
    expect(hudStore.guidedTargetNpcId).toBe('npc_thieu_lam_huyen_tu')
    expect(setTargetSpy).toHaveBeenLastCalledWith({ x: 2162, y: 1700 })
    expect(pulseSpy).toHaveBeenCalledTimes(1)

    const islandSlices = mainlandCoord.getDetachedSlices()
    islandSlices.world.currentZoneId = DU_TIEN_DAO_ZONE_ID
    const islandCoord = new SessionCoordinator({
      storage: {
        loadRaw: () => ({ version: 3, savedAtMs: 1000, slices: islandSlices }),
        saveRaw: () => {},
      },
    })
    islandCoord.bootOrRestore()
    const islandCtrls = createWorldViewportControllers({
      hudStore,
      getCoordinator: () => islandCoord,
      getPhaserHost: () => mockHost,
      isDisposed: () => false,
      dispatchWorldCommand: vi.fn(),
    })
    islandCtrls.selectGuidingTarget('sect_vo_dang', 'npc_vo_dang_truong_mon')
    expect(hudStore.guidedZoneId).toBe('sect_vo_dang')
    expect(setTargetSpy).toHaveBeenLastCalledWith({ x: 757, y: 1787 })
    expect(pulseSpy).toHaveBeenCalledTimes(2)
  })

  it('disables btn-duty-sutra-chant when Hoat Luc < 15 or daily cap 3/3 is reached', () => {
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()
    const slices = coordinator.getDetachedSlices()
    slices.world.currentZoneId = 'sect_tung_son_thieu_lam'
    coordinator.restoreAndSettle({ version: 3, savedAtMs: 10_000, slices }, 10_000)
    expect(enrollReturningSectMemberForTest(coordinator, 'thieu_lam', 'xuat_gia', 'shaolin_la_han_ban_nhuoc').ok).toBe(true)

    const lowContracts = coordinator.exportV3UiContracts()
    const lowPools = lowContracts.hudHeaderAndPools.pools as Record<string, unknown>
    lowPools.activityEnergy = 10
    const lowEnergyMount = mountPanel(SectPanel, {
      sectSnapshot: coordinator.getSectStateSnapshot(),
      progression: coordinator.getDetachedSlices().progression,
      v3Contracts: lowContracts,
      onAction: () => {},
    })
    expect(lowEnergyMount.host.querySelector<HTMLButtonElement>('[data-testid="btn-duty-sutra-chant"]')?.disabled).toBe(
      true,
    )
    lowEnergyMount.unmount()

    for (let i = 0; i < 3; i += 1) {
      expect(coordinator.performSectAction({ kind: 'duty', dutyId: 'sutra_chant_mood' }).ok).toBe(true)
    }
    const cappedMount = mountPanel(SectPanel, {
      sectSnapshot: coordinator.getSectStateSnapshot(),
      progression: coordinator.getDetachedSlices().progression,
      v3Contracts: coordinator.exportV3UiContracts(),
      onAction: () => {},
    })
    expect(cappedMount.host.querySelector<HTMLButtonElement>('[data-testid="btn-duty-sutra-chant"]')?.disabled).toBe(
      true,
    )
    cappedMount.unmount()
  })

  it('supports Vo Dang sutra_chant_mood duty button and renders obsidian-gold modal chrome in WorldM2DrawerHost', async () => {
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()
    const slices = coordinator.getDetachedSlices()
    slices.world.currentZoneId = 'sect_vo_dang'
    coordinator.restoreAndSettle({ version: 3, savedAtMs: 10_000, slices }, 10_000)
    expect(enrollReturningSectMemberForTest(coordinator, 'vo_dang', undefined, 'wudang_thai_cuc_vo_chieu').ok).toBe(true)

    const onSectAction = vi.fn()
    const onClose = vi.fn()
    const drawerMount = mountPanel(WorldM2DrawerHost, {
      activeDrawer: 'sect',
      sectSnapshot: coordinator.getSectStateSnapshot(),
      progression: coordinator.getDetachedSlices().progression,
      v3Contracts: coordinator.exportV3UiContracts(),
      onSectAction,
      onClose,
    })
    await nextTick()
    await nextTick()
    await new Promise((r) => setTimeout(r, 40))

    expect(drawerMount.host.querySelector('.m2-drawer-card--obsidian')).not.toBeNull()
    expect(drawerMount.host.querySelector('.wx-panel--paper')).toBeNull()
    expect(drawerMount.host.querySelector('[data-testid="m2-drawer-help-btn"]')).not.toBeNull()
    const closeBtn = drawerMount.host.querySelector<HTMLButtonElement>('[data-testid="m2-drawer-close-btn"]')
    expect(closeBtn).not.toBeNull()
    closeBtn?.click()
    expect(onClose).toHaveBeenCalledTimes(1)

    const sutraBtn = drawerMount.host.querySelector<HTMLButtonElement>('[data-testid="btn-duty-sutra-chant"]')
    expect(sutraBtn).not.toBeNull()
    expect(sutraBtn?.disabled).toBe(false)
    expect(sutraBtn?.textContent).toContain('Tĩnh Tọa Tụng Đạo')
    sutraBtn?.click()
    expect(onSectAction).toHaveBeenCalledWith({ kind: 'duty', dutyId: 'sutra_chant_mood' })
    drawerMount.unmount()
  })

  it('renders clean English (en) locale with zero intlify warnings and fires interactive hover tooltips on branches, kits, duties, and codex', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { useTooltip } = await import('@/composables/useTooltip')
    const tip = useTooltip()

    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()

    const enIntro = mountPanel(
      SectPanel,
      {
        sectSnapshot: coordinator.getSectStateSnapshot(),
        progression: coordinator.getDetachedSlices().progression,
        currentZoneId: 'sect_tung_son_thieu_lam',
        onAction: () => {},
      },
      'en',
    )

    enIntro.host.querySelector('[data-testid="btn-branch-thieu_lam-xuat_gia"]')?.dispatchEvent(
      new MouseEvent('mouseenter', { bubbles: true }),
    )
    await nextTick()
    expect(tip.content.value?.title).toBe(en.sects.thieu_lam.branches.xuat_gia.name)
    expect(tip.content.value?.description).toContain('100')

    enIntro.host.querySelector('[data-testid="btn-starter-kit-shaolin_la_han_ban_nhuoc"]')?.dispatchEvent(
      new MouseEvent('mouseenter', { bubbles: true }),
    )
    await nextTick()
    expect(tip.content.value?.title).toBe(en.heartMethods.shaolin_la_han_ban_nhuoc.name)
    enIntro.unmount()

    const atShaolin = coordinator.getDetachedSlices()
    atShaolin.world.currentZoneId = 'sect_tung_son_thieu_lam'
    const now = coordinator.timeAuthority.now()
    coordinator.restoreAndSettle({ version: 3, savedAtMs: now, slices: atShaolin }, now)
    expect(enrollReturningSectMemberForTest(coordinator, 'thieu_lam', 'tuc_gia', 'shaolin_nhien_moc_tu_bi').ok).toBe(true)
    const enSanctum = mountPanel(
      SectPanel,
      {
        sectSnapshot: coordinator.getSectStateSnapshot(),
        progression: coordinator.getDetachedSlices().progression,
        v3Contracts: coordinator.exportV3UiContracts(),
        onAction: () => {},
      },
      'en',
    )
    expect(enSanctum.host.querySelector('[data-testid="btn-duty-convert-xuat-gia"]')).not.toBeNull()
    expect(enSanctum.host.textContent).toContain('/ 45')
    enSanctum.host.querySelector('[data-testid="sect-v3-codex-thieu_lam_dich_can_kinh"]')?.dispatchEvent(
      new MouseEvent('mouseenter', { bubbles: true }),
    )
    await nextTick()
    expect(tip.content.value?.title).toBe(en.xinfa.scrolls.thieu_lam_dich_can_kinh)
    enSanctum.unmount()

    const intlifyWarns = warnSpy.mock.calls.filter((args) => String(args[0] ?? '').includes('[intlify]'))
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('uses contemplate glyph/dailyContemplate keys, renders SlotView rarity frames across Xuan-paper and common fallback, and preserves row tooltip', async () => {
    const { useTooltip } = await import('@/composables/useTooltip')
    const tip = useTooltip()

    expect(resolveSectDutyVisual('vo_dang', 'sect_daily_meditate')).toEqual({
      glyph: 'contemplate',
      labelKey: 'sects.vo_dang.sanctum.short.duties.dailyContemplate',
      fallbackLabel: 'Tĩnh Tọa',
    })
    expect(resolveSectDutyVisual('thieu_lam', 'sect_daily_meditate')).toEqual({
      glyph: 'censer',
      labelKey: 'sects.thieu_lam.sanctum.short.duties.dailyContemplate',
      fallbackLabel: 'Thắp Hương Bái Phật',
    })
    expect(resolveSectDutyVisual('ngu_doc', 'sect_daily_meditate')).toEqual({
      glyph: 'contemplate',
      labelKey: 'sects.short.duties.dailyContemplate',
      fallbackLabel: 'Tĩnh Tọa',
    })

    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()
    const atVoDang = coordinator.getDetachedSlices()
    atVoDang.world.currentZoneId = 'sect_vo_dang'
    const now = coordinator.timeAuthority.now()
    coordinator.restoreAndSettle({ version: 3, savedAtMs: now, slices: atVoDang }, now)
    expect(enrollReturningSectMemberForTest(coordinator, 'vo_dang', undefined, 'wudang_thai_cuc_vo_chieu').ok).toBe(true)

    const voDangSanctum = mountPanel(SectPanel, {
      sectSnapshot: coordinator.getSectStateSnapshot(),
      progression: coordinator.getDetachedSlices().progression,
      v3Contracts: coordinator.exportV3UiContracts(),
      onAction: () => {},
    })
    const contemplateRow = voDangSanctum.host.querySelector('[data-testid="sect-auto-duty-sect_daily_meditate"]')
    const contemplateSvg = contemplateRow?.querySelector('svg')
    expect(contemplateSvg?.querySelectorAll('circle').length).toBe(2)
    expect(contemplateSvg?.querySelectorAll('rect').length).toBe(0)

    const xuanSlots = [...voDangSanctum.host.querySelectorAll<HTMLElement>('.codex-row.is-xuan .wx-slot')]
    expect(xuanSlots.length).toBeGreaterThanOrEqual(5)
    const xuanRarityColors = new Set(xuanSlots.map((el) => el.style.getPropertyValue('--slot-rarity-color')))
    expect(xuanRarityColors.size).toBeGreaterThanOrEqual(4)

    const firstRow = voDangSanctum.host.querySelector<HTMLElement>('[data-testid="sect-v3-codex-vo_dang_noi_dan_tam_phap"]')
    const innerSlot = firstRow?.querySelector<HTMLElement>('.wx-slot')
    expect(firstRow).not.toBeNull()
    expect(innerSlot).not.toBeNull()
    firstRow!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }))
    await nextTick()
    const rowTipTitle = tip.content.value?.title
    expect(rowTipTitle).toBeTruthy()
    expect(tip.content.value?.descriptionLines?.length).toBeGreaterThan(0)
    innerSlot!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }))
    innerSlot!.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }))
    await nextTick()
    expect(tip.content.value?.title).toBe(rowTipTitle)
    firstRow!.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }))
    await nextTick()
    expect(tip.content.value).toBeNull()
    voDangSanctum.unmount()

    const fallbackMount = mountPanel(SectCodexCard, {
      v3CodexScrolls: [
        { scrollId: 'co_ban_noi_cong', requiredRankIndex: 0, contributionCost: 0 },
        { scrollId: 'unknown_legacy_scroll_id', requiredRankIndex: 0, contributionCost: 10 },
      ],
      ownedV3ScrollIds: [],
      contribution: 100,
      currentRankIndex: 0,
      ranks: [],
      activeBranch: null,
      codexBookIcon: '/assets/ui/wuxia-ui/icons/book.png',
    })
    const fallbackSlots = [...fallbackMount.host.querySelectorAll<HTMLElement>('.codex-row .wx-slot')]
    expect(fallbackSlots).toHaveLength(2)
    expect(fallbackSlots.map((el) => el.style.getPropertyValue('--slot-rarity-color'))).toEqual(['#b8ae97', '#b8ae97'])
    fallbackMount.unmount()
  })
})
