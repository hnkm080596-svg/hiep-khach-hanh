# Wuxia Level B (`128px`) Sprite & Video-to-VFX Pipeline

Pipeline đóng gói nhân vật võ hiệp 3 lớp (**Body + Head/Hair/Hat + Weapon**) dùng **Blender Depth-Holdout**, **120 Hz Verlet Cloth**, **Upper/Lower Body Blend (`walk_flute`)**, **0-KB Palette LUT**, chuyển đổi **Video/GIF/Frame -> Phaser VFX Flipbook**, và cầu nối xem thử trực tiếp trên **Map Creation Studio (`RuntimePreviewScene`)**.

---

## 1. Cấu trúc thư mục

```text
game/tools/wuxia-sprite-pipeline/
  config.example.json              # Mẫu cấu hình đường dẫn máy cục bộ (không commit secret/AssetBundle)
  unity/Editor/BakeWuxiaShowcase.cs# Unity Editor PlayableGraph + Verlet Cloth + GLB baker
  wuxia_pipeline/
    constants.py                   # Hằng số chuẩn Level B, bảng yaw 8 hướng, footPivot, config loader
    level_b_core.py                # Premultiplied BOX downsample, binary alpha, sel-out 1px, LUT, manifest 1.0.0-wuxia-sprite
    pbr_utils.py                   # Giải nén DXT5nm normal map & Mask Map Unity
    vfx_flipbook.py                # Tách alpha VFX (luma-add / ink-white / alpha-normal) -> Flipbook Phaser
  extract_pbr.py                   # Trích xuất bản đồ PBR upright từ source/AssetBundle
  extract_nonreadable_extras.py    # Trích xuất mesh tĩnh/phụ (vũ khí, nón, sáo wp7012) qua UnityPy
  render_modular_blender.py        # Render Blender 5.2 EEVEE 8 hướng + ShaderNodeHoldout
  pack_level_b.py                  # Đóng gói layer 128px, sprite strips ngang & manifest.json cho MCS/Phaser
  video_to_vfx_flipbook.py         # CLI chuyển Video AI / GIF / PNG sequence -> VFX Flipbook Phaser
  docs/EFFECTS_BUNDLE_SURVEY.md    # Báo cáo khảo sát thực nghiệm bundle effects (779.6 MB)
  tests/test_wuxia_pipeline.py     # Bộ test Python thuần trên dữ liệu tổng hợp (không cần Unity/Blender)
```

---

## 2. Hằng số & bất biến kỹ thuật đã khóa

- **Level B Pixel Contract:** render raw `256x256` -> premultiplied BOX `128x128` -> **binary alpha `{0, 255}`** -> tối đa `32–36` màu/slot, **không dither** -> **chỉ vẽ 1 nét viền sel-out `1px` sau khi ghép composite 3 lớp** (không vẽ viền trùng trên từng layer con).
- **8-Direction Compass Yaw (Blender Z-rot trên rig `+Y = North`):**
  `south: 180`, `south-east: -135`, `east: -90`, `north-east: -45`, `north: 0`, `north-west: +45`, `west: +90`, `south-west: +135`.
- **Camera Orthographic Framing:** `ortho_scale = 2.95`, `cam_pitch_deg = 60.0`, `cam_target_z = 1.22` (`1.15` cho nhạc khí), `footPivot = { x: 0.5, y: 0.8582 }`.
- **Unity Weapon Grip Law:** Trong `AttachWeaponSlot` gắn trên `ha_Hand_R`/`ha_Hand_L`, luôn reset `localPosition = zero` và `localRotation = identity` để sống vũ khí đúng chiều tay cầm.
- **Unity `isReadable` Nuance:** Bên trong Unity Editor Play Mode (`BakeWuxiaShowcase.cs`), mesh nhân vật báo flag serialized `isReadable == false` nhưng vẫn đọc được `mesh.vertices` — tuyệt đối **không** chặn bằng `if (!mesh.isReadable) continue;`.
- **Unity Batchmode Law:** Chạy `Unity.exe -batchmode` **không kèm `-nographics`** (cần GPU cho `Graphics.Blit` PNG) và **không kèm `-quit`** (Play Mode thoát bất đồng bộ qua `EditorApplication.Exit`).
- **Quy ước đặt tên:** Tư thế ngồi nghỉ trên mặt đất mang tên **`rest`** (không dùng `meditate`).

