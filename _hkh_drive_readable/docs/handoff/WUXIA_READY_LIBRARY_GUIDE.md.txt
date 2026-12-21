# Wuxia Ready Library — Zero-GPU / Zero-Unity Cloud Pipeline Guide

> **Mục tiêu:** Cho phép Cloud Agent trên GCP CPU VM (`e2-standard-4`, `$0.05/hr`) hoặc Antigravity Remote Agents chọn lọc, kiểm duyệt 1:1 (*"giống như nguyên mẫu"*) và đóng gói bất kỳ bộ Võ Học / Tâm Pháp nào từ **Cổ Long Phong Vân Lục (`colong`)** và **Hà Lạc Quần Hiệp Truyện (`halac`)** **HOÀN TOÀN KHÔNG CẦN UNITY HAY GPU**.

---

## 1. Kiến Trúc Thư Mục Chuẩn (`_wuxia_ready_library/`)

Đọc đường dẫn gốc qua biến môi trường `WUXIA_READY_LIBRARY_DIR`:
- **Local staging (Windows):** `tools/wuxia-sprite-pipeline/work/_wuxia_ready_library/`
- **Cloud Drive mirror (Linux GCE / Colab):** `$CLOUD_DRIVE_ROOT/06_wuxia_ready_library/`

```text
_wuxia_ready_library/                  # Total verified footprint: ~1.10 GB (1,129.5 MB)
├── vfx_export_summary.json            # Merged Co Long + Ha Lac VFX/timeline export manifest
├── colong/                            # ~794.6 MB
│   ├── skeleton_ba026.json            # 338-bone Heluo Bip001 / ha_Hand_R reference skeleton
│   ├── anims_index.json               # 2,524 humanoid clips -> chunk_000..012.npz, frames, rootDeltaGltf, grounding
│   ├── anims_chunks/
│   │   └── chunk_000.npz ... 012.npz  # 13 chunks (48.3 MB total, max 4.8 MB <= 50 MB), 24 FPS Bip001 curves
│   ├── weapons_calib.json             # Top-level mHaRInRHandGltf (4x4) + 213 weapons (mMeshInRHandGltf, guard/tip)
│   ├── weapons_catalog.json           # Weapon family/size/tri/material index for Cloud Agent browsing
│   ├── weapons/
│   │   ├── wp2001a.glb ...            # 213 calibrated PBR GLBs (<= 500 KB, ha_Hand_R identity frame)
│   │   └── sheets/weapons_sheet_*.png # 11 labeled 20-up PBR weapon contact sheets
│   ├── vfx/
│   │   ├── textures/*.png             # 846 unique RGBA PNGs (0 decode errors, border-alpha audited)
│   │   └── meshes/*.glb               # 745 mirror-fixed (-X), smooth-normal 3D VFX GLBs
│   ├── prefabs_catalog.json           # 3,284 prefabs (12,419 ParticleSystems, 74 Trails, 636 Lights)
│   ├── timelines_catalog.json         # 453 .playable entries (444 unique IDs; 99.92% VFX spawn resolution)
│   ├── shader_inventory.json          # 64 unique Co Long shaders + Unity/Three.js remap hints
│   └── skills_1to1/
│       ├── previews_manifest.json     # Per-skill GIF metadata, frame counts, byte sizes, group mapping
│       ├── sheets/*.png               # 32 grouped 4x4 labeled overview sheets (0 magenta)
│       └── <group>/*.gif              # 444/444 (100%) 16 FPS <= 850 KB 0-magenta 1:1 previews
├── halac/                             # ~332.8 MB
│   ├── skeleton_ba026.json            # 338-bone shared Heluo Bip001 / ha_Hand_R reference skeleton
│   ├── anims_index.json               # 1,901 humanoid clips (animal action_al20* excluded)
│   ├── anims_chunks/
│   │   └── chunk_000.npz ... 009.npz  # 10 chunks (25.2 MB total, max 3.8 MB <= 50 MB), ba026 + dd001 compatible
│   ├── weapons_calib.json             # Top-level mHaRInRHandGltf (4x4) + 114 calibrated weapons
│   ├── weapons_catalog.json           # Weapon index (110 textured Alloy PBR via accessories_dependencies)
│   ├── weapons/
│   │   ├── wpt10008.glb ...           # 114 calibrated PBR GLBs (<= 500 KB, authentic character_ma0000 ha_Hand_R)
│   │   └── sheets/weapons_sheet_*.png # 6 labeled 20-up PBR weapon contact sheets
│   ├── vfx/
│   │   ├── textures/*.png             # 284 unique RGBA PNGs from effects + effects2
│   │   └── meshes/*.glb               # 218 mirror-fixed 3D VFX GLBs
│   ├── prefabs_catalog.json           # 552 prefabs (536 effects + 16 effects2: effect_rong1..10, lucmach_*, thaicuc)
│   ├── timelines_catalog.json         # 386 assets/config/effect/*.json normalized + raw EventList preserved
│   ├── shader_inventory.json          # 50 unique Ha Lac shaders + BiRP/Three.js remap hints
│   └── skills_1to1/
│       ├── previews_manifest.json     # 402 skills manifest (386 effect JSONs + 16 effects2 prefabs)
│       ├── sheets/*.png               # 28 grouped 4x4 labeled catalog sheets (incl. effects2_special_sheet_01.png)
│       └── <group>/*.gif              # 402/402 (100%) 16 FPS <= 850 KB 0-magenta 1:1 previews
└── qa_proofs/
    ├── colong_vfx_gallery_proof.png   # Gate 1 visual swatches & mesh silhouettes (Co Long)
    ├── halac_vfx_gallery_proof.png    # Gate 1 visual swatches & mesh silhouettes (Ha Lac)
    ├── weapon_grip_parity_proof.png   # Gate 2 Blender EEVEE grip proof on ba026 + dd001 ha_Hand_R
    ├── anim_parity_proof.png          # Gate 3 Golden vs Rebuilt Dao + Ha Lac ba026/dd001 side-by-side
    ├── pass2_smoke_6skill_proof.png   # Pass 2 6-skill Unity visual smoke proof
    └── verification_report.json       # Structured 5-Gate machine-readable QA report
```

