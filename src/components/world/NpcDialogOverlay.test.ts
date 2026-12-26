// @vitest-environment jsdom
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import type { NpcSparRequest } from '@/core/npc/NpcDialogueContracts'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import NpcDialogOverlay from './NpcDialogOverlay.vue'

function createBaseTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
}

function mountOverlay(component: Component, propsObj: Record<string, unknown>) {
  const host = document.createElement('div')
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(createBaseTestI18n())
  app.mount(host)
  return { host, state, unmount: () => app.unmount() }
}

describe('NpcDialogOverlay (Wandering Sword 5-Port Modular UI Stage)', () => {
  it.each(['npc_gia_hung_merchant', 'npc_lac_duong_merchant', 'npc_hac_thuy_black_market_merchant'])('keeps local voice and shared services for %s', async npcId => {
    const open = vi.fn()
    const mounted = mountOverlay(NpcDialogOverlay, {
      dialog: { npcId, nameKey: 'npc.gia_hung_merchant.name', dialogKey: 'npc.gia_hung_merchant.dialog', kind: 'open_merchant' },
      onOpenService: open,
    })
    const click = async (id: string) => {
      mounted.host.querySelector<HTMLButtonElement>('[data-testid="' + id + '"]')!.click()
      await nextTick()
    }
    try {
      await click('npc-dialog-body-box')
      const voices: Record<string, string> = viLocale.npc.dialogue.voices
      expect(mounted.host.textContent).toContain(voices[npcId] ?? viLocale.npc.dialogue.profiles.merchant.nodes.root)
      await click('btn-npc-choice-ask_trade_routes')
      expect(mounted.host.textContent).toContain(viLocale.npc.dialogue.notes.merchant_routes)
      await click('btn-npc-open-service')
      expect(open).toHaveBeenCalledWith('open_merchant')
    } finally { mounted.unmount() }
  })

  it('gives the village herbalist personal rumors and separates the resource rule from speech', async () => {
    const mounted = mountOverlay(NpcDialogOverlay, {
      dialog: { npcId: 'npc_duoc_su', nameKey: 'npc.thanh_phong_duoc_su.name',
        dialogKey: 'npc.thanh_phong_duoc_su.dialog', kind: 'open_profession_master', professionElement: 'water' },
    })
    const click = async (id: string) => {
      mounted.host.querySelector<HTMLButtonElement>('[data-testid="' + id + '"]')!.click()
      await nextTick()
    }
    try {
      await click('npc-dialog-body-box')
      expect(mounted.host.textContent).toContain(viLocale.npc.dialogue.voices.npc_duoc_su)
      expect(mounted.host.querySelector('[data-testid="npc-service-note"]')?.textContent).toContain('Hoạt Lực')
      await click('btn-npc-choice-fallback_ask_rumors')
      await click('npc-dialog-body-box')
      expect(mounted.host.textContent).toContain(viLocale.npc.dialogue.rumorsVoices.npc_duoc_su)
      expect(mounted.host.textContent).not.toContain(viLocale.npc.dialogue.fallback.rumorsText)
    } finally { mounted.unmount() }
  })

  it('renders lower-screen stage with NPC identity, realm badge, 0..100 affinity bar, and all 5 ports with zero intlify warnings', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const giftsGiven: Array<{ npcId: string; materialId: string; newAffinity: number }> = []
    const dialogueDeltas: Array<{ npcId: string; nodeId: string; choiceId: string; affinityDelta: number }> = []
    const sparRequests: NpcSparRequest[] = []
    const imparted: Array<{ npcId: string; offerId: string; scrollId: string }> = []
    const impartPort = vi.fn(() => ({ ok: true }))
    const openProfSpy = vi.fn()

    const mounted = mountOverlay(NpcDialogOverlay, {
      dialog: {
        npcId: 'npc_master_metal',
        nameKey: 'npc.master_metal.name',
        dialogKey: 'npc.master_metal.dialog',
        kind: 'open_profession_master',
      },
      playerRealmId: 'innate',
      congTuongScore: 30,
      playerOriginId: 'vo_gia',
      initialAffinity: 15,
      completedPrologueStepIds: ['PROLOGUE_04'],
      ownedScrollIds: ['co_ban_noi_cong'],
      inventoryMaterials: { tinh_luyen_thiet: 2, to_tam: 1 },
      impartHeartMethodScroll: impartPort,
      onOpenProfession: openProfSpy,
      onGiftGiven: (p: { npcId: string; materialId: string; newAffinity: number }) => {
        giftsGiven.push(p)
        mounted.state.initialAffinity = p.newAffinity
      },
      onDialogueAffinityDelta: (p: { npcId: string; nodeId: string; choiceId: string; affinityDelta: number }) => {
        dialogueDeltas.push(p)
      },
      onRequestSpar: (req: NpcSparRequest) => sparRequests.push(req),
      onImpartScroll: (p: { npcId: string; offerId: string; scrollId: string }) => imparted.push(p),
    })

    expect(mounted.host.querySelector('[data-testid="npc-dialog-overlay"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="npc-ws-stage"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="npc-realm-badge"]')?.textContent?.trim()).toBe(
      viLocale.realms.innate,
    )
    expect(mounted.host.querySelector('[data-testid="npc-affinity-value"]')?.textContent?.trim()).toBe('15/100')
    expect(mounted.host.textContent ?? '').not.toContain('|')

    // Port 1: Navigate branching choice (Innate realm choice unlocked -> +5 affinity -> 20/100 once, zero local loop)
    const innateChoice = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="btn-npc-choice-innate_tempering_talk"]',
    )
    expect(innateChoice).not.toBeNull()
    expect(innateChoice?.disabled).toBe(false)
    innateChoice?.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="npc-affinity-value"]')?.textContent?.trim()).toBe('20/100')
    expect(dialogueDeltas).toHaveLength(1)

    // Returning to root and clicking the same choice again must NOT award affinity a second time.
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-npc-choice-back_to_root"]')?.click()
    await nextTick()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-npc-choice-innate_tempering_talk"]')?.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="npc-affinity-value"]')?.textContent?.trim()).toBe('20/100')
    expect(dialogueDeltas).toHaveLength(1)

    // Port 2: Open gift drawer and send favorite forging ore (+18 -> 38/100); Gift tab MUST remain open after parent updates initialAffinity!
    expect(mounted.host.querySelector('[data-testid="npc-port-gift-panel"]')).toBeNull()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-npc-port-gift"]')?.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="npc-port-gift-panel"]')).not.toBeNull()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-npc-send-gift-tinh_luyen_thiet"]')?.click()
    await nextTick()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="npc-affinity-value"]')?.textContent?.trim()).toBe('38/100')
    expect(mounted.host.querySelector('[data-testid="npc-port-gift-panel"]')).not.toBeNull()
    expect(giftsGiven).toEqual([
      {
        npcId: 'npc_master_metal',
        materialId: 'tinh_luyen_thiet',
        newAffinity: 38,
        affinityDelta: 18,
      },
    ])

    // Port 3: Initiate 1-HP friendly spar
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-npc-port-spar"]')?.click()
    await nextTick()
    expect(sparRequests).toEqual([
      {
        kind: 'request_npc_spar',
        npcId: 'npc_master_metal',
        opponentId: 'spar_forge_master',
        stopAtHp: 1,
        recommendedRealm: 'postnatal',
      },
    ])

    // Port 4: Open impart drawer (affinity 38 >= 30 & PROLOGUE_04 met -> claim scroll via decoupled port)
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-npc-port-impart"]')?.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="npc-port-impart-panel"]')).not.toBeNull()
    const claimScrollBtn = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="btn-npc-impart-forge_impart_huyen_nguyen"]',
    )
    expect(claimScrollBtn?.disabled).toBe(false)
    claimScrollBtn?.click()
    await nextTick()
    expect(impartPort).toHaveBeenCalledWith('giang_ho_cuong_phong_dao_phap')
    expect(imparted).toEqual([
      {
        npcId: 'npc_master_metal',
        offerId: 'forge_impart_huyen_nguyen',
        scrollId: 'giang_ho_cuong_phong_dao_phap',
      },
    ])

    // Port 5: Specialist Service button preserves btn-npc-open-profession contract
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-npc-open-profession"]')?.click()
    await nextTick()
    expect(openProfSpy).toHaveBeenCalledTimes(1)

    mounted.unmount()
    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('hides interactive ports cleanly when dialog.blockedReason is active and fails closed when impart callback is omitted', async () => {
    const mounted = mountOverlay(NpcDialogOverlay, {
      dialog: {
        npcId: 'npc_gia_hung_merchant',
        nameKey: 'npc.gia_hung_merchant.name',
        dialogKey: 'npc.gia_hung_merchant.dialog',
        kind: 'blocked',
        blockedReason: 'sat_khi_locked',
      },
    })

    expect(mounted.host.querySelector('[data-testid="npc-port-actions"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="npc-affinity-bar"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="npc-dialogue-choices"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="npc-speaker-name"]')?.textContent?.trim()).toBe(
      viLocale.npc.blockedTitle,
    )
    mounted.unmount()

    const emittedImpart: unknown[] = []
    const noPort = mountOverlay(NpcDialogOverlay, {
      dialog: {
        npcId: 'npc_gia_hung_merchant',
        nameKey: 'npc.gia_hung_merchant.name',
        dialogKey: 'npc.gia_hung_merchant.dialog',
        kind: 'open_merchant',
      },
      initialAffinity: 60,
      onImpartScroll: (p: unknown) => emittedImpart.push(p),
    })
    noPort.host.querySelector<HTMLButtonElement>('[data-testid="btn-npc-port-impart"]')?.click()
    await nextTick()
    noPort.host.querySelector<HTMLButtonElement>('[data-testid="btn-npc-impart-merchant_impart_kim_nhan"]')?.click()
    await nextTick()
    expect(emittedImpart).toEqual([])
    noPort.unmount()
  })
})
