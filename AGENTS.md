# Project Constitution (`Hiệp Khách Hành`)

- **Project:** Hiệp Khách Hành — Wuxia 2.5D/3D RPG | **SSOT:** `docs/design/wuxia-reboot/` (35 docs, **v3.4**)
- **Quarantine:** `E:\tutienidle` & external dirs READ-ONLY; ports need 0 Xianxia deps, 1-way flow & tests.
- **QA Gates:** `npm run verify`, `qa:check`, `qa:self-test`, `test:e2e`, `docs/qa/lenses.md` (§4).

## 1. Eight Invariant Architectural Laws

1. **One Rule, One Owner; One State, One Authority:** 0 God store; persist raw L0 stats only. Domains own rules/validators; orchestrators sequence only. Sole vitals writer: `EntityVitalsSystem` (`applySharedGroupDamage`, `surviveLethalHit`).
2. **Unidirectional Flow:** `foundation->primitives->systems->orchestration->presentation`. `src/core/**` has 0 Vue/Pinia/Phaser/Three imports (`.dependency-cruiser.cjs`, `tests/architecture/`).
3. **Clock / Gameplay / Presentation Split:** `TimeAuthority`/`GameClock` owns monotonic UTC (`>`); `src/core/**` owns rules; WS3D (46.0x28.52 px/m) & Vue only render/dispatch.
4. **Clean Save (`SAVE_SCHEMA_VERSION = 3`) & 3 Independent 24h Pools:**
   - 20 slice validators, key `hiep_khach_hanh.save.v1.<userId>`, unload/vis flush, Supabase CAS (1-wallet `player_wallets`). Load: `restore_slices->reset_runtime->settle_offline` (24h offline Chu Thiên at 1/3 speed ANYWHERE w/ Main, Ngộ +0.5%/pt & wine; online Vân Tê Đảo/`safeZoneBounds.ts`).
   - **3 24h Pools (no profession daily count/cooldown gates)** (`Trà Đạo`: -20% fee, <=30%/day): **Hoạt Lực (360)** (6 plots, 0 island lvl; Vườn->Đan/Độc; Tửu 6 wines 60s CD+30m % Chu Thiên, *Rượu Hầu Nhi* +10% AS; Câu 5 `isMeat` fish/Tằm->Forging; `Cầm Đài` 6-lane S/D/F|J/K/L & `Kỳ Bàn` 15x15 Caro: 15 HL->60..90 EXP, 14..24 Mood; 3D Escort 3 routes, 25% dep, Activity Energy only) | **Tinh Lực (240)** (Dưỡng Thành -8 Mood, 0.85x..1.20x) | **Thể Lực (480..840)** (3D Bí Cảnh chests 1x..3x, 0 lost on defeat).
