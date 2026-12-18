"""Shared HD-2D Wandering Sword pixel hygiene, faceless skin, and regional cel quantization helpers."""

from __future__ import annotations

import math
from collections import deque
from typing import Any

import numpy as np

INK_RGB = np.array([27, 22, 19], dtype=np.uint8)
SAFE_DARK_RGB = np.array([29, 23, 21], dtype=np.uint8)
WS_SKIN_WARM_F32 = np.array([236.0, 174.0, 120.0], dtype=np.float32) / 255.0

_RGB_TO_YCBCR = np.array(
    [
        [0.2990, 0.5870, 0.1140],
        [-0.1687, -0.3313, 0.5000],
        [0.5000, -0.4187, -0.0813],
    ],
    dtype=np.float32,
)


def _label_cc_2d(mask: np.ndarray, eight_conn: bool = False) -> tuple[np.ndarray, int]:
    """Pure-NumPy/Python 4- or 8-connected component labeler (zero scipy dependency)."""
    h, w = mask.shape
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        return np.zeros((h, w), dtype=np.int32), 0
    m = mask.tolist()
    lbl = [[0] * w for _ in range(h)]
    offsets = (
        ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1))
        if eight_conn
        else ((-1, 0), (1, 0), (0, -1), (0, 1))
    )
    cid = 0
    q: deque[tuple[int, int]] = deque()
    for sy, sx in zip(ys.tolist(), xs.tolist()):
        if lbl[sy][sx] != 0:
            continue
        cid += 1
        lbl[sy][sx] = cid
        q.append((sy, sx))
        while q:
            y, x = q.popleft()
            for dy, dx in offsets:
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and m[ny][nx] and lbl[ny][nx] == 0:
                    lbl[ny][nx] = cid
                    q.append((ny, nx))
    return np.asarray(lbl, dtype=np.int32), cid


def _binary_fill_holes_2d(mask: np.ndarray) -> np.ndarray:
    """Fill 4-connected interior False cavities inside True regions via border BFS."""
    h, w = mask.shape
    if h == 0 or w == 0:
        return mask.copy()
    m = mask.tolist()
    ext = [[False] * w for _ in range(h)]
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        if not m[0][x] and not ext[0][x]:
            ext[0][x] = True; q.append((0, x))
        if not m[h - 1][x] and not ext[h - 1][x]:
            ext[h - 1][x] = True; q.append((h - 1, x))
    for y in range(1, h - 1):
        if not m[y][0] and not ext[y][0]:
            ext[y][0] = True; q.append((y, 0))
        if not m[y][w - 1] and not ext[y][w - 1]:
            ext[y][w - 1] = True; q.append((y, w - 1))
    while q:
        y, x = q.popleft()
        if y > 0 and not m[y - 1][x] and not ext[y - 1][x]:
            ext[y - 1][x] = True; q.append((y - 1, x))
        if y + 1 < h and not m[y + 1][x] and not ext[y + 1][x]:
            ext[y + 1][x] = True; q.append((y + 1, x))
        if x > 0 and not m[y][x - 1] and not ext[y][x - 1]:
            ext[y][x - 1] = True; q.append((y, x - 1))
        if x + 1 < w and not m[y][x + 1] and not ext[y][x + 1]:
            ext[y][x + 1] = True; q.append((y, x + 1))
    return ~np.asarray(ext, dtype=bool)


def dilate_cutout_rgb(arr_f32: np.ndarray, alpha_seed: float = 0.50) -> np.ndarray:
    """Propagate nearest opaque RGB via pure-NumPy 1+JFA Voronoi into alpha < alpha_seed pixels."""
    out = arr_f32.copy()
    alpha = out[:, :, 3]
    if float(alpha.min()) >= 0.99:
        return out
    opaque = alpha >= alpha_seed
    if not np.any(opaque):
        opaque = alpha > 0.08
    if not np.any(opaque) or np.all(opaque):
        return out

    h, w = opaque.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.int32)
    seed_y = np.where(opaque, yy, -1)
    seed_x = np.where(opaque, xx, -1)
    best_d2 = np.where(opaque, 0, np.int64(1 << 60))

    max_dim = max(h, w)
    step = 1
    while step * 2 < max_dim:
        step *= 2
    steps: list[int] = []
    cur_s = step
    while cur_s >= 1:
        steps.append(cur_s)
        cur_s //= 2
    steps.append(1)

    for s in steps:
        for dy in (-s, 0, s):
            sy0 = max(0, -dy); sy1 = min(h, h - dy)
            dy0 = sy0 + dy; dy1 = sy1 + dy
            if sy1 <= sy0:
                continue
            for dx in (-s, 0, s):
                if dy == 0 and dx == 0:
                    continue
                sx0 = max(0, -dx); sx1 = min(w, w - dx)
                dx0 = sx0 + dx; dx1 = sx1 + dx
                if sx1 <= sx0:
                    continue
                cand_y = seed_y[sy0:sy1, sx0:sx1]
                cand_x = seed_x[sy0:sy1, sx0:sx1]
                valid = cand_y >= 0
                if not np.any(valid):
                    continue
                dist2 = (cand_y.astype(np.int64) - yy[dy0:dy1, dx0:dx1]) ** 2 + (cand_x.astype(np.int64) - xx[dy0:dy1, dx0:dx1]) ** 2
                better = valid & (dist2 < best_d2[dy0:dy1, dx0:dx1])
                if np.any(better):
                    sub_y = seed_y[dy0:dy1, dx0:dx1]
                    sub_x = seed_x[dy0:dy1, dx0:dx1]
                    sub_d = best_d2[dy0:dy1, dx0:dx1]
                    sub_y[better] = cand_y[better]
                    sub_x[better] = cand_x[better]
                    sub_d[better] = dist2[better]

    target = ~opaque
    valid_t = target & (seed_y >= 0)
    if np.any(valid_t):
        out[valid_t, :3] = out[seed_y[valid_t], seed_x[valid_t], :3]
    return out


