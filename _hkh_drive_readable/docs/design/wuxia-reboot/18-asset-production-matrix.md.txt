# 18 — Ma Trận Khớp & Sản Xuất Asset 3D WS3D (`5` Phái · Quái JX1 · Gia Viên 3D · 13 Minh Ký · Audio Flow) (`v3.1.1`)

> **Phiên bản:** `v3.1.1 — Unified Wuxia` | **Tham chiếu code:** `tools/wuxia-sprite-pipeline/`, `tools/map-creation-studio/`, `src/game/ws3d/` | **Liên chương:** [18A — Art Bible Cel Anime](./18a-art-bible-anime-cel.md), [02A — Quy hoạch Thế Giới](./02a-world-towns-routes-topology.md), [08 — 6 Khóa Vũ Khí](./08-martial-arts-combat-heart-methods.md), [17 — 5 Môn Phái](./17-martial-sects-kim-dung.md), [20 — Tiểu Viện & 6 Lục Nghệ](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Tiêu Chuẩn Kỹ Thuật Đã Khóa & Lộ Trình Asset (Dev/Beta vs Thương Mại)

- **Engine 3D duy nhất (`v3.1.1`):** Toàn bộ bản đồ WS3D (`46.0 × 28.52 px/m`), `59` NPC Nhàn Du, `24+` kỹ năng 3D, **Tiểu Viện Gia Viên 3D (`tieu_vien_gia_vien`)** và **Khảo Nghiệm Phá Cảnh 3D (`arena_breakthrough_dais`)** chạy trên **Three.js WS3D** (xóa hoàn toàn `Phaser 2D` & `vfx-spatial` `7.764 LOC`).
- **Chuẩn Sprite Pack (`1.0.0-wuxia-sprite`):** HiDPI `256×256` (`displayScale: 0.5`, `LINEAR`, `24–30 fps`, WebGL `<= 4096px`), `footPivot = { x: 0.5, y: 0.8582 }`, `8` hướng × `7` pose (`idle, walk, run, attack, hurt, die, rest` — NEVER `meditate`), luôn ưu tiên `entry.composite`.
- **Ràng buộc Bất Biến Xương cho Gacha Ngoại Trang (`Full Model Swap`):** Mọi model ngoại trang 3D Gacha bắt buộc giữ nguyên hệ xương chuẩn **`Bip001`** và socket vũ khí **`ha_Hand_R`** (và `ha_Hand_L` cho vũ khí hai tay) để tương thích 100% toàn bộ `hero_anim_*.glb` và 6 loại vũ khí (`kiem / dao / con / quyen / amkhi / amluat`) mà không gãy retargeting!
- **Chiến lược bản quyền 2 giai đoạn:**
  - **Dev / Beta nội bộ:** Tận dụng kho Cổ Long (`8` AssetBundles, `21.584` entries) & Wandering Sword trên Cloud (`WUXIA_BUNDLES_DIR`, không dùng đường dẫn cứng Windows) cùng `20` WAV `vsk:` (`Dev-only`) để kiểm chứng gameplay 3D.
  - **Thương mại hóa:** Chủ dự án tự thiết kế UI (`OWNER-DESIGNED`); thay toàn bộ icon/texture/mesh có rủi ro bản quyền bằng bộ **SVG/2D sạch + reskin Colab HD-2D + `100%` âm thanh Google Flow Music (`source: "google-flow:"`)**.

---

## 2. Các Quyết Định Sản Xuất Đã Khóa (`AGENTS.md` §3 & `v3.1.1`)

1. **Thú Cưỡi (`mount` — Ô #7):** Nhân vật chính Phàm Nhân (`hero_mortal_auth`, `~1.55 m`) hỗ trợ **cưỡi ngựa 2 lớp tách riêng** (`QT33` đứng, `QT61` bước, `QT34` phi; Z-order `D` ngựa trước người / `L,R,U` người trước ngựa): tự động lên ngựa ngoài chiến đấu khi đã sở hữu Thú Cưỡi (`mountTier >= 1`), tự động xuống ngựa khi vào chiến đấu / điều tức / tương tác trạm Gia Viên, kèm **nút bật/tắt cưỡi ngựa trên HUD (`btn-toggle-mount`, phím `[H]`)**.
2. **Tiêu Xa (`ed081.obj` — Hộ Tiêu PvE):** Dùng prop `ed081.obj` tách bánh xoay `4–6` frame + nhún thân + phất cờ Tiêu Cục 8 hướng phục vụ `4` Tuyến Quan Đạo PvE.
3. **Bỏ Asset Thần Binh Bản Mệnh — Chỉ giữ `ws3dFloatingSwordHalo.ts` cho riêng *Kiếm Chỉ* Võ Đang:** Không sản xuất kiếm bay Thần Binh hay Lò Đúc Thần Binh (Ch. #13 đưa Thần Binh vào `legacy/`).
4. **Hệ Icon Sạch 2D/SVG & Tài Sản UI/3D Wave 36 (`v3.3`):**
   - **`16` Bìa Sách Tâm Pháp Thư Pháp Ông Đồ (`public/assets/ui/wuxia-ui/xinfa/books/<scrollId>.png`):** `256×256` RGBA khâu gáy độc bản cho từng quyển trong `16` Tâm Pháp sống, tiêu đề render bằng font `UTM-Ong-Do-Gia-Regular.ttf` (`scripts/ui/generate_xinfa_ong_do_books.py`).
   - **`6` SVG 9-Slice Sạch Không Sọc (`public/assets/ui/wuxia-ui/controls/`):** `btn9-{primary,secondary,danger,pressed}.svg` (`240×64`, `border-image-slice: 18 26 fill`) và `slider-{track,fill}-clean.svg` (`240×24`, `0 18 fill` / `0 14 fill`), loại bỏ `100% 100%` stretch.
   - **`28` GLB Mô-Đun Trang Phục & Tóc (`public/assets/ws3d/modular/manifest.json`) + `6` GLB Vũ Khí (`public/assets/ws3d/weapons/`):** `18` y phục + `10` tóc (`+2M` `hair_ba001`/`hair_ba018` + `+2F` `hair_da002`/`hair_db005`, PNG alpha đầy đủ trên `19` vật liệu `MASK`, không trùng xương `FL1`/`FL2`) ghép thành **`12` diện mạo cố định theo `6` Xuất Thân × Nam/Nữ**; bổ sung vũ khí 3D thật **`wp_flute.glb`** (`hidden_flute`, `ha_Hand_R`) & **`wp_dagger.glb`** (song đoản đao `dual_dagger`, `ha_Hand_R`/`ha_Hand_L`).
   - **`13` Ấn Triện Minh Ký** (`chien, kiem, the, tam, tinh, khi, dan, tuu, cam, thao, hiep, tieu, duyen` — chuẩn thư pháp `128×128` SVG/PNG trong suốt).
   - **`6` Biểu Tượng Lục Nghệ** (`cong_tuong, y_thuat, doc_thuat, tuu_nghe, cam_nghe, ky_nghe`) & **`5` Huy Hiệu Thiên Hướng** (`yin, rou, yang, gang, du`) + biểu tượng **3 Quỹ** (`Hoạt Lực / Tinh Lực / Thể Lực`) + ấn **`vo-hoc.png`**.
5. **Hợp đồng 3D VFX Zero-GC (`Ws3dVfxLayer`):** Xóa `Ward` / `reaction_burst` / màu Ngũ Hành cũ; dùng pooled shader 3D (`<= 1` texture sheet `512px` / Thiên Hướng) cho **5 Vực Thiên Hướng (`150`, gồm Độc Vực)**, **Hộ Thuẫn `HU_DUN`**, **`EXCHANGE_PIANXIANG`** (vòng chuyển hệ quanh chân), **Quán Thông / Áo Nghĩa**, và **6 Hào Quang JX1**.

---

## 3. Ma Trận Khớp `5` Môn Phái Theo `5 Thiên Hướng` & `6 Khóa Vũ Khí` (`17B` – `17F`)

*(Cập nhật `ws3dActorUi.ts` dùng đúng 6 khóa chuẩn `kiem / dao / con / quyen / amkhi / amluat` thay `spear_staff / saber / sword` cũ!)*

| Môn Phái (`5 Thiên Hướng`) | Nhân Vật & NPC Khớp Kho Cổ Long | Binh Khí (`WeaponType`) & Stance Rig | VFX Chiêu Thức & Cơ Chế Đặc Thù |
|---|---|---|---|
| **1. Thiếu Lâm Tự**<br>*(`Cương · Dương` · [17B](./17b-sect-01-thieu-lam.md))* | Tăng nhân/La Hán `bd030/035/044/060/061`; Cao tăng `bb021/022/025/034`; Đồng/Mộc Nhân `za001` + `za002`. | • **`quyen`:** `empty` (Thủ Sáo/Tay Không).<br>• **`con`:** `wp4004b/4002a` + `both` (`gl_skill_both_012` `[Q]`).<br>• **`dao`:** `wp3` + `single`. | • **Phật Quang / `HU_DUN`:** `[GL-FX]` `bell`, `hand_golden_ring` + `[FLOW-V2V]` chuông vàng.<br>• **Sư Tử Hống / Phần Thiên Đao:** `[FLOW-V2V]` chưởng vàng/hỏa kình.<br>• **Lệ Khí Phản Phệ:** `[PROC]` aura đỏ sẫm cảnh báo. |
| **2. Võ Đang Phái**<br>*(`Nhu · Dương · Thái Cực` · [17C](./17c-sect-02-vo-dang.md))* | Đạo trưởng `bb007/011`, `bd079/082`; **Trương Tam Phong** `180_male_old`; Nữ `da*/dd001`. | • **`kiem`:** `wp2` + `single` + `castloop` (và `ws3dFloatingSwordHalo` riêng cho *Kiếm Chỉ*).<br>• **`quyen`:** `empty`. | • **Thái Cực (`EXCHANGE_PIANXIANG`) & `[2] W` / `[Q]`:** `[FLOW-V2V]` vòng Âm–Dương thủy mặc + `[GL-FX]` `bagua_ground_pp`.<br>• **Bắc Đẩu Thất Tinh:** `[PROC]` 7 đường kiếm nối Cờ Ấn & đồng đội. |
| **3. Ngũ Độc Giáo**<br>*(`Độc · Âm` · [17D](./17d-sect-03-ngu-doc.md))* | Hắc y `bd009..016`, `bd058/062`; Nữ `dc001`, `fa002` (LUT tím-lục). | • **`amkhi`:** Châm/phi tiêu tĩnh (`wp5025a`, `wp6011` gắn `ha_Hand_R` + `fight_shoot_*`); riêng **Roi/Thiết Câu (*Kim Xà Tỏa Hồn*)** dùng cán tay tĩnh `wp5008a` gắn `ha_Hand_R` + **dây roi/xích `[PROC]` 3D ribbon** *(không cần xương mềm phức tạp trên GLB!)*.<br>• **`quyen`:** `empty`/`each`. | • **5 Cổ Ấn & Độc Vực `150`:** `[FLOW-V2V]` ổ rắn & sương Băng Tàm + `[GL-FX]` `26` poison + shader Độc Vực zero-GC.<br>• **Thiết Câu Câu Hồn:** `[PROC]` xích kéo + `[GL-FX]` `chain_*`. |
| **4. Đào Hoa Đảo**<br>*(`Âm · Nhu` · [17E](./17e-sect-04-dao-hoa-dao.md))* | Công tử/Ẩn sĩ `ba019/032`; Hiệp nữ `da007/009`, `dd001`, `fa002`. | • **`amluat`:** Ngọc Tiêu `wp7012` + `gl_m_flute01` / `gl_m_zither01` (xuất GLB & clip `walk_flute` ở Wave 3).<br>• **`quyen` / `amkhi`:** `empty` / `wp6018` *(chiêu Đạn Chỉ tách rõ khóa vũ khí trên từng chiêu)*.<br>• **`kiem`:** `wp2`. | • **Bích Hải Khúc:** `[GL-FX]` `circle_sound_wave_w*` + `[FLOW-V2V]` sóng triều thủy mặc.<br>• **Bát Quái `8` Cửa & `EXCHANGE_PIANXIANG`:** `[PROC]` đĩa trận `Sinh/Khai` vs `Tử/Kinh Môn`.<br>• **Ảo Ảnh & Hoa Ảnh:** `[GL-FX]` `54` cánh hoa. |
| **5. Cái Bang**<br>*(`Cương · Dương` · [17F](./17f-sect-05-cai-bang.md))* | Khất cái `Ô Y` (`bc008/024`, `bd023/035/036`); `Tịnh Y` (`ba*/bb*`); Bang chủ (`aa002/ba026`). | • **`quyen`:** `empty` + Hồ lô `wp7023` + chén rượu `wp7008`.<br>• **`con`:** `wp4002a/004b` + `both`. | • **Hàng Long & Long Ngâm Bộc Hỏa:** `[FLOW-V2V]` Rồng Dương Kình + `[GL-FX]` `aa003_*_fire`.<br>• **Vùng Dương Viêm `4s`:** `[GL-FX]` `61` fire.<br>• **Thiên Hạ Vô Cẩu:** `[GL-FX]` `116` wind 360°. |

---

## 4. Ma Trận Quái Vật, Tiểu Viện 3D (`6` Lục Nghệ) & `4` Đợt Sản Xuất

- **Quái & `5` Đại Boss Hoàng Kim ([11A](./11a-bestiary-mobs-bosses-jx1.md)):** Đủ hình người (`bc/bd/ad`), Cơ quan (`za001..004`), Boss (`aa001..005`, `ba025`, `bd079`, `180_male_fat/old`) gắn hào quang **5 Thiên Hướng** + bổ sung mới **Độc Xà & Độc Thiềm** trước Wave Ô Nham.
- **Tiểu Viện Gia Viên 3D (`tieu_vien_gia_vien`) & `6` Lục Nghệ (`Quỹ Hoạt Lực` — Batch Static Meshes Chống Quá Tải Draw-Call):**
  - **Vườn Rau/Dược:** `3` mesh giai đoạn sinh trưởng (*Mầm → Đang Lớn → Chín Sáng*) + cuốc `wp4010a`.
  - **Ao Cá:** Mặt nước shader gợn sóng + cầu gỗ + phao/cá nhảy + `Lake01.wav` *(Dev-only -> Flow)*.
  - **Sân Tằm:** Khay tằm `za009` (`2` trạng thái *Nuôi / Thu Tơ*) + cây dâu.
  - **Tửu Phường (`Tửu Nghệ`):** Giá chum rượu & lò chưng cất `wp7005/7008/7023` (*Đang Ủ / Đã Chín*).
  - **Trạm Chế Tác & Đình Cầm Kỳ:** Lò Rèn nhỏ (`wp7006/7007`, `ed055`), Dược Lư (`ed19/20`), Cổ Cầm (`gl_m_zither01`), Bàn Cờ (`ed069`), Tiêu Xa PvE (`ed081.obj`).
  - **Gộp Static Batching:** Gộp các prop tĩnh trong `gia_hung` (`2,777` staticActors) và `tieu_vien_gia_vien` theo material để giữ ổn định `60 FPS` kể cả khi có `1–2` bạn ghé thăm (`coop_instance`).
- **Âm thanh thương mại:** `100%` BGM/Ambient/SFX bằng **`Google Flow / Flow Music` (`25,000 credits/mo` ONLY)**, chuẩn EBU R128 (`-16 / -20 / -12 LUFS`).
- **`4` Đợt sản xuất:**
  - **Wave 1:** `Vô Môn` + `Thiếu Lâm` + `Thủy Vân` + **Tiểu Viện 3D & 6 Lục Nghệ** + `13` icon Minh Ký + `ed081` Tiêu Xa PvE + BGM Flow Music đợt 1.
  - **Wave 2:** `Võ Đang` + `Cái Bang` + `Trung Châu` + Quan Đạo PvE + `[FLOW-V2V]` Thái Cực, Hàng Long & 5 Vực Thiên Hướng.
  - **Wave 3:** `Ngũ Độc` + `Đào Hoa Đảo` + `Lâm An` + `Ô Nham` + Độc Xà / Độc Thiềm + `wp7012` Ngọc Tiêu (`walk_flute`) & `wp5025a` + `[PROC]` xích roi `wp5008a`.
  - **Wave 4:** `Tương Dương`, `5` Đại Boss Hoàng Kim, Tứ Tượng Đại Boss, Gacha Ngoại Trang Full Model Swap (`Bip001` `5` phẩm), hoàn thiện OST Flow Music.
