# Ky Ban (15x15 Caro / Gomoku) Effects Audit Note — `HiepKhachHanh` vs `tutienidle`

> **Status:** **READ-ONLY AUDIT NOTE ONLY** (`"Chua sua ngay, note thoi"`). Zero runtime code or asset edits were performed on `KyBanCaroModal.vue` or any homestead module. Baseline tests `KyBanGomokuEngine.test.ts` + `HomesteadMinigameModals.test.ts` verified passing (`9/9`). `E:\tutienidle` remains strictly READ-ONLY quarantine.

## 1. Root Cause Summary

- `src/components/world/homestead/KyBanCaroModal.vue` (`408` LOC) was implemented as a minimal dark-panel (`WuxiaPanel variant="dark"`, `640px`) flat `450x450px` wood-gradient grid.
- None of `E:\tutienidle`'s Gomoku Mặc Họa FX stack (`GomokuTrainingArena.vue` `643` LOC + `NguCanTrainingModal.vue` `1,201` LOC + `rail-panel-layout.css`) was ported.
- `art_ky_nghe` in `src/core/homestead/DuTienDaoIslandCatalog.ts:135-145` opens `IslandStationModal.vue` -> `KyBanCaroModal.vue` directly; there are zero 3D chessboard effects in `src/game/`.

---

## 2. Missing / Degraded Visual, FX, & Interaction Inventory

