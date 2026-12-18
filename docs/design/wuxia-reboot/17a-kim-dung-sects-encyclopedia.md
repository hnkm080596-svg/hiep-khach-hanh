# Phụ Lục 17A — Bách Khoa Toàn Thư Môn Phái & Thế Lực Võ Lâm Kim Dung (Toàn Timeline 15 Bộ)

- **Trạng thái:** ✅ Đồng bộ `v3.1.1 — Unified Wuxia` (bảo toàn 100% sử liệu Kim Dung 15 bộ; cập nhật liên kết kiến trúc sang `5 Thiên Hướng` *《下一站江湖Ⅰ》* & `6 Lục Nghệ 0..200`)
- **Baseline đối chiếu:** `SAVE_SCHEMA_VERSION = 3` (`1 Chủ + 1..3 Phụ Tâm Pháp` · `MartialSectRegistry` Rule A13 · Tán Công hoàn `80%` trên `netPaidInsight`)
- **Liên kết kiến trúc:** Phụ lục dữ liệu nguồn trực tiếp cho [Chương #17 — Hệ Thống Môn Phái Võ Lâm (Kim Dung)](./17-martial-sects-kim-dung.md) và [README.md](./README.md)
- **Phạm vi kiểm chứng:** Toàn bộ **15 bộ tiểu thuyết Kim Dung** dọc dòng thời gian (*Xuân Thu → Đường/Tây Vực → Bắc Tống → Nam Tống → Nguyên mạt Minh sơ → Minh → Thanh*), đã đối chiếu sử liệu Việt – Hán qua tra cứu thực tế.

---

## Hệ Phân Loại Chuẩn Cho Game Cao Võ Kiếm Hiệp `v3.1.1` (2 Trục Độc Lập)

Để đưa dần từng môn phái vào kiến trúc **`MartialSectKit` / `MartialSectRegistry`** ([Chương #17](./17-martial-sects-kim-dung.md)) mà không rập khuôn công nghiệp, mọi thực thể trong bách khoa này được phân loại theo **2 trục độc lập**:

### Trục 1 — 6 Hệ Hình Thế Lực (`World Archetype`)
1. **Danh Môn Chính Phái** (*Phật – Đạo – Ngũ Nhạc – Chính phái vùng biên*)
2. **Ma Giáo / Tà Phái / Độc Tông** (*Nhật Nguyệt, Tinh Túc, Huyết Đao, Ngũ Độc...*)
3. **Ẩn Thế / Kỳ Môn / Tuyệt Học Đơn Truyền** (*Tiêu Dao, Cổ Mộ, Hiệp Khách Đảo, Kiếm Trủng, Thiết Kiếm Môn...*)
4. **Bang Hội / Hội Kín / Nghĩa Quân & Tiêu Cục** (*Cái Bang, Thiên Địa Hội, Hồng Hoa Hội, Phúc Uy, Thiết Chưởng Bang...*)
5. **Thế Gia / Hoàng Tộc Võ Lâm** (*Đoàn Thị Đại Lý, Cô Tô Mộ Dung, Hồ Gia, Miêu Gia, Đào Hoa Đảo / Bạch Đà Sơn...*)
6. **Triều Đình / Dị Vực / Ngoại Bang** (*Đại Liêu, Tây Hạ Nhất Phẩm Đường, Thổ Phồn Mật Tông, Nhữ Dương Vương Phủ, Hồi Bộ...*)

### Trục 2 — 3 Hạng Vai Trò Triển Khai Game (`Rollout Tier`)
- **Hạng 1 — Phái Người Chơi Chính (`Core Playable Sects`):** Sở hữu đầy đủ Sơn Môn WS3D, chuỗi khảo nghiệm nhập môn từ **Vô Môn Vô Phái**, `signatureMechanic` độc bản, bộ Tâm Pháp Trấn Phái `sectExclusive: true` (mở Võ Kỹ Rời theo Khóa Vũ Khí & `5 Thiên Hướng`), hệ thống chức vị & cơ chế Phản Phái.
- **Hạng 2 — Phái Phụ / Nhánh Chuyển Phái / Kỳ Ngộ Ẩn Thế (`Sub-Sects & Secret Lineages`):** Cung cấp bí kíp Chủ/Phụ Tâm Pháp, Đặc Kỹ hoặc Võ Kỹ qua kỳ ngộ hiếm, hoặc hỗ trợ **`6` Lục Nghệ (`0..200`), Dưỡng Thành & Tiểu Viện Gia Viên 3D** (Y–Độc, Hộ Tiêu PvE, Công Tượng, Tửu–Cầm–Kỳ...).
- **Hạng 3 — Thế Lực NPC / Phó Bản / Chiến Dịch / Sự Kiện (`World Factions & Bosses`):** Làm phe đối địch chiến dịch, chủ quản Bí Cảnh Co-op / `Smart Assist AI`, hoặc sự kiện giang hồ trên Thế Giới Mở.

---

## PHẦN A — GIAI ĐOẠN XUÂN THU → BẮC TỐNG → NAM TỐNG → NGUYÊN MẠT MINH SƠ (5 BỘ ĐẦU: `55` MỤC)

## GIAI ĐOẠN I: XUÂN THU — *VIỆT NỮ KIẾM* (越女劍)

### 1. Mạch Kiếm A Thanh / Việt Quốc Kiếm Sĩ (越女阿青 / 越國劍士)
1. **Tên môn phái:** Không thành lập môn phái chính thức; là nguồn khởi thủy của **Việt Nữ Kiếm** (越女劍 / Việt Quốc Kiếm Sĩ 越國劍士)
2. **Tác phẩm & Mốc thời đại:** *Việt Nữ Kiếm* — Cuối thời Xuân Thu (cuộc tranh bá Ngô – Việt)
3. **Sơn môn / Địa bàn:** Vùng núi non nước Việt (đất Cối Kê / Việt Quốc)
4. **Tổ sư & Nhân vật tiêu biểu:** **A Thanh** (阿青 — thiếu nữ chăn dê ngộ đạo cùng **Bạch Công Công** 白公公 tức Bạch Viên); **Phạm Lãi** (范蠡 — người thu nhận & tổ chức truyền thụ cho quân Việt); nhóm **80 Việt Quốc kiếm sĩ** học được "thần kiếm ảnh tử" (cùng truyền nhân đời sau xa xôi là Hàn Tiểu Oánh trong *Anh Hùng Xạ Điêu* dùng *Việt Nữ Kiếm Pháp*, dù thực chất chỉ là chiêu thức hữu hình).
5. **Phân loại phe phái & Môn quy:** Ẩn thế kỳ nhân / Thế lực quân sự Việt Quốc. Không môn quy; A Thanh ngộ kiếm hoàn toàn từ bản năng tự nhiên khi đùa nghịch gậy trúc với Bạch Viên, không chữ nghĩa, không sư thừa.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Việt Nữ Kiếm Pháp** (cảnh giới *Vô chiêu*, nhanh vượt ngưỡng phản xạ thị giác con người); binh khí: **nhành trúc / gậy trúc** (A Thanh) hoặc thanh đồng kiếm (Việt sĩ); nội công chưa phân hệ (thuần chân khí & thân pháp bản năng thiên nhiên).
7. **`signatureMechanic`:** Tích lũy *"Kiếm Ý Bản Năng"* thông qua né đòn và nhịp tấn công liên tục; khi đầy thanh sẽ mở trạng thái *Vô Chiêu*, tăng cực đại tốc độ ra đòn và xuyên giáp tập thể, nhưng bị xóa sạch nhịp nếu dính khống chế cứng.

### 2. Ngô Quốc Kiếm Sĩ (吳國劍士)
1. **Tên môn phái:** **Ngô Quốc Kiếm Sĩ / Kiếm Khách Nước Ngô** (吳國劍士)
2. **Tác phẩm & Mốc thời đại:** *Việt Nữ Kiếm* — Cuối thời Xuân Thu
3. **Sơn môn / Địa bàn:** Ngô Quốc (giáp giới Ngô – Việt)
4. **Tổ sư & Nhân vật tiêu biểu:** Các kiếm sĩ tinh nhuệ của Ngô vương Phù Sai (vào Việt cung khiêu chiến) và 2.000 giáp sĩ – kiếm sĩ nước Ngô tại Cối Kê. *(Bên lề lịch sử kiếm khí trong truyện còn nhắc đến **Phong Hồ Tử** 風胡子 & **Tiết Chúc** 薛燭 — đệ tử thợ rèn **Âu Dã Tử** 歐冶子).*
5. **Phân loại phe phái & Môn quy:** Thế lực Triều đình – Quân sự ngoại bang (đối trọng Việt Quốc). Tuân theo quân kỷ và binh pháp chiến trận cổ đại.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Kiếm thuật chiến trận kết hợp binh pháp và kiếm trận đồng bộ; binh khí: **thanh đồng kiếm, trường giáo, giáp trụ**.
7. **`signatureMechanic`:** Cơ chế *"Kiếm Trận Quân Cơ"* — càng nhiều đơn vị đồng minh đứng theo đội hình hàng ngang/chữ nhất càng cộng dồn chỉ số phòng ngự và đồng loạt xuất kích phản công.

---

## GIAI ĐOẠN II: BẮC TỐNG — *THIÊN LONG BÁT BỘ* (天龍八部)
*(Kèm lộ trình xuyên suốt sang Nam Tống & Nguyên mạt Minh sơ)*

### 3. Thiếu Lâm Tự / Thiếu Lâm Phái (少林寺 / 少林派)
1. **Tên môn phái:** **Thiếu Lâm Tự / Thiếu Lâm Phái** (少林寺 / 少林派)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống) → *Anh Hùng Xạ Điêu* & *Thần Điêu Hiệp Lữ* (Nam Tống — nhắc gián tiếp qua Thiên Minh/Cửu Dương/Hỏa Công Đầu Đà) → *Ỷ Thiên Đồ Long Ký* (Nguyên mạt Minh sơ)
3. **Sơn môn / Địa bàn:** Chùa Thiếu Lâm, núi Tung Sơn (Thiếu Thất Sơn, Hà Nam)
4. **Tổ sư & Nhân vật tiêu biểu:** **Đạt Ma Tổ Sư** (達摩); Bắc Tống: **Tảo Địa Tăng** (掃地僧), Phương trượng **Huyền Từ**, Huyền Khổ, **Hư Trúc** (ban đầu), Tiêu Viễn Sơn (ẩn tu); Nguyên mạt: **Tứ Đại Thần Tăng** (Không Kiến, Không Văn, Không Trí, Không Tính), **Tam Độ** (Độ Ách, Độ Kiếp, Độ Nạn), **Giác Viễn**, **Thành Côn** (Viên Chân).
5. **Phân loại phe phái & Môn quy:** Chính đạo Thái Sơn Bắc Đẩu. Tuân thủ Ngũ Giới Phật môn, phân cấp nghiêm theo chữ lót (*Huyền – Tuệ – Hư – Không – Viên...*), chia Đạt Ma Đường / La Hán Đường / Tàng Kinh Các; cấm ngoại truyền 72 tuyệt kỹ. *(Lưu ý: thời Nam Tống–Nguyên có nhánh tách ra ở Tây Vực là **Tây Vực Thiếu Lâm 西域少林** do Thủ tọa La Hán Đường **Khổ Tuệ Thiền Sư** 苦慧禪師 lập nên sau biến cố Hỏa Công Đầu Đà, với 3 cao thủ Phan Thiên Canh, Phương Thiên Lao, Vệ Thiên Vọng).*
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Nội công: **Dịch Cân Kinh** (易筋經), Thần Túc Kinh (bản Tân Tu), Kim Chung Tráo, Thiết Bố Sam; **Thiếu Lâm 72 Tuyệt Kỹ** (Đại Lực Kim Cang Chưởng, Niêm Hoa Chỉ, Đa La Diệp Chỉ, Bàn Nhược Chưởng, Nhất Chỉ Thiền, Cà Sa Phục Ma Công, Đạt Ma Kiếm Pháp, Cửu Dương Công một phần qua Giác Viễn); đại trận: **Kim Cang Phục Ma Khuyên** (Tam Độ dùng 3 sợi trường tiên/trắc tác).
7. **`signatureMechanic`:** Hệ thống *"Thiền Định & Cộng Hưởng Tuyệt Kỹ"* — càng giữ tâm cảnh bình ổn (không dính hiệu ứng cuồng nộ/sát ý), nội lực Dịch Cân Kinh càng chuyển hóa sát thương nhận vào thành tầng hộ thuẫn Kim Chung Tráo và mở khóa chuỗi liên hoàn 72 Tuyệt Kỹ.

### 4. Cái Bang (丐幫)
1. **Tên môn phái:** **Cái Bang** (丐幫 — "Thiên hạ đệ nhất bang")
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống) → *Anh Hùng Xạ Điêu* & *Thần Điêu Hiệp Lữ* (Nam Tống) → *Ỷ Thiên Đồ Long Ký* (Nguyên mạt Minh sơ)
3. **Sơn môn / Địa bàn:** Tổng đà lưu động khắp Trung Nguyên (Lạc Dương / Quân Sơn / Hạnh Tử Lâm Vô Tích)
4. **Tổ sư & Nhân vật tiêu biểu:** Bắc Tống: **Uông Kiếm Thông** (Bang chủ đời 8), **Kiều Phong / Tiêu Phong** (đời 9), Mã Đại Nguyên, Toàn Quán Thanh, Du Thản Chi (Trang Tụ Hiền); Nam Tống: **Hồng Thất Công** (đời 18), **Hoàng Dung** (đời 19), Lỗ Hữu Cước; Nguyên mạt: **Sử Hỏa Long** (đời 25), **Trần Hữu Lượng** (phản đồ), Phương Đông Bạch (Bát Tí Thần Kiếm).
5. **Phân loại phe phái & Môn quy:** Bang hội Chính đạo (hiệp nghĩa, kháng Liêu/Kim/Nguyên). Đẳng cấp phân theo **số túi (1–9 túi)**, bang quy cực nặng trung hiếu nghĩa khí (hình phạt Trượng Cách / Huyết Trừng). Thời Nam Tống phân nội bộ thành **Ô Y Phái** (污衣派 — giữ nếp hành khất chân chất) và **Tịnh Y Phái** (淨衣派 — ăn mặc sạch sẽ, chuộng quyền lực).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Hàng Long Thập Bát Chưởng** (Bắc Tống có giai đoạn là Nhị Thập Bát Chưởng được Kiều Phong – Hư Trúc tinh giản thành 18 chưởng), **Đả Cẩu Bổng Pháp** (truyền đời Bang chủ, tín vật **Đả Cẩu Bổng** xanh), Kháng Long Hữu Hối, Đồng Thùy Quyền, Liên Hoa Chưởng; dị công riêng của Du Thản Chi là *Băng Tằm Độc Chưởng* + *Thần Túc Kinh/Dịch Cân Kinh*.
7. **`signatureMechanic`:** Cơ chế *"Túy Ý & Cầu Đả Trận"* — uống rượu tăng Hào Khí giúp chưởng lực Hàng Long khuếch đại theo lượng máu đã mất, kết hợp Đả Cẩu Bổng có khả năng tước khí giới, quét ngã và khóa di chuyển nhiều kẻ địch quanh thân.

### 5. Tiêu Dao Phái (逍遙派) & Nhánh Lung Á Môn / Hàm Cốc Bát Hữu (聾啞門 / 函谷八友)
1. **Tên môn phái:** **Tiêu Dao Phái** (逍遙派)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Ẩn mật tuyệt đối (Lang Hoàn Phúc Địa Vô Lượng Sơn, Lôi Cổ Sơn Trân Lung Kỳ Cục, Hà Nam Hàm Cốc Quan)
4. **Tổ sư & Nhân vật tiêu biểu:** **Tiêu Dao Tử** (逍遙子 — Tổ sư); **Vô Nhai Tử** (無崖子 — Chưởng môn đời 2); **Tô Tinh Hà** (Thông Biện Tiên Sinh — Lập **Lung Á Môn** và thu nhận **Hàm Cốc Bát Hữu** gồm Tiết Mộ Hoa, Khang Quảng Lăng, Phạm Bách Linh, Ngô Lĩnh Quân, Cẩu Độc, Thạch Thanh Lộ, Phùng A Tam, Lý Khôi Lỗi); **Hư Trúc** (Chưởng môn đời 3); **Đoàn Dự** (học tuyệt kỹ tại Lang Hoàn Phúc Địa).
5. **Phân loại phe phái & Môn quy:** Ẩn thế Kỳ môn (Đạo gia xuất thế). Thu đồ đệ cực khắt khe: **tuyệt đối trọng tư chất thông minh, dung mạo và cầm-kỳ-thi-họa-y-bốc-tinh-tướng**, khinh thường kẻ phàm tục; nội bộ tự do nhưng thường bi kịch vì tình ái.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Nội công: **Bắc Minh Thần Công** (北冥神功 — hút nội lực đối thủ), **Tiểu Vô Tướng Công** (mô phỏng mọi chiêu thức thiên hạ); Khinh công: **Lăng Ba Vi Bộ** (凌波微步 — đi theo 64 quẻ Chu Dịch vừa né vừa sinh chân khí); Chưởng/Thủ: **Thiên Sơn Lục Dương Chưởng**, **Thiên Sơn Chiết Mai Thủ** (hóa giải mọi binh khí), **Bạch Hồng Chưởng Lực** (bẻ cong quỹ đạo).
7. **`signatureMechanic`:** *"Bắc Minh Hấp Tinh & Bát Quái Bộ"* — mỗi lần áp sát hoặc né đòn bằng Lăng Ba Vi Bộ trên lưới 64 quẻ sẽ hút trực tiếp chân khí đối thủ chuyển hóa thành năng lượng và giảm hồi chiêu kỹ năng cho bản thân.

### 6. Thiên Sơn Linh Thứu Cung (天山靈鷲宮) & 36 Động – 72 Đảo (三十六洞七十二島)
1. **Tên môn phái:** **Thiên Sơn Linh Thứu Cung** (天山靈鷲宮)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Đỉnh Phiêu Miểu Phong, núi Thiên Sơn (Tây Vực)
4. **Tổ sư & Nhân vật tiêu biểu:** **Thiên Sơn Đồng Lão** (Vu Hành Vân 巫行雲 — đại sư tỷ của Vô Nhai Tử); **Hư Trúc** (Tôn chủ đời 2); Tứ Kiếm Thị (Mai Kiếm, Lan Kiếm, Trúc Kiếm, Cúc Kiếm); Thủ lĩnh **Cửu Thiên Cửu Bộ** (Dư Bà – Hạo Thiên Bộ, Phù Mẫn Nghi – Dương Thiên Bộ, Thạch Tẩu – Chu Thiên Bộ; cùng các bộ Xích Thiên, Thành Thiên, U Thiên, Huyền Thiên, Loan Thiên, Quân Thiên). Thuộc hạ phụ thuộc: **36 Động Chủ & 72 Đảo Chủ** tiêu biểu như **Ô Lão Đại** (烏老大), **Tang Thổ Công** (桑土公 — Xuyên Tây Bích Lân Động 碧磷洞), **Đoan Mộc Nguyên** (端木元 — Hải Nam Ngũ Chỉ Sơn Xích Diễm Động 赤焰洞), **An Động Chủ** (安洞主), **Châu Nhai Song Quái** (珠崖雙怪), **Cáp Đại Bá**, Chương Đạt Phu, Huyền Hoàng Tử, Lê Phu Nhân.
5. **Phân loại phe phái & Môn quy:** Thế lực Ẩn thế bá quyền nửa chính nửa tà. Cung chính chỉ thu nhận **nữ đệ tử** khổ mệnh được Đồng Lão cứu giúp; khống chế toàn bộ 36 động – 72 đảo bàng môn tả đạo bằng ám khí **Sinh Tử Phù** phát tác hàng năm. Thời Hư Trúc giải trừ Sinh Tử Phù, chuyển thành quy phục bằng ân nghĩa.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Bát Hoang Lục Hợp Duy Ngã Độc Tôn Công** (mỗi 30 năm phản lão hoàn đồng một lần), **Thiên Sơn Lục Dương Chưởng**, **Thiên Sơn Chiết Mai Thủ**, **Sinh Tử Phù** (生死符 — hóa nước/rượu thành băng châm cấy nội lực âm dương vào kinh mạch nạn nhân), **Thiên Sơn Tuyệt Bích Kiếm Pháp**, **Thiên Vũ Bửu Luân** (ám khí).
7. **`signatureMechanic`:** *"Khống Chế Sinh Tử Phù"* — bắn băng châm tích tụ trạng thái đau đớn âm-dương lên mục tiêu; có thể kích nổ gây tê liệt/đứt chiêu hoặc áp đặt trạng thái *Khuất Phục* biến tinh anh đối phương thành đơn vị hộ vệ tạm thời.

### 7. Tinh Túc Phái (星宿派)
1. **Tên môn phái:** **Tinh Túc Phái** (星宿派)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Tinh Túc Hải (vùng Thanh Hải)
4. **Tổ sư & Nhân vật tiêu biểu:** **Đinh Xuân Thu** (丁春秋 — "Tinh Túc Lão Quái", phản đồ của Vô Nhai Tử); **Trích Tinh Tử** (Đại sư huynh), Sư Hống Tử, Thiên Lang Tử, Xuất Trần Tử, **A Tử** (阿紫), Du Thản Chi (từng liên đới qua A Tử).
5. **Phân loại phe phái & Môn quy:** Tà phái Dị vực. Môn phong **nịnh bợ tàn khốc**, không trọng nhân luân hay tư chất võ học, mạnh được yếu thua; đệ tử phải tung hô sư phụ bất kể đúng sai và sẵn sàng phản bội khi sư phụ thất thế.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Hóa Công Đại Pháp** (化功大法 — biến thể từ Bắc Minh dùng độc lực làm tiêu tan nội công địch), **Tam Tiếu Tiêu Dao Tán**, **Hủ Thi Độc**, **Luyện Tâm Đạn**, **Bích Lân Độc Sa**, **Thần Mộc Vương Đỉnh** (khí cụ luyện cổ/băng tằm), Xích Luyện Độc Chưởng.
7. **`signatureMechanic`:** *"Hóa Công & Độc Cổ Tế Đàn"* — đòn đánh đốt cháy/triệt tiêu trực tiếp thanh Nội Lực của đối phương thay vì hút, đồng thời triệu hồi/dẫn dắt đệ tử xung quanh tăng buff công kích theo số lượng lâu la và tự động thế mạng chịu sát thương chí tử.

### 8. Đại Lý Đoàn Thị & Thiên Long Tự (大理段氏 / 天龍寺)
1. **Tên môn phái:** **Đại Lý Đoàn Thị & Hoàng gia Thiên Long Tự** (大理段氏 / 天龍寺)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống) → *Anh Hùng Xạ Điêu* & *Thần Điêu Hiệp Lữ* (Nam Tống — dưới mạch **Nhất Đăng Đại Sư 一燈大師**)
3. **Sơn môn / Địa bàn:** Vương phủ Đại Lý & Thiên Long Tự (Vân Nam); thời Nam Tống là am ẩn cư của Nhất Đăng trên núi Đào Nguyên (Đào Nguyên Lĩnh)
4. **Tổ sư & Nhân vật tiêu biểu:** Khai quốc Tổ sư **Đoàn Tư Bình** (段思平); Bắc Tống: **Khô Vinh Đại Sư** (枯榮), **Bản Nhân Phương Trượng**, Bản Tham, Bản Tướng, Bản Quan, Bảo Định Đế **Đoàn Chính Minh** (Bản Trần), Trấn Nam Vương **Đoàn Chính Thuần**, **Đoàn Dự**; **Tam Công** (Ba Thiên Thạch, Hoa Hách Cấn, Phạm Hoa), **Tứ Đại Hộ Vệ** (Chử Vạn Lý, Cổ Đốc Thành, Phó Tư Quy, Chu Đan Thần); Nam Tống: **Nhất Đăng Đại Sư** (Đoàn Trí Hưng — Nam Đế / Nam Tăng) & **Ngư Tiều Canh Độc** (Điểm Thương Ngư Ẩn, Tiều Phu, Vũ Tam Thông, Chu Tử Liễu).
5. **Phân loại phe phái & Môn quy:** Thế gia Hoàng tộc – Phật môn Hộ quốc (Chính đạo). Tuyệt học **Nhất Dương Chỉ** là gia truyền hoàng tộc, còn **Lục Mạch Thần Kiếm** lưu giữ tại Thiên Long Tự — nơi hoàng tộc quy y tu hành bảo vệ quốc gia.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Nhất Dương Chỉ** (一陽指 — chuẩn xác, trị thương & khắc chế Cáp Mô Công), **Lục Mạch Thần Kiếm** (六脈神劍 — 6 đường kiếm khí vô hình từ 6 kinh mạch ngón tay), **Khô Vinh Thiền Công**, **Tiên Thiên Công** (Nhất Đăng trao đổi với Vương Trùng Dương), **Nhất Dương Chỉ Thư Pháp** (Chu Tử Liễu), Thước sắt/Bút phán quan/Rìu/Cần câu sắt (Tứ Đại Hộ Vệ).
7. **`signatureMechanic`:** *"Lục Mạch Kiếm Khí & Điểm Huyệt Chỉ"* — chuyển đổi giữa 2 thái cực: Nhất Dương Chỉ điểm huyệt ngắt cast chiêu + hồi phục/giải độc đồng đội, và Lục Mạch Thần Kiếm bắn 6 luồng kiếm khí vô hình tầm xa độc lập (sát thương cực cao nhưng đốt nội lực cấp số nhân).

### 9. Cô Tô Mộ Dung / Yến Tử Ổ – Tham Hợp Trang (姑蘇慕容 / 燕子塢 – 參合莊) & Mạn Đà Sơn Trang (曼陀山莊)
1. **Tên môn phái:** **Cô Tô Mộ Dung Thế Gia** (姑蘇慕容世家)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Tham Hợp Trang / Yến Tử Ổ trên Thái Hồ (Cô Tô – Tô Châu, Giang Tô), quản lý 4 trang viên phụ (Thanh Vân, Xích Hà, Kim Phong, Huyền Sương Trang); liên thông **Mạn Đà Sơn Trang** (曼陀山莊 — Thái Hồ, do Lý Thanh La làm chủ, chứa Lang Hoàn Ngọc Động).
4. **Tổ sư & Nhân vật tiêu biểu:** **Mộ Dung Long Thành** (慕容龍城 — sáng lập Đấu Chuyển Tinh Di); **Mộ Dung Bác** (慕容博), **Mộ Dung Phục** (慕容復 — "Nam Mộ Dung"), **Tứ Đại Gia Tướng** (Đặng Bách Xuyên – Thanh Vân Trang, Công Dã Càn – Xích Hà Trang, Bao Bất Đồng – Kim Phong Trang, Phong Ba Ác – Huyền Sương Trang), A Châu, A Bích; bên Mạn Đà Sơn Trang: **Lý Thanh La** (Vương Phu Nhân), **Vương Ngữ Yên** (通曉天下武學).
5. **Phân loại phe phái & Môn quy:** Thế gia quý tộc phục quốc (hoài bão khôi phục Đại Yên, mưu đồ chính trị). Không mở rộng thu đồ đệ ngoài, hoạt động theo chế độ gia chủ – gia thần trung thành tuyệt đối; sưu tầm bí kíp võ công bách gia khắp thiên hạ (trừ Dịch Cân Kinh và Lục Mạch Thần Kiếm).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Đấu Chuyển Tinh Di** (斗轉星移 — "Lấy gậy ông đập lưng ông", bẻ hướng lực tấn công), **Tham Hợp Chỉ** (參合指), tinh thông chiêu thức sở học của hàng chục môn phái khác (Ngũ Hổ Đoạn Môn Đao, Thiên Linh Thiên Liệt...) kết hợp kiến thức phá chiêu toàn thư của Vương Ngữ Yên.
7. **`signatureMechanic`:** *"Dĩ Bỉ Chi Đạo Hoàn Thi Bỉ Thân"* — trạng thái phản đòn chủ động ghi nhớ đúng chiêu thức và thuộc tính cuối cùng của kẻ địch đánh tới, rồi sao chép và phản phóng ngược lại với hệ số khuếch đại theo chỉ số am hiểu võ học.

### 10. Đại Luân Tự / Thổ Phồn Mật Tông (大輪寺 / 吐蕃密宗)
1. **Tên môn phái:** **Đại Luân Tự / Thổ Phồn Mật Tông** (大輪寺 / 吐蕃密宗)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống) — là tiền thân của mạch Mật Tông Tây Tạng tiếp diễn sang thời Nam Tống (*Anh Hùng Xạ Điêu* có Linh Trí Thượng Nhân; *Thần Điêu Hiệp Lữ* phát triển thành **Kim Luân Tự / Mông Cổ Quốc Sư Phủ**).
3. **Sơn môn / Địa bàn:** Đại Luân Tự trên Đại Tuyết Sơn, Thổ Phồn (Tây Tạng)
4. **Tổ sư & Nhân vật tiêu biểu:** **Cưu Ma Trí** (鳩摩智 — Thổ Phồn Quốc sư, "Đại Luân Minh Vương"); bên Mật Tông nhánh khác có **Linh Trí Thượng Nhân** (Nam Tống).
5. **Phân loại phe phái & Môn quy:** Dị vực Tôn giáo – Triều đình (vương triều Thổ Phồn). Tu luyện Mật giáo Tây Tạng, cực kỳ kiêu ngạo về võ học bản địa và mang tham vọng thu phục/đọ sức với Phật môn Trung Nguyên.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Hỏa Diễm Đao** (火焰刀 — ngưng tụ nội lực thành đao khí nóng rực vô hình chém từ xa), **Tiểu Vô Tướng Công** (Cưu Ma Trí học lén để thôi động Thiếu Lâm 72 tuyệt kỹ giả), **Đại Thủ Ấn** (Linh Trí Thượng Nhân).
7. **`signatureMechanic`:** *"Nội Khí Hóa Đao & Ngụy Trang Thần Công"* — chém ra đao khí hỏa diễm vô hình bỏ qua khoảng cách cận chiến, đồng thời có thể dùng nội lực nền Mật Tông để mô phỏng tạm thời tuyệt kỹ của môn phái đối phương (nhưng dễ bị tẩu hỏa nếu chuyển trạng thái quá nhanh).

### 11. Tây Hạ Nhất Phẩm Đường (西夏一品堂) & Lôi Điện Môn (雷電門)
1. **Tên môn phái:** **Tây Hạ Nhất Phẩm Đường** (西夏一品堂)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Ngân Xuyên, vương đô Tây Hạ (có mật sở tại Thiên Trúc / vùng Tây Bắc)
4. **Tổ sư & Nhân vật tiêu biểu:** Do hoàng thất Tây Hạ lập; Tổng quản **Hách Liên Thiết Thụ** (赫連鐵樹), **Nỗ Nhi Hải** (努兒海), Hoàng Thái phi **Lý Thu Thủy** (李秋水 — thế lực hậu trường); quy tụ **Tứ Đại Ác Nhân**, **Cửu Dực Đạo Nhân** (九翼道人 — cao thủ **Lôi Điện Môn**, hiệu "Lôi Động Vu Cửu Thiên Chi Thượng"), Chinh Đông Đại Tướng Quân, v.v.
5. **Phân loại phe phái & Môn quy:** Tổ chức Võ lâm của Triều đình Tây Hạ. Chiêu mộ cao thủ giang hồ bất kể chính tà bằng bổng lộc hậu hĩnh để lũng đoạn võ lâm Trung Nguyên, phục vụ tham vọng thôn tính Tống – Liêu – Đại Lý.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Hỗn hợp võ công các khách khanh (như **Lôi Công Đương** và thiết bài của Cửu Dực Đạo Nhân; **Bạch Hồng Chưởng Lực / Hàn Tụ Phất Huyệt** của Lý Thu Thủy); nổi bật nhất là kỳ độc không mùi không vị **Bi Tô Thanh Phong** (悲酥清風 — làm liệt toàn thân và mất nội lực) kèm giải dược.
7. **`signatureMechanic`:** *"Bi Tô Thanh Phong & Chiêu Mộ Đánh Thuê"* — tung mù sương độc không màu trên chiến trường khiến toàn bộ đơn vị mất nội lực/đứng im (trừ ai dùng giải dược trước), kết hợp khả năng triệu hồi khách khanh dị vực ngẫu nhiên trợ chiến bằng ngân lượng.

