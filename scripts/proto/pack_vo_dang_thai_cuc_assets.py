"""Repeatable exporter for Vo Dang #1 (Thai Cuc Vo Chieu) modular sword GLB,
shared bone-only Hero sword animation pack GLB (ba026 + dd001 compatible),
240-FPS ha_Hand_R blade-tip trajectory JSON, and Three.js rig proof sheet.

Strictly read-only against GuLong AssetBundles (character, animation) and
base hero GLBs (public/assets/ws3d/actors/vo_mon_nam_ba026.glb & vo_mon_nu_dd001.glb).

Outputs:
  1. public/assets/ws3d/weapons/wp2001a_sword.glb (<= 500 KB)
     - Authentic Co Long wp2001a (Chan Vo Co Kiem, 1,990 tris, 1.167m)
       with wp2001_A_D diffuse, wp2001_A_N normal, and ORM metallic-roughness maps,
       pre-aligned to ha_Hand_R identity frame (0, 0, 0) matching Unity 6.3 1:1.
  2. public/assets/ws3d/actors/anims/hero_anim_vo_dang_kiem.glb (<= 1.2 MB)
     - Shared bone-only animation pack (6 clips, 24 FPS combat / 12 FPS idle,
       rotation-only child tracks + Bip001 Pelvis relative vertical translation,
       0 XZ root-motion drift, grounded feet y = 0, maxRotDiff <= 0.05 deg):
       * combat_idle_sword        (12 FPS, 49f, 4.000s loop from fight_single_idle01)
       * parry_sword              (24 FPS, 25f, 1.000s from fight_single_block01)
       * parry_execute_sword      (24 FPS, 38f, 1.542s from PE-A gl_skill_single_020)
       * attack_vd_thai_cuc_1     (24 FPS, 28f, 1.125s from grounded gl_skill_single_098 straight +Z thrust, 0 spin)
       * attack_vd_thai_cuc_2     (24 FPS, 33f, 1.333s from grounded upward +Y sword-tip flick, 0 spin)
       * skill_vd_luu_van_dash    (24 FPS, 30f, 1.208s from 3D gl_skill_single_092 / 007)
  3. /tmp/vo_dang_stage/pack_out/vo_dang_thai_cuc_240fps.json
     - 240-FPS ha_Hand_R + wp2001a_sword.glb blade-tip measurements + dense 3D
       sword-tip trajectory curves across attack_vd_thai_cuc_1 & attack_vd_thai_cuc_2.
  4. /tmp/vo_dang_stage/pack_out/vo_dang_thai_cuc_rig_proof.png
     - 16-panel Three.js + Playwright proof contact sheet across ba026 & dd001.

Usage:
  /tmp/venv_unitypy/bin/python3 scripts/proto/pack_vo_dang_thai_cuc_assets.py [--skip-proof]
"""

from __future__ import annotations

import argparse
import functools
import http.server
import io
import json
import math
import os
import socketserver
import struct
import subprocess
import threading
import zlib
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(os.environ.get("CLOUD_REPO_ROOT", Path(__file__).resolve().parents[2]))
CLOUD_DRIVE_ROOT = Path(os.environ.get("CLOUD_DRIVE_ROOT", "/mnt/gdrive/HiepKhachHanh_Cloud"))
DEFAULT_STAGE_DIR = Path(os.environ.get("VO_DANG_STAGE_DIR", "/tmp/vo_dang_stage"))
DEFAULT_BUNDLES_DIR = Path(
    os.environ.get(
        "WUXIA_BUNDLES_DIR",
        str(
            DEFAULT_STAGE_DIR / "bundles"
            if (DEFAULT_STAGE_DIR / "bundles").is_dir()
            else CLOUD_DRIVE_ROOT / "00_raw_archives" / "gulong_full" / "AssetBundles"
        ),
    )
)
DEFAULT_PACK_OUT_DIR = Path(os.environ.get("VO_DANG_PACK_OUT_DIR", str(DEFAULT_STAGE_DIR / "pack_out")))

ACTORS_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "actors"
BA026_GLB_PATH = ACTORS_DIR / "vo_mon_nam_ba026.glb"
DD001_GLB_PATH = ACTORS_DIR / "vo_mon_nu_dd001.glb"
DONOR_CARRIER_GLB_PATH = ACTORS_DIR / "anims" / "hero_anim_thieu_lam_dao.glb"
WEAPON_OUT_PATH = REPO_ROOT / "public" / "assets" / "ws3d" / "weapons" / "wp2001a_sword.glb"
ANIM_PACK_OUT_PATH = ACTORS_DIR / "anims" / "hero_anim_vo_dang_kiem.glb"

FPS = 24
IDLE_FPS = 12
SAMPLE_240_FPS = 240
MAX_WEAPON_BYTES = 500 * 1024
MAX_ANIM_PACK_BYTES = 1200 * 1024
GROUND_TARGET_FOOT_Z = 0.155
GROUND_MAX_PELVIS_UP_M = 0.015
FORBIDDEN_CLIP_TOKENS = ("meditate",)

# Canonical 6 Vo Dang #1 sword clips (v2 grounded zero-spin thrust -> upward sword-tip flick)
CLIP_TIMING_TABLE: tuple[dict[str, Any], ...] = (
    {
        "action": "combat_idle_sword",
        "source": "fight_single_idle01 [0.000..4.000s]",
        "fps": 12,
        "frames": 49,
        "durationSec": 4.000,
        "loop": True,
    },
    {
        "action": "parry_sword",
        "source": "fight_single_block01 [f00..f24]",
        "fps": 24,
        "frames": 25,
        "durationSec": 1.000,
        "contactFrame": 4,
        "recoveryBlendStart": 18,
        "loop": False,
    },
    {
        "action": "parry_execute_sword",
        "source": "gl_skill_single_020 (020a + 020b + 020c [f00..f37])",
        "fps": 24,
        "frames": 38,
        "durationSec": round(37 / 24.0, 4),
        "contactFrame": 14,
        "recoveryBlendStart": 29,
        "loop": False,
    },
    {
        "action": "attack_vd_thai_cuc_1",
        "source": "gl_skill_single_098 (Tien Thich grounded straight +Z thrust, clamped 0-spin RootQ)",
        "fps": 24,
        "frames": 28,
        "durationSec": round(27 / 24.0, 4),
        "contactFrame": 12,
        "chainStartFrame": 0,
        "chainFollowThroughFrame": 16,
        "recoveryBlendStart": 20,
        "loop": False,
    },
    {
        "action": "attack_vd_thai_cuc_2",
        "source": "gl_skill_single_020c [f09..f11] + gl_skill_single_002 [f71..f77] (grounded Khieu Kiem upward +Y sword-tip flick, 0 spin)",
        "fps": 24,
        "frames": 33,
        "durationSec": round(32 / 24.0, 4),
        "contactFrame": 10,
        "apexFrame": 13,
        "chainStartFrame": 0,
        "chainFollowThroughFrame": 22,
        "recoveryBlendStart": 25,
        "loop": False,
    },
    {
        "action": "skill_vd_luu_van_dash",
        "source": "gl_skill_single_092 (gl_skill_single_007: 4f lead-in + [f51..f58] glide + 3f bridge + [f68..f82] recovery)",
        "fps": 24,
        "frames": 30,
        "durationSec": round(29 / 24.0, 4),
        "contactFrame": 9,
        "recoveryBlendStart": 23,
        "loop": False,
    },
)

# Unity HumanTrait 95-muscle mapping for humanSkel indices h[1..52]
BONE_MUSCLES: dict[int, tuple[int | None, int | None, int | None]] = {
    2: (2, 1, 0),
    3: (5, 4, 3),
    4: (8, 7, 6),
    5: (11, 10, 9),
    6: (14, 13, 12),
    45: (23, 22, 21),
    46: (25, None, 24),
    47: (None, 27, 26),
    48: (None, None, 28),
    49: (31, 30, 29),
    50: (33, None, 32),
    51: (None, 35, 34),
    52: (None, None, 36),
    7: (None, 38, 37),
    8: (41, 40, 39),
    9: (43, None, 42),
    10: (None, 45, 44),
    26: (None, 47, 46),
    27: (50, 49, 48),
    28: (52, None, 51),
    29: (None, 54, 53),
}
for _hb_hand, _mb_hand in ((11, 55), (30, 75)):
    for _fi in range(5):
        _hb = _hb_hand + _fi * 3
        _mb = _mb_hand + _fi * 4
        BONE_MUSCLES[_hb] = (None, _mb + 1, _mb + 0)
        BONE_MUSCLES[_hb + 1] = (None, None, _mb + 2)
        BONE_MUSCLES[_hb + 2] = (None, None, _mb + 3)


# ============================================================================
# QUATERNION & MATRIX PRIMITIVES (PURE NUMPY, FLOAT64 PRECISION)
# ============================================================================

def unwrap_tt(d: Any) -> Any:
    return d["data"] if isinstance(d, dict) and "data" in d and len(d) == 1 else d


def qmul(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    ax, ay, az, aw = float(a[0]), float(a[1]), float(a[2]), float(a[3])
    bx, by, bz, bw = float(b[0]), float(b[1]), float(b[2]), float(b[3])
    return np.array(
        [
            aw * bx + ax * bw + ay * bz - az * by,
            aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw,
            aw * bw - ax * bx - ay * by - az * bz,
        ],
        dtype=np.float64,
    )


def qconj(q: np.ndarray) -> np.ndarray:
    return np.array([-float(q[0]), -float(q[1]), -float(q[2]), float(q[3])], dtype=np.float64)


def qnorm(q: np.ndarray) -> np.ndarray:
    n = float(np.linalg.norm(q))
    if n < 1e-12:
        return np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)
    return np.asarray(q, dtype=np.float64) / n


def qrot(q: np.ndarray, v: np.ndarray) -> np.ndarray:
    vq = np.array([float(v[0]), float(v[1]), float(v[2]), 0.0], dtype=np.float64)
    return qmul(qmul(q, vq), qconj(q))[:3]


def qslerp(qa: np.ndarray, qb: np.ndarray, t: float) -> np.ndarray:
    a = qnorm(qa)
    b = qnorm(qb)
    dot = float(np.dot(a, b))
    if dot < 0.0:
        b = -b
        dot = -dot
    if dot > 0.99995:
        return qnorm(a + t * (b - a))
    theta0 = math.acos(min(1.0, max(-1.0, dot)))
    sin0 = math.sin(theta0)
    theta = theta0 * t
    s0 = math.cos(theta) - dot * math.sin(theta) / sin0
    s1 = math.sin(theta) / sin0
    return qnorm(s0 * a + s1 * b)


def qangle_deg(qa: np.ndarray, qb: np.ndarray) -> float:
    d = min(1.0, abs(float(np.dot(qnorm(qa), qnorm(qb)))))
    return math.degrees(2.0 * math.acos(d))


def q_from_to(u_vec: np.ndarray, v_vec: np.ndarray) -> np.ndarray:
    un = float(np.linalg.norm(u_vec))
    vn = float(np.linalg.norm(v_vec))
    if un < 1e-9 or vn < 1e-9:
        return np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)
    u = u_vec / un
    v = v_vec / vn
    d = float(np.dot(u, v))
    if d >= 1.0 - 1e-10:
        return np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)
    if d <= -1.0 + 1e-10:
        axis = np.cross(np.array([1.0, 0.0, 0.0]), u)
        if np.linalg.norm(axis) < 1e-6:
            axis = np.cross(np.array([0.0, 1.0, 0.0]), u)
        axis = axis / np.linalg.norm(axis)
        return np.array([axis[0], axis[1], axis[2], 0.0], dtype=np.float64)
    c = np.cross(u, v)
    return qnorm(np.array([c[0], c[1], c[2], 1.0 + d], dtype=np.float64))


def q_axis_angle(axis: np.ndarray, rad: float) -> np.ndarray:
    an = float(np.linalg.norm(axis))
    if an < 1e-9:
        return np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)
    u = axis / an
    s = math.sin(0.5 * rad)
    return np.array([u[0] * s, u[1] * s, u[2] * s, math.cos(0.5 * rad)], dtype=np.float64)


def q_to_axis_angle(q: np.ndarray) -> tuple[np.ndarray, float]:
    qn = qnorm(q)
    if qn[3] < 0.0:
        qn = -qn
    ang = 2.0 * math.acos(min(1.0, max(-1.0, float(qn[3]))))
    s = math.sqrt(max(0.0, 1.0 - float(qn[3] * qn[3])))
    if s < 1e-7:
        return np.array([1.0, 0.0, 0.0], dtype=np.float64), 0.0
    return qn[:3] / s, ang


def quat_to_mat3(q: np.ndarray) -> np.ndarray:
    x, y, z, w = qnorm(q)
    xx, yy, zz = 2.0 * x * x, 2.0 * y * y, 2.0 * z * z
    xy, xz, yz = 2.0 * x * y, 2.0 * x * z, 2.0 * y * z
    wx, wy, wz = 2.0 * w * x, 2.0 * w * y, 2.0 * w * z
    return np.array(
        [
            [1.0 - (yy + zz), xy - wz, xz + wy],
            [xy + wz, 1.0 - (xx + zz), yz - wx],
            [xz - wy, yz + wx, 1.0 - (xx + yy)],
        ],
        dtype=np.float64,
    )


def mat3_to_quat(m: np.ndarray) -> np.ndarray:
    w = 0.5 * math.sqrt(max(0.0, 1.0 + float(m[0, 0] + m[1, 1] + m[2, 2])))
    x = 0.5 * math.copysign(math.sqrt(max(0.0, 1.0 + float(m[0, 0] - m[1, 1] - m[2, 2]))), float(m[2, 1] - m[1, 2]))
    y = 0.5 * math.copysign(math.sqrt(max(0.0, 1.0 - float(m[0, 0] - m[1, 1] + m[2, 2]))), float(m[0, 2] - m[2, 0]))
    z = 0.5 * math.copysign(math.sqrt(max(0.0, 1.0 - float(m[0, 0] + m[1, 1] - m[2, 2]))), float(m[1, 0] - m[0, 1]))
    return qnorm(np.array([x, y, z, w], dtype=np.float64))


def trs_mat4(pos: list[float] | np.ndarray, rot: list[float] | np.ndarray, scale: list[float] | np.ndarray) -> np.ndarray:
    m = np.eye(4, dtype=np.float64)
    m[:3, :3] = quat_to_mat3(np.asarray(rot, dtype=np.float64)) @ np.diag(np.asarray(scale, dtype=np.float64))
    m[:3, 3] = np.asarray(pos, dtype=np.float64)
    return m


def unity_to_gltf_quat(qu: np.ndarray) -> np.ndarray:
    qn = qnorm(qu)
    return np.array([-qn[0], -qn[1], qn[2], qn[3]], dtype=np.float64)


def zyroll2quat_safe(vx: float, vy: float, vz: float) -> np.ndarray:
    # Singularity-free Unity Mecanim ZyRoll2Quat (q_swing * q_roll):
    # For |vx| < pi, [sin(vx/2), 0, 0, cos(vx/2)] == normalize([tan(vx/2), 0, 0, 1]) without pi/2 sign flips.
    qr = np.array([math.sin(0.5 * vx), 0.0, 0.0, math.cos(0.5 * vx)], dtype=np.float64)
    hy = max(-1.52, min(1.52, 0.5 * vy))
    hz = max(-1.52, min(1.52, 0.5 * vz))
    qs = qnorm(np.array([0.0, math.tan(hy), math.tan(hz), 1.0], dtype=np.float64))
    return qmul(qs, qr)


