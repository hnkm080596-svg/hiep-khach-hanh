#!/usr/bin/env python3
"""
Wave 1 18C Song-Ming Pixel-Art Texture Generator for Du Tien Dao.

Generates all original dtd_*.png RGB prop atlases and RGBA spring flora cutout sheets
in public/assets/ws3d/original_kits/core_song_ming/textures/ honoring:
  - 18c-hd2d-environment-art-constitution.md (zero gradients, >=2px crisp pixel clustering,
    zero (0,0,0) pure black, binary 0/255 alpha on cutouts, eq0Fg >= 0.65).
"""

from __future__ import annotations

import math
import pathlib
import random
import sys
from typing import Iterable

from PIL import Image

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
TEX_DIR = REPO_ROOT / "public/assets/ws3d/original_kits/core_song_ming/textures"

TRANSPARENT = (0, 0, 0, 0)


def safe_rgb(c: tuple[int, int, int]) -> tuple[int, int, int]:
    """Clamp RGB away from pure (0,0,0) and magenta (255,0,255)."""
    r, g, b = (max(20, min(252, int(v))) for v in c)
    if r >= 230 and g <= 25 and b >= 230:
        g = 36
    return (r, g, b)


def px_rect(
    img: Image.Image,
    x0: int,
    y0: int,
    x1: int,
    y1: int,
    color: tuple[int, ...],
    snap: int = 2,
) -> None:
    """Fill an integer pixel rectangle snapped cleanly to avoid 1px blur noise."""
    sx0 = max(0, (int(x0) // snap) * snap)
    sy0 = max(0, (int(y0) // snap) * snap)
    sx1 = min(img.width, max(sx0 + snap, ((int(x1) + snap - 1) // snap) * snap))
    sy1 = min(img.height, max(sy0 + snap, ((int(y1) + snap - 1) // snap) * snap))
    if img.mode == "RGBA":
        c = (*safe_rgb(color[:3]), 255 if (len(color) < 4 or color[3] >= 128) else 0)
    else:
        c = safe_rgb(color[:3])
    pix = img.load()
    for yy in range(sy0, sy1):
        for xx in range(sx0, sx1):
            pix[xx, yy] = c


def px_block(
    img: Image.Image,
    gx: int,
    gy: int,
    color: tuple[int, ...],
    step: int = 2,
    w_blocks: int = 1,
    h_blocks: int = 1,
) -> None:
    """Draw a crisp step*step aligned pixel block."""
    x0 = gx * step
    y0 = gy * step
    x1 = x0 + w_blocks * step
    y1 = y0 + h_blocks * step
    if x1 <= 0 or y1 <= 0 or x0 >= img.width or y0 >= img.height:
        return
    x0 = max(0, x0)
    y0 = max(0, y0)
    x1 = min(img.width, x1)
    y1 = min(img.height, y1)
    if img.mode == "RGBA":
        c = (*safe_rgb(color[:3]), 255 if (len(color) < 4 or color[3] >= 128) else 0)
    else:
        c = safe_rgb(color[:3])
    pix = img.load()
    for yy in range(y0, y1):
        for xx in range(x0, x1):
            pix[xx, yy] = c


def px_circle(
    img: Image.Image,
    cx: int,
    cy: int,
    radius: float,
    color: tuple[int, ...],
    step: int = 2,
) -> None:
    """Draw a stepped pixel circle snapped to 2x2 grid."""
    r2 = radius * radius
    gx0 = int((cx - radius - step) // step)
    gx1 = int((cx + radius + step) // step)
    gy0 = int((cy - radius - step) // step)
    gy1 = int((cy + radius + step) // step)
    for gy in range(gy0, gy1 + 1):
        for gx in range(gx0, gx1 + 1):
            bx = gx * step + step * 0.5
            by = gy * step + step * 0.5
            if (bx - cx) ** 2 + (by - cy) ** 2 <= r2:
                px_block(img, gx, gy, color, step=step)


def px_line(
    img: Image.Image,
    x0: int,
    y0: int,
    x1: int,
    y1: int,
    color: tuple[int, ...],
    thickness: int = 2,
    step: int = 2,
) -> None:
    """Draw crisp stepped pixel line."""
    dist = max(1, int(math.hypot(x1 - x0, y1 - y0)))
    r = max(1.0, thickness * 0.5)
    for i in range(0, dist + 1):
        t = i / dist
        px = int(round(x0 + (x1 - x0) * t))
        py = int(round(y0 + (y1 - y0) * t))
        if r <= 1.2:
            px_block(img, px // step, py // step, color, step=step)
        else:
            px_circle(img, px, py, r, color, step=step)


def fill_slate_rock(
    img: Image.Image,
    x0: int,
    y0: int,
    w: int,
    h: int,
    seed: int,
    with_ore: bool = False,
) -> None:
    """Paint dark Song-Ming fractured ironstone/slate with optional metallic veins."""
    rng = random.Random(seed)
    base_pal = [(62, 66, 76), (76, 80, 92), (94, 98, 112), (48, 52, 60)]
    px_rect(img, x0, y0, x0 + w, y0 + h, base_pal[0])
    # Craggy faceted stone patches
    for _ in range(95):
        bw = rng.choice([6, 8, 12, 16, 20])
        bh = rng.choice([4, 6, 8, 12])
        bx = x0 + rng.randrange(0, max(2, w - bw), 2)
        by = y0 + rng.randrange(0, max(2, h - bh), 2)
        col = rng.choice(base_pal)
        px_rect(img, bx, by, bx + bw, by + bh, col)
        # Top edge highlight & bottom chisel crack
        px_rect(img, bx, by, bx + bw, by + 2, (112, 118, 132))
        px_rect(img, bx, by + bh - 2, bx + bw, by + bh, (36, 38, 46))
    # Diagonal fracture seams
    for sx, sy, ex, ey in [
        (x0 + 8, y0 + 22, x0 + w - 14, y0 + 64),
        (x0 + 18, y0 + 74, x0 + w - 8, y0 + h - 18),
        (x0 + 44, y0 + 8, x0 + 22, y0 + h - 10),
    ]:
        px_line(img, sx, sy, ex, ey, (34, 36, 44), thickness=3)
    if with_ore:
        vein_specs = [
            (x0 + 12, y0 + 18, x0 + 108, y0 + 54, (236, 188, 72), (178, 126, 36)),  # gold
            (x0 + 22, y0 + 66, x0 + 116, y0 + 102, (216, 120, 62), (146, 74, 34)),  # copper
            (x0 + 14, y0 + 96, x0 + 98, y0 + 118, (152, 186, 212), (92, 124, 152)),  # iron
        ]
        for sx, sy, ex, ey, hi, mid in vein_specs:
            px_line(img, sx, sy, ex, ey, (34, 36, 44), thickness=6)
            px_line(img, sx, sy, ex, ey, mid, thickness=4)
            px_line(img, sx + 2, sy - 1, ex - 2, ey - 1, hi, thickness=2)
        for _ in range(18):
            ox = x0 + rng.randrange(10, w - 12, 2)
            oy = y0 + rng.randrange(10, h - 12, 2)
            col = rng.choice([(244, 206, 94), (224, 134, 72), (168, 202, 224)])
            px_rect(img, ox, oy, ox + 4, oy + 4, col)


def fill_wood_grain(
    img: Image.Image,
    x0: int,
    y0: int,
    w: int,
    h: int,
    pal: tuple[tuple[int, int, int], tuple[int, int, int], tuple[int, int, int], tuple[int, int, int]],
    plank_h: int = 16,
    seed: int = 11,
) -> None:
    """Paint crisp Song-Ming horizontal plank wood grain."""
    rng = random.Random(seed)
    dark, mid, lit, seam = pal
    px_rect(img, x0, y0, x0 + w, y0 + h, mid)
    for py in range(y0, y0 + h, plank_h):
        px_rect(img, x0, py, x0 + w, py + plank_h, mid if (py // plank_h) % 2 == 0 else lit)
        px_rect(img, x0, py, x0 + w, py + 2, lit)
        px_rect(img, x0, py + plank_h - 2, x0 + w, py + plank_h, seam)
        for _ in range(16):
            gx = x0 + rng.randrange(0, max(2, w - 14), 2)
            gy = py + rng.randrange(2, max(4, plank_h - 4), 2)
            gw = rng.choice([8, 12, 18, 24])
            px_rect(img, gx, gy, min(x0 + w, gx + gw), gy + 2, rng.choice([dark, lit]))


def fill_woven_basket(img: Image.Image, x0: int, y0: int, w: int, h: int, warm: bool = True) -> None:
    """Crisp checker bamboo basket weave."""
    c_a = (176, 134, 74) if warm else (110, 96, 74)
    c_b = (140, 100, 50) if warm else (82, 70, 54)
    c_hi = (204, 162, 98) if warm else (132, 118, 92)
    c_dk = (92, 62, 32) if warm else (54, 46, 38)
    for y in range(y0, y0 + h, 4):
        row = (y - y0) // 4
        for x in range(x0, x0 + w, 8):
            col = (x - x0) // 8
            if (row + col) % 2 == 0:
                px_rect(img, x, y, x + 8, y + 4, c_a)
                px_rect(img, x, y, x + 6, y + 2, c_hi)
            else:
                px_rect(img, x, y, x + 8, y + 4, c_b)
                px_rect(img, x, y + 2, x + 8, y + 4, c_dk)


def build_ore_vein_texture() -> None:
    img = Image.new("RGB", (256, 256), safe_rgb((52, 56, 66)))
    fill_slate_rock(img, 0, 0, 128, 128, seed=101, with_ore=False)
    fill_slate_rock(img, 128, 0, 128, 128, seed=202, with_ore=True)
    # BL: top basket weave, bottom crushed ore chunks
    fill_woven_basket(img, 0, 128, 128, 64, warm=True)
    px_rect(img, 0, 192, 128, 256, (58, 56, 62))
    rng = random.Random(303)
    for _ in range(55):
        ox = rng.randrange(4, 116, 2)
        oy = rng.randrange(194, 246, 2)
        col = rng.choice([(236, 190, 74), (204, 140, 44), (218, 122, 62), (148, 178, 204), (88, 94, 108)])
        px_rect(img, ox, oy, ox + 8, oy + 6, col)
    # BR: forged iron pickhead + wood handle
    px_rect(img, 128, 128, 256, 192, (74, 80, 92))
    for y in range(132, 188, 8):
        px_rect(img, 132, y, 252, y + 4, (118, 126, 140))
        px_rect(img, 132, y + 4, 252, y + 6, (52, 58, 68))
    fill_wood_grain(img, 128, 192, 128, 64, ((88, 56, 34), (124, 82, 48), (154, 108, 66), (62, 38, 22)), 16, 404)
    img.save(TEX_DIR / "dtd_ore_vein_rock.png")


def build_y_thuat_texture() -> None:
    img = Image.new("RGB", (256, 256), safe_rgb((96, 74, 48)))
    # TL: Warm bronze 3-legged alchemy cauldron with cloud band ornament
    px_rect(img, 0, 0, 128, 128, (152, 112, 54))
    for y in range(0, 128, 16):
        px_rect(img, 0, y, 128, y + 4, (194, 152, 76))
        px_rect(img, 0, y + 12, 128, y + 16, (108, 76, 36))
    # Archaic cloud frieze band across center
    px_rect(img, 0, 48, 128, 80, (124, 88, 42))
    for x in range(4, 124, 16):
        px_rect(img, x, 54, x + 12, 62, (222, 182, 92))
        px_rect(img, x + 2, 64, x + 10, 74, (222, 182, 92))
        px_rect(img, x + 12, 58, x + 16, 68, (176, 136, 62))
    # TR: Warm brick hearth + bright glowing hearth embers + simmering medicine liquid
    fill_wood_grain(img, 128, 0, 128, 64, ((96, 62, 48), (126, 82, 62), (148, 102, 78), (64, 40, 32)), 16, 111)
    # Embers (128..192, 64..128)
    px_rect(img, 128, 64, 192, 128, (54, 28, 22))
    rng = random.Random(212)
    for _ in range(44):
        ex = rng.randrange(130, 186, 2)
        ey = rng.randrange(66, 120, 2)
        px_rect(img, ex, ey, ex + 6, ey + 6, rng.choice([(242, 118, 34), (250, 188, 62), (208, 66, 26)]))
    # Simmering amber herbal tea (192..256, 64..128)
    px_rect(img, 192, 64, 256, 128, (168, 104, 34))
    px_circle(img, 224, 96, 20, (206, 146, 54))
    px_circle(img, 224, 96, 10, (234, 184, 82))
    # BL: Bamboo basket + vibrant fresh green herbs & crimson goji
    fill_woven_basket(img, 0, 128, 128, 64, warm=True)
    px_rect(img, 0, 192, 128, 256, (56, 118, 52))
    for _ in range(42):
        hx = rng.randrange(4, 118, 2)
        hy = rng.randrange(194, 248, 2)
        px_rect(img, hx, hy, hx + 8, hy + 4, rng.choice([(82, 166, 68), (118, 198, 92), (42, 92, 40)]))
    for _ in range(14):
        bx = rng.randrange(8, 118, 2)
        by = rng.randrange(198, 246, 2)
        px_rect(img, bx, by, bx + 4, by + 4, (214, 62, 54))
    # BR: Warm cream celadon medicine jars + slatted pine bench wood
    px_rect(img, 128, 128, 192, 192, (206, 202, 178))
    px_rect(img, 128, 142, 192, 152, (164, 174, 146))
    px_rect(img, 142, 156, 178, 180, (192, 58, 48))
    px_rect(img, 150, 162, 170, 174, (234, 220, 184))
    # Clay teapot ceramic (192..256, 128..192)
    px_rect(img, 192, 128, 256, 192, (158, 86, 52))
    px_rect(img, 192, 144, 256, 152, (196, 118, 72))
    fill_wood_grain(img, 128, 192, 128, 64, ((112, 74, 42), (146, 102, 58), (174, 128, 76), (78, 50, 28)), 16, 505)
    img.save(TEX_DIR / "dtd_y_thuat_lo_dan.png")


def build_doc_thuat_texture() -> None:
    img = Image.new("RGB", (256, 256), safe_rgb((36, 34, 44)))
    # TL: Obsidian black-iron cauldron + cold rivets + purple lacquer bands
    px_rect(img, 0, 0, 128, 128, (46, 44, 58))
    for y in range(0, 128, 16):
        px_rect(img, 0, y, 128, y + 2, (74, 72, 92))
        px_rect(img, 0, y + 12, 128, y + 16, (28, 26, 36))
    px_rect(img, 0, 48, 128, 78, (64, 42, 82))
    for x in range(6, 124, 16):
        px_rect(img, x, 56, x + 8, 70, (112, 76, 144))
    # TR: Vivid emerald-violet bubbling toxin liquid + cold violet coals
    px_rect(img, 128, 0, 256, 64, (28, 134, 82))
    px_circle(img, 172, 32, 24, (56, 212, 114))
    px_circle(img, 172, 32, 12, (148, 244, 154))
    px_circle(img, 224, 32, 18, (146, 64, 208))
    px_circle(img, 224, 32, 8, (208, 132, 246))
    px_rect(img, 128, 64, 256, 128, (34, 26, 48))
    rng = random.Random(606)
    for _ in range(40):
        px = rng.randrange(132, 248, 2)
        py = rng.randrange(68, 120, 2)
        px_rect(img, px, py, px + 6, py + 4, rng.choice([(132, 56, 198), (58, 192, 112), (96, 42, 148)]))
    # BL: Dark glazed toxin gourds & sealed black jars with crimson talisman
    px_rect(img, 0, 128, 128, 192, (58, 38, 66))
    px_rect(img, 0, 148, 128, 168, (176, 36, 46))
    px_rect(img, 18, 152, 42, 164, (226, 186, 86))
    px_rect(img, 76, 152, 102, 164, (226, 186, 86))
    px_rect(img, 0, 192, 128, 256, (32, 36, 42))
    px_rect(img, 0, 210, 128, 222, (86, 176, 102))
    # BR: Violet toxic herbs + stained basalt mortar + charred dark wood rack
    px_rect(img, 128, 128, 192, 192, (48, 34, 62))
    for _ in range(30):
        hx = rng.randrange(132, 186, 2)
        hy = rng.randrange(132, 184, 2)
        px_rect(img, hx, hy, hx + 6, hy + 4, rng.choice([(148, 68, 196), (188, 108, 228), (64, 126, 82)]))
    fill_slate_rock(img, 192, 128, 64, 64, seed=707, with_ore=False)
    px_circle(img, 224, 160, 14, (114, 58, 154))
    fill_wood_grain(img, 128, 192, 128, 64, ((44, 34, 38), (64, 48, 52), (82, 64, 68), (28, 22, 26)), 16, 808)
    img.save(TEX_DIR / "dtd_doc_thuat_cauldron.png")


def build_cam_dai_texture() -> None:
    img = Image.new("RGB", (256, 256), safe_rgb((92, 46, 34)))
    # TL: Warm Zitan / Rosewood grain
    fill_wood_grain(img, 0, 0, 128, 128, ((78, 36, 28), (108, 50, 36), (134, 68, 48), (54, 24, 20)), 16, 909)
    # TR: Dark Chestnut-Lacquer Guqin Soundboard + 7 gold-silk strings + 13 ivory Huy inlays
    px_rect(img, 128, 0, 256, 128, (48, 28, 24))
    px_rect(img, 132, 6, 252, 122, (68, 38, 30))
    # Jade bridge & tail nut
    px_rect(img, 140, 10, 148, 118, (88, 152, 108))
    px_rect(img, 240, 14, 246, 114, (166, 128, 68))
    # 7 crisp silk strings
    for s in range(7):
        sy = 24 + s * 12
        px_rect(img, 142, sy, 244, sy + 2, (236, 202, 116))
    # 13 ivory Huy marker dots
    for h_idx in range(13):
        hx = 152 + h_idx * 7
        px_rect(img, hx, 16, hx + 2, 18, (242, 234, 212))
    # BL: Woven stool rattan & cushion + crimson tassel
    fill_woven_basket(img, 0, 128, 128, 96, warm=True)
    px_rect(img, 0, 224, 128, 256, (168, 42, 42))
    px_rect(img, 0, 232, 128, 240, (214, 174, 78))
    # BR: Patinated bronze incense burner & white ash
    px_rect(img, 128, 128, 256, 192, (148, 114, 58))
    px_rect(img, 128, 144, 256, 156, (186, 148, 76))
    px_rect(img, 128, 192, 256, 256, (192, 188, 176))
    px_circle(img, 192, 224, 12, (224, 96, 44))
    img.save(TEX_DIR / "dtd_cam_dai_guqin.png")


def build_ky_ban_texture() -> None:
    img = Image.new("RGB", (256, 256), safe_rgb((138, 134, 126)))
    # TL: Carved Song light courtyard stone for table pedestal & drum stools
    fill_wood_grain(img, 0, 0, 128, 128, ((116, 112, 106), (142, 138, 130), (168, 164, 154), (88, 86, 80)), 16, 121)
    # TR: 15x15 Golden Kaya Wood Go Board! (128..255, 0..127)
    px_rect(img, 128, 0, 256, 128, (184, 140, 76))
    px_rect(img, 134, 6, 250, 122, (218, 172, 98))
    # 15 crisp 2px grid lines spaced by 8px inside 136..248
    for idx in range(15):
        pos = 136 + idx * 8
        px_rect(img, pos, 8, pos + 2, 122, (64, 44, 28))
        px_rect(img, 136, pos - 128 + 8, 250, pos - 128 + 10, (64, 44, 28))
    # Mid-game Go stones cleanly placed on intersections
    black_stones = [(3, 3), (3, 11), (5, 4), (6, 7), (9, 4), (10, 8), (11, 10), (4, 9), (8, 11)]
    white_stones = [(3, 4), (4, 3), (10, 3), (11, 4), (7, 7), (8, 8), (9, 10), (5, 10), (11, 11)]
    for gx, gy in black_stones:
        cx, cy = 136 + gx * 8, 8 + gy * 8
        px_rect(img, cx - 2, cy - 2, cx + 4, cy + 4, (32, 32, 38))
    for gx, gy in white_stones:
        cx, cy = 136 + gx * 8, 8 + gy * 8
        px_rect(img, cx - 2, cy - 2, cx + 4, cy + 4, (238, 234, 224))
    # BL: Black Go bowl & White Go bowl textures
    px_rect(img, 0, 128, 64, 192, (48, 34, 30))
    px_circle(img, 32, 160, 20, (32, 32, 38))
    px_rect(img, 64, 128, 128, 192, (132, 82, 46))
    px_circle(img, 96, 160, 20, (236, 232, 222))
    px_rect(img, 0, 192, 128, 256, (108, 106, 100))
    # BR: Drum-stool lotus top medallion
    px_rect(img, 128, 128, 256, 256, (154, 150, 140))
    px_circle(img, 192, 192, 46, (128, 124, 116))
    px_circle(img, 192, 192, 32, (176, 170, 158))
    px_circle(img, 192, 192, 14, (140, 136, 126))
    img.save(TEX_DIR / "dtd_ky_ban_table.png")


def build_noi_cong_texture() -> None:
    img = Image.new("RGB", (256, 256), safe_rgb((104, 112, 122)))
    # TL: Stepped octagonal Song bluestone masonry
    fill_wood_grain(img, 0, 0, 128, 128, ((84, 92, 102), (108, 118, 128), (132, 142, 152), (62, 68, 78)), 16, 131)
    # TR: Woven Golden Rush Meditation Cushion (Bo Doan) - golden straw dominates, crisp crimson trim
    px_rect(img, 128, 0, 256, 128, (206, 156, 62))
    px_circle(img, 192, 64, 58, (172, 48, 44))
    px_circle(img, 192, 64, 52, (204, 152, 58))
    px_circle(img, 192, 64, 40, (226, 178, 76))
    px_circle(img, 192, 64, 26, (238, 198, 96))
    px_circle(img, 192, 64, 12, (214, 164, 70))
    # BL: Patinated bronze incense burner
    px_rect(img, 0, 128, 128, 192, (142, 108, 54))
    px_rect(img, 0, 146, 128, 158, (182, 142, 74))
    px_rect(img, 0, 192, 128, 256, (182, 178, 166))
    px_circle(img, 64, 224, 12, (236, 114, 46))
    # BR: Stone lantern lattice + warm lantern glow
    px_rect(img, 128, 128, 256, 256, (94, 102, 112))
    px_rect(img, 152, 152, 232, 232, (238, 184, 78))
    px_rect(img, 188, 152, 196, 232, (74, 80, 90))
    px_rect(img, 152, 188, 232, 196, (74, 80, 90))
    img.save(TEX_DIR / "dtd_noi_cong_dais.png")


def build_doc_sach_texture() -> None:
    img = Image.new("RGB", (256, 256), safe_rgb((128, 86, 50)))
    # TL: Warm honey-pine & walnut timber
    fill_wood_grain(img, 0, 0, 128, 128, ((102, 64, 36), (138, 92, 52), (164, 114, 68), (74, 46, 24)), 16, 141)
    # TR: Open manual pages (left half) + indigo thread-bound cover (right half)
    px_rect(img, 128, 0, 192, 128, (232, 220, 192))
    px_rect(img, 158, 0, 162, 128, (164, 150, 124))
    for col in range(134, 188, 6):
        if abs(col - 160) < 4:
            continue
        px_rect(img, col, 12, col + 2, 112, (62, 50, 42))
    px_rect(img, 136, 94, 148, 108, (186, 48, 42))  # red chop stamp
    px_rect(img, 192, 0, 256, 128, (46, 72, 114))  # indigo book cover
    px_rect(img, 202, 14, 218, 92, (232, 222, 196))  # title label
    for ry in range(12, 120, 26):
        px_rect(img, 246, ry, 254, ry + 4, (224, 214, 190))  # thread binding
    # BL: Rolled silk scrolls (jade, saffron, indigo) + cream parchment
    px_rect(img, 0, 128, 42, 256, (82, 138, 104))
    px_rect(img, 42, 128, 84, 256, (206, 160, 72))
    px_rect(img, 84, 128, 128, 256, (62, 88, 128))
    px_rect(img, 0, 228, 128, 256, (228, 218, 186))
    # BR: Celadon brush pot + dark inkstone + brass lamp ember
    px_rect(img, 128, 128, 192, 256, (124, 176, 156))
    px_rect(img, 192, 128, 256, 192, (48, 52, 58))
    px_rect(img, 192, 192, 256, 256, (186, 146, 62))
    px_circle(img, 224, 224, 12, (246, 202, 78))
    img.save(TEX_DIR / "dtd_doc_sach_desk.png")


def build_nhan_nhi_texture() -> None:
    img = Image.new("RGB", (256, 256), safe_rgb((118, 96, 56)))
    # TL: Timber frame + slate roof beam tiles
    fill_wood_grain(img, 0, 0, 128, 64, ((84, 52, 32), (114, 72, 44), (140, 92, 58), (58, 34, 22)), 16, 151)
    px_rect(img, 0, 64, 128, 128, (72, 78, 88))
    for x in range(0, 128, 16):
        px_rect(img, x, 64, x + 4, 128, (50, 56, 64))
        px_rect(img, x + 4, 64, x + 12, 128, (94, 102, 114))
    # TR: Golden-olive bamboo culm + node rings
    px_rect(img, 128, 0, 256, 128, (148, 138, 68))
    for x in range(128, 256, 32):
        px_rect(img, x, 0, x + 6, 128, (182, 172, 92))
        px_rect(img, x + 26, 0, x + 32, 128, (112, 102, 48))
    for y in range(28, 128, 32):
        px_rect(img, 128, y, 256, y + 4, (86, 78, 36))
        px_rect(img, 128, y + 4, 256, y + 6, (194, 184, 104))
    # BL: Burnished bronze wind chimes + crimson silk wind-catcher ribbons
    px_rect(img, 0, 128, 128, 192, (186, 144, 64))
    px_rect(img, 0, 140, 128, 150, (224, 184, 96))
    px_rect(img, 0, 176, 128, 186, (132, 96, 38))
    px_rect(img, 0, 192, 128, 256, (186, 48, 44))
    px_rect(img, 32, 192, 96, 256, (218, 72, 62))
    # BR: Clean listening stone (left) & glowing incense ash (right bottom)
    fill_slate_rock(img, 128, 128, 128, 64, seed=161, with_ore=False)
    fill_slate_rock(img, 128, 192, 64, 64, seed=162, with_ore=False)
    px_rect(img, 192, 192, 256, 256, (176, 172, 162))
    px_circle(img, 224, 224, 10, (238, 118, 44))
    img.save(TEX_DIR / "dtd_nhan_nhi_frame.png")


def _draw_flora_stem_leaves(
    img: Image.Image,
    ox: int,
    oy: int,
    stem_c: tuple[int, int, int],
    leaf_dark: tuple[int, int, int],
    leaf_lit: tuple[int, int, int],
    base_y: int = 60,
    top_y: int = 12,
    sway: int = 0,
    seed: int = 1,
) -> list[tuple[int, int]]:
    """Draw lush crisp pixel foliage stems inside a 64x64 cell and return flower tips."""
    rng = random.Random(seed)
    tips: list[tuple[int, int]] = []
    # Rich low foliage clump at base so stem looks grounded
    for bx in range(14, 50, 4):
        bh = rng.randrange(12, 22, 2)
        px_line(
            img,
            ox + 32,
            oy + base_y,
            ox + bx + sway // 2,
            oy + base_y - bh,
            leaf_dark if bx % 8 == 0 else leaf_lit,
            thickness=4,
        )
    # Upright stalks reaching top half cleanly
    for sx in [18, 26, 34, 42, 48]:
        tx = ox + sx + sway + rng.randrange(-2, 3, 2)
        ty = oy + top_y + rng.randrange(0, 14, 2)
        px_line(img, ox + 32, oy + base_y, tx, ty, stem_c, thickness=2)
        # Side leaflets
        mid_x = (ox + 32 + tx) // 2
        mid_y = (oy + base_y + ty) // 2
        px_rect(img, mid_x - 4, mid_y, mid_x + 4, mid_y + 4, leaf_lit)
        px_rect(img, mid_x - 2, mid_y + 6, mid_x + 4, mid_y + 10, leaf_dark)
        tips.append((tx, ty))
    return tips


def build_spring_flora_textures() -> None:
    # 1) Upgraded dtd_wildflower_tuft.png (128x128 2x2 quads, blooms sit HIGH in upper 60%)
    wf = Image.new("RGBA", (128, 128), TRANSPARENT)
    bloom_sets = [
        [(244, 240, 224), (244, 198, 62), (108, 178, 238)],
        [(250, 224, 86), (242, 136, 176), (246, 242, 228)],
        [(134, 186, 244), (246, 242, 228), (248, 204, 68)],
        [(244, 152, 186), (248, 236, 212), (242, 200, 62)],
    ]
    for q in range(4):
        ox = (q % 2) * 64
        oy = (q // 2) * 64
        tips = _draw_flora_stem_leaves(
            wf,
            ox,
            oy,
            stem_c=(54, 118, 48),
            leaf_dark=(38, 88, 36),
            leaf_lit=(76, 148, 60),
            base_y=60,
            top_y=8,
            sway=(q - 1) * 2,
            seed=200 + q,
        )
        for idx, (tx, ty) in enumerate(tips):
            c = bloom_sets[q][idx % 3]
            px_circle(wf, tx, ty, 5.2, c)
            px_circle(wf, tx, ty, 2.1, (238, 174, 48) if c != (244, 198, 62) else (196, 108, 34))
    wf.save(TEX_DIR / "dtd_wildflower_tuft.png")

    # 2) dtd_azalea_shrub.png (128x128 2x2 lush pink/coral Spring azalea bush)
    az = Image.new("RGBA", (128, 128), TRANSPARENT)
    az_pals = [
        ((232, 92, 136), (250, 158, 192), (186, 56, 98)),
        ((244, 118, 144), (252, 184, 200), (196, 72, 102)),
    ]
    for q in range(4):
        ox = (q % 2) * 64
        oy = (q // 2) * 64
        rng = random.Random(300 + q)
        # Broad leafy shrub silhouette (anchored at bottom row y=60)
        for cx, cy, r in [
            (32, 46, 18), (20, 44, 13), (44, 44, 13), (32, 32, 16), (22, 28, 11), (42, 28, 11), (32, 18, 10),
        ]:
            px_circle(az, ox + cx, oy + cy, r, (40, 88, 42))
            px_circle(az, ox + cx - 2, oy + cy - 2, r * 0.72, (62, 124, 54))
            px_circle(az, ox + cx - 2, oy + cy - 4, r * 0.45, (86, 154, 68))
        # Rich azalea blossom clusters across upper & middle crown
        p_main, p_hi, p_sh = az_pals[q % 2]
        for bx, by in [
            (20, 22), (32, 14), (44, 22), (14, 34), (28, 28), (40, 32), (48, 36), (24, 42), (38, 44),
        ]:
            jx = ox + bx + rng.randrange(-2, 3, 2)
            jy = oy + by + rng.randrange(-2, 3, 2)
            px_circle(az, jx, jy, 5.2, p_sh)
            px_circle(az, jx, jy - 1, 4.2, p_main)
            px_circle(az, jx - 1, jy - 2, 2.2, p_hi)
            px_rect(az, jx, jy, jx + 2, jy + 2, (246, 228, 128))
    az.save(TEX_DIR / "dtd_azalea_shrub.png")

    # 3) dtd_spring_rapeseed_patch.png (128x128 2x2 golden Hoa Cai spikes)
    rp = Image.new("RGBA", (128, 128), TRANSPARENT)
    for q in range(4):
        ox = (q % 2) * 64
        oy = (q // 2) * 64
        tips = _draw_flora_stem_leaves(
            rp,
            ox,
            oy,
            stem_c=(74, 132, 52),
            leaf_dark=(46, 98, 38),
            leaf_lit=(98, 162, 66),
            base_y=60,
            top_y=8,
            sway=(q % 2) * 2 - 1,
            seed=400 + q,
        )
        for tx, ty in tips:
            # Multi-tiered bright golden flower raceme along top 16px
            for dy, r in [(0, 4.2), (6, 4.8), (12, 4.2)]:
                px_circle(rp, tx, ty + dy, r, (212, 146, 24))
                px_circle(rp, tx, ty + dy - 1, r * 0.78, (246, 206, 52))
                px_circle(rp, tx - 1, ty + dy - 2, max(1.8, r * 0.45), (252, 234, 122))
    rp.save(TEX_DIR / "dtd_spring_rapeseed_patch.png")

    # 4) dtd_tall_grass_plume.png (128x128 2x2 sweeping miscanthus / meadow plumes)
    gp = Image.new("RGBA", (128, 128), TRANSPARENT)
    for q in range(4):
        ox = (q % 2) * 64
        oy = (q // 2) * 64
        # Base blades
        for idx, bx in enumerate([16, 22, 28, 34, 40, 46]):
            sway = -6 + idx * 3
            px_line(
                gp,
                ox + 32,
                oy + 60,
                ox + bx + sway,
                oy + 14 + (idx % 3) * 4,
                (58, 108, 46) if idx % 2 == 0 else (84, 142, 58),
                thickness=3,
            )
        # Tall arching feathery silver-gold reed plumes
        for px_base, sway in [(24, -6), (32, 2), (40, 8)]:
            tip_x = ox + px_base + sway
            tip_y = oy + 8 + abs(sway) // 2
            px_line(gp, ox + 32, oy + 60, tip_x, tip_y + 10, (98, 138, 64), thickness=2)
            # Soft creamy-gold plume head
            px_line(gp, tip_x, tip_y + 12, tip_x + sway // 2, tip_y, (196, 186, 136), thickness=5)
            px_line(gp, tip_x, tip_y + 10, tip_x + sway // 2, tip_y, (236, 228, 186), thickness=3)
    gp.save(TEX_DIR / "dtd_tall_grass_plume.png")


def build_martial_props_texture() -> None:
    img = Image.new("RGB", (256, 256), safe_rgb((92, 62, 40)))
    # TL: Dark Song-Ming structural timber
    fill_wood_grain(img, 0, 0, 128, 128, ((72, 46, 28), (102, 66, 40), (128, 86, 52), (48, 30, 20)), 16, 171)
    # TR: Hemp rope coil wrap for striking post + oiled hardwood staves
    px_rect(img, 128, 0, 256, 64, (176, 146, 94))
    for y in range(0, 64, 8):
        px_rect(img, 128, y, 256, y + 2, (206, 178, 122))
        px_rect(img, 128, y + 6, 256, y + 8, (124, 98, 58))
        for x in range(128 + (y % 16) // 2, 256, 12):
            px_rect(img, x, y + 2, min(256, x + 4), y + 6, (146, 118, 72))
    fill_wood_grain(img, 128, 64, 128, 64, ((116, 72, 42), (148, 96, 54), (174, 118, 68), (82, 50, 28)), 16, 172)
    # BL: Forged iron sword/spear steel + leather grip wrap
    px_rect(img, 0, 128, 128, 192, (126, 136, 152))
    for x in range(0, 128, 16):
        px_rect(img, x, 128, x + 6, 192, (164, 174, 190))
        px_rect(img, x + 12, 128, x + 16, 192, (82, 90, 104))
    px_rect(img, 0, 192, 128, 256, (108, 48, 38))
    # BR: Cast bronze collars & carved stone base plinth
    px_rect(img, 128, 128, 256, 192, (168, 130, 62))
    px_rect(img, 128, 146, 256, 158, (208, 170, 86))
    fill_slate_rock(img, 128, 192, 128, 64, seed=173, with_ore=False)
    img.save(TEX_DIR / "dtd_martial_props.png")


def main() -> None:
    TEX_DIR.mkdir(parents=True, exist_ok=True)
    run_legacy_props = "--legacy-wave1-props" in sys.argv[1:]
    build_ore_vein_texture()
    build_y_thuat_texture()
    build_doc_thuat_texture()
    build_cam_dai_texture()
    build_ky_ban_texture()
    if run_legacy_props:
        build_noi_cong_texture()
        build_doc_sach_texture()
        build_nhan_nhi_texture()
    build_martial_props_texture()
    build_spring_flora_textures()
    print("[build_dtd_wave1_textures] Generated Wave 1 18C textures cleanly (legacy_props=%s)." % run_legacy_props)


if __name__ == "__main__":
    main()
