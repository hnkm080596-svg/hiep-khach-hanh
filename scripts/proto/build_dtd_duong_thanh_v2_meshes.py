#!/usr/bin/env python3
"""
Blender 5.2 headless script to sculpt, pack, and proof-render the 5 Duong Thanh V2 18C hero props.
Usage:
  "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup -P scripts/proto/build_dtd_duong_thanh_v2_meshes.py
Optional CLI args after `--`:
  --no-proof   Skip EEVEE proof-sheet render
"""

from __future__ import annotations

import argparse
import math
import pathlib
import sys
from typing import Dict, List, Tuple

import bmesh

SCRIPT_DIR = pathlib.Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from build_dtd_duong_thanh_v2_helpers import (  # noqa: E402
    DEFAULT_STAGE_MESH_DIR,
    DEFAULT_STAGE_ROOT,
    DEFAULT_STAGE_TEX_DIR,
    add_box,
    add_cutout_card,
    add_cylinder,
    add_lathe,
    add_swept_prism,
    create_v2_material,
    export_glb_canonical,
    render_eevee_proof_sheet,
    reset_scene,
    t3,
    uv_px,
)


def _catenary_pts(x0: float, x1: float, y_end: float, sag: float, z: float, steps: int = 8) -> List[Tuple[float, float, float]]:
    pts: List[Tuple[float, float, float]] = []
    for i in range(steps + 1):
        t = i / steps
        x = x0 + (x1 - x0) * t
        y = y_end - sag * 4.0 * t * (1.0 - t)
        pts.append((x, y, z))
    return pts


