"""Pack Wave 1 (M1 Vertical Slice) Level B sprites, 0-KB LUTs, manifests, and preview boards/GIFs.

Outputs into art-source/wuxia-sprite-packs/:
  1. vo_mon_nam_ba026     (128px, 3-layer Holdout + Crimson LUT, 7 actions x 8 dirs)
  2. vo_mon_nu_dd001      (128px, composite, 7 actions x 8 dirs)
  3. mob_son_tac_bc003    (128px, composite, 7 actions x 8 dirs)
  4. mob_moc_nhan_za001   (128px, Wood LUT, 7 actions x 8 dirs)
  5. mob_dong_nhan_za001  (128px, Bronze LUT, 7 actions x 8 dirs)
  6. prop_tieu_xa         (256px at exact 43.39 px/m Level B density, idle/walk/run x 8 dirs)
Plus visual verification boards & GIFs in art-source/wuxia-sprite-packs/_previews/.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Callable

import numpy as np
from PIL import Image, ImageDraw

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.constants import (  # noqa: E402
    CAM_PITCH_DEG,
    CAM_TARGET_Z,
    CELL_SIZE,
    DIRECTIONS_8,
    ORTHO_SCALE,
    compute_foot_pivot,
    load_pipeline_config,
)
from wuxia_pipeline.level_b_core import (  # noqa: E402
    add_selout_ink_outline,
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

ACTION_FPS_MAP: dict[str, tuple[int, bool]] = {
    "idle": (8, True),
    "walk": (10, True),
    "run": (12, True),
    "attack": (12, False),
    "hurt": (12, False),
    "die": (10, False),
    "rest": (6, True),
}

ACTION_ORDER = ("idle", "walk", "run", "attack", "hurt", "die", "rest")


def build_za001_wood_palette(base_pal_f32: np.ndarray) -> np.ndarray:
    """0-KB LUT: map raw palette into matte dark cedar cowl and pale carved pine limbs."""
    out = base_pal_f32.copy()
    for i in range(len(out)):
        r, g, b = out[i]
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        cmax = max(r, g, b)
        cmin = min(r, g, b)
        sat = (cmax - cmin) / max(cmax, 1.0)
        is_limb_plate = (lum > 72.0) or (r > b + 12.0 and sat > 0.20 and lum > 46.0)
        if is_limb_plate:
            u = float(np.clip((lum - 46.0) / 108.0, 0.0, 1.0) ** 0.85)
            out[i, 0] = 118.0 + 116.0 * u
            out[i, 1] = 82.0 + 114.0 * u
            out[i, 2] = 46.0 + 88.0 * u
        else:
            w = float(np.clip((lum - 7.0) / 65.0, 0.0, 1.0) ** 0.78)
            out[i, 0] = 38.0 + 120.0 * w
            out[i, 1] = 20.0 + 72.0 * w
            out[i, 2] = 14.0 + 40.0 * w
    return out


def build_za001_bronze_palette(base_pal_f32: np.ndarray) -> np.ndarray:
    """0-KB LUT: map raw palette into gleaming metallic Shaolin bronze and gold brass."""
    out = base_pal_f32.copy()
    for i in range(len(out)):
        r, g, b = out[i]
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        cmax = max(r, g, b)
        cmin = min(r, g, b)
        sat = (cmax - cmin) / max(cmax, 1.0)
        if sat > 0.28 and b > r + 15.0:
            t_patina = float(np.clip((lum - 8.0) / 110.0, 0.05, 1.0) ** 0.7)
            out[i, 0] = 44.0 + 86.0 * t_patina
            out[i, 1] = 92.0 + 92.0 * t_patina
            out[i, 2] = 74.0 + 78.0 * t_patina
        elif lum <= 24.0:
            t0 = float(np.clip((lum - 6.0) / 18.0, 0.0, 1.0))
            out[i, 0] = 48.0 + 44.0 * t0
            out[i, 1] = 36.0 + 34.0 * t0
            out[i, 2] = 12.0 + 10.0 * t0
        elif lum <= 72.0:
            t1 = float(np.clip((lum - 24.0) / 48.0, 0.0, 1.0) ** 0.85)
            out[i, 0] = 96.0 + 118.0 * t1
            out[i, 1] = 74.0 + 100.0 * t1
            out[i, 2] = 24.0 + 34.0 * t1
        else:
            t2 = float(np.clip((lum - 72.0) / 82.0, 0.0, 1.0) ** 0.78)
            out[i, 0] = 186.0 + 69.0 * t2
            out[i, 1] = 146.0 + 92.0 * t2
            out[i, 2] = 44.0 + 108.0 * (t2 ** 1.35)
    return out


def _load_prepared_seq(
    frame_dir: Path,
    n_frames: int,
    target_res: int,
    border_margin: int = 2,
) -> list[tuple[np.ndarray, np.ndarray]]:
    seq: list[tuple[np.ndarray, np.ndarray]] = []
    for k in range(n_frames):
        fp = frame_dir / f"f_{k:02d}.png"
        if not fp.is_file():
            raise FileNotFoundError(f"Missing raw frame: {fp}")
        with Image.open(fp) as im:
            rgb, mask = prepare_pixel_frame(im, target_res=target_res)
            if border_margin > 0:
                # Reserve outer margin so 1px sel-out outline never touches cell borders.
                mask[:border_margin, :] = False
                mask[-border_margin:, :] = False
                mask[:, :border_margin] = False
                mask[:, -border_margin:] = False
                rgb = np.where(mask[:, :, None], rgb, 0.0)
            seq.append((rgb, mask))
    return seq


def _save_gif(rgb_frames: list[Image.Image], out_gif: Path, duration_ms: int = 90) -> None:
    if not rgb_frames:
        return
    gif_frames = quantize_gif_sequence(rgb_frames, colors=128)
    out_gif.parent.mkdir(parents=True, exist_ok=True)
    gif_frames[0].save(
        out_gif,
        save_all=True,
        append_images=gif_frames[1:],
        duration=duration_ms,
        loop=0,
        optimize=True,
        disposal=1,
    )
    print(f"Saved preview GIF -> {out_gif}")


def _emit_char_preview_board_and_gif(
    pack_id: str,
    title: str,
    comp_cache: dict[tuple[str, str], list[Image.Image]],
    foot_y_norm: float,
    previews_dir: Path,
    extra_layers_sample: tuple[Image.Image, Image.Image, Image.Image, Image.Image, Image.Image] | None = None,
) -> None:
    """Create a 2x NEAREST verification contact-sheet PNG and animated GIF."""
    cell_disp = 160
    pad = 12
    cols = max(8, len(ACTION_ORDER))
    rows = 3 if extra_layers_sample else 2
    w = cols * (cell_disp + pad) + pad
    h = 46 + rows * (cell_disp + 28 + pad) + pad
    board = Image.new("RGBA", (w, h), (22, 25, 30, 255))
    d = ImageDraw.Draw(board)
    f_hdr = load_font(16)
    f_lbl = load_font(12)
    d.text((14, 12), title, fill=(244, 232, 206, 255), font=f_hdr)

    def draw_cell(col: int, row: int, label: str, sp: Image.Image) -> None:
        x0 = pad + col * (cell_disp + pad)
        y0 = 46 + row * (cell_disp + 28 + pad)
        d.rounded_rectangle(
            [x0, y0, x0 + cell_disp, y0 + cell_disp + 24],
            radius=6,
            fill=(38, 42, 50, 255),
            outline=(70, 78, 92, 255),
            width=1,
        )
        cx = x0 + cell_disp // 2
        fy = y0 + cell_disp + 2
        cell_im = Image.new("RGBA", board.size, (0, 0, 0, 0))
        cell_im = draw_pixel_shadow(cell_im, cx, fy, 18, 6)
        paste_pivot(cell_im, scale_pixel_nearest(sp, 1), cx, fy, pivot_y=foot_y_norm)
        board.alpha_composite(cell_im)
        d.text((x0 + 6, y0 + cell_disp + 4), label, fill=(215, 224, 235, 255), font=f_lbl)

    # Row 0: 8 compass directions of walk (or idle)
    for col, dir_key in enumerate(DIRECTIONS_8):
        frames = comp_cache[("walk", dir_key)]
        draw_cell(col, 0, f"walk:{dir_key}", frames[0])

    # Row 1: Peak keyframe of all 7 canonical poses (south-east)
    for col, act in enumerate(ACTION_ORDER):
        frames = comp_cache[(act, "south-east")]
        mid = len(frames) // 2 if act in ("attack", "hurt") else (len(frames) - 1 if act == "die" else 0)
        draw_cell(col, 1, f"{act}[{mid}]", frames[mid])

    # Row 2 (optional): 3-layer Holdout + Composite + Crimson LUT proof
    if extra_layers_sample is not None:
        labels = ("1.body", "2.head", "3.weapon", "4.composite_1px", "5.crimson_LUT")
        for col, (lbl, sp) in enumerate(zip(labels, extra_layers_sample)):
            draw_cell(col, 2, lbl, sp)

    board_p = previews_dir / f"{pack_id}_board.png"
    board_p.parent.mkdir(parents=True, exist_ok=True)
    board.save(board_p)
    print(f"Saved preview board -> {board_p}")

    # Animated GIF cycling idle -> walk -> run -> attack -> hurt -> die -> rest (south-east)
    gw, gh = 260, 260
    cx, fy = gw // 2, 232
    bg = Image.new("RGBA", (gw, gh), (26, 29, 35, 255))
    bd = ImageDraw.Draw(bg)
    bd.rounded_rectangle([10, 32, gw - 10, gh - 10], radius=8, fill=(40, 45, 52, 255), outline=(74, 82, 95, 255), width=2)
    bg = draw_pixel_shadow(bg, cx, fy, 26, 9)
    rgb_seq: list[Image.Image] = []
    for act in ACTION_ORDER:
        for sp in comp_cache[(act, "south-east")]:
            fr = bg.copy()
            fd = ImageDraw.Draw(fr)
            fd.text((14, 8), f"{pack_id} :: {act}", fill=(244, 232, 206, 255), font=f_lbl)
            paste_pivot(fr, scale_pixel_nearest(sp, 2), cx, fy, pivot_y=foot_y_norm)
            rgb_seq.append(fr.convert("RGB"))
    _save_gif(rgb_seq, previews_dir / f"{pack_id}.gif", duration_ms=90)


def pack_ba026_modular(
    work_dir: Path,
    packs_root: Path,
    previews_dir: Path,
    action_counts: dict[str, int],
) -> None:
    pack_id = "vo_mon_nam_ba026"
    raw_root = work_dir / "_raw_wave1" / "ba026"
    passes = ("layer_body", "layer_head", "layer_weapon")
    budgets = {"layer_body": 32, "layer_head": 24, "layer_weapon": 18}

    prep: dict[str, dict[tuple[str, str], list[tuple[np.ndarray, np.ndarray]]]] = {p: {} for p in passes}
    pooled: dict[str, list[tuple[np.ndarray, np.ndarray]]] = {p: [] for p in passes}

    for act in ACTION_ORDER:
        n_frames = action_counts[act]
        for dir_key in DIRECTIONS_8:
            for p_name in passes:
                seq = _load_prepared_seq(raw_root / act / dir_key / p_name, n_frames, CELL_SIZE)
                prep[p_name][(act, dir_key)] = seq
                pooled[p_name].extend(seq)

    pal_by_pass = {p: build_master_palette(pooled[p], colors=budgets[p]) for p in passes}
    crimson_body_pal = build_crimson_gold_palette(pal_by_pass["layer_body"])

    out_dir = packs_root / pack_id
    sheets_dir = out_dir / "sheets"
    sheets_dir.mkdir(parents=True, exist_ok=True)

    manifest_actions: dict[str, Any] = {}
    comp_cache: dict[tuple[str, str], list[Image.Image]] = {}
    sample_layers: tuple[Image.Image, Image.Image, Image.Image, Image.Image, Image.Image] | None = None

    for act in ACTION_ORDER:
        n_frames = action_counts[act]
        fps, is_loop = ACTION_FPS_MAP[act]
        dir_entries: dict[str, Any] = {}

        for dir_key in DIRECTIONS_8:
            q_arrs: dict[str, list[np.ndarray]] = {p: [] for p in passes}
            crimson_arrs: list[np.ndarray] = []

            for p_name in passes:
                for k, (rgb, mask) in enumerate(prep[p_name][(act, dir_key)]):
                    rgba, idx_map = quantize_frame_indices(rgb, mask, pal_by_pass[p_name], with_outline=False)
                    assert_frame_hygiene(rgba, f"{pack_id}/{act}/{dir_key}/{p_name}/f_{k:02d}", check_border_clip=True)
                    q_arrs[p_name].append(rgba)
                    if p_name == "layer_body":
                        crim = apply_palette_lut(idx_map, crimson_body_pal)
                        assert_frame_hygiene(crim, f"{pack_id}/{act}/{dir_key}/body_crimson/f_{k:02d}", check_border_clip=True)
                        crimson_arrs.append(crim)

            comp_frames = [
                composite_modular_layers(
                    q_arrs["layer_body"][k],
                    q_arrs["layer_head"][k],
                    q_arrs["layer_weapon"][k],
                )
                for k in range(n_frames)
            ]
            for k, cf in enumerate(comp_frames):
                assert_frame_hygiene(np.asarray(cf), f"{pack_id}/{act}/{dir_key}/composite/f_{k:02d}", check_border_clip=True)

            comp_cache[(act, dir_key)] = comp_frames
            comp_fn = f"{act}_{dir_key}_composite.png"
            build_horizontal_sprite_sheet(comp_frames).save(sheets_dir / comp_fn)

            def save_strip(arrs: list[np.ndarray], fn: str) -> str:
                imgs = [Image.fromarray(a, mode="RGBA") for a in arrs]
                build_horizontal_sprite_sheet(imgs).save(sheets_dir / fn)
                return f"sheets/{fn}"

            body_rel = save_strip(q_arrs["layer_body"], f"{act}_{dir_key}_body.png")
            save_strip(crimson_arrs, f"{act}_{dir_key}_body_crimson.png")
            head_rel = save_strip(q_arrs["layer_head"], f"{act}_{dir_key}_head.png")
            wp_rel = save_strip(q_arrs["layer_weapon"], f"{act}_{dir_key}_weapon.png")

            dir_entries[dir_key] = {
                "composite": f"sheets/{comp_fn}",
                "layers": {
                    "body": body_rel,
                    "head": head_rel,
                    "weapon": wp_rel,
                },
            }

            if act == "attack" and dir_key == "south-east":
                pk = min(4, n_frames - 1)
                crim_comp = composite_modular_layers(
                    crimson_arrs[pk],
                    q_arrs["layer_head"][pk],
                    q_arrs["layer_weapon"][pk],
                )
                sample_layers = (
                    Image.fromarray(q_arrs["layer_body"][pk], mode="RGBA"),
                    Image.fromarray(q_arrs["layer_head"][pk], mode="RGBA"),
                    Image.fromarray(q_arrs["layer_weapon"][pk], mode="RGBA"),
                    comp_frames[pk],
                    crim_comp,
                )

        manifest_actions[act] = {
            "fps": fps,
            "loop": is_loop,
            "frameCount": n_frames,
            "directions": dir_entries,
        }

    pivot = compute_foot_pivot(CAM_TARGET_Z, ORTHO_SCALE, CAM_PITCH_DEG)
    manifest = build_pack_manifest(
        pack_id=pack_id,
        display_name="Vo Mon Nam (ba026)",
        character_code="ba026",
        actions=manifest_actions,
        cell_size=CELL_SIZE,
        foot_pivot=pivot,
        default_action="idle",
        default_direction="south-east",
        variants={"body": ["default", "crimson"], "head": ["default"], "weapon": ["wp2001a"]},
    )
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"PACKED {pack_id} -> {out_dir / 'manifest.json'}")
    _emit_char_preview_board_and_gif(
        pack_id,
        "Pack #1A: Vo Mon Vo Phai Nam (ba026) - Level B 128px + 3-Layer Holdout + Crimson LUT",
        comp_cache,
        pivot["y"],
        previews_dir,
        extra_layers_sample=sample_layers,
    )


def pack_mono_character(
    pack_id: str,
    display_name: str,
    character_code: str,
    raw_char_dir: Path,
    packs_root: Path,
    action_counts: dict[str, int],
    lut_fn: Callable[[np.ndarray], np.ndarray] | None = None,
) -> tuple[dict[tuple[str, str], list[Image.Image]], dict[str, float]]:
    prep: dict[tuple[str, str], list[tuple[np.ndarray, np.ndarray]]] = {}
    pooled: list[tuple[np.ndarray, np.ndarray]] = []
    for act in ACTION_ORDER:
        n_frames = action_counts[act]
        for dir_key in DIRECTIONS_8:
            seq = _load_prepared_seq(raw_char_dir / act / dir_key / "mono", n_frames, CELL_SIZE)
            prep[(act, dir_key)] = seq
            pooled.extend(seq)

    base_pal = build_master_palette(pooled, colors=36)
    swap_pal = lut_fn(base_pal) if lut_fn is not None else None

    out_dir = packs_root / pack_id
    sheets_dir = out_dir / "sheets"
    sheets_dir.mkdir(parents=True, exist_ok=True)

    manifest_actions: dict[str, Any] = {}
    comp_cache: dict[tuple[str, str], list[Image.Image]] = {}

    for act in ACTION_ORDER:
        n_frames = action_counts[act]
        fps, is_loop = ACTION_FPS_MAP[act]
        dir_entries: dict[str, Any] = {}
        for dir_key in DIRECTIONS_8:
            comp_frames: list[Image.Image] = []
            for k, (rgb, mask) in enumerate(prep[(act, dir_key)]):
                if swap_pal is not None:
                    _, idx_map = quantize_frame_indices(rgb, mask, base_pal, with_outline=False)
                    rgba = apply_palette_lut(idx_map, swap_pal)
                    rgba = add_selout_ink_outline(rgba, mask)
                else:
                    rgba, _ = quantize_frame_indices(rgb, mask, base_pal, with_outline=True)
                assert_frame_hygiene(rgba, f"{pack_id}/{act}/{dir_key}/f_{k:02d}", check_border_clip=True)
                comp_frames.append(Image.fromarray(rgba, mode="RGBA"))
            comp_cache[(act, dir_key)] = comp_frames
            fn = f"{act}_{dir_key}_composite.png"
            build_horizontal_sprite_sheet(comp_frames).save(sheets_dir / fn)
            dir_entries[dir_key] = {"composite": f"sheets/{fn}"}
        manifest_actions[act] = {
            "fps": fps,
            "loop": is_loop,
            "frameCount": n_frames,
            "directions": dir_entries,
        }

    pivot = compute_foot_pivot(CAM_TARGET_Z, ORTHO_SCALE, CAM_PITCH_DEG)
    manifest = build_pack_manifest(
        pack_id=pack_id,
        display_name=display_name,
        character_code=character_code,
        actions=manifest_actions,
        cell_size=CELL_SIZE,
        foot_pivot=pivot,
        default_action="idle",
        default_direction="south-east",
    )
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"PACKED {pack_id} -> {out_dir / 'manifest.json'}")
    return comp_cache, pivot


def pack_tieu_xa(work_dir: Path, packs_root: Path, previews_dir: Path) -> None:
    pack_id = "prop_tieu_xa"
    raw_root = work_dir / "_raw_tieu_xa"
    cell_size = 256
    n_frames = 6
    actions_src = ("idle", "walk")

    prep: dict[tuple[str, str], list[tuple[np.ndarray, np.ndarray]]] = {}
    pooled: list[tuple[np.ndarray, np.ndarray]] = []
    for act in actions_src:
        for dir_key in DIRECTIONS_8:
            seq = _load_prepared_seq(raw_root / act / dir_key, n_frames, cell_size)
            prep[(act, dir_key)] = seq
            pooled.extend(seq)

    pal = build_master_palette(pooled, colors=36)
    out_dir = packs_root / pack_id
    sheets_dir = out_dir / "sheets"
    sheets_dir.mkdir(parents=True, exist_ok=True)

    manifest_actions: dict[str, Any] = {}
    comp_cache: dict[tuple[str, str], list[Image.Image]] = {}

    for act, fps in (("idle", 6), ("walk", 8)):
        dir_entries: dict[str, Any] = {}
        for dir_key in DIRECTIONS_8:
            comp_frames: list[Image.Image] = []
            for k, (rgb, mask) in enumerate(prep[(act, dir_key)]):
                rgba, _ = quantize_frame_indices(rgb, mask, pal, with_outline=True)
                assert_frame_hygiene(rgba, f"{pack_id}/{act}/{dir_key}/f_{k:02d}", check_border_clip=True)
                comp_frames.append(Image.fromarray(rgba, mode="RGBA"))
            comp_cache[(act, dir_key)] = comp_frames
            fn = f"{act}_{dir_key}_composite.png"
            build_horizontal_sprite_sheet(comp_frames).save(sheets_dir / fn)
            dir_entries[dir_key] = {"composite": f"sheets/{fn}"}
        manifest_actions[act] = {
            "fps": fps,
            "loop": True,
            "frameCount": n_frames,
            "directions": dir_entries,
        }

    # Add 'run' alias referencing 'walk' strips at 12 fps so escort acceleration works seamlessly
    manifest_actions["run"] = {
        "fps": 12,
        "loop": True,
        "frameCount": n_frames,
        "directions": manifest_actions["walk"]["directions"],
    }

    pivot = compute_foot_pivot(cam_target_z=1.35, ortho_scale=ORTHO_SCALE * 2.0, cam_pitch_deg=CAM_PITCH_DEG)
    manifest = build_pack_manifest(
        pack_id=pack_id,
        display_name="Tieu Xa Ho Tieu (ed_n01/ed081)",
        character_code="ed_n01",
        actions=manifest_actions,
        cell_size=cell_size,
        foot_pivot=pivot,
        default_action="walk",
        default_direction="south-east",
    )
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"PACKED {pack_id} -> {out_dir / 'manifest.json'} (footPivot={pivot})")

    # Build Tieu Xa board (Row 0: 8 directions, Row 1: 6-frame wheel rotation strip at south-east) at crisp 1:1 256px
    cell_disp = 256
    pad = 12
    w = 8 * (cell_disp + pad) + pad
    h = 46 + 2 * (cell_disp + 28 + pad) + pad
    board = Image.new("RGBA", (w, h), (22, 25, 30, 255))
    d = ImageDraw.Draw(board)
    f_hdr = load_font(18)
    f_lbl = load_font(12)
    d.text((14, 12), "Pack #3: Tieu Xa (ed_n01 upright cart + separated spinning wheels + 2 waving flags, 256px Level B 1:1)", fill=(244, 232, 206, 255), font=f_hdr)

    def paste_cart_cell(col: int, row: int, label: str, sp: Image.Image) -> None:
        x0 = pad + col * (cell_disp + pad)
        y0 = 46 + row * (cell_disp + 28 + pad)
        d.rounded_rectangle(
            [x0, y0, x0 + cell_disp, y0 + cell_disp + 24],
            radius=6,
            fill=(38, 42, 50, 255),
            outline=(70, 78, 92, 255),
            width=1,
        )
        board.alpha_composite(sp, (x0, y0))
        d.text((x0 + 8, y0 + cell_disp + 4), label, fill=(215, 224, 235, 255), font=f_lbl)

    for col, dir_key in enumerate(DIRECTIONS_8):
        paste_cart_cell(col, 0, f"walk:{dir_key}", comp_cache[("walk", dir_key)][0])
    for col in range(n_frames):
        paste_cart_cell(col, 1, f"wheel_spin f{col} (SE)", comp_cache[("walk", "south-east")][col])
    paste_cart_cell(6, 1, "wheel_spin f0 (E)", comp_cache[("walk", "east")][0])
    paste_cart_cell(7, 1, "wheel_spin f3 (E)", comp_cache[("walk", "east")][3])

    board_p = previews_dir / "prop_tieu_xa_board.png"
    board.save(board_p)
    print(f"Saved preview board -> {board_p}")

    gw, gh = 320, 320
    bg = Image.new("RGBA", (gw, gh), (26, 29, 35, 255))
    bd = ImageDraw.Draw(bg)
    bd.rounded_rectangle([10, 34, gw - 10, gh - 10], radius=8, fill=(40, 45, 52, 255), outline=(74, 82, 95, 255), width=2)
    rgb_seq: list[Image.Image] = []
    for dir_key in ("south-east", "east", "north-east", "south"):
        for k in range(n_frames):
            fr = bg.copy()
            fd = ImageDraw.Draw(fr)
            fd.text((14, 10), f"Tieu Xa walk :: {dir_key} f{k}", fill=(244, 232, 206, 255), font=f_lbl)
            fr.alpha_composite(comp_cache[("walk", dir_key)][k], ((gw - 256) // 2, 42))
            rgb_seq.append(fr.convert("RGB"))
    _save_gif(rgb_seq, previews_dir / "prop_tieu_xa.gif", duration_ms=110)


def build_animal_audit_board(work_dir: Path, previews_dir: Path) -> None:
    raw_dir = work_dir / "_raw_animals"
    cards: list[tuple[str, str, Image.Image, Image.Image]] = []
    for code, note in (
        ("be0104", "be0104 (Black-White Wolf, 21 anims)"),
        ("be0107", "be0107 (Grey Wolf, 0 own anims)"),
    ):
        with Image.open(raw_dir / f"{code}_hd_south-east.png") as im_hd:
            hd_se = im_hd.convert("RGBA").resize((240, 240), Image.Resampling.LANCZOS)
        with Image.open(raw_dir / f"{code}_hd_west.png") as im_hw:
            hd_w = im_hw.convert("RGBA").resize((240, 240), Image.Resampling.LANCZOS)
        with Image.open(raw_dir / f"{code}_levelb_south-east.png") as im_lb:
            rgb, mask = prepare_pixel_frame(im_lb, CELL_SIZE)
            pal = build_master_palette([(rgb, mask)], colors=32)
            rgba, _ = quantize_frame_indices(rgb, mask, pal, with_outline=True)
            assert_frame_hygiene(rgba, f"animal/{code}/se", check_border_clip=True)
            lb_se = scale_pixel_nearest(Image.fromarray(rgba, mode="RGBA"), 2)
        # Compose HD + Level B card
        cards.append((code, note, hd_se, lb_se))
        cards.append((code + "_w", f"{code} side (west)", hd_w, lb_se))

    w, h = 1080, 620
    board = Image.new("RGBA", (w, h), (22, 25, 30, 255))
    d = ImageDraw.Draw(board)
    f_hdr = load_font(17)
    f_lbl = load_font(13)
    d.text((16, 12), "Animal Species Audit: be0104 & be0107 (Canines_grey_wolf) -> Both = Lang Doc, Neither = Bear (Hoi Hung Da)", fill=(244, 232, 206, 255), font=f_hdr)

    panels = [
        ("be0104 HD (SE)", cards[0][2], 20, 56),
        ("be0104 HD (West)", cards[1][2], 280, 56),
        ("be0104 Level B 128px @2x", cards[0][3], 540, 56),
        ("be0107 HD (SE)", cards[2][2], 20, 336),
        ("be0107 HD (West)", cards[3][2], 280, 336),
        ("be0107 Level B 128px @2x", cards[2][3], 540, 336),
    ]
    for lbl, im, x0, y0 in panels:
        d.rounded_rectangle([x0, y0, x0 + 244, y0 + 266], radius=6, fill=(38, 42, 50, 255), outline=(74, 82, 95, 255), width=1)
        board.alpha_composite(im.resize((236, 236), Image.Resampling.NEAREST if "Level B" in lbl else Image.Resampling.LANCZOS), (x0 + 4, y0 + 4))
        d.text((x0 + 8, y0 + 244), lbl, fill=(220, 228, 238, 255), font=f_lbl)

    # Verdict box on the right
    d.rounded_rectangle([806, 56, 1060, 602], radius=8, fill=(32, 36, 44, 255), outline=(105, 130, 96, 255), width=2)
    verdict_lines = [
        "VERDICT (Wave 1):",
        "",
        "1. be0104:",
        "   Black-and-white Wolf",
        "   (mesh: Canines_grey_wolf)",
        "   21 anim clips in bundle.",
        "   -> MATCHES Lang Doc!",
        "",
        "2. be0107:",
        "   Grey-blue Wolf",
        "   (same mesh, darker fur)",
        "   0 dedicated clips.",
        "   -> Alternate Wolf LUT.",
        "",
        "3. Hoi Hung Da (Bear):",
        "   NOT PRESENT in be0104",
        "   or be0107.",
        "   Must check be0101/03/05",
        "   or create new Bear.",
    ]
    for idx, line in enumerate(verdict_lines):
        col = (146, 224, 150, 255) if "MATCHES" in line else ((246, 174, 106, 255) if "NOT PRESENT" in line else (225, 232, 240, 255))
        d.text((820, 74 + idx * 24), line, fill=col, font=f_lbl)

    out_p = previews_dir / "animal_audit_be0104_be0107.png"
    board.save(out_p)
    print(f"Saved animal audit board -> {out_p}")


def emit_za001_comparison_board(
    wood_cache: dict[tuple[str, str], list[Image.Image]],
    bronze_cache: dict[tuple[str, str], list[Image.Image]],
    foot_y_norm: float,
    previews_dir: Path,
) -> None:
    cell_disp = 160
    pad = 12
    cols = 8
    rows = 3
    w = cols * (cell_disp + pad) + pad
    h = 46 + rows * (cell_disp + 28 + pad) + pad
    board = Image.new("RGBA", (w, h), (22, 25, 30, 255))
    d = ImageDraw.Draw(board)
    f_hdr = load_font(16)
    f_lbl = load_font(12)
    d.text((14, 12), "Pack #2B/#2C: Moc Nhan (Wood LUT) vs Dong Nhan (Bronze LUT) - za001 Level B 128px", fill=(244, 232, 206, 255), font=f_hdr)

    def draw_cell(col: int, row: int, label: str, sp: Image.Image) -> None:
        x0 = pad + col * (cell_disp + pad)
        y0 = 46 + row * (cell_disp + 28 + pad)
        d.rounded_rectangle([x0, y0, x0 + cell_disp, y0 + cell_disp + 24], radius=6, fill=(38, 42, 50, 255), outline=(70, 78, 92, 255), width=1)
        cx = x0 + cell_disp // 2
        fy = y0 + cell_disp + 2
        ci = Image.new("RGBA", board.size, (0, 0, 0, 0))
        ci = draw_pixel_shadow(ci, cx, fy, 18, 6)
        paste_pivot(ci, sp, cx, fy, pivot_y=foot_y_norm)
        board.alpha_composite(ci)
        d.text((x0 + 6, y0 + cell_disp + 4), label, fill=(215, 224, 235, 255), font=f_lbl)

    for col, act in enumerate(ACTION_ORDER):
        mid = len(wood_cache[(act, "south-east")]) // 2 if act in ("attack", "hurt") else (len(wood_cache[(act, "south-east")]) - 1 if act == "die" else 0)
        draw_cell(col, 0, f"wood:{act}[{mid}]", wood_cache[(act, "south-east")][mid])
        draw_cell(col, 1, f"bronze:{act}[{mid}]", bronze_cache[(act, "south-east")][mid])
    for col, dir_key in enumerate(DIRECTIONS_8):
        draw_cell(col, 2, f"bronze:{dir_key}", bronze_cache[("idle", dir_key)][0])

    out_p = previews_dir / "mob_za001_wood_vs_bronze_board.png"
    board.save(out_p)
    print(f"Saved preview board -> {out_p}")

    for pid, cache in (("mob_moc_nhan_za001", wood_cache), ("mob_dong_nhan_za001", bronze_cache)):
        gw, gh = 260, 260
        cx, fy = gw // 2, 232
        bg = Image.new("RGBA", (gw, gh), (26, 29, 35, 255))
        bd = ImageDraw.Draw(bg)
        bd.rounded_rectangle([10, 32, gw - 10, gh - 10], radius=8, fill=(40, 45, 52, 255), outline=(74, 82, 95, 255), width=2)
        bg = draw_pixel_shadow(bg, cx, fy, 26, 9)
        rgb_seq: list[Image.Image] = []
        for act in ACTION_ORDER:
            for sp in cache[(act, "south-east")]:
                fr = bg.copy()
                ImageDraw.Draw(fr).text((14, 8), f"{pid} :: {act}", fill=(244, 232, 206, 255), font=f_lbl)
                paste_pivot(fr, scale_pixel_nearest(sp, 2), cx, fy, pivot_y=foot_y_norm)
                rgb_seq.append(fr.convert("RGB"))
        _save_gif(rgb_seq, previews_dir / f"{pid}.gif", duration_ms=90)


def main() -> None:
    parser = argparse.ArgumentParser(description="Pack all Wave 1 M1 sprite packs and visual preview boards.")
    parser.add_argument("--config", type=Path, default=None)
    parser.add_argument("--only", default="all", help="Comma-separated: ba026,dd001,bc003,za001,tieu_xa,animals or 'all'")
    args = parser.parse_args()

    cfg = load_pipeline_config(args.config)
    work_dir = Path(cfg["work_dir"])
    packs_root = Path(cfg["output_packs_dir"])
    previews_dir = packs_root / "_previews"
    previews_dir.mkdir(parents=True, exist_ok=True)

    rep_path = work_dir / "bake-wave1-report.json"
    counts_by_code: dict[str, dict[str, int]] = {}
    if rep_path.is_file():
        rep = json.loads(rep_path.read_text(encoding="utf-8"))
        for it in rep.get("wave1", []):
            counts_by_code.setdefault(it["code"], {})[it["action"]] = int(it["frameCount"])

    targets = {"ba026", "dd001", "bc003", "za001", "tieu_xa", "animals"} if args.only == "all" else {
        s.strip().lower() for s in args.only.split(",") if s.strip()
    }

    if "ba026" in targets:
        pack_ba026_modular(work_dir, packs_root, previews_dir, counts_by_code["ba026"])

    if "dd001" in targets:
        comp, piv = pack_mono_character(
            "vo_mon_nu_dd001",
            "Vo Mon Nu (dd001)",
            "dd001",
            work_dir / "_raw_wave1" / "dd001",
            packs_root,
            counts_by_code["dd001"],
        )
        _emit_char_preview_board_and_gif(
            "vo_mon_nu_dd001",
            "Pack #1B: Vo Mon Vo Phai Nu (dd001) - Level B 128px (7 poses x 8 dirs)",
            comp,
            piv["y"],
            previews_dir,
        )

    if "bc003" in targets:
        comp, piv = pack_mono_character(
            "mob_son_tac_bc003",
            "Son Tac Luc Lam (bc003)",
            "bc003",
            work_dir / "_raw_wave1" / "bc003",
            packs_root,
            counts_by_code["bc003"],
        )
        _emit_char_preview_board_and_gif(
            "mob_son_tac_bc003",
            "Pack #2A: Quai Son Tac (bc003) - Level B 128px (7 poses x 8 dirs)",
            comp,
            piv["y"],
            previews_dir,
        )

    if "za001" in targets:
        wood_comp, piv = pack_mono_character(
            "mob_moc_nhan_za001",
            "Moc Nhan (za001 Wood LUT)",
            "za001",
            work_dir / "_raw_wave1" / "za001",
            packs_root,
            counts_by_code["za001"],
            lut_fn=build_za001_wood_palette,
        )
        bronze_comp, _ = pack_mono_character(
            "mob_dong_nhan_za001",
            "Dong Nhan (za001 Bronze LUT)",
            "za001",
            work_dir / "_raw_wave1" / "za001",
            packs_root,
            counts_by_code["za001"],
            lut_fn=build_za001_bronze_palette,
        )
        emit_za001_comparison_board(wood_comp, bronze_comp, piv["y"], previews_dir)

    if "tieu_xa" in targets:
        pack_tieu_xa(work_dir, packs_root, previews_dir)

    if "animals" in targets:
        build_animal_audit_board(work_dir, previews_dir)

    print("PACK_WAVE1_M1_COMPLETE")


if __name__ == "__main__":
    main()
