# Phụ Lục 18A — Art Bible Chính Thức: Unified Wuxia 2.5D Cel Anime

- **Trạng thái:** ✅ Đã chốt — **`v1.1`** *(Khóa thống nhất toàn cục: **Panel C Thế Giới + Nhân Vật Anime HiDPI 256 + Làm Mờ Vật Cản Pixel-Exact**; VFX & UI giữ trạng thái đóng băng/hoãn riêng)*
- **Liên kết tham chiếu:** [README.md](./README.md) · [Chương #18 Ma Trận Sản Xuất Asset](./18-asset-production-matrix.md) · [02A Đại Thế Giới](./02a-world-towns-routes-topology.md) · [cel_anime_shaders.py](../../../tools/wuxia-sprite-pipeline/wuxia_pipeline/cel_anime_shaders.py) · [render_fullscene_cel_anime.py](../../../tools/wuxia-sprite-pipeline/render_fullscene_cel_anime.py) · [render_cel_anime_chars.py](../../../tools/wuxia-sprite-pipeline/render_cel_anime_chars.py) · [render_cel_anime_mobs.py](../../../tools/wuxia-sprite-pipeline/render_cel_anime_mobs.py) · [render_cel_anime_tieu_xa.py](../../../tools/wuxia-sprite-pipeline/render_cel_anime_tieu_xa.py)
- **Phạm vi khóa mỹ thuật:** Đồng bộ 100% giữa **Bối Cảnh Thế Giới 2.5D**, **Nhân Vật / Quái / Boss / Tiêu Xa** theo ngôn ngữ **Cel Anime sáng rõ, giữ nguyên màu gốc nhân vật**. Phần **VFX (`FROZEN`)** giữ nguyên hiện trạng cho tới khi thiết kế riêng từng kỹ năng; phần **UI / HUD (`DEFERRED`)** giữ nguyên chờ chốt riêng.

---

## 1. Bối Cảnh Thế Giới 2.5D & Kiến Trúc (`Panel C — Pure Cel Anime`)

### 1.1. Tỷ Lệ Không Gian & Góc Máy Per-Map Scouting
- **Tỷ lệ chiếu 2.5D chuẩn:** `43.39 px/m` đồng bộ với hệ tọa độ MCS `bundle.json` (`World25dZoneBuilder`, `WORLD_25D_GROUND_Y_RATIO`).
- **Góc máy (`Elev`):** Cho phép scout từng bản đồ trong khoảng **`Elev 24° – 44°`** (với `Yaw` tối ưu theo kiến trúc từng cảnh — ví dụ `Thanh Phong Thôn` giữ mặt tiền và đường lộ phía nam mở rộng, `Scene017` dùng `Yaw 0° / Elev 44°`, `Scene00_00_00` dùng `Yaw 52° / Elev 44°`) để tránh khoảng đen mép ảnh và không che khuất lối đi quan trọng.

### 1.2. Hệ Shader Emission Cel Anime (Blender 5.2)
Toàn bộ vật liệu thế giới dùng Emission Cel Shader kết hợp nâng ngưỡng tối bảo toàn sắc độ (**hue-preserving dark albedo lift**, ngăn tuyệt đối hiện tượng sạp gỗ/mái ngói bị bệt đen thành khối đặc; chi tiết trong [cel_anime_shaders.py](../../../tools/wuxia-sprite-pipeline/wuxia_pipeline/cel_anime_shaders.py)):

| Nhóm Material | `sat` | `val` | `ao_keep` | `floor` | Ramp Cel-Shade (`CONSTANT`) & Rim Light | Quy ước bề mặt |
|---|---:|---:|---:|---:|---|---|
| **`anime_env`** *(Kiến trúc, tường, sạp, đạo cụ)* | `1.18` | `1.16` | `0.15` | `0.20` | `0.00 → (0.58, 0.56, 0.80)` · `0.30 → (0.94, 0.93, 0.96)` · `0.62 → (1.06, 1.03, 0.98)`; Rim `(0.22, 0.18, 0.12)` tại `0.76` | Bóng tím-xanh mát hài hòa với nhân vật Anime; gỗ/ngói sáng rõ vân khối. |
| **`anime_ground`** *(Mặt đất, đường đá, thảm cỏ)* | `1.45` | `1.06` | `0.00` | `—` | `0.00 → (0.58, 0.62, 0.82)` · `0.32 → (1.03, 1.02, 0.95)`; `paper_mix = 0.0` | Không tẩy trắng giấy dó; cỏ xuân vẽ mảng 2 giá trị kiểu Ghibli + cụm cỏ mảnh nội khu. |
| **`anime_tree_trunk`** *(Thân cây, đốt trúc `u <= 0.275`)* | `1.18` | `0.90` | `0.45` | `—` | `0.00 → (0.46, 0.44, 0.66)` · `0.32 → (1.00, 0.98, 0.92)` | Vỏ cây nâu ấm, đốt trúc ngọc đậm tách rõ khỏi nền cỏ. |
| **`anime_tree_foliage`** *(Tán lá cutout `Alpha` liên kết)* | `1.35` | `0.92` | `0.45` | `—` | `0.00 → (0.44, 0.54, 0.76)` · `0.32 → (1.04, 1.04, 0.92)`; Rim `(0.24, 0.22, 0.10)` tại `0.76` | Giữ `val <= 0.92` tránh cháy trắng sương giá trên tán lá; giữ nguyên độ mờ lỗ thủng qua nhánh `Holdout` đúng tỷ lệ alpha. |

### 1.3. Hậu Kỳ, Đường Viền Freestyle & Bản Sắc Vùng Miền
- **Khử nhiễu tranh & độ mượt mép tile:** Áp **subtle Kuwahara `r = 3`** trên ảnh wash trước khi cắt tile, dùng **tile apron `32px`** để sai số chuyển tiếp giữa các mảnh kề nhau đạt **`<= 2.0 LSB`** (không lộ đường ghép).
- **Nét viền Freestyle nâu ấm mảnh:**
  - Đường bao chính (`silhouette`): **`#2C1C1B`** (`rgb(44, 28, 27)`, opacity `0.58`).
  - Nếp gấp khối (`crease 144°`): **`#3D2B2A`** (`rgb(61, 43, 42)`, opacity `0.22`).
  - **Luật bất biến:** **CHỈ bật Freestyle trên hình khối đặc** (nhà cửa, tường thành, cầu đá, sạp gỗ); **tuyệt đối TẮT Freestyle trên tán lá alpha-card** (thay bằng viền ngoại biên màu lục thẫm/nâu vỏ cây mảnh `1px` độ mờ ~`50%` trên lớp `trees` đã tách).
- **Không dùng giấy dó:** `0%` rice-paper weave, `0%` hiệu ứng phủ trắng kiểu thủy mặc trên nền đất.
- **Nước & Ánh sáng:** Vòng lặp nước (`waterLoop`) vẽ theo phong cách **Stylized Cel Anime** (gợn sóng phẳng sắc nét, highlight cel); đèn lồng & điểm sáng dùng `emissiveGlow` ấm vừa phải.
- **Bản sắc vùng miền (`25` bản đồ Đại Thế Giới):** Phân hóa bảng màu ánh sáng & thảm thực vật cho `5` Thành Trấn, `10` Dã Ngoại, `4` Quan Đạo, `5` Sơn Môn và `Lôi Đài Phá Cảnh` (Giang Nam tươi ấm, Trung Nguyên đá xanh-nâu trầm, Hắc Thủy u lam-tím sẫm, Đào Hoa Đảo hồng ngọc) nhưng vẫn giữ cùng hệ shader Cel Anime thống nhất.
- **Hợp đồng WebGL Runtime & Pixel-Exact Occluder Fade:**
  - `manifest.json` (`1.0.0-wuxia-map`), `living-layers.json` (`1.0.0-wuxia-living-layers`), `bundle.json` (đa giác điều hướng đẳng cấu MCS).
  - Tất cả PNG nền, tile (`terrainTiles`) và `depthLayers` giữ kích thước **`<= 2048px`** mỗi cạnh; hủy texture `living:*` và `zone_terrain_*` khi chuyển vùng để bảo toàn VRAM.
  - **Làm mờ vật cản theo điểm ảnh thật (`Pixel-Exact Foreground Occluder Fade`):** `WorldLivingLayersController` trích sẵn alpha mask tỷ lệ `1/4` (`alpha >= 96`) cho từng `depthLayer`; khi thân nhân vật (`5` điểm kiểm tra quanh cơ thể) chạm phần đục thật của mái nhà, tán cây hoặc vách đá phía trước (`y < footY`), chính vật cản đó tự mờ mượt về **`alpha 0.38–0.42`** (áp dụng cả với công trình/vách `fadeBehind: false` ở `0.38`). **TUYỆT ĐỐI KHÔNG dán lớp phủ silhouette đổi màu lên nhân vật.**

---

## 2. Nhân Vật, Quái Vật, Boss & Tiêu Xa (`HiDPI 256×256`)

- **Hợp đồng Sprite Pack (`1.0.0-wuxia-sprite`):**
  - Độ phân giải **`256×256`** mỗi ô (`cellSize: 256`, `displayScale: 0.5`, lọc `LINEAR`, tốc độ `24–30 fps`, kích thước sheet WebGL **`<= 4096px`**).
  - Điểm đặt chân chuẩn **`footPivot: { x: 0.5, y: 0.8582 }`** (riêng xe Tiêu Xa `prop_tieu_xa` giữ `{ x: 0.5, y: 0.6982 }`).
  - Đủ **`8` hướng la bàn** (`south`, `south-east`, `east`, `north-east`, `north`, `north-west`, `west`, `south-west`) × **`7` pose chuẩn**: `idle`, `walk`, `run`, `attack`, `hurt`, `die`, `rest` (**tuyệt đối KHÔNG dùng tên `meditate`**).
  - Quy tắc ưu tiên lớp: **luôn ưu tiên `entry.composite`** trước khi fallback ghép `entry.layers` (`body`, `head`, `weapon`).
- **Shader & Hậu kỳ Nhân Vật (`anime` + `anime_char_post` trong [cel_anime_shaders.py](../../../tools/wuxia-sprite-pipeline/wuxia_pipeline/cel_anime_shaders.py)):**
  - **Blender shader `anime` (`Freestyle OFF`):** `sat = 1.30`, `val = 1.18`, `ao_keep = 0.0`, ramp 2 bước `(0.00 → (0.64, 0.58, 0.86) | 0.32 → (1.05, 1.02, 1.00))` + rim ấm `(0.42, 0.34, 0.24)` tại `0.70`. Riêng **Mộc Nhân `mob_moc_nhan_za001`** khóa tông **gỗ tuyết tùng / thông vàng ấm**, không xám thép.
  - **Hậu kỳ `anime_char_post`:** viền ngoại biên **`1px` tối theo sắc độ cục bộ** (`spread * 0.32 + (40, 18, 22) * 0.5`), nét chi tiết nội tiếp **Sobel `> 190` nhân `0.55`**, glow mềm **`10%` Gaussian `r = 3`**, tăng nhẹ bão hòa **`1.06`**, giữ alpha gọn không lem viền đen; nhân vật giữ 100% màu sắc gốc khi di chuyển.
- **Bóng tiếp đất (`Contact Shadow`):** Sắc **tím lạnh `#2C2642`** (`rgb(44, 38, 66)`, fallback ellipse `alpha 0.34`), mềm dưới bàn chân/bánh xe.
- **Ô Trang Bị #7 (`mount`):** Giữ chế độ **thuần chỉ số + tốc độ chạy (`moveSpeed`)** trên bộ — không sản xuất animation cưỡi ngựa.

---

## 3. VFX Chiến Đấu & Dẫn Lộ (`FROZEN`)

- **Trạng thái hiện tại:** **`FROZEN — giữ nguyên hiện trạng hiện tại, không tự động thay đổi cho tới khi làm riêng từng kỹ năng.`**
- **Nền hiện hành đang đóng băng (`Wave 1 baseline`):**
  - Toàn bộ flipbook VFX (`vfx_slash_basic`, `vfx_wind_strike`, `vfx_qinggong_dash`, `vfx_wuxing_burst`) giữ `blendMode: "NORMAL"`, `sampling: "LINEAR"`.
  - Bảng màu Ngũ Hành (`ELEMENT_COLOR_TABLE`), ground telegraph `#C42430` có viền lót `#1C1522`, và `GuidingWindVfxRenderer` (`#1FA8C4` / `#D48A14`) giữ nguyên không sửa đổi cho tới khi có đặc tả thiết kế từng kỹ năng.
  - Xử lý che khuất dùng hoàn toàn **Pixel-Exact Foreground Occluder Fade** ở Mục 1.3 (`alpha 0.38–0.42`, không có silhouette overlay trên nhân vật).

---

## 4. Giao Diện UI / HUD Theme

- **Trạng thái hiện tại:** **`DEFERRED — Giữ nguyên UI hiện tại, chờ chủ dự án chốt riêng.`**
- Không chỉnh sửa bố cục, bảng màu CSS, hay các thành phần `.vue` (`SectPanel.vue`, `SectEnrollCard.vue`, HUD, Drawer) trong phạm vi Wave 1. Mọi thay đổi mỹ thuật UI/HUD sẽ có bản chốt thiết kế riêng sau khi hoàn tất đồng bộ Cel Anime trong thế giới 2.5D.