---

## 2. Schema Dữ Liệu Cốt Lõi

### 2.1. Animation Chunks (`anims_index.json` + `anims_chunks/chunk_*.npz`)
- Cả **Cổ Long** (`2,524` clip) và **Hà Lạc** (`1,901` clip) đều dùng cùng hệ xương Heluo **`Bip001/.../ha_Hand_R`** — tương thích trực tiếp 1:1 với cả `vo_mon_nam_ba026.glb` và `vo_mon_nu_dd001.glb`.
- `tools/colong-unity-bakers/BakeWuxiaAnimAndWeaponCalib.cs` (Unity 6.3 `-batchmode`, `PlayableGraph` + `ClothChainSim` ở `24 FPS`) zero hóa XZ drift trên `Bip001 Pelvis` (lưu `rootDeltaGltf` vào metadata để Core tính `dashDistancePx` chính xác), chuẩn hóa hướng mặt `+Z`, và tính chân chạm đất (`minFootY = 0.155 m`, clamp `Pelvis.z >= -0.015`).
- `scripts/proto/pack_wuxia_weapons_and_anims.py` nén `.wbin` thành `anims_chunks/chunk_000.npz ...` (`<= 50 MB`/chunk, `allow_pickle=False`):
  - `schema_version`: `int32` scalar.
  - `fps`: `int32` scalar (`24`).
  - `hero_bones`: `<U64[176]` (bảng tên xương chuẩn `ba026` dùng chung cho mọi clip trong chunk).
  - Với mỗi clip `i = clipIdx` trong `anims_index.json`:
    - `c{i}_bones`: `uint16[B]` (chỉ số xương hoạt động trong `hero_bones`).
    - `c{i}_rots`: `int16[F, B, 4]` (quaternion `(x, y, z, w)` chuẩn glTF lượng tử hóa `int16 / 32767.0`).
    - `c{i}_pelvis_dy_raw`: `float32[F]` (độ lệch trục đứng Pelvis gốc theo mét trước khi áp `groundFloorShiftM`).
