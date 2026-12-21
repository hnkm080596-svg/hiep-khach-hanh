// @vitest-environment jsdom
// Wave 6G UI & gating regression tests:
// 1. LiBaiStoneWallModal renders all 24 verses of Li Bai Hiep Khach Hanh, 2 strictly neutral equally-styled
//    choices (zero danger/red badges or hints), leave-confirm warning, and clean emit contracts.
// 2. WorldM3Overlays routes kn_09c (stone_wall_24) to LiBaiStoneWallModal while unresolved, and displays
//    KyNgoDialogueModal with Linh Ngo Bi Tich - Thai Huyen Kinh upon #9D victory outcome.
// 3. RelayTravelModal hides dao_hiep_khach before unlocked_dao_hiep_khach and reveals it as a Boat Harbor after.
// 4. WorldZoneMinimap & worldInteractResolver strictly hide/block portal_gia_hung_to_dao_hiep_khach while locked.

import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KyNgoActiveSpawn, KyNgoResolutionOutcome, KyNgoStepId } from '@/core/ky-ngo/KyNgoContracts'
import { GIA_HUNG_TOWN_DEF } from '@/data/maps/giaHungZoneManifest'
import { listAllTravelZones } from '@/data/world/giaHungTownCatalog'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import KyNgoDialogueModal from './KyNgoDialogueModal.vue'
import RelayTravelModal from './RelayTravelModal.vue'
import WorldM3Overlays from './WorldM3Overlays.vue'
import WorldZoneMinimap from './WorldZoneMinimap.vue'
import { resolveDefaultGuidingPoint, resolveNearestWorldInteractable } from './worldInteractResolver'
import { isPortalAccessibleByStoryFlags, pollAutoWalkPortalTrigger } from '@/game/ws3d/ws3dInputBindings'
import LiBaiStoneWallModal from './ky-ngo/LiBaiStoneWallModal.vue'

function mountComponent(component: Component, props: Record<string, unknown>, existingPinia?: ReturnType<typeof createPinia>) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const pinia = existingPinia ?? createPinia()
  setActivePinia(pinia)
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'vi',
    messages: { vi: viLocale, en },
  })
  const state = reactive(props)
  const app = createApp({
    render: () => h(component, state),
  })
  app.use(pinia)
  app.use(i18n)
  app.mount(host)
  return {
    host,
    state,
    pinia,
    cleanup: () => {
      app.unmount()
      host.remove()
    },
  }
}

