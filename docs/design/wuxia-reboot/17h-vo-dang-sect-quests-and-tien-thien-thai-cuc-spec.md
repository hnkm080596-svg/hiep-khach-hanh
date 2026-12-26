# Phụ Lục 17H — Đặc Tả 23 Nhiệm Vụ Võ Đang Phái (Chuẩn 6 Tầng Rule A13) & Đại Chuỗi Bí Tịch Độc Bản `Tiên Thiên Thái Cực Điển` (`v3.8`)

* **Phiên bản:** `v3.8` (`2026-12-26`) — Đặc tả triển khai chính thức Môn Phái #2 **Võ Đang Phái (`vo_dang`)** theo Khung Mẫu Chung **6 Tầng Rule A13** (`17g`), gồm **`23` Nhiệm Vụ Võ Đang (`SQ-VD-01 .. SQ-VD-19D`)** + Tâm Pháp `T5` Độc Bản **`Tiên Thiên Thái Cực Điển` (`vo_dang_tien_thien_thai_cuc_dien`)**.
* **Tài liệu liên quan:** `05-cultivation-realms-heart-methods.md`, `08a-jianghu1-xinfa-skills-complete-port.md`, `17c-sect-02-vo-dang.md`, `17g-sect-quest-framework-and-thieu-lam-spec.md`, `20b-ngu-dai-khai-thac-va-chat-cay-world-spec.md`.
* **Phạm vi mã nguồn mục tiêu:**
  * Tâm Pháp & Runtime Chiến Đấu `V3.4`: `src/data/xinfa/portedXinfaDataset.json`, `src/data/xinfa/xinfaCatalogV3.ts`, `src/core/combat/XinfaTienThienPassiveHelperV34.ts`, `src/core/combat/XinfaPassiveRuntimeV34.ts`, `src/core/combat/HeartMethodAuraStateV34.ts`, `src/game/ws3d/ws3dHeartMethodAuraExtraSpecs.ts`, `src/game/ws3d/ws3dHeartMethodGroundSeal.ts`, `src/ui/wuxiaChrome.ts`.
  * Module Võ Đang (cô lập 100% theo Rule A13): `src/core/sect/modules/vo_dang/voDangModule.ts`, `src/core/sect/modules/vo_dang/voDangQuests.ts`, `src/core/sect/modules/vo_dang/voDangManualQuests.ts`.
  * Bản đồ, Hội thoại & Giao diện: `src/data/maps/voDangZoneManifest.ts`, `src/data/npcs/npcDedicatedProfiles.ts`, `src/data/npcs/npcVoDangDedicatedProfiles.ts`, `src/core/quest/SectQuestEvaluator.ts`, `src/locales/vi.json`, `src/locales/en.json`.

## Phần I — Tâm Pháp `T5` Độc Bản: `Tiên Thiên Thái Cực Điển` (`vo_dang_tien_thien_thai_cuc_dien`)

### 1.1. Triết Lý Thiết Kế `"Tiên Thiên Thái Cực · Vô Cực Hợp Nhất"`

Bản sắc Võ Đang Phái là **`['rou', 'yang']` (`Nhu · Dương`)**, với cả 3 bộ Trấn Phái Võ Kỹ (`bk_vd_thai_cuc_kiem` Kiếm, `bk_vd_thai_cuc_quyen` Quyền, `bk_vd_y_thien_do_long_cong` Thư Pháp Ám Khí) đều thuộc phẩm **`T5` hệ `Nhu` (`rou`)**. Tuy nhiên trong Tàng Kinh Các Võ Đang, nhánh `Nhu` trước đây dừng ở `Thái Cực Thần Công` (`T4`), còn bậc `T5` chỉ có `Thuần Dương Vô Cực Công` (`yang`).

**`Tiên Thiên Thái Cực Điển` (`vo_dang_tien_thien_thai_cuc_dien`)** là tuyệt thế bảo điển do Thái Sư Phụ Trương Tam Phong ngộ ra trước vách đá **Thái Cực Thạch Bích** sau Tổ Sư Điện Kim Đỉnh — tuyệt đối **không bán trong Tàng Kinh Các**, chỉ truyền thụ duy nhất qua Đại Chuỗi 4 Chương `SQ-VD-19A .. SQ-VD-19D`:

1. **Mảnh ghép `T5 Nhu` (`0.28` Chu Thiên/giây) hoàn chỉnh song cực Võ Đang:** Cộng hưởng trực tiếp với cả 3 bộ Trấn Phái `T5 rou` và thuộc `VO_DANG_PURE_HEART_METHOD_IDS` (tích lũy `cleanPerfectChuThienCount` `0..90` khi đặt ở Ô Chủ).
2. **Hóa giải tiêu hao & nâng trần `Thái Cực Điều Hòa`:** Thiên phú *Vô Cực Hóa Sinh* hồi máu/nội lực mỗi `2s`, thanh tẩy `1` debuff (`6s` ICD), giảm `-15%` MP đòn `[1] Auto` và cộng thêm **`+2.5%` Giảm Sát Thương Nhận** trực tiếp vào thanh `Thái Cực Điều Hòa` (nâng trần hộ thể từ `12%` lên `14.5%` khi giữ Đạo Tâm trong sạch).
3. **Lưỡng Nghi Vân Thuẫn (`< 25% MaxMP` Hard MP Gate Cutoff):** Dùng Nội Lực tá lực hóa giải `16%` sát thương nhận (`1 MP = 2.6 ST`) nhưng **ngắt cứng ở ngưỡng `< 25% MaxMP`** để tuyệt đối không làm kẹt đòn `[1] Auto`.
4. **Tiên Thiên Thái Cực Trận (`MainOnly`):** Kích hoạt khi đỡ `[Q]` / Né tránh hoặc khi sinh lực xuống `< 35% MaxHP` / trúng đòn nặng `> 22% MaxHP` (`24s` CD), bung Vân Thuẫn `20% MaxHP` (`5s`), chấn ba Thủy Mặc Thái Cực `165px` và tăng `+16%` Tốc Đánh + `+12%` Tỷ Lệ Bạo trong `5s`.

### 1.2. Cây DAG `7` Nút & `3` Thiên Phú Thời Gian Thực

| `nodeId` | Tên Tiếng Việt / Tiếng Anh | Loại · Cấp Tối Đa | Phí Tâm Đắc / Cấp | Điều Kiện Nút Trước | Chỉ Số & Hiệu Ứng Thiên Phú (`100%` Realtime) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`vdtt_root`** | **Vô Cực Sinh Thái Cực** (*Limitless Begets Taiji*) | Nút Gốc · `Lv 5` | `0` | — (`260, 40`) | Mỗi cấp: `shenFa +6, neiLi +6, jingJue +4, maxHp +135, maxMp +85, flatHpRegenPerTick +16, flatMpRegenPerTick +20`, `rou +10`. |
| **`vdtt_vo_cuc`** | **Thái Hư Dưỡng Khí** (*Grand Void Qi Nurturing*) | Nút Chỉ Số · `Lv 5` | `230` | `vdtt_root` (`115, 155`) | Mỗi cấp: `neiLi +6, zhiJue +5, maxMp +85`, `rou +6, yang +4`. |
| **`vdtt_luong_nghi`** | **Lưỡng Nghi Viên Chuyển** (*Dual-Polarity Circulation*) | Nút Chỉ Số · `Lv 5` | `230` | `vdtt_root` (`260, 155`) | Mỗi cấp: `shenFa +6, jingJue +5, maxHp +110`, `rou +8`. |
| **`vdtt_tu_tuong`** | **Tứ Tượng Tĩnh Định** (*Four-Symbol Serenity*) | Nút Chỉ Số · `Lv 5` | `230` | `vdtt_root` (`405, 155`) | Mỗi cấp: `genGu +6, tiLi +5, maxHp +125`, `rou +6, yang +4`. |
| **`vdtt_psv_vo_cuc`** | **Vô Cực Hóa Sinh** (`passive_vd_vo_cuc_hoa_sinh`) | Thiên Phú · `Lv 1` | `340` | `vdtt_vo_cuc` (`115, 275`) | **(Chủ/Phụ):** Mỗi `2s` trong trận hồi `2.5% MaxHP & 4.0% MaxMP`, thanh tẩy `1` debuff (`6s` ICD), giảm `-15%` MP `[1] Auto` và cộng `+2.5%` Giảm Sát Thương vào `Thái Cực Điều Hòa` (tối đa `14.5%`). |
| **`vdtt_psv_van_thuan`** | **Lưỡng Nghi Vân Thuẫn** (`passive_vd_luong_nghi_van_thuan`) | Thiên Phú · `Lv 1` | `340` | `vdtt_luong_nghi` (`260, 275`) | **(Chủ/Phụ):** Tăng `+15%` sát thương hệ `Nhu / Dương`; khi `MP >= 38%` bật *Tá Lực Vân Thuẫn* chuyển `16%` ST nhận sang MP (`1 MP = 2.6 ST`, ngắt cứng `< 25% MaxMP`). |
| **`vdtt_psv_tien_thien`** | **Tiên Thiên Thái Cực Trận** (`passive_vd_tien_thien_thai_cuc`) | Thiên Phú `MainOnly` · `Lv 1` | `420` | `vdtt_luong_nghi`, `vdtt_tu_tuong` (`405, 275`) | **(Chỉ Ô Chủ):** Khi `[Q]` / Né thành công hoặc máu `< 35% MaxHP` / nhận đòn `> 22% MaxHP` (`24s` CD): tạo Vân Thuẫn `20% MaxHP` (`5s`), chấn ba Thái Cực `165px` khựng `0.75s`, tăng `+16%` Tốc Đánh & `+12%` Tỷ Lệ Bạo (`5s`). |