---

## 3. Quy trình chạy từng bước

Sao chép `config.example.json` thành file config cục bộ (hoặc truyền biến môi trường `WUXIA_PIPELINE_*`):

1. **Bake GLB từ Unity:**
   Truyền `-wuxiaBundlesDir <dir> -wuxiaRunsDir <dir> -wuxiaOutRoot <dir>` (hoặc biến môi trường `WUXIA_BUNDLES_DIR`, `WUXIA_RUNS_DIR`, `WUXIA_OUT_ROOT`), gọi `-executeMethod BakeWuxiaShowcase.RunModularOnlyFromCli` (hoặc `RunFromCli`, `RunMusicPreviewFromCli`, `RunWalkFlutePreviewFromCli`).
2. **Trích xuất PBR & phụ kiện không đọc trực tiếp (`UnityPy`):**
   ```powershell
   py -3.13 extract_pbr.py --config local.config.json
   py -3.13 extract_nonreadable_extras.py --config local.config.json --include-flute
   ```
3. **Render Blender 5.2 EEVEE (1 hướng hoặc đủ 8 hướng):**
   ```powershell
   blender -b -P render_modular_blender.py -- --config local.config.json --mode modular --directions all
   ```
4. **Đóng gói Level B `128px` + `manifest.json` cho MCS/Phaser:**
   ```powershell
   py -3.13 pack_level_b.py --config local.config.json --pack-id ba026_wuxia --directions all --emit-preview-gif
   ```
   Output mặc định xuất vào `game/art-source/wuxia-sprite-packs/<packId>/manifest.json` (thư mục này có thể cấu hình qua `MCS_SPRITE_PACKS_DIR`).

---

## 4. Video / GIF / PNG Sequence -> VFX Flipbook Phaser

Hỗ trợ cả 3 nguồn tách alpha:
- `luma-add`: Video hiệu ứng phát sáng trên **nền đen `#000000`** -> tự khử alpha nền + mượt biên (`edge-fade`) để triệt tiêu viền hình vuông khi bật `BlendModes.ADD`.
- `ink-white`: Video thủy mặc nét mực trên **nền trắng `#FFFFFF`** -> đảo luma + unmix nền trắng -> `BlendModes.NORMAL`.
- `alpha-normal`: Chuỗi PNG/GIF có sẵn alpha (như render từ bundle `effects` của Cổ Long hoặc `video2dsprite`).

```powershell
py -3.13 video_to_vfx_flipbook.py --input ./fx_frames --out-dir ./vfx_out --id vfx_dragon_palm --mode luma-add --size 128 --frames 12 --fps 15
```

> Lưu ý: Đầu vào `.mp4/.webm` yêu cầu `ffmpeg` trên `PATH` (hoặc truyền `--ffmpeg-exe`); thư mục PNG hoặc file `.gif`/`.webp` chạy thuần Python không cần `ffmpeg`.

---

## 5. Xem thử trên Map Creation Studio (MCS)

Mở MCS (`cd game && npx vite --config tools/map-creation-studio/vite.studio.config.ts`) -> sang tab **Runtime preview** -> chọn sprite pack ở mục **Actor sprite** (mặc định là chấm tròn `Dot (default)`) và tư thế ở **Pose**, click xuống mặt sàn đi được để nhân vật di chuyển 8 hướng bằng đúng `movePlayer` thực tế của game.

---

## 6. Chạy kiểm thử đơn vị (không cần Unity/Blender)

```powershell
py -3.13 -m unittest discover -s game/tools/wuxia-sprite-pipeline/tests -v
```
