# Project Constitution (`Hiệp Khách Hành`)

- **Project:** Hiệp Khách Hành — Wuxia 2.5D Realtime Idle/Action RPG
- **Single Source of Truth:** `docs/design/wuxia-reboot/` (`README.md` + 27 design documents)
- **Reference Quarantine:** `E:\tutienidle` is STRICTLY READ-ONLY. Never modify files in `E:\tutienidle`. Any selectively harvested module must pass quarantine with 0 legacy Xianxia dependencies, 1-way architecture compliance, and unit tests.
- **QA Gates:** Enforced via `npm run verify`, `npm run qa:check`, `npm run qa:self-test`, `npm run test:e2e`, and `docs/qa/lenses.md` (see Section 4).

## 1. Eight Invariant Architectural Laws

1. **One Rule, One Owner; One Mutable State, One Authority:** Never create a God `GameManager` or God Pinia store. Each domain owns its state, business rules, lifecycle, and save slice validator. Orchestrators sequence only.
2. **Strict Unidirectional Dependency Flow:** `core/foundation -> domain primitives -> domain systems -> orchestration -> presentation`. `src/core/**` has zero Vue, Pinia, or Phaser imports and runs headless in Vitest. Enforced by `.dependency-cruiser.cjs` and `tests/architecture/`.
3. **Hard Separation of Clock / Gameplay / Presentation:** Clock (`TimeAuthority` / `GameClock`) owns time; Gameplay (`src/core/**`) owns rules and resolved outcomes; Phaser/Vue (`src/game/`, `src/components/`) only render, dispatch commands, and pace acks. Presentation failure never mutates gameplay state.
4. **Clean Save `v1` & Strict Restore Order:**
   - Domain-sliced validators in `src/services/save/slices/` matching SQL `v1`.
   - Mandatory load sequence: `restore_slices -> reset_runtime -> settle_offline` (`DEFAULT_MAX_OFFLINE_SECONDS = 8 * 3600`, kept strictly separate from `MAX_BACKGROUND_TAB_STEP_SECONDS`).
   - `ClaimResourcePool` uses `24 * 3600` (`24h`) refill; Five Base Stats (`Ngu Can`) support decimals in `10..10,000` (`x10` scale).
5. **Wuxia-Native Combat & Progression:**
   - Linear Flat `x10` + unified Hyperbolic Rating `Cap * Rating / (Rating + K_zone)` with exponential `K_zone` (`x10` per zone tier); no quadratic `attunement` scaling, no boss/dungeon `equipmentRolls`.
   - 3 Heart Method slots (`Cultivation`, `Combat`, `Profession`); `NodeSystem` wires directly to 2.5D combat executors and UI; shared Passive Pool binds by Passive ID + Tag, never slot index.
6. **Martial Sect Isolation (`MartialSectKit` — Rule A13):**
   - Core gameplay has **0** `if (sectId === ...)` branches. Each sect lives in `src/core/sect/modules/<sect>/`, registers through `MartialSectRegistry`, and provides its own `validatePersistedState`.
   - `MartialSectKit` exposes 8 narrow ports (`combatGaugeHook`, `elementChannelHook`, `passiveWeightHook`, `merchantPriceHook`, `pkComplianceHook`, `offlineSettlementHook`, `professionSynergyHook`, `marketIntelHook`).
   - Enforced by `tests/architecture/martialSectIsolation.test.ts` and `.dependency-cruiser.cjs`.
7. **Local Core vs Online Infrastructure (`VPS + Supabase`):** Multiplayer, Consignment Market (`10%` tax), Outfit Gacha RPC, Co-op, and Escort PvP sit behind typed core ports with headless local mocks.
8. **Code & UI Discipline:**
   - Plain ASCII English comments in all `.ts`, `.vue`, `.js`, `.mjs`, `.cjs` files.
   - 100% Vietnamese UI text via `vue-i18n` (`src/locales/vi.json` & `en.json`), guarded by `i18nKeyParity.test.ts`.
   - Strict `no-explicit-any` error in `src/core/**`; entry bundle `index-*.js < 900KB` with Phaser split into a dedicated chunk.