def _connected_from_seed(mask: np.ndarray, seed: np.ndarray) -> np.ndarray:
    """Fast 4-connected flood fill inside boolean mask starting from seed pixels."""
    h, w = mask.shape
    out = seed & mask
    q: deque[tuple[int, int]] = deque(zip(*np.nonzero(out)))
    while q:
        y, x = q.popleft()
        if y > 0 and mask[y - 1, x] and not out[y - 1, x]:
            out[y - 1, x] = True
            q.append((y - 1, x))
        if y + 1 < h and mask[y + 1, x] and not out[y + 1, x]:
            out[y + 1, x] = True
            q.append((y + 1, x))
        if x > 0 and mask[y, x - 1] and not out[y, x - 1]:
            out[y, x - 1] = True
            q.append((y, x - 1))
        if x + 1 < w and mask[y, x + 1] and not out[y, x + 1]:
            out[y, x + 1] = True
            q.append((y, x + 1))
    return out


def clean_human_face_albedo(arr_f32: np.ndarray, actor_id: str) -> np.ndarray:
    """Replace human face/head skin with uniform faceless tone while preserving scalp, topknots, headdress, and wood dummy."""
    if actor_id.startswith("mob_moc_nhan"):
        return arr_f32
    # Work in top-down UV order so vt=0 is top of scalp and vt=1 is bottom of texture.
    td = arr_f32[::-1].copy()
    rgb = td[:, :, :3]
    h, w, _ = rgb.shape
    ys_grid, xs_grid = np.mgrid[0:h, 0:w]
    u = xs_grid / float(w)
    vt = ys_grid / float(h)

    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    skin_cand = (
        (u >= 0.32)
        & (u <= 0.68)
        & (vt >= 0.34)
        & (vt <= 0.56)
        & (r > g)
        & (g > b)
        & (r > 0.40)
        & (g > 0.24)
        & ((r - b) > 0.045)
    )
    if int(np.sum(skin_cand)) >= 36:
        pts = rgb[skin_cand]
        luma_cand = 0.299 * pts[:, 0] + 0.587 * pts[:, 1] + 0.114 * pts[:, 2]
        bright_mask = luma_cand >= np.percentile(luma_cand, 50)
        skin_med = np.median(pts[bright_mask], axis=0).astype(np.float32)
    else:
        skin_med = WS_SKIN_WARM_F32.copy()

    # Keep per-actor complexion diversity while adding subtle sunlit Wandering Sword warmth.
    base_skin = np.clip(skin_med * 0.62 + WS_SKIN_WARM_F32 * 0.38, 0.0, 1.0).astype(np.float32)

    luma = 0.299 * r + 0.587 * g + 0.114 * b
    dist_to_skin = np.linalg.norm(rgb - skin_med[None, None, :], axis=2)

    # Preserve continuous dark scalp hair / forehead hairline dipping slightly past vt=0.24 (e.g. bb058, da009).
    hair_cand = (luma < 0.30) & (dist_to_skin > 0.24) & (vt <= 0.34) & (u >= 0.22) & (u <= 0.78)
    hair_seed = (vt <= 0.21) & hair_cand
    scalp_hair = _connected_from_seed(hair_cand, hair_seed)

    # Strict front-face UV rectangle keeps top scalp (vt < 0.23) and side hair/topknots (vt > 0.65) untouched.
    front_face = (u >= 0.28) & (u <= 0.72) & (vt >= 0.235) & (vt <= 0.65) & (~scalp_hair)
    mouth_zone = (u >= 0.40) & (u <= 0.60) & (vt >= 0.64) & (vt <= 0.755)
    chin_neck = (
        (u >= 0.42)
        & (u <= 0.58)
        & (vt >= 0.64)
        & (vt <= 0.82)
        & (dist_to_skin < 0.16)
        & (r > g)
        & (g > b)
        & ((r - b) > 0.04)
    )
    temple_skin = (
        (u >= 0.24)
        & (u <= 0.76)
        & (vt >= 0.30)
        & (vt <= 0.62)
        & (dist_to_skin < 0.14)
        & (r > g)
        & (g > b)
        & ((r - b) > 0.04)
        & (~scalp_hair)
    )
    replace_mask = front_face | mouth_zone | chin_neck | temple_skin

    td[replace_mask, :3] = base_skin
    return np.ascontiguousarray(td[::-1])


def bilateral_smooth_rgb(
    rgb_f32: np.ndarray,
    iters: int = 2,
    sigma_c: float = 0.11,
    strides: tuple[int, ...] | None = None,
) -> np.ndarray:
    """Fast vectorized multi-scale 3x3 edge-preserving bilateral smoothing on RGB float32 [0..1]."""
    cur = rgb_f32.copy()
    h, w, _ = cur.shape
    inv_2s2 = 1.0 / (2.0 * sigma_c * sigma_c)
    step_list = strides if strides is not None else tuple(1 for _ in range(iters))
    for st in step_list:
        pad = np.pad(cur, ((st, st), (st, st), (0, 0)), mode="edge")
        acc = np.zeros_like(cur)
        wsum = np.zeros((h, w), dtype=np.float32)
        for dy in (-st, 0, st):
            for dx in (-st, 0, st):
                nb = pad[st + dy : st + dy + h, st + dx : st + dx + w]
                diff = cur - nb
                d2 = diff[:, :, 0] ** 2 + diff[:, :, 1] ** 2 + diff[:, :, 2] ** 2
                sp = 1.0 if (dx == 0 and dy == 0) else (0.72 if dx * dy == 0 else 0.45)
                wt = np.exp(-d2 * inv_2s2) * sp
                acc += nb * wt[:, :, None]
                wsum += wt
        cur = acc / np.maximum(wsum[:, :, None], 1e-5)
    return np.clip(cur, 0.0, 1.0)


