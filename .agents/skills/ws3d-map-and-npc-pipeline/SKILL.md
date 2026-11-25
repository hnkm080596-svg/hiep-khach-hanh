---
name: ws3d-map-and-npc-pipeline
description: Extract or update any of the 11 canonical WS3D zones from the read-only UE4.26 PAK, reskin shared-pool HD-2D Song-Ming textures (34 base Wutong + 66 regional delta slots), rebuild heightfield.json nav/collision, or pack any of the 34 Co Long 3D NPC rigs (59/59 world placements).
---
# WS3D Map, HD-2D Reskin & 3D NPC Pipeline (`ws3d-map-and-npc-pipeline`)

Use this skill whenever extracting or updating any of the **11 canonical WS3D 3D zones**, rebuilding `heightfield.json` navigation/collision clearances, reskinning **shared-pool HD-2D pixel-art textures** (`34` base Wutong + `66` multi-zone delta slots = `100` slots), or packing any of the **34 Co Long 3D NPC actor rigs** (`59/59` world NPC placements).

---

## 1. Quarantine & Cloud Path Invariants

1. **Strict READ-ONLY Source Quarantine:**
   - NEVER modify, repack, or write inside upstream reference archives:
     - `$WANDERING_SWORD_ROOT_DIR` (`.../Wandering_Sword/Content/Paks/Wandering_Sword-WindowsNoEditor.pak`)
     - `$GULONG_ROOT_DIR` / `$WUXIA_BUNDLES_DIR` (`.../AssetBundles/character`, `.../AssetBundles/animation`)
     - `$QCBH_ROOT_DIR` (and legacy local read-only mounts `E:\tutienidle`, `E:\AS555`)
   - Resolve all paths via environment variables from `.agents/rules/cloud-environment.md` (`CLOUD_REPO_ROOT`, `CLOUD_DRIVE_ROOT`, `CLOUD_SCRATCH_DIR`, `WANDERING_SWORD_ROOT_DIR`, `WUXIA_BUNDLES_DIR`). Never introduce hardcoded Windows `E:\...` paths in new or updated scripts.
   - Stage intermediate extraction/Unity/Blender work inside fast local SSD scratch (`$CLOUD_SCRATCH_DIR` or `tools/wuxia-sprite-pipeline/work/`), never on a Google Drive FUSE mount.
2. **Role Scope & Visual Gate Law (`.agents/roles/art-dev.md`):**
   - **Mandatory Visual Gate:** For any new or modified map visual artwork, ALWAYS render and surface the **full establishing panorama ("anh dai canh")** and before/after contact sheet for user eye-approval BEFORE publishing map artwork into `public/assets/**` or scaling out additional zones.
   - If running under a multi-agent swarm as `art-dev`, keep edits strictly inside `art-source/**`, `public/assets/**`, and `tools/**`, and delegate `src/**` / `tests/**` wiring to `client-dev` / `qa-verifier`.

---

## 2. Mathematical Coordinate Basis Invariant (UE4 -> Three.js)

All UE4.26 map geometry (`LH Z-up`, centimeters) converts to Three.js WS3D world space (`RH Y-up`, meters) through the exact orthogonal reflection matrix `B`:

```text
B = [[ 0,  1,  0],
     [ 0,  0,  1],
     [-1,  0,  0]]     det(B) = -1,  B^-1 = B^T

tx = +uy * 0.01
ty = +uz * 0.01
tz = -ux * 0.01

4x4 actor transform:
  L_three = B @ L_ue @ B^T
  t_three = 0.01 * (B @ t_ue)
```

- Aligns the UE4 camera direction (`+X` uphill) directly to Three.js camera forward (`-Z` uphill) at `0 deg` yaw.
- **Preserves 100.0% outward-facing triangle winding `(i0, i1, i2)` unchanged** — NEVER flip triangle indices `(i0, i2, i1)` when applying `B`, or normals/backface culling will invert.

---

## 3. Canonical 11-Zone Shared-Pool Extraction & Nav/Collision

### 3.1 Directory Architecture (`PROTO_ZONE_CATALOG`)

