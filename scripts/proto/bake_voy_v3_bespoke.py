#!/usr/bin/env python3
"""Bake v3 bespoke Overhead Võ Ý pixel flipbooks (12F @ 16 FPS):
1. Translucent Wind-Qi Arms (`voy_fist_strike.webp` Left Jab & `voy_fist_right.webp` Right Cross)
2. Horizontal Green Bamboo Flute (`voy_flute_channel.webp`, loop=False, blunt cylinder + nodes + 6 holes + crimson tail tassel)
3. Front-Facing 5-Petal Spinning Mai Hoa Tiêu (`voy_amkhi_3.webp` Steel & `voy_amkhi_5.webp` Jade Emerald)
"""

import json
import math
import os
import shutil
from PIL import Image, ImageDraw

SCRATCH_DIR = r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch\all6_voy"
ARTIFACT_DIR = r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872"
FX_DIR = r"e:\HiepKhachHanh\public\assets\hd2d\fx"
MANIFEST_PATH = os.path.join(FX_DIR, "fx-manifest.json")

BAYER = [
    [0 / 16, 8 / 16, 2 / 16, 10 / 16],
    [12 / 16, 4 / 16, 14 / 16, 6 / 16],
    [3 / 16, 11 / 16, 1 / 16, 9 / 16],
    [15 / 16, 7 / 16, 13 / 16, 5 / 16],
]

PAL_BAMBOO = [
    (12, 28, 16, 255),    # 0: deep forest outline & bore/holes
    (28, 76, 38, 255),    # 1: dark bamboo underside
    (48, 132, 62, 255),   # 2: bamboo mid green
    (96, 192, 100, 255),  # 3: sunlit bamboo green
    (168, 238, 164, 255), # 4: top ridge highlight & wave outer
    (228, 254, 224, 255), # 5: sonic wave bright body
    (255, 255, 255, 255), # 6: crisp wave crest
]

PAL_STEEL_STAR = [
    (16, 22, 34, 255),    # 0: dark sumi steel ink
    (44, 58, 88, 255),    # 1: deep indigo steel facet
    (84, 114, 158, 255),  # 2: forged blue-steel shadow
    (152, 186, 222, 255), # 3: cool steel body
    (216, 236, 255, 255), # 4: bright specular blade ridge
    (246, 252, 255, 255), # 5: razor glint edge
    (255, 255, 255, 255), # 6: peak spark
]

PAL_JADE_STAR = [
    (12, 28, 20, 255),    # 0: dark jade sumi outline
    (24, 68, 48, 255),    # 1: deep emerald facet
    (46, 142, 98, 255),   # 2: jade shadow
    (98, 212, 152, 255),  # 3: emerald body
    (182, 252, 214, 255), # 4: luminous jade ridge
    (234, 255, 242, 255), # 5: radiant edge
    (255, 255, 255, 255), # 6: peak glint
]


def dist_seg(px: float, py: float, ax: float, ay: float, bx: float, by: float):
    vx, vy = bx - ax, by - ay
    lsq = vx * vx + vy * vy
    if lsq < 1e-6:
        return math.hypot(px - ax, py - ay), 0.0
    t = max(0.0, min(1.0, ((px - ax) * vx + (py - ay) * vy) / lsq))
    qx = ax + t * vx
    qy = ay + t * vy
    return math.hypot(px - qx, py - qy), t


def enforce_border(im: Image.Image, W: int, H: int, ymin: int = 12, ymax: int = 72) -> Image.Image:
    px = im.load()
    for y in range(H):
        for x in range(W):
            if x < 2 or x >= W - 2 or y < ymin or y > ymax:
                px[x, y] = (0, 0, 0, 0)
    return im


def draw_glint_rgba(im: Image.Image, W: int, H: int, cx: float, cy: float, arm_main: int, arm_cross: int, col_core, col_mid):
    px = im.load()
    icx, icy = int(round(cx)), int(round(cy))
    for s in range(-arm_main, arm_main + 1):
        u = abs(s) / max(1.0, arm_main)
        ix = icx + s
        if 2 <= ix < W - 2 and 12 <= icy <= 72:
            px[ix, icy] = col_core if u < 0.5 else col_mid
    for s in range(-arm_cross, arm_cross + 1):
        u = abs(s) / max(1.0, arm_cross)
        iy = icy + s
        if 2 <= icx < W - 2 and 12 <= iy <= 72:
            px[icx, iy] = col_core if u < 0.5 else col_mid
    for dy in range(-1, 2):
        for dx in range(-1, 2):
            if abs(dx) + abs(dy) <= 1 and 2 <= icx + dx < W - 2 and 12 <= icy + dy <= 72:
                px[icx + dx, icy + dy] = col_core


