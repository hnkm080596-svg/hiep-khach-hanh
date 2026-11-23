"""Build the 4 Milestone M1 VFX flipbooks and contact preview board from AssetBundles/effects.

Outputs (staged in art-source/ pending visual approval, NOT published to public/assets/vfx/):
  - art-source/vfx/vfx_slash_basic/{vfx_slash_basic_sheet.png, vfx_slash_basic.vfx.json}
  - art-source/vfx/vfx_wind_strike/{vfx_wind_strike_sheet.png, vfx_wind_strike.vfx.json}
  - art-source/vfx/vfx_qinggong_dash/{vfx_qinggong_dash_sheet.png, vfx_qinggong_dash.vfx.json}
  - art-source/vfx/vfx_wuxing_burst/{vfx_wuxing_burst_sheet.png, vfx_wuxing_burst.vfx.json}
  - art-source/wuxia-sprite-packs/_previews/vfx_m1_board.png
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.constants import load_pipeline_config  # noqa: E402
from wuxia_pipeline.level_b_core import load_font  # noqa: E402

WANTED_EFFECT_TEXTURES = {
    "SemicirclesLight_w",
    "Flashes_2_w",
    "Wind_cut_w",
    "SlamWave_1_2",
    "Trail_w_02",
    "wispySmoke_w",
    "ShockWave_plan_w",
    "bagua",
    "Fire_burst",
    "CircleRainbow",
}


def extract_effects_textures(
    bundle_path: Path,
    unitypy_path: str,
    wanted: set[str] | None = None,
) -> dict[str, Image.Image]:
    """Load selected Texture2D assets from read-only Gu Long effects AssetBundle."""
    if unitypy_path and unitypy_path not in sys.path:
        sys.path.insert(0, unitypy_path)
    import UnityPy  # noqa: E402

    targets = wanted if wanted is not None else WANTED_EFFECT_TEXTURES
    env = UnityPy.load(str(bundle_path))
    found: dict[str, Image.Image] = {}
    for obj in env.objects:
        if obj.type.name != "Texture2D":
            continue
        data = obj.read()
        name = data.m_Name
        if name in targets and name not in found:
            found[name] = data.image.convert("RGBA")
            if len(found) == len(targets):
                break
    missing = targets - set(found.keys())
    if missing:
        raise KeyError(f"Missing required Texture2D(s) in effects bundle: {sorted(missing)}")
    return found


def _luma_rgb(im: Image.Image) -> np.ndarray:
    """Convert RGBA/RGB texture to float32 [0,1] RGB weighted by alpha."""
    arr = np.asarray(im.convert("RGBA"), dtype=np.float32) / 255.0
    return arr[:, :, :3] * arr[:, :, 3:4]


def _slice_grid_cell(sheet: Image.Image, cols: int, rows: int, idx: int) -> Image.Image:
    cw = sheet.width // cols
    ch = sheet.height // rows
    c = idx % cols
    r = idx // cols
    return sheet.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch))


def _add_tinted(
    canvas: np.ndarray,
    src_rgb: np.ndarray,
    tint: tuple[float, float, float],
    intensity: float,
) -> np.ndarray:
    t_arr = np.array(tint, dtype=np.float32)[None, None, :]
    return np.clip(canvas + src_rgb * t_arr * intensity, 0.0, 1.0)


def _blend_center(
    canvas: np.ndarray,
    sprite_rgb: np.ndarray,
    cx: int,
    cy: int,
    tint: tuple[float, float, float],
    intensity: float,
) -> None:
    ch, cw = canvas.shape[:2]
    sh, sw = sprite_rgb.shape[:2]
    ox = cx - sw // 2
    oy = cy - sh // 2
    x0, y0 = max(0, ox), max(0, oy)
    x1, y1 = min(cw, ox + sw), min(ch, oy + sh)
    if x1 <= x0 or y1 <= y0:
        return
    canvas[y0:y1, x0:x1] = _add_tinted(
        canvas[y0:y1, x0:x1],
        sprite_rgb[y0 - oy : y1 - oy, x0 - ox : x1 - ox],
        tint,
        intensity,
    )


def _save_rgb_frame(arr: np.ndarray, path: Path) -> None:
    u8 = np.clip(np.round(arr * 255.0), 0, 255).astype(np.uint8)
    Image.fromarray(u8, mode="RGB").save(path)


def _render_slash_basic(tex: dict[str, Image.Image], out_dir: Path, size: int = 256) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    # SemicirclesLight_w has its bright arc centered at +90 deg (bottom of texture).
    arc_base = tex["SemicirclesLight_w"].resize((int(size * 0.90), int(size * 0.90)), Image.Resampling.LANCZOS)
    flash_cell = _slice_grid_cell(tex["Flashes_2_w"], 4, 4, 0).resize((116, 116), Image.Resampling.LANCZOS)
    flash_rgb = _luma_rgb(flash_cell)

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    cx = (xx - size * 0.5) / (size * 0.5)
    cy = (yy - size * 0.5) / (size * 0.5)
    ang = np.degrees(np.arctan2(cy, cx))
    rad = np.sqrt(cx * cx + cy * cy)

    for k in range(12):
        t = k / 11.0
        canvas = np.zeros((size, size, 3), dtype=np.float32)

        # Sweep sword arc counterclockwise from -135 deg (top-left) through 0 deg (east) to +85 deg (south).
        lead_deg = -135.0 + t * 225.0
        # SemicirclesLight_w bright apex sits at +90 deg; rotate by -(lead_deg - 90) around center.
        rot_cw = lead_deg - 90.0
        rot_im = arc_base.rotate(-rot_cw, resample=Image.Resampling.BICUBIC)
        rot_pad = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        rot_pad.alpha_composite(rot_im, ((size - rot_im.width) // 2, (size - rot_im.height) // 2))
        rot_rgb = _luma_rgb(rot_pad)

        fade_in = min(1.0, (k + 0.8) / 2.2)
        fade_out = max(0.0, 1.0 - max(0.0, t - 0.32) / 0.68) ** 1.2
        amp = fade_in * fade_out

        # Angular trail window trailing behind lead_deg.
        trail_dist = (lead_deg - ang) % 360.0
        arc_win = np.where(trail_dist <= 165.0, np.clip(1.0 - trail_dist / 165.0, 0.0, 1.0) ** 0.65, 0.0)
        arc_win *= (rad > 0.16) * (rad < 0.90)

        # Rich martial ivory-gold blade + cool steel-cyan outer wake.
        canvas = _add_tinted(canvas, rot_rgb * arc_win[:, :, None], (1.0, 0.92, 0.65), 1.65 * amp)
        echo_im = arc_base.rotate(-(rot_cw - 24.0), resample=Image.Resampling.BICUBIC)
        echo_pad = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        echo_pad.alpha_composite(echo_im, ((size - echo_im.width) // 2, (size - echo_im.height) // 2))
        canvas = _add_tinted(canvas, _luma_rgb(echo_pad) * arc_win[:, :, None], (0.55, 0.88, 1.0), 1.05 * amp)

        # Impact star flash near peak contact frames 2..7.
        if 1 <= k <= 7:
            spark_amp = math.sin(math.pi * (k - 0.5) / 7.0)
            sx = int(round(size * 0.5 + math.cos(math.radians(lead_deg)) * size * 0.34))
            sy = int(round(size * 0.5 + math.sin(math.radians(lead_deg)) * size * 0.34))
            _blend_center(canvas, flash_rgb, sx, sy, (1.0, 0.95, 0.72), 1.25 * spark_amp)

        edge_mask = np.clip((0.92 - rad) / 0.12, 0.0, 1.0)
        canvas *= edge_mask[:, :, None]
        _save_rgb_frame(canvas, out_dir / f"f_{k:02d}.png")


def _render_wind_strike(tex: dict[str, Image.Image], out_dir: Path, size: int = 256) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    wind_cut = tex["Wind_cut_w"].rotate(-90, resample=Image.Resampling.BICUBIC).resize((168, 168), Image.Resampling.LANCZOS)
    wind_rgb = _luma_rgb(wind_cut)
    slam_rgb = _luma_rgb(tex["SlamWave_1_2"].resize((184, 150), Image.Resampling.LANCZOS))
    trail_rgb = _luma_rgb(tex["Trail_w_02"].resize((176, 132), Image.Resampling.LANCZOS))

    for k in range(12):
        t = k / 11.0
        canvas = np.zeros((size, size, 3), dtype=np.float32)
        fade_in = min(1.0, (k + 0.8) / 2.2)
        fade_out = max(0.0, 1.0 - max(0.0, t - 0.42) / 0.58) ** 1.15
        amp = fade_in * fade_out

        wx = int(round(62 + t * 114))
        _blend_center(canvas, wind_rgb, wx, size // 2, (0.56, 0.98, 0.88), 1.30 * amp)

        tx = int(round(98 + t * 58))
        _blend_center(canvas, trail_rgb, tx, size // 2, (0.76, 1.0, 0.96), 0.90 * amp)

        if 1 <= k <= 8:
            c_amp = math.sin(math.pi * k / 8.5)
            _blend_center(canvas, slam_rgb, int(round(120 + t * 42)), size // 2, (0.45, 0.88, 1.0), 0.78 * c_amp)

        _save_rgb_frame(canvas, out_dir / f"f_{k:02d}.png")


def _render_qinggong_dash(tex: dict[str, Image.Image], out_dir: Path, size: int = 256) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    shock_sheet = tex["ShockWave_plan_w"]  # 8x8 = 64 frames
    smoke_sheet = tex["wispySmoke_w"]      # 8x8 = 64 frames
    trail_rgb = _luma_rgb(tex["Trail_w_02"].resize((196, 136), Image.Resampling.LANCZOS))

    for k in range(12):
        t = k / 11.0
        canvas = np.zeros((size, size, 3), dtype=np.float32)
        fade_in = min(1.0, (k + 0.9) / 2.0)
        fade_out = max(0.0, 1.0 - max(0.0, t - 0.42) / 0.58) ** 1.2
        amp = fade_in * fade_out

        # 1. Expanding ground Qinggong ripple.
        sh_idx = min(63, 4 + k * 3)
        sh_rgb = _luma_rgb(_slice_grid_cell(shock_sheet, 8, 8, sh_idx).resize((206, 206), Image.Resampling.LANCZOS))
        _blend_center(canvas, sh_rgb, size // 2, size // 2, (0.50, 0.96, 0.84), 1.20 * amp)

        # 2. Trailing wispy wind dust cloud sweeping backward.
        sm_idx = min(63, 6 + k * 4)
        sm_rgb = _luma_rgb(_slice_grid_cell(smoke_sheet, 8, 8, sm_idx).resize((160, 148), Image.Resampling.LANCZOS))
        _blend_center(canvas, sm_rgb, int(round(112 - t * 28)), size // 2, (0.76, 0.98, 0.92), 1.05 * amp)

        # 3. Crisp forward-shooting lightness dash streak.
        dash_amp = math.sin(math.pi * min(1.0, (k + 0.8) / 10.5))
        _blend_center(canvas, trail_rgb, int(round(116 + t * 32)), size // 2, (0.82, 1.0, 0.94), 1.15 * dash_amp)

        _save_rgb_frame(canvas, out_dir / f"f_{k:02d}.png")


def _render_wuxing_burst(tex: dict[str, Image.Image], out_dir: Path, size: int = 256) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    bagua_base = tex["bagua"]
    fire_sheet = tex["Fire_burst"]        # 8x8 = 64 frames
    shock_sheet = tex["ShockWave_plan_w"] # 8x8 = 64 frames
    rainbow_base = tex["CircleRainbow"]

    for k in range(12):
        t = k / 11.0
        canvas = np.zeros((size, size, 3), dtype=np.float32)

        # 1. Wu Xing five-element spectral halo ring expanding outward.
        rb_sz = int(round(126 + t * 102))
        rb_im = rainbow_base.rotate(-k * 10.0, resample=Image.Resampling.BICUBIC).resize((rb_sz, rb_sz), Image.Resampling.LANCZOS)
        rb_amp = max(0.0, 1.0 - max(0.0, t - 0.35) / 0.65) * 1.45
        _blend_center(canvas, _luma_rgb(rb_im), size // 2, size // 2, (1.0, 1.0, 1.0), rb_amp)

        # 2. Foreshortened Bagua seal rotating smoothly on ground plane.
        bg_scale = int(round(140 + t * 78))
        bg_rot = bagua_base.rotate(k * 7.5, resample=Image.Resampling.BICUBIC)
        bg_squash = bg_rot.resize((bg_scale, max(24, int(round(bg_scale * 0.58)))), Image.Resampling.LANCZOS)
        bg_amp = math.sin(math.pi * min(1.0, (k + 0.6) / 11.0)) * 1.05
        _blend_center(canvas, _luma_rgb(bg_squash), size // 2, int(round(size * 0.64)), (1.0, 0.86, 0.44), bg_amp)

        # 3. Balanced warm amber/gold Fire_burst core without clipping to solid white.
        fb_idx = min(63, 5 + k * 4)
        fb_rgb = _luma_rgb(_slice_grid_cell(fire_sheet, 8, 8, fb_idx).resize((184, 184), Image.Resampling.LANCZOS))
        fb_amp = max(0.0, 1.0 - max(0.0, t - 0.45) / 0.55) * 0.82
        _blend_center(canvas, fb_rgb, size // 2, size // 2 - 10, (1.0, 0.78, 0.42), fb_amp)

        # 4. Outer ShockWave_plan_w resonance wave.
        sw_idx = min(63, 4 + k * 4)
        sw_rgb = _luma_rgb(_slice_grid_cell(shock_sheet, 8, 8, sw_idx).resize((226, 226), Image.Resampling.LANCZOS))
        sw_amp = max(0.0, 1.0 - t) ** 0.70 * 1.15
        _blend_center(canvas, sw_rgb, size // 2, size // 2, (0.95, 0.90, 0.62), sw_amp)

        _save_rgb_frame(canvas, out_dir / f"f_{k:02d}.png")


def build_contact_sheet(
    vfx_results: list[dict[str, Any]],
    out_board: Path,
    header_title: str = "Wave 1 (M1) VFX Flipbooks Preview - 128x128 RGBA (ADD mode, from Gu Long AssetBundles/effects via video_to_vfx_flipbook.py)",
) -> None:
    """Create a 4x12 contact preview board showing every frame of all 4 VFX flipbooks."""
    cols = 12
    cell = 96
    pad = 8
    label_w = 210
    row_h = cell + 20
    w = label_w + cols * (cell + pad) + pad
    h = 48 + len(vfx_results) * (row_h + pad) + pad

    board = Image.new("RGBA", (w, h), (20, 23, 28, 255))
    dr = ImageDraw.Draw(board)
    f_hdr = load_font(16)
    f_lbl = load_font(12)
    dr.text(
        (14, 12),
        header_title,
        fill=(244, 232, 206, 255),
        font=f_hdr,
    )

    for row_idx, item in enumerate(vfx_results):
        meta = item["manifest"]
        vfx_id = meta["vfxId"]
        sheet_im = Image.open(item["sheet_path"]).convert("RGBA")
        fw = int(meta["frameWidth"])
        fh = int(meta["frameHeight"])
        fc = int(meta["frameCount"])

        y0 = 48 + row_idx * (row_h + pad)
        dr.rounded_rectangle([10, y0, label_w - 6, y0 + cell], radius=6, fill=(32, 36, 44, 255), outline=(72, 82, 98, 255), width=1)
        dr.text((18, y0 + 10), vfx_id, fill=(246, 224, 168, 255), font=f_lbl)
        dr.text((18, y0 + 30), f"{fw}x{fh} x {fc}f @ {meta['fps']}fps", fill=(195, 210, 226, 255), font=f_lbl)
        dr.text((18, y0 + 48), f"blend={meta['blendMode']}", fill=(160, 220, 198, 255), font=f_lbl)
        dr.text((18, y0 + 66), f"squashY={meta['groundSquashY']}", fill=(180, 192, 208, 255), font=f_lbl)

        for col_idx in range(min(cols, fc)):
            x0 = label_w + col_idx * (cell + pad)
            dr.rounded_rectangle([x0, y0, x0 + cell, y0 + cell], radius=4, fill=(14, 16, 22, 255), outline=(58, 66, 80, 255), width=1)
            dr.line([(x0 + 8, y0 + cell // 2), (x0 + cell - 8, y0 + cell // 2)], fill=(34, 42, 52, 255), width=1)
            dr.line([(x0 + cell // 2, y0 + 8), (x0 + cell // 2, y0 + cell - 8)], fill=(34, 42, 52, 255), width=1)

            fr = sheet_im.crop((col_idx * fw, 0, (col_idx + 1) * fw, fh))
            if meta["groundSquashY"] != 1.0:
                sh = max(8, int(round(cell * float(meta["groundSquashY"]))))
                fr_disp = fr.resize((cell, sh), Image.Resampling.LANCZOS)
                board.alpha_composite(fr_disp, (x0, y0 + (cell - sh) // 2))
            else:
                fr_disp = fr.resize((cell, cell), Image.Resampling.LANCZOS)
                board.alpha_composite(fr_disp, (x0, y0))
            dr.text((x0 + 4, y0 + cell + 2), f"f{col_idx:02d}", fill=(176, 188, 202, 255), font=f_lbl)

    out_board.parent.mkdir(parents=True, exist_ok=True)
    board.save(out_board)
    print(f"Saved VFX contact board -> {out_board}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate the 4 M1 VFX flipbooks + preview board.")
    parser.add_argument("--config", type=Path, default=SCRIPT_DIR / "work" / "config.json")
    parser.add_argument("--out-root", type=Path, default=Path(r"e:\HiepKhachHanh\art-source\vfx"))
    parser.add_argument(
        "--preview-board",
        type=Path,
        default=Path(r"e:\HiepKhachHanh\art-source\wuxia-sprite-packs\_previews\vfx_m1_board.png"),
    )
    args = parser.parse_args()

    cfg = load_pipeline_config(args.config)
    bundle_effects = Path(cfg["bundles_dir"]) / "effects"
    if not bundle_effects.is_file():
        raise FileNotFoundError(f"Missing effects AssetBundle: {bundle_effects}")

    tex = extract_effects_textures(bundle_effects, str(cfg.get("unitypy_site_packages", "")))

    specs = (
        ("vfx_slash_basic", _render_slash_basic, 20, 1.0),
        ("vfx_wind_strike", _render_wind_strike, 18, 1.0),
        ("vfx_qinggong_dash", _render_qinggong_dash, 20, 0.55),
        ("vfx_wuxing_burst", _render_wuxing_burst, 18, 1.0),
    )

    vfx_results: list[dict[str, Any]] = []
    with tempfile.TemporaryDirectory(prefix="wuxia_m1_vfx_") as tmp:
        tmp_root = Path(tmp)
        for vfx_id, renderer, fps, squash_y in specs:
            raw_dir = tmp_root / vfx_id
            renderer(tex, raw_dir, size=256)
            out_dir = args.out_root / vfx_id
            cmd = [
                sys.executable,
                str(SCRIPT_DIR / "video_to_vfx_flipbook.py"),
                "--input",
                str(raw_dir),
                "--out-dir",
                str(out_dir),
                "--id",
                vfx_id,
                "--mode",
                "luma-add",
                "--size",
                "128",
                "--frames",
                "12",
                "--fps",
                str(fps),
                "--finish",
                "hd",
                "--alpha-floor",
                "10",
                "--edge-fade",
                "8",
                "--ground-squash-y",
                str(squash_y),
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
            res = json.loads(proc.stdout.strip())
            vfx_results.append(res)
            print(f"[VFX OK] {vfx_id} -> {res['sheet_path']} & {res['meta_path']}")

    build_contact_sheet(vfx_results, args.preview_board)
    print("ALL_M1_VFX_COMPLETE")


if __name__ == "__main__":
    main()