def load_glb_parts(path: Path) -> tuple[dict[str, Any], bytes]:
    raw = path.read_bytes()
    magic, _ver, _tot = struct.unpack_from("<4sII", raw, 0)
    if magic != b"glTF":
        raise ValueError(f"Invalid GLB magic in {path}")
    jlen, _jtype = struct.unpack_from("<II", raw, 12)
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    boff = 20 + jlen
    blen, _btype = struct.unpack_from("<II", raw, boff)
    return gltf, raw[boff + 8 : boff + 8 + blen]


def write_glb_parts(path: Path, gltf: dict[str, Any], bin_buf: bytearray | bytes) -> int:
    jb = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(jb) % 4 != 0:
        jb += b" "
    bb = bytearray(bin_buf)
    while len(bb) % 4 != 0:
        bb.append(0)
    total = 12 + 8 + len(jb) + 8 + len(bb)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<II", len(jb), 0x4E4F534A))
        f.write(jb)
        f.write(struct.pack("<II", len(bb), 0x004E4942))
        f.write(bb)
    return total


# ============================================================================
# STAGE 0: BUNDLE / STAGE CACHE LOADER (READ-ONLY FALLBACK IF CACHE ABSENT)
# ============================================================================

def ensure_stage_inputs(stage_dir: Path, bundles_dir: Path, pack_out_dir: Path) -> tuple[Path, Path]:
    """Ensure wp2001a OBJ/textures and cached Avatar/AnimationClips exist on disk."""
    wp_dir = stage_dir / "wp2001a"
    cache_dir = pack_out_dir / "stage_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)

    required_clips = (
        "fight_single_idle01.anim.json",
        "fight_single_block01.anim.json",
        "gl_skill_single_002.anim.json",
        "gl_skill_single_007.anim.json",
        "gl_skill_single_020a.anim.json",
        "gl_skill_single_020b.anim.json",
        "gl_skill_single_020c.anim.json",
        "gl_skill_single_098.anim.json",
    )
    need_wp = not (wp_dir / "raw_wp2001a.obj").is_file()
    need_av = not (cache_dir / "ba026_avatar_and_rig.json").is_file()
    need_clips = any(not (cache_dir / fn).is_file() for fn in required_clips)

    if need_wp or need_av:
        import lz4.block  # type: ignore
        import UnityPy  # type: ignore

        char_path = bundles_dir / "character"
        with char_path.open("rb") as f:
            def _rcstr() -> str:
                b = bytearray()
                while True:
                    c = f.read(1)
                    if not c or c == b"\x00":
                        break
                    b.extend(c)
                return b.decode("utf-8")

            _ = _rcstr()
            ver = struct.unpack(">I", f.read(4))[0]
            _ = _rcstr()
            _ = _rcstr()
            size, c_ib, u_ib, flags = struct.unpack(">qIII", f.read(20))
            if ver >= 7 and f.tell() % 16 != 0:
                f.seek(16 - (f.tell() % 16), 1)
            if flags & 0x80:
                data_start = f.tell()
                f.seek(size - c_ib)
                ibuf = f.read(c_ib)
            else:
                ibuf = f.read(c_ib)
                if flags & 0x200 and f.tell() % 16 != 0:
                    f.seek(16 - (f.tell() % 16), 1)
                data_start = f.tell()
            info_raw = lz4.block.decompress(ibuf, uncompressed_size=u_ib) if (flags & 0x3F) in (2, 3) else ibuf
            p = 16
            b_cnt = struct.unpack_from(">I", info_raw, p)[0]
            p += 4 + b_cnt * 10
            n_cnt = struct.unpack_from(">I", info_raw, p)[0]
            p += 4
            nodes = []
            for _ in range(n_cnt):
                off, sz, st = struct.unpack_from(">qqI", info_raw, p)
                p += 20
                end = info_raw.index(0, p)
                nodes.append((info_raw[p:end].decode("utf-8"), off, sz, st))
                p = end + 1
            _, cab_off, cab_sz, _ = nodes[0]
            ress_name, ress_off, ress_sz, _ = nodes[1]
            f.seek(data_start + cab_off)
            cab_bytes = f.read(cab_sz)

        env = UnityPy.load(cab_bytes)
        sfile = list(env.files.values())[0]
        fd = os.open(str(char_path), os.O_RDONLY)

        class _DiskReader:
            def __init__(self, fd_num: int, base: int, length: int) -> None:
                self.fd = fd_num
                self.base = base
                self.Length = length
                self.Position = 0

            def read_bytes(self, sz_req: int) -> bytes:
                chunk = os.pread(self.fd, int(sz_req), self.base + int(self.Position))
                self.Position += len(chunk)
                return chunk

        env.register_cab(ress_name, _DiskReader(fd, data_start + ress_off, ress_sz))
        ab_obj = sfile.objects.get(1) or next(o for o in sfile.objects.values() if o.type.name == "AssetBundle")
        ab_tt = ab_obj.read_typetree()

        if need_wp:
            wp_dir.mkdir(parents=True, exist_ok=True)
            wp_pid = next(
                v["asset"]["m_PathID"]
                for k, v in ab_tt.get("m_Container", [])
                if k.lower() == "assets/character/weapon/wp2/wp2001/prefab/wp2001a.prefab"
                and sfile.objects[v["asset"]["m_PathID"]].type.name == "GameObject"
            )
            wp_go = sfile.objects[wp_pid].read()
            mesh_obj = None
            mat_tt = None
            for cp in wp_go.m_Components:
                co = sfile.objects[cp.path_id]
                if co.type.name == "MeshFilter":
                    mesh_obj = sfile.objects[co.read_typetree()["m_Mesh"]["m_PathID"]].read()
                elif co.type.name == "MeshRenderer":
                    for mp in co.read_typetree().get("m_Materials", []):
                        if mp["m_PathID"] in sfile.objects:
                            mat_tt = sfile.objects[mp["m_PathID"]].read_typetree()
                            break
            if mesh_obj is None or mat_tt is None:
                raise RuntimeError("Failed to extract wp2001a mesh/material from character bundle")
            (wp_dir / "raw_wp2001a.obj").write_text(mesh_obj.export(), encoding="utf-8")
            for _prop, val in mat_tt.get("m_SavedProperties", {}).get("m_TexEnvs", []):
                tpid = val.get("m_Texture", {}).get("m_PathID", 0)
                if tpid and tpid in sfile.objects:
                    tex = sfile.objects[tpid].read()
                    tex.image.convert("RGBA").save(wp_dir / f"{tex.m_Name}.png")

        if need_av:
            ba_pid = next(
                v["asset"]["m_PathID"]
                for k, v in ab_tt.get("m_Container", [])
                if k.lower() == "assets/character/b/ba026/prefab/ba026.prefab"
                and sfile.objects[v["asset"]["m_PathID"]].type.name == "GameObject"
                and sfile.objects[v["asset"]["m_PathID"]].read_typetree().get("m_Name", "").lower() == "ba026"
            )
            avatar_tt = None
            animator_tt = None
            unity_bones: list[dict[str, Any]] = []

            def _walk_ba(go_pid: int, rel_path: str, parent_idx: int) -> None:
                nonlocal avatar_tt, animator_tt
                gtt = sfile.objects[go_pid].read_typetree()
                gname = gtt.get("m_Name", "")
                tr_tt = None
                for ce in gtt.get("m_Component", []):
                    co = sfile.objects.get(ce["component"]["m_PathID"])
                    if not co:
                        continue
                    if co.type.name == "Transform":
                        tr_tt = co.read_typetree()
                    elif co.type.name == "Animator" and animator_tt is None:
                        animator_tt = co.read_typetree()
                        apid = animator_tt.get("m_Avatar", {}).get("m_PathID", 0)
                        if apid and apid in sfile.objects:
                            avatar_tt = sfile.objects[apid].read_typetree()
                if tr_tt is None:
                    return
                idx = len(unity_bones)
                lp, lr, ls = tr_tt["m_LocalPosition"], tr_tt["m_LocalRotation"], tr_tt["m_LocalScale"]
                unity_bones.append(
                    {
                        "idx": idx,
                        "name": gname,
                        "path": rel_path,
                        "parent": parent_idx,
                        "pos": [float(lp["x"]), float(lp["y"]), float(lp["z"])],
                        "rot": [float(lr["x"]), float(lr["y"]), float(lr["z"]), float(lr["w"])],
                        "scale": [float(ls["x"]), float(ls["y"]), float(ls["z"])],
                    }
                )
                for ch in tr_tt.get("m_Children", []):
                    ch_tr = sfile.objects[ch["m_PathID"]].read_typetree()
                    ch_go_pid = ch_tr["m_GameObject"]["m_PathID"]
                    ch_name = sfile.objects[ch_go_pid].read_typetree().get("m_Name", "")
                    cpath = ch_name if not rel_path else f"{rel_path}/{ch_name}"
                    _walk_ba(ch_go_pid, cpath, idx)

            _walk_ba(ba_pid, "", -1)
            (cache_dir / "ba026_avatar_and_rig.json").write_text(
                json.dumps({"animator": animator_tt, "avatar": avatar_tt, "unityBones": unity_bones}),
                encoding="utf-8",
            )
        os.close(fd)

    if need_clips:
        import UnityPy  # type: ignore

        a_env = UnityPy.load(str(bundles_dir / "animation"))
        for fn in required_clips:
            stem = fn[:-5]
            ck = f"assets/character/all_action/animation/{stem}"
            if ck not in a_env.container:
                ck = next(k for k in a_env.container.keys() if k.lower().endswith("/" + stem.lower()))
            (cache_dir / fn).write_text(json.dumps(a_env.container[ck].read_typetree()), encoding="utf-8")

    return wp_dir, cache_dir


# ============================================================================
# STAGE 1: BUILD public/assets/ws3d/weapons/wp2001a_sword.glb (<= 500 KB)
# ============================================================================