def bayer_erode_alpha(im: Image.Image, W: int, H: int, progress: float, lift_y: int, ember_col):
    spx = im.load()
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    opx = out.load()
    for y in range(12, min(H - 2, 73)):
        for x in range(2, W - 2):
            r, g, b, a = spx[x, y]
            if a == 0:
                continue
            kp = 1.0 - max(0.0, min(1.45, progress * 1.15))
            th = BAYER[y & 3][x & 3]
            if kp > th:
                opx[x, y] = (r, g, b, a)
            elif kp > th - 0.16 and lift_y > 0:
                ny = max(12, y - lift_y - ((x + y) % 3))
                if (x * 7 + y * 11) % 4 == 0 and opx[x, ny][3] == 0:
                    opx[x, ny] = (ember_col[0], ember_col[1], ember_col[2], min(a, 190))
    return out


# ==============================================================================
# A. TRANSLUCENT WIND-QI HUMAN ARMS (LEFT JAB & RIGHT CROSS)
# ==============================================================================
def render_wind_arm_frame(
    shoulder: tuple[float, float],
    elbow: tuple[float, float],
    wrist: tuple[float, float],
    fist_dir_deg: float,
    frame_idx: int,
    shock_mode: int,
    materialize: float,
) -> Image.Image:
    W, H = 88, 88
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    px = im.load()

    ang_f = math.radians(fist_dir_deg)
    cf, sf = math.cos(ang_f), math.sin(ang_f)
    fist_tip = (wrist[0] + cf * 7.5, wrist[1] + sf * 7.5)

    # Smooth quadratic wind-stream wisps trailing cleanly behind shoulder/elbow
    for y in range(12, 72):
        for x in range(2, W - 2):
            d_up, t_up = dist_seg(x, y, shoulder[0], shoulder[1], elbow[0], elbow[1])
            d_lo, t_lo = dist_seg(x, y, elbow[0], elbow[1], wrist[0], wrist[1])
            d_ft, t_ft = dist_seg(x, y, wrist[0] + cf * 2.0, wrist[1] + sf * 2.0, fist_tip[0], fist_tip[1])

            # Anatomical taper radii:
            # Upper arm: deltoid cap flares cleanly (~6.2) -> bicep (~5.0) -> bent elbow joint (~4.1)
            r_up = 5.8 - 1.7 * t_up + 1.1 * math.sin(t_up * math.pi)
            # Forearm: strong proximal forearm belly (~4.4) narrowing cleanly into slim wrist (~2.7)
            r_lo = 4.3 - 1.6 * t_lo + 0.5 * math.sin(t_lo * math.pi)
            # Compact natural clenched fist (~4.2px half-height -> ~9px fist!)
            r_ft = 4.0 + 0.4 * math.sin(t_ft * math.pi) if t_ft < 0.85 else 3.2

            val_up = r_up - d_up
            val_lo = r_lo - d_lo
            val_ft = r_ft - d_ft
            depth = max(val_up, val_lo, val_ft)
            if depth < 0.0:
                continue

            # Determine along-arm progress u_arm in [0..1] from shoulder root -> knuckles
            if depth == val_up:
                u_arm = 0.40 * t_up
                # Signed side across bicep segment (for upper-ridge catchlight)
                ux, uy = elbow[0] - shoulder[0], elbow[1] - shoulder[1]
                ul = max(1e-3, math.hypot(ux, uy))
                cross_side = ((x - shoulder[0]) * (-uy) + (y - shoulder[1]) * ux) / ul
            elif depth == val_lo:
                u_arm = 0.40 + 0.44 * t_lo
                ux, uy = wrist[0] - elbow[0], wrist[1] - elbow[1]
                ul = max(1e-3, math.hypot(ux, uy))
                cross_side = ((x - elbow[0]) * (-uy) + (y - elbow[1]) * ux) / ul
            else:
                u_arm = 0.84 + 0.16 * t_ft
                cross_side = ((x - wrist[0]) * (-sf) + (y - wrist[1]) * cf)

            # Shoulder root ethereal fadeout so arm manifests smoothly out of qi mist
            sh_fade = max(0.0, min(1.0, (u_arm - 0.02) / 0.24))
            # Wind ripple filaments streaming lengthwise down the arm silhouette
            flow = 0.5 + 0.5 * math.sin(u_arm * 7.5 - frame_idx * 1.35 + cross_side * 0.22)
            bayer_v = BAYER[y & 3][x & 3]

            # Translucent outer silhouette boundary (delicate thin outline, zero heavy black blocks)
            is_rim = depth < 1.15
            if is_rim:
                if u_arm < 0.16 or (u_arm < 0.35 and bayer_v > u_arm * 2.5):
                    continue
                alpha = int(round(195 * sh_fade * materialize))
                if alpha < 36:
                    continue
                # Front knuckles & upper ridge rim catch bright warm white-gold; undersides use soft umber rim
                if u_arm > 0.84 and (x - fist_tip[0]) * cf + (y - fist_tip[1]) * sf > -2.0:
                    px[x, y] = (242, 206, 126, alpha)
                else:
                    px[x, y] = (118, 78, 34, alpha)
            else:
                # Ethereal semi-transparent wind-qi body!
                # Fist front & top wind core are brighter/more opaque; inner upper-arm swirls are wispy translucent
                core_boost = 0.42 if u_arm > 0.84 else (0.20 * flow)
                base_a = 0.38 + 0.44 * sh_fade + core_boost
                # Hollow out mid-bicep center gently for translucent air-current look
                if 0.15 < u_arm < 0.78 and depth > 1.8 and flow < 0.48:
                    base_a *= 0.62
                if sh_fade < 0.85 and (sh_fade * 0.95 + 0.15 * flow) < bayer_v * 0.72:
                    continue
                alpha = max(45, min(245, int(round(255 * base_a * materialize))))

                # Crisp small crease line marking wrist & finger fold on compact fist
                if 0.82 < u_arm < 0.86 and depth > 1.4:
                    px[x, y] = (156, 102, 42, alpha)
                elif u_arm > 0.88 and abs(cross_side) < 2.2 and (t_ft > 0.52):
                    # Subtly etched knuckle ridge
                    px[x, y] = (255, 250, 232, min(250, alpha + 20))
                elif cross_side < -1.0 or (depth > 1.5 and flow > 0.68):
                    # Bright flowing cream-white wind core highlight
                    px[x, y] = (255, 248, 224, alpha)
                elif depth < 2.4 or flow > 0.35:
                    # Translucent golden wind qi
                    px[x, y] = (248, 204, 108, alpha)
                else:
                    # Soft amber-mist shadow
                    px[x, y] = (212, 146, 62, alpha)

    # Detached airy qi-wind ribbons trailing behind shoulder/elbow & crisp punch crescent
    if shock_mode >= 1:
        # Swirling horizontal wind threads streaming past shoulder -> forearm
        for off_y, x0, ln, alp in ((-5, shoulder[0] - 4, 24, 150), (0, shoulder[0] - 6, 30, 185), (5, elbow[0] - 8, 22, 145)):
            for k in range(ln):
                u = k / max(1, ln)
                ix = int(round(x0 + k))
                iy = int(round(shoulder[1] + off_y + math.sin(u * 4.5 + frame_idx) * 1.4))
                if 2 <= ix < W - 2 and 12 <= iy <= 72 and px[ix, iy][3] == 0:
                    if u < 0.72 or k % 2 == 0:
                        px[ix, iy] = (255, 242, 198, int(alp * (1.0 - 0.55 * u)))

        # Crisp compact punch shock-crescent right ahead of knuckles
        cx, cy = fist_tip[0] - 6.0, fist_tip[1]
        for rad, thick, span_d, alp_m in ((11.5, 3.2, 105, 245),) if shock_mode == 1 else ((12.5, 3.6, 112, 250), (16.5, 2.2, 88, 195)):
            half_r = math.radians(span_d * 0.5)
            for y in range(12, 72):
                for x in range(max(2, int(cx - rad - 3)), min(W - 2, int(cx + rad + 4))):
                    dx, dy = x - cx, y - cy
                    ang = math.atan2(dy, dx) - ang_f
                    ang = (ang + math.pi) % (2.0 * math.pi) - math.pi
                    if abs(ang) > half_r:
                        continue
                    v = 1.0 - abs(ang) / max(0.05, half_r)
                    lw = thick * (0.35 + 0.65 * math.sin(v * math.pi * 0.5))
                    diff = rad - math.hypot(dx, dy)
                    if -0.6 <= diff <= lw + 0.6:
                        if diff < 0.4 or diff > lw - 0.1:
                            col = (140, 92, 38, int(alp_m * 0.8))
                        elif diff < lw * 0.45:
                            col = (255, 252, 238, alp_m)
                        else:
                            col = (248, 206, 112, int(alp_m * 0.9))
                        if px[x, y][3] == 0 or col[3] > px[x, y][3]:
                            px[x, y] = col

        if shock_mode == 2:
            draw_glint_rgba(im, W, H, fist_tip[0] + 1, fist_tip[1], 7, 5, (255, 255, 244, 255), (250, 212, 128, 220))

    return enforce_border(im, W, H)


