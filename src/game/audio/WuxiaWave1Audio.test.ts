import { describe, expect, it, vi } from 'vitest'
import audioManifestJson from '../../../public/assets/audio/audio-manifest.json'
import { wuxiaAudioManifestM1Schema } from '@/core/contracts/audio'
import type { Ws3dWutongScene } from '@/game/ws3d/ws3dProtoSchema'
import { extractSpatialLayoutFromProtoScene } from './ws3dSceneAudioExtractor'
import { Ws3dSpatialAmbientSystem } from './Ws3dSpatialAmbientSystem'
import {
  installGlobalWuxiaUiAudio,
  notifyUiSurfaceOpenChange,
  resolveDomInteractiveCue,
  resolveSemanticM2ActionUiCue,
  resolveUiToastCue,
} from './WuxiaUiAudioDirector'
import type { WuxiaAudioBridge } from './WuxiaAudioBridge'

describe('Wave 1 Clean Spatial 3D & Wuxia UI Audio System', () => {
  it('validates all 21 copyright-clean Wave 1 ambient & UI MP3s in audio-manifest.json', () => {
    const parsed = wuxiaAudioManifestM1Schema.parse(audioManifestJson)
    expect(parsed.totalFiles).toBe(177)
    const byId = new Map(parsed.entries.map((e) => [e.id, e]))

    for (const mono3dId of [
      'env_waterfall_heavy', 'env_stream_flow', 'env_fire_crackle',
      'env_torch_flame', 'env_forge_ember', 'env_temple_bell',
    ]) {
      const entry = byId.get(mono3dId)
      expect(entry, `missing ${mono3dId}`).toBeDefined()
      expect(entry?.category).toBe('ambient')
      expect(entry?.channels).toBe(1)
    }

    for (const stereoAmbId of ['env_wind_gust', 'env_bamboo_rustle', 'env_night_crickets']) {
      expect(byId.get(stereoAmbId)?.channels).toBe(2)
    }

    for (const uiId of [
      'ui_hover_bamboo', 'ui_click_jade', 'ui_tab_paper', 'ui_drawer_open',
      'ui_drawer_close', 'ui_equip_jade', 'ui_consume_elixir', 'ui_mount_saddle',
      'ui_coin_pouch', 'ui_meridian_pulse', 'ui_breakthrough_gong', 'ui_error_seal',
    ]) {
      expect(byId.get(uiId)?.category).toBe('ui')
    }
  })

  it('extracts & virtualizes 3D emitters to <= 8 voices with air-absorption LP filter and wind/night beds', async () => {
    const torches = Array.from({ length: 14 }, (_, i) => ({
      id: `torch_${i}`, meshSlot: 'cl_camp_torch',
      pos: [i * 5, 0, 0] as [number, number, number],
      quat: [0, 0, 0, 1] as [number, number, number, number],
      scale: [1, 1, 1] as [number, number, number],
    }))
    const fakeScene = {
      meshes: {
        cl_camp_torch: { glb: 'torch.glb', category: 'prop' },
        dtd_waterfall_cascade: { glb: 'wf.glb', category: 'prop', isWaterfall: true },
      },
      staticActors: [
        ...torches,
        { id: 'wf_1', meshSlot: 'dtd_waterfall_cascade', pos: [4, 0, 3], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
      ],
      instancedBatches: [{ meshSlot: 'cm_foliage_bamboo_cluster', source: 'foliage', isFoliage: true, transforms: Array.from({ length: 12 }, () => [0, 0, 0, 0, 0, 0, 1, 1, 1, 1]) }],
      hearthZones: [{ wx: 2, wy: 0, wz: 2, radiusM: 4 }],
      waterPlanes: [{ id: 'stream_1', center: [6, 0, 6], size: [8, 8], waterY: -0.2 }],
    } as unknown as Ws3dWutongScene

    const layout = extractSpatialLayoutFromProtoScene('vo_luong_son', fakeScene, { wx: 4, wy: 0, wz: 3 })
    expect(layout.bambooDensity01).toBeGreaterThan(0.5)
    expect(layout.emitters.some((e) => e.kind === 'waterfall')).toBe(true)
    expect(layout.emitters.some((e) => e.kind === 'fire')).toBe(true)

    const filterCutoffs: number[] = []
    const fakeCtx = {
      state: 'running', currentTime: 1, listener: { setPosition: vi.fn(), setOrientation: vi.fn() },
      createBufferSource: () => ({ buffer: null, loop: false, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }),
      createPanner: () => ({ setPosition: vi.fn(), connect: vi.fn(), disconnect: vi.fn() }),
      createGain: () => ({ gain: { setValueAtTime: vi.fn(), setTargetAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }),
      createBiquadFilter: () => ({ type: 'lowpass', frequency: { setValueAtTime: vi.fn(), setTargetAtTime: vi.fn((v: number) => filterCutoffs.push(v)) }, connect: vi.fn(), disconnect: vi.fn() }),
      createStereoPanner: () => ({ pan: { setValueAtTime: vi.fn(), setTargetAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }),
    } as unknown as AudioContext
    const loadedIds: string[] = []
    const fakeBridge = {
      getAudioContext: () => fakeCtx,
      getChannelOutputNode: () => ({}) as AudioNode,
      loadEntryBufferById: vi.fn(async (id: string) => { loadedIds.push(id); return { duration: 18 } as AudioBuffer }),
    } as unknown as WuxiaAudioBridge

    const sys = new Ws3dSpatialAmbientSystem(layout, () => fakeBridge)
    sys.update({ dtSec: 0.2, heroX: 3, heroY: 0, heroZ: 2, camYawRad: 0.2, gustEnvelope01: 0.85, windStrength: 0.6, windAngleRad: 0.5, nightFactor: 0.8, activeSeason: 'autumn' })
    await new Promise((r) => setTimeout(r, 15))
    expect(sys.getActiveVoiceCount()).toBeLessThanOrEqual(8)
    expect(sys.getActiveVoiceCount()).toBeGreaterThan(0)
    expect(loadedIds).toContain('env_wind_gust')
    expect(loadedIds).toContain('env_bamboo_rustle')
    expect(loadedIds).toContain('env_night_crickets')
    sys.update({ dtSec: 0.2, heroX: 3, heroY: 0, heroZ: 2, camYawRad: 0.2, gustEnvelope01: 0.85, windStrength: 0.6, windAngleRad: 0.5, nightFactor: 0.8, activeSeason: 'autumn' })
    expect(filterCutoffs.length).toBeGreaterThan(0)
    sys.dispose()
    expect(sys.getActiveVoiceCount()).toBe(0)
  })

  it('routes global DOM UI interactions, semantic M2 actions, drawers, and toasts cleanly', () => {
    const triggered: string[] = []
    const fakeBridge = { trigger: vi.fn((e: { id: string }) => triggered.push(e.id)) } as unknown as WuxiaAudioBridge

    const makeEl = (attrs: Record<string, string>, disabled = false, cls = ''): Element => {
      const el = {
        disabled,
        className: cls,
        classList: { contains: (c: string) => cls.split(/\s+/).includes(c) },
        getAttribute: (k: string) => attrs[k] ?? null,
        closest: () => el,
      } as unknown as Element
      return el
    }
    const btn = makeEl({})
    const tab = makeEl({ role: 'tab' })
    const locked = makeEl({}, true)

    expect(resolveDomInteractiveCue(btn)?.id).toBe('ui_click_jade')
    expect(resolveDomInteractiveCue(tab)?.id).toBe('ui_tab_paper')
    expect(resolveDomInteractiveCue(locked)?.id).toBe('ui_error_seal')

    let downListener: (ev: Event) => void = () => {}
    const host = {
      addEventListener: (type: string, cb: EventListener) => { if (type === 'pointerdown') downListener = cb as (ev: Event) => void },
      removeEventListener: () => { downListener = () => {} },
    } as unknown as HTMLElement
    const uninstall = installGlobalWuxiaUiAudio(host, () => fakeBridge)
    downListener({ button: 0, target: btn } as unknown as Event)
    uninstall()
    expect(triggered).toContain('ui_click_jade')

    expect(resolveSemanticM2ActionUiCue('equip_item', 'weapon')?.id).toBe('uise_party_equipweapon01')
    expect(resolveSemanticM2ActionUiCue('equip_item', 'armor')?.id).toBe('uise_party_equiparmor01')
    expect(resolveSemanticM2ActionUiCue('equip_item', 'ring')?.id).toBe('ui_equip_jade')
    expect(resolveSemanticM2ActionUiCue('select_mount')?.id).toBe('ui_mount_saddle')
    expect(resolveSemanticM2ActionUiCue('unlock_bag_page')?.id).toBe('ui_coin_pouch')
    expect(resolveSemanticM2ActionUiCue('advance_body_chapter')?.id).toBe('ui_meridian_pulse')
    expect(resolveSemanticM2ActionUiCue('advance_hidden_trial')?.id).toBe('ui_breakthrough_gong')

    notifyUiSurfaceOpenChange(false, true, 1000, fakeBridge)
    notifyUiSurfaceOpenChange(true, false, 1200, fakeBridge)
    expect(triggered).toContain('ui_drawer_open')
    expect(triggered).toContain('ui_drawer_close')
    expect(resolveUiToastCue('combat.errors.blockedInCombat', 'warning')?.id).toBe('ui_error_seal')
    expect(resolveUiToastCue('quest.completed', 'success')?.id).toBe('uise_quest_finish01')
  })
})

it('keeps UI cooldowns advancing without the Performance API', async () => {
  vi.resetModules()
  const { notifyUiSurfaceOpenChange: notify } = await import('./WuxiaUiAudioDirector')
  const bridge = { trigger: vi.fn() } as unknown as WuxiaAudioBridge
  const stamp = vi.spyOn(Event.prototype, 'timeStamp', 'get')
  try {
    vi.stubGlobal('performance', undefined)
    stamp.mockReturnValue(100)
    expect(notify(false, true, undefined, bridge)).toBe(true)
    stamp.mockReturnValue(144)
    expect(notify(true, false, undefined, bridge)).toBe(false)
    stamp.mockReturnValue(145)
    expect(notify(true, false, undefined, bridge)).toBe(true)
    expect(bridge.trigger).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
    stamp.mockRestore()
  }
})
