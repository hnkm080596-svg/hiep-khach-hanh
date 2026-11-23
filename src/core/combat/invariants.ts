// Pure combat-domain invariants checking vitals bounds, alive consistency, and hit outcome conservation.

import type { CombatEntity, CombatHitOutcome } from '../contracts/combat'

export function assertCombatEntityVitalsInvariants(entity: CombatEntity): void {
  if (!Number.isFinite(entity.currentHp) || entity.currentHp < 0 || entity.currentHp > entity.maxHp) {
    throw new Error(
      `Vitals HP invariant violated for '${entity.id}': hp=${entity.currentHp}/${entity.maxHp}`,
    )
  }
  if (!Number.isFinite(entity.currentMp) || entity.currentMp < 0 || entity.currentMp > entity.maxMp) {
    throw new Error(
      `Vitals MP invariant violated for '${entity.id}': mp=${entity.currentMp}/${entity.maxMp}`,
    )
  }
  if (!Number.isFinite(entity.currentWard) || entity.currentWard < 0) {
    throw new Error(`Vitals Ward invariant violated for '${entity.id}': ward=${entity.currentWard}`)
  }
  if (
    !Number.isFinite(entity.currentEarthArmor) ||
    entity.currentEarthArmor < 0 ||
    entity.currentEarthArmor > entity.maxEarthArmor
  ) {
    throw new Error(
      `Vitals EarthArmor invariant violated for '${entity.id}': ${entity.currentEarthArmor}/${entity.maxEarthArmor}`,
    )
  }
  if (entity.undefeatable && (!entity.alive || entity.currentHp < 1)) {
    throw new Error(`Undefeatable entity '${entity.id}' must stay alive with hp >= 1`)
  }
  if (!entity.undefeatable && entity.alive !== entity.currentHp > 0) {
    throw new Error(
      `Alive flag invariant violated for '${entity.id}': alive=${entity.alive}, hp=${entity.currentHp}`,
    )
  }
}

export function assertCombatHitOutcomeInvariants(outcome: CombatHitOutcome): void {
  if (outcome.outcome === 'miss') {
    if (outcome.finalDamage !== 0 || outcome.hpDamage !== 0 || outcome.evadeLayer === 'none') {
      throw new Error(`Miss hit outcome invariant violated: ${JSON.stringify(outcome)}`)
    }
    return
  }

  if (outcome.finalDamage < 1 || outcome.hpDamage < 0 || outcome.hpDamage > outcome.finalDamage) {
    throw new Error(`Landed hit damage bounds violated: ${JSON.stringify(outcome)}`)
  }

  const totalAccounted =
    outcome.earthArmorAbsorbed +
    outcome.wardAbsorbed +
    outcome.manaShieldAbsorbed +
    outcome.hpDamage
  if (totalAccounted > outcome.finalDamage + 1e-6) {
    throw new Error(
      `Absorb conservation violated: accounted=${totalAccounted} > final=${outcome.finalDamage}`,
    )
  }
}