def build_arm_sequence(side: str) -> list[Image.Image]:
    if side == "left":
        # Upper-chest jab: coils back low-elbow -> snaps crisp straight-ahead punch -> soft recoil
        poses = [
            ((14, 30), (20, 45), (37, 36), -12, 0, 0.55),  # F00 materialize coil
            ((14, 30), (21, 46), (39, 36), -10, 0, 0.85),  # F01 gather qi
            ((13, 29), (19, 47), (36, 37), -14, 0, 0.95),  # F02 peak pullback + glint
            ((18, 32), (39, 36), (62, 35), 2,   1, 1.00),  # F03 rapid arm snap extend + shockwave
            ((19, 32), (42, 35), (66, 35), 0,   2, 1.00),  # F04 peak impact twin crescents
            ((18, 33), (39, 37), (60, 36), 3,   1, 0.92),  # F05 recoil follow-through
            ((17, 33), (35, 39), (54, 36), 2,   0, 0.84),  # F06 settle
            ((16, 34), (32, 40), (49, 37), 0,   0, 0.72),  # F07 hold fade
            ((16, 34), (32, 40), (49, 37), 0,   0, 0.65),  # F08 bayer fade
            ((16, 33), (32, 39), (49, 36), 0,   0, 0.55),  # F09 bayer fade
            ((16, 32), (32, 38), (49, 35), 0,   0, 0.45),  # F10 bayer fade
            ((16, 31), (32, 37), (49, 34), 0,   0, 0.35),  # F11 vanish -> empty
        ]
    else:
        # Lower-hip cross punch: coils back-low -> drives forward-up -> cross trajectory
        poses = [
            ((12, 48), (24, 59), (40, 47), -18, 0, 0.55),  # F00 materialize coil
            ((12, 48), (25, 60), (42, 46), -16, 0, 0.85),  # F01 gather qi
            ((11, 49), (23, 61), (39, 48), -20, 0, 0.95),  # F02 peak pullback
            ((17, 46), (38, 43), (62, 37), -8,  1, 1.00),  # F03 surge right cross upward
            ((18, 46), (41, 42), (66, 36), -6,  2, 1.00),  # F04 peak impact twin crescents
            ((17, 46), (38, 44), (60, 38), -5,  1, 0.92),  # F05 recoil
            ((16, 46), (35, 46), (54, 40), -4,  0, 0.84),  # F06 settle
            ((15, 46), (32, 47), (50, 41), -4,  0, 0.72),  # F07 hold
            ((15, 46), (32, 47), (50, 41), -4,  0, 0.65),  # F08 fade
            ((15, 45), (32, 46), (50, 40), -4,  0, 0.55),  # F09 fade
            ((15, 44), (32, 45), (50, 39), -4,  0, 0.45),  # F10 fade
            ((15, 43), (32, 44), (50, 38), -4,  0, 0.35),  # F11 vanish
        ]

    frames = []
    for i, (sh, el, wr, fdeg, smode, mat) in enumerate(poses):
        fr = render_wind_arm_frame(sh, el, wr, fdeg, i, smode, mat)
        if i == 0:
            fr = bayer_erode_alpha(fr, 88, 88, 0.45, 0, PAL_JADE_STAR[4])
        elif i == 2:
            draw_glint_rgba(fr, 88, 88, wr[0] + 6, wr[1] - 2, 5, 4, (255, 255, 240, 255), (252, 214, 128, 220))
        elif i >= 8:
            fr = bayer_erode_alpha(fr, 88, 88, (i - 7) * 0.26, (i - 7) * 2, (252, 222, 144))
        frames.append(enforce_border(fr, 88, 88))
    return frames