def build_wp2001a_sword_glb(wp_dir: Path, cache_dir: Path, out_glb: Path, pack_out_dir: Path) -> dict[str, Any]:
    print("\n[STAGE 1] Building ha_Hand_R-calibrated public/assets/ws3d/weapons/wp2001a_sword.glb...")
    rig_data = json.loads((cache_dir / "ba026_avatar_and_rig.json").read_text(encoding="utf-8"))
    ubones = {b["name"]: b for b in rig_data["unityBones"]}
    har_u = ubones["ha_Hand_R"]

    # Exact Unity -> glTF ha_Hand_R socket calibration (wp2001a meshLocalTransform is identity)
    sz_flip = np.diag([1.0, 1.0, -1.0, 1.0])
    m_har_in_rhand_u = trs_mat4(har_u["pos"], har_u["rot"], har_u["scale"])
    m_mesh_in_rhand_gltf = sz_flip @ m_har_in_rhand_u @ sz_flip

    ba_gltf, _ = load_glb_parts(BA026_GLB_PATH)
    har_node = next(n for n in ba_gltf["nodes"] if n.get("name") == "ha_Hand_R")
    m_glb_har_in_rhand = trs_mat4(
        har_node.get("translation", [0.0, 0.0, 0.0]),
        har_node.get("rotation", [0.0, 0.0, 0.0, 1.0]),
        [1.0, 1.0, 1.0],
    )
    m_obj_to_gltf = np.diag([-1.0, 1.0, -1.0, 1.0])
    m_final_gltf = np.linalg.inv(m_glb_har_in_rhand) @ m_mesh_in_rhand_gltf @ m_obj_to_gltf
    m_rot3 = m_final_gltf[:3, :3]

    # Parse Wavefront OBJ with exact (v, vt, vn) vertex tuples
    raw_v: list[list[float]] = []
    raw_vt: list[tuple[float, float]] = []
    raw_vn: list[list[float]] = []
    vert_map: dict[tuple[int, int, int], int] = {}
    out_pos: list[np.ndarray] = []
    out_nrm: list[np.ndarray] = []
    out_uv: list[tuple[float, float]] = []
    out_tris: list[tuple[int, int, int]] = []

    for ln in (wp_dir / "raw_wp2001a.obj").read_text(encoding="utf-8").splitlines():
        if ln.startswith("v "):
            p = ln.split()
            raw_v.append([float(p[1]), float(p[2]), float(p[3])])
        elif ln.startswith("vt "):
            p = ln.split()
            raw_vt.append((float(p[1]), float(p[2])))
        elif ln.startswith("vn "):
            p = ln.split()
            raw_vn.append([float(p[1]), float(p[2]), float(p[3])])
        elif ln.startswith("f "):
            toks = ln.split()[1:]
            face_ids: list[int] = []
            for tk in toks:
                sp = tk.split("/")
                vi = int(sp[0]) - 1
                ti = int(sp[1]) - 1 if len(sp) > 1 and sp[1] else 0
                ni = int(sp[2]) - 1 if len(sp) > 2 and sp[2] else vi
                key = (vi, ti, ni)
                if key not in vert_map:
                    vert_map[key] = len(out_pos)
                    vp = (m_final_gltf @ np.array([*raw_v[vi], 1.0], dtype=np.float64))[:3]
                    vn = m_rot3 @ np.array(raw_vn[ni] if ni < len(raw_vn) else [0.0, 1.0, 0.0], dtype=np.float64)
                    vnn = float(np.linalg.norm(vn))
                    vn = vn / vnn if vnn > 1e-9 else np.array([0.0, 0.0, 1.0])
                    u, v = raw_vt[ti] if ti < len(raw_vt) else (0.0, 0.0)
                    out_pos.append(vp)
                    out_nrm.append(vn)
                    out_uv.append((u, 1.0 - v))
                face_ids.append(vert_map[key])
            for k in range(1, len(face_ids) - 1):
                i0, i1, i2 = face_ids[0], face_ids[k], face_ids[k + 1]
                fn_vec = np.cross(out_pos[i1] - out_pos[i0], out_pos[i2] - out_pos[i0])
                n_avg = out_nrm[i0] + out_nrm[i1] + out_nrm[i2]
                if float(np.dot(fn_vec, n_avg)) < 0.0:
                    i1, i2 = i2, i1
                out_tris.append((i0, i1, i2))

    pos_arr = np.asarray(out_pos, dtype=np.float32)
    nrm_arr = np.asarray(out_nrm, dtype=np.float32)
    uv_arr = np.asarray(out_uv, dtype=np.float32)
    idx_arr = np.asarray(out_tris, dtype=np.uint16)

    # Encode optimized Diffuse (512x512 quantized PNG), Normal (256x256 RGB), and ORM (256x256 RGB)
    img_d = Image.open(wp_dir / "wp2001_A_D.png").convert("RGBA").resize((512, 512), Image.Resampling.LANCZOS)
    img_d_q = img_d.quantize(colors=192, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    buf_d = io.BytesIO()
    img_d_q.save(buf_d, format="PNG", optimize=True)
    png_d = buf_d.getvalue()

    raw_n = Image.open(wp_dir / "wp2001_A_N.png").convert("RGBA").resize((256, 256), Image.Resampling.LANCZOS)
    arr_n = np.asarray(raw_n, dtype=np.float32) / 255.0
    if float(arr_n[:, :, 0].mean()) > 0.92 and float(arr_n[:, :, 3].std()) > 0.02:
        nx = arr_n[:, :, 3] * 2.0 - 1.0
        ny = arr_n[:, :, 1] * 2.0 - 1.0
        nz = np.sqrt(np.clip(1.0 - nx * nx - ny * ny, 0.0, 1.0))
        rgb_n = np.clip(np.stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, nz * 0.5 + 0.5], axis=-1) * 255.0, 0.0, 255.0).astype(np.uint8)
        img_n = Image.fromarray(rgb_n, mode="RGB")
    else:
        img_n = raw_n.convert("RGB")
    buf_n = io.BytesIO()
    img_n.save(buf_n, format="PNG", optimize=True)
    png_n = buf_n.getvalue()

    raw_m = Image.open(wp_dir / "wp2001_A_RGBA.png").convert("RGBA").resize((256, 256), Image.Resampling.LANCZOS)
    am = np.asarray(raw_m, dtype=np.uint8)
    ao = am[:, :, 1] if float(am[:, :, 1].mean()) > 120.0 else np.full_like(am[:, :, 0], 255)
    roughness = 255 - am[:, :, 3]
    metallic = am[:, :, 0]
    img_orm = Image.fromarray(np.stack([ao, roughness, metallic], axis=-1), mode="RGB")
    buf_orm = io.BytesIO()
    img_orm.save(buf_orm, format="PNG", optimize=True)
    png_orm = buf_orm.getvalue()

    # Pack binary bufferViews + accessors matching wp3001a_saber.glb 1:1
    bin_buf = bytearray()
    bvs: list[dict[str, Any]] = []

    def _add_bv(payload: bytes, target: int | None = None) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        off = len(bin_buf)
        bin_buf.extend(payload)
        d: dict[str, Any] = {"buffer": 0, "byteOffset": off, "byteLength": len(payload)}
        if target is not None:
            d["target"] = target
        bvs.append(d)
        return len(bvs) - 1

    bv_pos = _add_bv(pos_arr.tobytes(), 34962)
    bv_nrm = _add_bv(nrm_arr.tobytes(), 34962)
    bv_uv = _add_bv(uv_arr.tobytes(), 34962)
    bv_idx = _add_bv(idx_arr.tobytes(), 34963)
    bv_img_n = _add_bv(png_n)
    bv_img_d = _add_bv(png_d)
    bv_img_orm = _add_bv(png_orm)

    gltf = {
        "asset": {"version": "2.0", "generator": "pack_vo_dang_thai_cuc_assets.py"},
        "scene": 0,
        "scenes": [{"name": "Scene", "nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "wp2001a_sword"}],
        "meshes": [
            {
                "name": "wp2001a_sword_mesh",
                "primitives": [
                    {
                        "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                        "indices": 3,
                        "material": 0,
                    }
                ],
            }
        ],
        "materials": [
            {
                "doubleSided": True,
                "name": "wp2001_sword_mat",
                "normalTexture": {"index": 0},
                "occlusionTexture": {"index": 2},
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 1},
                    "metallicRoughnessTexture": {"index": 2},
                },
            }
        ],
        "textures": [
            {"sampler": 0, "source": 0},
            {"sampler": 0, "source": 1},
            {"sampler": 0, "source": 2},
        ],
        "images": [
            {"bufferView": bv_img_n, "mimeType": "image/png", "name": "wp2001a_N"},
            {"bufferView": bv_img_d, "mimeType": "image/png", "name": "wp2001a_D"},
            {"bufferView": bv_img_orm, "mimeType": "image/png", "name": "wp2001a_ORM"},
        ],
        "samplers": [{"magFilter": 9729, "minFilter": 9987}],
        "accessors": [
            {
                "bufferView": bv_pos,
                "componentType": 5126,
                "count": int(len(pos_arr)),
                "type": "VEC3",
                "min": [float(x) for x in pos_arr.min(axis=0)],
                "max": [float(x) for x in pos_arr.max(axis=0)],
            },
            {
                "bufferView": bv_nrm,
                "componentType": 5126,
                "count": int(len(nrm_arr)),
                "type": "VEC3",
            },
            {
                "bufferView": bv_uv,
                "componentType": 5126,
                "count": int(len(uv_arr)),
                "type": "VEC2",
            },
            {
                "bufferView": bv_idx,
                "componentType": 5123,
                "count": int(idx_arr.size),
                "type": "SCALAR",
            },
        ],
        "bufferViews": bvs,
        "buffers": [{"byteLength": len(bin_buf)}],
    }

    total_bytes = write_glb_parts(out_glb, gltf, bin_buf)
    if total_bytes > MAX_WEAPON_BYTES:
        raise RuntimeError(f"wp2001a_sword.glb oversized: {total_bytes} > {MAX_WEAPON_BYTES}")

    guard_gltf = (m_final_gltf @ np.array([0.0, 0.0, 0.08, 1.0], dtype=np.float64))[:3]
    tip_gltf = (m_final_gltf @ np.array([0.0, 0.0, 1.00110435, 1.0], dtype=np.float64))[:3]
    pommel_gltf = (m_final_gltf @ np.array([0.0, 0.0, -0.1656, 1.0], dtype=np.float64))[:3]
    blade_axis = (tip_gltf - guard_gltf) / np.linalg.norm(tip_gltf - guard_gltf)

    bbox_info = {
        "bytes": total_bytes,
        "kb": round(total_bytes / 1024.0, 1),
        "verts": int(len(pos_arr)),
        "tris": int(len(out_tris)),
        "min": [round(float(x), 4) for x in pos_arr.min(axis=0)],
        "max": [round(float(x), 4) for x in pos_arr.max(axis=0)],
        "pommelPos": [round(float(x), 4) for x in pommel_gltf],
        "guardPos": [round(float(x), 4) for x in guard_gltf],
        "tipPos": [round(float(x), 4) for x in tip_gltf],
        "bladeLengthM": round(float(np.linalg.norm(tip_gltf - guard_gltf)), 4),
        "bladeAxis": [round(float(x), 4) for x in blade_axis],
    }
    (pack_out_dir / "wp2001a_bbox.json").write_text(json.dumps(bbox_info, indent=2), encoding="utf-8")
    print(f"  [OK] Wrote {out_glb} ({bbox_info['kb']} KB, {bbox_info['verts']}v, {bbox_info['tris']}t)")
    print(f"  [CALIB] guard={bbox_info['guardPos']} -> tip={bbox_info['tipPos']} (bladeLen={bbox_info['bladeLengthM']}m)")
    return bbox_info


# ============================================================================
# STAGE 2: MECANIM HUMANOID + CLOTHCHAINSIM -> SHARED 6-CLIP SWORD ANIM PACK
# ============================================================================

def decode_streamed_clip(words: list[int], _curve_count: int) -> dict[int, list[tuple[float, float, float, float, float]]]:
    raw = struct.pack(f"<{len(words)}I", *words)
    pos = 0
    n = len(raw)
    curves: dict[int, list[tuple[float, float, float, float, float]]] = {}
    while pos + 8 <= n:
        t = struct.unpack_from("<f", raw, pos)[0]
        num_keys = struct.unpack_from("<I", raw, pos + 4)[0]
        pos += 8
        if num_keys > 10000 or pos + num_keys * 20 > n:
            break
        for _ in range(num_keys):
            c_idx = struct.unpack_from("<I", raw, pos)[0]
            c0, c1, c2, val = struct.unpack_from("<ffff", raw, pos + 4)
            pos += 20
            if not math.isinf(t):
                curves.setdefault(c_idx, []).append((t, c0, c1, c2, val))
    return curves


def eval_streamed_curve(keys: list[tuple[float, float, float, float, float]], t: float) -> float:
    if not keys:
        return 0.0
    if t <= keys[0][0]:
        return keys[0][4]
    if t >= keys[-1][0]:
        return keys[-1][4]
    lo, hi = 0, len(keys) - 2
    idx = 0
    while lo <= hi:
        mid = (lo + hi) // 2
        if keys[mid][0] <= t:
            idx = mid
            lo = mid + 1
        else:
            hi = mid - 1
    t0, c0, c1, c2, val = keys[idx]
    dt = t - t0
    return ((c0 * dt + c1) * dt + c2) * dt + val


class UnityClipEvaluator:
    def __init__(self, json_path: Path) -> None:
        tt = json.loads(json_path.read_text(encoding="utf-8"))
        mc = tt["m_MuscleClip"]
        clip = mc["m_Clip"]["data"]
        sc, dc, cc = clip["m_StreamedClip"], clip["m_DenseClip"], clip["m_ConstantClip"]
        self.stop_time = float(mc["m_StopTime"])
        self.sc_cnt = int(sc["curveCount"])
        self.dc_cnt = int(dc["m_CurveCount"])
        self.dc_frm = int(dc["m_FrameCount"])
        self.dc_sr = float(dc["m_SampleRate"])
        self.dc_beg = float(dc["m_BeginTime"])
        self.sc_curves = decode_streamed_clip(sc["data"], self.sc_cnt)
        self.ds = dc["m_SampleArray"]
        self.cd = cc["data"]
        self.attr_ci: dict[int, int] = {}
        cur = 0
        for b in tt["m_ClipBindingConstant"]["genericBindings"]:
            tid, attr = int(b["typeID"]), int(b["attribute"])
            w = (4 if attr == 2 else 3) if tid == 4 else 1
            if tid == 95:
                self.attr_ci[attr] = cur
            cur += w

    def sample(self, t: float) -> dict[int, float]:
        tc = max(0.0, min(self.stop_time, t))
        out: dict[int, float] = {}
        for a, ci in self.attr_ci.items():
            if ci < self.sc_cnt:
                v = eval_streamed_curve(self.sc_curves.get(ci, []), tc)
            elif ci < self.sc_cnt + self.dc_cnt:
                di = ci - self.sc_cnt
                ft = (tc - self.dc_beg) * self.dc_sr
                f0 = max(0, min(self.dc_frm - 1, int(math.floor(ft))))
                f1 = max(0, min(self.dc_frm - 1, f0 + 1))
                fr = max(0.0, min(1.0, ft - f0))
                v = self.ds[f0 * self.dc_cnt + di] * (1.0 - fr) + self.ds[f1 * self.dc_cnt + di] * fr
            else:
                k = ci - self.sc_cnt - self.dc_cnt
                v = self.cd[k] if k < len(self.cd) else 0.0
            out[a] = float(v)
        return out