5. **Wuxia-Native Combat, Origins, Manuals & Gear (`v3.4`):**
   - **Zero:** Wu Xing/`VO_MON_SKILL_BY_SLOT`, Natal Weapon, Độ Kiếp/VTB, `equipmentRolls`, Dã Cẩu, Durability, Breakthrough/`BreakthroughFxLayer`, `EXCHANGE_PIANXIANG`. **13 Minh Ký**: silent (`neiLi>=80/150`). **Organic Growth (Phương Án 2):** 0 `60/120/200` walls, 0 `MAX_*_BY_REALM`; drills `/(1+(cur/12)^2.6)` to `300`, Weapon `/(1+(cur/45)^2.2)` to `200`; Body spends `Tâm Đắc+Võ Học`.
   - **Creation, Ceilings (`300/200`, dormant `350/400`) & Auto-Realm:** Lục Căn=0+**6 Xuất Thân**, 12 looks/28 GLBs, **starterKit** (`co_ban_noi_cong`+`[1]`, `[Space][Q]` empty); Ngộ+Phúc=10 (`200/100`), smooth `baseHp/Mp`, Trực/Cảnh `0..+25%`. Monotonic `resolveAutomaticRealmTitle`, non-blocking Truyền Âm, separate Appraisal UI (`RealmBreakthroughPanel`, 4 Võ Sư).
   - **42-Manual DAG (`15` Heart + `27` Bí Kíp = `42` covers, `205` nodes, 0 `heartWeiLi`, 0 sect-lock, Tán Công 80%):**
     - **`15` `heart_method` (`1` cơ bản, `4` TL, `4` VĐ, `6` GH incl. T5 `Thái Huyền`):** ONLY `1 Chủ + 1..3 Phụ` (Sub2/3 self `neiLi>=50/130`, `100%/33.3%`, T3..5 `0.35x`, 0% unequipped), `0` skills, `31` passives (`XinfaPassiveRuntimeV34`). Alias `thieu_lam_la_han_phuc_ma_cong->thieu_lam_thien_tong_van_thu`.
     - **`27` `martial_skill` (`10` TL `bk_tl_*`, `7` VĐ `bk_vd_*`, `10` GH):** `0` Chu Thiên; 1 skill (`Lv1..5`) + stat/weapon nodes. Thương Hội sells ONLY `Võ` (`240–320` B, incl. `truy_hon_doc_tieu` & `kim_nhan_cong`); 5 `Tuyệt/Trấn` (`lang_ba_vi_bo`, `man_thien_hoa_vu`, `bao_vu_le_hoa_cham`, `that_luat_doan_hon_tieu`, `bich_hai_trieu_sinh_khuc`) are Bí Cảnh/Kỳ Ngộ (`RQ-LEG-01..05`).
   - **2-Slot Combat (`33` Skills), `[Space]` & AS (60Hz, 1t=2s):** `[1] Auto` (`23`+`6` Basics `3 MP` `0s` *Cao Cấp*@`2700`) & `[Space]` (`Digit2/3`: 4 skills, Force-Cancel, WASD, `0.28/0.32s` i-frame, `2/3` chg). Hard MP Gate. `[Q]` ONLY `Thái Cực` (`Kim Chung Tráo`=reflect+Ward). `AS`: `100%`, `60..180%` (`200%` `Thái Huyền` Main), `shenFa*0.08%`, *Hầu Nhi*, Hearts; floor `0.22s`, `animTimeScale`. `Liên Kích` `×1.5` (`1.5/0.75s`). Weapon Lock, 0 `[Shift]`, Gold/Red, `<30% HP` `idle_relaxed_03`, `[Z]` safe. 9-Step (`4.7117`/`2.3558*x^1.2674+weaponWeiLi`, flr 0.25, `10+stat`, off-nature ×0.67, Crit ×1.5/1.8/2.3, `HU_DUN<=60%`, back/flank ×1.2/1.1). `EnemyStatsV3` (17/36, 6 auras, 2-ph Boss), 7 Bí Cảnh, 5 Bosses.
   - **Gear 2B & Open Content:** **Chiến Bào Phổ** 6-slot (Pg2/3 `10k/30k`+self `genGu/tiLi>=35/85`), `stat_requirement_unmet` `[30,60,90]`/`[35,70,105]` (`L0+L1+L5` only, 0 realm clamp); Mã Phu; Blueprints (12+12, Minerals `1/2/3/5`); 7 Bí Cảnh+3 Hộ Tiêu open w/ crimson Threat Seals (`0` stamina lost); 7 late Kỳ Ngộ & 2 NPCs organic; fixed-difficulty trials.
6. **Martial Sect Isolation (`MartialSectKit` — Rule A13):**
   - Core has **0** `sectId` branches; `src/core/sect/modules/<sect>/` registers via 8 ports (`martialSectIsolation.test.ts`). **Thiếu Lâm (`4` Tâm Pháp + `10` Bí Kíp) & Võ Đang (`4` Tâm Pháp + `7` Bí Kíp) live** (0 Xinfa lock, Xuất Gia blocks alcohol/`isMeat`) + **3D Exit Formations** (`SectExitTrialRuntime`); 3 sects locked (`Chưa Mở`; `17a..17f` kept).