# ==============================================================================
# B. HORIZONTAL GREEN BAMBOO FLUTE (ĐỊCH TỬ — BLUNT ENDS, NODES, 6 HOLES, TAIL TASSEL)
# ==============================================================================
def render_bamboo_flute_frame(i: int) -> Image.Image:
    W, H = 96, 88
    cx_f, cy_f = 35.0, 41.0
    ang_deg = -4.5 + math.sin((i / 11.0) * math.pi) * 2.5
    ang = math.radians(ang_deg)
    ca, sa = math.cos(ang), math.sin(ang)  # axis along tube (-X left tail -> +X right open mouth)
    nx, ny = -sa, ca                        # +N = down in screen coords

    tube_half_len = 23.0  # 46px long tube!
    tube_half_thick = 3.8 # ~7.6px thick cylindrical bamboo!
    node_xs = (-16.0, -3.0, 14.0)
    hole_xs = (-1.0, 2.8, 6.6, 10.4, 16.5, 20.0) # 6 finger holes!

    base = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    bpx = base.load()

    for y in range(14, 70):
        for x in range(4, W - 4):
            rx, ry = x - cx_f, y - cy_f
            u = rx * ca + ry * sa       # along-tube [-23..+23]
            v = rx * nx + ry * ny       # cross-tube [-4..+4]
            if abs(u) > tube_half_len + 1.0 or abs(v) > tube_half_thick + 1.1:
                continue

            # Subtle raised node ridge at node_xs!
            near_node = min(abs(u - nx_pos) for nx_pos in node_xs)
            local_thick = tube_half_thick + (0.65 if near_node < 1.1 else 0.0)

            # Blunt square cylindrical ends (slight rounded chamfer 0.4px at exact corner)
            if abs(u) <= tube_half_len and abs(v) <= local_thick:
                # 1px crisp dark forest outline around outer tube edges and blunt flat ends
                if abs(v) > local_thick - 1.05 or u < -tube_half_len + 1.05:
                    bpx[x, y] = PAL_BAMBOO[0]
                    continue
                # Hollow dark circular bore opening at rightmost open mouth end!
                if u > tube_half_len - 1.6 and abs(v) < 2.2:
                    bpx[x, y] = PAL_BAMBOO[0]
                    continue
                if u > tube_half_len - 1.0:
                    bpx[x, y] = PAL_BAMBOO[1]
                    continue

                # 6 dark finger holes along upper-front cylinder centerline
                in_hole = any(math.hypot(u - hx, v + 0.3) <= 1.05 for hx in hole_xs)
                if in_hole:
                    bpx[x, y] = PAL_BAMBOO[0]
                    continue

                # Vertical bamboo node groove & pale highlight step
                if near_node < 0.75:
                    bpx[x, y] = PAL_BAMBOO[0]
                    continue
                if 0.75 <= near_node < 1.65 and v < 1.2:
                    bpx[x, y] = PAL_BAMBOO[4]
                    continue

                # Cylindrical green bamboo cross-section shading (-V top highlight -> +V dark underside)
                if v < -1.4:
                    bpx[x, y] = PAL_BAMBOO[4]
                elif v < -0.2:
                    bpx[x, y] = PAL_BAMBOO[3]
                elif v < 1.3:
                    bpx[x, y] = PAL_BAMBOO[2]
                else:
                    bpx[x, y] = PAL_BAMBOO[1]

    # Small crimson knot ring + swaying crimson tassel tied ONLY at the far-left tail end (`u = -19`)
    tail_x = int(round(cx_f + ca * (-19.0)))
    tail_y = int(round(cy_f + sa * (-19.0)))
    for dy_k in (-3, -2, -1, 0, 1, 2, 3):
        if abs(dy_k) <= 3 and 14 <= tail_y + dy_k <= 70:
            bpx[tail_x, tail_y + dy_k] = (206, 48, 72, 255) if abs(dy_k) <= 2 else PAL_BAMBOO[0]

    phase = i / 11.0
    sway = math.sin(phase * 2.0 * math.pi) * 2.2
    tassel_len = 10
    TASSEL_DK, TASSEL_LT = (118, 22, 38, 255), (232, 68, 92, 255)
    for ty_i in range(1, tassel_len + 1):
        frac = ty_i / tassel_len
        tx_i = int(round(tail_x + sway * (frac ** 1.25)))
        ty_px = int(round(tail_y + 3 + ty_i))
        w_str = 1 if ty_i < 7 else 2
        for dx in range(-w_str + 1, w_str):
            px_x = tx_i + dx
            if 4 <= px_x < W - 4 and 14 <= ty_px <= 70:
                col = TASSEL_LT if (dx == 0 and ty_i % 2 == 1) else TASSEL_DK
                bpx[px_x, ty_px] = col
                if bpx[px_x - 1, ty_px][3] == 0:
                    bpx[px_x - 1, ty_px] = PAL_BAMBOO[0]
                if bpx[px_x + 1, ty_px][3] == 0:
                    bpx[px_x + 1, ty_px] = PAL_BAMBOO[0]
                if ty_i == tassel_len and ty_px + 1 <= 70 and bpx[px_x, ty_px + 1][3] == 0:
                    bpx[px_x, ty_px + 1] = PAL_BAMBOO[0]

    mouth_x = cx_f + ca * tube_half_len
    mouth_y = cy_f + sa * tube_half_len

    c = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cpx = c.load()

    if i == 0:
        c = bayer_erode_alpha(base, W, H, 0.50, 0, PAL_BAMBOO[4])
    elif i == 1:
        c.alpha_composite(base)
        draw_glint_rgba(c, W, H, mouth_x - 1, mouth_y, 5, 4, PAL_BAMBOO[6], PAL_BAMBOO[4])
    elif 2 <= i <= 6:
        # Wide arched emerald-white sonic waves sweeping cleanly off the right open end
        wave_t = (i - 2) / 4.0
        for off in (0.0, 0.46):
            u = wave_t - off
            if 0.0 <= u <= 1.0:
                rad = 9.0 + u * 21.0
                thick = max(2.2, 4.8 * (1.0 - 0.52 * u))
                half_r = math.radians(52.0)
                fade = u > 0.55
                for y in range(14, 70):
                    for x in range(int(mouth_x), min(W - 3, int(mouth_x + rad + 4))):
                        dx, dy = x - (mouth_x - 3.0), y - mouth_y
                        ang_w = math.atan2(dy, dx)
                        if abs(ang_w) > half_r:
                            continue
                        r = math.hypot(dx, dy)
                        diff = rad - r
                        if 0.0 <= diff <= thick:
                            if fade and BAYER[y & 3][x & 3] > 0.60:
                                continue
                            if diff < 0.8:
                                col = PAL_BAMBOO[0]
                            elif diff < thick * 0.45:
                                col = PAL_BAMBOO[6] if not fade else PAL_BAMBOO[5]
                            elif diff < thick * 0.80:
                                col = PAL_BAMBOO[4]
                            else:
                                col = PAL_BAMBOO[2]
                            cpx[x, y] = col
        c.alpha_composite(base)
        # Small glowing bamboo-qi motes floating past waves
        mx1 = min(W - 5, int(round(mouth_x + 7 + (i - 2) * 4)))
        my1 = max(16, int(round(mouth_y - 9 - (i - 2))))
        mx2 = min(W - 5, int(round(mouth_x + 12 + (i - 2) * 3)))
        my2 = min(68, int(round(mouth_y + 8 + (i - 2))))
        cpx[mx1, my1] = PAL_BAMBOO[6]
        cpx[mx2, my2] = PAL_BAMBOO[4]
    elif i == 7:
        c.alpha_composite(base)
    else:
        # Clean Bayer vanish -> F11 completely invisible!
        prog = (i - 7) * 0.42
        c = bayer_erode_alpha(base, W, H, prog, i - 7, PAL_BAMBOO[4])

    return enforce_border(c, W, H, ymin=12, ymax=72)


