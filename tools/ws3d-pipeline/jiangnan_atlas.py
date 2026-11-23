"""
100% original 2048x2048 painterly HD-2D (32 px/m) pixel-art trim-sheet atlas
AND 4 seamless 256x256 HD-2D ground tile textures for kit_jiangnan_village.

Faithfully harmonizes with thanh_phong_thon's authentic rustic mountain-village
palette (weathered mossy slate roofs dusted with autumn leaves, aged cedar/walnut
timber lodges, woven bamboo awnings, pale-grey weathered limestone cliffs, and
rich dark-emerald -> sunlit-jade painterly foliage).

Outputs in public/assets/ws3d/kits/jiangnan_village/:
- atlas_albedo.png      (2048x2048 RGBA, binary cutout alpha {0,255} on foliage)
- atlas_normal.png      (2048x2048 RGB OpenGL tangent-space pixel-height normal)
- atlas_emissive.png    (2048x2048 RGB black except warm amber windows & lanterns)
- ground_flagstone.png  (256x256 seamless 32 px/m Jiangnan courtyard stone pavers)
- ground_dirt.png       (256x256 seamless 32 px/m pebbled village dirt road)
- ground_grass.png      (256x256 seamless 32 px/m painterly sunlit meadow grass)
- ground_pebble.png     (256x256 seamless 32 px/m wet mountain brook river pebbles)
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, Tuple

import numpy as np

ATLAS_SIZE = 2048
PX_PER_METER = 32.0

# Pixel rectangles: name -> (x, y, w, h) in top-left image coordinates.
ATLAS_REGIONS: Dict[str, Tuple[int, int, int, int]] = {
    # Row 0 (y=0..256): weathered mossy slate roofs w/ autumn leaves, rough planks, rafters, timber
    "roof_mossy_autumn_tiles": (0, 0, 512, 256),
    "roof_slate_weathered": (512, 0, 256, 256),
    "roof_eave_soffit": (768, 0, 256, 256),
    "roof_ridge_rustic": (1024, 0, 512, 128),
    "roof_rough_planks": (1024, 128, 512, 128),
    "timber_walnut_aged": (1536, 0, 256, 256),
    "timber_cedar_rustic": (1792, 0, 256, 256),
    # Row 1 (y=256..512): weathered village walls, awning, windows, doors, lantern, woodpile, cart/soil
    "wall_timber_weathered": (0, 256, 512, 256),
    "awning_bamboo_thatch": (512, 256, 256, 256),
    "window_bars_lit": (768, 256, 128, 128),
    "window_clerestory_lit": (896, 256, 128, 128),
    "door_lodge_rustic": (768, 384, 128, 128),
    "door_cottage_wood": (896, 384, 128, 128),
    "wall_timber_plaster_trim": (1024, 256, 256, 128),
    "lantern_paper_warm": (1024, 384, 128, 128),
    "woodpile_log_ends": (1152, 384, 128, 128),
    "wood_planks_bridge": (1280, 256, 512, 256),
    "terracotta_and_cloth": (1792, 256, 256, 256),
    # Row 2 & 3 (y=512..1024): organic limestone cliffs, mossy brook rocks, soil, barks, bamboo culms
    "cliff_limestone_organic": (0, 512, 512, 256),
    "cliff_moss_crown": (512, 512, 512, 256),
    "bark_pine": (1024, 512, 256, 256),
    "bark_apple": (1280, 512, 256, 256),
    "bamboo_culm": (1536, 512, 256, 256),
    "wood_fence_rail": (1792, 512, 256, 256),
    "stream_rock_mossy": (0, 768, 512, 256),
    "stone_foundation_rustic": (512, 768, 512, 256),
    "soil_tilled_garden": (1024, 768, 256, 256),
    "carrot_orange_skin": (1280, 768, 256, 256),
    "mossy_log_bark": (1536, 768, 256, 256),
    "porch_wood_deck": (1792, 768, 256, 256),
    # Rows 4..7 (y=1024..2048): painterly dark-emerald -> sunlit-jade alpha-cutout pixel foliage
    "foliage_pine_cluster_a": (0, 1024, 512, 512),
    "foliage_pine_cluster_b": (512, 1024, 512, 512),
    "foliage_bamboo_spray_a": (1024, 1024, 512, 512),
    "foliage_bamboo_spray_b": (1536, 1024, 512, 512),
    "foliage_apple_canopy_a": (0, 1536, 512, 512),
    "foliage_apple_canopy_b": (512, 1536, 512, 512),
    "foliage_carrot_tops": (1024, 1536, 512, 512),
    "foliage_lantern_tassel": (1536, 1536, 512, 512),
}


def _hash2d(ix: np.ndarray, iy: np.ndarray, seed: int = 0) -> np.ndarray:
    n = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = n ^ (n >> 16)
    return (n & 0xFFFFFF).astype(np.float32) / float(0x1000000)


def _smooth_tile_noise(w: int, h: int, cell: int, seed: int) -> np.ndarray:
    gw = max(1, w // cell)
    gh = max(1, h // cell)
    xs = np.arange(w, dtype=np.float32) / float(cell)
    ys = np.arange(h, dtype=np.float32) / float(cell)
    x0 = np.floor(xs).astype(np.int64) % gw
    y0 = np.floor(ys).astype(np.int64) % gh
    x1 = (x0 + 1) % gw
    y1 = (y0 + 1) % gh
    fx = (xs - np.floor(xs))[None, :]
    fy = (ys - np.floor(ys))[:, None]
    fx = fx * fx * (3.0 - 2.0 * fx)
    fy = fy * fy * (3.0 - 2.0 * fy)
    X0, Y0 = np.meshgrid(x0, y0)
    X1, Y1 = np.meshgrid(x1, y1)
    v00 = _hash2d(X0, Y0, seed)
    v10 = _hash2d(X1, Y0, seed)
    v01 = _hash2d(X0, Y1, seed)
    v11 = _hash2d(X1, Y1, seed)
    return (v00 * (1.0 - fx) + v10 * fx) * (1.0 - fy) + (v01 * (1.0 - fx) + v11 * fx) * fy


def _fbm_tile(w: int, h: int, seed: int) -> np.ndarray:
    return (
        0.50 * _smooth_tile_noise(w, h, 32, seed)
        + 0.30 * _smooth_tile_noise(w, h, 16, seed + 17)
        + 0.20 * _smooth_tile_noise(w, h, 8, seed + 37)
    )


def _bayer4(h: int, w: int) -> np.ndarray:
    b = (
        np.array(
            [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]],
            dtype=np.float32,
        )
        / 16.0
        - 0.5
    )
    return np.tile(b, (h // 4 + 1, w // 4 + 1))[:h, :w]


def _palette_pick(ramp: np.ndarray, t: np.ndarray) -> np.ndarray:
    n = len(ramp)
    idx = np.clip(np.floor(t * n).astype(np.int32), 0, n - 1)
    return ramp[idx]


def _apply_contact_ao(
    rgb: np.ndarray,
    ao_px: int,
    min_mult: float = 0.54,
    seed: int = 777,
    warm_soil_tint: bool = True,
) -> np.ndarray:
    """Bake natural ground-contact ambient occlusion into the bottom `ao_px` rows of a tile."""
    h, w = rgb.shape[:2]
    if ao_px <= 0:
        return rgb
    yy = np.arange(h, dtype=np.float32)[:, None]
    dist_from_bot = (h - 1.0) - yy
    # Organic noise wobble so contact AO breathes naturally rather than a ruler stripe
    wob = (_smooth_tile_noise(w, h, 16, seed) - 0.5) * (ao_px * 0.28)
    t = np.clip((dist_from_bot + wob) / float(ao_px), 0.0, 1.0)
    # Smooth ease-out curve: heaviest darkening right at ground seam y=h-1
    t_smooth = t * t * (3.0 - 2.0 * t)
    mult = min_mult + (1.0 - min_mult) * t_smooth
    out = rgb.astype(np.float32) * mult[:, :, None]
    if warm_soil_tint:
        # Slight warm dark-earth bounce tint right at the ground contact seam
        soil_mix = (1.0 - t_smooth) * 0.16
        soil_col = np.array([58.0, 48.0, 34.0], dtype=np.float32)
        out = out * (1.0 - soil_mix[:, :, None]) + soil_col[None, None, :] * soil_mix[:, :, None]
    return np.clip(out, 0, 255).astype(np.uint8)


# ---------------------------------------------------------------------------
# Architectural & Nature Tile Painters (100% Original Painterly Pixel Art)
# ---------------------------------------------------------------------------
def _paint_mossy_slate_roof(w: int, h: int, autumn_leaves: bool = True) -> Tuple[np.ndarray, np.ndarray]:
    """Weathered rustic sage-slate barrel roof tiles dusted with organic golden-amber autumn leaves."""
    yy, xx = np.mgrid[0:h, 0:w]
    col_w = 8
    row_h = 10
    col_id = xx // col_w
    row_id = yy // row_h
    u = (xx % col_w).astype(np.float32) / float(col_w)
    v = (yy % row_h).astype(np.float32) / float(row_h)

    arch = np.sin(u * math.pi)
    step = 1.0 - 0.34 * v
    tj = (_hash2d(col_id, row_id, 101 if autumn_leaves else 109) - 0.5) * 0.26
    weather = _fbm_tile(w, h, 115)

    height = 0.26 + 0.54 * arch * step + tj * 0.10
    trough = (xx % col_w) == 0
    lip_sh = (yy % row_h) == 0
    lip_hi = (yy % row_h) == (row_h - 1)
    height = np.where(trough, 0.08, height)
    height = np.where(lip_sh, np.minimum(height, 0.14), height)
    height = np.where(lip_hi, np.minimum(1.0, height + 0.14), height)

    # Authentic hut_north / hut_west weathered sage-slate palette (cool grey-teal slate + moss patina)
    ramp = np.array(
        [
            [42, 50, 52],
            [58, 70, 72],
            [74, 89, 90],
            [92, 108, 107],
            [112, 128, 124],
            [134, 148, 142],
        ],
        dtype=np.uint8,
    )
    shade = np.clip(0.18 + 0.56 * arch * (1.0 - 0.20 * v) + 0.16 * (weather - 0.5) + tj + _bayer4(h, w) * 0.06, 0.0, 0.999)
    rgb = _palette_pick(ramp, shade)
    rgb[trough] = ramp[0]
    rgb[lip_sh] = ramp[0]
    rgb[lip_hi & ((xx % col_w) >= 2) & ((xx % col_w) <= 5)] = ramp[-1]

    # Soft weathered olive-moss creeping between older tile joints
    moss_n = _fbm_tile(w, h, 127)
    moss_mask = (moss_n > 0.64) & (trough | lip_sh | (moss_n > 0.72))
    moss_ramp = np.array([[64, 84, 42], [86, 108, 52], [108, 128, 62]], dtype=np.uint8)
    rgb[moss_mask] = _palette_pick(moss_ramp, np.clip((moss_n[moss_mask] - 0.60) * 3.0, 0.0, 0.999))

    # Rich organic drifts of golden-amber & ochre fallen autumn leaves (signature look of hut_north & hut_west!)
    if autumn_leaves:
        rng = np.random.default_rng(142)
        leaf_ramp = np.array(
            [
                [146, 92, 28],
                [184, 128, 38],
                [214, 162, 52],
                [238, 196, 76],
            ],
            dtype=np.uint8,
        )
        drift_field = _fbm_tile(w, h, 149)
        for _ in range(340):
            lx = int(rng.integers(0, w))
            ly = int(rng.integers(0, h))
            if drift_field[ly, lx] < 0.42:
                continue
            # Paint lush organic 4-9 leaf autumn drifts clearly visible at 28.5m telephoto camera!
            for _k in range(int(rng.integers(4, 10))):
                ox = (lx + int(rng.integers(-12, 13))) % w
                oy = (ly + int(rng.integers(-10, 11))) % h
                lw = int(rng.integers(3, 6))
                lh = int(rng.integers(2, 5))
                col = leaf_ramp[int(rng.integers(0, len(leaf_ramp)))]
                for dy in range(lh):
                    for dx in range(lw):
                        py = (oy + dy) % h
                        px = (ox + dx) % w
                        rgb[py, px] = col
                        height[py, px] = max(height[py, px], 0.88)
                rgb[(oy + lh) % h, ox] = ramp[0]

    return rgb, np.clip(height, 0.0, 1.0)


def _paint_roof_eave_soffit(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    """Shaded dark rustic rafters & weathered slate underside + scalloped eave edge."""
    yy, xx = np.mgrid[0:h, 0:w]
    rgb = np.full((h, w, 3), [40, 32, 26], dtype=np.uint8)
    height = np.full((h, w), 0.25, dtype=np.float32)

    rx = xx % 16
    rafter = (rx >= 3) & (rx <= 9)
    rgb[rafter] = [78, 56, 38]
    rgb[(rx == 4) | (rx == 5)] = [98, 74, 50]
    rgb[rx == 9] = [50, 36, 24]
    height[rafter] = 0.70

    py = yy % 64
    purlin = (py >= 52) & (py <= 61)
    rgb[purlin] = [66, 48, 32]
    height[purlin] = 0.80

    # Bottom 28px scalloped mossy slate drip lip
    band = yy >= (h - 28)
    rgb[band] = [56, 66, 68]
    height[band] = 0.48
    cx = (xx % 16) - 7.5
    cy = (yy - (h - 14)).astype(np.float32)
    dist = np.sqrt(cx * cx + cy * cy)
    rgb[band & (dist <= 5.5)] = [88, 102, 100]
    rgb[band & (dist > 4.0) & (dist <= 5.5)] = [118, 132, 126]
    height[band & (dist <= 5.5)] = 0.85
    return rgb, height


def _paint_roof_ridge_rustic(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    """Rustic stacked weathered stone-slate ridge beam & aged gable fascia trim."""
    yy, xx = np.mgrid[0:h, 0:w]
    n = _fbm_tile(w, h, 211)
    rgb = np.full((h, w, 3), [78, 88, 88], dtype=np.uint8)
    height = np.full((h, w), 0.55, dtype=np.float32)

    # Top mossy coping crest
    rgb[yy < 22] = [108, 118, 114]
    rgb[yy < 8] = [132, 142, 136]
    rgb[yy == 22] = [44, 50, 52]
    height[yy < 22] = 0.88

    # Stacked horizontal slate tile courses along ridge body
    row = (yy // 12)
    ry = yy % 12
    mid = (yy >= 24) & (yy < 84)
    col_off = (row % 2) * 10
    sx = (xx + col_off) % 20
    rgb[mid] = [68, 78, 80]
    rgb[mid & (ry <= 2)] = [98, 110, 108]
    rgb[mid & ((ry == 11) | (sx == 0))] = [42, 48, 50]
    height[mid] = 0.72
    height[mid & ((ry == 11) | (sx == 0))] = 0.25

    # Bottom 44px: weathered dark walnut gable bargeboard wood trim
    bot = yy >= 84
    wood_ramp = np.array([[50, 38, 28], [68, 52, 38], [88, 68, 48], [108, 86, 62]], dtype=np.uint8)
    rgb[bot] = _palette_pick(wood_ramp, np.clip(0.30 + 0.50 * n[bot], 0.0, 0.999))
    rgb[(yy == 84) | (yy == 126)] = [38, 28, 20]
    height[bot] = 0.78
    return rgb, height


def _paint_timber(w: int, h: int, variant: str = "cedar", plank_w: int = 16) -> Tuple[np.ndarray, np.ndarray]:
    """Painterly weathered village timber (aged walnut, rustic cedar, rough plank roof, or weathered wall)."""
    yy, xx = np.mgrid[0:h, 0:w]
    plank_id = xx // plank_w
    px = xx % plank_w

    wave = (np.sin(yy * 0.07 + plank_id * 2.1) * 1.6).astype(np.int32)
    gx = (xx + wave) % w
    grain = _fbm_tile(w, h, 301 + hash(variant) % 97)
    fine = _hash2d(gx // 2, yy // 5, 311 + hash(variant) % 89)
    pj = (_hash2d(plank_id, np.zeros_like(plank_id), 323) - 0.5) * 0.24

    if variant == "walnut":
        ramp = np.array([[36, 26, 19], [50, 37, 27], [66, 49, 35], [84, 64, 46], [102, 79, 57]], dtype=np.uint8)
    elif variant == "cedar":
        ramp = np.array([[70, 50, 31], [92, 67, 42], [116, 86, 55], [138, 105, 69], [158, 124, 83]], dtype=np.uint8)
    elif variant == "weathered_wall":
        # Rich aged mountain timber harmonized with WS WhiteTemp 8000K + ColorGain 1.20
        ramp = np.array([[52, 41, 30], [72, 58, 42], [94, 77, 56], [116, 97, 71], [136, 116, 86]], dtype=np.uint8)
    else:  # rough_planks (shed_sw_woodpile roof)
        ramp = np.array([[56, 44, 32], [78, 63, 46], [102, 84, 62], [124, 103, 77], [144, 122, 92]], dtype=np.uint8)

    t = np.clip(0.28 + 0.36 * grain + 0.22 * fine + pj + _bayer4(h, w) * 0.06, 0.0, 0.999)
    rgb = _palette_pick(ramp, t)
    height = np.clip(0.48 + 0.24 * grain + 0.10 * fine, 0.0, 1.0)

    seam = px == 0
    bevel = px == 1
    rgb[seam] = ramp[0]
    rgb[bevel] = ramp[-1]
    height[seam] = 0.12
    height[bevel] = 0.80

    # Organic weathered lichen/moss patina near bottom of weathered timber walls & rough planks
    if variant in ("weathered_wall", "rough_planks"):
        moss_n = _fbm_tile(w, h, 349)
        bot_bias = np.clip((yy.astype(np.float32) / float(h) - 0.52) * 1.4, 0.0, 1.0)
        moss_mask = (moss_n + bot_bias * 0.38) > 0.84
        rgb[moss_mask] = np.array([86, 104, 50], dtype=np.uint8)
        if variant == "weathered_wall":
            # Horizontal waist rail + top header beam + vertical framing posts every 64px (2m)
            fx = xx % 64
            frame = (yy < 10) | (yy >= h - 14) | ((yy >= h - 66) & (yy < h - 58)) | (fx < 5) | (fx >= 59)
            rgb[frame] = np.array([76, 57, 40], dtype=np.uint8)
            rgb[frame & ((fx == 1) | (yy == 1))] = np.array([106, 82, 58], dtype=np.uint8)
            rgb[frame & ((fx == 4) | (yy == 9))] = np.array([44, 32, 22], dtype=np.uint8)
            height[frame] = 0.86

    return rgb, height


def _paint_bamboo_thatch_awning(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    """Rustic woven reed/bamboo porch canopy with bamboo rib poles & autumn leaves (hut_north.png!)."""
    yy, xx = np.mgrid[0:h, 0:w]
    n = _fbm_tile(w, h, 401)
    # Fine woven horizontal/vertical reed basket texture
    weave = (((xx // 3) + (yy // 3)) % 2).astype(np.float32) * 0.14
    ramp = np.array(
        [
            [92, 74, 46],
            [118, 98, 62],
            [144, 122, 78],
            [168, 146, 96],
            [188, 166, 114],
        ],
        dtype=np.uint8,
    )
    t = np.clip(0.32 + 0.42 * n + weave + _bayer4(h, w) * 0.06, 0.0, 0.999)
    rgb = _palette_pick(ramp, t)
    height = np.clip(0.45 + 0.20 * n + weave, 0.0, 1.0)

    # 3 rustic wooden/bamboo framing ribs running down the awning slope + top/bottom tie poles
    pole = (
        (xx < 12) | (xx >= w - 12) | ((xx >= w // 2 - 5) & (xx <= w // 2 + 5))
        | (yy < 12) | ((yy >= h - 36) & (yy < h - 26))
    )
    rgb[pole] = [104, 78, 48]
    rgb[pole & ((xx % 12 == 2) | (yy % 12 == 2))] = [136, 106, 68]
    height[pole] = 0.88

    # Frayed thatch fringe along bottom 26px
    fringe = yy >= (h - 26)
    stalk_sh = fringe & ((xx % 4) == 0)
    rgb[fringe] = [122, 100, 62]
    rgb[stalk_sh] = [68, 54, 34]
    height[fringe] = 0.62
    height[stalk_sh] = 0.25

    # Scattered golden autumn leaves resting on top of the awning
    rng = np.random.default_rng(419)
    for _ in range(42):
        lx, ly = int(rng.integers(14, w - 14)), int(rng.integers(14, h - 38))
        col = [214, 162, 56] if rng.random() > 0.4 else [176, 120, 38]
        rgb[ly : ly + 3, lx : lx + 4] = col
        height[ly : ly + 3, lx : lx + 4] = 0.90
    return rgb, height


def _paint_window_bars(w: int, h: int, clerestory: bool = False) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Rustic wooden vertical-bar window (hut_north/hut_west) or small clerestory lattice — warm amber emissive."""
    yy, xx = np.mgrid[0:h, 0:w]
    cx = (xx - w * 0.5) / (w * 0.5)
    cy = (yy - h * 0.5) / (h * 0.5)
    rad = np.sqrt(cx * cx + cy * cy)
    n = _smooth_tile_noise(w, h, 8, 501 if not clerestory else 509)
    glow = np.clip(0.95 - 0.42 * rad + (n - 0.5) * 0.14, 0.0, 0.999)

    amber_ramp = np.array(
        [
            [174, 112, 42],
            [208, 146, 62],
            [234, 180, 86],
            [248, 210, 122],
            [255, 232, 164],
        ],
        dtype=np.uint8,
    )
    rgb = _palette_pick(amber_ramp, glow)
    emissive = np.stack(
        [
            rgb[:, :, 0].astype(np.float32) * 1.0,
            rgb[:, :, 1].astype(np.float32) * 0.86,
            rgb[:, :, 2].astype(np.float32) * 0.48,
        ],
        axis=-1,
    ).clip(0, 255).astype(np.uint8)
    height = np.full((h, w), 0.25, dtype=np.float32)

    frame = (xx < 10) | (xx >= w - 10) | (yy < 10) | (yy >= h - 10)
    if not clerestory:
        # Authentic vertical timber bars matching hut_north.png & hut_west.png!
        bars = ((xx % 14) >= 4) & ((xx % 14) <= 7)
        cross = (yy >= h // 2 - 2) & (yy <= h // 2 + 2)
        mullion = bars | cross
    else:
        # Upper clerestory rustic square wood lattice matching hut_north.png upper floor!
        mullion = (((xx % 18) <= 3) | ((yy % 22) <= 3))

    wood = frame | mullion
    walnut, _ = _paint_timber(w, h, variant="walnut", plank_w=8)
    rgb[wood] = walnut[wood]
    rgb[frame & ((xx == 9) | (xx == w - 10) | (yy == 9) | (yy == h - 10))] = [116, 88, 60]
    height[mullion] = 0.76
    height[frame] = 0.92
    emissive[wood] = 0
    return rgb, height, emissive


def _paint_rustic_door(w: int, h: int, with_couplets: bool = True) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Weathered rustic mountain-lodge double wooden doors with crimson duilian couplets & lit transom."""
    yy, xx = np.mgrid[0:h, 0:w]
    emissive = np.zeros((h, w, 3), dtype=np.uint8)
    wood_rgb, _ = _paint_timber(w, h, variant="weathered_wall", plank_w=10)
    walnut_rgb, _ = _paint_timber(w, h, variant="walnut", plank_w=8)

    rgb = wood_rgb.copy()
    height = np.full((h, w), 0.56, dtype=np.float32)

    # Upper glowing transom lattice
    transom = (yy >= 10) & (yy < 30) & (xx >= 16) & (xx < w - 16)
    tr_bar = transom & (((xx % 14) <= 2) | (yy == 19) | (yy == 20))
    tr_lit = transom & (~tr_bar)
    rgb[tr_lit] = [244, 196, 96]
    emissive[tr_lit] = [248, 182, 70]
    height[tr_lit] = 0.26
    rgb[tr_bar] = walnut_rgb[tr_bar]
    height[tr_bar] = 0.78

    # Heavy weathered door jambs, lintel, center split, horizontal timber braces
    frame = (
        (xx < 14) | (xx >= w - 14) | (yy < 10) | (yy >= h - 7)
        | ((yy >= 30) & (yy < 36))
        | ((xx >= w // 2 - 2) & (xx < w // 2 + 2) & (yy >= 30))
        | ((yy >= 78) & (yy < 84) & (xx >= 14) & (xx < w - 14))
    )
    rgb[frame] = walnut_rgb[frame]
    height[frame] = 0.88
    emissive[frame] = 0

    # Iron ring door handles
    for kx in (52, 76):
        kd = np.sqrt((xx - kx) ** 2 + (yy - 72) ** 2)
        ring = (kd >= 2.8) & (kd <= 4.8)
        rgb[ring] = [52, 50, 48]
        height[ring] = 0.95

    # Signature bright crimson vertical village couplets (duilian) flanking hut_north entry!
    if with_couplets:
        couplet = ((xx >= 3) & (xx <= 10) | (xx >= w - 11) & (xx <= w - 4)) & (yy >= 36) & (yy <= 106)
        rgb[couplet] = [196, 42, 30]
        # Tiny ink calligraphy strokes on red paper
        ink = couplet & ((yy % 10) >= 3) & ((yy % 10) <= 7) & ((xx % 3) == 1)
        rgb[ink] = [44, 20, 16]
        height[couplet] = 0.94
        # Small top horizontal red banner (hengpi) above door
        banner = (xx >= 42) & (xx <= 86) & (yy >= 3) & (yy <= 9)
        rgb[banner] = [196, 42, 30]
        height[banner] = 0.94

    return rgb, height, emissive


def _paint_lantern_paper_warm(w: int, h: int) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Warm oiled-paper / amber village lantern glow (for slim rustic village_lamp_post_3d)."""
    yy, xx = np.mgrid[0:h, 0:w]
    cx = (xx - w * 0.5) / (w * 0.5)
    cy = (yy - h * 0.5) / (h * 0.5)
    core = np.clip(1.0 - np.sqrt(cx * cx * 0.65 + cy * cy * 0.80), 0.0, 0.999)

    ramp = np.array(
        [
            [168, 86, 30],
            [212, 130, 46],
            [240, 174, 74],
            [252, 212, 118],
            [255, 240, 176],
        ],
        dtype=np.uint8,
    )
    rgb = _palette_pick(ramp, core)
    emissive = np.stack(
        [
            rgb[:, :, 0].astype(np.float32) * 1.05,
            rgb[:, :, 1].astype(np.float32) * 0.94,
            rgb[:, :, 2].astype(np.float32) * 0.65,
        ],
        axis=-1,
    ).clip(0, 255).astype(np.uint8)
    height = np.full((h, w), 0.55, dtype=np.float32)

    rib = (yy % 20) == 0
    rgb[rib] = (rgb[rib].astype(np.float32) * 0.74).astype(np.uint8)
    emissive[rib] = (emissive[rib].astype(np.float32) * 0.60).astype(np.uint8)

    wood = (yy < 14) | (yy >= h - 14) | (xx < 7) | (xx >= w - 7)
    rgb[wood] = [56, 38, 26]
    height[wood] = 0.90
    emissive[wood] = 0
    return rgb, height, emissive


def _paint_woodpile_ends(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    yy, xx = np.mgrid[0:h, 0:w]
    rgb = np.full((h, w, 3), [34, 24, 16], dtype=np.uint8)
    height = np.full((h, w), 0.14, dtype=np.float32)
    for row in range(6):
        cy = 11 + row * 21
        ox = 12 + (row % 2) * 11
        for col in range(6):
            cx = ox + col * 22
            rad = 9.5 + ((row * 7 + col * 13) % 3) * 0.6
            dx, dy = xx - cx, yy - cy
            d = np.sqrt(dx * dx + dy * dy)
            inside = d <= rad
            bark = inside & (d > rad - 2.4)
            heart = inside & (d <= rad - 2.4)
            ring = heart & ((d.astype(np.int32) % 3) == 0)
            rgb[bark] = [80, 62, 42]
            rgb[heart] = [196, 166, 122] if ((row + col) % 2 == 0) else [178, 148, 106]
            rgb[ring] = [148, 120, 82]
            height[inside] = np.maximum(height[inside], 0.85 - 0.15 * (d[inside] / rad))
    return rgb, height


def _paint_terracotta_and_cloth(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    """Split tile: left half glazed brown earthenware wine jar w/ rope & red seal; right half red/sage cloth."""
    yy, xx = np.mgrid[0:h, 0:w]
    n = _fbm_tile(w, h, 577)
    rgb = np.zeros((h, w, 3), dtype=np.uint8)
    height = np.full((h, w), 0.55, dtype=np.float32)

    # Left half (x=0..128): glazed brown earthenware wine jar with woven rope straps & crimson seal cap
    left = xx < 128
    jar_ramp = np.array([[66, 44, 32], [92, 62, 44], [118, 82, 58], [142, 102, 74]], dtype=np.uint8)
    rgb[left] = _palette_pick(jar_ramp, np.clip(0.35 + 0.45 * n[left], 0.0, 0.999))
    # Top 36px crimson cloth jar seal + hemp rope binding bands
    rgb[left & (yy < 36)] = [184, 44, 34]
    rope = left & (((yy >= 36) & (yy < 46)) | ((yy >= 120) & (yy < 130)) | ((xx % 32) <= 3))
    rgb[rope] = [156, 132, 92]
    height[rope] = 0.88

    # Right half (x=128..256): top half vermilion red cloth, bottom half sage-green cloth (for drying rack!)
    right_top = (xx >= 128) & (yy < 128)
    right_bot = (xx >= 128) & (yy >= 128)
    fold = 0.5 + 0.5 * np.sin(xx * 0.25)
    red_ramp = np.array([[138, 34, 26], [176, 48, 34], [210, 68, 46], [232, 92, 64]], dtype=np.uint8)
    sage_ramp = np.array([[64, 88, 52], [86, 114, 68], [110, 140, 86], [134, 162, 106]], dtype=np.uint8)
    rgb[right_top] = _palette_pick(red_ramp, np.clip(0.25 + 0.55 * fold[right_top], 0.0, 0.999))
    rgb[right_bot] = _palette_pick(sage_ramp, np.clip(0.25 + 0.55 * fold[right_bot], 0.0, 0.999))
    height[xx >= 128] = 0.45 + 0.30 * fold[xx >= 128]
    return rgb, height


def _paint_cliff_limestone_organic(w: int, h: int, stream_rock: bool = False) -> Tuple[np.ndarray, np.ndarray]:
    """Authentic pale-grey weathered limestone rock matching cliff_25.png:
    organic craggy facets, warm ochre/clay earth seams, and soft dappled sage moss (NO bricks, NO neon!).
    """
    yy, xx = np.mgrid[0:h, 0:w]
    n1 = _smooth_tile_noise(w, h, 40 if not stream_rock else 28, 601 if not stream_rock else 621)
    n2 = _smooth_tile_noise(w, h, 18, 602 if not stream_rock else 622)
    n3 = _smooth_tile_noise(w, h, 8, 603 if not stream_rock else 623)
    moss_n = _fbm_tile(w, h, 607 if not stream_rock else 627)
    clay_n = _fbm_tile(w, h, 613)

    # Organic irregular oblique geological fractures (no regular grid!)
    wx = xx + (n1 * 38.0 + n2 * 14.0).astype(np.int32)
    wy = yy + (n2 * 34.0 + n1 * 18.0).astype(np.int32)
    facet_val = _hash2d(wx // 44, wy // 38, 619)
    cr_a = np.abs((wx % 44) - 22) <= 1
    cr_b = np.abs((wy % 38) - 19) <= 1
    crack = (cr_a | cr_b) & (n3 > 0.32)

    # Weathered warm-neutral mountain limestone calibrated for WS ColorGain 1.20 (zero white blowout!)
    rock_ramp = np.array(
        [
            [52, 54, 54],
            [74, 76, 74],
            [94, 96, 92],
            [114, 115, 109],
            [134, 134, 126],
            [152, 151, 141],
        ],
        dtype=np.uint8,
    )
    t = np.clip(0.22 + 0.36 * facet_val + 0.24 * n1 + 0.16 * n2 + _bayer4(h, w) * 0.06, 0.0, 0.999)
    rgb = _palette_pick(rock_ramp, t)
    height = np.clip(0.42 + 0.32 * facet_val + 0.18 * n2 + 0.08 * n3, 0.0, 1.0)

    # Warm umber/ochre clay-earth streaks (key warmth echoing WS M_Ground_Inst #a49263)
    clay_ramp = np.array([[86, 70, 52], [108, 90, 66], [130, 110, 82]], dtype=np.uint8)
    clay_mask = (clay_n > 0.58) & (~crack)
    rgb[clay_mask] = _palette_pick(clay_ramp, np.clip((clay_n[clay_mask] - 0.54) * 2.6, 0.0, 0.999))

    # Crisp dark fracture shadows
    rgb[crack] = rock_ramp[0]
    height[crack] = 0.12

    # Soft dappled warm pine-moss pockets organically nestled in ledges (harmonized with ground_grass!)
    moss_ramp = np.array([[52, 74, 32], [68, 94, 38], [86, 114, 46]], dtype=np.uint8)
    top_bias = np.clip(1.0 - (yy.astype(np.float32) / float(h)) * 1.45, 0.0, 1.0)
    moss_score = moss_n + (0.20 * top_bias if not stream_rock else 0.16 * top_bias)
    moss_mask = moss_score > 0.68
    rgb[moss_mask] = _palette_pick(moss_ramp, np.clip((moss_score[moss_mask] - 0.64) * 3.0, 0.0, 0.999))
    height[moss_mask] = np.maximum(height[moss_mask], 0.72)

    if stream_rock:
        # Wet darkened waterline + deep ground contact AO along lower 38% of brook boulders
        rgb = _apply_contact_ao(rgb, ao_px=int(h * 0.42), min_mult=0.52, seed=641)
    else:
        # Subtle cliff base contact AO grounding ridges into hillside turf
        rgb = _apply_contact_ao(rgb, ao_px=44, min_mult=0.58, seed=643)

    return rgb, np.clip(height, 0.0, 1.0)


def _paint_cliff_moss_crown(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    """Soft dappled mossy rock & warm pine-moss crown harmonized directly with WS ground_grass."""
    rock_rgb, rock_h = _paint_cliff_limestone_organic(w, h, stream_rock=False)
    n1 = _fbm_tile(w, h, 651)
    n2 = _smooth_tile_noise(w, h, 8, 653)
    blade = _hash2d(np.arange(w)[None, :] // 2, np.arange(h)[:, None] // 2, 659)

    # Exact harmony with deepened WS ground_grass (#3f5d2a .. #5a7736)
    moss_ramp = np.array(
        [
            [44, 66, 28],
            [56, 82, 34],
            [68, 98, 40],
            [84, 114, 48],
            [102, 132, 58],
        ],
        dtype=np.uint8,
    )
    grass_rgb = _palette_pick(moss_ramp, np.clip(0.24 + 0.44 * n1 + 0.22 * n2 + (blade - 0.5) * 0.16, 0.0, 0.999))
    show_rock = n1 < 0.34
    rgb = np.where(show_rock[:, :, None], rock_rgb, grass_rgb)
    height = np.where(show_rock, rock_h, np.clip(0.55 + 0.30 * n2, 0.0, 1.0))
    return rgb, height


def _paint_rustic_foundation_stone(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    """Rough-fitted warm earthy weathered village fieldstone plinth with baked ground-contact AO."""
    yy, xx = np.mgrid[0:h, 0:w]
    row_h = 20
    col_w = 32
    row_id = yy // row_h
    ry = yy % row_h
    sx = (xx + (row_id % 2) * 16) % w
    col_id = sx // col_w
    rx = sx % col_w
    n = _fbm_tile(w, h, 701)
    rnd = _hash2d(col_id, row_id, 709)
    wob = ((_hash2d(sx // 4, yy // 4, 713) - 0.5) * 3.0).astype(np.int32)
    mortar = (rx + wob <= 1) | (rx + wob >= col_w - 1) | (ry <= 1) | (ry >= row_h - 1)

    # Warm ochre-taupe fieldstone harmonized with WS ground_flagstone (#6f654f .. #8f8266)
    ramp = np.array([[46, 42, 34], [76, 70, 56], [98, 90, 72], [120, 110, 88], [140, 129, 104]], dtype=np.uint8)
    rgb = _palette_pick(ramp, np.clip(0.24 + 0.42 * rnd + 0.24 * n, 0.0, 0.999))
    height = np.clip(0.58 + 0.22 * rnd + 0.12 * n, 0.0, 1.0)
    rgb[mortar] = ramp[0]
    height[mortar] = 0.12
    moss = (n > 0.64) & (mortar | (ry <= 4))
    rgb[moss] = [62, 84, 36]
    # Heavy ground-contact AO on bottom 0..0.45m (~36px) so house plinths sit firmly on courtyard stones!
    rgb = _apply_contact_ao(rgb, ao_px=40, min_mult=0.50, seed=719)
    return rgb, height


def _paint_soil_tilled(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    """Rich dark furrowed vegetable-garden loam soil with subtle pebbles."""
    yy, xx = np.mgrid[0:h, 0:w]
    n = _fbm_tile(w, h, 731)
    furrow = 0.5 + 0.5 * np.sin((yy / 16.0) * math.tau)
    fine = _hash2d(xx // 2, yy // 2, 733)
    ramp = np.array([[42, 30, 20], [58, 42, 28], [76, 56, 38], [94, 70, 48], [112, 86, 60]], dtype=np.uint8)
    t = np.clip(0.20 + 0.36 * furrow + 0.28 * n + (fine - 0.5) * 0.20, 0.0, 0.999)
    rgb = _palette_pick(ramp, t)
    height = np.clip(0.30 + 0.45 * furrow + 0.15 * n, 0.0, 1.0)
    return rgb, height


def _paint_carrot_orange(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    """Vibrant crisp pixel carrot root skin with horizontal ring grooves."""
    yy, xx = np.mgrid[0:h, 0:w]
    n = _fbm_tile(w, h, 751)
    ring = (yy % 12) == 0
    ramp = np.array([[162, 54, 18], [198, 76, 22], [228, 102, 32], [246, 134, 52]], dtype=np.uint8)
    rgb = _palette_pick(ramp, np.clip(0.32 + 0.46 * n + _bayer4(h, w) * 0.06, 0.0, 0.999))
    height = np.clip(0.62 + 0.20 * n, 0.0, 1.0)
    rgb[ring] = ramp[0]
    height[ring] = 0.28
    return rgb, height


def _paint_bark(w: int, h: int, kind: str = "pine") -> Tuple[np.ndarray, np.ndarray]:
    yy, xx = np.mgrid[0:h, 0:w]
    n1 = _smooth_tile_noise(w, h, 16, 801 + hash(kind) % 71)
    n2 = _smooth_tile_noise(w, h, 8, 809 + hash(kind) % 53)
    fissure = np.abs(((xx + (n1 * 12.0).astype(np.int32)) % 14) - 7) <= 1
    if kind == "pine":
        ramp = np.array([[42, 28, 20], [64, 44, 30], [88, 60, 42], [112, 78, 54], [134, 96, 68]], dtype=np.uint8)
    elif kind == "mossy_log":
        ramp = np.array([[64, 54, 42], [92, 80, 62], [118, 106, 84], [146, 134, 110]], dtype=np.uint8)
    else:
        ramp = np.array([[52, 44, 36], [74, 62, 52], [96, 82, 68], [118, 102, 86]], dtype=np.uint8)
    rgb = _palette_pick(ramp, np.clip(0.24 + 0.44 * n1 + 0.28 * n2, 0.0, 0.999))
    height = np.clip(0.54 + 0.30 * n2, 0.0, 1.0)
    rgb[fissure] = ramp[0]
    height[fissure] = 0.14
    if kind == "mossy_log":
        moss = _fbm_tile(w, h, 839) > 0.56
        rgb[moss] = [104, 118, 52]
    return rgb, height


def _paint_bamboo_culm(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    yy, xx = np.mgrid[0:h, 0:w]
    ny = yy % 24
    vert = 0.5 + 0.5 * np.sin((xx / 16.0) * math.pi)
    n = _smooth_tile_noise(w, h, 8, 853)
    ramp = np.array([[42, 68, 26], [62, 96, 36], [84, 124, 46], [110, 150, 60], [140, 174, 78]], dtype=np.uint8)
    rgb = _palette_pick(ramp, np.clip(0.24 + 0.56 * vert + (n - 0.5) * 0.16, 0.0, 0.999))
    height = np.clip(0.45 + 0.30 * vert, 0.0, 1.0)
    rgb[(ny == 0) | (ny == 1)] = [196, 204, 132]
    rgb[ny == 2] = [34, 54, 20]
    height[(ny == 0) | (ny == 1)] = 0.92
    height[ny == 2] = 0.20
    return rgb, height


# ---------------------------------------------------------------------------
# Rich Painterly Dark-Emerald -> Sunlit-Jade Alpha-Cutout Pixel Foliage
# ---------------------------------------------------------------------------
def _outline_foliage(rgb: np.ndarray, alpha: np.ndarray, col: np.ndarray) -> None:
    padded = np.pad(alpha > 0, 1, mode="constant", constant_values=False)
    eroded = padded[1:-1, 1:-1] & padded[:-2, 1:-1] & padded[2:, 1:-1] & padded[1:-1, :-2] & padded[1:-1, 2:]
    rgb[(alpha > 0) & (~eroded)] = col


def _paint_foliage_pine(size: int, variant: int = 0) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Deep painterly evergreen pine clusters (rich dark-emerald shadow -> sunlit jade tips)."""
    g = size // 2
    yy, xx = np.mgrid[0:g, 0:g]
    rgb = np.zeros((g, g, 3), dtype=np.uint8)
    alpha = np.zeros((g, g), dtype=np.uint8)
    height = np.full((g, g), 0.35, dtype=np.float32)

    rng = np.random.default_rng(2011 + variant * 73)
    # Deep painterly evergreen -> cool emerald shadow -> warm sunlit jade-pine tips (NO plastic green!)
    ramp = np.array(
        [
            [16, 36, 26],
            [24, 54, 36],
            [36, 76, 46],
            [52, 102, 56],
            [76, 130, 68],
            [110, 160, 82],
        ],
        dtype=np.uint8,
    )
    cx0, cy0 = g * 0.5, g * (0.55 if variant == 0 else 0.50)
    pads = []
    for i in range(38 if variant == 0 else 44):
        ang = (i / 40.0) * math.tau + rng.uniform(-0.18, 0.18)
        dist = g * 0.37 * math.sqrt(rng.uniform(0.05, 0.96))
        px = cx0 + math.cos(ang) * dist
        py = cy0 + math.sin(ang) * dist * (0.74 if variant == 0 else 0.88)
        pads.append((py, px, rng.uniform(15.0, 29.0), ang))
    pads.sort(key=lambda p: -p[0])

    for py, px, rad, bang in pads:
        dx, dy = xx - px, yy - py
        d = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)
        spiky = 1.0 + 0.25 * np.cos(ang * 9.0 + bang * 3.0) + 0.14 * np.sin(ang * 15.0)
        mask = d <= (rad * spiky)
        if not np.any(mask):
            continue
        local_lit = np.clip(0.52 - (dy / (rad * 1.35)) * 0.48 - (dx / (rad * 1.9)) * 0.22, 0.0, 1.0)
        glob_lit = np.clip(1.0 - (py / float(g)) * 0.78, 0.0, 1.0)
        tex = _hash2d(xx, yy, 2110 + int(px))
        val = np.clip(0.10 + 0.48 * local_lit + 0.30 * glob_lit + (tex - 0.5) * 0.18, 0.0, 0.999)
        rgb[mask] = _palette_pick(ramp, val[mask])
        alpha[mask] = 255
        height[mask] = np.maximum(height[mask], np.clip(0.45 + 0.48 * (1.0 - d[mask] / (rad * 1.3)), 0.0, 1.0))

    _outline_foliage(rgb, alpha, ramp[0])
    return np.repeat(np.repeat(rgb, 2, 0), 2, 1), np.repeat(np.repeat(alpha, 2, 0), 2, 1), np.repeat(np.repeat(height, 2, 0), 2, 1)


def _paint_foliage_bamboo(size: int, variant: int = 0) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Painterly dark-emerald -> sunlit-jade-olive bamboo leaf fans with delicate twigs."""
    g = size // 2
    yy, xx = np.mgrid[0:g, 0:g]
    rgb = np.zeros((g, g, 3), dtype=np.uint8)
    alpha = np.zeros((g, g), dtype=np.uint8)
    height = np.full((g, g), 0.35, dtype=np.float32)

    rng = np.random.default_rng(3019 + variant * 83)
    ramp = np.array(
        [
            [26, 52, 22],
            [42, 78, 30],
            [64, 108, 38],
            [92, 138, 48],
            [126, 168, 62],
            [164, 196, 82],
        ],
        dtype=np.uint8,
    )
    cx0, cy0 = g * 0.5, g * 0.5
    sprays = []
    for _ in range(48 if variant == 0 else 58):
        ang = rng.uniform(0.0, math.tau)
        dist = g * 0.34 * math.sqrt(rng.uniform(0.02, 0.96))
        sprays.append((cy0 + math.sin(ang) * dist * 0.86, cx0 + math.cos(ang) * dist))
    sprays.sort(key=lambda p: -p[0])

    for sy, sx in sprays[::2]:
        for s in range(20):
            t = s / 20.0
            tx, ty = int(cx0 + (sx - cx0) * t), int(cy0 + (sy - cy0) * t)
            if 1 <= tx < g - 1 and 1 <= ty < g - 1:
                rgb[ty : ty + 2, tx : tx + 2] = ramp[0]
                alpha[ty : ty + 2, tx : tx + 2] = 255
                height[ty : ty + 2, tx : tx + 2] = 0.45

    for sy, sx in sprays:
        n_leaves = int(rng.integers(5, 8))
        base_dir = rng.uniform(-0.85, 0.85)
        for k in range(n_leaves):
            ang = base_dir + (k - (n_leaves - 1) * 0.5) * 0.40 + math.pi * 0.5 + rng.uniform(-0.14, 0.14)
            length = rng.uniform(24.0, 40.0)
            half_w = rng.uniform(3.2, 5.2)
            ca, sa = math.cos(ang), math.sin(ang)
            dx, dy = xx - sx, yy - sy
            along = dx * ca + dy * sa
            perp = -dx * sa + dy * ca
            t_len = along / length
            profile = np.sin(np.clip(t_len, 0.0, 1.0) * math.pi) * (1.0 - 0.24 * t_len)
            mask = (t_len >= 0.0) & (t_len <= 1.0) & (np.abs(perp) <= half_w * profile)
            if not np.any(mask):
                continue
            lit = np.clip(0.18 + 0.54 * (1.0 - sy / float(g)) + 0.30 * t_len - 0.18 * (np.abs(perp) / (half_w + 0.1)), 0.0, 0.999)
            rgb[mask] = _palette_pick(ramp, lit[mask])
            alpha[mask] = 255
            height[mask] = np.maximum(height[mask], 0.55 + 0.35 * (1.0 - np.abs(perp[mask]) / (half_w + 0.1)))

    _outline_foliage(rgb, alpha, ramp[0])
    return np.repeat(np.repeat(rgb, 2, 0), 2, 1), np.repeat(np.repeat(alpha, 2, 0), 2, 1), np.repeat(np.repeat(height, 2, 0), 2, 1)


def _paint_foliage_apple(size: int, variant: int = 0) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Rich dark-emerald -> sunlit-jade orchard canopy dotted with jewel crimson pixel apples."""
    g = size // 2
    yy, xx = np.mgrid[0:g, 0:g]
    rgb = np.zeros((g, g, 3), dtype=np.uint8)
    alpha = np.zeros((g, g), dtype=np.uint8)
    height = np.full((g, g), 0.35, dtype=np.float32)

    rng = np.random.default_rng(4021 + variant * 67)
    ramp = np.array(
        [
            [20, 48, 26],
            [34, 74, 34],
            [52, 104, 42],
            [78, 134, 54],
            [112, 166, 68],
            [148, 194, 88],
        ],
        dtype=np.uint8,
    )
    puffs = []
    for _ in range(46):
        ang = rng.uniform(0.0, math.tau)
        dist = g * 0.37 * math.sqrt(rng.uniform(0.02, 0.96))
        puffs.append((g * 0.5 + math.sin(ang) * dist * 0.88, g * 0.5 + math.cos(ang) * dist, rng.uniform(14.0, 26.0)))
    puffs.sort(key=lambda p: -p[0])

    for py, px, rad in puffs:
        dx, dy = xx - px, yy - py
        d = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)
        mask = d <= rad * (1.0 + 0.14 * np.cos(ang * 6.0 + px * 0.3))
        if not np.any(mask):
            continue
        lit = np.clip(0.46 - (dy / (rad * 1.3)) * 0.42 - (dx / (rad * 2.0)) * 0.18 + (1.0 - py / float(g)) * 0.30, 0.0, 0.999)
        rgb[mask] = _palette_pick(ramp, lit[mask])
        alpha[mask] = 255
        height[mask] = np.maximum(height[mask], np.clip(0.50 + 0.45 * (1.0 - d[mask] / (rad * 1.2)), 0.0, 1.0))

    for _ in range(14 if variant == 0 else 18):
        ang = rng.uniform(0.0, math.tau)
        dist = g * 0.28 * math.sqrt(rng.uniform(0.05, 0.95))
        ax, ay = g * 0.5 + math.cos(ang) * dist, g * 0.5 + math.sin(ang) * dist * 0.82
        ad = np.sqrt((xx - ax) ** 2 + (yy - ay) ** 2)
        body = (ad <= 4.4) & (alpha > 0)
        rgb[body] = [204, 44, 34]
        rgb[(ad > 3.0) & body & ((yy - ay) > 0)] = [140, 24, 20]
        rgb[(np.abs(xx - (ax - 1.4)) <= 1.0) & (np.abs(yy - (ay - 1.4)) <= 1.0) & body] = [255, 166, 130]
        height[body] = 0.96

    _outline_foliage(rgb, alpha, ramp[0])
    return np.repeat(np.repeat(rgb, 2, 0), 2, 1), np.repeat(np.repeat(alpha, 2, 0), 2, 1), np.repeat(np.repeat(height, 2, 0), 2, 1)


def _paint_foliage_carrot_tops(size: int) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Feathery crisp pixel carrot leaf sprays sprouting upward from the base (props_garden_carrots.png!)."""
    g = size // 2
    yy, xx = np.mgrid[0:g, 0:g]
    rgb = np.zeros((g, g, 3), dtype=np.uint8)
    alpha = np.zeros((g, g), dtype=np.uint8)
    height = np.full((g, g), 0.35, dtype=np.float32)

    ramp = np.array([[22, 58, 22], [38, 92, 32], [60, 128, 42], [90, 162, 56], [126, 192, 74]], dtype=np.uint8)
    # 7 radiating upward feathery stems from bottom center (g*0.5, g*0.92)
    bx, by = g * 0.5, g * 0.92
    rng = np.random.default_rng(5101)
    for stem_i in range(9):
        ang = -math.pi * 0.5 + (stem_i - 4) * 0.21 + rng.uniform(-0.04, 0.04)
        length = g * rng.uniform(0.56, 0.78)
        for s in range(44):
            t = s / 44.0
            sx = bx + math.cos(ang) * length * t
            sy = by + math.sin(ang) * length * t
            d_stem = np.sqrt((xx - sx) ** 2 + (yy - sy) ** 2)
            m_stem = d_stem <= (3.6 - 1.5 * t)
            rgb[m_stem] = ramp[1]
            alpha[m_stem] = 255
            height[m_stem] = 0.65
            if t > 0.26 and (s % 3 == 0):
                for side in (-1, 1):
                    fang = ang + side * 0.72
                    lx = sx + math.cos(fang) * (10.0 + 14.0 * (1.0 - abs(t - 0.65)))
                    ly = sy + math.sin(fang) * (10.0 + 14.0 * (1.0 - abs(t - 0.65)))
                    dl = np.sqrt((xx - lx) ** 2 + (yy - ly) ** 2)
                    rad = rng.uniform(7.5, 13.5)
                    al = np.arctan2(yy - ly, xx - lx)
                    lm = dl <= rad * (1.0 + 0.30 * np.cos(al * 7.0))
                    if np.any(lm):
                        lit = np.clip(0.25 + 0.55 * t - ((yy - ly) / (rad * 1.8)) * 0.25, 0.0, 0.999)
                        rgb[lm] = _palette_pick(ramp, lit[lm])
                        alpha[lm] = 255
                        height[lm] = 0.82

    _outline_foliage(rgb, alpha, ramp[0])
    return np.repeat(np.repeat(rgb, 2, 0), 2, 1), np.repeat(np.repeat(alpha, 2, 0), 2, 1), np.repeat(np.repeat(height, 2, 0), 2, 1)


def _paint_lantern_tassel(size: int) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    g = size // 2
    yy, xx = np.mgrid[0:g, 0:g]
    rgb = np.zeros((g, g, 3), dtype=np.uint8)
    alpha = np.zeros((g, g), dtype=np.uint8)
    height = np.full((g, g), 0.50, dtype=np.float32)
    cx = g * 0.5
    knot = np.sqrt((xx - cx) ** 2 + (yy - 34) ** 2) <= 13
    rgb[knot] = [214, 168, 66]
    alpha[knot] = 255
    in_y = (yy >= 44) & (yy < g - 16)
    spread = 9.0 + ((yy - 44) / float(g - 60)) * 22.0
    strand = in_y & (np.abs(xx - cx) <= spread) & (((xx.astype(np.int32) + (yy // 18)) % 4) != 0)
    rgb[strand] = [196, 42, 32]
    rgb[strand & (np.abs(xx - cx) < spread * 0.45)] = [228, 66, 46]
    alpha[strand] = 255
    height[strand] = 0.72
    return np.repeat(np.repeat(rgb, 2, 0), 2, 1), np.repeat(np.repeat(alpha, 2, 0), 2, 1), np.repeat(np.repeat(height, 2, 0), 2, 1)


# ---------------------------------------------------------------------------
# 4 Seamless 256x256 (32 px/m) Crisp WS M_Ground_Inst (#a49263) Ground Tiles!
# ---------------------------------------------------------------------------
def _paint_ground_flagstone(size: int = 256) -> np.ndarray:
    """Seamless 256x256 authentic Wandering Sword warm earthy weathered flagstones
    (#6f654f .. #8f8266 ochre-taupe stones, deep earth/moss crevices, gravel weathering — ZERO bright white!).
    """
    yy, xx = np.mgrid[0:size, 0:size]
    cells = 9
    cell_sz = size / float(cells)
    rng = np.random.default_rng(9101)
    pts_x = (np.arange(cells)[None, :] + 0.18 + 0.64 * rng.random((cells, cells))) * cell_sz
    pts_y = (np.arange(cells)[:, None] + 0.18 + 0.64 * rng.random((cells, cells))) * cell_sz
    stone_hue = rng.random((cells, cells)).astype(np.float32)

    d1 = np.full((size, size), 1e9, dtype=np.float32)
    d2 = np.full((size, size), 1e9, dtype=np.float32)
    best_hue = np.zeros((size, size), dtype=np.float32)
    best_dx = np.zeros((size, size), dtype=np.float32)
    best_dy = np.zeros((size, size), dtype=np.float32)

    for cy_i in range(cells):
        for cx_i in range(cells):
            px = pts_x[cy_i, cx_i]
            py = pts_y[cy_i, cx_i]
            dx = (xx - px + size * 0.5) % size - size * 0.5
            dy = (yy - py + size * 0.5) % size - size * 0.5
            dist = 0.72 * np.sqrt(dx * dx + dy * dy) + 0.28 * (np.abs(dx) + np.abs(dy))
            better1 = dist < d1
            better2 = (~better1) & (dist < d2)
            d2 = np.where(better1, d1, np.where(better2, dist, d2))
            d1 = np.where(better1, dist, d1)
            best_hue = np.where(better1, stone_hue[cy_i, cx_i], best_hue)
            best_dx = np.where(better1, dx, best_dx)
            best_dy = np.where(better1, dy, best_dy)

    edge_dist = d2 - d1
    n_tex = _fbm_tile(size, size, 9109)
    n_gravel = _smooth_tile_noise(size, size, 8, 9127)
    n_moss = _fbm_tile(size, size, 9113)
    speck = _hash2d(xx // 2, yy // 2, 9133)

    # Exact WS warm earthy weathered ochre-taupe flagstone ramp (#6f654f .. #8f8266 core, deep earth mortar)
    stone_ramp = np.array(
        [
            [48, 42, 32],     # 0: deep dark-earth mortar crevice
            [86, 78, 60],     # 1: shadowed bevel / dark aged stone (#564e3c)
            [111, 101, 79],   # 2: core warm ochre-taupe (#6f654f)
            [126, 114, 89],   # 3: mid earthy stone (#7e7259)
            [143, 130, 102],  # 4: sunlit warm stone (#8f8266)
            [160, 146, 115],  # 5: subtle worn catch-light bevel (#a09273 — NEVER glaring white!)
        ],
        dtype=np.uint8,
    )
    t = np.clip(0.18 + 0.42 * best_hue + 0.24 * n_tex + 0.12 * n_gravel + (speck - 0.5) * 0.12 + _bayer4(size, size) * 0.05, 0.0, 0.999)
    rgb = _palette_pick(stone_ramp[1:5], t)

    # Subtle weathered stone bevels + deep dark-earth mortar channels
    bevel_hi = (edge_dist >= 2.4) & (edge_dist < 4.4) & ((best_dx + best_dy) < 0.0) & (n_gravel > 0.34)
    bevel_sh = (edge_dist >= 2.4) & (edge_dist < 4.6) & ((best_dx + best_dy) >= 0.0)
    mortar = edge_dist < 2.4
    rgb[bevel_hi] = stone_ramp[5]
    rgb[bevel_sh] = stone_ramp[1]
    rgb[mortar] = stone_ramp[0]

    # Subtle dusty ochre-earth gravel weathering washing over stone edges
    dust_mask = (edge_dist < 4.8) & (n_gravel > 0.64) & (~mortar)
    rgb[dust_mask] = np.array([102, 86, 60], dtype=np.uint8)

    # Rich deep olive-moss tufts nestled organically inside mortar crevices
    moss_ramp = np.array([[48, 68, 28], [64, 88, 36], [82, 106, 44]], dtype=np.uint8)
    moss_mask = (edge_dist < 3.8) & (n_moss > 0.52)
    rgb[moss_mask] = _palette_pick(moss_ramp, np.clip((n_moss[moss_mask] - 0.48) * 2.8, 0.0, 0.999))
    return rgb


def _paint_ground_dirt(size: int = 256) -> np.ndarray:
    """Seamless 256x256 WS warm rustic ochre village dirt road (#6e5a3d .. #88704c) with crisp pebbles."""
    yy, xx = np.mgrid[0:size, 0:size]
    n1 = _smooth_tile_noise(size, size, 32, 9201)
    n2 = _smooth_tile_noise(size, size, 12, 9203)
    fine = _hash2d(xx // 2, yy // 2, 9209)

    # Calibrated strictly to #6e5a3d .. #88704c warm rustic ochre earth under WS 8000K grading
    ramp = np.array(
        [
            [74, 60, 41],     # deep damp earth shadow
            [94, 77, 52],
            [110, 90, 61],    # #6e5a3d
            [123, 101, 69],
            [136, 112, 76],   # #88704c
        ],
        dtype=np.uint8,
    )
    t = np.clip(0.22 + 0.42 * n1 + 0.24 * n2 + (fine - 0.5) * 0.16 + _bayer4(size, size) * 0.06, 0.0, 0.999)
    rgb = _palette_pick(ramp, t)

    rng = np.random.default_rng(9217)
    pebble_cols = [(132, 121, 98), (108, 98, 80), (148, 136, 110), (92, 83, 68)]
    for _ in range(160):
        px, py = int(rng.integers(0, size)), int(rng.integers(0, size))
        rw, rh = int(rng.integers(2, 5)), int(rng.integers(2, 4))
        col = pebble_cols[int(rng.integers(0, len(pebble_cols)))]
        for dy in range(rh):
            for dx in range(rw):
                rgb[(py + dy) % size, (px + dx) % size] = col
        for dx in range(rw):
            rgb[(py + rh) % size, (px + dx) % size] = ramp[0]
    return rgb


def _paint_ground_grass(size: int = 256) -> np.ndarray:
    """Seamless 256x256 deepened WS warm pine/moss meadow turf (#3f5d2a .. #5a7736) with blades & clover."""
    yy, xx = np.mgrid[0:size, 0:size]
    n1 = _smooth_tile_noise(size, size, 32, 9301)
    n2 = _smooth_tile_noise(size, size, 12, 9307)
    blade = _hash2d(xx // 2, yy // 3, 9311)

    # Rich deepened warm pine-moss meadow turf (#3f5d2a .. #5a7736 core, deep shadow pockets)
    ramp = np.array(
        [
            [40, 62, 26],     # deep pine-shadow pocket
            [52, 78, 34],
            [63, 93, 42],     # #3f5d2a
            [76, 106, 48],
            [90, 119, 54],    # #5a7736
            [108, 136, 64],   # sunlit blade tips
        ],
        dtype=np.uint8,
    )
    t = np.clip(0.22 + 0.42 * n1 + 0.24 * n2 + (blade - 0.5) * 0.18 + _bayer4(size, size) * 0.06, 0.0, 0.999)
    rgb = _palette_pick(ramp, t)

    rng = np.random.default_rng(9323)
    for _ in range(210):
        gx, gy = int(rng.integers(0, size)), int(rng.integers(0, size))
        rgb[(gy + 2) % size, gx % size] = ramp[0]
        rgb[(gy + 2) % size, (gx + 1) % size] = ramp[0]
        rgb[(gy + 1) % size, gx % size] = ramp[4]
        rgb[gy % size, (gx - 1) % size] = ramp[5]
        rgb[gy % size, (gx + 2) % size] = ramp[5]
    for _ in range(16):
        fx, fy = int(rng.integers(0, size)), int(rng.integers(0, size))
        fl = [198, 188, 134] if rng.random() > 0.35 else [190, 194, 178]
        rgb[fy % size, fx % size] = fl
        rgb[fy % size, (fx + 1) % size] = fl
    return rgb


def _paint_ground_pebble(size: int = 256) -> np.ndarray:
    """Seamless 256x256 deepened wet mountain-brook river cobbles for WS #88e2d7 -> #0a4e6b water."""
    yy, xx = np.mgrid[0:size, 0:size]
    n = _fbm_tile(size, size, 9413)
    sand_ramp = np.array([[28, 36, 35], [38, 46, 44], [48, 56, 52]], dtype=np.uint8)
    rgb = _palette_pick(sand_ramp, np.clip(0.20 + 0.70 * n, 0.0, 0.999))

    rng = np.random.default_rng(9401)
    palettes = [
        np.array([[38, 48, 52], [56, 68, 72], [78, 90, 94], [102, 114, 116]], dtype=np.uint8),
        np.array([[54, 50, 42], [78, 72, 60], [102, 94, 78], [124, 116, 98]], dtype=np.uint8),
        np.array([[56, 46, 34], [82, 68, 50], [106, 88, 66], [128, 108, 82]], dtype=np.uint8),
        np.array([[38, 54, 34], [54, 74, 44], [74, 94, 56], [94, 114, 70]], dtype=np.uint8),
    ]
    for _ in range(280):
        px = rng.uniform(0, size)
        py = rng.uniform(0, size)
        rx = rng.uniform(4.5, 11.5)
        ry = rx * rng.uniform(0.62, 0.94)
        ang = rng.uniform(0.0, math.pi)
        ca, sa = math.cos(ang), math.sin(ang)
        pal = palettes[int(rng.integers(0, len(palettes)))]

        dx = (xx - px + size * 0.5) % size - size * 0.5
        dy = (yy - py + size * 0.5) % size - size * 0.5
        lx = (dx * ca + dy * sa) / rx
        ly = (-dx * sa + dy * ca) / ry
        r2 = lx * lx + ly * ly
        inside = r2 <= 1.0
        if not np.any(inside):
            continue
        dome = np.clip(0.58 - 0.34 * (dx / (rx + 1.0)) - 0.34 * (dy / (ry + 1.0)) - 0.24 * r2, 0.0, 0.999)
        rgb[inside] = _palette_pick(pal, dome[inside])
        rim_sh = inside & (r2 > 0.72) & ((dx + dy) > 0.0)
        rgb[rim_sh] = pal[0]
    return rgb


def _height_to_normal(height: np.ndarray, strength: float = 3.2) -> np.ndarray:
    h_pad = np.pad(height, 1, mode="edge")
    dx = (
        (h_pad[:-2, 2:] + 2.0 * h_pad[1:-1, 2:] + h_pad[2:, 2:])
        - (h_pad[:-2, :-2] + 2.0 * h_pad[1:-1, :-2] + h_pad[2:, :-2])
    ) * (0.25 * strength)
    dy = (
        (h_pad[2:, :-2] + 2.0 * h_pad[2:, 1:-1] + h_pad[2:, 2:])
        - (h_pad[:-2, :-2] + 2.0 * h_pad[:-2, 1:-1] + h_pad[:-2, 2:])
    ) * (0.25 * strength)
    nx, ny, nz = -dx, dy, np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    out = np.empty((height.shape[0], height.shape[1], 3), dtype=np.uint8)
    out[:, :, 0] = np.clip((nx * inv_len * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip((ny * inv_len * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip((nz * inv_len * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    return out


def generate_jiangnan_atlases(out_dir: Path) -> Dict[str, Path]:
    """Generate 2048x2048 trim-sheet atlases + 4 seamless 256x256 HD-2D ground tiles."""
    from PIL import Image

    out_dir.mkdir(parents=True, exist_ok=True)

    albedo = np.zeros((ATLAS_SIZE, ATLAS_SIZE, 4), dtype=np.uint8)
    normal = np.full((ATLAS_SIZE, ATLAS_SIZE, 3), [128, 128, 255], dtype=np.uint8)
    emissive = np.zeros((ATLAS_SIZE, ATLAS_SIZE, 3), dtype=np.uint8)

    def blit_opaque(
        name: str,
        rgb: np.ndarray,
        h_map: np.ndarray,
        em: np.ndarray | None = None,
        n_strength: float = 3.2,
    ) -> None:
        x, y, w, h = ATLAS_REGIONS[name]
        assert rgb.shape == (h, w, 3), f"{name}: got {rgb.shape}, expected {(h, w, 3)}"
        albedo[y : y + h, x : x + w, :3] = rgb
        albedo[y : y + h, x : x + w, 3] = 255
        normal[y : y + h, x : x + w, :] = _height_to_normal(h_map, strength=n_strength)
        if em is not None:
            emissive[y : y + h, x : x + w, :] = em

    def blit_foliage(
        name: str,
        rgb: np.ndarray,
        a_map: np.ndarray,
        h_map: np.ndarray,
        n_strength: float = 2.0,
    ) -> None:
        x, y, w, h = ATLAS_REGIONS[name]
        assert rgb.shape == (h, w, 3), f"{name}: got {rgb.shape}, expected {(h, w, 3)}"
        albedo[y : y + h, x : x + w, :3] = rgb
        albedo[y : y + h, x : x + w, 3] = a_map
        normal[y : y + h, x : x + w, :] = _height_to_normal(h_map, strength=n_strength)

    # Row 0: Weathered mossy roofs w/ autumn leaves, rough planks, rafters, aged timber
    blit_opaque("roof_mossy_autumn_tiles", *_paint_mossy_slate_roof(512, 256, autumn_leaves=True), n_strength=3.8)
    blit_opaque("roof_slate_weathered", *_paint_mossy_slate_roof(256, 256, autumn_leaves=False), n_strength=3.6)
    blit_opaque("roof_eave_soffit", *_paint_roof_eave_soffit(256, 256), n_strength=3.2)
    blit_opaque("roof_ridge_rustic", *_paint_roof_ridge_rustic(512, 128), n_strength=3.4)
    blit_opaque("roof_rough_planks", *_paint_timber(512, 128, variant="rough_planks", plank_w=14), n_strength=3.2)
    blit_opaque("timber_walnut_aged", *_paint_timber(256, 256, variant="walnut", plank_w=16), n_strength=2.4)
    blit_opaque("timber_cedar_rustic", *_paint_timber(256, 256, variant="cedar", plank_w=16), n_strength=2.4)

    # Row 1: Weathered walls (+ baked bottom 0..0.45m ground contact AO!), bamboo awning, glowing windows/doors
    wtw_rgb, wtw_h = _paint_timber(512, 256, variant="weathered_wall", plank_w=12)
    wtw_rgb = _apply_contact_ao(wtw_rgb, ao_px=48, min_mult=0.52, seed=531)
    blit_opaque("wall_timber_weathered", wtw_rgb, wtw_h, n_strength=2.8)
    blit_opaque("awning_bamboo_thatch", *_paint_bamboo_thatch_awning(256, 256), n_strength=2.8)

    wb_rgb, wb_h, wb_em = _paint_window_bars(128, 128, clerestory=False)
    blit_opaque("window_bars_lit", wb_rgb, wb_h, wb_em, n_strength=3.6)
    wc_rgb, wc_h, wc_em = _paint_window_bars(128, 128, clerestory=True)
    blit_opaque("window_clerestory_lit", wc_rgb, wc_h, wc_em, n_strength=3.6)
    dl_rgb, dl_h, dl_em = _paint_rustic_door(128, 128, with_couplets=True)
    dl_rgb = _apply_contact_ao(dl_rgb, ao_px=22, min_mult=0.60, seed=533)
    blit_opaque("door_lodge_rustic", dl_rgb, dl_h, dl_em, n_strength=3.4)
    dc_rgb, dc_h, dc_em = _paint_rustic_door(128, 128, with_couplets=False)
    dc_rgb = _apply_contact_ao(dc_rgb, ao_px=22, min_mult=0.60, seed=535)
    blit_opaque("door_cottage_wood", dc_rgb, dc_h, dc_em, n_strength=3.4)

    # Warm weathered earthy ochre plaster dado (+ full ground contact AO so zero white glare!)
    pl_n = _fbm_tile(256, 128, 541)
    pl_ramp = np.array([[116, 106, 86], [134, 123, 100], [150, 139, 114], [166, 155, 128]], dtype=np.uint8)
    pl_rgb = _palette_pick(pl_ramp, np.clip(0.28 + 0.54 * pl_n, 0.0, 0.999))
    pl_rgb = _apply_contact_ao(pl_rgb, ao_px=84, min_mult=0.54, seed=547)
    blit_opaque("wall_timber_plaster_trim", pl_rgb, 0.50 + 0.16 * pl_n, n_strength=1.6)

    lp_rgb, lp_h, lp_em = _paint_lantern_paper_warm(128, 128)
    blit_opaque("lantern_paper_warm", lp_rgb, lp_h, lp_em, n_strength=2.4)
    blit_opaque("woodpile_log_ends", *_paint_woodpile_ends(128, 128), n_strength=3.8)
    blit_opaque("wood_planks_bridge", *_paint_timber(512, 256, variant="cedar", plank_w=12), n_strength=3.2)
    blit_opaque("terracotta_and_cloth", *_paint_terracotta_and_cloth(256, 256), n_strength=2.8)

    # Row 2 & 3: Organic pale limestone cliffs, moss crown, brook rocks, soil, carrots, barks (+ base AO!)
    blit_opaque("cliff_limestone_organic", *_paint_cliff_limestone_organic(512, 256, stream_rock=False), n_strength=3.8)
    blit_opaque("cliff_moss_crown", *_paint_cliff_moss_crown(512, 256), n_strength=2.6)
    bp_rgb, bp_h = _paint_bark(256, 256, kind="pine")
    blit_opaque("bark_pine", _apply_contact_ao(bp_rgb, ao_px=32, min_mult=0.58, seed=811), bp_h, n_strength=3.4)
    ba_rgb, ba_h = _paint_bark(256, 256, kind="apple")
    blit_opaque("bark_apple", _apply_contact_ao(ba_rgb, ao_px=32, min_mult=0.58, seed=813), ba_h, n_strength=2.8)
    bc_rgb, bc_h = _paint_bamboo_culm(256, 256)
    blit_opaque("bamboo_culm", _apply_contact_ao(bc_rgb, ao_px=28, min_mult=0.62, seed=817), bc_h, n_strength=3.0)
    blit_opaque("wood_fence_rail", *_paint_timber(256, 256, variant="rough_planks", plank_w=18), n_strength=2.8)
    blit_opaque("stream_rock_mossy", *_paint_cliff_limestone_organic(512, 256, stream_rock=True), n_strength=3.8)
    blit_opaque("stone_foundation_rustic", *_paint_rustic_foundation_stone(512, 256), n_strength=3.6)
    blit_opaque("soil_tilled_garden", *_paint_soil_tilled(256, 256), n_strength=3.4)
    blit_opaque("carrot_orange_skin", *_paint_carrot_orange(256, 256), n_strength=2.6)
    ml_rgb, ml_h = _paint_bark(256, 256, kind="mossy_log")
    blit_opaque("mossy_log_bark", _apply_contact_ao(ml_rgb, ao_px=30, min_mult=0.58, seed=821), ml_h, n_strength=3.4)
    blit_opaque("porch_wood_deck", *_paint_timber(256, 256, variant="cedar", plank_w=14), n_strength=2.8)

    # Rows 4..7: Painterly dark-emerald -> sunlit-jade alpha-cutout pixel foliage
    blit_foliage("foliage_pine_cluster_a", *_paint_foliage_pine(512, variant=0), n_strength=2.2)
    blit_foliage("foliage_pine_cluster_b", *_paint_foliage_pine(512, variant=1), n_strength=2.2)
    blit_foliage("foliage_bamboo_spray_a", *_paint_foliage_bamboo(512, variant=0), n_strength=1.8)
    blit_foliage("foliage_bamboo_spray_b", *_paint_foliage_bamboo(512, variant=1), n_strength=1.8)
    blit_foliage("foliage_apple_canopy_a", *_paint_foliage_apple(512, variant=0), n_strength=2.2)
    blit_foliage("foliage_apple_canopy_b", *_paint_foliage_apple(512, variant=1), n_strength=2.2)
    blit_foliage("foliage_carrot_tops", *_paint_foliage_carrot_tops(512), n_strength=2.0)
    blit_foliage("foliage_lantern_tassel", *_paint_lantern_tassel(512), n_strength=1.8)

    paths: Dict[str, Path] = {}
    paths["albedo"] = out_dir / "atlas_albedo.png"
    paths["normal"] = out_dir / "atlas_normal.png"
    paths["emissive"] = out_dir / "atlas_emissive.png"
    Image.fromarray(albedo, mode="RGBA").save(paths["albedo"], optimize=True)
    Image.fromarray(normal, mode="RGB").save(paths["normal"], optimize=True)
    Image.fromarray(emissive, mode="RGB").save(paths["emissive"], optimize=True)

    # Emit 4 crisp 256x256 seamless HD-2D ground tile textures!
    ground_specs = {
        "ground_flagstone": _paint_ground_flagstone(256),
        "ground_dirt": _paint_ground_dirt(256),
        "ground_grass": _paint_ground_grass(256),
        "ground_pebble": _paint_ground_pebble(256),
    }
    for gname, grgb in ground_specs.items():
        gp = out_dir / f"{gname}.png"
        Image.fromarray(grgb, mode="RGB").save(gp, optimize=True)
        paths[gname] = gp

    return paths


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[2]
    target = root / "public" / "assets" / "ws3d" / "kits" / "jiangnan_village"
    out = generate_jiangnan_atlases(target)
    for key, path in out.items():
        print(f"Generated {key:18s}: {path} ({path.stat().st_size:,} bytes)")
