# Chương #1 — Kiến Trúc Lõi, Ba Quỹ Tiêu Hao, Thời Gian & Save/Cloud (`v3.2`)

- **Trạng thái:** ✅ Đồng bộ `v3.2 — Unified Wuxia` (`2026-12-04`)
- **Tham chiếu kiến trúc thật:** `src/core/idle/{TimeAuthority,GameClock,OfflineProgressSystem,SimulationTicker,invariants}.ts`, `src/core/orchestration/{SessionCoordinator,SessionRestoreHelper}.ts`, `src/core/contracts/saveSlices.ts`, `src/services/save/LocalSaveRepository.ts`, `src/services/supabase/SupabaseConsignmentService.ts`, `supabase/migrations/` (**`SAVE_SCHEMA_VERSION = 3`**)

---

## 1. Bất Biến Kiến Trúc & Ràng Buộc Vận Hành (`v3.2`)

1. **Phân lớp một chiều nghiêm ngặt (`Rule A2`):**
   ```text
   core/foundation -> domain primitives -> domain systems -> orchestration -> presentation / services
   ```
   - `src/core/`: 100% TypeScript thuần, headless testable, tuyệt đối không import Vue, Pinia, Phaser, Three.js hay `@supabase/*`.
   - `src/data/`: chỉ chứa định nghĩa tĩnh, không import ngược lên `components/`, `stores/`, `game/` hay `services/`.
2. **Một nguồn thời gian duy nhất (`TimeAuthority`):**
   - `now() = anchorWallMs + (performance.now() - anchorMonoMs)`.
   - Khi online, `anchorFromServer()` chốt mốc giờ server trước khi boot/restore. Mọi lần `rebase()` sau đó **chỉ đi tiến (forward-only)**.
   - Mọi chu kỳ ngày/tuần dùng chung `utcDayBucket()` và `utcWeekBucket()` (`UTC+0` từ Thứ Hai 00:00, kiểm tra `>` tăng đơn điệu thống nhất trên toàn bộ hệ nhiệm vụ, môn phái `rejoinCooldownUntilMs > nowMs`, và 3 quỹ để chống tua ngược đồng hồ cục bộ).
3. **Hai nhịp mô phỏng tách biệt (`Rule A3`) & Khóa Trạng Thái Chiến Đấu (`v3.2`):**
   - **1Hz Fixed-Step (`SessionCoordinator`):** cập nhật hồi **3 Quỹ Tiêu Hao**, chu kỳ ngày/tuần, đồng hồ chín **Vườn Dược Vân Tê Đảo 3D**, hồi chiêu `8h` của **`Cầm Đài` / `Kỳ Bàn`**, mẻ **6 Lục Nghệ** (không auto lặp vô hạn), đồng bộ autosave `30s` / Cloud Save WAL.
   - **60Hz rAF (`WorldCombatRuntime`):** di chuyển 3D, combo, Võ Kỹ rời, đường ống sát thương 9 bước *《下一站江湖Ⅰ》* (`1 lượt = 2.0s` cho tick buff/DoT/hồi phục), AI quái & Đấu Trường Khảo Nghiệm Phá Cảnh.
   - **Khóa Trong Chiến Đấu (`inCombat === true`):** Cấm tuyệt đối mọi thao tác thay đổi chỉ số/build, dịch chuyển và thao tác môn phái trong lúc đang giao tranh (đeo/tháo đồ, đổi trang `Chiến Bào Phổ`, đổi/học/Tán Công Tâm Pháp, đổi ô Võ Kỹ, Luyện Thể, Đột Phá, đi Cổng/Trạm Dịch/Thuyền, `enrollSect`/`performSectAction`, đan dược `usableInCombat === false`) — **chỉ cho phép dùng buff tạm thời, thức ăn và đan dược hồi phục/giải độc/độc tẩm hợp lệ**.
   - **Điều Tức & Tọa Thiền `[Z]` Chỉ Tại Vùng An Toàn (`isSafeZone === true`):** Cấm ngồi nghỉ `[Z]` hoặc bật Chu Thiên online trong vùng chiến đấu (`!zone.isSafeZone`); Chu Thiên online hoạt động trên **Vân Tê Đảo (`tieu_vien_gia_vien`) hoặc bất kỳ Vùng An Toàn (`isSafeZone === true`) nào** khi đang lắp Chủ Tâm Pháp (`mainScrollId !== null`), không chiến đấu và còn sống; nếu bị trúng đòn bất kỳ lúc nào sẽ lập tức hủy trạng thái nghỉ.
