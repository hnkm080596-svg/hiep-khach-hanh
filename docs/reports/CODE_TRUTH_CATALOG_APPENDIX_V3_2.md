# Phụ Lục Kiểm Kê Dữ Liệu Thực Tế Từ Code ("CODE-TRUTH CATALOG — v3.2 Zero-Contradiction") — Hiệp Khách Hành

> [!IMPORTANT]
> **100% Trích Xuất Tự Động Từ Mã Nguồn Runtime Sau Wave 33 Contradiction Zero-Out (`2026-12-04`)** (`src/data/**`, `src/core/**`, `src/services/**`, `src/locales/vi.json`, `supabase/migrations/*.sql`, `public/assets/**`) — **0% Suy Đoán, 0% Đọc Docs, 0 Mâu Thuẫn Nội Bộ.**
> Dùng kèm với báo cáo kiểm toán chức năng tại [code_truth_feature_audit.md](file:///C:/Users/hnkm0/.gemini/antigravity/brain/1f8d1254-7ab6-4fae-9122-49e60cef4872/code_truth_feature_audit.md) (bản lưu repo: [CODE_TRUTH_FEATURE_AUDIT_V3_2.md](file:///e:/HiepKhachHanh/docs/reports/CODE_TRUTH_FEATURE_AUDIT_V3_2.md)).

## Tổng Quan Số Lượng Thực Thể Đang Tồn Tại Trong Code (`v3.2`)

| Nhóm Dữ Liệu | Tổng Số Trong Code | Ghi Chú Trạng Thái Thực Tế Sau Wave 33 |
|---|---:|---|
| Cảnh Giới (`REALM_IDS`) | **6** | 4 sống (`postnatal`, `innate`, `grandmaster`, `great_grandmaster`), 2 ngủ đông (`martial_sovereign`, `martial_monarch`); trần phẳng `wuXing <= 200`, `fuYuan <= 100`; cổng Đột Phá = `>= 1` Lục Căn Tầng 0 đạt trần (0 Liên Tầng, 0 Bát Mạch chặn) |
| Xuất Thân Khởi Tạo (`ORIGINS_CATALOG`) | **6** | 6 Xuất Thân cố định `+10` Lục Căn + 1 Thiên Phú Xuất Thân; gốc `Lục Căn = 0`, `Lục Binh = 0`, `Ngũ Tính = 0`, random `Ngộ Tính + Phúc Duyên = 10` |
| Minh Ký Độc Lập (`MING_JI_CATALOG_13`) | **13** | **13/13** chiều đã nối emitter nền; **100% silent telemetry** (`0` chỉ số Layer 6, `0` thưởng chế tác/offline/pity) |
| Bể Thiên Phú Đột Phá Cũ (`ALL_TALENTS_BY_ID`) | **0 active** | Đã gỡ hoàn toàn cơ chế Đột Phá chọn Thiên Phú (`selectedTalentIds = []`, `0` roll); **Thiên Phú = `[Xuất Thân]` + `[Tâm Pháp]` đang đeo** |
| Tâm Pháp V3 & 5 Cảnh Giới (`XINFA_SCROLLS_BY_ID`) | **13 / 5 bậc** | **117** nút DAG = **91** nút nâng 5 cấp (`isRoot`, Stat, Skill: `Max Lv = 5`, `1.00×..2.00×`: `Sơ Khuy Môn Kính → Đăng Đường Nhập Thất → Lô Hỏa Thuần Thanh → Đăng Phong Tạo Cực → Đạo`) + **26** `Thiên Phú Tâm Pháp` (`type = 3`, `Max Lv = 1`, **tự kích `100%` trên CẢ Chủ lẫn Phụ**); `+Chu Thiên/s` theo vai trò **Chủ `100%` / Phụ `33.3%` / Đã học `10%`** (cần Chủ để vận công online/offline); **0 sect-lock trong Xinfa**; Tán Công hoàn `80%` `Tâm Đắc + Kinh Nghiệm Chiến Đấu` |
| Quán Thông & Áo Nghĩa | **6 / 5** | 6 Quán Thông + 26 `Thiên Phú Tâm Pháp` chạy thật 60Hz qua `XinfaCombatEffectsV3.ts` & `WuxiaDamagePipeline.ts` |
| Võ Học (`listAllV3MartialSkills`) | **140** | Gồm **14** chiêu mang tag `parry` cho ô `[Q]` (khớp `parryAnimClip` theo từng loại vũ khí; ẩn `[Q]` trên HUD khi chưa lắp chiêu phản đòn); sát thương nhân `1.00×..2.00×` theo cấp nút Kỹ Năng |
| Bị Động Trong Registry (`listAllV3SharedPassives`) | **58** | 26 `Thiên Phú Tâm Pháp` V3 tự kích `100%` trên cả Chủ/Phụ (trừ `mainOnly`) + 32 bị động môn phái tham chiếu |
| Thảo Dược / Nông Sản / Y-Độc / Rượu / Cá / Tơ | **16 / 4 / 24 / 6 / 5 / 2** | 16 thảo dược (`16/16` icon `128×128`) + 4 nông sản; 24 công thức Y/Độc; **6 Danh Tửu** (`60s` CD, `0` Tâm Đắc phẳng, **`+8%..32%` Chu Thiên `30m`**); **5 loài Cá** (`isMeat: true`, Thiếu Lâm Xuất Gia cấm ăn); **0** drop Ngũ Hành / mồ côi (`orphanedWuXingDrops = 0`) |
| Bản Đồ 3D / Bến Thuyền / NPC / Tài Nguyên / Đảo | **12 / 4 / 59 / 18 / 17** | 12 bản đồ (20 cổng), Thuyền giới hạn đúng **4 Bến Thuyền**; 59 NPC (4 dịch vụ thế giới sạch); 18 điểm tài nguyên (`0` EXP nghề cũ); **6 ô trồng cố định** (`0` cấp đảo, `0` cuộn Ẩn Sĩ ma); **Cầm Đài (`5` bản BGM) & Kỳ Bàn**: `8h` CD, `15 Hoạt Lực + 60 EXP` |
| Chiến Bào Phổ / Mã Phu / Thương Hội / Chợ P2P | **4 trang / 10 bậc / 22 món / 0 giả** | 6 ô độc lập khóa Cảnh Giới, `forgeUsesRemaining` (`0` Độ Bền); 10 bậc ngựa Mã Phu; **22 món Thương Hội**; Chợ P2P 1-Ví nối **8 endpoint Supabase thật** (`sync_unified_player_wallet_v3`, `cancel_consignment_listing_v3`, `3..8` ô Thành Tựu, `0` trần `1,500`/ngày cho P2P; khóa khi Guest) |
| 10 Ngọc Ngũ Tính 4 Bậc / Bộ Trang Bị | **10 / 12** | **10 Ngọc V3 đầy đủ** (`Tật Ảnh` +`counterRate`, `Bất Động` +`regenMpTurnPct`, `Đá Trợ Rèn` khi rèn, ghép `3→1`); **12 Bộ v3.2** sạch `0` kháng Ngũ Hành cũ |
| Môn Phái (Rule A13) | **5** | **2 LIVE** (`thieu_lam`, `vo_dang` — tách rời 100% khỏi Xinfa, lĩnh quyển V3 khởi đầu `0` Cống Hiến qua `Tàng Kinh Các` / `impartHeartMethodScroll`, **5 Công Khóa Tự Động** nối `combatGaugeHook.onAutoDutyClaimed`, **0** nút công vụ 0-phí cũ); **3 KHÓA `Chưa Mở`** |
| Nhiệm Vụ / Thành Tựu / Ngoại Trang | **30 / 12 / 8** | 4 nhóm chuẩn (`Ngày` 5 = `125` Nhàn Du, `Tuần` 4, `Kỳ Ngộ` 10 tự nổ, **12/12 Thành Tựu LIVE**); **0 rơi `outfitTokens`/`cosmeticSilk`** khi Tủ Y Phục khóa `"Chưa Mở"` |
| Bí Cảnh / Boss Hoàng Kim / Vòng Sáng JX1 | **7 / 5 / 6** | 7 Bí Cảnh & 5 Boss vẫn ở mức 1-click rút gọn (sạch `0` drop Ngũ Hành/mồ côi; Hòm Thưởng `x1/x2/x3` LIVE); 6 Vòng Sáng JX1 vẫn `DORMANT` |
| Save Slices / Supabase SQL / Âm Thanh WAV | **20 / 5 file SQL / 72** | Key save tách theo `userId` + flush `pagehide/beforeunload`; **5 file migration** (14 bảng / 16 RPC, **8 endpoint P2P + Auth đang gọi thật**); 38/72 WAV kích hoạt |

---
## 1. Cảnh Giới & Bảng Trần Chỉ Số Gọn (`CompactRealmCaps.ts`)
Nguồn: [realm.ts](file:///e:/HiepKhachHanh/src/core/foundation/realm.ts), [CompactRealmCaps.ts](file:///e:/HiepKhachHanh/src/core/stats/CompactRealmCaps.ts), [ChienBaoPhoSystem.ts](file:///e:/HiepKhachHanh/src/core/equipment/ChienBaoPhoSystem.ts)
> Trần phẳng `Ngộ Tính = 200` (`FLAT_WUXING_CAP`) và `Phúc Duyên = 100` (`FLAT_FUYUAN_CAP`) áp dụng đồng nhất cho MỌI Cảnh Giới. HP/MP dùng hệ số `× 0.1` (`UnitStatAssembler.ts`).

| ID | Tên Việt | Trạng Thái | Trần Tổng | Core L0/L1/L2/L5/L6 | Nhận Thức L0/L1/L2/L5/L6 | Ngộ Tính / Phúc Duyên | Thành Thục | HP / MP Nền | Tâm Pháp Phụ | Trang Chiến Bào | Bậc Bát Mạch | Thể Lực |
|---|---|---|---:|---|---|---|---|---|---:|---:|---:|---:|
| `postnatal` | Hậu Thiên | `LIVE` | 60 | `16/10/12/20/2` | `16/9/11/21/3` | `200 / 100` | 50 | `600 / 120` | 1 | 1 | 1 | 480 |
| `innate` | Tiên Thiên | `LIVE` | 120 | `32/20/24/40/4` | `32/18/22/42/6` | `200 / 100` | 100 | `1400 / 220` | 2 | 2 | 2 | 600 |
| `grandmaster` | Tông Sư | `LIVE` | 200 | `54/34/40/65/7` | `54/30/36/70/10` | `200 / 100` | 150 | `2800 / 360` | 2 | 3 | 3 | 720 |
| `great_grandmaster` | Đại Tông Sư | `LIVE` | 300 | `80/50/60/100/10` | `80/45/55/105/15` | `200 / 100` | 200 | `5000 / 540` | 3 | 4 | 4 | 840 |
| `martial_sovereign` | Võ Tông | `DORMANT` | 350 | `95/58/70/115/12` | `95/52/64/121/18` | `200 / 100` | 220 | `6500 / 720` | 3 | 4 | 5 | 960 |
| `martial_monarch` | Võ Vương | `DORMANT` | 400 | `110/66/80/130/14` | `110/60/74/136/20` | `200 / 100` | 250 | `8200 / 920` | 3 | 4 | 6 | 1080 |

---
## 2. 6 Xuất Thân Khởi Tạo (`originsCatalog.ts` — `LIVE End-to-End`)
Nguồn: [originsCatalog.ts](file:///e:/HiepKhachHanh/src/data/character/originsCatalog.ts), [CharacterCreationSystem.ts](file:///e:/HiepKhachHanh/src/core/character/CharacterCreationSystem.ts)
> Lục Căn gốc khởi tạo = `0/0/0/0/0/0`, Lục Binh = `0/0/0/0/0/0`, Ngũ Tính = `0/0/0/0/0`, `Ngộ Tính + Phúc Duyên = 10` (ngẫu nhiên, cho phép gieo lại).

| Origin ID | Tên Việt | Lục Căn Cố Định Cộng Thêm | Bạc Khởi Đầu | Thiên Phú Xuất Thân | Hiệu Ứng Thực Thi (`passiveModifiers`) |
|---|---|---|---:|---|---|
| `vo_gia` | Võ Gia Tử Đệ | `{"genGu":4,"tiLi":4,"shenFa":2}` | +0 | **Gia Truyền Võ Huấn** | +5% Sát thương Ngoại công. |
| `thu_sinh` | Thư Hương Môn Đệ | `{"neiLi":5,"jingJue":3,"shenFa":2}` | +0 | **Bác Cổ Thông Kim** | +8% tốc độ tích lũy Tâm Đắc Chu Thiên. |
| `thuong_gia` | Thương Gia Thế Gia | `{"jingJue":3,"zhiJue":3,"shenFa":2,"neiLi":2}` | +150 | **Thông Thương Tứ Hải** | Giảm 10% giá mua tại Thương Nhân NPC, miễn 0% phí ký gửi và khởi đầu +150 Bạc. |
| `y_gia` | Thế Gia Y Dược | `{"zhiJue":4,"jingJue":4,"neiLi":2}` | +0 | **Hạnh Lâm Xuân Ấm** | +15% hiệu quả hồi phục đan dược và +10% kinh nghiệm Y Thuật. |
| `du_hiep` | Giang Hồ Du Hiệp | `{"shenFa":5,"tiLi":3,"zhiJue":2}` | +0 | **Phong Trần Khách** | +6% tốc độ di chuyển và +4% tỷ lệ né tránh. |
| `phat_dao_duyen` | Phật Đạo Hữu Duyên | `{"genGu":4,"neiLi":4,"jingJue":2}` | +0 | **Thanh Tịnh Tu Tâm** | +10% Nội phòng hộ thể và giảm 10% hao tổn Tâm Trạng khi rèn luyện. |

---
## 3. 13 Minh Ký Độc Lập (`MingJiCatalog.ts` & `MingJiSystem.ts` — 100% Silent Telemetry)
Nguồn: [MingJiCatalog.ts](file:///e:/HiepKhachHanh/src/core/mingji/MingJiCatalog.ts), [MingJiSystem.ts](file:///e:/HiepKhachHanh/src/core/mingji/MingJiSystem.ts)
> Cả **13/13** chiều đều nối emitter nền vào save, nhưng `buildMingJiLayer6Contribution()` trả rỗng và `resolveMingJiUtilityBonuses()` trả toàn bộ **`0`** (**0 chỉ số Layer 6, 0 thưởng chế tác, 0 thưởng offline, 0 thưởng pity**).

| Word ID | Tên Việt | Nhóm | Ngưỡng Mở | Emitter Sống (`v3.2`) | Tác Động Combat / Craft / Offline / Pity |
|---|---|---|---:|---|---|
| `chien` | Chữ Chiến | `martial` | 100 | **Có (13/13 đã nối)** | **0** (`100% silent telemetry`) |
| `kiem` | Chữ Kiếm | `martial` | 100 | **Có (13/13 đã nối)** | **0** (`100% silent telemetry`) |
| `the` | Chữ Thể | `martial` | 100 | **Có (13/13 đã nối)** | **0** (`100% silent telemetry`) |
| `tam` | Chữ Tâm | `martial` | 100 | **Có (13/13 đã nối)** | **0** (`100% silent telemetry`) |
| `tinh` | Chữ Tinh | `martial` | 100 | **Có (13/13 đã nối)** | **0** (`100% silent telemetry`) |
| `khi` | Chữ Khí | `six_arts_homestead` | 100 | **Có (13/13 đã nối)** | **0** (`100% silent telemetry`) |
| `dan` | Chữ Đan | `six_arts_homestead` | 100 | **Có (13/13 đã nối)** | **0** (`100% silent telemetry`) |
| `tuu` | Chữ Tửu | `six_arts_homestead` | 100 | **Có (13/13 đã nối)** | **0** (`100% silent telemetry`) |
| `cam` | Chữ Cầm | `six_arts_homestead` | 100 | **Có (13/13 đã nối)** | **0** (`100% silent telemetry`) |
| `thao` | Chữ Thảo | `six_arts_homestead` | 100 | **Có (13/13 đã nối)** | **0** (`100% silent telemetry`) |
| `hiep` | Chữ Hiệp | `jianghu` | 100 | **Có (13/13 đã nối)** | **0** (`100% silent telemetry`) |
| `tieu` | Chữ Tiêu | `jianghu` | 100 | **Có (13/13 đã nối)** | **0** (`100% silent telemetry`) |
| `duyen` | Chữ Duyên | `jianghu` | 100 | **Có (13/13 đã nối)** | **0** (`100% silent telemetry`) |

---
## 4. Tâm Pháp V3 (13 Quyển), 117 Nút DAG (91 Max Lv 5 + 26 Thiên Phú Max Lv 1), 6 Quán Thông, 5 Áo Nghĩa, 140 Võ Học & 58 Bị Động
Nguồn: [xinfaCatalogV3.ts](file:///e:/HiepKhachHanh/src/data/xinfa/xinfaCatalogV3.ts), [TalentGraph.ts](file:///e:/HiepKhachHanh/src/core/xinfa/TalentGraph.ts), [XinfaDeck.ts](file:///e:/HiepKhachHanh/src/core/xinfa/XinfaDeck.ts), [XinfaCombatEffectsV3.ts](file:///e:/HiepKhachHanh/src/core/combat/XinfaCombatEffectsV3.ts), [V3SkillAndPassiveRegistry.ts](file:///e:/HiepKhachHanh/src/core/xinfa/V3SkillAndPassiveRegistry.ts)

### 4.1. Toàn Bộ 13 Quyển Tâm Pháp Live (`Tân Thủ + Thiếu Lâm + Võ Đang` — `0` Sect-Lock)
> Trọng số `+Chu Thiên/s`: **Chủ `100%` · Phụ `33.3%` · Đã học chưa đeo `10%`** (bắt buộc lắp Chủ Tâm Pháp `mainScrollId !== null` để vận công online/offline). Rời/phản phái không bao giờ khóa hay xóa bí kíp; chỉ `Tán Công` (`80%` `netPaidInsight` & `netPaidCombatExp`) mới quên bí kíp.

| Scroll ID | Tên Việt | Phẩm | Nguồn Tiếp Nhận | Ngũ Tính Chính | Chu Thiên Gốc Lv1 (`×1.0..2.0`) | Nút Gốc | Tổng Số Nút DAG | Đổi Tính (`EXCHANGE`) |
|---|---|---:|---|---|---:|---|---:|---|
| `starter_tho_nap_thuat` | Chu Thiên Thổ Nạp Thuật | `1` | Tân Thủ Cơ Bản | `rou` | **+0.45/s** *(100%/33.3%/10%)* | `tnt_root` | 8 | Không |
| `starter_huyen_nguyen_binh_quyet` | Huyền Nguyên Tán Công | `1` | Tân Thủ Cơ Bản | `yang` | **+0.45/s** *(100%/33.3%/10%)* | `hnb_root` | 9 | Không |
| `starter_kim_nhan_thanh_tam` | Kim Nhạn Thanh Tâm Quyết | `1` | Tân Thủ Cơ Bản | `yin` | **+0.4/s** *(100%/33.3%/10%)* | `knt_root` | 8 | Không |
| `thieu_lam_la_han_phuc_ma_cong` | La Hán Phục Ma Công | `2` | Tàng Kinh Các Thiếu Lâm | `gang` | **+0.65/s** *(100%/33.3%/10%)* | `tl_lh_root` | 8 | Không |
| `thieu_lam_kim_chung_trao` | Kim Chung Tráo · Kim Cang Thể | `3` | Tàng Kinh Các Thiếu Lâm | `gang` | **+0.95/s** *(100%/33.3%/10%)* | `tl_kct_root` | 8 | Không |
| `thieu_lam_dat_ma_tam_kinh` | Đạt Ma Tâm Kinh · Vi Đà Côn Phổ | `3` | Tàng Kinh Các Thiếu Lâm | `gang` | **+1.05/s** *(100%/33.3%/10%)* | `tl_dm_root` | 10 | Không |
| `thieu_lam_cuu_duong_cong` | Thiếu Lâm Cửu Dương Công | `4` | Tàng Kinh Các Thiếu Lâm | `yang` | **+1.4/s** *(100%/33.3%/10%)* | `tl_cd_root` | 9 | Không |
| `thieu_lam_dich_can_kinh` | Dịch Cân Kinh | `5` | Tàng Kinh Các Thiếu Lâm | `gang` | **+1.8/s** *(100%/33.3%/10%)* | `tl_dck_root` | 9 | Có |
| `vo_dang_noi_dan_tam_phap` | Võ Đang Thiếu Dương Nội Đan | `2` | Tử Tiêu Đạo Tạng Võ Đang | `rou` | **+0.65/s** *(100%/33.3%/10%)* | `vd_nd_root` | 9 | Không |
| `vo_dang_cuu_duong_cong` | Võ Đang Cửu Dương Công | `3` | Tử Tiêu Đạo Tạng Võ Đang | `yang` | **+1/s** *(100%/33.3%/10%)* | `vd_cd_root` | 9 | Không |
| `vo_dang_chan_vo_that_tiet` | Chân Võ Thất Tiệt Tâm Pháp | `4` | Tử Tiêu Đạo Tạng Võ Đang | `yang` | **+1.35/s** *(100%/33.3%/10%)* | `vd_cv_root` | 10 | Không |
| `vo_dang_thuan_duong_vo_cuc` | Thuần Dương Vô Cực Công | `5` | Tử Tiêu Đạo Tạng Võ Đang | `yang` | **+1.75/s** *(100%/33.3%/10%)* | `vd_td_root` | 9 | Không |
| `vo_dang_thai_cuc_than_cong` | Thái Cực Thần Công | `5` | Tử Tiêu Đạo Tạng Võ Đang | `rou` | **+1.85/s** *(100%/33.3%/10%)* | `vd_tc_root` | 11 | Có |

### 4.2. Kiểm Kê Toàn Bộ 117 Nút DAG (91 Nút `Max Lv = 5` + 26 `Thiên Phú Tâm Pháp` `Max Lv = 1`)
> Mọi nút có thể nâng (`isRoot`, Stat, Skill) đều có **`Max Lv = 5`** (`1.00× / 1.25× / 1.50× / 1.75× / 2.00×`, 100% đếm giờ, Nút Võ Kỹ tốn song quỹ `Tâm Đắc + Kinh Nghiệm Chiến Đấu`); chỉ **26 nút `Thiên Phú Tâm Pháp` (`type = 3`)** có **`Max Lv = 1`** và **tự kích hoạt `100%` trên CẢ Ô Chủ lẫn Ô Phụ** (trừ thẻ `mainOnly: true`). Chỉ số nút Stat/Root áp dụng **Chủ `100%` / Phụ `33.3%` / Chưa đeo `0%`**.

| Scroll ID | Node ID | Tên Việt | Loại | Max Lv | Phí/Cấp (`Tâm Đắc / Chiến Đấu`) | Tiền Đề | Chỉ Số / Mở Khóa (Mỗi Cấp) |
|---|---|---|---|---:|---|---|---|
| `starter_tho_nap_thuat` | `tnt_root` | Thổ Cố Nạp Tân (Khởi Mạch) | Gốc | 5 | 0 | Gốc | flat:{"genGu":2,"neiLi":2,"maxHp":40,"maxMp":15} · px:{"rou":4} · weiLi:+18 |
| `starter_tho_nap_thuat` | `tnt_sk_quyen` | Thái Tổ Trường Quyền | Võ Kỹ | 5 | 45 / 27 | `tnt_root` | skill:`skill_starter_thai_to_truong_quyen` · flat:{"quyen":5} |
| `starter_tho_nap_thuat` | `tnt_sk_con` | Bàn Long Nhập Môn Côn | Võ Kỹ | 5 | 45 / 27 | `tnt_root` | skill:`skill_starter_ban_long_con` · flat:{"con":5} |
| `starter_tho_nap_thuat` | `tnt_attr_cangot` | Cố Bản Bồi Nguyên | Chỉ Số | 5 | 55 | `tnt_root` | flat:{"genGu":2,"tiLi":1,"maxHp":25} · px:{"rou":2} · weiLi:+8 |
| `starter_tho_nap_thuat` | `tnt_sk_parry` | Hồi Phong Cách Đỡ | Võ Kỹ | 5 | 80 / 48 | `tnt_sk_quyen`, `tnt_attr_cangot` | skill:`skill_starter_hoi_phong_cach_do` · flat:{"blockRating":6} |
| `starter_tho_nap_thuat` | `tnt_sk_agile` | Nhạn Hành Bộ Pháp | Võ Kỹ | 5 | 80 / 48 | `tnt_sk_con`, `tnt_attr_cangot` | skill:`skill_starter_nhan_hanh_bo` · flat:{"shenFa":2,"qingGong":8} |
| `starter_tho_nap_thuat` | `tnt_attr_noili` | Chu Thiên Điều Tức | Chỉ Số | 5 | 70 | `tnt_attr_cangot` | flat:{"neiLi":2,"jingJue":1,"maxMp":12} · px:{"rou":2} · weiLi:+6 |
| `starter_tho_nap_thuat` | `tnt_ps_phanban` | Phản Bản Hồi Khí | Thiên Phú | 1 | 110 | `tnt_attr_noili` | passive:`passive_starter_phan_ban_hoi_khi` |
| `starter_huyen_nguyen_binh_quyet` | `hnb_root` | Tử Khí Huyền Nguyên (Khởi Mạch) | Gốc | 5 | 0 | Gốc | flat:{"tiLi":2,"genGu":2,"maxHp":45,"maxMp":15} · px:{"yang":4} · weiLi:+20 |
| `starter_huyen_nguyen_binh_quyet` | `hnb_sk_kiem1` | Tâm Ý Lục Hợp Kiếm | Võ Kỹ | 5 | 50 / 30 | `hnb_root` | skill:`skill_starter_tam_y_luc_hop_kiem` · flat:{"kiem":6} |
| `starter_huyen_nguyen_binh_quyet` | `hnb_sk_dao1` | Khai Sơn Toái Ngọc Đao | Võ Kỹ | 5 | 50 / 30 | `hnb_root` | skill:`skill_starter_khai_son_dao` · flat:{"dao":6} |
| `starter_huyen_nguyen_binh_quyet` | `hnb_attr_tili` | Cường Cốt Dưỡng Lực | Chỉ Số | 5 | 60 | `hnb_root` | flat:{"tiLi":2,"genGu":1,"maxHp":22} · px:{"yang":2,"gang":1} · weiLi:+9 |
| `starter_huyen_nguyen_binh_quyet` | `hnb_sk_kiem2` | Bạch Hồng Quán Nhật | Võ Kỹ | 5 | 95 / 57 | `hnb_sk_kiem1`, `hnb_attr_tili` | skill:`skill_starter_bach_hong_quan_nhat` · flat:{"kiem":4} |
| `starter_huyen_nguyen_binh_quyet` | `hnb_sk_dao2` | Lực Phách Hoa Sơn | Võ Kỹ | 5 | 95 / 57 | `hnb_sk_dao1`, `hnb_attr_tili` | skill:`skill_starter_luc_phach_hoa_son` · flat:{"dao":4} |
| `starter_huyen_nguyen_binh_quyet` | `hnb_sk_parry` | Hoành Binh Tá Lực | Võ Kỹ | 5 | 90 / 54 | `hnb_attr_tili` | skill:`skill_starter_hoanh_binh_ta_luc` · flat:{"blockRating":8} |
| `starter_huyen_nguyen_binh_quyet` | `hnb_attr_chinhxac` | Ngưng Thần Quán Binh | Chỉ Số | 5 | 75 | `hnb_sk_parry` | flat:{"zhiJue":2,"neiLi":1} · pct:{"externalDamageBonusPct":0.015} · px:{"yang":2} · weiLi:+7 |
| `starter_huyen_nguyen_binh_quyet` | `hnb_ps_cuongthe` | Huyền Nguyên Cương Thể | Thiên Phú | 1 | 120 | `hnb_attr_chinhxac` | passive:`passive_starter_huyen_nguyen_cuong_the` |
| `starter_kim_nhan_thanh_tam` | `knt_root` | Cửu Thủ Dưỡng Khí (Khởi Mạch) | Gốc | 5 | 0 | Gốc | flat:{"shenFa":2,"neiLi":2,"maxMp":25} · px:{"yin":4} · weiLi:+18 |
| `starter_kim_nhan_thanh_tam` | `knt_sk_amkhi1` | Lưu Tinh Phi Trịch | Võ Kỹ | 5 | 50 / 30 | `knt_root` | skill:`skill_starter_luu_tinh_phi_trich` · flat:{"amkhi":6} |
| `starter_kim_nhan_thanh_tam` | `knt_sk_amluat1` | Ngưỡng Nguyệt Thừa Lâm Khúc | Võ Kỹ | 5 | 50 / 30 | `knt_root` | skill:`skill_starter_nguong_nguyet_khuc` · flat:{"amluat":6} |
| `starter_kim_nhan_thanh_tam` | `knt_attr_thanphap` | Lăng Không Nhạn Hành | Chỉ Số | 5 | 60 | `knt_root` | flat:{"shenFa":2,"zhiJue":1,"jingJue":1,"qingGong":6} · px:{"yin":2} · weiLi:+8 |
| `starter_kim_nhan_thanh_tam` | `knt_sk_amkhi2` | Mạn Thiên Phi Sa | Võ Kỹ | 5 | 95 / 57 | `knt_sk_amkhi1`, `knt_attr_thanphap` | skill:`skill_starter_man_thien_phi_sa` · flat:{"amkhi":4} |
| `starter_kim_nhan_thanh_tam` | `knt_sk_amluat2` | Thanh Tâm Phổ Thiện Chú | Võ Kỹ | 5 | 95 / 57 | `knt_sk_amluat1`, `knt_attr_thanphap` | skill:`skill_starter_thanh_tam_pho_thien` · flat:{"amluat":4} |
| `starter_kim_nhan_thanh_tam` | `knt_sk_agile` | Kim Nhạn Hoành Không | Võ Kỹ | 5 | 85 / 51 | `knt_attr_thanphap` | skill:`skill_starter_kim_nhan_hoanh_khong` · flat:{"shenFa":2} |
| `starter_kim_nhan_thanh_tam` | `knt_ps_nhananh` | Kim Nhạn Tật Ảnh | Thiên Phú | 1 | 120 | `knt_sk_agile` | passive:`passive_starter_kim_nhan_tat_anh` |
| `thieu_lam_la_han_phuc_ma_cong` | `tl_lh_root` | Nhiếp Tâm Quy Nguyên (Khởi Mạch) | Gốc | 5 | 0 | Gốc | flat:{"tiLi":3,"genGu":4,"neiLi":2,"maxHp":75,"maxMp":20} · px:{"gang":6} · weiLi:+26 |
| `thieu_lam_la_han_phuc_ma_cong` | `tl_lh_sk1` | La Hán Phục Hổ Quyền | Võ Kỹ | 5 | 140 / 84 | `tl_lh_root` | skill:`la_han_phuc_ho_quyen` · flat:{"quyen":8} |
| `thieu_lam_la_han_phuc_ma_cong` | `tl_lh_attr1` | Thiền Võ Cố Thể | Chỉ Số | 5 | 130 | `tl_lh_root` | flat:{"tiLi":2,"genGu":3,"maxHp":32} · px:{"gang":3} · weiLi:+11 |
| `thieu_lam_la_han_phuc_ma_cong` | `tl_lh_sk2` | Đại Lực Kim Cang Chưởng | Võ Kỹ | 5 | 240 / 144 | `tl_lh_sk1` | skill:`dai_luc_kim_cang_chuong` · flat:{"quyen":6,"tiLi":2} |
| `thieu_lam_la_han_phuc_ma_cong` | `tl_lh_sk3` | Kim Cang Trầm Bộ | Võ Kỹ | 5 | 210 / 126 | `tl_lh_attr1` | skill:`kim_cang_tram_bo` · flat:{"genGu":2,"qingGong":10} |
| `thieu_lam_la_han_phuc_ma_cong` | `tl_lh_attr2` | La Hán Quán Đỉnh | Chỉ Số | 5 | 180 | `tl_lh_sk2`, `tl_lh_sk3` | flat:{"neiLi":2,"genGu":2,"zhiJue":1,"maxMp":15} · px:{"gang":3,"yang":1} · weiLi:+10 |
| `thieu_lam_la_han_phuc_ma_cong` | `tl_lh_ps1` | Thiền Tông Vạn Thù | Thiên Phú | 1 | 300 | `tl_lh_attr2` | passive:`passive_tl_thien_tong_van_thu` |
| `thieu_lam_la_han_phuc_ma_cong` | `tl_lh_ps2` | La Hán Hộ Thể Kình | Thiên Phú | 1 | 320 | `tl_lh_attr2` | passive:`passive_tl_la_han_ho_the` |
| `thieu_lam_kim_chung_trao` | `tl_kct_root` | Hoành Luyện Kim Chung (Khởi Mạch) | Gốc | 5 | 0 | Gốc | flat:{"genGu":5,"tiLi":3,"maxHp":120,"blockRating":8} · px:{"gang":8} · weiLi:+34 |
| `thieu_lam_kim_chung_trao` | `tl_kct_attr1` | Thiết Bố Sam Kình | Chỉ Số | 5 | 280 | `tl_kct_root` | flat:{"genGu":4,"maxHp":50,"blockRating":3} · pct:{"neiDefenceAddRate":0.015} · px:{"gang":4} · weiLi:+14 |
| `thieu_lam_kim_chung_trao` | `tl_kct_sk_parry` | Kim Chung Phản Chấn | Võ Kỹ | 5 | 360 / 216 | `tl_kct_root` | skill:`thieu_lam_kim_chung_phan_chan` · flat:{"genGu":4,"blockRating":10} |
| `thieu_lam_kim_chung_trao` | `tl_kct_attr2` | Kim Cang Nộ Mục | Chỉ Số | 5 | 300 | `tl_kct_root` | flat:{"tiLi":3,"neiLi":3,"breakBlockRating":3} · px:{"gang":4,"yang":1} · weiLi:+15 |
| `thieu_lam_kim_chung_trao` | `tl_kct_sk_parry_con` | Hồi Mã Hàng Ma Côn | Võ Kỹ | 5 | 450 / 270 | `tl_kct_sk_parry`, `tl_kct_attr2` | skill:`thieu_lam_hoi_ma_hang_ma_con` · flat:{"con":8} |
| `thieu_lam_kim_chung_trao` | `tl_kct_sk_ult` | Kim Cang Phục Ma Khuyên | Võ Kỹ | 5 | 560 / 336 | `tl_kct_sk_parry`, `tl_kct_attr1` | skill:`thieu_lam_kim_cang_phuc_ma_khuyen` · flat:{"con":10,"genGu":3} |
| `thieu_lam_kim_chung_trao` | `tl_kct_ps1` | Đao Thương Bất Nhập | Thiên Phú | 1 | 500 | `tl_kct_sk_ult` | passive:`passive_tl_dao_thuong_bat_nhap` |
| `thieu_lam_kim_chung_trao` | `tl_kct_ps2` | Kim Cang Bất Hoại Thể | Thiên Phú | 1 | 580 | `tl_kct_sk_parry_con` | passive:`passive_tl_kim_cang_bat_hoai_the` |
| `thieu_lam_dat_ma_tam_kinh` | `tl_dm_root` | Diện Bích Ngộ Thiền (Khởi Mạch) | Gốc | 5 | 0 | Gốc | flat:{"tiLi":4,"neiLi":4,"wuXing":3,"maxHp":95,"maxMp":35} · px:{"gang":8} · weiLi:+36 |
| `thieu_lam_dat_ma_tam_kinh` | `tl_dm_sk1` | Vi Đà Tảo Đường Côn | Võ Kỹ | 5 | 300 / 180 | `tl_dm_root` | skill:`vi_da_tao_duong` · flat:{"con":10} |
| `thieu_lam_dat_ma_tam_kinh` | `tl_dm_sk_chi` | Niêm Hoa Chỉ | Võ Kỹ | 5 | 340 / 204 | `tl_dm_root` | skill:`thieu_lam_niem_hoa_chi` · flat:{"quyen":10} |
| `thieu_lam_dat_ma_tam_kinh` | `tl_dm_attr1` | Tu Di Khí Trụ | Chỉ Số | 5 | 310 | `tl_dm_root` | flat:{"tiLi":4,"neiLi":3,"genGu":2} · px:{"gang":4,"yang":1} · weiLi:+16 |
| `thieu_lam_dat_ma_tam_kinh` | `tl_dm_sk2` | Phong Ma Toàn Trượng | Võ Kỹ | 5 | 460 / 276 | `tl_dm_sk1`, `tl_dm_attr1` | skill:`phong_ma_toan_truong` · flat:{"con":8,"tiLi":3} |
| `thieu_lam_dat_ma_tam_kinh` | `tl_dm_sk3` | Đạt Ma Độ Giang | Võ Kỹ | 5 | 420 / 252 | `tl_dm_sk_chi`, `tl_dm_attr1` | skill:`dat_ma_do_giang` · flat:{"shenFa":4,"qingGong":16} |
| `thieu_lam_dat_ma_tam_kinh` | `tl_dm_attr2` | Phục Ma Quán Kình | Chỉ Số | 5 | 360 | `tl_dm_attr1` | flat:{"zhiJue":3,"breakBlockRating":4} · pct:{"armorPenRate":0.015} · px:{"gang":4} · weiLi:+14 |
| `thieu_lam_dat_ma_tam_kinh` | `tl_dm_sk4` | Phục Ma Thập Bát Côn | Võ Kỹ | 5 | 640 / 384 | `tl_dm_sk2`, `tl_dm_attr2` | skill:`thieu_lam_phuc_ma_thap_bat_con` · flat:{"con":12} |
| `thieu_lam_dat_ma_tam_kinh` | `tl_dm_ps1` | Nhất Vĩ Độ Giang | Thiên Phú | 1 | 520 | `tl_dm_sk3`, `tl_dm_attr2` | passive:`passive_tl_nhat_vi_do_giang` |
| `thieu_lam_dat_ma_tam_kinh` | `tl_dm_ps2` | Đạt Ma Phá Giáp Ý | Thiên Phú | 1 | 600 | `tl_dm_sk4` | passive:`passive_tl_dat_ma_pha_giap` |
| `thieu_lam_cuu_duong_cong` | `tl_cd_root` | Lăng Già Cửu Dương (Khởi Mạch) | Gốc | 5 | 0 | Gốc | flat:{"genGu":6,"neiLi":6,"tiLi":4,"maxHp":160,"maxMp":60} · px:{"yang":12,"gang":4} · weiLi:+46 |
| `thieu_lam_cuu_duong_cong` | `tl_cd_sk1` | Từ Bi Đao Pháp | Võ Kỹ | 5 | 650 / 390 | `tl_cd_root` | skill:`tu_bi_dao_phap` · flat:{"dao":12} |
| `thieu_lam_cuu_duong_cong` | `tl_cd_sk_parry` | Ngưng Đao Cách Trảm | Võ Kỹ | 5 | 720 / 432 | `tl_cd_root` | skill:`ngung_dao_cach_tram` · flat:{"dao":8,"blockRating":10} |
| `thieu_lam_cuu_duong_cong` | `tl_cd_attr1` | Thuần Dương Hộ Mạch | Chỉ Số | 5 | 680 | `tl_cd_root` | flat:{"genGu":5,"neiLi":5,"maxHp":65,"maxMp":24} · px:{"yang":6,"gang":2} · weiLi:+20 |
| `thieu_lam_cuu_duong_cong` | `tl_cd_attr2` | Nhiên Mộc Hỏa Kình | Chỉ Số | 5 | 760 | `tl_cd_attr1` | flat:{"tiLi":4,"zhiJue":3} · pct:{"internalDamageBonusPct":0.018} · px:{"yang":6} · weiLi:+20 |
| `thieu_lam_cuu_duong_cong` | `tl_cd_sk_dao_ult` | Nhiên Mộc Phần Thiên Đao | Võ Kỹ | 5 | 1100 / 660 | `tl_cd_sk1`, `tl_cd_attr2` | skill:`nhien_moc_phan_thien_dao` · flat:{"dao":14,"neiLi":4} |
| `thieu_lam_cuu_duong_cong` | `tl_cd_sk_roar` | Phật Môn Sư Tử Hống | Võ Kỹ | 5 | 1150 / 690 | `tl_cd_sk_parry`, `tl_cd_attr2` | skill:`su_tu_hong` · flat:{"quyen":12,"neiLi":6} |
| `thieu_lam_cuu_duong_cong` | `tl_cd_ps1` | Thanh Phong Phất Sơn | Thiên Phú | 1 | 950 | `tl_cd_sk_dao_ult` | passive:`passive_tl_thanh_phong_phat_son` |
| `thieu_lam_cuu_duong_cong` | `tl_cd_ps2` | Cửu Dương Hộ Tâm | Thiên Phú | 1 | 1000 | `tl_cd_sk_roar` | passive:`passive_tl_cuu_duong_ho_tam` |
| `thieu_lam_dich_can_kinh` | `tl_dck_root` | Đạt Ma Dịch Cân (Khởi Mạch) | Gốc | 5 | 0 | Gốc | flat:{"tiLi":8,"genGu":10,"neiLi":8,"maxHp":240,"maxMp":90} · px:{"gang":16,"yang":8} · weiLi:+65 |
| `thieu_lam_dich_can_kinh` | `tl_dck_attr1` | Thoát Thai Hoán Cốt | Chỉ Số | 5 | 1400 | `tl_dck_root` | flat:{"genGu":6,"tiLi":5,"maxHp":95} · pct:{"neiDefenceAddRate":0.02} · px:{"gang":8,"yang":3} · weiLi:+26 |
| `thieu_lam_dich_can_kinh` | `tl_dck_attr2` | Tẩy Tủy Thông Mạch | Chỉ Số | 5 | 1450 | `tl_dck_root` | flat:{"neiLi":6,"shenFa":4,"zhiJue":4,"jingJue":4,"maxMp":40} · px:{"gang":6,"yang":4} · weiLi:+26 |
| `thieu_lam_dich_can_kinh` | `tl_dck_sk1` | Đại Lực Kim Cang Chỉ | Võ Kỹ | 5 | 1800 / 1080 | `tl_dck_attr1` | skill:`thieu_lam_dai_luc_kim_cang_chi` · flat:{"quyen":15,"breakBlockRating":12} |
| `thieu_lam_dich_can_kinh` | `tl_dck_sk_parry` | Kim Cang Hộ Thể Chưởng | Võ Kỹ | 5 | 1900 / 1140 | `tl_dck_root`, `tl_dck_attr1`, `tl_dck_attr2` | skill:`kim_cang_ho_the_chuong` · flat:{"blockRating":16,"genGu":5} |
| `thieu_lam_dich_can_kinh` | `tl_dck_sk2` | Bàn Nhược Đại Chưởng | Võ Kỹ | 5 | 2400 / 1440 | `tl_dck_attr2` | skill:`thieu_lam_ban_nhuoc_chuong` · flat:{"quyen":18,"neiLi":6} |
| `thieu_lam_dich_can_kinh` | `tl_dck_ps1` | Dịch Cân Tẩy Tủy | Thiên Phú | 1 | 2200 | `tl_dck_sk1` | passive:`passive_tl_dich_can_tay_tuy` |
| `thieu_lam_dich_can_kinh` | `tl_dck_ps2` | Bàn Nhược Phá Chướng | Thiên Phú | 1 | 2400 | `tl_dck_sk2` | passive:`passive_tl_ban_nhuoc_pha_chuong` |
| `thieu_lam_dich_can_kinh` | `tl_dck_ps_main` | Tẩy Tủy Bất Hoại (Vạn Pháp Quy Tông) | Thiên Phú | 1 | 3200 | `tl_dck_sk_parry`, `tl_dck_ps1`, `tl_dck_ps2` | passive:`passive_tl_tay_tuy_bat_hoai` |
| `vo_dang_noi_dan_tam_phap` | `vd_nd_root` | Đạo Tâm Nội Đan (Khởi Mạch) | Gốc | 5 | 0 | Gốc | flat:{"neiLi":4,"shenFa":3,"genGu":2,"maxHp":65,"maxMp":35} · px:{"rou":6} · weiLi:+25 |
| `vo_dang_noi_dan_tam_phap` | `vd_nd_sk1` | Nhiễu Chỉ Nhu Kiếm | Võ Kỹ | 5 | 140 / 84 | `vd_nd_root` | skill:`nhieu_chi_nhu_kiem` · flat:{"kiem":8} |
| `vo_dang_noi_dan_tam_phap` | `vd_nd_sk_quyen` | Võ Đang Miên Chưởng | Võ Kỹ | 5 | 140 / 84 | `vd_nd_root` | skill:`vo_dang_mien_chuong` · flat:{"quyen":8} |
| `vo_dang_noi_dan_tam_phap` | `vd_nd_attr1` | Khí Tụ Đan Điền | Chỉ Số | 5 | 130 | `vd_nd_root` | flat:{"neiLi":3,"genGu":2,"maxMp":18} · px:{"rou":3} · weiLi:+11 |
| `vo_dang_noi_dan_tam_phap` | `vd_nd_sk2` | Thần Môn Thập Tam Kiếm | Võ Kỹ | 5 | 250 / 150 | `vd_nd_sk1`, `vd_nd_attr1` | skill:`than_mon_thap_tam_kiem` · flat:{"kiem":6,"zhiJue":3} |
| `vo_dang_noi_dan_tam_phap` | `vd_nd_sk3` | Thê Vân Tung | Võ Kỹ | 5 | 230 / 138 | `vd_nd_sk_quyen`, `vd_nd_attr1` | skill:`the_van_dap_khong` · flat:{"shenFa":4,"qingGong":18} |
| `vo_dang_noi_dan_tam_phap` | `vd_nd_attr2` | Vân Hành Thủy Lưu | Chỉ Số | 5 | 175 | `vd_nd_attr1` | flat:{"shenFa":2,"jingJue":2,"maxHp":25} · px:{"rou":3,"yang":1} · weiLi:+10 |
| `vo_dang_noi_dan_tam_phap` | `vd_nd_ps1` | Nội Đan Điều Tức | Thiên Phú | 1 | 290 | `vd_nd_sk2`, `vd_nd_attr2` | passive:`passive_vd_noi_dan_dieu_tuc` |
| `vo_dang_noi_dan_tam_phap` | `vd_nd_ps2` | Thê Vân Khinh Thân | Thiên Phú | 1 | 300 | `vd_nd_sk3`, `vd_nd_attr2` | passive:`passive_vd_the_van_khinh_than` |
| `vo_dang_cuu_duong_cong` | `vd_cd_root` | Cương Nhu Tịnh Trọng (Khởi Mạch) | Gốc | 5 | 0 | Gốc | flat:{"neiLi":5,"genGu":4,"tiLi":3,"maxHp":100,"maxMp":50} · px:{"yang":8,"rou":4} · weiLi:+35 |
| `vo_dang_cuu_duong_cong` | `vd_cd_sk1` | Vô Cực Huyền Công Quyền | Võ Kỹ | 5 | 320 / 192 | `vd_cd_root` | skill:`vo_dang_vo_cuc_huyen_cong_quyen` · flat:{"quyen":10} |
| `vo_dang_cuu_duong_cong` | `vd_cd_sk_dao` | Huyền Hư Đao Pháp | Võ Kỹ | 5 | 320 / 192 | `vd_cd_root` | skill:`vo_dang_huyen_hu_dao` · flat:{"dao":10} |
| `vo_dang_cuu_duong_cong` | `vd_cd_attr1` | Hậu Phát Chế Nhân | Chỉ Số | 5 | 300 | `vd_cd_root` | flat:{"neiLi":4,"genGu":3,"jingJue":2} · px:{"yang":4,"rou":2} · weiLi:+15 |
| `vo_dang_cuu_duong_cong` | `vd_cd_sk_parry` | Lưỡng Nghi Hóa Kình Thủ | Võ Kỹ | 5 | 420 / 252 | `vd_cd_sk1`, `vd_cd_attr1` | skill:`luong_nghi_hoa_kinh_thu` · flat:{"blockRating":12,"quyen":6} |
| `vo_dang_cuu_duong_cong` | `vd_cd_sk_ult` | Hổ Trảo Tuyệt Hộ Thủ | Võ Kỹ | 5 | 580 / 348 | `vd_cd_sk_parry` | skill:`ho_trao_tuyet_ho` · flat:{"quyen":12,"tiLi":4} |
| `vo_dang_cuu_duong_cong` | `vd_cd_attr2` | Âm Dương Điều Hòa | Chỉ Số | 5 | 340 | `vd_cd_sk_dao`, `vd_cd_attr1` | flat:{"zhiJue":3,"shenFa":3,"maxHp":40,"maxMp":22} · px:{"yang":4,"rou":2} · weiLi:+14 |
| `vo_dang_cuu_duong_cong` | `vd_cd_ps1` | Cửu Dương Dưỡng Nguyên | Thiên Phú | 1 | 520 | `vd_cd_sk_ult` | passive:`passive_vd_cuu_duong_duong_nguyen` |
| `vo_dang_cuu_duong_cong` | `vd_cd_ps2` | Miên Lý Tàng Châm | Thiên Phú | 1 | 540 | `vd_cd_attr2` | passive:`passive_vd_mien_ly_tang_cham` |
| `vo_dang_chan_vo_that_tiet` | `vd_cv_root` | Chân Võ Kiếm Tâm (Khởi Mạch) | Gốc | 5 | 0 | Gốc | flat:{"neiLi":6,"zhiJue":5,"shenFa":5,"maxHp":130,"maxMp":75} · px:{"yang":10,"rou":8} · weiLi:+46 |
| `vo_dang_chan_vo_that_tiet` | `vd_cv_sk1` | Thuần Dương Kiếm Khí | Võ Kỹ | 5 | 620 / 372 | `vd_cv_root` | skill:`thuan_duong_kiem_khi` · flat:{"kiem":12} |
| `vo_dang_chan_vo_that_tiet` | `vd_cv_sk_agile` | Hạc Dực Phiêu Diêu | Võ Kỹ | 5 | 600 / 360 | `vd_cv_root` | skill:`hac_duc_phieu_dieu` · flat:{"shenFa":5,"qingGong":20} |
| `vo_dang_chan_vo_that_tiet` | `vd_cv_attr1` | Tam Thanh Kiếm Mạch | Chỉ Số | 5 | 650 | `vd_cv_root` | flat:{"neiLi":5,"zhiJue":4,"maxMp":32} · pct:{"critRate":0.012} · px:{"yang":5,"rou":3} · weiLi:+20 |
| `vo_dang_chan_vo_that_tiet` | `vd_cv_sk2` | Nhất Khí Hóa Tam Thanh | Võ Kỹ | 5 | 860 / 516 | `vd_cv_sk1`, `vd_cv_attr1` | skill:`vo_dang_nhat_khi_hoa_tam_thanh` · flat:{"kiem":10} |
| `vo_dang_chan_vo_that_tiet` | `vd_cv_sk_parry` | Thất Tinh Hộ Trận Kiếm | Võ Kỹ | 5 | 820 / 492 | `vd_cv_sk_agile`, `vd_cv_attr1` | skill:`that_tinh_ho_tran` · flat:{"kiem":8,"blockRating":12} |
| `vo_dang_chan_vo_that_tiet` | `vd_cv_attr2` | Bắc Đẩu Thất Tinh Ý | Chỉ Số | 5 | 740 | `vd_cv_attr1` | flat:{"shenFa":4,"genGu":3,"breakBlockRating":4} · pct:{"internalDamageBonusPct":0.018} · px:{"yang":5,"rou":3} · weiLi:+20 |
| `vo_dang_chan_vo_that_tiet` | `vd_cv_sk_ult` | Chân Võ Thất Tiệt Kiếm | Võ Kỹ | 5 | 1250 / 750 | `vd_cv_sk2`, `vd_cv_attr2` | skill:`bac_dau_that_tinh` · flat:{"kiem":16,"neiLi":6} |
| `vo_dang_chan_vo_that_tiet` | `vd_cv_ps1` | Tam Thanh Khu Tà | Thiên Phú | 1 | 980 | `vd_cv_sk_ult` | passive:`passive_vd_tam_thanh_khu_ta` |
| `vo_dang_chan_vo_that_tiet` | `vd_cv_ps2` | Thất Tiệt Đồng Tâm | Thiên Phú | 1 | 1020 | `vd_cv_sk_ult` | passive:`passive_vd_that_tiet_dong_tam` |
| `vo_dang_thuan_duong_vo_cuc` | `vd_td_root` | Thuần Dương Khai Mạch (Khởi Mạch) | Gốc | 5 | 0 | Gốc | flat:{"neiLi":10,"tiLi":7,"genGu":7,"maxHp":210,"maxMp":110} · px:{"yang":18,"rou":6} · weiLi:+62 |
| `vo_dang_thuan_duong_vo_cuc` | `vd_td_attr1` | Nhân Uân Tử Khí | Chỉ Số | 5 | 1300 | `vd_td_root` | flat:{"neiLi":6,"genGu":5,"maxHp":75,"maxMp":42} · px:{"yang":9,"rou":3} · weiLi:+25 |
| `vo_dang_thuan_duong_vo_cuc` | `vd_td_attr2` | Cực Dương Hộ Nguyên | Chỉ Số | 5 | 1350 | `vd_td_root` | flat:{"tiLi":5,"zhiJue":5,"jingJue":4} · pct:{"internalDamageBonusPct":0.02} · px:{"yang":8,"rou":2} · weiLi:+25 |
| `vo_dang_thuan_duong_vo_cuc` | `vd_td_sk1` | Lưỡng Nghi Kiếm Pháp | Võ Kỹ | 5 | 1750 / 1050 | `vd_td_attr1` | skill:`vo_dang_luong_nghi_kiem` · flat:{"kiem":14} |
| `vo_dang_thuan_duong_vo_cuc` | `vd_td_sk_parry` | Thuần Dương Phản Chấn | Võ Kỹ | 5 | 1850 / 1110 | `vd_td_attr1`, `vd_td_attr2` | skill:`vo_dang_thuan_duong_phan_chan` · flat:{"blockRating":14,"kiem":10} |
| `vo_dang_thuan_duong_vo_cuc` | `vd_td_sk_ult` | Bát Quái Ngự Khí Kiếm | Võ Kỹ | 5 | 2300 / 1380 | `vd_td_attr2` | skill:`bat_quai_ngu_khi` · flat:{"kiem":18,"neiLi":8} |
| `vo_dang_thuan_duong_vo_cuc` | `vd_td_ps1` | Thuần Dương Chân Khí | Thiên Phú | 1 | 2100 | `vd_td_sk1` | passive:`passive_vd_thuan_duong_chan_khi` |
| `vo_dang_thuan_duong_vo_cuc` | `vd_td_ps2` | Tử Tiêu Tiễn Xạ | Thiên Phú | 1 | 2200 | `vd_td_sk_ult` | passive:`passive_vd_tu_tieu_tien_xa` |
| `vo_dang_thuan_duong_vo_cuc` | `vd_td_ps_main` | Hậu Kỳ Vô Cực (Thuần Dương Đỉnh) | Thiên Phú | 1 | 2900 | `vd_td_sk_parry`, `vd_td_ps1`, `vd_td_ps2` | passive:`passive_vd_hau_ky_vo_cuc` |
| `vo_dang_thai_cuc_than_cong` | `vd_tc_root` | Vô Cực Sinh Thái Cực (Khởi Mạch) | Gốc | 5 | 0 | Gốc | flat:{"neiLi":10,"shenFa":8,"genGu":8,"zhiJue":6,"maxHp":220,"maxMp":120} · px:{"rou":18,"yang":10} · weiLi:+66 |
| `vo_dang_thai_cuc_than_cong` | `vd_tc_attr1` | Âm Dương Tương Hàm | Chỉ Số | 5 | 1450 | `vd_tc_root` | flat:{"neiLi":6,"genGu":5,"jingJue":4,"maxHp":80,"maxMp":45} · px:{"rou":9,"yang":4} · weiLi:+26 |
| `vo_dang_thai_cuc_than_cong` | `vd_tc_attr2` | Ý Đáo Kình Đáo | Chỉ Số | 5 | 1450 | `vd_tc_root` | flat:{"shenFa":5,"zhiJue":5,"tiLi":4} · pct:{"dodgeRate":0.014,"critRate":0.012} · px:{"rou":8,"yang":4} · weiLi:+26 |
| `vo_dang_thai_cuc_than_cong` | `vd_tc_sk1` | Thái Cực Quyền | Võ Kỹ | 5 | 1800 / 1080 | `vd_tc_attr1` | skill:`vo_dang_thai_cuc_quyen` · flat:{"quyen":16} |
| `vo_dang_thai_cuc_than_cong` | `vd_tc_sk_parry` | Tá Lực Đả Lực (Thái Cực Hóa Kình) | Võ Kỹ | 5 | 2000 / 1200 | `vd_tc_attr1`, `vd_tc_attr2` | skill:`vo_dang_ta_luc_da_luc` · flat:{"blockRating":18,"jingJue":6} |
| `vo_dang_thai_cuc_than_cong` | `vd_tc_sk2` | Thái Cực Kiếm Pháp | Võ Kỹ | 5 | 1850 / 1110 | `vd_tc_attr2` | skill:`vo_dang_thai_cuc_kiem` · flat:{"kiem":16} |
| `vo_dang_thai_cuc_than_cong` | `vd_tc_sk_agile` | Lãm Tước Phản Bộ | Võ Kỹ | 5 | 1950 / 1170 | `vd_tc_sk1` | skill:`lam_tuoc_phan_bo` · flat:{"shenFa":6,"qingGong":26} |
| `vo_dang_thai_cuc_than_cong` | `vd_tc_sk_ult` | Khai Thái Cực | Võ Kỹ | 5 | 2600 / 1560 | `vd_tc_sk2`, `vd_tc_sk_parry` | skill:`vo_dang_khai_thai_cuc` · flat:{"quyen":14,"kiem":14,"neiLi":8} |
| `vo_dang_thai_cuc_than_cong` | `vd_tc_ps1` | Thái Cực Súc Thế · Tĩnh Công | Thiên Phú | 1 | 2300 | `vd_tc_sk_agile` | passive:`passive_vd_thai_cuc_suc_the` |
| `vo_dang_thai_cuc_than_cong` | `vd_tc_ps2` | Hư Thực Phản Chấn | Thiên Phú | 1 | 2400 | `vd_tc_sk_ult` | passive:`passive_vd_hu_thuc_phan_chan` |
| `vo_dang_thai_cuc_than_cong` | `vd_tc_ps_main` | Lưỡng Nghi Viên Chuyển (Chuyển Hóa Thiên Hướng) | Thiên Phú | 1 | 3400 | `vd_tc_sk_parry`, `vd_tc_ps1`, `vd_tc_ps2` | passive:`passive_vd_luong_nghi_vien_chuyen` |

### 4.3. 6 Quy Tắc Quán Thông & 5 Tổ Hợp Áo Nghĩa
| Loại | ID | Tên Việt | Điều Kiện Kết Hợp | Hiệu Ứng Thực Thi Trong Lõi (`XinfaCombatEffectsV3.ts` / `XinfaDeck.ts`) |
|---|---|---|---|---|
| Quán Thông | `gt_dich_can_shaolin` | gt_dich_can_shaolin | Chính `thieu_lam_dich_can_kinh` + Nhóm `thieu_lam` | dmg +14%, crit +0%, xuyên giáp +8%, EXCHANGE=true, effects=[`dich_can_phat_quang_chan`] |
| Quán Thông | `gt_dat_ma_con_phap` | gt_dat_ma_con_phap | Chính `thieu_lam_dat_ma_tam_kinh` + Nhóm `con` | dmg +12%, crit +0%, xuyên giáp +6%, EXCHANGE=false, effects=[`dat_ma_pha_giap_kinh`] |
| Quán Thông | `gt_thai_cuc_kiem_vo_dang` | gt_thai_cuc_kiem_vo_dang | Chính `vo_dang_thai_cuc_than_cong` + Nhóm `kiem` | dmg +14%, crit +6%, xuyên giáp +0%, EXCHANGE=true, effects=[`thai_cuc_hoi_khi_25pct`] |
| Quán Thông | `gt_thai_cuc_vo_dang` | gt_thai_cuc_vo_dang | Chính `vo_dang_thai_cuc_than_cong` + Nhóm `vo_dang` | dmg +14%, crit +6%, xuyên giáp +0%, EXCHANGE=true, effects=[`thai_cuc_hoi_khi_25pct`] |
| Quán Thông | `gt_chan_vo_kiem_tran` | gt_chan_vo_kiem_tran | Chính `vo_dang_chan_vo_that_tiet` + Nhóm `kiem` | dmg +12%, crit +5%, xuyên giáp +0%, EXCHANGE=false, effects=[`that_tiet_kiem_quang`] |
| Quán Thông | `gt_thuan_duong_vo_dang` | gt_thuan_duong_vo_dang | Chính `vo_dang_thuan_duong_vo_cuc` + Nhóm `vo_dang` | dmg +12%, crit +4%, xuyên giáp +0%, EXCHANGE=false, effects=[`thuan_duong_chan_hoa`] |
| Áo Nghĩa | `aoyi_tam_can_nhap_mon` | Tam Căn Nhập Môn | `starter_tho_nap_thuat` + `starter_huyen_nguyen_binh_quyet` | flat=`{"genGu":3,"tiLi":3}`, pct=`{"allDamageBonusPct":0.05}`, px=—, debuffImmune=false |
| Áo Nghĩa | `aoyi_thieu_lam_kim_cang_dich_can` | Kim Cang Dịch Cân | `thieu_lam_dich_can_kinh` + `thieu_lam_kim_chung_trao` | flat=—, pct=`{"damageTakenReductionPct":0.08,"allDamageBonusPct":0.08}`, px=`{"gang":14}`, debuffImmune=true |
| Áo Nghĩa | `aoyi_thieu_lam_cuu_duong_dat_ma` | Cửu Dương Đạt Ma | `thieu_lam_cuu_duong_cong` + `thieu_lam_dat_ma_tam_kinh` | flat=—, pct=`{"allDamageBonusPct":0.09,"armorPenRate":0.06}`, px=`{"yang":10,"gang":8}`, debuffImmune=false |
| Áo Nghĩa | `aoyi_vo_dang_luong_nghi_thai_cuc` | Lưỡng Nghi Thái Cực | `vo_dang_thai_cuc_than_cong` + `vo_dang_thuan_duong_vo_cuc` | flat=—, pct=`{"allDamageBonusPct":0.1,"damageTakenReductionPct":0.06}`, px=`{"rou":12,"yang":12}`, debuffImmune=false |
| Áo Nghĩa | `aoyi_vo_dang_chan_vo_cuu_duong` | Chân Võ Cửu Dương | `vo_dang_chan_vo_that_tiet` + `vo_dang_cuu_duong_cong` | flat=—, pct=`{"critRate":0.05,"allDamageBonusPct":0.08}`, px=`{"yang":12}`, debuffImmune=false |

### 4.4. 140 Võ Học (Gồm 14 Chiêu Phản Đòn `[Q]`) & 58 Bị Động
| Nguồn (`sourceKind`) | Vai Trò (`slotRole`) | SL | Danh Sách `skillId` |
|---|---|---:|---|
| `combat_box` | `slot1` | 4 | `vo_mon_tam_bo_quyen`, `thanh_phong_kiem_thuc`, `ban_thach_chuy`, `am_duong_van_chuong` |
| `combat_box` | `slot2` | 4 | `vo_mon_liem_hoa_chuong`, `kiem_anh_xuyen_van`, `thiet_son_chan`, `liet_diem_chuong` |
| `combat_box` | `slot3` | 4 | `vo_mon_lac_bo_than_phap`, `luu_van_bo`, `kim_cang_xung`, `huyen_bang_than_phap` |
| `combat_box` | `slot4` | 4 | `vo_mon_cuu_cung_chan_dia`, `thanh_phong_van_kiem`, `bo_de_chan_dia`, `ngu_hanh_qui_nguyen` |
| `npc_teaching` | `parry_counter` | 3 | `skill_npc_hoi_xuan_cham`, `skill_npc_bach_luyen_than_binh`, `skill_npc_tinh_tam_thuy_linh` |
| `npc_teaching` | `slot1` | 1 | `skill_npc_tieu_dao_du_quyen` |
| `npc_teaching` | `slot2` | 7 | `skill_npc_doan_thiet_chuy`, `skill_npc_man_thien_hoa_vu`, `skill_npc_dan_chi_than_thong`, `skill_npc_ngoc_tieu_kiem_phap`, `skill_npc_da_cau_hoanh_tao`, `skill_npc_pha_giap_cuong_phong`, `skill_npc_bach_thao_than_phu` |
| `npc_teaching` | `slot3` | 3 | `skill_npc_hoang_dung_ky_mon_bo`, `skill_npc_luu_thuy_tu_bo`, `skill_npc_thanh_moc_tinh_khi` |
| `npc_teaching` | `slot4` | 4 | `skill_npc_bich_hai_trieu_sinh`, `skill_npc_lac_anh_than_kiem`, `skill_npc_hang_long_chinh_khi`, `skill_npc_tuu_than_tuy_quyen` |
| `sect` | `parry_counter` | 1 | `thai_cuc_hoa_kinh` |
| `sect` | `slot1` | 15 | `la_han_phuc_ho_quyen`, `vi_da_tao_duong`, `tu_bi_dao_phap`, `nhieu_chi_nhu_kiem`, `phach_tuyet_kim_dao`, `lang_khong_luc_kiem_chi`, `ngo_cong_lien_hoan`, `vo_anh_doc_cham`, `xich_yet_doc_trao`, `ngoc_tieu_diem_khi`, `lan_hoa_phat_huyet`, `lac_anh_phat_lieu`, `kien_long_tai_dien`, `trien_tu_bong_quyet`, `lien_hoa_hoa_chuong` |
| `sect` | `slot2` | 16 | `dai_luc_kim_cang_chuong`, `phong_ma_toan_truong`, `phuc_ma_lien_hoan_tram`, `khai_thien_xich_viem_hoang_kim`, `luu_van_ho_than_khi`, `di_hoa_khieu_khich`, `chan_vo_thien_kiem_lac`, `thiet_cau_cau_hon`, `bang_tam_phun_suong`, `dan_doc_cong_tam`, `bich_hai_khuc`, `dan_chi_xuyen_van`, `tao_diep_lien_hoan`, `phi_long_tai_thien`, `ban_tu_quet_nga`, `phun_tuu_thanh_hoa` |
| `sect` | `slot3` | 16 | `kim_cang_tram_bo`, `dat_ma_do_giang`, `bat_dao_tram_anh`, `kim_sat_thien_lien`, `luu_van_kiem_bo`, `am_duong_dong_hien`, `dap_hac_trich_tinh`, `xa_anh_du_than`, `thiem_anh_don_bo`, `u_minh_mi_anh`, `lac_hoa_don_anh`, `don_giap_hoan_vi`, `dap_ba_lang_hu`, `tiem_long_vat_dung`, `thieu_dan_xuyen_tran`, `tuy_bo_dao_dien` |
| `sect` | `slot4` | 15 | `nhien_moc_phan_thien_dao`, `su_tu_hong`, `kim_cang_phuc_ma_khuyen`, `pha_chieu_vo_nga`, `bat_quai_luc_thap_tu_chuong`, `chan_vo_bat_quai_tuong`, `van_xa_phuoc_tran`, `ham_sa_man_thien`, `ngu_doc_quy_nguyen`, `cuu_cung_ky_mon`, `man_thien_tinh_dau`, `ngoc_tieu_lac_anh`, `khang_long_huu_hoi`, `thien_ha_vo_cau`, `bat_tien_phan_thien` |
| `xinfa_v3` | `parry_counter` | 10 | `skill_starter_hoi_phong_cach_do`, `skill_starter_hoanh_binh_ta_luc`, `thieu_lam_kim_chung_phan_chan`, `thieu_lam_hoi_ma_hang_ma_con`, `ngung_dao_cach_tram`, `kim_cang_ho_the_chuong`, `luong_nghi_hoa_kinh_thu`, `that_tinh_ho_tran`, `vo_dang_thuan_duong_phan_chan`, `vo_dang_ta_luc_da_luc` |
| `xinfa_v3` | `slot1` | 10 | `skill_starter_thai_to_truong_quyen`, `skill_starter_ban_long_con`, `skill_starter_tam_y_luc_hop_kiem`, `skill_starter_khai_son_dao`, `skill_starter_luu_tinh_phi_trich`, `skill_starter_nguong_nguyet_khuc`, `vo_dang_mien_chuong`, `vo_dang_huyen_hu_dao`, `thuan_duong_kiem_khi`, `vo_dang_thai_cuc_quyen` |
| `xinfa_v3` | `slot2` | 11 | `skill_starter_bach_hong_quan_nhat`, `skill_starter_luc_phach_hoa_son`, `skill_starter_man_thien_phi_sa`, `skill_starter_thanh_tam_pho_thien`, `thieu_lam_niem_hoa_chi`, `thieu_lam_dai_luc_kim_cang_chi`, `than_mon_thap_tam_kiem`, `vo_dang_vo_cuc_huyen_cong_quyen`, `vo_dang_nhat_khi_hoa_tam_thanh`, `vo_dang_luong_nghi_kiem`, `vo_dang_thai_cuc_kiem` |
| `xinfa_v3` | `slot3` | 5 | `skill_starter_nhan_hanh_bo`, `skill_starter_kim_nhan_hoanh_khong`, `the_van_dap_khong`, `hac_duc_phieu_dieu`, `lam_tuoc_phan_bo` |
| `xinfa_v3` | `slot4` | 7 | `thieu_lam_kim_cang_phuc_ma_khuyen`, `thieu_lam_phuc_ma_thap_bat_con`, `thieu_lam_ban_nhuoc_chuong`, `ho_trao_tuyet_ho`, `bac_dau_that_tinh`, `bat_quai_ngu_khi`, `vo_dang_khai_thai_cuc` |

**14 Chiêu Đỡ Đòn Phản Kích (`[Q]` — bắt buộc trang bị mới hiện nút `[Q]` trên HUD; khớp `parryAnimClip` theo binh khí):**
`skill_starter_hoi_phong_cach_do` (Hồi Phong Cách Đỡ), `skill_starter_hoanh_binh_ta_luc` (Hoành Binh Tá Lực), `thieu_lam_kim_chung_phan_chan` (Kim Chung Phản Chấn), `thieu_lam_hoi_ma_hang_ma_con` (Hồi Mã Hàng Ma Côn), `ngung_dao_cach_tram` (Ngưng Đao Cách Trảm), `kim_cang_ho_the_chuong` (Kim Cang Hộ Thể Chưởng), `luong_nghi_hoa_kinh_thu` (Lưỡng Nghi Hóa Kình Thủ), `that_tinh_ho_tran` (Thất Tinh Hộ Trận Kiếm), `vo_dang_thuan_duong_phan_chan` (Thuần Dương Phản Chấn), `vo_dang_ta_luc_da_luc` (Tá Lực Đả Lực (Thái Cực Hóa Kình)), `skill_npc_hoi_xuan_cham` (Hồi Xuân Châm), `skill_npc_bach_luyen_than_binh` (Bách Luyện Danh Binh), `skill_npc_tinh_tam_thuy_linh` (Tĩnh Tâm Thủy Linh), `thai_cuc_hoa_kinh` (Thái Cực Hóa Kình)

**58 Bị Động (`26 Thiên Phú Tâm Pháp` V3 tự kích `100%` trên Chủ/Phụ + `32` bị động môn phái; 0 kho thủ công):**
- **`sect` (32):** `tl_thiet_bo_sam` (Thiết Bố Sam (72 Tuyệt Kỹ)), `tl_la_han_thap_bat_thu` (La Hán Thập Bát Thủ), `tl_long_trao_thu` (Long Trảo Thủ), `tl_ca_sa_phuc_ma` (Ca Sa Phục Ma Công), `tl_ma_sat_sinh_hoa` (Ma Sát Sinh Hóa), `tl_kim_chung_trao` (Kim Chung Trạo (Thượng Thừa)), `tl_niem_hoa_chi` (Niêm Hoa Chỉ (Thượng Thừa)), `tl_nhat_chi_thien` (Nhất Chỉ Thiền (Thượng Thừa)), `wd_the_van_nhe_than` (Thê Vân Nhẹ Thân), `wd_mien_ly_tang_cham` (Miên Lý Tàng Châm), `wd_than_mon_thap_tam` (Thần Môn Thập Tam Kiếm Ý), `wd_bat_quai_ho_the` (Bát Quái Hộ Thể), `wd_thuan_duong_hoi_khi` (Thuần Dương Hồi Khí), `wd_that_tiet_dong_tam` (Thất Tiết Đồng Tâm), `nd_ngu_co_cong_huong` (Ngũ Cổ Cộng Hưởng), `nd_thien_doc_bat_xam` (Thiên Độc Bất Xâm), `nd_thiem_thu_lan_doc` (Thiềm Thừ Lan Độc), `nd_kim_xa_moc_xich` (Kim Xà Mộc Xích), `nd_bang_tam_tuyet_mach` (Băng Tằm Tuyệt Mạch), `nd_di_doc_cong_doc` (Dĩ Độc Công Độc), `dh_ky_mon_bat_quai` (Kỳ Môn Bát Quái), `dh_bich_hai_am_luat` (Bích Hải Âm Luật), `dh_lan_hoa_diem_huyet` (Lan Hoa Điểm Huyệt), `dh_bach_nghe_thong_thien` (Bách Nghệ Thông Thiên), `dh_ao_anh_dao_hoa` (Ảo Ảnh Đào Hoa), `dh_nghich_chuyen_ngu_hanh` (Bát Quái Nghịch Chuyển), `cb_hang_long_liet_diem` (Hàng Long Liệt Diễm), `cb_da_cau_bat_quyet` (Đả Cẩu Bát Quyết), `cb_tuy_y_hao_khi` (Túy Ý Hào Khí), `cb_khieu_hoa_ke_khi` (Khiếu Hoa Khí Huyết), `cb_nguoi_an_may_tinh_bao` (Hành Khất Tình Báo), `cb_hon_thien_bat_khuat` (Hỗn Thiên Bất Khuất)
- **`xinfa_v3` (26):** `passive_starter_phan_ban_hoi_khi` (Phản Bản Hồi Khí), `passive_starter_huyen_nguyen_cuong_the` (Huyền Nguyên Cương Thể), `passive_starter_kim_nhan_tat_anh` (Kim Nhạn Tật Ảnh), `passive_tl_thien_tong_van_thu` (Thiền Tông Vạn Thù), `passive_tl_la_han_ho_the` (La Hán Hộ Thể Kình), `passive_tl_dao_thuong_bat_nhap` (Đao Thương Bất Nhập), `passive_tl_kim_cang_bat_hoai_the` (Kim Cang Bất Hoại Thể), `passive_tl_nhat_vi_do_giang` (Nhất Vĩ Độ Giang), `passive_tl_dat_ma_pha_giap` (Đạt Ma Phá Giáp Ý), `passive_tl_thanh_phong_phat_son` (Thanh Phong Phất Sơn), `passive_tl_cuu_duong_ho_tam` (Cửu Dương Hộ Tâm), `passive_tl_dich_can_tay_tuy` (Dịch Cân Tẩy Tủy), `passive_tl_ban_nhuoc_pha_chuong` (Bàn Nhược Phá Chướng), `passive_tl_tay_tuy_bat_hoai` (Tẩy Tủy Bất Hoại), `passive_vd_noi_dan_dieu_tuc` (Nội Đan Điều Tức), `passive_vd_the_van_khinh_than` (Thê Vân Khinh Thân), `passive_vd_cuu_duong_duong_nguyen` (Cửu Dương Dưỡng Nguyên), `passive_vd_mien_ly_tang_cham` (Miên Lý Tàng Châm), `passive_vd_tam_thanh_khu_ta` (Tam Thanh Khu Tà), `passive_vd_that_tiet_dong_tam` (Thất Tiệt Đồng Tâm), `passive_vd_thuan_duong_chan_khi` (Thuần Dương Chân Khí), `passive_vd_tu_tieu_tien_xa` (Tử Tiêu Tiễn Xạ), `passive_vd_hau_ky_vo_cuc` (Hậu Kỳ Vô Cực), `passive_vd_thai_cuc_suc_the` (Thái Cực Súc Thế · Tĩnh Công), `passive_vd_hu_thuc_phan_chan` (Hư Thực Phản Chấn), `passive_vd_luong_nghi_vien_chuyen` (Lưỡng Nghi Viên Chuyển)

---
## 5. 16 Thảo Dược Thật (16/16 Icon), 4 Nông Sản, 24 Công Thức Y/Độc, 6 Danh Tửu & 5 Loài Cá
Nguồn: [realHerbsCatalog.ts](file:///e:/HiepKhachHanh/src/data/professions/realHerbsCatalog.ts), [alchemyPoisonRecipes.ts](file:///e:/HiepKhachHanh/src/data/professions/alchemyPoisonRecipes.ts), [wineFishSilkCatalog.ts](file:///e:/HiepKhachHanh/src/data/professions/wineFishSilkCatalog.ts)

### 5.1. 16 Loài Dược Thảo & Độc Thảo Thật + 4 Nông Sản (`Vườn Trồng` 6 Ô Cố Định `plot_1..plot_6`, `0` EXP Khi Thu)
| ID | Seed ID | Tên Việt | Loại | Bậc | Thời Gian Trồng | HL Thu Hoạch | Sản Lượng | Vùng Thu Thập 3D | Icon PNG |
|---|---|---|---|---:|---:|---:|---|---|---|
| `cam_thao` | `seed_cam_thao` | Cam Thảo | `medicinal` | T1 | 5p | 4 | 3–5 | `zone_starter_courtyard`, `town_gia_hung`, `road_so_cap_giang_nam` | `/assets/ui/wuxia-ui/icons/herbs/cam_thao.png` (OK) |
| `duong_quy` | `seed_duong_quy` | Đương Quy | `medicinal` | T1 | 6p | 4 | 3–5 | `zone_starter_courtyard`, `town_gia_hung`, `road_so_cap_giang_nam` | `/assets/ui/wuxia-ui/icons/herbs/duong_quy.png` (OK) |
| `tam_that` | `seed_tam_that` | Tam Thất | `medicinal` | T1 | 8p | 5 | 2–4 | `town_gia_hung`, `road_so_cap_giang_nam`, `sect_tung_son_thieu_lam` | `/assets/ui/wuxia-ui/icons/herbs/tam_that.png` (OK) |
| `phu_tu` | `seed_phu_tu` | Phụ Tử | `toxic` | T1 | 10p | 6 | 2–4 | `road_so_cap_giang_nam`, `sect_cai_bang`, `road_hiem_dia_tay_nam` | `/assets/ui/wuxia-ui/icons/herbs/phu_tu.png` (OK) |
| `phuc_linh` | `seed_phuc_linh` | Phục Linh | `medicinal` | T2 | 12p | 6 | 2–4 | `town_lac_duong`, `sect_tung_son_thieu_lam`, `sect_vo_dang` | `/assets/ui/wuxia-ui/icons/herbs/phuc_linh.png` (OK) |
| `kim_ngan_hoa` | `seed_kim_ngan_hoa` | Kim Ngân Hoa | `medicinal` | T2 | 12p | 6 | 3–5 | `town_gia_hung`, `town_lac_duong`, `sect_vo_dang` | `/assets/ui/wuxia-ui/icons/herbs/kim_ngan_hoa.png` (OK) |
| `dan_sam` | `seed_dan_sam` | Đan Sâm | `medicinal` | T2 | 15p | 7 | 2–4 | `town_lac_duong`, `sect_tung_son_thieu_lam`, `sect_cai_bang` | `/assets/ui/wuxia-ui/icons/herbs/dan_sam.png` (OK) |
| `o_dau` | `seed_o_dau` | Ô Đầu | `toxic` | T2 | 18p | 8 | 2–3 | `sect_cai_bang`, `road_hiem_dia_tay_nam`, `town_hac_thuy` | `/assets/ui/wuxia-ui/icons/herbs/o_dau.png` (OK) |
| `ha_thu_o` | `seed_ha_thu_o` | Hà Thủ Ô | `medicinal` | T3 | 22p | 9 | 2–3 | `sect_vo_dang`, `sect_dao_hoa_dao`, `road_hiem_dia_tay_nam` | `/assets/ui/wuxia-ui/icons/herbs/ha_thu_o.png` (OK) |
| `hoang_tinh` | `seed_hoang_tinh` | Hoàng Tinh | `medicinal` | T3 | 22p | 9 | 2–3 | `sect_vo_dang`, `sect_dao_hoa_dao`, `sect_tung_son_thieu_lam` | `/assets/ui/wuxia-ui/icons/herbs/hoang_tinh.png` (OK) |
| `nhan_sam` | `seed_nhan_sam` | Nhân Sâm | `medicinal` | T3 | 30p | 10 | 1–3 | `sect_vo_dang`, `sect_dao_hoa_dao`, `road_hiem_dia_tay_nam` | `/assets/ui/wuxia-ui/icons/herbs/nhan_sam.png` (OK) |
| `doan_truong_thao` | `seed_doan_truong_thao` | Đoạn Trường Thảo | `toxic` | T3 | 28p | 10 | 1–3 | `road_hiem_dia_tay_nam`, `town_hac_thuy`, `sect_ngu_doc` | `/assets/ui/wuxia-ui/icons/herbs/doan_truong_thao.png` (OK) |
| `linh_chi` | `seed_linh_chi` | Linh Chi | `medicinal` | T4 | 40p | 12 | 1–2 | `sect_dao_hoa_dao`, `road_hiem_dia_tay_nam`, `town_hac_thuy` | `/assets/ui/wuxia-ui/icons/herbs/linh_chi.png` (OK) |
| `dong_trung_ha_thao` | `seed_dong_trung_ha_thao` | Đông Trùng Hạ Thảo | `medicinal` | T4 | 45p | 14 | 1–2 | `road_hiem_dia_tay_nam`, `town_hac_thuy` | `/assets/ui/wuxia-ui/icons/herbs/dong_trung_ha_thao.png` (OK) |
| `thien_son_tuyet_lien` | `seed_thien_son_tuyet_lien` | Thiên Sơn Tuyết Liên | `medicinal` | T4 | 50p | 15 | 1–2 | `sect_dao_hoa_dao`, `town_hac_thuy` | `/assets/ui/wuxia-ui/icons/herbs/thien_son_tuyet_lien.png` (OK) |
| `man_da_la` | `seed_man_da_la` | Mạn Đà La | `toxic` | T4 | 45p | 14 | 1–2 | `town_hac_thuy`, `sect_ngu_doc` | `/assets/ui/wuxia-ui/icons/herbs/man_da_la.png` (OK) |
| `cao_luong` | `seed_cao_luong` | Cao Lương | `crop` | T1 | 5p | 4 | 3–5 | `zone_starter_courtyard`, `town_gia_hung`, `road_so_cap_giang_nam` | `/assets/ui/wuxia-ui/icons/production.png` |
| `gao_nep` | `seed_gao_nep` | Gạo Nếp Giang Nam | `crop` | T1 | 6p | 4 | 3–5 | `town_gia_hung`, `road_so_cap_giang_nam`, `town_lac_duong` | `/assets/ui/wuxia-ui/icons/production.png` |
| `la_dau_tam` | `seed_la_dau_tam` | Lá Dâu Tằm | `crop` | T1 | 6p | 4 | 3–5 | `zone_starter_courtyard`, `town_gia_hung`, `sect_vo_dang` | `/assets/ui/wuxia-ui/icons/production.png` |
| `thanh_mai` | `seed_thanh_mai` | Thanh Mai Đào Hoa | `crop` | T2 | 10p | 6 | 2–4 | `town_gia_hung`, `sect_vo_dang`, `sect_dao_hoa_dao` | `/assets/ui/wuxia-ui/icons/production.png` |

### 5.2. 24 Công Thức Chế Tạo (`18 Y Thuật` + `6 Độc Thuật` — Chỉ Chế Tạo Thật Mới Cộng EXP)
| Recipe ID | Tên Việt | Nghề | Nhóm | Cấp YC | HL / Bạc | +EXP | Nguyên Liệu | Thành Phẩm | Hiệu Ứng Chính |
|---|---|---|---|---:|---|---:|---|---|---|
| `recipe_kim_sang_duoc` | Kim Sang Dược | `y_thuat` | `combat_heal` | 0 | 8 HL / 25 Bạc | +50 | `tam_that`×2, `cam_thao`×2 | `kim_sang_duoc`×2 | `{"usableInCombat":true,"cooldownSec":12,"hpRestoreFlat":350,"hpRestorePctMax":0.12}` |
| `recipe_tieu_hoan_dan` | Tiểu Hoàn Đan | `y_thuat` | `combat_heal` | 35 | 10 HL / 60 Bạc | +85 | `duong_quy`×2, `tam_that`×2, `dan_sam`×1 | `tieu_hoan_dan`×2 | `{"usableInCombat":true,"cooldownSec":18,"hpRestoreFlat":900,"hpRestorePctMax":0.18,"hotPctMaxPerTurn":0.04,"hotDurationSec":6}` |
| `recipe_cuu_hoa_ngoc_lo_hoan` | Cửu Hoa Ngọc Lộ Hoàn | `y_thuat` | `combat_heal` | 95 | 14 HL / 150 Bạc | +140 | `kim_ngan_hoa`×3, `ha_thu_o`×2, `nhan_sam`×1 | `cuu_hoa_ngoc_lo_hoan`×2 | `{"usableInCombat":true,"cooldownSec":25,"hpRestoreFlat":2200,"hpRestorePctMax":0.28,"mpRestorePctMax":0.15,"hotPctMaxPerTurn":0.05,"hotDurationSec":6}` |
| `recipe_sinh_sinh_tao_hoa_dan` | Sinh Sinh Tạo Hóa Đan | `y_thuat` | `combat_heal` | 155 | 20 HL / 360 Bạc | +220 | `nhan_sam`×2, `linh_chi`×1, `thien_son_tuyet_lien`×1, `dong_trung_ha_thao`×1 | `sinh_sinh_tao_hoa_dan`×1 | `{"usableInCombat":true,"cooldownSec":40,"hpRestorePctMax":0.55,"mpRestorePctMax":0.35,"cleanseDebuffCount":2,"hotPctMaxPerTurn":0.06,"hotDurationSec":6}` |
| `recipe_thua_khi_am` | Thừa Khí Ẩm | `y_thuat` | `combat_mp` | 10 | 8 HL / 25 Bạc | +55 | `cam_thao`×2, `duong_quy`×2 | `thua_khi_am`×2 | `{"usableInCombat":true,"cooldownSec":12,"mpRestoreFlat":80,"mpRestorePctMax":0.2}` |
| `recipe_sinh_mach_dan` | Sinh Mạch Đan | `y_thuat` | `combat_mp` | 45 | 10 HL / 65 Bạc | +90 | `cam_thao`×3, `phuc_linh`×2, `dan_sam`×1 | `sinh_mach_dan`×2 | `{"usableInCombat":true,"cooldownSec":18,"mpRestoreFlat":160,"mpRestorePctMax":0.35,"mpRegenPerSec":6,"buffDurationSec":8}` |
| `recipe_dai_hoan_dan` | Đại Hoàn Đan | `y_thuat` | `combat_mp` | 105 | 15 HL / 180 Bạc | +155 | `hoang_tinh`×2, `nhan_sam`×2, `phuc_linh`×2 | `dai_hoan_dan`×2 | `{"usableInCombat":true,"cooldownSec":28,"mpRestorePctMax":0.5,"hpRestorePctMax":0.3,"tempPctStats":{"mpCostReductionRate":0.1},"buffDurationSec":10}` |
| `recipe_thien_linh_nguyen_duong_dan` | Thiên Linh Nguyên Dương Đan | `y_thuat` | `combat_mp` | 160 | 18 HL / 340 Bạc | +210 | `dong_trung_ha_thao`×2, `nhan_sam`×2, `linh_chi`×1 | `thien_linh_nguyen_duong_dan`×1 | `{"usableInCombat":true,"cooldownSec":38,"mpRestorePctMax":0.8,"mpRegenPerSec":14,"tempPctStats":{"internalDamageBonusPct":0.12},"buffDurationSec":10}` |
| `recipe_thanh_tam_giai_doc_dan` | Thanh Tâm Giải Độc Đan | `y_thuat` | `detox_buff` | 20 | 9 HL / 45 Bạc | +70 | `kim_ngan_hoa`×3, `cam_thao`×2, `phuc_linh`×1 | `thanh_tam_giai_doc_dan`×2 | `{"usableInCombat":true,"cooldownSec":22,"cleanseAllPoisonsAndHealCut":true,"poisonImmuneSec":12,"tempPctStats":{"ailmentResistPercent":0.35},"buffDurationSec":12}` |
| `recipe_dai_luc_ho_cot_hoan` | Đại Lực Hổ Cốt Hoàn | `y_thuat` | `detox_buff` | 55 | 12 HL / 95 Bạc | +105 | `duong_quy`×2, `tam_that`×2, `dan_sam`×2, `phu_tu`×1 | `dai_luc_ho_cot_hoan`×2 | `{"usableInCombat":true,"cooldownSec":60,"statLayer":3,"tempFlatStats":{"tiLi":15},"tempPctStats":{"externalDamageBonusPct":0.12,"damageTakenReductionPct":0.1},"buffDurationSec":45}` |
| `recipe_ngung_than_tu_khi_dan` | Ngưng Thần Tụ Khí Đan | `y_thuat` | `detox_buff` | 100 | 14 HL / 140 Bạc | +145 | `phuc_linh`×2, `hoang_tinh`×2, `ha_thu_o`×2, `kim_ngan_hoa`×2 | `ngung_than_tu_khi_dan`×2 | `{"usableInCombat":true,"cooldownSec":60,"statLayer":3,"tempFlatStats":{"neiLi":18},"tempPctStats":{"internalDamageBonusPct":0.12,"critRate":0.08,"accuracy":0.1},"buffDurationSec":45}` |
| `recipe_tuyet_lien_bang_tam_dan` | Tuyết Liên Băng Tâm Đan | `y_thuat` | `detox_buff` | 150 | 18 HL / 300 Bạc | +200 | `thien_son_tuyet_lien`×1, `linh_chi`×1, `kim_ngan_hoa`×3 | `tuyet_lien_bang_tam_dan`×1 | `{"usableInCombat":true,"cooldownSec":65,"statLayer":3,"cleanseAllDebuffs":true,"debuffImmuneSec":8,"tempPctStats":{"allDamageBonusPct":0.2,"healingEffectiveness":0.15},"buffDurationSec":30}` |
| `recipe_man_luc_long_cot_dan` | Man Lực Long Cốt Đan | `y_thuat` | `luc_can_elixir` | 80 | 18 HL / 220 Bạc | +160 | `tam_that`×3, `dan_sam`×2, `hoang_tinh`×2, `phu_tu`×1 | `man_luc_long_cot_dan`×1 | `{"permanentLucCanStatKey":"tiLi","permanentStatDelta":1,"sharedLifetimeCapMax":12,"respectsRealmLayer0SubCap":true}` |
| `recipe_tat_phong_khinh_than_dan` | Tật Phong Khinh Thân Đan | `y_thuat` | `luc_can_elixir` | 80 | 18 HL / 220 Bạc | +160 | `duong_quy`×3, `ha_thu_o`×2, `kim_ngan_hoa`×2, `hoang_tinh`×1 | `tat_phong_khinh_than_dan`×1 | `{"permanentLucCanStatKey":"shenFa","permanentStatDelta":1,"sharedLifetimeCapMax":12,"respectsRealmLayer0SubCap":true}` |
| `recipe_thai_hu_can_cot_dan` | Thái Hư Căn Cốt Đan | `y_thuat` | `luc_can_elixir` | 110 | 20 HL / 280 Bạc | +185 | `linh_chi`×1, `ha_thu_o`×2, `hoang_tinh`×2, `phuc_linh`×2 | `thai_hu_can_cot_dan`×1 | `{"permanentLucCanStatKey":"genGu","permanentStatDelta":1,"sharedLifetimeCapMax":12,"respectsRealmLayer0SubCap":true}` |
| `recipe_uyen_hai_noi_tuc_dan` | Uyên Hải Nội Tức Đan | `y_thuat` | `luc_can_elixir` | 110 | 20 HL / 280 Bạc | +185 | `nhan_sam`×2, `dong_trung_ha_thao`×1, `phuc_linh`×2, `cam_thao`×3 | `uyen_hai_noi_tuc_dan`×1 | `{"permanentLucCanStatKey":"neiLi","permanentStatDelta":1,"sharedLifetimeCapMax":12,"respectsRealmLayer0SubCap":true}` |
| `recipe_minh_tam_kien_tinh_dan` | Minh Tâm Kiến Tính Đan | `y_thuat` | `luc_can_elixir` | 135 | 22 HL / 350 Bạc | +210 | `thien_son_tuyet_lien`×1, `nhan_sam`×1, `dan_sam`×2, `kim_ngan_hoa`×2 | `minh_tam_kien_tinh_dan`×1 | `{"permanentLucCanStatKey":"zhiJue","permanentStatDelta":1,"sharedLifetimeCapMax":12,"respectsRealmLayer0SubCap":true}` |
| `recipe_pha_vong_vo_tran_dan` | Phá Vọng Vô Trần Đan | `y_thuat` | `luc_can_elixir` | 135 | 22 HL / 350 Bạc | +210 | `thien_son_tuyet_lien`×1, `linh_chi`×1, `dong_trung_ha_thao`×1, `phuc_linh`×2 | `pha_vong_vo_tran_dan`×1 | `{"permanentLucCanStatKey":"jingJue","permanentStatDelta":1,"sharedLifetimeCapMax":12,"respectsRealmLayer0SubCap":true}` |
| `recipe_o_dau_thoi_cot_cao` | Ô Đầu Thôi Cốt Cao | `doc_thuat` | `combat_poison` | 0 | 9 HL / 35 Bạc | +60 | `phu_tu`×3, `cam_thao`×1 | `o_dau_thoi_cot_cao`×2 | `{"usableInCombat":true,"deliveryMode":"blade_coating","cooldownSec":25,"coatingDurationSec":45,"procIcdSec":1,"pianxiang":"du","dot":{"effectId":"doc_o_dau_thoi_cot","dpsMightRatio":0.18,"durationSec":6,"maxStacks":3},"debuffs":{"slowFraction":0.15,"slowDurationSec":4}}` |
| `recipe_ban_bo_thanh_doc` | Bán Bộ Thanh Độc | `doc_thuat` | `combat_poison` | 40 | 11 HL / 75 Bạc | +95 | `o_dau`×2, `phu_tu`×2, `tam_that`×1 | `ban_bo_thanh_doc`×2 | `{"usableInCombat":true,"deliveryMode":"throwable_venom","cooldownSec":20,"castRangeMeters":6.5,"aoeRadiusMeters":2.2,"pianxiang":"du","dot":{"effectId":"doc_ban_bo_thanh","dpsMightRatio":0.28,"durationSec":8,"maxStacks":3,"healCutFraction":0.3},"debuffs":{"slowFraction":0.25,"slowDurationSec":6,"healCutFraction":0.3,"healCutDurationSec":8}}` |
| `recipe_thap_huong_nhuoc_can_tan` | Thập Hương Nhược Cân Tán | `doc_thuat` | `combat_poison` | 85 | 14 HL / 145 Bạc | +145 | `doan_truong_thao`×2, `o_dau`×2, `kim_ngan_hoa`×2 | `thap_huong_nhuoc_can_tan`×2 | `{"usableInCombat":true,"deliveryMode":"throwable_venom","cooldownSec":28,"castRangeMeters":7,"aoeRadiusMeters":3,"pianxiang":"du","dot":{"effectId":"doc_thap_huong_nhuoc_can","dpsMightRatio":0.22,"durationSec":8,"maxStacks":2},"debuffs":{"attackSlowFraction":0.35,"attackSlowDurationSec":8,"slowFraction":0.3,"slowDurationSec":8,"armorShredFraction":0.2,"armorShredDurationSec":8}}` |
| `recipe_hac_ngoc_doan_truong_doc` | Hắc Ngọc Đoạn Trường Độc | `doc_thuat` | `combat_poison` | 110 | 16 HL / 190 Bạc | +170 | `doan_truong_thao`×3, `o_dau`×2, `ha_thu_o`×1 | `hac_ngoc_doan_truong_doc`×2 | `{"usableInCombat":true,"deliveryMode":"blade_coating","cooldownSec":35,"coatingDurationSec":50,"procIcdSec":1,"pianxiang":"du","dot":{"effectId":"doc_hac_ngoc_doan_truong","dpsMightRatio":0.4,"durationSec":8,"maxStacks":5,"healCutFraction":0.4},"debuffs":{"healCutFraction":0.4,"healCutDurationSec":8,"armorShredFraction":0.22,"armorShredDurationSec":6}}` |
| `recipe_man_da_la_me_hon_cao` | Mạn Đà La Mê Hồn Cao | `doc_thuat` | `combat_poison` | 145 | 18 HL / 290 Bạc | +205 | `man_da_la`×2, `doan_truong_thao`×1, `dan_sam`×2 | `man_da_la_me_hon_cao`×2 | `{"usableInCombat":true,"deliveryMode":"blade_coating","cooldownSec":40,"coatingDurationSec":55,"procIcdSec":1,"pianxiang":"du","dot":{"effectId":"doc_man_da_la_me_hon","dpsMightRatio":0.45,"durationSec":8,"maxStacks":4},"debuffs":{"attackSlowFraction":0.36,"attackSlowDurationSec":6,"slowFraction":0.32,"slowDurationSec":6}}` |
| `recipe_tam_tieu_tieu_dao_tan` | Tam Tiếu Tiêu Dao Tán | `doc_thuat` | `combat_poison` | 170 | 22 HL / 390 Bạc | +240 | `man_da_la`×2, `doan_truong_thao`×2, `phu_tu`×2, `linh_chi`×1 | `tam_tieu_tieu_dao_tan`×1 | `{"usableInCombat":true,"deliveryMode":"throwable_venom","cooldownSec":45,"castRangeMeters":7.5,"aoeRadiusMeters":3.2,"pianxiang":"du","dot":{"effectId":"doc_tam_tieu_tieu_dao","dpsMightRatio":0.52,"durationSec":6,"maxStacks":3,"healCutFraction":0.45},"debuffs":{"attackSlowFraction":0.38,"attackSlowDurationSec":6,"healCutFraction":0.45,"healCutDurationSec":6,"finalTickStaggerSec":0.65,"respectsBossStaggerImmunity":true}}` |

### 5.3. 6 Danh Tửu (`Tửu Phường` — `60s` CD, `0` Tâm Đắc Phẳng, `+8%..32%` Buff Chu Thiên `30m`) & 5 Loài Cá (`isMeat: true`)
| Loại | ID | Tên Việt | Chi Phí / Hồi Chiêu | Tác Dụng Chính (`wineFishSilkCatalog.ts`) |
|---|---|---|---|---|
| Danh Tửu | `ruou_thieu_dao_tu` | Thiêu Đao Tử | 8 HL / 20 Bạc · CD **60s** | +55 EXP `tuu_nghe`, +10 Tâm Trạng, **+8% Chu Thiên (1800s = 30m)**, `insightGain = 0`, NL: `cao_luong`×3 *(Thiếu Lâm Xuất Gia cấm uống)* |
| Danh Tửu | `ruou_nu_nhi_hong` | Nữ Nhi Hồng | 10 HL / 40 Bạc · CD **60s** | +80 EXP `tuu_nghe`, +14 Tâm Trạng, **+12% Chu Thiên (1800s = 30m)**, `insightGain = 0`, NL: `gao_nep`×3, `thanh_mai`×1 *(Thiếu Lâm Xuất Gia cấm uống)* |
| Danh Tửu | `ruou_truc_diep_thanh` | Trúc Diệp Thanh | 10 HL / 55 Bạc · CD **60s** | +105 EXP `tuu_nghe`, +16 Tâm Trạng, **+15% Chu Thiên (1800s = 30m)**, `insightGain = 0`, NL: `gao_nep`×2, `cam_thao`×2 *(Thiếu Lâm Xuất Gia cấm uống)* |
| Danh Tửu | `ruou_do_khang` | Đỗ Khang Tửu | 12 HL / 90 Bạc · CD **60s** | +145 EXP `tuu_nghe`, +20 Tâm Trạng, **+20% Chu Thiên (1800s = 30m)**, `insightGain = 0`, NL: `cao_luong`×3, `phuc_linh`×2 *(Thiếu Lâm Xuất Gia cấm uống)* |
| Danh Tửu | `ruou_hau_nhi` | Hầu Nhi Tửu | 14 HL / 140 Bạc · CD **60s** | +190 EXP `tuu_nghe`, +24 Tâm Trạng, **+25% Chu Thiên (1800s = 30m)**, `insightGain = 0`, NL: `thanh_mai`×3, `hoang_tinh`×2 *(Thiếu Lâm Xuất Gia cấm uống)* |
| Danh Tửu | `ruou_tuy_sinh_mong_tu` | Túy Sinh Mộng Tử | 18 HL / 240 Bạc · CD **60s** | +260 EXP `tuu_nghe`, +30 Tâm Trạng, **+32% Chu Thiên (1800s = 30m)**, `insightGain = 0`, NL: `cao_luong`×3, `thien_son_tuyet_lien`×1, `linh_chi`×1 *(Thiếu Lâm Xuất Gia cấm uống)* |
| Cá (`isMeat: true`) | `ca_chep_thanh_giang` | Cá Chép Thanh Giang | Bán 12 Bạc | Hồi +180 HP, +8 Tâm Trạng *(Thiếu Lâm Xuất Gia bị chặn ăn `sect_precept_blocks_meat`, bán Bạc bình thường)* |
| Cá (`isMeat: true`) | `ca_tram_co` | Cá Trắm Cỏ | Bán 14 Bạc | Hồi +220 HP, +10 Tâm Trạng *(Thiếu Lâm Xuất Gia bị chặn ăn `sect_precept_blocks_meat`, bán Bạc bình thường)* |
| Cá (`isMeat: true`) | `ca_loc_hac_thuy` | Cá Lóc Hắc Thủy | Bán 22 Bạc | Hồi +320 HP, +14 Tâm Trạng *(Thiếu Lâm Xuất Gia bị chặn ăn `sect_precept_blocks_meat`, bán Bạc bình thường)* |
| Cá (`isMeat: true`) | `ngan_ngu_thai_ho` | Ngân Ngư Thái Hồ | Bán 40 Bạc | Hồi +500 HP, +20 Tâm Trạng *(Thiếu Lâm Xuất Gia bị chặn ăn `sect_precept_blocks_meat`, bán Bạc bình thường)* |
| Cá (`isMeat: true`) | `ca_que_kim_tuyen` | Cá Quế Kim Tuyến | Bán 75 Bạc | Hồi +800 HP, +28 Tâm Trạng *(Thiếu Lâm Xuất Gia bị chặn ăn `sect_precept_blocks_meat`, bán Bạc bình thường)* |

---
## 6. Thế Giới 3D (`WS3D`): 12 Bản Đồ, 4 Bến Thuyền, 59 NPC, 18 Điểm Tài Nguyên & 17 Điểm Đảo Du Tiên (6 Ô Cố Định)
Nguồn: [giaHungTownCatalog.ts](file:///e:/HiepKhachHanh/src/data/world/giaHungTownCatalog.ts), [WorldTravelSystem.ts](file:///e:/HiepKhachHanh/src/core/world/WorldTravelSystem.ts), [wuXingWorldNodes.ts](file:///e:/HiepKhachHanh/src/data/professions/wuXingWorldNodes.ts), [HomesteadSystem.ts](file:///e:/HiepKhachHanh/src/core/homestead/HomesteadSystem.ts), [DuTienDaoIslandCatalog.ts](file:///e:/HiepKhachHanh/src/core/homestead/DuTienDaoIslandCatalog.ts)

### 6.1. 12 Bản Đồ Chơi Được & 4 Bến Thuyền (`tieu_vien_gia_vien`, `town_gia_hung`, `sect_dao_hoa_dao`, `sect_cai_bang`)
| # | Zone ID | Tên Việt | Khu Vực `[Z]` & Chu Thiên Online | Miễn Thuế Tà Phái | `px/m` | Cổng Dẫn Tới | Trạm Dịch | Số NPC |
|---:|---|---|---|---|---:|---|---|---:|
| 1 | `zone_starter_courtyard` | Thanh Phong Thon | **An toàn (Cho `[Z]` & Chu Thiên)** | Không | 29.099 | `town_gia_hung` | `relay_thanh_phong_nam_mon` | 6 |
| 2 | `town_gia_hung` | Gia Hung Tran | **An toàn (Cho `[Z]` & Chu Thiên)** | Không | 20.0945 | `zone_starter_courtyard`, `road_so_cap_giang_nam` | `relay_town_gia_hung` | 9 |
| 3 | `road_so_cap_giang_nam` | Quan Dao So Cap | Chiến đấu (**Cấm `[Z]`**) | Không | 46 | `town_gia_hung`, `sect_tung_son_thieu_lam`, `sect_vo_dang`, `sect_cai_bang`, `town_lac_duong` | `relay_road_so_cap` | 0 |
| 4 | `sect_tung_son_thieu_lam` | Chua Thieu Lam Tu | **An toàn (Cho `[Z]` & Chu Thiên)** | Không | 21.4701 | `road_so_cap_giang_nam` | `relay_tung_son_thieu_lam` | 5 |
| 5 | `sect_vo_dang` | Vo Dang Phai | **An toàn (Cho `[Z]` & Chu Thiên)** | Không | 37.5126 | `road_so_cap_giang_nam` | `relay_vo_dang_tu_tieu` | 4 |
| 6 | `sect_cai_bang` | Cai Bang Tong Da | **An toàn (Cho `[Z]` & Chu Thiên)** | Không | 36.351 | `road_so_cap_giang_nam` | `relay_cai_bang_temple` | 5 |
| 7 | `town_lac_duong` | Lac Duong Thanh | **An toàn (Cho `[Z]` & Chu Thiên)** | Không | 46 | `road_so_cap_giang_nam`, `road_hiem_dia_tay_nam` | `relay_town_lac_duong` | 10 |
| 8 | `road_hiem_dia_tay_nam` | Quan Dao Hiem Dia Tay Nam | Chiến đấu (**Cấm `[Z]`**) | Không | 38.9157 | `town_lac_duong`, `sect_dao_hoa_dao`, `town_hac_thuy` | `relay_road_hiem_dia_tay_nam` | 3 |
| 9 | `sect_dao_hoa_dao` | Dao Hoa Dao | **An toàn (Cho `[Z]` & Chu Thiên)** | Không | 40.3656 | `road_hiem_dia_tay_nam` | `relay_dao_hoa_bich_hai` | 4 |
| 10 | `town_hac_thuy` | Hac Thuy Bien Tran | **An toàn (Cho `[Z]` & Chu Thiên)** | Có | 33.4719 | `road_hiem_dia_tay_nam`, `sect_ngu_doc` | `relay_town_hac_thuy` | 9 |
| 11 | `sect_ngu_doc` | Ngu Doc Giao | **An toàn (Cho `[Z]` & Chu Thiên)** | Có | 31.9188 | `town_hac_thuy` | `relay_ngu_doc_tan_tien` | 4 |
| 12 | `tieu_vien_gia_vien` | Du Tien Dao | **An toàn (Cho `[Z]` & Chu Thiên)** | Không | 46 | Không (Thuyền) | `relay_tieu_vien_gia_vien` | 0 |

### 6.2. 18 Điểm Tài Nguyên 3D (`SHARED_WORLD_RESOURCE_NODES` — `0` EXP Nghề Cũ, `0` Drop Mồ Côi)
| Node ID | Zone ID | Loại | Nguyên Liệu / Thảo Dược Rơi | Hồi (giây) |
|---|---|---|---|---:|
| `node_starter_iron_unlimited` | `zone_starter_courtyard` | `unlimited` | `quang_sat` ×3 (Quặng Sắt) | 0s |
| `node_starter_bamboo_unlimited` | `zone_starter_courtyard` | `unlimited` | `go_tho` ×3 (Gỗ Thô), `cam_thao` ×2 (Cam Thảo), `seed_cam_thao` ×1 (Hạt Giống Cam Thảo), `la_dau_tam` ×2 (Lá Dâu Tằm), `seed_la_dau_tam` ×1 (Hạt Giống Dâu Tằm), `seed_cao_luong` ×1 (Hạt Giống Cao Lương) | 0s |
| `node_starter_spring_unlimited` | `zone_starter_courtyard` | `unlimited` | `duong_quy` ×2 (Đương Quy), `seed_duong_quy` ×1 (Hạt Giống Đương Quy), `cam_thao` ×1 (Cam Thảo) | 0s |
| `node_gia_hung_hearth_unlimited` | `town_gia_hung` | `unlimited` | `than_cui` ×2 (Than Củi), `cao_luong` ×2 (Cao Lương), `seed_cao_luong` ×1 (Hạt Giống Cao Lương), `gao_nep` ×2 (Gạo Nếp Giang Nam), `seed_gao_nep` ×1 (Hạt Giống Gạo Nếp), `seed_thanh_mai` ×1 (Hạt Giống Thanh Mai) | 0s |
| `node_gia_hung_escort_post_unlimited` | `town_gia_hung` | `unlimited` | `tho_tinh` ×1 (Thổ Tinh), `cao_luong` ×2 (Cao Lương), `gao_nep` ×2 (Gạo Nếp Giang Nam) | 0s |
| `node_gia_hung_rare_herb_contested` | `town_gia_hung` | `contested` | `tam_that` ×2 (Tam Thất), `kim_ngan_hoa` ×2 (Kim Ngân Hoa), `seed_tam_that` ×1 (Hạt Giống Tam Thất), `seed_kim_ngan_hoa` ×1 (Hạt Giống Kim Ngân Hoa) | 90s |
| `node_road_timber_unlimited` | `road_so_cap_giang_nam` | `unlimited` | `go_tho` ×3 (Gỗ Thô), `than_cui` ×1 (Than Củi), `tam_that` ×1 (Tam Thất), `phu_tu` ×2 (Phụ Tử), `seed_phu_tu` ×1 (Hạt Giống Phụ Tử), `cao_luong` ×2 (Cao Lương), `la_dau_tam` ×2 (Lá Dâu Tằm) | 0s |
| `node_thieu_lam_ancient_ore_contested` | `sect_tung_son_thieu_lam` | `contested` | `tinh_luyen_thiet` ×2 (Tinh Luyện Thiết), `doan_bao_thach` ×1 (Đoạn Bảo Thạch), `phuc_linh` ×2 (Phục Linh), `dan_sam` ×1 (Đan Sâm), `seed_phuc_linh` ×1 (Hạt Giống Phục Linh) | 120s |
| `node_vo_dang_cloud_herb_unlimited` | `sect_vo_dang` | `unlimited` | `go_tho` ×3 (Gỗ Thô), `phuc_linh` ×2 (Phục Linh), `ha_thu_o` ×2 (Hà Thủ Ô), `hoang_tinh` ×2 (Hoàng Tinh), `seed_ha_thu_o` ×1 (Hạt Giống Hà Thủ Ô), `seed_hoang_tinh` ×1 (Hạt Giống Hoàng Tinh), `la_dau_tam` ×2 (Lá Dâu Tằm), `thanh_mai` ×1 (Thanh Mai Đào Hoa), `seed_thanh_mai` ×1 (Hạt Giống Thanh Mai) | 0s |
| `node_cai_bang_hearth_contested` | `sect_cai_bang` | `contested` | `cao_luong` ×3 (Cao Lương), `gao_nep` ×3 (Gạo Nếp Giang Nam), `seed_gao_nep` ×1 (Hạt Giống Gạo Nếp), `than_cui` ×3 (Than Củi), `dan_sam` ×2 (Đan Sâm), `o_dau` ×2 (Ô Đầu), `seed_dan_sam` ×1 (Hạt Giống Đan Sâm), `seed_o_dau` ×1 (Hạt Giống Ô Đầu) | 105s |
| `node_lac_duong_black_iron_contested` | `town_lac_duong` | `contested` | `tinh_luyen_thiet` ×3 (Tinh Luyện Thiết), `doan_bao_thach` ×1 (Đoạn Bảo Thạch), `dan_sam` ×2 (Đan Sâm) | 120s |
| `node_lac_duong_earth_depot_contested` | `town_lac_duong` | `contested` | `tho_tinh` ×3 (Thổ Tinh), `gao_nep` ×3 (Gạo Nếp Giang Nam), `thanh_mai` ×2 (Thanh Mai Đào Hoa), `phuc_linh` ×2 (Phục Linh), `kim_ngan_hoa` ×2 (Kim Ngân Hoa) | 120s |
| `node_road_hiem_dia_wood_unlimited` | `road_hiem_dia_tay_nam` | `unlimited` | `go_tho` ×3 (Gỗ Thô), `o_dau` ×2 (Ô Đầu), `nhan_sam` ×1 (Nhân Sâm), `doan_truong_thao` ×2 (Đoạn Trường Thảo), `seed_nhan_sam` ×1 (Hạt Giống Nhân Sâm), `seed_doan_truong_thao` ×1 (Hạt Giống Đoạn Trường Thảo) | 0s |
| `node_road_hiem_dia_metal_contested` | `road_hiem_dia_tay_nam` | `contested` | `tinh_luyen_thiet` ×4 (Tinh Luyện Thiết), `doan_bao_thach` ×2 (Đoạn Bảo Thạch), `dong_trung_ha_thao` ×1 (Đông Trùng Hạ Thảo), `seed_dong_trung_ha_thao` ×1 (Hạt Giống Đông Trùng Hạ Thảo) | 120s |
| `node_dao_hoa_jade_lotus_contested` | `sect_dao_hoa_dao` | `contested` | `linh_chi` ×2 (Linh Chi), `thien_son_tuyet_lien` ×1 (Thiên Sơn Tuyết Liên), `nhan_sam` ×2 (Nhân Sâm), `seed_linh_chi` ×1 (Hạt Giống Linh Chi), `seed_thien_son_tuyet_lien` ×1 (Hạt Giống Thiên Sơn Tuyết Liên), `thanh_mai` ×2 (Thanh Mai Đào Hoa), `seed_thanh_mai` ×1 (Hạt Giống Thanh Mai) | 105s |
| `node_hac_thuy_water_unlimited` | `town_hac_thuy` | `unlimited` | `dong_trung_ha_thao` ×1 (Đông Trùng Hạ Thảo), `thien_son_tuyet_lien` ×1 (Thiên Sơn Tuyết Liên), `linh_chi` ×1 (Linh Chi), `doan_truong_thao` ×1 (Đoạn Trường Thảo) | 0s |
| `node_hac_thuy_metal_contested` | `town_hac_thuy` | `contested` | `tinh_luyen_thiet` ×4 (Tinh Luyện Thiết), `doan_bao_thach` ×1 (Đoạn Bảo Thạch), `o_dau` ×2 (Ô Đầu) | 120s |
| `node_ngu_doc_venom_herb_contested` | `sect_ngu_doc` | `contested` | `doan_truong_thao` ×3 (Đoạn Trường Thảo), `man_da_la` ×2 (Mạn Đà La), `seed_man_da_la` ×1 (Hạt Giống Mạn Đà La) | 120s |

### 6.3. 17 Điểm Hoạt Động Đảo Du Tiên (`6` Ô Trồng Cố Định `plot_1..plot_6`, `0` Cấp Đảo, `5` Bản Nhạc Cầm Đài)
> **5 Bản Nhạc Nền Cầm Đài (`CAM_DAI_BGM_TRACKS`):** `bgm001` (Bình Sa Lạc Nhạn), `bgm002` (Tiếu Ngạo Thanh Phong), `bgm004` (Bích Thủy Tùng Đào), `bgm007` (Dạ Vũ Độc Chước), `bgm012` (Giang Hồ Tàn Ảnh).

| Spot ID | Tên Việt | Loại | Quỹ | Thời Gian | Trạng Thái Thực Tế (`v3.2`) |
|---|---|---|---|---:|---|
| `spawn_home` | spawn_home | `core` | `none` | 0s | `LIVE` (mở sẵn, `0` cấp đảo) |
| `boat_dock` | boat_dock | `core` | `none` | 0s | `LIVE` (mở sẵn, `0` cấp đảo) |
| `drill_nganh_cong` | drill_nganh_cong | `duong_thanh` | `spirit` | 2.5s | `LIVE` (mở sẵn, `0` cấp đảo) |
| `drill_noi_cong_rest` | drill_noi_cong_rest | `duong_thanh` | `spirit` | 2s | `LIVE` (mở sẵn, `0` cấp đảo) |
| `art_cau_ca` | art_cau_ca | `luc_nghe` | `activity` | 2.5s | `LIVE` — Câu 5 loài Cá thật (`isMeat: true`, tỉ lệ theo `Phúc Duyên`, `0` EXP nghề) |
| `art_trong_duoc` | art_trong_duoc | `luc_nghe` | `activity` | 2.5s | `LIVE` — **6 ô cố định (`plot_1..plot_6`)** gieo 16 thảo dược + 4 nông sản (`0` EXP khi thu) |
| `drill_doc_sach` | drill_doc_sach | `duong_thanh` | `spirit` | 2.5s | `LIVE` (mở sẵn, `0` cấp đảo) |
| `drill_dien_vo` | drill_dien_vo | `duong_thanh` | `spirit` | 2.5s | `LIVE` (mở sẵn, `0` cấp đảo) |
| `art_cam_nghe` | art_cam_nghe | `luc_nghe` | `activity` | 2.5s | `LIVE` — Hồi chiêu **8h**, tiêu **15 Hoạt Lực**, **+60 EXP `cam_nghe`**, +1 `amluat`, +14 Tâm Trạng, mở chọn **5 bản BGM** |
| `art_ky_nghe` | art_ky_nghe | `luc_nghe` | `activity` | 2.5s | `LIVE` — Hồi chiêu **8h**, tiêu **15 Hoạt Lực**, **+60 EXP `ky_nghe`**, +1 `amkhi`, +14 Tâm Trạng, random `+0..2 Ngộ Tính` |
| `drill_khinh_cong` | drill_khinh_cong | `duong_thanh` | `spirit` | 2.1s | `LIVE` (mở sẵn, `0` cấp đảo) |
| `art_nuoi_tam` | art_nuoi_tam | `luc_nghe` | `activity` | 2.5s | `LIVE` — Nuôi Tằm từ `la_dau_tam` ra `to_tam` / `lua_tuyet` (`0` EXP nghề) |
| `art_y_thuat` | art_y_thuat | `luc_nghe` | `activity` | 2.6s | `LIVE` — Mở Lò Đan 18 công thức thật (+EXP Y Thuật) |
| `art_doc_thuat` | art_doc_thuat | `luc_nghe` | `activity` | 2.8s | `LIVE` — Mở Độc Thất 6 công thức độc thật (+EXP Độc Thuật) |
| `art_tuu_nghe` | art_tuu_nghe | `luc_nghe` | `activity` | 2.5s | `LIVE` — Tửu Phường ủ 6 Danh Tửu thật (+EXP `tuu_nghe`) |
| `drill_nhan_nhi_cong` | drill_nhan_nhi_cong | `duong_thanh` | `spirit` | 2.4s | `LIVE` (mở sẵn, `0` cấp đảo) |
| `art_cong_tuong` | art_cong_tuong | `luc_nghe` | `activity` | 3s | `LIVE` — Mở Lò Rèn Công Tượng (`RealForgingSystem` + `Đá Trợ Rèn`) |

---
## 7. Chiến Bào Phổ, 10 Bậc Tọa Kỵ Mã Phu, Thương Hội (22), Chợ P2P 1-Ví, Ngọc 4 Bậc (10) & 12 Bộ Trang Bị v3.2
Nguồn: [ChienBaoPhoSystem.ts](file:///e:/HiepKhachHanh/src/core/equipment/ChienBaoPhoSystem.ts), [EquipmentV3Policy.ts](file:///e:/HiepKhachHanh/src/core/equipment/EquipmentV3Policy.ts), [mountCatalog.ts](file:///e:/HiepKhachHanh/src/data/equipment/mountCatalog.ts), [starterMerchantCatalog.ts](file:///e:/HiepKhachHanh/src/data/shops/starterMerchantCatalog.ts), [RealForgingSystem.ts](file:///e:/HiepKhachHanh/src/core/equipment/RealForgingSystem.ts), [GemTierSystem.ts](file:///e:/HiepKhachHanh/src/core/equipment/GemTierSystem.ts), [SupabaseConsignmentService.ts](file:///e:/HiepKhachHanh/src/services/supabase/SupabaseConsignmentService.ts)
> **Quy tắc trang bị `v3.2`:** Khóa trang bị vượt Cảnh Giới (`realm_requirement_unmet` + defense-in-depth clamp trong `EquipmentV3Module.ts`), dùng **`forgeUsesRemaining`** (`2/3/4/5/6` theo phẩm chất, xóa Độ Bền `0..100`), hỗ trợ **`Đá Trợ Rèn` (`assistGemId`)** khi Rèn Thật, sạch `0` kháng Ngũ Hành cũ trên Mũ/Giáp.

### 7.1. 10 Bậc Tọa Kỵ Nâng Cấp Tuyến Tính Tại Mã Phu (`MOUNT_TIER_CATALOG` — Không Phải Item Túi, Cấm Phân Giải)
| Bậc | Mount ID | Tên Việt | Tốc Chạy (`mountMoveSpeedBonus`) | Phí Bạc | Nguyên Liệu Nâng Cấp |
|---:|---|---|---:|---:|---|
| Bậc 1 | `tuan_ma_thuong` | Tuấn Mã Thường | +8% | 200 Bạc | `{"go_tho":4,"quang_sat":2}` |
| Bậc 2 | `hoang_phieu_ma` | Hoàng Phiêu Mã | +11% | 450 Bạc | `{"go_tho":8,"quang_sat":6}` |
| Bậc 3 | `bach_ngoc_cau` | Bạch Ngọc Câu | +14% | 900 Bạc | `{"go_than":6,"tinh_luyen_thiet":6}` |
| Bậc 4 | `o_truy_tuan_ma` | Ô Truy Tuấn Mã | +17% | 1600 Bạc | `{"go_than":10,"tinh_luyen_thiet":10,"than_cui":8}` |
| Bậc 5 | `xich_tho_truy_phong` | Xích Thố Truy Phong | +21% | 2800 Bạc | `{"tinh_luyen_thiet":14,"huyen_thiet_tinh":6,"than_cui":12}` |
| Bậc 6 | `tuyet_anh_hac_ma` | Tuyệt Ảnh Hắc Mã | +25% | 4500 Bạc | `{"huyen_thiet_tinh":12,"go_than":14,"tho_tinh":6}` |
| Bậc 7 | `han_huyet_bao_ma` | Hãn Huyết Bảo Mã | +29% | 7000 Bạc | `{"huyen_thiet_tinh":18,"nhan_sam":6,"doan_bao_thach":4}` |
| Bậc 8 | `da_chieu_ngoc_su_tu` | Dạ Chiếu Ngọc Sư Tử | +33% | 10500 Bạc | `{"thien_tinh_thiet":10,"lua_tuyet":6,"doan_bao_thach":6}` |
| Bậc 9 | `thien_ly_truy_van` | Thiên Lý Truy Vân | +36% | 15000 Bạc | `{"thien_tinh_thiet":16,"hoa_vi_phoi":4,"tho_tinh":10}` |
| Bậc 10 | `dich_lo_tuyet_anh` | Đích Lô Tuyệt Ảnh | +40% | 22000 Bạc | `{"thien_tinh_thiet":24,"than_binh_nguyen_phoi":2,"hoa_vi_phoi":6}` |

### 7.2. Toàn Bộ 22 Mặt Hàng Thương Hội (`STARTER_MERCHANT_CATALOG` — 13 Trang Bị + 4 Hạt Thảo Dược + 4 Hạt Nông Sản + 1 Mồi Câu)
| Entry ID | Tên Việt | Loại / Ô | Phẩm | Cảnh Giới | Giá Niêm Yết (Chưa Chiết Khấu) |
|---|---|---|---|---|---:|
| `shop_postnatal_weapon_iron_blade` | Thiết Đao Thôn Dân | `weapon` | `common` | `postnatal` | 120 Bạc |
| `shop_postnatal_weapon_cuu_hoan_saber` | Cửu Hoàn Giới Đao | `weapon` | `common` | `postnatal` | 120 Bạc |
| `shop_postnatal_weapon_thien_co_staff` | Thiên Cơ Kim Bổng | `weapon` | `common` | `postnatal` | 120 Bạc |
| `shop_postnatal_weapon_chan_vo_sword` | Chân Võ Cổ Kiếm | `weapon` | `common` | `postnatal` | 120 Bạc |
| `shop_postnatal_weapon_starter_fist` | Hộ Uyển Vải Thô | `weapon` | `common` | `postnatal` | 120 Bạc |
| `shop_postnatal_weapon_starter_dual_dagger` | Thanh Phong Song Đoản | `weapon` | `common` | `postnatal` | 120 Bạc |
| `shop_postnatal_weapon_starter_hidden_flute` | Trúc Địch Nhập Môn | `weapon` | `common` | `postnatal` | 120 Bạc |
| `shop_postnatal_helmet_cloth_cap` | Mũ Vải Thanh Phong | `helmet` | `common` | `postnatal` | 90 Bạc |
| `shop_postnatal_armor_leather_vest` | Giáp Da Thợ Săn | `armor` | `common` | `postnatal` | 140 Bạc |
| `shop_postnatal_boots_traveler` | Hài Hành Giả | `boots` | `common` | `postnatal` | 95 Bạc |
| `shop_postnatal_ring_copper` | Nhẫn Đồng Cổ | `ring` | `uncommon` | `postnatal` | 160 Bạc |
| `shop_postnatal_necklace_jade` | Ngọc Bội Bích Thanh | `necklace` | `uncommon` | `postnatal` | 160 Bạc |
| `shop_innate_weapon_fine_jian` | Thanh Phong Tinh Kiếm | `weapon` | `rare` | `innate` | 1200 Bạc |
| `shop_seed_cam_thao` | Hạt Giống Cam Thảo | `material` | `common` | `postnatal` | 30 Bạc |
| `shop_seed_duong_quy` | Hạt Giống Đương Quy | `material` | `common` | `postnatal` | 35 Bạc |
| `shop_seed_tam_that` | Hạt Giống Tam Thất | `material` | `uncommon` | `postnatal` | 45 Bạc |
| `shop_seed_phu_tu` | Hạt Giống Phụ Tử | `material` | `uncommon` | `postnatal` | 50 Bạc |
| `shop_seed_cao_luong` | Hạt Giống Cao Lương | `material` | `common` | `postnatal` | 25 Bạc |
| `shop_seed_gao_nep` | Hạt Giống Gạo Nếp | `material` | `common` | `postnatal` | 28 Bạc |
| `shop_seed_la_dau_tam` | Hạt Giống Dâu Tằm | `material` | `common` | `postnatal` | 26 Bạc |
| `shop_seed_thanh_mai` | Hạt Giống Thanh Mai | `material` | `uncommon` | `postnatal` | 45 Bạc |
| `shop_moi_cau` | Mồi Câu | `material` | `common` | `postnatal` | 5 Bạc |

> **Chợ Ký Gửi P2P 1-Ví Thống Nhất (`SEEDED_LOCAL_MARKET_OFFERS`):** Đã xóa sạch (`seededMarketOffersExists = false`). Khi chơi **Online**, gọi trực tiếp **8 endpoint Supabase thật** (`player_wallets`, `consignment_listings_v3`, `market_mail_claims`, `sync_unified_player_wallet_v3`, `create_consignment_listing_v3`, `purchase_consignment_listing_v3`, `claim_market_mail_v3`, `cancel_consignment_listing_v3`): khởi tạo ví trần `3,500`, nạp PvE trần `5,000`/UTC-day, đồng bộ ngược chi tiêu NPC, **`3..8` ô theo Thành Tựu**, thuế `10%`, cọc `2%` (`0%` cho `thuong_gia`), hủy đơn mất `2%` cọc trả đồ qua `expired_return`, và **`0` áp trần `1,500`/ngày lên P2P**. Khi chơi **Guest/Khách**, tab Chợ Ký Gửi bị khóa hoàn toàn.

### 7.3. 10 Viên Ngọc Ngũ Tính 4 Bậc (`PIANXIANG_GEM_CATALOG_10` — Ghép `3→1` & `Đá Trợ Rèn`) & 12 Bộ Trang Bị v3.2
| Gem ID | Tên Việt | Ô Được Khảm | Chỉ Số Khảm V3 (`Tier 1 / 2 / 3 / 4` — `EquipmentV3Policy.ts`) | Hiệu Ứng `Đá Trợ Rèn` |
|---|---|---|---|---|
| `liet_tam` | Dương · Liệt Tâm Ngọc | `weapon, ring` | yang: +3/6/9/12 · allDamageBonusPct: 2% / 4% / 6% / 8% | Rút phẩm chất 2 lần lấy mức cao hơn |
| `huyet_phach` | Độc · Huyết Phách Thạch | `weapon, necklace` | du: +3/6/9/12 · leechRate: 2% / 3% / 4.5% / 6% | x2 tỉ lệ dòng Hút Máu / Ngoại Công |
| `tu_hai` | Tụ Hải Châu | `armor, necklace` | startShieldMaxHpRate: 4% / 6% / 8% / 10% | x2 tỉ lệ dòng Khí Huyết và Hộ Thuẫn Khởi Trận |
| `tinh_hon` | Âm · Tịnh Hồn Ngọc | `helmet, necklace` | yin: +3/6/9/12 · accuracy: 3% / 5% / 7.5% / 10% | x2 tỉ lệ dòng Chính Xác và Trực Giác |
| `sinh_mach` | Nhu · Sinh Mạch Thạch | `armor, necklace` | rou: +3/6/9/12 · regenHpTurnPct: 1% / 1.5% / 2% / 3% | x2 tỉ lệ Khí Huyết Tối Đa / Hồi Khí Huyết mỗi giây |
| `tat_anh` | Tật Ảnh Châu | `boots, ring` | dodgeRate: 2% / 4% / 6% / 8% · counterRate: 2% / 4% / 6% / 8% | x2 tỉ lệ dòng Thân Pháp và Né Tránh |
| `pha_quan` | Cương · Phá Quân Thạch | `weapon, ring` | gang: +3/6/9/12 · breakBlockRating: +8/13/19/25 | x2 tỉ lệ dòng Phá Chiêu và Xuyên Giáp |
| `tinh_nhan` | Tinh Nhận Ngọc | `weapon, ring` | critRate: 2% / 4% / 6% / 8% · CRIT_SOURCE_HEAVY_1_8X | Kéo chỉ số chính lên nửa trên và kích Trọng Kích 1.8x |
| `tran_son` | Trấn Sơn Thạch | `armor, helmet` | blockRating: +8/13/19/25 · neiDefenceAddRate: 3% / 5% / 7.5% / 10% | x2 tỉ lệ dòng Đỡ Đòn và Phòng Thủ Nội Công |
| `bat_dong` | Bất Động Châu | `helmet, boots` | mpCostReductionRate: 3% / 5% / 7.5% / 10% · regenMpTurnPct: 1% / 1.5% / 2% / 3% | Kéo dòng phụ lên nửa trên và giảm hao Nội Lực |

**12 Bộ Trang Bị v3.2 (`EQUIPMENT_SET_CATALOG` — `LIVE End-to-End`, sạch `0` chỉ số Ngũ Hành cũ):** `kinh_phong` (Bộ Kinh Phong), `lang_ba` (Bộ Lăng Ba), `tuyet_anh` (Bộ Tuyệt Ảnh), `ngu_khi` (Bộ Ngũ Khí), `han_suong` (Bộ Hàn Sương), `am_duong` (Bộ Âm Dương), `huyen_thiet` (Bộ Huyền Thiết), `ban_thach` (Bộ Bàn Thạch), `kim_cang` (Bộ Kim Cang), `du_hiep` (Bộ Du Hiệp), `pha_tran` (Bộ Phá Trận), `can_khon` (Bộ Càn Khôn)

---
## 8. Ngũ Đại Môn Phái (`defaultSectRegistry.ts` — Rule A13: 2 Phái Live Tách Rời Xinfa, 3 Phái Khóa `"Chưa Mở"`)
Nguồn: [MartialSectSystem.ts](file:///e:/HiepKhachHanh/src/core/sect/MartialSectSystem.ts), [defaultSectRegistry.ts](file:///e:/HiepKhachHanh/src/core/sect/defaultSectRegistry.ts), [sectAutoDutyBoard.ts](file:///e:/HiepKhachHanh/src/core/sect/sectAutoDutyBoard.ts), [SectSanctumTab.vue](file:///e:/HiepKhachHanh/src/components/sect/SectSanctumTab.vue)
> **Kiểm toán Wave 33:** `0` sect-lock trong `Xinfa`; quyển khởi đầu nhận `0` Cống Hiến qua `Tàng Kinh Các` (`impartHeartMethodScroll`); **5 Công Khóa Tự Động** (3 ngày + 2 tuần) gọi `combatGaugeHook.onAutoDutyClaimed` (+Phật Pháp / +Hiệp Nghĩa Tâm); **0** nút công vụ 0-phí cũ (`weekly_chore/chant/penance`) còn lại trên UI.

| Sect ID | Tên Việt | Trạng Thái (`v3.2`) | Phe | Sơn Môn (Bắt Buộc Đứng Trong Map Để Bái Nhập) | Số Phẩm Cấp | Tâm Pháp V3 (`Tàng Kinh Các`) |
|---|---|---|---|---|---:|---|
| `thieu_lam` | Thiếu Lâm Tự | **`LIVE (End-to-End)`** | `orthodox` | `sect_tung_son_thieu_lam` | 8 | `thieu_lam_la_han_phuc_ma_cong`, `thieu_lam_kim_chung_trao`, `thieu_lam_dat_ma_tam_kinh`, `thieu_lam_cuu_duong_cong`, `thieu_lam_dich_can_kinh` |
| `vo_dang` | Võ Đang Phái | **`LIVE (End-to-End)`** | `orthodox` | `sect_vo_dang` | 4 | `vo_dang_noi_dan_tam_phap`, `vo_dang_cuu_duong_cong`, `vo_dang_chan_vo_that_tiet`, `vo_dang_thuan_duong_vo_cuc`, `vo_dang_thai_cuc_than_cong` |
| `ngu_doc` | Ngũ Độc Giáo | **`LOCKED ("Chưa Mở")`** | `unorthodox` | `sect_ngu_doc` | 4 | Chờ mở phái |
| `dao_hoa_dao` | Đào Hoa Đảo | **`LOCKED ("Chưa Mở")`** | `neutral` | `sect_dao_hoa_dao` | 4 | Chờ mở phái |
| `cai_bang` | Cái Bang | **`LOCKED ("Chưa Mở")`** | `orthodox` | `sect_cai_bang` | 8 | Chờ mở phái |

---
## 9. Giang Hồ Chí & Bí Cảnh: 30 Nhiệm Vụ (4 Nhóm Chuẩn), 12/12 Thành Tựu LIVE, 8 Ngoại Trang (Khóa Tủ Đồ), 7 Bí Cảnh & 5 Boss
Nguồn: [wuxiaQuestCatalog.ts](file:///e:/HiepKhachHanh/src/data/quests/wuxiaQuestCatalog.ts), [AchievementSystem.ts](file:///e:/HiepKhachHanh/src/core/achievement/AchievementSystem.ts), [outfitGachaCatalog.ts](file:///e:/HiepKhachHanh/src/data/cosmetics/outfitGachaCatalog.ts), [wuxiaDungeonsCatalog.ts](file:///e:/HiepKhachHanh/src/data/dungeons/wuxiaDungeonsCatalog.ts)

### 9.1. Toàn Bộ 30 Nhiệm Vụ Trong `WUXIA_QUEST_CATALOG`
| Quest ID | Tên Việt | Nhóm (`tier`) | Mục Tiêu | Trạng Thái Thực Tế (`v3.2`) |
|---|---|---|---|---|
| `UQ-01` | Kỳ Duyên I: Di Vật Lão Hiệp | `unique_side` | Phát hiện gói di vật võ lâm thất lạc; chọn trả lại hay luận võ phân tranh. | `PARKED` (Cốt truyện NPC/phái chờ pha thiết kế NPC) |
| `UQ-02` | Kỳ Duyên II: Mật Thư Cái Bang | `unique_side` | Phong thư khẩn của phân đà Cái Bang bị chặn dọc đường. | `PARKED` (Cốt truyện NPC/phái chờ pha thiết kế NPC) |
| `UQ-03` | Kỳ Duyên III: Lò Cổ Lạc Dương | `unique_side` | Tìm đến Lạc Dương Thành tiếp nhận bí thuật rèn tinh thiết cổ. | `PARKED` (Cốt truyện NPC/phái chờ pha thiết kế NPC) |
| `UQ-04` | Kỳ Duyên IV: Án Đạo Tặc Phủ Nha | `unique_side` | Bắt gặp kẻ phạm luật hoàn lương tại Lạc Dương Thành. | `PARKED` (Cốt truyện NPC/phái chờ pha thiết kế NPC) |
| `RQ-COM-01` | Kỳ Ngộ: Lão Tửu Bên Đường | `random_common` | Gặp cao nhân mời chén rượu ngộ đạo ven sơn đạo. | `LIVE (End-to-End)` — Nổ tự nhiên khi hành tẩu/thu thập/giao chiến + Dị Tượng (0 nút spam) |
| `RQ-COM-02` | Kỳ Ngộ: Xe Tiêu Hỏng Bánh | `random_common` | Ra tay tiếp ứng đội tiêu đang gặp nạn trên quan đạo. | `LIVE (End-to-End)` — Nổ tự nhiên khi hành tẩu/thu thập/giao chiến + Dị Tượng (0 nút spam) |
| `RQ-COM-03` | Kỳ Ngộ: Mạch Quặng Lộ Thiên | `random_common` | Nhặt được tinh thiết lộ thiên sau trận mưa rừng. | `LIVE (End-to-End)` — Nổ tự nhiên khi hành tẩu/thu thập/giao chiến + Dị Tượng (0 nút spam) |
| `RQ-COM-04` | Kỳ Ngộ: Cao Tăng Thuyết Kệ | `random_common` | Nghe một câu kệ sáng suốt khai mở Tỉnh Ngộ. | `LIVE (End-to-End)` — Nổ tự nhiên khi hành tẩu/thu thập/giao chiến + Dị Tượng (0 nút spam) |
| `RQ-COM-05` | Kỳ Ngộ: Vườn Dược Hoang | `random_common` | Thu hái dược thảo quý mọc ven suối rừng. | `LIVE (End-to-End)` — Nổ tự nhiên khi hành tẩu/thu thập/giao chiến + Dị Tượng (0 nút spam) |
| `RQ-LEG-01` | Truyền Kỳ: Độc Cô Kiếm Trủng | `random_legendary` | Chiêm nghiệm kiếm ý bất diệt lưu trên vách đá cổ. | `LIVE (End-to-End)` — Nổ tự nhiên khi hành tẩu/thu thập/giao chiến + Dị Tượng (0 nút spam) |
| `RQ-LEG-02` | Truyền Kỳ: Âm Dương Giao Cảm | `random_legendary` | Thấu hiểu quy luật âm dương nhu cương giao hòa giữa trời đất. | `LIVE (End-to-End)` — Nổ tự nhiên khi hành tẩu/thu thập/giao chiến + Dị Tượng (0 nút spam) |
| `RQ-LEG-03` | Truyền Kỳ: Đạo Sĩ Cưỡi Hạc | `random_legendary` | Gặp dị nhân truyền thụ bí quyết lưu chuyển nguyên khí. | `LIVE (End-to-End)` — Nổ tự nhiên khi hành tẩu/thu thập/giao chiến + Dị Tượng (0 nút spam) |
| `RQ-LEG-04` | Truyền Kỳ: Bảo Tàng Lò Cổ | `random_legendary` | Khai quật kho tinh thiết và bảo thạch trăm năm. | `LIVE (End-to-End)` — Nổ tự nhiên khi hành tẩu/thu thập/giao chiến + Dị Tượng (0 nút spam) |
| `RQ-LEG-05` | Truyền Kỳ: Đỉnh Núi Luận Đạo | `random_legendary` | Tranh biện võ đạo dưới ánh trăng khai ngộ cảnh giới. | `LIVE (End-to-End)` — Nổ tự nhiên khi hành tẩu/thu thập/giao chiến + Dị Tượng (0 nút spam) |
| `SQ-SECT-THIEU_LAM` | Môn Phái: Tàng Kinh Các Thiếu Lâm | `sect_story` | Hoàn thành khảo nghiệm dành riêng cho đệ tử Thiếu Lâm Tự. | `PARKED` (Cốt truyện NPC/phái chờ pha thiết kế NPC) |
| `SQ-SECT-VO_DANG` | Môn Phái: Tử Tiêu Minh Thệ | `sect_story` | Hoàn thành khảo nghiệm dành riêng cho đệ tử Võ Đang Phái. | `PARKED` (Cốt truyện NPC/phái chờ pha thiết kế NPC) |
| `PQ-KIM` | Lục Nghệ: Công Tượng Bách Luyện | `profession_mastery` | Rèn luyện Công Tượng tại Du Tiên Đảo đạt cấp 3 để tinh thông chế tác binh giáp. | `LIVE (End-to-End)` |
| `PQ-MOC` | Lục Nghệ: Y Thuật Tế Thế | `profession_mastery` | Rèn luyện Y Thuật tại Du Tiên Đảo đạt cấp 3 để vun trồng linh thảo và điều chế dược liệu. | `LIVE (End-to-End)` |
| `PQ-THUY` | Lục Nghệ: Độc Thuật Luyện Tán | `profession_mastery` | Rèn luyện Độc Thuật tại Du Tiên Đảo đạt cấp 3 để tinh thông luyện đan và dược tán. | `LIVE (End-to-End)` |
| `PQ-HOA` | Lục Nghệ: Tửu Nghệ Trù Đạo | `profession_mastery` | Rèn luyện Tửu Nghệ tại Du Tiên Đảo đạt cấp 3 để ủ mỹ tửu và nấu thực phẩm bổ dưỡng. | `LIVE (End-to-End)` |
| `PQ-THO` | Lục Nghệ: Cầm Nghệ Nhã Điệu | `profession_mastery` | Rèn luyện Cầm Nghệ tại Du Tiên Đảo đạt cấp 3 để cảm ngộ cầm khúc dưỡng tâm. | `LIVE (End-to-End)` |
| `DQ-01` | Nhật Nhiệm: Tuần Tra Trừ Bạo | `recurring_daily` | Đánh bại 5 ác đồ quấy nhiễu dọc tuyến đường hành tẩu. | `LIVE (End-to-End)` — Tự đếm hành động thật (`+25` Nhàn Du/nhiệm vụ, tổng `125 >= 100`) |
| `DQ-02` | Nhật Nhiệm: Thu Thập Dược Thảo & Khoáng Thạch | `recurring_daily` | Thu hoạch 2 lượt thảo dược tại Vườn Dược hoặc khai thác điểm tài nguyên. | `LIVE (End-to-End)` — Tự đếm hành động thật (`+25` Nhàn Du/nhiệm vụ, tổng `125 >= 100`) |
| `DQ-03` | Nhật Nhiệm: Rèn Đúc & Luyện Đan | `recurring_daily` | Chế tác 1 trang bị tại Lò Rèn hoặc luyện 1 mẻ đan dược, độc dược tại Lò Đan, Độc Thất. | `LIVE (End-to-End)` — Tự đếm hành động thật (`+25` Nhàn Du/nhiệm vụ, tổng `125 >= 100`) |
| `DQ-04` | Nhật Nhiệm: Tĩnh Tâm Điều Tức | `recurring_daily` | Điều tức một lần tại khu vực an toàn hoặc tấu đàn tại Cầm Đài, đánh cờ tại Kỳ Bàn. | `LIVE (End-to-End)` — Tự đếm hành động thật (`+25` Nhàn Du/nhiệm vụ, tổng `125 >= 100`) |
| `DQ-05` | Nhật Nhiệm: Công Khóa & Dưỡng Thành | `recurring_daily` | Hoàn thành 1 công khóa sư môn hoặc 1 lượt rèn luyện Dưỡng Thành tại Du Tiên Đảo. | `LIVE (End-to-End)` — Tự đếm hành động thật (`+25` Nhàn Du/nhiệm vụ, tổng `125 >= 100`) |
| `WK-01` | Tuần Nhiệm: Chinh Chiến Giang Hồ | `recurring_weekly` | Đánh bại 15 kẻ địch trên giang hồ trong tuần. | `LIVE (End-to-End)` — Tự đếm hành động tuần thật |
| `WK-02` | Tuần Nhiệm: Nghệ Nhân Bách Nghề | `recurring_weekly` | Hoàn thành 5 lượt rèn trang bị, luyện đan hoặc chế độc trong tuần. | `LIVE (End-to-End)` — Tự đếm hành động tuần thật |
| `WK-03` | Tuần Nhiệm: Vượt Ải Bí Cảnh | `recurring_weekly` | Chinh phục thành công 2 lượt Bí Cảnh trong tuần. | `LIVE (End-to-End)` — Tự đếm hành động tuần thật |
| `WK-04` | Tuần Nhiệm: Tu Tâm Dưỡng Tính | `recurring_weekly` | Hoàn thành 3 lượt điều tức an toàn, Cầm Kỳ, Công Khóa sư môn hoặc rèn luyện Dưỡng Thành trong tuần. | `LIVE (End-to-End)` — Tự đếm hành động tuần thật |

### 9.2. Toàn Bộ 12/12 Thành Tựu (`WUXIA_ACHIEVEMENTS` — 100% Đạt Được Ở Cả Solo & Online)
| Achievement ID | Tên Việt | Nhóm | Mô Tả / Điều Kiện | Trạng Thái Live |
|---|---|---|---|---|
| `ach_realm_innate` | Bước Vào Tiên Thiên | `realm` | Đột phá cảnh giới đạt đến Tiên Thiên. | **`LIVE (End-to-End)`** |
| `ach_realm_grandmaster` | Nhất Đại Tông Sư | `realm` | Đột phá cảnh giới đạt đến Tông Sư. | **`LIVE (End-to-End)`** |
| `ach_realm_great_grandmaster` | Kinh Thế Đại Tông Sư | `realm` | Đột phá cảnh giới đạt đến Đại Tông Sư. | **`LIVE (End-to-End)`** |
| `ach_relay_pioneer` | Khách Bộ Giang Hồ | `exploration` | Khai thông ít nhất 2 Dịch Trạm trên bản đồ. | **`LIVE (End-to-End)`** |
| `ach_relay_explorer` | Vạn Lý Du Hiệp | `exploration` | Khai thông 4 Dịch Trạm nối liền các vùng đất. | **`LIVE (End-to-End)`** |
| `ach_six_arts_adept` | Bách Nghệ Nhập Môn | `profession` | Đạt cấp độ 10 ở bất kỳ kỹ nghệ Lục Nghệ nào. | **`LIVE (End-to-End)`** |
| `ach_xinfa_nodes_5` | Tâm Pháp Sơ Thành | `combat` | Đả thông tổng cộng 5 nút huyệt vị Tâm Pháp. | **`LIVE (End-to-End)`** |
| `ach_gear_temper_3` | Cường Hóa Bách Luyện | `combat` | Cường hóa một ô trang bị đạt cấp +3. | **`LIVE (End-to-End)`** |
| `ach_sect_disciple` | Danh Môn Chính Tông | `sect` | Gia nhập một môn phái võ lâm. | **`LIVE (End-to-End)`** |
| `ach_market_merchant` | Thương Giả Lạc Dương | `economy` | Giao dịch tích lũy 100 bạc qua Thương Hội NPC hoặc Chợ Ký Gửi. | **`LIVE (End-to-End)`** |
| `ach_quest_chronicle` | Chấp Bút Giang Hồ Chí | `quest` | Hoàn thành nhận thưởng 3 nhiệm vụ võ lâm. | **`LIVE (End-to-End)`** |
| `ach_combat_slayer` | Thân Kinh Bách Chiến | `combat` | Hạ gục 10 kẻ địch trên giang hồ. | **`LIVE (End-to-End)`** |

### 9.3. 8 Ngoại Trang (`OUTFIT_GACHA_CATALOG` — Đã Sửa `outfitId`/`recentPulls`, Tạm Khóa `"Chưa Mở"` Trên UI)
| Outfit ID | Tên Việt | Phẩm | `spritePackId` | Trạng Thái (`v3.2`) |
|---|---|---|---|---|
| `outfit_vo_mon_nam_default` | Võ Môn Thanh Bào (Nam) | `pham` | `vo_mon_nam_ba026` | Core đã sửa đồng bộ `outfitId` & đảo `recentPulls`; UI khóa `"Chưa Mở"` (0 rơi tiền tệ) |
| `outfit_vo_mon_nu_default` | Võ Môn Thanh Thường (Nữ) | `pham` | `vo_mon_nu_dd001` | Core đã sửa đồng bộ `outfitId` & đảo `recentPulls`; UI khóa `"Chưa Mở"` (0 rơi tiền tệ) |
| `outfit_giang_ho_lang_khach` | Giang Hồ Lãng Khách Y | `huyen` | `vo_mon_nam_ba026` | Core đã sửa đồng bộ `outfitId` & đảo `recentPulls`; UI khóa `"Chưa Mở"` (0 rơi tiền tệ) |
| `outfit_lanh_nguyet_nu_hiep` | Lãnh Nguyệt Nữ Hiệp Trang | `huyen` | `vo_mon_nu_dd001` | Core đã sửa đồng bộ `outfitId` & đảo `recentPulls`; UI khóa `"Chưa Mở"` (0 rơi tiền tệ) |
| `outfit_thien_co_bach_y` | Thiên Cơ Bạch Y | `dia` | `vo_mon_nam_ba026` | Core đã sửa đồng bộ `outfitId` & đảo `recentPulls`; UI khóa `"Chưa Mở"` (0 rơi tiền tệ) |
| `outfit_van_thu_ngoc_nu` | Vân Thụ Ngọc Nữ Y | `dia` | `vo_mon_nu_dd001` | Core đã sửa đồng bộ `outfitId` & đảo `recentPulls`; UI khóa `"Chưa Mở"` (0 rơi tiền tệ) |
| `outfit_bach_duong_kiem_ton` | Bạch Dương Kiếm Tôn Bào | `thien` | `vo_mon_nam_ba026` | Core đã sửa đồng bộ `outfitId` & đảo `recentPulls`; UI khóa `"Chưa Mở"` (0 rơi tiền tệ) |
| `outfit_tuyet_the_vo_lam_chi_ton` | Tuyệt Thế Võ Lâm Chí Tôn | `tuyet_the` | `vo_mon_nu_dd001` | Core đã sửa đồng bộ `outfitId` & đảo `recentPulls`; UI khóa `"Chưa Mở"` (0 rơi tiền tệ) |

### 9.4. 7 Bí Cảnh, 5 Boss Hoàng Kim (Sạch `0` Drop Ngũ Hành/Mồ Côi) & 6 Vòng Sáng JX1
| Loại | ID | Tên Việt | Thể Lực (`x1`) | Trạng Thái Thực Tế (`v3.2`) |
|---|---|---|---:|---|
| Bí Cảnh | `dungeon_tang_kinh_cac` | Bí Cảnh Tàng Kinh Các | 40 | `LIVE (Rút Gọn)` — 1 nút thông quan (0 trận 3D); vật phẩm rơi 100% v3.2; Hòm Thưởng `x1/x2/x3` `LIVE` |
| Bí Cảnh | `dungeon_huyet_tri_luyen_cot` | Huyết Trì Luyện Cốt | 40 | `LIVE (Rút Gọn)` — 1 nút thông quan (0 trận 3D); vật phẩm rơi 100% v3.2; Hòm Thưởng `x1/x2/x3` `LIVE` |
| Bí Cảnh | `dungeon_co_lo_ren` | Cổ Lò Rèn Trung Nguyên | 60 | `LIVE (Rút Gọn)` — 1 nút thông quan (0 trận 3D); vật phẩm rơi 100% v3.2; Hòm Thưởng `x1/x2/x3` `LIVE` |
| Bí Cảnh | `dungeon_duoc_vuong_coc` | Dược Vương Cốc | 60 | `LIVE (Rút Gọn)` — 1 nút thông quan (0 trận 3D); vật phẩm rơi 100% v3.2; Hòm Thưởng `x1/x2/x3` `LIVE` |
| Bí Cảnh | `dungeon_tu_bao_son_trang` | Tụ Bảo Sơn Trang | 80 | `LIVE (Rút Gọn)` — 1 nút thông quan (0 trận 3D); vật phẩm rơi 100% v3.2; Hòm Thưởng `x1/x2/x3` `LIVE` |
| Bí Cảnh | `dungeon_vo_lam_loi_dai_tuan` | Võ Lâm Lôi Đài Tuần | 100 | `LIVE (Rút Gọn)` — 1 nút thông quan (0 trận 3D); vật phẩm rơi 100% v3.2; Hòm Thưởng `x1/x2/x3` `LIVE` |
| Bí Cảnh | `dungeon_tu_tuong_dai_boss` | Tứ Tượng Đại Boss | 120 | `LIVE (Rút Gọn)` — 1 nút thông quan (0 trận 3D); vật phẩm rơi 100% v3.2; Hòm Thưởng `x1/x2/x3` `LIVE` |
| Boss Hoàng Kim | `boss_gold_metal` | Kim Mao Sư Vương (Hoàng Kim · Cương) | 80 | `LIVE (Rút Gọn)` — gửi sát thương tĩnh `1500` (0 boss 3D); vật phẩm rơi 100% v3.2 |
| Boss Hoàng Kim | `boss_gold_wood` | Độc Long Miêu Cương (Hoàng Kim · Độc) | 100 | `LIVE (Rút Gọn)` — gửi sát thương tĩnh `1500` (0 boss 3D); vật phẩm rơi 100% v3.2 |
| Boss Hoàng Kim | `boss_gold_water` | Bích Ba Giao Chủ (Hoàng Kim · Âm) | 90 | `LIVE (Rút Gọn)` — gửi sát thương tĩnh `1500` (0 boss 3D); vật phẩm rơi 100% v3.2 |
| Boss Hoàng Kim | `boss_gold_fire` | Xích Diễm Pháp Vương (Hoàng Kim · Dương) | 90 | `LIVE (Rút Gọn)` — gửi sát thương tĩnh `1500` (0 boss 3D); vật phẩm rơi 100% v3.2 |
| Boss Hoàng Kim | `boss_gold_earth` | Sơn Nhạc Kim Cang (Hoàng Kim · Nhu) | 100 | `LIVE (Rút Gọn)` — gửi sát thương tĩnh `1500` (0 boss 3D); vật phẩm rơi 100% v3.2 |
| Vòng Sáng JX1 | `phan_chan` | Vòng Sáng Phản Chấn | — | `DORMANT / DEAD CODE` |
| Vòng Sáng JX1 | `tat_phong` | Vòng Sáng Tật Phong | — | `DORMANT / DEAD CODE` |
| Vòng Sáng JX1 | `thiet_huyet` | Vòng Sáng Thiết Huyết | — | `DORMANT / DEAD CODE` |
| Vòng Sáng JX1 | `doc_vu` | Vòng Sáng Độc Vụ | — | `DORMANT / DEAD CODE` |
| Vòng Sáng JX1 | `ho_khang` | Vòng Sáng Hộ Kháng | — | `DORMANT / DEAD CODE` |
| Vòng Sáng JX1 | `cuong_bao` | Vòng Sáng Cuồng Bạo | — | `DORMANT / DEAD CODE` |

---
## 10. Hạ Tầng Save (20 Slice), Supabase SQL (5 Migration + 8 Endpoint P2P Live), Tình Trạng Code Chết & 72 Âm Thanh

### 10.1. 20 Save Slices (`SAVE_SCHEMA_VERSION = 3`, Khớp `SaveV1SlicesBundle` & `SaveCoordinator.ts`)
- **Khóa lưu trữ cục bộ:** `localStorage['hiep_khach_hanh.save.v1.<userId || "guest">']` ([LocalSaveRepository.ts](file:///e:/HiepKhachHanh/src/services/save/LocalSaveRepository.ts#L5)).
- **Tự flush khi đóng/ẩn tab:** `pagehide` / `beforeunload` / `visibilitychange (hidden)` ([useWorldViewportMount.ts](file:///e:/HiepKhachHanh/src/components/world/useWorldViewportMount.ts#L49)).
- **Toàn bộ 20 Slice Validators đã đăng ký:** `clock`, `player`, `world`, `combat`, `progression`, `equipment`, `sect`, `natalWeapon`, `professionEconomy`, `wuxiaContent`, `dungeonReward`, `multiplayer`, `unitStatsV3`, `resourcePools`, `bodyChaptersV3`, `equipmentV3`, `xinfaV3`, `duongThanh`, `sixArtsHomestead`, `mingJi`.
- **4 Slice Bắt Buộc:** `clock`, `player` *(lưu `originId`, `outfitId`, `isCultivatingChuThien`)*, `world`, `combat`.
- **8 Slice M2–M7:** `progression`, `equipment` *(lưu `equipmentPages` Chiến Bào Phổ & `mountState` Mã Phu)*, `sect`, `natalWeapon` *(legacy tối giản)*, `professionEconomy`, `wuxiaContent`, `dungeonReward`, `multiplayer` *(khóa Solo)*.
- **8 Slice V3 Kernel (`v3KernelSlices.ts`):** `unitStatsV3` *(trần phẳng `wuXing <= 200`, `fuYuan <= 100`)*, `resourcePools`, `bodyChaptersV3` *(song quỹ, `quanTheRate = 0`)*, `equipmentV3` *(kẹp Cảnh Giới, `forgeUsesRemaining`, `gemTier 1..4`)*, `xinfaV3` *(DAG 5 bậc `nodeLevels`, `netPaidInsight`, `netPaidCombatExp`, 0 `xinfaLevel`, 0 Shared Passive Pool)*, `duongThanh`, `sixArtsHomestead` *(6 ô cố định `plot_1..plot_6`, `homesteadLevel = 1`, `unlockedHermitScrollIds = []`, `camDaiNextAvailableAtMs`/`kyBanNextAvailableAtMs` 8h)*, `mingJi` *(100% silent telemetry 13/13, 0 mọi thưởng)*.

### 10.2. 5 File Migration Supabase SQL & Các Endpoint HTTP Đang Gọi Thật Từ Client
- **[202611220001_wuxia_save_v1_consignment_gacha_bounty.sql](file:///e:/HiepKhachHanh/supabase/migrations/202611220001_wuxia_save_v1_consignment_gacha_bounty.sql):**
  - Bảng (4): `character_saves`, `consignment_listings`, `outfit_gacha_pulls`, `wanted_bounty_ledger`
  - Hàm / RPC (5): `_check_save_payload`, `checkpoint_character_save_cas`, `purchase_consignment_listing`, `record_outfit_gacha_pull`, `settle_wanted_capture_level_a`
- **[202611280001_wuxia_save_v3_wallets_wwm.sql](file:///e:/HiepKhachHanh/supabase/migrations/202611280001_wuxia_save_v3_wallets_wwm.sql):**
  - Bảng (9): `character_saves_v3`, `save_mutation_receipts_v3`, `player_wallets`, `consignment_listings_v3`, `market_mail_claims`, `world_signposts`, `ghost_snapshots`, `homestead_snapshots`, `outfit_gacha_pulls_v3`
  - Hàm / RPC (8): `checkpoint_character_save_v3`, `mutate_player_wallet_v3`, `create_consignment_listing_v3`, `claim_market_mail_v3`, `create_or_report_signpost_v3`, `publish_ghost_snapshot_v3`, `publish_homestead_snapshot_v3`, `pull_outfit_gacha_v3`
- **[202612010001_wuxia_base_security_fixes.sql](file:///e:/HiepKhachHanh/supabase/migrations/202612010001_wuxia_base_security_fixes.sql):**
  - Bảng (1): `player_gacha_state_v3`
  - Hàm / RPC (5): `checkpoint_character_save_v3`, `create_consignment_listing_v3`, `purchase_consignment_listing_v3`, `claim_market_mail_v3`, `pull_outfit_gacha_v3`
- **[202612040001_wuxia_thuong_gia_zero_deposit.sql](file:///e:/HiepKhachHanh/supabase/migrations/202612040001_wuxia_thuong_gia_zero_deposit.sql):**
  - Hàm / RPC (2): `create_consignment_listing_v3`, `claim_market_mail_v3`
- **[202612040002_wuxia_unified_market_wallet_v3_2.sql](file:///e:/HiepKhachHanh/supabase/migrations/202612040002_wuxia_unified_market_wallet_v3_2.sql):**
  - Hàm / RPC (5): `sync_unified_player_wallet_v3`, `create_consignment_listing_v3`, `purchase_consignment_listing_v3`, `claim_market_mail_v3`, `cancel_consignment_listing_v3`

**Endpoint Supabase đang được client gọi thật qua HTTP (`src/services/**`):**
- [SupabaseAuthService.ts](file:///e:/HiepKhachHanh/src/services/auth/SupabaseAuthService.ts): `/auth/v1/user`, `/auth/v1/logout`, `/auth/v1/token?grant_type=password`, `/auth/v1/signup`
- [SupabaseConsignmentService.ts](file:///e:/HiepKhachHanh/src/services/supabase/SupabaseConsignmentService.ts): `/rest/v1/player_wallets?select=user_id`, `/rest/v1/consignment_listings_v3?select=`, `/rest/v1/market_mail_claims?select=`, `/rest/v1/rpc/sync_unified_player_wallet_v3`, `/rest/v1/rpc/create_consignment_listing_v3`, `/rest/v1/rpc/purchase_consignment_listing_v3`, `/rest/v1/rpc/claim_market_mail_v3`, `/rest/v1/rpc/cancel_consignment_listing_v3`
- [SupabaseSession.ts](file:///e:/HiepKhachHanh/src/services/supabase/SupabaseSession.ts): `/auth/v1/token?grant_type=refresh_token`
- **Chưa nối client HTTP:** Cloud Save CAS (`checkpoint_character_save_v3`), Async WWM (`world_signposts`, `ghost_snapshots`, `homestead_snapshots`), Server Gacha (`pull_outfit_gacha_v3` — Tủ Y Phục đang khóa).

### 10.3. Tình Trạng Dọn Dẹp Code Chết So Với Đợt Kiểm Toán Trước
- **Đã XÓA SẠCH (7 file + toàn bộ thư mục `src/core/reaction/**` & `src/data/reaction/**`):** `src/core/stats/StatCalculator.ts`, `src/core/nodes/DualSealAffixRunner.ts`, `src/core/reaction/ReactionFieldSystem.ts`, `src/core/world-combat/WorldReactionPayoffExecutor.ts`, `src/core/heart-method/DaCauQuyenMastery.ts`, `src/core/combat/Accuracy.ts`, `src/data/xinfa/hermitScrollsV3.ts`.
- **Còn lưu lại trên đĩa (8 file, `knip` 0 lỗi do có unit test hoặc contract giữ lại):** `src/core/idle/invariants.ts`, `src/core/combat/invariants.ts`, `src/core/stats/invariants.ts`, `src/data/heart-methods/dualSealAffixCatalog.ts`, `src/presentation/assets/WuxiaAssetCatalogLoader.ts`, `src/presentation/assets/WuxiaSpritePackLoader.ts`, `src/presentation/assets/WuxiaSpritePlaceholder.ts`, `src/presentation/assets/WuxiaVfxFlipbookLoader.ts`.

### 10.4. 72 File Âm Thanh RIFF `.wav` Trong `public/assets/audio/audio-manifest.json`
| Danh Mục | Tổng File | Đang Gọi Trong `src/` | Chưa Nối Trigger (`DORMANT`) |
|---|---:|---:|---:|
| `ambient` | 14 | **14** | 0 |
| `footstep` | 8 | **5** | 3 |
| `bgm` | 5 | **5** | 0 |
| `combat` | 25 | **13** | 12 |
| `profession` | 10 | **0** | 10 |
| `ui` | 10 | **1** | 9 |
| **Tổng cộng** | **72** (+ `giang-son-huu-mong.mp3`; **5** bản BGM chọn được tại Cầm Đài) | **38** | **34** |
