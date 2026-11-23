"""
100% original decoupled Skin-Slot pack generator for `jiangnan_starter`
(Hiep Khach Hanh - Clean-Slate Multi-Tier Wandering Sword-Grammar World).

Generates ALL 16 independent PNGs in `public/assets/ws3d/skins/jiangnan_starter/`:
- 4 seamless 256x256 (32px/m) ground tiles:
  ground_grass.png, ground_flagstone.png, ground_dirt.png, ground_pebble.png
- 2 seamless 256x256 (32px/m) multi-tier cliff & stair tiles:
  cliff_wall.png, stair_stone.png
- 3 architecture/props trim-sheet atlases (2048x2048 32px/m, baked contact AO):
  arch_albedo.png, arch_normal.png, arch_emissive.png
- 9 crisp hand-pixelated 2D foliage & brook stone sprite cards (256x256 RGBA, cornerA === 0):
  tree_bamboo_a.png, tree_bamboo_b.png, tree_pine_a.png, tree_pine_b.png,
  tree_peach_a.png, bush_cluster.png, reeds_water.png, wildflowers.png, river_stone_2d.png
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, Tuple

import numpy as np

ATLAS_SIZE = 2048
PX_PER_METER = 32.0
REPO_ROOT = Path(__file__).resolve().parents[2]
SKIN_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "skins" / "jiangnan_starter"

# 2048x2048 trim-sheet atlas regions for ws_modular 17 GLBs (single material slot `ws3d_arch_trim`).
ARCH_ATLAS_REGIONS: Dict[str, Tuple[int, int, int, int]] = {
    # Row 0 (y=0..256): weathered mossy autumn-leaf slate roofs, rough plank roof, rafters, timbers
    "roof_mossy_autumn_tiles": (0, 0, 512, 256),
    "roof_slate_weathered": (512, 0, 256, 256),
    "roof_eave_soffit": (768, 0, 256, 256),
    "roof_ridge_rustic": (1024, 0, 512, 128),
    "roof_rough_planks": (1024, 128, 512, 128),
    "timber_walnut_aged": (1536, 0, 256, 256),
    "timber_cedar_rustic": (1792, 0, 256, 256),
    # Row 1 (y=256..512): timber walls, awning, windows, doors, plaque, lantern, logs, planks, jars/cloth
    "wall_timber_weathered": (0, 256, 512, 256),
    "awning_bamboo_thatch": (512, 256, 256, 256),
    "window_bars_lit": (768, 256, 128, 128),
    "window_clerestory_lit": (896, 256, 128, 128),
    "door_lodge_rustic": (768, 384, 128, 128),
    "door_cottage_wood": (896, 384, 128, 128),
    "plaque_village_gate": (1024, 256, 256, 128),
    "lantern_paper_warm": (1024, 384, 128, 128),
    "woodpile_log_ends": (1152, 384, 128, 128),
    "wood_planks_bridge": (1280, 256, 512, 256),
    "terracotta_and_cloth": (1792, 256, 256, 256),
    # Row 2 (y=512..768): dressed bridge stone, courtyard ochre plaster wall, rustic stone plinth, well water
    "stone_bridge_dressed": (0, 512, 512, 256),
    "wall_courtyard_plaster": (512, 512, 512, 256),
    "stone_foundation_rustic": (1024, 512, 512, 256),
    "tent_hemp_cloth": (1536, 512, 256, 256),
    "palisade_bark_stakes": (1792, 512, 256, 256),
    # Row 3 (y=768..1024): tilled garden soil, carrot skin, carrot leaves (opaque), campfire embers, porch deck
    "soil_tilled_garden": (0, 768, 256, 256),
    "carrot_orange_skin": (256, 768, 256, 256),
    "carrot_leaf_opaque": (512, 768, 256, 256),
    "campfire_embers_lit": (768, 768, 256, 256),
    "well_water_deep": (1024, 768, 256, 256),
    "mossy_log_bark": (1280, 768, 256, 256),
    "signpost_board": (1536, 768, 256, 256),
    "porch_wood_deck": (1792, 768, 256, 256),
    # Rows 4..7 (y=1024..2048): extra clean trims & stonework variations (all opaque alpha=255)
    "stone_arch_voussoir": (0, 1024, 512, 256),
    "shop_banner_crimson": (512, 1024, 256, 256),
    "crate_and_burlap": (768, 1024, 256, 256),
    "charred_wood_logs": (1024, 1024, 256, 256),
    "iron_dark_metal": (1280, 1024, 256, 256),
    "roof_tile_coping_dark": (1536, 1024, 512, 256),
    "stone_parapet_trim": (0, 1280, 512, 256),
    "wall_timber_plaster_trim": (512, 1280, 512, 256),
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


def _fbm(w: int, h: int, seed: int) -> np.ndarray:
    return (
        0.50 * _smooth_tile_noise(w, h, 32, seed)
        + 0.30 * _smooth_tile_noise(w, h, 16, seed + 17)
        + 0.20 * _smooth_tile_noise(w, h, 8, seed + 37)
    )


def _bayer4(h: int, w: int) -> np.ndarray:
    b = (
        np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], dtype=np.float32) / 16.0 - 0.5
    )
    return np.tile(b, (h // 4 + 1, w // 4 + 1))[:h, :w]


def _pick(ramp: np.ndarray, t: np.ndarray) -> np.ndarray:
    idx = np.clip(np.floor(t * len(ramp)).astype(np.int32), 0, len(ramp) - 1)
    return ramp[idx]


def _contact_ao(rgb: np.ndarray, ao_px: int, min_mult: float = 0.52, seed: int = 777) -> np.ndarray:
    h, w = rgb.shape[:2]
    if ao_px <= 0:
        return rgb
    yy = np.arange(h, dtype=np.float32)[:, None]
    dist = (h - 1.0) - yy
    wob = (_smooth_tile_noise(w, h, 16, seed) - 0.5) * (ao_px * 0.26)
    t = np.clip((dist + wob) / float(ao_px), 0.0, 1.0)
    ts = t * t * (3.0 - 2.0 * t)
    mult = min_mult + (1.0 - min_mult) * ts
    out = rgb.astype(np.float32) * mult[:, :, None]
    soil_mix = (1.0 - ts) * 0.16
    soil_col = np.array([58.0, 48.0, 34.0], dtype=np.float32)
    out = out * (1.0 - soil_mix[:, :, None]) + soil_col[None, None, :] * soil_mix[:, :, None]
    return np.clip(out, 0, 255).astype(np.uint8)


def _height_to_normal(height: np.ndarray, strength: float = 3.2) -> np.ndarray:
    hp = np.pad(height, 1, mode="edge")
    dx = ((hp[:-2, 2:] + 2.0 * hp[1:-1, 2:] + hp[2:, 2:]) - (hp[:-2, :-2] + 2.0 * hp[1:-1, :-2] + hp[2:, :-2])) * (0.25 * strength)
    dy = ((hp[2:, :-2] + 2.0 * hp[2:, 1:-1] + hp[2:, 2:]) - (hp[:-2, :-2] + 2.0 * hp[:-2, 1:-1] + hp[:-2, 2:])) * (0.25 * strength)
    nx, ny, nz = -dx, dy, np.ones_like(height)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    out = np.empty((height.shape[0], height.shape[1], 3), dtype=np.uint8)
    out[:, :, 0] = np.clip((nx * inv * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip((ny * inv * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip((nz * inv * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    return out


# ---------------------------------------------------------------------------
# 1. Seamless 256x256 Cliff Wall & Stone Stairs (WS Multi-Tier Core!)
# ---------------------------------------------------------------------------
def _paint_cliff_wall(size: int = 256) -> np.ndarray:
    """Wandering Sword M_Cliff_Base_JangNang_Inst-inspired vertical striated pixel-art cliff
    retaining wall: mossy overhanging grass turf lip at top + olive-ochre-charcoal vertical
    rock strata + baked bottom ground-contact AO!
    """
    yy, xx = np.mgrid[0:size, 0:size]
    n1 = _smooth_tile_noise(size, size, 32, 601)
    n2 = _smooth_tile_noise(size, size, 16, 607)
    n3 = _smooth_tile_noise(size, size, 8, 613)
    moss_n = _fbm(size, size, 619)

    # Vertical columnar rock ribs + horizontal weathered sedimentary bedding joints
    col_x = (xx + (n1 * 18.0).astype(np.int32)) % size
    rib_id = col_x // 22
    rib_u = (col_x % 22).astype(np.float32) / 22.0
    rib_rnd = _hash2d(rib_id, np.zeros_like(rib_id), 629)
    # Subtle horizontal step ledges across vertical columns
    bed_y = (yy + (rib_rnd * 28.0 + n2 * 14.0).astype(np.int32)) % 46
    vert_crack = ((col_x % 22) <= 1) & (n3 > 0.22)
    horiz_crack = (bed_y <= 2) & (n2 > 0.28)
    ledge_hi = (bed_y >= 3) & (bed_y <= 5) & (~vert_crack)

    # Warm WS olive-ochre-charcoal cliff rock ramp (harmonized with #a49263 & ground_grass)
    rock_ramp = np.array(
        [
            [42, 42, 38],   # deep charcoal fissure
            [62, 61, 53],   # shaded stone rib
            [82, 80, 67],   # olive-taupe core stone
            [102, 97, 79],  # warm ochre-grey strata
            [122, 114, 92], # sunlit limestone ridge
            [142, 132, 104],# sharp chiseled catch-light
        ],
        dtype=np.uint8,
    )
    rib_curve = np.sin(rib_u * math.pi)
    t = np.clip(0.18 + 0.34 * rib_curve + 0.24 * rib_rnd + 0.18 * n2 + _bayer4(size, size) * 0.06, 0.0, 0.999)
    rgb = _pick(rock_ramp, t)

    # Ochre clay mineral veins
    clay_mask = (n1 > 0.64) & (~vert_crack) & (~horiz_crack)
    rgb[clay_mask] = np.array([112, 95, 68], dtype=np.uint8)

    rgb[ledge_hi] = rock_ramp[5]
    rgb[vert_crack | horiz_crack] = rock_ramp[0]

    # Creeping olive moss pockets in mid-wall crevices
    mid_moss = (moss_n > 0.66) & (vert_crack | horiz_crack | (moss_n > 0.74))
    rgb[mid_moss] = np.array([62, 86, 36], dtype=np.uint8)

    # Top overhanging mossy grass turf lip (y=0..~42px with jagged draping organic grass fringe!)
    # Matches ground_grass.png (#3f5d2a .. #5a7736) seamlessly at y=0!
    lip_depth = 22.0 + _smooth_tile_noise(size, size, 16, 641) * 20.0 + _smooth_tile_noise(size, size, 8, 643) * 10.0
    in_lip = yy < lip_depth
    under_lip_sh = (yy >= lip_depth) & (yy < lip_depth + 6.0)
    grass_ramp = np.array(
        [[40, 62, 26], [52, 78, 34], [63, 93, 42], [76, 106, 48], [90, 119, 54], [108, 136, 64]],
        dtype=np.uint8,
    )
    blade = _hash2d(xx // 2, yy // 3, 647)
    gt = np.clip(0.32 + 0.38 * n2 + 0.22 * blade - (yy / (lip_depth + 1.0)) * 0.35, 0.0, 0.999)
    rgb[in_lip] = _pick(grass_ramp, gt[in_lip])
    # Crisp dark pixel grass overhang shadow right under the turf lip
    rgb[under_lip_sh] = (rgb[under_lip_sh].astype(np.float32) * 0.48).astype(np.uint8)

    # Bottom ground-contact AO anchoring cliff base heavily onto lower terrace
    rgb = _contact_ao(rgb, ao_px=34, min_mult=0.50, seed=653)
    return rgb


def _paint_stair_stone(size: int = 256) -> np.ndarray:
    """Seamless 256x256 crisp pixel-art hewn Jiangnan stone steps (taijie)."""
    yy, xx = np.mgrid[0:size, 0:size]
    step_h = 32  # 8 crisp stone steps per 256px tile
    step_id = yy // step_h
    sy = yy % step_h

    # Cut stone block joints offset per step
    slab_w = 64
    sx = (xx + (step_id % 2) * 32) % size
    slab_id = sx // slab_w
    rx = sx % slab_w
    rnd = _hash2d(slab_id, step_id, 671)
    tex = _fbm(size, size, 673)
    moss = _fbm(size, size, 677)

    # Warm WS weathered ochre-taupe hewn granite steps matching ground_flagstone!
    ramp = np.array(
        [
            [44, 39, 31],     # 0: deep riser shadow & joint
            [74, 67, 52],     # 1: vertical stone riser face
            [102, 93, 73],    # 2: back of tread
            [122, 111, 87],   # 3: mid tread
            [140, 128, 100],  # 4: worn bright tread
            [162, 149, 118],  # 5: sunlit front step nosing bevel
        ],
        dtype=np.uint8,
    )
    # Tread occupies sy in [0..21], front nosing rim [20..22], vertical shadowed riser [23..31]
    is_riser = sy >= 23
    is_nose = (sy >= 19) & (sy <= 22)
    is_joint = (rx <= 1) | (rx >= slab_w - 1) | (sy == 0) | (sy == 23)

    t = np.clip(0.24 + 0.36 * rnd + 0.24 * tex + (sy / 22.0) * 0.22 + _bayer4(size, size) * 0.05, 0.0, 0.999)
    rgb = _pick(ramp[2:5], t)
    rgb[is_nose] = ramp[5]
    rgb[is_riser] = _pick(ramp[0:2], np.clip(0.35 + 0.45 * tex[is_riser], 0.0, 0.999))
    rgb[is_joint] = ramp[0]
    # Subtle side edge moss creeping into step corners
    m_mask = (moss > 0.64) & (is_joint | ((sy <= 4) & (rx <= 8)))
    rgb[m_mask] = np.array([58, 82, 34], dtype=np.uint8)
    return rgb


# ---------------------------------------------------------------------------
# 2. Painterly WS-Style 2D Foliage & Brook Stone Sprite Cards (256x256 RGBA!)
#    Painted at crisp 128x128 pixel-art grid & 2x nearest-upscaled -> ZERO blur!
#    Guaranteed cornerA === 0, crisp 1px cel-ink outlines, grounded root tufts!
# ---------------------------------------------------------------------------
def _outline_2d(rgb: np.ndarray, alpha: np.ndarray, col: Tuple[int, int, int]) -> None:
    pad = np.pad(alpha > 0, 1, mode="constant", constant_values=False)
    eroded = pad[1:-1, 1:-1] & pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:]
    rgb[(alpha > 0) & (~eroded)] = np.array(col, dtype=np.uint8)


def _draw_root_tuft(rgb: np.ndarray, alpha: np.ndarray, cx: float, base_y: int, width: float, seed: int) -> None:
    """Anchor every 2D tree/bush sprite into the ground with a small shaded pixel grass-root tuft."""
    g = rgb.shape[0]
    yy, xx = np.mgrid[0:g, 0:g]
    rng = np.random.default_rng(seed)
    tuft_ramp = np.array([[28, 46, 20], [44, 68, 28], [62, 92, 36], [84, 116, 46]], dtype=np.uint8)
    for _ in range(14):
        bx = cx + rng.uniform(-width, width)
        by = base_y - rng.uniform(0.0, 3.0)
        bh = rng.uniform(4.0, 9.0)
        ang = rng.uniform(-0.55, 0.55)
        for s in range(int(bh) + 1):
            t = s / max(1.0, bh)
            px = int(round(bx + math.sin(ang) * s))
            py = int(round(by - s))
            if 2 <= px < g - 2 and 2 <= py < g - 1:
                rgb[py, px] = tuft_ramp[min(3, int(t * 4))]
                alpha[py, px] = 255
    # Grounded shadow puddle pixels at very base
    shad = (np.abs(xx - cx) <= width * 0.9) & (yy >= base_y - 2) & (yy <= base_y)
    rgb[shad & (alpha == 0)] = tuft_ramp[0]
    alpha[shad] = 255


def _upscale_2x_nearest(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    rgba = np.dstack([rgb, alpha])
    out = np.repeat(np.repeat(rgba, 2, axis=0), 2, axis=1)
    # Guarantee strict 0 corner alpha on all 4 corners + outer 2px border safety
    out[:2, :, :] = 0
    out[:, :2, :] = 0
    out[:, -2:, :] = 0
    return out


def _paint_sprite_bamboo(variant: int = 0) -> np.ndarray:
    """Hand-pixelated 2D Jiangnan bamboo grove sprite card (128x128 -> 256x256 RGBA)."""
    g = 128
    yy, xx = np.mgrid[0:g, 0:g]
    rgb = np.zeros((g, g, 3), dtype=np.uint8)
    alpha = np.zeros((g, g), dtype=np.uint8)
    rng = np.random.default_rng(7101 + variant * 53)

    culm_ramp = np.array([[34, 54, 22], [54, 84, 32], [78, 114, 42], [108, 144, 56]], dtype=np.uint8)
    leaf_ramp = np.array(
        [
            [20, 42, 18],   # deep outline/underside
            [34, 66, 26],   # dark emerald shadow
            [52, 92, 34],   # rich jade mid
            [76, 120, 44],  # sunlit olive-jade
            [106, 148, 56], # warm golden-jade highlight
            [140, 174, 72], # sunlit tip sparkle
        ],
        dtype=np.uint8,
    )

    base_y = g - 3
    if variant == 0:
        culms = [(54, -12, 112, 2.2), (62, 6, 118, 2.4), (70, 16, 106, 2.0), (46, -20, 94, 1.8)]
    else:
        culms = [(48, -16, 110, 2.1), (58, -4, 118, 2.4), (66, 12, 114, 2.2), (76, 24, 98, 1.9), (40, -24, 86, 1.7)]

    spray_anchors = []
    # 1. Paint arching segmented bamboo stalks with cream nodal rings
    for bx, lean, h_px, rad in culms:
        for s in range(int(h_px)):
            t = s / float(h_px)
            cx = bx + lean * (t ** 1.7)
            cy = base_y - s
            r_cur = max(0.85, rad * (1.0 - 0.50 * t))
            if 4 <= cy < g - 1:
                x0, x1 = max(3, int(cx - r_cur - 1)), min(g - 3, int(cx + r_cur + 2))
                for px in range(x0, x1):
                    dist = abs(px - cx)
                    if dist <= r_cur:
                        lit = 0.72 - (px - cx) / (r_cur * 2.2)
                        rgb[int(cy), px] = _pick(culm_ramp, np.array(np.clip(lit, 0.0, 0.999)))
                        alpha[int(cy), px] = 255
                # Cream nodal ring every 13px
                if s > 8 and (s % 13 == 0):
                    for px in range(x0, x1):
                        if abs(px - cx) <= r_cur + 0.3:
                            rgb[int(cy), px] = [176, 184, 118]
                            alpha[int(cy), px] = 255
            if t > 0.34 and (s % 11 == 0):
                spray_anchors.append((cy, cx + rng.uniform(-10, 10), t))

    # 2. Paint lush tiered drooping bamboo lance-leaf fans back-to-front
    spray_anchors.sort(key=lambda p: -p[0])
    for sy, sx, ht in spray_anchors:
        for _cl in range(2):
            ax = sx + rng.uniform(-14, 14)
            ay = sy + rng.uniform(-8, 6)
            n_leaves = int(rng.integers(5, 8))
            base_dir = rng.uniform(-0.8, 0.8)
            for k in range(n_leaves):
                ang = base_dir + (k - (n_leaves - 1) * 0.5) * 0.42 + math.pi * 0.5 + rng.uniform(-0.12, 0.12)
                length = rng.uniform(11.0, 20.0)
                hw = rng.uniform(1.8, 3.0)
                ca, sa = math.cos(ang), math.sin(ang)
                dx, dy = xx - ax, yy - ay
                along = dx * ca + dy * sa
                perp = -dx * sa + dy * ca
                tl = along / length
                prof = np.sin(np.clip(tl, 0.0, 1.0) * math.pi) * (1.0 - 0.25 * tl)
                mask = (tl >= 0.0) & (tl <= 1.0) & (np.abs(perp) <= hw * prof) & (xx >= 3) & (xx < g - 3) & (yy >= 3) & (yy < g - 3)
                if np.any(mask):
                    lit = np.clip(0.18 + 0.54 * ht + 0.28 * tl - 0.22 * (dy / 22.0), 0.0, 0.999)
                    rgb[mask] = _pick(leaf_ramp, lit[mask])
                    alpha[mask] = 255

    _draw_root_tuft(rgb, alpha, 60.0, base_y, 18.0, 7121 + variant)
    _outline_2d(rgb, alpha, (18, 32, 16))
    return _upscale_2x_nearest(rgb, alpha)


def _paint_sprite_pine(variant: int = 0) -> np.ndarray:
    """Hand-pixelated 2D gnarled Chinese mountain pine sprite card (128x128 -> 256x256 RGBA)."""
    g = 128
    yy, xx = np.mgrid[0:g, 0:g]
    rgb = np.zeros((g, g, 3), dtype=np.uint8)
    alpha = np.zeros((g, g), dtype=np.uint8)
    rng = np.random.default_rng(7201 + variant * 61)

    bark_ramp = np.array([[34, 22, 16], [56, 38, 26], [78, 54, 36], [102, 72, 48]], dtype=np.uint8)
    pine_ramp = np.array(
        [
            [14, 30, 22],   # deep ink shadow
            [22, 48, 32],   # shaded conifer underside
            [34, 70, 42],   # deep emerald-pine
            [50, 94, 52],   # mid mountain pine
            [72, 120, 62],  # sunlit pine crown
            [102, 148, 76], # warm golden-jade needle rim
        ],
        dtype=np.uint8,
    )

    base_y = g - 3
    lean = -6.0 if variant == 0 else 10.0

    # 1. Paint gnarled twisted trunk + reaching side branches
    def paint_branch(x0: float, y0: float, x1: float, y1: float, r0: float, r1: float, bend: float) -> None:
        steps = int(math.hypot(x1 - x0, y1 - y0) * 2) + 4
        for s in range(steps + 1):
            t = s / float(steps)
            cx = x0 + (x1 - x0) * t + math.sin(t * math.pi) * bend
            cy = y0 + (y1 - y0) * t
            r = r0 + (r1 - r0) * t
            d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
            m = (d <= r) & (xx >= 3) & (xx < g - 3) & (yy >= 3) & (yy < g - 2)
            if np.any(m):
                lit = np.clip(0.62 - (xx[m] - cx) / (r * 1.9) + (_hash2d(xx[m], yy[m], 7229) - 0.5) * 0.25, 0.0, 0.999)
                rgb[m] = _pick(bark_ramp, lit)
                alpha[m] = 255

    paint_branch(64.0, float(base_y), 64.0 + lean, 28.0, 5.2, 1.8, 5.0 if variant == 0 else -6.0)
    # Flared roots
    paint_branch(62.0, float(base_y - 10), 52.0, float(base_y), 2.8, 1.6, -1.5)
    paint_branch(66.0, float(base_y - 10), 76.0, float(base_y), 2.8, 1.6, 1.5)
    # Sweeping side boughs
    boughs = (
        [(62, 74, 28, 64, 2.8, 1.2, -3.0), (65, 62, 98, 52, 2.6, 1.1, 3.0), (61, 46, 32, 38, 2.2, 1.0, -2.0), (63, 38, 92, 32, 2.0, 0.9, 2.0)]
        if variant == 0
        else [(66, 76, 34, 68, 2.7, 1.2, -2.0), (68, 60, 102, 48, 2.8, 1.1, 3.5), (70, 44, 38, 36, 2.2, 1.0, -2.0), (72, 34, 96, 26, 2.0, 0.9, 2.0)]
    )
    for br in boughs:
        paint_branch(*br)

    # 2. Paint iconic horizontal layered Chinese mountain-pine cloud needle pads!
    tiers = (
        [(28, 62, 19, 9), (48, 64, 17, 9), (94, 52, 20, 9), (74, 54, 18, 9), (36, 39, 19, 9), (84, 36, 19, 9), (60, 42, 22, 10), (58, 26, 20, 10), (64, 16, 15, 8)]
        if variant == 0
        else [(34, 66, 18, 9), (98, 48, 21, 9), (76, 52, 19, 9), (44, 42, 20, 9), (86, 32, 20, 9), (66, 38, 22, 10), (72, 22, 20, 10), (74, 14, 14, 8)]
    )
    # Paint lower tiers first -> sunlit upper canopy tiers on top!
    tiers.sort(key=lambda p: -p[1])
    for px, py, rx, ry in tiers:
        # Sub-tufts forming each jagged pine cloud pad
        for _k in range(7):
            cx = px + rng.uniform(-rx * 0.55, rx * 0.55)
            cy = py + rng.uniform(-ry * 0.40, ry * 0.45)
            srx = rx * rng.uniform(0.45, 0.72)
            sry = ry * rng.uniform(0.55, 0.85)
            dx, dy = (xx - cx) / srx, (yy - cy) / sry
            d = np.sqrt(dx * dx + dy * dy)
            ang = np.arctan2(dy, dx)
            spiky = 1.0 + 0.22 * np.cos(ang * 8.0 + cx) + 0.12 * np.sin(ang * 13.0)
            m = (d <= spiky) & (xx >= 3) & (xx < g - 3) & (yy >= 3) & (yy < g - 3)
            if np.any(m):
                lit = np.clip(
                    0.50 - dy[m] * 0.44 - dx[m] * 0.16 + (1.0 - py / 95.0) * 0.30 + (_hash2d(xx[m], yy[m], 7253) - 0.5) * 0.18,
                    0.0,
                    0.999,
                )
                rgb[m] = _pick(pine_ramp, lit)
                alpha[m] = 255

    _draw_root_tuft(rgb, alpha, 64.0, base_y, 16.0, 7283 + variant)
    _outline_2d(rgb, alpha, (14, 24, 18))
    return _upscale_2x_nearest(rgb, alpha)


def _paint_sprite_peach() -> np.ndarray:
    """Hand-pixelated 2D Jiangnan peach-blossom tree sprite card (128x128 -> 256x256 RGBA)."""
    g = 128
    yy, xx = np.mgrid[0:g, 0:g]
    rgb = np.zeros((g, g, 3), dtype=np.uint8)
    alpha = np.zeros((g, g), dtype=np.uint8)
    rng = np.random.default_rng(7307)

    bark_ramp = np.array([[38, 28, 24], [60, 46, 38], [84, 66, 54], [108, 86, 70]], dtype=np.uint8)
    blossom_ramp = np.array(
        [
            [114, 52, 68],   # deep rose shadow underside
            [156, 78, 96],   # warm shadowed rose
            [196, 114, 130], # core peach blossom pink
            [226, 152, 166], # bright blush petal
            [246, 194, 202], # sunlit ivory-pink blossom
            [255, 228, 232], # petal highlight
        ],
        dtype=np.uint8,
    )
    leaf_ramp = np.array([[28, 56, 28], [46, 86, 38], [72, 118, 50]], dtype=np.uint8)

    base_y = g - 3

    def branch(x0: float, y0: float, x1: float, y1: float, r0: float, r1: float, bend: float) -> None:
        steps = int(math.hypot(x1 - x0, y1 - y0) * 2) + 4
        for s in range(steps + 1):
            t = s / float(steps)
            cx = x0 + (x1 - x0) * t + math.sin(t * math.pi) * bend
            cy = y0 + (y1 - y0) * t
            r = r0 + (r1 - r0) * t
            d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
            m = (d <= r) & (xx >= 3) & (xx < g - 3) & (yy >= 3) & (yy < g - 2)
            if np.any(m):
                lit = np.clip(0.58 - (xx[m] - cx) / (r * 2.0), 0.0, 0.999)
                rgb[m] = _pick(bark_ramp, lit)
                alpha[m] = 255

    branch(64, base_y, 60, 62, 5.4, 3.2, -3.0)
    branch(60, 68, 30, 44, 3.0, 1.3, -4.0)
    branch(60, 66, 94, 42, 3.0, 1.3, 4.0)
    branch(60, 64, 58, 32, 2.8, 1.2, 2.0)

    # Lush rounded canopy puffs mixing spring emerald leaves & abundant layered pink peach blossoms!
    puffs = []
    for _ in range(38):
        ang = rng.uniform(0.0, math.tau)
        dist = 36.0 * math.sqrt(rng.uniform(0.02, 0.96))
        px = 62.0 + math.cos(ang) * dist * 1.15
        py = 44.0 + math.sin(ang) * dist * 0.78
        puffs.append((py, px, rng.uniform(9.5, 16.5), rng.random() < 0.24))
    puffs.sort(key=lambda p: -p[0])

    for py, px, rad, is_leaf in puffs:
        dx, dy = xx - px, yy - py
        d = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)
        m = (d <= rad * (1.0 + 0.16 * np.cos(ang * 6.0 + px))) & (xx >= 3) & (xx < g - 3) & (yy >= 3) & (yy < g - 3)
        if np.any(m):
            lit = np.clip(
                0.52 - (dy[m] / (rad * 1.4)) * 0.42 - (dx[m] / (rad * 2.0)) * 0.18 + (1.0 - py / 80.0) * 0.26 + (_hash2d(xx[m], yy[m], 7331) - 0.5) * 0.16,
                0.0,
                0.999,
            )
            rgb[m] = _pick(leaf_ramp if is_leaf else blossom_ramp, lit)
            alpha[m] = 255

    _draw_root_tuft(rgb, alpha, 64.0, base_y, 16.0, 7351)
    _outline_2d(rgb, alpha, (56, 28, 36))
    return _upscale_2x_nearest(rgb, alpha)


def _paint_sprite_bush() -> np.ndarray:
    """Lush scalloped mossy Jiangnan shrub cluster with tiny cream-gold blossoms (128 -> 256px RGBA)."""
    g = 128
    yy, xx = np.mgrid[0:g, 0:g]
    rgb = np.zeros((g, g, 3), dtype=np.uint8)
    alpha = np.zeros((g, g), dtype=np.uint8)
    rng = np.random.default_rng(7411)
    ramp = np.array([[22, 42, 20], [36, 66, 28], [52, 90, 36], [74, 116, 46], [100, 142, 58]], dtype=np.uint8)

    puffs = []
    for _ in range(30):
        px = 64.0 + rng.uniform(-38.0, 38.0)
        py = 114.0 - rng.uniform(6.0, 42.0) * (1.0 - 0.45 * abs(px - 64.0) / 40.0)
        puffs.append((py, px, rng.uniform(10.0, 17.5)))
    puffs.sort(key=lambda p: -p[0])

    for py, px, rad in puffs:
        dx, dy = xx - px, yy - py
        d = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)
        m = (d <= rad * (1.0 + 0.18 * np.cos(ang * 7.0 + px))) & (xx >= 3) & (xx < g - 3) & (yy >= 10) & (yy < g - 3)
        if np.any(m):
            lit = np.clip(0.54 - (dy[m] / (rad * 1.4)) * 0.42 + (116.0 - py) / 70.0 * 0.28, 0.0, 0.999)
            rgb[m] = _pick(ramp, lit)
            alpha[m] = 255

    # Tiny warm cream-gold blossoms nestled on top of bush
    for _ in range(14):
        fx, fy = int(rng.uniform(28, 100)), int(rng.uniform(72, 108))
        if alpha[fy, fx] > 0:
            rgb[fy - 1 : fy + 1, fx - 1 : fx + 1] = [232, 214, 140]
    _outline_2d(rgb, alpha, (18, 32, 16))
    return _upscale_2x_nearest(rgb, alpha)


def _paint_sprite_reeds() -> np.ndarray:
    """Graceful waterside cattail reeds & swaying sedge blades (128 -> 256px RGBA)."""
    g = 128
    rgb = np.zeros((g, g, 3), dtype=np.uint8)
    alpha = np.zeros((g, g), dtype=np.uint8)
    rng = np.random.default_rng(7507)
    blade_ramp = np.array([[26, 48, 22], [44, 76, 30], [66, 104, 40], [92, 130, 52]], dtype=np.uint8)
    base_y = g - 3

    for i in range(28):
        bx = 26.0 + (i / 27.0) * 76.0 + rng.uniform(-2.0, 2.0)
        h_px = rng.uniform(42.0, 88.0)
        sway = rng.uniform(-16.0, 16.0)
        is_cattail = (i % 6 == 2) and h_px > 62.0
        for s in range(int(h_px)):
            t = s / h_px
            px = int(round(bx + sway * (t ** 1.8)))
            py = int(round(base_y - s))
            w = 2 if t < 0.4 else 1
            if 3 <= px < g - 4 and 4 <= py < g - 1:
                col = blade_ramp[min(3, int(0.4 + t * 3.2))]
                rgb[py, px : px + w] = col
                alpha[py, px : px + w] = 255
        if is_cattail:
            # Classic warm brown cattail seed head near upper tip!
            for s in range(int(h_px * 0.72), int(h_px * 0.90)):
                t = s / h_px
                px = int(round(bx + sway * (t ** 1.8)))
                py = int(round(base_y - s))
                if 4 <= px < g - 4 and 4 <= py < g - 2:
                    rgb[py, px - 1 : px + 2] = [94, 58, 34]
                    rgb[py, px] = [122, 78, 46]
                    alpha[py, px - 1 : px + 2] = 255

    _outline_2d(rgb, alpha, (18, 32, 16))
    return _upscale_2x_nearest(rgb, alpha)


def _paint_sprite_wildflowers() -> np.ndarray:
    """Low lush meadow grass blades & colorful tiny Jiangnan wildflowers (128 -> 256px RGBA)."""
    g = 128
    rgb = np.zeros((g, g, 3), dtype=np.uint8)
    alpha = np.zeros((g, g), dtype=np.uint8)
    rng = np.random.default_rng(7603)
    blade_ramp = np.array([[32, 54, 24], [52, 82, 32], [74, 110, 42], [98, 136, 54]], dtype=np.uint8)
    flower_cols = [(236, 206, 98), (242, 238, 224), (218, 152, 168), (162, 184, 226)]
    base_y = g - 3

    tips = []
    for i in range(34):
        bx = 22.0 + (i / 33.0) * 84.0 + rng.uniform(-2.0, 2.0)
        h_px = rng.uniform(22.0, 46.0)
        sway = rng.uniform(-9.0, 9.0)
        for s in range(int(h_px)):
            t = s / h_px
            px = int(round(bx + sway * (t * t)))
            py = int(round(base_y - s))
            if 3 <= px < g - 3 and 12 <= py < g - 1:
                rgb[py, px] = blade_ramp[min(3, int(0.3 + t * 3.4))]
                alpha[py, px] = 255
        if i % 2 == 0:
            tips.append((int(round(bx + sway)), int(round(base_y - h_px)), flower_cols[i % len(flower_cols)]))

    for fx, fy, col in tips:
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                if abs(dx) + abs(dy) <= 2 and 4 <= fx + dx < g - 4 and 4 <= fy + dy < g - 4:
                    rgb[fy + dy, fx + dx] = col
                    alpha[fy + dy, fx + dx] = 255
        if 4 <= fx < g - 4 and 4 <= fy < g - 4:
            rgb[fy, fx] = [246, 222, 114]

    _outline_2d(rgb, alpha, (22, 38, 18))
    return _upscale_2x_nearest(rgb, alpha)


def _paint_sprite_river_stone() -> np.ndarray:
    """Painterly 2D pixel-art mossy brook stone cluster (128 -> 256px RGBA, WS natural stream accents)."""
    g = 128
    yy, xx = np.mgrid[0:g, 0:g]
    rgb = np.zeros((g, g, 3), dtype=np.uint8)
    alpha = np.zeros((g, g), dtype=np.uint8)
    rock_ramp = np.array([[42, 43, 39], [66, 67, 60], [90, 90, 80], [114, 112, 98], [138, 134, 116]], dtype=np.uint8)
    moss_ramp = np.array([[42, 64, 26], [62, 88, 36], [84, 112, 46]], dtype=np.uint8)

    stones = [(64.0, 102.0, 34.0, 22.0, 11), (36.0, 110.0, 22.0, 15.0, 23), (92.0, 111.0, 20.0, 14.0, 37)]
    for cx, cy, rx, ry, seed in stones:
        dx, dy = (xx - cx) / rx, (yy - cy) / ry
        d = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)
        shape = 1.0 + 0.12 * np.cos(ang * 3.0 + seed) + 0.08 * np.sin(ang * 5.0 - seed)
        m = (d <= shape) & (yy <= g - 3) & (xx >= 4) & (xx < g - 4)
        if np.any(m):
            lit = np.clip(0.56 - dy[m] * 0.42 - dx[m] * 0.22 + (_hash2d(xx[m] // 2, yy[m] // 2, seed) - 0.5) * 0.20, 0.0, 0.999)
            rgb[m] = _pick(rock_ramp, lit)
            alpha[m] = 255
            # Wet darkened waterline along lower 30% of stone
            wet = m & (yy > cy + ry * 0.35)
            rgb[wet] = (rgb[wet].astype(np.float32) * 0.62).astype(np.uint8)
            # Soft olive moss crown on upper portion
            moss_m = m & (dy < -0.25) & (_smooth_tile_noise(g, g, 8, seed + 5) > 0.45)
            rgb[moss_m] = _pick(moss_ramp, np.clip(0.45 - dy[moss_m] * 0.5, 0.0, 0.999))

    _outline_2d(rgb, alpha, (28, 30, 26))
    return _upscale_2x_nearest(rgb, alpha)


# ---------------------------------------------------------------------------
# 3. Extra Architecture Trim Painters for the 17 ws_modular GLBs
# ---------------------------------------------------------------------------
def _paint_dressed_bridge_stone(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    """Warm weathered cut limestone blocks for stone arch bridges, well masonry & parapets."""
    yy, xx = np.mgrid[0:h, 0:w]
    row_h, col_w = 24, 42
    row_id = yy // row_h
    ry = yy % row_h
    sx = (xx + (row_id % 2) * 21) % w
    col_id = sx // col_w
    rx = sx % col_w
    rnd = _hash2d(col_id, row_id, 401)
    tex = _fbm(w, h, 409)
    mortar = (rx <= 1) | (rx >= col_w - 1) | (ry <= 1) | (ry >= row_h - 1)
    hi = (~mortar) & ((ry <= 3) | (rx <= 3))
    sh = (~mortar) & ((ry >= row_h - 3) | (rx >= col_w - 3))
    ramp = np.array([[46, 43, 35], [78, 72, 58], [104, 96, 78], [126, 116, 94], [146, 135, 110], [164, 152, 124]], dtype=np.uint8)
    rgb = _pick(ramp[1:5], np.clip(0.24 + 0.42 * rnd + 0.24 * tex, 0.0, 0.999))
    height = np.clip(0.60 + 0.18 * rnd + 0.12 * tex, 0.0, 1.0)
    rgb[hi] = ramp[5]
    rgb[sh] = ramp[1]
    rgb[mortar] = ramp[0]
    height[hi] = 0.92
    height[mortar] = 0.12
    moss = (tex > 0.66) & (mortar | (ry <= 3))
    rgb[moss] = [62, 84, 36]
    rgb = _contact_ao(rgb, ao_px=38, min_mult=0.52, seed=419)
    return rgb, height


def _paint_courtyard_plaster_wall(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    """Warm aged ochre-cream Jiangnan plastered courtyard wall over rustic stone dado + contact AO."""
    yy, xx = np.mgrid[0:h, 0:w]
    n = _fbm(w, h, 431)
    pl_ramp = np.array([[114, 105, 86], [134, 124, 102], [150, 140, 116], [166, 156, 130]], dtype=np.uint8)
    rgb = _pick(pl_ramp, np.clip(0.28 + 0.56 * n + _bayer4(h, w) * 0.05, 0.0, 0.999))
    height = np.clip(0.50 + 0.16 * n, 0.0, 1.0)
    # Bottom 68px stone plinth dado
    st_rgb, st_h = _paint_dressed_bridge_stone(w, 128)
    dado_y = h - 68
    rgb[dado_y:, :] = st_rgb[:68, :]
    height[dado_y:, :] = st_h[:68, :]
    # Subtle eave shadow along top 16px + dark walnut horizontal dado stringcourse
    rgb[yy < 14] = (rgb[yy < 14].astype(np.float32) * 0.72).astype(np.uint8)
    rgb[(yy >= dado_y - 4) & (yy < dado_y + 2)] = [66, 56, 44]
    height[(yy >= dado_y - 4) & (yy < dado_y + 2)] = 0.86
    rgb = _contact_ao(rgb, ao_px=42, min_mult=0.50, seed=439)
    return rgb, height


def _paint_tent_hemp(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    """Weathered ochre-hemp outlaw tent canvas with stitched seams & patch repairs."""
    yy, xx = np.mgrid[0:h, 0:w]
    n = _fbm(w, h, 461)
    weave = (((xx // 2) + (yy // 2)) % 2).astype(np.float32) * 0.08
    ramp = np.array([[76, 62, 44], [102, 85, 60], [126, 107, 76], [148, 127, 92]], dtype=np.uint8)
    rgb = _pick(ramp, np.clip(0.26 + 0.52 * n + weave, 0.0, 0.999))
    height = np.clip(0.48 + 0.22 * n, 0.0, 1.0)
    seam = ((xx % 64) == 0) | ((yy % 64) == 0)
    rgb[seam] = ramp[0]
    height[seam] = 0.22
    # Stitched darker patch accent
    patch = (xx >= 70) & (xx < 126) & (yy >= 72) & (yy < 124)
    rgb[patch] = (rgb[patch].astype(np.float32) * 0.80).astype(np.uint8)
    rgb = _contact_ao(rgb, ao_px=32, min_mult=0.58, seed=467)
    return rgb, height


def _paint_campfire_embers(w: int, h: int) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Glowing red-orange campfire embers & dark ash mound (emissive mapped!)."""
    yy, xx = np.mgrid[0:h, 0:w]
    cx = (xx - w * 0.5) / (w * 0.5)
    cy = (yy - h * 0.5) / (h * 0.5)
    rad = np.sqrt(cx * cx + cy * cy)
    n = _fbm(w, h, 491)
    heat = np.clip(1.05 - rad * 0.95 + (n - 0.5) * 0.45, 0.0, 0.999)
    ramp = np.array(
        [
            [36, 30, 28],     # cool charcoal ash
            [74, 34, 24],     # dull ember
            [168, 52, 22],    # glowing red coal
            [230, 108, 30],   # bright orange ember
            [255, 194, 78],   # hot yellow-gold core
        ],
        dtype=np.uint8,
    )
    rgb = _pick(ramp, heat)
    emissive = np.where((heat[:, :, None] > 0.38), rgb, np.zeros_like(rgb))
    height = np.clip(0.30 + 0.55 * n, 0.0, 1.0)
    return rgb, height, emissive


