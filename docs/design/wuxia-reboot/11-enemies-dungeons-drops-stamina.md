# Chương #11 — Quái Vật, Phó Bản Bí Cảnh 2.5D, Luật Không Rơi Đồ & Thể Lực

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — bổ sung Hệ Quái Dã Ngoại & Boss phân khu kiểu Võ Lâm Truyền Kỳ tại [11a-bestiary-mobs-bosses-jx1.md](./11a-bestiary-mobs-bosses-jx1.md); gỡ bỏ hoàn toàn `equipmentRolls` ở Boss/Phó Bản; nối `ClaimResourcePool` vào `DungeonSystem`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Code gốc kiểm chứng trực tiếp trên `master`:** `src/core/reward/{ClaimResourcePool,RewardSystem,RewardGrantApplier}.ts`, `src/core/dungeon/{DungeonSystem,DungeonTypes,WorldBossMechanic,SectTrialSchedule}.ts`, `src/core/dungeon/arena/{DungeonArenaController,mechanics/*}.ts`, `src/data/dungeon/Dungeons.ts`, `src/core/world/WorldEncounterAdapter.ts`, `src/core/world-combat/WorldCombatSettlement.ts`, `src/core/drop/{DropTable,DropModifier,resolveDrops}.ts`, `src/data/drop/{FamilyDropTables,StageDropTables,WorldDropTables}.ts`, `src/core/stage/StageSystem.ts`

---

## 1. Hợp Nhất `ClaimResourcePool.ts` Thành Bể Thể Lực Duy Nhất (`24 Giờ`) & Sửa Bug Live

- **Một nguồn chân lý duy nhất cho Thể Lực:** Hợp nhất toàn bộ Thể Lực (dùng cho mở thưởng **Bí Cảnh**, **Tinh Anh**, **Boss Vùng** và **Minigame Ngũ Căn**; **5 Nghề Ngũ Hành KHÔNG tốn Thể Lực**) vào **`src/core/reward/ClaimResourcePool.ts`**.
- **Thông số đã chốt:**
  - **Chu kỳ hồi đầy:** Đổi `FULL_REFILL_SECONDS` từ `8 * 3600` (`8 giờ`) trên `master` lên **`24 * 3600` (`24 giờ` hồi đầy `100%`)** theo `TimeAuthority`.
  - **Trần & Cơ chế giữ nguyên:** Mở rộng trần theo Đại Cảnh Giới (`BASE_MORTAL_MAX_CAP = 480`, `+120` mỗi Đại Cảnh), hòm thưởng chờ `PendingBattleRewardOffer` (hạn `CLAIM_OFFER_TTL_MS = 72 giờ`), và 3 mức mở thưởng **`1× / 2× / 3×` (`RewardClaimTier = 1 | 2 | 3`)**.
