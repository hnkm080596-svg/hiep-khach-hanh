"""Zero-Unity / Zero-GPU / Zero-Blender pure-Python Wuxia kit builder.

Reads the Wuxia Ready Library (.npz anim chunks + anims_index.json +
weapons_catalog.json + timelines_catalog.json + prefabs_catalog.json + vfx/)
and assembles:
  1. Shared bone-only Hero animation pack GLB (<= 1.2 MB, 100% compatible with
     both vo_mon_nam_ba026.glb and vo_mon_nu_dd001.glb, Bip001 Pelvis grounded
     with minFootY = 0.155 m and Pelvis.z >= -0.015, optional smoothstep SLERP
     recovery blend back into combat_idle f00).
  2. Calibrated weapon GLB copy + metadata.
  3. Sliced VFX texture/mesh package from timelines_catalog.json + prefabs_catalog.json.
  4. 240-FPS (0.1f SLERP) forward-kinematics 3D blade-arc trace JSON in Three.js
     Hero-local space (+X=Hero Left, +Y=Up, +Z=Forward) for exact VFX alignment.

Usage:
  python scripts/proto/build_kit_from_cloud_library.py --spec kit_spec.json
  python scripts/proto/build_kit_from_cloud_library.py --verify-nhien-moc-parity
"""

from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import struct
import sys
from pathlib import Path
from typing import Any

import numpy as np

# Reuse exact quaternion & hero-skeleton math from sibling packer
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pack_wuxia_weapons_and_anims import (  # noqa: E402
    BA026_GLB_PATH,
    DEFAULT_STAGE_ROOT,
    GROUND_MAX_PELVIS_UP_M,
    GROUND_TARGET_FOOT_Y,
    HeroSkeletonModel,
    load_glb_json,
    quat_conj,
    quat_mul_batch,
    quat_rotate_vec_batch,
)

MAX_ANIM_PACK_BYTES = 1200 * 1024


# ============================================================================
# QUATERNION SLERP & FULL-BODY FK FOR 240-FPS BLADE-ARC TRACING
# ============================================================================

def slerp_quat(q0: np.ndarray, q1: np.ndarray, t: float) -> np.ndarray:
    """Shortest-arc SLERP between two unit xyzw quaternions."""
    a = q0.astype(np.float64)
    b = q1.astype(np.float64)
    dot = float(np.dot(a, b))
    if dot < 0.0:
        b = -b
        dot = -dot
    if dot > 0.9995:
        out = a + t * (b - a)
        return out / max(1e-8, float(np.linalg.norm(out)))
    dot = min(1.0, max(-1.0, dot))
    theta = math.acos(dot)
    sin_t = math.sin(theta)
    w0 = math.sin((1.0 - t) * theta) / sin_t
    w1 = math.sin(t * theta) / sin_t
    out = w0 * a + w1 * b
    return out / max(1e-8, float(np.linalg.norm(out)))


def slerp_quat_batch(q0: np.ndarray, q1: np.ndarray, t: np.ndarray) -> np.ndarray:
    """Vectorized shortest-arc SLERP between [..., 4] unit xyzw arrays with scalar/array t."""
    dot = np.sum(q0 * q1, axis=-1, keepdims=True)
    b = np.where(dot < 0.0, -q1, q1)
    dot = np.clip(np.abs(dot), 0.0, 1.0)
    t_arr = np.asarray(t, dtype=np.float64)
    if t_arr.ndim == q0.ndim - 1:
        t_arr = t_arr[..., None]
    theta = np.arccos(dot)
    sin_t = np.sin(theta)
    near = sin_t < 1e-4
    safe_sin = np.where(near, 1.0, sin_t)
    w0 = np.where(near, 1.0 - t_arr, np.sin((1.0 - t_arr) * theta) / safe_sin)
    w1 = np.where(near, t_arr, np.sin(t_arr * theta) / safe_sin)
    out = w0 * q0 + w1 * b
    n = np.linalg.norm(out, axis=-1, keepdims=True)
    return out / np.where(n < 1e-8, 1.0, n)


def _hemisphere_fix_1d(qs: np.ndarray) -> np.ndarray:
    out = qs.copy()
    for k in range(1, len(out)):
        if float(np.dot(out[k - 1], out[k])) < 0.0:
            out[k] = -out[k]
    return out


def _chain_to_node(skel: HeroSkeletonModel, target_idx: int) -> list[int]:
    chain = []
    cur = target_idx
    while cur >= 0 and cur != skel.pelvis_idx:
        chain.append(cur)
        cur = skel.parent[cur]
    chain.append(skel.pelvis_idx)
    chain.reverse()
    return chain


def eval_node_world_pos_rot(
    skel: HeroSkeletonModel,
    chain: list[int],
    n_frames: int,
    pelvis_trans: np.ndarray,
    bone_quats_by_idx: dict[int, np.ndarray],
) -> tuple[np.ndarray, np.ndarray]:
    """Vectorized FK for any bone chain starting at Bip001 Pelvis -> [F, 3] pos, [F, 4] rot."""
    pos = np.broadcast_to(skel.world_m[skel.bip_idx, :3, 3], (n_frames, 3)).copy()
    rot = np.broadcast_to(skel.world_r[skel.bip_idx], (n_frames, 4)).copy()
    ws = skel.bip_world_scale
    for bi in chain:
        lt = (pelvis_trans if bi == skel.pelvis_idx else np.broadcast_to(skel.local_t[bi], (n_frames, 3))) * ws
        pos = pos + quat_rotate_vec_batch(rot, lt)
        lr = bone_quats_by_idx.get(bi)
        if lr is None:
            lr = np.broadcast_to(skel.local_r[bi], (n_frames, 4))
        rot = quat_mul_batch(rot, lr)
    return pos, rot


