# Phụ Lục Kiểm Kê Dữ Liệu Thực Tế Từ Code ("CODE-TRUTH CATALOG — v3.3 Playable World & Combat") — Hiệp Khách Hành

> [!NOTE]
> **Bản lưu trữ `v3.3` (Wave 38):** Bản phụ lục kiểm kê mã nguồn hiện hành **`v3.4` (Wave 39 — `36` quyển DAG, `31` Thiên Phú Realtime, `28` Võ Học sống, `Tốc Độ Đánh`, `29` Thương Hội, `5,245` lá song ngữ)** nằm tại [CODE_TRUTH_CATALOG_APPENDIX_V3_4.md](file:///e:/HiepKhachHanh/docs/reports/CODE_TRUTH_CATALOG_APPENDIX_V3_4.md).

> [!IMPORTANT]
> **100% Trích Xuất Tự Động Từ Mã Nguồn Runtime Sau Wave 38 (`v3.3`, `2026-12-05`)** (`src/data/**`, `src/core/**`, `src/game/ws3d/**`, `src/ui/**`, `src/composables/**`, `src/services/**`, `src/locales/vi.json`, `supabase/migrations/*.sql`, `public/assets/**`, `.agents/skills/ws3d-vfx-shader-craft/SKILL.md`) — **0% Suy Đoán, 0% Đọc Docs, 0 Mâu Thuẫn Nội Bộ.**
> Dùng kèm với báo cáo kiểm toán chức năng tại [CODE_TRUTH_FEATURE_AUDIT_V3_3.md](file:///e:/HiepKhachHanh/docs/reports/CODE_TRUTH_FEATURE_AUDIT_V3_3.md).

## Tổng Quan Số Lượng Thực Thể Đang Tồn Tại Trong Code (`v3.3` + Wave 38)

| Nhóm Dữ Liệu | Tổng Số Trong Code | Ghi Chú Trạng Thái Thực Tế (`v3.3` + Wave 38) |
|---|---:|---|
| Cảnh Giới (`REALM_IDS`) | **6** | 4 sống (`postnatal`, `innate`, `grandmaster`, `great_grandmaster`), 2 ngủ đông (`martial_sovereign`, `martial_monarch`); trần phẳng `wuXing <= 200`, `fuYuan <= 100`; Phá Cảnh `>= 1` L0 Lục Căn + màn tối `BreakthroughFxLayer.vue` |
| Xuất Thân Khởi Tạo (`ORIGINS_CATALOG`) | **6** | 6 Xuất Thân cố định `+10` Lục Căn + 1 Thiên Phú Xuất Thân + **`12` diện mạo `(outfit, hair)` khóa cứng độc nhất theo giới tính** (`28` GLB mô-đun) + **6 bộ khởi đầu `starterKit`** (vũ khí Hậu Thiên + `co_ban_noi_cong` + `[1]` chiêu cơ bản tự lên cấp, `[2..4][Q]` trống); gốc `Lục Căn = 0`, quay ngầm `Ngộ + Phúc = 10` (`0` UI tung/toast) |
| Minh Ký Độc Lập (`MING_JI_CATALOG_13`) | **13** | **13/13** chiều nối emitter nền; **100% silent telemetry** (`0` chỉ số L6, `0` thưởng nghề/offline/pity) |
| Tâm Pháp V3 (`XINFA_SCROLLS_BY_ID`) | **16** | **1** Tân Thủ duy nhất **`Cơ Bản Nội Công` (`co_ban_noi_cong`)** (`9` nút, `+5` đều 6 Lục Căn, `0` nút võ kỹ, `Cố Bản` `+8` HP/tick & `Bồi Nguyên` `+5` MP/tick) + **10** Môn Phái Live (`5` Thiếu Lâm + `5` Võ Đang) + **5** Giang Hồ Tán Tu (`giang_ho_*`, `sectId: null`); **146** nút DAG = **111** nút `Lv 1..5` (`1.00×..2.00×`) + **35** `Thiên Phú Tâm Pháp` `Lv 1` tự kích `100%` trên Chủ & Phụ; `16` bìa sách Ông Đồ; `0` sect-lock; Tán Công hoàn `80%` |
| Quán Thông / Áo Nghĩa / Võ Học / Tự Kích V3 | **6 / 5 / 70 / 35** | **70** chiêu sống (`0` chiêu rời ngoài Tâm Pháp): **6** chiêu cơ bản Xuất Thân (`0/100/300/900/2700 → Cao Cấp`) + **64** chiêu cây DAG Tâm Pháp gồm **13** chiêu `parry` cho `[Q]`; dọn sạch `VO_MON_SKILL_BY_SLOT`, `npcTeachingSkillEntries.ts` & `combatBoxes` rời; **35** `Thiên Phú Tâm Pháp` V3 tự kích `100%` |
| Quái `EnemyStatsV3` / Bãi Quái / Hào Quang JX1 | **17 mẫu / 36 bãi (55 cá thể) / 6 hào quang** | Scale theo 6 Cảnh Giới, **`0` vi phạm pack `npc_*`**, rơi nguyên liệu thô (**`0` trang bị thành phẩm**), **6 Hào Quang JX1 LIVE** (`phan_chan` 12% phản chấn, `doc_vu` xung độc `2.0s`), Boss 2 Pha + Telegraph Vàng `[Q]` / Đỏ (di chuyển / `[3]` Thân Pháp; `0` `[Shift]` Dash) |
| Đấu Trường Bí Cảnh 3D / Đại Boss Hoàng Kim | **7 / 5** | **7** Đấu Trường Bí Cảnh 3D (`DungeonArenaRuntime.ts`, bỏ 1-click thông quan, `0` mất Thể Lực khi thua/rút); **5** Đại Boss Hoàng Kim thế giới (`GOLDEN_WORLD_BOSS_LOCATORS`) gắn **`Kim Tuyến Dẫn Lộ`** `[Chỉ Đường]` `[F]` |
| Trận Pháp Xuất Sư 3D (Rule A13) | **2** | `thap_bat_dong_nhan` (3×6 Đồng Nhân, phản 25%) & `chan_vo_that_tiet` (1×7 liên kết chia `1/7` sát thương qua `EntityVitalsSystem.applySharedGroupDamage` + phản 10%); `0` nhánh `if (sectId === ...)` |
| Bản Đồ 3D / Vùng An Toàn / Bến Thuyền | **12 (4 an toàn, 6 hỗn hợp, 2 quan đạo) / 4 bến** | Ranh giới `safeZoneBounds.ts` kiểm tra `isPositionInSafeRegion` cho `[Z]`, Chu Thiên online & chống quái aggro; thời tiết gió ngẫu hứng `Ws3dAmbientWindWeather` (`4–6s` gió / `25–45s` lặng); `idle_relaxed_03` riêng cho `< 30% HP`; Thuyền chạy đúng **4 Bến Thuyền** |
| Khung NPC 5-Port / Quà Tặng / Tuyến Hộ Tiêu 3D | **6 hồ sơ (+fallback cho 59 NPC) / 23 quà / 3 tuyến** | 5 Cổng (Talk / Gift `0..100` / 1-HP Spar / Impart thuần Tâm Pháp / Service); **3 tuyến Hộ Tiêu PvE 3D** (`ConvoyEscortRuntime.ts`, `30/50/70` HL, `180/360/620` Bạc, `0` mất cọc vỡ xe) |
| Chương 0 Prologue / Nhiệm Vụ / Thành Tựu / Ngoại Trang | **6 / 30 / 12 / 8** | **6 bước Chương 0 `"Sơ Nhập Giang Hồ"`** (`PROLOGUE_01..06`, không khóa khám phá); 4 nhóm nhiệm vụ (`Ngày` 5 = `125` Nhàn Du); **12/12 Thành Tựu LIVE**; `Tủ Y Phục` khóa `"Chưa Mở"` (`0` drop) |
| Du Tiên Đảo / Minigame `Cầm Đài` & `Kỳ Bàn` | **6 ô / 5 bài nhạc / 15×15 cờ** | 6 ô cố định (`0` cấp đảo, `0` cuộn `an_si_*`); **Cầm Đài · Nhã Vận Cổ Cầm Hồng Mộc WWM (`CamDaiGuqinStage`, bảo toàn ấn `"Cầm"` `CAM_NGHE_SEAL_URL`, `S · D · F` \| `J · K · L`, `dao-luan-node@2x`, `34×34` hạt ngọc, `10px` lụa, dây `Song Âm`, `seal_red`)** (`60..90` EXP, `14..24` Mood, `+1` Tiêu Binh) & **Kỳ Bàn 15×15 Caro** (`60/72/90` EXP, `14/18/22` Mood, `+0..2` Ngộ Tính), `8h` CD / `15` HL |
| Thảo Dược / Nông Sản / Y-Độc / Rượu / Cá | **16 (16/16 icon) / 4 / 24 / 6 / 5** | 18 công thức Y + 6 Độc; 6 Danh Tửu (`60s` CD, `+8%..32%` Chu Thiên `30m`); 5 loài Cá (`isMeat: true`); **`0` drop Ngũ Hành/mồ côi** |
| Thương Hội / Ngựa Mã Phu / Ngọc / Bộ Trang Bị | **25 (3 Bí Kíp Tán Tu) / 10 bậc / 10 / 12** | Thương Hội tab `'manuals'` bán **3 Bí Kíp Giang Hồ Tán Tu bậc 2 (`280–320` Bạc)** mở thẳng `xinfaV3`; Chiến Bào Phổ 6 ô đa trang khóa Cảnh Giới; `10` Ngọc `3→1` 4 bậc; `12` Bộ v3.2; Chợ P2P 1-Ví nối **8 endpoint Supabase** (khóa Guest) |
| Môn Phái (Rule A13) / Công Khóa Tự Động | **5 (2 Live, 3 Khóa) / 5 công khóa** | **Thiếu Lâm & Võ Đang LIVE** (**`0` nút công vụ 0-phí cũ**, Tàng Kinh Các chỉ hiện Tâm Pháp); `Ngũ Độc`, `Đào Hoa Đảo`, `Cái Bang` khóa `"Chưa Mở"` |
| Tài Sản 3D / UI & VFX Wave 36–38 | **28 mô-đun / 6 vũ khí / 16 bìa / 54 ấn (`"Tiêu"` v4) + `cam-nghe-seal.png` / 6 SVG 9-slice / 32 `?` Help Guides** | `18` y phục + `10` tóc mô-đun, `wp_flute.glb` & `wp_dagger.glb`, `16` bìa Ông Đồ (`256×256`), ấn `"Tiêu"` v4 + `cam-nghe-seal.png`, `6` SVG 9-slice sạch không sọc, Lục Giác `Lục Căn` 3 tầng, nút `?` `WuxiaHelpButton` + `panelHelp.*` (`11` ngăn kéo / `10` công trình / `11` hộp thoại); kỹ năng `.agents/skills/ws3d-vfx-shader-craft/SKILL.md`, 1-mesh hairline vàng-điện `WS3D_KimTuyenThread`, `ws3dPlayerDissolve` + `ws3dTravelRespawnVfx`, màn che `WorldZoneTransitionCurtain` (`burn` + `cloud-blossom`) + `WorldPlayerDefeatDock` |
| Save Slices / SQL Migrations / Âm Thanh / Song Ngữ | **20 / 5 file SQL / 38/72 WAV / 4,962 lá** | Key save tách theo `userId` + flush `pagehide/beforeunload`; **4,962 / 4,962** lá `vi.json` / `en.json` đối xứng 100% (`0` `|`, `0` từ Tu Tiên; bổ sung `common.helpGuideLabel`, `v3.xinfa.masteryTierLore.*`, `v3.xinfa.masteryTierTip.*`, `panelHelp.*`) |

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
> Mọi Xuất Thân đều khởi đầu với Tâm Pháp Chủ **`co_ban_noi_cong`** (*Cơ Bản Nội Công*, `cbnc_root: 1`), duy nhất **`[1]`** là chiêu cơ bản độc quyền tự tăng cấp miễn phí theo số lượt thi triển trong giao tranh (`0 / 100 / 300 / 900 / 2700` → **`... Cao Cấp`**), các ô `[2..4][Q]` trống sạch, và tự động quay ngầm `Ngộ Tính + Phúc Duyên = 10` (`0` UI tung / `0` toast).

| Origin ID | Tên Việt | Lục Căn Cố Định | Thiên Phú Xuất Thân | Diện Mạo Nam / Nữ (`outfit`, `hair`) | Vũ Khí Hậu Thiên | Chiêu `[1]` Cơ Bản (`Lv 5` → `Cao Cấp`) |
|---|---|---|---|---|---|---|
| `vo_gia` | Võ Gia Tử Đệ | `{"genGu":4,"tiLi":4,"shenFa":2}` | **Gia Truyền Võ Huấn** (+5% Sát thương Ngoại công.) | M: `outfit_ba018` / `hair_ba018`<br>F: `outfit_da001` / `hair_da001` | `chan_vo_co_kiem_t0` (`kiem`) | `skill_basic_kiem_phap` (*Kiếm Pháp Cơ Bản → Cao Cấp*) |
| `thu_sinh` | Thư Hương Môn Đệ | `{"neiLi":5,"jingJue":3,"shenFa":2}` | **Bác Cổ Thông Kim** (+8% tốc độ tích lũy Tâm Đắc Chu Thiên.) | M: `outfit_ba010` / `hair_ba010`<br>F: `outfit_db018` / `hair_db016` | `starter_hidden_flute_t0` (`amluat`, `wp_flute.glb`) | `skill_basic_tieu_phap` (*Tiêu Pháp Cơ Bản → Cao Cấp*) |
| `thuong_gia` | Thương Gia Thế Gia | `{"jingJue":3,"zhiJue":3,"shenFa":2,"neiLi":2}` | **Thông Thương Tứ Hải** (-10% giá Thương Hội NPC, 0% cọc P2P, +150 Bạc.) | M: `outfit_ba020` / `hair_ba007`<br>F: `outfit_da004` / `hair_da004` | `thien_co_kim_bong_t0` (`con`) | `skill_basic_con_phap` (*Côn Pháp Cơ Bản → Cao Cấp*) |
| `y_gia` | Thế Gia Y Dược | `{"zhiJue":4,"jingJue":4,"neiLi":2}` | **Hạnh Lâm Xuân Ấm** (+15% hiệu quả đan dược, +10% EXP Y Thuật.) | M: `outfit_ba001` / `hair_ba001`<br>F: `outfit_db005` / `hair_db005` | `starter_dual_dagger_t0` (`amkhi`, `wp_dagger.glb`) | `skill_basic_am_khi` (*Ám Khí Cơ Bản → Cao Cấp*) |
| `du_hiep` | Giang Hồ Du Hiệp | `{"shenFa":5,"tiLi":3,"zhiJue":2}` | **Phong Trần Khách** (+6% tốc độ di chuyển, +4% né tránh.) | M: `default` / `default`<br>F: `outfit_da011` / `hair_da002` | `iron_dao_t0` (`dao`) | `skill_basic_dao_phap` (*Đao Pháp Cơ Bản → Cao Cấp*) |
| `phat_dao_duyen` | Phật Đạo Hữu Duyên | `{"genGu":4,"neiLi":4,"jingJue":2}` | **Thanh Tịnh Tu Tâm** (+10% Nội phòng hộ thể, -10% hao Tâm Trạng.) | M: `outfit_bb033` / `hair_bb033`<br>F: `default` / `default` | `starter_fist_t0` (`quyen`) | `skill_basic_quyen_phap` (*Quyền Pháp Cơ Bản → Cao Cấp*) |

---
## 3. 16 Quyển Tâm Pháp V3 (146 Nút DAG = 111 `Lv 1..5` + 35 `Thiên Phú Tâm Pháp`), 70 Võ Học (`6` Cơ Bản + `64` DAG / `13` `parry`), 6 Quán Thông & 5 Áo Nghĩa
Nguồn: [portedXinfaDataset.json](file:///e:/HiepKhachHanh/src/data/xinfa/portedXinfaDataset.json), [xinfaCatalogV3.ts](file:///e:/HiepKhachHanh/src/data/xinfa/xinfaCatalogV3.ts), [v3MartialSkillsCatalog.ts](file:///e:/HiepKhachHanh/src/data/xinfa/v3MartialSkillsCatalog.ts)
> 3 quyển Tân Thủ cũ (`starter_tho_nap_thuat`, `starter_huyen_nguyen_binh_quyet`, `starter_kim_nhan_thanh_tam`) & 18 chiêu NPC rời đã được lưu trữ tại [archived-starter-scrolls-and-loose-skills.json](file:///e:/HiepKhachHanh/docs/design/wuxia-reboot/archive/archived-starter-scrolls-and-loose-skills.json). Toàn bộ `16` quyển sống đều có bìa sách Ông Đồ riêng (`/assets/ui/wuxia-ui/xinfa/books/<scrollId>.png`).

### 3.1. Toàn Bộ 16 Quyển Tâm Pháp Live (`1` Tân Thủ `co_ban_noi_cong` + `10` Môn Phái Live + `5` Giang Hồ Tán Tu — `0` Sect-Lock)
| # | Scroll ID | Tên Việt | Phẩm | Nhóm Nguồn | Thiên Hướng | Chu Thiên Lv1 | Nút Gốc | Số Nút DAG | Thiên Phú `Lv1` | Đổi Tính |
|---:|---|---|---:|---|---|---:|---|---:|---:|---|
| 1 | `co_ban_noi_cong` | Cơ Bản Nội Công | `1` | Tân Thủ Duy Nhất (`+5` đều 6 Lục Căn, `0` chiêu) | `yang` | **+0.45/s** | `cbnc_root` | 9 | 2 | Không |
| 2 | `thieu_lam_la_han_phuc_ma_cong` | La Hán Phục Ma Công | `2` | Thiếu Lâm | `gang` | **+0.65/s** | `tl_lh_root` | 8 | 2 | Không |
| 3 | `thieu_lam_kim_chung_trao` | Kim Chung Tráo · Kim Cang Thể | `3` | Thiếu Lâm | `gang` | **+0.95/s** | `tl_kct_root` | 8 | 2 | Không |
| 4 | `thieu_lam_dat_ma_tam_kinh` | Đạt Ma Tâm Kinh · Vi Đà Côn Phổ | `3` | Thiếu Lâm | `gang` | **+1.05/s** | `tl_dm_root` | 10 | 2 | Không |
| 5 | `thieu_lam_cuu_duong_cong` | Thiếu Lâm Cửu Dương Công | `4` | Thiếu Lâm | `yang` | **+1.4/s** | `tl_cd_root` | 9 | 2 | Không |
| 6 | `thieu_lam_dich_can_kinh` | Dịch Cân Kinh | `5` | Thiếu Lâm | `gang` | **+1.8/s** | `tl_dck_root` | 9 | 3 | Có |
| 7 | `vo_dang_noi_dan_tam_phap` | Võ Đang Thiếu Dương Nội Đan | `2` | Võ Đang | `rou` | **+0.65/s** | `vd_nd_root` | 9 | 2 | Không |
| 8 | `vo_dang_cuu_duong_cong` | Võ Đang Cửu Dương Công | `3` | Võ Đang | `yang` | **+1/s** | `vd_cd_root` | 9 | 2 | Không |
| 9 | `vo_dang_chan_vo_that_tiet` | Chân Võ Thất Tiệt Tâm Pháp | `4` | Võ Đang | `yang` | **+1.35/s** | `vd_cv_root` | 10 | 2 | Không |
| 10 | `vo_dang_thuan_duong_vo_cuc` | Thuần Dương Vô Cực Công | `5` | Võ Đang | `yang` | **+1.75/s** | `vd_td_root` | 9 | 3 | Không |
| 11 | `vo_dang_thai_cuc_than_cong` | Thái Cực Thần Công | `5` | Võ Đang | `rou` | **+1.85/s** | `vd_tc_root` | 11 | 3 | Có |
| 12 | `giang_ho_ngu_phong_kiem_quyet` | Ngự Phong Kiếm Quyết | `2` | Giang Hồ Tán Tu (`sectId: null`) | `rou` | **+0.65/s** | `gh_np_root` | 9 | 2 | Không |
| 13 | `giang_ho_cuong_phong_dao_phap` | Cuồng Phong Đao Pháp | `2` | Giang Hồ Tán Tu (`sectId: null`) | `gang` | **+0.65/s** | `gh_cp_root` | 9 | 2 | Không |
| 14 | `giang_ho_huyen_am_tieu_phap` | Huyền Âm Tiêu Pháp | `2` | Giang Hồ Tán Tu (`sectId: null`) | `yin` | **+0.65/s** | `gh_ha_root` | 9 | 2 | Không |
| 15 | `giang_ho_thai_huyen_than_cong` | Thái Huyền Thần Công | `3` | Giang Hồ Tán Tu (`sectId: null`) | `yang` | **+1/s** | `gh_th_root` | 9 | 2 | Không |
| 16 | `giang_ho_van_doc_chan_kinh` | Vạn Độc Chân Kinh | `3` | Giang Hồ Tán Tu (`sectId: null`) | `du` | **+0.95/s** | `gh_vd_root` | 9 | 2 | Không |

### 3.2. Toàn Bộ 35 `Thiên Phú Tâm Pháp` Tự Kích Hoạt `100%` Trên Chủ & Phụ (`type = 3`, `Max Lv = 1`)
| # | Scroll ID | Node ID | Passive ID | Tên Việt |
|---:|---|---|---|---|
| 1 | `co_ban_noi_cong` | `cbnc_psv_co_ban` | `psv_co_ban` | Cố Bản (`+8` HP/tick) |
| 2 | `co_ban_noi_cong` | `cbnc_psv_boi_nguyen` | `psv_boi_nguyen` | Bồi Nguyên (`+5` MP/tick) |
| 3 | `thieu_lam_la_han_phuc_ma_cong` | `tl_lh_ps1` | `passive_tl_thien_tong_van_thu` | Thiền Tông Vạn Thù |
| 4 | `thieu_lam_la_han_phuc_ma_cong` | `tl_lh_ps2` | `passive_tl_la_han_ho_the` | La Hán Hộ Thể Kình |
| 5 | `thieu_lam_kim_chung_trao` | `tl_kct_ps1` | `passive_tl_dao_thuong_bat_nhap` | Đao Thương Bất Nhập |
| 6 | `thieu_lam_kim_chung_trao` | `tl_kct_ps2` | `passive_tl_kim_cang_bat_hoai_the` | Kim Cang Bất Hoại Thể |
| 7 | `thieu_lam_dat_ma_tam_kinh` | `tl_dm_ps1` | `passive_tl_nhat_vi_do_giang` | Nhất Vĩ Độ Giang |
| 8 | `thieu_lam_dat_ma_tam_kinh` | `tl_dm_ps2` | `passive_tl_dat_ma_pha_giap` | Đạt Ma Phá Giáp Ý |
| 9 | `thieu_lam_cuu_duong_cong` | `tl_cd_ps1` | `passive_tl_thanh_phong_phat_son` | Thanh Phong Phất Sơn |
| 10 | `thieu_lam_cuu_duong_cong` | `tl_cd_ps2` | `passive_tl_cuu_duong_ho_tam` | Cửu Dương Hộ Tâm |
| 11 | `thieu_lam_dich_can_kinh` | `tl_dck_ps1` | `passive_tl_dich_can_tay_tuy` | Dịch Cân Tẩy Tủy |
| 12 | `thieu_lam_dich_can_kinh` | `tl_dck_ps2` | `passive_tl_ban_nhuoc_pha_chuong` | Bàn Nhược Phá Chướng |
| 13 | `thieu_lam_dich_can_kinh` | `tl_dck_ps_main` | `passive_tl_tay_tuy_bat_hoai` | Tẩy Tủy Bất Hoại (Vạn Pháp Quy Tông) |
| 14 | `vo_dang_noi_dan_tam_phap` | `vd_nd_ps1` | `passive_vd_noi_dan_dieu_tuc` | Nội Đan Điều Tức |
| 15 | `vo_dang_noi_dan_tam_phap` | `vd_nd_ps2` | `passive_vd_the_van_khinh_than` | Thê Vân Khinh Thân |
| 16 | `vo_dang_cuu_duong_cong` | `vd_cd_ps1` | `passive_vd_cuu_duong_duong_nguyen` | Cửu Dương Dưỡng Nguyên |
| 17 | `vo_dang_cuu_duong_cong` | `vd_cd_ps2` | `passive_vd_mien_ly_tang_cham` | Miên Lý Tàng Châm |
| 18 | `vo_dang_chan_vo_that_tiet` | `vd_cv_ps1` | `passive_vd_tam_thanh_khu_ta` | Tam Thanh Khu Tà |
| 19 | `vo_dang_chan_vo_that_tiet` | `vd_cv_ps2` | `passive_vd_that_tiet_dong_tam` | Thất Tiệt Đồng Tâm |
| 20 | `vo_dang_thuan_duong_vo_cuc` | `vd_td_ps1` | `passive_vd_thuan_duong_chan_khi` | Thuần Dương Chân Khí |
| 21 | `vo_dang_thuan_duong_vo_cuc` | `vd_td_ps2` | `passive_vd_tu_tieu_tien_xa` | Tử Tiêu Tiễn Xạ |
| 22 | `vo_dang_thuan_duong_vo_cuc` | `vd_td_ps_main` | `passive_vd_hau_ky_vo_cuc` | Hậu Kỳ Vô Cực (Thuần Dương Đỉnh) |
| 23 | `vo_dang_thai_cuc_than_cong` | `vd_tc_ps1` | `passive_vd_thai_cuc_suc_the` | Thái Cực Súc Thế · Tĩnh Công |
| 24 | `vo_dang_thai_cuc_than_cong` | `vd_tc_ps2` | `passive_vd_hu_thuc_phan_chan` | Hư Thực Phản Chấn |
| 25 | `vo_dang_thai_cuc_than_cong` | `vd_tc_ps_main` | `passive_vd_luong_nghi_vien_chuyen` | Lưỡng Nghi Viên Chuyển (Chuyển Hóa Thiên Hướng) |
| 26 | `giang_ho_ngu_phong_kiem_quyet` | `gh_np_ps1` | `passive_gh_ngu_phong_kiem_y` | Ngự Phong Kiếm Ý |
| 27 | `giang_ho_ngu_phong_kiem_quyet` | `gh_np_ps2` | `passive_gh_khinh_phong_phan_luc` | Khinh Phong Phản Lực |
| 28 | `giang_ho_cuong_phong_dao_phap` | `gh_cp_ps1` | `passive_gh_cuong_phong_liet_nhan` | Cuồng Phong Liệt Nhẫn |
| 29 | `giang_ho_cuong_phong_dao_phap` | `gh_cp_ps2` | `passive_gh_thiet_cot_cuong_dao` | Thiết Cốt Cuồng Đao |
| 30 | `giang_ho_huyen_am_tieu_phap` | `gh_ha_ps1` | `passive_gh_huyen_am_nhiep_khi` | Huyền Âm Nhiếp Khí |
| 31 | `giang_ho_huyen_am_tieu_phap` | `gh_ha_ps2` | `passive_gh_am_luat_lanh_tinh` | Âm Luật Lãnh Tĩnh |
| 32 | `giang_ho_thai_huyen_than_cong` | `gh_th_ps1` | `passive_gh_hiep_khach_duong_kinh` | Hiệp Khách Dương Kình |
| 33 | `giang_ho_thai_huyen_than_cong` | `gh_th_ps2` | `passive_gh_thai_huyen_vo_tuong` | Thái Huyền Vô Tướng |
| 34 | `giang_ho_van_doc_chan_kinh` | `gh_vd_ps1` | `passive_gh_van_doc_thuc_cot` | Vạn Độc Thực Cốt |
| 35 | `giang_ho_van_doc_chan_kinh` | `gh_vd_ps2` | `passive_gh_doc_kinh_ho_tam` | Độc Kinh Hộ Tâm |

### 3.3. 13 Chiêu Phản Đòn `[Q]` Sống (`parry` tag — ẩn `[Q]` khi trống, `0` Basic Guard)
`thieu_lam_kim_chung_phan_chan` (Kim Chung Phản Chấn), `thieu_lam_hoi_ma_hang_ma_con` (Hồi Mã Hàng Ma Côn), `ngung_dao_cach_tram` (Ngưng Đao Cách Trảm), `kim_cang_ho_the_chuong` (Kim Cang Hộ Thể Chưởng), `luong_nghi_hoa_kinh_thu` (Lưỡng Nghi Hóa Kình Thủ), `that_tinh_ho_tran` (Thất Tinh Hộ Trận Kiếm), `vo_dang_thuan_duong_phan_chan` (Thuần Dương Phản Chấn), `vo_dang_ta_luc_da_luc` (Tá Lực Đả Lực (Thái Cực Hóa Kình)), `skill_gh_hoi_phong_ta_kiem` (Hồi Phong Tá Kiếm), `skill_gh_hoanh_dao_doan_thuy` (Hoành Đao Đoạn Thủy), `skill_gh_bich_tieu_chan_khi_do` (Bích Tiêu Chấn Khí Đỡ), `skill_gh_thai_huyen_ho_the_chan` (Thái Huyền Hộ Thể Chấn), `skill_gh_hoa_cot_doc_vu_do` (Hóa Cốt Độc Vụ Đỡ)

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
| 1 | `zone_starter_courtyard` | Thanh Phong Thon | `mixed` | 6 | 9 | 6 | `town_gia_hung` |
| 2 | `town_gia_hung` | Gia Hung Tran | `always_safe` | 0 | 0 | 9 | `zone_starter_courtyard`, `road_so_cap_giang_nam` |
| 3 | `road_so_cap_giang_nam` | Quan Dao So Cap | `always_unsafe` | 5 | 8 | 0 | `town_gia_hung`, `sect_tung_son_thieu_lam`, `sect_vo_dang`, `sect_cai_bang`, `town_lac_duong` |
| 4 | `sect_tung_son_thieu_lam` | Chua Thieu Lam Tu | `mixed` | 4 | 6 | 5 | `road_so_cap_giang_nam` |
| 5 | `sect_vo_dang` | Vo Dang Phai | `mixed` | 4 | 6 | 4 | `road_so_cap_giang_nam` |
| 6 | `sect_cai_bang` | Cai Bang Tong Da | `mixed` | 3 | 5 | 5 | `road_so_cap_giang_nam` |
| 7 | `town_lac_duong` | Lac Duong Thanh | `always_safe` | 0 | 0 | 10 | `road_so_cap_giang_nam`, `road_hiem_dia_tay_nam` |
| 8 | `road_hiem_dia_tay_nam` | Quan Dao Hiem Dia Tay Nam | `always_unsafe` | 6 | 9 | 3 | `town_lac_duong`, `sect_dao_hoa_dao`, `town_hac_thuy` |
| 9 | `sect_dao_hoa_dao` | Dao Hoa Dao | `mixed` | 4 | 6 | 4 | `road_hiem_dia_tay_nam` |
| 10 | `town_hac_thuy` | Hac Thuy Bien Tran | `always_safe` | 0 | 0 | 9 | `road_hiem_dia_tay_nam`, `sect_ngu_doc` |
| 11 | `sect_ngu_doc` | Ngu Doc Giao | `mixed` | 4 | 6 | 4 | `town_hac_thuy` |
| 12 | `tieu_vien_gia_vien` | Du Tien Dao | `always_safe` | 0 | 0 | 0 | Bến Thuyền |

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

### 5.3. Năm (`5`) Bản Nhạc Minigame `Cầm Đài · Nhã Vận Cổ Cầm` 6 Làn (`S · D · F | J · K · L`, `CAM_DAI_RHYTHM_CHARTS`) & `Kỳ Bàn` 15×15 Caro
> **`Cầm Đài` (`CamDaiRhythmEngine.ts` / `CamDaiMinigameModal.vue` / `CamDaiGuqinStage.vue` — Wave 37 WWM Rosewood Guqin):** Khung vàng nổi `character-card-nine-slice-v2` trên mặt đàn gỗ Hồng Mộc, cầu `Nhạc Sơn`, `5` chấm khảm xà cừ `Huy Vị`, `6` làn chia 2 tay — tay trái **`S · D · F`** (*Cung · Thương · Giốc*) | tay phải **`J · K · L`** (*Chủy · Vũ · Biến Cung*) với ổ chạm tròn ruyi `50×50` `dao-luan-node@2x`, hạt ngọc `34×34` (`tap`), dải lụa giữ mảnh `10px` (`hold`) & dây nối hợp âm 2 làn ngang sân khấu *Song Âm* (`isChord`), phán định thư pháp không viền, thẻ `Cầm Phổ` `scroll-title-plaque`, dấu hạng `seal_red.png`; hiển thị sẵn làn rơi khi mở & cô lập phím pha `capture`; cửa sổ `90ms` Perfect / `180ms` Good (`1,800ms` tiếp cận); kết thúc nhanh `finishEarly` vẫn bảo đảm sàn hạng `C` (`60` EXP / `14` Tâm Trạng), hồi chiêu `8h` / `15 Hoạt Lực`.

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

### 6.1. Sáu (`6`) Hồ Sơ NPC 5-Port Chuẩn (`NPC_DIALOGUE_PROFILES`, kèm Fallback cho toàn bộ 59 NPC — Truyền Thụ Thuần Tâm Pháp)
| NPC ID | Tên Việt | Cảnh Giới | Dịch Vụ (`Port 5`) | Quà Ưa Thích (`+18`) | Tỷ Thí `1-HP` (`Port 3`) | Truyền Thụ Tâm Pháp (`Port 4`) |
|---|---|---|---|---|---|---|
| `npc_gia_hung_merchant` | Chủ Tiệm Thương Hội | `postnatal` | `merchant` | `silk`, `wines` | Không | `giang_ho_huyen_am_tieu_phap` (`{"minAffinity":40}`) |
| `npc_master_metal` | Thợ Rèn Lục Tượng (Kim) | `innate` | `forge` | `forging_ores`, `wines` | Có | `giang_ho_cuong_phong_dao_phap` (`{"minAffinity":30,"requiredPrologueStep":"PROLOGUE_04"}`) |
| `npc_ma_phu` | Mã Phu Thành Trấn | `postnatal` | `mount_merchant` | `herbs`, `wines` | Không | — |
| `npc_lac_duong_escort` | Tổng Tiêu Đầu Long Môn | `innate` | `escort_agency` | `wines`, `fish` | Có | `giang_ho_ngu_phong_kiem_quyet` (`{"minAffinity":50}`) |
| `npc_tram_dich` | Quản Sự Trạm Dịch | `postnatal` | `relay_station` | `fish`, `herbs` | Không | — |
| `npc_gia_hung_thieu_lam_envoy` | Cao Tăng Sứ Giả Thiếu Lâm | `grandmaster` | `sect_gate` | `herbs`, `silk` | Có | `thieu_lam_la_han_phuc_ma_cong` (`{"minAffinity":20}`); `vo_dang_noi_dan_tam_phap` (`{"minAffinity":60,"minRealm":"innate"}`) |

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
## 7. Thương Hội (25 Món Gồm 3 Bí Kíp Tán Tu Bậc 2), 5 Môn Phái, Kinh Tế & Hạ Tầng (20 Slices · 5 SQL)
Nguồn: [starterMerchantCatalog.ts](file:///e:/HiepKhachHanh/src/data/shops/starterMerchantCatalog.ts), [defaultSectRegistry.ts](file:///e:/HiepKhachHanh/src/core/sect/defaultSectRegistry.ts), [SupabaseConsignmentService.ts](file:///e:/HiepKhachHanh/src/services/supabase/SupabaseConsignmentService.ts)

### 7.1. Ba (`3`) Bí Kíp Giang Hồ Tán Tu Bậc 2 Tại Thương Hội (`STARTER_MERCHANT_SCROLL_MANUALS`, Tab `'manuals'`)
| Entry ID | Tên Việt | Scroll ID Mở Khóa (`impartHeartMethodScroll`) | Bìa Sách Ông Đồ | Giá Niêm Yết |
|---|---|---|---|---:|
| `shop_scroll_giang_ho_ngu_phong_kiem_quyet` | Ngự Phong Kiếm Quyết | `giang_ho_ngu_phong_kiem_quyet` | `/assets/ui/wuxia-ui/xinfa/books/giang_ho_ngu_phong_kiem_quyet.png` | **280 Bạc** |
| `shop_scroll_giang_ho_cuong_phong_dao_phap` | Cuồng Phong Đao Pháp | `giang_ho_cuong_phong_dao_phap` | `/assets/ui/wuxia-ui/xinfa/books/giang_ho_cuong_phong_dao_phap.png` | **320 Bạc** |
| `shop_scroll_giang_ho_huyen_am_tieu_phap` | Huyền Âm Tiêu Pháp | `giang_ho_huyen_am_tieu_phap` | `/assets/ui/wuxia-ui/xinfa/books/giang_ho_huyen_am_tieu_phap.png` | **320 Bạc** |

### 7.2. Ngũ Đại Môn Phái (`defaultSectRegistry.ts` — Rule A13: `2` Live, `3` Khóa `"Chưa Mở"`)
| Sect ID | Tên Việt | Trạng Thái (`v3.3`) | Phe | Sơn Môn | Phẩm Cấp | Trận Pháp Xuất Sư 3D |
|---|---|---|---|---|---:|---|
| `thieu_lam` | Thiếu Lâm Tự | **`LIVE (End-to-End)`** | `orthodox` | `sect_tung_son_thieu_lam` | 8 | `thap_bat_dong_nhan` (3×6, 25% phản) |
| `vo_dang` | Võ Đang Phái | **`LIVE (End-to-End)`** | `orthodox` | `sect_vo_dang` | 4 | `chan_vo_that_tiet` (7 chia `1/7`, 10% phản) |
| `ngu_doc` | Ngũ Độc Giáo | **`LOCKED ("Chưa Mở")`** | `unorthodox` | `sect_ngu_doc` | 4 | Chờ mở phái |
| `dao_hoa_dao` | Đào Hoa Đảo | **`LOCKED ("Chưa Mở")`** | `neutral` | `sect_dao_hoa_dao` | 4 | Chờ mở phái |
| `cai_bang` | Cái Bang | **`LOCKED ("Chưa Mở")`** | `orthodox` | `sect_cai_bang` | 8 | Chờ mở phái |

### 7.3. Hạ Tầng Save (20 Slices), Supabase (5 File SQL), Âm Thanh (38/72 WAV), VFX Wave 37–38 & Song Ngữ (4,962 Lá)
> **Mô-đun VFX, Ấn `"Tiêu"` & UI Wave 37–38 (`0` phụ thuộc Tu Tiên):**
> - **Wave 38 UX, Seals & Purge:** [generate_tieu_weapon_seal.py](file:///e:/HiepKhachHanh/scripts/ui/generate_tieu_weapon_seal.py) (`cam-nghe-seal.png` + `weapon-amluat{,-active,-dim}.png` v4), [wuxiaChrome.ts](file:///e:/HiepKhachHanh/src/ui/wuxiaChrome.ts) (`CAM_NGHE_SEAL_URL`, `WUXIA_SEAL_ASSET_VERSION = '4'`), [wuxiaCalligraphyProjection.ts](file:///e:/HiepKhachHanh/src/ui/wuxiaCalligraphyProjection.ts) (`amluat -> Tiêu / Tiêu Binh`), [WuxiaHelpButton.vue](file:///e:/HiepKhachHanh/src/components/common/WuxiaHelpButton.vue) + [panelHelpTooltips.ts](file:///e:/HiepKhachHanh/src/ui/panelHelpTooltips.ts) (`32` hướng dẫn `?`), gỡ bỏ hoàn toàn `[Shift]` Universal Dash & `heartWeiLi` (`0` `Uy Lực Tâm Pháp`, giữ nguyên `Uy Lực Binh Khí` & `skills[].weiLi`).
> - **Kỹ năng Shader Three.js:** [.agents/skills/ws3d-vfx-shader-craft/SKILL.md](file:///e:/HiepKhachHanh/.agents/skills/ws3d-vfx-shader-craft/SKILL.md) (`Ws3dPostPipeline` linear HDR `HalfFloatType`, `UnrealBloomPass(threshold=1.0)`, `samples: 0`, `toneMapped: false`, `fwidth` AA, tia điện `24fps`).
> - **`Kim Tuyến Dẫn Lộ` 1-Mesh:** [ws3dGuidingWind.ts](file:///e:/HiepKhachHanh/src/game/ws3d/ws3dGuidingWind.ts), [ws3dGuidingWindNav.ts](file:///e:/HiepKhachHanh/src/game/ws3d/ws3dGuidingWindNav.ts) (`LUT=256`, Catmull-Rom `alpha=0.5`), [ws3dGuidingWindVisuals.ts](file:///e:/HiepKhachHanh/src/game/ws3d/ws3dGuidingWindVisuals.ts) (`WS3D_KimTuyenThread` duy nhất, `200` đoạn, `0` beacon/motes, xung HDR `24fps` mỗi `5.2s` & `[F]`).
> - **Chiến Bại, Dịch Chuyển & Về Du Tiên Đảo:** [ws3dPlayerDissolve.ts](file:///e:/HiepKhachHanh/src/game/ws3d/ws3dPlayerDissolve.ts) (peel `0..1200ms` `#ffffff`/`#eab64d` + reform `0..1350ms` `#ffffff`/`#82ebd0` + bóng `depthMaterial`), [ws3dTravelRespawnVfx.ts](file:///e:/HiepKhachHanh/src/game/ws3d/ws3dTravelRespawnVfx.ts) (vòng quét / Ấn Khởi Hành `650ms` / Cột Sáng Đáp `1350..1650ms`), [burnAwayCurtain.ts](file:///e:/HiepKhachHanh/src/ui/transitions/burnAwayCurtain.ts), [peachBlossomStorm.ts](file:///e:/HiepKhachHanh/src/ui/transitions/peachBlossomStorm.ts), [WorldZoneTransitionCurtain.vue](file:///e:/HiepKhachHanh/src/components/fx/WorldZoneTransitionCurtain.vue), [useWorldTransitionDirector.ts](file:///e:/HiepKhachHanh/src/composables/useWorldTransitionDirector.ts) (`onCoveredSwap`), [WorldPlayerDefeatDock.vue](file:///e:/HiepKhachHanh/src/components/world/WorldPlayerDefeatDock.vue), [CombatDefeatReportCard.vue](file:///e:/HiepKhachHanh/src/components/world/CombatDefeatReportCard.vue).
> - **Song ngữ (`vi.json` / `en.json`):** **`4,962 / 4,962`** lá đối xứng `100%` (`0` `|`, `0` từ Tu Tiên; bổ sung `common.helpGuideLabel`, `v3.xinfa.masteryTierLore.*`, `v3.xinfa.masteryTierTip.*`, `panelHelp.*`).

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
