# Phụ Lục 18A — Art Bible Chính Thức: Unified Wuxia Cel Anime & WS3D (`v3.4`)

> **Phiên bản:** `v3.4 — Gate 11 Pure-2D v4` | **Tham chiếu code:** `tools/wuxia-sprite-pipeline/wuxia_pipeline/cel_anime_shaders.py`, `src/game/ws3d/` | **Liên chương:** [README](./README.md), [18 — Ma Trận Asset](./18-asset-production-matrix.md), [02A — Quy Hoạch Thế Giới](./02a-world-towns-routes-topology.md), [10 — 5 Thiên Hướng](./10-combat-pipeline-stats-elements.md).

---

## 1. Bối Cảnh Thế Giới & Kiến Trúc (`Three.js WS3D` + Cel Anime Shading)

### 1.1. Tỷ Lệ Không Gian & Góc Máy Chuẩn WS3D (`v3.1.1` — Đóng Lệch `43.39` vs `46.0`)
- **Tỷ lệ chiếu chuẩn thống nhất 100% với code WS3D (`ws3dSchema.ts`, `compile_ws3d_maps.py`, `ws3dWalkableClearance.test.ts`):** **`46.0 × 28.52 px/m`** đồng bộ hoàn toàn với MCS `bundle.json` và lưới `heightfield.json`.
- **Góc máy thực chiến WS3D:** Camera Telephoto **`23.09° / 20.6°`** (`ws3dHostInput.ts`) kết hợp độ nghiêng scouting per-map (`Elev 24°–44°` khi dựng tile/bake cảnh Blender trong Map Creation Studio).

### 1.2. Hệ Shader Emission Cel Anime (Blender 5.2 LTS & `ws3dCelShader.ts`)
Toàn bộ vật liệu thế giới dùng Emission Cel Shader kết hợp **hue-preserving dark albedo lift** ([cel_anime_shaders.py](../../../tools/wuxia-sprite-pipeline/wuxia_pipeline/cel_anime_shaders.py)):

| Nhóm Material | `sat` | `val` | `ao_keep` | `floor` | Ramp Cel-Shade (`CONSTANT`) & Rim Light | Quy ước bề mặt |
|---|---:|---:|---:|---:|---|---|
| **`anime_env`** *(Kiến trúc, tường, sạp, Gia Viên)* | `1.18` | `1.16` | `0.15` | `0.20` | `0.00 → (0.58, 0.56, 0.80)` · `0.30 → (0.94, 0.93, 0.96)` · `0.62 → (1.06, 1.03, 0.98)`; Rim `(0.22, 0.18, 0.12)` tại `0.76` | Bóng tím-xanh mát hài hòa với nhân vật Anime; gỗ/ngói sáng rõ vân khối. |
| **`anime_ground`** *(Mặt đất, đường đá, cỏ, luống vườn)* | `1.45` | `1.06` | `0.00` | `—` | `0.00 → (0.58, 0.62, 0.82)` · `0.32 → (1.03, 1.02, 0.95)`; `paper_mix = 0.0` | Không tẩy trắng giấy dó; cỏ xuân & đất vườn vẽ mảng 2 giá trị sáng rõ. |
| **`anime_tree_trunk`** *(Thân cây, đốt trúc)* | `1.18` | `0.90` | `0.45` | `—` | `0.00 → (0.46, 0.44, 0.66)` · `0.32 → (1.00, 0.98, 0.92)` | Vỏ cây nâu ấm, đốt trúc ngọc đậm tách rõ khỏi nền cỏ. |
| **`anime_tree_foliage`** *(Tán lá cutout `Alpha`)* | `1.35` | `0.92` | `0.45` | `—` | `0.00 → (0.44, 0.54, 0.76)` · `0.32 → (1.04, 1.04, 0.92)`; Rim `(0.24, 0.22, 0.10)` tại `0.76` | Giữ `val <= 0.92` tránh cháy trắng trên tán lá; giữ lỗ thủng qua nhánh `Holdout`. |

