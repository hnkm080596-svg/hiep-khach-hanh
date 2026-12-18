# Phụ Lục 18C — Hiến Pháp Mỹ Thuật Môi Trường HD-2D (`10 Luật Cứng Vẽ Lại Toàn Bộ 127 Texture`)

> **Phiên bản:** `v3.1.2 — Unified Wuxia HD-2D Art Overhaul`
> **Phạm vi:** Toàn bộ **`127` texture môi trường 3D** (`100` texture của 11 map hiện hành + `27` texture mới của **Vân Tê Đảo**)
> **Liên chương:** [README](./README.md) · [18A — Art Bible Cel Anime](./18a-art-bible-anime-cel.md) · [20 — Vân Tê Đảo](./20-gia-vien-huu-nhan-3d.md)
> **Công cụ bắt buộc:** Subagent **`hd2d-art-director`** + **`image-generator`** + **`hd2d-art-critic`** + Script kiểm định **`scripts/proto/audit_hd2d_art_quality.py`**

---

## 1. Tuyên Ngôn & Tiêu Chuẩn Thẩm Mỹ (`Visual Pillar`)

1. **Phong cách thống nhất:** **HD-2D Pixel Art chuẩn *Wandering Sword / Octopath Traveler*** — bề mặt đất, đá, kiến trúc, cây cỏ là **pixel art sắc nét (`Nearest`)** đồng nhất mật độ pixel dưới ánh sáng & đổ bóng 3D hiện đại (`Three.js` / `Blender 5.2 EEVEE`).
2. **Tiêu chuẩn tối thiểu để qua cổng:** Mọi texture vẽ lại khi phóng to `2×` hoặc đặt trong cảnh Blender EEVEE **phải sạch, tinh tế, dễ đọc và đẹp ngang hoặc vượt bản gốc *Wandering Sword*** trước khi thay thế.

---

## 2. Mười Luật Cứng Của Bộ Quy Tắc Vẽ Lại

### Luật 1 — Cấm Tuyệt Đối Cắt Dán Trim-Sheet Kiểu Cũ (`Zero Pillow-Paste`)
- **CẤM** lấy 1–2 tấm ảnh chung rồi `tile_fill` / `paste_fit` / `rotate` đè lên hàng loạt texture hoặc atlas khác nhau (gây lặp caro, lệch tỷ lệ pixel và mất hồn từng vật thể).
- **Texture đơn** (*cỏ nền, đá bước chân, cây dừa, bụi hoa, vách đá, bia đá*) phải do **`image-generator`** vẽ mới **100% độc lập** theo mô tả riêng của từng vật thể.
- **~16 Atlas `2048×2048`** (*nhà cửa `T_jiangnan*`, đồ gia viên `T_Item_ALL*`, `T_Wujian*`, kiến trúc môn phái `T_shaolin001`, cụm hoa `T_HD_Huacao*`*) áp dụng **Chiến lược 2 Tầng chuẩn UV**:
  1. Trích xuất bản đồ UV thực tế đang được các mesh GLB tham chiếu.
  2. Tách từng **ô chức năng đang sử dụng** (*mái tranh, ngói âm dương, tường vôi, cửa gỗ, chum rượu, từng cụm hoa/cỏ*).
  3. Gọi **`image-generator`** vẽ mới riêng từng ô, hạ pixel chuẩn màu rồi đóng gói khớp chính xác tọa độ UV với **`4px` bleed** ở viền UV; **bỏ trống/tối sạch vùng UV chết** (không bịa thêm texture thừa lộn xộn).

### Luật 2 — Mật Độ Pixel Đồng Nhất (`Zero Mixels`)
- Khóa đúng mật độ texel theo vai trò trên camera WS3D (`46.0 × 28.52 px/m`):
  - **Đất/Đường:** `128×128` hoặc `256×256` tile chuẩn.
  - **Cây đơn:** `256×256` (hoặc `512×512` cutout cho cây cao).
  - **Cụm bụi / Hoa:** `512×512` cùng độ lớn hạt pixel (`1 pixel AI == 1 texel đích`, tuyệt đối không trộn cây pixel hạt to cạnh bụi pixel mịn 4K).
