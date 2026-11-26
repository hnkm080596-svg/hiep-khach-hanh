"""Five-Gate Pre-Upload Verifier and Visual Proof Renderer for the Wuxia Ready Library.

Verifies the cloud-ready Co Long + Ha Lac library before upload to Google Drive
so Zero-GPU / Zero-Unity Cloud Agents can build 1:1 authentic combat kits offline.

Mandatory Pre-Upload Gates:
  Gate 1: VFX and Timeline Parity (PNG decode/border-alpha, GLB mesh/normals/bounds,
          prefabs_catalog.json, timelines_catalog.json, gallery proofs).
  Gate 2: Weapon Grip and PBR Parity (weapons_calib.json, <= 500 KB GLBs, wp3001a
          reference parity vs repo wp3001a_saber.glb, Blender EEVEE grip proof PNG).
  Gate 3: Zero-Unity Anim Rebuild Parity (pure-Python build_kit_from_cloud_library.py
          rebuild of hero_anim_thieu_lam_dao.glb clips, quaternion error < 0.6 deg,
          Pelvis translation error < 0.003 m, Ha Lac ba026 + dd001 test, proof PNG).
  Gate 4: 1:1 Visual Preview Coverage and Zero-Pink Check (16 FPS GIF <= 850 KB per
          combat skill, 0 magenta pixels [R>230, G<40, B>230], grouped 4x4 sheets).
  Gate 5: Repo Checks (npm run qa:check, npx tsc --noEmit, asciiComments.test.ts,
          ws3dAssets.test.ts).

Usage:
  python scripts/proto/verify_wuxia_ready_library.py --gates 1,2,3,4,5
  python scripts/proto/verify_wuxia_ready_library.py --gates 5
  python scripts/proto/verify_wuxia_ready_library.py --self-test-glb
"""

from __future__ import annotations

import argparse
import json
import math
import os
import platform
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

# Detect Blender headless worker mode before importing optional scientific packages.
IS_BLENDER_WORKER = "--blender-worker" in sys.argv


def resolve_repo_root() -> Path:
    env_root = os.environ.get("CLOUD_REPO_ROOT")
    if env_root:
        p = Path(env_root)
        if p.exists():
            return p
    return Path(__file__).resolve().parents[2]


def resolve_default_stage_root(repo_root: Path) -> Path:
    env_lib = os.environ.get("WUXIA_READY_LIBRARY_DIR")
    if env_lib:
        return Path(env_lib)
    local_stage = repo_root / "tools" / "wuxia-sprite-pipeline" / "work" / "_wuxia_ready_library"
    if local_stage.exists() or os.name == "nt":
        return local_stage
    cloud_drive = os.environ.get("CLOUD_DRIVE_ROOT", "/mnt/gdrive/HiepKhachHanh_Cloud")
    return Path(cloud_drive) / "04_wuxia_ready_library"


