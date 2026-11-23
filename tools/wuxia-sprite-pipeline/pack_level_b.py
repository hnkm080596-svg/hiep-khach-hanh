"""Pack rendered Wuxia modular Holdout passes and character clips into Level B (128px)
sprite sheets, individual PNG layers, and a validated MCS-compatible manifest.json.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.constants import (  # noqa: E402
    CAM_TARGET_Z,
    CELL_SIZE,
    MODULAR_PASSES,
    compute_foot_pivot,
    load_pipeline_config,
    resolve_directions,
)
from wuxia_pipeline.level_b_core import (  # noqa: E402
    apply_palette_lut,
    assert_frame_hygiene,
    build_crimson_gold_palette,
    build_horizontal_sprite_sheet,
    build_master_palette,
    build_pack_manifest,
    composite_modular_layers,
    draw_pixel_shadow,
    load_font,
    paste_pivot,
    prepare_pixel_frame,
    quantize_frame_indices,
    quantize_gif_sequence,
    scale_pixel_nearest,
)

# Normalize pilot action prefixes to canonical game/MCS action names.
DEFAULT_ACTION_ALIASES: dict[str, str] = {
    "mod_combat_idle": "combat_idle",
    "mod_combat_run": "combat_run",
    "mod_atk_sword_slash": "attack_slash",
    "mod_atk_sword_thrust": "attack_thrust",
    "mod_atk_saber_slash": "saber_slash",
    "mod_atk_saber_chop": "saber_chop",
    "gl_m_flute01": "flute",
    "gl_m_zither01": "zither",
}

PALETTE_BUDGETS: dict[str, int] = {
    "ref_mono": 36,
    "layer_body": 32,
    "layer_head_hairA": 24,
    "layer_head_hairB": 24,
    "layer_head_hatC": 28,
    "layer_weaponA": 18,
    "layer_weaponB": 18,
}


def _find_frame_dir(raw_root: Path, action: str, direction: str, pass_name: str) -> Path:
    nested = raw_root / action / direction / pass_name
    if nested.is_dir():
        return nested
    if direction == "south-east":
        flat = raw_root / action / pass_name
        if flat.is_dir():
            return flat
    raise FileNotFoundError(f"Missing rendered frame directory: {nested}")


def _emit_modular_preview_gif(
    comp_by_dir: dict[tuple[str, str], list[Image.Image]],
    directions: tuple[str, ...],
    actions_ordered: list[str],
    out_gif: Path,
    foot_y_norm: float,
) -> None:
    if not actions_ordered:
        return
    primary_dir = "south-east" if "south-east" in directions else directions[0]
    frames_seq: list[Image.Image] = []
    for act in actions_ordered:
        frames_seq.extend(comp_by_dir[(act, primary_dir)])
    if not frames_seq:
        return

    gw, gh = 320, 324
    cx, fy = gw // 2, 294
    base = Image.new("RGBA", (gw, gh), (28, 31, 36, 255))
    d = ImageDraw.Draw(base)
    d.rounded_rectangle([14, 34, gw - 14, gh - 8], radius=8, fill=(43, 47, 54, 255), outline=(74, 80, 92, 255), width=2)
    base = draw_pixel_shadow(base, cx, fy, 28, 9)
    d2 = ImageDraw.Draw(base)
    d2.text((16, 8), f"Wuxia Level B Preview ({primary_dir})", fill=(244, 232, 206, 255), font=load_font(14))

    rgb_frames = []
    for sp in frames_seq:
        fr = base.copy()
        paste_pivot(fr, scale_pixel_nearest(sp, 2), cx, fy, pivot_y=foot_y_norm)
        rgb_frames.append(fr.convert("RGB"))

    gif_frames = quantize_gif_sequence(rgb_frames, colors=128)
    out_gif.parent.mkdir(parents=True, exist_ok=True)
    gif_frames[0].save(
        out_gif,
        save_all=True,
        append_images=gif_frames[1:],
        duration=80,
        loop=0,
        optimize=True,
        disposal=1,
    )
    print(f"Saved preview GIF {out_gif}")


def pack_modular_pack(
    work_dir: Path,
    out_pack_dir: Path,
    pack_id: str,
    character_code: str,
    display_name: str,
    directions: tuple[str, ...],
    only_actions: set[str] | None,
    cam_z: float,
    emit_preview_gif: bool,
    fps_default: int = 12,
) -> Path:
    mod_report_p = work_dir / "bake-wuxia-modular-report.json"
    if not mod_report_p.is_file():
        mod_report_p = work_dir / "bake-wuxia-report.json"
    report = json.loads(mod_report_p.read_text(encoding="utf-8"))
    mod_items = [
        it for it in report.get("modular", [])
        if it.get("ok") and (only_actions is None or it["action"] in only_actions)
    ]
    if not mod_items:
        raise RuntimeError(f"No completed modular actions found in {mod_report_p}")

    raw_modular_dir = work_dir / "_raw_modular"
    prep_all: dict[str, dict[tuple[str, str], list[tuple[np.ndarray, np.ndarray]]]] = {p: {} for p in MODULAR_PASSES}
    pooled: dict[str, list[tuple[np.ndarray, np.ndarray]]] = {p: [] for p in MODULAR_PASSES}

    for item in mod_items:
        raw_action = item["action"]
        n_frames = int(item["frameCount"])
        for dir_key in directions:
            for p_name in MODULAR_PASSES:
                f_dir = _find_frame_dir(raw_modular_dir, raw_action, dir_key, p_name)
                seq = []
                for k in range(n_frames):
                    with Image.open(f_dir / f"f_{k:02d}.png") as im:
                        pm = prepare_pixel_frame(im, CELL_SIZE)
                        seq.append(pm)
                        pooled[p_name].append(pm)
                prep_all[p_name][(raw_action, dir_key)] = seq

    pal_by_pass = {p: build_master_palette(pooled[p], colors=PALETTE_BUDGETS[p]) for p in MODULAR_PASSES}
    crimson_body_pal = build_crimson_gold_palette(pal_by_pass["layer_body"])

    sheets_dir = out_pack_dir / "sheets"
    layers_dir = out_pack_dir / "layers"
    sheets_dir.mkdir(parents=True, exist_ok=True)
    layers_dir.mkdir(parents=True, exist_ok=True)

    manifest_actions: dict[str, dict[str, Any]] = {}
    comp_preview_cache: dict[tuple[str, str], list[Image.Image]] = {}
    ordered_canon_actions: list[str] = []

    for item in mod_items:
        raw_action = item["action"]
        canon_action = DEFAULT_ACTION_ALIASES.get(raw_action, raw_action)
        ordered_canon_actions.append(canon_action)
        n_frames = int(item["frameCount"])
        is_loop = bool("idle" in raw_action or "run" in raw_action or "walk" in raw_action)
        dir_entries: dict[str, Any] = {}

        for dir_key in directions:
            quant_arrays: dict[str, list[np.ndarray]] = {}
            crimson_arrays: list[np.ndarray] = []

            for p_name in MODULAR_PASSES:
                arr_list = []
                out_frame_dir = layers_dir / canon_action / dir_key / p_name
                out_frame_dir.mkdir(parents=True, exist_ok=True)
                is_ref = p_name == "ref_mono"

                for k, (rgb, mask) in enumerate(prep_all[p_name][(raw_action, dir_key)]):
                    rgba, idx_map = quantize_frame_indices(rgb, mask, pal_by_pass[p_name], with_outline=is_ref)
                    assert_frame_hygiene(rgba, label=f"{canon_action}/{dir_key}/{p_name}/f_{k:02d}")
                    Image.fromarray(rgba, mode="RGBA").save(out_frame_dir / f"f_{k:02d}.png")
                    arr_list.append(rgba)
                    if p_name == "layer_body":
                        crim_rgba = apply_palette_lut(idx_map, crimson_body_pal)
                        assert_frame_hygiene(crim_rgba, label=f"{canon_action}/{dir_key}/body_crimson/f_{k:02d}")
                        crimson_arrays.append(crim_rgba)
                quant_arrays[p_name] = arr_list

            def save_strip(arrs: list[np.ndarray], filename: str) -> str:
                imgs = [Image.fromarray(a, mode="RGBA") for a in arrs]
                build_horizontal_sprite_sheet(imgs).save(sheets_dir / filename)
                return f"sheets/{filename}"

            comp_frames = [
                composite_modular_layers(
                    quant_arrays["layer_body"][k],
                    quant_arrays["layer_head_hairA"][k],
                    quant_arrays["layer_weaponA"][k],
                )
                for k in range(n_frames)
            ]
            comp_filename = f"{canon_action}_{dir_key}_composite.png"
            build_horizontal_sprite_sheet(comp_frames).save(sheets_dir / comp_filename)
            comp_preview_cache[(canon_action, dir_key)] = comp_frames

            body_rel = save_strip(quant_arrays["layer_body"], f"{canon_action}_{dir_key}_body.png")
            save_strip(crimson_arrays, f"{canon_action}_{dir_key}_body_crimson.png")
            head_rel = save_strip(quant_arrays["layer_head_hairA"], f"{canon_action}_{dir_key}_head_hairA.png")
            save_strip(quant_arrays["layer_head_hairB"], f"{canon_action}_{dir_key}_head_hairB.png")
            save_strip(quant_arrays["layer_head_hatC"], f"{canon_action}_{dir_key}_head_hatC.png")
            wp_rel = save_strip(quant_arrays["layer_weaponA"], f"{canon_action}_{dir_key}_weapon_A.png")
            save_strip(quant_arrays["layer_weaponB"], f"{canon_action}_{dir_key}_weapon_B.png")

            dir_entries[dir_key] = {
                "composite": f"sheets/{comp_filename}",
                "layers": {
                    "body": body_rel,
                    "head": head_rel,
                    "weapon": wp_rel,
                },
            }

        manifest_actions[canon_action] = {
            "fps": int(fps_default),
            "loop": is_loop,
            "frameCount": n_frames,
            "directions": dir_entries,
        }

    pivot = compute_foot_pivot(cam_target_z=cam_z)
    default_dir = "south-east" if "south-east" in directions else directions[0]
    default_action = "combat_idle" if "combat_idle" in manifest_actions else ordered_canon_actions[0]
    manifest = build_pack_manifest(
        pack_id=pack_id,
        display_name=display_name,
        character_code=character_code,
        actions=manifest_actions,
        cell_size=CELL_SIZE,
        foot_pivot=pivot,
        default_action=default_action,
        default_direction=default_dir,
        variants={
            "body": ["default", "crimson"],
            "head": ["hairA", "hairB", "hatC"],
            "weapon": ["weaponA", "weaponB"],
        },
    )

    manifest_path = out_pack_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    if emit_preview_gif:
        _emit_modular_preview_gif(
            comp_preview_cache,
            directions,
            ordered_canon_actions,
            out_pack_dir / f"{pack_id}_preview.gif",
            pivot["y"],
        )

    print(f"PACKED_SPRITE_MANIFEST -> {manifest_path} actions={list(manifest_actions.keys())} dirs={list(directions)}")
    return manifest_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Pack Level B 128px layered sprites and MCS manifest.json.")
    parser.add_argument("--config", type=Path, default=None)
    parser.add_argument("--work-dir", type=Path, default=None)
    parser.add_argument("--out-pack-dir", type=Path, default=None)
    parser.add_argument("--pack-id", default="ba026_wuxia")
    parser.add_argument("--character-code", default="ba026")
    parser.add_argument("--display-name", default="Wuxia Hero (ba026)")
    parser.add_argument("--directions", default="south-east")
    parser.add_argument("--actions", default=None)
    parser.add_argument("--cam-z", type=float, default=CAM_TARGET_Z)
    parser.add_argument("--fps", type=int, default=12)
    parser.add_argument("--emit-preview-gif", action="store_true")
    args = parser.parse_args()

    cfg = load_pipeline_config(args.config)
    work_dir = args.work_dir or Path(cfg["work_dir"])
    out_pack_dir = args.out_pack_dir or (Path(cfg["output_packs_dir"]) / args.pack_id)
    directions = resolve_directions(args.directions)
    only_actions = {s.strip() for s in args.actions.split(",") if s.strip()} if args.actions else None

    pack_modular_pack(
        work_dir=work_dir,
        out_pack_dir=out_pack_dir,
        pack_id=args.pack_id,
        character_code=args.character_code,
        display_name=args.display_name,
        directions=directions,
        only_actions=only_actions,
        cam_z=args.cam_z,
        emit_preview_gif=args.emit_preview_gif,
        fps_default=args.fps,
    )


if __name__ == "__main__":
    main()
