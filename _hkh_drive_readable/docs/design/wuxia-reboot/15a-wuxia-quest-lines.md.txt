# Phụ Lục 15A — Chương 0 `"Sơ Nhập Giang Hồ"`, Nhiệm Vụ Sandbox & Kỳ Ngộ Toàn Server (`v3.3`)

> **Phiên bản:** `v3.3 — Playable World & Combat (Wave 36)` | **Tham chiếu code:** `src/data/quests/{wuxiaStoryQuests,wuxiaQuestCatalog}.ts`, `src/core/quest/{PrologueGuideSystem,ServerWideEncounterScheduler,RandomEncounterDirector,ProgressReceiptLedger,RecurringSchedule}.ts` | **Liên chương:** [15 — Khung NPC 5-Port, Chương 0 & Audio](./15-quests-gacha-achievements-audio.md), [02A — Đại Thế Giới & Vân Tê Đảo](./02a-world-towns-routes-topology.md), [05 — `16` Tâm Pháp](./05-cultivation-realms-heart-methods.md), [14 — `6` Lục Nghệ & `Hộ Tiêu PvE`](./14-professions-production-market.md), [19 — Dưỡng Thành](./19-duong-thanh-tale-of-wuxia.md), [20 — Vân Tê Đảo](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Kiến Trúc Sandbox (`0` Chính Tuyến Ép Buộc `WQ` · Chương 0 Không Khóa Khám Phá · `0 equipmentRolls`)

- **Gỡ bỏ đường ray Chính Tuyến ép buộc (`WQ-01..20` removed):** Người chơi khởi đầu tại **Vân Tê Đảo (`1.B`)** với **bộ khởi đầu `starterKit` của `1/6` Xuất Thân** (vũ khí Hậu Thiên + **`Cơ Bản Nội Công` (`co_ban_noi_cong`)** + duy nhất `[1]` chiêu cơ bản độc quyền tự tăng cấp theo số lượt đánh `0/100/300/900/2700 → Cao Cấp`, `[2..4][Q]` trống — đã xóa sạch *Dã Cầu Quyền*).
- **Chương 0 `"Sơ Nhập Giang Hồ"` (`PROLOGUE_01..PROLOGUE_06` — `PrologueGuideSystem.ts`):**
  - Thiết kế **100% không khóa khám phá (`PROLOGUE_LOCKS_EXPLORATION = false`)**: người chơi tự do hành tẩu theo ý muốn, các mốc tự động chuyển sang trạng thái `ready` khi thỏa điều kiện (`PROLOGUE_05` dùng nền `1` nút cho `co_ban_noi_cong`, tương thích `3` nút cho save cũ) và cấp nút **`[F]` `Kim Tuyến Dẫn Lộ`** dẫn thẳng tới vùng / bảng tương ứng!

| Thứ Tự | Step ID | Tên Mốc (`vi.json`) | Điều Kiện (`PrologueObjectiveKind`) | Đích Dẫn Đường (`[F]`) | Phần Thưởng Idempotent (`claimPrologueMilestone`) |
|---:|---|---|---|---|---|
| 1 | `PROLOGUE_01` | **Khởi Hành Từ Vân Tê Đảo** | `equip_main_xinfa` | `tieu_vien_gia_vien` / `heart_methods` | `80` Bạc · `60` Tâm Đắc · `3× seed_cam_thao` |
| 2 | `PROLOGUE_02` | **Thử Tay Gia Viên** | `homestead_activity` *(trồng dược hoặc Cầm/Kỳ)* | `tieu_vien_gia_vien` | `90` Bạc · `70` Tâm Đắc · `2× seed_duong_quy` · `2× seed_tam_that` |
| 3 | `PROLOGUE_03` | **Xuất Đảo Ra Giang Hồ** | `visit_gia_hung` | `town_gia_hung` | `120` Bạc · `80` Tâm Đắc · `60` Võ Học |
| 4 | `PROLOGUE_04` | **Sơ Chiến Lục Lâm** | `first_combat_victory` | `zone_starter_courtyard` | `110` Bạc · `80` Tâm Đắc · `140` Võ Học |
| 5 | `PROLOGUE_05` | **Lĩnh Ngộ Huyệt Đạo** | `unlock_xinfa_node` | Panel `heart_methods` | `140` Bạc · `120` Tâm Đắc · `100` Võ Học |
| 6 | `PROLOGUE_06` | **Chí Hướng Giang Hồ** | `choose_jianghu_path` *(Sơn Môn / Nhập phái / Bí Cảnh)* | `sect_tung_son_thieu_lam` / `sect_vo_dang` / `dungeon_bestiary` | `200` Bạc · `160` Tâm Đắc · `160` Võ Học · `2× seed_phuc_linh` |

---

## 2. Các Tầng Nhiệm Vụ Trong `WUXIA_QUEST_CATALOG` (`30` Mục) & Kỳ Ngộ Toàn Server

- Toàn bộ nhiệm vụ tiêu tốn **`0` `Hoạt Lực` / `0` `Tinh Lực` / `0` `Thể Lực`** để nhận, chống nhận trùng qua `ProgressReceiptLedger.ts`, **`0 equipmentRolls`**, **`0` rơi tiền tệ ngoại trang khóa**, và hoạt động đầy đủ trong `WorldMode = 'solo'`:
  - **Ngày (`DQ-*`, `5` nhiệm vụ):** Tự đếm hành động thật (`+25` Nhàn Du/nhiệm vụ = `125 >= 100`, mở đủ `4` rương `25/50/75/100`).
  - **Tuần (`WK-*`, `4` nhiệm vụ):** Tự đếm chiến đấu, Bí Cảnh 3D, Lục Nghệ theo `utcWeekBucket` đơn điệu `>`.
  - **Kỳ Ngộ (`RQ-COM-01..05` & `RQ-LEG-01..05` + `ServerWideEncounterScheduler` `30–60p`):** Nổ tự nhiên khi di chuyển / thu thập / giao chiến (`0` nút bấm spam); Dị Tượng Toàn Server gồm Pha Đồn Đại (`2` phút) + Pha Khai Mở (`12` phút), công bằng `1` lần nhận cá nhân / `windowId` (`0` KS).
  - **Nhiệm vụ Nghề (`PQ-*`) & Cốt truyện phụ (`UQ-*` / `SQ-*`):** `PQ-*` sạch drop thảo dược/rượu thật `v3.2/v3.3`; nhánh `UQ-*` / `SQ-*` giữ nền dữ liệu trong catalog song song với Khung NPC 5-Port mới (`npcDialogueRegistry.ts`).
- **Save Contract:** Lưu trong `wuxiaContent` (`quests`, `progressReceiptLedger`, `randomEncounterState`, `achievements`, `titles`, `cosmetics`).
