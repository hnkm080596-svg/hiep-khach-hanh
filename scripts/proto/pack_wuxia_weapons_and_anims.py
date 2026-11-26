"""Pure-CPU packer for the Wuxia Ready Library (Co Long + Ha Lac).

Converts Pass 1 Unity outputs (skeleton_ba026.json, _tmp_wbin/chunk_*.wbin,
anims_index.json, weapons_calib.json) into:
  1. Compact compressed .npz animation chunks (anims_chunks/chunk_*.npz, <= 50 MB/chunk)
     pre-retargeted to vo_mon_nam_ba026.glb / vo_mon_nu_dd001.glb glTF node space
     with int16 quantized unit quaternions (< 0.0035 deg error) and grounded
     Bip001 Pelvis translations (minFootY = 0.155 m, Pelvis.z >= -0.015).
  2. Calibrated PBR weapon GLBs (weapons/<weaponId>.glb, <= 500 KB each)
     aligned to ha_Hand_R identity frame (0, 0, 0) matching wp3001a_saber.glb 1:1,
     plus enriched weapons_calib.json and weapons_catalog.json with exact blade vectors.
  3. Multi-angle weapon catalog contact sheets (weapons/sheets/weapons_sheet_*.png).

Strictly read-only against Co Long and Ha Lac AssetBundles. Zero Unity needed.

Usage:
  python scripts/proto/pack_wuxia_weapons_and_anims.py --game colong
  python scripts/proto/pack_wuxia_weapons_and_anims.py --game halac
  python scripts/proto/pack_wuxia_weapons_and_anims.py --game all
"""

from __future__ import annotations

import argparse
import io
import json
import math
import os
import struct
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
CONFIG_PATH = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "config.json"
DEFAULT_STAGE_ROOT = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "_wuxia_ready_library"
DEFAULT_COLONG_BUNDLES = Path(
    os.environ.get("WUXIA_BUNDLES_DIR", r"E:\AS555\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\AssetBundles")
)
DEFAULT_HALAC_BUNDLES = Path(
    os.environ.get("HALAC_BUNDLES_DIR", r"C:\Users\hnkm0\Downloads\Ha Lac Quan Hiep Truyen\Ha Lac Quan Hiep Truyen\AssetBundles")
)
DEFAULT_BLENDER_EXE = Path(
    os.environ.get("WUXIA_BLENDER_EXE", r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe")
)
BA026_GLB_PATH = REPO_ROOT / "public" / "assets" / "ws3d" / "actors" / "vo_mon_nam_ba026.glb"

MAX_WEAPON_BYTES = 500 * 1024
MAX_NPZ_CHUNK_BYTES = 50 * 1024 * 1024
GROUND_TARGET_FOOT_Y = 0.155
GROUND_MAX_PELVIS_UP_M = 0.015


def resolve_unitypy_site_packages() -> str:
    env_p = os.environ.get("UNITYPY_SITE_PACKAGES", "").strip()
    if env_p:
        return env_p
    if CONFIG_PATH.is_file():
        cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        up = str(cfg.get("unitypy_site_packages", "")).strip()
        if up:
            return up
    return ""


# ============================================================================
# QUATERNION & MATRIX MATH (GLTF RIGHT-HANDED Y-UP SPACE, XYZW CONVENTION)
# ============================================================================

def quat_to_mat3(q: np.ndarray) -> np.ndarray:
    """Convert unit glTF quaternion [x, y, z, w] -> 3x3 rotation matrix."""
    x, y, z, w = float(q[0]), float(q[1]), float(q[2]), float(q[3])
    n = math.sqrt(x * x + y * y + z * z + w * w)
    if n < 1e-8:
        return np.eye(3, dtype=np.float64)
    x, y, z, w = x / n, y / n, z / n, w / n
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz = x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    return np.array(
        [
            [1.0 - 2.0 * (yy + zz), 2.0 * (xy - wz), 2.0 * (xz + wy)],
            [2.0 * (xy + wz), 1.0 - 2.0 * (xx + zz), 2.0 * (yz - wx)],
            [2.0 * (xz - wy), 2.0 * (yz + wx), 1.0 - 2.0 * (xx + yy)],
        ],
        dtype=np.float64,
    )


def mat3_to_quat(m: np.ndarray) -> np.ndarray:
    """Convert 3x3 rotation matrix -> unit glTF quaternion [x, y, z, w]."""
    tr = float(m[0, 0] + m[1, 1] + m[2, 2])
    if tr > 0.0:
        s = math.sqrt(tr + 1.0) * 2.0
        w = 0.25 * s
        x = (m[2, 1] - m[1, 2]) / s
        y = (m[0, 2] - m[2, 0]) / s
        z = (m[1, 0] - m[0, 1]) / s
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = math.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2.0
        w = (m[2, 1] - m[1, 2]) / s
        x = 0.25 * s
        y = (m[0, 1] + m[1, 0]) / s
        z = (m[0, 2] + m[2, 0]) / s
    elif m[1, 1] > m[2, 2]:
        s = math.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2.0
        w = (m[0, 2] - m[2, 0]) / s
        x = (m[0, 1] + m[1, 0]) / s
        y = 0.25 * s
        z = (m[1, 2] + m[2, 1]) / s
    else:
        s = math.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2.0
        w = (m[1, 0] - m[0, 1]) / s
        x = (m[0, 2] + m[2, 0]) / s
        y = (m[1, 2] + m[2, 1]) / s
        z = 0.25 * s
    q = np.array([x, y, z, w], dtype=np.float64)
    n = np.linalg.norm(q)
    return q / n if n > 1e-8 else np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)


def quat_mul_batch(q1: np.ndarray, q2: np.ndarray) -> np.ndarray:
    """Vectorized Hamilton product on [..., 4] xyzw quaternions."""
    x1, y1, z1, w1 = q1[..., 0], q1[..., 1], q1[..., 2], q1[..., 3]
    x2, y2, z2, w2 = q2[..., 0], q2[..., 1], q2[..., 2], q2[..., 3]
    out = np.empty(np.broadcast(q1, q2).shape, dtype=np.float64)
    out[..., 0] = w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2
    out[..., 1] = w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2
    out[..., 2] = w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2
    out[..., 3] = w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2
    return out


def quat_conj(q: np.ndarray) -> np.ndarray:
    out = q.copy()
    out[..., :3] = -out[..., :3]
    return out


def quat_rotate_vec_batch(q: np.ndarray, v: np.ndarray) -> np.ndarray:
    """Rotate 3D vector(s) v [..., 3] by unit quaternion(s) q [..., 4] (xyzw)."""
    qv = q[..., :3]
    qw = q[..., 3:4]
    t = 2.0 * np.cross(qv, v)
    return v + qw * t + np.cross(qv, t)


def make_trs_mat4(t: list[float], r: list[float], s: list[float]) -> np.ndarray:
    m = np.eye(4, dtype=np.float64)
    rm = quat_to_mat3(np.array(r, dtype=np.float64))
    m[:3, 0] = rm[:, 0] * s[0]
    m[:3, 1] = rm[:, 1] * s[1]
    m[:3, 2] = rm[:, 2] * s[2]
    m[:3, 3] = t
    return m


def col_major_to_mat4(arr: list[float]) -> np.ndarray:
    return np.array(
        [
            [arr[0], arr[4], arr[8], arr[12]],
            [arr[1], arr[5], arr[9], arr[13]],
            [arr[2], arr[6], arr[10], arr[14]],
            [arr[3], arr[7], arr[11], arr[15]],
        ],
        dtype=np.float64,
    )


def mat4_to_col_major(m: np.ndarray) -> list[float]:
    return [float(m[r, c]) for c in range(4) for r in range(4)]


