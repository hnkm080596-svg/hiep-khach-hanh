# Intake: m1-combat-core

## 1. Source & Scope
- `E:\tutienidle\game\src\core\combat` (`1178f7cdd`) -> `src/core/combat/*.ts` (6) | Bible: `10`

## 2. Baseline Characterization
- `{Accuracy,Armor,EntityVitalsSystem,LeechLimiter,RealmPressure,CombatSystem.*}.test.ts`: 2-layer evade, EarthArmor->Ward->ManaShield->HP, `>=1` HP dummy, `K_zone` armor.

## 3. Quarantine
- `intake:check` 6 files clean; `check:deps` clean; TurnBattle/Armor-table cut; 0 `as any`/stubs.

## 4. Size & Complexity
- Max 399 LOC, cognitive `<=25`, ASCII.

## 5. Verification
- `{CombatHitPipeline,combatAndReactionProperties,vitalsWriteAuthority}.test.ts` PASS | Lenses: `ownership`, `domain-economy`, `extensibility-intake`.
