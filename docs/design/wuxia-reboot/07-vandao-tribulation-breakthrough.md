# 07 — Cảnh Giới Tự Động, Tăng Trưởng Hữu Cơ 100% & Bỏ Đột Phá (`Phương Án 2 · v3.4`)

> **Phiên bản:** `v3.4 (Phương Án 2 — Bỏ Đột Phá & Tăng Trưởng Hữu Cơ)` | **Tham chiếu code:** `src/core/stats/SelfCultivatedStats.ts`, `src/core/stats/CompactRealmCaps.ts`, `src/core/duong-thanh/DuongThanhSystem.ts`, `src/components/progression/{RealmBreakthroughPanel,RealmFocusCard,RealmTimelineRail}.vue` | **Liên chương:** [05 — Tu Luyện, Cảnh Giới & Tâm Pháp](./05-cultivation-realms-heart-methods.md), [06 — Luyện Thể 4 Chương](./06-body-meridians-ngucan.md), [10 — Chỉ Số 7 Tầng](./10-combat-pipeline-stats-elements.md), [12 — Trang Bị 2B](./12-equipment-sets-gems-bag.md).

---

## 1. Luật Bất Biến: Xóa Bỏ Đột Phá Thủ Công, Tường Trần Trung Gian & Màn Tối `BreakthroughFxLayer`

1. **KHÔNG còn Đột Phá thủ công / 4 Cổng Khảo Nghiệm / `BreakthroughFxLayer`:**
   - Gỡ bỏ hoàn toàn `BreakthroughGate.ts`, `BreakthroughTrialV3.ts`, `BreakthroughRequirementDialog.vue`, `BreakthroughFxLayer.vue` (màn tối `3.55s` khóa input), `performBreakthrough`, `performInstantBreakthrough`, `layer 1..12` `realmInsightAccumulated` reset và gợi ý `breakthrough_ready`.
   - Không còn khái niệm Độ Kiếp, Vô Trang Bị hay Bốc Thiên Phú Đột Phá (`selectedTalentIds = []`).
2. **Giữ `SAVE_SCHEMA_VERSION = 3` & `realmId` để tương thích tuyệt đối Firebase Cloud Save / `firestore.rules`:**
   - `player.realmId` và `unitStatsV3.realmId` vẫn nằm trong Save v3, chuyển thành **danh hiệu tự động tính đơn điệu (monotonic high-water mark)** qua `resolveAutomaticRealmTitle`.

---

## 2. Tăng Trưởng Hữu Cơ Mượt ("Càng Lên Cao Tăng Càng Chậm") & Mở Khóa 100% Theo Lục Căn Tự Tu

1. **Xóa trần trung gian `60 / 120 / 200`:**
   - Giữ trần an toàn thống nhất toàn cục: **Lục Căn `300`**, **Lục Binh & Lục Nghệ `200`**, **Ngộ Tính `200`**, **Phúc Duyên `100`**. Bỏ toàn bộ `MAX_*_BY_REALM` trong Luyện Thể 4 Chương (`Tôi Cốt → Bát Mạch → Cửu Chuyển → Ngũ Tạng → Kim Cang`), chỉ giữ khóa tuần tự theo chương trước và chi phí song quỹ `Tâm Đắc + 0.5× Võ Học`.
2. **Đường cong suy giảm mượt (`DuongThanhSystem.ts`):**
   - **Dưỡng Thành Lục Căn:** `effectiveGain = rawGain / (1 + Math.pow(curStat / 12, 2.6))` đến trần `300`.
   - **Diễn Võ Binh Khí (`dien_vo_binh_khi`):** `effectiveGain = rawGain / (1 + Math.pow(curMastery / 45, 2.2))` đến trần `200`.
3. **Khí Huyết / Nội Lực nền & Tay Không (`SelfCultivatedStats.ts`, `EquipmentV3Policy.ts`):**
   - `baseHp = Math.round(600 + 0.057 * Math.pow(Math.max(0, genGu - 20), 2))`
   - `baseMp = Math.round(120 + 0.0056 * Math.pow(Math.max(0, neiLi - 25), 2))`
   - Uy lực tay không & *Bạch Thủ Thái Huyền* scale mượt theo `quyen` + `tiLi`/`neiLi` tự tu (không nhảy bậc `realmId`).
