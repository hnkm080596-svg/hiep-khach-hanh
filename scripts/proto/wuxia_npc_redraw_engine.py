"""Structural Song-Ming HD-2D Costume Redesign & Zero-Eye Faceless Engine (v4).

Transforms extracted Wandering Sword NPC, Crowd, Mob, and Boss frames into
original Hiep Khach Hanh Song-Ming HD-2D sprites harmonized with hero_mortal_auth:
1. 100% binary alpha {0, 255} with zero semi-transparent fringe pixels.
2. Un-outlined bright VFX / sword-slash arc isolation BEFORE body landmarking,
   so wide attack swings never steal torso_cx or leave raw faces un-erased.
3. Zero-eye anatomical faceless reconstruction across all 6 head modes
   (clean, bald_monk, elder_beard_bald, elder_beard, hood_shadow, bandana_mask)
   with explicit crown_protect_rows guards (zero eaten helmets/silver hair/caps)
   and strict 2-pass interior closure (zero leaked eyes, eyebrows, or stubble).
4. Zone-aware (head/torso/legs) Song-Ming 4-tone material ramp remapping with
   strict weapon/prop/VFX locking and front/back robe color parity.
5. Structural garment sculpting: full-shoulder bare-chest martial gi dressing,
   head-anchored hair topknot, rounded warrior mane crown, back emblem cleanup,
   2px Shaolin kasaya drapes + prayer beads, Hanfu cross-collars, official
   round-collars + rank badges, artisan aprons, armor gorgets, waist sashes,
   patchwork, and contrasting Song-Ming hem trims.
6. Material-aware 1px warm-ink sel-out outer contour matching hero_mortal_auth.
"""

from __future__ import annotations

import colorsys
from collections import deque
from typing import Any

import numpy as np

from wuxia_npc_costume_blueprints import COSTUME_BLUEPRINTS, RAMPS, SKIN_TONES


def clamp_u8(v: float) -> int:
    return 0 if v < 0 else (255 if v > 255 else int(round(v)))


def rgb_luma(r: int, g: int, b: int) -> float:
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255.0


def sanitize_binary_alpha(rgba: np.ndarray) -> np.ndarray:
    """Enforce 100% binary alpha {0, 255} and zero RGB on transparent pixels.
    Gracefully preserves semi-transparent fade-out frames (alpha in 24..127)
    when no pixel reaches alpha >= 128."""
    out = rgba.copy()
    opaque = out[:, :, 3] >= 128
    if not opaque.any():
        opaque = out[:, :, 3] >= 24
        if not opaque.any():
            opaque = out[:, :, 3] > 0
    out[~opaque] = 0
    out[opaque, 3] = 255
    return out


def classify_hue_bucket(r: int, g: int, b: int) -> str:
    """Deterministic HSV hue+value material bucket for WS sprite colors."""
    h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
    hdeg = h * 360.0
    if v < 0.16:
        return "black_out"
    if s < 0.14:
        return "white_light" if v > 0.72 else ("grey_mid" if v > 0.38 else "charcoal")
    if 10.0 <= hdeg <= 42.0 and s <= 0.62 and v >= 0.45:
        return "warm_skin_tan"
    if hdeg < 16.0 or hdeg >= 340.0:
        return "red"
    if hdeg < 44.0:
        return "orange_brown" if v < 0.75 else "amber_gold"
    if hdeg < 68.0:
        return "yellow_gold"
    if hdeg < 165.0:
        return "green_jade"
    if hdeg < 205.0:
        return "cyan_teal"
    if hdeg < 258.0:
        return "blue"
    if hdeg < 310.0:
        return "purple"
    return "pink_magenta"


def is_sclera_or_pale(r: int, g: int, b: int) -> bool:
    luma = rgb_luma(r, g, b)
    if luma < 0.70:
        return False
    mx = max(r, g, b)
    mn = min(r, g, b)
    if (mx - mn) <= 46 and (r - b) <= 30:
        return True
    if g >= 184 and b >= 184 and r >= 160 and (b - r) >= -10:
        return True
    return False


def is_silver_beard_pixel(r: int, g: int, b: int) -> bool:
    """Detect pale silver/white/cream elder beard pixels cleanly."""
    luma = rgb_luma(r, g, b)
    if luma < 0.58:
        return False
    mx = max(r, g, b)
    mn = min(r, g, b)
    return (mx - mn) <= 56 and (r - b) <= 42


def is_warm_human_skin(r: int, g: int, b: int, strict: bool = False) -> bool:
    """Detect all canonical Wandering Sword human skin tones (peach, fair, warm tan,
    sun-bronzed, rosy cheek) while rejecting sclera whites, vivid gold, and vivid red."""
    if is_sclera_or_pale(r, g, b):
        return False
    if not (r > g and g >= b - 5):
        return False
    if r < (184 if strict else 136):
        return False
    if (g / float(max(1, r))) < (0.54 if strict else 0.45):
        return False
    # Reject vivid yellow/gold armor or saffron cloth
    if g >= 180 and b <= 62:
        return False
    if r >= 218 and g >= 166 and b <= 56:
        return False
    if b < 46 and (r - b) > 152:
        return False
    # Reject pure bright crimson
    if r >= 175 and g < 86 and b < 72:
        return False
    # Warm sunlit skin tier
    if r >= 192 and g >= 112 and b >= 62 and (r - g) >= 12 and (r - b) >= 26:
        if (r - g) < 20 and b < 110:
            return False
        return True
    # Rosy / bronzed mid-skin tier
    if not strict and r >= 158 and g >= 82 and b >= 48 and (r - g) >= 42 and (r - b) >= 56:
        if r < 192 and (r - g) < (g - b) * 1.15:
            return False
        return True
    return False


def is_strict_peach_hand(r: int, g: int, b: int) -> bool:
    """Distinguish exposed peach hands from dull khaki/beige cloth tunics."""
    if not is_warm_human_skin(r, g, b, strict=True):
        return False
    return r >= 200 and (r - g) >= 22 and (r - b) >= 46 and b >= 70


def is_dark_outline(r: int, g: int, b: int) -> bool:
    return rgb_luma(r, g, b) < 0.21 and max(r, g, b) < 76


def sample_ramp_by_luma(ramp_key: str, luma: float, boost: float = 0.0) -> tuple[int, int, int]:
    """Map source pixel luminance onto a crisp 4-tone Song-Ming ramp [HI, MID, SHD, DEEP]."""
    ramp = RAMPS[ramp_key]
    val = luma + boost
    if val >= 0.60:
        return ramp[0]
    if val >= 0.39:
        return ramp[1]
    if val >= 0.22:
        return ramp[2]
    return ramp[3]


def _connected_components(mask: np.ndarray, diag: bool = True) -> list[list[tuple[int, int]]]:
    h, w = mask.shape
    visited = np.zeros((h, w), dtype=bool)
    comps: list[list[tuple[int, int]]] = []
    nbrs = [(-1, 0), (1, 0), (0, -1), (0, 1)]
    if diag:
        nbrs += [(-1, -1), (1, -1), (-1, 1), (1, 1)]
    ys, xs = np.nonzero(mask)
    for y0, x0 in zip(ys.tolist(), xs.tolist()):
        if visited[y0, x0]:
            continue
        q = deque([(x0, y0)])
        visited[y0, x0] = True
        pts: list[tuple[int, int]] = []
        while q:
            cx, cy = q.popleft()
            pts.append((cx, cy))
            for dx, dy in nbrs:
                nx, ny = cx + dx, cy + dy
                if 0 <= nx < w and 0 <= ny < h and mask[ny, nx] and not visited[ny, nx]:
                    visited[ny, nx] = True
                    q.append((nx, ny))
        comps.append(pts)
    comps.sort(key=len, reverse=True)
    return comps


def compute_outer_contour(opaque: np.ndarray) -> np.ndarray:
    padded = np.pad(opaque, 1, mode="constant", constant_values=False)
    return opaque & ~(padded[:-2, 1:-1] & padded[2:, 1:-1] & padded[1:-1, :-2] & padded[1:-1, 2:])


def detect_vfx_slash_mask(src: np.ndarray, opaque: np.ndarray, ext_outline: np.ndarray) -> np.ndarray:
    """Surgically isolate un-outlined bright sword-slash arcs, energy beams, and glowing VFX
    so they never distort body landmarks or get repainted by costume ramps.
    In WS sprites, all character bodies are enclosed by dark outlines (luma < 0.25), whereas
    slash arcs and energy smears touch transparency directly with bright/vivid pixels."""
    h, w = opaque.shape
    vfx = np.zeros((h, w), dtype=bool)
    # Only engage aggressive un-outlined slash flood on wide/tall frames (attack/fx clips!)
    ys_all, xs_all = np.nonzero(opaque)
    if len(xs_all) == 0:
        return vfx
    bw = int(xs_all.max() - xs_all.min() + 1)
    bh = int(ys_all.max() - ys_all.min() + 1)
    if bw <= 28 and bh <= 44:
        return vfx

    # Seed un-outlined bright/glowing pixels directly on the exterior contour
    def is_vfx_glow(r: int, g: int, b: int) -> bool:
        lum = rgb_luma(r, g, b)
        mx = max(r, g, b)
        mn = min(r, g, b)
        sat = (mx - mn) / float(max(1, mx))
        if lum >= 0.78:
            return True
        if lum >= 0.45 and sat >= 0.58 and not is_warm_human_skin(r, g, b, strict=True):
            return True
        if b >= 180 and g >= 140 and r <= 170:
            return True
        return False

    seed_mask = np.zeros((h, w), dtype=bool)
    ys_o, xs_o = np.nonzero(ext_outline)
    for y, x in zip(ys_o.tolist(), xs_o.tolist()):
        r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
        if is_vfx_glow(r, g, b) and not is_warm_human_skin(r, g, b, strict=True):
            # Require at least one adjacent un-outlined glow neighbor so single white highlight pixels on robes never trigger
            gn = 0
            for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and opaque[ny, nx]:
                    nr, ng, nb = int(src[ny, nx, 0]), int(src[ny, nx, 1]), int(src[ny, nx, 2])
                    if is_vfx_glow(nr, ng, nb):
                        gn += 1
            if gn >= 2:
                seed_mask[y, x] = True

    if not seed_mask.any():
        return vfx

    # Flood strictly through contiguous un-outlined bright/vivid VFX pixels (NEVER crossing dark outlines or skin!)
    q = deque()
    sy, sx = np.nonzero(seed_mask)
    for y, x in zip(sy.tolist(), sx.tolist()):
        vfx[y, x] = True
        q.append((x, y))
    while q:
        cx, cy = q.popleft()
        for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            nx, ny = cx + dx, cy + dy
            if 0 <= nx < w and 0 <= ny < h and opaque[ny, nx] and not vfx[ny, nx]:
                r, g, b = int(src[ny, nx, 0]), int(src[ny, nx, 1]), int(src[ny, nx, 2])
                if is_dark_outline(r, g, b) or is_warm_human_skin(r, g, b, strict=True):
                    continue
                if is_vfx_glow(r, g, b):
                    vfx[ny, nx] = True
                    q.append((nx, ny))

    # Keep only meaningful VFX clusters (>= 10 px); discard tiny robe highlights!
    v_comps = _connected_components(vfx, diag=True)
    clean_vfx = np.zeros((h, w), dtype=bool)
    for comp in v_comps:
        if len(comp) >= 10:
            for x, y in comp:
                clean_vfx[y, x] = True
    return clean_vfx