def build_weapon_rack(tex_dir: pathlib.Path, out_mesh_dir: pathlib.Path) -> Tuple[pathlib.Path, Tuple, Tuple, int]:
    reset_scene()
    m_solid = create_v2_material("Mat_DtdWeaponRackSolid", tex_dir / "dtd_weapon_rack.png", roughness=0.86, metallic=0.06, specular=0.14)
    m_cut = create_v2_material(
        "Mat_DtdWeaponRackCutout", tex_dir / "dtd_weapon_rack_cutout.png",
        alpha_clip=True, double_sided=True, roughness=0.90, specular=0.08,
    )
    bm = bmesh.new()

    uv_stone = uv_px(4, 4, 252, 252)
    uv_steel = uv_px(4, 260, 252, 316)
    uv_bronze = uv_px(4, 324, 252, 380)
    uv_leather = uv_px(4, 388, 252, 444)
    uv_staff = uv_px(4, 452, 252, 508)
    uv_walnut = uv_px(260, 4, 508, 188)
    uv_frieze = uv_px(260, 196, 508, 252)
    uv_brass = uv_px(260, 260, 508, 316)
    uv_panel = uv_px(260, 324, 508, 508)

    # 1. Carved limestone plinth (strictly X[-0.75,+0.75], Y[0..0.14], Z[-0.29,+0.29])
    add_box(bm, 0, (0.0, 0.04, 0.0), (1.50, 0.08, 0.58), uv_stone)
    add_box(bm, 0, (0.0, 0.11, 0.0), (1.42, 0.06, 0.50), uv_stone)
    add_box(bm, 0, (0.0, 0.16, 0.0), (1.04, 0.04, 0.16), uv_stone)
    for sx in (-0.58, 0.58):
        # Walnut foot shoe sits cleanly atop limestone plinth (no Z-fighting cylinder overlap)
        add_box(bm, 0, (sx, 0.19, 0.0), (0.15, 0.10, 0.44), uv_walnut)
        add_box(bm, 0, (sx, 0.19, 0.21), (0.13, 0.075, 0.05), uv_brass)
        add_box(bm, 0, (sx, 0.19, -0.21), (0.13, 0.075, 0.05), uv_brass)

    # 2. Open-top walnut uprights (terminate cleanly at crossbar level w/ scroll-volute finials!)
    for sx in (-0.58, 0.58):
        add_box(bm, 0, (sx, 0.88, 0.0), (0.095, 1.28, 0.095), uv_walnut)
        add_box(bm, 0, (sx, 0.28, 0.0), (0.11, 0.09, 0.11), uv_brass)
        add_box(bm, 0, (sx, 1.49, 0.0), (0.115, 0.09, 0.115), uv_brass)
    for sign in (-1.0, 1.0):
        spine = [(sign * 0.60, 1.50, 0.0), (sign * 0.68, 1.54, 0.0), (sign * 0.725, 1.60, 0.0), (sign * 0.67, 1.64, 0.0)]
        add_swept_prism(bm, 0, spine, [(-0.046, -0.032), (0.046, -0.032), (0.042, 0.032), (-0.042, 0.032)], uv_walnut)
        add_cylinder(bm, 0, (sign * 0.68, 1.615, -0.05), 0.10, 0.030, 0.030, 6, uv_bronze, rot_x_deg=90.0)

    # Lower waist decorative panel & double notched crossbars + central cloud crest atop crossbar 2
    add_box(bm, 0, (0.0, 0.30, 0.0), (1.06, 0.14, 0.065), uv_panel)
    add_box(bm, 0, (0.0, 0.39, 0.0), (1.06, 0.032, 0.075), uv_brass)
    add_box(bm, 0, (0.0, 0.45, 0.05), (1.24, 0.065, 0.085), uv_walnut)
    add_box(bm, 0, (0.0, 1.43, -0.032), (1.28, 0.082, 0.095), uv_walnut, uv_side=uv_frieze)
    for px in (-0.38, -0.19, 0.0, 0.19, 0.38):
        add_box(bm, 0, (px, 1.43, 0.020), (0.044, 0.058, 0.044), uv_bronze)
    # Central cloud crest mounted cleanly behind staff shaft plane (z=-0.065) atop upper crossbar
    add_box(bm, 0, (0.0, 1.515, -0.060), (0.34, 0.075, 0.052), uv_frieze)
    add_box(bm, 0, (0.0, 1.580, -0.060), (0.18, 0.055, 0.045), uv_bronze)

    # Non-overlapping cutout fretwork braces strictly outside weapon slots (|x| >= 0.435)
    for sx in (-0.495, 0.495):
        add_cutout_card(
            bm, 1, ((sx - 0.065, 1.24, -0.015), (sx + 0.065, 1.24, -0.015), (sx + 0.065, 1.385, -0.015), (sx - 0.065, 1.385, -0.015)),
            (6, 6, 122, 122), tex_size=256, flip_u=(sx > 0),
        )
        add_cutout_card(
            bm, 1, ((sx - 0.065, 0.48, 0.0), (sx + 0.065, 0.48, 0.0), (sx + 0.065, 0.62, 0.0), (sx - 0.065, 0.62, 0.0)),
            (6, 6, 122, 122), tex_size=256, flip_u=(sx > 0),
        )

    # 3. Five weapons matching 01_gia_binh_khi: hilt-UP Dao & Kiem, open-top polearms (maxY <= 2.18, maxZ <= 0.30)
    # Slot 1 (x=-0.38): Dao broadsword (curved blade DOWN resting at ~0.46m, guard & leather hilt pointing UP)
    dao_spine = [(-0.425, 0.46, 0.060), (-0.395, 0.72, 0.036), (-0.375, 1.05, 0.004), (-0.38, 1.46, -0.034)]
    add_swept_prism(
        bm, 0, dao_spine,
        [(-0.007, -0.032), (0.007, -0.032), (0.003, 0.042), (-0.003, 0.042)],
        uv_steel, width_scales=[0.38, 1.20, 1.05, 0.90], up_hint=t3(1.0, 0.0, 0.0),
    )
    add_cylinder(bm, 0, (-0.38, 1.47, -0.035), 0.028, 0.056, 0.056, 8, uv_bronze, rot_x_deg=-5.5)
    add_cylinder(bm, 0, (-0.38, 1.50, -0.038), 0.25, 0.018, 0.019, 6, uv_leather, rot_x_deg=-5.5)
    add_cylinder(bm, 0, (-0.38, 1.745, -0.061), 0.032, 0.027, 0.025, 6, uv_bronze, rot_x_deg=-5.5)

    # Slot 2 (x=-0.19): Kiem straight sword (blade DOWN from 1.47->0.42m, guard + grip + jade amulet UP)
    add_box(bm, 0, (-0.19, 0.94, 0.016), (0.056, 1.06, 0.015), uv_steel, rot_x_deg=174.5, taper_x=0.35, taper_z=0.45)
    add_box(bm, 0, (-0.19, 1.48, -0.036), (0.155, 0.032, 0.032), uv_bronze, rot_x_deg=-5.5)
    add_cylinder(bm, 0, (-0.19, 1.50, -0.038), 0.22, 0.016, 0.017, 6, uv_leather, rot_x_deg=-5.5)
    add_cylinder(bm, 0, (-0.19, 1.715, -0.059), 0.028, 0.025, 0.022, 6, uv_bronze, rot_x_deg=-5.5)
    add_cutout_card(
        bm, 1, ((-0.195, 1.44, -0.030), (-0.120, 1.44, -0.030), (-0.120, 1.70, -0.055), (-0.195, 1.70, -0.055)),
        (176, 6, 208, 122), tex_size=256,
    )

    # Slot 3 (x=0.00): Con ironwood staff rising cleanly above upper crossbar (maxY=2.03m)
    add_cylinder(bm, 0, (0.0, 0.20, 0.088), 1.82, 0.022, 0.021, 7, uv_staff, rot_x_deg=-5.5)
    add_cylinder(bm, 0, (0.0, 0.96, 0.015), 0.24, 0.024, 0.024, 7, uv_leather, rot_x_deg=-5.5)
    add_cylinder(bm, 0, (0.0, 0.20, 0.088), 0.07, 0.024, 0.024, 7, uv_brass, rot_x_deg=-5.5)
    add_cylinder(bm, 0, (0.0, 1.95, -0.08), 0.07, 0.024, 0.023, 7, uv_brass, rot_x_deg=-5.5)

    # Slot 4 (x=+0.19): Thuong spear + twin crossed red tassel cards
    add_cylinder(bm, 0, (0.19, 0.20, 0.088), 1.50, 0.021, 0.020, 7, uv_staff, rot_x_deg=-5.5)
    add_cylinder(bm, 0, (0.19, 1.69, -0.055), 0.055, 0.027, 0.024, 6, uv_bronze, rot_x_deg=-5.5)
    add_box(bm, 0, (0.19, 1.92, -0.077), (0.068, 0.36, 0.018), uv_steel, rot_x_deg=-5.5, taper_x=0.12, taper_z=0.35)
    for ang_deg in (-28.0, 28.0):
        dx = 0.062 * math.cos(math.radians(ang_deg))
        dz = 0.062 * math.sin(math.radians(ang_deg))
        add_cutout_card(
            bm, 1,
            ((0.19 - dx, 1.42, -0.030 - dz), (0.19 + dx, 1.42, -0.030 + dz), (0.19 + dx, 1.69, -0.054 + dz), (0.19 - dx, 1.69, -0.054 - dz)),
            (36, 134, 92, 250), tex_size=256,
        )

    # Slot 5 (x=+0.38): Kich crescent halberd
    add_cylinder(bm, 0, (0.38, 0.20, 0.088), 1.56, 0.022, 0.021, 7, uv_staff, rot_x_deg=-5.5)
    add_cylinder(bm, 0, (0.38, 1.75, -0.061), 0.065, 0.029, 0.025, 6, uv_bronze, rot_x_deg=-5.5)
    add_box(bm, 0, (0.38, 1.96, -0.081), (0.058, 0.34, 0.018), uv_steel, rot_x_deg=-5.5, taper_x=0.12, taper_z=0.35)
    add_box(bm, 0, (0.415, 1.78, -0.063), (0.05, 0.045, 0.036), uv_bronze, rot_x_deg=-5.5)
    kich_spine = [(0.42, 1.93, -0.077), (0.48, 1.85, -0.070), (0.495, 1.77, -0.062), (0.46, 1.66, -0.052)]
    add_swept_prism(
        bm, 0, kich_spine,
        [(-0.006, -0.028), (0.006, -0.028), (0.003, 0.032), (-0.003, 0.032)],
        uv_bronze, width_scales=[0.35, 1.0, 1.05, 0.30], up_hint=t3(1.0, 0.0, 0.0),
    )

    out_path = out_mesh_dir / "dtd_weapon_rack.glb"
    bmin, bmax, tris = export_glb_canonical(bm, "dtd_weapon_rack", [m_solid, m_cut], out_path)
    return out_path, bmin, bmax, tris


