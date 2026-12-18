#!/usr/bin/env python3
"""
Pack Du Tien Dao & Core Hero Animation Pack v2 -> hero_anim_du_tien_dao.glb
===========================================================================
Zero-Unity pure-Python packer unifying Co Long ('colong') and Ha Lac ('halac')
ready libraries plus already-curated weapon kata clips from sibling hero GLBs.

Canonical clips produced (~36 clips):
  1. Lotus Meditation Trilogy (<= 0.05 deg seamless across stand <-> lotus):
     - rest, drill_noi_cong, rest_enter, rest_exit
  2. 6 Luc Nghe, 3 San Xuat & Transitions (2.0-4.0s loops, root XZ clamped):
     - drill_nganh_cong, drill_doc_sach, drill_nhan_nhi_cong, drill_khinh_cong
     - art_cau_ca, art_cau_ca_wait
     - sit_enter, sit_exit, art_cam_nghe, art_ky_nghe
     - art_y_thuat, art_doc_thuat
     - crouch_enter, art_trong_duoc, crouch_exit
     - forge_enter, art_cong_tuong, forge_exit
     - art_tuu_nghe, art_khai_khoang
  3. 6 Weapon Training Drills (repeating 2.0-4.0s katas, root XZ clamped):
     - drill_weapon_quyen, drill_weapon_kiem, drill_weapon_dao
     - drill_weapon_con, drill_weapon_amkhi, drill_weapon_amluat (with ha_Hand_R)
  4. Than Phap Jumping & Locomotion/Combat One-Shots:
     - jump_start, jump_air (pelvisY=0), jump_backflip (pelvisY clamped), jump_land
     - run_stop, draw_weapon, sheath_weapon

Drops obsolete art_nuoi_tam, art_cam_ky_tra, art_y_doc_luyen_dan.
"""

from __future__ import annotations

import copy
import math
import sys
from pathlib import Path
from typing import Any

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))

import pack_vo_dang_all_3_kits_assets as pk  # noqa: E402
import pack_vo_mon_da_cau_quyen_assets as dcq  # noqa: E402

pk.MAX_ANIM_PACK_BYTES = 16_000_000

OUT_GLB = pk.ACTORS_DIR / "anims" / "hero_anim_du_tien_dao.glb"
STAND_CLIP = "m_stand00_await00"
LOTUS_CLIP = "m_sit61_await00"
STAND_PELV_Z = -0.015


def build_carrier_with_hand_attachments() -> tuple[dict[str, Any], bytes, list[dict[str, Any]]]:
    """Load slim carrier GLB and ensure ha_Hand_L / ha_Hand_R attachment bones exist."""
    donor_gltf, donor_bin = pk.load_glb_parts(pk.DONOR_CARRIER_GLB_PATH)
    ba_gltf, _ = pk.load_glb_parts(pk.BA026_GLB_PATH)
    carrier_nodes = copy.deepcopy(donor_gltf["nodes"])
    by_name = {nd.get("name", ""): i for i, nd in enumerate(carrier_nodes)}
    ba_by_name = {nd.get("name", ""): i for i, nd in enumerate(ba_gltf["nodes"])}

    for hand_bone, ha_name in (("Bip001 L Hand", "ha_Hand_L"), ("Bip001 R Hand", "ha_Hand_R")):
        if ha_name in by_name or ha_name not in ba_by_name or hand_bone not in by_name:
            continue
        ba_ha = ba_gltf["nodes"][ba_by_name[ha_name]]
        new_node: dict[str, Any] = {"name": ha_name}
        for key in ("translation", "rotation", "scale"):
            if key in ba_ha:
                new_node[key] = copy.deepcopy(ba_ha[key])
        new_idx = len(carrier_nodes)
        carrier_nodes.append(new_node)
        parent_node = carrier_nodes[by_name[hand_bone]]
        parent_node.setdefault("children", []).append(new_idx)
        by_name[ha_name] = new_idx

    return donor_gltf, donor_bin, carrier_nodes


def _resample_ready_clip(
    store: dcq.UnifiedReadyLibStore,
    clip_name: str,
    out_frames: int,
    src_start: float = 0.0,
    src_end: float | None = None,
) -> tuple[list[float], list[dict[int, np.ndarray]]]:
    c = store.get_clip(clip_name)
    nf = int(c["nf"])
    end_f = float(nf - 1) if src_end is None else max(float(src_start), min(float(nf - 1), float(src_end)))
    raw_dys: list[float] = []
    base_rots: list[dict[int, np.ndarray]] = []
    for k in range(out_frames):
        u = 0.0 if out_frames <= 1 else k / float(out_frames - 1)
        frame_f = float(src_start) + u * (end_f - float(src_start))
        dy, rmap = store.sample(clip_name, frame_f)
        raw_dys.append(float(dy))
        base_rots.append(rmap)
    return raw_dys, base_rots


def _extract_glb_clip_frames(
    glb_path: Path,
    clip_name: str,
    carrier_nodes: list[dict[str, Any]],
    start_sec: float = 0.0,
    end_sec: float | None = None,
    out_frames: int | None = None,
) -> tuple[int, float, list[float], list[dict[int, np.ndarray]]]:
    """Extract and optionally slice/resample an existing baked hero GLB clip onto carrier_nodes."""
    gltf, bin_bytes = pk.load_glb_parts(glb_path)
    nodes = gltf["nodes"]
    carrier_by_name = {nd.get("name", ""): i for i, nd in enumerate(carrier_nodes)}
    rest_r = {
        i: pk.qnorm(np.array(nd.get("rotation", [0.0, 0.0, 0.0, 1.0]), dtype=np.float64))
        for i, nd in enumerate(carrier_nodes)
    }

    anim = next((a for a in gltf.get("animations", []) if a.get("name") == clip_name), None)
    if anim is None:
        raise KeyError(f"Animation '{clip_name}' not found in {glb_path}")

    rot_tracks: dict[int, tuple[np.ndarray, np.ndarray]] = {}
    pelv_track: tuple[np.ndarray, np.ndarray] | None = None
    max_t = 0.0
    for ch in anim["channels"]:
        tgt_node = ch["target"].get("node")
        if tgt_node is None:
            continue
        bname = nodes[tgt_node].get("name", "")
        path = ch["target"].get("path")
        samp = anim["samplers"][ch["sampler"]]
        ts = pk.read_glb_accessor(gltf, bin_bytes, samp["input"]).astype(np.float64)
        vals = pk.read_glb_accessor(gltf, bin_bytes, samp["output"]).astype(np.float64)
        if len(ts) > 0:
            max_t = max(max_t, float(ts[-1]))
        if path == "translation" and bname == "Bip001 Pelvis":
            pelv_track = (ts, vals)
        elif path == "rotation" and bname in carrier_by_name:
            ci = carrier_by_name[bname]
            rot_tracks[ci] = (ts, vals)

    if pelv_track is None:
        raise RuntimeError(f"Clip '{clip_name}' in {glb_path} missing Bip001 Pelvis translation")

    t0 = max(0.0, float(start_sec))
    t1 = max_t if end_sec is None else min(max_t, float(end_sec))
    src_nf = len(pelv_track[0])
    nf = int(out_frames if out_frames is not None else max(2, round((t1 - t0) * 24.0) + 1 if end_sec is not None else src_nf))
    sfps = 24.0

    def _sample_vec3(ts: np.ndarray, vs: np.ndarray, t: float) -> np.ndarray:
        if t <= ts[0]:
            return vs[0]
        if t >= ts[-1]:
            return vs[-1]
        i = int(np.searchsorted(ts, t, side="right")) - 1
        i = max(0, min(len(ts) - 2, i))
        span = float(ts[i + 1] - ts[i])
        u = 0.0 if span <= 1e-8 else (t - float(ts[i])) / span
        return vs[i] * (1.0 - u) + vs[i + 1] * u

    def _sample_quat(ts: np.ndarray, vs: np.ndarray, t: float) -> np.ndarray:
        if t <= ts[0]:
            return pk.qnorm(vs[0])
        if t >= ts[-1]:
            return pk.qnorm(vs[-1])
        i = int(np.searchsorted(ts, t, side="right")) - 1
        i = max(0, min(len(ts) - 2, i))
        span = float(ts[i + 1] - ts[i])
        u = 0.0 if span <= 1e-8 else (t - float(ts[i])) / span
        return pk.qslerp(pk.qnorm(vs[i]), pk.qnorm(vs[i + 1]), u)

    pelv_tzs: list[float] = []
    base_rots: list[dict[int, np.ndarray]] = []
    for k in range(nf):
        u = 0.0 if nf <= 1 else k / float(nf - 1)
        tk = t0 + u * (t1 - t0)
        pv = _sample_vec3(pelv_track[0], pelv_track[1], tk)
        pelv_tzs.append(float(pv[2]))
        rmap: dict[int, np.ndarray] = {}
        for ci, (ts, vs) in rot_tracks.items():
            rmap[ci] = _sample_quat(ts, vs, tk)
        for ci, rq in rest_r.items():
            if ci not in rmap:
                rmap[ci] = rq.copy()
        base_rots.append(rmap)

    return nf, sfps, pelv_tzs, base_rots