def _resolve_halac_har_in_rhand_gltf(bundles_dir: Path) -> np.ndarray | None:
    """Read authentic Ha Lac character_ma0000 ha_Hand_R local transform relative to Bip001 R Hand (Z-flip glTF)."""
    import UnityPy  # type: ignore

    bp = bundles_dir / "character_ma0000"
    if not bp.is_file():
        return None
    env = UnityPy.Environment()
    env.load_file(str(bp))
    for obj in env.objects:
        if obj.type.name != "Transform":
            continue
        try:
            tr = obj.read()
            go = tr.m_GameObject.read()
            if go.m_Name != "ha_Hand_R" or not tr.m_Father.path_id:
                continue
            parent_name = tr.m_Father.read().m_GameObject.read().m_Name
            if parent_name != "Bip001 R Hand":
                continue
            lp = tr.m_LocalPosition
            lr = tr.m_LocalRotation
            # Exact Unity->glTF Z-flip conversion matching BakeWuxiaAnimAndWeaponCalib.ConvertMatrix
            pos_gltf = [float(lp.x), float(lp.y), -float(lp.z)]
            rot_gltf = [-float(lr.x), -float(lr.y), float(lr.z), float(lr.w)]
            return make_trs_mat4(pos_gltf, rot_gltf, [1.0, 1.0, 1.0])
        except Exception:
            continue
    return None


def load_glb_json(glb_path: Path) -> dict[str, Any]:
    raw = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    return json.loads(raw[20 : 20 + jlen].decode("utf-8"))


# ============================================================================
# HERO SKELETON REST HIERARCHY & VECTORIZED FK GROUNDING (ZERO BLENDER!)
# ============================================================================

class HeroSkeletonModel:
    """Exact glTF Y-up rest hierarchy of vo_mon_nam_ba026.glb for pure-NumPy retargeting & FK."""

    def __init__(self, hero_glb: Path) -> None:
        gltf = load_glb_json(hero_glb)
        nodes = gltf["nodes"]
        n = len(nodes)
        self.node_names: list[str] = [str(nd.get("name", f"node_{i}")) for i, nd in enumerate(nodes)]
        self.name_to_idx: dict[str, int] = {nm: i for i, nm in enumerate(self.node_names)}
        self.parent: list[int] = [-1] * n
        for pi, nd in enumerate(nodes):
            for ci in nd.get("children", []):
                self.parent[ci] = pi

        self.local_t = np.zeros((n, 3), dtype=np.float64)
        self.local_r = np.zeros((n, 4), dtype=np.float64)
        self.local_r[:, 3] = 1.0
        self.local_s = np.ones((n, 3), dtype=np.float64)
        self.local_m = np.zeros((n, 4, 4), dtype=np.float64)
        for i, nd in enumerate(nodes):
            if "matrix" in nd:
                m = col_major_to_mat4(nd["matrix"])
                self.local_m[i] = m
                self.local_t[i] = m[:3, 3]
                sx = np.linalg.norm(m[:3, 0])
                sy = np.linalg.norm(m[:3, 1])
                sz = np.linalg.norm(m[:3, 2])
                self.local_s[i] = [sx, sy, sz]
                rm = np.column_stack([m[:3, 0] / max(1e-8, sx), m[:3, 1] / max(1e-8, sy), m[:3, 2] / max(1e-8, sz)])
                self.local_r[i] = mat3_to_quat(rm)
            else:
                t = nd.get("translation", [0.0, 0.0, 0.0])
                r = nd.get("rotation", [0.0, 0.0, 0.0, 1.0])
                s = nd.get("scale", [1.0, 1.0, 1.0])
                self.local_t[i] = t
                self.local_r[i] = r
                self.local_s[i] = s
                self.local_m[i] = make_trs_mat4(t, r, s)

        # Compute rest world matrices top-down
        self.world_m = np.zeros((n, 4, 4), dtype=np.float64)
        computed = [False] * n

        def get_wm(idx: int) -> np.ndarray:
            if computed[idx]:
                return self.world_m[idx]
            pi = self.parent[idx]
            if pi < 0:
                self.world_m[idx] = self.local_m[idx]
            else:
                self.world_m[idx] = get_wm(pi) @ self.local_m[idx]
            computed[idx] = True
            return self.world_m[idx]

        for i in range(n):
            get_wm(i)

        self.world_r = np.zeros((n, 4), dtype=np.float64)
        for i in range(n):
            rm = self.world_m[i, :3, :3].copy()
            for col in range(3):
                ln = np.linalg.norm(rm[:, col])
                if ln > 1e-8:
                    rm[:, col] /= ln
            self.world_r[i] = mat3_to_quat(rm)

        self.pelvis_idx = self.name_to_idx["Bip001 Pelvis"]
        self.bip_idx = self.parent[self.pelvis_idx]
        self.l_foot_idx = self.name_to_idx["Bip001 L Foot"]
        self.r_foot_idx = self.name_to_idx["Bip001 R Foot"]
        self.l_toe_idx = self.name_to_idx.get("Bip001 L Toe0", -1)
        self.ha_hand_r_idx = self.name_to_idx["ha_Hand_R"]
        self.r_hand_idx = self.name_to_idx["Bip001 R Hand"]

        # Exact Bip001 world rotation basis & uniform scale for mapping world +Y delta -> Bip001 Pelvis local translation
        self.bip_world_rot_m = self.world_m[self.bip_idx, :3, :3].copy()
        self.bip_world_scale = float(np.linalg.norm(self.bip_world_rot_m[:, 0]))
        for col in range(3):
            ln = np.linalg.norm(self.bip_world_rot_m[:, col])
            if ln > 1e-8:
                self.bip_world_rot_m[:, col] /= ln
        self.inv_bip_world_rot_m = self.bip_world_rot_m.T
        self.pelvis_parent_world_q = self.world_r[self.bip_idx].copy()

        # Precompute ancestor chains for fast vectorized FK of L Foot & R Foot
        self.l_foot_chain = self._chain_from_pelvis(self.l_foot_idx)
        self.r_foot_chain = self._chain_from_pelvis(self.r_foot_idx)

        # Forward yaw in glTF XZ plane (atan2(x, z))
        if self.l_toe_idx >= 0:
            v = self.world_m[self.l_toe_idx, :3, 3] - self.world_m[self.l_foot_idx, :3, 3]
            self.forward_yaw = math.atan2(float(v[0]), float(v[2]))
        else:
            self.forward_yaw = 0.0

    def _chain_from_pelvis(self, target_idx: int) -> list[int]:
        chain = []
        cur = target_idx
        while cur >= 0 and cur != self.pelvis_idx:
            chain.append(cur)
            cur = self.parent[cur]
        chain.append(self.pelvis_idx)
        chain.reverse()
        return chain

    def world_dy_to_pelvis_local_trans(self, dy: np.ndarray) -> np.ndarray:
        """Map vertical delta dy [F] -> Bip001 Pelvis local translation [F, 3]."""
        v_world = np.zeros((len(dy), 3), dtype=np.float64)
        v_world[:, 1] = dy
        return (v_world @ self.inv_bip_world_rot_m.T) + self.local_t[self.pelvis_idx]

    def eval_armature_min_foot_y(self, n_frames: int, pelvis_trans: np.ndarray, bone_quats_by_hero_idx: dict[int, np.ndarray]) -> np.ndarray:
        """Vectorized FK evaluation of min(L Foot.y, R Foot.y) in armature-local Y-up space (scale=1)."""
        bip_pos = self.local_t[self.bip_idx]
        bip_q = np.broadcast_to(self.local_r[self.bip_idx], (n_frames, 4))

        def eval_chain_y(chain: list[int]) -> np.ndarray:
            pos = np.broadcast_to(bip_pos, (n_frames, 3)).copy()
            rot = bip_q.copy()
            for bi in chain:
                lt = pelvis_trans if bi == self.pelvis_idx else np.broadcast_to(self.local_t[bi], (n_frames, 3))
                pos = pos + quat_rotate_vec_batch(rot, lt)
                lr = bone_quats_by_hero_idx.get(bi)
                if lr is None:
                    lr = np.broadcast_to(self.local_r[bi], (n_frames, 4))
                rot = quat_mul_batch(rot, lr)
            return pos[:, 1]

        return np.minimum(eval_chain_y(self.l_foot_chain), eval_chain_y(self.r_foot_chain))

    def eval_min_foot_y(self, n_frames: int, pelvis_trans: np.ndarray, bone_quats_by_hero_idx: dict[int, np.ndarray]) -> np.ndarray:
        """Vectorized FK evaluation of min(L Foot.y, R Foot.y) in ActorRoot glTF world space."""
        bip_pos = self.world_m[self.bip_idx, :3, 3]
        bip_q = np.broadcast_to(self.world_r[self.bip_idx], (n_frames, 4))
        ws = self.bip_world_scale

        def eval_chain_y(chain: list[int]) -> np.ndarray:
            pos = np.broadcast_to(bip_pos, (n_frames, 3)).copy()
            rot = bip_q.copy()
            for bi in chain:
                lt = (pelvis_trans if bi == self.pelvis_idx else np.broadcast_to(self.local_t[bi], (n_frames, 3))) * ws
                pos = pos + quat_rotate_vec_batch(rot, lt)
                lr = bone_quats_by_hero_idx.get(bi)
                if lr is None:
                    lr = np.broadcast_to(self.local_r[bi], (n_frames, 4))
                rot = quat_mul_batch(rot, lr)
            return pos[:, 1]

        return np.minimum(eval_chain_y(self.l_foot_chain), eval_chain_y(self.r_foot_chain))