def _paint_plaque_gate(w: int, h: int) -> Tuple[np.ndarray, np.ndarray]:
    """Ornate aged black-lacquer & antique-gold village gate signboard."""
    yy, xx = np.mgrid[0:h, 0:w]
    rgb = np.full((h, w, 3), [30, 25, 22], dtype=np.uint8)
    height = np.full((h, w), 0.55, dtype=np.float32)
    outer = (xx < 10) | (xx >= w - 10) | (yy < 10) | (yy >= h - 10)
    gold_b = (((xx >= 14) & (xx <= 17)) | ((xx >= w - 18) & (xx <= w - 15))) & (yy >= 14) & (yy < h - 14)
    gold_h = (((yy >= 14) & (yy <= 17)) | ((yy >= h - 18) & (yy <= h - 15))) & (xx >= 14) & (xx < w - 14)
    rgb[outer] = [66, 46, 30]
    rgb[gold_b | gold_h] = [204, 162, 68]
    height[outer] = 0.90
    height[gold_b | gold_h] = 0.86
    # Stylized Jiangnan golden calligraphic brush emblem (3 bold balanced glyph medallions)
    for gx in (68, 128, 188):
        med = (np.abs(xx - gx) <= 18) & (np.abs(yy - 64) <= 24)
        strokes = med & (
            (np.abs(yy - 48) <= 3) | (np.abs(yy - 64) <= 3) | (np.abs(yy - 80) <= 3)
            | (np.abs(xx - gx) <= 3)
            | ((np.abs(xx - gx) >= 12) & (np.abs(yy - 64) <= 16))
        )
        rgb[strokes] = [224, 182, 78]
        height[strokes] = 0.90
    # Left crimson chop stamp
    seal = (xx >= 26) & (xx < 38) & (yy >= 48) & (yy < 76)
    rgb[seal] = [184, 44, 34]
    return rgb, height


