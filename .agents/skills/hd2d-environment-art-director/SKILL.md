---
name: hd2d-environment-art-director
description: Autonomous HD-2D Pixel Art Director skill for cleanly redrawing 100% original Wandering Sword / Octopath-caliber environment textures, atlases, trees, cliffs, and props under 18c-hd2d-environment-art-constitution.md (Zero Pillow-Paste, AI Image Generation + pixel-snap + two-tier quality gate).
---

# HD-2D Environment Art Director Skill

Enforces **Appendix 18C (`docs/design/wuxia-reboot/18c-hd2d-environment-art-constitution.md`)**.
Before generating or delivering ANY texture:
1. Never clone/crop/tile trim-sheets onto unrelated meshes (`Zero Pillow-Paste` — no Pillow `tile_fill` shortcuts replacing original assets).
2. Never paint system font text (`ImageDraw.text`) onto signs, plaques, or steles (`Zero Pillow Font`).
3. Never touch `e:\HiepKhachHanh\public\assets/**`, `src/**`, or `tests/**` — output ONLY inside your designated scratch stage directory until user approves!

---

## 1. Two-Tier Asset Generation Workflow

### Class A — Single-Asset Textures (`landscape_albedo`, `T_Xuanya*`, `T_HD_Yeshu001..007`, `T_HD_Zonglv*`)
1. Inspect the raw WS original texture (`du_tien_dao_delta_orig_backup/` or staged `proto_wutong/textures/`) and its referencing GLB UV bounds.
2. Call `image-generator` with an explicit pixel-art brief tailored to that specific asset & biome palette (`18c` Rule 5):
   - **Terrain (`landscape_albedo`):** *Top-down orthographic seamless 16-bit HD-2D pixel art ground tile, sunlit Song-Ming coastal island grass, bright warm olive meadow greens `#647B38..#8CA44D` with subtle clover & sandy earth specks, 0px black outlines, uniform clean pixel grid, strictly flat unlit albedo (no dramatic cast shadows), loop-seamless across all 4 edges.*
   - **Cliffs (`T_XuanyaNew003..006`):** *Orthographic flat-lit seamless 16-bit HD-2D pixel art stratified coastal limestone and moss-dusted cliff rock faces, light sea-salt grey `#90968E..#C8CDC2` with subtle teal-moss pockets `#587642`, zero dark grid seams, 0px outline, chunky hand-pixelled rock planes in Wandering Sword style.*
   - **Individual Palm / Tree (`T_HD_Yeshu*`, `T_HD_Zonglv*`):** *Isolated single coastal coconut palm tree sprite on flat solid neutral dark grey `#202120` background, orthographic front-slightly-top game angle (`25 deg`), crisp 16-bit HD-2D pixel art matching Octopath/Wandering Sword, lush layered emerald-olive fronds, segmented chestnut-taupe trunk, 1px dark same-hue sel-out edge (zero thick black outlines), clean 16-24 color palette, no blurry antialiasing.*
3. **Pixel-Snap & Palette Cleanup (Python):**
   - Preserve exact target dimensions (`256x256`, `512x512`, `2048x2048`) and mode (`RGB` vs `RGBA`).
   - Downsample via integer/grid-aware cell sampling (`NEAREST` / `BOX` -> sharpen -> clean median-cut `16..32` color palette quantization on foreground, zero noise grain).
   - For **RGBA** (`T_HD_Yeshu006/007`): threshold alpha strictly to `0` or `255` (`binary alpha`), enforce `(0, 0)` corner alpha `=== 0`, clean `1px` same-hue sel-out.
   - For **seamless tiles (`terrain`, `cliff`)**: inspect wrapped `50%` seams and cross-fade border overlap (`<= 8%` cosine feather ONLY on tile edge pixels to kill periodicity without grid stripes).

### Class B — Multi-Slot UV Atlases (`T_HD_Daojv001_BaseColor`, `T_HD_Shibei001_BasColor`, `T_jiangnan003`, `T_Wujian_BaseColor`, `T_Item_ALL*`)
1. Inspect active UV islands from staged GLB meshes (`uv_by_tex`) + raw WS texture to extract exact functional island boxes (never paint dead black UV void!).
2. For each active island/slot, generate bespoke pixel art via `image-generator`:
   - **Stepping Stones (`T_HD_Daojv001_BaseColor`):** Separate clean mossy coastal limestone stepping pavers & tall standing coastal rock spires matched to the exact UV boxes, bright natural stone `#969C92..#C2C6BA` (NEVER charcoal-black mud!), `1px` subtle dark stone sel-out.
   - **Stone Turtle Stele (`T_HD_Shibei001_BasColor`):** Have `image-generator` draw weathered grey coastal granite stone tablet + sculpted stone turtle shell + integrated carved relief inscription **`DU TIEN`** chiseled naturally into the stone face (ZERO Pillow system fonts!).
   - **Main Cottage Atlas (`T_jiangnan003`):** Generate dedicated tiles per functional group (golden coastal straw thatch roof, weathered warm timber planks, light warm lime plaster wall, carved wooden lattice window/doors, wooden signboard with teapot/cloud emblem — ZERO Chinese plaques, ZERO stark white cloth patches), pack cleanly per exact UV quad with `4px` `dilate_rgb_bleed`.

---

## 2. Mandatory Two-Tier Self-Audit Before Returning Any Output

1. **Tier 1 (`scripts/proto/audit_hd2d_art_quality.py`):**
   ```powershell
   python scripts/proto/audit_hd2d_art_quality.py --candidate <path.png> --orig <raw_ws.png> --kind <terrain|cliff|tree|foliage|arch|prop> --json
   ```
   Must exit `0` (`pass: true`): exact size/mode, `0` magenta, clean `mean_luma` vs raw WS (zero mud-crush), seamless pass & zero tartan stripes (`terrain`/`cliff`), clean palette complexity, clean RGBA alpha.
2. **Tier 2 (`hd2d-art-critic` Subagent Visual Review):**
   - Compose a **2× upscaled (`NEAREST`) side-by-side comparison PNG** (`Raw WS Original` vs `Redrawn Candidate`) AND a **Blender 5.2 EEVEE 3D render** using the stage scene.
   - Spawn/ask `hd2d-art-critic` to inspect BOTH images via `read_file`.
   - **Hard Rejection Rule:** If ANY detail looks muddier, blurrier, noisier, more repetitive, or inferior to Raw WS, reject and redraw that asset (up to 3 iterations per asset). Only deliver once BOTH Tier 1 & Tier 2 report `APPROVED`.
