# Chương #1 — Kiến Trúc Lõi, Vòng Đời Online/Offline, Thời Gian & Save/Cloud

- **Trạng thái:** ✅ Đã chốt — `v2.1 — Code-Aligned` (`2026-11-21`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99`, migration `202611200001_open_save_v99_formation_and_alchemy.sql` → mục tiêu Wuxia Reboot **`v100+`**)
- **Tài liệu & Code gốc trên `master`:** `game/docs/systems/{architecture,game-loop,idle-and-autofarm,save-load}.md`, `src/core/idle/{GameClock,OfflineProgressSystem}.ts`, `src/core/cultivation/{CultivationSystem,CultivationTick}.ts`, `src/core/reward/ClaimResourcePool.ts`, `src/core/game/{GameManager,GameManagerTickOps,GameManagerSaveRestore,GameManagerAutoFarmOps}.ts`, `src/services/save/{SaveSystem,saveVersion,CloudSaveCoordinator}.ts`, `src/stores/player.ts`, `src/App.vue`, `src/composables/useAppLifecycle.ts`

---

## 1. Bất Biến Kiến Trúc Giữ Nguyên từ `master`

Các nguyên tắc nền đã kiểm chứng bằng architecture tests tiếp tục giữ nguyên hiệu lực:

1. **Phân lớp một chiều (`ARCH-001..020`):**
   ```text
   Primitive → Mechanism → Domain System → Orchestrator (GameManager + *Ops) → Presentation (Vue/Phaser)
   ```
   - `src/core/`: 100% TypeScript thuần, headless testable, tuyệt đối không import Vue, Phaser hay Pinia.
   - `src/data/`: chỉ chứa định nghĩa tĩnh, không import ngược lên `components/`, `stores/`, `composables/`, `game/` hay `services/`.
2. **Một nguồn thời gian duy nhất (`TimeAuthority` — GP-01):**
   - `now() = anchorWallMs + (performance.now() - anchorMonoMs)`.
   - Khi online, `anchorFromServer()` chốt mốc giờ server trước khi boot/restore. Mọi lần `rebase()` sau đó **chỉ đi tiến (forward-only)**: miễn nhiễm chỉnh đồng hồ thiết bị và không làm kẹt các khóa `lastCheckedMs > now`.
   - Mọi chu kỳ ngày/tuần dùng chung `utcDayBucket()` và `utcWeekBucket()` trong `GameClock.ts` (đồng bộ gỡ bỏ lệch múi giờ `UTC+7` ở `SpiritStoneLedger.ts` tại Chương #14).
3. **Hai nhịp mô phỏng tách biệt (`ARCH-001`):**
   - **1Hz Fixed-Step (`useAppLifecycle.ts` → `GameManagerTickOps.ts`):** xử lý hiệu ứng theo đồng hồ, làm mới nhiệm vụ ngày/tuần, kiểm tra đồng hồ mẻ nghề (không tự xả vô hạn), autosave `30s`, drainage thông báo. Tuyệt đối **không** gọi `worldCombatOps.tick()`.
   - **60Hz rAF (`WorldExplorationSurface.vue`):** nguồn duy nhất gọi `worldCombatOps.tick()` cho di chuyển 2.5D, bộ kỹ năng Tâm Pháp Chiến Đấu, AI quái, Đấu Trường Bí Cảnh và Lôi Đài.
4. **Quy trình Khôi phục & Đồng bộ Cloud (`ARCH-002`, `CloudSaveCoordinator.ts`):**
   - Khi khôi phục save (`player.restoreFromSave` + `gameManager.saveOps.restoreFromSave` + `onResume(lineage === 'replaced')` trong `App.vue`), `GameManagerSaveRestore.ts` luôn gọi `worldCombatOps.resetZoneRuntime(liveNowMs)`, `useAppLifecycle.ts` / `App.vue` gọi `discardStaleBattle()` để làm sạch runtime vùng cũ, và `backfillMingJiFromExistingPlayer()` chạy để giữ tính toàn vẹn Minh Ký mà không cộng dồn giả khi F5.
   - `CloudSaveCoordinator` tuần tự hóa mọi ghi save (tối đa `1` write `inflight` + `1` `queued`), dùng Compare-And-Swap (`save_revision`), `generation` fence sau teardown/reset, và khóa CAS ở bước boot trước khi mở tick loop.

---

## 2. Hợp Đồng Mới: Phân Tách Online / Offline & Tài Nguyên Nền

### 2.1. Sáu loại tài nguyên tiến trình cốt lõi *(hợp nhất thuật ngữ toàn bộ Design Bible)*

| Tài nguyên | Cách nhận | Cách dùng / Luật giữ |
|---|---|---|
| **Nội Lực** *(thanh mana, `CombatEntity.currentMp` trong core, hiển thị `qi` ở snapshot)* | Hồi nhanh theo giây / đòn đánh trong thực chiến 2.5D | Tiêu hao khi tung kỹ năng trong trận |
| **Cảm Ngộ khả dụng** *(`insightCurrent`, thay `cultivation`)* | Tâm Pháp Tu Luyện khi Offline (mỗi giây) + Thiên tài địa bảo / Đồ ăn thức uống / Kỳ ngộ (Online) | **Tiền tệ** tiêu hao để mở nút **Tâm Pháp Chiến Đấu** & **Tâm Pháp Nghề** |
| **Tổng Cảm Ngộ** *(`totalInsightGained`, thay `totalCultivationGained`)* | Cộng dồn cùng lúc khi nhận Cảm Ngộ | **Chỉ tăng không giảm** — xác nhận mốc **Cảnh Giới** (tiêu Cảm Ngộ khả dụng không làm tụt cảnh giới) |
| **Kinh Nghiệm Võ Học** *(`combatExp` — tách mới)* | Đánh quái, khiêu chiến, hoạt động thực chiến Online | Song hành với Cảm Ngộ khả dụng để nâng cấp Level **Tâm Pháp Chiến Đấu** |
| **Kinh Nghiệm Nghề** *(`professionExp` — tách mới)* | Làm nghề, hoàn thành chuỗi nhiệm vụ nghề Online | Song hành với Cảm Ngộ khả dụng để mở bảng kỹ năng **Tâm Pháp Nghề** |
| **Thể Lực** *(Stamina — phong cách Where Winds Meet)* | Hồi dần theo đồng hồ thực `TimeAuthority` cả khi online lẫn offline (**hợp nhất qua `ClaimResourcePool.ts`, điều chỉnh `FULL_REFILL_SECONDS` từ `8h` trên `master` lên `24h`**) | **Luật WWM:** chỉ tiêu hao khi **trả về tài nguyên/phần thưởng** (thắng minigame Ngũ Căn, mở thưởng Bí Cảnh/Tinh Anh/Boss Vùng `1×..3×`; **nghề nghiệp KHÔNG tốn Thể Lực** — Chương #14); **không** trừ khi vào cửa hay khi thất bại |

### 2.2. Luật Tu Luyện Offline-Only (Trần `8 giờ`)
- **Xóa bỏ ngồi thiền tăng theo giây khi Online:**
  - Khi đang mở game (Online), nhân vật **không** nhận Cảm Ngộ thụ động theo giây (xóa đường gọi `player.cultivate(...)` trong tick callback `App.vue:1147` và bỏ cơ chế ngồi thiền câu giây `meditationManualMode`).
  - Bỏ phụ thuộc mong manh vào `useAppLifecycle.ts` `onPageHide -> transitionPlayerToOfflineMeditation() -> enterOfflineMeditationState()`.
- **Mặc định Offline = Vận Công Tu Luyện:**
  - Mỗi khi nạp/khôi phục save có `elapsedSeconds > 0`, tiến trình khôi phục lấy `elapsedSeconds` hợp lệ từ `TimeAuthority` / `GameClock.calculateOfflineTime()`, **kẹp trần tối đa `8 giờ` (`28,800 giây = 1 Hoàn Mỹ Chu Thiên`)** cho một đợt offline.
  - Tính thưởng **theo từng giây** (`insightPerSecond * offlineSeconds` từ Tâm Pháp Tu Luyện), cộng vào cả `totalInsightGained` lẫn `insightCurrent`, đồng thời kết toán Ngũ Căn theo chu kỳ **Đại Chu Thiên**.
- **Tách riêng trần Offline Cultivation khỏi trần Background Tab (`App.vue:1109`):**
  - Hiện `App.vue:1109` dùng chung `DEFAULT_MAX_OFFLINE_SECONDS` để kẹp `simulatedDelta` khi tab trình duyệt chạy nền. Khi hạ `DEFAULT_MAX_OFFLINE_SECONDS` từ `24h` xuống `8h`, bắt buộc tách một hằng số riêng (ví dụ `MAX_BACKGROUND_TAB_STEP_SECONDS`) cho vòng lặp tab nền để không làm sai lệch bộ đếm cooldown/mẻ nghề khi người chơi để tab nền lâu.
- **Chu Thiên là đơn vị cộng dồn số nguyên (`Cumulative Display`):**
  - Không phạt đứt chuỗi nếu người chơi mở game sớm hơn mốc Chu Thiên.
  - Mỗi giây offline quy đổi cộng dồn sang kho thời gian/Chu Thiên số nguyên tròn 1 ngày `8h`: **`60 giây = 1 Tiểu Chu Thiên`**, **`60 Tiểu = 1 Đại Chu Thiên` (`1 giờ`)**, **`8 Đại = 1 Hoàn Mỹ Chu Thiên` (`8 giờ = 1 ngày offline`)**; phần giây lẻ tiếp tục tích lũy sang lần sau (`chuThienRemainderSeconds`).
- **Thiết kế lại Phiên chơi đầu tiên (FTUE):**
  - Vì không còn ngồi thiền online ở phút thứ 0, phiên chơi đầu tiên phải cung cấp đủ **Cảm Ngộ chủ động** từ nhiệm vụ mở đầu / thiên tài địa bảo tân thủ / kỳ ngộ, cùng **Kinh Nghiệm Võ Học** từ giao tranh mở đầu để người chơi trải nghiệm đủ vòng lặp nâng Tâm Pháp ngay trong buổi chơi đầu tiên.

### 2.3. Luật Hoạt Động Online & Dỡ Bỏ "Tự Động Đến Chết"
- **Chiến đấu Online (giữ `1B`):**
  - Thực chiến là hoạt động Online chủ động; giữ `WorldAutoFarmController` và `SmartAutoPatrolFSM` như công cụ trợ lực MMO để cày nguyên liệu khi người chơi đang mở game.
  - **Khai tử hoàn toàn `GameManagerAutoFarmOps`** (chế độ auto-farm ải cũ và phần bù offline `AUTO_FARM_OFFLINE_EFFICIENCY = 0.5`): Offline tuyệt đối không có đánh quái.
- **Sản xuất Nghề & Chuẩn bị nền Tương tác Người chơi:**
  - **Xóa bỏ toàn bộ vòng lặp tự động vô hạn:** gỡ `settleAutomaticProduction`, `runAutoAlchemy`, `spiritVein.tickAutoNourish`, `forestOps.tick`, `grottoGarden.tick`, **`autoDecomposeLowerRealmPills` (`GameManagerTickOps.ts:392`)**, và mọi cờ tự chạy lại mẻ kế tiếp khi không có lệnh chủ động của người chơi.
  - **Chờ sản phẩm theo đồng hồ thực:** khi người chơi khởi tạo một mẻ sản xuất/ủ đan/trồng trọt, thời gian chờ chín chạy theo đồng hồ thực (kể cả khi đang đi đánh quái online hoặc đã offline). Hết giờ → mẻ hoàn tất và **dừng chờ thu hoạch**.
  - **Kinh tế sản xuất & Chợ Ký Gửi (Chương #14 & #16):** thay cơ chế tự cấp tự túc khép kín bằng chuỗi cung – cầu giữa **5 Nghề Ngũ Hành** và **Chợ Ký Gửi (thuế 10%)** trên hạ tầng **VPS + Supabase**.

---

## 3. Bản Đồ Chuyển Đổi Code Từ `master` (`08e321d61`)

### 3.1. Thứ tự Khôi Phục Save & Các Owner Chịu Tác Động Trực Tiếp
1. **Sửa thứ tự Restore trước Settlement (`SaveSystem.ts:295-299` + `stores/player.ts:389-800`):**
   - **Hiện trạng nguy hiểm trên `master`:** `SaveSystem.ts:295` gọi `usePlayerStore().restoreFromSave()` (trong đó Pinia đang tự gọi `calculateOfflineProgress` + `addCultivation` ở `stores/player.ts:389-800`) **TRƯỚC** khi `gameManager.saveOps.restoreFromSave()` (`SaveSystem.ts:299`) khôi phục xong state do `GameManager` quản lý.
   - **Bắt buộc tái cấu trúc:** Tách bước **kết toán Offline** (`Cảm Ngộ` từ Tâm Pháp Tu Luyện, Ngũ Căn Chu Thiên, hồi Thể Lực 24h, kiểm tra mẻ nghề chín) ra chạy **SAU** khi cả `stores/player.ts` lẫn `gameManager.saveOps.restoreFromSave()` (Tâm Pháp, Môn Phái, Nghề, Lịch Sử) đều đã khôi phục xong 100%, sử dụng chung 1 owner tính toán trong `OfflineProgressSystem.ts`.
2. **`src/core/idle/`, `src/core/cultivation/` & `src/core/reward/`:**
   - `GameClock.ts`: cập nhật trần mặc định offline cultivation thành `8 * 3600` (`28,800s`), giữ hằng số tách biệt cho background-tab clamp, xóa `AUTO_FARM_OFFLINE_EFFICIENCY`.
   - `OfflineProgressSystem.ts`: bỏ phụ thuộc `cultivationPerSecond === 0` / `meditationManualMode`; tính `insightPerSecond` & Ngũ Căn từ Tâm Pháp Tu Luyện + tích lũy `chuThienRemainderSeconds` + cập nhật test `OfflineProgressSystem.test.ts`, `auditR22Aut.probe.test.ts`, `auditR27Aut.probe.test.ts`.
   - `CultivationSystem.ts` & `CultivationTick.ts`: bỏ clamp/reset `cultivation = 0` khi đột phá tầng nhỏ; hợp nhất `insightCurrent` / `totalInsightGained`; bỏ ngồi thiền tăng theo giây online.
   - `ClaimResourcePool.ts`: chỉnh `FULL_REFILL_SECONDS` từ `8 * 3600` → `24 * 3600`, đồng bộ nguồn tiêu thụ cho `DungeonSystem`, `CoopArenaSessionContract`, `WorldEncounterAdapter` và `NguCanTrainingSystem`.
3. **Vòng lặp & Lifecycle (`App.vue`, `useAppLifecycle.ts`, `GameManagerTickOps.ts`, `GameManagerSaveRestore.ts`):**
   - `App.vue` & `useAppLifecycle.ts`: bỏ `player.cultivate(...)` trong tick 1Hz; bỏ `onPageHide -> transitionPlayerToOfflineMeditation()`.
   - `GameManagerTickOps.ts`: giữ timer hiệu ứng/nhiệm vụ/autosave và kiểm tra mẻ nghề đã đặt lệnh; xóa `settleAutomaticProduction`, `runAutoAlchemy`, `spiritVein.tickAutoNourish`, `autoDecomposeLowerRealmPills`, và đuôi `turnBattleOps` (:484-492) / `GameManagerAutoFarmOps`.
   - `GameManagerSaveRestore.ts`: dọn `settleAutoFarmOffline`, `reconcileAutoFarmRuntime`, gọi kết toán offline thống nhất sau khi khôi phục hoàn chỉnh các manager.
4. **Save Schema (`v99 → v100+`) & Postgres Validator `public._check_save_payload`:**
   - `src/services/save/saveVersion.ts` (hiện đang ở `99`) + `validators/*` + migration SQL nối tiếp sau `202611200001_open_save_v99_formation_and_alchemy.sql`:
     - **Bổ sung:** `claimResource` (chu kỳ `24h`), `insightCurrent`, `totalInsightGained`, `combatExp`, `professionExp`, `chuThienRemainderSeconds`, `equippedHeartMethods`, `martialSect`, `mount` (ô trang bị thứ 7), `unlockedRelayStationIds`, danh mục Ngoại Trang Gacha & Danh Hiệu tầng tài khoản.
     - **Gỡ bỏ yêu cầu bắt buộc khỏi `v_required_arrays` / validator:** `buildings`, `talismans`, `formations`, `companions`, `linh` (Nghề 8), `hanhDao`, `completedStageIds`, `autoFarmStage`, và các trường Vẫn Đạo/Trọng Tu (`lifeTribulation`, `daoTich`, `cotLinh` — Chương #7).
     - Cập nhật đồng bộ SQL validator thật **`public._check_save_payload(p_schema_version, p_payload, p_character)`** (được gọi bởi `public.checkpoint_character_save_cas` và `public.create_character`).
5. **Trạng thái Gói Khởi Động (`Bundle Split`):**
   - Commit `21ec98671` trên `master` **đã cấu hình xong `manualChunks`** (`world-combat`, `game-core`, `world-vfx`, `world-surface`) trong `game/vite.config.ts:337-348`. Trong đợt tái cấu trúc vẫn duy trì kiểm định `check-bundle-split.mjs` giữ entry chunk `< 900KB`.
