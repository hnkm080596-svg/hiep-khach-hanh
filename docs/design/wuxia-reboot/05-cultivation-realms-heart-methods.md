# Chương #5 — Tu Luyện Cảm Ngộ, Cảnh Giới Võ Lâm & Hệ Thống 3 Tâm Pháp

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — khóa Khung UI 3 Ô Tâm Pháp)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Tài liệu & Code gốc trên `master`:** `game/docs/systems/{cultivation,realms,techniques}.md`, `src/core/realm/{realmSystem,ReleasePolicy,RealmPassiveSystem}.ts`, `src/core/combat/RealmPressure.ts`, `src/data/realms/realm.ts`, `src/data/realm/HiddenBodyRealms.ts`, `src/core/cultivation/{CultivationSystem,CultivationTick}.ts`, `src/core/technique/{HeartMethodSystem,TechniqueProgression,TechniqueSystem}.ts`

---

## 1. Tài Nguyên Gốc `Cảm Ngộ`, Chu Thiên Số Nguyên & Nhịp Cày Gốc Dài Hạn

### 1.1. Tài nguyên gốc thống nhất: `Cảm Ngộ`
- **`Tổng Cảm Ngộ`** (`totalInsightGained`, thay `totalCultivationGained`): *chỉ tăng không giảm*, làm căn cứ **xác nhận mốc Cảnh Giới** (tiêu Cảm Ngộ khả dụng không làm tụt cảnh giới).
- **`Cảm Ngộ khả dụng`** (`insightCurrent`, thay `cultivation`): đơn vị **tiền tệ** dùng để mở khóa các nút biến thể bên trong **Tâm Pháp Chiến Đấu** và **Tâm Pháp Nghề**.
- Tách bạch rõ với 2 nguồn kinh nghiệm thực chiến Online:
  - **`Kinh Nghiệm Võ Học`** (`combatExp`): nhận từ chiến đấu Online, dùng nâng cấp Level **Tâm Pháp Chiến Đấu**.
  - **`Kinh Nghiệm Nghề`** (`professionExp`): nhận từ làm nghề & chuỗi nhiệm vụ nghề Online, dùng nâng cấp tiến trình **Tâm Pháp Nghề**.

### 1.2. Quy đổi Chu Thiên số nguyên chuẩn theo trần `8 giờ/ngày` (`28,800 giây`)
Thay bỏ các mốc Chu Thiên lẻ ở thiết kế cũ, chuẩn hóa thành **số nguyên tròn khít với trần 1 ngày offline (`8 giờ`)**:

| Đơn vị Chu Thiên | Quy đổi thời gian | Số lượng tròn / 1 ngày Offline tối đa (`8 giờ`) |
|---|---|---:|
| **Tiểu Chu Thiên** | **`1 phút`** (`60 giây`) | **`480` Tiểu Chu Thiên** |
| **Đại Chu Thiên** | **`60 Tiểu Chu Thiên`** (`1 giờ = 3,600 giây`) | **`8` Đại Chu Thiên** |
| **Hoàn Mỹ Chu Thiên** | **`8 Đại Chu Thiên`** (`8 giờ = 28,800 giây`) | **`1` Hoàn Mỹ Chu Thiên** |

- Hệ thống vẫn kết toán chính xác đến từng **giây** khi đăng nhập; phần giây lẻ giữa các phiên tích lũy sang lần sau (`chuThienRemainderSeconds`), không phạt đứt chuỗi.

### 1.3. Nhịp cày gốc có chủ đích (Long-Grind Design — Giữ nguyên độ dài gốc)
Thiết kế chủ đích đòi hỏi thời gian tích lũy offline thuần túy lâu dài theo từng Đại Cảnh Giới (tính trên mức trần **`8 giờ/ngày = 1 Hoàn Mỹ Chu Thiên/ngày`**, viết lại đường cong trong `realm.ts` — lưu ý `realmSystem.ts:36` trên `master` dùng `BASE_CULTIVATION_PER_SECOND = 1`, còn comment `10 tv/s` trong `realm.ts:46,56,66,75` là stale):