def compute_240fps_blade_trace(
    skel: HeroSkeletonModel,
    clip_name: str,
    n_frames: int,
    fps: int,
    pelvis_trans: np.ndarray,
    bone_quats_by_idx: dict[int, np.ndarray],
    guard_pos_har: np.ndarray,
    tip_pos_har: np.ndarray,
) -> dict[str, Any]:
    """Compute exact 240-FPS (0.1f SLERP) 3D blade-arc trajectory in Three.js Hero-local space."""
    har_chain = _chain_to_node(skel, skel.ha_hand_r_idx)
    shldr_idx = skel.name_to_idx.get("Bip001 R UpperArm", skel.r_hand_idx)
    shldr_chain = _chain_to_node(skel, shldr_idx)
    mid_pos_har = 0.5 * (guard_pos_har + tip_pos_har)

    sub = 10  # 10x sub-frame -> 240 FPS on 24 FPS clips!
    n_sub = (n_frames - 1) * sub + 1
    fs = np.linspace(0.0, float(n_frames - 1), n_sub)
    k0 = np.clip(np.floor(fs).astype(np.int32), 0, n_frames - 1)
    k1 = np.clip(k0 + 1, 0, n_frames - 1)
    frac = (fs - k0).astype(np.float64)

    # Interpolate Pelvis translation + relevant chain bone quaternions to 240 FPS
    ptrans_sub = pelvis_trans[k0] * (1.0 - frac[:, None]) + pelvis_trans[k1] * frac[:, None]
    needed_bones = set(har_chain) | set(shldr_chain)
    q_sub_map: dict[int, np.ndarray] = {}
    for bi in needed_bones:
        if bi in bone_quats_by_idx:
            q_arr = bone_quats_by_idx[bi]
            q_sub_map[bi] = slerp_quat_batch(q_arr[k0], q_arr[k1], frac)

    har_pos, har_rot = eval_node_world_pos_rot(skel, har_chain, n_sub, ptrans_sub, q_sub_map)
    shldr_pos, _ = eval_node_world_pos_rot(skel, shldr_chain, n_sub, ptrans_sub, q_sub_map)

    hilts = har_pos + quat_rotate_vec_batch(har_rot, np.broadcast_to(guard_pos_har, (n_sub, 3)))
    tips = har_pos + quat_rotate_vec_batch(har_rot, np.broadcast_to(tip_pos_har, (n_sub, 3)))
    mids = har_pos + quat_rotate_vec_batch(har_rot, np.broadcast_to(mid_pos_har, (n_sub, 3)))

    speeds = np.zeros(n_sub, dtype=np.float64)
    speeds[1:] = np.linalg.norm(tips[1:] - tips[:-1], axis=1) * sub
    max_spd = float(np.max(speeds)) if n_sub > 1 else 0.0
    peak_i = int(np.argmax(speeds))

    # Detect all high-velocity bursts
    bursts = []
    in_b = False
    b_start = 0
    b_hi_th = max(1.1, max_spd * 0.35)
    b_lo_th = max(0.8, max_spd * 0.25)
    for i in range(n_sub):
        if speeds[i] >= b_hi_th and not in_b:
            in_b = True
            b_start = max(0, i - 1)
        elif in_b and (speeds[i] < b_lo_th or i == n_sub - 1):
            in_b = False
            if i - b_start >= 3:
                bp = b_start + int(np.argmax(speeds[b_start : i + 1]))
                bursts.append([round(float(fs[b_start]), 1), round(float(fs[bp]), 1), round(float(fs[i]), 1), round(float(speeds[bp]), 2)])

    # Isolate active front-hemisphere (Fwd >= 0) cutting window around peak speed
    thresh = max(0.85, max_spd * 0.28)
    lo_i = peak_i
    while lo_i > 0 and speeds[lo_i] >= thresh:
        lo_i -= 1
    hi_i = peak_i
    while hi_i < n_sub - 1 and speeds[hi_i + 1] >= thresh:
        hi_i += 1
    front_idxs = [i for i in range(lo_i, hi_i + 1) if tips[i, 2] >= 0.0]
    if len(front_idxs) >= 3:
        lo_i, hi_i = front_idxs[0], front_idxs[-1]

    pts_t = tips[lo_i : hi_i + 1]
    pts_h = hilts[lo_i : hi_i + 1]
    pts_m = mids[lo_i : hi_i + 1]
    pts_sh = shldr_pos[lo_i : hi_i + 1]
    pivot = 0.5 * (np.mean(pts_h, axis=0) + np.mean(pts_sh, axis=0))

    ang_mom = np.zeros(3, dtype=np.float64)
    for k in range(len(pts_t) - 1):
        ang_mom += np.cross(pts_t[k] - pivot, pts_t[k + 1] - pivot)
    ccw_above = float(ang_mom[1]) >= 0.0
    n_len = float(np.linalg.norm(ang_mom))
    n_up = (ang_mom / n_len) if n_len > 1e-8 else np.array([0.0, 1.0, 0.0])
    if n_up[1] < 0.0:
        n_up = -n_up

    roll_deg = math.degrees(math.asin(max(-1.0, min(1.0, float(-n_up[0])))))
    pitch_deg = math.degrees(math.atan2(float(n_up[2]), float(n_up[1])))
    pr, rr = math.radians(pitch_deg), math.radians(roll_deg)
    r_x = np.array([[1.0, 0.0, 0.0], [0.0, math.cos(pr), -math.sin(pr)], [0.0, math.sin(pr), math.cos(pr)]])
    r_z = np.array([[math.cos(rr), -math.sin(rr), 0.0], [math.sin(rr), math.cos(rr), 0.0], [0.0, 0.0, 1.0]])
    r_inv = (r_x @ r_z).T

    def yaw_deg(vec3: np.ndarray) -> float:
        return math.degrees(math.atan2(float(vec3[0]), float(vec3[2])))

    rel_in_plane = (pts_t - pivot) @ r_inv.T
    yaws = [yaw_deg(v) for v in rel_in_plane]
    front_peak_k = min(range(len(yaws)), key=lambda idx: abs(yaws[idx]))
    r_tip = float(np.mean(np.linalg.norm(pts_t - pivot, axis=1)))
    r_mid = float(np.mean(np.linalg.norm(pts_m - pivot, axis=1)))

    sy, py, ey = yaws[0], yaws[front_peak_k], yaws[-1]
    clamp_s = max(-58.0, min(58.0, sy * 0.52))
    clamp_e = max(-58.0, min(58.0, ey * 0.56))

    return {
        "action": clip_name,
        "animFrames": n_frames,
        "fps": fps,
        "cutStartFrame": round(float(fs[lo_i]), 1),
        "cutPeakFrame": round(float(fs[lo_i + front_peak_k]), 1),
        "cutEndFrame": round(float(fs[hi_i]), 1),
        "peakSpeedMPerFrame": round(max_spd, 2),
        "bursts": bursts,
        "sweepDir": "R->L (CCW, rotSpeedRad > 0)" if ccw_above else "L->R (CW, rotSpeedRad < 0)",
        "pivotLocalOffsetRightUpFwd": [round(float(-pivot[0]), 3), round(float(pivot[1]), 3), round(float(pivot[2]), 3)],
        "pivotThreeLeftUpFwd": [round(float(pivot[0]), 3), round(float(pivot[1]), 3), round(float(pivot[2]), 3)],
        "bladeTipRadiusM": round(r_tip, 3),
        "bladeMidRadiusM": round(r_mid, 3),
        "tiltDegYXZ": [round(pitch_deg, 1), 0.0, round(roll_deg, 1)],
        "inPlaneYawDeg": {"start": round(sy, 1), "peak": round(py, 1), "end": round(ey, 1)},
        "recommendedCrescentYawDeg": {"start": round(clamp_s, 1), "end": round(clamp_e, 1)},
    }