class ClothChainSimPy:
    """1:1 port of Unity C# ClothChainSim (Verlet + 6 body capsules) in glTF carrier space."""

    def __init__(self, nodes: list[dict[str, Any]]) -> None:
        self.nodes = nodes
        self.n = len(nodes)
        self.parent: dict[int, int] = {}
        self.children: dict[int, list[int]] = {i: [] for i in range(self.n)}
        for i, nd in enumerate(nodes):
            for ch in nd.get("children", []):
                self.parent[ch] = i
                self.children[i].append(ch)
        self.by_name = {nd.get("name", ""): i for i, nd in enumerate(nodes)}
        self.rest_t = [np.array(nd.get("translation", [0.0, 0.0, 0.0]), dtype=np.float64) for nd in nodes]
        self.rest_r = [qnorm(np.array(nd.get("rotation", [0.0, 0.0, 0.0, 1.0]), dtype=np.float64)) for nd in nodes]

        # Compute topological traversal order from root
        self.topo_order: list[int] = []
        roots = [i for i in range(self.n) if i not in self.parent]

        def _dfs(u: int) -> None:
            self.topo_order.append(u)
            for v in self.children[u]:
                _dfs(v)

        for r in roots:
            _dfs(r)

        w_pos0, w_rot0 = self._compute_fk({}, np.zeros(3))
        self.capsules: list[dict[str, Any]] = []
        if "Bip001 Head" in self.by_name:
            self.capsules.append(
                {
                    "a": self.by_name["Bip001 Head"],
                    "ref": self.by_name.get("Bip001 Neck"),
                    "isHead": True,
                    "r": 0.115,
                    "curA": np.zeros(3),
                    "curB": np.zeros(3),
                }
            )
        for a_nm, b_nm, rad in (
            ("Bip001 Pelvis", "Bip001 Spine2", 0.145),
            ("Bip001 L Thigh", "Bip001 L Calf", 0.088),
            ("Bip001 R Thigh", "Bip001 R Calf", 0.088),
            ("Bip001 L Calf", "Bip001 L Foot", 0.070),
            ("Bip001 R Calf", "Bip001 R Foot", 0.070),
        ):
            if a_nm in self.by_name and b_nm in self.by_name:
                self.capsules.append(
                    {"a": self.by_name[a_nm], "b": self.by_name[b_nm], "isHead": False, "r": rad, "curA": np.zeros(3), "curB": np.zeros(3)}
                )
        self._update_capsules(w_pos0)

        # Build primary shared cloth chains (skipping secondary ba026-only coat/scarf/rope/hair_tf)
        cloth_set: set[int] = set()
        for i, nd in enumerate(nodes):
            nl = nd.get("name", "").lower()
            if nl.startswith("ha_") or nl.startswith("slot_"):
                continue
            if any(s in nl for s in ("cloth_coat_", "cloth_scarf_", "cloth_rope_", "cloth_hair_")):
                continue
            if any(s in nl for s in ("cloth", "skirt", "sleeve", "ribbon", "robe")):
                cloth_set.add(i)

        self.chains: list[dict[str, Any]] = []
        for i in self.topo_order:
            if i in cloth_set and self.parent.get(i, -1) not in cloth_set:
                self._build_chains_from_root(i, cloth_set, w_pos0, w_rot0)

    def _build_chains_from_root(self, root_i: int, cloth_set: set[int], w_pos0: list[np.ndarray], w_rot0: list[np.ndarray]) -> None:
        cur = []
        u: int | None = root_i
        while u is not None and u in cloth_set:
            cur.append(u)
            nxt: int | None = None
            for ch in self.children[u]:
                if ch in cloth_set:
                    if nxt is None:
                        nxt = ch
                    else:
                        self._build_chains_from_root(ch, cloth_set, w_pos0, w_rot0)
            u = nxt
        if len(cur) < 2:
            return
        m = len(cur)
        rl = self.nodes[cur[0]].get("name", "").lower()
        is_sleeve = "hand_cloth" in rl or "sleeve" in rl or "_lh" in rl or "_rh" in rl
        t_pos = [w_pos0[idx].copy() for idx in cur]
        ld = t_pos[m - 1] - t_pos[m - 2]
        tl = min(0.14, max(0.03, float(np.linalg.norm(ld))))
        ld_u = ld / np.linalg.norm(ld) if np.linalg.norm(ld) > 1e-6 else np.array([0.0, -1.0, 0.0])
        tip_w = t_pos[m - 1] + ld_u * tl
        tip_local = qrot(qconj(w_rot0[cur[m - 1]]), tip_w - t_pos[m - 1])
        t_pos.append(tip_w)
        seg_len = [max(0.01, float(np.linalg.norm(t_pos[j + 1] - t_pos[j]))) for j in range(m)]
        cap_eff: list[list[float]] = []
        for j in range(m + 1):
            row = []
            for cap in self.capsules:
                d = float(np.linalg.norm(t_pos[j] - self._closest_pt_seg(t_pos[j], cap["curA"], cap["curB"])))
                row.append(0.0 if d < 0.02 else min(cap["r"], d * 0.94))
            cap_eff.append(row)
        self.chains.append(
            {
                "bones": cur,
                "isSleeve": is_sleeve,
                "chainIndex": len(self.chains),
                "damping": 0.86,
                "stiffness": 0.04 if is_sleeve else 0.22,
                "gravity": 10.0 if is_sleeve else 5.8,
                "windAmp": 0.28,
                "maxAngleDeg": 110.0 if is_sleeve else 28.0,
                "tipLocal": tip_local,
                "segLen": seg_len,
                "capEff": cap_eff,
                "targetPos": [p.copy() for p in t_pos],
                "curPos": [p.copy() for p in t_pos],
                "prevPos": [p.copy() for p in t_pos],
            }
        )

    @staticmethod
    def _closest_pt_seg(p: np.ndarray, a: np.ndarray, b: np.ndarray) -> np.ndarray:
        ab = b - a
        sq = float(np.dot(ab, ab))
        if sq < 1e-8:
            return a
        u = min(1.0, max(0.0, float(np.dot(p - a, ab)) / sq))
        return a + ab * u

    def _compute_fk(self, rot_by_idx: dict[int, np.ndarray], pelv_trans: np.ndarray) -> tuple[list[np.ndarray], list[np.ndarray]]:
        w_pos = [np.zeros(3, dtype=np.float64)] * self.n
        w_rot = [np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)] * self.n
        pelv_i = self.by_name.get("Bip001 Pelvis", -1)
        for idx in self.topo_order:
            lt = pelv_trans if idx == pelv_i else self.rest_t[idx]
            lr = rot_by_idx.get(idx, self.rest_r[idx])
            if idx not in self.parent:
                w_pos[idx] = lt.copy()
                w_rot[idx] = lr.copy()
            else:
                pi = self.parent[idx]
                w_pos[idx] = w_pos[pi] + qrot(w_rot[pi], lt)
                w_rot[idx] = qmul(w_rot[pi], lr)
        return w_pos, w_rot

    def _update_capsules(self, w_pos: list[np.ndarray]) -> None:
        for cap in self.capsules:
            if cap["isHead"]:
                hp = w_pos[cap["a"]]
                ref = cap["ref"]
                up = (hp - w_pos[ref]) if ref is not None else np.array([0.0, 1.0, 0.0])
                up = up / np.linalg.norm(up) if np.linalg.norm(up) > 1e-6 else np.array([0.0, 1.0, 0.0])
                cap["curA"] = hp
                cap["curB"] = hp + up * 0.14
            else:
                cap["curA"] = w_pos[cap["a"]]
                cap["curB"] = w_pos[cap["b"]]

    def sync_to_pose(self, base_rot: dict[int, np.ndarray], pelv_trans: np.ndarray) -> None:
        w_pos, w_rot = self._compute_fk(base_rot, pelv_trans)
        down = np.array([0.0, -1.0, 0.0], dtype=np.float64)
        for ch in self.chains:
            bones = ch["bones"]
            m = len(bones)
            if ch["isSleeve"]:
                p = w_pos[bones[0]].copy()
                ch["targetPos"][0] = p.copy()
                ch["curPos"][0] = p.copy()
                ch["prevPos"][0] = p.copy()
                for j in range(1, m + 1):
                    p = p + down * ch["segLen"][j - 1]
                    ch["targetPos"][j] = p.copy()
                    ch["curPos"][j] = p.copy()
                    ch["prevPos"][j] = p.copy()
            else:
                for j in range(m):
                    p = w_pos[bones[j]].copy()
                    ch["targetPos"][j] = p
                    ch["curPos"][j] = p.copy()
                    ch["prevPos"][j] = p.copy()
                tp = w_pos[bones[m - 1]] + qrot(w_rot[bones[m - 1]], ch["tipLocal"])
                ch["targetPos"][m] = tp
                ch["curPos"][m] = tp.copy()
                ch["prevPos"][m] = tp.copy()

    def step_and_apply(
        self, base_rot: dict[int, np.ndarray], pelv_trans: np.ndarray, dt: float, u_cycle: float,
    ) -> dict[int, np.ndarray]:
        out_rot = dict(base_rot)
        if not self.chains:
            return out_rot
        w_pos, w_rot = self._compute_fk(base_rot, pelv_trans)
        self._update_capsules(w_pos)
        # Wind vector in HeroSwordAnimRig space (+Z = behind Hero's back before ActorRoot 180-deg Y flip)
        wd = np.array([0.45, 0.10, 0.78], dtype=np.float64)
        wd = wd / np.linalg.norm(wd)
        wc = np.cross(np.array([0.0, 1.0, 0.0]), wd)
        wc = wc / np.linalg.norm(wc)
        down = np.array([0.0, -1.0, 0.0], dtype=np.float64)

        for ch in self.chains:
            bones = ch["bones"]
            m = len(bones)
            for j in range(m):
                ch["targetPos"][j] = w_pos[bones[j]].copy()
            ch["targetPos"][m] = w_pos[bones[m - 1]] + qrot(w_rot[bones[m - 1]], ch["tipLocal"])
            damp = math.pow(ch["damping"], dt * 60.0)
            stiff = 1.0 - math.pow(1.0 - ch["stiffness"] * 0.24, dt * 60.0)
            ch["curPos"][0] = ch["targetPos"][0].copy()
            ch["prevPos"][0] = ch["targetPos"][0].copy()
            for j in range(1, m + 1):
                vel = (ch["curPos"][j] - ch["prevPos"][j]) * damp
                vn = float(np.linalg.norm(vel))
                if vn > 0.12:
                    vel = vel * (0.12 / vn)
                ph = 2.0 * math.pi * u_cycle - j * 0.35 + ch["chainIndex"] * 0.65
                wv = (wd * (0.65 + 0.55 * math.sin(ph)) + wc * (0.45 * math.cos(ph))) * ch["windAmp"]
                nxt = ch["curPos"][j] + vel + (down * (ch["gravity"] * 0.18) + wv * 0.7) * (dt * dt * 16.0)
                w_lerp = stiff * (1.0 - 0.5 * (j / float(m)))
                nxt = nxt * (1.0 - w_lerp) + ch["targetPos"][j] * w_lerp
                ch["prevPos"][j] = ch["curPos"][j].copy()
                ch["curPos"][j] = nxt

            for _ in range(3):
                ch["curPos"][0] = ch["targetPos"][0].copy()
                for j in range(1, m + 1):
                    rd = down if ch["isSleeve"] else (ch["targetPos"][j] - ch["targetPos"][j - 1])
                    rd = rd / np.linalg.norm(rd) if np.linalg.norm(rd) > 1e-6 else down
                    d1 = ch["curPos"][j] - ch["curPos"][j - 1]
                    d1n = float(np.linalg.norm(d1))
                    ch["curPos"][j] = ch["curPos"][j - 1] + (d1 / d1n if d1n > 1e-6 else rd) * ch["segLen"][j - 1]
                    for ci, cap in enumerate(self.capsules):
                        er = ch["capEff"][j][ci]
                        if er <= 0.0:
                            continue
                        qpt = self._closest_pt_seg(ch["curPos"][j], cap["curA"], cap["curB"])
                        df = ch["curPos"][j] - qpt
                        dfn = float(np.linalg.norm(df))
                        if dfn < er:
                            ch["curPos"][j] = qpt + (df / dfn if dfn > 1e-6 else np.array([0.0, 1.0, 0.0])) * er

            # Solve chain joint world rotations sequentially along chain
            cur_parent_w_rot = w_rot[self.parent[bones[0]]]
            cur_parent_w_pos = w_pos[self.parent[bones[0]]]
            for j in range(m):
                bi = bones[j]
                b_w_pos = cur_parent_w_pos + qrot(cur_parent_w_rot, self.rest_t[bi])
                rest_w_rot = qmul(cur_parent_w_rot, out_rot.get(bi, self.rest_r[bi]))
                if j + 1 < m:
                    child_rest_pos = b_w_pos + qrot(rest_w_rot, self.rest_t[bones[j + 1]])
                    cd = child_rest_pos - b_w_pos
                else:
                    cd = qrot(rest_w_rot, ch["tipLocal"])
                sd = ch["curPos"][j + 1] - ch["curPos"][j]
                if np.linalg.norm(cd) > 1e-6 and np.linalg.norm(sd) > 1e-6:
                    delta = q_from_to(cd, sd)
                    ax_v, ang = q_to_axis_angle(delta)
                    lim = math.radians(ch["maxAngleDeg"] if j == 0 else min(ch["maxAngleDeg"], 55.0))
                    if ang > lim:
                        delta = q_axis_angle(ax_v, lim)
                    new_w_rot = qnorm(qmul(delta, rest_w_rot))
                else:
                    new_w_rot = rest_w_rot
                out_rot[bi] = qnorm(qmul(qconj(cur_parent_w_rot), new_w_rot))
                cur_parent_w_rot = new_w_rot
                cur_parent_w_pos = b_w_pos
        return out_rot


class MecanimHumanoidSolver:
    """Exact Unity ba026Avatar HumanPose2AvatarPose solver verified to < 0.001 deg on child bones."""

    def __init__(self, cache_dir: Path, carrier_nodes: list[dict[str, Any]]) -> None:
        rig_data = json.loads((cache_dir / "ba026_avatar_and_rig.json").read_text(encoding="utf-8"))
        av = rig_data["avatar"]
        ac = unwrap_tt(av["m_Avatar"])
        self.hm = unwrap_tt(ac["m_Human"])
        self.sk = unwrap_tt(self.hm["m_Skeleton"])
        self.hm_pose = unwrap_tt(self.hm["m_SkeletonPose"])["m_X"]
        hd = av["m_HumanDescription"]
        ubones = {b["name"]: b for b in rig_data["unityBones"]}
        self.q_bip_u = np.array(ubones["Bip001"]["rot"], dtype=np.float64)
        self.rest_pelv_y_u = float(self.hm_pose[1]["t"]["y"])

        name_crc = {zlib.crc32(b["name"].encode("utf-8")) & 0xFFFFFFFF: b["name"] for b in rig_data["unityBones"]}
        for s in hd["m_Skeleton"]:
            name_crc[zlib.crc32(s["m_Name"].encode("utf-8")) & 0xFFFFFFFF] = s["m_Name"]
        av_ids = [int(x) & 0xFFFFFFFF for x in ac["m_SkeletonNameIDArray"]]
        tos = {int(k) & 0xFFFFFFFF: v for k, v in av["m_TOS"]}
        self.carrier_by_name = {nd.get("name", ""): i for i, nd in enumerate(carrier_nodes)}

        self.hi_to_carrier_idx: dict[int, int] = {}
        for hi, sk_i in enumerate(ac["m_HumanSkeletonIndexArray"]):
            cid = av_ids[sk_i]
            bname = tos[cid].split("/")[-1] if cid in tos else name_crc.get(cid, "")
            if bname in self.carrier_by_name:
                self.hi_to_carrier_idx[hi] = self.carrier_by_name[bname]

        self.arm_tw = float(self.hm["m_ArmTwist"])
        self.fore_tw = float(self.hm["m_ForeArmTwist"])
        self.uleg_tw = float(self.hm["m_UpperLegTwist"])
        self.leg_tw = float(self.hm["m_LegTwist"])
        self.h_scale = float(self.hm["m_Scale"])

    def solve_pose(self, attrs: dict[int, float]) -> tuple[float, dict[int, np.ndarray]]:
        """Return (raw_dy_up_m, {carrierNodeIdx: gltfQuat})."""
        raw_v: dict[int, tuple[float, float, float, np.ndarray, np.ndarray]] = {}
        for hi, (mx, my, mz) in BONE_MUSCLES.items():
            ax = self.sk["m_AxesArray"][self.sk["m_Node"][hi]["m_AxesId"]]
            preq = np.array([ax["m_PreQ"]["x"], ax["m_PreQ"]["y"], ax["m_PreQ"]["z"], ax["m_PreQ"]["w"]], dtype=np.float64)
            postq = np.array([ax["m_PostQ"]["x"], ax["m_PostQ"]["y"], ax["m_PostQ"]["z"], ax["m_PostQ"]["w"]], dtype=np.float64)
            sgn, lmin, lmax = ax["m_Sgn"], ax["m_Limit"]["m_Min"], ax["m_Limit"]["m_Max"]
            ux = attrs.get(42 + mx, 0.0) if mx is not None else 0.0
            uy = attrs.get(42 + my, 0.0) if my is not None else 0.0
            uz = attrs.get(42 + mz, 0.0) if mz is not None else 0.0
            vx = (ux * lmax["x"] if ux >= 0.0 else -ux * lmin["x"]) * sgn["x"]
            vy = (uy * lmax["y"] if uy >= 0.0 else -uy * lmin["y"]) * sgn["y"]
            vz = (uz * lmax["z"] if uz >= 0.0 else -uz * lmin["z"]) * sgn["z"]
            raw_v[hi] = (vx, vy, vz, preq, postq)

        loc_q: dict[int, np.ndarray] = {
            hi: np.array(
                [self.hm_pose[hi]["q"]["x"], self.hm_pose[hi]["q"]["y"], self.hm_pose[hi]["q"]["z"], self.hm_pose[hi]["q"]["w"]],
                dtype=np.float64,
            )
            for hi in range(53)
        }
        for hi, (vx, vy, vz, preq, postq) in raw_v.items():
            tw_f = (
                self.arm_tw
                if hi in (8, 27)
                else self.fore_tw
                if hi in (9, 28)
                else self.uleg_tw
                if hi in (45, 49)
                else self.leg_tw
                if hi in (46, 50)
                else 1.0
            )
            loc_q[hi] = qmul(qmul(preq, zyroll2quat_safe(vx * tw_f, vy, vz)), qconj(postq))

        for p_hi, c_hi, frac in (
            (8, 9, 1.0 - self.arm_tw),
            (9, 10, 1.0 - self.fore_tw),
            (27, 28, 1.0 - self.arm_tw),
            (28, 29, 1.0 - self.fore_tw),
            (45, 46, 1.0 - self.uleg_tw),
            (46, 47, 1.0 - self.leg_tw),
            (49, 50, 1.0 - self.uleg_tw),
            (50, 51, 1.0 - self.leg_tw),
        ):
            vx_p, _, _, _, post_p = raw_v[p_hi]
            rad = vx_p * frac
            q_rx = np.array([math.sin(0.5 * rad), 0.0, 0.0, math.cos(0.5 * rad)], dtype=np.float64)
            loc_q[c_hi] = qmul(qmul(qmul(post_p, q_rx), qconj(post_p)), loc_q[c_hi])

        w_pos = [np.zeros(3, dtype=np.float64)] * 53
        w_rot = [np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)] * 53
        for hi in range(53):
            pid = int(self.sk["m_Node"][hi]["m_ParentId"])
            lt = np.array([self.hm_pose[hi]["t"]["x"], self.hm_pose[hi]["t"]["y"], self.hm_pose[hi]["t"]["z"]], dtype=np.float64)
            if pid < 0:
                w_pos[hi], w_rot[hi] = lt, loc_q[hi]
            else:
                w_pos[hi] = w_pos[pid] + qrot(w_rot[pid], lt)
                w_rot[hi] = qmul(w_rot[pid], loc_q[hi])

        hip_lr = w_pos[45] - w_pos[49]
        hip_lr = hip_lr / np.linalg.norm(hip_lr)
        sh_lr = w_pos[7] - w_pos[26]
        sh_lr = sh_lr / np.linalg.norm(sh_lr)
        right = -(hip_lr + sh_lr)
        right = right / np.linalg.norm(right)
        up = 0.5 * (w_pos[7] + w_pos[26]) - 0.5 * (w_pos[45] + w_pos[49])
        up = up / np.linalg.norm(up)
        fwd = np.cross(right, up)
        fwd = fwd / np.linalg.norm(fwd)
        right = np.cross(up, fwd)
        right = right / np.linalg.norm(right)
        q_body = mat3_to_quat(np.column_stack([right, up, fwd]))

        com = np.zeros(3, dtype=np.float64)
        for b_idx, hi in enumerate(self.hm["m_HumanBoneIndex"]):
            if hi < 0:
                continue
            ax = self.sk["m_AxesArray"][self.sk["m_Node"][hi]["m_AxesId"]]
            postq = np.array([ax["m_PostQ"]["x"], ax["m_PostQ"]["y"], ax["m_PostQ"]["z"], ax["m_PostQ"]["w"]], dtype=np.float64)
            mid = w_pos[hi] + qrot(qmul(w_rot[hi], postq), np.array([0.5 * float(ax["m_Length"]), 0.0, 0.0]))
            com += float(self.hm["m_HumanBoneMass"][b_idx]) * mid

        rq = qnorm(np.array([attrs[10], attrs[11], attrs[12], attrs[13]], dtype=np.float64))
        rt = np.array([attrs[7], attrs[8], attrs[9]], dtype=np.float64) * self.h_scale
        dq = qmul(rq, qconj(q_body))
        hips_w_rot = qmul(dq, w_rot[1])
        hips_w_pos = rt + qrot(dq, w_pos[1] - com)
        raw_dy_up = float(hips_w_pos[1]) - self.rest_pelv_y_u

        rots_out: dict[int, np.ndarray] = {}
        pelv_ci = self.carrier_by_name["Bip001 Pelvis"]
        rots_out[pelv_ci] = unity_to_gltf_quat(qmul(qconj(self.q_bip_u), hips_w_rot))
        for hi in BONE_MUSCLES:
            ci = self.hi_to_carrier_idx.get(hi)
            if ci is not None:
                rots_out[ci] = unity_to_gltf_quat(loc_q[hi])
        return raw_dy_up, rots_out