def clamp_specular_and_dark_spikes(rgb_f32: np.ndarray) -> np.ndarray:
    """Clamp isolated PBR specular glare spikes and lift ultra-crushed blacks above outline ink."""
    luma = 0.299 * rgb_f32[:, :, 0] + 0.587 * rgb_f32[:, :, 1] + 0.114 * rgb_f32[:, :, 2]
    h, w = luma.shape
    pad = np.pad(luma, 1, mode="edge")
    nb9 = np.stack([pad[1 + dy : 1 + dy + h, 1 + dx : 1 + dx + w] for dy in (-1, 0, 1) for dx in (-1, 0, 1)], axis=0)
    med_luma = np.partition(nb9, 4, axis=0)[4]
    out = rgb_f32.copy()

    # Clamp local specular hotspots (shiny metal/silk highlights that alias into white confetti).
    spike = luma > (med_luma + 0.14)
    if np.any(spike):
        target_l = np.maximum(med_luma[spike] + 0.05, 0.08)
        scale = target_l / np.maximum(luma[spike], 1e-4)
        out[spike] = np.clip(out[spike] * scale[:, None], 0.0, 1.0)

    # Gentle dark floor above #1b1613 outline ink without graying true blacks.
    luma2 = 0.299 * out[:, :, 0] + 0.587 * out[:, :, 1] + 0.114 * out[:, :, 2]
    too_dark = luma2 < 0.045
    if np.any(too_dark):
        lift = np.minimum(2.0, 0.055 / np.maximum(luma2[too_dark], 0.028))
        out[too_dark] = np.clip(out[too_dark] * lift[:, None], 0.0, 1.0)
        still_zero = (out[:, :, 0] < 0.03) & (out[:, :, 1] < 0.025) & (out[:, :, 2] < 0.03)
        if np.any(still_zero):
            out[still_zero, 0] = np.maximum(out[still_zero, 0], 0.035)
            out[still_zero, 1] = np.maximum(out[still_zero, 1], 0.030)
            out[still_zero, 2] = np.maximum(out[still_zero, 2], 0.038)
    return out


def simplify_material_albedo(
    arr_f32: np.ndarray,
    is_cutout: bool,
    is_face: bool,
    is_skin: bool,
    actor_id: str,
) -> np.ndarray:
    """Apply RC-B3 cutout dilation, faceless face uniformization, and RC-B1 PBR noise simplification."""
    out = arr_f32.copy()
    has_transp = is_cutout or bool(np.any(out[:, :, 3] < 0.99))
    if has_transp:
        out = dilate_cutout_rgb(out, alpha_seed=0.50)

    if is_face:
        out = clean_human_face_albedo(out, actor_id)
    elif is_skin:
        out[:, :, :3] = np.clip(out[:, :, :3] * 0.80 + WS_SKIN_WARM_F32 * 0.20, 0.0, 1.0)

    if not is_face:
        out[:, :, :3] = bilateral_smooth_rgb(out[:, :, :3], sigma_c=0.13, strides=(1, 1, 2, 2))
        out[:, :, :3] = clamp_specular_and_dark_spikes(out[:, :, :3])
    else:
        # Smooth around wood dummy or remaining hairline border without blurring skin edge.
        out[:, :, :3] = bilateral_smooth_rgb(out[:, :, :3], iters=1, sigma_c=0.09)

    if has_transp:
        out = dilate_cutout_rgb(out, alpha_seed=0.50)
    return out


