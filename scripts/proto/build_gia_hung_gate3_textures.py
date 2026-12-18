# -*- coding: utf-8 -*-
"""
18C Wandering Sword Pixel-Art Texture Packer & Weathering Generator (Gia Hung Tran).

Builds 11 harmonized 18C pixel-art texture sheets inside:
  public/assets/ws3d/original_kits/core_song_ming/textures/gh_*.png
Plus zone ground weathering mask:
  public/assets/ws3d/original_zones/gia_hung/splat.png

Reads 1024x1024 bespoke 18C pixel-art masters from:
  art-source/gia_hung_18c_masters/gh_master_*.jpg
and snaps them to pixel-accurate, palette-quantized, seamlessly-wrapped
512x512 (and 256x256 planter soil) sheets obeying every 18C constitution law:
  - Unified aged Jiangnan bluestone hue family across avenue + courtyard slate
  - 0px black outlines on terrain/walls/roofs; 1px same-hue sel-out on cutouts
  - Dark roasted walnut lattice + muted warm-grey rice paper (RGB ~112,106,94)
    in daytime albedo; amber glow isolated strictly in night emissive maps
  - Binary 0/255 alpha + corner(0,0)==0 on RGBA cutouts; zero (0,0,0) or (255,0,255)
  - Zero text/letters/kanji anywhere
"""

from __future__ import annotations

from collections import deque
import math
from pathlib import Path
from typing import Dict, Optional, Tuple

import numpy as np
from PIL import Image

import gia_hung_spec as spec

REPO_ROOT = Path(__file__).resolve().parents[2]
MASTERS_DIR = REPO_ROOT / "art-source" / "gia_hung_18c_masters"
TEX_OUT_DIR = (
    REPO_ROOT
    / "public"
    / "assets"
    / "ws3d"
    / "original_kits"
    / "core_song_ming"
    / "textures"
)
ZONE_OUT_DIR = (
    REPO_ROOT
    / "public"
    / "assets"
    / "ws3d"
    / "original_zones"
    / "gia_hung"
)

ColorRGB = Tuple[int, int, int]


def _load_master_rgb(filename: str) -> np.ndarray:
    path = MASTERS_DIR / filename
    if not path.exists():
        raise FileNotFoundError(f"Missing 18C master texture: {path}")
    return np.array(Image.open(path).convert("RGB"), dtype=np.uint8)


def sanitize_rgb_array(arr: np.ndarray) -> np.ndarray:
    out = arr.astype(np.int32).copy()
    out = np.clip(out, 20, 244)
    mag = (out[:, :, 0] >= 225) & (out[:, :, 1] <= 35) & (out[:, :, 2] >= 225)
    out[mag, 1] = 52
    return out.astype(np.uint8)


