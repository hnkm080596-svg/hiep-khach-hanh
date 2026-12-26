// Verified Ky Ngo audio manifest lookup & playback helpers extracted from useWorldKyNgoController.ts.
// Every path maps 1:1 to public/assets/audio/audio-manifest.json.

import { getActivePinia } from 'pinia'
import type { KyNgoResolutionOutcome } from '@/core/ky-ngo/KyNgoContracts'
import {
  getActiveWuxiaAudioBridge,
  type WuxiaAudioPreferences,
} from '@/game/audio/WuxiaAudioBridge'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'

declare const __WS3D_ASSET_REV__: string | undefined

const AUDIO_PREFS_STORAGE_KEY = 'hiep_khach_hanh.audio_prefs.v1'
const DEFAULT_KY_NGO_AUDIO_PREFS: WuxiaAudioPreferences = {
  enabled: true,
  masterVolume: 0.8,
  musicVolume: 0.55,
  ambientVolume: 0.55,
  sfxVolume: 0.75,
  uiVolume: 0.75,
}

export type KyNgoSfxId =
  | 'bmse_collectore01'
  | 'bmse_collectwood01'
  | 'bmse_collectherb01'
  | 'bmse_collectpoison01'
  | 'bmse_collectcloth01'
  | 'bmse_treasurecollect01'
  | 'bmse_carriage01'
  | 'q_blacksmith_01'
  | 'uise_party_craftforge01'
  | 'uise_party_craftpotion01'
  | 'fight_curea_001'
  | 'gl_skill_buff_001'
  | 'bighurt'
  | 'burst'
  | 'explode'
  | 'collapse'
  | 'sfx_boss_telegraph_amber'
  | 'sfx_boss_telegraph_crimson'
  | 'sfx_boss_phase2_baokhi'
  | 'sfx_boss_heavy_impact'
  | 'sfx_boss_break_stagger'
  | 'sfx_boss_defeat_gong'
  | 'sfx_climax_buddha_palm'
  | 'sfx_climax_tinh_viem'
  | 'sfx_climax_toai_mach'
  | 'sfx_climax_bac_dau'
  | 'sfx_climax_taiji_chime'
  | 'sfx_climax_bich_hai'
  | 'sfx_climax_phuc_ma_con'
  | 'sfx_qinggong_dash'
  | 'sfx_parry_clang'
  | 'sfx_dart_throw'
  | 'sfx_guqin_wave'
  | 'sfx_flute_wave'
  | 'sfx_hit_impact'
  | 'sfx_enemy_defeat'
  | 'btse_levelup01'
  | 'uise_common_reward01'
  | 'uise_common_select01'
  | 'uise_common_cancel01'
  | 'uise_party_upgrade01'
  | 'uise_quest_finish01'
  | 'uise_shop_trade01'
  | 'bmse_entervillage01'
  | 'Drink01'
  | 'Cooking01'
  | 'Horse01'
  | 'IsWater01'
  | 'wind01'
  | 'ST00'
  | 'sfx_fist_strike'
  | 'q_blade_voice'
  | 'ui_equip_jade'
  | 'ui_consume_elixir'
  | 'ui_coin_pouch'
  | 'ui_meridian_pulse'
  | 'ui_breakthrough_gong'
  | 'ui_error_seal'
  | 'ui_weiqi_stone'
  | 'ui_scroll_impart'
  | 'ui_fishing_cast'
  | 'ui_fishing_splash'