def resolve_default_blender() -> Path | None:
    env_b = os.environ.get("WUXIA_BLENDER_EXE") or os.environ.get("BLENDER_EXE")
    if env_b and Path(env_b).exists():
        return Path(env_b)
    which_b = shutil.which("blender")
    if which_b:
        return Path(which_b)
    win_candidates = [
        Path(r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"),
        Path(r"C:\Program Files\Blender Foundation\Blender 5.0\blender.exe"),
        Path(r"C:\Program Files\Blender Foundation\Blender 4.5\blender.exe"),
    ]
    for cand in win_candidates:
        if cand.exists():
            return cand
    return None


# =============================================================================
# GLB Binary Parser and Animation Track Math (Pure Python + NumPy)
# =============================================================================

GLTF_MAGIC = 0x46546C67
GLTF_CHUNK_JSON = 0x4E4F534A
GLTF_CHUNK_BIN = 0x004E4942

COMP_DTYPE = {
    5120: ("b", 1),
    5121: ("B", 1),
    5122: ("h", 2),
    5123: ("H", 2),
    5125: ("I", 4),
    5126: ("f", 4),
}

TYPE_NUM_COMPS = {
    "SCALAR": 1,
    "VEC2": 2,
    "VEC3": 3,
    "VEC4": 4,
    "MAT2": 4,
    "MAT3": 9,
    "MAT4": 16,
}

MAX_WEAPON_BYTES = 500 * 1024
MAX_ANIM_PACK_BYTES = 1200 * 1024
MAX_GIF_BYTES = 850 * 1024
MAX_QUAT_ERR_DEG = 0.6
MAX_PELVIS_ERR_M = 0.003

GOLDEN_DAO_CLIPS = (
    "combat_idle_saber",
    "attack_nm_tu_bi_1",
    "attack_nm_tu_bi_2",
    "attack_nm_tu_bi_3",
    "skill_nm_tu_bi_roar",
)

GOLDEN_DAO_SOURCE_MAP = {
    "combat_idle_saber": {"source": "fight_single_idle04", "fps": 12, "startFrame": 0, "endFrame": 36, "loop": True},
    "attack_nm_tu_bi_1": {"source": "gl_skill_single_100", "fps": 24, "startFrame": 2, "endFrame": 25, "loop": False},
    "attack_nm_tu_bi_2": {"source": "gl_skill_single_101", "fps": 24, "startFrame": 2, "endFrame": 25, "loop": False},
    "attack_nm_tu_bi_3": {
        "source": "gl_skill_single_015",
        "fps": 24,
        "startFrame": 2,
        "endFrame": 29,
        "loop": False,
        "blendToIdleFromFrame": 17,
    },
    "skill_nm_tu_bi_roar": {
        "source": "gl_skill_single_054",
        "fps": 24,
        "startFrame": 0,
        "endFrame": 49,
        "loop": False,
        "blendToIdleFromFrame": 40,
    },
}


def load_glb(path: Path) -> tuple[dict[str, Any], bytes]:
    raw = path.read_bytes()
    if len(raw) < 20:
        raise ValueError(f"GLB too short ({len(raw)} bytes): {path}")
    magic, version, total_len = struct.unpack_from("<III", raw, 0)
    if magic != GLTF_MAGIC or version != 2:
        raise ValueError(f"Invalid GLB header (magic={hex(magic)}, v={version}): {path}")
    if total_len > len(raw):
        raise ValueError(f"Truncated GLB (header={total_len}, actual={len(raw)}): {path}")

    offset = 12
    gltf_json: dict[str, Any] | None = None
    bin_chunk = b""
    while offset + 8 <= total_len:
        chunk_len, chunk_type = struct.unpack_from("<II", raw, offset)
        offset += 8
        payload = raw[offset : offset + chunk_len]
        offset += chunk_len
        if chunk_type == GLTF_CHUNK_JSON:
            gltf_json = json.loads(payload.decode("utf-8"))
        elif chunk_type == GLTF_CHUNK_BIN:
            bin_chunk = payload
    if gltf_json is None:
        raise ValueError(f"Missing JSON chunk in GLB: {path}")
    return gltf_json, bin_chunk


def read_accessor_np(gltf: dict[str, Any], bin_data: bytes, acc_idx: int) -> Any:
    import numpy as np

    acc = gltf["accessors"][acc_idx]
    count = int(acc["count"])
    comp_type = int(acc["componentType"])
    acc_type = str(acc["type"])
    normalized = bool(acc.get("normalized", False))
    n_comps = TYPE_NUM_COMPS[acc_type]
    fmt_char, comp_size = COMP_DTYPE[comp_type]

    bv_idx = acc.get("bufferView")
    if bv_idx is None:
        return np.zeros((count, n_comps) if n_comps > 1 else (count,), dtype=np.float32)

    bv = gltf["bufferViews"][int(bv_idx)]
    base_off = int(bv.get("byteOffset", 0)) + int(acc.get("byteOffset", 0))
    stride = int(bv.get("byteStride", 0)) or (comp_size * n_comps)

    out = np.empty((count, n_comps), dtype=np.float64)
    unpack_fmt = "<" + (fmt_char * n_comps)
    for i in range(count):
        vals = struct.unpack_from(unpack_fmt, bin_data, base_off + i * stride)
        out[i] = vals

    if normalized:
        if comp_type == 5120:
            out = np.maximum(out / 127.0, -1.0)
        elif comp_type == 5121:
            out = out / 255.0
        elif comp_type == 5122:
            out = np.maximum(out / 32767.0, -1.0)
        elif comp_type == 5123:
            out = out / 65535.0

    return out[:, 0] if n_comps == 1 else out


def inspect_mesh_glb(path: Path) -> dict[str, Any]:
    import numpy as np

    gltf, bin_data = load_glb(path)
    meshes = gltf.get("meshes", [])
    total_verts = 0
    total_tris = 0
    has_normals = False
    has_uv = False
    all_mins: list[Any] = []
    all_maxs: list[Any] = []
    invalid_numeric = False

    for mesh in meshes:
        for prim in mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "POSITION" not in attrs:
                continue
            pos = read_accessor_np(gltf, bin_data, int(attrs["POSITION"]))
            if pos.size == 0 or not np.all(np.isfinite(pos)):
                invalid_numeric = True
                continue
            total_verts += int(pos.shape[0])
            all_mins.append(pos.min(axis=0))
            all_maxs.append(pos.max(axis=0))
            if "NORMAL" in attrs:
                nrm = read_accessor_np(gltf, bin_data, int(attrs["NORMAL"]))
                if nrm.size > 0 and np.all(np.isfinite(nrm)):
                    has_normals = True
                else:
                    invalid_numeric = True
            if "TEXCOORD_0" in attrs:
                has_uv = True
            if "indices" in prim:
                idx = read_accessor_np(gltf, bin_data, int(prim["indices"]))
                total_tris += int(idx.shape[0]) // 3
            else:
                total_tris += int(pos.shape[0]) // 3

    bmin = np.min(np.vstack(all_mins), axis=0).tolist() if all_mins else [0.0, 0.0, 0.0]
    bmax = np.max(np.vstack(all_maxs), axis=0).tolist() if all_maxs else [0.0, 0.0, 0.0]
    span = [float(bmax[i] - bmin[i]) for i in range(3)]
    return {
        "bytes": path.stat().st_size,
        "meshes": len(meshes),
        "materials": len(gltf.get("materials", [])),
        "verts": total_verts,
        "tris": total_tris,
        "hasNormals": has_normals,
        "hasUv": has_uv,
        "boundsMin": [round(float(x), 4) for x in bmin],
        "boundsMax": [round(float(x), 4) for x in bmax],
        "span": [round(float(x), 4) for x in span],
        "validNumeric": not invalid_numeric and total_verts > 0 and total_tris > 0,
    }


def _slerp(q0: Any, q1: Any, alpha: float) -> Any:
    import numpy as np

    n0 = np.linalg.norm(q0)
    n1 = np.linalg.norm(q1)
    if n0 > 1e-8:
        q0 = q0 / n0
    if n1 > 1e-8:
        q1 = q1 / n1
    dot = float(np.dot(q0, q1))
    if dot < 0.0:
        q1 = -q1
        dot = -dot
    if dot > 0.9995:
        out = q0 + alpha * (q1 - q0)
        return out / max(1e-8, float(np.linalg.norm(out)))
    theta_0 = math.acos(max(-1.0, min(1.0, dot)))
    sin_t0 = math.sin(theta_0)
    s0 = math.sin((1.0 - alpha) * theta_0) / sin_t0
    s1 = math.sin(alpha * theta_0) / sin_t0
    out = s0 * q0 + s1 * q1
    return out / max(1e-8, float(np.linalg.norm(out)))


def _sample_track(times: Any, values: Any, t: float, is_quat: bool) -> Any:
    import numpy as np

    if len(times) == 1 or t <= float(times[0]):
        v = values[0]
        return v / max(1e-8, float(np.linalg.norm(v))) if is_quat else v
    if t >= float(times[-1]):
        v = values[-1]
        return v / max(1e-8, float(np.linalg.norm(v))) if is_quat else v
    idx = int(np.searchsorted(times, t, side="right")) - 1
    idx = max(0, min(len(times) - 2, idx))
    t0 = float(times[idx])
    t1 = float(times[idx + 1])
    alpha = 0.0 if t1 <= t0 else (t - t0) / (t1 - t0)
    if is_quat:
        return _slerp(values[idx], values[idx + 1], alpha)
    return values[idx] * (1.0 - alpha) + values[idx + 1] * alpha


def extract_anim_tracks(glb_path: Path) -> dict[str, dict[str, dict[str, tuple[Any, Any]]]]:
    """Returns {clip_name: {bone_name: {'rotation': (times, vals), 'translation': (times, vals)}}}."""
    gltf, bin_data = load_glb(glb_path)
    nodes = gltf.get("nodes", [])
    out: dict[str, dict[str, dict[str, tuple[Any, Any]]]] = {}
    for anim in gltf.get("animations", []):
        cname = str(anim.get("name", "unnamed"))
        samplers = anim.get("samplers", [])
        bones: dict[str, dict[str, tuple[Any, Any]]] = {}
        for ch in anim.get("channels", []):
            tgt = ch.get("target", {})
            node_idx = tgt.get("node")
            path_kind = str(tgt.get("path", ""))
            if node_idx is None or path_kind not in ("rotation", "translation"):
                continue
            bname = str(nodes[int(node_idx)].get("name", f"node_{node_idx}"))
            smp = samplers[int(ch["sampler"])]
            times = read_accessor_np(gltf, bin_data, int(smp["input"]))
            vals = read_accessor_np(gltf, bin_data, int(smp["output"]))
            bones.setdefault(bname, {})[path_kind] = (times, vals)
        out[cname] = bones
    return out


def diff_anim_glb_tracks(
    rebuilt_glb: Path,
    golden_glb: Path,
    clip_names: tuple[str, ...] = GOLDEN_DAO_CLIPS,
) -> dict[str, Any]:
    import numpy as np

    rebuilt = extract_anim_tracks(rebuilt_glb)
    golden = extract_anim_tracks(golden_glb)

    per_clip: dict[str, Any] = {}
    overall_max_quat_deg = 0.0
    overall_max_pelvis_m = 0.0
    missing_clips: list[str] = []

    for cname in clip_names:
        if cname not in rebuilt:
            missing_clips.append(f"rebuilt missing '{cname}'")
            continue
        if cname not in golden:
            missing_clips.append(f"golden missing '{cname}'")
            continue
        rb_bones = rebuilt[cname]
        gd_bones = golden[cname]
        common_bones = sorted(set(rb_bones.keys()) & set(gd_bones.keys()))
        max_q_deg = 0.0
        worst_q_bone = ""
        max_p_m = 0.0

        for bname in common_bones:
            if "rotation" in rb_bones[bname] and "rotation" in gd_bones[bname]:
                rt, rv = rb_bones[bname]["rotation"]
                gt, gv = gd_bones[bname]["rotation"]
                t_max = min(float(rt[-1]), float(gt[-1]))
                sample_ts = sorted(set(float(x) for x in gt if float(x) <= t_max + 1e-5))
                if not sample_ts:
                    sample_ts = [0.0]
                for t in sample_ts:
                    q_r = _sample_track(rt, rv, t, is_quat=True)
                    q_g = _sample_track(gt, gv, t, is_quat=True)
                    dot = abs(float(np.dot(q_r, q_g)))
                    deg = 2.0 * math.degrees(math.acos(max(-1.0, min(1.0, dot))))
                    if deg > max_q_deg:
                        max_q_deg = deg
                        worst_q_bone = bname

            if "pelvis" in bname.lower() or bname == "Bip001":
                if "translation" in rb_bones[bname] and "translation" in gd_bones[bname]:
                    rt, rv = rb_bones[bname]["translation"]
                    gt, gv = gd_bones[bname]["translation"]
                    t_max = min(float(rt[-1]), float(gt[-1]))
                    sample_ts = sorted(set(float(x) for x in gt if float(x) <= t_max + 1e-5))
                    if not sample_ts:
                        sample_ts = [0.0]
                    for t in sample_ts:
                        p_r = _sample_track(rt, rv, t, is_quat=False)
                        p_g = _sample_track(gt, gv, t, is_quat=False)
                        dist = float(np.linalg.norm(p_r - p_g))
                        if dist > max_p_m:
                            max_p_m = dist

        overall_max_quat_deg = max(overall_max_quat_deg, max_q_deg)
        overall_max_pelvis_m = max(overall_max_pelvis_m, max_p_m)
        per_clip[cname] = {
            "commonBones": len(common_bones),
            "maxQuatErrDeg": round(max_q_deg, 4),
            "worstQuatBone": worst_q_bone,
            "maxPelvisErrM": round(max_p_m, 5),
            "pass": (len(common_bones) > 0 and max_q_deg < MAX_QUAT_ERR_DEG and max_p_m < MAX_PELVIS_ERR_M),
        }

    passed = (
        len(missing_clips) == 0
        and overall_max_quat_deg < MAX_QUAT_ERR_DEG
        and overall_max_pelvis_m < MAX_PELVIS_ERR_M
        and all(v["pass"] for v in per_clip.values())
    )
    return {
        "pass": passed,
        "missingClips": missing_clips,
        "overallMaxQuatErrDeg": round(overall_max_quat_deg, 4),
        "overallMaxPelvisErrM": round(overall_max_pelvis_m, 5),
        "thresholds": {"maxQuatErrDeg": MAX_QUAT_ERR_DEG, "maxPelvisErrM": MAX_PELVIS_ERR_M},
        "perClip": per_clip,
    }


# =============================================================================
# Catalog Normalization Helpers
# =============================================================================

def _extract_catalog_items(raw: Any) -> list[dict[str, Any]]:
    if isinstance(raw, list):
        return [x for x in raw if isinstance(x, dict)]
    if isinstance(raw, dict):
        for key in ("timelines", "prefabs", "weapons", "entries", "items", "skills", "clips"):
            val = raw.get(key)
            if isinstance(val, list):
                return [x for x in val if isinstance(x, dict)]
            if isinstance(val, dict):
                out = []
                for k, v in val.items():
                    if isinstance(v, dict):
                        item = dict(v)
                        item.setdefault("id", k)
                        out.append(item)
                return out
        # Direct map {id: record}
        out = []
        for k, v in raw.items():
            if isinstance(v, dict):
                item = dict(v)
                item.setdefault("id", k)
                out.append(item)
        return out
    return []


def _count_magenta_pixels_rgb(rgb_arr: Any) -> int:
    mask = (rgb_arr[:, :, 0] > 230) & (rgb_arr[:, :, 1] < 40) & (rgb_arr[:, :, 2] > 230)
    return int(mask.sum())


def _is_border_alpha_zero(rgba_arr: Any) -> bool:
    alpha = rgba_arr[:, :, 3]
    top = int(alpha[0, :].max())
    bot = int(alpha[-1, :].max())
    left = int(alpha[:, 0].max())
    right = int(alpha[:, -1].max())
    return max(top, bot, left, right) <= 8


# =============================================================================
# Gate 1: VFX and Timeline Parity
# =============================================================================

def run_gate1(stage_root: Path) -> dict[str, Any]:
    import numpy as np
    from PIL import Image

    issues: list[str] = []
    games_report: dict[str, Any] = {}
    min_timelines = {"colong": 300, "halac": 300}

    for game in ("colong", "halac"):
        gdir = stage_root / game
        tex_dir = gdir / "vfx" / "textures"
        mesh_dir = gdir / "vfx" / "meshes"
        prefab_json = gdir / "prefabs_catalog.json"
        timeline_json = gdir / "timelines_catalog.json"
        gallery_png = stage_root / "qa_proofs" / f"{game}_vfx_gallery_proof.png"

        tex_files = sorted(tex_dir.glob("*.png")) if tex_dir.exists() else []
        mesh_files = sorted(mesh_dir.glob("*.glb")) if mesh_dir.exists() else []

        bad_pngs: list[str] = []
        border_zero_count = 0
        rgba_count = 0
        for tf in tex_files:
            try:
                with Image.open(tf) as im:
                    im.load()
                    if im.width <= 0 or im.height <= 0:
                        bad_pngs.append(f"{tf.name}: empty dimensions")
                    if "A" in im.getbands():
                        rgba_count += 1
                        arr = np.asarray(im.convert("RGBA"))
                        if _is_border_alpha_zero(arr):
                            border_zero_count += 1
            except Exception as exc:
                bad_pngs.append(f"{tf.name}: {exc}")

        bad_meshes: list[str] = []
        missing_normals = 0
        for mf in mesh_files:
            try:
                info = inspect_mesh_glb(mf)
                if not info["validNumeric"]:
                    bad_meshes.append(f"{mf.name}: invalid verts/tris/bounds")
                if not info["hasNormals"]:
                    missing_normals += 1
            except Exception as exc:
                bad_meshes.append(f"{mf.name}: {exc}")

        prefab_count = 0
        if prefab_json.exists():
            try:
                prefab_count = len(_extract_catalog_items(json.loads(prefab_json.read_text(encoding="utf-8"))))
            except Exception as exc:
                issues.append(f"{game}: invalid prefabs_catalog.json ({exc})")
        else:
            issues.append(f"{game}: missing {prefab_json.name}")

        timeline_count = 0
        if timeline_json.exists():
            try:
                timeline_count = len(_extract_catalog_items(json.loads(timeline_json.read_text(encoding="utf-8"))))
            except Exception as exc:
                issues.append(f"{game}: invalid timelines_catalog.json ({exc})")
        else:
            issues.append(f"{game}: missing {timeline_json.name}")

        gallery_ok = False
        if gallery_png.exists():
            try:
                with Image.open(gallery_png) as im:
                    im.load()
                    gallery_ok = im.width >= 320 and im.height >= 180
            except Exception as exc:
                issues.append(f"{game}: unreadable gallery proof ({exc})")
        else:
            issues.append(f"{game}: missing qa_proofs/{gallery_png.name}")

        if len(tex_files) == 0:
            issues.append(f"{game}: 0 exported VFX PNG textures in {tex_dir}")
        if bad_pngs:
            issues.append(f"{game}: {len(bad_pngs)} corrupt VFX PNGs (first: {bad_pngs[0]})")
        if len(mesh_files) == 0:
            issues.append(f"{game}: 0 exported VFX GLB meshes in {mesh_dir}")
        if bad_meshes:
            issues.append(f"{game}: {len(bad_meshes)} invalid VFX GLBs (first: {bad_meshes[0]})")
        if prefab_count == 0:
            issues.append(f"{game}: prefabs_catalog.json has 0 entries")
        if timeline_count < min_timelines[game]:
            issues.append(f"{game}: timelines_catalog.json has {timeline_count} < {min_timelines[game]}")

        games_report[game] = {
            "textureCount": len(tex_files),
            "badPngCount": len(bad_pngs),
            "rgbaCount": rgba_count,
            "borderAlphaZeroCount": border_zero_count,
            "meshCount": len(mesh_files),
            "badMeshCount": len(bad_meshes),
            "meshesWithoutNormals": missing_normals,
            "prefabCount": prefab_count,
            "timelineCount": timeline_count,
            "galleryProofOk": gallery_ok,
        }

    return {"gate": 1, "name": "VFX and Timeline Parity", "pass": len(issues) == 0, "issues": issues, "games": games_report}


# =============================================================================
# Gate 2: Weapon Grip and PBR Parity (+ Blender Proof Sheet)
# =============================================================================

def _compose_proof_grid(
    panels: list[tuple[Path, str]],
    out_png: Path,
    title: str,
    cols: int,
) -> None:
    from PIL import Image, ImageDraw, ImageFont

    tw, th, hdr, pad, title_h = 384, 320, 26, 10, 42
    rows = max(1, math.ceil(len(panels) / max(1, cols)))
    cw = pad + cols * (tw + pad)
    ch = title_h + pad + rows * (th + hdr + pad)
    sheet = Image.new("RGB", (cw, ch), (18, 20, 26))
    draw = ImageDraw.Draw(sheet)
    try:
        ft = ImageFont.truetype("arialbd.ttf", 18)
        fl = ImageFont.truetype("arialbd.ttf", 12)
    except Exception:
        ft = fl = ImageFont.load_default()
    draw.text((pad, 10), title, fill=(242, 224, 168), font=ft)
    for idx, (fp, label) in enumerate(panels):
        r, c = idx // cols, idx % cols
        x0 = pad + c * (tw + pad)
        y0 = title_h + pad + r * (th + hdr + pad)
        draw.rectangle([x0, y0, x0 + tw, y0 + hdr], fill=(32, 36, 46))
        draw.text((x0 + 6, y0 + 6), label[:54], fill=(245, 236, 205), font=fl)
        with Image.open(fp) as im:
            im_rgb = im.convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
            sheet.paste(im_rgb, (x0, y0 + hdr))
        draw.rectangle([x0, y0, x0 + tw, y0 + hdr + th], outline=(82, 90, 108), width=1)
    out_png.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_png, optimize=True)