# ============================================================================
# NPZ CHUNK LOADER & CLIP SLICER / RESAMPLER / IDLE RECOVERY BLENDER
# ============================================================================

class CloudAnimLibraryReader:
    """Lazy-cached reader for Wuxia Ready Library .npz animation chunks."""

    def __init__(self, library_root: Path) -> None:
        self.library_root = library_root
        self._indices: dict[str, dict[str, Any]] = {}
        self._chunk_cache: dict[tuple[str, str], Any] = {}

    def get_index(self, game: str) -> dict[str, Any]:
        if game not in self._indices:
            p = self.library_root / game / "anims_index.json"
            if not p.is_file():
                raise FileNotFoundError(f"Missing anims_index.json: {p}")
            self._indices[game] = json.loads(p.read_text(encoding="utf-8"))
        return self._indices[game]

    def load_clip(self, game: str, clip_name: str) -> dict[str, Any]:
        idx = self.get_index(game)
        meta = idx["clips"].get(clip_name)
        if meta is None:
            # Case-insensitive fallback
            cl = clip_name.lower()
            for k, v in idx["clips"].items():
                if k.lower() == cl:
                    meta = v
                    clip_name = k
                    break
        if meta is None:
            raise KeyError(f"Clip '{clip_name}' not found in {game}/anims_index.json")

        chunk_name = str(meta["chunk"])
        ci = int(meta["clipIdx"])
        ck = (game, chunk_name)
        if ck not in self._chunk_cache:
            npz_rel = str(idx.get("npzDir") or "anims_chunks")
            npz_p = self.library_root / game / npz_rel / f"{chunk_name}.npz"
            if not npz_p.is_file():
                alt = self.library_root / game / "anims" / f"{chunk_name}.npz"
                if alt.is_file():
                    npz_p = alt
            self._chunk_cache[ck] = np.load(npz_p, allow_pickle=False)
        npz = self._chunk_cache[ck]

        hero_bones = [str(x) for x in npz["hero_bones"]]
        bone_ids = npz[f"c{ci}_bones"].astype(np.int32)
        rots_i16 = npz[f"c{ci}_rots"]  # [F, A, 4]
        rots = rots_i16.astype(np.float64) / 32767.0
        norms = np.linalg.norm(rots, axis=-1, keepdims=True)
        rots /= np.where(norms < 1e-8, 1.0, norms)
        pelv_dy_raw = npz[f"c{ci}_pelvis_dy_raw"].astype(np.float64)
        pelv_trans = npz[f"c{ci}_pelvis_trans"].astype(np.float64)

        bone_quats: dict[str, np.ndarray] = {}
        for ai, h_bi in enumerate(bone_ids):
            bn = hero_bones[int(h_bi)]
            bone_quats[bn] = rots[:, ai, :].copy()

        return {
            "clipName": clip_name,
            "frames": int(rots.shape[0]),
            "fps": 24,
            "boneQuats": bone_quats,
            "pelvisDyRaw": pelv_dy_raw,
            "pelvisTrans": pelv_trans,
            "meta": meta,
        }


def _is_pruned_secondary_cloth(bname: str) -> bool:
    bl = bname.lower()
    return ("cloth" in bl) or ("scarf_" in bl) or ("rope_" in bl)


def _is_quat_nearly_constant(qs: np.ndarray, thresh_deg: float) -> bool:
    if len(qs) <= 1:
        return True
    cos_t = math.cos(math.radians(thresh_deg) * 0.5)
    dots = np.abs(qs @ qs[0])
    return bool(np.all(dots >= cos_t))


