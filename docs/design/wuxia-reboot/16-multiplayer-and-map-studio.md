# 16 — Kiến Trúc `Solo-First + Supabase` (*Where Winds Meet*), Async Multiplayer & Hộ Tiêu PvE (`v3.1.1`)

> **Phiên bản:** `v3.1.1 — Unified Wuxia (Mô hình A)` | **Tham chiếu code:** `src/services/supabase/`, `src/core/multiplayer/`, `tools/map-creation-studio/` | **Liên chương:** [01 — Save CAS v3 & 3 Quỹ](./01-core-loop-time-save.md), [02A — Quan Đạo PvE & Thành Trấn](./02a-world-towns-routes-topology.md), [14 — 6 Lục Nghệ & Chợ 10%](./14-professions-production-market.md), [20 — Thăm Gia Viên 3D](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Kiến Trúc `Solo-First + Supabase` (*Mô Hình A — Kiểu Where Winds Meet*)

| Chế độ (`WorldMode`) | Nơi thực thi Lõi Chiến Đấu & Di Chuyển | Kết nối Máy Chủ (`Supabase`) | Trải nghiệm Cốt lõi |
|---|---|---|---|
| **`'solo'` *(Mặc định)*** | **100% Cục bộ trên máy người chơi** (Headless Core 60Hz, `$0` server combat). | Bất đồng bộ nhẹ (**Save Cloud CAS v3 + `player_wallets` + `PendingSaveJournal`**, Chợ Ký Gửi, Gacha, BXH, 4 tính năng Async). | Phiêu lưu một mình mượt 60 FPS; Dưỡng Thành (`Tinh Lực`), Tiểu Viện 3D + 6 Lục Nghệ (`Hoạt Lực`), **Hộ Tiêu 100% PvE**, Bí Cảnh & Đại Boss cùng **Smart Assist AI**. |
| **`'online_hub'`** | Client-side Movement + **Supabase Realtime Presence** (chỉ tại **5 Thành Trấn**). | Sync vị trí, động tác gảy đàn/thiền (`rest` `[Z]`), ngoại trang (`maxHubPresencePlayers = 40–50`), Đấu Đài `1 HP`. | Tụ hội thành thị kiểu *Where Winds Meet*, ngắm Ngoại Trang, tỷ thí hữu nghị `1 HP`. |
| **`'coop_instance'`** | Client-Host / Lightweight Room Sync cho **Tổ đội `<= 3` người** *(Bí Cảnh Co-op 3 người HOẶC phòng riêng **Thăm Tiểu Viện `1–2` bạn**!)*. | RPC xác nhận kết quả & cấp `PendingBattleRewardOffer` (`Thể Lực`, kẹp `min(playerRealm, hostRealm)`) chống gian lận. | Chinh phục Bí Cảnh Co-op (`+65% HP`/người chơi, cần `>= 5%` đóng góp), **Tứ Tượng Đại Boss**, hoặc mời `1–2` bạn ghé **Tiểu Viện Gia Viên 3D**. |

> **Lộ trình Hạ tầng:** Bỏ yêu cầu Dedicated VPS `20Hz–60Hz` ở Giai đoạn 1–2; chỉ cân nhắc sau nếu mở rộng Bang Chiến / PvP quy mô lớn.

---

## 2. Bốn Tính Năng Cộng Đồng *Where Winds Meet* & Schema Chống Gian Lận (`v3.1.1`)

1. **Bia Lưu Bút Giang Hồ (`world_signposts`):**
   - Người chơi ở `'solo'` thấy lời nhắn hiệp khách đặt tại điểm hiểm yếu (mẹo `[Q]` Perfect Parry, khắc chế `Nhu > Cương` / `Dương > Âm`, gợi ý Tâm Pháp).
   - **Chống spam:** Mỗi tài khoản tối đa **`3` Bia đang hiển thị**, độ dài **`<= 140` ký tự**, hỗ trợ Upvote, Báo Cáo Spam (tự ẩn khi chạm ngưỡng báo cáo) & công tắc tắt/bật trên HUD.
2. **Tỷ Thí Ảnh Thân AI (`ghost_snapshots` — Trích Xuất Xác Thực Từ Server):**
   - **Cấm client tự gửi chỉ số tổng đã cộng sẵn!** RPC `publish_ghost_snapshot` trên Supabase trích xuất trực tiếp từ `character_saves` (`schema_version = 3`) của tài khoản để lắp ra `GhostSnapshotV31` bất biến (xóa sạch `NatalWeapon` / `pathwayId` / `equipmentRolls`):
   ```typescript
   export interface GhostSnapshotV31 {
     readonly snapshotId: string;
     readonly ownerUserId: string;
     readonly displayName: string;
     readonly realmId: 'postnatal' | 'innate' | 'grandmaster' | 'great_grandmaster';
     readonly martialSectId: string | null;
     readonly layer0BaseStats: Record<'tiLi'|'shenFa'|'genGu'|'neiLi'|'zhiJue'|'jingJue'|'wuXing'|'fuYuan', number>;
     readonly layer0WeaponMasteries: Record<'kiem'|'dao'|'con'|'quyen'|'amkhi'|'amluat', number>;
     readonly equippedBySlot: Record<'weapon'|'helmet'|'armor'|'boots'|'ring'|'necklace'|'mount', unknown>;
     readonly xinfaDeck: { readonly mainScrollId: string | null; readonly subScrollIds: readonly string[] };
     readonly equippedSkillLoadout: Record<'slot1'|'slot2'|'slot3'|'slot4'|'slotQ', string | null>;
     readonly equippedPassiveIds: readonly string[];
     readonly bodyChaptersSummary: unknown;
     readonly selectedTalentIds: readonly string[];
     readonly mingJi: { readonly mainMingJiId: string | null; readonly subMingJiIds: readonly string[] };
     readonly sixArtsCombatScores: Record<'y_thuat'|'doc_thuat'|'cam_nghe'|'ky_nghe', number>;
     readonly cosmetics: { readonly spritePackId: string; readonly equippedOutfitId: string | null };
     readonly publishedAtMs: number;
   }
   ```
   - `DuelSessionStateMachine` phân tách rõ **`duelMode: 'pvp' | 'ghost_ai'`**: đấu Ảnh Thân AI trong `'solo'` dùng sàn `1 HP` nhưng **KHÔNG cộng `duelPvpStats.wins`** và **KHÔNG áp cooldown `60s` của PvP thật**!
3. **Đồng Hành Thông Minh (`Smart Assist AI`):**
   - Đánh dấu rõ **`memberType: 'player' | 'smart_assist_ai'`** trong `CoopArenaSessionContract`: khi đánh Solo cùng tối đa `2` NPC / `ghost_snapshots`, **KHÔNG tăng `+65% HP` Boss**, **KHÔNG chạy `COOP_RECONNECT_GRACE_MS`**, **KHÔNG cộng `coopClears`**, và **KHÔNG cộng sát thương AI vào `weeklyWorldBossDamage`** (Ch. #11). Đồng hành AI vẫn hưởng trọn **Vực toàn đội (Mốc `150`)**!
4. **Thăm Tiểu Viện Gia Viên Bạn Bè (`homestead_snapshots` & Phòng `coop_instance` riêng `1–2` bạn):**
   - Hỗ trợ cả **Thăm bất đồng bộ** qua bảng **`homestead_snapshots`** trên Supabase (tưới phụ, câu cá, để lưu bút) lẫn **mời `1–2` bạn** vào phòng `coop_instance` riêng. Giới hạn nhận thưởng thăm nhà **`dailyCoopVisitRewardCount <= 3 lượt / ngày (`visitDayBucket`)`** chống cày hộ.

---

## 3. Hộ Tiêu `100% PvE Trước` & Đưa `Sát Khí / Phạt Mức A` Về `Dormant` (`Quyết định 1A`)

> **Quyết định đã khóa (`1A` — `v3.1.1`):**
> 1. Toàn bộ hệ thống **Hộ Tiêu** trên `4` Tuyến Quan Đạo vận hành **`100% PvE`** ở giai đoạn hiện tại (dùng Quỹ `Hoạt Lực`, lưu duy nhất trong `sixArtsHomestead.activePveConvoyState`).
> 2. **PvP Cướp Tiêu, Bounty Invasion, `Sát Khí (> 0)` và `Phạt Mức A` (Thiên Lao `300s`) đều ở trạng thái `DORMANT` (`dormantSatKhi = 0` trong toàn bộ bản Live hiện tại)** cho tới khi mở Phase PvP tương lai! Không có nhiệm vụ hay cơ chế nào tạo `Sát Khí > 0` trong bản PvE/Solo, đồng thời toàn bộ cơ chế Môn Phái (đặc biệt *Hung Cổ Khát Huyết* Ngũ Độc) đều chạy 100% trên điều kiện PvE/Solo!

1. **Hộ Tiêu PvE (`4` Tuyến Quan Đạo, tối đa `5` đơn/ngày, Quỹ `Hoạt Lực`):**
   - Khóa Dịch Trạm Fast Travel & `traversePortal` trong lúc áp tiêu; đánh bại các đợt **Sơn Tặc AI / Đạo Tặc Tinh Nhuệ AI / Phục Kích Biên Ải AI** bảo vệ Tiêu Xa `ed081` để nhận **Ngân Lượng (trong trần `SilverLedger`), Lệnh Bài & Đá Bảo Thạch**.
   - Chia 3 hạng tiêu PvE (*Tiêu Thường / Tiêu Trấn / Tiêu Thất Bàn*), hoàn toàn **0 bị người chơi khác cướp**.
2. **Đấu Đài Giao Hữu (`1 HP` floor):** Giữ nguyên `DuelSessionStateMachine.ts` sàn `1 HP` cho cả `pvp` (`online_hub`) và `ghost_ai` (`solo`).

---

## 4. Hợp Đồng Map Creation Studio (`tools/map-creation-studio/`, `1.0.0-mcs`)

Bốn lớp xuất dữ liệu chuẩn cho từng bản đồ WS3D (`46.0 × 28.52 px/m`):
1. `heightfield.json` + `walkableSurfaces` / `walkableObstacles` + `WorldZoneTopologyMetadata` + Tile PNG `<= 2048px`.
2. Tọa độ **`59` NPC Nhàn Du** & **Trạm 6 Lục Nghệ**.
3. Các mốc **`world_signposts`** đề xuất và **Điểm Khơi Gió (`GuidingWindVfx`)**.
4. Khuôn mẫu **`HomesteadZoneLayout`** (vườn, ao cá, sân tằm, bếp/hầm rượu, đình cầm kỳ cho **`tieu_vien_gia_vien`** Ch. #20).