- **Shared Deduplicated Asset Pool (`public/assets/ws3d/proto_wutong/`):**
  - `meshes/<slot>.glb` — all unique StaticMeshes (`<= 4 MB` per GLB, outward winding verified).
  - `textures/<slot>.png` — `100` reskinned HD-2D textures (`34` Wutong base + `66` multi-zone delta).
  - `slot_registry.json` — tracks mesh/texture slot provenance (`original_reskin_v1`).
  - Starter zone (`zone_starter_courtyard` / `proto_wutong`, UE4 `Map25/LV_25_S2` + `LV_25_P`): `wutong_scene.json` (`schemaVersion: "1.0.0-ws3d-wutong-proto"`), `heightfield.json`, `landscape.glb`.
- **10 Regional Zones (`public/assets/ws3d/proto_zones/<slug>/{scene.json,heightfield.json,landscape.glb}`):**

| `zoneId` | `slug` | UE4 `_P` Nav/Persistent Map | UE4 `_S` Visual Sublevel | Biome |
|---|---|---|---|---|
| `town_gia_hung` | `gia_hung` | `JiangNan/Map32/LV_32_P` | `JiangNan/Map32/LV_32_S2` | `jiangnan` |
| `road_so_cap_giang_nam` | `road_giang_nam` | `JiangNan/Map22/LV_22_P` | `JiangNan/Map22/LV_22_S1` | `jiangnan` |
| `sect_tung_son_thieu_lam` | `thieu_lam` | `ShaoLinSi/LV_ShaoLinSi_P0` | `ShaoLinSi/LV_ShaoLinSi_S` | `shaolin` |
| `sect_vo_dang` | `vo_dang` | `WuDang/LV_WuDang_P` | `WuDang/LV_WuDang_S` | `wudang` |
| `sect_cai_bang` | `cai_bang` | `JiangNan/Map_GaiBang/LV_GaiBang_P` | `JiangNan/Map_GaiBang/Map_GaiBang` | `shaolin` |
| `town_lac_duong` | `lac_duong` | `JiangNan/Map26/LV_26_P` | `JiangNan/Map26/LV_26_S` | `jiangnan` |
| `road_hiem_dia_tay_nam` | `road_tay_nam` | `NangJiang/Map900_Zhangwuling/LV_900_P` | `.../Map900_Zhangwuling_S1` | `nangjiang` |
| `sect_dao_hoa_dao` | `dao_hoa_dao` | `JiangNan/Map52_TaoHuaLin/LV_52_P` | `.../LV_52THL_S1` | `jiangnan` |
| `town_hac_thuy` | `hac_thuy` | `JiangNan/Map56_YanFuzhen/LV_56_P` | `.../LV_56YanFuzhen_S3` | `jiangnan` |
| `sect_ngu_doc` | `ngu_doc` | `NangJiang/Map909_WuXianJiao/LV_909_P` | `.../Map909_WuXianJiao_s` | `nangjiang` |

### 3.2 Extraction & Heightfield Rebuild Commands

- **Non-Overwrite Rule:** `extract_ws_zones.py` NEVER overwrites any existing PNG in `public/assets/ws3d/proto_wutong/textures/` or existing GLB in `public/assets/ws3d/proto_wutong/meshes/`. Any newly discovered raw delta texture is backed up to `<scratch>/proto_delta_orig_backup/` with UV usage boxes written to `<scratch>/delta_textures_manifest.json`.
- **Rebuild starter Wutong collision/heightfield only (safe, zero mesh/texture edits):**
  ```bash
  python3 scripts/proto/extract_wutong_lv25.py --collision-only --proof-dir "$CLOUD_SCRATCH_DIR/wutong_proofs"
  ```
- **Extract or update specific regional zones (or `all`):**
  ```bash
  python3 scripts/proto/extract_ws_zones.py \
    --zones gia_hung,vo_dang \
    --scratch-dir "$CLOUD_SCRATCH_DIR/ws_zones" \
    --proof-out "$CLOUD_SCRATCH_DIR/ws_zones/collision_proof.png"
  ```
- **Refresh embedded terrain albedo inside `landscape.glb` after ground reskins:**
  ```bash
  python3 scripts/proto/extract_wutong_lv25.py --refresh-landscape-tex
  python3 scripts/proto/extract_ws_zones.py --zones all --landscape-only --scratch-dir "$CLOUD_SCRATCH_DIR/ws_zones"
  ```

### 3.3 `heightfield.json` & Clearance Invariants