def _slice_and_prepare_clip(
    skel: HeroSkeletonModel,
    raw_clip: dict[str, Any],
    clip_spec: dict[str, Any],
    idle_pose0: tuple[np.ndarray, dict[int, np.ndarray]] | None,
) -> dict[str, Any]:
    src_nf = int(raw_clip["frames"])
    out_fps = int(clip_spec.get("fps", 24))
    start_f = float(clip_spec.get("startFrame", 0))
    if "frames" in clip_spec and clip_spec["frames"] is not None:
        out_nf = int(clip_spec["frames"])
    elif "endFrame" in clip_spec and clip_spec["endFrame"] is not None:
        out_nf = max(1, int(clip_spec["endFrame"]) - int(start_f) + 1)
    else:
        out_nf = max(1, src_nf - int(start_f))
    is_loop = bool(clip_spec.get("loop", False))
    ground_anchor = bool(clip_spec.get("groundAnchor", True))

    # Build exact 24 FPS source sample timestamps for each output frame
    step_24 = 24.0 / float(max(1, out_fps))
    src_times = np.array([start_f + k * step_24 for k in range(out_nf)], dtype=np.float64)
    if is_loop and src_nf > 1:
        src_times = np.mod(src_times, float(src_nf - 1))
    else:
        src_times = np.clip(src_times, 0.0, float(src_nf - 1))

    k0 = np.clip(np.floor(src_times).astype(np.int32), 0, src_nf - 1)
    k1 = np.clip(k0 + 1, 0, src_nf - 1)
    frac = src_times - k0

    # Sample bone rotations (keyed by hero_skel node index)
    bone_q_by_idx: dict[int, np.ndarray] = {}
    for bn, q_arr in raw_clip["boneQuats"].items():
        if bn not in skel.name_to_idx or bn == "Bip001":
            continue
        h_idx = skel.name_to_idx[bn]
        qs = slerp_quat_batch(q_arr[k0], q_arr[k1], frac)
        bone_q_by_idx[h_idx] = _hemisphere_fix_1d(qs)

    raw_dy = raw_clip["pelvisDyRaw"][k0] * (1.0 - frac) + raw_clip["pelvisDyRaw"][k1] * frac

    # Loop 3-frame seamless end-to-start crossfade (matching BakeNhienMocSaberAnims.cs!)
    if is_loop and out_nf >= 4:
        for b, w in ((1, 1.0), (2, 0.55), (3, 0.22)):
            idx = out_nf - b
            raw_dy[idx] = raw_dy[idx] * (1.0 - w) + raw_dy[0] * w
            for h_idx, qs in bone_q_by_idx.items():
                qs[idx] = slerp_quat(qs[idx], qs[0], w)
        for h_idx in bone_q_by_idx:
            bone_q_by_idx[h_idx] = _hemisphere_fix_1d(bone_q_by_idx[h_idx])

    # Exact per-slice armature-local FK ground-foot anchoring (matches hero_anim_thieu_lam_dao.glb to <= 0.0002 m!)
    if ground_anchor:
        if is_loop:
            rel_dy = raw_dy - raw_dy[0]
            raw_ptrans = skel.world_dy_to_pelvis_local_trans(rel_dy)
            foot_y_raw = skel.eval_armature_min_foot_y(out_nf, raw_ptrans, bone_q_by_idx)
            sfz = np.sort(foot_y_raw)
            p10_foot_y = float(sfz[max(0, int(len(sfz) * 0.10))])
            floor_shift = max(0.0, p10_foot_y - GROUND_TARGET_FOOT_Y)
            if p10_foot_y < 0.130:
                floor_shift = p10_foot_y - 0.145
            grounded_dy = np.minimum(rel_dy - floor_shift, GROUND_MAX_PELVIS_UP_M)
        else:
            raw_ptrans = skel.world_dy_to_pelvis_local_trans(raw_dy)
            foot_y_raw = skel.eval_armature_min_foot_y(out_nf, raw_ptrans, bone_q_by_idx)
            sfz = np.sort(foot_y_raw)
            p10_foot_y = float(sfz[max(0, int(len(sfz) * 0.10))])
            floor_shift = p10_foot_y - GROUND_TARGET_FOOT_Y
            grounded_dy = np.minimum(raw_dy - floor_shift, GROUND_MAX_PELVIS_UP_M)
        pelvis_trans = skel.world_dy_to_pelvis_local_trans(grounded_dy)
    else:
        pelvis_trans = skel.world_dy_to_pelvis_local_trans(raw_dy)

    # Optional smoothstep SLERP recovery blend back into combat_idle f00 (zero pop!)
    b_start_opt = clip_spec.get("blendToIdleFromFrame")
    if b_start_opt is not None and idle_pose0 is not None:
        idle_ptrans0, idle_q0_map = idle_pose0
        b_start = min(int(b_start_opt), out_nf - 2)
        span = max(1, (out_nf - 1) - b_start)
        # Ensure every idle-animated bone exists in bone_q_by_idx
        for h_idx in idle_q0_map:
            if h_idx not in bone_q_by_idx:
                bone_q_by_idx[h_idx] = np.broadcast_to(skel.local_r[h_idx], (out_nf, 4)).copy()

        anchor_ptrans = pelvis_trans[b_start].copy()
        anchor_qs = {h_idx: qs[b_start].copy() for h_idx, qs in bone_q_by_idx.items()}
        for k in range(b_start + 1, out_nf):
            u = (k - b_start) / float(span)
            w = 1.0 if k == out_nf - 1 else (u * u * (3.0 - 2.0 * u))
            for h_idx, qs in bone_q_by_idx.items():
                q_tgt = idle_q0_map.get(h_idx, skel.local_r[h_idx])
                q_bl = slerp_quat(anchor_qs[h_idx], q_tgt, w)
                if k > 0 and float(np.dot(qs[k - 1], q_bl)) < 0.0:
                    q_bl = -q_bl
                qs[k] = q_bl
            p_lerp = anchor_ptrans * (1.0 - w) + idle_ptrans0 * w
            if k < out_nf - 1:
                single_q = {hi: qs[k : k + 1] for hi, qs in bone_q_by_idx.items()}
                fz = float(skel.eval_armature_min_foot_y(1, p_lerp[None, :], single_q)[0])
                dz_w = float((skel.bip_world_rot_m @ (p_lerp - skel.local_t[skel.pelvis_idx]))[1])
                corr = (GROUND_TARGET_FOOT_Y - fz) * math.sin(math.pi * w)
                dz_corr = min(GROUND_MAX_PELVIS_UP_M, dz_w + corr)
                p_lerp = skel.world_dy_to_pelvis_local_trans(np.array([dz_corr]))[0]
            pelvis_trans[k] = p_lerp

    # Prune ba026-only secondary cloth chains & nearly-constant fingers (exact _prune_anim_pack_glb_in_place parity)
    pruned_q: dict[int, np.ndarray] = {}
    for h_idx, qs in bone_q_by_idx.items():
        bn = skel.node_names[h_idx]
        if bn == "Bip001" or _is_pruned_secondary_cloth(bn):
            continue
        # Drop completely static rest-pose bones (< 0.4 deg from rest)
        rest_q = skel.local_r[h_idx]
        if float(np.min(np.abs(qs @ rest_q))) >= math.cos(math.radians(0.4) * 0.5):
            continue
        if "finger" in bn.lower() and _is_quat_nearly_constant(qs, 3.0):
            continue
        pruned_q[h_idx] = _hemisphere_fix_1d(qs)

    times = np.array([k / float(out_fps) for k in range(out_nf)], dtype=np.float32)
    return {
        "action": str(clip_spec["action"]),
        "frames": out_nf,
        "fps": out_fps,
        "times": times,
        "pelvisTrans": pelvis_trans.astype(np.float32),
        "boneQuats": pruned_q,
        "fullBoneQuats": bone_q_by_idx,
    }