def downsample_tile_mode(
    rgba_hi: np.ndarray,
    out_res: int,
    render_scale: int,
    is_weapon: bool = False,
    is_hair: bool = False,
) -> np.ndarray:
    """Integer block downsample using kernel-density majority/mode RGB selection and binary alpha."""
    s = render_scale
    assert rgba_hi.shape[0] == out_res * s and rgba_hi.shape[1] == out_res * s
    blk = (
        rgba_hi.reshape(out_res, s, out_res, s, 4)
        .transpose(0, 2, 1, 3, 4)
        .reshape(out_res * out_res, s * s, 4)
    )
    alpha_blk = blk[:, :, 3].astype(np.float32)
    mask = alpha_blk >= 128.0
    cnt = mask.sum(axis=1)
    cnt_grid = cnt.reshape(out_res, out_res)
    pad_cnt = np.pad(cnt_grid, 1, mode="constant", constant_values=0)
    adj_strong = (
        (pad_cnt[:-2, 1:-1] >= 3)
        | (pad_cnt[2:, 1:-1] >= 3)
        | (pad_cnt[1:-1, :-2] >= 3)
        | (pad_cnt[1:-1, 2:] >= 3)
    ).reshape(-1)

    out_flat = np.zeros((out_res * out_res, 4), dtype=np.uint8)
    min_k = 1 if is_weapon else (2 if is_hair else 3)
    inv_2sig2 = 1.0 / (2.0 * 18.0 * 18.0)

    for k in range(1, s * s + 1):
        if is_weapon or k >= min_k:
            idx_k = np.nonzero(cnt == k)[0]
        elif k == 2:
            idx_k = np.nonzero((cnt == 2) & adj_strong)[0]
        else:
            continue
        if len(idx_k) == 0:
            continue

        pts = blk[idx_k][mask[idx_k]][:, :3].reshape(len(idx_k), k, 3).astype(np.float32)
        if k == 1:
            chosen = pts[:, 0, :]
        else:
            awts = (alpha_blk[idx_k][mask[idx_k]].reshape(len(idx_k), k) / 255.0) ** 2
            diff = pts[:, :, None, :] - pts[:, None, :, :]
            d2 = np.sum(diff * diff, axis=3)
            sim = np.exp(-d2 * inv_2sig2) * awts[:, None, :]
            density = np.sum(sim, axis=2)
            # Break ties deterministically by closeness to block weighted centroid + alpha, never index 0.
            wsum = np.maximum(awts.sum(axis=1, keepdims=True), 1e-4)
            centroid = np.sum(pts * awts[:, :, None], axis=1, keepdims=True) / wsum[:, :, None]
            cd2 = np.sum((pts - centroid) ** 2, axis=2)
            score = density + awts * 0.05 - cd2 * 1e-5
            best_i = np.argmax(score, axis=1)
            chosen = pts[np.arange(len(idx_k)), best_i]

        out_flat[idx_k, :3] = np.clip(np.round(chosen), 0, 255).astype(np.uint8)
        out_flat[idx_k, 3] = 255

    out = out_flat.reshape(out_res, out_res, 4)
    if is_weapon:
        aw_m = out[:, :, 3] == 255
        if np.any(aw_m):
            pad_w = np.pad(aw_m, 1, mode="constant", constant_values=False)
            pad_rgb = np.pad(out[:, :, :3], ((1, 1), (1, 1), (0, 0)), mode="constant")
            solo_h_l = aw_m & (~pad_w[1:-1, :-2]) & (~pad_w[1:-1, 2:])
            fill_r = (~aw_m) & np.pad(solo_h_l[:, :-1], ((0, 0), (1, 0)), mode="constant", constant_values=False)
            if np.any(fill_r):
                out[fill_r, :3] = pad_rgb[1:-1, :-2][fill_r]
                out[fill_r, 3] = 255
                aw_m = out[:, :, 3] == 255
                pad_w = np.pad(aw_m, 1, mode="constant", constant_values=False)
                pad_rgb = np.pad(out[:, :, :3], ((1, 1), (1, 1), (0, 0)), mode="constant")
            solo_v_u = aw_m & (~pad_w[:-2, 1:-1]) & (~pad_w[2:, 1:-1])
            fill_d = (~aw_m) & np.pad(solo_v_u[:-1, :], ((1, 0), (0, 0)), mode="constant", constant_values=False)
            if np.any(fill_d):
                out[fill_d, :3] = pad_rgb[:-2, 1:-1][fill_d]
                out[fill_d, 3] = 255
    return out


def _fill_from_exact_neighbor(out: np.ndarray, body_mask: np.ndarray, fill_mask: np.ndarray) -> None:
    """Fill pixels in fill_mask by picking an existing exact RGB from opaque 4-neighbors (palette-safe)."""
    h, w, _ = out.shape
    ys, xs = np.nonzero(fill_mask)
    for y, x in zip(ys.tolist(), xs.tolist()):
        nbs = []
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < h and 0 <= nx < w and body_mask[ny, nx]:
                nbs.append(out[ny, nx, :3])
        if not nbs:
            continue
        if len(nbs) == 1:
            rep = nbs[0]
        else:
            arr = np.stack(nbs, axis=0).astype(np.float32)
            pd = np.linalg.norm(arr[:, None, :] - arr[None, :, :], axis=2).sum(axis=1)
            rep = nbs[int(np.argmin(pd))]
        out[y, x, :3] = rep
        out[y, x, 3] = 255


