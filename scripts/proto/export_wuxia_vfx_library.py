"""
Pure-Python Zero-Unity Wuxia Ready VFX, Prefab & Timeline Library Exporter.

STRICT READ-ONLY against external source game AssetBundles:
  - Co Long Fengyun Lu (`WUXIA_BUNDLES_DIR` or --colong-bundles): effects, animation
  - Ha Lac Quan Hiep Truyen (`HALAC_BUNDLES_DIR` or --halac-bundles): effects, effects2, config

Outputs under `<out-dir>/{colong,halac}/`:
  - vfx/textures/<sanitized>.png      (all unique VFX Texture2Ds, 1:1 native RGBA + border-alpha stats)
  - vfx/meshes/<sanitized>.glb        (all unique VFX Meshes, -X mirror-fix, 1-v UV, outward winding)
  - vfx/vfx_manifest.json             (deduplicated index with sha1, aliases, border-alpha, bounds)
  - prefabs_catalog.json              (ParticleSystem, TrailRenderer, LineRenderer, Light, Animator, Material)
  - timelines_catalog.json            (unified normalized timeline schema + preserved raw fields)
  - shader_inventory.json             (all unique shaders, material counts, properties & remap hints)

Plus visual QA proof galleries under `<out-dir>/qa_proofs/`:
  - colong_vfx_gallery_proof.png
  - halac_vfx_gallery_proof.png
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import sys
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import extract_native_vfx_pack as vfx_base  # noqa: E402


# ---------------------------------------------------------------------------
# Cloud-native environment defaults
# ---------------------------------------------------------------------------
def resolve_default_colong_bundles(repo_root: Path) -> Path:
    env_dir = os.environ.get("WUXIA_BUNDLES_DIR")
    if env_dir:
        return Path(env_dir)
    drive = os.environ.get("CLOUD_DRIVE_ROOT")
    if drive:
        return Path(drive) / "00_raw_archives" / "gulong_full" / "AssetBundles"
    return Path(r"E:\AS555\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\AssetBundles")


def resolve_default_halac_bundles(repo_root: Path) -> Path:
    env_dir = os.environ.get("HALAC_BUNDLES_DIR")
    if env_dir:
        return Path(env_dir)
    drive = os.environ.get("CLOUD_DRIVE_ROOT")
    if drive:
        return Path(drive) / "00_raw_archives" / "halac_full" / "AssetBundles"
    return Path(r"C:\Users\hnkm0\Downloads\Ha Lac Quan Hiep Truyen\Ha Lac Quan Hiep Truyen\AssetBundles")


def resolve_default_out_dir(repo_root: Path) -> Path:
    return repo_root / "tools" / "wuxia-sprite-pipeline" / "work" / "_wuxia_ready_library"


# ---------------------------------------------------------------------------
# Helpers: Pure-ASCII sanitization, math, colors, shader classification
# ---------------------------------------------------------------------------
NON_ASCII_SAFE_RE = re.compile(r"[^A-Za-z0-9._-]+")


def sanitize_asset_stem(raw_name: str, fallback_prefix: str = "asset") -> str:
    text = (raw_name or "").strip()
    if not text:
        return fallback_prefix
    has_non_ascii = any(ord(ch) >= 128 for ch in text)
    cleaned = NON_ASCII_SAFE_RE.sub("_", text).strip("._-")
    if not cleaned:
        cleaned = fallback_prefix
    if len(cleaned) > 72:
        cleaned = cleaned[:72].rstrip("._-")
    if has_non_ascii:
        short_h = hashlib.sha1(text.encode("utf-8")).hexdigest()[:6]
        cleaned = f"{cleaned}_{short_h}"
    return cleaned


def safe_float(val: Any, default: float = 0.0) -> float:
    try:
        f = float(val)
        return f if math.isfinite(f) else default
    except Exception:
        return default


def safe_vec3(val: Any, default: Tuple[float, float, float] = (0.0, 0.0, 0.0)) -> List[float]:
    if isinstance(val, dict):
        return [
            round(safe_float(val.get("x"), default[0]), 4),
            round(safe_float(val.get("y"), default[1]), 4),
            round(safe_float(val.get("z"), default[2]), 4),
        ]
    if isinstance(val, (list, tuple)) and len(val) >= 3:
        return [
            round(safe_float(val[0], default[0]), 4),
            round(safe_float(val[1], default[1]), 4),
            round(safe_float(val[2], default[2]), 4),
        ]
    return [round(default[0], 4), round(default[1], 4), round(default[2], 4)]


def safe_quat(val: Any) -> List[float]:
    if isinstance(val, dict):
        return [
            round(safe_float(val.get("x"), 0.0), 5),
            round(safe_float(val.get("y"), 0.0), 5),
            round(safe_float(val.get("z"), 0.0), 5),
            round(safe_float(val.get("w"), 1.0), 5),
        ]
    if isinstance(val, (list, tuple)) and len(val) >= 4:
        return [round(safe_float(val[i], 1.0 if i == 3 else 0.0), 5) for i in range(4)]
    return [0.0, 0.0, 0.0, 1.0]


def quat_to_euler_deg(q: Sequence[float]) -> List[float]:
    x, y, z, w = q[0], q[1], q[2], q[3]
    sinr_cosp = 2.0 * (w * x + y * z)
    cosr_cosp = 1.0 - 2.0 * (x * x + y * y)
    rx = math.degrees(math.atan2(sinr_cosp, cosr_cosp))
    sinp = max(-1.0, min(1.0, 2.0 * (w * y - z * x)))
    ry = math.degrees(math.asin(sinp))
    siny_cosp = 2.0 * (w * z + x * y)
    cosy_cosp = 1.0 - 2.0 * (y * y + z * z)
    rz = math.degrees(math.atan2(siny_cosp, cosy_cosp))
    return [round(rx, 3), round(ry, 3), round(rz, 3)]


def rgb_to_hex(r: float, g: float, b: float) -> str:
    ri = max(0, min(255, int(round(safe_float(r) * 255.0))))
    gi = max(0, min(255, int(round(safe_float(g) * 255.0))))
    bi = max(0, min(255, int(round(safe_float(b) * 255.0))))
    return f"#{ri:02x}{gi:02x}{bi:02x}"


def parse_color_dict(col: Any, default: Tuple[float, float, float, float] = (1.0, 1.0, 1.0, 1.0)) -> List[float]:
    if not isinstance(col, dict):
        return [round(x, 3) for x in default]
    if "rgba" in col and "r" not in col:
        packed = int(col.get("rgba", 0xFFFFFFFF)) & 0xFFFFFFFF
        r = (packed & 0xFF) / 255.0
        g = ((packed >> 8) & 0xFF) / 255.0
        b = ((packed >> 16) & 0xFF) / 255.0
        a = ((packed >> 24) & 0xFF) / 255.0
        return [round(r, 3), round(g, 3), round(b, 3), round(a, 3)]
    return [
        round(safe_float(col.get("r"), default[0]), 3),
        round(safe_float(col.get("g"), default[1]), 3),
        round(safe_float(col.get("b"), default[2]), 3),
        round(safe_float(col.get("a"), default[3]), 3),
    ]


def parse_minmax_curve(curve_obj: Any, default_val: float = 0.0) -> Dict[str, Any]:
    if not isinstance(curve_obj, dict):
        return {"mode": 0, "scalar": round(default_val, 4)}
    mode = int(curve_obj.get("minMaxState", 0) or 0)
    scalar = round(safe_float(curve_obj.get("scalar"), default_val), 4)
    min_scalar = round(safe_float(curve_obj.get("minScalar"), scalar), 4)
    out: Dict[str, Any] = {"mode": mode, "scalar": scalar}
    if mode in (2, 3):
        out["minScalar"] = min_scalar
    max_curve = (curve_obj.get("maxCurve") or {}).get("m_Curve") or []
    if mode in (1, 2) and max_curve:
        out["keys"] = [
            [round(safe_float(k.get("time")), 3), round(safe_float(k.get("value")), 3)]
            for k in max_curve[:8]
            if isinstance(k, dict)
        ]
    return out


def parse_gradient(grad_obj: Any) -> Dict[str, Any]:
    if not isinstance(grad_obj, dict):
        return {}
    n_col = int(grad_obj.get("m_NumColorKeys", 0) or 0)
    n_alp = int(grad_obj.get("m_NumAlphaKeys", 0) or 0)
    color_keys = []
    for i in range(min(n_col, 8)):
        ck = grad_obj.get(f"key{i}")
        ct = safe_float(grad_obj.get(f"ctime{i}"), 0.0) / 65535.0
        if isinstance(ck, dict):
            rgba = parse_color_dict(ck)
            color_keys.append({"t": round(ct, 3), "hex": rgb_to_hex(rgba[0], rgba[1], rgba[2])})
    alpha_keys = []
    for i in range(min(n_alp, 8)):
        ak = grad_obj.get(f"key{i}")
        at = safe_float(grad_obj.get(f"atime{i}"), 0.0) / 65535.0
        if isinstance(ak, dict):
            rgba = parse_color_dict(ak)
            alpha_keys.append({"t": round(at, 3), "a": rgba[3]})
    return {"colors": color_keys, "alphas": alpha_keys}


def infer_blend_mode(shader_name: str, floats: Dict[str, float], keywords: Sequence[str]) -> str:
    sh = (shader_name or "").lower()
    kws = {str(k).lower() for k in (keywords or [])}
    dst = floats.get("_DstBlend", floats.get("DstMode", floats.get("_BlendDst", -1.0)))
    src = floats.get("_SrcBlend", floats.get("SrcMode", floats.get("_BlendSrc", -1.0)))
    if "distort" in sh or "displacement" in sh or "refract" in sh or "grab" in sh or sh == "invisibility":
        return "distortion"
    if "multiply" in sh or (src == 2.0 and dst == 0.0):
        return "multiply"
    if "add" in sh or "blendadd" in kws or "glow" in sh or "mystichsv" in sh or "daoguang_rongjie" in sh or dst == 1.0:
        return "additive"
    if "cutout" in sh or "_alphatest_on" in kws:
        return "cutout"
    if (
        "alpha" in sh
        or "blend" in sh
        or "transparent" in sh
        or "dissolve" in sh
        or "trail" in sh
        or "rim" in sh
        or "particle" in sh
        or "glass" in sh
        or "kriptofx" in sh
    ):
        return "alpha"
    return "opaque"


def suggest_shader_remap(shader_name: str, blend_mode: str) -> Dict[str, str]:
    sh = (shader_name or "").lower()
    if blend_mode == "distortion":
        return {
            "unityRemap": "DISABLE_OR_TRANSPARENT_ZERO_ALPHA",
            "threeJsRemap": "skip_distortion_or_subtle_ring",
            "note": "Screen grab-pass distortion; hide in headless ortho/preview to prevent magenta or black boxes",
        }
    if "ghosttrail" in sh or "edge_rim" in sh or "magicalfx/rim" in sh or "fresnel" in sh:
        return {
            "unityRemap": "Particles/Additive (Fresnel rim tint)",
            "threeJsRemap": "AdditiveBlending_RimShader",
            "note": "Rim/GhostTrail glowing silhouette shader",
        }
    if "daoguang_rongjie" in sh or "dissolve" in sh or "cutout" in sh:
        return {
            "unityRemap": "Particles/Additive" if blend_mode == "additive" else "Particles/Alpha Blended",
            "threeJsRemap": "AdditiveBlending_Dissolve" if blend_mode == "additive" else "NormalBlending_Dissolve",
            "note": "Alpha-dissolve slash/trail shader using main texture + noise/mask",
        }
    if "kriptofx" in sh or "mysticarsenal" in sh or "sonic ether" in sh or "ky/" in sh:
        return {
            "unityRemap": "Particles/Additive" if blend_mode == "additive" else "Particles/Alpha Blended",
            "threeJsRemap": "AdditiveBlending" if blend_mode == "additive" else "NormalBlending",
            "note": "Third-party particle shader safely remappable to Standard Particle Additive/Alpha + _TintColor",
        }
    if blend_mode == "additive":
        return {
            "unityRemap": "Legacy Shaders/Particles/Additive",
            "threeJsRemap": "AdditiveBlending",
            "note": "Standard additive particle/mesh shader",
        }
    if blend_mode == "multiply":
        return {
            "unityRemap": "Legacy Shaders/Particles/Multiply",
            "threeJsRemap": "MultiplyBlending",
            "note": "Multiplicative shadow/ink shader",
        }
    if blend_mode == "opaque":
        return {
            "unityRemap": "Standard",
            "threeJsRemap": "MeshStandardMaterial",
            "note": "Opaque 3D prop/debris mesh shader",
        }
    return {
        "unityRemap": "Legacy Shaders/Particles/Alpha Blended",
        "threeJsRemap": "NormalBlending",
        "note": "Standard alpha-blended VFX shader",
    }


def write_json_ascii(path: Path, payload: Any, compact: bool = False) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    if compact:
        text = json.dumps(payload, ensure_ascii=True, separators=(",", ":"))
    else:
        text = json.dumps(payload, indent=2, ensure_ascii=True)
    path.write_text(text + "\n", encoding="ascii")
    return path.stat().st_size


# ---------------------------------------------------------------------------
# Deduplicated Texture & Mesh Exporters
# ---------------------------------------------------------------------------
def compute_border_max_alpha(arr_rgba: np.ndarray) -> int:
    alpha = arr_rgba[:, :, 3]
    if alpha.size == 0:
        return 0
    return int(max(alpha[0, :].max(), alpha[-1, :].max(), alpha[:, 0].max(), alpha[:, -1].max()))


def export_unique_textures(
    bundles: Sequence[Tuple[str, Any]],
    textures_dir: Path,
) -> Tuple[List[Dict[str, Any]], Dict[Tuple[str, int], str], Dict[str, str], List[Dict[str, Any]]]:
    textures_dir.mkdir(parents=True, exist_ok=True)
    by_sha1: Dict[str, Dict[str, Any]] = {}
    used_stems: Counter[str] = Counter()
    pid_to_file: Dict[Tuple[str, int], str] = {}
    name_to_file: Dict[str, str] = {}
    errors: List[Dict[str, Any]] = []
    records: List[Dict[str, Any]] = []

    for bname, env in bundles:
        cpath_by_pid: Dict[int, str] = {}
        for ck, co in env.container.items():
            cpath_by_pid[co.path_id] = ck

        for obj in env.objects:
            if obj.type.name != "Texture2D":
                continue
            try:
                data = obj.read()
                raw_name = str(getattr(data, "m_Name", "") or "")
                w = int(getattr(data, "m_Width", 0) or 0)
                h = int(getattr(data, "m_Height", 0) or 0)
                if w <= 0 or h <= 0:
                    continue
                im = data.image
                if im is None:
                    continue
                rgba = im.convert("RGBA")
                arr = np.asarray(rgba, dtype=np.uint8)
                digest = hashlib.sha1(f"{rgba.width}x{rgba.height}:".encode("ascii") + arr.tobytes()).hexdigest()
            except Exception as ex:
                errors.append({"bundle": bname, "pathId": int(obj.path_id), "error": str(ex)[:160]})
                continue

            cpath = cpath_by_pid.get(obj.path_id, "")
            if digest in by_sha1:
                existing = by_sha1[digest]
                rel_file = existing["file"]
                pid_to_file[(bname, int(obj.path_id))] = rel_file
                if raw_name and raw_name.lower() not in name_to_file:
                    name_to_file[raw_name.lower()] = rel_file
                if raw_name and raw_name not in existing["aliases"] and raw_name != existing["originalName"]:
                    existing["aliases"].append(raw_name)
                if cpath and cpath not in existing["sourceContainers"]:
                    existing["sourceContainers"].append(cpath)
                continue

            base_stem = sanitize_asset_stem(raw_name, fallback_prefix=f"tex_{digest[:8]}")
            used_stems[base_stem.lower()] += 1
            count_idx = used_stems[base_stem.lower()]
            final_stem = base_stem if count_idx == 1 else f"{base_stem}__{count_idx}"
            rel_file = f"vfx/textures/{final_stem}.png"
            out_path = textures_dir / f"{final_stem}.png"
            rgba.save(out_path, optimize=True, compress_level=6)
            nbytes = out_path.stat().st_size

            alpha_ch = arr[:, :, 3]
            bmax = compute_border_max_alpha(arr)
            has_alpha = bool(int(alpha_ch.min()) < 255)
            # Heuristic for seamless tile textures: opaque or bright across both U and V borders
            edge_diff_x = float(np.abs(arr[:, 0, :3].astype(np.float32) - arr[:, -1, :3].astype(np.float32)).mean())
            edge_diff_y = float(np.abs(arr[0, :, :3].astype(np.float32) - arr[-1, :, :3].astype(np.float32)).mean())
            likely_tile = bool(bmax > 200 and edge_diff_x < 28.0 and edge_diff_y < 28.0)

            rec = {
                "id": final_stem,
                "file": rel_file,
                "originalName": raw_name,
                "width": int(rgba.width),
                "height": int(rgba.height),
                "bytes": int(nbytes),
                "sha1": digest[:16],
                "hasAlphaChannel": has_alpha,
                "borderMaxAlpha": int(bmax),
                "isBorderAlphaZero": bool(bmax == 0),
                "likelySeamlessTile": likely_tile,
                "textureFormat": str(getattr(data, "m_TextureFormat", "")),
                "sourceBundle": bname,
                "sourceContainers": [cpath] if cpath else [],
                "aliases": [],
            }
            by_sha1[digest] = rec
            records.append(rec)
            pid_to_file[(bname, int(obj.path_id))] = rel_file
            if raw_name and raw_name.lower() not in name_to_file:
                name_to_file[raw_name.lower()] = rel_file

    records.sort(key=lambda r: r["id"].lower())
    return records, pid_to_file, name_to_file, errors


def export_unique_meshes(
    bundles: Sequence[Tuple[str, Any]],
    meshes_dir: Path,
) -> Tuple[List[Dict[str, Any]], Dict[Tuple[str, int], str], Dict[str, str], List[Dict[str, Any]]]:
    meshes_dir.mkdir(parents=True, exist_ok=True)
    by_sha1: Dict[str, Dict[str, Any]] = {}
    used_stems: Counter[str] = Counter()
    pid_to_file: Dict[Tuple[str, int], str] = {}
    name_to_file: Dict[str, str] = {}
    errors: List[Dict[str, Any]] = []
    records: List[Dict[str, Any]] = []

    for bname, env in bundles:
        cpath_by_pid: Dict[int, str] = {}
        for ck, co in env.container.items():
            cpath_by_pid[co.path_id] = ck

        for obj in env.objects:
            if obj.type.name != "Mesh":
                continue
            try:
                data = obj.read()
                raw_name = str(getattr(data, "m_Name", "") or "")
                pos, uv, idx = vfx_base.decode_colong_mesh(data)
                if len(pos) == 0 or len(idx) < 3 or (len(idx) % 3) != 0:
                    continue
                pos = np.nan_to_num(pos.astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0)
                uv = np.nan_to_num(uv.astype(np.float32), nan=0.0, posinf=1.0, neginf=0.0)
                idx = idx.astype(np.uint32)
                if int(idx.max()) >= len(pos):
                    continue
                q_pos = np.round(pos, 4).tobytes()
                q_idx = idx.tobytes()
                digest = hashlib.sha1(f"{len(pos)}:{len(idx)}:".encode("ascii") + q_pos + q_idx).hexdigest()
            except Exception as ex:
                errors.append({"bundle": bname, "pathId": int(obj.path_id), "error": str(ex)[:160]})
                continue

            cpath = cpath_by_pid.get(obj.path_id, "")
            if digest in by_sha1:
                existing = by_sha1[digest]
                rel_file = existing["file"]
                pid_to_file[(bname, int(obj.path_id))] = rel_file
                if raw_name and raw_name.lower() not in name_to_file:
                    name_to_file[raw_name.lower()] = rel_file
                if raw_name and raw_name not in existing["aliases"] and raw_name != existing["originalName"]:
                    existing["aliases"].append(raw_name)
                if cpath and cpath not in existing["sourceContainers"]:
                    existing["sourceContainers"].append(cpath)
                continue

            nrm = vfx_base.compute_smooth_normals(pos, idx)
            base_stem = sanitize_asset_stem(raw_name, fallback_prefix=f"mesh_{digest[:8]}")
            used_stems[base_stem.lower()] += 1
            count_idx = used_stems[base_stem.lower()]
            final_stem = base_stem if count_idx == 1 else f"{base_stem}__{count_idx}"
            rel_file = f"vfx/meshes/{final_stem}.glb"
            out_path = meshes_dir / f"{final_stem}.glb"
            nbytes = vfx_base.write_vfx_glb(out_path, pos, nrm, uv, idx, final_stem)

            rec = {
                "id": final_stem,
                "file": rel_file,
                "originalName": raw_name,
                "verts": int(len(pos)),
                "tris": int(len(idx) // 3),
                "bytes": int(nbytes),
                "sha1": digest[:16],
                "boundsMin": [round(float(x), 4) for x in pos.min(axis=0)],
                "boundsMax": [round(float(x), 4) for x in pos.max(axis=0)],
                "uvMin": [round(float(x), 4) for x in uv.min(axis=0)],
                "uvMax": [round(float(x), 4) for x in uv.max(axis=0)],
                "sourceBundle": bname,
                "sourceContainers": [cpath] if cpath else [],
                "aliases": [],
            }
            by_sha1[digest] = rec
            records.append(rec)
            pid_to_file[(bname, int(obj.path_id))] = rel_file
            if raw_name and raw_name.lower() not in name_to_file:
                name_to_file[raw_name.lower()] = rel_file

    records.sort(key=lambda r: r["id"].lower())
    return records, pid_to_file, name_to_file, errors


# ---------------------------------------------------------------------------
# Material, Shader & Prefab Deep Parser (Shared Across Co Long & Ha Lac)
# ---------------------------------------------------------------------------
INTERESTING_COLOR_KEYS = {
    "_TintColor",
    "_Color",
    "_MainColor",
    "_Maincolor",
    "_EmissionColor",
    "_RimColor",
    "_EdgeColor",
    "_GlowColor",
    "_OutlineColor",
    "_Color2",
    "_SpeedMainTexUVNoiseZW",
    "_SpeedMainTexUVNoiseUV",
}

INTERESTING_FLOAT_KEYS = {
    "_SrcBlend",
    "_DstBlend",
    "SrcMode",
    "DstMode",
    "_Cutoff",
    "_AlphaCut",
    "_Intensity",
    "_EmissionGain",
    "_Opacity",
    "_Dissolve",
    "_Fresnel",
    "_RimPower",
    "_InvFade",
    "_BumpAmt",
    "_DistortStrength",
    "_Cull",
    "_ZWrite",
}


class BundleVfxInspector:
    def __init__(
        self,
        bundle_name: str,
        env: Any,
        tex_pid_map: Dict[Tuple[str, int], str],
        tex_name_map: Dict[str, str],
        mesh_pid_map: Dict[Tuple[str, int], str],
        mesh_name_map: Dict[str, str],
    ) -> None:
        self.bname = bundle_name
        self.env = env
        self.pid_map: Dict[int, Any] = {int(o.path_id): o for o in env.objects}
        self.tex_pid_map = tex_pid_map
        self.tex_name_map = tex_name_map
        self.mesh_pid_map = mesh_pid_map
        self.mesh_name_map = mesh_name_map
        self.mat_cache: Dict[int, Optional[Dict[str, Any]]] = {}
        self.shader_name_cache: Dict[int, str] = {}
        self.mesh_name_cache: Dict[int, str] = {}
        self.tex_name_cache: Dict[int, str] = {}
        self.go_name_cache: Dict[int, str] = {}

    def get_shader_name(self, spid: int, file_id: int = 0) -> str:
        if spid == 0:
            return "(null)"
        if spid in self.shader_name_cache:
            return self.shader_name_cache[spid]
        so = self.pid_map.get(spid)
        name = ""
        if so is not None:
            try:
                sd = so.read()
                name = str(getattr(sd, "m_Name", "") or "")
                if not name:
                    pf = getattr(sd, "m_ParsedForm", None)
                    if pf is not None:
                        name = str(getattr(pf, "m_Name", "") or "")
            except Exception:
                pass
        if not name:
            name = f"(builtin_or_ext:{file_id}:{spid})"
        self.shader_name_cache[spid] = name
        return name

    def get_mesh_ref(self, mpid: int) -> Optional[Dict[str, Any]]:
        if mpid == 0:
            return None
        exported = self.mesh_pid_map.get((self.bname, mpid), "")
        if mpid in self.mesh_name_cache:
            mname = self.mesh_name_cache[mpid]
        else:
            mo = self.pid_map.get(mpid)
            mname = ""
            if mo is not None:
                try:
                    mname = str(getattr(mo.read(), "m_Name", "") or "")
                except Exception:
                    pass
            self.mesh_name_cache[mpid] = mname
        if not exported and mname:
            exported = self.mesh_name_map.get(mname.lower(), "")
        if not mname and not exported:
            return None
        return {"name": mname, "exportedFile": exported}

    def get_tex_name(self, tpid: int) -> str:
        if tpid == 0:
            return ""
        if tpid in self.tex_name_cache:
            return self.tex_name_cache[tpid]
        to = self.pid_map.get(tpid)
        tname = ""
        if to is not None:
            try:
                tname = str(getattr(to.read(), "m_Name", "") or "")
            except Exception:
                pass
        self.tex_name_cache[tpid] = tname
        return tname

    def get_go_name(self, gpid: int) -> str:
        if gpid == 0:
            return ""
        if gpid in self.go_name_cache:
            return self.go_name_cache[gpid]
        go = self.pid_map.get(gpid)
        gname = ""
        if go is not None:
            try:
                gname = str(getattr(go.read(), "m_Name", "") or "")
            except Exception:
                pass
        self.go_name_cache[gpid] = gname
        return gname

    def read_material(self, mpid: int) -> Optional[Dict[str, Any]]:
        if mpid == 0:
            return None
        if mpid in self.mat_cache:
            return self.mat_cache[mpid]
        mo = self.pid_map.get(mpid)
        if mo is None or mo.type.name != "Material":
            self.mat_cache[mpid] = None
            return None
        try:
            mt = mo.read_typetree()
        except Exception:
            self.mat_cache[mpid] = None
            return None
        sh_ref = mt.get("m_Shader") or {}
        sh_name = self.get_shader_name(int(sh_ref.get("m_PathID", 0) or 0), int(sh_ref.get("m_FileID", 0) or 0))
        kws = mt.get("m_ShaderKeywords") or []
        if isinstance(kws, str):
            kws = [k for k in kws.split() if k]
        else:
            kws = [str(k) for k in kws if k]

        sp = mt.get("m_SavedProperties") or {}
        all_floats: Dict[str, float] = {}
        keep_floats: Dict[str, float] = {}
        for pair in sp.get("m_Floats") or []:
            if not isinstance(pair, (list, tuple)) or len(pair) != 2:
                continue
            k, v = str(pair[0]), round(safe_float(pair[1]), 4)
            all_floats[k] = v
            if k in INTERESTING_FLOAT_KEYS:
                keep_floats[k] = v

        colors: Dict[str, Any] = {}
        for pair in sp.get("m_Colors") or []:
            if not isinstance(pair, (list, tuple)) or len(pair) != 2:
                continue
            k, v = str(pair[0]), pair[1]
            if k in INTERESTING_COLOR_KEYS or len(colors) < 4:
                rgba = parse_color_dict(v)
                colors[k] = {"rgba": rgba, "hex": rgb_to_hex(rgba[0], rgba[1], rgba[2])}

        texs: Dict[str, Any] = {}
        for pair in sp.get("m_TexEnvs") or []:
            if not isinstance(pair, (list, tuple)) or len(pair) != 2:
                continue
            k, tv = str(pair[0]), pair[1]
            if not isinstance(tv, dict):
                continue
            tpid = int((tv.get("m_Texture") or {}).get("m_PathID", 0) or 0)
            if tpid == 0:
                continue
            tname = self.get_tex_name(tpid)
            exported = self.tex_pid_map.get((self.bname, tpid), "") or (self.tex_name_map.get(tname.lower(), "") if tname else "")
            sc = tv.get("m_Scale") or {}
            of = tv.get("m_Offset") or {}
            texs[k] = {
                "name": tname,
                "exportedFile": exported,
                "scale": [round(safe_float(sc.get("x"), 1.0), 3), round(safe_float(sc.get("y"), 1.0), 3)],
                "offset": [round(safe_float(of.get("x"), 0.0), 3), round(safe_float(of.get("y"), 0.0), 3)],
            }

        blend = infer_blend_mode(sh_name, all_floats, kws)
        rec = {
            "name": str(mt.get("m_Name", "") or ""),
            "shader": sh_name,
            "blendMode": blend,
            "renderQueue": int(mt.get("m_CustomRenderQueue", -1) or -1),
            "keywords": kws[:12],
            "floats": keep_floats,
            "colors": colors,
            "textures": texs,
        }
        self.mat_cache[mpid] = rec
        return rec

    def collect_shader_inventory(self) -> List[Dict[str, Any]]:
        stats: Dict[str, Dict[str, Any]] = {}
        for obj in self.env.objects:
            if obj.type.name != "Material":
                continue
            rm = self.read_material(int(obj.path_id))
            if not rm:
                continue
            sh = rm["shader"]
            entry = stats.get(sh)
            if entry is None:
                entry = {
                    "shader": sh,
                    "materialCount": 0,
                    "blendModes": Counter(),
                    "textureProps": Counter(),
                    "sampleMaterials": [],
                    "bundles": set(),
                }
                stats[sh] = entry
            entry["materialCount"] += 1
            entry["blendModes"][rm["blendMode"]] += 1
            entry["bundles"].add(self.bname)
            for pk in rm["textures"].keys():
                entry["textureProps"][pk] += 1
            if len(entry["sampleMaterials"]) < 5 and rm["name"]:
                entry["sampleMaterials"].append(rm["name"])
        out = []
        for sh, st in stats.items():
            dom_blend = st["blendModes"].most_common(1)[0][0] if st["blendModes"] else "alpha"
            out.append(
                {
                    "shader": sh,
                    "materialCount": st["materialCount"],
                    "dominantBlendMode": dom_blend,
                    "blendModes": dict(st["blendModes"]),
                    "textureProps": dict(st["textureProps"].most_common(8)),
                    "sampleMaterials": st["sampleMaterials"],
                    "bundles": sorted(st["bundles"]),
                    "remap": suggest_shader_remap(sh, dom_blend),
                }
            )
        return out

    def inspect_prefab(self, container_path: str, root_go_obj: Any) -> Dict[str, Any]:
        nodes: List[Dict[str, Any]] = []
        meshes_used: set[str] = set()
        texs_used: set[str] = set()
        shaders_used: set[str] = set()
        blends_used: set[str] = set()
        counts = Counter()
        max_dur = 0.0
        has_loop = False
        visited: set[int] = set()

        def read_mats_from_refs(mat_refs: Any) -> List[Dict[str, Any]]:
            res = []
            for mref in mat_refs or []:
                mpid = int((mref or {}).get("m_PathID", 0) or 0)
                rm = self.read_material(mpid)
                if rm:
                    res.append(rm)
                    shaders_used.add(rm["shader"])
                    blends_used.add(rm["blendMode"])
                    for tv in rm["textures"].values():
                        if tv.get("exportedFile"):
                            texs_used.add(tv["exportedFile"])
            return res

        def walk(go_pid: int, prefix: str) -> None:
            nonlocal max_dur, has_loop
            if not go_pid or go_pid in visited:
                return
            visited.add(go_pid)
            go_obj = self.pid_map.get(go_pid)
            if go_obj is None:
                return
            try:
                gt = go_obj.read_typetree()
            except Exception:
                return

            gname = str(gt.get("m_Name", "") or "")
            cur_path = f"{prefix}/{gname}" if prefix else gname
            tr_tree = None
            ps_info = None
            psr_info = None
            trail_info = None
            line_info = None
            light_info = None
            anim_info = None
            mf_mesh = None
            mr_mats: List[Dict[str, Any]] = []
            smr_info = None

            for cr in gt.get("m_Component") or []:
                cpid = int(((cr or {}).get("component") or {}).get("m_PathID", 0) or 0)
                co = self.pid_map.get(cpid)
                if co is None:
                    continue
                tn = co.type.name
                try:
                    ct = co.read_typetree()
                except Exception:
                    continue

                if tn in ("Transform", "RectTransform"):
                    tr_tree = ct
                elif tn == "ParticleSystem":
                    counts["particleSystem"] += 1
                    dur = safe_float(ct.get("lengthInSec"), 1.0)
                    loop = bool(ct.get("looping", False))
                    if dur > max_dur:
                        max_dur = dur
                    if loop:
                        has_loop = True
                    im = ct.get("InitialModule") or {}
                    em = ct.get("EmissionModule") or {}
                    sh = ct.get("ShapeModule") or {}
                    col_mod = ct.get("ColorModule") or {}
                    sz_mod = ct.get("SizeModule") or {}
                    vel_mod = ct.get("VelocityModule") or {}
                    rot_mod = ct.get("RotationModule") or {}
                    uv_mod = ct.get("UVModule") or {}
                    tr_mod = ct.get("TrailModule") or {}
                    sub_mod = ct.get("SubModule") or {}

                    sc_obj = im.get("startColor") or {}
                    sc_rgba = parse_color_dict(sc_obj.get("maxColor"))
                    sc_info: Dict[str, Any] = {
                        "mode": int(sc_obj.get("minMaxState", 0) or 0),
                        "rgba": sc_rgba,
                        "hex": rgb_to_hex(sc_rgba[0], sc_rgba[1], sc_rgba[2]),
                    }
                    if sc_info["mode"] in (1, 3):
                        sc_info["gradient"] = parse_gradient(sc_obj.get("maxGradient"))

                    bursts = []
                    for b in em.get("m_Bursts") or []:
                        if isinstance(b, dict):
                            bursts.append(
                                {
                                    "time": round(safe_float(b.get("time")), 3),
                                    "count": int(safe_float((b.get("countCurve") or {}).get("scalar", b.get("maxCount", 1))),),
                                    "cycles": int(b.get("cycleCount", 1) or 1),
                                    "interval": round(safe_float(b.get("repeatInterval")), 3),
                                }
                            )

                    sub_emitters = []
                    if sub_mod.get("enabled"):
                        for se in sub_mod.get("subEmitters") or []:
                            if not isinstance(se, dict):
                                continue
                            ep = int((se.get("emitter") or {}).get("m_PathID", 0) or 0)
                            eo = self.pid_map.get(ep)
                            ename = ""
                            if eo is not None:
                                try:
                                    et = eo.read_typetree()
                                    ename = self.get_go_name(int((et.get("m_GameObject") or {}).get("m_PathID", 0) or 0))
                                except Exception:
                                    pass
                            sub_emitters.append({"type": int(se.get("type", 0) or 0), "emitterName": ename})

                    ps_info = {
                        "duration": round(dur, 4),
                        "looping": loop,
                        "prewarm": bool(ct.get("prewarm", False)),
                        "playOnAwake": bool(ct.get("playOnAwake", True)),
                        "startDelay": parse_minmax_curve(ct.get("startDelay"), 0.0),
                        "startLifetime": parse_minmax_curve(im.get("startLifetime"), 1.0),
                        "startSpeed": parse_minmax_curve(im.get("startSpeed"), 0.0),
                        "startSize": parse_minmax_curve(im.get("startSize"), 1.0),
                        "startColor": sc_info,
                        "gravityModifier": parse_minmax_curve(im.get("gravityModifier"), 0.0),
                        "maxParticles": int(im.get("maxNumParticles", 100) or 100),
                        "simulationSpace": int(ct.get("moveWithTransform", 0) or 0),
                        "emission": {
                            "enabled": bool(em.get("enabled", True)),
                            "rateOverTime": parse_minmax_curve(em.get("rateOverTime"), 0.0),
                            "bursts": bursts[:8],
                        },
                        "shape": {
                            "enabled": bool(sh.get("enabled", False)),
                            "type": int(sh.get("type", 0) or 0),
                            "radius": round(safe_float((sh.get("radius") or {}).get("value") if isinstance(sh.get("radius"), dict) else sh.get("radius"), 0.0), 3),
                            "angle": round(safe_float(sh.get("angle"), 0.0), 2),
                        },
                        "colorOverLifetime": parse_gradient(col_mod.get("gradient")) if col_mod.get("enabled") else None,
                        "sizeOverLifetime": parse_minmax_curve(sz_mod.get("curve"), 1.0) if sz_mod.get("enabled") else None,
                        "velocityOverLifetime": bool(vel_mod.get("enabled", False)),
                        "rotationOverLifetime": {
                            "enabled": True,
                            "y": parse_minmax_curve(rot_mod.get("y"), 0.0),
                            "z": parse_minmax_curve(rot_mod.get("curve"), 0.0),
                        }
                        if rot_mod.get("enabled")
                        else None,
                        "subUv": [int(uv_mod.get("tilesX", 1) or 1), int(uv_mod.get("tilesY", 1) or 1)]
                        if uv_mod.get("enabled")
                        else None,
                        "trailsEnabled": bool(tr_mod.get("enabled", False)),
                        "subEmitters": sub_emitters,
                    }
                elif tn == "ParticleSystemRenderer":
                    mpid = int((ct.get("m_Mesh") or {}).get("m_PathID", 0) or 0)
                    mref = self.get_mesh_ref(mpid)
                    if mref and mref.get("exportedFile"):
                        meshes_used.add(mref["exportedFile"])
                    mats = read_mats_from_refs(ct.get("m_Materials"))
                    psr_info = {
                        "enabled": bool(ct.get("m_Enabled", 1)),
                        "renderMode": int(ct.get("m_RenderMode", 0) or 0),
                        "mesh": mref,
                        "materials": mats,
                    }
                elif tn == "MeshFilter":
                    mpid = int((ct.get("m_Mesh") or {}).get("m_PathID", 0) or 0)
                    mf_mesh = self.get_mesh_ref(mpid)
                    if mf_mesh and mf_mesh.get("exportedFile"):
                        meshes_used.add(mf_mesh["exportedFile"])
                elif tn == "MeshRenderer":
                    counts["meshRenderer"] += 1
                    mr_mats = read_mats_from_refs(ct.get("m_Materials"))
                elif tn == "SkinnedMeshRenderer":
                    counts["skinnedMeshRenderer"] += 1
                    mpid = int((ct.get("m_Mesh") or {}).get("m_PathID", 0) or 0)
                    sm_ref = self.get_mesh_ref(mpid)
                    if sm_ref and sm_ref.get("exportedFile"):
                        meshes_used.add(sm_ref["exportedFile"])
                    smr_info = {"mesh": sm_ref, "materials": read_mats_from_refs(ct.get("m_Materials"))}
                elif tn == "TrailRenderer":
                    counts["trailRenderer"] += 1
                    params = ct.get("m_Parameters") or {}
                    trail_info = {
                        "enabled": bool(ct.get("m_Enabled", 1)),
                        "time": round(safe_float(ct.get("m_Time"), 0.5), 3),
                        "minVertexDistance": round(safe_float(ct.get("m_MinVertexDistance"), 0.1), 3),
                        "widthMultiplier": round(safe_float(params.get("widthMultiplier"), 1.0), 3),
                        "colorGradient": parse_gradient(params.get("colorGradient")),
                        "materials": read_mats_from_refs(ct.get("m_Materials")),
                    }
                elif tn == "LineRenderer":
                    counts["lineRenderer"] += 1
                    params = ct.get("m_Parameters") or {}
                    line_info = {
                        "enabled": bool(ct.get("m_Enabled", 1)),
                        "useWorldSpace": bool(ct.get("m_UseWorldSpace", True)),
                        "loop": bool(ct.get("m_Loop", False)),
                        "positionsCount": len(ct.get("m_Positions") or []),
                        "widthMultiplier": round(safe_float(params.get("widthMultiplier"), 1.0), 3),
                        "colorGradient": parse_gradient(params.get("colorGradient")),
                        "materials": read_mats_from_refs(ct.get("m_Materials")),
                    }
                elif tn == "Light":
                    counts["light"] += 1
                    lcol = parse_color_dict(ct.get("m_Color"))
                    light_info = {
                        "enabled": bool(ct.get("m_Enabled", 1)),
                        "type": int(ct.get("m_Type", 2) or 2),
                        "rgba": lcol,
                        "hex": rgb_to_hex(lcol[0], lcol[1], lcol[2]),
                        "intensity": round(safe_float(ct.get("m_Intensity"), 1.0), 3),
                        "range": round(safe_float(ct.get("m_Range"), 5.0), 3),
                    }
                elif tn == "Animator":
                    counts["animator"] += 1
                    ctrl_pid = int((ct.get("m_Controller") or {}).get("m_PathID", 0) or 0)
                    ctrl_o = self.pid_map.get(ctrl_pid)
                    ctrl_name = ""
                    if ctrl_o is not None:
                        try:
                            ctrl_name = str(getattr(ctrl_o.read(), "m_Name", "") or "")
                        except Exception:
                            pass
                    anim_info = {
                        "enabled": bool(ct.get("m_Enabled", 1)),
                        "controller": ctrl_name,
                        "applyRootMotion": bool(ct.get("m_ApplyRootMotion", False)),
                    }
                elif tn == "PlayableDirector":
                    counts["playableDirector"] += 1

            has_vfx_payload = any(
                x is not None for x in (ps_info, psr_info, trail_info, line_info, light_info, anim_info, mf_mesh, smr_info)
            ) or bool(mr_mats)
            if has_vfx_payload:
                node_rec: Dict[str, Any] = {
                    "path": cur_path,
                    "active": bool(gt.get("m_IsActive", 1)),
                }
                if tr_tree is not None:
                    lq = safe_quat(tr_tree.get("m_LocalRotation"))
                    node_rec["localPos"] = safe_vec3(tr_tree.get("m_LocalPosition"))
                    node_rec["localEuler"] = quat_to_euler_deg(lq)
                    node_rec["localScale"] = safe_vec3(tr_tree.get("m_LocalScale"), (1.0, 1.0, 1.0))
                if ps_info is not None:
                    node_rec["particleSystem"] = ps_info
                if psr_info is not None:
                    node_rec["particleRenderer"] = psr_info
                if mf_mesh is not None or mr_mats:
                    node_rec["meshRenderer"] = {"mesh": mf_mesh, "materials": mr_mats}
                if smr_info is not None:
                    node_rec["skinnedMeshRenderer"] = smr_info
                if trail_info is not None:
                    node_rec["trailRenderer"] = trail_info
                if line_info is not None:
                    node_rec["lineRenderer"] = line_info
                if light_info is not None:
                    node_rec["light"] = light_info
                if anim_info is not None:
                    node_rec["animator"] = anim_info
                nodes.append(node_rec)

            if tr_tree is not None:
                for ch in tr_tree.get("m_Children") or []:
                    cpid = int((ch or {}).get("m_PathID", 0) or 0)
                    cho = self.pid_map.get(cpid)
                    if cho is None:
                        continue
                    try:
                        ch_go = int((cho.read_typetree().get("m_GameObject") or {}).get("m_PathID", 0) or 0)
                        walk(ch_go, cur_path)
                    except Exception:
                        pass

        walk(int(root_go_obj.path_id), "")
        pname = Path(container_path).stem
        return {
            "prefabName": pname,
            "containerPath": container_path,
            "sourceBundle": self.bname,
            "rootPathId": int(root_go_obj.path_id),
            "summary": {
                "nodeCount": len(nodes),
                "particleSystemCount": int(counts["particleSystem"]),
                "trailRendererCount": int(counts["trailRenderer"]),
                "lineRendererCount": int(counts["lineRenderer"]),
                "meshRendererCount": int(counts["meshRenderer"]),
                "skinnedMeshRendererCount": int(counts["skinnedMeshRenderer"]),
                "lightCount": int(counts["light"]),
                "animatorCount": int(counts["animator"]),
                "playableDirectorCount": int(counts["playableDirector"]),
                "maxDurationSec": round(max_dur, 4),
                "hasLooping": has_loop,
                "shaders": sorted(shaders_used),
                "blendModes": sorted(blends_used),
                "exportedMeshes": sorted(meshes_used),
                "exportedTextures": sorted(texs_used),
            },
            "nodes": nodes,
        }


def merge_shader_inventories(inventories: Sequence[List[Dict[str, Any]]]) -> List[Dict[str, Any]]:
    merged: Dict[str, Dict[str, Any]] = {}
    for inv in inventories:
        for row in inv:
            sh = row["shader"]
            cur = merged.get(sh)
            if cur is None:
                merged[sh] = {
                    "shader": sh,
                    "materialCount": row["materialCount"],
                    "blendModes": Counter(row["blendModes"]),
                    "textureProps": Counter(row["textureProps"]),
                    "sampleMaterials": list(row["sampleMaterials"]),
                    "bundles": set(row["bundles"]),
                }
            else:
                cur["materialCount"] += row["materialCount"]
                cur["blendModes"].update(row["blendModes"])
                cur["textureProps"].update(row["textureProps"])
                cur["bundles"].update(row["bundles"])
                for sm in row["sampleMaterials"]:
                    if len(cur["sampleMaterials"]) < 6 and sm not in cur["sampleMaterials"]:
                        cur["sampleMaterials"].append(sm)
    out = []
    for sh, cur in sorted(merged.items(), key=lambda kv: (-kv[1]["materialCount"], kv[0].lower())):
        dom = cur["blendModes"].most_common(1)[0][0] if cur["blendModes"] else "alpha"
        out.append(
            {
                "shader": sh,
                "materialCount": int(cur["materialCount"]),
                "dominantBlendMode": dom,
                "blendModes": dict(cur["blendModes"]),
                "textureProps": dict(cur["textureProps"].most_common(8)),
                "sampleMaterials": cur["sampleMaterials"],
                "bundles": sorted(cur["bundles"]),
                "remap": suggest_shader_remap(sh, dom),
            }
        )
    return out


# ---------------------------------------------------------------------------
# Timeline Parsers: Co Long (.playable) & Ha Lac (assets/config/effect/*.json)
# ---------------------------------------------------------------------------
def classify_colong_timeline(tl_id: str) -> str:
    low = tl_id.lower()
    for prefix in (
        "gl_skill_single_",
        "gl_skill_both_",
        "gl_skill_each_",
        "gl_skill_empty_",
        "gl_skill_buff_",
        "gl_skill_aoe_",
        "gl_skill_",
        "battle",
    ):
        if low.startswith(prefix):
            return prefix.rstrip("_")
    return "other"


def parse_colong_timelines(
    env_anim: Any,
    fx_prefabs_by_pid: Dict[int, Tuple[str, str]],
    fx_prefabs_by_stem: Dict[str, List[Tuple[str, str]]],
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    anim_pid: Dict[int, Any] = {int(o.path_id): o for o in env_anim.objects}
    anim_path_by_pid: Dict[int, str] = {}
    clip_by_stem: Dict[str, str] = {}
    playables: List[Tuple[str, Any]] = []
    for k, o in env_anim.container.items():
        anim_path_by_pid[int(o.path_id)] = k
        kl = k.lower()
        if kl.endswith(".anim"):
            clip_by_stem[Path(k).stem.lower()] = k
        elif kl.endswith(".playable"):
            playables.append((k, o))
    playables.sort(key=lambda kv: kv[0].lower())

    def resolve_prefab(pref_pid: int, display_name: str) -> Tuple[str, str, str, bool]:
        if pref_pid and pref_pid in fx_prefabs_by_pid:
            bname, cpath = fx_prefabs_by_pid[pref_pid]
            return Path(cpath).stem, cpath, bname, True
        pname = display_name.strip()
        if pref_pid and pref_pid in anim_pid:
            try:
                gname = str(getattr(anim_pid[pref_pid].read(), "m_Name", "") or "").strip()
                if gname:
                    pname = gname
            except Exception:
                pass
        if pname:
            hits = fx_prefabs_by_stem.get(pname.lower())
            if hits:
                bname, cpath = hits[0]
                return Path(cpath).stem, cpath, bname, True
        return pname, "", "", False

    timelines: List[Dict[str, Any]] = []
    total_vfx = 0
    resolved_vfx = 0
    total_audio = 0
    total_shake = 0
    total_hitstop = 0
    cat_counts: Counter[str] = Counter()

    for cpath, po in playables:
        tl_id = Path(cpath).stem
        try:
            pt = po.read_typetree()
        except Exception:
            continue

        animations: List[Dict[str, Any]] = []
        defender_hurts: List[Dict[str, Any]] = []
        vfx_events: List[Dict[str, Any]] = []
        ghost_events: List[Dict[str, Any]] = []
        audio_events: List[Dict[str, Any]] = []
        shake_events: List[Dict[str, Any]] = []
        hitstop_events: List[Dict[str, Any]] = []
        marker_events: List[Dict[str, Any]] = []
        dur_main = 0.0
        dur_any = 0.0

        def walk_track(tpid: int, stack: List[str], top_group: str, is_alt: bool) -> None:
            nonlocal dur_main, dur_any, total_vfx, resolved_vfx, total_audio, total_shake, total_hitstop
            to = anim_pid.get(tpid)
            if to is None:
                return
            try:
                tt = to.read_typetree()
            except Exception:
                return
            tname = str(tt.get("m_Name", "") or "").strip()
            muted = bool(tt.get("m_Muted", 0))

            if not stack:
                tl_low = tname.lower()
                if tl_low == "attacker":
                    top_group, is_alt = "Attacker", False
                elif tl_low == "defender":
                    # Co Long mutes Defender top-level group at edit time and enables it at runtime
                    top_group, is_alt = "Defender", False
                elif tl_low in ("die", "bighurt", "burst", "block"):
                    top_group, is_alt = tname, True
                else:
                    if muted:
                        return
                    top_group, is_alt = "Root", False
            else:
                if muted:
                    return

            new_stack = stack + [tname]
            tpath = "/".join(new_stack)

            for ch in tt.get("m_Children") or []:
                walk_track(int((ch or {}).get("m_PathID", 0) or 0), new_stack, top_group, is_alt)

            for clip in tt.get("m_Clips") or []:
                st = round(safe_float(clip.get("m_Start"), 0.0), 4)
                cd = round(safe_float(clip.get("m_Duration"), 0.0), 4)
                ci = round(safe_float(clip.get("m_ClipIn"), 0.0), 4)
                ts = round(safe_float(clip.get("m_TimeScale"), 1.0), 4)
                disp = str(clip.get("m_DisplayName", "") or "").strip()
                apid = int((clip.get("m_Asset") or {}).get("m_PathID", 0) or 0)
                ao = anim_pid.get(apid)
                if ao is None:
                    continue
                try:
                    at = ao.read_typetree()
                except Exception:
                    continue
                if st + cd > dur_any and not is_alt:
                    dur_any = st + cd

                # 1. AnimationPlayableAsset
                if "m_Clip" in at and "m_ApplyFootIK" in at:
                    cpid = int((at.get("m_Clip") or {}).get("m_PathID", 0) or 0)
                    co = anim_pid.get(cpid)
                    if co is not None and co.type.name != "AnimationClip":
                        continue
                    cname = str(getattr(co.read(), "m_Name", "") or disp) if co is not None else disp
                    if cname.lower().startswith("camera") or "camera" in tpath.lower():
                        continue
                    clip_cpath = anim_path_by_pid.get(cpid, "") or clip_by_stem.get(cname.lower(), "")
                    rec = {
                        "clipName": cname,
                        "clipContainerPath": clip_cpath,
                        "displayName": disp,
                        "trackGroup": top_group,
                        "isAlternateOutcome": is_alt,
                        "trackPath": tpath,
                        "startSec": st,
                        "durationSec": cd,
                        "clipInSec": ci,
                        "speed": ts,
                        "loop": bool(at.get("m_Loop", 0)),
                        "localPos": safe_vec3(at.get("m_Position")),
                        "localEuler": safe_vec3(at.get("m_EulerAngles")),
                    }
                    if top_group == "Defender" or is_alt:
                        defender_hurts.append(rec)
                        if top_group == "Defender" and any(w in cname.lower() for w in ("hurt", "hit", "knock", "fly", "fall")):
                            marker_events.append({"kind": "attack_hit", "timeSec": st, "source": f"defender_anim:{cname}"})
                    else:
                        animations.append(rec)
                        if st + cd > dur_main:
                            dur_main = st + cd

                # 2. CharacterControlPlayableAsset (VFX prefab spawn)
                elif "prefab" in at and "parentPath" in at:
                    pref_pid = int((at.get("prefab") or {}).get("m_PathID", 0) or 0)
                    pname, p_cpath, p_bundle, resolved = resolve_prefab(pref_pid, disp)
                    is_dummy = ("dummy" in pname.lower()) or (pname.lower().startswith(("ba", "na", "ma")) and not resolved)
                    if is_dummy:
                        continue
                    ppath = str(at.get("parentPath") or "")
                    sock = ppath.split("/")[-1] if ppath else "character_root"
                    lq = safe_quat(at.get("rotation"))
                    is_def = top_group == "Defender"
                    total_vfx += 1
                    if resolved:
                        resolved_vfx += 1
                    vfx_events.append(
                        {
                            "prefabName": pname,
                            "prefabContainerPath": p_cpath,
                            "sourceBundle": p_bundle,
                            "resolvedInCatalog": resolved,
                            "displayName": disp,
                            "timeSec": st,
                            "durationSec": cd,
                            "clipInSec": ci,
                            "speed": ts,
                            "attachBone": sock,
                            "parentPath": ppath,
                            "localPos": safe_vec3(at.get("position")),
                            "localQuat": lq,
                            "localEuler": quat_to_euler_deg(lq),
                            "localScale": safe_vec3(at.get("scale"), (1.0, 1.0, 1.0)),
                            "ignoreParent": False,
                            "ignoreParentRotation": bool(at.get("ignoreParentRotation", False)),
                            "isOnTarget": is_def,
                            "trackGroup": top_group,
                            "isAlternateOutcome": is_alt,
                            "raw": {
                                "isUseClickPosition": bool(at.get("isUseClickPosition", False)),
                                "isPrefabPauseActive": bool(at.get("isPrefabPauseActive", False)),
                                "isUseEmptyGameObject": bool(at.get("isUseEmptyGameObject", False)),
                            },
                        }
                    )

                # 3. AudioPlayableAsset
                elif "m_Clip" in at and "m_ClipProperties" in at:
                    total_audio += 1
                    apid_clip = int((at.get("m_Clip") or {}).get("m_PathID", 0) or 0)
                    ac_o = anim_pid.get(apid_clip)
                    ac_name = ""
                    if ac_o is not None:
                        try:
                            ac_name = str(getattr(ac_o.read(), "m_Name", "") or "")
                        except Exception:
                            pass
                    audio_events.append(
                        {
                            "timeSec": st,
                            "durationSec": cd,
                            "clipName": ac_name or disp,
                            "clipPath": anim_path_by_pid.get(apid_clip, ""),
                            "volume": round(safe_float((at.get("m_ClipProperties") or {}).get("volume"), 1.0), 3),
                            "loop": bool(at.get("m_Loop", 0)),
                            "trackGroup": top_group,
                        }
                    )

                # 4. CameraShakePlayableAsset
                elif "strength" in at and "vibrato" in at:
                    total_shake += 1
                    shake_events.append(
                        {
                            "timeSec": st,
                            "durationSec": cd,
                            "strength": round(safe_float(at.get("strength"), 0.0), 4),
                            "vibrato": int(safe_float(at.get("vibrato"), 0.0)),
                            "randomness": round(safe_float(at.get("randomness"), 0.0), 4),
                            "fadeOut": bool(at.get("fadeOut", 1)),
                            "trackGroup": top_group,
                        }
                    )

                # 5. BulletTimePlayable (hit-stop / slow-mo hints)
                elif "BulletTimeTimeScale" in at:
                    total_hitstop += 1
                    hitstop_events.append(
                        {
                            "timeSec": st,
                            "durationSec": cd,
                            "timeScale": round(safe_float(at.get("BulletTimeTimeScale"), 1.0), 4),
                            "trackGroup": top_group,
                        }
                    )

                # 6. GhostTrailPlayableAsset
                elif "internalTime" in at and "lifeTime" in at and "fadeTime" in at:
                    ghost_events.append(
                        {
                            "timeSec": st,
                            "durationSec": cd,
                            "intervalSec": round(safe_float(at.get("internalTime"), 0.2), 4),
                            "lifeTimeSec": round(safe_float(at.get("lifeTime"), 0.35), 4),
                            "fadeTimeSec": round(safe_float(at.get("fadeTime"), 0.3), 4),
                            "materialPath": disp,
                            "trackGroup": top_group,
                        }
                    )

                # 7. RadialBlurPlayableAsset
                elif "RadialBlur" in str(at.get("m_Name", "")):
                    marker_events.append({"kind": "radial_blur", "timeSec": st, "durationSec": cd, "trackGroup": top_group})

        for tr in pt.get("m_Tracks") or []:
            walk_track(int((tr or {}).get("m_PathID", 0) or 0), [], "Root", False)

        animations.sort(key=lambda x: x["startSec"])
        defender_hurts.sort(key=lambda x: x["startSec"])
        vfx_events.sort(key=lambda x: (x["timeSec"], x["prefabName"]))
        audio_events.sort(key=lambda x: x["timeSec"])
        shake_events.sort(key=lambda x: x["timeSec"])
        hitstop_events.sort(key=lambda x: x["timeSec"])
        marker_events.sort(key=lambda x: x["timeSec"])

        cat = classify_colong_timeline(tl_id)
        cat_counts[cat] += 1
        final_dur = dur_main if dur_main > 0.0 else dur_any
        timelines.append(
            {
                "id": tl_id,
                "game": "colong",
                "sourcePath": cpath,
                "description": "",
                "category": cat,
                "durationSec": round(final_dur, 4),
                "primaryClipName": animations[0]["clipName"] if animations else "",
                "animations": animations,
                "defenderHurtAnimations": defender_hurts,
                "vfxEvents": vfx_events,
                "ghostTrailEvents": ghost_events,
                "audioEvents": audio_events,
                "cameraShakeEvents": shake_events,
                "hitStopEvents": hitstop_events,
                "combatMarkerEvents": marker_events,
            }
        )

    summary = {
        "timelineCount": len(timelines),
        "categories": dict(cat_counts.most_common()),
        "totalVfxEvents": total_vfx,
        "resolvedVfxEvents": resolved_vfx,
        "totalAudioEvents": total_audio,
        "totalCameraShakeEvents": total_shake,
        "totalHitStopEvents": total_hitstop,
    }
    return timelines, summary


HALAC_ATTACH_MAP = {
    0: "character_root",
    1: "ha_Hand_R",
    2: "ha_Hand_L",
    3: "body_center",
    4: "head",
}


def classify_halac_timeline(tl_id: str, clip_name: str) -> str:
    low = (clip_name or tl_id).lower()
    if low.startswith("al"):
        return "animal"
    if "skill_wp" in low or "_wp" in low:
        return "weapon_skill"
    if "skill" in low:
        return "skill"
    if "atack" in low or "attack" in low:
        return "attack"
    return "other"


def parse_halac_timelines(
    env_cfg: Any,
    hl_prefabs_by_rel: Dict[str, Tuple[str, str]],
    hl_prefabs_by_stem: Dict[str, Tuple[str, str]],
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    eff_items = [
        (k, v)
        for k, v in env_cfg.container.items()
        if "effect/" in k.lower() and k.lower().endswith(".json")
    ]
    eff_items.sort(key=lambda kv: kv[0].lower())

    timelines: List[Dict[str, Any]] = []
    total_vfx = 0
    resolved_vfx = 0
    total_ghost = 0
    total_audio = 0
    total_shake = 0
    ev_type_counts: Counter[str] = Counter()
    cat_counts: Counter[str] = Counter()

    for cpath, obj in eff_items:
        tl_id = Path(cpath).stem
        try:
            raw = obj.read().m_Script
            if isinstance(raw, bytes):
                raw = raw.decode("utf-8-sig", "replace")
            data = json.loads(str(raw).lstrip("\ufeff"))
        except Exception:
            continue

        desc = str(data.get("Description") or "")
        clip_name = str(data.get("ClipName") or "")
        base_time = safe_float(data.get("Time"), 0.0)
        ev_list = data.get("EventList") or []

        vfx_events: List[Dict[str, Any]] = []
        ghost_events: List[Dict[str, Any]] = []
        audio_events: List[Dict[str, Any]] = []
        shake_events: List[Dict[str, Any]] = []
        marker_events: List[Dict[str, Any]] = []
        max_end = base_time

        for ev in ev_list:
            if not isinstance(ev, dict):
                continue
            ev_type = ev.get("Type")
            ev_type_counts[str(ev_type)] += 1
            t_sec = round(safe_float(ev.get("time"), 0.0), 4)
            if t_sec > max_end:
                max_end = t_sec

            if ev_type == 101:
                total_vfx += 1
                raw_pname = str(ev.get("prefabName") or "").replace("\\", "/").strip()
                norm_p = raw_pname.lower()
                stem = Path(norm_p).stem if norm_p else ""
                match = hl_prefabs_by_rel.get(norm_p) or (hl_prefabs_by_stem.get(stem) if stem else None)
                if match:
                    p_bundle, p_cpath = match
                    resolved = True
                    resolved_vfx += 1
                else:
                    p_bundle, p_cpath, resolved = "", "", False

                timeout = round(safe_float(ev.get("timeout"), 1.0), 4)
                if t_sec + timeout > max_end:
                    max_end = t_sec + timeout
                rel_path = str(ev.get("relativePath") or "")
                attach_pt = ev.get("parentAttachPoint")
                attach_bone = rel_path.split("/")[-1] if rel_path else HALAC_ATTACH_MAP.get(int(attach_pt or 0), f"attach_{attach_pt}")
                vfx_events.append(
                    {
                        "prefabName": raw_pname,
                        "prefabStem": stem,
                        "prefabContainerPath": p_cpath,
                        "sourceBundle": p_bundle,
                        "resolvedInCatalog": resolved,
                        "timeSec": t_sec,
                        "durationSec": timeout,
                        "clipInSec": 0.0,
                        "speed": 1.0,
                        "attachBone": attach_bone,
                        "parentPath": rel_path,
                        "localPos": safe_vec3(ev.get("position")),
                        "localEuler": safe_vec3(ev.get("rotation")),
                        "localScale": safe_vec3(ev.get("scale"), (1.0, 1.0, 1.0)),
                        "ignoreParent": bool(ev.get("ignoreParent", False)),
                        "ignoreParentRotation": bool(ev.get("ignoreParentRotation", False)),
                        "isOnTarget": bool(ev.get("isOnTarget", False)),
                        "trackGroup": "Defender" if ev.get("isOnTarget") else "Attacker",
                        "raw": {
                            "Type": 101,
                            "parentAttachPoint": attach_pt,
                            "targetAttachPoint": ev.get("targetAttachPoint"),
                            "attachPointPath": ev.get("attachPointPath"),
                            "isEmitter": bool(ev.get("isEmitter", False)),
                            "isEmitReverse": bool(ev.get("isEmitReverse", False)),
                            "isEmitForward": bool(ev.get("isEmitForward", False)),
                            "timeout": timeout,
                        },
                    }
                )

            elif ev_type == "GhostTrailEventNode":
                total_ghost += 1
                gdur = round(safe_float(ev.get("duration"), 0.5), 4)
                if t_sec + gdur > max_end:
                    max_end = t_sec + gdur
                ghost_events.append(
                    {
                        "timeSec": t_sec,
                        "durationSec": gdur,
                        "intervalSec": round(safe_float(ev.get("intervalTime"), 0.15), 4),
                        "lifeTimeSec": round(safe_float(ev.get("lifeTime"), 0.3), 4),
                        "fadeTimeSec": round(safe_float(ev.get("fadeTime"), 0.25), 4),
                        "materialPath": str(ev.get("materialPath") or ""),
                    }
                )

            elif ev_type in (102, "BattleAudioEventNode", "MoveSoundEventNode", "GroundConditionAudioEventNode"):
                total_audio += 1
                c_audio = str(ev.get("clipPath") or ev.get("audioName") or "")
                audio_events.append(
                    {
                        "timeSec": t_sec,
                        "delaySec": round(safe_float(ev.get("delay"), 0.0), 4),
                        "clipName": Path(c_audio).stem if c_audio else str(ev.get("title") or ""),
                        "clipPath": c_audio,
                        "type": str(ev_type),
                    }
                )

            elif ev_type == "ShakeCameraEventNode":
                total_shake += 1
                shake_events.append(
                    {
                        "timeSec": t_sec,
                        "durationSec": round(safe_float(ev.get("duration", ev.get("shakeTime")), 0.2), 4),
                        "strength": round(safe_float(ev.get("strength", ev.get("intensity", ev.get("power"))), 0.3), 4),
                        "raw": {k: v for k, v in ev.items() if k not in ("x", "y", "color", "title")},
                    }
                )

            else:
                kind_map = {
                    "BattleAttackEventNode": "attack_hit",
                    "BattleDodgeEventNode": "dodge",
                    "BattleBlinkEventNode": "blink",
                    "GroundConditionEffectNode": "ground_condition",
                }
                marker_events.append(
                    {
                        "kind": kind_map.get(str(ev_type), str(ev_type)),
                        "timeSec": t_sec,
                        "raw": {k: v for k, v in ev.items() if k not in ("x", "y", "color", "title")},
                    }
                )

        vfx_events.sort(key=lambda x: (x["timeSec"], x["prefabName"]))
        ghost_events.sort(key=lambda x: x["timeSec"])
        audio_events.sort(key=lambda x: x["timeSec"])
        shake_events.sort(key=lambda x: x["timeSec"])
        marker_events.sort(key=lambda x: x["timeSec"])

        cat = classify_halac_timeline(tl_id, clip_name)
        cat_counts[cat] += 1
        animations = (
            [
                {
                    "clipName": clip_name,
                    "clipContainerPath": "",
                    "trackGroup": "Attacker",
                    "startSec": 0.0,
                    "durationSec": round(max_end, 4),
                    "clipInSec": 0.0,
                    "speed": 1.0,
                    "loop": False,
                }
            ]
            if clip_name
            else []
        )

        timelines.append(
            {
                "id": tl_id,
                "game": "halac",
                "sourcePath": cpath,
                "description": desc,
                "category": cat,
                "durationSec": round(max_end, 4),
                "rawTime": round(base_time, 4),
                "primaryClipName": clip_name,
                "animations": animations,
                "defenderHurtAnimations": [],
                "vfxEvents": vfx_events,
                "ghostTrailEvents": ghost_events,
                "audioEvents": audio_events,
                "cameraShakeEvents": shake_events,
                "hitStopEvents": [],
                "combatMarkerEvents": marker_events,
            }
        )

    summary = {
        "timelineCount": len(timelines),
        "categories": dict(cat_counts.most_common()),
        "eventTypes": dict(ev_type_counts.most_common()),
        "totalVfxEvents": total_vfx,
        "resolvedVfxEvents": resolved_vfx,
        "totalGhostTrailEvents": total_ghost,
        "totalAudioEvents": total_audio,
        "totalCameraShakeEvents": total_shake,
    }
    return timelines, summary


# ---------------------------------------------------------------------------
# Gallery Proof Sheet Renderer (Textures + 3D Meshes + Counts & Shaders)
# ---------------------------------------------------------------------------
def load_glb_positions_indices(glb_path: Path) -> Tuple[np.ndarray, np.ndarray]:
    raw = glb_path.read_bytes()
    jlen = int.from_bytes(raw[12:16], "little")
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    bin_start = 20 + jlen + 8
    bin_data = raw[bin_start:]

    prim = gltf["meshes"][0]["primitives"][0]
    acc_p = gltf["accessors"][prim["attributes"]["POSITION"]]
    bv_p = gltf["bufferViews"][acc_p["bufferView"]]
    p_off = bv_p.get("byteOffset", 0) + acc_p.get("byteOffset", 0)
    pos = np.frombuffer(bin_data, dtype="<f4", count=acc_p["count"] * 3, offset=p_off).reshape(-1, 3)

    acc_i = gltf["accessors"][prim["indices"]]
    bv_i = gltf["bufferViews"][acc_i["bufferView"]]
    i_off = bv_i.get("byteOffset", 0) + acc_i.get("byteOffset", 0)
    idtype = "<u2" if acc_i["componentType"] == 5123 else "<u4"
    idx = np.frombuffer(bin_data, dtype=idtype, count=acc_i["count"], offset=i_off).astype(np.uint32)
    return pos, idx


def pick_diverse_textures(tex_records: Sequence[Dict[str, Any]], count: int = 24) -> List[Dict[str, Any]]:
    # Prioritize signature VFX keywords, clean border-zero alpha textures, and non-tiny sprites
    priority_kws = [
        "swastika", "bagua", "taiji", "thaicuc", "rong", "dragon", "slash", "daoguang", "sword",
        "fire", "flame", "lightning", "thunder", "lotus", "petal", "ring", "circle", "crater",
        "shock", "trail", "flash", "spark", "water", "ice", "smoke", "aura", "glow", "hit", "beam",
    ]
    scored = []
    for r in tex_records:
        if r["width"] < 64 or r["height"] < 64:
            continue
        low = r["id"].lower()
        kw_hit = -1
        for i, kw in enumerate(priority_kws):
            if kw in low:
                kw_hit = i
                break
        score = 0
        if kw_hit >= 0:
            score += 400 - kw_hit * 8
        if r["isBorderAlphaZero"]:
            score += 180
        if r["width"] >= 256 and r["height"] >= 256:
            score += 60
        score += min(50, r["bytes"] // 4096)
        scored.append((score, kw_hit, r))
    scored.sort(key=lambda x: (-x[0], x[2]["id"]))

    picked: List[Dict[str, Any]] = []
    used_kw: Counter[int] = Counter()
    seen_ids: set[str] = set()
    for _, kw, r in scored:
        if len(picked) >= count:
            break
        if kw >= 0 and used_kw[kw] >= 2:
            continue
        picked.append(r)
        seen_ids.add(r["id"])
        if kw >= 0:
            used_kw[kw] += 1
    for _, _, r in scored:
        if len(picked) >= count:
            break
        if r["id"] not in seen_ids:
            picked.append(r)
            seen_ids.add(r["id"])
    return picked


def pick_diverse_meshes(mesh_records: Sequence[Dict[str, Any]], count: int = 12) -> List[Dict[str, Any]]:
    priority_kws = [
        "rong", "dragon", "slash", "arc", "sword", "dao", "hand", "palm", "vortex", "ring",
        "cone", "twist", "cylind", "sphere", "wave", "lotus", "shield", "rock", "taiji", "bagua",
    ]
    scored = []
    for r in mesh_records:
        if r["tris"] < 12 or r["tris"] > 20000:
            continue
        low = r["id"].lower()
        kw_hit = -1
        for i, kw in enumerate(priority_kws):
            if kw in low:
                kw_hit = i
                break
        score = (350 - kw_hit * 10) if kw_hit >= 0 else 50
        if 40 <= r["tris"] <= 2500:
            score += 120
        scored.append((score, kw_hit, r))
    scored.sort(key=lambda x: (-x[0], x[2]["id"]))

    picked: List[Dict[str, Any]] = []
    used_kw: Counter[int] = Counter()
    seen: set[str] = set()
    for _, kw, r in scored:
        if len(picked) >= count:
            break
        if kw >= 0 and used_kw[kw] >= 2:
            continue
        picked.append(r)
        seen.add(r["id"])
        if kw >= 0:
            used_kw[kw] += 1
    for _, _, r in scored:
        if len(picked) >= count:
            break
        if r["id"] not in seen:
            picked.append(r)
            seen.add(r["id"])
    return picked


def make_checker(w: int, h: int, sq: int = 12) -> Image.Image:
    im = Image.new("RGB", (w, h), (18, 22, 30))
    dr = ImageDraw.Draw(im)
    for y in range(0, h, sq):
        for x in range(0, w, sq):
            if ((x // sq) + (y // sq)) % 2 == 0:
                dr.rectangle([x, y, x + sq - 1, y + sq - 1], fill=(30, 36, 48))
    return im


def render_vfx_gallery_proof(
    game_label: str,
    game_root: Path,
    vfx_manifest: Dict[str, Any],
    prefabs_summary: Dict[str, Any],
    timelines_summary: Dict[str, Any],
    shaders: Sequence[Dict[str, Any]],
    out_path: Path,
) -> None:
    font_title = vfx_base.load_ui_font(19, bold=True)
    font_sec = vfx_base.load_ui_font(14, bold=True)
    font_lbl = vfx_base.load_ui_font(11, bold=False)
    font_sm = vfx_base.load_ui_font(10, bold=False)

    tex_picks = pick_diverse_textures(vfx_manifest["textures"], count=24)
    mesh_picks = pick_diverse_meshes(vfx_manifest["meshes"], count=12)

    W = 1480
    # Layout heights: Header 88 + Textures (3 rows x 186) + Meshes (2 rows x 210) + Shader footer 175
    tex_cols, tex_rows = 8, 3
    tex_cell_w, tex_cell_h = 176, 182
    mesh_cols, mesh_rows = 6, 2
    mesh_cell_w, mesh_cell_h = 236, 208
    y_tex_start = 104
    y_mesh_start = y_tex_start + tex_rows * tex_cell_h + 36
    y_foot_start = y_mesh_start + mesh_rows * mesh_cell_h + 26
    H = y_foot_start + 172

    canvas = Image.new("RGB", (W, H), (11, 14, 21))
    dr = ImageDraw.Draw(canvas)

    # Header
    dr.rectangle([0, 0, W, 80], fill=(17, 23, 34))
    dr.line([(0, 80), (W, 80)], fill=(70, 96, 134), width=2)
    dr.text(
        (20, 12),
        f"WUXIA READY LIBRARY - {game_label.upper()} VFX, PREFAB & TIMELINE PROOF GALLERY (PURE PYTHON, ZERO UNITY)",
        fill=(255, 224, 136),
        font=font_title,
    )
    stats_line = (
        f"Textures: {vfx_manifest['textureCount']} unique ({vfx_manifest['borderAlphaZeroCount']} borderAlpha=0)  |  "
        f"3D Meshes: {vfx_manifest['meshCount']} unique GLBs  |  "
        f"Prefabs: {prefabs_summary['prefabCount']} (PS={prefabs_summary['totalParticleSystems']}, Trail={prefabs_summary['totalTrailRenderers']}, Light={prefabs_summary['totalLights']})  |  "
        f"Timelines: {timelines_summary['timelineCount']} (VFX spawns={timelines_summary['resolvedVfxEvents']}/{timelines_summary['totalVfxEvents']})  |  "
        f"Total VFX disk: {vfx_manifest['totalBytes'] / (1024 * 1024):.1f} MB"
    )
    dr.text((20, 46), stats_line, fill=(142, 236, 182), font=font_lbl)

    # Section 1: 24 Textures
    dr.text((20, y_tex_start - 22), "SECTION 1: 24 REPRESENTATIVE EXPORTED VFX TEXTURES (RGBA ON DARK CHECKER + BORDER-ALPHA STATUS)", fill=(180, 216, 255), font=font_sec)
    for idx_t, trec in enumerate(tex_picks):
        r_i, c_i = divmod(idx_t, tex_cols)
        x0 = 20 + c_i * (tex_cell_w + 6)
        y0 = y_tex_start + r_i * tex_cell_h
        dr.rectangle([x0, y0, x0 + tex_cell_w - 2, y0 + tex_cell_h - 6], fill=(17, 21, 30), outline=(56, 68, 92))
        thumb = make_checker(136, 136)
        try:
            tim = Image.open(game_root / trec["file"]).convert("RGBA")
            tim_r = tim.resize((136, 136), Image.Resampling.LANCZOS)
            thumb.paste(tim_r, (0, 0), tim_r)
        except Exception:
            pass
        canvas.paste(thumb, (x0 + 19, y0 + 6))
        dr.rectangle([x0 + 19, y0 + 6, x0 + 155, y0 + 142], outline=(82, 98, 126))
        lbl1 = trec["id"][:24]
        badge_col = (128, 240, 162) if trec["isBorderAlphaZero"] else (245, 200, 118)
        b_txt = "bA=0" if trec["isBorderAlphaZero"] else f"bA={trec['borderMaxAlpha']}"
        dr.text((x0 + 6, y0 + 146), lbl1, fill=(238, 224, 178), font=font_sm)
        dr.text((x0 + 6, y0 + 160), f"{trec['width']}x{trec['height']} {trec['bytes'] // 1024}KB {b_txt}", fill=badge_col, font=font_sm)

    # Section 2: 12 3D Meshes
    dr.text((20, y_mesh_start - 22), "SECTION 2: 12 REPRESENTATIVE EXPORTED 3D VFX MESH GLBS (ISOMETRIC WIREFRAME + SHADED)", fill=(180, 216, 255), font=font_sec)
    is_hl = "halac" in game_label.lower()
    src_tag = "native_ws" if is_hl else "native_colong"
    for idx_m, mrec in enumerate(mesh_picks):
        r_i, c_i = divmod(idx_m, mesh_cols)
        x0 = 20 + c_i * (mesh_cell_w + 8)
        y0 = y_mesh_start + r_i * mesh_cell_h
        dr.rectangle([x0, y0, x0 + mesh_cell_w - 2, y0 + mesh_cell_h - 6], fill=(17, 21, 30), outline=(56, 68, 92))
        try:
            pos, m_idx = load_glb_positions_indices(game_root / mrec["file"])
            tile = vfx_base.render_mesh_tile(pos, m_idx, size=164, source=src_tag)
            canvas.paste(tile, (x0 + 35, y0 + 6))
        except Exception:
            pass
        dr.text((x0 + 8, y0 + 173), mrec["id"][:30], fill=(240, 224, 172), font=font_sm)
        dr.text((x0 + 8, y0 + 187), f"{mrec['tris']}t / {mrec['verts']}v / {mrec['bytes'] // 1024}KB", fill=(142, 224, 248), font=font_sm)

    # Section 3: Top Shaders & Summary Box
    dr.rectangle([20, y_foot_start, W - 20, H - 16], fill=(16, 21, 31), outline=(72, 92, 126))
    dr.text(
        (32, y_foot_start + 10),
        f"SECTION 3: TOP SHADERS ({len(shaders)} UNIQUE) & TIMELINE COVERAGE SUMMARY",
        fill=(255, 220, 128),
        font=font_sec,
    )
    for i, srec in enumerate(shaders[:12]):
        col_i = i // 6
        row_i = i % 6
        sx = 32 + col_i * 716
        sy = y_foot_start + 34 + row_i * 19
        line = (
            f"{srec['materialCount']:4d}m | {srec['shader'][:33]:33s} | "
            f"{srec['dominantBlendMode']:10s} -> {srec['remap']['unityRemap'][:34]}"
        )
        dr.text((sx, sy), line, fill=(214, 228, 246), font=font_sm)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)


# ---------------------------------------------------------------------------
# Game Export Orchestrators (Co Long & Ha Lac)
# ---------------------------------------------------------------------------
def export_colong(colong_bundles: Path, out_root: Path, skip_proofs: bool) -> Dict[str, Any]:
    import UnityPy

    t0 = time.time()
    fx_path = colong_bundles / "effects"
    anim_path = colong_bundles / "animation"
    if not fx_path.is_file() or not anim_path.is_file():
        raise FileNotFoundError(f"Missing Co Long AssetBundles: {fx_path} / {anim_path}")

    print(f"[COLONG] Loading read-only AssetBundles: {fx_path.name} + {anim_path.name} ...")
    env_fx = UnityPy.load(str(fx_path))
    env_anim = UnityPy.load(str(anim_path))

    game_out = out_root / "colong"
    tex_dir = game_out / "vfx" / "textures"
    mesh_dir = game_out / "vfx" / "meshes"

    print("[COLONG] Exporting deduplicated VFX textures (effects + animation)...")
    tex_recs, tex_pid_map, tex_name_map, tex_errs = export_unique_textures(
        [("effects", env_fx), ("animation", env_anim)], tex_dir
    )
    print(f"[COLONG] Exported {len(tex_recs)} unique PNGs (decode skips={len(tex_errs)})")

    print("[COLONG] Exporting deduplicated 3D VFX meshes (effects + animation)...")
    mesh_recs, mesh_pid_map, mesh_name_map, mesh_errs = export_unique_meshes(
        [("effects", env_fx), ("animation", env_anim)], mesh_dir
    )
    print(f"[COLONG] Exported {len(mesh_recs)} unique GLBs (decode skips={len(mesh_errs)})")

    total_vfx_bytes = sum(r["bytes"] for r in tex_recs) + sum(r["bytes"] for r in mesh_recs)
    bzero_count = sum(1 for r in tex_recs if r["isBorderAlphaZero"])
    vfx_manifest = {
        "schemaVersion": "1.0.0-wuxia-vfx-library",
        "game": "colong",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "sourceBundles": ["effects", "animation"],
        "textureCount": len(tex_recs),
        "meshCount": len(mesh_recs),
        "borderAlphaZeroCount": bzero_count,
        "totalBytes": int(total_vfx_bytes),
        "decodeErrors": {"textures": len(tex_errs), "meshes": len(mesh_errs)},
        "textures": tex_recs,
        "meshes": mesh_recs,
    }
    write_json_ascii(game_out / "vfx" / "vfx_manifest.json", vfx_manifest, compact=False)

    print("[COLONG] Parsing all VFX prefabs & shader inventory...")
    fx_insp = BundleVfxInspector("effects", env_fx, tex_pid_map, tex_name_map, mesh_pid_map, mesh_name_map)
    anim_insp = BundleVfxInspector("animation", env_anim, tex_pid_map, tex_name_map, mesh_pid_map, mesh_name_map)

    prefabs: List[Dict[str, Any]] = []
    fx_prefabs_by_pid: Dict[int, Tuple[str, str]] = {}
    fx_prefabs_by_stem: Dict[str, List[Tuple[str, str]]] = defaultdict(list)

    fx_prefab_items = sorted(
        [(k, o) for k, o in env_fx.container.items() if k.lower().endswith(".prefab")],
        key=lambda kv: kv[0].lower(),
    )
    for ck, go_obj in fx_prefab_items:
        fx_prefabs_by_pid[int(go_obj.path_id)] = ("effects", ck)
        fx_prefabs_by_stem[Path(ck).stem.lower()].append(("effects", ck))
        prefabs.append(fx_insp.inspect_prefab(ck, go_obj))

    # Also capture any animation-bundle-only VFX prefabs if present
    for ck, go_obj in sorted(
        [(k, o) for k, o in env_anim.container.items() if k.lower().endswith(".prefab")],
        key=lambda kv: kv[0].lower(),
    ):
        stem_low = Path(ck).stem.lower()
        if stem_low not in fx_prefabs_by_stem:
            fx_prefabs_by_stem[stem_low].append(("animation", ck))
            prefabs.append(anim_insp.inspect_prefab(ck, go_obj))

    shaders = merge_shader_inventories([fx_insp.collect_shader_inventory(), anim_insp.collect_shader_inventory()])
    write_json_ascii(
        game_out / "shader_inventory.json",
        {"schemaVersion": "1.0.0-wuxia-shader-inventory", "game": "colong", "shaderCount": len(shaders), "shaders": shaders},
    )

    prefabs_summary = {
        "prefabCount": len(prefabs),
        "totalParticleSystems": sum(p["summary"]["particleSystemCount"] for p in prefabs),
        "totalTrailRenderers": sum(p["summary"]["trailRendererCount"] for p in prefabs),
        "totalLineRenderers": sum(p["summary"]["lineRendererCount"] for p in prefabs),
        "totalLights": sum(p["summary"]["lightCount"] for p in prefabs),
        "totalAnimators": sum(p["summary"]["animatorCount"] for p in prefabs),
        "shaderCount": len(shaders),
    }
    write_json_ascii(
        game_out / "prefabs_catalog.json",
        {
            "schemaVersion": "1.0.0-wuxia-prefabs-catalog",
            "game": "colong",
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "summary": prefabs_summary,
            "shaders": shaders,
            "prefabs": prefabs,
        },
        compact=True,
    )

    print("[COLONG] Parsing all .playable timelines from animation bundle...")
    timelines, tl_summary = parse_colong_timelines(env_anim, fx_prefabs_by_pid, fx_prefabs_by_stem)
    tl_summary["effectsInternalPlayablesCount"] = sum(
        1 for k in env_fx.container.keys() if k.lower().endswith(".playable")
    )
    write_json_ascii(
        game_out / "timelines_catalog.json",
        {
            "schemaVersion": "1.0.0-wuxia-timelines-catalog",
            "game": "colong",
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "sourceBundles": ["animation", "effects"],
            "summary": tl_summary,
            "timelines": timelines,
        },
        compact=False,
    )

    proof_path = out_root / "qa_proofs" / "colong_vfx_gallery_proof.png"
    if not skip_proofs:
        print(f"[COLONG] Rendering gallery proof -> {proof_path}")
        render_vfx_gallery_proof("Co Long", game_out, vfx_manifest, prefabs_summary, tl_summary, shaders, proof_path)

    elapsed = time.time() - t0
    print(
        f"[COLONG DONE] {elapsed:.1f}s | tex={len(tex_recs)} mesh={len(mesh_recs)} "
        f"prefabs={len(prefabs)} timelines={len(timelines)} shaders={len(shaders)} "
        f"vfxMB={total_vfx_bytes / (1024 * 1024):.1f}"
    )
    return {
        "textures": len(tex_recs),
        "borderAlphaZeroTextures": bzero_count,
        "meshes": len(mesh_recs),
        "prefabs": len(prefabs),
        "timelines": len(timelines),
        "shaders": len(shaders),
        "vfxBytes": int(total_vfx_bytes),
        "proofPath": str(proof_path),
    }


def export_halac(halac_bundles: Path, out_root: Path, skip_proofs: bool) -> Dict[str, Any]:
    import UnityPy

    t0 = time.time()
    e1_path = halac_bundles / "effects"
    e2_path = halac_bundles / "effects2"
    cfg_path = halac_bundles / "config"
    for p in (e1_path, e2_path, cfg_path):
        if not p.is_file():
            raise FileNotFoundError(f"Missing Ha Lac AssetBundle: {p}")

    print(f"[HALAC] Loading read-only AssetBundles: effects + effects2 + config ...")
    env_e1 = UnityPy.load(str(e1_path))
    env_e2 = UnityPy.load(str(e2_path))
    env_cfg = UnityPy.load(str(cfg_path))

    game_out = out_root / "halac"
    tex_dir = game_out / "vfx" / "textures"
    mesh_dir = game_out / "vfx" / "meshes"

    print("[HALAC] Exporting deduplicated VFX textures (effects + effects2)...")
    tex_recs, tex_pid_map, tex_name_map, tex_errs = export_unique_textures(
        [("effects", env_e1), ("effects2", env_e2)], tex_dir
    )
    print(f"[HALAC] Exported {len(tex_recs)} unique PNGs (decode skips={len(tex_errs)})")

    print("[HALAC] Exporting deduplicated 3D VFX meshes (effects + effects2)...")
    mesh_recs, mesh_pid_map, mesh_name_map, mesh_errs = export_unique_meshes(
        [("effects", env_e1), ("effects2", env_e2)], mesh_dir
    )
    print(f"[HALAC] Exported {len(mesh_recs)} unique GLBs (decode skips={len(mesh_errs)})")

    total_vfx_bytes = sum(r["bytes"] for r in tex_recs) + sum(r["bytes"] for r in mesh_recs)
    bzero_count = sum(1 for r in tex_recs if r["isBorderAlphaZero"])
    vfx_manifest = {
        "schemaVersion": "1.0.0-wuxia-vfx-library",
        "game": "halac",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "sourceBundles": ["effects", "effects2"],
        "textureCount": len(tex_recs),
        "meshCount": len(mesh_recs),
        "borderAlphaZeroCount": bzero_count,
        "totalBytes": int(total_vfx_bytes),
        "decodeErrors": {"textures": len(tex_errs), "meshes": len(mesh_errs)},
        "textures": tex_recs,
        "meshes": mesh_recs,
    }
    write_json_ascii(game_out / "vfx" / "vfx_manifest.json", vfx_manifest, compact=False)

    print("[HALAC] Parsing all VFX prefabs (effects + effects2) & shader inventory...")
    insp_e1 = BundleVfxInspector("effects", env_e1, tex_pid_map, tex_name_map, mesh_pid_map, mesh_name_map)
    insp_e2 = BundleVfxInspector("effects2", env_e2, tex_pid_map, tex_name_map, mesh_pid_map, mesh_name_map)

    prefabs: List[Dict[str, Any]] = []
    hl_prefabs_by_rel: Dict[str, Tuple[str, str]] = {}
    hl_prefabs_by_stem: Dict[str, Tuple[str, str]] = {}

    for bname, env, insp in (("effects", env_e1, insp_e1), ("effects2", env_e2, insp_e2)):
        items = sorted(
            [(k, o) for k, o in env.container.items() if k.lower().endswith(".prefab")],
            key=lambda kv: kv[0].lower(),
        )
        for ck, go_obj in items:
            stem_low = Path(ck).stem.lower()
            hl_prefabs_by_stem[stem_low] = (bname, ck)
            kl = ck.lower()
            pos_ep = kl.find("effect_prefab/")
            if pos_ep >= 0:
                hl_prefabs_by_rel[kl[pos_ep:].removesuffix(".prefab")] = (bname, ck)
            prefabs.append(insp.inspect_prefab(ck, go_obj))

    shaders = merge_shader_inventories([insp_e1.collect_shader_inventory(), insp_e2.collect_shader_inventory()])
    write_json_ascii(
        game_out / "shader_inventory.json",
        {"schemaVersion": "1.0.0-wuxia-shader-inventory", "game": "halac", "shaderCount": len(shaders), "shaders": shaders},
    )

    prefabs_summary = {
        "prefabCount": len(prefabs),
        "totalParticleSystems": sum(p["summary"]["particleSystemCount"] for p in prefabs),
        "totalTrailRenderers": sum(p["summary"]["trailRendererCount"] for p in prefabs),
        "totalLineRenderers": sum(p["summary"]["lineRendererCount"] for p in prefabs),
        "totalLights": sum(p["summary"]["lightCount"] for p in prefabs),
        "totalAnimators": sum(p["summary"]["animatorCount"] for p in prefabs),
        "shaderCount": len(shaders),
    }
    write_json_ascii(
        game_out / "prefabs_catalog.json",
        {
            "schemaVersion": "1.0.0-wuxia-prefabs-catalog",
            "game": "halac",
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "summary": prefabs_summary,
            "shaders": shaders,
            "prefabs": prefabs,
        },
        compact=True,
    )

    print("[HALAC] Parsing all effect JSONs from config bundle...")
    timelines, tl_summary = parse_halac_timelines(env_cfg, hl_prefabs_by_rel, hl_prefabs_by_stem)
    write_json_ascii(
        game_out / "timelines_catalog.json",
        {
            "schemaVersion": "1.0.0-wuxia-timelines-catalog",
            "game": "halac",
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "sourceBundles": ["config", "effects", "effects2"],
            "summary": tl_summary,
            "timelines": timelines,
        },
        compact=False,
    )

    proof_path = out_root / "qa_proofs" / "halac_vfx_gallery_proof.png"
    if not skip_proofs:
        print(f"[HALAC] Rendering gallery proof -> {proof_path}")
        render_vfx_gallery_proof("Ha Lac", game_out, vfx_manifest, prefabs_summary, tl_summary, shaders, proof_path)

    elapsed = time.time() - t0
    print(
        f"[HALAC DONE] {elapsed:.1f}s | tex={len(tex_recs)} mesh={len(mesh_recs)} "
        f"prefabs={len(prefabs)} timelines={len(timelines)} shaders={len(shaders)} "
        f"vfxMB={total_vfx_bytes / (1024 * 1024):.1f}"
    )
    return {
        "textures": len(tex_recs),
        "borderAlphaZeroTextures": bzero_count,
        "meshes": len(mesh_recs),
        "prefabs": len(prefabs),
        "timelines": len(timelines),
        "shaders": len(shaders),
        "vfxBytes": int(total_vfx_bytes),
        "proofPath": str(proof_path),
    }


def main() -> None:
    repo_root = vfx_base.resolve_default_repo_root()
    parser = argparse.ArgumentParser(description="Export Wuxia Ready VFX, Prefab & Timeline Library (Co Long + Ha Lac)")
    parser.add_argument("--colong-bundles", type=Path, default=resolve_default_colong_bundles(repo_root))
    parser.add_argument("--halac-bundles", type=Path, default=resolve_default_halac_bundles(repo_root))
    parser.add_argument("--out-dir", type=Path, default=resolve_default_out_dir(repo_root))
    parser.add_argument("--games", choices=("both", "colong", "halac"), default="both")
    parser.add_argument("--unitypy-path", type=str, default=vfx_base.resolve_default_unitypy_path(repo_root))
    parser.add_argument("--skip-proofs", action="store_true")
    parser.add_argument("--refresh-proofs-only", action="store_true")
    args = parser.parse_args()

    if args.unitypy_path and args.unitypy_path not in sys.path:
        sys.path.insert(0, args.unitypy_path)

    args.out_dir.mkdir(parents=True, exist_ok=True)
    summary_path = args.out_dir / "vfx_export_summary.json"
    results: Dict[str, Any] = {}
    if summary_path.is_file():
        try:
            prev = json.loads(summary_path.read_text(encoding="utf-8"))
            if isinstance(prev.get("games"), dict):
                results.update(prev["games"])
        except Exception:
            pass

    if args.refresh_proofs_only:
        for gk, glabel in (("colong", "Co Long"), ("halac", "Ha Lac")):
            if args.games != "both" and args.games != gk:
                continue
            gdir = args.out_dir / gk
            vm = json.loads((gdir / "vfx" / "vfx_manifest.json").read_text(encoding="utf-8"))
            sh_doc = json.loads((gdir / "shader_inventory.json").read_text(encoding="utf-8"))
            # Re-classify blend mode and remap hints cleanly on shader inventory
            for srec in sh_doc.get("shaders", []):
                dom = infer_blend_mode(srec["shader"], {}, [])
                if dom != "opaque" or srec.get("dominantBlendMode") == "opaque":
                    srec["dominantBlendMode"] = dom
                srec["remap"] = suggest_shader_remap(srec["shader"], srec["dominantBlendMode"])
            write_json_ascii(gdir / "shader_inventory.json", sh_doc)
            pf_doc = json.loads((gdir / "prefabs_catalog.json").read_text(encoding="utf-8"))
            pf_doc["shaders"] = sh_doc["shaders"]
            write_json_ascii(gdir / "prefabs_catalog.json", pf_doc, compact=True)
            tl_doc = json.loads((gdir / "timelines_catalog.json").read_text(encoding="utf-8"))
            proof_path = args.out_dir / "qa_proofs" / f"{gk}_vfx_gallery_proof.png"
            render_vfx_gallery_proof(glabel, gdir, vm, pf_doc["summary"], tl_doc["summary"], sh_doc["shaders"], proof_path)
            results[gk] = {
                "textures": vm["textureCount"],
                "borderAlphaZeroTextures": vm["borderAlphaZeroCount"],
                "meshes": vm["meshCount"],
                "prefabs": pf_doc["summary"]["prefabCount"],
                "timelines": tl_doc["summary"]["timelineCount"],
                "shaders": len(sh_doc["shaders"]),
                "vfxBytes": vm["totalBytes"],
                "proofPath": str(proof_path),
            }
    else:
        if args.games in ("both", "colong"):
            results["colong"] = export_colong(args.colong_bundles, args.out_dir, args.skip_proofs)
        if args.games in ("both", "halac"):
            results["halac"] = export_halac(args.halac_bundles, args.out_dir, args.skip_proofs)

    write_json_ascii(
        summary_path,
        {
            "schemaVersion": "1.0.0-wuxia-vfx-export-summary",
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "games": results,
        },
    )
    print(f"[ALL DONE] Summary written to {summary_path}")


if __name__ == "__main__":
    main()