def generate_jiangnan_starter_skin(skin_dir: Path = SKIN_DIR) -> Dict[str, Path]:
    """Generate all 16 decoupled Skin-Slot PNGs into `skin_dir`."""
    from PIL import Image
    import jiangnan_atlas as ja  # Reuse our proven WS-calibrated painters!

    skin_dir.mkdir(parents=True, exist_ok=True)
    out: Dict[str, Path] = {}

    # 1. Ground tiles (4 seamless 256x256 WS M_Ground_Inst #a49263 tiles)
    for name, fn in [
        ("ground_grass", ja._paint_ground_grass),
        ("ground_flagstone", ja._paint_ground_flagstone),
        ("ground_dirt", ja._paint_ground_dirt),
        ("ground_pebble", ja._paint_ground_pebble),
    ]:
        p = skin_dir / f"{name}.png"
        Image.fromarray(fn(256), mode="RGB").save(p, optimize=True)
        out[name] = p

    # 2. Multi-tier cliff wall & stone stairs (2 seamless 256x256 tiles)
    for name, arr in [
        ("cliff_wall", _paint_cliff_wall(256)),
        ("stair_stone", _paint_stair_stone(256)),
    ]:
        p = skin_dir / f"{name}.png"
        Image.fromarray(arr, mode="RGB").save(p, optimize=True)
        out[name] = p

    # 3. 2048x2048 Architecture/Props Trim-Sheet Atlases (arch_albedo, arch_normal, arch_emissive)
    albedo = np.full((ATLAS_SIZE, ATLAS_SIZE, 3), [86, 74, 56], dtype=np.uint8)
    normal = np.full((ATLAS_SIZE, ATLAS_SIZE, 3), [128, 128, 255], dtype=np.uint8)
    emissive = np.zeros((ATLAS_SIZE, ATLAS_SIZE, 3), dtype=np.uint8)

    def blit(name: str, rgb: np.ndarray, h_map: np.ndarray, em: np.ndarray | None = None, ns: float = 3.2) -> None:
        x, y, w, h = ARCH_ATLAS_REGIONS[name]
        assert rgb.shape == (h, w, 3), f"{name}: got {rgb.shape}, expected {(h, w, 3)}"
        albedo[y : y + h, x : x + w, :] = rgb
        normal[y : y + h, x : x + w, :] = _height_to_normal(h_map, strength=ns)
        if em is not None:
            emissive[y : y + h, x : x + w, :] = em

    # Row 0
    blit("roof_mossy_autumn_tiles", *ja._paint_mossy_slate_roof(512, 256, autumn_leaves=True), ns=3.8)
    blit("roof_slate_weathered", *ja._paint_mossy_slate_roof(256, 256, autumn_leaves=False), ns=3.6)
    blit("roof_eave_soffit", *ja._paint_roof_eave_soffit(256, 256), ns=3.2)
    blit("roof_ridge_rustic", *ja._paint_roof_ridge_rustic(512, 128), ns=3.4)
    blit("roof_rough_planks", *ja._paint_timber(512, 128, variant="rough_planks", plank_w=14), ns=3.2)
    blit("timber_walnut_aged", *ja._paint_timber(256, 256, variant="walnut", plank_w=16), ns=2.4)
    blit("timber_cedar_rustic", *ja._paint_timber(256, 256, variant="cedar", plank_w=16), ns=2.4)

    # Row 1
    wtw_rgb, wtw_h = ja._paint_timber(512, 256, variant="weathered_wall", plank_w=12)
    blit("wall_timber_weathered", _contact_ao(wtw_rgb, 48, 0.52, 531), wtw_h, ns=2.8)
    blit("awning_bamboo_thatch", *ja._paint_bamboo_thatch_awning(256, 256), ns=2.8)
    blit("window_bars_lit", *ja._paint_window_bars(128, 128, clerestory=False), ns=3.6)
    blit("window_clerestory_lit", *ja._paint_window_bars(128, 128, clerestory=True), ns=3.6)
    dl_rgb, dl_h, dl_em = ja._paint_rustic_door(128, 128, with_couplets=True)
    blit("door_lodge_rustic", _contact_ao(dl_rgb, 22, 0.58, 533), dl_h, dl_em, ns=3.4)
    dc_rgb, dc_h, dc_em = ja._paint_rustic_door(128, 128, with_couplets=False)
    blit("door_cottage_wood", _contact_ao(dc_rgb, 22, 0.58, 535), dc_h, dc_em, ns=3.4)
    blit("plaque_village_gate", *_paint_plaque_gate(256, 128), ns=3.0)
    blit("lantern_paper_warm", *ja._paint_lantern_paper_warm(128, 128), ns=2.4)
    blit("woodpile_log_ends", *ja._paint_woodpile_ends(128, 128), ns=3.8)
    blit("wood_planks_bridge", *ja._paint_timber(512, 256, variant="cedar", plank_w=12), ns=3.2)
    blit("terracotta_and_cloth", *ja._paint_terracotta_and_cloth(256, 256), ns=2.8)

    # Row 2
    blit("stone_bridge_dressed", *_paint_dressed_bridge_stone(512, 256), ns=3.6)
    blit("wall_courtyard_plaster", *_paint_courtyard_plaster_wall(512, 256), ns=2.6)
    blit("stone_foundation_rustic", *ja._paint_rustic_foundation_stone(512, 256), ns=3.6)
    blit("tent_hemp_cloth", *_paint_tent_hemp(256, 256), ns=2.4)
    pal_rgb, pal_h = ja._paint_bark(256, 256, kind="pine")
    blit("palisade_bark_stakes", _contact_ao(pal_rgb, 36, 0.54, 481), pal_h, ns=3.4)

    # Row 3
    blit("soil_tilled_garden", *ja._paint_soil_tilled(256, 256), ns=3.4)
    blit("carrot_orange_skin", *ja._paint_carrot_orange(256, 256), ns=2.6)
    leaf_n = _fbm(256, 256, 519)
    leaf_ramp = np.array([[24, 56, 22], [38, 84, 30], [56, 114, 40], [82, 144, 52]], dtype=np.uint8)
    blit("carrot_leaf_opaque", _pick(leaf_ramp, np.clip(0.24 + 0.62 * leaf_n, 0.0, 0.999)), 0.45 + 0.35 * leaf_n, ns=2.4)
    blit("campfire_embers_lit", *_paint_campfire_embers(256, 256), ns=3.0)
    wn = _fbm(256, 256, 523)
    w_ramp = np.array([[14, 52, 68], [22, 76, 94], [38, 108, 122], [72, 152, 154]], dtype=np.uint8)
    blit("well_water_deep", _pick(w_ramp, np.clip(0.25 + 0.58 * wn, 0.0, 0.999)), 0.45 + 0.25 * wn, ns=1.6)
    ml_rgb, ml_h = ja._paint_bark(256, 256, kind="mossy_log")
    blit("mossy_log_bark", _contact_ao(ml_rgb, 30, 0.56, 821), ml_h, ns=3.4)
    sb_rgb, sb_h = ja._paint_timber(256, 256, variant="cedar", plank_w=28)
    sb_rgb[:10, :] = (sb_rgb[:10, :].astype(np.float32) * 0.65).astype(np.uint8)
    sb_rgb[-10:, :] = (sb_rgb[-10:, :].astype(np.float32) * 0.65).astype(np.uint8)
    blit("signpost_board", sb_rgb, sb_h, ns=2.6)
    blit("porch_wood_deck", *ja._paint_timber(256, 256, variant="cedar", plank_w=14), ns=2.8)

    # Row 4..5
    blit("stone_arch_voussoir", *_paint_dressed_bridge_stone(512, 256), ns=3.6)
    bn = _fbm(256, 256, 557)
    b_ramp = np.array([[124, 30, 24], [158, 42, 30], [188, 56, 38], [212, 76, 50]], dtype=np.uint8)
    brgb = _pick(b_ramp, np.clip(0.26 + 0.56 * bn, 0.0, 0.999))
    brgb[:12, :] = [204, 162, 68]
    brgb[-12:, :] = [204, 162, 68]
    blit("shop_banner_crimson", brgb, 0.50 + 0.20 * bn, ns=1.8)
    blit("crate_and_burlap", *_paint_tent_hemp(256, 256), ns=2.6)
    ch_rgb, ch_h = ja._paint_bark(256, 256, kind="pine")
    blit("charred_wood_logs", (ch_rgb.astype(np.float32) * 0.42).astype(np.uint8), ch_h, ns=3.6)
    ir_n = _fbm(256, 256, 563)
    ir_ramp = np.array([[34, 36, 40], [50, 54, 58], [68, 72, 78], [88, 92, 98]], dtype=np.uint8)
    blit("iron_dark_metal", _pick(ir_ramp, np.clip(0.25 + 0.55 * ir_n, 0.0, 0.999)), 0.5 + 0.2 * ir_n, ns=2.0)
    blit("roof_tile_coping_dark", *ja._paint_mossy_slate_roof(512, 256, autumn_leaves=False), ns=3.6)
    blit("stone_parapet_trim", *_paint_dressed_bridge_stone(512, 256), ns=3.4)
    pl_n = _fbm(512, 256, 541)
    pl_ramp = np.array([[116, 106, 86], [134, 123, 100], [150, 139, 114], [166, 155, 128]], dtype=np.uint8)
    blit("wall_timber_plaster_trim", _contact_ao(_pick(pl_ramp, np.clip(0.28 + 0.54 * pl_n, 0.0, 0.999)), 84, 0.54, 547), 0.5 + 0.16 * pl_n, ns=1.6)

    for key, arr in [("arch_albedo", albedo), ("arch_normal", normal), ("arch_emissive", emissive)]:
        p = skin_dir / f"{key}.png"
        Image.fromarray(arr, mode="RGB").save(p, optimize=True)
        out[key] = p

    # 4. 9 Crisp Hand-Pixelated WS-Style 2D Foliage & Brook Stone Sprite Cards (256x256 RGBA, cornerA === 0!)
    sprites = {
        "tree_bamboo_a": _paint_sprite_bamboo(variant=0),
        "tree_bamboo_b": _paint_sprite_bamboo(variant=1),
        "tree_pine_a": _paint_sprite_pine(variant=0),
        "tree_pine_b": _paint_sprite_pine(variant=1),
        "tree_peach_a": _paint_sprite_peach(),
        "bush_cluster": _paint_sprite_bush(),
        "reeds_water": _paint_sprite_reeds(),
        "wildflowers": _paint_sprite_wildflowers(),
        "river_stone_2d": _paint_sprite_river_stone(),
    }
    for sname, rgba in sprites.items():
        # Hard assert cornerA === 0 on all 4 corners!
        corners = [int(rgba[0, 0, 3]), int(rgba[0, -1, 3]), int(rgba[-1, 0, 3]), int(rgba[-1, -1, 3])]
        assert all(c == 0 for c in corners), f"{sname} non-zero corner alpha: {corners}"
        p = skin_dir / f"{sname}.png"
        Image.fromarray(rgba, mode="RGBA").save(p, optimize=True)
        out[sname] = p

    return out