- **2 Lỗ hổng nối dây trên `master` bắt buộc sửa:**
  1. **`DungeonSystem.ts` & `GameManagerDungeonOps.ts` hiện CHƯA nối `ClaimResourcePool.ts`:** Dù `ClaimResourcePool.ts:11` khai báo nguồn `'dungeon'`, chưa có dòng nào trong `DungeonSystem.ts` hay `CoopArenaSessionContract.ts` (Chương #16) đọc/tiêu Thể Lực hoặc tạo `PendingBattleRewardOffer`. Phải nối `ClaimResourcePool` vào cả Bí Cảnh đơn lẫn Co-op.
  2. **Sửa bug `WorldEncounterAdapter.ts:183`:** Hiện `WorldEncounterAdapter.ts:183` đang hardcode **`hostRealmId: 'mortal'`** (`roomCapRealmIndex = 0`) cho MỌI Tinh Anh và Boss Vùng dã ngoại — khiến phần thưởng rơi từ Tinh Anh/Boss cấp cao luôn bị kẹp xuống bậc Phàm Nhân! Bắt buộc truyền đúng cảnh giới khu vực/quái thực tế.

---

## 2. Phó Bản Bí Cảnh 2.5D: Bỏ Giới Hạn Lượt Ngày, Bỏ Càn Quét (`Sweep`) & Đổi Thưởng Chuẩn Cao Võ

- **Gỡ bỏ giới hạn lượt ngày & Càn Quét (`DungeonSystem.ts:283-350` & `GameManagerDungeonOps.ts:805`):**
  - Hiện `DungeonSystem.ts` khóa **`DAILY_DUNGEON_MAX_ATTEMPTS = 3`**, `WEEKLY_DUNGEON_MAX_ATTEMPTS_PER_REALM = 2`, `WORLD_BOSS_MAX_ATTEMPTS_PER_WEEK` (và `validateRootGameSaveShape.ts:558` khóa `dailyAttemptsUsed <= 3`), cùng chức năng **Càn Quét (`sweepDungeonStage` / `not_cleared_for_sweep`)** — trong `Dungeons.ts:21-603` vẫn còn sót metadata đánh theo lượt cũ (`scripture_memory`, `blood_pulse`, `forge_whack`, `herb_match`, `treasure_maze`, `turnLimit`).
  - **Quyết định v2:** Gỡ bỏ giới hạn lượt ngày (`3/ngày`) và gỡ bỏ hoàn toàn **Càn Quét** cho 5 Bí Cảnh thường + dọn metadata theo lượt cũ; người chơi vào đánh tự do, **sản lượng thưởng được điều tiết bằng Thể Lực (`1× / 2× / 3×`) theo Luật WWM** (chỉ trừ khi mở thưởng thành công). Giữ chu kỳ tổng kết tuần cho **Võ Lâm Lôi Đài Tuần** & **Tứ Tượng Đại Boss Tuần (`worldBossWeeklyDamage`)**.
- **Giữ trọn 10 file cơ chế Đấu Trường 2.5D (`src/core/dungeon/arena/mechanics/`) chuyển ngữ Cao Võ:**

| Bí Cảnh / Cơ chế trên `master` | Vai trò & Phần thưởng định hướng Cao Võ *(KHÔNG chứa trang bị hoàn chỉnh)* |
|---|---|
| *Tàng Kinh Bí Các* (`ScriptureSteles.ts`) | **Tàng Kinh Các** — Thưởng **`Kinh Nghiệm Võ Học` / Mảnh Tâm Pháp Chiến Đấu**. |
| *Chân Linh Huyết Trì* (`BloodGeysers.ts`) | **Huyết Trì Luyện Cốt** — Thưởng nguyên liệu **Luyện Thể 4 Chương**. |
| *Cổ Khí Phần Lò* (`ForgeAnvil.ts`) & *Dược Vương Cốc* (`HerbCauldron.ts`) | **Cổ Lò Rèn** & **Dược Vương Cốc** — Thưởng **Phôi rèn hiếm, Bản vẽ Bộ (Set Blueprint), nguyên liệu dược/khoáng cao cấp & Ngân Lượng**. |
| *Tụ Bảo Linh Động* (`TreasureVeins.ts`) | **Tụ Bảo Sơn Trang** — Thưởng **Ngân Lượng / Đá Khảm Bảo Thạch**. |
| *Tuần Luyện Cảnh Giới* (`RealmBossMechanics.ts`) | **Võ Lâm Lôi Đài Tuần** — Thưởng nguyên liệu đột phá / bản vẽ Bộ / phôi cao cấp / Ngân Lượng. |
| *Tứ Tượng Đại Boss* (`BachHoCleaves`, `ChuTuocFeathers`, `HuyenVuPillars`, `ThanhLongPolarity`) | **Tứ Tượng Đại Boss** xoay vòng tuần + tổng sát thương tuần — Thưởng **Bản vẽ Bộ (Set Blueprint), Phôi Thần Binh, Đá Khảm hiếm, Ngân Lượng**. |

---

## 3. Luật Tuyệt Đối: `Trang Bị Chỉ Có Thể Được Mua Hoặc Tạo Ra` & Dọn `StageSystem`

### 3.1. Cấm hoàn toàn `equipmentRolls` ở Quái, Tinh Anh, Phó Bản & Boss (Quyết định C)
- **Thực trạng mâu thuẫn trên `master`:** Dù quái thường (`WorldDropTables.ts`, `FamilyDropTables.ts`, `StageDropTables.ts`) không rơi trang bị, nhưng **4 Phó Bản Cảnh Giới Tuần (`Dungeons.ts:646,689,733,776`)**, **World Boss (`WorldBossMechanic.ts:163,181,199,217`)**, và **Thí Luyện Môn Phái (`SectTrialSchedule.ts:103,119,135`)** đều đang gọi `equipmentRolls` (`GameManagerDungeonOps.ts:1071-1072`) để cấp trực tiếp trang bị hoàn chỉnh!
- **Luật bất di bất dịch v2 (`2026-11-21`):** **"Trang bị chỉ có thể được mua hoặc tạo ra."**
  - **GỠ BỎ HOÀN TOÀN `equipmentRolls`** khỏi `Dungeons.ts`, `WorldBossMechanic.ts`, `SectTrialSchedule.ts` và `GameManagerDungeonOps.ts`!
  - Thay phần thưởng trang bị cũ ở Phó Bản Tuần / World Boss / Thí Luyện Môn Phái bằng **Phôi rèn hiếm, Bản vẽ Bộ (`Set Blueprint`), Nguyên liệu cao cấp và Ngân Lượng** — buộc mọi trang bị trong server đều phải đi qua **Nghề Thiết Tượng (Kim), Thương Hội NPC hoặc Chợ Ký Gửi**!

### 3.2. Phân tầng thưởng Quái Dã Ngoại 2.5D (`WorldEncounterAdapter.ts` & `WorldCombatSettlement.ts`)
- **Quái thường (`normal`):** Lưu ý trên `master`, `DAILY_NORMAL_MONSTER_REWARD_CAP = 40` (`WorldEncounterAdapter.ts:19`) hiện **chỉ khóa tiền tệ** (`suppressCurrency`), không chặn rơi nguyên liệu hay kill mastery (`recordSkillSetKill`), đồng thời trả `0` Linh Thạch ở `mortal` và `0` `techniqueMastery` ở mọi cảnh giới. Sang v2, giữ trần nhận tiền tệ ngày & chỉnh thưởng **`combatExp` (Kinh Nghiệm Võ Học) + nguyên liệu nền** phù hợp (không tốn Thể Lực).
- **Quái Tinh Anh (`elite`) & Boss Vùng (`zone_boss`):** Tạo hòm chờ `PendingBattleRewardOffer` (đã sửa bug `hostRealmId: 'mortal'`), mở thưởng **`1× / 2× / 3×`** bằng **Thể Lực** để lấy nguyên liệu hiếm / bản vẽ / Bảo Thạch (0 trang bị hoàn chỉnh!).
- **Hệ Quái & Boss Theo Khu Vực (Kiểu *Võ Lâm Truyền Kỳ*):** Toàn bộ bảng phân bố `5` tầng quái (*Thường Trắng · Xanh + Hào Quang · Thủ Lĩnh Vàng · Boss Sát Thủ Tím · 5 Đại Boss Hoàng Kim Ngũ Hành*) trên `10` vùng Dã Ngoại xem tại **[Phụ Lục 11A — 11a-bestiary-mobs-bosses-jx1.md](./11a-bestiary-mobs-bosses-jx1.md)**.

### 3.3. Lộ trình gỡ `StageSystem` & `completedStageIds` (`10+` hệ thống đang bám)
Audit phát hiện `StageSystem.ts` / `Stages.ts` / `completedStageIds` đang ràng buộc qua **hơn 10 module sống** chứ không tách rời: `WorldExplorationSystem.ts:533-670,851,1019`, `WorldZoneGraph.ts:55,91` (`requiredCompletedStageId`), `WorldCombatSettlement.ts:132-135,255-285` (`spawn.stageId`), `QuestSystem.ts:548`, `BreakthroughGate.ts:60,217`, `HiddenLineage.ts:36`, `betaScopeSurface.ts:259-276`, `AchievementSystem.ts:57-65`, `App.vue:92,532`, và **7 file save validator** (`STAGE_BY_ID`). Khi gỡ `StageSystem.ts`, phải di cư toàn bộ điều kiện sang **Dịch Trạm / Nhiệm vụ / Vùng bản đồ 2.5D mới** trước rồi mới rút bỏ trường `completedStageIds`.