def build_vo_dang_anim_pack_glb(cache_dir: Path, out_glb: Path) -> dict[str, Any]:
    print("\n[STAGE 2] Building shared bone-only hero_anim_vo_dang_kiem.glb (6 clips)...")
    donor_gltf, donor_bin = load_glb_parts(DONOR_CARRIER_GLB_PATH)
    carrier_nodes = json.loads(json.dumps(donor_gltf["nodes"]))
    for nd in carrier_nodes:
        if nd.get("name") == "HeroSaberAnimRig":
            nd["name"] = "HeroSwordAnimRig"

    solver = MecanimHumanoidSolver(cache_dir, carrier_nodes)
    cloth_sim = ClothChainSimPy(carrier_nodes)
    pelv_idx = cloth_sim.by_name["Bip001 Pelvis"]
    lf_idx = cloth_sim.by_name["Bip001 L Foot"]
    rf_idx = cloth_sim.by_name["Bip001 R Foot"]

    ev_idle01 = UnityClipEvaluator(cache_dir / "fight_single_idle01.anim.json")
    ev_block01 = UnityClipEvaluator(cache_dir / "fight_single_block01.anim.json")
    ev_002 = UnityClipEvaluator(cache_dir / "gl_skill_single_002.anim.json")
    ev_007 = UnityClipEvaluator(cache_dir / "gl_skill_single_007.anim.json")
    ev_020a = UnityClipEvaluator(cache_dir / "gl_skill_single_020a.anim.json")
    ev_020b = UnityClipEvaluator(cache_dir / "gl_skill_single_020b.anim.json")
    ev_020c = UnityClipEvaluator(cache_dir / "gl_skill_single_020c.anim.json")
    ev_098 = UnityClipEvaluator(cache_dir / "gl_skill_single_098.anim.json")

    def _smoothstep01(x: float) -> float:
        u = max(0.0, min(1.0, x))
        return u * u * (3.0 - 2.0 * u)

    def _clamp_rootq_yaw(attrs_src: dict[int, float], min_yaw_deg: float, max_yaw_deg: float) -> dict[int, float]:
        out = dict(attrs_src)
        rq = qnorm(np.array([out[10], out[11], out[12], out[13]], dtype=np.float64))
        if rq[3] < 0.0:
            rq = -rq
        fwd = qrot(rq, np.array([0.0, 0.0, 1.0], dtype=np.float64))
        cur_yaw = math.degrees(math.atan2(float(fwd[0]), float(fwd[2])))
        clamped_yaw = max(min_yaw_deg, min(max_yaw_deg, cur_yaw))
        if abs(clamped_yaw - cur_yaw) > 1e-5:
            q_delta = q_axis_angle(np.array([0.0, 1.0, 0.0], dtype=np.float64), math.radians(clamped_yaw - cur_yaw))
            rq = qnorm(qmul(q_delta, rq))
            out[10], out[11], out[12], out[13] = float(rq[0]), float(rq[1]), float(rq[2]), float(rq[3])
        return out

    def _blend_attrs(a0: dict[int, float], a1: dict[int, float], w: float) -> dict[int, float]:
        out: dict[int, float] = {}
        for k in set(a0.keys()) | set(a1.keys()):
            if k in (10, 11, 12, 13):
                continue
            out[k] = a0.get(k, 0.0) * (1.0 - w) + a1.get(k, 0.0) * w
        qa = qnorm(np.array([a0[10], a0[11], a0[12], a0[13]], dtype=np.float64))
        qb = qnorm(np.array([a1[10], a1[11], a1[12], a1[13]], dtype=np.float64))
        qm = qslerp(qa, qb, w)
        out[10], out[11], out[12], out[13] = float(qm[0]), float(qm[1]), float(qm[2]), float(qm[3])
        return out

    def _sample_tc1_attrs(f_cont: float) -> dict[int, float]:
        # Grounded, zero-spin straight forward thrust (Tien Thich gl_skill_single_098):
        #   f00..f06: smooth waist-level sword chamber from idle01 f00 -> clamped 098 f08
        #   f06..f18: straight +Z forward thrust [098 f08..f20] reaching fwdM >= 1.86m at contact f12
        #   f18..f27: smooth grounded return toward idle01 f00
        a_idle = ev_idle01.sample(0.0)
        if f_cont <= 6.0:
            w = _smoothstep01(f_cont / 6.0)
            a_coil = _clamp_rootq_yaw(ev_098.sample((5.0 + 0.5 * f_cont) / 24.0), -36.0, 6.0)
            a_coil[42 + 48] = a_coil.get(42 + 48, 0.0) - 0.18 * math.sin(math.pi * (f_cont / 6.0))
            return _blend_attrs(a_idle, a_coil, w)
        if f_cont <= 18.0:
            u = (f_cont - 6.0) / 12.0
            src_f = 8.0 + u * 12.0
            a_thr = _clamp_rootq_yaw(ev_098.sample(src_f / 24.0), -36.0, 6.0)
            if f_cont < 9.0:
                a_thr[42 + 48] = a_thr.get(42 + 48, 0.0) - 0.12 * (1.0 - (f_cont - 6.0) / 3.0)
            return a_thr
        w = _smoothstep01((f_cont - 18.0) / 9.0)
        src_f = min(24.0, 20.0 + (f_cont - 18.0) * 0.45)
        a_rec = _clamp_rootq_yaw(ev_098.sample(src_f / 24.0), -36.0, 4.0)
        return _blend_attrs(a_rec, a_idle, w)

    def _sample_tc2_attrs(f_cont: float) -> dict[int, float]:
        # Grounded, zero-spin Khieu Kiem upward sword-tip flick:
        #   f00..f04: low wrist dip from extended forward thrust (tip Y ~ 0.74m, fwdM ~ +1.76m)
        #   f04..f13: straight upward sword-tip flick through 020c f10 -> f11 (contact f10, apex f13 at Y >= 2.15m, fwdM > 0.68m)
        #   f13..f16: poised upward sword-tip follow-through hold in front (+Z > 0.65m)
        #   f16..f32: graceful front-right Taiji lowering arc [clamped 002 f71..f77] -> idle01 f00
        a_idle = ev_idle01.sample(0.0)
        a_start = _sample_tc1_attrs(16.0)
        a_dip = _clamp_rootq_yaw(ev_020c.sample(9.0 / 24.0), -40.0, -20.0)
        a_dip[42 + 48] = a_dip.get(42 + 48, 0.0) - 0.11
        a_dip[42 + 54] = a_dip.get(42 + 54, 0.0) + 0.10
        a_mid = _clamp_rootq_yaw(ev_020c.sample(10.0 / 24.0), -38.0, -18.0)
        a_apex = _clamp_rootq_yaw(ev_020c.sample(11.0 / 24.0), -36.0, -16.0)
        a_apex_hold = dict(a_apex)
        a_apex_hold[42 + 48] = a_apex.get(42 + 48, 0.0) + 0.04
        a_apex_hold[42 + 49] = a_apex.get(42 + 49, 0.0) + 0.06
        if f_cont <= 4.0:
            return _blend_attrs(a_start, a_dip, _smoothstep01(f_cont / 4.0))
        if f_cont <= 13.0:
            u = (f_cont - 4.0) / 9.0
            if u <= 0.62:
                return _blend_attrs(a_dip, a_mid, _smoothstep01(u / 0.62))
            return _blend_attrs(a_mid, a_apex, _smoothstep01((u - 0.62) / 0.38))
        if f_cont <= 16.0:
            return _blend_attrs(a_apex, a_apex_hold, _smoothstep01((f_cont - 13.0) / 3.0))
        if f_cont <= 25.0:
            w = _smoothstep01((f_cont - 16.0) / 9.0)
            a_guard = _clamp_rootq_yaw(ev_002.sample((71.0 + 6.0 * w) / 24.0), -38.0, -20.0)
            return _blend_attrs(a_apex_hold, a_guard, w)
        w = _smoothstep01((f_cont - 25.0) / 7.0)
        a_guard = _clamp_rootq_yaw(ev_002.sample(77.0 / 24.0), -38.0, -20.0)
        return _blend_attrs(a_guard, a_idle, w)

    def _eval_source_clip_pose(action_name: str, t_sec: float) -> tuple[float, dict[int, np.ndarray]]:
        if action_name == "combat_idle_sword":
            return solver.solve_pose(ev_idle01.sample(math.fmod(max(0.0, t_sec), ev_idle01.stop_time)))
        if action_name == "parry_sword":
            return solver.solve_pose(ev_block01.sample(t_sec))
        if action_name == "parry_execute_sword":
            if t_sec < 0.433333:
                return solver.solve_pose(ev_020a.sample(t_sec))
            if t_sec < 0.600000:
                return solver.solve_pose(ev_020b.sample(math.fmod(t_sec - 0.433333, max(1e-4, ev_020b.stop_time))))
            return solver.solve_pose(ev_020c.sample(t_sec - 0.600000))
        if action_name == "attack_vd_thai_cuc_1":
            return solver.solve_pose(_sample_tc1_attrs(t_sec * 24.0))
        if action_name == "attack_vd_thai_cuc_2":
            return solver.solve_pose(_sample_tc2_attrs(t_sec * 24.0))
        if action_name == "skill_vd_luu_van_dash":
            # Spliced single horizontal glide from 3D gl_skill_single_092 -> gl_skill_single_007:
            #   f00..f03 (0.000..0.125s): smooth 4-frame lead-in from idle01 f00 -> 007 f51
            #   f04..f11 (0.167..0.458s): single horizontal glide + passing slash [007 f51..f58]
            #   f12..f14 (0.500..0.583s): smooth 3-frame bridge from 007 f58 -> grounded recovery 007 f68
            #   f15..f29 (0.625..1.208s): grounded sword recovery [007 f68..f82]
            f_cont = t_sec * 24.0
            if f_cont < 4.0:
                u = f_cont / 4.0
                w = u * u * (3.0 - 2.0 * u)
                dy_a, qa = solver.solve_pose(ev_idle01.sample(0.0))
                dy_b, qb = solver.solve_pose(ev_007.sample(51.0 / 24.0))
                q_mix = {ci: qslerp(qa[ci], qb[ci], w) for ci in qa}
                return dy_a * (1.0 - w) + dy_b * w, q_mix
            if f_cont <= 11.0:
                return solver.solve_pose(ev_007.sample((51.0 + (f_cont - 4.0)) / 24.0))
            if f_cont < 15.0:
                u = (f_cont - 11.0) / 4.0
                w = u * u * (3.0 - 2.0 * u)
                dy_a, qa = solver.solve_pose(ev_007.sample(58.0 / 24.0))
                dy_b, qb = solver.solve_pose(ev_007.sample(68.0 / 24.0))
                q_mix = {ci: qslerp(qa[ci], qb[ci], w) for ci in qa}
                return dy_a * (1.0 - w) + dy_b * w, q_mix
            return solver.solve_pose(ev_007.sample(min(82.0, 68.0 + (f_cont - 15.0)) / 24.0))
        raise KeyError(f"Unknown Vo Dang clip action: {action_name}")

    def _min_foot_y(rot_map: dict[int, np.ndarray], pelv_trans: np.ndarray) -> float:
        w_pos, _ = cloth_sim._compute_fk(rot_map, pelv_trans)
        return float(min(w_pos[lf_idx][1], w_pos[rf_idx][1]))

    idle_pelv_trans0: np.ndarray | None = None
    idle_rot0: dict[int, np.ndarray] | None = None
    baked_clips: list[dict[str, Any]] = []

    for spec in CLIP_TIMING_TABLE:
        aname = str(spec["action"])
        if any(tok in aname.lower() for tok in FORBIDDEN_CLIP_TOKENS):
            raise ValueError(f"Forbidden clip name: {aname}")
        nf = int(spec["frames"])
        sfps = float(spec["fps"])
        is_loop = bool(spec["loop"])
        times = np.array([k / sfps for k in range(nf)], dtype=np.float32)

        # Pass 1: Sample Humanoid pose + compute per-clip floor shift (GROUND_TARGET_FOOT_Z = 0.155)
        raw_dys: list[float] = []
        base_rots: list[dict[int, np.ndarray]] = []
        foot_ys_raw: list[float] = []
        for k in range(nf):
            dy_k, qr_k = _eval_source_clip_pose(aname, float(times[k]))
            raw_dys.append(dy_k)
            base_rots.append(qr_k)
            foot_ys_raw.append(_min_foot_y(qr_k, np.array([0.0, 0.0, -dy_k], dtype=np.float64)))

        sfy = sorted(foot_ys_raw)
        p10_fy = sfy[max(0, int(len(sfy) * 0.10))]
        floor_shift = max(0.0, p10_fy - GROUND_TARGET_FOOT_Z)
        pelv_trans_frames: list[np.ndarray] = []
        for k in range(nf):
            dy_adj = min(GROUND_MAX_PELVIS_UP_M, raw_dys[k] - floor_shift)
            # Prevent boot soles from sinking below ground during deep lunges
            fy_after = foot_ys_raw[k] - raw_dys[k] + dy_adj
            if fy_after < GROUND_TARGET_FOOT_Z - 0.020:
                dy_adj = min(GROUND_MAX_PELVIS_UP_M, dy_adj + (GROUND_TARGET_FOOT_Z - 0.020 - fy_after))
            pelv_trans_frames.append(np.array([0.0, 0.0, -dy_adj], dtype=np.float64))

        # Pass 2: Simulate ClothChainSim at 4x substeps (96 Hz combat / 48 Hz idle)
        sub_per_frame = 4
        dt_sub = (1.0 / sfps) / sub_per_frame
        total_sub = (nf - 1) * sub_per_frame
        cloth_sim.sync_to_pose(base_rots[0], pelv_trans_frames[0])
        for s_warm in range(24):
            cloth_sim.step_and_apply(base_rots[0], pelv_trans_frames[0], 1.0 / 120.0, s_warm / 24.0)

        def _interp_sub(sub_i: int) -> tuple[dict[int, np.ndarray], np.ndarray]:
            fk = sub_i // sub_per_frame
            rem = (sub_i % sub_per_frame) / float(sub_per_frame)
            if fk >= nf - 1 or rem <= 1e-6:
                idx_use = min(nf - 1, fk)
                return base_rots[idx_use], pelv_trans_frames[idx_use]
            ra, rb = base_rots[fk], base_rots[fk + 1]
            rmix = {ci: qslerp(ra[ci], rb[ci], rem) for ci in ra}
            pmix = pelv_trans_frames[fk] * (1.0 - rem) + pelv_trans_frames[fk + 1] * rem
            return rmix, pmix

        if is_loop:
            for sub_i in range(total_sub + 1):
                r_s, p_s = _interp_sub(sub_i)
                cloth_sim.step_and_apply(r_s, p_s, dt_sub, sub_i / float(max(1, total_sub)))

        full_rots: list[dict[int, np.ndarray]] = []
        for sub_i in range(total_sub + 1):
            r_s, p_s = _interp_sub(sub_i)
            r_cloth = cloth_sim.step_and_apply(r_s, p_s, dt_sub, sub_i / float(max(1, total_sub))) if sub_i > 0 else cloth_sim.step_and_apply(r_s, p_s, 1e-5, 0.0)
            if sub_i % sub_per_frame == 0:
                full_rots.append(r_cloth)

        # Pass 3: Seamless loop closure on combat_idle_sword OR smoothstep recovery blend into combat_idle_sword f00
        if is_loop and nf >= 4:
            for b in (3, 2, 1):
                idx = nf - b
                w = 1.0 if b == 1 else (0.55 if b == 2 else 0.22)
                pelv_trans_frames[idx] = pelv_trans_frames[idx] * (1.0 - w) + pelv_trans_frames[0] * w
                for ci in list(full_rots[0].keys()):
                    full_rots[idx][ci] = qslerp(full_rots[idx][ci], full_rots[0][ci], w)
            idle_pelv_trans0 = pelv_trans_frames[0].copy()
            idle_rot0 = {ci: q.copy() for ci, q in full_rots[0].items()}
        elif "recoveryBlendStart" in spec and idle_pelv_trans0 is not None and idle_rot0 is not None:
            b_start = min(int(spec["recoveryBlendStart"]), nf - 2)
            span = max(1, (nf - 1) - b_start)
            anchor_pelv = pelv_trans_frames[b_start].copy()
            anchor_rots = {ci: q.copy() for ci, q in full_rots[b_start].items()}
            all_keys = sorted(set(anchor_rots.keys()) | set(idle_rot0.keys()))
            for k in range(b_start + 1, nf):
                u = (k - b_start) / float(span)
                w = 1.0 if k == nf - 1 else (u * u * (3.0 - 2.0 * u))
                for ci in all_keys:
                    qa = anchor_rots.get(ci, cloth_sim.rest_r[ci])
                    qb = idle_rot0.get(ci, cloth_sim.rest_r[ci])
                    full_rots[k][ci] = qslerp(qa, qb, w)
                p_lerp = anchor_pelv * (1.0 - w) + idle_pelv_trans0 * w
                if k < nf - 1:
                    fy = _min_foot_y(full_rots[k], p_lerp)
                    dy_up_cur = -float(p_lerp[2])
                    corr = (GROUND_TARGET_FOOT_Z - fy) * math.sin(math.pi * w)
                    dy_up_corr = min(GROUND_MAX_PELVIS_UP_M, dy_up_cur + corr)
                    p_lerp = np.array([0.0, 0.0, -dy_up_corr], dtype=np.float64)
                pelv_trans_frames[k] = p_lerp

        # Enforce hemisphere continuity on every quaternion channel across frames 0..nf-1
        all_rot_nodes = sorted(set().union(*(r.keys() for r in full_rots)))
        rot_tracks: dict[int, np.ndarray] = {}
        for ci in all_rot_nodes:
            bname = carrier_nodes[ci].get("name", "")
            bl = bname.lower()
            if any(s in bl for s in ("cloth_coat_", "cloth_scarf_", "cloth_rope_", "cloth_hair_")):
                continue
            seq = np.zeros((nf, 4), dtype=np.float32)
            rest_q = cloth_sim.rest_r[ci]
            max_dev = 0.0
            q_first = full_rots[0].get(ci, rest_q)
            max_span_dev = 0.0
            prev = q_first
            for k in range(nf):
                qk = qnorm(full_rots[k].get(ci, rest_q))
                if k > 0 and float(np.dot(prev, qk)) < 0.0:
                    qk = -qk
                prev = qk
                seq[k] = qk.astype(np.float32)
                max_dev = max(max_dev, qangle_deg(qk, rest_q))
                max_span_dev = max(max_span_dev, qangle_deg(qk, q_first))
            if "finger" in bl and max_span_dev < 3.0 and max_dev < 3.0:
                continue
            if max_dev > 0.35 or (idle_rot0 is not None and ci in idle_rot0 and qangle_deg(idle_rot0[ci], rest_q) > 0.35):
                rot_tracks[ci] = seq

        pelv_arr = np.asarray(pelv_trans_frames, dtype=np.float32)
        max_idle_diff = 0.0
        if idle_rot0 is not None:
            for ci, q_idle in idle_rot0.items():
                if ci in rot_tracks:
                    max_idle_diff = max(max_idle_diff, qangle_deg(rot_tracks[ci][-1].astype(np.float64), q_idle))
        min_fy_final = min(_min_foot_y(full_rots[k], pelv_trans_frames[k]) for k in range(nf))
        print(
            f"  [CLIP] {aname:24s}: {nf:2d}f @ {int(sfps):2d}fps ({times[-1]:.3f}s), "
            f"rotCh={len(rot_tracks):2d}, pelvZ=[{pelv_arr[:,2].min():+.4f},{pelv_arr[:,2].max():+.4f}], "
            f"minFootY={min_fy_final:.3f}m, endDiffVsIdle={max_idle_diff:.4f}deg"
        )
        if max_idle_diff > 0.05:
            raise RuntimeError(f"Clip '{aname}' end frame exceeds maxRotDiff <= 0.05 deg vs combat_idle_sword: {max_idle_diff:.4f}")
        if float(pelv_arr[:, 2].min()) < -0.02:
            raise RuntimeError(f"Clip '{aname}' violates pelvisMinZ >= -0.02: {pelv_arr[:,2].min():+.4f}")

        baked_clips.append({"name": aname, "times": times, "pelv_idx": pelv_idx, "pelv_trans": pelv_arr, "rot_tracks": rot_tracks})

    # Pack donor dummy mesh + skin + 6 animations into compact binary GLB
    new_bin = bytearray()
    new_bvs: list[dict[str, Any]] = []
    dedup_bv: dict[bytes, int] = {}
    new_accs: list[dict[str, Any]] = []
    dedup_time_acc: dict[tuple[int, int], int] = {}

    def _add_bv(data: bytes) -> int:
        if data in dedup_bv:
            return dedup_bv[data]
        while len(new_bin) % 4 != 0:
            new_bin.append(0)
        off = len(new_bin)
        new_bin.extend(data)
        idx = len(new_bvs)
        new_bvs.append({"buffer": 0, "byteOffset": off, "byteLength": len(data)})
        dedup_bv[data] = idx
        return idx

    def _copy_donor_acc(old_ai: int) -> int:
        acc = dict(donor_gltf["accessors"][old_ai])
        bv = donor_gltf["bufferViews"][acc["bufferView"]]
        comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[acc["type"]]
        csize = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[acc["componentType"]]
        off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        raw_slice = donor_bin[off : off + int(acc["count"]) * comps * csize]
        acc["bufferView"] = _add_bv(raw_slice)
        acc.pop("byteOffset", None)
        new_accs.append(acc)
        return len(new_accs) - 1

    meshes_copy = json.loads(json.dumps(donor_gltf["meshes"]))
    for m in meshes_copy:
        for prim in m.get("primitives", []):
            prim.pop("material", None)
            if "indices" in prim:
                prim["indices"] = _copy_donor_acc(prim["indices"])
            for k in list(prim.get("attributes", {}).keys()):
                prim["attributes"][k] = _copy_donor_acc(prim["attributes"][k])

    skins_copy = json.loads(json.dumps(donor_gltf["skins"]))
    for sk_obj in skins_copy:
        if "inverseBindMatrices" in sk_obj:
            sk_obj["inverseBindMatrices"] = _copy_donor_acc(sk_obj["inverseBindMatrices"])

    anim_objs: list[dict[str, Any]] = []
    for cl in baked_clips:
        ts = cl["times"]
        t_bv = _add_bv(ts.tobytes())
        t_key = (t_bv, int(len(ts)))
        if t_key in dedup_time_acc:
            t_acc = dedup_time_acc[t_key]
        else:
            t_acc = len(new_accs)
            new_accs.append(
                {
                    "bufferView": t_bv,
                    "componentType": 5126,
                    "count": int(len(ts)),
                    "type": "SCALAR",
                    "min": [float(ts[0])],
                    "max": [float(ts[-1])],
                }
            )
            dedup_time_acc[t_key] = t_acc

        samplers: list[dict[str, Any]] = []
        channels: list[dict[str, Any]] = []

        # 1. Bip001 Pelvis relative vertical translation (0 XZ drift)
        pt = cl["pelv_trans"]
        pt_acc = len(new_accs)
        new_accs.append(
            {
                "bufferView": _add_bv(pt.tobytes()),
                "componentType": 5126,
                "count": int(len(pt)),
                "type": "VEC3",
                "min": [float(x) for x in pt.min(axis=0)],
                "max": [float(x) for x in pt.max(axis=0)],
            }
        )
        samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": pt_acc})
        channels.append({"sampler": len(samplers) - 1, "target": {"node": int(cl["pelv_idx"]), "path": "translation"}})

        # 2. Rotation-only child & pelvis bone tracks
        for ci, r_arr in cl["rot_tracks"].items():
            r_acc = len(new_accs)
            new_accs.append({"bufferView": _add_bv(r_arr.tobytes()), "componentType": 5126, "count": int(len(r_arr)), "type": "VEC4"})
            samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": r_acc})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": int(ci), "path": "rotation"}})

        anim_objs.append({"name": cl["name"], "channels": channels, "samplers": samplers})

    out_gltf = {
        "asset": {"version": "2.0", "generator": "pack_vo_dang_thai_cuc_assets.py"},
        "scene": 0,
        "scenes": donor_gltf["scenes"],
        "nodes": carrier_nodes,
        "meshes": meshes_copy,
        "skins": skins_copy,
        "animations": anim_objs,
        "accessors": new_accs,
        "bufferViews": new_bvs,
        "buffers": [{"byteLength": len(new_bin)}],
    }

    total_bytes = write_glb_parts(out_glb, out_gltf, new_bin)
    if total_bytes > MAX_ANIM_PACK_BYTES:
        raise RuntimeError(f"hero_anim_vo_dang_kiem.glb oversized: {total_bytes} > {MAX_ANIM_PACK_BYTES}")
    print(f"  [OK] Wrote {out_glb} ({total_bytes / 1024.0:.1f} KB <= {MAX_ANIM_PACK_BYTES / 1024:.0f} KB)")
    return {"bytes": total_bytes, "kb": round(total_bytes / 1024.0, 1), "clipCount": len(baked_clips)}


