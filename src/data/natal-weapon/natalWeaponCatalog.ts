// Static catalog for M4 4-Stage Natal Weapon progression, 5 Grades,
// and 13 Wuxia-aligned Ming Ji inscriptions (zero Xianxia talisman/formation terms).

import type {
  MingJiCategory,
  MingJiCharacterId,
  MingJiInscriptionDef,
  NatalWeaponArchetypeDef,
  NatalWeaponGrade,
  NatalWeaponGradeSpec,
  NatalWeaponStageSpec,
  NatalWeaponType,
} from '../../core/contracts/natalWeapon'
import type { StatKey, StatModifier } from '../../core/contracts/stats'

export const NATAL_WEAPON_ARCHETYPES: Readonly<Record<NatalWeaponType, NatalWeaponArchetypeDef>> = {
  sword: {
    weaponType: 'sword',
    nameKey: 'natalWeapon.types.sword.name',
    descriptionKey: 'natalWeapon.types.sword.desc',
    biasStat: 'accuracyRating',
  },
  blade: {
    weaponType: 'blade',
    nameKey: 'natalWeapon.types.blade.name',
    descriptionKey: 'natalWeapon.types.blade.desc',
    biasStat: 'might',
  },
  gauntlet: {
    weaponType: 'gauntlet',
    nameKey: 'natalWeapon.types.gauntlet.name',
    descriptionKey: 'natalWeapon.types.gauntlet.desc',
    biasStat: 'wardMax',
  },
  staff: {
    weaponType: 'staff',
    nameKey: 'natalWeapon.types.staff.name',
    descriptionKey: 'natalWeapon.types.staff.desc',
    biasStat: 'defense',
  },
  seal: {
    weaponType: 'seal',
    nameKey: 'natalWeapon.types.seal.name',
    descriptionKey: 'natalWeapon.types.seal.desc',
    biasStat: 'ailmentPotencyRating',
  },
}

export const NATAL_WEAPON_STAGES: readonly NatalWeaponStageSpec[] = [
  {
    stage: 1,
    nameKey: 'natalWeapon.stages.1.name',
    minRealmId: 'postnatal',
    minLevel: 1,
    materialCosts: {},
    unlocksLethalGuard: false,
    unlocksFollowVisual: false,
    unlocksSpiritStrike: false,
    mingJiPreviewFraction: 0,
  },
  {
    stage: 2,
    nameKey: 'natalWeapon.stages.2.name',
    minRealmId: 'innate',
    minLevel: 3,
    materialCosts: { tinh_luyen_thiet: 5 },
    unlocksLethalGuard: false,
    unlocksFollowVisual: false,
    unlocksSpiritStrike: false,
    mingJiPreviewFraction: 0.25,
  },
  {
    stage: 3,
    nameKey: 'natalWeapon.stages.3.name',
    minRealmId: 'grandmaster',
    minLevel: 6,
    materialCosts: { tinh_luyen_thiet: 15, doan_bao_thach: 5 },
    unlocksLethalGuard: true,
    unlocksFollowVisual: true,
    unlocksSpiritStrike: false,
    mingJiPreviewFraction: 1.0,
  },
  {
    stage: 4,
    nameKey: 'natalWeapon.stages.4.name',
    minRealmId: 'great_grandmaster',
    minLevel: 9,
    materialCosts: { doan_bao_thach: 15 },
    unlocksLethalGuard: true,
    unlocksFollowVisual: true,
    unlocksSpiritStrike: true,
    mingJiPreviewFraction: 1.0,
  },
]

export const NATAL_WEAPON_GRADES: Readonly<Record<NatalWeaponGrade, NatalWeaponGradeSpec>> = {
  pham: {
    grade: 'pham',
    nameKey: 'natalWeapon.grades.pham',
    statMultiplier: 1.0,
    upgradeStoneId: 'doan_bao_thach',
    upgradeStoneCost: 10,
  },
  linh: {
    grade: 'linh',
    nameKey: 'natalWeapon.grades.linh',
    statMultiplier: 1.15,
    upgradeStoneId: 'doan_bao_thach',
    upgradeStoneCost: 25,
  },
  dia: {
    grade: 'dia',
    nameKey: 'natalWeapon.grades.dia',
    statMultiplier: 1.3,
    upgradeStoneId: 'doan_bao_thach',
    upgradeStoneCost: 60,
  },
  thien: {
    grade: 'thien',
    nameKey: 'natalWeapon.grades.thien',
    statMultiplier: 1.45,
    upgradeStoneId: 'doan_bao_thach',
    upgradeStoneCost: 150,
  },
  tien: {
    grade: 'tien',
    nameKey: 'natalWeapon.grades.tien',
    statMultiplier: 1.6,
    upgradeStoneId: 'doan_bao_thach',
    upgradeStoneCost: null,
  },
}

