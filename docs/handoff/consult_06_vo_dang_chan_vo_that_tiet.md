# Tham Vấn Chọn Chiêu 1:1 Gốc Cổ Long & Trận Pháp 3D — Võ Đang Phái Bộ #3: **`Chân Võ Thất Tiệt`** (`wudang_chan_vo_that_tiet` · Kiếm Khí & Kiếm Trận `sword` · Hành Thổ 土 + Bát Quái Ngự Khí + Bắc Đẩu Thất Tinh Phi Kiếm Trận)

> [!IMPORTANT]
> **Bản sao di động cho Cloud Agent (`docs/handoff/`):** Báo cáo tham vấn Võ Đang Bộ #3 đã đối chiếu trọn vẹn `109` timeline `gl_skill_single_*` + `45` thế kiếm `fight_single_*` + toàn bộ prefab `VFX_flying_sword* / VFX_ET_wp2001a* / bagua* / Stars*` gốc Cổ Long, kiểm tra tách biệt không đụng các hoạt ảnh đã khóa của **Võ Đang #1 (`Thái Cực Vô Chiêu`: `wp2001a`, `0B` `idle01`, `1A` `002`, `3D` `092`)** và **Thiếu Lâm #3 (`Nhiên Mộc Từ Bi Đao`: `054`, `100/101/015`, `012`, `093/094`)**.
>
> **Bản sắc Võ Đang Bộ #3 (*Chân Võ Thất Tiệt* — `docs/design/wuxia-reboot/17c-sect-02-vo-dang.md` Mục 4.2, Dòng 3):**
> - **Executor:** `PhapTuExecutor` — mở khóa trọn **10 Phản Ứng Ngũ Hành** (`RealtimeReactionAdapter`) theo thời gian thực.
> - **Ý tưởng cốt lõi User đã nhấn mạnh (*"Bạn nên giữ ý tưởng đó cho kiếm trận nhé"*):**
>   1. **Bát Quái 8 Quẻ Sáng Độc Lập (`Càn ☰ · Đoài ☱ · Ly ☲ · Chấn ☳ · Tốn ☴ · Khảm ☵ · Cấn ☶ · Khôn ☷`):** Đồ hình `bagua` gốc Cổ Long tách thành **8 cung độc lập** (`borderMaxAlpha = 0`, `NormalBlending`), thắp sáng từng quẻ riêng biệt theo cực **`Âm` (Thủy/Kim — Lam Ngân)** ↔ **`Dương` (Hỏa/Thổ — Hoàng Kim)** kèm **Cờ Ấn Phi Kiếm 3D (`ET_wp2001a` / `wp2005a`)** trấn cung.
>   2. **Phi Kiếm & Bắc Đẩu Thất Tinh Kiếm Trận:** Phóng kiếm khí / phi kiếm tầm trung kích phản ứng Ngũ Hành, lướt hạc lùi giữ khoảng cách để lại Ấn `Âm` nổ chậm, và giáng **7 đạo Cự Kiếm 3D nối qua Cờ Ấn theo chòm Bắc Đẩu Thất Tinh** (cộng hưởng sát thương tổ đội **Co-op 3 người**).

---

## 0. Gợi Ý Top Mẫu Kiếm Khí / Kiếm Trận Đạo Gia (`wp2002a..wp2029a`) & Thế Thủ (`0A`, `0C`)

> *Lưu ý tránh trùng:* **`wp2001a` (*Chân Võ Cổ Kiếm*)** và Thế thủ **`0B` (`fight_single_idle01`)** đã khóa cho **Võ Đang #1 (*Thái Cực Vô Chiêu*)**. Dưới đây là các mẫu kiếm Đạo Gia & Linh Kiếm chưa khóa đẹp nhất cho đường **Kiếm Khí – Kiếm Trận**:

### 0.1. Top 6 Mẫu Kiếm Đạo Gia / Linh Kiếm Chưa Khóa *(chọn tự do trong `wp2002a..wp2029a`)*
- **`wp2016a ★` (*Thương Lãng Linh Kiếm — Có Kiếm Tuệ Đạo Gia*):** `1.32m`, `20,400` tris *(decimate nhẹ về `~2,400` tris `<= 500 KB` khi đóng gói, giữ nguyên đôi tua vải)* — hộ thủ đồng vàng chạm mây kèm **đôi tua kiếm tuệ Đạo Gia** buông rủ ở chuôi, chuẩn phong thái Chân Nhân lập trận.
- **`wp2003a ★` (*Thanh Quang Nhu Kiếm*):** `1.19m`, `1,872` tris — **hộ thủ ngọc bích Đạo Gia + lưỡi đồng vàng Hành Thổ** khắc hoa văn cổ điển.
- **`wp2005a ★` (*Bắc Đẩu Hàn Ngọc Kiếm*):** `1.18m`, `692` tris — **hộ thủ song thoi phù chú rỗng tâm + lưỡi kết tinh hàn ngọc lam sáng**, tựa thanh **Phi Kiếm Chân Khí (`Âm`)** ngưng tụ.
- **`wp2007a ★` (*Thuần Dương Thanh Ngọc Kiếm*):** `1.16m`, `536` tris — hộ thủ liên hoa đồng, tâm lưỡi ánh ngọc lam viền đồng vàng cân bằng **Âm – Dương**.
- **`wp2026a` (*Tam Hoàn Bạch Ngọc Kiếm*):** `1.70m`, `3,134` tris — đại kiếm trắng bạc – vàng kim 3 vòng ngọc uy nghi nơi Tử Tiêu Cung.
- **`wp2011a` (*Thuần Dương Kiếm*):** `1.18m`, `2,420` tris — trường kiếm mảnh thanh thoát, hộ thủ hoa sen đồng.

### 0.2. Thế Thủ Kiếm Trận (`0A` vs `0C`) & Đỡ Kiếm Parry `[Q]`
- **`0A ★` — `fight_single_idle10` (*Kiếm Chỉ Đạo Gia Ngự Khí* · `Sword01` Chưa Khóa):** Nâng ngang kiếm trước ngực, tay trái bắt **Kiếm Chỉ** điểm dọc sống kiếm dẫn khí điều khiển Phi Kiếm & Cờ Ấn.
- **`0C ★` — `fight_single_idle19` + *Huyền Không Linh Kiếm* (*Tông Sư Ngự Kiếm Trận Thế* · `na0001/na0024` Chưa Khóa):** Đứng trầm tĩnh ung dung (thế kiếm của *Thẩm Lãng / Thẩm Thiên Quân* — chủ nhân chiêu `065`), kết hợp **3 thanh Linh Kiếm lơ lửng** sau vai sẵn sàng phóng Kiếm Khí & cắm Trận *(ngoài ra còn `0D = fight_single_idle14` của *Quách Tung Dương* chưa khóa)*.
- **Đỡ kiếm Parry `[Q]` chuẩn hạng `sword`:** `fight_single_block01` (`1.00s`).

---

## 1. Ô `[1]` Auto — **Thuần Dương Kiếm Khí** *(Phóng kiếm khí / phi kiếm tầm trung luân phiên Ấn Thủy/Kim `Âm` ↔ Hỏa/Thổ `Dương` kích 10 Phản Ứng Ngũ Hành)*

> *Tránh trùng:* Mã `gl_skill_single_002` đã khóa cho Auto Võ Đang #1. Cả `3` phương án dưới đây đều **100% chưa khóa**:

| Mã | Nguồn Gốc Cổ Long / Ngự Kiếm | Nhịp Phóng Kiếm Khí & Đảo Cực Âm ↔ Dương |
|---|---|---|
| **`1A ★`** | **Chuỗi 3 clip rời `Sword`: `099 → 014 → 098`** *(19 VFX · Chưa Khóa)* | **`099` (*Huy Kiếm* vàng `Dương` Hỏa/Thổ) → `014` (*Thanh Phong Kiếm Khí* lam băng `Âm` Thủy/Kim) → `098` (*Tiền Thích Phóng Kiếm Khí* xuyên thẳng)** — 3 nhịp tách rời cực nhạy cắt đòn ARPG, mỗi nhát vung phóng kèm 1 luồng kiếm khí tầm trung. |
| **`1B ★`** | `gl_skill_single_096` *(Liễu Nhứ Ngũ Trùng Kiếm Khí · 6 VFX · Chưa Khóa)* | `2.53s` (`anim 014`) · Vung kiếm phóng **5 lớp sóng Thái Cực – Kiếm Khí tầm trung (`Shockwave_Tai_Chi_w` + `daoguang_new_02_line_y_02 / w_02`)** bay thẳng xuyên mục tiêu, sẵn sắc **Trắng Bạc (`Âm`) + Cam Vàng (`Dương` Hỏa/Thổ)**. |
| **`1C ★`** | **Ngự Kiếm Trực Xạ (`gl_skill_single_066` `vfx_et_wp2001a_02` + Luân Phiên Phi Kiếm 3D)** | `1.67s` (`anim 066` Chưa Khóa) · Đạo gia điểm kiếm phóng trực tiếp **Phi Kiếm 3D (`vfx_et_wp2001a_02`)** tầm trung theo nhịp **Nhịp 1 Hàn Ngọc Lam (`Âm` Thủy/Kim) → Nhịp 2 Hoàng Kim (`Dương` Hỏa/Thổ) → Nhịp 3 Song Kiếm Giao Xuyên**, đồng bộ thắp sáng từng quẻ Bát Quái dưới chân! |

---

## 2. Ô `[2]` Tuyệt Kỹ `W` — **Bát Quái Ngự Khí** *(Cắm Cờ Ấn / Bàn Đồ Bát Quái trên sân 2.5D — Từng Quẻ Sáng Độc Lập làm chậm địch & cộng Kháng/Hồi Nội Lực cho đồng minh)*