4. **Thứ tự Khôi phục Save & Bền Vững Dữ Liệu Cục Bộ (`v3.2`):**
   - Bắt buộc qua `SessionCoordinator` + `SaveCoordinator` thống nhất theo đúng pha: **`restore_slices -> reset_runtime -> settle_offline`**.
   - Mọi envelope đi qua `assertSaveEnvelopeInvariants` trước khi lưu.
   - **Phân tách Save theo User & Flush Khi Đóng Trang (`v3.2`):** Khóa `localStorage` gắn định danh tài khoản **`hiep_khach_hanh.save.v1.<userId>`** (không dùng chung 1 slot ghi đè giữa các tài khoản); đăng ký đồng bộ flush save tại **`beforeunload` / `pagehide` / `visibilitychange`** để không bao giờ mất tiến độ khi đóng tab.
5. **Cloud Save CAS + WAL & Chợ Ký Gửi P2P Online (`Supabase`):**
   - Chơi **Solo World** 100% cục bộ (`$0` server combat), dùng **Supabase Auth + `checkpoint_character_save_cas` (RPC-only) + `PendingSaveJournal` (WAL `fnv1a64Hex`) + `time_checkpoints` + `account_sessions`**.
   - **Chợ Ký Gửi (`Chợ P2P` — 1-Ví Thống Nhất):** Chạy qua **Supabase RPC thật** (`sync_unified_player_wallet_v3`, `consignment_listings_v3`, `create_consignment_listing_v3`, `purchase_consignment_listing_v3`, `claim_market_mail_v3`, `cancel_consignment_listing_v3`, `player_wallets`, `3..8` ô theo Thành Tựu, `0` trần `1,500`/ngày cho P2P) cho phiên đăng nhập Online; **khóa sạch ở chế độ Khách (`Guest`)** (gỡ bỏ hoàn toàn đơn NPC giả & lỗi tự hoàn `92%`).

---

## 2. Hợp Đồng Tài Nguyên (`v3.2`): Ba Quỹ Tiêu Hao Độc Lập & Chuyển Đổi (`4A`)

### 2.1. Các Tài Nguyên Tiến Trình & Ba Quỹ `24h`