### 1.3. Quán Thông (`Guantong`) & Hai Tổ Hợp Áo Nghĩa (`Aoyi`) Mới

1. **Quán Thông (`gt_tien_thien_vo_dang`):** `mainScrollId: 'vo_dang_tien_thien_thai_cuc_dien'`, `spellGroupId: 'vo_dang'`, `injectedEffectIds: ['tien_thien_luong_nghi_hoi_khi']`, `damageBonusPct: 0.14`, `critRateBonus: 0.06` — Đòn `[1] Auto` Võ Đang trúng đích hoàn `18%` Nội Lực tiêu hao (`1.0s` ICD).
2. **Áo Nghĩa `aoyi_vo_dang_tien_thien_vo_cuc`** (*"Tiên Thiên Vô Cực · Đạo Pháp Tự Nhiên"*): `['vo_dang_tien_thien_thai_cuc_dien', 'vo_dang_thuan_duong_vo_cuc']` -> `rou +12, yang +12`, `shenFa +8, neiLi +8`, `+10%` ST toàn phần, `-10%` ST nhận, miễn nhiễm debuff làm chậm/phá giáp.
3. **Áo Nghĩa `aoyi_vo_dang_thai_cuc_vien_man`** (*"Thái Cực Viên Mãn · Âm Dương Giao Thái"*): `['vo_dang_tien_thien_thai_cuc_dien', 'vo_dang_thai_cuc_than_cong']` -> `rou +14, yang +6`, `+9%` ST toàn phần, `+6%` Tỷ Lệ Bạo.

## Phần II — Danh Mục `23` Nhiệm Vụ Võ Đang Phái (`SQ-VD-01 .. SQ-VD-19D`)

* **Không chia nhánh Nội/Ngoại Viện (`0` branch split, `0` cấm tửu nhục):** Đệ tử Võ Đang thống nhất tinh thần *Võ Đang Thất Hiệp*.
* **Hai Landmark Thánh Địa Walkable trên `sect_vo_dang`:**
  * `landmark_vo_dang_tu_qua_nhai` (*Vọng Vân Tư Quá Nhai*): `{ x: 1810, y: 605 }` (cách xa mọi vật cản `> 108px`).
  * `landmark_vo_dang_thai_cuc_thach_bich` (*Thái Cực Thạch Bích Kim Đỉnh*): `{ x: 3670, y: 520 }` (cách xa mọi vật cản `> 121px`).
