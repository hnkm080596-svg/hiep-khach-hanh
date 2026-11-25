"""
Repeatable Native 3D VFX Pack Extractor (Wandering Sword PAK + Co Long AssetBundles/effects).

STRICT READ-ONLY against all external source archives:
  - Wandering Sword UE4.26 PAK (`WS_PAK_PATH` env var)
  - Co Long Fengyun Lu Unity AssetBundle `effects` (`WUXIA_BUNDLES_DIR` env var)

Outputs into `<repo>/public/assets/ws3d/vfx/`:
  - meshes/*.glb          (7 normalized Y-up 3D FX meshes, <= 800 tris each, clean UVs)
  - textures/*.png        (30 curated Linear HDR FX textures, 256-512px, < 8 MB total)
  - manifest.json         (typed runtime catalog: meshes, textures, SubUV grids, blendMode, HDR)
  - vfx_slot_registry.json (provenance registry for future 1-by-1 reskinning)

Optionally renders a visual proof contact sheet via `--preview-out <path>`.
"""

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
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import extract_wutong_lv25 as ws_base  # noqa: E402


# ---------------------------------------------------------------------------
# Cloud-native environment defaults (per .agents/rules/cloud-environment.md)
# ---------------------------------------------------------------------------
def resolve_default_repo_root() -> Path:
    env_root = os.environ.get("CLOUD_REPO_ROOT")
    if env_root:
        return Path(env_root)
    return Path(__file__).resolve().parents[2]


def resolve_default_colong_effects(repo_root: Path) -> Path:
    bundles_env = os.environ.get("WUXIA_BUNDLES_DIR")
    if bundles_env:
        return Path(bundles_env) / "effects"
    drive_env = os.environ.get("CLOUD_DRIVE_ROOT")
    if drive_env:
        return Path(drive_env) / "00_raw_archives" / "bundles" / "effects"
    cfg_path = repo_root / "tools" / "wuxia-sprite-pipeline" / "work" / "config.json"
    if cfg_path.is_file():
        try:
            cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
            bdir = cfg.get("bundles_dir", "")
            if bdir:
                return Path(bdir) / "effects"
        except Exception:
            pass
    return Path("/mnt/gdrive/HiepKhachHanh_Cloud/00_raw_archives/bundles/effects")


def resolve_default_unitypy_path(repo_root: Path) -> str:
    env_p = os.environ.get("UNITYPY_SITE_PACKAGES")
    if env_p:
        return env_p
    cfg_path = repo_root / "tools" / "wuxia-sprite-pipeline" / "work" / "config.json"
    if cfg_path.is_file():
        try:
            cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
            up = str(cfg.get("unitypy_site_packages", "")).strip()
            if up:
                return up
        except Exception:
            pass
    return ""


def resolve_default_ws_pak() -> Path:
    env_pak = os.environ.get("WS_PAK_PATH")
    if env_pak:
        return Path(env_pak)
    return Path(ws_base.PAK_PATH)


def resolve_default_blender() -> Optional[Path]:
    env_b = os.environ.get("BLENDER_EXE") or os.environ.get("WUXIA_BLENDER_EXE")
    if env_b and Path(env_b).is_file():
        return Path(env_b)
    for cand in (
        r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe",
        r"C:\Program Files\Blender Foundation\Blender 4.2\blender.exe",
    ):
        if Path(cand).is_file():
            return Path(cand)
    found = shutil.which("blender")
    return Path(found) if found else None


# ---------------------------------------------------------------------------
# Canonical Native 3D FX Meshes (<= 800 tris, Y-up, normalized, clean UVs)
# ---------------------------------------------------------------------------
MESH_SPECS: List[Dict[str, Any]] = [
    {
        "id": "slash_arc_wide",
        "file": "meshes/slash_arc_wide.glb",
        "source": "native_colong",
        "sourceAsset": "Slash1",
        "role": "Curved ~160 deg horizontal sword/saber slash ribbon (XZ plane, +Z forward)",
        "mode": "slash_wide",
    },
    {
        "id": "slash_arc_crescent",
        "file": "meshes/slash_arc_crescent.glb",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/2_SuoPoShi/Model/SM_ARC_003.uasset",
        "role": "Tilted diagonal/overhead heavy blade cleave crescent (+Z forward)",
        "mode": "slash_crescent",
    },
    {
        "id": "thrust_cone",
        "file": "meshes/thrust_cone.glb",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/Effects/MagicProjectilesVol2/Models/SM_Cone01.uasset",
        "role": "Forward spear/sword pierce cone/lance (base z=0, apex z=+1.0)",
        "mode": "thrust_cone",
    },
    {
        "id": "shockwave_ring",
        "file": "meshes/shockwave_ring.glb",
        "source": "native_colong",
        "sourceAsset": "Slash2",
        "role": "Expanding 3D ground/air shockwave ring (XZ plane, R=1.0, y>=0)",
        "mode": "shockwave_ring",
    },
    {
        "id": "vortex_pillar",
        "file": "meshes/vortex_pillar.glb",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/Effects/AdvancedMagicFX14/Meshes/SM_ky_cylinderBend07.uasset",
        "role": "Vertical flared qi/tornado/ultimate pillar cylinder (y=0..2.0, R=1.0)",
        "mode": "vortex_pillar",
    },
    {
        "id": "shield_dome",
        "file": "meshes/shield_dome.glb",
        "source": "native_colong",
        "sourceAsset": "HalfSphere2",
        "role": "Hemispherical Vajra/Taiji ward dome (R=1.0, y=0..1.0)",
        "mode": "shield_dome",
    },
    {
        "id": "projectile_bolt",
        "file": "meshes/projectile_bolt.glb",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/2_TianWaiFeiXian/Model/SM_Jian_004.uasset",
        "role": "3D flying sword-qi / dart / flute-wave bolt mesh (hilt z=-0.5, tip z=+0.5)",
        "mode": "projectile_bolt",
    },
    {
        "id": "buddha_palm_sky",
        "file": "meshes/buddha_palm_sky.glb",
        "source": "native_colong",
        "sourceAsset": "Hand_004",
        "role": "Giant Buddha Palm pitched flat palm-down (-Y strike, fingers +Z, span=1.0m, euler 0,yaw,0)",
        "mode": "buddha_palm_sky",
    },
    {
        "id": "rock_chunk_gold",
        "file": "meshes/rock_chunk_gold.glb",
        "source": "native_colong",
        "sourceAsset": "Box001_v_017",
        "role": "Faceted angular ground-eruption boulder chunk (centered, diameter=1.0m) for instanced bursts",
        "mode": "rock_chunk",
    },
    # --- Shaolin #2 Vi Da Phuc Ma Con 1:1 Co Long Staff VFX Meshes (5) ---
    {
        "id": "cyclone_funnel_wide",
        "file": "meshes/cyclone_funnel_wide.glb",
        "source": "native_colong",
        "sourceAsset": "Vortex2",
        "role": "Wide 360 deg toroidal cyclone funnel (R=1.0, y=0..0.71) from Co Long 009 wind_y_01",
        "mode": "ring_base_yup",
    },
    {
        "id": "cyclone_ribbon_sweep",
        "file": "meshes/cyclone_ribbon_sweep.glb",
        "source": "native_colong",
        "sourceAsset": "Slash3",
        "role": "Wide 360 deg horizontal sweeping ink-wind ribbon ring (R=1.0, centered Y) from Co Long 009 wind_w_04",
        "mode": "ring_center_yup",
    },
    {
        "id": "cyclone_cone_shell",
        "file": "meshes/cyclone_cone_shell.glb",
        "source": "native_colong",
        "sourceAsset": "\u0421ylindrical\u0421one2",
        "displaySourceName": "CylindricalCone2",
        "role": "Flared inverted cyclone cone shell (R=1.0, y=0..0.38) from Co Long 009 wind_y_01",
        "mode": "ring_base_yup",
    },
    {
        "id": "staff_spin_twist",
        "file": "meshes/staff_spin_twist.glb",
        "source": "native_colong",
        "sourceAsset": "Twist4",
        "role": "3D spiral twisting staff-spin vortex (R=1.0, y=0..0.89) from Co Long 011 wind_spin_w_loop",
        "mode": "ring_base_yup",
    },
    {
        "id": "fluid_shock_disc",
        "file": "meshes/fluid_shock_disc.glb",
        "source": "native_colong",
        "sourceAsset": "QuadToCircle",
        "role": "Flat radial-UV circular fluid shockwave disc (R=1.0, y=0) from Co Long 010 ShockWave_fluid_bu_02",
        "mode": "flat_disc_yup",
    },
    # --- Shaolin #3 Nhien Moc Tu Bi Dao (4 native 3D meshes) ---
    {
        "id": "buddha_phap_tuong_avatar",
        "file": "meshes/buddha_phap_tuong_avatar.glb",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/2_QianYeRuLai/Model/ren.uasset",
        "displaySourceName": "QianYeRuLai_ren",
        "role": "Upright +Y (+Z facing, H=2.0m) Merciful Buddha Phap Tuong apparition with prayer beads and clasped hands",
        "mode": "buddha_avatar_yup",
        "targetTris": 1450,
        "maxTris": 1500,
    },
    {
        "id": "buddha_halo_ring",
        "file": "meshes/buddha_halo_ring.glb",
        "source": "native_colong",
        "sourceAsset": "golden_ring",
        "role": "Upright circular 3D golden halo ring in XY plane (R=1.0, facing +Z) behind Buddha Phap Tuong",
        "mode": "vertical_ring_z",
    },
    {
        "id": "saber_wave_crescent",
        "file": "meshes/saber_wave_crescent.glb",
        "source": "native_colong",
        "sourceAsset": "Arc_182",
        "role": "Curved vertical crescent flying saber-wave projectile mesh (+Z leading cutting edge, H=2.0m)",
        "mode": "wave_crescent_z",
    },
    {
        "id": "saber_flurry_arc",
        "file": "meshes/saber_flurry_arc.glb",
        "source": "native_colong",
        "sourceAsset": "Cylinder002",
        "role": "Curved saber sweep ribbon arc (XZ plane, +Z forward, R=1.0) from Co Long 012 daoguang_03_y_01",
        "mode": "slash_flurry_xz",
    },
]