## 2. Canonical Realm IDs (Greenfield Save `v1`)

| Order | Canonical ID (Code & DB) | Vietnamese Display (`vi.json`) | Live Status |
|---:|---|---|---|
| 1 | `postnatal` | Hậu Thiên | Live |
| 2 | `innate` | Tiên Thiên | Live |
| 3 | `grandmaster` | Tông Sư | Live |
| 4 | `great_grandmaster` | Đại Tông Sư | Live |
| 5 | `martial_sovereign` | Võ Tông | Dormant |
| 6 | `martial_monarch` | Võ Vương | Dormant |

## 3. Art-Code Level B Sprite Pack Contract

- Drop-in location: `art-source/wuxia-sprite-packs/<packId>/manifest.json` (`schemaVersion: "1.0.0-wuxia-sprite"`).
- Frame spec: Legacy `128x128` horizontal PNG strip (`NEAREST`) or approved HiDPI `256x256` (`displayScale: 0.5`, `LINEAR`, `24-30 fps`, WebGL-safe grid `<= 4096px`), `footPivot = { x: 0.5, y: 0.8582 }`, 8 directions (`south`, `south-east`, `east`, `north-east`, `north`, `north-west`, `west`, `south-west`).
- Layer priority: **Always prefer `entry.composite`** (contains the 1px sel-out outline); fall back to stacking `entry.layers` (`body`, `head`, `weapon`) only when `composite` is absent.
- Pose naming: Always use **`rest`** for sitting/recuperating (NEVER `meditate`). Standard pose set: `idle`, `walk`, `run`, `attack`, `hurt`, `die`, `rest`.
- Mount (`mount`, equipment slot #7): No horse-riding sprite animation; player continues running on foot with `moveSpeed` bonus and optional Qinggong dust/wind VFX.

## 4. QA System & Verification Gates

- **Focus (70/30):** 70% blind-spot design/runtime bugs (tick wiring, ownership, lifecycle/offline order, detached save, economy bounds, presentation boundary, extensibility) and 30% boundary/server integrity (`zod`, secret hygiene, Phase 4+ server authority). Honest output only; no ledgers, certificates, or lint baselines.
- **Commands:**
  - `npm run verify`: type-check, 0-warning ESLint, depcruise, knip, `qa:check`, `qa:self-test`, Vitest, Vite build + bundle-split (`index-*.js < 900KB`).
  - `npm run test:e2e`: Playwright smoke verifying app boot and live tick progression (with pause-tick canary).
  - `npm run qa:check` / `npm run qa:self-test`: lens-map coverage, core rules, file size/complexity (`warn 400 / fail 700 LOC`, `cognitive <= 25`), `defects.jsonl`, and QA doc byte budgets (active rules `< 15KB`, intake records `<= 2KB/file`, defect lines `<= 512B`, `AGENTS.md < 8KB`).
  - `npm run qa:lenses -- --files <a,b>`: list triggered review lenses from `docs/qa/lenses.md`.
  - `npm run intake:check -- <path>`: quarantine gate for cherry-picks from `E:\tutienidle`.
  - `npm run qa:hotspots`: advisory git churn & change-coupling report (non-blocking).
- **Gates:** `pre-commit` (local advisory < 15s) | `PR/CI` (**blocking** `verify` + Playwright < 10m) | `nightly` (non-blocking hotspots/audit) | `release` (**blocking** full suite).
- **Review & Intake:** New prod folders MUST map in `qa/lens-map.json` (fail-closed). Sects/major features need pre-code lens review; cherry-picks need `docs/qa/intake/_template.md`.
- **Fix Defect Classes Once:** Log escaped bugs in `docs/qa/defects.jsonl` with `guardAdded` (`type|fitness|invariant|property|regression`) and an existing `testPath`. Repeat classes (`>= 2`) promote to fitness rules.