### 12. Tứ Đại Ác Nhân & Nam Hải Phái (四大惡人 / 南海派)
1. **Tên môn phái:** **Tứ Đại Ác Nhân** (四大惡人) & **Nam Hải Phái** (南海派)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Lưu động khắp giang hồ; Nam Hải Phái ở vùng biển Nam Hải (ngoài khơi Quảng Đông)
4. **Tổ sư & Nhân vật tiêu biểu:** **Đoàn Diên Khánh** ("Ác Quán Mãn Doanh" — Thái tử Đại Lý tàn phế, thủ lĩnh), **Diệp Nhị Nương** ("Vô Ác Bất Tác"), **Nhạc Lão Tam** (Nhạc Liệt — "Hung Thần Ác Sát / Nam Hải Ngạc Thần", tự xưng chưởng môn **Nam Hải Phái**), **Vân Trung Hạc** ("Cùng Hung Cực Ác").
5. **Phân loại phe phái & Môn quy:** Tà phái / Tổ chức sát thủ khét tiếng (sau làm tay sai cho Tây Hạ Nhất Phẩm Đường). Không có môn quy truyền thống; kết hợp theo thứ bậc ác danh (1–4), hành sự tàn độc nhưng Nhạc Lão Tam lại cực trọng lời hứa và tôn ti sư đồ.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Nhất Dương Chỉ** (đánh bằng gậy thép) & **Phúc Ngữ Thuật** (Đoàn Diên Khánh); **Ngạc Thủy Thần Tiễn / Ngạc Vĩ Tiên / Đao Cắt Cá Sấu** (Nam Hải Phái — Nhạc Lão Tam); Khinh công cực đỉnh **Hạc Trục Vân** & cương trảo/song đoản thương (Vân Trung Hạc); Liễu diệp đao & móc sắt (Diệp Nhị Nương).
7. **`signatureMechanic`:** *"Phản Sát Tứ Ác"* — mỗi thành viên chuyên hóa 1 vai trò khắc nghiệt (khống chế tầm xa bằng Phúc Ngữ/Thần Tiễn, càn lướt bẻ xương cận chiến, nhảy né siêu tốc), thưởng sát thương cộng dồn nếu tấn công mục tiêu đang dính khống chế/hoảng loạn.

### 13. Vô Lượng Kiếm Phái (無量劍派)
1. **Tên môn phái:** **Vô Lượng Kiếm Phái** (無量劍派)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Kiếm Hồ Cung, núi Vô Lượng Sơn (Vân Nam / Đại Lý)
4. **Tổ sư & Nhân vật tiêu biểu:** Phân 3 tông: Đông – Tây – Bắc (Bắc tông thiên di Sơn Tây); **Tả Tử Mục** (左子穆 — Đông tông chưởng môn), **Tân Song Thanh** (辛雙清 — Tây tông chưởng môn), Cán Quang Hào, Cát Quang Bội.
5. **Phân loại phe phái & Môn quy:** Phái nhỏ địa phương (Trung lập / Hẹp hòi). Mỗi 5 năm tổ chức **Kiếm Hồ Cung Tỷ Kiếm** giữa Đông – Tây tông để giành quyền ở lại Kiếm Hồ Cung nghiên cứu *Vô Lượng Ngọc Bích*; về sau bị Linh Thứu Cung thu phục đổi thành "Vô Lượng Động".
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Vô Lượng Kiếm Pháp** (Đông – Tây tông biến chiêu đối kháng nhau); binh khí: Trường kiếm (và chưởng pháp cơ bản).
7. **`signatureMechanic`:** *"Đông Tây Tranh Hùng"* — đòn kiếm có 2 thế *Đông Tông (Liên Kiếm Tốc Độ)* và *Tây Tông (Nặng Lực Phá Chiêu)*; chuyển thế giữa trận giúp tự kích hoạt buff tranh thắng nhưng giảm phòng ngự trước võ học thượng thừa.

### 14. Thần Nông Bang (神農幫)
1. **Tên môn phái:** **Thần Nông Bang** (神農幫)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Vùng rừng núi biên thùy Đại Lý (gần Vô Lượng Sơn)
4. **Tổ sư & Nhân vật tiêu biểu:** **Tư Không Huyền** (司空玄 — Bang chủ).
5. **Phân loại phe phái & Môn quy:** Bang hội trung-tiểu chuyên hái thuốc, luyện độc (Bàng môn trung lập / Tà nhẹ). Kỷ luật kiểu bang hội sơn lâm; từng bị Vạn Kiếp Cốc & Linh Thứu Cung ép quy phục bằng độc dược.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Dùng **Dược Phấn / Bích Lân Độc / Độc Sa** và côn trượng ngắn; sở hữu **Đoạn Trường Tán** và nhiều thảo dược giải – hạ độc vùng Vân Nam.
7. **`signatureMechanic`:** *"Thảo Dược Song Sinh"* — mỗi loại thảo dược hái được trên bản đồ có thể chế tạo tức thì thành bình hồi máu (cho đồng minh) hoặc lựu đạn độc sa làm mù/mất máu dần (cho kẻ địch).

### 15. Nhất Tự Tuệ Kiếm Môn (一字慧劍門)
1. **Tên môn phái:** **Nhất Tự Tuệ Kiếm Môn** (一字慧劍門)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Khởi nguồn tại Phúc Kiến; truyền nhân cuối ẩn tu tại núi Trường Bạch rồi xuất hiện ở Hà Bắc
4. **Tổ sư & Nhân vật tiêu biểu:** **Trác Bất Phàm** (卓不凡 — tự xưng "Kiếm Thần", người sống sót duy nhất sau khi môn phái bị Thiên Sơn Đồng Lão diệt môn).
5. **Phân loại phe phái & Môn quy:** Trung-tiểu Kiếm phái (bị diệt môn, mang huyết thù với Linh Thứu Cung). Trọng kiếm đạo thuần túy; Trác Bất Phàm khổ tu kiếm phổ cổ 20 năm dưới Trường Bạch Sơn.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Nhất Tự Tuệ Kiếm Pháp**, **Chu Công Kiếm Pháp** (từ cổ kiếm kinh nhặt được); đặc biệt luyện ra **Kiếm Mang** (劍芒 — lưỡi khí sáng dài nửa thước phóng từ mũi kiếm).
7. **`signatureMechanic`:** *"Kiếm Mang Ngưng Tụ"* — duy trì liên chiêu không bị ngắt để mũi kiếm phát ra lưỡi Kiếm Mang dài thêm nửa tầm đánh, tăng sát thương xuyên giáp và tầm chém nhưng tắt ngấm nếu đối thủ bắt được nhịp tay/tước khí.

### 16. Phục Ngưu Phái (伏牛派)
1. **Tên môn phái:** **Phục Ngưu Phái** (伏牛派)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Vùng núi Phục Ngưu (Hà Nam)
4. **Tổ sư & Nhân vật tiêu biểu:** **Kha Bách Tuế** (柯百歲 — cao thủ bị Mộ Dung Bác giết bằng chính chiêu của mình), **Thôi Bách Tuyền** (崔百泉 — "Kim Toán Bàn", trốn vào Vương phủ Đại Lý ẩn danh "Hoắc Tiên Sinh"), **Quá Ngạn Chi** (過彥之 — "Truy Hồn Tiên").
5. **Phân loại phe phái & Môn quy:** Chính-trung lập phái nhỏ Trung Nguyên. Trọng nghĩa sư đồ và mối huyết thù với Cô Tô Mộ Dung.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thiên Linh Thiên Liệt** (天靈千裂 — tuyệt kỹ của Kha Bách Tuế), **Truy Hồn Tiên Pháp** (roi dài — Quá Ngạn Chi), **Kim Toán Bàn Ám Khí** (bàn tính sắt nặng làm vũ khí & bắn hạt tính sắt — Thôi Bách Tuyền).
7. **`signatureMechanic`:** *"Toán Bàn Ám Khí & Tiên Trận"* — tấn công bằng bàn tính sắt vừa cận chiến vừa bắn loạt hạt sắt đa hướng, phối hợp roi Truy Hồn kéo địch ra khỏi vị trí ẩn nấp.

### 17. Thanh Thành Phái (青城派)
1. **Tên môn phái:** **Thanh Thành Phái** (青城派)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống; sau tiếp tục xuất hiện nổi bật ở *Tiếu Ngạo Giang Hồ*)
3. **Sơn môn / Địa bàn:** Núi Thanh Thành (Tứ Xuyên)
4. **Tổ sư & Nhân vật tiêu biểu:** **Tư Mã Vệ** (司馬衛 — Chưởng môn đời trước, bị giết bởi Lôi Công Oanh), **Tư Mã Lâm** (司馬林 — Chưởng môn kế nhiệm), Chư Bảo Côn (gián điệp của Bồng Lai Phái cài vào).
5. **Phân loại phe phái & Môn quy:** Phái võ thuật địa phương (Trung lập / Hiếu thắng). Đời đời thâm thù và lén phái đệ tử trà trộn do thám với **Bồng Lai Phái** vì bất đồng quan điểm võ học.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thanh Tự Cửu Đả** (青字九打 — ám khí phóng từ ống thép), **Thành Tự Thập Bát Phá** (城字十八破 — chiêu phá giáp/trận), độc môn kỳ binh: **Lôi Công Oanh** (雷公轟 — chùy/chùy thép rỗng ruột gắn lò xo bắn ám khí như đinh Thanh Phong).
7. **`signatureMechanic`:** *"Cơ Quan Lôi Công Oanh"* — cận chiến bằng mũi chùy thép, bất ngờ kích hoạt lò xo phóng chùm đinh Thanh Phong tầm gần gây xuyên phá giáp trụ và làm choáng tức thời.

### 18. Bồng Lai Phái (蓬萊派)
1. **Tên môn phái:** **Bồng Lai Phái** (蓬萊派)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Bồng Lai (Sơn Đông)
4. **Tổ sư & Nhân vật tiêu biểu:** **Hải Phong Tử** (海風子 — Chưởng môn đời 7), **Đô Linh Tử** (都靈子), **Chư Bảo Côn** (諸保昆 — đệ tử cài vào Thanh Thành Phái).
5. **Phân loại phe phái & Môn quy:** Phái nhỏ vùng duyên hải Sơn Đông (Trung lập / Hẹp hòi). Thâm thù truyền kiếp với Thanh Thành Phái, hay dùng kế nội gián trộm học bí kíp đối thủ.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Võ học Bồng Lai (thiên về kiếm – trường binh và thủ thuật thâm nhập), kết hợp học trộm *Thanh Tự Cửu Đả* của Thanh Thành.
7. **`signatureMechanic`:** *"Nội Gián Thâu Sư"* — có khả năng cải trang trà trộn vào phe khác để sao chép 1 chiêu thức tầm trung của môn phái đó mang về bộ kỹ năng cá nhân.

### 19. Tần Gia Trại (秦家寨)
1. **Tên môn phái:** **Tần Gia Trại** (秦家寨)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Vân Châu (vùng Đại Đồng, Sơn Tây)
4. **Tổ sư & Nhân vật tiêu biểu:** **Tần Công Vọng** (秦公望 — người sáng lập), **Tần Bá Khởi** (con trai cố trại chủ), **Diêu Bá Đương** (姚伯當 — đại đệ tử, Trại chủ kế nhiệm).
5. **Phân loại phe phái & Môn quy:** Sơn trại giang hồ vùng biên ải (Lục lâm / Bang phái bảo thủ). Môn quy truyền thụ khép kín: chỉ thu nhận và truyền dạy **Ngũ Hổ Đoạn Môn Đao** cho nội bộ dòng họ/đồ đệ ruột.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Ngũ Hổ Đoạn Môn Đao** (五虎斷門刀 — bộ đao pháp hung mãnh 64 chiêu chuyên chặt đứt đường rút của địch).
7. **`signatureMechanic`:** *"Đoạn Môn Đao Pháp"* — chuỗi chém đao nặng dồn dập đánh bật lùi mục tiêu về góc/tường; nếu mục tiêu chạm tường sẽ kích hoạt nhát kết liễu tăng bội sát thương.

### 20. Vạn Kiếp Cốc (萬劫谷) & Mạch Tu La Đao (修羅刀)
1. **Tên môn phái:** **Vạn Kiếp Cốc** (萬劫谷) — liên hệ mạch **Tu La Đao** (修羅刀)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Vạn Kiếp Cốc hiểm trở vùng Đại Lý (Vân Nam) & U Cốc của Tần Hồng Miên
4. **Tổ sư & Nhân vật tiêu biểu:** **Chung Vạn Cừu** (鍾萬仇 — Cốc chủ, "Kiến Nhân Tựu Sát"), **Cam Bảo Bảo** (甘寶寶), **Chung Linh** (鍾靈 — nuôi **Thiểm Điện Điêu**); **Tần Hồng Miên** (秦紅棉 — "Tu La Đao"), **Mộc Uyển Thanh** (木婉清).
5. **Phân loại phe phái & Môn quy:** Thế lực ẩn cư gia tộc / Giang hồ kỳ nhân (Trung lập thiên thù hận Đại Lý Đoàn Thị). Đặt bẫy cơ quan hiểm hóc quanh cốc, căm ghét trai tráng thiên hạ và họ Đoàn.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Tu La Đao**, **Tụ Tiễn** (ám khí ống tay áo bắn tên ngắn có độc của Mộc Uyển Thanh), **Độc Thiểm Điện Điêu** (dị thú phóng đi tốc độ chớp giật cắn gây kịch độc cực mạnh), thiết giáp cơ quan cạm bẫy.
7. **`signatureMechanic`:** *"Thiểm Điện Điêu & Tụ Tiễn Bẫy Cốc"* — thả linh thú Thiểm Điện Điêu lướt chớp nhoáng gây độc cho nhiều kẻ địch, kết hợp gài bẫy gai/lưới trong địa hình hẹp và bắn lén Tụ Tiễn không báo trước.

### 21. Tụ Hiền Trang (聚賢莊)
1. **Tên môn phái:** **Tụ Hiền Trang** (聚賢莊)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Trấn Tín An, Hà Bắc
4. **Tổ sư & Nhân vật tiêu biểu:** **Du Thị Song Hùng** (**Du Ký** 游驥 & **Du Câu** 游駒); hậu duệ: Du Thản Chi (游坦之).
5. **Phân loại phe phái & Môn quy:** Sơn trang Chính đạo hiệp nghĩa (hào phú giang hồ). Thường xuyên chiêu đãi, kết giao quần hùng Trung Nguyên; là tâm điểm trận huyết chiến kinh điển của Tiêu Phong.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Võ công gia truyền Du gia (**Du Gia Song Hùng Thuẫn / Viên Thuẫn Thuật** — dùng khiên tròn bọc thép cực linh hoạt vừa công vừa thủ).
7. **`signatureMechanic`:** *"Song Hùng Viên Thuẫn & Tụ Quần Hùng"* — cơ chế dùng khiên tròn lăn/chặn toàn bộ đạn đạo tầm xa và kêu gọi trợ chiến NPC chính phái cùng vùng tham gia đại hội bao vây mục tiêu.

### 22. Ngũ Đài Sơn Thanh Lương Tự (五台山清涼寺) & Thái Hành Sơn Xung Tiêu Động (太行山沖霄洞)
1. **Tên môn phái:** **Ngũ Đài Sơn Thanh Lương Tự** (五台山清涼寺) & **Thái Hành Sơn Xung Tiêu Động** (太行山沖霄洞)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Núi Ngũ Đài (Sơn Tây) & dãy Thái Hành (Hà Bắc/Sơn Tây)
4. **Tổ sư & Nhân vật tiêu biểu:** Thanh Lương Tự: Phương trượng **Thần Sơn Thượng Nhân** (神山上人 — ngang ngửa Huyền Từ, cùng các tăng nhân đồng minh như Quan Tâm Đại Sư ở Đại Tương Quốc Tự, Giác Hiền Đại Sư ở Đông Lâm Tự); Xung Tiêu Động: **Đàm Công** (譚公), **Đàm Bà** (譚婆 — Tiểu Quyên), Triệu Tiền Tôn (sư huynh Đàm Bà).
5. **Phân loại phe phái & Môn quy:** Phật môn tự viện ngoài Thiếu Lâm & Cư sĩ ẩn cư Trung Nguyên (Trung lập / Hảo thắng).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Thanh Lương Tự: **Sư Tử Hống** (thâm hậu), quyền chưởng Phật môn; Xung Tiêu Động: chế tạo **linh dược trị thương**, nội công thâm hậu & võ công lưới sắt/ám khí (bản cũ gọi Thái Hành Phái, bản Tân Tu đổi thành Xung Tiêu Động).
7. **`signatureMechanic`:** *"Cạnh Tranh Phật Học / Linh Dược Cứu Thương"* — (Thanh Lương Tự) phát sóng âm chấn nhiếp giải trừ buff của tăng nhân đối thủ; (Xung Tiêu Động) bào chế cao dán hồi sinh/giải thương tích ngoại khoa nhanh giữa trận.

### 23. Triều đình Đại Liêu / Khất Đan (大遼 / 契丹)
1. **Tên môn phái:** **Triều đình Đại Liêu (Nam Viện Đại Vương Phủ)** (大遼 / 南院大王府)
2. **Tác phẩm & Mốc thời đại:** *Thiên Long Bát Bộ* (Bắc Tống)
3. **Sơn môn / Địa bàn:** Thượng Kinh / Nam Kinh – Yên Kinh (biên giới Nhạn Môn Quan phía Bắc)
4. **Tổ sư & Nhân vật tiêu biểu:** Liêu Đạo Tông **Da Luật Hồng Cơ** (耶律洪基), Nam Viện Đại Vương **Tiêu Phong** (蕭峰), **Da Luật Niết Lỗ Cổ**, Sở Vương phủ.
5. **Phân loại phe phái & Môn quy:** Thế lực Triều đình – Quân sự ngoại bang. Võ dũng thượng võ kiểu kỵ binh du mục Khất Đan, coi trọng săn bắn, vật lộn và quân lệnh sắt.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Cưỡi ngựa bắn cung, **Cầm Nã Thuật thảo nguyên**, **Trọng cung thiết mâu** kết hợp binh đoàn thiết kỵ Liêu quốc (đối trọng Tiêu Phong tuy dùng tuyệt học Trung Nguyên nhưng giữ tâm thế nghĩa sĩ hai nước).
7. **`signatureMechanic`:** *"Thiết Kỵ Nhạn Môn"* — triệu hồi đội kỵ binh xung kích phá vỡ đội hình mặt đất và áp đặt cơ chế "Quân Lệnh / Quốc Cừu" buộc người chơi chọn giữa trung quân hay bảo vệ bách tính hai biên ải.

---

## GIAI ĐOẠN III: NAM TỐNG (KHỞI ĐẦU) — *ANH HÙNG XẠ ĐIÊU* (射雕英雄傳)

### 24. Toàn Chân Giáo (全真教)
1. **Tên môn phái:** **Toàn Chân Giáo** (全真教)
2. **Tác phẩm & Mốc thời đại:** *Anh Hùng Xạ Điêu* → *Thần Điêu Hiệp Lữ* (Nam Tống) → suy tàn/rẽ nhánh sang thời Nguyên mạt (*Ỷ Thiên*)
3. **Sơn môn / Địa bàn:** Trùng Dương Cung, núi Chung Nam (Thiểm Tây) *(kèm **Bách Hoa Cốc 百花谷** của Chu Bá Thông thời Thần Điêu)*
4. **Tổ sư & Nhân vật tiêu biểu:** **"Trung Thần Thông" Vương Trùng Dương** (王重陽 — đệ nhất Ngũ Tuyệt lần 1); **Chu Bá Thông** ("Lão Ngoan Đồng" — sư đệ Vương Trùng Dương); **Toàn Chân Thất Tử** (**Mã Ngọc**, **Khâu Xứ Cơ**, **Vương Xứ Nhất**, **Lưu Xứ Huyền**, **Đàm Xứ Đoan**, **Hác Đại Thông**, **Tôn Bất Nhị**); đời 3: Doãn Chí Bình / Chân Chí Bính, Triệu Chí Kính, Dương Quá (từng bái sư ngắn).
5. **Phân loại phe phái & Môn quy:** Đạo gia Chính đạo (kháng Kim, giữ gìn chính khí Trung Nguyên). Xuất gia giữ giới luật Đạo giáo huyền môn (tứ đại giới: tửu, sắc, tài, khí), cực trọng nội công tu tâm làm nền tảng trước khi luyện chiêu.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Tiên Thiên Công** (先天功 — dưỡng sinh, phản chấn, bách độc bất xâm), **Toàn Chân Kiếm Pháp**, **Đồng Quy Kiếm Pháp**, **Nhất Khí Hóa Tam Thanh**, **Thất Tinh Đại Trận / Thiên Cương Bắc Đẩu Trận** (天罡北斗陣 — 7 người liên kết lực thành một thể); tuyệt học riêng của Chu Bá Thông: **Không Minh Quyền** (lấy rỗng thắng đặc), **Song Thủ Hỗ Bác** (tay trái tay phải đánh 2 bộ chiêu khác nhau cùng lúc).
7. **`signatureMechanic`:** *"Thiên Cương Bắc Đẩu & Song Thủ Hỗ Bác"* — đứng đúng 7 vị trí Bắc Đẩu (hoặc dùng phân thân/đồng đội) để nhân bội phòng ngự và phản lực, hoặc kích hoạt *Song Thủ Hỗ Bác* thi triển đồng thời 2 kỹ năng không trùng hồi chiêu.

### 25. Đào Hoa Đảo (桃花島) & Quy Vân Trang (歸雲莊) / Nhánh Hắc Phong Song Sát (黑風雙煞)
1. **Tên môn phái:** **Đào Hoa Đảo** (桃花島) — cùng phân nhánh **Quy Vân Trang** (歸雲莊) và phản đồ **Hắc Phong Song Sát** (黑風雙煞)
2. **Tác phẩm & Mốc thời đại:** *Anh Hùng Xạ Điêu* → *Thần Điêu Hiệp Lữ* (Nam Tống)
3. **Sơn môn / Địa bàn:** Đảo Đào Hoa ngoài Đông Hải (Chiết Giang); Thái Hồ Quy Vân Trang (Giang Tô)
4. **Tổ sư & Nhân vật tiêu biểu:** **"Đông Tà" Hoàng Dược Sư** (黃藥師 — Ngũ Tuyệt); **Hoàng Dung**, **Phùng Hành**; 6 đệ tử đời 1 (**Khúc Linh Phong**, **Trần Huyền Phong**, **Mai Siêu Phong**, **Lục Thừa Phong** [Trang chủ Quy Vân Trang], **Vũ Miên Phong**, **Phùng Mặc Phong**); đời sau: **Lục Quán Anh**, **Trình Anh**, Quách Tương / Quách Phù (mang huyết mạch/kỹ nghệ).
5. **Phân loại phe phái & Môn quy:** Ẩn thế Kỳ môn (Nửa chính nửa tà, khinh thường lễ giáo tục lụy). Đệ tử phải thông tuệ cầm-kỳ-thi-họa và **Kỳ Môn Độn Giáp / Ngũ Hành Bát Quái**; môn quy cực khắc nghiệt với kẻ phản đồ (từng chặt gân chân đuổi hết đệ tử sau vụ Hắc Phong Song Sát trộm *Cửu Âm Chân Kinh* hạ quyển).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Đạn Chỉ Thần Thông** (彈指神通 — búng đá/ám khí uy lực cực đại), **Ngọc Tiêu Kiếm Pháp** (trụ kiếm trong ống tiêu ngọc), **Lạc Anh Thần Kiếm Chưởng**, **Lan Hoa Phất Huyệt Thủ**, **Tảo Diệp Thoái Pháp**, **Bích Hải Triều Sinh Khúc** (碧海潮生曲 — sáo âm công kích tâm thần); nhánh Quy Vân Trang: **Bích Ba Chưởng Pháp**; nhánh Hắc Phong Song Sát: **Cửu Âm Bạch Cốt Trảo** (九陰白骨爪), **Tồi Tâm Chưởng**, **Bạch Mãng Tiên Pháp**.
7. **`signatureMechanic`:** *"Trận Đồ Độn Giáp & Bích Hải Âm Sóng"* — rải trận pháp Ngũ Hành làm loạn tọa độ/đảo ngược điều khiển kẻ địch, phối hợp sáo ngọc phát sóng âm dồn hiệu ứng Choáng/Hỗn Loạn theo nhịp tiết tấu.

### 26. Bạch Đà Sơn / Bạch Đà Sơn Trang (白駝山 / 白駝山莊)
1. **Tên môn phái:** **Bạch Đà Sơn Trang** (白駝山莊)
2. **Tác phẩm & Mốc thời đại:** *Anh Hùng Xạ Điêu* → *Thần Điêu Hiệp Lữ* (Nam Tống)
3. **Sơn môn / Địa bàn:** Núi Bạch Đà (Tây Vực)
4. **Tổ sư & Nhân vật tiêu biểu:** **"Tây Độc" Âu Dương Phong** (歐陽鋒 — Ngũ Tuyệt), **Âu Dương Khắc** (歐陽克 — Thiếu trang chủ, thực chất là con ruột), **Dương Quá** (nghĩa tử, từng học Cáp Mô Công).
5. **Phân loại phe phái & Môn quy:** Thế gia / Tà phái Tây Vực. Truyền thụ khép kín theo huyết thống; tàn độc, háo sắc, sử dụng xà độc Tây Vực và âm mưu bá chủ võ lâm không từ thủ đoạn.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Cáp Mô Công** (蛤蟆功 — tụ nội lực toàn thân ở tư thế cóc ngồi rồi phát lực cực dương-cực độc phản kích), **Linh Xà Quyền** (rút ngắn duỗi dài như rắn mổ), **Thần Đà Tuyết Sơn Chưởng**, **Linh Xà Trượng Pháp** (gậy sắt gắn 2 con rắn độc biết tự cắn lén), **Nghịch Chuyển Cửu Âm** (kinh mạch đi ngược miễn nhiễm điểm huyệt thường), Thuấn Tức Độn Xà.
7. **`signatureMechanic`:** *"Cáp Mô Súc Lực & Độc Xà Trượng"* — giữ thế ngồi tích tụ năng lượng miễn nhiễm đẩy lùi rồi phóng cú húc chấn động diện rộng, song hành hai đầu rắn độc trên trượng tự động cắn xé chêm kịch độc phá hồi máu.

### 27. Thiết Chưởng Bang (鐵掌幫)
1. **Tên môn phái:** **Thiết Chưởng Bang** (鐵掌幫)
2. **Tác phẩm & Mốc thời đại:** *Anh Hùng Xạ Điêu* → *Thần Điêu Hiệp Lữ* (Nam Tống)
3. **Sơn môn / Địa bàn:** Núi Thiết Chưởng Phong (Ngũ Chỉ Phong, Hồ Nam / Kinh Hồ)
4. **Tổ sư & Nhân vật tiêu biểu:** **Thượng Quan Kiếm Nam** (上官劍南 — cựu tướng dưới trướng Hàn Thế Trung, phục hưng bang và giấu *Vũ Mục Di Thư* tại Trung Chỉ Phong); **Cừu Thiên Nhận** (裘千仞 — "Thiết Chưởng Thủy Thượng Phiêu", sau quy y Nhất Đăng pháp hiệu **Từ Ân** 慈恩); **Cừu Thiên Trượng** (anh sinh đôi mạo danh lừa đảo); **Cừu Thiên Xích** (em gái, sau gả vào Tuyệt Tình Cốc).
5. **Phân loại phe phái & Môn quy:** Bang hội giang hồ (thời Thượng Quan Kiếm Nam là nghĩa sĩ kháng Kim, thời Cừu Thiên Nhận biến chất thành tà bang đối trọng Cái Bang và cấu kết Kim quốc). Luyện chưởng qua chảo cát sắt nung; cấm địa Trung Chỉ Phong nghiêm cấm bang chúng bén mảng.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thiết Chưởng Công** (鐵掌功 — 13 chiêu chưởng lực âm-cương kết hợp, uy lực sánh ngang Hàng Long Thập Bát Chưởng), **Thủy Thượng Phiêu** (khinh công chạy trên mặt nước).
7. **`signatureMechanic`:** *"Thủy Thượng Phiêu & Thiết Chưởng Phá Giáp"* — lướt qua mặt nước/đầm lầy không bị giảm tốc hay chìm, tích nhiệt Thiết Chưởng gây bỏng nặng và vỡ khiên/phòng thủ mục tiêu chỉ sau 1 nhịp chưởng.

### 28. Hoàng Hà Bang (黃河幫) & Liên Minh Cao Thủ Triệu Vương Phủ (趙王府)
1. **Tên môn phái:** **Hoàng Hà Bang** (黃河幫) & **Triệu Vương Phủ** (趙王府)
2. **Tác phẩm & Mốc thời đại:** *Anh Hùng Xạ Điêu* (Nam Tống)
3. **Sơn môn / Địa bàn:** Lưu vực sông Hoàng Hà & Triệu Vương Phủ tại Trung Đô (Yên Kinh – Đại Kim)
4. **Tổ sư & Nhân vật tiêu biểu:** Hoàng Hà Bang: Bang chủ **Sa Thông Thiên** (沙通天 — "Quỷ Môn Long Vương"), **Hầu Thông Hải** (侯通海 — "Tam Đầu Giao"), **Hoàng Hà Tứ Quỷ** (Thẩm Thanh Cương, Mã Thanh Hùng, Tiền Thanh Kiện, Ngô Thanh Liệt); Triệu Vương Phủ: **Hoàn Nhan Hồng Liệt** (完顏洪烈), **Dương Khang**, cùng nhóm khách khanh tà phái: **Bành Liên Hổ** ("Thiên Thủ Nhân Đồ"), **Lương Tử Ông** ("Sâm Tiên Lão Quái" — Trường Bạch Sơn), **Linh Trí Thượng Nhân** (Mật Tông Tây Tạng).
5. **Phân loại phe phái & Môn quy:** Bang hội lục lâm – Thế lực Triều đình Đại Kim. Tập hợp giang hồ thảo khấu, dị nhân vì vàng bạc tước vị để săn *Vũ Mục Di Thư* & phá hoại võ lâm Nam Tống.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thiết Mái Chèo / Thiết Tưởng & Thủy Chiến Công** (Sa Thông Thiên), **Tam Đầu Giao Tam Cổ Xoa / Thiết Thương** (Hầu Thông Hải), **Câu Hồn Thương & Bàn Tay Ngàn Máu / Tà Ám Khí** (Bành Liên Hổ), **Dược Xà Huyết Công** (Lương Tử Ông), **Đại Thủ Ấn & Độc Sa Chưởng** (Linh Trí Thượng Nhân).
7. **`signatureMechanic`:** *"Hợp Binh Vương Phủ & Hút Huyết Dược Xà"* — phối hợp 5 hệ kỹ năng dị hợm (thủy chiến chèo thép, phóng kim châm Liên Hổ, Đại Thủ Ấn, hút tinh huyết rắn tăng giới hạn máu) nhưng thiếu sự gắn kết (dễ tự tan rã nếu chủ tướng Vương Phủ thất thế).

### 29. Tiên Hà Phái / Vân Tê Tự (仙霞派 / 雲棲寺)
1. **Tên môn phái:** **Tiên Hà Phái** (仙霞派)
2. **Tác phẩm & Mốc thời đại:** *Anh Hùng Xạ Điêu* (Nam Tống)
3. **Sơn môn / Địa bàn:** Chùa Vân Tê (Vân Tê Tự, Lâm An Phủ — Hàng Châu) & vùng núi Tiên Hà (Chiết–Mân)
4. **Tổ sư & Nhân vật tiêu biểu:** **Khô Mộc Đại Sư** (枯木大師 — trụ trì Vân Tê Tự), **Lục Quán Anh** (đệ tử tục gia — về sau cũng là Thiếu trang chủ Quy Vân Trang).
5. **Phân loại phe phái & Môn quy:** Phật môn Chính đạo địa phương (Giang Nam). Trung hậu, hành hiệp trượng nghĩa nhưng nhẹ dạ dễ bị tiểu nhân lợi dụng (như bị Đoàn Thiên Đức lừa gây hiểu lầm với Khâu Xứ Cơ).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Võ công **Tiên Hà Phái** (thiền trượng, quyền chưởng nội gia Phật môn Chiết Giang, đao pháp cơ bản truyền cho Lục Quán Anh).
7. **`signatureMechanic`:** *"Hộ Tống Thiền Tâm"* — buff bảo vệ và giải trừ trạng thái bất lợi cho đồng minh/NPC dân thường khi làm nhiệm vụ hộ tống, kèm đòn thiền trượng đẩy lùi diện gần.

