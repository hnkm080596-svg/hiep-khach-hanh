// Global Wuxia UI SFX director: capture-phase DOM delegation and semantic M2/toast audio cues.

import type { AudioCategory } from '@/core/contracts/audio'
import { getActiveWuxiaAudioBridge, type WuxiaAudioBridge } from './WuxiaAudioBridge'

export type UiAudioToastTone = 'info' | 'success' | 'warning' | 'error'
// A constant fallback would permanently suppress repeated UI cues.
function monoNowMs(event?: Event): number {
  return globalThis.performance?.now?.() ?? event?.timeStamp ?? new Event('ui-clock').timeStamp
}

export interface UiCueSpec {
  readonly id: string
  readonly category?: AudioCategory
  readonly volume: number
  readonly pitch?: number
  readonly allowPitchJitter?: boolean
}

const UI_PITCH_RING = [0.968, 1.022, 0.986, 1.034, 1.0, 0.976, 1.016] as const
const INTERACTIVE_SELECTOR =
  'button, [role="button"], [role="tab"], [role="menuitem"], summary, select, [data-ui-sfx]'
const CLOSE_TOKEN_RE = /\b(close|dismiss|cancel|back|dong|thoai|huy)\b/i
const TAB_TOKEN_RE = /\b(tab|filter|chip|page-btn|nav-pill|subtab)\b/i
const ARMOR_SLOT_RE = /(armor|robe|coat|helm|hat|head|boot|shoe|belt|waist|wrist|glove|pants)/i
const JADE_SLOT_RE = /(ring|amulet|neck|jade|pendant|talisman|accessory|charm|token)/i

let uiJitterCursor = 0
let lastHoverAtMs = -Infinity
let lastClickAtMs = -Infinity
let lastErrorAtMs = -Infinity
let lastSurfaceAtMs = -Infinity

export function playWuxiaUiCue(
  cue: UiCueSpec,
  nowMs: number = monoNowMs(),
  explicitBridge?: WuxiaAudioBridge | null,
): boolean {
  const bridge = explicitBridge ?? getActiveWuxiaAudioBridge()
  if (!bridge) return false
  if (cue.id === 'ui_error_seal') {
    if (nowMs - lastErrorAtMs < 120) return false
    lastErrorAtMs = nowMs
  }
  const basePitch = cue.pitch ?? 1.0
  const pitch = cue.allowPitchJitter
    ? Number((basePitch * UI_PITCH_RING[uiJitterCursor++ % UI_PITCH_RING.length]!).toFixed(3))
    : basePitch
  bridge.trigger({
    id: cue.id,
    category: cue.category ?? 'ui',
    action: 'play_sfx',
    volume: cue.volume,
    pitch,
    bypassCooldown: cue.id === 'ui_drawer_open' || cue.id === 'ui_drawer_close',
    timestampMs: Math.max(0, nowMs),
  })
  return true
}

function isElementDisabledOrLocked(el: Element): boolean {
  if ((el as HTMLButtonElement).disabled === true) return true
  const aria = el.getAttribute('aria-disabled')
  if (aria === 'true') return true
  const cls = typeof el.className === 'string' ? el.className : ''
  return /\b(is-disabled|disabled|is-locked|locked)\b/i.test(cls)
}

export function resolveDomInteractiveCue(el: Element): UiCueSpec | null {
  const custom = el.getAttribute('data-ui-sfx')
  if (custom === 'none' || el.classList.contains('auth-pill-button') || el.classList.contains('auth-pill-btn')) {
    return null
  }
  if (custom && custom.length > 0) return { id: custom, volume: 0.48, allowPitchJitter: true }
  if (isElementDisabledOrLocked(el)) return { id: 'ui_error_seal', volume: 0.54 }

  const role = (el.getAttribute('role') ?? '').toLowerCase()
  const cls = typeof el.className === 'string' ? el.className : ''
  const label = `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('title') ?? ''} ${cls}`
  if (role === 'tab' || TAB_TOKEN_RE.test(cls)) {
    return { id: 'ui_tab_paper', volume: 0.46, allowPitchJitter: true }
  }
  if (CLOSE_TOKEN_RE.test(label)) {
    return { id: 'ui_click_jade', volume: 0.42, pitch: 0.88, allowPitchJitter: true }
  }
  return { id: 'ui_click_jade', volume: 0.45, allowPitchJitter: true }
}

export function installGlobalWuxiaUiAudio(
  root: Document | HTMLElement = typeof document !== 'undefined' ? document : (null as never),
  getBridge: () => WuxiaAudioBridge | null = getActiveWuxiaAudioBridge,
): () => void {
  if (!root || typeof root.addEventListener !== 'function') return () => {}
  let lastHovered: Element | null = null

  const extractTarget = (ev: Event): Element | null => {
    const raw = ev.target as { readonly closest?: (sel: string) => Element | null } | null
    return raw && typeof raw.closest === 'function' ? raw.closest(INTERACTIVE_SELECTOR) : null
  }

  const onPointerDown = (ev: Event): void => {
    const pe = ev as PointerEvent
    if (typeof pe.button === 'number' && pe.button > 0) return
    const target = extractTarget(ev)
    if (!target) return
    const now = monoNowMs(ev)
    if (now - lastClickAtMs < 38) return
    const cue = resolveDomInteractiveCue(target)
    if (!cue) return
    lastClickAtMs = now
    playWuxiaUiCue(cue, now, getBridge())
  }

  const onPointerOver = (ev: Event): void => {
    const pe = ev as PointerEvent
    if (pe.pointerType === 'touch') return
    const target = extractTarget(ev)
    if (!target || target === lastHovered) return
    lastHovered = target
    if (target.getAttribute('data-ui-sfx') === 'none' || isElementDisabledOrLocked(target)) return
    const now = monoNowMs(ev)
    if (now - lastHoverAtMs < 85) return
    lastHoverAtMs = now
    playWuxiaUiCue({ id: 'ui_hover_bamboo', volume: 0.24, allowPitchJitter: true }, now, getBridge())
  }

  root.addEventListener('pointerdown', onPointerDown, true)
  root.addEventListener('pointerover', onPointerOver, true)
  return () => {
    root.removeEventListener('pointerdown', onPointerDown, true)
    root.removeEventListener('pointerover', onPointerOver, true)
  }
}

