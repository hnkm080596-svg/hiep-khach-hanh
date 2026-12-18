# Tham Vấn Chọn Chiêu 1:1 Gốc Cổ Long — Võ Đang Phái Bộ #1: **`Thái Cực Vô Chiêu`** (`wudang_thai_cuc_vo_chieu` · Kiếm `sword` · Hành Thổ 土 + Âm–Dương Thái Cực)

> [!IMPORTANT]
> **Bản sao di động cho Cloud Agent (`docs/handoff/`):** Báo cáo gốc đã được audit & kiểm duyệt 100% (`356/356` VFX gốc Cổ Long, `0` lỗi shader, `29` kiếm thẳng `wp2001a..wp2029a`, `18/18` render góc rộng Unity 6.3, `9` GIF đối chiếu). Khi User chọn mã bên dưới trên Cloud, Agent có thể lấy đúng `TimelineAsset` + kiếm tương ứng từ `$GULONG_ROOT_DIR/AssetBundles` để đóng gói & code song song ngay lập tức mà KHÔNG cần audit lại!
>
> **Bản sắc Võ Đang Bộ #1 (*Thái Cực Vô Chiêu* — `docs/design/wuxia-reboot/17c-sect-02-vo-dang.md`):**
> - **Cơ chế đặc trưng:** Điều tiết cán cân **Âm ↔ Dương (`[-100, +100]`)** tích **`Thái Cực Ý` (`0→10` tầng)**, đón đòn **`Tá Lực Đả Lực` (`0.8–1.2s`)** trả kiếm khí phản lực, và **Hành Thổ** xuyên Giáp Nội Công.

---

## 0. Bảng 29 Mẫu Kiếm Thẳng Cổ Long (`wp2001a..wp2029a`) & Thế Thủ Kiếm (`0A`, `0B`)

### 0.1. Gợi Ý Top Mẫu Kiếm Chuẩn Đạo Gia / Võ Đang *(chọn tự do trong 29 cây `wp2001a..wp2029a`)*:
- **`wp2001a` (*Chân Võ Cổ Kiếm* — gắn mặc định trong toàn bộ preview):** `1.17m`, `1,990` tris — trường kiếm thẳng hộ thủ đồng vàng, sống kiếm vàng cổ điển.
- **`wp2003a` (*Thanh Quang Nhu Kiếm*):** `1.19m`, `1,872` tris — **hộ thủ ngọc bích Đạo Gia + lưỡi đồng vàng Hành Thổ**.
- **`wp2026a` (*Tam Hoàn Bạch Ngọc Kiếm*):** `1.70m`, `3,134` tris — trường kiếm **trắng bạc – vàng kim** chuôi dài thanh thoát.
- **`wp2010a` (*Thanh Phong Kiếm*):** `1.18m`, `932` tris — trường kiếm thép sáng hộ thủ mây bạc siêu nhẹ gọn.
- **`wp2016a` (*Thương Lãng Kiếm — Có Kiếm Tuệ Tua Vải*):** `1.32m`, `20,400` tris *(cần decimate nhẹ khi đóng gói `<= 500 KB`)* — có sẵn **tua kiếm Đạo Gia** buông rủ ở chuôi.
- **`wp2024a` (*Trạm Lư Kiếm*):** `1.35m`, `1,814` tris — chuôi quấn ngọc bích, lưỡi thẳng mảnh thanh tú.
- **`wp2011a` (*Thuần Dương Kiếm*):** `1.18m`, `2,420` tris — trường kiếm mảnh thanh lịch, hộ thủ hoa sen đồng.

### 0.2. Thế Thủ Kiếm (`0A` vs `0B`) & Đỡ Kiếm Parry `[Q]`
- **`0A ★` — `fight_single_idle10` (*Kiếm Chỉ Đạo Gia Thận Trọng*):** Nâng ngang kiếm trước ngực, tay trái bắt Kiếm Chỉ chỉ dọc sống kiếm.
- **`0B ★` — `fight_single_idle01` (*Kiếm Chuẩn Giang Hồ Đĩnh Đạc*):** Đứng thẳng ung dung buông kiếm thấp bên hông.
- **Đỡ kiếm Parry `[Q]` chuẩn:** `fight_single_block01` (`1.00s`, dựng ngang kiếm trước ngực hóa giải đòn).