def build_striking_post(tex_dir: pathlib.Path, out_mesh_dir: pathlib.Path) -> Tuple[pathlib.Path, Tuple, Tuple, int]:
    reset_scene()
    m_solid = create_v2_material("Mat_DtdStrikingPostSolid", tex_dir / "dtd_striking_post.png", roughness=0.88, metallic=0.05, specular=0.12)
    m_cut = create_v2_material(
        "Mat_DtdStrikingPostCutout", tex_dir / "dtd_striking_post_cutout.png",
        alpha_clip=True, double_sided=True, roughness=0.92, specular=0.06,
    )
    bm = bmesh.new()

    uv_stone = uv_px(4, 4, 252, 252)
    uv_bark = uv_px(260, 4, 508, 252)
    uv_oak = uv_px(28, 284, 228, 484)
    uv_rope = uv_px(264, 290, 504, 480)

    # 1. Octagonal carved limestone pedestal (r=0.335m, H=0.22m)
    add_cylinder(bm, 0, (0.0, 0.0, 0.0), 0.11, 0.335, 0.32, 8, uv_stone, uv_cap=uv_stone, spin_deg=22.5, per_face_side_uv=True)
    add_cylinder(bm, 0, (0.0, 0.11, 0.0), 0.11, 0.295, 0.235, 8, uv_stone, uv_cap=uv_stone, spin_deg=22.5, per_face_side_uv=True)

    # 2. Fissured ironwood trunk (r=0.165m, H to 1.78m; segmented at 46 tpm keeps >58% structural tris)
    for bi, (y_b, h_b) in enumerate(((0.21, 0.38), (0.59, 0.38), (0.97, 0.38), (1.35, 0.37))):
        add_cylinder(bm, 0, (0.0, y_b, 0.0), h_b, 0.165 - bi * 0.0008, 0.165 - (bi + 1) * 0.0007, 16, uv_bark, uv_cap=uv_oak, v_center=True, cap_bottom=(bi == 0), cap_top=False)
    add_cylinder(bm, 0, (0.0, 1.72, 0.0), 0.06, 0.162, 0.142, 16, uv_bark, uv_cap=uv_oak, v_center=True, cap_bottom=False, radial_cap=True)

    # 3. Multi-ridge coiled hemp rope wrap (stretch_v=True maps full hemp braid; <40% tris keeps medTpm=46.0)
    rope_prof: List[Tuple[float, float]] = [(0.164, 0.48)]
    coils = 6
    for ci in range(coils):
        y0 = 0.48 + (0.86 / coils) * ci
        y_mid = y0 + 0.5 * (0.86 / coils)
        rope_prof.append((0.184, y0))
        rope_prof.append((0.198, y_mid))
    rope_prof.append((0.184, 1.34))
    rope_prof.append((0.164, 1.34))
    add_lathe(bm, 0, (0.0, 0.0, 0.0), rope_prof, 9, uv_rope, stretch_v=True)

    for sy in (0.56, 1.26):
        for ang_deg in (40.0, 140.0):
            ang = math.radians(ang_deg)
            sx, sz = 0.194 * math.cos(ang), 0.194 * math.sin(ang)
            add_box(bm, 0, (sx, sy, sz), (0.028, 0.028, 0.022), uv_rope, rot_y_deg=-ang_deg)

    # 6 soft drooping short hemp wisps (4.5cm natural droop hugging coils, NOT sideways spikes)
    tuft_specs = [
        (True, 0.68, 175.0, (10, 22, 46, 58)),
        (True, 0.98, 188.0, (10, 86, 44, 122)),
        (True, 1.22, 165.0, (10, 22, 46, 58)),
        (False, 0.62, 12.0, (80, 22, 118, 60)),
        (False, 0.92, -8.0, (80, 86, 118, 122)),
        (False, 1.18, 18.0, (80, 22, 118, 60)),
    ]
    for is_left, ty, tang, urect in tuft_specs:
        rad_a = math.radians(tang)
        nx, nz = math.cos(rad_a), math.sin(rad_a)
        px0, pz0 = 0.184 * nx, 0.184 * nz
        px1, pz1 = (0.184 + 0.048) * nx, (0.184 + 0.048) * nz
        if is_left:
            c = ((px1, ty - 0.046, pz1), (px0, ty - 0.046, pz0), (px0, ty + 0.016, pz0), (px1, ty + 0.016, pz1))
        else:
            c = ((px0, ty - 0.046, pz0), (px1, ty - 0.046, pz1), (px1, ty + 0.016, pz1), (px0, ty + 0.016, pz0))
        add_cutout_card(bm, 1, c, urect, tex_size=128)

    # 4. Two carved stone strength-locks (khoa da) cleanly East/SE (inside X[-0.34,+0.58], Z[-0.34,+0.38])
    locks = [
        (0.47, 0.14, -20.0, 0.17, 0.20, 0.11, 0.075),
        (0.38, 0.30, 28.0, 0.15, 0.17, 0.095, 0.065),
    ]
    for lx, lz, lrot, bw, bh, bd, hh in locks:
        add_box(bm, 0, (lx, bh * 0.5, lz), (bw, bh, bd), uv_stone, rot_y_deg=lrot, taper_x=0.88, taper_z=0.90)
        rad = math.radians(lrot)
        ca, sa = math.cos(rad), math.sin(rad)
        for sign in (-1.0, 1.0):
            dx = sign * (bw * 0.28)
            px = lx + dx * ca
            pz = lz - dx * sa
            add_box(bm, 0, (px, bh + hh * 0.45, pz), (0.032, hh, 0.036), uv_stone, rot_y_deg=lrot)
        add_box(bm, 0, (lx, bh + hh * 0.90, lz), (bw * 0.72, 0.030, 0.030), uv_stone, rot_y_deg=lrot)
        add_box(bm, 0, (lx, bh + hh * 0.90, lz), (bw * 0.40, 0.034, 0.034), uv_rope, rot_y_deg=lrot)

    out_path = out_mesh_dir / "dtd_striking_post.glb"
    bmin, bmax, tris = export_glb_canonical(bm, "dtd_striking_post", [m_solid, m_cut], out_path)
    return out_path, bmin, bmax, tris


