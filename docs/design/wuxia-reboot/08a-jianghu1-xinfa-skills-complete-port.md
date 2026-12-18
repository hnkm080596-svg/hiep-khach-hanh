# Phụ Lục 08A — Danh Lục Trích Xuất & Đặc Tả Toàn Bộ `14` Tâm Pháp Nội Công + `27` Bí Kíp Võ Học (`v3.4` — *Giang Hồ Truyện 1 · Hà Lạc · Võ Lâm*)

> **Phiên bản:** `v3.4 — Full 33 Active Skills, [Space] Thân Pháp & 14 Realtime Heart Methods` | **Dữ liệu JSON thực thi Live:** `src/data/xinfa/portedXinfaDataset.json` (`3.4.0-xinfa-port`: `41` quyển = `14` Tâm Pháp Nội Công + `27` Bí Kíp Võ Học · `198` Nút DAG · `27` Chiêu Thức Bí Kíp + `6` Chiêu Cơ Bản Xuất Thân = `33` Chiêu Thức · `31` Thiên Phú chiến đấu thời gian thực · `0` `EXCHANGE_PIANXIANG`) | **Liên chương:** [05 — `14` Tâm Pháp + `27` Bí Kíp](./05-cultivation-realms-heart-methods.md), [08 — `33` Chiêu Thức, `[Space]` Thân Pháp & `[Q]` Nội Tại](./08-martial-arts-combat-heart-methods.md), [10 — Tốc Độ Đánh & Sát Thương 9 Bước](./10-combat-pipeline-stats-elements.md).

---

## 0. Đặc Tả Chuẩn `v3.4` — `14` Tâm Pháp Nội Công Realtime & `27` Bí Kíp Võ Học (`33` Chiêu Thức Live)

### 0.1. Bảng `14` Tâm Pháp Nội Công (`manualCategory: 'heart_method'`, `0` Chiêu Chủ Động, `0` `EXCHANGE_PIANXIANG`)

| # | `scrollId` | Tên Tiếng Việt | Bậc · Hệ | Thiên Phú Chiến Đấu Thời Gian Thực (`XinfaPassiveRuntimeV34.ts` + `XinfaDeck.ts`) |
|---:|---|---|---|---|
| 1 | `co_ban_noi_cong` | Cơ Bản Nội Công | `T1` Dương | **[1] Cố Bản Thổ Nạp**: nhịp `2s` hồi `10 + 1% MaxHP`, ngoài trận hồi HP tự nhiên `×2`. **[2] Bồi Nguyên Đạo Dẫn**: nhịp `2s` hồi `6 + 1.5% MaxMP` + `-10%` MP trên `6` chiêu cơ bản Xuất Thân. |
| 2 | `thieu_lam_thien_tong_van_thu` *(alias: `thieu_lam_la_han_phuc_ma_cong`)* | Thiền Tông Văn Thư | `T2` Cương | **[1] Thiền Tâm Khí Liệu**: nhịp `2s` hồi `1.5%` HP đã mất; đòn `[Auto]` hồi `1.5% MaxHP + 2% MaxMP` (ICD `1.2s`). **[2] La Hán Định Thân**: `[Auto]` cộng dồn *Thiền Định* `4s` tối đa `5` tầng (`+2%` Tốc Đánh & `-2%` sát thương nhận mỗi tầng). |
| 3 | `thieu_lam_kim_chung_trao` | Kim Chung Tráo | `T3` Cương | **[1] Hoành Luyện Kim Chung**: vào trận tạo Ward `15% MaxHP` (tái tạo sau `10s` không trúng đòn / `14s` CD); khi còn Ward `+12%` Ngoại Công. **[2] Kim Cang Nộ Mục**: phản `15%` đòn trực tiếp (tôn trọng `minTargetHp`); **CHỈ khi vỡ Ward** (KHÔNG phải `[Q]`) nổ sóng Ngoại Công AoE theo `genGu` + khựng (ICD `6s`). |
| 4 | `thieu_lam_cuu_duong_cong` | Thiếu Lâm Cửu Dương Công | `T4` Dương | **[1] Thanh Phong Phất Sơn**: `-18%` sát thương Âm/Độc (kể cả `doc_vu` & vùng độc) & `-8%` toàn thương nhận; khi bị đánh hồi `4% MaxMP` (ICD `1.2s`). **[2] Lăng Già Cửu Dương**: `MP >= 50%` → `[Auto]` `+14%` Dương/Cương & `+10%` Tốc Đánh; dưới `35% HP` hồi `18% MaxHP` + giải chậm/độc (`22s` CD). |
| 5 | `thieu_lam_dich_can_kinh` | Dịch Cân Kinh | `T5` Cương | **[1] Dịch Cân Tẩy Tủy**: nhịp `2s` hồi `3% MaxHP & 3% MaxMP`, `-20%` MP `[Auto]`, miễn hoàn toàn chậm tốc đánh / chậm di chuyển / vỡ giáp / độc. **[2] Bàn Nhược Phá Chướng**: `[Auto]` trừ `4%` phòng thủ tối đa `3` tầng; `+8%` sát thương mỗi loại debuff riêng biệt trên địch tối đa `+24%` + `+12%` Xuyên Giáp. **[3 MainOnly] Tẩy Tủy Bất Hoại**: mỗi đòn `[Auto]` lan `30%` Phật Quang AoE + `+12%` Nội Phòng (`0` `EXCHANGE_PIANXIANG`). |
| 6 | `vo_dang_noi_dan_tam_phap` | Võ Đang Nội Đan Tâm Pháp | `T2` Nhu | **[1] Nội Đan Điều Tức**: `-15%` MP `[Auto]`; nhịp `2s` hồi `2.5% MaxMP & 1.5% MaxHP`. **[2] Thanh Hư Linh Bộ**: thi triển `[Thân Pháp]` hoặc Né → `4s` `+15%` Tốc Đánh, `+12%` Tốc Chạy, hồi ngay `+5% MaxMP` (ICD `4s`). |
| 7 | `vo_dang_cuu_duong_cong` | Võ Đang Cửu Dương Công | `T3` Dương | **[1] Miên Lý Tàng Châm**: `[Auto]` bỏ qua `10%` phòng thủ + cộng tối đa `+15%` sát thương theo tỷ lệ `MP/MaxMP`. **[2] Sơ Dương Hộ Khí**: khi trúng đòn hoặc `[Q]` hồi `3.5% MaxMP` (ICD `1.5s`) + tạo `8% MaxHP` Ward `4s` (ICD `6s`). |
| 8 | `vo_dang_thai_cuc_than_cong` | Thái Cực Thần Công | `T4` Nhu | **[1] Thái Cực Súc Thế**: mỗi `1.5s` trong trận không đánh cộng `+1` tầng (tối đa `3`); Né nạp ngay `3` tầng; đòn `[Auto]` trúng kế tiếp `+18%/tầng` trên toàn bộ mục tiêu của lần đánh đó (đánh hụt không tiêu tầng). **[2] Tĩnh Công Hư Thực**: khi bị đánh trúng phản `18%` sát thương trực tiếp (Phản Sát Thương) và hồi `5% MaxMP` (ICD `1.5s`, không kích khi địch đánh hụt). |
| 9 | `vo_dang_thuan_duong_vo_cuc` | Thuần Dương Vô Cực Công | `T5` Dương | **[1] Thuần Dương Chân Khí**: nhịp `2s` hồi `3% MaxHP & 3.5% MaxMP`, `+16%` Dương/Nhu, `-20%` Âm/Độc nhận, miễn chậm Tốc Đánh Hàn/Độc. **[2] Tử Tiêu Tiễn Xạ**: mỗi đòn `[Auto]` lan `35%` Thuần Dương Khí + `+10%` Xuyên Giáp. **[3 MainOnly] Hậu Kỳ Vô Cực**: phản `20%` + `cleanPerfectChuThienCount` scale tới `+18%` Tốc Đánh & `-20%` MP `[Auto]` (`0` `EXCHANGE_PIANXIANG`). |
| 10 | `giang_ho_thai_huyen_than_cong` | Thái Huyền Kinh | `T5` Cương | **[1] Thập Bộ Nhất Sát**: `+15%` Tốc Đánh, `-20%` MP `[Auto]`; hạ địch HOẶC tự động mỗi `10s` trong trận làm mới hồi chiêu `[Thân Pháp]`, hồi `20% MaxMP + 10% MaxHP`, `+20%` Tốc Đánh trong `5s`. **[2] Ngô Câu Sương Tuyết**: `[Auto]` `+16%` toàn thương, `+15%` Xuyên Giáp, `28%` AoE Thái Huyền Khí. **[3 MainOnly] Bạch Thủ Thái Huyền**: nhịp `2s` hồi `3.5% MaxMP & 2.5% MaxHP`, `-18%` thương nhận, nâng trần Tốc Đánh lên `200%`, `+15%` Liên Kích, giảm nửa ICD Liên Kích `1.5s → 0.75s`, tay không/`quyen` nhận `weaponWeiLi` thần binh cùng cảnh giới / cầm binh khí nhận `+20%` Sát Thương Bạo Kích. |
| 11 | `giang_ho_van_doc_chan_kinh` | Vạn Độc Chân Kinh | `T3` Độc | **[1] Vạn Độc Thực Cốt**: `[Auto]` cộng `1` tầng `5s` tối đa `6`: Độc DoT, `-3%` Tốc Đánh địch/tầng (`-18%` max), `+4%` sát thương địch nhận từ người chơi/tầng (`+24%` max). **[2] Bách Độc Bất Xâm**: `-30%` sát thương Độc (gồm sương/vùng độc); đánh địch `>= 3` tầng Độc hồi `2% MaxMP & 1.5% MaxHP` (ICD `1.0s`). |
| 12 | `giang_ho_huyen_am_tam_phap` | Huyền Âm Tâm Pháp | `T3` Âm | **[1] Huyền Băng Hàn Khí**: `[Auto]` gây `3s` `-22%` Tốc Chạy & `-12%` Tốc Đánh; đánh mục tiêu đang bị chậm `+12%` Tỷ Lệ Bạo Kích. **[2] Huyền Âm Nhiếp Khí**: `-18%` MP `[Auto]`; `[Auto]` cộng dồn `4×` `5s` `+4%` Nội Thương/tầng + hồi `2.5% MaxMP` khi Bạo Kích (ICD `1.2s`). *(Thương Hội `320` Bạc)* |
| 13 | `giang_ho_thien_nhan_quyet` | Thiên Nhận Quyết | `T3` Nhu | **[1] Thiên Nhận Liên Phong**: `+10%` Tốc Đánh; mỗi đòn `[Auto]` trúng thứ 3 chắc chắn kích `Liên Kích ×1.5` (tôn trọng ICD) + hồi `2% MaxMP`. **[2] Tật Phong Lưu Ảnh**: `+8%` Né & `+8%` Tốc Chạy; Né hoặc `[Thân Pháp]` giảm `-25%` MP `[Auto]` trong `4s`. *(Thương Hội `300` Bạc)* |
| 14 | `giang_ho_than_chieu_cong` | Quy Tức · Thần Chiếu Kinh | `T4` Dương | **[1] Thần Chiếu Hộ Thể**: khi `MP >= 35%` chuyển `20%` sát thương nhận sang trừ MP + `+15%` hiệu quả trị liệu & hồi khí. **[2] Quy Tức Phục Sinh**: khi chịu đòn chí tử giữ `1 HP`, `1.5s` bất tử, đẩy lùi sóng xung kích, hồi `30% MaxHP + 35% MaxMP` (`90s` CD). |

### 0.2. Danh Mục `27` Bí Kíp Võ Học (`manualCategory: 'martial_skill'`, `0` Chu Thiên, `WorldMartialSkillEffectsV34.ts` + `v34MartialSkillSpecs.ts`)
- **Thiếu Lâm (`10`):**
  - *Đao:* `bk_tl_phuc_ma_dao` (`Võ`, `7 MP`, `145°` `10%` Xuyên Giáp, `-25%` hồi máu `4s`) → `bk_tl_thien_truc_tuyet_dao` (`Tuyệt`, `13 MP`, chém `75%` + sóng Đao Trăng Vàng `35%` xuyên `3` địch `320px`) → `bk_tl_tam_gioi_quy_thien` (`Trấn`, `22 MP`, quạt `3` sóng `40°`, `18%` Xuyên Giáp, mỗi `3` tầng *Tam Giới Tịnh Viêm* nổ AoE lửa + giải `1` buff địch).
  - *Quyền:* `bk_tl_la_han_quyen` (`Võ`, `6 MP`, `+35%` Phá Thế, tích *Phục Hổ* `+3%` Liên Kích `×3`) → `bk_tl_dai_luc_kim_cang_chuong` (`Tuyệt`, `14 MP`, chưởng nón `160px`, `14%` Xuyên Giáp, `-15%` Tốc Đánh `2.5s`, `2.5% MaxHP` Ward/đòn tối đa `12%`) → `bk_tl_ban_nhuoc_chuong` (`Trấn`, `24 MP`, Nội Công Như Lai Chưởng giáng `190px`/`115px` AoE, `20%` Xuyên Giáp, `+20%` sát thương khi đánh DUY NHẤT `1` mục tiêu, `0` hút địch).
  - *Côn:* `bk_tl_vi_da_con` (`Võ`, `7 MP`, `145°` `12%` Xuyên Giáp, tích `-4%` Phòng Thủ `×4`) → `bk_tl_phong_ma_truong` (`Tuyệt`, `14 MP`, xoáy `360°` `126px`, đẩy lùi `20px` quái thường + `-15%` sát thương gây ra `2.5s`) → `bk_tl_phuc_ma_thap_bat_con` (`Trấn`, `23 MP`, xoáy côn đa đòn **chặt/phá đạn thù phía trước `0.35s`**, `20%` Xuyên Giáp, Phá Thế mạnh).
  - *Thân Pháp (`[Space]`):* `bk_tl_nhat_vi_do_giang` (`1` lần, `6s` CD, `14 MP`, nhảy xuyên tới/WASD đáp sóng Ngoại `96px` + khựng `0.25s` + `8% MaxHP` Ngoại Thuẫn `3s`).