function resolveEquipmentSlotUiCue(slotOrHint?: string | null): UiCueSpec {
  const s = (slotOrHint ?? '').toLowerCase()
  if (s.includes('mount')) return { id: 'ui_mount_saddle', volume: 0.52 }
  if (JADE_SLOT_RE.test(s)) return { id: 'ui_equip_jade', volume: 0.52 }
  if (ARMOR_SLOT_RE.test(s)) return { id: 'uise_party_equiparmor01', volume: 0.54 }
  return { id: 'uise_party_equipweapon01', volume: 0.54 }
}

const ACTION_KIND_TO_UI_CUE: Readonly<Record<string, UiCueSpec>> = {
  equip_cultivation: { id: 'ui_equip_jade', volume: 0.50 },
  equip_combat: { id: 'uise_party_equipweapon01', volume: 0.52 },
  equip_profession: { id: 'ui_equip_jade', volume: 0.48 },
  choose_talent: { id: 'ui_equip_jade', volume: 0.52 },
  roll_starter_talent: { id: 'ui_meridian_pulse', volume: 0.50 },
  select_mount: { id: 'ui_mount_saddle', volume: 0.54 },
  upgrade_mount: { id: 'ui_mount_saddle', volume: 0.58 },
  switch_equipment_page: { id: 'ui_tab_paper', volume: 0.46, allowPitchJitter: true },
  unlock_equipment_page: { id: 'ui_coin_pouch', volume: 0.52, allowPitchJitter: true },
  unlock_bag_page: { id: 'ui_coin_pouch', volume: 0.52, allowPitchJitter: true },
  unlock_storage_page: { id: 'ui_coin_pouch', volume: 0.52, allowPitchJitter: true },
  unlock_bag_slot: { id: 'ui_coin_pouch', volume: 0.50, allowPitchJitter: true },
  unlock_storage_slot: { id: 'ui_coin_pouch', volume: 0.50, allowPitchJitter: true },
  forge_equipment: { id: 'uise_party_craftforge01', category: 'profession', volume: 0.56 },
  advance_body_chapter: { id: 'ui_meridian_pulse', volume: 0.56 },
  upgrade_combat_level: { id: 'ui_meridian_pulse', volume: 0.54 },
  upgrade_node: { id: 'ui_meridian_pulse', volume: 0.52 },
  respec_nodes: { id: 'ui_meridian_pulse', volume: 0.48 },
  enhance_slot: { id: 'uise_party_upgrade01', volume: 0.54 },
  wash_item: { id: 'ui_meridian_pulse', volume: 0.52 },
  advance_hidden_trial: { id: 'ui_breakthrough_gong', volume: 0.60 },
  complete_training_game: { id: 'ui_breakthrough_gong', volume: 0.58 },
}

export function resolveSemanticM2ActionUiCue(
  actionKind: string,
  slotOrHint?: string | null,
): UiCueSpec | null {
  if (actionKind === 'equip_item' || actionKind === 'unequip_slot') {
    return resolveEquipmentSlotUiCue(slotOrHint)
  }
  const direct = ACTION_KIND_TO_UI_CUE[actionKind]
  if (direct) return direct
  const k = actionKind.toLowerCase()
  if (k.includes('buy') || k.includes('sell') || k.includes('trade') || k.includes('market')) {
    return { id: 'ui_coin_pouch', volume: 0.52, allowPitchJitter: true }
  }
  if (k.includes('consume') || k.includes('pill') || k.includes('elixir') || k.includes('potion')) {
    return { id: 'ui_consume_elixir', volume: 0.54 }
  }
  return null
}

export function notifyUiSurfaceOpenChange(
  wasOpen: boolean,
  isOpen: boolean,
  nowMs: number = monoNowMs(),
  explicitBridge?: WuxiaAudioBridge | null,
): boolean {
  if (wasOpen === isOpen || nowMs - lastSurfaceAtMs < 45) return false
  lastSurfaceAtMs = nowMs
  return playWuxiaUiCue(
    isOpen ? { id: 'ui_drawer_open', volume: 0.48 } : { id: 'ui_drawer_close', volume: 0.45 },
    nowMs,
    explicitBridge,
  )
}

export function resolveUiToastCue(key: string, tone: UiAudioToastTone): UiCueSpec | null {
  if (tone === 'error' || tone === 'warning') return { id: 'ui_error_seal', volume: 0.52 }
  const k = key.toLowerCase()
  if (tone === 'success') {
    if (k.includes('quest')) return { id: 'uise_quest_finish01', volume: 0.56 }
    if (k.includes('breakthrough') || k.includes('achievement') || k.includes('realm')) {
      return { id: 'ui_breakthrough_gong', volume: 0.58 }
    }
    if (k.includes('buy') || k.includes('sell') || k.includes('trade') || k.includes('market')) {
      return { id: 'ui_coin_pouch', volume: 0.52, allowPitchJitter: true }
    }
    if (k.includes('reward') || k.includes('claim')) return { id: 'uise_common_reward01', volume: 0.54 }
  }
  return null
}
