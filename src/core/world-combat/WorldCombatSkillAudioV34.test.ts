// Regression suite verifying distinct acoustic mapping across all 36 v3.4 martial skills,
// multi-beat audio rhythm on empty-air & combat casts, channel/radial ticks, and F9 preview audio.

import { describe, expect, it } from 'vitest'
import audioManifestJson from '../../../public/assets/audio/audio-manifest.json'
import { wuxiaAudioManifestM1Schema, type AudioTriggerEvent } from '../contracts/audio'
import type { WorldActorVisualState } from '../contracts/worldRuntime'
import { COMBAT_SFX_PRELOAD_IDS } from '../../game/audio/wuxiaCombatAudioPreload'
import { Ws3dSkillPreviewDriver } from '../../game/ws3d/ws3dSkillPreviewDriver'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '../../data/xinfa/v34MartialSkillSpecs'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '../../data/xinfa/v3MartialSkillsCatalog'
import {
  resolveInitialStageAudioCue,
  resolveRepeatPulseAudioCue,
  resolveSectGaugeBarrageDropAudioCue,
  resolveSkySwordBarrageImpactAudioCue,
} from './WorldCombatSkillAudioHelper'

function makeDummyPreviewPlayer(): WorldActorVisualState {
  return {
    id: 'player',
    kind: 'player',
    templateId: 'hero_player',
    spritePackId: 'hero_nam',
    displayName: 'Hero',
    x: 400,
    y: 400,
    facing: 'east',
    pose: 'idle',
    hp: 1000,
    maxHp: 1000,
    mp: 500,
    maxMp: 500,
    ward: 0,
    earthArmor: 0,
    alive: true,
    isResting: false,
    isMoving: false,
    moveSpeedPxPerSec: 0,
    isSelectedTarget: false,
    hitFlashRemainingMs: 0,
    activeSeals: [],
  }
}