### 30. Giang Nam Thất Quái (江南七怪)
1. **Tên môn phái:** **Giang Nam Thất Quái** (江南七怪 — Hiệp hội kết nghĩa bảy vị hiệp khách Giang Nam)
2. **Tác phẩm & Mốc thời đại:** *Anh Hùng Xạ Điêu* (Nam Tống; Kha Trấn Ác sống qua cả *Thần Điêu*)
3. **Sơn môn / Địa bàn:** Gia Hưng (Chiết Giang) & vùng thảo nguyên Mông Cổ (18 năm dạy võ cho Quách Tĩnh)
4. **Tổ sư & Nhân vật tiêu biểu:** **Kha Trấn Ác** (Phi Thiên Biên Bức — dùng thiết trượng, tật lê độc, Hàng Ma Trượng Pháp), **Chu Thông** (Diệu Thủ Thư Sinh — quạt sắt, Phân Cân Thác Cốt Thủ, Thuật Diệu Thủ Không Không), **Hàn Bảo Câu** (Mã Vương Thần — Kim Long Tiên Pháp), **Nam Hy Nhân** (Nam Sơn Tiều Tử — đòn gánh Nam Sơn Chưởng), **Trương A Sinh** (Tiếu Di Lặc — dao mổ & ngoại công), **Toàn Kim Phát** (Náo Thị Hiệp Ẩn — cán cân lớn Hô Diên Thương Pháp biến thể), **Hàn Tiểu Oánh** (Việt Nữ Kiếm — truyền nhân **Việt Nữ Kiếm Pháp**).
5. **Phân loại phe phái & Môn quy:** Hiệp hội Giang hồ Chính nghĩa (không lập tông môn quy mô nhưng truyền nghệ cho Quách Tĩnh như một sư môn tập thể). Trọng chữ Tín hơn mạng sống (đánh cược 18 năm với Khâu Xứ Cơ dù phải ra tận Mông Cổ).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Tổ hợp 7 loại binh khí thị dân – kỳ môn: **Thiết Trượng & Độc Tật Lê, Thiết Phiến, Kim Long Tiên, Đòn Gánh Sắt, Dao Mổ, Cân Lớn, Trường Kiếm (Việt Nữ Kiếm Pháp)** và thuật **Thính Phong Biện Khí** của người mù.
7. **`signatureMechanic`:** *"Thất Quái Hợp Kích & Diệu Thủ Không Không"* — chuyển đổi qua lại 7 loại binh khí thị dân độc dị theo từng tình huống (móc túi/cướp đồ chiến lợi phẩm địch bằng Chu Thông, nghe tiếng đánh chuẩn xác dù bị mù bởi Kha Trấn Ác).


## GIAI ĐOẠN IV: NAM TỐNG (TRUNG – HẬU KỲ) — *THẦN ĐIÊU HIỆP LỮ* (神鵰俠侶)

### 31. Cổ Mộ Phái (古墓派) & Nhánh Ly Khai Xích Luyện / Ngũ Độc Bí Truyền (赤練仙子 / 五毒秘傳)
1. **Tên môn phái:** **Cổ Mộ Phái** (古墓派) — kèm nhánh phản đồ **Xích Luyện (Ngũ Độc Bí Truyền)** của Lý Mạc Sầu
2. **Tác phẩm & Mốc thời đại:** *Anh Hùng Xạ Điêu* (nhắc qua Lâm Triều Anh) → *Thần Điêu Hiệp Lữ* (Nam Tống) → *Ỷ Thiên Đồ Long Ký* (hậu nhân Hoàng Sam Nữ Tử)
3. **Sơn môn / Địa bàn:** Hoạt Tử Nhân Mộ (活死人墓), sau núi Chung Nam (Thiểm Tây)
4. **Tổ sư & Nhân vật tiêu biểu:** **Lâm Triều Anh** (林朝英 — khai sáng để khắc chế Toàn Chân); nha hoàn truyền nhân (sư phụ Tiểu Long Nữ & Lý Mạc Sầu), Tôn Bà Bà; **Tiểu Long Nữ** (小龍女 — Chưởng môn đời 3), **Dương Quá** (楊過 — Thần Điêu Đại Hiệp); **Hoàng Sam Nữ Tử** (hậu nhân đời sau trong *Ỷ Thiên*); Nhánh ly khai: **"Xích Luyện Tiên Tử" Lý Mạc Sầu** (李莫愁), Hồng Lăng Ba, Lục Vô Song.
5. **Phân loại phe phái & Môn quy:** Ẩn thế Chính-Trung lập (chủ trương thanh tâm quả dục). Truyền thống **chỉ nhận nữ đệ tử, thề độc suốt đời không rời cổ mộ** trừ khi có người đàn ông cam tâm chết thay mình (Dương Quá là ngoại lệ nam đầu tiên). Lý Mạc Sầu phản sư môn lập nhánh tàn bạo riêng chuyên hạ độc và tàn sát họ Lục/họ Hà.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Nội công: **Ngọc Nữ Tâm Kinh** (玉女心經 — song tu nam-nữ thoát y giải nhiệt), **Cửu Âm Chân Kinh** (bản khắc trong thạch thất); Kiếm/Thủ: **Ngọc Nữ Kiếm Pháp**, **Ngọc Nữ Tố Tâm Kiếm Pháp** (song kiếm hợp bích hoặc tay không phân thân theo thuật Song Thủ Hỗ Bác), **Thiên La Địa Võng Thế**, **Mỹ Nữ Quyền Pháp**; Binh khí/Ám khí: **Quân Tử Kiếm / Thục Nữ Kiếm**, **Bạch Kim Thủ Sáo & Ngân Ti**, **Ngọc Phong Châm** (kèm điều khiển Ngọc Phong ong trắng); Tuyệt học tự sáng tạo của Dương Quá: **Ám Nhiên Tiêu Hồn Chưởng** (黯然銷魂掌 — 17 chiêu cực mạnh khi bi thương); Nhánh Xích Luyện (Lý Mạc Sầu): **Xích Luyện Thần Chưởng / Ngũ Độc Thần Chưởng** (từ *Ngũ Độc Bí Truyền*), **Băng Phách Ngân Châm**, phất trần (Tam Vô Tam Bất Thủ).
7. **`signatureMechanic`:** *"Ngọc Nữ Song Kiếm & Đoạn Tình Tâm Cảnh"* — giữ thanh cảm xúc *Thanh Tâm* tăng chí mạng/né tránh Ngọc Nữ Kiếm hoặc tụ *Bi Thương* mở khóa chiêu cuối Ám Nhiên Tiêu Hồn Chưởng; triệu hồi bầy Ngọc Phong hoặc ghép đôi Song Kiếm Hợp Bích với đồng hành; nhánh Xích Luyện dùng *Phất Trần + Băng Phách Ngân Châm* tích độc tàn phá hồi máu.

### 32. Mông Cổ Quốc Sư Phủ / Tây Tạng Mật Tông – Kim Cang Tông (蒙古國師府 / 藏邊密宗)
1. **Tên môn phái:** **Tây Tạng Mật Tông – Kim Cang Tông / Mông Cổ Quốc Sư Phủ** (金輪寺 / 蒙古國師府)
2. **Tác phẩm & Mốc thời đại:** *Thần Điêu Hiệp Lữ* (Nam Tống)
3. **Sơn môn / Địa bàn:** Kim Luân Tự (Tây Tạng) & Đại doanh Mông Cổ (Hốt Tất Liệt / Mông Kha)
4. **Tổ sư & Nhân vật tiêu biểu:** **Kim Luân Pháp Vương** (金輪法王 — Mông Cổ Quốc sư), **Đạt Nhĩ Ba** (達爾巴), **Hoắc Đô** (霍都 — Hoàng tử Mông Cổ phản bội), cùng các khách khanh dị vực tụ dưới trướng Mông Cổ: **Tiêu Tương Tử** (瀟湘子 — Cương Thi Quyền / Khốc Tang Bổng), **Doãn Khắc Tây** (尹克西 — thương nhân Ba Tư, Bạch Long Tiên), **Ni Ma Tinh** (尼摩星 — cao thủ Thiên Trúc, Thích Xà Kiếm / Thiết Tật Lê).
5. **Phân loại phe phái & Môn quy:** Dị vực Tôn giáo – Triều đình Mông Cổ (phe đối địch chính của võ lâm Tương Dương). Kết hợp tu hành Mật Tông Tạng truyền với tham vọng chính trị xâm lược Trung Nguyên.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Long Tượng Bát Nhã Công** (龍象般若功 — 13 tầng, Kim Luân luyện tới tầng 10 lực tay nghìn cân), **Ngũ Luân Đại Chuyển** (5 bánh xe vàng-bạc-đồng-sắt-chì bay xoay tấn công độc lập), **Vô Thượng Đại Lực Chử Pháp** (chùy vàng nặng — Đạt Nhĩ Ba), **Cuồng Phong Tấn Lôi Công & Quạt Xếp Độc** (Hoắc Đô).
7. **`signatureMechanic`:** *"Long Tượng Thần Lực & Ngũ Luân Phi Chuyển"* — tích tầng Long Tượng (1→10) tăng thuần lực vật lý đánh bật lùi và phá khiên mọi đối thủ, đồng thời ném 5 Kim Luân bay quỹ đạo boomerang xoay cắt liên hoàn trên sân.

### 33. Tuyệt Tình Cốc (絕情谷)
1. **Tên môn phái:** **Tuyệt Tình Cốc** (絕情谷)
2. **Tác phẩm & Mốc thời đại:** *Thần Điêu Hiệp Lữ* (Nam Tống)
3. **Sơn môn / Địa bàn:** Thung lũng biệt lập giữa dãy núi hoang vu miền Bắc (trồng đầy hoa Tình và Đoạn Trường Thảo)
4. **Tổ sư & Nhân vật tiêu biểu:** Tổ tiên nhà Công Tôn (từ thời Đường tị nạn lập cốc); **Công Tôn Chỉ** (公孫止 — Cốc chủ), **Cừu Thiên Xích** (裘千尺 — "Thiết Chưởng Liên Hoa", vợ Công Tôn Chỉ), **Công Tôn Lục Ngạc** (公孫綠萼), Phàn Nhất Ông (trước khi tách đi).
5. **Phân loại phe phái & Môn quy:** Ẩn thế Gia tộc (ngoài thanh cao, trong hiểm độc). Đời đời cấm sát sinh, ăn chay tuyệt dục, tuyệt đối cô lập với thế giới bên ngoài để giữ bí mật hoa Tình và **Tuyệt Tình Đan**.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Âm Dương Đảo Loạn Nhận Pháp** (陰陽倒亂刃法 — tay phải cầm Hắc Kiếm đánh chiêu đao, tay trái cầm Kim Đao đánh chiêu kiếm), **Bế Huyệt Công** (không ăn mặn để giữ nội công, phá giới sẽ tản công), **Ngư Võng Trận** (漁網陣 — lưới tơ vàng gắn móc câu tẩm độc), **Đoạn Trường Thảo & Độc Hoa Tình**, **Tảo Hột Châm** (hạt táo bắn bằng nội lực — Cừu Thiên Xích).
7. **`signatureMechanic`:** *"Âm Dương Đảo Loạn & Ngư Võng Hoa Tình"* — hoán đổi logic đao-kiếm gây rối loạn phản đòn (Parry) của kẻ địch, kết hợp tung *Ngư Võng Trận* khóa di chuyển và cấy độc *Hoa Tình* (đối thủ càng dùng nội lực/yêu cầu giải cứu càng rút máu nhanh).

### 34. Vạn Thú Sơn Trang (萬獸山莊)
1. **Tên môn phái:** **Vạn Thú Sơn Trang** (萬獸山莊)
2. **Tác phẩm & Mốc thời đại:** *Thần Điêu Hiệp Lữ* (Nam Tống)
3. **Sơn môn / Địa bàn:** Sơn trang phía Bắc (gần Phong Lăng Độ / Hà Bắc – Sơn Tây)
4. **Tổ sư & Nhân vật tiêu biểu:** **Sử Thị Ngũ Huynh Đệ** (**Sử Bá Uy** "Bạch Ngạch Sơn Quân", **Sử Trọng Mãnh** "Quản Kiến Tử", **Sử Thúc Cương** "Kim Giáp Sư Vương", **Sử Quý Cường** "Đại Lực Thần", **Sử Mạnh Tiệp** "Bát Thủ Tiên Viên").
5. **Phân loại phe phái & Môn quy:** Thế gia Ngự Thú (Trung lập – sau quy phục Thần Điêu Đại Hiệp Dương Quá). Chuyên nghề thuần hóa, điều khiển mãnh thú (hổ, báo, voi, sư tử, chim ưng) bằng tiếng còi và bí thuật gia truyền.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Võ công Bách Thú Quyền/Chưởng (mô phỏng hổ, báo, vượn), Bách Thảo Độc/Thuốc trị thương thú, đội hình **Mãng Thú Chiến Trận** (điều động bầy mãnh thú phối hợp tấn công).
7. **`signatureMechanic`:** *"Triệu Hồi Bách Thú Chiến Trận"* — điều khiển cùng lúc các linh thú/mãnh thú chuyên biệt (Hổ xé giáp, Voi húc đẩy, Ưng trinh sát tầm xa) cộng hưởng kỹ năng với chủ nhân.

### 35. Tây Sơn Nhất Quật Quỷ (西山一窟鬼)
1. **Tên môn phái:** **Tây Sơn Nhất Quật Quỷ** (西山一窟鬼)
2. **Tác phẩm & Mốc thời đại:** *Thần Điêu Hiệp Lữ* (Nam Tống)
3. **Sơn môn / Địa bàn:** Vùng Tây Sơn (Sơn Tây / gần Tương Dương – Phong Lăng Độ)
4. **Tổ sư & Nhân vật tiêu biểu:** Bộ 10 huynh đệ kết nghĩa: **Trường Tu Quỷ Phàn Nhất Ông** (長鬚鬼 樊一翁 — cựu đại đệ tử Tuyệt Tình Cốc, cầm đầu), Điếu Tử Quỷ, Vô Thường Quỷ, Thôi Mệnh Quỷ, Đại Đầu Quỷ, Thảo Trái Quỷ, Sát Thần Quỷ, Tang Môn Quỷ, Tiếu Quỷ (nữ hồng y), Tiếu Diện Quỷ.
5. **Phân loại phe phái & Môn quy:** Bang hội / Nhóm quái kiệt Hắc đạo cải tà quy chính (về sau quy thuận Dương Quá, tử chiến bảo vệ Tương Dương). Kết nghĩa huynh đệ đồng sinh cộng tử, ngoại hình dị dạng, chiêu thức quái chiêu.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** 10 loại kỳ binh quái chiêu riêng biệt: **Cương Trượng** (Phàn Nhất Ông), dây thừng treo cổ (Điếu Tử Quỷ), song thương, địa đường đao, **bát giác đồng chùy & khinh công ếch nhảy** (Đại Đầu Quỷ), sổ sách bằng thép sắc (Thảo Trái Quỷ), liên tử thương, đao, **độc vụ mê tâm** (Tiếu Diện Quỷ).
7. **`signatureMechanic`:** *"Thập Quỷ Loạn Chiến"* — mỗi kỹ năng triệu hồi/chuyển dạng 1 thành viên Thập Quỷ xuất kích từ góc khuất (dây thừng trói cổ, sổ thép chém rách giáp, khói độc cười mê hoặc).

### 36. Kiếm Trủng – Mạch Độc Cô Cầu Bại (獨孤求敗 / 劍塚)
1. **Tên môn phái:** **Kiếm Trủng – Truyền thừa Độc Cô Cầu Bại** (獨孤求敗 / 劍塚 — không thành lập bang phái)
2. **Tác phẩm & Mốc thời đại:** *Thần Điêu Hiệp Lữ* (Nam Tống — ảnh hưởng sâu rộng tới cả *Tiếu Ngạo Giang Hồ* và *Lộc Đỉnh Ký* sau này)
3. **Sơn môn / Địa bàn:** Hang núi sâu gần Tương Dương (nơi chôn 4 thanh kiếm và Thần Điêu sinh sống)
4. **Tổ sư & Nhân vật tiêu biểu:** **Kiếm Ma Độc Cô Cầu Bại** (獨孤求敗); **Thần Điêu** (người giữ mộ & dẫn dắt), **Dương Quá** (người kế thừa Huyền Thiết Trọng Kiếm).
5. **Phân loại phe phái & Môn quy:** Kỳ ngộ Ẩn thế tối thượng. Không có môn đồ trực tiếp; người hữu duyên được Thần Điêu công nhận sẽ tự ngộ qua bia đá và 4 thanh kiếm.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** 4 cảnh giới kiếm đạo: **Lăng Lệ Cương Mãnh Kiếm** (Thanh Phong Lợi Kiếm), **Tử Vi Nhuyễn Kiếm** (bỏ vì ngộ sát nghĩa sĩ), **Huyền Thiết Trọng Kiếm** ("Trọng kiếm vô phong, đại xảo bất công" — luyện trong thác nước và sóng biển), **Mộc Kiếm → Vô Kiếm Thắng Hữu Kiếm** (cỏ cây hoa lá đều thành kiếm khí).
7. **`signatureMechanic`:** *"Tứ Cảnh Trọng Kiếm"* — tiến hóa vũ khí qua 4 tầng: Lợi Kiếm (bạo kích) → Huyền Thiết Trọng Kiếm (đòn đánh chậm nhưng nghiền nát mọi chiêu phản đòn/vũ khí) → Mộc Kiếm/Vô Kiếm (chém sóng kiếm khí bằng nội lực thuần túy).

### 37. Gia Hưng Lục Gia Trang (嘉興陸家莊) & Hắc Long Đàm (黑龍潭)
1. **Tên môn phái:** **Lục Gia Trang (Gia Hưng)** & **Hắc Long Đàm** (嘉興陸家莊 / 黑龍潭)
2. **Tác phẩm & Mốc thời đại:** *Thần Điêu Hiệp Lữ* (Nam Tống; Anh Cô khởi từ *Anh Hùng Xạ Điêu*)
3. **Sơn môn / Địa bàn:** Gia Hưng (Chiết Giang) & vùng đầm lầy Hắc Long Đàm (gần am Nhất Đăng)
4. **Tổ sư & Nhân vật tiêu biểu:** Lục Gia Trang: **Lục Triển Nguyên** (陸展元), Hà Nguyễn Quân, **Lục Lập Đỉnh** (陆立鼎), Lục Vô Song, Trình Anh *(lưu ý: khác với Thái Hồ Quy Vân Trang của Lục Thừa Phong)*; Hắc Long Đàm: **Anh Cô** (瑛姑 / Thần Toán Tử Lưu Anh).
5. **Phân loại phe phái & Môn quy:** Thế gia võ học địa phương (Lục Gia Trang) & Ẩn thế kỳ nhân (Anh Cô).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Lục Gia Trang: **Lục Gia Đao Pháp**; Hắc Long Đàm: **Nê Thu Công** (泥鰍功 — thân pháp trơn tuột như cá chạch thoát mọi cầm nã), **Hàn Âm Tiễn / Thiết Châm**, **Cửu Cung Bát Quái Số Học Trận** (trận đồ toán học giam chân cao thủ), **Cửu Vĩ Linh Hồ**.
7. **`signatureMechanic`:** *"Nê Thu Hoạt Thân & Cửu Cung Mê Trận"* — thân pháp *Nê Thu Công* miễn nhiễm toàn bộ hiệu ứng trói/ôm giữ, kết hợp trận Cửu Cung đầm lầy làm lạc hướng di chuyển của kẻ địch.

---

## GIAI ĐOẠN V: NGUYÊN MẠT MINH SƠ — *Ỷ THIÊN ĐỒ LONG KÝ* (倚天屠龍記)

*(Lưu ý: Thiếu Lâm Phái & Cái Bang vẫn giữ vai trò cốt lõi ở giai đoạn này — đã mô tả mạch xuyên suốt ở mục 3 và 4).*

### 38. Võ Đang Phái (武當派)
1. **Tên môn phái:** **Võ Đang Phái** (武當派)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ (khởi từ cuối *Thần Điêu* khi Trương Quân Bảo rời Thiếu Lâm)
3. **Sơn môn / Địa bàn:** Núi Võ Đang (Tử Tiêu Cung, Hồ Bắc)
4. **Tổ sư & Nhân vật tiêu biểu:** **Trương Tam Phong** (張三豐 / Trương Quân Bảo — mang nền tảng Cửu Dương Công từ Giác Viễn); **Võ Đang Thất Hiệp** (Tống Viễn Kiều, Du Liên Châu, Du Đại Nham, Trương Tùng Khê, Trương Thúy Sơn, Ân Lê Đình, Mạc Thanh Cốc); đời 3: Tống Thanh Thư, **Trương Vô Kỵ** (gốc Võ Đang).
5. **Phân loại phe phái & Môn quy:** Chính đạo Thái Sơn Bắc Đẩu (đứng ngang Thiếu Lâm trong Lục Đại Phái). Lấy Đạo gia vô vi và Nhân nghĩa hiệp tâm làm gốc; **tuyệt đối nghiêm cấm ỷ thế hiếp người**, đệ tử làm điều ác bị phế võ công trục xuất.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Nội công: **Võ Đang Cửu Dương Công**, **Thuần Dương Vô Cực Công**; Khinh công: **Thê Vân Tung** (梯雲縱 — đạp không đổi hướng trên không trung); Tuyệt học sáng tạo lúc bách tuế: **Thái Cực Quyền** (太極拳), **Thái Cực Kiếm** (太極劍 — lấy nhu khắc cương, quên hết chiêu thức chỉ giữ kiếm ý); Ngoài ra còn **Thần Môn Thập Tam Kiếm**, **Hổ Trảo Tuyệt Hộ Thủ**, **Chân Võ Thất Tiệt Trận** (7 người hợp trận ngang 64 cao thủ).
7. **`signatureMechanic`:** *"Thái Cực Tá Lực & Thê Vân Đạp Không"* — hệ thống *Đón Đòn Chậm (Delayed Parry)* biến 100% lực đánh của địch thành sát thương phản ngược theo vòng tròn Thái Cực, cộng cơ chế nhảy 2 nhịp trên không né kỹ năng mặt đất.

### 39. Nga Mi Phái (峨嵋派)
1. **Tên môn phái:** **Nga Mi Phái** (峨嵋派)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ (tiền thân từ Quách Tương cuối *Thần Điêu*)
3. **Sơn môn / Địa bàn:** Núi Nga Mi (Tứ Xuyên)
4. **Tổ sư & Nhân vật tiêu biểu:** **Quách Tương** (郭襄 — Tổ sư); Phong Lăng Sư Thái (đời 2); **Diệt Tuyệt Sư Thái** (滅絕師太 — đời 3); Kỷ Hiểu Phù, Bối Cẩm Nghi, Đinh Mẫn Quân, **Chu Chỉ Nhược** (周芷若 — đời 4).
5. **Phân loại phe phái & Môn quy:** Chính đạo trong Lục Đại Phái (thiên nữ giới). Chưởng môn nắm giữ **Ỷ Thiên Kiếm** (bên trong giấu bí mật Cửu Âm Chân Kinh & Võ Mục Di Thư thời mới); Diệt Tuyệt quy định môn quy **cực đoan thù ghét Minh Giáo**, đệ tử tư thông với "ma giáo" lập tức xử tử.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Nga Mi Cửu Dương Công**, **Kim Đỉnh Miên Chưởng**, **Phiêu Tuyết Xuyên Vân Chưởng**, **Diệt Kiếm – Tuyệt Kiếm** (Nga Mi Kiếm Pháp), **Hồi Phong Phất Liễu Kiếm**, **Tứ Tượng Chưởng**, **Phật Quang Phổ Chiếu**; thần binh **Ỷ Thiên Kiếm**; giai đoạn Chu Chỉ Nhược dùng thêm *Cửu Âm Bạch Cốt Trảo* & *Bạch Mãng Tiên Pháp* bản tốc thành.
7. **`signatureMechanic`:** *"Ỷ Thiên Trảm & Diệt Tuyệt Kiếm Ý"* — thanh Kiếm Ý càng tăng khi đánh trực diện vào phe Tà/Ma; đòn *Diệt Kiếm* xuyên thấu trực tiếp vũ khí thường và kết liễu mục tiêu thấp máu bằng Phật Quang Phổ Chiếu.

### 40. Côn Lôn Phái (崑崙派)
1. **Tên môn phái:** **Côn Lôn Phái** (崑崙派)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ
3. **Sơn môn / Địa bàn:** Núi Côn Lôn – Tam Thánh Am (Tây Vực / Tân Cương)
4. **Tổ sư & Nhân vật tiêu biểu:** **"Côn Lôn Tam Thánh" Hà Túc Đạo** (何足道 — tiền bối lừng danh Cầm-Kỳ-Kiếm Tam Tuyệt); Chưởng môn **Hà Thái Xung** ("Thiết Cầm Tiên Sinh" 何太沖), Thái thượng chưởng môn **Ban Thục Nhàn** (班淑嫻), Tây Hoa Tử, Vệ Bích.
5. **Phân loại phe phái & Môn quy:** Chính đạo Tây Vực (trong Lục Đại Phái). Hà Thái Xung – Ban Thục Nhàn nắm quyền kiểu gia trưởng hẹp hòi, trọng danh lợi, ỷ thế bắt nạt kẻ yếu dù mang danh chính phái; liên kết mật thiết với Hoa Sơn Phái.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Chính Lưỡng Nghi Kiếm Pháp** (正兩儀劍法 — biến hóa Thái cực sinh Lưỡng nghi, phối hợp với Phản Lưỡng Nghi Đao Pháp của Hoa Sơn thành **Chính Phản Lưỡng Nghi Đao Kiếm Hợp Bích**), **Tấn Lôi Kiếm Pháp**, **Lưỡng Nghi Hà Tác Kiếm**, **Vũ Đả Lê Hoa Chùy / Trùy**, Thiết Cầm Cầm Khúc (Hà Túc Đạo – Hà Thái Xung), Đạp Tuyết Vô Ngân khinh công.
7. **`signatureMechanic`:** *"Chính Lưỡng Nghi Kiếm Trận"* — kiếm pháp di chuyển theo đồ hình Âm-Dương 64 phương vị (tăng bội hiệu quả và tạo lưới kiếm không khe hở khi đứng cặp đôi hoặc phối hợp với đao thủ Hoa Sơn).

### 41. Không Động Phái (崆峒派)
1. **Tên môn phái:** **Không Động Phái** (崆峒派)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ
3. **Sơn môn / Địa bàn:** Núi Không Động (Cam Túc)
4. **Tổ sư & Nhân vật tiêu biểu:** Tổ sư **Mộc Linh Tử** (木靈子 — sáng chế Thất Thương Quyền); không có chưởng môn đơn lẻ mà do **Không Động Ngũ Lão** đồng quản (nguyên tác ghi tên 4 vị: **Quan Năng** 關能, **Tông Duy Hiệp** 宗維俠, **Đường Văn Lượng** 唐文亮, **Thường Kính Chi** 常敬之 "Nhất Quyền Đoạn Nhạc"; vị thứ 5 không nêu tên trong chính văn).
5. **Phân loại phe phái & Môn quy:** Chính đạo trong Lục Đại Phái. Nóng tính bảo thủ, trọng thể diện môn phái; mang thù sâu sắc việc Tạ Tốn cướp *Thất Thương Quyền Phổ*.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thất Thương Quyền** (七傷拳 — 1 quyền phát ra 7 luồng kình lực cương-nhu-hoành-trực khác nhau làm nát tạng phủ địch, nhưng *"Tiên thương kỷ, hậu thương địch"* nếu nội công chưa đạt tuyệt đỉnh), **Đoạt Mệnh Kim Hoa** (ám khí), Phi Long Thám Trảo.
7. **`signatureMechanic`:** *"Thất Thương Huyết Kình"* — đòn quyền gây sát thương nội thương xuyên hoàn toàn giáp vật lý và giảm giới hạn máu tối đa của địch, nhưng mỗi lần tung chiêu sẽ tự trừ một phần máu/nội thương của bản thân (có thể triệt tiêu tác dụng phụ nếu nội công đạt ngưỡng cao).

### 42. Hoa Sơn Phái (華山派)
1. **Tên môn phái:** **Hoa Sơn Phái** (華山派)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ (từ nguồn **Quảng Ninh Tử Hác Đại Thông** của Toàn Chân Giáo, sau phát triển rực rỡ ở *Tiếu Ngạo Giang Hồ*)
3. **Sơn môn / Địa bàn:** Núi Hoa Sơn (Thiểm Tây)
4. **Tổ sư & Nhân vật tiêu biểu:** Tiền thân truyền từ **Hác Đại Thông** (Toàn Chân); trong *Ỷ Thiên*: Chưởng môn **Tiên Vu Thông** (鮮于通 — "Thần Cơ Tử"), **Hoa Sơn Nhị Lão** (**Cao/Ải Nhị Lão**), Tiết Công Viễn.
5. **Phân loại phe phái & Môn quy:** Chính đạo trong Lục Đại Phái (trên danh nghĩa). Dưới thời Tiên Vu Thông, nội bộ giả nhân giả nghĩa, thủ đoạn âm hiểm (dùng độc trùng, phản bội ân nhân).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Phản Lưỡng Nghi Đao Pháp** (反兩儀刀法 — dùng bởi Cao/Ải Nhị Lão, kết hợp với Côn Lôn thành Chính Phản Lưỡng Nghi), **Ưng Xà Sinh Tử Bác** (Tiên Vu Thông dùng chiêu thức ưng-xà phối hợp quạt xếp giấu **Kim Tằm Cổ Độc** 金蠶蠱毒), Hoa Sơn Kiếm Pháp.
7. **`signatureMechanic`:** *"Phản Lưỡng Nghi & Độc Phiến Ngụy Quân Tử"* — (nhánh Cao/Ải Nhị Lão) xoay ngược nhịp công thủ phá vỡ trận đồ đối thủ; (nhánh Tiên Vu Thông) quạt xếp ẩn tàng Kim Tằm Cổ Độc kích nổ độc ẩn khi đối thủ tưởng mình đã đỡ thành công.

