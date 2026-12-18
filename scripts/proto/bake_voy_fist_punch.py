#!/usr/bin/env python3
"""Bake alternating Left (`voy_fist_strike.webp`) and Right (`voy_fist_right.webp`) clenched-fist + wind-stream arm flipbooks."""

import json
import math
import os
import shutil
from collections import deque
from PIL import Image, ImageDraw

SRC_JPG = r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\master_quyen_fist_v2_1797089878583.jpg"
SCRATCH_DIR = r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch\all6_voy"
ARTIFACT_DIR = r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872"
FX_DIR = r"e:\HiepKhachHanh\public\assets\hd2d\fx"
MANIFEST_PATH = os.path.join(FX_DIR, "fx-manifest.json")

W, H = 88, 88
COLS, ROWS = 4, 3
CENTER_X, CENTER_Y = 48, 43
SAFE_Y_MIN, SAFE_Y_MAX = 14, 70

PAL_QUYEN = [
    (28, 12, 6, 255),     # 0: dark sumi-ink outline & crease
    (78, 34, 12, 255),    # 1: dark bronze shadow
    (146, 72, 20, 255),   # 2: mid umber bronze
    (212, 126, 36, 255),  # 3: amber-bronze midtone
    (246, 184, 74, 255),  # 4: golden highlight / wind stream
    (255, 228, 154, 255), # 5: bright cream-gold wind core
    (255, 250, 234, 255), # 6: specular white-gold edge
]

BAYER = [
    [0 / 16, 8 / 16, 2 / 16, 10 / 16],
    [12 / 16, 4 / 16, 14 / 16, 6 / 16],
    [3 / 16, 11 / 16, 1 / 16, 9 / 16],
    [15 / 16, 7 / 16, 13 / 16, 5 / 16],
]


def is_magenta_bg(r: int, g: int, b: int) -> bool:
    return r > 128 and b > 120 and g < min(r, b) * 0.72 and (r + b - 2 * g) > 120


def extract_master_fist_no_cuff(src_path: str, master_out: str) -> Image.Image:
    im = Image.open(src_path).convert("RGBA")
    w, h = im.size
    px = im.load()

    visited = bytearray(w * h)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = px[x, y]
            if is_magenta_bg(r, g, b):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            r, g, b, _ = px[x, y]
            if is_magenta_bg(r, g, b):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    q.append((x, y))

    while q:
        cx, cy = q.popleft()
        px[cx, cy] = (0, 0, 0, 0)
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx]:
                    r, g, b, _ = px[nx, ny]
                    if is_magenta_bg(r, g, b):
                        visited[idx] = 1
                        q.append((nx, ny))

    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = px[x, y]
            if a > 0 and r > 150 and b > 130 and g < min(r, b) * 0.78:
                px[x, y] = (0, 0, 0, 0)

    bbox = im.split()[3].getbbox()
    if not bbox:
        raise RuntimeError("Empty fist sprite")
    trimmed = im.crop(bbox)
    os.makedirs(os.path.dirname(master_out), exist_ok=True)
    trimmed.save(master_out)

    # Crop off the left ~37% leather wrist bracer so only the sculpted fist + natural curved wrist back remain
    tw, th = trimmed.size
    crop_left = int(round(tw * 0.37))
    fist_only = trimmed.crop((crop_left, 0, tw, th)).copy()
    fw, fh = fist_only.size
    fpx = fist_only.load()
    # Gently taper the back edge corners so wind-stream arm joins seamlessly
    taper_w = max(8, int(round(fw * 0.16)))
    cy_mid = fh * 0.5
    for y in range(fh):
        dy_n = abs(y - cy_mid) / max(1.0, fh * 0.5)
        cut_x = taper_w * (dy_n ** 2.2)
        for x in range(int(math.ceil(cut_x))):
            if x < fw:
                fpx[x, y] = (0, 0, 0, 0)
    return fist_only


