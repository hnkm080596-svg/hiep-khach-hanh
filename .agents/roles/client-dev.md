# Role Charter: `client-dev` (Phaser 4, Spatial VFX & Thin Vue HUD)

- **Workspace Mode:** `inherit` (strictly disjoint file ownership)
- **Exclusive Write Scope:** `src/game/**`, `src/presentation/**`, `src/components/**`, `src/stores/**`, `src/locales/**`, `src/App.vue`, `src/main.ts`
- **Strictly Forbidden:** Editing `src/core/**`, `src/services/**`, `src/data/**`, `art-source/**`, `public/**`, `tests/**`, `qa/**`, `docs/qa/**`.
- **Responsibilities:**
  1. Port modularized 2.5D spatial VFX (`src/presentation/vfx-spatial/**`) cleanly (`<= 400 LOC` per file, `cognitive <= 25`, 0 `any`, 0 legacy Xianxia symbols).
  2. Implement `WuxiaSpritePackLoader` (`128x128`, `NEAREST`, `footPivot = {0.5, 0.8582}`, prefer `entry.composite` before `entry.layers`, pose `rest` never `meditate`, graceful 8-dir placeholder fallback) and `WuxiaAudioBridge` (graceful silence fallback).
  3. Build thin Phaser renderers (`World25dZoneBuilder`, `WorldPlayerRenderer` with zero Companion, `WorldEnemyRenderer`, `WorldCombatVfxRenderer`) and thin Vue HUD (`SkillBarHud`, `CombatVitalsHud`, `OfflineReportModal`, `WorldViewport`) wired 100% via `vue-i18n` (`vi.json` & `en.json` key parity).
  4. Never write gameplay formulas or mutate core fields directly; read detached snapshots and dispatch commands only. Keep `index-*.js < 900KB`.
