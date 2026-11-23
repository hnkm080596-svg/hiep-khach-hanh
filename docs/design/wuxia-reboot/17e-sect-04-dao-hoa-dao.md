# Phụ Lục 17E — Đặc Tả Môn Phái #4: Đào Hoa Đảo (`Hành Thủy · Trung Lập`)

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — **Hành Thủy 水 · Trung Lập Kỳ Môn**; chốt 3 Hộp `Bích Hải Triều Sinh · Đạn Chỉ Lan Hoa · Lạc Anh Bích Ba` và 4 bản sắc Đông Tà `Bát Quái Bát Môn · Nghịch Chuyển Ngũ Hành · Bích Hải So Thần · Bách Nghệ Nhập Đạo & Đoạn Cân Lệnh`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Liên kết kiến trúc & nguồn:**
  - Khung hợp đồng cô lập `MartialSectModule` / Luật A13 & Bảng 5 Phái Ngũ Hành: [17-martial-sects-kim-dung.md](./17-martial-sects-kim-dung.md)
  - Hồ sơ sử liệu Kim Dung (*Anh Hùng Xạ Điêu* → *Thần Điêu Hiệp Lữ*, Mục #25): [17a-kim-dung-sects-encyclopedia.md](./17a-kim-dung-sects-encyclopedia.md)
  - Đối chiếu Môn Phái #1–#3 (Kim · Thổ · Mộc): [17b-sect-01-thieu-lam.md](./17b-sect-01-thieu-lam.md), [17c-sect-02-vo-dang.md](./17c-sect-02-vo-dang.md), [17d-sect-03-ngu-doc.md](./17d-sect-03-ngu-doc.md)
  - Giao thức 3 Tâm Pháp, Bộ 4 Chiêu 2.5D & Bể Bị Động: [Chương #5](./05-cultivation-realms-heart-methods.md), [Chương #8](./08-martial-arts-combat-heart-methods.md), [Chương #9](./09-node-tree-hanhdao-talents.md)
  - Luật Thể Lực `24h`, Không Rơi Trang Bị, 5 Nghề, Gacha & PvP Cướp Tiêu: [Chương #11](./11-enemies-dungeons-drops-stamina.md), [Chương #14](./14-professions-production-market.md), [Chương #15](./15-quests-gacha-achievements-audio.md), [Chương #16](./16-multiplayer-and-map-studio.md)

---

## 1. Hợp Đồng `identity` — Sơn Môn 2.5D & Danh Sách NPC Chuẩn Kim Dung

| Thuộc tính | Giá trị chốt (`v2.2`) | Ghi chú kiến trúc |
|---|---|---|
| **`sectId`** | `'dao_hoa_dao'` | Đăng ký duy nhất qua `MartialSectRegistry`; lõi game không nhánh cứng `if (sectId === 'dao_hoa_dao')`. |
| **`sectElement`** | **`'water'` (`Hành Thủy 水`)** | Đứng vai **Thủy** trong **Ngũ Hành 5 Môn Phái Mở Màn**: biển cả, âm luật thủy triều, nhưng biến ảo *Kỳ Môn Độn Giáp* có thể nghịch chuyển sang hành khắc chế địch. |
| **Tên hiển thị** | **Đào Hoa Đảo** | **Trung Lập (Ẩn Thế Kỳ Môn — Đông Tà Hoàng Dược Sư)**, đứng ngoài lề quy củ Chính–Tà. |
| **Sơn môn 2.5D** | **Đảo Đào Hoa (Đông Hải, Chiết Giang) & Phân Đà Quy Vân Trang (Thái Hồ)** | Dựng bằng Map Creation Studio R2/R3 + bộ asset [6b238796](conversation://6b238796-fd6f-4979-b257-1cbd6aafb3d5). |
| **Dịch Trạm WWM** | `relay_dong_hai_dao_hoa` | Khóa bình thường khi `satKhi > 0` như người chơi thường; **khóa vĩnh viễn** nếu dính **`Đoạn Cân Lệnh`** (`Phản Phái`). |

### 1.1. Bố Cục `5` Phân Khu Sơn Môn 2.5D (Map Studio R2/R3)
1. **Bến Đò Đông Hải & Rừng Đào Mê Trận** *(Vùng Khảo Nghiệm)* — Rừng hoa đào xếp theo đồ hình Bát Quái di động; đi sai cửa sẽ bị mê trận đẩy quay lại bờ biển.
2. **Tích Thúy Am & Thanh Âm Đình** *(An toàn)* — Nơi ở của *Đông Tà Hoàng Dược Sư*, sân thổi tiêu thử thách tâm thần và tỷ thí 1v1 nội môn (sàn `1 HP`, Chương #16).
3. **Thư Các Cầm–Kỳ–Thi–Họa & Bách Nghệ Phường** *(An toàn)* — Trung tâm liên kết **5 Nghề Ngũ Hành**, theo dõi bậc `Bách Nghệ Nhập Đạo` và là nơi tinh chế độc quyền **`Cửu Hoa Ngọc Lộ Hoàn`** (`Bound`).
4. **Cửu Cung Kỳ Môn Đấu Đài** *(Đấu trường Khảo Nghiệm Riêng)* — Trận đồ thực chiến 2.5D (`0` Thể Lực) dùng để luyện hoán vị Bát Quái và làm cửa ải **`Cửu Cung Đào Hoa Đại Trận`** khi xin rời phái hợp pháp.
5. **Quy Vân Trang — Bờ Thái Hồ** *(An toàn)* — Phân đà ngoại đảo do *Lục Thừa Phong* quản lý: điểm giao thương trung chuyển vào Trung Nguyên và là nơi phát lệnh truy nã *Hắc Phong Song Sát* nếu đệ tử phản sư.

### 1.2. Hệ Thống NPC Nòng Cốt (`NpcInteractionAuthority.ts`)
- **Đông Tà Hoàng Dược Sư:** Đảo chủ Tích Thúy Am — chủ trì khảo nghiệm tiếng tiêu *Bích Hải*, truyền thụ *Cửu Cung Kỳ Môn* và ban **`Đoạn Cân Lệnh`** với kẻ phản đồ.
- **Hoàng Dung:** Chấm điểm khảo nghiệm thành phẩm Nghề Ngũ Hành tại *Bách Nghệ Phường* và mở khóa công thức *Cửu Hoa Ngọc Lộ Hoàn*.
- **Trang Chủ Quy Vân Trang Lục Thừa Phong:** Quản lý Ngoại Môn, truyền thụ *Bát Quái Ngũ Hành*, và điều phối truy bắt kẻ mang án *Đoạn Cân Lệnh*.
- **Phùng Mặc Phong:** Bậc thầy rèn cơ quan & Bách Nghệ — phụ trách cộng hưởng *Thiết Tượng / Bách Nghệ* và đồ phổ binh khí Đào Hoa.
- **Trình Anh:** Hướng dẫn đệ tử mới tại *Rừng Đào Mê Trận*, giải thích cơ chế *Bát Quái Bát Môn* & *Đạn Chỉ Lan Hoa*.

---

## 2. Hợp Đồng `entryTrial` — `Tam Khảo Đào Hoa` *(Trí · Âm · Bách Nghệ — `0` Thể Lực)*

Khác hoàn toàn với lối đánh thử sức của Thiếu Lâm/Võ Đang hay thử độc của Ngũ Độc, khảo nghiệm Đào Hoa Đảo kiểm tra đúng **3 phẩm chất của Đông Tà**:

- **Điều kiện tiên quyết:** Đang ở trạng thái **`martialSectId === null`** (*Vô Môn Vô Phái*), không mang `betrayalRecord` phản bội chính Đào Hoa Đảo *(không yêu cầu danh vọng Chính Đạo)*.
- **Chuỗi `Tam Khảo Đào Hoa` (`0` Thể Lực):**
  1. **Khảo 1 — Giải `Đào Hoa Mê Trận`:** Tự quan sát hoa rơi và sinh khắc trên đồ hình Bát Quái 2.5D để tìm đúng đường vào **`Sinh Môn`** tới Tích Thúy Am *(đi nhầm cửa Tử/Kinh bị đẩy về Bến Đò Đông Hải)*.
  2. **Khảo 2 — Trụ Nhịp Tiếng Tiêu `Bích Hải` (`30 Giây`):** Đứng trong phạm vi Thanh Âm Đình suốt **`30 giây`** khi Hoàng Dược Sư tấu *Bích Hải Triều Sinh Khúc* mà không để thanh `Nhiễu Tâm` chạm ngưỡng mất kiểm soát.
  3. **Khảo 3 — Dâng Thành Phẩm `Bách Nghệ`:** Tự chế tạo **`1` thành phẩm tinh xảo** từ bất kỳ nghề nào trong **5 Nghề Ngũ Hành** (Chương #14) nộp cho *Hoàng Dung / Hoàng Dược Sư* thẩm định → nhận **Đông Hải Bích Ba** (Ô 1) và chọn **1 trong 3 Hộp Tâm Pháp Chiến Đấu** mở đầu (*Bích Hải Triều Sinh* / *Đạn Chỉ Lan Hoa* / *Lạc Anh Bích Ba*); 2 hộp còn lại mở tiếp qua Điểm Cống Hiến.

---

## 3. Hợp Đồng `signatureMechanic` — Bốn Bản Sắc Độc Nhất Của Đông Tà

### 3.1. ① `Bát Quái Bát Môn` & `Nghịch Chuyển Ngũ Hành` *(Bẻ Luật Chiến Trường)*
- Khi tung chiêu đặt trận, đệ tử Đào Hoa trải **Đồ Hình Bát Quái `8` Cửa** lên mặt đất 2.5D (`8s`):
  - **Ép địch vào `Tử Môn / Kinh Môn`:** Kẻ địch đứng trong 2 cung này bị dính **`Mê Trận`** (nhiễu hướng di chuyển/khung ngắm nhẹ) và tăng **`+10%–16%`** sát thương phải nhận từ kỹ năng Đào Hoa.
  - **Đệ tử bước vào `Sinh Môn / Khai Môn`:** Sinh ra **`Ảo Ảnh Đào Hoa`** tại chỗ đứng cũ để sử dụng **`Độn Giáp Hoán Vị`** (đổi chỗ tức thời né đòn định hướng), đồng thời mở khóa tuyệt kỹ **`Nghịch Chuyển Ngũ Hành`**.
  - **`Nghịch Chuyển Ngũ Hành`:** Dù bản mệnh phái thuộc **Hành Thủy**, khi đang đứng trong `Sinh Môn / Khai Môn`, đệ tử Đào Hoa có thể **chuyển đổi Ấn Thủy của đòn kế tiếp thành đúng Hành Tương Khắc với mục tiêu** để chủ động ép nổ **Phản Ứng Tương Khắc** trong `10 Phản Ứng Ngũ Hành` (`RealtimeReactionAdapter`).

### 3.2. ② `Bích Hải Triều Sinh` — Âm Luật Đánh Thẳng Vào `Tâm Thần` & `Nội Lực` *(So Trực Tiếp `Thần`)*
- Tiếng tiêu *Bích Hải* là âm công so đấu nội hàm trực tiếp bằng chỉ số **`Thần` (`intelligence`)** trong thực chiến 2.5D:
  - Khi **Kênh Dẫn (`Channeling` `2.5s`)** *Bích Hải Khúc*, từng đợt sóng âm so `Thần` của người thổi với `Thần` + `AilmentResistRating` của đối thủ → **đốt Nội Lực đối phương**, kéo dài nhẹ thời gian hồi chiêu địch và tích thanh **`Nhiễu Tâm` (`0 → 100`)**.
  - Đầy thanh **`Nhiễu Tâm`**: kẻ địch rơi vào **`Tâm Thần Thất Thủ` (`2.0s`)** — khựng nhịp chiêu, làm **lệch cơ chế riêng của phái địch** (ví dụ xô lệch kim `Âm–Dương` Võ Đang, cắt kênh tụ lực của Boss/PvP).
  - **Cái giá hai mặt (`Channeling Risk`):** Suốt lúc thổi tiêu tốc độ di chuyển bị giảm mạnh (`-45%`); nếu đối thủ có `Thần` cao kháng sóng rồi áp sát **ngắt ngang Kênh Dẫn** bằng khống chế cứng, người thổi lập tức dính **`Âm Khí Phản Phệ` (Tự Trầm Mặc `2.0s` + mất một phần Nội Lực)**!

### 3.3. ③ `Bách Nghệ Nhập Đạo` & Công Thức `Bound` Độc Quyền **`Cửu Hoa Ngọc Lộ Hoàn`**
- Đào Hoa Đảo là **môn phái DUY NHẤT biến tiến độ Đa Nghề (Chương #14) thành sức mạnh võ học**:
  - Do Luật Đổi Tâm Pháp Nghề giữ nguyên tiến độ nghề cũ (có cooldown tuần `utcWeekBucket`), đệ tử Đào Hoa được hưởng nội tại **`Bách Nghệ Nhập Đạo`**: càng có **nhiều Nghề Ngũ Hành đạt ngưỡng bậc cao (`2 → 5` nghề)**, nhân vật càng mở khóa các mốc cộng hưởng: tăng **`+Thần` (`intelligence`)**, mở rộng **bán kính Đồ Hình Bát Quái** và giảm nhẹ nguyên liệu phụ khi tự tinh chế.
  - **Công thức độc quyền (`Bound` — khóa nhân vật, không bán trên Chợ Ký Gửi):** Tại *Bách Nghệ Phường* trên đảo, đệ tử tự phối dược liệu (Thủy) + mật hoa/lương thực (Hỏa/Mộc) tinh chế **`Cửu Hoa Ngọc Lộ Hoàn`** — dùng trong thực chiến/Lôi Đài Phá Cảnh/Boss để **hồi đồng thời HP + Nội Lực và giải ngay 1 Khống Chế / `Nhiễu Tâm`** (có cooldown dùng thuốc chuẩn để không bất tử).

### 3.4. ④ Bảng Lợi Thật – Hại Thật Khi Gia Nhập Đào Hoa Đảo (`Trung Lập`)

| Trục | **LỢI ĐỘC QUYỀN (`ĐÔNG TÀ`)** | **HẠI / CÁI GIÁ THẬT PHẢI CHỊU** |
|---|---|---|
| **Thực chiến 2.5D** | • **Đảo ngược Ngũ Hành (`Nghịch Chuyển Ngũ Hành`)**, **đốt Nội Lực & phá `Tâm Thần` đối thủ** (khắc tinh của phái đốt mana/giữ nhịp).<br>• Kiểm soát không gian 2.5D cực ảo với **Bát Quái `8` Cửa** & **Hoán Vị `Ảo Ảnh Đào Hoa`**. | • **Rủi ro nặng khi bị áp sát cắt Kênh Dẫn:** Thân mỏng; ra khỏi vùng *Bát Quái Trận* tụt mạnh uy lực; bị cắt kênh *Bích Hải Khúc* dính ngay **`Âm Khí Phản Phệ` (Tự Trầm Mặc `2s`)**.<br>• **Gặp đối thủ `Thần` cao bị kháng mạnh:** Hiệu quả đốt Nội Lực & tích `Nhiễu Tâm` giảm rõ khi đụng mục tiêu có chỉ số `Thần` / Kháng Dị Trạng vượt trội. |
| **5 Nghề & Kinh tế** | • **Môn phái duy nhất thưởng trực tiếp cho `Bách Nghệ Nhập Đạo` (luyện `2–5` Nghề)** + sở hữu **`Cửu Hoa Ngọc Lộ Hoàn` (`Bound`)** cứu nguy đa năng.<br>• **Trung Lập thanh cao:** Tự do giao thương mọi Thành Trấn (`0%` phạt Thương Hội như Ngũ Độc) và không bị giới luật ăn chay/cấm rượu. | • **Đầu tư thời gian Đa Nghề cực tốn công:** Ai chỉ cày `1` Nghề sẽ hụt hẳn các tầng cộng hưởng *Bách Nghệ Nhập Đạo* và mất một phần trần sức mạnh của Đông Tà. |
| **Chính – Tà & Rời Phái** | • Đứng ngoài trói buộc đạo đức Chính Đạo (không mất sạch nội công vì lỗi Sát Khí nhẹ như Võ Đang hay bị khóa PK như Xuất Gia Thiếu Lâm). | • **Không ăn lộc cả 2 bên:** Không có thưởng Danh Vọng Săn Truy Nã phe Chính Đạo, cũng **không** có nơi trú ẩn tên Đỏ (`relay`) như Tà Phái Ngũ Độc.<br>• **Gia pháp `Đoạn Cân Lệnh` tàn khốc:** Phản Phái dính debuff giảm tốc chạy & khóa khinh công dài hạn, bị Quy Vân Trang truy sát! |
| **Ngoại Trang Gacha (Ch. #15)** | • **Không khóa Ngoại Trang Gacha Full Model Swap.** *(Thanh Sam Đào Hoa chỉ là thưởng danh dự tùy chọn.)* | — |

---

## 4. Hợp Đồng `heartMethods` — Tâm Pháp Tu Luyện (Thủy), 3 Hộp Võ Công & Bị Động

### 4.1. Ô 1 — Tâm Pháp Tu Luyện Thuộc Phái (`Bất Biến` theo Chương #5)

| ID Nội Bộ | Tên Tâm Pháp Ô 1 | Điều kiện sử dụng | Đặc tính Ngũ Căn / Hành Thủy |
|---|---|---|---|
| `daohoa_dong_hai_bich_ba` | **Đông Hải Bích Ba** | Đệ tử Đào Hoa *(Sơ nhập)* | Sinh `Cảm Ngộ` ổn định; tăng đều **Thần + Mẫn** mỗi Đại Chu Thiên (`1h`), mở khóa cơ chế *Bát Quái Trận*. |
| `daohoa_cuu_cung_ky_mon` | **Cửu Cung Kỳ Môn** | Đệ tử Đào Hoa bậc **Đệ Tử Đông Tà+** (`sectExclusive: true`) | Tăng mạnh **Thần + Mẫn + Khí** mỗi Đại Chu Thiên, mở tối đa các mốc cộng hưởng của **`Bách Nghệ Nhập Đạo`** (`2 → 5` Nghề). |

### 4.2. Ô 2 — Ba Hộp Tâm Pháp Chiến Đấu 2.5D (`sectExclusive: true` — Tên Gọn 4 Chữ)
Đệ tử Đào Hoa mở khóa dần và **tự do đổi qua lại cả `3` Hộp ngoài giao tranh** (Chương #8):

| Đường Võ Học | ID & Tên Hộp Tâm Pháp | Executor 2.5D Tái Dụng | Bộ `4` Chiêu Chủ Động (`Auto` · `Tuyệt Kỹ` · `Thân Pháp` · `Ngộ Kỹ`) | Điểm nhấn Cây Nút (Chương #9) |
|---|---|---|---|---|
| **1. Đường Tiêu – Trận** *(Âm Luật & Độn Giáp)* | `daohoa_bich_hai_trieu_sinh`<br>**Bích Hải Triều Sinh** | `PhapTuExecutor` *(mở khóa trọn 10 Phản Ứng Ngũ Hành)* | • **Auto — *Ngọc Tiêu Điểm Khí*:** Thổi tiêu bắn sóng âm mảnh tầm trung–xa, tích **`Nhiễu Tâm`** & gắn **Ấn Thủy**.<br>• **Tuyệt Kỹ — *Bích Hải Khúc*:** **Kênh dẫn `2.5s`** so trực tiếp `Thần` đốt Nội Lực địch & đẩy nhanh **`Tâm Thần Thất Thủ` (`2s`)** *(bị cắt kênh dính `Âm Khí Phản Phệ`)*.<br>• **Thân Pháp — *Lạc Hoa Độn Ảnh*:** Tàng hình trong màn hoa đào `0.4s`, để lại **`Ảo Ảnh Đào Hoa`** tại vị trí cũ.<br>• **Ngộ Kỹ — *Cửu Cung Kỳ Môn*:** Trải đồ hình **Bát Quái `8` Cửa** `8s`: đẩy địch vào `Tử/Kinh Môn` chịu *Mê Trận*, bản thân đứng `Sinh/Khai Môn` bật **`Nghịch Chuyển Ngũ Hành`**. | Tăng tốc độ tích `Nhiễu Tâm`, mở rộng bán kính *Bát Quái 8 Cửa* và rút ngắn thời gian giảm tốc khi kênh *Bích Hải Khúc*. |
| **2. Đường Chỉ – Ám Khí** *(Đạn Chỉ & Điểm Huyệt)* | `daohoa_dan_chi_lan_hoa`<br>**Đạn Chỉ Lan Hoa** | `KiemTuExecutor` *(không phi kiếm)* | • **Auto — *Lan Hoa Phất Huyệt*:** Đòn chỉ nhanh gắn dấu **`Huyệt Đạo`** giảm tốc đánh & tốc hồi Nội Lực mục tiêu.<br>• **Tuyệt Kỹ — *Đạn Chỉ Xuyên Vân*:** Tụ `0.6s` búng ngọc tầm xa xuyên Giáp chí mạng & **cắt chiêu tụ lực**, nổ thêm sát thương lên mục tiêu đang mang dấu `Huyệt Đạo` hoặc đứng trong `Tử Môn`.<br>• **Thân Pháp — *Độn Giáp Hoán Vị*:** **Hoán đổi vị trí tức thời** với *Ảo Ảnh Đào Hoa* (hoặc Cửa Sinh gần nhất) để lừa chiêu áp sát.<br>• **Ngộ Kỹ — *Mãn Thiên Tinh Đẩu*:** Búng `5` phát Đạn Chỉ nảy qua các mục tiêu mang dấu `Huyệt Đạo`, kết thúc bằng **Khóa Huyệt `1.5s`**. | Tăng số mục tiêu nảy của *Mãn Thiên Tinh Đẩu*, giảm thời gian tụ *Đạn Chỉ Xuyên Vân* và chuyển dấu `Huyệt Đạo` kèm **Ấn Thủy**. |
| **3. Đường Kiếm – Chưởng** *(Ngọc Tiêu Kiếm & Lạc Anh)* | `daohoa_lac_anh_bich_ba`<br>**Lạc Anh Bích Ba** | `ThaiHuyenExecutor` | • **Auto — *Lạc Anh Phất Liễu*:** 3 nhịp kiếm–chưởng hoa đào 180°, để lại các điểm **`Hoa Ảnh`** trên mặt sân.<br>• **Tuyệt Kỹ — *Tảo Diệp Liên Hoàn*:** Quét cước liên hoàn **đá hất địch thẳng vào `Tử Môn`** của đồ hình Bát Quái.<br>• **Thân Pháp — *Đạp Ba Lăng Hư*:** Lướt xuyên qua mục tiêu kích nổ toàn bộ điểm **`Hoa Ảnh`** dọc đường lướt thành sát thương Hành Thủy.<br>• **Ngộ Kỹ — *Ngọc Tiêu Lạc Anh*:** Rút kiếm trong ống tiêu múa vòng lốc hoa đào gạt đạn đạo thường & xả sóng kiếm xuyên Giáp. | Cộng thêm lực đẩy của *Tảo Diệp Liên Hoàn*, tăng số lượng *Hoa Ảnh* tối đa và nối mượt với `Cửu Cung Kỳ Môn`. |

### 4.3. Bể Bị Động Đào Hoa Đảo (`PassiveBinding.ts` theo Passive ID + Tag)
| ID Bị Động | Tên Bị Động Đào Hoa | Điều kiện mở | Tác dụng thực chiến 2.5D (`seconds`, `WorldCombatRuntime.ts`) |
|---|---|---|---|
| `dh_ky_mon_bat_quai` | **Kỳ Môn Bát Quái** | Cây Nút *Bích Hải Triều Sinh* | Tăng hiệu ứng làm lệch/chậm của `Tử Môn` & tăng thời gian tồn tại đồ hình Bát Quái thêm `2s`. |
| `dh_bich_hai_am_luat` | **Bích Hải Âm Luật** | Thanh Âm Đình | Tăng lượng Nội Lực đốt được trong lúc kênh *Bích Hải Khúc* và giảm nhẹ penalty nếu lỡ dính `Âm Khí Phản Phệ`. |
| `dh_lan_hoa_diem_huyet` | **Lan Hoa Điểm Huyệt** | Cây Nút *Đạn Chỉ Lan Hoa* | Đòn đánh có dấu `Huyệt Đạo` làm giảm hiệu quả Hồi Nội Lực của mục tiêu và tăng ST Bạo của *Đạn Chỉ Xuyên Vân*. |
| `dh_bach_nghe_thong_thien` | **Bách Nghệ Thông Thiên** | Bách Nghệ Phường | Khuếch đại phần thưởng `Thần` (`intelligence`) từ số Nghề đạt bậc cao trong **`Bách Nghệ Nhập Đạo`**. |
| `dh_ao_anh_dao_hoa` | **Ảo Ảnh Đào Hoa** | Cây Nút *Lạc Anh Bích Ba* | Khi kích nổ hoặc hoán vị với `Ảo Ảnh / Hoa Ảnh`, nhận lớp hộ thuẫn Thủy nhẹ trong `2.5s`. |
| `dh_nghich_chuyen_ngu_hanh` | **Nghịch Chuyển Ngũ Hành** | Bậc Đệ Tử Đông Tà+ | Tăng sát thương cộng thêm khi kích nổ thành công **Phản Ứng Tương Khắc** từ hiệu ứng chuyển Ấn trong `Sinh Môn`. |

---

## 5. Hợp Đồng `ranksAndDuties` — Chức Vị Tích Thúy Am & Bách Nghệ Phường

1. **Thang Chức Vị Thống Nhất (`4` bậc):**
   - **Khách Thanh Đảo** *(Nhập môn)* → **Ngoại Môn Quy Vân** *(Mở Quy Vân Trang & nâng bậc Bị Động)* → **Đệ Tử Đông Tà** *(Mở *Cửu Cung Kỳ Môn* & công thức `Cửu Hoa Ngọc Lộ Hoàn`)* → **Chân Truyền Bát Quái** *(Mở tối đa `Bách Nghệ Nhập Đạo` & full đồ phổ).*
2. **Hoạt Động Tuần & Thưởng Đảo Đào Hoa:**
   - *Duy Tu Trận Đồ Bát Quái*, *Nộp Phẩm Bách Nghệ* & *Diễn Tấu Âm Luật*: dùng **`0` Thể Lực**, nhận Điểm Cống Hiến Sơn Môn + vật tư tinh chế `Cửu Hoa Ngọc Lộ Hoàn`.
   - Đấu trường *Cửu Cung Kỳ Môn Đấu Đài* lặp lại có rương thưởng `1× / 2× / 3×` dùng **`ClaimResourcePool` (`24h`)**.
   - Tuân thủ **Chương #11 (`0 equipmentRolls`)**: **KHÔNG rơi trang bị hoàn chỉnh** — thưởng Phôi rèn cơ quan, Bản Vẽ Bộ, Đá Khảm Bảo Thạch, Thảo Dược hiếm, Ngân Lượng, **Danh Hiệu (`PlayerTitleTypes.ts`)** và Thanh Sam Đông Tà tùy chọn (không đụng Gacha Ngoại Trang Ch. #15).

---

## 6. Hợp Đồng `betrayalPolicy` — Tự Giải Đại Trận vs Án **`Đoạn Cân Lệnh`**

| Đường rời Đào Hoa Đảo | Điều kiện thực hiện | Hậu quả đối với Nhân Vật & Thế Giới 2.5D |
|---|---|---|
| **1. Rời Phái Hợp Pháp** *(Giải Trận Hoàn Tục)* | • Giao nộp lại toàn bộ Đồ Phổ Kỳ Môn cho *Hoàng Dược Sư / Lục Thừa Phong*.<br>• Bước vào Đấu Đài tự mình giải & thoát thành công **`Cửu Cung Đào Hoa Đại Trận`** *(bằng khả năng đọc Bát Quái, không phá bạo lực)*. | • Trở về **`Vô Môn Vô Phái` (`martialSectId = null`)** trong sạch *(như mạch Lục Thừa Phong vẫn giữ ân tình)*, **không** dính `Đoạn Cân Lệnh`.<br>• Khóa quyền sử dụng bộ Tâm Pháp Ô 1/Ô 2, Bị Động `sectExclusive: true` và công thức tinh chế *Cửu Hoa Ngọc Lộ Hoàn* mới. |
| **2. `Phản Phái` — `Đoạn Cân Lệnh`** *(Án Hắc Phong Song Sát)* | • Tự bấm **Phản Phái** bỏ trốn hoặc đánh cắp bí kíp trốn khỏi đảo không qua *Cửu Cung Đại Trận*. | • Xóa sạch Chức Vị, Cống Hiến & **khóa vĩnh viễn** toàn bộ tài sản `sectExclusive: true` của Đào Hoa Đảo.<br>• Chịu **`Đoạn Cân Lệnh`**: dính debuff dài hạn **`Gân Mạch Tổn Thương`** *(giảm tốc di chuyển & khóa/giảm mạnh Thân Pháp Khinh Công trong thời gian chịu án hoặc cho tới khi giải trừ qua kỳ ngộ chuộc lỗi)*.<br>• Khắc **`betrayalRecord`** vĩnh viễn vào **Minh Ký**; cấm vĩnh viễn Dịch Trạm `relay_dong_hai_dao_hoa`; bị đệ tử Quy Vân Trang truy sát và chịu `cooldown` khi xin vào phái mới. |

---

## 7. Hợp Đồng Dữ Liệu `validatePersistedState` & Luật Cô Lập A13 (`Save v100+`)

### 7.1. Slice Trạng Thái Riêng Trong `MartialSectState`
Chỉ lưu dữ liệu gốc sở hữu; trạng thái `Bát Quái 8 Cửa` trên mặt sân, điểm `Hoa Ảnh`, `Nhiễu Tâm` và chuyển Ấn tạm thời đều nằm trong phiên thực chiến tại `WorldCombatRuntime`:

```typescript
export interface DaoHoaDaoPersistedState {
  readonly sectElement: 'water';
  readonly masteredProfessionCount: number;    // Đồng bộ từ WuXingProfessionSystem (0..5)
  readonly jiuHuaPillsBoundCount: number;      // Số Cửu Hoa Ngọc Lộ Hoàn khóa nhân vật (Bound)
  readonly martialPathMasteryFlags: {
    readonly tieuTranUnlocked: boolean;        // Bích Hải Triều Sinh
    readonly chiAmKhiUnlocked: boolean;        // Đạn Chỉ Lan Hoa
    readonly kiemChuongUnlocked: boolean;      // Lạc Anh Bích Ba
  };
  readonly doanCanLenhActive: boolean;         // Phản Phái dính án Đoạn Cân Lệnh chưa hóa giải
  readonly lawfulExitCleared: boolean;         // Đã tự giải Cửu Cung Đào Hoa Đại Trận để rời sạch
}
```

### 7.2. Ràng Buộc Bảo Toàn Luật tại `public._check_save_payload` (`v100+`) & `MartialSectKit`
1. **Ràng buộc Slice & Kinh Tế (SQL + Validator TypeScript):**
   - `masteredProfessionCount` phải khớp với số nghề đạt ngưỡng từ `WuXingProfessionSystem` trong cùng payload (`<= 5`), không được tự ghi khống để ăn `Bách Nghệ Nhập Đạo`.
   - `Cửu Hoa Ngọc Lộ Hoàn` (`jiuHuaPillsBoundCount` / item ID tương ứng) mang cờ **`marketTradable = false` (`Bound`)** — validator Chợ Ký Gửi (Chương #14/#16) chặn tuyệt đối việc treo bán.
   - `martialSectId !== 'dao_hoa_dao'` ⇒ chặn trang bị toàn bộ Tâm Pháp Ô 1/Ô 2 và Bị Động có `sectExclusive: 'dao_hoa_dao'`.
2. **Đường Ranh Cô Lập Luật A13:**
   - Toàn bộ định nghĩa, cây nút, phép tính `Bát Quái Bát Môn`, so `Thần` kênh *Bích Hải*, `Bách Nghệ Nhập Đạo` và *Đoạn Cân Lệnh* đặt gọn trong **`src/core/sect/modules/dao-hoa-dao/`**, đăng ký qua `MartialSectRegistry`.
   - `WorldCombatRuntime.ts`, `RealtimeReactionAdapter.ts`, `WuXingProfessionSystem` và `MarketValidator` chỉ giao tiếp qua interface chung của `MartialSectKit` (`resolveDynamicElementOverride`, `resolveChannelingOpposedStatCheck`, `onProfessionProgressUpdated`) — **0 dòng `if (sectId === 'dao_hoa_dao')`** ngoài module.