def locate_body_landmarks(
    src: np.ndarray,
    opaque: np.ndarray,
    vfx_mask: np.ndarray,
    bp: dict[str, Any],
) -> dict[str, Any]:
    """Locate torso_cx, head_top, neck_y, waist_y, foot_bot strictly from the true
    character body mass (immune to wide sword-slash arcs, beams, spears, and brooms)."""
    h, w = opaque.shape
    body_op = opaque & ~vfx_mask
    if int(body_op.sum()) < 24:
        body_op = opaque

    # Keep the primary character body component (preferring the component containing skin if multiple!)
    comps = _connected_components(body_op, diag=True)
    if len(comps) > 1:
        best_comp = comps[0]
        best_sc = -1e9
        for comp in comps:
            if len(comp) < 20:
                continue
            skin_c = sum(
                1 for (x, y) in comp
                if is_warm_human_skin(int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2]), strict=True)
            )
            sc = len(comp) + skin_c * 14.0
            if sc > best_sc:
                best_sc = sc
                best_comp = comp
        main_body = np.zeros((h, w), dtype=bool)
        for x, y in best_comp:
            main_body[y, x] = True
        body_op = main_body

    ys_all, xs_all = np.nonzero(body_op)
    bx0, bx1 = int(xs_all.min()), int(xs_all.max())
    by0, by1 = int(ys_all.min()), int(ys_all.max())
    bw = bx1 - bx0 + 1
    bh = by1 - by0 + 1

    is_lying = (bw > bh * 1.42 and bh <= 22)

    col_cnt = np.zeros(w, dtype=np.int32)
    for x in range(bx0, bx1 + 1):
        col_cnt[x] = int(body_op[:, x].sum())

    max_cnt = max(1, int(col_cnt.max()))
    dense_cols = [x for x in range(bx0, bx1 + 1) if col_cnt[x] >= max(7, int(max_cnt * 0.50))]
    if dense_cols:
        clusters: list[list[int]] = []
        cur = [dense_cols[0]]
        for x in dense_cols[1:]:
            if x <= cur[-1] + 3:
                cur.append(x)
            else:
                clusters.append(cur)
                cur = [x]
        clusters.append(cur)
        # Prefer cluster with highest vertical density + human skin concentration
        best_cl = max(
            clusters,
            key=lambda cl: sum(int(col_cnt[x]) for x in cl)
            + 8 * sum(
                1 for x in cl for y in range(by0, by1 + 1)
                if body_op[y, x] and is_warm_human_skin(int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2]), strict=True)
            ),
        )
        torso_cx = float(sum(best_cl) / len(best_cl))
        core_x0, core_x1 = best_cl[0], best_cl[-1]
    else:
        torso_cx = (bx0 + bx1) / 2.0
        core_x0, core_x1 = bx0, bx1

    cx_i = int(round(torso_cx))
    near_ys = [
        y for y in range(by0, by1 + 1)
        for x in range(max(0, cx_i - 4), min(w, cx_i + 5))
        if body_op[y, x]
    ]
    head_top = min(near_ys) if near_ys else by0
    foot_bot = max(near_ys) if near_ys else by1
    body_h = max(14, foot_bot - head_top + 1)

    neck_y = min(foot_bot - 7, head_top + max(8, int(round(body_h * 0.34))))
    waist_y = min(foot_bot - 4, neck_y + max(5, int(round(body_h * 0.25))))

    return {
        "bx0": bx0, "bx1": bx1, "by0": by0, "by1": by1,
        "bw": bw, "bh": bh, "is_lying": is_lying,
        "torso_cx": torso_cx, "core_x0": core_x0, "core_x1": core_x1,
        "head_top": head_top, "foot_bot": foot_bot, "body_h": body_h,
        "neck_y": neck_y, "waist_y": waist_y,
        "body_op": body_op,
    }


def build_prop_lock_mask(
    src: np.ndarray,
    opaque: np.ndarray,
    vfx_mask: np.ndarray,
    lm: dict[str, Any],
    bp: dict[str, Any],
) -> np.ndarray:
    """Lock weapons, staffs, brooms, spears, emerald bamboo rod, and wide attack slash VFX
    untouched so costume remapping never corrupts weapons or slash arcs."""
    h, w = opaque.shape
    prop_lock = vfx_mask.copy()
    if lm["is_lying"]:
        return prop_lock

    extras = bp.get("extras", {})
    protect_buckets = set(extras.get("protect_buckets", set()))
    protect_side_wood = bool(extras.get("protect_side_wood", False))
    protect_side_metal = bool(extras.get("protect_side_metal", False))
    protect_side_weapon = bool(extras.get("protect_side_weapon", False))

    cx = lm["torso_cx"]
    head_top = lm["head_top"]
    body_h = lm["body_h"]
    body_op = lm["body_op"]
    max_body_rx = max(10.5, body_h * 0.34)
    tight_body_rx = max(6.8, (lm["core_x1"] - lm["core_x0"]) * 0.5 + 1.5)

    ys, xs = np.nonzero(opaque)
    for y, x in zip(ys.tolist(), xs.tolist()):
        if prop_lock[y, x]:
            continue
        # Anything disconnected from the main character body (flying weapons/projectiles/sparks)
        if not body_op[y, x]:
            prop_lock[y, x] = True
            continue
        r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
        bkt = classify_hue_bucket(r, g, b)
        dx = abs(x - cx)

        if bkt in protect_buckets:
            prop_lock[y, x] = True
            continue

        if dx > max_body_rx or y < head_top - 2:
            prop_lock[y, x] = True
            continue

        if dx > tight_body_rx:
            if protect_side_weapon:
                prop_lock[y, x] = True
                continue
            if protect_side_wood and bkt in ("orange_brown", "amber_gold", "yellow_gold", "black_out", "charcoal"):
                prop_lock[y, x] = True
                continue
            if protect_side_metal and bkt in ("white_light", "grey_mid", "cyan_teal", "black_out"):
                prop_lock[y, x] = True
                continue

        if dx > 7.5 and rgb_luma(r, g, b) > 0.84:
            if bkt in ("white_light", "cyan_teal", "yellow_gold", "pink_magenta"):
                prop_lock[y, x] = True

    return prop_lock