| Tài nguyên / Quỹ | Dung lượng tối đa (`poolMax`, hồi đầy `24h`) | Cách nhận / Hồi phục | Cách dùng & Luật vận hành (`v3.2`) |
|---|---:|---|---|
| **Chân Khí (`currentMp`)** | Theo `MPMAX` (Ch. #10) | Hồi theo giây / đòn đánh / mốc **Dương** / Cửu Chuyển / Đan dược | Tiêu hao khi tung Võ Kỹ rời (`[1..4][Q]`); giảm hao MP `[96]` kẹp trần **`<= 50%`**. |
| **Tâm Đắc / Cảm Ngộ (`insightCurrent`)** | Không trần | **Tích lũy `+chuThienPerSec × (1.00×..2.00×)` theo vai trò `Chủ 100% / Phụ 33.3% / Đã học 10%`** (bắt buộc lắp Chủ Tâm Pháp `mainScrollId !== null` để vận công Chu Thiên; nhân `Ngộ Tính +0.5%/điểm` + Danh Tửu `30m`) + Map/Bí Cảnh + Kỳ Ngộ | Nâng **nút DAG 5 bậc (`Lv 1..5`)** trên Tâm Pháp (nút Võ Kỹ & Luyện Thể tốn **song quỹ `Tâm Đắc + Kinh Nghiệm Chiến Đấu`**). **Tán Công hoàn `80%` `netPaidInsight` & `netPaidCombatExp`**. |
| **Tổng Cảm Ngộ (`totalInsightGained`)** | Không trần | Cộng dồn cùng lúc khi nhận Cảm Ngộ *(KHÔNG cộng khoản hoàn Tán Công!)* | **Chỉ tăng không giảm** — thước đo tích lũy dài hạn (không còn cổng `Liên Tầng 1..12` hay `Quán Thể`; Đột Phá kiểm tra `>= 1` Lục Căn Tầng 0 đạt trần). |
| **Quỹ 1 — `Hoạt Lực`** (`activityEnergy`) | **`240`** *(hồi `10/giờ`, đầy `24h`)* | Hồi tuyến tính độc lập theo `TimeAuthority` | **Vân Tê Đảo 3D** (`6` ô trồng cố định `plot_1..plot_6`, `0` cấp đảo, chỉ trừ lúc **thu hoạch** `0` EXP) + **6 Lục Nghệ (`0..200`)** (Rèn thật + `Đá Trợ Rèn` lấy EXP Công Tượng; Lò Đan/Độc Thất lấy EXP Y/Độc; Tửu Phường 6 Danh Tửu lấy EXP Tửu Nghệ; `Cầm Đài` / `Kỳ Bàn` CD `8h` tốn **`15 Hoạt Lực` + `+60` EXP `cam_nghe`/`ky_nghe`**) + **Hộ Tiêu PvE**. |
| **Quỹ 2 — `Tinh Lực`** (`cultivationSpirit`) | **`240`** *(hồi `10/giờ`, đầy `24h`)* | Hồi tuyến tính độc lập theo `TimeAuthority` | **Dưỡng Thành** (Luyện thẳng Tầng 0 **Lục Căn** từ nền `0 + Xuất Thân` và **Lục Binh** dưới hệ số **Tâm Trạng `0.85×..1.20×`**, tốn `-8 Tâm Trạng`/lượt; nhánh tặng quà NPC tạm đỗ chờ Phase NPC). |
| **Quỹ 3 — `Thể Lực`** (`combatStamina`) | **`480 / 600 / 720 / 840`** *(Dormant `960 / 1,080`, đầy `24h`)* | Hồi tuyến tính độc lập theo `TimeAuthority` | **Luật WWM:** Vào đánh Phó bản / Boss / Tinh Anh là **`0` phí**; chỉ trừ `Thể Lực` khi mở rương thưởng (`1× / 2× / 3×`, hạn `72h`). |

### 2.2. Cơ Chế Chuyển Đổi Giữa 3 Quỹ (`Trà Đạo Chuyển Khí` — `Quyết định 4A`)
- Chuyển đổi theo **`%` dung lượng đầy `24h` của mỗi quỹ**:
  - **Phí hao tổn cố định `20%`:** Rút `10%` quỹ nguồn → nạp `8%` quỹ đích.
  - **Khóa 2 đầu (`Quyết định 4A`):**
    1. **Trần đầu ra (`dailyConvertedOutByPool`):** Mỗi quỹ tối đa **`30%` / ngày (`utcDayBucket`)**.
    2. **Trần đầu vào (`dailyConvertedInByPool`):** Mỗi quỹ tối đa **`30%` / ngày (`utcDayBucket`)**.
    3. **Chống tràn bể:** Cấm chuyển đổi nếu quỹ đích đã đầy `>= 100%`; lượng nạp luôn kẹp cứng `<= poolMax`.

### 2.3. Luật Kết Toán Offline (`settle_offline` — Tách Bạch `8h` vs `24h`)
1. **Chu Thiên Offline (Tâm Đắc — Chạy Ở MỌI NƠI Khi Có Chủ Tâm Pháp):** Chốt từ `TimeAuthority`, kẹp trần duy nhất **`DEFAULT_MAX_OFFLINE_SECONDS = 28,800s` (`8h`)** *(đã loại bỏ hoàn toàn `hai_nap_bach_xuyen (10h)` cùng bể Thiên Phú Đột Phá!)*. Chạy **ở BẤT KỲ bản đồ nào** miễn là đang trang bị **Chủ Tâm Pháp (`mainScrollId !== null`)** (nếu không có Chủ Tâm Pháp → `0` EXP Chu Thiên, đồng thời tắt `settleOfflineSectHooks`). Tốc độ tính trên tổng `chuThienPerSec` theo vai trò (`Chủ 100% / Phụ 33.3% / Đã học 10%`) nhân **`insightGainMultiplier = 1 + 0.005 × NgộTính + chuThienInsightGainPct` (Xuất Thân) + phần giao thời gian thực của buff Danh Tửu `30m`** (tuyệt đối **`0`** thưởng từ `13 Minh Ký`). Tách hoàn toàn khỏi `MAX_BACKGROUND_TAB_STEP_SECONDS = 30s`.
2. **Chu Thiên Online:** Cho phép kích hoạt tại **Vân Tê Đảo (`tieu_vien_gia_vien`) hoặc bất kỳ Vùng An Toàn (`isSafeZone === true`) nào** khi có Chủ Tâm Pháp (`mainScrollId !== null`), không chiến đấu và còn sống.
3. **Ba Quỹ Tiêu Hao (`24h`):** `settle_offline` hồi cả 3 quỹ theo **thời gian thực đã trôi qua lên tới `86,400s` (`24h`)** (`KHÔNG` bị kẹp trần `8h` của Chu Thiên!), tính từ `max(lastRefillAtMs, baselineMs)`.
4. **Vân Tê Đảo 3D (`6` Ô Cố Định / `Cầm Đài` / `Kỳ Bàn`):** Cây trồng & hồi chiêu `8h` tiếp tục đếm theo giờ thực tới `completesAtMs` / `nextAvailableAtMs` và **dừng chờ người chơi vào thu hoạch/kích hoạt thủ công** (0 auto-replant, 0 tự in bạc khi offline).
5. **Reset ngày/tuần (`utcDayBucket` / `utcWeekBucket` đơn điệu `>`):** Cập nhật `moodDayBucket`, `exchangeDayBucket`, `exportDayBucket`, `visitDayBucket`, `convoyDayBucket` và nhiệm vụ Ngày/Tuần idempotent.

---

## 3. Save Schema Chuẩn Duy Nhất (`SAVE_SCHEMA_VERSION = 3`) & Postgres Cutover

> **Chốt một nguồn sự thật duy nhất (`v3.2`):** Khớp 1:1 với `SaveV1SlicesBundle` (`src/core/contracts/saveSlices.ts`) và `SaveCoordinator.ts`, toàn bộ hệ thống đăng ký đúng **20 Domain Slice Validators** (`12` slice M1–M7 + `8` slice V3 Kernel trong `src/services/save/slices/v3KernelSlices.ts`) với **`SAVE_SCHEMA_VERSION = 3`** (khớp cột SQL `character_saves.schema_version = 3`).

### 3.1. Danh Mục 20 Save Slices Độc Lập Trong `SaveV1SlicesBundle` (Tuyệt Đối Không Lưu Chỉ Số Tổng Phái Sinh!)
- **12 Slice Nền & M1–M7 (`src/services/save/slices/*.ts`):**
  1. **`clock`:** `lastSavedWallMs`, `lastSettledAtMs`, `totalPlaySeconds`.
  2. **`player`:** `realmId`, `sectId`, `baseStats`, `insightCurrent`, `totalInsightGained`, `combatExp`, `professionExp`, `chuThienRemainderSeconds`, `isCultivatingChuThien`, `insightPerSecondBase`, `staminaCurrent/Max/LastRefillMs`, `spritePackId`, `characterName`, `gender`, `hairId`, `outfitId`, `originId` (`6 Xuất Thân`), `starterWeaponType`, `characterCreated`, `jianghu`.
  3. **`world`:** `currentZoneId`, `position`, `facing`, `unlockedZoneIds`, `unlockedRelayStationIds`, `storyFlags`, `defeatedSpawns`, `spawnKillCounts`, `savedOverworldAnchor`.
  4. **`combat`:** `equippedCombatKitId`, `skillLevels`, `autoCombatEnabled`, `autoCastBySlot`, `lastHpRatio`, `lastMpRatio`.
  5. **`progression`:** `breakthroughHistory`, lịch sử tiến trình cũ *(lưu ý: `selectedTalentIds = []` & `pendingBreakthroughTalentChoices = []` luôn rỗng — Đột Phá không còn roll Thiên Phú)*.
  6. **`equipment`:** `silver`, `slotEnhanceLevels`, `equipped`, **`equipmentPages` (`Chiến Bào Phổ` 6 ô độc lập `0..3`)**, `activeEquipmentPageIndex`, `unlockedEquipmentPages`, **`mountState` (`{ tier, mountId }` tuyến tính tại `Mã Phu`)**, `bag (<=100)`, `overflowQueue (<=20)`, `materials`, `ownedGems` (`gemTier: 1..4`), `pendingForgePreview` *(dùng `forgeUsesRemaining` trên từng trang bị, bỏ Độ Bền `0..100`)*.
  7. **`sect`:** `activeSectId` (Live: `thieu_lam | vo_dang | null`), `rankId`, `contribution`, `satKhi`, `dutyBoard` (công vụ tự động Ngày/Tuần), `betrayalRecord`, `rejoinCooldownUntilMs` (so sánh `> nowMs`), `sectStateById`.
  8. **`natalWeapon`:** Giữ slice tương thích rỗng/legacy (Thần Binh Bản Mệnh đã đưa về `legacy/`).
  9. **`professionEconomy`:** `activeConsumableBuffs` (gồm buff Danh Tửu `30m` `%` Chu Thiên & mốc `60s` CD uống rượu), `silverLedger`, `pendingSilverEscrow`, sổ cái giao dịch *(không còn đơn NPC giả)*.
  10. **`wuxiaContent`:** 4 nhóm nhiệm vụ (`Ngày / Nhàn Du 25–100`, `Tuần`, `Kỳ Ngộ` tự nhiên + Dị Tượng, `12/12 Thành Tựu`), `progressReceiptLedger`, `randomEncounterPity`, `titles`, `cosmetics` (`Tủ Y Phục` + Gacha khóa `"Chưa Mở"`).
  11. **`dungeonReward`:** `activeDungeonState`, `pendingBattleRewardOffers (72h)`, `weeklyWorldBossDamage`, `bossDefeatLog`.
  12. **`multiplayer`:** `worldMode: 'solo' | 'online_hub' | 'coop_instance'`, `duelPvpStats`, `ghostDuelStats`, `activeConvoy`, `dormantSatKhi: 0` *(Dormant `1A`)*.
- **8 Slice V3 Kernel (`src/services/save/slices/v3KernelSlices.ts`):**
  13. **`unitStatsV3`:** **CHỈ lưu Tầng 0 gốc** (`layer0BaseStats: { tiLi, shenFa, genGu, neiLi, zhiJue, jingJue, wuXing, fuYuan }` khởi tạo từ `Lục Căn = 0 + Xuất Thân` & `Ngộ Tính + Phúc Duyên = 10`, trần phẳng `wuXing <= 200`, `fuYuan <= 100`; `layer0WeaponMasteries[6]` khởi tạo `= 0`), `permanentElixirCounts (0/12)` — tuyệt đối KHÔNG lưu tổng 7 tầng hay tổng `pianXiang[5]` (luôn lắp ghép động qua `UnitStatAssembler`).
  14. **`resourcePools`:** `activityEnergy`, `cultivationSpirit`, `combatStamina`, `lastRefillAtMs`, `exchangeDayBucket`, `dailyConvertedOutByPool`, `dailyConvertedInByPool`.
  15. **`bodyChaptersV3`:** `toiCotLevel (0..24)`, `meridianRanks[8] (0..4)`, `meridianSubNodes[8] (0..4)`, `meridianPianxiangAlloc[8]`, `cuuChuyenStep (0..36)`, `organRanks[5] (0..4)` / `nguTangStep (0..20)`, `kimCangLevel (0..9)`, `bodyExpPool` *(giữ `quanTheRate: 0` chỉ cho tương thích ngược schema — cơ chế Quán Thể đã loại bỏ 100%!)*.
  16. **`equipmentV3`:** Bản phản chiếu Tầng 2 (`slotEnhanceLevels`, `equipped` kèm `forgeUsesRemaining` & `socketedGem`, `activeEquipmentPageIndex`, `unlockedEquipmentPages`, `mountState`) với kẹp Cảnh Giới tự vệ.
  17. **`xinfaV3`:** `ownedScrollIds`, `xinfaDeck: { mainScrollId, subScrollIds[0..3] }`, `scrollGraphsById: Record<ScrollId, { nodeLevels: Record<NodeId, 0..5>, netPaidInsight, netPaidCombatExp }>` *(bỏ `spellJingjieLevels` — di trú tự động sang `nodeLevels` 1..5 khi đọc save cũ; bỏ `xinfaLevel` & `equippedPassiveIds`)*, `learnedSkillIds`, `equippedSkillLoadout: { slot1..4, slotQ }`, `unlockedPassiveIds`, `activeLearningJobs (<=2)`.
  18. **`duongThanh`:** `moodScore (0..100)`, `moodDayBucket`, `dailyTrainingLog`.
  19. **`sixArtsHomestead`:** `sixArts[6] (0..200)`, `homesteadLevel: 1` *(chuẩn hóa cố định `1`, không có cấp đảo)*, `unlockedHermitScrollIds: []` *(lọc sạch `an_si_*` ma)*, **`plots[6]` (`plot_1..plot_6` cố định)**, `musicChessPavilion: { camDaiNextAvailableAtMs, kyBanNextAvailableAtMs, unlockedBgmTrackIds, selectedBgmTrackId }` (`8h` CD), `permanentFoodStatGained`, `dailyHomesteadExportSilver`, `exportDayBucket`, `dailyCoopVisitRewardCount`, `visitDayBucket`, `dailyPveConvoyCount`, `convoyDayBucket`, `activePveConvoyState`.
  20. **`mingJi` (`v3.2` — `100%` Silent Telemetry):** `telemetryCountersByWord[13]`, `unlockedWordIds`, `mainMingJiId`, `subMingJiIds[0..2]`, `lastSwapWeekBucket` — **trả về `0` chỉ số chiến đấu Tầng 6 và `0` mọi thưởng nghề/offline/pity**.

### 3.2. Hardening SQL & Ví Thống Nhất 1-Wallet Trên Supabase (`202612040002_wuxia_unified_market_wallet_v3_2.sql`)
- **Ví Bạc Thống Nhất 1-Wallet (`player_wallets` + `sync_unified_player_wallet_v3`):** Khi người chơi vào Chợ Online, `sync_unified_player_wallet_v3` đồng bộ Bạc PvE cục bộ vào `player_wallets` với trần khởi tạo lần đầu `3,500` Bạc, trần nạp delta PvE `5,000` Bạc/UTC-day và đồng bộ ngược khi tiêu Bạc tại NPC cục bộ để chống double-spend/in bạc; mọi RPC Chợ (`create_consignment_listing_v3`, `purchase_consignment_listing_v3`, `claim_market_mail_v3`, `cancel_consignment_listing_v3`) đều trả về số dư chuẩn `walletSilver` để đối soát trực tiếp `slices.equipment.silver` (**0 cộng đúp**, **0 áp `homesteadExportQuota 1,500/ngày`** lên giao dịch P2P).
- **Cấm client ghi trực tiếp (`REVOKE ALL FROM PUBLIC`):** Mọi ghi lên `character_saves`, `player_wallets`, `consignment_listings_v3`, `outfit_gacha_pulls` đi qua RPC nguyên tử có `idempotency_key` + CAS `schema_version = 3` + `save_mutation_receipts_v3` + `time_checkpoints` + `account_sessions`.
- **Bảng Async WWM:** `world_signposts`, `ghost_snapshots`, và `homestead_snapshots`.
