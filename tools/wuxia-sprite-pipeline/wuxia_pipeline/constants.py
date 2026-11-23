"""Locked constants, camera projection math, and config loader for Wuxia Level B pipeline."""

from __future__ import annotations

import copy
import json
import math
import os
from pathlib import Path
from typing import Any, Mapping

SCHEMA_VERSION = "1.0.0-wuxia-sprite"
VFX_SCHEMA_VERSION = "1.0.0-wuxia-vfx"

CELL_SIZE = 128
RENDER_RES = 256
ORTHO_SCALE = 2.95
CAM_PITCH_DEG = 60.0
CAM_TARGET_Z = 1.22
CAM_TARGET_Z_MUSIC = 1.15
CAM_DIST = 20.0

# Compass directions ordered clockwise starting from south (camera front).
DIRECTIONS_8: tuple[str, ...] = (
    "south",
    "south-east",
    "east",
    "north-east",
    "north",
    "north-west",
    "west",
    "south-west",
)

# Blender Z-rotation (degrees) on character roots whose glTF rest forward is +Y (North).
DIRECTION_YAW_DEG: dict[str, float] = {
    "south": 180.0,
    "south-east": -135.0,
    "east": -90.0,
    "north-east": -45.0,
    "north": 0.0,
    "north-west": 45.0,
    "west": 90.0,
    "south-west": 135.0,
}

MODULAR_PASSES: tuple[str, ...] = (
    "ref_mono",
    "layer_body",
    "layer_head_hairA",
    "layer_head_hairB",
    "layer_head_hatC",
    "layer_weaponA",
    "layer_weaponB",
)

# Canonical action taxonomy; uses 'rest' (never 'meditate') per design lock.
CANONICAL_ACTIONS: tuple[str, ...] = (
    "idle",
    "walk",
    "run",
    "rest",
    "combat_idle",
    "combat_run",
    "attack_slash",
    "attack_thrust",
    "flute",
    "zither",
    "walk_flute",
)

DEFAULT_CONFIG: dict[str, Any] = {
    "bundles_dir": "",
    "unity_exe": "",
    "unity_project_dir": "",
    "blender_exe": "blender",
    "unitypy_site_packages": "",
    "source_tex_dir": "",
    "work_dir": "./work",
    "output_packs_dir": "../../art-source/wuxia-sprite-packs",
    "camera": {
        "cell_size": CELL_SIZE,
        "render_res": RENDER_RES,
        "samples": 32,
        "ortho_scale": ORTHO_SCALE,
        "cam_pitch_deg": CAM_PITCH_DEG,
        "cam_target_z": CAM_TARGET_Z,
        "cam_target_z_music": CAM_TARGET_Z_MUSIC,
        "cam_dist": CAM_DIST,
    },
}

ENV_CONFIG_KEYS: dict[str, str] = {
    "WUXIA_PIPELINE_BUNDLES_DIR": "bundles_dir",
    "WUXIA_PIPELINE_UNITY_EXE": "unity_exe",
    "WUXIA_PIPELINE_UNITY_PROJECT": "unity_project_dir",
    "WUXIA_PIPELINE_BLENDER_EXE": "blender_exe",
    "WUXIA_PIPELINE_UNITYPY_PATH": "unitypy_site_packages",
    "WUXIA_PIPELINE_SOURCE_TEX_DIR": "source_tex_dir",
    "WUXIA_PIPELINE_WORK_DIR": "work_dir",
    "WUXIA_PIPELINE_OUTPUT_PACKS_DIR": "output_packs_dir",
}


def compute_foot_pivot(
    cam_target_z: float = CAM_TARGET_Z,
    ortho_scale: float = ORTHO_SCALE,
    cam_pitch_deg: float = CAM_PITCH_DEG,
) -> dict[str, float]:
    """Compute normalized [0, 1] foot pivot on a square orthographic cell."""
    if ortho_scale <= 0:
        raise ValueError(f"ortho_scale must be positive, got {ortho_scale}")
    v_foot = 0.5 + (cam_target_z * math.sin(math.radians(cam_pitch_deg))) / ortho_scale
    return {"x": 0.5, "y": round(v_foot, 4)}


def unitypy_obj_to_gltf_xyz(ox: float, oy: float, oz: float) -> tuple[float, float, float]:
    """Map UnityPy OBJ vertex coords (-ox, +oz, +oy) into Blender glTF node local space (det = +1)."""
    return (-float(ox), float(oz), float(oy))


def resolve_directions(spec: str | None) -> tuple[str, ...]:
    """Resolve 'all', 'south-east', or comma-separated directions against DIRECTIONS_8."""
    if not spec or spec.strip().lower() == "south-east":
        return ("south-east",)
    if spec.strip().lower() == "all":
        return DIRECTIONS_8
    out: list[str] = []
    for raw in spec.split(","):
        d = raw.strip().lower()
        if not d:
            continue
        if d not in DIRECTION_YAW_DEG:
            raise ValueError(f"Unsupported compass direction '{d}'. Expected one of {DIRECTIONS_8}")
        if d not in out:
            out.append(d)
    if not out:
        raise ValueError("Direction list cannot be empty")
    return tuple(out)


def load_pipeline_config(
    config_path: Path | None = None,
    env: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """Merge DEFAULT_CONFIG, optional JSON file, and WUXIA_PIPELINE_* env overrides."""
    cfg = copy.deepcopy(DEFAULT_CONFIG)
    if config_path is not None:
        raw = json.loads(Path(config_path).read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            raise ValueError(f"Pipeline config must be a JSON object: {config_path}")
        for key, val in raw.items():
            if key == "camera" and isinstance(val, dict):
                cfg["camera"].update(val)
            else:
                cfg[key] = val

    env_map = os.environ if env is None else env
    for env_key, cfg_key in ENV_CONFIG_KEYS.items():
        val = env_map.get(env_key)
        if val is not None and val.strip() != "":
            cfg[cfg_key] = val.strip()
    return cfg