def detect_and_paint_faceless_head(
    src: np.ndarray,
    out: np.ndarray,
    opaque: np.ndarray,
    ext_outline: np.ndarray,
    prop_lock: np.ndarray,
    lm: dict[str, Any],
    direction: str,
    bp: dict[str, Any],
) -> tuple[np.ndarray, np.ndarray, dict[str, Any]]:
    """Zero-eye anatomical faceless reconstruction with strict crown protection
    and 2-pass interior hole closure (zero eyes, zero eyebrows, zero coneheads)."""
    h, w = opaque.shape
    face_mask = np.zeros((h, w), dtype=bool)
    beard_mask = np.zeros((h, w), dtype=bool)
    face_info: dict[str, Any] = {
        "found": False,
        "neck_y": lm["neck_y"],
        "fx0": 0, "fx1": 0, "fy0": 0, "fy1": 0,
        "fcx": lm["torso_cx"],
    }

    face_mode = bp.get("face_mode", "clean")
    if face_mode == "keep":
        return face_mask, beard_mask, face_info

    skin_hi, skin_mid, skin_shd, _ = SKIN_TONES[bp.get("skin_tone", "hero_warm")]

    # Back view ('U'/'U1'): skip facial reconstruction EXCEPT 3D bald back-of-head on bald monks!
    if direction in ("U", "U1"):
        if face_mode in ("bald_monk", "elder_beard_bald") and not lm["is_lying"]:
            cx = lm["torso_cx"]
            ht = lm["head_top"]
            neck_u = min(lm["foot_bot"] - 4, ht + 9)
            for y in range(ht + 1, neck_u):
                for x in range(max(0, int(round(cx - 5))), min(w, int(round(cx + 6)))):
                    if opaque[y, x] and not ext_outline[y, x] and not prop_lock[y, x]:
                        r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
                        bkt = classify_hue_bucket(r, g, b)
                        if y >= ht + 7 and bkt in ("red", "blue", "cyan_teal"):
                            continue
                        face_mask[y, x] = True
                        rel_y = (y - ht) / max(1.0, float(neck_u - ht))
                        dx_c = x - cx
                        if 0.14 <= rel_y <= 0.48 and 0.0 <= dx_c <= 2.5:
                            out[y, x, :3] = skin_hi
                        elif rel_y >= 0.78 or dx_c <= -2.5:
                            out[y, x, :3] = skin_shd
                        else:
                            out[y, x, :3] = skin_mid
                        out[y, x, 3] = 255
            face_info["neck_y"] = neck_u
        return face_mask, beard_mask, face_info

    # Lying-down corpse branch
    if lm["is_lying"]:
        _paint_faceless_lying(src, out, opaque, ext_outline, face_mask, skin_hi, skin_mid, skin_shd)
        face_info["found"] = bool(face_mask.any())
        return face_mask, beard_mask, face_info

    cx = lm["torso_cx"]
    head_top = lm["head_top"]
    foot_bot = lm["foot_bot"]
    body_h = lm["body_h"]
    tall_hp = bool(bp.get("tall_headpiece", False))
    head_y_ratio = 0.68 if tall_hp else 0.56
    head_y_max = min(foot_bot - 3, head_top + min(26 if tall_hp else 21, max(13, int(round(body_h * head_y_ratio)))))
    head_x0 = max(0, int(round(cx - 10)))
    head_x1 = min(w - 1, int(round(cx + 10)))

    # =========================================================================
    # MODE A: HOOD SHADOW (cho_den, ngu_phu, am_khi_thu, xich_thiet_lo_chu)
    # =========================================================================
    if face_mode == "hood_shadow":
        _paint_hood_shadow_face(src, out, opaque, ext_outline, prop_lock, face_mask, lm, direction)
        if face_mask.any():
            ys_f, xs_f = np.nonzero(face_mask)
            face_info = {
                "found": True,
                "neck_y": int(ys_f.max()) + 1,
                "fx0": int(xs_f.min()), "fx1": int(xs_f.max()),
                "fy0": int(ys_f.min()), "fy1": int(ys_f.max()),
                "fcx": float((xs_f.min() + xs_f.max()) / 2.0),
            }
        return face_mask, beard_mask, face_info

    # =========================================================================
    # MODE B: BALD MONK & ELDER BEARD BALD (3D Spherical Shaved Head!)
    # =========================================================================
    if face_mode in ("bald_monk", "elder_beard_bald"):
        is_elder_bald = (face_mode == "elder_beard_bald")
        # Scan for true chin/collar boundary from head_top + 7 (adapts to seated/rest frames!)
        min_neck = min(foot_bot - 4, head_top + (7 if body_h < 28 else 8))
        max_neck = min(head_y_max, head_top + (10 if body_h < 28 else 11))
        neck_y = max_neck
        ref_y = min(h - 1, head_top + 4)
        head_mid_w = sum(
            1 for x in range(max(0, int(round(cx - 6))), min(w, int(round(cx + 7))))
            if opaque[ref_y, x] and not prop_lock[ref_y, x]
        )
        for y in range(min_neck, min(foot_bot - 2, max_neck + 2)):
            row_w = sum(
                1 for x in range(max(0, int(round(cx - 7))), min(w, int(round(cx + 8))))
                if opaque[y, x] and not prop_lock[y, x]
            )
            cloth_cnt = 0
            for x in range(max(0, int(round(cx - 5))), min(w, int(round(cx + 6)))):
                if not opaque[y, x] or ext_outline[y, x] or prop_lock[y, x]:
                    continue
                r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
                if not is_warm_human_skin(r, g, b, strict=False) and not is_sclera_or_pale(r, g, b) and not is_dark_outline(r, g, b):
                    cloth_cnt += 1
            if cloth_cnt >= 3 or row_w >= head_mid_w + 3:
                neck_y = y
                break

        # Detect bald dome interior strictly inside skull width (narrowing at temples/ears)
        dome_pts: list[tuple[int, int]] = []
        beard_y_min = head_top + 8
        for y in range(head_top + 1, neck_y):
            row_xs = [
                x for x in range(max(0, int(round(cx - 5))), min(w, int(round(cx + 6))))
                if opaque[y, x] and not ext_outline[y, x] and not prop_lock[y, x]
            ]
            if not row_xs:
                continue
            for x in row_xs:
                r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
                if is_elder_bald and y >= beard_y_min and is_silver_beard_pixel(r, g, b):
                    has_below = (
                        y + 1 < h and opaque[y + 1, x]
                        and is_silver_beard_pixel(int(src[y + 1, x, 0]), int(src[y + 1, x, 1]), int(src[y + 1, x, 2]))
                    )
                    if has_below or y >= neck_y - 2:
                        beard_mask[y, x] = True
                        continue
                bkt = classify_hue_bucket(r, g, b)
                # Exclude protruding back-staff / shoulder collar at extreme sides of lower head
                if y >= neck_y - 2 and bkt in ("red", "blue", "cyan_teal", "yellow_gold") and abs(x - cx) >= 3.0:
                    continue
                if abs(x - cx) >= 4.5 and not is_warm_human_skin(r, g, b, strict=False) and not is_sclera_or_pale(r, g, b):
                    continue
                dome_pts.append((x, y))

        if is_elder_bald:
            for y in range(neck_y, min(foot_bot, neck_y + 6)):
                for x in range(max(0, int(round(cx - 4))), min(w, int(round(cx + 5)))):
                    if opaque[y, x] and not ext_outline[y, x] and not prop_lock[y, x]:
                        r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
                        if is_silver_beard_pixel(r, g, b):
                            beard_mask[y, x] = True

        if dome_pts:
            # Close any stray 1px dark mouth/brow/outline specks nestled between bald dome and chin beard!
            dome_set = set(dome_pts)
            fx0 = min(p[0] for p in dome_set)
            fx1 = max(p[0] for p in dome_set)
            fy0 = min(p[1] for p in dome_set)
            fy1 = max(p[1] for p in dome_set)
            for _dp in range(2):
                d_adds: set[tuple[int, int]] = set()
                for y in range(fy0, min(neck_y + 1, fy1 + 2)):
                    for x in range(fx0, fx1 + 1):
                        if (x, y) in dome_set or beard_mask[y, x] or not opaque[y, x] or ext_outline[y, x] or prop_lock[y, x]:
                            continue
                        nb_ok = sum(
                            1 for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]
                            if 0 <= x + dx < w and 0 <= y + dy < h and ((x + dx, y + dy) in dome_set or beard_mask[y + dy, x + dx])
                        )
                        if nb_ok >= 3 or (y <= fy1 and (x - 1, y) in dome_set and (x + 1, y) in dome_set):
                            d_adds.add((x, y))
                if not d_adds:
                    break
                dome_set.update(d_adds)
            dome_pts = list(dome_set)
            fx0 = min(p[0] for p in dome_pts)
            fx1 = max(p[0] for p in dome_pts)
            fy0 = min(p[1] for p in dome_pts)
            fy1 = max(p[1] for p in dome_pts)
            fcx = (fx0 + fx1) / 2.0
            sun_dx = -1 if direction == "L" else 1
            for x, y in dome_pts:
                face_mask[y, x] = True
                # True 3D spherical bald head shading (compact specular crown, warm mid, jaw shadow!)
                rel_y = (y - fy0) / max(1.0, float(fy1 - fy0))
                rel_x = (x - fcx) * sun_dx
                back_edge = (
                    (direction == "L" and x >= fx1)
                    or (direction == "R" and x <= fx0)
                    or (direction not in ("L", "R") and x == fx0)
                )
                in_specular = (0.12 <= rel_y <= 0.56) and (rel_x >= 0.0) and (abs(x - fcx) <= 2.6)
                if y == fy1 or (back_edge and rel_y >= 0.45):
                    col = skin_shd
                elif in_specular:
                    col = skin_hi
                elif back_edge or y == fy0 or rel_y >= 0.76 or rel_x < -1.8:
                    col = skin_mid
                else:
                    col = skin_hi if (rel_x >= 0.8 and rel_y < 0.72) else skin_mid
                out[y, x, :3] = col
                out[y, x, 3] = 255

            face_info = {
                "found": True, "neck_y": neck_y,
                "fx0": fx0, "fx1": fx1, "fy0": fy0, "fy1": fy1, "fcx": fcx,
            }

        if beard_mask.any():
            _shade_elder_beard(out, beard_mask, cx, direction)

        return face_mask, beard_mask, face_info

    # =========================================================================
    # MODE C: CLEAN, ELDER_BEARD, BANDANA_MASK (All haired/hatted/helmeted humanoids!)
    # =========================================================================
    # Strict crown ceiling prevents shiny helmet brass, silver hair, or gold pins from
    # ever being mistaken for forehead skin!
    raw_crown_rows = int(bp.get("crown_protect_rows", 3))
    # Adapt gently on very short crouched/seated frames without losing protection
    if body_h < 27 and raw_crown_rows > 4:
        min_crown_rows = max(4, int(round(raw_crown_rows * (body_h / 33.0))))
    else:
        min_crown_rows = raw_crown_rows
    crown_min_y = min(head_y_max - 2, head_top + min_crown_rows)

    strict_skin = np.zeros((h, w), dtype=bool)
    broad_skin = np.zeros((h, w), dtype=bool)
    for y in range(crown_min_y, head_y_max + 1):
        for x in range(head_x0, head_x1 + 1):
            if not opaque[y, x] or prop_lock[y, x]:
                continue
            r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
            if ext_outline[y, x] and is_dark_outline(r, g, b):
                continue
            if is_warm_human_skin(r, g, b, strict=True):
                strict_skin[y, x] = True
                broad_skin[y, x] = True
            elif not ext_outline[y, x] and is_warm_human_skin(r, g, b, strict=False):
                broad_skin[y, x] = True

    # Fallback: if a leaning/bent frame shifted head higher than crown_min_y, relax ceiling by 3px
    if int(strict_skin.sum()) < 3 and crown_min_y > head_top + 2:
        relax_y = max(head_top + 2, crown_min_y - 3)
        for y in range(relax_y, crown_min_y):
            for x in range(head_x0, head_x1 + 1):
                if opaque[y, x] and not prop_lock[y, x]:
                    r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
                    if is_warm_human_skin(r, g, b, strict=True):
                        strict_skin[y, x] = True
                        broad_skin[y, x] = True

    seed_mask = strict_skin if int(strict_skin.sum()) >= 3 else broad_skin
    if int(seed_mask.sum()) < 2:
        return face_mask, beard_mask, face_info

    # Tight 1px bridging across eye rows ONLY (never jumping 2px across hairlines or collars!)
    bridge = seed_mask.copy()
    sy_a, sx_a = np.nonzero(seed_mask)
    for y, x in zip(sy_a.tolist(), sx_a.tolist()):
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                ny, nx = y + dy, x + dx
                if max(head_top + 2, crown_min_y - 1) <= ny <= head_y_max and head_x0 <= nx <= head_x1:
                    if opaque[ny, nx] and not prop_lock[ny, nx]:
                        r, g, b = int(src[ny, nx, 0]), int(src[ny, nx, 1]), int(src[ny, nx, 2])
                        if not (ext_outline[ny, nx] and is_dark_outline(r, g, b)):
                            bridge[ny, nx] = True

    comps = _connected_components(bridge, diag=True)
    best_skin: list[tuple[int, int]] | None = None
    best_sc = -1e9
    for comp in comps:
        spts = [(x, y) for (x, y) in comp if seed_mask[y, x]]
        if len(spts) < 2:
            continue
        top_y = min(p[1] for p in spts)
        # Slice upper head slice from merged face+torso/arms clusters (never discard face because arms touched it!)
        head_spts = [(x, y) for (x, y) in spts if y <= top_y + 6 and abs(x - cx) <= 7]
        if len(head_spts) < 2:
            head_spts = [(x, y) for (x, y) in spts if y <= top_y + 6]
        if len(head_spts) < 2:
            continue
        c_xs = [p[0] for p in head_spts]
        c_ys = [p[1] for p in head_spts]
        cw_s = max(c_xs) - min(c_xs) + 1
        ch_s = max(c_ys) - min(c_ys) + 1
        # Only reject wide low horizontal props (e.g. boss_gold_water's 21px-wide wooden Guqin table!)
        if cw_s > 12 and top_y > crown_min_y + 6 and len(comps) > 1:
            continue
        avg_y = sum(c_ys) / float(len(c_ys))
        avg_x = sum(c_xs) / float(len(c_xs))
        lit_c = sum(1 for (x, y) in head_spts if strict_skin[y, x])
        sc = (
            min(len(head_spts), 26) * 1.6
            + min(lit_c, 22) * 1.8
            - (avg_y - crown_min_y) * 4.2
            - abs(avg_x - cx) * 2.0
            - max(0, cw_s - 9) * 4.0
            - max(0, ch_s - 8) * 2.5
        )
        if sc > best_sc:
            best_sc = sc
            best_skin = head_spts

    if not best_skin:
        return face_mask, beard_mask, face_info

    # Clamp horizontal outliers cleanly around median face x
    fxs_s = sorted(p[0] for p in best_skin)
    med_fx = fxs_s[len(fxs_s) // 2]
    face_skin = [(x, y) for (x, y) in best_skin if abs(x - med_fx) <= 4]
    if len(face_skin) < 2:
        face_skin = best_skin

    sy0 = min(p[1] for p in face_skin)
    sy1_raw = max(p[1] for p in face_skin)
    max_fh = int(bp.get("max_face_h", 5))
    sy1 = min(sy1_raw, sy0 + max_fh)
    face_skin = [(x, y) for (x, y) in face_skin if y <= sy1]
    sx0 = min(p[0] for p in face_skin)
    sx1 = max(p[0] for p in face_skin)
    fcx = (sx0 + sx1) / 2.0

    # 3. Determine exact top ceiling (fy0) strictly respecting crown_min_y!
    has_headband = bool(bp.get("has_headband", False))
    fy0 = max(sy0, crown_min_y - 1)

    def row_is_solid_crown_or_band(y: int) -> bool:
        if y < crown_min_y:
            return True
        span_w = max(3, sx1 - sx0 + 1)
        non_skin_cnt = 0
        skin_center = False
        for x in range(max(0, sx0), min(w, sx1 + 1)):
            if not opaque[y, x]:
                continue
            r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
            if is_warm_human_skin(r, g, b, strict=True):
                if abs(x - fcx) <= 1.8:
                    skin_center = True
                continue
            bkt = classify_hue_bucket(r, g, b)
            if has_headband and bkt in ("red", "blue", "yellow_gold", "cyan_teal"):
                non_skin_cnt += 2
                continue
            # Any non-skin pixel (including silver hair, dark hair, helmet iron, cloth cap)
            # counts as crown UNLESS it's a tiny isolated 1px sclera dot sitting beside skin!
            if not is_sclera_or_pale(r, g, b):
                non_skin_cnt += 1
            else:
                # Silver hair / white cap continues UP to y-1 as non-skin!
                if y - 1 >= head_top and opaque[y - 1, x]:
                    ur, ug, ub = int(src[y - 1, x, 0]), int(src[y - 1, x, 1]), int(src[y - 1, x, 2])
                    if not is_warm_human_skin(ur, ug, ub, strict=False):
                        non_skin_cnt += 1
        if skin_center:
            return False
        return non_skin_cnt >= max(3, int(round(span_w * 0.65)))

    # Step fy0 up at most 1 row ONLY if an eye/brow row sits right above cheek skin and below crown_min_y
    if fy0 - 1 >= crown_min_y and not row_is_solid_crown_or_band(fy0 - 1):
        cand_y = fy0 - 1
        has_eye_feat = False
        for x in range(sx0, sx1 + 1):
            if opaque[cand_y, x] and not ext_outline[cand_y, x]:
                r, g, b = int(src[cand_y, x, 0]), int(src[cand_y, x, 1]), int(src[cand_y, x, 2])
                if is_sclera_or_pale(r, g, b) or is_dark_outline(r, g, b) or is_warm_human_skin(r, g, b, strict=False):
                    has_eye_feat = True
                    break
        if has_eye_feat:
            fy0 = cand_y

    # 4. Determine chin floor (fy1) accurately per face_mode!
    if face_mode == "bandana_mask":
        # Scan downward from fy0 to find the solid cloth face-mask row (y >= fy0 + 2),
        # guaranteeing the full anime eye row (e.g. WCWWCW directly above mask!) is 100% wiped!
        fy1 = min(foot_bot - 4, fy0 + 2)
        for y in range(fy0 + 2, min(foot_bot - 3, fy0 + max_fh + 1)):
            mask_cloth_w = 0
            has_sclera_or_skin = False
            for x in range(max(0, sx0), min(w, sx1 + 1)):
                if opaque[y, x] and not ext_outline[y, x]:
                    r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
                    if is_warm_human_skin(r, g, b, strict=True) or is_sclera_or_pale(r, g, b):
                        has_sclera_or_skin = True
                    elif classify_hue_bucket(r, g, b) in ("blue", "purple", "charcoal", "cyan_teal", "red", "pink_magenta"):
                        mask_cloth_w += 1
            if not has_sclera_or_skin and mask_cloth_w >= max(4, int((sx1 - sx0 + 1) * 0.72)):
                fy1 = y - 1
                break
            fy1 = y
    elif face_mode == "elder_beard":
        # Locate hanging silver chin beard STRICTLY below eye/cheek zone (y >= max(head_top + 8, fy0 + 4))
        # requiring 2-row downward silver continuity so white eyebrows are NEVER preserved!
        beard_min_y = max(head_top + 8, fy0 + 4)
        beard_top = min(foot_bot - 4, max(sy1 + 1, beard_min_y))
        for y in range(beard_min_y, min(foot_bot - 2, fy0 + 8)):
            silv_xs = [
                x for x in range(max(0, sx0 - 1), min(w, sx1 + 2))
                if opaque[y, x] and not ext_outline[y, x] and not prop_lock[y, x]
                and is_silver_beard_pixel(int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2]))
                and y + 1 < h and opaque[y + 1, x]
                and is_silver_beard_pixel(int(src[y + 1, x, 0]), int(src[y + 1, x, 1]), int(src[y + 1, x, 2]))
            ]
            if len(silv_xs) >= 3:
                beard_top = y
                break
        fy1 = max(fy0 + 3, min(fy0 + max_fh, beard_top - 1))
        for y in range(beard_top, min(foot_bot, beard_top + 7)):
            row_found = False
            for x in range(max(0, int(round(fcx - 4))), min(w, int(round(fcx + 5)))):
                if opaque[y, x] and not ext_outline[y, x] and not prop_lock[y, x]:
                    r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
                    if is_silver_beard_pixel(r, g, b):
                        beard_mask[y, x] = True
                        row_found = True
            if not row_found and y > beard_top + 1:
                break
    else:
        # Clean mode: start at sy1 and sweep downward up to max_fh to cleanly wipe
        # mouths, dark mustaches, warpaint, and short chin beards (stopping strictly before shoulders/collar!)
        fy1 = min(sy1, fy0 + max_fh)
        while (fy1 - fy0) < max_fh and fy1 + 1 < foot_bot - 4:
            y_chk = fy1 + 1
            row_w_cur = sum(1 for x in range(max(0, sx0 - 2), min(w, sx1 + 3)) if opaque[fy1, x] and not prop_lock[fy1, x])
            row_w_nxt = sum(1 for x in range(max(0, sx0 - 2), min(w, sx1 + 3)) if opaque[y_chk, x] and not prop_lock[y_chk, x])
            if row_w_nxt >= row_w_cur + 3:
                break
            sk_cnt = 0
            stubble_cnt = 0
            sclera_cnt = 0
            bright_cloth = 0
            for x in range(sx0, sx1 + 1):
                if opaque[y_chk, x] and not ext_outline[y_chk, x] and not prop_lock[y_chk, x]:
                    r, g, b = int(src[y_chk, x, 0]), int(src[y_chk, x, 1]), int(src[y_chk, x, 2])
                    bkt = classify_hue_bucket(r, g, b)
                    if is_warm_human_skin(r, g, b, strict=False):
                        sk_cnt += 1
                    elif is_sclera_or_pale(r, g, b):
                        sclera_cnt += 1
                    elif bkt in ("charcoal", "black_out", "grey_mid", "orange_brown") and rgb_luma(r, g, b) < 0.50:
                        stubble_cnt += 1
                    elif bkt in ("blue", "cyan_teal", "green_jade", "red", "yellow_gold", "pink_magenta", "purple"):
                        bright_cloth += 1
            if bright_cloth <= 1 and (sk_cnt >= 2 or sclera_cnt >= 2 or (stubble_cnt >= 2 and bright_cloth == 0)):
                fy1 = y_chk
            else:
                break

    # 5. Strictly narrow side-hair preservation (NEVER protects inner eyes, eyebrows, or silver brows!)
    def is_framing_side_hair(x: int, y: int) -> bool:
        if face_mode in ("elder_beard", "bandana_mask"):
            # Elder silver eyebrows look identical to silver hair -> never preserve inside face span!
            if direction in ("D", "Default") and abs(x - fcx) <= 2.6:
                return False
            if direction == "R" and x >= sx0 + 1:
                return False
            if direction == "L" and x <= sx1 - 1:
                return False
        else:
            if direction in ("D", "Default") and abs(x - fcx) <= 2.2:
                return False
            if direction == "R" and x >= sx1 - 2:
                return False
            if direction == "L" and x <= sx0 + 2:
                return False
        r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
        if is_warm_human_skin(r, g, b, strict=False) or is_sclera_or_pale(r, g, b):
            return False
        if fy0 - 1 >= 0 and opaque[fy0 - 1, x]:
            hr, hg, hb = int(src[fy0 - 1, x, 0]), int(src[fy0 - 1, x, 1]), int(src[fy0 - 1, x, 2])
            if abs(hr - r) + abs(hg - g) + abs(hb - b) <= 80:
                above_ok = (y - 1 >= 0 and opaque[y - 1, x] and not is_warm_human_skin(int(src[y - 1, x, 0]), int(src[y - 1, x, 1]), int(src[y - 1, x, 2]), strict=False))
                if above_ok:
                    return True
        return False

    # 6. Build spotless convex face polygon
    face_pts: set[tuple[int, int]] = set()
    for y in range(fy0, fy1 + 1):
        if direction == "R":
            row_l, row_r = sx0, sx1
            if sx1 + 1 < w and opaque[y, sx1 + 1] and not ext_outline[y, sx1 + 1] and not prop_lock[y, sx1 + 1]:
                r1, g1, b1 = int(src[y, sx1 + 1, 0]), int(src[y, sx1 + 1, 1]), int(src[y, sx1 + 1, 2])
                if is_warm_human_skin(r1, g1, b1, strict=False) or is_sclera_or_pale(r1, g1, b1):
                    row_r = sx1 + 1
            if face_mode == "bandana_mask" and sx0 - 1 >= 0 and opaque[y, sx0 - 1] and not ext_outline[y, sx0 - 1]:
                r0, g0, b0 = int(src[y, sx0 - 1, 0]), int(src[y, sx0 - 1, 1]), int(src[y, sx0 - 1, 2])
                if is_sclera_or_pale(r0, g0, b0) or is_dark_outline(r0, g0, b0) or is_warm_human_skin(r0, g0, b0, strict=False):
                    row_l = sx0 - 1
        elif direction == "L":
            row_l, row_r = sx0, sx1
            if sx0 - 1 >= 0 and opaque[y, sx0 - 1] and not ext_outline[y, sx0 - 1] and not prop_lock[y, sx0 - 1]:
                r1, g1, b1 = int(src[y, sx0 - 1, 0]), int(src[y, sx0 - 1, 1]), int(src[y, sx0 - 1, 2])
                if is_warm_human_skin(r1, g1, b1, strict=False) or is_sclera_or_pale(r1, g1, b1):
                    row_l = sx0 - 1
            if face_mode == "bandana_mask" and sx1 + 1 < w and opaque[y, sx1 + 1] and not ext_outline[y, sx1 + 1]:
                r0, g0, b0 = int(src[y, sx1 + 1, 0]), int(src[y, sx1 + 1, 1]), int(src[y, sx1 + 1, 2])
                if is_sclera_or_pale(r0, g0, b0) or is_dark_outline(r0, g0, b0) or is_warm_human_skin(r0, g0, b0, strict=False):
                    row_r = sx1 + 1
        else:
            row_l, row_r = sx0, sx1
            # Expand 1px outward on front view to catch outer sclera/eyebrow/warpaint corners
            # (e.g. mob_tinh_anh_tat_phong outer eye corner, npc_truong_thon white eyebrow tips, boss_gold_wood white cheeks!)
            for side_x, is_left in ((sx0 - 1, True), (sx1 + 1, False)):
                if 0 <= side_x < w and opaque[y, side_x] and not ext_outline[y, side_x] and not prop_lock[y, side_x] and not beard_mask[y, side_x]:
                    rs, gs, bs = int(src[y, side_x, 0]), int(src[y, side_x, 1]), int(src[y, side_x, 2])
                    if is_sclera_or_pale(rs, gs, bs) or (face_mode == "bandana_mask" and is_dark_outline(rs, gs, bs)):
                        # Do not eat solid hair connecting continuously upward 2 rows to crown
                        up2_hair = (
                            face_mode != "bandana_mask"
                            and y - 2 >= head_top and opaque[y - 1, side_x] and opaque[y - 2, side_x]
                            and is_silver_beard_pixel(int(src[y - 1, side_x, 0]), int(src[y - 1, side_x, 1]), int(src[y - 1, side_x, 2]))
                            and is_silver_beard_pixel(int(src[y - 2, side_x, 0]), int(src[y - 2, side_x, 1]), int(src[y - 2, side_x, 2]))
                        )
                        if not up2_hair:
                            if is_left:
                                row_l = min(row_l, side_x)
                            else:
                                row_r = max(row_r, side_x)
            # Also absorb second warpaint pixel on boss_gold_wood cheeks (sx0-2 / sx1+2) when inside face width!
            if (sx1 - sx0) <= 3:
                for side_x, is_left in ((row_l - 1, True), (row_r + 1, False)):
                    if 0 <= side_x < w and opaque[y, side_x] and not ext_outline[y, side_x] and not prop_lock[y, side_x] and abs(side_x - fcx) <= 3.8:
                        rs, gs, bs = int(src[y, side_x, 0]), int(src[y, side_x, 1]), int(src[y, side_x, 2])
                        if is_sclera_or_pale(rs, gs, bs) or is_warm_human_skin(rs, gs, bs, strict=False):
                            if is_left:
                                row_l = side_x
                            else:
                                row_r = side_x

        for x in range(max(0, row_l), min(w, row_r + 1)):
            if not opaque[y, x] or prop_lock[y, x] or beard_mask[y, x]:
                continue
            r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
            if ext_outline[y, x] and is_dark_outline(r, g, b):
                continue
            if is_framing_side_hair(x, y):
                continue
            if direction == "R" and x == sx0 and not is_warm_human_skin(r, g, b, strict=False) and not is_sclera_or_pale(r, g, b):
                if fy0 - 1 >= 0 and opaque[fy0 - 1, x]:
                    continue
            if direction == "L" and x == sx1 and not is_warm_human_skin(r, g, b, strict=False) and not is_sclera_or_pale(r, g, b):
                if fy0 - 1 >= 0 and opaque[fy0 - 1, x]:
                    continue
            face_pts.add((x, y))

    if not face_pts:
        return face_mask, beard_mask, face_info

    # 7. Unconditional 2-pass morphological interior closure inside face bbox
    #    Guarantees ZERO interior dark pupils, irises, warpaint, eyebrows, or mouth specks!
    pfx0 = min(p[0] for p in face_pts)
    pfx1 = max(p[0] for p in face_pts)
    pfy0 = min(p[1] for p in face_pts)
    pfy1 = max(p[1] for p in face_pts)
    for _pass in range(2):
        # Horizontal span closure on every row inside the face oval
        for y in range(pfy0, pfy1 + 1):
            rxs = [x for (x, yy) in face_pts if yy == y]
            if len(rxs) >= 2:
                for x in range(min(rxs), max(rxs) + 1):
                    if (x, y) not in face_pts and opaque[y, x] and not prop_lock[y, x] and not beard_mask[y, x]:
                        if not (ext_outline[y, x] and is_dark_outline(int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2]))):
                            face_pts.add((x, y))
        # Vertical + 4-neighbor hole closure (catches eyes right at bottom/top of face!)
        adds: set[tuple[int, int]] = set()
        for y in range(pfy0, pfy1 + 1):
            for x in range(pfx0, pfx1 + 1):
                if (x, y) in face_pts or not opaque[y, x] or prop_lock[y, x] or beard_mask[y, x]:
                    continue
                if ext_outline[y, x] and is_dark_outline(int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])):
                    continue
                if is_framing_side_hair(x, y):
                    continue
                fn = sum(1 for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)] if (x + dx, y + dy) in face_pts)
                if fn >= 2:
                    adds.add((x, y))
        if not adds:
            break
        face_pts.update(adds)

    pfx0 = min(p[0] for p in face_pts)
    pfx1 = max(p[0] for p in face_pts)
    pfy0 = min(p[1] for p in face_pts)
    pfy1 = max(p[1] for p in face_pts)
    pfcx = (pfx0 + pfx1) / 2.0

    # 8. Paint exact hero_mortal_auth 3-tone warm faceless skin + crisp 1px hairline shadow!
    for x, y in face_pts:
        face_mask[y, x] = True
        above_not_face = (y == pfy0) or ((x, y - 1) not in face_pts)
        above_opaque_hair = (y > 0 and opaque[y - 1, x] and (x, y - 1) not in face_pts)
        at_chin = (y == pfy1 and (pfy1 - pfy0) >= 3)
        back_edge = (
            (direction == "L" and x == pfx1)
            or (direction == "R" and x == pfx0)
            or (direction not in ("L", "R") and x == pfx0)
        )
        front_lit = (
            (direction == "L" and x <= pfx0 + 1)
            or (direction == "R" and x >= pfx1 - 1)
            or (direction not in ("L", "R") and x >= int(round(pfcx)))
        )
        if above_not_face and above_opaque_hair:
            col = skin_shd
        elif back_edge or (at_chin and not front_lit):
            col = skin_mid
        elif front_lit:
            col = skin_hi
        else:
            col = skin_hi if y < pfy1 else skin_mid
        out[y, x, :3] = col
        out[y, x, 3] = 255

    if beard_mask.any():
        _shade_elder_beard(out, beard_mask, pfcx, direction)

    face_info = {
        "found": True,
        "neck_y": pfy1 + 1,
        "fx0": pfx0, "fx1": pfx1, "fy0": pfy0, "fy1": pfy1,
        "fcx": pfcx,
    }
    return face_mask, beard_mask, face_info