describe('WorldCombatSkillAudioV34 — 36-skill timbre differentiation & multi-beat rhythm', () => {
  it('verifies every preload ID and every 36-skill stage/pulse/barrage/windup audioId exists in audio-manifest.json with distinct branch timbres', () => {
    const manifest = wuxiaAudioManifestM1Schema.parse(audioManifestJson)
    const manifestIds = new Set(manifest.entries.map((e) => e.id))

    for (const preloadId of COMBAT_SFX_PRELOAD_IDS) {
      expect(manifestIds.has(preloadId), `Preload SFX ${preloadId} missing in audio-manifest.json`).toBe(true)
    }

    const uniquePrimarySkillAudioIds = new Set<string>()
    for (const [skillId, entry] of STATIC_V3_MARTIAL_SKILLS_BY_ID.entries()) {
      const def = entry.combatSkillDef
      expect(def, `${skillId} missing combatSkillDef`).toBeTruthy()
      if (!def) continue
      expect(manifestIds.has(def.audioId!), `${skillId} primary audioId ${def.audioId} missing`).toBe(true)
      uniquePrimarySkillAudioIds.add(def.audioId!)

      for (const stage of def.stages) {
        if (stage.windupAudioId) expect(manifestIds.has(stage.windupAudioId), `${skillId} windupAudioId ${stage.windupAudioId}`).toBe(true)
        if (stage.vfx.audioId) expect(manifestIds.has(stage.vfx.audioId), `${skillId} stage audioId ${stage.vfx.audioId}`).toBe(true)
        if (stage.channelSpec?.tickAudioId) expect(manifestIds.has(stage.channelSpec.tickAudioId)).toBe(true)
        if (stage.sectGaugeBarrageSpec?.palmAudioId) expect(manifestIds.has(stage.sectGaugeBarrageSpec.palmAudioId)).toBe(true)
        if (stage.sectGaugeBarrageSpec?.finalPalmAudioId) expect(manifestIds.has(stage.sectGaugeBarrageSpec.finalPalmAudioId)).toBe(true)
        if (stage.skyConstellationBarrageSpec?.swordAudioId) expect(manifestIds.has(stage.skyConstellationBarrageSpec.swordAudioId)).toBe(true)
        if (stage.projectileSpec?.radialEmitterSpec?.ringAudioId) expect(manifestIds.has(stage.projectileSpec.radialEmitterSpec.ringAudioId)).toBe(true)
        if (stage.projectileSpec?.radialEmitterSpec?.finalNovaAudioId) expect(manifestIds.has(stage.projectileSpec.radialEmitterSpec.finalNovaAudioId)).toBe(true)
        for (const pId of stage.repeatHitSpec?.perHitAudioIds ?? []) {
          expect(manifestIds.has(pId), `${skillId} perHitAudioId ${pId}`).toBe(true)
        }
        if (stage.repeatHitSpec?.perHitAudioId) expect(manifestIds.has(stage.repeatHitSpec.perHitAudioId)).toBe(true)
      }
    }

    // Previously all 36 skills collapsed into only 9 primary IDs; now >= 32 distinct primary IDs exist!
    expect(uniquePrimarySkillAudioIds.size).toBeGreaterThanOrEqual(32)

    // Vo Dang calligraphy skills use horsehair brush & vermilion seal SFX, never dart throw!
    for (const brushSkillId of ['vd_huyen_hu_diem_huyet', 'vd_ngan_cau_thiet_hoach', 'vo_dang_y_thien_do_long_cong']) {
      const aId = STATIC_V3_MARTIAL_SKILLS_BY_ID.get(brushSkillId)?.combatSkillDef?.audioId
      expect(aId).not.toBe('sfx_dart_throw')
      expect(aId?.startsWith('sfx_brush_')).toBe(true)
    }
  })

  it('resolves clean windup vs multi-beat pulse/barrage cues with ascending pitch progression and bypassCooldown', () => {
    // 1) Y Thien Do Long Cong: 4 calligraphy character drops + 5th Vermilion Imperial Seal slam
    const ytdlDef = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vo_dang_y_thien_do_long_cong')!.combatSkillDef!
    const ytdlStage = ytdlDef.stages[0]!
    const hit1 = resolveInitialStageAudioCue(ytdlDef, ytdlStage)
    expect(hit1?.id).toBe('sfx_brush_glyph_drop')
    expect(hit1?.opts?.pitch).toBe(0.94)
    const pulses = [1, 2, 3, 4].map((idx) =>
      resolveRepeatPulseAudioCue({ skill: ytdlDef, stage: ytdlStage, hitArrayIdx: idx }),
    )
    expect(pulses.map((p) => p?.id)).toEqual([
      'sfx_brush_glyph_drop',
      'sfx_brush_glyph_drop',
      'sfx_brush_glyph_drop',
      'sfx_seal_vermilion_slam',
    ])
    expect(pulses[0]?.opts?.pitch).toBe(0.99)
    expect(pulses[1]?.opts?.pitch).toBe(1.05)
    expect(pulses[2]?.opts?.pitch).toBe(1.11)
    expect(pulses.every((p) => p?.opts?.bypassCooldown === true)).toBe(true)

    // 2) Delayed slams & barrages emit windup at t=0 rather than double-firing the heavy impact!
    const tgDef = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('tl_tam_gioi_quy_thien')!.combatSkillDef!
    expect(resolveInitialStageAudioCue(tgDef, tgDef.stages[0]!)).toEqual({
      id: 'sfx_windup_fire_blade',
      opts: { volume: 0.85 },
    })
    expect(resolveRepeatPulseAudioCue({ skill: tgDef, stage: tgDef.stages[0]!, hitArrayIdx: 0 })?.id).toBe(
      'sfx_saber_fire_slam',
    )

    const cvDef = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vd_chan_vo_that_tiet_kiem')!.combatSkillDef!
    expect(resolveInitialStageAudioCue(cvDef, cvDef.stages[0]!)?.id).toBe('sfx_windup_sword_array')
    const sw0 = resolveSkySwordBarrageImpactAudioCue({ skill: cvDef, stage: cvDef.stages[0]!, isFinal: false, starIndex: 0 })
    const sw5 = resolveSkySwordBarrageImpactAudioCue({ skill: cvDef, stage: cvDef.stages[0]!, isFinal: false, starIndex: 5 })
    const sw6 = resolveSkySwordBarrageImpactAudioCue({ skill: cvDef, stage: cvDef.stages[0]!, isFinal: true, starIndex: 6 })
    expect(sw0?.id).toBe('sfx_sword_sky_drop')
    expect(sw5?.opts?.pitch).toBeGreaterThan(sw0!.opts!.pitch!)
    expect(sw6?.id).toBe('sfx_climax_bac_dau')

    const bnDef = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('thieu_lam_ban_nhuoc_chuong')!.combatSkillDef!
    expect(resolveInitialStageAudioCue(bnDef, bnDef.stages[0]!)?.id).toBe('sfx_windup_buddha_seal')
    expect(resolveSectGaugeBarrageDropAudioCue({ skill: bnDef, stage: bnDef.stages[0]!, isFinal: false, vfxScale: 0.78 })?.id).toBe('sfx_palm_sky_drop')
    expect(resolveSectGaugeBarrageDropAudioCue({ skill: bnDef, stage: bnDef.stages[0]!, isFinal: true, vfxScale: 1.26 })?.id).toBe('sfx_climax_buddha_palm')

    // 3) Ngan Cau Thiet Hoach 6-stroke calligraphy ladder scales pitch deeper as stroke weight climbs
    const ncSpec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('vd_ngan_cau_thiet_hoach')!
    expect(ncSpec.stages).toHaveLength(6)
    expect(ncSpec.stages[0]!.audioPitch!).toBeGreaterThan(ncSpec.stages[5]!.audioPitch!)
  })

  it('plays full multi-beat audio schedules in F9 Ws3dSkillPreviewDriver for Y Thien, Chan Vo, Ban Nhuoc, Phuc Ma 18 Con, and Bao Vu', () => {
    const player = makeDummyPreviewPlayer()
    const runPreviewAudio = (skillId: string, totalSec = 1.8): string[] => {
      const driver = new Ws3dSkillPreviewDriver()
      const ids: string[] = []
      const trig = driver.trigger(skillId, 'auto', player, 0.2)
      if (trig.audioId) ids.push(trig.audioId)
      const steps = Math.ceil(totalSec / 0.04)
      for (let i = 0; i < steps; i += 1) {
        const res = driver.step(0.04, player)
        for (const cue of res.audioCues ?? []) ids.push(cue.id)
      }
      return ids
    }

    // Y Thien Do Long Cong: 4 glyph drops + 1 Vermilion Seal slam = 5 beats!
    const ytdlIds = runPreviewAudio('vo_dang_y_thien_do_long_cong', 1.5)
    expect(ytdlIds).toEqual([
      'sfx_brush_glyph_drop',
      'sfx_brush_glyph_drop',
      'sfx_brush_glyph_drop',
      'sfx_brush_glyph_drop',
      'sfx_seal_vermilion_slam',
    ])

    // Chan Vo That Tiet Kiem: 1 windup + 6 sky sword drops + 7th Bac Dau climax = 8 cues!
    const cvIds = runPreviewAudio('vd_chan_vo_that_tiet_kiem', 1.6)
    expect(cvIds[0]).toBe('sfx_windup_sword_array')
    expect(cvIds.filter((x) => x === 'sfx_sword_sky_drop')).toHaveLength(6)
    expect(cvIds[cvIds.length - 1]).toBe('sfx_climax_bac_dau')

    // Ban Nhuoc Chuong: 1 windup + 3 sky palm drops + 1 final Buddha palm = 5 cues!
    const bnIds = runPreviewAudio('thieu_lam_ban_nhuoc_chuong', 1.6)
    expect(bnIds[0]).toBe('sfx_windup_buddha_seal')
    expect(bnIds.filter((x) => x === 'sfx_palm_sky_drop')).toHaveLength(3)
    expect(bnIds[bnIds.length - 1]).toBe('sfx_climax_buddha_palm')

    // Phuc Ma Thap Bat Con: start climax + multiple periodic whirling staff spin beats!
    const pm18Ids = runPreviewAudio('thieu_lam_phuc_ma_thap_bat_con', 2.2)
    expect(pm18Ids[0]).toBe('sfx_climax_phuc_ma_con')
    expect(pm18Ids.filter((x) => x === 'sfx_staff_spin_tick').length).toBeGreaterThanOrEqual(5)

    // Bao Vu Le Hoa Cham: brass mechanism launch + multiple silver needle rings + final fan nova!
    const bvIds = runPreviewAudio('skill_gh_bao_vu_le_hoa_cham', 1.7)
    expect(bvIds[0]).toBe('sfx_baovu_mech_launch')
    expect(bvIds.filter((x) => x === 'sfx_baovu_needle_ring').length).toBeGreaterThanOrEqual(4)
    expect(bvIds).toContain('sfx_dart_fan_volley')

    // AudioTriggerEvent contract accepts pitch & bypassCooldown cleanly
    const ev: AudioTriggerEvent = {
      id: 'sfx_brush_glyph_drop',
      category: 'combat',
      action: 'play_sfx',
      pitch: 1.05,
      bypassCooldown: true,
      timestampMs: 120,
    }
    expect(ev.pitch).toBe(1.05)
  })
})