# ============================================================================
# STAGE 3: 240-FPS BLADE-TIP TRAJECTORY ANALYZER ON FINAL PACKED GLBS
# ============================================================================

def build_240fps_trajectory_json(weapon_glb: Path, anim_pack_glb: Path, out_json: Path) -> dict[str, Any]:
    print("\n[STAGE 3] Sampling 240-FPS ha_Hand_R + wp2001a_sword.glb trajectories on vo_mon_nam_ba026.glb...")
    ba_gltf, _ = load_glb_parts(BA026_GLB_PATH)
    wp_gltf, wp_bin = load_glb_parts(weapon_glb)
    an_gltf, an_bin = load_glb_parts(anim_pack_glb)

    # Read exact guard & tip from packed wp2001a_sword.glb vertices
    wp_acc = wp_gltf["accessors"][wp_gltf["meshes"][0]["primitives"][0]["attributes"]["POSITION"]]
    wp_bv = wp_gltf["bufferViews"][wp_acc["bufferView"]]
    wp_pos = np.frombuffer(
        wp_bin, dtype=np.float32, count=int(wp_acc["count"]) * 3, offset=wp_bv.get("byteOffset", 0) + wp_acc.get("byteOffset", 0),
    ).reshape((-1, 3))
    tip_vi = int(np.argmin(wp_pos[:, 1]))
    wp_tip_local = wp_pos[tip_vi].astype(np.float64)
    # Guard is ~8cm forward along blade axis from grip (0,0,0) -> y ~= -0.0794
    guard_mask = (wp_pos[:, 1] <= -0.065) & (wp_pos[:, 1] >= -0.095)
    wp_guard_local = wp_pos[guard_mask].mean(axis=0).astype(np.float64) if np.any(guard_mask) else np.array([-0.0899, -0.0794, -0.0015])

    ba_nodes = ba_gltf["nodes"]
    ba_parent = {ch: i for i, nd in enumerate(ba_nodes) for ch in nd.get("children", [])}
    ba_by_name = {nd.get("name", ""): i for i, nd in enumerate(ba_nodes)}
    har_idx = ba_by_name["ha_Hand_R"]
    pelv_idx = ba_by_name["Bip001 Pelvis"]
    rhand_idx = ba_by_name["Bip001 R Hand"]

    # Precompute ancestor chain from scene root down to ha_Hand_R!
    chain_to_har: list[int] = []
    cur: int | None = har_idx
    while cur is not None:
        chain_to_har.append(cur)
        cur = ba_parent.get(cur)
    chain_to_har.reverse()

    rest_t = {i: np.array(ba_nodes[i].get("translation", [0.0, 0.0, 0.0]), dtype=np.float64) for i in chain_to_har}
    rest_r = {i: qnorm(np.array(ba_nodes[i].get("rotation", [0.0, 0.0, 0.0, 1.0]), dtype=np.float64)) for i in chain_to_har}
    rest_s = {i: np.array(ba_nodes[i].get("scale", [1.0, 1.0, 1.0]), dtype=np.float64) for i in chain_to_har}

    def _read_anim_acc(acc_i: int) -> np.ndarray:
        acc = an_gltf["accessors"][acc_i]
        bv = an_gltf["bufferViews"][acc["bufferView"]]
        comps = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[acc["type"]]
        arr = np.frombuffer(
            an_bin, dtype=np.float32, count=int(acc["count"]) * comps, offset=bv.get("byteOffset", 0) + acc.get("byteOffset", 0),
        )
        return arr.reshape((-1, comps)) if comps > 1 else arr

    an_node_names = [nd.get("name", "") for nd in an_gltf["nodes"]]

    def _sample_clip_240(anim_obj: dict[str, Any]) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        ts_ref: np.ndarray | None = None
        pelv_t_seq: np.ndarray | None = None
        rot_seqs: dict[int, tuple[np.ndarray, np.ndarray]] = {}
        for ch in anim_obj["channels"]:
            bname = an_node_names[ch["target"]["node"]]
            if bname not in ba_by_name:
                continue
            bi = ba_by_name[bname]
            if bi not in rest_t:
                continue
            sp = anim_obj["samplers"][ch["sampler"]]
            ts = _read_anim_acc(sp["input"]).astype(np.float64)
            out = _read_anim_acc(sp["output"]).astype(np.float64)
            if ts_ref is None or ts[-1] > ts_ref[-1]:
                ts_ref = ts
            if ch["target"]["path"] == "translation" and bi == pelv_idx:
                pelv_t_seq = out
            elif ch["target"]["path"] == "rotation":
                rot_seqs[bi] = (ts, out)

        assert ts_ref is not None
        dur = float(ts_ref[-1])
        n240 = int(round(dur * SAMPLE_240_FPS)) + 1
        t240 = np.linspace(0.0, dur, n240)
        guard_3js = np.zeros((n240, 3), dtype=np.float64)
        tip_3js = np.zeros((n240, 3), dtype=np.float64)
        rhand_3js = np.zeros((n240, 3), dtype=np.float64)
        pelv_q_3js = np.zeros((n240, 4), dtype=np.float64)

        for k, t in enumerate(t240):
            w_p = np.zeros(3, dtype=np.float64)
            w_q = np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)
            w_s = np.ones(3, dtype=np.float64)
            for bi in chain_to_har:
                if bi == pelv_idx and pelv_t_seq is not None:
                    i0 = min(len(ts_ref) - 2, max(0, int(np.searchsorted(ts_ref, t, side="right") - 1)))
                    dt_s = max(1e-8, float(ts_ref[i0 + 1] - ts_ref[i0]))
                    u = min(1.0, max(0.0, float((t - ts_ref[i0]) / dt_s)))
                    lt = pelv_t_seq[i0] * (1.0 - u) + pelv_t_seq[i0 + 1] * u
                else:
                    lt = rest_t[bi]
                if bi in rot_seqs:
                    rts, rqs = rot_seqs[bi]
                    i0 = min(len(rts) - 2, max(0, int(np.searchsorted(rts, t, side="right") - 1)))
                    dt_s = max(1e-8, float(rts[i0 + 1] - rts[i0]))
                    u = min(1.0, max(0.0, float((t - rts[i0]) / dt_s)))
                    lr = qslerp(rqs[i0], rqs[i0 + 1], u)
                else:
                    lr = rest_r[bi]
                w_p = w_p + qrot(w_q, w_s * lt)
                w_q = qmul(w_q, lr)
                w_s = w_s * rest_s[bi]
                if bi == pelv_idx:
                    pelv_q_3js[k] = w_q
                if bi == rhand_idx:
                    rhand_3js[k] = w_p
            guard_3js[k] = w_p + qrot(w_q, w_s * wp_guard_local)
            tip_3js[k] = w_p + qrot(w_q, w_s * wp_tip_local)
        return t240, rhand_3js, guard_3js, tip_3js, pelv_q_3js

    def _to_hero_local(p_3js: np.ndarray) -> list[float]:
        # Hero-local convention: [rightM = -threeX, yM = threeY, fwdM = threeZ]
        return [round(float(-p_3js[0]), 4), round(float(p_3js[1]), 4), round(float(p_3js[2]), 4)]

    def _fit_slash_arc(
        t240: np.ndarray, rhand_3js: np.ndarray, tip_3js: np.ndarray, f_start: float, f_peak: float, f_end: float, contact_f: int,
    ) -> dict[str, Any]:
        i0 = max(0, min(len(t240) - 1, int(round(f_start * 10.0))))
        ip = max(0, min(len(t240) - 1, int(round(f_peak * 10.0))))
        i1 = max(0, min(len(t240) - 1, int(round(f_end * 10.0))))
        center_3js = rhand_3js[i0 : i1 + 1].mean(axis=0)
        rel_s = tip_3js[i0] - center_3js
        rel_p = tip_3js[ip] - center_3js
        rel_e = tip_3js[i1] - center_3js

        # Plane normal oriented with +Y hemisphere for 'YXZ' [pitchX, 0, rollZ] matching applySaberMeshPose
        n_vec = np.cross(rel_s, rel_e)
        if np.linalg.norm(n_vec) < 1e-4:
            n_vec = np.cross(rel_s, rel_p)
        if np.linalg.norm(n_vec) < 1e-4:
            n_vec = np.array([0.0, 1.0, 0.0], dtype=np.float64)
        else:
            n_vec = n_vec / np.linalg.norm(n_vec)
        if n_vec[1] < 0.0:
            n_vec = -n_vec

        rx = math.atan2(float(n_vec[2]), max(1e-6, float(n_vec[1])))
        rz = math.atan2(-float(n_vec[0]), max(1e-6, math.hypot(float(n_vec[1]), float(n_vec[2]))))
        cx, sx = math.cos(rx), math.sin(rx)
        cz, sz = math.cos(rz), math.sin(rz)
        # R_YXZ(rx, 0, rz) = R_X(rx) @ R_Z(rz)
        r_tilt = np.array([[cz, -sz, 0.0], [cx * sz, cx * cz, -sx], [sx * sz, sx * cz, cx]], dtype=np.float64)
        r_tilt_inv = r_tilt.T

        vs_loc = r_tilt_inv @ rel_s
        vp_loc = r_tilt_inv @ rel_p
        ve_loc = r_tilt_inv @ rel_e
        yaw_s = math.atan2(float(vs_loc[0]), float(vs_loc[2]))
        yaw_p = math.atan2(float(vp_loc[0]), float(vp_loc[2]))
        yaw_e = math.atan2(float(ve_loc[0]), float(ve_loc[2]))
        # Unwrap yaw_e continuously through yaw_p relative to yaw_s
        while yaw_p - yaw_s > math.pi:
            yaw_p -= 2.0 * math.pi
        while yaw_p - yaw_s < -math.pi:
            yaw_p += 2.0 * math.pi
        while yaw_e - yaw_p > math.pi:
            yaw_e -= 2.0 * math.pi
        while yaw_e - yaw_p < -math.pi:
            yaw_e += 2.0 * math.pi

        yaw_s_clamped = max(-1.05, min(1.05, yaw_s))
        yaw_e_clamped = max(-1.05, min(1.05, yaw_e))
        radii = np.linalg.norm(tip_3js[i0 : i1 + 1] - center_3js, axis=1)
        sweep_dir = "R -> L" if yaw_e > yaw_s + 0.12 else ("L -> R" if yaw_e < yaw_s - 0.12 else "Thrust / Vertical")
        return {
            "cutFrames24Fps": {"start": round(f_start, 2), "peak": round(f_peak, 2), "end": round(f_end, 2)},
            "cutTimeSec": {"start": round(f_start / 24.0, 4), "peak": round(f_peak / 24.0, 4), "end": round(f_end / 24.0, 4)},
            "contactFrame": contact_f,
            "contactSec": round(contact_f / 24.0, 4),
            "sweepDirection": sweep_dir,
            "localOffset": _to_hero_local(center_3js),
            "tipStartLocal": _to_hero_local(tip_3js[i0]),
            "tipPeakLocal": _to_hero_local(tip_3js[ip]),
            "tipEndLocal": _to_hero_local(tip_3js[i1]),
            "tipR": round(float(radii.mean()), 4),
            "eulerOrder": "YXZ",
            "tiltDeg": [round(math.degrees(rx), 2), 0.0, round(math.degrees(rz), 2)],
            "startYawRad": round(yaw_s_clamped, 4),
            "endYawRad": round(yaw_e_clamped, 4),
            "startYawDeg": round(math.degrees(yaw_s_clamped), 1),
            "endYawDeg": round(math.degrees(yaw_e_clamped), 1),
            "rawStartYawRad": round(yaw_s, 4),
            "rawEndYawRad": round(yaw_e, 4),
        }

    # Exact cut windows identified from 240-FPS blade speed & forward reach
    cut_windows: dict[str, tuple[float, float, float, int]] = {
        "combat_idle_sword": (0.0, 24.0, 48.0, 0),
        "parry_sword": (1.5, 4.0, 12.0, 4),
        "parry_execute_sword": (10.2, 14.0, 18.0, 14),
        "attack_vd_thai_cuc_1": (7.0, 12.0, 16.0, 12),
        "attack_vd_thai_cuc_2": (4.0, 10.0, 13.0, 10),
        "skill_vd_luu_van_dash": (4.0, 9.2, 11.0, 9),
    }

    clips_report: dict[str, Any] = {}
    dense_tc1_24fps: list[dict[str, Any]] = []
    dense_tc2_24fps: list[dict[str, Any]] = []
    dense_tc2_240fps: list[dict[str, Any]] = []

    idle_anim = next(a for a in an_gltf["animations"] if a["name"] == "combat_idle_sword")
    _, _, _, _, idle_pelv_q_240 = _sample_clip_240(idle_anim)
    idle_pelv_q0 = idle_pelv_q_240[0]

    for anim_obj in an_gltf["animations"]:
        cname = anim_obj["name"]
        t240, rhand_3js, guard_3js, tip_3js, pelv_q_3js = _sample_clip_240(anim_obj)
        dt = 1.0 / SAMPLE_240_FPS
        tip_speed = np.linalg.norm(np.gradient(tip_3js, dt, axis=0), axis=1)
        peak_speed_idx = int(np.argmax(tip_speed))
        max_pelv_vs_idle_deg = max(qangle_deg(pq, idle_pelv_q0) for pq in pelv_q_3js)

        f_s, f_p, f_e, cf = cut_windows[cname]
        arc_data = _fit_slash_arc(t240, rhand_3js, tip_3js, f_s, f_p, f_e, cf)
        arc_data["durationSec"] = round(float(t240[-1]), 4)
        arc_data["samples240Fps"] = int(len(t240))
        arc_data["maxTipSpeedMps"] = round(float(tip_speed[peak_speed_idx]), 2)
        arc_data["maxTipSpeedFrame24Fps"] = round(peak_speed_idx / 10.0, 2)
        arc_data["maxPelvisAngleVsIdleDeg"] = round(float(max_pelv_vs_idle_deg), 2)
        clips_report[cname] = arc_data

        if cname == "attack_vd_thai_cuc_1":
            for f24 in range(28):
                idx240 = min(len(t240) - 1, f24 * 10)
                dense_tc1_24fps.append(
                    {
                        "frame24": f24,
                        "timeSec": round(float(t240[idx240]), 4),
                        "tipLocal": _to_hero_local(tip_3js[idx240]),
                        "guardLocal": _to_hero_local(guard_3js[idx240]),
                        "pelvisVsIdleDeg": round(float(qangle_deg(pelv_q_3js[idx240], idle_pelv_q0)), 2),
                    }
                )
            if max_pelv_vs_idle_deg >= 75.0:
                raise RuntimeError(f"attack_vd_thai_cuc_1 pelvis excursion too high ({max_pelv_vs_idle_deg:.2f} >= 75 deg)")
            contact_fwd_m = _to_hero_local(tip_3js[12 * 10])[2]
            if contact_fwd_m < 1.55:
                raise RuntimeError(f"attack_vd_thai_cuc_1 contact fwdM too short ({contact_fwd_m:.3f} < 1.55m)")

        if cname == "attack_vd_thai_cuc_2":
            for f24 in range(33):
                idx240 = min(len(t240) - 1, f24 * 10)
                dense_tc2_24fps.append(
                    {
                        "frame24": f24,
                        "timeSec": round(float(t240[idx240]), 4),
                        "tipLocal": _to_hero_local(tip_3js[idx240]),
                        "guardLocal": _to_hero_local(guard_3js[idx240]),
                        "tipSpeedMps": round(float(tip_speed[idx240]), 2),
                        "pelvisVsIdleDeg": round(float(qangle_deg(pelv_q_3js[idx240], idle_pelv_q0)), 2),
                    }
                )
            for idx240 in range(3 * 10, min(len(t240), 17 * 10 + 1)):
                dense_tc2_240fps.append(
                    {
                        "frame24": round(idx240 / 10.0, 1),
                        "timeSec": round(float(t240[idx240]), 5),
                        "tipLocal": _to_hero_local(tip_3js[idx240]),
                        "guardLocal": _to_hero_local(guard_3js[idx240]),
                    }
                )
            if max_pelv_vs_idle_deg >= 75.0:
                raise RuntimeError(f"attack_vd_thai_cuc_2 pelvis excursion too high ({max_pelv_vs_idle_deg:.2f} >= 75 deg)")

    dip_entry = min(dense_tc2_240fps, key=lambda x: x["tipLocal"][1])
    apex_entry = max(dense_tc2_240fps, key=lambda x: x["tipLocal"][1])
    if apex_entry["tipLocal"][1] < 1.95 or apex_entry["tipLocal"][2] < 0.60:
        raise RuntimeError(f"attack_vd_thai_cuc_2 upward flick apex invalid: {apex_entry}")

    payload = {
        "schema": "1.0.0-ws3d-blade-240fps",
        "kitId": "wudang_thai_cuc_vo_chieu",
        "weaponGlb": "public/assets/ws3d/weapons/wp2001a_sword.glb",
        "animPackGlb": "public/assets/ws3d/actors/anims/hero_anim_vo_dang_kiem.glb",
        "coordinateSystem": {
            "heroLocalOffset": "[rightM, yM, fwdM] where rightM = -threeX, +Y = up, +Z = forward toward target",
            "yawConvention": "atan2(threeX, threeZ): 0 = +Z forward, -90 deg = Hero right, +90 deg = Hero left (clamped to [-1.05, +1.05] rad front hemisphere)",
            "eulerOrder": "YXZ matching applySaberMeshPose in ws3dVfxShaolinSaberRecipes.ts",
        },
        "weaponSocketHaHandR": {
            "guardLocalGltf": [round(float(x), 4) for x in wp_guard_local],
            "tipLocalGltf": [round(float(x), 4) for x in wp_tip_local],
            "bladeLengthM": round(float(np.linalg.norm(wp_tip_local - wp_guard_local)), 4),
        },
        "clips": clips_report,
        "attackVdThaiCuc1ForwardThrustCurve": {
            "keyframes24Fps_f00_to_f27": dense_tc1_24fps,
        },
        "attackVdThaiCuc2RisingTipCurve": {
            "note": (
                "Grounded zero-spin Khieu Kiem upward sword-tip flick: dips wrist in front at "
                f"f{dip_entry['frame24']} (tipLocal={dip_entry['tipLocal']}), then sweeps straight upward "
                f"through contact f10 to overhead sword-tip apex at f{apex_entry['frame24']} "
                f"(tipLocal={apex_entry['tipLocal']}) with 0 body spin."
            ),
            "lowDip240Fps": dip_entry,
            "overheadApex240Fps": apex_entry,
            "keyframes24Fps_f00_to_f32": dense_tc2_24fps,
            "dense240Fps_f03_to_f17": dense_tc2_240fps,
        },
    }
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"  [OK] Wrote {out_json} ({out_json.stat().st_size / 1024.0:.1f} KB)")
    for k, v in clips_report.items():
        print(
            f"       - {k:24s}: cut={v['cutFrames24Fps']} {v['sweepDirection']:17s} "
            f"pelvMax={v['maxPelvisAngleVsIdleDeg']:5.1f}deg tipS={v['tipStartLocal']} -> tipP={v['tipPeakLocal']} -> tipE={v['tipEndLocal']}"
        )
    return payload


