# BÁO CÁO KIỂM TOÁN MÃ NGUỒN THỰC TẾ, ĐỐI CHIẾU `tutienidle` & ĐỊNH HƯỚNG PHÁT TRIỂN `Hiệp Khách Hành`

> **Nguyên tắc kiểm toán:** **KHÔNG đọc bất kỳ file `.md` hay tài liệu thiết kế nào trong `docs/**`.** Mọi số liệu, trạng thái chức năng, lỗ hổng kiến trúc, mock cục bộ, lỗi runtime và đối chiếu ngang với `E:\tutienidle` (chỉ đọc — tuyệt đối không sửa file nào bên `tutienidle`) đều được **20 Agent Chuyên Trách (`1 Agent = 1 Mảng Duy Nhất`)** đọc trực tiếp từng dòng code thật trong `.ts`, `.vue`, `.py`, `.sql`, `.mjs`, `.cjs`, `.json` tổng hợp lại.
>
> **Ngày chốt số liệu:** `2026-11-28` | **Cổng kiểm định gần nhất:** `npm run verify` ĐẠT 100% (`vue-tsc`, `eslint --max-warnings 0`, `depcruise` 475 modules / 0 vi phạm, `knip`, `qa:check` 3445/3445 file, `qa:self-test` 8/8, Vitest `110 files / 387 tests`, MCS `8 files / 84 tests`, `vite build` entry `63KB < 900KB`).

---

## Phần 1 — Phân Quyền 20 Agent Chuyên Trách (`1 Agent = 1 Mảng Duy Nhất`)

> **Xác nhận kỷ luật điều phối:** Đã bỏ giới hạn 10 agent và tổ chức đúng **20 Owner Agents (`TypeName: self`)**, giữ nguyên trạng thái `idle` (không `kill`) để từ nay về sau, mọi yêu cầu chỉnh sửa/mở rộng của từng mảng chỉ giao thẳng qua `send_message` cho **duy nhất Owner phụ trách mảng đó**, không làm chồng chéo sang file của Owner khác.

