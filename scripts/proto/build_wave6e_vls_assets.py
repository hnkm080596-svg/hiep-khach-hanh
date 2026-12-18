#!/usr/bin/env python3
"""
Wave 6E Bespoke 18C Asset & Backdrop Builder (Blender 5.2 Headless).
Generates 100% original textures, 9 bespoke focal GLBs in core_song_ming/meshes,
and 2 Blender-rendered 1024x256 RGBA north_vista_parallax.png mountain/cavern backdrops.
Zero UE4 PAK copying, zero Pillow-paste, zero Pillow font rendering.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import Any, List, Sequence, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import sect_zone_build_utils as utils

VO_LUONG_ZONE_DIR = utils.ORIGINAL_ZONES_ROOT / "vo_luong_son"
DONG_PHU_ZONE_DIR = utils.ORIGINAL_ZONES_ROOT / "dong_phu_vo_luong_son"


# ==============================================================================
# 1. PROCEDURAL 18C FLAT-LIT HD-2D PIXEL-SNAPPED TEXTURES (ZERO PILLOW-PASTE/FONT)
# ==============================================================================
def _hash2d(ix: Any, iy: Any, seed: int) -> Any:
    import numpy as np

    n = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFF).astype(np.float32) / float(0xFFFFFF)


def _tile_fbm(w: int, h: int, periods: Sequence[Tuple[int, float]], seed: int) -> Any:
    import numpy as np

    u = np.arange(w, dtype=np.float32)[None, :] / float(w)
    v = np.arange(h, dtype=np.float32)[:, None] / float(h)
    acc = np.zeros((h, w), dtype=np.float32)
    norm = 0.0
    for idx, (per, amp) in enumerate(periods):
        px = u * per
        py = v * per
        ix0 = np.floor(px).astype(np.int32) % per
        iy0 = np.floor(py).astype(np.int32) % per
        ix1 = (ix0 + 1) % per
        iy1 = (iy0 + 1) % per
        fx = px - np.floor(px)
        fy = py - np.floor(py)
        sx = fx * fx * (3.0 - 2.0 * fx)
        sy = fy * fy * (3.0 - 2.0 * fy)
        s = seed + idx * 131
        v00 = _hash2d(ix0, iy0, s)
        v10 = _hash2d(ix1, iy0, s)
        v01 = _hash2d(ix0, iy1, s)
        v11 = _hash2d(ix1, iy1, s)
        nx0 = v00 + (v10 - v00) * sx
        nx1 = v01 + (v11 - v01) * sx
        acc += amp * (nx0 + (nx1 - nx0) * sy)
        norm += amp
    return acc / max(norm, 1e-6)


def _quantize_hd2d(rgb: Any, levels: int = 22) -> Any:
    import numpy as np

    step = 255.0 / float(max(4, levels))
    out = np.round(np.clip(rgb, 18.0, 246.0) / step) * step
    return np.clip(out, 0.0, 255.0).astype(np.uint8)


def _save_rgb(path: Path, arr: Any) -> None:
    from PIL import Image

    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(arr, mode="RGB").save(path, format="PNG", optimize=True)


def generate_all_vls_textures() -> List[Path]:
    """Generate 9 crisp, flat-lit Song-Ming 18C textures into core_song_ming/textures/."""
    import numpy as np

    out_paths: List[Path] = []
    tex_dir = utils.TEX_DIR

    # 1. vls_jade_cliff_albedo.png (256x256): pale celadon-jade Yunnan cliff rock with moss fissures
    sz = 256
    n1 = _tile_fbm(sz, sz, [(6, 0.50), (14, 0.30), (32, 0.20)], seed=6501)
    strata = np.sin((np.arange(sz, dtype=np.float32)[:, None] / sz) * math.tau * 5.0 + n1 * 3.8) * 0.5 + 0.5
    moss = np.clip((_tile_fbm(sz, sz, [(8, 0.6), (24, 0.4)], seed=6509) - 0.62) * 3.5, 0.0, 1.0)
    base = np.zeros((sz, sz, 3), dtype=np.float32)
    c_dark = np.array([124.0, 152.0, 142.0], dtype=np.float32)
    c_mid = np.array([164.0, 194.0, 182.0], dtype=np.float32)
    c_hi = np.array([208.0, 228.0, 218.0], dtype=np.float32)
    c_moss = np.array([86.0, 128.0, 92.0], dtype=np.float32)
    t = np.clip(n1 * 0.58 + strata * 0.42, 0.0, 1.0)
    for k in range(3):
        lo_mix = c_dark[k] + (c_mid[k] - c_dark[k]) * np.clip(t * 2.0, 0.0, 1.0)
        hi_mix = c_mid[k] + (c_hi[k] - c_mid[k]) * np.clip((t - 0.5) * 2.0, 0.0, 1.0)
        col = np.where(t < 0.5, lo_mix, hi_mix)
        base[:, :, k] = col * (1.0 - moss * 0.68) + c_moss[k] * (moss * 0.68)
    p = tex_dir / "vls_jade_cliff_albedo.png"
    _save_rgb(p, _quantize_hd2d(base, 24))
    out_paths.append(p)

    # 2. vls_cavern_jade_stone.png (256x256): subterranean jade-veined dark limestone for Lang Hoan cavern
    n2 = _tile_fbm(sz, sz, [(8, 0.52), (16, 0.30), (32, 0.18)], seed=6511)
    vein = np.exp(-np.square((n2 - 0.52) * 14.0))
    block_y = ((np.arange(sz)[:, None] % 32) == 0).astype(np.float32)
    block_x = (((np.arange(sz)[None, :] + (np.arange(sz)[:, None] // 32) * 16) % 64) == 0).astype(np.float32)
    seam = np.maximum(block_y, block_x) * 0.25
    cav = np.zeros((sz, sz, 3), dtype=np.float32)
    c_cav0 = np.array([58.0, 76.0, 78.0], dtype=np.float32)
    c_cav1 = np.array([96.0, 124.0, 122.0], dtype=np.float32)
    c_vein = np.array([104.0, 198.0, 178.0], dtype=np.float32)
    for k in range(3):
        col = c_cav0[k] + (c_cav1[k] - c_cav0[k]) * n2
        col = col * (1.0 - vein * 0.52) + c_vein[k] * (vein * 0.52)
        cav[:, :, k] = col * (1.0 - seam)
    p = tex_dir / "vls_cavern_jade_stone.png"
    _save_rgb(p, _quantize_hd2d(cav, 22))
    out_paths.append(p)

    # 3. vls_jade_crystal_glow.png (128x128): luminous teal-emerald da minh chau crystal facets
    csz = 128
    nc = _tile_fbm(csz, csz, [(4, 0.55), (12, 0.45)], seed=6521)
    vy = np.linspace(0.0, 1.0, csz, dtype=np.float32)[:, None]
    cryst = np.zeros((csz, csz, 3), dtype=np.float32)
    c_bot = np.array([62.0, 186.0, 168.0], dtype=np.float32)
    c_top = np.array([204.0, 250.0, 238.0], dtype=np.float32)
    f = np.clip(vy * 0.65 + nc * 0.35, 0.0, 1.0)
    for k in range(3):
        cryst[:, :, k] = c_bot[k] + (c_top[k] - c_bot[k]) * f
    p = tex_dir / "vls_jade_crystal_glow.png"
    _save_rgb(p, _quantize_hd2d(cryst, 18))
    out_paths.append(p)

    # 4. vls_lac_thu_stone.png (256x256): carved 3x3 Lac Thu stone tablet with pure geometric dot constellations
    lsz = 256
    nl = _tile_fbm(lsz, lsz, [(8, 0.55), (24, 0.45)], seed=6531)
    slab = np.zeros((lsz, lsz, 3), dtype=np.float32)
    for k, (a, b) in enumerate([(132.0, 174.0), (144.0, 186.0), (138.0, 178.0)]):
        slab[:, :, k] = a + (b - a) * nl
    yy, xx = np.mgrid[0:lsz, 0:lsz]
    margin = 26
    in_board = (xx >= margin) & (xx < lsz - margin) & (yy >= margin) & (yy < lsz - margin)
    border = (
        (np.abs(xx - margin) <= 3) | (np.abs(xx - (lsz - margin)) <= 3)
        | (np.abs(yy - margin) <= 3) | (np.abs(yy - (lsz - margin)) <= 3)
    ) & (xx >= margin - 3) & (xx <= lsz - margin + 3) & (yy >= margin - 3) & (yy <= lsz - margin + 3)
    cell_span = (lsz - 2 * margin) / 3.0
    grid_line = np.zeros((lsz, lsz), dtype=bool)
    for g in (1, 2):
        pos = int(round(margin + g * cell_span))
        grid_line |= in_board & ((np.abs(xx - pos) <= 2) | (np.abs(yy - pos) <= 2))
    slab[border | grid_line] = np.array([72.0, 92.0, 86.0], dtype=np.float32)
    # Carved jade-gold dot pips representing classic Luo Shu constellation dots (4,9,2 / 3,5,7 / 8,1,6)
    pips_grid = [[4, 9, 2], [3, 5, 7], [8, 1, 6]]
    for r in range(3):
        for c in range(3):
            cx = margin + (c + 0.5) * cell_span
            cy = margin + (r + 0.5) * cell_span
            cnt = pips_grid[r][c]
            rad = 16.0 if cnt > 5 else (12.0 if cnt > 1 else 0.0)
            for i in range(cnt):
                if cnt == 1:
                    px_i, py_i = cx, cy
                elif cnt == 5 and i == 4:
                    px_i, py_i = cx, cy
                elif cnt == 9 and i == 8:
                    px_i, py_i = cx, cy
                else:
                    ring_n = cnt - 1 if cnt in (5, 9) else cnt
                    ang = (i / float(ring_n)) * math.tau - math.pi * 0.5
                    px_i = cx + math.cos(ang) * rad
                    py_i = cy + math.sin(ang) * rad
                d2 = (xx - px_i) ** 2 + (yy - py_i) ** 2
                ring_m = (d2 <= 18.0) & (d2 >= 7.0)
                dot_m = d2 < 7.0
                slab[ring_m] = np.array([56.0, 74.0, 70.0], dtype=np.float32)
                slab[dot_m] = np.array([196.0, 224.0, 178.0], dtype=np.float32)
    p = tex_dir / "vls_lac_thu_stone.png"
    _save_rgb(p, _quantize_hd2d(slab, 22))
    out_paths.append(p)

    # 5. vls_jade_maiden_marble.png (256x256): serene white-celadon jade marble with subtle silk folds
    nm = _tile_fbm(sz, sz, [(6, 0.55), (16, 0.30), (32, 0.15)], seed=6541)
    fold = np.sin((np.arange(sz, dtype=np.float32)[None, :] / sz) * math.tau * 4.0 + nm * 1.4) * 0.5 + 0.5
    marb = np.zeros((sz, sz, 3), dtype=np.float32)
    c_m0 = np.array([186.0, 214.0, 206.0], dtype=np.float32)
    c_m1 = np.array([236.0, 246.0, 242.0], dtype=np.float32)
    f_m = np.clip(nm * 0.55 + fold * 0.45, 0.0, 1.0)
    for k in range(3):
        marb[:, :, k] = c_m0[k] + (c_m1[k] - c_m0[k]) * f_m
    p = tex_dir / "vls_jade_maiden_marble.png"
    _save_rgb(p, _quantize_hd2d(marb, 20))
    out_paths.append(p)

    # 6. vls_bo_doan_silk.png (256x256): crimson-vermilion woven silk cushion with gold lotus rim
    nb = _tile_fbm(sz, sz, [(12, 0.55), (32, 0.45)], seed=6551)
    yy, xx = np.mgrid[0:sz, 0:sz]
    rr = np.hypot((xx - sz * 0.5) / (sz * 0.5), (yy - sz * 0.5) / (sz * 0.5))
    ang = np.arctan2(yy - sz * 0.5, xx - sz * 0.5)
    woven = np.sin(rr * 36.0) * 0.08 + np.cos(ang * 16.0) * 0.05
    silk = np.zeros((sz, sz, 3), dtype=np.float32)
    c_crim0 = np.array([138.0, 36.0, 32.0], dtype=np.float32)
    c_crim1 = np.array([186.0, 62.0, 48.0], dtype=np.float32)
    c_gold = np.array([218.0, 180.0, 96.0], dtype=np.float32)
    t_s = np.clip(nb * 0.7 + 0.15 + woven, 0.0, 1.0)
    for k in range(3):
        silk[:, :, k] = c_crim0[k] + (c_crim1[k] - c_crim0[k]) * t_s
    gold_band = ((rr > 0.74) & (rr < 0.86)) | (rr < 0.16) | ((np.abs(rr - 0.48) < 0.03) & (np.sin(ang * 8.0) > 0.0))
    silk[gold_band] = c_gold
    p = tex_dir / "vls_bo_doan_silk.png"
    _save_rgb(p, _quantize_hd2d(silk, 20))
    out_paths.append(p)

    # 7. vls_bookshelf_scrolls.png (256x256): dark walnut shelves packed with rolled silk scrolls & bamboo slips
    ns = _tile_fbm(sz, sz, [(8, 0.6), (24, 0.4)], seed=6561)
    sh = np.zeros((sz, sz, 3), dtype=np.float32)
    c_wood = np.array([76.0, 50.0, 34.0], dtype=np.float32)
    c_wood2 = np.array([106.0, 72.0, 48.0], dtype=np.float32)
    for k in range(3):
        sh[:, :, k] = c_wood[k] + (c_wood2[k] - c_wood[k]) * ns
    # Horizontal shelf recesses filled with alternating parchment, jade-silk, and amber scroll ends
    for band_y in (14, 78, 142, 206):
        y0, y1 = band_y, band_y + 48
        sh[y0:y1, 10:sz - 10] = np.array([38.0, 26.0, 20.0], dtype=np.float32)
        for sx in range(16, sz - 18, 14):
            kind = ((sx // 14) + band_y) % 4
            scol = [
                np.array([218.0, 202.0, 162.0]),
                np.array([112.0, 164.0, 146.0]),
                np.array([186.0, 144.0, 86.0]),
                np.array([162.0, 74.0, 58.0]),
            ][kind]
            sh[y0 + 6:y1 - 4, sx:sx + 10] = scol
            sh[y0 + 6:y0 + 11, sx:sx + 10] = np.array([212.0, 184.0, 114.0])
            sh[y1 - 9:y1 - 4, sx:sx + 10] = np.array([212.0, 184.0, 114.0])
    p = tex_dir / "vls_bookshelf_scrolls.png"
    _save_rgb(p, _quantize_hd2d(sh, 22))
    out_paths.append(p)

    # 8. vls_bac_minh_floor.png (512x512): circular black-and-white 64-Hexagram + central Yin-Yang stone floor
    fsz = 512
    nf = _tile_fbm(fsz, fsz, [(8, 0.55), (24, 0.45)], seed=6571)
    yy, xx = np.mgrid[0:fsz, 0:fsz]
    dx = (xx - fsz * 0.5) / (fsz * 0.5)
    dy = (yy - fsz * 0.5) / (fsz * 0.5)
    rr = np.hypot(dx, dy)
    ang = (np.arctan2(dy, dx) + math.tau) % math.tau

    fl = np.zeros((fsz, fsz, 3), dtype=np.float32)
    c_slate = np.array([56.0, 68.0, 72.0], dtype=np.float32)
    c_ivory = np.array([216.0, 214.0, 200.0], dtype=np.float32)
    c_basalt = np.array([34.0, 40.0, 46.0], dtype=np.float32)
    c_jade_line = np.array([138.0, 204.0, 186.0], dtype=np.float32)
    for k in range(3):
        fl[:, :, k] = c_slate[k] * (0.86 + 0.24 * nf)

    # Concentric alternating stone courtyard rings
    in_outer_ring = (rr >= 0.56) & (rr <= 0.94)
    in_mid_ring = (rr >= 0.30) & (rr < 0.56)
    for k in range(3):
        fl[:, :, k] = np.where(in_outer_ring, c_basalt[k] * (0.85 + 0.28 * nf), fl[:, :, k])
        fl[:, :, k] = np.where(in_mid_ring, c_ivory[k] * (0.86 + 0.16 * nf), fl[:, :, k])

    # 64 authentic radial Hexagrams (6 stacked solid/broken Yin-Yang bars per sector in 0.60..0.90)
    sec64 = np.floor(ang / (math.tau / 64.0)).astype(np.int32) % 64
    sec_local = ((ang / (math.tau / 64.0)) - np.floor(ang / (math.tau / 64.0)))
    in_hex_band = (rr >= 0.61) & (rr <= 0.89)
    bar_f = (rr - 0.61) / 0.28 * 6.0
    bar_idx = np.clip(np.floor(bar_f).astype(np.int32), 0, 5)
    bar_in = (bar_f - np.floor(bar_f))
    is_bar_y = in_hex_band & (bar_in >= 0.22) & (bar_in <= 0.78)
    is_solid_bit = ((sec64 >> bar_idx) & 1) == 1
    is_bar_x = np.where(
        is_solid_bit,
        (sec_local >= 0.16) & (sec_local <= 0.84),
        ((sec_local >= 0.16) & (sec_local <= 0.43)) | ((sec_local >= 0.57) & (sec_local <= 0.84)),
    )
    hex_mask = is_bar_y & is_bar_x
    fl[hex_mask] = c_ivory

    # Inner 8 Trigrams (Bagua) ring in 0.35..0.52
    sec8 = np.floor(ang / (math.tau / 8.0)).astype(np.int32) % 8
    sec8_loc = ((ang / (math.tau / 8.0)) - np.floor(ang / (math.tau / 8.0)))
    in_tri = (rr >= 0.35) & (rr <= 0.51)
    tri_f = (rr - 0.35) / 0.16 * 3.0
    tri_idx = np.clip(np.floor(tri_f).astype(np.int32), 0, 2)
    tri_in = tri_f - np.floor(tri_f)
    tri_y = in_tri & (tri_in >= 0.22) & (tri_in <= 0.76)
    tri_solid = ((sec8 >> tri_idx) & 1) == 1
    tri_x = np.where(
        tri_solid,
        (sec8_loc >= 0.22) & (sec8_loc <= 0.78),
        ((sec8_loc >= 0.22) & (sec8_loc <= 0.44)) | ((sec8_loc >= 0.56) & (sec8_loc <= 0.78)),
    )
    fl[tri_y & tri_x] = c_basalt

    # Central crisp Taiji (Yin-Yang) medallion (rr <= 0.27)
    in_taiji = rr <= 0.27
    top_c = np.hypot(dx, dy + 0.135) <= 0.135
    bot_c = np.hypot(dx, dy - 0.135) <= 0.135
    is_yang = (dx >= 0.0)
    is_yang = np.where(top_c, True, np.where(bot_c, False, is_yang))
    dot_top = np.hypot(dx, dy + 0.135) <= 0.042
    dot_bot = np.hypot(dx, dy - 0.135) <= 0.042
    is_yang = np.where(dot_top, False, np.where(dot_bot, True, is_yang))
    for k in range(3):
        fl[:, :, k] = np.where(in_taiji, np.where(is_yang, c_ivory[k], c_basalt[k]), fl[:, :, k])

    # Crisp inlaid jade-gold concentric border rings
    rings = (
        (np.abs(rr - 0.285) <= 0.012)
        | (np.abs(rr - 0.555) <= 0.014)
        | (np.abs(rr - 0.935) <= 0.018)
    )
    fl[rings] = c_jade_line
    p = tex_dir / "vls_bac_minh_floor.png"
    _save_rgb(p, _quantize_hd2d(fl, 22))
    out_paths.append(p)

    # 9. vls_bac_minh_pillar.png (256x256): dark jade rune monolith with vertical glowing trigram channels
    npil = _tile_fbm(sz, sz, [(6, 0.55), (18, 0.45)], seed=6581)
    pil = np.zeros((sz, sz, 3), dtype=np.float32)
    c_p0 = np.array([34.0, 56.0, 56.0], dtype=np.float32)
    c_p1 = np.array([62.0, 96.0, 92.0], dtype=np.float32)
    c_glow = np.array([138.0, 232.0, 208.0], dtype=np.float32)
    for k in range(3):
        pil[:, :, k] = c_p0[k] + (c_p1[k] - c_p0[k]) * npil
    yy, xx = np.mgrid[0:sz, 0:sz]
    # Vertical geometric hexagram-groove channels repeated around the octagonal pillar
    col_mod = xx % 32
    row_mod = yy % 24
    groove_x = (col_mod >= 10) & (col_mod <= 22)
    broken_gap = ((yy // 24) % 2 == 1) & (col_mod >= 14) & (col_mod <= 18)
    groove_y = (yy >= 24) & (yy <= sz - 24) & (row_mod >= 8) & (row_mod <= 15)
    trim_band = (np.abs(yy - 20) <= 3) | (np.abs(yy - (sz - 20)) <= 3)
    rune_mask = (groove_x & groove_y & (~broken_gap)) | trim_band
    pil[rune_mask] = c_glow
    p = tex_dir / "vls_bac_minh_pillar.png"
    _save_rgb(p, _quantize_hd2d(pil, 20))
    out_paths.append(p)

    return out_paths


# ==============================================================================
# 2. BLENDER 5.2 SCULPTED FOCAL GLBS (9 BESPOKE ORIGINAL 18C MODELS)
# ==============================================================================
def _make_mat(name: str, tex_name: str, rough: float = 0.85, metal: float = 0.04, emissive: float = 0.0):
    import bpy

    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    img_p = utils.TEX_DIR / tex_name
    img = bpy.data.images.load(str(img_p), check_existing=True)
    img.name = img_p.stem
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Closest"
    tex.extension = "REPEAT"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if emissive > 0.0 and "Emission Color" in bsdf.inputs:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def _apply_box_uv(bm, scale: float = 0.5) -> None:
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        nx, ny, nz = abs(f.normal.x), abs(f.normal.y), abs(f.normal.z)
        for loop in f.loops:
            co = loop.vert.co
            if nz >= nx and nz >= ny:
                loop[uv_layer].uv = (co.x * scale + 0.5, co.y * scale + 0.5)
            elif nx >= ny:
                loop[uv_layer].uv = (co.y * scale + 0.5, co.z * scale + 0.5)
            else:
                loop[uv_layer].uv = (co.x * scale + 0.5, co.z * scale + 0.5)


def _apply_planar_top_uv(bm, radius: float) -> None:
    uv_layer = bm.loops.layers.uv.verify()
    inv = 0.5 / max(radius, 1e-4)
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.x * inv + 0.5, -co.y * inv + 0.5)


def _apply_cyl_uv(bm, z_min: float, z_max: float) -> None:
    uv_layer = bm.loops.layers.uv.verify()
    span = max(z_max - z_min, 1e-4)
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            u = (math.atan2(co.y, co.x) + math.pi) / math.tau
            v = (co.z - z_min) / span
            loop[uv_layer].uv = (u, v)


def _export_objects_glb(objs: Sequence, out_glb: Path) -> int:
    import bpy

    out_glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    utils.externalize_glb_textures_for_zone(out_glb, utils.TEX_DIR, uri_prefix="../textures")
    sz = out_glb.stat().st_size
    print(f"Exported {out_glb.name} ({sz} bytes)")
    return sz


def _bm_to_obj(name: str, bm, mats: Sequence):
    import bpy

    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _add_box(bm, cx: float, cy: float, cz: float, sx: float, sy: float, sz: float, mat_idx: int, rot_z: float = 0.0) -> None:
    import bmesh
    from mathutils import Matrix

    mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Diagonal((sx, sy, sz, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts_set = set(ret["verts"])
    for f in bm.faces:
        if all(v in verts_set for v in f.verts):
            f.material_index = mat_idx


def _add_cone(
    bm, cx: float, cy: float, cz: float, r1: float, r2: float, depth: float, segs: int, mat_idx: int,
    rot_x: float = 0.0, rot_y: float = 0.0, rot_z: float = 0.0,
) -> None:
    import bmesh
    from mathutils import Euler, Matrix

    rot = Euler((rot_x, rot_y, rot_z), "XYZ").to_matrix().to_4x4()
    mat = Matrix.Translation((cx, cy, cz)) @ rot
    ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=mat)
    verts_set = set(ret["verts"])
    for f in bm.faces:
        if all(v in verts_set for v in f.verts):
            f.material_index = mat_idx


def _add_uv_sphere(bm, cx: float, cy: float, cz: float, rx: float, ry: float, rz: float, mat_idx: int, segs: int = 12, rings: int = 8) -> None:
    import bmesh
    from mathutils import Matrix

    mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((rx, ry, rz, 1.0))
    ret = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=mat)
    verts_set = set(ret["verts"])
    for f in bm.faces:
        if all(v in verts_set for v in f.verts):
            f.material_index = mat_idx


def build_all_vls_glbs_in_blender() -> None:
    import bmesh
    import bpy
    from mathutils import Matrix

    mesh_dir = utils.MESH_DIR

    # 1. vls_lac_thu_altar.glb (Carved octagonal dais + canted 3x3 Lac Thu stone tablet)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_stone = _make_mat("mat_vls_altar_base", "vd_courtyard_stone.png", 0.88)
    m_jade = _make_mat("mat_vls_altar_jade", "vls_jade_cliff_albedo.png", 0.78)
    m_slab = _make_mat("mat_vls_lac_thu", "vls_lac_thu_stone.png", 0.74)
    bm_base = bmesh.new()
    _add_cone(bm_base, 0, 0, 0.12, 1.35, 1.24, 0.24, 8, 0)
    _add_cone(bm_base, 0, 0, 0.34, 1.08, 0.96, 0.20, 8, 1)
    _add_box(bm_base, 0, 0, 0.68, 1.26, 1.26, 0.48, 0)
    for sx in (-0.68, 0.68):
        for sy in (-0.68, 0.68):
            _add_cone(bm_base, sx, sy, 0.62, 0.14, 0.11, 0.44, 6, 1)
    _apply_box_uv(bm_base, 0.55)
    ob_base = _bm_to_obj("LacThu_Base", bm_base, [m_stone, m_jade])

    bm_top = bmesh.new()
    ret = bmesh.ops.create_cube(bm_top, size=1.0, matrix=Matrix.Translation((0, 0, 0.98)) @ Matrix.Diagonal((1.48, 1.48, 0.14, 1.0)))
    for f in bm_top.faces:
        f.material_index = 0
    _apply_planar_top_uv(bm_top, 0.74)
    ob_top = _bm_to_obj("LacThu_GridSlab", bm_top, [m_slab])
    _export_objects_glb([ob_base, ob_top], mesh_dir / "vls_lac_thu_altar.glb")

    # 2. vls_jade_cliff_wall.glb (Monumental pale celadon-jade Vo Luong Ngoc Bich sheer cliff)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_cliff = _make_mat("mat_vls_jade_cliff", "vls_jade_cliff_albedo.png", 0.76)
    m_dark = _make_mat("mat_vls_cliff_dark", "dtd_limestone_cliff.png", 0.92)
    bm = bmesh.new()
    # Sculpt organic terraced celadon monoliths with smooth central mirror face
    columns = [
        (-6.2, -1.2, 5.2, 4.4, 3.6, 10.4, 0, 0.12),
        (-2.8, -0.4, 6.8, 5.6, 3.8, 13.6, 0, -0.05),
        (1.6, -0.2, 7.2, 5.8, 4.0, 14.4, 0, 0.04),
        (5.8, -1.0, 5.4, 4.6, 3.6, 10.8, 0, -0.14),
        (-4.5, 1.4, 2.8, 3.6, 2.8, 5.6, 1, 0.18),
        (4.6, 1.5, 3.0, 3.8, 2.8, 6.0, 1, -0.16),
    ]
    for cx, cy, cz, sx, sy, sz, mi, rz in columns:
        _add_box(bm, cx, cy, cz, sx, sy, sz, mi, rz)
    # Taper upper vertices organically so it reads as natural terraced karst limestone
    for v in bm.verts:
        if v.co.z > 2.5:
            h_t = min(1.0, (v.co.z - 2.5) / 12.0)
            v.co.x *= 1.0 - 0.12 * h_t
            v.co.y += math.sin(v.co.x * 0.45 + v.co.z * 0.35) * 0.42
            v.co.z += math.cos(v.co.x * 0.6) * 0.35 * h_t
    _apply_box_uv(bm, 0.22)
    ob = _bm_to_obj("VoLuong_JadeCliffWall", bm, [m_cliff, m_dark])
    _export_objects_glb([ob], mesh_dir / "vls_jade_cliff_wall.glb")

    # 3. vls_cavern_mouth_arch.glb (Recessed natural celadon-limestone grotto mouth arch, 3.6m clear opening)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_arch = _make_mat("mat_vls_arch_jade", "vls_jade_cliff_albedo.png", 0.86)
    m_cav = _make_mat("mat_vls_arch_inner", "vls_cavern_jade_stone.png", 0.90)
    bm = bmesh.new()
    # Left and right rocky piers with wide 3.6m clear interior walkthrough
    _add_box(bm, -2.55, 0.0, 2.1, 1.7, 3.4, 4.2, 0, 0.08)
    _add_box(bm, 2.55, 0.0, 2.1, 1.7, 3.4, 4.2, 0, -0.08)
    _add_box(bm, -1.95, 0.2, 4.3, 1.8, 3.2, 1.4, 0, -0.22)
    _add_box(bm, 1.95, 0.2, 4.3, 1.8, 3.2, 1.4, 0, 0.22)
    # Crown lintel ridge
    _add_box(bm, 0.0, 0.0, 4.95, 5.2, 3.5, 1.35, 0, 0.0)
    _add_box(bm, 0.0, 0.4, 5.65, 3.8, 2.6, 0.9, 1, 0.04)
    # Recessed dark cavern framing rim behind opening
    _add_box(bm, -1.85, 1.45, 2.0, 0.55, 0.8, 4.0, 1, 0.0)
    _add_box(bm, 1.85, 1.45, 2.0, 0.55, 0.8, 4.0, 1, 0.0)
    for v in bm.verts:
        if v.co.z > 0.3:
            v.co.x += math.sin(v.co.z * 1.1 + v.co.y * 0.7) * 0.14
            v.co.y += math.cos(v.co.x * 0.9 + v.co.z * 0.6) * 0.12
    _apply_box_uv(bm, 0.30)
    ob = _bm_to_obj("VoLuong_CavernMouthArch", bm, [m_arch, m_cav])
    _export_objects_glb([ob], mesh_dir / "vls_cavern_mouth_arch.glb")

    # 4. vls_cavern_vault_walls.glb (Open-top cutaway subterranean jade-veined limestone wall + glowing crystals)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Subtle celadon-jade self-luminescence keeps both East & West cutaway walls readable even when low-quality mode disables dynamic point lights
    m_wall = _make_mat("mat_vls_cavern_wall", "vls_cavern_jade_stone.png", 0.86, emissive=0.34)
    m_cryst = _make_mat("mat_vls_jade_crystal", "vls_jade_crystal_glow.png", 0.24, metal=0.1, emissive=1.15)
    bm = bmesh.new()
    for bx, bz, sx, sy, sz, rz in [
        (-4.2, 3.4, 3.8, 2.8, 6.8, 0.08),
        (-1.2, 3.8, 3.8, 3.0, 7.6, -0.04),
        (1.8, 3.6, 3.6, 2.9, 7.2, 0.05),
        (4.5, 3.2, 3.4, 2.6, 6.4, -0.09),
        (-2.6, 1.2, 2.2, 2.0, 2.4, 0.15),
        (2.8, 1.1, 2.4, 1.9, 2.2, -0.14),
    ]:
        _add_box(bm, bx, 0.0, bz, sx, sy, sz, 0, rz)
    for v in bm.verts:
        if v.co.z > 0.5:
            v.co.y += math.sin(v.co.x * 0.7 + v.co.z * 0.55) * 0.24
    # Glowing da minh chau jade crystal spires sprouting cleanly from the lower-mid ledges
    for cx, cy, cz, h_c, rx, ry in [
        (-2.6, -1.15, 2.65, 1.15, 0.25, -0.18),
        (-2.2, -1.25, 2.45, 0.85, 0.32, 0.22),
        (2.7, -1.10, 2.55, 1.25, 0.24, 0.20),
        (3.1, -1.22, 2.35, 0.78, 0.30, -0.25),
        (0.2, -1.35, 4.10, 0.95, 0.42, 0.08),
    ]:
        _add_cone(bm, cx, cy, cz, 0.22, 0.02, h_c, 6, 1, rot_x=rx, rot_y=ry)
    _apply_box_uv(bm, 0.28)
    ob = _bm_to_obj("DongPhu_CavernVaultWall", bm, [m_wall, m_cryst])
    _export_objects_glb([ob], mesh_dir / "vls_cavern_vault_walls.glb")

    # 5. vls_lang_hoan_bookshelf.glb (Tall Song-Ming scroll rack with upturned eaves and 4 scroll tiers)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_wood = _make_mat("mat_vls_walnut", "gh_walnut_timber_trim.png", 0.72)
    m_scrolls = _make_mat("mat_vls_scrolls", "vls_bookshelf_scrolls.png", 0.80)
    m_gold = _make_mat("mat_vls_trim_gold", "vls_bo_doan_silk.png", 0.55, metal=0.2)
    bm = bmesh.new()
    # Base plinth + upright stiles
    _add_box(bm, 0.0, 0.0, 0.14, 3.55, 0.88, 0.28, 0)
    for px in (-1.65, -0.55, 0.55, 1.65):
        _add_box(bm, px, 0.0, 1.65, 0.14, 0.74, 2.90, 0)
    # Horizontal shelf planks
    for pz in (0.34, 1.02, 1.70, 2.38, 3.06):
        _add_box(bm, 0.0, 0.0, pz, 3.50, 0.78, 0.09, 0)
    # Upturned Song-Ming crown roof bar
    _add_box(bm, 0.0, 0.0, 3.22, 3.88, 0.96, 0.16, 0)
    _add_box(bm, -1.96, 0.0, 3.32, 0.26, 0.96, 0.16, 2)
    _add_box(bm, 1.96, 0.0, 3.32, 0.26, 0.96, 0.16, 2)
    # Backboard & scroll cubbies
    _add_box(bm, 0.0, 0.24, 1.70, 3.24, 0.26, 2.66, 1)
    # Sculpted rolled silk scrolls protruding subtly on every shelf tier
    for tier_z in (0.58, 1.26, 1.94, 2.62):
        for sx in (-1.28, -0.92, -0.18, 0.18, 0.92, 1.28):
            _add_cone(bm, sx, -0.14, tier_z, 0.08, 0.08, 0.42, 8, 1, rot_x=math.pi * 0.5)
    _apply_box_uv(bm, 0.42)
    ob = _bm_to_obj("LangHoan_Bookshelf", bm, [m_wood, m_scrolls, m_gold])
    _export_objects_glb([ob], mesh_dir / "vls_lang_hoan_bookshelf.glb")

    # 6. vls_jade_maiden_statue.glb (Elevated lotus-jade dais + serene white-celadon marble Song-Ming maiden statue)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_marble = _make_mat("mat_vls_maiden_marble", "vls_jade_maiden_marble.png", 0.36, metal=0.05, emissive=0.14)
    m_dais = _make_mat("mat_vls_dais_jade", "vls_jade_cliff_albedo.png", 0.62)
    m_halo = _make_mat("mat_vls_maiden_halo", "vls_jade_crystal_glow.png", 0.28, emissive=0.45)
    bm = bmesh.new()
    # Two-tier octagonal carved lotus-jade dais
    _add_cone(bm, 0, 0, 0.16, 1.65, 1.52, 0.32, 8, 1)
    _add_cone(bm, 0, 0, 0.44, 1.28, 1.15, 0.24, 8, 1)
    # Sculpted lotus petals ringing the upper pedestal crown
    for i in range(12):
        a = (i / 12.0) * math.tau
        _add_uv_sphere(bm, math.cos(a) * 0.92, math.sin(a) * 0.92, 0.62, 0.24, 0.18, 0.14, 0, segs=8, rings=6)
    _add_cone(bm, 0, 0, 0.66, 0.92, 0.86, 0.18, 12, 0)

    # Graceful flowing tiered Song-Ming maiden robes (base z = 0.75..2.85)
    _add_cone(bm, 0.0, 0.0, 1.38, 0.72, 0.36, 1.28, 14, 0)  # Flowing wide lower skirt
    _add_cone(bm, 0.0, 0.0, 2.22, 0.34, 0.26, 0.62, 12, 0)  # Waist and upper bodice
    _add_uv_sphere(bm, 0.0, 0.0, 2.52, 0.34, 0.22, 0.18, 0, segs=12, rings=8)  # Shoulders
    # Flared celestial sleeves gracefully draped down the sides
    _add_cone(bm, -0.44, -0.08, 2.02, 0.24, 0.12, 0.86, 10, 0, rot_y=0.22, rot_x=-0.12)
    _add_cone(bm, 0.44, -0.08, 2.02, 0.24, 0.12, 0.86, 10, 0, rot_y=-0.22, rot_x=-0.12)
    # Flowing celestial silk ribbon arcing behind shoulders (iconic unmistakable Song-Ming silhouette!)
    for i in range(11):
        t = (i / 10.0) - 0.5
        ang = t * math.pi * 1.15
        rx = math.sin(ang) * 0.82
        rz = 2.55 + math.cos(ang) * 0.58
        ry = 0.18 + abs(t) * 0.16
        _add_uv_sphere(bm, rx, ry, rz, 0.11, 0.06, 0.11, 2, segs=8, rings=6)
    # Trailing ribbon tails descending gracefully along both sides
    for side in (-1.0, 1.0):
        for k in range(5):
            zf = 2.15 - k * 0.28
            xf = side * (0.76 + math.sin(k * 0.7) * 0.10)
            _add_uv_sphere(bm, xf, 0.16, zf, 0.09, 0.06, 0.18, 0, segs=8, rings=6)
    # Poised hands folded serenely at waist (facing -Y South in Blender -> +Z South in Three.js)
    _add_uv_sphere(bm, 0.0, -0.28, 2.18, 0.18, 0.12, 0.10, 0, segs=10, rings=6)
    # Neck, serene head, and classical Song-Ming high chignon bun + jade hairpin
    _add_cone(bm, 0.0, -0.02, 2.68, 0.10, 0.09, 0.20, 10, 0)
    _add_uv_sphere(bm, 0.0, -0.04, 2.92, 0.20, 0.21, 0.24, 0, segs=12, rings=8)
    _add_uv_sphere(bm, 0.0, 0.04, 3.20, 0.14, 0.14, 0.15, 0, segs=10, rings=6)
    _add_cone(bm, 0.0, 0.04, 3.22, 0.022, 0.022, 0.44, 6, 2, rot_y=math.pi * 0.5)
    _apply_box_uv(bm, 0.45)
    ob = _bm_to_obj("LangHoan_JadeMaidenStatue", bm, [m_marble, m_dais, m_halo])
    _export_objects_glb([ob], mesh_dir / "vls_jade_maiden_statue.glb")

    # 7. vls_bo_doan_cushion.glb (Worn crimson-gold silk kneeling cushion centered on low jade border mat)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_silk = _make_mat("mat_vls_bo_doan", "vls_bo_doan_silk.png", 0.78)
    m_mat = _make_mat("mat_vls_bo_doan_rim", "vls_jade_cliff_albedo.png", 0.82)
    bm_rim = bmesh.new()
    _add_cone(bm_rim, 0, 0, 0.025, 0.78, 0.74, 0.05, 8, 0)
    _apply_box_uv(bm_rim, 0.8)
    ob_rim = _bm_to_obj("BoDoan_StoneMat", bm_rim, [m_mat])

    bm_c = bmesh.new()
    _add_cone(bm_c, 0, 0, 0.09, 0.62, 0.56, 0.11, 16, 0)
    _add_uv_sphere(bm_c, 0, 0, 0.11, 0.58, 0.58, 0.06, 0, segs=16, rings=6)
    _apply_planar_top_uv(bm_c, 0.62)
    ob_c = _bm_to_obj("BoDoan_SilkCushion", bm_c, [m_silk])
    _export_objects_glb([ob_rim, ob_c], mesh_dir / "vls_bo_doan_cushion.glb")

    # 8. vls_bac_minh_rune_floor.glb (Flat circular R=8.5m etched 64-Hexagram black-and-white stone floor)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_floor = _make_mat("mat_vls_bac_minh_floor", "vls_bac_minh_floor.png", 0.80)
    m_rim = _make_mat("mat_vls_bac_minh_rim", "vls_cavern_jade_stone.png", 0.86)
    bm_fl = bmesh.new()
    _add_cone(bm_fl, 0, 0, 0.02, 8.5, 8.46, 0.04, 48, 0)
    _apply_planar_top_uv(bm_fl, 8.5)
    ob_fl = _bm_to_obj("BacMinh_HexagramFloor", bm_fl, [m_floor])

    # Subtle outer beveled rim ring strictly outside R=8.35m (0 interior obstruction!)
    bm_r = bmesh.new()
    for i in range(32):
        a = (i / 32.0) * math.tau
        _add_box(bm_r, math.cos(a) * 8.55, math.sin(a) * 8.55, 0.05, 1.72, 0.34, 0.10, 0, a + math.pi * 0.5)
    _apply_box_uv(bm_r, 0.35)
    ob_r = _bm_to_obj("BacMinh_OuterRim", bm_r, [m_rim])
    _export_objects_glb([ob_fl, ob_r], mesh_dir / "vls_bac_minh_rune_floor.glb")

    # 9. vls_bac_minh_pillar.glb (Carved dark-jade rune monolith with glowing cyan-jade trigram channels)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_pil = _make_mat("mat_vls_bac_minh_pillar", "vls_bac_minh_pillar.png", 0.62, metal=0.12, emissive=0.22)
    m_base = _make_mat("mat_vls_pillar_plinth", "vls_cavern_jade_stone.png", 0.86)
    m_orb = _make_mat("mat_vls_pillar_orb", "vls_jade_crystal_glow.png", 0.22, emissive=1.35)
    bm_p = bmesh.new()
    _add_cone(bm_p, 0, 0, 0.18, 0.68, 0.58, 0.36, 8, 1)
    _add_cone(bm_p, 0, 0, 0.44, 0.54, 0.48, 0.18, 8, 1)
    _add_cone(bm_p, 0, 0, 3.86, 0.48, 0.62, 0.24, 8, 1)
    _add_cone(bm_p, 0, 0, 4.06, 0.56, 0.34, 0.18, 8, 1)
    _add_uv_sphere(bm_p, 0, 0, 4.30, 0.20, 0.20, 0.26, 2, segs=10, rings=8)
    _apply_box_uv(bm_p, 0.55)
    ob_p = _bm_to_obj("BacMinh_PillarCap", bm_p, [m_pil, m_base, m_orb])

    bm_s = bmesh.new()
    _add_cone(bm_s, 0, 0, 2.15, 0.44, 0.40, 3.30, 8, 0)
    _apply_cyl_uv(bm_s, 0.50, 3.80)
    ob_s = _bm_to_obj("BacMinh_PillarShaft", bm_s, [m_pil])
    _export_objects_glb([ob_s, ob_p], mesh_dir / "vls_bac_minh_pillar.glb")


# ==============================================================================
# 3. BLENDER 5.2 RENDERED NORTH_VISTA_PARALLAX.PNG (1024x256 RGBA TRANSPARENT SKY)
# ==============================================================================
def _render_vista_in_blender(
    out_png: Path,
    layers: Sequence[Tuple[float, float, Tuple[float, float, float], float, float, int]],
    mist_bands: Sequence[Tuple[float, float, float, Tuple[float, float, float], float]],
    seed: int,
) -> None:
    import bmesh
    import bpy

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 2
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 256
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"

    cam_data = bpy.data.cameras.new("VistaCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 80.0
    cam_data.clip_end = 500.0
    cam_obj = bpy.data.objects.new("VistaCam", cam_data)
    cam_obj.location = (0.0, -30.0, 8.2)
    cam_obj.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    # Build layered 3D sculpted karst mountain / subterranean ridge silhouettes
    for li, (depth_y, base_z, rgb, amp_z, freq, octs) in enumerate(layers):
        mat = bpy.data.materials.new(f"VistaLayer_{li}")
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        em = nt.nodes.new("ShaderNodeEmission")
        # Vertical atmospheric gradient within each mountain layer via Geometry Z
        geom = nt.nodes.new("ShaderNodeNewGeometry")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.inputs["From Min"].default_value = -2.0
        mr.inputs["From Max"].default_value = base_z + amp_z
        mr.inputs["To Min"].default_value = 0.0
        mr.inputs["To Max"].default_value = 1.0
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        # Mistier pale haze near mountain valley floor, deeper jade/ink at ridge crown
        valley_col = (min(1.0, rgb[0] * 1.18 + 0.12), min(1.0, rgb[1] * 1.16 + 0.12), min(1.0, rgb[2] * 1.14 + 0.12), 1.0)
        crown_col = (rgb[0], rgb[1], rgb[2], 1.0)
        mix.inputs[6].default_value = valley_col
        mix.inputs[7].default_value = crown_col
        nt.links.new(geom.outputs["Position"], sep.inputs["Vector"])
        nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
        nt.links.new(mr.outputs["Result"], mix.inputs[0])
        nt.links.new(mix.outputs[2], em.inputs["Color"])
        em.inputs["Strength"].default_value = 1.0
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])

        bm = bmesh.new()
        steps = 160
        span_x = 88.0
        bot_verts = []
        top_verts = []
        for i in range(steps + 1):
            t = i / float(steps)
            wx = -span_x * 0.5 + span_x * t
            # Pure harmonic + steep karst spire peaks
            h = base_z
            f_cur = freq
            a_cur = amp_z
            for o in range(octs):
                ph = (seed * 0.17 + li * 2.3 + o * 1.71)
                wave = abs(math.sin(wx * f_cur + ph))
                # Sharper karst pinnacle crest
                h += a_cur * (wave ** 1.35)
                f_cur *= 2.05
                a_cur *= 0.48
            # Gentle frame edge taper
            edge_w = math.sin(t * math.pi) ** 0.25
            h = -2.0 + (h + 2.0) * (0.45 + 0.55 * edge_w)
            bot_verts.append(bm.verts.new((wx, depth_y, -4.0)))
            top_verts.append(bm.verts.new((wx, depth_y, h)))
        for i in range(steps):
            bm.faces.new((bot_verts[i], bot_verts[i + 1], top_verts[i + 1], top_verts[i]))
        mesh = bpy.data.meshes.new(f"VistaMesh_{li}")
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(f"VistaMesh_{li}", mesh)
        scene.collection.objects.link(obj)

    # Soft translucent mist ribbons between depth layers
    for mi, (depth_y, z_mid, h_band, rgb, alpha) in enumerate(mist_bands):
        mat = bpy.data.materials.new(f"MistBand_{mi}")
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        mix_sh = nt.nodes.new("ShaderNodeMixShader")
        transp = nt.nodes.new("ShaderNodeBsdfTransparent")
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
        em.inputs["Strength"].default_value = 1.0
        mix_sh.inputs["Fac"].default_value = alpha
        nt.links.new(transp.outputs["BSDF"], mix_sh.inputs[1])
        nt.links.new(em.outputs["Emission"], mix_sh.inputs[2])
        nt.links.new(mix_sh.outputs["Shader"], out.inputs["Surface"])

        bm = bmesh.new()
        steps = 80
        bvs, tvs = [], []
        for i in range(steps + 1):
            wx = -44.0 + 88.0 * (i / float(steps))
            wob = math.sin(wx * 0.19 + mi * 1.8) * 0.85
            bvs.append(bm.verts.new((wx, depth_y, z_mid - h_band * 0.5 + wob)))
            tvs.append(bm.verts.new((wx, depth_y, z_mid + h_band * 0.5 + wob * 0.7)))
        for i in range(steps):
            bm.faces.new((bvs[i], bvs[i + 1], tvs[i + 1], tvs[i]))
        mesh = bpy.data.meshes.new(f"MistMesh_{mi}")
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(f"MistMesh_{mi}", mesh)
        scene.collection.objects.link(obj)

    out_png.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(out_png)
    bpy.ops.render.render(write_still=True)
    print(f"Exported {out_png} ({out_png.stat().st_size} bytes)")


def render_both_parallax_vistas_in_blender() -> None:
    # 1. Vo Luong Son: misty layered pale celadon-jade Yunnan karst peaks
    _render_vista_in_blender(
        VO_LUONG_ZONE_DIR / "north_vista_parallax.png",
        layers=[
            (38.0, 5.2, (0.58, 0.72, 0.74), 7.8, 0.085, 3),  # Far pale blue-jade karst spires
            (28.0, 3.6, (0.42, 0.58, 0.58), 6.8, 0.115, 3),  # Mid celadon karst peaks
            (18.0, 2.2, (0.28, 0.44, 0.42), 5.6, 0.145, 3),  # Near deep pine-jade crags
            (10.0, 0.8, (0.18, 0.30, 0.27), 3.8, 0.190, 2),  # Foreground misty foothills
        ],
        mist_bands=[
            (33.0, 4.2, 4.2, (0.85, 0.92, 0.90), 0.34),
            (23.0, 2.4, 3.6, (0.82, 0.90, 0.88), 0.30),
            (13.5, 0.8, 2.8, (0.78, 0.88, 0.84), 0.24),
        ],
        seed=701,
    )
    # 2. Dong Phu Vo Luong Son: deep glowing subterranean jade cavern horizon silhouette
    _render_vista_in_blender(
        DONG_PHU_ZONE_DIR / "north_vista_parallax.png",
        layers=[
            (36.0, 5.0, (0.10, 0.20, 0.22), 6.2, 0.095, 3),
            (24.0, 3.4, (0.07, 0.15, 0.17), 5.4, 0.135, 3),
            (12.0, 1.8, (0.05, 0.10, 0.12), 4.2, 0.180, 2),
        ],
        mist_bands=[
            (30.0, 3.8, 3.4, (0.28, 0.78, 0.68), 0.22),
            (18.0, 2.0, 2.6, (0.22, 0.68, 0.62), 0.18),
        ],
        seed=709,
    )


def build_all() -> None:
    tex_paths = generate_all_vls_textures()
    print(f"Generated {len(tex_paths)} bespoke 18C textures.")
    utils.run_blender_script(Path(__file__), ("--blender-only",))


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    if "--blender-only" in argv:
        build_all_vls_glbs_in_blender()
        render_both_parallax_vistas_in_blender()
    else:
        build_all()