def build_noi_cong_dais(tex_dir: pathlib.Path, out_mesh_dir: pathlib.Path) -> Tuple[pathlib.Path, Tuple, Tuple, int]:
    reset_scene()
    m_solid = create_v2_material("Mat_DtdNoiCongDaisSolid", tex_dir / "dtd_noi_cong_dais.png", roughness=0.88, metallic=0.04, specular=0.14)
    bm = bmesh.new()

    uv_stone = uv_px(4, 4, 252, 252)
    uv_frieze = uv_px(260, 14, 508, 62)
    uv_cushion = uv_px(16, 268, 240, 436)
    uv_lotus = uv_px(4, 452, 252, 508)
    uv_bronze = uv_px(260, 260, 444, 508)
    uv_ash = uv_px(452, 260, 508, 316)
    uv_incense = uv_px(452, 324, 508, 508)

    # 1. Two-tier carved octagonal limestone dais w/ Song cloud-scroll relief on BOTH tier rims
    add_cylinder(bm, 0, (0.0, 0.0, 0.0), 0.10, 0.96, 0.94, 8, uv_frieze, uv_cap=uv_stone, spin_deg=22.5, per_face_side_uv=True)
    add_cylinder(bm, 0, (0.0, 0.10, 0.0), 0.10, 0.80, 0.785, 8, uv_frieze, uv_cap=uv_stone, spin_deg=22.5, per_face_side_uv=True)

    # 2. Centered spiral-braided Bo Doan cushion (r=0.34, y=0.20..0.28; stretch_v=True maps lotus frieze!)
    add_cylinder(bm, 0, (0.0, 0.20, 0.0), 0.055, 0.325, 0.34, 16, uv_lotus, uv_cap=uv_cushion, stretch_v=True, radial_cap=True)
    add_cylinder(bm, 0, (0.0, 0.255, 0.0), 0.025, 0.34, 0.295, 16, uv_lotus, uv_cap=uv_cushion, stretch_v=True, radial_cap=True)

    # 3. Patina bronze tripod censer seated cleanly inside Tier 2 at NE (+0.48, 0.20, -0.32), maxY <= 0.56
    cx, cz = 0.48, -0.32
    for fi in range(3):
        ang = math.radians(30.0 + fi * 120.0)
        fx, fz = cx + 0.088 * math.cos(ang), cz + 0.088 * math.sin(ang)
        add_cylinder(bm, 0, (fx, 0.20, fz), 0.075, 0.022, 0.015, 6, uv_bronze, v_center=True)
    censer_prof = [
        (0.055, 0.255),
        (0.118, 0.295),
        (0.125, 0.355),
        (0.092, 0.405),
        (0.115, 0.432),
        (0.112, 0.445),
        (0.086, 0.445),
        (0.082, 0.415),
    ]
    add_lathe(bm, 0, (cx, 0.0, cz), censer_prof, 14, uv_bronze, uv_top=uv_ash, v_center=True, radial_top=True)
    for sign in (-1.0, 1.0):
        h_spine = [(cx + sign * 0.10, 0.35, cz), (cx + sign * 0.145, 0.38, cz), (cx + sign * 0.14, 0.44, cz), (cx + sign * 0.10, 0.43, cz)]
        add_swept_prism(bm, 0, h_spine, [(-0.012, -0.01), (0.012, -0.01), (0.012, 0.01), (-0.012, 0.01)], uv_bronze)
    add_cylinder(bm, 0, (cx - 0.014, 0.415, cz + 0.006), 0.14, 0.0045, 0.004, 5, uv_incense, rot_x_deg=4.0, rot_z_deg=-5.0, v_center=True)
    add_cylinder(bm, 0, (cx + 0.016, 0.415, cz - 0.008), 0.132, 0.0045, 0.004, 5, uv_incense, rot_x_deg=-5.0, rot_z_deg=4.5, v_center=True)

    out_path = out_mesh_dir / "dtd_noi_cong_dais.glb"
    bmin, bmax, tris = export_glb_canonical(bm, "dtd_noi_cong_dais", [m_solid], out_path)
    return out_path, bmin, bmax, tris