---

## 1. Ô `[1]` Auto — **Nhiễu Chỉ Nhu Kiếm** *(Nhịp 1–2 mềm `Âm` → Nhịp 3 đâm thẳng `Dương`)*

| Mã | Nguồn Gốc Cổ Long | Nhịp Đánh & Bảng Màu Gốc |
|---|---|---|
| **`1A ★`** | `gl_skill_single_002` *(Khiêu Kiếm / Yến Hoàn Kiếm · 15 VFX)* | `3.25s` · **1 chuỗi liền 4 nhịp** vung kiếm mềm mại uốn lượn rồi kết đâm thẳng, sẵn sắc **vàng – trắng** (`daoguang_01_y`, `daoguang_01_w`). |
| **`1B ★`** | **Chuỗi 3 clip rời: `099 → 014 → 098`** *(Chính tông `Sword` · 19 VFX)* | **`099` (Huy Kiếm vòng mềm `Âm`) → `014` (Thanh Phong uốn lượn `Âm`) → `098` (Tiền Thích đâm thẳng cực sắc `Dương`)** — tách rời từng nhịp siêu nhạy tay để cắt đòn/né ARPG. |

### 1.1. Bổ Sung v3 — 8 Animation Đánh Thường `[1]` Gốc Cổ Long Nguyên Bản Mượt Mà (`0` Xoay 360°, `0` Cắt Ghép, `0` Slash VFX Trên Hero)

| Mã | Clip Gốc `bundles/animation` | Thời Lượng | Đặc Trưng Chuyển Động Kiếm Pháp |
|---|---|---|---|
| **`SW-1 ★`** | `gl_skill_single_099` *(Huy Kiếm — 1 clip nguyên bản)* | `1.27s (31f)` | **Đâm thẳng `Z=+1.99m` (`f12`) → tự nhiên hất vút mũi kiếm lên `Y=+2.26m` (`f22`)** trong đúng 1 clip mocap liền mạch (`0` xoay 360°). |
| **`SW-2 ★`** | `gl_skill_single_098 → gl_skill_single_099` *(2 clip nguyên bản)* | `2.25s (55f)` | Đòn 1 (`098` nguyên bản không khóa hông) đâm thẳng `Z=+1.92m` → Đòn 2 (`099` nguyên bản) lướt đâm & hất vút mũi kiếm lên `Y=+2.26m`. |
| **`SW-3 ★`** | `gl_skill_single_066` *(Tẫn Kiếm / Phục Ma Kiếm)* | `1.67s (41f)` | Đứng tấn vững (`0` nhảy, `0` xoay), nâng kiếm dẫn khí mềm mại rồi bước đâm thẳng `Z=+2.00m` & xoay cổ tay thu kiếm mượt về thế thủ. |
| **`SW-4 ★`** | `gl_skill_single_020a+b+c` *(Khoái Kiếm Đoạt Mệnh)* | `1.47s (36f)` | Lướt bộ đâm thẳng `Z=+2.05m` cực nhanh gọn rồi nhấc mũi kiếm lên `Y=+1.89m` thu thế (`yaw <= 84°`). |
| **`SW-5 ★`** | `gl_skill_single_022` *(Lạc Anh Thức)* | `2.27s (55f)` | Hạ thấp mũi kiếm sát gối (`Y=+0.73m`) rồi **hất chéo từ dưới lên cao `Y=+1.93m` (`Z=+1.74m`)** thanh nhã, `0` xoay người. |
| **`SW-6`** | `gl_skill_single_065` *(Lãng Hồi Vân Dũng Kiếm)* | `2.67s (65f)` | Chuỗi 3 nhịp Nhu Kiếm liên hoàn như mây trôi: quét thấp → gạt nâng → bước đâm vút lên `Y=+2.01m`. |
| **`SW-7`** | `gl_skill_single_014` *(Liễu Nhứ Thái Cực Kiếm)* | `2.53s (62f)` | Uốn kiếm tròn trịa dẫn thế rồi bước tới đâm sâu `Z=+1.97m` & hất mũi kiếm lên `Y=+1.72m`. |
| **`SW-8 ★`** | `gl_skill_single_066 → gl_skill_single_022` *(2 clip nguyên bản)* | `2.50s (60f)` | Đòn 1 (`066`) đâm thẳng `Z=+2.00m` → Đòn 2 (`022`) hạ thấp hất vút mũi kiếm từ dưới lên `Y=+1.93m`. |

