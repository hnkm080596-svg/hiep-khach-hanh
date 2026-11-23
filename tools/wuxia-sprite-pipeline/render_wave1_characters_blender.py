"""Blender 5.2 EEVEE 8-direction renderer for Wave 1 (M1) characters & mobs:
- ba026 (3-layer Depth-Holdout: layer_body, layer_head, layer_weapon)
- dd001, bc003, za001 (monolithic composite pass: mono)
Enforces exact Level B camera framing (ortho_scale=2.95, pitch=60 deg, target_z=1.22, 256x256 raw).
"""

from __future__ import annotations

import argparse
import json
import math
import struct
import sys
import zlib
from pathlib import Path
from typing import Any

import bpy
from mathutils import Euler

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from render_modular_blender import (  # noqa: E402
    _attach_extra_to_socket,
    _render_slot_pass,
    _set_frame_at_index,
    apply_materials,
    find_action_range,
    import_clean_gltf,
    make_holdout_variant,
    setup_scene,
)
from wuxia_pipeline.constants import (  # noqa: E402
    CAM_TARGET_Z,
    DIRECTION_YAW_DEG,
    RENDER_RES,
    load_pipeline_config,
    resolve_directions,
)

FALLBACK_WEAPON_BY_CODE: dict[str, str] = {
    "ba026": "wp2001a",
    "dd001": "wp2001a",
    "bc003": "wp3001a",
    "bb025": "wp2013a",
}


def _hide_weapon_objects(kept: list[Any]) -> None:
    for o in kept:
        ol = o.name.lower()
        if "slot_weapon_" in ol or ol.startswith("wp"):
            o.hide_render = True
            o.hide_viewport = True


def _thicken_thin_weapon_meshes(kept: list[Any], min_cross_factor: float = 2.35, mid_cross_factor: float = 1.45) -> None:
    """Widen ultra-thin sword blades perpendicular to length axis so 128px downsampling never beads into dots."""
    for o in kept:
        if o.type != "MESH" or o.hide_render:
            continue
        ol = o.name.lower()
        if "slot_weapon_" not in ol and not ol.startswith("wp"):
            continue
        verts = o.data.vertices
        if not verts:
            continue
        spans = [
            max(v.co[k] for v in verts) - min(v.co[k] for v in verts)
            for k in range(3)
        ]
        order = sorted(range(3), key=lambda k: spans[k])
        factors = [1.0, 1.0, 1.0]
        factors[order[0]] = min_cross_factor
        factors[order[1]] = mid_cross_factor
        factors[order[2]] = 1.03
        o.scale = (o.scale[0] * factors[0], o.scale[1] * factors[1], o.scale[2] * factors[2])


def _ensure_weapon_attached_if_needed(
    code: str,
    action: str,
    kept: list[Any],
    extras_idx: dict[str, Any],
) -> None:
    if action in ("rest", "die"):
        _hide_weapon_objects(kept)
        return
    wp_key = FALLBACK_WEAPON_BY_CODE.get(code)
    if not wp_key:
        return
    has_visible_weapon_mesh = any(
        o.type == "MESH"
        and not o.hide_render
        and ("slot_weapon_" in o.name.lower() or o.name.lower().startswith("wp"))
        for o in kept
    )
    if not has_visible_weapon_mesh and wp_key in extras_idx:
        _attach_extra_to_socket(
            kept,
            extras_idx,
            wp_key,
            "SLOT_WEAPON_A_SOCKET",
            f"SLOT_WEAPON_A_{wp_key}_mesh",
            is_weapon=True,
        )
    if code == "bb025":
        _thicken_thin_weapon_meshes(kept)


def _interp_curve(weights: tuple[float, ...], k: int, n_frames: int) -> float:
    if not weights:
        return 0.0
    if n_frames <= 1 or len(weights) == 1:
        return weights[0]
    if len(weights) == n_frames:
        return weights[k]
    pos = (k / float(n_frames - 1)) * (len(weights) - 1)
    idx0 = int(math.floor(pos))
    idx1 = min(len(weights) - 1, idx0 + 1)
    frac = pos - idx0
    return weights[idx0] * (1.0 - frac) + weights[idx1] * frac


