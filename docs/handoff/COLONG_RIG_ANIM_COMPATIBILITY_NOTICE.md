# Báo Cáo Kiểm Toán & Notice Tương Thích Rig/Animation Cổ Long (Cho Kiến Trúc Modular 3D → Pixel HD-2D)

> **Tài liệu lưu ý dài hạn (`Notice`)** phục vụ tách modular nhân vật Cổ Long (`body / head / hair / outfits / weapons`) và lọc animation an toàn tại runtime.  
> **Nguồn đối chiếu thực tế (Read-Only):**
> - Bundle gốc Cổ Long: `E:\AS555\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\AssetBundles\animation` (`3,892` AnimationClip) & `...\character` (`236` Avatar, nhiều `SkinnedMeshRenderer` tách sẵn)
> - Bộ asset đã đóng gói trong HKH: `public/assets/ws3d/actors/*.glb` (`39` file) & `public/assets/ws3d/actors/anims/*.glb` (`7` file)

---

## 1. Nguyên Tắc Cốt Lõi Khi Tách Modular (Sửa Đúng Hiểu Nhầm Thường Gặp)

- **KHÔNG chạy 2 animation riêng (`Body` chạy anim Body, `Outfit` chạy anim Outfit).**
- **Kiến trúc chuẩn:** Chỉ có **1 bộ xương chủ duy nhất (`Master Bip001` — `52..58` xương lõi Humanoid)** chạy **1 animation clip duy nhất** (`idle`, `walk`, `run`, `attack*`, `skill_*`, ...).
- Tất cả các mảnh lưới rời (**`BaseBody` + `Head/Hair` + `Hat` + `Outfit` [áo/quần] + `Weapon`**) đều **bám chung vào bộ xương `Master Bip001`** tại runtime:
  - Mảnh có da uốn theo khớp (`BaseBody`, `Outfit`, `Hair`) bind qua `skeleton` dùng chung (`Bip001 Pelvis`, `Spine`, `Spine1`, `Spine2`, `Neck`, `Head`, tay/chân).
  - Phụ kiện cứng (`Weapon`, `Hat`, hồ lô, đeo lưng...) gắn thẳng vào socket (`Bip001 R Hand`, `Bip001 L Hand`, `Bip001 Head`, `Bip001 Spine2`) như đã thiết kế trong [ws3dActorSkinSlots.ts](../../src/game/ws3d/ws3dActorSkinSlots.ts).
- **Lý do 1 số anim chỉ đi với 1 số body/outfit nhất định:** Trong bundle gốc Cổ Long, anim vừa chứa track xương lõi Humanoid (`typeID = 95`), vừa hay **bake kèm keyframe cho các chuỗi xương phụ riêng của tà áo/tóc/đạo cụ (`typeID = 4` Transform)**. Nếu chuyển anim đó sang bộ đồ khác không có đúng tên xương tà áo (`cloth_coat_*`, `wee cloth_*`, `sleeve_L_*`, ...), phần tà áo đó sẽ bị **đứng đơ**.
  - **Cách xử lý khi làm Modular:** Khi đóng gói anim modular, **chỉ giữ track xương lõi `Bip001`** (strip bỏ `cloth_*`/`wee *`/`sleeve_*` baked keyframes), còn toàn bộ xương tà áo/tóc dài trên mỗi `Outfit`/`Hair` giao cho **SpringBone / Vật lý lò xo nhẹ tại runtime** (hoặc neo fallback vào `Pelvis`/`L Thigh`/`R Thigh`) tự động bay.

---

## 2. Phân Loại Toàn Bộ `3,892` AnimationClip Trong Bundle Gốc Cổ Long (`AssetBundles/animation`)

Kết quả quét trực tiếp từ `UnityPy`:

| Tier | Nhóm AnimationClip | Số lượng | Mức độ tương thích Modular | Quy tắc xử lý bắt buộc (Notice) |
|---|---|---:|---|---|
| **Tier 1** | **Universal Humanoid Thuần** (`typeID=95`, `0` Transform track phụ) | **`1,815`** | **Dùng chung 100%** mọi body/outfit nhân vật | An toàn tuyệt đối (`gl_skill_*`, `gl_m_*`, `gl_f_*`, `m_stand00_*`, `f_stand00_*`, `fight_empty_*`, `m/f_single/both/each/empty`, `skill_MA*`).<br>**Lưu ý phụ:**<br>• `k_stand00_*` / `k_*` (`58` clip): dáng **trẻ em (kid)** — tránh gắn lên thân hình người lớn tráng niên.<br>• `m_*` vs `f_*`: khác phong cách nam/nữ (có thể cross-use nhưng dáng đi/đứng khác giới). |
| **Tier 2** | **Humanoid Lõi + Phụ Trợ Nhẹ** (`tr <= 10`, gồm `450` clip `skill/fight`) | **`~582`** | **An toàn cho Outfit** (gắn theo loại vũ khí) | `tr <= 10` chủ yếu là socket tay cầm vũ khí (`ha_Hand_L/R`, root motion) chứ **không khóa theo áo** (`fight_single` = 1 tay kiếm/đao, `fight_both` = 2 tay côn/thương, `fight_each` = song thủ, `fight_empty` = quyền cước). Cần đồng bộ anim với **loại vũ khí đang cầm**, không phụ thuộc outfit. |
| **Tier 3A** | **Humanoid Khóa Character / Khuôn Mặt / BlendShape / Prop** (`tr > 10` hoặc `typeID=137`) | **`361`** (trong đó `66` clip `skill/fight`) | **KHÓA RIÊNG — Phải lọc / strip hoặc tách nhánh** | Xem bảng danh sách chi tiết bên dưới (Mục 3): chứa `b180` biểu cảm mặt, `ba008_poseAni01`, `gl_m_standA00` (`279` tr), `8` clip Unity-chan blendshape (`WAIT01..04`, `RUN00_F`...), các clip gắn đạo cụ chặt củi/nhặt đồ, và anim dính xương tà áo riêng. |
| **Tier 3B** | **Anim Khóa Rig Riêng / Quái / Ngựa / Cơ Quan (Không dùng chung Outfit Người)** | **`~175+`** | **KHÔNG MIX với Modular Humanoid** | Quái/Cơ quan/Thú cưỡi có cấu trúc xương riêng: `gl_Za001` (`16`), `gl_Za002` (`3`), `gl_Z0001` (`15`), `gl_Z0002` (`4`), `gl_Za003` (`20`), `gl_Za004` (`27` + đổi material `za004_material_replace/switch`), `be0101`/`skill_MA1204`, `be0103`/`MA1203`, `be0104`/`MA1201`, `be0105`/`MA1202`, `ev0106`/`MA1101`, `gl_za005` (`23` clip ngựa), `za009`, `za010`, `za011`, `Chicken_*`, `Snake_Atack`, `Birds_Eagle`. |
| **Tier 4** | **Rác / Rỗng / Timeline / Camera / VFX Prop** | **`~1,084`** | **LOẠI BỎ HOÀN TOÀN** | • `593` clip rỗng (`0` bindings: `Clip Parameters`, `die`/`block`/`bighurt` rỗng)<br>• `388` clip Timeline cắt cảnh (`Recorded*`, `__preview__*`)<br>• `43` clip Camera/Đèn (`Camera_special_*`, `Camera_BO_*`, `Point Light_w_an`)<br>• `~60` clip VFX/vật thể (`lotus_*`, `rock_broken_*`, `vine_*`, `petal_*`, `daoguang_*`, `wp7010a_broken_an`, `wp7023_broken_02`, `FX_wp4004a_an`, `spider_web_an`, `whip_02_an`, `Dragon_spin_attack_an`, `Phoenix_tail_fan_open`). |

---

## 3. Danh Sách Chi Tiết Các Anim Bị Khóa / Cần Cảnh Báo (Khi Modular Hóa)

### 3.1. Các clip Humanoid bất thường KHÔNG được đưa nhầm vào kho anim chung
- **Bị trói rig mặt / dáng đặc thù siêu nặng:**
  - `ba008_poseAni01` (**`864` Transform tracks**) — khóa riêng tạo dáng nhân vật `ba008`.
  - `b180_facial_expression_A01..I01`, `b180_mouth_A01..W01/Alltest`, `b180_normal01` (`21` clip, **`231` tracks**) — anim cử động miệng/cơ mặt riêng của `b180`.
  - `gl_m_standA00` (**`279` tracks**) — **TRÁNH DÙNG**; dùng `gl_m_standA01` (sạch) thay thế.
- **Chứa BlendShape (hình thái lưới cứng, gãy nếu gắn sang mặt khác):**
  - `WAIT01`, `WAIT02`, `WAIT03`, `WAIT04`, `WALK00_F`, `RUN00_F`, `JUMP00`, `WIN00` (`8` clip, `94..157` Transform + `14..26` BlendShape tracks — tàn dư demo Unity-chan, **LOẠI BỎ**).
- **Clip hiệu chỉnh / tư thế mặc định T-pose (`fix`/`skin`):**
  - Humanoid: `bb001_skin_fix01`, `bb003_skin_fix01`, `da003_skin`, `da004_skin02`.
  - Non-humanoid `4`-track fix: `ba025`, `ba033_fix`, `bc027`, `bc028`, `bd070`, `bd079`, `bd080`, `bd081`, `ad002`, `head`.
