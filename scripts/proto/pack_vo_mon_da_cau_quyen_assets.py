"""Zero-Unity 1:1 Co Long baker for Vo Mon Da Cau Quyen 3D animations + native VFX delta pack.

Produces:
  1. public/assets/ws3d/actors/anims/hero_anim_vo_mon_quyen.glb (<= 700 KB, 5 full-duration 1:1 clips @ 24 FPS)
     - attack_dc_chinh_kich_l : Co Long gl_skill_empty_133 (full 29f / 1.167s @ 24 FPS, contact f9 = 0.375s, full 1.07m lunge + return)
     - attack_dc_chinh_kich_r : True world-space YZ-mirrored gl_skill_empty_133 (full 29f / 1.167s @ 24 FPS)
     - attack_dc_cau_quyen_r  : Co Long gl_skill_empty_134 (full 29f / 1.167s @ 24 FPS, contact f9 = 0.375s, full 1.16m lunge + return)
     - attack_dc_cau_quyen_l  : True world-space YZ-mirrored gl_skill_empty_134 (full 29f / 1.167s @ 24 FPS)
     - attack_dc_tan_phach_3  : Co Long gl_skill_empty_091 (full 41f / 1.667s @ 24 FPS, Hit 1 f16 = 0.667s, Hit 2 f22 = 0.917s, full 1.50m lunge + return)
  2. Native Co Long VFX textures/meshes delta added to public/assets/ws3d/vfx/ (totalBytes < 7,500,000 B)
     with strict borderMaxAlpha == 0 on all 4 1px borders.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import struct
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

PROTO_DIR = Path(__file__).resolve().parent
if str(PROTO_DIR) not in sys.path:
    sys.path.insert(0, str(PROTO_DIR))

import pack_vo_dang_all_3_kits_assets as pk  # noqa: E402

REPO_ROOT = pk.REPO_ROOT
DEFAULT_LOCAL_READY_LIB = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "_wuxia_ready_library"
OUT_GLB_PATH = pk.ACTORS_DIR / "anims" / "hero_anim_vo_mon_quyen.glb"
ROOT_MOTION_JSON_PATH = PROTO_DIR / "colong_1to1_root_motion.json"
S_YZ = np.diag([-1.0, 1.0, 1.0])
MAX_VFX_BYTES = 7_480_000


def resolve_ready_lib_root() -> Path:
    env_dir = os.environ.get("WUXIA_READY_LIBRARY_DIR") or os.environ.get("WUXIA_READY_LIB_DIR")
    if env_dir and Path(env_dir).is_dir():
        p = Path(env_dir)
        if (p / "colong" / "anims_index.json").is_file() or (p / "colong_anims_index.json").is_file():
            return p
    if (DEFAULT_LOCAL_READY_LIB / "colong" / "anims_index.json").is_file():
        return DEFAULT_LOCAL_READY_LIB
    cloud_root = Path(os.environ.get("CLOUD_DRIVE_ROOT", "/mnt/gdrive/HiepKhachHanh_Cloud")) / "06_wuxia_ready_library"
    if (cloud_root / "colong" / "anims_index.json").is_file():
        return cloud_root
    return pk.READY_LIB_DIR


class UnifiedReadyLibStore:
    """Reads Co Long 24-FPS NPZ clip chunks from either _wuxia_ready_library or flat Cloud layout."""

    def __init__(self, lib_dir: Path, carrier_nodes: list[dict[str, Any]]) -> None:
        self.lib_dir = lib_dir
        self.carrier_by_name = {nd.get("name", ""): i for i, nd in enumerate(carrier_nodes)}
        self.rest_r = {
            i: pk.qnorm(np.array(nd.get("rotation", [0.0, 0.0, 0.0, 1.0]), dtype=np.float64))
            for i, nd in enumerate(carrier_nodes)
        }
        self.pelv_ci = self.carrier_by_name["Bip001 Pelvis"]
        self.q_bip = pk.qnorm(np.array([0.50000036, -0.49999964, 0.49999964, 0.50000036], dtype=np.float64))
        self.is_nested = (lib_dir / "colong" / "anims_index.json").is_file()
        idx_path = (lib_dir / "colong" / "anims_index.json") if self.is_nested else (lib_dir / "colong_anims_index.json")
        self.cl_meta = json.loads(idx_path.read_text(encoding="utf-8"))["clips"]
        self._npz_cache: dict[str, Any] = {}
        self._clip_cache: dict[str, dict[str, Any]] = {}

    def _chunk_path(self, meta: dict[str, Any]) -> Path:
        if self.is_nested:
            return self.lib_dir / "colong" / str(meta["chunkFile"])
        return self.lib_dir / "chunks" / "colong" / f"{meta['chunk']}.npz"

    def get_clip(self, clip_name: str) -> dict[str, Any]:
        if clip_name in self._clip_cache:
            return self._clip_cache[clip_name]
        meta = self.cl_meta[clip_name]
        cpath = str(self._chunk_path(meta))
        if cpath not in self._npz_cache:
            self._npz_cache[cpath] = np.load(cpath, allow_pickle=False)
        z = self._npz_cache[cpath]
        ci = int(meta["clipIdx"])
        hb = [str(x) for x in z["hero_bones"]]
        cb = [hb[int(i)] for i in z[f"c{ci}_bones"]]
        rots_raw = z[f"c{ci}_rots"].astype(np.float64) / 32767.0
        pdy = z[f"c{ci}_pelvis_dy_raw"].astype(np.float64)
        nf = int(rots_raw.shape[0])

        rots_q = rots_raw.copy()
        for b in range(len(cb)):
            for k in range(1, nf):
                if float(np.dot(rots_q[k, b], rots_q[k - 1, b])) < 0.0:
                    rots_q[k, b] = -rots_q[k, b]

        mapped_idxs: list[int | None] = [self.carrier_by_name.get(bn) for bn in cb]
        out = {"nf": nf, "cb": cb, "mapped": mapped_idxs, "rots": rots_q, "pdy": pdy, "meta": meta}
        self._clip_cache[clip_name] = out
        return out

    def sample(self, clip_name: str, frame_f: float) -> tuple[float, dict[int, np.ndarray]]:
        c = self.get_clip(clip_name)
        nf = c["nf"]
        fc = max(0.0, min(float(nf - 1), float(frame_f)))
        k0 = int(math.floor(fc))
        k1 = min(nf - 1, k0 + 1)
        alpha = fc - k0
        dy = float(c["pdy"][k0]) * (1.0 - alpha) + float(c["pdy"][k1]) * alpha
        rot_map: dict[int, np.ndarray] = {}
        rots_q = c["rots"]
        for bi, carrier_i in enumerate(c["mapped"]):
            if carrier_i is None:
                continue
            q0 = rots_q[k0, bi]
            q = q0 if alpha <= 1e-6 or k0 == k1 else pk.qslerp(q0, rots_q[k1, bi], alpha)
            rot_map[carrier_i] = pk.qnorm(q)
        return dy, rot_map


def quat_to_mat3(q: np.ndarray) -> np.ndarray:
    x, y, z, w = float(q[0]), float(q[1]), float(q[2]), float(q[3])
    return np.array(
        [
            [1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y - z * w), 2.0 * (x * z + y * w)],
            [2.0 * (x * y + z * w), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z - x * w)],
            [2.0 * (x * z - y * w), 2.0 * (y * z + x * w), 1.0 - 2.0 * (x * x + y * y)],
        ],
        dtype=np.float64,
    )


def mat3_to_quat(m: np.ndarray) -> np.ndarray:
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
    return pk.qnorm(np.array([x, y, z, w], dtype=np.float64))


def build_lr_mirror_map(cloth_sim: pk.ClothChainSimPy) -> dict[int, int]:
    """Map every carrier bone index to its left/right symmetric partner (or self)."""
    by_name = cloth_sim.by_name
    mirror_idx: dict[int, int] = {}
    for idx, nd in enumerate(cloth_sim.nodes):
        name = nd.get("name", "")
        partner_name = name
        if " L " in name:
            partner_name = name.replace(" L ", " R ", 1)
        elif " R " in name:
            partner_name = name.replace(" R ", " L ", 1)
        elif "_BL" in name:
            partner_name = name.replace("_BL", "_BR", 1)
        elif "_BR" in name:
            partner_name = name.replace("_BR", "_BL", 1)
        elif "_FL" in name:
            partner_name = name.replace("_FL", "_FR", 1)
        elif "_FR" in name:
            partner_name = name.replace("_FR", "_FL", 1)
        elif "_LB" in name:
            partner_name = name.replace("_LB", "_RB", 1)
        elif "_RB" in name:
            partner_name = name.replace("_RB", "_LB", 1)
        elif "_TFL" in name:
            partner_name = name.replace("_TFL", "_TFR", 1)
        elif "_TFR" in name:
            partner_name = name.replace("_TFR", "_TFL", 1)
        elif "_L" in name and not name.endswith("_LB"):
            cand = name.replace("_L", "_R", 1)
            if cand in by_name:
                partner_name = cand
        elif "_R" in name and not name.endswith("_RB"):
            cand = name.replace("_R", "_L", 1)
            if cand in by_name:
                partner_name = cand
        mirror_idx[idx] = by_name.get(partner_name, idx)
    return mirror_idx


def mirror_pose_world_yz(
    rots: dict[int, np.ndarray],
    dy_raw: float,
    cloth_sim: pk.ClothChainSimPy,
    rest_w_rot_mat: list[np.ndarray],
    mirror_idx: dict[int, int],
) -> dict[int, np.ndarray]:
    """Exact world-space YZ-plane mirror invariant to 3ds Max Biped local axes."""
    _, w_rot_q = cloth_sim._compute_fk(rots, np.array([0.0, 0.0, -dy_raw], dtype=np.float64))
    w_rot_m = [quat_to_mat3(q) for q in w_rot_q]

    new_w_m: list[np.ndarray] = [rest_w_rot_mat[i].copy() for i in range(cloth_sim.n)]
    for b in range(cloth_sim.n):
        bp = mirror_idx[b]
        delta_w = w_rot_m[b] @ rest_w_rot_mat[b].T
        delta_mir = S_YZ @ delta_w @ S_YZ
        new_w_m[bp] = delta_mir @ rest_w_rot_mat[bp]

    out_rots: dict[int, np.ndarray] = {}
    animated_targets = {mirror_idx[b] for b in rots.keys()}
    for ci in cloth_sim.topo_order:
        if ci not in animated_targets:
            continue
        pi = cloth_sim.parent.get(ci)
        local_m = new_w_m[ci] if pi is None else (new_w_m[pi].T @ new_w_m[ci])
        out_rots[ci] = mat3_to_quat(local_m)
    return out_rots


def enforce_hemisphere_continuity(frames: list[dict[int, np.ndarray]]) -> None:
    keys = sorted({ci for fr in frames for ci in fr.keys()})
    for ci in keys:
        prev: np.ndarray | None = None
        for fr in frames:
            q = fr.get(ci)
            if q is None:
                continue
            if prev is not None and float(np.dot(prev, q)) < 0.0:
                q = -q
                fr[ci] = q
            prev = q


def load_ba026_fist_idle_f0(
    carrier_by_name: dict[str, int],
) -> tuple[np.ndarray, dict[int, np.ndarray]]:
    ba_gltf, ba_bin = pk.load_glb_parts(pk.BA026_GLB_PATH)
    ba_nodes = [nd.get("name", "") for nd in ba_gltf["nodes"]]
    anim = next(a for a in ba_gltf["animations"] if a["name"] == "combat_idle_fist")
    pelv0 = np.zeros(3, dtype=np.float64)
    rot0: dict[int, np.ndarray] = {}
    for ch in anim["channels"]:
        bn = ba_nodes[ch["target"]["node"]]
        ci = carrier_by_name.get(bn)
        if ci is None:
            continue
        arr = pk.read_glb_accessor(ba_gltf, ba_bin, anim["samplers"][ch["sampler"]]["output"])
        if ch["target"]["path"] == "translation" and bn == "Bip001 Pelvis":
            pelv0 = arr[0].astype(np.float64)
        elif ch["target"]["path"] == "rotation":
            rot0[ci] = pk.qnorm(arr[0].astype(np.float64))
    return pelv0, rot0


def sample_raw_frames(
    store: UnifiedReadyLibStore,
    clip_name: str,
    frame_indices: list[float],
) -> tuple[list[float], list[dict[int, np.ndarray]]]:
    dys: list[float] = []
    rots: list[dict[int, np.ndarray]] = []
    for fc in frame_indices:
        dy, rm = store.sample(clip_name, fc)
        dys.append(dy)
        rots.append(rm)
    return dys, rots


def load_root_motion_xz(rm_path: Path, clip_name: str, nf: int, mirror_right: bool = False) -> np.ndarray:
    """Load true 24-FPS Unity Bip001 Pelvis horizontal (fwdM, rightM) curve for a 1:1 clip."""
    data = json.loads(rm_path.read_text(encoding="utf-8"))
    frames = data["clips"][clip_name]["frames"]
    if len(frames) < nf:
        raise RuntimeError(f"Root motion frames for {clip_name} truncated: {len(frames)} < {nf}")
    out = np.zeros((nf, 2), dtype=np.float64)
    for k in range(nf):
        out[k, 0] = float(frames[k]["fwdM"])
        out[k, 1] = -float(frames[k]["rightM"]) if mirror_right else float(frames[k]["rightM"])
    return out


def verify_mirror_symmetry(
    cloth_sim: pk.ClothChainSimPy,
    src_rots: list[dict[int, np.ndarray]],
    src_dys: list[float],
    src_xz: np.ndarray,
    mir_rots: list[dict[int, np.ndarray]],
    mir_xz: np.ndarray,
    label: str,
) -> float:
    lh = cloth_sim.by_name["Bip001 L Hand"]
    rh = cloth_sim.by_name["Bip001 R Hand"]
    lf = cloth_sim.by_name["Bip001 L Foot"]
    rf = cloth_sim.by_name["Bip001 R Foot"]
    max_err = 0.0
    for f in range(len(src_rots)):
        pt_s = np.array([-float(src_xz[f, 0]), -float(src_xz[f, 1]), -src_dys[f]], dtype=np.float64)
        pt_m = np.array([-float(mir_xz[f, 0]), -float(mir_xz[f, 1]), -src_dys[f]], dtype=np.float64)
        wp_src, _ = cloth_sim._compute_fk(src_rots[f], pt_s)
        wp_mir, _ = cloth_sim._compute_fk(mir_rots[f], pt_m)
        exp_rh = np.array([-wp_src[lh][0], wp_src[lh][1], wp_src[lh][2]])
        exp_lh = np.array([-wp_src[rh][0], wp_src[rh][1], wp_src[rh][2]])
        exp_rf = np.array([-wp_src[lf][0], wp_src[lf][1], wp_src[lf][2]])
        exp_lf = np.array([-wp_src[rf][0], wp_src[rf][1], wp_src[rf][2]])
        err = max(
            float(np.linalg.norm(wp_mir[rh] - exp_rh)),
            float(np.linalg.norm(wp_mir[lh] - exp_lh)),
            float(np.linalg.norm(wp_mir[rf] - exp_rf)),
            float(np.linalg.norm(wp_mir[lf] - exp_lf)),
        )
        max_err = max(max_err, err)
    print(f"  [MIRROR CHECK {label}] max L/R hand+foot world-pos symmetry err = {max_err * 1000:.2f} mm")
    if max_err > 0.012:
        raise RuntimeError(f"Mirror symmetry check failed for {label}: {max_err:.4f}m > 0.012m")
    return max_err


def verify_lunge_and_stance_lock(
    ba_cs: pk.ClothChainSimPy,
    carrier_nodes: list[dict[str, Any]],
    baked_clip: dict[str, Any],
    min_fwd_m: float,
    stance_window_end: int,
    max_stance_slip_m: float = 0.08,
) -> None:
    """Assert 1:1 forward lunge reach and grounded stance-foot stability inside vo_mon_nam_ba026.glb FK."""
    pelv_arr = baked_clip["pelv_trans"]
    max_fwd = float((-pelv_arr[:, 0]).max())
    if max_fwd < min_fwd_m:
        raise RuntimeError(f"Clip '{baked_clip['name']}' missing forward root lunge: maxFwd={max_fwd:.3f}m < {min_fwd_m:.3f}m")
    lf_i = ba_cs.by_name["Bip001 L Foot"]
    rf_i = ba_cs.by_name["Bip001 R Foot"]
    carrier_name_by_idx = {i: nd.get("name", "") for i, nd in enumerate(carrier_nodes)}
    nf = int(len(pelv_arr))
    lf_xz: list[np.ndarray] = []
    rf_xz: list[np.ndarray] = []
    for k in range(min(nf, stance_window_end + 1)):
        rots_ba: dict[int, np.ndarray] = {}
        for ci, seq in baked_clip["rot_tracks"].items():
            bn = carrier_name_by_idx.get(ci, "")
            bi = ba_cs.by_name.get(bn)
            if bi is not None:
                rots_ba[bi] = seq[k].astype(np.float64)
        wp, _ = ba_cs._compute_fk(rots_ba, pelv_arr[k].astype(np.float64))
        lf_xz.append(wp[lf_i][[0, 2]])
        rf_xz.append(wp[rf_i][[0, 2]])
    lf_arr = np.asarray(lf_xz)
    rf_arr = np.asarray(rf_xz)
    lf_slip = float(np.linalg.norm(lf_arr - lf_arr[0], axis=1).max())
    rf_slip = float(np.linalg.norm(rf_arr - rf_arr[0], axis=1).max())
    stance_slip = min(lf_slip, rf_slip)
    print(f"  [FK PARITY {baked_clip['name']:28s}] maxFwd={max_fwd:.3f}m, windupStanceSlip={stance_slip:.4f}m (L={lf_slip:.3f}, R={rf_slip:.3f})")
    if stance_slip > max_stance_slip_m:
        raise RuntimeError(f"Clip '{baked_clip['name']}' stance foot slip {stance_slip:.4f}m > {max_stance_slip_m:.4f}m")


def build_close_range_chain_frames(
    cloth_sim: pk.ClothChainSimPy,
    raw_dys: list[float],
    raw_rots: list[dict[int, np.ndarray]],
    raw_xz: np.ndarray,
    slice_start: int,
    stance_src_f: int,
    base_fwd_m: float,
    coil_fwd_m: float,
    peak_fwd_m: float,
) -> tuple[list[float], list[dict[int, np.ndarray]], np.ndarray]:
    """Slice src_f = slice_start..end into an in-pocket chain clip (Spine-compensated Cung Bo + full return)."""
    nf_raw = len(raw_dys)
    pelv_i = cloth_sim.by_name["Bip001 Pelvis"]
    spine_i = cloth_sim.by_name["Bip001 Spine"]
    lower_all = [
        cloth_sim.by_name[b]
        for b in [
            "Bip001 Pelvis",
            "Bip001 L Thigh", "Bip001 L Calf", "Bip001 L Foot", "Bip001 L Toe0",
            "Bip001 R Thigh", "Bip001 R Calf", "Bip001 R Foot", "Bip001 R Toe0",
        ]
        if b in cloth_sim.by_name
    ]

    out_dys: list[float] = []
    out_rots: list[dict[int, np.ndarray]] = []
    out_xz = np.zeros((nf_raw - slice_start, 2), dtype=np.float64)

    for k, src_f in enumerate(range(slice_start, nf_raw)):
        if src_f < stance_src_f:
            w = pk.smoothstep01(max(0.0, (src_f - 10.0) / 3.0))
            if src_f <= 7:
                u = (src_f - slice_start) / max(1.0, float(8 - slice_start))
                fwd = base_fwd_m + (coil_fwd_m - base_fwd_m) * math.sin(u * math.pi)
            else:
                v = (src_f - 8.0) / float(stance_src_f - 8.0)
                fwd = base_fwd_m + (peak_fwd_m - base_fwd_m) * pk.smoothstep01(v)
            rt = float(raw_xz[stance_src_f, 1]) * (1.0 - w) + float(raw_xz[src_f, 1]) * w
            dy = float(raw_dys[stance_src_f]) * (1.0 - w) + float(raw_dys[src_f]) * w
            _, wr_src = cloth_sim._compute_fk(raw_rots[src_f], np.zeros(3))
            rm = {ci: q.copy() for ci, q in raw_rots[src_f].items()}
            for bi in lower_all:
                if bi in raw_rots[stance_src_f] and bi in raw_rots[src_f]:
                    rm[bi] = pk.qslerp(raw_rots[stance_src_f][bi], raw_rots[src_f][bi], w)
            # Compensate Bip001 Spine so upper body (arms, head, chest) keeps 100% verbatim src_f world orientation.
            _, wr_lower = cloth_sim._compute_fk(rm, np.zeros(3))
            rm[spine_i] = pk.qnorm(pk.qmul(pk.qconj(wr_lower[pelv_i]), wr_src[spine_i]))
            out_dys.append(dy)
            out_rots.append(rm)
            out_xz[k, 0] = fwd
            out_xz[k, 1] = rt
        else:
            out_dys.append(float(raw_dys[src_f]))
            out_rots.append({ci: q.copy() for ci, q in raw_rots[src_f].items()})
            out_xz[k, 0] = float(raw_xz[src_f, 0])
            out_xz[k, 1] = float(raw_xz[src_f, 1])

    enforce_hemisphere_continuity(out_rots)
    return out_dys, out_rots, out_xz


def build_tan_phach_chain_frames(
    raw_dys: list[float],
    raw_rots: list[dict[int, np.ndarray]],
    raw_xz: np.ndarray,
    slice_start: int = 5,
    hold_fwd_m: float = 0.82,
    cap_fwd_m: float = 1.18,
) -> tuple[list[float], list[dict[int, np.ndarray]], np.ndarray]:
    """Slice 091 src_f=5..40 (36f) keeping charge in pocket (+0.82m) and tapering peak lunge <= 1.18m."""
    nf_raw = len(raw_dys)
    out_dys: list[float] = []
    out_rots: list[dict[int, np.ndarray]] = []
    out_xz = np.zeros((nf_raw - slice_start, 2), dtype=np.float64)

    for k, src_f in enumerate(range(slice_start, nf_raw)):
        raw_fwd = float(raw_xz[src_f, 0])
        if src_f <= 14:
            fwd = hold_fwd_m
        elif src_f == 15:
            fwd = hold_fwd_m + (float(raw_xz[16, 0]) - hold_fwd_m) * 0.45
        elif src_f <= 29:
            fwd = min(raw_fwd, cap_fwd_m) if raw_fwd > cap_fwd_m else raw_fwd
        else:
            # Verbatim step-back frames 30..40 smoothly tapered from cap_fwd_m down to 0.
            blend_back = pk.smoothstep01(min(1.0, (src_f - 29.0) / 3.0))
            tapered = min(raw_fwd, cap_fwd_m)
            fwd = tapered * (1.0 - blend_back) + raw_fwd * blend_back
        out_dys.append(float(raw_dys[src_f]))
        out_rots.append({ci: q.copy() for ci, q in raw_rots[src_f].items()})
        out_xz[k, 0] = fwd
        out_xz[k, 1] = float(raw_xz[src_f, 1])

    enforce_hemisphere_continuity(out_rots)
    return out_dys, out_rots, out_xz


def _save_zero_border_rgba(
    src_path: Path,
    dst_path: Path,
    target_size: tuple[int, int] | None = None,
    colors: int = 96,
    pad_px: int = 2,
    alpha_from_luma: bool = False,
) -> dict[str, Any]:
    im = Image.open(src_path).convert("RGBA")
    if target_size is not None and im.size != target_size:
        im = im.resize(target_size, Image.Resampling.LANCZOS)
    w, h = im.size
    arr = np.asarray(im, dtype=np.float32)
    if alpha_from_luma or float(arr[:, :, 3].min()) > 240.0:
        # Derive clean alpha from luminance when Co Long additive textures store opaque alpha=255.
        lum = np.max(arr[:, :, :3], axis=-1)
        arr[:, :, 3] = np.where(arr[:, :, 3] < 240.0, arr[:, :, 3], np.clip((lum - 8.0) * (255.0 / 220.0), 0.0, 255.0))
        im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    if pad_px > 0:
        inner = im.resize((max(4, w - 2 * pad_px), max(4, h - 2 * pad_px)), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        canvas.paste(inner, (pad_px, pad_px))
        im = canvas
    q = im.quantize(colors=colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).convert("RGBA")
    out_arr = np.asarray(q, dtype=np.uint8).copy()
    out_arr[0, :, 3] = 0
    out_arr[-1, :, 3] = 0
    out_arr[:, 0, 3] = 0
    out_arr[:, -1, 3] = 0
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(out_arr, "RGBA").save(dst_path, optimize=True, compress_level=9)
    check = np.asarray(Image.open(dst_path).convert("RGBA"))
    b_max = int(max(check[0, :, 3].max(), check[-1, :, 3].max(), check[:, 0, 3].max(), check[:, -1, 3].max()))
    if b_max != 0:
        raise RuntimeError(f"borderMaxAlpha != 0 for {dst_path}: {b_max}")
    return {"bytes": dst_path.stat().st_size, "width": w, "height": h, "borderMaxAlpha": b_max}


def pack_native_colong_da_cau_vfx(lib_dir: Path) -> dict[str, Any]:
    """Extract missing native Co Long VFX textures for 133, 134, 091 within the 7.5MB VFX budget."""
    tex_lib = lib_dir / "colong" / "vfx" / "textures"
    vfx_dir = pk.VFX_DIR
    tex_dir = vfx_dir / "textures"
    manifest_path = vfx_dir / "manifest.json"
    registry_path = vfx_dir / "vfx_slot_registry.json"

    specs: list[dict[str, Any]] = [
        {
            "id": "tex_dc_flak_w",
            "src": "flak1.png",
            "size": None,
            "colors": 48,
            "pad_px": 1,
            "alpha_luma": False,
            "category": "impact_hit",
            "element": "physical",
            "rows": 1,
            "cols": 1,
            "blend": "alpha",
            "hdrBoost": 1.15,
            "role": "Native Co Long 133 black_flak_w dark splinter flak particles (border alpha=0)",
        },
        {
            "id": "tex_dc_line_ray_w",
            "src": "line_2_w.png",
            "size": None,
            "colors": 48,
            "pad_px": 1,
            "alpha_luma": True,
            "category": "impact_hit",
            "element": "physical",
            "rows": 1,
            "cols": 1,
            "blend": "additive",
            "hdrBoost": 1.65,
            "role": "Native Co Long 133/134 hit_flashes_b line_2_w linear punch burst streak (border alpha=0)",
        },
        {
            "id": "tex_dc_pale_hook_arc",
            "src": "Trail_w_05.png",
            "size": (256, 256),
            "colors": 64,
            "pad_px": 2,
            "alpha_luma": True,
            "category": "slash_trail",
            "element": "physical",
            "rows": 1,
            "cols": 1,
            "blend": "alpha",
            "hdrBoost": 1.35,
            "role": "Native Co Long 134 wind_daoguang_w_03_pale_02 pale wind hook ribbon (border alpha=0)",
        },
        {
            "id": "tex_dc_electric_absorb",
            "src": "electric_current_w.png",
            "size": (256, 256),
            "colors": 64,
            "pad_px": 2,
            "alpha_luma": True,
            "category": "element_metal",
            "element": "metal",
            "rows": 1,
            "cols": 1,
            "blend": "additive",
            "hdrBoost": 1.85,
            "role": "Native Co Long 091 vfx_electric_circle_absorb & electric_rotation_bu azure charge arc (border alpha=0)",
        },
        {
            "id": "tex_dc_thunderball_w",
            "src": "thunderball_w.png",
            "size": (256, 256),
            "colors": 64,
            "pad_px": 2,
            "alpha_luma": True,
            "category": "element_metal",
            "element": "metal",
            "rows": 1,
            "cols": 1,
            "blend": "additive",
            "hdrBoost": 2.0,
            "role": "Native Co Long 091 electric_thunderball_bu_s_02 azure lightning sphere (border alpha=0)",
        },
        {
            "id": "tex_dc_shield_ring_w",
            "src": "ShieldCollision.png",
            "size": (256, 256),
            "colors": 64,
            "pad_px": 2,
            "alpha_luma": False,
            "category": "impact_hit",
            "element": "physical",
            "rows": 1,
            "cols": 1,
            "blend": "alpha",
            "hdrBoost": 1.5,
            "role": "Native Co Long 091 shieldcollision_w shock ring wave (border alpha=0)",
        },
    ]

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    by_id = {t["id"]: t for t in manifest["textures"]}
    added: dict[str, Any] = {}
    for sp in specs:
        tid = sp["id"]
        out_file = f"textures/{tid}.png"
        info = _save_zero_border_rgba(
            tex_lib / sp["src"],
            tex_dir / f"{tid}.png",
            target_size=sp["size"],
            colors=sp["colors"],
            pad_px=sp["pad_px"],
            alpha_from_luma=sp["alpha_luma"],
        )
        added[tid] = info
        entry = {
            "id": tid,
            "file": out_file,
            "category": sp["category"],
            "element": sp["element"],
            "width": info["width"],
            "height": info["height"],
            "rows": sp["rows"],
            "cols": sp["cols"],
            "frameCount": sp["rows"] * sp["cols"],
            "blendMode": sp["blend"],
            "hdrBoost": sp["hdrBoost"],
            "role": sp["role"],
        }
        if tid in by_id:
            by_id[tid].update(entry)
        else:
            manifest["textures"].append(entry)
            by_id[tid] = entry

    total_bytes = 0
    for m in manifest["meshes"]:
        total_bytes += (vfx_dir / m["file"]).stat().st_size
    for t in manifest["textures"]:
        total_bytes += (vfx_dir / t["file"]).stat().st_size
    manifest["textureCount"] = len(manifest["textures"])
    manifest["meshCount"] = len(manifest["meshes"])
    manifest["totalBytes"] = total_bytes
    if total_bytes >= MAX_VFX_BYTES:
        raise RuntimeError(f"VFX totalBytes {total_bytes} exceeds limit {MAX_VFX_BYTES}")
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    reg = json.loads(registry_path.read_text(encoding="utf-8"))
    if "slots" in reg and isinstance(reg["slots"], dict):
        for sp in specs:
            reg["slots"][sp["id"]] = {
                "source": "native_colong",
                "assetName": sp["src"],
                "file": f"textures/{sp['id']}.png",
            }
        registry_path.write_text(json.dumps(reg, indent=2) + "\n", encoding="utf-8")

    print(f"  [VFX] Packed {len(added)} native 133/134/091 textures, totalBytes={total_bytes} ({total_bytes / 1048576.0:.2f} MB < 7.50 MB)")
    return {"added": added, "totalBytes": total_bytes}


def main() -> None:
    ap = argparse.ArgumentParser(description="Bake 1:1 Co Long hero_anim_vo_mon_quyen.glb and native 133/134/091 VFX.")
    ap.add_argument("--skip-vfx", action="store_true", help="Skip native VFX delta extraction.")
    args = ap.parse_args()

    lib_dir = resolve_ready_lib_root()
    print(f"[DA CAU QUYEN 1:1] Using Ready Library: {lib_dir}")
    donor_gltf, donor_bin = pk.load_glb_parts(pk.DONOR_CARRIER_GLB_PATH)
    carrier_nodes = json.loads(json.dumps(donor_gltf["nodes"]))
    for nd in carrier_nodes:
        if nd.get("name") == "HeroSaberAnimRig":
            nd["name"] = "HeroDaCauQuyenAnimRig"

    cloth_sim = pk.ClothChainSimPy(carrier_nodes)
    store = UnifiedReadyLibStore(lib_dir, carrier_nodes)

    _, rest_w_rot_q = cloth_sim._compute_fk({}, np.zeros(3))
    rest_w_rot_mat = [quat_to_mat3(q) for q in rest_w_rot_q]
    mirror_idx = build_lr_mirror_map(cloth_sim)
    idle_pelv0, idle_rot0 = load_ba026_fist_idle_f0(cloth_sim.by_name)

    ba_gltf, _ = pk.load_glb_parts(pk.BA026_GLB_PATH)
    ba_cs = pk.ClothChainSimPy(ba_gltf["nodes"])

    baked_clips: list[dict[str, Any]] = []

    # 1 & 2. Chinh Kich (gl_skill_empty_133): FULL 29f @ 24 FPS (0..28 -> 1.167s, contact f9 = 0.375s, lunge +1.07m + return)
    ck_dys, ck_l_rots = sample_raw_frames(store, "gl_skill_empty_133", [float(k) for k in range(29)])
    ck_l_xz = load_root_motion_xz(ROOT_MOTION_JSON_PATH, "gl_skill_empty_133", 29, mirror_right=False)
    ck_r_xz = load_root_motion_xz(ROOT_MOTION_JSON_PATH, "gl_skill_empty_133", 29, mirror_right=True)
    ck_r_rots = [mirror_pose_world_yz(r, d, cloth_sim, rest_w_rot_mat, mirror_idx) for r, d in zip(ck_l_rots, ck_dys)]
    enforce_hemisphere_continuity(ck_r_rots)
    verify_mirror_symmetry(cloth_sim, ck_l_rots, ck_dys, ck_l_xz, ck_r_rots, ck_r_xz, "chinh_kich_1to1")

    for name, rots, xz in (
        ("attack_dc_chinh_kich_l", ck_l_rots, ck_l_xz),
        ("attack_dc_chinh_kich_r", ck_r_rots, ck_r_xz),
    ):
        cl, _, _, st = pk.bake_single_clip(
            name=name,
            nf=29,
            sfps=24.0,
            is_loop=False,
            raw_dys=ck_dys,
            base_rots=rots,
            cloth_sim=cloth_sim,
            carrier_nodes=carrier_nodes,
            target_idle_pelv0=idle_pelv0,
            target_idle_rot0=idle_rot0,
            recovery_blend_start=26,
            start_blend_end=None,
            root_xz_frames=xz,
        )
        verify_lunge_and_stance_lock(ba_cs, carrier_nodes, cl, min_fwd_m=0.85, stance_window_end=7)
        print(f"  [CLIP 1:1] {name:24s}: {st['frames']}f @ 24fps ({st['durationSec']}s), fwd=[{st['minFwdM']},{st['maxFwdM']}]m, minFootY={st['minFootY']}m")
        baked_clips.append(cl)

    # 3 & 4. Cau Quyen (gl_skill_empty_134): FULL 29f @ 24 FPS (0..28 -> 1.167s, contact f9 = 0.375s, lunge +1.16m + return)
    cq_dys, cq_r_rots = sample_raw_frames(store, "gl_skill_empty_134", [float(k) for k in range(29)])
    cq_r_xz = load_root_motion_xz(ROOT_MOTION_JSON_PATH, "gl_skill_empty_134", 29, mirror_right=False)
    cq_l_xz = load_root_motion_xz(ROOT_MOTION_JSON_PATH, "gl_skill_empty_134", 29, mirror_right=True)
    cq_l_rots = [mirror_pose_world_yz(r, d, cloth_sim, rest_w_rot_mat, mirror_idx) for r, d in zip(cq_r_rots, cq_dys)]
    enforce_hemisphere_continuity(cq_l_rots)
    verify_mirror_symmetry(cloth_sim, cq_r_rots, cq_dys, cq_r_xz, cq_l_rots, cq_l_xz, "cau_quyen_1to1")

    for name, rots, xz in (
        ("attack_dc_cau_quyen_r", cq_r_rots, cq_r_xz),
        ("attack_dc_cau_quyen_l", cq_l_rots, cq_l_xz),
    ):
        cl, _, _, st = pk.bake_single_clip(
            name=name,
            nf=29,
            sfps=24.0,
            is_loop=False,
            raw_dys=cq_dys,
            base_rots=rots,
            cloth_sim=cloth_sim,
            carrier_nodes=carrier_nodes,
            target_idle_pelv0=idle_pelv0,
            target_idle_rot0=idle_rot0,
            recovery_blend_start=26,
            start_blend_end=None,
            root_xz_frames=xz,
        )
        verify_lunge_and_stance_lock(ba_cs, carrier_nodes, cl, min_fwd_m=0.85, stance_window_end=5)
        print(f"  [CLIP 1:1] {name:24s}: {st['frames']}f @ 24fps ({st['durationSec']}s), fwd=[{st['minFwdM']},{st['maxFwdM']}]m, minFootY={st['minFootY']}m")
        baked_clips.append(cl)

    # 5. Tan Phach Hoi Sinh (gl_skill_empty_091): FULL 41f @ 24 FPS (0..40 -> 1.667s, Hit 1 f16 = 0.667s, Hit 2 f22 = 0.917s, lunge +1.50m + return)
    tp_dys, tp_rots = sample_raw_frames(store, "gl_skill_empty_091", [float(k) for k in range(41)])
    tp_xz = load_root_motion_xz(ROOT_MOTION_JSON_PATH, "gl_skill_empty_091", 41, mirror_right=False)
    cl_tp, _, _, st_tp = pk.bake_single_clip(
        name="attack_dc_tan_phach_3",
        nf=41,
        sfps=24.0,
        is_loop=False,
        raw_dys=tp_dys,
        base_rots=tp_rots,
        cloth_sim=cloth_sim,
        carrier_nodes=carrier_nodes,
        target_idle_pelv0=idle_pelv0,
        target_idle_rot0=idle_rot0,
        recovery_blend_start=38,
        start_blend_end=None,
        root_xz_frames=tp_xz,
    )
    verify_lunge_and_stance_lock(ba_cs, carrier_nodes, cl_tp, min_fwd_m=1.35, stance_window_end=14)
    print(f"  [CLIP 1:1] {'attack_dc_tan_phach_3':24s}: {st_tp['frames']}f @ 24fps ({st_tp['durationSec']}s), fwd=[{st_tp['minFwdM']},{st_tp['maxFwdM']}]m, minFootY={st_tp['minFootY']}m")
    baked_clips.append(cl_tp)

    # 6 & 7. Close-quarters chain Chinh Kich L/R (25f from src_f=4..28, contact f5, follow-through f11, full return f15..24)
    ck_c_dys, ck_c_l_rots, ck_c_l_xz = build_close_range_chain_frames(
        cloth_sim, ck_dys, ck_l_rots, ck_l_xz,
        slice_start=4, stance_src_f=13, base_fwd_m=0.97, coil_fwd_m=0.94, peak_fwd_m=1.069,
    )
    ck_c_r_xz = ck_c_l_xz.copy()
    ck_c_r_xz[:, 1] = -ck_c_r_xz[:, 1]
    ck_c_r_rots = [mirror_pose_world_yz(r, d, cloth_sim, rest_w_rot_mat, mirror_idx) for r, d in zip(ck_c_l_rots, ck_c_dys)]
    enforce_hemisphere_continuity(ck_c_r_rots)
    verify_mirror_symmetry(cloth_sim, ck_c_l_rots, ck_c_dys, ck_c_l_xz, ck_c_r_rots, ck_c_r_xz, "chinh_kich_chain")
    for name, rots, xz in (
        ("attack_dc_chinh_kich_l_chain", ck_c_l_rots, ck_c_l_xz),
        ("attack_dc_chinh_kich_r_chain", ck_c_r_rots, ck_c_r_xz),
    ):
        cl, _, _, st = pk.bake_single_clip(
            name=name,
            nf=25,
            sfps=24.0,
            is_loop=False,
            raw_dys=ck_c_dys,
            base_rots=rots,
            cloth_sim=cloth_sim,
            carrier_nodes=carrier_nodes,
            target_idle_pelv0=idle_pelv0,
            target_idle_rot0=idle_rot0,
            recovery_blend_start=22,
            start_blend_end=None,
            root_xz_frames=xz,
            preserve_start_xz=True,
        )
        if float(-cl["pelv_trans"][0, 0]) < 0.80:
            raise RuntimeError(f"Chain clip {name} missing start forward pelvis: {-cl['pelv_trans'][0,0]:.3f}m")
        verify_lunge_and_stance_lock(ba_cs, carrier_nodes, cl, min_fwd_m=0.95, stance_window_end=6, max_stance_slip_m=0.06)
        baked_clips.append(cl)

    # 8 & 9. Close-quarters chain Cau Quyen R/L (25f from src_f=4..28, contact f5, follow-through f11, full return f15..24)
    cq_c_dys, cq_c_r_rots, cq_c_r_xz = build_close_range_chain_frames(
        cloth_sim, cq_dys, cq_r_rots, cq_r_xz,
        slice_start=4, stance_src_f=13, base_fwd_m=1.02, coil_fwd_m=0.99, peak_fwd_m=1.16,
    )
    cq_c_l_xz = cq_c_r_xz.copy()
    cq_c_l_xz[:, 1] = -cq_c_l_xz[:, 1]
    cq_c_l_rots = [mirror_pose_world_yz(r, d, cloth_sim, rest_w_rot_mat, mirror_idx) for r, d in zip(cq_c_r_rots, cq_c_dys)]
    enforce_hemisphere_continuity(cq_c_l_rots)
    verify_mirror_symmetry(cloth_sim, cq_c_r_rots, cq_c_dys, cq_c_r_xz, cq_c_l_rots, cq_c_l_xz, "cau_quyen_chain")
    for name, rots, xz in (
        ("attack_dc_cau_quyen_r_chain", cq_c_r_rots, cq_c_r_xz),
        ("attack_dc_cau_quyen_l_chain", cq_c_l_rots, cq_c_l_xz),
    ):
        cl, _, _, st = pk.bake_single_clip(
            name=name,
            nf=25,
            sfps=24.0,
            is_loop=False,
            raw_dys=cq_c_dys,
            base_rots=rots,
            cloth_sim=cloth_sim,
            carrier_nodes=carrier_nodes,
            target_idle_pelv0=idle_pelv0,
            target_idle_rot0=idle_rot0,
            recovery_blend_start=22,
            start_blend_end=None,
            root_xz_frames=xz,
            preserve_start_xz=True,
        )
        if float(-cl["pelv_trans"][0, 0]) < 0.80:
            raise RuntimeError(f"Chain clip {name} missing start forward pelvis: {-cl['pelv_trans'][0,0]:.3f}m")
        verify_lunge_and_stance_lock(ba_cs, carrier_nodes, cl, min_fwd_m=0.95, stance_window_end=6, max_stance_slip_m=0.06)
        baked_clips.append(cl)

    # 10. Close-quarters chain Tan Phach Hoi Sinh (36f from src_f=5..40, Hit 1 f11, Hit 2 f17, full return)
    tp_c_dys, tp_c_rots, tp_c_xz = build_tan_phach_chain_frames(tp_dys, tp_rots, tp_xz, slice_start=5, hold_fwd_m=0.82, cap_fwd_m=1.18)
    cl_tp_c, _, _, st_tp_c = pk.bake_single_clip(
        name="attack_dc_tan_phach_3_chain",
        nf=36,
        sfps=24.0,
        is_loop=False,
        raw_dys=tp_c_dys,
        base_rots=tp_c_rots,
        cloth_sim=cloth_sim,
        carrier_nodes=carrier_nodes,
        target_idle_pelv0=idle_pelv0,
        target_idle_rot0=idle_rot0,
        recovery_blend_start=33,
        start_blend_end=None,
        root_xz_frames=tp_c_xz,
        preserve_start_xz=True,
    )
    if float(-cl_tp_c["pelv_trans"][0, 0]) < 0.80:
        raise RuntimeError(f"Chain clip attack_dc_tan_phach_3_chain missing start forward pelvis: {-cl_tp_c['pelv_trans'][0,0]:.3f}m")
    verify_lunge_and_stance_lock(ba_cs, carrier_nodes, cl_tp_c, min_fwd_m=1.10, stance_window_end=9, max_stance_slip_m=0.06)
    baked_clips.append(cl_tp_c)

    if len(baked_clips) != 10:
        raise RuntimeError(f"Expected 10 clips in hero_anim_vo_mon_quyen.glb, got {len(baked_clips)}")
    info = pk.pack_baked_clips_to_glb(donor_gltf, donor_bin, carrier_nodes, baked_clips, OUT_GLB_PATH)
    print(f"[DONE ANIMS] {OUT_GLB_PATH.name}: {info['kb']} KB, clips={[c['name'] for c in baked_clips]}")

    if not args.skip_vfx:
        pack_native_colong_da_cau_vfx(lib_dir)


if __name__ == "__main__":
    main()