def build_doc_sach_desk(tex_dir: pathlib.Path, out_mesh_dir: pathlib.Path) -> Tuple[pathlib.Path, Tuple, Tuple, int]:
    reset_scene()
    m_solid = create_v2_material("Mat_DtdDocSachDeskSolid", tex_dir / "dtd_doc_sach_desk.png", roughness=0.84, metallic=0.04, specular=0.16)
    m_glow = create_v2_material(
        "Mat_DtdDocSachLampGlow", tex_dir / "dtd_doc_sach_desk.png",
        roughness=0.55, metallic=0.0, specular=0.05, emission_strength=1.45,
    )
    bm = bmesh.new()

    uv_rose = uv_px(4, 4, 252, 196)
    uv_apron = uv_px(4, 204, 252, 252)
    uv_scroll = uv_px(262, 6, 506, 250)
    uv_celadon = uv_px(4, 260, 124, 380)
    uv_inkstone = uv_px(132, 260, 252, 380)
    uv_book_b = uv_px(4, 388, 124, 476)
    uv_book_t = uv_px(132, 388, 252, 476)
    uv_pages = uv_px(4, 482, 252, 508)
    uv_flame = uv_px(306, 310, 400, 470)
    uv_bamboo = uv_px(452, 260, 508, 508)

    # 1. Ming upturned rolled-ear (kieu dau) rosewood desk (X[-0.74,+0.74], Y[0, 0.72], Z[-0.31,+0.31])
    add_box(bm, 0, (0.0, 0.657, 0.0), (1.38, 0.046, 0.60), uv_rose)
    for sign in (-1.0, 1.0):
        # Compact beveled cheek + horizontal cylindrical rolled bolster matching 04_thu_an_doc_sach
        add_box(bm, 0, (sign * 0.695, 0.672, 0.0), (0.055, 0.038, 0.596), uv_rose)
        add_cylinder(bm, 0, (sign * 0.708, 0.694, -0.302), 0.604, 0.024, 0.024, 8, uv_rose, rot_x_deg=90.0)
        # Carved overhang spandrel brackets under desktop ears
        for sz in (-0.22, 0.22):
            add_box(bm, 0, (sign * 0.608, 0.598, sz), (0.095, 0.078, 0.034), uv_apron, taper_x=0.65)
    add_box(bm, 0, (0.0, 0.598, 0.22), (1.06, 0.075, 0.036), uv_apron)
    add_box(bm, 0, (0.0, 0.598, -0.22), (1.06, 0.075, 0.036), uv_apron)
    for sx in (-0.55, 0.55):
        add_box(bm, 0, (sx, 0.598, 0.0), (0.04, 0.075, 0.42), uv_apron)
        add_box(bm, 0, (sx, 0.08, 0.0), (0.046, 0.044, 0.44), uv_rose)
        add_box(bm, 0, (sx, 0.50, 0.0), (0.042, 0.036, 0.44), uv_rose)
        for sz in (-0.22, 0.22):
            add_box(bm, 0, (sx, 0.317, sz), (0.064, 0.635, 0.064), uv_rose)
            add_box(bm, 0, (sx, 0.035, sz), (0.076, 0.07, 0.076), uv_rose)
    add_box(bm, 0, (0.0, 0.08, 0.0), (1.10, 0.036, 0.05), uv_rose)

    # 2. Tabletop props (y >= 0.680)
    add_box(bm, 0, (-0.22, 0.684, 0.01), (0.48, 0.008, 0.36), uv_rose, uv_top=uv_scroll, stretch_top=True)
    for rx in (-0.47, 0.03):
        add_cylinder(bm, 0, (rx, 0.696, -0.19), 0.40, 0.017, 0.017, 8, uv_rose, rot_x_deg=90.0)
        add_cylinder(bm, 0, (rx, 0.696, -0.215), 0.45, 0.010, 0.010, 6, uv_rose, rot_x_deg=90.0)
    add_box(bm, 0, (-0.34, 0.696, -0.125), (0.14, 0.016, 0.028), uv_celadon)
    add_box(bm, 0, (-0.10, 0.696, -0.125), (0.14, 0.016, 0.028), uv_celadon)

    add_box(bm, 0, (0.18, 0.692, 0.05), (0.13, 0.024, 0.17), uv_inkstone, stretch_top=True)
    add_cylinder(bm, 0, (0.11, 0.712, 0.10), 0.21, 0.006, 0.005, 6, uv_bamboo, rot_x_deg=79.0, rot_y_deg=-24.0)

    # Celadon oil lamp + 24-tri 3D teardrop flame (stretch_v=True maps warm amber flame core!)
    lx, lz = 0.26, -0.14
    lamp_prof = [(0.052, 0.680), (0.055, 0.692), (0.024, 0.710), (0.020, 0.740), (0.044, 0.758), (0.048, 0.778), (0.034, 0.778), (0.022, 0.768)]
    add_lathe(bm, 0, (lx, 0.0, lz), lamp_prof, 10, uv_celadon, stretch_v=True)
    add_swept_prism(bm, 0, [(lx + 0.042, 0.75, lz), (lx + 0.068, 0.735, lz), (lx + 0.062, 0.705, lz), (lx + 0.024, 0.71, lz)], [(-0.006, -0.005), (0.006, -0.005), (0.006, 0.005), (-0.006, 0.005)], uv_celadon)
    flame_prof = [(0.001, 0.770), (0.017, 0.792), (0.010, 0.830), (0.001, 0.864)]
    add_lathe(bm, 1, (lx, 0.0, lz), flame_prof, 6, uv_flame, stretch_v=True)

    # Two stacked thread-bound wuxia manuals (cloth cover top + ivory paper page edges on sides!)
    add_box(bm, 0, (0.46, 0.696, -0.02), (0.19, 0.032, 0.25), uv_book_b, uv_top=uv_book_b, uv_side=uv_pages, rot_y_deg=5.0, stretch_top=True, stretch_sides=True)
    add_box(bm, 0, (0.46, 0.726, -0.025), (0.175, 0.028, 0.23), uv_book_t, uv_top=uv_book_t, uv_side=uv_pages, rot_y_deg=-9.0, stretch_top=True, stretch_sides=True)

    # 3. Matching carved rosewood bench at NORTH local (0, 0, -0.64), top Y=0.44m, Z[-0.81, -0.47]
    bz = -0.64
    add_box(bm, 0, (0.0, 0.422, bz), (0.78, 0.036, 0.34), uv_rose)
    add_box(bm, 0, (0.0, 0.378, bz + 0.125), (0.64, 0.052, 0.028), uv_apron)
    add_box(bm, 0, (0.0, 0.378, bz - 0.125), (0.64, 0.052, 0.028), uv_apron)
    for sx in (-0.33, 0.33):
        add_box(bm, 0, (sx, 0.10, bz), (0.034, 0.034, 0.26), uv_rose)
        for sz in (bz - 0.125, bz + 0.125):
            add_box(bm, 0, (sx, 0.202, sz), (0.048, 0.404, 0.048), uv_rose)
    add_box(bm, 0, (0.0, 0.10, bz), (0.66, 0.032, 0.038), uv_rose)

    out_path = out_mesh_dir / "dtd_doc_sach_desk.glb"
    bmin, bmax, tris = export_glb_canonical(bm, "dtd_doc_sach_desk", [m_solid, m_glow], out_path)
    return out_path, bmin, bmax, tris