def _shade_elder_beard(out: np.ndarray, beard_mask: np.ndarray, cx: float, direction: str) -> None:
    ramp = RAMPS["HAIR_SILVER"]
    ys, xs = np.nonzero(beard_mask)
    if len(ys) == 0:
        return
    by0, by1 = int(ys.min()), int(ys.max())
    sun_dx = -1 if direction == "L" else 1
    for y, x in zip(ys.tolist(), xs.tolist()):
        rel_x = (x - cx) * sun_dx
        if y == by1:
            col = ramp[2]
        elif rel_x >= 0.0 and y <= by0 + 2:
            col = ramp[0]
        elif rel_x >= -1.0:
            col = ramp[1]
        else:
            col = ramp[2]
        out[y, x, :3] = col
        out[y, x, 3] = 255


def _paint_hood_shadow_face(
    src: np.ndarray,
    out: np.ndarray,
    opaque: np.ndarray,
    ext_outline: np.ndarray,
    prop_lock: np.ndarray,
    face_mask: np.ndarray,
    lm: dict[str, Any],
    direction: str,
) -> None:
    """Replace the entire recessed face cavity under hoods/straw hats (including dark
    shadow cavities AND glowing yellow/orange/white peeking eyes!) with a smooth deep
    shadowed faceless void."""
    h, w = opaque.shape
    cx = lm["torso_cx"]
    ht = lm["head_top"]
    cands: list[tuple[int, int]] = []
    for y in range(ht + 4, min(lm["foot_bot"] - 4, ht + 13)):
        for x in range(max(0, int(round(cx - 4))), min(w, int(round(cx + 5)))):
            if not opaque[y, x] or ext_outline[y, x] or prop_lock[y, x]:
                continue
            r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
            if is_warm_human_skin(r, g, b, strict=False) or is_sclera_or_pale(r, g, b):
                cands.append((x, y))
            elif is_dark_outline(r, g, b) or (classify_hue_bucket(r, g, b) in ("orange_brown", "charcoal") and rgb_luma(r, g, b) < 0.28):
                # Dark interior hood cavity enclosed inside the hood sides (e.g. boss_xich_thiet_lo_chu!)
                has_l = any(0 <= x - k < w and opaque[y, x - k] and not is_dark_outline(int(src[y, x - k, 0]), int(src[y, x - k, 1]), int(src[y, x - k, 2])) for k in (1, 2, 3))
                has_r = any(0 <= x + k < w and opaque[y, x + k] and not is_dark_outline(int(src[y, x + k, 0]), int(src[y, x + k, 1]), int(src[y, x + k, 2])) for k in (1, 2, 3))
                if has_l and has_r and abs(x - cx) <= 3.5:
                    cands.append((x, y))
    if not cands:
        return
    fy0 = min(p[1] for p in cands)
    fy1 = min(max(p[1] for p in cands), fy0 + 5)
    fx0 = max(int(round(cx - 4)), min(p[0] for p in cands))
    fx1 = min(int(round(cx + 4)), max(p[0] for p in cands))
    for y in range(fy0, fy1 + 1):
        for x in range(fx0, fx1 + 1):
            if opaque[y, x] and not ext_outline[y, x] and not prop_lock[y, x]:
                r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
                # Stop at outer hood cloth colors (bright red/gold/cyan rim)
                if y == fy0 and classify_hue_bucket(r, g, b) in ("red", "yellow_gold", "amber_gold", "cyan_teal", "blue") and rgb_luma(r, g, b) > 0.35:
                    continue
                face_mask[y, x] = True
                rel_y = (y - fy0) / max(1.0, float(fy1 - fy0))
                if rel_y <= 0.35:
                    col = (28, 20, 18)
                elif rel_y <= 0.72:
                    col = (46, 32, 28)
                else:
                    col = (66, 46, 38)
                out[y, x, :3] = col
                out[y, x, 3] = 255


