# Intake: m1-reaction-core

## 1. Source & Scope
- `E:\tutienidle\game\src\core\reaction`, `src\data\reaction` (`1178f7cdd`) -> `src/core/reaction/*.ts` (9), `src/data/reaction/ReactionDefinitions.ts` | Bible: `08,10`

## 2. Baseline Characterization
- `{ReactionPayoff.*,RealtimeReactionAdapter,ReactionFieldSystem,ReactionTriggerGate}.test.ts`: 10 sinh/khac, `hitGroupId` cap 1, lotus guard.

## 3. Quarantine
- `intake:check` 9 files clean; `check:deps` clean; 10 reactions unlocked cleanly.

## 4. Size & Complexity
- Max 356 LOC, cognitive `<=25`, ASCII.

## 5. Verification
- `{RealtimeReactionAdapter,combatAndReactionProperties}.test.ts` PASS | Lenses: `ownership`, `domain-economy`, `extensibility-intake`.