# ============================================================================
# PURE-PYTHON BONE-ONLY HERO ANIMATION PACK GLB WRITER (<= 1.2 MB)
# ============================================================================

def write_bone_only_anim_pack_glb(
    hero_glb: Path,
    prepared_clips: list[dict[str, Any]],
    out_path: Path,
) -> dict[str, Any]:
    """Assemble a clean bone-only glTF 2.0 animation pack GLB directly from vo_mon_nam_ba026.glb skeleton."""
    raw_h = hero_glb.read_bytes()
    jlen_h = struct.unpack_from("<I", raw_h, 12)[0]
    h_gltf = json.loads(raw_h[20 : 20 + jlen_h].decode("utf-8"))
    h_bin = raw_h[20 + jlen_h + 8 :]

    # Copy skeleton node list cleanly (strip original mesh/skin refs, attach 1-tri carrier mesh)
    nodes: list[dict[str, Any]] = []
    for nd in h_gltf["nodes"]:
        nc = {k: v for k, v in nd.items() if k not in ("mesh", "skin")}
        nodes.append(nc)

    # Extract original skin joints + inverseBindMatrices from vo_mon_nam_ba026.glb
    h_skin = h_gltf["skins"][0]
    joint_nodes = list(h_skin["joints"])
    ibm_acc_old = h_gltf["accessors"][h_skin["inverseBindMatrices"]]
    ibm_bv_old = h_gltf["bufferViews"][ibm_acc_old["bufferView"]]
    ibm_off = ibm_bv_old.get("byteOffset", 0) + ibm_acc_old.get("byteOffset", 0)
    ibm_bytes = h_bin[ibm_off : ibm_off + ibm_acc_old["count"] * 64]

    bin_buf = bytearray()
    bvs: list[dict[str, Any]] = []
    accs: list[dict[str, Any]] = []
    dedup_bv: dict[bytes, int] = {}
    dedup_time_acc: dict[bytes, int] = {}

    def add_bv(data: bytes) -> int:
        if data in dedup_bv:
            return dedup_bv[data]
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        off = len(bin_buf)
        bin_buf.extend(data)
        idx = len(bvs)
        bvs.append({"buffer": 0, "byteOffset": off, "byteLength": len(data)})
        dedup_bv[data] = idx
        return idx

    def add_acc(data: bytes, count: int, atype: str, ctype: int, mn: list[float] | None = None, mx: list[float] | None = None) -> int:
        if atype == "SCALAR" and ctype == 5126 and data in dedup_time_acc:
            return dedup_time_acc[data]
        bv_i = add_bv(data)
        entry: dict[str, Any] = {"bufferView": bv_i, "componentType": ctype, "count": count, "type": atype}
        if mn is not None:
            entry["min"] = mn
        if mx is not None:
            entry["max"] = mx
        idx = len(accs)
        accs.append(entry)
        if atype == "SCALAR" and ctype == 5126:
            dedup_time_acc[data] = idx
        return idx

    # Dummy 1-triangle skin carrier mesh (matches Blender-exported bone-only pack structure)
    pos_acc = add_acc(
        np.array([[0.0, 0.0, 0.0], [0.001, 0.0, 0.0], [0.0, 0.001, 0.0]], dtype=np.float32).tobytes(),
        3, "VEC3", 5126, [0.0, 0.0, 0.0], [0.001, 0.001, 0.0],
    )
    jnt_acc = add_acc(np.zeros((3, 4), dtype=np.uint16).tobytes(), 3, "VEC4", 5123)
    wgt_acc = add_acc(
        np.array([[1.0, 0.0, 0.0, 0.0], [1.0, 0.0, 0.0, 0.0], [1.0, 0.0, 0.0, 0.0]], dtype=np.float32).tobytes(),
        3, "VEC4", 5126,
    )
    idx_acc = add_acc(np.array([0, 1, 2], dtype=np.uint16).tobytes(), 3, "SCALAR", 5123)
    ibm_acc = add_acc(ibm_bytes, len(joint_nodes), "MAT4", 5126)

    carrier_node_idx = len(nodes)
    nodes.append({"name": "anim_pack_skin_carrier", "mesh": 0, "skin": 0})
    scene_roots = list(h_gltf["scenes"][h_gltf.get("scene", 0)]["nodes"])
    if carrier_node_idx not in scene_roots:
        scene_roots.append(carrier_node_idx)

    pelvis_node_idx = next(i for i, n in enumerate(nodes) if n.get("name") == "Bip001 Pelvis")

    animations = []
    clip_summary = {}
    for cl in prepared_clips:
        times = cl["times"]
        t_acc = add_acc(times.tobytes(), len(times), "SCALAR", 5126, [float(times[0])], [float(times[-1])])
        samplers = []
        channels = []

        # Bip001 Pelvis translation channel (ONLY translation channel in entire pack!)
        ptrans = cl["pelvisTrans"].astype(np.float32)
        p_out = add_acc(ptrans.tobytes(), len(times), "VEC3", 5126)
        samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": p_out})
        channels.append({"sampler": len(samplers) - 1, "target": {"node": pelvis_node_idx, "path": "translation"}})

        # Rotation channels for all active pruned bones
        for h_idx in sorted(cl["boneQuats"].keys()):
            qs = cl["boneQuats"][h_idx].astype(np.float32)
            r_out = add_acc(qs.tobytes(), len(times), "VEC4", 5126)
            samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": r_out})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": int(h_idx), "path": "rotation"}})

        animations.append({"name": cl["action"], "channels": channels, "samplers": samplers})
        zs = ptrans[:, 2]
        clip_summary[cl["action"]] = {
            "frames": int(len(times)),
            "durationSec": round(float(times[-1]), 4),
            "channels": len(channels),
            "pelvisMinZ": round(float(np.min(zs)), 4),
            "pelvisMaxZ": round(float(np.max(zs)), 4),
        }

    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    gltf = {
        "asset": {"version": "2.0", "generator": "build_kit_from_cloud_library"},
        "scene": 0,
        "scenes": [{"nodes": scene_roots}],
        "nodes": nodes,
        "meshes": [
            {
                "name": "anim_pack_skin_carrier",
                "primitives": [
                    {
                        "attributes": {"POSITION": pos_acc, "JOINTS_0": jnt_acc, "WEIGHTS_0": wgt_acc},
                        "indices": idx_acc,
                        "mode": 4,
                    }
                ],
            }
        ],
        "skins": [{"joints": joint_nodes, "inverseBindMatrices": ibm_acc}],
        "animations": animations,
        "accessors": accs,
        "bufferViews": bvs,
        "buffers": [{"byteLength": len(bin_buf)}],
    }

    jbytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(jbytes) % 4 != 0:
        jbytes += b" "

    total = 12 + 8 + len(jbytes) + 8 + len(bin_buf)
    if total > MAX_ANIM_PACK_BYTES:
        raise RuntimeError(f"Assembled anim pack exceeds 1.2 MB budget: {total} > {MAX_ANIM_PACK_BYTES}")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<II", len(jbytes), 0x4E4F534A))
        f.write(jbytes)
        f.write(struct.pack("<II", len(bin_buf), 0x004E4942))
        f.write(bin_buf)

    return {"bytes": total, "kb": round(total / 1024.0, 1), "clips": clip_summary}