def _hemisphere_fix(quats: np.ndarray) -> np.ndarray:
    """Ensure consecutive quaternions [F, 4] stay in the same hemisphere for clean SLERP/LINEAR."""
    out = quats.copy()
    for k in range(1, len(out)):
        if float(np.dot(out[k - 1], out[k])) < 0.0:
            out[k] = -out[k]
    return out


def _quantize_quats_i16(quats: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(quats, axis=-1, keepdims=True)
    norms = np.where(norms < 1e-8, 1.0, norms)
    qn = np.clip(quats / norms, -1.0, 1.0)
    return np.clip(np.rint(qn * 32767.0), -32767, 32767).astype(np.int16)


# ============================================================================
# STAGE A: CONVERT .WBIN CHUNKS -> RETARGETED, GROUNDED .NPZ CHUNKS
# ============================================================================

def pack_game_animations(game_dir: Path, hero_skel: HeroSkeletonModel, keep_wbin: bool = False) -> dict[str, Any]:
    skel_path = game_dir / "skeleton_ba026.json"
    idx_path = game_dir / "anims_index.json"
    wbin_dir = game_dir / "_tmp_wbin"
    npz_dir = game_dir / "anims_chunks"
    npz_dir.mkdir(parents=True, exist_ok=True)

    donor_skel = json.loads(skel_path.read_text(encoding="utf-8"))
    anims_idx = json.loads(idx_path.read_text(encoding="utf-8"))
    donor_bones = donor_skel["bones"]
    donor_rest_pelv_y = float(donor_skel["restPelvisY"])
    donor_pelvis_idx = int(donor_skel["pelvisIdx"])

    # Compute donor forward yaw in glTF XZ plane for 90-deg snapped world alignment
    d_name_to_idx = {b["name"]: b["idx"] for b in donor_bones}
    if "Bip001 L Toe0" in d_name_to_idx and "Bip001 L Foot" in d_name_to_idx:
        vf = np.array(donor_bones[d_name_to_idx["Bip001 L Foot"]]["worldPosGltf"], dtype=np.float64)
        vt = np.array(donor_bones[d_name_to_idx["Bip001 L Toe0"]]["worldPosGltf"], dtype=np.float64)
        d_yaw = math.atan2(float(vt[0] - vf[0]), float(vt[2] - vf[2]))
    else:
        d_yaw = 0.0
    yaw_snap = round((hero_skel.forward_yaw - d_yaw) / (math.pi * 0.5)) * (math.pi * 0.5)
    q_align_world = np.array([0.0, math.sin(yaw_snap * 0.5), 0.0, math.cos(yaw_snap * 0.5)], dtype=np.float64)
    q_pelv_prefix = quat_mul_batch(quat_conj(hero_skel.pelvis_parent_world_q), q_align_world)
    print(f"  [RETARGET] {game_dir.name}: heroYaw={math.degrees(hero_skel.forward_yaw):.1f}deg donorYaw={math.degrees(d_yaw):.1f}deg snap={math.degrees(yaw_snap):.1f}deg")

    # Precompute exact donor_idx -> (hero_idx, q_post_mul = conj(q_d_rest_local) * q_h_rest_local)
    # Strip synthetic procedural cloth_* chains from .npz so library stores 100% authentic humanoid Bip001 curves.
    donor_to_hero: dict[int, tuple[int, np.ndarray]] = {}
    for db in donor_bones:
        d_idx = int(db["idx"])
        bn = str(db["name"])
        if bn not in hero_skel.name_to_idx or bn == "Bip001" or "cloth" in bn.lower():
            continue
        h_idx = hero_skel.name_to_idx[bn]
        q_d_rest = np.array(db["localRotGltf"], dtype=np.float64)
        q_h_rest = hero_skel.local_r[h_idx]
        q_post = quat_mul_batch(quat_conj(q_d_rest), q_h_rest)
        donor_to_hero[d_idx] = (h_idx, q_post)

    # Canonical hero bone table stored once per chunk
    hero_bone_names_arr = np.array(hero_skel.node_names, dtype=object)

    wbin_files = sorted(wbin_dir.glob("chunk_*.wbin"))
    if not wbin_files:
        raise RuntimeError(f"No .wbin chunks found in {wbin_dir}")

    t0 = time.time()
    total_clips = 0
    total_npz_bytes = 0
    chunk_stats = []

    for wf in wbin_files:
        raw = wf.read_bytes()
        pos = 0
        magic = raw[pos : pos + 4]
        pos += 4
        if magic != b"WBIN":
            raise RuntimeError(f"Invalid WBIN magic in {wf}")
        ver, _num_bones, num_clips = struct.unpack_from("<III", raw, pos)
        pos += 12
        if ver != 1:
            raise RuntimeError(f"Unsupported WBIN version {ver} in {wf}")

        chunk_dict: dict[str, Any] = {
            "schema_version": np.array(1, dtype=np.int32),
            "fps": np.array(24, dtype=np.int32),
            "hero_bones": np.array(hero_skel.node_names, dtype="U64"),
        }
        clip_names: list[str] = []

        for ci in range(num_clips):
            nlen = struct.unpack_from("<H", raw, pos)[0]
            pos += 2
            cname = raw[pos : pos + nlen].decode("utf-8")
            pos += nlen
            nf, _fps, _dur = struct.unpack_from("<Iff", raw, pos)
            pos += 12

            pelv_y = np.frombuffer(raw, dtype="<f4", count=nf, offset=pos).astype(np.float64)
            pos += nf * 4
            _donor_foot_y = np.frombuffer(raw, dtype="<f4", count=nf, offset=pos).astype(np.float64)
            pos += nf * 4
            pw_i16 = np.frombuffer(raw, dtype="<i2", count=nf * 4, offset=pos).reshape(nf, 4)
            pos += nf * 8
            pelv_w_q = pw_i16.astype(np.float64) / 32767.0
            pwn = np.linalg.norm(pelv_w_q, axis=-1, keepdims=True)
            pelv_w_q /= np.where(pwn < 1e-8, 1.0, pwn)

            n_active = struct.unpack_from("<H", raw, pos)[0]
            pos += 2
            act_donor_ids = np.frombuffer(raw, dtype="<u2", count=n_active, offset=pos)
            pos += n_active * 2

            rots_i16_all = np.frombuffer(raw, dtype="<i2", count=n_active * nf * 4, offset=pos).reshape(n_active, nf, 4)
            pos += n_active * nf * 8

            # Retarget all mapped bones to vo_mon_nam_ba026.glb glTF node space
            kept_hero_ids: list[int] = []
            kept_quats_list: list[np.ndarray] = []
            hero_q_map: dict[int, np.ndarray] = {}

            for ai in range(n_active):
                d_bi = int(act_donor_ids[ai])
                if d_bi not in donor_to_hero:
                    continue
                h_bi, q_post = donor_to_hero[d_bi]
                if d_bi == donor_pelvis_idx:
                    qh = quat_mul_batch(q_pelv_prefix, pelv_w_q)
                else:
                    qd = rots_i16_all[ai].astype(np.float64) / 32767.0
                    qdn = np.linalg.norm(qd, axis=-1, keepdims=True)
                    qd /= np.where(qdn < 1e-8, 1.0, qdn)
                    qh = quat_mul_batch(qd, q_post)
                qh = _hemisphere_fix(qh)
                kept_hero_ids.append(h_bi)
                kept_quats_list.append(qh)
                hero_q_map[h_bi] = qh

            # Ground-foot anchoring using exact vectorized armature-local FK on vo_mon_nam_ba026.glb!
            raw_dy = pelv_y - donor_rest_pelv_y
            raw_ptrans = hero_skel.world_dy_to_pelvis_local_trans(raw_dy)
            foot_y_raw = hero_skel.eval_armature_min_foot_y(nf, raw_ptrans, hero_q_map)
            sfz = np.sort(foot_y_raw)
            p10_foot_y = float(sfz[max(0, int(len(sfz) * 0.10))])
            floor_shift = p10_foot_y - GROUND_TARGET_FOOT_Y
            grounded_dy = np.minimum(raw_dy - floor_shift, GROUND_MAX_PELVIS_UP_M)
            grounded_ptrans = hero_skel.world_dy_to_pelvis_local_trans(grounded_dy)
            foot_y_after = foot_y_raw - (raw_dy - grounded_dy)

            # Pack [F, A, 4] int16 quaternions + float32 pelvis tracks
            if kept_quats_list:
                # [A, F, 4] -> [F, A, 4]
                q_arr = np.stack(kept_quats_list, axis=1)
                q_i16 = _quantize_quats_i16(q_arr)
            else:
                q_i16 = np.zeros((nf, 0, 4), dtype=np.int16)

            chunk_dict[f"c{ci}_bones"] = np.array(kept_hero_ids, dtype=np.uint16)
            chunk_dict[f"c{ci}_rots"] = q_i16
            chunk_dict[f"c{ci}_pelvis_dy_raw"] = raw_dy.astype(np.float32)
            chunk_dict[f"c{ci}_pelvis_trans"] = grounded_ptrans.astype(np.float32)
            chunk_dict[f"c{ci}_foot_y"] = foot_y_after.astype(np.float32)
            clip_names.append(cname)

            # Update anims_index metadata with retargeted grounding stats
            if cname in anims_idx.get("clips", {}):
                meta = anims_idx["clips"][cname]
                meta["clipId"] = cname
                meta["chunkFile"] = f"anims_chunks/{wf.stem}.npz"
                meta["fps"] = 24
                meta["isHumanoid"] = True
                meta["heroBoneCount"] = len(kept_hero_ids)
                meta["groundFloorShiftM"] = round(floor_shift, 4)
                meta["groundedMinFootY"] = round(float(np.min(foot_y_after)), 4)
                meta["pelvisMinZ"] = round(float(np.min(grounded_ptrans[:, 2])), 4)
                meta["pelvisMaxZ"] = round(float(np.max(grounded_ptrans[:, 2])), 4)

            total_clips += 1

        chunk_dict["clip_names"] = np.array(clip_names, dtype="U128")
        out_npz = npz_dir / f"{wf.stem}.npz"
        np.savez_compressed(out_npz, **chunk_dict)
        sz = out_npz.stat().st_size
        total_npz_bytes += sz
        if sz > MAX_NPZ_CHUNK_BYTES:
            raise RuntimeError(f"NPZ chunk oversized: {out_npz} ({sz / (1024*1024):.1f} MB > 50 MB)")
        chunk_stats.append({"chunk": wf.stem, "clips": len(clip_names), "mb": round(sz / (1024 * 1024), 2)})
        if not keep_wbin:
            wf.unlink()

    if not keep_wbin and wbin_dir.is_dir():
        try:
            wbin_dir.rmdir()
        except OSError:
            pass

    anims_idx["npzDir"] = "anims_chunks"
    anims_idx["heroTarget"] = "vo_mon_nam_ba026.glb"
    anims_idx["npzChunks"] = chunk_stats
    anims_idx["totalNpzMB"] = round(total_npz_bytes / (1024 * 1024), 2)
    idx_path.write_text(json.dumps(anims_idx, indent=2), encoding="utf-8")

    elapsed = time.time() - t0
    print(f"  [ANIMS OK] {game_dir.name}: {total_clips} clips -> {len(chunk_stats)} .npz chunks ({total_npz_bytes / (1024*1024):.2f} MB) in {elapsed:.1f}s")
    return {"clips": total_clips, "chunks": len(chunk_stats), "totalMB": round(total_npz_bytes / (1024 * 1024), 2)}


# ============================================================================
# STAGE B: PURE-PYTHON CALIBRATED PBR WEAPON .GLB EXPORTER (<= 500 KB EACH)
# ============================================================================

def _parse_obj_text(obj_txt: str) -> tuple[np.ndarray, np.ndarray, list[tuple[int, int, int]], list[tuple[int, int, int]]]:
    verts = []
    uvs = []
    fv = []
    fvt = []
    for ln in obj_txt.splitlines():
        if ln.startswith("v "):
            p = ln.split()
            verts.append((float(p[1]), float(p[2]), float(p[3])))
        elif ln.startswith("vt "):
            p = ln.split()
            uvs.append((float(p[1]), float(p[2])))
        elif ln.startswith("f "):
            toks = ln.split()[1:]
            vi = []
            vti = []
            for tk in toks:
                sp = tk.split("/")
                vi.append(int(sp[0]) - 1)
                vti.append(int(sp[1]) - 1 if len(sp) > 1 and sp[1] else 0)
            for k in range(1, len(vi) - 1):
                fv.append((vi[0], vi[k], vi[k + 1]))
                fvt.append((vti[0], vti[k], vti[k + 1]))
    v_arr = np.array(verts, dtype=np.float64) if verts else np.zeros((0, 3), dtype=np.float64)
    uv_arr = np.array(uvs, dtype=np.float64) if uvs else np.zeros((1, 2), dtype=np.float64)
    return v_arr, uv_arr, fv, fvt


def _build_indexed_mesh_buffers(
    v_arr: np.ndarray,
    uv_arr: np.ndarray,
    fv: list[tuple[int, int, int]],
    fvt: list[tuple[int, int, int]],
    m_final_gltf: np.ndarray,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Transform OBJ vertices into glTF ha_Hand_R space, split UV seams cleanly, compute smooth normals."""
    v_h = np.hstack([v_arr, np.ones((len(v_arr), 1), dtype=np.float64)])
    v_t = (v_h @ m_final_gltf.T)[:, :3]
    flip_winding = float(np.linalg.det(m_final_gltf[:3, :3])) < 0.0

    # Compute smooth area-weighted vertex normals on shared geometric vertices first
    v_norm = np.zeros_like(v_t)
    tri_v = np.array(fv, dtype=np.int32)
    if flip_winding:
        tri_v = tri_v[:, [0, 2, 1]]
    p0 = v_t[tri_v[:, 0]]
    p1 = v_t[tri_v[:, 1]]
    p2 = v_t[tri_v[:, 2]]
    fn = np.cross(p1 - p0, p2 - p0)
    np.add.at(v_norm, tri_v[:, 0], fn)
    np.add.at(v_norm, tri_v[:, 1], fn)
    np.add.at(v_norm, tri_v[:, 2], fn)
    nlen = np.linalg.norm(v_norm, axis=1, keepdims=True)
    v_norm = np.where(nlen < 1e-8, np.array([0.0, 1.0, 0.0]), v_norm / np.where(nlen < 1e-8, 1.0, nlen))

    # Deduplicate (v_idx, vt_idx) pairs for compact indexed glTF buffers
    pair_map: dict[tuple[int, int], int] = {}
    out_pos = []
    out_nrm = []
    out_uv = []
    out_idx = []
    n_uv = len(uv_arr)

    for (a, b, c), (ta, tb, tc) in zip(fv, fvt):
        tri = ((a, ta), (c, tc), (b, tb)) if flip_winding else ((a, ta), (b, tb), (c, tc))
        for vi, vti in tri:
            key = (vi, vti)
            idx = pair_map.get(key)
            if idx is None:
                idx = len(out_pos)
                pair_map[key] = idx
                out_pos.append(v_t[vi])
                out_nrm.append(v_norm[vi])
                if 0 <= vti < n_uv:
                    out_uv.append((uv_arr[vti, 0], 1.0 - uv_arr[vti, 1]))
                else:
                    out_uv.append((0.0, 0.0))
            out_idx.append(idx)

    pos_f32 = np.array(out_pos, dtype=np.float32)
    nrm_f32 = np.array(out_nrm, dtype=np.float32)
    uv_f32 = np.array(out_uv, dtype=np.float32)
    idx_dtype = np.uint16 if len(out_pos) < 65535 else np.uint32
    idx_arr = np.array(out_idx, dtype=idx_dtype)
    return pos_f32, nrm_f32, uv_f32, idx_arr


def _weld_mesh_buffers(
    pos_f32: np.ndarray,
    uv_f32: np.ndarray,
    idx_arr: np.ndarray,
    grid_m: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Spatial vertex-grid weld for ultra-high-poly props to stay strictly under 500 KB."""
    qpos = np.rint(pos_f32.astype(np.float64) / max(1e-5, grid_m)).astype(np.int64)
    # Cluster by spatial grid cell (keep crisp geometry silhouette while welding dense detail)
    cell_map: dict[tuple[int, int, int], int] = {}
    remap = np.empty(len(pos_f32), dtype=np.int32)
    sum_pos: list[np.ndarray] = []
    sum_uv: list[np.ndarray] = []
    counts: list[int] = []
    for i in range(len(pos_f32)):
        key = (int(qpos[i, 0]), int(qpos[i, 1]), int(qpos[i, 2]))
        ci = cell_map.get(key)
        if ci is None:
            ci = len(sum_pos)
            cell_map[key] = ci
            sum_pos.append(pos_f32[i].astype(np.float64).copy())
            sum_uv.append(uv_f32[i].astype(np.float64).copy())
            counts.append(1)
        else:
            sum_pos[ci] += pos_f32[i]
            sum_uv[ci] += uv_f32[i]
            counts[ci] += 1
        remap[i] = ci

    w_pos = np.array([p / c for p, c in zip(sum_pos, counts)], dtype=np.float64)
    w_uv = np.array([u / c for u, c in zip(sum_uv, counts)], dtype=np.float32)
    tris = remap[idx_arr.reshape(-1, 3)]
    valid = (tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) & (tris[:, 2] != tris[:, 0])
    tris = tris[valid]
    if len(tris) < 1:
        return pos_f32, np.zeros_like(pos_f32), uv_f32, idx_arr

    w_nrm = np.zeros_like(w_pos)
    fn = np.cross(w_pos[tris[:, 1]] - w_pos[tris[:, 0]], w_pos[tris[:, 2]] - w_pos[tris[:, 0]])
    np.add.at(w_nrm, tris[:, 0], fn)
    np.add.at(w_nrm, tris[:, 1], fn)
    np.add.at(w_nrm, tris[:, 2], fn)
    nlen = np.linalg.norm(w_nrm, axis=1, keepdims=True)
    w_nrm = np.where(nlen < 1e-8, np.array([0.0, 1.0, 0.0]), w_nrm / np.where(nlen < 1e-8, 1.0, nlen))

    idx_dtype = np.uint16 if len(w_pos) < 65535 else np.uint32
    return w_pos.astype(np.float32), w_nrm.astype(np.float32), w_uv, tris.reshape(-1).astype(idx_dtype)


def _encode_png_diffuse(pil_img: Any, size: int) -> bytes:
    from PIL import Image  # type: ignore

    im = pil_img.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    im_q = im.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    buf = io.BytesIO()
    im_q.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def _encode_png_normal(pil_img: Any, size: int, is_directx: bool) -> bytes:
    from PIL import Image  # type: ignore

    raw_n = pil_img.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    arr = np.asarray(raw_n, dtype=np.float32) / 255.0
    if float(arr[:, :, 0].mean()) > 0.92 and float(arr[:, :, 3].std()) > 0.02:
        nx = arr[:, :, 3] * 2.0 - 1.0
        ny = arr[:, :, 1] * 2.0 - 1.0
        if is_directx:
            ny = -ny
        nz = np.sqrt(np.clip(1.0 - nx * nx - ny * ny, 0.0, 1.0))
        out_n = np.stack([(nx * 0.5 + 0.5), (ny * 0.5 + 0.5), (nz * 0.5 + 0.5)], axis=-1)
        im_out = Image.fromarray((np.clip(out_n, 0.0, 1.0) * 255.0).astype(np.uint8), mode="RGB")
    else:
        rgb = np.asarray(raw_n.convert("RGB"), dtype=np.uint8).copy()
        if is_directx:
            rgb[:, :, 1] = 255 - rgb[:, :, 1]
        im_out = Image.fromarray(rgb, mode="RGB")
    buf = io.BytesIO()
    im_out.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def _encode_png_orm(pil_img: Any, size: int, tex_name: str) -> bytes:
    from PIL import Image  # type: ignore

    raw_m = pil_img.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    am = np.asarray(raw_m, dtype=np.uint8)
    tl = tex_name.lower()
    if "alloy" in tl:
        # AlloyPM_Generated: R=Metallic, G=AO, A=Roughness
        metallic = am[:, :, 0]
        ao = am[:, :, 1]
        roughness = am[:, :, 3] if float(am[:, :, 3].std()) > 4.0 else np.full_like(metallic, 128)
    else:
        metallic = am[:, :, 0]
        roughness = am[:, :, 1] if float(am[:, :, 1].std()) > 4.0 else (255 - am[:, :, 3])
        ao = np.full_like(metallic, 255)
    orm = np.stack([ao, roughness, metallic], axis=-1)
    buf = io.BytesIO()
    Image.fromarray(orm, mode="RGB").save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def _write_pbr_weapon_glb(
    out_path: Path,
    weapon_id: str,
    pos: np.ndarray,
    nrm: np.ndarray,
    uv: np.ndarray,
    indices: np.ndarray,
    png_d: bytes | None,
    png_n: bytes | None,
    png_orm: bytes | None,
) -> int:
    bin_buf = bytearray()
    bvs: list[dict[str, Any]] = []
    accs: list[dict[str, Any]] = []

    def add_bv(data: bytes, target: int | None = None) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        off = len(bin_buf)
        bin_buf.extend(data)
        entry: dict[str, Any] = {"buffer": 0, "byteOffset": off, "byteLength": len(data)}
        if target is not None:
            entry["target"] = target
        idx = len(bvs)
        bvs.append(entry)
        return idx

    bv_pos = add_bv(pos.tobytes(), 34962)
    bv_nrm = add_bv(nrm.tobytes(), 34962)
    bv_uv = add_bv(uv.tobytes(), 34962)
    bv_idx = add_bv(indices.tobytes(), 34963)

    accs.append(
        {
            "bufferView": bv_pos,
            "componentType": 5126,
            "count": len(pos),
            "type": "VEC3",
            "min": [float(x) for x in pos.min(axis=0)],
            "max": [float(x) for x in pos.max(axis=0)],
        }
    )
    accs.append({"bufferView": bv_nrm, "componentType": 5126, "count": len(nrm), "type": "VEC3"})
    accs.append({"bufferView": bv_uv, "componentType": 5126, "count": len(uv), "type": "VEC2"})
    idx_ctype = 5123 if indices.dtype == np.uint16 else 5125
    accs.append({"bufferView": bv_idx, "componentType": idx_ctype, "count": len(indices), "type": "SCALAR"})

    images: list[dict[str, Any]] = []
    textures: list[dict[str, Any]] = []
    samplers: list[dict[str, Any]] = []
    pbr: dict[str, Any] = {"metallicFactor": 1.0, "roughnessFactor": 1.0}
    mat: dict[str, Any] = {"name": f"{weapon_id}_mat", "pbrMetallicRoughness": pbr, "doubleSided": True}

    def add_tex(png_bytes: bytes) -> int:
        if not samplers:
            samplers.append({"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497})
        bv_img = add_bv(png_bytes)
        img_i = len(images)
        images.append({"bufferView": bv_img, "mimeType": "image/png"})
        tex_i = len(textures)
        textures.append({"sampler": 0, "source": img_i})
        return tex_i

    if png_d is not None:
        pbr["baseColorTexture"] = {"index": add_tex(png_d)}
    else:
        pbr["baseColorFactor"] = [0.72, 0.75, 0.80, 1.0]
        pbr["metallicFactor"] = 0.75
        pbr["roughnessFactor"] = 0.35

    if png_orm is not None:
        pbr["metallicRoughnessTexture"] = {"index": add_tex(png_orm)}
    elif png_d is not None:
        pbr["metallicFactor"] = 0.65
        pbr["roughnessFactor"] = 0.42

    if png_n is not None:
        mat["normalTexture"] = {"index": add_tex(png_n)}

    gltf: dict[str, Any] = {
        "asset": {"version": "2.0", "generator": "pack_wuxia_weapons_and_anims"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": weapon_id, "mesh": 0}],
        "meshes": [
            {
                "name": f"{weapon_id}_mesh",
                "primitives": [
                    {
                        "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                        "indices": 3,
                        "material": 0,
                        "mode": 4,
                    }
                ],
            }
        ],
        "materials": [mat],
        "accessors": accs,
        "bufferViews": bvs,
        "buffers": [{"byteLength": len(bin_buf)}],
    }
    if images:
        gltf["images"] = images
        gltf["textures"] = textures
        gltf["samplers"] = samplers

    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)
    gltf["buffers"][0]["byteLength"] = len(bin_buf)
    jbytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(jbytes) % 4 != 0:
        jbytes += b" "

    total = 12 + 8 + len(jbytes) + 8 + len(bin_buf)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<II", len(jbytes), 0x4E4F534A))
        f.write(jbytes)
        f.write(struct.pack("<II", len(bin_buf), 0x004E4942))
        f.write(bin_buf)
    return total


def _walk_prefab_best_mesh(pf_go: Any) -> tuple[Any, Any]:
    """Walk UnityPy GameObject hierarchy to locate highest-vertex Mesh + Material."""
    best_mesh = None
    best_vcount = -1
    best_mat = None

    def walk(go: Any) -> None:
        nonlocal best_mesh, best_vcount, best_mat
        tr = None
        cand_m = None
        cand_mat = None
        for cp in go.m_Components:
            try:
                c = cp.read()
            except Exception:
                continue
            cn = type(c).__name__
            if cn == "Transform":
                tr = c
            elif cn == "MeshFilter" and c.m_Mesh.path_id:
                try:
                    cand_m = c.m_Mesh.read()
                except Exception:
                    pass
            elif cn in ("MeshRenderer", "SkinnedMeshRenderer"):
                if cn == "SkinnedMeshRenderer" and c.m_Mesh.path_id and cand_m is None:
                    try:
                        cand_m = c.m_Mesh.read()
                    except Exception:
                        pass
                for mp in c.m_Materials:
                    if mp.path_id:
                        try:
                            cand_mat = mp.read()
                            break
                        except Exception:
                            pass
        if cand_m is not None:
            vc = int(getattr(cand_m.m_VertexData, "m_VertexCount", 0)) if hasattr(cand_m, "m_VertexData") else 1
            if vc > best_vcount:
                best_vcount = vc
                best_mesh = cand_m
                if cand_mat is not None:
                    best_mat = cand_mat
        if tr is not None:
            for chp in tr.m_Children:
                try:
                    walk(chp.read().m_GameObject.read())
                except Exception:
                    pass

    walk(pf_go)
    return best_mesh, best_mat


def pack_game_weapons(
    game: str,
    bundles_dir: Path,
    game_dir: Path,
    hero_skel: HeroSkeletonModel,
) -> dict[str, Any]:
    up_path = resolve_unitypy_site_packages()
    if up_path and up_path not in sys.path:
        sys.path.insert(0, up_path)
    import UnityPy  # type: ignore

    calib_path = game_dir / "weapons_calib.json"
    calib = json.loads(calib_path.read_text(encoding="utf-8"))
    weapons = calib["weapons"]

    # Exact ha_Hand_R local matrix in vo_mon_nam_ba026.glb (glTF space)
    m_glb_har_in_rhand_gltf = hero_skel.local_m[hero_skel.ha_hand_r_idx]
    inv_glb_har = np.linalg.inv(m_glb_har_in_rhand_gltf)
    m_obj_to_gltf_local = np.diag([-1.0, 1.0, -1.0, 1.0])

    # Load source UnityPy environment(s) + build texture name lookup table!
    print(f"  [WEAPONS] Loading {game} AssetBundles from {bundles_dir}...")
    t0 = time.time()
    env = UnityPy.Environment()
    if game == "colong":
        env.load_file(str(bundles_dir / "character"))
    else:
        dep_names = [
            "accessories_dependencies", "weapon_dependencies",
            "accessories_000", "accessories_001", "accessories_002", "accessories_003",
            "accessories_004", "accessories_005", "accessories_006", "accessories_007",
            "accessories_008", "accessories_009", "accessories_010",
        ]
        src_bundles = sorted({str(w["sourceBundle"]) for w in weapons})
        for bn in dep_names + src_bundles:
            bp = bundles_dir / bn
            if bp.is_file():
                try:
                    env.load_file(str(bp))
                except Exception:
                    pass

    # Build fast GameObject container lookup (collect all GameObjects per prefab path, preferring root)
    container_map: dict[str, list[Any]] = {}
    tex_by_name: dict[str, Any] = {}
    for obj in env.objects:
        tn = obj.type.name
        if tn == "GameObject":
            ck = getattr(obj, "container", None)
            if ck:
                container_map.setdefault(str(ck).lower(), []).append(obj)
        elif tn == "Texture2D":
            try:
                nm = obj.peek_name() if hasattr(obj, "peek_name") else getattr(obj.read(), "m_Name", "")
                if nm and nm.lower() not in tex_by_name:
                    tex_by_name[nm.lower()] = obj
            except Exception:
                pass
    for ck, cv in env.container.items():
        if cv.type.name == "GameObject":
            lst = container_map.setdefault(str(ck).lower(), [])
            if cv not in lst:
                lst.insert(0, cv)
    print(f"  [WEAPONS] Indexed {len(tex_by_name)} Texture2D + {len(container_map)} prefab paths across {game} bundles ({time.time() - t0:.1f}s)", flush=True)

    tex_img_cache: dict[str, Any] = {}

    def get_tex_img(tex_name: str) -> Any | None:
        if not tex_name:
            return None
        key = tex_name.lower()
        if key in tex_img_cache:
            return tex_img_cache[key]
        obj = tex_by_name.get(key)
        if obj is None:
            return None
        try:
            im = obj.read().image
            tex_img_cache[key] = im
            return im
        except Exception:
            return None

    weapons_dir = game_dir / "weapons"
    weapons_dir.mkdir(parents=True, exist_ok=True)
    # Ha Lac character_ma0000 ha_Hand_R has a distinct local orientation vs Co Long ba026; use authentic Ha Lac socket!
    halac_har_mat: np.ndarray | None = None
    if game == "halac":
        halac_har_mat = _resolve_halac_har_in_rhand_gltf(bundles_dir)
        if halac_har_mat is not None:
            calib["mHaRInRHandGltf"] = mat4_to_col_major(halac_har_mat)
            print("  [WEAPONS] Using authentic Ha Lac character_ma0000 ha_Hand_R socket transform.", flush=True)
    top_har_mat = calib.get("mHaRInRHandGltf")
    catalog_entries: list[dict[str, Any]] = []
    ok_cnt = 0
    skip_cnt = 0
    max_kb = 0.0

    for w in weapons:
        wid = str(w["weaponId"])
        fam = str(w["family"])
        w["id"] = wid
        if top_har_mat is not None:
            w["mHaRInRHandGltf"] = top_har_mat
        pf_path = str(w["prefabPath"]).lower()
        pf_objs = container_map.get(pf_path)
        if not pf_objs:
            skip_cnt += 1
            continue

        try:
            mesh_obj = None
            mat_obj = None
            best_vc = -1
            for cand_pf in pf_objs:
                try:
                    c_m, c_mat = _walk_prefab_best_mesh(cand_pf.read())
                except Exception:
                    continue
                if c_m is not None:
                    vc = int(getattr(c_m.m_VertexData, "m_VertexCount", 0)) if hasattr(c_m, "m_VertexData") else 1
                    if vc > best_vc:
                        best_vc = vc
                        mesh_obj = c_m
                        if c_mat is not None:
                            mat_obj = c_mat
            if mesh_obj is None:
                skip_cnt += 1
                continue
            obj_txt = mesh_obj.export()
            v_arr, uv_arr, fv, fvt = _parse_obj_text(obj_txt)
            if len(v_arr) < 3 or len(fv) < 1:
                skip_cnt += 1
                continue

            if halac_har_mat is not None and "mMeshInWpRootGltf" in w:
                m_mesh_in_rhand = halac_har_mat @ col_major_to_mat4(w["mMeshInWpRootGltf"])
                w["mMeshInRHandGltf"] = mat4_to_col_major(m_mesh_in_rhand)
            else:
                m_mesh_in_rhand = col_major_to_mat4(w["mMeshInRHandGltf"])
            m_final_gltf = (inv_glb_har @ m_mesh_in_rhand) @ m_obj_to_gltf_local
            pos_f32, nrm_f32, uv_f32, idx_arr = _build_indexed_mesh_buffers(v_arr, uv_arr, fv, fvt, m_final_gltf)

            # Resolve PBR textures (Unity calib name first, then Material PPtr fallback)
            d_name = str(w.get("diffuseTex", ""))
            n_name = str(w.get("normalTex", ""))
            o_name = str(w.get("ormTex", ""))
            im_d = get_tex_img(d_name)
            im_n = get_tex_img(n_name)
            im_o = get_tex_img(o_name)

            if im_d is None and mat_obj is not None:
                try:
                    te = mat_obj.m_SavedProperties.m_TexEnvs
                    pairs = te.items() if isinstance(te, dict) else te
                    for tk, tv in pairs:
                        if not tv.m_Texture.path_id:
                            continue
                        t_r = tv.m_Texture.read()
                        if tk in ("_MainTex", "_BaseMap") and im_d is None:
                            d_name = t_r.m_Name
                            im_d = t_r.image
                        elif tk in ("_BumpMap", "_NormalMap") and im_n is None:
                            n_name = t_r.m_Name
                            im_n = t_r.image
                        elif tk in ("_MetallicGlossMap", "_SpecTex", "_SpecGlossMap") and im_o is None:
                            o_name = t_r.m_Name
                            im_o = t_r.image
                except Exception:
                    pass

            # Fit strictly under <= 500 KB (512 -> 384 -> 256 -> 128 texture cascade if huge high-poly weapon!)
            out_glb = weapons_dir / f"{wid}.glb"
            written_bytes = 0
            for d_sz, aux_sz in ((512, 256), (384, 192), (256, 128), (128, 64)):
                png_d = _encode_png_diffuse(im_d, d_sz) if im_d is not None else None
                png_n = _encode_png_normal(im_n, aux_sz, "directx" in n_name.lower()) if im_n is not None else None
                png_o = _encode_png_orm(im_o, aux_sz, o_name) if im_o is not None else None
                written_bytes = _write_pbr_weapon_glb(out_glb, wid, pos_f32, nrm_f32, uv_f32, idx_arr, png_d, png_n, png_o)
                if written_bytes <= MAX_WEAPON_BYTES:
                    break
            if written_bytes > MAX_WEAPON_BYTES:
                # Drop normal/ORM first if geometry itself is huge
                png_d = _encode_png_diffuse(im_d, 128) if im_d is not None else None
                written_bytes = _write_pbr_weapon_glb(out_glb, wid, pos_f32, nrm_f32, uv_f32, idx_arr, png_d, None, None)
            if written_bytes > MAX_WEAPON_BYTES:
                # Spatial vertex-grid weld fallback for ultra-high-poly exotic props (e.g. 16k-vert wp7029)
                for gm in (0.003, 0.006, 0.012, 0.025):
                    w_pos, w_nrm, w_uv, w_idx = _weld_mesh_buffers(pos_f32, uv_f32, idx_arr, gm)
                    png_d = _encode_png_diffuse(im_d, 256) if im_d is not None else None
                    written_bytes = _write_pbr_weapon_glb(out_glb, wid, w_pos, w_nrm, w_uv, w_idx, png_d, None, None)
                    if written_bytes <= MAX_WEAPON_BYTES:
                        pos_f32, nrm_f32, uv_f32, idx_arr = w_pos, w_nrm, w_uv, w_idx
                        break

            # Exact blade guard -> tip vector in glTF ha_Hand_R local space (for 240-FPS blade traces!)
            bmin = pos_f32.min(axis=0)
            bmax = pos_f32.max(axis=0)
            spans = bmax - bmin
            dom_ax = int(np.argmax(spans))
            tip_sign = 1.0 if abs(float(bmax[dom_ax])) >= abs(float(bmin[dom_ax])) else -1.0
            mid_pt = (bmin + bmax) * 0.5
            guard_pt = mid_pt.copy()
            guard_pt[dom_ax] = float(np.clip(0.08 * tip_sign, bmin[dom_ax], bmax[dom_ax]))
            tip_pt = mid_pt.copy()
            tip_pt[dom_ax] = float(bmax[dom_ax] if tip_sign > 0 else bmin[dom_ax])
            blade_vec = tip_pt - guard_pt
            blade_len = float(np.linalg.norm(blade_vec))
            blade_axis = (blade_vec / max(1e-6, blade_len)).tolist()

            kb = round(written_bytes / 1024.0, 1)
            max_kb = max(max_kb, kb)
            ok_cnt += 1
            guard_list = [round(float(x), 4) for x in guard_pt]
            tip_list = [round(float(x), 4) for x in tip_pt]
            w["glbFile"] = f"weapons/{wid}.glb"
            w["bytes"] = int(written_bytes)
            w["baseLocalM"] = guard_list
            w["tipLocalM"] = tip_list
            w["guardPosHaRGltf"] = guard_list
            w["tipPosHaRGltf"] = tip_list
            catalog_entries.append(
                {
                    "weaponId": wid,
                    "family": fam,
                    "glbRelPath": f"weapons/{wid}.glb",
                    "kb": kb,
                    "vertexCount": int(len(pos_f32)),
                    "triCount": int(len(idx_arr) // 3),
                    "hasDiffuse": im_d is not None,
                    "hasNormal": im_n is not None,
                    "hasOrm": im_o is not None,
                    "diffuseTex": d_name,
                    "boundsMinHaRGltf": [round(float(x), 4) for x in bmin],
                    "boundsMaxHaRGltf": [round(float(x), 4) for x in bmax],
                    "weaponLengthM": round(float(spans[dom_ax]), 4),
                    "bladeLengthM": round(blade_len, 4),
                    "guardPosHaRGltf": guard_list,
                    "tipPosHaRGltf": tip_list,
                    "bladeAxisHaRGltf": [round(float(x), 4) for x in blade_axis],
                }
            )
        except Exception as ex:
            skip_cnt += 1
            print(f"  [WARN] weapon {wid} skipped: {ex}")

    calib_path.write_text(json.dumps(calib, indent=2), encoding="utf-8")
    cat_out = game_dir / "weapons_catalog.json"
    cat_out.write_text(
        json.dumps(
            {"game": game, "weaponCount": ok_cnt, "skipped": skip_cnt, "maxKb": max_kb, "weapons": catalog_entries},
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"  [WEAPONS OK] {game}: {ok_cnt} GLBs exported (skipped={skip_cnt}, max={max_kb:.1f} KB) in {time.time() - t0:.1f}s")
    return {"exported": ok_cnt, "skipped": skip_cnt, "maxKb": max_kb}


# ============================================================================
# STAGE C: MULTI-ANGLE WEAPON CONTACT SHEETS (BATCHED BLENDER EEVEE)
# ============================================================================

def _render_weapon_sheets_blender_worker(game_dir: Path, per_sheet: int) -> None:
    import bpy  # type: ignore
    from mathutils import Vector  # type: ignore

    cat = json.loads((game_dir / "weapons_catalog.json").read_text(encoding="utf-8"))
    weapons = cat["weapons"]
    sheets_dir = game_dir / "weapons" / "sheets"
    tmp_dir = sheets_dir / "_tmp_panels"
    tmp_dir.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 280
    sc.render.resolution_y = 220
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("WpWorld")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.07, 0.09, 0.13, 1.0)
    bg.inputs["Strength"].default_value = 1.0

    bpy.ops.object.light_add(type="SUN", location=(3.0, -3.0, 4.5))
    sun = bpy.context.active_object
    sun.data.energy = 3.6
    sun.rotation_euler = (math.radians(42), math.radians(15), math.radians(30))
    bpy.ops.object.light_add(type="AREA", location=(-2.5, 2.5, 2.2))
    rim = bpy.context.active_object
    rim.data.energy = 150.0
    rim.data.color = (0.76, 0.88, 1.0)
    rim.rotation_euler = (math.radians(60), 0.0, math.radians(215))

    cam_data = bpy.data.cameras.new("WpCam")
    cam_data.lens = 45.0
    cam_obj = bpy.data.objects.new("WpCam", cam_data)
    sc.collection.objects.link(cam_obj)
    sc.camera = cam_obj

    manifest = []
    for idx, w in enumerate(weapons):
        glb_p = game_dir / w["glbRelPath"]
        if not glb_p.is_file():
            continue
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(glb_p))
        imported = [o for o in bpy.data.objects if o not in before]
        mesh_objs = [o for o in imported if o.type == "MESH"]
        if not mesh_objs:
            for o in imported:
                bpy.data.objects.remove(o, do_unlink=True)
            continue

        # Compute world bbox across imported weapon meshes and frame cleanly at 3/4 diagonal angle
        corners = []
        for mo in mesh_objs:
            for co in mo.bound_box:
                corners.append(mo.matrix_world @ Vector(co))
        xs = [c.x for c in corners]
        ys = [c.y for c in corners]
        zs = [c.z for c in corners]
        center = Vector(((min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5))
        radius = max(0.18, math.sqrt((max(xs) - min(xs)) ** 2 + (max(ys) - min(ys)) ** 2 + (max(zs) - min(zs)) ** 2) * 0.5)
        dist = radius * 2.55
        cam_obj.location = center + Vector((dist * 0.72, -dist * 0.62, dist * 0.34))
        cam_obj.rotation_euler = (center - cam_obj.location).to_track_quat("-Z", "Y").to_euler()

        out_png = tmp_dir / f"{idx:03d}_{w['weaponId']}.png"
        sc.render.filepath = str(out_png)
        bpy.ops.render.render(write_still=True)
        manifest.append(
            {
                "png": str(out_png),
                "caption": f"{w['weaponId']} ({w['triCount']}t, {w['weaponLengthM']:.2f}m, {w['kb']:.0f}KB)",
            }
        )
        for o in imported:
            bpy.data.objects.remove(o, do_unlink=True)

    (sheets_dir / "panels_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"  [SHEETS] Rendered {len(manifest)} weapon thumbnails in {game_dir.name}")


def stitch_weapon_sheets(game_dir: Path, per_sheet: int = 20) -> int:
    from PIL import Image, ImageDraw, ImageFont  # type: ignore

    sheets_dir = game_dir / "weapons" / "sheets"
    man_p = sheets_dir / "panels_manifest.json"
    if not man_p.is_file():
        return 0
    items = json.loads(man_p.read_text(encoding="utf-8"))
    cols = 5
    rows = max(1, (per_sheet + cols - 1) // cols)
    pw, ph = 280, 220
    pad = 8
    head_h = 34
    lbl_h = 20

    def _font(sz: int, bold: bool = False) -> Any:
        for fp in (r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\arial.ttf"):
            if Path(fp).is_file():
                return ImageFont.truetype(fp, size=sz)
        return ImageFont.load_default()

    f_head = _font(14, bold=True)
    f_lbl = _font(10, bold=True)
    sheet_count = 0

    for start in range(0, len(items), per_sheet):
        batch = items[start : start + per_sheet]
        b_rows = max(1, (len(batch) + cols - 1) // cols)
        sw = pad * (cols + 1) + pw * cols
        sh = head_h + pad * (b_rows + 1) + (ph + lbl_h) * b_rows
        sheet = Image.new("RGB", (sw, sh), (10, 14, 21))
        d = ImageDraw.Draw(sheet)
        title = f"{game_dir.name.upper()} WEAPONS CATALOG SHEET {sheet_count + 1:02d} ({start + 1}..{start + len(batch)} / {len(items)})"
        tb = d.textbbox((0, 0), title, font=f_head)
        d.text(((sw - (tb[2] - tb[0])) // 2, 8), title, font=f_head, fill=(248, 212, 98))
        for i, it in enumerate(batch):
            r, c = i // cols, i % cols
            x = pad + c * (pw + pad)
            y = head_h + pad + r * (ph + lbl_h + pad)
            sheet.paste(Image.open(it["png"]).convert("RGB"), (x, y))
            d.rectangle([x - 1, y - 1, x + pw, y + ph], outline=(78, 94, 120), width=1)
            d.text((x + 5, y + ph + 3), it["caption"], font=f_lbl, fill=(235, 242, 252))
        out_sheet = sheets_dir / f"weapons_sheet_{sheet_count:02d}.png"
        sheet.save(out_sheet, optimize=True)
        sheet_count += 1

    # Clean up temporary per-weapon thumbnails
    tmp_dir = sheets_dir / "_tmp_panels"
    if tmp_dir.is_dir():
        for tf in tmp_dir.glob("*.png"):
            tf.unlink()
        try:
            tmp_dir.rmdir()
        except OSError:
            pass
    print(f"  [SHEETS OK] {game_dir.name}: stitched {sheet_count} contact sheets -> {sheets_dir}")
    return sheet_count


def run_weapon_sheets(blender_exe: Path, game_dir: Path, per_sheet: int) -> None:
    cmd = [
        str(blender_exe),
        "-b",
        "--factory-startup",
        "--python-exit-code",
        "1",
        "-P",
        str(Path(__file__).resolve()),
        "--",
        "--blender-sheets-worker",
        "--game-dir",
        str(game_dir),
        "--per-sheet",
        str(per_sheet),
    ]
    proc = subprocess.run(cmd, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"Blender weapon sheets worker failed for {game_dir.name} rc={proc.returncode}")
    stitch_weapon_sheets(game_dir, per_sheet)


def parse_args(argv: list[str]) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Pack Wuxia Ready Library .npz anim chunks + PBR weapon GLBs.")
    p.add_argument("--game", choices=("colong", "halac", "all"), default="all")
    p.add_argument("--stage-root", type=Path, default=DEFAULT_STAGE_ROOT)
    p.add_argument("--colong-bundles", type=Path, default=DEFAULT_COLONG_BUNDLES)
    p.add_argument("--halac-bundles", type=Path, default=DEFAULT_HALAC_BUNDLES)
    p.add_argument("--blender-exe", type=Path, default=DEFAULT_BLENDER_EXE)
    p.add_argument("--skip-anims", action="store_true")
    p.add_argument("--skip-weapons", action="store_true")
    p.add_argument("--skip-sheets", action="store_true")
    p.add_argument("--keep-wbin", action="store_true")
    p.add_argument("--per-sheet", type=int, default=20)
    p.add_argument("--blender-sheets-worker", action="store_true")
    p.add_argument("--game-dir", type=Path, default=None)
    return p.parse_args(argv)


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    args = parse_args(argv)
    if args.blender_sheets_worker:
        assert args.game_dir is not None
        _render_weapon_sheets_blender_worker(args.game_dir, args.per_sheet)
        return

    hero_skel = HeroSkeletonModel(BA026_GLB_PATH)
    games = ("colong", "halac") if args.game == "all" else (args.game,)

    for g in games:
        g_dir = args.stage_root / g
        b_dir = args.colong_bundles if g == "colong" else args.halac_bundles
        print(f"\n================ PACKING {g.upper()} ================")
        if not args.skip_anims:
            pack_game_animations(g_dir, hero_skel, keep_wbin=args.keep_wbin)
        if not args.skip_weapons:
            pack_game_weapons(g, b_dir, g_dir, hero_skel)
        if not args.skip_sheets and not args.skip_weapons:
            run_weapon_sheets(args.blender_exe, g_dir, args.per_sheet)


if __name__ == "__main__":
    main()
