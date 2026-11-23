# Phụ Lục 17D — Đặc Tả Môn Phái #3: Ngũ Độc Giáo (`Hành Mộc · Tà Phái`)

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — **Hành Mộc 木 · Tà Phái đầu tiên**; chốt 3 Hộp `Kim Xà Tỏa Hồn · Hàm Sa Xạ Ảnh · Vạn Cổ Thực Tâm` và cơ chế `Ngũ Cổ Độc Dẫn · Bản Mệnh Cổ · Độc Chướng Nội Thân`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Liên kết kiến trúc & nguồn:**
  - Khung hợp đồng cô lập `MartialSectModule` / Luật A13 & Bảng 5 Phái Ngũ Hành: [17-martial-sects-kim-dung.md](./17-martial-sects-kim-dung.md)
  - Hồ sơ sử liệu Kim Dung (*Tiếu Ngạo Giang Hồ* Mục #8 Phần B & *Bích Huyết Kiếm* Mục #4 Phần B): [17a-kim-dung-sects-encyclopedia.md](./17a-kim-dung-sects-encyclopedia.md)
  - Đối chiếu Môn Phái Chính Đạo (#1 Kim · #2 Thổ): [17b-sect-01-thieu-lam.md](./17b-sect-01-thieu-lam.md), [17c-sect-02-vo-dang.md](./17c-sect-02-vo-dang.md)
  - Giao thức 3 Tâm Pháp, Bộ 4 Chiêu 2.5D & Bể Bị Động: [Chương #5](./05-cultivation-realms-heart-methods.md), [Chương #8](./08-martial-arts-combat-heart-methods.md), [Chương #9](./09-node-tree-hanhdao-talents.md)
  - Luật Thể Lực `24h`, Không Rơi Trang Bị, 5 Nghề, Gacha & PvP Cướp Tiêu: [Chương #11](./11-enemies-dungeons-drops-stamina.md), [Chương #14](./14-professions-production-market.md), [Chương #15](./15-quests-gacha-achievements-audio.md), [Chương #16](./16-multiplayer-and-map-studio.md)

---

## 1. Hợp Đồng `identity` — Sơn Môn 2.5D & Danh Sách NPC Chuẩn Kim Dung

| Thuộc tính | Giá trị chốt (`v2.2`) | Ghi chú kiến trúc |
|---|---|---|
| **`sectId`** | `'ngu_doc'` | Đăng ký duy nhất qua `MartialSectRegistry`; lõi game không nhánh cứng `if (sectId === 'ngu_doc')`. |
| **`sectElement`** | **`'wood'` (`Hành Mộc 木`)** | Đứng vai **Mộc** trong **Ngũ Hành 5 Môn Phái Mở Màn**: cổ độc rừng sâu, sinh sôi rút cạn tạng phủ — khắc chế tự nhiên Tank/Hồi máu (Mộc khắc Thổ). |
| **Tên hiển thị** | **Ngũ Độc Giáo *(Ngũ Tiên Giáo)*** | **Tà Phái / Độc Tông Miêu Cương**, hành sự quỷ bí, trọng thực lực & Dĩ Độc Công Độc. |
| **Sơn môn 2.5D** | **Vạn Độc Quật — Rừng Sâu Miêu Cương (Vân Nam)** | Dựng bằng Map Creation Studio R2/R3 + bộ asset [6b238796](conversation://6b238796-fd6f-4979-b257-1cbd6aafb3d5). |
| **Dịch Trạm WWM** | **`relay_mieu_cuong_van_doc`** | **Đặc quyền Tà Phái:** Đệ tử Ngũ Độc **vẫn dùng được Dịch Trạm về Quật ngay cả khi mang `Sát Khí > 0`** *(trong khi Dịch Trạm Thành Trấn Chính Đạo vẫn khóa theo Chương #16)*. Khóa khi mang án `Phản Giáo`. |

### 1.1. Bố Cục `5` Phân Khu Sơn Môn 2.5D (Map Studio R2/R3)
1. **Thử Độc Nhai & Độc Chướng Lâm** *(Vùng Khảo Nghiệm)* — Rừng chướng khí rậm rạp với thảo mộc độc tự nhiên, nơi Tán Tu vượt chặng đầu khảo nghiệm nhập giáo.
2. **Ngũ Tiên Tổng Đàn** *(An toàn Tà Phái)* — Điện thờ Ngũ Độc của Giáo Chủ, nơi tiếp nhận đệ tử mới (kể cả kẻ đang tên Đỏ), sửa trang bị/giao dịch nội bộ cho kẻ mang `Sát Khí` và nhận lệnh săn đối địch.
3. **Vạn Cổ Dưỡng Trùng Quật** *(An toàn Tà Phái)* — Khu vực nuôi `Bản Mệnh Cổ` (`0` Thể Lực), chọn 1 trong 5 cổ trùng và nạp nguyên liệu thảo mộc / dược liệu duy trì trạng thái *Cổ Sung Mãn*.
4. **Thủy Ngân Độc Lư & Mật Tửu Phường** *(An toàn Tà Phái)* — Nơi bào chế *Giải Cổ Đan* và ủ ***Ngũ Bảo Hoa Mật Tửu*** (kết hợp **Lâm Nông – Mộc**, **Y Sư – Thủy** và **Tửu Sư – Hỏa**).
5. **Kim Xà Huyền Động** *(Đấu trường Khảo Nghiệm Riêng)* — Hang cổ chứa *Tam Bảo Trấn Giáo*, nơi thực chiến khảo nghiệm nhập môn và làm đấu trường **`Vạn Độc Thí Luyện`** cho đệ tử xin rút Cổ rời phái hợp pháp.

### 1.2. Hệ Thống NPC Nòng Cốt (`NpcInteractionAuthority.ts`)
- **Giáo Chủ Lam Phượng Hoàng:** Thủ lĩnh Ngũ Tiên Giáo *(Tiếu Ngạo)* — tiếp nhận đệ tử, truyền thụ *Ngũ Tiên Độc Kinh* và phương pháp luyện *Ngũ Bảo Hoa Mật Tửu*.
- **Cựu Giáo Chủ Hà Hồng Dược:** Trấn giữ vùng sâu Miêu Cương, phụ trách kiểm tra thảo mộc quý và nghi thức *Giải Cổ* hoàn tục hợp pháp.
- **Thiếu Giáo Chủ Hà Thiết Thủ:** Truyền nhân *Tam Bảo Trấn Giáo* & *Thiết Câu / Hàm Sa Xạ Ảnh* *(Bích Huyết Kiếm)* — cấp 3 Hộp Tâm Pháp Chiến Đấu & thử thách hộ vệ Kim Xà Huyền Động.
- **Trưởng Lão Tề Vân Ngao:** Giám sát kỷ luật giáo chúng và dẫn đội Ngũ Độc truy sát kẻ **Phản Giáo** bỏ trốn.
- **Thủ Quật Dưỡng Cổ Trưởng Lão:** Quản lý **`Vạn Cổ Dưỡng Trùng Quật`**, hướng dẫn chọn/chuyển `Bản Mệnh Cổ` và cảnh báo ngưỡng `Độc Chướng Nội Thân`.

---

## 2. Hợp Đồng `entryTrial` — Gia Nhập Từ `Vô Môn Vô Phái` *(Mở Cửa Cho Cả Tên Đỏ)*

### 2.1. Điều Kiện Tiên Quyết (`Vô Môn Vô Phái → Ngũ Độc Giáo`)
- Nhân vật đang ở trạng thái **`martialSectId === null`** (*Vô Môn Vô Phái*).
- **KHÔNG yêu cầu `satKhi === 0`:** Khác hoàn toàn với Thiếu Lâm & Võ Đang, Ngũ Độc Giáo **thu nhận cả những kẻ đang mang `Sát Khí > 0` từ Cướp Tiêu** *(miễn không phải người từng mang `betrayalRecord` phản bội chính Ngũ Độc Giáo)*.
- Nếu từng có `betrayalRecord` phản bội một môn phái khác: chỉ cần hết thời gian chờ cơ bản giữa hai phái mà không bị xét nét phẩm hạnh Chính Đạo.

### 2.2. Chuỗi Khảo Nghiệm `Thử Độc Nhập Giáo` (`0` Thể Lực)
1. **Bước 1 — Hái Độc Thảo Qua Chướng Lâm:** Tiến vào *Độc Chướng Lâm* thu thập đủ dược thảo/độc vật trong môi trường chướng khí (dùng chính thuốc giải hoặc thân pháp vượt chướng).
2. **Bước 2 — Thực Chiến Kim Xà Huyền Động:** Đánh bại hộ vệ *Kim Xà Huyền Động* trong giao tranh 2.5D thời gian thực.
3. **Bước 3 — Ẩm Mật Tửu & Nhận Bản Mệnh Cổ:** Uống một chén *Ngũ Bảo Hoa Mật Tửu* trước Ngũ Tiên Tổng Đàn, nhận **Miêu Cương Dẫn Cổ** (Ô 1), chọn **`1` trong `5` `Bản Mệnh Cổ`** để nuôi dưỡng, và chọn **1 trong 3 Hộp Tâm Pháp Chiến Đấu** mở đầu (*Kim Xà Tỏa Hồn* / *Hàm Sa Xạ Ảnh* / *Vạn Cổ Thực Tâm*); 2 hộp còn lại mở tiếp qua Điểm Cống Hiến Sơn Môn.

---

## 3. Hợp Đồng `signatureMechanic` — `Ngũ Cổ Độc Dẫn`, `Bản Mệnh Cổ` & Thanh `Độc Chướng` Hai Lưỡi

### 3.1. Hệ Thống `5` Loại Cổ Ấn Trong Thực Chiến 2.5D (`seconds`, `CombatSystem.applyDotDamage`)
Mọi đòn đánh của 3 Hộp Võ Công Ngũ Độc đều xoay quanh **5 loại Cổ Ấn** thời gian thực (`ARCH-004` / `ARCH-005`):

| Cổ Ấn | Hiệu ứng lên mục tiêu 2.5D | Vai trò chiến thuật |
|---|---|---|
| **1. Kim Xà Cổ** | Sát thương DoT Hành Mộc sắc bén theo giây, cộng dồn tối đa nhiều tầng. | Nguồn rút máu chủ lực ổn định vào mục tiêu đơn & Boss. |
| **2. Xích Yết Cổ** | Làm mục tiêu giảm **Giáp Ngoại Gia & Kháng Ngũ Hành** (`Rating`). | Mở giáp cho cả tổ đội Co-op hoặc chuẩn bị cú kích nổ. |
| **3. Ngô Công Cổ** | Gây **Làm Chậm (`Slow`)** & xác suất giật tê liệt ngắn cắt nhịp di chuyển. | Giữ chân kẻ địch bên trong vùng sương/ổ rắn. |
| **4. Băng Tàm Cổ** | Cắt **`-50%` hiệu lực Hồi Phục / Hút Máu** trên mục tiêu trong thời gian tác dụng. | Khắc tinh trực tiếp của phái trâu bò, Y Sư dược thiện & hút máu. |
| **5. Thiềm Thừ Cổ** | Khi mục tiêu bị hạ gục *(hoặc kích nổ)* sẽ **lan toàn bộ Cổ Ấn đang mang** sang địch xung quanh. | Đòn bẩy dọn bãi quái đông & phá đội hình Co-op / Tiêu đội. |

### 3.2. `Bản Mệnh Cổ` Nuôi Tại Vạn Cổ Quật (`0` Thể Lực)
- Mỗi đệ tử chọn nuôi **`1` loại `Bản Mệnh Cổ`** đại diện cho 1 trong 5 Cổ trên.
- Duy trì trạng thái **`Cổ Sung Mãn`** (`feedingState`) bằng **thảo mộc nền (Lâm Nông — Mộc)** hoặc **dược liệu (Y Sư — Thủy)** tại *Vạn Cổ Dưỡng Trùng Quật* (`0` Thể Lực, tính theo chu kỳ thời gian thực). Khi *Cổ Sung Mãn*, loại Cổ tương ứng được tăng mạnh **hiệu lực dị trạng (`AilmentPotency`)**, thời gian tồn tại và hệ số DoT. Nếu bỏ đói Cổ (`starved`), Cổ vẫn chạy ở mức nền nhưng mất toàn bộ phần cộng hưởng nuôi dưỡng.

### 3.3. Thanh `Độc Chướng Nội Thân` (`docChuong ∈ [0, 100]` — Cơ Chế Hai Lưỡi)
Ngũ Độc là Tà Phái *"lấy thân nuôi độc"*: tung chiêu độc nặng hoặc kích nổ **`≥ 3` loại Cổ cùng lúc** sẽ làm người chơi tích tụ **`Độc Chướng` (`+6 .. +15` điểm/lần)** trong cơ thể:

| Ngưỡng `docChuong` | Trạng thái kích hoạt | Tác động thực chiến 2.5D |
|---|---|---|
| **`0 .. 29`** | **An Tĩnh** | Chiến đấu ở mức nền chuẩn, không cộng hưởng thêm và không phản phệ. |
| **`30 .. 75`** *(Vùng Ngọt)* | **`Độc Thể Hợp Nhất`** | Tăng **`+10%–18%` Sát Thương Độc (DoT + kích nổ)** và **tăng `+20%` Phạm Vi Lan Cổ**. |
| **`> 80`** *(Quá Tải)* | **`Cổ Phản Thệ Chủ`** | Độc trùng quay lại cắn chủ: **tự rút `2.5% MaxHP / giây`** *(kẹp sàn `1 HP` qua `EntityVitalsSystem`)* và **giảm `30%` hiệu lực thuốc hồi máu** từ Y Sư! |

- **Cách xả `Độc Chướng` an toàn:**
  1. Chủ động tung chiêu **`Dẫn Độc Công Tâm`** (truyền thẳng **`20` điểm `Độc Chướng`** từ bản thân sang địch).
  2. Uống ***Ngũ Bảo Hoa Mật Tửu*** (đặc sản phối chế từ Nghề Hỏa/Thủy/Mộc).
  3. Ngoài giao tranh tự giảm dần về `0` hoặc xả sạch tại *Thủy Ngân Độc Lư*.

### 3.4. Bảng Lợi Thật – Hại Thật Khi Gia Nhập Ngũ Độc Giáo (Tà Phái)

| Trục | **LỢI ĐỘC QUYỀN CỦA NGŨ ĐỘC (`TÀ PHÁI`)** | **HẠI / CÁI GIÁ THẬT PHẢI CHỊU** |
|---|---|---|
| **PvP Cướp Tiêu & `Sát Khí`** | • **KHÔNG bị môn quy phạt khi bật PK Cướp Tiêu!**<br>• Khi mang **`Sát Khí > 0`** còn kích nội tại **`Hung Cổ Khát Huyết`** *(tăng `+8%` Sát Thương Độc PvP & `+6%` Tốc Chạy trên Quan Đạo)*.<br>• **`relay_mieu_cuong_van_doc` + Vạn Độc Quật làm nơi trú ẩn Tà Phái:** Vẫn dùng được Dịch Trạm nội bộ, sửa đồ & giao dịch tại Quật ngay cả khi tên Đỏ. | • **Bị Thành Trấn Chính Đạo kỳ thị:** Giá mua tại Thương Hội NPC thành trấn **đắt hơn `+20%`** và không được nhận thưởng danh vọng/ưu đãi phe Chính Đạo.<br>• **Vẫn chịu án `Truy Nã Phạt Mức A` (Chương #16):** Quyền lợi Tà Phái chỉ bảo hộ trong Quật Miêu Cương — hễ bị Hiệp Khách đánh gục ngoài dã ngoại/Quan Đạo vẫn mất **`100%` tang vật cướp + phạt Ngân Lượng + Thiên Lao** bình thường. |
| **Thực chiến 2.5D & 5 Nghề** | • **Trùm DoT, Cắt Hồi Máu & Lan Độc Diện Rộng:** Đánh xuyên Giáp Ngoại Gia bằng sát thương Độc & Ấn Mộc; khắc chế trực diện các build trâu bò/hồi phục (*Võ Đang Thổ / Xuất Gia Thiếu Lâm*).<br>• Phối hợp trọn **5 Nghề Ngũ Hành** (tự do dùng Rượu & tạo cầu tiêu thụ mạnh cho **Lâm Nông Mộc + Y Sư Thủy + Tửu Sư Hỏa**). | • **Thân mỏng ("Giấy") & Chống đỡ yếu:** MaxHP nền, Giáp Ngoại Gia & Kiên Nhẫn thấp hơn rõ so với Thiếu Lâm / Võ Đang — cực dễ vỡ trận nếu bị áp sát dồn sát thương sớm.<br>• **Sát thương trễ + Tự hại & Tốn vật tư:** Cần thời gian rải Cổ + tốn thảo mộc/dược liệu nuôi `Bản Mệnh Cổ`; nếu để `Độc Chướng > 80` sẽ bị *Cổ Phản Thệ Chủ* tự rút máu liên tục. |
| **Rời Phái & Phản Giáo** | • **Cửa vào dễ tính:** Nhận cả người đang mang `Sát Khí`, khảo nghiệm nhập giáo nhanh gọn không rào cản Chính Đạo. | • **Cửa rời phái tàn khốc:** Không có tỷ thí nhẹ — muốn rời sạch bắt buộc nộp vật tư giải độc, uống **`Giải Cổ Đan` & vượt `Vạn Độc Thí Luyện`** rút sạch Bản Mệnh Cổ; bỏ trốn **Phản Giáo** bị gắn debuff **`Vạn Cổ Phản Phệ`** & bị giáo chúng Miêu Cương truy sát! |
| **Ngoại Trang Gacha (Ch. #15)** | • **Không khóa Ngoại Trang Gacha Full Model Swap.** *(Trang phục Miêu Cương Ngũ Tiên chỉ là thưởng danh dự tùy chọn.)* | — |

---

## 4. Hợp Đồng `heartMethods` — Tâm Pháp Tu Luyện (Mộc), 3 Hộp Võ Công & Bị Động

### 4.1. Ô 1 — Tâm Pháp Tu Luyện Thuộc Phái (`Bất Biến` theo Chương #5)

| ID Nội Bộ | Tên Tâm Pháp Ô 1 | Điều kiện sử dụng | Đặc tính Ngũ Căn / Hành Mộc |
|---|---|---|---|
| `ngudoc_mieu_cuong_dan_co` | **Miêu Cương Dẫn Cổ** | Đệ tử Ngũ Độc *(Sơ nhập)* | Sinh `Cảm Ngộ` ổn định; tăng đều **Mẫn + Khí** mỗi Đại Chu Thiên (`1h`), hỗ trợ tốc độ ra đòn & giữ cân bằng Cổ sơ cấp. |
| `ngudoc_ngu_tien_doc_kinh` | **Ngũ Tiên Độc Kinh** | Đệ tử Ngũ Độc bậc **Cổ Sư+** (`sectExclusive: true`) | Tăng mạnh **Khí + Mẫn + Thần** mỗi Đại Chu Thiên, đẩy cao **`AilmentPotencyRating`** & giảm nhẹ tốc độ tăng `Độc Chướng` ngoài vùng ngọt. |

### 4.2. Ô 2 — Ba Hộp Tâm Pháp Chiến Đấu 2.5D (`sectExclusive: true` — Tên Gọn 4 Chữ)
Đệ tử Ngũ Độc mở khóa dần và **tự do đổi qua lại cả `3` Hộp ngoài giao tranh** (Chương #8):

| Đường Võ Học | ID & Tên Hộp Tâm Pháp | Executor 2.5D Tái Dụng | Bộ `4` Chiêu Chủ Động (`Auto · Tuyệt Kỹ · Thân Pháp · Ngộ Kỹ`) | Điểm nhấn Cây Nút (Chương #9) |
|---|---|---|---|---|
| **1. Đường Tiên – Câu** *(Nhuyễn Tiên & Thiết Câu)* | `ngudoc_kim_xa_toa_hon`<br>**Kim Xà Tỏa Hồn** | `ThaiHuyenExecutor` | • **Auto — *Ngô Công Liên Hoàn*:** Quất roi mềm 3 nhịp tầm trung, cấy **`Ngô Công Cổ`** (Làm chậm) & **Ấn Mộc**.<br>• **Tuyệt Kỹ — *Thiết Câu Câu Hồn*:** Phóng móc xích sắt kéo mục tiêu về phía trước mặt, trói chân **`1.0s`** và cấy **`Kim Xà Cổ`**.<br>• **Thân Pháp — *Xà Ảnh Du Thân*:** Lướt uốn lượn né đòn định hướng, để lại vệt khí độc trên đường lướt.<br>• **Ngộ Kỹ — *Vạn Xà Phược Trận*:** Quất roi tạo **Ổ Rắn Độc 2.5D** tại vùng chỉ định, rút máu DoT liên hoàn và giữ chân kẻ địch bên trong. | Tăng cự ly kéo của *Thiết Câu Câu Hồn*, kéo dài thời gian Ổ Rắn và biến `Bản Mệnh Cổ` thành hiệu ứng kích hoạt kép trên đòn móc xích. |
| **2. Đường Ám Khí – Cổ** *(Ống Châm & Cổ Trận)* | `ngudoc_ham_sa_xa_anh`<br>**Hàm Sa Xạ Ảnh** | `PhapTuExecutor` *(mở khóa trọn 10 Phản Ứng Ngũ Hành)* | • **Auto — *Vô Ảnh Độc Châm*:** Bắn châm độc tầm xa không lộ thế, cấy **`Xích Yết Cổ`** (Giảm Giáp/Kháng) & **Ấn Mộc**.<br>• **Tuyệt Kỹ — *Băng Tàm Phun Sương*:** Rải sương độc **`5s`** trên mặt đất cắt **`-50%` hồi máu** & dễ kích phản ứng **Mộc–Thủy / Mộc–Hỏa** (`RealtimeReactionAdapter`).<br>• **Thân Pháp — *Thiềm Ảnh Độn Bộ*:** Bật lùi xa tạo khoảng trống, đặt **`Thiềm Thừ Cổ`** nổ lan độc khi địch lao vào truy kích.<br>• **Ngộ Kỹ — *Hàm Sa Mãn Thiên*:** Xả mưa kim độc hình quạt rộng — mọi mục tiêu có **`≥ 3` loại Cổ** lập tức kích lan toàn bộ Cổ sang các địch gần kề. | Mở rộng góc quạt *Hàm Sa Mãn Thiên*, tăng hệ số kích phản ứng Tương Khắc Hành Mộc và tăng trần số tầng Cổ tối đa. |
| **3. Đường Chưởng – Trảo** *(Áp Sát & Xả Độc Chướng)* | `ngudoc_van_co_thuc_tam`<br>**Vạn Cổ Thực Tâm** | `KiemTuExecutor` *(không phi kiếm)* | • **Auto — *Xích Yết Độc Trảo*:** 3 nhịp trảo áp sát cự ly ngắn cực nhanh, cấy **`Kim Xà Cổ`** + **`Xích Yết Cổ`**.<br>• **Tuyệt Kỹ — *Dẫn Độc Công Tâm*:** Chuyển trực tiếp **`20` điểm `Độc Chướng`** từ bản thân sang mục tiêu — vừa cứu mình khỏi ngưỡng `> 80` vừa gây nổ sát thương Mộc nặng.<br>• **Thân Pháp — *U Minh Mị Ảnh*:** Lướt xuyên qua mục tiêu ra sau lưng kẻ đang trúng Độc, nhận **Xuyên Giáp / Bạo Kích ngắn `2.5s`**.<br>• **Ngộ Kỹ — *Ngũ Độc Quy Nguyên*:** Kích nổ tức thời toàn bộ lượng DoT Cổ đang đếm trên mục tiêu thành `1` cú Nội Thương chí mạng; nếu hạ gục được mục tiêu sẽ hồi ngay hồi chiêu **`Dẫn Độc Công Tâm`**. | Giảm hồi chiêu *Dẫn Độc Công Tâm*, cộng thêm bạo kích lên mục tiêu có `≥ 3` Cổ và hút lại một phần HP nhỏ khi *Ngũ Độc Quy Nguyên* kết liễu địch. |

### 4.3. Bể Bị Động Ngũ Độc (`PassiveBinding.ts` theo Passive ID + Tag)
| ID Bị Động | Tên Bị Động Ngũ Độc | Điều kiện mở | Tác dụng thực chiến 2.5D (`seconds`, `WorldCombatRuntime.ts`) |
|---|---|---|---|
| `nd_ngu_co_cong_huong` | **Ngũ Cổ Cộng Hưởng** | Cây Nút *Kim Xà Tỏa Hồn* | Mỗi loại Cổ khác nhau đang tồn tại trên cùng một mục tiêu tăng thêm `+4%` sát thương DoT mục tiêu đó nhận phải. |
| `nd_thien_doc_bat_xam` | **Thiên Độc Bất Xâm** | Cây Nút *Ngũ Tiên Độc Kinh* | Tăng mạnh **Kháng Dị Trạng** trước độc/DoT của địch và giảm mức máu mất từ `Cổ Phản Thệ Chủ`. |
| `nd_thiem_thu_lan_doc` | **Thiềm Thừ Lan Độc** | Cây Nút *Hàm Sa Xạ Ảnh* | Khi kích nổ `Thiềm Thừ Cổ` hoặc hạ gục mục tiêu trúng Độc, tăng bán kính lan Cổ và gắn thêm `1` tầng `Xích Yết Cổ`. |
| `nd_kim_xa_moc_xich` | **Kim Xà Móc Xích** | Tụ Khí Quật | Địch bị hiệu ứng *Làm Chậm* hoặc *Trói Chân* chịu thêm sát thương Xuyên Kháng từ kỹ năng Hành Mộc. |
| `nd_bang_tam_tuyet_mach` | **Băng Tàm Tuyệt Mạch** | Cây Nút *Vạn Cổ Thực Tâm* | Nâng hiệu ứng giảm hồi máu của `Băng Tàm Cổ` và giảm lượng khiên/Hộ Thể mục tiêu nhận được khi đang dính Cổ. |
| `nd_di_doc_cong_doc` | **Dĩ Độc Công Độc** | Bậc Cổ Sư+ | Khi đang giữ `Độc Chướng` trong Vùng Ngọt (`30–75`), nhận thêm `AilmentPotencyRating` và hồi nhẹ Nội Lực mỗi lần DoT nhảy sát thương. |

---

## 5. Hợp Đồng `ranksAndDuties` — Chức Vị Ngũ Tiên & Hoạt Động Miêu Cương

1. **Thang Chức Vị Thống Nhất (`4` bậc):**
   - **Thử Độc Giáo Đồ** *(Nhập môn)* → **Cổ Sư Miêu Cương** *(Mở *Ngũ Tiên Độc Kinh* & tối ưu nuôi Bản Mệnh Cổ)* → **Ngũ Tiên Đường Chủ** *(Mở Hộp thứ 2–3 & Độc Lư bậc cao)* → **Hộ Pháp Thánh Đàn** *(Full quyền lợi Tàng Cổ Quật & nhiệm vụ săn đối địch).*
2. **Hoạt Động Tuần & Thưởng Tà Phái:**
   - *Thu Độc Thảo Miêu Cương*, *Nuôi Bản Mệnh Cổ*, *Thử Độc Quật* & *Săn Kẻ Đối Địch / Cướp Tiêu*: dùng **`0` Thể Lực**, trả Điểm Cống Hiến Sơn Môn + vật tư giải độc / nguyên liệu Cổ.
   - Đấu trường *Vạn Cổ Huyền Động* lặp lại có rương thưởng `1× / 2× / 3×` dùng **`ClaimResourcePool` (`24h`)**.
   - Tuân thủ **Chương #11 (`0 equipmentRolls`)**: **KHÔNG rơi trang bị hoàn chỉnh** — thưởng Phôi rèn, Bản Vẽ Bộ, Ngọc Khảm Bảo Thạch, Thảo Dược hiếm, Ngân Lượng, **Danh Hiệu (`PlayerTitleTypes.ts`)** và Miêu Phục tùy chọn (không đụng Gacha Ngoại Trang Ch. #15).

---

## 6. Hợp Đồng `betrayalPolicy` — Giải Cổ Hoàn Tục vs `Phản Giáo`

| Đường rời Ngũ Độc | Điều kiện thực hiện | Hậu quả đối với Nhân Vật & Thế Giới 2.5D |
|---|---|---|
| **1. Rời Phái Hợp Pháp** *(Giải Cổ Trong Sạch)* | • Chuẩn bị vật tư dược liệu giải độc theo yêu cầu của *Hà Hồng Dược*, uống **`Giải Cổ Đan`**. <br>• Vào *Kim Xà Huyền Động* vượt qua **`Vạn Độc Thí Luyện`** để rút sạch `Bản Mệnh Cổ` khỏi kinh mạch *(không để tàn cổ phát tác)*. | • Trở về **`Vô Môn Vô Phái` (`martialSectId = null`)** trong sạch, **không** gắn `betrayalRecord` và không dính debuff lâu dài.<br>• Khóa quyền sử dụng toàn bộ Tâm Pháp Ô 1/Ô 2 & Bị Động mang cờ **`sectExclusive: true`** của Ngũ Độc. |
| **2. `Phản Giáo` / Phản Đồ Độc Tông** *(Bỏ Trốn Không Giải Cổ)* | • Chủ động bấm **Phản Phái** bỏ trốn khi chưa uống *Giải Cổ Đan* & qua *Vạn Độc Thí Luyện*. | • Xóa sạch Chức Vị, Điểm Cống Hiến & **khóa vĩnh viễn** toàn bộ tài sản `sectExclusive: true` của Ngũ Độc.<br>• Dính debuff dài hạn **`Vạn Cổ Phản Phệ`** *(giảm chỉ số / rút nhẹ HP khi giao tranh trong thời gian chờ hoặc tới khi tìm được Y Sư / kỳ ngộ giải trừ)*.<br>• Khắc **`betrayalRecord`** vĩnh viễn vào **Minh Ký** đời hiện tại; khóa `relay_mieu_cuong_van_doc`; Ngũ Tiên giáo chúng truy sát và chịu `cooldown` + thử thách nghi kỵ khi xin vào phái mới. |

---

## 7. Hợp Đồng Dữ Liệu `validatePersistedState` & Luật Cô Lập A13 (`Save v100+`)

### 7.1. Slice Trạng Thái Riêng Trong `MartialSectState`
Chỉ lưu dữ liệu gốc sở hữu; thanh `docChuong` trong giao tranh và hiệu ứng Cổ Ấn đang gắn lên quái được giữ tại `WorldCombatRuntime` (còn trạng thái nuôi Cổ theo đồng hồ thực dùng timestamp chuẩn `TimeAuthority`):

```typescript
export type NguDocAncientBugType =
  | 'kim_xa'
  | 'xich_yet'
  | 'ngo_cong'
  | 'bang_tam'
  | 'thiem_thu';

export interface NguDocPersistedState {
  readonly sectElement: 'wood';
  readonly natalBugType: NguDocAncientBugType;
  readonly natalBugFedUntilMs: number;       // Timestamp hết hạn Cổ Sung Mãn (UTC ms)
  readonly martialPathMasteryFlags: {
    readonly tienCauUnlocked: boolean;       // Kim Xà Tỏa Hồn
    readonly amKhiUnlocked: boolean;         // Hàm Sa Xạ Ảnh
    readonly chuongTraoUnlocked: boolean;    // Vạn Cổ Thực Tâm
  };
  readonly antiVenomDesertionDebuffActive: boolean; // Phản Giáo chưa giải Vạn Cổ Phản Phệ
  readonly lawfulExitCleared: boolean;       // Đã uống Giải Cổ Đan & qua Vạn Độc Thí Luyện
}
```

### 7.2. Ràng Buộc Bảo Toàn Luật tại `public._check_save_payload` (`v100+`) & `MartialSectKit`
1. **Ràng buộc Slice & Nghiệp Vụ Tà Phái (SQL + Validator TypeScript):**
   - `natalBugType` bắt buộc nằm trong `5` giá trị hợp lệ của `NguDocAncientBugType`; `natalBugFedUntilMs` phải là timestamp hợp lệ (`>= 0`), không vượt trần thời gian nuôi tối đa cho phép tại Quật.
   - `martialSectId !== 'ngu_doc'` ⇒ chặn trang bị toàn bộ Tâm Pháp Ô 1/Ô 2 và Bị Động có `sectExclusive: 'ngu_doc'`.
2. **Đường Ranh Cô Lập Luật A13:**
   - Toàn bộ định nghĩa, cây nút, phép tính 5 Cổ Ấn, nuôi `Bản Mệnh Cổ` và `docChuong` đặt gọn trong **`src/core/sect/modules/ngu-doc/`**, đăng ký qua `MartialSectRegistry`.
   - Hệ thống Dịch Trạm, Thương Hội, `WorldCombatRuntime.ts` và `PkAuthority` **CHỈ gọi qua interface tổng quát của `MartialSectKit`** (`canUseSectRelayWhileRedName`, `getTownMerchantPriceMultiplier`, `resolveSatKhiCombatBonus`, `resolveSectAilmentHooks`) — **0 dòng `if (sectId === 'ngu_doc')`** ngoài module.