### 43. Minh Giáo – Trung Thổ Tổng Đàn (明教 / 光明頂)
1. **Tên môn phái:** **Minh Giáo (Ma Ni Giáo Trung Thổ)** (明教)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ
3. **Sơn môn / Địa bàn:** **Quang Minh Đỉnh** (núi Côn Lôn Tây Vực) & mạng lưới khắp Trung Nguyên (gắn kết phong trào Khăn Đỏ – Hồng Cân Quân phản Nguyên của Chu Nguyên Chương, Từ Đạt, Thường Ngộ Xuân)
4. **Tổ sư & Nhân vật tiêu biểu:** Khởi nguồn từ Ba Tư Ma Ni giáo truyền vào Trung Thổ thời Đường; Đời 33 **Dương Đỉnh Thiên** (陽頂天), đời 34 **Trương Vô Kỵ** (張無忌); **Quang Minh Tả/Hữu Sứ** (**Dương Tiêu**, **Phạm Dao**); **Tứ Đại Hộ Giáo Pháp Vương** (**Tử Sam Long Vương Đại Ỷ Ti**, **Bạch Mi Ưng Vương Ân Thiên Chính**, **Kim Mao Sư Vương Tạ Tốn**, **Thanh Dực Bức Vương Vi Nhất Tiếu**); **Ngũ Tán Nhân** (**Lãnh Khiêm**, **Bành Oánh Ngọc**, **Trương Trung**, **Chu Điên**, **Thuyết Bất Đắc**); **Ngũ Hành Kỳ** (Nhuệ Kim, Cự Mộc, Hồng Thủy, Liệt Hỏa, Hậu Thổ Kỳ); Côn Đô Tứ Môn (Thiên Địa Phong Lôi).
5. **Phân loại phe phái & Môn quy:** Giáo phái Khởi nghĩa (bị Lục Đại Phái vu là *"Ma Giáo"*, thực chất tôn chỉ hành thiện trừ ác, diệt bạo Nguyên cứu dân). Hệ thống phân cấp quân sự–tôn giáo chặt chẽ; cấm ăn thịt sát sinh vô cớ, coi trọng *"Thánh Hỏa Chiếu Thế, Liên Ngã Thế Nhân"*.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Càn Khôn Đại Na Di** (乾坤大挪移 — 7 tầng, kích phát tiềm năng & điều hướng mọi lực đánh), **Cửu Dương Thần Công** (Trương Vô Kỵ), **Sư Tử Hống & Thất Thương Quyền** (Tạ Tốn), **Hàn Băng Miên Chưởng & Thảo Thượng Phi** (Vi Nhất Tiếu), **Càn Khôn Nhất Khí Đại** (Thuyết Bất Đắc), **Thánh Hỏa Lệnh Thần Công**; quân giới **Ngũ Hành Kỳ Trận** (khiên thiết giáp, hỏa khí dầu hỏa, độc thủy, gỗ đá).
7. **`signatureMechanic`:** *"Càn Khôn Đại Na Di & Ngũ Hành Kỳ Trận"* — chệch hướng toàn bộ đường đạn và kỹ năng lao tới sang một mục tiêu khác trên sàn đấu 2.5D, đồng thời chuyển đổi linh hoạt Ngũ Hành Kỳ (Hỏa đốt liên hoàn, Thủy làm chậm/ăn mòn, Kim phản sát thương, Mộc hồi phục, Thổ tạo chướng ngại).

### 44. Thiên Ưng Giáo (天鷹教)
1. **Tên môn phái:** **Thiên Ưng Giáo** (天鷹教)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ
3. **Sơn môn / Địa bàn:** Vùng duyên hải Giang Nam / Chiết Giang (tổ chức Đại hội Dương Đao tại đảo Vương Bàn Sơn)
4. **Tổ sư & Nhân vật tiêu biểu:** **"Bạch Mi Ưng Vương" Ân Thiên Chính** (殷天正 — tách khỏi Minh Giáo lập giáo rồi sau hợp lưu lại về Quang Minh Đỉnh); **Nội Tam Đường** (Thiên Vi Đường – **Ân Dã Vương**, Tử Vi Đường – **Ân Tố Tố**, Thiên Thị Đường – Lý Thiên Viên); **Ngoại Ngũ Đàn** (Thanh Long – Trình Trào Phong, Bạch Hổ – Cao Sơn Vương, Chu Tước – Thường Kim Bằng, Huyền Vũ – Bạch Quy Thọ, Thần Xà – Phong Cung Ảnh).
5. **Phân loại phe phái & Môn quy:** Giáo phái Giang hồ (Nhánh ly khai của Minh Giáo; vừa hành xử tà khí/bá đạo khi tranh đoạt Đồ Long Đao, vừa cực kỳ trọng cốt nhục và đại nghĩa khi cứu Quang Minh Đỉnh). Phân quyền rạch ròi giữa Nội Tam Đường (cốt cán) và Ngoại Ngũ Đàn (chấp hành).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Ưng Trảo Cầm Nã Thủ** (鷹爪擒拿手 — Ân Thiên Chính bẻ gãy kiếm bằng tay không), **Huyết Trảo / Mai Hoa Châm / Tụ Tiễn Vô Ảnh Thần Châm** (Ân Tố Tố), Bàn Long Côn, Kim Long Tiên, đại lực ngạnh công.
7. **`signatureMechanic`:** *"Ưng Trảo Khóa Khí & Ngũ Đàn Bao Vây"* — đòn Cầm Nã Thủ chụp trúng sẽ khóa cứng vũ khí hoặc gãy khớp địch (câm lặng chiêu thức vũ khí trong vài giây), gọi ngũ đàn phong tỏa 5 hướng thoát thân.

### 45. Ba Tư Minh Giáo Tổng Đàn (波斯明教總壇)
1. **Tên môn phái:** **Ba Tư Minh Giáo Tổng Đàn** (波斯明教總壇)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ
3. **Sơn môn / Địa bàn:** Ba Tư (Iran cổ) — đưa hạm đội & sứ giả sang Đông Hải / Linh Xà Đảo
4. **Tổ sư & Nhân vật tiêu biểu:** Ảnh hưởng bởi **"Sơn Trung Lão Nhân" Hoắc Sơn** (霍山 — sáng lập nhánh sát thủ & viết **Thánh Hỏa Lệnh**); **Thập Nhị Bảo Thụ Vương** (Đại Thánh Bảo Thụ Vương...); **Phong Vân Nguyệt Tam Sứ** (Lưu Vân Sứ, Diệu Phong Sứ, Huy Nguyệt Sứ); **Đại Ỷ Ti** (Thánh Nữ cũ), **Tiểu Chiêu** (Thánh Nữ / Giáo chủ mới).
5. **Phân loại phe phái & Môn quy:** Tôn giáo Dị vực Tây Á (Tổng giáo uy quyền trên Trung Thổ Minh Giáo). Luật lệ hà khắc tuyệt đối: Thánh Nữ bắt buộc phải giữ **trinh tiết cả đời** (phạm luật thiêu sống); tranh quyền đoạt vị bằng Thánh Hỏa Lệnh.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thánh Hỏa Lệnh Thần Công** (聖火令神功 — chiêu thức quỷ dị phản mọi quy luật võ học Trung Nguyên, đánh từ góc bất khả thi, kết hợp 6 lệnh bài vàng 6 lệnh bài sắt cực cứng), Càn Khôn Đại Na Di (tàn bản), **Thấu Cốt Đinh**.
7. **`signatureMechanic`:** *"Thánh Hỏa Quỷ Đạo"* — đòn tấn công bằng Thánh Hỏa Lệnh đánh theo quỹ đạo lắt léo bất thường (bỏ qua cơ chế đỡ đòn phía trước và tự kích hoạt né chéo ngay giữa khung hình ra đòn).

### 46. Tây Vực Kim Cang Môn (西域金剛門)
1. **Tên môn phái:** **Tây Vực Kim Cang Môn** (西域金剛門)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ (từ thời Nam Tống biến cố Thiếu Lâm)
3. **Sơn môn / Địa bàn:** Tây Vực (sau phần lớn cao thủ làm tay sai cho Nhữ Dương Vương Phủ)
4. **Tổ sư & Nhân vật tiêu biểu:** **Hỏa Công Đầu Đà** (火工頭陀 — tạp dịch nhà bếp Thiếu Lâm bị đánh đập nên học lén võ công, đánh chết Thủ tọa Đạt Ma Đường Khổ Trí rồi trốn sang Tây Vực lập phái); **A Nhị**, **A Tam**, **Cương Tương** (giả danh tăng nhân "Không Tương" đánh lén Trương Tam Phong).
5. **Phân loại phe phái & Môn quy:** Tà phái Ngoại công Tây Vực (bội sư phản giáo với Thiếu Lâm, đầu quân Triều đình Nguyên). Trọng ngoại công tàn nhẫn đến cực hạn, thiếu nội công Phật gia hóa giải nên sát khí nặng, có phương thuốc gia truyền **Hắc Ngọc Đoạn Tục Cao**.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Đại Lực Kim Cang Chỉ** (大力金剛指 — bóp nát xương tứ chi đối thủ), **Kim Cang Bàn Nhược Chưởng** (cứng đến mức đẩy ngược nội lực nhưng dễ phản chấn), Ngoại công ngạnh công dị thường (A Nhị luyện thành thân mình bất hoại nhưng nội tạng yếu).
7. **`signatureMechanic`:** *"Kim Cang Phế Mạch & Hắc Ngọc Đoạn Tục"* — đòn *Đại Lực Kim Cang Chỉ* gây debuff *Gãy Tứ Chi* giảm 80% tốc độ/sát thương vĩnh viễn cho tới khi chữa trị, kèm dược phẩm *Hắc Ngọc Đoạn Tục Cao* hồi phục ngay cả hiệu ứng tàn phế nặng.

### 47. Nhữ Dương Vương Phủ (汝陽王府) — Cùng Huyền Minh Nhị Lão (玄冥二老) & Thần Tiễn Bát Hùng (神箭八雄)
1. **Tên môn phái:** **Nhữ Dương Vương Phủ** (汝陽王府)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ
3. **Sơn môn / Địa bàn:** Đại Đô (Bắc Kinh) & Lục Liễu Sơn Trang / Vạn An Tự
4. **Tổ sư & Nhân vật tiêu biểu:** Nhữ Dương Vương **Sát Hãn Thiếp Mộc Nhi**, **Vương Bảo Bảo**, Quận chúa **Triệu Mẫn** (Mẫn Mẫn Đặc Mục Nhĩ); Khách khanh đỉnh cao: **Huyền Minh Nhị Lão** (**Lộc Trượng Khách**, **Hạc Bút Ông** — đệ tử của **Bách Tổn Đạo Nhân** 百損道人, người sáng chế Huyền Minh Thần Chưởng); **A Đại** (Phương Đông Bạch — cựu trưởng lão Cái Bang); Khổ Đầu Đà (Phạm Dao nằm vùng); **Thần Tiễn Bát Hùng** (Triệu Nhất Thương, Tiền Nhị Bại, Tôn Tam Hủy, Lý Tứ Tồi, Chu Ngũ Thâu, Ngô Lục Phá, Trịnh Thất Diệt, Vương Bát Suy).
5. **Phân loại phe phái & Môn quy:** Thế lực Triều đình Đại Nguyên (chủ lực tiêu diệt Lục Đại Phái & Minh Giáo). Phối hợp quân đội thiết kỵ, cao thủ giang hồ mua chuộc, độc dược kỳ môn (Thập Hương Nhuyễn Cân Tán, Thất Trùng Thất Hoa Cao) và mưu lược chính trị của Triệu Mẫn.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Huyền Minh Thần Chưởng** (玄冥神掌 — âm hàn thấu xương, cực độc tích tụ lâu ngày không thể trục xuất bằng nội công thường), **Ỷ Thiên Kiếm** (cướp dùng tạm), **Thập Hương Nhuyễn Cân Tán** (độc mất toàn bộ nội lực), **Bát Phương Thần Tiễn Trận** (Thần Tiễn Bát Hùng), Khoái Kiếm của Phương Đông Bạch.
7. **`signatureMechanic`:** *"Huyền Minh Hàn Độc & Thập Hương Mưu Kế"* — cấy *Hàn Độc Huyền Minh* đóng băng dần kinh mạch (giảm hồi nội lực và khóa thanh máu tối đa trừ khi dùng Cửu Dương giải), kết hợp bẫy *Thập Hương Nhuyễn Cân Tán* và hỏa lực bắn tỉa Thần Tiễn Bát Hùng.

### 48. Điệp Cốc Y Tiên / Hồ Điệp Cốc (蝴蝶谷)
1. **Tên môn phái:** **Điệp Cốc Y Tiên** (蝴蝶谷 / 蝶谷醫仙 — không phải bang phái đông đệ tử mà là thánh địa y-độc của Minh Giáo)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ
3. **Sơn môn / Địa bàn:** Hồ Điệp Cốc (Giang Nam / vùng An Huy)
4. **Tổ sư & Nhân vật tiêu biểu:** **"Điệp Cốc Y Tiên" Hồ Thanh Ngưu** (胡青牛 — y giả Minh Giáo), **"Độc Tiên" Vương Nạn Cô** (王難姑 — vợ Hồ Thanh Ngưu), **Trương Vô Kỵ** (chân truyền y thuật & độc kinh).
5. **Phân loại phe phái & Môn quy:** Ẩn thế Y-Độc kỳ nhân (thuộc ngoại vi Minh Giáo). Quy tắc cực dị **"Kiến Tử Bất Cứu"** (ngoài người Minh Giáo tuyệt đối không chữa; không nhận tiền, chỉ đấu y-độc với vợ).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Hồ Thanh Ngưu Y Kinh** (chữa mọi kỳ độc, châm cứu nối mạch), **Vương Nạn Cô Độc Kinh** (hàng trăm loại độc thực vật–côn trùng phối chế giải – hạ độc); không chuyên võ công chiến đấu trực diện.
7. **`signatureMechanic`:** *"Y Độc Song Kinh"* — chuyên hỗ trợ/khắc chế cơ chế: châm cứu xóa sạch mọi debuff độc/nội thương (kể cả Huyền Minh/Sinh Tử Phù), đồng thời pha chế độc tố phá giải chính quy tắc hồi máu của đối phương.

### 49. Cự Kình Bang (巨鯨幫)
1. **Tên môn phái:** **Cự Kình Bang** (巨鯨幫)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ
3. **Sơn môn / Địa bàn:** Vùng biển Đông Hải / duyên hải Giang Chiết
4. **Tổ sư & Nhân vật tiêu biểu:** Bang chủ **Mạch Kình** (麥鯨 — bị Tạ Tốn ép đánh gãy tay và lấp bùn chết ngạt tại đảo Vương Bàn Sơn).
5. **Phân loại phe phái & Môn quy:** Bang hội Thủy khấu / Hải thương (Tiểu bang tà nhẹ, buôn bán đường biển kiêm cướp bóc, từng làm điều ác rồi bị Tạ Tốn trừng phạt).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Thủy chiến đường biển, **Cự Kình Đao / Trường Thương & Ngân Châm**.
7. **`signatureMechanic`:** *"Hải Triều Cự Kình"* — tăng tốc độ di chuyển và lực đánh khi giao chiến gần vùng nước/bến tàu, có chiêu quăng neo xích kéo mục tiêu vào tầm cận chiến.

### 50. Hải Sa Bang / Hải Sa Phái (海沙幫 / 海沙派)
1. **Tên môn phái:** **Hải Sa Bang / Hải Sa Phái** (海沙幫 / 海沙派)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ
3. **Sơn môn / Địa bàn:** Vùng duyên hải Đông Nam
4. **Tổ sư & Nhân vật tiêu biểu:** Tổng đà chủ **Nguyên Quảng Ba** (元廣波 — bị Tạ Tốn ép tự ăn muối độc của chính mình mà chết tại Vương Bàn Sơn).
5. **Phân loại phe phái & Môn quy:** Bang hội Buôn muối lậu & Giang hồ tả đạo (chuyên đầu độc đối thủ bằng muối độc để thâu tóm thương lộ).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Độc Diêm (Muối Độc Hải Sa)** & các chiêu quyền cước/binh khí thủy bộ phổ thông.
7. **`signatureMechanic`:** *"Độc Diêm Phủ Thực"* — rải muối độc lên vùng đất khiến kẻ địch giẫm phải bị ăn mòn giáp trụ và mất máu liên tục theo thời gian nếu di chuyển.

### 51. Thần Quyền Môn (神拳門)
1. **Tên môn phái:** **Thần Quyền Môn** (神拳門)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ
3. **Sơn môn / Địa bàn:** Vùng Giang Nam
4. **Tổ sư & Nhân vật tiêu biểu:** Chưởng môn **Quá Tam Quyền** (過三拳 — từng sát hại chị dâu Thôi Phi Yên vì cưỡng bức bất thành, bị Tạ Tốn vạch tội và đánh chết trên đảo Vương Bàn Sơn).
5. **Phân loại phe phái & Môn quy:** Tiểu môn phái Giang hồ (mang danh môn võ thuật nhưng chưởng môn đồi bại).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thần Quyền** (tự phụ đánh 3 quyền hạ địch thủ — thực tế võ công thuộc hàng nhị/tam lưu).
7. **`signatureMechanic`:** *"Tam Quyền Quyết Thắng"* — chuỗi đấm 3 nhịp nhanh dồn vào 1 mục tiêu duy nhất (nếu cả 3 đòn đều trúng thì gây choáng ngắn, nhưng hụt 1 nhịp sẽ tự hở sườn).

### 52. Ngũ Phượng Đao Môn (五鳳刀門)
1. **Tên môn phái:** **Ngũ Phượng Đao Môn** (五鳳刀門)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ
3. **Sơn môn / Địa bàn:** Vùng Hà Đông, Sơn Tây
4. **Tổ sư & Nhân vật tiêu biểu:** **Mạnh Chính Hồng** (孟正鴻), **Mạnh Chính Bằng** (孟正鵬 — bị Tạ Tốn giết khi đi dò la tung tích Đồ Long Đao; anh trai sau lên Võ Đang chúc thọ Trương Tam Phong và hóa giải ân oán).
5. **Phân loại phe phái & Môn quy:** Tiểu môn phái Trung lập/Chính nhẹ. Trọng tình huynh đệ và biết phân rõ phải trái khi hiểu chân tướng.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Ngũ Phượng Đao Pháp** (đao pháp 5 thế liên hoàn vùng Sơn Tây).
7. **`signatureMechanic`:** *"Ngũ Phượng Trảm"* — xuất 5 nhát chém hình cánh phượng nối tiếp nhau tạo vùng quét rộng phía trước mặt.

### 53. Đông Xuyên Vu Sơn Bang (東川巫山幫)
1. **Tên môn phái:** **Đông Xuyên Vu Sơn Bang** (東川巫山幫)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ
3. **Sơn môn / Địa bàn:** Vùng Vu Sơn – Đông Xuyên (giáp Tứ Xuyên / Trường Giang Tam Hiệp)
4. **Tổ sư & Nhân vật tiêu biểu:** Bang chủ **Mai Thạch Kiên** (梅石堅), **Hạ Lão Tam** (賀老三 — mưu bắt cóc Trương Vô Kỵ lúc nhỏ nên bị Du Liên Châu chặt 4 ngón tay và bị Trương Thúy Sơn đánh chết).
5. **Phân loại phe phái & Môn quy:** Tiểu bang hội vùng Ba Thục (trung-tà, hám lợi dò la Đồ Long Đao).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Quyền cước vùng Ba Thục & nuôi rắn nhỏ làm ám khí (như Hạ Lão Tam dùng độc xà).
7. **`signatureMechanic`:** *"Tụ Xà Ám Tập"* — giấu rắn độc nhỏ trong tay áo để đánh úp khi áp sát bắt giữ mục tiêu yếu máu.

### 54. Cao Ly Thanh Long Phái (高麗青龍派)
1. **Tên môn phái:** **Cao Ly Thanh Long Phái** (高麗青龍派)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ
3. **Sơn môn / Địa bàn:** Cao Ly (bán đảo Triều Tiên, sang Trung Nguyên săn Đồ Long Đao)
4. **Tổ sư & Nhân vật tiêu biểu:** Chưởng môn **Tuyền Kiến Nam** (泉建男 — bại dưới tay Trương Thúy Sơn khi vừa từ Băng Hỏa Đảo về).
5. **Phân loại phe phái & Môn quy:** Dị vực Ngoại bang (phái võ ngoại quốc tham chiến giang hồ Trung Nguyên).
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Xà Đầu Phán Quan Bút** (蛇頭判官筆 — bút phán quan đầu rắn điểm huyệt & đâm chém linh hoạt), kiếm/bút pháp Cao Ly.
7. **`signatureMechanic`:** *"Xà Đầu Điểm Huyệt"* — song bút đầu rắn đâm chuẩn xác các huyệt đạo cánh tay khiến đối phương rơi vũ khí tạm thời.

### 55. Điểm Thương Phái (點蒼派) & Các Thế Lực Nhỏ Khác Trong *Ỷ Thiên* (Long Môn Tiêu Cục, Tam Giang Bang, Trường Bạch Tam Cầm)
1. **Tên môn phái:** **Điểm Thương Phái** (點蒼派), cùng các lực lượng nhỏ: **Long Môn Tiêu Cục** (龍門鏢局), **Tam Giang Bang** (三江幫), **Trường Bạch Tam Cầm** (長白三禽)
2. **Tác phẩm & Mốc thời đại:** *Ỷ Thiên Đồ Long Ký* — Nguyên mạt Minh sơ *(Điểm Thương Phái chính thức được gọi tên qua Anh Hùng Thiếp trong Ỷ Thiên, sau tiếp tục nhắc ở Bích Huyết Kiếm & Tiếu Ngạo)*
3. **Sơn môn / Địa bàn:** Điểm Thương Sơn (Vân Nam); Giang Nam (Long Môn Tiêu Cục & Tam Giang Bang); vùng núi Trường Bạch (Trường Bạch Tam Cầm)
4. **Tổ sư & Nhân vật tiêu biểu:** Điểm Thương Phái: **Phù Trần Tử** (浮塵子), **Cổ Tùng Tử** (古松子), **Quy Tạng Tử** (歸藏子); Long Môn Tiêu Cục: Tổng tiêu đầu **"Đa Tí Hùng" Đô Đại Cẩm** (都大錦 — tục gia đệ tử Thiếu Lâm, cả nhà hơn 70 người bị Ân Tố Tố diệt môn vì để mất Du Đại Nham); Trường Bạch Tam Cầm (nhóm giữ Đồ Long Đao đầu truyện rồi bị đoạt mất).
5. **Phân loại phe phái & Môn quy:** Điểm Thương là **ẩn thế kiếm phái Chính đạo** ít giao du Trung Nguyên; Long Môn Tiêu Cục là **Thế lực Tiêu cục thương vận** sống bằng chữ Tín; Tam Giang Bang & Trường Bạch Tam Cầm là tiểu bang hội/hiệp nhóm địa phương.
6. **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Điểm Thương kiếm pháp (vùng Điền Nam); Tiêu cục: **Cương Đao, Cầm Nã Thủ Thiếu Lâm ngoại gia, Ám Khí hộ tiêu** (Đô Đại Cẩm).
7. **`signatureMechanic`:** *(Điểm Thương)* Kiếm khí Vân Nam ẩn dật tốc biến tầm trung; *(Long Môn Tiêu Cục)* Cơ chế *"Áp Tiêu Hộ Tống"* — nhận hợp đồng vận chuyển bảo vật/thương nhân xuyên bản đồ kèm phần thưởng danh vọng (nhưng bị truy sát toàn vùng nếu thất thoát hàng).

---

## MỤC KIỂM CHỨNG ĐÍNH CHÍNH (CÁC TÊN KHÔNG THUỘC NGUYÊN TÁC 5 BỘ ĐẦU)

Để tuyệt đối không bịa hay lẫn từ tiểu thuyết đời sau / game MMO vào thiết kế game, các cái tên hay được nhắc trong câu hỏi/cộng đồng đã được kiểm chứng thực tế qua `search_web`:
1. **Quỷ Cốc (鬼谷):** **KHÔNG tồn tại trong nguyên tác Kim Dung** — là môn phái do nhà phát triển game *Tân Thiên Long Bát Bộ* tự sáng tác (hoặc từ game *Quỷ Cốc Bát Hoang*).
2. **Bách Thảo Cốc (百草谷):** **KHÔNG tồn tại trong nguyên tác Kim Dung** — là môn phái trong game *Cổ Kiếm Kỳ Đàm 2*. Trong 5 bộ đầu Kim Dung chỉ có **Bách Hoa Cốc** (Chu Bá Thông), **Hồ Điệp Cốc** (Hồ Thanh Ngưu), **Tuyệt Tình Cốc** (Công Tôn Chỉ) và **Thần Nông Bang** (Tư Không Huyền).
3. **Bạch Y Giáo (白衣教):** **KHÔNG tồn tại trong nguyên tác Kim Dung** — là thế lực trong game *Ngã Đích Hiệp Khách*. Trong *Ỷ Thiên*, chỉ có giáo chúng **Minh Giáo / Thiên Ưng Giáo** hay mặc bạch y và bối cảnh lịch sử có **Bạch Liên Giáo** (Hàn Sơn Đồng – Hồng Cân Quân).
4. **Ngũ Độc Giáo / Ngũ Tiên Giáo (五毒教 / 五仙教):** **CHƯA xuất hiện ở 5 bộ đầu** — chỉ chính thức xuất hiện từ các bộ về sau (*Tiếu Ngạo Giang Hồ*, *Bích Huyết Kiếm*, *Lộc Đỉnh Ký*). Trong 5 bộ đầu, yếu tố Ngũ Độc nằm tại **Ngũ Độc Bí Truyền / Ngũ Độc Thần Chưởng (Xích Luyện Thần Chưởng)** của **Lý Mạc Sầu** (nhánh ly khai Cổ Mộ Phái trong *Thần Điêu*).
5. **Ưng Trảo Môn (鷹爪門 / 鷹爪擒拿門):** Tên chính thức *Ưng Trảo Nhạn Hành Môn* xuất hiện ở thời Thanh (*Phi Hồ Ngoại Truyện* / *Tuyết Sơn Phi Hồ*). Trong 5 bộ đầu chỉ có **Thiên Ưng Giáo** của Ân Thiên Chính (dùng *Ưng Trảo Cầm Nã Thủ*) và môn võ *Ưng Trảo Công* thuộc 72 tuyệt kỹ Thiếu Lâm.

---

## BẢNG TỔNG HỢP PHÂN LOẠI NHANH CHO THIẾT KẾ GAME CAO VÕ KIẾM HIỆP 2.5D

| STT | Môn phái / Thế lực | Thời đại gốc | (a) Hệ hình thế lực | (b) Vai trò thiết kế Game |
|:---:|---|---|---|---|
| 1 | **Việt Nữ Kiếm (A Thanh)** | Xuân Thu | Ẩn thế Kỳ nhân / Truyền thuyết | **Phái Phụ / Kỳ Ngộ** (Tuyệt kỹ tối thượng ẩn) |
| 2 | **Ngô Quốc Kiếm Sĩ** | Xuân Thu | Triều đình – Quân sự | **Thế lực NPC** (Bản đồ hồi tưởng / Bí cảnh) |
| 3 | **Thiếu Lâm Tự (+ Tây Vực Thiếu Lâm)** | Bắc Tống → Nguyên mạt | Tông môn Chính đạo (Phật môn) | **Phái Người Chơi Chính** |
| 4 | **Cái Bang (Ô Y / Tịnh Y)** | Bắc Tống → Nguyên mạt | Bang hội Giang hồ (Chính đạo) | **Phái Người Chơi Chính** |
| 5 | **Tiêu Dao Phái (+ Hàm Cốc Bát Hữu)** | Bắc Tống | Ẩn thế Kỳ môn (Đạo gia) | **Phái Người Chơi Chính** *(hoặc Kỳ Ngộ cấp cao)* |
| 6 | **Thiên Sơn Linh Thứu Cung (+ 36 Động 72 Đảo)** | Bắc Tống | Ẩn thế Bá quyền / Trung lập-Tà | **Phái Người Chơi Chính** *(36 Động 72 Đảo làm NPC phụ thuộc)* |
| 7 | **Tinh Túc Phái** | Bắc Tống | Tà phái / Độc môn Dị vực | **Phái Người Chơi Chính** *(hệ Tà/Độc)* |
| 8 | **Đại Lý Đoàn Thị / Thiên Long Tự (+ Nhất Đăng)** | Bắc Tống → Nam Tống | Thế gia Hoàng tộc – Phật môn | **Phái Người Chơi Chính** |
| 9 | **Cô Tô Mộ Dung (+ Mạn Đà Sơn Trang)** | Bắc Tống | Thế gia Hào môn (Phục quốc) | **Phái Người Chơi Chính** *(hoặc Phái Phụ/Thế gia)* |
| 10 | **Đại Luân Tự / Thổ Phồn Mật Tông** | Bắc Tống | Dị vực Tôn giáo – Triều đình | **Phái Phụ / Kỳ Ngộ** & **Boss NPC** |
| 11 | **Tây Hạ Nhất Phẩm Đường (+ Lôi Điện Môn)** | Bắc Tống | Triều đình Ngoại bang | **Thế lực NPC** (Phe phản diện / Nhiệm vụ đánh thuê) |
| 12 | **Tứ Đại Ác Nhân & Nam Hải Phái** | Bắc Tống | Tà phái / Tổ chức Sát thủ | **Thế lực NPC / Boss** *(Nam Hải Phái có thể làm Phái Phụ)* |
| 13 | **Vô Lượng Kiếm Phái** | Bắc Tống | Phái nhỏ Địa phương | **Thế lực NPC** (Tân thủ thôn / Phó bản đầu) |
| 14 | **Thần Nông Bang** | Bắc Tống | Bang hội Luyện độc – Thảo dược | **Phái Phụ / Kỳ Ngộ** (Nghề Luyện Đan / Chế Độc) |
| 15 | **Nhất Tự Tuệ Kiếm Môn** | Bắc Tống | Phái nhỏ Kiếm đạo | **Phái Phụ / Kỳ Ngộ** (Học *Kiếm Mang*) |
| 16 | **Phục Ngưu Phái** | Bắc Tống | Phái nhỏ Chính – Trung lập | **Thế lực NPC** |
| 17 | **Thanh Thành Phái** | Bắc Tống | Phái Địa phương (Kỳ binh – Ám khí) | **Phái Phụ / Kỳ Ngộ** |
| 18 | **Bồng Lai Phái** | Bắc Tống | Phái nhỏ Duyên hải | **Thế lực NPC** |
| 19 | **Tần Gia Trại** | Bắc Tống | Sơn trại / Bang hội Lục lâm | **Thế lực NPC** |
| 20 | **Vạn Kiếp Cốc (+ Tu La Đao)** | Bắc Tống | Ẩn thế Gia tộc / Kỳ nhân | **Phái Phụ / Kỳ Ngộ** (Nhận Thiểm Điện Điêu / Tụ Tiễn) |
| 21 | **Tụ Hiền Trang** | Bắc Tống | Thế gia Hào phú (Chính đạo) | **Thế lực NPC** (Sự kiện Đại hội Quần hùng) |
| 22 | **Thanh Lương Tự & Thái Hành Xung Tiêu Động** | Bắc Tống | Phật môn Tự viện / Cư sĩ Ẩn thế | **Thế lực NPC** |
| 23 | **Triều đình Đại Liêu (Khất Đan)** | Bắc Tống | Triều đình – Quân sự | **Thế lực NPC** (Chiến trường Nhạn Môn Quan) |
| 24 | **Toàn Chân Giáo (+ Bách Hoa Cốc)** | Nam Tống | Tông môn Chính đạo (Đạo gia) | **Phái Người Chơi Chính** |
| 25 | **Đào Hoa Đảo (+ Quy Vân Trang / Hắc Phong Song Sát)** | Nam Tống | Ẩn thế Kỳ môn (Nửa chính nửa tà) | **Phái Người Chơi Chính** *(Hắc Phong = nhánh Tà Kỳ Ngộ)* |
| 26 | **Bạch Đà Sơn Trang** | Nam Tống | Thế gia / Tà phái Tây Vực | **Phái Người Chơi Chính** *(hệ Độc / Dị thú)* |
| 27 | **Thiết Chưởng Bang** | Nam Tống | Bang hội Giang hồ (Trung-Tà) | **Phái Phụ / Kỳ Ngộ** *(hoặc Phái Chính hệ Ngoại công)* |
| 28 | **Hoàng Hà Bang & Triệu Vương Phủ** | Nam Tống | Bang hội Lục lâm + Triều đình Kim | **Thế lực NPC / Phe đối địch** |
| 29 | **Tiên Hà Phái (Vân Tê Tự)** | Nam Tống | Phật môn Địa phương | **Thế lực NPC** |
| 30 | **Giang Nam Thất Quái** | Nam Tống | Hiệp hội Giang hồ Chính nghĩa | **Phái Phụ / Kỳ Ngộ** (Sư môn khởi đầu / Kỹ năng thị dân) |
| 31 | **Cổ Mộ Phái (+ Nhánh Xích Luyện / Ngũ Độc)** | Nam Tống → Nguyên mạt | Ẩn thế Tông môn (Nửa chính-Ẩn) | **Phái Người Chơi Chính** *(Xích Luyện = nhánh Tà Kỳ Ngộ)* |
| 32 | **Mông Cổ Quốc Sư Phủ / Tây Tạng Mật Tông** | Nam Tống | Dị vực Tôn giáo – Triều đình | **Thế lực NPC / Boss chiến dịch Tương Dương** |
| 33 | **Tuyệt Tình Cốc** | Nam Tống | Ẩn thế Gia tộc (Hắc ám) | **Phái Phụ / Kỳ Ngộ** & **Phó bản Boss** |
| 34 | **Vạn Thú Sơn Trang** | Nam Tống | Thế gia Ngự thú | **Phái Phụ / Kỳ Ngộ** (Mở khóa hệ Ngự Thú) |
| 35 | **Tây Sơn Nhất Quật Quỷ** | Nam Tống | Nhóm Quái kiệt Hắc đạo → Quy chính | **Thế lực NPC / Đồng minh** |
| 36 | **Kiếm Trủng (Độc Cô Cầu Bại)** | Nam Tống | Truyền thừa Kỳ ngộ Tối thượng | **Phái Phụ / Kỳ Ngộ** (Chuỗi tu luyện Trọng Kiếm) |
| 37 | **Gia Hưng Lục Gia Trang & Hắc Long Đàm** | Nam Tống | Thế gia Địa phương / Ẩn thế Kỳ nhân | **Thế lực NPC / Kỳ Ngộ** |
| 38 | **Võ Đang Phái** | Nguyên mạt Minh sơ | Tông môn Chính đạo (Đạo gia) | **Phái Người Chơi Chính** |
| 39 | **Nga Mi Phái** | Nguyên mạt Minh sơ | Tông môn Chính đạo (Nữ giới/Phật-Nữ) | **Phái Người Chơi Chính** |
| 40 | **Côn Lôn Phái** | Nguyên mạt Minh sơ | Tông môn Chính đạo (Tây Vực) | **Phái Người Chơi Chính** *(hoặc Phái Phụ)* |
| 41 | **Không Động Phái** | Nguyên mạt Minh sơ | Tông môn Chính đạo | **Phái Người Chơi Chính** *(hoặc Phái Phụ)* |
| 42 | **Hoa Sơn Phái** | Nguyên mạt Minh sơ | Tông môn Chính đạo (Kiếm-Đao) | **Phái Người Chơi Chính** |
| 43 | **Minh Giáo (Trung Thổ Quang Minh Đỉnh)** | Nguyên mạt Minh sơ | Giáo phái Khởi nghĩa ("Ma Giáo") | **Phái Người Chơi Chính** |
| 44 | **Thiên Ưng Giáo** | Nguyên mạt Minh sơ | Giáo phái Giang hồ (Nhánh Minh Giáo) | **Phái Phụ / Kỳ Ngộ** *(hoặc nhánh Chuyển chức Minh Giáo)* |
| 45 | **Ba Tư Minh Giáo Tổng Đàn** | Nguyên mạt Minh sơ | Dị vực Tôn giáo (Tây Á) | **Thế lực NPC / Boss** & **Kỳ Ngộ** *(Thánh Hỏa Lệnh)* |
| 46 | **Tây Vực Kim Cang Môn** | Nguyên mạt Minh sơ | Tà phái Ngoại công Tây Vực | **Phái Phụ / Kỳ Ngộ** & **Thế lực NPC** |
| 47 | **Nhữ Dương Vương Phủ (+ Huyền Minh Nhị Lão / Thần Tiễn Bát Hùng)** | Nguyên mạt Minh sơ | Triều đình Đại Nguyên | **Thế lực NPC / Phe phản diện chính** *(Huyền Minh = Kỳ Ngộ Độc Hàn)* |
| 48 | **Hồ Điệp Cốc (Hồ Thanh Ngưu)** | Nguyên mạt Minh sơ | Ẩn thế Y – Độc kỳ nhân | **Phái Phụ / Kỳ Ngộ** (Nghề Y Thuật / Giải Độc) |
| 49 | **Cự Kình Bang** | Nguyên mạt Minh sơ | Bang hội Thủy khấu | **Thế lực NPC** |
| 50 | **Hải Sa Bang / Phái** | Nguyên mạt Minh sơ | Bang hội Buôn muối lậu (Tà) | **Thế lực NPC** |
| 51 | **Thần Quyền Môn** | Nguyên mạt Minh sơ | Phái nhỏ Quyền thuật | **Thế lực NPC** |
| 52 | **Ngũ Phượng Đao Môn** | Nguyên mạt Minh sơ | Phái nhỏ Đao pháp | **Thế lực NPC** |
| 53 | **Đông Xuyên Vu Sơn Bang** | Nguyên mạt Minh sơ | Bang hội Địa phương | **Thế lực NPC** |
| 54 | **Cao Ly Thanh Long Phái** | Nguyên mạt Minh sơ | Dị vực Ngoại bang | **Thế lực NPC** |
| 55 | **Điểm Thương Phái (+ Long Môn Tiêu Cục / Tam Giang / Trường Bạch Tam Cầm)** | Nguyên mạt Minh sơ | Ẩn thế Kiếm phái / Thương vận Tiêu cục | **Phái Phụ / Kỳ Ngộ** *(Điểm Thương, Tiêu cục Áp tiêu)* & **Thế lực NPC** |