# ---------------------------------------------------------------------------
# Curated 30 Native Linear HDR FX Textures (256-512px, < 8 MB total)
# ---------------------------------------------------------------------------
TEXTURE_SPECS: List[Dict[str, Any]] = [
    # --- Slash / Weapon Trails & Hit Impacts (7) ---
    {
        "id": "tex_slash_sword_light",
        "category": "slash_trail",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "SwordLightYL_w",
        "targetSize": 256,
        "rows": 2,
        "cols": 2,
        "blendMode": "additive",
        "hdrBoost": 2.2,
        "role": "Razor sword/saber crescent arc flipbook",
    },
    {
        "id": "tex_slash_sweep_arc",
        "category": "slash_trail",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "SemicirclesLight_w",
        "targetSize": 512,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.1,
        "role": "Wide 180 deg sweeping blade arc",
    },
    {
        "id": "tex_slash_daoguang_ribbon",
        "category": "slash_trail",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "Trail_w_05",
        "targetSize": 512,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.3,
        "role": "High-velocity heavy saber/spear UV ribbon",
    },
    {
        "id": "tex_trail_qi_ribbon",
        "category": "slash_trail",
        "element": "neutral",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/KangLongYouHun/Texture/Tex_Trail_03.uasset",
        "targetSize": 512,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.0,
        "role": "Silky flowing qi/projectile ribbon trail",
    },
    {
        "id": "tex_thrust_wind_cut",
        "category": "slash_trail",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "Wind_cut_w",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.1,
        "role": "Forward spear/sword wind-pierce crescent",
    },
    {
        "id": "tex_hit_flash_burst",
        "category": "hit_impact",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "Flashes_2_w",
        "targetSize": 512,
        "rows": 4,
        "cols": 4,
        "blendMode": "additive",
        "hdrBoost": 2.6,
        "role": "Crisp hit impact / dual-dagger starburst SubUV",
    },
    {
        "id": "tex_hit_spark_cross",
        "category": "hit_impact",
        "element": "neutral",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/2_TianWaiFeiXian/Texture/Glow/T_Flare_003.uasset",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.8,
        "role": "Sharp cross-flash flare for crit/parry/dagger",
    },
    # --- Kim / Metal (Thieu Lam -- 4) ---
    {
        "id": "tex_kim_vajra_ring",
        "category": "element_metal",
        "element": "metal",
        "source": "native_colong",
        "sourceAsset": "golden_ring_D",
        "targetSize": 512,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.1,
        "role": "Golden engraved Vajra shockwave/halo ring",
    },
    {
        "id": "tex_kim_thunder_arc",
        "category": "element_metal",
        "element": "metal",
        "source": "native_colong",
        "sourceAsset": "electric_lightning_8x8_w",
        "targetSize": 512,
        "rows": 8,
        "cols": 8,
        "blendMode": "additive",
        "hdrBoost": 2.6,
        "role": "Metal spark / lightning discharge SubUV",
    },
    {
        "id": "tex_kim_shield_hex",
        "category": "element_metal",
        "element": "metal",
        "source": "native_colong",
        "sourceAsset": "ShieldCollision",
        "targetSize": 512,
        "rows": 8,
        "cols": 8,
        "blendMode": "additive",
        "hdrBoost": 2.0,
        "role": "Hexagonal Kim Cang / Vajra ward dome SubUV",
    },
    {
        "id": "tex_kim_bell_wave",
        "category": "element_metal",
        "element": "metal",
        "source": "native_colong",
        "sourceAsset": "Circle_w_06",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.2,
        "role": "Resonant Lion Roar / Golden Bell sonic ring",
    },
    # --- Tho / Earth (Vo Dang -- 4) ---
    {
        "id": "tex_tho_bagua_array",
        "category": "element_earth",
        "element": "earth",
        "source": "native_colong",
        "sourceAsset": "bagua",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.0,
        "role": "Crisp 8-trigram Bagua ground zone decal",
    },
    {
        "id": "tex_tho_taiji_ink",
        "category": "element_earth",
        "element": "earth",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/TaiJi/Texture/fx_Ink_A51.uasset",
        "targetSize": 512,
        "rows": 1,
        "cols": 1,
        "blendMode": "alpha",
        "hdrBoost": 1.35,
        "role": "Brush-stroke Taiji Yin-Yang ground array",
    },
    {
        "id": "tex_tho_quake_shockwave",
        "category": "element_earth",
        "element": "earth",
        "source": "native_colong",
        "sourceAsset": "ShockWave_plan_w",
        "targetSize": 512,
        "rows": 8,
        "cols": 8,
        "blendMode": "additive",
        "hdrBoost": 1.85,
        "role": "Expanding earth-shatter shockwave dust SubUV",
    },
    {
        "id": "tex_tho_ground_crater",
        "category": "element_earth",
        "element": "earth",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/2_TianWaiFeiXian/Texture/Decal/T_Decal_001.uasset",
        "targetSize": 512,
        "rows": 1,
        "cols": 1,
        "blendMode": "alpha",
        "hdrBoost": 1.0,
        "role": "Cracked stone impact crater ground decal",
    },
    # --- Hoa / Fire (Cai Bang -- 4) ---
    {
        "id": "tex_hoa_fire_burst",
        "category": "element_fire",
        "element": "fire",
        "source": "native_colong",
        "sourceAsset": "Fire_burst",
        "targetSize": 512,
        "rows": 8,
        "cols": 8,
        "blendMode": "additive",
        "hdrBoost": 2.6,
        "role": "Explosive Dragon Palm fire burst SubUV",
    },
    {
        "id": "tex_hoa_flame_trail",
        "category": "element_fire",
        "element": "fire",
        "source": "native_colong",
        "sourceAsset": "FlameA",
        "targetSize": 512,
        "rows": 8,
        "cols": 8,
        "blendMode": "additive",
        "hdrBoost": 2.5,
        "role": "Roaring dragon flame tongues SubUV for pillars",
    },
    {
        "id": "tex_hoa_scorch_crater",
        "category": "element_fire",
        "element": "fire",
        "source": "native_colong",
        "sourceAsset": "Crater_fire_010",
        "targetSize": 512,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.2,
        "role": "Scorching magma ground zone decal",
    },
    {
        "id": "tex_hoa_ember_ball",
        "category": "element_fire",
        "element": "fire",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/KangLongYouHun/Texture/Tex_Subuv_FireBall_04.uasset",
        "targetSize": 512,
        "rows": 8,
        "cols": 8,
        "blendMode": "additive",
        "hdrBoost": 2.5,
        "role": "Roaring dragon fire-palm ember SubUV",
    },
    # --- Thuy / Water (Dao Hoa Dao -- 4) ---
    {
        "id": "tex_thuy_peach_petal",
        "category": "element_water",
        "element": "water",
        "source": "native_colong",
        "sourceAsset": "flower_n_pink",
        "targetSize": 256,
        "rows": 2,
        "cols": 2,
        "blendMode": "alpha",
        "hdrBoost": 1.35,
        "role": "4 pink peach blossom petals SubUV sprite",
    },
    {
        "id": "tex_thuy_water_splash",
        "category": "element_water",
        "element": "water",
        "source": "native_colong",
        "sourceAsset": "Water_cn_w",
        "targetSize": 512,
        "rows": 4,
        "cols": 4,
        "blendMode": "additive",
        "hdrBoost": 2.0,
        "role": "Stylized Wuxia water splash droplets SubUV",
    },
    {
        "id": "tex_thuy_frost_array",
        "category": "element_water",
        "element": "water",
        "source": "native_colong",
        "sourceAsset": "Crater_05_ice",
        "targetSize": 512,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.0,
        "role": "Crystalline water/frost ground zone pattern",
    },
    {
        "id": "tex_thuy_flute_ripple",
        "category": "element_water",
        "element": "water",
        "source": "native_colong",
        "sourceAsset": "Circle_w_02",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.1,
        "role": "Concentric Jade Flute sonic wave ring",
    },
    # --- Moc / Wood (Ngu Doc -- 3) ---
    {
        "id": "tex_moc_poison_miasma",
        "category": "element_wood",
        "element": "wood",
        "source": "native_colong",
        "sourceAsset": "SmokeDusty_w",
        "targetSize": 512,
        "rows": 2,
        "cols": 2,
        "blendMode": "alpha",
        "hdrBoost": 1.45,
        "role": "Billowing emerald poison miasma SubUV",
    },
    {
        "id": "tex_moc_venom_splash",
        "category": "element_wood",
        "element": "wood",
        "source": "native_colong",
        "sourceAsset": "burst_smoke",
        "targetSize": 512,
        "rows": 4,
        "cols": 4,
        "blendMode": "additive",
        "hdrBoost": 2.0,
        "role": "Expanding toxic venom burst cloud SubUV",
    },
    {
        "id": "tex_moc_bamboo_leaf",
        "category": "element_wood",
        "element": "wood",
        "source": "native_colong",
        "sourceAsset": "leaf_bamboo_one",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "alpha",
        "hdrBoost": 1.2,
        "role": "Crisp bamboo leaf / wood qi shard sprite",
    },
    # --- Utility (4) ---
    {
        "id": "tex_util_radial_glow",
        "category": "utility",
        "element": "neutral",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/2_TianWaiFeiXian/Texture/Glow/T_Glow_001.uasset",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.8,
        "role": "Soft radial bloom core / projectile halo",
    },
    {
        "id": "tex_util_ink_splash",
        "category": "utility",
        "element": "neutral",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/TaiJi/Texture/fx_Ink_A55.uasset",
        "targetSize": 512,
        "rows": 1,
        "cols": 1,
        "blendMode": "alpha",
        "hdrBoost": 1.0,
        "role": "Wuxia ink-wash splatter for calligraphy accents",
    },
    {
        "id": "tex_util_qinggong_streak",
        "category": "utility",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "Trail_w_02",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.0,
        "role": "Qinggong dash wind-streak ribbon",
    },
    {
        "id": "tex_util_telegraph_ring",
        "category": "utility",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "Circle_w_07",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.8,
        "role": "Crisp enemy telegraph / AoE warning ring",
    },
    # --- Shaolin La Han Ban Nhuoc Cong 1:1 Delta (6) ---
    {
        "id": "tex_kim_swastika",
        "category": "element_metal",
        "element": "metal",
        "source": "native_colong",
        "sourceAsset": "swastika",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.55,
        "role": "Golden Buddhist swastika seal for Van Phat Kim Son and Nhu Lai sky palm",
    },
    {
        "id": "tex_kim_decal_seal",
        "category": "element_metal",
        "element": "metal",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/Effects/AdvancedMagicFX17/Textures/T_ky_magicCircle14.uasset",
        "targetSize": 512,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.45,
        "role": "Rotating golden Dharma wheel ground seal for Thiet Bo Sam and Nhu Lai ground zone",
    },
    {
        "id": "tex_hit_flashes_7x4",
        "category": "slash_trail",
        "element": "metal",
        "source": "native_colong",
        "sourceAsset": "Flashes_a_w",
        "targetWidth": 1024,
        "targetHeight": 512,
        "targetSize": 512,
        "rows": 4,
        "cols": 7,
        "blendMode": "additive",
        "hdrBoost": 1.35,
        "role": "Authentic Co Long 7x4 SubUV golden-orange hit starbursts (zero whiteout)",
    },
    {
        "id": "tex_tho_crater_line",
        "category": "element_earth",
        "element": "earth",
        "source": "native_colong",
        "sourceAsset": "Crater_07",
        "targetSize": 512,
        "rows": 1,
        "cols": 1,
        "blendMode": "alpha",
        "hdrBoost": 1.15,
        "role": "Golden-black ground fissure crater decal for Nhu Lai touchdown",
    },
    {
        "id": "tex_fx_caustics_gold",
        "category": "element_metal",
        "element": "metal",
        "source": "native_colong",
        "sourceAsset": "noise_09",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.4,
        "role": "Scrolling golden qi caustics overlay for sky Buddha palm and seals",
    },
    {
        "id": "tex_fx_fog_dust_8x8",
        "category": "utility",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "Fog_01",
        "targetSize": 512,
        "rows": 8,
        "cols": 8,
        "blendMode": "alpha",
        "hdrBoost": 1.0,
        "role": "Co Long 8x8 SubUV grounded punch and shoulder-check sand dust",
    },
    # --- Shaolin #2 Vi Da Phuc Ma Con 1:1 Co Long Staff Textures (10) ---
    {
        "id": "tex_vd_ink_dissolve_noise",
        "category": "slash_trail",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "Noise_05",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "alpha",
        "hdrBoost": 1.0,
        "role": "Voronoi ink-dissolve mask for Co Long 009 and 011 silver-black daoguang arcs",
    },
    {
        "id": "tex_vd_cyclone_flow",
        "category": "slash_trail",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "Trail_W_06",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.25,
        "role": "Silky longitudinal wind-flow streaks for Co Long 009 Vortex2 cyclone funnel",
    },
    {
        "id": "tex_vd_cyclone_smoke",
        "category": "utility",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "Smoke_03",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "alpha",
        "hdrBoost": 1.0,
        "role": "Smooth atmospheric ink-wind mist wrap for Co Long 009 cone and ribbon layers",
    },
    {
        "id": "tex_vd_spin_ribbon",
        "category": "slash_trail",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "Trail_w_04",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.3,
        "role": "Undulating silky wind ribbon for Co Long 011 Twist4 staff-spin vortex",
    },
    {
        "id": "tex_vd_sand_powder_2x2",
        "category": "element_earth",
        "element": "earth",
        "source": "native_colong",
        "sourceAsset": "powder_01",
        "targetSize": 256,
        "rows": 2,
        "cols": 2,
        "blendMode": "additive",
        "hdrBoost": 1.15,
        "role": "Fine golden-tan desert sand particles 2x2 SubUV for Co Long 011 sandstorm",
    },
    {
        "id": "tex_vd_sand_smoke",
        "category": "element_earth",
        "element": "earth",
        "source": "native_colong",
        "sourceAsset": "simpleSmoke1",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "alpha",
        "hdrBoost": 1.0,
        "role": "Warm tan-grey desert dust cloud alpha sprite for Co Long 011 spin storm",
    },
    {
        "id": "tex_vd_hit_flashes_3x3",
        "category": "slash_trail",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "Flashes",
        "targetSize": 256,
        "rows": 3,
        "cols": 3,
        "blendMode": "additive",
        "hdrBoost": 1.35,
        "role": "Stretched 3x3 SubUV anime flash streaks for Co Long 006 and 005 hits",
    },
    {
        "id": "tex_vd_hit_shock_burst",
        "category": "slash_trail",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "shockwave",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.4,
        "role": "Crisp radial starburst shockwave for Co Long 006 hit_shock and 005 air burst",
    },
    {
        "id": "tex_vd_airflow_ring",
        "category": "utility",
        "element": "neutral",
        "source": "native_colong",
        "sourceAsset": "airflow_01",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.3,
        "role": "Concentric smooth airflow ring for Co Long 005 leap and 009 cyclone edge",
    },
    {
        "id": "tex_vd_fluid_wave_lines",
        "category": "element_water",
        "element": "water",
        "source": "native_colong",
        "sourceAsset": "line_w_7",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.35,
        "role": "Radial ripple crest streaks for Co Long 010 ShockWave_fluid_bu_02 no-rock landing",
    },
    # --- Shaolin #3 Nhien Moc Tu Bi Dao (6 alpha-clean 256px textures) ---
    {
        "id": "tex_nm_slash_trail_gold",
        "category": "slash_trail",
        "element": "fire",
        "source": "native_colong",
        "sourceAsset": "Trail_w_08",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.75,
        "postProcess": "nm_slash_trail_gold",
        "assertBorderZero": True,
        "role": "Tapered golden-crimson saber slash trail (border alpha=0) for Nhien Moc combos and waves",
    },
    {
        "id": "tex_nm_fire_blade_aura",
        "category": "element_fire",
        "element": "fire",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/DaJinGangQuan/Texture/21.uasset",
        "secondaryWsAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/DaJinGangQuan/Texture/06.uasset",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.85,
        "postProcess": "nm_fire_blade_aura",
        "assertBorderZero": False,
        "role": "Seamless UV-tiling golden-amber roaring fire sheath wrapping the full 1.20m wp3001a saber blade",
    },
    {
        "id": "tex_nm_buddha_script_ring",
        "category": "element_metal",
        "element": "metal",
        "source": "native_ws",
        "sourceAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/2_YuanYueWanDao/Texture/xZMVW.uasset",
        "secondaryWsAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/DaJinGangQuan/Texture/04.uasset",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.65,
        "postProcess": "nm_buddha_script_ring",
        "assertBorderZero": True,
        "role": "Hollow circular golden Buddhist script halo ring (radial falloff=0 at r>=0.90, 0 square edge)",
    },
    {
        "id": "tex_nm_earth_fissure_gold",
        "category": "element_fire",
        "element": "fire",
        "source": "native_colong",
        "sourceAsset": "Crater_01",
        "secondaryColongAsset": "ground_crack_line",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "alpha",
        "hdrBoost": 1.45,
        "postProcess": "nm_earth_fissure_gold",
        "assertBorderZero": True,
        "role": "Golden-crimson magma ground crack decal with smooth radial fade (border alpha=0) for Khai Thien",
    },
    {
        "id": "tex_nm_x_flash_beam",
        "category": "slash_trail",
        "element": "fire",
        "source": "native_colong",
        "sourceAsset": "daoguang_line_w_07",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 2.1,
        "postProcess": "nm_x_flash_beam",
        "assertBorderZero": True,
        "role": "Razor-sharp tapered golden-crimson slash beam (border alpha=0) for 2-direction X Nhat Thiem",
    },
    {
        "id": "tex_nm_ember_sparks",
        "category": "hit_impact",
        "element": "fire",
        "source": "native_colong",
        "sourceAsset": "MuzzleFlash3",
        "targetSize": 256,
        "rows": 2,
        "cols": 2,
        "blendMode": "additive",
        "hdrBoost": 1.9,
        "postProcess": "nm_ember_sparks",
        "assertBorderZero": True,
        "role": "Crisp 2x2 golden-orange fiery ember sparks (border alpha=0) for saber hits and blade aura",
    },
    {
        "id": "tex_nm_swastika_aura",
        "category": "element_metal",
        "element": "metal",
        "source": "native_colong",
        "sourceAsset": "swastika",
        "secondaryWsAsset": "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/2_YuanYueWanDao/Texture/xZMVW.uasset",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.8,
        "postProcess": "nm_swastika_aura",
        "assertBorderZero": True,
        "maxBytes": 45 * 1024,
        "role": "Sacred Shaolin golden Buddhist swastika + temple mandala ground aura (r>=0.90 alpha=0, border=0)",
    },
    {
        "id": "tex_nm_lotus_petal",
        "category": "element_metal",
        "element": "metal",
        "source": "native_colong",
        "sourceAsset": "petal_pp_01",
        "targetSize": 256,
        "rows": 1,
        "cols": 1,
        "blendMode": "additive",
        "hdrBoost": 1.75,
        "postProcess": "nm_lotus_petal",
        "assertBorderZero": True,
        "maxBytes": 35 * 1024,
        "role": "Sculpted vertical (+Y) luminous golden-amber lotus petal (v=0.12..0.90, border=0) for 5-petal Kim Sat",
    },
]


