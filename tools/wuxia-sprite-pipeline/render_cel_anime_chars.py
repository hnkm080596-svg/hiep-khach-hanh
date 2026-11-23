"""Cel Anime HiDPI (256x256, LINEAR, displayScale=0.5) renderer and sprite packer
for Wave 1 hero (vo_mon_nam_ba026) and heroine (vo_mon_nu_dd001).

Usage:
  Inside Blender 5.2:
    blender -b -P render_cel_anime_chars.py -- --mode render --code ba026
  In Python 3.13 (orchestrates Blender + post-process + packing + proof sheet):
    python render_cel_anime_chars.py --mode all
    python render_cel_anime_chars.py --mode postpack --code ba026
    python render_cel_anime_chars.py --mode preview
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

WORKSPACE_ROOT = Path(r"E:\HiepKhachHanh")
PIPELINE_DIR = WORKSPACE_ROOT / "tools" / "wuxia-sprite-pipeline"
WORK_DIR = PIPELINE_DIR / "work"
ART_PACKS_DIR = WORKSPACE_ROOT / "art-source" / "wuxia-sprite-packs"
PUBLIC_PACKS_DIR = WORKSPACE_ROOT / "public" / "assets" / "sprites"
PREVIEW_PATH = ART_PACKS_DIR / "_previews" / "wave1_cel_chars_1.png"
CONFIG_PATH = WORK_DIR / "config.json"

if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

from wuxia_pipeline.constants import (  # noqa: E402
    DIRECTION_YAW_DEG,
    DIRECTIONS_8,
    SCHEMA_VERSION,
    load_pipeline_config,
    resolve_directions,
)

# Exact HiDPI 256 camera parity with existing ba026 pack (footPivot y = 0.8582).
RES_PX = 256
CAM_PITCH_DEG = 66.0
ORTHO_SCALE = 2.95
CAM_TARGET_Z = (0.8582 - 0.5) * ORTHO_SCALE / math.sin(math.radians(CAM_PITCH_DEG))
CAM_DIST = 20.0
FOOT_PIVOT = {"x": 0.5, "y": 0.8582}

ACTION_ORDER = ("idle", "walk", "run", "attack", "hurt", "die", "rest")

# Character pack definitions: GLB source folder, raw cache folder, and tight WebGL-safe grid specs.
# Action entry tuple: (action, frameCount, fps, loop, grid_cols)
CHAR_CONFIGS: dict[str, dict[str, Any]] = {
    "ba026": {
        "pack_id": "vo_mon_nam_ba026",
        "display_name": "Vo Mon Nam (ba026)",
        "glb_dir": WORK_DIR / "glb" / "wave1_hd30",
        "raw_dir": WORK_DIR / "_raw_cel_ba026",
        "actions": [
            ("idle", 48, 14, True, 8),
            ("walk", 24, 22, True, 6),
            ("run", 20, 28, True, 5),
            ("attack", 24, 22, False, 6),
            ("hurt", 14, 18, False, 7),
            ("die", 22, 13, False, 6),
            ("rest", 24, 16, True, 6),
        ],
    },
    "dd001": {
        "pack_id": "vo_mon_nu_dd001",
        "display_name": "Vo Mon Nu (dd001)",
        "glb_dir": WORK_DIR / "glb" / "wave1",
        "raw_dir": WORK_DIR / "_raw_cel_dd001",
        "actions": [
            ("idle", 8, 8, True, 8),
            ("walk", 8, 10, True, 8),
            ("run", 8, 12, True, 8),
            ("attack", 10, 12, False, 5),
            ("hurt", 6, 12, False, 6),
            ("die", 8, 10, False, 8),
            ("rest", 6, 6, True, 6),
        ],
    },
}


def _configure_cel_anime_scene(samples: int = 16) -> Any:
    """Configure Blender 5.2 EEVEE with exact HiDPI camera parity and Freestyle OFF."""
    import bpy
    from mathutils import Euler, Vector
    from render_modular_blender import aim_object_at, setup_scene
    from wuxia_pipeline.cel_anime_shaders import setup_cel_color_management, setup_cel_lighting

    scene = setup_scene(
        res_px=RES_PX,
        samples=samples,
        ortho_scale=ORTHO_SCALE,
        cam_pitch_deg=CAM_PITCH_DEG,
        cam_target_z=CAM_TARGET_Z,
        cam_dist=CAM_DIST,
    )
    scene.render.fps = 24
    scene.eevee.use_shadows = True
    scene.eevee.shadow_resolution_scale = 1.0
    scene.eevee.use_raytracing = False
    scene.eevee.use_fast_gi = False
    scene.render.filter_size = 1.0
    scene.render.image_settings.compression = 15
    scene.render.use_freestyle = False
    scene.view_layers[0].use_freestyle = False

    ksun = bpy.data.objects.get("KeyWarmSun")
    if ksun and ksun.data:
        ksun.data.angle = math.radians(3.5)
        ksun.rotation_euler = Euler((math.radians(52.0), math.radians(8.0), math.radians(-36.0)), "XYZ")

    fill = bpy.data.objects.get("CoolFillArea")
    if fill and fill.data:
        fill.data.energy = 115.0

    rim = bpy.data.objects.get("WarmRimArea")
    if rim and rim.data:
        rim.data.energy = 165.0
        rim.location = Vector((-2.8, 3.8, 2.5))
        aim_object_at(rim, (0.0, 0.0, 1.1))

    bounce = bpy.data.objects.get("GroundBounce")
    if bounce and bounce.data:
        bounce.data.energy = 42.0

    setup_cel_color_management(scene)
    setup_cel_lighting(scene, disable_shadow_sun_keep_main=False)
    return scene


def render_character_cel_raw(
    code: str,
    only_actions: set[str] | None = None,
    only_dirs: tuple[str, ...] | None = None,
    samples: int = 16,
) -> None:
    """Render raw 256x256 RGBA Cel Anime frames in Blender 5.2."""
    import bpy
    from mathutils import Euler
    from render_modular_blender import (
        _set_frame_at_index,
        apply_materials,
        find_action_range,
        import_clean_gltf,
    )
    from render_wave1_characters_blender import (
        _apply_code_and_pose_framing,
        _ensure_weapon_attached_if_needed,
        _thicken_thin_weapon_meshes,
    )
    from wuxia_pipeline.cel_anime_shaders import (
        convert_all_cel_materials,
        setup_cel_color_management,
        setup_cel_lighting,
    )

    cfg_char = CHAR_CONFIGS[code]
    glb_dir: Path = cfg_char["glb_dir"]
    raw_dir: Path = cfg_char["raw_dir"]
    pbr_index = json.loads((WORK_DIR / "_pbr_maps" / "pbr-index.json").read_text(encoding="utf-8"))
    extras_idx = json.loads((WORK_DIR / "_extracted_extras" / "extras-index.json").read_text(encoding="utf-8"))

    dirs_to_run = only_dirs or DIRECTIONS_8
    actions_to_run = [
        spec for spec in cfg_char["actions"] if not only_actions or spec[0] in only_actions
    ]

    t_global0 = time.perf_counter()
    total_rendered = 0

    for action, n_frames, _, _, _ in actions_to_run:
        glb_path = glb_dir / f"{code}_{action}.glb"
        if not glb_path.is_file():
            raise FileNotFoundError(f"Missing GLB for {code}/{action}: {glb_path}")

        scene = _configure_cel_anime_scene(samples=samples)
        roots, kept = import_clean_gltf(glb_path)
        apply_materials(kept, code, pbr_index)
        _ensure_weapon_attached_if_needed(code, action, kept, extras_idx)
        if action not in ("rest", "die"):
            _thicken_thin_weapon_meshes(kept, min_cross_factor=1.20, mid_cross_factor=1.02)

        n_conv = convert_all_cel_materials("anime_char", objects=kept)
        setup_cel_color_management(scene)
        setup_cel_lighting(scene, disable_shadow_sun_keep_main=False)
        scene.render.use_freestyle = False
        scene.view_layers[0].use_freestyle = False

        f0, f1 = find_action_range(kept, n_frames)
        t_act0 = time.perf_counter()

        for dir_key in dirs_to_run:
            yaw_deg = DIRECTION_YAW_DEG[dir_key]
            for r in roots:
                r.rotation_euler = Euler((0.0, 0.0, math.radians(yaw_deg)), "XYZ")
            out_dir = raw_dir / action / dir_key
            out_dir.mkdir(parents=True, exist_ok=True)
            for old_p in out_dir.glob("f_*.png"):
                old_p.unlink()
            for k in range(n_frames):
                _set_frame_at_index(scene, f0, f1, k, n_frames)
                _apply_code_and_pose_framing(code, action, yaw_deg, roots, k, n_frames)
                bpy.context.view_layer.update()
                out_file = out_dir / f"f_{k:02d}.png"
                scene.render.filepath = str(out_file)
                bpy.ops.render.render(write_still=True)
                total_rendered += 1

        dt_act = time.perf_counter() - t_act0
        ms_per_frame = (dt_act / max(1, len(dirs_to_run) * n_frames)) * 1000.0
        print(
            f"[CEL {code.upper()}] action={action} mats={n_conv} "
            f"frames={n_frames}x{len(dirs_to_run)} elapsed={dt_act:.2f}s ({ms_per_frame:.1f} ms/frame)"
        )

    dt_all = time.perf_counter() - t_global0
    print(f"[RENDER DONE] {code}: total={total_rendered} frames in {dt_all:.2f}s")


def postprocess_anime_char(rgba: Any) -> Any:
    """Apply anime_char post-process: Sobel interior lines, darkened local-hue 1px outline,
    soft 10% bloom, 1.06 color boost, crisp alpha, and RGB bleed for clean LINEAR scaling.
    """
    from wuxia_pipeline.cel_anime_shaders import anime_char_post

    return anime_char_post(rgba, sobel_thresh=190.0, border_pad=1, bleed_alpha=True)


def _verify_raw_frames_exist(code: str, actions: set[str] | None = None, dirs: tuple[str, ...] | None = None) -> None:
    cfg_char = CHAR_CONFIGS[code]
    raw_dir: Path = cfg_char["raw_dir"]
    dirs_to_check = dirs or DIRECTIONS_8
    missing: list[str] = []
    for action, n_frames, _, _, _ in cfg_char["actions"]:
        if actions and action not in actions:
            continue
        for dir_key in dirs_to_check:
            for k in range(n_frames):
                p = raw_dir / action / dir_key / f"f_{k:02d}.png"
                if not p.is_file() or p.stat().st_size < 128:
                    missing.append(str(p))
    if missing:
        raise FileNotFoundError(f"Missing {len(missing)} raw frames for {code}, first: {missing[0]}")


def pack_cel_anime_character(code: str) -> None:
    """Post-process raw frames, pack WebGL-safe grids <= 4096px, and publish to stage + public."""
    from PIL import Image

    cfg_char = CHAR_CONFIGS[code]
    pack_id: str = cfg_char["pack_id"]
    display_name: str = cfg_char["display_name"]
    raw_dir: Path = cfg_char["raw_dir"]

    _verify_raw_frames_exist(code)

    stage_dir = ART_PACKS_DIR / pack_id
    public_dir = PUBLIC_PACKS_DIR / pack_id
    for target_root in (stage_dir, public_dir):
        target_root.mkdir(parents=True, exist_ok=True)
        sheets_dir = target_root / "sheets"
        sheets_dir.mkdir(parents=True, exist_ok=True)
        # Clean all existing sheet PNGs (including stale layer_* sheets).
        for old_png in sheets_dir.glob("*.png"):
            old_png.unlink()

    actions_manifest: dict[str, Any] = {}
    t0 = time.perf_counter()

    for action, n_frames, fps, loop, cols in cfg_char["actions"]:
        rows = math.ceil(n_frames / cols)
        if cols * (rows - 1) >= n_frames:
            raise ValueError(f"Non-tight grid for {code}/{action}: {cols}x{rows} for {n_frames} frames")
        sheet_w = cols * RES_PX
        sheet_h = rows * RES_PX
        if sheet_w > 4096 or sheet_h > 4096:
            raise ValueError(f"Grid exceeds WebGL 4096px bound: {code}/{action} {sheet_w}x{sheet_h}")

        dirs_manifest: dict[str, Any] = {}
        for dir_key in DIRECTIONS_8:
            sheet_im = Image.new("RGBA", (sheet_w, sheet_h), (0, 0, 0, 0))
            for k in range(n_frames):
                raw_p = raw_dir / action / dir_key / f"f_{k:02d}.png"
                with Image.open(raw_p) as im:
                    proc = postprocess_anime_char(im)
                gx = (k % cols) * RES_PX
                gy = (k // cols) * RES_PX
                sheet_im.paste(proc, (gx, gy))

            rel_path = f"sheets/{action}_{dir_key}_composite.png"
            stage_out = stage_dir / rel_path
            pub_out = public_dir / rel_path
            sheet_im.save(stage_out, optimize=True)
            shutil.copy2(stage_out, pub_out)
            dirs_manifest[dir_key] = {"composite": rel_path}

        actions_manifest[action] = {
            "fps": fps,
            "loop": loop,
            "frameCount": n_frames,
            "directions": dirs_manifest,
        }
        print(f"[PACK {pack_id}] {action:<7s} {n_frames:>2d}f @{fps:>2d}fps grid={cols}x{rows} ({sheet_w}x{sheet_h})")

    manifest = {
        "schemaVersion": SCHEMA_VERSION,
        "packId": pack_id,
        "displayName": display_name,
        "characterCode": code,
        "cellSize": RES_PX,
        "displayScale": 0.5,
        "filterMode": "LINEAR",
        "footPivot": dict(FOOT_PIVOT),
        "defaultAction": "idle",
        "defaultDirection": "south-east",
        "actions": actions_manifest,
    }
    man_text = json.dumps(manifest, indent=2) + "\n"
    (stage_dir / "manifest.json").write_text(man_text, encoding="utf-8")
    (public_dir / "manifest.json").write_text(man_text, encoding="utf-8")
    print(f"[PACK DONE] {pack_id} -> {stage_dir} & {public_dir} in {time.perf_counter() - t0:.2f}s")


def _extract_sheet_frame(pack_dir: Path, manifest: dict[str, Any], action: str, dir_key: str, idx: int) -> Any:
    from PIL import Image

    cell = int(manifest["cellSize"])
    act_def = manifest["actions"][action]
    rel = act_def["directions"][dir_key]["composite"]
    with Image.open(pack_dir / rel) as sheet:
        sheet_rgba = sheet.convert("RGBA")
        cols = max(1, sheet_rgba.width // cell)
        x = (idx % cols) * cell
        y = (idx // cols) * cell
        return sheet_rgba.crop((x, y, x + cell, y + cell))


def build_contact_preview_sheet(out_path: Path = PREVIEW_PATH) -> None:
    """Build contact proof sheet showing ba026 & dd001 across 8 dirs and poses at 2x (256px) and 1x (128px)."""
    from PIL import Image, ImageDraw
    from wuxia_pipeline.level_b_core import load_font

    manifests: dict[str, dict[str, Any]] = {}
    pack_dirs: dict[str, Path] = {}
    for code in ("ba026", "dd001"):
        pack_id = CHAR_CONFIGS[code]["pack_id"]
        pdir = PUBLIC_PACKS_DIR / pack_id
        manifests[code] = json.loads((pdir / "manifest.json").read_text(encoding="utf-8"))
        pack_dirs[code] = pdir

    shadow_path = WORKSPACE_ROOT / "public" / "assets" / "maps" / "thanh_phong_thon" / "actor_contact_shadow.png"
    shadow_im = Image.open(shadow_path).convert("RGBA") if shadow_path.is_file() else None

    cell_2x = 256
    pad = 14
    head_h = 60
    lbl_h = 26
    cols = 8

    # Rows:
    # 0: ba026 idle 8 dirs (2x = 256px)
    # 1: dd001 idle 8 dirs (2x = 256px)
    # 2: ba026 key poses (idle, walk, run, attack, hurt, die, rest) + 1x strip comparison
    # 3: dd001 key poses (idle, walk, run, attack, hurt, die, rest) + 1x strip comparison
    board_w = pad + cols * (cell_2x + pad)
    row_1x_h = 156
    board_h = head_h + 4 * (cell_2x + lbl_h + pad) + (row_1x_h + lbl_h + pad) + pad
    board = Image.new("RGBA", (board_w, board_h), (28, 30, 36, 255))
    draw = ImageDraw.Draw(board)
    f_hdr = load_font(20)
    f_lbl = load_font(13)
    draw.text(
        (pad, 18),
        "WAVE 1 CEL ANIME HiDPI 256x256 - Vo Mon Nam (ba026) & Vo Mon Nu (dd001) [2x + 1x LINEAR]",
        fill=(244, 232, 206, 255),
        font=f_hdr,
    )

    def draw_2x_cell(col: int, row: int, label: str, frame: Any, bg_rgb: tuple[int, int, int]) -> None:
        x0 = pad + col * (cell_2x + pad)
        y0 = head_h + row * (cell_2x + lbl_h + pad)
        cell_bg = Image.new("RGBA", (cell_2x, cell_2x), (*bg_rgb, 255))
        if shadow_im is not None:
            sh = shadow_im.resize((128, 78), Image.Resampling.BILINEAR)
            fy = round(cell_2x * FOOT_PIVOT["y"])
            cell_bg.alpha_composite(sh, (cell_2x // 2 - 64, fy - 42))
        cell_bg.alpha_composite(frame, (0, 0))
        board.alpha_composite(cell_bg, (x0, y0))
        draw.rectangle([x0 - 1, y0 - 1, x0 + cell_2x, y0 + cell_2x], outline=(78, 86, 98, 255), width=1)
        draw.text((x0 + 4, y0 + cell_2x + 5), label, fill=(224, 220, 208, 255), font=f_lbl)

    # Rows 0 & 1: 8 directions of idle (on warm neutral backdrop)
    for row_idx, code in enumerate(("ba026", "dd001")):
        for col_idx, dir_key in enumerate(DIRECTIONS_8):
            fr = _extract_sheet_frame(pack_dirs[code], manifests[code], "idle", dir_key, 0)
            draw_2x_cell(col_idx, row_idx, f"{code} idle | {dir_key}", fr, (148, 142, 126))

    # Rows 2 & 3: 7 poses (south-east) + 1x (128px) game-scale panel in column 7
    pose_samples = (
        ("idle", 0),
        ("walk", 0.25),
        ("run", 0.25),
        ("attack", 0.45),
        ("hurt", 0.45),
        ("die", 0.90),
        ("rest", 0.35),
    )
    for row_offset, code in enumerate(("ba026", "dd001")):
        row_idx = 2 + row_offset
        m = manifests[code]
        pdir = pack_dirs[code]
        for col_idx, (act, frac) in enumerate(pose_samples):
            fc = int(m["actions"][act]["frameCount"])
            idx = min(fc - 1, int(round(frac * (fc - 1))))
            fr = _extract_sheet_frame(pdir, m, act, "south-east", idx)
            bg_col = (212, 202, 182) if col_idx % 2 == 1 else (142, 136, 122)
            draw_2x_cell(col_idx, row_idx, f"{code} {act}[{idx}/{fc}]", fr, bg_col)

        # Column 7: 1x (128px LINEAR displayScale=0.5) comparison on dark & parchment backgrounds
        x0 = pad + 7 * (cell_2x + pad)
        y0 = head_h + row_idx * (cell_2x + lbl_h + pad)
        comp_bg = Image.new("RGBA", (cell_2x, cell_2x), (54, 58, 66, 255))
        parch = Image.new("RGBA", (cell_2x // 2, cell_2x), (222, 212, 192, 255))
        comp_bg.alpha_composite(parch, (cell_2x // 2, 0))
        for half_idx, act in enumerate(("idle", "attack")):
            fc = int(m["actions"][act]["frameCount"])
            idx = 0 if act == "idle" else min(fc - 1, int(round(0.45 * (fc - 1))))
            fr = _extract_sheet_frame(pdir, m, act, "south-east", idx)
            fr_1x = fr.resize((128, 128), Image.Resampling.BILINEAR)
            cx = half_idx * 128 + 64
            fy = 158
            if shadow_im is not None:
                sh_1x = shadow_im.resize((64, 39), Image.Resampling.BILINEAR)
                comp_bg.alpha_composite(sh_1x, (cx - 32, fy - 21))
            comp_bg.alpha_composite(fr_1x, (half_idx * 128, fy - round(128 * FOOT_PIVOT["y"])))
        board.alpha_composite(comp_bg, (x0, y0))
        draw.rectangle([x0 - 1, y0 - 1, x0 + cell_2x, y0 + cell_2x], outline=(78, 86, 98, 255), width=1)
        draw.text((x0 + 4, y0 + cell_2x + 5), f"{code} 1x (128px LINEAR)", fill=(224, 220, 208, 255), font=f_lbl)

    # Row 4: 8x game-scale 1x (128px LINEAR) showcase for ba026 & dd001 (idle, run, attack, rest)
    y_1x = head_h + 4 * (cell_2x + lbl_h + pad)
    row_1x_items = [
        ("ba026", "idle", 0.0, (74, 108, 70)),
        ("ba026", "run", 0.25, (148, 142, 126)),
        ("ba026", "attack", 0.45, (212, 202, 182)),
        ("ba026", "rest", 0.35, (54, 58, 66)),
        ("dd001", "idle", 0.0, (74, 108, 70)),
        ("dd001", "run", 0.25, (148, 142, 126)),
        ("dd001", "attack", 0.45, (212, 202, 182)),
        ("dd001", "rest", 0.35, (54, 58, 66)),
    ]
    for col_idx, (code, act, frac, bg_rgb) in enumerate(row_1x_items):
        m = manifests[code]
        pdir = pack_dirs[code]
        fc = int(m["actions"][act]["frameCount"])
        idx = min(fc - 1, int(round(frac * (fc - 1))))
        fr = _extract_sheet_frame(pdir, m, act, "south-east", idx)
        fr_1x = fr.resize((128, 128), Image.Resampling.BILINEAR)
        x0 = pad + col_idx * (cell_2x + pad)
        cell_bg = Image.new("RGBA", (cell_2x, row_1x_h), (*bg_rgb, 255))
        cx = cell_2x // 2
        fy = row_1x_h - 14
        if shadow_im is not None:
            sh_1x = shadow_im.resize((64, 39), Image.Resampling.BILINEAR)
            cell_bg.alpha_composite(sh_1x, (cx - 32, fy - 21))
        cell_bg.alpha_composite(fr_1x, (cx - 64, fy - round(128 * FOOT_PIVOT["y"])))
        board.alpha_composite(cell_bg, (x0, y_1x))
        draw.rectangle([x0 - 1, y_1x - 1, x0 + cell_2x, y_1x + row_1x_h], outline=(78, 86, 98, 255), width=1)
        draw.text((x0 + 4, y_1x + row_1x_h + 5), f"1x {code} {act}", fill=(224, 220, 208, 255), font=f_lbl)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    board.save(out_path)
    print(f"[PREVIEW] Saved contact proof sheet -> {out_path}")


def _run_blender_render(
    blender_exe: str,
    code: str,
    actions: str | None,
    directions: str,
    samples: int,
) -> None:
    cmd = [
        blender_exe,
        "-b",
        "-P",
        str(Path(__file__).resolve()),
        "--",
        "--mode",
        "render",
        "--code",
        code,
        "--directions",
        directions,
        "--samples",
        str(samples),
    ]
    if actions:
        cmd.extend(["--actions", actions])
    print(f"[BLENDER EXEC] {' '.join(cmd)}")
    proc = subprocess.run(cmd, check=False)
    # Blender 5.2 frequently exits with code 1 on shutdown (ID user decrement error) after writing all PNGs.
    if proc.returncode != 0:
        print(f"[BLENDER NOTE] {code} exited with code {proc.returncode}; validating rendered frames on disk...")
    only_acts = {s.strip().lower() for s in actions.split(",") if s.strip()} if actions else None
    only_dirs = resolve_directions(directions)
    _verify_raw_frames_exist(code, actions=only_acts, dirs=only_dirs)
    print(f"[BLENDER VERIFIED] All expected raw PNGs exist for {code}.")


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description="Cel Anime 256x256 character renderer & sheet packer.")
    parser.add_argument(
        "--mode",
        required=True,
        choices=("render", "postpack", "preview", "all"),
        help="Execution stage.",
    )
    parser.add_argument("--code", default="all", help="Character code: ba026, dd001, or all.")
    parser.add_argument("--actions", default=None, help="Optional comma-separated actions.")
    parser.add_argument("--directions", default="all", help="Compass directions ('all', 'south-east', or CSV).")
    parser.add_argument("--samples", type=int, default=16, help="EEVEE TAA samples.")
    args = parser.parse_args(argv)

    codes = ("ba026", "dd001") if args.code.strip().lower() == "all" else (args.code.strip().lower(),)
    for c in codes:
        if c not in CHAR_CONFIGS:
            raise ValueError(f"Unsupported character code '{c}', expected ba026 or dd001")

    only_actions = (
        {s.strip().lower() for s in args.actions.split(",") if s.strip()} if args.actions else None
    )

    if args.mode == "render":
        only_dirs = resolve_directions(args.directions)
        for c in codes:
            render_character_cel_raw(c, only_actions=only_actions, only_dirs=only_dirs, samples=args.samples)
        return

    if args.mode == "postpack":
        for c in codes:
            pack_cel_anime_character(c)
        return

    if args.mode == "preview":
        build_contact_preview_sheet()
        return

    if args.mode == "all":
        cfg = load_pipeline_config(CONFIG_PATH if CONFIG_PATH.is_file() else None)
        blender_exe = cfg["blender_exe"]
        if not Path(blender_exe).is_file():
            blender_exe = r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
        for c in codes:
            _run_blender_render(blender_exe, c, args.actions, args.directions, args.samples)
            if args.actions is None and args.directions == "all":
                pack_cel_anime_character(c)
        if args.actions is None and args.directions == "all" and set(codes) == {"ba026", "dd001"}:
            build_contact_preview_sheet()


if __name__ == "__main__":
    main()