### 1.3. Hậu Kỳ, Viền Mảnh & Occluder Trong WS3D
- **Bake Blender offline (nếu dùng tile):** Kuwahara `r = 3`, Tile apron `32px` (sai số `<= 2.0 LSB`), Freestyle nâu ấm `#2C1C1B` (`0.58`) chỉ bật trên khối đặc.
- **Runtime WS3D (`ws3dPostPipeline.ts`, `Ws3dWorldHost.ts`):** Texture `<= 2048px`; giải phóng VRAM vùng cũ qua `Ws3dAssetCache`; dải DoF sắc nét mở rộng **`±11.0m`** (`farRadiusPx = 4.8`), tia nắng thể tích **Nostra Volumetric Sunbeams** (`VolumetricGodrayPass`, fading về `0` khi mưa/đêm), tắt tự-đổ-bóng chéo trên tán cây thật (`receiveShadow = false`, giữ `castShadow = true` & tách homonym cột trụ), `bounceLight` đối nắng; che khuất nhân vật sử dụng **Bayer Occlusion Dither kết hợp bóng hình Ngọc Bích X-Ray `#5ce8cc`** (tắt/bật DoF qua `setDofEnabled` trong Settings).

---

## 2. Nhân Vật, Quái Vật, Boss, Gacha & Tiêu Xa (`Pure-2D Rig2D v4` & `Level B Sprite`)

- **Kiến trúc Pure-2D Rig2D `v4` (`4.0.0-colong-rig2d`):**
  - **2 Anh Hùng Mô-đun (`kind: "actor"`, `vo_mon_nam_ba026` / `vo_mon_nu_dd001`, `2` bank `R2D3`):** Kết xuất offscreen `208×208` trên target **`HalfFloatType` Raw FBO** (`NearestFilter`, khử banding dải tối), ép viền mực `#1b1613` (`uTexelSize` theo `manifest.resPx`), cache FBO độc lập theo slot (không re-bake 60Hz khi có nhiều nhân vật), tự động resize `quadGeo` khi đổi `packId`, gộp `28` mô-đun (`18` y phục + `10` tóc có `poseOverrides`) và **cả `5` vũ khí** (`wp2001a_sword`, `wp3001a_saber`, `wp4002a_staff`, `wp_dagger`, `wp_flute`) với neo **`bladeSpanBind`** đủ 8 hướng, giữ `ws3dRig2dAfterimages` camera tại `(0,0,5)` và `idle_relaxed_03` khi `< 30% HP`.
  - **37 Thực Thể Toàn Thân (`kind: "sheet"`, `Ws3dRig2dSheetRenderer` — 34 NPC + 2 Mob + 1 Boss):** Kết xuất trực tiếp từ `.sheet.json` (`framesDir` + `frames3d` mm -> world sockets, **0 offscreen FBO**, Jade X-Ray cho Boss).
  - **Chiếu Sáng Thế Giới Thời Gian Thực (`uSceneLightColor`, `uSceneSunBoost`):** Billboard nhân vật nhận ánh sáng bình minh / trưa / hoàng hôn / đêm / mưa từ `Ws3dDayNightState`, giữ mực viền `#1b1613` sạch tuyệt đối và soft-knee chống cháy bloom `> 1.0`.
  - **Scene 01B Creation Bust (`384×384` phẳng sắc nét):** `22` bust (`bustSpanM: 1.92`, `bustCamCenterY: 1.12`), khung `CharacterCreationHeroStage.vue` phẳng tuyệt đối (`0` `rotateY/X`, `0` `scale()`, `0` `drop-shadow` lên canvas), giữ mặt nạ mờ đáy và đồng bộ frame-0.