const SFX_PATH_BY_ID: Readonly<Record<KyNgoSfxId, string>> = {
  bmse_collectore01: 'assets/audio/profession/bmse_collectore01.mp3',
  bmse_collectwood01: 'assets/audio/profession/bmse_collectwood01.mp3',
  bmse_collectherb01: 'assets/audio/profession/bmse_collectherb01.mp3',
  bmse_collectpoison01: 'assets/audio/profession/bmse_collectpoison01.mp3',
  bmse_collectcloth01: 'assets/audio/profession/bmse_collectcloth01.mp3',
  bmse_treasurecollect01: 'assets/audio/profession/bmse_treasurecollect01.mp3',
  bmse_carriage01: 'assets/audio/profession/bmse_carriage01.mp3',
  q_blacksmith_01: 'assets/audio/profession/q_blacksmith_01.mp3',
  uise_party_craftforge01: 'assets/audio/profession/uise_party_craftforge01.mp3',
  uise_party_craftpotion01: 'assets/audio/profession/uise_party_craftpotion01.mp3',
  fight_curea_001: 'assets/audio/combat/fight_curea_001.mp3',
  gl_skill_buff_001: 'assets/audio/combat/gl_skill_buff_001.mp3',
  bighurt: 'assets/audio/combat/bighurt.mp3',
  burst: 'assets/audio/combat/burst.mp3',
  explode: 'assets/audio/combat/explode.mp3',
  collapse: 'assets/audio/combat/collapse.mp3',
  sfx_boss_telegraph_amber: 'assets/audio/combat/sfx_boss_telegraph_amber.mp3',
  sfx_boss_telegraph_crimson: 'assets/audio/combat/sfx_boss_telegraph_crimson.mp3',
  sfx_boss_phase2_baokhi: 'assets/audio/combat/sfx_boss_phase2_baokhi.mp3',
  sfx_boss_heavy_impact: 'assets/audio/combat/sfx_boss_heavy_impact.mp3',
  sfx_boss_break_stagger: 'assets/audio/combat/sfx_boss_break_stagger.mp3',
  sfx_boss_defeat_gong: 'assets/audio/combat/sfx_boss_defeat_gong.mp3',
  sfx_climax_buddha_palm: 'assets/audio/combat/sfx_climax_buddha_palm.mp3',
  sfx_climax_tinh_viem: 'assets/audio/combat/sfx_climax_tinh_viem.mp3',
  sfx_climax_toai_mach: 'assets/audio/combat/sfx_climax_toai_mach.mp3',
  sfx_climax_bac_dau: 'assets/audio/combat/sfx_climax_bac_dau.mp3',
  sfx_climax_taiji_chime: 'assets/audio/combat/sfx_climax_taiji_chime.mp3',
  sfx_climax_bich_hai: 'assets/audio/combat/sfx_climax_bich_hai.mp3',
  sfx_climax_phuc_ma_con: 'assets/audio/combat/sfx_climax_phuc_ma_con.mp3',
  sfx_qinggong_dash: 'assets/audio/combat/sfx_qinggong_dash.mp3',
  sfx_parry_clang: 'assets/audio/combat/sfx_parry_clang.mp3',
  sfx_dart_throw: 'assets/audio/combat/sfx_dart_throw.mp3',
  sfx_guqin_wave: 'assets/audio/combat/sfx_guqin_wave.mp3',
  sfx_flute_wave: 'assets/audio/combat/sfx_flute_wave.mp3',
  sfx_hit_impact: 'assets/audio/combat/sfx_hit_impact.mp3',
  sfx_enemy_defeat: 'assets/audio/combat/sfx_enemy_defeat.mp3',
  btse_levelup01: 'assets/audio/ui/btse_levelup01.mp3',
  uise_common_reward01: 'assets/audio/ui/uise_common_reward01.mp3',
  uise_common_select01: 'assets/audio/ui/uise_common_select01.mp3',
  uise_common_cancel01: 'assets/audio/ui/uise_common_cancel01.mp3',
  uise_party_upgrade01: 'assets/audio/ui/uise_party_upgrade01.mp3',
  uise_quest_finish01: 'assets/audio/ui/uise_quest_finish01.mp3',
  uise_shop_trade01: 'assets/audio/ui/uise_shop_trade01.mp3',
  bmse_entervillage01: 'assets/audio/ui/bmse_entervillage01.mp3',
  Drink01: 'assets/audio/ambient/Drink01.mp3',
  Cooking01: 'assets/audio/ambient/Cooking01.mp3',
  Horse01: 'assets/audio/ambient/Horse01.mp3',
  IsWater01: 'assets/audio/footstep/IsWater01.mp3',
  wind01: 'assets/audio/ambient/wind01.mp3',
  ST00: 'assets/audio/footstep/ST00.mp3',
  sfx_fist_strike: 'assets/audio/combat/sfx_fist_strike.mp3',
  q_blade_voice: 'assets/audio/combat/q_blade_voice.mp3',
  ui_equip_jade: 'assets/audio/ui/ui_equip_jade.mp3',
  ui_consume_elixir: 'assets/audio/ui/ui_consume_elixir.mp3',
  ui_coin_pouch: 'assets/audio/ui/ui_coin_pouch.mp3',
  ui_meridian_pulse: 'assets/audio/ui/ui_meridian_pulse.mp3',
  ui_breakthrough_gong: 'assets/audio/ui/ui_breakthrough_gong.mp3',
  ui_error_seal: 'assets/audio/ui/ui_error_seal.mp3',
  ui_weiqi_stone: 'assets/audio/ui/ui_weiqi_stone.mp3',
  ui_scroll_impart: 'assets/audio/ui/ui_scroll_impart.mp3',
  ui_fishing_cast: 'assets/audio/profession/ui_fishing_cast.mp3',
  ui_fishing_splash: 'assets/audio/profession/ui_fishing_splash.mp3',
}