| # | Element / Effect | `tutienidle` Specification | `HiepKhachHanh` Current State |
|---|---|---|---|
| **1** | **Parchment Chrome + 9-Slice Card + Mặc Họa Backdrop** | `WuxiaPanel` parchment (`shared-paper-page-v1.png`), stage card `character-card-nine-slice-v2.png` (`border-image-slice: 160`, `15px`), ink-wash backdrop `scene-bg.png` (`#ece2c9`, `1376x768`, Top-left pine + faint center Taiji + red chop seal, zero Xianxia text). | Dark `WuxiaPanel` + flat CSS wood gradient (`450x450px`). Note: HKH `WuxiaPanel variant="paper"` already ships `shared-paper-page-v1.png` + double gold border + `UTM OngDoGia` title. |
| **2** | **Left/Right Painted Bowl Active-Turn Halos** | Black bowl (`6.5%, 50%`) & White bowl (`93.5%, 50%`) with golden halo (`border: 1.5px solid rgba(180,136,56,0.75)` + outer/inner glow), `opacity 0->1`, `scale 1->1.04`, `260ms`. HKH's 2-phase `turn: 'player' | 'ai'` can light White's bowl on AI turn too. | Small header pills `.ky-player-badge` only. |
| **3** | **3D `perspective: 760px` Stage, Grid, Star Dots & Jade Stones** | `perspective: 760px`; `0.5px` ink cell grid (`rgba(52,37,20,0.46)`); gold cell hover; `.star-cell::before` (`5x5px`, stays visible under flying stone); warm white-jade gradient (`#ffffff -> #f3efe4 -> #c7bea8`); vermilion inset border (`#9e2218`) on last move. | Flat 2D stage (`0` perspective); Go intersection lines; `<span v-if="piece === 0">` star dot vanishes mid-flight; mint-greenish white stones (`#eef5ec -> #b8c9bc`) clashing with paper; gold stone ring. |
| **4** | **3D Airborne Stone Flight (`320ms`)** | Grid stone hidden (`.stone.is-awaiting-drop { opacity: 0 }`) until impact. Black launches from `(-10.1%, 50%)`, White from `(+110.1%, 50%)`. Three GPU-composited animations: `.flying-stone-mover` (`dx/dy*15% -> 0`), `.flying-stone-3d` (`preserve-3d`, apex `-42px`, `scale 1.98` @ 52%, `rotateX(+-360deg)`, `+1px` squash @ 95%), `.flying-stone-shadow`, plus `.flying-stone-disc` golden rim. | Stones appear instantaneously; zero flight, flip, arc, squash, or drop shadow. |
| **5** | **Dual Kình Khí Shockwave Rings (`540ms` TTL)** | Outer solid ring (`34x34px`, `scale .3->2.75`, `480ms`) + inner dashed ring (`24x24px`, `scale .22->1.85`, `420ms`); Black = gold/ivory, White = ice-cyan. | Missing. |
| **6** | **8-Directional Wind Streaks** | 8 radial pills every `45deg` shooting `6px -> 42px` over `420ms`. | Missing. |
| **7** | **10-Particle Parchment Dust Puffs** | 10 dust motes (`36deg +- 8deg`, dist `24/31/38px`, size `5/7/9px`, `scale .6->1.85`, `500ms`). | Missing. |
| **8** | **Directional Board Shake (`200ms`)** | `.is-shaking-black` (`-2.5px, +3.5px, -0.35deg`) / `.is-shaking-white` (`+2.5px, +3.2px, +0.35deg`), resets after `210ms`. Fires on landing AND `+920ms` win climax. | Missing. |
| **9** | **5-in-a-Row Staggered Constellation** | Starts `+50ms` after final winning stone lands; `--win-delay: (rank-1) * 220ms` (`0..880ms`); `stone-win-ignite` (`380ms` overshoot `1->1.22->1.12` + gold glow) + pulsing `.stone-win-halo` (`1.1s infinite`). | Static `box-shadow` highlight only; zero cascade/scale/halo/climax shake. |
| **10** | **40-Mote Constellation Stardust Burst** | `5 x 8 = 40` white-gold motes (`3.5/5/6.5px`, `45deg` radial + `s*18deg` twist, `delay = s*220 + 180 + (i%3)*20`, `540ms`). | Missing. |
| **11** | **Calligraphy Intro Countdown (`3 -> 2 -> 1 -> Khai!`)** | `'UTM OngDoGia'` `108px` `#1d130b` (`3/2/1`) & `#8f1d14` `92px` (`Khai!`) over radial ink wash (`300ms` pop). Optional (HKH Kỳ Bàn has no countdown clock). | Missing. |
| **12** | **Delayed Calligraphy Outcome Brush-Wipe (`Thắng` / `Thất Bại`)** | Waits for flight + 5-stone cascade, then reveals `victory-title-v1.png` (`1152x384`) / `defeat-title-v1.png` (`1408x469`) over `1100ms` via `106deg` feathered mask wipe + expanding rule + radial halo + reward pill. | Instant `.ky-result-box`, zero art/wipe/delay. |
| **13** | **Flight Input Lock & Landed-Synced Last-Move Marker** | Blocks grid clicks while `activeFlights.length > 0`; updates last-move highlight on landing. | Allows instant click; marker jumps before landing. |
| **14** | **225-Cell Render Optimization** | `v-memo` + `contain: style` on every board cell. | Not used. |
| **15** | **Modal A11y (`Escape`, ARIA, Focus Restore, Reduced Motion)** | `role="dialog" aria-modal="true"`, restore opener focus, rich cell `aria-label`, `Escape` close, reduced motion bypass. | Missing `Escape` hook, ARIA dialog, focus restore, reduced-motion check. |
| **16** | **Arrow-Key Board Navigation** | `tutienidle` wraps row edges. | HKH `KyBanCaroModal.vue:83-98` clamps properly — **KEEP HKH**. |
| **17** | **Audio / SFX (Verified)** | **Zero Gomoku audio in `tutienidle`** (`GomokuTrainingArena.vue`, `NguCanTrainingModal.vue`, `AudioCueManifest.ts`). | Also zero audio (`CamDaiMinigameModal.vue:80-100` uses WebAudio synth). Optional polish only. |

---

## 3. Critical Porting Pitfalls & Verified Fixes (For Future Implementation)

1. **Outcome Delay Timing (DO NOT use `1950ms` for HKH AI Win):**
   - `tutienidle` spawned Black & White stones on the same tick (`aiStartOffset = 420`), needing `1950ms` when AI won.
   - HKH `KyBanCaroModal.vue:75-80` **already delays `420ms`** before calling `session.playAiTurn()`, so AI's stone launches immediately when `status === 'ai_won'`.
   - Use **`1550ms` for BOTH `player_won` and `ai_won`** when `aiDelayMs > 0` (`320ms` flight + `50ms` beat + `880ms` cascade + `300ms` settle), and `0ms` for `draw`, `conceded`, `aiDelayMs <= 0`, or `prefersReducedMotion()`.
2. **Feathered Brush-Wipe CSS Mask (DO NOT animate `mask-image`):**
   - `mask-image` is discrete in CSS Masking L1 and snaps at 50%.
   - Keep `mask-image: linear-gradient(106deg, #000 0%, #000 45%, rgba(0,0,0,0.65) 50%, transparent 55%)` static with `mask-size: 260% 100%; mask-repeat: no-repeat` and animate **`mask-position: 100% 0 -> 0% 0`** + `transform` (pure CSS, zero timers, zero `Date.now()` per `presentationAuthorityBoundary.test.ts`).
