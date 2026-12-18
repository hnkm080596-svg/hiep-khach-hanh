# 06 — Hệ Thống Luyện Thể 5 Chương & Lục Căn (`v3.5`)

> **SSOT:** `src/core/body/BodyChaptersV3Tables.ts`, `src/core/body/BodyMeridiansV3.ts`, `src/core/body/BodyMeridiansModule.ts`, `src/components/progression/BodyMeridiansPanel.vue`.

---

## 1. Ngũ Chương Tuyến Tính (Không Khóa Cảnh Giới, Không Tiểu Huyệt Làm Tròn)

Mọi người chơi đều tu luyện thẳng theo trình tự tuyến tính **5 Chương độc lập** (không chờ Cảnh Giới, không khóa vòng lặp `6*r` ở Ch.2, và mọi lần nâng Kỳ Kinh đều là **1 bậc nguyên trực tiếp `0 -> 1 -> 2 -> 3 -> 4`** với `meridianSubNodes` bằng `0`):

| Chương | ID / Tab | Phạm Vi | Điều Kiện Mở Khóa | Quy Mô & Cơ Chế Chính |
|---|---|---:|---|---|
| **Ch.1 Tôi Cốt** | `toi_cot` / `Tôi Cốt` | `0..24` | Mở ngay từ đầu | 4 bậc × 6 tầng (`Luyện Bì` → `Luyện Mạch`), hiển thị rõ `Bậc 1..4` & hào quang 4 tầng. |
| **Ch.2 Kỳ Kinh** | `meridian` / `Kỳ Kinh` | `8 × 4 = 32` | `toiCotLevel >= 6` | Click chọn trực tiếp từng huyệt trên đồ hình, rèn tự do bất kỳ mạch nào từ Bậc `0 -> 4`; mỗi bậc cấp +1 **Điều Khí** Ngũ Tính (`Âm/Nhu/Dương/Cương/Độc`) cùng thanh cộng hưởng `30/70/130/150`. |
| **Ch.3 Cửu Chuyển** | `cuu_chuyen` / `Cửu Chuyển` | `0..36` | Cả 8 Kỳ Kinh `>= 1` | Dưỡng Đan Điền Hoàng Ngọc 9 vòng (`9 / 18 / 27 / 36`). Tăng Nội Lực (`maxMp`), Giảm Tiêu Nội Lực (`mpCostReductionRate`) và **`Hồi Thể Khí / s` (`battleStaminaRegenBonus`)** thực chiến. |
| **Ch.4 Ngũ Khí** | `ngu_tang` / `Ngũ Khí` | `5 × 4 = 20` | `cuuChuyenStep >= 9` | Rèn riêng 5 tạng `Can / Tâm / Tỳ / Phế / Thận` tự do từ `0 -> 4`; tự động chuyển tạng tiếp theo khi tạng hiện tại đạt `4/4`. Gồm **4 mốc Cộng Hưởng Ngũ Khí**. |
| **Ch.5 Kim Cang** | `kim_cang` / `Kim Cang` | `0..9` | Cả 5 Tạng `>= 3` | Tab riêng biệt với pháp trận Kim Cang 9 ấn: tăng thật **`maxHp`** (`120 × hệ số`), **`neiDefenceAddRate`**, và **`damageTakenReductionPct`**. |

### Quy Tắc Giao Diện & Xem Trước

- **Phím tắt `[N]`:** `worldInteractResolver.ts` ánh xạ `KeyN -> 'body'`; nút trên `WorldLShapeDock.vue` hiển thị badge `[N]`.
- **Xem trước 5 tab tự do:** Người chơi có thể click xem toàn bộ thông số & đồ hình cả 5 tab kể cả khi chưa mở khóa (tab khóa hiển thị biểu tượng ổ khóa nhỏ; nút `Luyện Tập` bị vô hiệu hóa và hiện tooltip giải thích điều kiện mở).
- **Thông báo lỗi riêng (`body.errors.*`):** Toàn bộ mã lỗi Luyện Thể (bao gồm `blocked_in_combat`) được ánh xạ qua `body.errors.*`, tách biệt hoàn toàn khỏi lỗi vật phẩm.

---

## 2. Kinh Tế 15% Võ Học & Hệ Số Khuếch Đại Bậc (`v3.5`)

### Chi Phí Kép (Tâm Đắc + Võ Học)