def _paint_faceless_lying(
    src: np.ndarray,
    out: np.ndarray,
    opaque: np.ndarray,
    ext_outline: np.ndarray,
    face_mask: np.ndarray,
    skin_hi: tuple[int, int, int],
    skin_mid: tuple[int, int, int],
    skin_shd: tuple[int, int, int],
) -> None:
    """Spotless faceless fill for horizontal lying-down die frames."""
    h, w = opaque.shape
    skin_m = np.zeros((h, w), dtype=bool)
    for y in range(h):
        for x in range(w):
            if opaque[y, x] and not ext_outline[y, x]:
                r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
                if is_warm_human_skin(r, g, b, strict=False):
                    skin_m[y, x] = True
    if int(skin_m.sum()) < 3:
        return
    dil = skin_m.copy()
    sy, sx = np.nonzero(skin_m)
    for y, x in zip(sy.tolist(), sx.tolist()):
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and opaque[ny, nx] and not ext_outline[ny, nx]:
                    dil[ny, nx] = True
    comps = _connected_components(dil, diag=True)
    best: list[tuple[int, int]] | None = None
    for comp in comps:
        spts = [(x, y) for (x, y) in comp if skin_m[y, x]]
        if len(spts) >= 3:
            xs = [p[0] for p in spts]
            ys = [p[1] for p in spts]
            if (max(xs) - min(xs)) <= 9 and (max(ys) - min(ys)) <= 8:
                best = spts
                break
    if not best:
        return
    fx0, fx1 = min(p[0] for p in best), max(p[0] for p in best)
    fy0, fy1 = min(p[1] for p in best), max(p[1] for p in best)
    for y in range(fy0, fy1 + 1):
        for x in range(fx0, fx1 + 1):
            if opaque[y, x] and not ext_outline[y, x]:
                face_mask[y, x] = True
                col = skin_shd if y == fy0 else (skin_hi if y < fy1 else skin_mid)
                out[y, x, :3] = col
                out[y, x, 3] = 255