- **Võ Đang (`7`):**
  - *Kiếm:* `bk_vd_than_mon_thap_tam_kiem` (`Võ`, `7 MP`, `+8%` Bạo Kích, `-12%` Tốc Đánh & `-10%` sát thương gây ra `3s`) → `bk_vd_chan_vo_that_tiet_kiem` (`Tuyệt`, `14 MP`, Nội Công phi kiếm `255px`, `12%` Xuyên Giáp, mỗi đòn thứ `7` giáng Đại Kiếm AoE) → `bk_vd_thai_cuc_kiem` (`Trấn`, `22 MP`, Nội Công `165°`, `+20%` vào địch Cương/Tinh Anh/Boss, dệt `3% MaxHP` Vân Thuẫn/đòn tối đa `15%`, **`[Q]` nội tại `parry_sword`** hóa giải đòn + hồi `5% MaxMP` + phản Ink-Taiji AoE + khựng).
  - *Quyền:* `bk_vd_mien_chuong` (`Võ`, `6 MP`, Nội Công `10%` Xuyên Giáp, hồi `1.5% MaxMP`/đòn) → `bk_vd_bat_quai_du_than_chuong` (`Tuyệt`, `13 MP`, Nội Công luân phiên Âm/Dương, mỗi đòn thứ `2` nổ *Lưỡng Nghi Chấn* `+45%` AoE + hồi `2% MaxHP`) → `bk_vd_thai_cuc_quyen` (`Trấn`, `21 MP`, Nội Công xoáy `-20%` Tốc Chạy & `-15%` Tốc Đánh `2.5s`, tăng tới `+18%` sát thương theo `HP/MaxHP`, **`[Q]` nội tại `parry_vd_quyen_block`** 3 xung phản `du_long/du_than`).
  - *Thân Pháp (`[Space]`):* `bk_vd_the_van_tung` (`2` tích trữ, `5.5s` hồi, `11 MP`, lướt xuyên gây Nội thương & `-20%` Tốc Chạy `2.5s`; nối lần #2 trong `2.5s` tăng `+25%` cự ly & giảm `50%` MP).
- **Giang Hồ (`10` — Phân Tách Tuyệt Đối Thương Hội `Võ` vs Bí Cảnh / Kỳ Ngộ `Tuyệt·Trấn`):**
  - *Thương Hội Hậu Thiên (`5` `Võ`, `240–320` Bạc):* `giang_ho_ngu_phong_kiem_quyet` (`280`, `7 MP`, tích `4×` `+3%` Tốc Đánh & `+3%` Tốc Chạy), `giang_ho_cuong_phong_dao_phap` (`320`, `8 MP`, tích `4×` `+4%` Ngoại Công + Chảy Máu), `giang_ho_huyen_am_tieu_phap` (`320`, `7 MP`, Nội `240px` lan `72px`, `10%` Xuyên Giáp + `-18%` Tốc Chạy), `giang_ho_truy_hon_doc_tieu` (`280`, `7 MP`, Ngoại+Độc `245px`, `8%` Xuyên Giáp + Độc DoT & `-15%` hồi máu `4s`), `giang_ho_kim_nhan_cong` (`240`, `[Space]` `1` lần, `4.5s` CD, `10 MP`, `165px` lướt lùi mặc định/WASD, `+20%` Tốc Chạy `2s`).
  - *ĐỘC QUYỀN Rương Bí Cảnh (`UNALIGNED_TAN_TU_SCROLL_POOL`) & Kỳ Ngộ (`RQ-LEG-01..05`, `0` Thương Hội Bạc):* `giang_ho_lang_ba_vi_bo` (`Trấn`, `[Space]` `3` tích trữ, `4.2s` hồi, `9 MP`, `130px`, `0.32s` i-frame, `+12%` Né `×2` = `+24%` + hồi `4% MaxMP`), `giang_ho_man_thien_hoa_vu` (`Tuyệt`, `13 MP`, quạt `3` phi tiêu `35°` `250px` + Độc), `giang_ho_bao_vu_le_hoa_cham` (`Trấn`, `22 MP`, `5` kim liên xạ `18%` Xuyên Giáp, trúng đủ `5` kích *Toái Mạch* + `-20%` Tốc Đánh `3s`), `giang_ho_that_luat_doan_hon_tieu` (`Tuyệt`, `13 MP`, Nội âm ba trăng lưỡi liềm xuyên `275px`, `14%` Xuyên Giáp + `-12%` sát thương gây ra `3s`), `giang_ho_bich_hai_trieu_sinh_khuc` (`Trấn`, `23 MP`, Nội triều âm `250px`/`115px` AoE `20%` Xuyên Giáp + đợt dội thứ `2` sau `0.25s` `50%` lực + `-20%` Tốc Đánh & `-20%` Tốc Chạy `3s`).

---

## 1. Báo Cáo Trích Xuất Dữ Liệu Nguồn & Luật Ánh Xạ Kiến Trúc `v3.2 → v3.4`

### 1.1. Kiểm Toán Nguồn Dữ Liệu Read-Only (0 Lỗi Giải Mã `UnityPy`)

| Nguồn dữ liệu (Chỉ đọc) | Tệp đích đã kiểm toán | Kết quả trích xuất thực tế | Lỗi giải mã |
|---|---|---|---|
| **Giang Hồ Truyện 1** (`XiaYiZhanJiangHu1`) | `StreamingAssets/CSV/csvbundle.assetbundle` | `3 / 3` TextAsset (`gang.txt`, `item_equip.txt`, `shop.txt`) | **0 lỗi** |
| **Giang Hồ Truyện 1** (`XiaYiZhanJiangHu1`) | `resources.assets` (Class 49 `TextAsset`) | `2,790 / 2,790` TextAsset; lõi `db.txt` (`12,222,309 bytes`, `173,710` dòng) | **0 lỗi** |
| **Giang Hồ Truyện 1** (`XiaYiZhanJiangHu1`) | `StreamingAssets/db.txt` (`250,517 bytes`) & `Assembly-CSharp.dll` | Bản sơ khai + đầy đủ C# schema (`Xinfaprotype`, `SpellPrototype`, `Spelleffect`, `Spellcast`, `Attributeinfo`, `Talent_node`, `Talent_graph`, `Guantongprotype`, `AoyiPrototype`, `Xinfapianxiang`) | **0 lỗi** |
| **Hà Lạc Quần Hiệp Truyện** (`viethoa v1.33`) | `Config.zip` (`SkillTreeItem.txt`, `SkillNodeItem.txt`, `BufferItem.txt`, `TalentItem.txt`) | **`198`** cây võ học Việt hóa hoàn chỉnh (`30` Nội Công · `14` Khinh Công · `27` Quyền · `22` Kiếm · `21` Đao · `16` Côn/Thương · `19` Ám Khí · `11` Đoản Binh/Cầm · `14` Y/Độc · `24` Tuyệt Học/Thú) + **`1,441`** nút kỹ năng | **0 lỗi** |
| **Hà Lạc Kim Dung Mod** (`E:\hlmod\Config`) | `SkillTreeItem.txt` (`UTF-16`) & `SkillNodeItem.txt` | **`1,205`** cây võ học Việt hóa mở rộng (`385` Nội Công · `190` Quyền · `145` Kiếm · `73` Đao · `59` Côn/Thương · `57` Ám Khí · `73` Đoản Binh · `58` Khinh Công · `83` Tuyệt Học · `29` Y/Độc) | **0 lỗi** |
| **Võ Lâm Quần Hiệp Truyện / Hiệp Khách Phong Vân Truyện** (`侠客风云传`) | Tra cứu danh lục nội công & 9 đại võ học | **`12`** Tâm Pháp Công Thể cốt lõi + **`9`** hệ phái chiêu thức chuẩn xác hiệu ứng thực chiến | Hoàn tất |

**Quy mô bảng lõi trích xuất trực tiếp từ `XiaYiZhanJiangHu1` (`resources.assets/db.txt`):**
- **`xinfa_proto`:** `11,512` dòng (`1,039` nhóm tổng, trong đó **`111` Tâm Pháp Người Chơi** với `groupId < 200000`, mỗi quyển 10 tầng `Lv1..Lv10`).
- **`talent_graph` & `talent_node`:** **`130` trang cây bí kíp** (`888` cạnh nối tọa độ `(x, y)` · `2,974` dòng nút thuộc `976` nhóm nút), liên kết **`254` Võ Kỹ Chiêu Thức** và **`199` Bị Động / Cường Hóa**.
- **`spellprotype` / `spelleffect` / `spellcast` / `attribute`:** `7,181` kỹ năng · `4,128` hiệu ứng sát thương/buff · `7,173` thông số tiêu hao Chân Khí (`mpcost`) · `7,012` bảng chỉ số `AttValues[0..34]`.
- **`xinfapianxiang` / `guantong_prototype` / `xinfaaoyi`:** `20` Mốc Thiên Hướng (`30 / 70 / 130 / 150`) · `16,269` dòng Quán Thông liên kết `(spellGroupId, mainXinfaGroupId)` · `1` Áo Nghĩa gốc (`Đối Tửu Đương Ca`, hiệu ứng `8010`).

### 1.2. Luật Chuyển Giao Sang Kiến Trúc Tâm Pháp & Võ Học `v3.4` (Bắt Buộc)

1. **Tách Bạch `14` Tâm Pháp Nội Công (`heart_method`) vs `27` Bí Kíp Võ Học (`martial_skill`) & Trọng Số Chu Thiên (`100% / 33.3% / 10%`):**
   - **Chỉ `14` Tâm Pháp Nội Công** mới được trang bị vào khay Vận Hành (**Ô Chủ `100%` · `1..3` Ô Phụ `33.3%` · Đã học chưa đeo `10%`** `+chuThienPerSec`) và **không chứa chiêu thức chủ động (`0` active skills)**; nhân vật bắt buộc lắp Chủ Tâm Pháp (`mainScrollId !== null`) mới nhận EXP Chu Thiên online (Vân Tê Đảo / `safeZoneBounds.ts`) hoặc offline (`8h` ở mọi nơi).
   - **`27` Bí Kíp Võ Học** có `0` Chu Thiên và **không thể lắp vào khay Vận Hành**; mỗi quyển mở khóa `1` chiêu thức (`Lv 1..5`, tốn song quỹ `Tâm Đắc + Võ Học`) kèm các nút cộng chỉ số / tinh thông vũ khí vĩnh viễn sau khi học.
2. **Xóa Bỏ `xinfaLevel` Cũ & `heartWeiLi` — Cây Nút DAG Thống Nhất `41` Quyển (`198` Nút, `maxLevel = 5`):** Toàn bộ nút có thể nâng (`isRoot`, Stat, Skill) đều có `maxLevel = 5` (`Sơ Khuy Môn Kính 1.00× → Đạo 2.00×`), học qua đếm giờ thời gian thực (`XinfaLearningJobs`); nút Võ Kỹ tốn **song quỹ `Tâm Đắc + Võ Học`**. Khi trang bị vào khay Vận Hành, chỉ số từ nút Stat/Root của Tâm Pháp Nội Công nhân **`100%`** tại **Ô Chủ** và **`33.3%`** tại **Ô Phụ** (`0%` khi chưa đeo); nút chỉ số trên `27` Bí Kíp Võ Học cộng thẳng vĩnh viễn.
3. **Xóa Bỏ `Shared Passive Pool` & `EXCHANGE_PIANXIANG` Trên Tâm Pháp — `31` Thiên Phú Realtime Tự Kích `100%`:** Mọi nút mở Thiên Phú (`unlocksPassiveId`, `type=3`, `maxLevel=1`) trên `14` Tâm Pháp Nội Công đều **tự động kích hoạt ở mức `100%` (`autoActivateOnEquip: true`)** trên **CẢ Ô Chủ lẫn Ô Phụ** (chạy 60Hz qua `XinfaPassiveRuntimeV34.ts` + `WorldXinfaPassiveHelper.ts` + `XinfaCombatEffectsV3.ts`). Riêng **3 nội tại tối thượng `mainOnly: true`** (*Tẩy Tủy Bất Hoại* — Dịch Cân Kinh, *Hậu Kỳ Vô Cực* — Thuần Dương Vô Cực Công, *Bạch Thủ Thái Huyền* — Thái Huyền Kinh) chỉ kích hoạt khi đặt tại Ô Chủ, và **tuyệt đối `0` Tâm Pháp nào bật `EXCHANGE_PIANXIANG`**. **Tách rời hoàn toàn Môn Phái ↔ Tâm Pháp/Bí Kíp (`0` sect-lock):** rời/phản phái không bao giờ khóa hay xóa quyển đã học; chỉ `Tán Công` (`80%` hoàn `Tâm Đắc + Võ Học`) mới quên bí kíp.
4. **Chiến Đấu 2 Ô (`[1] Auto` + `[3] Thân Pháp`), Hard MP Gate, `[Q]` Nội Tại Duy Nhất & Loại Bỏ *Đả Cẩu Quyền*:**
   - **Chỉ có đúng 2 ô lắp chiêu:** **`[1] Auto`** (chiêu tấn công `Võ` `6–8 MP` / `Tuyệt` `12–15 MP` / `Trấn` `20–25 MP` + `6` Chiêu Cơ Bản Xuất Thân `3 MP`, `0s` CD, thăng cấp theo số lượt đánh `0/100/300/900/2700 → Cao Cấp`) và **`[3] Thân Pháp`** (`slot2`/`slot4` luôn xóa trống `null`, `0` `[Shift]` Dash). **Hard MP Gate:** khi `currentMp < effectiveMpCost` (đã tính giảm MP `<= 50%`), `[Auto]` bị chặn hoàn toàn (`0` fallback đánh tay không).
   - **Phím `[Q]` nội tại:** Tự động dẫn xuất và chỉ hiện trên HUD khi **`[1] Auto` đang trang bị `Thái Cực Kiếm Pháp` hoặc `Thái Cực Quyền`** (`0` Basic Guard; `Kim Chung Tráo` là Ward + phản đòn + nổ AoE khi vỡ Ward, KHÔNG phải `[Q]` Parry). **Loại bỏ 100% *Đả Cẩu Quyền***; quyển Tân Thủ duy nhất là **`Cơ Bản Nội Công` (`co_ban_noi_cong`)**.
5. **Quy Đổi Chỉ Số Từ `XiaYiZhanJiangHu1` Sang Trần Gọn `60 / 120 / 200 / 300` & `Tốc Độ Đánh` (`v3.4`):**
   - **Chỉ số cốt lõi (Tí / Thân / Căn / Nội / Trực / Cảnh):** `v3.4_MaxDAG ≈ round(GHT1_MaxLv × 0.55..0.75)` để khớp trần con `Layer 5` (`20 / 40 / 65 / 100`).
   - **Sát thương chiêu (`spelleffect`):** Tổng tỷ trọng `Ngoại` + `Nội` từ `baseValue / 10000` chuẩn hóa theo 3 bậc **`Võ / Tuyệt / Trấn`** cùng `armorPierceFraction ∈ [0.00, 0.35]`.
   - **`Tốc Độ Đánh` (`attackSpeed`) & Nhịp Ra Đòn Thực Chiến:** Gốc `100%`, kẹp `60%..180%` (`200%` khi đeo *Thái Huyền Kinh* ở Ô Chủ), co giãn trực tiếp nhịp `[1] Auto` (sàn cứng `0.22s`), thời lượng pose/contact/VFX/repeatHit và `animTimeScale` 3D; `[3] Thân Pháp` & `[Q]` nội tại giữ `1.0×`. `Liên Kích ×1.5` có ICD `1.5s` (`0.75s` khi đeo *Thái Huyền* Chủ).

> **Ghi chú đối chiếu nguồn gốc (Mục §2–§3 bên dưới):** Các bảng `111` Tâm Pháp và `254` Chiêu Thức ở §2–§3 giữ nguyên **dữ liệu trích xuất nguyên bản từ `XiaYiZhanJiangHu1` (`resources.assets/db.txt`)** để làm kho tư liệu nguồn; mọi thông số thực thi sống trong game tuân theo Đặc Tả `v3.4` ở **Mục §0 và §1.2** bên trên.

---

## 2. Danh Lục Đầy Đủ 111 Tâm Pháp Người Chơi — *Giang Hồ Truyện 1* (`XiaYiZhanJiangHu1`, Việt Hóa 100%)

> Mọi dòng dưới đây được trích xuất nguyên bản từ `resources.assets/db.txt` (`xinfa_proto` + `attribute` + `spellprotype` + `spelleffect`), không chỉnh sửa số gốc GHT1, kèm cột ánh xạ trực tiếp sang `tier` (`1..5`) và `chuThienPerSec` Nút Gốc của `v3.2`.

| # | ID GHT1 | Tên Tâm Pháp (Việt Hóa) | Phái / Nguồn | Phẩm | Hệ Chính | Chỉ Số Gốc Max Lv10 (`Tí/Thân/Căn/Nội/Trực/Hệ`) | Nội Tại / Bị Động Chủ Lực (Tự Kích Hoạt Khi Đeo) | Ánh Xạ `v3.2` (`Tier` · `+CT/s`) |
|---:|---:|---|---|---:|---|---|---|---|
| 1 | `10020` | **Tam Bôi Thổ Nhiên Khí** | Hiệp Khách / Kiếm Đạo | Q1 | Cương (`gang`) | `17/12/2/15/15/12` | Khí Liệu (Hồi 5% HP); Điều Khí (Hồi 5% MP) | `T2` · `+0.50/s` |
| 2 | `10021` | **Bạch Thủ Thái Huyền Kinh** | Hiệp Khách / Tuyệt Học | Q4 | Cương (`gang`) | `63/36/3/69/69/92` | Tục Chiến (Reset CD khi hạ địch); Kiếm Ý (+200 ST quanh thân/tầng) | `T5` · `+1.45/s` |
| 3 | `10100` | **Thái Âm Chân Cương (Cửu Âm)** | Giang Hồ Tuyệt Học | Q4 | Âm (`yin`) | `65/36/3/71/70/94` | Cửu Âm (+800 ST & hồi MP) | `T5` · `+1.45/s` |
| 4 | `10120` | **Kim Thiềm Công (Cáp Mô Công)** | Tây Vực / Tuyệt Học | Q4 | Cương (`gang`) | `67/37/4/72/72/98` | Súc Thế (+15% ST×3 khi nghỉ) | `T5` · `+1.45/s` |
| 5 | `10130` | **Bách Chiến Lệnh** | Binh Gia / Thương Côn | Q2 | Cương (`gang`) | `32/18/3/27/26/22` | Tụ Tinh (Hồi HP) | `T3` · `+0.70/s` |
| 6 | `10131` | **Công Phá Lang (Sát Phá Lang)** | Binh Gia / Thương Côn | Q3 | Cương (`gang`) | `54/25/3/43/42/37` | Tham Lang (+10%×5 Công khi hạ địch) | `T4` · `+1.00/s` |
| 7 | `10150` | **Thanh Tâm Quyết** | Cầm Đạo / Âm Luật | Q1 | Dương (`yang`) | `13/12/2/16/16/19` | Cường hóa nội công nền | `T2` · `+0.50/s` |
| 8 | `10170` | **Thổ Nạp Thuật** | Tân Thủ Cơ Bản | Q0 | Nhu (`rou`) | `7/8/47/10/9/7` | Tụ Tinh (Hồi HP); Tụ Khí (Hồi MP) | `T1` · `+0.40/s` |
| 9 | `10171` | **Chu Thiên Thổ Nạp Thuật** | Tân Thủ Cơ Bản | Q1 | Nhu (`rou`) | `13/13/50/19/17/13` | Phản Bản (Hồi HP mạnh); Hồi Khí | `T2` · `+0.50/s` |
| 10 | `10180` | **Cơ Sở Độc Kinh** | Độc Môn Cơ Bản | Q1 | Độc (`du`) | `13/12/2/16/16/19` | Độc Tức (+ST lên địch trúng độc) | `T2` · `+0.50/s` |
| 11 | `10181` | **Bí Truyền Độc Giải** | Độc Môn / Y Độc | Q2 | Độc (`du`) | `21/17/3/25/24/30` | Độc Tức (+ST lên địch trúng độc) | `T3` · `+0.70/s` |
| 12 | `10190` | **Thai Tức Thuật** | Tân Thủ / Dưỡng Sinh | Q1 | Dương (`yang`) | `11/13/73/18/17/11` | Phòng Độc (-30% ST Độc) | `T2` · `+0.50/s` |
| 13 | `10191` | **Quy Tức Thuật** | Giang Hồ / Dưỡng Sinh | Q2 | Dương (`yang`) | `17/17/74/25/25/17` | Quy Tức (Giả tử 2 nhịp -> Hồi sinh) | `T3` · `+0.70/s` |
| 14 | `10192` | **Thần Chiếu Kinh (Thần Sáng Kinh)** | Giang Hồ Tuyệt Học | Q4 | Dương (`yang`) | `48/35/79/66/66/48` | Hộ Thể (MP đỡ 20% ST) | `T5` · `+1.45/s` |
| 15 | `10200` | **Tán Hạc Công** | Tân Thủ Cơ Bản | Q1 | Cương (`gang`) | `20/13/2/18/17/14` | Cường hóa nội công nền | `T2` · `+0.50/s` |
| 16 | `10201` | **Huyền Nguyên Thuật** | Tân Thủ Cơ Bản | Q1 | Dương (`yang`) | `11/13/73/17/17/11` | Cường hóa nội công nền | `T2` · `+0.50/s` |
| 17 | `10202` | **Kim Nhạn Công** | Tân Thủ / Khinh Công | Q1 | Nhu (`rou`) | `12/20/50/17/16/12` | Cường hóa nội công nền | `T2` · `+0.50/s` |
| 18 | `10203` | **Cửu Thủ Công** | Tân Thủ Cơ Bản | Q1 | Âm (`yin`) | `14/13/2/18/17/20` | Cường hóa nội công nền | `T2` · `+0.50/s` |
| 19 | `10210` | **Mãn Giang Hồng** | Nghĩa Hiệp / Binh Gia | Q1 | Cương (`gang`) | `20/13/2/17/17/14` | Xung Quan (+10% Bạo) | `T2` · `+0.50/s` |
| 20 | `10220` | **Cửu Dương Thần Công** | Giang Hồ Tuyệt Học | Q4 | Dương (`yang`) | `63/36/3/69/69/92` | Cửu Dương (Hồi HP +20% Dương/Cương, -20% Âm); Thanh Phong (Giảm ST + Hồi MP); Thủ Hộ (Gánh 20% ST đồng đội) | `T5` · `+1.45/s` |
| 21 | `10240` | **Kiếm Tông Tâm Pháp (Hoa Sơn)** | Hoa Sơn Kiếm Tông | Q2 | Dương (`yang`) | `19/27/52/26/24/19` | Liên Kiếm (3 tầng -> Liên Kích) | `T3` · `+0.70/s` |
| 22 | `10241` | **Hạo Anh Thần Công (Tử Hà)** | Hoa Sơn Kiếm Tông | Q4 | Dương (`yang`) | `66/37/4/71/71/96` | Tử Khí (50% hồi MP +10% ST Nội); Hộ Thể (MP đỡ 20% ST) | `T5` · `+1.45/s` |
| 23 | `10250` | **Tam Tuyệt Chân Khí (Hỗn Nguyên)** | Hoa Sơn Khí Tông | Q4 | Dương (`yang`) | `62/35/3/68/67/90` | Hỗn Nguyên Thể (Miễn Debuff +10% Tứ Duy); Hỗn Nguyên Nhất Thể (Hồi MP khi xuất chiêu) | `T5` · `+1.45/s` |
| 24 | `10270` | **Hiệp Khách Tâm Pháp** | Hiệp Khách / Thanh Liên | Q2 | Cương (`gang`) | `32/18/3/27/26/22` | Cường Công (+ST Ngoại); Khí Liệu (Hồi 5% HP) | `T3` · `+0.70/s` |
| 25 | `10271` | **Thanh Liên Kiếm Ca** | Thanh Liên Môn | Q3 | Cương (`gang`) | `57/26/3/44/44/39` | Bạo Kích (30% ×1.5) | `T4` · `+1.00/s` |
| 26 | `10280` | **Thiên Kim Quyết** | Thương Hội / Tiền Trang | Q2 | Âm (`yin`) | `21/29/52/27/26/21` | Thiên Kim (+10% HP, ×3 Bạc) | `T3` · `+0.70/s` |
| 27 | `10290` | **Hiến Minh Thần Công (Thiếu Dương)** | Võ Đang Phái | Q2 | Nhu (`rou`) | `19/19/75/29/28/19` | Khí Liệu (Hồi 5% HP); Điều Khí (Hồi 5% MP) | `T3` · `+0.70/s` |
| 28 | `10300` | **Thê Vân Túc Không (Thê Vân Tung)** | Võ Đang Phái | Q2 | Nhu (`rou`) | `22/30/52/28/28/22` | Thần Hành (+Di chuyển) | `T3` · `+0.70/s` |
| 29 | `10310` | **Võ Đang Sơ Dương Công (Võ Đang Cửu Dương)** | Võ Đang Phái | Q3 | Dương (`yang`) | `37/25/3/42/41/53` | Cường Công (+ST Ngoại) | `T4` · `+1.00/s` |
| 30 | `10320` | **Thuần Dương Vô Cực Công** | Võ Đang Phái | Q5 | Dương (`yang`) | `98/48/4/103/102/141` | Cửu Dương (Hồi HP +20% Dương/Cương, -20% Âm); Tiễn Xạ (Lan 1 ô) | `T5` · `+1.85/s` |
| 31 | `10330` | **Thái Cực Thần Công** | Võ Đang Phái | Q4 | Nhu (`rou`) | `63/36/3/69/69/92` | Súc Thế (+15% ST×3 khi nghỉ); Tĩnh Công (Phản kích tức thì) | `T5` · `+1.45/s` |
| 32 | `10370` | **Thiền Tông Vạn Thù** | Thiếu Lâm Tự | Q2 | Cương (`gang`) | `17/17/74/26/25/17` | Khí Liệu (Hồi 5% HP) | `T3` · `+0.70/s` |
| 33 | `10371` | **Kim Cang Nộ Mục (Hổ Khiếu Thiết Bố Sam)** | Thiếu Lâm Tự | Q3 | Cương (`gang`) | `33/27/77/47/46/33` | Cường Công (+ST Ngoại) | `T4` · `+1.00/s` |
| 34 | `10372` | **Long Tượng Kim Cang Thể (Kim Cang Bất Hoại)** | Thiếu Lâm Tự | Q3 | Cương (`gang`) | `29/24/77/40/40/29` | Cương Thể (+30 Căn Cốt) | `T4` · `+1.00/s` |
| 35 | `10380` | **Dịch Tủy Kinh (Tẩy Tủy Kinh)** | Thiếu Lâm Tự | Q3 | Nhu (`rou`) | `30/25/77/43/42/30` | Tập Khí (Hồi 10% MP); Liệu Thương (Hồi 10% HP) | `T4` · `+1.00/s` |
| 36 | `10390` | **Tẩy Mạch Kinh (Dịch Cân Kinh)** | Thiếu Lâm Tự | Q4 | Nhu (`rou`) | `53/37/79/72/71/53` | Tứ Cực (+Tứ Duy) | `T5` · `+1.45/s` |
| 37 | `10400` | **Thái Nhạc Tâm Pháp** | Thái Nhạc / Thái Sơn | Q1 | Âm (`yin`) | `12/13/50/16/16/12` | Khí Liệu (Hồi 5% HP) | `T2` · `+0.50/s` |
| 38 | `10401` | **Thái Thanh Cương Khí** | Thái Nhạc / Đạo Gia | Q3 | Âm (`yin`) | `37/25/3/43/42/54` | Hộ Thuẫn (Khiên) | `T4` · `+1.00/s` |
| 39 | `10410` | **Phiêu Diểu Tâm Pháp** | Phiêu Diểu / Linh Thứu | Q2 | Cương (`gang`) | `21/18/52/28/26/21` | Khí Liệu (Hồi 5% HP) | `T3` · `+0.70/s` |
| 40 | `10411` | **Vô Tướng Thần Công** | Phiêu Diểu / Thiền Đạo | Q3 | Cương (`gang`) | `36/26/54/43/43/36` | Hộ Thể (MP đỡ 20% ST); Tục Chiến (Reset CD khi hạ địch); Vô Tướng (Chống chết 1 HP -> Phản tối đa 5000 ST) | `T4` · `+1.00/s` |
| 41 | `10420` | **Tuyết Sơn Tâm Pháp** | Tuyết Sơn Phái | Q1 | Âm (`yin`) | `12/20/50/17/16/12` | Khí Liệu (Hồi 5% HP) | `T2` · `+0.50/s` |
| 42 | `10421` | **Tam Nguyên Quy Nhất** | Tuyết Sơn Phái | Q3 | Âm (`yin`) | `36/41/54/44/43/36` | Phụ Trợ (Hiệp công); Phá Ma (Đốt 2% MP) | `T4` · `+1.00/s` |
| 43 | `10430` | **Thượng Thanh Cung Tâm Pháp** | Thượng Thanh / Thanh Thành | Q1 | Cương (`gang`) | `15/13/2/18/18/21` | Khí Liệu (Hồi 5% HP) | `T2` · `+0.50/s` |
| 44 | `10431` | **Thiên La Chân Khí** | Thượng Thanh / Thanh Thành | Q3 | Cương (`gang`) | `37/25/3/42/41/53` | Cương Khí (AoE quanh thân); Bạo Kích (30% ×1.5) | `T4` · `+1.00/s` |
| 45 | `10440` | **Cô Xạ Tâm Pháp** | Cô Xạ / Nga Mi | Q1 | Dương (`yang`) | `12/20/50/17/16/12` | Khí Liệu (Hồi 5% HP) | `T2` · `+0.50/s` |
| 46 | `10441` | **Huyền Môn Thanh Khí** | Cô Xạ / Nga Mi | Q3 | Dương (`yang`) | `33/38/54/40/40/33` | Điều Khí (Hồi 5% MP); Hộ Thể (MP đỡ 20% ST) | `T4` · `+1.00/s` |
| 47 | `10442` | **Cô Xạ Thuần Dương Công** | Cô Xạ / Nga Mi | Q4 | Dương (`yang`) | `62/35/3/68/67/90` | Cố Thể (-10% ST nhận); Khí Kình (+5%/tầng) | `T5` · `+1.45/s` |
| 48 | `10450` | **Thương Sơn Tâm Pháp** | Thương Sơn / Điểm Thương | Q1 | Nhu (`rou`) | `11/13/73/18/17/11` | Khí Liệu (Hồi 5% HP) | `T2` · `+0.50/s` |
| 49 | `10451` | **Thiên Nhận Sơn Quyết** | Thương Sơn / Điểm Thương | Q3 | Nhu (`rou`) | `33/27/77/47/47/33` | Liên Kiếm (3 tầng -> Liên Kích) | `T4` · `+1.00/s` |
| 50 | `10460` | **Thiết Kiếm Tâm Pháp** | Thiết Kiếm Môn | Q1 | Âm (`yin`) | `12/12/50/16/16/12` | Khí Liệu (Hồi 5% HP) | `T2` · `+0.50/s` |
| 51 | `10461` | **Thương Trạch Chân Khí (Hàn Băng)** | Thiết Kiếm / Tung Sơn | Q3 | Âm (`yin`) | `37/25/3/43/42/54` | Di Thần (+ST Ngoại/Nội) | `T4` · `+1.00/s` |
| 52 | `10470` | **Toàn Chân Tâm Pháp** | Toàn Chân Giáo | Q2 | Nhu (`rou`) | `19/17/52/24/24/19` | Khí Liệu (Hồi 5% HP) | `T3` · `+0.70/s` |
| 53 | `10471` | **Thiên Xu Công (Tiên Thiên Công)** | Toàn Chân Giáo | Q4 | Nhu (`rou`) | `57/35/56/66/66/57` | Hộ Thể (MP đỡ 20% ST); Tiên Thiên (+8% Tứ Duy, hồi 10% HP/8% MP, +10% Uy lực) | `T5` · `+1.45/s` |
| 54 | `10480` | **Nam Sơn Tâm Pháp** | Nam Sơn / Hành Sơn | Q2 | Cương (`gang`) | `19/17/52/26/24/19` | Khí Liệu (Hồi 5% HP); Điều Khí (Hồi 5% MP) | `T3` · `+0.70/s` |
| 55 | `10481` | **Tiên Thiên Thanh Khí (Tiên Thiên Cương Khí)** | Nam Sơn / Hành Sơn | Q4 | Cương (`gang`) | `71/39/4/76/76/103` | Hộ Thể (MP đỡ 20% ST); Hộ Thuẫn (Khiên) | `T5` · `+1.45/s` |
| 56 | `10490` | **Quảng Thành Tâm Pháp** | Quảng Thành / Không Động | Q2 | Cương (`gang`) | `34/18/3/28/27/23` | Khí Liệu (Hồi 5% HP); Điều Khí (Hồi 5% MP) | `T3` · `+0.70/s` |
| 57 | `10491` | **Huyền Môn Chân Công** | Quảng Thành / Không Động | Q3 | Cương (`gang`) | `51/24/3/41/40/35` | Bách Chiến (+Công/Thủ mỗi nhịp) | `T4` · `+1.00/s` |
| 58 | `10500` | **Thiên Hà Chính Tông** | Cửu Kiếm Sơn | Q2 | Nhu (`rou`) | `18/18/75/26/26/18` | Khí Liệu (Hồi 5% HP) | `T3` · `+0.70/s` |
| 59 | `10520` | **Tâm Kiếm** | Tử Vân Kiếm Phái | Q2 | Cương (`gang`) | `35/19/3/29/28/24` | Thần Minh (Miễn Hỗn Loạn + Giải 1 Debuff); Phản Thủ (Né->Phản) | `T3` · `+0.70/s` |
| 60 | `10530` | **Quy Vân Tâm Pháp** | Lạc Vân Trang / Quy Vân | Q1 | Dương (`yang`) | `14/13/2/18/17/20` | Khí Liệu (Hồi 5% HP); Điều Khí (Hồi 5% MP) | `T2` · `+0.50/s` |
| 61 | `10531` | **Bạch Vân Phi Tiên Kình** | Lạc Vân Trang | Q4 | Dương (`yang`) | `59/34/3/64/64/86` | Hộ Thuẫn (Khiên); Miễn Dịch | `T5` · `+1.45/s` |
| 62 | `10540` | **Huyền Âm Tâm Pháp** | Quy Nguyên Điện | Q2 | Âm (`yin`) | `20/17/52/26/25/20` | Khí Liệu (Hồi 5% HP); Điều Khí (Hồi 5% MP) | `T3` · `+0.70/s` |
| 63 | `10541` | **Huyền Băng Kình** | Quy Nguyên Điện | Q4 | Âm (`yin`) | `70/38/4/76/75/101` | Hàn Khí (+Âm/-Dương); Khí Kình (+5%/tầng) | `T5` · `+1.45/s` |
| 64 | `10550` | **Nam Đẩu Tâm Pháp** | Nam Đẩu Điện | Q2 | Dương (`yang`) | `21/17/3/24/24/30` | Khí Liệu (Hồi 5% HP); Điều Khí (Hồi 5% MP) | `T3` · `+0.70/s` |
| 65 | `10551` | **Nam Minh Ly Hỏa Quyết** | Nam Đẩu Điện | Q4 | Dương (`yang`) | `61/35/3/66/66/88` | Hộ Thể (MP đỡ 20% ST); Võ Đạo (Liên Trảm/Ít HP tăng ST) | `T5` · `+1.45/s` |
| 66 | `10570` | **Bích Du Tâm Pháp** | Bích Du Cung | Q1 | Dương (`yang`) | `14/13/2/18/17/20` | Khí Liệu (Hồi 5% HP); Điều Khí (Hồi 5% MP) | `T2` · `+0.50/s` |
| 67 | `10571` | **Âm Dương Quyết** | Bích Du Cung | Q3 | Dương (`yang`) | `39/26/3/44/44/56` | Cầm Tâm (-8% ST, +8% Cầm, miễn Bạo); Thanh Tâm (Giải Debuff) | `T4` · `+1.00/s` |
| 68 | `10590` | **Tinh Đao Tâm Pháp (Huyết Đao Tâm Pháp)** | Bất Lão Điện / Huyết Đao | Q3 | Âm (`yin`) | `54/25/3/43/42/37` | Liên Tục (Liên Trảm vô hạn); Đao Thuẫn (Phản 60%) | `T4` · `+1.00/s` |
| 69 | `10600` | **Liên Hoa Bảo Giám (Quỳ Hoa Bảo Điển)** | Bất Lão / Nhật Nguyệt | Q4 | Âm (`yin`) | `57/56/56/67/66/57` | Cực Ảnh (Né 100% 1 đòn/nhịp) | `T5` · `+1.45/s` |
| 70 | `10640` | **Thánh Hỏa Tâm Pháp** | Thánh Hỏa Giáo (Minh Giáo) | Q2 | Dương (`yang`) | `16/17/74/24/24/16` | Cường Thể (+HP); Cương Thể (+30 Căn Cốt) | `T3` · `+0.70/s` |
| 71 | `10641` | **Đại Quang Minh Quyền Tâm Pháp** | Thánh Hỏa Giáo (Minh Giáo) | Q3 | Dương (`yang`) | `32/26/77/45/45/32` | Tịnh Hóa (Giải Debuff); Phản Bản (Hồi HP mạnh) | `T4` · `+1.00/s` |
| 72 | `10642` | **Thánh Hỏa Tâm Quyết** | Thánh Hỏa Giáo (Minh Giáo) | Q4 | Dương (`yang`) | `55/38/80/75/74/55` | Hộ Vệ (Che đồng đội khi HP>20%) | `T5` · `+1.45/s` |
| 73 | `10650` | **Trang Chu Tiêu Dao Quyết** | Trường Xuân Cốc (Tiêu Dao) | Q2 | Nhu (`rou`) | `20/27/52/25/25/20` | Phản Bản (Hồi HP mạnh) | `T3` · `+0.70/s` |
| 74 | `10660` | **Thất Luật Quyết** | Trường Xuân Cốc (Tiêu Dao) | Q2 | Cương (`gang`) | `22/17/3/26/25/31` | Hồi Khí | `T3` · `+0.70/s` |
| 75 | `10670` | **Tam Thánh Quyết** | Trường Xuân Cốc (Tiêu Dao) | Q4 | Cương (`gang`) | `66/37/4/72/71/96` | Âm Luật (Hồi MP + Tịnh hóa); Phụ Trợ (Hiệp công) | `T5` · `+1.45/s` |
| 76 | `10690` | **Trang Chu Bắc Minh Công (Bắc Minh Thần Công)** | Trường Xuân Cốc (Tiêu Dao) | Q4 | Âm (`yin`) | `66/37/4/71/71/96` | Di Thần (+ST Ngoại/Nội) | `T5` · `+1.45/s` |
| 77 | `10700` | **Thiên Hạ Vô Ngã Công (Tiểu Vô Tướng Công)** | Trường Xuân Cốc (Tiêu Dao) | Q4 | Dương (`yang`) | `59/34/3/65/64/86` | Tứ Cực (+Tứ Duy) | `T5` · `+1.45/s` |
| 78 | `10720` | **Túy Đả Quân Sơn** | Cái Bang | Q2 | Cương (`gang`) | `30/17/3/26/24/21` | Khí Liệu (Hồi 5% HP) | `T3` · `+0.70/s` |
| 79 | `10730` | **Giáng Long Công** | Cái Bang | Q3 | Cương (`gang`) | `52/24/3/40/40/36` | Huyết Dũng (Chống chết 1 HP) | `T4` · `+1.00/s` |
| 80 | `10740` | **Huyền Môn Tâm Pháp** | Huyền Đao Môn | Q3 | Dương (`yang`) | `29/24/77/41/40/29` | Tĩnh Liệu (Hồi 25% HP/15% MP khi không có địch gần); Thần Hành (+Di chuyển) | `T4` · `+1.00/s` |
| 81 | `10750` | **Di Hoa Tâm Pháp** | Vô Song Đường (Di Hoa) | Q2 | Âm (`yin`) | `19/19/75/30/28/19` | Khí Liệu (Hồi 5% HP); Điều Khí (Hồi 5% MP) | `T3` · `+0.70/s` |
| 82 | `10751` | **Minh Ngọc Công** | Vô Song Đường (Di Hoa) | Q4 | Âm (`yin`) | `51/36/79/69/69/51` | Liệu Thương (Hồi 10% HP); Cố Thể (-10% ST nhận); Hộ Thể (MP đỡ 20% ST) | `T5` · `+1.45/s` |
| 83 | `10770` | **Vạn Độc Bí Truyền** | Vạn Độc Quật (Ngũ Độc) | Q2 | Độc (`du`) | `24/19/3/28/28/35` | Khí Liệu (Hồi 5% HP); Phòng Độc (-30% ST Độc) | `T3` · `+0.70/s` |
| 84 | `10780` | **Kim Dương Huyền Điển (Kim Xà Bí Điển)** | Vạn Độc / Kim Xà | Q4 | Độc (`du`) | `67/37/4/74/72/98` | Hộ Thể (MP đỡ 20% ST) | `T5` · `+1.45/s` |
| 85 | `10830` | **Cực Đạo Tâm Pháp** | Cực Đạo Kiếm Phái | Q3 | Âm (`yin`) | `37/25/3/42/42/54` | Tĩnh Liệu (Hồi 25% HP/15% MP khi không có địch gần) | `T4` · `+1.00/s` |
| 86 | `10840` | **Tham Hợp Tâm Pháp** | Mộ Dung Thế Gia | Q2 | Nhu (`rou`) | `16/17/74/25/24/16` | Tĩnh Liệu (Hồi 25% HP/15% MP khi không có địch gần) | `T3` · `+0.70/s` |
| 87 | `10841` | **Vật Chuyển Tinh Di (Đẩu Chuyển Tinh Di)** | Mộ Dung Thế Gia | Q4 | Nhu (`rou`) | `69/38/4/75/74/99` | Hộ Thể (MP đỡ 20% ST) | `T5` · `+1.45/s` |
| 88 | `10850` | **Thất Thải Độc Quyết** | Đường Môn | Q2 | Độc (`du`) | `24/19/3/28/28/35` | Phòng Độc (-30% ST Độc) | `T3` · `+0.70/s` |
| 89 | `10860` | **Quỹ Lạc Thiên La (Thiên La Quỷ Đạo)** | Đường Môn | Q3 | Độc (`du`) | `37/25/3/43/42/54` | Hộ Thể (MP đỡ 20% ST) | `T4` · `+1.00/s` |
| 90 | `10890` | **Thiên Cương Thánh Nho Công (Thiên Cương Đồng Tử Công)** | Đông Xưởng / Triều Đình | Q4 | Cương (`gang`) | `90/35/3/68/67/62` | Hộ Thể (MP đỡ 20% ST); Hộ Vệ (Che đồng đội khi HP>20%) | `T5` · `+1.45/s` |
| 91 | `10910` | **Thiếu Lâm Thượng Dương Công (Thiếu Lâm Cửu Dương)** | Thiếu Lâm Tự | Q3 | Dương (`yang`) | `28/24/77/40/40/28` | Thủ Hộ (Gánh 20% ST đồng đội) | `T4` · `+1.00/s` |
| 92 | `11100` | **Tam Phân Lục Nhâm Quyết (Tam Phân Quy Nguyên Khí)** | Giang Hồ Tuyệt Học | Q4 | Âm (`yin`) | `48/35/79/66/66/48` | Bàn Nhược (+ST theo số Debuff địch); Phụ Thương (+ST theo Nội) | `T5` · `+1.45/s` |
| 93 | `11180` | **Khinh Thân Tung Đề Thuật** | Khinh Công Tâm Pháp | Q1 | Nhu (`rou`) | `13/20/50/18/17/13` | Thiểm Tị (+10%×3 Né) | `T2` · `+0.50/s` |
| 94 | `11200` | **Thủy Thượng Phiêu** | Khinh Công Tâm Pháp | Q2 | Nhu (`rou`) | `20/28/52/25/25/20` | Cấp Tốc (-1 CD) | `T3` · `+0.70/s` |
| 95 | `11210` | **Nhất Vĩ Độ Giang** | Thiếu Lâm / Khinh Công | Q2 | Nhu (`rou`) | `22/29/52/28/27/22` | Thiểm Tị (+10%×3 Né) | `T3` · `+0.70/s` |
| 96 | `11220` | **Thất Tinh Bộ** | Đạo Gia / Khinh Công | Q3 | Nhu (`rou`) | `39/43/55/47/46/39` | Tật Thiểm (Né 100% 1 đòn) | `T4` · `+1.00/s` |
| 97 | `11230` | **Cô Hồng Nhập Hải** | Khinh Công Tuyệt Học | Q4 | Nhu (`rou`) | `58/57/56/67/67/58` | Tật Thiểm (Né 100% 1 đòn); Thân Pháp (+40 Thân Pháp) | `T5` · `+1.45/s` |
| 98 | `11240` | **Hồi Bạc Đạo Tức** | Đạo Gia / Đao Đạo | Q3 | Nhu (`rou`) | `40/26/3/46/45/59` | Khí Liệu (Hồi 5% HP) | `T4` · `+1.00/s` |
| 99 | `11250` | **Nguyệt Ẩm Đao (Tuyết Ẩm Cuồng Đao)** | Đao Đạo Tuyệt Học | Q4 | Âm (`yin`) | `71/39/4/76/76/103` | Hàn Khí (+Âm/-Dương); Hộ Thể (MP đỡ 20% ST) | `T5` · `+1.45/s` |
| 100 | `11390` | **Bách Độc Quyết** | Ngũ Độc / Miêu Cương | Q3 | Độc (`du`) | `40/26/3/46/45/59` | Độc Yên (+5 Độc) | `T4` · `+1.00/s` |
| 101 | `11391` | **Bách Độc Chân Kinh** | Ngũ Độc / Miêu Cương | Q4 | Độc (`du`) | `63/36/3/69/69/92` | Độc Tức (+ST lên địch trúng độc) | `T5` · `+1.45/s` |
| 102 | `11400` | **Hóa Công Nhập Địa (Hóa Công Đại Pháp)** | Tinh Túc / Nam Đẩu | Q3 | Độc (`du`) | `39/26/3/44/44/56` | Phá Huyền (Rút MP) | `T4` · `+1.00/s` |
| 103 | `11410` | **Độc Viêm Công** | Độc Môn | Q2 | Độc (`du`) | `23/18/3/29/27/34` | Cường hóa nội công nền | `T3` · `+0.70/s` |
| 104 | `11420` | **Khô Vinh Công** | Đại Lý / Cơ Sở Ngũ Hệ | Q1 | Âm (`yin`) | `13/12/2/17/16/19` | Phá Quân (+ST khi hạ địch) | `T2` · `+0.50/s` |
| 105 | `11430` | **Vạn Tượng Phân Không** | Cơ Sở Ngũ Hệ (Dương) | Q1 | Dương (`yang`) | `10/12/50/17/16/14` | Bạo Kích (30% ×1.5) | `T2` · `+0.50/s` |
| 106 | `11440` | **Hỏa Vân Phá Nhật** | Cơ Sở Ngũ Hệ (Cương) | Q1 | Cương (`gang`) | `10/12/50/16/16/14` | Tụ Tinh (Hồi HP) | `T2` · `+0.50/s` |
| 107 | `11450` | **Tư Thái Cổ** | Cơ Sở Ngũ Hệ (Nhu) | Q1 | Nhu (`rou`) | `10/12/50/17/16/14` | Nghịch Cảnh (Ít HP tăng ST) | `T2` · `+0.50/s` |
| 108 | `11460` | **Huyền Chu Dẫn** | Cơ Sở Ngũ Hệ (Độc) | Q1 | Độc (`du`) | `10/12/50/17/16/14` | Độc Tức (+ST lên địch trúng độc) | `T2` · `+0.50/s` |
| 109 | `12010` | **Vạn Tượng Sâm La** | Chí Tôn Tuyệt Học | Q5 | Nhu (`rou`) | `57/35/56/66/66/57` | Hộ Thể (MP đỡ 20% ST) | `T5` · `+1.85/s` |
| 110 | `12020` | **Huyền Vũ Chân Công** | Chí Tôn Tuyệt Học | Q4 | Nhu (`rou`) | `57/35/56/66/66/80` | Hộ Thể (MP đỡ 20% ST) | `T5` · `+1.45/s` |
| 111 | `12030` | **Bất Hoại Kim Thân** | Chí Tôn Tuyệt Học | Q4 | Cương (`gang`) | `57/35/56/66/66/80` | Hộ Thể (MP đỡ 20% ST) | `T5` · `+1.45/s` |

---

## 3. Hệ Thống 254 Chiêu Thức Võ Học, 199 Bị Động & 20 Mốc Thiên Hướng (*Giang Hồ Truyện 1*)

### 3.1. Bảng 20 Mốc Thiên Hướng (`xinfapianxiang`, Spells `20..39`) & Áo Nghĩa · Quán Thông

| Thiên Hướng | Mốc `30` (Tầng 1) | Mốc `70` (Tầng 2) | Mốc `130` (Tầng 3) | Mốc `150` (Vực Toàn Đội) |
|---|---|---|---|---|
| **Âm (`yin`)** | **Thực Cốt:** `+3%` ST | **Âm Thực:** `+6%` ST | **Chí Âm:** `+10%` ST | **Âm Vực:** Toàn đội `+10%` ST |
| **Nhu (`rou`)** | **Dĩ Nhu:** `-5%` ST nhận | **Khắc Cương:** `-10%` ST nhận | **Chí Nhu:** `-20%` ST nhận | **Nhu Vực:** Toàn đội `-20%` ST nhận |
| **Dương (`yang`)** | **Điều Khí:** Hồi `Nội×6` HP & MP/2s | **Hồi Sinh:** Hồi `Nội×12` HP, `×10` MP | **Chí Dương:** Hồi `Nội×18` HP, `×13` MP | **Dương Vực:** Toàn đội hưởng hồi Chí Dương |
| **Cương (`gang`)** | **Thối Lực:** `+5%` Bạo Kích | **Cự Lực:** `+10%` Bạo Kích | **Chí Cương:** `+15%` Bạo Kích | **Cương Vực:** Toàn đội `+15%` Bạo Kích |
| **Độc (`du`)** | **Phụ Độc:** `+Độc×3` ST phẳng | **Độc Táng:** `+Độc×6` ST phẳng | **Độc Vương:** Miễn Độc + `+Độc×9` ST | **Độc Vực:** Toàn đội hưởng Độc Vương; địch mất `Độc×5` HP/2s |

- **Quán Thông (`guantong_prototype` — `16,269` dòng nguồn GHT1):** Bản gốc GHT1 tiêm hiệu ứng phụ khi `(spellGroupId, mainXinfaGroupId)` khớp cặp; trong **`v3.4`**, `XinfaDeck.ts` dùng bộ `resolveGuantongForCast` chống cộng trùng (dedup theo nhóm) chỉ thưởng sát thương / tỷ lệ bạo kích / xuyên giáp và **không bật `EXCHANGE_PIANXIANG` trên Tâm Pháp**.
- **Áo Nghĩa (`xinfaaoyi` — bản gốc `1` bản ghi):** **Đối Tửu Đương Ca** (`Thanh Liên Kiếm Ca [10271]` + `Tam Bôi Thổ Nhiên Khí [10020]` -> Hiệu ứng `8010`: uống rượu trong trận cộng thêm sát thương võ học Dương/Cương và tăng Thân Pháp + Né Tránh). Trong `v3.2`, hệ Áo Nghĩa được mở rộng thành bộ cộng hưởng khi sở hữu & mở Nút Gốc đồng thời các Tâm Pháp tương ứng.

### 3.2. Toàn Bộ 254 Chiêu Thức Võ Học Trích Xuất Từ 130 Trang `talent_graph` (Phân Theo 6 Tinh Thông Vũ Khí)

#### Kiếm Thuật (`kiem`) — `59` Chiêu Thức

| ID | Tên Chiêu Thức (Việt Hóa) | Tâm Pháp / Trang Cây | Hệ | Phẩm | MP / CD (`×2s`) | Phá/Đỡ | Hệ Số Sát Thương Gốc (`baseValue/10000`) | Hiệu Ứng Kèm Theo |
|---:|---|---|---|---:|---|---|---|
| `1002000` | **Triệu Khách Mạn Hồ Anh** | Tam Bôi Thổ Nhiên Khí, Bạch Thủ Thái Huyền Kinh | `gang` | Q0 | `29` / `2s` | `66/16` | Ngoại `0.84×` + Nội `0.42×` (3 nhịp) | Tụ Tinh (Hồi HP), Liên Kích (+10%×3) |
| `1002010` | **Ngô Câu Sương Tuyết Minh** | Tam Bôi Thổ Nhiên Khí, Bạch Thủ Thái Huyền Kinh | `gang` | Q1 | `57` / `4s` | `46/96` | Ngoại `0.88×` + Nội `0.44×` (2 nhịp) | Thần Hành (+Di chuyển) |
| `1002020` | **Thiên Lý Bất Lưu Hành** | Tam Bôi Thổ Nhiên Khí, Bạch Thủ Thái Huyền Kinh | `gang` | Q4 | `387` / `8s` | `132/182` | Ngoại `0.96×` + Nội `0.48×` (1 nhịp) | Giác Đấu (Kết liễu <10% HP), Bối Thứ (+ST sau lưng) |
| `1002030` | **Ngũ Nhạc Đảo Vi Khinh** | Tam Bôi Thổ Nhiên Khí, Bạch Thủ Thái Huyền Kinh | `gang` | Q2 | `113` / `6s` | `86/86` | Ngoại `0.64×` + Nội `0.32×` (2 nhịp) | Thủ Nguyên (-15% ST nhận) |
| `1003000` | **Tam Hoàn Sáo Nguyệt** | Bí Kíp Độc Lập (Trang 101) | `rou` | Q1 | `55` / `2s` | `96/46` | Ngoại `0.85×` + Nội `0.43×` (1 nhịp) | Tê Liệt (+ST theo Thân) |
| `1003010` | **Tam Tài Hóa Sinh** | Bí Kíp Độc Lập (Trang 101) | `rou` | Q2 | `113` / `6s` | `82/82` | Hỗ trợ / Buff (0%) | Thủ Khuyết (Hộ vệ) |
| `1004000` | **Tật Phong Trục Ảnh** | Bí Kíp Độc Lập (Trang 102) | `yin` | Q1 | `55` / `2s` | `96/46` | Ngoại `0.74×` + Nội `0.38×` (2 nhịp) | — |
| `1004010` | **Phong Cuồng Vũ Cấp** | Bí Kíp Độc Lập (Trang 102) | `yin` | Q2 | `109` / `4s` | `126/76` | Ngoại `0.90×` + Nội `0.45×` (3 nhịp) | — |
| `1109000` | **Đấu Tửu Yêu Nguyệt Kiếm** | Bí Kíp Độc Lập (Trang 121) | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.43×` + Nội `0.85×` (1 nhịp) | Ẩm Tửu (+ST theo Tửu Nghệ) |
| `1109010` | **Thừa Phong Phá Lãng Kiếm** | Bí Kíp Độc Lập (Trang 121) | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.36×` + Nội `0.71×` (1 nhịp) | Ẩm Tửu (+ST theo Tửu Nghệ), Tê Liệt (+ST theo Thân) |
| `1109020` | **Xuân Phong Đắc Ý Kiếm** | Bí Kíp Độc Lập (Trang 121) | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.25×` + Nội `0.50×` (5 nhịp) | Ẩm Tửu (+ST theo Tửu Nghệ) |
| `1113000` | **Trí Kiếm Bình Bát Phương** | Bí Kíp Độc Lập (Trang 125) | `yang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.36×` + Nội `0.72×` (3 nhịp) | Liên Kích (+10%×3), Thiểm Tị (+10%×3 Né) |
| `1113010` | **Nhân Kiếm Chấn Âm Dương** | Bí Kíp Độc Lập (Trang 125) | `yang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.37×` + Nội `0.74×` (1 nhịp) | Vô Thị (Xuyên Phòng), Trọng Kích (20% ×1.8) |
| `1113020` | **Dũng Kiếm Trảm Thiên Cương** | Bí Kíp Độc Lập (Trang 125) | `yang` | Q4 | `450` / `8s` | `168/218` | Ngoại `0.26×` + Nội `0.54×` (2 nhịp) | Giác Đấu (Kết liễu <10% HP), Vô Thị (Xuyên Phòng), Bạo Kích (30% ×1.5) |
| `1024000` | **Hữu Phượng Lai Nghi** | Kiếm Tông Tâm Pháp (Hoa Sơn), Hạo Anh Thần Công (Tử Hà) | `yang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.84×` + Nội `0.44×` (4 nhịp) | Truy Kích (+10%×3) |
| `1024010` | **Bạch Vân Xuất Tụ** | Kiếm Tông Tâm Pháp (Hoa Sơn), Hạo Anh Thần Công (Tử Hà) | `yang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.90×` + Nội `0.45×` (3 nhịp) | Truy Kích (+10%×3), Phá Trán (×1.5 Bạo) |
| `1024020` | **Kim Ngọc Mãn Đường** | Kiếm Tông Tâm Pháp (Hoa Sơn), Hạo Anh Thần Công (Tử Hà) | `yang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.81×` + Nội `0.39×` (3 nhịp) | Truy Kích (+10%×3), Tụ Tinh (Hồi HP) |
| `1024030` | **Thiên Thân Đảo Huyền** | Kiếm Tông Tâm Pháp (Hoa Sơn), Hạo Anh Thần Công (Tử Hà) | `yang` | Q4 | `387` / `8s` | `132/182` | Ngoại `0.84×` + Nội `0.42×` (1 nhịp) | Trọng Kích (20% ×1.8) |
| `1025000` | **Lăng Phong Dẫn Kiếm** | Tam Tuyệt Chân Khí (Hỗn Nguyên) | `yang` | Q2 | `94` / `2s` | `72/122` | Ngoại `0.37×` + Nội `0.74×` (1 nhịp) | Kiếm Khí (DoT) |
| `1025010` | **Vân Đoạn Tần Lĩnh** | Tam Tuyệt Chân Khí (Hỗn Nguyên) | `yang` | Q4 | `387` / `8s` | `132/182` | Ngoại `0.27×` + Nội `0.54×` (1 nhịp) | Kiếm Khí (DoT), Bạo Khí (Nổ Khí Kình) |
| `1025020` | **Tam Tuyệt Kiếm Khí** | Tam Tuyệt Chân Khí (Hỗn Nguyên) | `yang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.36×` + Nội `0.75×` (3 nhịp) | Kiếm Khí (DoT), Phá Thuẫn |
| `1026000` | **Độc Cô Cửu Kiếm (Cửu Kiếm)** | Bí Kíp Độc Lập (Trang 303) | `gang` | Q4 | `700` / `8s` | `168/218` | Ngoại `1.00×` + Nội `0.60×` (5 nhịp) | Phá Chiêu (+25%/-25%), Phá Thuẫn |
| `1029000` | **Nhiễu Chỉ Nhu Kiếm** | Hiến Minh Thần Công (Thiếu Dương) | `rou` | Q2 | `98` / `4s` | `122/72` | Ngoại `0.44×` + Nội `0.89×` (1 nhịp) | Phản Thương (8%) |
| `1029010` | **Thần Môn Thập Tam Kiếm** | Hiến Minh Thần Công (Thiếu Dương) | `rou` | Q3 | `195` / `6s` | `152/102` | Ngoại `0.46×` + Nội `0.92×` (1 nhịp) | Phản Đạn (13%) |
| `1033000` | **Nhất Khí Hóa Tam Thanh** | Thái Cực Thần Công | `rou` | Q3 | `214` / `8s` | `114/114` | Ngoại `0.28×` + Nội `0.52×` (4 nhịp) | — |
| `1033010` | **Chân Võ Thất Tiệt** | Thái Cực Thần Công | `rou` | Q4 | `445` / `10s` | `146/146` | Ngoại `0.28×` + Nội `0.56×` (2 nhịp) | Thủ Nguyên (-15% ST nhận), Liêu Nguyên (Hồi HP/MP +10% ST) |
| `1040000` | **Ngọc Thanh Kiếm Pháp** | Thái Nhạc Tâm Pháp, Thái Thanh Cương Khí | `yin` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.30×` + Nội `0.60×` (2 nhịp) | Truy Kích (+10%×3) |
| `1040010` | **Thượng Thanh Kiếm Pháp** | Thái Nhạc Tâm Pháp, Thái Thanh Cương Khí | `yin` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.36×` + Nội `0.72×` (4 nhịp) | Truy Kích (+10%×3) |
| `1040020` | **Thái Thanh Kiếm Pháp** | Thái Nhạc Tâm Pháp, Thái Thanh Cương Khí | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.30×` + Nội `0.65×` (5 nhịp) | Truy Kích (+10%×3) |
| `1041000` | **Ảnh Vũ Kiếm** | Phiêu Diểu Tâm Pháp, Vô Tướng Thần Công | `gang` | Q2 | `94` / `2s` | `72/122` | Ngoại `0.69×` + Nội `0.33×` (3 nhịp) | Tụ Tinh (Hồi HP) |
| `1041010` | **Huyễn Ảnh Kiếm** | Phiêu Diểu Tâm Pháp, Vô Tướng Thần Công | `gang` | Q3 | `188` / `4s` | `102/152` | Ngoại `0.67×` + Nội `0.67×` (1 nhịp) | Phá Trán (×1.5 Bạo) |
| `1041020` | **Vô Tướng Vô Ngã Kiếm** | Phiêu Diểu Tâm Pháp, Vô Tướng Thần Công | `gang` | Q4 | `387` / `8s` | `132/182` | Ngoại `0.63×` + Nội `0.63×` (1 nhịp) | Vô Thị (Xuyên Phòng) |
| `1042000` | **Truy Phong Trục Lãng** | Tuyết Sơn Tâm Pháp, Tam Nguyên Quy Nhất | `yin` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.74×` + Nội `0.37×` (1 nhịp) | Thiểm Tị (+10%×3 Né) |
| `1042010` | **Nộ Triều Hàn Đào** | Tuyết Sơn Tâm Pháp, Tam Nguyên Quy Nhất | `yin` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.90×` + Nội `0.45×` (5 nhịp) | Thủ Nguyên (-15% ST nhận) |
| `1042020` | **Tu Di Huyễn Ảnh** | Tuyết Sơn Tâm Pháp, Tam Nguyên Quy Nhất | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.50×` + Nội `0.25×` (5 nhịp) | Thần Hành (+Di chuyển), Hỗn Loạn |
| `1043000` | **Thương Tùng Nghênh Khách** | Thượng Thanh Cung Tâm Pháp, Thiên La Chân Khí | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.42×` + Nội `0.86×` (2 nhịp) | Điệp Thương |
| `1043010` | **Hạc Lệ Cửu Tiêu** | Thượng Thanh Cung Tâm Pháp, Thiên La Chân Khí | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.44×` + Nội `0.89×` (1 nhịp) | Điệp Thương |
| `1043020` | **Tùng Phong Kiếm** | Thượng Thanh Cung Tâm Pháp, Thiên La Chân Khí | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.24×` + Nội `0.52×` (4 nhịp) | Điệp Thương, Tịnh Hóa (Giải Debuff) |
| `1044000` | **Kim Đỉnh Kiếm Thuật** | Cô Xạ Tâm Pháp, Huyền Môn Thanh Khí, Cô Xạ Thuần Dương Công | `yang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.85×` + Nội `0.45×` (5 nhịp) | Thụ Thương (Chảy máu) |
| `1044010` | **Lưu Vân Kiếm Thuật** | Cô Xạ Tâm Pháp, Huyền Môn Thanh Khí, Cô Xạ Thuần Dương Công | `yang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.88×` + Nội `0.44×` (4 nhịp) | Tê Liệt (+ST theo Thân) |
| `1044020` | **Viên Kích Kiếm Thuật** | Cô Xạ Tâm Pháp, Huyền Môn Thanh Khí, Cô Xạ Thuần Dương Công | `yang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.92×` + Nội `0.46×` (1 nhịp) | Tất Trúng |
| `1044030` | **Thám Hải Thủ Châu** | Cô Xạ Tâm Pháp, Huyền Môn Thanh Khí, Cô Xạ Thuần Dương Công | `yang` | Q4 | `408` / `8s` | `134/184` | Ngoại `0.96×` + Nội `0.48×` (4 nhịp) | Tật Thiểm (Né 100% 1 đòn) |
| `1045000` | **Phù Phong Kiếm** | Thương Sơn Tâm Pháp, Thiên Nhận Sơn Quyết | `rou` | Q1 | `55` / `2s` | `96/46` | Ngoại `0.84×` + Nội `0.42×` (6 nhịp) | Di Vị |
| `1045010` | **Hồi Lưu Kiếm** | Thương Sơn Tâm Pháp, Thiên Nhận Sơn Quyết | `rou` | Q2 | `109` / `4s` | `126/76` | Ngoại `0.90×` + Nội `0.42×` (6 nhịp) | Thần Hành (+Di chuyển) |
| `1045020` | **Hồi Phong Vũ Liễu** | Thương Sơn Tâm Pháp, Thiên Nhận Sơn Quyết | `rou` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.90×` + Nội `0.48×` (6 nhịp) | Phá Trán (×1.5 Bạo), Bối Thứ (+ST sau lưng) |
| `1046000` | **Ngọc Tỉnh Thiên Trì** | Thiết Kiếm Tâm Pháp, Thương Trạch Chân Khí (Hàn Băng) | `yin` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.44×` + Nội `0.84×` (4 nhịp) | Điệp Nhận (+3%×3) |
| `1046010` | **Điệp Thúy Phù Thanh** | Thiết Kiếm Tâm Pháp, Thương Trạch Chân Khí (Hàn Băng) | `yin` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.31×` + Nội `0.62×` (1 nhịp) | Phụ Thương (+ST theo Nội) |
| `1046020` | **Thiên Cổ Nhân Long** | Thiết Kiếm Tâm Pháp, Thương Trạch Chân Khí (Hàn Băng) | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.46×` + Nội `0.92×` (2 nhịp) | Đống Thương, Toái Giáp (-60 Căn) |
| `1050000` | **Thiên Hà Đảo Huyền** | Thiên Hà Chính Tông | `rou` | Q1 | `55` / `2s` | `96/46` | Ngoại `0.44×` + Nội `0.84×` (4 nhịp) | Đoạn Mạch (-90% Hồi máu) |
| `1050010` | **Bát Môn Phục Địa** | Thiên Hà Chính Tông | `rou` | Q2 | `113` / `6s` | `126/76` | Ngoại `0.46×` + Nội `0.92×` (1 nhịp) | Hộ Thuẫn (Khiên) |
| `1051000` | **Thái U Thuật** | Bí Kíp Độc Lập (Trang 1901) | `yang` | Q1 | `59` / `6s` | `80/80` | Hỗ trợ / Buff (0%) | Tinh Tế, Thôn Thiên (Hút 60% HP) |
| `1052000` | **Khí Kiếm** | Tâm Kiếm | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.84×` + Nội `0.44×` (4 nhịp) | Thiểm Tị (+10%×3 Né) |
| `1052010` | **Ý Kiếm** | Tâm Kiếm | `gang` | Q3 | `188` / `4s` | `102/152` | Ngoại `0.90×` + Nội `0.45×` (3 nhịp) | Thiểm Tị (+10%×3 Né), Hư Thực (Phản kích chắc Bạo 1.5×) |
| `1053000` | **Phong Bạn Lưu Vân** | Quy Vân Tâm Pháp, Bạch Vân Phi Tiên Kình | `yang` | Q2 | `98` / `4s` | `72/122` | Ngoại `0.39×` + Nội `0.77×` (1 nhịp) | Kiếm Khí (DoT), Vô Thị (Xuyên Phòng) |
| `1053010` | **Hoàng Tuyền Lộ Tận** | Quy Vân Tâm Pháp, Bạch Vân Phi Tiên Kình | `yang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.38×` + Nội `0.74×` (2 nhịp) | Vô Thị (Xuyên Phòng), Tục Chiến (Reset CD khi hạ địch) |
| `1053020` | **Thiên Ngoại Trích Tinh (Thiên Ngoại Phi Tiên)** | Quy Vân Tâm Pháp, Bạch Vân Phi Tiên Kình | `yang` | Q4 | `700` / `8s` | `168/218` | Ngoại `0.39×` + Nội `0.78×` (3 nhịp) | Vô Thị (Xuyên Phòng), Tất Trúng |
| `1083000` | **Thiên Tình Kiếm Nhu** | Cực Đạo Tâm Pháp | `yin` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.34×` + Nội `0.68×` (1 nhịp) | Liên Kích (+10%×3) |
| `1083010` | **Thiên Linh Kiếm Huyễn** | Cực Đạo Tâm Pháp | `yin` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.33×` + Nội `0.63×` (3 nhịp) | Liên Kích (+10%×3) |
| `1083020` | **Thiên Đạo Kiếm Uyên** | Cực Đạo Tâm Pháp | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.46×` + Nội `0.92×` (1 nhịp) | Liên Kích (+10%×3) |

#### Đao Pháp (`dao`) — `41` Chiêu Thức

| ID | Tên Chiêu Thức (Việt Hóa) | Tâm Pháp / Trang Cây | Hệ | Phẩm | MP / CD (`×2s`) | Phá/Đỡ | Hệ Số Sát Thương Gốc (`baseValue/10000`) | Hiệu Ứng Kèm Theo |
|---:|---|---|---|---:|---|---|---|
| `1006000` | **Bát Quái Đao Pháp** | Bí Kíp Độc Lập (Trang 104) | `rou` | Q1 | `55` / `2s` | `96/46` | Ngoại `0.43×` + Nội `0.85×` (1 nhịp) | — |
| `1006010` | **Thôi Thiên Hiến Ấn** | Bí Kíp Độc Lập (Trang 104) | `rou` | Q2 | `109` / `4s` | `126/76` | Ngoại `0.44×` + Nội `0.88×` (2 nhịp) | — |
| `1007000` | **Nghênh Phong Hồi Kích** | Bí Kíp Độc Lập (Trang 105) | `yin` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.84×` + Nội `0.42×` (3 nhịp) | Thụ Thương (Chảy máu) |
| `1007010` | **Toàn Phong Trảm Cức** | Bí Kíp Độc Lập (Trang 105) | `yin` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.62×` + Nội `0.31×` (1 nhịp) | Phá Giáp (-20 Căn×4), Tê Liệt (+ST theo Thân) |
| `1008000` | **Lực Phách Hoa Sơn** | Bí Kíp Độc Lập (Trang 106) | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.85×` + Nội `0.43×` (1 nhịp) | Đoạn Mạch (-90% Hồi máu) |
| `1008010` | **Ngũ Hổ Đoạn Môn** | Bí Kíp Độc Lập (Trang 106) | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.78×` + Nội `0.36×` (6 nhịp) | Bạo Kích (30% ×1.5) |
| `1112000` | **Nguyệt Khái Hàn Tuyền** | Nguyệt Ẩm Đao (Tuyết Ẩm Cuồng Đao) | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.38×` + Nội `0.74×` (2 nhịp) | Phá Giáp (-20 Căn×4) |
| `1112010` | **Ngạo Hàn Lục Tuyệt** | Nguyệt Ẩm Đao (Tuyết Ẩm Cuồng Đao) | `yin` | Q4 | `700` / `8s` | `160/210` | Ngoại `0.38×` + Nội `0.77×` (1 nhịp) | Đoạn Mạch (-90% Hồi máu), Giác Đấu (Kết liễu <10% HP), Phụ Thương (+ST theo Nội) |
| `1059000` | **Thác Thiên Đoạn Nhận** | Tinh Đao Tâm Pháp (Huyết Đao Tâm Pháp) | `yin` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.76×` + Nội `0.36×` (4 nhịp) | Bạo Kích (30% ×1.5) |
| `1059010` | **Ngạo Chiến Bát Phương** | Tinh Đao Tâm Pháp (Huyết Đao Tâm Pháp) | `yin` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.78×` + Nội `0.39×` (3 nhịp) | Phá Trán (×1.5 Bạo) |
| `1059020` | **Hoành Qua Trung Nguyên** | Tinh Đao Tâm Pháp (Huyết Đao Tâm Pháp) | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.74×` + Nội `0.38×` (2 nhịp) | Thị Huyết (Hút 15% HP) |
| `1061000` | **Bách Khí Hàn Sương** | Bí Kíp Độc Lập (Trang 2802) | `yin` | Q1 | `55` / `2s` | `96/46` | Ngoại `0.44×` + Nội `0.84×` (4 nhịp) | Tổn Mạch (-45% Hồi máu) |
| `1061010` | **Lý Sương Băng Chí** | Bí Kíp Độc Lập (Trang 2802) | `yin` | Q3 | `188` / `4s` | `152/102` | Ngoại `0.44×` + Nội `0.88×` (2 nhịp) | — |
| `1061020` | **Phong Lôi Thần Kích** | Bí Kíp Độc Lập (Trang 2802) | `yin` | Q4 | `393` / `6s` | `184/134` | Ngoại `0.40×` + Nội `0.80×` (2 nhịp) | Đoạn Mạch (-90% Hồi máu) |
| `1074000` | **Đao Phân Vô Vọng** | Huyền Môn Tâm Pháp | `rou` | Q1 | `55` / `2s` | `96/46` | Ngoại `0.85×` + Nội `0.43×` (1 nhịp) | Phản Thương (8%) |
| `1074010` | **Thần Quỷ Mạc Trắc** | Huyền Môn Tâm Pháp | `rou` | Q2 | `109` / `4s` | `126/76` | Ngoại `0.89×` + Nội `0.44×` (1 nhịp) | — |
| `1074020` | **Huyền Đao Hóa Sinh** | Huyền Môn Tâm Pháp | `rou` | Q3 | `216` / `6s` | `156/106` | Ngoại `0.78×` + Nội `0.42×` (6 nhịp) | Cương Thể (+30 Căn Cốt) |
| `1075000` | **Trích Diệp Phi Hoa** | Di Hoa Tâm Pháp, Minh Ngọc Công | `rou` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.75×` + Nội `0.36×` (3 nhịp) | Phản Thương (8%) |
| `1075010` | **Di Hoa Tiếp Mộc** | Di Hoa Tâm Pháp, Minh Ngọc Công | `rou` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.88×` + Nội `0.44×` (2 nhịp) | Phản Đạn (13%), Na Di (Chia ST) |
| `1075020` | **Khô Mộc Sinh Hoa** | Di Hoa Tâm Pháp, Minh Ngọc Công | `rou` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.50×` + Nội `0.25×` (5 nhịp) | Phản Chấn (20%), Phụ Thương (+ST theo Nội), Cương Khí (AoE quanh thân) |
| `1076000` | **Phong Cuồng Vũ Cấp (Đao)** | Bí Kíp Độc Lập (Trang 3501) | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.84×` + Nội `0.44×` (4 nhịp) | Điệp Nhận (+3%×3) |
| `1076010` | **Mạt Lộ Tà Dương** | Bí Kíp Độc Lập (Trang 3501) | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.89×` + Nội `0.44×` (1 nhịp) | — |
| `1076020` | **Trường Hà Lạc Nhật** | Bí Kíp Độc Lập (Trang 3501) | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.92×` + Nội `0.46×` (2 nhịp) | Trọng Kích (20% ×1.8) |
| `1080000` | **Kim Ô Đao** | Bí Kíp Độc Lập (Trang 3801) | `rou` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.85×` + Nội `0.43×` (1 nhịp) | Liên Kích (+10%×3) |
| `1080010` | **Giảo Lãng Đao** | Bí Kíp Độc Lập (Trang 3801) | `rou` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.88×` + Nội `0.44×` (2 nhịp) | Liên Kích (+10%×3) |
| `1080020` | **Hủ Tâm Đao** | Bí Kíp Độc Lập (Trang 3801) | `rou` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.92×` + Nội `0.48×` (4 nhịp) | Liên Kích (+10%×3) |
| `1080050` | **Thần Long Định Phương Đao** | Bí Kíp Độc Lập (Trang 3801) | `rou` | Q4 | `387` / `8s` | `132/182` | Ngoại `0.84×` + Nội `0.42×` (6 nhịp) | Liên Kích (+10%×3) |
| `1092000` | **Thiên Mục Chiêu Huy** | Bí Kíp Độc Lập (Trang 3802) | `gang` | Q1 | `55` / `2s` | `51/51` | Ngoại `0.43×` + Nội `0.85×` (1 nhịp) | Tê Liệt (+ST theo Thân) |
| `1092010` | **Nhật Nguyệt Đồng Thiên** | Bí Kíp Độc Lập (Trang 3802) | `gang` | Q2 | `109` / `4s` | `85/85` | Ngoại `0.44×` + Nội `0.89×` (1 nhịp) | Tê Liệt (+ST theo Thân), Thụ Thương (Chảy máu) |
| `1092020` | **Thời Thừa Lục Long** | Bí Kíp Độc Lập (Trang 3802) | `gang` | Q3 | `216` / `6s` | `113/113` | Ngoại `0.46×` + Nội `0.92×` (1 nhịp) | Tê Liệt (+ST theo Thân), Bạo Kích (30% ×1.5) |
| `1092030` | **Xích Long Ma Ha Đao Phổ** | Bí Kíp Độc Lập (Trang 3802) | `gang` | Q4 | `700` / `8s` | `160/210` | Ngoại `0.48×` + Nội `0.96×` (1 nhịp) | Tê Liệt (+ST theo Thân) |
| `1087000` | **Kỳ Môn Tam Tài Đao** | Bí Kíp Độc Lập (Trang 4301) | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.92×` + Nội `0.46×` (2 nhịp) | Cát Liệt (Mất máu khi di chuyển) |
| `1090000` | **Miên Lý Tàng Châm** | Bí Kíp Độc Lập (Trang 4601) | `yin` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.85×` + Nội `0.43×` (1 nhịp) | Toái Giáp (-60 Căn) |
| `1090010` | **Hạc Tường Tử Cái** | Bí Kíp Độc Lập (Trang 4601) | `yin` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.89×` + Nội `0.44×` (1 nhịp) | — |
| `1090020` | **Thiên Cân Trụy Địa** | Bí Kíp Độc Lập (Trang 4601) | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.78×` + Nội `0.42×` (6 nhịp) | Trệ Khí |
| `1121000` | **Lưỡng Nghi Sơ Phân** | Hồi Bạc Đạo Tức | `rou` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.42×` + Nội `0.86×` (2 nhịp) | Thụ Thương (Chảy máu) |
| `1121010` | **Tứ Tượng Luân Hồi** | Hồi Bạc Đạo Tức | `rou` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.44×` + Nội `0.88×` (2 nhịp) | Thủ Nguyên (-15% ST nhận) |
| `1121020` | **Vạn Vật Oát Lưu** | Hồi Bạc Đạo Tức | `rou` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.40×` + Nội `0.80×` (2 nhịp) | Lục Họa |
| `1122000` | **Bạch Nhận Hóa Thước** | Bí Kíp Độc Lập (Trang 5002) | `rou` | Q2 | `98` / `4s` | `82/82` | Ngoại `0.88×` + Nội `0.44×` (4 nhịp) | Thụ Thương (Chảy máu) |
| `1122010` | **Xích Sắc Phi Vân** | Bí Kíp Độc Lập (Trang 5002) | `rou` | Q3 | `206` / `6s` | `114/114` | Ngoại `0.92×` + Nội `0.46×` (2 nhịp) | Toái Giáp (-60 Căn) |
| `1122020` | **Minh Hồng Kinh Thiên** | Bí Kíp Độc Lập (Trang 5002) | `rou` | Q4 | `387` / `8s` | `142/142` | Ngoại `0.77×` + Nội `0.38×` (1 nhịp) | Trọng Thương (DoT), Thần Hành (+Di chuyển) |

#### Thương Côn (`con`) — `29` Chiêu Thức

| ID | Tên Chiêu Thức (Việt Hóa) | Tâm Pháp / Trang Cây | Hệ | Phẩm | MP / CD (`×2s`) | Phá/Đỡ | Hệ Số Sát Thương Gốc (`baseValue/10000`) | Hiệu Ứng Kèm Theo |
|---:|---|---|---|---:|---|---|---|
| `1013000` | **Phi Vân Đoạn** | Bách Chiến Lệnh, Công Phá Lang (Sát Phá Lang) | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.74×` + Nội `0.37×` (1 nhịp) | Phá Giáp (-20 Căn×4) |
| `1013020` | **Mãnh Hổ Liệt Thạch** | Bách Chiến Lệnh, Công Phá Lang (Sát Phá Lang) | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.81×` + Nội `0.39×` (3 nhịp) | Phá Giáp (-20 Căn×4) |
| `1013010` | **Kim Qua Ngâm** | Bách Chiến Lệnh, Công Phá Lang (Sát Phá Lang) | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.75×` + Nội `0.40×` (5 nhịp) | Phá Giáp (-20 Căn×4) |
| `1013030` | **Xuyên Vân Xạ Nhật** | Bách Chiến Lệnh, Công Phá Lang (Sát Phá Lang) | `gang` | Q4 | `387` / `8s` | `132/182` | Ngoại `0.77×` + Nội `0.38×` (1 nhịp) | Phá Giáp (-20 Căn×4), Bạo Kích (30% ×1.5) |
| `1014000` | **Phá Phủ Trầm Chu** | Bí Kíp Độc Lập (Trang 112) | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.75×` + Nội `0.36×` (3 nhịp) | Phá Giáp (-20 Căn×4) |
| `1014010` | **Lực Bạt Sơn Hà** | Bí Kíp Độc Lập (Trang 112) | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.71×` + Nội `0.36×` (1 nhịp) | Phá Giáp (-20 Căn×4), Tiễn Xạ (Lan 1 ô) |
| `1014020` | **Bá Vương Biệt Cơ** | Bí Kíp Độc Lập (Trang 112) | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.76×` + Nội `0.36×` (4 nhịp) | Phá Giáp (-20 Căn×4), Trọng Kích (20% ×1.8) |
| `1023000` | **Kinh Thế Nhất Thương** | Bí Kíp Độc Lập (Trang 201) | `gang` | Q4 | `700` / `8s` | `160/210` | Ngoại `0.76×` + Nội `0.38×` (2 nhịp) | — |
| `1036000` | **Tu Di Côn** | Bí Kíp Độc Lập (Trang 703) | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.43×` + Nội `0.85×` (1 nhịp) | Phá Giáp (-20 Căn×4) |
| `1036010` | **Thiền Ý Tự Tại Côn** | Bí Kíp Độc Lập (Trang 703) | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.45×` + Nội `0.90×` (5 nhịp) | Phá Giáp (-20 Căn×4) |
| `1036020` | **Phục Ma Côn Pháp** | Bí Kíp Độc Lập (Trang 703) | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.26×` + Nội `0.52×` (1 nhịp) | Phá Giáp (-20 Căn×4) |
| `1063000` | **Bách Biến Lăng Hành** | Bí Kíp Độc Lập (Trang 2902) | `yang` | Q1 | `55` / `2s` | `56/56` | Ngoại `0.33×` + Nội `0.69×` (3 nhịp) | Phá Giáp (-20 Căn×4) |
| `1063010` | **Phong Quyển Tàn Vân (Côn)** | Bí Kíp Độc Lập (Trang 2902) | `yang` | Q2 | `109` / `4s` | `86/86` | Ngoại `0.36×` + Nội `0.72×` (2 nhịp) | Phá Giáp (-20 Căn×4) |
| `1063020` | **Tinh Hỏa Liêu Nguyên** | Bí Kíp Độc Lập (Trang 2902) | `yang` | Q3 | `216` / `6s` | `116/116` | Ngoại `0.36×` + Nội `0.75×` (3 nhịp) | Phá Giáp (-20 Căn×4) |
| `1063030` | **Càn Khôn Nhất Khí** | Bí Kíp Độc Lập (Trang 2902) | `yang` | Q4 | `387` / `8s` | `142/142` | Ngoại `0.40×` + Nội `0.76×` (4 nhịp) | Phá Giáp (-20 Căn×4) |
| `1072000` | **Sơ Định Động Đình (Đả Cẩu Bổng)** | Túy Đả Quân Sơn | `gang` | Q4 | `450` / `8s` | `178/178` | Ngoại `0.24×` + Nội `0.54×` (6 nhịp) | Đoạn Mạch (-90% Hồi máu), Huyễn Vựng (Choáng), Hỗn Loạn |
| `1123000` | **Bách Điểu Triều Phượng** | Bí Kíp Độc Lập (Trang 5101) | `yang` | Q1 | `55` / `2s` | `56/56` | Ngoại `0.35×` + Nội `0.70×` (5 nhịp) | Phá Giáp (-20 Căn×4) |
| `1123010` | **Thất Thám Bàn Long** | Bí Kíp Độc Lập (Trang 5101) | `yang` | Q2 | `109` / `4s` | `86/86` | Ngoại `0.30×` + Nội `0.60×` (3 nhịp) | Phá Giáp (-20 Căn×4) |
| `1123020` | **Thương Định Trung Nguyên** | Bí Kíp Độc Lập (Trang 5101) | `yang` | Q3 | `216` / `6s` | `116/116` | Ngoại `0.35×` + Nội `0.75×` (5 nhịp) | — |
| `1124000` | **Phong Sương Toái Ảnh** | Bí Kíp Độc Lập (Trang 5102) | `yang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.68×` + Nội `0.34×` (2 nhịp) | Phá Giáp (-20 Căn×4) |
| `1124010` | **Vũ Hịch Trì Nhật** | Bí Kíp Độc Lập (Trang 5102) | `yang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.50×` + Nội `0.24×` (2 nhịp) | Phá Giáp (-20 Căn×4) |
| `1124020` | **Linh Vân Phục Hy** | Bí Kíp Độc Lập (Trang 5102) | `yang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.74×` + Nội `0.38×` (2 nhịp) | Phá Giáp (-20 Căn×4), Tất Trúng |
| `1125000` | **Tam Quân Dụng Mệnh** | Bí Kíp Độc Lập (Trang 5103) | `yang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.37×` + Nội `0.74×` (1 nhịp) | Phá Giáp (-20 Căn×4) |
| `1125010` | **Lục Hợp Uy Dương** | Bí Kíp Độc Lập (Trang 5103) | `yang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.30×` + Nội `0.58×` (2 nhịp) | Phá Giáp (-20 Căn×4) |
| `1125020` | **Bát Hoang Tung Hoành** | Bí Kíp Độc Lập (Trang 5103) | `yang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.38×` + Nội `0.74×` (2 nhịp) | Phá Giáp (-20 Căn×4), Tê Liệt (+ST theo Thân) |
| `1126000` | **Dạ Minh Chiến Ca** | Bí Kíp Độc Lập (Trang 5104) | `yang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.75×` + Nội `0.35×` (5 nhịp) | Phá Giáp (-20 Căn×4) |
| `1126010` | **Lưu Tinh Phi Trịch (Thương)** | Bí Kíp Độc Lập (Trang 5104) | `yang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.60×` + Nội `0.30×` (3 nhịp) | Tổn Mạch (-45% Hồi máu) |
| `1126020` | **Bạo Hổ Bằng Hà** | Bí Kíp Độc Lập (Trang 5104) | `yang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.52×` + Nội `0.26×` (1 nhịp) | Hỗ Bác (Đánh 2 lần) |
| `1126030` | **Uy Chấn Lôi Đình** | Bí Kíp Độc Lập (Trang 5104) | `yang` | Q4 | `408` / `8s` | `134/184` | Ngoại `0.84×` + Nội `0.42×` (1 nhịp) | Huyễn Vựng (Choáng), Cường Công (+ST Ngoại) |

#### Bác Kích · Quyền/Chưởng/Chỉ/Cước (`quyen`) — `67` Chiêu Thức

| ID | Tên Chiêu Thức (Việt Hóa) | Tâm Pháp / Trang Cây | Hệ | Phẩm | MP / CD (`×2s`) | Phá/Đỡ | Hệ Số Sát Thương Gốc (`baseValue/10000`) | Hiệu Ứng Kèm Theo |
|---:|---|---|---|---:|---|---|---|
| `1009000` | **Bát Quái Du Xà** | Bí Kíp Độc Lập (Trang 107) | `rou` | Q1 | `49` / `2s` | `92/42` | Ngoại `0.43×` + Nội `0.85×` (1 nhịp) | Liên Kích (+10%×3) |
| `1009010` | **Phách Không Phản Thân** | Bí Kíp Độc Lập (Trang 107) | `rou` | Q2 | `104` / `4s` | `124/74` | Ngoại `0.44×` + Nội `0.88×` (2 nhịp) | Liên Kích (+10%×3) |
| `1010000` | **Tồi Tâm Chưởng** | Thái Âm Chân Cương (Cửu Âm) | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.39×` + Nội `0.81×` (3 nhịp) | Liên Kích (+10%×3) |
| `1010010` | **Bạch Cốt Trảo** | Thái Âm Chân Cương (Cửu Âm) | `yin` | Q4 | `450` / `8s` | `168/218` | Ngoại `0.38×` + Nội `0.87×` (1 nhịp) | Liên Kích (+10%×3), Cát Liệt (Mất máu khi di chuyển) |
| `1011010` | **Thần Cơ Diệu Thủ** | Bí Kíp Độc Lập (Trang 109) | `yin` | Q0 | `29` / `2s` | `66/16` | Ngoại `0.85×` + Nội `0.43×` (1 nhịp) | Bối Thứ (+ST sau lưng) |
| `1012000` | **Kim Thiềm Chưởng** | Kim Thiềm Công (Cáp Mô Công) | `gang` | Q4 | `429` / `8s` | `136/186` | Ngoại `0.48×` + Nội `0.96×` (1 nhịp) | Trúng Độc, Nội Thương (-20% Nội) |
| `1110000` | **Nghịch Phong Quyền** | Tam Phân Lục Nhâm Quyết (Tam Phân Quy Nguyên Khí) | `yin` | Q3 | `225` / `8s` | `106/156` | Ngoại `0.49×` + Nội `0.98×` (7 nhịp) | Đống Thương, Hàn Khí (+Âm/-Dương) |
| `1110010` | **Kiếp Hải Thoái (Phong Thần Thoái)** | Tam Phân Lục Nhâm Quyết (Tam Phân Quy Nguyên Khí) | `yin` | Q3 | `225` / `8s` | `106/156` | Ngoại `0.36×` + Nội `0.68×` (4 nhịp) | Liên Kích (+10%×3) |
| `1110020` | **Hủ Tâm Chưởng** | Tam Phân Lục Nhâm Quyết (Tam Phân Quy Nguyên Khí) | `yin` | Q3 | `225` / `8s` | `106/156` | Ngoại `0.42×` + Nội `0.84×` (1 nhịp) | Nội Thương (-20% Nội), Trọng Thương (DoT) |
| `1111000` | **Đạo Tâm Chủng Ma** | Bí Kíp Độc Lập (Trang 123) | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.46×` + Nội `0.92×` (1 nhịp) | Giác Đấu (Kết liễu <10% HP) |
| `1111010` | **Thiên Ma Giải Thể** | Bí Kíp Độc Lập (Trang 123) | `yin` | Q4 | `429` / `8s` | `136/186` | Hỗ trợ / Buff (0%) | Tự Bạo |
| `1119000` | **Túy Tửu Đề Hồ Lực Thiên Quân** | Bí Kíp Độc Lập (Trang 131) | `rou` | Q2 | `109` / `4s` | `86/86` | Ngoại `0.44×` + Nội `0.88×` (4 nhịp) | Hỗ Bác (Đánh 2 lần), Phản Bản (Hồi HP mạnh), Ẩm Tửu (+ST theo Tửu Nghệ) |
| `1119010` | **Điệt Bộ Bão Đàn Oa Tâm Đỉnh** | Bí Kíp Độc Lập (Trang 131) | `rou` | Q3 | `216` / `6s` | `116/116` | Ngoại `0.46×` + Nội `0.92×` (2 nhịp) | Hỗ Bác (Đánh 2 lần), Bách Chiến (+Công/Thủ mỗi nhịp), Ẩm Tửu (+ST theo Tửu Nghệ) |
| `1120000` | **Việt Trạch Kiếm (Thiếu Trạch Kiếm)** | Bí Kíp Độc Lập (Trang 132) | `yang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.45×` + Nội `0.90×` (5 nhịp) | Điểm Huyệt (Choáng) |
| `1120010` | **Lục Mạch Thần Chỉ (Lục Mạch Thần Kiếm)** | Bí Kíp Độc Lập (Trang 132) | `yang` | Q4 | `450` / `8s` | `168/218` | Ngoại `0.35×` + Nội `1.15×` (5 nhịp) | Phong Huyệt (Khóa Tâm Pháp) |
| `1028000` | **Thiên Kim Nhất Trịch** | Thiên Kim Quyết | `yin` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.32×` + Nội `0.65×` (1 nhịp) | Tán Tài |
| `1033020` | **Thái Cực Quyền** | Thái Cực Thần Công | `rou` | Q3 | `214` / `8s` | `114/114` | Ngoại `0.48×` + Nội `0.96×` (2 nhịp) | Liên Kích (+10%×3), Phản Kích |
| `1033030` | **Khai Thái Cực** | Thái Cực Thần Công | `rou` | Q4 | `423` / `10s` | `144/144` | Ngoại `0.42×` + Nội `0.87×` (3 nhịp) | Liên Kích (+10%×3), Phản Kích |
| `1034000` | **Kim Cang Chỉ** | Bí Kíp Độc Lập (Trang 701) | `yang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.34×` + Nội `0.68×` (1 nhịp) | Vô Thị (Xuyên Phòng) |
| `1034010` | **Niêm Hoa Chỉ** | Bí Kíp Độc Lập (Trang 701) | `yang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.36×` + Nội `0.72×` (6 nhịp) | Tổn Mạch (-45% Hồi máu) |
| `1034020` | **Tịch Diệt Chỉ** | Bí Kíp Độc Lập (Trang 701) | `yang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.37×` + Nội `0.74×` (1 nhịp) | Nội Kình (Rút MP) |
| `1035000` | **La Hán Quyền** | Bí Kíp Độc Lập (Trang 702) | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.85×` + Nội `0.43×` (1 nhịp) | Liên Kích (+10%×3) |
| `1035010` | **Phục Hổ Quyền** | Bí Kíp Độc Lập (Trang 702) | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.90×` + Nội `0.45×` (3 nhịp) | Liên Kích (+10%×3) |
| `1035020` | **Kim Chung Tráo (Chưởng Thức)** | Bí Kíp Độc Lập (Trang 702) | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.75×` + Nội `0.36×` (3 nhịp) | Liên Kích (+10%×3), Đoạn Mạch (-90% Hồi máu) |
| `1047000` | **Tam Hoa Tụ Đỉnh** | Toàn Chân Tâm Pháp, Thiên Xu Công (Tiên Thiên Công) | `rou` | Q1 | `55` / `2s` | `96/46` | Ngoại `0.42×` + Nội `0.86×` (2 nhịp) | Truy Kích (+10%×3) |
| `1047030` | **Ngũ Hành Quyền (Không Minh Quyền)** | Toàn Chân Tâm Pháp, Thiên Xu Công (Tiên Thiên Công) | `rou` | Q4 | `408` / `8s` | `144/144` | Ngoại `0.38×` + Nội `0.76×` (2 nhịp) | Nội Thương (-20% Nội) |
| `1047010` | **Hoàng Vân Đôi Tuyết** | Toàn Chân Tâm Pháp, Thiên Xu Công (Tiên Thiên Công) | `rou` | Q2 | `109` / `4s` | `126/76` | Ngoại `0.36×` + Nội `0.71×` (1 nhịp) | Truy Kích (+10%×3), Truy Thương |
| `1047020` | **Thiên Địa Đồng Quy** | Toàn Chân Tâm Pháp, Thiên Xu Công (Tiên Thiên Công) | `rou` | Q3 | `216` / `6s` | `156/106` | Ngoại `0.40×` + Nội `0.80×` (2 nhịp) | Đoạn Mạch (-90% Hồi máu), Khu Tán (Xóa 2 buff địch) |
| `1049000` | **Âm Dương Ma** | Quảng Thành Tâm Pháp, Huyền Môn Chân Công | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.89×` + Nội `0.44×` (1 nhịp) | Liên Kích (+10%×3), Tổn Mạch (-45% Hồi máu) |
| `1049010` | **Ngũ Lao Tổn** | Quảng Thành Tâm Pháp, Huyền Môn Chân Công | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.92×` + Nội `0.46×` (2 nhịp) | Liên Kích (+10%×3), Chấn Hám (Câm lặng) |
| `1049020` | **Không Hành Thất Thương** | Quảng Thành Tâm Pháp, Huyền Môn Chân Công | `gang` | Q4 | `450` / `8s` | `168/218` | Ngoại `0.63×` + Nội `0.33×` (3 nhịp) | Mãn Tổn (Đổi 10% HP lấy ST), Trọng Thương (DoT) |
| `1054000` | **Âm Sơn Chưởng** | Huyền Âm Tâm Pháp, Huyền Băng Kình | `yin` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.37×` + Nội `0.74×` (1 nhịp) | Đống Thương |
| `1054010` | **Phiêu Tuyết Xuyên Vân** | Huyền Âm Tâm Pháp, Huyền Băng Kình | `yin` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.39×` + Nội `0.77×` (1 nhịp) | Đống Thương, Tổn Mạch (-45% Hồi máu) |
| `1054020` | **Chiết Mai Lạc Sương** | Huyền Âm Tâm Pháp, Huyền Băng Kình | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.48×` + Nội `0.92×` (4 nhịp) | Đống Thương, Nội Kình (Rút MP) |
| `1054030` | **Băng Ngục Phá** | Huyền Âm Tâm Pháp, Huyền Băng Kình | `yin` | Q4 | `429` / `8s` | `136/186` | Ngoại `0.27×` + Nội `0.54×` (1 nhịp) | Đống Thương, Phá Thuẫn, Miễn Thương |
| `1055000` | **Xích Viêm Chưởng** | Nam Đẩu Tâm Pháp, Nam Minh Ly Hỏa Quyết | `yang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.30×` + Nội `0.60×` (1 nhịp) | Nội Kình (Rút MP) |
| `1055010` | **Liệt Diễm Trảm** | Nam Đẩu Tâm Pháp, Nam Minh Ly Hỏa Quyết | `yang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.44×` + Nội `0.89×` (1 nhịp) | Đoạn Mạch (-90% Hồi máu) |
| `1055020` | **Sí Diễm Thí** | Nam Đẩu Tâm Pháp, Nam Minh Ly Hỏa Quyết | `yang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.28×` + Nội `0.56×` (1 nhịp) | Đoạn Mạch (-90% Hồi máu) |
| `1055030` | **Hỏa Thần Nộ** | Nam Đẩu Tâm Pháp, Nam Minh Ly Hỏa Quyết | `yang` | Q4 | `429` / `8s` | `136/186` | Ngoại `0.23×` + Nội `0.45×` (1 nhịp) | Chấn Hám (Câm lặng), Nội Thương (-20% Nội) |
| `1056000` | **Tật Phong Tảo Diệp Thoái** | Bí Kíp Độc Lập (Trang 2401) | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.60×` + Nội `0.30×` (1 nhịp) | Liên Kích (+10%×3) |
| `1056010` | **Thu Phong Tảo Lạc Diệp** | Bí Kíp Độc Lập (Trang 2401) | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.63×` + Nội `0.30×` (3 nhịp) | Liên Kích (+10%×3) |
| `1056020` | **Toàn Phong Thiên Vũ Cước** | Bí Kíp Độc Lập (Trang 2401) | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.96×` + Nội `0.48×` (8 nhịp) | Liên Kích (+10%×3), Nội Thương (-20% Nội) |
| `1058000` | **Hồi Toàn Thất Thích** | Bí Kíp Độc Lập (Trang 2601) | `yin` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.85×` + Nội `0.43×` (1 nhịp) | Liên Kích (+10%×3) |
| `1058010` | **Tật Phong Khoái Đả** | Bí Kíp Độc Lập (Trang 2601) | `yin` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.76×` + Nội `0.40×` (4 nhịp) | Liên Kích (+10%×3) |
| `1058020` | **Thiên Thương Cửu Chiết** | Bí Kíp Độc Lập (Trang 2601) | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.72×` + Nội `0.40×` (8 nhịp) | Liên Kích (+10%×3) |
| `1062000` | **Bái Nguyệt Thất Tuyệt** | Bí Kíp Độc Lập (Trang 2901) | `yang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.42×` + Nội `0.86×` (2 nhịp) | Liên Kích (+10%×3) |
| `1062010` | **Tam Tinh Ly Hợp** | Bí Kíp Độc Lập (Trang 2901) | `yang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.39×` + Nội `0.77×` (1 nhịp) | Liên Kích (+10%×3) |
| `1062020` | **Tinh Nguyệt Đồng Huy** | Bí Kíp Độc Lập (Trang 2901) | `yang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.40×` + Nội `0.80×` (1 nhịp) | Liên Kích (+10%×3) |
| `1062030` | **Cửu Thiên Ngân Hà Lạc** | Bí Kíp Độc Lập (Trang 2901) | `yang` | Q3 | `225` / `8s` | `106/156` | Ngoại `0.38×` + Nội `0.77×` (1 nhịp) | Phản Đạn (13%) |
| `1064000` | **Thiên Địa Đại Na Di (Càn Khôn Đại Na Di)** | Thánh Hỏa Tâm Pháp, Đại Quang Minh Quyền Tâm Pháp, Thánh Hỏa Tâm Quyết | `yang` | Q4 | `700` / `8s` | `168/218` | Ngoại `0.48×` + Nội `0.96×` (2 nhịp) | Càn Khôn (Đoạt Chiêu) |
| `1065000` | **Phù Dao Thức** | Trang Chu Tiêu Dao Quyết | `rou` | Q1 | `55` / `2s` | `56/56` | Ngoại `0.37×` + Nội `0.74×` (1 nhịp) | Thiểm Tị (+10%×3 Né) |
| `1065030` | **Ngự Khí Cửu Vạn Lý** | Trang Chu Tiêu Dao Quyết | `rou` | Q4 | `387` / `8s` | `142/142` | Ngoại `0.27×` + Nội `0.54×` (1 nhịp) | Thần Hành (+Di chuyển) |
| `1065010` | **Côn Phi Thức** | Trang Chu Tiêu Dao Quyết | `rou` | Q2 | `109` / `4s` | `86/86` | Ngoại `0.44×` + Nội `0.89×` (1 nhịp) | Thiểm Tị (+10%×3 Né) |
| `1065020` | **Đại Phong Thức** | Trang Chu Tiêu Dao Quyết | `rou` | Q3 | `216` / `6s` | `116/116` | Ngoại `0.38×` + Nội `0.74×` (2 nhịp) | Thiểm Tị (+10%×3 Né) |
| `1068000` | **Tuyết Sơn Hội Dương Chưởng (Thiên Sơn Lục Dương)** | Bí Kíp Độc Lập (Trang 3101) | `yang` | Q4 | `387` / `8s` | `132/182` | Ngoại `0.48×` + Nội `0.96×` (1 nhịp) | Phá Ma (Đốt 2% MP), Tán Công (Rút MP) |
| `1068010` | **Tuyết Sơn Thám Mai Thủ (Thiên Sơn Chiết Mai)** | Bí Kíp Độc Lập (Trang 3101) | `yin` | Q4 | `387` / `8s` | `132/182` | Ngoại `0.48×` + Nội `0.96×` (4 nhịp) | Liên Kích (+10%×3) |
| `1071000` | **Giáng Long (Giáng Long Thập Bát Chưởng)** | Bí Kíp Độc Lập (Trang 3201) | `gang` | Q4 | `700` / `8s` | `168/218` | Ngoại `0.48×` + Nội `0.24×` (8 nhịp) | Trọng Thương (DoT) |
| `1077000` | **Bôi Cung Chiếu Ảnh** | Vạn Độc Bí Truyền | `du` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.43×` + Nội `0.85×` (1 nhịp) | Trúng Độc |
| `1077010` | **Thiềm Cung Khiếu Nguyệt** | Vạn Độc Bí Truyền | `du` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.44×` + Nội `0.89×` (1 nhịp) | Trúng Độc |
| `1077020` | **Thiên Túc Du Thiên** | Vạn Độc Bí Truyền | `du` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.45×` + Nội `0.93×` (3 nhịp) | Trúng Độc |
| `1082000` | **Phật Quang Sơ Hiện** | Bí Kíp Độc Lập (Trang 3901) | `yang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.39×` + Nội `0.77×` (1 nhịp) | Bạo Kích (30% ×1.5) |
| `1082010` | **Phật Vấn Già Lam** | Bí Kíp Độc Lập (Trang 3901) | `yang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.40×` + Nội `0.80×` (5 nhịp) | Liên Kích (+10%×3) |
| `1082020` | **Nghênh Phật Tây Thiên** | Bí Kíp Độc Lập (Trang 3901) | `yang` | Q4 | `429` / `8s` | `136/186` | Ngoại `0.38×` + Nội `0.77×` (1 nhịp) | Nội Thương (-20% Nội) |
| `1084000` | **Quan Thương Hải** | Tham Hợp Tâm Pháp, Vật Chuyển Tinh Di (Đẩu Chuyển Tinh Di) | `rou` | Q1 | `55` / `2s` | `96/46` | Ngoại `0.43×` + Nội `0.85×` (1 nhịp) | Liên Kích (+10%×3) |
| `1084010` | **Thiết Mã Băng Hà** | Tham Hợp Tâm Pháp, Vật Chuyển Tinh Di (Đẩu Chuyển Tinh Di) | `rou` | Q2 | `109` / `4s` | `126/76` | Ngoại `0.30×` + Nội `0.62×` (2 nhịp) | Liên Kích (+10%×3), Tụ Tinh (Hồi HP) |
| `1084020` | **Thương Hải Tang Điền** | Tham Hợp Tâm Pháp, Vật Chuyển Tinh Di (Đẩu Chuyển Tinh Di) | `rou` | Q3 | `216` / `6s` | `156/106` | Ngoại `0.48×` + Nội `0.92×` (4 nhịp) | Liên Kích (+10%×3), Phản Đạn (13%) |
| `1088000` | **Điệp Vân Thủ** | Bí Kíp Độc Lập (Trang 4401) | `rou` | Q3 | `216` / `6s` | `156/106` | Ngoại `0.45×` + Nội `0.93×` (3 nhịp) | Tán Công (Rút MP), Thủ Nguyên (-15% ST nhận), Hộ Thuẫn (Khiên) |

#### Ám Khí (`amkhi`) — `28` Chiêu Thức

| ID | Tên Chiêu Thức (Việt Hóa) | Tâm Pháp / Trang Cây | Hệ | Phẩm | MP / CD (`×2s`) | Phá/Đỡ | Hệ Số Sát Thương Gốc (`baseValue/10000`) | Hiệu Ứng Kèm Theo |
|---:|---|---|---|---:|---|---|---|
| `1060000` | **Quang Quân Dẫn Điểm** | Liên Hoa Bảo Giám (Quỳ Hoa Bảo Điển) | `yin` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.24×` + Nội `0.52×` (4 nhịp) | Thụ Thương (Chảy máu), Thiểm Tị (+10%×3 Né) |
| `1060010` | **Cửu Châu Độc Tôn** | Liên Hoa Bảo Giám (Quỳ Hoa Bảo Điển) | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.37×` + Nội `0.74×` (1 nhịp) | Nội Thương (-20% Nội), Thiểm Tị (+10%×3 Né) |
| `1060020` | **Phi Yến Xuyên Liễu** | Liên Hoa Bảo Giám (Quỳ Hoa Bảo Điển) | `yin` | Q4 | `429` / `8s` | `136/186` | Ngoại `0.48×` + Nội `0.96×` (1 nhịp) | Trọng Thương (DoT) |
| `1068020` | **Sinh Tử Ấn (Sinh Tử Phù)** | Bí Kíp Độc Lập (Trang 3101) | `yin` | Q4 | `373` / `6s` | `132/182` | Ngoại `0.46×` + Nội `0.92×` (1 nhịp) | Nội Kình (Rút MP) |
| `1079000` | **Bát Phương Phong Vũ** | Bí Kíp Độc Lập (Trang 3701) | `yin` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.24×` + Nội `0.48×` (4 nhịp) | Thụ Thương (Chảy máu) |
| `1079010` | **Tán Hoa Phi Yên** | Bí Kíp Độc Lập (Trang 3701) | `yin` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.24×` + Nội `0.52×` (4 nhịp) | Tất Trúng |
| `1079020` | **Mục Dã Lưu Tinh** | Bí Kíp Độc Lập (Trang 3701) | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.28×` + Nội `0.52×` (4 nhịp) | Phụ Thương (+ST theo Nội) |
| `1085000` | **Kỳ Độc Thiên Tiêu** | Thất Thải Độc Quyết | `du` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.34×` + Nội `0.68×` (1 nhịp) | Trúng Độc |
| `1085010` | **Thất Tinh Lạc Nghiên** | Thất Thải Độc Quyết | `du` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.24×` + Nội `0.52×` (4 nhịp) | Trúng Độc, Kịch Độc |
| `1132000` | **Trĩ Phượng Quy Sào** | Bí Kíp Độc Lập (Trang 5501) | `du` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.42×` + Nội `0.86×` (2 nhịp) | Thấu Giáp (Xuyên Thủ Ngoại) |
| `1132010` | **Đan Phượng Triều Dương** | Bí Kíp Độc Lập (Trang 5501) | `du` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.44×` + Nội `0.88×` (2 nhịp) | Nội Kình (Rút MP) |
| `1132020` | **Loan Phượng Niết Bàn** | Bí Kíp Độc Lập (Trang 5501) | `du` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.46×` + Nội `0.92×` (2 nhịp) | Phụ Thương (+ST theo Nội) |
| `1133000` | **Nghênh Phong Đản Trần** | Bí Kíp Độc Lập (Trang 5502) | `du` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.42×` + Nội `0.86×` (2 nhịp) | Thấu Giáp (Xuyên Thủ Ngoại) |
| `1133010` | **Nộ Xuyên Du Ngư** | Bí Kíp Độc Lập (Trang 5502) | `du` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.44×` + Nội `0.88×` (2 nhịp) | Nội Kình (Rút MP) |
| `1133020` | **Truy Tinh Cản Nguyệt** | Bí Kíp Độc Lập (Trang 5502) | `du` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.46×` + Nội `0.92×` (2 nhịp) | Thụ Thương (Chảy máu) |
| `1134000` | **Phong Dực Phá Vân** | Bí Kíp Độc Lập (Trang 5503) | `yin` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.42×` + Nội `0.86×` (2 nhịp) | Thấu Giáp (Xuyên Thủ Ngoại) |
| `1134010` | **Ngọc Nữ Xuyên Thoa** | Bí Kíp Độc Lập (Trang 5503) | `yin` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.44×` + Nội `0.88×` (2 nhịp) | Liên Kích (+10%×3) |
| `1134020` | **Tử Ngọ Thấu Cốt Đinh** | Bí Kíp Độc Lập (Trang 5503) | `yin` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.46×` + Nội `0.92×` (2 nhịp) | Nội Kình (Rút MP), Phụ Thương (+ST theo Nội) |
| `1135000` | **Tụ Lý Càn Khôn** | Bí Kíp Độc Lập (Trang 5504) | `du` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.24×` + Nội `0.51×` (3 nhịp) | Trúng Độc |
| `1135010` | **Thảo Thâm Vụ Trạch** | Bí Kíp Độc Lập (Trang 5504) | `du` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.28×` + Nội `0.49×` (7 nhịp) | Trúng Độc |
| `1135020` | **Ngũ Uẩn Quỷ Loạn** | Bí Kíp Độc Lập (Trang 5504) | `du` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.46×` + Nội `0.92×` (2 nhịp) | Trúng Độc |
| `1136000` | **Thiên Nữ Tán Hoa** | Bí Kíp Độc Lập (Trang 5505) | `du` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.24×` + Nội `0.51×` (3 nhịp) | Trúng Độc |
| `1136010` | **Tảo Tuyết Phanh Trà** | Bí Kíp Độc Lập (Trang 5505) | `du` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.24×` + Nội `0.51×` (3 nhịp) | Trúng Độc |
| `1136020` | **Đào Hoa Phụ Cốt Châm** | Bí Kíp Độc Lập (Trang 5505) | `du` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.46×` + Nội `0.92×` (2 nhịp) | Trúng Độc |
| `1137000` | **Mật Lâm Trịch Tước** | Bí Kíp Độc Lập (Trang 5506) | `du` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.33×` + Nội `0.66×` (3 nhịp) | Trúng Độc |
| `1137010` | **Thiên Lang Thiệp Thủy** | Bí Kíp Độc Lập (Trang 5506) | `du` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.44×` + Nội `0.88×` (4 nhịp) | Trúng Độc |
| `1137020` | **Hàm Sa Xạ Ảnh** | Bí Kíp Độc Lập (Trang 5506) | `du` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.46×` + Nội `0.92×` (2 nhịp) | Trúng Độc |
| `1138000` | **Hiệp Ẩn Phi Đao (Tiểu Lý Phi Đao)** | Bí Kíp Độc Lập (Trang 5507) | `du` | Q5 | `700` / `8s` | `160/210` | Ngoại `0.48×` + Nội `0.96×` (1 nhịp) | Giác Đấu (Kết liễu <10% HP) |

#### Tiêu Binh (`amluat`) — `30` Chiêu Thức

| ID | Tên Chiêu Thức (Việt Hóa) | Tâm Pháp / Trang Cây | Hệ | Phẩm | MP / CD (`×2s`) | Phá/Đỡ | Hệ Số Sát Thương Gốc (`baseValue/10000`) | Hiệu Ứng Kèm Theo |
|---:|---|---|---|---:|---|---|---|
| `1015000` | **Ngưỡng Nguyệt Thừa Lâm Khúc** | Thanh Tâm Quyết | `yang` | Q1 | `55` / `2s` | `80/80` | Nội `90.00×` (1 nhịp) | — |
| `1016000` | **Dương Xuân Bạch Tuyết** | Bí Kíp Độc Lập (Trang 114) | `yang` | Q2 | `94` / `2s` | `50/50` | Hỗ trợ / Buff (0%) | Hữu Khu (Giải đồng đội) |
| `1016010` | **Mai Hoa Tam Lộng** | Bí Kíp Độc Lập (Trang 114) | `yang` | Q3 | `225` / `8s` | `82/82` | Hỗ trợ / Buff (0%) | Hỗ Bác (Đánh 2 lần) |
| `1016020` | **Quảng Lăng Tán** | Bí Kíp Độc Lập (Trang 114) | `yang` | Q4 | `387` / `8s` | `114/114` | Hỗ trợ / Buff (0%) | Tiềm Lực |
| `1048000` | **Phong Tảo Mai Hoa** | Nam Sơn Tâm Pháp, Tiên Thiên Thanh Khí (Tiên Thiên Cương Khí) | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.28×` + Nội `0.56×` (1 nhịp) | Vô Thị (Xuyên Phòng), Bạo Kích (30% ×1.5) |
| `1048030` | **Nam Sơn Quy Tuyết** | Nam Sơn Tâm Pháp, Tiên Thiên Thanh Khí (Tiên Thiên Cương Khí) | `gang` | Q4 | `408` / `8s` | `134/184` | Ngoại `0.25×` + Nội `0.55×` (5 nhịp) | Vô Thị (Xuyên Phòng), Trọng Kích (20% ×1.8) |
| `1048010` | **Phù Vân Khứ Lai** | Nam Sơn Tâm Pháp, Tiên Thiên Thanh Khí (Tiên Thiên Cương Khí) | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.30×` + Nội `0.60×` (3 nhịp) | Vô Thị (Xuyên Phòng), Phụ Thương (+ST theo Nội) |
| `1048020` | **Khúc Trần Ám Kinh** | Nam Sơn Tâm Pháp, Tiên Thiên Thanh Khí (Tiên Thiên Cương Khí) | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.46×` + Nội `0.92×` (1 nhịp) | Vô Thị (Xuyên Phòng), Bạo Kích (30% ×1.5), Trọng Thương (DoT) |
| `1057000` | **Phù Quang Lược Ảnh** | Bích Du Tâm Pháp, Âm Dương Quyết | `yang` | Q1 | `56` / `8s` | `50/50` | Hỗ trợ / Buff (0%) | Hộ Thuẫn (Khiên), Giảm CD |
| `1057010` | **Dục Hỏa Công Tâm** | Bích Du Tâm Pháp, Âm Dương Quyết | `yang` | Q2 | `118` / `8s` | `82/82` | Ngoại `0.48×` + Nội `0.96×` (4 nhịp) | Khu Tán (Xóa 2 buff địch), Giảm CD |
| `1057020` | **Ly Hợp Âm Dương Quyết** | Bích Du Tâm Pháp, Âm Dương Quyết | `yang` | Q3 | `225` / `8s` | `114/114` | Hỗ trợ / Buff (0%) | Tịnh Hóa (Giải Debuff), Giảm CD |
| `1066000` | **Huyền Kiếm Thất Âm** | Thất Luật Quyết | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.35×` + Nội `0.70×` (5 nhịp) | Vô Thị (Xuyên Phòng) |
| `1066010` | **Thất Huyền Vô Hình** | Thất Luật Quyết | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.35×` + Nội `0.70×` (5 nhịp) | Vô Thị (Xuyên Phòng), Nội Kình (Rút MP) |
| `1066020` | **Phong Quyển Tàn Vân (Cầm)** | Thất Luật Quyết | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.37×` + Nội `0.74×` (1 nhịp) | Vô Thị (Xuyên Phòng), Thần Hành (+Di chuyển) |
| `1066030` | **Vân Nê Thù Đồ** | Thất Luật Quyết | `gang` | Q4 | `387` / `8s` | `132/182` | Ngoại `0.38×` + Nội `0.77×` (1 nhịp) | Vô Thị (Xuyên Phòng), Khí Kình (+5%/tầng), Giác Đấu (Kết liễu <10% HP) |
| `1127000` | **Thiên Tuế Mê Vụ** | Bí Kíp Độc Lập (Trang 5401) | `yang` | Q1 | `55` / `2s` | `56/56` | Ngoại `0.52×` + Nội `0.52×` (4 nhịp) | Vô Thị (Xuyên Phòng), Nội Kình (Rút MP) |
| `1127010` | **Phong Ngọc Xao Thu** | Bí Kíp Độc Lập (Trang 5401) | `yang` | Q2 | `106` / `8s` | `88/88` | Hỗ trợ / Buff (0%) | Tứ Cực (+Tứ Duy) |
| `1127020` | **Bộ Bộ Sinh Liên** | Bí Kíp Độc Lập (Trang 5401) | `yang` | Q3 | `203` / `8s` | `119/119` | Nội `48.00×` (1 nhịp) | — |
| `1128000` | **Túy Ngư Xướng Vãn** | Bí Kíp Độc Lập (Trang 5402) | `yang` | Q1 | `55` / `2s` | `56/56` | Ngoại `0.54×` + Nội `0.54×` (6 nhịp) | Vô Thị (Xuyên Phòng), Hồi Khí |
| `1128010` | **Minh Hà Phi Tuyết** | Bí Kíp Độc Lập (Trang 5402) | `yang` | Q2 | `109` / `4s` | `86/86` | Ngoại `0.53×` + Nội `0.53×` (1 nhịp) | Vô Thị (Xuyên Phòng), Nội Kình (Rút MP) |
| `1128020` | **Ngọc Toái Cửu Uyên** | Bí Kíp Độc Lập (Trang 5402) | `yang` | Q3 | `216` / `6s` | `116/116` | Ngoại `0.54×` + Nội `0.54×` (6 nhịp) | Vô Thị (Xuyên Phòng), Đoạn Mạch (-90% Hồi máu) |
| `1129000` | **Thương Hải Long Ngâm** | Bí Kíp Độc Lập (Trang 5403) | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.37×` + Nội `0.74×` (1 nhịp) | Vô Thị (Xuyên Phòng) |
| `1129010` | **Niêm Hoa Diệu Chỉ (Cầm)** | Bí Kíp Độc Lập (Trang 5403) | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.39×` + Nội `0.77×` (1 nhịp) | Vô Thị (Xuyên Phòng) |
| `1129020` | **Hoàng Tuyền Bát Sát** | Bí Kíp Độc Lập (Trang 5403) | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.40×` + Nội `0.80×` (1 nhịp) | Vô Thị (Xuyên Phòng), Nội Kình (Rút MP) |
| `1130000` | **Thu Giang Dạ Bạc** | Bí Kíp Độc Lập (Trang 5404) | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.36×` + Nội `0.68×` (4 nhịp) | Vô Thị (Xuyên Phòng) |
| `1130010` | **Phục Vũ Triều Hàn** | Bí Kíp Độc Lập (Trang 5404) | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.35×` + Nội `0.70×` (5 nhịp) | Vô Thị (Xuyên Phòng) |
| `1130020` | **Nhất Niệm Tam Thiên** | Bí Kíp Độc Lập (Trang 5404) | `gang` | Q3 | `216` / `6s` | `106/156` | Ngoại `0.36×` + Nội `0.72×` (6 nhịp) | Vô Thị (Xuyên Phòng), Bạo Kích (30% ×1.5) |
| `1131000` | **Ly Hợp Tham Thương** | Bí Kíp Độc Lập (Trang 5405) | `gang` | Q1 | `55` / `2s` | `46/96` | Ngoại `0.36×` + Nội `0.68×` (4 nhịp) | Vô Thị (Xuyên Phòng) |
| `1131010` | **Cửu Mệnh Linh Tâm** | Bí Kíp Độc Lập (Trang 5405) | `gang` | Q2 | `109` / `4s` | `76/126` | Ngoại `0.36×` + Nội `0.72×` (6 nhịp) | Vô Thị (Xuyên Phòng) |
| `1131020` | **Thập Diện Mai Phục** | Bí Kíp Độc Lập (Trang 5405) | `gang` | Q4 | `674` / `6s` | `160/210` | Ngoại `0.40×` + Nội `0.80×` (1 nhịp) | Vô Thị (Xuyên Phòng), Bạo Kích (30% ×1.5) |

### 3.3. Tổng Hợp 199 Nút Bị Động (`type = 3`) Trên 130 Trang `talent_graph` (Chuyển Thành Tự Kích Hoạt `v3.2`)

Trong `XiaYiZhanJiangHu1`, 199 nút `type = 3` chia thành 2 nhóm rõ rệt — khi chuyển sang `v3.2`, nhóm cường hóa Tâm Pháp trở thành **Passive tự kích hoạt khi đeo Tâm Pháp**, còn nhóm cường hóa chiêu thức gắn trực tiếp thành **nút nhánh nâng cấp chiêu trên DAG**:
- **Nhóm 1 — Cường Hóa Tâm Pháp (64 nút):** Cấp trực tiếp hiệu ứng đặc thù cho Tâm Pháp khi đeo: *Tẩy Tủy*, *Miễn Dịch*, *Bàn Nhược* (*Dịch Cân Kinh*); *Thanh Phong* (*Thiếu Lâm / Võ Đang Cửu Dương*); *Phản Chấn* (*Thuần Dương Vô Cực*); *Hư Thực* (*Thái Cực Thần Công*); *Kim Cang / Phản Đạn* (*Kim Chung Tráo / Kim Cang Thể*); *Trùng Sinh* (*Thần Chiếu Kinh*); *Vạn Tượng / Hộ Thuẫn / Kim Thân / Huyền Thể* (*Vạn Tượng Sâm La / Bất Hoại Kim Thân / Huyền Vũ Chân Công*); *Bắc Minh / Để Lực* (*Bắc Minh Công*); *Phản Chế* (*Tiểu Vô Tướng*); *Đẩu Chuyển / Tinh Di* (*Đẩu Chuyển Tinh Di*); *Cương Thể / Cường Thể / Tật Hành / Dưỡng Khí* (4 Tâm Pháp Tân Thủ).
- **Nhóm 2 — Cường Hóa Chiêu Thức (135 nút):** Tiêm thêm đặc tính trực tiếp cho từng tuyệt kỹ khi mở nút nhánh (ví dụ: *Độc Cô Cửu Kiếm* nhận **Vô Thị + Tiễn Xạ**; *Lục Mạch Thần Kiếm* nhận **Vô Thị + Trảm Sát + Phong Huyệt**; *Giáng Long* nhận **Chấn Thoái + Dương Cương**; *Khai Thái Cực* nhận **Phản Chấn**; *Nhất Khí Hóa Tam Thanh* nhận **Khu Trừ**; *Niêm Hoa Chỉ* nhận **Điểm Huyệt**; *Tịch Diệt Chỉ* nhận **Phá Thuẫn**; *Thần Môn Thập Tam Kiếm* nhận **Lưu Huyết**; *Phục Ma Côn Pháp* nhận **Trọng Thương**; *Tiểu Lý Phi Đao* nhận **Phá Chiêu + Tất Sát**).

---

## 4. Dữ Liệu Tâm Pháp & Võ Học Từ *Hà Lạc Quần Hiệp Truyện* & *Võ Lâm Quần Hiệp Truyện*

### 4.1. Hà Lạc Quần Hiệp Truyện (`viethoa v1.33/Config.zip` — 30 Nội Công, 14 Khinh Công & 6 Tuyệt Học Đặc Thù)

> Nguồn `Config.zip` đã được Việt hóa hoàn chỉnh (`198` cây võ học, `1,441` nút); ngoài ra kho mở rộng `E:\hlmod\Config` bổ sung thêm **`1,205`** cây võ học Kim Dung (`385` Nội Công) làm tư liệu đối chiếu cho Thiếu Lâm, Võ Đang và Phụ Lục 08B.

#### A. Nội Công Tâm Pháp Hà Lạc (`Category 307` — Bảng Việt Hóa Gốc & Ánh Xạ `v3.2`)

| Mã HL | Tên Tâm Pháp (Việt Hóa Hà Lạc) | Số Nút | Kỹ Năng / Bị Động Nòng Cốt | Ánh Xạ Hệ `v3.2` · `+CT/s` |
|---|---|---:|---|---|
| `it30103` | **Trường Giang Tam Điệp Lãng** | `7` | Trường Giang Tam Điệp Lãng, Nhất Lãng Cao Nhất Lãng, Hậu Lãng Thôi Tiền Lãng | Cương (`gang`) · `+0.75/s` |
| `it30701` | **Thúy Loan Công Quyết** | `9` | Thúy Loan Công, Khư Bệnh Quyết, Tằng Loan Điệt Chướng, Thanh Hà Quyết | Nhu (`rou`) · `+0.55/s` |
| `it30702` | **Cáo Ai Khất Liên Dao** | `7` | Cáo Ai Khất Liên Dao, Liên Hoa Lạc | Nhu (`rou`) · `+0.55/s` |
| `it30703` | **Kim Chung Tráo** | `10` | Kim Chung Tráo, Đao Thương Bất Nhập, Thủy Hỏa Bất Xâm, Kim Cương Bất Phôi | Cương (`gang`) · `+1.15/s` |
| `it30704` | **Ly Hợp Tham Thương** | `9` | Ly Hợp Tham Thương, Tụ Tán Ly Hợp, Bất Kiến Tham Thương | Nhu (`rou`) · `+1.10/s` |
| `it30705` | **Thuần Dương Vô Cực Công** | `7` | Thuần Dương Vô Cực Công, Thuần Dương Chân Khí, Nhân Uân Tử Khí | Dương (`yang`) · `+1.75/s` |
| `it30706` | **Tiên Thiên Công** | `5` | Tiên Thiên Công, Tiên Thiên Nhất Khí | Dương (`yang`) · `+1.70/s` |
| `it30707` | **Thái Âm Hàn Băng Quyết** | `5` | Hàn Băng Chân Khí, Thái Âm Chân Khí | Âm (`yin`) · `+1.35/s` |
| `it30708` | **Tàn Hoa Bảo Giám** | `5` | Tịch Tà Đại Pháp, Tàn Hoa Thần Công | Âm (`yin`) · `+1.55/s` |
| `it30709` | **Băng Sơn Kình** | `9` | Băng Sơn Kình, Khai Bi Liệt Thạch, Sơn Băng Địa Liệt | Cương (`gang`) · `+0.65/s` |
| `it30710` | **Nhiệt Trà Thần Công** | `7` | Nhiệt Trà Thần Công, Ôn Tửu, Chử Đản | Dương (`yang`) · `+0.85/s` |
| `it30711` | **Đoàn Gia Tâm Pháp** | `9` | Đoàn Gia Tâm Pháp, Diệc Khô Diệc Vinh, Ngũ La Khinh Yên | Dương (`yang`) · `+0.90/s` |
| `it30712` | **Kỳ Liên Sơn Quyết** | `6` | Kỳ Liên Sơn Quyết, Bích Lập Thiên Nhận | Cương (`gang`) · `+0.65/s` |
| `it30713` | **Chính Khí Ca Quyết** | `7` | Chính Khí Ca Quyết, Thiên Địa Hữu Chính Khí, Hạo Nhiên Tắc Thương Minh | Dương (`yang`) · `+0.60/s` |
| `it30714` | **Đằng Nguyên Công Quyết** | `10` | Phát Thanh Pháp, Đằng Nguyên Công, Âm Dương Pháp, Súc Cốt Pháp | Nhu (`rou`) · `+1.05/s` |
| `it30715` | **Hỗn Nguyên Công** | `8` | Hỗn Nguyên Công, Hỗn Nguyên Nhất Khí, Hỗn Nguyên Chưởng, Nội Công Tu Vi | Dương (`yang`) · `+1.25/s` |
| `it30716` | **Đào Cốc Thăng Tiên Quyết** | `7` | Đào Cốc Thăng Tiên, Tịch Cốc Thực Khí, Thoát Thai Hoán Cốt | Nhu (`rou`) · `+1.15/s` |
| `it30717` | **Na Lạc Lục Pháp** | `13` | Na Lạc Lục Pháp, Thiên Thức, Huyễn Thân, Trung Âm | Cương (`gang`) · `+1.40/s` |
| `it30718` | **Huyết Ẩm Ma Công** | `7` | Huyết ẩm Ma Công, Huyết Lưu Thành Hà, Huyết Vũ Tinh Phong | Âm (`yin`) · `+1.35/s` |
| `it30720` | **Bắc Minh Chân Kinh** | `8` | Bắc Minh Thần Công, Côn Hóa Vi Bằng, Sinh Tử Phù | Âm (`yin`) · `+1.80/s` |
| `it30722` | **Vô Danh Tàn Bản** | `13` | Cửu Âm Thần Công, Cửu Âm Bạch Cốt Trảo, Dịch Cân Đoán Cốt, Đại Phục Ma Quyền Pháp | Âm (`yin`) · `+1.85/s` |
| `it30723` | **Thái Huyền Kinh** | `8` | Thái Huyền Thần Công, Bạch Thủ Thái Huyền Kinh | Cương (`gang`) · `+1.90/s` |
| `it30724` | **Thái Thanh Cương Khí** | `7` | Thái Thanh Cương Khí, Càn Khôn Cương Khí, Bắc Đẩu Thiên Cương | Dương (`yang`) · `+1.30/s` |
| `it30728` | **Lục Mạch Nội Kình** | `7` | Lục Mạch Lưu Chuyển, Lục Mạch Đồng Khí, Kiếm Khí Bích Yên Hoành | Dương (`yang`) · `+1.65/s` |
| `it30729` | **Vô Lượng Tâm Pháp** | `7` | Vô Lượng Tâm Pháp, Từ Vô Lượng Tâm, Bi Vô Lượng Tâm | Nhu (`rou`) · `+0.50/s` |
| `it31002` | **Tuyệt Độc Bí Điển** | `10` | Thất Thải Tuyệt Độc Đại Pháp, Tồi Tâm Phẩu Can, Chuy Tâm Khấp Huyết, Thải Tuyết Chu | Độc (`du`) · `+1.45/s` |
| `it31820` | **Phân Tâm Nhị Dụng Chi Thuật** | `3` | Phân Tâm Nhị Dụng, Tả Thủ Họa Viên, Hữu Thủ Họa Phương | Nhu (`rou`) · `+1.60/s` |

#### B. Khinh Công & Tuyệt Học Đặc Thù Hà Lạc (`Category 308` & `318`)

| Mã HL | Tên Võ Học | Loại | Số Nút | Chiêu Thức / Hiệu Ứng Đặc Trưng |
|---|---|---|---:|---|
| `it30801` | **Bạch Viên Tiếp Tiễn Đồ** | Khinh Công (`[3] E`) | `8` | Bạch Viên Tiếp Tiễn, Hầu Vương Hành Bộ |
| `it30802` | **Kim Ly Tiếp Tiên** | Khinh Công (`[3] E`) | `6` | Kim Ly Tiếp Tiên, Ly Câu Tịnh Giá, Tiếp Tiên Thiên |
| `it30803` | **Âm Thác Dương Soa Bộ Pháp** | Khinh Công (`[3] E`) | `2` | Khinh Công Bí Tịch, Khinh Công Bí Tịch |
| `it30804` | **Như Yến Quyết** | Khinh Công (`[3] E`) | `5` | Như Yến Quyết, Thân Khinh Như Yến, Bàn Toàn Vãng Phục |
| `it30805` | **Tứ Tượng Bộ Pháp** | Khinh Công (`[3] E`) | `2` | Tứ Tượng Bộ Pháp |
| `it30806` | **Nhạn Hành Công Quyết** | Khinh Công (`[3] E`) | `5` | Nhạn Hành Công, Thiên Lý Bất Lưu Tung |
| `it30807` | **Lăng Ba Vi Bộ** | Khinh Công (`[3] E`) | `8` | Lăng Ba Vi Bộ, Phiêu Hốt Nhược Thần |
| `it30808` | **Ám Hương Lăng Hàn** | Khinh Công (`[3] E`) | `11` | Ám Hương Lăng Hàn, Lăng Hàn Độc Tự Khai, Diêu Tri Bất Thị Tuyết, Tường Giác Số Chi Mai |
| `it30809` | **Lăng Ba Phi Tuyết** | Khinh Công (`[3] E`) | `8` | Thiên Đôi Tuyết, Lăng Ba Hành, Lăng Ba Phi Tuyết |
| `it30810` | **Thê Vân Tung** | Khinh Công (`[3] E`) | `2` | Thê Vân Tung |
| `it30811` | **Kim Nhạn Công** | Khinh Công (`[3] E`) | `2` | Kim Nhạn Công |
| `it30812` | **Thiên Nam Thức** | Khinh Công (`[3] E`) | `7` | Thiên Nam Thức, Cương Dũng, Ổn Kiện, Trầm Trứ |
| `it30813` | **Cân Đẩu Pháp** | Khinh Công (`[3] E`) | `6` | Cân Đẩu Pháp, Đằng Vân Giá Vụ |
| `it31201` | **Đại Tiên Tham Tài** | Khinh Công (`[3] E`) | `7` | Khinh Thủ Khinh Cước, Đại Tiên Tham Tài, Vô Thanh Vô Tức |
| `it30410` | **Phật Môn Sư Tử Hống** | Tuyệt Học Đặc Thù | `7` | Sư Tử Hống, Phạm Âm Như Hải Triều, Sư Hống Bách Thú Đảo |
| `it30719` | **Tẩy Tủy Kinh** | Tuyệt Học Đặc Thù | `4` | Hoạt Cốt, Thông Mạch, Dịch Cân, Tẩy Tủy |
| `it30721` | **Lục Lộ Kiếm Chỉ** | Tuyệt Học Đặc Thù | `7` | Lục Lộ Kiếm Chỉ, Thiếu Thương, Thương Dương, Trung Xung |
| `it31813` | **Đẩu Chuyển Tinh Di** | Tuyệt Học Đặc Thù | `8` | Đẩu Chuyển Tinh Di, Duy Nam Hữu Cơ, Duy Bắc Hữu Đẩu |
| `it31816` | **Di Hồn Đại Pháp** | Tuyệt Học Đặc Thù | `5` | Nhiếp Tâm, Đoạt Phách, Quặc Ảnh, Di Hồn Đại Pháp |
| `it31821` | **Cửu Lục Hỗn Độn Quyết** | Tuyệt Học Đặc Thù | `7` | Vạn Dân Sinh Sinh Kiếm, Vương Hành Thiên Hạ Đao, Đao Kiếm Quy Chân |

### 4.2. Võ Lâm Quần Hiệp Truyện / Hiệp Khách Phong Vân Truyện (`侠客风云传` — 12 Công Thể Tâm Pháp & 9 Hệ Chiêu Thức)

| # | Tên Tâm Pháp (Việt Hóa) | Tăng Trưởng Gốc (Mỗi Lần Luyện) | Hiệu Ứng Công Thể Đặc Trưng (Chuyển Thành Passive Tự Kích Hoạt `v3.2`) | Ánh Xạ `v3.2` (`Hệ` · `Tier` · `+CT/s`) |
|---:|---|---|---|---|
| 1 | **Tiêu Dao Tâm Pháp** (*逍遥心法*) | `+60 HP · +40 MP · +1 Công · +2 Thủ` | **Ngự Tiên:** Mỗi nhịp 2.0s hồi `%` Khí Huyết & Chân Khí, có xác suất hóa giải 1 trạng thái bất lợi. | Nhu (`rou`) · `T1` · `+0.50/s` |
| 2 | **Đông Phương Bảo Điển** (*东方宝典*) | `+60 HP · +30 MP · +2 Công · +6 Thủ` | **Đông Phương Vị Hi:** Hồi HP/MP mỗi nhịp + quang hoàn tăng mạnh Chính Xác cho bản thân/đồng đội quanh 2 ô. | Dương (`yang`) · `T2` · `+0.70/s` |
| 3 | **Kim Nhạn Công** (*金雁功*) | `+50 HP · +20 MP · +1 Công · +1 Thủ · +Khinh Công` | **Kim Nhạn Hoành Không:** Cố định `+20%` Né Tránh (chuẩn hóa `+6%..12%` theo trần v3.2), `+Tốc chạy`, né thành công tăng Công đòn kế. | Âm/Nhu (`yin`/`rou`) · `T1-T2` · `+0.45/s` |
| 4 | **Tiểu Vô Tướng Công** (*小无相功*) | `+70 HP · +40 MP · +2 Công · +3 Thủ` | **Vô Vọng · Vô Niệm · Vô Tướng:** Cộng dồn Phản Kích tới `60%`, mỗi lần phản kích hồi `10%` MP, mô phỏng chiêu đồng loại & công thể địch bị hạ. | Nhu (`rou`) · `T4` · `+1.45/s` |
| 5 | **Nhật Nguyệt Thần Công** (*日月神功*) | `+70 HP · +40 MP · +3 Công · +4 Thủ` | **Âm Dương Chi Tức:** Mỗi nhịp `2.0s` cộng dồn Công & Thủ (tối đa trần buff trận `+400` gốc -> `+20%` v3.2). | Dương/Âm (`yang`) · `T3` · `+1.15/s` |
| 6 | **Ngũ Độc Xích Diệm Công** (*五毒赤焰功*) | `+30 HP · +10 MP · +3 Công · +1 Thủ · +4 Độc Thuật` | **Độc Thể · Độc Diễm:** Miễn nhiễm hoàn toàn Trúng Độc; tự động phát tán hào quang gây Độc giảm Công/Thủ kẻ địch quanh 2 ô. | Độc (`du`) · `T3` · `+1.10/s` |
| 7 | **Tàn Hoa Bảo Giám** (*残花宝鉴*) | `+50 HP · +20 MP · +7 Công · +0 Thủ · +Khinh Công` | **Liên Trảm:** Tăng tốc độ di chuyển & Né Tránh mỗi nhịp; hạ gục địch lập tức reset CD `[3] Thân Pháp` và hồi MP (`ICD 4.0s`). | Âm (`yin`) · `T4` · `+1.50/s` |
| 8 | **Thiền Tông Liên Hoa Công** (*禅宗莲华功*) | `+60 HP · +40 MP · +0 Công · +15 Thủ` | **Liên Hoa Hộ Thể:** Phản chấn sát thương, tăng mạnh Nội Phòng + Hộ Thuẫn `HU_DUN` và quang hoàn hồi huyết quanh thân. | Cương (`gang`) · `T4` · `+1.40/s` |
| 9 | **Thiên Long Bát Bộ Công** (*天龙八部功*) | `+80 HP · +40 MP · +2 Công · +4 Thủ` | **Bát Bộ Luân Chuyển:** Mỗi nhịp hồi `4%` HP và cộng dồn Công, Bạo Kích, Phản Kích, Né Tránh (tới trần `+40%` gốc -> `+18%` v3.2). | Dương (`yang`) · `T4` · `+1.55/s` |
| 10 | **Hổ Khiếu Công** (*虎啸功*) | `+50 HP · +20 MP · +6 Công · +2 Thủ` | **Ngạ Hổ Phác Dương · Cuồng Nộ:** Cộng dồn Bạo Kích & Phản Kích; dưới `40%` HP vào trạng thái Cuồng Nộ, Bạo Kích kèm Phá Giáp. | Cương (`gang`) · `T4` · `+1.45/s` |
| 11 | **Bắc Minh Vô Tướng Công** (*北冥无相功*) | Tâm pháp tối thượng tuyến Thiên Vương | **Bách Xuyên Hội Hải · U Minh Khí Toàn:** Hút HP/MP khi đánh, tá kình giảm sát thương và khuếch đại Công nghịch biến theo lượng MP còn lại. | Âm (`yin`) · `T5` · `+1.85/s` |
| 12 | **Tẩy Tủy Kinh · Phạm Thiên Tạo Hóa Công** | Tâm pháp tối thượng tuyến Thiếu Lâm / Thiên Vương | Siêu phòng ngự, thanh tẩy trạng thái bất lợi diện rộng và phản chấn toàn diện. | Cương/Dương (`gang`) · `T5` · `+1.85/s` |

**9 Nhánh Võ Học Chiêu Thức *Võ Lâm Quần Hiệp Truyện* (Ánh Xạ Về 6 Tinh Thông Vũ Khí `v3.2`):**
- **Quyền Chưởng (`quyen`):** *Tiêu Dao Quyền Pháp*, *Thiên Sơn Lục Dương Chưởng*, *Túy Quyền*, *Tồi Tâm Hủ Hồn Chưởng*, *Bái Nguyệt Thất Tuyệt*, *Như Lai Cửu Ấn*, *Giáng Long Thập Bát Chưởng* *(lưu ý: loại bỏ hoàn toàn Dã Cầu Quyền / Đả Cẩu Quyền khỏi bộ Tân Thủ v3.2)*.
- **Chỉ Trảo & Thoái Pháp (`quyen`):** *Tiêu Dao Chỉ*, *Phi Bộc Liên Hoàn Chỉ*, *Nhất Dương Chỉ*, *Lục Mạch Thần Kiếm*, *Thiếu Thương Kiếm Pháp*, *Triền Ti Bát Trảo*, *Phong Thần Thoái*.
- **Kiếm Pháp (`kiem`):** *Tiêu Dao Kiếm Pháp*, *Chư Tử Kiếm Pháp*, *Độc Cô Cửu Kiếm*, *Thái Vương Tứ Thần Kiếm*, *Tình Ý Thất Kiếm*, *Tịch Tà Kiếm Pháp*.
- **Đao Pháp (`dao`):** *Tiêu Dao Đao Pháp*, *Tu La Đao Pháp*, *Hồ Gia Đao Pháp*, *Hổ Khiếu Đao Pháp*, *Vô Cực Đao Pháp*, *Phích Lịch Đao Pháp*.
- **Côn Pháp (`con`):** *Tiêu Dao Côn Pháp*, *Đả Cẩu Bổng Pháp*, *Túy Côn*, *Đạt Ma Côn Pháp*.
- **Ám Khí (`amkhi`):** *Mãn Thiên Lưu Tinh*, *Sinh Tử Phù*, *Tiểu Lý Phi Đao*, *Cổ Huyết Thần Đạn*, *Dược Vương Thần Châm*.
- **Cầm Công & Đoản Binh (`amluat`):** *Phong Hoa Tuyết Nguyệt Khúc*, *Bi Hoan Ly Hợp Khúc*, *Tứ Đại Mỹ Nhân Khúc*, *Ngọc Tiêu Quyết*, *Phòng Huyền Linh Bi*, *Mặc Bút Tam Tuyệt*.

---

## 5. Đặc Tả Đội Hình Thực Chiến Giai Đoạn Live (`v3.4` Wave 39 — `36` Quyển = `14` Tâm Pháp Nội Công + `22` Bí Kíp Võ Học Trong `portedXinfaDataset.json`)

> **Cập nhật Wave 39 (`v3.4`, `2026-12-05`):** Toàn bộ `36` quyển sống (`src/data/xinfa/portedXinfaDataset.json`, `3.4.0-xinfa-port`) được tách rạch ròi giữa **`14` Tâm Pháp Nội Công (`manualCategory: 'heart_method'`, `0` chiêu chủ động, `0` `EXCHANGE_PIANXIANG`)** và **`22` Bí Kíp Võ Học (`manualCategory: 'martial_skill'`, `0` Chu Thiên, cấm lắp khay Vận Hành)**; toàn bộ `36/36` quyển có bìa sách Ông Đồ riêng (`/assets/ui/wuxia-ui/xinfa/books/<scrollId>.png`). Chiến đấu chuẩn hóa **2 ô `[1] Auto` + `[3] Thân Pháp` (`0` `[2]`/`[4]`, `0` `[Shift]` Dash)** + **Hard MP Gate** + **`[Q]` nội tại duy nhất** trên `Thái Cực Kiếm Pháp` & `Thái Cực Quyền`.

| Phân Nhóm | `14` Tâm Pháp Nội Công (`heart_method`) | `22` Bí Kíp Võ Học (`martial_skill` · `4` nút/quyển) | Tổng Quyển | Tổng `+CT/s` Gốc |
|---|---|---|---:|---:|
| **Tân Thủ Duy Nhất** | `co_ban_noi_cong` (*Cơ Bản Nội Công*, `T1` Dương, `9` nút, `2` Thiên Phú: `Cố Bản Thổ Nạp`, `Bồi Nguyên Đạo Dẫn`) | *(Nhận `1/6` Chiêu Cơ Bản Xuất Thân `3 MP`, `0s` CD, tự thăng bậc `0/100/300/900/2700 → Cao Cấp`)* | **1** | `+0.45/s` |
| **Thiếu Lâm Tự (`Tàng Kinh Các`)** | `4` quyển: `thieu_lam_thien_tong_van_thu` *(alias: `thieu_lam_la_han_phuc_ma_cong`)*, `thieu_lam_kim_chung_trao`, `thieu_lam_cuu_duong_cong`, `thieu_lam_dich_can_kinh` (`9` Thiên Phú, `1` `MainOnly`) | `10` quyển (`bk_tl_*`): Đao (`Võ/Tuyệt/Trấn`), Quyền (`Võ/Tuyệt/Trấn`), Côn (`Võ/Tuyệt/Trấn`), `bk_tl_nhat_vi_do_giang` (`Thân`) — `0` `[Q]` Parry | **14** | `+4.90/s` |
| **Võ Đang Phái (`Tàng Kinh Các`)** | `4` quyển: `vo_dang_noi_dan_tam_phap`, `vo_dang_cuu_duong_cong`, `vo_dang_thai_cuc_than_cong`, `vo_dang_thuan_duong_vo_cuc` (`9` Thiên Phú, `1` `MainOnly`) | `7` quyển (`bk_vd_*`): Kiếm (`Võ/Tuyệt/Trấn` gồm **`bk_vd_thai_cuc_kiem` `[Q]` nội tại**), Quyền (`Võ/Tuyệt/Trấn` gồm **`bk_vd_thai_cuc_quyen` `[Q]` nội tại**), `bk_vd_the_van_tung` (`Thân`) | **11** | `+4.95/s` |
| **Giang Hồ Tán Tu (`sectId: null`)** | `5` quyển: `giang_ho_thai_huyen_than_cong` (`T5` Cương, `3` Thiên Phú gồm `Bạch Thủ Thái Huyền` `MainOnly`), `giang_ho_van_doc_chan_kinh`, `giang_ho_huyen_am_tam_phap` (`320` Bạc), `giang_ho_thien_nhan_quyet` (`300` Bạc), `giang_ho_than_chieu_cong` (`11` Thiên Phú) | `5` quyển: `giang_ho_ngu_phong_kiem_quyet` (`280` Bạc), `giang_ho_cuong_phong_dao_phap` (`320` Bạc), `giang_ho_huyen_am_tieu_phap` (`320` Bạc), `giang_ho_man_thien_hoa_vu` (`360` Bạc), `giang_ho_kim_nhan_cong` (`240` Bạc) | **10** | `+6.25/s` |

**Kiểm định toàn vẹn Giai đoạn Live (`v3.4` — `36` quyển · `178` nút DAG = `90` nút Tâm Pháp + `88` nút Bí Kíp · `31` Thiên Phú Realtime tự kích `100%` gồm `3` `MainOnly` · `28` chiêu sống = `6` Cơ Bản Xuất Thân + `22` Bí Kíp gồm `2` `[Q]` nội tại · `0` `EXCHANGE_PIANXIANG` · `0` `heartWeiLi` · `0` sect-lock):**
- Chi tiết từng quyển, ID nút, `31` Thiên Phú Realtime và `22` Bí Kíp xem tại **Mục §0.1–§0.2** phía trên và phụ lục tự động trích xuất từ code [CODE_TRUTH_CATALOG_APPENDIX_V3_4.md](../../reports/CODE_TRUTH_CATALOG_APPENDIX_V3_4.md).