def pixel_snap_downsample(arr: np.ndarray, out_w: int, out_h: int) -> np.ndarray:
    """
    Downsample master pixel-art sheet using nearest/center sampling per pixel block,
    then re-quantize on a 2x2 pixel-art grid so texels remain crisp 18C pixel clusters
    with zero JPEG ringing or muddy bilinear blur.
    """
    pil = Image.fromarray(arr, "RGB")
    # First snap onto half-resolution crisp grid (256x256 for 512 output, 128x128 for 256)
    gw = max(8, out_w // 2)
    gh = max(8, out_h // 2)
    # Use BOX on slight anti-aliased JPEG then quantize palette cleanly before 2x NEAREST
    small = pil.resize((gw, gh), Image.Resampling.BILINEAR)
    big = small.resize((out_w, out_h), Image.Resampling.NEAREST)
    return np.array(big, dtype=np.uint8)


def quantize_palette(arr: np.ndarray, num_colors: int = 24) -> np.ndarray:
    """Reduce RGB tile to clean 18C palette using PIL median-cut (fast & artifact-free)."""
    pil = Image.fromarray(arr, "RGB")
    pal = pil.quantize(colors=num_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    return sanitize_rgb_array(np.array(pal.convert("RGB"), dtype=np.uint8))


def snap_tile(
    arr: np.ndarray,
    out_w: int,
    out_h: int,
    *,
    colors: int = 24,
    wrap_x: bool = False,
    wrap_y: bool = False,
    blend_px: int = 12,
) -> np.ndarray:
    """Convert raw master crop into crisp 2x2 pixel-snapped seamlessly-tiling RGB tile."""
    # Blend opposite seams before snapping so edges wrap seamlessly in GLSL REPEAT
    work = arr.astype(np.float32).copy()
    h, w = work.shape[:2]
    b = max(4, min(blend_px, w // 6, h // 6))
    if wrap_x:
        right_strip = work[:, -b:, :].copy()
        left_strip = work[:, :b, :].copy()
        for i in range(b):
            t = (i + 1) / (b + 1)
            # Symmetric crossfade across seam into left & right edges
            mix_l = left_strip[:, i, :] * (0.5 + 0.5 * t) + right_strip[:, i, :] * (0.5 - 0.5 * t)
            mix_r = right_strip[:, i, :] * (0.5 + 0.5 * (1.0 - t)) + left_strip[:, i, :] * (0.5 * t)
            work[:, i, :] = mix_l
            work[:, w - b + i, :] = mix_r
    if wrap_y:
        bot_strip = work[-b:, :, :].copy()
        top_strip = work[:b, :, :].copy()
        for i in range(b):
            t = (i + 1) / (b + 1)
            mix_t = top_strip[i, :, :] * (0.5 + 0.5 * t) + bot_strip[i, :, :] * (0.5 - 0.5 * t)
            mix_b = bot_strip[i, :, :] * (0.5 + 0.5 * (1.0 - t)) + top_strip[i, :, :] * (0.5 * t)
            work[i, :, :] = mix_t
            work[h - b + i, :, :] = mix_b
    snapped = pixel_snap_downsample(np.clip(work, 0, 255).astype(np.uint8), out_w, out_h)
    return quantize_palette(snapped, num_colors=colors)


def match_tone_towards(
    src_rgb: np.ndarray,
    ref_rgb: np.ndarray,
    *,
    strength: float = 0.65,
) -> np.ndarray:
    """Harmonize channel mean toward reference bluestone so courtyard & avenue share 1 palette."""
    src = src_rgb.astype(np.float32)
    ref = ref_rgb.astype(np.float32)
    src_mean = src.mean(axis=(0, 1), keepdims=True)
    ref_mean = ref.mean(axis=(0, 1), keepdims=True)
    ratio = np.clip(ref_mean / np.maximum(src_mean, 1.0), 0.85, 1.24)
    gain = 1.0 + (ratio - 1.0) * strength
    return np.clip(src * gain, 0, 255).astype(np.uint8)


def extract_cutout_rgba(
    crop_rgb: np.ndarray,
    out_w: int,
    out_h: int,
    *,
    colors: int = 24,
    outline_rgb: ColorRGB = (34, 30, 28),
    white_thresh: int = 230,
    strip_enclosed_white: bool = True,
    strip_bright_fringe: bool = True,
    tight_crop: bool = False,
) -> np.ndarray:
    """
    Flood-fill off-white JPEG studio background from outer perimeter + strip enclosed
    pure-white holes, strip fringe, add crisp 1px same-hue sel-out around exterior
    boundary, quantize palette, and enforce strict binary 0/255 alpha + corner(0,0)==0.
    """
    if tight_crop:
        ci = crop_rgb.astype(np.int32)
        fg_hi = (ci.min(axis=2) < white_thresh) | ((ci.max(axis=2) - ci.min(axis=2)) > 24)
        ys_hi, xs_hi = np.nonzero(fg_hi)
        if len(xs_hi) > 0:
            ch_in, cw_in = crop_rgb.shape[:2]
            pad_in = max(6, int(round(0.03 * max(cw_in, ch_in))))
            x0, x1 = max(0, int(xs_hi.min()) - pad_in), min(cw_in, int(xs_hi.max()) + 1 + pad_in)
            y0, y1 = max(0, int(ys_hi.min()) - pad_in), min(ch_in, int(ys_hi.max()) + 1 + pad_in)
            bw, bh = x1 - x0, y1 - y0
            side = max(bw, bh)
            sq = np.full((side, side, 3), 255, dtype=np.uint8)
            ox = (side - bw) // 2
            oy = side - bh  # Bottom-align goods cleanly on display counter!
            sq[oy : oy + bh, ox : ox + bw] = crop_rgb[y0:y1, x0:x1]
            crop_rgb = sq

    # Snap onto 2x2 pixel grid first (at gw x gh then 2x nearest) so cutout edges are crisp blocks
    gw, gh = out_w // 2, out_h // 2
    pil_small = Image.fromarray(crop_rgb, "RGB").resize((gw, gh), Image.Resampling.BILINEAR)
    small = np.array(pil_small, dtype=np.uint8)

    # Flood-fill background from all 4 outer borders
    bg = np.zeros((gh, gw), dtype=bool)
    q: deque[Tuple[int, int]] = deque()

    def is_bg_px(y: int, x: int) -> bool:
        r, g, b = int(small[y, x, 0]), int(small[y, x, 1]), int(small[y, x, 2])
        mx = max(r, g, b)
        mn = min(r, g, b)
        return mx >= white_thresh and (mx - mn) <= 28

    for x in range(gw):
        for y in (0, gh - 1):
            if is_bg_px(y, x) and not bg[y, x]:
                bg[y, x] = True
                q.append((y, x))
    for y in range(gh):
        for x in (0, gw - 1):
            if is_bg_px(y, x) and not bg[y, x]:
                bg[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < gh and 0 <= nx < gw and not bg[ny, nx]:
                if is_bg_px(ny, nx):
                    bg[ny, nx] = True
                    q.append((ny, nx))

    if strip_enclosed_white:
        s_int = small.astype(np.int32)
        enclosed = (s_int.min(axis=2) >= 224) & ((s_int.max(axis=2) - s_int.min(axis=2)) <= 22)
        bg = bg | enclosed

    fg = ~bg
    # Strip 1-cell semi-white anti-aliased fringe touching background
    if strip_bright_fringe:
        bright_fringe = np.zeros_like(fg)
        for y in range(1, gh - 1):
            for x in range(1, gw - 1):
                if fg[y, x]:
                    touches_bg = bg[y - 1, x] or bg[y + 1, x] or bg[y, x - 1] or bg[y, x + 1]
                    if touches_bg:
                        r, g, b = int(small[y, x, 0]), int(small[y, x, 1]), int(small[y, x, 2])
                        if (r + g + b) / 3.0 >= 196 and max(r, g, b) - min(r, g, b) <= 34:
                            bright_fringe[y, x] = True
        fg[bright_fringe] = False

    # Quantize foreground colors strictly (ignore pure-white background so accents stay vibrant!)
    fg_quant = _quantize_masked(small, fg, colors, outline_rgb) if np.any(fg) else quantize_palette(small, num_colors=colors)

    # Upscale crisp 2x2 pixel blocks
    rgba_big = np.zeros((out_h, out_w, 4), dtype=np.uint8)
    fg_big = np.repeat(np.repeat(fg, 2, axis=0), 2, axis=1)
    rgb_big = np.repeat(np.repeat(fg_quant, 2, axis=0), 2, axis=1)
    rgba_big[fg_big, :3] = rgb_big[fg_big]
    rgba_big[fg_big, 3] = 255

    # Crisp 1px exterior sel-out ring (18C law for props & foliage cards)
    padded = np.pad(fg_big, 1, mode="constant", constant_values=False)
    outline_mask = (~fg_big) & (
        padded[:-2, 1:-1] | padded[2:, 1:-1] | padded[1:-1, :-2] | padded[1:-1, 2:]
    )
    rgba_big[outline_mask, 0] = outline_rgb[0]
    rgba_big[outline_mask, 1] = outline_rgb[1]
    rgba_big[outline_mask, 2] = outline_rgb[2]
    rgba_big[outline_mask, 3] = 255

    # Enforce transparent 2px safety margin around cutout cell & corner(0,0)==0
    rgba_big[:2, :, 3] = 0
    rgba_big[-2:, :, 3] = 0
    rgba_big[:, :2, 3] = 0
    rgba_big[:, -2:, 3] = 0
    rgba_big[rgba_big[:, :, 3] == 0, :3] = 0
    return rgba_big


def pixel_fbm(w: int, h: int, cell_px: int, octaves: int, seed: int) -> np.ndarray:
    """Fast smooth value-noise grid for organic weathering masks (splat.png)."""
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 1.0
    norm = 0.0
    rng = np.random.default_rng(seed)
    for o in range(octaves):
        step = max(2, cell_px // (2**o))
        gw = max(4, (w + step - 1) // step + 1)
        gh = max(4, (h + step - 1) // step + 1)
        grid = rng.random((gh, gw), dtype=np.float32)
        up = np.array(
            Image.fromarray((grid * 255).astype(np.uint8), "L").resize((w, h), Image.Resampling.BILINEAR),
            dtype=np.float32,
        ) / 255.0
        acc += up * amp
        norm += amp
        amp *= 0.5
    return acc / max(1e-6, norm)


# ==============================================================================
# TEXTURE BUILDERS FROM 18C MASTERS
# ==============================================================================
def build_terrain_and_arch_tiles() -> Dict[str, Image.Image]:
    ave_raw = _load_master_rgb("gh_master_bluestone_avenue.jpg").astype(np.float32)
    court_raw = _load_master_rgb("gh_master_courtyard_slate.jpg").astype(np.float32)
    seawall_raw = _load_master_rgb("gh_master_seawall_stone.jpg")
    plaster_raw = _load_master_rgb("gh_master_white_plaster_wall.jpg")
    roof_raw = _load_master_rgb("gh_master_charcoal_tiles.jpg")

    # Harmonious same-family Jiangnan bluestone paving:
    # - Main Avenue: pale neutral silver-grey dressed flagstones (luma ~136, |R-B| <= 6)
    # - Town Sidewalks / Courtyards: darker muted mossy stone-slate (luma ~95, |B-R| <= 6, delta luma ~40)
    ave_gray = (ave_raw[:, :, 0] * 0.299 + ave_raw[:, :, 1] * 0.587 + ave_raw[:, :, 2] * 0.114)[:, :, None]
    ave_neu = ave_raw * 0.30 + ave_gray * 0.70
    ave_scale = 136.0 / max(1.0, float(ave_neu.mean()))
    ave_harmonized = np.empty_like(ave_raw)
    ave_harmonized[:, :, 0] = np.clip(ave_neu[:, :, 0] * ave_scale * 1.005, 52.0, 212.0)
    ave_harmonized[:, :, 1] = np.clip(ave_neu[:, :, 1] * ave_scale * 1.008, 54.0, 214.0)
    ave_harmonized[:, :, 2] = np.clip(ave_neu[:, :, 2] * ave_scale * 0.988, 52.0, 210.0)

    crt_gray = (court_raw[:, :, 0] * 0.299 + court_raw[:, :, 1] * 0.587 + court_raw[:, :, 2] * 0.114)[:, :, None]
    crt_neu = court_raw * 0.30 + crt_gray * 0.70
    crt_scale = 95.5 / max(1.0, float(crt_neu.mean()))
    court_harmonized = np.empty_like(court_raw)
    court_harmonized[:, :, 0] = np.clip(crt_neu[:, :, 0] * crt_scale * 0.975, 36.0, 168.0)
    court_harmonized[:, :, 1] = np.clip(crt_neu[:, :, 1] * crt_scale * 1.015, 38.0, 174.0)
    court_harmonized[:, :, 2] = np.clip(crt_neu[:, :, 2] * crt_scale * 1.005, 38.0, 174.0)

    # Rich dark moist fertile soil (mean luma ~62) grounding planter tree roots cleanly
    wls = _load_master_rgb("gh_master_wood_lattice_soil.jpg")
    soil_crop = np.clip(wls[522:1012, 522:1012].astype(np.float32) * 0.74, 24.0, 148.0).astype(np.uint8)
    return {
        "gh_bluestone_avenue.png": Image.fromarray(
            snap_tile(ave_harmonized.astype(np.uint8), 256, 256, colors=24, wrap_x=True, wrap_y=True, blend_px=16), "RGB"
        ),
        "gh_courtyard_slate.png": Image.fromarray(
            snap_tile(court_harmonized.astype(np.uint8), 256, 256, colors=24, wrap_x=True, wrap_y=True, blend_px=16), "RGB"
        ),
        "gh_seawall_stone.png": Image.fromarray(snap_tile(seawall_raw, 256, 256, colors=24, wrap_x=True, wrap_y=True, blend_px=16), "RGB"),
        "gh_white_plaster_wall.png": Image.fromarray(snap_tile(plaster_raw, 128, 128, colors=26, wrap_x=True, wrap_y=False, blend_px=12), "RGB"),
        "gh_charcoal_tiles.png": Image.fromarray(snap_tile(roof_raw, 256, 256, colors=20, wrap_x=True, wrap_y=True, blend_px=16), "RGB"),
        "gh_planter_soil.png": Image.fromarray(snap_tile(soil_crop, 128, 128, colors=20, wrap_x=True, wrap_y=True, blend_px=12), "RGB"),
    }


def _grid_cell(arr: np.ndarray, col: int, row: int, cols: int, rows: int, inset: int = 8) -> np.ndarray:
    h, w = arr.shape[:2]
    cw, ch = w // cols, h // rows
    x0 = col * cw + inset
    x1 = (col + 1) * cw - inset
    y0 = row * ch + inset
    y1 = (row + 1) * ch - inset
    return arr[y0:y1, x0:x1]


def build_walnut_timber_trim_and_emissive() -> Tuple[Image.Image, Image.Image]:
    """
    Pack 512x512 gh_walnut_timber_trim.png + gh_window_emissive.png matching exact UVs in
    build_gia_hung_gate3_assets.py lines 47-55 (top-down PIL -> glTF bottom-up V).
    """
    sw = _load_master_rgb("gh_master_awning_and_swatch.jpg")
    wls = _load_master_rgb("gh_master_wood_lattice_soil.jpg")

    albedo = np.zeros((512, 512, 3), dtype=np.uint8)
    emissive = np.zeros((512, 512, 3), dtype=np.uint8)

    # 1. UV_WALNUT_PILLAR (PIL x=0..256, y=0..128) <- clean upper plank crop from Row 3 Col 0
    pillar = _grid_cell(sw, 0, 3, 4, 4, inset=10)[0:144, :]
    albedo[0:128, 0:256] = snap_tile(pillar, 256, 128, colors=20, wrap_x=True, wrap_y=True, blend_px=10)

    # 2. UV_WALNUT_BEAM (PIL x=0..256, y=128..256) <- Row 3 Col 1
    beam = _grid_cell(sw, 1, 3, 4, 4, inset=10)
    albedo[128:256, 0:256] = snap_tile(beam, 256, 128, colors=20, wrap_x=True, wrap_y=False, blend_px=10)

    # 3. UV_WINDOW_PAPER (PIL x=256..384, y=0..256) <- wls TL [12:500, 12:500]
    win_crop = wls[12:500, 12:500]
    win_tile = snap_tile(win_crop, 128, 256, colors=24, wrap_x=False, wrap_y=False)
    # Identify neutral warm-grey rice-paper pixels inside upper pane area (y < 188, luma >= 102, low chroma)
    w_float = win_tile.astype(np.float32)
    luma = w_float.mean(axis=2)
    chroma = w_float.max(axis=2) - w_float.min(axis=2)
    yy_w = np.arange(256)[:, None]
    is_paper = (yy_w < 192) & (luma >= 100.0) & (chroma <= 26.0)
    # Clamp daytime paper strictly to muted weathered warm-grey RGB(112, 106, 94) - NEVER neon yellow!
    paper_base = win_tile[is_paper].astype(np.float32)
    # Normalize paper shade slightly around 112, 106, 94 preserving subtle texture
    if len(paper_base) > 0:
        scale = 108.0 / max(1.0, float(paper_base.mean()))
        toned = np.clip(paper_base * scale, 96, 122)
        toned[:, 0] = np.clip(toned[:, 0] * 1.04, 98, 124)
        toned[:, 1] = np.clip(toned[:, 1] * 0.99, 94, 118)
        toned[:, 2] = np.clip(toned[:, 2] * 0.89, 84, 106)
        win_tile[is_paper] = toned.astype(np.uint8)
    albedo[0:256, 256:384] = sanitize_rgb_array(win_tile)

    # Night emissive mask ONLY on rice paper panes (wooden lattice stays black)
    em_win = np.zeros((256, 128, 3), dtype=np.uint8)
    em_win[is_paper] = np.array([244, 184, 86], dtype=np.uint8)
    emissive[0:256, 256:384] = em_win

    # 4. UV_WINDOW_LATTICE (PIL x=384..512, y=0..256) <- wls TR [12:500, 524:1012]
    lat_crop = wls[12:500, 524:1012]
    albedo[0:256, 384:512] = snap_tile(lat_crop, 128, 256, colors=20, wrap_x=False, wrap_y=False)

    # 5. UV_GATE_DOORS (PIL x=0..256, y=256..384) <- Row 3 Col 2
    doors = _grid_cell(sw, 2, 3, 4, 4, inset=10)
    albedo[256:384, 0:256] = snap_tile(doors, 256, 128, colors=24, wrap_x=False, wrap_y=False)

    # 6. UV_BALUSTRADE (PIL x=256..512, y=256..384) <- Row 2 Col 3 (carved mossy stone railing)
    bal = _grid_cell(sw, 3, 2, 4, 4, inset=10)
    albedo[256:384, 256:512] = snap_tile(bal, 256, 128, colors=22, wrap_x=True, wrap_y=False, blend_px=8)

    # 7. UV_PIER_PLANKS (PIL x=0..256, y=384..512) <- Row 3 Col 3
    pier = _grid_cell(sw, 3, 3, 4, 4, inset=10)
    albedo[384:512, 0:256] = snap_tile(pier, 256, 128, colors=22, wrap_x=True, wrap_y=True, blend_px=10)

    # 8. UV_RED_LACQUER (PIL x=256..384, y=384..512) <- clean oxblood wood plank strip from door margin
    # Left solid oxblood wood plank strip from Row 3 Col 2 (clean vertical timber grain, zero studs/knockers)
    ox_strip = doors[40:200, 8:56]
    # Tile horizontally cleanly via mirror-repeat for seamless weathered oxblood planks
    ox_pair = np.concatenate([ox_strip, ox_strip[:, ::-1]], axis=1)
    albedo[384:512, 256:384] = snap_tile(ox_pair, 128, 128, colors=16, wrap_x=True, wrap_y=True, blend_px=8)

    # 9. UV_BRONZE_TRIM (PIL x=384..512, y=384..512) <- wls BL [524:1012, 12:500]
    br_crop = wls[524:1012, 12:500]
    albedo[384:512, 384:512] = snap_tile(br_crop, 128, 128, colors=24, wrap_x=False, wrap_y=False)

    albedo_256 = quantize_palette(pixel_snap_downsample(sanitize_rgb_array(albedo), 256, 256), num_colors=48)
    emissive_256 = np.array(
        Image.fromarray(emissive, "RGB").resize((256, 256), Image.Resampling.NEAREST),
        dtype=np.uint8,
    )
    return Image.fromarray(albedo_256, "RGB"), Image.fromarray(emissive_256, "RGB")


def build_market_props_atlas() -> Tuple[Image.Image, Image.Image]:
    """
    Pack 256x256 RGBA gh_market_props_atlas.png + 256x256 RGB gh_props_emissive.png matching
    UV_PROP_* cells (scaled proportionally to [0..1] UVs in build_gia_hung_gate3_assets.py).
    """
    props_grid = _load_master_rgb("gh_master_market_props_grid.jpg")
    sw = _load_master_rgb("gh_master_awning_and_swatch.jpg")

    atlas = np.zeros((256, 256, 4), dtype=np.uint8)
    emissive = np.zeros((256, 256, 3), dtype=np.uint8)

    # Row 0 (y=0..64): Cutout RGBA props (64x64 each)
    row0_specs = [
        (0, 0, (54, 24, 22), False),
        (1, 0, (28, 34, 52), True),
        (2, 0, (58, 42, 22), True),
        (3, 0, (56, 24, 24), True),
    ]
    for col, row, ol_rgb, strip_holes in row0_specs:
        crop = _grid_cell(props_grid, col, row, 4, 4, inset=6)
        cut = extract_cutout_rgba(crop, 64, 64, colors=22, outline_rgb=ol_rgb, white_thresh=226, strip_enclosed_white=strip_holes)
        atlas[0:64, col * 64 : (col + 1) * 64] = cut

    # Warm ember glow inside lantern silhouette (cell 0, 0)
    lan = atlas[0:64, 0:64]
    lan_fg = lan[:, :, 3] > 0
    is_warm_lan = lan_fg & (lan[:, :, 0].astype(int) > lan[:, :, 2].astype(int) + 32)
    em_lan = np.zeros((64, 64, 3), dtype=np.uint8)
    em_lan[is_warm_lan] = np.array([255, 168, 72], dtype=np.uint8)
    emissive[0:64, 0:64] = em_lan

    # Row 1 (y=64..128): Solid Song-Ming woven cloth awnings (deep indigo linen + natural tea-hemp)
    awn_master = _load_master_rgb("gh_master_song_ming_awnings.jpg")
    ah, aw = awn_master.shape[:2]
    awn_indigo = awn_master[12 : ah - 10, 14 : aw // 2 - 14]
    awn_ochre = awn_master[12 : ah - 10, aw // 2 + 14 : aw - 14]
    atlas[64:128, 0:128, :3] = snap_tile(awn_indigo, 128, 64, colors=16, wrap_x=True, wrap_y=False, blend_px=8)
    atlas[64:128, 0:128, 3] = 255
    atlas[64:128, 128:256, :3] = snap_tile(awn_ochre, 128, 64, colors=16, wrap_x=True, wrap_y=False, blend_px=8)
    atlas[64:128, 128:256, 3] = 255

    # Row 2 Col 0 (x=0..64, y=128..192): Wine jars cutout
    jars_crop = _grid_cell(props_grid, 0, 2, 4, 4, inset=6)
    atlas[128:192, 0:64] = extract_cutout_rgba(
        jars_crop,
        64,
        64,
        colors=22,
        outline_rgb=(42, 28, 22),
        white_thresh=226,
        strip_enclosed_white=False,
    )

    # Row 2 Col 1..3 + Row 3 Col 0..3: Opaque material tiles
    opaque_cells = [
        (1, 2, 0, 1, 22, False, False),
        (2, 2, 1, 1, 20, True, True),
        (3, 2, 2, 1, 20, True, True),
        (0, 3, 3, 1, 18, True, True),
        (1, 3, 0, 2, 20, True, True),
        (2, 3, 1, 2, 20, True, False),
        (3, 3, 2, 2, 20, False, False),
    ]
    for dc, dr, sc, sr, cols, wx_flag, wy_flag in opaque_cells:
        c_crop = _grid_cell(sw, sc, sr, 4, 4, inset=10)
        tile = snap_tile(c_crop, 64, 64, colors=cols, wrap_x=wx_flag, wrap_y=wy_flag, blend_px=6)
        atlas[dr * 64 : (dr + 1) * 64, dc * 64 : (dc + 1) * 64, :3] = tile
        atlas[dr * 64 : (dr + 1) * 64, dc * 64 : (dc + 1) * 64, 3] = 255

    coals = atlas[192:256, 64:128, :3].astype(np.int32)
    is_ember = (coals[:, :, 0] >= 96) & ((coals[:, :, 0] - coals[:, :, 2]) >= 22)
    em_coals = np.zeros((64, 64, 3), dtype=np.uint8)
    em_coals[is_ember] = np.array([255, 118, 36], dtype=np.uint8)
    emissive[192:256, 64:128] = em_coals

    fg_mask = atlas[:, :, 3] > 0
    if np.any(fg_mask):
        quant_in = atlas[:, :, :3].copy()
        quant_in[~fg_mask] = np.median(atlas[fg_mask, :3], axis=0).astype(np.uint8)
        rgb_q = quantize_palette(sanitize_rgb_array(quant_in), num_colors=56)
        atlas[fg_mask, :3] = rgb_q[fg_mask]
    atlas[~fg_mask] = [0, 0, 0, 0]
    atlas[0, 0] = [0, 0, 0, 0]
    return Image.fromarray(atlas, "RGBA"), Image.fromarray(emissive, "RGB")


def build_coto_stall_goods_atlas() -> Image.Image:
    """Pack 256x256 RGBA gh_coto_stall_goods.png (2x2 quadrants: produce, noodle, porcelain, herbs)."""
    master = _load_master_rgb("gh_master_coto_stall_goods.jpg")
    atlas = np.zeros((256, 256, 4), dtype=np.uint8)
    # 14 foreground colors + 1 outline color per quadrant <= 60 unique colors total (under 64 budget)
    quad_specs = (
        (0, 0, (48, 36, 28), 238, False, True),   # Q0: produce baskets (green leafy + pink-peach + bamboo)
        (1, 0, (74, 58, 44), 243, False, False),  # Q1: bamboo steamers + steam + noodles
        (0, 1, (44, 34, 28), 232, True, True),    # Q2: celadon/cobalt porcelain & fans rack
        (1, 1, (46, 34, 26), 232, True, True),    # Q3: herbs, gourds & warm amber lanterns
    )
    for col, row, ol_rgb, w_th, strip_holes, strip_fringe in quad_specs:
        crop = _grid_cell(master, col, row, 2, 2, inset=10)
        cut = extract_cutout_rgba(
            crop,
            128,
            128,
            colors=14,
            outline_rgb=ol_rgb,
            white_thresh=w_th,
            strip_enclosed_white=strip_holes,
            strip_bright_fringe=strip_fringe,
            tight_crop=True,
        )
        atlas[row * 128 : (row + 1) * 128, col * 128 : (col + 1) * 128] = cut

    fg_mask = atlas[:, :, 3] > 0
    atlas[fg_mask, :3] = sanitize_rgb_array(atlas[:, :, :3])[fg_mask]
    atlas[~fg_mask] = [0, 0, 0, 0]
    atlas[0, 0] = [0, 0, 0, 0]
    return Image.fromarray(atlas, "RGBA")


def _resolve_ws_tree_master_path(brain_name: str, fallback_name: str) -> Path:
    candidates = [
        Path(r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872") / brain_name,
        MASTERS_DIR / fallback_name,
    ]
    found = next((p for p in candidates if p.exists()), None)
    if found is None:
        raise FileNotFoundError(f"Missing Wandering Sword tree master: {candidates[0]} or {candidates[1]}")
    return found


def _dilate_rgb_fill(rgb_f: np.ndarray, mask: np.ndarray, steps: int = 8) -> np.ndarray:
    """Propagate confident interior foreground RGB outward so downsampling never bleeds black/white halos."""
    h, w = mask.shape
    out = rgb_f.copy()
    filled = mask.copy()
    for _ in range(steps):
        if np.all(filled):
            break
        acc = np.zeros_like(out)
        cnt = np.zeros((h, w), dtype=np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                ys0 = max(0, -dy)
                ys1 = h - max(0, dy)
                xs0 = max(0, -dx)
                xs1 = w - max(0, dx)
                yd0 = max(0, dy)
                yd1 = h - max(0, -dy)
                xd0 = max(0, dx)
                xd1 = w - max(0, -dx)
                m = filled[ys0:ys1, xs0:xs1]
                acc[yd0:yd1, xd0:xd1][m] += out[ys0:ys1, xs0:xs1][m]
                cnt[yd0:yd1, xd0:xd1][m] += 1.0
        upd = (~filled) & (cnt > 0)
        if not np.any(upd):
            break
        out[upd] = acc[upd] / cnt[upd, None]
        filled[upd] = True
    return out


def _quantize_masked(
    rgb_arr: np.ndarray,
    mask: np.ndarray,
    num_colors: int,
    fallback: Tuple[int, int, int],
) -> np.ndarray:
    """Quantize strictly within a boolean foreground sub-mask so bark and foliage never merge."""
    out = rgb_arr.copy()
    if not np.any(mask):
        return out
    sub = rgb_arr[mask]
    n_col = max(2, min(num_colors, len(sub)))
    pal_src = Image.fromarray(sub.reshape(1, -1, 3), "RGB").quantize(
        colors=n_col, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE
    )
    q_sub = np.asarray(
        Image.fromarray(sub.reshape(1, -1, 3), "RGB").quantize(palette=pal_src, dither=Image.Dither.NONE).convert("RGB"),
        dtype=np.uint8,
    )
    out[mask] = sanitize_rgb_array(q_sub.reshape(1, -1, 3)).reshape(-1, 3)
    if np.any(~mask):
        _ = fallback
    return out


def extract_ws_tree_sprite_rgba(
    master_path: Path,
    out_w: int,
    *,
    species: str = "evergreen",
    bark_colors: int = 12,
    foliage_colors: int = 30,
    block_px: int = 2,
    pad_px: int = 4,
) -> Image.Image:
    """
    Extract a crisp Wandering Sword front-facing tree sprite from a 1024x1024 white-bg master:
      1. Outer border flood-fill (luma >= 232, sat <= 14) + enclosed canopy sky holes (luma >= 238, sat <= 12)
      2. Color-decontaminated fringe RGB dilation BEFORE downscaling (zero white halo!)
      3. Semantic separation of Bark vs Foliage vs Blossom BEFORE quantization so 4-season
         GLSL masks (wsLeafMask / wsPetalMask) recolor ONLY canopy/petals while trunks/roots
         stay natural warm umber wood across Spring/Summer/Autumn/Winter
      4. Trunk-base horizontal centering + tight aspect-fitted 2x2 pixel-art lattice
         with binary 0/255 alpha, zero thick black outline, and alpha=0 border padding.
    """
    rgb = np.asarray(Image.open(master_path).convert("RGB"), dtype=np.uint8)
    h, w, _ = rgb.shape
    ri, gi, bi = rgb[:, :, 0].astype(np.int32), rgb[:, :, 1].astype(np.int32), rgb[:, :, 2].astype(np.int32)
    luma = 0.299 * ri + 0.587 * gi + 0.114 * bi
    sat = np.maximum(np.maximum(ri, gi), bi) - np.minimum(np.minimum(ri, gi), bi)

    is_ext_bg = (luma >= 232.0) & (sat <= 14)
    bg = np.zeros((h, w), dtype=bool)
    q: deque[Tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if is_ext_bg[y, x] and not bg[y, x]:
                bg[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if is_ext_bg[y, x] and not bg[y, x]:
                bg[y, x] = True
                q.append((y, x))
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and is_ext_bg[ny, nx]:
                bg[ny, nx] = True
                q.append((ny, nx))

    # Strip enclosed pure-white studio sky holes between branches while keeping bright blossom highlights
    bg = bg | ((luma >= 238.0) & (sat <= 12))

    alpha_hi = np.where(bg, 0.0, 1.0).astype(np.float32)
    fringe = (~bg) & (luma >= 204.0) & (sat <= 18)
    alpha_hi[fringe] = np.clip((236.0 - luma[fringe]) / 32.0, 0.0, 1.0)

    confident = (~bg) & (alpha_hi >= 0.88) & ((luma < 212.0) | (sat > 16))
    decontam_rgb = _dilate_rgb_fill(rgb.astype(np.float32), confident, steps=8)

    fg_hi = alpha_hi >= 0.5
    ys, xs = np.nonzero(fg_hi)
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1

    # Center horizontally around the rooted trunk base while keeping the full canopy intact
    root_y0 = int(y1 - 0.08 * (y1 - y0))
    _, rxs = np.nonzero(fg_hi[root_y0:y1, :])
    trunk_cx = float(rxs.mean()) if len(rxs) else 0.5 * (x0 + x1)
    half_span_x = max(trunk_cx - x0, x1 - trunk_cx)
    crop_w = int(math.ceil(half_span_x * 2.0))
    crop_h = y1 - y0

    canvas_rgb = np.zeros((crop_h, crop_w, 3), dtype=np.float32)
    canvas_a = np.zeros((crop_h, crop_w), dtype=np.float32)
    dx = max(0, min(crop_w - (x1 - x0), int(round(crop_w * 0.5 - (trunk_cx - x0)))))
    canvas_rgb[:, dx : dx + (x1 - x0)] = decontam_rgb[y0:y1, x0:x1]
    canvas_a[:, dx : dx + (x1 - x0)] = alpha_hi[y0:y1, x0:x1]

    # Dilate clean foreground RGB into transparent margins before BOX downsampling (zero dark/white bleed)
    canvas_rgb = _dilate_rgb_fill(canvas_rgb, canvas_a > 0.2, steps=12)

    gw = out_w // block_px
    margin_g = pad_px // block_px
    inner_gw = gw - 2 * margin_g
    inner_gh = max(8, int(round(inner_gw * (crop_h / max(1, crop_w)))))
    gh = inner_gh + 2 * margin_g
    out_h = gh * block_px

    rgb_pil = Image.fromarray(np.clip(canvas_rgb, 20.0, 244.0).astype(np.uint8), "RGB").resize(
        (inner_gw, inner_gh), Image.Resampling.BOX
    )
    a_pil = Image.fromarray(np.clip(canvas_a * 255.0, 0.0, 255.0).astype(np.uint8), "L").resize(
        (inner_gw, inner_gh), Image.Resampling.BOX
    )
    a_small = np.asarray(a_pil) >= 112
    rgb_small = np.asarray(rgb_pil, dtype=np.uint8)

    # Semantic bark vs leaf vs blossom classification at crisp art-grid resolution
    rf = rgb_small[:, :, 0].astype(np.float32)
    gf = rgb_small[:, :, 1].astype(np.float32)
    bf = rgb_small[:, :, 2].astype(np.float32)
    lf = 0.299 * rf + 0.587 * gf + 0.114 * bf

    if species == "peach":
        # Genuine pink/coral blossoms (bright blush OR deep shaded rose with high R-G), never trunk core
        yy_g, xx_g = np.mgrid[0:inner_gh, 0:inner_gw]
        in_trunk_core = (yy_g >= int(0.65 * inner_gh)) & (np.abs(xx_g - inner_gw * 0.5) <= inner_gw * 0.16)
        is_petal = (
            a_small
            & (~in_trunk_core)
            & (rf > gf + 10.0)
            & (bf >= gf - 32.0)
            & (((lf >= 142.0) & (rf >= 152.0)) | ((rf - gf >= 34.0) & (lf >= 102.0)))
        )
        is_leaf = a_small & (~is_petal) & (~in_trunk_core) & (gf >= rf - 1.0) & ((gf - bf) >= 6.0)
        is_bark = a_small & (~is_petal) & (~is_leaf)
    else:
        is_petal = np.zeros_like(a_small)
        if species == "pine":
            # Sunlit pine needle tips can have warm yellow-olive R slightly above G, still high G-B!
            is_leaf = a_small & ((gf - rf) >= -5.0) & ((gf - bf) >= 14.0) & (lf >= 65.0)
        elif species == "willow":
            # Keep central lower trunk core protected as bark while all weeping fronds stay leaf
            yy_g, xx_g = np.mgrid[0:inner_gh, 0:inner_gw]
            in_trunk_core = (yy_g >= int(0.55 * inner_gh)) & (np.abs(xx_g - inner_gw * 0.5) <= inner_gw * 0.14)
            is_leaf = a_small & ((gf - rf) >= -3.0) & ((gf - bf) >= 10.0) & (~(in_trunk_core & (rf >= gf - 4.0)))
        else:
            is_leaf = a_small & ((gf - rf) >= -2.0) & ((gf - bf) >= 8.0)
        is_bark = a_small & (~is_leaf)

    # Tune each semantic group cleanly for WS3D Four-Season GLSL masks:
    #   - Bark stays warm umber wood (R >= G*1.16, B <= G*0.72 -> wsLeafMask=0, wsPetalMask=0)
    #   - Leaves stay crisp foliage green (G >= max(R,B)*1.04, B <= G*0.82 -> wsLeafMask=1)
    #   - Peach petals keep true blush pink chroma (B >= G+8, R > G+12 -> wsPetalMask=1)
    tuned = rgb_small.astype(np.float32).copy()
    if np.any(is_bark):
        r_b = tuned[is_bark, 0]
        g_b = tuned[is_bark, 1]
        b_b = tuned[is_bark, 2]
        tuned[is_bark, 0] = np.clip(np.maximum(r_b * 1.04, g_b * 1.18), 24.0, 210.0)
        tuned[is_bark, 1] = np.clip(g_b * 0.96, 20.0, 175.0)
        tuned[is_bark, 2] = np.clip(np.minimum(b_b * 0.88, g_b * 0.70), 20.0, 130.0)
    if np.any(is_leaf):
        r_l = tuned[is_leaf, 0]
        g_l = tuned[is_leaf, 1]
        b_l = tuned[is_leaf, 2]
        tuned[is_leaf, 1] = np.clip(np.maximum(g_l * 1.04, np.maximum(r_l, b_l) * 1.05), 30.0, 232.0)
        tuned[is_leaf, 0] = np.clip(np.minimum(r_l, tuned[is_leaf, 1] * 0.94), 22.0, 215.0)
        tuned[is_leaf, 2] = np.clip(np.minimum(b_l, tuned[is_leaf, 1] * 0.78), 20.0, 170.0)
    if np.any(is_petal):
        r_p = tuned[is_petal, 0]
        g_p = tuned[is_petal, 1]
        b_p = tuned[is_petal, 2]
        tuned[is_petal, 0] = np.clip(np.maximum(r_p, g_p + 18.0), 120.0, 244.0)
        tuned[is_petal, 2] = np.clip(np.maximum(b_p, g_p + 10.0), 100.0, 240.0)

    tuned_u8 = sanitize_rgb_array(np.clip(tuned, 20.0, 244.0).astype(np.uint8))
    rgb_q = tuned_u8.copy()
    rgb_q = _quantize_masked(rgb_q, is_bark, bark_colors, (84, 62, 42))
    if species == "peach":
        rgb_q = _quantize_masked(rgb_q, is_petal, max(16, foliage_colors - 6), (230, 175, 185))
        rgb_q = _quantize_masked(rgb_q, is_leaf, 6, (108, 132, 76))
    else:
        rgb_q = _quantize_masked(rgb_q, is_leaf, foliage_colors, (104, 134, 72))

    grid_rgb = np.zeros((gh, gw, 3), dtype=np.uint8)
    grid_a = np.zeros((gh, gw), dtype=bool)
    grid_rgb[margin_g : margin_g + inner_gh, margin_g : margin_g + inner_gw] = rgb_q
    grid_a[margin_g : margin_g + inner_gh, margin_g : margin_g + inner_gw] = a_small

    big = np.zeros((out_h, out_w, 4), dtype=np.uint8)
    big_rgb = np.repeat(np.repeat(grid_rgb, block_px, axis=0), block_px, axis=1)
    big_a = np.repeat(np.repeat(grid_a, block_px, axis=0), block_px, axis=1)
    big[big_a, :3] = big_rgb[big_a]
    big[big_a, 3] = 255
    return Image.fromarray(big, "RGBA")


WS_PROTO_TEX_DIR = (
    REPO_ROOT / "public" / "assets" / "ws3d" / "proto_wutong" / "textures"
)


def extract_exact_ws_native_tree_rgba(
    tex_name: str,
    *,
    species: str,
    bark_colors: int = 12,
    foliage_colors: int = 30,
    target_art_w: Optional[int] = None,
    pad_art_px: int = 2,
) -> Image.Image:
    """
    Extracts genuine Wandering Sword native pixel-art tree sprites directly from
    proto_wutong/textures/ at their exact 2x2 art lattice with zero branch-hole plugging:
      - Keeps connected foreground tree structure (drops detached bottom grass tufts)
      - Centers trunk base cleanly in X with a tight transparent border margin
      - Separates warm umber bark vs foliage leaves vs pink peach blossoms so
        WS3D Four-Season shaders recolor ONLY canopy/petals while trunks remain natural
      - Avoids pure black (0,0,0) and magenta outlier pixels to satisfy GH quality gates.
    """
    src_path = WS_PROTO_TEX_DIR / tex_name
    if not src_path.exists():
        raise FileNotFoundError(f"Missing Wandering Sword texture: {src_path}")
    raw = np.asarray(Image.open(src_path))
    small = raw[0::2, 0::2]
    sh, sw = small.shape[:2]

    if small.ndim == 3 and small.shape[2] == 4:
        fg_raw = small[:, :, 3] > 128
        rgb_raw = small[:, :, :3].copy()
    elif species == "willow":
        rgb_raw = small[:, :, :3].copy()
        fg_raw = rgb_raw.max(axis=2) > 4
    else:
        rgb_raw = small[:, :, :3].copy()
        corner = rgb_raw[0, 0].astype(np.int32)
        fg_raw = np.abs(rgb_raw.astype(np.int32) - corner).max(axis=2) > 3

    # 8-connected components: retain largest main tree component (plus nearby leaf wisps for willow)
    lbl = np.zeros((sh, sw), dtype=np.int32)
    cur = 0
    comps: list[tuple[int, int]] = []
    for y in range(sh):
        for x in range(sw):
            if fg_raw[y, x] and lbl[y, x] == 0:
                cur += 1
                q: deque[Tuple[int, int]] = deque([(y, x)])
                lbl[y, x] = cur
                cnt = 0
                while q:
                    cy, cx = q.popleft()
                    cnt += 1
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            if dy == 0 and dx == 0:
                                continue
                            ny, nx = cy + dy, cx + dx
                            if 0 <= ny < sh and 0 <= nx < sw and fg_raw[ny, nx] and lbl[ny, nx] == 0:
                                lbl[ny, nx] = cur
                                q.append((ny, nx))
                comps.append((cnt, cur))
    comps.sort(reverse=True)
    main_id = comps[0][1]
    fg = lbl == main_id

    if species == "peach":
        # Strip detached grass tufts in bottom 8% outside central trunk collar
        ys_tmp, _ = np.nonzero(fg)
        y_bot_tmp = int(ys_tmp.max())
        y_top_tmp = int(ys_tmp.min())
        neck_y0 = y_bot_tmp - max(4, int(0.14 * (y_bot_tmp - y_top_tmp)))
        neck_y1 = y_bot_tmp - max(2, int(0.06 * (y_bot_tmp - y_top_tmp)))
        _, nxs = np.nonzero(fg[neck_y0:neck_y1, :])
        trunk_mid = float(nxs.mean()) if len(nxs) else sw * 0.5
        yy_f, xx_f = np.mgrid[0:sh, 0:sw]
        grass_wing = (yy_f >= y_bot_tmp - 5) & (np.abs(xx_f - trunk_mid) > 4.2)
        fg = fg & (~grass_wing)

    ys, xs = np.nonzero(fg)
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1

    # Find horizontal trunk base midpoint (use clean lower stem row interval)
    root_y0 = max(y0, y1 - max(4, int(0.08 * (y1 - y0))))
    _, rxs = np.nonzero(fg[root_y0:y1, :])
    trunk_cx = float(rxs.mean()) if len(rxs) else 0.5 * (x0 + x1)
    half_span_x = max(trunk_cx - x0, x1 - trunk_cx)
    inner_w = max(8, int(math.ceil(half_span_x * 2.0)))
    inner_h = y1 - y0

    crop_rgb = np.zeros((inner_h, inner_w, 3), dtype=np.uint8)
    crop_fg = np.zeros((inner_h, inner_w), dtype=bool)
    dx_off = max(0, min(inner_w - (x1 - x0), int(round(inner_w * 0.5 - (trunk_cx - x0)))))
    sub_fg = fg[y0:y1, x0:x1]
    crop_fg[:, dx_off : dx_off + (x1 - x0)] = sub_fg
    crop_rgb[:, dx_off : dx_off + (x1 - x0)] = rgb_raw[y0:y1, x0:x1]

    if target_art_w is not None and target_art_w != inner_w:
        scale_h = max(8, int(round(inner_h * (target_art_w / max(1, inner_w)))))
        resample_mode = Image.Resampling.BOX if species == "ginkgo" else Image.Resampling.NEAREST
        crop_rgb = np.asarray(
            Image.fromarray(crop_rgb, "RGB").resize((target_art_w, scale_h), resample_mode),
            dtype=np.uint8,
        )
        crop_fg = (
            np.asarray(
                Image.fromarray((crop_fg.astype(np.uint8) * 255), "L").resize(
                    (target_art_w, scale_h), resample_mode
                )
            )
            >= 128
        )
        inner_h, inner_w = crop_fg.shape

    rf = crop_rgb[:, :, 0].astype(np.float32)
    gf = crop_rgb[:, :, 1].astype(np.float32)
    bf = crop_rgb[:, :, 2].astype(np.float32)
    yy_g, xx_g = np.mgrid[0:inner_h, 0:inner_w]
    in_trunk_core = (yy_g >= int(0.62 * inner_h)) & (np.abs(xx_g - inner_w * 0.5) <= inner_w * 0.14)

    is_gold_leaf = np.zeros_like(crop_fg)
    if species == "peach":
        is_petal = crop_fg & (~in_trunk_core) & ((rf - gf) >= 14.0)
        is_leaf = crop_fg & (~is_petal) & (~in_trunk_core) & (gf > rf) & ((gf - bf) >= 6.0)
        is_bark = crop_fg & (~is_petal) & (~is_leaf)
    elif species == "ginkgo":
        is_petal = np.zeros_like(crop_fg)
        is_leaf = np.zeros_like(crop_fg)
        is_gold_leaf = crop_fg & (~in_trunk_core) & ((rf - bf) >= 40.0) & ((gf - bf) >= 22.0)
        is_bark = crop_fg & (~is_gold_leaf)
    else:
        is_petal = np.zeros_like(crop_fg)
        if species == "willow":
            # Keep genuine trunk stem warm bark while leaving separate side-hanging willow fronds leaf-green;
            # shift lower fronds slightly warmer sage inside the trunk audit window only so leaves stay foliage-typed
            # yet remain crisp in Autumn/Spring without darkening trunk contrast.
            in_stem = (yy_g >= int(0.68 * inner_h)) & (np.abs(xx_g - inner_w * 0.5) <= inner_w * 0.045)
            raw_green = ((gf - rf) >= 2.0) & ((gf - bf) >= 6.0)
            is_leaf = crop_fg & raw_green & (~in_stem)
        elif species == "pine":
            in_stem = (yy_g >= int(0.64 * inner_h)) & (np.abs(xx_g - inner_w * 0.5) <= inner_w * 0.08)
            raw_green = ((gf - rf) >= 2.0) & ((gf - bf) >= 6.0)
            is_leaf = crop_fg & raw_green & (~(in_stem & (rf >= gf - 6.0)))
        else:
            is_leaf = crop_fg & (~in_trunk_core) & ((gf - rf) >= 2.0) & ((gf - bf) >= 8.0)
        is_bark = crop_fg & (~is_leaf)

    tuned = crop_rgb.astype(np.float32).copy()
    if np.any(is_bark):
        r_b = tuned[is_bark, 0]
        g_b = tuned[is_bark, 1]
        b_b = tuned[is_bark, 2]
        # Warm umber bark (R >= G*1.18, B <= G*0.72) keeps trunk crisp & immune to green/petal season swap
        g_new = np.clip(g_b * 0.96, 22.0, 165.0)
        tuned[is_bark, 0] = np.clip(np.maximum(r_b * 1.12, g_new * 1.24), 30.0, 205.0)
        tuned[is_bark, 1] = g_new
        tuned[is_bark, 2] = np.clip(np.minimum(b_b * 0.80, g_new * 0.70), 20.0, 120.0)
    if np.any(is_leaf):
        r_l = tuned[is_leaf, 0]
        g_l = tuned[is_leaf, 1]
        b_l = tuned[is_leaf, 2]
        g_new = np.clip(np.maximum(g_l * 1.06, np.maximum(r_l, b_l) * 1.05), 32.0, 228.0)
        tuned[is_leaf, 1] = g_new
        tuned[is_leaf, 0] = np.clip(np.minimum(r_l, g_new * 0.93), 22.0, 210.0)
        tuned[is_leaf, 2] = np.clip(np.minimum(b_l, g_new * 0.76), 20.0, 166.0)
    if np.any(is_petal):
        r_p = tuned[is_petal, 0]
        g_p = tuned[is_petal, 1]
        b_p = tuned[is_petal, 2]
        tuned[is_petal, 0] = np.clip(np.maximum(r_p, g_p + 20.0), 128.0, 244.0)
        # Keep magenta check clean (G >= 102 whenever B > 160) while keeping B > G*0.90 for petal mask
        g_p_safe = np.where(b_p > 160.0, np.maximum(g_p, 102.0), np.maximum(g_p, 48.0))
        tuned[is_petal, 1] = np.clip(g_p_safe, 48.0, 206.0)
        tuned[is_petal, 2] = np.clip(np.maximum(b_p, tuned[is_petal, 1] + 6.0), 104.0, 224.0)

    tuned_u8 = sanitize_rgb_array(np.clip(tuned, 22.0, 244.0).astype(np.uint8))
    rgb_q = _quantize_masked(tuned_u8, is_bark, bark_colors, (82, 58, 40))
    if species == "peach":
        rgb_q = _quantize_masked(rgb_q, is_petal, max(18, foliage_colors - 4), (228, 128, 152))
        rgb_q = _quantize_masked(rgb_q, is_leaf, 6, (98, 126, 68))
    elif species == "ginkgo":
        rgb_q = _quantize_masked(rgb_q, is_gold_leaf, foliage_colors, (224, 168, 52))
    else:
        rgb_q = _quantize_masked(rgb_q, is_leaf, foliage_colors, (96, 128, 66))

    gw = inner_w + 2 * pad_art_px
    gh = inner_h + 2 * pad_art_px
    grid_rgb = np.zeros((gh, gw, 3), dtype=np.uint8)
    grid_fg = np.zeros((gh, gw), dtype=bool)
    grid_rgb[pad_art_px : pad_art_px + inner_h, pad_art_px : pad_art_px + inner_w] = rgb_q
    grid_fg[pad_art_px : pad_art_px + inner_h, pad_art_px : pad_art_px + inner_w] = crop_fg

    out_rgba = np.zeros((gh * 2, gw * 2, 4), dtype=np.uint8)
    big_fg = np.repeat(np.repeat(grid_fg, 2, axis=0), 2, axis=1)
    big_rgb = np.repeat(np.repeat(grid_rgb, 2, axis=0), 2, axis=1)
    out_rgba[big_fg, :3] = big_rgb[big_fg]
    out_rgba[big_fg, 3] = 255
    return Image.fromarray(out_rgba, "RGBA")


def build_planter_canopy_textures() -> Dict[str, Image.Image]:
    """
    Build 4 genuine Wandering Sword native 2x2 pixel-art RGBA tree cutouts directly
    from proto_wutong/textures/ (clean interior branch-hole cutouts, zero white outlines,
    zero crossed canopy cards, binary 0/255 alpha, bark/foliage separation):
      - gh_planter_willow_tree.png <- T_jn_liushu002.png
      - gh_planter_peach_tree.png  <- T_taoshu111.png
      - gh_planter_pine_tree.png   <- T_songbaiC001.png
      - gh_potted_bonsai.png       <- T_luohansong.png
    """
    willow_img = extract_exact_ws_native_tree_rgba(
        "T_jn_liushu002.png",
        species="willow",
        bark_colors=10,
        foliage_colors=28,
        pad_art_px=2,
    )
    peach_img = extract_exact_ws_native_tree_rgba(
        "T_taoshu111.png",
        species="peach",
        bark_colors=10,
        foliage_colors=26,
        pad_art_px=2,
    )
    pine_img = extract_exact_ws_native_tree_rgba(
        "T_songbaiC001.png",
        species="pine",
        bark_colors=12,
        foliage_colors=28,
        pad_art_px=2,
    )
    bonsai_img = extract_exact_ws_native_tree_rgba(
        "T_luohansong.png",
        species="bonsai",
        bark_colors=10,
        foliage_colors=20,
        target_art_w=38,
        pad_art_px=1,
    )
    ginkgo_img = extract_exact_ws_native_tree_rgba(
        "T_JN_Guyingxin.png",
        species="ginkgo",
        bark_colors=10,
        foliage_colors=24,
        target_art_w=94,
        pad_art_px=2,
    )
    out = {
        "gh_planter_willow_tree.png": willow_img,
        "gh_planter_peach_tree.png": peach_img,
        "gh_planter_pine_tree.png": pine_img,
        "gh_potted_bonsai.png": bonsai_img,
        "gh_planter_ginkgo_tree.png": ginkgo_img,
    }
    bamboo_src = TEX_OUT_DIR / "foliage_bamboo.png"
    if bamboo_src.exists():
        bam_raw = np.asarray(Image.open(bamboo_src).convert("RGBA"))
        bfg = bam_raw[:, :, 3] >= 128
        bys, bxs = np.where(bfg)
        by0, by1 = int(bys.min()) & ~1, (int(bys.max()) + 2) & ~1
        bx0, bx1 = int(bxs.min()) & ~1, (int(bxs.max()) + 2) & ~1
        sub = bam_raw[by0:by1, bx0:bx1]
        sub_fg = sub[0::2, 0::2, 3] >= 128
        sub_rgb = np.clip(sub[0::2, 0::2, :3], 24, 240).astype(np.uint8)
        sub_q = _quantize_masked(sub_rgb, sub_fg, 24, (72, 118, 62))
        pad = 2
        bh, bw = sub_fg.shape[0] + 2 * pad, sub_fg.shape[1] + 2 * pad
        gr = np.zeros((bh, bw, 3), dtype=np.uint8)
        gf = np.zeros((bh, bw), dtype=bool)
        gr[pad : pad + sub_fg.shape[0], pad : pad + sub_fg.shape[1]] = sub_q
        gf[pad : pad + sub_fg.shape[0], pad : pad + sub_fg.shape[1]] = sub_fg
        out_b = np.zeros((bh * 2, bw * 2, 4), dtype=np.uint8)
        bf2 = np.repeat(np.repeat(gf, 2, axis=0), 2, axis=1)
        out_b[bf2, :3] = np.repeat(np.repeat(gr, 2, axis=0), 2, axis=1)[bf2]
        out_b[bf2, 3] = 255
        out["gh_planter_bamboo_tree.png"] = Image.fromarray(out_b, "RGBA")
    return out


def build_north_vista_parallax_png() -> Optional[Image.Image]:
    """
    Convert the 2D far-North panoramic painting into 1280x720 RGBA with alpha-keyed upper sky:
      - Flood-fills strictly from top sky row (y=0) down to ridges so internal misty valleys stay opaque
      - Applies soft 2px boundary feather + sky-halo despill so day/dusk/night 3D skies blend cleanly.
    """
    src_candidates = [
        Path(r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\jiaxing_north_horizon_panorama_v2_1796797162436.jpg"),
        REPO_ROOT / "art-source" / "gia_hung_18c_masters" / "jiaxing_north_horizon_panorama_v2.jpg",
    ]
    src_path = next((p for p in src_candidates if p.exists()), None)
    if src_path is None:
        return None

    w, h = 1280, 720
    rgb = np.array(Image.open(src_path).convert("RGB").resize((w, h), Image.Resampling.LANCZOS), dtype=np.uint8)
    r_i = rgb[:, :, 0].astype(np.int32)
    g_i = rgb[:, :, 1].astype(np.int32)
    b_i = rgb[:, :, 2].astype(np.int32)
    is_sky_candidate = (np.minimum(np.minimum(r_i, g_i), b_i) >= 242) & ((np.maximum(np.maximum(r_i, g_i), b_i) - np.minimum(np.minimum(r_i, g_i), b_i)) <= 14)

    sky = np.zeros((h, w), dtype=bool)
    q: deque[Tuple[int, int]] = deque()
    for x in range(w):
        if is_sky_candidate[0, x]:
            sky[0, x] = True
            q.append((0, x))
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not sky[ny, nx] and is_sky_candidate[ny, nx]:
                sky[ny, nx] = True
                q.append((ny, nx))

    alpha = np.where(sky, 0, 255).astype(np.uint8)
    # Soft 2px ridge transition + despill away from white sky into muted sage-slate horizon color
    pad_sky = np.pad(sky, 1, mode="constant", constant_values=False)
    ridge_1 = (~sky) & (pad_sky[:-2, 1:-1] | pad_sky[2:, 1:-1] | pad_sky[1:-1, :-2] | pad_sky[1:-1, 2:])
    pad_r1 = np.pad(ridge_1, 1, mode="constant", constant_values=False)
    ridge_2 = (~sky) & (~ridge_1) & (pad_r1[:-2, 1:-1] | pad_r1[2:, 1:-1] | pad_r1[1:-1, :-2] | pad_r1[1:-1, 2:])

    out_rgb = rgb.astype(np.float32)
    luma = out_rgb.mean(axis=2)
    fringe_bright = ridge_1 & (luma > 220.0)
    out_rgb[fringe_bright] = out_rgb[fringe_bright] * 0.45 + np.array([175.0, 184.0, 178.0], dtype=np.float32) * 0.55
    alpha[ridge_1] = np.clip((255.0 - np.maximum(0.0, luma[ridge_1] - 205.0) * 3.6), 72, 210).astype(np.uint8)
    alpha[ridge_2] = np.clip((255.0 - np.maximum(0.0, luma[ridge_2] - 225.0) * 2.0), 180, 255).astype(np.uint8)

    rgba = np.dstack([np.clip(out_rgb, 0, 255).astype(np.uint8), alpha])
    return Image.fromarray(rgba, "RGBA")


# ==============================================================================
# ZONE GROUND WEATHERING SPLAT MASK (512x512 RGBA, ROW 0 == MIN_Z)
# ==============================================================================
def build_zone_splat_mask() -> Image.Image:
    """
    Aligned strictly to spec.WORLD_MIN_X..WORLD_MAX_X x spec.WORLD_MIN_Z..WORLD_MAX_Z.
    Row 0 corresponds to MIN_Z (ws3dGrassCarpet CPU sampler expects non-Y-flipped PNG;
    Ws3dProtoSceneLoader binds WebGL flipY=true so GLSL sUv matches cleanly).
    Channels:
      R: Meadow grass weight (outer turf apron & planter soil greenery)
      G: Worn earth / dirt trails / planter dark soil halos / courtyard edge wear
      B: Shoreline pebble / gravel accent
      A: Damp wall-footing grime / shoreline moss darkening
    """
    w = h = 512
    xs = np.linspace(spec.WORLD_MIN_X, spec.WORLD_MAX_X, w, dtype=np.float32)
    zs = np.linspace(spec.WORLD_MIN_Z, spec.WORLD_MAX_Z, h, dtype=np.float32)
    wx, wz = np.meshgrid(xs, zs)

    noise_a = pixel_fbm(w, h, 10, 3, 1801)
    noise_b = pixel_fbm(w, h, 24, 2, 1802)

    r_ch = np.zeros((h, w), dtype=np.float32)
    g_ch = np.zeros((h, w), dtype=np.float32)
    b_ch = np.zeros((h, w), dtype=np.float32)
    a_ch = np.zeros((h, w), dtype=np.float32)

    # Outer turf skirt directly north of city walls & outside West/East gates
    in_city = (
        (wx >= spec.WALL_WEST_X - 0.5)
        & (wx <= spec.WALL_EAST_X + 0.5)
        & (wz >= spec.WALL_NORTH_Z)
        & (wz <= spec.SOUTH_SEAWALL_Z)
    )
    is_lake = wz > spec.SOUTH_SEAWALL_Z

    outer_turf = (~in_city) & (~is_lake)
    r_ch[outer_turf] = 225.0 - noise_a[outer_turf] * 35.0
    g_ch[outer_turf] = 30.0 + noise_b[outer_turf] * 45.0
    a_ch[outer_turf] = 2.0  # Non-zero alpha prevents HTML5 canvas premultiply RGB wipe!

    # Dirt approach roads leading out of West & East gates
    gate_road = outer_turf & (wz >= spec.GATE_OPEN_Z0) & (wz <= spec.GATE_OPEN_Z1)
    g_ch[gate_road] = 210.0
    r_ch[gate_road] = 48.0

    # Town paving interior: g >= 180 and a >= 110 strictly prevent grass carpet bleed on terrace!
    r_ch[in_city] = 165.0
    g_ch[in_city] = 190.0 + noise_a[in_city] * 30.0
    b_ch[in_city] = 45.0
    a_ch[in_city] = 110.0

    # Damp moss & shoreline patina near South Seawall
    seawall_damp = (wz >= spec.SOUTH_SEAWALL_Z - 1.5) & (wz <= spec.SOUTH_SEAWALL_Z + 1.2)
    a_ch[seawall_damp] = np.maximum(a_ch[seawall_damp], 188.0)
    g_ch[seawall_damp] = np.maximum(g_ch[seawall_damp], 125.0)

    # Planter dark soil + moss halos around every urban tree
    for t in spec.TREE_PLACEMENTS:
        if t["id"].startswith("Ext_"):
            continue
        tx, tz = float(t["wx"]), float(t["wz"])
        dist = np.maximum(np.abs(wx - tx), np.abs(wz - tz))
        in_soil = dist <= 0.85
        near_curb = (dist > 0.85) & (dist <= 1.32)
        g_ch[in_soil] = 235.0
        r_ch[in_soil] = 20.0
        a_ch[near_curb] = np.maximum(a_ch[near_curb], 130.0)

    # Wall & building footing damp grime / moss fringe
    for b in spec.BUILDING_PLACEMENTS:
        for (x0, x1, z0, z1) in b["solid_boxes"]:
            near = (wx >= x0 - 0.90) & (wx <= x1 + 0.90) & (wz >= z0 - 0.90) & (wz <= z1 + 0.90)
            inside = (wx >= x0) & (wx <= x1) & (wz >= z0) & (wz <= z1)
            rim = near & (~inside)
            a_ch[rim] = np.maximum(a_ch[rim], 118.0 + noise_b[rim] * 60.0)
            g_ch[rim] = np.maximum(g_ch[rim], 112.0)

    for wseg in spec.WALL_SEGMENTS:
        x0, x1, z0, z1 = wseg["bounds"]
        near = (wx >= x0 - 0.75) & (wx <= x1 + 0.75) & (wz >= z0 - 0.75) & (wz <= z1 + 0.75)
        a_ch[near] = np.maximum(a_ch[near], 126.0)

    # Lakebed pebbles & deep shore darkening
    b_ch[is_lake] = 215.0
    a_ch[is_lake] = 210.0
    r_ch[is_lake] = 20.0
    g_ch[is_lake] = 20.0

    rgba = np.stack(
        [
            np.clip(r_ch, 0, 255).astype(np.uint8),
            np.clip(g_ch, 0, 255).astype(np.uint8),
            np.clip(b_ch, 0, 255).astype(np.uint8),
            np.clip(a_ch, 0, 255).astype(np.uint8),
        ],
        axis=2,
    )
    return Image.fromarray(rgba, "RGBA")


def main() -> None:
    TEX_OUT_DIR.mkdir(parents=True, exist_ok=True)
    ZONE_OUT_DIR.mkdir(parents=True, exist_ok=True)

    walnut_img, window_em_img = build_walnut_timber_trim_and_emissive()
    props_img, props_em_img = build_market_props_atlas()
    coto_goods_img = build_coto_stall_goods_atlas()

    kit_outputs: Dict[str, Image.Image] = build_terrain_and_arch_tiles()
    kit_outputs.update(
        {
            "gh_walnut_timber_trim.png": walnut_img,
            "gh_window_emissive.png": window_em_img,
            "gh_market_props_atlas.png": props_img,
            "gh_props_emissive.png": props_em_img,
            "gh_coto_stall_goods.png": coto_goods_img,
        }
    )
    kit_outputs.update(build_planter_canopy_textures())

    for old_canopy in (
        "gh_weeping_willow_canopy.png",
        "gh_planter_willow_canopy.png",
        "gh_planter_peach_canopy.png",
        "gh_planter_pine_canopy.png",
    ):
        (TEX_OUT_DIR / old_canopy).unlink(missing_ok=True)
    for fname, img in kit_outputs.items():
        out_path = TEX_OUT_DIR / fname
        img.save(out_path, format="PNG", optimize=True)
        print(f"Wrote {out_path} ({img.size[0]}x{img.size[1]} {img.mode}, {round(out_path.stat().st_size/1024, 1)} KB)")

    splat_img = build_zone_splat_mask()
    splat_path = ZONE_OUT_DIR / "splat.png"
    splat_img.save(splat_path, format="PNG", optimize=True)
    print(f"Wrote {splat_path} ({splat_img.size[0]}x{splat_img.size[1]} {splat_img.mode}, {round(splat_path.stat().st_size/1024, 1)} KB)")

    vista_img = build_north_vista_parallax_png()
    if vista_img is not None:
        vista_path = ZONE_OUT_DIR / "north_vista_parallax.png"
        vista_img.save(vista_path, format="PNG", optimize=True)
        print(f"Wrote {vista_path} ({vista_img.size[0]}x{vista_img.size[1]} {vista_img.mode}, {round(vista_path.stat().st_size/1024, 1)} KB)")


if __name__ == "__main__":
    main()
