"""Repack ONLY the broken Shaolin (Quyen, Con, Dao) clips with 1:1 Co Long Pelvis root motion.

Scope:
- Leaves Vo Mon Da Cau Quyen (handled in pack_vo_mon_da_cau_quyen_assets.py),
  Vo Dang GLBs, vo_mon_nam_ba026.glb, and vo_mon_nu_dd001.glb untouched.
- Appends 3 fixed Shaolin #1 clips into hero_anim_vo_mon_quyen.glb while preserving
  all 5 existing Da Cau Quyen clips verbatim.
- Rebuilds attack_vd_dinh_giang_1 (full 71f gl_skill_both_006) & skill_vd_hoanh_tao
  (full 57f gl_skill_both_009) in hero_anim_thieu_lam_con.glb while preserving the
  other 6 staff clips verbatim.
- Rebuilds attack_nm_tu_bi_1/2/3, attack_nm_phach_tuyet_1 (full 91f gl_skill_single_012),
  skill_nm_bat_phuong (full 54f gl_skill_single_011), and skill_nm_khai_thien
  (full 69f gl_skill_single_039) in hero_anim_thieu_lam_dao.glb while preserving
  the other 6 saber clips verbatim.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any

import numpy as np

PROTO_DIR = Path(__file__).resolve().parent
REPO_ROOT = PROTO_DIR.parent.parent
sys.path.insert(0, str(PROTO_DIR))

import pack_vo_dang_all_3_kits_assets as vd
import pack_vo_mon_da_cau_quyen_assets as dcq

RM_PATH = REPO_ROOT / "scripts" / "proto" / "colong_1to1_root_motion.json"
BA026_GLB = REPO_ROOT / "public" / "assets" / "ws3d" / "actors" / "vo_mon_nam_ba026.glb"
QUYEN_GLB = REPO_ROOT / "public" / "assets" / "ws3d" / "actors" / "anims" / "hero_anim_vo_mon_quyen.glb"
CON_GLB = REPO_ROOT / "public" / "assets" / "ws3d" / "actors" / "anims" / "hero_anim_thieu_lam_con.glb"
DAO_GLB = REPO_ROOT / "public" / "assets" / "ws3d" / "actors" / "anims" / "hero_anim_thieu_lam_dao.glb"


def _load_pose_f0_by_name(
    glb_path: Path, clip_name: str, carrier_nodes: list[dict[str, Any]]
) -> tuple[np.ndarray, dict[int, np.ndarray]]:
    """Extract Bip001 Pelvis f0 translation and bone f0 quaternions mapped onto carrier node indices."""
    gltf, bin_data = vd.load_glb_parts(glb_path)
    src_nodes = gltf["nodes"]
    carrier_by_name = {n.get("name", ""): i for i, n in enumerate(carrier_nodes)}
    anim = next(a for a in gltf["animations"] if a["name"] == clip_name)
    pelv0 = np.zeros(3, dtype=np.float64)
    rot0: dict[int, np.ndarray] = {}
    for ch in anim["channels"]:
        src_ni = int(ch["target"]["node"])
        bname = src_nodes[src_ni].get("name", "")
        ci = carrier_by_name.get(bname)
        if ci is None:
            continue
        arr = vd.read_glb_accessor(gltf, bin_data, anim["samplers"][ch["sampler"]]["output"])
        path = ch["target"]["path"]
        if bname == "Bip001 Pelvis" and path == "translation":
            pelv0 = arr[0].astype(np.float64)
        elif path == "rotation":
            rot0[ci] = vd.qnorm(arr[0].astype(np.float64))
    return pelv0, rot0


def _resample_track_to_times(
    ch_times: np.ndarray, out_arr: np.ndarray, target_times: np.ndarray, is_quat: bool
) -> np.ndarray:
    """Resample an animation track onto target_times so sampler input/output counts always match."""
    n_target = len(target_times)
    if len(out_arr) == n_target:
        return out_arr.astype(np.float32)
    if len(out_arr) == 1 or float(np.max(np.abs(out_arr - out_arr[0]))) < 1e-4:
        return np.repeat(out_arr[:1], n_target, axis=0).astype(np.float32)
    res = np.zeros((n_target, out_arr.shape[1]), dtype=np.float32)
    for k, t in enumerate(target_times):
        idx = int(np.searchsorted(ch_times, t, side="right")) - 1
        i0 = max(0, min(len(ch_times) - 1, idx))
        i1 = min(len(ch_times) - 1, i0 + 1)
        dt = float(ch_times[i1] - ch_times[i0])
        a = 0.0 if dt <= 1e-6 else max(0.0, min(1.0, float(t - ch_times[i0]) / dt))
        if is_quat:
            res[k] = vd.qslerp(out_arr[i0].astype(np.float64), out_arr[i1].astype(np.float64), a).astype(np.float32)
        else:
            res[k] = ((1.0 - a) * out_arr[i0] + a * out_arr[i1]).astype(np.float32)
    return res


def _extract_preserved_clip(glb_path: Path, clip_name: str, pelv_idx: int) -> dict[str, Any]:
    """Read an existing carrier-skeleton animation clip into pack_baked_clips_to_glb format."""
    gltf, bin_data = vd.load_glb_parts(glb_path)
    anim = next(a for a in gltf["animations"] if a["name"] == clip_name)
    t_acc = max((s["input"] for s in anim["samplers"]), key=lambda ai: int(gltf["accessors"][ai]["count"]))
    times = vd.read_glb_accessor(gltf, bin_data, t_acc).reshape(-1).astype(np.float32)
    pelv_trans = np.zeros((len(times), 3), dtype=np.float32)
    rot_tracks: dict[int, np.ndarray] = {}
    for ch in anim["channels"]:
        ni = int(ch["target"]["node"])
        path = ch["target"]["path"]
        samp = anim["samplers"][ch["sampler"]]
        ch_times = vd.read_glb_accessor(gltf, bin_data, samp["input"]).reshape(-1).astype(np.float32)
        out_arr = vd.read_glb_accessor(gltf, bin_data, samp["output"])
        if ni == pelv_idx and path == "translation":
            pelv_trans = _resample_track_to_times(ch_times, out_arr.reshape(-1, 3), times, False)
        elif path == "rotation":
            rot_tracks[ni] = _resample_track_to_times(ch_times, out_arr.reshape(-1, 4), times, True)
    return {
        "name": clip_name,
        "times": times,
        "pelv_idx": pelv_idx,
        "pelv_trans": pelv_trans,
        "rot_tracks": rot_tracks,
    }


def _bake_from_ready_lib(
    lib: dcq.UnifiedReadyLibStore,
    rm_clips: dict[str, Any],
    cloth_sim: vd.ClothChainSimPy,
    carrier_nodes: list[dict[str, Any]],
    out_name: str,
    lib_clip_name: str,
    target_idle_pelv0: np.ndarray,
    target_idle_rot0: dict[int, np.ndarray],
    recovery_blend_start: int,
    start_blend_end: int = 3,
    fps: float = 24.0,
) -> dict[str, Any]:
    """Bake a full uncut Co Long clip from ReadyLib + true 1:1 root motion."""
    rm_frames = rm_clips[lib_clip_name]["frames"]
    nf = len(rm_frames)
    raw_dys: list[float] = []
    base_rots: list[dict[int, np.ndarray]] = []
    for k in range(nf):
        dy, rots = lib.sample(lib_clip_name, float(k))
        raw_dys.append(dy)
        base_rots.append(rots)
    root_xz = dcq.load_root_motion_xz(RM_PATH, lib_clip_name, nf, mirror_right=False)
    baked, _, _, _ = vd.bake_single_clip(
        name=out_name,
        nf=nf,
        sfps=fps,
        is_loop=False,
        raw_dys=raw_dys,
        base_rots=base_rots,
        cloth_sim=cloth_sim,
        carrier_nodes=carrier_nodes,
        target_idle_pelv0=target_idle_pelv0,
        target_idle_rot0=target_idle_rot0,
        recovery_blend_start=recovery_blend_start,
        start_blend_end=start_blend_end,
        root_xz_frames=root_xz,
        require_idle_end=True,
    )
    return baked


def _run_cloth_and_finalize(
    name: str,
    sfps: float,
    pelv_trans_frames: list[np.ndarray],
    base_rots: list[dict[int, np.ndarray]],
    cloth_sim: vd.ClothChainSimPy,
    carrier_nodes: list[dict[str, Any]],
    target_idle_pelv0: np.ndarray,
    target_idle_rot0: dict[int, np.ndarray],
    recovery_blend_start: int,
    start_blend_end: int,
) -> dict[str, Any]:
    """Run 4x cloth substep simulation and enforce clean f0 & idle endpoint seams (allows aerial Y)."""
    nf = len(pelv_trans_frames)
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
        keys = set(ra.keys()) | set(rb.keys())
        rmix = {ci: vd.qslerp(ra.get(ci, cloth_sim.rest_r[ci]), rb.get(ci, cloth_sim.rest_r[ci]), rem) for ci in keys}
        pmix = pelv_trans_frames[fk] * (1.0 - rem) + pelv_trans_frames[fk + 1] * rem
        return rmix, pmix

    full_rots: list[dict[int, np.ndarray]] = []
    for sub_i in range(total_sub + 1):
        r_s, p_s = _interp_sub(sub_i)
        r_cloth = (
            cloth_sim.step_and_apply(r_s, p_s, dt_sub, sub_i / float(max(1, total_sub)))
            if sub_i > 0
            else cloth_sim.step_and_apply(r_s, p_s, 1e-5, 0.0)
        )
        if sub_i % sub_per_frame == 0:
            full_rots.append(r_cloth)

    if start_blend_end > 0:
        all_keys_s = sorted(set(full_rots[0].keys()) | set(target_idle_rot0.keys()))
        for k in range(min(nf, start_blend_end + 1)):
            w = vd.smoothstep01(k / float(start_blend_end))
            for ci in all_keys_s:
                qa = target_idle_rot0.get(ci, cloth_sim.rest_r[ci])
                qb = full_rots[k].get(ci, cloth_sim.rest_r[ci])
                full_rots[k][ci] = vd.qslerp(qa, qb, w)
            pelv_trans_frames[k][2] = float(target_idle_pelv0[2]) * (1.0 - w) + float(pelv_trans_frames[k][2]) * w

    b_start = min(int(recovery_blend_start), nf - 2)
    span = max(1, (nf - 1) - b_start)
    anchor_pelv_z = float(pelv_trans_frames[b_start][2])
    anchor_rots = {ci: q.copy() for ci, q in full_rots[b_start].items()}
    all_keys = sorted(set(anchor_rots.keys()) | set(target_idle_rot0.keys()))
    for k in range(b_start + 1, nf):
        u = (k - b_start) / float(span)
        w = 1.0 if k == nf - 1 else vd.smoothstep01(u)
        for ci in all_keys:
            qa = anchor_rots.get(ci, cloth_sim.rest_r[ci])
            qb = target_idle_rot0.get(ci, cloth_sim.rest_r[ci])
            full_rots[k][ci] = vd.qslerp(qa, qb, w)
        pelv_trans_frames[k][2] = anchor_pelv_z * (1.0 - w) + float(target_idle_pelv0[2]) * w

    pelv_trans_frames[0][0] = 0.0
    pelv_trans_frames[0][1] = 0.0
    pelv_trans_frames[-1][0] = 0.0
    pelv_trans_frames[-1][1] = 0.0
    pelv_trans_frames[-1][2] = float(target_idle_pelv0[2])

    all_rot_nodes = sorted(set().union(*(r.keys() for r in full_rots)))
    rot_tracks: dict[int, np.ndarray] = {}
    for ci in all_rot_nodes:
        bl = carrier_nodes[ci].get("name", "").lower()
        if any(s in bl for s in ("cloth_coat_", "cloth_scarf_", "cloth_rope_", "cloth_hair_")):
            continue
        seq = np.zeros((nf, 4), dtype=np.float32)
        rest_q = cloth_sim.rest_r[ci]
        max_dev = 0.0
        q_first = full_rots[0].get(ci, rest_q)
        max_span_dev = 0.0
        prev = q_first
        for k in range(nf):
            qk = vd.qnorm(full_rots[k].get(ci, rest_q))
            if k > 0 and float(np.dot(prev, qk)) < 0.0:
                qk = -qk
            prev = qk
            seq[k] = qk.astype(np.float32)
            max_dev = max(max_dev, vd.qangle_deg(qk, rest_q))
            max_span_dev = max(max_span_dev, vd.qangle_deg(qk, q_first))
        idle_dev = vd.qangle_deg(target_idle_rot0[ci], rest_q) if ci in target_idle_rot0 else 0.0
        if "finger" in bl and max_span_dev < 2.5 and max_dev < 2.5 and idle_dev < 2.5:
            continue
        if max_dev > 0.25 or idle_dev > 0.25:
            rot_tracks[ci] = seq

    pelv_arr = np.asarray(pelv_trans_frames, dtype=np.float32)
    times = np.linspace(0.0, (nf - 1) / float(sfps), nf, dtype=np.float32)
    max_idle_diff = max(
        (vd.qangle_deg(rot_tracks[ci][-1].astype(np.float64), q_i) for ci, q_i in target_idle_rot0.items() if ci in rot_tracks),
        default=0.0,
    )
    print(
        f"  [AERIAL] {name:28s}: {nf:2d}f @ {int(sfps):2d}fps ({times[-1]:.3f}s), "
        f"fwd=[{(-pelv_arr[:,0]).min():+.2f},{(-pelv_arr[:,0]).max():+.2f}]m, "
        f"pelvZ=[{pelv_arr[:,2].min():+.3f},{pelv_arr[:,2].max():+.3f}], endDiff={max_idle_diff:.4f}deg"
    )
    if max_idle_diff > 0.05:
        raise RuntimeError(f"Aerial clip '{name}' exceeds endDiff <= 0.05 deg: {max_idle_diff:.5f}")
    return {
        "name": name,
        "times": times,
        "pelv_idx": int(cloth_sim.by_name["Bip001 Pelvis"]),
        "pelv_trans": pelv_arr,
        "rot_tracks": rot_tracks,
    }


def _build_van_phat_leap_1to1(
    cloth_sim: vd.ClothChainSimPy,
    carrier_nodes: list[dict[str, Any]],
    fist_pelv0: np.ndarray,
    fist_rot0: dict[int, np.ndarray],
) -> dict[str, Any]:
    """Zero horizontal XZ drift in skill_tl_van_phat_leap while preserving exact vertical leap & landing."""
    ba_g, ba_b = vd.load_glb_parts(BA026_GLB)
    ba_nodes = ba_g["nodes"]
    c_by_name = cloth_sim.by_name
    ba_pelv_i = next(i for i, n in enumerate(ba_nodes) if n.get("name") == "Bip001 Pelvis")
    anim = next(a for a in ba_g["animations"] if a["name"] == "skill_tl_van_phat_leap")
    t_arr = vd.read_glb_accessor(ba_g, ba_b, anim["samplers"][0]["input"]).reshape(-1)
    nf = len(t_arr)

    raw_pelv = np.zeros((nf, 3), dtype=np.float64)
    raw_rots: dict[int, np.ndarray] = {}
    for ch in anim["channels"]:
        sni = int(ch["target"]["node"])
        bname = ba_nodes[sni].get("name", "")
        ci = c_by_name.get(bname)
        arr = vd.read_glb_accessor(ba_g, ba_b, anim["samplers"][ch["sampler"]]["output"])
        if sni == ba_pelv_i and ch["target"]["path"] == "translation":
            raw_pelv = arr.reshape(-1, 3).astype(np.float64)
        elif ci is not None and ch["target"]["path"] == "rotation":
            raw_rots[ci] = arr.reshape(-1, 4).astype(np.float64)

    base_rots: list[dict[int, np.ndarray]] = []
    pelv_frames: list[np.ndarray] = []
    for k in range(nf):
        pelv_frames.append(np.array([0.0, 0.0, float(raw_pelv[k, 2])], dtype=np.float64))
        base_rots.append({ci: vd.qnorm(arr[k]) for ci, arr in raw_rots.items()})

    return _run_cloth_and_finalize(
        name="skill_tl_van_phat_leap_1to1",
        sfps=24.0,
        pelv_trans_frames=pelv_frames,
        base_rots=base_rots,
        cloth_sim=cloth_sim,
        carrier_nodes=carrier_nodes,
        target_idle_pelv0=fist_pelv0,
        target_idle_rot0=fist_rot0,
        recovery_blend_start=25,
        start_blend_end=2,
    )


def _sample_lib_rot_and_rm(
    lib: dcq.UnifiedReadyLibStore,
    rm_frames: list[dict[str, Any]],
    clip_name: str,
    f_exact: float,
) -> tuple[float, float, float, dict[int, np.ndarray]]:
    """Interpolate Co Long (fwdM, rightM, dyM) + skeleton rotations at fractional frame f_exact."""
    nf = len(rm_frames)
    fc = max(0.0, min(float(nf - 1), f_exact))
    k0 = int(math.floor(fc))
    k1 = min(nf - 1, k0 + 1)
    a = fc - k0
    fwd = float(rm_frames[k0]["fwdM"]) * (1.0 - a) + float(rm_frames[k1]["fwdM"]) * a
    right = float(rm_frames[k0]["rightM"]) * (1.0 - a) + float(rm_frames[k1]["rightM"]) * a
    dy = float(rm_frames[k0]["dyM"]) * (1.0 - a) + float(rm_frames[k1]["dyM"]) * a
    _, rots = lib.sample(clip_name, fc)
    return fwd, right, dy, rots


def _build_nhu_lai_palm_1to1(
    lib: dcq.UnifiedReadyLibStore,
    rm_clips: dict[str, Any],
    cloth_sim: vd.ClothChainSimPy,
    carrier_nodes: list[dict[str, Any]],
    fist_pelv0: np.ndarray,
    fist_rot0: dict[int, np.ndarray],
) -> dict[str, Any]:
    """Splice full Co Long 086a (ascent) + 086c (aerial palm smash & full return to 0,0) into 73f."""
    rm_a = rm_clips["gl_skill_empty_086a"]["frames"]
    rm_c = rm_clips["gl_skill_empty_086c"]["frames"]
    nf_a = 39
    nf_c = 34
    nf = nf_a + nf_c  # 73f -> Stage 1 (45f) + Stage 2 (28f), smash @ f50 (Stage 2 f5..6)
    base_dy = float(rm_a[0]["dyM"])  # ~ -0.012m -> maps cleanly onto fist_pelv0[2]
    pelv_frames: list[np.ndarray] = []
    base_rots: list[dict[int, np.ndarray]] = []

    for k in range(nf):
        if k < nf_a:
            u = k / float(nf_a - 1)
            fwd, right, dy, rots = _sample_lib_rot_and_rm(lib, rm_a, "gl_skill_empty_086a", u * (len(rm_a) - 1))
        else:
            u = (k - nf_a + 1) / float(nf_c)
            fwd, right, dy, rots = _sample_lib_rot_and_rm(lib, rm_c, "gl_skill_empty_086c", u * (len(rm_c) - 1))
        pz = float(fist_pelv0[2]) - (dy - base_dy)
        pelv_frames.append(np.array([-fwd, -right, pz], dtype=np.float64))
        base_rots.append(rots)

    return _run_cloth_and_finalize(
        name="skill_tl_nhu_lai_palm_1to1",
        sfps=24.0,
        pelv_trans_frames=pelv_frames,
        base_rots=base_rots,
        cloth_sim=cloth_sim,
        carrier_nodes=carrier_nodes,
        target_idle_pelv0=fist_pelv0,
        target_idle_rot0=fist_rot0,
        recovery_blend_start=60,
        start_blend_end=3,
    )


def _remap_clip_rot_nodes(
    baked: dict[str, Any], src_nodes: list[dict[str, Any]], dst_nodes: list[dict[str, Any]]
) -> dict[str, Any]:
    """Ensure rot_tracks & pelv_idx match destination GLB node indices."""
    dst_by_name = {n.get("name", ""): i for i, n in enumerate(dst_nodes)}
    remapped: dict[int, np.ndarray] = {}
    for ci, arr in baked["rot_tracks"].items():
        di = dst_by_name.get(src_nodes[ci].get("name", ""))
        if di is not None:
            remapped[di] = arr
    return {
        "name": baked["name"],
        "times": baked["times"],
        "pelv_idx": int(dst_by_name["Bip001 Pelvis"]),
        "pelv_trans": baked["pelv_trans"],
        "rot_tracks": remapped,
    }


def _trim_preserved_clip_static_tracks(
    clip: dict[str, Any], carrier_nodes: list[dict[str, Any]], idle_rot0: dict[int, np.ndarray]
) -> dict[str, Any]:
    """Trim perfectly constant near-rest finger tracks ONLY on bulky unchanged clips if needed."""
    # NOTE: preserve rotation tracks matching idle_rot0; drop only < 0.05 deg static no-op tracks.
    kept: dict[int, np.ndarray] = {}
    for ci, arr in clip["rot_tracks"].items():
        rest_q = np.array(carrier_nodes[ci].get("rotation", [0.0, 0.0, 0.0, 1.0]), dtype=np.float64)
        q0 = arr[0].astype(np.float64)
        span = max(vd.qangle_deg(arr[k].astype(np.float64), q0) for k in range(len(arr)))
        dev = vd.qangle_deg(q0, rest_q)
        idle_dev = vd.qangle_deg(idle_rot0[ci], rest_q) if ci in idle_rot0 else 0.0
        if span < 0.05 and dev < 0.05 and idle_dev < 0.05:
            continue
        kept[ci] = arr
    return {**clip, "rot_tracks": kept}


def main() -> None:
    donor_g, donor_b = vd.load_glb_parts(vd.DONOR_CARRIER_GLB_PATH)
    c_nodes = donor_g["nodes"]
    c_pelv = next(i for i, n in enumerate(c_nodes) if n.get("name") == "Bip001 Pelvis")
    cloth_sim = vd.ClothChainSimPy(c_nodes)
    lib = dcq.UnifiedReadyLibStore(dcq.resolve_ready_lib_root(), c_nodes)
    rm_clips = json.loads(RM_PATH.read_text(encoding="utf-8"))["clips"]

    # 1. hero_anim_vo_mon_quyen.glb: preserve 5 Da Cau Quyen clips + append 3 fixed Shaolin #1 clips
    print("=== Rebuilding hero_anim_vo_mon_quyen.glb ===")
    quyen_g, quyen_b = vd.load_glb_parts(QUYEN_GLB)
    q_nodes = quyen_g["nodes"]
    q_pelv = next(i for i, n in enumerate(q_nodes) if n.get("name") == "Bip001 Pelvis")
    fist_pelv0, fist_rot0 = _load_pose_f0_by_name(BA026_GLB, "combat_idle_fist", c_nodes)
    quyen_clips = [_extract_preserved_clip(QUYEN_GLB, a["name"], q_pelv) for a in quyen_g["animations"][:5]]
    for baked in [
        _bake_from_ready_lib(
            lib, rm_clips, cloth_sim, c_nodes, "attack_tl_shoulder_1to1", "gl_skill_empty_025",
            fist_pelv0, fist_rot0, recovery_blend_start=38, start_blend_end=3
        ),
        _build_van_phat_leap_1to1(cloth_sim, c_nodes, fist_pelv0, fist_rot0),
        _build_nhu_lai_palm_1to1(lib, rm_clips, cloth_sim, c_nodes, fist_pelv0, fist_rot0),
    ]:
        quyen_clips.append(_remap_clip_rot_nodes(baked, c_nodes, q_nodes))
    vd.pack_baked_clips_to_glb(quyen_g, quyen_b, q_nodes, quyen_clips, QUYEN_GLB)

    # 2. hero_anim_thieu_lam_con.glb: preserve 6 clips, rebuild attack_vd_dinh_giang_1 (71f) & skill_vd_hoanh_tao (57f)
    print("\n=== Rebuilding hero_anim_thieu_lam_con.glb ===")
    con_g, con_b = vd.load_glb_parts(CON_GLB)
    con_nodes = con_g["nodes"]
    con_pelv = next(i for i, n in enumerate(con_nodes) if n.get("name") == "Bip001 Pelvis")
    staff_pelv0, staff_rot0 = _load_pose_f0_by_name(CON_GLB, "combat_idle_staff", c_nodes)
    con_clips: list[dict[str, Any]] = []
    for a in con_g["animations"]:
        aname = a["name"]
        if aname == "attack_vd_dinh_giang_1":
            b = _bake_from_ready_lib(
                lib, rm_clips, cloth_sim, c_nodes, "attack_vd_dinh_giang_1", "gl_skill_both_006",
                staff_pelv0, staff_rot0, recovery_blend_start=58, start_blend_end=4
            )
            con_clips.append(_remap_clip_rot_nodes(b, c_nodes, con_nodes))
        elif aname == "skill_vd_hoanh_tao":
            b = _bake_from_ready_lib(
                lib, rm_clips, cloth_sim, c_nodes, "skill_vd_hoanh_tao", "gl_skill_both_009",
                staff_pelv0, staff_rot0, recovery_blend_start=48, start_blend_end=3
            )
            con_clips.append(_remap_clip_rot_nodes(b, c_nodes, con_nodes))
        else:
            preserved = _extract_preserved_clip(CON_GLB, aname, con_pelv)
            con_clips.append(_trim_preserved_clip_static_tracks(preserved, con_nodes, staff_rot0))
    vd.pack_baked_clips_to_glb(con_g, con_b, con_nodes, con_clips, CON_GLB)

    # 3. hero_anim_thieu_lam_dao.glb: preserve 6 clips, rebuild 6 saber clips with full 1:1 root motion
    print("\n=== Rebuilding hero_anim_thieu_lam_dao.glb ===")
    dao_g, dao_b = vd.load_glb_parts(DAO_GLB)
    dao_nodes = dao_g["nodes"]
    dao_pelv = next(i for i, n in enumerate(dao_nodes) if n.get("name") == "Bip001 Pelvis")
    saber_pelv0, saber_rot0 = _load_pose_f0_by_name(DAO_GLB, "combat_idle_saber", c_nodes)
    dao_rebuild_map = {
        "attack_nm_tu_bi_1": ("gl_skill_single_100", 21, 2),
        "attack_nm_tu_bi_2": ("gl_skill_single_101", 22, 2),
        "attack_nm_tu_bi_3": ("gl_skill_single_015", 26, 3),
        "attack_nm_phach_tuyet_1": ("gl_skill_single_012", 70, 3),
        "skill_nm_bat_phuong": ("gl_skill_single_011", 40, 3),
        "skill_nm_khai_thien": ("gl_skill_single_039", 60, 3),
    }
    dao_clips: list[dict[str, Any]] = []
    for a in dao_g["animations"]:
        aname = a["name"]
        if aname in dao_rebuild_map:
            lib_name, rec_start, start_b = dao_rebuild_map[aname]
            b = _bake_from_ready_lib(
                lib, rm_clips, cloth_sim, c_nodes, aname, lib_name,
                saber_pelv0, saber_rot0, recovery_blend_start=rec_start, start_blend_end=start_b
            )
            dao_clips.append(_remap_clip_rot_nodes(b, c_nodes, dao_nodes))
        else:
            dao_clips.append(_extract_preserved_clip(DAO_GLB, aname, dao_pelv))
    vd.pack_baked_clips_to_glb(dao_g, dao_b, dao_nodes, dao_clips, DAO_GLB)


if __name__ == "__main__":
    main()