1. Decode **real UE4 `RecastNavMesh` (`_P.umap`) + `BlockingVolume` (`ElemBox`) + 3D rock/cliff/prop footprints** into `heightfield.json` (`ws3dHeightfieldSchema`, grid `<= 320x320`, file size `< 900 KB`, `landscape.glb <= 5 MB`).
2. Non-building actor categories (`gate`, `stair`, `ground_road`) MUST return `false` in `isProtoActorSolidOccluder` — open archways, stairs, and roads never block movement.
3. Every zone's `spawn`, `shrine`, `portals`, `npcs`, `gatherNodes`, `banditZone.center`/`gatePos`, and all enemy spawn + patrol waypoints MUST be walkable in both `Ws3dHeightfield.isWalkable(wx, wz)` and compiled 2D `isZonePointBlocked(zone, x, y)`.
4. Preserve the Wutong east stone stair guard (`WUTONG-BUG-05`): stair steps `(34.0, -10.0)` and `(36.0, -19.5)` stay walkable while flanking boulders `(32.5, -10.0)`, `(35.5, -10.0)`, `(34.5, -19.5)`, `(37.5, -19.5)` block.

---

## 4. UV-Locked HD-2D Song-Ming Texture Reskin (`34 + 66` Slots)

All `100` shared-pool PNGs in `public/assets/ws3d/proto_wutong/textures/` must use **100% original desaturated/earthy Song-Ming HD-2D pixel art** locked to the exact GLB UV islands:

1. **Base 34 Wutong Slots (`scripts/proto/reskin_wutong_textures.py`):**
   - Composites the 5 Jiangnan source kits (`village`, `terrain`, `trees`, `bamboo`, `props`) + procedural dark-walnut/granite Wuxia plaques (`draw_wuxia_plaque`, pure ASCII/geometric fretwork, zero upstream Chinese shop calligraphy).
   ```bash
   python3 scripts/proto/reskin_wutong_textures.py \
     --orig-dir "$WUTONG_ORIG_BACKUP_DIR" \
     --kits-dir "$WUTONG_RESKIN_KITS_DIR" \
     --out-dir public/assets/ws3d/proto_wutong/textures \
     --meshes-dir public/assets/ws3d/proto_wutong/meshes \
     --contact-sheet "$CLOUD_SCRATCH_DIR/wutong_34_contact.png"
   ```
2. **Regional 66 Delta Slots (`scripts/proto/reskin_delta_66_textures.py`):**
   - Composites the 5 base kits + 3 regional trim/flora kits (`monastery`, `wuxia_arch`, `tay_nam`), upgrades the 10 `64x64` ground tiles in `UPGRADED_128_DELTA` to `128x128`, and verifies via SHA-256 lock that all 34 base Wutong PNGs suffer **0 byte modifications** (`protected_breaches == []`).
   ```bash
   python3 scripts/proto/reskin_delta_66_textures.py \
     --manifest "$CLOUD_SCRATCH_DIR/delta_textures_manifest.json" \
     --orig-dir "$CLOUD_SCRATCH_DIR/proto_delta_orig_backup" \
     --kits-dir "$WUTONG_RESKIN_KITS_DIR" \
     --out-dir public/assets/ws3d/proto_wutong/textures \
     --meshes-dir public/assets/ws3d/proto_wutong/meshes \
     --slot-registry public/assets/ws3d/proto_wutong/slot_registry.json \
     --contact-sheet "$CLOUD_SCRATCH_DIR/delta_66_contact.png" \
     --update-registry
   ```
3. **Mandatory Automated Texture Audit Gates:**
   - **Zero original WS pixels:** Every slot's SHA-256 differs from raw extracted backup (`replaced == 34`, `delta_replaced == 66`).
   - **Zero magenta chroma-key fringe:** `magenta_pixels == 0` across all `100` textures.
   - **Strict mode & corner alpha parity:** `RGB` stays `RGB`; `RGBA` foliage sprites keep `RGBA` (PNG colorType `6`) with top-left corner `alpha(0, 0) === 0` (`corner_errors == []`, `mode_errors == []`).
   - After updating ground tiles (`landscape_albedo.png`, `T_DiBiao_JN*.png`, `T_NJ_cao001.png`), re-embed terrain textures into `landscape.glb` (Section 3.2) and pass the **Visual Gate** panorama review.