# ---------------------------------------------------------------------------
# Mesh decoders (UnityPy & UE4.26 PAK) + Canonical Y-up Normalization
# ---------------------------------------------------------------------------
def compute_smooth_normals(pos: np.ndarray, idx: np.ndarray) -> np.ndarray:
    tris = idx.reshape(-1, 3)
    v0 = pos[tris[:, 0]]
    v1 = pos[tris[:, 1]]
    v2 = pos[tris[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    nrm = np.zeros_like(pos, dtype=np.float32)
    np.add.at(nrm, tris[:, 0], fn)
    np.add.at(nrm, tris[:, 1], fn)
    np.add.at(nrm, tris[:, 2], fn)
    lens = np.linalg.norm(nrm, axis=1, keepdims=True)
    return np.where(lens > 1e-6, nrm / np.maximum(lens, 1e-6), np.array([0.0, 1.0, 0.0], dtype=np.float32)).astype(np.float32)


def decode_colong_mesh(mesh_data: Any) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    from UnityPy.export import MeshExporter

    obj_txt = MeshExporter.export_mesh(mesh_data, "obj")
    raw_v: List[Tuple[float, float, float]] = []
    raw_vt: List[Tuple[float, float]] = []
    raw_faces: List[Tuple[Tuple[int, int], Tuple[int, int], Tuple[int, int]]] = []
    for ln in obj_txt.splitlines():
        if ln.startswith("v "):
            p = ln.split()
            # Unity OBJ export negates X for RH; mirror back cleanly so winding stays outward
            raw_v.append((-float(p[1]), float(p[2]), float(p[3])))
        elif ln.startswith("vt "):
            p = ln.split()
            raw_vt.append((float(p[1]), 1.0 - float(p[2])))
        elif ln.startswith("f "):
            toks = ln.split()[1:]
            poly = []
            for tk in toks:
                parts = tk.split("/")
                vi = int(parts[0]) - 1
                ti = int(parts[1]) - 1 if len(parts) > 1 and parts[1] else -1
                poly.append((vi, ti))
            for k in range(1, len(poly) - 1):
                raw_faces.append((poly[0], poly[k + 1], poly[k]))

    v_map: Dict[Tuple[int, int], int] = {}
    out_pos: List[Tuple[float, float, float]] = []
    out_uv: List[Tuple[float, float]] = []
    out_idx: List[int] = []
    for tri in raw_faces:
        for pair in tri:
            if pair not in v_map:
                v_map[pair] = len(out_pos)
                out_pos.append(raw_v[pair[0]])
                out_uv.append(raw_vt[pair[1]] if 0 <= pair[1] < len(raw_vt) else (0.0, 0.0))
            out_idx.append(v_map[pair])

    pos = np.array(out_pos, dtype=np.float32)
    uv = np.array(out_uv, dtype=np.float32)
    idx = np.array(out_idx, dtype=np.uint32)
    return pos, uv, idx


def decode_ws_static_mesh(pak: ws_base.PakReader, pak_key: str) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    ua = pak.read_entry(pak_key)
    ue = pak.read_entry(pak_key.replace(".uasset", ".uexp"))
    if not ua or not ue:
        raise FileNotFoundError(f"WS mesh missing in PAK: {pak_key}")
    pkg = ws_base.UEPackage(ua, ue)
    sm_exs = [ex for ex in pkg.exports if ex["class_name"] == "StaticMesh"]
    if not sm_exs:
        raise ValueError(f"No StaticMesh export in {pak_key}")
    ex = sm_exs[0]
    se = pkg.ue
    s = ex["uexp_offset"]
    e = s + ex["serial_size"]
    _, p = pkg.read_properties(se, s, e)
    has_guid, = struct.unpack_from("<i", se, p)
    p += 4 + (16 if has_guid else 0)
    p += 2
    b_cooked, = struct.unpack_from("<i", se, p)
    p += 4
    if not b_cooked:
        raise ValueError(f"Uncooked StaticMesh: {pak_key}")
    p += 8 + 16
    socks, = struct.unpack_from("<i", se, p)
    p += 4 + socks * 4
    num_lods, = struct.unpack_from("<i", se, p)
    p += 4
    if num_lods <= 0:
        raise ValueError(f"Zero LODs: {pak_key}")
    p += 2
    num_secs, = struct.unpack_from("<i", se, p)
    p += 4 + num_secs * 36 + 14
    _ps, _pnv = struct.unpack_from("<ii", se, p)
    p += 8
    pb_es, pb_cnt = struct.unpack_from("<ii", se, p)
    p += 8
    pos_ue = np.frombuffer(se, dtype="<f4", count=pb_cnt * 3, offset=p).reshape(pb_cnt, 3).copy()
    p += pb_es * pb_cnt
    p += 2
    num_uv, sm_nv, full_uv, _hi_tan = struct.unpack_from("<iiii", se, p)
    p += 16
    tan_es, tan_cnt = struct.unpack_from("<ii", se, p)
    p += 8 + tan_es * tan_cnt
    uv_es, uv_cnt = struct.unpack_from("<ii", se, p)
    p += 8
    if num_uv > 0 and uv_cnt > 0:
        uv_all = np.frombuffer(se, dtype="<f4" if full_uv else "<f2", count=sm_nv * num_uv * 2, offset=p).reshape(
            sm_nv, num_uv, 2
        )
        uv0 = uv_all[:, 0, :].astype(np.float32).copy()
    else:
        uv0 = np.zeros((sm_nv, 2), dtype=np.float32)
    p += uv_es * uv_cnt
    p += 2
    _cs, c_nv = struct.unpack_from("<ii", se, p)
    p += 8
    if c_nv > 0:
        cb_es, cb_cnt = struct.unpack_from("<ii", se, p)
        p += 8 + cb_es * cb_cnt
    b32, = struct.unpack_from("<i", se, p)
    p += 4
    ib_es, ib_cnt = struct.unpack_from("<ii", se, p)
    p += 8
    idx = np.frombuffer(se, dtype="<u4" if b32 else "<u2", count=(ib_cnt * ib_es) // (4 if b32 else 2), offset=p).astype(
        np.uint32
    )
    # Basis transform B: UE4 (ux, uy, uz) cm -> Three.js RH Y-up (uy, uz, -ux) m
    pos_th = np.column_stack([pos_ue[:, 1], pos_ue[:, 2], -pos_ue[:, 0]]).astype(np.float32) * 0.01
    return pos_th, uv0, idx


def rotate_xyz(pos: np.ndarray, rx_deg: float = 0.0, ry_deg: float = 0.0, rz_deg: float = 0.0) -> np.ndarray:
    out = pos.astype(np.float64).copy()
    if rx_deg:
        a = math.radians(rx_deg)
        c, s = math.cos(a), math.sin(a)
        y = out[:, 1] * c - out[:, 2] * s
        z = out[:, 1] * s + out[:, 2] * c
        out[:, 1], out[:, 2] = y, z
    if ry_deg:
        a = math.radians(ry_deg)
        c, s = math.cos(a), math.sin(a)
        x = out[:, 0] * c + out[:, 2] * s
        z = -out[:, 0] * s + out[:, 2] * c
        out[:, 0], out[:, 2] = x, z
    if rz_deg:
        a = math.radians(rz_deg)
        c, s = math.cos(a), math.sin(a)
        x = out[:, 0] * c - out[:, 1] * s
        y = out[:, 0] * s + out[:, 1] * c
        out[:, 0], out[:, 1] = x, y
    return out.astype(np.float32)


def normalize_fx_mesh(pos: np.ndarray, uv: np.ndarray, idx: np.ndarray, mode: str) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    p = pos.astype(np.float32).copy()

    if mode == "slash_wide":
        # Co Long Slash1 stands in XY plane (X~3, Y~4.3, Z~0.4). Lay flat in XZ, bow facing +Z.
        p = rotate_xyz(p, rx_deg=-90.0)
        # Check which horizontal direction the arc bows toward (centroid relative to endpoints)
        cx = 0.5 * (p[:, 0].min() + p[:, 0].max())
        cz = 0.5 * (p[:, 2].min() + p[:, 2].max())
        # Orient concave bow so convex leading edge faces +Z
        mean_x = float(p[:, 0].mean() - cx)
        mean_z = float(p[:, 2].mean() - cz)
        ang = math.degrees(math.atan2(mean_x, mean_z))
        p = rotate_xyz(p, ry_deg=-ang)
        # Center on curvature origin (0, 0, 0) with outer radius = 1.0
        p[:, 1] -= float(p[:, 1].mean())
        p[:, 0] -= 0.5 * (p[:, 0].min() + p[:, 0].max())
        rad = float(np.sqrt(p[:, 0] ** 2 + p[:, 2] ** 2).max()) or 1.0
        p /= rad
        p[:, 2] -= float(p[:, 2].min()) * 0.25

    elif mode == "slash_crescent":
        # WS SM_ARC_003 sits in YZ plane (ext ~ 0, 1.0, 0.87). Tilt 35 deg diagonal cleave facing +Z.
        p -= 0.5 * (p.min(axis=0) + p.max(axis=0))
        rad = float(np.linalg.norm(p, axis=1).max()) or 1.0
        p /= rad
        # Ensure bow points toward +Z
        if float(p[:, 2].mean()) < 0.0:
            p = rotate_xyz(p, ry_deg=180.0)
        p = rotate_xyz(p, rz_deg=32.0)

    elif mode == "thrust_cone":
        # WS SM_Cone01 has cone axis along X (ext 1.0, 2.0, 2.0). Find narrower end (apex) and point +Z.
        p -= 0.5 * (p.min(axis=0) + p.max(axis=0))
        # Determine narrowest axis -> cone axis
        ext = p.max(axis=0) - p.min(axis=0)
        if ext[0] < ext[1] * 0.8 and ext[0] < ext[2] * 0.8:
            # Cone axis is X -> rotate around Y by +90 or -90 to align with +Z
            hi = p[p[:, 0] > 0.25 * ext[0]]
            lo = p[p[:, 0] < -0.25 * ext[0]]
            r_hi = float(np.hypot(hi[:, 1], hi[:, 2]).mean()) if len(hi) else 1.0
            r_lo = float(np.hypot(lo[:, 1], lo[:, 2]).mean()) if len(lo) else 1.0
            p = rotate_xyz(p, ry_deg=-90.0 if r_hi < r_lo else 90.0)
        # Scale length Z to 1.0m (base at z=0, apex at z=+1.0), base radius 0.42m
        zmin, zmax = float(p[:, 2].min()), float(p[:, 2].max())
        p[:, 2] = (p[:, 2] - zmin) / max(1e-5, zmax - zmin)
        rmax = float(np.hypot(p[:, 0], p[:, 1]).max()) or 1.0
        p[:, 0] *= 0.42 / rmax
        p[:, 1] *= 0.42 / rmax

    elif mode == "shockwave_ring":
        # Co Long Slash2 is horizontal 360 deg beveled ring in XZ. Outer R = 1.0, base at y = 0.
        p[:, 0] -= 0.5 * (p[:, 0].min() + p[:, 0].max())
        p[:, 2] -= 0.5 * (p[:, 2].min() + p[:, 2].max())
        p[:, 1] -= float(p[:, 1].min())
        rmax = float(np.hypot(p[:, 0], p[:, 2]).max()) or 1.0
        p /= rmax

    elif mode == "vortex_pillar":
        # WS SM_ky_cylinderBend07 is vertical flared cylinder Y-up. Base at y=0, H=2.0m, base R=1.0m.
        p[:, 0] -= 0.5 * (p[:, 0].min() + p[:, 0].max())
        p[:, 2] -= 0.5 * (p[:, 2].min() + p[:, 2].max())
        p[:, 1] -= float(p[:, 1].min())
        rmax = float(np.hypot(p[:, 0], p[:, 2]).max()) or 1.0
        ymax = float(p[:, 1].max()) or 1.0
        p[:, 0] /= rmax
        p[:, 2] /= rmax
        p[:, 1] = (p[:, 1] / ymax) * 2.0

    elif mode == "shield_dome":
        # Co Long HalfSphere2 is Y-up hemisphere. Base at y=0, R=1.0m, H=1.0m.
        p[:, 0] -= 0.5 * (p[:, 0].min() + p[:, 0].max())
        p[:, 2] -= 0.5 * (p[:, 2].min() + p[:, 2].max())
        p[:, 1] -= float(p[:, 1].min())
        rmax = float(np.hypot(p[:, 0], p[:, 2]).max()) or 1.0
        p /= rmax

    elif mode == "projectile_bolt":
        # WS SM_Jian_004 stands vertically along Y (hilt wider crossguard at one end, tip narrower at other).
        p -= 0.5 * (p.min(axis=0) + p.max(axis=0))
        ymin, ymax = float(p[:, 1].min()), float(p[:, 1].max())
        span = ymax - ymin
        top_verts = p[p[:, 1] > ymax - span * 0.30]
        bot_verts = p[p[:, 1] < ymin + span * 0.30]
        w_top = float(np.hypot(top_verts[:, 0], top_verts[:, 2]).max()) if len(top_verts) else 1.0
        w_bot = float(np.hypot(bot_verts[:, 0], bot_verts[:, 2]).max()) if len(bot_verts) else 1.0
        # Rotate Y-axis blade horizontal onto +Z with sharp tip at +Z
        p = rotate_xyz(p, rx_deg=90.0 if w_top < w_bot else -90.0)
        # Lay wider crossguard flat in XZ (horizon) so readable from telephoto camera
        if (p[:, 1].max() - p[:, 1].min()) > (p[:, 0].max() - p[:, 0].min()):
            p = rotate_xyz(p, rz_deg=90.0)
        p -= 0.5 * (p.min(axis=0) + p.max(axis=0))
        zspan = float(p[:, 2].max() - p[:, 2].min()) or 1.0
        p /= zspan

    elif mode == "buddha_palm_sky":
        # Co Long Hand_004 lies flat in XZ with longest axis along Z.
        # Visually verified orientation: flip 180 deg around X after centering so
        # fingertips point +Z, wrist is at -Z, inner palm faces -Y (downward strike!),
        # and back-of-hand faces +Y. Longest span normalized to 1.0m.
        # In Three.js: Euler (0, yaw, 0) plunges straight downward palm-first along -Y!
        ext = p.max(axis=0) - p.min(axis=0)
        if ext[0] > ext[2]:
            p = rotate_xyz(p, ry_deg=90.0)
        p -= 0.5 * (p.min(axis=0) + p.max(axis=0))
        # Flip 180 deg around Z first if palm thumb/cup points +Y, and ensure fingers point +Z:
        # From verified Hand_004 geometry: native fingers point -Z and palm faces +Y -> rx=180 flips BOTH cleanly!
        zmax, zmin = float(p[:, 2].max()), float(p[:, 2].min())
        hi = p[p[:, 2] > 0.35 * zmax]
        lo = p[p[:, 2] < 0.35 * zmin]
        w_hi = float(hi[:, 0].max() - hi[:, 0].min()) if len(hi) else 0.0
        w_lo = float(lo[:, 0].max() - lo[:, 0].min()) if len(lo) else 0.0
        if w_lo > w_hi:
            p = rotate_xyz(p, ry_deg=180.0)
        # Visually verified: rotate 180 deg around X so fingers -> +Z and inner palm faces -Y downward
        p = rotate_xyz(p, rx_deg=180.0)
        p -= 0.5 * (p.min(axis=0) + p.max(axis=0))
        span = float(np.max(p.max(axis=0) - p.min(axis=0))) or 1.0
        p /= span

    elif mode == "rock_chunk":
        # Centered angular boulder chunk normalized to diameter = 1.0m (radius ~0.5m).
        p -= 0.5 * (p.min(axis=0) + p.max(axis=0))
        span = float(np.max(p.max(axis=0) - p.min(axis=0))) or 1.0
        p /= span

    elif mode == "ring_base_yup":
        # Y-up funnel/cone/twist centered in XZ, base at y=0, outer horizontal radius R=1.0m (preserves aspect ratio).
        p[:, 0] -= 0.5 * (p[:, 0].min() + p[:, 0].max())
        p[:, 2] -= 0.5 * (p[:, 2].min() + p[:, 2].max())
        p[:, 1] -= float(p[:, 1].min())
        rmax = float(np.hypot(p[:, 0], p[:, 2]).max()) or 1.0
        p /= rmax

    elif mode == "ring_center_yup":
        # Y-up horizontal sweeping ring centered in XYZ, outer horizontal radius R=1.0m (preserves aspect ratio).
        p -= 0.5 * (p.min(axis=0) + p.max(axis=0))
        rmax = float(np.hypot(p[:, 0], p[:, 2]).max()) or 1.0
        p /= rmax

    elif mode == "flat_disc_yup":
        # Flat circular disc in XZ at y=0, outer radius R=1.0m.
        p[:, 0] -= 0.5 * (p[:, 0].min() + p[:, 0].max())
        p[:, 2] -= 0.5 * (p[:, 2].min() + p[:, 2].max())
        p[:, 1] = 0.0
        rmax = float(np.hypot(p[:, 0], p[:, 2]).max()) or 1.0
        p /= rmax

    elif mode == "buddha_avatar_yup":
        # WS QianYeRuLai/ren & ShuiMengLuoHan/luohan are Y-up, facing +X -> rotate ry=270 to face +Z.
        # Bottom feet at y=0, centered XZ, normalized upright height H=2.0m.
        p = rotate_xyz(p, ry_deg=270.0)
        p[:, 0] -= 0.5 * (p[:, 0].min() + p[:, 0].max())
        p[:, 2] -= 0.5 * (p[:, 2].min() + p[:, 2].max())
        p[:, 1] -= float(p[:, 1].min())
        h_span = float(p[:, 1].max()) or 1.0
        p *= 2.0 / h_span

    elif mode == "vertical_ring_z":
        # Co Long golden_ring lies in YZ plane (thin X). Rotate ry=+90 -> upright in XY plane facing +Z, R=1.0.
        p = rotate_xyz(p, ry_deg=90.0)
        p -= 0.5 * (p.min(axis=0) + p.max(axis=0))
        rmax = float(np.hypot(p[:, 0], p[:, 1]).max()) or 1.0
        p /= rmax

    elif mode == "wave_crescent_z":
        # Co Long Arc_182 stands tall along Y and bows toward +X. Rotate ry=-90 -> convex cutting edge faces +Z!
        p = rotate_xyz(p, ry_deg=-90.0)
        p -= 0.5 * (p.min(axis=0) + p.max(axis=0))
        # Confirm convex tip points +Z (peak Z vertices near Y=0 should be positive)
        mid_z = p[np.abs(p[:, 1]) < 0.25 * (p[:, 1].max() - p[:, 1].min()), 2]
        if len(mid_z) > 0 and float(mid_z.mean()) < 0.0:
            p = rotate_xyz(p, ry_deg=180.0)
        h_span = float(p[:, 1].max() - p[:, 1].min()) or 1.0
        p *= 2.0 / h_span

    elif mode == "slash_flurry_xz":
        # Co Long Cylinder002 lies flat in XY plane (thin Z). Lay flat in XZ, bow facing +Z, outer R=1.0.
        p = rotate_xyz(p, rx_deg=-90.0)
        p[:, 0] -= 0.5 * (p[:, 0].min() + p[:, 0].max())
        p[:, 1] -= float(p[:, 1].mean())
        p[:, 2] -= 0.5 * (p[:, 2].min() + p[:, 2].max())
        # Point convex apex toward +Z
        if float(p[:, 2].mean()) < 0.0:
            p = rotate_xyz(p, ry_deg=180.0)
        rmax = float(np.hypot(p[:, 0], p[:, 2]).max()) or 1.0
        p /= rmax

    # Ensure clean finite UVs
    uv_clean = np.nan_to_num(uv.astype(np.float32), nan=0.0, posinf=1.0, neginf=0.0)
    nrm = compute_smooth_normals(p, idx)
    return p.astype(np.float32), nrm, uv_clean


def decimate_mesh_with_blender(
    pos: np.ndarray, uv: np.ndarray, idx: np.ndarray, target_tris: int
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    cur_tris = len(idx) // 3
    if cur_tris <= target_tris:
        return pos, uv, idx
    blender_exe = resolve_default_blender()
    if blender_exe is None:
        raise RuntimeError("Blender executable not found for high-poly VFX mesh decimation")
    ratio = max(0.01, min(0.95, float(target_tris) / float(cur_tris)))
    with tempfile.TemporaryDirectory(prefix="hkh_dec_") as tmp:
        tmp_dir = Path(tmp)
        in_obj = tmp_dir / "in.obj"
        out_obj = tmp_dir / "out.obj"
        py_script = tmp_dir / "dec.py"

        # Write OBJ with positions, UVs, and faces (1-based)
        lines = []
        for x, y, z in pos:
            lines.append(f"v {x:.6f} {y:.6f} {z:.6f}")
        for u, v in uv:
            lines.append(f"vt {u:.6f} {1.0 - v:.6f}")
        tris = idx.reshape(-1, 3)
        for a, b, c in tris:
            lines.append(f"f {a + 1}/{a + 1} {b + 1}/{b + 1} {c + 1}/{c + 1}")
        in_obj.write_text("\n".join(lines) + "\n", encoding="utf-8")

        py_script.write_text(
            "\n".join(
                [
                    "import bpy",
                    "bpy.ops.wm.read_factory_settings(use_empty=True)",
                    f"bpy.ops.wm.obj_import(filepath=r'{in_obj}', forward_axis='NEGATIVE_Z', up_axis='Y')",
                    "obj = next(o for o in bpy.data.objects if o.type == 'MESH')",
                    "bpy.context.view_layer.objects.active = obj",
                    "obj.select_set(True)",
                    "mod = obj.modifiers.new('Dec', 'DECIMATE')",
                    "mod.decimate_type = 'COLLAPSE'",
                    f"mod.ratio = {ratio:.6f}",
                    "mod.use_collapse_triangulate = True",
                    "bpy.ops.object.modifier_apply(modifier=mod.name)",
                    "tri = obj.modifiers.new('Tri', 'TRIANGULATE')",
                    "bpy.ops.object.modifier_apply(modifier=tri.name)",
                    f"bpy.ops.wm.obj_export(filepath=r'{out_obj}', export_uv=True, export_normals=False, export_materials=False, forward_axis='NEGATIVE_Z', up_axis='Y')",
                ]
            )
            + "\n",
            encoding="utf-8",
        )
        proc = subprocess.run(
            [str(blender_exe), "-b", "--factory-startup", "-P", str(py_script)],
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode != 0 or not out_obj.is_file():
            raise RuntimeError(f"Blender decimation failed (rc={proc.returncode}): {proc.stderr[-400:]}")

        raw_v: List[Tuple[float, float, float]] = []
        raw_vt: List[Tuple[float, float]] = []
        raw_faces: List[Tuple[Tuple[int, int], Tuple[int, int], Tuple[int, int]]] = []
        for ln in out_obj.read_text(encoding="utf-8").splitlines():
            if ln.startswith("v "):
                parts = ln.split()
                raw_v.append((float(parts[1]), float(parts[2]), float(parts[3])))
            elif ln.startswith("vt "):
                parts = ln.split()
                raw_vt.append((float(parts[1]), 1.0 - float(parts[2])))
            elif ln.startswith("f "):
                toks = ln.split()[1:]
                poly = []
                for tk in toks:
                    sp = tk.split("/")
                    vi = int(sp[0]) - 1
                    ti = int(sp[1]) - 1 if len(sp) > 1 and sp[1] else -1
                    poly.append((vi, ti))
                for k in range(1, len(poly) - 1):
                    raw_faces.append((poly[0], poly[k], poly[k + 1]))

        v_map: Dict[Tuple[int, int], int] = {}
        out_pos: List[Tuple[float, float, float]] = []
        out_uv: List[Tuple[float, float]] = []
        out_idx: List[int] = []
        for tri in raw_faces:
            for pair in tri:
                if pair not in v_map:
                    v_map[pair] = len(out_pos)
                    out_pos.append(raw_v[pair[0]])
                    out_uv.append(raw_vt[pair[1]] if 0 <= pair[1] < len(raw_vt) else (0.0, 0.0))
                out_idx.append(v_map[pair])
        return (
            np.array(out_pos, dtype=np.float32),
            np.array(out_uv, dtype=np.float32),
            np.array(out_idx, dtype=np.uint32),
        )


def write_vfx_glb(out_path: Path, pos: np.ndarray, nrm: np.ndarray, uv: np.ndarray, idx: np.ndarray, name: str) -> int:
    pos_b = np.ascontiguousarray(pos, dtype="<f4").tobytes()
    nrm_b = np.ascontiguousarray(nrm, dtype="<f4").tobytes()
    uv_b = np.ascontiguousarray(uv, dtype="<f4").tobytes()
    use_u16 = int(idx.max()) < 65535
    idx_b = np.ascontiguousarray(idx, dtype="<u2" if use_u16 else "<u4").tobytes()

    bin_buf = bytearray()
    bvs: List[Dict[str, Any]] = []

    def push_bv(data: bytes, target: int) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        off = len(bin_buf)
        bin_buf.extend(data)
        bvs.append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return len(bvs) - 1

    bv_pos = push_bv(pos_b, 34962)
    bv_nrm = push_bv(nrm_b, 34962)
    bv_uv = push_bv(uv_b, 34962)
    bv_idx = push_bv(idx_b, 34963)
    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    gltf = {
        "asset": {"version": "2.0", "generator": "hkh-extract-native-vfx-pack"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": name}],
        "materials": [
            {
                "name": f"{name}_fx_mat",
                "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "metallicFactor": 0.0, "roughnessFactor": 1.0},
                "alphaMode": "BLEND",
                "doubleSided": True,
            }
        ],
        "meshes": [
            {
                "name": name,
                "primitives": [
                    {
                        "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                        "indices": 3,
                        "material": 0,
                    }
                ],
            }
        ],
        "accessors": [
            {
                "bufferView": bv_pos,
                "componentType": 5126,
                "count": len(pos),
                "type": "VEC3",
                "min": [float(x) for x in pos.min(axis=0)],
                "max": [float(x) for x in pos.max(axis=0)],
            },
            {"bufferView": bv_nrm, "componentType": 5126, "count": len(nrm), "type": "VEC3"},
            {"bufferView": bv_uv, "componentType": 5126, "count": len(uv), "type": "VEC2"},
            {"bufferView": bv_idx, "componentType": 5123 if use_u16 else 5125, "count": len(idx), "type": "SCALAR"},
        ],
        "bufferViews": bvs,
        "buffers": [{"byteLength": len(bin_buf)}],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    header = struct.pack("<III", 0x46546C67, 2, total_len)
    chunk0 = struct.pack("<II", len(json_bytes), 0x4E4F534A) + json_bytes
    chunk1 = struct.pack("<II", len(bin_buf), 0x004E4942) + bytes(bin_buf)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(header + chunk0 + chunk1)
    return total_len


# ---------------------------------------------------------------------------
# Texture Preparation (clean 256-512px RGBA/RGB PNG for Additive & Alpha shaders)
# ---------------------------------------------------------------------------
def decode_ws_texture(pak: ws_base.PakReader, pak_key: str) -> Image.Image:
    ua = pak.read_entry(pak_key)
    ue = pak.read_entry(pak_key.replace(".uasset", ".uexp"))
    if not ua or not ue:
        raise FileNotFoundError(f"WS texture missing in PAK: {pak_key}")
    ub = pak.read_entry(pak_key.replace(".uasset", ".ubulk"))
    pkg = ws_base.UEPackage(ua, ue, ub)
    tex_exs = [x for x in pkg.exports if x["class_name"] == "Texture2D"]
    if not tex_exs:
        raise ValueError(f"No Texture2D export in {pak_key}")
    decoded = ws_base.decode_texture2d_export(pkg, tex_exs[0], pkg.ub)
    if decoded is None:
        raise ValueError(f"Failed decoding WS texture: {pak_key}")
    rgba, _pf, _w, _h = decoded
    return Image.fromarray(rgba, mode="RGBA")


def smoothstep_np(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def make_seamless_tile_2d(arr: np.ndarray) -> np.ndarray:
    # Exact 4-quadrant separable raised-cosine periodic blend: weights sum identically to 1.0 everywhere (zero U/V seams).
    h, w = arr.shape[:2]
    ys = np.linspace(0.0, 2.0 * math.pi, h, endpoint=False, dtype=np.float32)
    xs = np.linspace(0.0, 2.0 * math.pi, w, endpoint=False, dtype=np.float32)
    wy0 = 0.5 - 0.5 * np.cos(ys)[:, None]
    wy1 = 1.0 - wy0
    wx0 = 0.5 - 0.5 * np.cos(xs)[None, :]
    wx1 = 1.0 - wx0
    a00 = arr
    a01 = np.roll(arr, w // 2, axis=1)
    a10 = np.roll(arr, h // 2, axis=0)
    a11 = np.roll(a10, w // 2, axis=1)
    if arr.ndim == 3:
        return (
            a00 * (wy0 * wx0)[:, :, None]
            + a01 * (wy0 * wx1)[:, :, None]
            + a10 * (wy1 * wx0)[:, :, None]
            + a11 * (wy1 * wx1)[:, :, None]
        )
    return a00 * (wy0 * wx0) + a01 * (wy0 * wx1) + a10 * (wy1 * wx0) + a11 * (wy1 * wx1)


def assert_border_alpha_zero(im: Image.Image, tex_id: str) -> None:
    arr = np.asarray(im.convert("RGBA"), dtype=np.uint8)
    alpha = arr[:, :, 3]
    bmax = int(max(alpha[0, :].max(), alpha[-1, :].max(), alpha[:, 0].max(), alpha[:, -1].max()))
    if bmax != 0:
        raise ValueError(f"Texture {tex_id} failed border alpha==0 invariant (border max alpha={bmax})")


def apply_nm_texture_postprocess(
    im: Image.Image,
    mode: str,
    target_w: int,
    target_h: int,
    secondary_im: Optional[Image.Image] = None,
) -> Image.Image:
    base = np.asarray(im.convert("RGBA").resize((target_w, target_h), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    sec = (
        np.asarray(secondary_im.convert("RGBA").resize((target_w, target_h), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
        if secondary_im is not None
        else None
    )
    yy, xx = np.mgrid[0:target_h, 0:target_w].astype(np.float32)
    nx = (xx + 0.5) / float(target_w) * 2.0 - 1.0
    ny = (yy + 0.5) / float(target_h) * 2.0 - 1.0
    rr = np.sqrt(nx * nx + ny * ny)

    if mode == "nm_slash_trail_gold":
        # Crisp tapered golden-crimson saber slash trail from Co Long Trail_w_08 (strict border alpha=0).
        luma = np.clip(np.max(base[:, :, :3], axis=2) * base[:, :, 3], 0.0, 1.0)
        luma = np.power(luma, 0.85)
        edge_x = smoothstep_np(0.96, 0.62, np.abs(nx))
        edge_y = smoothstep_np(0.92, 0.35, np.abs(ny))
        intensity = np.clip(luma * edge_x * edge_y * 1.25, 0.0, 1.0)
        # Luminous white-gold core -> amber mid -> warm crimson edge
        r = np.clip(intensity * 1.30, 0.0, 1.0)
        g = np.clip(np.power(intensity, 1.15) * 1.08, 0.0, 1.0)
        b = np.clip(np.power(intensity, 2.20) * 0.82, 0.0, 1.0)
        a = np.where(intensity < 0.015, 0.0, intensity)
        out = np.stack([r, g, b, a], axis=2)

    elif mode == "nm_fire_blade_aura":
        # Seamless U+V tiling roaring golden-amber flame energy for wrapping the full 1.20m wp3001a blade!
        flame_luma = make_seamless_tile_2d(np.max(base[:, :, :3], axis=2))
        plasma_raw = sec[:, :, :3] if sec is not None else np.stack([flame_luma, flame_luma * 0.65, flame_luma * 0.15], axis=2)
        plasma = make_seamless_tile_2d(plasma_raw)
        plasma_luma = np.max(plasma, axis=2)
        comb = np.clip(flame_luma * 0.68 + plasma_luma * 0.55, 0.0, 1.0)
        # Re-normalize contrast after periodic blend so flame tongues stay rich and dark gaps stay pure black
        p15, p96 = float(np.percentile(comb, 15)), float(np.percentile(comb, 96))
        comb = smoothstep_np(p15, max(p96, p15 + 0.05), comb)
        r = np.clip(comb * 1.35 + plasma[:, :, 0] * comb * 0.20, 0.0, 1.0)
        g = np.clip(np.power(comb, 1.25) * 1.02 + plasma[:, :, 1] * comb * 0.14, 0.0, 1.0)
        b = np.clip(np.power(comb, 2.55) * 0.68, 0.0, 1.0)
        out = np.stack([r, g, b, comb], axis=2)

    elif mode == "nm_buddha_script_ring":
        # Hollow circular golden Buddhist script halo (radial falloff = 0 at r >= 0.90, hollow center!).
        rgb = base[:, :, :3]
        src_luma = np.max(rgb, axis=2) * base[:, :, 3]
        # Hollow out inner opaque disc (keep crisp script ring at r in [0.40..0.88]!)
        inner_hollow = smoothstep_np(0.28, 0.44, rr)
        outer_fade = smoothstep_np(0.90, 0.78, rr)
        # Optional subtle radiant rays from DaJinGangQuan/04 in outer halo band
        ray_add = np.zeros_like(src_luma)
        if sec is not None:
            ray_luma = np.max(sec[:, :, :3], axis=2)
            ray_add = ray_luma * smoothstep_np(0.32, 0.52, rr) * smoothstep_np(0.90, 0.72, rr) * 0.45
        ring_mask = inner_hollow * outer_fade
        ring_val = np.clip(src_luma * ring_mask * 1.35 + ray_add, 0.0, 1.0)
        ring_val = np.where(rr >= 0.90, 0.0, ring_val)
        r = np.clip(ring_val * 1.28, 0.0, 1.0)
        g = np.clip(np.power(ring_val, 1.08) * 1.02, 0.0, 1.0)
        b = np.clip(np.power(ring_val, 2.00) * 0.48, 0.0, 1.0)
        a = np.where(ring_val < 0.015, 0.0, ring_val)
        out = np.stack([r, g, b, a], axis=2)

    elif mode == "nm_earth_fissure_gold":
        # Dark charred fissure crater + razor-crisp incandescent golden-crimson magma veins, smooth radial fade to 0 by r=0.90.
        crater_a = base[:, :, 3]
        crater_luma = np.mean(base[:, :, :3], axis=2)
        radial = smoothstep_np(0.90, 0.58, rr)
        # Crater_01 rock body sits at luma 0.06..0.16; deepest fracture crevices live at luma <= 0.045!
        vein_crater = smoothstep_np(0.052, 0.010, crater_luma) * smoothstep_np(0.45, 0.88, crater_a) * smoothstep_np(0.84, 0.28, rr)
        vein_core = vein_crater
        if sec is not None:
            # Overlay crossed ground_crack_line (0 deg, 60 deg, 120 deg) as glowing golden fracture branches!
            sec_pil = secondary_im.convert("RGBA").resize((target_w, target_h), Image.Resampling.LANCZOS)
            crack_acc = np.zeros((target_h, target_w), dtype=np.float32)
            for ang, weight in ((0.0, 0.90), (60.0, 0.75), (120.0, 0.75)):
                rot_arr = np.asarray(sec_pil.rotate(ang, resample=Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
                rot_l = np.max(rot_arr[:, :, :3], axis=2) * rot_arr[:, :, 3]
                crack_acc = np.maximum(crack_acc, smoothstep_np(0.16, 0.58, rot_l) * weight)
            vein_core = np.clip(np.maximum(vein_core, crack_acc * smoothstep_np(0.86, 0.25, rr)), 0.0, 1.0)
        # Subtle dark obsidian charred stone ring + bright molten gold-crimson fissures
        char_alpha = np.clip(crater_a * radial * 0.62, 0.0, 1.0)
        glow = np.clip(vein_core * radial * 1.25, 0.0, 1.0)
        # Blend obsidian dark rock under glowing molten cracks (high contrast, zero solid yellow pancake!)
        rock_r, rock_g, rock_b = 0.07, 0.035, 0.025
        magma_r = np.clip(glow * 1.35, 0.0, 1.0)
        magma_g = np.clip(np.power(glow, 1.35) * 0.96, 0.0, 1.0)
        magma_b = np.clip(np.power(glow, 2.80) * 0.38, 0.0, 1.0)
        r = np.clip(rock_r * (1.0 - glow) + magma_r, 0.0, 1.0)
        g = np.clip(rock_g * (1.0 - glow) + magma_g, 0.0, 1.0)
        b = np.clip(rock_b * (1.0 - glow) + magma_b, 0.0, 1.0)
        a = np.clip(np.maximum(char_alpha, np.power(glow, 0.80)), 0.0, 1.0)
        a = np.where((rr >= 0.90) | (a < 0.02), 0.0, a)
        out = np.stack([r, g, b, a], axis=2)

    elif mode == "nm_x_flash_beam":
        # Razor-sharp luminous golden-crimson tip-to-tip beam from daoguang_line_w_07 (strict border alpha=0).
        luma = np.clip(np.max(base[:, :, :3], axis=2) * base[:, :, 3], 0.0, 1.0)
        taper_x = smoothstep_np(0.96, 0.55, np.abs(nx))
        taper_y = smoothstep_np(0.88, 0.12, np.abs(ny))
        # Add clean glowing horizontal core boost so the X slash reads crisply at telephoto distance
        core_line = np.exp(-((ny * 8.5) ** 2)) * np.exp(-((nx * 1.45) ** 2)) * 0.55
        val = np.clip((luma * 1.35 + core_line) * taper_x * taper_y, 0.0, 1.0)
        r = np.clip(val * 1.35, 0.0, 1.0)
        g = np.clip(np.power(val, 1.15) * 1.08, 0.0, 1.0)
        b = np.clip(np.power(val, 2.35) * 0.78, 0.0, 1.0)
        a = np.where(val < 0.015, 0.0, val)
        out = np.stack([r, g, b, a], axis=2)

    elif mode == "nm_ember_sparks":
        # Crisp 2x2 golden-orange fiery ember sparks from MuzzleFlash3 with strictly zero outer & cell borders.
        luma = np.clip(np.max(base[:, :, :3], axis=2) * base[:, :, 3], 0.0, 1.0)
        # Per-quadrant local coords in [-1, 1] so every 2x2 cell fades cleanly before its edges!
        lx = ((xx % (target_w // 2)) + 0.5) / float(target_w // 2) * 2.0 - 1.0
        ly = ((yy % (target_h // 2)) + 0.5) / float(target_h // 2) * 2.0 - 1.0
        cell_fade = smoothstep_np(0.94, 0.72, np.maximum(np.abs(lx), np.abs(ly)))
        val = np.clip(luma * cell_fade * 1.30, 0.0, 1.0)
        r = np.clip(val * 1.35, 0.0, 1.0)
        g = np.clip(np.power(val, 1.20) * 1.02, 0.0, 1.0)
        b = np.clip(np.power(val, 2.50) * 0.58, 0.0, 1.0)
        a = np.where(val < 0.015, 0.0, val)
        out = np.stack([r, g, b, a], axis=2)

    elif mode == "nm_swastika_aura":
        # Authentic Shaolin calligraphic Buddhist swastika (Co Long) + ornate golden mandala halo (WS xZMVW), 0 at r>=0.90.
        raw_sw = np.asarray(im.convert("RGBA"), dtype=np.float32) / 255.0
        sw_l = np.max(raw_sw[:, :, :3], axis=2)
        ys_sw, xs_sw = np.where(sw_l > 0.14)
        y0, y1 = int(ys_sw.min()), int(ys_sw.max()) + 1
        x0, x1 = int(xs_sw.min()), int(xs_sw.max()) + 1
        crop_sw = im.convert("L").crop((x0, y0, x1, y1))
        # Fit centered cleanly inside r <= 0.38 with balanced temple breathing room inside inner ring
        sw_dim = int(round(min(target_w, target_h) * 0.34))
        side_max = max(crop_sw.width, crop_sw.height)
        sq = Image.new("L", (side_max, side_max), 0)
        sq.paste(crop_sw, ((side_max - crop_sw.width) // 2, (side_max - crop_sw.height) // 2))
        sq_resized = sq.resize((sw_dim, sw_dim), Image.Resampling.LANCZOS)
        sw_canvas = Image.new("L", (target_w, target_h), 0)
        sw_canvas.paste(sq_resized, ((target_w - sw_dim) // 2, (target_h - sw_dim) // 2))
        sw_raw = np.asarray(sw_canvas, dtype=np.float32) / 255.0
        sw_core = smoothstep_np(0.28, 0.68, sw_raw)
        sw_glow_im = Image.fromarray(np.clip(np.round(sw_core * 255.0), 0, 255).astype(np.uint8), mode="L").filter(
            ImageFilter.GaussianBlur(radius=2.2)
        )
        sw_glow = np.asarray(sw_glow_im, dtype=np.float32) / 255.0

        # Bold regal inner golden temple circle + crisp 8-petal lotus collar framing the swastika
        theta = np.arctan2(ny, nx)
        inner_ring = np.exp(-(((rr - 0.452) / 0.016) ** 2)) * 0.98
        lotus_r = 0.484 + 0.024 * np.abs(np.cos(4.0 * theta))
        lotus_collar = np.exp(-(((rr - lotus_r) / 0.013) ** 2)) * 0.56

        # Outer ornate Buddhist scripture mandala ring from WS xZMVW scaled 1.12x to sit snugly in r=0.50..0.84
        halo_val = np.zeros((target_h, target_w), dtype=np.float32)
        if secondary_im is not None:
            sec_w = int(round(target_w * 1.12))
            sec_h = int(round(target_h * 1.12))
            sec_up = secondary_im.convert("RGBA").resize((sec_w, sec_h), Image.Resampling.LANCZOS)
            ox = (sec_w - target_w) // 2
            oy = (sec_h - target_h) // 2
            sec_crop = np.asarray(sec_up.crop((ox, oy, ox + target_w, oy + target_h)), dtype=np.float32) / 255.0
            sec_l = np.max(sec_crop[:, :, :3], axis=2) * sec_crop[:, :, 3]
            sec_clean = smoothstep_np(0.28, 0.64, sec_l)
            halo_band = smoothstep_np(0.49, 0.55, rr) * smoothstep_np(0.87, 0.80, rr)
            halo_val = sec_clean * halo_band * 1.15
        outer_ring = np.exp(-(((rr - 0.846) / 0.016) ** 2)) * 0.95 * smoothstep_np(0.90, 0.865, rr)
        outer_fade = smoothstep_np(0.90, 0.855, rr)

        core = np.clip(np.maximum.reduce([sw_core * 1.05, inner_ring, lotus_collar, halo_val, outer_ring]), 0.0, 1.0)
        val = np.clip(np.maximum(core, sw_glow * 0.48) * outer_fade, 0.0, 1.0)
        val = np.where((rr >= 0.90) | (val < 0.06), 0.0, val)
        # Clean 32-level golden ramp keeps silky additive glow while staying crisp RGBA32 <= 45KB
        val = np.round(val * 32.0) / 32.0
        # Rich Shaolin imperial gold: warm white-gold core (#ffe98a) -> deep amber-gold (#ff9c18)
        r = np.where(val > 0.0, np.clip(val * 1.32, 0.0, 1.0), 0.0)
        g = np.where(val > 0.0, np.clip(np.power(val, 1.18) * 0.96, 0.0, 1.0), 0.0)
        b = np.where(val > 0.0, np.clip(np.power(val, 2.45) * 0.46, 0.0, 1.0), 0.0)
        out = np.stack([r, g, b, val], axis=2)

    elif mode == "nm_lotus_petal":
        # Sculpted vertical (+Y) luminous golden-amber sacred lotus petal (base v=0.12 -> tip v=0.90, border=0).
        raw_p = np.asarray(im.convert("RGBA"), dtype=np.float32) / 255.0
        ys_p, xs_p = np.where(raw_p[:, :, 3] > 0.04)
        y0, y1 = int(ys_p.min()), int(ys_p.max()) + 1
        x0, x1 = int(xs_p.min()), int(xs_p.max()) + 1
        crop_p = im.convert("RGBA").crop((x0, y0, x1, y1))
        # Fit base at v=0.12 (y=225) and tip at v=0.90 (y=26), centered on u=0.50
        y_top = int(round(target_h * 0.10))
        y_bot = int(round(target_h * 0.88))
        petal_h = y_bot - y_top
        petal_w = int(round(target_w * 0.44))
        fitted = crop_p.resize((petal_w, petal_h), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
        canvas.paste(fitted, ((target_w - petal_w) // 2, y_top))
        p_arr = np.asarray(canvas, dtype=np.float32) / 255.0
        # Harmonize bilateral symmetry while keeping organic petal veins
        p_arr = 0.65 * p_arr + 0.35 * p_arr[:, ::-1, :]

        p_alpha = smoothstep_np(0.06, 0.68, p_arr[:, :, 3])
        p_luma = np.mean(p_arr[:, :, :3], axis=2)
        p_luma_im = Image.fromarray(np.clip(np.round(p_luma * 255.0), 0, 255).astype(np.uint8), mode="L")
        p_blur = np.asarray(p_luma_im.filter(ImageFilter.GaussianBlur(radius=5.0)), dtype=np.float32) / 255.0
        veins = np.clip((p_luma - p_blur) * 4.2 + 0.52, 0.0, 1.0)

        a_blur_im = Image.fromarray(np.clip(np.round(p_alpha * 255.0), 0, 255).astype(np.uint8), mode="L").filter(
            ImageFilter.GaussianBlur(radius=3.5)
        )
        a_blur = np.asarray(a_blur_im, dtype=np.float32) / 255.0
        rim = np.clip((p_alpha - np.minimum(p_alpha, a_blur * 0.94)) * 3.6, 0.0, 1.0) * p_alpha

        # Vertical gradient t_v=0.0 at base (v=0.12) -> t_v=1.0 at pointed tip (v=0.90)
        t_v = np.clip((float(y_bot) - yy) / max(float(petal_h), 1.0), 0.0, 1.0)
        midrib = np.exp(-((nx / 0.060) ** 2)) * smoothstep_np(0.05, 0.24, t_v) * smoothstep_np(0.98, 0.72, t_v) * 0.24
        body = (0.56 + 0.30 * veins + midrib) * (0.76 + 0.26 * t_v)
        intensity = np.clip((body + rim * 0.44 + (t_v ** 2.2) * 0.16) * p_alpha, 0.0, 1.0)
        intensity = np.where((p_alpha < 0.025) | (intensity < 0.025), 0.0, intensity)

        # Warm golden gradient: deep amber base (#ff8a18) -> luminous celestial gold tip (#ffe57a)
        col_r = np.ones_like(t_v)
        col_g = 0.541 + (0.898 - 0.541) * np.power(t_v, 0.85)
        col_b = 0.094 + (0.478 - 0.094) * np.power(t_v, 1.15)
        hi = smoothstep_np(0.76, 1.0, intensity) * 0.24
        r = np.where(intensity > 0.0, np.clip(col_r * intensity + hi, 0.0, 1.0), 0.0)
        g = np.where(intensity > 0.0, np.clip(col_g * intensity + hi * 0.95, 0.0, 1.0), 0.0)
        b = np.where(intensity > 0.0, np.clip(col_b * intensity + hi * 0.78, 0.0, 1.0), 0.0)
        out = np.stack([r, g, b, intensity], axis=2)

    else:
        out = base

    # Enforce strict zero on 1px outer frame for all non-tiling modes
    if mode != "nm_fire_blade_aura":
        out[0, :, :] = 0.0
        out[-1, :, :] = 0.0
        out[:, 0, :] = 0.0
        out[:, -1, :] = 0.0

    return Image.fromarray(np.clip(np.round(out * 255.0), 0, 255).astype(np.uint8), mode="RGBA")


def prepare_fx_texture(
    im: Image.Image, target_w: int, blend_mode: str, target_h: int = 0
) -> Image.Image:
    th = target_h if target_h > 0 else target_w
    rgba = im.convert("RGBA")
    if rgba.width != target_w or rgba.height != th:
        rgba = rgba.resize((target_w, th), Image.Resampling.LANCZOS)
    arr = np.asarray(rgba, dtype=np.float32)
    if blend_mode == "additive":
        # Multiply RGB by alpha so transparent areas are strictly pure black (0,0,0) for clean AdditiveBlending
        a_norm = arr[:, :, 3:4] / 255.0
        rgb_pre = arr[:, :, :3] * a_norm
        # Derive clean alpha from max channel luminance so shaders work with both Additive and Alpha fallback
        luma_a = np.max(rgb_pre, axis=2, keepdims=True)
        out = np.concatenate([rgb_pre, luma_a], axis=2)
        return Image.fromarray(np.clip(np.round(out), 0, 255).astype(np.uint8), mode="RGBA")
    # Alpha mode: preserve straight alpha, clean zero-alpha RGB noise
    mask = arr[:, :, 3] < 4
    arr[mask, 3] = 0
    return Image.fromarray(np.clip(np.round(arr), 0, 255).astype(np.uint8), mode="RGBA")


# ---------------------------------------------------------------------------
# Visual Proof Sheet Renderer (7 3D Meshes Wireframe+Shaded + 30 Textures)
# ---------------------------------------------------------------------------
def load_ui_font(size: int, bold: bool = False):
    cands = (
        [r"C:\Windows\Fonts\segoeuib.ttf", r"C:\Windows\Fonts\arialbd.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
        if bold
        else [r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
    )
    for p in cands:
        if Path(p).is_file():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def render_mesh_tile(pos: np.ndarray, idx: np.ndarray, size: int = 220, source: str = "native_colong") -> Image.Image:
    im = Image.new("RGB", (size, size), (14, 18, 28))
    dr = ImageDraw.Draw(im)
    # Subtle grid crosshair
    dr.line([(0, size // 2), (size, size // 2)], fill=(24, 32, 48))
    dr.line([(size // 2, 0), (size // 2, size)], fill=(24, 32, 48))

    c = 0.5 * (pos.min(axis=0) + pos.max(axis=0))
    vv = pos - c
    span = float(np.max(np.abs(vv))) or 1.0
    vv = vv / span

    az, el = math.radians(34.0), math.radians(26.0)
    ca, sa, ce, se = math.cos(az), math.sin(az), math.cos(el), math.sin(el)
    x1 = vv[:, 0] * ca + vv[:, 2] * sa
    z1 = -vv[:, 0] * sa + vv[:, 2] * ca
    y2 = vv[:, 1] * ce - z1 * se
    z2 = vv[:, 1] * se + z1 * ce
    px = (x1 * 0.40 + 0.5) * size
    py = (-y2 * 0.40 + 0.5) * size

    tris = idx.reshape(-1, 3)
    v0 = pos[tris[:, 0]]
    v1 = pos[tris[:, 1]]
    v2 = pos[tris[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    fn_len = np.linalg.norm(fn, axis=1, keepdims=True)
    fn = fn / np.maximum(fn_len, 1e-6)
    ldir = np.array([0.45, 0.78, 0.42], dtype=np.float32)
    ldir /= np.linalg.norm(ldir)
    ndotl = np.clip(np.abs(fn @ ldir), 0.18, 1.0)

    is_ws = source == "native_ws"
    base_col = np.array([224, 168, 72] if is_ws else [76, 178, 224], dtype=np.float32)
    wire_col = (255, 224, 150) if is_ws else (154, 236, 255)

    order = np.argsort(z2[tris].mean(axis=1))
    for ti in order:
        t = tris[ti]
        shade = (base_col * (0.30 + 0.70 * float(ndotl[ti]))).astype(int)
        poly = [(float(px[t[0]]), float(py[t[0]])), (float(px[t[1]]), float(py[t[1]])), (float(px[t[2]]), float(py[t[2]]))]
        dr.polygon(poly, fill=(int(shade[0]), int(shade[1]), int(shade[2])), outline=wire_col)
    return im


def render_preview_sheet(
    preview_path: Path,
    mesh_records: List[Dict[str, Any]],
    mesh_geoms: Dict[str, Tuple[np.ndarray, np.ndarray]],
    tex_records: List[Dict[str, Any]],
    out_root: Path,
    total_pack_bytes: int,
) -> None:
    w = 2160
    margin = 24
    f_title = load_ui_font(28, True)
    f_sub = load_ui_font(16, False)
    f_sec = load_ui_font(19, True)
    f_lbl = load_ui_font(15, True)
    f_sm = load_ui_font(13, False)

    # Section 1 meshes grid: up to 5 per row so expanded mesh sets stay large and legible
    m_cols = min(len(mesh_records), 5) if len(mesh_records) > 7 else max(1, len(mesh_records))
    m_rows = (len(mesh_records) + m_cols - 1) // m_cols
    m_gap = 12
    m_card_w = (w - margin * 2 - (m_cols - 1) * m_gap) // m_cols
    m_tile = min(220, m_card_w - 16)
    m_card_h = m_tile + 78

    # Section 2 textures grid in 6 columns
    t_cols = 6
    t_gap = 14
    t_card_w = (w - margin * 2 - (t_cols - 1) * t_gap) // t_cols
    t_tile = 176
    t_card_h = t_tile + 78
    t_rows = (len(tex_records) + t_cols - 1) // t_cols

    total_h = 96 + 44 + m_rows * (m_card_h + 12) + 28 + 44 + t_rows * (t_card_h + 12) + 48
    canvas = Image.new("RGB", (w, total_h), (12, 16, 24))
    dr = ImageDraw.Draw(canvas)

    # Header
    dr.rectangle([0, 0, w, 86], fill=(22, 28, 42))
    dr.line([0, 85, w, 85], fill=(64, 82, 114), width=2)
    dr.text(
        (margin, 14),
        f"HIEP KHACH HANH -- NATIVE 3D VFX PACK PROOF ({len(mesh_records)} MESHES + {len(tex_records)} HDR TEXTURES)",
        fill=(248, 240, 212),
        font=f_title,
    )
    dr.text(
        (margin, 50),
        f"Output: public/assets/ws3d/vfx/  |  Total Pack Size: {total_pack_bytes / (1024 * 1024):.2f} MB (< 8 MB)  |  Cyan Wire = Co Long  |  Gold Wire = Wandering Sword",
        fill=(176, 196, 224),
        font=f_sub,
    )

    # Section 1: Native 3D FX Meshes
    y = 98
    dr.rounded_rectangle([margin, y, w - margin, y + 34], radius=5, fill=(28, 38, 56))
    dr.rectangle([margin, y, margin + 7, y + 34], fill=(64, 178, 232))
    dr.text((margin + 18, y + 6), f"1. {len(mesh_records)} NATIVE 3D FX MESHES (meshes/*.glb -- Normalized Y-Up, <= 800 tris, Clean UVs, Wireframe + Shaded)", fill=(240, 246, 255), font=f_sec)
    y += 42

    for i, rec in enumerate(mesh_records):
        mc, mr = i % m_cols, i // m_cols
        cx = margin + mc * (m_card_w + m_gap)
        cy = y + mr * (m_card_h + 12)
        dr.rounded_rectangle([cx, cy, cx + m_card_w, cy + m_card_h], radius=7, fill=(20, 25, 36), outline=(56, 72, 98))
        pos, idx = mesh_geoms[rec["id"]]
        tile = render_mesh_tile(pos, idx, m_tile, rec["source"])
        tx_m = cx + (m_card_w - m_tile) // 2
        canvas.paste(tile, (tx_m, cy + 8))
        dr.rectangle([tx_m, cy + 8, tx_m + m_tile, cy + 8 + m_tile], outline=(76, 94, 128))
        src_tag = "WS" if rec["source"] == "native_ws" else "CL"
        tag_col = (212, 146, 36) if src_tag == "WS" else (42, 148, 196)
        dr.rounded_rectangle([tx_m + 4, cy + 12, tx_m + 36, cy + 30], radius=3, fill=tag_col)
        dr.text((tx_m + 10, cy + 13), src_tag, fill=(255, 252, 240), font=f_sm)
        dr.text((cx + 10, cy + m_tile + 14), rec["id"], fill=(248, 248, 255), font=f_lbl)
        dr.text((cx + 10, cy + m_tile + 35), f"{rec['tris']} tris | {rec['verts']} v | {rec['bytes'] // 1024} KB", fill=(162, 212, 248), font=f_sm)
        dr.text((cx + 10, cy + m_tile + 53), f"Src: {rec['sourceName'][:28]}", fill=(156, 174, 202), font=f_sm)

    # Section 2: Curated Native Linear HDR FX Textures
    y += m_rows * (m_card_h + 12) + 24
    dr.rounded_rectangle([margin, y, w - margin, y + 34], radius=5, fill=(28, 38, 56))
    dr.rectangle([margin, y, margin + 7, y + 34], fill=(224, 152, 42))
    dr.text((margin + 18, y + 6), f"2. {len(tex_records)} CURATED NATIVE LINEAR HDR FX TEXTURES (textures/*.png -- Slash/Trail, 5 Wu Xing Elements/Sects, Utility)", fill=(240, 246, 255), font=f_sec)
    y += 42

    elem_tints = {
        "metal": (255, 214, 118),
        "earth": (244, 198, 110),
        "fire": (255, 134, 68),
        "water": (122, 210, 255),
        "wood": (118, 242, 148),
        "neutral": (228, 242, 255),
    }

    for i, rec in enumerate(tex_records):
        c, r = i % t_cols, i // t_cols
        cx = margin + c * (t_card_w + t_gap)
        cy = y + r * (t_card_h + 12)
        dr.rounded_rectangle([cx, cy, cx + t_card_w, cy + t_card_h], radius=7, fill=(20, 25, 36), outline=(56, 72, 98))

        tex_im = Image.open(out_root / rec["file"]).convert("RGBA")
        # For SubUV sheets > 1x1, show full sheet on left half and zoomed active cell on right half!
        tx = cx + (t_card_w - t_tile) // 2
        ty = cy + 10
        bg = Image.new("RGB", (t_tile, t_tile), (10, 14, 22))
        if rec["rows"] > 1 or rec["cols"] > 1:
            # Pick the brightest non-empty SubUV cell automatically for crisp proof preview
            cw = tex_im.width // rec["cols"]
            ch = tex_im.height // rec["rows"]
            best_cell = None
            best_score = -1.0
            for ci in range(rec["rows"] * rec["cols"]):
                pc, pr = ci % rec["cols"], ci // rec["cols"]
                cand = tex_im.crop((pc * cw, pr * ch, (pc + 1) * cw, (pr + 1) * ch))
                arr_c = np.asarray(cand, dtype=np.float32)
                score = float((arr_c[:, :, :3].mean(axis=2) * (arr_c[:, :, 3] / 255.0)).mean())
                if score > best_score:
                    best_score = score
                    best_cell = cand
            cell = (best_cell or tex_im.crop((0, 0, cw, ch))).resize((t_tile - 12, t_tile - 12), Image.Resampling.LANCZOS)
            full_mini = tex_im.resize((46, 46), Image.Resampling.LANCZOS)
            bg_rgba = bg.convert("RGBA")
            bg_rgba.alpha_composite(cell, (6, 6))
            bg_rgba.paste((18, 22, 34, 255), (t_tile - 50, 4, t_tile - 2, 52))
            bg_rgba.alpha_composite(full_mini, (t_tile - 49, 5))
            bg = bg_rgba.convert("RGB")
        else:
            scaled = tex_im.resize((t_tile - 12, t_tile - 12), Image.Resampling.LANCZOS)
            bg_rgba = bg.convert("RGBA")
            bg_rgba.alpha_composite(scaled, (6, 6))
            bg = bg_rgba.convert("RGB")

        canvas.paste(bg, (tx, ty))
        dr.rectangle([tx, ty, tx + t_tile, ty + t_tile], outline=(76, 94, 128))

        # Source + Element pills
        src_tag = "WS" if rec["source"] == "native_ws" else "CL"
        tag_col = (212, 146, 36) if src_tag == "WS" else (42, 148, 196)
        dr.rounded_rectangle([tx + 4, ty + 4, tx + 34, ty + 20], radius=3, fill=tag_col)
        dr.text((tx + 9, ty + 4), src_tag, fill=(255, 252, 240), font=f_sm)

        etint = elem_tints.get(rec["element"], (220, 230, 245))
        dr.text((cx + 12, cy + t_tile + 14), rec["id"], fill=etint, font=f_lbl)
        grid_lbl = f"{rec['cols']}x{rec['rows']} SubUV" if (rec["cols"] > 1 or rec["rows"] > 1) else "1x1 Single"
        dr.text(
            (cx + 12, cy + t_tile + 35),
            f"{rec['width']}px | {grid_lbl} | {rec['blendMode']} | HDR {rec['hdrBoost']}x | {rec['bytes'] // 1024}KB",
            fill=(164, 206, 242),
            font=f_sm,
        )
        dr.text((cx + 12, cy + t_tile + 53), rec["role"][:44], fill=(176, 188, 210), font=f_sm)

    preview_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(preview_path)
    print(f"[PREVIEW] Saved visual proof sheet: {preview_path} ({canvas.size})")


# ---------------------------------------------------------------------------
# Main Extraction Pipeline
# ---------------------------------------------------------------------------
def main() -> None:
    repo_root = resolve_default_repo_root()
    parser = argparse.ArgumentParser(description="Extract native WS + Co Long 3D VFX pack into public/assets/ws3d/vfx/.")
    parser.add_argument("--ws-pak", type=Path, default=resolve_default_ws_pak())
    parser.add_argument("--colong-effects", type=Path, default=resolve_default_colong_effects(repo_root))
    parser.add_argument("--unitypy-path", type=str, default=resolve_default_unitypy_path(repo_root))
    parser.add_argument("--out-dir", type=Path, default=repo_root / "public" / "assets" / "ws3d" / "vfx")
    parser.add_argument("--preview-out", type=Path, default=None)
    parser.add_argument("--pt2-backup-out", type=Path, default=None)
    args = parser.parse_args()

    if args.unitypy_path and args.unitypy_path not in sys.path:
        sys.path.insert(0, args.unitypy_path)
    import UnityPy

    if not args.ws_pak.is_file():
        raise FileNotFoundError(f"Missing Wandering Sword PAK: {args.ws_pak}")
    if not args.colong_effects.is_file():
        raise FileNotFoundError(f"Missing Co Long effects AssetBundle: {args.colong_effects}")

    out_root = args.out_dir
    meshes_dir = out_root / "meshes"
    textures_dir = out_root / "textures"
    meshes_dir.mkdir(parents=True, exist_ok=True)
    textures_dir.mkdir(parents=True, exist_ok=True)

    print(f"[OPEN] WS PAK (read-only): {args.ws_pak}")
    pak = ws_base.PakReader(str(args.ws_pak))

    print(f"[OPEN] Co Long effects (read-only): {args.colong_effects}")
    env = UnityPy.load(str(args.colong_effects))

    wanted_cl_meshes = {m["sourceAsset"] for m in MESH_SPECS if m["source"] == "native_colong"}
    wanted_cl_texs = {t["sourceAsset"] for t in TEXTURE_SPECS if t["source"] == "native_colong"}
    for t in TEXTURE_SPECS:
        if t.get("secondaryColongAsset"):
            wanted_cl_texs.add(t["secondaryColongAsset"])
    cl_mesh_objs: Dict[str, Any] = {}
    cl_tex_imgs: Dict[str, Image.Image] = {}

    for obj in env.objects:
        tname = obj.type.name
        if tname == "Mesh":
            d = obj.read()
            if d.m_Name in wanted_cl_meshes and d.m_Name not in cl_mesh_objs:
                cl_mesh_objs[d.m_Name] = d
        elif tname == "Texture2D":
            d = obj.read()
            if d.m_Name in wanted_cl_texs and d.m_Name not in cl_tex_imgs:
                cl_tex_imgs[d.m_Name] = d.image.convert("RGBA")

    missing_cl_m = sorted(wanted_cl_meshes - set(cl_mesh_objs.keys()))
    missing_cl_t = sorted(wanted_cl_texs - set(cl_tex_imgs.keys()))
    if missing_cl_m or missing_cl_t:
        raise KeyError(f"Missing Co Long assets: meshes={missing_cl_m}, textures={missing_cl_t}")

    # 1. Extract and normalize 3D FX meshes
    mesh_records: List[Dict[str, Any]] = []
    mesh_geoms: Dict[str, Tuple[np.ndarray, np.ndarray]] = {}
    total_bytes = 0

    for spec in MESH_SPECS:
        if spec["source"] == "native_colong":
            raw_pos, raw_uv, idx = decode_colong_mesh(cl_mesh_objs[spec["sourceAsset"]])
            src_name = spec.get("displaySourceName", spec["sourceAsset"])
        else:
            raw_pos, raw_uv, idx = decode_ws_static_mesh(pak, spec["sourceAsset"])
            src_name = spec.get("displaySourceName", Path(spec["sourceAsset"]).stem)

        target_tris = int(spec.get("targetTris", 0))
        if target_tris > 0 and (len(idx) // 3) > target_tris:
            raw_pos, raw_uv, idx = decimate_mesh_with_blender(raw_pos, raw_uv, idx, target_tris)

        tris = len(idx) // 3
        max_tris = int(spec.get("maxTris", 800))
        if tris > max_tris:
            raise ValueError(f"Mesh {spec['id']} exceeds {max_tris}-tri budget: {tris}")

        pos, nrm, uv = normalize_fx_mesh(raw_pos, raw_uv, idx, spec["mode"])
        glb_path = out_root / spec["file"]
        nbytes = write_vfx_glb(glb_path, pos, nrm, uv, idx, spec["id"])
        total_bytes += nbytes
        mesh_geoms[spec["id"]] = (pos, idx)

        rec = {
            "id": spec["id"],
            "file": spec["file"],
            "verts": int(len(pos)),
            "tris": int(tris),
            "bytes": int(nbytes),
            "boundsMin": [round(float(x), 4) for x in pos.min(axis=0)],
            "boundsMax": [round(float(x), 4) for x in pos.max(axis=0)],
            "uvMin": [round(float(x), 4) for x in uv.min(axis=0)],
            "uvMax": [round(float(x), 4) for x in uv.max(axis=0)],
            "role": spec["role"],
            "source": spec["source"],
            "sourceName": src_name,
            "sourceAsset": spec["sourceAsset"],
        }
        mesh_records.append(rec)
        print(f"  [MESH] {rec['id']:26s} {rec['tris']:4d}t {rec['verts']:4d}v {nbytes // 1024:3d}KB  ({rec['source']}: {src_name})")

    # Optional scratch-only PT-2 backup (ShuiMengLuoHan roaring Arhat -- NOT written into public/)
    if args.pt2_backup_out is not None:
        pt2_src = "Wandering_Sword/Content/JH/ParticleSystem/DZ_Effects/2_ShuiMengLuoHan/Model/luohan.uasset"
        pt2_pos, pt2_uv, pt2_idx = decode_ws_static_mesh(pak, pt2_src)
        pt2_pos, pt2_uv, pt2_idx = decimate_mesh_with_blender(pt2_pos, pt2_uv, pt2_idx, 1450)
        pt2_pos, pt2_nrm, pt2_uv = normalize_fx_mesh(pt2_pos, pt2_uv, pt2_idx, "buddha_avatar_yup")
        pt2_bytes = write_vfx_glb(args.pt2_backup_out, pt2_pos, pt2_nrm, pt2_uv, pt2_idx, "buddha_arhat_pt2_backup")
        print(
            f"  [PT2 ] buddha_arhat_pt2_backup    {len(pt2_idx) // 3:4d}t {len(pt2_pos):4d}v "
            f"{pt2_bytes // 1024:3d}KB -> {args.pt2_backup_out}"
        )

    # 2. Extract and prepare native Linear HDR FX textures
    tex_records: List[Dict[str, Any]] = []
    for spec in TEXTURE_SPECS:
        if spec["source"] == "native_colong":
            raw_im = cl_tex_imgs[spec["sourceAsset"]]
            src_name = spec["sourceAsset"]
        else:
            raw_im = decode_ws_texture(pak, spec["sourceAsset"])
            src_name = Path(spec["sourceAsset"]).stem

        tw_spec = int(spec.get("targetWidth", spec["targetSize"]))
        th_spec = int(spec.get("targetHeight", spec["targetSize"]))
        post_mode = spec.get("postProcess")
        if post_mode:
            sec_im = None
            if spec.get("secondaryWsAsset"):
                sec_im = decode_ws_texture(pak, spec["secondaryWsAsset"])
            elif spec.get("secondaryColongAsset"):
                sec_im = cl_tex_imgs[spec["secondaryColongAsset"]]
            prepared = apply_nm_texture_postprocess(raw_im, post_mode, tw_spec, th_spec, sec_im)
        else:
            prepared = prepare_fx_texture(raw_im, tw_spec, spec["blendMode"], th_spec)

        if spec.get("assertBorderZero"):
            assert_border_alpha_zero(prepared, spec["id"])

        rel_file = f"textures/{spec['id']}.png"
        png_path = out_root / rel_file
        prepared.save(png_path, optimize=True, compress_level=9)
        nbytes = png_path.stat().st_size
        max_tex_bytes = int(spec.get("maxBytes", 0))
        if max_tex_bytes > 0 and nbytes > max_tex_bytes:
            raise ValueError(
                f"Texture {spec['id']} exceeds {max_tex_bytes // 1024}KB budget: {nbytes / 1024.0:.1f}KB"
            )
        total_bytes += nbytes

        rec = {
            "id": spec["id"],
            "file": rel_file,
            "category": spec["category"],
            "element": spec["element"],
            "width": int(prepared.width),
            "height": int(prepared.height),
            "rows": int(spec["rows"]),
            "cols": int(spec["cols"]),
            "frameCount": int(spec["rows"] * spec["cols"]),
            "blendMode": spec["blendMode"],
            "hdrBoost": float(spec["hdrBoost"]),
            "bytes": int(nbytes),
            "role": spec["role"],
            "source": spec["source"],
            "sourceName": src_name,
            "sourceAsset": spec["sourceAsset"],
        }
        tex_records.append(rec)
        print(
            f"  [TEX ] {rec['id']:28s} {rec['width']:3d}x{rec['height']:3d} {rec['cols']}x{rec['rows']} "
            f"{rec['blendMode']:8s} HDR={rec['hdrBoost']} {nbytes // 1024:3d}KB ({rec['source']}: {src_name})"
        )

    if total_bytes > 8 * 1024 * 1024:
        raise ValueError(f"Pack exceeds 8 MB budget: {total_bytes / (1024 * 1024):.2f} MB")

    # 3. Emit typed runtime manifest.json (tracked in Git)
    manifest = {
        "schemaVersion": "1.0.0-ws3d-vfx-pack",
        "packId": "ws3d_native_vfx_v1",
        "sampling": "LINEAR",
        "totalBytes": int(total_bytes),
        "meshCount": len(mesh_records),
        "textureCount": len(tex_records),
        "meshes": [
            {
                "id": r["id"],
                "file": r["file"],
                "verts": r["verts"],
                "tris": r["tris"],
                "boundsMin": r["boundsMin"],
                "boundsMax": r["boundsMax"],
                "role": r["role"],
            }
            for r in mesh_records
        ],
        "textures": [
            {
                "id": r["id"],
                "file": r["file"],
                "category": r["category"],
                "element": r["element"],
                "width": r["width"],
                "height": r["height"],
                "rows": r["rows"],
                "cols": r["cols"],
                "frameCount": r["frameCount"],
                "blendMode": r["blendMode"],
                "hdrBoost": r["hdrBoost"],
                "role": r["role"],
            }
            for r in tex_records
        ],
    }
    (out_root / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    # 4. Emit vfx_slot_registry.json (provenance for 1-by-1 reskinning, tracked in Git)
    slot_registry = {
        "schemaVersion": "1.0.0-ws3d-vfx-slot-registry",
        "quarantineNotice": "Native WS + Co Long prototype reference VFX assets; swap individual GLB/PNG slots 1-by-1 with original art before commercial release.",
        "meshCount": len(mesh_records),
        "textureCount": len(tex_records),
        "totalBytes": int(total_bytes),
        "meshes": {
            r["id"]: {
                "file": r["file"],
                "tris": r["tris"],
                "verts": r["verts"],
                "provenance": r["source"],
                "sourceAsset": r["sourceName"] if r["source"] == "native_colong" else r["sourceAsset"],
                "replaceStatus": r["source"],
            }
            for r in mesh_records
        },
        "textures": {
            r["id"]: {
                "file": r["file"],
                "category": r["category"],
                "element": r["element"],
                "width": r["width"],
                "height": r["height"],
                "rows": r["rows"],
                "cols": r["cols"],
                "blendMode": r["blendMode"],
                "provenance": r["source"],
                "sourceAsset": r["sourceName"] if r["source"] == "native_colong" else r["sourceAsset"],
                "replaceStatus": r["source"],
            }
            for r in tex_records
        },
    }
    (out_root / "vfx_slot_registry.json").write_text(json.dumps(slot_registry, indent=2) + "\n", encoding="utf-8")

    print(
        f"\n[DONE] Extracted {len(mesh_records)} GLB meshes + {len(tex_records)} PNG textures "
        f"= {total_bytes / (1024 * 1024):.2f} MB into {out_root}"
    )

    if args.preview_out is not None:
        render_preview_sheet(args.preview_out, mesh_records, mesh_geoms, tex_records, out_root, total_bytes)


if __name__ == "__main__":
    main()
