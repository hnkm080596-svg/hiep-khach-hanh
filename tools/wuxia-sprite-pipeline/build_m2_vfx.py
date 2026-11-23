"""Build the 4 Milestone M2 VFX flipbooks and contact preview board from AssetBundles/effects.

Staged strictly inside art-source/ pending visual approval (NEVER published to public/assets/vfx/):
  - art-source/vfx/vfx_sword_qi_arc/{vfx_sword_qi_arc_sheet.png, vfx_sword_qi_arc.vfx.json}
  - art-source/vfx/vfx_breakthrough_seal/{vfx_breakthrough_seal_sheet.png, vfx_breakthrough_seal.vfx.json}
  - art-source/vfx/vfx_qinggong_dust/{vfx_qinggong_dust_sheet.png, vfx_qinggong_dust.vfx.json}
  - art-source/vfx/vfx_shield_burst/{vfx_shield_burst_sheet.png, vfx_shield_burst.vfx.json}
  - art-source/wuxia-sprite-packs/_previews/m2_vfx_board.png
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
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from build_wave1_vfx import (  # noqa: E402
    _add_tinted,
    _blend_center,
    _luma_rgb,
    _save_rgb_frame,
    _slice_grid_cell,
    build_contact_sheet,
    extract_effects_textures,
)
from wuxia_pipeline.constants import load_pipeline_config  # noqa: E402

WANTED_M2_EFFECT_TEXTURES = {
    "SwordLightYL_w",
    "SemicirclesLight_w",
    "Flashes_2_w",
    "Trail_w_02",
    "bagua",
    "golden_ring_D",
    "CircleRainbow",
    "Circle_w_02",
    "Circle_w_06",
    "Circle_w_07",
    "ShieldCollision",
    "ShockWave_plan_w",
    "SmokeDusty_w",
    "ground_Smoke_01",
    "wispySmoke_w",
}


def _render_sword_qi_arc(tex: dict[str, Image.Image], out_dir: Path, size: int = 256) -> None:
    """Render unified sweeping jade-cyan + silver sword-qi crescent wave."""
    out_dir.mkdir(parents=True, exist_ok=True)
    arc_main = tex["SemicirclesLight_w"].resize((int(size * 0.90), int(size * 0.90)), Image.Resampling.LANCZOS)
    # SwordLightYL_w cell 0 has its bright crescent centered around 180 deg (left side).
    crescent = _slice_grid_cell(tex["SwordLightYL_w"], 2, 2, 0).resize((int(size * 0.92), int(size * 0.92)), Image.Resampling.LANCZOS)
    flash_rgb = _luma_rgb(_slice_grid_cell(tex["Flashes_2_w"], 4, 4, 0).resize((96, 96), Image.Resampling.LANCZOS))
    ring_base = tex["Circle_w_02"].resize((int(size * 0.84), int(size * 0.84)), Image.Resampling.LANCZOS)
    ring_rgb = _luma_rgb(Image.new("RGBA", (size, size), (0, 0, 0, 0)))
    ring_pad = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ring_pad.alpha_composite(ring_base, ((size - ring_base.width) // 2, (size - ring_base.height) // 2))
    ring_rgb = _luma_rgb(ring_pad)

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    cx = (xx - size * 0.5) / (size * 0.5)
    cy = (yy - size * 0.5) / (size * 0.5)
    ang = np.degrees(np.arctan2(cy, cx))
    rad = np.sqrt(cx * cx + cy * cy)

    for k in range(12):
        t = k / 11.0
        canvas = np.zeros((size, size, 3), dtype=np.float32)

        lead_deg = -145.0 + t * 235.0
        rot_cw = lead_deg - 90.0
        arc_im = arc_main.rotate(-rot_cw, resample=Image.Resampling.BICUBIC)
        arc_pad = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        arc_pad.alpha_composite(arc_im, ((size - arc_im.width) // 2, (size - arc_im.height) // 2))

        fade_in = min(1.0, (k + 1.0) / 1.8)
        fade_out = max(0.0, 1.0 - max(0.0, t - 0.34) / 0.66) ** 0.95
        amp = fade_in * fade_out

        trail_dist = (lead_deg - ang) % 360.0
        arc_win = np.where(trail_dist <= 165.0, np.clip(1.0 - trail_dist / 165.0, 0.0, 1.0) ** 0.55, 0.0)
        arc_win *= (rad > 0.22) * (rad < 0.92)

        # Crisp silver-white leading razor + jade-cyan trailing aura
        canvas = _add_tinted(canvas, _luma_rgb(arc_pad) * arc_win[:, :, None], (0.50, 0.96, 0.98), 1.85 * amp)

        # Align SwordLightYL_w left crescent (-180 deg) onto lead_deg
        cres_cw = lead_deg - 180.0
        cres_im = crescent.rotate(-cres_cw, resample=Image.Resampling.BICUBIC)
        cres_pad = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        cres_pad.alpha_composite(cres_im, ((size - cres_im.width) // 2, (size - cres_im.height) // 2))
        canvas = _add_tinted(canvas, _luma_rgb(cres_pad) * arc_win[:, :, None], (0.90, 0.98, 1.0), 2.15 * amp)

        # Thin bright outer sword-qi rim along the active arc
        canvas = _add_tinted(canvas, ring_rgb * arc_win[:, :, None], (0.68, 1.0, 0.96), 0.90 * amp)

        if 1 <= k <= 8:
            pulse = math.sin(math.pi * (k - 0.4) / 8.2)
            sx = int(round(size * 0.5 + math.cos(math.radians(lead_deg)) * size * 0.34))
            sy = int(round(size * 0.5 + math.sin(math.radians(lead_deg)) * size * 0.34))
            _blend_center(canvas, flash_rgb, sx, sy, (0.94, 0.98, 1.0), 1.05 * pulse)

        edge_mask = np.clip((0.94 - rad) / 0.10, 0.0, 1.0)
        canvas *= edge_mask[:, :, None]
        _save_rgb_frame(canvas, out_dir / f"f_{k:02d}.png")


def _render_breakthrough_seal(tex: dict[str, Image.Image], out_dir: Path, size: int = 256) -> None:
    """Render ground-plane golden Bagua & Taiji breakthrough seal expansion."""
    out_dir.mkdir(parents=True, exist_ok=True)
    bagua = tex["bagua"]
    gold_ring = tex["golden_ring_D"]
    halo = tex["Circle_w_06"]
    rainbow = tex["CircleRainbow"]
    shock_sheet = tex["ShockWave_plan_w"]
    flash_rgb = _luma_rgb(_slice_grid_cell(tex["Flashes_2_w"], 4, 4, 4).resize((116, 116), Image.Resampling.LANCZOS))

    for k in range(12):
        t = k / 11.0
        canvas = np.zeros((size, size, 3), dtype=np.float32)

        fade_in = min(1.0, (k + 1.0) / 2.2)
        fade_out = max(0.0, 1.0 - max(0.0, t - 0.52) / 0.48) ** 1.1
        amp = fade_in * fade_out

        # Outer expanding resonant Bagua script ring
        bg_sz = int(round(138 + t * 88))
        bg_im = bagua.rotate(-k * 9.0, resample=Image.Resampling.BICUBIC).resize((bg_sz, bg_sz), Image.Resampling.LANCZOS)
        _blend_center(canvas, _luma_rgb(bg_im), size // 2, size // 2, (1.0, 0.84, 0.36), 1.25 * amp)

        # Warm gold halo perimeter
        hl_sz = int(round(156 + t * 76))
        hl_im = halo.rotate(k * 6.0, resample=Image.Resampling.BICUBIC).resize((hl_sz, hl_sz), Image.Resampling.LANCZOS)
        _blend_center(canvas, _luma_rgb(hl_im), size // 2, size // 2, (0.98, 0.78, 0.30), 0.95 * amp)

        # Subtle jade/gold five-element harmonic spectrum in middle frames
        rb_sz = int(round(112 + t * 110))
        rb_im = rainbow.rotate(k * 12.0, resample=Image.Resampling.BICUBIC).resize((rb_sz, rb_sz), Image.Resampling.LANCZOS)
        rb_amp = math.sin(math.pi * min(1.0, (k + 0.5) / 11.0)) * 0.92
        _blend_center(canvas, _luma_rgb(rb_im), size // 2, size // 2, (1.0, 0.94, 0.74), rb_amp)

        # Inner engraved golden ring pulse
        gr_sz = int(round(88 + t * 116))
        gr_im = gold_ring.rotate(-k * 14.0, resample=Image.Resampling.BICUBIC).resize((gr_sz, gr_sz), Image.Resampling.LANCZOS)
        _blend_center(canvas, _luma_rgb(gr_im), size // 2, size // 2, (1.0, 0.82, 0.40), 0.78 * amp)

        # Closure shockwave and peak seal flash
        sh_idx = min(63, 4 + k * 4)
        sh_rgb = _luma_rgb(_slice_grid_cell(shock_sheet, 8, 8, sh_idx).resize((220, 220), Image.Resampling.LANCZOS))
        _blend_center(canvas, sh_rgb, size // 2, size // 2, (1.0, 0.92, 0.58), 0.90 * amp)

        if 2 <= k <= 8:
            c_amp = math.sin(math.pi * (k - 1.5) / 7.0)
            _blend_center(canvas, flash_rgb, size // 2, size // 2, (1.0, 0.95, 0.72), 1.05 * c_amp)

        _save_rgb_frame(canvas, out_dir / f"f_{k:02d}.png")


def _render_qinggong_dust(tex: dict[str, Image.Image], out_dir: Path, size: int = 256) -> None:
    """Render bright balanced Qinggong ground swirl dust puffs & wind ring."""
    out_dir.mkdir(parents=True, exist_ok=True)
    dust_sheet = tex["SmokeDusty_w"]      # 2x2 radial dust plumes
    shock_sheet = tex["ShockWave_plan_w"] # 8x8 shockwave rings
    ring_base = tex["Circle_w_02"]
    arc_base = tex["SemicirclesLight_w"].resize((184, 184), Image.Resampling.LANCZOS)

    for k in range(12):
        t = k / 11.0
        canvas = np.zeros((size, size, 3), dtype=np.float32)

        fade_in = min(1.0, (k + 1.1) / 1.8)
        fade_out = max(0.0, 1.0 - max(0.0, t - 0.30) / 0.70) ** 0.95
        amp = fade_in * fade_out

        # Symmetrical expanding billowing dust clouds from 4 quadrants
        for q_idx in range(4):
            ang = math.radians(q_idx * 90.0 + k * 14.0)
            dist = 20.0 + t * 52.0
            px = int(round(size * 0.5 + math.cos(ang) * dist))
            py = int(round(size * 0.5 + math.sin(ang) * dist))
            d_sz = int(round(124 + t * 42))
            cell = _slice_grid_cell(dust_sheet, 2, 2, (q_idx + k) % 4).rotate(k * 12.0 + q_idx * 45.0, resample=Image.Resampling.BICUBIC)
            d_rgb = _luma_rgb(cell.resize((d_sz, d_sz), Image.Resampling.LANCZOS))
            _blend_center(canvas, d_rgb, px, py, (0.92, 0.88, 0.70), 1.45 * amp)

        # Crisp celadon wind ripple rings expanding outward
        sh_idx = min(63, 4 + k * 4)
        sh_sz = int(round(142 + t * 92))
        sh_rgb = _luma_rgb(_slice_grid_cell(shock_sheet, 8, 8, sh_idx).resize((sh_sz, sh_sz), Image.Resampling.LANCZOS))
        _blend_center(canvas, sh_rgb, size // 2, size // 2, (0.72, 0.98, 0.88), 1.45 * amp)

        rg_sz = int(round(108 + t * 120))
        rg_rgb = _luma_rgb(ring_base.resize((rg_sz, rg_sz), Image.Resampling.LANCZOS))
        _blend_center(canvas, rg_rgb, size // 2, size // 2, (0.88, 0.98, 0.90), 1.35 * amp)

        # Twin orbiting lightness wind crescents
        w_rot = arc_base.rotate(-k * 26.0, resample=Image.Resampling.BICUBIC)
        _blend_center(canvas, _luma_rgb(w_rot), size // 2, size // 2, (0.76, 0.98, 0.90), 1.15 * amp)

        _save_rgb_frame(canvas, out_dir / f"f_{k:02d}.png")


def _render_shield_burst(tex: dict[str, Image.Image], out_dir: Path, size: int = 256) -> None:
    """Render Qi parry/ward dome burst with golden-jade hexagonal ward ripple."""
    out_dir.mkdir(parents=True, exist_ok=True)
    shield_sheet = tex["ShieldCollision"] # 8x8 hex ward sequence
    shock_sheet = tex["ShockWave_plan_w"] # 8x8 shockwave
    halo_outer = tex["Circle_w_06"]
    halo_inner = tex["Circle_w_07"]
    flash_rgb = _luma_rgb(_slice_grid_cell(tex["Flashes_2_w"], 4, 4, 8).resize((132, 132), Image.Resampling.LANCZOS))

    for k in range(12):
        t = k / 11.0
        canvas = np.zeros((size, size, 3), dtype=np.float32)

        fade_in = min(1.0, (k + 1.1) / 1.9)
        fade_out = max(0.0, 1.0 - max(0.0, t - 0.40) / 0.60) ** 1.1
        amp = fade_in * fade_out

        # Hexagonal Qi ward dome sequence
        sc_idx = min(63, 10 + k * 4)
        sc_sz = int(round(156 + t * 76))
        sc_rgb = _luma_rgb(_slice_grid_cell(shield_sheet, 8, 8, sc_idx).resize((sc_sz, sc_sz), Image.Resampling.LANCZOS))
        _blend_center(canvas, sc_rgb, size // 2, size // 2, (0.54, 0.94, 0.96), 1.45 * amp)

        # Warm gold concentric parry ward ring
        ho_sz = int(round(124 + t * 102))
        ho_rgb = _luma_rgb(halo_outer.resize((ho_sz, ho_sz), Image.Resampling.LANCZOS))
        _blend_center(canvas, ho_rgb, size // 2, size // 2, (1.0, 0.86, 0.48), 1.15 * amp)

        if k <= 7:
            hi_amp = math.sin(math.pi * (k + 0.5) / 8.0)
            hi_sz = int(round(92 + (k / 7.0) * 90))
            hi_rgb = _luma_rgb(halo_inner.resize((hi_sz, hi_sz), Image.Resampling.LANCZOS))
            _blend_center(canvas, hi_rgb, size // 2, size // 2, (0.86, 0.98, 1.0), 0.85 * hi_amp)
            _blend_center(canvas, flash_rgb, size // 2, size // 2, (1.0, 0.96, 0.78), 0.95 * hi_amp)

        # Outer deflect shockwave
        sw_idx = min(63, 4 + k * 4)
        sw_rgb = _luma_rgb(_slice_grid_cell(shock_sheet, 8, 8, sw_idx).resize((230, 230), Image.Resampling.LANCZOS))
        _blend_center(canvas, sw_rgb, size // 2, size // 2, (0.62, 0.96, 1.0), 0.95 * amp)

        _save_rgb_frame(canvas, out_dir / f"f_{k:02d}.png")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate the 4 M2 VFX flipbooks + staged preview board.")
    parser.add_argument("--config", type=Path, default=SCRIPT_DIR / "work" / "config.json")
    parser.add_argument("--out-root", type=Path, default=Path(r"e:\HiepKhachHanh\art-source\vfx"))
    parser.add_argument(
        "--preview-board",
        type=Path,
        default=Path(r"e:\HiepKhachHanh\art-source\wuxia-sprite-packs\_previews\m2_vfx_board.png"),
    )
    args = parser.parse_args()

    cfg = load_pipeline_config(args.config)
    bundle_effects = Path(cfg["bundles_dir"]) / "effects"
    if not bundle_effects.is_file():
        raise FileNotFoundError(f"Missing effects AssetBundle: {bundle_effects}")

    tex = extract_effects_textures(
        bundle_effects,
        str(cfg.get("unitypy_site_packages", "")),
        wanted=WANTED_M2_EFFECT_TEXTURES,
    )

    specs = (
        ("vfx_sword_qi_arc", _render_sword_qi_arc, 22, 1.0),
        ("vfx_breakthrough_seal", _render_breakthrough_seal, 18, 0.55),
        ("vfx_qinggong_dust", _render_qinggong_dust, 20, 0.55),
        ("vfx_shield_burst", _render_shield_burst, 20, 1.0),
    )

    vfx_results: list[dict[str, Any]] = []
    with tempfile.TemporaryDirectory(prefix="wuxia_m2_vfx_") as tmp:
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
            print(f"[M2 VFX OK] {vfx_id} -> {res['sheet_path']} & {res['meta_path']}")

    build_contact_sheet(
        vfx_results,
        args.preview_board,
        header_title="Milestone M2 VFX Flipbooks Preview - 128x128 RGBA (STAGED in art-source/ only, pending approval)",
    )
    print("ALL_M2_VFX_STAGED")


if __name__ == "__main__":
    main()