function clampVol(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback
}

function resolvePublicBaseUrl(baseOverride?: string): string {
  const rawBase = baseOverride ?? (typeof import.meta !== 'undefined' ? (import.meta.env?.BASE_URL ?? '/') : '/')
  return rawBase.endsWith('/') ? rawBase : `${rawBase}/`
}

function resolveKyNgoSfxUrl(sfxId: KyNgoSfxId, baseOverride?: string): string {
  const rev = typeof __WS3D_ASSET_REV__ === 'string' ? __WS3D_ASSET_REV__.trim() : ''
  const url = `${resolvePublicBaseUrl(baseOverride)}${SFX_PATH_BY_ID[sfxId]}`
  return rev.length > 0 ? `${url}?v=${rev}` : url
}

export function resolveKyNgoSfxChannel(sfxId: KyNgoSfxId): 'ui' | 'sfx' {
  return SFX_PATH_BY_ID[sfxId].includes('/ui/') ? 'ui' : 'sfx'
}

function readAudioPrefsSafe(): WuxiaAudioPreferences {
  try {
    if (getActivePinia()) {
      const store = useAuthSettingsStore()
      return {
        enabled: store.enabled,
        masterVolume: clampVol(store.masterVolume, DEFAULT_KY_NGO_AUDIO_PREFS.masterVolume),
        musicVolume: clampVol(store.musicVolume, DEFAULT_KY_NGO_AUDIO_PREFS.musicVolume),
        ambientVolume: clampVol(store.ambientVolume, DEFAULT_KY_NGO_AUDIO_PREFS.ambientVolume),
        sfxVolume: clampVol(store.sfxVolume, DEFAULT_KY_NGO_AUDIO_PREFS.sfxVolume),
        uiVolume: clampVol(store.uiVolume, DEFAULT_KY_NGO_AUDIO_PREFS.uiVolume),
      }
    }
  } catch {
    // Fall back to persisted audio preferences in headless or non-Pinia contexts.
  }
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIO_PREFS_STORAGE_KEY) : null
    if (!raw) return DEFAULT_KY_NGO_AUDIO_PREFS
    const parsed = JSON.parse(raw) as Partial<WuxiaAudioPreferences>
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_KY_NGO_AUDIO_PREFS.enabled,
      masterVolume: clampVol(parsed.masterVolume, DEFAULT_KY_NGO_AUDIO_PREFS.masterVolume),
      musicVolume: clampVol(parsed.musicVolume, DEFAULT_KY_NGO_AUDIO_PREFS.musicVolume),
      ambientVolume: clampVol(parsed.ambientVolume, DEFAULT_KY_NGO_AUDIO_PREFS.ambientVolume),
      sfxVolume: clampVol(parsed.sfxVolume, DEFAULT_KY_NGO_AUDIO_PREFS.sfxVolume),
      uiVolume: clampVol(parsed.uiVolume, DEFAULT_KY_NGO_AUDIO_PREFS.uiVolume),
    }
  } catch {
    return DEFAULT_KY_NGO_AUDIO_PREFS
  }
}