- **Clip có gắn Prop / Hành động đời sống (`12..27` extra tracks):**
  - `gl_m_chopwood01`, `gl_m_chopwood02` (rìu đốn củi), `gl_m_pickup01`, `gl_skill_single_058`, `skill_MA0502_b01*`, `gl_skill_empty_012/014*`, `gl_skill_single_005/006/007`. Khi dùng lại cho modular cần strip prop track hoặc mở socket prop tương ứng.

### 3.2. Cảnh Báo Trên `7` File Anim Đã Pack Trong HKH (`public/assets/ws3d/actors/anims/*.glb`)
- `hero_anim_thieu_lam_con.glb`, `hero_anim_thieu_lam_dao.glb`, `hero_anim_vo_dang_kiem.glb`, `hero_anim_vo_dang_quyen.glb`, `hero_anim_vo_mon_quyen.glb`, `enemy_anim_colong_hurt.glb`:
  - Các file này hiện được bake từ rig `ba026` nên mang theo **`36..110` track xương tà áo (`cloth_cloth_BL/BR/FL/FR/L/R*`, `cloth_coat_*`)**.
  - **Hệ quả modular:** Nếu lấy anim trong các GLB này chạy cho một `Outfit` khác tên xương áo (ví dụ NPC `truong_thon` dùng `wee cloth_*`), **`52` xương thân chính vẫn chạy bình thường**, nhưng tà áo của outfit mới sẽ **đứng im không bay**. Khi chuyển sang hệ thống Modular thực thụ, cần tách hoặc strip nhóm track `cloth_*` ra khỏi anim clip và thay bằng **SpringBone runtime**.
- `enemy_anim_moc_nhan_hurt.glb`:
  - Chỉ có `22` core tracks + `36` track riêng của Mộc Nhân (`cloth_chest*`, `cloth_L*`, `cloth_B*`) — **KHÓA CỨNG** chỉ dùng cho `mob_moc_nhan_za001.glb`.

---

## 4. Ma Trận Phân Loại `39` GLB Hiện Có Trong `public/assets/ws3d/actors/`

> Toàn bộ `38/39` file nhân vật người trong HKH đều dùng chuẩn xương gốc **`Bip001 Pelvis` + `Bip001 Head` + `Bip001 L/R Hand`** (`52..58` xương lõi). Điểm khác nhau nằm ở **xương phụ của Outfit/Vũ khí**.

### Nhóm A — Hero Modular Hiện Tại (Chuẩn `58` xương lõi, sẵn tách vũ khí)
- `vo_mon_nam_ba026.glb` (`170` joints = `58` lõi + `112` phụ `cloth_cloth_*`, `cloth_coat_*`, `cloth_hair_*`, `cloth_scarf_*`; mesh tách sẵn `hero_weapon_sword_geo` + `vo_mon_nam_ba026_geo` gồm `8` material).
- `vo_mon_nu_dd001.glb` (`114` joints = `58` lõi + `56` phụ `cloth_Spine`, `cloth_cloak_*`, `cloth_hair_B`; tách sẵn `hero_weapon_sword_geo` dùng `wp2001.001`).

### Nhóm B — NPC Humanoid An Toàn Để Chia Bộ `Body/Outfit` (Chỉ khác xương áo/tóc)
- **Chuẩn sạch nhất (gần như không có xương tà áo):** `npc_nghe_moc_lao_nong_bd076.glb` (`56` joints: `54` lõi + `2` `Bone061/067`, **`0` xương áo** — lý tưởng làm Base Reference).
- **`58` xương lõi + tà áo `cloth_*` / `cloak_*` / `skirt_*` chuẩn:** `npc_dao_hoa_co_nuong_ea002.glb`, `npc_ngu_doc_giao_chu_da009.glb`, `npc_ngu_doc_truong_lao_bc028.glb`, `npc_vo_dang_chan_nhan_bb046.glb`, `npc_vo_dang_chuong_mon_bc031.glb`, `npc_vo_dang_dai_hiep_bb033.glb`, `npc_tuong_quan_bd070.glb`, `npc_trinh_sat_bd058.glb`, `npc_nghe_hoa_tuu_quan_ec001.glb`, `npc_nghe_kim_tho_ren_bc002.glb`, `npc_nghe_tho_tieu_dau_bb039.glb`, `npc_thieu_lam_la_han_bd060.glb`.
- **`52..56` xương lõi (rút gọn vài đốt ngón tay hoặc bàn chân, vẫn tương thích `Bip001`):** `npc_dao_hoa_dao_chu_bc030.glb`, `npc_loi_dai_quan_bb058.glb`, `npc_ngu_doc_thieu_chu_dc001.glb`, `npc_vo_su_bb008.glb`, `npc_tap_hoa_bb001.glb`, `npc_nghe_thuy_dai_phu_bb003.glb`.