# ============================================================================
# VFX SLICER FROM TIMELINES_CATALOG + PREFABS_CATALOG
# ============================================================================

def slice_vfx_package(library_root: Path, vfx_spec: dict[str, Any]) -> dict[str, Any]:
    game = str(vfx_spec["game"])
    g_dir = library_root / game
    tl_path = g_dir / "timelines_catalog.json"
    pf_path = g_dir / "prefabs_catalog.json"
    out_dir = Path(vfx_spec["outDir"])
    out_dir.mkdir(parents=True, exist_ok=True)

    wanted_tls = {str(x).lower() for x in vfx_spec.get("timelines", [])}
    wanted_prefabs: set[str] = {str(x).lower() for x in vfx_spec.get("prefabs", [])}
    matched_tls = []

    if tl_path.is_file() and wanted_tls:
        tl_data = json.loads(tl_path.read_text(encoding="utf-8"))
        tl_items = tl_data.get("timelines", tl_data if isinstance(tl_data, list) else tl_data.values())
        if isinstance(tl_items, dict):
            tl_items = list(tl_items.values())
        for item in tl_items:
            if not isinstance(item, dict):
                continue
            nm = str(item.get("name") or item.get("timelineName") or item.get("id") or "").lower()
            if nm in wanted_tls:
                matched_tls.append(item)
                for ev in item.get("vfxEvents", item.get("vfxSpawns", item.get("events", []))):
                    if isinstance(ev, dict):
                        pfn = str(ev.get("prefabName") or ev.get("prefab") or "").lower()
                        if pfn:
                            wanted_prefabs.add(pfn)

    copied_tex = []
    copied_mesh = []
    matched_prefabs = []
    if pf_path.is_file() and wanted_prefabs:
        pf_data = json.loads(pf_path.read_text(encoding="utf-8"))
        pf_items = pf_data.get("prefabs", pf_data)
        if isinstance(pf_items, dict):
            iter_pfs = [(k, v) for k, v in pf_items.items()]
        else:
            iter_pfs = [(str(x.get("name", "")), x) for x in pf_items if isinstance(x, dict)]
        tex_set: set[str] = set()
        mesh_set: set[str] = set()
        for pk, pv in iter_pfs:
            if pk.lower() in wanted_prefabs or str(pv.get("name", "")).lower() in wanted_prefabs:
                matched_prefabs.append(pv)
                for t in pv.get("textures", []):
                    if isinstance(t, str):
                        tex_set.add(t)
                for m in pv.get("meshes", []):
                    if isinstance(m, str):
                        mesh_set.add(m)
        tex_src = g_dir / "vfx" / "textures"
        mesh_src = g_dir / "vfx" / "meshes"
        for tn in sorted(tex_set):
            src_f = tex_src / (tn if tn.endswith(".png") else f"{tn}.png")
            if src_f.is_file():
                dst = out_dir / "textures" / src_f.name
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src_f, dst)
                copied_tex.append(src_f.name)
        for mn in sorted(mesh_set):
            src_f = mesh_src / (mn if mn.endswith(".glb") else f"{mn}.glb")
            if src_f.is_file():
                dst = out_dir / "meshes" / src_f.name
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src_f, dst)
                copied_mesh.append(src_f.name)

    manifest = {
        "game": game,
        "timelines": matched_tls,
        "prefabs": matched_prefabs,
        "textures": copied_tex,
        "meshes": copied_mesh,
    }
    (out_dir / "vfx_slice_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return {"timelines": len(matched_tls), "prefabs": len(matched_prefabs), "textures": len(copied_tex), "meshes": len(copied_mesh)}


# ============================================================================
# MAIN BUILD ENTRYPOINT
# ============================================================================

def build_kit_from_spec(
    spec: dict[str, Any],
    library_root: Path | None = None,
    default_game: str | None = None,
    out_glb_override: Path | None = None,
    blade_trace_out_override: Path | None = None,
    vfx_out_dir_override: Path | None = None,
) -> dict[str, Any]:
    lib_root = library_root or Path(spec.get("libraryRoot") or os.environ.get("WUXIA_READY_LIBRARY_DIR") or os.environ.get("CLOUD_WUXIA_LIBRARY") or DEFAULT_STAGE_ROOT)
    hero_glb = Path(spec.get("heroGlb") or BA026_GLB_PATH)
    fallback_game = str(default_game or spec.get("game") or "colong")
    skel = HeroSkeletonModel(hero_glb)
    reader = CloudAnimLibraryReader(lib_root)

    # 1. Optional weapon copy + guard/tip calibration lookup
    guard_pos = np.array([-0.0899, -0.0794, -0.0015], dtype=np.float64)
    tip_pos = np.array([-0.2396, -1.0117, 0.0018], dtype=np.float64)
    weapon_report = None
    if spec.get("weapon"):
        wspec = spec["weapon"]
        w_game = str(wspec.get("game") or fallback_game)
        w_id = str(wspec["weaponId"])
        wcat_p = lib_root / w_game / "weapons_catalog.json"
        if not wcat_p.is_file():
            wcat_p = lib_root / w_game / "weapons_calib.json"
        wcat = json.loads(wcat_p.read_text(encoding="utf-8"))
        w_entry = next((w for w in wcat["weapons"] if str(w.get("weaponId") or w.get("id")).lower() == w_id.lower()), None)
        if w_entry is None:
            raise KeyError(f"Weapon '{w_id}' not found in {w_game}/{wcat_p.name}")
        guard_pos = np.array(w_entry.get("guardPosHaRGltf") or w_entry["baseLocalM"], dtype=np.float64)
        tip_pos = np.array(w_entry.get("tipPosHaRGltf") or w_entry["tipLocalM"], dtype=np.float64)
        rel_glb = str(w_entry.get("glbRelPath") or w_entry.get("glbFile") or f"weapons/{w_id}.glb")
        src_glb = lib_root / w_game / rel_glb
        if wspec.get("outGlb"):
            dst_glb = Path(wspec["outGlb"])
            dst_glb.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src_glb, dst_glb)
        weapon_report = {"weaponId": w_id, "kb": w_entry.get("kb", round(w_entry.get("bytes", 0) / 1024.0, 1)), "bladeLengthM": w_entry.get("bladeLengthM")}

    # 2. Slice, resample, ground-anchor, and idle-blend every clip in spec
    idle_action_name = str(spec.get("idleAction", ""))
    prepared: list[dict[str, Any]] = []
    idle_pose0: tuple[np.ndarray, dict[int, np.ndarray]] | None = None
    blade_traces: dict[str, Any] = {}

    for cspec in spec.get("clips", []):
        c_game = str(cspec.get("game") or fallback_game)
        src_clip = str(cspec.get("sourceClip") or cspec.get("source") or "")
        if not src_clip:
            raise KeyError(f"Clip entry missing 'sourceClip'/'source': {cspec}")
        raw_clip = reader.load_clip(c_game, src_clip)
        prep = _slice_and_prepare_clip(skel, raw_clip, cspec, idle_pose0)
        if (idle_action_name and prep["action"] == idle_action_name) or (not idle_action_name and idle_pose0 is None and bool(cspec.get("loop", False))):
            idle_pose0 = (prep["pelvisTrans"][0].astype(np.float64).copy(), {k: v[0].copy() for k, v in prep["fullBoneQuats"].items()})
        prepared.append(prep)

        if bool(cspec.get("traceBlade", False)) or blade_trace_out_override is not None:
            blade_traces[prep["action"]] = compute_240fps_blade_trace(
                skel,
                prep["action"],
                prep["frames"],
                prep["fps"],
                prep["pelvisTrans"].astype(np.float64),
                prep["fullBoneQuats"],
                guard_pos,
                tip_pos,
            )

    anim_out = out_glb_override or (Path(spec["animPackOut"]) if spec.get("animPackOut") else None)
    anim_report = None
    if anim_out is not None and prepared:
        anim_report = write_bone_only_anim_pack_glb(hero_glb, prepared, anim_out)

    bt_out = blade_trace_out_override or (Path(spec["bladeTraceOut"]) if spec.get("bladeTraceOut") else None)
    if bt_out is not None and blade_traces:
        bt_out.parent.mkdir(parents=True, exist_ok=True)
        bt_out.write_text(json.dumps(blade_traces, indent=2), encoding="utf-8")

    vfx_report = None
    if spec.get("vfxSlice"):
        vspec = dict(spec["vfxSlice"])
        vspec.setdefault("game", fallback_game)
        if vfx_out_dir_override is not None:
            vspec["outDir"] = str(vfx_out_dir_override)
        vfx_report = slice_vfx_package(lib_root, vspec)

    return {"weapon": weapon_report, "animPack": anim_report, "bladeTraces": blade_traces, "vfxSlice": vfx_report}