- `anims_index.json` lưu mục lục theo `clips[clipId]`: `chunk`, `chunkFile`, `clipIdx`, `fps`, `frames`, `durationSec`, `heroBoneCount`, `isLoopCandidate`, `rootTravelM`, `rootDeltaGltf`, `groundFloorShiftM`, `pelvisMinZ`, `pelvisMaxZ`, `category`, `sourceBundle`, `assetPath`, `isHumanoid`.

### 2.2. Weapon Calibration (`weapons_calib.json` + `weapons_catalog.json` + `weapons/*.glb`)
- `weapons_calib.json` lưu:
  - Ở cấp root: `game`, `weaponCount`, và ma trận dùng chung **`mHaRInRHandGltf`** (`float[16]`, 4x4 biến đổi `ha_Hand_R` trong hệ `Bip001 R Hand`).
  - Trong mảng `weapons[]`: `weaponId`, `family`, `prefabPath`, `sourceBundle`, `meshName`, `vertexCount`, `triCount`, `materialName`, `shaderName`, `diffuseTex`, `normalTex`, `ormTex`, **`mMeshInWpRootGltf`** (`float[16]`), **`mMeshInRHandGltf`** (`float[16]`), `boundsMinHaRGltf`, `boundsMaxHaRGltf`, `weaponLengthM`, **`guardPosHaRGltf`**, **`tipPosHaRGltf`**.
- Mọi `.glb` vũ khí được tiền căn chỉnh về **hệ tọa độ đơn vị `(0, 0, 0)` của `ha_Hand_R`** (khớp `0.0%` sai lệch với `public/assets/ws3d/weapons/wp3001a_saber.glb`) và giới hạn cứng **`<= 500 KB`**.

### 2.3. Unified Timelines & Prefabs (`timelines_catalog.json`, `prefabs_catalog.json`, `shader_inventory.json`)
- **Co Long (`453` entries / `444` unique IDs):** trích từ `*.playable` (duration, `primaryClipName`, `animations[]`, `defenderHurtAnimations[]`, `vfxEvents[]` với `12,753/12,763 = 99.92%` prefab resolved, `audioEvents[]`, camera shakes, `BulletTime` hit-stops).
- **Ha Lac (`386` effect JSONs + `16` `effects2` standalone prefabs):** trích từ `assets/config/effect/*.json` — giữ nguyên trường thô (`EventList` với `Type:101` VFX spawns `4,304/4,307 = 100%` non-empty resolved, `138` `GhostTrailEventNode`, `619` audio, `570` camera shakes) đồng thời chuẩn hóa cùng schema sự kiện timeline với `colong`.

---

## 3. Quy Tắc Remap Shader & Hình Học VFX (Zero Magenta)

### 3.1. Giải mã Mesh & Texture VFX (Python `export_wuxia_vfx_library.py`)
- Tái sử dụng chuẩn `decode_colong_mesh` từ `scripts/proto/extract_native_vfx_pack.py`:
  - Fix lật trục X trái-phải Unity → glTF (`-p[1]`),
  - Lật UV dọc (`1 - v`),
  - Đảo chiều winding tam giác `(poly[0], poly[k+1], poly[k])` và tính lại smooth vertex normals.
- Texture PNG: kiểm tra decode toàn vẹn và audit viền alpha (`border alpha == 0`) cho các sprite/decal không tiling để tránh viền vuông trong WebGL.