---

## 5. 34 Co Long 3D NPC Actor Packer (`59/59` Placements)

`scripts/proto/pack_npc_actors.py` packs all `34` canonical NPC archetypes (`NPC_ARCHETYPE_PACK_IDS`) into `public/assets/ws3d/actors/` and updates `public/assets/ws3d/actors/manifest.json`.

### 5.1 Three Deterministic Pipeline Stages

1. **`--stage tex` (`UnityPy` Read-Only):**
   - Reads `$WUXIA_BUNDLES_DIR/character` strictly read-only, extracts crisp `512px`/`256px` `_MainTex`/`_BaseMap` diffuse PNGs + alpha-cutout flags, and strips `eye_shadow`, `oralcavity`, `teeth`, `collider`, `fx`, and duplicate `_lod` submeshes.
2. **`--stage unity` (`Unity 6.3 LTS -batchmode` PlayableGraph + `ClothChainSim`):**
   - Evaluates verified peaceful Mecanim Humanoid `Bip001` standing clips from `$WUXIA_BUNDLES_DIR/animation`:
     - Male: `idle` -> `gl_m_standA01` (fallback `m_stand00_await00`, `24` frames), `talk` -> `m_stand00_talk02` (`24` frames).
     - Female: `idle` -> `gl_f_standA01` (fallback `f_stand00_await00`, `28` frames), `talk` -> `f_stand00_talk02` (`24` frames).
   - On GCE GPU Spot VM (`g2-standard-4`), invoke with `DISPLAY=:0` headless Xorg when Unity batch evaluation runs.
3. **`--stage blender` (`Blender 5.2 LTS -b`):**
   - Smart per-part decimation (`3.8k-4.5k` triangles), rigid prop bone binding, `512px` JPEG/PNG texture embedding, `Y-up / +Z forward / minY = 0` normalization, `24 fps` **0-seam cyclic loop wrap**, GLB export `<= 3 MB`, `manifest.json` merge (`ws3dActorsManifestSchema`), and 8-NPC `idle` vs `talk` proof sheet (`--stage proof`).

### 5.2 CLI Usage & Hard Invariants

```bash
# Pack specific NPC archetype slots (recommended incremental workflow):
python3 scripts/proto/pack_npc_actors.py \
  --only A1,A14,B13 \
  --bundles-dir "$WUXIA_BUNDLES_DIR" \
  --work-dir "$CLOUD_SCRATCH_DIR/npc_pack_work" \
  --proof-out "$CLOUD_SCRATCH_DIR/npc_glbs_idle_talk_proof.png"

# Render 8-NPC idle vs talk visual proof contact sheet only:
python3 scripts/proto/pack_npc_actors.py --stage proof --proof-out "$CLOUD_SCRATCH_DIR/npc_proof.png"
```

- **Protected Combat Packs (`EXISTING_PROTECTED_PACKS`):** NEVER overwrite or touch the 5 core player/mob/boss packs: `vo_mon_nam_ba026`, `vo_mon_nu_dd001`, `mob_moc_nhan_za001`, `mob_son_tac_bc003`, `boss_tam_ma_tong_su`.
- **Pose Naming Law:** Each NPC pack MUST expose `idle` and `talk` clips and MUST NEVER contain `meditate` (`WUXIA_FORBIDDEN_POSES`; peaceful recuperation across HKH is always `rest`).
- **59/59 World NPC Wiring:** Every world NPC across all 11 zones (`DEFAULT_PRODUCTION_ZONE_ENTRIES`, `59` total placements) must map explicitly in `NPC_VISUAL_PACK_MAP` (`src/game/ws3d/ws3dNpcVisualCatalog.ts`) to one of the `34` `NPC_ARCHETYPE_PACK_IDS` present in `public/assets/ws3d/actors/manifest.json`.

---

## 6. Verification Checklist

Always run these headless Vitest architecture guards after any WS3D map, heightfield, texture, or NPC rig update:

```bash
npx vitest run \
  tests/architecture/ws3dWalkableClearance.test.ts \
  tests/architecture/ws3dAssets.test.ts \
  tests/architecture/publishedAssetManifests.test.ts \
  src/game/ws3d/ws3dCelActorRenderer.test.ts
```