def remap_costume_materials(
    src: np.ndarray,
    out: np.ndarray,
    opaque: np.ndarray,
    ext_outline: np.ndarray,
    prop_lock: np.ndarray,
    face_mask: np.ndarray,
    beard_mask: np.ndarray,
    lm: dict[str, Any],
    bp: dict[str, Any],
    neck_y: int,
    waist_y: int,
) -> np.ndarray:
    """Zone-aware deterministic Song-Ming material remapping for all clothing/hair/armor pixels.
    Returns cloth_mask (True where garment pixels sit, used to gate structural sculpting)."""
    h, w = opaque.shape
    cloth_mask = np.zeros((h, w), dtype=bool)
    head_map: dict[str, str] = bp.get("head_map", {})
    torso_map: dict[str, str] = bp.get("torso_map", {})
    legs_map: dict[str, str] = bp.get("legs_map", {})
    extras: dict[str, Any] = bp.get("extras", {})
    skin_hi, skin_mid, skin_shd, _ = SKIN_TONES[bp.get("skin_tone", "hero_warm")]

    dress_chest_ramp = extras.get("dress_bare_chest")
    torso_tan_to = extras.get("torso_tan_to")
    legs_tan_to = extras.get("legs_tan_to")
    head_tan_to = extras.get("head_tan_to")

    cx = lm["torso_cx"]
    is_lying = lm["is_lying"]
    legs_split_y = waist_y + 2

    ys, xs = np.nonzero(opaque)
    for y, x in zip(ys.tolist(), xs.tolist()):
        if face_mask[y, x] or beard_mask[y, x] or prop_lock[y, x]:
            continue
        r, g, b = int(src[y, x, 0]), int(src[y, x, 1]), int(src[y, x, 2])
        if ext_outline[y, x] and is_dark_outline(r, g, b):
            continue

        luma = rgb_luma(r, g, b)
        bkt = classify_hue_bucket(r, g, b)

        if is_lying:
            zone = "torso"
            zmap = torso_map
        elif y < neck_y:
            zone = "head"
            zmap = head_map
        elif y < legs_split_y:
            zone = "torso"
            zmap = torso_map
        else:
            zone = "legs"
            zmap = legs_map

        # Full-shoulder bare-chest Song-Ming martial gi / tunic dressing (vo_su, tho_ren, boss_gold_wood!)
        if dress_chest_ramp and zone == "torso" and is_warm_human_skin(r, g, b, strict=False):
            # Cover full chest + shoulders + short sleeves while keeping outstretched forearms/fists natural!
            in_chest = abs(x - cx) <= 5.2 and neck_y <= y <= waist_y
            in_upper_sleeve = abs(x - cx) <= 6.8 and neck_y <= y <= neck_y + 4
            if in_chest or in_upper_sleeve:
                out[y, x, :3] = sample_ramp_by_luma(dress_chest_ramp, luma, boost=-0.04)
                cloth_mask[y, x] = True
                continue

        # Special handling for NPCs whose WS cloth/hat used tan/beige in warm_skin_tan bucket
        if bkt == "warm_skin_tan":
            if zone == "head" and head_tan_to:
                out[y, x, :3] = sample_ramp_by_luma(head_tan_to, luma)
                cloth_mask[y, x] = True
                continue
            if zone == "torso" and torso_tan_to:
                is_outer_hand = abs(x - cx) >= 4.4 and is_strict_peach_hand(r, g, b)
                if not is_outer_hand:
                    out[y, x, :3] = sample_ramp_by_luma(torso_tan_to, luma)
                    cloth_mask[y, x] = True
                    continue
            if zone == "legs" and legs_tan_to:
                out[y, x, :3] = sample_ramp_by_luma(legs_tan_to, luma)
                cloth_mask[y, x] = True
                continue

        # Exposed limbs/hands/ears: harmonize cleanly to the actor's warm skin tone!
        if is_warm_human_skin(r, g, b, strict=False) and bkt not in zmap:
            if luma >= 0.64:
                out[y, x, :3] = skin_hi
            elif luma >= 0.44:
                out[y, x, :3] = skin_mid
            else:
                out[y, x, :3] = skin_shd
            continue

        target_ramp = zmap.get(bkt)
        if target_ramp is None and bkt != "black_out":
            target_ramp = torso_map.get(bkt) or legs_map.get(bkt) or head_map.get(bkt)

        if target_ramp is not None:
            out[y, x, :3] = sample_ramp_by_luma(target_ramp, luma)
            if zone in ("torso", "legs"):
                cloth_mask[y, x] = True
        elif bkt == "black_out":
            out[y, x, :3] = (34, 26, 24)
        else:
            out[y, x, :3] = (
                clamp_u8(r * 0.88 + 20),
                clamp_u8(g * 0.86 + 16),
                clamp_u8(b * 0.80 + 12),
            )
            if zone in ("torso", "legs"):
                cloth_mask[y, x] = True

    return cloth_mask