def build_base_pixel_fist(fist_im: Image.Image) -> Image.Image:
    # Compact ~34x26 clenched fist leaving generous horizontal space for flowing wind-stream arm
    scale = min(34.0 / fist_im.width, 26.0 / fist_im.height)
    tw = max(12, int(round(fist_im.width * scale)))
    th = max(10, int(round(fist_im.height * scale)))
    resized = fist_im.resize((tw, th), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    spx = resized.load()
    opx = out.load()

    for y in range(th):
        for x in range(tw):
            r, g, b, a = spx[x, y]
            if a < 118:
                continue
            if r > 160 and b > 140 and g < min(r, b) * 0.78:
                continue
            lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
            if lum < 0.22:
                opx[x, y] = PAL_QUYEN[0]
            elif lum < 0.35:
                opx[x, y] = PAL_QUYEN[1]
            elif lum < 0.49:
                opx[x, y] = PAL_QUYEN[2]
            elif lum < 0.65:
                opx[x, y] = PAL_QUYEN[3]
            elif lum < 0.81:
                opx[x, y] = PAL_QUYEN[4]
            elif lum < 0.92:
                opx[x, y] = PAL_QUYEN[5]
            else:
                opx[x, y] = PAL_QUYEN[6]
    return out


def clamp_plot(opx, x: float, y: float, col):
    ix, iy = int(round(x)), int(round(y))
    if 2 <= ix < W - 2 and SAFE_Y_MIN <= iy <= SAFE_Y_MAX:
        opx[ix, iy] = col


def transform_and_outline_fist(base_fist: Image.Image, dx: float, dy: float, scale_x: float, scale_y: float, rot_deg: float):
    sw = max(8, int(round(base_fist.width * scale_x)))
    sh = max(8, int(round(base_fist.height * scale_y)))
    scaled = base_fist.resize((sw, sh), Image.Resampling.NEAREST)
    rotated = scaled.rotate(-rot_deg, resample=Image.Resampling.NEAREST, expand=True)

    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    px0 = int(round(CENTER_X + dx - rotated.width * 0.5))
    py0 = int(round(CENTER_Y + dy - rotated.height * 0.5))
    canvas.alpha_composite(rotated, (px0, py0))

    cpx = canvas.load()
    solid = [[cpx[x, y][3] > 0 for x in range(W)] for y in range(H)]
    ink = PAL_QUYEN[0]
    for y in range(2, H - 2):
        for x in range(2, W - 2):
            if solid[y][x]:
                continue
            for ox, oy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + ox, y + oy
                if solid[ny][nx]:
                    cpx[x, y] = ink
                    break

    bbox = canvas.split()[3].getbbox()
    knuckle_x = (bbox[2] - 2) if bbox else (CENTER_X + 14)
    knuckle_y = int(round((bbox[1] + bbox[3]) * 0.5)) if bbox else CENTER_Y
    wrist_x = (bbox[0] + 3) if bbox else (CENTER_X - 14)
    wrist_y = knuckle_y
    return canvas, (wrist_x, wrist_y, knuckle_x, knuckle_y)


def bezier_pt(p0, p1, p2, t: float):
    omt = 1.0 - t
    return (
        omt * omt * p0[0] + 2.0 * omt * t * p1[0] + t * t * p2[0],
        omt * omt * p0[1] + 2.0 * omt * t * p1[1] + t * t * p2[1],
    )


def bezier_tangent(p0, p1, p2, t: float):
    tx = 2.0 * (1.0 - t) * (p1[0] - p0[0]) + 2.0 * t * (p2[0] - p1[0])
    ty = 2.0 * (1.0 - t) * (p1[1] - p0[1]) + 2.0 * t * (p2[1] - p1[1])
    ln = max(1e-4, math.hypot(tx, ty))
    return tx / ln, ty / ln


def draw_wind_arm_ribbon(im: Image.Image, shoulder_pt, ctrl_pt, wrist_pt, width_wrist: float, width_tail: float, frame_idx: int, surge: float):
    """Draw a flowing 16-bit HD-2D Wuxia wind/qi stream connecting curved elbow shoulder path into the clenched fist wrist."""
    opx = im.load()
    steps = 76
    for s in range(steps + 1):
        t = s / steps
        if t < 0.04:
            continue
        bx, by = bezier_pt(shoulder_pt, ctrl_pt, wrist_pt, t)
        tx, ty = bezier_tangent(shoulder_pt, ctrl_pt, wrist_pt, t)
        nx, ny = -ty, tx
        # Taper softly at trailing shoulder end and flare cleanly up to match fist height at wrist
        hw = width_tail + (width_wrist - width_tail) * (t ** 0.78)
        # Subtle sinusoidal wind flutter along ribbon body
        swirl = math.sin(t * 10.0 - frame_idx * 1.15) * (1.0 - 0.65 * t) * 1.3
        bx += nx * swirl
        by += ny * swirl

        n_samples = int(math.ceil(hw * 2.4))
        for k in range(-n_samples, n_samples + 1):
            d = k * 0.5
            if abs(d) > hw:
                continue
            px_x = bx + nx * d
            px_y = by + ny * d
            ix, iy = int(round(px_x)), int(round(px_y))
            if ix < 2 or ix >= W - 2 or iy < SAFE_Y_MIN or iy > SAFE_Y_MAX:
                continue

            frac_r = abs(d) / max(0.5, hw)
            bayer_val = BAYER[iy & 3][ix & 3]
            # Dissolve feathering near shoulder tail and outer edge for airy wind-stream feel
            density = (0.28 + 0.72 * min(1.0, t / 0.45)) * (1.0 - 0.55 * (frac_r ** 1.6)) * surge
            if density < bayer_val * 0.85:
                continue

            if frac_r < 0.34 and t > 0.36:
                col = PAL_QUYEN[6] if (t > 0.62 and surge >= 1.0) else PAL_QUYEN[5]
            elif frac_r < 0.68:
                col = PAL_QUYEN[5] if t > 0.68 else PAL_QUYEN[4]
            elif frac_r < 0.88:
                col = PAL_QUYEN[4] if t > 0.45 else PAL_QUYEN[3]
            else:
                # Subtle dark bronze accent along outer wind boundary near the wrist so it blends with ink outline
                col = PAL_QUYEN[2] if (t > 0.72 and d > 0) else PAL_QUYEN[3]
            opx[ix, iy] = col

    # Add 2 crisp detached outer wind wisps streaming cleanly past the curve for kinetic velocity feel
    for offset_n, t_start, t_end, col_w in ((-1.0, 0.08, 0.68, PAL_QUYEN[5]), (1.0, 0.14, 0.74, PAL_QUYEN[4])):
        for s in range(24):
            u = s / 23.0
            t = t_start + (t_end - t_start) * u
            bx, by = bezier_pt(shoulder_pt, ctrl_pt, wrist_pt, t)
            tx, ty = bezier_tangent(shoulder_pt, ctrl_pt, wrist_pt, t)
            nx, ny = -ty, tx
            hw = width_tail + (width_wrist - width_tail) * (t ** 0.78)
            dist_n = (hw + 2.2 - 1.4 * u) * offset_n
            if u < 0.25 or u > 0.85:
                if s % 2 == 1:
                    continue
            clamp_plot(opx, bx + nx * dist_n, by + ny * dist_n, col_w)


def draw_shock_crescent(im: Image.Image, cx: float, cy: float, radius: float, thickness: float, span_deg: float, bright: bool, center_ang_deg: float = 0.0):
    opx = im.load()
    half_rad = math.radians(span_deg * 0.5)
    c_rad = math.radians(center_ang_deg)
    for y in range(SAFE_Y_MIN, SAFE_Y_MAX + 1):
        for x in range(max(2, int(cx - radius - 4)), min(W - 2, int(cx + radius + 5))):
            dx, dy = x - cx, y - cy
            ang = math.atan2(dy, dx) - c_rad
            ang = (ang + math.pi) % (2.0 * math.pi) - math.pi
            if abs(ang) > half_rad:
                continue
            v = 1.0 - abs(ang) / max(0.05, half_rad)
            lw = thickness * (0.35 + 0.65 * math.sin(v * math.pi * 0.5))
            r = math.hypot(dx, dy)
            diff = radius - r
            if -0.8 <= diff <= lw + 0.8:
                if diff < 0.35 or diff > lw - 0.1:
                    col = PAL_QUYEN[0]
                elif diff < lw * 0.42:
                    col = PAL_QUYEN[6] if bright else PAL_QUYEN[5]
                elif diff < lw * 0.78:
                    col = PAL_QUYEN[5] if bright else PAL_QUYEN[4]
                else:
                    col = PAL_QUYEN[3]
                if opx[x, y][3] == 0:
                    opx[x, y] = col
                elif col in (PAL_QUYEN[6], PAL_QUYEN[5]):
                    opx[x, y] = col


def draw_glint(im: Image.Image, cx: int, cy: int, arm_main: int, arm_cross: int):
    opx = im.load()
    for s in range(-arm_main, arm_main + 1):
        u = abs(s) / max(1.0, arm_main)
        clamp_plot(opx, cx + s, cy, PAL_QUYEN[6] if u < 0.45 else (PAL_QUYEN[5] if u < 0.80 else PAL_QUYEN[4]))
    for s in range(-arm_cross, arm_cross + 1):
        u = abs(s) / max(1.0, arm_cross)
        clamp_plot(opx, cx, cy + s, PAL_QUYEN[6] if u < 0.45 else (PAL_QUYEN[5] if u < 0.80 else PAL_QUYEN[4]))
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            if abs(dx) + abs(dy) <= 2:
                clamp_plot(opx, cx + dx, cy + dy, PAL_QUYEN[6])


def add_sparks(im: Image.Image, pts):
    opx = im.load()
    for sx, sy, col, sz in pts:
        for dy in range(sz):
            for dx in range(sz):
                clamp_plot(opx, sx + dx, sy + dy, col)


def bayer_erode(im: Image.Image, progress: float, lift_y: int) -> Image.Image:
    spx = im.load()
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    opx = out.load()
    for y in range(2, H - 2):
        for x in range(2, W - 2):
            c = spx[x, y]
            if c[3] == 0:
                continue
            along = max(0.0, min(1.0, (x - 8) / 64.0))
            kp = 1.0 - max(0.0, min(1.45, progress * (1.28 - 0.40 * along)))
            b = BAYER[y & 3][x & 3]
            if kp > b:
                opx[x, y] = c
            elif kp > b - 0.18 and lift_y > 0:
                ny = max(SAFE_Y_MIN, y - lift_y - ((x + y) % 3))
                if (x * 7 + y * 11) % 4 == 0 and opx[x, ny][3] == 0:
                    opx[x, ny] = PAL_QUYEN[5] if c[0] > 180 else PAL_QUYEN[4]
    return out


def enforce_safe_border(im: Image.Image) -> Image.Image:
    px = im.load()
    for y in range(H):
        for x in range(W):
            if x < 2 or x >= W - 2 or y < SAFE_Y_MIN or y > SAFE_Y_MAX:
                px[x, y] = (0, 0, 0, 0)
    return im


def render_jab_sequence(base_fist: Image.Image, side: str) -> list[Image.Image]:
    # side == 'left': high-left shoulder sweep down into forward punch
    # side == 'right': low-left shoulder hook curving upward into forward punch
    is_left = side == 'left'
    if is_left:
        specs = [
            (-16, -7, 0.94, 0.94, -10), # F00 coil upper-left
            (-18, -8, 0.94, 0.96, -12), # F01 pullback wind-up
            (-21, -9, 0.94, 0.98, -14), # F02 peak coil + glint
            (8,   1,  1.12, 0.94, 5),   # F03 snap jab forward-down
            (11,  2,  1.05, 1.02, 3),   # F04 peak shockwave impact
            (9,   1,  1.00, 1.00, 2),   # F05 recoil follow-through
            (6,   1,  1.00, 1.00, 1),   # F06 hold
            (4,   1,  0.98, 0.98, 0),   # F07 settle
            (3,   0,  0.98, 0.98, 0),   # F08 dissolve
            (3,  -1,  0.98, 0.98, 0),   # F09 dissolve
            (3,  -2,  0.98, 0.98, 0),   # F10 dissolve
            (3,  -3,  0.98, 0.98, 0),   # F11 vanish
        ]
        shoulder = (6.0, 20.0)
        ctrl_coil = (18.0, 26.0)
        ctrl_snap = (24.0, 48.0)
        shock_deg = 4.0
    else:
        specs = [
            (-16,  9, 0.94, 0.94, 10),  # F00 coil lower-left
            (-18, 10, 0.94, 0.96, 12),  # F01 pullback
            (-21, 11, 0.94, 0.98, 14),  # F02 peak coil + glint
            (8,  -2,  1.12, 0.94, -6),  # F03 surge right-cross upward
            (11, -3,  1.05, 1.02, -4),  # F04 peak shockwave impact
            (9,  -2,  1.00, 1.00, -3),  # F05 recoil
            (6,  -1,  1.00, 1.00, -1),  # F06 hold
            (4,  -1,  0.98, 0.98, 0),   # F07 settle
            (3,  -1,  0.98, 0.98, 0),   # F08 dissolve
            (3,  -2,  0.98, 0.98, 0),   # F09 dissolve
            (3,  -3,  0.98, 0.98, 0),   # F10 dissolve
            (3,  -4,  0.98, 0.98, 0),   # F11 vanish
        ]
        shoulder = (6.0, 64.0)
        ctrl_coil = (18.0, 58.0)
        ctrl_snap = (24.0, 36.0)
        shock_deg = -4.0

    frames = []
    for i, (dx, dy, sx, sy, rot) in enumerate(specs):
        body, (wx, wy, kx, ky) = transform_and_outline_fist(base_fist, dx, dy, sx, sy, rot)
        c = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ctrl = ctrl_coil if i <= 2 else ctrl_snap
        wrist_pt = (float(wx + 2), float(wy))

        if i == 0:
            draw_wind_arm_ribbon(c, shoulder, ctrl, wrist_pt, 5.8, 1.6, i, 0.65)
            c.alpha_composite(body)
            c = bayer_erode(c, 0.48, 0)
        elif i == 1:
            draw_wind_arm_ribbon(c, shoulder, ctrl, wrist_pt, 6.2, 1.8, i, 0.85)
            c.alpha_composite(body)
        elif i == 2:
            draw_wind_arm_ribbon(c, shoulder, ctrl, wrist_pt, 6.6, 2.0, i, 0.92)
            c.alpha_composite(body)
            draw_glint(c, kx - 1, ky - 3, 6, 4)
        elif i == 3:
            draw_wind_arm_ribbon(c, shoulder, ctrl, wrist_pt, 7.6, 2.2, i, 1.18)
            c.alpha_composite(body)
            draw_shock_crescent(c, kx - 12, ky, 21.0, 5.2, 114.0, True, shock_deg)
            add_sparks(c, [(kx + 6, ky - 7, PAL_QUYEN[6], 1), (kx + 6, ky + 6, PAL_QUYEN[5], 1)])
        elif i == 4:
            draw_wind_arm_ribbon(c, shoulder, ctrl, wrist_pt, 7.0, 2.0, i, 1.12)
            c.alpha_composite(body)
            draw_shock_crescent(c, kx - 14, ky, 23.5, 5.8, 122.0, True, shock_deg)
            draw_shock_crescent(c, kx - 7, ky, 23.0, 3.4, 98.0, False, shock_deg)
            draw_glint(c, kx, ky - 1, 8, 5)
            add_sparks(c, [(kx + 9, ky - 10, PAL_QUYEN[6], 2), (kx + 9, ky + 8, PAL_QUYEN[5], 2)])
        elif i == 5:
            draw_wind_arm_ribbon(c, shoulder, ctrl, wrist_pt, 5.4, 1.6, i, 0.85)
            c.alpha_composite(body)
            draw_glint(c, kx + 1, ky - 1, 6, 4)
        elif i in (6, 7):
            if i == 6:
                draw_wind_arm_ribbon(c, shoulder, ctrl, wrist_pt, 4.4, 1.2, i, 0.55)
            c.alpha_composite(body)
            add_sparks(c, [(kx + 5, ky - 6, PAL_QUYEN[4], 1)])
        else:
            c = bayer_erode(body, (i - 7) * 0.34, (i - 7) * 2)

        frames.append(enforce_safe_border(c))
    return frames


def save_webp(frames: list[Image.Image], path: str) -> int:
    atlas = Image.new("RGBA", (W * COLS, H * ROWS), (0, 0, 0, 0))
    for i, fr in enumerate(frames):
        col, row = i % COLS, i // COLS
        atlas.alpha_composite(fr, (col * W, row * H))
    atlas.save(path, format="WEBP", lossless=True, quality=100, method=6)
    return os.path.getsize(path)


def save_lr_contact_sheet(left_frames: list[Image.Image], right_frames: list[Image.Image], sheet_path: str):
    Z = 2
    cw, ch = W * Z, H * Z
    hdr_h, sec_h, pad, gap = 18, 22, 10, 6
    grid_w = pad * 2 + 6 * cw + 5 * gap
    row_block_h = sec_h + 2 * (ch + hdr_h + 4) + pad
    sheet = Image.new("RGB", (grid_w, pad + 24 + 2 * row_block_h), (16, 20, 26))
    draw = ImageDraw.Draw(sheet)
    draw.text((pad, 8), "QUYEN WIND-ARM ALTERNATING LEFT & RIGHT JAB (12F @ 16 FPS)", fill=(246, 226, 170))

    y_cur = pad + 24
    for title, frs in (("LEFT OVERHAND WIND-ARM (voy_fist_strike.webp)", left_frames), ("RIGHT RISING WIND-ARM (voy_fist_right.webp)", right_frames)):
        draw.text((pad, y_cur), title, fill=(140, 226, 255))
        y_cur += sec_h
        for r in range(2):
            for c_i in range(6):
                idx = r * 6 + c_i
                x0 = pad + c_i * (cw + gap)
                y0 = y_cur + r * (ch + hdr_h + 4)
                draw.rectangle([x0, y0, x0 + cw - 1, y0 + hdr_h - 1], fill=(24, 28, 36))
                draw.text((x0 + 6, y0 + 2), f"F{idx:02d} ({idx * 62}ms)", fill=(245, 212, 138))
                bg = Image.new("RGBA", (W, H), (34, 38, 46, 255))
                bg.alpha_composite(frs[idx])
                sheet.paste(bg.convert("RGB").resize((cw, ch), Image.Resampling.NEAREST), (x0, y0 + hdr_h))
        y_cur += 2 * (ch + hdr_h + 4) + pad

    sheet.save(sheet_path)
    shutil.copy2(sheet_path, os.path.join(ARTIFACT_DIR, os.path.basename(sheet_path)))


def update_manifest(left_bytes: int, right_bytes: int):
    palm_path = os.path.join(FX_DIR, "voy_palm_strike.webp")
    palm_bytes = os.path.getsize(palm_path)
    with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    managed_ids = {"combat/voy-fist-strike", "combat/voy-fist-right", "combat/voy-palm-strike"}
    preserved = [e for e in manifest["effects"] if e["id"] not in managed_ids]
    added = [
        {
            "id": "combat/voy-fist-strike",
            "name": "Overhead Vo Y Wind-Arm Left Fist",
            "category": "combat",
            "sheet": "voy_fist_strike.webp",
            "frameWidth": 88,
            "frameHeight": 88,
            "frameCount": 12,
            "cols": 4,
            "rows": 3,
            "imageWidth": 352,
            "imageHeight": 264,
            "fps": 16,
            "loop": False,
            "pivot": [44, 44],
            "bytes": left_bytes,
            "mitAttribution": "HiepKhachHanh Iron-Clad + MRRengi/rng-vfx (MIT)",
        },
        {
            "id": "combat/voy-fist-right",
            "name": "Overhead Vo Y Wind-Arm Right Fist",
            "category": "combat",
            "sheet": "voy_fist_right.webp",
            "frameWidth": 88,
            "frameHeight": 88,
            "frameCount": 12,
            "cols": 4,
            "rows": 3,
            "imageWidth": 352,
            "imageHeight": 264,
            "fps": 16,
            "loop": False,
            "pivot": [44, 44],
            "bytes": right_bytes,
            "mitAttribution": "HiepKhachHanh Iron-Clad + MRRengi/rng-vfx (MIT)",
        },
        {
            "id": "combat/voy-palm-strike",
            "name": "Overhead Vo Y Golden Palm Thrust",
            "category": "combat",
            "sheet": "voy_palm_strike.webp",
            "frameWidth": 88,
            "frameHeight": 88,
            "frameCount": 12,
            "cols": 4,
            "rows": 3,
            "imageWidth": 352,
            "imageHeight": 264,
            "fps": 16,
            "loop": False,
            "pivot": [44, 44],
            "bytes": palm_bytes,
            "mitAttribution": "HiepKhachHanh CoLong3D + MRRengi/rng-vfx (MIT)",
        },
    ]
    manifest["effects"] = preserved + added
    manifest["count"] = len(manifest["effects"])
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")


def main():
    master_out = os.path.join(SCRATCH_DIR, "master_quyen_fist.png")
    fist_no_cuff = extract_master_fist_no_cuff(SRC_JPG, master_out)
    base_left = build_base_pixel_fist(fist_no_cuff)
    base_right = build_base_pixel_fist(fist_no_cuff.transpose(Image.Transpose.FLIP_TOP_BOTTOM))

    left_frames = render_jab_sequence(base_left, 'left')
    right_frames = render_jab_sequence(base_right, 'right')

    left_bytes = save_webp(left_frames, os.path.join(FX_DIR, "voy_fist_strike.webp"))
    right_bytes = save_webp(right_frames, os.path.join(FX_DIR, "voy_fist_right.webp"))
    update_manifest(left_bytes, right_bytes)

    sheet_path = os.path.join(SCRATCH_DIR, "fist_lr_wind_contact_sheet.png")
    save_lr_contact_sheet(left_frames, right_frames, sheet_path)
    print(f"[BAKED L/R WIND FISTS OK] left={left_bytes} B, right={right_bytes} B")


if __name__ == "__main__":
    main()