3. **Viewport Transform Sizing (`SceneDesignCanvas`):**
   - `KyBanCaroModal` renders inside `<SceneDesignCanvas overlay fill-viewport :respect-user-scale="true">` (`1440x810` logical stage scaled by CSS `transform`), where `vw`/`vh` still resolve to physical screen pixels and clip at `userScale = 1.25`.
   - Use **`%` dimensions** like `IslandStationModal.vue` (`width: min(1065px, 94%); max-height: 92%`) — never `vw`/`vh`.
4. **Capture-Phase `Escape` Isolation:**
   - `WorldViewport.vue:337` closes `activeIslandStationSpotId` on bubble-phase `Escape`, which would destroy `KyBanCaroModal` mid-claim and forfeit unclaimed rewards!
   - Copy `CamDaiMinigameModal.vue:165-170`: bind `window.addEventListener('keydown', ..., { capture: true })`, call `event.preventDefault(); event.stopImmediatePropagation()`, and close **only** when `isPlaying`.
5. **Fix `tutienidle` CSS & State Bugs During Port:**
   - **Flying stone centering bug:** `.flying-stone-actor` in `tutienidle` used `margin-top: -3.333%` (which CSS resolves vs parent *width*, shifting every flying stone `~12px` high). Replace with **`transform: translate(-50%, -50%)`**.
   - **Responsive stone & bowl sizing:** Preserve `aspect-ratio: 1376 / 768` on `.ky-arena-backdrop` and size `.stone`, `.flying-stone-3d`, `.flying-stone-disc`, and `.flying-stone-shadow` proportionally (`height: 78%; aspect-ratio: 1`) instead of fixed `20px`/`18px`.
   - **`visualLastMove` & reset hygiene:** Track `lastLandedMove` explicitly in landing callbacks (fixing `tutienidle`'s dead-code `find()`), reset `boardShakeStone = 0` with an unmount sequence guard, and flush flights immediately on `concede()`.
   - **Reduced motion coverage:** Short-circuit all flight/impact/constellation timers when `prefersReducedMotion()` (`src/presentation/motionPreference.ts`) is true, and cover ALL FX classes under both `@media (prefers-reduced-motion: reduce)` and `html[data-reduced-motion='true']`.
6. **Clean Asset Porting (`public/assets/ui/wuxia-ui/homestead/`):**
   - `E:\tutienidle\game\public\assets\training\gomoku\scene-bg.png` (`687,795 B`) has **JPEG JFIF (`FF D8 FF`)** magic bytes despite `.png` extension -> copy honestly as **`ky-ban-scene-bg.jpg`** (`~688 KB`, zero PNG bloat).
   - Port true RGBA PNG calligraphy titles as **`ky-ban-victory-title.png`** (`1152x384`) and **`ky-ban-defeat-title.png`** (`1408x469`).
   - Reuse HKH's existing `shared-paper-page-v1.png`, `character-card-nine-slice-v2.png`, `UTM-Ong-Do-Gia-Regular.ttf`, and `WuxiaActionButton`.
7. **File Split, Core Ownership & Test Contracts:**
   - Split cleanly into `KyBanCaroModal.vue` (`~300` LOC), `KyBanGomokuStage.vue` (`~320` LOC), and `kyBanGomokuFx.css` (`~110` LOC) — staying well below `qa:check`'s `400` LOC warning threshold, with `ky-ban-*` keyframes and `<= 25` cognitive complexity.
   - Read `props.snapshot.winningLine` directly from `KyBanGomokuEngine.ts` (avoiding `tutienidle`'s duplicated `findWinningLine` `cog = 26`).
   - Preserve all existing `data-testid` / class contracts (`HomesteadMinigameModals.test.ts:377-521`), and bypass flight timers cleanly when `aiDelayMs <= 0` so unit tests remain synchronous.

---

## 4. Open UX Decisions Before Future Port

1. Include optional `3 -> 2 -> 1 -> Khai!` intro countdown or start immediately?
2. Switch grid style 1:1 to `tutienidle` bordered cells + vermilion last-move inset (`#9e2218`, keeping `data-testid="ky-ban-last-move"`) vs Go intersection lines?
3. Draw (`"Hòa Cục"`) & Concede (`"Thu Cờ"`) outcome presentation (`UTM OngDoGia` calligraphy vs immediate reward card on concede)?
4. Keep 1:1 silence parity with `tutienidle`, or add optional WebAudio wooden stone-clack & win chime?
