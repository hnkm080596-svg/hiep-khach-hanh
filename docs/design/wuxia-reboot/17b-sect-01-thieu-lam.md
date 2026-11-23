# Phụ Lục 17B — Đặc Tả Môn Phái #1: Thiếu Lâm Tự (`Hành Kim · Chính Đạo` · `Vertical Slice Mẫu`)

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — **Hành Kim 金 · Chính Đạo**; chốt 3 đường Quyền/Côn/Đao `La Hán Bàn Nhược · Vi Đà Phục Ma · Nhiên Mộc Từ Bi` và cán cân Lợi–Hại đối xứng `Xuất Gia vs Tục Gia`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Liên kết kiến trúc & nguồn:**
  - Khung hợp đồng cô lập `MartialSectModule` / Luật A13: [17-martial-sects-kim-dung.md](./17-martial-sects-kim-dung.md)
  - Hồ sơ sử liệu Kim Dung (Mục #3 — Bắc Tống → Nguyên mạt Minh sơ): [17a-kim-dung-sects-encyclopedia.md](./17a-kim-dung-sects-encyclopedia.md)
  - Giao thức 3 Tâm Pháp, Bộ 4 Chiêu 2.5D & Bể Bị Động: [Chương #5](./05-cultivation-realms-heart-methods.md), [Chương #8](./08-martial-arts-combat-heart-methods.md), [Chương #9](./09-node-tree-hanhdao-talents.md)
  - Luật Thể Lực `24h`, Không Rơi Trang Bị, 5 Nghề, Gacha & PvP Cướp Tiêu: [Chương #11](./11-enemies-dungeons-drops-stamina.md), [Chương #14](./14-professions-production-market.md), [Chương #15](./15-quests-gacha-achievements-audio.md), [Chương #16](./16-multiplayer-and-map-studio.md)

---

## 1. Hợp Đồng `identity` — Sơn Môn 2.5D & Danh Sách NPC Chuẩn Kim Dung

| Thuộc tính | Giá trị chốt (`v2.2`) | Ghi chú kiến trúc |
|---|---|---|
| **`sectId`** | `'thieu_lam'` | Đăng ký duy nhất qua `MartialSectRegistry`; lõi game không nhánh cứng `if (sectId === 'thieu_lam')`. |
| **`sectElement`** | **`'metal'` (`Hành Kim 金`)** | Đứng vai **Kim** trong **Ngũ Hành 5 Môn Phái Mở Màn**: cương mãnh, Kim Chung Bất Hoại, binh khí rèn thân. |
| **Tên hiển thị** | **Thiếu Lâm Tự (Thiếu Lâm Phái)** | Chính đạo **Thái Sơn Bắc Đẩu**, đề cao Thiền–Võ nhất như. |
| **Sơn môn 2.5D** | **Núi Tung Sơn — Thiếu Thất Sơn (Hà Nam)** | Dựng bằng Map Creation Studio R2/R3 + bộ asset [6b238796](conversation://6b238796-fd6f-4979-b257-1cbd6aafb3d5). |
| **Dịch Trạm WWM** | `relay_tung_son_thieu_lam` | Đặt ngoài Sơn Môn; **bị khóa Fast Travel** nếu người chơi dính `Sát Khí > 0` (Chương #16) hoặc đang mang án `Phản Đồ` Thiếu Lâm. |

### 1.1. Bố Cục `5` Phân Khu Sơn Môn 2.5D (Map Studio R2/R3)
1. **Sơn Môn & Tri Khách Đường** *(An toàn)* — Cửa vào núi Tung Sơn, tiếp đón Tán Tu làm chuỗi khảo nghiệm nhập môn và xử lý thủ tục từ sư hợp pháp.
2. **Đại Hùng Bảo Điện & Diễn Võ Trường** *(An toàn)* — Nơi Phương Trượng truyền lễ Quy Y / Nhập Môn, tổ chức tảo khóa tụng kinh (giảm Lệ Khí), và sân tỷ thí 1v1 nội môn (sàn `1 HP`, Chương #16).
3. **Tàng Kinh Các (`2` Tầng: Tầng Hạ & Tầng Thượng)** *(An toàn)* — Kho lưu giữ *Thiếu Lâm 72 Tuyệt Kỹ*. **Tầng Hạ** mở cho cả hai nhánh; **Tầng Thượng** khóa độc quyền cho `Xuất Gia`.
4. **Đạt Ma Đường · La Hán Đường · Giới Luật Viện** *(An toàn)* — Địa điểm nhận Tâm Pháp Ô 1/Ô 2, đổi Bị Động theo đường Quyền/Côn/Đao, và **Diện Bích Sám Hối** khi tăng `Sát Khí`.
5. **La Hán Mộc Nhân Hạng & Thập Bát Đồng Nhân Hạng** *(Đấu trường Khảo Nghiệm Riêng)* — Cửa ải thực chiến 2.5D (`0` Thể Lực) kiểm định tư chất lên bậc hoặc làm điều kiện **rời phái hợp pháp không dính Phản Phái**.

### 1.2. Hệ Thống NPC Nòng Cốt (`NpcInteractionAuthority.ts`)
- **Phương Trượng Huyền Từ:** Tiếp nhận đệ tử mới, chủ trì lễ phân nhánh *Xuất Gia / Tục Gia*, lễ *Quy Y chuyển nhánh (1 chiều)* và thu hồi Tín Vật khi hoàn tục hợp pháp.
- **Thủ Tọa Đạt Ma Đường Huyền Khổ:** Truyền thụ 3 Hộp Tâm Pháp Chiến Đấu và *Dịch Cân Kinh* (`Xuất Gia`), kiểm định tiến độ nâng tầng nội công.
- **Thủ Tọa La Hán Đường Không Tính / Khổ Tuệ:** Quản lý đệ tử Ngoại Viện (`Tục Gia`), truyền thụ *Kim Cang Phá Trận Công* và phụ trách bài luyện Mộc Nhân Hạng.
- **Thủ Tọa Giới Luật Viện Huyền Tịch:** Giám sát Ngũ Giới, áp án phạt khi đệ tử dính `Sát Khí`, thực thi trục xuất `Phản Phái` và dẫn đội Hộ Pháp truy sát nếu phản đồ đặt chân về Tung Sơn.
- **Thủ Tàng Lão Tăng *(lấy cảm hứng từ Tảo Địa Tăng)*:** Trấn giữ Tàng Kinh Các, đổi Bị Động 72 Tuyệt Kỹ và trực tiếp cảnh báo cơ chế `Phật Pháp vs Lệ Khí`.

---

## 2. Hợp Đồng `entryTrial` — Gia Nhập Từ `Vô Môn Vô Phái` & Phân Nhánh Nhập Môn

### 2.1. Điều kiện Tiên quyết (`Vô Môn Vô Phái → Thiếu Lâm`)
- Nhân vật đang ở trạng thái **`martialSectId === null`** (*Vô Môn Vô Phái*, Chương #17).
- **`satKhi === 0`** (không mang tên Đỏ hay án Truy Nã đang hiệu lực).
- Nếu từng có **`betrayalRecord`** phản bội Thiếu Lâm trước đó: từ chối vĩnh viễn hoặc buộc vượt chuỗi *Tẩy Tâm Chuộc Tội* cực gắt (tùy trạng thái án); nếu từng phản 1 phái *khác*: bắt buộc hết thời gian `cooldown` Phản Phái và hoàn tất `1` thử thách vấn tâm bổ sung tại Giới Luật Viện.

### 2.2. Chuỗi Khảo Nghiệm Nhập Môn (`0` Thể Lực)
1. **Bước 1 — Vấn Tâm Trước Sơn Môn:** Hoàn thành lao dịch / thắp hương tại Tri Khách Đường và vượt qua `3` câu vấn đáp lập tâm trước Giới Luật Viện (kiểm tra lập trường Chính Đạo).
2. **Bước 2 — Thực Chiến Diễn Võ Trường:** Đánh bại lần lượt *Tục Gia Đệ Tử* và *Tăng Nhân La Hán Đường* trong trận 2.5D thời gian thực để chứng minh căn cơ Hậu Thiên.
3. **Bước 3 — Lễ Định Hướng (`Chọn Xuất Gia` hoặc `Tục Gia`):**
   - Giao diện nhập môn hiển thị **đầy đủ & minh bạch 100% Bảng Lợi – Hại** của cả 2 nhánh (bao gồm lệnh cấm Mỹ Tửu, trần Phật Pháp, Dịch Cân Kinh, điều kiện rời phái) trước khi bấm xác nhận.
   - Sau lễ nhập môn, người chơi nhận ngay **Tâm Pháp Tu Luyện sơ nhập (*Thiếu Lâm La Hán Tâm Pháp*)** và được chọn **1 trong 3 Hộp Tâm Pháp Chiến Đấu khởi đầu** (*La Hán Bàn Nhược* / *Vi Đà Phục Ma* / *Nhiên Mộc Từ Bi*), 2 hộp còn lại mở tiếp qua Cống Hiến Sơn Môn.

### 2.3. Quy Tắc Chuyển Nhánh Nội Bộ
- **`tuc_gia → xuat_gia` (1 chiều):** Đệ tử Tục Gia có thể đến gặp *Phương Trượng Huyền Từ* tại Đại Hùng Bảo Điện để **xuống tóc quy y sang `Xuất Gia`** bất cứ lúc nào khi `satKhi === 0`. Khi chuyển:
  - Khóa *Kim Cang Phá Trận Công* & các nút nhánh *Sát Phạt* của Ô 2; giữ nguyên Điểm Cống Hiến, tiến độ 3 Hộp và toàn bộ Bí Kíp chung đã học.
  - Tự động dọn buff *Mỹ Tửu* đang hiệu lực, khóa nút PK Cướp Tiêu, mở trần `Phật Pháp = 100` và đường lên **Tầng Thượng Tàng Kinh Các / Dịch Cân Kinh**.
- **`xuat_gia → tuc_gia` (Không chuyển trực tiếp):** Tăng nhân Nội Viện không thể tùy tiện xin xuống làm Tục Gia trong chùa; muốn rời kiếp xuất gia đàng hoàng bắt buộc vượt **`Thập Bát Đồng Nhân Hạng`** để hoàn tục về **`Vô Môn Vô Phái`**.

---

## 3. Hợp Đồng `signatureMechanic` — `Phật Pháp` vs `Lệ Khí` & Cán Cân Đối Xứng `Xuất Gia vs Tục Gia`

### 3.1. Cơ Chế Xương Sống: `Phật Pháp` vs `Lệ Khí` *(Luật Tảo Địa Tăng)*
Đúng tinh thần Kim Dung: võ công Thiếu Lâm càng cao thâm càng mang nặng sát ý; nếu thiếu `Phật Pháp` hóa giải, nội lực tự xung đột thành *Võ Chướng*.

- **Trọng Lượng Lệ Khí (`leKhiWeight`):** Mỗi Bị Động thuộc *72 Tuyệt Kỹ Thiếu Lâm* khi lắp vào **Khay Bị Động (`4 + bậc cảnh giới` ô)** sẽ chiếm **`1`, `2` hoặc `3`** điểm Trọng Lượng Lệ Khí *(các Bị Động Giang Hồ thường không thuộc 72 Tuyệt Kỹ có `leKhiWeight = 0`)*.
- **Công thức Định Lượng Chuẩn (`WorldCombatRuntime` đọc từ `MartialSectSystem`):**

  $$\text{phatPhapMargin} = \text{effectivePhatPhap} - (\text{activeLeKhiWeight} \times 15)$$

  *(Mỗi `1` trọng lượng Lệ Khí đòi hỏi **`15` điểm `Phật Pháp`** để chế ngự hoàn toàn.)*

| Ngưỡng `phatPhapMargin` | Trạng thái kích hoạt trong thực chiến 2.5D | Tác động cụ thể lên hệ thống chiến đấu (`CombatSystem` / `EntityVitalsSystem`) |
|---|---|---|
| **`>= +20`** *(Chỉ hiệu lực với `Xuất Gia`, khi `satKhi === 0` và không trong án Sám Hối)* | **`Phật Quang Hộ Thể`** | Kích hoạt hào quang Thiền Võ: giảm **`6%–12%`** sát thương nhận vào trực tiếp, tăng **Kiên Nhẫn (`Endurance`)** và giảm **`15%`** thời gian dính khống chế cứng. |
| **`0 .. +19`** *(Hoặc `>= 0` ở `Tục Gia`)* | **Điều Hòa Bình Ổn** | Vận công thông suốt toàn bộ Tuyệt Kỹ đã lắp, **không** bị phản phệ và cũng không kích Phật Quang. |
| **`< 0`** *(Lệ Khí vượt trần `Phật Pháp`)* | **`Lệ Khí Phản Phệ` (`Võ Chướng`)** | Tắt ngay `Phật Quang Hộ Thể`; mỗi lần thi triển **Tuyệt Kỹ** hoặc **Ngộ Kỹ** tự rút **`3%` + `1.5% × số bậc vượt`** lượng Sinh Lực hiện tại (không gây chết thẳng — kẹp sàn `1 HP` qua `EntityVitalsSystem`) và **giảm `25%–40%` hiệu lực hồi phục** từ đan dược Y Sư. |

- **Cách tăng & duy trì `Phật Pháp`:**
  - Tăng qua **Cấp Bậc / Chức Vị Môn Phái**, hoàn thành **Tảo Khóa Tuần (`utcWeekBucket`)**, và **Tụng Kinh tại Đại Hùng Bảo Điện** — bị kẹp trần tuyệt đối bởi **Nhánh Đệ Tử** (`phatPhapCap = 100` cho `Xuất Gia` vs `phatPhapCap = 45` cho `Tục Gia`).
  - Riêng `Xuất Gia`: bỏ bê Tảo Khóa Tuần liên tiếp sẽ làm `Phật Pháp` suy giảm dần về mốc sàn bậc hiện tại (không rớt xuống dưới mốc khởi điểm của bậc).

### 3.2. Cân Bằng Lợi – Hại Đối Xứng: `Xuất Gia` vs `Tục Gia`

Hai nhánh là **hai hướng build End-game ngang tầm, bù trừ lẫn nhau** (không phải "chính bản" vs "bản rút gọn"), buộc người chơi đắn đo thực sự theo lối chơi mong muốn:

| Tiêu chí so sánh | **Nhánh 1: `Xuất Gia`** *(Tăng Nhân Nội Viện · Đạt Ma / La Hán Đường)* | **Nhánh 2: `Tục Gia`** *(Đệ Tử Ngoại Viện · Hộ Pháp Nhập Thế)* |
|---|---|---|
| **Phong cách End-game** | **Thiền Võ Bất Hoại · Đa Tuyệt Kỹ · Kháng Độc/CC · Bền Bỉ** | **Cương Mãnh Nhập Thế · Bộc Phát Sát Thương · Xuyên Giáp · Túy Võ** |
| **LỢI #1 — Tâm Pháp Tu Luyện (Ô 1)** | Mở khóa độc quyền **`Dịch Cân Kinh`**: tốc độ sinh `Cảm Ngộ` cao hàng đầu, tăng mạnh **Thể & Khí** mỗi Đại Chu Thiên, kèm nội tại tĩnh *Tẩy Tủy Dị Cốt* (tăng Kháng Bất Lợi & trần Hộ Thể). | Mở khóa độc quyền **`Kim Cang Phá Trận Công`**: tăng mạnh **Lực & Mẫn** mỗi Đại Chu Thiên — đẩy sát thương Ngoại Công, Chính Xác & Bạo Kích vượt trội so với Dịch Cân Kinh. |
| **LỢI #2 — Trần `Phật Pháp` & 72 Tuyệt Kỹ** | **Trần `Phật Pháp = 100`:** Gánh an toàn tối đa **`6` trọng lượng Lệ Khí** (hoặc **`5`** trọng lượng nếu muốn giữ **`Phật Quang Hộ Thể`**), ghép đồng thời nhiều Tuyệt Kỹ hạng nặng Tầng Thượng & Tầng Hạ. | **Mở khóa `Túy La Hán Kình` + Nhánh `Sát Phạt`:** Không bị kềm hãm bởi *Từ Bi Giới*, đồng thời mở các Nút biến thể *Phá Giáp / Thiêu Đốt / Bạo Kích* trên cả 3 Hộp Võ Công. |
| **LỢI #3 — Tương tác 5 Nghề & Giang Hồ** | **Chi phí Tàng Kinh Các gốc (`100%`)**, mở quyền vào **Tầng Thượng** và thăng chức tới **Thủ Tọa Đường**; Tụng kinh tại Đại Hùng Bảo Điện giúp thanh lọc nhanh chỉ số bất ổn nội viện. | **Dùng trọn 5 Nghề kể cả Mỹ Tửu (Nghề Hỏa):** Uống Mỹ Tửu vừa tăng tốc `Cảm Ngộ` 30/365 ngày vừa kích hoạt **`Túy La Hán Kình`** (chuyển buff Rượu thành **Xuyên Giáp + ST Bạo + Tốc đánh**). Hưởng đặc quyền **Hộ Pháp Ngoại Viện**: giảm tiền cọc khi làm Nghề Thổ (Tiêu Sư) và nhận thêm Danh Vọng khi **Săn Truy Nã**. |
| **HẠI #1 — Cái Giá Về Tu Luyện & Tài Nguyên** | **CẤM TUYỆT ĐỐI Mỹ Tửu & Món Mặn (Nghề Hỏa):** Chỉ được dùng *Đồ Chay / Trà Thiền* và Đan Dược Y Sư → **mất hẳn nguồn buff Mỹ Tửu tăng tốc Cảm Ngộ & bộc phát công** cực kỳ giá trị ở chặng Tông Sư / Đại Tông Sư. | **CẤM VĨNH VIỄN `Dịch Cân Kinh`, Tầng Thượng & Ghế Thủ Tọa Nội Viện:** Mất hoàn toàn nguồn tăng trưởng Thể/Khí + Tẩy Tủy kháng độc của Dịch Cân Kinh và các Tuyệt Kỹ thượng thừa Tầng Thượng. |
| **HẠI #2 — Cái Giá Thực Chiến 2.5D** | **Dính `Từ Bi Giới`:** Khóa **cố định `-15%` Sát Thương Bạo Kích** và **khóa hoàn toàn các Nút nhánh `Sát Phạt`** trên Cây Nút 3 Hộp → burst kết liễu Boss nhanh / ép damage PvP thua thiệt rõ trước Tục Gia. | **Trần `Phật Pháp = 45`:** Chỉ gánh an toàn tối đa **`3` trọng lượng Lệ Khí** (`1–2` món 72 Tuyệt Kỹ nặng; phần còn lại phải dùng Bị Động Giang Hồ `weight = 0`) và **không bao giờ có `Phật Quang Hộ Thể`**. Nếu cố tham lắp thêm Tuyệt Kỹ nặng sẽ tự rước **`Lệ Khí Phản Phệ` (rút máu khi tung chiêu + giảm hồi phục)**. |
| **HẠI #3 — Kỷ Luật, Thuế Cống Hiến & `Sát Khí`** | **Ngũ Giới Thiết Luật:** Khóa cứng nút **PK Cướp Tiêu**; nếu dính `Sát Khí > 0` từ bất kỳ nguồn nào lập tức **vỡ `Phật Quang Hộ Thể` & giảm `50%` hiệu suất `Dịch Cân Kinh`** cho đến khi về **Giới Luật Viện** chịu phạt *Diện Bích Sám Hối* (chờ thời gian thực + nộp Ngân Lượng công đức). | **Định kiến Ngoại Viện & Án Phạt Kép:** Mọi Bí Kíp / Bị Động đổi ở Tàng Kinh Các **đắt hơn `+30%` Điểm Cống Hiến** và mở khóa chậm hơn 1 bậc chức vị. Được quyền bật PK Cướp Tiêu nhưng nếu cướp vô tội dính `Sát Khí`, ngoài **Truy Nã Phạt Mức A** toàn server (Chương #16) còn bị **Giới Luật Viện đóng băng Tàng Kinh Các** (tái phạm nặng → trục xuất thành **Phản Phái**). |
| **HẠI #4 — Chuyển Nhánh & Thoát Phái** | Không thể tự ý đổi sang Tục Gia; muốn hoàn tục hợp pháp bắt buộc thắng **`Thập Bát Đồng Nhân Hạng`** *(không dùng Rượu)*. | Được phép xuống tóc chuyển 1 chiều sang `Xuất Gia` bất kỳ lúc nào (`satKhi === 0`); rời phái hợp pháp chỉ cần qua **`La Hán Mộc Nhân Hạng`** + trả Tín Vật. |
| **Ngoại Trang Gacha (Ch. #15)** | **Không khóa Ngoại Trang Gacha Full Model Swap.** *(Thưởng Tăng Bào chỉ là trang phục danh dự tùy chọn.)* | **Không khóa Ngoại Trang Gacha Full Model Swap.** *(Thưởng Hộ Pháp Phục chỉ là trang phục danh dự tùy chọn.)* |

---

## 4. Hợp Đồng `heartMethods` — Tâm Pháp Tu Luyện, 3 Hộp Võ Công & 72 Tuyệt Kỹ

### 4.1. Ô 1 — Tâm Pháp Tu Luyện Thuộc Phái (`Bất Biến` theo Chương #5)
Tất cả Tâm Pháp Tu Luyện **bất biến (không nâng Level)**, chỉ cấp tốc độ `insightPerSecond` Offline + bảng cộng Ngũ Căn sau mỗi **Đại Chu Thiên (`1 giờ`)**:

| ID Nội Bộ | Tên Tâm Pháp Ô 1 | Điều kiện sử dụng | Đặc tính Ngũ Căn / Chu Thiên & Vai trò |
|---|---|---|---|
| `shaolin_la_han_tam_phap` | **Thiếu Lâm La Hán Tâm Pháp** | Cả 2 nhánh *(Sơ nhập)* | Tốc độ Cảm Ngộ nhập môn chuẩn Chính Đạo; cộng đều **Thể + Lực** làm nền tảng rèn gân cốt trước khi phân hóa. |
| `shaolin_dich_can_kinh` | **Dịch Cân Kinh** | **`xuat_gia` độc quyền** (`sectExclusive: true`) | Top đầu Cảm Ngộ + tăng mạnh **Thể & Khí** mỗi Đại Chu Thiên; kèm nội tại **Tẩy Tủy Dị Cốt** tăng Kháng Bất Lợi & trần Hộ Thể khi đang trang bị. |
| `shaolin_kim_cang_pha_tran` | **Kim Cang Phá Trận Công** | **`tuc_gia` độc quyền** (`sectExclusive: true`) | Tăng mạnh **Lực & Mẫn** mỗi Đại Chu Thiên (Ngoại Công, Chính Xác, Rating Bạo Kích); không kích hoạt nếu chuyển sang `Xuất Gia` hoặc rời phái. |

### 4.2. Ô 2 — Ba Hộp Tâm Pháp Chiến Đấu 2.5D (`sectExclusive: true`)
Đệ tử Thiếu Lâm mở khóa dần và **tự do chuyển đổi qua lại cả 3 Hộp ngoài giao tranh** (theo hợp đồng Chương #8); nền sát thương chủ đạo quy về **Hành Kim** của môn phái *(riêng đường Đao *Nhiên Mộc* kèm cơ chế ma sát kích **Ấn Hỏa** tạo phản ứng Ngũ Hành *Hỏa–Kim*, không làm mất bản sắc Hành Kim của phái)*. Trên **Cây Nút (Chương #9)** của mỗi Hộp, các nút **Nhánh `Thiền Võ`** mở cho mọi đệ tử, còn các nút **Nhánh `Sát Phạt`** bị khóa đối với `Xuất Gia` (do *Từ Bi Giới*) và chỉ mở với `Tục Gia`:

| Đường Võ Học | ID & Tên Hộp Tâm Pháp | Executor 2.5D Tái Dụng | Bộ `4` Chiêu Chủ Động (`Auto · Tuyệt Kỹ · Thân Pháp · Ngộ Kỹ`) | Phân nhánh Cây Nút (`Thiền Võ` vs `Sát Phạt`) |
|---|---|---|---|---|
| **1. Đường Quyền** *(Quyền – Chưởng)* | `shaolin_la_han_ban_nhuoc`<br>**La Hán Bàn Nhược** | `TheTuExecutor` *(bật cờ `bodyPath`)* | • **Auto — *La Hán Phục Hổ Quyền*:** Chuỗi 3 nhịp quyền cận chiến, nhịp 3 chấn địa nhỏ tích **`Kim Cang Kình`**.<br>• **Tuyệt Kỹ — *Đại Lực Kim Cang Chưởng*:** Đẩy chưởng hình nón dày phía trước, đẩy lùi nhẹ, cộng thêm sát thương theo lượng Hộ Thể Chân Khí.<br>• **Thân Pháp — *Kim Cang Trầm Bộ*:** Lướt ngắn áp sát mục tiêu kèm **Bá Thể** ngắn chống ngắt chiêu.<br>• **Ngộ Kỹ — *Sư Tử Hống*:** AoE tròn quanh thân 2.5D phá chiêu tụ lực, gây **Choáng** diện rộng và tạo lớp khiên **Kim Chung Tráo**. | • *Thiền Võ:* Tăng độ dày khiên *Kim Chung Tráo*, hồi Kình khi bị đánh, kéo dài Choáng *Sư Tử Hống*.<br>• *Sát Phạt (`tuc_gia` only):* Chuyển một phần *Kim Cang Kình* thành **Xuyên Giáp Ngoại Gia** & cộng ST Bạo lên mục tiêu sát thân; kích hoạt cộng hưởng khi mang `Túy La Hán Kình`. |
| **2. Đường Côn** *(Côn – Trượng)* | `shaolin_vi_da_phuc_ma`<br>**Vi Đà Phục Ma** | `ThaiHuyenExecutor` | • **Auto — *Vi Đà Tảo Đường*:** Quét ngang 180° tầm trung kết hợp đâm điểm trượng thẳng phía trước.<br>• **Tuyệt Kỹ — *Phong Ma Toàn Trượng*:** Giữ/xoay trường côn đa nhịp vừa di chuyển chậm vừa đẩy lùi và gạt đạn đạo thường.<br>• **Thân Pháp — *Đạt Ma Độ Giang*:** Chống côn bật lướt cự ly dài vượt qua chiêu thức mặt đất.<br>• **Ngộ Kỹ — *Kim Cang Phục Ma Khuyên*:** Đập trượng dựng **Vòng Kim Cang 2.5D** giam vùng — địch chạm/bước qua mép vòng bị giật khựng & chịu chấn khí. | • *Thiền Võ:* Mở rộng bán kính *Vòng Kim Cang*, tăng hiệu quả gạt đạn đạo của *Phong Ma Toàn Trượng* bảo vệ đồng đội Co-op.<br>• *Sát Phạt (`tuc_gia` only):* Đòn kết thúc *Phong Ma* giáng **Lực Đập Phá Khiên** và tăng sát thương dồn mỗi lần địch va mép *Phục Ma Khuyên*. |
| **3. Đường Đao** *(Giới Đao / Nhiên Mộc)* | `shaolin_nhien_moc_tu_bi`<br>**Nhiên Mộc Từ Bi** | `KiemTuExecutor` *(không phi kiếm)* | • **Auto — *Từ Bi Đao Pháp*:** 3 nhát đao gọn chuẩn xác, nhát 3 đập sống đao giảm Giáp nhẹ & tích **`1` tầng `Nhiên Mộc Hỏa Ý`**.<br>• **Tuyệt Kỹ — *Phục Ma Liên Hoàn Trảm*:** Lao chém 2–3 đạo đao khí tầm ngắn, tiêu thụ tầng `Nhiên Mộc` gây bùng nổ **Ấn Hỏa / Liệt Thương**.<br>• **Thân Pháp — *Bạt Đao Trảm Ảnh*:** Lướt xuyên qua mục tiêu ra sau lưng, để lại vệt đao khí nóng.<br>• **Ngộ Kỹ — *Nhiên Mộc Phần Thiên Đao*:** Ma sát nóng rực thân đao bổ 1 nhát đao khí cực đại xuyên sâu Giáp Ngoại Gia & kích nổ toàn bộ Ấn Hỏa / Thiêu Đốt. | • *Thiền Võ:* Đập sống đao tăng thời gian giảm công & yếu hóa địch, giữ nhịp hồi Nội Lực an toàn.<br>• *Sát Phạt (`tuc_gia` only):* Đẩy trần tầng `Nhiên Mộc Hỏa Ý`, kích hoạt bạo nổ Hỏa/Thổ hoặc Hỏa/Kim qua `RealtimeReactionAdapter` (`clock: 'seconds'`), tăng mạnh chí mạng nhát chém *Phần Thiên Đao*. |

### 4.3. Bể Bị Động `72 Tuyệt Kỹ` — Tàng Kinh Các (`PassiveBinding.ts`)
Tuân thủ Chương #8 & #9, Bị Động đăng ký theo **Passive ID + Tag** (không neo vào ô cứng `passive_1..12`), trang bị tự do vào `4 + bậc cảnh giới` ô và tự động tính tổng `activeLeKhiWeight`:

| ID Bị Động | Tên Tuyệt Kỹ | Tầng Tàng Kinh Các | Trọng lượng Lệ Khí (`leKhiWeight`) | Tác dụng thực chiến 2.5D (`seconds`, `WorldCombatRuntime.ts`) |
|---|---|---|---:|---|
| `tl_thiet_bo_sam` | **Thiết Bố Sam** | Tầng Hạ *(Cả 2 nhánh)* | **`1`** | Cộng Giáp Ngoại Gia phẳng (`Rating`) & giảm sát thương cận chiến từ phía trước. |
| `tl_la_han_thap_bat_thu` | **La Hán Thập Bát Thủ** | Tầng Hạ *(Cả 2 nhánh)* | **`1`** | Tăng tốc độ chuỗi `Auto` của 3 Hộp Thiếu Lâm và tăng tỷ lệ Đỡ Đòn (`BlockCaps`). |
| `tl_long_trao_thu` | **Long Trảo Thủ** | Tầng Hạ *(Cả 2 nhánh)* | **`2`** | Đòn `Tuyệt Kỹ` gây hiệu ứng **Xé Giáp & Trọng Thương** giảm khả năng né/hồi máu của mục tiêu trong `4s`. |
| `tl_ca_sa_phuc_ma` | **Cà Sa Phục Ma Công** | Tầng Hạ *(Cả 2 nhánh)* | **`2`** | Khi tung `Thân Pháp` tạo làn sóng chân khí đánh bật nhẹ kẻ địch áp sát và hóa giải 1 hiệu ứng làm chậm. |
| `tl_ma_sat_sinh_hoa` | **Ma Sát Sinh Hỏa Kình** | Tầng Hạ *(Cả 2 nhánh)* | **`3`** | Tích tụ nội kình nóng rực giúp đòn đánh kèm **Ấn Hỏa** & tăng Xuyên Giáp — rất hợp *Nhiên Mộc Từ Bi* nhưng **nặng Lệ Khí (`3` trọng lượng = `45` Phật Pháp)**! |
| `tl_kim_chung_trao` | **Kim Chung Tráo (Chính Tông)** | **Tầng Thượng** *(`xuat_gia` only)* | **`2`** | Chu kỳ hồi lớp **Hộ Thể Chân Khí**, tự động phản chấn nhẹ sát thương vật lý khi đang có `Phật Quang Hộ Thể`. |
| `tl_niem_hoa_chi` | **Niêm Hoa Chỉ** | **Tầng Thượng** *(`xuat_gia` only)* | **`2`** | Đánh trúng mục tiêu tích ấn *Chỉ Kình*, đủ tầng gây **Điểm Huyệt Khựng (`0.8s`)** ngắt kỹ năng tụ lực của Boss/người chơi. |
| `tl_nhat_chi_thien` | **Nhất Chỉ Thiền** | **Tầng Thượng** *(`xuat_gia` only)* | **`3`** | Cường hóa cực mạnh đòn đơn mục tiêu đầu tiên sau `Thân Pháp` hoặc `Ngộ Kỹ`, xuyên qua một phần Giáp & Kiên Nhẫn. |

---

## 5. Hợp Đồng `ranksAndDuties` — Chức Vị Song Hành, Tảo Khóa Tuần & Đổi Cống Hiến

### 5.1. Hai Thang Chức Vị Độc Lập
- **Nhánh `Xuất Gia` (Giá đổi Tàng Kinh Các `100%` gốc):**
  1. *Sa Di* *(Nhập môn)* → 2. *Tăng Nhân La Hán* → 3. *Tăng Lục Đạt Ma Đường* → 4. *Thủ Tọa Đường* *(Mở khóa quyền đổi Tuyệt Kỹ Tầng Thượng & Dịch Cân Kinh).*
- **Nhánh `Tục Gia` (Giá đổi Tàng Kinh Các `+30%` Điểm Cống Hiến, mở chậm 1 bậc):**
  1. *Ký Danh Đệ Tử* *(Nhập môn)* → 2. *Ngoại Viện Võ Sĩ* → 3. *Ngoại Viện Hộ Pháp* → 4. *Đại Hộ Pháp Ngoại Viện* *(Mở khóa đỉnh nhánh Sát Phạt của 3 Hộp & ưu đãi Tiêu Cục / Truy Nã; vĩnh viễn không lên Thủ Tọa Nội Viện).*

### 5.2. Hoạt Động Sơn Môn, Thể Lực & Luật Không Rơi Trang Bị
- **Nhiệm vụ Nội Viện / Ngoại Viện (`utcDayBucket` & `utcWeekBucket`, `0` Thể Lực):**
  - *Tảo Khóa Tụng Kinh* (`Xuất Gia` — duy trì `Phật Pháp`, tránh suy giảm cuối tuần) / *Tuần Sơn Hộ Pháp & Diệt Phỉ* (`Tục Gia` — tăng Điểm Cống Hiến & Danh Vọng).
- **Luyện Trận Đồng Nhân / Mộc Nhân lặp lại:** Chiến đấu tự do không tốn Thể Lực; nếu mở Rương Thưởng Bí Cảnh Luyện Công (`1× / 2× / 3×`) phải chi trả qua **`ClaimResourcePool` (`24h`)**.
- **Tuân thủ tuyệt đối Chương #11 (`0` `equipmentRolls`):** Nhiệm vụ, Thí Luyện và Tàng Kinh Các **KHÔNG BAO GIỜ cấp trực tiếp trang bị hoàn chỉnh** — phần thưởng chỉ gồm *Điểm Cống Hiến Sơn Môn, Phôi rèn, Bản Vẽ Bộ (`Set Blueprint`), Đá Khảm Bảo Thạch, Thảo Dược Chay/Thiền, Ngân Lượng*, **Danh Hiệu (`PlayerTitleTypes.ts`)** và Y Bào danh dự tùy chọn (không ảnh hưởng Ngoại Trang Gacha Full Model Swap ở Chương #15).

---

## 6. Hợp Đồng `betrayalPolicy` — Thoát Phái Hợp Pháp vs `Phản Phái`

| Đường rời Thiếu Lâm | Điều kiện thực hiện | Hậu quả đối với Nhân Vật & Thế Giới 2.5D |
|---|---|---|
| **1. Rời Phái Hợp Pháp** *(Không gắn Phản Đồ)* | • **`Xuất Gia`:** Đăng ký hoàn tục với Phương Trượng, nộp lại Tín Vật và **đánh thắng `Thập Bát Đồng Nhân Hạng`** *(3 đợt liên hoàn 2.5D, không dùng Mỹ Tửu)*.<br>• **`Tục Gia`:** Trả Tín Vật cho Thủ Tọa Ngoại Viện và vượt **`La Hán Mộc Nhân Hạng`**. | • Trở về trạng thái **`Vô Môn Vô Phái` (`martialSectId = null`)** trong sạch.<br>• **Không** gắn `betrayalRecord`, **không** bị Giới Luật Viện truy sát.<br>• **Khóa quyền sử dụng** toàn bộ Tâm Pháp Ô 1/Ô 2 và Bị Động mang cờ **`sectExclusive: true`** của Thiếu Lâm *(giữ lại kỹ năng Giang Hồ/Tán Tu chung; nếu sau này gia nhập lại Thiếu Lâm không bị cấm cửa)*. |
| **2. `Phản Phái` / Bị Trục Xuất** *(Án Trọng Giới)* | • Tự bấm **Phản Sư** bỏ trốn không qua Đồng Nhân/Mộc Nhân Hạng.<br>• Hoặc tích `Sát Khí` trọng tội / tàn sát người vô tội nhiều lần dù đang mang án Giới Luật Viện. | • Xóa sạch Chức Vị, Điểm Cống Hiến & **khóa vĩnh viễn mọi tài sản `sectExclusive: true`** của Thiếu Lâm.<br>• Ghi **`betrayalRecord`** vĩnh viễn vào **Minh Ký** đời hiện tại (Chương #13).<br>• **NPC Giới Luật Viện & La Hán Hộ Pháp chuyển thù địch:** Bị đội Hộ Pháp Sơn Môn **truy sát** khi đặt chân vào Tung Sơn / khóa Dịch Trạm `relay_tung_son_thieu_lam`.<br>• Phải qua thời gian `cooldown` Phản Phái và thử thách nghi kỵ khi xin gia nhập Môn Phái khác. |

---

## 7. Hợp Đồng Dữ Liệu `validatePersistedState` & Luật Cô Lập A13 (`Save v100+`)

### 7.1. Slice Trạng Thái Riêng Trong `MartialSectState`
Chỉ lưu dữ liệu gốc sở hữu — **tuyệt đối không lưu các giá trị dẫn xuất trong trận** như `phatPhapMargin`, `phatQuangActive` hay `tuyLaHanActive` (tính thuần khiết tại runtime từ `WorldCombatRuntime`):

```typescript
export type ThieuLamBranch = 'xuat_gia' | 'tuc_gia';

export interface ThieuLamPersistedState {
  readonly sectElement: 'metal';
  readonly branch: ThieuLamBranch;
  readonly phatPhapPoints: number;           // xuat_gia cap: 100 | tuc_gia cap: 45
  readonly martialPathMasteryFlags: {
    readonly quyenUnlocked: boolean;         // La Hán Bàn Nhược
    readonly conUnlocked: boolean;           // Vi Đà Phục Ma
    readonly daoUnlocked: boolean;           // Nhiên Mộc Từ Bi
  };
  readonly penanceRequiredSatKhi: number;    // > 0 khi vi phạm Ngũ Giới / Giới Luật cần Diện Bích Sám Hối
  readonly tangKinhCacFrozen: boolean;       // Tục Gia vi phạm Sát Khí bị đóng băng Tàng Kinh Các
  readonly lastWeeklyChoreBucket: number;    // utcWeekBucket của Tảo Khóa / Tuần Sơn gần nhất
  readonly lawfulExitCleared: boolean;       // Đã vượt 18 Đồng Nhân / Mộc Nhân để rời sạch
}
```

### 7.2. Ràng Buộc Bảo Toàn Luật tại `public._check_save_payload` (`v100+`) & `MartialSectKit`
1. **Ràng buộc Slice & Giới Hạn Nhánh (SQL + Validator TypeScript):**
   - `branch === 'tuc_gia'` ⇒ bắt buộc `phatPhapPoints <= 45`, **cấm** trang bị `shaolin_dich_can_kinh`, **cấm** mở Bị Động **Tầng Thượng** (`tl_kim_chung_trao`, `tl_niem_hoa_chi`, `tl_nhat_chi_thien`) và **cấm** nâng các nút Cây Nút gắn nhãn `branchOnly: 'xuat_gia'`.
   - `branch === 'xuat_gia'` ⇒ bắt buộc `phatPhapPoints <= 100`, **cấm** trang bị `shaolin_kim_cang_pha_tran`, **cấm** nâng các nút nhánh *Sát Phạt* (`branchOnly: 'tuc_gia'`), **cấm** kích hoạt buff Mỹ Tửu / Món Mặn từ Nghề Hỏa, và bắt buộc cờ Cướp Tiêu luôn khóa.
   - `martialSectId !== 'thieu_lam'` ⇒ trình thẩm định trang bị/tâm pháp chặn mọi Tâm Pháp Ô 1, Ô 2 và Bị Động có `sectExclusive: 'thieu_lam'`.
2. **Đường Ranh Cô Lập Luật A13:**
   - Toàn bộ định nghĩa, cây nút, phép tính `phatPhapMargin`, quy tắc tiêu thụ Mỹ Tửu và điều kiện 18 Đồng Nhân Hạng đặt gọn trong **`src/core/sect/modules/thieu-lam/`** và dữ liệu đi kèm, đăng ký qua `MartialSectRegistry`.
   - `WorldCombatRuntime.ts`, `EntityVitalsSystem.ts`, `StatCalculator.ts`, `ProfessionSystem` và `PkAuthority` **CHỈ gọi qua interface tổng quát của `MartialSectKit`** (`resolvePassiveLeKhiLoad`, `resolveConsumablePolicy`, `resolveFactionCombatModifiers`, `canToggleConvoyPk`) — **0 dòng `if (sectId === 'thieu_lam')`** ngoài module.
