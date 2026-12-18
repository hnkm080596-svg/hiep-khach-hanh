#!/usr/bin/env python3
"""Extract, 18C-harmonize, pack, audit, and render Co Long (Gu.Long.Fengyun.Lu) 3D props."""

from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


REPO_ROOT = Path(__file__).resolve().parents[2]
KIT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_kits" / "core_song_ming"
MESH_DIR = KIT_DIR / "meshes"
TEX_DIR = KIT_DIR / "textures"
MANIFEST_PATH = KIT_DIR / "kit_manifest.json"
DEFAULT_SHEET_OUT = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch\foothill_colong_contact_sheet.png"
)
DEFAULT_BLENDER = Path(r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe")


def _ensure_unitypy_importable() -> None:
    try:
        import UnityPy  # noqa: F401
        return
    except ImportError:
        pass
    candidates: List[Path] = []
    for env_key in ("UNITYPY_SITE_PACKAGES", "WUXIA_UNITYPY_SITE_PACKAGES"):
        val = os.environ.get(env_key)
        if val:
            candidates.append(Path(val))
    cfg_path = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "config.json"
    if cfg_path.exists():
        try:
            cfg_data = json.loads(cfg_path.read_text(encoding="utf-8"))
            sp = cfg_data.get("unitypy_site_packages")
            if sp:
                candidates.append(Path(sp))
        except Exception:
            pass
    for cand in candidates:
        if cand.exists() and str(cand) not in sys.path:
            sys.path.insert(0, str(cand))
            try:
                import UnityPy  # noqa: F401
                return
            except ImportError:
                continue


def resolve_bundles_dir() -> Path:
    env_bundles = os.environ.get("WUXIA_BUNDLES_DIR")
    if env_bundles:
        return Path(env_bundles)
    env_root = os.environ.get("GULONG_ROOT_DIR")
    if env_root:
        cand = Path(env_root) / "AssetBundles"
        if cand.exists():
            return cand
        return Path(env_root)
    return Path(r"E:\AS555\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\AssetBundles")


def resolve_blender_exe(cli_arg: Optional[str] = None) -> Path:
    if cli_arg:
        return Path(cli_arg)
    env_bl = os.environ.get("BLENDER_EXE")
    if env_bl:
        return Path(env_bl)
    if DEFAULT_BLENDER.exists():
        return DEFAULT_BLENDER
    which_bl = shutil.which("blender")
    if which_bl:
        return Path(which_bl)
    raise FileNotFoundError("Blender executable not found. Pass --blender or set BLENDER_EXE.")


@dataclass(frozen=True)
class AtlasQuad:
    src_tex: str
    quad_idx: int  # 0=TL, 1=TR, 2=BL, 3=BR in bottom-up UV space (0..3)
    white_gutter_fill: Optional[str] = None
    alpha_bleed: bool = False
    color_tint: Tuple[float, float, float] = (1.0, 1.0, 1.0)
    sat_boost: float = 1.08
    shadow_lift: int = 22
    emissive_src: Optional[str] = None
    emissive_tint: Tuple[float, float, float] = (1.0, 0.72, 0.32)
    emissive_threshold: int = 24


# UV sub-rectangles (u0, v0, du, dv) matching quad_idx in bottom-up glTF/Blender UV space:
# TL (quad 0) -> top-left of image (y_img in [0, h/2], so v_uv in [0.5, 1.0])
QUAD_UV_RECTS: Tuple[Tuple[float, float, float, float], ...] = (
    (0.0, 0.5, 0.5, 0.5),
    (0.5, 0.5, 0.5, 0.5),
    (0.0, 0.0, 0.5, 0.5),
    (0.5, 0.0, 0.5, 0.5),
)


@dataclass(frozen=True)
class TextureSpec:
    out_name: str
    src_tex: str
    size: int = 256
    alpha_mode: str = "OPAQUE"  # OPAQUE | MASK
    alpha_cutoff: int = 120
    corner_zero: bool = False
    max_colors: int = 48
    white_gutter_fill: Optional[str] = None  # None | "bleed" | "charcoal"
    color_tint: Tuple[float, float, float] = (1.0, 1.0, 1.0)
    sat_boost: float = 1.08
    shadow_lift: int = 22
    emissive_src: Optional[str] = None
    emissive_from_alpha: bool = False
    emissive_tint: Tuple[float, float, float] = (1.0, 0.72, 0.32)
    emissive_out: Optional[str] = None
    emissive_threshold: int = 24
    solid_fill_rgba: Optional[Tuple[int, int, int, int]] = None
    solid_emissive_rgb: Optional[Tuple[int, int, int]] = None
    quad_pack: Tuple[AtlasQuad, ...] = ()
    alpha_from_luma_white_bg: bool = False
    crop_box_norm: Optional[Tuple[float, float, float, float]] = None
    ember_skirt_clean: bool = False


@dataclass(frozen=True)
class PartRef:
    mesh_name: str
    bundle: str = "any"  # any | scene | eventbox
    pos: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    rot_xyzw: Tuple[float, float, float, float] = (0.0, 0.0, 0.0, 1.0)
    scl: Tuple[float, float, float] = (1.0, 1.0, 1.0)
    mat_overrides: Tuple[str, ...] = ()
    uv_rect: Tuple[float, float, float, float] = (0.0, 0.0, 1.0, 1.0)
    uv_src_crop: Optional[Tuple[float, float, float, float]] = None
    max_tris_filter: Optional[int] = None
    min_tris_filter: Optional[int] = None
    prefab_root: Optional[str] = None
    prefab_child_filter: str = "all"
    rot_euler_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    pos_is_rh: bool = False


@dataclass(frozen=True)
class PropSpec:
    name: str
    category: str  # building | wall_fence | prop_or_flora
    parts: Tuple[PartRef, ...]
    materials: Tuple[str, ...]
    scale: float = 1.0
    rot_euler_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    target_tris: int = 900
    reusable_12maps: bool = True
    double_sided_materials: Tuple[str, ...] = ()


TEXTURE_SPECS: Dict[str, TextureSpec] = {
    "cl_camp_tent.png": TextureSpec(
        out_name="cl_camp_tent.png",
        src_tex="03 Object_military_tribe_01abc_Albedo",
        size=256,
        max_colors=48,
        sat_boost=1.10,
        color_tint=(1.02, 1.00, 0.96),
    ),
    "cl_camp_shed.png": TextureSpec(
        out_name="cl_camp_shed.png",
        src_tex="03 Object_shed_B_Albedo",
        size=256,
        max_colors=44,
        color_tint=(1.03, 1.00, 0.95),
    ),
    "cl_camp_shed_cloth.png": TextureSpec(
        out_name="cl_camp_shed_cloth.png",
        src_tex="03 Object_shed_roof_Albedo",
        size=256,
        alpha_mode="MASK",
        alpha_cutoff=120,
        corner_zero=True,
        max_colors=44,
        sat_boost=1.12,
    ),
    "cl_camp_palisade_a.png": TextureSpec(
        out_name="cl_camp_palisade_a.png",
        src_tex="fence_08a_Albedo",
        size=128,
        max_colors=42,
        color_tint=(1.02, 0.99, 0.94),
    ),
    "cl_camp_palisade_b.png": TextureSpec(
        out_name="cl_camp_palisade_b.png",
        src_tex="fence_08b_Albedo",
        size=128,
        max_colors=42,
        color_tint=(1.02, 0.99, 0.94),
    ),
    "cl_logpile.png": TextureSpec(
        out_name="cl_logpile.png",
        src_tex="prop_logpile_01_d",
        size=256,
        max_colors=44,
        color_tint=(1.04, 1.00, 0.94),
    ),
    "cl_camp_cage.png": TextureSpec(
        out_name="cl_camp_cage.png",
        src_tex="Jail_A_01_Albedo",
        size=128,
        max_colors=40,
        shadow_lift=26,
    ),
    "cl_weapon_rack_wood.png": TextureSpec(
        out_name="cl_weapon_rack_wood.png",
        src_tex="03 Object_military_tribe_03abde_Albedo",
        size=128,
        max_colors=40,
        color_tint=(1.04, 1.00, 0.94),
    ),
    "cl_weapon_wp4006.png": TextureSpec(
        out_name="cl_weapon_wp4006.png",
        src_tex="wp4006_Scene_D",
        size=128,
        alpha_mode="MASK",
        alpha_cutoff=110,
        corner_zero=True,
        max_colors=40,
        sat_boost=1.16,
    ),
    "cl_weapon_wp4007.png": TextureSpec(
        out_name="cl_weapon_wp4007.png",
        src_tex="wp4007_Scene_D",
        size=128,
        max_colors=40,
        white_gutter_fill="bleed",
    ),
    "cl_weapon_blades_atlas.png": TextureSpec(
        out_name="cl_weapon_blades_atlas.png",
        src_tex="wp2008_Scene_D",
        size=128,
        max_colors=52,
        quad_pack=(
            AtlasQuad("wp2008_Scene_D", 0, white_gutter_fill="bleed"),
            AtlasQuad("wp4007_Scene_D", 1, white_gutter_fill="bleed"),
            AtlasQuad("03 Object_blacksmith_07b_Albedo", 2, white_gutter_fill="bleed"),
            AtlasQuad("03 Object_military_tribe_03abde_Albedo", 3, color_tint=(1.04, 1.00, 0.94)),
        ),
    ),
    "cl_archery_target.png": TextureSpec(
        out_name="cl_archery_target.png",
        src_tex="03 Object_military_tribe_06_ab_Albedo",
        size=128,
        max_colors=42,
        sat_boost=1.14,
    ),
    "cl_brazier_banner.png": TextureSpec(
        out_name="cl_brazier_banner.png",
        src_tex="03 Object_military_tribe_09_bcd_Albedo",
        size=128,
        alpha_mode="OPAQUE",
        max_colors=44,
        shadow_lift=26,
        sat_boost=1.14,
        color_tint=(1.06, 1.02, 0.96),
    ),
    "cl_camp_banner_flag.png": TextureSpec(
        out_name="cl_camp_banner_flag.png",
        src_tex="gang_flag02",
        size=128,
        alpha_mode="MASK",
        alpha_cutoff=110,
        corner_zero=True,
        max_colors=44,
        sat_boost=1.16,
        color_tint=(1.04, 0.98, 0.94),
        alpha_from_luma_white_bg=True,
        crop_box_norm=(0.396, 0.045, 0.546, 0.990),
    ),
    "cl_barrel.png": TextureSpec(
        out_name="cl_barrel.png",
        src_tex="prop_barrel_01_a",
        size=128,
        max_colors=40,
        color_tint=(1.04, 1.00, 0.94),
    ),
    "cl_camp_clutter_atlas.png": TextureSpec(
        out_name="cl_camp_clutter_atlas.png",
        src_tex="03 Object_box_01_Albedo",
        size=128,
        max_colors=52,
        emissive_out="cl_camp_clutter_emissive.png",
        quad_pack=(
            AtlasQuad("03 Object_box_01_Albedo", 0, shadow_lift=26, color_tint=(1.08, 1.02, 0.94)),
            AtlasQuad("prop_logpile_01_d", 1, color_tint=(1.04, 1.00, 0.94)),
            AtlasQuad("Lampion_02", 2, shadow_lift=28, sat_boost=1.14, color_tint=(1.08, 1.03, 0.96)),
            AtlasQuad(
                "03 Object_carts_04_lamp_D",
                3,
                shadow_lift=26,
                sat_boost=1.18,
                emissive_src="03 Object_carts_04_lamp_mask",
                emissive_tint=(1.0, 0.42, 0.24),
                emissive_threshold=24,
            ),
        ),
    ),
    "cl_sacks.png": TextureSpec(
        out_name="cl_sacks.png",
        src_tex="sacks_dif_spec",
        size=128,
        alpha_mode="OPAQUE",
        max_colors=44,
        shadow_lift=24,
        sat_boost=1.08,
        color_tint=(1.06, 0.98, 0.88),
    ),
    "cl_wine_jars.png": TextureSpec(
        out_name="cl_wine_jars.png",
        src_tex="03 Object_wine_01_Albedo",
        size=128,
        alpha_mode="OPAQUE",
        max_colors=44,
        sat_boost=1.14,
    ),
    "cl_campfire_logs.png": TextureSpec(
        out_name="cl_campfire_logs.png",
        src_tex="EmberPile",
        size=128,
        max_colors=44,
        ember_skirt_clean=True,
        shadow_lift=24,
        sat_boost=1.15,
        emissive_from_alpha=True,
        emissive_tint=(1.0, 0.42, 0.10),
        emissive_out="cl_campfire_logs_emissive.png",
        emissive_threshold=32,
    ),
    "cl_roast_pig.png": TextureSpec(
        out_name="cl_roast_pig.png",
        src_tex="Food_Dif_Spec",
        size=128,
        max_colors=40,
        sat_boost=1.16,
        color_tint=(1.05, 1.00, 0.94),
    ),
    "cl_camp_torch.png": TextureSpec(
        out_name="cl_camp_torch.png",
        src_tex="Wood_elements1",
        size=128,
        max_colors=40,
        color_tint=(1.04, 1.00, 0.94),
        emissive_src="Wood_elements1_glow_mobile",
        emissive_tint=(1.0, 0.56, 0.16),
        emissive_out="cl_camp_torch_emissive.png",
        emissive_threshold=20,
    ),
    "cl_lamp_stand_a.png": TextureSpec(
        out_name="cl_lamp_stand_a.png",
        src_tex="03 Object_lamp_04_Albedo",
        size=128,
        max_colors=42,
        shadow_lift=26,
        color_tint=(1.05, 1.02, 0.96),
    ),
    "cl_lamp_overhang.png": TextureSpec(
        out_name="cl_lamp_overhang.png",
        src_tex="03 Object_lamp_02_Albedo",
        size=128,
        max_colors=42,
        shadow_lift=26,
        color_tint=(1.06, 1.02, 0.96),
        emissive_src="03 Object_lamp_02_E",
        emissive_tint=(1.0, 0.82, 0.52),
        emissive_out="cl_lamp_overhang_emissive.png",
        emissive_threshold=20,
    ),
    "cl_lamp_road_s.png": TextureSpec(
        out_name="cl_lamp_road_s.png",
        src_tex="lamp_S_02_Albedo",
        size=128,
        max_colors=42,
        shadow_lift=24,
    ),
    "cl_lamp_road_s_light.png": TextureSpec(
        out_name="cl_lamp_road_s_light.png",
        src_tex="lamp_S_02_Albedo",
        size=128,
        max_colors=16,
        solid_fill_rgba=(242, 206, 118, 255),
        solid_emissive_rgb=(245, 200, 96),
        emissive_out="cl_lamp_road_s_emissive.png",
    ),
    "cl_relay_horse.png": TextureSpec(
        out_name="cl_relay_horse.png",
        src_tex="Horse_02Color",
        size=256,
        max_colors=48,
        white_gutter_fill="bleed",
        sat_boost=1.10,
    ),
    "cl_relay_tack.png": TextureSpec(
        out_name="cl_relay_tack.png",
        src_tex="SadleTexture",
        size=128,
        max_colors=52,
        quad_pack=(
            AtlasQuad("SadleTexture", 0, sat_boost=1.12),
            AtlasQuad("BridleColor", 1, alpha_bleed=True, shadow_lift=26, color_tint=(1.08, 1.02, 0.96)),
            AtlasQuad("SadleTexture", 2, sat_boost=1.12),
            AtlasQuad("BridleColor", 3, alpha_bleed=True, shadow_lift=26, color_tint=(1.08, 1.02, 0.96)),
        ),
    ),
    "cl_relay_carriage.png": TextureSpec(
        out_name="cl_relay_carriage.png",
        src_tex="03 Object_carts_04_D",
        size=128,
        max_colors=44,
        color_tint=(1.03, 1.00, 0.95),
    ),
    "cl_relay_carriage_box.png": TextureSpec(
        out_name="cl_relay_carriage_box.png",
        src_tex="03 Object_carts_04_box_D",
        size=128,
        max_colors=40,
        color_tint=(1.04, 1.00, 0.95),
    ),
    "cl_loot_cart.png": TextureSpec(
        out_name="cl_loot_cart.png",
        src_tex="03 Object_carts_02_D",
        size=128,
        max_colors=44,
        color_tint=(1.04, 1.00, 0.95),
    ),
    "cl_livestock_wood.png": TextureSpec(
        out_name="cl_livestock_wood.png",
        src_tex="LivestockGoods_A_01_02_Albedo",
        size=128,
        max_colors=40,
        color_tint=(1.03, 1.00, 0.95),
    ),
    "cl_road_signpost.png": TextureSpec(
        out_name="cl_road_signpost.png",
        src_tex="signboard_S_01~09_Albedo",
        size=128,
        max_colors=42,
        color_tint=(1.03, 1.00, 0.96),
    ),
    "cl_road_signpost_banner.png": TextureSpec(
        out_name="cl_road_signpost_banner.png",
        src_tex="signboard_S_01~09_Albedo",
        size=128,
        alpha_mode="MASK",
        alpha_cutoff=80,
        corner_zero=True,
        max_colors=44,
        sat_boost=1.14,
    ),
    "cl_stone_archway.png": TextureSpec(
        out_name="cl_stone_archway.png",
        src_tex="memorialarchway_S_01_Albedo",
        size=256,
        max_colors=46,
        shadow_lift=24,
        color_tint=(1.02, 1.01, 0.98),
    ),
    "cl_stone_bridge_wood.png": TextureSpec(
        out_name="cl_stone_bridge_wood.png",
        src_tex="Bridge_wood_02",
        size=256,
        max_colors=44,
        color_tint=(1.02, 0.98, 0.92),
    ),
    "cl_stone_bridge_rail.png": TextureSpec(
        out_name="cl_stone_bridge_rail.png",
        src_tex="prop_fence_02_a",
        size=256,
        max_colors=44,
        color_tint=(1.02, 1.00, 0.95),
    ),
    "cl_stone_bridge_post.png": TextureSpec(
        out_name="cl_stone_bridge_post.png",
        src_tex="T_Wood_fence_BC",
        size=256,
        max_colors=44,
        color_tint=(0.94, 0.90, 0.84),
    ),
}


PROP_SPECS: Tuple[PropSpec, ...] = (
    PropSpec(
        name="cl_camp_tent_a.glb",
        category="building",
        parts=(PartRef("03 Object_military_tribe_01a", mat_overrides=("cl_camp_tent.png",)),),
        materials=("cl_camp_tent.png",),
        scale=1.0,
        target_tris=720,
    ),
    PropSpec(
        name="cl_camp_tent_b.glb",
        category="building",
        parts=(PartRef("03 Object_military_tribe_01b", mat_overrides=("cl_camp_tent.png",)),),
        materials=("cl_camp_tent.png",),
        scale=1.0,
        target_tris=720,
    ),
    PropSpec(
        name="cl_camp_tent_hq.glb",
        category="building",
        parts=(PartRef("03 Object_military_tribe_01c", mat_overrides=("cl_camp_tent.png",)),),
        materials=("cl_camp_tent.png",),
        scale=1.02,
        target_tris=860,
    ),
    PropSpec(
        name="cl_camp_shed.glb",
        category="building",
        parts=(
            PartRef(
                "03 Object_shed_05",
                bundle="eventbox",
                prefab_root="03 Object_shed_05",
                prefab_child_filter="shed",
            ),
        ),
        materials=("cl_camp_shed.png", "cl_camp_shed_cloth.png"),
        scale=1.0,
        target_tris=600,
        double_sided_materials=("cl_camp_shed_cloth.png",),
    ),
    PropSpec(
        name="cl_camp_palisade_a.glb",
        category="wall_fence",
        parts=(PartRef("fence_08a_LOD1", bundle="scene", mat_overrides=("cl_camp_palisade_a.png",)),),
        materials=("cl_camp_palisade_a.png",),
        scale=1.0,
        target_tris=420,
    ),
    PropSpec(
        name="cl_camp_palisade_b.glb",
        category="wall_fence",
        parts=(PartRef("fence_08b_LOD1", bundle="scene", mat_overrides=("cl_camp_palisade_b.png",)),),
        materials=("cl_camp_palisade_b.png",),
        scale=1.0,
        target_tris=420,
    ),
    PropSpec(
        name="cl_camp_log_barrier.glb",
        category="wall_fence",
        parts=(PartRef("prop_wall_logs_04", mat_overrides=("cl_logpile.png",)),),
        materials=("cl_logpile.png",),
        scale=1.0,
        target_tris=520,
    ),
    PropSpec(
        name="cl_camp_cage.glb",
        category="prop_or_flora",
        parts=(PartRef("Jail_A_01", mat_overrides=("cl_camp_cage.png",)),),
        materials=("cl_camp_cage.png",),
        scale=0.60,
        target_tris=820,
    ),
    PropSpec(
        name="cl_weapon_rack_a.glb",
        category="prop_or_flora",
        parts=(
            PartRef(
                "03 Object_military_tribe_03d",
                bundle="scene",
                prefab_root="03 Object_military_tribe_03d",
                prefab_child_filter="lod_weapons",
            ),
        ),
        materials=(
            "cl_weapon_rack_wood.png",
            "cl_weapon_blades_atlas.png",
            "cl_weapon_wp4006.png",
            "cl_weapon_wp4007.png",
        ),
        scale=1.05,
        target_tris=1964,  # preserve thin 18-tri weapon handles without collapse
        double_sided_materials=(
            "cl_weapon_wp4006.png",
            "cl_weapon_blades_atlas.png",
            "cl_weapon_wp4007.png",
        ),
    ),
    PropSpec(
        name="cl_weapon_rack_b.glb",
        category="prop_or_flora",
        parts=(
            PartRef(
                "03 Object_military_tribe_03e",
                bundle="scene",
                prefab_root="03 Object_military_tribe_03e",
                prefab_child_filter="blacksmith",
            ),
        ),
        materials=("cl_weapon_rack_wood.png", "cl_weapon_blades_atlas.png"),
        scale=1.08,
        target_tris=1250,
        double_sided_materials=("cl_weapon_blades_atlas.png",),
    ),
    PropSpec(
        name="cl_archery_target.glb",
        category="prop_or_flora",
        parts=(
            PartRef(
                "03 Object_military_tribe_06a00",
                bundle="scene",
                prefab_root="03 Object_military_tribe_06a",
                prefab_child_filter="arrows",
            ),
        ),
        materials=("cl_archery_target.png",),
        scale=1.0,
        target_tris=720,  # preserve 60-tri arrows intact
    ),
    PropSpec(
        name="cl_camp_banner.glb",
        category="prop_or_flora",
        parts=(
            PartRef("03 Object_military_tribe_10", bundle="scene", mat_overrides=("cl_brazier_banner.png",)),
            PartRef(
                "03 Object_flag_b2",
                bundle="scene",
                pos=(0.45, 1.76, 0.0),
                pos_is_rh=True,
                scl=(0.76, 0.72, 1.0),
                uv_src_crop=(0.4239, 0.2066, 0.6176, 0.8537),
                mat_overrides=("cl_camp_banner_flag.png",),
            ),
        ),
        materials=("cl_brazier_banner.png", "cl_camp_banner_flag.png"),
        scale=1.32,
        target_tris=520,
        double_sided_materials=("cl_brazier_banner.png", "cl_camp_banner_flag.png"),
    ),
    PropSpec(
        name="cl_barrel.glb",
        category="prop_or_flora",
        parts=(
            PartRef(
                "prop_barrel_01",
                bundle="scene",
                max_tris_filter=2500,
                mat_overrides=("cl_barrel.png",),
            ),
        ),
        materials=("cl_barrel.png",),
        scale=1.0,
        target_tris=380,
    ),
    PropSpec(
        name="cl_crate_cluster.glb",
        category="prop_or_flora",
        parts=(
            PartRef("03 Object_box_01a", pos=(-0.20, 0.0, 0.08), rot_euler_deg=(0.0, 12.0, 0.0), scl=(1.15, 1.15, 1.15), mat_overrides=("cl_camp_clutter_atlas.png",), uv_rect=QUAD_UV_RECTS[0]),
            PartRef("03 Object_box_01b", pos=(0.24, 0.0, -0.10), rot_euler_deg=(0.0, -24.0, 0.0), scl=(1.15, 1.15, 1.15), mat_overrides=("cl_camp_clutter_atlas.png",), uv_rect=QUAD_UV_RECTS[0]),
            PartRef("03 Object_box_01c", pos=(-0.18, 0.21, 0.06), rot_euler_deg=(0.0, 32.0, 0.0), scl=(1.15, 1.15, 1.15), mat_overrides=("cl_camp_clutter_atlas.png",), uv_rect=QUAD_UV_RECTS[0]),
        ),
        materials=("cl_camp_clutter_atlas.png",),
        scale=1.15,
        target_tris=460,
    ),
    PropSpec(
        name="cl_sacks.glb",
        category="prop_or_flora",
        parts=(
            PartRef("Sack_02", pos=(-0.22, 0.20, 0.02), pos_is_rh=True, rot_euler_deg=(0.0, 18.0, 0.0), mat_overrides=("cl_sacks.png",)),
            PartRef("Sack_01", pos=(0.25, 0.10, -0.05), pos_is_rh=True, rot_euler_deg=(0.0, -42.0, 0.0), mat_overrides=("cl_sacks.png",)),
            PartRef("Sack_01", pos=(-0.12, 0.42, 0.01), pos_is_rh=True, rot_euler_deg=(3.0, 26.0, -8.0), mat_overrides=("cl_sacks.png",)),
        ),
        materials=("cl_sacks.png",),
        scale=1.20,
        target_tris=520,
    ),
    PropSpec(
        name="cl_wine_jars.glb",
        category="prop_or_flora",
        parts=(
            PartRef("03 Object_wine_01d", pos=(-0.18, 0.0, 0.04), rot_euler_deg=(0.0, 20.0, 0.0), mat_overrides=("cl_wine_jars.png",)),
            PartRef("03 Object_wine_01a", pos=(0.26, 0.0, -0.12), rot_euler_deg=(0.0, -35.0, 0.0), mat_overrides=("cl_wine_jars.png",)),
            PartRef("03 Object_wine_01b", pos=(0.22, 0.0, 0.22), rot_euler_deg=(0.0, 45.0, 0.0), mat_overrides=("cl_wine_jars.png",)),
        ),
        materials=("cl_wine_jars.png",),
        scale=1.42,
        target_tris=420,
    ),
    PropSpec(
        name="cl_logpile.glb",
        category="prop_or_flora",
        parts=(
            PartRef(
                "prop_logpile_01",
                bundle="eventbox",
                max_tris_filter=800,
                scl=(1.9, 1.9, 1.9),
                mat_overrides=("cl_camp_clutter_atlas.png",),
                uv_rect=QUAD_UV_RECTS[1],
            ),
        ),
        materials=("cl_camp_clutter_atlas.png",),
        scale=1.0,
        target_tris=460,
    ),
    PropSpec(
        name="cl_campfire_logs.glb",
        category="prop_or_flora",
        parts=(
            PartRef("BurnedLogs", pos=(0.0, -0.22, 0.0), pos_is_rh=True, rot_xyzw=(-0.7071068, 0.023, -0.023, 0.7071068), scl=(1.35, 1.35, 1.35), mat_overrides=("cl_campfire_logs.png",)),
            PartRef("Coals", pos=(0.0, 0.06, 0.0), pos_is_rh=True, scl=(1.35, 1.35, 1.35), mat_overrides=("cl_campfire_logs.png",)),
        ),
        materials=("cl_campfire_logs.png",),
        scale=1.15,
        target_tris=584,
    ),
    PropSpec(
        name="cl_roast_pig_fire.glb",
        category="prop_or_flora",
        parts=(
            PartRef("BurnedLogs", pos=(0.0, -0.23, 0.0), pos_is_rh=True, rot_xyzw=(-0.7071068, 0.023, -0.023, 0.7071068), scl=(1.45, 1.45, 1.45), mat_overrides=("cl_campfire_logs.png",)),
            PartRef("Coals", pos=(0.0, 0.06, 0.0), pos_is_rh=True, scl=(1.45, 1.45, 1.45), mat_overrides=("cl_campfire_logs.png",)),
            PartRef("Roast_Pig", pos=(0.0, 0.50, 0.0), pos_is_rh=True, rot_euler_deg=(90.0, 90.0, 0.0), scl=(1.08, 1.08, 1.08), mat_overrides=("cl_roast_pig.png",)),
        ),
        materials=("cl_campfire_logs.png", "cl_roast_pig.png"),
        scale=1.05,
        target_tris=760,
    ),
    PropSpec(
        name="cl_brazier_tall.glb",
        category="prop_or_flora",
        parts=(
            PartRef("03 Object_military_tribe_09b", bundle="scene", mat_overrides=("cl_brazier_banner.png",)),
            PartRef("BurnedLogs", pos=(-0.035, 1.85, -0.016), rot_xyzw=(-0.707, 0.023, -0.023, 0.707), scl=(0.541, 0.541, 0.375), mat_overrides=("cl_campfire_logs.png",)),
            PartRef("Coals", pos=(0.0, 1.97, 0.0), scl=(0.68, 0.68, 0.68), mat_overrides=("cl_campfire_logs.png",)),
        ),
        materials=("cl_brazier_banner.png", "cl_campfire_logs.png"),
        scale=1.0,
        target_tris=820,
        double_sided_materials=("cl_brazier_banner.png",),
    ),
    PropSpec(
        name="cl_brazier_low.glb",
        category="prop_or_flora",
        parts=(
            PartRef("03 Object_military_tribe_09c", bundle="eventbox", mat_overrides=("cl_brazier_banner.png",)),
            PartRef("BurnedLogs", pos=(-0.019, 0.262, -0.006), rot_xyzw=(-0.707, 0.023, -0.023, 0.707), scl=(0.434, 0.434, 0.442), mat_overrides=("cl_campfire_logs.png",)),
            PartRef("Coals", pos=(-0.002, 0.387, 0.008), scl=(0.47, 0.689, 0.47), mat_overrides=("cl_campfire_logs.png",)),
        ),
        materials=("cl_brazier_banner.png", "cl_campfire_logs.png"),
        scale=1.45,
        target_tris=720,
        double_sided_materials=("cl_brazier_banner.png",),
    ),
    PropSpec(
        name="cl_camp_torch.glb",
        category="prop_or_flora",
        parts=(PartRef("Wood_el_torch_single", mat_overrides=("cl_camp_torch.png",)),),
        materials=("cl_camp_torch.png",),
        scale=1.35,
        target_tris=180,
    ),
    PropSpec(
        name="cl_lamp_stand_a.glb",
        category="prop_or_flora",
        parts=(
            PartRef(
                "Object_lamp_04_LOD",
                rot_xyzw=(-0.7071068, 0.0, 0.0, 0.7071068),
                mat_overrides=("cl_lamp_stand_a.png",),
            ),
        ),
        materials=("cl_lamp_stand_a.png",),
        scale=1.0,
        target_tris=680,
    ),
    PropSpec(
        name="cl_lamp_overhang.glb",
        category="prop_or_flora",
        parts=(PartRef("03 Object_lamp_02_LOD1", bundle="scene", mat_overrides=("cl_lamp_overhang.png",)),),
        materials=("cl_lamp_overhang.png",),
        scale=0.80,
        target_tris=570,
    ),
    PropSpec(
        name="cl_lamp_hanging.glb",
        category="prop_or_flora",
        parts=(PartRef("lamp_01", mat_overrides=("cl_camp_clutter_atlas.png",), uv_rect=QUAD_UV_RECTS[3]),),
        materials=("cl_camp_clutter_atlas.png",),
        scale=1.55,
        target_tris=332,
    ),
    PropSpec(
        name="cl_lamp_broken.glb",
        category="prop_or_flora",
        parts=(
            PartRef(
                "LampBreak_01_Lod0",
                bundle="scene",
                rot_xyzw=(0.7071068, 0.0, 0.0, 0.7071068),
                mat_overrides=("cl_camp_clutter_atlas.png",),
                uv_rect=QUAD_UV_RECTS[2],
            ),
        ),
        materials=("cl_camp_clutter_atlas.png",),
        scale=1.35,
        target_tris=316,
    ),
    PropSpec(
        name="cl_lamp_road_s.glb",
        category="prop_or_flora",
        parts=(
            PartRef("lamp_S_02_lod", bundle="scene", mat_overrides=("cl_lamp_road_s.png",)),
            PartRef("lamp_S_02_light", bundle="scene", mat_overrides=("cl_lamp_road_s_light.png",)),
        ),
        materials=("cl_lamp_road_s.png", "cl_lamp_road_s_light.png"),
        scale=1.35,
        target_tris=560,
    ),
    PropSpec(
        name="cl_relay_horse.glb",
        category="prop_or_flora",
        parts=(
            PartRef("Horse_02", bundle="eventbox", mat_overrides=("cl_relay_horse.png",)),
            PartRef("Sadle", bundle="eventbox", mat_overrides=("cl_relay_tack.png",), uv_rect=QUAD_UV_RECTS[0]),
            PartRef("bridle2", bundle="eventbox", mat_overrides=("cl_relay_tack.png",), uv_rect=QUAD_UV_RECTS[1]),
        ),
        materials=("cl_relay_horse.png", "cl_relay_tack.png"),
        scale=1.18,
        target_tris=1550,
    ),
    PropSpec(
        name="cl_relay_carriage.glb",
        category="prop_or_flora",
        parts=(
            PartRef("wooden_cart_03", bundle="scene", pos=(-1.839, 0.969, -0.111), mat_overrides=("cl_relay_carriage.png",)),
            PartRef("wooden_cart_03_box", bundle="scene", pos=(-1.704, 1.629, -0.097), scl=(0.987, 1.0, 1.0), mat_overrides=("cl_relay_carriage_box.png",)),
        ),
        materials=("cl_relay_carriage.png", "cl_relay_carriage_box.png"),
        scale=0.88,
        target_tris=1450,
    ),
    PropSpec(
        name="cl_loot_cart.glb",
        category="prop_or_flora",
        parts=(PartRef("wooden_cart_01", bundle="scene", mat_overrides=("cl_loot_cart.png",)),),
        materials=("cl_loot_cart.png",),
        scale=1.12,
        target_tris=960,
    ),
    PropSpec(
        name="cl_horse_trough.glb",
        category="prop_or_flora",
        parts=(PartRef("LivestockGoods_A_01", bundle="scene", mat_overrides=("cl_livestock_wood.png",)),),
        materials=("cl_livestock_wood.png",),
        scale=1.0,
        target_tris=420,
    ),
    PropSpec(
        name="cl_hitching_post.glb",
        category="prop_or_flora",
        parts=(PartRef("LivestockGoods_A_02", mat_overrides=("cl_livestock_wood.png",)),),
        materials=("cl_livestock_wood.png",),
        scale=1.0,
        target_tris=180,
    ),
    PropSpec(
        name="cl_road_signpost.glb",
        category="prop_or_flora",
        parts=(
            PartRef("signboard_S_02", bundle="eventbox", mat_overrides=("cl_road_signpost.png",)),
            PartRef(
                "signboard_S_05",
                bundle="scene",
                pos=(-0.76, 4.818, 0.0),
                rot_xyzw=(0.0, 1.0, 0.0, 0.0),
                scl=(1.058, 1.058, 1.058),
                mat_overrides=("cl_road_signpost_banner.png",),
            ),
        ),
        materials=("cl_road_signpost.png", "cl_road_signpost_banner.png"),
        scale=0.80,
        target_tris=820,
        double_sided_materials=("cl_road_signpost_banner.png",),
    ),
    PropSpec(
        name="cl_stone_archway.glb",
        category="building",
        parts=(PartRef("memorialarchway_S_02", bundle="scene", mat_overrides=("cl_stone_archway.png",)),),
        materials=("cl_stone_archway.png",),
        scale=1.0,
        target_tris=920,
    ),
    PropSpec(
        name="cl_stone_bridge.glb",
        category="building",
        parts=(
            PartRef(
                "bridge_S_01",
                bundle="scene",
                mat_overrides=("cl_stone_bridge_wood.png", "cl_stone_bridge_rail.png", "cl_stone_bridge_post.png"),
            ),
        ),
        materials=("cl_stone_bridge_wood.png", "cl_stone_bridge_rail.png", "cl_stone_bridge_post.png"),
        scale=1.0,
        target_tris=1650,
    ),
)


# ---------------------------------------------------------------------------
# Quaternion / similarity transform helpers (Unity LH Y-up -> RH Y-up)
# ---------------------------------------------------------------------------

def quat_xyzw_to_mat3(q: Tuple[float, float, float, float]) -> List[List[float]]:
    x, y, z, w = q
    n = math.sqrt(x * x + y * y + z * z + w * w)
    if n > 1e-12:
        x, y, z, w = x / n, y / n, z / n, w / n
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz = x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    return [
        [1.0 - 2.0 * (yy + zz), 2.0 * (xy - wz), 2.0 * (xz + wy)],
        [2.0 * (xy + wz), 1.0 - 2.0 * (xx + zz), 2.0 * (yz - wx)],
        [2.0 * (xz - wy), 2.0 * (yz + wx), 1.0 - 2.0 * (xx + yy)],
    ]


def euler_deg_xyz_to_mat3(rx: float, ry: float, rz: float) -> List[List[float]]:
    cx, sx = math.cos(math.radians(rx)), math.sin(math.radians(rx))
    cy, sy = math.cos(math.radians(ry)), math.sin(math.radians(ry))
    cz, sz = math.cos(math.radians(rz)), math.sin(math.radians(rz))
    return [
        [cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz],
        [cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz],
        [-sy, sx * cy, cx * cy],
    ]


def mat4_mul(a: List[List[float]], b: List[List[float]]) -> List[List[float]]:
    out = [[0.0] * 4 for _ in range(4)]
    for i in range(4):
        for j in range(4):
            out[i][j] = sum(a[i][k] * b[k][j] for k in range(4))
    return out


def unity_trs_to_rh_mat4(
    pos: Tuple[float, float, float],
    rot_xyzw: Tuple[float, float, float, float],
    scl: Tuple[float, float, float],
) -> List[List[float]]:
    rm = quat_xyzw_to_mat3(rot_xyzw)
    m_sign = [-1.0, 1.0, 1.0]
    m4 = [[0.0] * 4 for _ in range(4)]
    for r in range(3):
        for c in range(3):
            m4[r][c] = m_sign[r] * rm[r][c] * m_sign[c] * scl[c]
    m4[0][3] = -pos[0]
    m4[1][3] = pos[1]
    m4[2][3] = pos[2]
    m4[3][3] = 1.0
    return m4


def rh_trs_to_mat4(
    pos: Tuple[float, float, float],
    rot_euler_deg: Tuple[float, float, float],
    scl: Tuple[float, float, float],
) -> List[List[float]]:
    rm = euler_deg_xyz_to_mat3(*rot_euler_deg)
    m4 = [[0.0] * 4 for _ in range(4)]
    for r in range(3):
        for c in range(3):
            m4[r][c] = rm[r][c] * scl[c]
    m4[0][3], m4[1][3], m4[2][3] = pos
    m4[3][3] = 1.0
    return m4


# ---------------------------------------------------------------------------
# Stage 1: UnityPy Extraction -> Scratch Cache
# ---------------------------------------------------------------------------

def _safe_read(pptr: Any) -> Any:
    if pptr is None or getattr(pptr, "path_id", 0) == 0:
        return None
    try:
        return pptr.read()
    except FileNotFoundError:
        return None
    except Exception:
        return None


def _read_tr_prs(tr: Any) -> Tuple[Tuple[float, float, float], Tuple[float, float, float, float], Tuple[float, float, float]]:
    p = (float(tr.m_LocalPosition.x), float(tr.m_LocalPosition.y), float(tr.m_LocalPosition.z))
    r = (float(tr.m_LocalRotation.x), float(tr.m_LocalRotation.y), float(tr.m_LocalRotation.z), float(tr.m_LocalRotation.w))
    s = (float(tr.m_LocalScale.x), float(tr.m_LocalScale.y), float(tr.m_LocalScale.z))
    return p, r, s


def _mesh_tri_count(mesh_obj: Any) -> int:
    return sum(int(sm.indexCount) // 3 for sm in getattr(mesh_obj, "m_SubMeshes", []))


def _export_obj_text(mesh_obj: Any) -> str:
    from UnityPy.export import MeshExporter

    return MeshExporter.export_mesh(mesh_obj, "obj")


def _extract_prefab_children(
    root_go: Any,
    child_filter: str,
    mesh_out_map: Dict[str, str],
    mesh_dir: Path,
) -> Optional[List[Dict[str, Any]]]:
    """Walk prefab Transform hierarchy relative to root_go and emit child mesh transforms."""

    def get_comps(go: Any) -> Tuple[Any, Any, Any]:
        tr = mf = mr = None
        for cp in go.m_Components:
            c = _safe_read(cp)
            tname = type(c).__name__
            if tname == "Transform":
                tr = c
            elif tname == "MeshFilter":
                mf = c
            elif tname in ("MeshRenderer", "SkinnedMeshRenderer"):
                mr = c
        return tr, mf, mr

    results: List[Dict[str, Any]] = []
    ident = [[1.0, 0.0, 0.0, 0.0], [0.0, 1.0, 0.0, 0.0], [0.0, 0.0, 1.0, 0.0], [0.0, 0.0, 0.0, 1.0]]

    def walk(go: Any, parent_mat: List[List[float]], depth: int) -> None:
        tr, mf, mr = get_comps(go)
        if depth == 0:
            world_mat = ident
        elif tr is not None:
            p, r, s = _read_tr_prs(tr)
            world_mat = mat4_mul(parent_mat, unity_trs_to_rh_mat4(p, r, s))
        else:
            world_mat = parent_mat

        go_nm = str(go.m_Name)
        low_nm = go_nm.lower()
        skip_node = (
            "collider" in low_nm
            or "notwalkable" in low_nm
            or "not walkabie" in low_nm
            or "light" in low_nm
            or "flame" in low_nm
            or "effect" in low_nm
            or "magica" in low_nm
            or "bone" in low_nm
        )
        mesh_obj = None
        if mr is not None and hasattr(mr, "m_Mesh"):
            mesh_obj = _safe_read(mr.m_Mesh)
        if mesh_obj is None and mf is not None:
            mesh_obj = _safe_read(mf.m_Mesh)

        if not skip_node and mesh_obj is not None and not str(mesh_obj.m_Name).startswith("Combined Mesh"):
            mn = str(mesh_obj.m_Name)
            include = False
            mat_keys: List[str] = []
            uv_rect: Tuple[float, float, float, float] = (0.0, 0.0, 1.0, 1.0)

            if child_filter == "shed":
                if mn == "03 Object_shed_05":
                    include = True
                    mat_keys = ["cl_camp_shed.png"]
                elif "cloth" in low_nm or mn.lower().startswith("cloth"):
                    include = True
                    mat_keys = ["cl_camp_shed_cloth.png"]
            elif child_filter == "lod_weapons":
                if mn == "03 Object_military_tribe_03d":
                    include = True
                    mat_keys = ["cl_weapon_rack_wood.png"]
                elif "_lod" in mn.lower() or "_lod" in low_nm:
                    include = True
                    if "03d_01" in mn or "03d_02" in mn:
                        mat_keys = ["cl_weapon_blades_atlas.png"]
                        uv_rect = QUAD_UV_RECTS[0]
                    elif "03d_03" in mn:
                        mat_keys = ["cl_weapon_wp4006.png"]
                    elif "03d_04" in mn:
                        # 03d_04_LOD has tiled shaft UVs [-0.06..1.60], keep standalone wp4007
                        mat_keys = ["cl_weapon_wp4007.png"]
                    else:
                        mat_keys = ["cl_weapon_blades_atlas.png"]
                        uv_rect = QUAD_UV_RECTS[1]
            elif child_filter == "blacksmith":
                if mn == "03 Object_military_tribe_03e":
                    include = True
                    mat_keys = ["cl_weapon_rack_wood.png"]
                elif "blacksmith" in mn.lower():
                    include = True
                    mat_keys = ["cl_weapon_blades_atlas.png"]
                    uv_rect = QUAD_UV_RECTS[2]
            elif child_filter == "arrows":
                if mn.startswith("03 Object_military_tribe_06a"):
                    include = True
                    mat_keys = ["cl_archery_target.png"]

            if include:
                key = f"prefab_{child_filter}_{mn}"
                if key not in mesh_out_map:
                    obj_path = mesh_dir / f"{key}.obj"
                    obj_path.write_text(_export_obj_text(mesh_obj), encoding="utf-8")
                    mesh_out_map[key] = obj_path.name
                results.append(
                    {
                        "mesh_key": key,
                        "mesh_name": mn,
                        "mat_keys": mat_keys,
                        "uv_rect": list(uv_rect),
                        "rh_mat4": world_mat,
                    }
                )

        if tr is not None:
            for chp in tr.m_Children:
                chtr = _safe_read(chp)
                if chtr is None:
                    continue
                chgo = _safe_read(chtr.m_GameObject)
                if chgo is not None:
                    walk(chgo, world_mat, depth + 1)

    walk(root_go, ident, 0)
    return results if results else None


def run_stage1_extract(bundles_dir: Path, cache_dir: Path, force: bool = False) -> Dict[str, Any]:
    raw_manifest_path = cache_dir / "raw_manifest.json"
    if raw_manifest_path.exists() and not force:
        return json.loads(raw_manifest_path.read_text(encoding="utf-8"))

    _ensure_unitypy_importable()
    import UnityPy

    raw_tex_dir = cache_dir / "textures"
    raw_mesh_dir = cache_dir / "meshes"
    raw_tex_dir.mkdir(parents=True, exist_ok=True)
    raw_mesh_dir.mkdir(parents=True, exist_ok=True)

    wanted_textures: set[str] = set()
    for ts in TEXTURE_SPECS.values():
        wanted_textures.add(ts.src_tex)
        if ts.emissive_src:
            wanted_textures.add(ts.emissive_src)
        for qp in ts.quad_pack:
            wanted_textures.add(qp.src_tex)
            if qp.emissive_src:
                wanted_textures.add(qp.emissive_src)

    wanted_meshes: set[str] = set()
    wanted_prefabs: set[str] = set()
    for ps in PROP_SPECS:
        for pr in ps.parts:
            if pr.prefab_root:
                wanted_prefabs.add(pr.prefab_root)
            else:
                wanted_meshes.add(pr.mesh_name)

    extracted_textures: Dict[str, str] = {}
    extracted_meshes: Dict[str, Dict[str, Any]] = {}
    extracted_prefabs: Dict[str, List[Dict[str, Any]]] = {}

    for bname in ("eventbox", "scene"):
        bpath = bundles_dir / bname
        if not bpath.exists():
            raise FileNotFoundError(f"Missing AssetBundle: {bpath}")
        print(f"[Stage1] Loading bundle {bname}...")
        env = UnityPy.load(str(bpath))

        for obj in env.objects:
            otype = obj.type.name
            if otype == "Texture2D":
                nm = obj.peek_name()
                if nm in wanted_textures and nm not in extracted_textures:
                    t = _safe_read(obj)
                    if t is not None:
                        img = t.image.convert("RGBA")
                        out_p = raw_tex_dir / f"{nm}.png"
                        img.save(out_p)
                        extracted_textures[nm] = out_p.name
                        print(f"  [tex:{bname}] {nm} {img.size}")

            elif otype == "Mesh":
                nm = obj.peek_name()
                if nm in wanted_meshes:
                    m = _safe_read(obj)
                    if m is None:
                        continue
                    tris = _mesh_tri_count(m)
                    slot_key = f"{bname}::{nm}::{tris}"
                    if nm == "prop_barrel_01" and (bname != "scene" or tris > 2500):
                        continue
                    if nm == "prop_logpile_01" and (bname != "eventbox" or tris > 800):
                        continue
                    if slot_key not in extracted_meshes:
                        obj_name = f"{bname}_{nm}_{tris}.obj"
                        (raw_mesh_dir / obj_name).write_text(_export_obj_text(m), encoding="utf-8")
                        extracted_meshes[slot_key] = {
                            "obj": obj_name,
                            "bundle": bname,
                            "name": nm,
                            "tris": tris,
                            "subs": len(getattr(m, "m_SubMeshes", [])),
                        }
                        print(f"  [mesh:{bname}] {nm} tris={tris} subs={len(getattr(m, 'm_SubMeshes', []))}")

            elif otype == "GameObject":
                nm = obj.peek_name()
                if nm in wanted_prefabs and nm not in extracted_prefabs:
                    go = _safe_read(obj)
                    if go is None:
                        continue
                    cfilter = None
                    if nm == "03 Object_shed_05":
                        cfilter = "shed"
                    elif nm == "03 Object_military_tribe_03d":
                        cfilter = "lod_weapons"
                    elif nm == "03 Object_military_tribe_03e":
                        cfilter = "blacksmith"
                    elif nm == "03 Object_military_tribe_06a":
                        cfilter = "arrows"
                    if cfilter is None:
                        continue
                    prefab_mesh_map: Dict[str, str] = {}
                    parts = _extract_prefab_children(go, cfilter, prefab_mesh_map, raw_mesh_dir)
                    min_parts = 2 if cfilter in ("shed", "arrows") else 4
                    if parts and len(parts) >= min_parts:
                        extracted_prefabs[nm] = parts
                        for mk, fname in prefab_mesh_map.items():
                            extracted_meshes[mk] = {"obj": fname, "bundle": bname, "name": mk, "tris": 0, "subs": 1}
                        print(f"  [prefab:{bname}] {nm} -> {len(parts)} child meshes")

        if "03 Object_military_tribe_06a" not in extracted_prefabs and bname == "scene":
            for obj in env.objects:
                if obj.type.name == "GameObject" and obj.peek_name().startswith("03 Object_military_tribe_06a"):
                    go = _safe_read(obj)
                    if go is None:
                        continue
                    prefab_mesh_map = {}
                    parts = _extract_prefab_children(go, "arrows", prefab_mesh_map, raw_mesh_dir)
                    if parts and len(parts) >= 2:
                        extracted_prefabs["03 Object_military_tribe_06a"] = parts
                        for mk, fname in prefab_mesh_map.items():
                            extracted_meshes[mk] = {"obj": fname, "bundle": bname, "name": mk, "tris": 0, "subs": 1}
                        print(f"  [prefab:{bname}] {go.m_Name} -> {len(parts)} child meshes (archery fallback)")
                        break

    missing_tex = sorted(wanted_textures - set(extracted_textures.keys()))
    if missing_tex:
        raise RuntimeError(f"Missing extracted textures: {missing_tex}")

    manifest = {
        "textures": extracted_textures,
        "meshes": extracted_meshes,
        "prefabs": extracted_prefabs,
    }
    raw_manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


# ---------------------------------------------------------------------------
# Stage 2: 18C Palette Harmonization & Emissive Generation
# ---------------------------------------------------------------------------

def _bleed_rgb_from_mask(rgb: Any, valid_mask: Any, steps: int = 8) -> Any:
    import numpy as np

    out = rgb.copy()
    mask = valid_mask.copy()
    for _ in range(steps):
        if bool(mask.all()):
            break
        inv = ~mask
        acc = np.zeros_like(out, dtype=np.int32)
        cnt = np.zeros(mask.shape, dtype=np.int32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sy = np.roll(out, dy, axis=0)
            sx = np.roll(sy, dx, axis=1)
            my = np.roll(mask, dy, axis=0)
            mx = np.roll(my, dx, axis=1)
            if dy == 1:
                mx[0, :] = False
            elif dy == -1:
                mx[-1, :] = False
            if dx == 1:
                mx[:, 0] = False
            elif dx == -1:
                mx[:, -1] = False
            acc[mx] += sx[mx]
            cnt[mx] += 1
        upd = inv & (cnt > 0)
        if not bool(upd.any()):
            break
        out[upd] = (acc[upd] // cnt[upd, None]).astype(np.uint8)
        mask[upd] = True
    return out


def _harmonize_rgb(rgb: Any, tint: Tuple[float, float, float], sat_boost: float, shadow_lift: int) -> Any:
    import numpy as np

    f = rgb.astype(np.float32)
    luma = f[:, :, 0:1] * 0.299 + f[:, :, 1:2] * 0.587 + f[:, :, 2:3] * 0.114
    f = luma + (f - luma) * sat_boost
    f[:, :, 0] *= tint[0]
    f[:, :, 1] *= tint[1]
    f[:, :, 2] *= tint[2]
    lo = float(shadow_lift)
    f = lo + f * ((238.0 - lo) / 255.0)
    f = np.clip(f, lo, 238.0)
    mag = (f[:, :, 0] > 210) & (f[:, :, 1] < 45) & (f[:, :, 2] > 210)
    if bool(mag.any()):
        f[mag, 1] = np.maximum(f[mag, 1], 68.0)
    return np.clip(f, lo, 238.0).astype(np.uint8)


def _snap_palette_and_upscale(
    rgb: Any,
    alpha: Optional[Any],
    ts: TextureSpec,
) -> Any:
    import numpy as np
    from PIL import Image

    half = ts.size // 2
    im_rgb = Image.fromarray(rgb, "RGB").resize((half, half), Image.Resampling.BOX)
    arr_half = _harmonize_rgb(np.array(im_rgb), ts.color_tint, ts.sat_boost, ts.shadow_lift)
    q_half = (
        Image.fromarray(arr_half, "RGB")
        .quantize(colors=ts.max_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        .convert("RGB")
    )
    up_rgb = q_half.resize((ts.size, ts.size), Image.Resampling.NEAREST)
    out = np.zeros((ts.size, ts.size, 4), dtype=np.uint8)
    out[:, :, :3] = np.array(up_rgb, dtype=np.uint8)

    if ts.alpha_mode == "MASK" and alpha is not None:
        a_half = np.array(Image.fromarray(alpha, "L").resize((half, half), Image.Resampling.BOX))
        a_bin = np.where(a_half >= ts.alpha_cutoff, 255, 0).astype(np.uint8)
        if ts.corner_zero:
            a_bin[0, 0] = 0
        rgb_q_half = _bleed_rgb_from_mask(np.array(q_half, dtype=np.uint8), a_bin == 255, steps=4)
        out[:, :, :3] = np.array(
            Image.fromarray(rgb_q_half, "RGB").resize((ts.size, ts.size), Image.Resampling.NEAREST),
            dtype=np.uint8,
        )
        out[:, :, 3] = np.array(
            Image.fromarray(a_bin, "L").resize((ts.size, ts.size), Image.Resampling.NEAREST),
            dtype=np.uint8,
        )
        if ts.corner_zero:
            out[0:2, 0:2, 3] = 0
    else:
        out[:, :, 3] = 255

    out[:, :, :3] = np.clip(out[:, :, :3], ts.shadow_lift, 240)
    return Image.fromarray(out, "RGBA")


def _build_quad_atlas(ts: TextureSpec, raw_tex_dir: Path) -> None:
    import numpy as np
    from PIL import Image

    half = ts.size // 2  # e.g. 64 on 128px
    q_size = half // 2  # e.g. 32 on 128px, then 2x NEAREST -> 64x64 per quadrant!
    half_canvas = np.zeros((half, half, 3), dtype=np.uint8)
    em_half = np.zeros((half, half, 3), dtype=np.float32) if ts.emissive_out else None

    # quad offsets on half_canvas (PIL top-down: 0=TL, 1=TR, 2=BL, 3=BR)
    offsets = ((0, 0), (q_size, 0), (0, q_size), (q_size, q_size))
    unique_srcs = len({qp.src_tex for qp in ts.quad_pack}) or 1
    per_quad_colors = max(8, min(28, (ts.max_colors - 2) // unique_srcs))

    for qp in ts.quad_pack:
        raw_p = raw_tex_dir / f"{qp.src_tex}.png"
        src = np.array(Image.open(raw_p).convert("RGBA"))
        rgb = src[:, :, :3].copy()
        alpha = src[:, :, 3]
        if qp.alpha_bleed and bool((alpha > 128).any()):
            rgb = _bleed_rgb_from_mask(rgb, alpha > 128, steps=16)
        if qp.white_gutter_fill == "bleed":
            wg = (rgb[:, :, 0] > 240) & (rgb[:, :, 1] > 240) & (rgb[:, :, 2] > 240)
            rgb = _bleed_rgb_from_mask(rgb, ~wg, steps=12)
        im_q = Image.fromarray(rgb, "RGB").resize((q_size, q_size), Image.Resampling.BOX)
        harm_q = _harmonize_rgb(np.array(im_q), qp.color_tint, qp.sat_boost, qp.shadow_lift)
        q_ind = (
            Image.fromarray(harm_q, "RGB")
            .quantize(colors=per_quad_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
            .convert("RGB")
        )
        ox, oy = offsets[qp.quad_idx]
        half_canvas[oy : oy + q_size, ox : ox + q_size] = np.array(q_ind, dtype=np.uint8)

        if em_half is not None and qp.emissive_src:
            em_p = raw_tex_dir / f"{qp.emissive_src}.png"
            em_raw = np.array(Image.open(em_p).convert("RGBA"))
            em_lum = em_raw[:, :, :3].max(axis=2).astype(np.uint8)
            m_q = np.array(Image.fromarray(em_lum, "L").resize((q_size, q_size), Image.Resampling.BOX), dtype=np.float32)
            base_q = np.array(Image.fromarray(em_raw[:, :, :3], "RGB").resize((q_size, q_size), Image.Resampling.BOX), dtype=np.float32)
            norm = np.clip((m_q - float(qp.emissive_threshold)) / max(1.0, 255.0 - float(qp.emissive_threshold)), 0.0, 1.0)
            tint = np.array(qp.emissive_tint, dtype=np.float32)[None, None, :]
            glow = np.maximum(base_q, 140.0 * norm[:, :, None]) * tint * norm[:, :, None]
            glow[norm <= 0.01] = 0.0
            em_half[oy : oy + q_size, ox : ox + q_size] = np.clip(glow, 0.0, 255.0)

    n_unique = len(np.unique(half_canvas.reshape(-1, 3), axis=0))
    if n_unique > ts.max_colors:
        q_atlas = (
            Image.fromarray(half_canvas, "RGB")
            .quantize(colors=ts.max_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
            .convert("RGB")
            .resize((ts.size, ts.size), Image.Resampling.NEAREST)
        )
    else:
        q_atlas = Image.fromarray(half_canvas, "RGB").resize((ts.size, ts.size), Image.Resampling.NEAREST)
    rgba = q_atlas.convert("RGBA")
    arr = np.array(rgba)
    arr[:, :, :3] = np.clip(arr[:, :, :3], 22, 240)
    arr[:, :, 3] = 255
    Image.fromarray(arr, "RGBA").save(TEX_DIR / ts.out_name)

    if em_half is not None and ts.emissive_out:
        em_q = (
            Image.fromarray(em_half.astype(np.uint8), "RGB")
            .quantize(colors=24, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
            .convert("RGB")
            .resize((ts.size, ts.size), Image.Resampling.NEAREST)
        )
        em_rgb = np.array(em_q, dtype=np.uint8)
        up_on = np.array(
            Image.fromarray((em_half.max(axis=2) > 4.0).astype(np.uint8) * 255, "L").resize((ts.size, ts.size), Image.Resampling.NEAREST)
        )
        em_rgb[up_on == 0, :3] = 0
        Image.fromarray(em_rgb, "RGB").save(TEX_DIR / ts.emissive_out)


def run_stage2_textures(cache_dir: Path, only_keys: Optional[set[str]] = None) -> None:
    import numpy as np
    from PIL import Image

    TEX_DIR.mkdir(parents=True, exist_ok=True)
    raw_tex_dir = cache_dir / "textures"

    for key, ts in sorted(TEXTURE_SPECS.items()):
        if only_keys is not None and key not in only_keys:
            continue

        if ts.quad_pack:
            _build_quad_atlas(ts, raw_tex_dir)
            continue

        if ts.solid_fill_rgba is not None:
            arr = np.full((ts.size, ts.size, 4), ts.solid_fill_rgba, dtype=np.uint8)
            arr[::4, ::4, :3] = np.clip(arr[::4, ::4, :3].astype(np.int32) - 8, 24, 244).astype(np.uint8)
            Image.fromarray(arr, "RGBA").save(TEX_DIR / ts.out_name)
            if ts.emissive_out and ts.solid_emissive_rgb:
                em = np.zeros((ts.size, ts.size, 3), dtype=np.uint8)
                em[:, :, :3] = ts.solid_emissive_rgb
                Image.fromarray(em, "RGB").save(TEX_DIR / ts.emissive_out)
            continue

        raw_p = raw_tex_dir / f"{ts.src_tex}.png"
        src_im = Image.open(raw_p).convert("RGBA")
        if ts.crop_box_norm is not None:
            cx0, cy0, cx1, cy1 = ts.crop_box_norm
            sw, sh = src_im.size
            src_im = src_im.crop((int(round(cx0 * sw)), int(round(cy0 * sh)), int(round(cx1 * sw)), int(round(cy1 * sh))))
        src = np.array(src_im)
        rgb = src[:, :, :3].copy()
        alpha = src[:, :, 3].copy()

        if ts.alpha_from_luma_white_bg:
            # Textures like gang_flag02 encode tattered white transparent margin as bright white RGB with alpha=255
            white_bg = (rgb[:, :, 0] > 236) & (rgb[:, :, 1] > 236) & (rgb[:, :, 2] > 236)
            alpha = np.where(white_bg | (alpha < 120), 0, 255).astype(np.uint8)
            rgb = _bleed_rgb_from_mask(rgb, alpha == 255, steps=12)

        if ts.ember_skirt_clean:
            # Darken muddy pale-grey dirt ring (alpha<=12 in bottom-left disc) to charred charcoal soot
            sh_img, sw_img = rgb.shape[:2]
            yy, xx = np.mgrid[0:sh_img, 0:sw_img]
            disc_region = (xx < int(0.70 * sw_img)) & (yy > int(0.28 * sh_img))
            mud_ring = disc_region & (alpha <= 12)
            rgb[mud_ring] = np.clip(rgb[mud_ring].astype(np.float32) * 0.34 + np.array([22.0, 17.0, 15.0]), 22, 96).astype(np.uint8)
            gutter = (alpha <= 12) & (rgb[:, :, 0] > 235) & (rgb[:, :, 1] > 235) & (rgb[:, :, 2] > 235)
            rgb[gutter] = [34, 26, 24]
        elif ts.white_gutter_fill == "charcoal":
            gutter = (alpha <= 12) & (rgb[:, :, 0] > 235) & (rgb[:, :, 1] > 235) & (rgb[:, :, 2] > 235)
            rgb[gutter] = [42, 32, 28]
        elif ts.white_gutter_fill == "bleed":
            white_gutter = (rgb[:, :, 0] > 240) & (rgb[:, :, 1] > 240) & (rgb[:, :, 2] > 240)
            rgb = _bleed_rgb_from_mask(rgb, ~white_gutter, steps=12)

        final_im = _snap_palette_and_upscale(rgb, alpha if ts.alpha_mode == "MASK" else None, ts)
        final_im.save(TEX_DIR / ts.out_name)

        if ts.emissive_out:
            half = ts.size // 2
            if ts.emissive_from_alpha:
                mask_half = np.array(Image.fromarray(alpha, "L").resize((half, half), Image.Resampling.BOX), dtype=np.float32)
                base_col = np.array(
                    Image.fromarray(rgb, "RGB").resize((half, half), Image.Resampling.BOX),
                    dtype=np.float32,
                )
            else:
                em_p = raw_tex_dir / f"{ts.emissive_src}.png"
                em_raw = np.array(Image.open(em_p).convert("RGBA"))
                em_lum = em_raw[:, :, :3].max(axis=2).astype(np.uint8)
                mask_half = np.array(Image.fromarray(em_lum, "L").resize((half, half), Image.Resampling.BOX), dtype=np.float32)
                base_col = np.array(
                    Image.fromarray(em_raw[:, :, :3], "RGB").resize((half, half), Image.Resampling.BOX),
                    dtype=np.float32,
                )

            norm = np.clip((mask_half - float(ts.emissive_threshold)) / max(1.0, 255.0 - float(ts.emissive_threshold)), 0.0, 1.0)
            tint = np.array(ts.emissive_tint, dtype=np.float32)[None, None, :]
            col_mix = np.maximum(base_col, 140.0 * norm[:, :, None])
            glow_rgb = col_mix * tint * norm[:, :, None]
            glow_rgb[norm <= 0.01] = 0.0
            glow_u8 = np.clip(glow_rgb, 0.0, 255.0).astype(np.uint8)
            q_glow = (
                Image.fromarray(glow_u8, "RGB")
                .quantize(colors=24, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
                .convert("RGB")
                .resize((ts.size, ts.size), Image.Resampling.NEAREST)
            )
            em_arr = np.array(q_glow, dtype=np.uint8)
            up_norm = np.array(
                Image.fromarray((norm > 0.01).astype(np.uint8) * 255, "L").resize((ts.size, ts.size), Image.Resampling.NEAREST)
            )
            em_arr[up_norm == 0, :3] = 0
            Image.fromarray(em_arr, "RGB").save(TEX_DIR / ts.emissive_out)

    print(f"[Stage2] Harmonized textures written to {TEX_DIR}")


# ---------------------------------------------------------------------------
# Stage 3: Build Blender Jobs + GLB Externalization + Manifest + Audit
# ---------------------------------------------------------------------------

def _resolve_part_obj(pr: PartRef, raw_manifest: Dict[str, Any]) -> List[Dict[str, Any]]:
    if pr.prefab_root:
        parts = raw_manifest["prefabs"].get(pr.prefab_root)
        if not parts:
            raise KeyError(f"Missing prefab {pr.prefab_root} in raw_manifest")
        out = []
        for p in parts:
            out.append(
                {
                    "obj": p["obj"] if "obj" in p else raw_manifest["meshes"][p["mesh_key"]]["obj"],
                    "mat_keys": p["mat_keys"],
                    "uv_rect": p.get("uv_rect", [0.0, 0.0, 1.0, 1.0]),
                    "rh_mat4": p["rh_mat4"],
                }
            )
        return out

    cands = []
    for mentry in raw_manifest["meshes"].values():
        if mentry["name"] != pr.mesh_name:
            continue
        if pr.bundle != "any" and mentry["bundle"] != pr.bundle:
            continue
        if pr.max_tris_filter is not None and mentry["tris"] > pr.max_tris_filter:
            continue
        if pr.min_tris_filter is not None and mentry["tris"] < pr.min_tris_filter:
            continue
        cands.append(mentry)
    if not cands:
        raise KeyError(f"Missing mesh {pr.mesh_name} (bundle={pr.bundle}) in raw_manifest")
    chosen = cands[0]

    if pr.rot_euler_deg != (0.0, 0.0, 0.0):
        m4 = rh_trs_to_mat4(pr.pos, pr.rot_euler_deg, pr.scl)
    elif pr.rot_xyzw != (0.0, 0.0, 0.0, 1.0):
        u_pos = (-pr.pos[0], pr.pos[1], pr.pos[2]) if pr.pos_is_rh else pr.pos
        m4 = unity_trs_to_rh_mat4(u_pos, pr.rot_xyzw, pr.scl)
    else:
        rh_pos = pr.pos if pr.pos_is_rh else (-pr.pos[0], pr.pos[1], pr.pos[2])
        m4 = rh_trs_to_mat4(rh_pos, (0.0, 0.0, 0.0), pr.scl)

    return [{"obj": chosen["obj"], "mat_keys": list(pr.mat_overrides), "uv_rect": list(pr.uv_rect), "uv_src_crop": list(pr.uv_src_crop) if pr.uv_src_crop else None, "rh_mat4": m4}]


def _externalize_and_compact_glb(
    raw_glb: Path,
    out_glb: Path,
    prop: PropSpec,
) -> None:
    data = raw_glb.read_bytes()
    magic, version, _ = struct.unpack_from("<3I", data, 0)
    if magic != 0x46546C67 or version != 2:
        raise ValueError(f"Bad GLB header: {raw_glb}")

    j_len, j_type = struct.unpack_from("<2I", data, 12)
    assert j_type == 0x4E4F534A
    gltf = json.loads(data[20 : 20 + j_len].decode("utf-8"))

    b_off = 20 + j_len
    b_len, b_type = struct.unpack_from("<2I", data, b_off)
    assert b_type == 0x004E4942
    bin_blob = data[b_off + 8 : b_off + 8 + b_len]

    image_bvs = {img["bufferView"] for img in gltf.get("images", []) if "bufferView" in img}

    old_bvs = gltf.get("bufferViews", [])
    kept_bvs: List[Dict[str, Any]] = []
    bv_remap: Dict[int, int] = {}
    new_bin_parts: List[bytes] = []
    cursor = 0

    for idx, bv in enumerate(old_bvs):
        if idx in image_bvs:
            continue
        start = bv.get("byteOffset", 0)
        length = bv["byteLength"]
        chunk = bin_blob[start : start + length]
        pad = (4 - (len(chunk) % 4)) % 4
        nbv = dict(bv)
        nbv["byteOffset"] = cursor
        nbv["byteLength"] = length
        bv_remap[idx] = len(kept_bvs)
        kept_bvs.append(nbv)
        new_bin_parts.append(chunk + b"\x00" * pad)
        cursor += length + pad

    for acc in gltf.get("accessors", []):
        if "bufferView" in acc:
            acc["bufferView"] = bv_remap[acc["bufferView"]]
        if "sparse" in acc:
            sp = acc["sparse"]
            sp["indices"]["bufferView"] = bv_remap[sp["indices"]["bufferView"]]
            sp["values"]["bufferView"] = bv_remap[sp["values"]["bufferView"]]

    gltf["bufferViews"] = kept_bvs
    new_bin = b"".join(new_bin_parts)
    if not new_bin:
        new_bin = b"\x00\x00\x00\x00"
    gltf["buffers"] = [{"byteLength": len(new_bin)}]

    new_images: List[Dict[str, Any]] = []
    img_idx_by_name: Dict[str, int] = {}

    def get_img_idx(tex_name: str) -> int:
        if tex_name not in img_idx_by_name:
            img_idx_by_name[tex_name] = len(new_images)
            new_images.append({"uri": f"../textures/{tex_name}", "mimeType": "image/png", "name": tex_name})
        return img_idx_by_name[tex_name]

    new_textures: List[Dict[str, Any]] = []
    tex_idx_by_name: Dict[str, int] = {}

    def get_tex_idx(tex_name: str) -> int:
        if tex_name not in tex_idx_by_name:
            tex_idx_by_name[tex_name] = len(new_textures)
            new_textures.append({"sampler": 0, "source": get_img_idx(tex_name)})
        return tex_idx_by_name[tex_name]

    for mat in gltf.get("materials", []):
        mname = str(mat.get("name", ""))
        ts = TEXTURE_SPECS.get(mname)
        if ts is None:
            base_nm = mname.split(".00")[0]
            ts = TEXTURE_SPECS.get(base_nm)
        if ts is None:
            raise KeyError(f"Unmapped material {mname} in {prop.name}")

        pbr = mat.setdefault("pbrMetallicRoughness", {})
        pbr["baseColorTexture"] = {"index": get_tex_idx(ts.out_name)}
        pbr["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]
        pbr["metallicFactor"] = 0.0
        pbr["roughnessFactor"] = 0.88

        if ts.alpha_mode == "MASK":
            mat["alphaMode"] = "MASK"
            mat["alphaCutoff"] = 0.5
        else:
            mat["alphaMode"] = "OPAQUE"
            mat.pop("alphaCutoff", None)

        mat["doubleSided"] = ts.out_name in prop.double_sided_materials

        # Only link shared clutter emissive texture on actual lit hanging lamp
        use_emissive = bool(ts.emissive_out) and not (
            ts.out_name == "cl_camp_clutter_atlas.png" and prop.name != "cl_lamp_hanging.glb"
        )
        if use_emissive and ts.emissive_out:
            mat["emissiveTexture"] = {"index": get_tex_idx(ts.emissive_out)}
            strength = 1.35 if "lamp" in prop.name else 1.45
            mat["emissiveFactor"] = [1.0, 0.78, 0.53] if "lamp" in prop.name else [1.0, 0.52, 0.24]
            ext_map = mat.setdefault("extensions", {})
            ext_map["KHR_materials_emissive_strength"] = {"emissiveStrength": strength}
            used_exts = gltf.setdefault("extensionsUsed", [])
            if "KHR_materials_emissive_strength" not in used_exts:
                used_exts.append("KHR_materials_emissive_strength")
        else:
            mat.pop("emissiveTexture", None)
            mat.pop("emissiveFactor", None)
            if isinstance(mat.get("extensions"), dict):
                mat["extensions"].pop("KHR_materials_emissive_strength", None)
                if not mat["extensions"]:
                    mat.pop("extensions", None)

    gltf["samplers"] = [{"magFilter": 9728, "minFilter": 9984, "wrapS": 10497, "wrapT": 10497}]
    gltf["images"] = new_images
    gltf["textures"] = new_textures

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    j_pad = (4 - (len(json_bytes) % 4)) % 4
    json_bytes += b" " * j_pad
    b_pad = (4 - (len(new_bin) % 4)) % 4
    new_bin += b"\x00" * b_pad

    out_len = 12 + 8 + len(json_bytes) + 8 + len(new_bin)
    header = struct.pack("<3I", 0x46546C67, 2, out_len)
    j_hdr = struct.pack("<2I", len(json_bytes), 0x4E4F534A)
    b_hdr = struct.pack("<2I", len(new_bin), 0x004E4942)
    out_glb.parent.mkdir(parents=True, exist_ok=True)
    out_glb.write_bytes(header + j_hdr + json_bytes + b_hdr + new_bin)


def _update_kit_manifest(mesh_metrics: List[Dict[str, Any]]) -> None:
    from PIL import Image

    mf = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    # Remove stale cl_*.png that are no longer referenced by TEXTURE_SPECS
    valid_tex_names = set()
    for ts in TEXTURE_SPECS.values():
        valid_tex_names.add(ts.out_name)
        if ts.emissive_out:
            valid_tex_names.add(ts.emissive_out)
    for stale in TEX_DIR.glob("cl_*.png"):
        if stale.name not in valid_tex_names:
            stale.unlink()

    old_tex = {t["name"]: t for t in mf.get("textures", []) if not str(t.get("name", "")).startswith("cl_")}
    for ts in TEXTURE_SPECS.values():
        p = TEX_DIR / ts.out_name
        if p.exists():
            im = Image.open(p)
            old_tex[ts.out_name] = {
                "name": ts.out_name,
                "path": f"textures/{ts.out_name}",
                "dims_px": [im.width, im.height],
                "mode": im.mode,
                "category": "atlas",
                "file_kb": round(p.stat().st_size / 1024.0, 2),
                "reusable_12maps": True,
            }
        if ts.emissive_out:
            ep = TEX_DIR / ts.emissive_out
            if ep.exists():
                eim = Image.open(ep)
                old_tex[ts.emissive_out] = {
                    "name": ts.emissive_out,
                    "path": f"textures/{ts.emissive_out}",
                    "dims_px": [eim.width, eim.height],
                    "mode": eim.mode,
                    "category": "emissive",
                    "file_kb": round(ep.stat().st_size / 1024.0, 2),
                    "reusable_12maps": True,
                }

    old_meshes = {m["name"]: m for m in mf.get("meshes", []) if not str(m.get("name", "")).startswith("cl_")}
    for mm in mesh_metrics:
        old_meshes[mm["name"]] = {
            "name": mm["name"],
            "path": f"meshes/{mm['name']}",
            "category": mm["category"],
            "tris": mm["tris"],
            "dims_m": mm["dims_m"],
            "minY": 0,
            "file_kb": mm["file_kb"],
            "reusable_12maps": mm["reusable_12maps"],
        }

    mf["textures"] = sorted(old_tex.values(), key=lambda x: x["name"])
    mf["meshes"] = sorted(old_meshes.values(), key=lambda x: x["name"])
    mf["summary"] = {
        "texture_count": len(mf["textures"]),
        "mesh_count": len(mf["meshes"]),
        "total_tris": sum(int(m["tris"]) for m in mf["meshes"]),
        "total_kb": round(
            sum(float(t["file_kb"]) for t in mf["textures"]) + sum(float(m["file_kb"]) for m in mf["meshes"]),
            2,
        ),
    }
    MANIFEST_PATH.write_text(json.dumps(mf, indent=2) + "\n", encoding="utf-8")
    print(f"[Manifest] Updated {MANIFEST_PATH} (textures={mf['summary']['texture_count']}, meshes={mf['summary']['mesh_count']})")


# ---------------------------------------------------------------------------
# Blender Worker Mode (runs inside Blender 5.2 bundled Python)
# ---------------------------------------------------------------------------

def _parse_obj_grouped(obj_path: Path) -> Tuple[List[Tuple[float, float, float]], List[Tuple[float, float]], List[Tuple[int, List[Tuple[int, Optional[int]]]]]]:
    verts: List[Tuple[float, float, float]] = []
    uvs: List[Tuple[float, float]] = []
    faces: List[Tuple[int, List[Tuple[int, Optional[int]]]]] = []
    pending_group = "default"
    seen_groups: Dict[str, int] = {}

    for raw_ln in obj_path.read_text(encoding="utf-8", errors="replace").splitlines():
        ln = raw_ln.strip()
        if not ln:
            continue
        if ln.startswith("v "):
            p = ln.split()
            verts.append((float(p[1]), float(p[2]), float(p[3])))
        elif ln.startswith("vt "):
            p = ln.split()
            uvs.append((float(p[1]), float(p[2])))
        elif ln.startswith("g ") or ln.startswith("usemtl "):
            gname = ln.split(maxsplit=1)[1] if len(ln.split(maxsplit=1)) > 1 else "default"
            pending_group = gname
        elif ln.startswith("f "):
            if pending_group not in seen_groups:
                seen_groups[pending_group] = len(seen_groups)
            cur_grp = seen_groups[pending_group]
            tokens = ln.split()[1:]
            poly: List[Tuple[int, Optional[int]]] = []
            for tok in tokens:
                bits = tok.split("/")
                vi = int(bits[0]) - 1
                ti = int(bits[1]) - 1 if len(bits) > 1 and bits[1] else None
                poly.append((vi, ti))
            if len(poly) >= 3:
                faces.append((cur_grp, poly))
    return verts, uvs, faces


def run_blender_build_worker(job_json: Path) -> None:
    import bpy
    import bmesh
    from mathutils import Euler, Matrix, Vector

    job = json.loads(job_json.read_text(encoding="utf-8"))
    raw_mesh_dir = Path(job["raw_mesh_dir"])
    raw_glb_dir = Path(job["raw_glb_dir"])
    tex_dir = Path(job["tex_dir"])
    raw_glb_dir.mkdir(parents=True, exist_ok=True)

    a_rh_to_bl = Matrix((
        (1.0, 0.0, 0.0, 0.0),
        (0.0, 0.0, -1.0, 0.0),
        (0.0, 1.0, 0.0, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    ))
    a_bl_to_rh = a_rh_to_bl.inverted()

    results: List[Dict[str, Any]] = []

    for item in job["props"]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        prop_name = item["name"]
        mat_cache: Dict[str, Any] = {}

        def get_bl_mat(mat_key: str) -> Any:
            if mat_key in mat_cache:
                return mat_cache[mat_key]
            m = bpy.data.materials.new(name=mat_key)
            m.use_nodes = True
            nt = m.node_tree
            bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
            tex_node = nt.nodes.new("ShaderNodeTexImage")
            tex_node.interpolation = "Closest"
            tpath = tex_dir / mat_key
            if tpath.exists():
                tex_node.image = bpy.data.images.load(str(tpath))
            nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
            mat_cache[mat_key] = m
            return m

        created_objs: List[Any] = []

        for p_idx, part in enumerate(item["parts"]):
            obj_path = raw_mesh_dir / part["obj"]
            verts, uvs, faces = _parse_obj_grouped(obj_path)
            if not verts or not faces:
                raise RuntimeError(f"Empty OBJ for {prop_name}: {obj_path}")

            rh_m4 = Matrix(part["rh_mat4"])
            bl_m4 = a_rh_to_bl @ rh_m4 @ a_bl_to_rh
            u0, v0, du, dv = [float(x) for x in part.get("uv_rect", [0.0, 0.0, 1.0, 1.0])]
            is_subrect = not (u0 == 0.0 and v0 == 0.0 and du == 1.0 and dv == 1.0)
            src_crop = part.get("uv_src_crop")

            mesh = bpy.data.meshes.new(name=f"part_{p_idx}")
            bm = bmesh.new()
            bm_verts = []
            for vx, vy, vz in verts:
                v_bl = bl_m4 @ Vector((vx, -vz, vy))
                bm_verts.append(bm.verts.new(v_bl))
            bm.verts.ensure_lookup_table()

            mat_keys: List[str] = part["mat_keys"]
            slot_by_key: Dict[str, int] = {}
            for mk in mat_keys:
                if mk not in slot_by_key:
                    slot_by_key[mk] = len(mesh.materials)
                    mesh.materials.append(get_bl_mat(mk))

            uv_layer = bm.loops.layers.uv.new("UVMap")
            for grp_i, poly in faces:
                fverts = [bm_verts[vi] for vi, _ in poly]
                if len(set(fverts)) < 3:
                    continue
                try:
                    f = bm.faces.new(fverts)
                except ValueError:
                    continue
                mk = mat_keys[min(grp_i, len(mat_keys) - 1)]
                f.material_index = slot_by_key[mk]
                f.smooth = False
                for loop, (_, ti) in zip(f.loops, poly):
                    if ti is not None and 0 <= ti < len(uvs):
                        u_val, v_val = uvs[ti]
                        if src_crop is not None:
                            su0, sv0, su1, sv1 = [float(x) for x in src_crop]
                            u_val = max(0.02, min(0.98, 0.02 + 0.96 * (u_val - su0) / max(1e-5, su1 - su0)))
                            v_val = max(0.02, min(0.98, 0.02 + 0.96 * (v_val - sv0) / max(1e-5, sv1 - sv0)))
                        if is_subrect:
                            u_c = max(0.012, min(0.988, u_val))
                            v_c = max(0.012, min(0.988, v_val))
                            u_val = u0 + u_c * du
                            v_val = v0 + v_c * dv
                        loop[uv_layer].uv = (u_val, v_val)

            if bl_m4.determinant() < 0.0:
                bmesh.ops.reverse_faces(bm, faces=bm.faces)

            bm.normal_update()
            bm.to_mesh(mesh)
            bm.free()

            ob = bpy.data.objects.new(f"{prop_name}_{p_idx}", mesh)
            bpy.context.collection.objects.link(ob)
            created_objs.append(ob)

        bpy.ops.object.select_all(action="DESELECT")
        for ob in created_objs:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = created_objs[0]
        if len(created_objs) > 1:
            bpy.ops.object.join()
        main_ob = bpy.context.view_layer.objects.active
        main_ob.name = prop_name.replace(".glb", "")

        if item["rot_euler_deg"] != [0.0, 0.0, 0.0]:
            rx, ry, rz = [math.radians(a) for a in item["rot_euler_deg"]]
            main_ob.rotation_euler = Euler((rx, ry, rz), "XYZ")
        sc = float(item["scale"])
        main_ob.scale = (sc, sc, sc)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

        tri_mod = main_ob.modifiers.new("Triangulate", "TRIANGULATE")
        bpy.ops.object.modifier_apply(modifier=tri_mod.name)

        cur_tris = len(main_ob.data.polygons)
        tgt_tris = int(item["target_tris"])
        if cur_tris > tgt_tris and cur_tris > 4:
            ratio = max(0.08, float(tgt_tris) / float(cur_tris))
            dec_mod = main_ob.modifiers.new("Decimate", "DECIMATE")
            dec_mod.decimate_type = "COLLAPSE"
            dec_mod.ratio = ratio
            dec_mod.use_collapse_triangulate = True
            bpy.ops.object.modifier_apply(modifier=dec_mod.name)

        xs = [v.co.x for v in main_ob.data.vertices]
        ys = [v.co.y for v in main_ob.data.vertices]
        zs = [v.co.z for v in main_ob.data.vertices]
        cx = 0.5 * (min(xs) + max(xs))
        cy = 0.5 * (min(ys) + max(ys))
        min_z = min(zs)
        for v in main_ob.data.vertices:
            v.co.x -= cx
            v.co.y -= cy
            v.co.z -= min_z
        main_ob.data.update()

        xs2 = [v.co.x for v in main_ob.data.vertices]
        ys2 = [v.co.y for v in main_ob.data.vertices]
        zs2 = [v.co.z for v in main_ob.data.vertices]
        dims_yup = [
            round(max(xs2) - min(xs2), 3),
            round(max(zs2) - min(zs2), 3),
            round(max(ys2) - min(ys2), 3),
        ]

        out_raw = raw_glb_dir / prop_name
        bpy.ops.object.select_all(action="DESELECT")
        main_ob.select_set(True)
        bpy.ops.export_scene.gltf(
            filepath=str(out_raw),
            use_selection=True,
            export_format="GLB",
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
            export_yup=True,
            export_apply=True,
        )

        final_tris = len(main_ob.data.polygons)
        print(f"[Blender] {prop_name}: {cur_tris} -> {final_tris} tris, dims={dims_yup}")
        results.append(
            {
                "name": prop_name,
                "tris": final_tris,
                "dims_m": dims_yup,
                "category": item["category"],
                "reusable_12maps": item["reusable_12maps"],
            }
        )

    Path(job["result_json"]).write_text(json.dumps(results, indent=2), encoding="utf-8")


# ---------------------------------------------------------------------------
# Stage 4: Blender EEVEE Contact Sheet Renderer
# ---------------------------------------------------------------------------

def run_blender_render_sheet_worker(cfg_json: Path) -> None:
    import bpy
    from mathutils import Vector

    cfg = json.loads(cfg_json.read_text(encoding="utf-8"))
    tile_dir = Path(cfg["tile_dir"])
    tile_dir.mkdir(parents=True, exist_ok=True)
    glb_paths = [Path(p) for p in cfg["glb_paths"]]
    ds_map: Dict[str, List[str]] = cfg.get("double_sided_by_prop", {})

    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    eevee_id = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"

    for gp in glb_paths:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        scene.render.engine = eevee_id
        scene.render.resolution_x = 520
        scene.render.resolution_y = 400
        scene.render.resolution_percentage = 100
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGB"

        world = bpy.data.worlds.new("Studio")
        scene.world = world
        world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.14, 0.16, 0.19, 1.0)
            bg.inputs[1].default_value = 0.75

        bpy.ops.import_scene.gltf(filepath=str(gp))
        imported = [o for o in scene.objects if o.type == "MESH"]
        if not imported:
            raise RuntimeError(f"No mesh imported from {gp}")

        ds_names = set(ds_map.get(gp.name, []))
        min_v = Vector((1e9, 1e9, 1e9))
        max_v = Vector((-1e9, -1e9, -1e9))
        for ob in imported:
            for mat in ob.data.materials:
                if mat is None:
                    continue
                if mat.use_nodes:
                    for nd in mat.node_tree.nodes:
                        if nd.type == "TEX_IMAGE":
                            nd.interpolation = "Closest"
                base_mat = mat.name.split(".00")[0]
                mat.use_backface_culling = base_mat not in ds_names
            for corner in ob.bound_box:
                wc = ob.matrix_world @ Vector(corner)
                min_v.x = min(min_v.x, wc.x)
                min_v.y = min(min_v.y, wc.y)
                min_v.z = min(min_v.z, wc.z)
                max_v.x = max(max_v.x, wc.x)
                max_v.y = max(max_v.y, wc.y)
                max_v.z = max(max_v.z, wc.z)

        center = 0.5 * (min_v + max_v)
        ext = max_v - min_v
        radius = max(0.25, 0.5 * ext.length)

        bpy.ops.mesh.primitive_plane_add(size=max(3.5, radius * 3.8), location=(center.x, center.y, -0.002))
        floor = bpy.context.active_object
        fmat = bpy.data.materials.new("StudioFloor")
        fmat.use_nodes = True
        fbsdf = next(n for n in fmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        fbsdf.inputs["Base Color"].default_value = (0.19, 0.21, 0.25, 1.0)
        fbsdf.inputs["Roughness"].default_value = 0.92
        floor.data.materials.append(fmat)

        def add_sun(nm: str, rot_deg: Tuple[float, float, float], energy: float, col: Tuple[float, float, float]) -> None:
            ldata = bpy.data.lights.new(nm, type="SUN")
            ldata.energy = energy
            ldata.color = col
            lobj = bpy.data.objects.new(nm, ldata)
            lobj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
            bpy.context.collection.objects.link(lobj)

        add_sun("Key", (48.0, 10.0, -35.0), 3.2, (1.0, 0.97, 0.91))
        add_sun("Fill", (65.0, -15.0, 125.0), 1.3, (0.82, 0.88, 1.0))
        add_sun("Rim", (40.0, 0.0, 165.0), 1.1, (1.0, 0.94, 0.84))

        cam_data = bpy.data.cameras.new("Cam")
        cam_data.lens = 58.0
        cam_obj = bpy.data.objects.new("Cam", cam_data)
        bpy.context.collection.objects.link(cam_obj)
        scene.camera = cam_obj

        view_dir = Vector((0.72, -0.92, 0.58)).normalized()
        dist = max(radius * 3.35, max(ext.x, ext.y, ext.z) * 1.95)
        cam_obj.location = center + view_dir * dist
        aim = (center - cam_obj.location).to_track_quat("-Z", "Y")
        cam_obj.rotation_euler = aim.to_euler()

        out_png = tile_dir / f"{gp.stem}.png"
        scene.render.filepath = str(out_png)
        bpy.ops.render.render(write_still=True)


def compose_contact_sheet(
    tile_dir: Path,
    audits: List[Dict[str, Any]],
    sheet_out: Path,
) -> None:
    from PIL import Image, ImageDraw

    cols = 7
    rows = math.ceil(len(audits) / cols)
    tw, th = 520, 400
    lbl_h = 54
    pad = 8
    w = cols * (tw + pad) + pad
    h = rows * (th + lbl_h + pad) + pad + 48
    sheet = Image.new("RGB", (w, h), (26, 30, 36))
    draw = ImageDraw.Draw(sheet)
    draw.text((16, 12), f"Hiep Khach Hanh - Co Long Environment Props Contact Sheet ({len(audits)} GLBs, 18C NearestFilter)", fill=(242, 224, 178))

    for idx, info in enumerate(audits):
        r, c = divmod(idx, cols)
        x0 = pad + c * (tw + pad)
        y0 = 48 + pad + r * (th + lbl_h + pad)
        stem = info["name"].replace(".glb", "")
        tile_p = tile_dir / f"{stem}.png"
        if tile_p.exists():
            sheet.paste(Image.open(tile_p).resize((tw, th)), (x0, y0))
        ok = info.get("pass_all", False)
        badge = "PASS" if ok else "FAIL"
        bcol = (128, 232, 148) if ok else (255, 110, 110)
        dims = info["dims_m"]
        draw.rectangle([x0, y0 + th, x0 + tw - 1, y0 + th + lbl_h - 1], fill=(38, 43, 52))
        draw.text((x0 + 8, y0 + th + 6), f"{stem}  [{badge}]", fill=bcol)
        draw.text(
            (x0 + 8, y0 + th + 28),
            f"{dims[0]:.2f}x{dims[1]:.2f}x{dims[2]:.2f}m | {info['tris']}t | tpm={info['medianTpm']:.1f} | eq0={info['minEq0']:.2f}",
            fill=(220, 226, 234),
        )

    sheet_out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(sheet_out)
    print(f"[Sheet] Saved {sheet_out} ({w}x{h})")


# ---------------------------------------------------------------------------
# Audit & Orchestration
# ---------------------------------------------------------------------------

def audit_all_props(mesh_metrics: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], int]:
    sys.path.insert(0, str(REPO_ROOT / "scripts" / "proto"))
    import audit_hd2d_art_quality as audit
    from PIL import Image
    import numpy as np

    rows: List[Dict[str, Any]] = []
    failures = 0
    for mm in mesh_metrics:
        gp = MESH_DIR / mm["name"]
        res = audit.audit_dtd_glb(gp, min_tpm=12.0, max_tpm=65.0, min_eq0=0.50)
        g_errs = audit._check_sect_glb_external_and_ground(gp)
        imgs = res.get("embeddedImages", [])
        min_eq0 = min((float(im.get("eq0Fg", 0.0)) for im in imgs), default=0.0)
        all_errs = list(res.get("failures", [])) + list(g_errs)

        raw_bytes = gp.read_bytes()
        jlen = struct.unpack_from("<I", raw_bytes, 12)[0]
        gltf = json.loads(raw_bytes[20 : 20 + jlen].decode("utf-8"))
        for img_entry in gltf.get("images", []):
            uri = str(img_entry.get("uri", ""))
            png_p = (gp.parent / uri).resolve()
            if "_emissive.png" in png_p.name and png_p.exists():
                if Image.open(png_p).mode != "RGB":
                    all_errs.append(f"emissive_not_rgb:{png_p.name}:{Image.open(png_p).mode}")
            elif "_emissive.png" not in png_p.name and png_p.exists():
                st = audit.compute_pixel_art_stats(np.array(Image.open(png_p).convert("RGBA")))
                if st["pureBlackPixels"] > 0:
                    all_errs.append(f"albedo_pure_black:{png_p.name}:{st['pureBlackPixels']}")
                if st["magentaPixels"] > 0:
                    all_errs.append(f"albedo_magenta:{png_p.name}:{st['magentaPixels']}")
                if st["uniqueColors"] > 64:
                    all_errs.append(f"unique_colors_gt64:{png_p.name}:{st['uniqueColors']}")
        for mat_entry in gltf.get("materials", []):
            ef = mat_entry.get("emissiveFactor")
            if ef is not None and any(float(c) < 0.0 or float(c) > 1.0 for c in ef):
                all_errs.append(f"gltf_emissive_factor_oob:{mat_entry.get('name')}:{ef}")

        ok = len(all_errs) == 0
        if not ok:
            failures += 1
        row = {
            "name": mm["name"],
            "category": mm["category"],
            "dims_m": mm["dims_m"],
            "tris": mm["tris"],
            "file_kb": round(gp.stat().st_size / 1024.0, 2),
            "medianTpm": float(res.get("medianTpm", 0.0)),
            "areaWeightedTpm": float(res.get("areaWeightedTpm", 0.0)),
            "minEq0": min_eq0,
            "reusable_12maps": mm["reusable_12maps"],
            "pass_all": ok,
            "failures": all_errs,
        }
        rows.append(row)
        status = "PASS" if ok else f"FAIL({all_errs})"
        print(
            f"[Audit] {row['name']:26s} {row['dims_m'][0]:.2f}x{row['dims_m'][1]:.2f}x{row['dims_m'][2]:.2f}m "
            f"tris={row['tris']:4d} tpm={row['medianTpm']:5.1f} eq0={row['minEq0']:.2f} {row['file_kb']:6.1f}KB -> {status}"
        )
    return rows, failures


def run_host_pipeline(args: argparse.Namespace) -> int:
    cache_dir = Path(args.cache_dir)
    cache_dir.mkdir(parents=True, exist_ok=True)
    bundles_dir = resolve_bundles_dir()
    blender_exe = resolve_blender_exe(args.blender)

    only_props: Optional[set[str]] = None
    if args.only:
        only_props = {p if p.endswith(".glb") else f"{p}.glb" for p in args.only.split(",") if p.strip()}

    if not args.render_only:
        raw_manifest = run_stage1_extract(bundles_dir, cache_dir, force=args.force_extract)

        only_tex: Optional[set[str]] = None
        if only_props is not None:
            only_tex = {m for ps in PROP_SPECS if ps.name in only_props for m in ps.materials}
        run_stage2_textures(cache_dir, only_keys=only_tex)

        target_specs = [ps for ps in PROP_SPECS if only_props is None or ps.name in only_props]
        raw_glb_dir = cache_dir / "raw_glb"
        job_json = cache_dir / "blender_build_job.json"
        res_json = cache_dir / "blender_build_res.json"

        job_props = []
        for ps in target_specs:
            resolved_parts = []
            for pr in ps.parts:
                resolved_parts.extend(_resolve_part_obj(pr, raw_manifest))
            job_props.append(
                {
                    "name": ps.name,
                    "category": ps.category,
                    "parts": resolved_parts,
                    "scale": ps.scale,
                    "rot_euler_deg": list(ps.rot_euler_deg),
                    "target_tris": ps.target_tris,
                    "reusable_12maps": ps.reusable_12maps,
                }
            )

        job_json.write_text(
            json.dumps(
                {
                    "raw_mesh_dir": str(cache_dir / "meshes"),
                    "raw_glb_dir": str(raw_glb_dir),
                    "tex_dir": str(TEX_DIR),
                    "result_json": str(res_json),
                    "props": job_props,
                },
                indent=2,
            ),
            encoding="utf-8",
        )

        subprocess.run(
            [str(blender_exe), "-b", "--python-exit-code", "1", "-P", str(Path(__file__).resolve()), "--", "--blender-worker", str(job_json)],
            check=True,
        )

        built_results = json.loads(res_json.read_text(encoding="utf-8"))
        spec_by_name = {ps.name: ps for ps in PROP_SPECS}
        for mm in built_results:
            _externalize_and_compact_glb(raw_glb_dir / mm["name"], MESH_DIR / mm["name"], spec_by_name[mm["name"]])
            mm["file_kb"] = round((MESH_DIR / mm["name"]).stat().st_size / 1024.0, 2)

        if only_props is None:
            _update_kit_manifest(built_results)
        else:
            existing_mf = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
            by_nm = {m["name"]: m for m in existing_mf.get("meshes", []) if str(m["name"]).startswith("cl_")}
            for mm in built_results:
                by_nm[mm["name"]] = mm
            _update_kit_manifest(sorted(by_nm.values(), key=lambda x: x["name"]))
            built_results = [by_nm[ps.name] for ps in PROP_SPECS if ps.name in by_nm]
    else:
        existing_mf = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        built_results = [m for m in existing_mf.get("meshes", []) if str(m["name"]).startswith("cl_")]

    audits, failures = audit_all_props(built_results)
    audit_json = cache_dir / "prop_audits.json"
    audit_json.write_text(json.dumps(audits, indent=2), encoding="utf-8")

    tile_dir = cache_dir / "tiles"
    sheet_cfg = cache_dir / "render_sheet_cfg.json"
    render_glbs = [str(MESH_DIR / a["name"]) for a in audits]
    ds_map = {ps.name: list(ps.double_sided_materials) for ps in PROP_SPECS}
    sheet_cfg.write_text(
        json.dumps({"tile_dir": str(tile_dir), "glb_paths": render_glbs, "double_sided_by_prop": ds_map}, indent=2),
        encoding="utf-8",
    )
    subprocess.run(
        [str(blender_exe), "-b", "--python-exit-code", "1", "-P", str(Path(__file__).resolve()), "--", "--render-sheet", str(sheet_cfg)],
        check=True,
    )
    compose_contact_sheet(tile_dir, audits, Path(args.sheet_out))

    print(f"[Done] Extracted={len(audits)} Failures={failures}")
    return 1 if failures > 0 else 0


def main() -> int:
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]

    ap = argparse.ArgumentParser(description="Extract and harmonize Co Long foothill 3D props.")
    ap.add_argument("--blender-worker", type=str, default=None)
    ap.add_argument("--render-sheet", type=str, default=None)
    ap.add_argument("--cache-dir", type=str, default=str(Path(tempfile.gettempdir()) / "hkh_colong_cache"))
    ap.add_argument("--sheet-out", type=str, default=str(DEFAULT_SHEET_OUT))
    ap.add_argument("--blender", type=str, default=None)
    ap.add_argument("--only", type=str, default=None, help="Comma-separated prop stems or .glb names")
    ap.add_argument("--force-extract", action="store_true")
    ap.add_argument("--render-only", action="store_true")
    args = ap.parse_args(argv)

    if args.blender_worker:
        run_blender_build_worker(Path(args.blender_worker))
        return 0
    if args.render_sheet:
        run_blender_render_sheet_worker(Path(args.render_sheet))
        return 0
    return run_host_pipeline(args)


if __name__ == "__main__":
    raise SystemExit(main())