# ============================================================================
# STAGE 4: LIVE THREE.JS + PLAYWRIGHT 16-PANEL RIG PROOF RENDERER (BA026 + DD001)
# ============================================================================

PROOF_HTML_TEMPLATE = """<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>html, body { margin: 0; padding: 0; background: #101622; overflow: hidden; }</style>
  <script type="importmap">
  {
    "imports": {
      "three": "/node_modules/three/build/three.module.js",
      "three/addons/": "/node_modules/three/examples/jsm/"
    }
  }
  </script>
</head>
<body>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const W = 380, H = 310;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const loader = new GLTFLoader();
const loadGlb = (url) => new Promise((res, rej) => loader.load(url, res, undefined, rej));

const [baGltf, ddGltf, wpGltf, animGltf] = await Promise.all([
  loadGlb('/public/assets/ws3d/actors/vo_mon_nam_ba026.glb'),
  loadGlb('/public/assets/ws3d/actors/vo_mon_nu_dd001.glb'),
  loadGlb('/public/assets/ws3d/weapons/wp2001a_sword.glb'),
  loadGlb('/public/assets/ws3d/actors/anims/hero_anim_vo_dang_kiem.glb'),
]);

const clipMap = new Map();
for (const c of animGltf.animations) clipMap.set(c.name, c);

function hideDefaultWeapon(root) {
  root.traverse((n) => {
    const nl = (n.name || '').toLowerCase();
    if (nl.includes('hero_weapon_sword')) n.visible = false;
    if (n.isMesh) {
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      for (const m of mats) {
        if (m && /hkh_truong_kiem|wp2001/i.test(m.name || '')) n.visible = false;
      }
    }
  });
}

window.__RENDER_PANEL__ = (actorCode, clipName, timeSec, camPos, camTarget) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x121926);

  const amb = new THREE.HemisphereLight(0xdceaff, 0x263244, 1.45);
  scene.add(amb);
  const dir = new THREE.DirectionalLight(0xfff4dc, 2.25);
  dir.position.set(2.8, 4.6, 3.4);
  scene.add(dir);
  const rim = new THREE.DirectionalLight(0x7ec4ff, 1.15);
  rim.position.set(-2.8, 2.8, -2.6);
  scene.add(rim);

  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(2.4, 2.4, 0.04, 48),
    new THREE.MeshStandardMaterial({ color: 0x1c2536, roughness: 0.88 })
  );
  floor.position.set(0, -0.02, 0);
  scene.add(floor);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.53, 0.57, 48),
    new THREE.MeshBasicMaterial({ color: 0xf0c44b, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.y = 0.004;
  scene.add(ring);

  // Forward +Z indicator arrow on ground
  const fwdTick = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.01, 0.45),
    new THREE.MeshBasicMaterial({ color: 0x4ce0b3 })
  );
  fwdTick.position.set(0, 0.006, 0.78);
  scene.add(fwdTick);

  const srcGltf = actorCode === 'dd001' ? ddGltf : baGltf;
  const actor = SkeletonUtils.clone(srcGltf.scene);
  hideDefaultWeapon(actor);

  let handR = null;
  actor.traverse((n) => { if (n.name === 'ha_Hand_R') handR = n; });
  if (!handR) throw new Error('Missing ha_Hand_R on ' + actorCode);

  const sword = SkeletonUtils.clone(wpGltf.scene);
  sword.position.set(0, 0, 0);
  sword.quaternion.identity();
  sword.scale.set(1, 1, 1);
  handR.add(sword);
  scene.add(actor);

  const clip = clipMap.get(clipName);
  if (!clip) throw new Error('Missing clip ' + clipName);
  const mixer = new THREE.AnimationMixer(actor);
  const act = mixer.clipAction(clip);
  act.setLoop(THREE.LoopOnce, 1);
  act.clampWhenFinished = true;
  act.play();
  mixer.setTime(timeSec);
  actor.updateMatrixWorld(true);

  const cam = new THREE.PerspectiveCamera(40, W / H, 0.05, 50);
  cam.position.set(camPos[0], camPos[1], camPos[2]);
  cam.lookAt(camTarget[0], camTarget[1], camTarget[2]);
  renderer.render(scene, cam);
  return renderer.domElement.toDataURL('image/png');
};
window.__READY__ = true;
</script>
</body>
</html>
"""