* **Bốn Đại Tôn Sư 5 Cổng Hội Thoại + Tỷ Thí `1 HP` (`stopAtHp: 1`):**
  * `npc_vo_dang_truong_mon` (*Tống Viễn Kiều* — Chưởng Môn Đại Hiệp, `grandmaster`),
  * `npc_vo_dang_truong_tam_phong` (*Thái Sư Phụ Trương Tam Phong* — Khai Phái Tổ Sư, `great_grandmaster`),
  * `npc_vo_dang_du_lien_chau` (*Du Liên Châu* — Nhị Hiệp Chủ Khảo Kiếm Đài, `innate`),
  * `npc_vo_dang_truong_tung_khe` (*Trương Tùng Khê* — Tứ Hiệp Chưởng Quản Hiệp Nghĩa Đường, `postnatal`).

| Mã NV | Tầng | Tên Nhiệm Vụ | Chu Kỳ | Điểm Nhấn Cơ Chế & Phần Thưởng |
| :--- | :--- | :--- | :--- | :--- |
| **`SQ-VD-01`** | `entry` | **Huyền Nhạc Vấn Hiệp Tâm** | `once_ever` | Thăm dò Huyền Nhạc Dịch Trạm → dẹp thảo khấu thương khách (chọn *Tá lực khuyên giải* / *Chính kiếm trấn áp*) → dâng hương Tử Tiêu Lư Hương. |
| **`SQ-VD-02`** | `entry` | **Lập Thệ Võ Đang Thất Hiệp** | `once_ever` | Vấn đạo hiệp tâm với Du Liên Châu (sai triết lý cho chọn lại `0` kẹt) → tỷ thí `1 HP` → bái Tống Viễn Kiều nhập môn, nhận `vo_dang_noi_dan_tam_phap` + `50` CH. |
| **`SQ-VD-03`** | `rank_trial` | **Khảo Thí Tử Tiêu Đạo Sĩ** | `once_per_enrollment` | Mốc `300` CH + Tiên Thiên (`grantsRankClearanceIndex: 1`), lĩnh hội `>= 2` bí kíp bản phái, tỷ thí `1 HP` với Trương Tùng Khê. |
| **`SQ-VD-04`** | `rank_trial` | **Hành Hiệp Giang Hán — Chân Võ Hộ Pháp** | `once_per_enrollment` | Mốc `900` CH + Tông Sư, Phẩm `1`, `margin >= 25`, không chịu hình phạt (`grantsRankClearanceIndex: 2`), trừ tà Giang Nam & Tây Nam (rẽ nhánh *Hóa kình tha mạng* / *Chân Võ trừ ác*). |
| **`SQ-VD-05`** | `rank_trial` | **Chân Truyền Chấp Sự — Tử Tiêu Ấn Chứng** | `once_per_enrollment` | Mốc `2.000` CH + Đại Tông Sư (`grantsRankClearanceIndex: 3`), luận đạo Trương Tam Phong → trấn áp tinh anh ngoại sơn → tỷ thí `1 HP` Tống Viễn Kiều, nhận `title_vo_dang_that_hiep`. |
| **`SQ-VD-06`** | `signature_story` | **Thái Cực Vô Cực · Chương I: Vân Thủy Vọng Vân** | `once_ever` | Nghe Trương Tam Phong giảng đạo → ngắm mây tại Vọng Vân Tư Quá Nhai → dâng `2` *Thanh Tâm Trà*, cộng `+1` Chu Thiên Hoàn Mỹ & `+10` Hiệp Nghĩa. |
| **`SQ-VD-07`** | `signature_story` | **Thái Cực Vô Cực · Chương II: Dĩ Tĩnh Chế Động** | `once_ever` | Dâng `2` *Thông Mạch Đan* → hóa giải ám khí thủ khiêu khích → chứng ngộ `Thái Cực Điều Hòa` (`minSignatureMargin: 25`), nhận `tinh_hoa_bao_the`. |
| **`SQ-VD-08`** | `signature_story` | **Thái Cực Vô Cực · Chương III: Vô Chiêu Thắng Hữu Chiêu** | `once_ever` | Tỷ thí vô chiêu `1 HP` với Trương Tam Phong, nhận danh hiệu `title_vo_dang_thai_cuc_tong_su` + `260` CH + `+15` Hiệp Nghĩa. |
| **`SQ-VD-09`** | `commission` | **Ủy Thác Ngày: Thái Dược Đan Phòng** | `recurring_daily` | Nộp `4` *Cam Thảo* cho Trương Tùng Khê (`+65` CH, `+4` Hiệp Nghĩa, `80` Bạc, `+45` Y Thuật EXP). |
| **`SQ-VD-10`** | `commission` | **Ủy Thác Ngày: Vọng Vân Trà Đạo** | `recurring_daily` | Nộp `2` *Thanh Tâm Trà* cho Tống Viễn Kiều (`+65` CH, `+4` Hiệp Nghĩa, `80` Bạc, `+45` Tửu Nghệ EXP). |
| **`SQ-VD-11`** | `commission` | **Ủy Thác Ngày: Chân Võ Chú Kiếm** | `recurring_daily` | Nộp `2` *Tinh Luyện Thiết* cho Du Liên Châu (`+75` CH, `+3` Hiệp Nghĩa, `90` Bạc, `+50` Công Tượng EXP). |
| **`SQ-VD-12`** | `commission` | **Ủy Thác Tuần: Tuần Sơn Hộ Quán** | `recurring_weekly` | Quét thương khách ác bá ngoại sơn + tuần tra Dịch Trạm chân núi (rẽ nhánh *Trợ giúp lữ khách* / *Gia cố kiếm đài*), `+150` CH. |
| **`SQ-VD-13`** | `penance` | **Tĩnh Tọa Tư Quá Nhai** | `conditional_state` | Mở khi `taoHeartShattered || satKhi > 0`: dâng hương Tử Tiêu → tĩnh tọa Tư Quá Nhai → dâng `1` *Thanh Tâm Trà*, khôi phục Đạo Tâm & xóa Sát Khí (`0` phạt Bạc). |
| **`SQ-VD-14`** | `exit_rite` | **Chân Võ Thất Tiệt Xuất Sư Lễ** | `once_per_enrollment` | Xin phép Tống Viễn Kiều → phá **Chân Võ Thất Tiệt Trận** (`chan_vo_that_tiet`), mở `lawfulExitCleared` & `title_vo_dang_xuat_su_vien_man`. |
| **`SQ-VD-15`** | `secret_manual` | **Đạp Vân Thừa Phong — Thê Vân Tung** | `once_ever` | Lĩnh ngộ thân pháp tại Tư Quá Nhai → nộp `2` *Tơ Tằm* → tỷ thí Du Liên Châu, trao `bk_vd_the_van_tung` (`fallback: 220 CH`). |
| **`SQ-VD-16`** | `secret_manual` | **Thuần Dương Sơ Khởi — Võ Đang Cửu Dương Công** | `once_ever` | Thu hồi tàn quyển Cửu Dương từ ám khí thủ & tinh anh → vận công tại Tử Tiêu Lư Hương (`2` *Thông Mạch Đan*), trao `vo_dang_cuu_duong_cong` (`fallback: 320 CH`). |
| **`SQ-VD-17`** | `secret_manual` | **Võ Đang Tam Tuyệt Trấn Phái** | `once_ever` | Chọn 1 trong 3 tuyệt kỹ `T5` theo thông thạo `>= 60` (`bk_vd_thai_cuc_kiem` Kiếm / `bk_vd_thai_cuc_quyen` Quyền / `bk_vd_y_thien_do_long_cong` Ám Khí Bút Pháp, `fallback: 780 CH`). |
| **`SQ-VD-18A`** | `secret_manual` | **Kim Đỉnh Truyền Chân · Thượng: Thái Cực Thần Công** | `once_ever` | Phẩm `>= 2`: hộ pháp đạo quán + luận hư thực với Trương Tam Phong, trao `vo_dang_thai_cuc_than_cong` (`fallback: 550 CH`). |
| **`SQ-VD-18B`** | `secret_manual` | **Kim Đỉnh Truyền Chân · Hạ: Thuần Dương Vô Cực** | `once_ever` | Phẩm `3` sau `SQ-VD-08` & `SQ-VD-18A`: vấn đáp Chân Dương + tỷ thí Tống Viễn Kiều, trao `vo_dang_thuan_duong_vo_cuc` (`fallback: 950 CH`). |
| **`SQ-VD-19A`** | `secret_manual` | **Thái Cực Thạch Bích · Chương I: Thạch Bích Vô Tự** | `once_ever` | Đại Tông Sư + Phẩm `3` + hoàn tất `SQ-VD-08` + Hảo cảm Trương Tam Phong `>= 60` + `margin >= 45` + không chịu hình phạt: mở niêm phong **Thái Cực Thạch Bích**. |
| **`SQ-VD-19B`** | `secret_manual` | **Thái Cực Thạch Bích · Chương II: Tam Vấn Thái Cực** | `once_ever` | Nộp lễ vật + dẹp ngoại địch + vượt 3 tầng vấn đạo *Hư Thực · Cương Nhu · Vô Chiêu* trước vách đá Kim Đỉnh. |
| **`SQ-VD-19C`** | `secret_manual` | **Thái Cực Thạch Bích · Chương III: Tam Hiệp Chứng Đạo** | `once_ever` | Dâng `3` *Thông Mạch Đan* + liên hoàn tỷ thí `1 HP` qua 3 cửa Tứ Hiệp → Nhị Hiệp → Đại Hiệp + định khí Tử Tiêu. |
| **`SQ-VD-19D`** | `secret_manual` | **Thái Cực Thạch Bích · Chương IV: Vô Cực Quy Chân** | `once_ever` | Tỷ thí đỉnh cao `1 HP` với Trương Tam Phong → quán đỉnh tại Thái Cực Thạch Bích, trao **`vo_dang_tien_thien_thai_cuc_dien`** + `title_vo_dang_tien_thien_chan_nhan`. |