- Mọi ảnh độ phân giải cao từ `image-generator` đều phải qua bước **grid-aware downsampling (`pixel-snap`)** thay vì `LANCZOS` nhòe rồi tăng sharpen giả.

### Luật 3 — Kỷ Luật Đường Viền (`Sel-Out` Chuẩn *Wandering Sword*)
- **Đất, đường đi, vách đá, mái ngói, tường vôi:** **`0px` viền đen** — tách khối hoàn toàn bằng ánh sáng, bóng râm và sắc độ tự nhiên.
- **Cây cối, bụi hoa, đồ gia viên, bia đá, chum vại:** Dùng **`sel-out 1px`** (viền tối cùng tông màu đậm hơn `35–45%`), **CẤM** viền đen tuyền `#000000` dày `2–3px` hoặc viền tách rời nền cỏ.

### Luật 4 — Giới Hạn Bảng Màu & Khử Nhiễu AI (`16–32 Màu / Anti-AI-Slop`)
- Mỗi vật thể/cụm sprite chỉ giữ **`16–32` màu sạch** theo bảng màu của vùng (lượng tử hóa theo cụm cụm màu sắc nét, khử hoàn toàn hạt nhiễu photo/painterly của AI).
- **Chống tối bùn (`Anti-Mud`):** Cấm nhân `macro AO` làm đá bước chân, tường hoặc vách núi bị xỉn đen thành than; phải neo độ sáng (`mean_luma`) bám sát khoảng sáng trong trẻo của *Wandering Sword* gốc.

### Luật 5 — Đa Sắc Hài Hòa Theo 5 Vùng (`Biome Color Keys`)
1. **Vân Tê Đảo (*Pilot Vàng*):** Nắng biển ấm dịu, cỏ olive sáng sạch (`#647B38..#8CA44D`), đá muối biển xám sáng ấm (`#90968E..#C8CDC2`), mái rơm vàng mật dịu (`#C8A568`), gỗ mục ven biển (`#7A5B40`), hoa nhỏ trắng/vàng/lam phấn.
2. **Giang Nam (*Thạch Khê Thôn, Thủy Vân, Trung Châu, Đào Hoa Đảo*):** Thanh nhã sáng sạch, ngói xám xanh, tường vôi ngà ấm, trúc ngọc.
3. **Sơn Tự / Môn Phái (*Thiếu Lâm, Võ Đang, Cái Bang*):** Gỗ gụ/đỏ trầm ấm, đá xanh rêu cổ, mái lưu ly vàng/lam dịu.
4. **Tây Nam (*Ngũ Độc Giáo, Thất Bàn Sơn Đạo*):** Rừng ẩm xanh ngọc, đá tím lam huyền bí.
5. **Ô Nham Biên Quan:** Cát đá vàng đất khô ấm, tường trình đất.

### Luật 6 — Liền Mạch Thật Cho Địa Hình & Vách Đá (`Zero Tartan Seams`)
- Mọi texture lặp (`landscape_albedo.png`, `T_Xuanya*`, tường gạch, mái ngói) **phải mượt qua ranh giới `offset 50% X/Y`** và **KHÔNG** xuất hiện đường sọc lưới ngang/dọc hay ô vuông caro lặp tuần hoàn.