// Cumulative EXP thresholds to reach level 1..12.
export const NATAL_WEAPON_LEVEL_EXP_TABLE: readonly number[] = [
  0,
  100,
  260,
  500,
  840,
  1_300,
  1_900,
  2_660,
  3_600,
  4_760,
  6_160,
  7_840,
]

function makeMingJiMod(
  characterId: MingJiCharacterId,
  stat: StatKey,
  value: { readonly flat?: number; readonly percent?: number },
  suffix: string,
): StatModifier {
  return {
    id: `mingji_${characterId}_${suffix}`,
    sourceId: `mingji_${characterId}`,
    sourceType: 'natal_weapon',
    stat,
    ...(value.flat !== undefined ? { flat: value.flat } : {}),
    ...(value.percent !== undefined ? { percent: value.percent } : {}),
  }
}

function makeInscription(
  characterId: MingJiCharacterId,
  glyph: string,
  category: MingJiCategory,
  modifiers: readonly StatModifier[],
): MingJiInscriptionDef {
  return {
    characterId,
    glyph,
    category,
    nameKey: `mingJi.characters.${characterId}.name`,
    descriptionKey: `mingJi.characters.${characterId}.desc`,
    statModifiers: modifiers,
  }
}

export const MING_JI_INSCRIPTIONS: Readonly<Record<MingJiCharacterId, MingJiInscriptionDef>> = {
  chien: makeInscription('chien', 'Chien', 'combat', [
    makeMingJiMod('chien', 'might', { flat: 85 }, 'might'),
    makeMingJiMod('chien', 'critRating', { flat: 90 }, 'crit'),
  ]),
  kiem: makeInscription('kiem', 'Kiem', 'combat', [
    makeMingJiMod('kiem', 'accuracyRating', { flat: 100 }, 'acc'),
    makeMingJiMod('kiem', 'criticalDamage', { flat: 0.2 }, 'cdmg'),
  ]),
  the: makeInscription('the', 'The', 'combat', [
    makeMingJiMod('the', 'maxHp', { flat: 550 }, 'hp'),
    makeMingJiMod('the', 'armorRating', { flat: 95 }, 'armor'),
  ]),
  tam: makeInscription('tam', 'Tam', 'combat', [
    makeMingJiMod('tam', 'wardMax', { flat: 280 }, 'ward'),
    makeMingJiMod('tam', 'ailmentResistRating', { flat: 85 }, 'res'),
  ]),
  tinh: makeInscription('tinh', 'Tinh', 'combat', [
    makeMingJiMod('tinh', 'reactionEffectPercent', { flat: 0.14 }, 'rx'),
    makeMingJiMod('tinh', 'ailmentPotencyRating', { flat: 85 }, 'pot'),
  ]),
  khi: makeInscription('khi', 'Khi', 'profession', [
    makeMingJiMod('khi', 'chanceToIgnoreResistance', { flat: 0.08 }, 'apen'),
    makeMingJiMod('khi', 'might', { flat: 65 }, 'might'),
  ]),
  khoang: makeInscription('khoang', 'Khoang', 'profession', [
    makeMingJiMod('khoang', 'defense', { flat: 55 }, 'def'),
    makeMingJiMod('khoang', 'wardMax', { flat: 180 }, 'ward'),
  ]),
  lam: makeInscription('lam', 'Lam', 'profession', [
    makeMingJiMod('lam', 'hpRegenPerSecond', { flat: 18 }, 'hpreg'),
    makeMingJiMod('lam', 'maxHp', { flat: 420 }, 'hp'),
  ]),
  thao: makeInscription('thao', 'Thao', 'profession', [
    makeMingJiMod('thao', 'healingEffectivenessPercent', { flat: 0.14 }, 'heal'),
    makeMingJiMod('thao', 'dotResistancePercent', { flat: 0.12 }, 'dot'),
  ]),
  dan: makeInscription('dan', 'Dan', 'profession', [
    makeMingJiMod('dan', 'mpRegenPerSecond', { flat: 10 }, 'mpreg'),
    makeMingJiMod('dan', 'maxMp', { flat: 160 }, 'mp'),
  ]),
  tuu: makeInscription('tuu', 'Tuu', 'profession', [
    makeMingJiMod('tuu', 'cooldownReductionPercent', { flat: 0.08 }, 'cdr'),
    makeMingJiMod('tuu', 'leechPercent', { flat: 0.03 }, 'leech'),
  ]),
  tieu: makeInscription('tieu', 'Tieu', 'jianghu', [
    makeMingJiMod('tieu', 'moveSpeedMultiplier', { flat: 0.1 }, 'spd'),
    makeMingJiMod('tieu', 'evasionRating', { flat: 85 }, 'eva'),
  ]),
  hiep: makeInscription('hiep', 'Hiep', 'jianghu', [
    makeMingJiMod('hiep', 'finalDamagePercent', { flat: 0.08 }, 'fdmg'),
    makeMingJiMod('hiep', 'finalDamageReductionPercent', { flat: 0.06 }, 'fdr'),
  ]),
}