def build_nhan_nhi_frame(tex_dir: pathlib.Path, out_mesh_dir: pathlib.Path) -> Tuple[pathlib.Path, Tuple, Tuple, int]:
    reset_scene()
    m_solid = create_v2_material("Mat_DtdNhanNhiSolid", tex_dir / "dtd_nhan_nhi_frame.png", roughness=0.86, metallic=0.06, specular=0.14)
    m_cut = create_v2_material(
        "Mat_DtdNhanNhiCutout", tex_dir / "dtd_nhan_nhi_cutout.png",
        alpha_clip=True, double_sided=True, roughness=0.90, specular=0.08,
    )
    bm = bmesh.new()

    uv_stone = uv_px(4, 4, 252, 188)
    uv_drum = uv_px(4, 196, 252, 252)
    uv_walnut = uv_px(260, 4, 508, 188)
    uv_lintel = uv_px(260, 196, 508, 252)
    uv_tiles = uv_px(6, 296, 250, 506)
    uv_ridge = uv_px(4, 260, 252, 286)
    uv_bell = uv_px(260, 260, 508, 440)
    uv_cord = uv_px(264, 452, 504, 464)

    # 1. Two-step limestone terrace (Z[-0.24,+0.80], top terrace flat Y=0.14 across Z[-0.16,+0.62])
    add_box(bm, 0, (0.0, 0.035, 0.28), (2.56, 0.07, 1.04), uv_stone)
    add_box(bm, 0, (0.0, 0.105, 0.23), (2.36, 0.07, 0.78), uv_stone)

    # 2. Lotus-drum column bases (stretch_v=True maps lotus carvings) + dark-lacquered walnut columns
    for sx in (-0.90, 0.90):
        drum_prof = [(0.155, 0.14), (0.148, 0.20), (0.125, 0.24), (0.135, 0.28), (0.105, 0.32)]
        add_lathe(bm, 0, (sx, 0.0, 0.0), drum_prof, 8, uv_drum, uv_top=uv_stone, stretch_v=True)
        add_cylinder(bm, 0, (sx, 0.315, 0.0), 1.91, 0.078, 0.070, 8, uv_walnut)

    # 3. Fretwork lintels w/ projecting beam-end tenons, dougong brackets & cutout spandrels
    add_box(bm, 0, (0.0, 2.08, 0.0), (2.14, 0.12, 0.14), uv_lintel)
    add_box(bm, 0, (0.0, 2.24, 0.0), (2.18, 0.12, 0.15), uv_walnut, uv_side=uv_lintel)
    for dx in (-0.90, -0.38, 0.38, 0.90):
        add_box(bm, 0, (dx, 2.32, 0.0), (0.16, 0.045, 0.22), uv_walnut)
        add_box(bm, 0, (dx, 2.36, 0.0), (0.20, 0.04, 0.28), uv_walnut)

    add_cutout_card(
        bm, 1, ((-0.825, 1.75, 0.0), (-0.425, 1.75, 0.0), (-0.425, 2.02, 0.0), (-0.825, 2.02, 0.0)),
        (38, 134, 216, 250), tex_size=256, flip_u=False,
    )
    add_cutout_card(
        bm, 1, ((0.425, 1.75, 0.0), (0.825, 1.75, 0.0), (0.825, 2.02, 0.0), (0.425, 2.02, 0.0)),
        (38, 134, 216, 250), tex_size=256, flip_u=True,
    )

    # 4. Sweeping curved Song roof w/ flying eaves & continuous cylindrical tile grooves (maxY <= 2.74)
    roof_spine: List[Tuple[float, float, float]] = []
    roof_scales: List[float] = []
    xs = [-1.24, -0.82, 0.0, 0.82, 1.24]
    for rx in xs:
        edge_t = max(0.0, (abs(rx) - 0.66) / 0.58)
        lift = 0.115 * (edge_t ** 1.65)
        roof_spine.append((rx, 2.44 + lift, 0.0))
        roof_scales.append(1.0 + 0.06 * edge_t)
    roof_prof = [(-0.295, -0.115), (0.0, 0.125), (0.295, -0.115), (0.295, -0.068), (0.0, 0.165), (-0.295, -0.068)]
    add_swept_prism(bm, 0, roof_spine, roof_prof, uv_tiles, width_scales=roof_scales, continuous_x_uv=True)
    # Stone ridge spine & sculpted two-tier chiwen ridge finials (maxY <= 2.735 <= 2.74)
    add_box(bm, 0, (0.0, 2.615, 0.0), (2.22, 0.058, 0.078), uv_ridge)
    for sign in (-1.0, 1.0):
        add_box(bm, 0, (sign * 1.04, 2.665, 0.0), (0.11, 0.07, 0.088), uv_stone, taper_x=0.72)
        add_box(bm, 0, (sign * 1.06, 2.712, 0.0), (0.065, 0.052, 0.062), uv_stone, taper_x=0.45)

    # 5. Three curved crimson silk cords at y_end = 1.84, 1.54, 1.24m (Row 1 > 1.69m, Rows 2-3 at x=+-0.36..+-0.76)
    sag = 0.048
    for y_end in (1.84, 1.54, 1.24):
        add_swept_prism(
            bm, 0, _catenary_pts(-0.825, 0.825, y_end, sag, 0.0, 4),
            [(-0.008, -0.008), (0.008, -0.008), (0.008, 0.008), (-0.008, 0.008)],
            uv_cord,
        )

    bell_prof = [(0.048, 0.0), (0.035, 0.060), (0.008, 0.102)]

    def _cord_y(y_end: float, bx: float) -> float:
        t = (bx + 0.825) / 1.65
        return y_end - sag * 4.0 * t * (1.0 - t)

    # Row 1 (above hero head 1.69m): 5 bronze wind-chime bells + slim crimson tassel drops
    for bx in (-0.56, -0.28, 0.0, 0.28, 0.56):
        top_y = _cord_y(1.84, bx)
        add_lathe(bm, 0, (bx, top_y - 0.102, 0.0), bell_prof, 6, uv_bell, stretch_v=True)
        add_cylinder(bm, 0, (bx, top_y - 0.145, 0.0), 0.045, 0.008, 0.004, 3, uv_cord, cap_bottom=False, cap_top=False)
    # Row 2 (framing sides around hero / acoustic ripple Y=1.36): jade plaques +-0.68, bronze bells +-0.44
    for bx in (-0.68, 0.68):
        top_y = _cord_y(1.54, bx)
        hw = 0.052
        add_cutout_card(
            bm, 1, ((bx - hw, top_y - 0.26, 0.0), (bx + hw, top_y - 0.26, 0.0), (bx + hw, top_y, 0.0), (bx - hw, top_y, 0.0)),
            (48, 6, 78, 122), tex_size=256,
        )
    for bx in (-0.44, 0.44):
        top_y = _cord_y(1.54, bx)
        add_lathe(bm, 0, (bx, top_y - 0.102, 0.0), bell_prof, 6, uv_bell, stretch_v=True)
        add_cylinder(bm, 0, (bx, top_y - 0.155, 0.0), 0.055, 0.009, 0.004, 3, uv_cord, cap_bottom=False, cap_top=False)
    # Row 3 (framing sides x=+-0.66 crimson mystic knots, x=+-0.42 bells w/ tassels)
    for bx in (-0.66, 0.66):
        top_y = _cord_y(1.24, bx)
        hw = 0.068
        add_cutout_card(
            bm, 1, ((bx - hw, top_y - 0.26, 0.0), (bx + hw, top_y - 0.26, 0.0), (bx + hw, top_y, 0.0), (bx - hw, top_y, 0.0)),
            (168, 6, 216, 122), tex_size=256,
        )
    for bx in (-0.42, 0.42):
        top_y = _cord_y(1.24, bx)
        add_lathe(bm, 0, (bx, top_y - 0.102, 0.0), bell_prof, 6, uv_bell, stretch_v=True)
        add_cylinder(bm, 0, (bx, top_y - 0.155, 0.0), 0.055, 0.009, 0.004, 3, uv_cord, cap_bottom=False, cap_top=False)

    out_path = out_mesh_dir / "dtd_nhan_nhi_frame.glb"
    bmin, bmax, tris = export_glb_canonical(bm, "dtd_nhan_nhi_frame", [m_solid, m_cut], out_path)
    return out_path, bmin, bmax, tris


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else ([] if "bpy" in sys.modules else sys.argv[1:])
    parser = argparse.ArgumentParser(description="Sculpt Du Tien Dao V2 5 hero props in Blender 5.2.")
    parser.add_argument("--tex-dir", type=pathlib.Path, default=DEFAULT_STAGE_TEX_DIR)
    parser.add_argument("--out-mesh-dir", type=pathlib.Path, default=DEFAULT_STAGE_MESH_DIR)
    parser.add_argument("--proof-png", type=pathlib.Path, default=DEFAULT_STAGE_ROOT / "eevee_proof_sheet.png")
    parser.add_argument("--no-proof", action="store_true")
    args = parser.parse_args(argv)

    args.out_mesh_dir.mkdir(parents=True, exist_ok=True)
    builders = [
        ("WeaponRack", build_weapon_rack),
        ("StrikingPost", build_striking_post),
        ("NoiCongDais", build_noi_cong_dais),
        ("DocSachDesk", build_doc_sach_desk),
        ("NhanNhiFrame", build_nhan_nhi_frame),
    ]
    built: List[Tuple[pathlib.Path, str]] = []
    for label, fn in builders:
        path, bmin, bmax, tris = fn(args.tex_dir, args.out_mesh_dir)
        kb = path.stat().st_size / 1024.0
        print(
            f"[v2-sculpt] {path.name:24s} tris={tris:4d} size={kb:5.1f}KB "
            f"min=({bmin[0]:.3f},{bmin[1]:.3f},{bmin[2]:.3f}) max=({bmax[0]:.3f},{bmax[1]:.3f},{bmax[2]:.3f})"
        )
        built.append((path, label))

    if not args.no_proof:
        render_eevee_proof_sheet(built, args.proof_png)
        print(f"[v2-proof] Rendered 2x EEVEE proof sheet -> {args.proof_png}")


if __name__ == "__main__":
    main()
