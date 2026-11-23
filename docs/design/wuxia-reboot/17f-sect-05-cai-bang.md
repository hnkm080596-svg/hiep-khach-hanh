# Phụ Lục 17F — Đặc Tả Môn Phái #5: Cái Bang (`Hành Hỏa · Chính / Giang Hồ`)

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — **Hành Hỏa 火 · Chính Đạo / Giang Hồ Phóng Khoáng**, hoàn tất `5/5` Bộ Ngũ Hành Môn Phái Mở Màn; chốt Tâm Pháp `Hỗn Thiên Công → Thiên Long Thần Công`, 3 Hộp `Hàng Long Thập Bát · Đả Cẩu Bổng Pháp · Túy Hỏa Liên Hoa` và cơ chế `Khất Cái 1→9 Túi · Ô Y vs Tịnh Y · Hào Khí & Huyết Sát Lệnh`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Liên kết kiến trúc & nguồn:**
  - Khung hợp đồng cô lập `MartialSectModule` / Luật A13 & Vòng Tương Khắc `5` Phái Ngũ Hành: [17-martial-sects-kim-dung.md](./17-martial-sects-kim-dung.md)
  - Hồ sơ sử liệu Kim Dung (*Thiên Long Bát Bộ → Anh Hùng Xạ Điêu → Thần Điêu → Ỷ Thiên*, Mục #4): [17a-kim-dung-sects-encyclopedia.md](./17a-kim-dung-sects-encyclopedia.md)
  - Đối chiếu `4` Môn Phái Ngũ Hành còn lại (Kim · Thổ · Mộc · Thủy): [17b-sect-01-thieu-lam.md](./17b-sect-01-thieu-lam.md), [17c-sect-02-vo-dang.md](./17c-sect-02-vo-dang.md), [17d-sect-03-ngu-doc.md](./17d-sect-03-ngu-doc.md), [17e-sect-04-dao-hoa-dao.md](./17e-sect-04-dao-hoa-dao.md)
  - Giao thức 3 Tâm Pháp, Bộ 4 Chiêu 2.5D & Bể Bị Động: [Chương #5](./05-cultivation-realms-heart-methods.md), [Chương #8](./08-martial-arts-combat-heart-methods.md), [Chương #9](./09-node-tree-hanhdao-talents.md)
  - Luật Thể Lực `24h`, Không Rơi Trang Bị, 5 Nghề, Gacha & PvP Cướp Tiêu: [Chương #11](./11-enemies-dungeons-drops-stamina.md), [Chương #14](./14-professions-production-market.md), [Chương #15](./15-quests-gacha-achievements-audio.md), [Chương #16](./16-multiplayer-and-map-studio.md)

---

## 1. Hợp Đồng `identity` — Mạng Lưới Sơn Môn 2.5D & Danh Sách NPC Chuẩn Kim Dung

| Thuộc tính | Giá trị chốt (`v2.2`) | Ghi chú kiến trúc |
|---|---|---|
| **`sectId`** | `'cai_bang'` | Đăng ký duy nhất qua `MartialSectRegistry`; lõi game không nhánh cứng `if (sectId === 'cai_bang')`. |
| **`sectElement`** | **`'fire'` (`Hành Hỏa 火`)** | Mảnh ghép cuối trong **Ngũ Hành 5 Môn Phái Mở Màn**: chí dương bộc phát, thiêu đốt hào khí, xuyên Giáp Hành Kim (Hỏa khắc Kim). |
| **Tên hiển thị** | **Cái Bang** *(Thiên Hạ Đệ Nhất Bang)* | **Chính Đạo / Giang Hồ Phóng Khoáng**, trọng trung hiếu nghĩa khí, không câu nệ hình thức. |
| **Sơn môn 2.5D** | **Tổng Đà Quân Sơn / Bãi Hạnh Tử Lâm (Vô Tích) & Phân Đà mọi Thành Trấn** | Dựng bằng Map Creation Studio R2/R3 + bộ asset [6b238796](conversation://6b238796-fd6f-4979-b257-1cbd6aafb3d5). |
| **Dịch Trạm WWM** | `relay_quan_son_cai_bang` | Kết hợp mạng lưới truyền tin Phân Đà đặt trong mọi Thành Trấn an toàn; khóa bình thường khi `satKhi > 0` hoặc đang mang **`Huyết Sát Lệnh`**. |

### 1.1. Bố Cục `5` Phân Khu / Tụ Điểm 2.5D (Map Studio R2/R3)
1. **Bãi Hạnh Tử Lâm — Đấu Đài Đại Hội Cái Bang** *(An toàn / Tỷ thí)* — Nơi diễn ra khảo nghiệm thực chiến nhập bang, Đại Hội Quân Sơn đổi nhánh và các trận tỷ thí 1v1 nội bang (sàn `1 HP`, Chương #16).
2. **Tổng Đà Quân Sơn — Tụ Nghĩa Đường** *(An toàn)* — Trung tâm điều hành *Thiên Hạ Đệ Nhất Bang*, nơi trao Túi (`1 → 9` Túi), truyền thụ *Thiên Long Thần Công* và xử lý kỷ luật *Pháp Đao*.
3. **Tửu Lâu Bình Dân & Bếp Hỏa Cái Bang** *(An toàn)* — Điểm liên kết mật thiết với **Trù Sư / Tửu Sư (Nghề Hỏa)** — nơi đệ tử chuẩn bị Mỹ Tửu & Gà Nướng (*Khiếu Hóa Kê*) nạp nhanh *Hào Khí* và luyện *Túy Hào*.
4. **Phân Đà Khất Cái Thành Trấn** *(Tụ điểm rải trong mọi Thành Trấn an toàn)* — Trạm liên lạc **Tình Báo Khất Cái** thu phát tin mỏ hiếm, Boss Vùng, kẻ bị Truy Nã; đồng thời là điểm giao dịch hỗ trợ *Tịnh Y Phái*.
5. **Trận Địa Đả Cẩu** *(Đấu trường Khảo Nghiệm Riêng)* — Nơi 4 Trưởng Lão bày **`Đả Cẩu Trận`** kiểm tra đệ tử xin rời bang hợp pháp (`0` Thể Lực).

### 1.2. Hệ Thống NPC Nòng Cốt (`NpcInteractionAuthority.ts`)
- **Cửu Chỉ Thần Cái Hồng Thất Công:** Truyền nhân tối cao — truyền thụ **`Hàng Long Thập Bát`** và **`Thiên Long Thần Công`**, chấm điểm ẩm thực & hảo tửu Nghề Hỏa.
- **Bang Chủ Kiều Phong / Tiêu Phong:** Biểu tượng trung nghĩa thiên hạ — chủ trì *Đại Hội Quân Sơn*, khảo nghiệm khí phách nhập bang và dẫn đầu nhánh *Ô Y Phái*.
- **Bang Chủ Hoàng Dung:** Cầm *Đả Cẩu Bổng* xanh — quản lý **`Đả Cẩu Bổng Pháp`**, mạng lưới **Tình Báo Khất Cái** và chủ trương phát triển *Tịnh Y Phái*.
- **Trưởng Lão Lỗ Hữu Cước:** Thủ lĩnh **Ô Y Phái**, phụ trách thăng cấp Túi (`1 → 9` Túi), kiểm định *Huyết Chiến Kháng Long* và nghi lễ *Tam Đao Tam Bổng*.
- **Trưởng Lão Chấp Pháp Toàn Quán Thanh / Mã Đại Nguyên:** Quản lý *Pháp Đao*, kiểm giới phản đồ và phát lệnh **`Huyết Sát Lệnh`** khắp các Phân Đà thành trấn.

---

## 2. Hợp Đồng `entryTrial` — Nhập Bang Từ `Vô Môn Vô Phái` & Phân Nhánh `Ô Y vs Tịnh Y`

### 2.1. Điều Kiện Tiên Quyết & Chuỗi Nhập Bang (`0` Thể Lực)
- **Điều kiện:** Đang ở trạng thái **`martialSectId === null`** (*Vô Môn Vô Phái*), **`satKhi === 0`**, không có `betrayalRecord` bán đứng Cái Bang (nếu từng phản 1 phái khác phải hết cooldown & qua chất vấn nghĩa khí).
- **Chuỗi `3` bước (`0` Thể Lực):**
  1. **Bước 1 — Bát Rượu Hành Khất Tại Phân Đà:** Dùng bữa/uống chén rượu nghĩa khí cùng đệ tử Phân Đà tại Thành Trấn và hoàn thành `1` việc trượng nghĩa (diệt sơn tặc hoặc giúp thương nhân yếu thế).
  2. **Bước 2 — Đứng Vững Tại Hạnh Tử Lâm:** Vào thực chiến 2.5D chịu đòn thử lửa và đánh bật ngược lại một Trưởng Lão `6` Túi giữ đài.
  3. **Bước 3 — Chọn Nhánh `Ô Y` hoặc `Tịnh Y` & Nhận Túi Đầu Tiên:** Giao diện hiển thị **minh bạch 100% Bảng Lợi – Hại** của 2 nhánh trước khi xác nhận → nhận **`1` Túi**, nhận **`Hỗn Thiên Công`** (Ô 1) và chọn **1 trong 3 Hộp Võ Công** mở đầu (*Hàng Long Thập Bát* / *Đả Cẩu Bổng Pháp* / *Túy Hỏa Liên Hoa*); 2 hộp còn lại mở tiếp qua Điểm Cống Hiến.

### 2.2. Quy Tắc Đổi Nhánh Nội Bộ (`Ô Y ↔ Tịnh Y`)
- Khác Thiếu Lâm khóa 1 chiều, Cái Bang cho phép **xin chuyển đổi 2 chiều giữa `o_y` và `tinh_y`** tại **Đại Hội Quân Sơn** — đổi lại phải chịu **cooldown tuần dài (theo `utcWeekBucket`)** và **nộp Điểm Cống Hiến chuyển phái**.
- Khi đổi nhánh: **giữ nguyên số Túi hiện tại**, tự động điều chỉnh quyền Chợ Ký Gửi (`-2` vs `+2` ô) và cập nhật giới hạn nhánh nút tương ứng trên Cây Nút.

---

## 3. Hợp Đồng `signatureMechanic` — `Khất Cái Thiên Hạ`, `Hào Khí & Túy Hào` & Cán Cân `Ô Y vs Tịnh Y`

### 3.1. ① Mạng Lưới `Khất Cái Thiên Hạ` (`1 → 9` Túi & `Tình Báo Khất Cái` Trên VPS Shard)
- Cái Bang không ẩn cư mà lấy **mạng lưới ăn mày khắp các Thành Trấn & Quan Đạo** làm tai mắt:
  - Mỗi bậc **Túi (`1 → 9`)** mở sâu dần tầng **Tình Báo Khất Cái** trên **Dedicated VPS Shard (Chương #16)**: từ mốc **`3` Túi → `9` Túi**, đệ tử được hệ thống báo tin sớm **`30 – 60 giây`** trước toàn server về **vị trí & thời điểm sắp hồi sinh của Điểm Tài Nguyên Hiếm `Shared` (Chương #14)**, **Boss Vùng** và **tuyến đường kẻ đang mang lệnh Truy Nã** đi qua Shard!
  - Tại mọi Thành Trấn đều có **Phân Đà Khất Cái** hỗ trợ tiếp tế lương thực/rượu Nghề Hỏa và nhận ủy thác giang hồ.

### 3.2. ② `Hào Khí Phần Thiên` (`0 → 100`) & Trạng Thái `Túy Hào`
- **Tích lũy `Hào Khí` & `Túy Hào`:** Đòn đánh trực tiếp, chịu sát thương trực diện và đặc biệt là uống **Mỹ Tửu / Lương Khô (Nghề Hỏa)** sẽ nạp nhanh **`Hào Khí`** và kích hoạt **`Túy Hào`**.
- **Bùng nổ `100` Hào Khí — `Long Ngâm Bộc Hỏa`:** Khi chạm **`100` Hào Khí**, chiêu thức kế tiếp tiêu thụ hào khí phóng ra **`Long Ngâm Bộc Hỏa`** — sát thương **Hành Hỏa xuyên thẳng Giáp Ngoại Gia**, đóng vai khắc tinh tự nhiên của các build Giáp cao như **Thiếu Lâm Hành Kim** *(Hỏa khắc Kim)*.
- **Cái giá kép cực nặng:**
  1. Trong thời gian bật **`Túy Hào`**: người chơi bị **giảm `-15%` Tỷ Lệ Đỡ Đòn & Kháng Khống Chế (`AilmentResist`)** (dễ ăn đòn nặng nếu hụt bước).
  2. Bộ **`Hàng Long Thập Bát`** tiêu hao **Nội Lực lớn nhất trong cả `5` phái**: nếu xả chiêu quá tay để **cạn sạch Nội Lực (`currentMp <= 0`)**, nhân vật lập tức rơi vào trạng thái **`Kiệt Khí` (`2.5 giây` khóa không thể dùng Tuyệt Kỹ & Ngộ Kỹ)** — cực dễ bị âm công đốt Nội Lực *Bích Hải* của **Đào Hoa Đảo (Thủy khắc Hỏa)** đẩy vào cảnh chết đứng!

### 3.3. ③ Cán Cân Lợi – Hại Đối Xứng: `Ô Y Phái` (Áo Rách) vs `Tịnh Y Phái` (Áo Sạch)

| Tiêu chí so sánh | **`Ô Y Phái` (`branch: 'o_y'`)** *(Bản sắc Kiều Phong · Hồng Thất Công)* | **`Tịnh Y Phái` (`branch: 'tinh_y'`)** *(Bản sắc Hoàng Dung · Thành Thị)* |
|---|---|---|
| **Phong cách trọng tâm** | **Huyết Chiến Kháng Long · Bộc Phát Hỏa Lực · Thăng Túi Nhanh** | **Khống Chế Đả Cẩu · Tước Khí Giới · Tình Báo & Giao Thương Chợ** |
| **LỢI #1 — Võ Học & Thực Chiến** | Mở cực hạn **`Huyết Chiến Kháng Long`**: khi HP hiện tại càng thấp (`60% → 25%`), chưởng *Hàng Long Thập Bát* càng được khuếch đại **Sát Thương & Xuyên Giáp Hành Hỏa** cực đại! | Tối ưu **`Đả Cẩu Bổng Pháp` & `Túy Hỏa`**: kéo dài hiệu ứng **quét ngã / tước khóa vũ khí** và tăng bán kính đánh vòng giữ nhịp an toàn cho tổ đội. |
| **LỢI #2 — Bang Hội & Kinh Tế** | Chi phí Điểm Cống Hiến thăng **`1 → 9` Túi** thấp hơn chuẩn, lên cấp Túi & cày Danh Vọng Nghĩa Khí nhanh hơn. | Mở rộng thêm **`+2` ô treo Chợ Ký Gửi** *(nằm trong trần hợp lệ Chương #16)*, tăng độ chi tiết **Tình Báo Khất Cái** và nhận thêm thưởng từ Phân Đà thành thị. |
| **HẠI #1 — Cái Giá Kinh Tế & Thăng Cấp** | **Luật `Bất Tích Tài`:** Không trọng tiền tài vật chất → bị **giảm `-2` ô treo Chợ Ký Gửi** so với tiêu chuẩn nhân vật. | **Phí Cống Hiến & Thuế Quỹ Bang:** Bậc Trưởng Lão `7 → 9` Túi tốn **`+25%` Điểm Cống Hiến**; đồng thời trích một phần **thuế Nghĩa Khí** từ tiền thưởng ủy thác về quỹ chung Cái Bang. |
| **HẠI #2 — Cái Giá Thực Chiến** | Phải chủ động giữ máu ở ngưỡng thấp mới đạt đỉnh sát thương `Huyết Chiến Kháng Long` → rất mỏng manh, dễ bị dứt điểm khi dính `Túy Hào` (`-15%` Đỡ/Kháng) hoặc rơi vào `Kiệt Khí`. | Bị **kẹp trần thấp** phần khuếch đại sát thương theo máu mất của *Hàng Long Thập Bát* → khó dứt điểm burst một nhịp khủng khiếp như `Ô Y`. |
| **Ngoại Trang Gacha (Ch. #15)** | **Không khóa Ngoại Trang Gacha Full Model Swap.** *(Áo vá Ô Y chỉ là thưởng danh dự tùy chọn.)* | **Không khóa Ngoại Trang Gacha Full Model Swap.** *(Thanh bào Tịnh Y chỉ là thưởng danh dự tùy chọn.)* |

---

## 4. Hợp Đồng `heartMethods` — Tâm Pháp Tu Luyện (Hỏa), 3 Hộp Võ Công & Bị Động

### 4.1. Ô 1 — Tâm Pháp Tu Luyện Thuộc Phái (`Bất Biến` theo Chương #5)

| ID Nội Bộ | Tên Tâm Pháp Ô 1 | Điều kiện sử dụng | Đặc tính Ngũ Căn / Hành Hỏa |
|---|---|---|---|
| `caibang_hon_thien_cong` | **Hỗn Thiên Công** | Đệ tử Cái Bang *(Sơ nhập)* | Sinh `Cảm Ngộ` ổn định; tăng đều **Lực + Thể** mỗi Đại Chu Thiên (`1h`), rèn gân cốt dương cương thuần túy. |
| `caibang_thien_long_than_cong` | **Thiên Long Thần Công** | Đệ tử Cái Bang bậc **`6` Túi+** (`sectExclusive: true`) | Tăng mạnh **Lực + Thể + Khí** mỗi Đại Chu Thiên; mở rộng thời gian & hiệu quả **Mỹ Tửu / Mỹ Thực (Nghề Hỏa)** và rút ngắn thời gian hồi phục khỏi trạng thái **`Kiệt Khí`**. |

### 4.2. Ô 2 — Ba Hộp Tâm Pháp Chiến Đấu 2.5D (`sectExclusive: true` — Đúng Tên Đã Chốt)
Đệ tử Cái Bang mở khóa dần và **tự do đổi qua lại cả `3` Hộp ngoài giao tranh** (Chương #8):

| Đường Võ Học | ID & Tên Hộp Tâm Pháp | Executor 2.5D Tái Dụng | Bộ `4` Chiêu Chủ Động (`Auto` · `Tuyệt Kỹ` · `Thân Pháp` · `Ngộ Kỹ`) | Điểm nhấn Cây Nút & Phân Nhánh |
|---|---|---|---|---|
| **1. Đường Chưởng** *(Chí Dương Rồng Lửa)* | `caibang_hang_long_thap_bat`<br>**Hàng Long Thập Bát** | `TheTuExecutor` *(bật cờ `bodyPath`)* | • **Auto — *Kiến Long Tại Điền*:** 3 nhịp chưởng cương mãnh cự ly gần, tích nhanh **`Hào Khí`**.<br>• **Tuyệt Kỹ — *Phi Long Tại Thiên*:** Nhảy bổ đập chưởng hình nón rồng lửa xuống đất, đẩy bật & gắn **Ấn Hỏa** *(đốt Nội Lực cao)*.<br>• **Thân Pháp — *Tiềm Long Vật Dụng*:** Trầm thân lướt ngắn kháng ngắt chiêu, giảm sát thương nhận vào trong `1.2s`.<br>• **Ngộ Kỹ — *Kháng Long Hữu Hối*:** Xả chưởng rồng Hành Hỏa công lực cực đại tiêu thụ lượng lớn Nội Lực — **xuyên sâu Giáp Kim** & nổ sát thương bùng theo `% HP` đã mất (`Ô Y` phát huy tối đa). | Tăng mức khuếch đại khi HP thấp (`Ô Y`), giảm hao Nội Lực khi trúng nhiều địch và nối ngay *Long Ngâm Bộc Hỏa* ở `100 Hào Khí`. |
| **2. Đường Bổng** *(Linh Hoạt Khống Chế)* | `caibang_da_cau_bong_phap`<br>**Đả Cẩu Bổng Pháp** | `ThaiHuyenExecutor` | • **Auto — *Triền Tự Bổng Quyết*:** Quét & bám chặt thân địch với 3 nhịp gậy trúc tầm trung.<br>• **Tuyệt Kỹ — *Bán Tự Quét Ngã*:** Quét tầm thấp hất ngã kẻ địch lao tới và gây hiệu ứng **Tước / Khóa Chiêu Khí Giới (`1.5s`)**.<br>• **Thân Pháp — *Thiêu Dẫn Xuyên Trận*:** Chống bổng bật lách linh hoạt xuyên qua sườn mục tiêu.<br>• **Ngộ Kỹ — *Thiên Hạ Vô Cẩu*:** Múa bổng xoay vòng 360° tạo lốc gậy đẩy văng kẻ vây quanh & kích nổ **Ấn Hỏa** trên mục tiêu (`Tịnh Y` phát huy tối đa). | Kéo dài thời gian Tước Khí Giới, mở rộng góc quét *Thiên Hạ Vô Cẩu* và tăng khả năng phá thế áp sát trong Co-op / Hộ Tiêu. |
| **3. Đường Túy Hỏa** *(Rượu & Phản Ứng Ngũ Hành)* | `caibang_tuy_hoa_lien_hoa`<br>**Túy Hỏa Liên Hoa** | `PhapTuExecutor` *(mở khóa trọn 10 Phản Ứng Ngũ Hành)* | • **Auto — *Liên Hoa Hỏa Chưởng*:** Ra chưởng kèm tia lửa tầm trung gắn **Ấn Hỏa**, nhịp đánh linh hoạt.<br>• **Tuyệt Kỹ — *Phun Tửu Thành Hỏa*:** Phun rượu mồi lửa tạo **Vùng Hỏa Địa (`4s`)** trên sân 2.5D — liên tục mồi **10 Phản Ứng Ngũ Hành** (`Hỏa–Mộc / Hỏa–Kim`, `RealtimeReactionAdapter`) & kích **`Túy Hào`**.<br>• **Thân Pháp — *Túy Bộ Đảo Điên*:** Bước say lảo đảo né chiêu định hướng theo quỹ đạo chéo, vừa di chuyển vừa hồi chút `Hào Khí`.<br>• **Ngộ Kỹ — *Bát Tiên Phần Thiên*:** Đạp vòng xoay tung 8 luồng hỏa chưởng tỏa tròn quanh thân, thiêu rụi vùng Hỏa Địa đang mở thành sát thương diện rộng. | Kéo dài *Vùng Hỏa Địa*, tăng bội số phản ứng Tương Khắc Hành Hỏa và giảm mức trừ Đỡ Đòn của `Túy Hào`. |

### 4.3. Bể Bị Động Cái Bang (`PassiveBinding.ts` theo Passive ID + Tag)
| ID Bị Động | Tên Bị Động Cái Bang | Điều kiện mở | Tác dụng thực chiến 2.5D (`seconds`, `WorldCombatRuntime.ts`) |
|---|---|---|---|
| `cb_hang_long_liet_diem` | **Hàng Long Liệt Diễm** | Cây Nút *Hàng Long Thập Bát* | Chiêu *Hàng Long* đánh trúng mục tiêu có Giáp cao hoặc đang dính Ấn Hỏa tăng thêm Xuyên Giáp & Thiêu Đốt. |
| `cb_da_cau_bat_quyet` | **Đả Cẩu Bát Quyết** | Cây Nút *Đả Cẩu Bổng Pháp* | Tăng xác suất và thời gian khống chế/quét ngã khi đánh ngắt đòn lao vào của địch. |
| `cb_tuy_y_hao_khi` | **Túy Ý Hào Khí** | Cây Nút *Túy Hỏa Liên Hoa* | Tăng lượng `Hào Khí` tích được từ đòn đánh & Mỹ Tửu, giảm nhẹ thời gian phạt nếu rơi vào `Kiệt Khí`. |
| `cb_khieu_hoa_ke_khi` | **Khiếu Hóa Kê Khí** | Bếp Hỏa Cái Bang | Tăng hiệu quả cộng thêm & kéo dài thời lượng của Đồ Ăn / Mỹ Tửu do **Nghề Hỏa (Trù/Tửu Sư)** chế biến. |
| `cb_nguoi_an_may_tinh_bao` | **Thiên Lý Truyền Tin** | Mạng lưới Phân Đà (`4` Túi+) | Tăng tốc độ di chuyển nhẹ trên Quan Đạo khi không bị `Sát Khí`, kèm cảnh báo sớm kẻ thù mang Truy Nã gần nhất. |
| `cb_hon_thien_bat_khuat` | **Hỗn Thiên Bất Khuất** | Bậc `6` Túi+ | Khi HP tụt xuống dưới **`35%`**, tự sinh `1` lớp khiên Hộ Thể Hỏa Kình ngắn `3.0s` (`ICD 20s`) giúp `Ô Y` trụ nhịp phản kích. |

---

## 5. Hợp Đồng `ranksAndDuties` — Thang `1 → 9` Túi & Hoạt Động Giang Hồ

1. **Thang Chức Vị Theo Số Túi (`1 → 9` Túi chia `4` nhóm mốc):**
   - **`1–3` Túi — Đệ Tử Phân Đà** *(Nhập bang — mở Tình Báo sơ cấp & `Hỗn Thiên Công`)*
   - **`4–6` Túi — Chấp Sự Tứ Hải** *(Mở Hộp thứ 2–3, `Thiên Long Thần Công` & Tình Báo Mỏ Hiếm `45s` sớm)*
   - **`7–8` Túi — Đường Chủ Khất Cái** *(Mở Tình Báo Boss & Truy Nã `60s` sớm; đỉnh Cây Nút nhánh)*
   - **`9` Túi — Đại Trưởng Lão Cái Bang** *(Đỉnh cao quyền hạn Tụ Nghĩa Đường — ngoại trừ tín vật Bang Chủ NPC)*
2. **Hoạt Động Tuần & Thưởng Bang Hội:**
   - *Tuần Tra Thành Trấn*, *Thu Thập Tình Báo Khất Cái*, *Hộ Tiêu & Săn Truy Nã*: dùng **`0` Thể Lực**, tăng Nghĩa Khí + Điểm Cống Hiến thăng Túi.
   - Đấu trường luyện *Hạnh Tử Lâm* lặp lại có rương thưởng `1× / 2× / 3×` dùng **`ClaimResourcePool` (`24h`)**.
   - Tuân thủ **Chương #11 (`0 equipmentRolls`)**: **KHÔNG rơi trang bị hoàn chỉnh** — thưởng Phôi rèn, Bản Vẽ Bộ, Đá Khảm Bảo Thạch, gia vị/rượu hiếm Nghề Hỏa, Ngân Lượng, **Danh Hiệu (`PlayerTitleTypes.ts`)** và y phục `Ô Y / Tịnh Y` tùy chọn (không đụng Gacha Ngoại Trang Ch. #15).

---

## 6. Hợp Đồng `betrayalPolicy` — `Đả Cẩu Trận` Hoàn Tục vs **`Huyết Sát Lệnh`**

| Đường rời Cái Bang | Điều kiện thực hiện | Hậu quả đối với Nhân Vật & Thế Giới 2.5D |
|---|---|---|
| **1. Rời Bang Hợp Pháp** *(Trả Túi Trong Sạch)* | • `satKhi === 0`, nộp trả toàn bộ **Túi Bang** tại Tụ Nghĩa Đường.<br>• Chịu lễ **`Tam Đao Tam Bổng`** tạ ân *(kiểm tra sinh tồn)* và **phá thoát `Đả Cẩu Trận`** của `4` Trưởng Lão trong 2.5D *(chỉ cần phá vòng vây, không sát sinh huynh đệ)*. | • Trở về **`Vô Môn Vô Phái` (`martialSectId = null`)** trong sạch, **không** gắn `betrayalRecord` và không bị truy sát.<br>• Khóa quyền sử dụng toàn bộ Tâm Pháp Ô 1/Ô 2, Bị Động `sectExclusive: true` và **Tình Báo Khất Cái**; quyền Chợ Ký Gửi trở về mặc định (`+0` ô). |
| **2. `Phản Bang` — `Huyết Sát Lệnh`** *(Trưởng Lão Toàn Quán Thanh / Trần Hữu Lượng)* | • Tự bấm **Phản Phái** bỏ trốn không trả Túi & không qua *Đả Cẩu Trận*.<br>• Hoặc phạm trọng tội **Cướp Tiêu giết hại huynh đệ / bán đứng tin tình báo**. | • Xóa sạch Số Túi, Cống Hiến & **khóa vĩnh viễn** toàn bộ tài sản `sectExclusive: true` của Cái Bang.<br>• Ban **`Huyết Sát Lệnh`** toàn mạng lưới ăn mày: **tọa độ của phản đồ bị báo công khai cho đệ tử Cái Bang** và hễ bước tới **cổng bất kỳ Thành Trấn nào** đều có xác suất bị **Thân Tín / Trưởng Lão Cái Bang phục kích** trong suốt thời gian thụ án!<br>• Khắc **`betrayalRecord`** vĩnh viễn vào **Minh Ký**; khóa `relay_quan_son_cai_bang`, chịu `cooldown` & thử thách nghi kỵ khi xin vào phái mới. |

---

## 7. Hợp Đồng Dữ Liệu `validatePersistedState` & Luật Cô Lập A13 (`Save v100+`)

### 7.1. Slice Trạng Thái Riêng Trong `MartialSectState`
Chỉ lưu dữ liệu gốc sở hữu; điểm `Hào Khí`, trạng thái `Túy Hào`, `Long Ngâm Bộc Hỏa` và `Kiệt Khí` trong trận đều do `WorldCombatRuntime` giữ tạm thời khi giao tranh:

```typescript
export type CaiBangBranch = 'o_y' | 'tinh_y';

export interface CaiBangPersistedState {
  readonly sectElement: 'fire';
  readonly branch: CaiBangBranch;
  readonly pouchCount: number;                 // 1..9 Túi
  readonly lastBranchSwitchWeekBucket: number; // Cooldown tuần khi đổi Ô Y <-> Tịnh Y
  readonly martialPathMasteryFlags: {
    readonly hangLongUnlocked: boolean;        // Hàng Long Thập Bát
    readonly daCauUnlocked: boolean;           // Đả Cẩu Bổng Pháp
    readonly tuyHoaUnlocked: boolean;          // Túy Hỏa Liên Hoa
  };
  readonly bloodKillOrderActive: boolean;      // Đang mang Huyết Sát Lệnh vì Phản Bang
  readonly lawfulExitCleared: boolean;         // Đã trả Túi & phá Đả Cẩu Trận rời sạch
}
```

### 7.2. Ràng Buộc Bảo Toàn Luật tại `public._check_save_payload` (`v100+`) & `MartialSectKit`
1. **Ràng buộc Slice & Quyền Chợ Ký Gửi (SQL + Validator TypeScript):**
   - `pouchCount` bắt buộc là số nguyên nằm trong **`[1, 9]`**.
   - Độ lệch số ô Chợ Ký Gửi (`o_y: -2`, `tinh_y: +2`) phải đi qua helper chuẩn của `MarketValidator` (Chương #14 & #16) — không được vượt quá trần tối đa của hệ thống và tự động thu hồi về `0` khi rời Cái Bang *(các món đang treo sẵn ở ô vượt trần vẫn chờ hết hạn `48h` hoặc hủy, không cho treo thêm món mới vượt giới hạn)*.
   - `martialSectId !== 'cai_bang'` ⇒ chặn trang bị toàn bộ Tâm Pháp Ô 1/Ô 2 và Bị Động có `sectExclusive: 'cai_bang'`.
2. **Đường Ranh Cô Lập Luật A13:**
   - Toàn bộ định nghĩa, cây nút, phép tính `Hào Khí`, `Túy Hào`, `Kiệt Khí`, `Tình Báo Khất Cái` và `Huyết Sát Lệnh` đặt gọn trong **`src/core/sect/modules/cai-bang/`**, đăng ký qua `MartialSectRegistry`.
   - `WorldCombatRuntime.ts`, `AuthoritativeGameServer.ts`, `MarketValidator` và `NpcInteractionAuthority.ts` **CHỈ gọi qua interface chung của `MartialSectKit`** (`resolveMarketSlotDelta`, `resolveShardIntelFeed`, `resolveCombatStaminaBurnAndBurst`, `onTownGateEntered`) — **0 dòng `if (sectId === 'cai_bang')`** ngoài module.