| Thứ tự | Đại Cảnh Giới (Tầng 1→12) | Thời gian tích lũy gốc thuần Offline | Ghi chú vận hành |
|---:|---|---|---|
| 1 | **Hậu Thiên** *(Live)* | **`3 ngày`** *(3 Hoàn Mỹ Chu Thiên = 24h)* | Bước khởi đầu bước chân vào giang hồ. |
| 2 | **Tiên Thiên** *(Live)* | **`1 tuần` (`7 ngày`)** *(7 Hoàn Mỹ Chu Thiên = 56h)* | Định hình võ học & chọn Tâm Pháp Nghề. |
| 3 | **Tông Sư** *(Live)* | **`1 tháng` (`30 ngày`)** *(30 Hoàn Mỹ Chu Thiên = 240h)* | Mid-game dài hơi, hoàn thiện nhánh kỹ năng & kinh mạch. |
| 4 | **Đại Tông Sư** *(Live — Trần Đợt 1)* | **`1 năm` (`365 ngày`)** *(365 Hoàn Mỹ Chu Thiên = 2,920h)* | End-game đợt 1; điểm gốc luôn giữ rất lâu. |

- **Tăng tốc chủ động:** Người chơi rút ngắn quãng thời gian trên bằng **Thiên Tài Địa Bảo** và **Đồ Ăn Thức Uống** (từ 5 Nghề Ngũ Hành & khám phá thế giới — Chương #14); **mốc Cảm Ngộ gốc không được tự ý rút ngắn**.

---

## 2. Thang Đại Cảnh Giới Võ Lâm & Quy Tắc Giữ Canonical Realm ID

### 2.1. Quy tắc tương thích Code & SQL: Giữ Canonical ID, chỉ đổi tên hiển thị Tiếng Việt
- **Bắt buộc kỹ thuật:** Hàng trăm file TypeScript, `ReleasePolicy.ts:42` và hàm SQL `public._check_save_payload` (`:241,320,395-701`) đều khóa cứng canonical ID `'mortal' | 'qi_refining' | 'foundation_establishment' | 'golden_core'`. Vì vậy **GIỮ NGUYÊN internal ID** trong code/DB và **chỉ chuyển ngữ tên hiển thị** sang Võ Lâm *(cũng xử lý dứt điểm lỗi lệch tên `soul_transformation` vs `spirit_transformation` tại `WorldExplorationSystem.ts:174`)*.

| Thứ tự | Tên hiển thị Võ Lâm | Canonical ID nội bộ (Giữ nguyên) | Trạng thái (`ReleasePolicy`) | Cơ chế Cực Cảnh ẩn (Tầng 13–18 — chuyển ngữ Võ Hiệp) |
|---:|---|---|---|---|
| 1 | **Hậu Thiên** | `mortal` | **Live** | Rèn thân & tôi luyện gân cốt ngoại gia vượt giới hạn thường (thay *Cổ Thú Thử Luyện*). |
| 2 | **Tiên Thiên** | `qi_refining` | **Live** | Khai thông kỳ kinh & huyền quan sinh tử (cơ chế `Quán Thể` chủ động ở Chương #6). |
| 3 | **Tông Sư** | `foundation_establishment` | **Live** | Thử thách nghịch chuyển nội tức / cực hạn chân khí (chuyển ngữ từ *Nghịch Chu Thiên*). |
| 4 | **Đại Tông Sư** | `golden_core` | **Live (Trần Đợt 1)** | Thử thách tôi luyện Kim Cang Bất Hoại / Ngũ Khí Triều Nguyên (thay *Lưu Ly Đan Khu*). |
| 5 | **Võ Tông** | `nascent_soul` | **Dormant** | *(Tạm giữ chỗ, thiết kế khi mở trần sau Đợt 1)* |
| 6 | **Võ Vương** | `soul_transformation` | **Dormant** | *(Tạm giữ chỗ, sửa lệch `spirit_transformation` trong `WorldExplorationSystem.ts:174`)* |

### 2.2. Refactor `CultivationSystem.ts` & Luật Xác Nhận Cảnh Giới
- **Sửa xung đột kẹp trần trên `master`:** Hiện `CultivationSystem.ts:56-75` đang kẹp cứng `player.cultivation` theo ngưỡng tầng nhỏ hiện tại và `breakthrough()` (`:136`, gọi từ `App.vue:1149`) đang xóa `player.cultivation = 0`. Cần tái cấu trúc `CultivationSystem.ts` để:
  1. Không kẹp `insightCurrent` và không xóa về `0` khi lên tầng nhỏ (`1..18`).
  2. Tự động xác nhận tầng nhỏ theo `totalInsightGained` (bỏ khóa cứng 1:1 với cấp Tâm Pháp trên `master` và gỡ `cultivationOvercharge`).
  3. Tại mốc **Tầng `12`**: cho phép khiêu chiến ngay **Thí Luyện Phá Cảnh**, hoặc tiếp tục tích `totalInsightGained` qua **Tầng `13..18`** để vào **Thí Luyện Cực Cảnh** (`RealmPassiveSystem` + `HiddenLineage`).
- **Giữ lại từ `master`:** **Trần Ngũ Căn theo Đại Cảnh Giới (`StatCap.ts`)** và **Áp lực Cảnh Giới (`RealmPressure.ts`)**.

---

## 3. Kiến Trúc 3 Ô Tâm Pháp & Liên Kết Môn Phái Kim Dung (`Chương #17`)

Bỏ **ô Phụ Tu Tâm Pháp (`equippedSubTechniqueIds`)**, bỏ **khóa 1:1 với cảnh giới**, và tách `SUB_TECHNIQUE_CODEX` (`HeartMethodSystem.ts:244-268`) ra khỏi Thiên Phú (Chương #9). Nhân vật trang bị đồng thời **đúng 3 ô Tâm Pháp**:

| Ô | Loại Tâm Pháp | Nguồn nhận | Khả năng nâng cấp | Tài nguyên sử dụng | Vai trò cốt lõi |
|---|---|---|---|---|---|
| **1** | **Tâm Pháp Tu Luyện** | Môn Phái (Chương #17) / Kỳ ngộ Giang Hồ | **Bất biến** *(không thể nâng cấp hay thay đổi)* | Không tiêu tài nguyên nâng cấp | **Gốc nhân vật:** quyết định `insightPerSecond` khi Offline + cộng **Ngũ Căn** theo chu kỳ **Đại Chu Thiên**. |
| **2** | **Tâm Pháp Chiến Đấu** | Môn Phái (Chương #17) / Kỳ ngộ Giang Hồ | Có Level tổng + Cây nhánh 4 kỹ năng | `combatExp` + `insightCurrent` | **"Cái hộp" chứa bộ võ công** (1 Auto + 3 Chủ động) & các nút biến thể. |
| **3** | **Tâm Pháp Nghề** | Học từ sư phụ / địa điểm nghề đặc thù | Mở khóa cấp & bảng nút nghề | `professionExp` + `insightCurrent` | Xác định **1 Nghề Ngũ Hành duy nhất** & mở khóa kỹ năng nghề. |

### 3.1. Chi tiết Ô 1 — Tâm Pháp Tu Luyện (Bất Biến)
- Chỉ số cố định theo từng bộ Tâm Pháp (không tăng level, không cường hóa), gồm `insightPerSecond` (nguồn sinh Cảm Ngộ Offline duy nhất) và `nguCanBonusTable` theo chu kỳ **Đại Chu Thiên = 1 giờ**.
- **Bảo toàn điểm Ngũ Căn đã kết toán:** Điểm Ngũ Căn nhận xong sau mỗi Đại Chu Thiên được cộng vĩnh viễn vào đời hiện tại (dưới Trần Ngũ Căn); đổi sang Tâm Pháp Tu Luyện khác không trừ lại điểm cũ, chỉ đổi bảng tăng cho các chu kỳ sau.
- *(Ghi chú: Các bộ Tâm Pháp Trấn Phái mang nhãn `sectExclusive: true` sẽ tự động bị khóa quyền sử dụng nếu người chơi **Phản Phái** theo [Chương #17](./17-martial-sects-kim-dung.md).)*

### 3.2. Chi tiết Ô 2 — Tâm Pháp Chiến Đấu & Độ Hiếm 3 Loại Tâm Pháp
- Nâng cấp 2 tầng: tăng cấp gốc Tâm Pháp Chiến Đấu (`combatExp` + `insightCurrent`) và mở nút nhánh 4 kỹ năng bằng `insightCurrent` (hòa Cây Nút vào `HeartMethodSystem` — Chương #8 & #9).
- Thang **Độ Hiếm / Phẩm Chất (`Rarity / Power Tier`)** áp dụng thống nhất cho cả 3 ô Tâm Pháp (tốc độ/Ngũ Căn cho Tu Luyện; độ đặc dị cơ chế bộ 4 chiêu cho Chiến Đấu; perk & năng suất cho Nghề).

### 3.3. Chi tiết Ô 3 — Tâm Pháp Nghề (Đơn Nghề + Cooldown Tuần)
- Mỗi nhân vật chỉ kích hoạt **1 trong 5 Nghề Ngũ Hành** qua Ô 3; cho phép đổi sang nghề khác giữ nguyên tiến độ nghề cũ, áp dụng cooldown tuần theo `utcWeekBucket` (`TimeAuthority` — chi tiết tại Chương #14).

### 3.4. Khung UI 3 Ô Tâm Pháp (Desktop & Mobile Landscape)
Một bảng **Tâm Pháp** thống nhất dùng chung trên Desktop và Mobile Landscape, với **thanh chọn 3 Ô cố định** ở phía trên:
1. **Ô 1 — Tâm Pháp Tu Luyện (Bất biến):** Hiển thị thẻ Tâm Pháp đang mang, tốc độ `Cảm Ngộ/giây` (`insightPerSecond`), bảng `+Ngũ Căn / 1 Đại Chu Thiên (1h)`, thanh xem trước tích lũy tối đa `8 giờ` Offline, và danh sách chọn đổi nhanh các bộ đã sưu tầm.
2. **Ô 2 — Tâm Pháp Chiến Đấu (Cái Hộp):**
   - *Cột trái:* **Cây Nút** của Tâm Pháp Chiến Đấu đang mang (phân biệt màu sắc rõ ràng giữa **Node Tăng Trực Tiếp** và **Node Mở Khóa Bị Động**, kèm nút **Tẩy Điểm**).
   - *Cột phải:* `4` ô chiêu chủ động (`Auto + 3 Active`), thanh nâng cấp Level (`combatExp + insightCurrent`), và **Khay `4 + bậc cảnh giới` ô Bị Động** cho phép bấm/kéo lắp tự do từ Bể Bị Động chung.
3. **Ô 3 — Tâm Pháp Nghề (Đơn Nghề):** Hiển thị `1` trong `5` Nghề Ngũ Hành đang mang, bảng mở nút kỹ năng nghề (`professionExp + insightCurrent`), và nút **Đổi Nghề** kèm đồng hồ đếm ngược **Cooldown Tuần (`utcWeekBucket`)**.

---

## 4. Tác Động Kiến Trúc & Save Schema (`v99 → v100+`)

- Tháo gỡ khóa cứng `main_technique_locked_to_pathway` & `applyTechniquePathWayTransition` trong `HeartMethodSystem.ts:715-730`, đồng bộ chuyển trách nhiệm cô lập sang **`MartialSectKit` / `MartialSectRegistry`** tại [Chương #17](./17-martial-sects-kim-dung.md).
- Trường Save `v100+`: `insightCurrent`, `totalInsightGained`, `combatExp`, `professionExp`, `chuThienRemainderSeconds`, `equippedHeartMethods: { cultivationId, combatId, professionId }`, `combatTechniqueProgress`, `professionTechniqueProgress`, `lastProfessionSwitchWeekBucket`.