function makeSpawn(stepId: KyNgoStepId, zoneId = 'dao_hiep_khach'): KyNgoActiveSpawn {
  return {
    spawnId: `w6g_ui_${stepId}`,
    chainId: 'kn_09_thai_huyen',
    stepId,
    zoneId,
    position: { x: 2898, y: 450 },
    spawnedAtMs: 1_767_000_000_000,
    expiresAtMs: 1_767_001_000_000,
    engaged: true,
    source: 'debug_forced',
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Wave 6G UI: LiBaiStoneWallModal, WorldM3Overlays, RelayTravelModal, & WorldZoneMinimap Gating', () => {
  it('renders all 24 verses of Li Bai Hiep Khach Hanh with 2 strictly neutral choices and leave-confirm warning', async () => {
    const chosen: string[] = []
    const aborted = vi.fn()
    const mounted = mountComponent(LiBaiStoneWallModal, {
      open: true,
      activeSpawn: makeSpawn('kn_09c'),
      onChoose: (choiceId: string) => chosen.push(choiceId),
      onAbort: aborted,
    })
    await nextTick()

    const verses = mounted.host.querySelectorAll('[data-testid="li-bai-verse"]')
    expect(verses).toHaveLength(24)
    expect(verses[0]?.textContent).toContain('Triệu khách mạn hồ anh')
    expect(verses[23]?.textContent).toContain('Bạch thủ Thái Huyền kinh')

    const c1 = mounted.host.querySelector('[data-testid="ky-ngo-choice-kn_09c_study_poem_meaning"]') as HTMLButtonElement
    const c2 = mounted.host.querySelector('[data-testid="ky-ngo-choice-kn_09c_trace_raw_strokes"]') as HTMLButtonElement
    expect(c1).not.toBeNull()
    expect(c2).not.toBeNull()
    // Zero-spoiler equal styling: both primary choices share the exact same neutral CSS class list.
    expect(c1.className).toBe(c2.className)
    expect(c1.textContent?.toLowerCase()).not.toContain('nguy')
    expect(c2.textContent?.toLowerCase()).not.toContain('10')
    expect(c2.textContent?.toLowerCase()).not.toContain('50')

    // Leave button opens confirm warning instead of closing immediately.
    const leaveBtn = mounted.host.querySelector('[data-testid="ky-ngo-choice-kn_09c_leave_wall"]') as HTMLButtonElement
    leaveBtn.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="ky-ngo-leave-confirm"]')).not.toBeNull()
    expect(aborted).not.toHaveBeenCalled()

    // Staying restores choice list, then selecting Choice 2 emits cleanly.
    const stayBtn = mounted.host.querySelector('[data-testid="ky-ngo-stay-btn"]') as HTMLButtonElement
    stayBtn.click()
    await nextTick()
    const c2After = mounted.host.querySelector('[data-testid="ky-ngo-choice-kn_09c_trace_raw_strokes"]') as HTMLButtonElement
    c2After.click()
    await nextTick()
    expect(chosen).toEqual(['kn_09c_trace_raw_strokes'])
    mounted.cleanup()
  })

  it('routes kn_09c to LiBaiStoneWallModal in WorldM3Overlays and renders Thai Huyen Kinh award in KyNgoDialogueModal on #9D victory', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const hudStore = useWorldHudStore(pinia)
    hudStore.kyNgoActiveSpawn = makeSpawn('kn_09c')
    hudStore.kyNgoModalOpen = true
    hudStore.kyNgoLastOutcome = null

    const overlay = mountComponent(
      WorldM3Overlays,
      {
        relayModalOpen: false,
        travelZones: listAllTravelZones(),
        unlockedRelayIds: [],
        currentZoneId: 'dao_hiep_khach',
        guidedZoneId: null,
        satKhi: 0,
        redNameRelayExempt: false,
        convoyLocked: false,
        travelModalMode: 'boat',
        travelToastKey: null,
        activeNpcDialog: null,
        mountModalOpen: false,
        mountOwned: false,
        mountMounted: false,
        mountOwnedIds: [],
        mountActiveId: null,
        playerSilver: 500,
        playerRealmId: 'grandmaster',
      },
      pinia,
    )
    await vi.waitFor(() => {
      expect(overlay.host.querySelector('[data-testid="li-bai-stone-wall-modal"]')).not.toBeNull()
    })
    expect(overlay.host.querySelector('[data-testid="ky-ngo-dialogue-modal"]')).toBeNull()

    // Switching to #9D victory outcome renders KyNgoDialogueModal with Thai Huyen Kinh banner!
    const winOutcome: KyNgoResolutionOutcome = {
      ok: true,
      status: 'secret_success',
      chainId: 'kn_09_thai_huyen',
      stepId: 'kn_09d',
      consumedSpawn: true,
      narrativeKey: 'kyNgo.steps.kn_09d.outcomeSecret',
      awardedScrollId: 'giang_ho_thai_huyen_than_cong',
      sfxIds: ['sfx_boss_defeat_gong', 'btse_levelup01'],
    }
    hudStore.kyNgoActiveSpawn = makeSpawn('kn_09d')
    hudStore.kyNgoLastOutcome = winOutcome
    await vi.waitFor(() => {
      expect(overlay.host.querySelector('[data-testid="ky-ngo-dialogue-modal"]')).not.toBeNull()
    })

    expect(overlay.host.querySelector('[data-testid="li-bai-stone-wall-modal"]')).toBeNull()
    const modal = overlay.host.querySelector('[data-testid="ky-ngo-dialogue-modal"]')
    expect(modal).not.toBeNull()
    expect(modal?.textContent).toContain('Lĩnh Ngộ Bí Tịch')
    expect(modal?.textContent).toContain('Thái Huyền')
    overlay.cleanup()

    // Direct KyNgoDialogueModal render check for kn_09d victory banner.
    const direct = mountComponent(KyNgoDialogueModal, {
      open: true,
      activeSpawn: makeSpawn('kn_09d'),
      outcome: winOutcome,
    })
    await nextTick()
    expect(direct.host.textContent).toContain('Thái Huyền')
    direct.cleanup()
  })

  it('hides dao_hiep_khach in RelayTravelModal, WorldZoneMinimap, and [E] interact until unlocked_dao_hiep_khach is true', async () => {
    const travelZones = listAllTravelZones()
    const boatModal = mountComponent(RelayTravelModal, {
      travelZones,
      unlockedRelayIds: [],
      currentZoneId: 'town_gia_hung',
      satKhi: 0,
      redNameRelayExempt: false,
      mode: 'boat',
      storyFlags: {},
    })
    await nextTick()
    expect(boatModal.host.querySelector('[data-testid="map-node-zone-dao_hiep_khach"]')).toBeNull()
    expect(boatModal.host.querySelector('[data-testid="btn-boat-teleport-dao_hiep_khach"]')).toBeNull()

    boatModal.state.storyFlags = { unlocked_dao_hiep_khach: true }
    await nextTick()
    expect(boatModal.host.querySelector('[data-testid="map-node-zone-dao_hiep_khach"]')).not.toBeNull()
    const sailBtn = boatModal.host.querySelector('[data-testid="btn-boat-teleport-dao_hiep_khach"]') as HTMLButtonElement
    expect(sailBtn).not.toBeNull()
    expect(sailBtn.disabled).toBe(false)
    boatModal.cleanup()

    // WorldZoneMinimap hides portal_gia_hung_to_dao_hiep_khach while locked and reveals it when unlocked via hudStore.
    const mmPinia = createPinia()
    setActivePinia(mmPinia)
    const mmHudStore = useWorldHudStore(mmPinia)
    mmHudStore.storyFlags = {}
    const minimap = mountComponent(
      WorldZoneMinimap,
      {
        zone: GIA_HUNG_TOWN_DEF,
        playerPos: { x: 2208, y: 1460 },
      },
      mmPinia,
    )
    await nextTick()
    const lockedCount = minimap.host.querySelectorAll('.mm-dot--portal').length
    mmHudStore.storyFlags = { unlocked_dao_hiep_khach: true }
    await nextTick()
    const unlockedCount = minimap.host.querySelectorAll('.mm-dot--portal').length
    expect(unlockedCount).toBe(lockedCount + 1)
    minimap.cleanup()

    // [E] interact resolver & guiding fallback fail-closed when storyFlags is empty OR omitted!
    const lockedInteract = resolveNearestWorldInteractable({
      zone: GIA_HUNG_TOWN_DEF,
      playerPos: { x: 2208, y: 1460 },
      storyFlags: {},
    })
    expect(lockedInteract?.id).not.toBe('portal_gia_hung_to_dao_hiep_khach')

    const omittedFlagsInteract = resolveNearestWorldInteractable({
      zone: GIA_HUNG_TOWN_DEF,
      playerPos: { x: 2208, y: 1460 },
    })
    expect(omittedFlagsInteract?.id).not.toBe('portal_gia_hung_to_dao_hiep_khach')
    expect(resolveDefaultGuidingPoint(GIA_HUNG_TOWN_DEF, { x: 2208, y: 1460 }).zoneId).not.toBe('dao_hiep_khach')

    const unlockedInteract = resolveNearestWorldInteractable({
      zone: GIA_HUNG_TOWN_DEF,
      playerPos: { x: 2208, y: 1460 },
      storyFlags: { unlocked_dao_hiep_khach: true },
    })
    expect(unlockedInteract?.id).toBe('portal_gia_hung_to_dao_hiep_khach')

    // 3D auto-walk portal trigger & click gate silently ignore locked portal (0 toast spam) until unlocked!
    const dhkPortal = GIA_HUNG_TOWN_DEF.portals.find((p) => p.id === 'portal_gia_hung_to_dao_hiep_khach')!
    expect(isPortalAccessibleByStoryFlags(dhkPortal, undefined)).toBe(false)
    expect(isPortalAccessibleByStoryFlags(dhkPortal, {})).toBe(false)
    expect(isPortalAccessibleByStoryFlags(dhkPortal, { unlocked_dao_hiep_khach: true })).toBe(true)

    const onTrigger = vi.fn()
    const suppressed = new Set<string>()
    pollAutoWalkPortalTrigger(GIA_HUNG_TOWN_DEF, 2208, 1460, suppressed, onTrigger, {})
    expect(onTrigger).not.toHaveBeenCalled()
    pollAutoWalkPortalTrigger(GIA_HUNG_TOWN_DEF, 2208, 1460, suppressed, onTrigger, { unlocked_dao_hiep_khach: true })
    expect(onTrigger).toHaveBeenCalledWith('portal_gia_hung_to_dao_hiep_khach')
  })
})