# ==============================================================================
# C. FRONT-FACING 5-PETAL SPINNING MAI HOA TIÊU (STEEL 3 & EMERALD JADE 5)
# ==============================================================================
def render_maihua_frame(
    rot_deg: float,
    outer_r: float,
    hole_r: float,
    pal: list,
    show_ring: bool,
    ring_bright: bool,
    scale_mult: float = 1.0,
) -> Image.Image:
    W, H = 88, 88
    cx, cy = 44.0, 42.0
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    px = im.load()

    rot_rad = math.radians(rot_deg)
    r_max = outer_r * scale_mult
    r_hole = hole_r * scale_mult
    r_ring_inner = r_max * 0.34
    petal_step = (2.0 * math.pi) / 5.0

    # First compute exact solid mask of 5-petal throwing star so 1px dark sumi outline is razor-sharp!
    solid = [[False] * W for _ in range(H)]
    facet_color = [[None] * W for _ in range(H)]

    for y in range(14, 70):
        for x in range(14, 74):
            dx, dy = x - cx, y - cy
            r = math.hypot(dx, dy)
            if r < r_hole or r > r_max + 0.5:
                continue
            th = math.atan2(dy, dx) - rot_rad
            # Local angle inside closest petal wedge [-pi/5 .. +pi/5]
            k_petal = round(th / petal_step)
            local = (th - k_petal * petal_step)
            half_w = petal_step * 0.5 # 36 deg = 0.628 rad
            u = abs(local) / half_w   # 0 at sharp petal ridge/tip, 1 at deep valley notch between petals

            # Classic concave-curved Mai Hoa Tiêu petal contour:
            # Center ridge peaks sharply at r_max (`u=0`), pinches gently mid-blade, notches to r_valley (`u=1`)
            r_valley = r_max * 0.46
            # Smooth plum-blossom petal curve: broad shoulder around u=0.35..0.55 then crisp inward notch
            if u < 0.14:
                edge_r = r_max * (1.0 - 0.18 * (u / 0.14))
            else:
                v = (u - 0.14) / 0.86
                edge_r = r_max * 0.82 * ((1.0 - v) ** 0.72) + r_valley * (v ** 0.72)

            if r <= edge_r:
                solid[y][x] = True
                # Inner metallic beveled facets on each petal:
                # Near center ring (`r < r_ring_inner`): bevel boss
                # Left half of petal (`local < 0`) catches bright highlight vs right half shaded
                if r < r_hole + 1.1:
                    facet_color[y][x] = pal[1]
                elif r < r_ring_inner:
                    facet_color[y][x] = pal[3] if local < 0 else pal[2]
                elif abs(local) < 0.08:
                    # Raised central ridge gleam!
                    facet_color[y][x] = pal[5] if r > r_max * 0.6 else pal[4]
                elif local < 0:
                    facet_color[y][x] = pal[4] if r > r_max * 0.52 else pal[3]
                else:
                    facet_color[y][x] = pal[2] if r < r_max * 0.65 else pal[1]

    # Render solid facets + crisp 1px outer/inner dark outline
    ink = pal[0]
    for y in range(13, 71):
        for x in range(13, 75):
            if solid[y][x]:
                # Keep hole rim 1px dark!
                px[x, y] = facet_color[y][x]
            else:
                for ox, oy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx_p, ny_p = x + ox, y + oy
                    if 0 <= nx_p < W and 0 <= ny_p < H and solid[ny_p][nx_p]:
                        px[x, y] = ink
                        break

    # Circular outer slash-blur spinning smear arcs chasing the 5 petal tips!
    if show_ring:
        sm_r = r_max + 1.5
        for p_idx in range(5):
            tip_ang = rot_rad + p_idx * petal_step
            # Trail behind clockwise spinning tip (angles tip_ang - u * 48 deg)
            steps = 22
            for s in range(1, steps + 1):
                u = s / steps
                ta = tip_ang - u * math.radians(46.0)
                col = pal[6] if (ring_bright and u < 0.28) else (pal[5] if u < 0.45 else (pal[4] if u < 0.78 else pal[3]))
                if u > 0.72 and s % 2 == 1:
                    continue
                for dr in (0.0, -1.3) if u < 0.55 else (-0.5,):
                    ix = int(round(cx + (sm_r + dr) * math.cos(ta)))
                    iy = int(round(cy + (sm_r + dr) * math.sin(ta)))
                    if 2 <= ix < W - 2 and 12 <= iy <= 72 and px[ix, iy][3] == 0:
                        px[ix, iy] = col

    return enforce_border(im, W, H, ymin=12, ymax=72)


