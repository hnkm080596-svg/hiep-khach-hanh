# HỒ SƠ 20 AGENT CHUYÊN TRÁCH (`1 Agent = 1 Mảng Duy Nhất`)

> **Mục đích:** Lưu trữ lâu dài bảng phân quyền 20 Owner Agents (`TypeName: self`, giữ nguyên `idle`, không `kill`) kèm **nguyên văn 20/20 hồ sơ kiểm toán real-code** (`0` đọc file `.md`) do chính từng Owner gửi về. Khi làm việc với bất kỳ chức năng nào của `Hiệp Khách Hành`, chỉ giao việc qua `send_message` tới đúng `conversation://<id>` của Owner sở hữu mảng đó.

## Bảng Đăng Ký Phân Quyền Độc Quyền (`Owner 01..20`)

| ID | Owner & Phiên | Mảng Duy Nhất Sở Hữu | Phạm Vi File Thuộc Quyền |
|---:|---|---|---|
| **01** | [Owner 01](conversation://0816f088-33f8-4af2-807e-1c263f453973) | Tu luyện, Cảnh giới & Offline Idle | `core/{cultivation,idle}/`, `foundation/{clock,realm}.ts`, `OfflineReportModal.vue`, `ProgressionBottleneckCard.vue` |
| **02** | [Owner 02](conversation://0028a266-72bf-41ef-a887-3e4ef87a902c) | Chỉ số, Luyện thể, Thiên phú & Rèn Ngũ Căn | `core/{stats,body,talent}/`, `data/{body,talents}/`, `CharacterProgressionPanel.vue` |
| **03** | [Owner 03](conversation://24f91480-4969-4c54-81ef-2a22a18f78f4) | Tâm pháp, Node Cây Kỹ Năng & Đả Cẩu Quyền | `core/{heart-method,nodes}/`, `data/heart-methods/`, `voMonBasicKit.ts`, `HeartMethod*.vue` |
| **04** | [Owner 04](conversation://ab71ddef-4e89-4424-99a5-2f18e8acfef8) | Công thức Sát thương, Phản ứng Ngũ Hành & Đỡ đòn | `core/{combat,reaction}/`, `data/reaction/`, `world-combat/{Parry,ReactionPayoff,CombatDefeat}*`, `CombatVitalsHud.vue`, `CombatDefeatReportCard.vue` |
| **05** | [Owner 05](conversation://6d0ca5c1-661d-4bd6-916c-a498fe3d1e63) | Runtime Chiến đấu Thời gian thực, Combo & AI Quái | `core/world-combat/**`, `spatial/**` (trừ 4 file Owner 04), `SkillBarHud.vue` |
| **06** | [Owner 06](conversation://659bd804-18bb-435c-9e46-fc283c2ec68c) | Khung Môn phái (Rule A13), Thiếu Lâm & Võ Đang | `core/sect/*.ts`, `modules/{thieu_lam,vo_dang}/`, `SectPanel.vue`, `SectEnrollCard.vue` |
| **07** | [Owner 07](conversation://8afcd37a-101c-42a0-81f5-a70ed522c11d) | 3 Môn phái chờ 3D (Cái Bang, Đào Hoa Đảo, Ngũ Độc) | `core/sect/modules/{cai_bang,dao_hoa_dao,ngu_doc}/` |
| **08** | [Owner 08](conversation://ef7373ab-40bf-4970-947c-90ab9d6a4d83) | Cổng Đột phá & Đấu trường Tâm Ma 9 Đợt | `core/breakthrough/`, `game/breakthrough/`, `BreakthroughArenaHud.vue` |
| **09** | [Owner 09](conversation://08481c88-0f74-46c3-99e4-aef104cae223) | Bản đồ Thế giới, Dịch trạm, Quái & NPC | `core/{world,npc}/`, `data/{maps,world,enemies}/`, `RelayTravelModal.vue`, `NpcDialogOverlay.vue`, `WorldHudHeader.vue`, `useWorldM3Controller.ts` |
| **10** | [Owner 10](conversation://a4bd700b-3a3e-48e2-aded-b16c402392a8) | Trang bị, Bảo thạch Ngũ Hành, Bộ & Thương nhân | `core/equipment/`, `data/{equipment,shops}/`, `EquipmentPanel.vue`, `MerchantPanel.vue` |
| **11** | [Owner 11](conversation://57560b22-0263-4ee7-aec8-37ee1ca9d7c9) | Thần binh Bản mệnh & 13 Danh hiệu Minh Ký | `core/natal-weapon/`, `data/natal-weapon/`, `NatalWeaponPanel.vue`, `NatalMingJiSection.vue` |
| **12** | [Owner 12](conversation://22af7903-495b-490b-9dc0-d566bc959ee4) | Ngũ Hành Bách Nghệ & Chế tác | `core/profession/`, `data/professions/`, `Profession*.vue`, `useWorldM4Controller.ts` |
| **13** | [Owner 13](conversation://a4cc6717-8807-4e45-bedc-2f2bfac9609d) | Kinh tế Bạc khóa & Chợ Ký gửi (10% thuế) | `core/{economy,market}/`, `ConsignmentMarketTab.vue` |
| **14** | [Owner 14](conversation://fa0cb772-01a7-4f3b-af18-405136487f23) | Nhiệm vụ, Kỳ ngộ, Thành tựu & Ngoại trang Gacha | `core/{quest,achievement,cosmetic}/`, `data/{quests,cosmetics}/`, `JiangHuChroniclePanel.vue`, `*Tab.vue`, `RandomEncounterBanner.vue` |
| **15** | [Owner 15](conversation://ee976a31-326f-4a0f-aa82-eed1de1d837a) | Phó bản, Boss Hoàng Kim, Sát thủ & Quỹ Thể lực | `core/{dungeon,reward}/`, `data/dungeons/`, `Dungeon*.vue`, `BestiaryBossTab.vue`, `RewardOffersTab.vue`, `useWorldM6Controller.ts` |
| **16** | [Owner 16](conversation://4f53e4f4-e999-4a96-b1c6-7a21161dd895) | Đa người chơi, Phân tuyến, Tỷ thí, Co-op & Tiêu xa | `core/multiplayer/`, `services/multiplayer/`, `ConvoyBountyTab.vue`, `ShardPeerInspectTab.vue`, `DuelCoopTab.vue`, `JiangHuMultiplayerPanel.vue` |
| **17** | [Owner 17](conversation://3cac3c88-9371-47de-91ff-0331c394949d) | Điều phối Phiên, Save v1, Auth & Supabase SQL | `core/{orchestration,contracts}/`, `foundation/{eventBus,ids,saveContracts,spatial25d,element}.ts`, `services/save/`, `supabase/` |
| **18** | [Owner 18](conversation://8bdbf89b-1093-452c-aa14-13186f124343) | Engine 3D WS3D, Nhân vật Cel-Anime & VFX 3D | `game/ws3d/`, `PhaserHost.ts`, `world/WuxiaPhaserBridge.ts`, `presentation/{assets,vfx-spatial}/` |
| **19** | [Owner 19](conversation://c43e51a2-09ca-41bb-8433-81caa68c6ff5) | Âm thanh WebAudio, Vỏ UI, HUD Store & i18n | `game/audio/`, `audio-manifest.json`, `App.vue`, `main.ts`, `stores/`, `WorldViewport.vue`, `WorldM2*`, `locales/{vi,en}.json` |
| **20** | [Owner 20](conversation://557e24e9-b11b-4d9f-a08f-b0b57d749e4a) | Map Creation Studio, Pipeline Asset, Cloud & QA | `tools/`, `scripts/`, `infra/cloud/`, `qa/`, `tests/`, root configs |

---

## Owner 01 — Tu luyện, Cảnh giới & Offline Idle

- **Phiên Agent:** [Owner 01](conversation://0816f088-33f8-4af2-807e-1c263f453973) (`0816f088-33f8-4af2-807e-1c263f453973`)
- **Phạm vi file độc quyền:** `core/{cultivation,idle}/`, `foundation/{clock,realm}.ts`, `OfflineReportModal.vue`, `ProgressionBottleneckCard.vue`

**Owner 01 Audit — Cultivation, Realm & Offline Idle**

### 1. HKH Owned Files & LOC (Prod vs Test)
**Prod (11 files, 1,148 LOC):**
- `src/core/cultivation/CultivationSystem.ts`: 130 | `ProgressionBottleneckAdvisor.ts`: 184
- `src/core/idle/GameClock.ts`: 58 | `invariants.ts`: 61 | `OfflineProgressSystem.ts`: 232 | `SimulationTicker.ts`: 66 | `TimeAuthority.ts`: 80
- `src/core/foundation/clock.ts`: 21 | `realm.ts`: 29
- `src/components/world/OfflineReportModal.vue`: 184 | `ProgressionBottleneckCard.vue`: 103
**Test (3 owned-path files, 259 LOC; +72 LOC shared property test):**
- `src/core/cultivation/CultivationSystem.test.ts`: 45 | `ProgressionBottleneckAdvisor.test.ts`: 95 | `OfflineProgressSystem.test.ts`: 119
- `tests/property/clockProperties.test.ts`: 72

### 2. Already Live & Wired
- **Constants & Realms:** `clock.ts:9-21` defines `DEFAULT_MAX_OFFLINE_SECONDS` (28,800s/8h), `EXTENDED_MAX_OFFLINE_SECONDS` (36,000s/10h), `MAX_BACKGROUND_TAB_STEP_SECONDS` (30s), `CLAIM_POOL_FULL_REFILL_SECONDS` (86,400s/24h), Chu Thien `60`/`3600`/`28_800`. `realm.ts:3-29` defines 6 `REALM_IDS`, 4 `LIVE_REALM_IDS`, `isRealmId`, `getRealmTierIndex`.
- **Cultivation & Gate:** `CultivationSystem.ts:12-26,77-130` maps cumulative `totalInsightGained` across 3d/7d/30d/365d * 28,800s spans (`postnatal`..`great_grandmaster`), sub-tiers `1..12` + extreme `13..18` (`1.5x`), and `staminaCost: 0` breakthrough eligibility; wired to `BreakthroughGate.ts:68` & `SessionM2Actions.ts:287`.
- **Clock, Ticker & Restore Order:** `TimeAuthority.ts:19-79` runs monotonic anchor + forward-only `rebase`/`anchorFromServer`. `SimulationTicker.ts:35-49` clamps steps to 30s. `SessionCoordinator.ts:95-96,132-156,165` follows `SAVE_RESTORE_PHASES` (`saveContracts.ts:9-13`): `restore_slices` -> `reset_runtime` -> `settle_offline` (`SessionCoordinatorHelpers.ts:133-155`). `OfflineProgressSystem.ts:43-231` settles idempotently with ms Chu Thien remainder carry-over, offline talents (`hai_nap_bach_xuyen` 10h, `dai_tri_nhuoc_ngu` 1.25x, `tu_chat_binh_pham` 0.25x, etc.), `satKhi` 0.5x penalty (`:167-176`), `applyQuanTheInsightStream` 40% diversion (`:185-187`), `applyCappedNguCanGains` (`:99-105`), and 24h stamina refill (`:201-213`).
- **Advisor & UI:** `ProgressionBottleneckAdvisor.ts:7,176-184` emits <=2 drawer pills (0 Combat Power) via `SessionCoordinatorHelpers.ts:223-278` -> `worldHudStore.ts:363-366` -> `WorldViewport.vue:280` -> `ProgressionBottleneckCard.vue:19-48`. `OfflineReportModal.vue` binds via `WorldViewport.vue:153,336-340` (`worldHudStore.ts:121,264-280`, >=60s threshold).

### 3. Stubbed / Dormant / Bugs Found
1. **Dormant Realms:** `martial_sovereign` & `martial_monarch` exist in `realm.ts:8-9` and `CultivationSystem.ts:24-25,40-41` (`1000d`/`3000d`), but `LIVE_REALM_IDS` (`realm.ts:14-19`) and `getNextLiveRealmId` (`CultivationSystem.ts:59-63`) hard-stop at `great_grandmaster`.
2. **Invariant 8h vs 10h Bug + Unwired Assertions:** `invariants.ts:44` asserts `settledSeconds <= DEFAULT_MAX_OFFLINE_SECONDS` (8h), contradicting 10h `EXTENDED_MAX_OFFLINE_SECONDS` (`OfflineProgressSystem.ts:69-71`, `saveSlices.ts:124`); `OfflineProgressSystem.ts:139` also allows unclamped `options.maxOfflineSeconds > 36_000` (schema mismatch). Neither invariant helper in `invariants.ts` is called in prod.
3. **Hardcoded 8h Cap Badge:** `OfflineReportModal.vue:42` renders `offline.cappedBadge` (`vi.json:470` `"Giới hạn 8 giờ"` / `en.json:470` `"8h Cap Applied"`) even when `hai_nap_bach_xuyen` caps at 10h (`useWorldM2Controller.ts:35` knows 10h, modal does not).
4. **Advisor Optional-Field Bug:** `ProgressionBottleneckAdvisor.ts:116-120` checks `!== null` after `?? 50`, so omitting optional `cheapestAffordableNodeCost` (`undefined`) falsely triggers `unspent_insight` at `insightCurrent >= 50`.
5. **Unwired Hooks / Online Rest:** `ClockSource` (`clock.ts:3-6`) is unused in `src/core/**` (only `foundation.test.ts:104`). `OfflineProgressSystem.ts:165` ignores `playerSlice.insightPerSecondBase` if `cultMethod` resolves, and does not invoke `SectOfflineSettlementContext` hooks (`SessionCoordinatorHelpers.ts:145` runs after insight settle). `WorldCombatRuntime.ts:204-260` has zero online passive insight/Chu Thien even while `isResting` (`WorldCombatPlayerOps.ts:74` only boosts HP/MP/Ward regen).

### 4. `tutienidle` Counterpart Delta
- **Ported/Rebooted:** `TimeAuthority.ts` (144->80 LOC; added `weekBucket`, stripped `GameManager` coupling); `GameClock.ts`+`clock.ts` (248->79 LOC; 24h->8h/10h cap, added `decomposeChuThien`, dropped stateful `GameClock` & `AUTO_FARM_OFFLINE_EFFICIENCY = 0.5`); `OfflineProgressSystem.ts` (32->232 LOC; upgraded to full Chu Thien + Quan The + Ngu Can + stamina settle); `CultivationSystem.ts`+`realm.ts` (rebooted mutable `cultivation` clamping & `breakthrough()` floor stepping into monotonic `totalInsightGained` 3d/7d/30d/365d & sub-tiers `1..18`).
- **Unported:** `ReleasePolicy.ts` (167 LOC explicit ceiling/transition/acquisition policy predicates); `CultivationTick.ts` (122 LOC) & `CultivationPose.ts` (4 LOC) online meditation rate/pose income; `RealmFoundationGrowth.ts` (410 LOC) & `RealmPassiveSystem.ts` (39 LOC) per-floor realm stats & hidden-entry realm passives.
- **Do-Not-Port:** `CultivationSystem.ts:56-164` (`cultivation` resets, `cultivationOvercharge` overflow bank, `Tu Vi`/floor `1.15` exponential weights, `TribulationOutcomeService`), `CultivationInsight.ts` (47 LOC meditation `skillInsight` loop), `CultivationDiversion.ts` (68 LOC side-effect registry), `SpeedSettings.ts` (`1000ms` tick).

### 5. Top 3 Concrete Next Tasks
1. **Fix Offline Bounds & Modal Parity:** Accept `maxOfflineSeconds` (default `EXTENDED_MAX_OFFLINE_SECONDS`) in `invariants.ts:39-44`, clamp `options.maxOfflineSeconds` to `<= 36_000` in `OfflineProgressSystem.ts:139`, wire dev invariant checks, and pass cap hours into `OfflineReportModal.vue:42` + `vi.json`/`en.json`.
2. **Add Wuxia `ReleasePolicy` in `realm.ts` + `CultivationSystem.ts`:** Port clean `isRealmAvailable` / `isBeyondReleaseCeiling` / `isRealmTransitionEnabled` predicates to isolate dormant `martial_sovereign` & `martial_monarch` gates cleanly.
3. **Fix `ProgressionBottleneckAdvisor.ts:116-120` & Offline/Rest Parity:** Guard `cheapestAffordableNodeCost != null`, unify `insightPerSecondBase` vs `cultMethod` + sect offline hooks in `OfflineProgressSystem.ts`, and verify whether `isResting` accrues online Chu Thien/insight.

---

## Owner 02 — Chỉ số, Luyện thể, Thiên phú & Rèn Ngũ Căn

- **Phiên Agent:** [Owner 02](conversation://0028a266-72bf-41ef-a887-3e4ef87a902c) (`0028a266-72bf-41ef-a887-3e4ef87a902c`)
- **Phạm vi file độc quyền:** `core/{stats,body,talent}/`, `data/{body,talents}/`, `CharacterProgressionPanel.vue`

OWNER 02 AUDIT — Stats, Body, Talents & Ngu Can Training (<=600w)

1. HKH Owned Files & LOC (19 files: 2,304 prod / 806 test; 3,110 total)
- `src/core/stats/` (815 prod / 464 test): `HyperbolicRating.ts` (57), `invariants.ts` (37), `JianghuProfile.ts` (163 / `.test.ts` 214), `QualificationSystem.ts` (175 / `.test.ts` 121), `StatCalculator.ts` (383 / `.test.ts` 129).
- `src/core/body/` (433 prod / 232 test): `BodyProgressionSystem.ts` (180), `NguCanTrainingSystem.ts` (115), `QuanTheDiversion.ts` (61), `StatCap.ts` (77 / `.test.ts` 37), `BodyAndTraining.test.ts` (195).
- `src/core/talent/` (359 prod / 110 test): `TalentSystem.ts` (359 / `.test.ts` 110).
- `src/data/` (348 prod): `body/bodyProgressionCatalog.ts` (208), `talents/talentPoolCatalog.ts` (140).
- `src/components/progression/CharacterProgressionPanel.vue` (349 prod).

2. Already Live & Wired
- `HyperbolicRating.ts:16-57` & `StatCalculator.ts:282-383`: linear `x10` base stats + hyperbolic `Cap*R/(R+K_zone)` (`baseK=250`, `10^tier`); wired at `WorldCombatM2Bridge.ts:263`, `WorldCombatCastHelper.ts:294`, `WorldCombatSpawnSync.ts:102`, `SessionCoordinatorHelpers.ts:97`.
- `QualificationSystem.ts:102-156`: 6 weapon x 5 Wu Xing keys, Specialization `<=0.20`, Dissolve `<=0.25`; wired at `CombatRulesetGuardrails.ts:70-75`, `WorldReactionPayoffExecutor.ts:48`, `WorldCombatDualSealHelper.ts:157-170`, `EquipmentSystem.ts:384`, `DualSealAffixRunner.ts:226`.
- `JianghuProfile.ts:37-163`: `<=20%` node discount (`SessionM2Actions.ts:217,236`), karma merchant discount (`SessionM2Actions.ts:374`), reputation slots `10->15` & deposit `2%->1%` with `10%` invariant tax (`LocalConsignmentMarket.ts:49,93`), PvE/Profession-only fortune.
- `BodyProgressionSystem.ts:139-180`, `StatCap.ts:17-77`, `QuanTheDiversion.ts:31-61`: 4 chapters (`6` refinement, `8` meridians, `36` nine-turns, `5x3` organs) & `StatCap` (`20/100/1k/10k` + `10%`/hidden realm up to `14k`) wired via `WorldCombatM2Bridge.ts:225`, `OfflineProgressSystem.ts:99,186`, `SessionM2Actions.ts:99-110,270-355`, `useWorldM2Controller.ts:34`.
- `TalentSystem.ts:18-359` & `talentPoolCatalog.ts:59-140`: 34+1 pool, `tu_chat_binh_pham`->`dai_tri_nhuoc_ngu` (`BreakthroughGate.ts:211-226`), combat state (`WorldCombatM2Bridge.ts:231-233,303,318-376`, `WorldCombatM2Hook.ts:121-150`, `WorldCombatRuntime.ts:427`).
- `CharacterProgressionPanel.vue:64-238` wired in `WorldM2DrawerHost.vue:198-216` & `dispatchM2Action.ts:151-175`.

3. Stubbed / Dormant / Bugs Found
- 1-click stubs: `dispatchM2Action.ts:164` calls `runNguCanTraining(gameId, true)` (auto-win, zero minigame engines in `NguCanTrainingSystem.ts:55-115`); `dispatchM2Action.ts:162` & `BodyProgressionSystem.ts:120-137` grant free 1-click hidden trials (completes `innate` in 1 click, bypassing `QuanThe`).
- Talent stubs & hardcoding: 12/34 talents have 0 `statModifiers` and 0 consumers (`talentPoolCatalog.ts:99,101,111-120`: all 10 profession talents + `bach_nghe_thong_hieu`, `xao_doat_thien_cong`). Active talents hardcode IDs across `TalentSystem.ts:136,212-342`, `OfflineProgressSystem.ts:59-69`, `SessionM2Actions.ts:215,378`, `WorldCombatM2Bridge.ts:352`, `useWorldM2Controller.ts:35`. `SessionCoordinatorHelpers.ts:123-129` omits `activeProfessionElement`, breaking `TalentSystem.ts:64-71` profession priority. `dispatchM2Action.ts:169` silently overwrites slot `0` at 4/4 talents.
- Dormant StatCap conflicts: `StatCap.ts:22-23,44-46` allows `100k-1.4M` at `martial_sovereign`/`martial_monarch`, contradicting `contracts/stats.ts:18,24` & `StatCalculator.ts:257-278` (`14_000` ceiling) and `NguCanTrainingSystem.ts:93` (`Math.min(3, tier)`). `StatCap.ts:13` sets `MAX_HIDDEN_BODY_REALMS=4` vs `.max(6)` (`contracts/progression.ts:289`) & 6 targets (`bodyProgressionCatalog.ts:163-170`).
- Body/UI gaps: `QuanTheDiversion.ts:31-61` lacks realm/8-meridian gating and runs only offline (`OfflineProgressSystem.ts:186`). `BodyProgressionSystem.ts:97-118,164` skips chapter prerequisites, omits balanced Five-Organs (`maxRank-minRank<=1`), hardcodes `nineTurnsSteps*18`. `CharacterProgressionPanel.vue` hides `quanTheProgress`, talent descriptions, resolved stats, and slot/organ pickers.

4. tutienidle Counterpart Delta
- Ported: 2-pass `StatCalculator` tag pools (`StatCalculator.ts:290-367`), `StatCap` +10%/hidden body (`StatCap.ts:62-77`), 4 body chapter tracks & `QuanThe` 40% diversion (`QuanTheDiversion.ts:102-149`), `tu_chat_binh_pham`->`dai_tri_nhuoc_ngu` Easter egg, `5/day` UTC quota.
- Unported: 5 real minigame engines (`PhysicalTrainingGames.ts` 487L, `MentalTrainingGames.ts` 245L, `TrainingGameFactory.ts` 13L) + `NguCanTrainingSystem.ts:29-98` step/settle anti-cheat; typed `TalentEffect` union + `TalentEffects.ts:17-330` getters; `explainStatBreakdown` (`StatCalculator.ts:411-477`); balanced `TrieuDanChapter.ts` + `NghichChuTian.ts`/`LuuLyDanKhu.ts`/`AncientBeastTrial.ts` gates; `TalentReroll.ts`.
- Do-Not-Port: Turn-based stats (`hpRegenPerTurn`/`manaRegenPerTurn`/`speed` ATB, `StatTypes.ts`), Xianxia `HiddenPerfection`/`betaScope` locks, `GoldenCoreConfig` `shatteredThroughTurn` (`StatCap.ts:68-75`), `StatDomain` Xianxia path gates (`StatDomain.ts`), flat-percent crit formulas.

5. Top 3 Next Tasks
1. Build/port the 5 real Ngu Can minigame engines + `NguCanTrainingSystem.ts` session state machine, wire minigame UI in `CharacterProgressionPanel.vue`, and remove 1-click auto-win/free hidden-trial bypasses (`dispatchM2Action.ts:162-164`).
2. Replace hardcoded talent IDs with typed `TalentEffect` getters in `TalentSystem.ts`, implement the 12 stubbed talents (`talentPoolCatalog.ts:99,101,111-120`), pass `activeProfessionElement` in `SessionCoordinatorHelpers.ts:123`, and add talent slot-replacement & description UI.
3. Reconcile `StatCap.ts` tiers `4-5` vs `FIVE_BASE_STAT_EXTREME_MAX` (`14_000`), enforce sequential chapters + balanced Five-Organs, gate/wire `QuanTheDiversion` across online insight gains, and expose `quanTheProgress` + resolved stats in `CharacterProgressionPanel.vue`.

---

## Owner 03 — Tâm pháp, Node Cây Kỹ Năng & Đả Cẩu Quyền

- **Phiên Agent:** [Owner 03](conversation://24f91480-4969-4c54-81ef-2a22a18f78f4) (`24f91480-4969-4c54-81ef-2a22a18f78f4`)
- **Phạm vi file độc quyền:** `core/{heart-method,nodes}/`, `data/heart-methods/`, `voMonBasicKit.ts`, `HeartMethod*.vue`

# Owner 03 Audit: Heart Methods, Node Tree & Da Cau Quyen

## 1. HKH Owned Files & LOC (Prod 2,612 | Test 805 | Total 3,417)
- `src/core/heart-method/`: `HeartMethodSystem.ts` (242), `DaCauQuyenMastery.ts` (224) | Tests: `HeartMethodSystem.test.ts` (137), `DaCauQuyenMastery.test.ts` (222)
- `src/core/nodes/`: `NodeSystem.ts` (276), `DualSealAffixRunner.ts` (228), `CombatBoxExecutor.ts` (120) | Tests: `NodeSystem.test.ts` (138), `DualSealAffixRunner.test.ts` (237)
- `src/data/heart-methods/`: `heartMethodsCatalog.ts` (223), `combatHeartMethodBoxes.ts` (256), `dualSealAffixCatalog.ts` (163)
- `src/data/martial-arts/`: `voMonBasicKit.ts` (392) | Test: `voMonBasicKit.test.ts` (71)
- `src/components/progression/`: `HeartMethodPanel.vue` (243), `HeartMethodCombatTab.vue` (245)

## 2. Already Live & Wired
- **3-Slot Heart Methods:** `HeartMethodSystem.ts:103-242` handles Cultivation (`equipCultivationHeartMethod:103`, wired to `OfflineProgressSystem.ts:85`), Combat Box (`equipCombatHeartMethodBox:124`, `upgradeCombatHeartMethodLevel:165` on single `combatSlice.equippedCombatKitId`), and Profession (`unlockProfessionHeartMethod:205`, `switchProfessionHeartMethod:218` with Monday-UTC cooldown). Wired via `SessionM2Actions.ts:124-189` & `SessionM4Actions.ts:213-218`.
- **NodeSystem & Shared Passives:** `NodeSystem.ts:117-276` executes `upgradeHeartMethodNode:117` (Ngo Tinh discount + `don_ngo_nhat_niem` refund via `SessionM2Actions.ts:215-222`), `respecHeartMethodNodes:186`, and `equipSharedPassive:238` enforcing `4 + realmIndex` slots (`:27`) and Qi budget `6 + 3*realmIdx + breakthroughBonus + bareHanded` (`:47-58`).
- **DualSealAffixRunner & CombatBoxExecutor:** `DualSealAffixRunner.ts:98-228` + `dualSealAffixCatalog.ts:10-163` run 4 canonical + 5 sect affixes with `ICD >= 2.0s` (`:204`), wired in `WorldCombatM2Bridge.ts:93,210,234,293,304-381`. `CombatBoxExecutor.ts:13-120` drives 8 archetypes in `WorldCombatM2Bridge.ts:142,214`.
- **DaCauQuyenMastery & voMonBasicKit 3D Auto:** `DaCauQuyenMastery.ts:95-224` tracks realtime punches (`WorldCombatCastHelper.ts:56`), 100 dummy cap (`:14`), Khai Ngo (`:13`), 9,999 Thai Huyen hook (`:15`), 10 tiers + `y/100` linear bonus (`:106`), and scales `vo_mon_tam_bo_quyen` (`WorldCombatM2Bridge.ts:145`; sect forfeit at `sectLifecycleHelpers.ts:129`). `voMonBasicKit.ts:10-244` delivers 3-stage 1:1 Co Long 3D auto (`colong_133_chinh_kich_l/r`, `colong_134_cau_quyen_l/r`, `colong_091_tan_phach_cast/hit2`).
- **UI:** `HeartMethodPanel.vue` & `HeartMethodCombatTab.vue` mounted via `WorldM2DrawerHost.vue:166-196` and `dispatchM2Action.ts:122-149`, including `da-cau-mastery-card` (`HeartMethodCombatTab.vue:138-166`).

## 3. Stubbed / Placeholder / Bugs Found
- **3 placeholder combat boxes:** `combatHeartMethodBoxes.ts:16-79,150-224` (`thanh_phong_kiem_quyet`, `kim_cang_ban_thach_cong`, `ngu_hanh_am_duong_chuong`) share generic 1-stage `makeSkill` (`attack`, `8f@16fps`, `audioId:'gl_skill_empty_001'`, `vfx.audioId:'q_punch'`, no `vfx3d`). Neither they nor `cultivation_thanh_phong_tho_nap`/`cultivation_thai_cuc_noi_tuc` (`heartMethodsCatalog.ts:35,51`) have any non-test acquisition path in `src/`.
- **voMonBasicKit [2..4] 2D flipbooks:** `voMonBasicKit.ts:246-380` (`vo_mon_liem_hoa_chuong`, `vo_mon_lac_bo_than_phap`, `vo_mon_cuu_cung_chan_dia`) still use 2D flipbook `vfxPackId`s without `vfx3d`, `animClipOverride`, or final audio (`gl_skill_empty_003`). Also `vo_mon_node_speed` (`combatHeartMethodBoxes.ts:144,247`) buffs `agile` even while `lockedSlots` locks it (`:140,235`), and `DaCauQuyenMastery.ts:104,220` `fixedCadenceSec` is shadowed by `stageCadenceSec: 1.17/1.67` (`voMonBasicKit.ts:127,166,183`).
- **Profession level upgrade missing:** `ProfessionHeartMethodDef.maxLevel: 15` (`heartMethodsCatalog.ts:109`) and `professionTechniqueProgress.level` (`HeartMethodPanel.vue:168`) have no `upgradeProfessionHeartMethodLevel` function, action, or button (`professionExp` is display-only at `:169`).
- **Domain guard & respec bugs:** `NodeSystem.ts:117-266` does not enforce `node.branchOnly` (`SessionM2Actions.ts:206-214` guards `combat` only), `owned*` membership, or `SharedPassiveDef.sectExclusive` (`:238`). `NodeSystem.ts:186-236` `respecHeartMethodNodes` recalculates refund from caller's current `insightDiscountFraction`, ignoring prior discount shifts or 25% `don_ngo_nhat_niem` refunds (`:165`).
- **UI gating/budget gaps:** `HeartMethodCombatTab.vue:90,209-224` renders `branchOnly` nodes and unowned/sect-locked `combatDefs` without filtering; `HeartMethodPanel.vue:112-135` omits `ownedCultivationHeartMethodIds` check; `HeartMethodCombatTab.vue:179` omits Passive Qi Budget (`passiveWeight`/`getMaxPassiveQiBudget`).

## 4. tutienidle Counterpart Delta
- `technique/` (1,250+220+377 LOC): TTI had 1 Main + 0-3 Sub slots, `rank` 0..18, `gradeHistory` frozen cycles, fragment codex, and 1:1 minor-realm rank ceiling. HKH uses 3 independent slots, `1..30` box levels, and zero rank/realm deadlocks.
- `NodeSystem.ts` (1,050) + `HanhDaoSystem.ts` (1,511): TTI had global `player.nodeLevels`, `HanhDao` 6-slot resonance, `levelGates`, and `nodeFreePurchaseRecord` exact-spent refunds (`NodeSystem.ts:691-705`). HKH scopes nodes per technique, replaces `HanhDao` with `DualSealAffixRunner`, replaces fixed passive slots (`SkillSetTypes.ts:49-59`, `PassiveBinding.ts:43`) with Qi-budget `SharedPassiveDef`, but dropped exact-paid respec tracking.
- `SkillSetController.ts` (864) + `SkillScaling.ts` (241): TTI coupled Da Cau Quyen `ceil(100*L^1.5)` + `0.5%/Lv` primordial (`SkillScaling.ts:198,236`); HKH isolates `DaCauQuyenMastery` (10 tiers + `y/100` + 3-stage Co Long combos) and generic `GenericCombatBoxExecutor`.

## 5. Top 3 Next Tasks
1. **Harden `NodeSystem.ts` & UI gating:** Enforce `branchOnly`, `sectExclusive`, `owned*` checks, and exact-paid `nodePaidInsight` respec tracking; filter unowned/branch-locked entries and surface Passive Qi Budget in `HeartMethodPanel.vue`/`HeartMethodCombatTab.vue`.
2. **Add Profession Heart Method leveling:** Implement `upgradeProfessionHeartMethodLevel` in `HeartMethodSystem.ts` (spending `professionExp`) and wire through `SessionM2Actions.ts`, `dispatchM2Action.ts`, and `HeartMethodPanel.vue`.
3. **Upgrade `voMonBasicKit` [2..4] & 3 placeholder boxes:** Author `vfx3d`/Co Long audio specs for slots 2-4 and the 3 standalone boxes, reconcile `DaCauQuyen` cadence vs `stageCadenceSec`, and wire runtime acquisition for the 3 boxes + 2 cultivation methods.

---

## Owner 04 — Công thức Sát thương, Phản ứng Ngũ Hành & Đỡ đòn

- **Phiên Agent:** [Owner 04](conversation://ab71ddef-4e89-4424-99a5-2f18e8acfef8) (`ab71ddef-4e89-4424-99a5-2f18e8acfef8`)
- **Phạm vi file độc quyền:** `core/{combat,reaction}/`, `data/reaction/`, `world-combat/{Parry,ReactionPayoff,CombatDefeat}*`, `CombatVitalsHud.vue`, `CombatDefeatReportCard.vue`

**Owner 04 Audit: Combat Math, Wu Xing Reactions & Parry**

### 1. HKH Owned Files & LOC (Prod vs Test)
- **Owned Prod (21 files, 3,707 LOC)**:
  - `src/core/combat/` (6, 1,133): `Accuracy.ts` (100), `CombatHitPipeline.ts` (396), `CombatRulesetGuardrails.ts` (95), `CombatTiming.ts` (92), `EntityVitalsSystem.ts` (390), `invariants.ts` (60).
  - `src/core/reaction/` (8, 997): `ReactionBias.ts` (40), `ReactionCandidate.ts` (79), `ReactionCapabilities.ts` (49), `ReactionDefinition.ts` (117), `ReactionFieldSystem.ts` (184), `ReactionProvenance.ts` (73), `ReactionTypes.ts` (58), `RealtimeReactionAdapter.ts` (397).
  - `src/data/reaction/ReactionDefinitions.ts` (202).
  - `src/core/world-combat/` (4, 831): `ParryTuningConfig.ts` (40), `WorldParrySystem.ts` (258), `WorldReactionPayoffExecutor.ts` (179), `CombatDefeatTelemetry.ts` (354).
  - `src/components/world/` (2, 544): `CombatVitalsHud.vue` (307), `CombatDefeatReportCard.vue` (237).
- **Owned Tests (2 files, 370 LOC)**: `CombatHitPipeline.test.ts` (234), `RealtimeReactionAdapter.test.ts` (136). Paired sibling/arch tests: `WorldParrySystem.test.ts` (424), `CombatDefeatTelemetry.test.ts` (213), `tests/architecture/vitalsWriteAuthority.test.ts` (28).

### 2. Already Live & Wired
- **Pipeline, Accuracy/RealmPressure & Vitals**: `CombatHitPipeline.ts:130-395` runs 2-layer evade (`spatial_miss` `:135`, `accuracy_evasion` `:148`, `melee_glancing` 0.6x no-crit `:143-159`), Backstab 1.15x (`:182`), `Accuracy.ts:30-100` (`getHitChance`, `K_zone` armor, res, `RealmPressure`), `CombatRulesetGuardrails.ts:19-95` (Ho Tam 1.25x crit floor, qualification mult, PvP 35% MaxHP cap, `RealtimeLeechLimiter`), and `applyReactionDamage`/`applyDotDamage` (`:259-268`), wired at `WorldCombatHitResolver.ts:261,334,492` and `WorldTimedStatusSystem.ts:332`. `EntityVitalsSystem.ts:84-390` is sole vitals writer (`vitalsWriteAuthority.test.ts:13-27`) with `EarthArmor->externalWard->currentWard->ManaShield->HP` absorb (`:237-286`).
- **10 Wu Xing Reactions**: All 10 pairs (`ReactionDefinitions.ts:80-202`) run live via `RealtimeReactionAdapter.ts:171-397` -> `WorldReactionPayoffExecutor.ts:30-179` (`WorldCombatRuntime.ts:95,215`; `WorldCombatHitResolver.ts:455-505`), enforcing `hitGroupId|targetId` max-1 limit (`RealtimeReactionAdapter.ts:329-333`) and `residualLockedHitGroupId` (`ReactionProvenance.ts:47-62`). *(MocChung/HoaLien `ReactionFieldSystem` is unit-tested only; see #3.)*
- **0-CD Parry & Riposte**: `WorldCombatRuntime.ts:343-357` activates 0-CD parry (`:354`); `WorldCombatHitResolver.ts:310-314` invokes `resolveParryDeflectComboBC` (`WorldParrySystem.ts:176-258`) for 5 melee weapon payoffs (`:84-132`), stamina refund (`:202-206`), break damage (`:220-226`), and non-boss Perfect Xu Quyet auto-riposte with PvP 35% cap + 4s posture immunity (`:134-174,228-247`).
- **DefeatTelemetry & HUD**: `CombatDefeatTelemetry.ts:156-354` (`RingBuffer(64)`, 32-bucket cap, `[0..100]` scores) is wired at `WorldCombatRuntime.ts:77,430` & `WorldCombatHitResolver.ts:299,421,431`; `CombatVitalsHud.vue:46-149` and `CombatDefeatReportCard.vue:76-139` mount in `WorldViewport.vue:266-281`.

### 3. Stubbed / Bugs / Unwired Fields
- **Reaction DSL & Fields Unwired**: `RealtimeReactionAdapter.ts:111-140` drops `add_child_stacks` (hardcodes `ceil(P/2)` at `:359`), ignores `add_child_modifier` `potency` & `operation` (`:124-127`), and ignores `apply_status.stacks` & `maxDuration` (`:131-139`, authored in `ReactionDefinitions.ts:83,146-178`); `WorldReactionPayoffExecutor.ts:143-167` hardcodes shred/dot scalars. `ReactionBiasQuery` (`ReactionBias.ts:32-40`) defaults to `IdentityReactionBiasQuery` (`RealtimeReactionAdapter.ts:182`). `ReactionFieldSystem.ts:40-184` (`MocChung`/`HoaLien`) has **zero** callers in `src/core/world-combat/**`.
- **`CombatHitOutcome` Flags Unset**: `contracts/combatEvents.ts:60-69` defines `triggeredReaction`, `parried`, `postureBroken`, never set by `CombatHitPipeline.ts:236-256`; `triggeredReaction` is unset everywhere, `WorldParrySystem.ts:172` omits `parried: true`, and `WorldCombatHitResolver.ts:321-323` skips `hit_resolved` telemetry on `fullyNegated`.
- **`StatCalculator` Override**: `StatCalculator.ts:314` overwrites `raw.armorMitigationPercent` aggregated at `:303`, and `CombatHitPipeline.ts:340,362` recomputes `getArmorMitigationPercent` ignoring `target.stats.armorMitigationPercent`.
- **`extendedParry` Bypass**: `WorldCombatHitResolver.ts:307-310` skips `resolveParryDeflectComboBC`, bypassing stamina refund, `riposteRemainingSec`/crit buff, break damage (`postureBroken: false` hardcoded at `:309`), and telemetry (`WorldVoDangMechanicsHelper.ts:191-218`).
- **Telemetry/HUD Gaps**: `CombatDefeatTelemetry.recordCrowdControl` (`:249-267`) has zero live callers (`crowd_control` score stays 0); `CombatVitalsHud.vue:121-148` lacks enemy `breakGauge`.

### 4. `tutienidle` Counterpart Delta
- TTI totals: `combat` 18p/2,793 LOC (20t/2,964), `reaction` 21p/3,085 (21t/4,273), `buff2` 15p/3,137 (20t/4,546), `proc` 3p/782, `element` 4p/103.
- TTI `CombatSystem.ts:301-984` uses turn-based `ActionImpactSystem`, `HanhDaoSystem`, `linhLucHoTheDr`, `SurviveLethalGuard`, `actionHitInterceptors`, `Armor.ts:12-122`, and uncapped PvP `Accuracy.ts:4-16`/`RealmPressure.ts:48-65`. HKH removes `buff2`, `proc`, `ReactionOperations`, `ReactionRegistry`, and `ReactionBatchRunner`, replacing them with 2.5D spatial/glancing evade, `K_zone`, PvP guardrails, `CombatTiming`, `WorldParrySystem`, and `CombatDefeatTelemetry`/HUD (HKH-only).

### 5. Top 3 Next Tasks (Owner 04)
1. **Finish Reaction DSL & Wire `ReactionFieldSystem`**: Support `add_child_stacks`, `potency`/`operation`, and `apply_status.stacks`/`maxDuration` in `RealtimeReactionAdapter.ts:111-140` & `WorldReactionPayoffExecutor.ts:143-167`; wire `ReactionFieldSystem.ts` (`MocChung`/`HoaLien`) + `ReactionBiasQuery` into world combat.
2. **Fix `extendedParry` Bypass & `CombatHitOutcome`**: Route `extendedParry` through shared refund/riposte/break-gauge helpers (`WorldParrySystem.ts` + `WorldCombatHitResolver.ts:307-323`), emit `hit_resolved` (`parried: true`) on negate, and populate `CombatHitOutcome.triggeredReaction`.
3. **Fix `armorMitigationPercent` Override & Wire CC Telemetry**: Preserve `raw.armorMitigationPercent` in `StatCalculator.ts:314`, wire CC durations into `CombatDefeatTelemetry.recordCrowdControl`, and expose enemy `breakGauge` in `CombatVitalsHud.vue`.

---

## Owner 05 — Runtime Chiến đấu Thời gian thực, Combo & AI Quái

- **Phiên Agent:** [Owner 05](conversation://6d0ca5c1-661d-4bd6-916c-a498fe3d1e63) (`6d0ca5c1-661d-4bd6-916c-a498fe3d1e63`)
- **Phạm vi file độc quyền:** `core/world-combat/**`, `spatial/**` (trừ 4 file Owner 04), `SkillBarHud.vue`

OWNER 05 AUDIT — Realtime World-Combat Runtime, Combo & AI

1. HKH Owned Files & LOC (prod vs test)
- Prod (29 files, 9,201 LOC): `src/core/world-combat/` (28 files, 8,956 LOC) + `src/components/world/SkillBarHud.vue` (245). Files: `WorldCombatHitResolver.ts` (527), `WorldCombatRuntime.ts` (523), `WorldCombatCastHelper.ts` (463), `WorldCombatChannelHelper.ts` (405), `WorldProjectileSystem.ts` (388), `WorldSkillDeliverySystem.ts` (385), `WorldCombatM2Bridge.ts` (383), `spatial/WorldCollisionWorld.ts` (381), `WorldCombatPlayerOps.ts` (376), `WorldCombatEnemyAi.ts` (371), `WorldTimedStatusSystem.ts` (370), `WorldCombatSnapshot.ts` (366), `WorldDirectionalVitalTracker.ts` (364), `WorldBaguaAndYinYangTracker.ts` (359), `WorldCombatActionRules.ts` (344), `WorldVoDangMechanicsHelper.ts` (312), `WorldNavSteering.ts` (297), `WorldGroundZoneSystem.ts` (285), `WorldComboSystem.ts` (279), `WorldCombatSpawnSync.ts` (272), `WorldCombatM2Hook.ts` (261), `WorldCombatM4Helper.ts` (252), `WorldCombatDualSealHelper.ts` (246), `WorldCasterBuffTracker.ts` (236), `spatial/WorldPathDetour.ts` (213), `WorldCombatFacingAndCombo.ts` (102), `WorldVortexPullTracker.ts` (102), `WorldCombatSettlement.ts` (94).
- Test (8 files, 4,208 LOC): `Action3dCombatMechanics.test.ts` (885), `ThieuLamNhienMocSkills.test.ts` (712), `VoDangAllThreeKits.test.ts` (601), `VoDangThaiCucSkills.test.ts` (454), `WorldCombatRuntime.test.ts` (419), `ThieuLamLaHanSkills.test.ts` (402), `ThieuLamViDaSkills.test.ts` (388), `WorldComboSystem.test.ts` (347).
- Excluded (Owner 04): 4 prod (831 LOC: `ParryTuningConfig.ts` 40, `WorldReactionPayoffExecutor.ts` 179, `WorldParrySystem.ts` 258, `CombatDefeatTelemetry.ts` 354) + 2 tests (637 LOC).

2. Already Live & Wired
- `WorldCombatRuntime.ts:73-268`: 60Hz `tick`, `dispatchCommand` (`182-202`), detached `structuredClone` snapshots (`301-335`, `WorldCombatSnapshot.ts:339`).
- `WorldComboSystem.ts:105-278`: `chained`/`from_stance` combo stages, L/R variants, 2.5s window, finisher CD (`WorldCombatRuntime.ts:226,290,457`).
- `WorldNavSteering.ts:75-297`: 8-way facing, agility speed, tangent skirting, standoff assist (`WorldCombatPlayerOps.ts:99-104`, `WorldCombatCastHelper.ts:421`).
- `WorldCollisionWorld.ts:121-380` + `WorldPathDetour.ts:180-213`: Liang-Barsky `segmentIntersectsExpandedAabb` (`99-119`), arc/circle/line/dash queries (`259-380`), corner Dijkstra detour (`224-242`).
- `WorldCombatEnemyAi.ts:330-371`: `idle/patrol/chase/windup/attack/leash`, separation (`64-87`), dummy refill (`321-328`), break gauge (`289-309`).
- `WorldProjectileSystem.ts:128-388`: 32-cap projectiles, pierce, 100%/35% shotgun, `reflectHostileProjectiles` (`219-251`, `WorldCombatChannelHelper.ts:81`).
- `WorldGroundZoneSystem.ts:78-285` & `WorldTimedStatusSystem.ts:59-370`: 16-cap trap/pulse zones, DoTs, debuffs, `WorldCasterBuffTracker`, `WorldVortexPullTracker`.
- `WorldVoDangMechanicsHelper.ts:56-312` & `WorldBaguaAndYinYangTracker.ts:97-359`: extended parry stance, MP barrage, 8-station Bagua, Yin-Yang marks, dummy taunts, DoT ring.
- `SkillBarHud.vue:1-118`: 4-slot cast buttons + rest/auto/save/mute/debug emits.

3. Stubbed / Missing / Bugs Found
- EnemyAI 0 projectiles: `WorldCombatEnemyAi.ts:49-62,245-261` only invokes melee `onEnemyStrikePlayer`; `spawnHostileProjectile` (`WorldProjectileSystem.ts:184`) has 0 runtime callers (`WorldCombatRuntime.ts:369-378`).
- Detour `cacheKey` & chase bypass: `WorldCombatEnemyAi.ts:118` omits `cacheKey` (collides on `'default'` at `WorldNavSteering.ts:116`) and passes 1-tick `stepTarget` (~1.8px), hitting the `<= padding*2` early return at `WorldPathDetour.ts:189`.
- Hardcoded identity: `WorldCombatRuntime.ts:171` & `WorldCombatSnapshot.ts:164-166` hardcode `templateId: 'vo_mon_nam'` and `'Hiệp Khách'`.
- M2 bridge gaps: `WorldCombatM2Bridge.ts:117-121` ignores `_equipmentSlice`/`_suppressed`; `onPlayerHit` returns `extraPenetration` (`334`) which `WorldCombatM2Hook.ts:185-195` drops; `resolveAttackQualifications`/`grantKillWeaponQualification` (`276,359`) read `context.equippedCombatKitId` instead of `combatSlice.equippedCombatKitId`; `getBreakthroughSkillPort` (`WorldCombatRuntime.ts:156`), `getActiveSlotOverrideSkillId` (`WorldTimedStatusSystem.ts:200`), `setStoryFlags`/`setDynamicColliders` (`WorldCollisionWorld.ts:139-144`) have 0 internal callers; `getBaguaLitMask` (`WorldBaguaAndYinYangTracker.ts:204-206`) returns `0`/`undefined`.
- HUD/Collision: `SkillBarHud.vue:34-66` ignores `slot.charges`/`maxCharges` (`WorldCombatSnapshot.ts:280`); `WorldCollisionWorld.ts:151` omits `props`/`waterBodies` and `resolveNavigationWaypoint` (`240`) steps at `14px` vs `4px` (`221`).

4. tutienidle Counterpart Delta
- `WorldAutoFarmController.ts` (1,992 LOC) vs `WorldCombatPlayerOps.ts:168-196` (29 LOC): TTI adds 10-state FSM, `MovementArbiter`, safe retreat (`542-599`), anti-death-loop (`456-489`), 30s unwinnable (`1471`).
- `SwordBodyRuntime.ts` (619 LOC): 5-state sword pool with 2.5D unprojection (`153-185`) + 6s OOC cleanup (`568-577`) vs HKH `barrageRemainingSwords`/`pendingMpScaledStages` (`WorldBaguaAndYinYangTracker.ts:106-178`).
- Spatial/Nav: TTI `WorldCollisionWorld.ts` (736 LOC) matches Liang-Barsky (`76-148`) + adds 4px ribbon (`423-454`) & `props`/`water`/`bridges` (`238-303`); `WorldNavigationService.ts` (1,455 LOC) adds 16px grid A*, bridge links, blacklists, stuck recovery vs `WorldPathDetour.ts` (213 LOC).
- AI/Scheduler: TTI `WorldCombatEnemyAi.ts` (719 LOC) adds `alert`, `assistGroupId` (`121-147`), telegraphed specials (`580-624`), 0 projectiles. TTI `TurnBattleSystem.ts` (4,540 LOC) + `CombatScheduler.ts` (962 LOC) enforce barriered op frames & atomic IDs (`188-201`); HKH runs flat 60Hz ticks.

5. Top 3 Concrete Next Tasks
1. Pass `actor.id` + `targetPos` in `WorldCombatEnemyAi.ts:118` and wire ranged enemy projectile attacks to `spawnHostileProjectile` (`WorldCombatRuntime.ts:369-378`).
2. Apply `extraPenetration` in `WorldCombatM2Hook.ts:185-195`, sync kit IDs in `WorldCombatM2Bridge.ts:276,359`, and un-hardcode `'vo_mon_nam'`/`'Hiệp Khách'`.
3. Render `charges`/`maxCharges` in `SkillBarHud.vue:34-66` and harden `stepPlayerAutoCombat` (`WorldCombatPlayerOps.ts:168-196`) with leash/stuck blacklisting.

---

## Owner 06 — Khung Môn phái (Rule A13), Thiếu Lâm & Võ Đang

- **Phiên Agent:** [Owner 06](conversation://659bd804-18bb-435c-9e46-fc283c2ec68c) (`659bd804-18bb-435c-9e46-fc283c2ec68c`)
- **Phạm vi file độc quyền:** `core/sect/*.ts`, `modules/{thieu_lam,vo_dang}/`, `SectPanel.vue`, `SectEnrollCard.vue`

**Owner 06 Audit — Sect Framework & Live 3D Sects (`thieu_lam`, `vo_dang`)**

### 1. HKH Owned Files & LOC (4,493 prod / 1,427 test)
- **Framework (`src/core/sect/`):** `MartialSectKit.ts` (197), `MartialSectRegistry.ts` (88; `MartialSectRegistry.test.ts` 95), `MartialSectSystem.ts` (389; `MartialSectSystem.test.ts` 282), `sectLifecycleHelpers.ts` (161), `defaultSectRegistry.ts` (19). Subtotal: **854 prod / 377 test**.
- **Thieu Lam (`src/core/sect/modules/thieu_lam/`):** `thieuLamModule.ts` (301), `thieuLamCatalog.ts` (241), `laHanBanNhuocSkills.ts` (301), `viDaPhucMaSkills.ts` (347), `nhienMocTuBiSkills.ts` (325), `thieuLamModule.test.ts` (238). Subtotal: **1,515 prod / 238 test**.
- **Vo Dang (`src/core/sect/modules/vo_dang/`):** `voDangModule.ts` (252), `voDangCatalog.ts` (242), `thaiCucVoChieuSkills.ts` (296), `luongNghiHoaKinhSkills.ts` (371), `chanVoThatTietSkills.ts` (306), `voDangModule.test.ts` (237). Subtotal: **1,467 prod / 237 test**.
- **UI & Gate Tests:** `src/components/sect/SectPanel.vue` (385), `SectEnrollCard.vue` (272), `sectPanel.test.ts` (81); `tests/architecture/martialSectIsolation.test.ts` (71); `tests/e2e/m3-gia-hung-and-thieu-lam.spec.ts` (423). Subtotal: **657 prod / 575 test**.

### 2. Already Live & Wired
- **Rule A13 8-Port Kit & Lifecycle:** `MartialSectKit.ts:21-30,65-133` defines all 8 ports; `MartialSectRegistry.ts:13-84` & `defaultSectRegistry.ts:11-19` register 5 sects; `martialSectIsolation.test.ts:31-70` enforces zero `sectId` branching/cross-imports. `MartialSectSystem.ts:51-223` & `sectLifecycleHelpers.ts:22-160` wire trial, enrollment, Tattered Page forfeit, branch rank ladders, lawful exit, and `betraySect` asset locks (`SessionM2Actions.ts:130-254`, `sectSlice.ts:29-42`).
- **Live Port Callers:** `evaluateCombatGauge` + `collectSectCombatStatModifiers` wire into `WorldCombatM2Bridge.ts:181,235`, `WorldCombatM2Hook.ts:153`, `OfflineProgressSystem.ts:168`, `ConvoyEscortPvpSystem.ts:42`, `WuXingProfessionSystem.ts:352`; `isBranchNodeAllowed` into `WorldCombatDualSealHelper.ts:61`, `SessionM2Actions.ts:211`; `adjustMerchantPrice` into `SessionM2Actions.ts:383`, `NpcInteractionAuthority.ts:80`; `onKillingIntentChanged`/`isRelayExemptFromRedName` into `ConvoyEscortPvpSystem.ts:205-301`, `WorldTravelSystem.ts:98`; `onOfflineChuThienSettled` into `SessionCoordinatorHelpers.ts:145`.
- **Thieu Lam (3/3) & Vo Dang (3/3) 3D Kits:** `thieuLamCatalog.ts:146-175` (`shaolin_la_han_ban_nhuoc`, `shaolin_vi_da_phuc_ma`, `shaolin_nhien_moc_tu_bi` w/ `NHIEN_MOC_EMPOWERED_SKILLS`) & `voDangCatalog.ts:142-183` (`wudang_thai_cuc_vo_chieu`, `wudang_luong_nghi_hoa_kinh`, `wudang_chan_vo_that_tiet` w/ `floating_back_swords` at `:181`) resolve via `WorldCombatM2Bridge.ts:121-148` & `WorldVoDangMechanicsHelper.ts:129-250`.
- **UI:** `SectPanel.vue:65-285`, `SectEnrollCard.vue:50-163`, `dispatchM3Action.ts:35-65` drive enroll, duties, item unlocks, and 2-step betrayal (verified in `m3-gia-hung-and-thieu-lam.spec.ts:354-420`).

### 3. Stubbed / Unwired / Bugs Found
1. **Unused combat ports:** `combatGaugeHook.onCombatTick`/`onHitResolved` (`MartialSectKit.ts:66-67`) and `onChannelOpposedStatCheck` (`:77`) have 0 production callers; neither `thieuLamModule.ts` nor `voDangModule.ts` implements `onCombatTick`, `onHitResolved`, `elementChannelHook`, `professionSynergyHook`, or `marketIntelHook`.
2. **Offline hook split:** `OfflineProgressSystem.ts:110-176` never invokes `settleOfflineSectHooks` (instead `SessionCoordinatorHelpers.ts:141-149` calls it *after* `offlineSystem.settle`, so direct `OfflineProgressSystem.settle` callers skip sect offline hooks).
3. **Hardcoded rank floor:** `thieuLamModule.ts:62-71` defines 8 `RANK_FLOOR_PHAT_PHAP` entries, but `:295` hardcodes `RANK_FLOOR_PHAT_PHAP.tl_sa_di` because `SectOfflineSettlementContext` (`MartialSectKit.ts:98-102`) lacks `rankId` and `:288` ignores `ctx`.
4. **`weekBucket = 0` & NaN bug:** `thieuLamModule.ts:130` & `voDangModule.ts:125` default missing `params.utcWeekBucket` to `0` (`GameClock.ts:25-26` returns ~2968, `-1` at epoch), omit `Number.isFinite`, and lack `ctx.wallNowMs` fallback unlike `tryConsumeDailyChantDayBucket` (`MartialSectKit.ts:183-197`).
5. **SectPanel Rule A13 leak & rigid buttons:** `SectPanel.vue:40` hardcodes `activeBranch.value === 'tuc_gia'`; `:136-176` hardcodes 5 duty buttons, hiding Vo Dang's `patrol_mountain`/`bounty_escort_oath` (`voDangModule.ts:138`); `SectEnrollCard.vue:55` shows cooldown whenever `rejoinCooldownUntilMs > 0` without checking `nowMs`.
6. **Partial conversion purge:** `sectLifecycleHelpers.ts:115-121` clears equipped `cultivationId` on `purgeCultivationIds` without removing `shaolin_kim_cang_pha_tran` from `ownedCultivationHeartMethodIds`.

### 4. `tutienidle` Counterpart Delta
TTI `kiem-tu/` (1,423 prod / 2,761 test), `the-tu/` (804 prod / 530 test), and `KiemTuExecutor.ts` (600) / `TheTuExecutor.ts` (890) / `ThaiHuyenExecutor.ts` (1,333) use `PathWayDefinition` + `ActiveCapabilityGrant` (`KiemTuPath.ts:327-447`, `TheTuCapabilities.ts:21-103`) coupled to `PlayerData` and per-path stateful `SkillExecutor` classes hooking `EventBus` (`TheTuExecutor.ts:406-498`, `TheTuBatTuSurvival.ts:34-76`, `TheEconomy.ts:61-100`). HKH isolates sects via Rule A13 `MartialSectModule` + Zod `sectStateById` and generic declarative `CombatSkillDef` execution (`CombatBoxExecutor.ts:13-66`), leaving runtime `onCombatTick`/`onHitResolved` unused.

### 5. Top 3 Concrete Next Tasks
1. Pass `rankId` in `SectOfflineSettlementContext`, invoke `settleOfflineSectHooks` cleanly in `OfflineProgressSystem.settle`, and fix `thieuLamModule.ts:295` rank floor + `purgedCultivationIds` removal in `sectLifecycleHelpers.ts:115-121`.
2. Replace `weekBucket = 0` in `thieuLamModule.ts:130` and `voDangModule.ts:125` with a shared `tryConsumeWeeklyChoreWeekBucket` helper using `utcWeekBucket(wallNowMs)` + `Number.isFinite`.
3. Add declarative duty/branch-conversion metadata on `MartialSectModule` so `SectPanel.vue` removes `tuc_gia` hardcoding, renders Vo Dang duties (`patrol_mountain`, `bounty_escort_oath`), and compares `rejoinCooldownUntilMs` against `nowMs`.

---

## Owner 07 — 3 Môn phái chờ 3D (Cái Bang, Đào Hoa Đảo, Ngũ Độc)

- **Phiên Agent:** [Owner 07](conversation://8afcd37a-101c-42a0-81f5-a70ed522c11d) (`8afcd37a-101c-42a0-81f5-a70ed522c11d`)
- **Phạm vi file độc quyền:** `core/sect/modules/{cai_bang,dao_hoa_dao,ngu_doc}/`

**Owner 07 Audit — Pending-3D Sects (`cai_bang`, `dao_hoa_dao`, `ngu_doc`)**

### 1. HKH Owned Files & LOC (1,579 prod / 573 test; 2,152 total)
- `src/core/sect/modules/cai_bang/`: `caiBangCatalog.ts` (308), `caiBangModule.ts` (218) [526 prod]; `caiBangModule.test.ts` (229 test).
- `src/core/sect/modules/dao_hoa_dao/`: `daoHoaCatalog.ts` (303), `daoHoaModule.ts` (231) [534 prod]; `daoHoaModule.test.ts` (173 test).
- `src/core/sect/modules/ngu_doc/`: `nguDocCatalog.ts` (305), `nguDocModule.ts` (214) [519 prod]; `nguDocModule.test.ts` (171 test).

### 2. Already Live & Wired
All 3 implement Rule A13 strict Zod state, 2 cultivation + 3 combat boxes + 6 passives + 1 dual-seal affix each:
- **Cai Bang** (`caiBangModule.ts`): `o_y`/`tinh_y` branches, `1..9` `pouchCount`, `switch_branch_weekly` (`:91-139`), `combatGaugeHook` (`:49-71,197-204`, `0.04` DR at >=6 pouches), `marketIntelHook` (`:205-216`: `o_y` `-2` / `tinh_y` `+2` slots at `LocalConsignmentMarket.ts:47`; `canAccessShardIntelFeed` at `pouchCount>=3` checked by `SessionM6Actions.ts:81` -> `BestiaryBossTab.vue:48`).
- **Dao Hoa** (`daoHoaModule.ts`): `masteredProfessionCount` (`0..5`), `craft_jiu_hua_pill`, `combatGaugeHook` (`:56-77`, `0.05` DR at >=3), `elementChannelHook` (`:210-220`: `REVERSE_ELEMENT_CYCLE` `:27-33` wired in `WorldCombatDualSealHelper.ts:207-219`, plus `onChannelOpposedStatCheck`), `professionSynergyHook` (`:221-229`: `+5%/prof` up to `0.25` wired in `WuXingProfessionSystem.ts:233-239`; `bound_cuu_hoa_ngoc_lo_hoan` at `daoHoaCatalog.ts:23`).
- **Ngu Doc** (`nguDocModule.ts`): 5 natal Gu bugs (`nguDocCatalog.ts:23`), `docChuong` gauge (`:49-74`, `>80` gives `0.7` heal mult & `0.025` HP drain), `select_natal_bug`/`feed_natal_bug` (`24h`), `merchantPriceHook` (`:203-207`, `+20%` town tax via `MartialSectSystem.ts:311` -> `NpcInteractionAuthority.ts:80`), `pkComplianceHook` (`:208-212`, red-name relay exemption via `WorldTravelSystem.ts:98`).

### 3. Stubbed / Placeholder / Missing
- **0/9 bespoke 3D combat kits (36/36 skills stubbed):** `makeCaiBangSkill` (`caiBangCatalog.ts:76-136`), `makeDaoHoaSkill` (`daoHoaCatalog.ts:73-133`), and `makeNguDocSkill` (`nguDocCatalog.ts:74-134`) emit 1-stage stubs (`animKey:'attack'`, `animFrames:8`, `contactFrame:4`, `audioId:'gl_skill_empty_001'`, generic `vfx_slash_basic`/`vfx_wuxing_burst`). Combat uses `GenericCombatBoxExecutor` (`CombatBoxExecutor.ts:75-76`); `Ws3dVfxLayer` (`ws3dVfxLayer.ts:76-78,249-250`) has zero controllers for these 3 sects (`ws3dVfxDaCauQuyen.ts:1` is Vo Mon).
- **Missing GLBs/anims:** `public/assets/ws3d/weapons/` only has sword/saber/staff; `ws3dActorLayer.ts:31-43` and `ws3dActorUi.ts:296-305` lack `hidden_flute` & `dual_dagger` rigs/clips.
- **Unwired hooks/flags:** `onChannelOpposedStatCheck` (`daoHoaModule.ts:216`) and `getAdditionalBoundRecipeIds` (`:222`) have **0** runtime callers; `canAccessShardIntelFeed` only toggles a static `goldenWorldBosses` UI banner (`BestiaryBossTab.vue:48`), with no live shard feed or `open_beggar_intel` handler (`NpcInteractionAuthority.ts:101`). `natalBugFedUntilMs`, `bloodKillOrderActive`, `doanCanLenhActive`, and `antiVenomDesertionDebuffActive` never trigger/expire in gameplay (`betraySect` `MartialSectSystem.ts:189-223` omits them).
- **Week-bucket mismatch:** `GameClock.ts:25-27` (`utcWeekBucket`) and `HeartMethodSystem.ts:57-62` use Monday UTC, whereas `caiBangModule.ts:23,100`, `daoHoaModule.ts:25,107`, and `nguDocModule.ts:25,104` fall back to Thursday-aligned `Math.floor(wallNowMs/MS_PER_WEEK)` when `params.utcWeekBucket` is omitted.

### 4. `tutienidle` Counterpart Delta
- **Dao Hoa <- `PhapTuExecutor` KD-A (`Thuy Hoa Bat Dung`):** 2-phase `water->fire` hits (`PhapTuSkillSets.ts:382-584`, `PhapTuKimDanSkills.ts:75-209`) triggering `tuc_viem` burst + `convertPushGaugeToStaggerSeconds` + capped leech (`PhapTuSealAndFieldTickers.ts:277-356`) and delayed `PendingIceNovaState` (`PhapTuExecutor.ts:105-116`) transfer directly to Dao Hoa reverse-element payoffs, Spirit-check stagger, and MP drain (`daoHoaCatalog.ts:268-294`).
- **Ngu Doc <- `PhapTuExecutor` KD-B & `KiemTu` KD-B:** `duong_viem` (`wood->fire` DoT amp), `Moc Chung` 3-charge zones, `Hoa Lien` delayed lotuses (`PhapTuSealAndFieldTickers.ts:190-258,399-482,702-796`), plus `KiemTuKdBAndDotHelpers.ts:203-252` (`huyet_bang` stack conversion: 45% slow + 30%/15%-boss max-HP cut) fit Ngu Doc's 5 natal Gu DoTs and `van_co_an` heal-cut (`nguDocCatalog.ts:268-296`).
- **Cai Bang <- `PhapTuExecutor` LK/TC:** `hoa_an` ultimate scaling, `diem_the` stacks, `grantTrucCoAgileWardIfUnlocked`, and `ActiveFireTrailState` (`PhapTuExecutor.ts:118-126,146-158`, `PhapTuSealAndFieldTickers.ts:566-595`) port cleanly to Hang Long burst stacks (`caiBangCatalog.ts:270-299`) and Tuy Hoa fire trails.

### 5. Top 3 Next Tasks (Owner 07)
1. Replace `MS_PER_WEEK` fallback with `utcWeekBucket()`, enforce `natalBugFedUntilMs`/betrayal debuffs, and wire `onChannelOpposedStatCheck`, `getAdditionalBoundRecipeIds`, and live `canAccessShardIntelFeed`.
2. Replace all 36 8-frame stubs across the 9 boxes with bespoke multi-stage skills (TTI-inspired 2-phase reactions, DoT conversions, zones, fire trails) + tests.
3. Ship `hidden_flute`/`dual_dagger` GLBs & anims (`ws3dActorLayer.ts`/`ws3dActorUi.ts`) and `Ws3dVfxLayer` controllers for all 3 sects.

---

## Owner 08 — Cổng Đột phá & Đấu trường Tâm Ma 9 Đợt

- **Phiên Agent:** [Owner 08](conversation://ef7373ab-40bf-4970-947c-90ab9d6a4d83) (`ef7373ab-40bf-4970-947c-90ab9d6a4d83`)
- **Phạm vi file độc quyền:** `core/breakthrough/`, `game/breakthrough/`, `BreakthroughArenaHud.vue`

Owner 08 Audit — Breakthrough Gate & Tam Ma Arena

1. HKH Owned Files & LOC (1,530 prod / 465 test / 1,995 total)
- `src/core/breakthrough/`: `BreakthroughGate.ts` (258), `BreakthroughArenaHelpers.ts` (68), `BreakthroughArenaRuntime.ts` (380) = 706 prod; `BreakthroughArena.test.ts` = 283 test.
- `src/game/breakthrough/`: `BreakthroughArenaScene.ts` (118), `BreakthroughArenaRenderer.ts` (373) = 491 prod; `BreakthroughArenaRenderer.test.ts` = 129 test.
- `src/components/breakthrough/`: `BreakthroughArenaHud.vue` (333) = 333 prod; `breakthroughArenaUi.test.ts` = 53 test.

2. Already Live & Wired
- Gate & F5 checkpoint: `BreakthroughGate.ts:67-258` implements `evaluatePlayerBreakthroughGate`, `evaluateBreakthroughQuality` (`pham`..`vo_song`, +10 suppressed bonus), `beginBreakthroughAttempt` (captures `savedOverworldAnchor` and `activeBreakthroughCheckpoint`), `updateBreakthroughCheckpointProgress`, `settleBreakthroughSuccess` (idempotent 3-talent roll, Ordinary->Great Wisdom transform), and zero-penalty `retreatBreakthrough`. Wired via `SessionCoordinator.ts:198-216,313-345` and `SessionCoordinatorHelpers.ts:80-131,177-183`.
- 9-wave runtime: `BreakthroughArenaRuntime.ts:44-380` + `BreakthroughArenaHelpers.ts:23-68` run a 1000x800 elliptical dais (`WORLD_25D_GROUND_Y_RATIO`), enforce `BreakthroughPlayerSkillPort`, and step `mind_demon` (waves 1-3, M1/M2/M3 shield), `inner_fire` (4-6, shrinking ring + Qi Nodes), and `grandmaster_phantom` (7-9, parry window counter).
- Scene & HUD: `PhaserHost.ts:127-172` spawns `BreakthroughArenaScene` (`BreakthroughArenaScene.ts:17-118`) and `BreakthroughArenaRenderer` (`BreakthroughArenaRenderer.ts:49-373`) from `useWorldM2Controller.ts:61-105`; `WorldViewport.vue:328-333` mounts `BreakthroughArenaHud.vue:1-333`.

3. Stubbed / Simplified / Bugs Found
- Arena skips combat stack: `BreakthroughArenaRuntime.ts:228-244` (`handleCastSkill`) uses only `mpCost`, `cooldownSec`, `engageRangePx`, and `computeSkillDamageMultiplier(skill)` (`WorldCombatRuntime.ts:156-158`), skipping `CombatHitPipeline`, `RealtimeReactionAdapter`, multi-hit `stages` (`combat.ts:340`), crits/defense/seals, and `aimPoint` (`breakthrough.ts:74`, hardcoded `null` at `BreakthroughArenaRenderer.ts:233` and `BreakthroughArenaHud.vue:126`). `handleChannelSeal` (`BreakthroughArenaRuntime.ts:189-202`) is instant modulo cycling (`M1->M2->M3`) without channel progress or questions.
- `extremeChallenge` dropped after entry: `BreakthroughGate.ts:45,127-130` checks `extremeChallenge` for gate eligibility, then omits it from `activeBreakthroughCheckpoint` (`BreakthroughGate.ts:152-157`, `progression.ts:304-312`), `BeginBreakthroughResult` (`BreakthroughGate.ts:48-56`), and `BreakthroughArenaConfig` (`SessionCoordinatorHelpers.ts:103-112`); `CharacterProgressionPanel.vue:226` and `useWorldM2Controller.ts:65` never pass it.
- Raw `{{ seal }}` i18n leak: `BreakthroughArenaHud.vue:81` prints raw `{{ seal }}` (`M1`/`M2`/`M3` from `breakthrough.ts:26`) without `t(...)`; `BreakthroughArenaRenderer.ts:355` likewise draws raw `expectedMindDemonSeal`. Also `bossPackId` is hardcoded `'boss_tam_ma_tong_su'` (`BreakthroughArenaRenderer.ts:146`), and `BreakthroughArenaRenderer.test.ts:26` mocks `FilterMode.NEAREST` while `BreakthroughArenaRenderer.ts:168` sets `LINEAR`.
- Legacy Phaser 2D: `BreakthroughArenaScene.ts:3,17` and `PhaserHost.ts:138-159` launch a separate 2D `Phaser.Game` instead of rendering inside 3D WS3D (`src/game/ws3d/`).

4. `tutienidle` Counterpart Delta
- WP4 3-chapter realtime arena (`TribulationArenaController.ts:133-250`, `TribulationArenaTypes.ts:27-233`): composes `MindDemonChapterRuntime.ts` (tethered -70% armor, `tham`/`san`/`si` phantasm severing, Dao Heart steady/waver stacks), `FireTemperingChapterRuntime.ts` (shrinking safe ring, `line_pierce` sweeps, pointer-targeted `SpiritFireEyeState`), and `HeavenlyLightningChapterRuntime.ts` (Thien Uy pulses, volleys, destructible `LightningOrbState`, avatar cross-slashes, 1/3-beat `ClimaxParryState`, hit-stop stamps), mutating vitals via `EntityVitalsSystem`.
- FNV-1a witnesses: `TribulationCommitWitness.ts:26-146` and `GoldenCoreWitness.ts:5-20` fold seeds/chapters/strikes/checkpoints; HKH has no witness.
- Golden Core 9-turn & permadeath: `GoldenCoreRules.ts:22-39,319-670` + `GoldenCoreArenaWaves.ts:15-22` (`incremental` 1-9 form/shatter, `full_nine`, `hidden` 9-wave `'infinite'`) + `VanDaoEngine.ts:630-675` (`PERISHED` / `certainDeath`) + 3 Vue modals; HKH intentionally uses `zeroPenalty: true` retreat.

5. Top 3 Concrete Next Tasks
1. Wire `BreakthroughArenaRuntime` casts through `CombatHitPipeline`, `RealtimeReactionAdapter`, `stages`, and `aimPoint`; persist and apply `extremeChallenge`; replace raw `{{ seal }}` in `BreakthroughArenaHud.vue` and `BreakthroughArenaRenderer.ts` with i18n seal keys.
2. Replace `BreakthroughArenaScene.ts` / `BreakthroughArenaRenderer.ts` (`Phaser.Game`) with a 3D WS3D dais presenter in `src/game/breakthrough/` supporting pointer aim and 3D phase telegraphs.
3. Add FNV-1a outcome witness verification in `BreakthroughGate.ts` and upgrade phase hazards (sever progress/punish, fire sweeps, multi-beat parry, per-phase boss visuals).

---

## Owner 09 — Bản đồ Thế giới, Dịch trạm, Quái & NPC

- **Phiên Agent:** [Owner 09](conversation://08481c88-0f74-46c3-99e4-aef104cae223) (`08481c88-0f74-46c3-99e4-aef104cae223`)
- **Phạm vi file độc quyền:** `core/{world,npc}/`, `data/{maps,world,enemies}/`, `RelayTravelModal.vue`, `NpcDialogOverlay.vue`, `WorldHudHeader.vue`, `useWorldM3Controller.ts`

# Owner 09 Audit: World Maps, Relays, Spawns & NPCs

## 1. HKH Owned Files & LOC
- `src/core/world/` — 6 prod (965 LOC): `WorldMapContract.ts` (138), `WorldZoneRegistry.ts` (91), `WorldZoneGraph.ts` (163), `WorldTravelSystem.ts` (110), `WorldMovementSystem.ts` (331), `mcsBundleAdapter.ts` (132); 4 tests (598 LOC): `mcsBundleAdapter.test.ts` (81), `WorldMovementSystem.test.ts` (98), `WorldTravelSystem.test.ts` (250), `WorldZoneGraph.test.ts` (169).
- `src/core/npc/` — 1 prod (139 LOC): `NpcInteractionAuthority.ts`; 1 test (184 LOC): `NpcInteractionAuthority.test.ts`.
- `src/data/maps/` — 11 TS manifests (1,270 LOC) + 11 `*.bundle.json` (49,896 LOC).
- `src/data/world/` — 1 prod (104 LOC): `giaHungTownCatalog.ts`.
- `src/data/enemies/` — 2 prod (337 LOC): `wave1Mobs.ts` (245), `wave4WorldSpawns.ts` (92); 2 tests (150 LOC): `wave1Mobs.test.ts` (62), `wave6WildernessSpawns.test.ts` (88).
- `src/components/world/` (owned 5) — 5 prod (856 LOC): `RelayTravelModal.vue` (218), `NpcDialogOverlay.vue` (133), `WorldHudHeader.vue` (116), `useWorldM3Controller.ts` (289), `dispatchM3Action.ts` (100).
- **Totals:** 26 prod TS/Vue files (3,671 LOC) + 11 JSON bundles (49,896 LOC); 7 unit tests (932 LOC) (+ `tests/architecture/mcsBundleParityAndM1Lore.test.ts` 229 LOC).

## 2. Already Live & Wired
- **11 Zones & MCS:** `DEFAULT_PRODUCTION_ZONE_ENTRIES` (`giaHungTownCatalog.ts:76-88`) loads all 11 `1.0.0-mcs` bundles via `adaptMcsCompiledBundle` (`mcsBundleAdapter.ts:95-132`) into `WorldZoneRegistry.ts:22-35`.
- **Relays & BFS:** 11 relay stations unlock via `unlockNearbyRelayStations` (`WorldTravelSystem.ts:49-68`), fast-travel with `satKhi`/`pkComplianceHook` checks (`WorldTravelSystem.ts:70-110`, `RelayTravelModal.vue:33-108`), and route bidirectionally via `findZoneRoute` (`WorldZoneGraph.ts:125-163`).
- **NPCs:** 59 `WorldNpcPlacementDef` placements across 10/11 manifests (`roadSoCapZoneManifest.ts:97` has 0) with 59/59 `vi.json` keys; `interactWithZoneNpc` (`NpcInteractionAuthority.ts:106-139`) enforces proximity, arena, `requiredSectId`, orthodox `satKhi`, and `merchantPriceHook`. `public/assets/ws3d/actors/manifest.json` lists 39 actor packs (34 `npc_*` GLBs + 2 hero + 3 mob/boss).
- **Enemies:** 3 templates (`wave1Mobs.ts:31-89`) and 9 spawn groups across 3 zones (`wave1Mobs.ts:91-245`, `wave4WorldSpawns.ts:11-92`).

## 3. Stubbed / Missing / Bugs Found
1. **8/11 zones have 0 spawns:** `getWorldSpawnsForZone` (`wave1Mobs.ts:241-245`) and `getWave4WorldSpawnsForZone` (`wave4WorldSpawns.ts:86-92`) only cover `zone_starter_courtyard`, `road_so_cap_giang_nam`, and `road_hiem_dia_tay_nam`; all 11 `.bundle.json` files only hold `spawns: [safe_spawn]`.
2. **Sparse enemy roster:** 3 HKH templates (`wave1Mobs.ts:31-89`) vs 83 runtime templates in TTI (`Enemies.ts:8-13`; 89 raw `id:` keys incl. 6 buff sub-ids).
3. **`traversePortal` misses `unlockStoryFlag`:** `WorldTravelSystem.ts:22-47` checks `portal.requiredStoryFlag` (`:37`) but omits `targetZone` lookup and `unlockStoryFlag`/`defaultUnlocked`/`unlockedZoneIds` checks enforced in `WorldMovementSystem.usePortal` (`WorldMovementSystem.ts:285-330`); `WorldZoneGraph.ts:92-95` also skips `targetZone.unlockStoryFlag`.
4. **`_storyFlags` ignored in collision:** `isZonePointBlocked` (`WorldMovementSystem.ts:153-192`) accepts `_storyFlags` (`:158`) and receives `worldState.storyFlags` (`:222,255,271`) without reading it.
5. **Beggar intel gate unwired:** `NpcInteractionAuthority.ts:100-101` returns `open_beggar_intel` unconditionally (no `marketIntelHook`/sect/fee check), and `useWorldM3Controller.ts:213-221` + `NpcDialogOverlay.vue:49-64` render static `dialogKey` prose only (same for `magistrate` at `NpcInteractionAuthority.ts:103`). Also 0 `npcs` in all 11 `scene3d.json`, and 0 unit tests for owned `src/components/world/` files.

## 4. tutienidle Counterpart Delta
- TTI totals: `core/world` 20 prod/10,127 LOC (16 tests/5,471), `core/enemy` 7 prod/975 LOC (4 tests/492), `data/world` 17 prod/33,293 LOC (6 tests/2,111), `data/enemy` 6 prod/2,441 LOC (6 tests/723).
- **World/Nav:** TTI has 25 zones (`WorldZoneCatalog.ts:20-23`), procedural `ForestWildernessGenerator.ts` (1,458 LOC), Weighted Dijkstra `planCrossZoneRoute` (`navigation/WorldZoneGraph.ts:98-378`), `MovementArbiter.ts` leases, `WorldMotionController.ts` inertia/turn-rate, and `WorldSpatialIndex.ts:189-229` proximity priority vs HKH's 11 MCS zones, unweighted BFS, and axis-slide.
- **Enemies/NPCs:** TTI has 83 enemies (`MortalEnemies.ts` 57, `FoundationEnemies.ts` 22, `GoldenCoreEnemies.ts` 2, `HiddenBeasts.ts` 2) with phases/enrage/drops and `WorldEncounterAdapter.ts` (`ClaimResourcePool`), plus branching `dialogueNodes`, `isWorldNpcVisible` (`WorldNpcCatalog.ts:80-105`), and ambient villagers (`mortalArcNpcs.ts:1453-1524`).

## 5. Top 3 Owned Next Tasks
1. **Unify portal & storyFlag gates:** Enforce `targetZone.unlockStoryFlag`/`defaultUnlocked` in `WorldTravelSystem.ts:22-47` and `WorldZoneGraph.ts:92-95`, wire `storyFlags` blockers in `WorldMovementSystem.ts:153-192`, and test in `WorldTravelSystem.test.ts` + `WorldZoneGraph.test.ts`.
2. **Wire `beggar_intel` gate & overlay:** Add `marketIntelHook`/fee gating in `NpcInteractionAuthority.ts:9-104`, handle intel actions in `useWorldM3Controller.ts:193-222` & `NpcDialogOverlay.vue:49-65`, and test in `NpcInteractionAuthority.test.ts`.
3. **Expand enemies & zone spawns:** Author Tier 0-3 enemy templates and walkable `WorldEnemySpawnSpec` clusters in `src/data/enemies/` for unpopulated zones, verified against anchor buffers in `wave6WildernessSpawns.test.ts`.

---

## Owner 10 — Trang bị, Bảo thạch Ngũ Hành, Bộ & Thương nhân

- **Phiên Agent:** [Owner 10](conversation://a4bd700b-3a3e-48e2-aded-b16c402392a8) (`a4bd700b-3a3e-48e2-aded-b16c402392a8`)
- **Phạm vi file độc quyền:** `core/equipment/`, `data/{equipment,shops}/`, `EquipmentPanel.vue`, `MerchantPanel.vue`

**Owner 10 Audit: Equipment, Gems, Sets & NPC Merchant**

1. **HKH Owned Files & LOC (total / non-blank)**
- `src/core/equipment/` (4): Prod `801/732` — `EquipmentSystem.ts` (`385/356`), `EquipmentSetCombatRunner.ts` (`367/331`), `UnarmedMastery.ts` (`49/45`); Test `167/153` — `EquipmentSystem.test.ts` (`167/153`).
- `src/data/equipment/` (2): Prod `403/386` — `equipmentSetsCatalog.ts` (`186/178`), `gemsAndItemsCatalog.ts` (`217/208`).
- `src/data/shops/` (1): Prod `141/137` — `starterMerchantCatalog.ts` (`141/137`).
- `src/components/equipment/` (3): Prod `537/512` — `EquipmentPanel.vue` (`356/340`), `MerchantPanel.vue` (`181/172`); Test `65/61` — `equipmentPanels.test.ts` (`65/61`).
- **Total:** 10 files, `2,114` LOC (`1,882` prod / `232` test).

2. **Already Live & Wired**
- **7 Slots incl. Mount #7:** `createDefaultEquipmentSlice` (`EquipmentSystem.ts:51-69`), `mount` `moveSpeedMultiplier` (`gemsAndItemsCatalog.ts:181-184`), mount socket block (`EquipmentSystem.ts:238,258`), UI (`EquipmentPanel.vue:83-102`).
- **Slot Enhance:** `enhanceEquipmentSlot` (`EquipmentSystem.ts:139-151`) & `getSlotEnhanceScale` (`71-74`) wired via `aggregateEquipmentStatModifiers` (`312-332`), `SessionCoordinator.ts:266`, `dispatchM2Action.ts:191`.
- **Gear Ops & Bag:** `equipItemFromBag` (`EquipmentSystem.ts:105-125`), `unequipSlotToBag` (`127-137`), `washEquipmentSubAffixes` (`161-190`), `refineEquipmentItem` (`192-209`), `dissolveBagEquipment` (`211-231`), wired in `SessionCoordinator.ts:264-271` & `EquipmentPanel.vue:195-225`.
- **10 Wu Xing Gems:** `WU_XING_GEM_CATALOG` (`gemsAndItemsCatalog.ts:50-103`, `sinh_mach` `hpRegenPerSecond` `:63`), `socketGemOnEquippedSlot`/`unsocketGemFromEquippedSlot`/`resolveEffectiveSocketedGems` (`EquipmentSystem.ts:233-280`), wired in `WorldCombatM2Bridge.ts:160,241` & `EquipmentPanel.vue:113-130,185-192,228-239`.
- **12 Sets (36 bonuses) + Runner:** `EQUIPMENT_SET_CATALOG` (`equipmentSetsCatalog.ts:41-186`), `resolveEquippedSets` (`EquipmentSystem.ts:282-310`, bare-handed 5=6 `:302`), `EquipmentSetCombatRunner` (`EquipmentSetCombatRunner.ts:46-367`), wired in `WorldCombatM2Bridge.ts:91,108-114,242,296-375`.
- **UnarmedMastery:** `UnarmedMastery.ts:8-49` wired in `EquipmentSystem.ts:297,380`, `SessionM2Actions.ts:261`, `WorldCombatM2Bridge.ts:245-247`, `WorldCombatM2Hook.ts:123`, `WorldCombatRuntime.ts:325,347`.
- **StarterMerchant + UI:** `STARTER_MERCHANT_CATALOG` (`starterMerchantCatalog.ts:7-141`) & `buyFromStarterMerchant` (`EquipmentSystem.ts:334-374`) wired via `SessionM2Actions.ts:387`, `WorldM2DrawerHost.vue:35-39,218,293`, `MerchantPanel.vue:1-181`.

3. **Stubbed / Missing / Bugs Found**
- **`han_suong_4` & `ban_thach_4`:** `equipmentSetsCatalog.ts:91,123` omit `passiveModifiers` while declaring `durationSec` (`2.5`/`2`); `tryTrigger` (`EquipmentSetCombatRunner.ts:89`) skips `activeBuffs`, leaving durations dead.
- **Merchant Gaps:** `starterMerchantCatalog.ts:7-134` stops at one Tier-1 (`innate`) sword (`:123-133`), omits Tier 2-3 gear, and omits `dual_dagger` & `hidden_flute`.
- **Unclaimable `overflowQueue`:** `EquipmentPanel.vue:175-182` only prints count; `claimOverflowToBag` (`EquipmentSystem.ts:95-103`) is unexported and only called inside `dissolveBagEquipment:229`.
- **Wash/Refine/Bag/UI Gaps:** `washEquipmentSubAffixes` (`EquipmentSystem.ts:161-190`) lacks locks, preview/commit, and duplicate-stat exclusion, and has dead `stat === 'speed'` (`:179`, absent from `SUB_AFFIX_POOL_KEYS:105-118`). `refineEquipmentItem` (`:192-209`) only upgrades rarity. Missing `AutoDissolveFilterRule`, batch dissolve, `locked`/`favorite`, per-instance set unlock, and `MaterialBag` (`materials:{}` at `:66`). `EquipmentPanel.vue:44-59,155` omits bare-handed 5=6 highlighting; bag rows (`:195-205`) hide rarity/tier/subAffixes; gem `forgeEffect` (`gemsAndItemsCatalog.ts:50-95`) has no forge consumption hook.

4. **`tutienidle` Counterpart Delta**
- TTI spans 94 files / `17,272` LOC (`8,157` prod / `9,115` test): `equipment` (`6,807/7,875`), `drop` (`529/656`), `item` (`144/142`), `material` (`669/442`), `inventory` (`8/0`).
- TTI features missing in HKH: `EquipmentBag.ts:66-389` (soft-cap auto-dissolve, 500 hard cap, `AutoDissolveFilterRule`, `EQUIPMENT_PROTECTION_CAP=10`, per-instance set unlock, `claimPendingOverflowEquipments`), `EquipmentWash.ts:367-550` & `EquipmentRefine.ts:101-246` (4/3 locks, ticket preview/commit, +5-20% value refine), `EquipmentDissolve.ts:49-189` (batch dissolve + `quoteDissolveRewards`), `GemCombatRuntime.ts:46-679` (3 Spirit Seals + `1.10x` resonance), `MaterialBag.ts:14-392` (100x1000 stacks + v2 receipts), `QuickEquipEvaluator.ts:64-184`, `resolveDrops.ts:143-232` (mob drops, excluded by design in HKH). HKH uniquely adds `mount` slot #7, `UnarmedMastery`, silver merchant, and real-time `EquipmentSetCombatRunner`.

5. **Top 3 Concrete Next Tasks**
1. Expand `starterMerchantCatalog.ts` across Tiers 0-3 (`postnatal`..`great_grandmaster`), all 7 slots, and `dual_dagger`/`hidden_flute` weapons + tests.
2. Fix `han_suong_4` & `ban_thach_4` timed effects (`equipmentSetsCatalog.ts:91,123`, `EquipmentSetCombatRunner.ts`) and bare-handed 5=6 active-set pill in `EquipmentPanel.vue:44-59,155`.
3. Export `claimOverflowToBag`, add wash locks/dedupe + `AutoDissolveFilterRule` + batch dissolve (`EquipmentSystem.ts`), and expose overflow claim, wash locks, and item stats/subAffixes in `EquipmentPanel.vue`.

---

## Owner 11 — Thần binh Bản mệnh & 13 Danh hiệu Minh Ký

- **Phiên Agent:** [Owner 11](conversation://57560b22-0263-4ee7-aec8-37ee1ca9d7c9) (`57560b22-0263-4ee7-aec8-37ee1ca9d7c9`)
- **Phạm vi file độc quyền:** `core/natal-weapon/`, `data/natal-weapon/`, `NatalWeaponPanel.vue`, `NatalMingJiSection.vue`

**Owner 11 Audit: Natal Weapon & 13 Ming Ji Inscriptions (Read-Only)**

### 1. HKH Owned Files & LOC
- **Prod (5 files, 1,153 LOC):**
  - `src/core/natal-weapon/MingJiSystem.ts` (162)
  - `src/core/natal-weapon/NatalWeaponSystem.ts` (212)
  - `src/data/natal-weapon/natalWeaponCatalog.ts` (235)
  - `src/components/natal-weapon/NatalWeaponPanel.vue` (311)
  - `src/components/natal-weapon/NatalMingJiSection.vue` (233)
- **Test (1 owned file, 278 LOC):**
  - `src/core/natal-weapon/NatalWeaponAndMingJi.test.ts` (278)
- *(Cross-domain wiring/tests exist in `src/core/contracts/natalWeapon.ts` [153], `src/services/save/slices/natalWeaponSlice.ts` [23], `src/components/world/WorldM4Ui.test.ts` [367], `tests/e2e/m4-natal-weapon-professions-market.spec.ts` [390].)*

### 2. Already Live & Wired
- **5 Types / 3 Paths / 4 Stages / 5 Grades:** `natalWeaponCatalog.ts:16-148` & `NatalWeaponSystem.ts:42-212` implement 5 archetypes (`sword`, `blade`, `gauntlet`, `staff`, `seal`), 3 forging paths (`attack`, `defense`, `control`) with 4 line specs, 4 stages (realm `postnatal..great_grandmaster`, level `1/3/6/9`, `tinh_luyen_thiet`/`doan_bao_thach` gates), 5 grades (`pham..tien`, `1.0..1.6x`), Lv 1–12 EXP, and non-destructive swaps.
- **13 Ming Ji & Crystallization:** `MingJiSystem.ts:15-162` & `natalWeaponCatalog.ts:182-235` define 13 Wuxia characters, 10 telemetry fields (`damageByElement` [6], `reactionsTriggered`, `wardAbsorbed`, `directHpLost`, `effectiveHeal`, `killsTotal`, `professionCraftsByElement` [5], `convoysCompleted`, `sectDutiesCompleted`, `lethalGuardsTriggered`), Stage 2 25% #1 preview (`NatalWeaponSystem.ts:196-210`), and Stage 3+ permanent Top-3 lock.
- **Wiring & Save:** Save v1 schema/validator (`natalWeapon.ts:40-104`, `natalWeaponSlice.ts:9-23`, `SaveCoordinator.ts:68,97,141`, `SessionRestoreHelper.ts:85,128,185`). Combat stats/hooks wired via `WorldCombatM2Bridge.ts:255-261`, `WorldCombatM4Helper.ts:52-230`, `WorldCombatM2Hook.ts:156-258`; profession/convoy-craft/sect-duty/achievements wired via `WuXingProfessionSystem.ts:170-173`, `SessionCoordinator.ts:279` (`SessionM4Actions.ts:125-128`), `AchievementSystem.ts:111,120,129,165`.
- **Lethal Guard, Spirit Strike & Visuals/UI:** Stage 3+ Lethal Guard (`15%` maxHp revive, `3.0s` invuln, `60.0s` CD) in `WorldCombatM4Helper.ts:28-30,173-191` & `WorldCombatHitResolver.ts:305,429`. Stage 4 `3.0s` `0.45x` Spirit Strike in `WorldCombatCastHelper.ts:304-306` & `WorldCombatM4Helper.ts:92-171`. Stage 3+ `natalWeaponVisual` (`WorldCombatSnapshot.ts:67-70`) drives `spiritOrb` (`ws3dActorLayer.ts:68,395`, `ws3dActorCanvas.ts:245-290`). UI live in `NatalWeaponPanel.vue`, `NatalMingJiSection.vue`, `WorldM2DrawerHost.vue:41-42,243`.

### 3. Stubbed / Missing / Bugs Found
1. **Incomplete Ming Ji Telemetry & Guard Bypasses:**
   - Manual M7 convoy delivery (`SessionM7Actions.ts:298-307`) never calls `recordMingJiProfessionTelemetry(..., { convoys: 1 })` (only profession `mode:'convoy'` recipes do at `WuXingProfessionSystem.ts:172`).
   - Reaction damage/heals (`WorldReactionPayoffExecutor.ts:65,176`), melee parry ripostes (`WorldParrySystem.ts:146-174`), DoT ticks (`WorldTimedStatusSystem.ts:332`), Yang-mark heals (`WorldBaguaAndYinYangTracker.ts:255`), leech (`CombatHitPipeline.ts:387-390`), and HP regen (`WorldCombatPlayerOps.ts:76`) bypass `WorldCombatM2Hook.ts:196,258`, never updating `damageByElement` or `effectiveHeal`.
   - `WorldCombatCastHelper.ts:253-260` (`onHostileHitPlayer`) neither logs `directHpLost`/`wardAbsorbed` nor checks `shouldNegateEnemyStrike`/`tryTriggerLethalGuard`.
2. **Spirit Strike Reaction Dead-End & VFX Mismatch:**
   - `WorldCombatM4Helper.ts:146-158` discards `reactionAdapter.resolveHitPhase(...)`'s return value, so Spirit Strike reactions never execute `executeWuXingReactionPayoff`, emit reaction VFX, or increment `reactionsTriggered`.
   - `buildSpiritStrikeVfx` (`WorldCombatM4Helper.ts:245`) hardcodes `element: 'physical'` instead of `strikeElement` and emits only floating numbers (no strike projectile/burst). `tryTriggerNatalLethalGuard` (`173-191`) emits zero shield/callout VFX.
3. **3D Visual & Panel Gaps:**
   - `ws3dActorCanvas.ts:25-31` `SPIRIT_WEAPON_HEX` defines `fan` instead of `'gauntlet'` (`gauntlet` falls back to sword cyan).
   - `createSpiritOrbMesh` (`ws3dActorCanvas.ts:245-269`) renders a single generic `Octahedron`+`Ring` for all 5 types/stages instead of weapon-distinct 3D forms.
   - `NatalWeaponPanel.vue` omits resolved stat modifier lines (archetype, path Lines 1–4, Ming Ji bonuses) and Stage 3/4 passive skill summaries.

### 4. `tutienidle` Counterpart Delta
- TTI (`Artifact.ts:12-23`, `ArtifactDomain.ts:15`, `ArtifactProgression.ts:51-66,164-349`, `ArtifactLifecycleStage.ts:104-435`) gates 4 pathway-locked artifacts behind `golden_core`, separates realm-unlocked passive lines (25% HP / encounter-reset Lethal Guard), and runs a rich stance-aware `subgun` (Lv3/6/9/12 hooks, 5th-cycle AoE climax, ward-break restore, slow/root, MingWen side-effects in `WorldArtifactCombatController.ts:154-618`) plus spirit speech bubbles and 2.5D UI projection (`ArtifactPanel.vue:241-250`).
- TTI Ming Ji (`MingJiTypes.ts:55-164`, `MingJiBattleTracker.ts:66-376`, `MingJiTelemetryCollector.ts:64-613`, `MingJiInscriptionResolver.ts:35-322`) captures EventBus turn-battle damage/healing/absorption across 3 frozen epoch snapshots and auto-picks 1 of 13 Xianxia characters (`phap/tran/phu`) with `1.00..1.35x` artifact scaling; HKH streamlines to 10 Wuxia telemetry counters with player Top-3 choice (`tieu/hiep/tuu`), free 5-type swaps, and Lv1–12+Grade scaling.

### 5. Top 3 Concrete Next Tasks
1. **Fix Spirit Strike & Ming Ji Telemetry Gaps:** Execute `executeWuXingReactionPayoff` on Spirit Strike reactions, pass `strikeElement`/Lethal Guard VFX, record M7 `convoy_deliver`, capture reaction/DoT/riposte/leech/hostile-projectile telemetry, and wire `shouldNegateEnemyStrike`/`tryTriggerLethalGuard` into `onHostileHitPlayer`.
2. **Fix `gauntlet` Color & Weapon-Distinct Floating Visuals:** Replace `fan` with `gauntlet` in `SPIRIT_WEAPON_HEX` and upgrade `createSpiritOrbMesh` in `ws3dActorCanvas.ts` to render distinct Stage 3/4 geometries for all 5 weapon types plus Spirit Strike beam/hit VFX.
3. **Surface Resolved Stats in `NatalWeaponPanel.vue` & Expand Tests:** Display live resolved archetype/path/Ming Ji stat modifiers and Stage 3/4 combat perks in UI, and add unit/integration tests for Spirit Strike reaction payoffs, `convoy_deliver`, hostile-projectile Lethal Guard, and `gauntlet` visual state.

---

## Owner 12 — Ngũ Hành Bách Nghệ & Chế tác

- **Phiên Agent:** [Owner 12](conversation://22af7903-495b-490b-9dc0-d566bc959ee4) (`22af7903-495b-490b-9dc0-d566bc959ee4`)
- **Phạm vi file độc quyền:** `core/profession/`, `data/professions/`, `Profession*.vue`, `useWorldM4Controller.ts`

**Owner 12 Audit — Wu Xing Professions & Bach Nghe Crafting (Read-Only)**

### 1. HKH Owned Files & LOC (11 files, 2,602 LOC)
- **Prod (10 files, 2,054 LOC):**
  - Core (479): `src/core/profession/WuXingProfessionSystem.ts` (390), `SharedResourceWorld.ts` (89)
  - Data (539): `src/data/professions/wuXingProfessionCatalog.ts` (277), `wuXingWorldNodes.ts` (262)
  - UI/Ctrl (1,036): `src/components/profession/ProfessionMarketPanel.vue` (152), `ProfessionCraftTab.vue` (385), `ProfessionNodesTab.vue` (154), `ProfessionActiveJobsBox.vue` (118), `ProfessionConsumablesBox.vue` (132), `src/components/world/useWorldM4Controller.ts` (95)
- **Test (1 file, 548 LOC):** `src/core/profession/WuXingProfessionAndMarket.test.ts` (548; also covers Market/Save).

### 2. Already Live & Wired
- **0-Stamina Wu Xing Core:** `getEquippedProfessionElement` (`WuXingProfessionSystem.ts:53-57`) binds strictly to Slot 3 (`equippedHeartMethods.professionId`); E2E/unit invariant keeps `staminaCurrent === 480` (`WuXingProfessionAndMarket.test.ts:66,99,157,247`).
- **Catalog & Nodes:** 17 recipes across 5 elements (`wuXingProfessionCatalog.ts:10-226`: 4 Metal, 4 Wood, 4 Water, 3 Fire, 2 Earth `convoy` capped at 5/day UTC `WuXingProfessionSystem.ts:215-229`) + 18 world nodes across 11 zones (`wuXingWorldNodes.ts:7-224`, unlimited & 90–120s contested).
- **Jobs, Rewards & Buffs:** `startTimedProfessionJob` (`WuXingProfessionSystem.ts:189-255`) applies `professionSynergyHook` (`:231-238`); `stepProfessionJobs` (`:257-268`) matures finite jobs (`ready_to_claim`) with no auto-loop; `claimMatureProfessionJob` (`:270-302`) grants materials, equipment, UTC-capped silver (`:158-164`), Prof EXP, Qualification & NatalWeapon/MingJi XP (`:165-173`). `consumeProfessionItem` (`:339-378`) applies 3 consumables (`wuXingProfessionCatalog.ts:232-273`) and blocks alcohol (`my_tuu_ngo_dao`) for Xuat Gia via `blocksAlcoholConsumables` (`:351-356`).
- **UI:** `ProfessionMarketPanel.vue:25-93` wires Craft/Nodes/ActiveJobs/Consumables tabs via `useWorldM4Controller.ts:63-87` (auto-walks on `out_of_range` `:69-76`).

### 3. Stubbed / Missing / Bugs Found
- **`raise_sub_roll` Bug:** `craftBatchEquipmentOutput` (`WuXingProfessionSystem.ts:117-125`) lumps `raise_sub_roll` with `boost_affix_group`, scaling `baseModifiers` flat x1.25 while ignoring `forgeEffect.targetTags` (`gemsAndItemsCatalog.ts:54-94`) and leaving `subAffixes` empty (`:107-116`, `gemsAndItemsCatalog.ts:213`). `executeManualProfessionCraft` (`:304-337`) omits `assistGemId`/`targetSetId`.
- **Lv2 Content Ceiling & Unpruned Jobs:** `MAX_PROF_LEVEL = 15` (`WuXingProfessionSystem.ts:35`), yet all 17 recipes stop at `requiredProfLevel <= 2` (`wuXingProfessionCatalog.ts:18,43,56,218`) and `tierIndex <= 1`; `ProfessionCraftTab.vue` never gates buttons by level/element; `'claimed'` jobs never prune from `activeJobs`.
- **Stub Minigame:** `ProfessionCraftTab.vue:67-73,231-239` uses an `<input type="range">` defaulting to `0.85` (instant `qualityBonus = 1` at `WuXingProfessionSystem.ts:327`).
- **`LocalSharedResourceWorld` Mock:** `SharedResourceWorld.ts:38-89` uses client-local `contestedNodeReadyAtMs` (`:70-75`), no shard sync, and no offline gathering.
- **Missing TTI Systems:** Dong Phu (`building/`), Herb Garden (`garden/`, `herbalist/`), Mining Match-3 (`miner/`), Spirit Vein (`vein/`, `linh/`), Fire-Control Alchemy (`alchemy/`, `pill/`), Glyph Talisman (`talisman/`), Gem Formation (`formationMaster/`), Companions (`companion/`).

### 4. tutienidle Counterpart Delta & Wuxia Adaptation Priority
TTI spans ~32.3k prod / ~17.9k test LOC across 13 folders (8 Xianxia professions + perks/buildings/companions) vs HKH's 2.05k prod LOC:
- **High Fit (Adopt Core Engines, Wuxia-Themed):**
  1. `ManualAlchemySystem.ts:104-144` heat-drift/stability physics -> Wuxia Hearth/Tea/Brew & Forge minigame.
  2. `ArtisanRollHelpers.ts:65-210` + `ArtisanSystem.ts:120-309` -> real `subAffixes` rolling & distinct `raise_sub_roll`/`boost_affix_group`.
  3. `MiningMatch3Engine.ts:1-102` (6x6 cascade) -> contested Metal/Earth ore-vein minigame.
- **Medium Fit (Phase Later):** `GrottoGardenEngine.ts:28-101` (3x3 Sheng/Ke herb plots) & `FormationCalculator.ts:31-160` (Wu Xing Forge/Depot Array), stripped of Spirit Stone/Qi terminology.
- **Low Fit / Defer:** `GlyphRecognizer.ts:112-159` (Daoist talisman ink), `BuildingSystem.ts:113-154` (idle currency printer risks `SilverLedger` cap), `CompanionWorkRules.ts:51-160` (until discipleship exists).

### 5. Top 3 Concrete Next Tasks (Owner 12)
1. **Fix Gem Forge Assist & Sub-Affix Rolling (`WuXingProfessionSystem.ts:85-126,304-337`):** Implement `subAffixes` rolling and distinct `raise_sub_roll`/`boost_affix_group` (`targetTags`), wire assist gem/set into manual craft, prune claimed jobs, and add tests.
2. **Replace Slider Stub (`ProfessionCraftTab.vue:229-248`):** Build headless Wu Xing Fire-Control / Forge-Tempering minigame engine computing real `minigameScore01`.
3. **Expand Catalog Lv3–15 (`wuXingProfessionCatalog.ts:10-226`):** Add T2–T4 recipes, Lv3–15 progression perks, higher-tier consumables/convoys, and UI level/element gating.

---

## Owner 13 — Kinh tế Bạc khóa & Chợ Ký gửi (10% thuế)

- **Phiên Agent:** [Owner 13](conversation://a4cc6717-8807-4e45-bedc-2f2bfac9609d) (`a4cc6717-8807-4e45-bedc-2f2bfac9609d`)
- **Phạm vi file độc quyền:** `core/{economy,market}/`, `ConsignmentMarketTab.vue`

**Owner 13 Audit: Silver Economy & Consignment Market**

### 1. HKH Owned Files & LOC (Prod vs Test)
- **Production (4 files, 765 LOC):**
  - `src/core/economy/SilverLedger.ts` (88 LOC)
  - `src/core/market/ConsignmentMarketPort.ts` (78 LOC)
  - `src/core/market/LocalConsignmentMarket.ts` (266 LOC)
  - `src/components/profession/ConsignmentMarketTab.vue` (333 LOC)
- **Tests (0 dedicated owned files):** No unit test files exist in `src/core/economy/` or `src/core/market/`. Indirect coverage lives in `src/core/profession/WuXingProfessionAndMarket.test.ts:284-468`, `src/core/sect/modules/cai_bang/caiBangModule.test.ts:22-141`, `src/core/stats/JianghuProfile.test.ts:93-137`, `src/components/world/WorldM5Ui.test.ts:222-229`, and `tests/e2e/m4-natal-weapon-professions-market.spec.ts:288-344`.

### 2. Already Live & Wired
- **SilverLedger UTC+0 daily realm cap:** `SilverLedger.ts:14-88` computes `getUtcDayBucket` (`86_400_000` ms), resets `dailyGeneralEarned` on rollover (`:28-35`), enforces `GENERAL_SILVER_DAILY_CAP_BY_REALM[realmId]` (`200..10_000`, `src/core/contracts/professionEconomy.ts:23-30`), and bypasses caps for `market_sale`/`market_refund` (`SilverLedger.ts:58-71`). Wired across combat (`SessionCoordinatorHelpers.ts:190`), quests (`WuxiaRewardApplier.ts:27-34`), claims (`ClaimResourcePool.ts:145-152`), professions (`WuXingProfessionSystem.ts:160-163`), convoy PvP (`ConvoyEscortPvpSystem.ts:105-112`), and M4 settle/snapshot (`SessionM4Actions.ts:114,138,148`).
- **ConsignmentMarketPort & LocalConsignmentMarket:** `ConsignmentMarketPort.ts:32-78` defines the port; `LocalConsignmentMarket.ts:24-266` implements `10%` tax (`:163-164`), `2%->1%` reputation-scaled upfront deposit (`:93-94`, `JianghuProfile.ts:113-135`, refunded in sale mail `:170,248-257`), `48h` listing TTL (`:127,201-223`), `7d` mail TTL (`:173,217,234`), `10..15` slot cap (`:37-57`) wired to Cai Bang `marketIntelHook` (`-2` `o_y` / `+2` `tinh_y`, `caiBangModule.ts:205-210`), `bound_*` guard (`LocalConsignmentMarket.ts:101-103`), and `origin: 'consignment'` (`:151`).
- **UI:** `ConsignmentMarketTab.vue:1-333` renders fee previews, create/cancel/buy/claim actions through `ProfessionMarketPanel.vue:86-92` -> `useWorldM4Controller.ts:30-94` -> `SessionM4Actions.ts:100,116,122,140-162,308-358`.

### 3. Stubbed / Mocked / Bugs Found
- **Local-only in-memory market:** `SessionM4Actions.ts:100` instantiates `LocalConsignmentMarket` over save-slice arrays; `useWorldM4Controller.ts:30-35` seeds 2 static NPC offers (`wuXingWorldNodes.ts:226-262`) whenever listings are empty.
- **Silent equipment deletion on bag overflow:** `LocalConsignmentMarket.ts:191-193` (`cancelListing`) marks `listing.status = 'cancelled'` then calls `addEquipmentToBag(...)` without checking `{ ok }`; `claimMail` (`:236,258-259`) marks `mail.claimed = true` before unchecked `addEquipmentToBag(...)`. If bag (`100`) + overflow (`20`) are full (`EquipmentSystem.ts:80-93`), returned equipment is permanently lost (unlike `buyListing:152-153` which aborts cleanly).
- **Discarded overflow silver & preview mismatch:** `SilverLedger.ts:73-78` discards `cappedRemainder` (`SilverLedgerState` in `professionEconomy.ts:68-75` has no FIFO escrow). Also `ConvoyEscortPvpSystem.ts:104` adds deposit refunds directly (`silver +=`), and `ConsignmentMarketTab.vue:52` hardcodes `2%` deposit preview ignoring reputation discount (`1%..2%`).
- **Unwired Supabase SQL:** `supabase/migrations/202611220001_wuxia_save_v1_consignment_gacha_bounty.sql:166-247` creates `consignment_listings` + `purchase_consignment_listing(uuid)` RPC, but 0 `src/` files reference them. Migration also lacks seller cancel/expire RLS/RPC, server wallet/mail settlement, and enforces `CHECK (deposit_rate_bps = 200)` (`:174`), conflicting with `1%-2%` reputation deposits.

### 4. `tutienidle` Counterpart Delta
- `SpiritStoneLedger.ts` (1,431 LOC): UTC+7 (`:17-18`), fail-closed caps (`:276-289`), `PendingSpiritStoneCredit` FIFO escrow auto-released on rollover/realm-up (`:420-560,876-940`), `PrincipalEscrowRecord` (`:1049-1186`), tx idempotency (`:253,869-872`), atomic `transferBetweenPlayers` (`:962-1043`), and faucet/transfer/sink telemetry (`:1363-1373`). Unlike HKH (`SilverLedger.ts:58`), TTI caps `market_sale` into FIFO escrow (`SpiritStoneLedger.ts:58`).
- `HerbMarketSystem.ts` (499 LOC): 5% fee (`:19`), partial fills (`:30,292-318`), `marketHoldings` escrow (`:83`), and outlier-filtered median price discovery (`:456-498`) — absent in HKH.
- `ArtisanCommissionMarket.ts` (578 LOC) & `AlchemyCommissionSystem.ts` (941 LOC): TTI implements P2P crafting/alchemy commissions with penalty solvency locks and 6h/3-fail system guarantee; HKH has item consignment only.

### 5. Top 3 Concrete Next Tasks
1. **Fix bag-full item-loss & deposit-preview bugs + add dedicated unit tests:** Guard `addEquipmentToBag` before mutating status/claimed in `LocalConsignmentMarket.ts:191-193,236,258-259`, update `ConsignmentMarketTab.vue:52` for reputation deposit rate, and add `SilverLedger.test.ts` + `LocalConsignmentMarket.test.ts`.
2. **Add bounded FIFO Silver Escrow & idempotency:** Extend `SilverLedger.ts` + `SilverLedgerState` with Zod-bounded pending escrow for `cappedRemainder` releasing on UTC+0 rollover/realm-up, and `creditSilver` reference deduplication.
3. **Wire async Supabase Consignment Adapter:** Build `SupabaseConsignmentMarket` implementing an async `ConsignmentMarketPort` over `consignment_listings` + `purchase_consignment_listing`, plus SQL migration for cancel/expire/mail settlement and `100..200` bps deposit support.

---

## Owner 14 — Nhiệm vụ, Kỳ ngộ, Thành tựu & Ngoại trang Gacha

- **Phiên Agent:** [Owner 14](conversation://fa0cb772-01a7-4f3b-af18-405136487f23) (`fa0cb772-01a7-4f3b-af18-405136487f23`)
- **Phạm vi file độc quyền:** `core/{quest,achievement,cosmetic}/`, `data/{quests,cosmetics}/`, `JiangHuChroniclePanel.vue`, `*Tab.vue`, `RandomEncounterBanner.vue`

OWNER 14 AUDIT — Quests, Random Encounters, Achievements & Outfit Gacha

1. HKH Owned Files & LOC (Prod: 2,578 | Test: 1,003 [387 unit + 616 E2E])
- `src/core/quest/`: `ProgressReceiptLedger.ts` (32), `RandomEncounterDirector.ts` (151), `RecurringSchedule.ts` (62), `WuxiaQuestSystem.ts` (141), `WuxiaRewardApplier.ts` (70); test `WuxiaQuestAndEncounter.test.ts` (184).
- `src/core/achievement/`: `AchievementSystem.ts` (218); test `AchievementAndOutfitGacha.test.ts` (203).
- `src/core/cosmetic/`: `OutfitGachaPort.ts` (48), `LocalOutfitGachaRpc.ts` (144).
- `src/data/quests/` & `cosmetics/`: `wuxiaStoryQuests.ts` (218), `wuxiaQuestCatalog.ts` (236), `outfitGachaCatalog.ts` (83).
- `src/components/jianghu/` & `world/`: `JiangHuChroniclePanel.vue` (123), `QuestJournalTab.vue` (358), `RandomEncounterBanner.vue` (161), `AchievementTitleTab.vue` (219), `OutfitWardrobeTab.vue` (255), `useWorldM5Controller.ts` (59).
- `tests/e2e/m5-vo-dang-quests-gacha-world.spec.ts` (616).

2. Already Live & Wired
- 38 Quests / 8 Tiers: `wuxiaStoryQuests.ts:5-218` (12 `main_story` `WQ-01..12`, 4 branching `unique_side` `UQ-01..04`) + `wuxiaQuestCatalog.ts:7-232` (5 `RQ-COM`, 5 `RQ-LEG`, 2 `SQ-SECT`, 5 `PQ`, 3 `DQ`, 2 `WK`). `WuxiaQuestSystem.ts:40-141` enforces prereq/realm/sect/profession gates, branch rewards, and 0-gear-roll payouts (`WuxiaRewardApplier.ts:20-69`).
- Receipts & Recurring: `ProgressReceiptLedger.ts:5-32` blocks duplicate claims (`claimedAtMs`, `branchChoiceId`). `RecurringSchedule.ts:25-62` resets UTC+0 daily and Monday-UTC+0 weekly buckets.
- Encounters: `RandomEncounterDirector.ts:53-150` runs 2/day `random_common` cap (`:99`), 60s zone-hop cooldown (`:67-73`), Fortune-scaled legendary pity (`+15*mult`, guaranteed `>=100`, 8% base `:75-84`), 15..30m clamped TTL (`:85`), dismiss-to-pool (`:123-126`), and permanent `random_legendary` receipts (`:140-146`).
- 13 Achievements & Titles: `AchievementSystem.ts:48-218` evaluates 13 `WUXIA_ACHIEVEMENTS`, claims idempotently, adds up to 5 consignment slots (`WuxiaRewardApplier.ts:63-68`), and equips titles (`:209-218`).
- Outfit Gacha: `LocalOutfitGachaRpc.ts:19-143` implements `OutfitGachaPort.ts:30-48` (70/20/7.5/2.2/0.3% rates, 30/90/180 pity `:19-65`, duplicate Silk conversion `:91-98`, Silk exchange `:115-128`, 0-P2W `playerSlice.spritePackId` swap `:130-143`).
- UI: `JiangHuChroniclePanel.vue:29-86` hosts `QuestJournalTab.vue:124-252`, `RandomEncounterBanner.vue:26-87`, `AchievementTitleTab.vue:42-134`, `OutfitWardrobeTab.vue:27-159` via `useWorldM5Controller.ts:14-59`, verified in `m5-vo-dang-quests-gacha-world.spec.ts:460-616`.

3. Stubbed / Mocked / Missing
- No automatic kill/craft/travel quest tracking: `WuxiaQuestSystem.ts:87-104` only offers explicit `advanceWuxiaQuestProgress`; `targetZoneId` auto-completes only inside `claimWuxiaQuest` (`:119-122`).
- Manual UI dev controls: `QuestJournalTab.vue:207-222` exposes click-to-advance (`btn-quest-advance-*`); `RandomEncounterBanner.vue:45-52` exposes manual `btn-trigger-encounter`.
- Missing 3 sect story quests: `wuxiaQuestCatalog.ts:115-134` defines only `SQ-SECT-THIEU_LAM` and `SQ-SECT-VO_DANG`.
- Outfit pack reuse: `outfitGachaCatalog.ts:6-79` maps all 8 outfits to `vo_mon_nam_ba026` (`:12,30,48,66`) or `vo_mon_nu_dd001` (`:21,39,57,75`).
- Client-side gacha RPC: `LocalOutfitGachaRpc.ts:67-143` runs RNG/pity/Silk locally via `roll01`; no server RPC adapter exists.

4. tutienidle Counterpart Delta (`12,757` prod / `6,859` test LOC ex-`qa/`)
- Auto-tracking vs manual: TTI `QuestSystem.ts:933-1037` advances `allOf`/leaf objectives from `onEnemyDefeated`, `onMaterialCollected`, `onFlag` + `reconcileActiveQuests` (`:481-589`) and `NpcInteractionAuthority.ts:216-250` NPC gating; HKH relies on manual `advanceWuxiaQuestProgress`.
- Ledger integrity: TTI `ProgressReceiptLedger.ts:15-96` + `ProgressReceiptValidation.ts:58-135` enforce producer/event/source/revision anti-replay; HKH uses a flat `{ questId -> claimedAtMs }` map.
- Recurring & achievements: TTI `recurring/RecurringSchedule.ts:50-160` runs 10-ring `DailyNhanSuBoard` + 100 activity points/chests, and `AchievementSystem.ts:19-185` ingests durable receipts; HKH uses daily/weekly ID lists and live slice getters.
- Server rewards: TTI `SupabaseRewardGrantService.ts:39-200` + `RewardGrantService.ts:72-82` provide `/rest/v1/rpc/*` parity; HKH has only `LocalOutfitGachaRpc`.

5. Top 3 Owned Next Tasks
1. Wire typed quest objective matchers + domain event hooks (`kill`/`craft`/`travel`/`sect_duty`) in `WuxiaQuestSystem.ts` & `useWorldM5Controller.ts`, and remove `btn-quest-advance-*` / `btn-trigger-encounter` from `QuestJournalTab.vue` / `RandomEncounterBanner.vue` (driving encounters from real online activity).
2. Author the 3 missing `SQ-SECT-*` story quests in `wuxiaQuestCatalog.ts` and assign distinct published `spritePackId`s across the 6 non-starter outfits in `outfitGachaCatalog.ts`.
3. Harden `ProgressReceiptLedger.ts` with producer/source anti-replay checks and add a Supabase/VPS `OutfitGachaPort` implementation alongside `LocalOutfitGachaRpc.ts`.

---

## Owner 15 — Phó bản, Boss Hoàng Kim, Sát thủ & Quỹ Thể lực

- **Phiên Agent:** [Owner 15](conversation://ee976a31-326f-4a0f-aa82-eed1de1d837a) (`ee976a31-326f-4a0f-aa82-eed1de1d837a`)
- **Phạm vi file độc quyền:** `core/{dungeon,reward}/`, `data/dungeons/`, `Dungeon*.vue`, `BestiaryBossTab.vue`, `RewardOffersTab.vue`, `useWorldM6Controller.ts`

**Owner 15 Audit: Dungeons, World Bosses, Assassin & Claim Pool**

**1. HKH Owned Files & LOC (1,547 prod / 190 test)**
- Prod (8 files): `src/core/dungeon/DungeonSystem.ts` (191), `src/core/reward/ClaimResourcePool.ts` (180), `src/data/dungeons/wuxiaDungeonsCatalog.ts` (284), `src/components/dungeon/DungeonBestiaryPanel.vue` (184), `src/components/dungeon/DungeonRunTab.vue` (206), `src/components/dungeon/BestiaryBossTab.vue` (256), `src/components/dungeon/RewardOffersTab.vue` (187), `src/components/world/useWorldM6Controller.ts` (59).
- Test (1 owned file): `src/core/reward/ClaimPoolAndDungeons.test.ts` (190). *(External e2e `tests/e2e/m6-five-sects-dungeons-wave3.spec.ts` is 553 LOC.)*

**2. Already Live & Wired**
- **ClaimResourcePool (`src/core/reward/ClaimResourcePool.ts:24-180`):** 24h linear refill (`FULL_REFILL_SECONDS`, `refillClaimPool` `L39-57`), realm caps 480–1,080 (`L26-37`), 72h pending offer queue (`L66-98`), `1x/2x/3x` claims w/ 0 completed gear drops (`L111-170`), and 0-stamina dismissal (`L172-180`).
- **7 Dungeons (`src/data/dungeons/wuxiaDungeonsCatalog.ts:20-142`):** `dungeon_tang_kinh_cac` through `dungeon_tu_tuong_dai_boss`, wired via `enterDungeon` (`DungeonSystem.ts:49-63`) and `completeDungeonRun` (`L65-99`) w/ 0 entry stamina, 0 daily cap, 0 sweep, and weekly damage tracking (`L80-86`).
- **6 JX1 Elite Auras (`wuxiaDungeonsCatalog.ts:144-199`):** `phan_chan`, `tat_phong`, `thiet_huyet`, `doc_vu`, `ho_khang`, `cuong_bao`.
- **5 Golden World Bosses (`wuxiaDungeonsCatalog.ts:206-284`):** 5-element bosses wired to `recordGoldenBossContribution` (`DungeonSystem.ts:163-191`).
- **3/day Assassin Contracts (`DungeonSystem.ts:35-47,101-161`):** UTC-day reset, `ASSASSIN_CONTRACT_DAILY_CAP` enforcement, tier-scaled offers.
- **UI & Controller:** `DungeonBestiaryPanel.vue:31-109` hosts stamina header + 3 tabs (`DungeonRunTab.vue`, `BestiaryBossTab.vue`, `RewardOffersTab.vue`) wired via `useWorldM6Controller.ts:14-59`.

**3. Stubbed / Missing / Bugs Found**
- **No live 3D/interactive arenas:** `DungeonRunTab.vue:103-110` exposes `btn-dungeon-complete-*` emitting `dungeon_complete` without combat or `:disabled="!meetsRealmReq(dg.minRealmId)"` (`L97`), while `DungeonSystem.ts:65-99` skips `activeDungeonId`/`minRealmId` validation and defaults `damageDealt` to `1_000` (`L84`). `BestiaryBossTab.vue:73-80` completes assassin contracts on click; `L131` hardcodes `damageDealt: 1500` on Golden World Bosses.
- **Display-only JX1 auras:** `JX1_AURAS_BY_ID` is `void`ed (`wuxiaDungeonsCatalog.ts:201-204`) and never applied in combat.
- **`staminaMultiplier` skipped:** `claimPendingRewardOffer` (`ClaimResourcePool.ts:125`) calls `refillClaimPool(input.playerSlice, safeNow)` without forwarding a `staminaMultiplier` (`L42`).
- **Duplicate testid:** `data-testid="btn-complete-assassin"` exists on both `BestiaryBossTab.vue:76` (`v-if`) and `L102` (disabled `v-else`).
- **Unused `hostRealmId`:** `DungeonSystem.ts:177-178` computes then `void`s `hostRealmId`; co-op room-cap clamping and weekly boss settlement/leaderboard are missing.

**4. `tutienidle` Counterpart Delta**
- **`DungeonArenaController.ts:156-1023` & `DungeonArenaTypes.ts:12-172`:** Real-time 90s/120s arena state machine (EarthArmor/Ward/Bleed/Stun/Vulnerability, `SavedOverworldAnchor` retreat, `tick`/`submitMechanicInput`) driving 13 mechanics.
- **5 Daily Minigames (`Dungeons.ts:16-603`):** `ScriptureMemoryMechanic.ts` (cipher), `BloodPulseMechanic.ts` (timing bar), `ForgeWhackMechanic.ts` (3x3 whack-a-mole), `HerbCardMatchMechanic.ts` (grid match), `TreasureMazeMechanic.ts` (DFS/BFS fog maze).
- **4 Interactive World Bosses (`WorldBossMechanic.ts:41-710`):** Weekly rotation w/ 50M HP, `buildWorldBossLeaderboard` (`L287-398`), rank tiers (`L147-236`), settlement rollover (`DungeonSystem.ts:97-224`), and 4 active counter mechanics.
- **`ClaimResourcePool.ts:4,133-226` & `RewardGrantApplier.ts:38-224`:** 8h refill, `roomCapRealmIndex` loot clamping (`L206`), `bonusDaoNghiaPoints` (`L146`), and idempotent claim reconciliation (`appliedRewardClaimIds`).

**5. Top 3 Next Tasks**
1. Build HKH `DungeonArenaController` + real-time interactive combat loops (7 dungeons, 5 Golden Bosses, Assassin targets), wiring `JX1_AURAS_BY_ID` and real combat damage instead of click-complete / `damageDealt: 1500`.
2. Fix `ClaimResourcePool.ts:125` (`staminaMultiplier`), `DungeonSystem.ts:65-99,177-178` (entry/realm validation & `hostRealmId` co-op cap), `DungeonRunTab.vue:103-110` disable guard, and `BestiaryBossTab.vue:76,102` testid.
3. Add weekly World Boss rank settlement/leaderboard to `DungeonSystem.ts` and idempotent `RewardGrantApplier` in `src/core/reward/`.

---

## Owner 16 — Đa người chơi, Phân tuyến, Tỷ thí, Co-op & Tiêu xa

- **Phiên Agent:** [Owner 16](conversation://4f53e4f4-e999-4a96-b1c6-7a21161dd895) (`4f53e4f4-e999-4a96-b1c6-7a21161dd895`)
- **Phạm vi file độc quyền:** `core/multiplayer/`, `services/multiplayer/`, `ConvoyBountyTab.vue`, `ShardPeerInspectTab.vue`, `DuelCoopTab.vue`, `JiangHuMultiplayerPanel.vue`

**Owner 16 Audit — Multiplayer, Shards, Duel, Co-op & Convoy PvP**

### 1. HKH Owned Files & LOC
- **Core Prod (1,184 LOC):** `src/core/multiplayer/ConvoyEscortPvpSystem.ts` (308), `WorldShardAssigner.ts` (232), `MultiplayerShardPort.ts` (190), `DuelSessionStateMachine.ts` (184), `CoopArenaSessionContract.ts` (151), `LocalAuthoritativeShardHub.ts` (119).
- **Service/UI Prod (1,150 LOC):** `src/services/multiplayer/WorldMultiplayerClientService.ts` (104), `src/components/multiplayer/ConvoyBountyTab.vue` (272), `ShardPeerInspectTab.vue` (262), `DuelCoopTab.vue` (258), `JiangHuMultiplayerPanel.vue` (173), `src/components/world/useWorldM7Controller.ts` (81). **Total Prod: 2,334 LOC (12 files).**
- **Tests (621 LOC owned + 1,027 LOC adjacent M7 UI/E2E):** `src/core/multiplayer/MultiplayerAndPvp.test.ts` (593), `src/services/multiplayer/WorldMultiplayerClientService.test.ts` (28); adjacent `src/components/world/WorldM7Ui.test.ts` (389), `tests/e2e/m7-multiplayer-pvp-audio.spec.ts` (638).

### 2. Already Live & Wired
- **Shards/Peers/Chat:** `WorldShardAssigner.ts:34-124` enforces town (40–50), wilderness/convoy_road (15–20), sect_hub (40) capacities, TTL leases, and spillover; `:207-232` maintains `<= 30` ring-buffer chat.
- **1v1 Non-Lethal Duel:** `DuelSessionStateMachine.ts:18-184` enforces invite TTL, countdown, `DUEL_HP_FLOOR = 1` (`:116,122`), `preDuelHpRatio`/`preDuelMpRatio` restore (`:92-93`), `+1` `duelWins`, and `DUEL_COOLDOWN_MS`.
- **3-Player Co-op:** `CoopArenaSessionContract.ts:17-151` validates `allowCoop`, `MAX_COOP_PARTY_SIZE = 3`, locks boss MaxHP (`:73-77`), tracks 90s reconnect grace (`:92-118`), and emits `ClaimResourcePool` offers (`:140-149`).
- **Convoy & Wanted Level A:** `ConvoyEscortPvpSystem.ts:33-308` isolates novice road (`:33-37`), enforces Rule A13 `combatGaugeHook` (`:39-47`), 3s PK warmup + 55% contraband + `+100` `satKhi` (`:122-224`), Level A capture (100% confiscation + fine + 300s prison debuff, `:226-280`), and online-only non-safe `satKhi` decay (`:282-308`).
- **Wiring:** `LocalAuthoritativeShardHub.ts:37-119` implements `MultiplayerShardPort` for `SessionCoordinator.ts:78,296-297`. `createWorldViewportControllers.ts:89` mounts `useWorldM7Controller.ts:16-81`; `WorldM2DrawerHost.vue:53-54,283` renders `JiangHuMultiplayerPanel.vue` + 3 tabs.

### 3. Stubbed / Mocked / Disconnected
- **100% Local Mock Transport:** `WorldMultiplayerClientService.ts:11,20-25,48-103` flips `transportMode` to `'remote_ws_supabase'` without opening any WebSocket/Supabase channel; all port methods delegate to `this.localHub`.
- **Split Hub Authority:** `SessionCoordinator.ts:78,296-297` owns a separate `LocalAuthoritativeShardHub` never injected into `useWorldM7Controller.ts:21`, whose `handleM7Action` (`:59`) bypasses `transportService` and calls `coordinator.performM7Action`; `:45` forces `'local_authoritative'`.
- **UI Button-Chain Simulations:** `DuelCoopTab.vue:33-72` auto-chains `duel_invite`+`duel_accept`, instant `rawDamage: 9999` win (`:47-50`), hardcoded `'ally_1'`/`'ally_2'` joins (`:56-58`), and 1-click `coop_begin_starting`->`activate`->`complete` (`:61-72`). `ConvoyBountyTab.vue:39-54` jumps `deltaProgress01: 1`+`deliver` (`:40-42`) and fakes `elapsedTelegraphSec: PK_WARMUP_TELEGRAPH_SEC` (`:48-53`).
- **Hardcoded Peers & Zero 3D Remote Rendering:** `WorldShardAssigner.ts:168-204` returns static bots (`'Tieu Su Muoi'`, `'Luu Lang Tieu Su'`). `src/game/ws3d/` has 0 remote-player renderers; `RemotePlayerInspectCard` lacks world coordinates.
- **Unwired SQL:** `supabase/migrations/202611220001_wuxia_save_v1_consignment_gacha_bounty.sql:320-391` (`wanted_bounty_ledger`, `settle_wanted_capture_level_a`) has zero callers in `src/`.

### 4. `tutienidle` Counterpart Delta
- `ShardCombatAuthority.ts` (1280 LOC; `MultiActorCombatSession`, `:499-1280`): 20Hz (`SERVER_FIXED_TICK_SEC = 0.05`, `:50`) shared-rule combat, `clientSeq` anti-replay/rate-limit, dynamic respawn, convex `resolveShardKillRewards` (`:263-416`).
- `AuthoritativeGameServer.ts` (599 LOC) + `MultiplayerWireProtocol.ts` (102) + `WorldShardTypes.ts` (141) + `WorldShardAssigner.ts` (416) + `WorldMultiplayerClientService.ts` (341): `auth_handshake`, `authorityEpoch` fencing (`:208-246`), CAS `checkpointCharacterSaveCas` (`:115-152`), crash recovery (`:554-594`), party shard reservations, `PoseDigest` throttling/viewport culling; richer `DuelSessionStateMachine.ts` (502 LOC, tiebreaks/Safe Return) & `CoopArenaSessionContract.ts` (458 LOC, readiness/leader failover).
- `SupabaseWorldChatService.ts` (193 LOC): live RPCs `/rest/v1/rpc/list_world_chat_messages` (`:92`) & `send_world_chat_message` (`:153`).
- `WorldRemotePlayersRenderer.ts` (125 LOC): `syncFromRemotePoses`, `stepFrameInterpolation`, `isWithinViewportInterest` culling.

### 5. Top 3 Next Tasks When Resumed
1. Unify `WorldMultiplayerClientService` + `MultiplayerWireProtocol` + `SessionCoordinator` port injection (`InMemoryMultiplayerTransport` + WS/Supabase Realtime mode replacing local-only stub).
2. Wire Supabase RPCs (`settle_wanted_capture_level_a` / `wanted_bounty_ledger` + world/shard/sect chat) and replace `DuelCoopTab`/`ConvoyBountyTab` 1-click simulations with timed/combat-driven progression.
3. Add `RemotePlayerPoseDigest` sync, `WorldRemotePlayersRenderer` adapter, and `ws3d` remote-actor rendering (`vo_mon_*`, PK telegraphs, convoy carts).

---

## Owner 17 — Điều phối Phiên, Save v1, Auth & Supabase SQL

- **Phiên Agent:** [Owner 17](conversation://3cac3c88-9371-47de-91ff-0331c394949d) (`3cac3c88-9371-47de-91ff-0331c394949d`)
- **Phạm vi file độc quyền:** `core/{orchestration,contracts}/`, `foundation/{eventBus,ids,saveContracts,spatial25d,element}.ts`, `services/save/`, `supabase/`

**Owner 17 Audit: Orchestration, Save v1, Auth & Supabase SQL**

### 1. HKH Owned Files & LOC
- `src/core/orchestration/**`: 9 prod (2,725 LOC), 2 test (765 LOC)
- `src/core/contracts/**`: 20 prod (3,648 LOC), 2 test (970 LOC)
- `src/core/foundation/{eventBus,ids,saveContracts,spatial25d,element}.ts`: 5 prod (221 LOC), 0 test
- `src/services/save/**`: 15 prod (789 LOC), 1 test (225 LOC)
- `supabase/**`: 1 prod SQL (391 LOC), 0 test
- **Total:** **50 prod files (7,774 LOC) + 5 test files (1,960 LOC) = 55 files (9,734 LOC)**.

### 2. Already Live & Wired
- **3-Phase Restore & Lifecycle (`SessionCoordinator.ts:72-157,333-346`):** `restoreAndSettle` enforces `restore_slices -> reset_runtime -> settle_offline` (`saveContracts.ts:9-13`) via `SessionRestoreHelper.ts:110-244`; `bootOrRestore` (`:113-130`) restores or initializes slices and routes M2–M7 actions (`SessionM2..M7Actions.ts`).
- **Tick & Autosave (`SimulationTicker.ts:18-66`, `SessionCoordinator.ts:96,164-192`):** Clamps step deltas to `MAX_BACKGROUND_TAB_STEP_SECONDS`, ticks world/arena at 60Hz, increments `totalPlaySeconds` at 1Hz, and autosaves every 30s (`:48,185-188`).
- **12 Save v1 Zod Slices (`contracts/saveSlices.ts:139-156`, `services/save/slices/*.ts`):** 4 required (`clock`, `player`, `world`, `combat`) + 8 optional (`progression`, `equipment`, `sect`, `natalWeapon`, `professionEconomy`, `wuxiaContent`, `dungeonReward`, `multiplayer`).
- **Local Persistence (`LocalSaveRepository.ts:24-101`):** `SessionSavePort` adapter over `localStorage` (`hiep_khach_hanh.save.v1`) with in-memory fallback, wired in `WorldViewport.vue:146`.
- **Supabase Schema (`202611220001_wuxia_save_v1_consignment_gacha_bounty.sql`):** 4 tables (`character_saves:84`, `consignment_listings:166`, `outfit_gacha_pulls:249`, `wanted_bounty_ledger:320`) + 5 functions (`_check_save_payload:5`, `checkpoint_character_save_cas:110`, `purchase_consignment_listing:191`, `record_outfit_gacha_pull:267`, `settle_wanted_capture_level_a:340`).

### 3. Stubbed / Unwired / Security Gaps
- **Zero Supabase Client/Auth/WAL in `src/`:** `package.json` has no `@supabase/*` dep; `src/services/` only has `save/` and `multiplayer/WorldMultiplayerClientService.ts`. Market (`SessionM4Actions.ts:100`), gacha (`SessionM5Actions.ts:57`), and PvP (`SessionCoordinator.ts:78`) run local stubs only; no Auth, CloudSave, or WAL exists.
- **Dead `SaveCoordinator.ts`:** `SaveCoordinator.ts:127-211`, `invariants.ts:12-73`, and the 12 `slices/*.ts` validators have **0 prod imports** (tests only). `SessionRestoreHelper.ts:110-225` duplicates slice/cross-slice checks, while `SessionCoordinator.saveNow()` (`:230-236`) skips `SaveCoordinator` / `assertSaveEnvelopeV1Invariants`.
- **SQL Trust, RLS & Indexing Gaps (`202611220001...sql`):**
  - `character_saves_owner_insert/update` (`:101-108`) allow direct client writes bypassing `checkpoint_character_save_cas`; `_check_save_payload` (`:5-82`) omits 8 optional slices, payload byte caps, and cross-slice invariants.
  - `purchase_consignment_listing` (`:191-247`) flips `status='sold'` without debiting buyer silver or crediting seller payout/mail; `consignment_listings_seller_insert` (`:187-189`) allows arbitrary inserts without escrow or enforcing 2% deposit (`:172` checks `>=0`).
  - `record_outfit_gacha_pull` (`:267-318`) trusts client `p_outfit_id`, `p_rarity`, `p_pity_*`, and `p_cosmetic_silk` (no server RNG, pity table, or currency debit).
  - `settle_wanted_capture_level_a` (`:340-391`) trusts client silver/sat_khi params against any `p_offender_user_id`.
  - **0 `CREATE INDEX`**, **0 `CREATE TRIGGER`**, and **0 `REVOKE`/`GRANT`** (leaving `PUBLIC` execute open).

### 4. `tutienidle` Counterpart Delta
- **Orchestration:** TTI splits `GameManager.ts` (2,007 LOC) + `GameManagerSaveRestore.ts` (806 LOC) + `GameManagerTickOps.ts` (494 LOC); HKH's `SessionCoordinator` (347 LOC) + `SessionM2..M7Actions` is far leaner.
- **SQL Security Cutover (36 migrations):** `202609300001_beta_authority_prepare.sql` + `202609300002_beta_authority_cutover.sql:31-79` drop direct `character_saves` policies, `REVOKE ALL` on tables/helpers, enforce RPC-only `write_character_save` (`:720-930`) with `save_mutation_receipts` (`sha256` digest, idempotent retry) and `_lock_caller_profile()`.
- **Time Lease & Single Session:** `time_checkpoints` (`202609300001:170-185,304-326,867-885`) binds 7-day leases + monotonic offset checks + `progression_cutoff_at`. `account_sessions_one_active_per_user` (`202608240001:20`) + `claim_active_session` (`202609300001:494-548`) + `OnlineSessionController.ts:139-340` enforce 30s heartbeat, 40s health lease, generation fence, and `BroadcastChannel` takeover (`SupabaseSession.ts:101-170`).
- **WAL & Auth:** `PendingSaveJournal.ts:35-316` writes `fnv1a64Hex`-hashed WAL records with frozen checkpoints before RPC; `SupabaseCloudSaveService.ts:315-420,859-960` + `AckedSaveCache.ts` reconcile lost ACKs. `SupabaseAuthService.ts:125-461` + `SupabaseSession.ts:25-94,235-261` handle guest/register/upgrade (`finalize_guest_upgrade`) and Electron `safeStorage` (`GuestCredentialBridge`).

### 5. Top 3 Next Tasks (When Resumed)
1. **Unify Save Pipeline:** Wire `SessionCoordinator.saveNow()` and `SessionRestoreHelper` through `SaveCoordinator` (eliminating duplicate validation and validating envelopes pre-write).
2. **SQL Authority Hardening Migration:** Add `profiles`/`account_sessions`/`time_checkpoints`/`save_mutation_receipts`, drop direct `character_saves` & `consignment_listings` write policies, `REVOKE ALL FROM PUBLIC`, make market/gacha/bounty RPCs server-authoritative, and add indexes + triggers.
3. **Implement Cloud Save (WAL), Auth & Session Services:** Build `src/services/{supabase,auth,cloudSave,session}` (`PendingSaveJournal`, `CloudSaveCoordinator`, `OnlineSessionController`) behind `SessionCoordinator`'s storage/port interfaces.

---

## Owner 18 — Engine 3D WS3D, Nhân vật Cel-Anime & VFX 3D

- **Phiên Agent:** [Owner 18](conversation://8bdbf89b-1093-452c-aa14-13186f124343) (`8bdbf89b-1093-452c-aa14-13186f124343`)
- **Phạm vi file độc quyền:** `game/ws3d/`, `PhaserHost.ts`, `world/WuxiaPhaserBridge.ts`, `presentation/{assets,vfx-spatial}/`

**Owner 18 Audit — 3D WS3D Engine, Cel-Anime Actors & 3D VFX (`E:\HiepKhachHanh`)**

### 1. HKH Owned Files & LOC (Prod vs Test)
Total TypeScript: **108 files** — **99 prod (28,431 LOC)**, **9 test (4,393 LOC)**, plus **38 JSON manifests** in `public/assets/ws3d/**`.
- `src/game/ws3d/`: 57 prod (19,132 LOC) | 6 test (3,836 LOC)
- `src/game/PhaserHost.ts`: 1 prod (214 LOC) | 0 test
- `src/game/world/WuxiaPhaserBridge.ts`: 1 prod (49 LOC) | 0 test
- `src/presentation/assets/`: 5 prod (1,272 LOC) | 2 test (298 LOC)
- `src/presentation/vfx-spatial/`: 35 prod (7,764 LOC) | 1 test (259 LOC)

### 2. Already Live & Wired
- **Overworld Host:** `PhaserHost.ts:57-80` mounts `Ws3dWorldHost` (`Ws3dWorldHost.ts:56-402`) as primary Three.js HD-2D engine, lazy-loading Phaser only for `BreakthroughArenaScene` (`PhaserHost.ts:127-160`, `WuxiaPhaserBridge.ts:11-49`).
- **Camera & Post-Process:** Telephoto camera (23.09° V-FOV, 32.6m, 20.6° elev, `ws3dHostInput.ts:18-54`) + `Ws3dPostPipeline` (`ws3dPostPipeline.ts:143-283`) with `UnrealBloomPass(0.50)`, 16-tap `OpticalBokehDofPass`, start-distance fog (`ws3dPostPipeline.ts:135-138`, `ws3dDayNight.ts:65`), UE4 color grading (`ws3dPostPipeline.ts:39-62`).
- **11 Proto Zones & Heightfield:** `PROTO_ZONE_CATALOG` (`ws3dProtoCatalog.ts:28-323`) routes all 11 zones via `ws3dZoneBuilder.ts:122-134` -> `buildWs3dProtoZone` (`ws3dProtoSceneLoader.ts:209-374`) with bilinear `Ws3dHeightfield` height/walkability & raymarch (`ws3dHeightfield.ts:41-281`, `ws3dHostInput.ts:224-244,350-377`).
- **Atmosphere & Occlusion:** `Ws3dDayNightController` 4-phase cycle + lantern pools (`ws3dDayNight.ts:68-395`); `Ws3dAtmosphereController` 7 weather modes (`ws3dWeatherParticles.ts:16-41`, `ws3dAtmosphere.ts:52-345`); Bayer 4x4 occluder fade (`ws3dShaders.ts:33-52,177`, `ws3dOcclusion.ts:145-185`, `ws3dProtoActors.ts:34-97`) + GreaterDepth jade X-Ray & ink outlines (`ws3dCelShader.ts:159-248,356-398`).
- **Actors, Weapons & 3D VFX:** 39 cel-anime actor GLBs (`public/assets/ws3d/actors/manifest.json:3-480`, `ws3dCelActorRenderer.ts:56-203`), 4 modular weapon GLBs (`wp2001a_sword`, `wp2005a_sword`, `wp3001a_saber`, `wp4002a_staff`, `ws3dActorLayer.ts:31-40`, `ws3dActorUi.ts:284-306`), 7 3D VFX controllers wired in `Ws3dVfxLayer` (`ws3dVfxLayer.ts:76-110,194-251`: `DaCauQuyen`, `Shaolin`, `ShaolinStaff`, `ShaolinSaber`, `VoDang`, `VoDangQuyen`, `VoDangChanVo`) + `Ws3dBodyAuraController` (`ws3dBodyAura.ts:159-337`) & `Ws3dDebuffVisualsController`.

### 3. Stubbed / Unwired / Missing Found
- **`vfx-spatial/` 100% unused:** 35 prod files (7,764 LOC, `src/presentation/vfx-spatial/index.ts:1-36`) have 0 imports across `src/`.
- **Cosmetic skin slots unwired:** `applySkinSlotOverride` (`ws3dCelActorInstance.ts:335-340`, 6 slots in `ws3dActorSkinSlots.ts:6-104`) is only called in `ws3dCelActorRenderer.test.ts:186-195` (0 prod callers).
- **Missing sect/weapon assets:** No `hidden_flute` or `dual_dagger` GLBs in `public/assets/ws3d/weapons/` or `HERO_SHARED_WEAPON_PACKS` (`ws3dActorLayer.ts:35-40`, `ws3dActorUi.ts:296-300`); 0 Cai Bang / Dao Hoa / Ngu Doc combat anim GLBs (`public/assets/ws3d/actors/anims/`) or 3D VFX controllers (`ws3dVfxLayer.ts:76-78,249-250`).
- **Missing non-sword parry clips:** `resolveHeroParryClip` (`ws3dActorLayer.ts:298-299`) builds `parry_${wType}` / `parry_execute_${wType}`, yet GLB inspection confirms only `parry_sword`/`parry_execute_sword` (`hero_anim_vo_dang_kiem.glb`) plus mismatched `parry_vd_quyen_block` (`hero_anim_vo_dang_quyen.glb`); missing for `spear_staff`, `saber`, `fist`, `hidden_flute`, `dual_dagger`.
- **Stubbed hooks:** `Ws3dPostPipeline` defines `uDofEnabled` (`ws3dPostPipeline.ts:25,71,158`) with no `setDofEnabled()` API; `Ws3dVoDangVfxController.setSwordTipPositionResolver` voids `this.swordTipResolver` (`ws3dVfxVoDangPresets.ts:154,180`); `BellWard` (`ws3dVfxShaolinPresets.ts:191` `if (evt.hasBellWardVisual)`) is an empty comment stub.

### 4. `tutienidle` Counterpart Delta
TTI `game/src/game` (82 prod/38,194 LOC; 68 test/13,798 LOC), `game/src/presentation` (167 prod/34,767 LOC; 65 test/14,650 LOC), and `pixelfx` (295 JS/MJS prod/43,731 LOC across 21 FX categories) are pure Phaser 4 + 2D Canvas (`0` Three.js imports; `CombatScene.ts` 4,626 LOC, `WorldExplorationScene.ts` 1,564 LOC). TTI actively imports `vfx-spatial` in 21 places (`WorldCombatVfxRenderer.ts`, `DungeonArenaSpatialRenderer.ts`, `WorldVoHoc3dVfxSubRenderer.ts`), whereas HKH replaced the 2.5D Phaser world with native Three.js `ws3d/`, stranding `vfx-spatial/`.

### 5. Top 3 Concrete Next Tasks
1. **Wire Stubbed Hooks & Cosmetics:** Add `Ws3dPostPipeline.setDofEnabled()`, consume `swordTipResolver` in `Ws3dVoDangVfxController` (`ws3dVfxVoDangPresets.ts:180`), implement 3D golden bell VFX for `hasBellWardVisual` (`ws3dVfxShaolinPresets.ts:191`), and wire `applySkinSlotOverride` in `ws3dActorLayer.ts`.
2. **Weapon, Parry & Sect Anim Parity:** Map `parry_vd_quyen_block` + add/wire parry/execute clips for `spear_staff`, `saber`, `fist`, and pack `hidden_flute` + `dual_dagger` GLBs (`ws3dActorLayer.ts:35-43`, `ws3dActorUi.ts:296-300`).
3. **Remaining Sect 3D VFX & Dead-Code Removal:** Implement Cai Bang, Dao Hoa, and Ngu Doc 3D VFX controllers in `Ws3dVfxLayer`, and remove orphaned `src/presentation/vfx-spatial/` (7,764 LOC).

---

## Owner 19 — Âm thanh WebAudio, Vỏ UI, HUD Store & i18n

- **Phiên Agent:** [Owner 19](conversation://c43e51a2-09ca-41bb-8433-81caa68c6ff5) (`c43e51a2-09ca-41bb-8433-81caa68c6ff5`)
- **Phạm vi file độc quyền:** `game/audio/`, `audio-manifest.json`, `App.vue`, `main.ts`, `stores/`, `WorldViewport.vue`, `WorldM2*`, `locales/{vi,en}.json`

Owner 19 Audit — WebAudio, Viewport UI Shell, HUD Store & i18n (`E:\HiepKhachHanh`)

**1. HKH Owned Files & LOC (17 prod: 10,243 LOC / 2,509 code excl. JSON; 3 tests: 511 LOC)**
- Audio: `src/game/audio/WuxiaAudioBridge.ts` (322), `WorldAmbientAudioController.ts` (217), `public/assets/audio/audio-manifest.json` (858); tests: `WuxiaAudioBridge.test.ts` (113), `WorldAmbientAudioController.test.ts` (219).
- Shell/Entry: `src/App.vue` (20), `src/main.ts` (27).
- HUD Store: `src/stores/worldHudStore.ts` (370); test: `worldHudStore.test.ts` (179).
- Viewport Shell (`src/components/world/`): `WorldViewport.vue` (351), `WorldM2DrawerHost.vue` (356), `WorldM2Toolbar.vue` (89), `WorldM3Overlays.vue` (91), `Hd2dEnvironmentPills.vue` (95), `createWorldViewportControllers.ts` (222), `useWorldM2Controller.ts` (116), `dispatchM2Action.ts` (214), `worldZoneTitles.ts` (19).
- Locales: `src/locales/vi.json` (3,438), `src/locales/en.json` (3,438) — 1,980 leaf keys each.

**2. Already Live & Wired**
- **WebAudio 72 WAVs:** `audio-manifest.json:2-11` defines 72 WAVs (`ambient:14, bgm:5, combat:25, footstep:8, profession:10, ui:10`). `WuxiaAudioBridge.ts:86-310` fetches/zod-validates the manifest, unlocks WebAudio (`:135-148`), decodes/caches buffers, enforces `60ms` SFX cooldown (`:83,169-177`), and degrades silently if muted/headless.
- **11-Zone Ambient/Footstep Controller:** `WorldAmbientAudioController.ts:19-112` maps all 11 zones (`WORLD_ZONE_AUDIO_PROFILES`) to distinct `bgmId`/`ambientId`/`footstepId`/`accentIds`, plus starter terrain footsteps (`Road00`/`ST00`/`Grass_Audio00`) and proximity accents (`Lake01`/`Burning`/`wind01`/`Bird01`) driven in `update()` (`:131-181`).
- **Viewport Shell & Store:** `main.ts:15-27` wires Pinia + `vue-i18n` (`vi` default, `en` fallback) and mounts `App.vue:6-8` -> `WorldViewport.vue`. `WorldViewport.vue:41-226` boots `SessionCoordinator` + `mountPhaserHost`, throttles snapshots (`>=0.08s` or `uiSig`, `:183-202`), blocks world input under overlays (`:60-78`), binds `F3`/`Escape` (`:123-132`), and mounts `WorldM2Toolbar.vue:18-53` (10 drawers + Relays), `Hd2dEnvironmentPills.vue:10-63` (5 time x 8 weather modes), lazy `WorldM2DrawerHost.vue:29-56` + controllers, `WorldM3Overlays.vue:8-65`, and `worldZoneTitles.ts:3-18` (11 zones). `worldHudStore.ts:131-369` keeps detached M1-M9 projections (`MIN_OFFLINE_MODAL_SECONDS=60`, `:121,264-277`).
- **i18n:** `vi.json` & `en.json` hold 1,980 matching leaf keys across 52 namespaces (`tests/architecture/i18nKeyParity.test.ts:19-44`).

**3. Stubbed / Unwired / UX Gaps Found**
- **37/72 WAVs Unreferenced in Prod:** Exact quoted-ID scan shows 37/72 WAV IDs unreferenced anywhere in prod `src/**`: **0/10 `ui`**, **0/10 `profession`**, **3/8 `footstep`** (`IsWater01`, `HObject00`, `Snow00`), and **14/25 `combat`** (while `'block'` only matches non-audio `CombatHitPipeline.ts:68,380` & `Ws3dWorldHost.ts:104,366`). `WuxiaAudioBridge.ts:66-70,87` also lacks per-channel gain buses, `localStorage` persistence, and preloading while muted.
- **Missing Entry/Lifecycle Screens:** `App.vue:6-8` renders `WorldViewport` directly; no Title, Auth, CharacterCreation, Onboarding, LoadingScreen, ErrorBoundary/ErrorScreen, or Feedback UI exists.
- **No Mobile Touch HUD:** `WorldViewport.vue` & `WorldM2Toolbar.vue:57-88` are desktop-only; no touch joystick, skill arc, rotate overlay, or safe-area shell exists.
- **No WebGL Quality / Audio / Locale Settings UI:** `Hd2dEnvironmentPills.vue:45-64` cycles only time/weather; no graphics quality, volume sliders, or runtime `vi`/`en` switcher (`main.ts:19` hardcodes `'vi'`).
- **`travelToastKey` Leak into `SectPanel`:** `worldHudStore.ts:101,105-111` has `m4StatusKey`..`m7StatusKey` but no `sectStatusKey`. `WorldViewport.vue:300` binds `:sect-status-key="hudStore.travelToastKey"` into `WorldM2DrawerHost.vue:74,239` (`SectPanel`), colliding with `WorldM3Overlays.vue:39,53`.

**4. `tutienidle` Counterpart Delta**
- **Audio:** `AudioCueManifest.ts:253-386` defines 93 literal cue rows (plus `expand()` families: 49 skills, 10 reactions, 41 impacts, 37 combos, 4 home times) on 3 channels (`AudioChannels.ts:4-12`), backed by Tone.js chain + music ducking (`AudioManager.ts:307-1062`) and persisted `stores/audio.ts:18-147` (`master`/`music`/`sfx`/`ui` + `reducedShake`).
- **Touch & Back-Stack:** `components/touch/` has 14 prod files (`TouchHudShell.vue:1-178`, `RotateDeviceOverlay.vue:1-93`, joystick, skill arc, `LinhPhuButton`/`Fan`) plus history-sentinel `useAndroidBackStack.ts:14-135`; HKH has none.
- **Shell/Stores:** `App.vue:1477-1620` composes `OnboardingStage`, `AuthEntryScreen`, `CharacterCreationScreen`, `LoadingScreen`, `ErrorBoundary`/`ErrorScreen`, `UpdateBanner`, `FeedbackService`, and split `stores/{ui,error,notification,offlineSummary,saveIssue}.ts`.

**5. Top 3 Next Tasks (Owner 19 Scope)**
1. **Wire UI & Profession Audio + Channel Settings Store:** Split `WuxiaAudioBridge.ts` into `bgm`/`ambient`/`sfx`/`ui` gain buses with persisted `audioSettingsStore.ts`, allow preloading while muted, and wire all 10 `ui` + 10 `profession` WAVs in drawer/overlay/viewport handlers.
2. **Fix `travelToastKey` Leak & Add Settings Modal:** Add dedicated `sectStatusKey` in `worldHudStore.ts` (decouple `WorldViewport.vue:300`) and add a Settings drawer (`WorldViewport` + `WorldM2Toolbar`) for WebGL quality presets, channel volumes, and `vi`/`en` locale toggle.
3. **Add Lifecycle Guards & Mobile `TouchHudShell`:** Add `ErrorBoundary`, `LoadingScreen`, and history-backed back-stack to `App.vue`/`WorldViewport.vue`, plus a responsive `TouchHudShell` (`RotateDeviceOverlay`, virtual stick, context/skill controls).

---

## Owner 20 — Map Creation Studio, Pipeline Asset, Cloud & QA

- **Phiên Agent:** [Owner 20](conversation://557e24e9-b11b-4d9f-a08f-b0b57d749e4a) (`557e24e9-b11b-4d9f-a08f-b0b57d749e4a`)
- **Phạm vi file độc quyền:** `tools/`, `scripts/`, `infra/cloud/`, `qa/`, `tests/`, root configs

**Owner 20 Audit — Map Creation Studio, Asset Pipelines, Cloud & QA**

### 1. HKH Owned Files & LOC (code/config, excl. `node_modules`, `dist`, `work`)
- `tools/`: `map-creation-studio/` (41 non-project files, 13,110 LOC: 23 `src/`, 3 `server/`, 1 `fixtures/`, 9 `tests/` [8 Vitest + `p14-runtime-smoke.mjs`], 5 configs; plus 26 `projects/` folders, 104 JSONs, 297,066 LOC), `ws3d-pipeline/` (12 files, 11,664 LOC), `wuxia-sprite-pipeline/` (35 files, 17,281 LOC excl. `work/`).
- `scripts/`: 32 files, 68,485 LOC (`qa/` 12 `.mjs` 2,149L; `proto/` 17 `.py` 31,025L + `colong_1to1_root_motion.json` 35,209L; `check-bundle-split.mjs` 92L; `dev-port.ts` 10L).
- `infra/cloud/`: 20 files, 3,273 LOC (`gcp/` 8 incl. 3 `.tf`, `colab/` 7, `audio/` 2, `sync/` 2, `client/` 1).
- `qa/`: 2 files, 581 LOC (`lens-map.json` 576L, `size-allowlist.json` 5L).
- `tests/`: 44 `.ts` files, 10,338 LOC (22 `architecture/` + 2 helpers 2,789L, 11 `e2e/` 5,448L, 7 `property/` 1,648L, 2 `simulation/` 453L).
- Root configs (5 files, 403 LOC): `package.json` (92L), `vite.config.ts` (76L), `playwright.config.ts` (36L), `.dependency-cruiser.cjs` (136L), `eslint.config.js` (63L).

### 2. Already Live & Wired
- **MCS:** `tools/map-creation-studio/vite.studio.config.ts:12-29` mounts `server/projectStorePlugin.ts:132-255` over `projectStore.ts:142-288` (file locks + JSONL CAS). `npm run test:mcs` passed 8 suites / 84 tests; `tests/p14-runtime-smoke.mjs:28-60` runs live Playwright smoke.
- **Pipelines:** `tools/ws3d-pipeline/build_all_11_scenes.py:26-36`, `compile_ws3d_maps.py:665-707` (11-zone BFS + portal graph), `pack_gulong_rigs.py:40-80`; `tools/wuxia-sprite-pipeline/pack_level_b.py:46-65` + `unity/Editor/BakeWuxiaShowcase.cs:17-57` (Python `unittest` 11/11 OK); `scripts/proto/` extractors/packers.
- **Cloud/Flow:** `infra/cloud/gcp/{provision_vm.sh:25-102,switch_vm_mode.sh:14-90,terraform/main.tf:40-125,idle_watchdog.sh:26-87}`, `colab/submit_job.py:20-70`, `sync/sync_assets_from_drive.sh:26-89`, `audio/process_flow_audio.py:53-94` (`tests/architecture/cloudFlowAudioContract.test.ts:94-232`).
- **QA & Verification:** `npm run verify` (`package.json:33`) passed end-to-end: `vue-tsc`, `type-check:mcs`, `eslint` (0 warnings), `depcruise` (475 modules / 0 violations), `knip`, `qa:check` (`3445/3445` lens-mapped, 161 core / 458 src clean, 366 prod files / 14 >400L warnings), `qa:self-test` (8/8 canaries), Vitest (110 files / 387 tests), `test:mcs` (84 tests), `vite build` + `check-bundle-split.mjs:69-83` (entry `63KB < 900KB`, phaser `1093KB`, 24 chunks). Plus 11 `tests/e2e/*.spec.ts` (`playwright.config.ts:15-34`) + `p14-runtime-smoke.mjs` (12 Playwright scripts) and 2 soak sims (`tests/simulation/m1CombatSoak.test.ts:44-81`, `m2ProgressionAndCombatSoak.test.ts:23-82`).

### 3. Stubbed / Drift / Gaps Found
- **MCS 26-project draft & path drift:** All 26 `tools/map-creation-studio/projects/*/source/scene.json` are `navigationStatus: "draft"` (e.g. `thanh_phong_thon/source/scene.json:45`), 0 ledger lines (`approvals/` missing in 25, empty in 1), only `compiled/draft-preview/`. Meanwhile `projectStorePlugin.ts:23-25` & `p14-runtime-smoke.mjs:20` default to `art-source/map-studio-projects` (only `.gitkeep`), hiding all 26 projects; only 11 production bundles exist via `compile_ws3d_maps.py:691`.
- **Hardcoded Windows paths:** `scripts/proto/extract_wutong_lv25.py:40,1275,2751` hardcodes `PAK_PATH = r"E:\Games\Wandering Sword\..."`; `extract_ws_zones.py:42,2458` hardcodes `DEFAULT_COORD_SCRATCH` (`C:\Users\hnkm0\...`) and calls `base.PAK_PATH`. `tools/ws3d-pipeline/reskin_hero_vo_mon.py:11` only cites `C:\Program Files\...` in its docstring (`lines 32-33` use `SCRIPT_DIR`), while `build_jiangnan_village_kit.py:24,26`, `build_jiangnan_starter_skin.py:1007`, and `tools/wuxia-sprite-pipeline/{build_thanh_phong_thon_pixel_hd.py:41,render_cel_anime_chars.py:25,562,render_tieu_xa_and_animals_blender.py:46,49}` hardcode Windows paths at runtime.
- **VFX registry drift:** `scripts/proto/pack_vo_mon_da_cau_quyen_assets.py:556-564` checks `if "slots" in reg`, whereas `vfx_slot_registry.json` uses `"textures"` (65 entries), silently skipping all 6 `tex_dc_*` IDs (`lines 418-493`) in `manifest.json` (71 textures). `tests/architecture/ws3dAssets.test.ts:551-553` only checks file existence.
- **Desktop/PWA gap:** Zero Electron or PWA packaging in `package.json:1-91` or `vite.config.ts:1-75`.

### 4. `tutienidle` Counterpart Delta
- `E:\tutienidle\game\electron\` (2 files, 665 LOC: `main.ts:1-100`, `preload.ts:13-192`) provides Electron main/preload (`combatClockHost`, `quitFlush`, `UpdateService`, `DiagnosticBundle`, `GuestCredentialStore`), `dist:win`, `audit:electron`; HKH has 0.
- `E:\tutienidle\game\scripts\qa\` (65 files, 10,930 LOC) runs schema-v3 gate/hunt/mutation/HMAC certificates (`cli.mjs:1-120`, `gate/gate.mjs:12-60`); HKH uses 12 lightweight Phase 0A `.mjs` checks + `qa/{lens-map.json,size-allowlist.json}`.
- `E:\tutienidle\game\tools\` (53 files, 16,254 LOC) holds earlier MCS + `wuxia-sprite-pipeline` (`BakeWuxiaShowcase.cs` 0L), while `E:\tutienidle\tools\` (1,101 code files, 440,083 LOC) hosts `agent-sprite-forge`, `hkmf-map-forge`, `pixellab*`, `tiled`; HKH replaced 2D generators with `ws3d-pipeline`, `scripts/proto/`, and `infra/cloud/`.

### 5. Top 3 Concrete Next Tasks
1. Reconcile `projectStorePlugin.ts:23-25` & `p14-runtime-smoke.mjs:20` with `tools/map-creation-studio/projects/`, then freeze/unify the 26 `draft` projects.
2. Fix `pack_vo_mon_da_cau_quyen_assets.py:556-564` to write `tex_dc_*` into `vfx_slot_registry.json["textures"]` and assert manifest-registry parity in `tests/architecture/ws3dAssets.test.ts:551-553`.
3. Parameterize hardcoded Windows paths via env/CLI (`extract_wutong_lv25.py:40`, `extract_ws_zones.py:42`, `build_jiangnan_village_kit.py:24,26`, `build_jiangnan_starter_skin.py:1007`, `wuxia-sprite-pipeline/*.py`), and add Electron/PWA packaging if scoped.

---