def fill_enclosed_pinholes(rgba: np.ndarray, max_hole_px: int = 5, palette_safe: bool = False) -> np.ndarray:
    """Fill enclosed <= max_hole_px transparent pinholes inside opaque silhouettes (2 passes Step1+Step2)."""
    out = rgba.copy()
    if not np.any(out[:, :, 3] == 255):
        return out

    for _outer in range(2):
        changed_any = False
        alpha = out[:, :, 3] == 255
        # Step 1: 4-connected background components not touching the tile border.
        bg_lbl, bg_num = _label_cc_2d(~alpha, eight_conn=False)
        if bg_num > 0:
            border_ids = set(np.unique(bg_lbl[0, :])) | set(np.unique(bg_lbl[-1, :])) | set(np.unique(bg_lbl[:, 0])) | set(np.unique(bg_lbl[:, -1]))
            sizes = np.bincount(bg_lbl.ravel())
            hole_mask = np.zeros_like(alpha)
            for cid in range(1, bg_num + 1):
                if cid not in border_ids and sizes[cid] <= max_hole_px:
                    hole_mask |= bg_lbl == cid
            if np.any(hole_mask):
                for _ in range(4):
                    cur_a = out[:, :, 3] == 255
                    pad_a = np.pad(cur_a, 1, mode="constant", constant_values=False)
                    aU, aD, aL, aR = pad_a[:-2, 1:-1], pad_a[2:, 1:-1], pad_a[1:-1, :-2], pad_a[1:-1, 2:]
                    n4 = aU.astype(np.int32) + aD.astype(np.int32) + aL.astype(np.int32) + aR.astype(np.int32)
                    fill_now = hole_mask & (~cur_a) & (n4 >= 1)
                    if not np.any(fill_now):
                        break
                    changed_any = True
                    if palette_safe:
                        _fill_from_exact_neighbor(out, cur_a, fill_now)
                    else:
                        pad_rgb = np.pad(out[:, :, :3].astype(np.float32), ((1, 1), (1, 1), (0, 0)), mode="constant")
                        sum_rgb = (
                            pad_rgb[:-2, 1:-1] * aU[:, :, None]
                            + pad_rgb[2:, 1:-1] * aD[:, :, None]
                            + pad_rgb[1:-1, :-2] * aL[:, :, None]
                            + pad_rgb[1:-1, 2:] * aR[:, :, None]
                        )
                        out[fill_now, :3] = np.clip(np.round(sum_rgb[fill_now] / np.maximum(1, n4[fill_now, None])), 0, 255).astype(np.uint8)
                        out[fill_now, 3] = 255

        # Step 2: 1px pinch holes with >=3 opaque 4-neighbors or vertical bridge n8 >= 5.
        a = out[:, :, 3] == 255
        pad_a = np.pad(a, 1, mode="constant", constant_values=False)
        aU, aD, aL, aR = pad_a[:-2, 1:-1], pad_a[2:, 1:-1], pad_a[1:-1, :-2], pad_a[1:-1, 2:]
        n4 = aU.astype(np.int32) + aD.astype(np.int32) + aL.astype(np.int32) + aR.astype(np.int32)
        n8 = (
            n4
            + pad_a[:-2, :-2].astype(np.int32)
            + pad_a[:-2, 2:].astype(np.int32)
            + pad_a[2:, :-2].astype(np.int32)
            + pad_a[2:, 2:].astype(np.int32)
        )
        pinch = (~a) & ((n4 >= 3) | (aU & aD & (n8 >= 5)))
        if np.any(pinch):
            changed_any = True
            if palette_safe:
                _fill_from_exact_neighbor(out, a, pinch)
            else:
                pad_rgb = np.pad(out[:, :, :3].astype(np.float32), ((1, 1), (1, 1), (0, 0)), mode="constant")
                sum_rgb = (
                    pad_rgb[:-2, 1:-1] * aU[:, :, None]
                    + pad_rgb[2:, 1:-1] * aD[:, :, None]
                    + pad_rgb[1:-1, :-2] * aL[:, :, None]
                    + pad_rgb[1:-1, 2:] * aR[:, :, None]
                )
                out[pinch, :3] = np.clip(np.round(sum_rgb[pinch] / np.maximum(1, n4[pinch, None])), 0, 255).astype(np.uint8)
                out[pinch, 3] = 255
        if not changed_any:
            break
    return out


def bridge_1px_breaks_and_prune_islands(
    rgba: np.ndarray,
    is_whole_body: bool = False,
) -> np.ndarray:
    """Bridge 1px gaps separating thin strands/beads/tips from body, then prune 1-4px floating dust."""
    out = rgba.copy()
    alpha = out[:, :, 3] == 255
    if not np.any(alpha):
        return out

    # 1. Bridge 1px breaks between small fragments (<= 8px) and larger components (>= 10px).
    lbl, num = _label_cc_2d(alpha, eight_conn=True)
    if num > 1:
        sizes = np.bincount(lbl.ravel())
        max_sz = int(sizes[1:].max())
        if max_sz >= 10:
            small_ids = {int(i) for i in range(1, num + 1) if 2 <= sizes[i] <= 8}
            large_ids = {int(i) for i in range(1, num + 1) if sizes[i] >= 10}
            if small_ids and large_ids:
                h, w = alpha.shape
                ys, xs = np.nonzero(~alpha)
                for y, x in zip(ys.tolist(), xs.tolist()):
                    y0, y1 = max(0, y - 1), min(h, y + 2)
                    x0, x1 = max(0, x - 1), min(w, x + 2)
                    nb_lbls = set(np.unique(lbl[y0:y1, x0:x1]).tolist()) - {0}
                    if not (nb_lbls & small_ids) or not (nb_lbls & large_ids):
                        continue
                    # Pick color from cardinal opaque neighbor if available, else 8-neighbor.
                    card_cols = []
                    for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                        if 0 <= ny < h and 0 <= nx < w and out[ny, nx, 3] == 255:
                            card_cols.append(out[ny, nx, :3].astype(np.float32))
                    if not card_cols:
                        for ny in range(y0, y1):
                            for nx in range(x0, x1):
                                if out[ny, nx, 3] == 255:
                                    card_cols.append(out[ny, nx, :3].astype(np.float32))
                    if card_cols:
                        out[y, x, :3] = np.clip(np.round(np.mean(card_cols, axis=0)), 0, 255).astype(np.uint8)
                        out[y, x, 3] = 255

    # 2. Prune remaining disconnected floating islands (1-6px on sheets, 1-4px on parts).
    alpha2 = out[:, :, 3] == 255
    lbl2, num2 = _label_cc_2d(alpha2, eight_conn=True)
    if num2 > 1:
        sizes2 = np.bincount(lbl2.ravel())
        max_sz2 = int(sizes2[1:].max())
        min_keep = 7 if (is_whole_body and max_sz2 >= 24) else (5 if max_sz2 >= 10 else 1)
        if min_keep > 1:
            for cid in range(1, num2 + 1):
                if sizes2[cid] < min_keep:
                    out[lbl2 == cid] = 0
    return out