4. **Mọi mở khóa đều neo vào `computeSelfCultivatedBaseStats` (CHỈ L0 + L1 + L5, tuyệt đối 0 L2 Trang Bị):**
   - **Tâm Pháp Phụ (`1+1 → 1+3`):** Ô Phụ 2 mở tại `neiLi >= 50`; Ô Phụ 3 mở tại `neiLi >= 130`.
   - **Thể Lực tối đa (`480 → 840`):** `480 + Math.floor(Math.min(360, Math.max(0, genGu - 10) * 1.5))`.
   - **Chiến Bào Phổ:** Trang 2 cần `10,000` Bạc + (`genGu >= 35` hoặc `tiLi >= 35`); Trang 3 cần `30,000` Bạc + `genGu >= 85`.
   - **13 Minh Ký Ô Phụ & Trần Bạc PvE ngày:** Ô Phụ Minh Ký mở tại `neiLi >= 80` / `>= 150`; trần Bạc ngày scale mượt `550 → 6,000` theo tổng Lục Căn tự tu.
   - **Trang Bị 2B (`EquipmentSystem.ts`):** Thay `realm_requirement_unmet` bằng `stat_requirement_unmet` `[30, 75, 135]` (`+15%` Danh Phẩm `[35, 86, 155]`); mở khóa vào cửa 7 Bí Cảnh & 3 Hộ Tiêu với ấn đỏ **"Hiểm Địa — Khuyên thực lực [Cảnh Giới]"** (`0` Thể Lực mất khi bại trận).

---

## 3. Thăng Tiến Cảnh Giới Tự Động (`resolveAutomaticRealmTitle`) & Giao Diện `Cảnh Giới` Riêng Biệt

- **Công thức đa trục & ngưỡng sâu tối thiểu (`postnatal → innate → grandmaster → great_grandmaster`):** Kết hợp Lục Căn trọng số chiều sâu (ưu tiên chỉ số mũi nhọn, chống cày tràn 12 lượt), Luyện Thể theo bậc (`R1 < R2 < R3 < R4 < Kim Cang`), cấp DAG có trả phí (bỏ qua mọi Nút Gốc `Lv 1` miễn phí; hạ trọng số `co_ban_noi_cong`, Tâm Pháp đeo `100%/60%/20%`, top-4 Bí Kíp Võ Học `100%` + suy giảm nhanh sau top-4), Binh Khí cao nhất và `sqrt(totalInsightGained)`. Mốc thăng tiến yêu cầu đồng thời đủ **điểm tích lũy** `[160, 480, 900]` và **ngưỡng sâu tối thiểu** (`innate`: Lục Căn đơn `>= 30` hoặc Binh Khí `>= 55` hoặc Luyện Thể R1; `grandmaster`: `>= 75` / `>= 110` / R2; `great_grandmaster`: `>= 135` / `>= 165` / R3). Tách riêng Bí Kíp sang trục `martial` và Tâm Pháp + `neiLi` sang trục `internal` trong `determineBuildFocus`, giữ đơn điệu tuyệt đối (không tụt khi `Tán Công`) và đồng bộ tái chuẩn hóa một lần qua cờ `realmRecalibratedV35` bảo toàn toàn bộ thành tựu đã nhận.
- **Thông báo không chặn thao tác:** Khi mốc `realmId` mới tự khắc ấn, phát Truyền Âm toast + ghi *Nhật Ký Giang Hồ*, tuyệt đối không khóa màn hình hay gián đoạn chiến đấu.
- **Bảng `Cảnh Giới` (`RealmBreakthroughPanel.vue`) tách biệt khỏi *Hiệp Tích*:** Hiển thị **Ấn Ký Cảnh Giới hiện tại**, **Bình phẩm giang hồ theo trạng thái công lực** (0 Lực Chiến, 0 checklist), **Lịch sử các mốc Cảnh Giới đã đạt** và giữ nguyên 4 NPC *Võ Sư Bình Phẩm / Lôi Đài Quan* tại 4 thành trấn.
