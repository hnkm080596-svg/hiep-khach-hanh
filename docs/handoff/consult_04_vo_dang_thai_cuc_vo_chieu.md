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
