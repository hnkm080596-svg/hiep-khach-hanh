# Chương #20A — Đặc Tả Chuẩn Minigame Toàn Bộ Lục Nghệ & 3 Trạm Sản Xuất Gia Viên (`v3.4`)

- **Phiên bản:** `v3.4` (`2026-12-07`) — Đã chốt qua phiên phỏng vấn thiết kế toàn diện.
- **Liên chương:** [14 — Lục Nghệ & Kinh Tế](./14-professions-production-market.md), [14A — 16 Thảo Dược](./14a-herbs-planting-alchemy-poison.md), [20 — Vân Tê Đảo 3D & Đình Cầm Kỳ](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Hiến Pháp Chung Cho 9 Trạm

1. **Bắt Buộc Chơi Tay 100% (0 Nút Làm Nhanh / Bỏ Qua):** Toàn bộ trạm có minigame KHÔNG cung cấp nút `Làm Nhanh`, `Chơi Nhanh` hay `Giải Nhanh`.
2. **Luật WWM Trừ Khi Thành Công (0 Tổn Thất Khi Hỏng/Hủy):** Thất bại hoặc thoát (`Esc` / `Hủy`) tốn **`0` Hoạt Lực**, **`0` nguyên liệu**. Chỉ trừ `Hoạt Lực` và tiêu hao nguyên liệu khi trả kết quả thành công.
3. **Cấm Nút Tu Luyện Nghề Giả:** `cong_tuong`, `y_thuat`, `doc_thuat`, `tuu_nghe` chỉ cộng EXP khi ra thành phẩm thật.
4. **Nhịp Độ Gọn `10–18s` & Quy Tắc Đóng Mẻ:**
   - Hỗ trợ **Đóng Mẻ `x1 / x3 / x5`** trong **1 ván duy nhất** cho `Lò Đan`, `Độc Thất`, `Tửu Phường` (tiêu hao & sản lượng nhân theo số mẻ, EXP nghề cộng đủ cho từng sản phẩm).
   - `Công Tượng` (Lò Rèn) và `Câu Cá` luôn chơi **`x1` mỗi lượt** để giữ kịch tính roll phẩm chất/cá hiếm.
5. **Thang Thưởng 3 Bậc Chuẩn (`Đạt / Tốt / Hoàn Mỹ`):**

| Bậc | Ngưỡng chung | EXP Nghề | Sản lượng & Độ hiếm |
|---|---|---:|---|
| **`pass` (Đạt)** | Qua mốc hoàn thành | `100%` | `100%` sản lượng gốc & roll hiếm chuẩn |
| **`good` (Tốt)** | Giữ chuẩn cao (`>= 65–75%`) | **`+25%`** | **`30%`** cơ hội `x2` thành phẩm (hoặc tăng trọng số đồ/cá hiếm) |
| **`perfect` (Hoàn Mỹ)** | Xuất sắc (`>= 85–90%`) | **`+50%`** | Chắc chắn **`+50%..+100%`** sản lượng (hoặc đẩy mạnh tỷ lệ `Sử Thi/Truyền Thuyết` / cá hiếm) |

*(Riêng `Cầm Đài` 4 hạng `C/B/A/S` & `Kỳ Bàn` Thua/Hòa/Thắng giữ scale `60..90` EXP và `14..24` Tâm Trạng hiện có.)*

---

## 2. Ma Trận 9 Trạm (6 Lục Nghệ + 3 Trạm Sản Xuất)

| # | Trạm (`spotId` / `artKey`) | Cơ chế Minigame Chính Thức (0 Trùng Lặp) | Giới hạn / CD | Đợt |
|---|---|---|---|---|
| 1 | **Cầm Đài** (`art_cam_nghe` / `cam_nghe`) | Nhịp Cổ Cầm 3 bậc độ khó (`Sơ Cấp` mặc định `4` dây `D·F \| J·K` → `Trung Cấp`/`Cao Thủ` `6` dây `S·D·F \| J·K·L`), nhạc đệm đồng bộ (`CamDaiRhythmEngine`), bỏ `Chơi Nhanh`. | CD `8h` · `15 HL` | **Đợt 1** |
| 2 | **Kỳ Bàn** (`art_ky_nghe` / `ky_nghe`) | Cờ Caro `15×15` (`1:1` vuông giữa 2 bát) đấu AI, bỏ `Giải Nhanh`; giữ **100% 17 hạng mục Mặc Họa VFX** (giấy 9-slice, hào quang 2 bát, quân bay 3D `320ms`, 2 vòng kình khí, 8 vệt gió, 10 hạt bụi, rung bàn `200ms`, 5 quân thắng + 40 hạt sao, thư pháp quét bút). | CD `8h` · `15 HL` | **Đợt 1** |
| 3 | **Câu Cá** (`art_cau_ca`, `0` EXP nghề) | **Câu trực tiếp ngoài Đại Thế Giới 3D** tại bờ suối phía Tây Vân Tê Đảo (clip Cổ Long `art_cau_ca` + cần tre/dây/phao/sóng nước 3D thật) + **HUD Ống Tre Stardew Valley** (`CauCaFishingEngine`: quăng `0.95s` → giữ thanh lực đuổi bóng cá `x1`). | `8 HL` (`0` mồi) · Không giới hạn ngày | **Đợt 1** |
| 4 | **Vườn Dược** (`art_trong_duoc`, thay 6 ô timer) | **Match-2 Lật Bài Dược Thảo** (xóa bỏ 6 ô trồng chờ phút): 3 khu chọn pool tự do — *Dược Thảo* (scale theo `y_thuat`), *Độc Thảo* (scale theo `doc_thuat`), *Nông Sản & Tơ Lụa* (`cao_luong`, `gao_nep`, `thanh_mai`, `to_tam`, `lua_tuyet` scale theo `max(tuu_nghe, cong_tuong)`). Quy đổi sạch hạt giống cũ nếu save có sẵn. | **`5–6` lượt/ngày** (UTC) + `HL` | **Đợt 2** |
| 5 | **Mỏ Khai Khoáng** (`art_khai_khoang`, thay hẳn `art_nuoi_tam`) | **Xóa hoàn toàn Nuôi Tằm** & tạo điểm mỏ vách đá mới trên Vân Tê Đảo 3D. **Match-3 bàn `6×6` (`10` nước đi/ván, `~15–20s`)**: ghép 4/5 nổ mạch ăn quặng hiếm; loại quặng/gỗ/đá rơi theo bậc `cong_tuong` (`0 / 50 / 100 / 150`). | **`5–6` lượt/ngày** (UTC) + `HL` | **Đợt 2** |
| 6 | **Lò Rèn — Công Tượng** (`art_cong_tuong` / `cong_tuong`) | **2 pha `12–15s` (`x1`)**: Pha 1 Đập Phôi canh nhịp (5 nhịp đập vào vùng nóng đỏ rực) → Pha 2 Tôi Thép (canh 1 nhịp nhúng nước chốt phẩm chất). | Theo NL rèn + `HL` | **Đợt 3** |
| 7 | **Lò Đan — Y Thuật** (`art_y_thuat` / `y_thuat`) | **Điều Hỏa Sắc Đan (`~14s`, `x1/x3/x5`)**: giữ ngọn lửa trong dải Hỏa Hầu ôn hòa + thả vị thuốc đúng 2 mốc thời điểm. | Theo công thức `18` đan + `HL` | **Đợt 3** |
| 8 | **Độc Thất — Độc Thuật** (`art_doc_thuat` / `doc_thuat`) | **Cô Độc & Lọc Tạp (`12–15s`, `x1/x3/x5`)**: châm/thu giọt Tinh Độc phát sáng nổi lên trong vạc tím-lục & né bọt Độc Khí phản phệ. | Theo công thức `6` độc + `HL` | **Đợt 3** |
| 9 | **Tửu Phường — Tửu Nghệ** (`art_tuu_nghe` / `tuu_nghe`) | **Chưng Cất & Hứng Tửu Tâm (`12–15s`, `x1/x3/x5`)**: hứng giọt Tửu Tâm hổ phách từ ống tre vào vò, tránh Đầu Tửu gắt & Vĩ Tửu loãng, rồi 1 nhịp đóng ấn niêm phong vò. | Theo công thức `6` rượu + `HL` | **Đợt 3** |

---

## 3. Lộ Trình 3 Đợt Triển Khai

1. **Đợt 1 (Triển khai ngay):** Khóa tài liệu 20A + gỡ `Chơi Nhanh` khỏi Cầm Đài & Kỳ Bàn + khôi phục 100% Mặc Họa VFX Kỳ Bàn + Câu Cá 3D Đại Thế Giới kèm HUD Ống Tre Stardew (`CauCaFishingEngine`).
2. **Đợt 2:** Xóa 6 ô timer thay bằng Vườn Dược Match-2 (`5–6` lượt/ngày, 3 khu *Dược / Độc / Nông Sản & Tơ Lụa*); xóa hoàn toàn Nuôi Tằm (`art_nuoi_tam`) & dựng góc vách núi Mỏ Khai Khoáng mới trên Vân Tê Đảo 3D kèm bàn Match-3 `6×6` (`10` nước đi, `5–6` lượt/ngày).
3. **Đợt 3:** Triển khai 4 minigame chế tác riêng biệt cho `Công Tượng`, `Y Thuật`, `Độc Thuật`, `Tửu Nghệ` + hỗ trợ đóng mẻ `x1/x3/x5` và thưởng 3 bậc `Đạt / Tốt / Hoàn Mỹ`.