def _load_pil_font(sz: int) -> Any:
    for fp in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ):
        if Path(fp).is_file():
            return ImageFont.truetype(fp, size=sz)
    return ImageFont.load_default()


def render_threejs_rig_proof(pack_out_dir: Path, proof_out: Path) -> None:
    print("\n[STAGE 4] Rendering 16-panel Three.js + Playwright proof sheet (ba026 + dd001 x all 6 clips)...")
    html_path = pack_out_dir / "_three_rig_proof.html"
    html_path.write_text(PROOF_HTML_TEMPLATE, encoding="utf-8")

    # Serve REPO_ROOT (/public/... + /node_modules/...) plus /proof.html in memory
    class _QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, directory=str(REPO_ROOT), **kwargs)

        def do_GET(self) -> None:
            if self.path.split("?")[0] == "/__rig_proof__.html":
                body = html_path.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            super().do_GET()

        def log_message(self, _fmt: str, *_args: Any) -> None:
            pass

    httpd = socketserver.TCPServer(("127.0.0.1", 0), _QuietHandler)
    port = httpd.server_address[1]
    srv_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    srv_thread.start()

    # Camera presets in Three.js world (+Z forward, +Y up, -X Hero right, +X Hero left)
    cam_fr = [-1.85, 1.52, 2.45]
    cam_fl = [1.85, 1.52, 2.45]
    cam_wide = [-2.15, 1.72, 2.75]
    tgt_mid = [0.0, 0.92, 0.20]
    tgt_high = [0.0, 1.15, 0.15]

    panels_spec = [
        # Rows 1-2: Male vo_mon_nam_ba026.glb across all 6 clips (including straight +Z thrust & upward sword-tip flick)
        ("ba026", "combat_idle_sword", 0.0, cam_fr, tgt_mid, "1. ba026 | combat_idle_sword f00"),
        ("ba026", "parry_sword", 8.0 / 24.0, cam_fr, tgt_mid, "2. ba026 | parry_sword f08 [Q]"),
        ("ba026", "parry_execute_sword", 14.0 / 24.0, cam_fr, tgt_mid, "3. ba026 | parry_execute_sword f14"),
        ("ba026", "attack_vd_thai_cuc_1", 12.0 / 24.0, cam_fl, tgt_mid, "4. ba026 | thai_cuc_1 f12 (Thrust Peak)"),
        ("ba026", "attack_vd_thai_cuc_2", 4.0 / 24.0, cam_fl, tgt_mid, "5. ba026 | thai_cuc_2 f04 (Low Wrist Dip)"),
        ("ba026", "attack_vd_thai_cuc_2", 10.0 / 24.0, cam_fl, tgt_high, "6. ba026 | thai_cuc_2 f10 (Rising Contact)"),
        ("ba026", "attack_vd_thai_cuc_2", 13.0 / 24.0, cam_wide, tgt_high, "7. ba026 | thai_cuc_2 f13 (Upward Tip Apex)"),
        ("ba026", "skill_vd_luu_van_dash", 7.0 / 24.0, cam_fr, tgt_mid, "8. ba026 | luu_van_dash f07 (Glide)"),
        # Rows 3-4: Female vo_mon_nu_dd001.glb across all 6 clips (proving 100% shared bone-only parity)
        ("dd001", "combat_idle_sword", 0.0, cam_fr, tgt_mid, "9. dd001 | combat_idle_sword f00"),
        ("dd001", "parry_sword", 8.0 / 24.0, cam_fr, tgt_mid, "10. dd001 | parry_sword f08 [Q]"),
        ("dd001", "parry_execute_sword", 14.0 / 24.0, cam_fr, tgt_mid, "11. dd001 | parry_execute_sword f14"),
        ("dd001", "attack_vd_thai_cuc_1", 12.0 / 24.0, cam_fl, tgt_mid, "12. dd001 | thai_cuc_1 f12 (Thrust Peak)"),
        ("dd001", "attack_vd_thai_cuc_2", 10.0 / 24.0, cam_fl, tgt_high, "13. dd001 | thai_cuc_2 f10 (Rising Contact)"),
        ("dd001", "attack_vd_thai_cuc_2", 13.0 / 24.0, cam_wide, tgt_high, "14. dd001 | thai_cuc_2 f13 (Upward Tip Apex)"),
        ("dd001", "skill_vd_luu_van_dash", 7.0 / 24.0, cam_fr, tgt_mid, "15. dd001 | luu_van_dash f07 (Glide)"),
        ("dd001", "skill_vd_luu_van_dash", 10.0 / 24.0, cam_fl, tgt_mid, "16. dd001 | luu_van_dash f10 (Slash)"),
    ]

    pw_js = pack_out_dir / "_run_playwright_proof.mjs"
    pw_out_json = pack_out_dir / "_panels_b64.json"
    pkg_json = str(REPO_ROOT / "package.json")
    pw_js.write_text(
        f"""import fs from 'node:fs';
import {{ createRequire }} from 'node:module';
const require = createRequire({json.dumps(pkg_json)});
const {{ chromium }} = require('playwright');
const specs = {json.dumps(panels_spec)};
const browser = await chromium.launch({{
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
}});
try {{
  const page = await browser.newPage({{ viewport: {{ width: 420, height: 350 }} }});
  page.on('pageerror', (e) => console.error('PAGE_ERR', e));
  await page.goto('http://127.0.0.1:{port}/__rig_proof__.html', {{ waitUntil: 'networkidle' }});
  await page.waitForFunction(() => window.__READY__ === true, null, {{ timeout: 20000 }});
  const out = [];
  for (const [actor, clip, t, cp, ct, cap] of specs) {{
    const url = await page.evaluate(([a, c, ts, p, tg]) => window.__RENDER_PANEL__(a, c, ts, p, tg), [actor, clip, t, cp, ct]);
    out.push({{ caption: cap, dataUrl: url }});
  }}
  fs.writeFileSync({json.dumps(str(pw_out_json))}, JSON.stringify(out));
}} finally {{
  await browser.close();
}}
""",
        encoding="utf-8",
    )

    try:
        proc = subprocess.run(["node", str(pw_js)], cwd=str(REPO_ROOT), capture_output=True, text=True, check=False)
        if proc.returncode != 0:
            raise RuntimeError(f"Playwright proof render failed (rc={proc.returncode}):\n{proc.stderr}\n{proc.stdout}")
    finally:
        httpd.shutdown()
        httpd.server_close()

    import base64

    rendered = json.loads(pw_out_json.read_text(encoding="utf-8"))
    for tmp_f in (html_path, pw_js, pw_out_json):
        tmp_f.unlink(missing_ok=True)
    cols, rows = 4, 4
    pw, ph = 380, 310
    pad = 8
    head_h = 38
    lbl_h = 22
    sw = pad * (cols + 1) + pw * cols
    sh = head_h + pad * (rows + 1) + (ph + lbl_h) * rows
    sheet = Image.new("RGB", (sw, sh), (10, 14, 21))
    draw = ImageDraw.Draw(sheet)

    f_head = _load_pil_font(15)
    f_lbl = _load_pil_font(11)
    title = "VO DANG THAI CUC VO CHIEU RIG PROOF - wp2001a_sword.glb (ha_Hand_R) + Shared 6-Clip Pack (ba026 & dd001)"
    tb = draw.textbbox((0, 0), title, font=f_head)
    draw.text(((sw - (tb[2] - tb[0])) // 2, 10), title, font=f_head, fill=(248, 214, 104))

    for i, item in enumerate(rendered[:16]):
        r, c = i // cols, i % cols
        x = pad + c * (pw + pad)
        y = head_h + pad + r * (ph + lbl_h + pad)
        b64_str = item["dataUrl"].split(",", 1)[1]
        im_panel = Image.open(io.BytesIO(base64.b64decode(b64_str))).convert("RGB")
        sheet.paste(im_panel, (x, y))
        draw.rectangle([x - 1, y - 1, x + pw, y + ph], outline=(78, 96, 124), width=1)
        draw.text((x + 6, y + ph + 4), item["caption"], font=f_lbl, fill=(235, 242, 252))

    proof_out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(proof_out, format="PNG", optimize=True)
    print(f"  [OK] Wrote {proof_out} ({proof_out.stat().st_size / 1024.0:.1f} KB)")


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Pack Vo Dang #1 wp2001a_sword.glb + shared 6-clip sword anim pack.")
    p.add_argument("--stage-dir", type=Path, default=DEFAULT_STAGE_DIR)
    p.add_argument("--bundles-dir", type=Path, default=DEFAULT_BUNDLES_DIR)
    p.add_argument("--pack-out-dir", type=Path, default=DEFAULT_PACK_OUT_DIR)
    p.add_argument("--weapon-out", type=Path, default=WEAPON_OUT_PATH)
    p.add_argument("--anim-pack-out", type=Path, default=ANIM_PACK_OUT_PATH)
    p.add_argument("--skip-proof", action="store_true")
    return p.parse_args()


def main() -> None:
    args = parse_args()
    args.pack_out_dir.mkdir(parents=True, exist_ok=True)
    wp_dir, cache_dir = ensure_stage_inputs(args.stage_dir, args.bundles_dir, args.pack_out_dir)

    wp_stats = build_wp2001a_sword_glb(wp_dir, cache_dir, args.weapon_out, args.pack_out_dir)
    anim_stats = build_vo_dang_anim_pack_glb(cache_dir, args.anim_pack_out)
    traj_out = args.pack_out_dir / "vo_dang_thai_cuc_240fps.json"
    build_240fps_trajectory_json(args.weapon_out, args.anim_pack_out, traj_out)

    proof_out = args.pack_out_dir / "vo_dang_thai_cuc_rig_proof.png"
    if not args.skip_proof:
        render_threejs_rig_proof(args.pack_out_dir, proof_out)

    print("\n=== FINAL VERIFICATION ===")
    print(f"  [PASS] wp2001a_sword.glb          : {wp_stats['kb']:6.1f} KB <= 500 KB  ({args.weapon_out})")
    print(f"  [PASS] hero_anim_vo_dang_kiem.glb : {anim_stats['kb']:6.1f} KB <= 1200 KB ({args.anim_pack_out})")
    print(f"  [PASS] vo_dang_thai_cuc_240fps    : {traj_out.stat().st_size / 1024.0:6.1f} KB ({traj_out})")
    if not args.skip_proof:
        print(f"  [PASS] vo_dang_thai_cuc_rig_proof : {proof_out.stat().st_size / 1024.0:6.1f} KB ({proof_out})")


if __name__ == "__main__":
    main()