---

## 2. Ô `[2]` Tuyệt Kỹ — **Vòng Tròn Thái Cực** *(Vẽ vòng Thái Cực đón đòn `1.0s` Tá Lực Đả Lực → phản kiếm khí)*

| Mã | Timeline Gốc Cổ Long | Hiệu Ứng Thái Cực / Bát Quái 1:1 Gốc |
|---|---|---|
| **`2A ★`** | `gl_skill_single_076` *(Phục Ma Thái Cực Trận · 17 VFX)* | `2.67s` · **Bàn đồ Thái Cực Âm–Dương (`☯` `Tai_Chi_ground_dissolve_pp`) khổng lồ xoay dưới chân Hero** kèm tia kiếm khí phản kích bay thẳng về mục tiêu. |
| **`2B ★`** | `gl_skill_single_096` *(Liễu Nhứ Thái Cực Kiếm · 6 VFX)* | `2.53s` · Vẽ vòng nhẹ tung **5 lớp sóng Thái Cực (`Shockwave_Tai_Chi_w`) + vệt kiếm vàng Hành Thổ**. |
| **`2C ★`** | `gl_skill_single_054` *(Bát Quái Hộ Thể · 10 VFX)* | `2.07s` · **Đồ hình Bát Quái phát sáng dưới sàn (`bagua_ground_pp`) + Màn chắn cầu năng lượng** *(Lưu ý: User đã mượn động tác gầm `054` làm chiêu `R` của Đao Thiếu Lâm — vẫn có thể chọn `2C` hoặc ưu tiên `2A/2B/2D` để tránh trùng động tác với Đao Thiếu Lâm).* |
| **`2D ★`** | `gl_skill_single_056` *(Quảng Nạp Bách Xuyên · 20 VFX)* | `2.03s` · **Vòng xoáy Nhu Kình cuộn tròn quanh thân (`Concentrated_water_wind_bu_loop`, `Water_distor_loop`)** hóa giải đòn rồi bung sóng phản lực. |

---

## 3. Ô `[3]` Khinh Công / Thân Pháp — **Thê Vân Đạp Không** *(Đạp không 2 nhịp đổi hướng vượt kỹ năng mặt đất)*

| Mã | Timeline Gốc Cổ Long | Nhịp Khinh Công & Độ Cao Gốc |
|---|---|---|
| **`3A ★`** | `gl_skill_single_028` *(Ngưng Phong Kiếm Pháp · 35 VFX)* | `3.83s` · **Đạp gió bay vọt lên trời `4.96m` đảo ngược trên không (`upY=-0.93`)** rồi đáp xuống tung vòng gió trắng xoắn tròn & mảnh đá Hành Thổ. |
| **`3B ★`** | `gl_skill_single_068` *(Cấp Phong Lược Cảnh · 28 VFX)* | `2.60s` · **Đạp không `3.71m` lướt ngang thân trên cao** rồi thả phi kiếm (`VFX_flying_sword`) lướt chém xuống. |
| **`3C ★`** | `gl_skill_single_070` *(Thanh Phong Thập Tam Thức · 13 VFX)* | `2.33s` · Đạp nhẹ không trung `1.68m` lướt người chém 3 nhịp gió thanh nhã. |
| **`3D ★`** | `gl_skill_single_092` *(Lưu Vân Kiếm Pháp · 29 VFX)* | `3.60s` · Bật nhảy đạp không `1.70m` rồi **lướt xuyên mây `5.13m`** qua người địch kèm ống gió & tia tốc độ vàng–lam. |

