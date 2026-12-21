# Phụ Lục Kiểm Kê Dữ Liệu Thực Tế Từ Code ("CODE-TRUTH CATALOG — v3.4 Wave 41: 1:1 3D World-Meter Combat, Compact 33-Skill VFX, Climax Pacing & Selective Bloom") — Hiệp Khách Hành

> [!IMPORTANT]
> **100% Trích Xuất Tự Động Từ Mã Nguồn Runtime Sau Wave 41 (`v3.4`, `2026-12-05`)** (`src/data/**`, `src/core/**`, `src/game/ws3d/**`, `src/ui/**`, `src/composables/**`, `src/services/**`, `src/locales/{vi,en}.json`, `supabase/migrations/*.sql`, `public/assets/**`, `.agents/skills/ws3d-vfx-shader-craft/SKILL.md`) — **0% Suy Đoán, 0% Đọc Docs, 0 Mâu Thuẫn Nội Bộ.**
> Dùng kèm với báo cáo kiểm toán chức năng tại [CODE_TRUTH_FEATURE_AUDIT_V3_4.md](file:///e:/HiepKhachHanh/docs/reports/CODE_TRUTH_FEATURE_AUDIT_V3_4.md).

## Tổng Quan Số Lượng Thực Thể Đang Tồn Tại Trong Code (`v3.4` — Wave 41)

| Nhóm Dữ Liệu | Tổng Số Trong Code | Ghi Chú Trạng Thái Thực Tế (`v3.4` — Wave 41) |
|---|---:|---|
| Cảnh Giới (`REALM_IDS`) | **6** | 4 sống (`postnatal`, `innate`, `grandmaster`, `great_grandmaster`), 2 ngủ đông (`martial_sovereign`, `martial_monarch`); trần phẳng `wuXing <= 200`, `fuYuan <= 100`; Phá Cảnh `>= 1` L0 Lục Căn + màn tối `BreakthroughFxLayer.vue` |
| Xuất Thân Khởi Tạo (`ORIGINS_CATALOG`) | **6** | 6 Xuất Thân cố định `+10` Lục Căn + 1 Thiên Phú Xuất Thân + **`12` diện mạo `(outfit, hair)` khóa cứng độc nhất theo giới tính** (`28` GLB mô-đun) + **6 bộ khởi đầu `starterKit`** (vũ khí Hậu Thiên + `co_ban_noi_cong` + `[1]` chiêu cơ bản `3 MP`, `[Space][Q]` trống); gốc `Lục Căn = 0`, quay ngầm `Ngộ + Phúc = 10` (`0` UI tung/toast) |
| Minh Ký Độc Lập (`MING_JI_CATALOG_13`) | **13** | **13/13** chiều nối emitter nền; **100% silent telemetry** (`0` chỉ số L6, `0` thưởng nghề/offline/pity) |
| Thư Viện DAG `v3.4` (`portedXinfaDataset.json`) | **41 quyển (`14` + `27`) · `198` nút** | **`14` Tâm Pháp Nội Công (`heart_method`)**: `1` Tân Thủ (`co_ban_noi_cong`) + `4` Thiếu Lâm + `4` Võ Đang + `5` Giang Hồ (gồm T5 *Thái Huyền Kinh*), chỉ lắp `1 Chủ + 1..3 Phụ`, `0` chiêu chủ động, `0` `EXCHANGE_PIANXIANG`. **`27` Bí Kíp Võ Học (`martial_skill`)**: `10` Thiếu Lâm (`bk_tl_*`) + `7` Võ Đang (`bk_vd_*`) + `10` Giang Hồ (`5` `Võ` Thương Hội + `5` `Tuyệt/Trấn` Độc Quyền Bí Cảnh/Kỳ Ngộ), `0` Chu Thiên, cấm lắp Vận Hành. **`41/41` bìa sách Ông Đồ**; `0` `heartWeiLi`; `0` sect-lock; Tán Công hoàn `80%` |
| Thiên Phú Realtime / Chiêu Thức Sống / `[Q]` Nội Tại | **31 / 33 / 2** | **`31` Thiên Phú Realtime 60Hz** (`XinfaPassiveRuntimeV34.ts` + `WorldXinfaPassiveHelper.ts`, tự kích `100%` Chủ & Phụ trừ `3` `MainOnly`); **`33` chiêu sống** = `6` Chiêu Cơ Bản Xuất Thân (`3 MP`, `0s` CD, đột biến *Cao Cấp* tại `2,700` lượt, `meleeContactStandoffM: 2.08m`, đường kính `<= 1.8m`) + `23` `[Auto]` Bí Kíp (`Võ/Tuyệt/Trấn`, nhịp cao trào `everyNthCastClimax` đòn thứ `3` trên *Bàn Nhược* `85px`, *Thái Cực Kiếm/Quyền* `80px`, *Bích Hải* `88px`; nhịp 3 *Phục Ma Thập Bát Côn* `83px`; `5`-châm *Toái Mạch* `78px`) + `4` `[Space]` Thân Pháp (Force-Cancel, lái WASD, `0.28s`/`0.32s` i-frame, đa tích trữ `2`/`3`, *Nhất Vĩ Độ Giang* `53px`); **chuẩn hóa 1:1 `46 px/m` bất biến trên `12` bản đồ (`worldCombatMeters.ts` + `ws3dVfxScalePolicy.ts`), mặc định `hdrIntensity = 0.95` Selective Bloom (`< 7.8 MB`)**; **`[Q]` nội tại duy nhất trên `2` chiêu** (`vo_dang_thai_cuc_kiem`, `vo_dang_thai_cuc_quyen`) |
| `Tốc Độ Đánh` & `Liên Kích` (`v3.4`) | **60%–180% (`200%`) / `1.5s` (`0.75s`)** | Nền `100%`, kẹp `60%..180%` (`200%` với *Thái Huyền* Chủ), nhận `shenFa*0.08%`, `attackSpeedPct` (`speed`), *Kinh Phong*, *Rượu Hầu Nhi* (`+10%`), Tâm Pháp; co giãn nhịp `[Auto]` (sàn `0.22s`), pose/contact/VFX/repeatHit & `animTimeScale` 3D (`[3]`/`[Q]` giữ `1.0×`); `Liên Kích ×1.5` ICD `1.5s` (`0.75s` với *Thái Huyền* Chủ) |
| Quái `EnemyStatsV3` / Bãi Quái / Hào Quang JX1 | **17 mẫu / 36 bãi (55 cá thể) / 6 hào quang** | Scale theo 6 Cảnh Giới, `0` vi phạm pack `npc_*`, rơi nguyên liệu thô (`0` trang bị thành phẩm), **6 Hào Quang JX1 LIVE**, Boss 2 Pha + Telegraph Vàng `[Q]` / Đỏ (di chuyển / `[3]` Thân Pháp; `0` `[Shift]` Dash) |
| Đấu Trường Bí Cảnh 3D / Đại Boss Hoàng Kim | **7 / 5** | **7** Đấu Trường Bí Cảnh 3D (`DungeonArenaRuntime.ts`, bỏ 1-click thông quan, `0` mất Thể Lực khi thua/rút); **5** Đại Boss Hoàng Kim thế giới (`GOLDEN_WORLD_BOSS_LOCATORS`) gắn **`Kim Tuyến Dẫn Lộ`** `[Chỉ Đường]` `[F]` |
| Trận Pháp Xuất Sư 3D (Rule A13) | **2** | `thap_bat_dong_nhan` (3×6 Đồng Nhân, phản 25%) & `chan_vo_that_tiet` (1×7 liên kết chia `1/7` sát thương qua `EntityVitalsSystem.applySharedGroupDamage` + phản 10%); `0` nhánh `if (sectId === ...)` |
| Bản Đồ 3D / Vùng An Toàn / Bến Thuyền | **12 (4 an toàn, 6 hỗn hợp, 2 quan đạo) / 4 bến** | Ranh giới `safeZoneBounds.ts` kiểm tra `isPositionInSafeRegion` cho `[Z]`, Chu Thiên online & chống quái aggro; thời tiết gió `Ws3dAmbientWindWeather`; `idle_relaxed_03` riêng `< 30% HP`; `4` Bến Thuyền |
| Khung NPC 5-Port / Quà Tặng / Tuyến Hộ Tiêu 3D | **6 hồ sơ (+fallback cho 59 NPC) / 23 quà / 3 tuyến** | 5 Cổng (Talk / Gift `0..100` / 1-HP Spar / Impart thuần Tâm Pháp / Service); **3 tuyến Hộ Tiêu PvE 3D** (`ConvoyEscortRuntime.ts`, `30/50/70` HL, `180/360/620` Bạc, `0` mất cọc vỡ xe) |
| Chương 0 Prologue / Nhiệm Vụ / Thành Tựu / Ngoại Trang | **6 / 30 / 12 / 8** | **6 bước Chương 0 `"Sơ Nhập Giang Hồ"`** (`PROLOGUE_01..06`, không khóa khám phá); 4 nhóm nhiệm vụ (`Ngày` 5 = `125` Nhàn Du); **12/12 Thành Tựu LIVE**; `Tủ Y Phục` khóa `"Chưa Mở"` (`0` drop) |
| Du Tiên Đảo / Minigame `Cầm Đài` & `Kỳ Bàn` | **6 ô / 5 bài nhạc / 15×15 cờ** | 6 ô cố định (`0` cấp đảo, `0` cuộn `an_si_*`); **Cầm Đài Hồng Mộc WWM** (`S · D · F | J · K · L`, `60..90` EXP, `14..24` Mood, `+1` Tiêu Binh) & **Kỳ Bàn 15×15 Caro** (`60/72/90` EXP, `+0..2` Ngộ Tính), `8h` CD / `15` HL |
| Thảo Dược / Nông Sản / Y-Độc / Rượu / Cá | **16 (16/16 icon) / 4 / 24 / 6 / 5** | 18 công thức Y + 6 Độc; 6 Danh Tửu (`60s` CD, `+8%..32%` Chu Thiên `30m`, *Rượu Hầu Nhi* `+10%` Tốc Đánh); 5 loài Cá (`isMeat: true`); `0` drop Ngũ Hành |
| Thương Hội / Ngựa Mã Phu / Ngọc / Bộ Trang Bị | **29 (7 Quyển Giang Hồ `Võ`-Only) / 10 bậc / 10 / 12** | Thương Hội tab `'manuals'` chỉ bán **7 quyển Giang Hồ Hậu Thiên `240–320` Bạc (`5` Bí Kíp `Võ` gồm *Truy Hồn Độc Tiêu* `280` & *Kim Nhạn Công* `240` + `2` Tâm Pháp); `5` `Tuyệt/Trấn` độc quyền Rương Bí Cảnh & Kỳ Ngộ `RQ-LEG-01..05`**; Chiến Bào Phổ 6 ô đa trang khóa Cảnh Giới; `10` Ngọc `3→1` 4 bậc; `12` Bộ v3.2; Chợ P2P 1-Ví nối **8 endpoint Supabase** (khóa Guest) |
| Môn Phái (Rule A13) / Công Khóa Tự Động | **5 (2 Live, 3 Khóa) / 5 công khóa** | **Thiếu Lâm (`14` quyển) & Võ Đang (`11` quyển) LIVE** (`0` sect-lock); `Ngũ Độc`, `Đào Hoa Đảo`, `Cái Bang` khóa `"Chưa Mở"` |
| Tài Sản 3D / UI & VFX Wave 36–41 | **28 mô-đun / 6 vũ khí / 41 bìa / 54 ấn + `tag-tran.png` v5 + `cam-nghe-seal.png` / 20 mesh + 65 tex VFX (`7.31 MB`) / 6 SVG 9-slice / 32 `?` Help** | `18` y phục + `10` tóc mô-đun, `wp_flute.glb` & `wp_dagger.glb`, **`41` bìa Ông Đồ (`256×256`)**, ấn **`tag-tran.png` v5 `"Trấn"`**, ấn `"Tiêu"` v4 + `cam-nghe-seal.png`, `6` SVG 9-slice sạch không sọc, Lục Giác `Lục Căn` 3 tầng, `32` nút `?`; `ws3dVfxScalePolicy` + `ws3dVfxAssetBank` + `ws3dVfxPools` + `ws3dVfxLayer` nối đủ `33/33` chiêu theo chuẩn 1:1 `46 px/m` (`0` tệp VFX bloat mới) |
| Save Slices / SQL Migrations / Âm Thanh / Song Ngữ | **20 / 5 file SQL / 38/72 WAV / 5,280 lá** | Key save tách theo `userId` + flush `pagehide/beforeunload`; **`5,280 / 5,280`** lá `vi.json` / `en.json` đối xứng 100% (`0` `|`, `0` từ Tu Tiên) |

---
## 1. Cảnh Giới & Bảng Trần Chỉ Số Gọn (`CompactRealmCaps.ts`)
Nguồn: [realm.ts](file:///e:/HiepKhachHanh/src/core/foundation/realm.ts), [CompactRealmCaps.ts](file:///e:/HiepKhachHanh/src/core/stats/CompactRealmCaps.ts), [BreakthroughFxLayer.vue](file:///e:/HiepKhachHanh/src/components/fx/BreakthroughFxLayer.vue)

| ID | Tên Việt | Trạng Thái | Trần Tổng | Core L0/L1/L2/L5/L6 | Nhận Thức L0/L1/L2/L5/L6 | Ngộ / Phúc | Thành Thục | HP / MP Nền | Ô Phụ | Chiến Bào | Bát Mạch | Thể Lực |
|---|---|---|---:|---|---|---|---|---|---:|---:|---:|---:|
| `postnatal` | Hậu Thiên | `LIVE` | 60 | `16/10/12/20/2` | `16/9/11/21/3` | `200 / 100` | 50 | `600 / 120` | 1 | 1 | 1 | 480 |
| `innate` | Tiên Thiên | `LIVE` | 120 | `32/20/24/40/4` | `32/18/22/42/6` | `200 / 100` | 100 | `1400 / 220` | 2 | 2 | 2 | 600 |
| `grandmaster` | Tông Sư | `LIVE` | 200 | `54/34/40/65/7` | `54/30/36/70/10` | `200 / 100` | 150 | `2800 / 360` | 2 | 3 | 3 | 720 |
| `great_grandmaster` | Đại Tông Sư | `LIVE` | 300 | `80/50/60/100/10` | `80/45/55/105/15` | `200 / 100` | 200 | `5000 / 540` | 3 | 4 | 4 | 840 |
| `martial_sovereign` | Võ Tông | `DORMANT` | 350 | `95/58/70/115/12` | `95/52/64/121/18` | `200 / 100` | 220 | `6500 / 720` | 3 | 4 | 5 | 960 |
| `martial_monarch` | Võ Vương | `DORMANT` | 400 | `110/66/80/130/14` | `110/60/74/136/20` | `200 / 100` | 250 | `8200 / 920` | 3 | 4 | 6 | 1080 |

---
## 2. Sáu (`6`) Xuất Thân Khởi Tạo, `12` Diện Mạo Khóa Cứng & Bộ Khởi Đầu `starterKit` (`originsCatalog.ts`)
Nguồn: [originsCatalog.ts](file:///e:/HiepKhachHanh/src/data/character/originsCatalog.ts), [CharacterCreationSystem.ts](file:///e:/HiepKhachHanh/src/core/character/CharacterCreationSystem.ts)
> Mọi Xuất Thân đều khởi đầu với Tâm Pháp Chủ **`co_ban_noi_cong`** (*Cơ Bản Nội Công*, `cbnc_root: 1`), duy nhất **`[1] Auto`** là chiêu cơ bản độc quyền (`3 MP`, `0s` CD) tự tăng cấp miễn phí theo số lượt thi triển trong giao tranh (`0 / 100 / 300 / 900 / 2700` → **`... Cao Cấp`**), `[3] Thân Pháp` & `[Q]` để trống sạch (`slot2/slot4` luôn `null`), và tự động quay ngầm `Ngộ Tính + Phúc Duyên = 10` (`0` UI tung / `0` toast).

| Origin ID | Tên Việt | Lục Căn Cố Định | Thiên Phú Xuất Thân | Diện Mạo Nam / Nữ (`outfit`, `hair`) | Vũ Khí Hậu Thiên | Chiêu `[1]` Cơ Bản (`3 MP`, `Lv 5` → `Cao Cấp`) |
|---|---|---|---|---|---|---|
| `vo_gia` | Võ Gia Tử Đệ | `{"genGu":4,"tiLi":4,"shenFa":2}` | **Gia Truyền Võ Huấn** (+5% Sát thương Ngoại công.) | M: `outfit_ba018` / `hair_ba018`<br>F: `outfit_da001` / `hair_da001` | `chan_vo_co_kiem_t0` (`kiem`) | `skill_basic_kiem_phap` (*Kiếm Pháp Cơ Bản → Cao Cấp*) |
| `thu_sinh` | Thư Hương Môn Đệ | `{"neiLi":5,"jingJue":3,"shenFa":2}` | **Bác Cổ Thông Kim** (+8% tốc độ tích lũy Tâm Đắc Chu Thiên.) | M: `outfit_ba010` / `hair_ba010`<br>F: `outfit_db018` / `hair_db016` | `starter_hidden_flute_t0` (`amluat`, `wp_flute.glb`) | `skill_basic_tieu_phap` (*Tiêu Pháp Cơ Bản → Cao Cấp*) |
| `thuong_gia` | Thương Gia Thế Gia | `{"jingJue":3,"zhiJue":3,"shenFa":2,"neiLi":2}` | **Thông Thương Tứ Hải** (-10% giá Thương Hội NPC, 0% cọc P2P, +150 Bạc.) | M: `outfit_ba020` / `hair_ba007`<br>F: `outfit_da004` / `hair_da004` | `thien_co_kim_bong_t0` (`con`) | `skill_basic_con_phap` (*Côn Pháp Cơ Bản → Cao Cấp*) |
| `y_gia` | Thế Gia Y Dược | `{"zhiJue":4,"jingJue":4,"neiLi":2}` | **Hạnh Lâm Xuân Ấm** (+15% hiệu quả đan dược, +10% EXP Y Thuật.) | M: `outfit_ba001` / `hair_ba001`<br>F: `outfit_db005` / `hair_db005` | `starter_dual_dagger_t0` (`amkhi`, `wp_dagger.glb`) | `skill_basic_am_khi` (*Ám Khí Cơ Bản → Cao Cấp*) |
| `du_hiep` | Giang Hồ Du Hiệp | `{"shenFa":5,"tiLi":3,"zhiJue":2}` | **Phong Trần Khách** (+6% tốc độ di chuyển, +4% né tránh.) | M: `default` / `default`<br>F: `outfit_da011` / `hair_da002` | `iron_dao_t0` (`dao`) | `skill_basic_dao_phap` (*Đao Pháp Cơ Bản → Cao Cấp*) |
| `phat_dao_duyen` | Phật Đạo Hữu Duyên | `{"genGu":4,"neiLi":4,"jingJue":2}` | **Thanh Tịnh Tu Tâm** (+10% Nội phòng hộ thể, -10% hao Tâm Trạng.) | M: `outfit_bb033` / `hair_bb033`<br>F: `default` / `default` | `starter_fist_t0` (`quyen`) | `skill_basic_quyen_phap` (*Quyền Pháp Cơ Bản → Cao Cấp*) |

---
## 3. Thư Viện `41` Quyển DAG `v3.4` (`14` Tâm Pháp Nội Công + `27` Bí Kíp Võ Học · `198` Nút), `31` Thiên Phú Realtime & `33` Võ Học Sống
Nguồn: [portedXinfaDataset.json](file:///e:/HiepKhachHanh/src/data/xinfa/portedXinfaDataset.json) (`3.4.0-xinfa-port`), [xinfaCatalogV3.ts](file:///e:/HiepKhachHanh/src/data/xinfa/xinfaCatalogV3.ts), [v3MartialSkillsCatalog.ts](file:///e:/HiepKhachHanh/src/data/xinfa/v3MartialSkillsCatalog.ts), [v34MartialSkillSpecs.ts](file:///e:/HiepKhachHanh/src/data/xinfa/v34MartialSkillSpecs.ts), [XinfaPassiveRuntimeV34.ts](file:///e:/HiepKhachHanh/src/core/combat/XinfaPassiveRuntimeV34.ts)
> Toàn bộ **`41/41` quyển** có bìa sách Ông Đồ riêng (`/assets/ui/wuxia-ui/xinfa/books/<scrollId>.png`). **Tuyệt đối `0` `EXCHANGE_PIANXIANG` trên Tâm Pháp**, **`0` `heartWeiLi`**, **`0` sect-lock**.

### 3.1. Toàn Bộ `14` Tâm Pháp Nội Công (`manualCategory: 'heart_method'` — Chỉ Lắp `1 Chủ + 1..3 Phụ`, `0` Chiêu Chủ Động)
| # | Scroll ID | Tên Việt (`vi.json`) | Bậc | Nhóm Nguồn | Hệ | Chu Thiên Lv1 | Nút Gốc | Số Nút | Thiên Phú |
|---:|---|---|---:|---|---|---:|---|---:|---:|
| 1 | `co_ban_noi_cong` | Cơ Bản Nội Công | `T1` | Tân Thủ Duy Nhất | `yang` | **+0.45/s** | `cbnc_root` | 9 | 2 |
| 2 | `thieu_lam_thien_tong_van_thu` *(alias: `thieu_lam_la_han_phuc_ma_cong`)* | Thiền Tông Văn Thư | `T2` | Thiếu Lâm | `gang` | **+0.70/s** | `tltt_root` | 6 | 2 |
| 3 | `thieu_lam_kim_chung_trao` | Kim Chung Tráo | `T3` | Thiếu Lâm | `gang` | **+1.00/s** | `tlkc_root` | 6 | 2 |
| 4 | `thieu_lam_cuu_duong_cong` | Thiếu Lâm Cửu Dương | `T4` | Thiếu Lâm | `yang` | **+1.40/s** | `tlcd_root` | 6 | 2 |
| 5 | `thieu_lam_dich_can_kinh` | Dịch Cân Kinh | `T5` | Thiếu Lâm *(`Xuất Gia`)* | `gang` | **+1.80/s** | `tldc_root` | 7 | 3 |
| 6 | `vo_dang_noi_dan_tam_phap` | Thiếu Dương Nội Đan | `T2` | Võ Đang | `rou` | **+0.70/s** | `vdnd_root` | 6 | 2 |
| 7 | `vo_dang_cuu_duong_cong` | Võ Đang Cửu Dương | `T3` | Võ Đang | `yang` | **+1.00/s** | `vdcd_root` | 6 | 2 |
| 8 | `vo_dang_thai_cuc_than_cong` | Thái Cực Thần Công | `T4` | Võ Đang | `rou` | **+1.45/s** | `vdtc_root` | 6 | 2 |
| 9 | `vo_dang_thuan_duong_vo_cuc` | Thuần Dương Vô Cực | `T5` | Võ Đang | `yang` | **+1.80/s** | `vdtd_root` | 7 | 3 |
| 10 | `giang_ho_thai_huyen_than_cong` | Thái Huyền Kinh | `T5` | Giang Hồ | `gang` | **+1.85/s** | `ghth_root` | 7 | 3 |
| 11 | `giang_ho_van_doc_chan_kinh` | Vạn Độc Chân Kinh | `T3` | Giang Hồ | `du` | **+1.00/s** | `ghvd_root` | 6 | 2 |
| 12 | `giang_ho_huyen_am_tam_phap` | Huyền Âm Tâm Pháp | `T3` | Thương Hội (`320` Bạc) | `yin` | **+1.00/s** | `ghha_root` | 6 | 2 |
| 13 | `giang_ho_thien_nhan_quyet` | Thiên Nhận Quyết | `T3` | Thương Hội (`300` Bạc) | `rou` | **+1.00/s** | `ghtn_root` | 6 | 2 |
| 14 | `giang_ho_than_chieu_cong` | Quy Tức · Thần Chiếu Kinh | `T4` | Giang Hồ | `yang` | **+1.40/s** | `ghtc_root` | 6 | 2 |

### 3.2. Toàn Bộ `31` Thiên Phú Tâm Pháp Realtime (`type = 3`, `Max Lv = 1`, `100%` Chủ & Phụ Trừ `3` `MainOnly`)
| # | Scroll ID | Node ID | Passive ID | Tên Việt | Phạm Vi |
|---:|---|---|---|---|---|
| 1 | `co_ban_noi_cong` | `cbnc_psv_co_ban` | `psv_co_ban` | Cố Bản Thổ Nạp | Chủ & Phụ |
| 2 | `co_ban_noi_cong` | `cbnc_psv_boi_nguyen` | `psv_boi_nguyen` | Bồi Nguyên Đạo Dẫn | Chủ & Phụ |
| 3 | `thieu_lam_thien_tong_van_thu` | `tltt_psv_khi_lieu` | `passive_tl_thien_tam_khi_lieu` | Thiền Tâm Khí Liệu | Chủ & Phụ |
| 4 | `thieu_lam_thien_tong_van_thu` | `tltt_psv_dinh_than` | `passive_tl_la_han_dinh_than` | La Hán Định Thân | Chủ & Phụ |
| 5 | `thieu_lam_kim_chung_trao` | `tlkc_psv_hoanh_luyen` | `passive_tl_hoanh_luyen_kim_chung` | Hoành Luyện Kim Chung | Chủ & Phụ |
| 6 | `thieu_lam_kim_chung_trao` | `tlkc_psv_no_muc` | `passive_tl_kim_cang_no_muc` | Kim Cang Nộ Mục | Chủ & Phụ |
| 7 | `thieu_lam_cuu_duong_cong` | `tlcd_psv_thanh_phong` | `passive_tl_thanh_phong_phat_son` | Thanh Phong Phất Sơn | Chủ & Phụ |
| 8 | `thieu_lam_cuu_duong_cong` | `tlcd_psv_lang_gia` | `passive_tl_lang_gia_cuu_duong` | Lăng Già Cửu Dương | Chủ & Phụ |
| 9 | `thieu_lam_dich_can_kinh` | `tldc_psv_tay_tuy` | `passive_tl_dich_can_tay_tuy` | Dịch Cân Tẩy Tủy | Chủ & Phụ |
| 10 | `thieu_lam_dich_can_kinh` | `tldc_psv_ban_nhuoc` | `passive_tl_ban_nhuoc_pha_chuong` | Bàn Nhược Phá Chướng | Chủ & Phụ |
| 11 | `thieu_lam_dich_can_kinh` | `tldc_psv_bat_hoai` | `passive_tl_tay_tuy_bat_hoai` | Tẩy Tủy Bất Hoại | **`MainOnly`** |
| 12 | `vo_dang_noi_dan_tam_phap` | `vdnd_psv_noi_dan` | `passive_vd_noi_dan_dieu_tuc` | Nội Đan Điều Tức | Chủ & Phụ |
| 13 | `vo_dang_noi_dan_tam_phap` | `vdnd_psv_thanh_hu` | `passive_vd_thanh_hu_linh_bo` | Thanh Hư Linh Bộ | Chủ & Phụ |
| 14 | `vo_dang_cuu_duong_cong` | `vdcd_psv_mien_ly` | `passive_vd_mien_ly_tang_cham` | Miên Lý Tàng Châm | Chủ & Phụ |
| 15 | `vo_dang_cuu_duong_cong` | `vdcd_psv_so_duong` | `passive_vd_so_duong_ho_khi` | Sơ Dương Hộ Khí | Chủ & Phụ |
| 16 | `vo_dang_thai_cuc_than_cong` | `vdtc_psv_suc_the` | `passive_vd_thai_cuc_suc_the` | Thái Cực Súc Thế | Chủ & Phụ |
| 17 | `vo_dang_thai_cuc_than_cong` | `vdtc_psv_tinh_cong` | `passive_vd_tinh_cong_hu_thuc` | Tĩnh Công Hư Thực | Chủ & Phụ |
| 18 | `vo_dang_thuan_duong_vo_cuc` | `vdtd_psv_chan_khi` | `passive_vd_thuan_duong_chan_khi` | Thuần Dương Chân Khí | Chủ & Phụ |
| 19 | `vo_dang_thuan_duong_vo_cuc` | `vdtd_psv_tu_tieu` | `passive_vd_tu_tieu_tien_xa` | Tử Tiêu Tiễn Xạ | Chủ & Phụ |
| 20 | `vo_dang_thuan_duong_vo_cuc` | `vdtd_psv_hau_ky` | `passive_vd_hau_ky_vo_cuc` | Hậu Kỳ Vô Cực | **`MainOnly`** |
| 21 | `giang_ho_thai_huyen_than_cong` | `ghth_psv_thap_bo` | `passive_gh_thap_bo_nhat_sat` | Thập Bộ Nhất Sát | Chủ & Phụ |
| 22 | `giang_ho_thai_huyen_than_cong` | `ghth_psv_ngo_cau` | `passive_gh_ngo_cau_suong_tuyet` | Ngô Câu Sương Tuyết | Chủ & Phụ |
| 23 | `giang_ho_thai_huyen_than_cong` | `ghth_psv_bach_thu` | `passive_gh_bach_thu_thai_huyen` | Bạch Thủ Thái Huyền | **`MainOnly`** |
| 24 | `giang_ho_van_doc_chan_kinh` | `ghvd_psv_thuc_cot` | `passive_gh_van_doc_thuc_cot` | Vạn Độc Thực Cốt | Chủ & Phụ |
| 25 | `giang_ho_van_doc_chan_kinh` | `ghvd_psv_bach_doc` | `passive_gh_bach_doc_bat_xam` | Bách Độc Bất Xâm | Chủ & Phụ |
| 26 | `giang_ho_huyen_am_tam_phap` | `ghha_psv_huyen_bang` | `passive_gh_huyen_bang_han_khi` | Huyền Băng Hàn Khí | Chủ & Phụ |
| 27 | `giang_ho_huyen_am_tam_phap` | `ghha_psv_nhiep_khi` | `passive_gh_huyen_am_nhiep_khi` | Huyền Âm Nhiếp Khí | Chủ & Phụ |
| 28 | `giang_ho_thien_nhan_quyet` | `ghtn_psv_lien_phong` | `passive_gh_thien_nhan_lien_phong` | Thiên Nhận Liên Phong | Chủ & Phụ |
| 29 | `giang_ho_thien_nhan_quyet` | `ghtn_psv_tat_phong` | `passive_gh_tat_phong_luu_anh` | Tật Phong Lưu Ảnh | Chủ & Phụ |
| 30 | `giang_ho_than_chieu_cong` | `ghtc_psv_ho_the` | `passive_gh_than_chieu_ho_the` | Thần Chiếu Hộ Thể | Chủ & Phụ |
| 31 | `giang_ho_than_chieu_cong` | `ghtc_psv_quy_tuc` | `passive_gh_quy_tuc_phuc_sinh` | Quy Tức Phục Sinh | Chủ & Phụ |

### 3.3. Toàn Bộ `27` Bí Kíp Võ Học (`manualCategory: 'martial_skill'` — `0` Chu Thiên, `4` Nút/Quyển = `108` Nút) & `2` Chiêu `[Q]` Nội Tại
| # | Scroll ID | Skill ID | Tên Việt | Nguồn | Bậc · Phẩm | Hệ | Ô Lắp | MP Gốc | `[Q]` Nội Tại |
|---:|---|---|---|---|---|---|---|---:|---|
| 1 | `bk_tl_phuc_ma_dao` | `tl_phuc_ma_dao` | Phục Ma Đao Pháp | Thiếu Lâm | `T2 · Võ` | `gang` | `[1] Auto` | 7 | Không |
| 2 | `bk_tl_thien_truc_tuyet_dao` | `tl_thien_truc_tuyet_dao` | Thiên Trúc Tuyệt Đao | Thiếu Lâm | `T3 · Tuyệt` | `yang` | `[1] Auto` | 13 | Không |
| 3 | `bk_tl_tam_gioi_quy_thien` | `tl_tam_gioi_quy_thien` | Tam Giới Quy Thiền | Thiếu Lâm | `T5 · Trấn` | `yang` | `[1] Auto` | 22 | Không |
| 4 | `bk_tl_la_han_quyen` | `la_han_phuc_ho_quyen` | La Hán Phục Hổ Quyền | Thiếu Lâm | `T2 · Võ` | `gang` | `[1] Auto` | 6 | Không |
| 5 | `bk_tl_dai_luc_kim_cang_chuong` | `dai_luc_kim_cang_chuong` | Đại Lực Kim Cang Chưởng | Thiếu Lâm | `T3 · Tuyệt` | `gang` | `[1] Auto` | 14 | Không |
| 6 | `bk_tl_ban_nhuoc_chuong` | `thieu_lam_ban_nhuoc_chuong` | La Hán Bàn Nhược Chưởng | Thiếu Lâm | `T5 · Trấn` | `yang` | `[1] Auto` | 24 | Không |
| 7 | `bk_tl_vi_da_con` | `vi_da_tao_duong` | Vi Đà Tảo Đường Côn | Thiếu Lâm | `T2 · Võ` | `gang` | `[1] Auto` | 7 | Không |
| 8 | `bk_tl_phong_ma_truong` | `phong_ma_toan_truong` | Phong Ma Toàn Trượng | Thiếu Lâm | `T3 · Tuyệt` | `gang` | `[1] Auto` | 14 | Không |
| 9 | `bk_tl_phuc_ma_thap_bat_con` | `thieu_lam_phuc_ma_thap_bat_con` | Phục Ma Thập Bát Côn | Thiếu Lâm | `T5 · Trấn` | `gang` | `[1] Auto` | 23 | Không |
| 10 | `bk_tl_nhat_vi_do_giang` | `tl_nhat_vi_do_giang` | Nhất Vĩ Độ Giang | Thiếu Lâm | `T3 · Thân` | `gang` | `[Space] Thân` | 14 | Không |
| 11 | `bk_vd_than_mon_thap_tam_kiem` | `than_mon_thap_tam_kiem` | Thần Môn Thập Tam Kiếm | Võ Đang | `T2 · Võ` | `rou` | `[1] Auto` | 7 | Không |
| 12 | `bk_vd_chan_vo_that_tiet_kiem` | `vd_chan_vo_that_tiet_kiem` | Chân Võ Thất Tiệt Kiếm | Võ Đang | `T4 · Tuyệt` | `yang` | `[1] Auto` | 14 | Không |
| 13 | `bk_vd_thai_cuc_kiem` | `vo_dang_thai_cuc_kiem` | Thái Cực Kiếm Pháp | Võ Đang | `T5 · Trấn` | `rou` | `[1] Auto` | 22 | **Có (`[Q]` Nội Tại)** |
| 14 | `bk_vd_mien_chuong` | `vo_dang_mien_chuong` | Võ Đang Miên Chưởng | Võ Đang | `T2 · Võ` | `rou` | `[1] Auto` | 6 | Không |
| 15 | `bk_vd_bat_quai_du_than_chuong` | `vd_bat_quai_du_than_chuong` | Bát Quái Du Thân Chưởng | Võ Đang | `T3 · Tuyệt` | `yang` | `[1] Auto` | 13 | Không |
| 16 | `bk_vd_thai_cuc_quyen` | `vo_dang_thai_cuc_quyen` | Thái Cực Quyền | Võ Đang | `T5 · Trấn` | `rou` | `[1] Auto` | 21 | **Có (`[Q]` Nội Tại)** |
| 17 | `bk_vd_the_van_tung` | `the_van_dap_khong` | Thê Vân Tung | Võ Đang | `T3 · Thân` (`2` lần) | `rou` | `[Space] Thân` | 11 | Không |
| 18 | `giang_ho_ngu_phong_kiem_quyet` | `skill_gh_ngu_phong_kiem_quyet` | Ngự Phong Kiếm Quyết | Thương Hội (`280` Bạc) | `T2 · Võ` | `rou` | `[1] Auto` | 7 | Không |
| 19 | `giang_ho_cuong_phong_dao_phap` | `skill_gh_cuong_phong_dao_phap` | Cuồng Phong Đao Pháp | Thương Hội (`320` Bạc) | `T2 · Võ` | `gang` | `[1] Auto` | 8 | Không |
| 20 | `giang_ho_huyen_am_tieu_phap` | `skill_gh_huyen_am_tieu_phap` | Huyền Âm Tiêu Pháp | Thương Hội (`320` Bạc) | `T2 · Võ` | `yin` | `[1] Auto` | 7 | Không |
| 21 | `giang_ho_truy_hon_doc_tieu` | `skill_gh_truy_hon_doc_tieu` | Truy Hồn Độc Tiêu | Thương Hội (`280` Bạc) | `T2 · Võ` | `du` | `[1] Auto` | 7 | Không |
| 22 | `giang_ho_kim_nhan_cong` | `skill_gh_kim_nhan_cong` | Kim Nhạn Công | Thương Hội (`240` Bạc) | `T2 · Thân` | `rou` | `[Space] Thân` | 10 | Không |
| 23 | `giang_ho_man_thien_hoa_vu` | `skill_gh_man_thien_hoa_vu` | Mãn Thiên Hoa Vũ | **Bí Cảnh / `RQ-LEG-02`** | `T3 · Tuyệt` | `du` | `[1] Auto` | 13 | Không |
| 24 | `giang_ho_bao_vu_le_hoa_cham` | `skill_gh_bao_vu_le_hoa_cham` | Bạo Vũ Lê Hoa Châm | **Bí Cảnh / `RQ-LEG-04`** | `T5 · Trấn` | `du` | `[1] Auto` | 22 | Không |
| 25 | `giang_ho_that_luat_doan_hon_tieu` | `skill_gh_that_luat_doan_hon_tieu` | Thất Luật Đoạn Hồn Tiêu | **Bí Cảnh / `RQ-LEG-03`** | `T3 · Tuyệt` | `yin` | `[1] Auto` | 13 | Không |
| 26 | `giang_ho_bich_hai_trieu_sinh_khuc` | `skill_gh_bich_hai_trieu_sinh_khuc` | Bích Hải Triều Sinh Khúc | **Bí Cảnh / `RQ-LEG-05`** | `T5 · Trấn` | `yin` | `[1] Auto` | 23 | Không |
| 27 | `giang_ho_lang_ba_vi_bo` | `skill_gh_lang_ba_vi_bo` | Lăng Ba Vi Bộ | **Bí Cảnh / `RQ-LEG-01`** | `T5 · Trấn` (`3` lần) | `rou` | `[Space] Thân` | 9 | Không |

> **`[Q]` Phản Kích Nội Tại (`v3.4`):** Chỉ tự động mở khóa khi `[1] Auto` trang bị **`vo_dang_thai_cuc_kiem`** (*Thái Cực Kiếm Pháp* — Kiếm) hoặc **`vo_dang_thai_cuc_quyen`** (*Thái Cực Quyền* — Quyền); ẩn hoàn toàn với 31 chiêu còn lại (`0` Basic Guard).

---
## 4. Hệ Quái `EnemyStatsV3` (17 Mẫu, 36 Bãi / 55 Cá Thể), 6 Hào Quang JX1 Live, 7 Bí Cảnh 3D & 5 Đại Boss
Nguồn: [EnemyStatsV3.ts](file:///e:/HiepKhachHanh/src/core/combat/EnemyStatsV3.ts), [EnemySkillAndPhaseAi.ts](file:///e:/HiepKhachHanh/src/core/world-combat/EnemySkillAndPhaseAi.ts), [wave1Mobs.ts](file:///e:/HiepKhachHanh/src/data/enemies/wave1Mobs.ts), [wave6WildernessSpawns.ts](file:///e:/HiepKhachHanh/src/data/enemies/wave6WildernessSpawns.ts), [DungeonArenaRuntime.ts](file:///e:/HiepKhachHanh/src/core/dungeon/DungeonArenaRuntime.ts)

### 4.1. Toàn Bộ 17 Mẫu Quái (`WAVE1_ENEMY_TEMPLATES` — `0` Pack `npc_*`, `0` Trang Bị Thành Phẩm)
| # | Template ID | Tên Hiển Thị | Cảnh Giới | Kiểu Đánh | Vai Trò | Hào Quang JX1 | GLB Pack | Võ Học (`combatExp`) |
|---:|---|---|---|---|---|---|---|---:|
| 1 | `son_tac_bc003` | Sơn Tặc Lục Lâm | `postnatal` | `melee` | `melee_bruiser` | — | `mob_son_tac_bc003` | 30 |
| 2 | `moc_nhan_za001` | Mộc Nhân Thử Chiêu | `postnatal` | `melee` | `training_dummy` | — | `mob_moc_nhan_za001` | 0 |
| 3 | `boss_tam_ma_tong_su` | Tâm Ma Tông Sư | `great_grandmaster` | `melee` | `world_boss` | `cuong_bao`, `phan_chan` | `boss_tam_ma_tong_su` | 1200 |
| 4 | `dao_khach_giang_ho` | Đao Khách Lục Lâm | `innate` | `melee` | `melee_bruiser` | — | `mob_son_tac_bc003` | 72 |
| 5 | `thuong_khach_quan_dao` | Thương Khách Quan Đạo | `innate` | `melee` | `spear_vanguard` | — | `vo_mon_nam_ba026` | 82 |
| 6 | `vo_tac_son_lam` | Võ Tặc Sơn Lâm | `postnatal` | `melee` | `melee_bruiser` | — | `vo_mon_nam_ba026` | 34 |
| 7 | `cung_thu_luc_lam` | Cung Thủ Lục Lâm | `postnatal` | `ranged` | `ranged_archer` | — | `vo_mon_nu_dd001` | 34 |
| 8 | `am_khi_thu_giang_ho` | Ám Khí Thủ Hắc Đạo | `innate` | `ranged` | `ranged_archer` | — | `vo_mon_nu_dd001` | 80 |
| 9 | `doc_su_mieu_cuong` | Độc Sư Miêu Cương | `grandmaster` | `ranged` | `poison_adept` | — | `vo_mon_nu_dd001` | 165 |
| 10 | `tinh_anh_thiet_huyet` | Tinh Anh · Thiết Huyết Đao Thủ | `innate` | `melee` | `elite_champion` | `thiet_huyet`, `phan_chan` | `mob_son_tac_bc003` | 180 |
| 11 | `tinh_anh_tat_phong` | Tinh Anh · Tật Phong Sát Thủ | `innate` | `ranged` | `elite_champion` | `tat_phong`, `cuong_bao` | `vo_mon_nu_dd001` | 190 |
| 12 | `tinh_anh_doc_vu` | Tinh Anh · Độc Vụ Trưởng Lão | `great_grandmaster` | `ranged` | `elite_champion` | `doc_vu`, `ho_khang` | `vo_mon_nam_ba026` | 680 |
| 13 | `boss_gold_metal` | Kim Mao Sư Vương | `innate` | `melee` | `world_boss` | `phan_chan`, `thiet_huyet` | `boss_tam_ma_tong_su` | 760 |
| 14 | `boss_gold_wood` | Độc Long Miêu Cương | `great_grandmaster` | `ranged` | `world_boss` | `doc_vu`, `ho_khang` | `boss_tam_ma_tong_su` | 2800 |
| 15 | `boss_gold_water` | Bích Ba Giao Chủ | `grandmaster` | `ranged` | `world_boss` | `tat_phong`, `ho_khang` | `boss_tam_ma_tong_su` | 1600 |
| 16 | `boss_gold_fire` | Xích Diễm Pháp Vương | `grandmaster` | `melee` | `world_boss` | `cuong_bao`, `phan_chan` | `boss_tam_ma_tong_su` | 1650 |
| 17 | `boss_gold_earth` | Sơn Nhạc Kim Cang | `great_grandmaster` | `melee` | `world_boss` | `thiet_huyet`, `ho_khang` | `boss_tam_ma_tong_su` | 3000 |

### 4.2. Phân Bố Vùng An Toàn (`safeZoneBounds.ts`) & `36` Bãi Quái (`55` Cá Thể) Trên 12 Bản Đồ
| # | Zone ID | Tên Việt | Chế Độ `safeZoneBounds` | Số Bãi Quái | Tổng Cá Thể | Số NPC | Cổng / Thuyền |
|---:|---|---|---|---:|---:|---:|---|
| 1 | `zone_starter_courtyard` | Thanh Phong Thôn | `mixed` | 6 | 9 | 6 | `town_gia_hung` |
| 2 | `town_gia_hung` | Gia Hưng Trấn | `always_safe` | 0 | 0 | 9 | `zone_starter_courtyard`, `road_so_cap_giang_nam` |
| 3 | `road_so_cap_giang_nam` | Quan Đạo Sơ Cấp | `always_unsafe` | 5 | 8 | 0 | `town_gia_hung`, `sect_tung_son_thieu_lam`, `sect_vo_dang`, `sect_cai_bang`, `town_lac_duong` |
| 4 | `sect_tung_son_thieu_lam` | Chùa Thiếu Lâm Tự | `mixed` | 4 | 6 | 5 | `road_so_cap_giang_nam` |
| 5 | `sect_vo_dang` | Võ Đang Phái | `mixed` | 4 | 6 | 4 | `road_so_cap_giang_nam` |
| 6 | `sect_cai_bang` | Cái Bang Tổng Đà | `mixed` | 3 | 5 | 5 | `road_so_cap_giang_nam` |
| 7 | `town_lac_duong` | Lạc Dương Thành | `always_safe` | 0 | 0 | 10 | `road_so_cap_giang_nam`, `road_hiem_dia_tay_nam` |
| 8 | `road_hiem_dia_tay_nam` | Quan Đạo Hiểm Địa Tây Nam | `always_unsafe` | 6 | 9 | 3 | `town_lac_duong`, `sect_dao_hoa_dao`, `town_hac_thuy` |
| 9 | `sect_dao_hoa_dao` | Đào Hoa Đảo | `mixed` | 4 | 6 | 4 | `road_hiem_dia_tay_nam` |
| 10 | `town_hac_thuy` | Hắc Thủy Biên Trấn | `always_safe` | 0 | 0 | 9 | `road_hiem_dia_tay_nam`, `sect_ngu_doc` |
| 11 | `sect_ngu_doc` | Ngũ Độc Giáo | `mixed` | 4 | 6 | 4 | `town_hac_thuy` |
| 12 | `tieu_vien_gia_vien` | Du Tiên Đảo | `always_safe` | 0 | 0 | 0 | Bến Thuyền |

### 4.3. Bảy (`7`) Đấu Trường Bí Cảnh 3D (`DUNGEON_ARENA_BLUEPRINTS` — Bỏ 1-Click) & Năm (`5`) Đại Boss Hoàng Kim `[Chỉ Đường]`
| Dungeon ID | Tên Việt | Hệ | Đợt 1 Tinh Anh | Đợt 2 Tinh Anh | Boss Pha 2 (`<50%` HP) | Tỉ Lệ Rơi Bí Kíp Tán Tu |
|---|---|---|---:|---:|---:|---:|
| `dungeon_tang_kinh_cac` | Bí Cảnh Tàng Kinh Các | `metal` | 3 | 4 | `×1.25` | 0% |
| `dungeon_huyet_tri_luyen_cot` | Huyết Trì Luyện Cốt | `fire` | 3 | 4 | `×1.3` | 0% |
| `dungeon_co_lo_ren` | Cổ Lò Rèn Trung Nguyên | `metal` | 4 | 4 | `×1.3` | 25% |
| `dungeon_duoc_vuong_coc` | Dược Vương Cốc | `wood` | 4 | 4 | `×1.3` | 25% |
| `dungeon_tu_bao_son_trang` | Tụ Bảo Sơn Trang | `water` | 4 | 5 | `×1.35` | 35% |
| `dungeon_vo_lam_loi_dai_tuan` | Võ Lâm Lôi Đài Tuần | `earth` | 4 | 5 | `×1.35` | 35% |
| `dungeon_tu_tuong_dai_boss` | Tứ Tượng Đại Boss | `fire` | 5 | 5 | `×1.4` | 35% |

| Boss ID | Tên Việt | Bản Đồ Thế Giới (`zoneId`) | Tọa Độ `[Chỉ Đường]` (`[F]`) | Spawn ID |
|---|---|---|---|---|
| `boss_gold_metal` | Kim Mao Sư Vương (Hoàng Kim · Cương) | `sect_tung_son_thieu_lam` | `(960, 240)` | `spawn_world_boss_gold_metal` |
| `boss_gold_wood` | Độc Long Miêu Cương (Hoàng Kim · Độc) | `sect_ngu_doc` | `(960, 480)` | `spawn_world_boss_gold_wood` |
| `boss_gold_water` | Bích Ba Giao Chủ (Hoàng Kim · Âm) | `sect_dao_hoa_dao` | `(3180, 480)` | `spawn_world_boss_gold_water` |
| `boss_gold_fire` | Xích Diễm Pháp Vương (Hoàng Kim · Dương) | `road_hiem_dia_tay_nam` | `(3600, 1680)` | `spawn_world_boss_gold_fire` |
| `boss_gold_earth` | Sơn Nhạc Kim Cang (Hoàng Kim · Nhu) | `sect_vo_dang` | `(3060, 180)` | `spawn_world_boss_gold_earth` |

---
## 5. Hai (`2`) Trận Pháp Xuất Sư 3D, Ba (`3`) Tuyến `Hộ Tiêu PvE` 3D & Minigame `Cầm Đài` / `Kỳ Bàn`
Nguồn: [SectExitTrialRuntime.ts](file:///e:/HiepKhachHanh/src/core/sect/SectExitTrialRuntime.ts), [ConvoyEscortRuntime.ts](file:///e:/HiepKhachHanh/src/core/convoy/ConvoyEscortRuntime.ts), [CamDaiRhythmEngine.ts](file:///e:/HiepKhachHanh/src/core/homestead/CamDaiRhythmEngine.ts), [KyBanGomokuEngine.ts](file:///e:/HiepKhachHanh/src/core/homestead/KyBanGomokuEngine.ts)

### 5.1. Hai (`2`) Trận Pháp Xuất Sư 3D (`SECT_EXIT_FORMATIONS` — Rule A13 Pure)
| Formation ID | Tên Việt | Đấu Trường (`zoneId`) | Đợt × Địch | Chia Sát Thương (`applySharedGroupDamage`) | Phản Chấn | GLB Pack |
|---|---|---|---|---|---:|---|
| `thap_bat_dong_nhan` | Thập Bát Đồng Nhân Trận | `sect_tung_son_thieu_lam` | `3 × 6` (18) | Không | 25% | `mob_moc_nhan_za001` |
| `chan_vo_that_tiet` | Chân Võ Thất Tiệt Trận | `sect_vo_dang` | `1 × 7` (7) | **Có (`1/7` đồng bộ)** | 10% | `boss_tam_ma_tong_su` |

### 5.2. Ba (`3`) Tuyến `Hộ Tiêu PvE` 3D (`CONVOY_ESCORT_ROUTES` — `0` Mất Cọc Khi Vỡ Xe)
| Route ID | Tên Việt | Cảnh Giới YC | Lộ Trình | Phí Hoạt Lực | Thưởng Gốc Bạc | HP Xe Tiêu | Phục Kích |
|---|---|---|---|---:|---:|---:|---|
| `convoy_tier_normal` | Thường Tiêu Giang Nam | `postnatal` | `town_gia_hung` → `road_so_cap_giang_nam` → `town_lac_duong` | 30 HL | 180 Bạc | 1200 | `2` đợt × `2` Sơn Tặc |
| `convoy_tier_precious` | Trân Bảo Tiêu Trung Nguyên | `innate` | `town_gia_hung` → `road_so_cap_giang_nam` → `town_lac_duong` | 50 HL | 360 Bạc | 1800 | `3` đợt × `3` Sơn Tặc |
| `convoy_tier_secret_ledger` | Mật Sổ Tiêu Hiểm Địa | `grandmaster` | `town_lac_duong` → `road_hiem_dia_tay_nam` → `town_hac_thuy` | 70 HL | 620 Bạc | 2600 | `3` đợt × `3` Sơn Tặc |

### 5.3. Năm (`5`) Bản Nhạc Minigame `Cầm Đài · Nhã Vận Cổ Cầm` 6 Làn (`S · D · F | J · K · L`) & `Kỳ Bàn` 15×15 Caro
| Track ID | Tên Bản Nhạc | BPM | Độ Khó | Số Nốt | Thời Lượng | Phần Thưởng Kẹp (`SixArtsHomesteadModule.ts`) |
|---|---|---:|---:|---:|---:|---|
| `bgm001` | Bình Sa Lạc Nhạn | 100 | 1/3 | 71 | 25.2s | `60..90` EXP `cam_nghe` · `14..24` Tâm Trạng · `+1 amluat` · Mở BGM |
| `bgm002` | Tiếu Ngạo Thanh Phong | 112 | 2/3 | 78 | 25.0s | `60..90` EXP `cam_nghe` · `14..24` Tâm Trạng · `+1 amluat` · Mở BGM |
| `bgm004` | Bích Thủy Tùng Đào | 116 | 2/3 | 78 | 25.0s | `60..90` EXP `cam_nghe` · `14..24` Tâm Trạng · `+1 amluat` · Mở BGM |
| `bgm007` | Dạ Vũ Độc Chước | 104 | 3/3 | 71 | 25.6s | `60..90` EXP `cam_nghe` · `14..24` Tâm Trạng · `+1 amluat` · Mở BGM |
| `bgm012` | Giang Hồ Tàn Ảnh | 124 | 3/3 | 88 | 26.3s | `60..90` EXP `cam_nghe` · `14..24` Tâm Trạng · `+1 amluat` · Mở BGM |

> **`Kỳ Bàn` (`KyBanGomokuEngine.ts`):** Bàn **`15×15`** (`225` ô, `5` điểm sao), đấu AI; thua/nhận thua giữ sàn **`60` EXP `ky_nghe` / `14` Tâm Trạng**, hòa **`72 / 18`**, thắng **`90 / 22`**, luôn `+1 amkhi` + `wuXingRoll01` (`+0..2` Ngộ Tính), hồi chiêu `8h` / `15 Hoạt Lực`.

---
## 6. Khung NPC 5-Port (6 Hồ Sơ Chuẩn + 23 Quà Tặng) & Chương 0 `"Sơ Nhập Giang Hồ"` (6 Bước)
Nguồn: [npcDialogueRegistry.ts](file:///e:/HiepKhachHanh/src/data/npcs/npcDialogueRegistry.ts), [NpcInteractionEngine.ts](file:///e:/HiepKhachHanh/src/core/npc/NpcInteractionEngine.ts), [wuxiaStoryQuests.ts](file:///e:/HiepKhachHanh/src/data/quests/wuxiaStoryQuests.ts), [PrologueGuideSystem.ts](file:///e:/HiepKhachHanh/src/core/quest/PrologueGuideSystem.ts)

### 6.1. Sáu (`6`) Hồ Sơ NPC 5-Port Chuẩn (`NPC_DIALOGUE_PROFILES`, kèm Fallback cho toàn bộ 59 NPC — Truyền Thụ Thuần Sách DAG)
| NPC ID | Tên Việt | Cảnh Giới | Dịch Vụ (`Port 5`) | Quà Ưa Thích (`+18`) | Tỷ Thí `1-HP` (`Port 3`) | Truyền Thụ (`Port 4`) |
|---|---|---|---|---|---|---|
| `npc_gia_hung_merchant` | Chủ Tiệm Thương Hội | `postnatal` | `merchant` | `silk`, `wines` | Không | `giang_ho_huyen_am_tieu_phap` (`{"minAffinity":40}`) |
| `npc_master_metal` | Thợ Rèn Lục Tượng (Kim) | `innate` | `forge` | `forging_ores`, `wines` | Có | `giang_ho_cuong_phong_dao_phap` (`{"minAffinity":30,"requiredPrologueStep":"PROLOGUE_04"}`) |
| `npc_ma_phu` | Mã Phu Thành Trấn | `postnatal` | `mount_merchant` | `herbs`, `wines` | Không | — |
| `npc_lac_duong_escort` | Tổng Tiêu Đầu Long Môn | `innate` | `escort_agency` | `wines`, `fish` | Có | `giang_ho_ngu_phong_kiem_quyet` (`{"minAffinity":50}`) |
| `npc_tram_dich` | Quản Sự Trạm Dịch | `postnatal` | `relay_station` | `fish`, `herbs` | Không | — |
| `npc_gia_hung_thieu_lam_envoy` | Cao Tăng Sứ Giả Thiếu Lâm | `grandmaster` | `sect_gate` | `herbs`, `silk` | Có | `thieu_lam_thien_tong_van_thu` (`{"minAffinity":20}`); `vo_dang_noi_dan_tam_phap` (`{"minAffinity":60,"minRealm":"innate"}`) |

### 6.2. Sáu (`6`) Mốc Chương 0 `"Sơ Nhập Giang Hồ"` (`PROLOGUE_MILESTONES` — `PROLOGUE_LOCKS_EXPLORATION = false`)
| # | Step ID | Tên Mốc | Điều Kiện (`objectiveKind`) | Đích `[F]` | Phần Thưởng Idempotent |
|---:|---|---|---|---|---|
| 1 | `PROLOGUE_01` | Khởi Hành Từ Du Tiên Đảo | `equip_main_xinfa` | `tieu_vien_gia_vien` | `{"silver":80,"insightCurrent":60,"materials":{"seed_cam_thao":3}}` |
| 2 | `PROLOGUE_02` | Thử Tay Gia Viên | `homestead_activity` | `tieu_vien_gia_vien` | `{"silver":90,"insightCurrent":70,"materials":{"seed_duong_quy":2,"seed_tam_that":2}}` |
| 3 | `PROLOGUE_03` | Xuất Đảo Ra Giang Hồ | `visit_gia_hung` | `town_gia_hung` | `{"silver":120,"insightCurrent":80,"combatExp":60}` |
| 4 | `PROLOGUE_04` | Sơ Chiến Lục Lâm | `first_combat_victory` | `zone_starter_courtyard` | `{"silver":110,"combatExp":140,"insightCurrent":80}` |
| 5 | `PROLOGUE_05` | Lĩnh Ngộ Huyệt Đạo | `unlock_xinfa_node` | `heart_methods` | `{"silver":140,"insightCurrent":120,"combatExp":100}` |
| 6 | `PROLOGUE_06` | Chí Hướng Giang Hồ | `choose_jianghu_path` | `sect_tung_son_thieu_lam` | `{"silver":200,"insightCurrent":160,"combatExp":160,"materials":{"seed_phuc_linh":2}}` |

---
## 7. Thương Hội (`29` Món Gồm `7` Quyển Giang Hồ), `5` Môn Phái, Kinh Tế & Hạ Tầng (`20` Slices · `5` SQL)
Nguồn: [starterMerchantCatalog.ts](file:///e:/HiepKhachHanh/src/data/shops/starterMerchantCatalog.ts), [defaultSectRegistry.ts](file:///e:/HiepKhachHanh/src/core/sect/defaultSectRegistry.ts), [SupabaseConsignmentService.ts](file:///e:/HiepKhachHanh/src/services/supabase/SupabaseConsignmentService.ts)

### 7.1. Bảy (`7`) Quyển Giang Hồ Hậu Thiên Tại Thương Hội (`STARTER_MERCHANT_SCROLL_MANUALS`, Tab `'manuals'` — Chỉ Bán `Võ`-Tier)
| Entry ID | Tên Việt | Scroll ID Mở Khóa | Phân Loại (`v3.4`) | Bìa Sách Ông Đồ | Giá Niêm Yết |
|---|---|---|---|---|---:|
| `shop_scroll_giang_ho_ngu_phong_kiem_quyet` | Ngự Phong Kiếm Quyết | `giang_ho_ngu_phong_kiem_quyet` | Bí Kíp (`Võ`) | `/assets/ui/wuxia-ui/xinfa/books/giang_ho_ngu_phong_kiem_quyet.png` | **280 Bạc** |
| `shop_scroll_giang_ho_cuong_phong_dao_phap` | Cuồng Phong Đao Pháp | `giang_ho_cuong_phong_dao_phap` | Bí Kíp (`Võ`) | `/assets/ui/wuxia-ui/xinfa/books/giang_ho_cuong_phong_dao_phap.png` | **320 Bạc** |
| `shop_scroll_giang_ho_huyen_am_tieu_phap` | Huyền Âm Tiêu Pháp | `giang_ho_huyen_am_tieu_phap` | Bí Kíp (`Võ`) | `/assets/ui/wuxia-ui/xinfa/books/giang_ho_huyen_am_tieu_phap.png` | **320 Bạc** |
| `shop_scroll_giang_ho_truy_hon_doc_tieu` | Truy Hồn Độc Tiêu | `giang_ho_truy_hon_doc_tieu` | Bí Kíp (`Võ`) | `/assets/ui/wuxia-ui/xinfa/books/giang_ho_truy_hon_doc_tieu.png` | **280 Bạc** |
| `shop_scroll_giang_ho_kim_nhan_cong` | Kim Nhạn Công | `giang_ho_kim_nhan_cong` | Bí Kíp (`Võ · Thân`) | `/assets/ui/wuxia-ui/xinfa/books/giang_ho_kim_nhan_cong.png` | **240 Bạc** |
| `shop_scroll_giang_ho_huyen_am_tam_phap` | Huyền Âm Tâm Pháp | `giang_ho_huyen_am_tam_phap` | Tâm Pháp (`T3` Âm) | `/assets/ui/wuxia-ui/xinfa/books/giang_ho_huyen_am_tam_phap.png` | **320 Bạc** |
| `shop_scroll_giang_ho_thien_nhan_quyet` | Thiên Nhận Quyết | `giang_ho_thien_nhan_quyet` | Tâm Pháp (`T3` Nhu) | `/assets/ui/wuxia-ui/xinfa/books/giang_ho_thien_nhan_quyet.png` | **300 Bạc** |

### 7.2. Ngũ Đại Môn Phái (`defaultSectRegistry.ts` — Rule A13: `2` Live, `3` Khóa `"Chưa Mở"`)
| Sect ID | Tên Việt | Trạng Thái (`v3.4`) | Tàng Kinh Các | Sơn Môn | Phẩm Cấp | Trận Pháp Xuất Sư 3D |
|---|---|---|---|---|---:|---|
| `thieu_lam` | Thiếu Lâm Tự | **`LIVE (End-to-End)`** | **`14` quyển** (`4` Nội Công + `10` Võ Học) | `sect_tung_son_thieu_lam` | 8 | `thap_bat_dong_nhan` (3×6, 25% phản) |
| `vo_dang` | Võ Đang Phái | **`LIVE (End-to-End)`** | **`11` quyển** (`4` Nội Công + `7` Võ Học) | `sect_vo_dang` | 4 | `chan_vo_that_tiet` (7 chia `1/7`, 10% phản) |
| `ngu_doc` | Ngũ Độc Giáo | **`LOCKED ("Chưa Mở")`** | Khóa | `sect_ngu_doc` | 4 | Chờ mở phái |
| `dao_hoa_dao` | Đào Hoa Đảo | **`LOCKED ("Chưa Mở")`** | Khóa | `sect_dao_hoa_dao` | 4 | Chờ mở phái |
| `cai_bang` | Cái Bang | **`LOCKED ("Chưa Mở")`** | Khóa | `sect_cai_bang` | 8 | Chờ mở phái |

### 7.3. Hạ Tầng Save (`20` Slices), Supabase (`5` File SQL), Âm Thanh (`38/72` WAV), VFX & Song Ngữ (`5,280` Lá)
> **Mô-đun VFX, Ấn & UI Wave 37–41 (`0` phụ thuộc Tu Tiên):**
> - **Wave 41 (`v3.4`) 1:1 3D World-Meter Combat, Compact `@46` Specs & Selective Bloom:** [worldCombatMeters.ts](file:///e:/HiepKhachHanh/src/core/world-combat/spatial/worldCombatMeters.ts) (`46 px/m`, `0.62` Z-foreshorten trên `12` bản đồ), [ws3dVfxScalePolicy.ts](file:///e:/HiepKhachHanh/src/game/ws3d/ws3dVfxScalePolicy.ts) (trần đường kính `1.8m/2.6m/2.8m/4.0m/4.5m`), [v34SkillSpecTypes.ts](file:///e:/HiepKhachHanh/src/data/xinfa/v34SkillSpecTypes.ts) (`V34EveryNthCastClimaxSpec`, `meleeContactStandoffM: 2.08m`, mặc định `hdrIntensity: 0.95`), [v34ThieuLamSkillSpecs.ts](file:///e:/HiepKhachHanh/src/data/xinfa/v34ThieuLamSkillSpecs.ts), [v34VoDangSkillSpecs.ts](file:///e:/HiepKhachHanh/src/data/xinfa/v34VoDangSkillSpecs.ts), [v34MartialSkillSpecs.ts](file:///e:/HiepKhachHanh/src/data/xinfa/v34MartialSkillSpecs.ts), [v3MartialSkillsCatalog.ts](file:///e:/HiepKhachHanh/src/data/xinfa/v3MartialSkillsCatalog.ts).
> - **Wave 40 (`v3.4`) Full 33 Skills & `[Space]` Thân Pháp:** [v34SkillSpecTypes.ts](file:///e:/HiepKhachHanh/src/data/xinfa/v34SkillSpecTypes.ts), [v34ThieuLamSkillSpecs.ts](file:///e:/HiepKhachHanh/src/data/xinfa/v34ThieuLamSkillSpecs.ts), [v34VoDangSkillSpecs.ts](file:///e:/HiepKhachHanh/src/data/xinfa/v34VoDangSkillSpecs.ts), [v34MartialSkillSpecs.ts](file:///e:/HiepKhachHanh/src/data/xinfa/v34MartialSkillSpecs.ts), [WorldMartialSkillEffectsV34.ts](file:///e:/HiepKhachHanh/src/core/world-combat/WorldMartialSkillEffectsV34.ts), [ws3dInputBindings.ts](file:///e:/HiepKhachHanh/src/game/ws3d/ws3dInputBindings.ts) (`[Space]` Thân Pháp), [SkillBarHud.vue](file:///e:/HiepKhachHanh/src/components/world/SkillBarHud.vue) (`.agile-charge-pill` `2/2` · `3/3`), [ws3dVfxAssetBank.ts](file:///e:/HiepKhachHanh/src/game/ws3d/ws3dVfxAssetBank.ts) + [ws3dVfxPools.ts](file:///e:/HiepKhachHanh/src/game/ws3d/ws3dVfxPools.ts) + [ws3dVfxLayer.ts](file:///e:/HiepKhachHanh/src/game/ws3d/ws3dVfxLayer.ts) (`customMeshId` + `secondaryTextureSlot`, `< 7.8 MB`), `41/41` bìa sách Ông Đồ, [MartialSkillsAndAgileV34.test.ts](file:///e:/HiepKhachHanh/src/core/world-combat/MartialSkillsAndAgileV34.test.ts).
> - **Wave 39 (`v3.4`) Overhaul:** [XinfaPassiveRuntimeTypesV34.ts](file:///e:/HiepKhachHanh/src/core/combat/XinfaPassiveRuntimeTypesV34.ts), [XinfaPassiveRuntimeV34.ts](file:///e:/HiepKhachHanh/src/core/combat/XinfaPassiveRuntimeV34.ts), [WorldXinfaPassiveHelper.ts](file:///e:/HiepKhachHanh/src/core/world-combat/WorldXinfaPassiveHelper.ts), [EntityVitalsSystem.ts](file:///e:/HiepKhachHanh/src/core/combat/EntityVitalsSystem.ts) (`surviveLethalHit`), `tag-tran.png` v5 (`WUXIA_SEAL_ASSET_VERSION = '5'`), `CharacterDetailColumn.vue`, `resolveV3SkillIconName`.
> - **Wave 38 UX, Seals & Purge:** [generate_tieu_weapon_seal.py](file:///e:/HiepKhachHanh/scripts/ui/generate_tieu_weapon_seal.py) (`cam-nghe-seal.png` + `weapon-amluat{,-active,-dim}.png` v4), [WuxiaHelpButton.vue](file:///e:/HiepKhachHanh/src/components/common/WuxiaHelpButton.vue) + [panelHelpTooltips.ts](file:///e:/HiepKhachHanh/src/ui/panelHelpTooltips.ts) (`32` hướng dẫn `?`), xóa sạch `[Shift]` Dash & `heartWeiLi`.
> - **Wave 37 Shader & VFX:** [.agents/skills/ws3d-vfx-shader-craft/SKILL.md](file:///e:/HiepKhachHanh/.agents/skills/ws3d-vfx-shader-craft/SKILL.md), 1-mesh `WS3D_KimTuyenThread`, `ws3dPlayerDissolve` + `ws3dTravelRespawnVfx`, `WorldZoneTransitionCurtain` (`burn` + `cloud-blossom`), `WorldPlayerDefeatDock` + `CombatDefeatReportCard`.
> - **Song ngữ (`vi.json` / `en.json`):** **`5,280 / 5,280`** lá đối xứng `100%` (`0` `|`, `0` từ Tu Tiên).

| File Migration SQL | Bảng Tạo Mới | RPC / Functions |
|---|---|---|
| `supabase/migrations/202611220001_wuxia_save_v1_consignment_gacha_bounty.sql` | `character_saves`, `consignment_listings`, `outfit_gacha_pulls`, `wanted_bounty_ledger` | `_check_save_payload`, `checkpoint_character_save_cas`, `purchase_consignment_listing`, `record_outfit_gacha_pull`, `settle_wanted_capture_level_a` |
| `supabase/migrations/202611280001_wuxia_save_v3_wallets_wwm.sql` | `character_saves_v3`, `save_mutation_receipts_v3`, `player_wallets`, `consignment_listings_v3`, `market_mail_claims`, `world_signposts`, `ghost_snapshots`, `homestead_snapshots`, `outfit_gacha_pulls_v3` | `checkpoint_character_save_v3`, `mutate_player_wallet_v3`, `create_consignment_listing_v3`, `claim_market_mail_v3`, `create_or_report_signpost_v3`, `publish_ghost_snapshot_v3`, `publish_homestead_snapshot_v3`, `pull_outfit_gacha_v3` |
| `supabase/migrations/202612010001_wuxia_base_security_fixes.sql` | `player_gacha_state_v3` | `checkpoint_character_save_v3`, `create_consignment_listing_v3`, `purchase_consignment_listing_v3`, `claim_market_mail_v3`, `pull_outfit_gacha_v3` |
| `supabase/migrations/202612040001_wuxia_thuong_gia_zero_deposit.sql` | — | `create_consignment_listing_v3`, `claim_market_mail_v3` |
| `supabase/migrations/202612040002_wuxia_unified_market_wallet_v3_2.sql` | — | `sync_unified_player_wallet_v3`, `create_consignment_listing_v3`, `purchase_consignment_listing_v3`, `claim_market_mail_v3`, `cancel_consignment_listing_v3` |

**Endpoint Supabase đang gọi thật từ client HTTP:**
- `src/services/auth/SupabaseAuthService.ts`: `/auth/v1/user`, `/auth/v1/logout`, `/auth/v1/token?grant_type=password`, `/auth/v1/signup`
- `src/services/supabase/SupabaseConsignmentService.ts`: `/rest/v1/player_wallets?select=user_id`, `/rest/v1/consignment_listings_v3?select=`, `/rest/v1/market_mail_claims?select=`, `/rest/v1/rpc/sync_unified_player_wallet_v3`, `/rest/v1/rpc/create_consignment_listing_v3`, `/rest/v1/rpc/purchase_consignment_listing_v3`, `/rest/v1/rpc/claim_market_mail_v3`, `/rest/v1/rpc/cancel_consignment_listing_v3`
- `src/services/supabase/SupabaseSession.ts`: `/auth/v1/token?grant_type=refresh_token`