def verify_nhien_moc_parity(library_root: Path, ref_glb: Path, tmp_out: Path) -> dict[str, Any]:
    """Self-test Gate 3: rebuild Nhien Moc Dao clips purely from .npz and diff against shipped GLB."""
    spec = {
        "libraryRoot": str(library_root),
        "idleAction": "combat_idle_saber",
        "weapon": {"game": "colong", "weaponId": "wp3001a"},
        "animPackOut": str(tmp_out),
        "clips": [
            {"action": "combat_idle_saber", "game": "colong", "sourceClip": "fight_single_idle04", "startFrame": 0, "frames": 37, "fps": 12, "loop": True},
            {"action": "attack_nm_tu_bi_1", "game": "colong", "sourceClip": "gl_skill_single_100", "startFrame": 2, "frames": 24, "fps": 24, "traceBlade": True},
            {"action": "attack_nm_tu_bi_2", "game": "colong", "sourceClip": "gl_skill_single_101", "startFrame": 2, "frames": 24, "fps": 24, "traceBlade": True},
            {"action": "attack_nm_tu_bi_3", "game": "colong", "sourceClip": "gl_skill_single_015", "startFrame": 2, "frames": 28, "fps": 24, "blendToIdleFromFrame": 17, "traceBlade": True},
            {"action": "skill_nm_tu_bi_roar", "game": "colong", "sourceClip": "gl_skill_single_054", "startFrame": 0, "frames": 50, "fps": 24, "blendToIdleFromFrame": 40},
        ],
    }
    res = build_kit_from_spec(spec, library_root)

    def load_anim_tracks(glb_p: Path) -> dict[str, dict[tuple[str, str], np.ndarray]]:
        raw = glb_p.read_bytes()
        jl = struct.unpack_from("<I", raw, 12)[0]
        g = json.loads(raw[20 : 20 + jl].decode("utf-8"))
        bd = raw[20 + jl + 8 :]
        nodes = g["nodes"]
        out: dict[str, dict[tuple[str, str], np.ndarray]] = {}
        for a in g["animations"]:
            amap: dict[tuple[str, str], np.ndarray] = {}
            for ch in a["channels"]:
                nm = nodes[ch["target"]["node"]]["name"]
                path = ch["target"]["path"]
                acc = g["accessors"][a["samplers"][ch["sampler"]]["output"]]
                bv = g["bufferViews"][acc["bufferView"]]
                off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
                c = 4 if path == "rotation" else 3
                arr = np.frombuffer(bd, dtype="<f4", count=acc["count"] * c, offset=off).reshape(acc["count"], c)
                amap[(nm, path)] = arr
            out[a["name"]] = amap
        return out

    ref_t = load_anim_tracks(ref_glb)
    new_t = load_anim_tracks(tmp_out)
    diffs: dict[str, Any] = {}
    for cname in new_t:
        max_rot_deg = 0.0
        worst_bone = ""
        max_pelv_m = 0.0
        for (bn, path), a_new in new_t[cname].items():
            a_ref = ref_t[cname].get((bn, path))
            if a_ref is None:
                continue
            nf = min(len(a_new), len(a_ref))
            if path == "rotation":
                dots = np.clip(np.abs(np.sum(a_new[:nf] * a_ref[:nf], axis=-1)), 0.0, 1.0)
                degs = np.degrees(2.0 * np.arccos(dots))
                mx = float(np.max(degs))
                if mx > max_rot_deg:
                    max_rot_deg = mx
                    worst_bone = bn
            elif path == "translation" and bn == "Bip001 Pelvis":
                err = float(np.max(np.linalg.norm(a_new[:nf] - a_ref[:nf], axis=-1)))
                max_pelv_m = max(max_pelv_m, err)
        diffs[cname] = {"maxRotDeg": round(max_rot_deg, 4), "worstBone": worst_bone, "maxPelvisM": round(max_pelv_m, 5)}
        print(f"  [PARITY] {cname:24s} maxRot={max_rot_deg:.4f} deg ({worst_bone})  maxPelvis={max_pelv_m:.5f} m")
    return {"build": res, "parityDiffs": diffs}