def _blend_frame_into_pose(
    rots: dict[int, np.ndarray],
    target_rots: dict[int, np.ndarray],
    rest_r: dict[int, np.ndarray],
    w_target: float,
) -> dict[int, np.ndarray]:
    if w_target <= 0.0:
        return {ci: q.copy() for ci, q in rots.items()}
    if w_target >= 1.0:
        out = {ci: q.copy() for ci, q in rots.items()}
        for ci, tq in target_rots.items():
            out[ci] = tq.copy()
        return out
    out: dict[int, np.ndarray] = {}
    for ci in set(rots.keys()) | set(target_rots.keys()):
        qa = rots.get(ci, rest_r[ci])
        qb = target_rots.get(ci, rest_r[ci])
        out[ci] = pk.qslerp(qa, qb, w_target)
    return out


def _stitch_rot_sequences(
    segments: list[tuple[list[float], list[dict[int, np.ndarray]]]],
    rest_r: dict[int, np.ndarray],
    blend_frames: int = 4,
) -> tuple[list[float], list[dict[int, np.ndarray]]]:
    """Concatenate multiple (raw_dys, base_rots) clips with smooth transition crossfades."""
    out_dys: list[float] = []
    out_rots: list[dict[int, np.ndarray]] = []
    for seg_i, (seg_dys, seg_rots) in enumerate(segments):
        if seg_i == 0:
            out_dys.extend(seg_dys)
            out_rots.extend({ci: q.copy() for ci, q in r.items()} for r in seg_rots)
            continue
        k_blend = min(blend_frames, len(out_rots), len(seg_rots))
        if k_blend > 0:
            tail_idx = len(out_rots) - k_blend
            for j in range(k_blend):
                w = pk.smoothstep01((j + 1) / float(k_blend + 1))
                out_dys[tail_idx + j] = out_dys[tail_idx + j] * (1.0 - w) + seg_dys[j] * w
                out_rots[tail_idx + j] = _blend_frame_into_pose(out_rots[tail_idx + j], seg_rots[j], rest_r, w)
        out_dys.extend(seg_dys[k_blend:])
        out_rots.extend({ci: q.copy() for ci, q in r.items()} for r in seg_rots[k_blend:])
    return out_dys, out_rots


def _max_rot_diff_deg(r_a: dict[int, np.ndarray], r_b: dict[int, np.ndarray]) -> float:
    worst = 0.0
    for ci in set(r_a.keys()) & set(r_b.keys()):
        ang = pk.qangle_deg(r_a[ci], r_b[ci])
        if ang > worst:
            worst = ang
    return worst


_Q_BIP = np.array([0.5, -0.5, 0.5, 0.5], dtype=np.float64)


def _pelvis_yaw_deg(pelv_q: np.ndarray, ref_pelv_q: np.ndarray) -> float:
    w_cur = pk.qmul(_Q_BIP, pelv_q)
    w_ref = pk.qmul(_Q_BIP, ref_pelv_q)
    dq = pk.qnorm(pk.qmul(w_cur, pk.qconj(w_ref)))
    if dq[3] < 0.0:
        dq = -dq
    return math.degrees(2.0 * math.atan2(float(dq[1]), max(1e-8, float(dq[3]))))


