# Chương #6 — Luyện Thể 4 Chương, Kỳ Kinh Bát Mạch & Rèn Luyện Ngũ Căn

- **Trạng thái:** ✅ Đã chốt — `v2.1 — Code-Aligned` (`2026-11-21`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Tài liệu & Code gốc trên `master`:** `game/docs/systems/{body-refinement,meridians,training-ngu-can}.md`, `src/core/realm/body/*`, `src/core/realm/hidden/{AncientBeastTrial,QuanTheDiversion,NghichChuTian,LuuLyDanKhu}.ts`, `src/core/stats/StatCap.ts`, `src/core/training/{NguCanTrainingSystem,PhysicalTrainingGames,MentalTrainingGames,TrainingTypes}.ts`, `src/data/realm/Meridians.ts`, `src/stores/player.ts`, `src/components/scenes/character/CharacterSurface.vue`

---

## 1. Giữ Nguyên 4 Chương Luyện Thể & Đối Chiếu Đúng Code `Meridians.ts`

Tiếp tục vận hành **4 Chương Luyện Thể (`BodyProgressionSystem`)** khớp 1:1 với 4 Đại Cảnh Giới Live, đổi tên Chương 3 để **không trùng với đơn vị thời gian `Chu Thiên`** ở Chương #1 & #5:

| Chương | Đại cảnh giới mới | Canonical ID & Lớp (`master`) | Tiến trình Thường (Tầng 1–12) — Theo Code Thật | Cực Cảnh Thân Thể Ẩn (Tầng 13–18) |
|---:|---|---|---|---|
| **1. Tôi Cốt Rèn Thân** | **Hậu Thiên** | `mortal` (`BodyRefinementChapter`) | 6 tầng Tôi Thể (*Bì → Nhục → Cân → Cốt → Tủy → Hoán Huyết*). | Thử luyện Ngoại Gia / Bách Chiến Mộc Nhân *(chuyển ngữ từ `AncientBeastTrial`)*. |
| **2. Kỳ Kinh Bát Mạch** | **Tiên Thiên** | `qi_refining` (`MeridianChapter`) | **Đúng code `Meridians.ts:44-51`:** 8 mạch mở dần tại mốc **`requiredRealmLevel: 1, 2, 4, 5, 7, 8, 10, 12`** *(mạch thứ 9 cũ đã bị xóa trên `master` ở `Meridians.ts:5-8`)*. | **Cơ chế `Quán Thể` (`QuanTheDiversion.ts`) — nâng cấp thành Công tắc chủ động**. |
| **3. Cửu Chuyển Chân Khí** | **Tông Sư** | `foundation_establishment` (`ZhouTianChapter`) | `36` bước đả thông nội tức (`3` bước/tầng ở Tầng 12). | *Nghịch Chuyển Chân Khí* (`NghichChuTian` ở Tầng 13–18, mở biến thể nội tại Cực Cảnh). |
| **4. Ngũ Khí Quy Tạng** | **Đại Tông Sư** | `golden_core` (`TrieuDanChapter`) | `5 Tạng × 3 Cảnh = 15/15` ở Tầng 12. | *Kim Cang Bất Hoại Thể* (`0/9`, chuyển ngữ từ `LuuLyDanKhu`, thưởng mở trần Ngũ Căn). |

- **Lưu ý vật liệu Khai Mạch (`MeridianChapter.ts:202` + `Meridians.ts:18-19`):** Code `master` hiện đã chuyển từ đan dược sang tiêu hao `TINH_HOA_BAO_THE_MATERIAL_ID` (`tinh_hoa_bao_the`) trong `materialBag`. Khi dựng bộ 5 Nghề Ngũ Hành (Chương #14), chuẩn hóa nguồn cung vật phẩm Luyện Thể / Khai Mạch (*Thông Mạch Đan* / *Tinh Hoa Bảo Thể*) từ **Nghề Thủy — Y Sư** và **Phó Bản Huyết Trì Luyện Cốt** (Chương #11).

---

## 2. Thang Trần Ngũ Căn Nhân ×10 & Sửa Lỗi Cắt Số Thập Phân Trên `master`

### 2.1. Công thức Trần Ngũ Căn mới (`StatCap.ts`)
Thay bảng thủ công `10 / 30 / 100 / 200` trong `StatCap.ts:17-39` bằng quy luật mỗi Đại Cảnh Giới kế tiếp có trần cơ bản **gấp `10` lần** Đại Cảnh Giới trước (`baseCap = 10 × 10^realmIndex`, khởi điểm mỗi Ngũ Căn = `1`):

| Đại Cảnh Giới | `realmIndex` | Trần Ngũ Căn cơ bản | Ghi chú |
|---|---:|---:|---|
| **Hậu Thiên** *(Live)* | `0` | **`10`** | Khởi điểm giang hồ. |
| **Tiên Thiên** *(Live)* | `1` | **`100`** | Mở rộng ×10 cho Tâm Pháp Tu Luyện + Minigame + Đan dược. |
| **Tông Sư** *(Live)* | `2` | **`1,000`** | Phục vụ nhịp 1 tháng & rèn luyện chuyên sâu. |
| **Đại Tông Sư** *(Live — Trần Đợt 1)* | `3` | **`10,000`** | Phục vụ lộ trình 1 năm & tài nguyên cao cấp. |
| *Võ Tông / Võ Vương* *(Sau)* | `4` / `5` | `100,000` / `1,000,000` | Tiếp tục giữ quy luật ×10 khi mở trần sau. |

### 2.2. Dọn bỏ nhánh `shatteredThroughTurn` & giữ `+10%` Trần Ngũ Căn từ Cực Cảnh Thân Thể Ẩn (`StatCap.ts:65-76`)
- Vì đã **bỏ hoàn toàn Vẫn Đạo / Trọng Tu / Tán Công** (Chương #7), cần gỡ bỏ nhánh `shatteredThroughTurn` (và điều kiện `player.realmId === 'foundation_establishment'`) khỏi `StatCap.ts:68-76`.
- Tiếp tục giữ phần thưởng **`+10%` Trần Ngũ Căn (`HIDDEN_BODY_CAP_BONUS_PER_REALM = 0.1`)** cho mỗi **Cực Cảnh Thân Thể Ẩn** hoàn thành ở 4 Chương Luyện Thể, áp dụng xuyên suốt tới Đại Tông Sư qua `getEffectiveMainStatCap()`.

### 2.3. Tích lũy & Hiển thị đúng số thập phân (Định vị đúng lỗi trên `master`)
- **Audit chính xác vị trí cắt số thập phân trên `master`:** `validatePlayerCoreSaveShape.ts:533` **đã chấp nhận** `isFiniteNumber(statValue)` rồi; kẻ ngầm giết số thập phân thật sự là:
  1. **`game/src/stores/player.ts:577`:** biểu thức `(!(MAIN_STAT_KEYS as readonly string[]).includes(key) || Number.isInteger(value))` đang **lặng lẽ ném bỏ mọi giá trị `baseStats` không nguyên về `1`** khi khôi phục save!
  2. **`game/src/components/scenes/character/CharacterSurface.vue:269`:** ép `Math.floor((player.baseStats[key] ?? 1) - 1)` khi hiển thị UI.
  3. **`game/src/core/stats/StatCap.ts:73`:** `Math.floor` ở phép tính trần tổng.
- **Quyết định v2:** Gỡ bỏ check `Number.isInteger` ở `stores/player.ts:577` và `Math.floor` ở UI `CharacterSurface.vue:269`; làm tròn sạch 2 chữ số thập phân (`Math.round(v * 100) / 100`) và hiển thị chính xác (ví dụ `12.4`, `105.75`) để phản ánh đúng Ngũ Căn lẻ sau mỗi **Đại Chu Thiên**.

---

## 3. Nâng Cấp `Quán Thể` (`QuanTheDiversion.ts`) & Minigame Ngũ Căn Tốn Thể Lực

### 3.1. Sửa cơ chế `Quán Thể` (`QuanTheDiversion.ts:50`) — Chốt Phương Án Chủ Động Bật/Tắt
- **Bất cập trên `master`:** `QuanTheDiversion.ts:50` đặt `QUAN_THE_REQUIRED_CULTIVATION = 50_000` và `CultivationSystem.ts:52` hút cưỡng bức **`100%`** lượng Cảm Ngộ vào `quanTheProgress` ngay sau khi thông 8/8 Kỳ Kinh Bát Mạch. Trên thang **Tiên Thiên 7 ngày (`56h = 201,600s` ở mức `1/s`)**, mức `50,000` đóng băng cả tiến trình lên tầng lẫn ví tiền `insightCurrent` suốt **~25% toàn cảnh giới (~1.7 ngày)** mà người chơi không tắt được!
- **Thiết kế mới đã chốt (`2026-11-21`):**
  1. Chuyển `Quán Thể` thành **công tắc Chủ động Bật / Tắt** (UI rõ ràng, tắt mặc định hoặc bật theo ý người chơi).
  2. Khi **BẬT**, `Quán Thể` chỉ trích một tỷ lệ nhẹ **`30–50%`** dòng `Cảm Ngộ` nhận được để bồi `quanTheProgress` (mục tiêu tổng khối lượng chuẩn khoảng `~20%` tổng Cảm Ngộ chặng Tiên Thiên ≈ `1.5 ngày` Chu Thiên, có thể hiệu chỉnh cân đối theo tốc độ 100% mới).
  3. **Tuyệt đối không chặn** phần `totalInsightGained` còn lại nếu người chơi tắt công tắc — không bao giờ làm đứng hình cả chặng Tiên Thiên ngoài ý muốn.

### 3.2. Minigame Rèn Luyện Ngũ Căn (`NguCanTrainingSystem.ts:93`) — Theo Luật Thể Lực WWM
- **Giữ nguyên 5 minigame Thân & Tâm (`PhysicalTrainingGames.ts`, `MentalTrainingGames.ts`):** Giữ giới hạn thắng ngày (`TRAINING_DAILY_SUCCESSES = 5`, theo `utcDayBucket`).
- **Thích ứng thang `×10` & Luật Thể Lực WWM:**
  - `NguCanTrainingSystem.ts:93` hiện chỉ cộng `+1` phẳng mỗi lần thắng (`player.baseStats[game.kind]++`) và **không trừ Thể Lực**.
  - **Cập nhật v2:** Lượng Ngũ Căn thưởng từ minigame scale tương xứng theo Đại Cảnh Giới (`10 → 100 → 1,000 → 10,000`), và kết nối trực tiếp `ClaimResourcePool.ts`: **chỉ trừ Thể Lực khi kết quả trả về trạng thái `'awarded'`**, tuyệt đối không trừ ở `'practice' | 'capped' | 'failed' | 'expired'`.
- *(Xem định hướng cân bằng dẫn xuất chỉ số từ Ngũ Căn 10k sang thực chiến 2.5D tại [Chương #10](./10-combat-pipeline-stats-elements.md).)*
