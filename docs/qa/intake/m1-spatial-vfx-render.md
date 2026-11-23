# Intake: m1-spatial-vfx-render

## 1. Source & Scope
- `E:\tutienidle\game\src\{core/world-combat,presentation/vfx-spatial}` (`1178f7cdd`) -> `src/{core/world-combat,presentation/vfx-spatial,game/world}/**` | Bible: `04,08,10,18`

## 2. Baseline Characterization
- `{spatialVfxEngine25D,vfxSpatial}.test.ts`: 0.62 projection, billboards, curves, Phaser 4 quad.

## 3. Quarantine
- `intake:check` (`world-combat` 11, `vfx-spatial` 36, `game/world` 8) clean; `WORLD_25D_GROUND_Y_RATIO`; `check:deps` clean.

## 4. Size & Complexity
- Max `<=399` LOC, cognitive `<=25`, ASCII.

## 5. Verification
- `{WorldCombatRuntime,spatialVfxEngine25D,m1CombatSoak}.test.ts` PASS | Lenses: `runtime-wiring`, `ownership`, `lifecycle-time`, `presentation-boundary`, `extensibility-intake`.