---

## PHẦN B — ĐÍNH CHÍNH SỬ LIỆU, DIỄN BIẾN XUYÊN THỜI ĐẠI & 10 BỘ SAU (ĐƯỜNG/TÂY VỰC → MINH → THANH)


### I. ĐÍNH CHÍNH SỬ LIỆU & ĐỊNH VỊ THỜI ĐẠI TRƯỚC KHI THIẾT KẾ GAME

1. **Bạch Mã Khiếu Tây Phong (`白馬嘯西風`) — Thời đại:** Văn bản nguyên tác **không chốt triều đại cụ thể**; bối cảnh đời sống thuộc vùng Hồi Cương – bộ tộc Cáp Tát Khắc và tiêu cục Trung Nguyên (nhiều học giả xếp tương cận thời Thanh), còn mục tiêu tranh đoạt là di tích **Mê Cung Cao Xương** vốn là cố quốc **thời Đường** (bị Đường Thái Tông diệt năm 640).
2. **Tiếu Ngạo Giang Hồ (`笑傲江湖`) & Hiệp Khách Hành (`俠客行`):** Cả hai tác phẩm đều được Kim Dung cố ý để **vô triều đại rõ ràng**, nhưng hệ thống quan chế, Cẩm Y Vệ/thái giám, trang phục và thế cục Ngũ Nhạc đều mang đặc trưng **nhà Minh** (thường quy về Minh trung kỳ).
3. **Thanh Hải Nhất Kiêu (`青海一梟`):** Nhân vật thuộc ***Tiếu Ngạo Giang Hồ*** (đồ đệ Bạch Bản Sát Tinh, tay sai Tả Lãnh Thiền, đánh lén Thiên Môn Đạo Nhân trên Phong Thiền Đài và bị vặn cổ đồng quy vu tận) — **không thuộc** giai đoạn Càn Long / *Phi Hồ Ngoại Truyện*.
4. **Trường Bạch Tam Cầm (`長白三禽`):** Nhóm 3 tên giặc Quan Ngoại xuất hiện ở đầu ***Ỷ Thiên Đồ Long Ký*** (thời Nguyên, cướp Đồ Long Đao từ Hải Sa Phái rồi nội chiến chết) — **không thuộc** 10 bộ Đường/Minh/Thanh này (ở thời Thanh Càn Long có nhóm *Quan Đông Lục Ma* trong *Thư Kiếm Ân Cừu Lục*).
5. **“Chưởng Môn Phái”:** Không có môn phái nào mang tên này trong nguyên tác. Đây là tên bị đọc nhầm từ sự kiện **Thiên Hạ Chưởng Môn Nhân Đại Hội (`天下掌門人大會`)** trong *Phi Hồ Ngoại Truyện* (gồm Ngọc Long Bát Môn, Kim Phượng Bát Môn, Ngân Lý Bát Môn và chuỗi **"9 nhà rưỡi"** môn phái do Viên Tử Y đoạt vị).
6. **Tấn Uy Tiêu Cục (`晉威鏢局`):** Có 2 tiêu cục trùng tên ở 2 tác phẩm khác nhau: của Trần Đạt Hải tại Thái Cốc, Sơn Tây (*Bạch Mã Khiếu Tây Phong*) và của Chu Uy Tín tại Tây An, Thiểm Tây (*Uyên Ương Đao*).

---

### II. DIỄN BIẾN CÁC ĐẠI PHÁI XUYÊN THỜI ĐẠI (TỐNG–NGUYÊN → MINH–THANH)

#### 1. Thiếu Lâm Phái (`少林派`) — Phân nhánh Bắc Thiếu Lâm & Nam Thiếu Lâm
* **Mốc chuyển biến:** *Tiếu Ngạo* (đỉnh cao chính đạo cùng Võ Đang) → *Hiệp Khách Hành* (chịu áp lực Lạp Bát Cháo) → *Lộc Đỉnh Ký* (co cụm bảo toàn) → *Thư Kiếm* & *Phi Hồ* (lùi về hậu trường, nhường sân cho phân nhánh **Nam Thiếu Lâm** và **Vi Đà Môn**).
* **Phân nhánh mới:**
  * **Bắc Thiếu Lâm (Tung Sơn, Hà Nam):** Giữ vai trò Thái Sơn Bắc Đẩu. Thời *Tiếu Ngạo* do Phương Chứng đại sư làm phương trượng; thời *Hiệp Khách Hành* là Diệu Đế đại sư; đến *Lộc Đỉnh Ký* (Khang Hi) do Hối Thông phương trượng, Trừng Quan (Bát Nhã Đường thủ tọa, tinh thông lý thuyết nhưng thực chiến rập khuôn) và **Vi Tiểu Bảo (pháp danh Hối Minh)** đại diện — thể hiện sự xơ cứng trước thời cuộc.
  * **Nam Thiếu Lâm (Phúc Kiến — Bồ Đề Viện / Cửu Liên Sơn):** Hạ viện phía Nam. Thời *Tiếu Ngạo* lưu giữ *Quỳ Hoa Bảo Điển* dưới tay **Hồng Diệp thiền sư** và đệ tử **Độ Nguyên** (tức Lâm Viễn Đồ). Đến thời Thanh (*Thư Kiếm Ân Cừu Lục*, *Lộc Đỉnh Ký*), Nam Thiếu Lâm (Thiên Hồng, Thiên Kính, Đại Sân, Tâm Nghiễn) bí mật gắn kết với phong trào Phản Thanh Phục Minh (Vu Vạn Đình, Chu Trọng Anh đều có căn cơ Thiếu Lâm).
  * **Thiếu Lâm Vi Đà Môn (`韋陀門`):** Phân nhánh tục gia thời Thanh (*Phi Hồ Ngoại Truyện*), có Vạn Hạc Thanh, Lưu Hạc Chân.
* **Võ học mới giai đoạn Minh–Thanh:** *Quỳ Hoa Bảo Điển* (lưu lạc ở Nam Thiếu Lâm trước khi thất lạc), *La Hán Phục Ma Thần Công* (qua Đại Bi lão nhân thời *Hiệp Khách Hành*), *Đại Từ Bi Thiên Diệp Thủ* & *Nhất Chỉ Thiền* (truyền ở *Lộc Đỉnh Ký*), *Thiên Cương Mai Hoa Thung* (Vi Đà Môn).

