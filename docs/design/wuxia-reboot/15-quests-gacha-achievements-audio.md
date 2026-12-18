# 15 — Khung NPC 5-Port, Chương 0 `"Sơ Nhập Giang Hồ"`, `Hộ Tiêu PvE` 3D, `4` Nhóm Nhiệm Vụ & Audio (`v3.3`)

> **Phiên bản:** `v3.3 — Playable World & Combat` | **Tham chiếu code:** `src/core/npc/{NpcDialogueContracts,NpcInteractionEngine}.ts`, `src/data/npcs/npcDialogueRegistry.ts`, `src/components/world/NpcDialogOverlay.vue`, `src/core/quest/{PrologueGuideSystem,ServerWideEncounterScheduler}.ts`, `src/data/quests/{wuxiaStoryQuests,wuxiaQuestCatalog}.ts`, `src/core/convoy/ConvoyEscortRuntime.ts`, `src/components/convoy/EscortAgencyModal.vue`, `src/core/achievement/`, `src/presentation/audio/` | **Liên chương:** [01 — Save Schema & UTC Đơn Điệu](./01-core-loop-time-save.md), [14 — Lục Nghệ, Minigames & `Hộ Tiêu PvE`](./14-professions-production-market.md), [15A — Chương 0 & Nhiệm Vụ Sandbox](./15a-wuxia-quest-lines.md), [17 — Môn Phái Live & Trận Pháp Xuất Sư](./17-martial-sects-kim-dung.md).

---

## 1. Chương 0 `"Sơ Nhập Giang Hồ"` (`PROLOGUE_01..06`, Không Khóa Khám Phá) & `4` Nhóm Nhiệm Vụ Thực (`v3.3`)

1. **Chương 0 `"Sơ Nhập Giang Hồ"` (`PrologueGuideSystem.ts` + `wuxiaStoryQuests.ts` — `PROLOGUE_LOCKS_EXPLORATION = false`):**
   - Chuỗi **`6` mốc hướng dẫn nhập môn không bao giờ khóa khám phá tự do** (người chơi có thể đi bất kỳ đâu, hoàn thành theo bất kỳ thứ tự nào), hiển thị trực tiếp trong `JiangHuChroniclePanel.vue` kèm nút **`Kim Tuyến Dẫn Lộ` `[F]`** và nhận thưởng chống trùng (idempotent) qua `SessionWorldActivityActions.claimPrologueMilestone`:
     - **`PROLOGUE_01`** (*Khởi Hành Từ Vân Tê Đảo* — `equip_main_xinfa`): `80` Bạc, `60` Tâm Đắc, `3× seed_cam_thao`.
     - **`PROLOGUE_02`** (*Thử Tay Gia Viên* — `homestead_activity`): `90` Bạc, `70` Tâm Đắc, `2× seed_duong_quy`, `2× seed_tam_that`.
     - **`PROLOGUE_03`** (*Xuất Đảo Ra Giang Hồ* — `visit_gia_hung`): `120` Bạc, `80` Tâm Đắc, `60` Võ Học.
     - **`PROLOGUE_04`** (*Sơ Chiến Lục Lâm* — `first_combat_victory`): `110` Bạc, `80` Tâm Đắc, `140` Võ Học.
     - **`PROLOGUE_05`** (*Lĩnh Ngộ Huyệt Đạo* — `unlock_xinfa_node`): `140` Bạc, `120` Tâm Đắc, `100` Võ Học.
     - **`PROLOGUE_06`** (*Chí Hướng Giang Hồ* — `choose_jianghu_path`): `200` Bạc, `160` Tâm Đắc, `160` Võ Học, `2× seed_phuc_linh`.
2. **Bốn (`4`) Nhóm Nhiệm Vụ Thực trong `Giang Hồ Chí` (`30` Quest IDs trong `WUXIA_QUEST_CATALOG`):**

| # | Nhóm trong `Giang Hồ Chí` | Nguồn đếm tiến độ thật (`Auto-Counted`) | Phần thưởng & Quy tắc vận hành (`v3.3`) |
|---:|---|---|---|
| **1** | **`Ngày (Nhàn Du)`** | Tự động cộng từ **đánh quái thật, rèn đồ thật Công Tượng, thu hoạch `Vườn Dược`/chế đan-độc, công vụ môn phái** | `5` nhiệm vụ = `125` điểm **`Nhàn Du`** mở đủ **4 Rương Thưởng Ngày (`25 / 50 / 75 / 100`)**. |
| **2** | **`Tuần`** | Tự động cộng từ **chiến đấu, Bí Cảnh 3D / Đại Boss, và chế tác Lục Nghệ** trong tuần | Reset đơn điệu theo `utcWeekBucket`; trả `Tâm Đắc`, Nguyên Liệu, Bảo Thạch & Ngân Lượng (`SilverLedger`). |
| **3** | **`Kỳ Ngộ`** | **Kích hoạt xác suất tự nhiên** khi **di chuyển / thu thập / chiến đấu** + sự kiện **`Dị Tượng Giang Hồ`** kèm `[F]` `Kim Tuyến Dẫn Lộ` | `10` kỳ ngộ (`5` thường + `5` truyền kỳ); **0 nút bấm spam `Thăm Dò Kỳ Ngộ`**; giữ `legendaryPityScore` (hưởng `Phúc Duyên`) & biên lai 1 lần. |
| **4** | **`1 Lần (Thành Tựu)`** | Tự động theo dõi tiến trình sống của nhân vật (`AchievementSystem.ts`) | **`12/12` Thành Tựu LIVE** đạt được ở cả Solo & Online kèm Danh Hiệu tương ứng (`0` thành tựu Ngũ Hành chết). |

---