- `computeBodyCombatExpCost(insightCost) = insightCost <= 0 ? 0 : Math.max(5, Math.round(insightCost * 0.15))` (giảm từ `50%` xuống **`15%`**, tổng Võ Học toàn 5 chương giảm từ `106,943` xuống **`~32,050`**).
- **Kỳ Kinh (`MERIDIAN_RANK_COSTS`):** `[120, 500, 2000, 7000]` Tâm Đắc mỗi bậc (`960 / 4,000 / 16,000 / 56,000` cho cả 8 mạch), áp dụng đồng nhất cho cả click thường lẫn `mode: 'full_rank'`.
- **Tổng Chi Phí Toàn 5 Chương:** `213,630` Tâm Đắc (`Ch.1: 54,120 | Ch.2: 76,960 | Ch.3: 41,850 | Ch.4: 28,100 | Ch.5: 12,600`) + `~32,050` Võ Học.

### Hệ Số Tăng Tiến Theo Bậc (`BODY_RANK_REWARD_SCALES` & `KIM_CANG_TIER_SCALES`)

- **Ch.2 Kỳ Kinh (`Bậc 1..4`), Ch.3 Cửu Chuyển (`1..9 / 10..18 / 19..27 / 28..36`), Ch.4 Ngũ Khí (`Bậc 1..4`):**
  - Bậc 1: **`1.0x`** | Bậc 2: **`1.25x`** | Bậc 3: **`1.6x`** | Bậc 4: **`2.1x`**.
- **Ch.5 Kim Cang (`1..9`):**
  - Bước `1..4`: **`1.0x`** (`+120 Khí Huyết`, `+2.5% Hộ Thể Nội Công`, `+0.8% Giảm ST Nhận` mỗi bước).
  - Bước `5..9`: **`1.4x`** (`+168 Khí Huyết`, `+3.5% Hộ Thể Nội Công`, `+1.12% Giảm ST Nhận` mỗi bước).
  - Tổng Kim Cang 9/9: `+1,320 Khí Huyết`, `+27.5% Hộ Thể Nội Công`, `+8.8% Giảm ST Nhận`.
- **4 Mốc Cộng Hưởng Ngũ Khí (`ORGAN_RESONANCE_MILESTONES`):**
  1. `so_chuyen` (`Sơ Chuyển`, cả 5 tạng `>= 1`)
  2. `trung_chuyen` (`Trung Chuyển`, cả 5 tạng `>= 2`)
  3. `ngu_khi_trieu_nguyen` (`Ngũ Khí Triều Nguyên`, cả 5 tạng `>= 3`)
  4. `ngu_khi_quy_nguyen` (`Ngũ Khí Quy Nguyên`, cả 5 tạng `>= 4`)
- **UI & Core dùng chung nguồn:** `bodyPourChannel.ts` gọi thẳng `getMeridianRankDelta`, `getCuuChuyenStepDelta`, `getOrganRankDelta`, `getKimCangStepDelta`, và `sum*Deltas` từ `BodyMeridiansV3.ts` nên số liệu hiển thị và Layer 1 khớp 100%.

---

## 3. Đồng Bộ Thể Khí Thực Chiến & Chuẩn Hóa Save Cũ

- **Hồi Thể Khí trong giao đấu (`WorldCombatCastHelper.ts`):** `syncPlayerXinfaStaminaSpec` ưu tiên đọc `assembled = m2Context?.getV3AssembledStats?.()` (vì Layer 1 `XinfaDeck` đã gộp sẵn Tâm Pháp + `battleStaminaRegenBonus` của Cửu Chuyển), chỉ dùng `explicitSpec` khi không có `assembled`.
- **Nội Thị `[C]` (`CharacterDetailColumn.vue`):** Hiển thị trực tiếp dòng **`Hồi Thể Khí / s`** (`battleStaminaRegenPerSec`).
- **Tương thích ngược Save cũ (`normalizeBodyChaptersV3State`):** Clamp an toàn `toiCotLevel (0..24)`, `meridianRanks (0..4)`, `organRanks (0..4)`, `cuuChuyenStep (0..36)`, `kimCangLevel (0..9)`, và ép toàn bộ `meridianSubNodes` cũ về `0` khi khôi phục.
- **Lục Căn (Phương Án 2):** Rèn luyện theo đường cong mềm hữu cơ `/(1 + (cur/12)^2.6)` tới trần mềm `300` (dormant `350/400`), hoàn toàn không có tường cứng cảnh giới hay mini-game riêng.