def render_skin_proof_sheet(skin_dir: Path, proof_path: Path) -> Path:
    """Composite all 16 jiangnan_starter Skin-Slot PNGs into a single labeled contact sheet for visual inspection."""
    from PIL import Image, ImageDraw, ImageFont

    tiles_order = [
        "ground_grass", "ground_flagstone", "ground_dirt", "ground_pebble", "cliff_wall", "stair_stone",
        "tree_bamboo_a", "tree_bamboo_b", "tree_pine_a", "tree_pine_b", "tree_peach_a", "bush_cluster",
        "reeds_water", "wildflowers", "river_stone_2d", "arch_albedo", "arch_normal", "arch_emissive",
    ]
    cw, ch, hh, pad = 256, 256, 24, 8
    cols = 6
    rows = math.ceil(len(tiles_order) / cols)
    sheet = Image.new("RGB", (pad + cols * (cw + pad), 42 + rows * (ch + hh + pad) + pad), (28, 32, 38))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()
    draw.text((12, 12), "jiangnan_starter Decoupled Skin-Slot Pack (18 files: 4 ground + 2 cliff/stair + 9 2D foliage sprites + 3 2048px arch atlases)", fill=(242, 224, 174), font=font)

    for idx, name in enumerate(tiles_order):
        r, c = idx // cols, idx % cols
        x0 = pad + c * (cw + pad)
        y0 = 42 + r * (ch + hh + pad)
        draw.rectangle([x0, y0, x0 + cw, y0 + hh], fill=(42, 48, 58))
        draw.text((x0 + 6, y0 + 6), f"{name}.png", fill=(235, 240, 248), font=font)
        im = Image.open(skin_dir / f"{name}.png")
        if im.mode == "RGBA":
            bg = Image.new("RGBA", im.size, (132, 154, 176, 255))
            im = Image.alpha_composite(bg, im).convert("RGB")
        else:
            im = im.convert("RGB")
        im = im.resize((cw, ch), Image.Resampling.NEAREST)
        sheet.paste(im, (x0, y0 + hh))

    proof_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(proof_path, optimize=True)
    return proof_path


if __name__ == "__main__":
    import sys

    script_dir = Path(__file__).resolve().parent
    if str(script_dir) not in sys.path:
        sys.path.insert(0, str(script_dir))
    res = generate_jiangnan_starter_skin(SKIN_DIR)
    for k, p in res.items():
        print(f"Generated {k:20s}: {p.name} ({p.stat().st_size:,} B)")
    proof = Path(r"C:\Users\hnkm0\.gemini\antigravity\brain\4ebfd4cb-ef92-4034-b3be-0fcdb15ee851\proofs\jiangnan_starter_skin_sheet.png")
    render_skin_proof_sheet(SKIN_DIR, proof)
    print(f"Skin proof sheet: {proof}")