def apply_structural_costume_sculpting(
    out: np.ndarray,
    opaque: np.ndarray,
    ext_outline: np.ndarray,
    prop_lock: np.ndarray,
    face_mask: np.ndarray,
    beard_mask: np.ndarray,
    cloth_mask: np.ndarray,
    lm: dict[str, Any],
    face_info: dict[str, Any],
    direction: str,
    bp: dict[str, Any],
    neck_y: int,
    waist_y: int,
) -> np.ndarray:
    """Sculpt original Song-Ming silhouette and garment architecture onto upright frames.
    Strictly anchors head sculpting to the actual face center and gates garment accents
    on cloth_mask so weapons, hands, and crouching poses are never corrupted."""
    if lm["is_lying"] or lm["body_h"] < 20:
        return opaque

    h, w = opaque.shape
    extras = bp.get("extras", {})
    cx_f = lm["torso_cx"]
    cx = int(round(cx_f))
    foot_bot = lm["foot_bot"]
    body_h = lm["body_h"]
    is_back = direction in ("U", "U1")
    sun_dx = -1 if direction == "L" else 1
    facing_dx = -1 if direction == "L" else (1 if direction == "R" else 0)

    # Head center strictly anchored to detected face (immune to lunging punches/arms!)
    if face_info["found"]:
        head_cx_f = float(face_info["fcx"])
        if direction == "R":
            head_cx_f -= 0.8
        elif direction == "L":
            head_cx_f += 0.8
        head_cx = int(round(head_cx_f))
        # Find exact opaque top right above head_cx
        col_top_ys = [
            y for y in range(max(0, lm["by0"]), min(h, face_info["fy0"] + 1))
            for x in range(max(0, head_cx - 2), min(w, head_cx + 3))
            if opaque[y, x] and not prop_lock[y, x]
        ]
        head_ht = min(col_top_ys) if col_top_ys else lm["head_top"]
    else:
        head_cx = cx
        head_ht = lm["head_top"]

    def can_paint_garment(x: int, y: int) -> bool:
        if not (1 <= x < w - 1 and 1 <= y < h - 1):
            return False
        if not opaque[y, x] or ext_outline[y, x] or prop_lock[y, x] or face_mask[y, x] or beard_mask[y, x]:
            return False
        return bool(cloth_mask[y, x])

    # 1. Head-Anchored Rounded Hair Dome + Topknot for dressed Vo Su!
    topknot_ramp = extras.get("sculpt_hair_topknot")
    if topknot_ramp:
        hr = RAMPS[topknot_ramp]
        ht = head_ht
        hcx = head_cx
        max_dy = 8 if is_back else 3
        for dy in range(0, max_dy):
            hy = ht + dy
            if 1 <= hy < h - 1:
                for x in range(max(1, hcx - 5), min(w - 1, hcx + 6)):
                    if opaque[hy, x] and not ext_outline[hy, x] and not prop_lock[hy, x]:
                        if not is_back and dy == 2:
                            # Clean curved hairline bangs (keep front-side forehead open on profile!)
                            if direction == "R" and x >= hcx + 2:
                                continue
                            if direction == "L" and x <= hcx - 2:
                                continue
                        if dy in (0, 1) and (x - hcx) * sun_dx >= 0 and abs(x - hcx) <= 2:
                            out[hy, x, :3] = hr[0]
                        elif dy >= 5:
                            out[hy, x, :3] = hr[2]
                        else:
                            out[hy, x, :3] = hr[1]
                        out[hy, x, 3] = 255
        # Clean 1px fringe shadow on face directly below bangs
        if not is_back and 1 <= ht + 3 < h - 1:
            skin_shd = SKIN_TONES[bp.get("skin_tone", "sun_bronze")][2]
            for x in range(max(1, hcx - 3), min(w - 1, hcx + 4)):
                if face_mask[ht + 3, x]:
                    out[ht + 3, x, :3] = skin_shd
        # Compact 2x2 rounded Song-Ming topknot bun strictly above head_cx
        for by in (ht - 1, ht - 2):
            for bx in (hcx - 1, hcx):
                if 1 <= bx < w - 1 and 1 <= by < h - 1 and not prop_lock[by, bx]:
                    out[by, bx, :3] = hr[0] if (by == ht - 2 and bx == hcx) else hr[1]
                    out[by, bx, 3] = 255
                    opaque[by, bx] = True
        for by in range(max(0, ht - 3), min(h, ht + 1)):
            for bx in range(max(0, hcx - 2), min(w, hcx + 2)):
                if not opaque[by, bx]:
                    if any(
                        0 <= by + dy < h and 0 <= bx + dx < w and opaque[by + dy, bx + dx]
                        and not prop_lock[by + dy, bx + dx]
                        for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]
                    ):
                        out[by, bx, :3] = (20, 12, 10)
                        out[by, bx, 3] = 255
                        opaque[by, bx] = True

    # 2. Reshape oversized boxy WS bucket-hat on Kieu Phong into a rounded warrior hair crown + topknot!
    if extras.get("sculpt_hat_to_mane"):
        ht = head_ht
        hcx = head_cx
        hr = RAMPS["HAIR_INK"]
        # Rounded warrior dome profile (tapers cleanly on BOTH front/side AND back U views!)
        taper = (1, 2, 3, 4, 4, 4, 4, 4, 4, 4)
        for dy, max_hw in enumerate(taper):
            y = ht + dy
            if y >= h:
                break
            for x in range(max(0, hcx - 8), min(w, hcx + 9)):
                if opaque[y, x] and not prop_lock[y, x]:
                    if abs(x - hcx) > max_hw:
                        out[y, x] = (0, 0, 0, 0)
                        opaque[y, x] = False
                    elif not face_mask[y, x] and dy <= 5:
                        # Clean rich warrior hair shading inside sculpted crown
                        if dy in (1, 2) and (x - hcx) * sun_dx >= 0 and abs(x - hcx) <= 2:
                            out[y, x, :3] = hr[0]
                        elif dy >= 4:
                            out[y, x, :3] = hr[2]
                        else:
                            out[y, x, :3] = hr[1]
        # Crisp 1px terracotta warrior headband wrapped neatly around brow/temple
        band_y = ht + 4
        band_r = RAMPS["TERRACOTTA"]
        if 1 <= band_y < h - 1:
            for x in range(max(1, hcx - 3), min(w - 1, hcx + 4)):
                if opaque[band_y, x] and not face_mask[band_y, x] and not prop_lock[band_y, x]:
                    out[band_y, x, :3] = band_r[0] if (x - hcx) * sun_dx >= 0 else band_r[1]
        # Reseal crisp 1px outer contour around sculpted hair dome
        for y in range(max(0, ht - 1), min(h, ht + len(taper) + 1)):
            for x in range(max(0, hcx - 7), min(w, hcx + 8)):
                if not opaque[y, x] and not prop_lock[y, x]:
                    if any(
                        0 <= y + dy < h and 0 <= x + dx < w and opaque[y + dy, x + dx] and not prop_lock[y + dy, x + dx]
                        for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]
                    ):
                        out[y, x, :3] = (22, 14, 12)
                        out[y, x, 3] = 255
                        opaque[y, x] = True

    ext_outline = compute_outer_contour(opaque)

    # 3. Replace raw WS back emblems (Vo Dang Yin-Yang, Loi Dai Quan swirl) with Song-Ming back seam!
    back_robe_ramp = extras.get("strip_back_emblem") or extras.get("strip_ws_back_yinyang")
    if back_robe_ramp and is_back:
        br = RAMPS[back_robe_ramp]
        for y in range(neck_y + 1, min(foot_bot - 2, waist_y + 4)):
            for x in range(max(1, cx - 4), min(w - 1, cx + 5)):
                if can_paint_garment(x, y):
                    rel_x = (x - cx_f) * sun_dx
                    if x == cx and y <= waist_y - 1:
                        out[y, x, :3] = br[2]
                    elif y == neck_y + 1 and abs(x - cx) <= 2:
                        out[y, x, :3] = br[3]
                    elif rel_x >= 1.0:
                        out[y, x, :3] = br[0]
                    elif rel_x >= -1.5:
                        out[y, x, :3] = br[1]
                    else:
                        out[y, x, :3] = br[2]

    # 4. Artisan / Tea-house Apron Front Panel (standing upright frames only!)
    apron_ramp = extras.get("apron_ramp")
    if apron_ramp and not is_back and body_h >= 27:
        ar = RAMPS[apron_ramp]
        hw = 2 if direction in ("D", "Default") else 1
        ap_cx = cx + facing_dx
        for y in range(neck_y + 2, min(foot_bot - 2, waist_y + 5)):
            for x in range(ap_cx - hw, ap_cx + hw + 1):
                if can_paint_garment(x, y):
                    if y == neck_y + 2:
                        out[y, x, :3] = ar[2]
                    elif (x - ap_cx) * sun_dx >= 0:
                        out[y, x, :3] = ar[0]
                    else:
                        out[y, x, :3] = ar[1]

    # 5. Collar / Upper-Torso Garment Architecture (Front & Side, strictly cloth_mask gated!)
    collar_spec = bp.get("collar")
    if collar_spec and not is_back:
        c_style, c_ramp_key = collar_spec
        cr = RAMPS[c_ramp_key]
        col_cx = head_cx if face_info["found"] else cx
        if c_style == "hanfu_v":
            if direction in ("D", "Default"):
                for k in range(4):
                    lx = col_cx - 1 + k
                    ly = neck_y + k
                    if ly < waist_y - 1 and can_paint_garment(lx, ly):
                        out[ly, lx, :3] = cr[0] if k <= 1 else cr[1]
                    if ly < waist_y - 1 and can_paint_garment(lx - 1, ly) and k >= 1:
                        out[ly, lx - 1, :3] = cr[3]
                if neck_y + 1 < waist_y - 1 and can_paint_garment(col_cx + 2, neck_y):
                    out[neck_y, col_cx + 2, :3] = cr[1]
            else:
                for k in range(3):
                    lx = col_cx + facing_dx * (2 if k == 0 else 1)
                    ly = neck_y + k
                    if ly < waist_y - 1 and can_paint_garment(lx, ly):
                        out[ly, lx, :3] = cr[0] if k == 0 else cr[1]
        elif c_style == "kasaya":
            # Full 2px-wide diagonal Shaolin kasaya drape + optional sandalwood prayer beads!
            for k in range(5):
                lx = col_cx - 2 + k if direction in ("D", "Default") else col_cx + facing_dx * (1 if k < 3 else 0)
                ly = neck_y + k
                if ly < waist_y:
                    if can_paint_garment(lx, ly):
                        out[ly, lx, :3] = cr[0] if k <= 2 else cr[1]
                    if can_paint_garment(lx + 1, ly):
                        out[ly, lx + 1, :3] = cr[1] if k <= 2 else cr[2]
            if extras.get("beads_chest") and direction in ("D", "Default"):
                for bx, by in [(col_cx - 2, neck_y + 1), (col_cx, neck_y + 2), (col_cx + 2, neck_y + 1)]:
                    if can_paint_garment(bx, by):
                        out[by, bx, :3] = (54, 30, 18)
        elif c_style == "official_round":
            for dx in (-2, -1, 0, 1, 2):
                ly = neck_y + (1 if abs(dx) <= 1 else 0)
                if can_paint_garment(col_cx + dx, ly):
                    out[ly, col_cx + dx, :3] = cr[0] if dx >= 0 else cr[1]
            if direction in ("D", "Default"):
                for bx in (col_cx - 1, col_cx, col_cx + 1):
                    for by in (neck_y + 2, neck_y + 3):
                        if by < waist_y - 1 and can_paint_garment(bx, by):
                            out[by, bx, :3] = RAMPS["ANTIQUE_GOLD"][0 if bx >= col_cx else 1]
        elif c_style == "armor_gorget":
            for dx in (-2, -1, 0, 1, 2):
                if can_paint_garment(col_cx + dx, neck_y):
                    out[neck_y, col_cx + dx, :3] = cr[0] if dx * sun_dx >= 0 else cr[1]
            for ly in range(neck_y + 1, min(waist_y - 1, neck_y + 4)):
                if can_paint_garment(col_cx, ly):
                    out[ly, col_cx, :3] = cr[1]
        elif c_style == "miao_v":
            for k in range(3):
                for sgn in (-1, 1):
                    lx = col_cx + sgn * (2 - k)
                    ly = neck_y + k
                    if ly < waist_y - 1 and can_paint_garment(lx, ly):
                        out[ly, lx, :3] = cr[0] if sgn == sun_dx else cr[1]
        elif c_style == "apron_bib":
            for dx in (-1, 0, 1):
                if can_paint_garment(col_cx + dx, neck_y):
                    out[neck_y, col_cx + dx, :3] = cr[0] if dx >= 0 else cr[1]

    # 6. Waist Sash / Belt / Buckle / Hanging Tail (Front, Side & Back!)
    sash_spec = bp.get("sash")
    if sash_spec and neck_y + 3 <= waist_y <= foot_bot - 3:
        s_style, s_ramp_key = sash_spec
        sr = RAMPS[s_ramp_key]
        rows_sash = (waist_y - 1, waist_y) if s_style in ("broad_sash", "jade_belt") else (waist_y,)
        belt_hw = 4 if direction in ("D", "U", "U1", "Default") else 3
        for sy in rows_sash:
            for x in range(cx - belt_hw, cx + belt_hw + 1):
                if can_paint_garment(x, sy):
                    rel_x = (x - cx_f) * sun_dx
                    top_r = (sy == rows_sash[0])
                    if top_r and rel_x >= 0:
                        out[sy, x, :3] = sr[0]
                    elif rel_x >= -1.5:
                        out[sy, x, :3] = sr[1]
                    else:
                        out[sy, x, :3] = sr[2]
        if s_style == "jade_belt" and not is_back:
            bx = cx + facing_dx
            if can_paint_garment(bx, waist_y):
                out[waist_y, bx, :3] = RAMPS["ANTIQUE_GOLD"][0]
            if can_paint_garment(bx, waist_y - 1):
                out[waist_y - 1, bx, :3] = RAMPS["ANTIQUE_GOLD"][1]
        elif s_style == "broad_sash" and not is_back and body_h >= 27:
            tx = (cx - 1) if direction in ("D", "Default") else (cx - facing_dx)
            for ty in (waist_y + 1, waist_y + 2):
                if ty < foot_bot - 2 and can_paint_garment(tx, ty):
                    out[ty, tx, :3] = sr[1] if ty == waist_y + 1 else sr[2]
        elif s_style == "patch_belt" and body_h >= 27:
            pw_key = extras.get("patchwork")
            if pw_key:
                pr = RAMPS[pw_key]
                for px, py in [(cx - 2, waist_y + 2), (cx - 1, waist_y + 2), (cx + 1, waist_y + 3), (cx + 2, waist_y + 3)]:
                    if py < foot_bot - 2 and can_paint_garment(px, py):
                        out[py, px, :3] = pr[1] if px >= cx else pr[2]

    # 7. Contrasting Song-Ming Lower Robe Hem Trim (standing upright frames only!)
    hem_ramp_key = bp.get("hem_trim")
    if hem_ramp_key and body_h >= 27:
        hr = RAMPS[hem_ramp_key]
        hem_y = foot_bot - 3
        if waist_y + 2 <= hem_y < foot_bot - 1:
            for x in range(max(1, cx - 5), min(w - 1, cx + 6)):
                if can_paint_garment(x, hem_y):
                    out[hem_y, x, :3] = hr[0] if (x - cx_f) * sun_dx >= 0 else hr[1]

    return opaque