def _apply_code_and_pose_framing(
    code: str,
    action: str,
    yaw_deg: float,
    roots: list[Any],
    k: int,
    n_frames: int,
) -> None:
    fwd_x = -math.sin(math.radians(yaw_deg))
    scale_vec = (0.86, 0.86, 0.86) if code == "za001" else (1.0, 1.0, 1.0)
    loc_x, loc_y = 0.0, 0.0
    if action == "attack" and code in ("ba026", "dd001", "bb025"):
        w = _interp_curve((0.0, 0.25, 0.50, 0.80, 1.0, 1.0, 0.70, 0.40, 0.15, 0.0), k, n_frames)
        loc_x = (-0.40 if code == "bb025" else -0.46) * fwd_x * w
        loc_y = (0.28 if code == "ba026" else (0.24 if code == "bb025" else 0.20)) * w
    elif action == "attack" and code == "bc003":
        wx = _interp_curve((0.0, 0.30, 0.70, 1.0, 0.85, 0.70, 0.50, 0.30, 0.15, 0.0), k, n_frames)
        wy = _interp_curve((0.0, 0.30, 0.60, 0.80, 1.0, 1.0, 1.0, 1.0, 0.85, 0.0), k, n_frames)
        loc_x = -0.24 * fwd_x * wx
        loc_y = 0.24 * wy
    elif action == "rest" and code in ("ba026", "bb025"):
        loc_y = 0.50
    elif action == "hurt" and code in ("bc003", "dd001", "za001", "bb025"):
        w = _interp_curve((0.0, 0.70, 1.0, 1.0, 0.50, 0.0), k, n_frames)
        loc_y = 0.28 * w
    elif action == "die":
        if code in ("dd001", "za001"):
            t = min(1.0, (k / float(max(1, n_frames - 1))) * 1.45)
            loc_y = 0.95 * t
        else:
            loc_y = 0.55 * (k / float(max(1, n_frames - 1)))
    for r in roots:
        r.scale = scale_vec
        r.location = (loc_x, loc_y, 0.0)


