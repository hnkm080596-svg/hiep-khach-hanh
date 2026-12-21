import { CONVOY_ESCORT_ROUTES } from '@/core/convoy/ConvoyEscortRuntime'
import { DUNGEON_ARENA_BLUEPRINTS } from '@/core/dungeon/DungeonArenaRuntime'
import { KY_NGO_9D_BOSS_TEMPLATE_ID } from '@/core/ky-ngo/KyNgoCombatTrialHelper'
import { SECT_EXIT_FORMATIONS, type SectExitFormationId } from '@/core/sect/SectExitTrialRuntime'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '@/data/xinfa/v34MartialSkillSpecs'

export type Ws3dActivityKind = 'dungeon' | 'sect_exit' | 'convoy' | 'ky_ngo'

const CONVOY_AMBUSH_PACK_ID = 'mob_son_tac_bc003'
const KY_NGO_4B_PACK_ID = 'mob_am_khi_thu_giang_ho'
const KY_NGO_5A_PACK_ID = 'mob_dao_khach_giang_ho'
const KY_NGO_9D_PACK_ID = 'boss_tam_ma_tong_su'

const KY_NGO_TRIAL_PACKS: readonly string[] = [
  KY_NGO_4B_PACK_ID,
  KY_NGO_5A_PACK_ID,
  KY_NGO_9D_PACK_ID,
  KY_NGO_9D_BOSS_TEMPLATE_ID,
]

function dedupeNonEmpty(ids: readonly (string | null | undefined)[]): string[] {
  const seen = new Set<string>()
  for (const id of ids) {
    if (typeof id === 'string' && id.length > 0) seen.add(id)
  }
  return Array.from(seen)
}

export function resolveActivityPreloadPacksFor(
  kind: Ws3dActivityKind,
  id?: string | null,
): string[] {
  if (kind === 'dungeon') {
    if (id && DUNGEON_ARENA_BLUEPRINTS[id]) {
      const bp = DUNGEON_ARENA_BLUEPRINTS[id]!
      return dedupeNonEmpty([bp.eliteSpritePackId, bp.bossSpritePackId])
    }
    const all: string[] = []
    for (const bp of Object.values(DUNGEON_ARENA_BLUEPRINTS)) {
      all.push(bp.eliteSpritePackId, bp.bossSpritePackId)
    }
    return dedupeNonEmpty(all)
  }
  if (kind === 'sect_exit') {
    if (id && id in SECT_EXIT_FORMATIONS) {
      const def = SECT_EXIT_FORMATIONS[id as SectExitFormationId]
      return [def.spritePackId]
    }
    return dedupeNonEmpty(Object.values(SECT_EXIT_FORMATIONS).map((f) => f.spritePackId))
  }
  if (kind === 'convoy') {
    if (id && !CONVOY_ESCORT_ROUTES.some((r) => r.routeId === id)) return []
    return CONVOY_ESCORT_ROUTES.length > 0 ? [CONVOY_AMBUSH_PACK_ID] : []
  }
  const normalized = (id ?? '').toLowerCase()
  if (normalized.includes('4b')) return [KY_NGO_4B_PACK_ID]
  if (normalized.includes('5a')) return [KY_NGO_5A_PACK_ID]
  if (normalized.includes('9d') || normalized.includes('8c')) {
    return [KY_NGO_9D_PACK_ID, KY_NGO_9D_BOSS_TEMPLATE_ID]
  }
  return [...KY_NGO_TRIAL_PACKS]
}

export function resolveAllActivityPreloadPacks(): string[] {
  return dedupeNonEmpty([
    ...resolveActivityPreloadPacksFor('dungeon'),
    ...resolveActivityPreloadPacksFor('sect_exit'),
    ...resolveActivityPreloadPacksFor('convoy'),
    ...resolveActivityPreloadPacksFor('ky_ngo'),
  ])
}

function addPresetId(presets: Set<string>, id: string | null | undefined): void {
  if (id) presets.add(id)
}

function addPresetIds(presets: Set<string>, ids: readonly (string | null | undefined)[] | undefined): void {
  if (!ids) return
  for (const id of ids) addPresetId(presets, id)
}

type StageLike = NonNullable<ReturnType<typeof V34_MARTIAL_SKILL_SPECS_BY_ID.get>>['stages'][number]

function collectRadialPresets(emitter: NonNullable<StageLike['projectileSpec']>['radialEmitterSpec'], presets: Set<string>): void {
  if (!emitter) return
  addPresetId(presets, emitter.childBurstKind)
  addPresetId(presets, emitter.childVfx3d?.presetId)
  addPresetId(presets, emitter.childOnHitBurstKind)
  addPresetId(presets, emitter.childOnHitVfx3d?.presetId)
}