### Nhóm C — NPC / Boss / Mob Có Xương Đặc Thù Hoặc Vũ Khí/Đạo Cụ Gắn Cứng (Cần tách/clean trước khi mix Outfit)
1. **Dính vũ khí vào mesh chính (phải xóa submesh vũ khí nếu muốn cầm vũ khí khác):**
   - `boss_tam_ma_tong_su.glb` (material `Mat_SLOT_WEAPON_A_wp2013a.001`).
   - `mob_son_tac_bc003.glb` (material `Mat_SLOT_WEAPON_A_wp3001a.001` + xương bình rượu `wine_B`).
2. **Dính đạo cụ thắt lưng / lưng / tay áo đặc biệt:**
   - `npc_cai_bang_bang_chu_ba014.glb`: có hồ lô `gourd_F*` (`bd002_HuLu.001`).
   - `npc_cai_bang_truong_lao_ba015.glb` & `npc_dao_hoa_su_huynh_bd073.glb`: có `WaistCard_F*` / `WaistCloth_F*`.
   - `npc_cai_bang_de_tu_bd035.glb`, `npc_cai_bang_lao_tien_boi_ba016.glb`, `npc_cho_den_bd104.glb`: có chuỗi `rock_FL1/2*` (giáp đá/túi đá).
   - `npc_thien_co_ba005.glb`: **`222` joints** rất phức tạp (`bag_FR`, `pipe_FR` tẩu thuốc, `reel_FL`, `moustache_F` ria mép, 16 chuỗi `sleeve_L/R_*` ống tay áo rộng).
   - `npc_thieu_lam_phuong_truong_bb022.glb`, `thu_toa_bb021`, `su_gia_bb027`, `tao_dia_bb019`: dùng hệ đặt tên riêng (`back_line_bone`, `front_line_bone`, `decorate_bone`, `L/R_hand_cloth`).
   - `npc_phu_doan_bb054.glb`, `npc_thuong_hoi_bb056.glb`, `npc_truong_thon_bb018.glb`: dùng tiền tố **`wee `** (`wee belt_L/R`, `wee cloth_*`, `wee sleeve_L/R`).
   - `npc_tieu_nhi_bc022.glb`: chứa socket `ha_Hand_L/R`, **`ha_ Pelvis_B/L/R` (chú ý có dấu cách sau `ha_`)** và chuỗi `Bone001..106`.

### Nhóm D — Non-Humanoid Mechanical Rig (KHÔNG BAO GIỜ Modular Chung)
- `mob_moc_nhan_za001.glb` (`139` joints: `Gear_rotate_`, `Box_arm_L_/R_`, `Bip001 Bip001 Arm_BL*`). Chạy anim riêng biệt hoàn toàn.

---

## 5. Lợi Thế Lớn Khi Tách Modular Từ Bundle Gốc (`AssetBundles/character`)

Trong `39` GLB hiện tại của HKH, các mesh đã bị gộp thành 1 `SkinnedMesh` duy nhất để tối ưu draw call. Tuy nhiên, kiểm tra trực tiếp bundle gốc `AssetBundles/character` cho thấy:
- Hầu hết `236` nhân vật gốc **ĐÃ tách sẵn `SkinnedMeshRenderer` từng bộ phận** ngay trong prefab (`eye`: `1,698`, `hair`: `1,147`, `cloth`: `761`, `head`: `628`, `hat`: `307`, `body`: `133`, `beard/bread`: `141`, `face`: `50`, `mask`: `32`, `coat`: `20`).
- **Khuyến nghị khi bắt tay triển khai Modular chính thức:**
  1. Trích trực tiếp từ `AssetBundles/character` (giữ nguyên các mesh rời `Body`, `Head`, `Hair`, `Cloth/Outfit`, `Hat`) thay vì cắt ngược từ `39` GLB đã gộp.
  2. Bổ sung lưới da kín bên dưới áo cho `BaseBody` (nam `ba026` / nữ `dd001`) để không bị lủng bụng/vai khi mặc áo hở khác nhau.
  3. Dùng **1 Master Skeleton `Bip001`** (`58` xương lõi) + lọc chỉ **Tier 1 (`1,815` clip) + Tier 2 (`450` clip skill/fight đã strip cloth)**, kết hợp **Hướng 2 Live 3D→Pixel + Khóa 8 hướng + Nhịp 4/10/14 FPS** để giữ 100% độ mượt đổi đồ và chất Pixel HD-2D đồng nhất với Wandering Sword.