def _png_chunk(tag: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(tag + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)


def _save_transparent_png(out_path: Path, res_px: int) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    raw = b"\x00" + (b"\x00" * (res_px * 4))
    compressed = zlib.compress(raw * res_px, level=6)
    ihdr = struct.pack(">IIBBBBB", res_px, res_px, 8, 6, 0, 0, 0)
    png_bytes = (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", compressed)
        + _png_chunk(b"IEND", b"")
    )
    out_path.write_bytes(png_bytes)


def render_item(
    item: dict[str, Any],
    pbr_index: dict[str, Any],
    extras_idx: dict[str, Any],
    raw_root: Path,
    directions: tuple[str, ...],
    res_px: int,
    samples: int,
    cam_z: float,
) -> None:
    code = item["code"]
    action = item["action"]
    n_frames = int(item["frameCount"])
    is_modular = bool(item.get("modular"))

    scene = setup_scene(res_px=res_px, samples=samples, cam_target_z=cam_z)
    roots, kept = import_clean_gltf(Path(item["glb"]))
    apply_materials(kept, code, pbr_index)
    _ensure_weapon_attached_if_needed(code, action, kept, extras_idx)

    f0, f1 = find_action_range(kept, n_frames)

    if is_modular:
        solid_holdout = bpy.data.materials.new("HoldoutSolid")
        solid_holdout.use_nodes = True
        hnt = solid_holdout.node_tree
        hnt.nodes.clear()
        out_h = hnt.nodes.new("ShaderNodeOutputMaterial")
        hold_n = hnt.nodes.new("ShaderNodeHoldout")
        hnt.links.new(hold_n.outputs["Holdout"], out_h.inputs["Surface"])

        slots: dict[str, list[Any]] = {
            "BODY": [],
            "HEAD": [],
            "HAIR_A": [],
            "WEAPON_A": [],
        }
        orig_mats: dict[Any, list[Any]] = {}
        holdout_mats: dict[Any, list[Any]] = {}
        for o in kept:
            if o.type != "MESH" or o.hide_render:
                continue
            matched = next((sk for sk in slots if ("SLOT_" + sk + "_") in o.name), None)
            if matched is None:
                continue
            slots[matched].append(o)
            orig_mats[o] = [s.material for s in o.material_slots]
            holdout_mats[o] = [make_holdout_variant(m, solid_holdout) for m in orig_mats[o]]

        pass_defs = [
            ("layer_body", {"BODY"}, set()),
            ("layer_head", {"HEAD", "HAIR_A"}, {"BODY"}),
            ("layer_weapon", {"WEAPON_A"}, {"BODY", "HEAD", "HAIR_A"}),
        ]

        for dir_key in directions:
            yaw_deg = DIRECTION_YAW_DEG[dir_key]
            for r in roots:
                r.rotation_euler = Euler((0.0, 0.0, math.radians(yaw_deg)), "XYZ")
            for p_name, _, _ in pass_defs:
                (raw_root / code / action / dir_key / p_name).mkdir(parents=True, exist_ok=True)
            for k in range(n_frames):
                _set_frame_at_index(scene, f0, f1, k, n_frames)
                _apply_code_and_pose_framing(code, action, yaw_deg, roots, k, n_frames)
                bpy.context.view_layer.update()
                for p_name, norm_set, hold_set in pass_defs:
                    out_p = raw_root / code / action / dir_key / p_name / f"f_{k:02d}.png"
                    if p_name == "layer_weapon" and (action in ("rest", "die") or not slots["WEAPON_A"]):
                        _save_transparent_png(out_p, res_px)
                        continue
                    _render_slot_pass(scene, slots, orig_mats, holdout_mats, norm_set, hold_set, out_p)
            print(f"[MODULAR] {code}/{action}/{dir_key}: {n_frames}x{len(pass_defs)} frames")
    else:
        for dir_key in directions:
            yaw_deg = DIRECTION_YAW_DEG[dir_key]
            for r in roots:
                r.rotation_euler = Euler((0.0, 0.0, math.radians(yaw_deg)), "XYZ")
            out_dir = raw_root / code / action / dir_key / "mono"
            out_dir.mkdir(parents=True, exist_ok=True)
            for k in range(n_frames):
                _set_frame_at_index(scene, f0, f1, k, n_frames)
                _apply_code_and_pose_framing(code, action, yaw_deg, roots, k, n_frames)
                bpy.context.view_layer.update()
                scene.render.filepath = str(out_dir / f"f_{k:02d}.png")
                bpy.ops.render.render(write_still=True)
            print(f"[MONO] {code}/{action}/{dir_key}: {n_frames} frames")


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description="Render Wave 1 M1 character/mob sprites in Blender EEVEE.")
    parser.add_argument("--config", type=Path, default=None)
    parser.add_argument("--work-dir", type=Path, default=None)
    parser.add_argument("--report", type=Path, default=None)
    parser.add_argument("--pbr-index", type=Path, default=None)
    parser.add_argument("--extras-index", type=Path, default=None)
    parser.add_argument("--raw-root", type=Path, default=None)
    parser.add_argument("--codes", default=None, help="Optional comma-separated character codes")
    parser.add_argument("--actions", default=None, help="Optional comma-separated actions")
    parser.add_argument("--directions", default="all")
    parser.add_argument("--res", type=int, default=RENDER_RES)
    parser.add_argument("--samples", type=int, default=24)
    parser.add_argument("--cam-z", type=float, default=CAM_TARGET_Z)
    args = parser.parse_args(argv)

    cfg = load_pipeline_config(args.config)
    work_dir = args.work_dir or Path(cfg["work_dir"])
    directions = resolve_directions(args.directions)
    only_codes = {s.strip().lower() for s in args.codes.split(",") if s.strip()} if args.codes else None
    only_actions = {s.strip().lower() for s in args.actions.split(",") if s.strip()} if args.actions else None

    pbr_path = args.pbr_index or (work_dir / "_pbr_maps" / "pbr-index.json")
    pbr_index = json.loads(pbr_path.read_text(encoding="utf-8")) if pbr_path.is_file() else {}

    extras_path = args.extras_index or (work_dir / "_extracted_extras" / "extras-index.json")
    extras_idx = json.loads(extras_path.read_text(encoding="utf-8")) if extras_path.is_file() else {}

    rep_path = args.report or (work_dir / "bake-wave1-report.json")
    report = json.loads(rep_path.read_text(encoding="utf-8"))

    raw_root = args.raw_root or (work_dir / "_raw_wave1")
    for item in report.get("wave1", []):
        if not item.get("ok"):
            continue
        if only_codes and item["code"].lower() not in only_codes:
            continue
        if only_actions and item["action"].lower() not in only_actions:
            continue
        render_item(item, pbr_index, extras_idx, raw_root, directions, args.res, args.samples, args.cam_z)

    print("ALL_WAVE1_CHARS_RENDERED")


if __name__ == "__main__":
    main()