### 3.2. Remap Shader trong Unity 6.3 (`BakeCoLongSkillPreview.cs` & `BakeHaLacSkillPreview.cs`)
Khi render preview 1:1 trong Unity 6.3 URP/Standard, mọi shader custom của **Hà Lạc** (`Unity 2019.3.0b10`) và **Cổ Long** không tương thích trực tiếp phải được remap sang shader Particle/Unlit chuẩn (giữ nguyên `_MainTex`, `_TintColor`/`_Color`, blend Additive vs AlphaBlend, `Cull Off`, `ZWrite Off`) để đảm bảo **0 pixel hồng cánh sen (`[R>230, G<40, B>230]`)**:
- `KriptoFX/RFX1*`, `KriptoFX/RFX4*`, `KriptoFX/ME*` → Additive/Alpha Particle Unlit (giữ `_TintColor` & soft factor).
- `edge_rim_ver5`, `MagicalFX/Rim` → Fresnel/Additive Glow Unlit.
- `Shader Forge/daoguang_rongjie`, `Dissolve/*` → Alpha-Blended / Additive Dissolve Unlit (giữ `_MainTex` & màu tint).
- `AboutVFX/GhostTrail` → Alpha-Blended Translucent Trail.
- `MysticArsenal/*`, `KY/*`, `Xffect/*`, `Sonic Ether/*` → Particles/Standard Unlit (phân loại Additive vs Alpha theo `RenderQueue` / keyword / tên shader).

---

## 4. Quy Trình Làm Việc Của Cloud Agent (0 Unity, 0 GPU)

Khi User yêu cầu triển khai một Tâm Pháp / Bộ Võ Học mới trên Cloud CPU VM:

1. **Duyệt catalog 1:1 siêu tốc bằng mắt (`read_file`):**
   - Mở các bảng tổng quan `4x4` tại `$WUXIA_READY_LIBRARY_DIR/{colong,halac}/skills_1to1/sheets/*.png` để khoanh vùng nhanh nhóm chiêu thức hợp môn phái / binh khí.
   - Kiểm tra chi tiết động tác & VFX từng chiêu qua GIF `16 FPS` tại `skills_1to1/<group>/*.gif` và đối chiếu thông số chính xác trong `timelines_catalog.json` + `prefabs_catalog.json`.
   - Lập bảng tham vấn 1:1 (như `consult_04_vo_dang_thai_cuc_vo_chieu.md`) để User chốt danh sách vũ khí & chiêu (`0A/0B`, `1A/1B`, `2A–2D`, `3A–3D`, `4A–4D`).
2. **Đóng gói Animation Pack + 240-FPS Blade Trace thuần Python (0 Unity, 0 Blender):**
   - Chạy `scripts/proto/build_kit_from_cloud_library.py` đọc trực tiếp từ `anims_chunks/*.npz`, `anims_index.json`, `weapons_calib.json`, `timelines_catalog.json`, `prefabs_catalog.json`:
     ```bash
     python scripts/proto/build_kit_from_cloud_library.py \
       --library-root "$WUXIA_READY_LIBRARY_DIR" \
       --game colong \
       --spec kit_spec.json \
       --out-glb public/assets/ws3d/actors/anims/hero_anim_<kit>.glb \
       --blade-trace-out work/<kit>_blade_trace.json \
       --vfx-out-dir public/assets/ws3d/vfx/<kit>
     ```
   - Spec clip hỗ trợ `sourceClip`/`source`, `startFrame`, `frames`/`endFrame`, `fps`, `loop`, `blendToIdleFromFrame` (smoothstep SLERP hồi tư thế `idleAction` f00), và `traceBlade: true` (xuất **JSON quỹ đạo lưỡi binh khí 240-FPS** bằng FK từ `Bip001 Pelvis -> ha_Hand_R` + `guardPosHaRGltf`/`tipPosHaRGltf` trong `weapons_calib.json` để khóa góc chém `endYawRad`, `localOffset`, `tilt` chính xác 1:1 ngay từ lượt code đầu tiên).
   - Có thể tự kiểm parity bất cứ lúc nào bằng: `python scripts/proto/build_kit_from_cloud_library.py --verify-nhien-moc-parity` (`maxQuat <= 0.0062 deg`, `maxPelvis <= 0.00013 m`).