def _normalize_clip_yaw(
    rots_list: list[dict[int, np.ndarray]],
    pelv_idx: int,
    ref_pelv_q: np.ndarray,
    target_yaw_deg: float = 0.0,
) -> list[dict[int, np.ndarray]]:
    """Center a clip/segment's median pelvis world-Y yaw cleanly without altering limb joints."""
    yaws = sorted(_pelvis_yaw_deg(r.get(pelv_idx, ref_pelv_q), ref_pelv_q) for r in rots_list)
    med_yaw = yaws[len(yaws) // 2]
    shift_deg = float(target_yaw_deg) - med_yaw
    if abs(shift_deg) <= 0.5:
        return [{ci: q.copy() for ci, q in r.items()} for r in rots_list]
    q_corr = pk.q_axis_angle(np.array([0.0, 1.0, 0.0], dtype=np.float64), math.radians(shift_deg))
    q_bip_conj = pk.qconj(_Q_BIP)
    out: list[dict[int, np.ndarray]] = []
    for r in rots_list:
        nr = {ci: q.copy() for ci, q in r.items()}
        pq = nr.get(pelv_idx, ref_pelv_q)
        w_new = pk.qnorm(pk.qmul(q_corr, pk.qmul(_Q_BIP, pq)))
        nr[pelv_idx] = pk.qnorm(pk.qmul(q_bip_conj, w_new))
        out.append(nr)
    return out


def _resample_sequence(
    dys: list[float],
    rots: list[dict[int, np.ndarray]],
    out_frames: int,
    rest_r: dict[int, np.ndarray],
) -> tuple[list[float], list[dict[int, np.ndarray]]]:
    if len(rots) <= 1 or out_frames == len(rots):
        return list(dys), [{ci: q.copy() for ci, q in r.items()} for r in rots]
    out_dys: list[float] = []
    out_rots: list[dict[int, np.ndarray]] = []
    n_src = len(rots)
    all_keys = set().union(*(r.keys() for r in rots))
    for k in range(out_frames):
        u = 0.0 if out_frames <= 1 else k / float(out_frames - 1)
        pos = u * float(n_src - 1)
        i0 = min(n_src - 1, max(0, int(math.floor(pos))))
        i1 = min(n_src - 1, i0 + 1)
        t = pos - i0
        out_dys.append(dys[i0] * (1.0 - t) + dys[i1] * t)
        rm: dict[int, np.ndarray] = {}
        ra, rb = rots[i0], rots[i1]
        for ci in all_keys:
            qa = ra.get(ci, rest_r[ci])
            qb = rb.get(ci, rest_r[ci])
            rm[ci] = pk.qslerp(qa, qb, t)
        out_rots.append(rm)
    return out_dys, out_rots


def _mirror_clip_yz(
    dys: list[float],
    rots: list[dict[int, np.ndarray]],
    cloth_sim: pk.ClothChainSimPy,
    rest_w_rot_mat: list[np.ndarray],
    mirror_idx: dict[int, int],
) -> tuple[list[float], list[dict[int, np.ndarray]]]:
    m_rots = [dcq.mirror_pose_world_yz(r, dy, cloth_sim, rest_w_rot_mat, mirror_idx) for dy, r in zip(dys, rots)]
    dcq.enforce_hemisphere_continuity(m_rots)
    return list(dys), m_rots


def _seal_one_shot_endpoints(
    raw_dys: list[float],
    base_rots: list[dict[int, np.ndarray]],
    rest_r: dict[int, np.ndarray],
    start_pose: dict[int, np.ndarray] | None,
    start_dy: float | None,
    start_blend_len: int,
    end_pose: dict[int, np.ndarray] | None,
    end_dy: float | None,
    end_blend_len: int,
) -> tuple[list[float], list[dict[int, np.ndarray]]]:
    nf = len(base_rots)
    dys = list(raw_dys)
    rots = [{ci: q.copy() for ci, q in r.items()} for r in base_rots]
    if start_pose is not None and start_blend_len > 0:
        sb = min(nf - 1, start_blend_len)
        for k in range(sb + 1):
            w = 1.0 - pk.smoothstep01(k / float(max(1, sb)))
            rots[k] = _blend_frame_into_pose(rots[k], start_pose, rest_r, w)
            if start_dy is not None:
                dys[k] = dys[k] * (1.0 - w) + start_dy * w
    if end_pose is not None and end_blend_len > 0:
        eb = min(nf - 1, end_blend_len)
        for k in range(nf - 1 - eb, nf):
            u = (k - (nf - 1 - eb)) / float(max(1, eb))
            w = 1.0 if k == nf - 1 else pk.smoothstep01(u)
            rots[k] = _blend_frame_into_pose(rots[k], end_pose, rest_r, w)
            if end_dy is not None:
                dys[k] = dys[k] * (1.0 - w) + end_dy * w
    return dys, rots


def _seal_loop_wrap(
    raw_dys: list[float],
    base_rots: list[dict[int, np.ndarray]],
    rest_r: dict[int, np.ndarray],
    blend_frames: int = 8,
) -> tuple[list[float], list[dict[int, np.ndarray]]]:
    nf = len(base_rots)
    dys = list(raw_dys)
    rots = [{ci: q.copy() for ci, q in r.items()} for r in base_rots]
    if nf <= 4 or blend_frames <= 0:
        return dys, rots
    eb = min(nf - 2, blend_frames)
    target_pose = rots[0]
    target_dy = dys[0]
    end_reach = max(1, nf - 4)
    start_k = max(1, end_reach - eb)
    span = float(max(1, end_reach - start_k))
    for k in range(start_k, nf):
        u = min(1.0, (k - start_k) / span)
        w = 1.0 if k >= end_reach else pk.smoothstep01(u)
        rots[k] = _blend_frame_into_pose(rots[k], target_pose, rest_r, w)
        dys[k] = dys[k] * (1.0 - w) + target_dy * w
    return dys, rots


def _bake_preserved_glb_clip(
    name: str,
    src_glb: Path,
    src_clip_name: str,
    carrier_nodes: list[dict[str, Any]],
    cloth_sim: pk.ClothChainSimPy,
    target_duration_sec: float | None = None,
    clamp_pelvis_air: bool = False,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Preserve an already-cloth-baked clip cleanly inside the unified bank."""
    gltf, bin_bytes = pk.load_glb_parts(src_glb)
    anim = next(a for a in gltf["animations"] if a["name"] == src_clip_name)
    max_t = 0.0
    for s in anim["samplers"]:
        ts = pk.read_glb_accessor(gltf, bin_bytes, s["input"])
        max_t = max(max_t, float(ts[-1]))
    out_nf = int(round(target_duration_sec * 24.0)) + 1 if target_duration_sec is not None else None
    nf, sfps, pelv_tzs, base_rots = _extract_glb_clip_frames(
        src_glb, src_clip_name, carrier_nodes, 0.0, max_t, out_frames=out_nf
    )
    pelv_idx = cloth_sim.by_name["Bip001 Pelvis"]
    times = np.array([k / sfps for k in range(nf)], dtype=np.float32)
    pelv_arr = np.zeros((nf, 3), dtype=np.float32)
    for k in range(nf):
        tz = float(pelv_tzs[k])
        if clamp_pelvis_air and tz < STAND_PELV_Z:
            tz = STAND_PELV_Z
        pelv_arr[k, 2] = tz

    # Build filtered rotation tracks matching bake_single_clip conventions
    all_nodes = sorted(set().union(*(r.keys() for r in base_rots)))
    rot_tracks: dict[int, np.ndarray] = {}
    for ci in all_nodes:
        bl = carrier_nodes[ci].get("name", "").lower()
        if any(s in bl for s in ("cloth_coat_", "cloth_scarf_", "cloth_rope_", "cloth_hair_")):
            continue
        seq = np.zeros((nf, 4), dtype=np.float32)
        rest_q = cloth_sim.rest_r[ci]
        max_dev = 0.0
        prev = base_rots[0][ci]
        for k in range(nf):
            qk = pk.qnorm(base_rots[k][ci])
            if k > 0 and float(np.dot(prev, qk)) < 0.0:
                qk = -qk
            prev = qk
            seq[k] = qk.astype(np.float32)
            max_dev = max(max_dev, pk.qangle_deg(qk, rest_q))
        if max_dev > 0.25:
            rot_tracks[ci] = seq

    baked = {"name": name, "times": times, "pelv_idx": pelv_idx, "pelv_trans": pelv_arr, "rot_tracks": rot_tracks}
    loop_diff = _max_rot_diff_deg(base_rots[0], base_rots[-1])
    stats = {
        "name": name,
        "frames": nf,
        "fps": int(sfps),
        "durationSec": round(float(times[-1]), 3),
        "pelvisMinZ": round(float(pelv_arr[:, 2].min()), 4),
        "pelvisMaxZ": round(float(pelv_arr[:, 2].max()), 4),
        "loopDiffDeg": round(loop_diff, 4),
        "rotChannels": len(rot_tracks),
    }
    print(
        f"  [CLIP] {name:28s}: {nf:2d}f @ {int(sfps):2d}fps ({times[-1]:.3f}s), "
        f"rotCh={len(rot_tracks):2d}, pelvZ=[{stats['pelvisMinZ']:+.4f},{stats['pelvisMaxZ']:+.4f}], "
        f"loopDiff={loop_diff:.4f}deg [preserved]"
    )
    return baked, stats


def main() -> int:
    existing_dtd = pk.ACTORS_DIR / "anims" / "hero_anim_du_tien_dao.glb"
    quyen_glb = pk.ACTORS_DIR / "anims" / "hero_anim_vo_mon_quyen.glb"
    kiem_glb = pk.ACTORS_DIR / "anims" / "hero_anim_vo_dang_kiem.glb"
    dao_glb = pk.ACTORS_DIR / "anims" / "hero_anim_thieu_lam_dao.glb"
    con_glb = pk.ACTORS_DIR / "anims" / "hero_anim_thieu_lam_con.glb"

    donor_gltf, donor_bin, carrier_nodes = build_carrier_with_hand_attachments()
    cloth_sim = pk.ClothChainSimPy(carrier_nodes)
    pelv_idx = cloth_sim.by_name["Bip001 Pelvis"]
    mirror_idx = dcq.build_lr_mirror_map(cloth_sim)
    _, rest_w_q = cloth_sim._compute_fk({}, np.array([0.0, 0.0, 0.0], dtype=np.float64))
    rest_w_rot_mat = [dcq.quat_to_mat3(q) for q in rest_w_q]
    lib_root = dcq.resolve_ready_lib_root()
    colong = dcq.UnifiedReadyLibStore(lib_root, carrier_nodes, game="colong")
    halac = dcq.UnifiedReadyLibStore(lib_root, carrier_nodes, game="halac")

    baked_clips: list[dict[str, Any]] = []
    stats_list: list[dict[str, Any]] = []

    def _run_bake(
        name: str,
        sfps: float,
        is_loop: bool,
        raw_dys: list[float],
        base_rots: list[dict[int, np.ndarray]],
        anchor_pelv: np.ndarray | None = None,
        anchor_rot: dict[int, np.ndarray] | None = None,
        recovery_start: int | None = None,
        start_blend_end: int | None = None,
        require_idle_end: bool = False,
        clamp_pelvis_tz_min: float | None = None,
        force_pelvis_tz: float | None = None,
    ) -> tuple[np.ndarray, dict[int, np.ndarray]]:
        baked, out_p0, out_r0, st = pk.bake_single_clip(
            name=name,
            nf=len(base_rots),
            sfps=sfps,
            is_loop=is_loop,
            raw_dys=raw_dys,
            base_rots=base_rots,
            cloth_sim=cloth_sim,
            carrier_nodes=carrier_nodes,
            target_idle_pelv0=anchor_pelv,
            target_idle_rot0=anchor_rot,
            recovery_blend_start=recovery_start,
            start_blend_end=start_blend_end,
            root_xz_frames=None,
            require_idle_end=require_idle_end,
        )
        if force_pelvis_tz is not None:
            baked["pelv_trans"][:, 2] = float(force_pelvis_tz)
            st["pelvisMinZ"] = round(float(force_pelvis_tz), 4)
            st["pelvisMaxZ"] = round(float(force_pelvis_tz), 4)
        elif clamp_pelvis_tz_min is not None:
            baked["pelv_trans"][:, 2] = np.maximum(baked["pelv_trans"][:, 2], float(clamp_pelvis_tz_min))
            st["pelvisMinZ"] = round(float(baked["pelv_trans"][:, 2].min()), 4)
            st["pelvisMaxZ"] = round(float(baked["pelv_trans"][:, 2].max()), 4)
        baked_clips.append(baked)
        stats_list.append(st)
        final_p0 = baked["pelv_trans"][0].astype(np.float64)
        final_r0 = {ci: arr[0].astype(np.float64) for ci, arr in baked["rot_tracks"].items()}
        for ci, rq in enumerate(cloth_sim.rest_r):
            final_r0.setdefault(ci, rq.copy())
        return final_p0, final_r0

    def _pin_post_cloth(
        baked_clip: dict[str, Any],
        target_pelv: np.ndarray,
        target_rots: dict[int, np.ndarray],
        pin_start: int = 0,
        pin_end: int = 0,
    ) -> None:
        pelv = baked_clip["pelv_trans"]
        tracks = baked_clip["rot_tracks"]
        nf = len(pelv)
        all_cis = sorted(set(tracks.keys()) | {ci for ci, tq in target_rots.items() if pk.qangle_deg(tq, cloth_sim.rest_r[ci]) > 0.25})
        for ci in all_cis:
            if ci not in tracks:
                tracks[ci] = np.tile(cloth_sim.rest_r[ci].astype(np.float32), (nf, 1))
        if pin_start > 0:
            sb = min(nf - 1, pin_start)
            for k in range(sb + 1):
                w = 1.0 - pk.smoothstep01(k / float(max(1, sb)))
                pelv[k, 2] = float(pelv[k, 2]) * (1.0 - w) + float(target_pelv[2]) * w
                for ci in all_cis:
                    tq = target_rots.get(ci, cloth_sim.rest_r[ci])
                    cur = tracks[ci][k].astype(np.float64)
                    q = pk.qslerp(cur, tq, w)
                    if k > 0 and float(np.dot(tracks[ci][k - 1], q)) < 0.0:
                        q = -q
                    tracks[ci][k] = q.astype(np.float32)
        if pin_end > 0:
            eb = min(nf - 1, pin_end)
            for k in range(nf - 1 - eb, nf):
                u = (k - (nf - 1 - eb)) / float(max(1, eb))
                w = 1.0 if k == nf - 1 else pk.smoothstep01(u)
                pelv[k, 2] = float(pelv[k, 2]) * (1.0 - w) + float(target_pelv[2]) * w
                for ci in all_cis:
                    tq = target_rots.get(ci, cloth_sim.rest_r[ci])
                    cur = tracks[ci][k].astype(np.float64)
                    q = pk.qslerp(cur, tq, w)
                    if k > 0 and float(np.dot(tracks[ci][k - 1], q)) < 0.0:
                        q = -q
                    tracks[ci][k] = q.astype(np.float32)

    # Anchor standing pose (m_stand00_await00 frame 0)
    stand_dy0, stand_r0 = colong.sample(STAND_CLIP, 0.0)
    stand_pelv_raw = stand_r0[pelv_idx].copy()
    stand_baked, _, _, _ = pk.bake_single_clip(
        name="_stand_ref",
        nf=49,
        sfps=24.0,
        is_loop=True,
        raw_dys=[stand_dy0] * 49,
        base_rots=[stand_r0] * 49,
        cloth_sim=cloth_sim,
        carrier_nodes=carrier_nodes,
        target_idle_pelv0=None,
        target_idle_rot0=None,
        recovery_blend_start=None,
        require_idle_end=False,
    )
    stand_pelv0 = stand_baked["pelv_trans"][0].astype(np.float64)
    stand_rot0 = {ci: arr[0].astype(np.float64) for ci, arr in stand_baked["rot_tracks"].items()}
    for ci, rq in enumerate(cloth_sim.rest_r):
        stand_rot0.setdefault(ci, rq.copy())

    # 1. Lotus Trilogy: rest, drill_noi_cong, rest_enter, rest_exit
    print("\n[Stage 1] Lotus Meditation Trilogy (m_sit61_await00 + snappy 0.50s sit60 enter/exit)...")
    lotus_dys, lotus_rots = _resample_ready_clip(colong, LOTUS_CLIP, 49)
    lotus_pelv0, lotus_rot0 = _run_bake("rest", 24.0, True, lotus_dys, lotus_rots)
    _run_bake(
        "drill_noi_cong",
        24.0,
        True,
        lotus_dys,
        lotus_rots,
        anchor_pelv=lotus_pelv0,
        anchor_rot=lotus_rot0,
    )

    # rest_enter: m_sit60_start00 speed-normalized to 19f @ 36fps (0.500s -> 600ms Rig2D)
    sit_start_dys, sit_start_rots = _resample_ready_clip(colong, "m_sit60_start00", 19)
    lotus_raw_dy0, lotus_raw_r0 = colong.sample(LOTUS_CLIP, 0.0)
    sit_start_dys, sit_start_rots = _seal_one_shot_endpoints(
        sit_start_dys,
        sit_start_rots,
        cloth_sim.rest_r,
        start_pose=stand_rot0,
        start_dy=stand_dy0,
        start_blend_len=2,
        end_pose=lotus_rot0,
        end_dy=lotus_raw_dy0,
        end_blend_len=8,
    )
    _run_bake(
        "rest_enter",
        36.0,
        False,
        sit_start_dys,
        sit_start_rots,
        anchor_pelv=stand_pelv0,
        anchor_rot=stand_rot0,
        start_blend_end=2,
    )
    _pin_post_cloth(baked_clips[-1], lotus_pelv0, lotus_rot0, pin_end=3)

    # rest_exit: m_sit60_stop00 speed-normalized to 19f @ 36fps (0.500s -> 600ms Rig2D)
    sit_stop_dys, sit_stop_rots = _resample_ready_clip(colong, "m_sit60_stop00", 19)
    sit_stop_dys, sit_stop_rots = _seal_one_shot_endpoints(
        sit_stop_dys,
        sit_stop_rots,
        cloth_sim.rest_r,
        start_pose=lotus_rot0,
        start_dy=lotus_raw_dy0,
        start_blend_len=7,
        end_pose=stand_rot0,
        end_dy=stand_dy0,
        end_blend_len=3,
    )
    _run_bake(
        "rest_exit",
        36.0,
        False,
        sit_stop_dys,
        sit_stop_rots,
        anchor_pelv=stand_pelv0,
        anchor_rot=stand_rot0,
        recovery_start=15,
    )
    _pin_post_cloth(baked_clips[-1], lotus_pelv0, lotus_rot0, pin_start=3)
    _pin_post_cloth(baked_clips[-1], stand_pelv0, stand_rot0, pin_end=2)

    # 2. Preserved core drills (rescaled cleanly inside 2.0-4.0s loop range)
    print("\n[Stage 2] Preserved Homestead Drills & Lightness...")
    for cname, dur in (
        ("drill_nganh_cong", 3.5),
        ("drill_doc_sach", 3.5),
        ("drill_nhan_nhi_cong", 3.5),
        ("drill_khinh_cong", None),
    ):
        b_c, s_c = _bake_preserved_glb_clip(cname, existing_dtd, cname, carrier_nodes, cloth_sim, dur)
        baked_clips.append(b_c)
        stats_list.append(s_c)

    # 3. 6 Luc Nghe & 3 San Xuat + Sit/Crouch/Forge transitions (all loops 2.0-4.0s, XZ=0)
    print("\n[Stage 3] 6 Luc Nghe, 3 San Xuat & Activity Transitions...")
    # Fishing (active + calm wait)
    d_fish1, r_fish1 = _resample_ready_clip(colong, "m_fisherman00_await01", 49)
    _run_bake("art_cau_ca", 24.0, True, d_fish1, r_fish1)
    d_fish0, r_fish0 = _resample_ready_clip(colong, "m_fisherman00_await00", 49)
    _run_bake("art_cau_ca_wait", 24.0, True, d_fish0, r_fish0)

    # Sit transitions + Zither (Cam, expressive f0..96) + Chess (Ky, active f240..336)
    d_zith, r_zith = _resample_ready_clip(colong, "gl_m_zither01", 73, src_start=0.0, src_end=96.0)
    r_zith = _normalize_clip_yaw(r_zith, pelv_idx, stand_pelv_raw)
    d_zith, r_zith = _seal_loop_wrap(d_zith, r_zith, cloth_sim.rest_r, 8)
    _run_bake("art_cam_nghe", 24.0, True, d_zith, r_zith)

    d_card, r_card = _resample_ready_clip(colong, "gl_m_card01", 73, src_start=240.0, src_end=336.0)
    r_card = _normalize_clip_yaw(r_card, pelv_idx, stand_pelv_raw)
    d_card, r_card = _seal_loop_wrap(d_card, r_card, cloth_sim.rest_r, 8)
    _run_bake("art_ky_nghe", 24.0, True, d_card, r_card)

    sit_en_dys, sit_en_rots = _resample_ready_clip(colong, "gl_m_sitdown01", 13)
    sit_en_rots = _normalize_clip_yaw(sit_en_rots, pelv_idx, stand_pelv_raw)
    sit_en_dys, sit_en_rots = _seal_one_shot_endpoints(
        sit_en_dys, sit_en_rots, cloth_sim.rest_r, stand_rot0, stand_dy0, 3, None, None, 0
    )
    _run_bake("sit_enter", 24.0, False, sit_en_dys, sit_en_rots, anchor_pelv=stand_pelv0, anchor_rot=stand_rot0, start_blend_end=2)

    sit_ex_dys, sit_ex_rots = _resample_ready_clip(colong, "gl_m_situp01", 13)
    sit_ex_rots = _normalize_clip_yaw(sit_ex_rots, pelv_idx, stand_pelv_raw)
    sit_ex_dys, sit_ex_rots = _seal_one_shot_endpoints(
        sit_ex_dys, sit_ex_rots, cloth_sim.rest_r, None, None, 0, stand_rot0, stand_dy0, 3
    )
    _run_bake("sit_exit", 24.0, False, sit_ex_dys, sit_ex_rots, anchor_pelv=stand_pelv0, anchor_rot=stand_rot0, recovery_start=9)

    # Y (kneeling fanning furnace, low fan only f42..76 skipping f34 forehead wipe),
    # Doc (1-knee cauldron tending colong:gl_m_crouch_search01b, yaw=0, zero lifted leg),
    # Herb (standing/bending harvest reaching raised 0.51m herb beds, yaw=0)
    d_y, r_y = _resample_ready_clip(colong, "gl_m_crouch_fan01", 61, src_start=42.0, src_end=76.0)
    r_y = _normalize_clip_yaw(r_y, pelv_idx, stand_pelv_raw)
    d_y, r_y = _seal_loop_wrap(d_y, r_y, cloth_sim.rest_r, 8)
    _run_bake("art_y_thuat", 24.0, True, d_y, r_y)

    d_doc, r_doc = _resample_ready_clip(colong, "gl_m_crouch_search01b", 61, src_start=0.0, src_end=120.0)
    r_doc = _normalize_clip_yaw(r_doc, pelv_idx, stand_pelv_raw)
    d_doc, r_doc = _seal_loop_wrap(d_doc, r_doc, cloth_sim.rest_r, 8)
    doc_p0, doc_r0 = _run_bake("art_doc_thuat", 24.0, True, d_doc, r_doc)

    d_herb, r_herb = _resample_ready_clip(colong, "gl_m_pickup02", 61, src_start=0.0, src_end=80.0)
    r_herb = _normalize_clip_yaw(r_herb, pelv_idx, stand_pelv_raw)
    d_herb, r_herb = _seal_loop_wrap(d_herb, r_herb, cloth_sim.rest_r, 8)
    _run_bake("art_trong_duoc", 24.0, True, d_herb, r_herb)

    # Crouch transitions (shared by art_y_thuat & art_doc_thuat, snappy 0.500s -> 600ms Rig2D)
    kneel_raw_dy0, _ = colong.sample("gl_m_crouch_search01b", 0.0)
    kneel_p0, kneel_r0 = doc_p0, doc_r0

    d_cen, r_cen = _resample_ready_clip(colong, "gl_m_crouch_search01a", 13)
    r_cen = _normalize_clip_yaw(r_cen, pelv_idx, stand_pelv_raw)
    d_cen, r_cen = _seal_one_shot_endpoints(
        d_cen, r_cen, cloth_sim.rest_r, stand_rot0, stand_dy0, 3, kneel_r0, kneel_raw_dy0, 3
    )
    _run_bake("crouch_enter", 24.0, False, d_cen, r_cen, anchor_pelv=stand_pelv0, anchor_rot=stand_rot0, start_blend_end=2)
    _pin_post_cloth(baked_clips[-1], kneel_p0, kneel_r0, pin_end=3)

    d_cex, r_cex = _resample_ready_clip(colong, "gl_m_crouch_search01c", 13)
    r_cex = _normalize_clip_yaw(r_cex, pelv_idx, stand_pelv_raw)
    d_cex, r_cex = _seal_one_shot_endpoints(
        d_cex, r_cex, cloth_sim.rest_r, kneel_r0, kneel_raw_dy0, 3, stand_rot0, stand_dy0, 3
    )
    _run_bake("crouch_exit", 24.0, False, d_cex, r_cex, anchor_pelv=stand_pelv0, anchor_rot=stand_rot0, recovery_start=9)
    _pin_post_cloth(baked_clips[-1], kneel_p0, kneel_r0, pin_start=3)
    _pin_post_cloth(baked_clips[-1], stand_pelv0, stand_rot0, pin_end=2)

    # Forging trilogy
    d_forge, r_forge = _resample_ready_clip(colong, "m_blacksmith00_await01", 63)
    r_forge = _normalize_clip_yaw(r_forge, pelv_idx, stand_pelv_raw)
    d_forge, r_forge = _seal_loop_wrap(d_forge, r_forge, cloth_sim.rest_r, 8)
    forge_p0, forge_r0 = _run_bake("art_cong_tuong", 24.0, True, d_forge, r_forge)
    forge_raw_dy0, _ = colong.sample("m_blacksmith00_await01", 0.0)

    d_fen, r_fen = _resample_ready_clip(colong, "m_blacksmith00_await01_start00", 13)
    r_fen = _normalize_clip_yaw(r_fen, pelv_idx, stand_pelv_raw)
    d_fen, r_fen = _seal_one_shot_endpoints(
        d_fen, r_fen, cloth_sim.rest_r, stand_rot0, stand_dy0, 3, forge_r0, forge_raw_dy0, 4
    )
    _run_bake("forge_enter", 24.0, False, d_fen, r_fen, anchor_pelv=stand_pelv0, anchor_rot=stand_rot0, start_blend_end=2)
    _pin_post_cloth(baked_clips[-1], forge_p0, forge_r0, pin_end=4)

    d_fex, r_fex = _resample_ready_clip(colong, "m_blacksmith00_await01_stop00", 13)
    r_fex = _normalize_clip_yaw(r_fex, pelv_idx, stand_pelv_raw)
    d_fex, r_fex = _seal_one_shot_endpoints(
        d_fex, r_fex, cloth_sim.rest_r, forge_r0, forge_raw_dy0, 4, stand_rot0, stand_dy0, 4
    )
    _run_bake("forge_exit", 24.0, False, d_fex, r_fex, anchor_pelv=stand_pelv0, anchor_rot=stand_rot0, recovery_start=9)
    _pin_post_cloth(baked_clips[-1], forge_p0, forge_r0, pin_start=4)
    _pin_post_cloth(baked_clips[-1], stand_pelv0, stand_rot0, pin_end=4)

    # Brewery & Mining
    d_brew, r_brew = _resample_ready_clip(colong, "gl_m_toast01b", 89)
    r_brew = _normalize_clip_yaw(r_brew, pelv_idx, stand_pelv_raw)
    d_brew, r_brew = _seal_loop_wrap(d_brew, r_brew, cloth_sim.rest_r, 8)
    _run_bake("art_tuu_nghe", 24.0, True, d_brew, r_brew)
    d_mine, r_mine = _resample_ready_clip(colong, "m_woodcutter00_cutwood01", 49)
    r_mine = _normalize_clip_yaw(r_mine, pelv_idx, stand_pelv_raw)
    d_mine, r_mine = _seal_loop_wrap(d_mine, r_mine, cloth_sim.rest_r, 8)
    _run_bake("art_khai_khoang", 24.0, True, d_mine, r_mine)

    # 4. 6 Weapon Training Drills (3-5 move sequential katas, yaw=0, ~3.75-3.92s)
    print("\n[Stage 4] 6 Weapon Training Drills (3-5 move katas, yaw normalized)...")

    # Fist/Palm 4-move kata (distinct from drill_nganh_cong!)
    _, _, d_q1, r_q1 = _extract_glb_clip_frames(quyen_glb, "attack_dc_chinh_kich_l", carrier_nodes, 0.0, 0.92, out_frames=23)
    _, _, d_q2, r_q2 = _extract_glb_clip_frames(quyen_glb, "attack_dc_cau_quyen_r", carrier_nodes, 0.0, 0.92, out_frames=23)
    _, _, d_q3, r_q3 = _extract_glb_clip_frames(quyen_glb, "attack_dc_tan_phach_3", carrier_nodes, 0.0, 1.10, out_frames=27)
    d_q4, r_q4 = _resample_ready_clip(colong, "gl_m_practice03", 35, src_start=0.0, src_end=90.0)
    q_segs = [
        ([-x for x in d_q1], _normalize_clip_yaw(r_q1, pelv_idx, stand_pelv_raw)),
        ([-x for x in d_q2], _normalize_clip_yaw(r_q2, pelv_idx, stand_pelv_raw)),
        ([-x for x in d_q3], _normalize_clip_yaw(r_q3, pelv_idx, stand_pelv_raw)),
        (d_q4, _normalize_clip_yaw(r_q4, pelv_idx, stand_pelv_raw)),
    ]
    d_quyen, r_quyen = _stitch_rot_sequences(q_segs, cloth_sim.rest_r, 4)
    d_quyen, r_quyen = _resample_sequence(d_quyen, r_quyen, 93, cloth_sim.rest_r)
    d_quyen, r_quyen = _seal_loop_wrap(d_quyen, r_quyen, cloth_sim.rest_r, 10)
    _run_bake("drill_weapon_quyen", 24.0, True, d_quyen, r_quyen)

    # Sword 5-move kata from vo_dang_kiem (per-segment yaw=0, grounded segments)
    _, _, d_k1, r_k1 = _extract_glb_clip_frames(kiem_glb, "attack_vd_lac_anh_022", carrier_nodes, 0.0, 1.10, out_frames=27)
    _, _, d_k2, r_k2 = _extract_glb_clip_frames(kiem_glb, "attack_vd_kiem_chi_1", carrier_nodes)
    _, _, d_k3, r_k3 = _extract_glb_clip_frames(kiem_glb, "attack_vd_kiem_chi_2", carrier_nodes)
    _, _, d_k4, r_k4 = _extract_glb_clip_frames(kiem_glb, "attack_vd_kiem_chi_3", carrier_nodes)
    _, _, d_k5, r_k5 = _extract_glb_clip_frames(kiem_glb, "parry_execute_sword", carrier_nodes, 0.15, 1.15, out_frames=25)
    k_segs = [
        ([-x for x in d_k1], _normalize_clip_yaw(r_k1, pelv_idx, stand_pelv_raw)),
        ([-x for x in d_k2], _normalize_clip_yaw(r_k2, pelv_idx, stand_pelv_raw)),
        ([-x for x in d_k3], _normalize_clip_yaw(r_k3, pelv_idx, stand_pelv_raw)),
        ([-x for x in d_k4], _normalize_clip_yaw(r_k4, pelv_idx, stand_pelv_raw)),
        ([-x for x in d_k5], _normalize_clip_yaw(r_k5, pelv_idx, stand_pelv_raw)),
    ]
    d_kiem, r_kiem = _stitch_rot_sequences(k_segs, cloth_sim.rest_r, 4)
    d_kiem, r_kiem = _resample_sequence(d_kiem, r_kiem, 93, cloth_sim.rest_r)
    d_kiem, r_kiem = _seal_loop_wrap(d_kiem, r_kiem, cloth_sim.rest_r, 10)
    _run_bake("drill_weapon_kiem", 24.0, True, d_kiem, r_kiem)

    # Saber 4-move kata from thieu_lam_dao (tu_bi_1..3 + phach_tuyet_3, per-segment yaw=0)
    _, _, d_d1, r_d1 = _extract_glb_clip_frames(dao_glb, "attack_nm_tu_bi_1", carrier_nodes, 0.0, 0.95, out_frames=23)
    _, _, d_d2, r_d2 = _extract_glb_clip_frames(dao_glb, "attack_nm_tu_bi_2", carrier_nodes, 0.0, 1.00, out_frames=25)
    _, _, d_d3, r_d3 = _extract_glb_clip_frames(dao_glb, "attack_nm_tu_bi_3", carrier_nodes, 0.0, 1.10, out_frames=27)
    _, _, d_d4, r_d4 = _extract_glb_clip_frames(dao_glb, "attack_nm_phach_tuyet_3", carrier_nodes, 0.20, 1.12, out_frames=24)
    d_segs = [
        ([-x for x in d_d1], _normalize_clip_yaw(r_d1, pelv_idx, stand_pelv_raw)),
        ([-x for x in d_d2], _normalize_clip_yaw(r_d2, pelv_idx, stand_pelv_raw)),
        ([-x for x in d_d3], _normalize_clip_yaw(r_d3, pelv_idx, stand_pelv_raw)),
        ([-x for x in d_d4], _normalize_clip_yaw(r_d4, pelv_idx, stand_pelv_raw)),
    ]
    d_dao, r_dao = _stitch_rot_sequences(d_segs, cloth_sim.rest_r, 4)
    d_dao, r_dao = _resample_sequence(d_dao, r_dao, 93, cloth_sim.rest_r)
    d_dao, r_dao = _seal_loop_wrap(d_dao, r_dao, cloth_sim.rest_r, 10)
    _run_bake("drill_weapon_dao", 24.0, True, d_dao, r_dao)

    # Staff 4-move kata from thieu_lam_con (dinh_giang_1..3 + hoanh_tao, per-segment yaw=0)
    _, _, d_c1, r_c1 = _extract_glb_clip_frames(con_glb, "attack_vd_dinh_giang_1", carrier_nodes, 0.25, 1.65, out_frames=34)
    _, _, d_c2, r_c2 = _extract_glb_clip_frames(con_glb, "attack_vd_dinh_giang_2", carrier_nodes)
    _, _, d_c3, r_c3 = _extract_glb_clip_frames(con_glb, "attack_vd_dinh_giang_3", carrier_nodes, 0.0, 1.05, out_frames=26)
    _, _, d_c4, r_c4 = _extract_glb_clip_frames(con_glb, "skill_vd_hoanh_tao", carrier_nodes, 0.20, 1.50, out_frames=32)
    c_segs = [
        ([-x for x in d_c1], _normalize_clip_yaw(r_c1, pelv_idx, stand_pelv_raw)),
        ([-x for x in d_c2], _normalize_clip_yaw(r_c2, pelv_idx, stand_pelv_raw)),
        ([-x for x in d_c3], _normalize_clip_yaw(r_c3, pelv_idx, stand_pelv_raw)),
        ([-x for x in d_c4], _normalize_clip_yaw(r_c4, pelv_idx, stand_pelv_raw)),
    ]
    d_con, r_con = _stitch_rot_sequences(c_segs, cloth_sim.rest_r, 4)
    d_con, r_con = _resample_sequence(d_con, r_con, 95, cloth_sim.rest_r)
    d_con, r_con = _seal_loop_wrap(d_con, r_con, cloth_sim.rest_r, 12)
    _run_bake("drill_weapon_con", 24.0, True, d_con, r_con)

    # Hidden Weapon 5-throw rapid combo (all R-hand, ml_shoot001/101/201 YZ-mirrored, yaw=0)
    d_ak0, r_ak0 = _resample_ready_clip(colong, "gl_m_shoot001", 20, src_start=0.0, src_end=34.0)
    d_ak1, r_ak1 = _mirror_clip_yz(*_resample_ready_clip(halac, "ml_shoot001", 20), cloth_sim, rest_w_rot_mat, mirror_idx)
    d_ak2, r_ak2 = _mirror_clip_yz(*_resample_ready_clip(halac, "ml_shoot101", 20), cloth_sim, rest_w_rot_mat, mirror_idx)
    d_ak3, r_ak3 = _mirror_clip_yz(*_resample_ready_clip(halac, "ml_shoot201", 20), cloth_sim, rest_w_rot_mat, mirror_idx)
    d_ak4, r_ak4 = _resample_ready_clip(halac, "ml_shoot401", 20)
    ak_segs = [
        (d_ak0, _normalize_clip_yaw(r_ak0, pelv_idx, stand_pelv_raw)),
        (d_ak1, _normalize_clip_yaw(r_ak1, pelv_idx, stand_pelv_raw)),
        (d_ak2, _normalize_clip_yaw(r_ak2, pelv_idx, stand_pelv_raw)),
        (d_ak3, _normalize_clip_yaw(r_ak3, pelv_idx, stand_pelv_raw)),
        (d_ak4, _normalize_clip_yaw(r_ak4, pelv_idx, stand_pelv_raw)),
    ]
    d_amkhi, r_amkhi = _stitch_rot_sequences(ak_segs, cloth_sim.rest_r, 3)
    d_amkhi, r_amkhi = _resample_sequence(d_amkhi, r_amkhi, 91, cloth_sim.rest_r)
    d_amkhi, r_amkhi = _seal_loop_wrap(d_amkhi, r_amkhi, cloth_sim.rest_r, 10)
    _run_bake("drill_weapon_amkhi", 24.0, True, d_amkhi, r_amkhi)

    # Flute extended expressive performance phrase (~3.83s, f0..192 sweeping sway, yaw=0, animates ha_Hand_R)
    d_amluat, r_amluat = _resample_ready_clip(colong, "gl_m_flute01", 93, src_start=0.0, src_end=192.0)
    r_amluat = _normalize_clip_yaw(r_amluat, pelv_idx, stand_pelv_raw)
    d_amluat, r_amluat = _seal_loop_wrap(d_amluat, r_amluat, cloth_sim.rest_r, 8)
    _run_bake("drill_weapon_amluat", 24.0, True, d_amluat, r_amluat)

    # 5. Than Phap Jumping & Locomotion/Combat Transitions
    print("\n[Stage 5] Than Phap Jumping & Locomotion/Combat Transitions...")
    d_air_5, r_air_5 = _resample_ready_clip(halac, "ml_jump001uploop", 5)
    # Repeat 5x cleanly -> 21f (0.83s seamless aerial loop) with pelvisY=0 (pelvZ = -0.015)
    d_air = d_air_5[:-1] * 5 + [d_air_5[0]]
    r_air = [dict(r) for _ in range(5) for r in r_air_5[:-1]] + [dict(r_air_5[0])]
    air_p0, air_r0 = _run_bake("jump_air", 24.0, True, d_air, r_air, force_pelvis_tz=STAND_PELV_Z)

    d_jst, r_jst = _resample_ready_clip(colong, "m_stand00_jump00_start00", 14, src_start=0.0, src_end=13.0)
    d_jst, r_jst = _seal_one_shot_endpoints(
        d_jst, r_jst, cloth_sim.rest_r, stand_rot0, stand_dy0, 2, air_r0, 0.0, 4
    )
    _run_bake(
        "jump_start",
        30.0,
        False,
        d_jst,
        r_jst,
        anchor_pelv=stand_pelv0,
        anchor_rot=stand_rot0,
        start_blend_end=2,
        clamp_pelvis_tz_min=STAND_PELV_Z,
    )
    _pin_post_cloth(baked_clips[-1], air_p0, air_r0, pin_end=4)

    d_bj, r_bj = _resample_ready_clip(halac, "ml_backjump001", 25)
    _run_bake("jump_backflip", 24.0, True, d_bj, r_bj, clamp_pelvis_tz_min=STAND_PELV_Z)

    d_jland, r_jland = _resample_ready_clip(colong, "m_stand00_jump00_stop00", 15)
    d_jland, r_jland = _seal_one_shot_endpoints(
        d_jland, r_jland, cloth_sim.rest_r, air_r0, None, 3, stand_rot0, stand_dy0, 4
    )
    _run_bake(
        "jump_land",
        24.0,
        False,
        d_jland,
        r_jland,
        anchor_pelv=stand_pelv0,
        anchor_rot=stand_rot0,
        recovery_start=10,
        clamp_pelvis_tz_min=STAND_PELV_Z,
    )
    _pin_post_cloth(baked_clips[-1], air_p0, air_r0, pin_start=3)
    _pin_post_cloth(baked_clips[-1], stand_pelv0, stand_rot0, pin_end=4)

    d_rstop, r_rstop = _resample_ready_clip(colong, "m_stand00_runstop00", 16)
    d_rstop, r_rstop = _seal_one_shot_endpoints(
        d_rstop, r_rstop, cloth_sim.rest_r, None, None, 0, stand_rot0, stand_dy0, 4
    )
    _run_bake("run_stop", 24.0, False, d_rstop, r_rstop, anchor_pelv=stand_pelv0, anchor_rot=stand_rot0, recovery_start=11)

    # draw_weapon: trim snap-back frame 13 from m_stand00_drawsword01_start00 (use f0..f12 + 3f hold)
    d_draw, r_draw = _resample_ready_clip(colong, "m_stand00_drawsword01_start00", 13, src_start=0.0, src_end=12.0)
    d_draw = d_draw + [d_draw[-1]] * 3
    r_draw = r_draw + [{ci: q.copy() for ci, q in r_draw[-1].items()} for _ in range(3)]
    d_draw, r_draw = _seal_one_shot_endpoints(d_draw, r_draw, cloth_sim.rest_r, stand_rot0, stand_dy0, 2, None, None, 0)
    _run_bake("draw_weapon", 24.0, False, d_draw, r_draw, anchor_pelv=stand_pelv0, anchor_rot=stand_rot0, start_blend_end=2)

    # sheath_weapon: full scabbard-return sweep from m_stand00_drawsword01_stop00 -> stand
    d_sheath, r_sheath = _resample_ready_clip(colong, "m_stand00_drawsword01_stop00", 26, src_start=0.0, src_end=43.0)
    d_sheath, r_sheath = _seal_one_shot_endpoints(
        d_sheath, r_sheath, cloth_sim.rest_r, None, None, 0, stand_rot0, stand_dy0, 6
    )
    _run_bake("sheath_weapon", 24.0, False, d_sheath, r_sheath, anchor_pelv=stand_pelv0, anchor_rot=stand_rot0, recovery_start=18)

    # Verification assertions on lotus seam & ha_Hand_R channel
    rest_clip = next(c for c in baked_clips if c["name"] == "rest")
    noi_clip = next(c for c in baked_clips if c["name"] == "drill_noi_cong")
    ren_clip = next(c for c in baked_clips if c["name"] == "rest_enter")
    rex_clip = next(c for c in baked_clips if c["name"] == "rest_exit")
    flute_clip = next(c for c in baked_clips if c["name"] == "drill_weapon_amluat")

    by_name = {nd.get("name", ""): i for i, nd in enumerate(carrier_nodes)}
    ha_r_idx = by_name["ha_Hand_R"]
    if ha_r_idx not in flute_clip["rot_tracks"]:
        raise RuntimeError("drill_weapon_amluat did not animate ha_Hand_R!")

    def _frame_rot_dict(cl: dict[str, Any], f_idx: int) -> dict[int, np.ndarray]:
        return {ci: arr[f_idx].astype(np.float64) for ci, arr in cl["rot_tracks"].items()}

    seam_en_rest = _max_rot_diff_deg(_frame_rot_dict(ren_clip, -1), _frame_rot_dict(rest_clip, 0))
    seam_rest_noi = _max_rot_diff_deg(_frame_rot_dict(rest_clip, 0), _frame_rot_dict(noi_clip, 0))
    seam_rest_ex = _max_rot_diff_deg(_frame_rot_dict(rest_clip, 0), _frame_rot_dict(rex_clip, 0))
    print(
        f"\n[VERIFY] Lotus seams: rest_enter->rest={seam_en_rest:.3f}deg, "
        f"rest<->drill_noi_cong={seam_rest_noi:.3f}deg, rest->rest_exit={seam_rest_ex:.3f}deg"
    )
    if max(seam_en_rest, seam_rest_noi, seam_rest_ex) > 0.15:
        raise RuntimeError("Lotus seam exceeds 0.15 deg!")

    info = pk.pack_baked_clips_to_glb(donor_gltf, donor_bin, carrier_nodes, baked_clips, OUT_GLB)
    print(f"[DONE] Packed {info['clipCount']} clips into {OUT_GLB} ({info['kb']} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
