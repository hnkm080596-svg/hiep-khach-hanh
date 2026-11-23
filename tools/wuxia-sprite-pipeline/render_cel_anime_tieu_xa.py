"""Render and pack Cel Anime prop_tieu_xa (Tieu Xa convoy cart) + Wave 1 proof sheet.

Runs Blender 5.2 EEVEE with wuxia_pipeline.cel_anime_shaders 'anime_char' preset (Freestyle OFF),
post-processes 512 -> 256 frames via anime_char + RGB bleed, publishes sheets and
manifests to BOTH art-source/wuxia-sprite-packs/prop_tieu_xa/ and
public/assets/sprites/prop_tieu_xa/, and writes:
  art-source/wuxia-sprite-packs/_previews/wave1_cel_vfx_and_cart.png
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.constants import (  # noqa: E402
    CAM_PITCH_DEG,
    DIRECTION_YAW_DEG,
    DIRECTIONS_8,
    ORTHO_SCALE,
    compute_foot_pivot,
    load_pipeline_config,
    resolve_directions,
)

TIEU_XA_ORTHO_SCALE = ORTHO_SCALE * 2.0  # 5.90m keeps 43.39 px/m world density at 256px
TIEU_XA_CAM_Z = 1.35
TIEU_XA_RAW_RES = 512
TIEU_XA_CELL_SIZE = 256
TIEU_XA_FRAMES = 6
DEFAULT_BLENDER_EXE = Path(r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe")


def _render_in_blender(
    work_dir: Path,
    directions: tuple[str, ...],
    samples: int,
    actions: tuple[str, ...] = ("idle", "walk"),
) -> None:
    """Blender-side EEVEE render using intact cart rig + wuxia_pipeline 'anime_char' shader."""
    import bpy
    from mathutils import Euler, Vector

    from render_modular_blender import build_pbr_material, setup_scene
    from render_tieu_xa_and_animals_blender import (
        _build_flag_material,
        _create_mesh_object,
        _parse_obj_arrays,
        _partition_cart_and_wheels,
    )
    from wuxia_pipeline.cel_anime_shaders import (
        convert_all_cel_materials,
        setup_cel_color_management,
        setup_cel_lighting,
    )

    idx_path = work_dir / "_tieu_xa" / "tieu-xa-index.json"
    tidx = json.loads(idx_path.read_text(encoding="utf-8"))

    scene = setup_scene(
        res_px=TIEU_XA_RAW_RES,
        samples=samples,
        ortho_scale=TIEU_XA_ORTHO_SCALE,
        cam_pitch_deg=CAM_PITCH_DEG,
        cam_target_z=TIEU_XA_CAM_Z,
    )

    image_cache: dict[tuple[str, str], Any] = {}
    mat_cart = bpy.data.materials.new("Mat_CartBody")
    build_pbr_material(mat_cart, tidx["materials"]["cart_body"], image_cache)
    mat_box = bpy.data.materials.new("Mat_CartBox")
    build_pbr_material(mat_box, tidx["materials"]["cart_box"], image_cache)
    mat_flag = _build_flag_material(tidx["materials"]["flag"], image_cache)

    verts, uvs, buckets, pivots = _partition_cart_and_wheels(Path(tidx["meshes"]["wooden_cart_03"]))

    root = bpy.data.objects.new("TieuXaRoot", None)
    root.rotation_mode = "XYZ"
    scene.collection.objects.link(root)

    cart_offset = bpy.data.objects.new("CartChassisPivot", None)
    cart_offset.parent = root
    cart_offset.rotation_mode = "XYZ"
    base_chassis_loc = Vector((-0.90, 0.0, 0.920))
    cart_offset.location = base_chassis_loc
    scene.collection.objects.link(cart_offset)

    body_obj = _create_mesh_object(
        "CartBody",
        verts,
        uvs,
        buckets["cart_body"][0],
        buckets["cart_body"][1],
        mat_cart,
    )
    body_obj.parent = cart_offset

    b_verts, b_uvs, b_tris, b_tuvs = _parse_obj_arrays(Path(tidx["meshes"]["wooden_cart_03_box"]))
    box_obj = _create_mesh_object("CartBox", b_verts, b_uvs, b_tris, b_tuvs, mat_box)
    box_obj.parent = cart_offset
    box_obj.location = (-0.12, 0.0, 0.62)

    wheels: dict[str, Any] = {}
    for wkey in ("wheel_left", "wheel_right"):
        px, py, pz = pivots[wkey]
        centered_verts = [(vx - px, vy - py, vz - pz) for vx, vy, vz in verts]
        w_obj = _create_mesh_object(
            wkey,
            centered_verts,
            uvs,
            buckets[wkey][0],
            buckets[wkey][1],
            mat_cart,
        )
        w_obj.parent = root
        w_obj.rotation_mode = "XYZ"
        w_obj.location = (px + base_chassis_loc.x, py + base_chassis_loc.y, pz + base_chassis_loc.z)
        wheels[wkey] = w_obj

    f_verts, f_uvs, f_tris, f_tuvs = _parse_obj_arrays(Path(tidx["meshes"]["flag_LOD01"]))
    flags: list[tuple[Any, tuple[float, float, float], float]] = []
    flag_configs = [
        ("FlagLeft", (-0.86, 0.72, 0.42), 0.0),
        ("FlagRight", (-0.86, -0.72, 0.42), math.pi * 0.65),
    ]
    for fname, floc, phase_off in flag_configs:
        f_obj = _create_mesh_object(fname, f_verts, f_uvs, f_tris, f_tuvs, mat_flag)
        f_obj.parent = cart_offset
        f_obj.rotation_mode = "XYZ"
        f_obj.location = floc
        f_obj.scale = (1.22, 1.22, 1.22)
        flags.append((f_obj, (math.radians(-10.0), 0.0, math.radians(180.0)), phase_off))

    # Apply Cel Anime 'anime_char' shader with Freestyle OFF (post handles clean cel outlines).
    n_conv = convert_all_cel_materials("anime_char")
    setup_cel_color_management(scene)
    setup_cel_lighting(scene, disable_shadow_sun_keep_main=False)
    scene.render.use_freestyle = False
    scene.view_layers[0].use_freestyle = False
    print(f"[CEL TIEU_XA] Converted {n_conv} materials to Cel Anime 'anime_char' preset")

    raw_root = work_dir / "_raw_cel_tieu_xa"
    for action in actions:
        for dir_key in directions:
            yaw_deg = DIRECTION_YAW_DEG[dir_key]
            root.rotation_euler = Euler((0.0, 0.0, math.radians(yaw_deg + 90.0)), "XYZ")

            out_dir = raw_root / action / dir_key
            out_dir.mkdir(parents=True, exist_ok=True)
            for old_png in out_dir.glob("f_*.png"):
                old_png.unlink()

            for k in range(TIEU_XA_FRAMES):
                frac = k / float(TIEU_XA_FRAMES)
                if action == "walk":
                    wheel_ang = frac * 2.0 * math.pi
                    bob_z = 0.028 * math.sin(4.0 * math.pi * frac)
                    yaw_flutter_amp = math.radians(10.0)
                    tilt_flutter_amp = math.radians(3.0)
                else:
                    wheel_ang = 0.0
                    bob_z = 0.0
                    yaw_flutter_amp = math.radians(6.5)
                    tilt_flutter_amp = math.radians(1.5)

                cart_offset.location = (base_chassis_loc.x, base_chassis_loc.y, base_chassis_loc.z + bob_z)
                for w_obj in wheels.values():
                    w_obj.rotation_euler = Euler((0.0, wheel_ang, 0.0), "XYZ")

                for f_obj, (rx0, ry0, rz0), phase_off in flags:
                    ang = 2.0 * math.pi * frac + phase_off
                    f_obj.rotation_euler = Euler(
                        (
                            rx0 + tilt_flutter_amp * math.cos(ang),
                            ry0 - abs(tilt_flutter_amp * math.sin(ang)),
                            rz0 + yaw_flutter_amp * math.sin(ang),
                        ),
                        "XYZ",
                    )

                bpy.context.view_layer.update()
                scene.render.filepath = str(out_dir / f"f_{k:02d}.png")
                bpy.ops.render.render(write_still=True)

            print(f"[CEL TIEU_XA] rendered {action}/{dir_key}: {TIEU_XA_FRAMES} frames")

    print("CEL_TIEU_XA_BLENDER_OK")


def _launch_blender_render(
    config_path: Path | None,
    work_dir: Path,
    blender_exe: Path,
    directions_spec: str,
    samples: int,
    actions: tuple[str, ...],
) -> None:
    """Run Blender 5.2 worker and validate rendered PNGs on disk (tolerant of Blender 5.2 exit=1)."""
    if not blender_exe.is_file():
        raise FileNotFoundError(f"Blender executable not found: {blender_exe}")

    cmd = [
        str(blender_exe),
        "-b",
        "-P",
        str(Path(__file__).resolve()),
        "--",
        "--blender-worker",
        "--work-dir",
        str(work_dir),
        "--directions",
        directions_spec,
        "--samples",
        str(samples),
        "--actions",
        ",".join(actions),
    ]
    if config_path is not None:
        cmd.extend(["--config", str(config_path)])

    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.stdout:
        for line in proc.stdout.splitlines():
            if line.startswith("[CEL TIEU_XA]") or "CEL_TIEU_XA_BLENDER_OK" in line:
                print(line)
    # Blender 5.2 frequently exits with 1 on shutdown (ID user decrement error) after finishing renders.
    if proc.returncode not in (0, 1):
        raise RuntimeError(
            f"Blender failed with exit code {proc.returncode}:\n{proc.stderr[-1500:]}"
        )

    dirs = resolve_directions(directions_spec)
    raw_root = work_dir / "_raw_cel_tieu_xa"
    missing: list[str] = []
    for act in actions:
        for d in dirs:
            for k in range(TIEU_XA_FRAMES):
                fp = raw_root / act / d / f"f_{k:02d}.png"
                if not fp.is_file() or fp.stat().st_size < 100:
                    missing.append(str(fp))
    if missing:
        raise RuntimeError(
            f"Blender did not produce all expected raw frames ({len(missing)} missing), "
            f"first={missing[0]}; stderr={proc.stderr[-1000:]}"
        )


def _postprocess_cart_frame(raw_png: Path) -> Any:
    """Downsample 512->256 premultiplied BOX -> apply anime_char_post -> RGB bleed for LINEAR."""
    import numpy as np
    from PIL import Image

    from wuxia_pipeline.cel_anime_shaders import anime_char_post, bleed_transparent_rgb

    with Image.open(raw_png) as im:
        arr = np.asarray(im.convert("RGBA"), dtype=np.float32)

    a = arr[:, :, 3:4] / 255.0
    pm = np.dstack([arr[:, :, :3] * a, arr[:, :, 3:4]])
    chans = [
        np.asarray(
            Image.fromarray(pm[:, :, c], mode="F").resize(
                (TIEU_XA_CELL_SIZE, TIEU_XA_CELL_SIZE),
                Image.Resampling.BOX,
            ),
            dtype=np.float32,
        )
        for c in range(4)
    ]
    a_out = np.clip(chans[3], 0.0, 255.0)
    rgb = np.zeros((TIEU_XA_CELL_SIZE, TIEU_XA_CELL_SIZE, 3), dtype=np.float32)
    safe_a = np.maximum(a_out / 255.0, 1e-4)
    vis = a_out > 1.0
    for c in range(3):
        rgb[:, :, c] = np.where(vis, np.clip(chans[c] / safe_a, 0.0, 255.0), 0.0)

    im_256 = Image.fromarray(
        np.dstack([np.clip(np.round(rgb), 0, 255), np.clip(np.round(a_out), 0, 255)]).astype(np.uint8),
        mode="RGBA",
    )
    styled = anime_char_post(im_256, sobel_thresh=190.0, border_pad=0, bleed_alpha=False)
    arr_out = np.asarray(styled, dtype=np.uint8).copy()

    # Enforce 2px clear outer border so LINEAR sampling never bleeds across strip cells.
    arr_out[:2, :, :] = 0
    arr_out[-2:, :, :] = 0
    arr_out[:, :2, :] = 0
    arr_out[:, -2:, :] = 0

    bleed_transparent_rgb(arr_out)

    return Image.fromarray(arr_out, mode="RGBA")


def pack_cel_anime_tieu_xa(
    work_dir: Path,
    art_packs_root: Path = REPO_ROOT / "art-source" / "wuxia-sprite-packs",
    public_packs_root: Path = REPO_ROOT / "public" / "assets" / "sprites",
) -> tuple[dict[tuple[str, str], list[Any]], dict[str, Any]]:
    """Post-process raw cart renders, verify hygiene, and publish to stage + public."""
    import numpy as np

    from wuxia_pipeline.level_b_core import (
        assert_frame_hygiene,
        build_horizontal_sprite_sheet,
        build_pack_manifest,
    )

    pack_id = "prop_tieu_xa"
    raw_root = work_dir / "_raw_cel_tieu_xa"
    stage_dir = art_packs_root / pack_id
    public_dir = public_packs_root / pack_id

    for root in (stage_dir, public_dir):
        sheets_dir = root / "sheets"
        sheets_dir.mkdir(parents=True, exist_ok=True)
        for old_png in sheets_dir.glob("*.png"):
            old_png.unlink()

    manifest_actions: dict[str, Any] = {}
    comp_cache: dict[tuple[str, str], list[Any]] = {}

    for act, fps in (("idle", 6), ("walk", 8)):
        dir_entries: dict[str, Any] = {}
        for dir_key in DIRECTIONS_8:
            frames: list[Any] = []
            for k in range(TIEU_XA_FRAMES):
                raw_p = raw_root / act / dir_key / f"f_{k:02d}.png"
                if not raw_p.is_file():
                    raise FileNotFoundError(f"Missing raw cart frame: {raw_p}")
                fr_im = _postprocess_cart_frame(raw_p)
                assert_frame_hygiene(
                    np.asarray(fr_im, dtype=np.uint8),
                    label=f"{pack_id}/{act}/{dir_key}/f_{k:02d}",
                    check_border_clip=True,
                )
                frames.append(fr_im)
            comp_cache[(act, dir_key)] = frames
            rel_path = f"sheets/{act}_{dir_key}_composite.png"
            sheet = build_horizontal_sprite_sheet(frames)
            assert sheet.size == (TIEU_XA_CELL_SIZE * TIEU_XA_FRAMES, TIEU_XA_CELL_SIZE)
            stage_out = stage_dir / rel_path
            pub_out = public_dir / rel_path
            sheet.save(stage_out, optimize=True)
            shutil.copy2(stage_out, pub_out)
            dir_entries[dir_key] = {"composite": rel_path}

        manifest_actions[act] = {
            "fps": fps,
            "loop": True,
            "frameCount": TIEU_XA_FRAMES,
            "directions": dir_entries,
        }

    # Preserve 'run' alias referencing 'walk' strips at 12 fps for escort acceleration.
    manifest_actions["run"] = {
        "fps": 12,
        "loop": True,
        "frameCount": TIEU_XA_FRAMES,
        "directions": manifest_actions["walk"]["directions"],
    }

    pivot = compute_foot_pivot(
        cam_target_z=TIEU_XA_CAM_Z,
        ortho_scale=TIEU_XA_ORTHO_SCALE,
        cam_pitch_deg=CAM_PITCH_DEG,
    )
    manifest = build_pack_manifest(
        pack_id=pack_id,
        display_name="Tieu Xa Ho Tieu (ed_n01/ed081)",
        character_code="ed_n01",
        actions=manifest_actions,
        cell_size=TIEU_XA_CELL_SIZE,
        foot_pivot=pivot,
        default_action="walk",
        default_direction="south-east",
    )
    # Keep world density 43.39 px/m (5.90m ortho -> 256px at displayScale=1) and smooth LINEAR filter.
    ordered_manifest: dict[str, Any] = {
        "schemaVersion": manifest["schemaVersion"],
        "packId": manifest["packId"],
        "displayName": manifest["displayName"],
        "characterCode": manifest["characterCode"],
        "cellSize": manifest["cellSize"],
        "displayScale": 1,
        "filterMode": "LINEAR",
        "footPivot": manifest["footPivot"],
        "defaultAction": manifest["defaultAction"],
        "defaultDirection": manifest["defaultDirection"],
        "actions": manifest["actions"],
    }
    man_text = json.dumps(ordered_manifest, indent=2)
    (stage_dir / "manifest.json").write_text(man_text, encoding="utf-8")
    (public_dir / "manifest.json").write_text(man_text, encoding="utf-8")
    print(
        f"[CEL TIEU_XA] Packed {pack_id} -> stage + public "
        f"(cellSize={ordered_manifest['cellSize']}, displayScale=1, filterMode=LINEAR, footPivot={pivot})"
    )
    return comp_cache, ordered_manifest


def build_wave1_cel_vfx_and_cart_proof(
    public_vfx_root: Path = REPO_ROOT / "public" / "assets" / "vfx",
    public_packs_root: Path = REPO_ROOT / "public" / "assets" / "sprites",
    out_preview: Path = REPO_ROOT / "art-source" / "wuxia-sprite-packs" / "_previews" / "wave1_cel_vfx_and_cart.png",
    comp_cache: dict[tuple[str, str], list[Any]] | None = None,
) -> Path:
    """Compose combined Wave 1 proof sheet for the 4 Cel Anime NORMAL VFX packs + prop_tieu_xa."""
    from PIL import Image, ImageDraw

    from build_cel_anime_vfx import build_vfx_contact_panel
    from wuxia_pipeline.level_b_core import load_font

    if comp_cache is None:
        pack_dir = public_packs_root / "prop_tieu_xa"
        comp_cache = {}
        for act in ("idle", "walk"):
            for d in DIRECTIONS_8:
                sh_p = pack_dir / "sheets" / f"{act}_{d}_composite.png"
                sh = Image.open(sh_p).convert("RGBA")
                comp_cache[(act, d)] = [
                    sh.crop((k * TIEU_XA_CELL_SIZE, 0, (k + 1) * TIEU_XA_CELL_SIZE, TIEU_XA_CELL_SIZE))
                    for k in range(TIEU_XA_FRAMES)
                ]

    vfx_panel = build_vfx_contact_panel(public_vfx_root, cell=112, pad=8, label_w=196)

    cart_cell = 188
    cart_pad = 10
    cart_cols = 8
    cart_rows = 2
    cart_w = max(vfx_panel.width, cart_cols * (cart_cell + cart_pad) + cart_pad * 2)
    cart_hdr_h = 44
    cart_h = cart_hdr_h + cart_rows * (cart_cell + 26 + cart_pad) + 12

    board_w = max(vfx_panel.width, cart_w)
    board_h = 48 + vfx_panel.height + cart_h + 16
    board = Image.new("RGBA", (board_w, board_h), (20, 23, 28, 255))
    d = ImageDraw.Draw(board)
    f_title = load_font(18)
    f_hdr = load_font(15)
    f_lbl = load_font(12)

    d.text(
        (14, 12),
        "Wave 1 Cel Anime Proof Sheet: 4 VFX Packs (Mau 3B NORMAL) + Convoy Cart prop_tieu_xa (anime + anime_char)",
        fill=(248, 236, 206, 255),
        font=f_title,
    )
    board.alpha_composite(vfx_panel, ((board_w - vfx_panel.width) // 2, 46))

    y_cart0 = 46 + vfx_panel.height + 10
    d.line([(12, y_cart0), (board_w - 12, y_cart0)], fill=(70, 78, 92, 255), width=2)
    d.text(
        (16, y_cart0 + 10),
        "prop_tieu_xa (cellSize=256, displayScale=1, LINEAR, footPivot={0.5, 0.6982}, 6f idle/walk @ 6/8fps, Freestyle OFF + anime_char)",
        fill=(248, 226, 168, 255),
        font=f_hdr,
    )

    row0_y = y_cart0 + cart_hdr_h
    row1_y = row0_y + cart_cell + 26 + cart_pad
    x_margin = (board_w - (cart_cols * (cart_cell + cart_pad) - cart_pad)) // 2

    def _draw_cart_tile(col: int, y_top: int, label: str, frame: Image.Image, bg_mode: str) -> None:
        x0 = x_margin + col * (cart_cell + cart_pad)
        bg_col = (122, 170, 84, 255) if bg_mode == "grass" else ((196, 185, 162, 255) if bg_mode == "stone" else (42, 46, 54, 255))
        d.rounded_rectangle(
            [x0, y_top, x0 + cart_cell - 1, y_top + cart_cell - 1],
            radius=6,
            fill=bg_col,
            outline=(78, 88, 102, 255),
            width=1,
        )
        disp = frame.resize((cart_cell, cart_cell), Image.Resampling.LANCZOS)
        board.alpha_composite(disp, (x0, y_top))
        d.text((x0 + 4, y_top + cart_cell + 4), label, fill=(214, 224, 236, 255), font=f_lbl)

    for col, dir_key in enumerate(DIRECTIONS_8):
        bg_m = "grass" if col % 2 == 0 else "stone"
        _draw_cart_tile(col, row0_y, f"walk:{dir_key} f0", comp_cache[("walk", dir_key)][0], bg_m)

    for col in range(TIEU_XA_FRAMES):
        _draw_cart_tile(col, row1_y, f"SE wheel+flag f{col}", comp_cache[("walk", "south-east")][col], "dark")
    _draw_cart_tile(6, row1_y, "idle:SE f0 (grass)", comp_cache[("idle", "south-east")][0], "grass")
    _draw_cart_tile(7, row1_y, "walk:E f3 (stone)", comp_cache[("walk", "east")][3], "stone")

    out_preview.parent.mkdir(parents=True, exist_ok=True)
    board.save(out_preview)
    print(f"[CEL TIEU_XA] Saved combined Wave 1 proof -> {out_preview} ({board.width}x{board.height})")
    return out_preview


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description="Render & pack Cel Anime prop_tieu_xa + Wave 1 proof sheet.")
    parser.add_argument("--config", type=Path, default=SCRIPT_DIR / "work" / "config.json")
    parser.add_argument("--work-dir", type=Path, default=None)
    parser.add_argument("--blender-exe", type=Path, default=None)
    parser.add_argument("--directions", default="all")
    parser.add_argument("--actions", default="idle,walk")
    parser.add_argument("--samples", type=int, default=24)
    parser.add_argument("--blender-worker", action="store_true", help="Internal flag when invoked inside Blender")
    parser.add_argument("--render-only", action="store_true")
    parser.add_argument("--pack-only", action="store_true")
    parser.add_argument("--proof-only", action="store_true")
    args = parser.parse_args(argv)

    cfg = load_pipeline_config(args.config if args.config.is_file() else None)
    work_dir = args.work_dir or Path(cfg["work_dir"])
    blender_exe = args.blender_exe or Path(cfg.get("blender_exe") or DEFAULT_BLENDER_EXE)
    actions = tuple(a.strip().lower() for a in args.actions.split(",") if a.strip())

    if args.blender_worker:
        _render_in_blender(work_dir, resolve_directions(args.directions), args.samples, actions)
        return

    if args.proof_only:
        build_wave1_cel_vfx_and_cart_proof()
        return

    if not args.pack_only:
        _launch_blender_render(
            args.config if args.config.is_file() else None,
            work_dir,
            blender_exe,
            args.directions,
            args.samples,
            actions,
        )
    if args.render_only:
        return

    comp_cache, _manifest = pack_cel_anime_tieu_xa(work_dir)
    build_wave1_cel_vfx_and_cart_proof(comp_cache=comp_cache)
    print("CEL_ANIME_TIEU_XA_COMPLETE")


if __name__ == "__main__":
    main()
