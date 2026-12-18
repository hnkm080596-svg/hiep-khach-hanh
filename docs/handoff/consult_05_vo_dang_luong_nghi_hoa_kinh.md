# Tham Vấn Chọn Chiêu v2 — Võ Đang Phái Bộ #2: **`Lưỡng Nghi Hóa Kình`** (`wudang_luong_nghi_hoa_kinh` · Quyền Chưởng `fist` · Thuần Phản Kích Thái Cực & Bát Quái Lục Thập Tứ Chưởng)

> [!IMPORTANT]
> **Bản Thiết Kế Đã Khóa Cơ Chế Gameplay & Nâng Cấp Thị Giác v2 (`docs/handoff/`):**
> - **Bối cảnh & Góc máy Studio v2:** Sân gạch đá xanh Võ Đang nắng ấm (`#353b44` khảm chỉ đồng Bát Quái, xóa bỏ hoàn toàn nền tối đen v1), khung hình **cận trung cảnh sắc nét** (`camPos [3.25, 2.24, -2.22]`, `fov = 39`) cho Ô `[1] · [2] · [3]` và **góc chiến thuật `38°` toàn cảnh trận đồ Bát Quái `3.65m`** (`camPos [4.15, 4.08, -2.92]`, `fov = 43`) cho Ô `[4] R`.
> - **Kiểm định kỹ thuật:** `100%` hoạt ảnh xương thật Cổ Long từ `bundles/animation` (`0%` trùng lặp với Thiếu Lâm #1 *La Hán Bàn Nhược Công*), `29/29` texture VFX kiểm định nghiêm ngặt **`borderMaxAlpha == 0`** (`0` viền vuông), `12/12` preview **24-bit TrueColor Animated WebP `16 FPS` + 24-bit Peak PNG**.

---

## 0. Tóm Tắt Cơ Chế 4 Ô Kỹ Năng Đã Khóa (`wudang_luong_nghi_hoa_kinh`)

| Ô Kỹ Năng | Vai Trò & Cơ Chế Cốt Lõi | Chỉ Số Cộng Hưởng (Scaling) |
|---|---|---|
| **`[1]` Auto *(Không Đánh Thường)*** | **Thuần Đỡ Đòn Kéo Dài → Phản Kích Tức Thì:** Không có đòn đánh thường mặc định; mở rộng cửa sổ Parry Đạo Gia:<br>• **Parry thường thành công** → phản kích ngay bằng **`Thái Cực Quyền`** (`P1` / `P2` / `P3`).<br>• **Perfect Parry thành công** → phản kích ngay bằng đại chiêu **`Lãm Tước Vĩ`** (`PP1` / `PP2` / `PP3`). | Sát thương cộng thêm theo **`HP Hiện Tại` (`Current HP`)** |
| **`[2]` Tuyệt Kỹ `W`** | **Khiêu Khích (`Taunt`) + Giáp `MP` + Nội Tại `DoT AoE`:**<br>• **Kích hoạt:** Khiêu khích kẻ địch xung quanh buộc lao vào tấn công Hero *(nuôi trực tiếp chuỗi phản kích Ô `[1]`!)* + dựng hộ thể giảm sát thương nhận vào.<br>• **Nội tại:** Vòng khí Lưỡng Nghi Hành Thổ liên tục thiêu đốt / bào mòn `DoT AoE` quanh thân. | Giảm sát thương nhận vào theo **`MP Hiện Tại` (`Current MP`)** |
| **`[3]` Nội Tại `E` *(Bị Động)*** | **Ấn Phản Kích Âm / Dương & Nổ `Âm Dương Đồng Hiện` (`☯`):**<br>• Mỗi đòn phản kích hồi phục Sinh/Nội lực và khắc ngẫu nhiên 1 ấn lên mục tiêu: **Ấn `Âm`** → hồi **`MP`**; **Ấn `Dương`** → hồi **`HP`**.<br>• Khi **cả hai ấn `Âm` & `Dương` cùng tồn tại (`Âm Dương Đồng Hiện`)**: hai ấn xoáy hợp nhất thành đồ hình **`☯` Thái Cực** và phát nổ sát thương lớn! | Sát thương nổ `☯` theo **`Max HP + Max MP`** |
| **`[4]` Ngộ Kỹ `R` *(Ultimate)*** | **`Bát Quái Lục Thập Tứ Chưởng` *(Mimic Bạch Nhãn Neji — Naruto)*:**<br>• Khóa cứng **1 mục tiêu**, bung sáng **đồ hình Bát Quái 8 Quẻ (`3.65m` + tâm `☯`)** ngay dưới chân địch.<br>• Hero vào trạng thái **bất khả điều khiển (`uncontrollable`)**, **thoắt ẩn thoắt hiện (`blink`) qua đủ `8` cung Bát Quái (`1 → 2 → 3 → 4 → 5 → 6 → 7 → 8`)**, mỗi trạm tung **`X` chưởng/quyền siêu tốc** (`X` tăng theo `Max HP + Max MP`, ví dụ `2 → 4 → 8` đòn/trạm = `16..64` chưởng!), và **MỖI ĐÒN ĐÁNH đều kích hoạt Nội Tại `[3]` `E`** *(dồn dập đóng ấn Âm/Dương, hút đầy cây HP/MP và kích nổ liên hoàn `☯`!)*. | Số đòn mỗi trạm `X` & sát thương nổ ấn theo **`Max HP + Max MP`** |

---

## 1. Tab 1 — Ô `[1]`: Danh Mục 11 Chiêu Phản Kích (`反擊`) & Đỡ Đòn Gốc 100% Nguyên Bản Cổ Long (`ORIG-1` – `ORIG-11`)

### 1.0. Bảng 11 Chiêu Phản Kích & Đỡ Đòn Tay Không Nguyên Bản (`skillitem.txt` + `bundles/animation` — `0` Tự Sáng Tác)

| Mã Gốc | `TimelineAsset` / Clip Gốc | Tên & Mô Tả Gốc (`skillitem.txt`) | Thời Lượng & VFX Nguyên Bản |
|---|---|---|---|
| **`ORIG-1 ★`** | `gl_skill_empty_134` | **`FightCounter` — *Câu Quyền* (`鉤拳 · 拳法用EEE`)** | `1.17s` · Phản kích mặc định hệ Quyền (`wind_daoguang_w_03_pale_02`, `hit_flashes_B_w`, `hit_orange_w_02`) |
| **`ORIG-2 ★`** | `gl_skill_empty_036` | **`na0027_s01` — *Phượng Lai Đề* (`鳳來啼 · 反擊時，傷害+30%`)** | `1.10s` · Lướt phản kích 1 nhịp tốc độ cao (`Hit_Noise02_y`, `hit_orange_w_02`, `Hit_orange_y0`) |
| **`ORIG-3 ★`** | `gl_skill_empty_037` | **`na0027_s02` — *Phượng Quy Minh* (`鳳歸鳴 · 單體，反擊提升02`)** | `1.67s` · Phản kích 2 nhịp chấn sóng vàng (`Shockwave_glowstripes_y`, `Hit_orange_yr`, `feather_y`) |
| **`ORIG-4 ★`** | `gl_skill_empty_040` | **`na0027_s05` — *Phượng Vũ Cửu Thiên* (`鳳舞九天 · 反擊時附加嘲諷`)** | `3.27s` · Liên hoàn cước/chưởng phản kích kèm Khiêu Khích (`VFX_whip_02_y`, `daoguang_n_02_y_L/R`) |
| **`ORIG-5 ★`** | `gl_skill_empty_075` | **`na0027_s06` — *Linh Tê Nhất Chỉ* (`靈犀一指 · 反擊傷害+50%，回復10%氣血`)** | `3.33s` · Tuyệt kỹ phản kích hồi 10% HP/MP (`Concentrated_lineball_y`, `daoguang_combo_y_04`) |
| **`ORIG-6 ★`** | `gl_skill_buff_014` (`empty_011`) | **`na0058_s0003` — *Di Hoa Tiếp Ngọc* (`移花接玉 · 受擊時300%傷害分攤`)** | `2.40s` · Thế Vân Thủ mượn lực phản thương (`wind_bu`, `CenterGlow_pink_03`, `ShieldCollision_w`) |
| **`ORIG-7`** | `gl_skill_empty_038` | **`na0027_s03` — *Phượng Dẫn Cửu Sồ* (`鳳引九雛 · 守株待兔。嘲諷目標`)** | `3.00s` · Lập thế Khiêu Khích chờ phản kích (`Concentrated_shockwave_circle_y`, `feather_y_01_2`) |
| **`ORIG-8`** | `gl_skill_empty_039` | **`gl_skill_empty_039` — *Thiên Lạc Kim Bằng* (`天落金鵬 · 跳躍獲得反擊`)** | `2.93s` · Nhảy giáng kích mở trạng thái Phản Kích (`DistortExplosionWave_02`, `SlamWave_line_w_02`) |
| **`ORIG-9`** | `gl_skill_empty_017` | **`Fight_s0000e` — *Vô Tâm Động Thủ* (`無心動手 · 冷大用(反擊)`)** | `3.07s` · Quyền phản kích 2 nhịp cận chiến (`Hit_orange_y`, `rock_s_01`, `block_smoke_2`) |
| **`ORIG-10`** | `gl_skill_empty_104` | **`ng0051_s0003` — *Xà Vẫn* (`蛇吻 · 反擊用，單體1格`)** | `2.27s` · Đòn đánh trả tầm gần tốc độ cao (`hit_orange_bu_02`, `Hit_poison_liquid_pp_02`) |
| **`ORIG-11 ★`** | `m_empty_block00` + `fight_empty_blockA1_R1` | **2 Thế Đỡ Đòn Tay Không Gốc (`bundles/animation`)** | `2.25s` · Song chưởng giá đỡ trực diện & Vân Thủ nghiêng người gạt đòn (`block_smoke_2`) |

*(Dưới đây là 6 phương án tổ hợp `P1–P3` / `PP1–PP3` từ bản tham vấn v2 trước đó để tiện đối chiếu)*

### 1.1. Nhánh **Parry Thường** → Phản Kích **`Thái Cực Quyền`** *(Chọn 1 mã: `P1` / `P2` / `P3`)*

| Mã | Nguồn Hoạt Ảnh Cổ Long | Nhịp Đỡ → Phản Kích & Thị Giác Chiêu Thức |
|---|---|---|
| **`P1 ★`** | `fight_empty_blocka1_r1` → `gl_skill_empty_129` *(Thôi Thủ Thái Cực · clip `empty_056`)* | `2.35s` (`38f @ 16fps`) · Gạt lệch mũi công bằng Vân Thủ rồi hai tay xoay tụ **cầu chân khí ngọc bích – bạch kim**, đẩy thẳng vòng xoáy **`☯` Thái Cực** chấn lùi mục tiêu. |
| **`P2 ★`** | `m_empty_block00` → `gl_skill_empty_114` *(Đại Thủ Ấn Nội Gia · clip `empty_107`)* | `2.30s` (`37f @ 16fps`) · Song chưởng hộ tâm đỡ trực diện rồi trầm tấn phóng **Đại Thủ Ấn vàng ngọc bán trong suốt (`1.65m`)** kèm sóng xung kích nội gia đập thẳng vào ngực địch. |
| **`P3 ★`** | `fight_empty_blocka1_r1` → `gl_skill_empty_036` *(Tiệt Mạch Phản Chưởng — clip phản kích gốc Cổ Long `反击伤害+30%`)* | `2.00s` (`32f @ 16fps`) · Gạt đòn rồi lách bước áp sát chớp nhoáng tung **3 nhịp chưởng cắt mạch cự ly gần** siêu gọn, nhịp trả đòn nhanh và đanh nhất cho ARPG. |

### 1.2. Nhánh **Perfect Parry** → Đại Phản Kích **`Lãm Tước Vĩ`** *(Chọn 1 mã: `PP1` / `PP2` / `PP3`)*

| Mã | Nguồn Hoạt Ảnh Cổ Long | Nhịp Tuyệt Đỡ → Đại Phản Kích `Lãm Tước Vĩ` |
|---|---|---|
| **`PP1 ★`** | `fight_empty_blocka1_r1` → `gl_skill_empty_127` *(Vân Thủ Tước Vĩ / Triều Vân Tịch Hạc)* | `2.60s` (`42f @ 16fps`) · Bùng hào quang Tuyệt Đỡ vàng–ngọc → mở **vòng xoáy Vân Thủ Thái Cực `2.25m`** cuốn trọn kình lực địch rồi quét **sóng quạt đại chưởng** hất văng mục tiêu. |
| **`PP2 ★`** | `m_empty_block00` → `gl_skill_empty_075` *(Linh Tê Phản Kích — tuyệt kỹ phản kích Lục Tiểu Phụng `反击伤害+50%`)* | `2.65s` (`42f @ 16fps`) · Tuyệt Đỡ kim quang → liên hoàn **5 luồng chỉ/chưởng khí hoàng kim – thanh ngọc** bắn xuyên liên tiếp qua huyệt đạo mục tiêu. |
| **`PP3 ★`** | `fight_empty_blocka1_r1` → `gl_skill_empty_011` *(Di Hoa Tiếp Ngọc Lưỡng Nghi)* | `2.60s` (`42f @ 16fps`) · Tuyệt Đỡ → song chưởng dựng đứng **bánh xe Song Ngư Âm Dương `1.68m`** xoay tít ngay giữa Hero và địch, nén tụ rồi kích nổ chấn địa! |

---

## 2. Tab 2 — Ô `[2]` `W`: Khiêu Khích (`Taunt`) + Giáp Hộ Thể `MP` + Nội Tại `DoT AoE` (`W1` vs `W2`)

| Mã | Nguồn Hoạt Ảnh Cổ Long | Hiệu Ứng Khiêu Khích + Giáp Lam Ngọc `MP` + Vòng Đốt `DoT AoE` |
|---|---|---|
| **`W1 ★`** | `gl_skill_buff_002` *(Khấu Môn Khiêu Khích — chuẩn gốc Cổ Long `嘲讽周身`)* | `2.40s` (`38f @ 16fps`) · Hành lễ khiêu khích Đạo Gia phóng **sóng Khiêu Khích đỏ–kim + ấn `!` trên đầu quái xung quanh** ép chúng lao vào đánh lớp **Giáp Lam Ngọc `MP`**, trong khi vòng **Bát Quái Hành Thổ `2.95m`** dưới chân liên tục đốt máu `DoT`! |
| **`W2 ★`** | `gl_skill_empty_095` / `038` *(Thái Cực Hấp Tinh Trận — gốc Cổ Long `赋予周身嘲讽`)* | `2.50s` (`40f @ 16fps`) · Mở tấn Thái Cực tạo **lốc xoáy hút hướng tâm vàng–cam** kéo nhẹ và gắn ấn Khiêu Khích `!` lên toàn bộ quái cận kề, kết hợp **Giáp Hộ Thể `MP`** hấp thụ đòn đánh và trường khí `DoT AoE` bào mòn liên tục. |

---

## 3. Tab 3 — Ô `[3]` `E` *(Bị Động)*: Ấn `Âm` (`+MP`) / Ấn `Dương` (`+HP`) → Nổ `Âm Dương Đồng Hiện` (`☯`) (`E1` vs `E2`)

| Mã | Phong Cách Ấn & Vụ Nổ `☯` | Diễn Biến Thị Giác Khi Chuỗi Phản Kích Đóng Ấn & Kích Nổ (`Max HP + Max MP`) |
|---|---|---|
| **`E1 ★`** | **Song Ngư Hộ Tâm Ấn *(Ấn Ngực Địch)*** | `2.75s` (`44f @ 16fps`) · Phản kích #1 đóng **Ấn Cá Âm Đen–Lam** lên ngực địch *(suối nội lực xanh lam bay về hồi `MP` cho Hero)* → Phản kích #2 đóng **Ấn Cá Dương Trắng–Kim** *(suối sinh mệnh lục–kim bay về hồi `HP`)* → **Hai cá Âm Dương xoáy khít thành `☯` ngay trước ngực địch và bùng nổ cột khí Lưỡng Nghi!** |
| **`E2 ★`** | **Lưỡng Nghi Địa Phù Ấn *(Ấn Bán Nguyệt Dưới Chân)*** | `2.75s` (`44f @ 16fps`) · Phản kích #1 thắp **Bán Nguyệt Âm (`☾` lam thẫm)** bên trái chân địch *(hồi `MP`)* → Phản kích #2 thắp **Bán Nguyệt Dương (`☽` hoàng kim)** bên phải chân địch *(hồi `HP`)* → **Hai nửa bán nguyệt sập mạnh vào nhau khóa thành đại trận `☯` `2.35m` và nổ tung hố chấn địa!** |

---

## 4. Tab 4 — Ô `[4]` `R`: **`Bát Quái Lục Thập Tứ Chưởng`** *(Mimic Bạch Nhãn Neji Naruto — `R1` vs `R2`)*

*(Khóa cứng mục tiêu giữa trận đồ Bát Quái 8 Quẻ `3.65m`; Hero bất khả điều khiển, thoắt ẩn thoắt hiện liên hoàn qua đủ `8` cung `Khôn → Chấn → Ly → Đoài → Càn → Tốn → Khảm → Cấn`, mỗi cung sáng rực khi đặt chân tới và tung `X` chưởng/quyền liên hoàn kích nổ Nội Tại `[3]` `E`!)*

| Mã | Nguồn Hoạt Ảnh & Phong Cách Quyền | Nhịp Blink 8 Cung Bát Quái & Chuỗi Kích Nổ Ấn `E` |
|---|---|---|
| **`R1 ★`** | **Bát Quái Điểm Mạch Thần Chưởng *(Chuẩn Nhu Quyền Bạch Nhãn Neji)*** · `gl_skill_empty_067` + `075` + chung thức song chưởng `107` | `3.50s` (`56f @ 16fps` · đủ `8` trạm × `5f/trạm` + chung thức) · Khai thế Bạch Nhãn Đạo Gia mở Bát Quái khóa mục tiêu → **tan thành sương khí thanh–kim thoắt ẩn thoắt hiện qua đủ 8 cung**, mỗi cung phóng **chùm tia chưởng chỉ điểm huyệt sắc lẹm** xuyên kinh mạch, hút dòng `HP`/`MP` liên thanh và kết bằng đại song chưởng bạo nổ cột `☯`! |
| **`R2 ★`** | **Bát Quái Bách Bộ Thần Quyền *(Quyền Ảnh Đa Tý Cuồng Bạo)*** · `gl_skill_empty_099` (*Đa Tý Tiên Viên* `empty_024`) + `092ab/ac/ad` (*Phân Ảnh*) | `3.50s` (`56f @ 16fps` · đủ `8` trạm × `5f/trạm` + chung thức) · Blink không thể cản phá qua 8 quẻ Bát Quái; tại mỗi cung tách thêm **phân ảnh tàn ảnh Âm–Dương hai bên vai** nện mưa **Đại Thủ Ấn & sóng quyền dồn dập**, kích nổ chuỗi `☯` liên hoàn rồi hợp nhất giáng đòn chung cuộc chấn nát trận đồ! |

---

## 5. Trạng Thái Chốt Chính Thức Từ `06_wuxia_ready_library` (Unity 1:1)

- **Ô `[1]` Thế Đỡ Quyền Kéo Dài (`Parry`):** **`ĐÃ CHỐT` — `m_empty_block00`** *(Song Chưởng Hộ Tâm — cộng thêm sát thương phản kích theo `Current HP`)*
- **Ô `[1]` Parry Thường → *Thái Cực Quyền*:** **`ĐÃ CHỐT` — `HL-Q5` `halac/wp0_unarmed/skill_wp0a007`** *(`Cửu Cung Bát Quái · Du Long Chưởng` — `八卦遊龍掌`, `3.38s`)*
- **Ô `[1]` Perfect Parry → *Lãm Tước Vĩ*:** **`ĐÃ CHỐT` — `HL-Q6` `halac/wp0_unarmed/skill_wp0a008`** *(`Cửu Cung Bát Quái · Du Thân Chưởng` — `八卦遊身掌`, `3.16s`)*
- **Ô `[2]` `W` Khiêu Khích (`Taunt`) + Giáp `Current MP` + Passive `DoT AoE`:** **`ĐÃ CHỐT` — `ORIG-6A` `colong/buff/gl_skill_buff_014`** *(`Di Hoa Tiếp Ngọc — Hoa Vô Khuyết`, `clip gl_skill_empty_011`, `2.40s`)*
- **Ô `[3]` `E` *(Bị Động)*:** Phản kích hồi `HP`/`MP` + khắc ngẫu nhiên Ấn `Âm` (`+MP`) / Ấn `Dương` (`+HP`) → đủ cặp kích **`Âm Dương Đồng Hiện` (`☯`)** nổ sát thương theo `Max HP + Max MP`.
- **Ô `[4]` `R` *Bát Quái Lục Thập Tứ Chưởng*:** **`ĐÃ CHỐT` — `CL-R2` `colong/empty/gl_skill_empty_099`** *(`Đa Tý Quyền / Bách Bộ Thần Quyền`)* **đánh lần lượt trên 8 quẻ vị trí của đồ hình Bát Quái** (khóa 1 mục tiêu, bất khả điều khiển, số quyền theo `Max HP + Max MP`, mỗi đòn kích `E`)!