### Luật 7 — Biển Hiệu, Cổng & Bia Đá (`Không Khắc Chữ · Chỉ Font Ông Đồ Khi Có Yêu Cầu`)
- **Mặc định BỎ hoàn toàn khắc chữ** lên bia đá, biển hiệu, cổng, đèn lồng và đạo cụ môi trường — chỉ dùng chất liệu đá/gỗ phong hóa, vết nứt rêu cổ, hoa văn truyền thống (*mây Tống, mai rùa, ấn triện hoa văn không chữ, biểu tượng ấm trà/hồ lô/song kiếm*).
- **Ngoại lệ duy nhất:** Chỉ khi chủ dự án yêu cầu khắc chữ tiếng Việt trên một mốc biểu tượng cụ thể mới được khắc chữ, và **BẮT BUỘC dùng đúng Font Ông Đồ** (thư pháp Việt cổ nét cọ có dấu chuẩn) hòa thẳng vào thớ đá/gỗ; **CẤM 100%** chữ Latin in hoa thẳng kiểu `DU TIEN` và **CẤM 100%** chèn font chữ máy tính Pillow (`ImageDraw.text`) lên hình chữ nhật.

### Luật 8 — Kỷ Luật Kênh Alpha & Chống Lem Màu
- Texture `RGBA`: alpha nhị phân sạch (`0` hoặc `255` trên `>99.5%` điểm ảnh, cấm viền bán trong suốt gây viền xám/hồng); góc `(0, 0)` bắt buộc `alpha === 0`; `0` pixel magenta.
- Texture `RGB` cắt bóng trên nền tối: giữ nền đồng nhất sạch, `dilate_rgb_bleed 4px` quanh rìa UV.

### Luật 9 — Cô Lập Stage Nghiêm Ngặt (`Zero Public Mutation`)
- Mọi file thử nghiệm, trung gian và lô vẽ lại **chỉ ghi trong thư mục Stage** ngoài kho asset live.
- Bảo toàn tuyệt đối **`100/100`** texture tại `public/assets/ws3d/proto_wutong/textures/` (kiểm SHA-256) cho tới khi có lệnh **"duyệt"** từ chủ dự án.

### Luật 10 — Cổng Tự Kiểm Định Hai Tầng & Ghép In-Game Trước Khi Trình Duyệt
1. **Tầng 1 (Tự động — `scripts/proto/audit_hd2d_art_quality.py`):** Kiểm kích thước, mode `RGB/RGBA`, `0` magenta, alpha nhị phân, kiểm độ nối mép seamless + phát hiện sọc caro định kỳ, kiểm `mean_luma` tránh tối bùn, kiểm độ sạch bảng màu.
2. **Tầng 2 (`hd2d-art-critic` soi mắt trực quan):** Mở ảnh phóng to `2×` từng texture VÀ ảnh render **Blender 5.2 EEVEE** đặt cạnh **bản gốc *Wandering Sword*** — **nếu bất kỳ chi tiết nào thô, bệt, sọc caro hay kém đẹp hơn bản gốc, tự hủy và vẽ lại ngay (tối đa 3 vòng)** trước khi đưa người dùng xem.
3. **Trình chiếu ghép trực tiếp In-Game Three.js WS3D:** Khi trình người dùng duyệt, phải đính kèm **ảnh/viewer ghép trực tiếp trong chính Three.js WS3D engine của game Hiệp Khách Hành** (có nhân vật 3D đứng giữa cảnh, camera Telephoto `23.09°` và HUD thật của game) để người dùng hình dung thực tế 100% trước khi quyết định duyệt.

---

## 3. Lộ Trình Thực Thi Bắt Buộc

1. **Pilot A (`6` Asset Chuẩn Vàng trên Vân Tê Đảo):**
   - `landscape_albedo.png` · `T_HD_Daojv001_BaseColor.png` · `T_HD_Shibei001_BasColor.png` · `T_HD_Yeshu001.png` · `T_XuanyaNew003.png` · `T_jiangnan003.png`
   - Đạt Tầng 1 + Tầng 2 + **Người dùng duyệt bằng mắt** rồi mới chạy tiếp.
2. **Pilot B (`33` Asset còn lại của Vân Tê Đảo = tổng `39` texture dùng trên đảo).**
3. **Mở rộng sang `88` texture còn lại của 11 map** theo từng lô `10–15` texture/vòng.