7. **Solo vs Online, Travel, 5-Port NPC, Prologue & Locked Systems:**
   - Default `WorldMode='solo'`; P2P Ký Gửi/M7 locked (`Chưa Mở`); Cloud CAS, Async WWM, 3D Escort (`ConvoyEscortRuntime`, 3 routes, 25% dep; Sát Khí Dormant). **4 Bến Thuyền** (0B); Trạm Dịch; `WorldZoneTransitionCurtain`. **5-Port NPC** (Impart=sect Xinfa); **Prologue** (`PROLOGUE_01..06`)+4 Quests; **Tủ Y Phục+Gacha locked (`Chưa Mở`, 0 drops)**.
8. **Code & UI:** ASCII comments (`.ts/.vue/.js/.mjs/.cjs`); 100% VI UI (`vi.json`/`en.json` 5,280 leaves, 0 `|`, corner `?` `WuxiaHelpButton`+`panelHelp.*`, `tag-tran.png` v5 `"Trấn"`, `"Tiêu"` v4 + `cam-nghe-seal.png`); `Lục Căn` hexagon, 9-slice SVGs, `Ws3dAmbientWindWeather`, `Kim Tuyến Dẫn Lộ` `[F]` & `ws3d-vfx-shader-craft`; `no-explicit-any` in `src/core/**`; entry <900KB.

## 2. Canonical Realm Milestones (`v3.4` — Auto-Computed, Zero Intermediate Caps)

| # | Canonical ID | Vietnamese | Auto Score | Xinfa Subs (Self `neiLi`) | Status |
|---:|---|---|---|---|---|
| 1 | `postnatal` | Hậu Thiên | `0+` | `1+1` (`neiLi>=0`) | Live |
| 2 | `innate` | Tiên Thiên | `260+` | `1+2` (`neiLi>=50`) | Live |
| 3 | `grandmaster` | Tông Sư | `850+` | `1+2` (`neiLi>=50`) | Live |
| 4 | `great_grandmaster` | Đại Tông Sư | `1200+` | `1+3` (`neiLi>=130`) | Live |
| 5 | `martial_sovereign` | Võ Tông | `Reserve` | `1+3` | Dormant |
| 6 | `martial_monarch` | Võ Vương | `Reserve` | `1+3` | Dormant |

## 3. Sprite Pack Contract (Level B)

- `art-source/wuxia-sprite-packs/<packId>/manifest.json` (`1.0.0-wuxia-sprite`); 128x128 (NEAREST) or 256x256 (`displayScale:0.5`, LINEAR, 24-30fps, <=4096px), `footPivot:{0.5,0.8582}`, 8 dirs; `composite`>`layers`.
- Poses: **`rest`** (NEVER `meditate`): `idle,walk,run,attack,hurt,die,rest`. Hero (`hero_mortal_auth`, ~1.55m): 2-layer horse (`QT33/QT61/QT34`, auto out-of-combat + HUD/`[H]` toggle, auto-dismount combat/rest/stations).

## 4. QA System & Gates

- **Focus (70/30):** 70% design/runtime bugs; 30% boundary/server (`zod`, secrets, Supabase). Honest output only.
- **Commands:** `npm run verify` (tsc, 0-warn lint, depcruise, knip, `qa:check`, `qa:self-test`, Vitest, build <900KB), `test:e2e`, `qa:check`/`qa:self-test` (lens-map, 400/700 LOC, `cognitive<=25`, `defects.jsonl`, budgets: rules <15KB, intake <=2KB, defects <=512B, `AGENTS.md <8KB`), `qa:lenses`, `intake:check`, `qa:hotspots`.
- **Gates:** `pre-commit` <15s | `PR/CI` **blocking** `verify`+E2E <10m | `nightly` | `release` **blocking** full.
- **Review:** Map prod dirs in `qa/lens-map.json` (fail-closed); `docs/qa/intake/_template.md`; log bugs in `docs/qa/defects.jsonl` (`guardAdded`, `testPath`; >=2 -> rule).