def _invoke_blender_worker(
    blender_exe: Path,
    mode: str,
    payload: dict[str, Any],
) -> tuple[bool, str]:
    panel_dir = Path(tempfile.mkdtemp(prefix="wuxia_bl_proof_"))
    cfg_path = panel_dir / "worker_cfg.json"
    manifest_path = panel_dir / "panels_manifest.json"
    worker_payload = dict(payload)
    worker_payload["panelDir"] = str(panel_dir)
    worker_payload["manifestOut"] = str(manifest_path)
    cfg_path.write_text(json.dumps(worker_payload, indent=2), encoding="utf-8")
    try:
        cmd = [
            str(blender_exe),
            "-b",
            "--factory-startup",
            "--python",
            str(Path(__file__).resolve()),
            "--",
            "--blender-worker",
            mode,
            "--worker-config",
            str(cfg_path),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
        tail = (proc.stdout + "\n" + proc.stderr)[-1200:]
        if proc.returncode != 0 or not manifest_path.exists():
            return False, tail
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        panels = [(Path(p["path"]), str(p["label"])) for p in manifest.get("panels", [])]
        if not panels:
            return False, "Blender worker produced 0 panels"
        _compose_proof_grid(
            panels,
            Path(payload["outPng"]),
            str(manifest.get("title", "Wuxia QA Proof")),
            int(manifest.get("cols", 2)),
        )
        return True, tail
    finally:
        shutil.rmtree(panel_dir, ignore_errors=True)


def run_gate2(stage_root: Path, repo_root: Path, blender_exe: Path | None) -> dict[str, Any]:
    issues: list[str] = []
    games_report: dict[str, Any] = {}
    sample_weapons: list[dict[str, str]] = []

    golden_wp = repo_root / "public" / "assets" / "ws3d" / "weapons" / "wp3001a_saber.glb"
    ba026_glb = repo_root / "public" / "assets" / "ws3d" / "actors" / "vo_mon_nam_ba026.glb"
    dd001_glb = repo_root / "public" / "assets" / "ws3d" / "actors" / "vo_mon_nu_dd001.glb"

    if golden_wp.exists():
        sample_weapons.append({"label": "Repo Golden wp3001a_saber.glb (ba026)", "weapon": str(golden_wp), "hero": str(ba026_glb)})

    wp3001a_parity: dict[str, Any] | None = None

    for game in ("colong", "halac"):
        gdir = stage_root / game
        calib_path = gdir / "weapons_calib.json"
        wp_dir = gdir / "weapons"
        wp_files = sorted(wp_dir.glob("*.glb")) if wp_dir.exists() else []

        calib_items: list[dict[str, Any]] = []
        missing_calib_keys = 0
        if calib_path.exists():
            try:
                raw_calib = json.loads(calib_path.read_text(encoding="utf-8"))
                root_has_har = (
                    isinstance(raw_calib, dict)
                    and isinstance(raw_calib.get("mHaRInRHandGltf"), list)
                    and len(raw_calib["mHaRInRHandGltf"]) == 16
                )
                calib_items = _extract_catalog_items(raw_calib)
                for item in calib_items:
                    has_mesh_m = isinstance(item.get("mMeshInRHandGltf"), list) and len(item["mMeshInRHandGltf"]) == 16
                    has_har_m = root_has_har or (
                        isinstance(item.get("mHaRInRHandGltf"), list) and len(item["mHaRInRHandGltf"]) == 16
                    )
                    if not (has_mesh_m and has_har_m):
                        missing_calib_keys += 1
            except Exception as exc:
                issues.append(f"{game}: invalid weapons_calib.json ({exc})")
        else:
            issues.append(f"{game}: missing weapons_calib.json")

        oversized: list[str] = []
        invalid_glbs: list[str] = []
        for wf in wp_files:
            sz = wf.stat().st_size
            if sz > MAX_WEAPON_BYTES:
                oversized.append(f"{wf.name} ({sz // 1024} KB > 500 KB)")
            try:
                info = inspect_mesh_glb(wf)
                if not info["validNumeric"] or info["materials"] == 0:
                    invalid_glbs.append(f"{wf.name}: verts={info['verts']} tris={info['tris']} mats={info['materials']}")
            except Exception as exc:
                invalid_glbs.append(f"{wf.name}: {exc}")

        if len(wp_files) == 0:
            issues.append(f"{game}: 0 weapon GLBs in {wp_dir}")
        if oversized:
            issues.append(f"{game}: {len(oversized)} weapon GLBs exceed 500 KB (first: {oversized[0]})")
        if invalid_glbs:
            issues.append(f"{game}: {len(invalid_glbs)} invalid weapon GLBs (first: {invalid_glbs[0]})")
        if len(calib_items) == 0:
            issues.append(f"{game}: weapons_calib.json has 0 entries")
        elif missing_calib_keys > 0:
            issues.append(f"{game}: {missing_calib_keys} weapons_calib entries missing mMeshInRHandGltf/mHaRInRHandGltf")

        # Select visual proof samples and check wp3001a parity against repo golden
        if game == "colong" and wp_files:
            wp3001a_match = next((f for f in wp_files if "wp3001a" in f.stem.lower()), None)
            if wp3001a_match and golden_wp.exists():
                lib_info = inspect_mesh_glb(wp3001a_match)
                ref_info = inspect_mesh_glb(golden_wp)
                max_ref_span = max(ref_info["span"]) or 1.0
                max_lib_span = max(lib_info["span"]) or 1.0
                span_rel_err = abs(max_lib_span - max_ref_span) / max_ref_span
                wp3001a_parity = {
                    "libraryFile": wp3001a_match.name,
                    "refSpan": ref_info["span"],
                    "libSpan": lib_info["span"],
                    "spanRelErr": round(span_rel_err, 4),
                    "pass": span_rel_err <= 0.08,
                }
                if not wp3001a_parity["pass"]:
                    issues.append(f"colong: wp3001a span mismatch vs repo golden ({span_rel_err:.2%})")
                sample_weapons.append({"label": f"Co Long {wp3001a_match.name} (ba026)", "weapon": str(wp3001a_match), "hero": str(ba026_glb)})
            else:
                sample_weapons.append({"label": f"Co Long {wp_files[0].name} (ba026)", "weapon": str(wp_files[0]), "hero": str(ba026_glb)})
            sword_match = next((f for f in wp_files if f.stem.lower().startswith("wp2")), None)
            if sword_match:
                sample_weapons.append({"label": f"Co Long {sword_match.name} (ba026)", "weapon": str(sword_match), "hero": str(ba026_glb)})

        if game == "halac" and wp_files:
            preferred_halac = [
                f for f in wp_files
                if f.stem.lower() in ("wpt10018", "wpt10008")
            ]
            if len(preferred_halac) < 2:
                preferred_halac.extend(
                    f for f in wp_files
                    if f not in preferred_halac and not f.stem.lower().startswith("wp00000")
                )
            if not preferred_halac:
                preferred_halac = wp_files
            sample_weapons.append({"label": f"Ha Lac {preferred_halac[0].name} (ba026)", "weapon": str(preferred_halac[0]), "hero": str(ba026_glb)})
            if len(preferred_halac) > 1 and dd001_glb.exists():
                sample_weapons.append({"label": f"Ha Lac {preferred_halac[1].name} (dd001)", "weapon": str(preferred_halac[1]), "hero": str(dd001_glb)})

        games_report[game] = {
            "weaponGlbCount": len(wp_files),
            "calibCount": len(calib_items),
            "missingCalibKeys": missing_calib_keys,
            "oversizedCount": len(oversized),
            "invalidGlbCount": len(invalid_glbs),
        }

    proof_png = stage_root / "qa_proofs" / "weapon_grip_parity_proof.png"
    idle_anim_glb = repo_root / "public" / "assets" / "ws3d" / "actors" / "anims" / "hero_anim_thieu_lam_dao.glb"
    proof_ok = False
    if blender_exe and ba026_glb.exists() and len(sample_weapons) >= 2:
        proof_png.parent.mkdir(parents=True, exist_ok=True)
        ok, log_tail = _invoke_blender_worker(
            blender_exe,
            "weapon_proof",
            {
                "samples": sample_weapons[:6],
                "idleAnimGlb": str(idle_anim_glb) if idle_anim_glb.exists() else "",
                "outPng": str(proof_png),
            },
        )
        proof_ok = ok and proof_png.exists()
        if not proof_ok:
            issues.append(f"Blender weapon grip proof render failed: {log_tail[-300:]}")
    elif not blender_exe:
        issues.append("Blender executable not found for qa_proofs/weapon_grip_parity_proof.png")

    return {
        "gate": 2,
        "name": "Weapon Grip and PBR Parity",
        "pass": len(issues) == 0,
        "issues": issues,
        "games": games_report,
        "wp3001aParity": wp3001a_parity,
        "proofPng": str(proof_png) if proof_ok else None,
    }


# =============================================================================
# Gate 3: Zero-Unity Anim Rebuild Parity
# =============================================================================

def _find_halac_sample_skill_clip(stage_root: Path) -> str | None:
    idx_path = stage_root / "halac" / "anims_index.json"
    if not idx_path.exists():
        return None
    try:
        items = _extract_catalog_items(json.loads(idx_path.read_text(encoding="utf-8")))
        for item in items:
            cid = str(item.get("clipId") or item.get("name") or item.get("id") or "")
            if cid.lower().startswith("skill_"):
                return cid
        if items:
            return str(items[0].get("clipId") or items[0].get("name") or items[0].get("id") or "")
    except Exception:
        return None
    return None


def _invoke_cloud_builder(
    builder_script: Path,
    stage_root: Path,
    game: str,
    spec_dict: dict[str, Any],
    out_glb: Path,
) -> tuple[bool, str]:
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tf:
        json.dump(spec_dict, tf, indent=2)
        spec_path = Path(tf.name)
    try:
        cmd = [
            sys.executable,
            str(builder_script),
            "--library-root",
            str(stage_root),
            "--game",
            game,
            "--spec",
            str(spec_path),
            "--out-glb",
            str(out_glb),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
        return proc.returncode == 0 and out_glb.exists(), (proc.stdout + "\n" + proc.stderr)[-1000:]
    finally:
        spec_path.unlink(missing_ok=True)


def run_gate3(
    stage_root: Path,
    repo_root: Path,
    blender_exe: Path | None,
    rebuilt_dao_override: Path | None = None,
    rebuilt_halac_override: Path | None = None,
) -> dict[str, Any]:
    issues: list[str] = []
    golden_dao = repo_root / "public" / "assets" / "ws3d" / "actors" / "anims" / "hero_anim_thieu_lam_dao.glb"
    ba026_glb = repo_root / "public" / "assets" / "ws3d" / "actors" / "vo_mon_nam_ba026.glb"
    dd001_glb = repo_root / "public" / "assets" / "ws3d" / "actors" / "vo_mon_nu_dd001.glb"
    builder_script = repo_root / "scripts" / "proto" / "build_kit_from_cloud_library.py"

    if not golden_dao.exists():
        return {"gate": 3, "name": "Zero-Unity Anim Rebuild Parity", "pass": False, "issues": [f"Missing golden {golden_dao}"]}

    tmp_dir = Path(tempfile.mkdtemp(prefix="wuxia_gate3_"))
    dao_diff: dict[str, Any] | None = None
    halac_check: dict[str, Any] = {"tested": False}
    proof_png = stage_root / "qa_proofs" / "anim_parity_proof.png"
    proof_ok = False

    try:
        rebuilt_dao = rebuilt_dao_override
        if rebuilt_dao is None:
            if not builder_script.exists():
                issues.append(f"Missing pure-Python builder: {builder_script}")
            else:
                rebuilt_dao = tmp_dir / "rebuilt_thieu_lam_dao.glb"
                spec = {
                    "kitId": "gate3_parity_thieu_lam_dao",
                    "clips": [
                        {"action": k, **v} for k, v in GOLDEN_DAO_SOURCE_MAP.items()
                    ],
                }
                ok, log_tail = _invoke_cloud_builder(builder_script, stage_root, "colong", spec, rebuilt_dao)
                if not ok:
                    issues.append(f"build_kit_from_cloud_library.py failed on Co Long Dao rebuild: {log_tail[-300:]}")
                    rebuilt_dao = None

        if rebuilt_dao and rebuilt_dao.exists():
            sz = rebuilt_dao.stat().st_size
            if sz > MAX_ANIM_PACK_BYTES:
                issues.append(f"Rebuilt Dao anim GLB exceeds 1.2 MB ({sz // 1024} KB)")
            dao_diff = diff_anim_glb_tracks(rebuilt_dao, golden_dao, GOLDEN_DAO_CLIPS)
            if not dao_diff["pass"]:
                issues.append(
                    f"Anim parity failed: maxQuat={dao_diff['overallMaxQuatErrDeg']} deg (<0.6), "
                    f"maxPelvis={dao_diff['overallMaxPelvisErrM']} m (<0.003), missing={dao_diff['missingClips']}"
                )

        # Ha Lac sample skill_* build + ba026 & dd001 compatibility check
        halac_glb = rebuilt_halac_override
        halac_clip = _find_halac_sample_skill_clip(stage_root)
        if halac_glb is None and builder_script.exists() and halac_clip:
            halac_glb = tmp_dir / "rebuilt_halac_sample.glb"
            hspec = {
                "kitId": "gate3_parity_halac",
                "clips": [{"action": "halac_sample_skill", "source": halac_clip, "fps": 24, "loop": False}],
            }
            ok, log_tail = _invoke_cloud_builder(builder_script, stage_root, "halac", hspec, halac_glb)
            if not ok:
                issues.append(f"build_kit_from_cloud_library.py failed on Ha Lac '{halac_clip}': {log_tail[-300:]}")
                halac_glb = None

        if halac_glb and halac_glb.exists():
            tracks = extract_anim_tracks(halac_glb)
            first_clip = next(iter(tracks.keys()), None)
            bone_count = len(tracks[first_clip]) if first_clip else 0
            halac_check = {
                "tested": True,
                "sourceClip": halac_clip,
                "builtClip": first_clip,
                "boneTracks": bone_count,
                "bytes": halac_glb.stat().st_size,
                "pass": bone_count >= 15 and halac_glb.stat().st_size <= MAX_ANIM_PACK_BYTES,
            }
            if not halac_check["pass"]:
                issues.append(f"Ha Lac anim pack invalid: bones={bone_count}, bytes={halac_glb.stat().st_size}")
        elif not halac_clip and rebuilt_halac_override is None:
            issues.append("No Ha Lac skill_* clip found in halac/anims_index.json for Gate 3 check")

        # Render side-by-side Golden vs Rebuilt + Ha Lac ba026/dd001 proof PNG
        if blender_exe and rebuilt_dao and rebuilt_dao.exists() and ba026_glb.exists():
            proof_png.parent.mkdir(parents=True, exist_ok=True)
            payload = {
                "ba026Glb": str(ba026_glb),
                "dd001Glb": str(dd001_glb),
                "goldenAnimGlb": str(golden_dao),
                "rebuiltAnimGlb": str(rebuilt_dao),
                "halacAnimGlb": str(halac_glb) if (halac_glb and halac_glb.exists()) else "",
                "halacClipName": str(halac_check.get("builtClip") or ""),
                "outPng": str(proof_png),
            }
            ok, log_tail = _invoke_blender_worker(blender_exe, "anim_proof", payload)
            proof_ok = ok and proof_png.exists()
            if not proof_ok:
                issues.append(f"Blender anim parity proof render failed: {log_tail[-300:]}")
        elif not blender_exe:
            issues.append("Blender executable not found for qa_proofs/anim_parity_proof.png")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)

    return {
        "gate": 3,
        "name": "Zero-Unity Anim Rebuild Parity",
        "pass": len(issues) == 0,
        "issues": issues,
        "daoDiff": dao_diff,
        "halacCheck": halac_check,
        "proofPng": str(proof_png) if proof_ok else None,
    }


# =============================================================================
# Gate 4: 1:1 Visual Preview Coverage and Zero-Pink Check
# =============================================================================

def run_gate4(stage_root: Path) -> dict[str, Any]:
    import numpy as np
    from PIL import Image

    issues: list[str] = []
    games_report: dict[str, Any] = {}

    for game in ("colong", "halac"):
        gdir = stage_root / game
        previews_dir = gdir / "skills_1to1"
        sheets_dir = previews_dir / "sheets"
        timeline_json = gdir / "timelines_catalog.json"

        gif_files = sorted(previews_dir.rglob("*.gif")) if previews_dir.exists() else []
        sheet_files = sorted(sheets_dir.glob("*.png")) if sheets_dir.exists() else []

        expected_ids: set[str] = set()
        if timeline_json.exists():
            try:
                items = _extract_catalog_items(json.loads(timeline_json.read_text(encoding="utf-8")))
                for it in items:
                    sid = str(it.get("id") or it.get("skillId") or it.get("name") or "").strip()
                    if sid:
                        expected_ids.add(sid.lower())
            except Exception as exc:
                issues.append(f"{game}: failed reading timelines_catalog.json ({exc})")

        found_stems = {gf.stem.lower() for gf in gif_files}
        missing_gifs = sorted(expected_ids - found_stems) if expected_ids else []

        oversized_gifs: list[str] = []
        bad_fps_gifs: list[str] = []
        corrupt_gifs: list[str] = []
        magenta_gifs: list[str] = []

        for gf in gif_files:
            sz = gf.stat().st_size
            if sz > MAX_GIF_BYTES:
                oversized_gifs.append(f"{gf.name} ({sz // 1024} KB > 850 KB)")
            try:
                with Image.open(gf) as im:
                    n_frames = int(getattr(im, "n_frames", 1))
                    if n_frames <= 1:
                        corrupt_gifs.append(f"{gf.name}: only {n_frames} frame")
                        continue
                    durs: list[int] = []
                    pink_px = 0
                    for fi in range(n_frames):
                        im.seek(fi)
                        durs.append(int(im.info.get("duration", 0)))
                        rgb = np.asarray(im.convert("RGB"))
                        pink_px += _count_magenta_pixels_rgb(rgb)
                        if pink_px > 0:
                            break
                    if pink_px > 0:
                        magenta_gifs.append(f"{gf.name} ({pink_px} magenta px)")
                    body_durs = durs[:-1] or durs
                    avg_ms = sum(body_durs) / max(1, len(body_durs))
                    # 16 FPS nominal = 62.5ms/frame (accept 45..85ms for GIF 10ms centisecond rounding)
                    if not (45.0 <= avg_ms <= 85.0):
                        bad_fps_gifs.append(f"{gf.name} (avg {avg_ms:.1f} ms/f)")
            except Exception as exc:
                corrupt_gifs.append(f"{gf.name}: {exc}")

        magenta_sheets: list[str] = []
        corrupt_sheets: list[str] = []
        for sf in sheet_files:
            try:
                with Image.open(sf) as im:
                    rgb = np.asarray(im.convert("RGB"))
                    pink_px = _count_magenta_pixels_rgb(rgb)
                    if pink_px > 0:
                        magenta_sheets.append(f"{sf.name} ({pink_px} magenta px)")
            except Exception as exc:
                corrupt_sheets.append(f"{sf.name}: {exc}")

        if len(gif_files) == 0:
            issues.append(f"{game}: 0 preview GIFs found in {previews_dir}")
        if missing_gifs:
            issues.append(f"{game}: {len(missing_gifs)} timeline skills missing GIF (first: {missing_gifs[0]})")
        if oversized_gifs:
            issues.append(f"{game}: {len(oversized_gifs)} GIFs exceed 850 KB (first: {oversized_gifs[0]})")
        if corrupt_gifs:
            issues.append(f"{game}: {len(corrupt_gifs)} corrupt GIFs (first: {corrupt_gifs[0]})")
        if bad_fps_gifs:
            issues.append(f"{game}: {len(bad_fps_gifs)} GIFs outside 16 FPS cadence (first: {bad_fps_gifs[0]})")
        if magenta_gifs:
            issues.append(f"{game}: {len(magenta_gifs)} GIFs contain magenta fallback pixels (first: {magenta_gifs[0]})")
        if len(sheet_files) == 0:
            issues.append(f"{game}: 0 grouped 4x4 catalog sheets in {sheets_dir}")
        if magenta_sheets:
            issues.append(f"{game}: {len(magenta_sheets)} catalog sheets contain magenta pixels (first: {magenta_sheets[0]})")
        if corrupt_sheets:
            issues.append(f"{game}: {len(corrupt_sheets)} unreadable catalog sheets (first: {corrupt_sheets[0]})")

        coverage_pct = 100.0 * (len(expected_ids) - len(missing_gifs)) / len(expected_ids) if expected_ids else 0.0
        games_report[game] = {
            "expectedSkills": len(expected_ids),
            "gifCount": len(gif_files),
            "missingGifCount": len(missing_gifs),
            "coveragePercent": round(coverage_pct, 2),
            "oversizedGifCount": len(oversized_gifs),
            "badFpsGifCount": len(bad_fps_gifs),
            "magentaGifCount": len(magenta_gifs),
            "sheetCount": len(sheet_files),
            "magentaSheetCount": len(magenta_sheets),
        }

    return {"gate": 4, "name": "1:1 Visual Preview Coverage and Zero-Pink", "pass": len(issues) == 0, "issues": issues, "games": games_report}


# =============================================================================
# Gate 5: Repo Checks (qa:check, tsc, asciiComments, ws3dAssets)
# =============================================================================

def run_gate5(repo_root: Path) -> dict[str, Any]:
    npm_cmd = "npm.cmd" if platform.system() == "Windows" else "npm"
    npx_cmd = "npx.cmd" if platform.system() == "Windows" else "npx"
    checks = [
        ("qa:check", [npm_cmd, "run", "qa:check"]),
        ("tsc", [npx_cmd, "tsc", "--noEmit"]),
        ("arch-tests", [npx_cmd, "vitest", "run", "tests/architecture/asciiComments.test.ts", "tests/architecture/ws3dAssets.test.ts"]),
    ]
    results: dict[str, Any] = {}
    issues: list[str] = []

    for label, cmd in checks:
        proc = subprocess.run(cmd, cwd=str(repo_root), capture_output=True, text=True, timeout=240)
        ok = proc.returncode == 0
        tail_lines = [ln for ln in (proc.stdout + "\n" + proc.stderr).splitlines() if ln.strip()][-6:]
        results[label] = {"pass": ok, "exitCode": proc.returncode, "tail": tail_lines}
        if not ok:
            issues.append(f"{label} failed (exit {proc.returncode})")

    return {"gate": 5, "name": "Repo Checks", "pass": len(issues) == 0, "issues": issues, "checks": results}


# =============================================================================
# Blender 5.2 Headless Proof Worker (Gate 2 & Gate 3 Visual Sheets)
# =============================================================================

def _run_blender_proof_worker(mode: str, cfg_path: Path) -> None:
    import bpy
    from mathutils import Matrix, Vector

    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    panel_dir = Path(cfg["panelDir"])
    manifest_out = Path(cfg["manifestOut"])
    panel_dir.mkdir(parents=True, exist_ok=True)

    def setup_scene(res_w: int = 384, res_h: int = 320) -> tuple[Any, Any]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = bpy.context.scene
        sc.render.fps = 24
        sc.render.engine = "BLENDER_EEVEE"
        sc.render.resolution_x = res_w
        sc.render.resolution_y = res_h
        sc.render.film_transparent = False
        sc.view_settings.view_transform = "Standard"

        world = bpy.data.worlds.new("QaProofWorld")
        sc.world = world
        world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        bg.inputs["Color"].default_value = (0.075, 0.095, 0.135, 1.0)
        bg.inputs["Strength"].default_value = 1.0

        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=2.4, depth=0.04, location=(0.0, 0.0, -0.02))
        floor = bpy.context.active_object
        fmat = bpy.data.materials.new("FloorMat")
        fmat.use_nodes = True
        fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.145, 0.19, 1.0)
        fmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.85
        floor.data.materials.append(fmat)

        bpy.ops.object.light_add(type="SUN", location=(3.0, -3.5, 5.0))
        sun = bpy.context.active_object
        sun.data.energy = 3.2
        sun.rotation_euler = (math.radians(48), math.radians(12), math.radians(32))
        bpy.ops.object.light_add(type="AREA", location=(-2.6, 2.8, 3.0))
        rim = bpy.context.active_object
        rim.data.energy = 160.0
        rim.data.color = (0.72, 0.86, 1.0)
        rim.rotation_euler = (math.radians(65), 0.0, math.radians(220))

        cam_data = bpy.data.cameras.new("QaProofCam")
        cam_data.lens = 42.0
        cam_obj = bpy.data.objects.new("QaProofCam", cam_data)
        sc.collection.objects.link(cam_obj)
        sc.camera = cam_obj
        return sc, cam_obj

    def mount_weapon_on_hero(hero_glb: str, weapon_glb: str) -> Any:
        bpy.ops.import_scene.gltf(filepath=hero_glb)
        arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
        for o in bpy.data.objects:
            if o.name == "hero_weapon_sword":
                o.hide_render = True
                o.hide_viewport = True
        ha_r = bpy.data.objects.get("ha_Hand_R")
        if ha_r and weapon_glb and Path(weapon_glb).exists():
            before = set(bpy.data.objects)
            bpy.ops.import_scene.gltf(filepath=weapon_glb)
            for o in [obj for obj in bpy.data.objects if obj not in before and obj.parent is None]:
                o.parent = ha_r
                o.matrix_parent_inverse = Matrix.Identity(4)
                o.location = (0.0, 0.0, 0.0)
                o.rotation_euler = (0.0, 0.0, 0.0)
                o.scale = (1.0, 1.0, 1.0)
        return arm

    def get_action_slot(act: Any) -> Any:
        slots = getattr(act, "slots", None)
        if not slots:
            return None
        for sl in slots:
            if getattr(sl, "target_id_type", "") == "OBJECT":
                return sl
        return slots[0]

    def apply_anim_clip(arm: Any, sc: Any, anim_glb: str, clip_name: str, frame_k: int) -> None:
        if not anim_glb or not Path(anim_glb).exists():
            return
        before_o = set(bpy.data.objects)
        before_a = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=anim_glb)
        pack_acts = {a.name.split(".")[0].strip(): a for a in bpy.data.actions if a not in before_a}
        for o in [obj for obj in bpy.data.objects if obj not in before_o]:
            bpy.data.objects.remove(o, do_unlink=True)
        act = pack_acts.get(clip_name) or next(iter(pack_acts.values()), None)
        if act is None:
            return
        if not arm.animation_data:
            arm.animation_data_create()
        for trk in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(trk)
        arm.animation_data.action = act
        sl = get_action_slot(act)
        if sl is not None and hasattr(arm.animation_data, "action_slot"):
            arm.animation_data.action_slot = sl
        sc.frame_set(frame_k)
        bpy.context.view_layer.update()

    rendered: list[dict[str, str]] = []
    title = "Wuxia QA Proof"
    cols = 2

    if mode == "weapon_proof":
        title = "Gate 2: Weapon Grip and PBR Parity Proof (Mounted on ha_Hand_R)"
        cols = min(3, max(1, len(cfg["samples"])))
        idle_anim = str(cfg.get("idleAnimGlb") or "")
        for i, sm in enumerate(cfg["samples"]):
            sc, cam_obj = setup_scene()
            arm = mount_weapon_on_hero(sm["hero"], sm["weapon"])
            if idle_anim:
                apply_anim_clip(arm, sc, idle_anim, "combat_idle_saber", 0)
            cam_obj.location = Vector((-1.95, -2.35, 1.45))
            cam_obj.rotation_euler = (Vector((0.0, 0.0, 0.92)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
            fp = panel_dir / f"wp_{i:02d}.png"
            sc.render.filepath = str(fp)
            bpy.ops.render.render(write_still=True)
            rendered.append({"path": str(fp), "label": sm["label"]})

    elif mode == "anim_proof":
        title = "Gate 3: Zero-Unity Anim Rebuild Parity Proof (Golden vs Rebuilt + Ha Lac)"
        cols = 2
        specs = [
            (cfg["ba026Glb"], cfg["goldenAnimGlb"], "attack_nm_tu_bi_1", 7, "Golden Dao: tu_bi_1 f07 (ba026)"),
            (cfg["ba026Glb"], cfg["rebuiltAnimGlb"], "attack_nm_tu_bi_1", 7, "Rebuilt Dao: tu_bi_1 f07 (ba026)"),
            (cfg["ba026Glb"], cfg["goldenAnimGlb"], "skill_nm_tu_bi_roar", 24, "Golden Dao: roar f24 (ba026)"),
            (cfg["ba026Glb"], cfg["rebuiltAnimGlb"], "skill_nm_tu_bi_roar", 24, "Rebuilt Dao: roar f24 (ba026)"),
        ]
        if cfg.get("halacAnimGlb") and cfg.get("halacClipName"):
            specs.append((cfg["ba026Glb"], cfg["halacAnimGlb"], cfg["halacClipName"], 10, f"Ha Lac {cfg['halacClipName']} (ba026)"))
            if cfg.get("dd001Glb") and Path(cfg["dd001Glb"]).exists():
                specs.append((cfg["dd001Glb"], cfg["halacAnimGlb"], cfg["halacClipName"], 10, f"Ha Lac {cfg['halacClipName']} (dd001)"))

        for i, (hero_glb, anim_glb, clip_name, frame_k, label) in enumerate(specs):
            sc, cam_obj = setup_scene()
            arm = mount_weapon_on_hero(hero_glb, "")
            apply_anim_clip(arm, sc, anim_glb, clip_name, frame_k)
            cam_obj.location = Vector((-2.15, -2.55, 1.55))
            cam_obj.rotation_euler = (Vector((0.0, 0.0, 0.90)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
            fp = panel_dir / f"anim_{i:02d}.png"
            sc.render.filepath = str(fp)
            bpy.ops.render.render(write_still=True)
            rendered.append({"path": str(fp), "label": label})

    manifest_out.write_text(
        json.dumps({"title": title, "cols": cols, "panels": rendered}, indent=2),
        encoding="utf-8",
    )


# =============================================================================
# CLI Entrypoint
# =============================================================================

def parse_args(argv: list[str]) -> argparse.Namespace:
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    parser = argparse.ArgumentParser(description="5-Gate Pre-Upload Verifier for the Wuxia Ready Library.")
    parser.add_argument("--stage-root", type=Path, default=None, help="Path to _wuxia_ready_library root.")
    parser.add_argument("--gates", type=str, default="1,2,3,4,5", help="Comma-separated gate numbers to run (1..5).")
    parser.add_argument("--blender", type=Path, default=None, help="Optional Blender executable override.")
    parser.add_argument("--rebuilt-dao-glb", type=Path, default=None, help="Optional pre-built Dao GLB for Gate 3.")
    parser.add_argument("--rebuilt-halac-glb", type=Path, default=None, help="Optional pre-built Ha Lac GLB for Gate 3.")
    parser.add_argument("--json-out", type=Path, default=None, help="Optional JSON report output path.")
    parser.add_argument("--self-test-glb", action="store_true", help="Self-test GLB math against golden repo assets.")
    parser.add_argument("--blender-worker", type=str, default="", help="Internal Blender headless worker mode.")
    parser.add_argument("--worker-config", type=Path, default=None, help="Internal Blender worker config JSON.")
    return parser.parse_args(argv)


def main() -> int:
    args = parse_args(sys.argv[1:])
    if args.blender_worker:
        if not args.worker_config:
            raise SystemExit("--worker-config is required with --blender-worker")
        _run_blender_proof_worker(args.blender_worker, args.worker_config)
        return 0

    repo_root = resolve_repo_root()
    stage_root = args.stage_root or resolve_default_stage_root(repo_root)
    blender_exe = args.blender or resolve_default_blender()

    if args.self_test_glb:
        golden_dao = repo_root / "public" / "assets" / "ws3d" / "actors" / "anims" / "hero_anim_thieu_lam_dao.glb"
        golden_wp = repo_root / "public" / "assets" / "ws3d" / "weapons" / "wp3001a_saber.glb"
        wp_info = inspect_mesh_glb(golden_wp)
        anim_diff = diff_anim_glb_tracks(golden_dao, golden_dao, GOLDEN_DAO_CLIPS)
        summary = {"selfTestPass": wp_info["validNumeric"] and anim_diff["pass"], "weaponInfo": wp_info, "animSelfDiff": anim_diff}
        print(json.dumps(summary, indent=2))
        return 0 if summary["selfTestPass"] else 1

    gate_ids = [int(x.strip()) for x in args.gates.split(",") if x.strip()]
    gate_reports: list[dict[str, Any]] = []

    for gid in gate_ids:
        if gid == 1:
            gate_reports.append(run_gate1(stage_root))
        elif gid == 2:
            gate_reports.append(run_gate2(stage_root, repo_root, blender_exe))
        elif gid == 3:
            gate_reports.append(run_gate3(stage_root, repo_root, blender_exe, args.rebuilt_dao_glb, args.rebuilt_halac_glb))
        elif gid == 4:
            gate_reports.append(run_gate4(stage_root))
        elif gid == 5:
            gate_reports.append(run_gate5(repo_root))
        else:
            raise SystemExit(f"Unsupported gate id: {gid}")

    all_pass = all(r["pass"] for r in gate_reports)
    report = {
        "stageRoot": str(stage_root),
        "repoRoot": str(repo_root),
        "blenderExe": str(blender_exe) if blender_exe else None,
        "allPass": all_pass,
        "gates": gate_reports,
    }

    json_out = args.json_out or (stage_root / "qa_proofs" / "verification_report.json")
    json_out.parent.mkdir(parents=True, exist_ok=True)
    json_out.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print("\n=== WUXIA READY LIBRARY 5-GATE VERIFICATION ===")
    for r in gate_reports:
        status = "PASS" if r["pass"] else "FAIL"
        print(f"  [Gate {r['gate']}] {status} - {r['name']}")
        for iss in r.get("issues", [])[:8]:
            print(f"      * {iss}")
    print(f"Report written: {json_out}")
    return 0 if all_pass else 1


if __name__ == "__main__":
    raise SystemExit(main())
