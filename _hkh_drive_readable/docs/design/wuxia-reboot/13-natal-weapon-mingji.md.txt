# 13 — Hệ Thống `13` Minh Ký Độc Lập ("Nhất Sinh Nhất Tự") & Đưa Thần Binh Về Legacy (`v3.1.1`)

> **Phiên bản:** `v3.1.1 — Unified Wuxia` | **Tham chiếu code:** `src/core/mingji/` *(tách độc lập khỏi `legacy/natal-weapon/`)`, `src/core/world-combat/WorldCombatM2Hook.ts` | **Liên chương:** [01 — Save Schema `mingJi`](./01-core-loop-time-save.md), [04 — `MingJiUiContract`](./04-dong-fu-ui-pwa-presentation.md), [08 — Võ Kỹ & Khóa Vũ Khí](./08-martial-arts-combat-heart-methods.md), [10 — Chỉ Số 7 Tầng](./10-combat-pipeline-stats-elements.md), [14 — 6 Lục Nghệ](./14-professions-production-market.md), [19 — Dưỡng Thành](./19-duong-thanh-tale-of-wuxia.md), [20 — Tiểu Viện Gia Viên](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Quyết Định Đã Khóa: Bỏ Hoàn Toàn "Thần Binh Bản Mệnh" → Đưa Về Legacy

- **Gỡ bỏ triệt để Thần Binh Bản Mệnh (`Natal Weapon`):**
  - Chuyển toàn bộ mã cũ (`NatalWeaponSystem.ts`, `ArtifactProgression.ts`, `ArtifactLifecycleStage.ts`, `ArtifactSpiritDialogue.ts`, `natalWeapon.ts` và các test/UI chỉ phục vụ Thần Binh) vào thư mục `legacy/` để lưu trữ tham khảo nếu sau này cần.
  - Xóa sạch toàn bộ tham chiếu tới **Đúc Thần Binh 4 Giai Đoạn, Phôi Thần Binh (`than_binh_nguyen_phoi`), Khí Linh, Lò Đúc Thần Binh, kiếm bay hộ chủ `3.0s`** khỏi rớt đồ Boss/Bí Cảnh (Ch. #11), Công Tượng (Ch. #14), Nhiệm Vụ (Ch. #15A) và Ma Trận Asset (Ch. #18).
  - Ô #1 trang bị (`weapon`) hoàn toàn thuộc về **Binh Khí tiêu chuẩn** (Ch. #12). *(Lưu ý: `Bản Mệnh Cổ` của Ngũ Độc tại Ch. #17D là linh trùng đặc thù của môn phái, hoàn toàn không phải Thần Binh.)*

---

## 2. Giữ Nguyên & Nâng Cấp Hệ `13` Minh Ký Độc Lập ("Nhất Sinh Nhất Tự")

> **Bản chất `v3.1.1`:** Thay vì khắc lên Thần Binh, **13 Minh Ký** là **Ấn Ký Bản Mệnh Võ Lâm khắc trực tiếp lên nhân vật** — tự động kết tinh từ lối sống thực tế (Chiến Đấu 60Hz, Dưỡng Thành, 6 Lục Nghệ, Tiểu Viện 3D & Giang Hồ), hoàn toàn **`0` tốn Quỹ tiêu hao riêng**!

### 2.1. Vị Trí Tầng 6, Số Ô Kích Hoạt & Luật Chuyển Đổi (`v3.1.1`)
- **Ngân sách Tầng 6 (`ATT_TYPE_TALENT`, chung với 34 Thiên Phú):** Khóa cứng **`<= 3%–5%`** tổng sức mạnh; mọi cộng chỉ số từ `1 Chủ (100%) + tối đa 2 Phụ (50%)` đều nằm gọn trong trần con Tầng 6 của Ch. #10 (`2 / 4 / 7 / 10` Tứ Duy và `3 / 6 / 10 / 15` Trực/Cảnh).
- **Ngưỡng kết tinh & Số ô kích hoạt:**
  - Mỗi chữ đạt **`100` điểm telemetry** sẽ tự mở khóa (`unlockedWordIds`) và sẵn sàng khắc (một số nhiệm vụ `UQ-*` / `RQ-LEG-05` tặng thêm **`mingJiTelemetryBonus`** đẩy nhanh tiến độ — không dùng vật phẩm "Mảnh Minh Ký" trong túi đồ!).
  - **`postnatal` / `innate`:** Mở ngay **`1` Minh Ký Chủ (`mainMingJiId`)** ngay khi kết tinh chữ đầu tiên (giới thiệu trong `WQ-05`/`WQ-08`).
  - **`grandmaster` (`WQ-12`):** Mở thêm **`1` Minh Ký Phụ (`subMingJiIds[0]`, hiệu lực `50%`)**.
  - **`great_grandmaster` (`WQ-16`):** Mở thêm **`1` Minh Ký Phụ (`subMingJiIds[1]`, hiệu lực `50%`)** — tổng **`1 Chủ + 2 Phụ`** *(2 cảnh giới Dormant `martial_sovereign / martial_monarch` giữ nguyên trần `1 + 2`)*.
- **Luật đổi chữ Minh Ký:** Giữ tinh thần *"Nhất Sinh Nhất Tự"* nhưng không khóa chết người chơi đổi lối chơi: cho phép đổi `mainMingJiId` / `subMingJiIds` ngoài chiến đấu tại Đền Thờ / Tiểu Viện với **hồi chiêu `1` tuần (`utcWeekBucket`)** và **phí hương hỏa nhỏ bằng Ngân Lượng** (tạo thêm bồn xả Bạc nhẹ).

### 2.2. Bảng `13` Chữ Minh Ký Sạch (`Phi Ngũ Hành` — Có Số Cụ Thể Tầng 6 Ở Bậc Chủ `100%`)

| Nhóm | STT & Mã | Chữ | Nguồn Telemetry Kết Tinh (Tự Động) | Hiệu Ứng Bậc Chủ `100%` *(Bậc Phụ = `50%`)* |
|---|---|---|---|---|
| **Võ Đạo & Thực Chiến (`5`)** | 1. `chien` | **Chiến** | Sát thương **Ngoại Công**, Liên Kích, Truy Kích, Phá Chiêu | `+5` Tí Lực · `+3%` Liên Kích · `+8` Phá Chiêu |
| | 2. `kiem` | **Kiếm** | Thành thạo **6 Tinh Thông Vũ Khí** & kích **Quán Thông** | `+6` Trực Giác · `+2%` Sát thương Ngoại Công *(cộng riêng ngoài trần `20%` Tinh Thông)* |
| | 3. `the` | **Thể** | Chịu đòn, Đỡ Đòn (`GE_DANG`), `[Q]` Perfect Parry, Thân Thể 4 Chương | `+5` Căn Cốt · `+4%` Nội Phòng `[46]` *(trong sàn `0.25`)* · `+3%` MaxHP `HU_DUN` đầu trận |
| | 4. `tam` | **Tâm** | Sát thương **Nội Công 5 Thiên Hướng**, kích **Mốc `30..150`** & **Áo Nghĩa** | `+5` Nội Lực · `-5%` tiêu hao MP `[96]` *(trong trần tổng `<= 50%`)* |
| | 5. `tinh` | **Tĩnh** | **Chu Thiên Offline**, kích **3 Mốc Điều Hòa**, Dưỡng Thành **Tâm Trạng `≥ 85`** | `+6` Ngộ Tính · `+5%` tốc độ Cảm Ngộ Offline |
| **Lục Nghệ & Gia Viên (`5`)** | 6. `khi` | **Khí** | Rèn đúc **Công Tượng** (7 Ô Trang Bị, 12 Bộ, Bảo Thạch) | `+5%` tỷ lệ phẩm chất cao khi rèn Công Tượng · **`+3%` `Uy Lực Vũ Khí`** |
| | 7. `dan` | **Đan** | Bào chế **Y Thuật** & **Độc Thuật** | `+6%` hiệu lực Đan Dược/Trị Liệu · `+6` điểm **Độc** |
| | 8. `tuu` | **Tửu** | Ủ rượu & nấu **Dược Thiện** (**Tửu Nghệ** tại Bếp/Hầm Rượu) | `+15%` thời lượng buff Mỹ Tửu · `+4` **Tâm Trạng** khi dùng Dược Thiện |
| | 9. `cam` | **Cầm** | Luyện **Cầm Nghệ** & **Kỳ Nghệ** (khúc buff, giải bia cổ, kỳ phổ) | `+6` Cảnh Giác · `+10%` hiệu lực khúc nhạc buff · `+8` Phá Chiêu |
| | 10. `thao` | **Thảo** | Thu thập **Tiểu Viện Gia Viên 3D** & **Tâm Pháp Ẩn Sĩ** | `-10%` thời gian chín Gia Viên *(trần `-10%`)* · `+120` HP & `+40` MP nền |
| **Giang Hồ (`3`)** | 11. `hiep` | **Hiệp** | Nhiệm vụ Chính Tuyến, `UQ`, giúp dân, Hảo Cảm **59 NPC Nhàn Du** | `+10%` điểm Hảo Cảm NPC & `+10%` Danh Vọng |
| | 12. `tieu` | **Tiêu** | Hoàn thành **Hộ Tiêu PvE** & giao dịch Thương Hội / Chợ | `+8%` Bạc Hộ Tiêu PvE *(vẫn kẹp trong trần ngày `SilverLedger`!)* · `+5%` tốc chạy ngoài trận |
| | 13. `duyen` | **Duyên** | Mở **Kỳ Ngộ (`RQ-*`)**, khám phá Dịch Trạm, đặt **Bia Lưu Bút** | `+6` Phúc Duyên · `+10%` tốc độ tích `legendaryPityScore` *(trần `+10%`)* |

---

## 3. Đủ Nguồn Telemetry & Save Contract (`mingJi` Slice)

- **Nối đầy đủ mọi Producer (`v3.1.1`):**
  1. **`WorldCombatM2Hook.ts` / `WorldCombatRuntime.ts`:** `externalDamage`, `internalDamageByPianxiang`, `perfectParryCount`, `guantongProcs`, `aoyiActiveSeconds` (`chien, kiem, the, tam`).
  2. **`OfflineProgressSystem.ts` & `BodyProgressionSystem.ts` & `XinfaSystem`:** `chuThienCount`, `bodyChapterSteps`, `harmonyActivated`, `weaponMasteryGained` (`tinh, the, kiem, tam`).
  3. **`DuongThanhSystem` & `SixArtsHomesteadSystem`:** Dưỡng Thành `Tâm Trạng >= 85`, Nhàn Du 59 NPC, 6 Lục Nghệ, thu hoạch Gia Viên, Hộ Tiêu PvE (`tinh, khi, dan, tuu, cam, thao, hiep, tieu`).
  4. **`WuxiaQuestSystem`, `WorldTravelSystem`, `LocalConsignmentMarket`:** `WQ/UQ`, Dịch Trạm, Bia Lưu Bút, giao dịch Chợ (`hiep, tieu, duyen`).
- **Xóa bỏ:** `gemSealProcsById`, `associatedPath: 'spell' | 'sword'`, và 3 chữ Tu Tiên cũ (`phu`, `tran`, `phap`).
- **Save Slice (`mingJi` trong `01-core-loop-time-save.md §3.1`):** Lưu `telemetryCountersByWord: Record<MingJiWordId, number>`, `unlockedWordIds`, `mainMingJiId`, `subMingJiIds (<= 2)`, `lastSwapWeekBucket`. Hợp đồng UI chi tiết nằm tại `MingJiUiContract` (Ch. #04 §3.2).