def build_maihua_sequence(kind: str) -> list[Image.Image]:
    if kind == "steel":
        pal = PAL_STEEL_STAR
        outer_r, hole_r = 18.5, 4.0
        spin_step = 44.0
        extra_sparks = False
    else:
        pal = PAL_JADE_STAR
        outer_r, hole_r = 21.5, 4.2
        spin_step = 52.0
        extra_sparks = True

    scales = [0.86, 0.96, 1.02, 1.04, 1.04, 1.02, 1.00, 0.98, 1.02, 1.06, 1.10, 1.14]
    frames = []
    ang = -18.0
    for i in range(12):
        speed_mult = 0.45 if i <= 1 else (1.15 if i <= 5 else (0.75 if i == 6 else 0.40))
        ang += spin_step * speed_mult
        show_ring = 2 <= i <= 6
        fr = render_maihua_frame(ang, outer_r, hole_r, pal, show_ring, extra_sparks, scales[i])
        if i == 0:
            fr = bayer_erode_alpha(fr, 88, 88, 0.48, 0, pal[4])
        elif i == 2 or i == 4:
            # Gleam highlight at top-right spinning petal tip
            gx = 44.0 + outer_r * math.cos(math.radians(ang))
            gy = 42.0 + outer_r * math.sin(math.radians(ang))
            draw_glint_rgba(fr, 88, 88, gx, gy, 5, 4, pal[6], pal[4])
            if extra_sparks:
                gx2 = 44.0 + outer_r * math.cos(math.radians(ang + 144.0))
                gy2 = 42.0 + outer_r * math.sin(math.radians(ang + 144.0))
                draw_glint_rgba(fr, 88, 88, gx2, gy2, 4, 3, pal[6], pal[4])
        elif i >= 8:
            fr = bayer_erode_alpha(fr, 88, 88, (i - 7) * 0.36, i - 7, pal[4])
        frames.append(enforce_border(fr, 88, 88, ymin=12, ymax=72))
    return frames