def parse_args(argv: list[str]) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Zero-Unity / Zero-GPU Wuxia kit builder from cloud library.")
    p.add_argument("--spec", type=Path, default=None, help="Path to kit spec JSON")
    p.add_argument("--library-root", type=Path, default=None, help="Path to _wuxia_ready_library root")
    p.add_argument("--game", choices=("colong", "halac"), default=None, help="Default game for clips/weapon if omitted in spec")
    p.add_argument("--out-glb", type=Path, default=None, help="Output animation pack GLB override")
    p.add_argument("--blade-trace-out", type=Path, default=None, help="Optional 240-FPS blade trace JSON output")
    p.add_argument("--vfx-out-dir", type=Path, default=None, help="Optional VFX slice output directory override")
    p.add_argument("--verify-nhien-moc-parity", action="store_true")
    p.add_argument("--out-tmp-glb", type=Path, default=DEFAULT_STAGE_ROOT / "qa_proofs" / "_parity_nhien_moc_test.glb")
    return p.parse_args(argv)


def main() -> None:
    args = parse_args(sys.argv[1:])
    lib_root = args.library_root or Path(os.environ.get("WUXIA_READY_LIBRARY_DIR") or os.environ.get("CLOUD_WUXIA_LIBRARY") or DEFAULT_STAGE_ROOT)
    if args.verify_nhien_moc_parity:
        ref = Path(__file__).resolve().parents[2] / "public" / "assets" / "ws3d" / "actors" / "anims" / "hero_anim_thieu_lam_dao.glb"
        rep = verify_nhien_moc_parity(lib_root, ref, args.out_tmp_glb)
        print(json.dumps(rep["parityDiffs"], indent=2))
        print("240-FPS Blade Traces:", json.dumps(rep["build"]["bladeTraces"], indent=2))
        return
    if args.spec is None:
        raise SystemExit("Provide --spec <kit_spec.json> or --verify-nhien-moc-parity")
    spec = json.loads(args.spec.read_text(encoding="utf-8"))
    res = build_kit_from_spec(
        spec,
        lib_root,
        default_game=args.game,
        out_glb_override=args.out_glb,
        blade_trace_out_override=args.blade_trace_out,
        vfx_out_dir_override=args.vfx_out_dir,
    )
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