| Mã | Nguồn Gốc Cổ Long / Thiết Kế Trận Pháp | Cơ Chế & Hiệu Ứng Bát Quái / Cờ Ấn |
|---|---|---|
| **`2A ★` *(Đề Xuất Đúng Ý Tưởng User)*** | **`bagua` Tiên Thiên 8 Cung Độc Lập + Cờ Ấn Phi Kiếm 3D (`ET_wp2001a` / `wp2005a`)** *(kết hợp động tác `022` *Định Ấn* hoặc `066` Chưa Khóa)* | Đồ hình **Bát Quái gốc Cổ Long (`borderMaxAlpha = 0`)** trải phẳng `0°` trên sân, tách thành **8 quẻ độc lập (`Càn ☰ · Tốn ☴ · Khảm ☵ · Cấn ☶ · Khôn ☷ · Chấn ☳ · Ly ☲ · Đoài ☱`)**. Bình thường ẩn mờ thanh tịnh; mỗi nhịp kích Ấn `Âm` (Lam Ngân) / `Dương` (Hoàng Kim) hoặc đồng đội bước vào cung sẽ **thắp sáng riêng từng quẻ (`1/8 → 8/8`)** kèm **Phi Kiếm 3D cắm lơ lửng làm Cờ Ấn**; đủ `8/8` nổ cộng hưởng Bát Quái Viên Mãn! |
| **`2B ★`** | `gl_skill_single_076` *(Phục Ma Âm–Dương Trận · 17 VFX · `anim 066`)* | `2.67s` · Trải **bàn đồ Âm–Dương (`Tai_Chi_ground_dissolve_pp`) + vòng khóa trấn trận (`Chain_Circle_bundle`)** dưới đất làm chậm địch & bắn tia kiếm khí ngọc bích *(kiểm tra không trùng nếu Võ Đang #1 chọn mẫu khác cho `W`)*. |
| **`2C`** | `gl_skill_single_054` *(Bát Quái Địa Trận Nguyên Bản · 10 VFX)* | `2.07s` · Phát sáng nguyên khối **`bagua_ground_pp`** + cầu hộ thể *(⚠ **Cờ cảnh báo:** động tác gầm `054` đã khóa cho chiêu `[4] R` của Thiếu Lâm #3 `Nhiên Mộc Từ Bi Đao` — khuyên chọn **`2A`** để lấy đúng đồ hình `bagua` tách 8 quẻ độc lập trên động tác Đạo Gia mới!)*. |
| **`2D ★`** | `gl_skill_single_056` *(Quảng Nạp Bách Xuyên Khí Trường · 20 VFX · `anim 008` Chưa Khóa)* | `2.03s` · Dựng vòng xoáy khí trường mềm mại (`Concentrated_water_plan_bu`, `wind_spin_bu`) trên mặt đất hồi Nội Lực & tăng Kháng cho đồng minh trong vùng trận. |

---

## 3. Ô `[3]` Khinh Công / Thân Pháp `E` — **Hạc Dực Phiêu Diêu** *(Lướt lùi giữ khoảng cách tác chiến tầm xa, để lại tàn ảnh Ấn `Âm` nổ chậm khi địch bám theo)*

> *Tránh trùng:* Mã `gl_skill_single_092` (*Lưu Vân `5.13m`*) đã khóa cho Võ Đang #1. Toàn bộ `4` ứng viên dưới đây đều **100% chưa khóa**, ghi rõ **độ cao đỉnh (`m`) & cự ly lùi/tiến (`m`)**:

| Mã | Timeline Gốc Cổ Long | Biên Độ Độ Cao / Cự Ly Lùi & Hiệu Ứng Ấn `Âm` / Phi Kiếm |
|---|---|---|
| **`3A ★`** | `gl_skill_single_068` *(Cấp Phong Lược Cảnh · 28 VFX · Chưa Khóa)* | `2.60s` · **Đạp không vọt lùi `-1.51m` & bay cao `3.71m`** kéo giãn cự ly cực chuẩn cho Pháp Tu / Kiếm Trận, ngay trên không trung **phóng Phi Kiếm 3D (`VFX_flying_sword`)** cắm nổ xuống vị trí cũ! |
| **`3B ★` *(Mới Khai Quật)*** | `gl_skill_single_031` *(Minh Nguyệt Lạc Bình Hồ · 34 VFX · Chưa Khóa)* | `2.60s` · **Đạp hạc lùi `-1.51m` & bay cao `3.71m`**, để lại ngay dưới mặt sân **Vòng Ấn Minh Nguyệt Hàn Băng (`concentrated_line_circle_light_loop_bu` — chuẩn 100% thiết kế Ấn `Âm` nổ chậm khi địch lao theo)**, `0` viền vuông! |
| **`3C ★`** | `gl_skill_single_028` *(Ngưng Phong Hạc Vũ · 35 VFX · Chưa Khóa)* | `3.83s` · **Đạp gió vọt thẳng lên trời `4.96m` (lùi `-0.65m`)** xoay thân như cánh hạc rồi đáp xuống bung lốc gió trắng & mảnh đá Hành Thổ. |
| **`3D ★`** | `gl_skill_single_070` *(Thanh Phong Thập Tam Thức · 13 VFX · Chưa Khóa)* | `2.33s` · Đạp nhẹ không trung **`1.68m`** (`ngang 0.66m / tiến 1.28m`, trả về `endZ = -0.02m`) lướt kiếm phong lục bích thanh thoát, gọn nhẹ. |

---

## 4. Ô `[4]` Ngộ Kỹ (Ultimate) `R` — **Bắc Đẩu Thất Tinh (`Chân Võ Thất Tiệt Kiếm Trận`)** *(Giáng `7` đạo kiếm khí nối qua các Cờ Ấn `Dương` — cộng hưởng tổ đội Co-op 3 người)*

| Mã | Timeline Gốc Cổ Long / Đại Trận 3D | Hiệu Ứng Bắc Đẩu Thất Tinh & Đại Kiếm Trận 3D |
|---|---|---|
| **`4A ★`** | `gl_skill_single_072` *(Tung Dương Đại Kiếm Trận · 29 VFX · `anim 029` Chưa Khóa)* | `2.73s` · **Giáng Cột Đại Kiếm 3D Vàng–Trắng khổng lồ cắm thẳng xuống đất (`VFX_ET_wp2001a_03`) kèm mưa `7–8` thanh Phi Kiếm 3D (`VFX_ET_wp2001a_04_y / 04_w`)** & vết nứt đất Hành Thổ (`ground_crack_06_b_y`)! |
| **`4B ★`** | `gl_skill_single_065` *(Lãng Hồi Lục Kiếm Đội Hình · 33 VFX · `anim 065` Chưa Khóa)* | `2.67s` · **6 nhịp điều phối đội hình Phi Kiếm 3D (`VFX_ET_electric_wp2001a` + `VFX_ET_wp2001a`)** lao đồng loạt thành trận liệt xuyên thủng mục tiêu kèm vòng khí Lưỡng Nghi. |
| **`4C`** | `gl_skill_single_097` *(Luân Phi Kiếm Hoàng Kim · 32 VFX)* | `3.73s` · Xoay **vòng cung Phi Kiếm 3D Vàng Kim (`VFX_flying_sword_02_y`)** + nứt đất vàng *(⚠ **Cờ cảnh báo:** động tác thân `gl_skill_single_012` trùng nhịp Phách Tuyết của Thiếu Lâm #3 — nếu thích VFX `VFX_flying_sword_02_y` có thể gắn lên động tác `065` hoặc `029` chưa khóa!)*. |
| **`4D ★` *(Đề Xuất Bắc Đẩu 7 Sao + Bát Quái)*** | **Bắc Đẩu Thất Tinh Liên Hoàn Kiếm Trận (`ET_wp2001a` ×7 Sao `Thiên Xu → Dao Quang` + Bát Quái 8 Quẻ Viên Mãn)** *(kết hợp động tác `029`/`065` hoặc `035` *Vô Song Kiếm Khí* `4.07s` Chưa Khóa)* | Toàn bộ **8 quẻ Bát Quái rực sáng**, nối **7 ngôi sao chòm Bắc Đẩu (`Thiên Xu · Thiên Tuyền · Thiên Cơ · Thiên Quyền · Ngọc Hành · Khai Dương · Dao Quang`)** bằng tia linh quang qua các Cờ Ấn, **giáng `7` thanh Cự Kiếm 3D cắm theo đúng hình cái đấu 7 sao** rồi hội tụ chùm kiếm quang kết liễu mục tiêu (cộng hưởng sát thương cho từng đồng đội Co-op 3 người đứng trong trận)! |

---

## 5. Bonus — Phản Đòn Kết Liễu Parry `[Q]` *(Single-Target Sword Finisher dùng chung hạng `sword`)*

| Mã | Timeline Gốc Cổ Long | Nhịp Phản Đòn Kết Liễu (`Xử Quyết!`) |
|---|---|---|
| **`PE-A ★`** | `gl_skill_single_020` *(Khoái Kiếm Đoạt Mệnh · 13 VFX · Chưa Khóa)* | `1.57s` · Lướt bộ đâm ngang 1 nhát bùng tia kiếm khí trắng bạc cực sắc. |
| **`PE-B ★`** | `gl_skill_single_026` *(Khai Quang Phá Nguyên · 16 VFX · Chưa Khóa)* | `2.07s` · Xoay **vòng kép kiếm khí trắng–bạc tròn trịa** cắt vỡ không gian. |

---

## 6. Bổ Sung Theo Yêu Cầu User — 15 Hoạt Ảnh **`Kiếm Chỉ` & `Bắt Quyết Cast Phép`** 1:1 Unity (`06_wuxia_ready_library` — Không Cầm Kiếm Chém Tay)

> *Khi vào game WS3D, kiếm chủ + đàn Linh Kiếm 3D đeo sau lưng / bay lơ lửng quanh vai Hero, còn xương nhân vật chạy 100% các hoạt ảnh `Kiếm Chỉ / Bắt Quyết Cast Phép` dưới đây:*

### 6.1. Nhóm `Kiếm Chỉ Điểm Phóng` (`KC-1` .. `KC-9`)
- **`KC-1 ★`** — `halac/wp0_unarmed/skill_wp0c008` (*Đoàn Gia Chỉ Quyết — Lăng Không Lục Kiếm Chỉ*, `5.07s`): Lơ lửng bắt **Kiếm Chỉ** điểm liên tiếp `6` nhát phóng `6` đạo Kiếm Khí xuyên mục tiêu.
- **`KC-2 ★`** — `halac/wp0_unarmed/skill_wp0a022` (*Đoàn Gia Chỉ Quyết — Tiệt Mạch Chỉ*, `3.31s`): Kết ấn bên hông rồi chỉ thẳng `2` ngón **Kiếm Chỉ** bắn `1` luồng khí gọn sắc *(ứng viên số 1 cho Ô `[1]` Auto)*.
- **`KC-3 ★`** — `halac/wp0_unarmed/skill_wp0a057` (*Triêu Dương Đan Phượng Chỉ*, `3.58s`): Tụ tinh quang đầu ngón tay rồi duỗi thẳng cánh tay điểm luồng chỉ khí uốn lượn.
- **`KC-4 ★`** — `halac/wp0_unarmed/skill_wp0a058` (*Dương Quan Tam Điệp Chỉ*, `3.94s`): Đứng xa điểm **Kiếm Chỉ** `3` nhịp liên tiếp (`Tam Điệp`).
- **`KC-5 ★`** — `colong/empty/gl_skill_empty_094` (*Ngự Khí Khai Môn*, `3.48s`): Tay không mở cổng khí tròn trước ngực rồi chỉ tay phóng phi kiếm/phi nhận lao vút ra.
- **`KC-6 ★`** — `colong/empty/gl_skill_empty_063` (*Ngự Khí Tuần Hoàn*, `4.67s`): Tay không tụ hào quang vàng rồi vẫy/chỉ tay điều khiển quỹ đạo phi khí bay vòng cung.
- **`KC-7 ★`** — `colong/empty/gl_skill_empty_075` (*Linh Tê Nhất Chỉ*, `3.33s`): Song chỉ vẽ vòng kim quang rồi điểm tay trút mưa kiếm quang.
- **`KC-8`** — `colong/empty/gl_skill_empty_098` (*Điểm Chỉ Ngự Linh*, `2.00s`): Lùi nhẹ giữ cự ly Pháp Sư rồi chỉ thẳng tay kích nổ chấn quang.
- **`KC-9 ★`** — `halac/wp1_sword_blade/skill_wp1a043` (*Thái Bạch Phi Kiếm*, `4.28s`): Thanh kiếm tự rời khỏi tay bay lượn, nhân vật đứng tại chỗ bắt **Kiếm Chỉ** điều khiển kiếm chém xuyên địch.

### 6.2. Nhóm `Bắt Quyết Cast Phép & Khai Trận` (`CAST-1` .. `CAST-6`)
- **`CAST-1 ★`** — `halac/ml_combat/ml_cast004` (*Kim Châm Độ Kiếp*, `1.98s`): Tay trái kết ấn, tay phải chỉ thẳng về mục tiêu giáng cột sáng vàng từ trời xuống *(cực gọn cho `W` cắm Trận Kiếm)*.
- **`CAST-2 ★`** — `halac/ml_combat/ml_cast001` (*Thiên Kim Quyết*, `2.19s`): Bắt pháp quyết trước ngực rồi chỉ tay tung chùm sao vàng nổ tại vị trí địch.
- **`CAST-3 ★`** — `halac/ml_combat/ml_cast003` (*Hồi Khí Sinh Mạch*, `2.45s`): Mở vòng pháp trận lam ngọc dưới chân + bắt ấn Đạo gia chỉ tay.
- **`CAST-4 ★`** — `colong/empty/gl_skill_empty_090` (*Bắt Quyết Triệu Thất Tinh*, `1.47s`): Hai tay kết ấn triệu hồi đúng `7` điểm tinh quang xoay quanh người rồi chỉ tay thu phát *(chuẩn Bắc Đẩu 7 Sao)*.
- **`CAST-5 ★`** — `colong/stance_misc/fight_curea_001` (*Đạo Gia Kết Ấn Triệu Pháp*, `2.13s`): Thuần đứng bắt Pháp Quyết hai tay trước ngực mở vầng hào quang tròn sau lưng (`0` đòn đánh tay chân).
- **`CAST-6 ★`** — `colong/empty/gl_skill_empty_111` (*Lăng Không Đại Pháp Trận*, `6.80s`): Bay lơ lửng khỏi mặt đất như Chân Nhân / Pháp Sư tụ pháp lực giáng đại trận toàn sân *(hợp Ô `[4]` `R`)*.

---

## 7. Trạng Thái Chốt Chính Thức Võ Đang #3 (`Chân Võ Thất Tiệt`)

- **Ô `[1]` Auto (`ĐÃ CHỐT` — `KC-1` `halac/wp0_unarmed/skill_wp0c008` *Lăng Không Lục Kiếm Chỉ*):**
  - Chỉ lấy nguyên hoạt ảnh xương (bỏ VFX chém gốc), **bắt đầu mượt từ Combat Stance (`maxRotDiff <= 0.05°`) $\rightarrow$ nối tuần tự từ `1` đến `6` nhịp `"Chỉ"` (`f18, f26, f32, f43, f54, f59` @ 16fps) tùy theo lượng Nội Lực (`MP`) $\rightarrow$ thu thế trả mượt 100% về Combat Stance**.
  - `1..6` thanh Linh Kiếm 3D hiện lơ lửng sau lưng Hero; **đúng tới từng frame `"Chỉ"` (`contactFrame`)** từng thanh kiếm mới vút bay về phía mục tiêu!
- **Ô `[2]` Tuyệt Kỹ `W` (`ĐÃ CHỐT` — `KC-6` `colong/empty/gl_skill_empty_063` · `clip gl_skill_empty_007a+007b+007c`):**
  - Bỏ hoàn toàn vòng ném gốc; Hero **tay không xoay người tụ khí**, ngay khi xoay xong (`007c`) thì **đàn Linh Kiếm 3D phóng vút thẳng lên trời rồi lao cắm sầm xuống vùng mục tiêu**!
- **Ô `[3]` Khinh Công `E` (`ĐÃ CHỐT` — `QG-6` `colong/move/battlelongmove_empty01` *Đạp Hạc Trích Tinh*):**
  - Nhân vật bật không **lùi về phía sau một khoảng cách** (giữ cự ly tác chiến cho Kiếm Trận), tay không cầm kiếm (kiếm lơ lửng sau lưng).
  - **VFX bổ sung:** Khi mũi chân **đạp nhẹ vào hư không** nở vòng gợn sóng khí trắng–ngọc (`air-step ripple`, `borderMaxAlpha == 0`, `NormalBlending`) dưới bàn chân kèm dải mây thanh thoát lướt theo thân.
- **Ô `[4]` Ngộ Kỹ `R` (`ĐÃ CHỐT` — `R-1` *Passive Chân Võ Bát Quái Tượng → Bắc Đẩu Đại Kiếm Giáng Trần*):**
  - Nội tại đồ hình **Bát Quái 8 Quẻ Độc Lập (`Càn ☰ · Đoài ☱ · Ly ☲ · Chấn ☳ · Tốn ☴ · Khảm ☵ · Cấn ☶ · Khôn ☷`)**; mỗi đạo Phi Kiếm bắn ra từ `[1]` & `[2] W` thắp sáng lần lượt từng Quẻ (`1/8 → 8/8`).
  - Khi sáng đủ **`8/8` Quẻ (`Bát Quái Viên Mãn` — Phương án `R-1`)**: 8 Quẻ rực sáng hợp nhất, triệu hồi **Cột Đại Kiếm 3D khổng lồ (`gl_skill_single_072` `VFX_ET_wp2001a_03`)** giáng thẳng từ trời cắm xuống mục tiêu gây nổ diện rộng + **hồi ngay một lượng lớn Nội Lực (`MP`)** để nuôi trực tiếp chuỗi bắn `6` Kiếm của Ô `[1]` Auto!