def scrub_stray_pixels(rgba: np.ndarray, dist_thresh: float = 44.0, passes: int = 2) -> np.ndarray:
    """Replace isolated interior wrong-color pixels differing > dist_thresh from all non-ink 4-neighbors."""
    out = rgba.copy()
    h, w, _ = out.shape
    ink_mask = (out[:, :, 3] == 255) & (out[:, :, 0] == 27) & (out[:, :, 1] == 22) & (out[:, :, 2] == 19)
    non_ink_fg = (out[:, :, 3] == 255) & (~ink_mask)
    if not np.any(non_ink_fg):
        return out

    for _ in range(passes):
        rgb = out[:, :, :3].astype(np.float32)
        changed = False
        ys, xs = np.nonzero(non_ink_fg)
        for y, x in zip(ys.tolist(), xs.tolist()):
            nbs: list[np.ndarray] = []
            for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if 0 <= ny < h and 0 <= nx < w and non_ink_fg[ny, nx]:
                    nbs.append(rgb[ny, nx])
            if len(nbs) < 2:
                continue
            cur = rgb[y, x]
            dists = [float(np.linalg.norm(cur - nb)) for nb in nbs]
            rep_arr: np.ndarray | None = None
            if min(dists) > dist_thresh:
                nb_arr = np.stack(nbs, axis=0)
                pd = np.linalg.norm(nb_arr[:, None, :] - nb_arr[None, :, :], axis=2).sum(axis=1)
                rep_arr = nb_arr[int(np.argmin(pd))]
            elif len(nbs) >= 3:
                nb_arr = np.stack(nbs, axis=0)
                pd = np.linalg.norm(nb_arr[:, None, :] - nb_arr[None, :, :], axis=2)
                agree_cnt = np.sum(pd < 26.0, axis=1)
                best_i = int(np.argmax(agree_cnt))
                if int(agree_cnt[best_i]) >= len(nbs) - 1:
                    maj = nb_arr[pd[best_i] < 26.0]
                    if min(float(np.linalg.norm(cur - m)) for m in maj) > min(dist_thresh, 40.0):
                        med = np.median(maj, axis=0)
                        rep_arr = maj[int(np.argmin(np.linalg.norm(maj - med[None, :], axis=1)))]
            if rep_arr is not None:
                rep_u8 = np.clip(np.round(rep_arr), 0, 255).astype(np.uint8)
                out[y, x, :3] = rep_u8
                rgb[y, x] = rep_u8.astype(np.float32)
                changed = True
        if not changed:
            break
    return out


def scrub_2px_specks(rgba: np.ndarray, dist_thresh: float = 48.0) -> np.ndarray:
    """Replace isolated 1x2 / 2x1 non-ink color specks surrounded by >=5 homogeneous cloth/body neighbors."""
    out = rgba.copy()
    h, w, _ = out.shape
    ink_mask = (out[:, :, 3] == 255) & (out[:, :, 0] == 27) & (out[:, :, 1] == 22) & (out[:, :, 2] == 19)
    non_ink_fg = (out[:, :, 3] == 255) & (~ink_mask)
    if not np.any(non_ink_fg):
        return out
    rgb = out[:, :, :3].astype(np.float32)
    for dy, dx in ((0, 1), (1, 0)):
        ys, xs = np.nonzero(non_ink_fg[: h - dy, : w - dx] & non_ink_fg[dy:, dx:])
        for y, x in zip(ys.tolist(), xs.tolist()):
            p1, p2 = (y, x), (y + dy, x + dx)
            if float(np.linalg.norm(rgb[p1] - rgb[p2])) > 32.0:
                continue
            border_coords = {
                (ny, nx)
                for cy, cx in (p1, p2)
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1))
                if (ny, nx) not in (p1, p2) and 0 <= ny < h and 0 <= nx < w and non_ink_fg[ny, nx]
            }
            if len(border_coords) < 5:
                continue
            bcols = np.stack([rgb[c] for c in border_coords], axis=0)
            med = np.median(bcols, axis=0)
            spread = float(np.max(np.linalg.norm(bcols - med[None, :], axis=1)))
            if spread > 24.0:
                continue
            d1 = float(np.linalg.norm(rgb[p1] - med))
            d2 = float(np.linalg.norm(rgb[p2] - med))
            if min(d1, d2) > dist_thresh:
                rep = bcols[int(np.argmin(np.linalg.norm(bcols - med[None, :], axis=1)))]
                rep_u8 = np.clip(np.round(rep), 0, 255).astype(np.uint8)
                out[p1[0], p1[1], :3] = rep_u8
                out[p2[0], p2[1], :3] = rep_u8
                rgb[p1] = rep_u8.astype(np.float32)
                rgb[p2] = rep_u8.astype(np.float32)
    return out


def clean_tile_hygiene(rgba: np.ndarray, is_weapon: bool = False, is_whole_body: bool = False) -> np.ndarray:
    """Apply full RC-B4 per-tile hygiene: bridge 1px breaks, fill pinholes, prune islands, scrub stray spikes."""
    out = bridge_1px_breaks_and_prune_islands(rgba, is_whole_body=is_whole_body)
    out = fill_enclosed_pinholes(out, max_hole_px=12)
    out = bridge_1px_breaks_and_prune_islands(out, is_whole_body=is_whole_body)
    out = fill_enclosed_pinholes(out, max_hole_px=12)
    if not is_weapon:
        out = scrub_stray_pixels(out, dist_thresh=50.0, passes=8)
        out = scrub_2px_specks(out, dist_thresh=50.0)
        out = scrub_stray_pixels(out, dist_thresh=50.0, passes=2)
    else:
        out = scrub_stray_pixels(out, dist_thresh=52.0, passes=4)
    return out


