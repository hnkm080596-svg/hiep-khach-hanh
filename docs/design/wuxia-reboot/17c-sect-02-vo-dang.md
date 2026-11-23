# Phụ Lục 17C — Đặc Tả Môn Phái #2: Võ Đang Phái (`Hành Thổ · Chính Đạo`)

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — Hành Thổ 土 · Chính Đạo; chốt 3 Hộp `Thái Cực Vô Chiêu · Lưỡng Nghi Hóa Kình · Chân Võ Thất Tiệt` và cơ chế `Thái Cực Lưỡng Nghi · Tá Lực Đả Lực · Tĩnh Công Hậu Kỳ`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Liên kết kiến trúc & nguồn:**
  - Khung hợp đồng cô lập `MartialSectModule` / Luật A13 & Bảng 5 Phái Ngũ Hành: [17-martial-sects-kim-dung.md](./17-martial-sects-kim-dung.md)
  - Hồ sơ sử liệu Kim Dung (Mục #38 — *Ỷ Thiên Đồ Long Ký* → *Tiếu Ngạo* → *Hiệp Khách Hành* → *Thư Kiếm / Phi Hồ*): [17a-kim-dung-sects-encyclopedia.md](./17a-kim-dung-sects-encyclopedia.md)
  - Đối chiếu Môn Phái #1 (Hành Kim): [17b-sect-01-thieu-lam.md](./17b-sect-01-thieu-lam.md)
  - Giao thức 3 Tâm Pháp, Bộ 4 Chiêu 2.5D & Bể Bị Động: [Chương #5](./05-cultivation-realms-heart-methods.md), [Chương #8](./08-martial-arts-combat-heart-methods.md), [Chương #9](./09-node-tree-hanhdao-talents.md)
  - Luật Thể Lực `24h`, Không Rơi Trang Bị, 5 Nghề, Gacha & PvP Cướp Tiêu: [Chương #11](./11-enemies-dungeons-drops-stamina.md), [Chương #14](./14-professions-production-market.md), [Chương #15](./15-quests-gacha-achievements-audio.md), [Chương #16](./16-multiplayer-and-map-studio.md)

---

## 1. Hợp Đồng `identity` — Sơn Môn 2.5D & Danh Sách NPC Chuẩn Kim Dung

| Thuộc tính | Giá trị chốt (`v2.2`) | Ghi chú kiến trúc |
|---|---|---|
| **`sectId`** | `'vo_dang'` | Đăng ký duy nhất qua `MartialSectRegistry`; lõi game không nhánh cứng `if (sectId === 'vo_dang')`. |
| **`sectElement`** | **`'earth'` (`Hành Thổ 土`)** | Đứng vai **Thổ** trong **Ngũ Hành 5 Môn Phái Mở Màn**: hậu trọng, lấy tĩnh chế động, Thổ Giáp & dưỡng sinh hậu kỳ. |
| **Tên hiển thị** | **Võ Đang Phái** | Chính đạo **Thái Sơn Bắc Đẩu (Đạo Gia)**, đề cao Nội Gia Tĩnh Công & Hiệp Tâm. |
| **Sơn môn 2.5D** | **Núi Võ Đang — Tử Tiêu Cung (Hồ Bắc)** | Dựng bằng Map Creation Studio R2/R3 + bộ asset [6b238796](conversation://6b238796-fd6f-4979-b257-1cbd6aafb3d5). |
| **Dịch Trạm WWM** | `relay_vo_dang_tu_tieu` | Đặt tại chân núi Nam Nham; **bị khóa Fast Travel** nếu `satKhi > 0` hoặc mang án `Phản Đồ` Võ Đang. |

### 1.1. Bố Cục `5` Phân Khu Sơn Môn 2.5D (Map Studio R2/R3)
1. **Nam Nham Sơn Môn & Đạo Quán Tiếp Khách** *(An toàn)* — Cửa vào núi Võ Đang, tiếp đón Tán Tu lập tâm hành hiệp và làm thủ tục khảo nghiệm nhập môn.
2. **Tử Tiêu Cung & Thái Cực Quảng Trường** *(An toàn)* — Điện chính nơi Chưởng Môn tuyên đọc Thệ Ước Thất Hiệp, trao Tín Vật và sân tỷ thí 1v1 nội môn (sàn `1 HP`, Chương #16).
3. **Kim Đỉnh Bế Quan Đường** *(An toàn)* — Tầng cao tĩnh tu của *Thái Sư Phụ Trương Tam Phong*, nơi tiếp nhận tâm pháp *Thuần Dương Vô Cực* và xác nhận mốc Độ Thuần hậu kỳ.
4. **Chân Võ Kiếm Đài** *(Đấu trường Khảo Nghiệm Riêng)* — Nơi truyền thụ 3 Hộp Võ Công, luyện đón đòn *Tá Lực Đả Lực* và lập **`Chân Võ Thất Tiệt Trận`** thử thách đệ tử xin hoàn tục hợp pháp.
5. **Dược Lư Đan Phòng & Trà Đình** *(An toàn)* — Giao điểm hợp tác với **Y Sư (Thủy)** và **Trù Sư (Hỏa)** — Võ Đang không cấm rượu/thịt nên đệ tử giao thương, uống trà/rượu dưỡng sinh tự nhiên tại đây.

### 1.2. Hệ Thống NPC Nòng Cốt (`NpcInteractionAuthority.ts`)
- **Chưởng Môn Tống Viễn Kiều / Xung Hư Đạo Trưởng:** Trụ trì Tử Tiêu Cung, xét duyệt tư cách *Lập Tâm Hành Hiệp*, giao nhiệm vụ tuần sơn và thực thi lễ *Phế Công Trục Xuất* nếu đệ tử phạm trọng giới Cướp Tiêu.
- **Thái Sư Phụ Trương Tam Phong:** Ẩn cư tại Kim Đỉnh Bế Quan Đường; truyền thụ *Thuần Dương Vô Cực* và điểm hóa cảnh giới *Vô Chiêu Kiếm Ý*.
- **Nhị Hiệp Du Liên Châu:** Chủ khảo thực chiến nhập môn tại Chân Võ Kiếm Đài (nổi tiếng với Hổ Trảo Tuyệt Hộ Thủ & chiêu chậm chế nhanh).
- **Tứ Hiệp Trương Tùng Khê:** Phụ trách Sổ Hiệp Nghĩa & Tình Báo Giang Hồ — cấp nhiệm vụ **Săn Truy Nã** & **Hộ Tiêu**, quản lý `Hiệp Nghĩa Tâm`.
- **Lục Hiệp Ân Lê Đình:** Huấn luyện *Thần Môn Thập Tam Kiếm*, *Thê Vân Tung* và điều phối đội hình **`Chân Võ Thất Tiệt Trận`**.

---

## 2. Hợp Đồng `entryTrial` — Gia Nhập Từ `Vô Môn Vô Phái` & Điểm Khác Biệt Với Thiếu Lâm

### 2.1. Tinh Thần Môn Quy: KHÔNG Chia Phe Nội/Ngoại Viện
- Khác hẳn [Thiếu Lâm Tự](./17b-sect-01-thieu-lam.md), Võ Đang trong nguyên tác Kim Dung vốn đề cao tinh thần đoàn kết kiểu **Võ Đang Thất Hiệp** (đệ tử lấy vợ sinh con, hành tẩu giang hồ bình thường, có cả nữ đệ tử tại gia như Lý Nguyên Chỉ).
- Vì vậy Võ Đang **KHÔNG chia 2 nhánh Xuất Gia / Tục Gia khóa cứng** và **KHÔNG cấm Mỹ Tửu hay Đồ Mặn (Nghề Hỏa)**. Mọi đệ tử đều sinh hoạt thống nhất tại Tử Tiêu Cung và cùng chia sẻ **Thiết Luật Thất Hiệp** về danh dự và `Sát Khí`.

### 2.2. Điều Kiện Tiên Quyết & Chuỗi Khảo Nghiệm `Lập Tâm Hành Hiệp` (`0` Thể Lực)
- **Điều kiện tiên quyết:** Đang ở trạng thái **`martialSectId === null`** (*Vô Môn Vô Phái*), **`satKhi === 0`**, không có tiền án Cướp Tiêu chưa tẩy sạch; nếu từng có **`betrayalRecord`** phản phái khác phải hết `cooldown` Phản Phái và vượt vấn tâm bổ sung tại Tử Tiêu Cung (phản bội chính Võ Đang trước đó bị từ chối vĩnh viễn trừ chuỗi tẩy oan đặc biệt).
- **Chuỗi `3` bước khảo nghiệm (`0` Thể Lực):**
  1. **Bước 1 — Giải Vây Dưới Chân Núi:** Hoàn thành ủy thác trợ dân hoặc tiếp ứng một xe tiêu đang bị sơn tặc vây hãm quanh Nam Nham.
  2. **Bước 2 — Thực Chiến Chân Võ Kiếm Đài (Trụ Thế `45 Giây`):** Giao đấu 2.5D với *Nhị Hiệp Du Liên Châu* — **không yêu cầu hạ gục**, chỉ cần giữ thăng bằng di chuyển và đón đòn thành công suốt **`45 giây`** để chứng minh tâm tính tĩnh lặng.
  3. **Bước 3 — Lập Thệ Thất Hiệp tại Tử Tiêu Cung:** Tiếp nhận Tâm Pháp Tu Luyện sơ nhập (**Võ Đang Cửu Dương** — Hành Thổ) và chọn **1 trong 3 Hộp Tâm Pháp Chiến Đấu** khởi đầu (*Thái Cực Vô Chiêu* / *Lưỡng Nghi Hóa Kình* / *Chân Võ Thất Tiệt*); 2 hộp còn lại mở dần qua Điểm Cống Hiến Sơn Môn.

---

## 3. Hợp Đồng `signatureMechanic` — `Thái Cực Lưỡng Nghi`, `Tá Lực Đả Lực` & `Tĩnh Công Hậu Kỳ`

### 3.1. Vòng Thái Cực Động (`equilibrium ∈ [-100, +100]`) & `Tá Lực Đả Lực`
Thay vì quản lý tải trọng Bị Động trước trận như Thiếu Lâm, đệ tử Võ Đang điều tiết **cán cân `Âm – Dương` theo thời gian thực ngay trong từng giây giao tranh 2.5D**:

1. **Tích lũy `Thái Cực Ý` (`0 → 10` tầng):**
   - Mỗi kỹ năng hoặc nhịp đánh mang cực tính **`Âm` (đẩy về `-`)** hoặc **`Dương` (đẩy về `+`)**.
   - Khi người chơi **đảo cực luân phiên** để kim cân bằng giữ ổn định trong vùng trung hòa **`[-25, +25]`**, mỗi nhịp chuyển cực tích **`+1` tầng `Thái Cực Ý` (tối đa `10` tầng)**: tăng mạnh **Hồi Nội Lực**, **Xuyên Giáp Nội Công (Hành Thổ)** và **hệ số hoàn trả `Tá Lực`**.
2. **Hình phạt `Lệch Cực` *(chống bấm bừa hoặc Auto 1 chiều)*:**
   - **Quá `+75` (`Thiên Dương` — Cương Cực):** Chiêu thức tiêu tốn thêm **`+40%` Nội Lực**, đồng thời **Né Tránh & Đỡ Đòn bị giảm `-20%`**.
   - **Dưới `-75` (`Thiên Âm` — Nhu Cực):** Đòn đánh thiếu cương kình nên **Sát Thương đầu ra bị nén `-25%`**.
3. **Đón Đòn Chậm (`Tá Lực Đả Lực`):**
   - Khi kích hoạt cửa sổ đón đòn **`0.8s – 1.2s`** (*Vòng Tròn Thái Cực* hoặc *Vân Thủ Tá Lực*), nếu đỡ trúng đòn tấn công của địch trong khung thời gian này:
     - **Triệt tiêu `70%`** sát thương đòn đánh tới (thông qua `CombatSystem` / `hoTheDamageReduction`).
     - **Hoàn trả sóng phản lực** theo lực đòn địch nhân với hệ số `Thái Cực Ý` *(có trần tỷ lệ theo Nội Công nhân vật để tuyệt đối không gây lỗi 1-hit hạ Boss)*, kèm hiệu ứng **Loạn Thân** làm đứt chuỗi đòn của địch.

### 3.2. Độ Thuần `Thuần Dương Vô Cực` *(Tĩnh Công Hậu Kỳ · Chu Thiên Offline)*
- Đúng nguyên tác *"Thiếu Lâm tiến nhanh tiền kỳ, Võ Đang hậu kỳ càng tu càng sâu"*:
  - Khi đang trang bị **`Thuần Dương Vô Cực`** (Ô 1) và giữ **`satKhi === 0`**, mỗi **Hoàn Mỹ Chu Thiên (`8 giờ` Offline, Chương #5)** kết toán thành công sẽ cộng **`+1` Độ Thuần (`cleanPerfectChuThienCount`)**.
  - **Trần Độ Thuần khóa chặt theo Đại Cảnh Giới** để giữ cân bằng: **Hậu Thiên `3` · Tiên Thiên `10` · Tông Sư `30` · Đại Tông Sư `90`**.
  - Mỗi tầng Độ Thuần cộng vĩnh viễn lượng nhỏ **Nội Lực Tối Đa**, **Hồi Nội Lực/giây** và nâng **hệ số `Thái Cực Ý`** (có hiệu lực chừng nào còn là đệ tử Võ Đang giữ Tâm Pháp sạch).

### 3.3. Bảng Lợi Thật – Hại Thật Khi Gia Nhập Võ Đang Phái

| Trục | **LỢI ĐỘC QUYỀN CỦA VÕ ĐANG (HÀNH THỔ)** | **HẠI / CÁI GIÁ THẬT PHẢI CHỊU** |
|---|---|---|
| **Thực chiến 2.5D** | • **Vua đánh dài hơi, đánh Boss, Lôi Đài Phá Cảnh & Co-op 3 người:** Càng đánh lâu `Thái Cực Ý` càng mạnh; mượn đòn nặng của Boss quật ngược lại; cơ động bậc nhất với **`Thê Vân Đạp Không`** 2 nhịp.<br>• Hộp **`Chân Võ Thất Tiệt`** khai thác trọn **10 Phản Ứng Ngũ Hành** (`PhapTuExecutor`) và buff hợp trận cho cả tổ đội Co-op. | • **Khởi động chậm (`Slow Ramp-up`), Burst đầu trận yếu:** `5–8s` đầu chưa tích đủ `Thái Cực Ý` khiến sát thương mở màn thấp rõ rệt → dọn quái lẻ hoặc dứt điểm nhanh thua thiệt các phái bộc phát.<br>• **Đòi hỏi tay điều nhịp & dễ dính phạt `Lệch Cực`:** Bật Auto hoặc xả chiêu không đảo nhịp `Âm ↔ Dương` sẽ rơi ngay vào *Thiên Dương* (cháy Nội Lực, giảm né) hoặc *Thiên Âm* (`-25%` ST). |
| **Tu Luyện & 5 Nghề** | • **Tự do dùng trọn `5` Nghề Ngũ Hành kể cả Mỹ Tửu (Nghề Hỏa):** Kết hợp mượt với **Y Sư (Thủy)** dưỡng sinh và **Tiêu Cục / Săn Truy Nã** để gom `Hiệp Nghĩa Tâm`.<br>• **`Thuần Dương Vô Cực`** tích lũy `Độ Thuần` theo Hoàn Mỹ Chu Thiên giúp hậu kỳ (Tông Sư / Đại Tông Sư) cực dày Nội Lực & Nội Công Hành Thổ. | • **Chậm ở giai đoạn đầu (Hậu Thiên / đầu Tiên Thiên):** Khi chưa tích đủ số Hoàn Mỹ Chu Thiên sạch và chưa nâng cấp Cây Nút, sức bật chỉ số nền của Võ Đang thua các bộ Ngoại Gia bộc phát. |
| **Kỷ Luật `Sát Khí` & Rời Phái** | • Đi **Săn Truy Nã** kẻ tên Đỏ hoặc **Hộ Tiêu** giúp người được cộng **`Hiệp Nghĩa Tâm`** (tăng sát thương & xuyên kháng khi đánh kẻ có `Sát Khí`, mở ưu đãi cống hiến Tử Tiêu Cung). | • **Án phạt `Sát Khí` tàn khốc nhất Chính Đạo:** Hễ bật PK **Cướp Tiêu** hại người vô tội dính `Sát Khí > 0` lập tức **VỠ SẠCH toàn bộ `Độ Thuần` Thuần Dương Vô Cực đã tích** *(mất toàn bộ công sức hàng chục Chu Thiên)* và **khóa cơ chế `Tá Lực Đả Lực`**; tái phạm sẽ bị **Chưởng Môn phế công trục xuất (`Phản Phái`)**.<br>• **Rời phái hợp pháp:** Phải có `satKhi === 0`, trả Tín Vật và **trụ vững `60 giây` trong `Chân Võ Thất Tiệt Trận`**; bỏ trốn tính là **Phản Phái**. |
| **Ngoại Trang Gacha (Ch. #15)** | • **Không khóa Ngoại Trang Gacha Full Model Swap.** *(Đạo Bào Tử Tiêu chỉ là thưởng danh dự tùy chọn.)* | — |

---

## 4. Hợp Đồng `heartMethods` — Tâm Pháp Tu Luyện (Thổ), 3 Hộp Võ Công & Bị Động

### 4.1. Ô 1 — Tâm Pháp Tu Luyện Thuộc Phái (`Bất Biến` theo Chương #5)

| ID Nội Bộ | Tên Tâm Pháp Ô 1 | Điều kiện sử dụng | Đặc tính Ngũ Căn / Hành Thổ |
|---|---|---|---|
| `wudang_cuu_duong` | **Võ Đang Cửu Dương** | Đệ tử Võ Đang *(Sơ nhập)* | Sinh `Cảm Ngộ` ổn định; tăng đều **Khí + Thể** mỗi Đại Chu Thiên (`1h`), đặt nền tảng Nội Gia Hành Thổ vững chắc. |
| `wudang_thuan_duong_vo_cuc` | **Thuần Dương Vô Cực** | Đệ tử Võ Đang bậc **Nội Môn+** (`sectExclusive: true`) | Tăng mạnh **Khí + Thần + Thể** mỗi Đại Chu Thiên, kích hoạt hệ thống **Độ Thuần `cleanPerfectChuThienCount`** tăng Nội Lực & Nội Công theo thời gian dài hạn. |

### 4.2. Ô 2 — Ba Hộp Tâm Pháp Chiến Đấu 2.5D (`sectExclusive: true` — Tên Gọn 4 Chữ)
Đệ tử Võ Đang mở khóa dần và **tự do đổi qua lại cả `3` Hộp ngoài giao tranh** (Chương #8). Mỗi Hộp tự vận hành chu kỳ `Âm ↔ Dương` riêng:

| Đường Võ Học | ID & Tên Hộp Tâm Pháp | Executor 2.5D Tái Dụng | Bộ `4` Chiêu Chủ Động (`Auto · Tuyệt Kỹ · Thân Pháp · Ngộ Kỹ`) | Điểm nhấn Cây Nút (Chương #9) |
|---|---|---|---|---|
| **1. Đường Kiếm** *(Kiếm Pháp Nội Gia)* | `wudang_thai_cuc_vo_chieu`<br>**Thái Cực Vô Chiêu** | `KiemTuExecutor` *(không phi kiếm)* | • **Auto — *Nhiễu Chỉ Nhu Kiếm*:** Chuỗi `3` nhịp tự đảo cực — nhịp 1–2 đẩy **`Âm`**, nhịp 3 đâm thẳng đẩy **`Dương`**, giúp kim Lưỡng Nghi tự xoay đều.<br>• **Tuyệt Kỹ — *Vòng Tròn Thái Cực*:** Vẽ vòng kiếm trước thân đón đòn trong **`1.0s`** (`Âm`); đỡ trúng kích **`Tá Lực Phản Kiếm`** phóng ngược kiếm khí.<br>• **Thân Pháp — *Thê Vân Đạp Không*:** Đạp không **`2` nhịp đổi hướng** vượt kỹ năng mặt đất 2.5D.<br>• **Ngộ Kỹ — *Vô Chiêu Kiếm Ý*:** Tiêu hóa tầng `Thái Cực Ý`, dựng luân kiếm Bát Quái kéo địch vào tâm và xả kiếm khí **Hành Thổ** xuyên Giáp (`Dương`). | Nâng cửa sổ đón đòn (`0.8s → 1.2s`), cộng thêm dải tốc độ `Thê Vân Đạp Không` và chuyển hóa kiếm khí thành lớp Thổ Giáp tạm. |
| **2. Đường Quyền** *(Miên Chưởng & Hổ Trảo)* | `wudang_luong_nghi_hoa_kinh`<br>**Lưỡng Nghi Hóa Kình** | `TheTuExecutor` *(bật cờ `bodyPath`)* | • **Auto — *Võ Đang Miên Chưởng*:** `3` nhịp chưởng mềm (`Âm`) cấy **`Miên Kình`** ẩn dưới da địch, tự nổ nội thương sau **`1.5s`**.<br>• **Tuyệt Kỹ — *Vân Thủ Tá Lực*:** Mở thế Vân Thủ `1.2s` (`Âm`) hóa giải đòn cận chiến, xoay trục đẩy quăng địch kèm phản lực.<br>• **Thân Pháp — *Lãm Tước Phản Bộ*:** Lướt nghiêng lùi tránh mũi nhọn rồi trượt áp sát vào sườn địch.<br>• **Ngộ Kỹ — *Hổ Trảo Tuyệt Hộ*:** Lao chộp khóa cứng mục tiêu (`Dương`), kích nổ toàn bộ tầng **`Miên Kình`** xuyên thẳng Giáp Ngoại Gia. | Cộng dồn trần `Miên Kình`, tăng vùng quét Vân Thủ và gắn **Ấn Thổ** khi kích nổ *Hổ Trảo Tuyệt Hộ*. |
| **3. Đường Khí – Trận** *(Bát Quái & Thất Tiệt)* | `wudang_chan_vo_that_tiet`<br>**Chân Võ Thất Tiệt** | `PhapTuExecutor` *(mở khóa trọn 10 Phản Ứng Ngũ Hành)* | • **Auto — *Thuần Dương Kiếm Khí*:** Phóng kiếm khí tầm trung luân phiên Ấn **Thủy/Kim (`Âm`)** và **Hỏa/Thổ (`Dương`)** tự kích hoạt **10 Phản Ứng Ngũ Hành** (`RealtimeReactionAdapter`).<br>• **Tuyệt Kỹ — *Bát Quái Ngự Khí*:** Cắm Cờ Ấn Bát Quái trên sân 2.5D tạo vùng làm chậm địch & cộng Kháng/Hồi Nội Lực cho đồng minh.<br>• **Thân Pháp — *Hạc Dực Phiêu Diêu*:** Lướt lùi giữ khoảng cách, để lại tàn ảnh Ấn `Âm` nổ chậm khi địch bám theo.<br>• **Ngộ Kỹ — *Bắc Đẩu Thất Tinh*:** Giáng `7` đạo kiếm khí nối qua các Cờ Ấn (`Dương`) — **trong Co-op Bí Cảnh 3 người**, mỗi đồng đội đứng trong vùng trận sẽ cộng hưởng tăng sát thương cho toàn *Thất Tiệt Trận*. | Mở rộng thời gian tồn tại Cờ Ấn, tăng bán kính hợp trận Co-op 3 người và tăng tỷ lệ phản ứng *Tương Sinh* Hành Thổ. |

### 4.3. Bể Bị Động Võ Đang (`PassiveBinding.ts` theo Passive ID + Tag)
| ID Bị Động | Tên Bị Động Võ Đang | Điều kiện mở | Tác dụng thực chiến 2.5D (`seconds`, `WorldCombatRuntime.ts`) |
|---|---|---|---|
| `wd_the_van_nhe_than` | **Thê Vân Khinh Thân** | Cây Nút *Thái Cực Vô Chiêu* | Giảm hồi chiêu `Thân Pháp` và tăng tốc độ di chuyển `2.5s` sau mỗi lần lướt/đạp không. |
| `wd_mien_ly_tang_cham` | **Miên Lý Tàng Châm** | Cây Nút *Lưỡng Nghi Hóa Kình* | Đòn đánh cận chiến tích nội kình gắn **Ấn Thổ** trì hoãn, tự kích nổ xuyên một phần Giáp Ngoại Gia sau `1.5s`. |
| `wd_than_mon_thap_tam` | **Thần Môn Đoạt Khí** | Tụ Khí Đường | Khi đón đòn `Tá Lực` thành công hoặc đánh chí mạng vào sườn, khóa chiêu `Tuyệt Kỹ` của địch trong `1.2s` (`ICD 8s`). |
| `wd_bat_quai_ho_the` | **Bát Quái Thổ Giáp** | Cây Nút *Chân Võ Thất Tiệt* | Chuyển một phần Nội Công Hành Thổ thành **Thổ Giáp (`EntityVitalsSystem`)** ổn định khi đang giữ `Thái Cực Ý ≥ 4`. |
| `wd_thuan_duong_hoi_khi` | **Thuần Dương Sinh Tức** | Bậc Nội Môn+ | Tăng tốc độ hồi **Nội Lực** khi đứng yên hoặc không rơi vào trạng thái `Lệch Cực`. |
| `wd_that_tiet_dong_tam` | **Thất Tiệt Đồng Tâm** | Tử Tiêu Cung | Trong tổ đội **Co-op Bí Cảnh / Hộ Tiêu**, tăng sát thương kỹ năng & Kháng cho bản thân và đồng minh ở gần bán kính trận. |

---

## 5. Hợp Đồng `ranksAndDuties` — Chức Vị Tử Tiêu Cung & Hiệp Nghĩa Tâm

1. **Thang Chức Vị Thống Nhất (`4` bậc):**
   - **Ngoại Sơn Đệ Tử** *(Nhập môn)* → **Tử Tiêu Đạo Sĩ** *(Nội Môn — mở *Thuần Dương Vô Cực*)* → **Chân Võ Hộ Pháp** *(Mở Hộp thứ 2–3 & Chân Võ Đài)* → **Chân Truyền Chấp Sự** *(Cố vấn Kim Đỉnh & full Tàng Kinh Tử Tiêu)*.
2. **Hoạt Động Tuần & Thưởng Sơn Môn:**
   - *Tuần Sơn Hành Hiệp*, *Hộ Tiêu Trường An / Nam Nham* & *Săn Truy Nã*: dùng **`0` Thể Lực**, tích **`Hiệp Nghĩa Tâm`** + Điểm Cống Hiến Sơn Môn.
   - Đấu trường luyện *Thái Cực* / *Thất Tiệt* lặp lại có rương thưởng `1× / 2× / 3×` dùng **`ClaimResourcePool` (`24h`)**.
   - Tuân thủ **Chương #11 (`0 equipmentRolls`)**: **KHÔNG rơi trang bị hoàn chỉnh** — thưởng Phôi rèn, Bản Vẽ Bộ, Ngọc Khảm Bảo Thạch, Thảo Dược, Ngân Lượng, **Danh Hiệu (`PlayerTitleTypes.ts`)** và Đạo Bào Tử Tiêu tùy chọn (không đụng Gacha Ngoại Trang Ch. #15).

---

## 6. Hợp Đồng `betrayalPolicy` — Trụ Trận Hoàn Tục vs Án `Phản Phái`

| Đường rời Võ Đang | Điều kiện thực hiện | Hậu quả đối với Nhân Vật & Thế Giới 2.5D |
|---|---|---|
| **1. Rời Phái Hợp Pháp** *(Không dính Phản Đồ)* | • `satKhi === 0`, nộp lại Tín Vật tại Tử Tiêu Cung.<br>• **Trụ vững đủ `60 giây`** trong bài khảo nghiệm **`Chân Võ Thất Tiệt Trận`** *(đấu trường né & tá lực trước 7 kiếm trận — không phải hạ gục sư huynh)*. | • Trở về **`Vô Môn Vô Phái` (`martialSectId = null`)** trong sạch, **không** gắn `betrayalRecord`.<br>• Khóa quyền sử dụng bộ Tâm Pháp Ô 1/Ô 2 mang `sectExclusive: true` của Võ Đang *(đóng băng tầng Độ Thuần riêng phái khi rời)*. |
| **2. `Phản Phái` / Phế Công Trục Xuất** *(Án Tống Thanh Thư / Trương Triệu Trọng)* | • Bỏ trốn khỏi sư môn không qua `Chân Võ Thất Tiệt Trận`.<br>• Hoặc cố tình bật PK **Cướp Tiêu** hại người vô tội nhiều lần sau khi đã bị cảnh cáo lần 1 (vỡ Thuần Dương Vô Cực). | • **Vỡ sạch `cleanPerfectChuThienCount = 0`**, xóa Chức Vị & Cống Hiến, **khóa vĩnh viễn** toàn bộ Tâm Pháp `sectExclusive: true` của Võ Đang.<br>• Khắc **`betrayalRecord`** vĩnh viễn vào **Minh Ký** đời hiện tại.<br>• NPC Tử Tiêu Cung chuyển **thù địch / truy sát** tại địa phận Núi Võ Đang, khóa `relay_vo_dang_tu_tieu`, chịu `cooldown` & thử thách nghi kỵ khi xin vào phái mới. |

---

## 7. Hợp Đồng Dữ Liệu `validatePersistedState` & Luật Cô Lập A13 (`Save v100+`)

### 7.1. Slice Trạng Thái Riêng Trong `MartialSectState`
Chỉ lưu dữ liệu gốc sở hữu; mọi chỉ số trong trận (`equilibrium`, `thaiCucYStacks`, trạng thái `Lệch Cực`) là trạng thái thực chiến tạm thời tại `WorldCombatRuntime`:

```typescript
export interface VoDangPersistedState {
  readonly sectElement: 'earth';
  readonly cleanPerfectChuThienCount: number; // Cap by realm: 3 / 10 / 30 / 90
  readonly hiepNghiaTam: number;
  readonly martialPathMasteryFlags: {
    readonly kiemUnlocked: boolean;           // Thái Cực Vô Chiêu
    readonly quyenUnlocked: boolean;          // Lưỡng Nghi Hóa Kình
    readonly khiTranUnlocked: boolean;        // Chân Võ Thất Tiệt
  };
  readonly taoHeartShattered: boolean;        // Bị vỡ Thuần Dương vì Cướp Tiêu dính Sát Khí
  readonly satKhiOffenseCount: number;        // Số lần phạm Sát Khí vô tội (2+ -> Phế Công Trục Xuất)
  readonly lawfulExitCleared: boolean;        // Đã trụ 60s Chân Võ Thất Tiệt Trận để rời sạch
}
```

### 7.2. Ràng Buộc Bảo Toàn Luật tại `public._check_save_payload` (`v100+`) & `MartialSectKit`
1. **Ràng buộc Slice & Trần Độ Thuần (SQL + Validator TypeScript):**
   - `cleanPerfectChuThienCount` phải nằm trong `[0, realmCap]` (`mortal: 3`, `qi_refining: 10`, `foundation_establishment: 30`, `golden_core: 90`).
   - Nếu `taoHeartShattered === true`, buộc `cleanPerfectChuThienCount === 0` và khóa hiệu lực `Tá Lực Đả Lực` cho tới khi chuộc lỗi hoặc tái khởi.
   - `martialSectId !== 'vo_dang'` ⇒ chặn trang bị toàn bộ Tâm Pháp Ô 1/Ô 2 và Bị Động có `sectExclusive: 'vo_dang'`.
2. **Đường Ranh Cô Lập Luật A13:**
   - Toàn bộ code đặc thù đặt trong **`src/core/sect/modules/vo-dang/`**, đăng ký qua `MartialSectRegistry`.
   - `WorldCombatRuntime.ts`, `EntityVitalsSystem.ts`, `OfflineProgressSystem.ts` và `PkAuthority` chỉ tiêu thụ interface chung của `MartialSectKit` (`onCombatEquilibriumSkillCast`, `resolveDelayedParryHook`, `onPerfectChuThienSettled`, `onSatKhiViolation`) — **0 dòng `if (sectId === 'vo_dang')`** ngoài module.