---

## 4. Ô `[4]` Ngộ Kỹ (Ultimate) — **Vô Chiêu Kiếm Ý** *(Dựng Luân Kiếm Bát Quái / Kiếm Trận 3D & xả kiếm khí Hành Thổ)*

| Mã | Timeline Gốc Cổ Long | Hiệu Ứng Kiếm Trận 3D / Kiếm Ý 1:1 Gốc |
|---|---|---|
| **`4A ★`** | `gl_skill_single_097` *(Luân Phi Kiếm Hoàng Kim · 32 VFX)* | `3.73s` · **8 nhịp liên hoàn kèm Phi Kiếm 3D Vàng Kim (`VFX_flying_sword_02_y`)** + vệt chém vòng cung hoàng kim + nứt đất vàng (`ground_crack_05_y`). |
| **`4B ★`** | `gl_skill_single_072` *(Tung Dương Kiếm Trận · 29 VFX)* | `2.73s` · **Giáng Cột Đại Kiếm 3D Vàng–Trắng khổng lồ cắm thẳng xuống đất (`VFX_ET_wp2001a_03 / 04_y / 04_w`)** kèm mưa phi kiếm & vết nứt hoàng thổ. |
| **`4C ★`** | `gl_skill_single_065` *(Lãng Hồi Vân Dũng Trận · 33 VFX)* | `2.67s` · **6 nhịp gọi đội hình Phi Kiếm 3D (`VFX_ET_electric_wp2001a`, `VFX_ET_wp2001a`) lao đồng loạt xuyên mục tiêu** kèm vòng nước–khí Lưỡng Nghi. |
| **`4D ★`** | `gl_skill_single_035` *(Vô Song Kiếm Khí · 31 VFX)* | `4.07s` · **Dựng vòng tụ kiếm khí trước thân rồi xả đường hầm lốc xoáy kiếm khí trắng–lam cực đại (`VFX_chong_line_w`, `daoguang_combo_w`)**. |

---

## 5. Bonus — Phản Đòn Kết Liễu Parry `[Q]` *(Single-Target Sword Finisher)*

| Mã | Timeline Gốc Cổ Long | Nhịp Phản Đòn |
|---|---|---|
| **`PE-A ★`** | `gl_skill_single_020` *(Khoái Kiếm Đoạt Mệnh · 13 VFX)* | `1.57s` · Lướt bộ đâm ngang 1 nhát bùng tia kiếm khí trắng cực sắc. |
| **`PE-B ★`** | `gl_skill_single_026` *(Khai Quang Phá Nguyên · 16 VFX)* | `2.07s` · Vẽ **vòng kép kiếm khí trắng–bạc tròn trịa như vòng Thái Cực** cắt vỡ không gian. |

---

## 6. Trạng Thái Chốt Chính Thức Ô `[1]` Auto (`Thái Cực Vô Chiêu`)

- **Hoạt ảnh Ô `[1]` Auto:** **`ĐÃ CHỐT` — `SW-5` `colong/single/gl_skill_single_022` (*Lạc Anh Thức*)** (`0` slash VFX trên Hero).
- **Nhịp diễn hoạt & tương tác Thái Cực:**
  1. **Khi giơ kiếm lên:** Khai mở **1 đồ hình Thái Cực nằm ngang** ngay dưới chân mục tiêu (`0` thêm Thái Cực phụ bay ra).
  2. **Nhát chém bổ xuống:** **Chém đôi vòng Thái Cực dưới chân mục tiêu** (tách đôi Âm – Dương theo mặt phẳng kiếm) đồng thời **gây sát thương**!
- **Luật Điểm Yếu (`Sơ Hở` Ô `[4]`):** Đứng đúng góc hướng điểm yếu (`<= 38°`) mới kích nổ; đi xa quái (`> 240px`) mới xóa và đổi hướng điểm yếu khi áp sát lại.