function resolveEffectiveKyNgoSfxVolume(sfxId: KyNgoSfxId, muted: boolean): number {
  if (muted) return 0
  const channel = resolveKyNgoSfxChannel(sfxId)
  const prefs = readAudioPrefsSafe()
  if (!prefs.enabled) return 0
  const channelVol = channel === 'ui' ? prefs.uiVolume : prefs.sfxVolume
  return clampVol(prefs.masterVolume * channelVol, 0)
}

export function isVerifiedKyNgoSfxId(id: string): id is KyNgoSfxId {
  return Object.prototype.hasOwnProperty.call(SFX_PATH_BY_ID, id)
}

export function resolveKyNgoHeroClipDurationSec(clipName: string): number {
  if (clipName === 'art_cam_nghe' || clipName === 'art_ky_nghe') return 6.0
  if (clipName === 'art_cong_tuong') return 2.6
  if (clipName === 'drink_wine') return 3.5
  if (clipName === 'kneel_pray') return 2.6
  if (clipName === 'hurt') return 1.15
  return 2.2
}

export function resolveKyNgoOutcomeSfxId(outcome: KyNgoResolutionOutcome): KyNgoSfxId {
  if (outcome.status === 'scripted_defeat') return 'collapse'
  if (outcome.awardedScrollId) return 'btse_levelup01'
  if (outcome.status === 'aborted' || !outcome.ok) return 'uise_common_cancel01'
  return 'uise_common_reward01'
}

const pendingSequenceTimers = new Set<ReturnType<typeof setTimeout>>()
let kyNgoSfxMonotonicSeqMs = 1_000

export function cancelPendingKyNgoSfxSequence(): void {
  for (const timer of pendingSequenceTimers) clearTimeout(timer)
  pendingSequenceTimers.clear()
}

export function playKyNgoUiSfx(sfxId: KyNgoSfxId, muted: boolean): void {
  const effectiveVolume = resolveEffectiveKyNgoSfxVolume(sfxId, muted)
  if (effectiveVolume <= 0.001) return
  const bridge = getActiveWuxiaAudioBridge()
  if (bridge?.isReadyForSfxPlayback(sfxId)) {
    kyNgoSfxMonotonicSeqMs += 200
    bridge.trigger({
      id: sfxId,
      category: resolveKyNgoSfxChannel(sfxId) === 'ui' ? 'ui' : 'combat',
      action: 'play_sfx',
      timestampMs: kyNgoSfxMonotonicSeqMs,
    })
    return
  }
  if (typeof Audio === 'undefined') return
  try {
    const audio = new Audio(resolveKyNgoSfxUrl(sfxId))
    audio.volume = effectiveVolume
    void audio.play().catch(() => undefined)
  } catch {
    // Headless or autoplay-restricted environment; ignore safely.
  }
}

export function playKyNgoSfxSequence(sfxIds: readonly string[], muted: boolean): void {
  cancelPendingKyNgoSfxSequence()
  if (muted || sfxIds.length === 0) return
  sfxIds.forEach((rawId, idx) => {
    if (!isVerifiedKyNgoSfxId(rawId)) return
    if (idx === 0 || typeof setTimeout === 'undefined') {
      playKyNgoUiSfx(rawId, muted)
      return
    }
    const handle = setTimeout(() => {
      pendingSequenceTimers.delete(handle)
      playKyNgoUiSfx(rawId, muted)
    }, idx * 180)
    pendingSequenceTimers.add(handle)
  })
}