def apply_warm_selout(rgba: np.ndarray, bp: dict[str, Any]) -> np.ndarray:
    """Convert cold black outer contour pixels into crisp 1px warm-ink sel-out
    harmonized 1:1 with hero_mortal_auth."""
    out = rgba.copy()
    h, w, _ = out.shape
    opaque = out[:, :, 3] >= 128
    outer_mask = compute_outer_contour(opaque)
    _, _, _, skin_out = SKIN_TONES[bp.get("skin_tone", "hero_warm")]

    ys, xs = np.nonzero(outer_mask)
    for y, x in zip(ys.tolist(), xs.tolist()):
        r, g, b = int(out[y, x, 0]), int(out[y, x, 1]), int(out[y, x, 2])
        if rgb_luma(r, g, b) > 0.24:
            continue
        best_rgb = None
        best_score = -1.0
        for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and opaque[ny, nx] and not outer_mask[ny, nx]:
                nr, ng, nb = int(out[ny, nx, 0]), int(out[ny, nx, 1]), int(out[ny, nx, 2])
                sc = rgb_luma(nr, ng, nb)
                if sc > best_score:
                    best_score = sc
                    best_rgb = (nr, ng, nb)
        if best_rgb is None:
            for dy, dx in [(-1, -1), (-1, 1), (1, -1), (1, 1)]:
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and opaque[ny, nx] and not outer_mask[ny, nx]:
                    nr, ng, nb = int(out[ny, nx, 0]), int(out[ny, nx, 1]), int(out[ny, nx, 2])
                    sc = rgb_luma(nr, ng, nb)
                    if sc > best_score:
                        best_score = sc
                        best_rgb = (nr, ng, nb)
        if best_rgb is None:
            out[y, x, :3] = (26, 19, 16)
        elif is_warm_human_skin(*best_rgb, strict=False):
            out[y, x, :3] = skin_out
        else:
            ir, ig, ib = best_rgb
            out[y, x, 0] = clamp_u8(max(14, min(72, ir * 0.22 + 12)))
            out[y, x, 1] = clamp_u8(max(8, min(52, ig * 0.17 + 7)))
            out[y, x, 2] = clamp_u8(max(7, min(38, ib * 0.13 + 5)))
    return out


def redraw_actor_frame(
    rgba: np.ndarray,
    sheet_id: str,
    direction: str,
    ox: int,
    oy: int,
) -> tuple[np.ndarray, int, int]:
    """Full Song-Ming Original Costume + Zero-Eye Faceless Redraw for one sprite frame.
    Returns (tight_rgba, new_ox, new_oy) with exact foot-pivot preservation."""
    clean_src = sanitize_binary_alpha(rgba)
    bp = COSTUME_BLUEPRINTS.get(sheet_id)
    if bp is None:
        synced = apply_warm_selout(clean_src, {"skin_tone": "hero_warm"})
        return sanitize_binary_alpha(synced), ox, oy

    pad = 4
    sh, sw, _ = clean_src.shape
    work_src = np.zeros((sh + pad * 2, sw + pad * 2, 4), dtype=np.uint8)
    work_src[pad:pad + sh, pad:pad + sw] = clean_src
    work_out = work_src.copy()

    opaque = work_src[:, :, 3] >= 128
    if int(opaque.sum()) < 16:
        return clean_src, ox, oy

    ext_outline = compute_outer_contour(opaque)
    vfx_mask = detect_vfx_slash_mask(work_src, opaque, ext_outline)
    lm = locate_body_landmarks(work_src, opaque, vfx_mask, bp)
    prop_lock = build_prop_lock_mask(work_src, opaque, vfx_mask, lm, bp)

    # Step 1: Spotless Zero-Eye Faceless Head Reconstruction
    face_mask, beard_mask, face_info = detect_and_paint_faceless_head(
        work_src, work_out, opaque, ext_outline, prop_lock, lm, direction, bp
    )

    neck_y = int(face_info["neck_y"]) if face_info["found"] else int(lm["neck_y"])
    waist_y = min(lm["foot_bot"] - 4, neck_y + max(5, int(round(lm["body_h"] * 0.25))))

    # Step 2: Zone-Aware Song-Ming Material Ramp Remapping
    cloth_mask = remap_costume_materials(
        work_src, work_out, opaque, ext_outline, prop_lock,
        face_mask, beard_mask, lm, bp, neck_y, waist_y,
    )

    # Step 3: Structural Song-Ming Garment & Silhouette Sculpting
    opaque = apply_structural_costume_sculpting(
        work_out, opaque, ext_outline, prop_lock,
        face_mask, beard_mask, cloth_mask, lm, face_info, direction, bp, neck_y, waist_y,
    )

    # Step 4: Crisp 1px Warm-Ink sel-out + Binary Alpha {0, 255}
    work_out = apply_warm_selout(work_out, bp)
    work_out = sanitize_binary_alpha(work_out)

    ys_nz, xs_nz = np.nonzero(work_out[:, :, 3] >= 128)
    if len(xs_nz) == 0:
        return clean_src, ox, oy
    tx0, tx1 = int(xs_nz.min()), int(xs_nz.max()) + 1
    ty0, ty1 = int(ys_nz.min()), int(ys_nz.max()) + 1
    cropped = np.ascontiguousarray(work_out[ty0:ty1, tx0:tx1])
    new_ox = ox + (tx0 - pad)
    new_oy = oy + (ty0 - pad)
    return cropped, int(new_ox), int(new_oy)