- **Sprite Pack dự phòng (`1.0.0-wuxia-sprite` — jsdom / fallback):** `256×256` (`displayScale: 0.5`, `LINEAR`, `24–30 fps`, WebGL `<= 4096px`), `footPivot: { x: 0.5, y: 0.8582 }` (`prop_tieu_xa` `{ x: 0.5, y: 0.6982 }`), `8` hướng × `7` pose (`idle, walk, run, attack, hurt, die, rest` — **KHÔNG dùng `meditate`**), luôn ưu tiên `entry.composite`.
- **Shader (`anime` + `anime_char_post`):** `sat = 1.30`, `val = 1.18`, `ao_keep = 0.0`; Mộc Nhân `za001` khóa tông gỗ tuyết tùng vàng ấm; bóng tiếp đất tím lạnh `#2C2642` (`alpha 0.34`).
- **Ô `#7 mount`:** Giữ chạy bộ + `moveSpeed` (0 anim cưỡi ngựa).

---

## 3. VFX Chiến Đấu 3D (`Ws3dVfxLayer`) & Bảng Màu `5 Thiên Hướng`

- **Quy chuẩn `v3.1.1`:** Các hiệu ứng kỹ năng 3D hiện có giữ nguyên (`FROZEN` đối với các kit đã duyệt); mọi hiệu ứng mới của `v3.1.1` (**5 Vực Thiên Hướng `150`**, **Độc Vực**, **Hộ Thuẫn `HU_DUN`**, **`EXCHANGE_PIANXIANG`**, **Quán Thông / Áo Nghĩa**) triển khai bằng **3D mesh/shader pooled zero-GC** trong `Ws3dVfxLayer.ts` (`<= 1` texture sheet `512px` mỗi hệ), xóa hoàn toàn màu Ngũ Hành / thanh `Ward` cũ.
- **Bảng màu `5 Thiên Hướng` + `Điều Hòa`:**
  - **Cương (`gang`):** Vàng hổ phách | **Nhu (`rou`):** Bích lam | **Dương (`yang`):** Chu sa | **Âm (`yin`):** Hàn thanh | **Độc (`du`):** Tử lục | **Điều Hòa / `EXCHANGE_PIANXIANG`:** Bạch ngọc Thái Cực.
  - Ground telegraph `#C42430` viền `#1C1522`; mọi VFX 3D tuân thủ kỹ năng `.agents/skills/ws3d-vfx-shader-craft/SKILL.md` (`Ws3dPostPipeline` linear HDR, `toneMapped: false`, ngưỡng `UnrealBloomPass` `1.0`, `samples: 0` `fwidth` AA, tia điện `24fps`); dẫn đường `[F]` dùng **`Kim Tuyến Dẫn Lộ` Wave 37** (duy nhất `1` mesh `WS3D_KimTuyenThread`, nối trọn tuyến `<= 180m` bằng centripetal Catmull-Rom `alpha=0.5`, sợi mảnh vàng tinh khiết `fwidth` AA + xung điện vàng HDR `24fps` mỗi `5.2s` & `[F]`, **`0` cột sáng/vòng ấn/beacon/motes**); thời tiết gió & lá bay ngẫu hứng tách riêng trong **`Ws3dAmbientWindWeather`** (`4–6s` gió / `25–45s` lặng, hướng khóa lúc sinh); chiến bại/dịch chuyển dùng bóc tách-tái tạo hình trụ proxy `256×256` (`ws3dPlayerDissolve.ts`: `#ffffff`/`#eab64d` peel & `#ffffff`/`#82ebd0` reform) + vòng quét / Ấn Khởi Hành `650ms` / Cột Sáng Đáp `1350..1650ms` (`ws3dTravelRespawnVfx.ts`) và màn che 2 chế độ `WorldZoneTransitionCurtain.vue` (`burn` + `cloud-blossom`).

---

## 4. Giao Diện UI / HUD Theme & Icon Sạch

- **Trạng thái hiện tại:** **`OWNER-DESIGNED — Chủ dự án tự thiết kế & dựng giao diện thẩm mỹ.`** Các hệ thống lõi xuất đầy đủ 7 cụm State Contract tự giải thích (Ch. #04) kèm bộ icon tối giản sạch cho **`13` Ấn Triện Minh Ký**, **`6` Lục Nghệ**, **`5` Thiên Hướng**, và **`3` Quỹ (`Hoạt Lực / Tinh Lực / Thể Lực`)**.