def sanitize_rgb_fg(rgb: np.ndarray) -> np.ndarray:
    """Keep dark foreground shades readable and distinct from reserved #1b1613 exterior outline."""
    out = rgb.copy()
    zero_blk = (out[:, 0] < 6) & (out[:, 1] < 5) & (out[:, 2] < 7)
    if np.any(zero_blk):
        out[zero_blk, 0] = np.maximum(out[zero_blk, 0], 6)
        out[zero_blk, 1] = np.maximum(out[zero_blk, 1], 5)
        out[zero_blk, 2] = np.maximum(out[zero_blk, 2], 7)
    near_ink = (np.abs(out[:, 0].astype(np.int32) - 27) <= 2) & (np.abs(out[:, 1].astype(np.int32) - 22) <= 2) & (np.abs(out[:, 2].astype(np.int32) - 19) <= 2)
    if np.any(near_ink):
        out[near_ink] = SAFE_DARK_RGB
    return out


def _split_chroma_regions(pts_rgb: np.ndarray, max_regions: int = 14) -> list[np.ndarray]:
    """Partition foreground RGB pixels into hue-consistent material regions via chroma-weighted median-cut."""
    if len(pts_rgb) == 0:
        return []
    uniq = np.unique(pts_rgb, axis=0)
    if len(uniq) <= max_regions:
        return [pts_rgb]

    feat = pts_rgb.astype(np.float32) @ _RGB_TO_YCBCR.T
    # Weight chromaticity (Cb, Cr) 2.3x over luminance (0.42) so hue groups stay separate.
    wfeat = np.column_stack([feat[:, 0] * 0.42, feat[:, 1] * 2.3, feat[:, 2] * 2.3])
    buckets: list[tuple[np.ndarray, np.ndarray]] = [(pts_rgb, wfeat)]

    while len(buckets) < max_regions:
        best_idx = -1
        best_score = -1.0
        best_ax = 0
        for i, (pr, wf) in enumerate(buckets):
            if len(pr) < 8:
                continue
            ranges = wf.max(axis=0) - wf.min(axis=0)
            chroma_rng = float(max(ranges[1], ranges[2]))
            luma_rng = float(ranges[0])
            if chroma_rng < 12.0 and luma_rng < 26.0:
                continue
            ax = int(np.argmax(ranges))
            rng = float(ranges[ax])
            score = rng * math.sqrt(len(pr))
            if score > best_score:
                best_score = score
                best_idx = i
                best_ax = ax
        if best_idx < 0:
            break
        pr, wf = buckets.pop(best_idx)
        order = np.argsort(wf[:, best_ax], kind="mergesort")
        mid = len(order) // 2
        buckets.append((pr[order[:mid]], wf[order[:mid]]))
        buckets.append((pr[order[mid:]], wf[order[mid:]]))

    return [pr for pr, _ in buckets if len(pr) > 0]


def _quantize_region_tones(region_rgb: np.ndarray, max_tones: int = 3) -> np.ndarray:
    """Quantize a single material/hue region into 1-3 clean Wandering Sword cel tones."""
    if len(region_rgb) == 0:
        return np.zeros((0, 3), dtype=np.uint8)
    luma = (
        0.299 * region_rgb[:, 0].astype(np.float32)
        + 0.587 * region_rgb[:, 1].astype(np.float32)
        + 0.114 * region_rgb[:, 2].astype(np.float32)
    )
    l_rng = float(luma.max() - luma.min())
    if len(region_rgb) < 10 or l_rng < 16.0:
        n_tones = 1
    elif l_rng < 54.0 or max_tones < 3:
        n_tones = min(2, max_tones)
    else:
        n_tones = min(3, max_tones)

    if n_tones == 1:
        c = np.clip(np.round(np.median(region_rgb, axis=0)), 0, 255).astype(np.uint8)
        return c[None, :]

    order = np.argsort(luma, kind="mergesort")
    sorted_rgb = region_rgb[order]
    n = len(sorted_rgb)
    tones = []
    for ti in range(n_tones):
        i0 = (ti * n) // n_tones
        i1 = ((ti + 1) * n) // n_tones
        chunk = sorted_rgb[i0:i1] if i1 > i0 else sorted_rgb[i0 : i0 + 1]
        tones.append(np.clip(np.round(np.median(chunk, axis=0)), 0, 255).astype(np.uint8))
    return np.unique(np.stack(tones, axis=0), axis=0)