3. **Import Vũ Khí & Delta VFX vào Repo:**
   - Copy vũ khí đã căn chỉnh `<= 500 KB` từ `{colong,halac}/weapons/<id>.glb` sang `public/assets/ws3d/weapons/`.
   - Lấy texture/mesh VFX cần thiết từ `{colong,halac}/vfx/` bổ sung vào `public/assets/ws3d/vfx/` + `manifest.json` (giữ tổng dung lượng pack VFX theo ngân sách).
4. **Cài Đặt Core & WS3D Theo Hiến Pháp (`AGENTS.md`):**
   - Core (`src/core/sect/modules/<sect>/`): tuân thủ tuyệt đối Rule A13 (`0` nhánh `if (sectId === ...)` ở core).
   - WS3D (`src/game/ws3d/`): nối Direct 3D Cel-Anime + VFX công thức chuẩn daylight (`NormalBlending` cho vệt chém sắc nét) + chạy `npm run verify`.

---

## 5. 5 Cổng Kiểm Duyệt Bắt Buộc Trước Khi Upload (`verify_wuxia_ready_library.py`)

Trước khi đồng bộ `_wuxia_ready_library/` lên Google Drive (`rclone`), chạy đầy đủ 5 cổng QA tự động:

```bash
python scripts/proto/verify_wuxia_ready_library.py --gates 1,2,3,4,5
```

| Cổng | Nội dung kiểm tra | Tiêu chí PASS cứng | Bằng chứng xuất ra |
|---|---|---|---|
| **Gate 1** | VFX & Timeline Parity | Decode 100% PNG, GLB hợp lệ có normals/bounds hữu hạn, `timelines_catalog.json` đủ (`>= 300` mỗi game) & `prefabs_catalog.json > 0` | `qa_proofs/{colong,halac}_vfx_gallery_proof.png` |
| **Gate 2** | Weapon Grip & PBR Parity | Mọi weapon `.glb <= 500 KB`, đủ `mMeshInRHandGltf`/`mHaRInRHandGltf`, `wp3001a` khớp kích thước `wp3001a_saber.glb` (`<= 8%`) | `qa_proofs/weapon_grip_parity_proof.png` |
| **Gate 3** | Zero-Unity Anim Rebuild Parity | Rebuild `hero_anim_thieu_lam_dao.glb` thuần Python không dùng Unity: sai số quaternion `< 0.6 deg`, Pelvis `< 0.003 m`; test clip Hà Lạc trên `ba026` + `dd001` | `qa_proofs/anim_parity_proof.png` |
| **Gate 4** | 1:1 Preview Coverage & Zero-Pink | Đủ GIF `16 FPS` (`<= 850 KB`, `frames > 1`) cho mọi combat skill, **0 pixel magenta** (`R>230, G<40, B>230`) trên toàn bộ GIF & sheet `4x4` | `qa_proofs/verification_report.json` |
| **Gate 5** | Repo Integrity Checks | `npm run qa:check`, `npx tsc --noEmit`, `asciiComments.test.ts`, `ws3dAssets.test.ts` đều xanh 100% | `qa_proofs/verification_report.json` |

**Lưu ý ngân sách QA:** Không ghi tài liệu handoff vào `docs/qa/**` (giữ nguyên ngân sách `docs/qa/** < 15KB` của `AGENTS.md`). Mọi file `.cs` baker versioned trong `tools/colong-unity-bakers/**` đã được khai báo fail-closed trong `qa/lens-map.json`.