function collectStageBarrageAndBeamPresets(stage: StageLike, presets: Set<string>): void {
  const sg = stage.sectGaugeBarrageSpec
  if (sg) {
    addPresetId(presets, sg.palmBurstKind); addPresetId(presets, sg.palmVfx3d?.presetId)
    addPresetId(presets, sg.finalPalmBurstKind); addPresetId(presets, sg.finalPalmVfx3d?.presetId)
  }
  const sky = stage.skyConstellationBarrageSpec
  if (sky) {
    addPresetId(presets, sky.swordBurstKind); addPresetId(presets, sky.swordVfx3d?.presetId)
    addPresetId(presets, sky.swordImpactBurstKind); addPresetId(presets, sky.swordImpactVfx3d?.presetId)
    addPresetId(presets, sky.fullConstellationBonus?.burstKind); addPresetId(presets, sky.fullConstellationBonus?.vfx3d?.presetId)
  }
  const beam = stage.onHitSkyBeamSpec
  if (beam) {
    addPresetId(presets, beam.beamBurstKind); addPresetId(presets, beam.beamVfx3d?.presetId)
    addPresetId(presets, beam.impactBurstKind); addPresetId(presets, beam.impactVfx3d?.presetId)
  }
}

function collectStagePresets(stage: StageLike, presets: Set<string>): void {
  addPresetId(presets, stage.vfx?.vfx3d?.presetId); addPresetId(presets, stage.vfx?.burstKind)
  addPresetId(presets, stage.windupVfx3d?.presetId); addPresetId(presets, stage.returnBurstKind)
  addPresetId(presets, stage.contactBurstKind); addPresetId(presets, stage.contactVfx3d?.presetId)
  addPresetId(presets, stage.onHitBurstKind); addPresetId(presets, stage.onHitVfx3d?.presetId)
  addPresetId(presets, stage.channelSpec?.spinVfxPresetId)
  addPresetId(presets, stage.groundZoneSpec?.zoneVisualId); addPresetId(presets, stage.groundZoneSpec?.tickBurstKind)
  addPresetId(presets, stage.repeatHitSpec?.perHitBurstKind); addPresetIds(presets, stage.repeatHitSpec?.perHitBurstKinds)
  addPresetId(presets, stage.repeatHitSpec?.perHitVfx3d?.presetId)
  for (const hitVfx of stage.repeatHitSpec?.perHitVfx3ds ?? []) addPresetId(presets, hitVfx.presetId)
  collectRadialPresets(stage.projectileSpec?.radialEmitterSpec, presets)
  const sec = stage.secondaryProjectileSpec
  if (sec) {
    addPresetId(presets, sec.burstKind); addPresetId(presets, sec.vfx3d?.presetId)
    addPresetId(presets, sec.onHitBurstKind); addPresetId(presets, sec.onHitVfx3d?.presetId)
    collectRadialPresets(sec.projectileSpec?.radialEmitterSpec, presets)
  }
  collectStageBarrageAndBeamPresets(stage, presets)
  for (const variant of stage.variantSpecs ?? []) {
    addPresetId(presets, variant.vfx?.vfx3d?.presetId); addPresetId(presets, variant.vfx?.burstKind)
  }
}

export function resolveEquippedSkillPreloadPresets(
  skillIds: readonly (string | null | undefined)[],
): string[] {
  const presets = new Set<string>()
  for (const skillId of skillIds) {
    const spec = skillId ? V34_MARTIAL_SKILL_SPECS_BY_ID.get(skillId) : undefined
    if (!spec) continue
    for (const stage of spec.stages) collectStagePresets(stage, presets)
    const effects = spec.effects
    addPresetId(presets, effects?.targetStackDetonation?.vfxBurstKind)
    addPresetId(presets, effects?.targetStackDetonation?.vfx3d?.presetId)
    addPresetId(presets, effects?.targetStackDetonation?.perStackVfx3d?.presetId)
    addPresetId(presets, effects?.castHitCompletion?.vfxBurstKind)
    addPresetId(presets, effects?.castHitCompletion?.vfx3d?.presetId)
    addPresetId(presets, spec.everyNthCastClimax?.presetId)
    addPresetId(presets, spec.everyNthCastClimax?.vfx3d?.presetId)
    addPresetId(presets, spec.everyNthCastClimax?.onHitPresetId)
    addPresetId(presets, spec.everyNthCastClimax?.onHitVfx3d?.presetId)
    addPresetId(presets, spec.finalRepeatPulseClimax?.presetId)
    addPresetId(presets, spec.finalRepeatPulseClimax?.vfx3d?.presetId)
    addPresetId(presets, spec.aerialStepSpec?.cloudPadPresetId)
  }
  return Array.from(presets)
}