def quantize_tiles_regional_ws(
    tiles_list: list[dict[str, Any]],
    max_colors: int = 64,
    preserve_outline_ink: bool = False,
) -> None:
    """Per-material regional 2-3 tone cel quantization with zero cross-bleed and post-scrub."""
    fg_chunks: list[np.ndarray] = []
    for t in tiles_list:
        arr = t["rgba"]
        alpha = arr[:, :, 3] == 255
        if not np.any(alpha):
            continue
        vis = sanitize_rgb_fg(arr[alpha][:, :3])
        if preserve_outline_ink:
            is_ink = (vis[:, 0] == 27) & (vis[:, 1] == 22) & (vis[:, 2] == 19)
            vis = vis[~is_ink]
            if len(vis) == 0:
                continue
        fg_chunks.append(vis)

    if not fg_chunks:
        return
    stacked = np.vstack(fg_chunks)
    if len(stacked) > 120000:
        step = max(1, len(stacked) // 120000)
        sample = stacked[::step]
    else:
        sample = stacked

    pal_limit = max_colors - (1 if preserve_outline_ink else 0)
    max_regions = max(6, min(16, pal_limit // 3))
    regions = _split_chroma_regions(sample, max_regions=max_regions)

    pal_chunks: list[np.ndarray] = []
    for reg in regions:
        pal_chunks.append(_quantize_region_tones(reg, max_tones=3))
    pal_u8 = np.unique(sanitize_rgb_fg(np.vstack(pal_chunks)), axis=0)

    # Trim gently if over budget while preserving distinct material groups.
    if len(pal_u8) > pal_limit:
        regions = _split_chroma_regions(sample, max_regions=max(4, pal_limit // 2))
        pal_chunks = [_quantize_region_tones(reg, max_tones=2) for reg in regions]
        pal_u8 = np.unique(sanitize_rgb_fg(np.vstack(pal_chunks)), axis=0)

    pal_f32 = pal_u8.astype(np.float32)
    for t in tiles_list:
        nc = t["rgba"].copy()
        alpha = nc[:, :, 3] == 255
        if preserve_outline_ink:
            is_ink = alpha & (nc[:, :, 0] == 27) & (nc[:, :, 1] == 22) & (nc[:, :, 2] == 19)
            paint_mask = alpha & (~is_ink)
        else:
            paint_mask = alpha
        ys, xs = np.nonzero(paint_mask)
        if len(xs) > 0:
            pts = sanitize_rgb_fg(nc[ys, xs, :3]).astype(np.float32)
            out_rgb = np.empty((len(pts), 3), dtype=np.uint8)
            for s0 in range(0, len(pts), 65536):
                chunk = pts[s0 : s0 + 65536]
                d2 = np.sum((chunk[:, None, :] - pal_f32[None, :, :]) ** 2, axis=2)
                out_rgb[s0 : s0 + 65536] = pal_u8[np.argmin(d2, axis=1)]
            nc[ys, xs, :3] = out_rgb
        # Post-quantization stray pixel + 2px speck scrub (picks strictly from existing quantized neighbors).
        nc = scrub_stray_pixels(nc, dist_thresh=50.0, passes=8)
        nc = scrub_2px_specks(nc, dist_thresh=50.0)
        nc = scrub_stray_pixels(nc, dist_thresh=50.0, passes=2)
        alpha_final = nc[:, :, 3] == 255
        if np.any(alpha_final):
            if preserve_outline_ink:
                ik = alpha_final & (nc[:, :, 0] == 27) & (nc[:, :, 1] == 22) & (nc[:, :, 2] == 19)
                pm = alpha_final & (~ik)
                nc[pm, :3] = sanitize_rgb_fg(nc[pm, :3])
            else:
                nc[alpha_final, :3] = sanitize_rgb_fg(nc[alpha_final, :3])
        t["rgba"] = nc


def apply_outer_ink_outline_1px_clean(rgba_bottom_up: np.ndarray) -> np.ndarray:
    """Apply strict exterior-only 1px #1b1613 contour with 0 interior holes and 0 interior ink dots."""
    out = fill_enclosed_pinholes(rgba_bottom_up, max_hole_px=12, palette_safe=True)
    alpha = out[:, :, 3] >= 128
    if not np.any(alpha):
        return out

    # Exterior background strictly reachable from tile border (never enclosed cavities).
    exterior = ~_binary_fill_holes_2d(alpha)
    pad_a = np.pad(alpha, 1, mode="constant", constant_values=False)
    adj4 = pad_a[:-2, 1:-1] | pad_a[2:, 1:-1] | pad_a[1:-1, :-2] | pad_a[1:-1, 2:]
    edge = exterior & (~alpha) & adj4

    # Prevent two opposing outline walls from trapping small holes or interior ink pixels.
    for _ in range(8):
        final_a = alpha | edge
        filled_after = _binary_fill_holes_2d(final_a)
        ext_after = ~filled_after
        pad_ex = np.pad(ext_after, 1, mode="constant", constant_values=True)
        has_ext_8 = (
            pad_ex[:-2, 1:-1]
            | pad_ex[2:, 1:-1]
            | pad_ex[1:-1, :-2]
            | pad_ex[1:-1, 2:]
            | pad_ex[:-2, :-2]
            | pad_ex[:-2, 2:]
            | pad_ex[2:, :-2]
            | pad_ex[2:, 2:]
        )

        small_holes = np.zeros_like(final_a)
        enclosed = filled_after & (~final_a)
        if np.any(enclosed):
            elbl, enum = _label_cc_2d(enclosed, eight_conn=False)
            esizes = np.bincount(elbl.ravel())
            for hid in range(1, enum + 1):
                if esizes[hid] <= 12:
                    small_holes |= elbl == hid

        trapped_ink = edge & (~has_ext_8)
        to_absorb = trapped_ink | small_holes
        if not np.any(to_absorb):
            break

        edge[trapped_ink] = False
        for _pass in range(6):
            cur_body = (out[:, :, 3] == 255) & (~edge)
            pad_ba = np.pad(cur_body, 1, mode="constant", constant_values=False)
            n4 = (
                pad_ba[:-2, 1:-1].astype(np.int32)
                + pad_ba[2:, 1:-1].astype(np.int32)
                + pad_ba[1:-1, :-2].astype(np.int32)
                + pad_ba[1:-1, 2:].astype(np.int32)
            )
            fill_now = to_absorb & (~cur_body) & (n4 > 0)
            if not np.any(fill_now):
                break
            _fill_from_exact_neighbor(out, cur_body, fill_now)
        alpha = out[:, :, 3] >= 128

    out = scrub_stray_pixels(out, dist_thresh=50.0, passes=8)
    out = scrub_2px_specks(out, dist_thresh=50.0)
    out[edge] = np.array([27, 22, 19, 255], dtype=np.uint8)
    return out