## 2. Khung NPC 5-Port Mô-Đun (`NpcDialogueContracts` / `NpcInteractionEngine` / `NpcDialogOverlay`) (`v3.3`)

- **Nâng cấp từ trạng thái đỗ v3.2 sang Kiến Trúc Khung NPC 5-Port sạch (`v3.3`):**
  - Toàn bộ **`59` NPC đặt trên 12 bản đồ** đều mở giao diện **`NpcDialogOverlay.vue`** chạy trên bộ máy thuần TypeScript `NpcInteractionEngine.ts` + `NpcDialogueContracts.ts` + `npcDialogueRegistry.ts` (`SessionWorldActivityActions.interactNpcPort`), cung cấp đủ **5 Cổng (Ports)**:
    1. **Cổng 1 — Đối Thoại Phân Nhánh (`talk`):** Node đối thoại có điều kiện theo Cảnh Giới, Xuất Thân (vd chào riêng *Thương Gia*), Môn Phái, Hảo Cảm, hoặc tiến độ Chương 0.
    2. **Cổng 2 — Tặng Quà Theo Sở Thích (`gift`, Hảo Cảm `0..100`):** **`23` vật phẩm quà (`NPC_GIFT_ITEM_CATALOG`)** thuộc **`5` nhóm** (`wines`, `herbs`, `fish`, `forging_ores`, `silk`), cộng `+18` (Ưa thích) / `+10` (Thích) / `+4` (Thường), tiêu vật phẩm thật từ túi đồ và lưu hảo cảm `npcAffinityById`.
    3. **Cổng 3 — Tỷ Thí Hữu Nghị `1-HP` (`spar`):** Cho phép giao đấu tập luyện dừng ở `stopAtHp: 1` với các NPC võ giả (Lò Rèn, Tổng Tiêu Đầu, Sứ Giả Sơn Môn).
    4. **Cổng 4 — Truyền Thụ Thuần Tâm Pháp Có Điều Kiện (`impart`):** Mở khóa quyển Tâm Pháp V3 sống (tuyệt đối **`0` chiêu rời ngoài Tâm Pháp** — `npcTeachingSkillEntries.ts` đã bị xóa & lưu trữ) qua port tách rời `ImpartHeartMethodScrollPort` (`impartHeartMethodScroll`, **0 khóa môn phái trong `Xinfa`**) khi đạt điều kiện Hảo Cảm / Cảnh Giới / Chương 0.
    5. **Cổng 5 — Dịch Vụ Chuyên Biệt (`service`):** Mở thẳng `6` dịch vụ thế giới: **Thương Hội (`merchant`)**, **Lò Rèn (`forge`)**, **Mã Phu (`mount_merchant`)**, **Tiêu Cục `Hộ Tiêu PvE` (`escort_agency`)**, **Trạm Dịch (`relay_station`)**, và **Sơn Môn (`sect_gate`)**.
  - **6 Hồ Sơ Chuẩn (`NPC_DIALOGUE_PROFILES`):** `npc_gia_hung_merchant` (*Chủ Tiệm Thương Hội*), `npc_master_metal` (*Thợ Rèn Lục Tượng*), `npc_ma_phu` (*Mã Phu Thành Trấn*), `npc_lac_duong_escort` (*Tổng Tiêu Đầu Trấn Nam*), `npc_tram_dich` (*Quản Sự Trạm Dịch*), `npc_gia_hung_thieu_lam_envoy` (*Cao Tăng Sứ Giả Thiếu Lâm*) + **hồ sơ dự phòng sạch (`isFallback: true`)** cho toàn bộ NPC còn lại.

---

## 3. `Hộ Tiêu PvE` 3D (`ConvoyEscortRuntime` / `EscortAgencyModal`)

- Mở từ **Tổng Tiêu Đầu Trấn Nam** (Cổng 5 `escort_agency`) hoặc nút nhanh Tiêu Cục tại các thành trấn an toàn (`town_gia_hung`, `town_lac_duong`, `town_hac_thuy`).
- Gồm **`3` tuyến Quan Đạo** (`convoy_tier_normal` `30 HL` / `180` Bạc, `convoy_tier_precious` `50 HL` / `360` Bạc, `convoy_tier_secret_ledger` `70 HL` / `620` Bạc — chi tiết Ch. #14 §1); hộ tống xe tiêu 3D qua `2–3` đợt phục kích Sơn Tặc, nhận Bạc theo % HP xe tiêu còn lại qua `SilverLedger`, **`0` mất cọc khi vỡ xe** (`Sát Khí` giữ Dormant).

---

## 4. Khóa `Tủ Y Phục` + Gacha Ngoại Trang (`"Chưa Mở"`), `12/12` Thành Tựu & Âm Thanh `Google Flow`

1. **`Tủ Y Phục` & Gacha Ngoại Trang (`LOCKED`):** Đã vá `playerSlice.outfitId` & thứ tự `recentPulls`, giữ nguyên khóa **`"Chưa Mở"`** trên `JiangHuChroniclePanel.vue` với **`0` nguồn rơi `outfitTokens` / `cosmeticSilk`**.
2. **`12/12` Thành Tựu Sống & `Danh Hiệu`:** `12/12` mốc đạt được ở cả Solo & Online (`0` thành tựu Ngũ Hành chết, `0` P2W).
3. **Âm Thanh & `Cầm Đài` (`72` file WAV trên đĩa, `38` trigger sống + `5` bản BGM `Cầm Đài`):** Minigame `Cầm Đài` (`CamDaiMinigameModal.vue`) mở khóa chọn `5` bản BGM; bản thương mại dùng `100%` âm thanh gốc từ **Google Flow / Flow Music** (`-16/-20/-12 LUFS`, `0` tiêu GCP/Gemini API credits).