#### 2. Võ Đang Phái (`武當派`)
* **Mốc chuyển biến:** Duy trì nội gia chính tông ở *Tiếu Ngạo* (Xung Hư đạo trưởng) và *Hiệp Khách Hành* (Ngu Trà đạo trưởng); đến thời Thanh (*Lộc Đỉnh Ký*) mờ nhạt thành phông nền; đến thời Càn Long (*Thư Kiếm*, *Phi Hồ*) **phân hóa chính – tà gay gắt** do áp lực triều đình.
* **Phân nhánh / Nhân vật mới:** Mã Chân (chưởng môn), Lục Phỉ Thanh (biệt hiệu *Miên Lý Châm*, ẩn thế làm gia sư rồi thành Vô Thanh Tử trong *Phi Hồ*), Dư Ngư Đồng (*Kim Địch Tú Tài*, gia nhập Hồng Hoa Hội), Lý Nguyên Chỉ (nữ đệ tử tục gia) đối lập với phản đồ **Trương Triệu Trọng** (*Hỏa Thủ Phán Quan*, đầu quân Mãn Thanh).
* **Võ học tiêu biểu giai đoạn Minh–Thanh:** *Thái Cực Kiếm Pháp* (Xung Hư đấu Độc Cô Cửu Kiếm), *Nhu Vân Kiếm Thuật* & *Phù Dung Kim Châm* (Lục Phỉ Thanh), *Thần Môn Thập Tam Kiếm*, *Võ Đang Miên Chưởng*, *Ngưng Huyết Trảo/Ngự kiếm* (Trương Triệu Trọng). (Lưu ý: *Chân Vũ Thất Tiệt Trận* là võ học từ thời Trương Tam Phong/*Ỷ Thiên*, không còn xuất hiện thực chiến ở Minh–Thanh).

#### 3. Hoa Sơn Phái (`華山派`)
* **Mốc chuyển biến (3 chặng lột xác hoàn toàn):**
  * **Minh trung (*Tiếu Ngạo*):** Gia nhập Ngũ Nhạc Kiếm Phái. Vì **Nhạc Túc & Thái Tử Phong** lén đọc *Quỳ Hoa Bảo Điển* ở Nam Thiếu Lâm rồi hiểu trái ngược, Hoa Sơn nổ ra **Kiếm–Khí nội chiến**: **Khí Tông** (Nhạc Bất Quần, Ninh Trung Tắc) thắng thế nhờ thủ đoạn và lừa **Phong Thanh Dương** (Kiếm Tông) vắng mặt; phe **Kiếm Tông** (Phong Bất Bình, Thành Bất Ưu, Tùng Bất Khí) bị trục xuất. Cuối *Tiếu Ngạo*, Hoa Sơn gần như tuyệt diệt vì Nhạc Bất Quần tự cung luyện *Tịch Tà Kiếm Pháp*.
  * **Minh mạt (*Bích Huyết Kiếm*):** Tái thiết từ tro tàn bởi **Mục Nhân Thanh** (*Thần Kiếm Tiên Viên*), xóa bỏ cực đoan Kiếm/Khí để hợp nhất **Khí–Kiếm–Quyền–Chưởng**. Đào tạo ra thế hệ đỉnh cao: Hoàng Chân, **Quy Tân Thụ** (thực lực hàng đầu nhưng tính cách hung hãn, cực đoan), **Viên Thừa Chí**, Tôn Trọng Quân, Thôi Hi Mẫn.
  * **Thanh sơ (*Lộc Đỉnh Ký*):** Quy Tân Thụ cùng vợ Quy Nhị Nương và con Quy Chung bị Ngô Tam Quế xúi giục vào Tử Cấm Thành ám sát Khang Hi rồi tử trận; tàn dư Phùng Nan Địch lập *Trừ Gian Minh* — Hoa Sơn rút hẳn xuống hàng nhị lưu.
* **Võ học mới giai đoạn Minh–Thanh:** *Tử Hà Thần Công*, *Đoạt Mệnh Liên Hoàn Tam Tiên Kiếm*, *Thái Nhạc Tam Thanh Phong*, *Độc Cô Cửu Kiếm* (Phong Thanh Dương → Lệnh Hồ Xung); sang *Bích Huyết Kiếm* bổ sung *Hỗn Nguyên Công*, *Hỗn Nguyên Chưởng*, *Phá Ngọc Quyền*, *Phách Thạch Quyền*, *Phục Hổ Chưởng*, *Thần Kiếm Bát Pháp*.

#### 4. Cái Bang (`丐幫`)
* **Mốc chuyển biến:** Từ "Thiên hạ đệ nhất bang" thời Tống–Nguyên bị **đẩy xuống thứ yếu** ở Minh–Thanh: thời *Tiếu Ngạo* có bang chủ **Giải Phong** (thuộc Chính giáo Thập đại cao thủ nhưng lép vế trước Thiếu Lâm/Võ Đang/Ngũ Nhạc); thời *Lộc Đỉnh Ký* không đóng vai trò trung tâm (nhân vật **Ngô Lục Kỳ** ngoại hiệu *Thiết Cái* vốn xuất thân Cái Bang nhưng hoạt động chủ yếu dưới danh nghĩa **Hồng Thuận Đường/Hoằng Hóa Đường hương chủ Thiên Địa Hội** và Đề đốc Quảng Đông); đến thời Càn Long (*Tuyết Sơn Phi Hồ*) tách thành **Hưng Hán Cái Bang (`興漢丐幫`)** mang tôn chỉ Phản Thanh, nhưng bang chủ họ Phạm (hậu nhân hộ vệ Sấm Vương) lại bị đại nội Tái Hách Đồ bắt giam và khuất phục.
* **Võ học mới xuất hiện:** Thời *Tuyết Sơn Phi Hồ*, Phạm bang chủ nổi danh với **Long Trảo Cầm Nã Thủ (`龍爪擒拿手`)** (tay không bóp chết hai con hổ). *Giáng Long Thập Bát Chưởng* và *Đả Cẩu Bổng Pháp* gần như vắng bóng trên tiền tuyến Minh–Thanh.

#### 5. Nga Mi Phái (`峨眉派`), Côn Lôn Phái (`崑崙派`), Không Động Phái (`崆峒派`)
* **Nga Mi Phái:** Thời *Tiếu Ngạo* chỉ được nhắc qua lời Lâm Chấn Nam ("Tứ Xuyên Thanh Thành, Nga Mi lập phái mấy trăm năm"); đến *Phi Hồ Ngoại Truyện* gần như ẩn tích, chỉ còn một lão ni bối phận cao ẩn cư nơi **Thiên Sơn** thu nhận **Viên Tử Y (pháp danh Viên Tính)**. *(Đính chính: nguyên tác không nêu tên sư phụ này; tên "Bách Hiểu Thần Ni" và chức Chưởng môn Thiên Sơn là sáng tác của bản phim 2022)*.
* **Côn Lôn Phái:** Thời *Tiếu Ngạo* có chưởng môn **Chấn Sơn Tử** (*Càn Khôn Nhất Kiếm*, vai phụ); thời *Lộc Đỉnh Ký* có **Phùng Tích Phạm** (*Nhất Kiếm Vô Huyết*, dùng kiếm kình không vấy máu & *Hồng Sa Chưởng*, làm quân sư cho Trịnh Khắc Sảng); thời *Tuyết Sơn Phi Hồ* có **Linh Thanh cư sĩ**.
* **Không Động Phái:** Mờ nhạt ở *Tiếu Ngạo*; đến *Lộc Đỉnh Ký* xuất hiện qua tổng quản thái giám **Hải Đại Phú** (tinh thông *Âm Dương Ma* của Không Động và *Đại Từ Bi Thiên Diệp Thủ*; lưu ý *Hóa Cốt Miên Chưởng* trong cung lại do Mao Đông Châu của Thần Long Giáo thi triển).

#### 6. Thanh Thành Phái (`青城派`) & Thiên Sơn Phái (`天山派`)
* **Thanh Thành Phái:** Từ môn phái hạng trung thời Tống–Nguyên bành trướng mạnh về địa phương ở Tứ Xuyên thời Minh (*Tiếu Ngạo*), trở thành đại biểu của thói hám lợi tàn độc dưới tay **Dư Thương Hải** (*Tùng Phong Kiếm Pháp*, *Thôi Tâm Chưởng*), trước khi bị Lâm Bình Chi tàn sát và suy tàn sang thời Thanh.
* **Thiên Sơn Phái (thời Càn Long):** Trong nguyên tác *Thư Kiếm Ân Cừu Lục*, Thiên Sơn Phái (Viên Sĩ Tiêu, Trần Chính Đức & Quan Minh Mai, Hoắc Thanh Đồng) là lưu phái ẩn thế vùng Hồi Cương – Thiên Sơn độc lập hoàn toàn với **Tiêu Dao Phái / Linh Thứu Cung** thời Bắc Tống (chỉ trùng địa danh Thiên Sơn).

---

### III. TỔNG HỢP CHI TIẾT THEO 10 TÁC PHẨM (PHẦN 1: TRUYỆN 1–2)

#### BỘ 1: BẠCH MÃ KHIẾU TÂY PHONG (`白馬嘯西風`) — Tây Vực & Di tích Đường Cao Xương

**1. Nhất Mạch Cao Xương Mê Cung — Hoa Huy / Ngõa Nhĩ Lạp Tề (`瓦耳拉齊 / 華輝一脈`)**
* **Tác phẩm & Timeline:** *Bạch Mã Khiếu Tây Phong* (bối cảnh hiện tại không ghi triều đại, xoay quanh di tích **Cao Xương Quốc thời Đường** tại Tân Cương).
* **Sơn môn / Địa bàn:** Mê cung cổ thành Cao Xương và sa mạc Qua Bích (Hồi Cương).
* **Tổ sư & Nhân vật tiêu biểu:** Hoa Huy / Ngõa Nhĩ Lạp Tề (*Nhất Chỉ Chấn Giang Nam* — người Cáp Tát Khắc trốn vào Trung Nguyên học võ rồi quay về báo thù), Mã Gia Tuấn (đồ đệ cải trang thành Kế lão nhân què), Lý Văn Tú (nữ chính).
* **Phân loại phe phái & Môn quy:** Ẩn thế / Dị vực – Đơn truyền sư đồ mang nặng ân oán phản đồ (Mã Gia Tuấn từng phóng độc châm phản sư vì không đành đầu độc giếng nước bộ tộc).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Chỉ lực điểm huyệt (*Nhất Chỉ Chấn Giang Nam*), ám khí **Độc Châm**, nội công chưởng pháp sắc bén (bản Tân Tu nhắc chiêu thức như *Tinh Nguyệt Tranh Huy* của Lý Văn Tú).
* **signatureMechanic:** **Ám Châm & Phục Kích Mê Cung** — đòn đánh tầm xa tẩm độc kèm cơ chế đảo ngược bản đồ/địa hình bẫy khiến địch lạc hướng và rút máu theo thời gian.

**2. Lã Lương Tam Kiệt & Tấn Uy Tiêu Cục Sơn Tây (`呂梁三傑 / 山西晉威鏢局`)**
* **Tác phẩm & Timeline:** *Bạch Mã Khiếu Tây Phong* (tương cận thời Thanh / không định niên hiệu).
* **Sơn môn / Địa bàn:** Huyện Thái Cốc, tỉnh Sơn Tây (lưu lạc lên Hồi Cương săn kho báu).
* **Tổ sư & Nhân vật tiêu biểu:** Lão đại Hoắc Nguyên Long (*Thần Đao Chấn Quan Tây*), lão nhị Sử Trọng Tuấn (*Mai Hoa Thương*), lão tam Trần Đạt Hải (*Thanh Mãng Kiếm*, cựu mã tặc Liêu Đông lập Tấn Uy Tiêu Cục); đồng bọn Đinh Đồng (*Lưỡng Đầu Xà*).
* **Phân loại phe phái & Môn quy:** Tiêu cục kiêm Lục lâm đạo tặc — ngoài mặt áp tiêu chính quy, thực chất cấu kết truy sát Bạch Mã Lý Tam & Thượng Quan Hồng để cướp bản đồ Cao Xương.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Ngoại công tạp gia thực chiến: Hoắc gia Thần Đao, Mai Hoa Thương Pháp, Thanh Mãng Kiếm Pháp.
* **signatureMechanic:** **Hợp Kích Tiêu Xa (Tam Tài Đoạt Bảo)** — cơ chế 3 đơn vị Đao–Thương–Kiếm phối hợp truy đuổi và áp sát khóa mục tiêu mang báu vật.

**3. Bộ Tộc Cáp Tát Khắc (`哈薩克部族`)**
* **Tác phẩm & Timeline:** *Bạch Mã Khiếu Tây Phong* (Thảo nguyên Hồi Cương).
* **Sơn môn / Địa bàn:** Thảo nguyên và sa mạc Qua Bích, Hồi Cương.
* **Tổ sư & Nhân vật tiêu biểu:** Tô Phổ, Xa Nhĩ Khố (tộc trưởng/dũng sĩ), A Mạn.
* **Phân loại phe phái & Môn quy:** Dị vực / Bộ tộc du mục — trọng danh dự thảo nguyên, thiện chiến lưng ngựa, khước từ mưu mô Trung Nguyên.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Kỵ xạ, vật thảo nguyên, cung tiễn và mã đao thực chiến (kết hợp chiến mã — Bạch Mã của Lý Văn Tú).
* **signatureMechanic:** **Kỵ Chiến Thảo Nguyên (Tốc Độ Xung Kích)** — gia tăng sát thương đâm chém theo tốc độ di chuyển và khả năng cưỡi ngựa né đòn trên địa hình cát.

*(Ghi chú bổ sung Bộ 1: Đôi hiệp khách độc hành **Bạch Mã Lý Tam** & **Kim Ngân Tiểu Kiếm Tam Nương Tử Thượng Quan Hồng** — dùng song kiếm vàng bạc nhẹ nhàng linh hoạt, bị Lã Lương Tam Kiệt sát hại đầu truyện).*

---

#### BỘ 2: TIẾU NGẠO GIANG HỒ (`笑傲江湖`) — Minh (Vô Triều Đại)

**1. Hoa Sơn Phái: Khí Tông & Kiếm Tông (`華山派 — 氣宗 / 劍宗`)**
* **Tác phẩm & Timeline:** *Tiếu Ngạo Giang Hồ* (Minh trung kỳ — thuộc Ngũ Nhạc Kiếm Phái).
* **Sơn môn / Địa bàn:** Tây Nhạc Hoa Sơn, tỉnh Thiểm Tây (Ngọc Nữ Phong, Tư Quá Nhai).
* **Tổ sư & Nhân vật tiêu biểu:**
  * *Khí Tông:* Nhạc Túc (tổ), Nhạc Bất Quần (*Quân Tử Kiếm*), Ninh Trung Tắc, Nhạc Linh San, Lâm Bình Chi, Lệnh Hồ Xung (đồ đệ phản nghịch tư tưởng).
  * *Kiếm Tông:* Thái Tử Phong (tổ), Phong Thanh Dương (ẩn cư Tư Quá Nhai), Phong Bất Bình, Thành Bất Ưu, Tùng Bất Khí.
* **Phân loại phe phái & Môn quy:** Chính đạo danh môn (về sau tha hóa nặng bởi Ngụy quân tử Nhạc Bất Quần). Môn quy cực đoan giữa hai hệ tư tưởng *“Dĩ khí ngự kiếm”* (Khí Tông) và *“Dĩ kiếm vi bản”* (Kiếm Tông); sau nội chiến Ngọc Nữ Phong, Kiếm Tông bị trục xuất.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:**
  * *Khí Tông:* **Tử Hà Thần Công (`紫霞神功`)**, Hoa Sơn kiếm pháp, Ninh Thị Nhất Kiếm, Hỗn Nguyên Công, Phá Ngọc Quyền, sau bị lén ghép **Tịch Tà Kiếm Pháp**.
  * *Kiếm Tông:* **Đoạt Mệnh Liên Hoàn Tam Tiên Kiếm (`奪命連環三仙劍`)**, Cuồng Phong Khoái Kiếm; riêng Phong Thanh Dương truyền cho Lệnh Hồ Xung **Độc Cô Cửu Kiếm (`獨孤九劍`)** (Phá Kiếm/Đao/Thương/Tiên/Sách/Chưởng/Tiễn/Khí thức).
* **signatureMechanic:** **Song Cực Kiếm–Khí (Tử Hà Tụ Lực vs Độc Cô Phá Chiêu)** — người chơi chọn nhánh Khí Tông tích tụ nội công *Tử Hà* phóng kiếm khí tầm xa, hoặc nhánh Kiếm Tông dùng *Độc Cô Cửu Kiếm* đọc đòn và phản kích cắt chiêu địch (bỏ qua phòng thủ chiêu thức).

**2. Tung Sơn Phái (`嵩山派`)**
* **Tác phẩm & Timeline:** *Tiếu Ngạo Giang Hồ* (Minh — minh chủ Ngũ Nhạc Kiếm Phái).
* **Sơn môn / Địa bàn:** Trung Nhạc Tung Sơn (Thắng Quan Phong), tỉnh Hà Nam.
* **Tổ sư & Nhân vật tiêu biểu:** Tả Lãnh Thiền (chưởng môn kiêm Minh chủ Ngũ Nhạc); **Tung Sơn Thập Tam Thái Bảo**: Đinh Miễn (*Thác Tháp Thủ*), Lục Bá (*Tiên Hạc Thủ*), Phí Bân (*Đại Tung Dương Thủ*), Nhạc Hậu (*Đại Âm Dương Thủ*), Chung Trấn, Thang Anh Ngạc...; tay chân ngầm: Bạch Bản Sát Tinh & **Thanh Hải Nhất Kiêu**.
* **Phân loại phe phái & Môn quy:** Chính đạo mang dã tâm bá chủ (tàn bạo không kém Ma giáo, dung nạp hắc đạo phục vụ âm mưu sáp nhập Ngũ Nhạc thành *Ngũ Nhạc Phái*).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Tung Sơn Kiếm Pháp** (17 lộ, đại khí bàng bạc như thiên quân vạn mã, gồm *Đại Sâm La Vạn Tượng* / *Tử Cái Phù Vân*), **Hàn Băng Chân Khí (`寒冰真氣`)** (khắc chế Hấp Tinh Đại Pháp), **Đại Tung Dương Thần Chưởng**, Tử Mẫu Uyên Ương Phủ.
* **signatureMechanic:** **Băng Phong & Ngũ Nhạc Áp Chế** — chưởng/kiếm kình *Hàn Băng Chân Khí* gây tích lũy làm chậm – đóng băng mạch khí đối phương (đặc biệt khắc chế hệ hút nội lực).

**3. Hành Sơn Phái (`衡山派`)**
* **Tác phẩm & Timeline:** *Tiếu Ngạo Giang Hồ* (Minh — thuộc Ngũ Nhạc Kiếm Phái).
* **Sơn môn / Địa bàn:** Nam Nhạc Hành Sơn, tỉnh Hồ Nam.
* **Tổ sư & Nhân vật tiêu biểu:** Mạc Đại tiên sinh (*Tiêu Tương Dạ Vũ*, chưởng môn), Lưu Chính Phong (sư thúc, bạn tri âm của Khúc Dương), Hà Tam Thất, Mễ Vi Nghĩa.
* **Phân loại phe phái & Môn quy:** Chính đạo ẩn dật / Văn nhân nghệ sĩ (gắn kiếm với cầm–tiêu, không màng tranh bá nhưng bị Tung Sơn bức hại).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Bách Biến Thiên Huyễn Hành Sơn Vân Vụ Thập Tam Thức (`百變千幻衡山雲霧十三式`)**, **Hồi Phong Lạc Nhạn Kiếm (`回風落雁劍`)** (một kiếm đâm nhiều nhát — *Nhất kiếm lạc cửu nhạn*), Thất Huyền Hồ Cầm tàng kiếm (nhuyễn kiếm giấu trong ống đàn).
* **signatureMechanic:** **Cầm Trung Tàng Kiếm (Ảo Ảnh Ám Sát)** — đổi trạng thái từ gảy hồ cầm gây nhiễu âm sang rút nhuyễn kiếm xuất liên kích cực nhanh khiến địch khó phán đoán hướng ra chiêu.

**4. Hằng Sơn Phái (`恆山派`)**
* **Tác phẩm & Timeline:** *Tiếu Ngạo Giang Hồ* (Minh — thuộc Ngũ Nhạc Kiếm Phái).
* **Sơn môn / Địa bàn:** Bắc Nhạc Hằng Sơn (Kiến Tính Am / Huyền Không Tự), tỉnh Sơn Tây/Hà Bắc.
* **Tổ sư & Nhân vật tiêu biểu:** Hiểu Phong sư thái (tổ sư), **Hằng Sơn Tam Định** (Định Nhàn, Định Tĩnh, Định Dật), Nghi Lâm, Nghi Hòa, Nghi Thanh, sau Lệnh Hồ Xung tiếp quản làm chưởng môn.
* **Phân loại phe phái & Môn quy:** Chính đạo Phật môn (chủ yếu là nữ ni tu hành, sau nhận tục gia nữ đệ tử & phá lệ tôn Lệnh Hồ Xung làm nam chưởng môn). Kỷ luật từ bi, cấm sát sinh vô cớ, trọng phòng thủ cứu người.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Hằng Sơn Kiếm Pháp** (mười chiêu có chín chiêu thủ, một chiêu phản công như bông ẩn kim), **Thiên Trường Chưởng Pháp**, **Hằng Sơn Thất Nhân Kiếm Trận (`恆山劍陣`)**, **Bạch Vân Hùng Đảm Hoàn** (dược phẩm trị thương trứ danh).
* **signatureMechanic:** **Cửu Thủ Nhất Công (Liên Hoàn Kiếm Trận)** — dựng kết giới phản đòn từ trạng thái phòng ngự kín kẽ; càng bị tấn công dồn dập càng tích tầng phản sát thương chính xác vào sơ hở địch.

**5. Thái Sơn Phái (`泰山派`)**
* **Tác phẩm & Timeline:** *Tiếu Ngạo Giang Hồ* (Minh — thuộc Ngũ Nhạc Kiếm Phái).
* **Sơn môn / Địa bàn:** Đông Nhạc Thái Sơn, tỉnh Sơn Đông.
* **Tổ sư & Nhân vật tiêu biểu:** **Đông Linh đạo nhân** (tổ sư, lưu lại thiết kiếm truyền đời), Thiên Môn đạo nhân (chưởng môn), các trưởng lão Ngọc Ki Tử, Ngọc Khánh Tử, Ngọc Âm Tử, Trì Bách Thành.
* **Phân loại phe phái & Môn quy:** Chính đạo Đạo gia (giữ lễ nghi nghiêm khắc nhưng nội bộ phân chia bè phái giữa thế hệ *Thiên* và *Ngọc*, dễ bị Tung Sơn mua chuộc).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thái Sơn Thập Bát Bàn Kiếm Pháp (`泰山十八盤`)** (độ xoáy tăng tốc dần), **Ngũ Đại Phu Kiếm (`五大夫劍`)**, **Thất Tinh Lạc Trường Không**, Đại Bách Kiến Đường kiếm chiêu, *Đông Linh Thiết Kiếm* (tín vật).
* **signatureMechanic:** **Thập Bát Bàn Gia Tốc (Kiếm Thế Tích Lũy)** — mỗi nhịp múa kiếm theo đường xoắn ốc tăng dần tốc độ đánh và lực xuyên giáp, nhưng phải giữ vị trí chân trụ ổn định.

**6. Nhật Nguyệt Thần Giáo (`日月神教` — Ma Giáo)**
* **Tác phẩm & Timeline:** *Tiếu Ngạo Giang Hồ* (Minh — đại đối trọng với Ngũ Nhạc & Thiếu Lâm/Võ Đang).
* **Sơn môn / Địa bàn:** Tổng đàn **Hắc Mộc Nhai (`黑木崖`)** tỉnh Hà Bắc; hạ thuộc có **Mai Trang** (Tây Hồ, Hàng Châu) và điểm tụ tập Ngũ Bá Cương.
* **Tổ sư & Nhân vật tiêu biểu:** Nhậm Ngã Hành (cựu giáo chủ), **Đông Phương Bất Bại** (soán ngôi), Hướng Vấn Thiên (Quang Minh Tả Sứ), Nhậm Doanh Doanh (Thánh Cô); Tứ Đại Đường chủ: Đồng Bách Hùng (Phong Lôi Đường), Giả Bố (Thanh Long Đường), Thượng Quan Vân (Bạch Hổ Đường), La trưởng lão (Chu Tước Đường); Thập Trưởng Lão (tử trận ở Hoa Sơn); Khúc Dương; **Mai Trang Giang Nam Tứ Hữu** (Hoàng Chung Công, Hắc Bạch Tử, Ngốc Bút Ông, Đan Thanh Sinh); **Hoàng Hà Lão Tổ** (Lão Đầu Tử & Tổ Thiên Thu).
* **Phân loại phe phái & Môn quy:** Tà phái / Ma giáo — tổ chức cực quyền kiểu triều đình (Giáo chủ → Tả Hữu Sứ → Đường chủ → Hương chủ), kiểm soát thuộc hạ bằng độc dược **Tam Thi Não Thần Đan (`三屍腦神丹`)** và lễ nghi tung hô giáo chủ.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Quỳ Hoa Bảo Điển (`葵花寶典`)** (tốc độ cực hạn với **kim thêu hoa**), **Hấp Tinh Đại Pháp (`吸星大法`)** (hút nội lực nhưng phản phệ dị chủng chân khí), Hắc Huyết Thần Châm, Thiên Ma Chưởng, *Thất Huyền Vô Hình Kiếm* (Hoàng Chung Công), *Phát Mặc Phi Ma Kiếm* (Đan Thanh Sinh), *Thạch Cổ Đả Huyệt Bút Pháp* (Ngốc Bút Ông).
* **signatureMechanic:** **Tam Thi Khống Hồn & Hấp Tinh / Cực Tốc Quỳ Hoa** — hai lối chơi đặc dị: (1) Hút nội lực địch chuyển hóa thành bạo phát nhưng tăng thanh *Phản Phệ*; (2) Đánh đổi giới hạn sinh lực/đặc tính nhân vật để mở trạng thái tốc độ *Quỳ Hoa* né/đâm kim liên hoàn.

**7. Thanh Thành Phái (`青城派`)**
* **Tác phẩm & Timeline:** *Tiếu Ngạo Giang Hồ* (Minh).
* **Sơn môn / Địa bàn:** Tùng Phong Quán, núi Thanh Thành, tỉnh Tứ Xuyên.
* **Tổ sư & Nhân vật tiêu biểu:** Trường Thanh Tử (sư phụ Dư Thương Hải), **Dư Thương Hải** (chưởng môn), *Thanh Thành Tứ Tú* (Hầu Nhân Anh, Hồng Nhân Hùng, Vu Nhân Hào, La Nhân Kiệt).
* **Phân loại phe phái & Môn quy:** Mang danh Chính đạo Đạo gia nhưng hành sự tàn độc (diệt môn Phúc Uy Tiêu Cục vì tham bí kíp); có truyền thống luyện chú lùn/chính thức thù oán với Lâm gia.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Tùng Phong Kiếm Pháp (`松風劍法`)**, **Thôi Tâm Chưởng (`摧心掌`)** (phá nội tạng mà ngoài da không dấu), **Vô Ảnh Huyễn Cước**, Thanh Tự Đả Pháp, Tích Lịch Chưởng.
* **signatureMechanic:** **Nội Thương Trì Hoãn (Thôi Tâm Ám Kình)** — đòn chưởng gây sát thương nội tạng phát nổ sau 2–3 nhịp, kết hợp *Tùng Phong Kiếm* dồn áp lực cận chiến.

**8. Ngũ Độc Giáo / Ngũ Tiên Giáo (`五毒教 / 五仙教`)**
* **Tác phẩm & Timeline:** *Tiếu Ngạo Giang Hồ* (Minh — tiếp tục kéo dài sang *Bích Huyết Kiếm*).
* **Sơn môn / Địa bàn:** Vùng núi sâu Miêu Cương / Vân Nam.
* **Tổ sư & Nhân vật tiêu biểu:** **Lam Phượng Hoàng (`藍鳳凰`)** (giáo chủ thời *Tiếu Ngạo*), Ngũ Tiên giáo chúng.
* **Phân loại phe phái & Môn quy:** Dị vực / Tà phái dân tộc Miêu (gọi mình là *Ngũ Tiên Giáo*, trọng nữ giới lãnh đạo, thân giao với Thánh Cô Nhậm Doanh Doanh và Lệnh Hồ Xung).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Ngũ Độc Nhuyễn Tiên**, **Ngũ Độc Thần Công**, Ngũ Bảo Hoa Mật Tửu (luyện từ 5 độc trùng: Băng Tàm, Xích Yết, Kim Xà, Ngô Công, Thiềm Thừ), cổ thuật điều khiển rắn độc/rết/độc trùng, thủy ngân giải/chế độc.
* **signatureMechanic:** **Ngũ Cổ Dĩ Độc Công Độc** — triệu hồi 5 loại độc trùng tạo trạng thái trúng độc cộng hưởng, vừa rút máu địch vừa chuyển hóa thành buff hồi phục/tẩy dị chủng chân khí cho đồng minh.

**9. Phúc Uy Tiêu Cục (`福威鏢局`)**
* **Tác phẩm & Timeline:** *Tiếu Ngạo Giang Hồ* (Minh).
* **Sơn môn / Địa bàn:** Thành Phúc Châu, tỉnh Phúc Kiến (có nhiều phân cục khắp Giang Nam).
* **Tổ sư & Nhân vật tiêu biểu:** **Lâm Viễn Đồ** (tức Độ Nguyên thiền sư hoàn tục sáng lập), Lâm Chấn Nam (tổng tiêu đầu), **Lâm Bình Chi**.
* **Phân loại phe phái & Môn quy:** Tiêu cục thương nghiệp giang hồ — làm ăn khéo léo, chi tiền mua quan hệ nhưng thực lực đệ tử suy yếu sau đời Lâm Viễn Đồ do không ai dám/biết bí mật tự cung của kiếm phổ.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thất Thập Nhị Lộ Tịch Tà Kiếm Pháp (`辟邪劍法`)** (đồng nguyên *Quỳ Hoa Bảo Điển*, cực nhanh quỷ dị), Phiên Thiên Chưởng, Liệt Phong Đao.
* **signatureMechanic:** **Tịch Tà Quỷ Ảnh (Thế Đổi Góc Đâm)** — chiêu kiếm tốc độ cao dịch chuyển tức thời ra sau lưng địch tạo sát thương chí mạng, đổi lại đòi hỏi điều kiện kích hoạt cực đoan hoặc hy sinh chỉ số phòng ngự/nội công.

**10. Lạc Dương Kim Đao Vương Gia (`洛陽金刀王家`) & Các Thế Lực Khác trong Tiếu Ngạo**
* **Kim Đao Vương Gia:** Thế gia võ học ở Lạc Dương (Hà Nam), gia chủ **Vương Nguyên Bá** (*Kim Đao Vô Địch*), con cháu Vương Bá Phấn, Vương Trọng Cường (họ ngoại Lâm Bình Chi) — dùng **Kim Đao Pháp** nặng nề cương mãnh, trọng thể diện và gia phong.
* **Đào Cốc Lục Tiên (`桃谷六仙`):** Nhóm 6 anh em kỳ quái (Đào Căn → Đào Thực Tiên) — dùng lực tay xé đôi người và truyền chân khí hỗn loạn, đại diện phe trung lập/hài hước nhưng sát thương vật lý cực khủng.
* **Hải Sa Bang (`海沙幫`), Cự Kình Bang (`巨鯨幫`), Trường Bạch Sơn quần hào:** Các bang hội thủy/lục phục tùng lệnh Ngũ Bá Cương của Thánh Cô Nhậm Doanh Doanh (làm nền cho sự bành trướng ngầm của Nhật Nguyệt Thần Giáo).
* **signatureMechanic (Kim Đao Vương Gia):** **Trọng Đao Trấn Áp** — chiêu đao nặng nề tích lực phá đỡ, hất văng binh khí nhẹ; (Đào Cốc Lục Tiên): **Lục Tiên Hỗn Loạn Chân Khí** — đòn khống chế "xé rách" và bơm chân khí hỗn tạp gây rối loạn nội lực đối thủ.

#### BỘ 3: HIỆP KHÁCH HÀNH (`俠客行`) — Minh (Vô Triều Đại)

**1. Tuyết Sơn Phái (`雪山派`)**
* **Tác phẩm & Timeline:** *Hiệp Khách Hành* (Minh).
* **Sơn môn / Địa bàn:** **Lăng Tiêu Thành (`凌霄城`)**, Đại Tuyết Sơn vùng Tây Xuyên.
* **Tổ sư & Nhân vật tiêu biểu:** *Uy Đức tiên sinh* **Bạch Tự Tại** (chưởng môn, tự đại thành cuồng), phu nhân Sử Tiểu Thúy (sau lập Kim Ô Phái), thế hệ chữ *Vạn*: **Bạch Vạn Kiếm** (*Khí Hàn Tây Bắc*), Cảnh Vạn Chung, Hoa Vạn Tử, Kha Vạn Quân, cháu gái Bạch A Tú.
* **Phân loại phe phái & Môn quy:** Chính đạo Tây Bắc — tôn ti nghiêm ngặt, trọng thanh danh và kiêu ngạo, nội bộ chia rẽ vì tính cuồng ngạo của chưởng môn và lời kích bác của Đinh Bất Tứ.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Tuyết Sơn Kiếm Pháp (`雪山劍法`)** (72 chiêu biến hóa lạnh lẽo sắc bén như hoa tuyết bay), Tuyết Sơn nội công tâm pháp, **Vô Vọng Thần Công** (nội công hộ thể băng hàn của Bạch Tự Tại).
* **signatureMechanic:** **Lăng Tiêu Tuyết Vũ (Kiếm Hoa Băng Kết)** — chiêu kiếm tạo màn tuyết kiếm khí nhiều góc độ dồn ép và gây trạng thái *Đông Cứng*, nhưng bị khắc chế bởi đao pháp đánh từ trên xuống (Kim Ô Phái).

**2. Kim Ô Phái (`金烏派`)**
* **Tác phẩm & Timeline:** *Hiệp Khách Hành* (Minh — tân lập giữa truyện).
* **Sơn môn / Địa bàn:** **Tử Yên Đảo (`紫煙島`)** ngoài hải ngoại.
* **Tổ sư & Nhân vật tiêu biểu:** **Sử Tiểu Thúy** (Sử bà bà — vợ Bạch Tự Tại, sáng lập vì bất mãn chồng), **Thạch Phá Thiên** (đại đệ tử duy nhất kiêm Chưởng môn nhận truyền thừa).
* **Phân loại phe phái & Môn quy:** Ẩn thế / Tân phái đối lập — lập ra với tôn chỉ duy nhất là **khắc chế Tuyết Sơn Kiếm Pháp**, truyền thụ đơn truyền cho đệ tử không mang thành kiến môn hộ.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Kim Ô Đao Pháp (`金烏刀法`)** (chém từ trên cao xuống bằng thế đao rực nóng như mặt trời làm tan băng tuyết, mỗi chiêu phá giải đúng một chiêu của *Tuyết Sơn Kiếm Pháp*).
* **signatureMechanic:** **Kim Ô Phá Tuyết (Khắc Chế Tương Sinh)** — đao pháp bổ dọc tầm cao gây sát thương chí mạng vào kẻ địch dùng kiếm nhanh/thuộc tính băng hàn, phá bỏ thế phòng thủ tầng tầng của Tuyết Sơn.

**3. Trường Lạc Bang (`長樂幫`)**
* **Tác phẩm & Timeline:** *Hiệp Khách Hành* (Minh).
* **Sơn môn / Địa bàn:** Tổng đà vùng Giang Nam (Trấn Giang).
* **Tổ sư & Nhân vật tiêu biểu:** Tư Đồ Hoành (cựu bang chủ bỏ trốn vì Thưởng Thiện Phạt Ác Lệnh), **Bối Hải Thạch** (*Trứ Thủ Hồi Xuân* — quân sư/phó bang chủ thao túng toàn bang), **Thạch Trung Ngọc** (bang chủ thật bỏ trốn), **Thạch Phá Thiên** (bị bắt thế thân làm bang chủ), Mễ Hoành Dã, Triển Phi, Khâu Sơn Phong, Trần Xung Chi.
* **Phân loại phe phái & Môn quy:** Bang hội giang hồ nửa chính nửa tà — tổ chức cực kỳ thực dụng, lấy Bối Hải Thạch làm bộ não ngầm, sẵn sàng lập "bang chủ bù nhìn" để gánh đại nạn Thưởng Thiện Phạt Ác Lệnh.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** *Ngũ Hành Lục Hợp Chưởng* (Bối Hải Thạch giỏi y thuật nội công điểm huyệt trị thương), các võ công bang hội tạp lục (đao, trảo, côn).
* **signatureMechanic:** **Khôi Lỗi Bang Chủ & Hồi Xuân Điểm Huyệt** — sử dụng đệ tử/bù nhìn gánh sát thương chí tử thay chủ tướng, kết hợp chiêu chưởng y đạo vừa điểm huyệt địch vừa cấp cứu đồng đội.

**4. Hiệp Khách Đảo (`俠客島`)**
* **Tác phẩm & Timeline:** *Hiệp Khách Hành* (Minh).
* **Sơn môn / Địa bàn:** Hải đảo bí ẩn ngoài Nam Hải.
* **Tổ sư & Nhân vật tiêu biểu:** **Long Đảo Chủ**, **Mộc Đảo Chủ**, nhị vị sứ giả **Trương Tam & Lý Tứ** (cầm đồng bài *Thưởng Thiện Phạt Ác*).
* **Phân loại phe phái & Môn quy:** Ẩn thế tối cao (trên cả Chính–Tà) — cứ 10 năm sai Nhị Sứ phát đồng bài mời chưởng môn các phái uống **cháo Lạp Bát** (luyện từ *Đoạn Trường Thực Cốt Hủ Tâm Thảo* đại bổ nội công); kẻ nào từ chối vô lý hay làm ác sẽ bị đồ sát diệt môn.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thái Huyền Kinh (`太玄經`)** khắc trong 24 thạch thất theo bài thơ *Hiệp Khách Hành* của Lý Bạch (chỉ kẻ mù chữ không vướng chấp niệm văn tự mới lĩnh ngộ được đồ hình khí mạch — Thạch Phá Thiên luyện thành tối cao vô địch), *Thưởng Thiện Phạt Ác Đồng Bài* & võ công Long–Mộc đảo chủ.
* **signatureMechanic:** **Vô Tự Thiên Thư (Giải Mã Thạch Bích)** — cơ chế lĩnh ngộ nghịch lý: giảm hoặc bỏ qua thuộc tính "Học Thức/Văn Tự" giúp nhân vật dung hợp đồng thời nhiều luồng nội công xung khắc (La Hán + Viêm Viêm) thành *Thái Huyền Kình* toàn năng.

**5. Ma Thiên Nhai (`摩天崖`)**
* **Tác phẩm & Timeline:** *Hiệp Khách Hành* (Minh).
* **Sơn môn / Địa bàn:** Vách đá hiểm trở dựng đứng Ma Thiên Nhai.
* **Tổ sư & Nhân vật tiêu biểu:** *Ma Thiên Cư Sĩ* **Tạ Yên Khách (`謝煙客`)** (ẩn sĩ cổ quái, từng truyền sai nội công cho Thạch Phá Thiên hòng hại chết cậu vì giữ lời hứa *Huyền Thiết Lệnh*).
* **Phân loại phe phái & Môn quy:** Ẩn thế / Độc hành — giữ **3 tấm Huyền Thiết Lệnh (`玄鐵令`)**: ai nhặt được mang lên đỉnh Ma Thiên Nhai thì Tạ Yên Khách bắt buộc thực hiện vô điều kiện 1 yêu cầu (từ đó tìm cách dụ chủ lệnh tự hủy).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Bích Châm Thanh Chưởng**, **Viêm Viêm Công (`炎炎功`)** (nội công cực dương bá đạo dễ tẩu hỏa nhập ma nếu thiếu Âm/Phật công điều hòa), chưởng pháp huyền thiết.
* **signatureMechanic:** **Khế Ước Huyền Thiết Lệnh & Viêm Viêm Quá Tải** — tích trữ năng lượng cực dương gây sát thương bùng nổ cực lớn, nhưng tự đốt máu nếu không kích hoạt đúng nhịp điều tức Âm–Dương.

**6. Thượng Thanh Quán (`上清觀`) & Huyền Tố Trang (`玄素莊`)**
* **Tác phẩm & Timeline:** *Hiệp Khách Hành* (Minh).
* **Sơn môn / Địa bàn:** Đạo quán Thượng Thanh và trang viên Huyền Tố Trang tại Trung Nguyên.
* **Tổ sư & Nhân vật tiêu biểu:** Chưởng môn **Thiên Hư đạo nhân** (Thượng Thanh Quán — khẳng khái nhận đồng bài Hiệp Khách Đảo thay sư đệ); vợ chồng *Hắc Bạch Song Kiếm* **Thạch Thanh & Mẫn Nhu** (đệ tử Thượng Thanh Quán, lập Huyền Tố Trang).
* **Phân loại phe phái & Môn quy:** Chính đạo Đạo gia / Trang viện hiệp nghĩa — thanh liêm, coi trọng danh tiết, nghiêm khắc dạy con (dù thất bại với Thạch Trung Ngọc).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thượng Thanh Kiếm Pháp**, **Hắc Bạch Song Kiếm Hợp Bích** (Thạch Thanh – Mẫn Nhu phối hợp âm dương), Lưỡng Nghi Đao/Kiếm ý.
* **signatureMechanic:** **Hắc Bạch Song Kiếm Hiệp Kích** — cơ chế 2 nhân vật (hoặc phân thân Âm–Dương) nối đường kiếm liên kết, tăng mạnh sát thương phá chiêu và đỡ đòn cho nhau.

**7. Lục Hợp Đinh Thị / Bích Loa Đảo (`丁氏一門 / 碧螺島`)**
* **Tác phẩm & Timeline:** *Hiệp Khách Hành* (Minh).
* **Sơn môn / Địa bàn:** Bích Loa Đảo & Diệu Thủ Lư tại Giang Nam.
* **Tổ sư & Nhân vật tiêu biểu:** **Đinh Bất Tam** (*Nhất Nhật Bất Quá Tam* — mỗi ngày giết tối đa 3 người), **Đinh Bất Tứ** (*Nhất Nhật Tu La* / 1 ngày không quá 4), cháu gái Đinh Đang.
* **Phân loại phe phái & Môn quy:** Thế gia tà quái / Dị nhân — hành xử theo luật số lượng quái gở tự đặt ra (*bất quá tam/tứ*), trọng ân oán tình ái cũ với Sử Tiểu Thúy.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Hải Nhai Quái Chưởng**, **Kim Long Tiên Pháp** (roi vàng Đinh Bất Tứ), nội công Bích Loa đảo, Đinh gia *Cầm Nã Thủ*.
* **signatureMechanic:** **Giới Hạn Quy Tắc Đếm (Nhất Nhật Tam Sát)** — tăng đột biến bạo kích và sát thương cho 3–4 đòn kết liễu đầu trận; sau khi đạt ngưỡng giới hạn, nhân vật tự động chuyển sang trạng thái chỉ khống chế/thu chiêu.

*(Ghi chú Bộ 3: **Đại Bi Lão Nhân** giữ tượng đất nặn ẩn **La Hán Phục Ma Thần Công** của Thiếu Lâm; **Thiếu Lâm Tự Diệu Đế** & **Võ Đang Phái Ngu Trà** đều nhận Thưởng Thiện Phạt Ác Lệnh lên đảo参 ngộ Thái Huyền Kinh).*

---

#### BỘ 4: BÍCH HUYẾT KIẾM (`碧血劍`) — Minh Mạt (Thời Sùng Trinh, 1627–1644)

**1. Hoa Sơn Phái thời Minh Mạt (`華山派` — nhánh Mục Nhân Thanh & Quy Tân Thụ)**
* **Tác phẩm & Timeline:** *Bích Huyết Kiếm* (Minh mạt, Sùng Trinh).
* **Sơn môn / Địa bàn:** Hoa Sơn, Thiểm Tây.
* **Tổ sư & Nhân vật tiêu biểu:** Chưởng môn **Mục Nhân Thanh** (*Thần Kiếm Tiên Viên* — đệ nhất cao thủ đương thời), đại đệ tử **Hoàng Chân** (*Đồng Bút Thiết Toán Bàn*), nhị đệ tử **Quy Tân Thụ** (*Thần Quyền Vô Địch*, nổi tiếng nóng nảy thô bạo cùng vợ Quy Nhị Nương), tam đệ tử **Viên Thừa Chí**, Thôi Hi Mẫn, Tôn Trọng Quân (*Phi Thiên Ma Nữ*), Mai Kiếm Hòa.
* **Phân loại phe phái & Môn quy:** Chính đạo đệ nhất thiên hạ đương thời — chuyển hẳn từ tranh chấp Kiếm–Khí thời *Tiếu Ngạo* sang luyện **nội ngoại kiêm tu, quyền–chưởng–kiếm hợp nhất**; nhánh **Quy Tân Thụ** tách hoạt động riêng theo lối cực đoan hung hãn (tiếp tục bi kịch sang *Lộc Đỉnh Ký*).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Hỗn Nguyên Công (`混元功`)** (luyện từ ngoài vào trong không sợ tẩu hỏa), **Phá Ngọc Quyền**, **Phách Thạch Quyền**, **Hỗn Nguyên Chưởng**, Thiết Chỉ Quyết, Phục Hổ Chưởng, **Thần Kiếm Bát Pháp (`神劍八法`)** (Mục Nhân Thanh), Đồng Bút & Thiết Toán Bàn (Hoàng Chân).
* **signatureMechanic:** **Hỗn Nguyên Ngoại Đảo Nội (Càng Đánh Càng Bền)** — đòn đánh vật lý/quyền cước tự động hồi phục và tích tụ chân khí nội công (*Hỗn Nguyên*), đảo ngược quy luật tiêu hao mana thông thường.

**2. Thiết Kiếm Môn (`鐵劍門`)**
* **Tác phẩm & Timeline:** *Bích Huyết Kiếm* (Minh mạt — nối tiếp sang *Lộc Đỉnh Ký*).
* **Sơn môn / Địa bàn:** Ẩn thế tung hoành khắp Giang Nam – Bắc Kinh (tín vật là thanh Tiểu Thiết Kiếm).
* **Tổ sư & Nhân vật tiêu biểu:** **Thiết Kiếm Đạo Nhân** (tổ sư), **Mộc Tang Đạo Nhân** (*Thiên Biến Vạn Kiếp* — chưởng môn đời 2, mê cờ vây), phản đồ **Ngọc Chân Tử** (tuyệt đỉnh ác nhân cuối truyện), **Trường Bình công chúa A Cửu / Cửu Nạn sư thái** (đời 3).
* **Phân loại phe phái & Môn quy:** Ẩn thế kỳ môn — nhân đinh cực ít nhưng võ công cao tuyệt, lấy Tiểu Thiết Kiếm làm lệnh bài, hành tung thoát ẩn thoát hiện.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thần Hành Bách Biến (`神行百變`)** (thân pháp né tránh đệ nhất thiên hạ), **Mãn Thiên Hoa Vũ (`漫天花雨`)** (ám khí ném cờ/đạn đồng thời điểm đa huyệt), Phàn Vân Thừa Long, Nhạc Vương Thần Tiễn, Thiết Kiếm pháp.
* **signatureMechanic:** **Thần Hành Bách Biến & Mãn Thiên Kỳ Tử** — né tránh chủ động hoàn toàn theo hướng di chuyển ngẫu nhiên (không nhận sát thương định hướng) đồng thời rải mưa quân cờ điểm huyệt diện rộng.

**3. Kim Xà Lang Quân Nhất Mạch & Kim Xà Doanh / Sơn Tông (`金蛇郎君一脈 / 金蛇營 / 山宗`)**
* **Tác phẩm & Timeline:** *Bích Huyết Kiếm* (Minh mạt, 1630s–1644).
* **Sơn môn / Địa bàn:** Hang động Hoa Sơn (di bảo), Liêu Đông (tổ chức *Sơn Tông* của cựu bộ Viên Sùng Hoán), căn cứ nghĩa quân *Kim Xà Doanh*.
* **Tổ sư & Nhân vật tiêu biểu:** **Hạ Tuyết Nghi** (*Kim Xà Lang Quân* — quái kiệt kỳ tài đoạt bảo từ Ngũ Độc Giáo), **Viên Thừa Chí** (kế thừa bí kíp + minh chủ thất tỉnh + thống soái **Kim Xà Doanh**, sau này về đảo Bột Hải/Đông Nam Á), Tôn Trọng Thọ (lãnh đạo *Sơn Tông*), Hạ Thanh Thanh.
* **Phân loại phe phái & Môn quy:** Kỳ nhân dị mạch / Nghĩa quân kháng Thanh (Sơn Tông vốn là cựu tướng sĩ trung thành của Viên Sùng Hoán; Kim Xà Doanh là lực lượng võ lâm + nghĩa quân hợp nhất theo Sấm Vương Lý Tự Thành rồi rút ra hải ngoại khi Sấm quân biến chất).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Kim Xà Kiếm (`金蛇劍`)** (thanh kiếm vàng hình rắn uốn lượn hai lưỡi chia ngạnh), **Kim Xà Chùy (`金蛇錐`)**, **Kim Xà Kiếm Pháp** (quỷ dị lắt léo như rắn bò), **Kim Xà Du Thân Chưởng**, Kim Xà Cầm Hạc Quyền.
* **signatureMechanic:** **Lưỡi Rắn Khóa Binh & Kim Xà Đột Kích** — dùng mũi kiếm chẻ đôi móc tước/khóa vũ khí địch, tung đường kiếm gãy khúc bỏ qua góc đỡ thông thường kết hợp hiệu ứng quân đoàn *Kim Xà Doanh* tăng sĩ khí đồng đội.

**4. Ngũ Độc Giáo thời Bích Huyết Kiếm (`五毒教`)**
* **Tác phẩm & Timeline:** *Bích Huyết Kiếm* (Minh mạt — chuyển giao sang *Lộc Đỉnh Ký*).
* **Sơn môn / Địa bàn:** Vùng núi Vân Nam.
* **Tổ sư & Nhân vật tiêu biểu:** **Hà Hồng Dược** (cựu giáo chủ bị hủy dung vì si tình Hạ Tuyết Nghi), **Hà Thiết Thủ (`何鐵手`)** (giáo chủ trẻ cụt tay trái gắn móc sắt — về sau quy thuận Viên Thừa Chí, bái nhập Hoa Sơn đổi tên **Hà Dịch Thủ**), Tề Vân Ngao.
* **Phân loại phe phái & Môn quy:** Tà phái dị vực — giữ **Tam Bảo Trấn Giáo** (*Kim Xà Kiếm, Kim Xà Chùy, Ngũ Độc Bí Kíp*), luật giáo cực kỳ tàn khốc nhưng quy hàng chính đạo vào cuối truyện (Hà Dịch Thủ sau còn làm sư phụ Song Nhi trong *Lộc Đỉnh Ký*).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Hàm Sa Xạ Ảnh (`含沙射影`)** (ống ngầm bắn hàng loạt kim độc vô hình), **Ngô Công Tiên**, Độc Xà Trận, **Thiết Câu Cầm Nã** (móc sắt tẩm độc ở tay cụt), cổ độc Kim Tằm / Thiềm Thừ.
* **signatureMechanic:** **Hàm Sa Xạ Ảnh & Thiết Câu Độc Chú** — xả mưa châm tẩm độc tầm trung diện rộng không lộ động tác tay, kết hợp móc sắt kéo/ghim mục tiêu lại trong vùng độc.

**5. Thạch Lương Phái / Kỳ Tiên Phái — Ôn Gia Bảo (`石梁派 / 棋仙派 — 溫家堡`)**
* **Tác phẩm & Timeline:** *Bích Huyết Kiếm* (Minh mạt). *(Lưu ý bản in: bản cũ/phổ thông gọi **Thạch Lương Phái** tại Thạch Lương, Chiết Giang; bản **Tân Tu** đổi tên thành **Kỳ Tiên Phái**).*
* **Sơn môn / Địa bàn:** Ôn Gia Bảo, Thạch Lương, Chiết Giang.
* **Tổ sư & Nhân vật tiêu biểu:** **Ôn Gia Ngũ Lão** (Ôn Phương Đạt, Ôn Phương Nghĩa, Ôn Phương Sơn, Ôn Phương Thi, Ôn Phương Ngộ), Ôn Nghi.
* **Phân loại phe phái & Môn quy:** Thế gia ác bá địa phương — hào phú kết cấu quan phủ, cực kỳ đoàn kết bảo vệ danh lợi gia tộc, thù truyền kiếp với Hạ Tuyết Nghi.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Ngũ Hành Trận (`五行陣`)** (trận pháp hợp kích 5 người biến ảo 5 thế, phải dùng phá giải từ *Kim Xà Bí Kíp* mới thắng), **Chu Sa Chưởng**, **Lôi Chấn Kiếm Pháp** (36 chiêu toàn hư chiêu gây hoa mắt), Bát Quái Trận, phi đao & mê dược Túy Tiên Mật.
* **signatureMechanic:** **Ngũ Hành Luân Chuyển Trận** — khi có từ 2–5 đơn vị cùng phe, kích hoạt trận pháp luân phiên chuyển sát thương và chia khiên ngũ hành, chỉ bị phá vỡ nếu đánh vào đúng "trận nhãn" theo thuộc tính khắc.

**6. Tiên Đô Phái (`仙都派`), Thanh Trúc Bang (`青竹幫`), Kim Long Bang (`金龍幫`), Du Long Bang (`游龍幫`), Bột Hải Phái (`渤海派`)**
* **Tác phẩm & Timeline:** *Bích Huyết Kiếm* (Minh mạt).
* **Sơn môn / Địa bàn & Nhân vật:**
  * **Tiên Đô Phái:** Giang Nam — chưởng môn **Hoàng Mộc Đạo Nhân**, Mẫn Tử Hoa, Mẫn Tử Diệp (tổng tiêu đầu *Hội Hữu Tiêu Cục*), Trương Xuân Cửu. Võ học: **Lưỡng Nghi Kiếm Pháp**, khinh công linh hoạt.
  * **Thanh Trúc Bang (`青竹幫`):** Trực Lệ / Nam Kinh — bang chủ **Trình Thanh Trúc** (sư phụ của A Cửu, nguyên là em trung thần Trình Bản Trực từng mưu thích sát Sùng Trinh, sau quy thuận Viên Thừa Chí). Binh khí: **Song Trúc Can** (2 gậy trúc dẻo kết hợp nhuyễn tiên & đại can) và ám khí **Thanh Trúc Tiêu** (bắn 20 bước trúng huyệt).
  * **Kim Long Bang (`金龍幫`):** Giang Nam — bang chủ **Tiêu Công Lễ** (*Thiết Bối Kim Ngao*), con gái **Tiêu Uyển Nhi** (sau quy hàng Viên Thừa Chí).
  * **Du Long Bang (`游龍幫` — bản cũ là Long Du Bang `龍游幫`):** Chiết Giang — bang chủ **Vinh Thái**, dùng **Đại Lực Ưng Trảo Thủ**.
  * **Bột Hải Phái (`渤海派`):** Sơn Đông (bản cũ là đông chi Thiếu Lâm, bản Tân Tu đổi thành **Thê Hà Phái đông chi**) — đệ tử **Hồng Thắng Hải** (từng phục vụ Đa Nhĩ Cổn rồi quy phục Viên Thừa Chí), sở trường **Trảm Giao Quyền**.
* **signatureMechanic (Nhóm Bang Phái Giang Nam):** **Thanh Trúc Tiêu Điểm Huyệt** (ám khí tầm xa tốc độ cao gây choáng ngắn) / **Hợp Lưu Thất Tỉnh Minh Chủ** (các bang hội nhỏ gia nhập làm *Thế Lực Phụ Trợ* tăng tài nguyên và viện binh cho Liên quân Kim Xà Doanh).

---

#### BỘ 5: LỘC ĐỈNH KÝ (`鹿鼎記`) — Thanh Sơ (Thời Khang Hi, 1669–1689)

**1. Thiên Địa Hội (`天地會` — Hồng Môn)**
* **Tác phẩm & Timeline:** *Lộc Đỉnh Ký* (Thanh sơ — Khang Hi).
* **Sơn môn / Địa bàn:** Mạng lưới bí mật toàn quốc (trụ cột Giang Nam, Quảng Đông, Phúc Kiến, liên kết Đài Loan).
* **Tổ sư & Nhân vật tiêu biểu:** Tổng đà chủ **Trần Cận Nam** (tức Trần Vĩnh Hoa), 10 đường chủ/hương chủ gồm **Tiền Ngũ Đường** (*Liên Hoa Đường* Thái Đức Trung, *Hồng Thuận Đường* Phương Đại Hồng, *Gia Hậu Đường* Mã Siêu Hưng, *Tham Thái Đường* Hồ Đức Đế, *Hoằng Hóa/Hoành Hải Đường* Lý Thức Khai — Ngô Lục Kỳ giữ chức hương chủ cờ đỏ) & **Hậu Ngũ Đường** (**Thanh Mộc Đường** — **Vi Tiểu Bảo** làm hương chủ, *Xích Hỏa Đường* Cổ Chí Trung, *Tây Kim Đường* Tiền Lão Bản/Lý, *Huyền Thủy Đường* Lâm Vĩnh Siêu, *Hoàng Thổ Đường* Diêu Tất Đạt), Phong Tế Trung (phản đồ).
* **Phân loại phe phái & Môn quy:** Hội kín Phản Thanh Phục Minh — nghi thức nhập hội cực kỳ trang nghiêm (uống máu thề 36 thệ, ám hiệu thơ đối, chia 10 đường ngũ sắc, trọng nghĩa khí nhưng chia rẽ khi đứng trước đại thế).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Ngưng Huyết Thần Trảo (`凝血神爪`)** (trúng chưởng 3 ngày sau đông đặc toàn bộ máu trong người mà chết — tuyệt kỹ Trần Cận Nam), nội công & kiếm pháp chính tông Trần Cận Nam, Bách Thắng Thần Quyền, ám hiệu hội kín.
* **signatureMechanic:** **Ngưng Huyết Đông Mạch & Huy Động Thập Đường** — đòn trảo gây độc tích tụ làm chậm dần rồi kết liễu sau vài lượt (*Thần Trảo Phát Tác*); kèm khả năng triệu hồi chi viện từ 10 Đường khẩu dựa trên điểm *Danh Vọng Hội Kín*.

**2. Thần Long Giáo (`神龍教`)**
* **Tác phẩm & Timeline:** *Lộc Đỉnh Ký* (Thanh sơ — Khang Hi).
* **Sơn môn / Địa bàn:** **Đảo Thần Long (`神龍島`)** ngoài biển Liêu Đông.
* **Tổ sư & Nhân vật tiêu biểu:** Giáo chủ **Hồng An Thông**, giáo chủ phu nhân **Tô Thuyên**; **Ngũ Long Sứ**: Hứa Tuyết Đình (Thanh Long Sứ), Chung Chí Linh → **Vi Tiểu Bảo** (Bạch Long Sứ), Vô Căn Đạo Nhân (Xích Long Sứ), Ân Cẩm (Hoàng Long Sứ), Trương Đạm Nguyệt (Hắc Long Sứ); **Mao Đông Châu** (giả Thái Hậu), Bàn Đầu Đà & Sấu Đầu Đà.
* **Phân loại phe phái & Môn quy:** Tà giáo cực quyền dị đoan — cưỡng bức tín đồ phục tùng bằng thuốc độc **Báo Thai Dịch Cân Hoàn (`豹胎易筋丸`)** và văn hóa cuồng bái (*“Hồng phúc tề thiên, thọ dữ thiên tề”*), sau sụp đổ vì nội loạn trẻ–già.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Hóa Cốt Miên Chưởng (`化骨綿掌`)** (làm mục mềm toàn bộ xương cốt nội tạng sau nhiều giờ), **Mỹ Nhân Tam Chiêu** (Tô Thuyên: *Quý Phi Hồi Mưu, Tiểu Liên Hoành Trần, Phi Yến Hồi Tường*), **Anh Hùng Tam Chiêu** (Hồng An Thông: *Tử Tư Cử Đỉnh, Lỗ Đạt Bạt Liễu, Địch Thanh Hàng Long*), Thần Long Tâm Pháp, Xà Đảo độc thuật.
* **signatureMechanic:** **Báo Thai Dịch Cân & Mỹ Nhân / Anh Hùng Tam Chiêu** — vừa ép độc *Báo Thai* biến đổi chỉ số (tăng sức mạnh đi kèm đếm ngược tử vong buộc phải cống nạp), vừa có bộ 3 chiêu đối ứng *Mỹ Nhân* (né/phá thế) – *Anh Hùng* (khóa/quật ngã mục tiêu to lớn).

**3. Mộc Vương Phủ (`沐王府`)**
* **Tác phẩm & Timeline:** *Lộc Đỉnh Ký* (Thanh sơ — Khang Hi).
* **Sơn môn / Địa bàn:** Vân Nam (lưu lạc lên Bắc Kinh hành thích).
* **Tổ sư & Nhân vật tiêu biểu:** Hậu duệ Kiềm Ninh Vương **Mộc Anh** nhà Minh: **Mộc Kiếm Thanh** (tiểu vương gia), **Mộc Kiếm Bình**, **Phương Di**, Liễu Đại Hồng (*Thiết Bối Thương Long*), Ngô Lập Thân, Ngao Bưu, Bạch Hàn Phong, Bạch Hàn Tùng.
* **Phân loại phe phái & Môn quy:** Thế gia / Cựu quý tộc Nam Minh Phản Thanh — đối đầu âm thầm với Thiên Địa Hội vì tranh chấp "chính thống" (ủng hộ Quế Vương hay Đường Vương) trước khi liên minh qua cầu nối Vi Tiểu Bảo.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Võ công quân đội & gia truyền Mộc gia (liễu diệp đao, điểm huyệt, kiếm pháp Mộc gia), *Liễu Diệp Phi Đao*, *Bạch Thị Thần Quyền*.
* **signatureMechanic:** **Quân Đoàn Cựu Minh & Chính Thống Tranh Phong** — bộ kỹ năng phối hợp cận vệ vương phủ (bảo vệ chủ tướng, đánh dấu mục tiêu phản quốc) và cơ chế xung đột/hòa giải phe phái với Thiên Địa Hội.

**4. Vương Ốc Phái (`王屋派`)**
* **Tác phẩm & Timeline:** *Lộc Đỉnh Ký* (Thanh sơ — Khang Hi).
* **Sơn môn / Địa bàn:** Núi Vương Ốc (giao giới Sơn Tây – Hà Nam).
* **Tổ sư & Nhân vật tiêu biểu:** Chưởng môn **Tư Đồ Bá Lôi**, đệ tử **Tăng Nhu** (sau thành một trong 7 phu nhân của Vi Tiểu Bảo), Nguyên Nghĩa Phủ.
* **Phân loại phe phái & Môn quy:** Tiểu môn phái trung lập / Kháng Thanh — từng bị Ngô Tam Quế lôi kéo nhưng chưởng môn tự sát giữ tiết, toàn phái quy thuận dưới trướng Vi Tiểu Bảo.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Vương Ốc kiếm pháp, ám khí nhẹ (phi tiêu/tụ tiễn), nội công sơn môn cơ bản.
* **signatureMechanic:** **Quy Thuận Chi Viện** — môn phái nhỏ dễ chiêu mộ thành đội hộ vệ trung thành chuyên do thám và hỗ trợ tầm xa cho nhân vật chính.

**5. Các Thế Lực Chính Trị – Dị Vực – Truyền Thống Khác Trong Lộc Đỉnh Ký**
* **Diên Bình Vương Phủ / Đài Loan Trịnh Thị (`臺灣鄭氏`):** Trịnh Kinh, Trịnh Khắc Sảng và quân sư **Phùng Tích Phạm** (*Nhất Kiếm Vô Huyết* — **Côn Lôn Phái**, *Hồng Sa Chưởng*). *signatureMechanic:* **Nhất Kiếm Vô Huyết** — kiếm khí tụ thành điểm nhỏ xuyên huyệt tử mà không để lại vết thương hở (bỏ qua giáp vật lý).
* **Bình Tây Vương Phủ (`平西王府`):** Ngô Tam Quế, Ngô Ứng Hùng, Dương Dật Chi (*Bách Xuyên Huệ Thủy*).
* **Thanh Lương Tự Ngũ Đài Sơn (`五台山清涼寺`) & Bắc Thiếu Lâm:** Thuận Trị đế (pháp danh *Hành Si*), Ngọc Lâm thiền sư; Hối Thông & Trừng Quan (*Nhất Chỉ Thiền*, *Đại Từ Bi Thiên Diệp Thủ*).
* **Tây Tạng Mật Tông (`西藏密宗`):** Đại lạt ma **Tang Kết** (*Đại Thủ Ấn* hộ pháp), đối thủ truyền kiếp của Cửu Nạn sư thái trong vụ tranh *Tứ Thập Nhị Chương Kinh*. *signatureMechanic:* **Kim Cương Đại Thủ Ấn** — chưởng ấn diện rộng đánh bật và áp chế nội lực đối phương.
* **La Sát Quốc (`羅剎國` — Nga La Tư) & Chuẩn Cát Nhĩ (`準噶爾`):** Công chúa Tô Phi Á, quân hỏa thương Nga La Tư tại Nhã Khắc Tát; Hãn Cát Nhĩ Đan. *signatureMechanic:* **Hỏa Thương Thời Đại Mới** — vũ khí súng kíp/đại bác tầm xa khắc chế nội công cổ điển, tượng trưng cho sự suy tàn của võ lâm truyền thống.

*(Thiết Kiếm Môn thời Thanh sơ — **Cửu Nạn sư thái, A Kha, Hà Dịch Thủ, Vi Tiểu Bảo** — kế thừa Thần Hành Bách Biến và Mãn Thiên Hoa Vũ; **Hải Đại Phú** mang tuyệt kỹ *Âm Dương Ma* của **Không Động Phái**).*

---

#### BỘ 6: LIÊN THÀNH QUYẾT (`連城訣`) — Thanh (Vô Niên Hiệu)

**1. Huyết Đao Môn (`血刀門` — Thanh Hải Hắc Giáo)**
* **Tác phẩm & Timeline:** *Liên Thành Quyết* (Thanh).
* **Sơn môn / Địa bàn:** Tuyết sơn Thanh Hải / Tạng biên (Đại Tuyết Cốc).
* **Tổ sư & Nhân vật tiêu biểu:** Chưởng môn đời 4 **Huyết Đao Lão Tổ (`血刀老祖`)**; đồ đệ Bảo Tượng, Thiện Dũng, Thắng Đế; đồ tôn ngoài ý muốn **Địch Vân**.
* **Phân loại phe phái & Môn quy:** Tà giáo hung tàn — ác tăng Thanh giáo giả dạng tăng nhân, chuyên cướp bóc háo sắc, tàn sát chính đạo, nhưng cực kỳ giảo hoạt và sinh tồn mãnh liệt trong tuyết lạnh.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Huyết Đao Kinh (`血刀經`)**, **Huyết Đao Đao Pháp** (đao pháp quỷ dị chém từ những góc độ phi lý bất khả kháng như ngửa người chém ngược, phối hợp mềm dẻo của lưỡi **Huyết Đao**), nội công Thanh Hải Tạng biên.
* **signatureMechanic:** **Huyết Đao Nghịch Giác (Đánh Từ Góc Chết)** — chiêu đao tung ra từ tư thế ngã, né hoặc lưng quay về địch, bỏ qua hướng đỡ trước mặt và gây *Xuất Huyết* càng mạnh khi HP bản thân thấp.

**2. Thiết Cốt Mặc Ngạc Mai Niệm Sinh Nhất Mạch & Kinh Châu Vạn Gia (`梅念笙一脈 / 荊州萬家`)**
* **Tác phẩm & Timeline:** *Liên Thành Quyết* (Thanh).
* **Sơn môn / Địa bàn:** Tương Trung (Hồ Nam) và thành Kinh Châu (Hồ Bắc).
* **Tổ sư & Nhân vật tiêu biểu:** **Mai Niệm Sinh** (*Thiết Cốt Mặc Ngạc* — sáng tạo/giữ bí mật Liên Thành); 3 phản đồ: đại đồ đệ **Vạn Chấn Sơn** (lập gia tộc họ Vạn ở Kinh Châu, con là **Vạn Khuê**), nhị đồ đệ **Ngôn Đạt Bình** (*Lục Địa Thần Long*), tam đồ đệ **Thích Trường Phát** (*Thiết Tỏa Hoành Giang*); truyền nhân chính nghĩa: **Đinh Điển** và **Địch Vân**.
* **Phân loại phe phái & Môn quy:** Sư môn tan rã / Thế gia ngụy quân tử — Vạn gia mang vỏ bọc hào môn chính phái ở Kinh Châu nhưng đê tiện hám của, xây tường rỗng (Giáp Tường) giết người diệt khẩu.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:**
  * *Chính tông:* **Thần Chiếu Kinh (`神照經`)** (đệ nhất nội công cải tử hoàn sinh, đả thông Nhâm Đốc), **Liên Thành Kiếm Pháp / Đường Thi Kiếm Pháp** (bản cũ gọi *Tố Tâm Kiếm Pháp* — chiêu thức ẩn khẩu quyết kho báu).
  * *Biến chất/Ngụy trang:* **Thảng Thi Kiếm Pháp (`躺屍劍法`)** (Thích Trường Phát cố tình sửa sai cho đệ tử học), **Ngũ Vân Thủ** (Vạn Chấn Sơn).
* **signatureMechanic:** **Thần Chiếu Hoàn Hồn & Giải Mã Đường Thi** — *Thần Chiếu Kinh* cho phép hồi sinh 1 lần từ trạng thái hấp hối với toàn bộ nội lực sung mãn; còn *Đường Thi Kiếm Pháp* mở khóa sát thương thật nếu thu thập đủ bộ 3 biến chiêu *Thích Kiên / Nhĩ Quang / Khứ Kiếm*.

**3. Lạc Hoa Lưu Thủy / Nam Tứ Kỳ (`落花流水 / 南四奇`)**
* **Tác phẩm & Timeline:** *Liên Thành Quyết* (Thanh).
* **Sơn môn / Địa bàn:** Tứ đại cao thủ miền Nam (gồm **Ưng Trảo Thiết Thương Môn** tại Giang Tây).
* **Tổ sư & Nhân vật tiêu biểu:**
  1. *Nhân Nghĩa Lục Đại Đao* **Lục Thiên Trữ**
  2. *Trung Bình Vô Địch* **Hoa Thiết Cán** (chưởng môn **Ưng Trảo Thiết Thương Môn**, phản bội đồng đội vì hèn nhát khi kẹt trong tuyết cốc)
  3. *Nhu Vân Kiếm* **Lưu Thừa Phong**
  4. *Lãnh Nguyệt Kiếm* **Thủy Đại** (cha Thủy Sênh).
* **Phân loại phe phái & Môn quy:** Liên minh Hiệp khách Chính đạo miền Nam — gắn kết bằng danh dự nhưng phơi bày sự mục rỗng đạo đức trước cái đói rét và cái chết.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Trung Bình Thương Pháp (`中平槍法`)** (Hoa Thiết Cán), Lục gia Đại Đao, **Nhu Vân Kiếm**, **Lãnh Nguyệt Kiếm**.
* **signatureMechanic:** **Liên Kết Tứ Kỳ & Sụp Đổ Đạo Tâm** — nhận buff cực lớn khi đủ 4 nhân vật hiệp đồng, nhưng nếu dính trạng thái *Tuyệt Vọng / Cô Lập* sẽ quay sang đánh lẫn nhau (phản chiếu bi kịch Hoa Thiết Cán ở Tuyết Cốc).

**4. Long Sa Bang (`龍沙幫`) & Lục Lâm Thái Hành Sơn**
* **Tác phẩm & Timeline:** *Liên Thành Quyết* (Thanh).
* **Sơn môn / Địa bàn:** Vùng Lưỡng Hồ – Kinh Châu; núi Thái Hành.
* **Tổ sư & Nhân vật tiêu biểu:** **Lăng Thoái Tư** (đại long đầu **Long Sa Bang** kiêm **Tri phủ Kinh Châu**, tàn nhẫn dùng độc *Kim Ba Tuần Hoa* chôn sống con gái Lăng Sương Hoa), **Lã Thông** (đại trại chủ Thái Hành Sơn).
* **Phân loại phe phái & Môn quy:** Hắc đạo cấu kết quan trường (Tri phủ kiêm bang chủ hắc bang); lục lâm thảo khấu.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Độc dược **Kim Ba Tuần Hoa (`金波旬花`)** (ngửi/chạm hoa độc làm thối rữa kinh mạch), Lục Hợp Đao, Lục Hợp Quyền, Thiết Tý Công (Lã Thông).
* **signatureMechanic:** **Quan–Phỉ Câu Kết & Độc Hoa Ngầm** — dùng quyền thế quan phủ giam cầm/tước vũ khí đối phương ở thành thị, đồng thời rải bẫy hoa độc *Kim Ba Tuần Hoa*.

#### BỘ 7: THƯ KIẾM ÂN CỪU LỤC (`書劍恩仇錄`) — Thanh (Thời Càn Long, ~1753–1759)

**1. Hồng Hoa Hội (`紅花會`)**
* **Tác phẩm & Timeline:** *Thư Kiếm Ân Cừu Lục* (1753–1759) & tái xuất ở *Phi Hồ Ngoại Truyện* (1766–1770).
* **Sơn môn / Địa bàn:** Tổng đà di động (Giang Nam → Hồi Cương).
* **Tổ sư & Nhân vật tiêu biểu:** Tiền tổng đà chủ **Vu Vạn Đình** (tục gia Thiếu Lâm); Tổng đà chủ **Trần Gia Lạc** (đồ đệ Viên Sĩ Tiêu); **Thập Tứ Đương Gia**: (2) *Truy Hồn Đoạt Mệnh Kiếm* **Vô Trần đạo nhân**, (3) *Thiên Tí Như Lai* **Triệu Bán Sơn**, (4) *Bôn Lôi Thủ* **Văn Thái Lai**, (5–6) *Tây Xuyên Song Hiệp Hắc Bạch Vô Thường* **Thường Hách Chí & Thường Bá Chí**, (7) *Võ Gia Cát* **Từ Thiên Hoành**, (8) *Thiết Tháp* **Dương Thành Hiệp** (cựu bang chủ Thanh Kỳ Bang), (9) *Cửu Mệnh Cẩm Báo Tử* **Vệ Xuân Hoa**, (10) *Thạch Cảm Đương* **Chương Tiến**, (11) *Uyên Ương Đao* **Lạc Băng**, (12) *Quỷ Kiến Sầu* **Thạch Song Anh** (chấp chưởng Hình Đường), (13) *Đồng Đầu Ngạc Ngư* **Tưởng Tứ Căn**, (14) *Kim Địch Tú Tài* **Dư Ngư Đồng**.
* **Phân loại phe phái & Môn quy:** Đại bang hội / Nghĩa quân Phản Thanh Phục Minh — kỷ luật Hình Đường cực nghiêm (Thập Nhị Đương Gia xử tội phản đồ không dung tha), trọng nghĩa khí huynh đệ, liên minh Hồi Bộ.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Bách Hoa Thác Quyền (`百花錯拳`)** & **Bào Đinh Giải Ngưu Chưởng** (Trần Gia Lạc — đánh sai chiêu thức chính tông để phá chiêu), **Thất Thập Nhị Lộ Truy Hồn Đoạt Mệnh Kiếm** (độc tí khoái kiếm Vô Trần), **Thái Cực Quyền & Ám Khí Thần Công** (Triệu Bán Sơn), **Tích Lịch Bôn Lôi Chưởng** (Văn Thái Lai), Hắc Sa Chưởng (Thường thị), Uyên Ương Song Đao & Phi Đao (Lạc Băng), Thiết Tương / Kim Địch.
* **signatureMechanic:** **Bách Hoa Thác Quyền & Hình Đường Liên Hoàn** — biến hóa sai lệch chiêu thức cố ý để đánh lừa phản xạ đỡ đòn của địch (*càng tinh thông chính phái càng dễ dính Thác Quyền*), kết hợp đội hình 14 Đương Gia đổi vai phối hợp.

**2. Thiên Sơn Phái thời Càn Long (`天山派`)**
* **Tác phẩm & Timeline:** *Thư Kiếm Ân Cừu Lục* (Càn Long, 1753–1759).
* **Sơn môn / Địa bàn:** Đỉnh Thiên Sơn & Thiên Trì (Tân Cương / Tây Vực).
* **Tổ sư & Nhân vật tiêu biểu:** *Thiên Trì Quái Hiệp* **Viên Sĩ Tiêu** (sư phụ Trần Gia Lạc), *Thiên Sơn Song Ưng* **Trần Chính Đức & Quan Minh Mai**, **Hoắc Thanh Đồng** (*Thúy Vũ Hoàng Sam* — đồ đệ Quan Minh Mai).
* **Phân loại phe phái & Môn quy:** Ẩn thế Tây Vực — kỳ nhân ẩn sĩ bất hòa nhưng võ công siêu quần, tách biệt hoàn toàn với Tiêu Dao Phái thời Tống (dù trùng địa danh Thiên Sơn).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Bách Hoa Thác Quyền** (Viên Sĩ Tiêu sáng tạo khi trộm học bách gia rồi cố ý đánh sai), **Tam Phân Kiếm Thuật (`三分劍術`)** (Hoắc Thanh Đồng), Thiên Sơn song ưng chưởng/kiếm pháp, nội công hàn băng Thiên Sơn.
* **signatureMechanic:** **Tam Phân Kiếm Thuật (Nhanh–Chuẩn–Đoạn)** — bộ kiếm pháp biến góc chia 3 nhịp cắt xuyên phòng ngự, đồng thời hỗ trợ đồng minh hệ Bộ tộc / Hồi Cương.

**3. Nam Thiếu Lâm — Cửu Liên Sơn (`福建九蓮山南少林`)**
* **Tác phẩm & Timeline:** *Thư Kiếm Ân Cừu Lục* (Càn Long).
* **Sơn môn / Địa bàn:** Chùa Thiếu Lâm núi Cửu Liên, Phúc Kiến.
* **Tổ sư & Nhân vật tiêu biểu:** Phương trượng **Thiên Hồng thiền sư**, **Thiên Kính thiền sư**, **Đại Sân**, **Tâm Nghiễn**. *(Liên hệ sâu với cựu tổng đà chủ Hồng Hoa Hội Vu Vạn Đình & Trang chủ Thiết Đảm Trang Chu Trọng Anh).*
* **Phân loại phe phái & Môn quy:** Chính đạo Phật môn phương Nam — kín tiếng, dưỡng cao thủ nội công thâm hậu, ngầm che chở các sĩ phu kháng Thanh.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Nội công Thiếu Lâm thượng thừa (Thiên Kính chỉ chưởng nhẹ khiến Trần Gia Lạc dẫu đại thành *Bào Đinh Giải Ngưu* vẫn suýt chấn thương), *Thiên Thủ Như Lai Chưởng*, Đại Lực Kim Cương Chỉ.
* **signatureMechanic:** **Chấn Nội Hộ Thể (Thiền Định Bất Động)** — nội lực phản chấn cực mạnh đẩy bật mọi chiêu thức cận chiến và xóa hiệu ứng *Phá Chiêu* của đối thủ.

**4. Võ Đang Phái thời Càn Long (`武當派`)**
* **Tác phẩm & Timeline:** *Thư Kiếm Ân Cừu Lục* → *Phi Hồ Ngoại Truyện* (Càn Long).
* **Sơn môn / Địa bàn:** Núi Võ Đang, Hồ Bắc (và phân tán ở Thiểm Tây, Bắc Kinh).
* **Tổ sư & Nhân vật tiêu biểu:** Chưởng môn **Mã Chân** (*Bách Biến Thần Ma*, tự sát vì bất lực trước sư đệ phản đồ), **Lục Phỉ Thanh** (*Miên Lý Châm*, về sau xuất gia hiệu *Vô Thanh Tử* làm chưởng môn ở *Phi Hồ*), **Dư Ngư Đồng**, **Lý Nguyên Chỉ**; phản đồ **Trương Triệu Trọng** (*Hỏa Thủ Phán Quan*, phục vụ Càn Long).
* **Phân loại phe phái & Môn quy:** Chính đạo nội gia bị phân hóa chính trị (hiệp sĩ ẩn thế vs ưng khuyển triều đình).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Nhu Vân Kiếm Thuật (`柔雲劍術`)**, **Phù Dung Kim Châm** (Lục Phỉ Thanh), Võ Đang Miên Chưởng, Hỗn Nguyên Nhất Khí Công, **Ngưng Bích Kiếm** & chưởng pháp hỏa kình *Hỏa Thủ Phán Quan* (Trương Triệu Trọng).
* **signatureMechanic:** **Miên Lý Tàng Châm (Nhu Khắc Cương)** — liên chiêu kiếm pháp mềm dẻo hóa giải lực sát thương lớn, đồng thời lén phóng *Phù Dung Kim Châm* khóa huyệt ngay trong thế đỡ đòn.

**5. Thiết Đảm Trang (`鐵膽莊`)**
* **Tác phẩm & Timeline:** *Thư Kiếm Ân Cừu Lục* (Càn Long).
* **Sơn môn / Địa bàn:** Trang viện ở Thiểm Tây / Tây Bắc.
* **Tổ sư & Nhân vật tiêu biểu:** Trang chủ **Chu Trọng Anh** (*Thiết Đảm*, học nghệ tục gia Thiếu Lâm), con gái **Chu Khỉ** (vợ Từ Thiên Hoành), Mạnh Kiện Hùng.
* **Phân loại phe phái & Môn quy:** Thế gia / Trang viện hào hiệp — trọng tín nghĩa giang hồ, kết thông gia đồng minh với Hồng Hoa Hội.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thiết Đảm Quả (`鐵膽`)** (2 quả cầu sắt đập/ném công phá cực mạnh), Tý Lực & Quyền Cước Thiếu Lâm tục gia, Chu gia Đao Pháp.
* **signatureMechanic:** **Song Thiết Đảm Phá Giáp** — vừa cận chiến nặng nề vừa ném đạn sắt tầm trung gây *Choáng* và vỡ khiên chắn.

**6. Trấn Viễn Tiêu Cục & Bát Quái Môn (`鎮遠鏢局 / 八卦門`)**
* **Tác phẩm & Timeline:** *Thư Kiếm Ân Cừu Lục* → *Phi Hồ Ngoại Truyện* (Càn Long).
* **Sơn môn / Địa bàn:** Bắc Kinh.
* **Tổ sư & Nhân vật tiêu biểu:** Tổng tiêu đầu **Vương Duy Dương** (*Uy Chấn Hà Sóc*, đại tông sư Bát Quái Môn — sợ quan phủ nên bị Trương Triệu Trọng áp chế tâm lý); thế hệ sau ở *Phi Hồ*: **Vương Kiếm Anh**, **Vương Kiếm Kiệt**.
* **Phân loại phe phái & Môn quy:** Tiêu cục & Đại phái kinh kỳ — bảo thủ, giữ hòa khí với quan trường để bảo toàn cơ nghiệp, đến đời con làm quan sai dưới trướng Phúc Khang An.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Bát Trận Bát Quái Chưởng (`八卦掌`)**, **Du Thân Bát Quái Chưởng**, **Bát Quái Đao**, Tích Lịch Cuồng Phong Đao.
* **signatureMechanic:** **Bát Quái Du Thân Bộ** — di chuyển vòng tròn quanh mục tiêu theo 8 phương vị Bát Quái để né đòn trực diện và phản công từ sườn/lưng.

**7. Quan Đông Lục Ma (`關東六魔`)**
* **Tác phẩm & Timeline:** *Thư Kiếm Ân Cừu Lục* (Càn Long).
* **Sơn môn / Địa bàn:** Vùng Quan Đông (Đông Bắc) & Tây Vực.
* **Tổ sư & Nhân vật tiêu biểu:** Đại ma **Đằng Nhất Lôi** (độc nhãn, lang nha bổng), nhị ma **Cố Kim Tiêu**, tam ma **Tiêu Văn Kỳ** (bị giết ở hồi đầu — còn lại thường phối hợp với Trương Triệu Trọng), tứ ma **Cáp Hợp Đài**, ngũ ma **Diêm Thế Khôi**, lục ma **Diêm Thế Chương**.
* **Phân loại phe phái & Môn quy:** Tà phái / Lục lâm Quan Ngoại — hung hãn, hay nhận lệnh quan phủ truy sát Hồng Hoa Hội và Hồi Bộ.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Lang Nha Bổng nặng (Đằng Nhất Lôi), Quan Đông Thiết Xỉ/Ngũ Độc Sa/Cương Đao thực chiến.
* **signatureMechanic:** **Quan Đông Ma Bầy (Tạp Chiến Vây Hãm)** — tăng sức mạnh khi đi theo nhóm 3–6 ma đầu, ưu tiên hiệu ứng đè nát phòng thủ bằng trọng binh khí.

**8. Tung Dương Phái / Ngự Tiền Thị Vệ (`嵩陽派`) & Hồi Bộ (`回部`)**
* **Tung Dương Phái:** Đại biểu **Bạch Chấn** (*Kim Trảo Thiết Câu*, Ngự tiền nhất đẳng thị vệ của Càn Long) — tinh thông **Đại Lực Ưng Trảo Công (`大力鷹爪功`)**, đại diện cho võ lâm đầu quân triều đình. *signatureMechanic:* **Kim Trảo Khóa Mạch** (bắt giữ và khóa kỹ năng binh khí đối phương).
* **Hồi Bộ (Tây Vực):** Tộc trưởng **Mộc Trác Luân**, **Hoắc Thanh Đồng**, **Hương Hương công chúa (Khách Ti Lệ)** — bảo vệ Thánh vật *Kinh Cổ Lan*, kháng quân Thanh; chiến đấu bằng kỵ binh Tây Vực kết hợp *Tam Phân Kiếm Thuật* của Hoắc Thanh Đồng. *signatureMechanic:* **Chiến Trận Hồi Cương (Thanh Kỳ – Hoàng Sam)** — điều phối kỵ binh/cung thủ theo chiến thuật vây cắt chia đôi đội hình địch.

---

#### BỘ 8: PHI HỒ NGOẠI TRUYỆN (`飛狐外傳`) — Thanh (Càn Long, ~1766–1770)

**1. Dược Vương Môn / Dược Vương Trang (`藥王門 / 藥王莊`)**
* **Tác phẩm & Timeline:** *Phi Hồ Ngoại Truyện* (Càn Long).
* **Sơn môn / Địa bàn:** Dược Vương Trang vùng Giang Nam / Hồ Nam.
* **Tổ sư & Nhân vật tiêu biểu:** Tổ sư **Vô Sân đại sư** (*Độc Thủ Dược Vương*, xuất thân Phật môn), sư đệ phản bội **Thạch Vạn Sân** (*Độc Thủ Thần Kiêu* — tự lập "Dược Vương Môn" dự đại hội), đại đồ đệ **Mộ Dung Cảnh Nhạc**, nhị đồ đệ **Khương Thiết Sơn**, **Tiết Thước**, và quan môn đệ tử **Trình Linh Tố**.
* **Phân loại phe phái & Môn quy:** Ẩn thế Y–Độc song tuyệt — môn quy cấm dùng độc hại người vô tội (Vô Sân đốt sạch bí kíp độc chỉ giữ lại cứu người trong *Vô Sân Y Dược Lục* / bản cũ *Dược Vương Thần Thiên*), nhưng nội bộ tàn sát lẫn nhau tranh bí kíp.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thất Tinh Hải Đường (`七星海棠` / Thất Tâm Hải Đường)** (độc hoa vô sắc vô vị đốt thành nến giết người không dấu vết), **Độc Thủ Dược Vương Châm Pháp**, **Hải Đường Chiết Mai Thủ**, thuật luyện cổ/cứu giải bách độc.
* **signatureMechanic:** **Thất Tinh Hải Đường Vô Hình Độc** — đặt bẫy hương/khói độc vô hình tích tầng âm thầm không kích hoạt cảnh báo phòng thủ, đồng thời có khả năng *Thanh Tẩy* toàn bộ hiệu ứng độc cho đồng đội.

**2. Thương Gia Bảo (`商家堡`)**
* **Tác phẩm & Timeline:** *Phi Hồ Ngoại Truyện* (Càn Long).
* **Sơn môn / Địa bàn:** Trang viên pháo đài **Thương Gia Bảo**, Sơn Đông.
* **Tổ sư & Nhân vật tiêu biểu:** Bảo chủ quá cố **Thương Kiếm Minh** (cao thủ Bát Quái Môn), **Thương Lão Thái**, thiếu chủ **Thương Bảo Chấn**.
* **Phân loại phe phái & Môn quy:** Thế gia báo thù cực đoan — Thiết Sảnh (sảnh sắt nung lửa) chuyên dùng dụ kẻ thù vào bẫy để thiêu chết đồng quy vu tận.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Bát Quái Đao Pháp (`八卦刀法`)**, **Bát Quái Chưởng**, cạm bẫy *Thiết Sảnh Liệt Hỏa*.
* **signatureMechanic:** **Thiết Sảnh Hỏa Lao (Bẫy Đóng Cửa Đốt Sảnh)** — khóa chặt đấu trường trong phạm vi hẹp và gây sát thương *Thiêu Đốt* toàn khu vực theo thời gian.

**3. Phi Mã Tiêu Cục (`飛馬鏢局`)**
* **Tác phẩm & Timeline:** *Phi Hồ Ngoại Truyện* (Càn Long).
* **Sơn môn / Địa bàn:** Bắc phương / Sơn Đông.
* **Tổ sư & Nhân vật tiêu biểu:** Tổng tiêu đầu **Mã Hành Không** (*Bách Thắng Thần Quyền*), con gái **Mã Xuân Hoa**, đại đệ tử **Từ Tranh**.
* **Phân loại phe phái & Môn quy:** Tiêu cục bình dân giang hồ — võ công trung bình, trọng thể diện nhưng bị cuốn vào bi kịch Thương Gia Bảo và phủ Phúc Khang An.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Bách Thắng Thần Quyền (`百勝神拳`)**, Phi Mã tiêu cục đao pháp.
* **signatureMechanic:** **Áp Tiêu Hộ Tống** — nhận nhiệm vụ hộ tống nhận buff phòng ngự vật lý, giảm sát thương khi bảo vệ mục tiêu đi cùng.

**4. Phật Sơn Ngũ Hổ Môn (`佛山五虎門`)**
* **Tác phẩm & Timeline:** *Phi Hồ Ngoại Truyện* (Càn Long).
* **Sơn môn / Địa bàn:** Trấn Phật Sơn, Quảng Đông (Lĩnh Nam).
* **Tổ sư & Nhân vật tiêu biểu:** Chưởng môn **Phượng Thiên Nam** (*Nam Bá Thiên*, ác bá Phật Sơn), con trai Phượng Nhất Minh.
* **Phân loại phe phái & Môn quy:** Hào cường ác bá địa phương — mượn danh môn phái kết giao quan phủ, dùng ngân châm ám toán tại Đại hội Chưởng môn.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Ngũ Hổ Đao Pháp / Ngũ Hổ Côn Pháp**, **Ngũ Hổ Đoạn Môn Đao**, ám khí Ngân Châm tẩm độc.
* **signatureMechanic:** **Ngũ Hổ Ám Châm** — đánh trực diện bằng đại đao/côn hổ mãnh kết hợp bắn lén ngân châm trong cự ly gần khi địch sơ hở.

**5. Các Môn Phái Trong “Thiên Hạ Chưởng Môn Nhân Đại Hội” (`天下掌門人大會`)**
Triều đình Phúc Khang An đặt ra **Ngọc Long Bát Môn**, **Kim Phượng Bát Môn**, **Ngân Lý Bát Môn** hòng chia rẽ võ lâm. Danh sách đầy đủ các phái tham dự & bị **Viên Tử Y** (Nga Mi ẩn tu tại Thiên Sơn) đoạt vị trong chuỗi **"9 nhà rưỡi"**:
* **Thái Cực Môn (`太極門`):** Chia **Quảng Bình Bắc Tông** (chưởng môn **Tôn Cương Phong** tự chặt hai tay tạ lỗi với Nam tông vì bất lực trước phản đồ **Trần Ngu** sát hại sư thúc Lữ Hi Hiền) và **Ôn Châu Nam Tông** (**Triệu Bán Sơn**). Tuyệt kỹ: **Loạn Hoàn Quyết (`亂環訣`)**, **Âm Dương Quyết (`陰陽訣`)**, Thái Cực Quyền (*Bạch Hạc Lượng Sí, Lãm Tước Vĩ*). *signatureMechanic:* **Loạn Hoàn Tá Lực** — hấp thu xung lực đòn đánh cận chiến rồi hoàn trả theo vòng tròn quán tính.
* **Thiên Long Môn (`天龍門`):** Chia Bắc tông (Liêu Đông — **Điền Quy Nông**, Tào Vân Kỳ) & Nam tông (**Ân Cát**). Chi tiết xem Bộ 9.
* **Ưng Trảo Nhạn Hành Môn (`鷹爪雁行門`):** Chưởng môn *Thiết La Hán* **Chu Thiết Tiêu**, sư đệ Tăng Thiết Âu, Uông Thiết Ngạc (làm võ quan soái phủ Phúc Khang An). Tuyệt kỹ: **Ưng Trảo Công**, **Nhạn Hành Đao**, khinh công Nhạn Hành. *signatureMechanic:* **Ưng Trảo Xé Giáp & Nhạn Hành Khinh Công** — lướt nhanh tiếp cận áp sát và xé rách trạng thái phòng ngự.
* **Tây Nhạc Hoa Quyền Môn (`西嶽華拳門`):** Khẩu quyết *“Hoa quyền tứ thập bát, nghệ thành hành thiên nhai”*, chia 5 chi **Nghệ – Thành – Hành – Thiên – Nhai** tranh giành tổng chưởng môn. *signatureMechanic:* **Ngũ Chi Liên Quyền** — chuỗi 48 thức quyền liên hoàn tăng sát thương theo độ dài combo.
* **Bát Cực Quyền Môn (`八極拳門`):** Khai Phong Phủ (Hà Nam) — chưởng môn **Tần Nại Chi** (*Bát Tí Na Tra*), **Tứ Thập Cửu Lộ Bát Cực Quyền**. *signatureMechanic:* **Bát Cực Thiết Sơn Kháo** — đánh cận chiến siêu ngắn húc vai/khuỷu tay phá vỡ thế đứng và gây *Đẩy Lùi* cực mạnh.
* **Áp Hình Môn (`鴨形門`):** Tổ sư *Phiên Giang Phù*, hai đệ tử Tề Bá Đào & Trần Cao Ba tranh ngôi; dùng **Áp Hình Quyền** (dáng vịt lảo đảo khó lường). *signatureMechanic:* **Áp Bộ Lảo Đảo** — bước chân dị dạng gây giảm chính xác đòn đánh của kẻ địch.
* **Hầu Quyền Đại Thánh Môn (`猴拳大聖門`):** Chưởng môn lão giả mặt khỉ; dùng **Đại Thánh Hầu Quyền**. *signatureMechanic:* **Linh Hầu Đạo Binh** — nhảy né linh hoạt trên vật cản và cướp/gạt vũ khí địch.
* **Tái Bắc Lôi Điện Môn (`雷電門`):** Lão sư Ma lão phu tử, đại đệ tử **Chử Oanh** (bị Viên Tử Y tính làm **"nửa chưởng môn"** để đủ *9 nhà rưỡi*); dùng **Lôi Chấn Đang** & **Thiểm Điện Chùy**. *signatureMechanic:* **Lôi Thiểm Chấn Động** — vũ khí đôi tạo xung điện/choáng diện ngắn.
* **Chuỗi 6 Phái đầu trong “9 nhà rưỡi” bị Viên Tử Y đoạt chức trước Đại Hội:**
  1. **Thiếu Lâm Vi Đà Môn (`韋陀門`):** Vạn Hạc Thanh, **Lưu Hạc Chân** — trận **Thiên Cương Mai Hoa Thung** (36 cái bát úp). *signatureMechanic:* **Mai Hoa Thung Bộ** (đứng trên cọc/vật nhỏ tăng né tránh & phản công).
  2. **Quảng Tây Bát Tiên Kiếm (`八仙劍`):** Ngũ Châu — chưởng môn **Lam Tần**, **Bát Tiên Kiếm Pháp**. *signatureMechanic:* **Túy Bát Tiên Kiếm** (quỹ đạo kiếm lảo đảo khó bắt bài).
  3. **Hồ Nam Cửu Long Phái (`九龍派`):** Dịch Gia Loan — chưởng môn **Dịch Cát**, **Cửu Long Tiên Pháp**. *signatureMechanic:* **Cửu Long Roi Cuốn** (tầm trung quất vòng khóa chân/tay địch).
  4. **Chương Đức Thiên Cương Kiếm Phái (`天罡劍派`)**: Kiếm pháp Thiên Cương 36 thức.
  5. **Bảo Định Na Tra Quyền (`哪吒拳`)**: Quyền cước tốc độ cao đa chiêu.
  6. **Hàm Đan Côn Lôn Đao Phái (`崑崙刀派`)**: Đao pháp cương mãnh vùng Hà Bắc.
  *(Kết hợp cùng Bát Quái Môn, Bát Cực Quyền, Ưng Trảo Nhạn Hành Môn và nửa phái Lôi Điện Môn hợp thành danh hiệu "Tổng chưởng môn 9 nhà rưỡi" của Viên Tử Y — người dùng **Lạc Anh Quyền**, **Khổ Não Quyền / Liễu Diệp Chưởng** và thân pháp Nga Mi/Thiên Sơn).*

---

#### BỘ 9: TUYẾT SƠN PHI HỒ (`雪山飛狐`) — Thanh (Càn Long 45, năm 1780)

**1. Hồ Gia (`胡家` — Hộ vệ Sấm Vương)**
* **Tác phẩm & Timeline:** *Phi Hồ Ngoại Truyện* & *Tuyết Sơn Phi Hồ* (1780).
* **Sơn môn / Địa bàn:** Liêu Đông (về sau hành tẩu khắp Trung Nguyên – Ngọc Bút Phong).
* **Tổ sư & Nhân vật tiêu biểu:** *Phi Thiên Hồ Ly* (tổ tiên hộ vệ Lý Tự Thành), *Liêu Đông Đại Hiệp* **Hồ Nhất Đao**, **Hồ Phỉ** (*Tuyết Sơn Phi Hồ*).
* **Phân loại phe phái & Môn quy:** Thế gia võ học nghĩa khí — giữ bí mật kho báu Sấm Vương, thâm thù giả với Miêu gia do hiểu lầm lịch sử bị Điền gia ly gián.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Hồ Gia Đao Pháp (`胡家刀法`)** (kết hợp đao – quyền – chưởng biến hóa bất trắc, *Tứ Tượng Bộ Pháp*, *Tuyết Sơn Phi Hồ đao chiêu*, kèm *Hồ Gia Quyền Pháp*), bảo đao Sấm Vương.
* **signatureMechanic:** **Khoái Đao Phá Chiêu & Tứ Tượng Biến Thế** — đao pháp kết hợp quyền pháp áp sát liên hoàn, tự động chuyển đổi giữa thế *Cương Mãnh Phá Đỡ* và *Linh Xảo Phản Kích*.

**2. Miêu Gia (`苗家` — Hộ vệ Sấm Vương)**
* **Tác phẩm & Timeline:** *Phi Hồ Ngoại Truyện* & *Tuyết Sơn Phi Hồ* (1780).
* **Sơn môn / Địa bàn:** Trung Nguyên / Thương Châu.
* **Tổ sư & Nhân vật tiêu biểu:** Tiên tổ Miêu hộ vệ, *Kim Diện Phật* **Miêu Nhân Phượng** (*Đả Biến Thiên Hạ Vô Địch Thủ*), **Miêu Nhược Lan**.
* **Phân loại phe phái & Môn quy:** Thế gia đại hiệp chính trực — trọng danh dự võ giả (*thà chết không nhận chiêu hèn*).
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Miêu Gia Kiếm Pháp (`苗家劍法`)** (kiếm thế chặt chẽ trang nghiêm như tông sư, **Nhất Đại Tông Sư** — tương khắc tương sinh hoàn hảo với *Hồ Gia Đao Pháp*; có cả chiêu *Đề Bảo Kiếm* phối hợp hai tay đánh gục cao thủ dù mù mắt).
* **signatureMechanic:** **Vô Địch Kiếm Vực (Đả Biến Thiên Hạ)** — vùng kiếm khí phòng ngự tuyệt đối trước mặt; nếu bị đánh trúng điểm mù vẫn tự động phản đâm chí mạng dựa trên thính giác.

**3. Điền Gia & Thiên Long Môn (`田家 / 天龍門`)**
* **Tác phẩm & Timeline:** *Phi Hồ Ngoại Truyện* & *Tuyết Sơn Phi Hồ*.
* **Sơn môn / Địa bàn:** Liêu Đông (Bắc tông) & Phương Nam (Nam tông).
* **Tổ sư & Nhân vật tiêu biểu:** Tiên tổ Điền hộ vệ, Bắc tông chưởng môn **Điền Quy Nông** (*Cẩm Mao Điêu* — phản bội Sấm Vương và hạ độc hại Hồ Nhất Đao), **Điền Thanh Văn**, **Tào Vân Kỳ** (*Đằng Long Kiếm*), Chu Vân Dương (*Hồi Long Kiếm*), **Nguyễn Sĩ Trung** (*Thất Tinh Thủ*); Nam tông chưởng môn **Ân Cát** (*Uy Chấn Thiên Nam*).
* **Phân loại phe phái & Môn quy:** Môn phái phản bội / Thế gia cơ hội — nịnh hót Phúc Khang An, tranh đoạt bảo đao và kho báu Sấm Vương bất chấp thủ đoạn.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Đằng Long Kiếm**, **Hồi Long Kiếm**, **Thất Tinh Thủ**, Thiên Long Môn nội công, ám toán hạ độc.
* **signatureMechanic:** **Tương Thừa Ám Toán** — đòn kiếm song tông (Đằng Long / Hồi Long) cộng hưởng ám chiêu độc dược gây giảm lực chiến của đối thủ trước khi giao đấu.

**4. Phạm Gia & Hưng Hán Cái Bang (`范家 / 興漢丐幫`)**
* **Tác phẩm & Timeline:** *Tuyết Sơn Phi Hồ* (1780).
* **Sơn môn / Địa bàn:** Hoa Bắc / Kinh kỳ.
* **Tổ sư & Nhân vật tiêu biểu:** Tiên tổ Phạm hộ vệ, **Phạm bang chủ** (bị tổng quản thị vệ **Tái Hách Đồ** bắt vào thiên lao rồi đầu hàng mưu đồ của Đỗ Hi Mạnh).
* **Phân loại phe phái & Môn quy:** Bang hội mang danh Phản Thanh nhưng suy thoái biến chất vì mất khí tiết trước triều đình.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Long Trảo Cầm Nã Thủ (`龍爪擒拿手`)** (từng tay không bóp chết hai con hổ).
* **signatureMechanic:** **Cầm Nã Phá Cốt** — kỹ năng khóa khớp khống chế đơn mục tiêu không thể xuất chiêu trong thời gian ngắn.

**5. Thanh Tạng Phái (`青藏派`), Bình Thông Tiêu Cục (`平通鏢局`), Ẩm Mã Xuyên Sơn Trại (`飲馬川山寨`)**
* **Thanh Tạng Phái:** Đạo trưởng **Huyền Minh Tử** (`玄冥子`) — cao thủ Tây Tạng/Thanh Hải được Đỗ Hi Mạnh mời lên Ngọc Bút Phong vây giết Hồ Phỉ (cùng Linh Thanh cư sĩ Côn Lôn và Tưởng lão quyền sư Vô Cực Môn). Sở trường nội gia quyền pháp cao nguyên. *signatureMechanic:* **Cao Nguyên Hàn Khí** (hấp thụ nội lực giảm tiêu hao thể lực ở vùng núi tuyết).
* **Bình Thông Tiêu Cục:** Bắc Kinh — tổng tiêu đầu *Thiên Quân Bổng* **Hùng Nguyên Hiến** & *Song Đao* **Trịnh Tam Nương**, dùng thiết bổng nặng & song đao đi áp/truy tiêu hộp sắt kho báu. *signatureMechanic:* **Thiên Quân Bổng Phá Thế** (đánh gãy tư thế đỡ của địch).
* **Ẩm Mã Xuyên Sơn Trại:** Quan Ngoại — trại chủ *Trấn Quan Đông* **Đào Bách Tuế** & con **Đào Tử An** (đào được hộp sắt bảo đao trên tuyết sơn). *signatureMechanic:* **Sơn Trại Phục Kích** (gài bẫy tuyết và đánh cướp vật phẩm chiến lợi phẩm).
* *(Cùng **Bảo Thụ hòa thượng / Diêm Cơ** học lén 2 trang *Hồ Gia Đao Pháp* và đại nội thị vệ **Tái Hách Đồ**).*

---

#### BỘ 10: UYÊN ƯƠNG ĐAO (`鴛鴦刀`) — Thanh (Không Định Niên Hiệu)

**1. Tấn Uy Tiêu Cục Thiểm Tây (`陝西晉威鏢局`)**
* **Tác phẩm & Timeline:** *Uyên Ương Đao* (Thanh).
* **Sơn môn / Địa bàn:** Tây An, tỉnh Thiểm Tây.
* **Tổ sư & Nhân vật tiêu biểu:** Tổng tiêu đầu **Chu Uy Tín** (*Thiết Tiên Cái Bát Phương*), nhận lệnh Xuyên Thiểm Tổng Đốc Lưu Vu Nghĩa hộ tống cặp **Uyên Ương Đao** về kinh.
* **Phân loại phe phái & Môn quy:** Tiêu cục bán công quyền — sợ hãi cao thủ đại nội và lục lâm, luôn miệng nói mê "Uyên Ương Đao".
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Thiết Tiên Pháp** (roi sắt tám phương), quyền cước tiêu cục.
* **signatureMechanic:** **Thiết Tiên Hộ Tiêu** — quét roi sắt vòng tròn đẩy lùi kẻ áp sát xe tiêu.

**2. Thái Nhạc Tứ Hiệp (`太岳四俠`)**
* **Tác phẩm & Timeline:** *Uyên Ương Đao* (Thanh).
* **Sơn môn / Địa bàn:** Vùng núi Thái Nhạc (Sơn Tây/Thiểm Tây).
* **Tổ sư & Nhân vật tiêu biểu:** (1) *Yên Hà Thần Long* **Tiêu Dao Tử**, (2) *Song Chưởng Khai Bi* **Thường Trường Phong**, (3) *Lưu Tinh Cản Nguyệt* **Hoa Kiếm Ảnh**, (4) *Bát Bộ Cản Thiềm* **Cái Nhất Minh**.
* **Phân loại phe phái & Môn quy:** Nhóm hiệp khách hài hước / Tự phong — danh hiệu vang dội nhưng võ công nông cạn, hay lo chuyện bao đồng nhưng lại lập kỳ công bắt sống Trác Thiên Hùng nhờ may mắn.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** Võ công sơ đẳng ba hoa (tự xưng *Song Chưởng Khai Bi*, *Bát Bộ Cản Thiềm* nhưng toàn hụt).
* **signatureMechanic:** **Tứ Hiệp Kỳ Ngẫu (May Mắn Tuyệt Đối)** — sát thương cơ bản rất thấp nhưng có tỷ lệ *Kích Hoạt Sự Kiện Ngẫu Nhiên / Bắt Sống Boss Hấp Hối* cao nhất game.

**3. Nhất Mạch Phu Thê Đao Pháp & Tiêu Bán Hòa (`夫妻刀法 / 蕭半和`)**
* **Tác phẩm & Timeline:** *Uyên Ương Đao* (Thanh).
* **Sơn môn / Địa bàn:** Tấn Dương Sơn Trang & giang hồ Trung Nguyên.
* **Tổ sư & Nhân vật tiêu biểu:** Vợ chồng **Lâm Ngọc Long & Nhậm Phi Yến** (truyền nhân Phu Thê Đao Pháp, hay cãi cọ nên không phát huy nổi), **Viên Quán Nam** & **Tiêu Trung Huệ**, nghĩa phụ **Tiêu Bán Hòa** (*Tấn Dương Đại Hiệp*, nguyên tên **Tiêu Nghĩa** tự thiến vào cung trả thù).
* **Phân loại phe phái & Môn quy:** Thế gia hiệp nghĩa — bí mật *Uyên Ương Đao* khắc 4 chữ **“Nhân Giả Vô Địch” (`仁者無敵`)**.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Phu Thê Đao Pháp (`夫妻刀法`)** (72 thức phối hợp **Uyên Đao dài – Ương Đao ngắn**, đòi hỏi hai người tâm ý tương thông hoàn toàn mới phát huy thần uy), nội công Tấn Dương Tiêu Bán Hòa.
* **signatureMechanic:** **Uyên Ương Cộng Hưởng (Tâm Ý Tương Thông)** — sức mạnh 72 thức *Phu Thê Đao* tỷ lệ thuận với thanh *Độ Đồng Bộ / Thiện Cảm* của 2 nhân vật song hành; nếu bất hòa thì sát thương giảm thê thảm.

**4. Đại Nội Cao Thủ Trác Thiên Hùng (`大內高手 — 卓天雄`)**
* **Tác phẩm & Timeline:** *Uyên Ương Đao* (Thanh).
* **Sơn môn / Địa bàn:** Tử Cấm Thành / Triều đình Mãn Thanh.
* **Tổ sư & Nhân vật tiêu biểu:** **Trác Thiên Hùng** (giả mù bí mật hộ tống/đoạt Uyên Ương Đao).
* **Phân loại phe phái & Môn quy:** Cao thủ Đại Nội triều đình — tàn nhẫn, đa nghi, tuyệt đỉnh phản diện trong truyện.
* **Võ học, Nội công, Binh khí & Tuyệt kỹ:** **Chấn Thiên Tam Thập Chưởng (`震天三十掌`)**, **Hô Diên Thập Bát Tiên (`呼延十八鞭`)**, ngụy trang mù lòa.
* **signatureMechanic:** **Manh Nhãn Thám Sát & Chấn Thiên Tam Thập Chưởng** — trạng thái giả mù miễn nhiễm hiệu ứng *Ánh Sáng / Đánh Lạc Hướng*, tung liên hoàn chưởng phá gãy vũ khí địch.

---

### IV. BẢNG TỔNG HỢP PHÂN LOẠI PHỤC VỤ THIẾT KẾ GAME CAO VÕ KIẾM HIỆP 2.5D

| Hệ hình thế lực | Phái Người Chơi Chính (Playable Major Sects) | Phái Phụ / Kỳ Ngộ (Sub-sects & Secret Encounters) | Thế lực NPC / Phe Phản Diện / Quần Thể |
|---|---|---|---|
| **Chính Đạo / Danh Môn Kiếm Phái** | • **Hoa Sơn Phái** (Khí Tông / Kiếm Tông / Hỗn Nguyên Minh mạt)<br>• **Tung Sơn Phái** (Thập Tam Thái Bảo)<br>• **Hành Sơn Phái** (Cầm–Kiếm)<br>• **Hằng Sơn Phái** (Kiếm Trận)<br>• **Thái Sơn Phái** (Thập Bát Bàn)<br>• **Tuyết Sơn Phái** (*Hiệp Khách Hành*)<br>• **Bắc Thiếu Lâm / Võ Đang** (Minh–Thanh) | • **Thượng Thanh Quán / Huyền Tố Trang** (Hắc Bạch Song Kiếm)<br>• **Nam Thiếu Lâm** (Cửu Liên Sơn / Bồ Đề Viện)<br>• **Thiếu Lâm Vi Đà Môn** (Mai Hoa Thung)<br>• **Thái Cực Môn** (Bắc–Nam Tông: *Loạn Hoàn Quyết*)<br>• **Bát Quái Môn** (*Bát Quái Bộ*)<br>• **Tây Nhạc Hoa Quyền / Bát Cực Quyền** | • **Lạc Hoa Lưu Thủy / Nam Tứ Kỳ** (NPC biến chất ở Tuyết Cốc)<br>• **Thanh Thành Phái** (Ngụy chính đạo diệt môn)<br>• **Tiên Đô / Bột Hải / Vương Ốc / 9 nhà rưỡi** |
| **Tà Phái / Ma Giáo / Độc Tông** | • **Nhật Nguyệt Thần Giáo** (Quỳ Hoa / Hấp Tinh / Tứ Đường)<br>• **Ngũ Độc Giáo / Ngũ Tiên Giáo** (Lam Phượng Hoàng / Hà Thiết Thủ)<br>• **Huyết Đao Môn** (Thanh Hải Hắc Giáo) | • **Dược Vương Môn** (Trình Linh Tố — Y Độc & Thất Tinh Hải Đường)<br>• **Thần Long Giáo** (Mỹ Nhân / Anh Hùng Tam Chiêu)<br>• **Mai Trang Giang Nam Tứ Hữu** (Cầm Kỳ Thi Họa) | • **Lã Lương Tam Kiệt** (*Bạch Mã*)<br>• **Long Sa Bang / Lã Thông** (*Liên Thành Quyết*)<br>• **Quan Đông Lục Ma** (*Thư Kiếm*)<br>• **Ngọc Chân Tử / Bạch Bản Sát Tinh / Thanh Hải Nhất Kiêu** |
| **Ẩn Thế / Kỳ Nhân / Thế Gia** | • **Kim Xà Lang Quân Nhất Mạch** (*Bích Huyết*)<br>• **Thiết Kiếm Môn** (Thần Hành Bách Biến)<br>• **Thiên Sơn Phái** (Viên Sĩ Tiêu / Tam Phân Kiếm)<br>• **Hồ Gia Đao Pháp & Miêu Gia Kiếm Pháp** | • **Hiệp Khách Đảo** (*Thái Huyền Kinh*)<br>• **Ma Thiên Nhai** (Tạ Yên Khách – *Viêm Viêm Công*)<br>• **Kim Ô Phái** (*Kim Ô Đao Pháp*)<br>• **Mai Niệm Sinh Nhất Mạch** (*Thần Chiếu Kinh*)<br>• **Phu Thê Đao Pháp** (*Uyên Ương Đao*)<br>• **Cao Xương Mê Cung (Hoa Huy)** / **Đào Cốc Lục Tiên** / **Đinh Thị Bích Loa Đảo** | • **Ôn Gia Bảo (Thạch Lương / Kỳ Tiên Phái)** (*Ngũ Hành Trận*)<br>• **Thương Gia Bảo** (*Thiết Sảnh Hỏa Lao*)<br>• **Vạn Gia Kinh Châu** (*Liên Thành Quyết*)<br>• **Lạc Dương Kim Đao Vương Gia** (*Tiếu Ngạo*)<br>• **Phật Sơn Ngũ Hổ Môn** (*Phi Hồ*)<br>• **Thái Nhạc Tứ Hiệp** (NPC tấu hài – kỳ ngộ) |
| **Bang Hội / Hội Kín / Nghĩa Quân** | • **Hồng Hoa Hội** (14 Đương Gia)<br>• **Thiên Địa Hội** (Thập Đường) | • **Kim Xà Doanh / Sơn Tông**<br>• **Mộc Vương Phủ**<br>• **Trường Lạc Bang** (Bối Hải Thạch)<br>• **Thanh Trúc Bang / Kim Long Bang** | • **Hưng Hán Cái Bang** (Phạm bang chủ)<br>• **Hải Sa Bang / Cự Kình Bang / Du Long Bang**<br>• **Ẩm Mã Xuyên Sơn Trại**<br>• **Diên Bình Vương Phủ / Bình Tây Vương Phủ** |
| **Tiêu Cục & Dị Vực / Triều Đình** | • **Phúc Uy Tiêu Cục** (*Tịch Tà Kiếm Pháp*) | • **Thiết Đảm Trang** (Song Thiết Đảm)<br>• **Hồi Bộ** (Hoắc Thanh Đồng)<br>• **Bộ Tộc Cáp Tát Khắc** (*Bạch Mã*)<br>• **Tây Tạng Mật Tông** (Tang Kết) | • **Trấn Viễn / Phi Mã / Bình Thông / Tấn Uy Tiêu Cục**<br>• **Đại Nội Thị Vệ (Trương Triệu Trọng, Bạch Chấn, Hải Đại Phú, Trác Thiên Hùng, Tái Hách Đồ)**<br>• **Thiên Long Môn / Ưng Trảo Nhạn Hành Môn / La Sát Quốc / Chuẩn Cát Nhĩ** |