| ID | Agent & Link Phiên | Mảng Duy Nhất Sở Hữu | Phạm Vi File Chính Tại `Hiệp Khách Hành` | Đối Chiếu `tutienidle` | Tồn Đọng Lớn Nhất |
|---:|---|---|---|---|---|
| **01** | [Owner 01](conversation://0816f088-33f8-4af2-807e-1c263f453973) | Tu luyện, Cảnh giới & Offline Idle | `core/{cultivation,idle}/`, `foundation/{clock,realm}.ts`, `OfflineReportModal.vue`, `ProgressionBottleneckCard.vue` | `core/{cultivation,idle,realm}/` | `martial_sovereign`/`martial_monarch` dormant; `invariants.ts:44` vs 10h; `OfflineReportModal` cứng nhãn 8h; Advisor lỗi `undefined` -> `50`. |
| **02** | [Owner 02](conversation://0028a266-72bf-41ef-a887-3e4ef87a902c) | Chỉ số, Luyện thể, Thiên phú & Rèn Ngũ Căn | `core/{stats,body,talent}/`, `data/{body,talents}/`, `CharacterProgressionPanel.vue` | `core/{stats,training,talent}/`, `realm/` | Rèn Ngũ Căn & Luyện Thể ẩn còn nút thắng 1-click; 12/34 thiên phú (chủ yếu Nghề) stub rỗng; xung đột trần `StatCap` (`14k` vs `1.4M`). |
| **03** | [Owner 03](conversation://24f91480-4969-4c54-81ef-2a22a18f78f4) | Tâm pháp, Node Cây Kỹ Năng & Đả Cẩu Quyền | `core/{heart-method,nodes}/`, `data/heart-methods/`, `voMonBasicKit.ts`, `HeartMethod*.vue` | `core/{technique,skill-set}/`, `NodeSystem.ts`, `HanhDaoSystem.ts` | 3/4 hộp võ học chung & `voMonBasicKit [2..4]` còn placeholder/2D; thiếu nâng cấp cấp tâm pháp Nghề (`maxLevel:15`); `NodeSystem` thiếu khóa `branchOnly`/`sectExclusive`. |
| **04** | [Owner 04](conversation://ab71ddef-4e89-4424-99a5-2f18e8acfef8) | Công thức Sát thương, Phản ứng Ngũ Hành & Đỡ đòn | `core/{combat,reaction}/`, `data/reaction/`, `world-combat/{Parry,ReactionPayoff,CombatDefeat}*`, `CombatVitalsHud.vue`, `CombatDefeatReportCard.vue` | `core/{combat,reaction,buff2,proc,element}/` | `RealtimeReactionAdapter` bỏ rơi `potency`/`stacks`/`maxDuration`; `ReactionFieldSystem` (`MocChung`/`HoaLien`) chưa nối; `extendedParry` đi vòng bỏ qua riposte/break. |
| **05** | [Owner 05](conversation://6d0ca5c1-661d-4bd6-916c-a498fe3d1e63) | Runtime Chiến đấu Thời gian thực, Combo & AI Quái | `core/world-combat/**` & `spatial/**` (trừ 4 file Owner 04), `SkillBarHud.vue` | `core/{world-combat,battle,simulation}/` | AI quái 0 đạn tầm xa (`spawnHostileProjectile` chết); detour AI đụng `cacheKey='default'` & bước ngắn `1.8px`; HUD ẩn `charges`; Auto-farm quá sơ sài. |
| **06** | [Owner 06](conversation://659bd804-18bb-435c-9e46-fc283c2ec68c) | Khung Môn phái (`Rule A13`), Thiếu Lâm & Võ Đang | `core/sect/*.ts`, `modules/{thieu_lam,vo_dang}/`, `SectPanel.vue`, `SectEnrollCard.vue` | `core/{kiem-tu,the-tu}/`, `ThaiHuyenExecutor.ts` | Port `onCombatTick`/`onHitResolved`/`onChannelOpposedStatCheck` chưa nối; Thiếu Lâm hardcoded sàn `tl_sa_di`; `SectPanel` lộ logic `tuc_gia`. |
| **07** | [Owner 07](conversation://8afcd37a-101c-42a0-81f5-a70ed522c11d) | 3 Môn phái chờ 3D (`Cái Bang`, `Đào Hoa Đảo`, `Ngũ Độc`) | `core/sect/modules/{cai_bang,dao_hoa_dao,ngu_doc}/` | `core/{phap-tu,kiem-tu}/` (`PhapTuExecutor`) | **36/36 chiêu còn là stub `attack` 8 frame** (`gl_skill_empty_001`); thiếu GLB/anim `hidden_flute` & `dual_dagger`; lệch tuần Thứ Năm vs Thứ Hai. |
| **08** | [Owner 08](conversation://ef7373ab-40bf-4970-947c-90ab9d6a4d83) | Cổng Đột phá & Đấu trường Tâm Ma 9 Đợt | `core/breakthrough/`, `game/breakthrough/`, `BreakthroughArenaHud.vue` | `core/tribulation/` + `GoldenCore*.ts` | Đấu trường đi tắt bỏ qua `CombatHitPipeline`/Reaction/`stages`/`aimPoint`; rớt `extremeChallenge`; lọt text thô `{{ seal }}`; còn dùng 2D Phaser riêng. |
| **09** | [Owner 09](conversation://08481c88-0f74-46c3-99e4-aef104cae223) | Bản đồ Thế giới, Dịch trạm, Quái & NPC | `core/{world,npc}/`, `data/{maps,world,enemies}/`, `RelayTravelModal.vue`, `NpcDialogOverlay.vue`, `WorldHudHeader.vue`, `useWorldM3Controller.ts` | `core/{world,enemy}/`, `data/{world,enemy}/` | **8/11 vùng không có quái (`0` spawns)**; chỉ có **3 mẫu quái** (so với 83 ở TTI); `traversePortal` thiếu `unlockStoryFlag`; `open_beggar_intel` chưa nối hook. |
| **10** | [Owner 10](conversation://a4bd700b-3a3e-48e2-aded-b16c402392a8) | Trang bị, Bảo thạch Ngũ Hành, Bộ & Thương nhân | `core/equipment/`, `data/{equipment,shops}/`, `EquipmentPanel.vue`, `MerchantPanel.vue` | `core/{equipment,drop,item,material,inventory}/` | `han_suong_4` & `ban_thach_4` vô tác dụng; `overflowQueue` không có nút nhận; `wash` thiếu khóa dòng & có tag chết `speed`; Thương nhân dừng ở Tier 1 kiếm. |
| **11** | [Owner 11](conversation://57560b22-0263-4ee7-aec8-37ee1ca9d7c9) | Thần binh Bản mệnh & 13 Danh hiệu Minh Ký | `core/natal-weapon/`, `data/natal-weapon/`, `NatalWeaponPanel.vue`, `NatalMingJiSection.vue` | `core/{artifact,mingji}/` | Spirit Strike bỏ qua Reaction payoff & phát VFX `'physical'`; áp tiêu M7/Reaction/DoT/Riposte không ghi Minh Ký; `gauntlet` viết nhầm `'fan'` sai màu. |
| **12** | [Owner 12](conversation://22af7903-495b-490b-9dc0-d566bc959ee4) | Ngũ Hành Bách Nghệ & Chế tác | `core/profession/`, `data/professions/`, `Profession*.vue`, `useWorldM4Controller.ts` | `core/{alchemy,artisan,building,companion,formationMaster,garden,herbalist,linh,miner,pill,production,profession,talisman}/` | `raise_sub_roll` copy nhầm logic khiến `subAffixes` rỗng; 17 công thức kẹt ở Lv `<= 2`; minigame là `<input range>` 0.85; mỏ chung chỉ giả lập local. |
| **13** | [Owner 13](conversation://a4cc6717-8807-4e45-bedc-2f2bfac9609d) | Kinh tế Bạc khóa & Chợ Ký gửi (`10%` thuế) | `core/{economy,market}/`, `ConsignmentMarketTab.vue` | `core/economy/`, `HerbMarketSystem.ts`, `ArtisanCommissionMarket.ts`, `AlchemyCommissionSystem.ts` | Chợ 100% local + 2 món NPC giả; **lỗi mất đồ âm thầm** khi hủy/nhận thư lúc túi đầy (`cancelListing`/`claimMail`); bạc dư bị vứt bỏ thay vì escrow; SQL `purchase` chưa trừ/cộng ví. |
| **14** | [Owner 14](conversation://fa0cb772-01a7-4f3b-af18-405136487f23) | Nhiệm vụ, Kỳ ngộ, Thành tựu & Ngoại trang Gacha | `core/{quest,achievement,cosmetic}/`, `data/{quests,cosmetics}/`, `JiangHuChroniclePanel.vue`, `*Tab.vue`, `RandomEncounterBanner.vue` | `core/{quest,achievement,reward}/`, `SupabaseRewardGrantService.ts` | Quest chưa tự theo dõi kill/craft/travel (dùng nút bấm tay); 8 trang phục Gacha dùng chung 2 pack; thiếu 3 `SQ-SECT-*`; Gacha quay RNG ở client. |
| **15** | [Owner 15](conversation://ee976a31-326f-4a0f-aa82-eed1de1d837a) | Phó bản, Boss Hoàng Kim, Sát thủ & Quỹ Thể lực | `core/{dungeon,reward}/`, `data/dungeons/`, `Dungeon*.vue`, `BestiaryBossTab.vue`, `RewardOffersTab.vue`, `useWorldM6Controller.ts` | `core/{dungeon,reward}/` (`DungeonArenaController`) | **Chưa có đấu trường 3D thật cho phó bản/Boss** (toàn nút click hoàn thành / hardcoded `1500` dmg); 6 aura JX1 chỉ để trưng; bỏ rơi `staminaMultiplier`. |
| **16** | [Owner 16](conversation://4f53e4f4-e999-4a96-b1c6-7a21161dd895) | Đa người chơi, Phân tuyến, Tỷ thí, Co-op & Tiêu xa | `core/multiplayer/`, `services/multiplayer/`, `ConvoyBountyTab.vue`, `ShardPeerInspectTab.vue`, `DuelCoopTab.vue`, `JiangHuMultiplayerPanel.vue` | `core/multiplayer/`, `server/`, `SupabaseWorldChatService.ts`, `WorldRemotePlayersRenderer.ts` | `WorldMultiplayerClientService` giả lập 100% local; Hub bị tách đôi giữa Session vs UI M7; 0 render người chơi khác trong WS3D; nút UI PvP nối chuỗi giả lập. |
| **17** | [Owner 17](conversation://3cac3c88-9371-47de-91ff-0331c394949d) | Điều phối Phiên, Save v1, Auth & Supabase SQL | `core/{orchestration,contracts}/`, `foundation/{eventBus,ids,saveContracts,spatial25d,element}.ts`, `services/save/`, `supabase/` | `game/{GameManager,SaveRestore}*`, `services/{auth,cloudSave,session,supabase}`, `36` SQL migrations | `@supabase/supabase-js` chưa cài; **0 Auth / 0 WAL CloudSave**; `SaveCoordinator.ts` là code chết; SQL cho client ghi thẳng `character_saves`, 0 index, 0 trigger. |
| **18** | [Owner 18](conversation://8bdbf89b-1093-452c-aa14-13186f124343) | Engine 3D WS3D, Nhân vật Cel-Anime & VFX 3D | `game/ws3d/`, `PhaserHost.ts`, `world/WuxiaPhaserBridge.ts`, `presentation/{assets,vfx-spatial}/` | `game/` (Phaser 4), `presentation/`, `pixelfx/` | `src/presentation/vfx-spatial/` (35 file, **7.764 LOC**) **chết 100%**; `applySkinSlotOverride` & `hasBellWardVisual` chưa nối; thiếu parry các vũ khí ngoài Kiếm. |
| **19** | [Owner 19](conversation://c43e51a2-09ca-41bb-8433-81caa68c6ff5) | Âm thanh WebAudio, Vỏ UI, HUD Store & i18n | `game/audio/`, `audio-manifest.json`, `App.vue`, `main.ts`, `stores/`, `WorldViewport.vue`, `WorldM2*`, `locales/{vi,en}.json` | `core/audio/`, `components/touch/`, `stores/*`, `AudioManager.ts` | **37/72 file WAV chưa được gọi** (0/10 UI, 0/10 Nghề); thiếu màn Title/Auth/Tạo nhân vật/Settings/Mobile Touch HUD; `travelToastKey` rò vào `SectPanel`. |
| **20** | [Owner 20](conversation://557e24e9-b11b-4d9f-a08f-b0b57d749e4a) | Map Creation Studio, Pipeline Asset, Cloud & QA | `tools/`, `scripts/`, `infra/cloud/`, `qa/`, `tests/`, root configs | `tools/` (`agent-sprite-forge`, `hkmf-map-forge`), `electron/`, `scripts/qa/` | **26 project MCS kẹt ở `draft`** và lệch đường dẫn `art-source/map-studio-projects`; nhiều script `.py` dính path Windows cứng; thiếu đăng ký 6 `tex_dc_*` vào VFX registry. |

---

## Phần 2 — Bức Tranh Tổng Quan Kiến Trúc & Quy Mô Mã Nguồn Thực Tế

Đo trực tiếp trên ổ đĩa (loại trừ `node_modules`, `.git`, `dist`, `work`, `tmp`) cho thấy hai dự án ở **hai pha kiến trúc khác nhau rõ rệt**:

1. **`E:\HiepKhachHanh` — Khung Võ Hiệp 3D Sạch, Mảnh Mai, Kỷ Luật Cao (~102k LOC `src/`):**
   - `src/`: **445 file code (`102.117 LOC`)** gồm `366` file prod (`80.881 LOC`) + `79` file unit test (`21.236 LOC`), kèm `13` file JSON (`56.772 LOC` = 11 map bundle + `vi.json`/`en.json`).
   - `src/core/`: **161 file prod (`33.801 LOC`) + 50 test (`13.529 LOC`)** chia thành **28 domain con**, sạch 100% không dính Vue/Pinia/Phaser/Supabase.
   - `src/game/`: **63 file prod (`20.425 LOC`)** + **9 test (`4.297 LOC`)** — nổi bật là **`game/ws3d/` (`57 prod / 19.132 LOC`)** chạy Three.js HD-2D cel-anime thật; Phaser 4 chỉ còn lazy-load cho mỗi `BreakthroughArenaScene` (`118 LOC`).
   - `tests/`: **44 file (`10.294 LOC`)** (`22` architecture + `2` helper, `11` Playwright E2E, `7` property tests, `2` simulation soak).
   - `tools/` (`81` code `36.539 LOC` + `107` JSON `298.259 LOC`), `scripts/` (`31` code `33.245 LOC` + `colong_1to1_root_motion.json` `35.208 LOC`), `infra/` (`20` file Cloud GCP/Colab/Flow audio), `supabase/` (**1 file SQL / `391 LOC`**).

2. **`E:\tutienidle` — Kho Code Tu Tiên Khổng Lồ Đã Chạy Thực Chiến Beta (~813k LOC `game/src/`):**
   - `game/src/`: **2.780 file code (`813.248 LOC`)** (`1.575` prod `506.833 LOC` + `1.205` test `306.415 LOC`) + `5` JSON (`10.181 LOC`).
   - `game/src/core/`: **64 thư mục con** (`663` prod `202.964 LOC` + `679` test `167.504 LOC`) — gấp ~6x quy mô core của HKH!
   - Hạ tầng xung quanh rất đồ sộ: `game/tests/` (`260` file / `63.610 LOC`), `game/supabase/` (**36 file SQL / `9.908 LOC`**, **15 bảng**, **45 hàm RPC**), `game/electron/` (`2` file / `663 LOC`), `game/server/` (`AuthoritativeGameServer.ts` `599 LOC`), `pixelfx/` (`296` JS/MJS `45.953 LOC` + `45` JSON `20.329 LOC`), `tools/` gốc (`463` file code `229.925 LOC` + `582` JSON `201.878 LOC`).

| Lớp Hệ Thống | `Hiệp Khách Hành` (Thực tế) | `tutienidle` (Thực tế) | Đánh giá Kiến trúc |
|---|---:|---:|---|
| Core Gameplay (`core/`) | `161 prod / 33.801 LOC` (28 mảng) | `663 prod / 202.964 LOC` (64 mảng) | HKH gọn, sạch, Rule A13 xuất sắc; TTI sâu hơn ~6x về nội dung & anti-cheat. |
| UI Components & Stores | `52 prod / 10.875 LOC` + `1 store / 370L` | `345 prod / 95.478 LOC` + `11 stores / 2.830L` | HKH chưa có Title/Auth/CharCreate/Settings/TouchHUD; TTI có đủ + 14 comp Mobile Touch. |
| Rendering Engine (`game/` + `presentation/`) | Three.js **3D `ws3d`** (`57 prod / 19.132L`) + Phaser arena; **`vfx-spatial` 7.764L thừa** | Phaser 4 2.5D (`CombatScene` 4.626L) + `pixelfx` (45kL) + `vfx-spatial` | HKH vượt trội hoàn toàn về công nghệ đồ họa (3D cel-anime + GLB Cổ Long 1:1). |
| Online Backend & Client (`services/` + `supabase/`) | `16 prod / 893L` (100% mock local) + **1 SQL (`391L`)** | `57 prod / 18.280L` + `AuthoritativeGameServer` + **36 SQL (`9.908L`)** | Đây là khoảng trống lớn nhất của HKH hiện tại nếu muốn lên Online/Live. |
| Asset Pipelines & Tools | `ws3d-pipeline`, `wuxia-sprite-pipeline`, `scripts/proto`, `infra/cloud`, MCS v2 | `agent-sprite-forge`, `hkmf-map-forge`, `tiled`, `pixelfx` | HKH đã chuyển hẳn sang pipeline 3D GLB/Cloud Colab/Flow audio. |

---

## Phần 3 — Toàn Bộ Những Gì ĐÃ CÓ & Chạy Thật Trong `Hiệp Khách Hành`

Những phần dưới đây đã có code hoàn chỉnh, đấu nối sống với UI/loop và có test kiểm chứng:

### A. Nền Tảng Lõi, Đồng Hồ, Tiến Trình & Lưu Trữ Cục Bộ
1. **Đồng hồ & Chuỗi khôi phục bất biến (`Owner 01`, `Owner 17`):**
   - [TimeAuthority.ts](file:///e:/HiepKhachHanh/src/core/idle/TimeAuthority.ts), [SimulationTicker.ts](file:///e:/HiepKhachHanh/src/core/idle/SimulationTicker.ts), [SessionCoordinator.ts](file:///e:/HiepKhachHanh/src/core/orchestration/SessionCoordinator.ts), [SessionRestoreHelper.ts](file:///e:/HiepKhachHanh/src/core/orchestration/SessionRestoreHelper.ts).
   - Tuân thủ đúng pha `restore_slices -> reset_runtime -> settle_offline`, giới hạn tab nền `MAX_BACKGROUND_TAB_STEP_SECONDS = 30s`, Autosave mỗi `30s`, `LocalSaveRepository` lưu vào `localStorage` (`hiep_khach_hanh.save.v1`) kèm Zod validation cho `4` slice bắt buộc + `8` slice mở rộng ([saveSlices.ts](file:///e:/HiepKhachHanh/src/core/contracts/saveSlices.ts)).
   - Rã Chu Thiên (mỗi `60s` / `3.600s` / `28.800s`), trần offline `8h` (mở rộng `10h` qua thiên phú `hai_nap_bach_xuyen`), phạt `0.5x` khi có `satKhi > 0`, tự trích `40%` vào `QuanTheDiversion`, tự hồi `ClaimResourcePool` `24h`.
2. **Tu luyện, Chỉ số `x10` & Hyperbolic Rating (`Owner 01`, `Owner 02`):**
   - [CultivationSystem.ts](file:///e:/HiepKhachHanh/src/core/cultivation/CultivationSystem.ts), [HyperbolicRating.ts](file:///e:/HiepKhachHanh/src/core/stats/HyperbolicRating.ts), [StatCalculator.ts](file:///e:/HiepKhachHanh/src/core/stats/StatCalculator.ts).
   - 4 cảnh giới sống (`postnatal`, `innate`, `grandmaster`, `great_grandmaster`), tiểu cảnh `1..12` + `13..18` (`1.5x`). Công thức phòng ngự/bạo kích/né `Cap * R / (R + K_zone)` với `K_zone` nhân `10` theo từng tầng.
   - Hệ thống **Tạo nghệ (Qualification)** `6` vũ khí x `5` Ngũ Hành ([QualificationSystem.ts](file:///e:/HiepKhachHanh/src/core/stats/QualificationSystem.ts)), **Giang Hồ Lịch** ([JianghuProfile.ts](file:///e:/HiepKhachHanh/src/core/stats/JianghuProfile.ts)), **Luyện thể 4 chương** ([BodyProgressionSystem.ts](file:///e:/HiepKhachHanh/src/core/body/BodyProgressionSystem.ts)), và **34 Thiên phú** ([TalentSystem.ts](file:///e:/HiepKhachHanh/src/core/talent/TalentSystem.ts)) gồm easter-egg `tu_chat_binh_pham -> dai_tri_nhuoc_ngu`.

### B. Hệ Thống Võ Học, Chiến Đấu 2.5D/3D & Đột Phá Tâm Ma
3. **3 Slot Tâm Pháp, Cây Node & Đả Cẩu Quyền (`Owner 03`):**
   - [HeartMethodSystem.ts](file:///e:/HiepKhachHanh/src/core/heart-method/HeartMethodSystem.ts), [NodeSystem.ts](file:///e:/HiepKhachHanh/src/core/nodes/NodeSystem.ts), [DualSealAffixRunner.ts](file:///e:/HiepKhachHanh/src/core/nodes/DualSealAffixRunner.ts), [DaCauQuyenMastery.ts](file:///e:/HiepKhachHanh/src/core/heart-method/DaCauQuyenMastery.ts).
   - Có Shared Passive Pool dùng Ngân sách Chân Khí (`6 + 3*realmIdx + ...`), `9` Ấn Song Sinh (4 chung + 5 môn phái, `ICD >= 2.0s`), `10` tầng Đả Cẩu Quyền kèm chiêu `vo_mon_tam_bo_quyen` ([voMonBasicKit.ts](file:///e:/HiepKhachHanh/src/data/martial-arts/voMonBasicKit.ts)) chạy đủ 3 stage animation Cổ Long 1:1.
4. **Công thức Sát thương, 10 Phản ứng Ngũ Hành & Đỡ đòn (`Owner 04`):**
   - [CombatHitPipeline.ts](file:///e:/HiepKhachHanh/src/core/combat/CombatHitPipeline.ts), [EntityVitalsSystem.ts](file:///e:/HiepKhachHanh/src/core/combat/EntityVitalsSystem.ts), [RealtimeReactionAdapter.ts](file:///e:/HiepKhachHanh/src/core/reaction/RealtimeReactionAdapter.ts), [WorldParrySystem.ts](file:///e:/HiepKhachHanh/src/core/world-combat/WorldParrySystem.ts), [CombatDefeatTelemetry.ts](file:///e:/HiepKhachHanh/src/core/world-combat/CombatDefeatTelemetry.ts).
   - Đủ 2 lớp né (`spatial_miss`, `accuracy_evasion`, `melee_glancing` `0.6x`), Backstab `1.15x`, `EntityVitalsSystem` giữ độc quyền ghi HP/MP/Ward theo thứ tự hấp thụ (`EarthArmor -> externalWard -> currentWard -> ManaShield -> HP`).
   - Toàn bộ `10` cặp Phản ứng Ngũ Hành kích thật qua `WorldReactionPayoffExecutor`; hệ thống Đỡ đòn `0s` CD có phản kích Perfect Xử Quyết (trừ Boss) và hoàn thể lực.
5. **Runtime Chiến đấu 60Hz & Dẫn đường Né vật cản (`Owner 05`):**
   - [WorldCombatRuntime.ts](file:///e:/HiepKhachHanh/src/core/world-combat/WorldCombatRuntime.ts), [WorldComboSystem.ts](file:///e:/HiepKhachHanh/src/core/world-combat/WorldComboSystem.ts), [WorldNavSteering.ts](file:///e:/HiepKhachHanh/src/core/world-combat/WorldNavSteering.ts), [WorldCollisionWorld.ts](file:///e:/HiepKhachHanh/src/core/world-combat/spatial/WorldCollisionWorld.ts).
   - Chạy `60Hz`, tách bản sao `structuredClone` an toàn cho Vue/Three.js, né vật cản bằng thuật toán Liang-Barsky + detour góc, đã xử lý chuẩn lỗi standoff Nam/Bắc (`WorldNavSteering.ts:221-225`) và root-motion 1:1 Cổ Long.
6. **Khung Môn phái `Rule A13` & 2 Phái Hoàn Chỉnh 3D (`Owner 06`):**
   - [MartialSectKit.ts](file:///e:/HiepKhachHanh/src/core/sect/MartialSectKit.ts), [MartialSectSystem.ts](file:///e:/HiepKhachHanh/src/core/sect/MartialSectSystem.ts), `thieu_lam/` (`3/3` hộp: La Hán Bàn Nhược Quyền, Vi Đà Phục Ma Côn, Nhiên Mộc Từ Bi Đao — đã vá sampler 1:1 GLB), `vo_dang/` (`3/3` hộp: Thái Cực Vô Chiêu, Lưỡng Nghi Hóa Kình, Chân Võ Thất Tiết kèm trận Bát Quái 3D & kiếm bay).
7. **Đột phá 9 Đợt Tâm Ma & Checkpoint F5 (`Owner 08`):**
   - [BreakthroughGate.ts](file:///e:/HiepKhachHanh/src/core/breakthrough/BreakthroughGate.ts), [BreakthroughArenaRuntime.ts](file:///e:/HiepKhachHanh/src/core/breakthrough/BreakthroughArenaRuntime.ts) — chạy đủ 3 chương (Tâm Ma M1/M2/M3 -> Tâm Hỏa Khí Tiết -> Hư Ảnh Tông Sư), hỗ trợ F5 khôi phục checkpoint hoặc rút lui 0 phạt.

### C. Thế Giới, Trang Bị, Thần Binh, Nghề, Chợ, PvP & Nội Dung Khác
8. **11 Vùng Bản đồ MCS, 59 Vị trí NPC & 34 Model NPC (`Owner 09`):**
   - 11 zone đã load qua `1.0.0-mcs` bundle ([giaHungTownCatalog.ts](file:///e:/HiepKhachHanh/src/data/world/giaHungTownCatalog.ts)), 11 Dịch trạm + BFS dẫn đường ([WorldZoneGraph.ts](file:///e:/HiepKhachHanh/src/core/world/WorldZoneGraph.ts)), 59 điểm đặt NPC có đủ key `vi.json`, `34` `npc_*.glb`.
9. **Trang bị 7 Slot + Ngựa, 10 Bảo thạch, 12 Bộ & Thần binh (`Owner 10`, `Owner 11`):**
   - [EquipmentSystem.ts](file:///e:/HiepKhachHanh/src/core/equipment/EquipmentSystem.ts), [EquipmentSetCombatRunner.ts](file:///e:/HiepKhachHanh/src/core/equipment/EquipmentSetCombatRunner.ts), [UnarmedMastery.ts](file:///e:/HiepKhachHanh/src/core/equipment/UnarmedMastery.ts).
   - 12 bộ (`36` mốc bonus) chạy runtime, Tay không được ưu tiên tính mốc `5=6` + `UnarmedMastery`.
   - [NatalWeaponSystem.ts](file:///e:/HiepKhachHanh/src/core/natal-weapon/NatalWeaponSystem.ts), [MingJiSystem.ts](file:///e:/HiepKhachHanh/src/core/natal-weapon/MingJiSystem.ts): đủ 5 loại vũ khí, 3 lộ trình, 4 giai đoạn, 5 phẩm, `13` Minh Ký, Hộ Mệnh `15%` HP ở Tầng 3 và Kiếm Khí tự đánh `3s` ở Tầng 4 + quả cầu linh khí 3D quay quanh nhân vật.
10. **Bách Nghệ Ngũ Hành, Kinh tế Bạc & Chợ Ký gửi Logic Core (`Owner 12`, `Owner 13`):**
    - [WuXingProfessionSystem.ts](file:///e:/HiepKhachHanh/src/core/profession/WuXingProfessionSystem.ts): 0-stamina, `17` công thức, `18` mỏ tài nguyên, `5/ngày` tiêu xa.
    - [SilverLedger.ts](file:///e:/HiepKhachHanh/src/core/economy/SilverLedger.ts), [LocalConsignmentMarket.ts](file:///e:/HiepKhachHanh/src/core/market/LocalConsignmentMarket.ts): trần bạc UTC+0 theo cảnh giới (`200..10.000`), thuế chợ cố định `10%`, cọc `1%-2%`, TTL `48h/7d`.
11. **Nhiệm vụ, Kỳ ngộ, Phó bản, Tiêu xa PvP Logic Core (`Owner 14`, `Owner 15`, `Owner 16`):**
    - 38 nhiệm vụ (12 chính tuyến + 4 phụ rẽ nhánh + tuần hoàn/ngày/tuần), 13 thành tựu, Gacha ngoại trang (`30/90/180` pity, `0` P2W).
    - `ClaimResourcePool` (`24h` hồi `480..1.080`), 7 phó bản + 5 Boss Hoàng Kim + 3 sát thủ/ngày (dữ liệu & logic nhận thưởng).
    - State machine cho Tỷ thí `1v1` (`DUEL_HP_FLOOR = 1`), Co-op `3` người, Áp tiêu PvP (`3s` PK warmup, Level A bắt giam `300s`, tịch thu `100%` bạc lậu).

### D. Đồ Họa 3D WS3D, Âm Thanh, i18n & Công Cụ Pipeline
12. **Engine Three.js 3D HD-2D Thực Chiến (`Owner 18`):**
    - [Ws3dWorldHost.ts](file:///e:/HiepKhachHanh/src/game/ws3d/Ws3dWorldHost.ts), [ws3dPostPipeline.ts](file:///e:/HiepKhachHanh/src/game/ws3d/ws3dPostPipeline.ts), [ws3dCelActorRenderer.ts](file:///e:/HiepKhachHanh/src/game/ws3d/ws3dCelActorRenderer.ts), [ws3dVfxLayer.ts](file:///e:/HiepKhachHanh/src/game/ws3d/ws3dVfxLayer.ts).
    - Camera Telephoto `23.09°`, `UnrealBloomPass(0.50)` + Bokeh DoF + Color Grading + chu kỳ Ngày/Đêm `4` pha + `7` kiểu thời tiết + Bayer Dither + Jade X-Ray sau tường + `39` nhân vật GLB cel-anime + `4` vũ khí module + `7` VFX controller 3D sống.
13. **Âm thanh, Giao diện & `1.980` key song ngữ (`Owner 19`, `Owner 20`):**
    - [WuxiaAudioBridge.ts](file:///e:/HiepKhachHanh/src/game/audio/WuxiaAudioBridge.ts) + [WorldAmbientAudioController.ts](file:///e:/HiepKhachHanh/src/game/audio/WorldAmbientAudioController.ts) có `72` WAV khai báo và ánh xạ đủ `11` vùng đất.
    - `vi.json` & `en.json` khớp nhau tuyệt đối `1.980` key / `51` nhóm.
    - Cổng QA tự động cực sạch (`depcruise`, `knip`, `qa:check`, `qa:self-test`, `bundle-split`, `mcs` studio & `infra/cloud` scripts).

---

## Phần 4 — Toàn Bộ Những Gì ĐANG DỞ / GIẢ LẬP LOCAL / PLACEHOLDER / DORMANT / LỖI THẬT / CHƯA CÓ

Đây là danh sách trung thực những khoảng trống và lỗi thật nằm ngay trong code hiện tại:

### 1. Hạ Tầng Online & Lưu Trữ Chưa Có Thực Chất (`0%` Live Network)
- **Không có `@supabase/supabase-js` trong `package.json:35-44`.** Dự án **chưa có** màn Đăng nhập/Đăng ký/Guest Upgrade, **chưa có** Tạo nhân vật (`WorldCombatRuntime.ts:171` và `WorldCombatSnapshot.ts:164-166` gán cứng `'vo_mon_nam'` & `'Hiệp Khách'`), **chưa có** Cloud Save WAL chống mất dữ liệu hay khóa 1 session đăng nhập.
- **SQL Migration chưa hoàn thiện & bị cô lập (`Owner 17`, `Owner 13`, `Owner 16`):**
  - File [202611220001_wuxia_save_v1_consignment_gacha_bounty.sql](file:///e:/HiepKhachHanh/supabase/migrations/202611220001_wuxia_save_v1_consignment_gacha_bounty.sql) có `4` bảng & `5` hàm nhưng **0 file `src/` gọi tới**.
  - Lỗ hổng SQL: vẫn mở RLS policy `INSERT`/`UPDATE` trực tiếp trên `character_saves` (`:101-108`) cho phép client qua mặt CAS; `purchase_consignment_listing` (`:191-247`) chỉ đổi `status='sold'` mà **không trừ bạc người mua / không trả tiền người bán**; `record_outfit_gacha_pull` (`:267-318`) tin hoàn toàn `p_rarity` & `p_pity_*` từ client; `consignment_listings` ép `deposit_rate_bps = 200` (`:174`) mâu thuẫn `1%..2%` trong code TS; **0 `CREATE INDEX`**, **0 `CREATE TRIGGER`**, **0 `REVOKE FROM PUBLIC`**.
- **Multiplayer & Chợ là Mock (`Owner 13`, `Owner 16`):**
  - [WorldMultiplayerClientService.ts](file:///e:/HiepKhachHanh/src/services/multiplayer/WorldMultiplayerClientService.ts) dù chuyển mode sang `'remote_ws_supabase'` vẫn gọi thẳng về `localHub` trong RAM; `SessionCoordinator.shardHub` bị tách đôi với hub của `useWorldM7Controller`.
  - Danh sách peer xung quanh chỉ là 2 bot giả cố định (`'Tieu Su Muoi'`, `'Luu Lang Tieu Su'`); WS3D chưa render bất kỳ người chơi khác nào.

### 2. Mảng Nội Dung Võ Học, Môn Phái, Quái & Bản Đồ Còn Stub Nhiều
- **3 Môn phái (`Cái Bang`, `Đào Hoa Đảo`, `Ngũ Độc`) = 0/9 hộp võ học thật (`Owner 07`):** Cả **36/36 chiêu** đều là stub `attack` 8 frame, âm thanh rỗng `gl_skill_empty_001`, 0 `vfx3d`.
- **3/4 hộp võ học chung & `voMonBasicKit [2..4]` còn stub (`Owner 03`):** `thanh_phong_kiem_quyet`, `kim_cang_ban_thach_cong`, `ngu_hanh_am_duong_chuong` là placeholder 8 frame và không có đường rơi trong game; 3 chiêu `[2..4]` của Võ Môn vẫn trỏ flipbook 2D cũ.
- **Thiếu asset vũ khí & parry (`Owner 18`):** Chưa có GLB & bộ anim cho **Tiêu (`hidden_flute`)** và **Song Chùy/Chủy Thủ (`dual_dagger`)**; thiếu anim đỡ đòn/phản kích cho Côn, Đao, Quyền (hiện chỉ có `parry_sword` & `parry_execute_sword` của Võ Đang Kiếm; `parry_vd_quyen_block` chưa đấu nối).
- **Thế giới quá trống (`Owner 09`, `Owner 15`):** **8/11 vùng không có 1 con quái nào**; toàn game chỉ có **3 mẫu quái** (`wave1Mobs.ts`); **chưa có đấu trường 3D thật cho 7 Phó bản, 5 Boss Hoàng Kim, Sát thủ** (UI hiện chỉ là nút click hoàn thành hoặc đánh cố định `1500` dmg!).
- **6/8 Bộ Trang phục Gacha trùng model gốc (`Owner 14`):** `outfitGachaCatalog.ts` xoay vòng 2 pack starter; **3 phái** (`Cái Bang`, `Đào Hoa`, `Ngũ Độc`) thiếu nhiệm vụ cốt truyện `SQ-SECT-*`.
- **MCS 26 Project kẹt `draft` (`Owner 20`):** Tất cả `tools/map-creation-studio/projects/*` là `draft` và `projectStorePlugin.ts:23-25` trỏ nhầm vào `art-source/map-studio-projects` (rỗng).

### 3. Những Chức Năng Có Sẵn UI Giả Lập / Code Chết / Dormant
- **Code chết khổng lồ chưa dọn hoặc chưa nối:**
  - `src/presentation/vfx-spatial/` (**35 file prod / 7.764 LOC**) — **0 import** từ `src/` (`Owner 18`).
  - `src/services/save/SaveCoordinator.ts` (`211 LOC`), `invariants.ts`, `slices/*.ts` — **0 import** trong prod (`SessionRestoreHelper` tự viết lại, `saveNow()` bỏ qua kiểm tra invariant) (`Owner 17`).
  - `uDofEnabled` API, `setSwordTipPositionResolver` (`ws3dVfxVoDangPresets.ts:180`), `hasBellWardVisual` (comment rỗng), `applySkinSlotOverride` (`6` slot ngoại trang trên model 3D), `ReactionFieldSystem` (`MocChung`/`HoaLien`), `CombatDefeatTelemetry.recordCrowdControl` đều bị bỏ trống.
  - **37/72 file WAV** trong `audio-manifest.json` không bao giờ phát trong prod (`0/10` UI SFX, `0/10` Profession SFX, `14/25` Combat SFX) (`Owner 19`).
  - **12/34 Thiên phú** (`10` thiên phú Nghề + `bach_nghe_thong_hieu` + `xao_doat_thien_cong`) không có bất kỳ consumer nào (`Owner 02`).
- **Màn chơi "nút bấm ăn ngay" thay minigame / chiến đấu thật:**
  - Rèn Ngũ Căn (`dispatchM2Action.ts:164`: `runNguCanTraining(gameId, true)`), Luyện Thể ẩn 1-click (`:162`), Thanh trượt Nghề `0.85` (`ProfessionCraftTab.vue:67`), Phó bản `btn-dungeon-complete-*` (`DungeonRunTab.vue:103`), Boss Hoàng Kim `damageDealt: 1500` (`BestiaryBossTab.vue:131`), Nhiệm vụ `btn-quest-advance-*` + Kỳ ngộ `btn-trigger-encounter`, Tỷ thí `rawDamage: 9999` & Co-op 1-click (`DuelCoopTab.vue:47-72`), Tiêu xa nhảy `deltaProgress01: 1` (`ConvoyBountyTab.vue:40`).

### 4. Các Lỗi Logic Thực Tế Đã Phát Hiện Ngay Trong Code
1. **Mất trang bị vĩnh viễn khi túi đầy (`LocalConsignmentMarket.ts:191-193, 236, 258-259` — `Owner 13`):** `cancelListing` và `claimMail` đánh dấu `cancelled`/`claimed = true` trước khi đẩy đồ về túi mà không check kết quả trả về; đầy `100+20` slot là mất đồ. Thêm nữa bạc vượt trần `SilverLedger` bị vứt bỏ luôn thay vì vào escrow; `EquipmentPanel.vue` không có nút claim `overflowQueue`.
2. **`raise_sub_roll` copy nhầm logic & `subAffixes` rỗng (`WuXingProfessionSystem.ts:117-125` — `Owner 12`):** Bảo thạch `raise_sub_roll` bị gộp chung `boost_affix_group` nên nhân phẳng `1.25x` mà không roll dòng phụ nào; nghề kẹt ở Lv `<= 2`, không nâng cấp được tâm pháp Nghề (`maxLevel: 15`).
3. **Thần binh & Chiến đấu bỏ sót phản ứng/hộ mệnh (`Owner 11`, `Owner 04`, `Owner 05`):**
   - `Spirit Strike` vứt bỏ kết quả Reaction, hardcode VFX `'physical'`; áp tiêu M7 / Reaction / DoT / Riposte không cộng vào Minh Ký; `onHostileHitPlayer` không check Hộ Mệnh Tầng 3; `SPIRIT_WEAPON_HEX` viết `'fan'` thay vì `'gauntlet'`.
   - `StatCalculator.ts:314` ghi đè `armorMitigationPercent` vừa cộng; `extendedParry` ở `WorldCombatHitResolver.ts:307-310` bỏ qua hoàn thể lực/break gauge/telemetry; AI quái không bắn đạn (`spawnHostileProjectile` không ai gọi) và gửi `stepTarget` `~1.8px` làm tịt `WorldPathDetour`.
   - `han_suong_4` & `ban_thach_4` thiếu `passiveModifiers` nên vô dụng (`Owner 10`).
4. **Mâu thuẫn Giới hạn Offline, Trọng lượng Stat & Thiên phú (`Owner 01`, `Owner 02`, `Owner 06`, `Owner 07`, `Owner 09`, `Owner 15`, `Owner 19`):**
   - `idle/invariants.ts:44` khóa trần `8h` đụng độ `10h` (`EXTENDED_MAX_OFFLINE_SECONDS`); `OfflineReportModal.vue:42` luôn in `"Giới hạn 8 giờ"`.
   - `ProgressionBottleneckAdvisor.ts:116-120` kiểm tra `!== null` sau `?? 50` làm bật cảnh báo giả khi `cheapestAffordableNodeCost` bị `undefined`.
   - `StatCap.ts:22-23` nâng trần cảnh giới ngủ đông lên `100k..1.4M`, trái trần Zod `14_000` (`contracts/stats.ts:18`); `MAX_HIDDEN_BODY_REALMS = 4` vs `.max(6)`.
   - `ClaimResourcePool.ts:125` quên truyền `staminaMultiplier`; `BestiaryBossTab.vue` trùng `data-testid="btn-complete-assassin"`; `BreakthroughArenaHud.vue:81` in thô `{{ seal }}`; `WorldViewport.vue:300` nối nhầm `travelToastKey` vào `SectPanel`; `thieuLamModule.ts:295` dùng cứng sàn `tl_sa_di`; 3 phái pending-3D tính tuần lệch sang Thứ Năm thay vì Thứ Hai UTC; `WorldTravelSystem.ts:22-47` bỏ quên kiểm tra `unlockStoryFlag`.
5. **Lỗi công cụ Pipeline (`Owner 20`):** `pack_vo_mon_da_cau_quyen_assets.py:556-564` tìm key `"slots"` trong khi `vfx_slot_registry.json` dùng `"textures"` -> rớt 6 VFX Đả Cẩu Quyền; nhiều script `.py` dính path `E:\Games\Wandering Sword\...` và `C:\Users\hnkm0\...`.

---

## Phần 5 — Kiểm Toán Code Thật `E:\tutienidle` & Ma Trận Đối Chiếu Tính Năng

> Toàn bộ mục này rút ra từ việc đọc trực tiếp mã nguồn tại `E:\tutienidle` (chỉ đọc, tuân thủ cách ly tuyệt đối).

### 1. Thực chất `tutienidle` đang có gì trong code?
`tutienidle` là một bản đã hoàn thiện sâu rất nhiều hệ thống gameplay, anti-cheat và vận hành Beta trên nền **Phaser 4 (2.5D) + Vue 3 + Pinia + Electron + Supabase**:
- **Hệ thống Chiến đấu Turn-based song song World Real-time (`core/battle/` 15.8kL, `core/world-combat/` 24.8kL, `CombatScene` 4.6kL):** `TurnBattleSystem` (`4.540L`), `CombatScheduler` (`962L`), `SwordBodyRuntime` (`619L` — 5 thanh kiếm bay tích luỹ 3D-unproject), `WorldAutoFarmController` (`1.992L` — FSM 10 trạng thái, né vòng lặp chết, blacklist mục tiêu), `WorldNavigationService` (`1.455L` — grid 16px A*).
- **8 Nghề Tu Tiên + Minigame Thật (`~32.3k` prod LOC):** `alchemy/` (`ManualAlchemySystem` hỏa hầu trôi nhiệt), `artisan/` (`ArtisanRollHelpers` 4/3 khóa dòng + preview/commit), `miner/` (Match-3 `6x6` thác đổ), `garden/` (`3x3` Ngũ Hành Tương Sinh/Khắc), `formationMaster/` (Trận pháp `FormationCalculator`), `talisman/` (nhận dạng nét vẽ `GlyphRecognizer`), `linh/` (Linh mạch), `building/` (Động phủ), `companion/` (Đạo lữ).
- **83 Mẫu Quái & Đấu Trường Phó Bản / Boss Thật (`core/dungeon/` 5.7kL):** `DungeonArenaController` (`90s/120s`), **5 Daily Minigame Phó bản** (ScriptureMemory, BloodPulse, ForgeWhack `3x3`, HerbCardMatch, TreasureMaze DFS/BFS), **4 World Boss tuần** (50M HP + bảng xếp hạng + thưởng theo hạng) và `TribulationArenaController` với 3 runtime chương + chứng thực FNV-1a (`TribulationCommitWitness`).
- **Kinh Tế, Chợ & Anti-Replay (`SpiritStoneLedger` 1.431L, `HerbMarketSystem`, `CommissionMarkets`):** Có hàng đợi **FIFO Escrow** chống mất tiền vượt trần, chuyển tiền P2P atomic, khớp lệnh giá trung vị thị trường dược liệu, và ủy thác Luyện Khí / Luyện Đan P2P có phạt phá hợp đồng.
- **Hạ Tầng Live Beta Hoàn Chỉnh (`supabase/` 36 migrations, `services/` 18.2kL, `server/` 599L, `electron/` 663L):**
  - Cutover RPC-only (`202609300002`): **cấm toàn bộ `INSERT`/`UPDATE` trực tiếp từ client vào `character_saves`**, mọi ghi save đi qua `write_character_save` kèm `save_mutation_receipts` (`sha256`), `time_checkpoints` (lease 7 ngày), `account_sessions` (1 phiên online duy nhất, heartbeat `30s`), `PendingSaveJournal` (WAL `fnv1a64Hex` chống mất save khi rớt mạng), Supabase Auth + Guest Upgrade, Chat Thế giới RPC, Gift Code/Reward Grants, Feedback, `AuthoritativeGameServer` (`20Hz` + `authorityEpoch`), `WorldRemotePlayersRenderer`, **14 component Mobile Touch HUD (`TouchHudShell`)** và Electron desktop wrapper.

### 2. Ma Trận Đối Chiếu Tính Năng: `tutienidle` $\leftrightarrow$ `Hiệp Khách Hành`

| Nhóm Tính Năng | Trạng Thái Tại `Hiệp Khách Hành` | Ghi Chú Real-Code Chi Tiết |
|---|---|---|
| **1. ĐÃ MANG QUA ĐẸP (Core nền sạch hơn TTI)** | `TimeAuthority`, 2-Pass `StatCalculator`, `HyperbolicRating`, `EntityVitalsSystem` (1 quyền ghi), 10 `WuXing` Reactions, `ClaimResourcePool`, `ProgressReceiptLedger` (dạng gọn), 4 chương Luyện Thể + `QuanThe` 40%, Easter egg Ngộ Tính, 13 Minh Ký | HKH tách domain rất gọn, bỏ được hàng nghìn dòng nợ kỹ thuật (`GameManager` 2.007L -> `SessionCoordinator` 347L; bỏ `buff2`, `proc`, `Attunement` bậc hai). |
| **2. ĐÃ REBOOT SANG VÕ HIỆP THÀNH CÔNG** | **3D Three.js `ws3d`**, Animation 1:1 Cổ Long, `MartialSectKit` (`Rule A13` 8 port), `Thần binh` 5 loại tự đổi + Lv 1-12, `Hộ Thể Quyền/Kiếm (0s Parry)`, `Mount` slot #7, `UnarmedMastery` (tay không 5=6), `Vòng Tâm Pháp 3 Slot` (không khóa trần cảnh giới), `Chợ Bạc 10% thuế`, `Áp Tiêu Level A` | Đây là bản sắc riêng xuất sắc của HKH: Rule A13 triệt tiêu toàn bộ `if (sectId === ...)`; đồ họa nhảy vọt từ 2D Phaser lên 3D cel-anime. |
| **3. ĐANG CÓ Ở `tutienidle` — CHƯA MANG QUA (NÊN CHỌN LỌC ĐƯA VÀO HKH)** | **Ưu tiên P0-P1:**<br>• Auth, `PendingSaveJournal` (WAL), `OnlineSessionController` (1 session), RPC-only SQL Cutover (`save_mutation_receipts`, `time_checkpoints`)<br>• **5 Minigame Ngũ Căn thật** (`PhysicalTrainingGames`, `MentalTrainingGames`)<br>• **FIFO Silver Escrow** chống mất bạc vượt trần (`SpiritStoneLedger`)<br>• **Minigame Nghề thật** (Hỏa hầu `ManualAlchemy`, Thợ rèn `ArtisanRollHelpers` khóa 3-4 dòng & preview, Đào khoáng Match-3)<br>• **Đấu trường Phó bản & World Boss tương tác thật** (`DungeonArenaController` + Leaderboard)<br>• **83 Quái -> Kho quái Võ Hiệp Đa Dạng** & **Auto-Tracking Quest** (`onEnemyDefeated`/`onMaterialCollected`)<br>• **Node `Respec` hoàn chính xác số Ngộ Đạo đã chi** (`nodePaidInsight`)<br>• **Mobile `TouchHudShell` (14 comp), Settings Âm thanh/Đồ họa/Ngôn ngữ, ErrorBoundary, Màn Auth/Tạo Nhân Vật**<br>• **Render Người Chơi Khác (`WorldRemotePlayersRenderer`) & Chat Thế Giới (`SupabaseWorldChatService`)** | Các phần này giữ nguyên tính chất Võ Hiệp 100% (chỉ dùng engine/mẫu thiết kế sạch, lọc bỏ thuật ngữ Tu Tiên qua `intake:check`). |
| **4. CÓ Ở `tutienidle` — TUYỆT ĐỐI KHÔNG MANG QUA HKH** | • `TurnBattleSystem` (`4.540L` đánh theo lượt) & ATB `speed` / `manaRegenPerTurn`<br>• `Tu Vi` rớt bậc/cháy đan/đột phá thất bại chết mất acc (`Tribulation certainDeath`)<br>• `Gacha/Đá quý` tăng thẳng sát thương P2W & Rơi đồ hoàn chỉnh từ quái/boss (`resolveDrops`)<br>• `GlyphRecognizer` (vẽ bùa Đạo giáo) & `Linh Mạch` / `Phàm Cốt` / `Trúc Cơ`<br>• `BuildingSystem` (nhà tự đẻ bạc phá trần `SilverLedger`)<br>• `GameManager.ts` kiểu God Class `2.007` dòng và hệ thống QA certificate cồng kềnh `65` file. | Vi phạm 8 Luật Kiến Trúc & Bản sắc Võ Hiệp thuần túy của HKH (`AGENTS.md`). |

---

## Phần 6 — Định Hướng Tổng Hợp & Lộ Trình Thực Chiến (`P0 -> P4`)

Để đưa `Hiệp Khách Hành` từ trạng thái **"khung 3D + 2 phái mạnh, nhưng phần lớn gameplay loop & backend còn stub/mock cục bộ"** thành một game Võ Hiệp Realtime hoàn chỉnh có thể test đại trà & mở Online, nên đi đúng **5 bước ưu tiên** và giao việc trực tiếp về đúng `Owner`:

### P0 — Vá Lỗi Bảo Toàn Dữ Liệu, Chống Mất Đồ & Sửa Bug Runtime Ngay Lập Tức
1. **[Owner 13]:** Khóa check túi đầy trước khi đổi `status='cancelled'` / `claimed=true` trong [LocalConsignmentMarket.ts](file:///e:/HiepKhachHanh/src/core/market/LocalConsignmentMarket.ts); cập nhật preview phí cọc động `1%..2%`; bổ sung **FIFO Silver Escrow** vào [SilverLedger.ts](file:///e:/HiepKhachHanh/src/core/economy/SilverLedger.ts) và viết unit test riêng.
2. **[Owner 10] & [Owner 12]:** Mở nút nhận `overflowQueue` trên `EquipmentPanel.vue`; sửa `han_suong_4` & `ban_thach_4`; sửa lỗi `raise_sub_roll` copy nhầm logic và triển khai roll `subAffixes` thật trong [WuXingProfessionSystem.ts](file:///e:/HiepKhachHanh/src/core/profession/WuXingProfessionSystem.ts).
3. **[Owner 01], [Owner 02], [Owner 15], [Owner 19]:** Đồng bộ trần offline `10h` giữa `invariants.ts:44` & `OfflineReportModal.vue`; sửa bug `Advisor` `!== null` sau `?? 50`; sửa `StatCap` vs `14_000`; truyền `staminaMultiplier` trong `ClaimResourcePool.ts:125`; gỡ rò `travelToastKey` khỏi `SectPanel`; sửa `SPIRIT_WEAPON_HEX` `'fan' -> 'gauntlet'` ([Owner 11]).
4. **[Owner 17]:** Nối `SessionCoordinator.saveNow()` và `SessionRestoreHelper` qua `SaveCoordinator.ts` (xóa code chết, ép chạy `assertSaveEnvelopeV1Invariants` trước khi lưu).

### P1 — Lấp Đầy Loop Chiến Đấu Cốt Lõi (Đánh Đã Tay, Đủ Chức Năng)
5. **[Owner 04], [Owner 05], [Owner 11]:** Đấu nối `CombatHitPipeline`/`Reaction`/`stages`/`aimPoint` vào Đột phá Tâm Ma ([Owner 08]); sửa `extendedParry` bỏ qua break/telemetry; hoàn thiện Reaction DSL (`potency`, `stacks`, `ReactionFieldSystem`); kích hoạt AI bắn đạn tầm xa (`spawnHostileProjectile`) & sửa `cacheKey` detour AI; cho `Spirit Strike` kích Reaction & đếm đủ Minh Ký.
6. **[Owner 09]:** Chế tác bộ quái Võ Hiệp Tier 0-3 (lấp đầy **8/11 vùng đang trống không bóng quái**), vá `traversePortal` check `unlockStoryFlag`, nối `open_beggar_intel` vào `marketIntelHook`.
7. **[Owner 14] & [Owner 03]:** Gắn event tự động (`kill`, `craft`, `travel`, `sect_duty`) vào `WuxiaQuestSystem` và xóa nút click-tắt; lưu exact-paid `nodePaidInsight` để `NodeSystem` hoàn đúng Ngộ Đạo; thêm nâng cấp Tâm Pháp Nghề `1..15`.

### P2 — Hoàn Thiện 3D Môn Phái, Phó Bản Thật & Dọn Code Thừa
8. **[Owner 07] & [Owner 18]:** Đóng gói GLB/anim cho **Tiêu (`hidden_flute`)** & **Song Chủy Thủ (`dual_dagger`)**, parry đủ 6 vũ khí; thay toàn bộ **36 chiêu stub của `Cái Bang`, `Đào Hoa`, `Ngũ Độc`** + 3 hộp võ học chung + `voMonBasicKit [2..4]` thành chiêu 3D Cổ Long + VFX thật; dọn sạch **7.764 LOC xác chết `src/presentation/vfx-spatial/`**; nối `applySkinSlotOverride` (6 slot ngoại trang) và `hasBellWardVisual`.
9. **[Owner 15] & [Owner 08]:** Tạo `DungeonArenaController` 3D thật cho 7 Phó bản + 5 Boss Hoàng Kim + Sát thủ (kích hoạt thật 6 JX1 Elite Auras) và chuyển Đột phá Tâm Ma từ 2D Phaser sang 3D WS3D dais để loại hẳn chunk Phaser `1.09MB`!
10. **[Owner 02], [Owner 12], [Owner 20]:** Thay các nút 1-click/slider bằng **5 minigame Ngũ Căn** và **minigame Bách Nghệ** thật + công thức Lv `3..15`; fix đường dẫn MCS `tools/map-creation-studio/projects` & `vfx_slot_registry.json["textures"]` (`tex_dc_*`), xóa path Windows cứng ở Python pipeline.

### P3 — Đánh Bóng UX, Âm Thanh & Mobile Touch
11. **[Owner 19]:** Tách 4 kênh âm lượng `bgm/ambient/sfx/ui`, đấu đủ `10/10` UI WAV & `10/10` Nghề WAV (giảm từ `37/72` file im lặng xuống `0`); xây màn **Title / Tạo Nhân Vật (Nam/Nữ/Vũ khí ban đầu) / Settings (Đồ họa, Âm thanh, Ngôn ngữ vi/en) / ErrorBoundary**; thiết kế `TouchHudShell` cho di động và hiển thị `charges`/`breakGauge` trên HUD.

### P4 — Chốt Hạ Tầng Online Thật (`Supabase + WAL + Shard Sync`)
12. **[Owner 17], [Owner 13], [Owner 16], [Owner 14]:** Cài `@supabase/supabase-js`, viết migration SQL vá bảo mật (`REVOKE ALL FROM PUBLIC`, khóa ghi trực tiếp `character_saves` & `consignment_listings`, thêm `profiles`, `account_sessions`, `time_checkpoints`, `save_mutation_receipts`, trừ/cộng bạc atomic trên chợ, RNG Gacha server-side, index & trigger). Triển khai **Auth**, **PendingSaveJournal (WAL)**, **OnlineSessionController**, **SupabaseConsignmentMarket**, **SupabaseOutfitGacha**, **SupabaseWorldChat**, **WorldMultiplayerClientService Realtime**, và render **người chơi khác trong thế giới 3D WS3D**.

---

## Phụ Lục — Số Liệu Kiểm Đếm Tự Động Từ Đĩa (`2026-11-28`)

- **`E:\HiepKhachHanh`**: `src/` (`366` prod `80.881L` + `79` test `21.236L` + `13` JSON `56.772L`), `tests/` (`44` `10.294L`), `scripts/` (`31` `33.245L` + `1` JSON `35.208L`), `tools/` (`81` `36.539L` + `107` JSON `298.259L`), `supabase/` (`1` SQL `391L`). Audio: `72` WAV (`ambient:14, footstep:8, bgm:5, combat:25, profession:10, ui:10`). Vũ khí GLB: `4` file (`wp2001a_sword`, `wp2005a_sword`, `wp3001a_saber`, `wp4002a_staff`). Hero anim GLB: `5` file + Enemy hurt GLB: `2` file.
- **`E:\tutienidle` (Read-Only Reference)**: `game/src/` (`1.575` prod `506.833L` + `1.205` test `306.415L` + `5` JSON `10.181L`), `game/tests/` (`260` `63.610L`), `game/supabase/` (`36` SQL `9.908L`, `15` bảng, `45` hàm RPC), `game/electron/` (`2` `663L`), `game/scripts/` (`150` `31.921L`), `pixelfx/` (`296` `45.953L` + `45` JSON `20.329L`), `tools/` (`463` `229.925L` + `582` JSON `201.878L`).