def save_webp_grid(frames: list[Image.Image], W: int, H: int, path: str) -> int:
    cols, rows = 4, 3
    atlas = Image.new("RGBA", (cols * W, rows * H), (0, 0, 0, 0))
    for i, fr in enumerate(frames):
        atlas.alpha_composite(fr, ((i % cols) * W, (i // cols) * H))
    atlas.save(path, format="WEBP", lossless=True, quality=100, method=6)
    return os.path.getsize(path)


def save_contact_sheet(blocks: list[tuple[str, int, int, list[Image.Image]]], title: str, out_name: str):
    Z = 2
    cw = max(w for _, w, _, _ in blocks) * Z
    ch = max(h for _, _, h, _ in blocks) * Z
    hdr_h, sec_h, pad, gap = 18, 22, 10, 6
    grid_w = pad * 2 + 6 * cw + 5 * gap
    block_h = sec_h + 2 * (ch + hdr_h + 4) + pad
    sheet = Image.new("RGB", (grid_w, pad + 24 + len(blocks) * block_h), (16, 20, 26))
    draw = ImageDraw.Draw(sheet)
    draw.text((pad, 8), title, fill=(246, 226, 170))

    y_cur = pad + 24
    for label, W, H, frs in blocks:
        draw.text((pad, y_cur), label, fill=(140, 226, 255))
        y_cur += sec_h
        for r in range(2):
            for c_i in range(6):
                idx = r * 6 + c_i
                x0 = pad + c_i * (cw + gap)
                y0 = y_cur + r * (ch + hdr_h + 4)
                draw.rectangle([x0, y0, x0 + cw - 1, y0 + hdr_h - 1], fill=(24, 28, 36))
                draw.text((x0 + 6, y0 + 2), f"F{idx:02d} ({idx * 62}ms)", fill=(245, 212, 138))
                bg = Image.new("RGBA", (W, H), (36, 40, 48, 255))
                bg.alpha_composite(frs[idx])
                sheet.paste(bg.convert("RGB").resize((cw, ch), Image.Resampling.NEAREST), (x0, y0 + hdr_h))
        y_cur += 2 * (ch + hdr_h + 4) + pad

    out_p = os.path.join(SCRATCH_DIR, out_name)
    sheet.save(out_p)
    shutil.copy2(out_p, os.path.join(ARTIFACT_DIR, out_name))
    print("[CONTACT]", out_p)


def update_manifest(specs: list[tuple[str, str, str, int, int, int]]):
    with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    managed_ids = {s[0] for s in specs}
    preserved = [e for e in manifest["effects"] if e["id"] not in managed_ids]
    added = []
    for fid, name, sheet_file, W, H, byte_sz in specs:
        added.append({
            "id": fid,
            "name": name,
            "category": "combat",
            "sheet": sheet_file,
            "frameWidth": W,
            "frameHeight": H,
            "frameCount": 12,
            "cols": 4,
            "rows": 3,
            "imageWidth": W * 4,
            "imageHeight": H * 3,
            "fps": 16,
            "loop": False,
            "pivot": [W // 2, H // 2],
            "bytes": byte_sz,
            "mitAttribution": "HiepKhachHanh HD2D Pixel + MRRengi/rng-vfx (MIT)",
        })
    manifest["effects"] = preserved + added
    manifest["count"] = len(manifest["effects"])
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")


def main():
    os.makedirs(SCRATCH_DIR, exist_ok=True)

    arm_left = build_arm_sequence("left")
    arm_right = build_arm_sequence("right")
    flute_seq = [render_bamboo_flute_frame(i) for i in range(12)]
    maihua_steel = build_maihua_sequence("steel")
    maihua_jade = build_maihua_sequence("jade")

    b_left = save_webp_grid(arm_left, 88, 88, os.path.join(FX_DIR, "voy_fist_strike.webp"))
    b_right = save_webp_grid(arm_right, 88, 88, os.path.join(FX_DIR, "voy_fist_right.webp"))
    b_flute = save_webp_grid(flute_seq, 96, 88, os.path.join(FX_DIR, "voy_flute_channel.webp"))
    b_steel = save_webp_grid(maihua_steel, 88, 88, os.path.join(FX_DIR, "voy_amkhi_3.webp"))
    b_jade = save_webp_grid(maihua_jade, 88, 88, os.path.join(FX_DIR, "voy_amkhi_5.webp"))

    update_manifest([
        ("combat/voy-fist-strike", "Overhead Vo Y Wind-Qi Left Arm", "voy_fist_strike.webp", 88, 88, b_left),
        ("combat/voy-fist-right", "Overhead Vo Y Wind-Qi Right Arm", "voy_fist_right.webp", 88, 88, b_right),
        ("combat/voy-flute-channel", "Overhead Vo Y Bamboo Flute Pulse", "voy_flute_channel.webp", 96, 88, b_flute),
        ("combat/voy-amkhi-3", "Overhead Vo Y Mai Hoa Tieu Steel", "voy_amkhi_3.webp", 88, 88, b_steel),
        ("combat/voy-amkhi-5", "Overhead Vo Y Mai Hoa Tieu Emerald", "voy_amkhi_5.webp", 88, 88, b_jade),
    ])

    save_contact_sheet(
        [
            ("LEFT JAB WIND-ARM (voy_fist_strike.webp)", 88, 88, arm_left),
            ("RIGHT CROSS WIND-ARM (voy_fist_right.webp)", 88, 88, arm_right),
        ],
        "QUYEN TRANSLUCENT WIND-QI HUMAN ARMS (12F @ 16 FPS)",
        "v3_arms_contact_sheet.png",
    )
    save_contact_sheet(
        [
            ("MAI HOA TIEU STEEL (voy_amkhi_3.webp)", 88, 88, maihua_steel),
            ("MAI HOA TIEU JADE (voy_amkhi_5.webp)", 88, 88, maihua_jade),
            ("BAMBOO FLUTE SONIC PULSE (voy_flute_channel.webp, loop=False)", 96, 88, flute_seq),
        ],
        "MAI HOA TIEU SPINNING + HORIZONTAL BAMBOO FLUTE (12F @ 16 FPS)",
        "v3_maihua_flute_contact_sheet.png",
    )
    print(f"[V3 BESPOKE OK] armL={b_left}B armR={b_right}B flute={b_flute}B steel={b_steel}B jade={b_jade}B")


if __name__ == "__main__":
    main()