---

## Phụ Lục Đồng Bộ `ny/v3.8-stabilization` (`2026-12-26`)

- **Cổng Kép Thăng Phẩm Môn Phái (`meetsSectRankRealm` + `rankTrialClearedIndex`)**:
  - Đồng bộ theo chính sách cân bằng `21-balance-v38-active-progression.md`: thăng lên **Bậc 1 / Bậc 2 / Bậc 3** bắt buộc thỏa đồng thời **Cảnh giới tương ứng** (`Bậc 1 = innate / Tiên Thiên`, `Bậc 2 = grandmaster / Tông Sư`, `Bậc 3 = great_grandmaster / Đại Tông Sư`) **và** hoàn thành **Khảo Thí Thăng Phẩm (`SQ-*-03 / 04 / 05`)**; đại chuỗi bí tịch 4 chương ở Bậc 3 (`SQ-TL-19A..D`, `SQ-VD-19A..D`) mở tại `great_grandmaster`.
  - Nhật Ký Giang Hồ hiển thị khảo thí thăng phẩm kế tiếp và chương mở đầu bí điển từ Phẩm 2 dù chưa đủ điều kiện, kèm lý do khóa theo bộ kiểm tra nhận nhiệm vụ. Không cho nhận hoặc dẫn lộ trước khi mở khóa; không hiển thị nhiệm vụ đã báo công hay khảo thí của môn phái khác.
- **Bảo Toàn 100% Ngân Lượng Biên Lai (`bypassDailySilverCap`)**:
  - Đồng bộ `SectQuestEvaluator.ts` với `WuxiaQuestSystem.ts` trên `ny/v3.8-stabilization`: mọi nhiệm vụ môn phái hữu hạn có biên lai (`once_ever`, `once_per_enrollment`, `recurring_daily`, `recurring_weekly`) đều bảo toàn 100% Bạc thưởng độc lập với trần farm Bạc ngày (`dailyGeneralEarned`); riêng nhiệm vụ `conditional_state` lặp không giới hạn không vượt trần.
