"""Zero-Unity deterministic packer for all 3 Vo Dang kits (Thai Cuc Kiem, Thai Cuc Quyen,
and Chan Vo Kiem Tran / Kiem Chi):
  1. public/assets/ws3d/weapons/wp2005a_sword.glb (<= 500 KB, ha_Hand_R calibrated)
  2. public/assets/ws3d/actors/anims/hero_anim_vo_dang_kiem.glb (<= 1.2 MB, 14 clips)
  3. public/assets/ws3d/actors/anims/hero_anim_vo_dang_quyen.glb (<= 1.2 MB, 6 full-duration clips + HL-Q5/Q6 root motion)
  4. public/assets/ws3d/vfx/meshes/flying_sword_dao.glb (<= 120 KB, <= 800 tris)
     & public/assets/ws3d/vfx/meshes/palm_shock_cone.glb (<= 32 KB, 50v/64t Ha Lac palm shock shell)
  5. 7 native Vo Dang + Ha Lac VFX textures (borderMaxAlpha == 0 strictly on all 4 1px borders):
     - tex_vd_bagua_8trigram.png (512x512 RGBA)
     - tex_vd_taiji_half_yin.png (256x256 RGBA)
     - tex_vd_taiji_half_yang.png (256x256 RGBA)
     - tex_vd_di_hoa_lotus.png (256x256 RGBA)
     - tex_vd_flying_sword_d.png (256x256 RGBA)
     - tex_vd_du_long_dragon.png (256x256 RGBA)
     - tex_vd_halac_bagua.png (256x256 RGBA)
  6. Updates public/assets/ws3d/vfx/manifest.json & vfx_slot_registry.json
  7. Renders Three.js + Playwright rig & VFX visual proofs in /tmp/wuxia_ready_lib/
"""

from __future__ import annotations

import argparse
import base64
import http.server
import io
import json
import math
import os
import socketserver
import struct
import subprocess
import threading
from collections import deque
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

REPO_ROOT = Path(os.environ.get("CLOUD_REPO_ROOT", Path(__file__).resolve().parents[2]))
READY_LIB_DIR = Path(os.environ.get("WUXIA_READY_LIB_DIR", "/tmp/wuxia_ready_lib"))

WS3D_DIR = REPO_ROOT / "public" / "assets" / "ws3d"
ARCHIVE_WS3D_DIR = REPO_ROOT / "art-source" / "colong_3d_source"


def resolve_ws3d_dir(sub: str) -> Path:
    live = WS3D_DIR / sub
    return live if live.is_dir() else (ARCHIVE_WS3D_DIR / sub)


ACTORS_DIR = resolve_ws3d_dir("actors")
WEAPONS_DIR = resolve_ws3d_dir("weapons")
VFX_DIR = WS3D_DIR / "vfx"

BA026_GLB_PATH = ACTORS_DIR / "vo_mon_nam_ba026.glb"
DD001_GLB_PATH = ACTORS_DIR / "vo_mon_nu_dd001.glb"
DONOR_CARRIER_GLB_PATH = ACTORS_DIR / "anims" / "hero_anim_thieu_lam_dao.glb"
WP2001A_SWORD_GLB_PATH = WEAPONS_DIR / "wp2001a_sword.glb"
WP2005A_SWORD_OUT_PATH = WEAPONS_DIR / "wp2005a_sword.glb"
KIEM_ANIM_OUT_PATH = ACTORS_DIR / "anims" / "hero_anim_vo_dang_kiem.glb"
QUYEN_ANIM_OUT_PATH = ACTORS_DIR / "anims" / "hero_anim_vo_dang_quyen.glb"
FLYING_SWORD_OUT_PATH = VFX_DIR / "meshes" / "flying_sword_dao.glb"
PALM_SHOCK_CONE_OUT_PATH = VFX_DIR / "meshes" / "palm_shock_cone.glb"
VFX_MANIFEST_PATH = VFX_DIR / "manifest.json"
VFX_REGISTRY_PATH = VFX_DIR / "vfx_slot_registry.json"

MAX_WEAPON_BYTES = 500 * 1024
MAX_ANIM_PACK_BYTES = 1200 * 1024
MAX_FLYING_SWORD_BYTES = 120 * 1024
MAX_FLYING_SWORD_TRIS = 800
MAX_PALM_SHOCK_CONE_BYTES = 32 * 1024
MAX_PALM_SHOCK_CONE_TRIS = 128
MAX_VFX_PACK_BYTES = 7_500_000
GROUND_TARGET_FOOT_Z = 0.155
GROUND_MAX_PELVIS_UP_M = 0.015
FORBIDDEN_CLIP_TOKENS = ("meditate",)


# ============================================================================
# QUATERNION & GLB BINARY HELPERS
# ============================================================================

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


def smoothstep01(x: float) -> float:
    u = max(0.0, min(1.0, x))
    return u * u * (3.0 - 2.0 * u)


def eval_c1_root_motion_curve(nf: int, keyframes: list[tuple[int, float, float]]) -> np.ndarray:
    """Evaluate monotone-preserving C1 cubic Hermite spline (PCHIP) for (fwd_m, right_m).
    Strictly enforces (0.0, 0.0) at frame 0 and frame nf - 1 with zero endpoint velocity.
    """
    if nf < 2:
        return np.zeros((max(1, nf), 2), dtype=np.float64)
    kf = sorted(keyframes, key=lambda item: int(item[0]))
    if int(kf[0][0]) != 0 or int(kf[-1][0]) != nf - 1:
        raise ValueError(f"Root-motion keyframes must span [0, {nf - 1}], got [{kf[0][0]}, {kf[-1][0]}]")

    ts = np.array([float(item[0]) for item in kf], dtype=np.float64)
    out = np.zeros((nf, 2), dtype=np.float64)
    n_k = len(kf)

    for ch_i in range(2):
        ys = np.array([float(item[ch_i + 1]) for item in kf], dtype=np.float64)
        hs = np.diff(ts)
        deltas = np.diff(ys) / hs
        ms = np.zeros(n_k, dtype=np.float64)
        for i in range(1, n_k - 1):
            if deltas[i - 1] * deltas[i] > 0.0:
                w1 = 2.0 * hs[i] + hs[i - 1]
                w2 = hs[i] + 2.0 * hs[i - 1]
                ms[i] = (w1 + w2) / (w1 / deltas[i - 1] + w2 / deltas[i])
        # Zero endpoint tangents for smooth departure/arrival at origin
        ms[0] = 0.0
        ms[-1] = 0.0

        seg = 0
        for f in range(nf):
            while seg < n_k - 2 and float(f) >= ts[seg + 1]:
                seg += 1
            h = hs[seg]
            u = max(0.0, min(1.0, (float(f) - ts[seg]) / h))
            u2 = u * u
            u3 = u2 * u
            h00 = 2.0 * u3 - 3.0 * u2 + 1.0
            h10 = u3 - 2.0 * u2 + u
            h01 = -2.0 * u3 + 3.0 * u2
            h11 = u3 - u2
            out[f, ch_i] = h00 * ys[seg] + h10 * h * ms[seg] + h01 * ys[seg + 1] + h11 * h * ms[seg + 1]

    out[0, :] = 0.0
    out[-1, :] = 0.0
    return out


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


def read_glb_accessor(gltf: dict[str, Any], bbuf: bytes, acc_idx: int) -> np.ndarray:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[acc["type"]]
    dt = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[
        acc["componentType"]
    ]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    arr = np.frombuffer(bbuf, dtype=dt, count=int(acc["count"]) * comps, offset=off)
    return arr.reshape((-1, comps)).copy() if comps > 1 else arr.copy()


# ============================================================================
# CLOTH SIMULATION IN CARRIER SPACE (SHARED BONE-ONLY COMPATIBLE)
# ============================================================================

class ClothChainSimPy:
    """Deterministic Verlet + 6 body capsules cloth solver in glTF carrier space."""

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
        self.prev_pelv_w: np.ndarray | None = None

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
            ("Bip001 L Thigh", "Bip001 R Calf" if False else "Bip001 L Calf", 0.088),
            ("Bip001 R Thigh", "Bip001 R Calf", 0.088),
            ("Bip001 L Calf", "Bip001 L Foot", 0.070),
            ("Bip001 R Calf", "Bip001 R Foot", 0.070),
        ):
            if a_nm in self.by_name and b_nm in self.by_name:
                self.capsules.append(
                    {"a": self.by_name[a_nm], "b": self.by_name[b_nm], "isHead": False, "r": rad, "curA": np.zeros(3), "curB": np.zeros(3)}
                )
        self._update_capsules(w_pos0)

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
        pelv_i = self.by_name.get("Bip001 Pelvis", -1)
        self.prev_pelv_w = w_pos[pelv_i].copy() if pelv_i >= 0 else None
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

    def step_and_apply(self, base_rot: dict[int, np.ndarray], pelv_trans: np.ndarray, dt: float, u_cycle: float) -> dict[int, np.ndarray]:
        out_rot = dict(base_rot)
        if not self.chains:
            return out_rot
        w_pos, w_rot = self._compute_fk(base_rot, pelv_trans)
        self._update_capsules(w_pos)

        # Smoothly advect cloth vertices with Pelvis horizontal root motion, leaving a bounded
        # aerodynamic trail (<= 0.012m/substep) so fast Bagua dashes never spike Verlet velocity.
        pelv_i = self.by_name.get("Bip001 Pelvis", -1)
        advect = np.zeros(3, dtype=np.float64)
        if pelv_i >= 0:
            cur_pw = w_pos[pelv_i]
            if self.prev_pelv_w is not None:
                dp_h = cur_pw - self.prev_pelv_w
                dp_h[1] = 0.0
                dp_n = float(np.linalg.norm(dp_h))
                if dp_n > 1e-6:
                    drag = dp_h * 0.28
                    dn = float(np.linalg.norm(drag))
                    if dn > 0.012:
                        drag = drag * (0.012 / dn)
                    advect = dp_h - drag
            self.prev_pelv_w = cur_pw.copy()
        has_advect = float(np.linalg.norm(advect)) > 1e-8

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
                if has_advect:
                    ch["curPos"][j] = ch["curPos"][j] + advect
                    ch["prevPos"][j] = ch["prevPos"][j] + advect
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


# ============================================================================
# READY-LIBRARY NPZ LOADER & POSE SAMPLING HELPERS
# ============================================================================

class ReadyLibClipStore:
    """Loads pre-staged Unity-baked 24-FPS clips from /tmp/wuxia_ready_lib/chunks/*.npz."""

    def __init__(self, lib_dir: Path, carrier_nodes: list[dict[str, Any]]) -> None:
        self.lib_dir = lib_dir
        self.carrier_by_name = {nd.get("name", ""): i for i, nd in enumerate(carrier_nodes)}
        self.rest_r = {
            i: qnorm(np.array(nd.get("rotation", [0.0, 0.0, 0.0, 1.0]), dtype=np.float64))
            for i, nd in enumerate(carrier_nodes)
        }
        self.pelv_ci = self.carrier_by_name["Bip001 Pelvis"]
        # Bip001 world rotation in ba026/dd001 so local Pelvis rotation maps to Three.js world via q_bip * q_pelv
        self.q_bip = qnorm(np.array([0.50000036, -0.49999964, 0.49999964, 0.50000036], dtype=np.float64))
        self.cl_meta = json.loads((lib_dir / "colong_anims_index.json").read_text(encoding="utf-8"))["clips"]
        self.hl_meta = json.loads((lib_dir / "halac_anims_index.json").read_text(encoding="utf-8"))["clips"]
        self._npz_cache: dict[tuple[str, str], Any] = {}
        self._clip_cache: dict[tuple[str, str], dict[str, Any]] = {}

    def get_clip(self, game: str, clip_name: str) -> dict[str, Any]:
        key = (game, clip_name)
        if key in self._clip_cache:
            return self._clip_cache[key]
        meta = (self.cl_meta if game == "colong" else self.hl_meta)[clip_name]
        chunk_name = str(meta["chunk"])
        npz_key = (game, chunk_name)
        if npz_key not in self._npz_cache:
            self._npz_cache[npz_key] = np.load(self.lib_dir / "chunks" / game / f"{chunk_name}.npz")
        z = self._npz_cache[npz_key]
        ci = int(meta["clipIdx"])
        hb = [str(x) for x in z["hero_bones"]]
        cb = [hb[int(i)] for i in z[f"c{ci}_bones"]]
        rots_raw = z[f"c{ci}_rots"].astype(np.float64) / 32767.0
        pdy = z[f"c{ci}_pelvis_dy_raw"].astype(np.float64)
        nf = int(rots_raw.shape[0])

        # Enforce temporal quaternion hemisphere continuity across source frames
        frames_rot: list[dict[int, np.ndarray]] = [{} for _ in range(nf)]
        for j, bname in enumerate(cb):
            c_idx = self.carrier_by_name.get(bname)
            if c_idx is None:
                continue
            prev: np.ndarray | None = None
            for f in range(nf):
                qf = qnorm(rots_raw[f, j])
                if prev is not None and float(np.dot(prev, qf)) < 0.0:
                    qf = -qf
                prev = qf
                frames_rot[f][c_idx] = qf

        entry = {"frames": nf, "rots": frames_rot, "dy_raw": pdy}
        self._clip_cache[key] = entry
        return entry

    def sample(self, game: str, clip_name: str, f_cont: float) -> tuple[float, dict[int, np.ndarray]]:
        cl = self.get_clip(game, clip_name)
        nf = cl["frames"]
        fc = max(0.0, min(float(nf - 1), float(f_cont)))
        i0 = int(math.floor(fc))
        i1 = min(nf - 1, i0 + 1)
        u = fc - i0
        if u <= 1e-7 or i0 == i1:
            return float(cl["dy_raw"][i0]), {ci: q.copy() for ci, q in cl["rots"][i0].items()}
        ra, rb = cl["rots"][i0], cl["rots"][i1]
        keys = set(ra.keys()) | set(rb.keys())
        rmix = {ci: qslerp(ra.get(ci, self.rest_r[ci]), rb.get(ci, self.rest_r[ci]), u) for ci in keys}
        dy = float(cl["dy_raw"][i0]) * (1.0 - u) + float(cl["dy_raw"][i1]) * u
        return dy, rmix

    def blend_poses(
        self,
        pose_a: tuple[float, dict[int, np.ndarray]],
        pose_b: tuple[float, dict[int, np.ndarray]],
        w: float,
    ) -> tuple[float, dict[int, np.ndarray]]:
        dy_a, ra = pose_a
        dy_b, rb = pose_b
        keys = set(ra.keys()) | set(rb.keys())
        rmix = {ci: qslerp(ra.get(ci, self.rest_r[ci]), rb.get(ci, self.rest_r[ci]), w) for ci in keys}
        return dy_a * (1.0 - w) + dy_b * w, rmix

    def clamp_pelvis_yaw_vs_ref(
        self,
        pose: tuple[float, dict[int, np.ndarray]],
        ref_pelv_local_q: np.ndarray,
        min_yaw_deg: float,
        max_yaw_deg: float,
    ) -> tuple[float, dict[int, np.ndarray]]:
        """Clamp horizontal world-Y yaw of Bip001 Pelvis relative to ref_pelv_local_q.
        Pure world-Y rotation leaves child joint angles and foot heights 100% invariant.
        """
        dy, rots = pose
        q_cur_loc = rots.get(self.pelv_ci, self.rest_r[self.pelv_ci])
        w_cur = qmul(self.q_bip, q_cur_loc)
        w_ref = qmul(self.q_bip, ref_pelv_local_q)
        dq = qnorm(qmul(w_cur, qconj(w_ref)))
        if dq[3] < 0.0:
            dq = -dq
        # Extract twist around world +Y axis
        yaw_rad = 2.0 * math.atan2(float(dq[1]), max(1e-8, float(dq[3])))
        yaw_deg = math.degrees(yaw_rad)
        clamped_deg = max(min_yaw_deg, min(max_yaw_deg, yaw_deg))
        if abs(clamped_deg - yaw_deg) <= 1e-5:
            return dy, rots
        q_corr_world = q_axis_angle(np.array([0.0, 1.0, 0.0], dtype=np.float64), math.radians(clamped_deg - yaw_deg))
        w_new = qnorm(qmul(q_corr_world, w_cur))
        out = dict(rots)
        out[self.pelv_ci] = qnorm(qmul(qconj(self.q_bip), w_new))
        return dy, out


# ============================================================================
# STAGE 1: WEAPON wp2005a_sword.glb (<= 500 KB, ha_Hand_R CALIBRATED)
# ============================================================================

def build_wp2005a_sword_glb() -> dict[str, Any]:
    print("\n[STAGE 1] Verifying and writing public/assets/ws3d/weapons/wp2005a_sword.glb...")
    src_path = READY_LIB_DIR / "weapons" / "wp2005a.glb"
    ref_gltf, ref_bin = load_glb_parts(WP2001A_SWORD_GLB_PATH)
    src_gltf, src_bin = load_glb_parts(src_path)

    ref_pos = read_glb_accessor(ref_gltf, ref_bin, ref_gltf["meshes"][0]["primitives"][0]["attributes"]["POSITION"])
    src_pos = read_glb_accessor(src_gltf, src_bin, src_gltf["meshes"][0]["primitives"][0]["attributes"]["POSITION"])
    src_idx = read_glb_accessor(src_gltf, src_bin, src_gltf["meshes"][0]["primitives"][0]["indices"])

    # Verify socket alignment parity against wp2001a_sword.glb: pommel at +Y (~+0.165m), blade tip at -Y (~-1.00m)
    ref_min, ref_max = ref_pos.min(axis=0), ref_pos.max(axis=0)
    src_min, src_max = src_pos.min(axis=0), src_pos.max(axis=0)
    if abs(float(src_min[1] - ref_min[1])) > 0.05 or abs(float(src_max[1] - ref_max[1])) > 0.05:
        raise RuntimeError(f"wp2005a ha_Hand_R orientation mismatch vs wp2001a: srcY=[{src_min[1]},{src_max[1]}] refY=[{ref_min[1]},{ref_max[1]}]")

    # Normalize node/mesh/image names and occlusionTexture to match wp2001a_sword.glb 1:1
    out_gltf = json.loads(json.dumps(src_gltf))
    out_gltf["asset"] = {"version": "2.0", "generator": "pack_vo_dang_all_3_kits_assets.py"}
    out_gltf["nodes"][0]["name"] = "wp2005a_sword"
    out_gltf["meshes"][0]["name"] = "wp2005a_sword_mesh"
    if out_gltf.get("materials"):
        mat0 = out_gltf["materials"][0]
        mat0["name"] = "wp2005_sword_mat"
        mat0["doubleSided"] = True
        mr_idx = mat0.get("pbrMetallicRoughness", {}).get("metallicRoughnessTexture", {}).get("index")
        if mr_idx is not None and "occlusionTexture" not in mat0:
            mat0["occlusionTexture"] = {"index": mr_idx}
    for ii, im_entry in enumerate(out_gltf.get("images", [])):
        if not im_entry.get("name"):
            im_entry["name"] = f"wp2005a_tex_{ii}"

    total_bytes = write_glb_parts(WP2005A_SWORD_OUT_PATH, out_gltf, src_bin)
    if total_bytes > MAX_WEAPON_BYTES:
        raise RuntimeError(f"wp2005a_sword.glb oversized: {total_bytes} > {MAX_WEAPON_BYTES}")

    tris = int(src_idx.size // 3)
    info = {
        "bytes": total_bytes,
        "kb": round(total_bytes / 1024.0, 1),
        "verts": int(len(src_pos)),
        "tris": tris,
        "min": [round(float(x), 4) for x in src_min],
        "max": [round(float(x), 4) for x in src_max],
    }
    print(f"  [OK] {WP2005A_SWORD_OUT_PATH}: {info['kb']} KB, {info['verts']}v, {info['tris']}t, min={info['min']}, max={info['max']}")
    return info


# ============================================================================
# SHARED ANIMATION PACK BAKER & WRITER
# ============================================================================

def verify_npz_parity_against_ba026(store: ReadyLibClipStore) -> float:
    """Verify NPZ quaternion quantization parity (< 0.05 deg) before writing clips."""
    ba_gltf, ba_bin = load_glb_parts(BA026_GLB_PATH)
    ba_nodes = [nd.get("name", "") for nd in ba_gltf["nodes"]]
    anim_cs = next(a for a in ba_gltf["animations"] if a["name"] == "combat_idle_single")
    cs_tracks = {
        ba_nodes[ch["target"]["node"]]: read_glb_accessor(ba_gltf, ba_bin, anim_cs["samplers"][ch["sampler"]]["output"])
        for ch in anim_cs["channels"]
        if ch["target"]["path"] == "rotation"
    }
    _, npz_rot0 = store.sample("colong", "fight_single_idle01", 0.0)
    inv_name = {v: k for k, v in store.carrier_by_name.items()}
    max_diff = 0.0
    for ci, q_npz in npz_rot0.items():
        bname = inv_name[ci]
        if bname in cs_tracks:
            max_diff = max(max_diff, qangle_deg(q_npz, cs_tracks[bname][0]))
    print(f"  [PARITY] NPZ fight_single_idle01 vs ba026.glb combat_idle_single maxDiff = {max_diff:.5f} deg (< 0.05 deg)")
    if max_diff >= 0.05:
        raise RuntimeError(f"NPZ parity check failed: {max_diff:.5f} deg >= 0.05 deg")
    return max_diff


def pack_baked_clips_to_glb(
    donor_gltf: dict[str, Any],
    donor_bin: bytes,
    carrier_nodes: list[dict[str, Any]],
    baked_clips: list[dict[str, Any]],
    out_glb: Path,
) -> dict[str, Any]:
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

        for ci, r_arr in cl["rot_tracks"].items():
            r_acc = len(new_accs)
            new_accs.append({"bufferView": _add_bv(r_arr.tobytes()), "componentType": 5126, "count": int(len(r_arr)), "type": "VEC4"})
            samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": r_acc})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": int(ci), "path": "rotation"}})

        anim_objs.append({"name": cl["name"], "channels": channels, "samplers": samplers})

    out_gltf = {
        "asset": {"version": "2.0", "generator": "pack_vo_dang_all_3_kits_assets.py"},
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
        raise RuntimeError(f"{out_glb.name} oversized: {total_bytes} > {MAX_ANIM_PACK_BYTES}")
    print(f"  [OK] Wrote {out_glb} ({total_bytes / 1024.0:.1f} KB <= {MAX_ANIM_PACK_BYTES / 1024:.0f} KB, {len(baked_clips)} clips)")
    return {"bytes": total_bytes, "kb": round(total_bytes / 1024.0, 1), "clipCount": len(baked_clips)}


def bake_single_clip(
    name: str,
    nf: int,
    sfps: float,
    is_loop: bool,
    raw_dys: list[float],
    base_rots: list[dict[int, np.ndarray]],
    cloth_sim: ClothChainSimPy,
    carrier_nodes: list[dict[str, Any]],
    target_idle_pelv0: np.ndarray | None,
    target_idle_rot0: dict[int, np.ndarray] | None,
    recovery_blend_start: int | None,
    start_blend_end: int | None = None,
    min_foot_z_target: float = GROUND_TARGET_FOOT_Z,
    root_xz_frames: np.ndarray | None = None,
    require_idle_end: bool = True,
    preserve_start_xz: bool = False,
) -> tuple[dict[str, Any], np.ndarray, dict[int, np.ndarray], dict[str, Any]]:
    if any(tok in name.lower() for tok in FORBIDDEN_CLIP_TOKENS):
        raise ValueError(f"Forbidden clip token in {name}")
    if root_xz_frames is not None and root_xz_frames.shape != (nf, 2):
        raise ValueError(f"root_xz_frames shape mismatch for {name}: {root_xz_frames.shape} != ({nf}, 2)")

    pelv_idx = cloth_sim.by_name["Bip001 Pelvis"]
    lf_idx = cloth_sim.by_name["Bip001 L Foot"]
    rf_idx = cloth_sim.by_name["Bip001 R Foot"]

    def _min_foot_y(rot_map: dict[int, np.ndarray], pelv_trans: np.ndarray) -> float:
        w_pos, _ = cloth_sim._compute_fk(rot_map, pelv_trans)
        return float(min(w_pos[lf_idx][1], w_pos[rf_idx][1]))

    times = np.array([k / sfps for k in range(nf)], dtype=np.float32)
    foot_ys_raw = [_min_foot_y(base_rots[k], np.array([0.0, 0.0, -raw_dys[k]], dtype=np.float64)) for k in range(nf)]
    sfy = sorted(foot_ys_raw)
    p10_fy = sfy[max(0, int(len(sfy) * 0.10))]
    floor_shift = p10_fy - min_foot_z_target

    # Bip001 Pelvis local translation mapping (verified in Three.js ba026/dd001 & carrier FK):
    #   tx = -fwd_m   -> +Forward (+X_world when modelPivot.rotation.y = +pi/2 facing East)
    #   ty = -right_m -> +Right   (+Z_world when modelPivot.rotation.y = +pi/2 facing East)
    #   tz = -dy_adj  -> +Up      (+Y_world)
    pelv_trans_frames: list[np.ndarray] = []
    for k in range(nf):
        dy_adj = min(GROUND_MAX_PELVIS_UP_M, raw_dys[k] - floor_shift)
        fy_after = foot_ys_raw[k] - raw_dys[k] + dy_adj
        if fy_after < 0.128:
            dy_adj = min(0.019, dy_adj + (0.128 - fy_after))
        if root_xz_frames is not None and (0 <= k < nf - 1 if preserve_start_xz else 0 < k < nf - 1):
            tx_k = -float(root_xz_frames[k, 0])
            ty_k = -float(root_xz_frames[k, 1])
        else:
            tx_k = 0.0
            ty_k = 0.0
        pelv_trans_frames.append(np.array([tx_k, ty_k, -dy_adj], dtype=np.float64))

    if start_blend_end is not None and start_blend_end > 0 and target_idle_pelv0 is not None:
        for k in range(min(nf, start_blend_end + 1)):
            w = smoothstep01(k / float(start_blend_end))
            z_blended = float(target_idle_pelv0[2]) * (1.0 - w) + float(pelv_trans_frames[k][2]) * w
            if root_xz_frames is not None:
                pelv_trans_frames[k][2] = z_blended
            else:
                pelv_trans_frames[k] = target_idle_pelv0 * (1.0 - w) + pelv_trans_frames[k] * w

    # Cloth simulation at 4x substeps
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
        rmix = {ci: qslerp(ra.get(ci, cloth_sim.rest_r[ci]), rb.get(ci, cloth_sim.rest_r[ci]), rem) for ci in keys}
        pmix = pelv_trans_frames[fk] * (1.0 - rem) + pelv_trans_frames[fk + 1] * rem
        return rmix, pmix

    if is_loop:
        for sub_i in range(total_sub + 1):
            r_s, p_s = _interp_sub(sub_i)
            cloth_sim.step_and_apply(r_s, p_s, dt_sub, sub_i / float(max(1, total_sub)))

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

    # Start blend on full_rots (including cloth) so frame 0 matches target_idle_rot0 if requested
    if start_blend_end is not None and start_blend_end > 0 and target_idle_rot0 is not None:
        all_keys_s = sorted(set(full_rots[0].keys()) | set(target_idle_rot0.keys()))
        for k in range(min(nf, start_blend_end + 1)):
            w = smoothstep01(k / float(start_blend_end))
            for ci in all_keys_s:
                qa = target_idle_rot0.get(ci, cloth_sim.rest_r[ci])
                qb = full_rots[k].get(ci, cloth_sim.rest_r[ci])
                full_rots[k][ci] = qslerp(qa, qb, w)
            if 0 < k < nf - 1:
                fy_s = _min_foot_y(full_rots[k], pelv_trans_frames[k])
                if fy_s < 0.123:
                    dy_up_s = min(GROUND_MAX_PELVIS_UP_M, -float(pelv_trans_frames[k][2]) + (0.123 - fy_s))
                    pelv_trans_frames[k] = np.array(
                        [pelv_trans_frames[k][0], pelv_trans_frames[k][1], -dy_up_s], dtype=np.float64
                    )

    # Loop closure or recovery blend to target idle f00
    if is_loop and nf >= 4:
        if target_idle_pelv0 is not None and target_idle_rot0 is not None:
            # Anchor loop f00 to exact external idle pose (e.g. ba026 combat_idle_fist f00)
            pelv_trans_frames[0] = target_idle_pelv0.copy()
            for b in (0, 1, 2):
                w_in = 0.0 if b == 0 else (0.45 if b == 1 else 0.80)
                pelv_trans_frames[b] = target_idle_pelv0 * (1.0 - w_in) + pelv_trans_frames[b] * w_in
                for ci in set(full_rots[b].keys()) | set(target_idle_rot0.keys()):
                    full_rots[b][ci] = qslerp(target_idle_rot0.get(ci, cloth_sim.rest_r[ci]), full_rots[b].get(ci, cloth_sim.rest_r[ci]), w_in)
        for b in (3, 2, 1):
            idx = nf - b
            w = 1.0 if b == 1 else (0.55 if b == 2 else 0.22)
            pelv_trans_frames[idx] = pelv_trans_frames[idx] * (1.0 - w) + pelv_trans_frames[0] * w
            for ci in list(full_rots[0].keys()):
                full_rots[idx][ci] = qslerp(full_rots[idx].get(ci, cloth_sim.rest_r[ci]), full_rots[0][ci], w)
        out_idle_pelv0 = pelv_trans_frames[0].copy()
        out_idle_rot0 = {ci: q.copy() for ci, q in full_rots[0].items()}
    else:
        out_idle_pelv0 = target_idle_pelv0.copy() if target_idle_pelv0 is not None else pelv_trans_frames[0].copy()
        out_idle_rot0 = {ci: q.copy() for ci, q in (target_idle_rot0 or full_rots[0]).items()}
        if recovery_blend_start is not None and target_idle_pelv0 is not None and target_idle_rot0 is not None:
            b_start = min(int(recovery_blend_start), nf - 2)
            span = max(1, (nf - 1) - b_start)
            anchor_pelv = pelv_trans_frames[b_start].copy()
            anchor_rots = {ci: q.copy() for ci, q in full_rots[b_start].items()}
            all_keys = sorted(set(anchor_rots.keys()) | set(target_idle_rot0.keys()))
            for k in range(b_start + 1, nf):
                u = (k - b_start) / float(span)
                w = 1.0 if k == nf - 1 else smoothstep01(u)
                for ci in all_keys:
                    qa = anchor_rots.get(ci, cloth_sim.rest_r[ci])
                    qb = target_idle_rot0.get(ci, cloth_sim.rest_r[ci])
                    full_rots[k][ci] = qslerp(qa, qb, w)
                p_lerp = anchor_pelv * (1.0 - w) + target_idle_pelv0 * w
                if root_xz_frames is not None:
                    p_lerp[0] = 0.0 if k == nf - 1 else -float(root_xz_frames[k, 0])
                    p_lerp[1] = 0.0 if k == nf - 1 else -float(root_xz_frames[k, 1])
                if k < nf - 1:
                    fy = _min_foot_y(full_rots[k], p_lerp)
                    if fy < 0.123:
                        dy_up_corr = min(GROUND_MAX_PELVIS_UP_M, -float(p_lerp[2]) + (0.123 - fy))
                        p_lerp = np.array([p_lerp[0], p_lerp[1], -dy_up_corr], dtype=np.float64)
                pelv_trans_frames[k] = p_lerp

    # Strictly enforce 0.0000m horizontal transition seams at f_{nf-1} (and f00 unless preserve_start_xz)
    if not preserve_start_xz:
        pelv_trans_frames[0][0] = 0.0
        pelv_trans_frames[0][1] = 0.0
    pelv_trans_frames[-1][0] = 0.0
    pelv_trans_frames[-1][1] = 0.0

    # Build quaternion tracks with strict hemisphere continuity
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
        idle_dev = qangle_deg(out_idle_rot0[ci], rest_q) if ci in out_idle_rot0 else 0.0
        if "finger" in bl and max_span_dev < 2.5 and max_dev < 2.5 and idle_dev < 2.5:
            continue
        if max_dev > 0.25 or idle_dev > 0.25:
            rot_tracks[ci] = seq

    pelv_arr = np.asarray(pelv_trans_frames, dtype=np.float32)
    max_idle_diff = 0.0
    for ci, q_idle in out_idle_rot0.items():
        if ci in rot_tracks:
            max_idle_diff = max(max_idle_diff, qangle_deg(rot_tracks[ci][-1].astype(np.float64), q_idle))
    min_fy_final = min(_min_foot_y(full_rots[k], pelv_trans_frames[k]) for k in range(nf))
    pelv_min_z = float(pelv_arr[:, 2].min())
    pelv_max_z = float(pelv_arr[:, 2].max())
    fwd_series = -pelv_arr[:, 0]
    right_series = -pelv_arr[:, 1]
    start_seam_drift = 0.0 if preserve_start_xz else math.hypot(float(pelv_arr[0, 0]), float(pelv_arr[0, 1]))
    xz_seam_drift = float(max(start_seam_drift, math.hypot(float(pelv_arr[-1, 0]), float(pelv_arr[-1, 1]))))

    print(
        f"  [CLIP] {name:28s}: {nf:2d}f @ {int(sfps):2d}fps ({times[-1]:.3f}s), "
        f"rotCh={len(rot_tracks):2d}, fwd=[{float(fwd_series.min()):+.2f},{float(fwd_series.max()):+.2f}]m, "
        f"right=[{float(right_series.min()):+.2f},{float(right_series.max()):+.2f}]m, "
        f"pelvZ=[{pelv_min_z:+.4f},{pelv_max_z:+.4f}], minFootY={min_fy_final:.3f}m, endDiff={max_idle_diff:.4f}deg"
    )
    if require_idle_end and max_idle_diff > 0.05:
        raise RuntimeError(f"Clip '{name}' exceeds maxRotDiff <= 0.05 deg: {max_idle_diff:.5f}")
    if pelv_min_z < -0.02:
        raise RuntimeError(f"Clip '{name}' violates pelvisMinZ >= -0.02: {pelv_min_z:+.5f}")
    if min_fy_final < 0.12:
        raise RuntimeError(f"Clip '{name}' violates minFootY >= 0.12m: {min_fy_final:.4f}")
    if xz_seam_drift > 1e-6:
        raise RuntimeError(f"Clip '{name}' violates 0.0000m XZ endpoint seam: {xz_seam_drift:.6f}")

    stats = {
        "name": name,
        "frames": nf,
        "fps": int(sfps),
        "durationSec": round(float(times[-1]), 3),
        "minFwdM": round(float(fwd_series.min()), 4),
        "maxFwdM": round(float(fwd_series.max()), 4),
        "minRightM": round(float(right_series.min()), 4),
        "maxRightM": round(float(right_series.max()), 4),
        "xzSeamDriftM": round(xz_seam_drift, 6),
        "pelvisMinZ": round(pelv_min_z, 4),
        "pelvisMaxZ": round(pelv_max_z, 4),
        "minFootY": round(min_fy_final, 4),
        "endRotDiffDeg": round(max_idle_diff, 5),
        "rotChannels": len(rot_tracks),
    }
    baked = {"name": name, "times": times, "pelv_idx": pelv_idx, "pelv_trans": pelv_arr, "rot_tracks": rot_tracks}
    return baked, out_idle_pelv0, out_idle_rot0, stats


# ============================================================================
# STAGE 2: BUILD hero_anim_vo_dang_kiem.glb (14 CLIPS, <= 1.2 MB)
# ============================================================================

def build_vo_dang_kiem_anim_pack() -> dict[str, Any]:
    print("\n[STAGE 2] Building public/assets/ws3d/actors/anims/hero_anim_vo_dang_kiem.glb (14 clips)...")
    donor_gltf, donor_bin = load_glb_parts(DONOR_CARRIER_GLB_PATH)
    carrier_nodes = json.loads(json.dumps(donor_gltf["nodes"]))
    for nd in carrier_nodes:
        if nd.get("name") == "HeroSaberAnimRig":
            nd["name"] = "HeroSwordAnimRig"

    cloth_sim = ClothChainSimPy(carrier_nodes)
    store = ReadyLibClipStore(READY_LIB_DIR, carrier_nodes)
    verify_npz_parity_against_ba026(store)

    baked_clips: list[dict[str, Any]] = []
    clip_stats: list[dict[str, Any]] = []

    # 1. combat_idle_sword (12 FPS, 49f, 4.000s loop from fight_single_idle01)
    dys_is, rots_is = [], []
    for k in range(49):
        dy, qr = store.sample("colong", "fight_single_idle01", k * 2.0)
        dys_is.append(dy)
        rots_is.append(qr)
    b_is, idle_sw_pelv0, idle_sw_rot0, st_is = bake_single_clip(
        "combat_idle_sword", 49, 12.0, True, dys_is, rots_is, cloth_sim, carrier_nodes, None, None, None
    )
    baked_clips.append(b_is)
    clip_stats.append(st_is)
    pose_idle_sw0 = (float(-idle_sw_pelv0[2]), idle_sw_rot0)

    # 2. parry_sword (24 FPS, 25f, 1.000s from fight_single_block01)
    dys_ps, rots_ps = [], []
    for k in range(25):
        dy, qr = store.sample("colong", "fight_single_block01", float(k))
        dys_ps.append(dy)
        rots_ps.append(qr)
    b_ps, _, _, st_ps = bake_single_clip(
        "parry_sword", 25, 24.0, False, dys_ps, rots_ps, cloth_sim, carrier_nodes, idle_sw_pelv0, idle_sw_rot0, 18, start_blend_end=2
    )
    baked_clips.append(b_ps)
    clip_stats.append(st_ps)

    # 3. parry_execute_sword (24 FPS, 38f, 1.542s from gl_skill_single_020a+b+c)
    dys_pe, rots_pe = [], []
    for k in range(38):
        if k <= 10:
            dy, qr = store.sample("colong", "gl_skill_single_020a", float(k))
        elif k <= 13:
            dy, qr = store.sample("colong", "gl_skill_single_020b", float((k - 11) % 3))
        else:
            dy, qr = store.sample("colong", "gl_skill_single_020c", float(min(23, k - 14)))
        dys_pe.append(dy)
        rots_pe.append(qr)
    b_pe, _, _, st_pe = bake_single_clip(
        "parry_execute_sword", 38, 24.0, False, dys_pe, rots_pe, cloth_sim, carrier_nodes, idle_sw_pelv0, idle_sw_rot0, 29, start_blend_end=2
    )
    baked_clips.append(b_pe)
    clip_stats.append(st_pe)

    # 4. attack_vd_lac_anh_022 (24 FPS, 36f, 1.458s from gl_skill_single_022):
    #    f00..f04: smooth lead-in from combat_idle_sword -> 022 f14 (front chamber, 0 back-spin)
    #    f05..f18: raises sword high (gio kiem len, f07 = 022 f16.5 high sword lift, f15..f18 = 022 f30 -> f34 high overhead windup)
    #    f19..f24: decisive downward slash (nhat chem, peak downward cleave at f21 = 022 f35.55 -> f38.5)
    #    f27..f35: smooth blend back into combat_idle_sword f00
    dys_la, rots_la = [], []
    p_022_chamber = store.clamp_pelvis_yaw_vs_ref(store.sample("colong", "gl_skill_single_022", 14.0), idle_sw_rot0[store.pelv_ci], -35.0, 35.0)
    p_022_high_front = store.sample("colong", "gl_skill_single_022", 30.0)
    p_022_high_apex = store.sample("colong", "gl_skill_single_022", 34.2)
    for k in range(36):
        if k <= 4:
            dy, qr = store.blend_poses(pose_idle_sw0, p_022_chamber, smoothstep01(k / 4.0))
        elif k <= 7:
            # Crisp sword raise from chamber (f14.0) to clear high sword lift at f07 (f17.0)
            u = (k - 4.0) / 3.0
            dy, qr = store.sample("colong", "gl_skill_single_022", 14.0 + 3.0 * smoothstep01(u))
        elif k <= 15:
            # Sustained poised high raise f08..f15 across 022 f17.5..f30.0
            u = (k - 7.0) / 8.0
            dy, qr = store.sample("colong", "gl_skill_single_022", 17.0 + 13.0 * u)
        elif k <= 18:
            # Smooth overhead chamber transition f16..f18 into cleave apex 022 f34.2 (skipping behind-back dip f32)
            w = smoothstep01((k - 15.0) / 3.0)
            dy, qr = store.blend_poses(p_022_high_front, p_022_high_apex, w)
        elif k <= 24:
            # Decisive downward slash f19..f24 with peak cleave velocity right through f21 (022 f35.55)!
            slash_map = {19: 34.75, 20: 35.18, 21: 35.58, 22: 36.15, 23: 37.10, 24: 38.50}
            dy, qr = store.sample("colong", "gl_skill_single_022", slash_map[k])
        else:
            # Follow-through f25..f35 (recovery blend engages f27..f35)
            src_f = min(48.0, 39.5 + (k - 25.0) * 1.1)
            dy, qr = store.sample("colong", "gl_skill_single_022", src_f)
        dys_la.append(dy)
        rots_la.append(qr)
    b_la, _, _, st_la = bake_single_clip(
        "attack_vd_lac_anh_022", 36, 24.0, False, dys_la, rots_la, cloth_sim, carrier_nodes, idle_sw_pelv0, idle_sw_rot0, 27, start_blend_end=3
    )
    baked_clips.append(b_la)
    clip_stats.append(st_la)

    # 5. skill_vd_luu_van_dash (24 FPS, 30f, 1.208s from gl_skill_single_007)
    dys_lv, rots_lv = [], []
    p_007_51 = store.sample("colong", "gl_skill_single_007", 51.0)
    p_007_58 = store.sample("colong", "gl_skill_single_007", 58.0)
    p_007_68 = store.sample("colong", "gl_skill_single_007", 68.0)
    for k in range(30):
        if k < 4:
            dy, qr = store.blend_poses(pose_idle_sw0, p_007_51, smoothstep01(k / 4.0))
        elif k <= 11:
            dy, qr = store.sample("colong", "gl_skill_single_007", 51.0 + (k - 4.0))
        elif k < 15:
            dy, qr = store.blend_poses(p_007_58, p_007_68, smoothstep01((k - 11.0) / 4.0))
        else:
            dy, qr = store.sample("colong", "gl_skill_single_007", min(82.0, 68.0 + (k - 15.0)))
        dys_lv.append(dy)
        rots_lv.append(qr)
    b_lv, _, _, st_lv = bake_single_clip(
        "skill_vd_luu_van_dash", 30, 24.0, False, dys_lv, rots_lv, cloth_sim, carrier_nodes, idle_sw_pelv0, idle_sw_rot0, 23, start_blend_end=2
    )
    baked_clips.append(b_lv)
    clip_stats.append(st_lv)

    # 6. combat_idle_kiem_chi (12 FPS, 37f, 3.000s seamless loop from fight_empty_idle01)
    dys_ikc, rots_ikc = [], []
    for k in range(37):
        dy, qr = store.sample("colong", "fight_empty_idle01", k * 2.0)
        dys_ikc.append(dy)
        rots_ikc.append(qr)
    b_ikc, idle_kc_pelv0, idle_kc_rot0, st_ikc = bake_single_clip(
        "combat_idle_kiem_chi", 37, 12.0, True, dys_ikc, rots_ikc, cloth_sim, carrier_nodes, None, None, None
    )
    baked_clips.append(b_ikc)
    clip_stats.append(st_ikc)
    pose_idle_kc0 = (float(-idle_kc_pelv0[2]), idle_kc_rot0)
    ref_kc_pelv_q = idle_kc_rot0[store.pelv_ci]

    # 7-12. attack_vd_kiem_chi_1..6 (24 FPS, 16f each = 0.625s from halac/skill_wp0c008)
    # Shared poised Kiem Chi chain posture at f10 (follow-through) & f02 (chain start of 2..6):
    kc_chain_pose = store.clamp_pelvis_yaw_vs_ref(store.sample("halac", "skill_wp0c008", 11.0), ref_kc_pelv_q, -28.0, 28.0)
    kc_beat_specs = [
        # (clip_idx, src_coil_f, src_peak_f, src_hold_f, min_yaw_deg, max_yaw_deg)
        (1, 24.4, 26.0, 26.6, -42.0, 42.0),  # Chi #1: sharp R-finger thrust (+1.05m Z)
        (2, 35.0, 36.2, 37.2, -45.0, 45.0),  # Chi #2: crisp L-finger pierce (+0.94m Z)
        (3, 42.6, 44.3, 46.0, -45.0, 45.0),  # Chi #3: high sweeping R-finger (+1.08m Z)
        (4, 61.8, 63.4, 64.6, -45.0, 45.0),  # Chi #4: cross-chest R-finger slash-point (+1.08m Z)
        (5, 75.4, 77.0, 77.8, -42.0, 42.0),  # Chi #5: swift L-finger forward point (+0.92m Z)
        (6, 85.6, 87.0, 87.8, -45.0, 45.0),  # Chi #6: high overhead twin-qi R-finger finisher
    ]
    for beat_num, f_coil, f_peak, f_hold, y_min, y_max in kc_beat_specs:
        p_coil = store.clamp_pelvis_yaw_vs_ref(store.sample("halac", "skill_wp0c008", f_coil), ref_kc_pelv_q, y_min, y_max)
        p_peak = store.clamp_pelvis_yaw_vs_ref(store.sample("halac", "skill_wp0c008", f_peak), ref_kc_pelv_q, y_min, y_max)
        p_hold = store.clamp_pelvis_yaw_vs_ref(store.sample("halac", "skill_wp0c008", f_hold), ref_kc_pelv_q, y_min, y_max)
        dys_b, rots_b = [], []
        for k in range(16):
            if beat_num == 1:
                if k <= 3:
                    dy, qr = store.blend_poses(pose_idle_kc0, p_coil, smoothstep01(k / 3.0))
                elif k <= 7:
                    dy, qr = store.blend_poses(p_coil, p_peak, smoothstep01((k - 3.0) / 4.0))
                elif k == 8:
                    dy, qr = store.blend_poses(p_peak, p_hold, 0.7)
                elif k <= 10:
                    dy, qr = store.blend_poses(p_hold, kc_chain_pose, smoothstep01((k - 8.0) / 2.0))
                else:
                    dy, qr = kc_chain_pose
            else:
                if k <= 2:
                    # f00 = idle_kc, f02 = exact kc_chain_pose matching previous beat f10!
                    dy, qr = store.blend_poses(pose_idle_kc0, kc_chain_pose, smoothstep01(k / 2.0))
                elif k <= 4:
                    dy, qr = store.blend_poses(kc_chain_pose, p_coil, smoothstep01((k - 2.0) / 2.0))
                elif k <= 7:
                    dy, qr = store.blend_poses(p_coil, p_peak, smoothstep01((k - 4.0) / 3.0))
                elif k == 8:
                    dy, qr = store.blend_poses(p_peak, p_hold, 0.7)
                elif k <= 10:
                    dy, qr = store.blend_poses(p_hold, kc_chain_pose, smoothstep01((k - 8.0) / 2.0))
                else:
                    dy, qr = kc_chain_pose
            dys_b.append(dy)
            rots_b.append(qr)
        b_kc, _, _, st_kc = bake_single_clip(
            f"attack_vd_kiem_chi_{beat_num}",
            16,
            24.0,
            False,
            dys_b,
            rots_b,
            cloth_sim,
            carrier_nodes,
            idle_kc_pelv0,
            idle_kc_rot0,
            10,  # blends f11..f15 from f10 (kc_chain_pose) -> combat_idle_kiem_chi f00
            start_blend_end=1,
        )
        baked_clips.append(b_kc)
        clip_stats.append(st_kc)

    # 13. skill_vd_kc6_spin_cast (24 FPS, 38f, 1.542s from gl_skill_empty_007a + 007b + 007c):
    #     f00..f04: blend from combat_idle_kiem_chi
    #     f05..f20: empty-handed spin gathering Qi (007a -> 007b -> 007c spin)
    #     f21..f25: release gesture with peak at f22 (007c f24)
    #     f29..f37: smooth blend into combat_idle_kiem_chi f00
    dys_sc, rots_sc = [], []
    p_007a_start = store.sample("colong", "gl_skill_empty_007a", 5.0)
    p_007b_mid = store.sample("colong", "gl_skill_empty_007b", 6.0)
    p_007c_40 = store.sample("colong", "gl_skill_empty_007c", 40.0)
    for k in range(38):
        if k <= 4:
            dy, qr = store.blend_poses(pose_idle_kc0, p_007a_start, smoothstep01(k / 4.0))
        elif k <= 9:
            u = (k - 4.0) / 5.0
            dy, qr = store.sample("colong", "gl_skill_empty_007a", 5.0 + 15.0 * u)
        elif k == 10:
            dy, qr = p_007b_mid
        elif k <= 20:
            # Smooth 007c spin gathering Qi f03..f21
            u = (k - 10.0) / 10.0
            dy, qr = store.sample("colong", "gl_skill_empty_007c", 3.0 + 18.0 * u)
        elif k <= 23:
            # Crisp upward-forward Qi release with peak at f22 (007c f24.0)
            rel_map = {21: 22.5, 22: 24.0, 23: 25.0}
            dy, qr = store.clamp_pelvis_yaw_vs_ref(store.sample("colong", "gl_skill_empty_007c", rel_map[k]), ref_kc_pelv_q, -65.0, 65.0)
        elif k <= 26:
            p_23 = store.clamp_pelvis_yaw_vs_ref(store.sample("colong", "gl_skill_empty_007c", 25.0), ref_kc_pelv_q, -65.0, 65.0)
            dy, qr = store.blend_poses(p_23, p_007c_40, smoothstep01((k - 23.0) / 3.0))
        else:
            dy, qr = store.sample("colong", "gl_skill_empty_007c", min(52.0, 40.0 + (k - 26.0) * 1.5))
        dys_sc.append(dy)
        rots_sc.append(qr)
    b_sc, _, _, st_sc = bake_single_clip(
        "skill_vd_kc6_spin_cast", 38, 24.0, False, dys_sc, rots_sc, cloth_sim, carrier_nodes, idle_kc_pelv0, idle_kc_rot0, 28, start_blend_end=3
    )
    baked_clips.append(b_sc)
    clip_stats.append(st_sc)

    # 14. skill_vd_dap_hac_backleap (24 FPS, 26f, 1.042s from fight_empty_ready01 + move03 + stop03):
    #     f00..f03: blend from combat_idle_kiem_chi
    #     f05: crisp air-step pushoff
    #     f06..f17: graceful mid-air crane glide pose (clamped forward-facing yaw)
    #     f18..f25: soft landing blend into combat_idle_kiem_chi f00
    dys_dh, rots_dh = [], []
    p_rdy = store.sample("colong", "fight_empty_ready01", 6.0)
    p_stop = store.sample("colong", "fight_empty_stop03", 2.0)
    for k in range(26):
        if k <= 3:
            dy, qr = store.blend_poses(pose_idle_kc0, p_rdy, smoothstep01(k / 3.0))
        elif k <= 5:
            p_mv3 = store.clamp_pelvis_yaw_vs_ref(store.sample("colong", "fight_empty_move03", 3.0), ref_kc_pelv_q, -45.0, 45.0)
            _, qr = store.blend_poses(p_rdy, p_mv3, smoothstep01((k - 3.0) / 2.0))
            dy = -0.18 + 0.19 * smoothstep01((k - 3.0) / 2.0)
        elif k <= 16:
            u = (k - 6.0) / 10.0
            _, qr = store.clamp_pelvis_yaw_vs_ref(store.sample("colong", "fight_empty_move03", 3.5 + 11.5 * u), ref_kc_pelv_q, -48.0, 48.0)
            dy = 0.015
        elif k <= 19:
            p_mv_end = store.clamp_pelvis_yaw_vs_ref(store.sample("colong", "fight_empty_move03", 15.0), ref_kc_pelv_q, -48.0, 48.0)
            _, qr = store.blend_poses(p_mv_end, p_stop, smoothstep01((k - 16.0) / 3.0))
            dy = 0.015 * (1.0 - smoothstep01((k - 16.0) / 3.0)) - 0.16 * smoothstep01((k - 16.0) / 3.0)
        else:
            dy, qr = store.sample("colong", "fight_empty_stop03", min(8.0, 2.0 + (k - 19.0)))
        dys_dh.append(dy)
        rots_dh.append(qr)
    b_dh, _, _, st_dh = bake_single_clip(
        "skill_vd_dap_hac_backleap", 26, 24.0, False, dys_dh, rots_dh, cloth_sim, carrier_nodes, idle_kc_pelv0, idle_kc_rot0, 19, start_blend_end=2
    )
    baked_clips.append(b_dh)
    clip_stats.append(st_dh)

    if len(baked_clips) != 14:
        raise RuntimeError(f"Expected 14 clips in hero_anim_vo_dang_kiem.glb, got {len(baked_clips)}")
    glb_info = pack_baked_clips_to_glb(donor_gltf, donor_bin, carrier_nodes, baked_clips, KIEM_ANIM_OUT_PATH)
    glb_info["clips"] = clip_stats
    return glb_info


# ============================================================================
# STAGE 3: BUILD hero_anim_vo_dang_quyen.glb (6 FULL-DURATION CLIPS, <= 1.2 MB)
# ============================================================================

def build_vo_dang_quyen_anim_pack() -> dict[str, Any]:
    print("\n[STAGE 3] Building public/assets/ws3d/actors/anims/hero_anim_vo_dang_quyen.glb (6 full-duration clips)...")
    donor_gltf, donor_bin = load_glb_parts(DONOR_CARRIER_GLB_PATH)
    carrier_nodes = json.loads(json.dumps(donor_gltf["nodes"]))
    for nd in carrier_nodes:
        if nd.get("name") == "HeroSaberAnimRig":
            nd["name"] = "HeroFistAnimRig"

    cloth_sim = ClothChainSimPy(carrier_nodes)
    store = ReadyLibClipStore(READY_LIB_DIR, carrier_nodes)

    # Read exact combat_idle_fist f00 from vo_mon_nam_ba026.glb so all clips blend with <= 0.05 deg!
    ba_gltf, ba_bin = load_glb_parts(BA026_GLB_PATH)
    ba_nodes = [nd.get("name", "") for nd in ba_gltf["nodes"]]
    ba_fist_anim = next(a for a in ba_gltf["animations"] if a["name"] == "combat_idle_fist")
    fist_rot0_carrier: dict[int, np.ndarray] = {}
    fist_pelv_z0 = 0.11932572
    for ch in ba_fist_anim["channels"]:
        bname = ba_nodes[ch["target"]["node"]]
        arr = read_glb_accessor(ba_gltf, ba_bin, ba_fist_anim["samplers"][ch["sampler"]]["output"])
        if ch["target"]["path"] == "rotation" and bname in store.carrier_by_name:
            ci = store.carrier_by_name[bname]
            bl = bname.lower()
            if not any(s in bl for s in ("cloth_coat_", "cloth_scarf_", "cloth_rope_", "cloth_hair_")):
                fist_rot0_carrier[ci] = qnorm(arr[0].astype(np.float64))
        elif ch["target"]["path"] == "translation" and bname == "Bip001 Pelvis":
            fist_pelv_z0 = float(arr[0][2])

    idle_fist_pelv0 = np.array([0.0, 0.0, fist_pelv_z0], dtype=np.float64)
    pose_idle_fist0 = (-fist_pelv_z0, fist_rot0_carrier)

    baked_clips: list[dict[str, Any]] = []
    clip_stats: list[dict[str, Any]] = []

    # 1. combat_idle_fist (12 FPS, 37f, 3.000s seamless loop anchored to exact ba026 combat_idle_fist f00)
    dys_iq, rots_iq = [], []
    for k in range(37):
        dy, qr = store.sample("colong", "fight_empty_idle01", k * 2.0)
        dys_iq.append(dy)
        rots_iq.append(qr)
    b_iq, _, _, st_iq = bake_single_clip(
        "combat_idle_fist", 37, 12.0, True, dys_iq, rots_iq, cloth_sim, carrier_nodes,
        idle_fist_pelv0, fist_rot0_carrier, None, min_foot_z_target=0.130,
    )
    st_iq["animFrames24"] = 73
    st_iq["peakStrikeFrames"] = []
    baked_clips.append(b_iq)
    clip_stats.append(st_iq)

    # 2. parry_vd_quyen_block (32 FPS, 28f, 0.844s from colong/m_empty_block00, guard f04..f22, final 5f blend f23..f27)
    dys_pb, rots_pb = [], []
    p_blk_3 = store.sample("colong", "m_empty_block00", 3.0)
    for k in range(28):
        if k <= 3:
            dy, qr = store.blend_poses(pose_idle_fist0, p_blk_3, smoothstep01(k / 3.0))
        elif k <= 22:
            u = (k - 4.0) / 18.0
            dy, qr = store.sample("colong", "m_empty_block00", 3.0 + 12.5 * u)
        else:
            dy, qr = store.sample("colong", "m_empty_block00", min(20.0, 15.5 + (k - 22.0)))
        dys_pb.append(dy)
        rots_pb.append(qr)
    b_pb, _, _, st_pb = bake_single_clip(
        "parry_vd_quyen_block", 28, 32.0, False, dys_pb, rots_pb, cloth_sim, carrier_nodes,
        idle_fist_pelv0, fist_rot0_carrier, 22, start_blend_end=2, min_foot_z_target=0.130,
    )
    st_pb["animFrames24"] = 28
    st_pb["peakStrikeFrames"] = [8]
    baked_clips.append(b_pb)
    clip_stats.append(st_pb)

    # 3. attack_vd_du_long_counter (FULL 70f @ 38 FPS = 1.816s from halac/skill_wp0a007 c127, HL-Q5):
    #    Snappy 1.58x playback preserving all 70 frames of Bagua footwork coil + Roaming Dragon palm lunge (+1.22m) + return.
    dys_dl, rots_dl = [], []
    p_dl_2 = store.sample("halac", "skill_wp0a007", 2.0)
    for k in range(70):
        if k <= 2:
            dy, qr = store.blend_poses(pose_idle_fist0, p_dl_2, smoothstep01(k / 2.0))
        else:
            dy, qr = store.sample("halac", "skill_wp0a007", float(k))
        dys_dl.append(dy)
        rots_dl.append(qr)
    du_long_root_xz = eval_c1_root_motion_curve(
        70,
        [
            (0, 0.00, 0.00),
            (2, 0.00, 0.00),
            (12, -0.44, -0.38),
            (21, -0.18, -0.60),
            (29, 0.44, -0.22),
            (41, 1.22, 0.00),
            (54, 1.14, 0.00),
            (66, 0.00, 0.00),
            (69, 0.00, 0.00),
        ],
    )
    b_dl, _, _, st_dl = bake_single_clip(
        "attack_vd_du_long_counter", 70, 46.0, False, dys_dl, rots_dl, cloth_sim, carrier_nodes,
        idle_fist_pelv0, fist_rot0_carrier, 64, start_blend_end=1, min_foot_z_target=0.130,
        root_xz_frames=du_long_root_xz,
    )
    st_dl["animFrames24"] = 70
    st_dl["peakStrikeFrames"] = [43, 57]
    baked_clips.append(b_dl)
    clip_stats.append(st_dl)

    # 4. attack_vd_du_than_counter (FULL 75f @ 50 FPS = 1.480s from halac/skill_wp0a008 c129, HL-Q6):
    #    1.50s combat budget (60Hz Hero interpolation): clears COMPLETELY BEHIND Target (+3.55m..+4.15m vs ~2.0m standoff = +1.55m behind Target!)
    #    via wide flank arcs (+0.62m out / +0.68m return) with zero body overlap, 3 rear strikes, and clean return to origin.
    dys_dt, rots_dt = [], []
    p_dt_2 = store.sample("halac", "skill_wp0a008", 2.0)
    for k in range(75):
        if k <= 2:
            dy, qr = store.blend_poses(pose_idle_fist0, p_dt_2, smoothstep01(k / 2.0))
        else:
            src_f = k * (75.0 / 74.0) if k >= 65 else float(k)
            dy, qr = store.sample("halac", "skill_wp0a008", min(75.0, src_f))
        dys_dt.append(dy)
        rots_dt.append(qr)
    du_than_root_xz = eval_c1_root_motion_curve(
        75,
        [
            (0, 0.00, 0.00),
            (3, 0.00, 0.00),
            (8, 1.85, 0.62),
            (14, 3.55, 0.28),
            (18, 3.52, 0.22),
            (25, 3.52, -0.32),
            (32, 4.15, -0.28),
            (38, 3.55, 0.00),
            (45, 3.48, 0.00),
            (58, 1.80, 0.68),
            (71, 0.00, 0.00),
            (74, 0.00, 0.00),
        ],
    )
    b_dt, _, _, st_dt = bake_single_clip(
        "attack_vd_du_than_counter", 75, 50.0, False, dys_dt, rots_dt, cloth_sim, carrier_nodes,
        idle_fist_pelv0, fist_rot0_carrier, 69, start_blend_end=1, min_foot_z_target=0.130,
        root_xz_frames=du_than_root_xz,
    )
    st_dt["animFrames24"] = 75
    st_dt["peakStrikeFrames"] = [17, 23, 39, 61]
    baked_clips.append(b_dt)
    clip_stats.append(st_dt)

    # 5. skill_vd_di_hoa_taunt (FULL 54f @ 28 FPS = 1.893s from colong/gl_skill_empty_011 / ORIG-6A gl_skill_buff_014):
    #    Full Cloud-Hands vortex Qi gather (f02..f29) + radial golden sunburst burst (f31..f33)
    #    + poised Grandmaster ward hold (f34..f48), blending final 5 frames (f49..f53) into combat_idle_fist f00.
    dys_dht, rots_dht = [], []
    p_011_2 = store.sample("colong", "gl_skill_empty_011", 2.0)
    for k in range(54):
        if k <= 2:
            dy, qr = store.blend_poses(pose_idle_fist0, p_011_2, smoothstep01(k / 2.0))
        else:
            dy, qr = store.sample("colong", "gl_skill_empty_011", float(k))
        dys_dht.append(dy)
        rots_dht.append(qr)
    b_dht, _, _, st_dht = bake_single_clip(
        "skill_vd_di_hoa_taunt", 54, 28.0, False, dys_dht, rots_dht, cloth_sim, carrier_nodes,
        idle_fist_pelv0, fist_rot0_carrier, 48, start_blend_end=1, min_foot_z_target=0.130,
    )
    st_dht["animFrames24"] = 54
    st_dht["peakStrikeFrames"] = [16, 33]
    baked_clips.append(b_dht)
    clip_stats.append(st_dht)

    # 6. skill_vd_da_ty_station (36f @ 24 FPS = 1.458s rapid multi-fist barrage from colong/gl_skill_empty_099 [gl_skill_empty_024] / CL-R2):
    #    Complete 6-hit rapid alternating punch flurry (peaks at f04, f08, f11, f16, f22, and heavy finisher f29),
    #    blending final 5 frames (f31..f35) smoothly into combat_idle_fist f00.
    dys_dts, rots_dts = [], []
    p_024_24 = store.sample("colong", "gl_skill_empty_024", 24.0)
    for k in range(36):
        if k <= 2:
            dy, qr = store.blend_poses(pose_idle_fist0, p_024_24, smoothstep01(k / 2.0))
        elif k <= 30:
            dy, qr = store.sample("colong", "gl_skill_empty_024", float(24 + (k - 2)))
        else:
            dy, qr = store.sample("colong", "gl_skill_empty_024", 52.0)
        dys_dts.append(dy)
        rots_dts.append(qr)
    b_dts, _, _, st_dts = bake_single_clip(
        "skill_vd_da_ty_station", 36, 24.0, False, dys_dts, rots_dts, cloth_sim, carrier_nodes,
        idle_fist_pelv0, fist_rot0_carrier, 30, start_blend_end=1, min_foot_z_target=0.130,
    )
    st_dts["animFrames24"] = 36
    st_dts["peakStrikeFrames"] = [4, 8, 11, 16, 22, 29]
    baked_clips.append(b_dts)
    clip_stats.append(st_dts)

    print("  [SUMMARY hero_anim_vo_dang_quyen.glb]:")
    for st in clip_stats:
        print(
            f"    - {st['name']:28s}: {st['frames']:2d}f @ {st['fps']:2d}fps "
            f"(animFrames@24fps={st['animFrames24']:2d}, dur={st['durationSec']:.3f}s), "
            f"fwd=[{st['minFwdM']:+.2f},{st['maxFwdM']:+.2f}]m, right=[{st['minRightM']:+.2f},{st['maxRightM']:+.2f}]m, "
            f"peaks={st['peakStrikeFrames']}, endDiff={st['endRotDiffDeg']:.5f}deg, XZSeam={st['xzSeamDriftM']:.4f}m"
        )

    glb_info = pack_baked_clips_to_glb(donor_gltf, donor_bin, carrier_nodes, baked_clips, QUYEN_ANIM_OUT_PATH)
    glb_info["clips"] = clip_stats
    return glb_info


# ============================================================================
# STAGE 4: NATIVE 3D VFX MESH (flying_sword_dao.glb) & 5 TEXTURES
# ============================================================================

def _decimate_uv_preserving(
    pos: np.ndarray,
    nrm: np.ndarray,
    uv: np.ndarray,
    tris: np.ndarray,
    target_tris: int,
    protect_z_above: float = 0.080,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """UV-seam and blade-preserving greedy shortest-edge collapse."""
    # Group vertices that share identical 3D position AND UV (within 1e-4) so UV seams stay intact
    key_arr = np.hstack([np.round(pos, 5), np.round(uv, 4)])
    _, uniq_idx, inv = np.unique(key_arr, axis=0, return_index=True, return_inverse=True)

    v_pos = pos[uniq_idx].astype(np.float64).copy()
    v_nrm = nrm[uniq_idx].astype(np.float64).copy()
    v_uv = uv[uniq_idx].astype(np.float64).copy()
    f_arr = inv[tris].astype(np.int32).copy()

    # Count position-only boundary/seam multiplicity so UV seam vertices are protected
    pos_rounded = np.round(v_pos, 5)
    _, pos_inv = np.unique(pos_rounded, axis=0, return_inverse=True)
    pos_counts = np.bincount(pos_inv)
    protected = (v_pos[:, 2] >= protect_z_above) | (pos_counts[pos_inv] > 1)

    # Also protect Z extrema of every sub-part
    alive_f = np.ones(len(f_arr), dtype=bool)
    cur_tris = int(alive_f.sum())

    while cur_tris > target_tris:
        active_tris = f_arr[alive_f]
        edges = np.vstack([active_tris[:, [0, 1]], active_tris[:, [1, 2]], active_tris[:, [2, 0]]])
        edges = np.sort(edges, axis=1)
        edges = np.unique(edges, axis=0)
        # Filter out edges where both endpoints are protected
        can_collapse = ~(protected[edges[:, 0]] & protected[edges[:, 1]])
        cand = edges[can_collapse]
        if len(cand) == 0:
            break
        lengths = np.linalg.norm(v_pos[cand[:, 0]] - v_pos[cand[:, 1]], axis=1)
        order = np.argsort(lengths)
        collapsed_any = False
        used_v: set[int] = set()
        remap = np.arange(len(v_pos), dtype=np.int32)
        for ei in order:
            if cur_tris <= target_tris:
                break
            u, v = int(cand[ei, 0]), int(cand[ei, 1])
            if u in used_v or v in used_v:
                continue
            if protected[u] and protected[v]:
                continue
            # Collapse non-protected into protected, or midpoint
            if protected[u]:
                keep, drop = u, v
            elif protected[v]:
                keep, drop = v, u
            else:
                keep, drop = u, v
                v_pos[keep] = 0.5 * (v_pos[u] + v_pos[v])
                v_uv[keep] = 0.5 * (v_uv[u] + v_uv[v])
                nn = v_nrm[u] + v_nrm[v]
                nlen = float(np.linalg.norm(nn))
                v_nrm[keep] = nn / nlen if nlen > 1e-8 else v_nrm[u]
            remap[drop] = keep
            used_v.add(u)
            used_v.add(v)
            collapsed_any = True
            # Estimate ~2 tris removed per interior edge collapse
            cur_tris -= 2
        if not collapsed_any:
            break
        f_arr = remap[f_arr]
        non_deg = (f_arr[:, 0] != f_arr[:, 1]) & (f_arr[:, 1] != f_arr[:, 2]) & (f_arr[:, 0] != f_arr[:, 2])
        alive_f = alive_f & non_deg
        cur_tris = int(alive_f.sum())

    final_tris = f_arr[alive_f]
    used_verts, compact_inv = np.unique(final_tris.ravel(), return_inverse=True)
    out_pos = v_pos[used_verts].astype(np.float32)
    out_nrm = v_nrm[used_verts].astype(np.float32)
    out_uv = v_uv[used_verts].astype(np.float32)
    out_tris = compact_inv.reshape((-1, 3)).astype(np.uint16)
    return out_pos, out_nrm, out_uv, out_tris


def build_flying_sword_dao_glb() -> dict[str, Any]:
    print("\n[STAGE 4A] Building public/assets/ws3d/vfx/meshes/flying_sword_dao.glb...")
    src_gltf, src_bin = load_glb_parts(READY_LIB_DIR / "vfx_staged" / "ET_wp2001a.glb")
    prim = src_gltf["meshes"][0]["primitives"][0]
    pos = read_glb_accessor(src_gltf, src_bin, prim["attributes"]["POSITION"]).astype(np.float64)
    nrm = read_glb_accessor(src_gltf, src_bin, prim["attributes"]["NORMAL"]).astype(np.float64)
    uv = read_glb_accessor(src_gltf, src_bin, prim["attributes"]["TEXCOORD_0"]).astype(np.float64)
    idx = read_glb_accessor(src_gltf, src_bin, prim["indices"]).reshape((-1, 3))

    # Decimate ornate rings/guard from 1049 tris -> <= 720 tris while keeping sharp blade 100% intact
    d_pos, d_nrm, d_uv, d_tris = _decimate_uv_preserving(pos, nrm, uv, idx, target_tris=680, protect_z_above=0.080)

    # Rotate 90 deg around Z: (x, y, z) -> (y, -x, z) so wide crossguard/blade lies in horizontal XZ plane
    rot_pos = np.stack([d_pos[:, 1], -d_pos[:, 0], d_pos[:, 2]], axis=-1).astype(np.float64)
    rot_nrm = np.stack([d_nrm[:, 1], -d_nrm[:, 0], d_nrm[:, 2]], axis=-1).astype(np.float64)
    nrm_len = np.linalg.norm(rot_nrm, axis=1, keepdims=True)
    rot_nrm = np.where(nrm_len > 1e-8, rot_nrm / nrm_len, np.array([[0.0, 1.0, 0.0]]))

    # Normalize length to exact 1.20m centered along Z: hilt at z = -0.60, blade tip at z = +0.60
    z_min, z_max = float(rot_pos[:, 2].min()), float(rot_pos[:, 2].max())
    scale_f = 1.20 / max(1e-6, z_max - z_min)
    z_mid = 0.5 * (z_min + z_max)
    x_mid = 0.5 * float(rot_pos[:, 0].min() + rot_pos[:, 0].max())
    y_mid = 0.5 * float(rot_pos[:, 1].min() + rot_pos[:, 1].max())
    norm_pos = np.empty_like(rot_pos, dtype=np.float32)
    norm_pos[:, 0] = ((rot_pos[:, 0] - x_mid) * scale_f).astype(np.float32)
    norm_pos[:, 1] = ((rot_pos[:, 1] - y_mid) * scale_f).astype(np.float32)
    norm_pos[:, 2] = ((rot_pos[:, 2] - z_mid) * scale_f).astype(np.float32)
    norm_nrm = rot_nrm.astype(np.float32)

    # Flip V (1 - v) to match Three.js TextureLoader (flipY=true) in Ws3dVfxAssetBank,
    # and inset UVs inside [3/256, 253/256] so the 1px alpha=0 border never bleeds.
    uv_flipped = np.stack([d_uv[:, 0], 1.0 - d_uv[:, 1]], axis=-1)
    norm_uv = np.clip(uv_flipped, 3.0 / 256.0, 253.0 / 256.0).astype(np.float32)

    bin_buf = bytearray()
    bvs: list[dict[str, Any]] = []

    def _add_bv(payload: bytes, target: int) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        off = len(bin_buf)
        bin_buf.extend(payload)
        bvs.append({"buffer": 0, "byteOffset": off, "byteLength": len(payload), "target": target})
        return len(bvs) - 1

    bv_pos = _add_bv(norm_pos.tobytes(), 34962)
    bv_nrm = _add_bv(norm_nrm.tobytes(), 34962)
    bv_uv = _add_bv(norm_uv.tobytes(), 34962)
    bv_idx = _add_bv(d_tris.tobytes(), 34963)

    bmin = [round(float(x), 4) for x in norm_pos.min(axis=0)]
    bmax = [round(float(x), 4) for x in norm_pos.max(axis=0)]
    gltf = {
        "asset": {"version": "2.0", "generator": "pack_vo_dang_all_3_kits_assets.py"},
        "scene": 0,
        "scenes": [{"name": "Scene", "nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "flying_sword_dao"}],
        "meshes": [
            {
                "name": "flying_sword_dao",
                "primitives": [
                    {
                        "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                        "indices": 3,
                        "material": 0,
                    }
                ],
            }
        ],
        "materials": [{"doubleSided": True, "name": "flying_sword_dao_mat"}],
        "accessors": [
            {
                "bufferView": bv_pos,
                "componentType": 5126,
                "count": int(len(norm_pos)),
                "type": "VEC3",
                "min": [float(x) for x in norm_pos.min(axis=0)],
                "max": [float(x) for x in norm_pos.max(axis=0)],
            },
            {"bufferView": bv_nrm, "componentType": 5126, "count": int(len(norm_nrm)), "type": "VEC3"},
            {"bufferView": bv_uv, "componentType": 5126, "count": int(len(norm_uv)), "type": "VEC2"},
            {"bufferView": bv_idx, "componentType": 5123, "count": int(d_tris.size), "type": "SCALAR"},
        ],
        "bufferViews": bvs,
        "buffers": [{"byteLength": len(bin_buf)}],
    }

    total_bytes = write_glb_parts(FLYING_SWORD_OUT_PATH, gltf, bin_buf)
    tri_cnt = int(len(d_tris))
    if total_bytes > MAX_FLYING_SWORD_BYTES or tri_cnt > MAX_FLYING_SWORD_TRIS:
        raise RuntimeError(f"flying_sword_dao.glb out of spec: {total_bytes}B, {tri_cnt} tris")
    print(
        f"  [OK] {FLYING_SWORD_OUT_PATH}: {total_bytes / 1024.0:.1f} KB, "
        f"{len(norm_pos)}v, {tri_cnt}t, bounds={bmin}..{bmax}"
    )
    return {
        "bytes": total_bytes,
        "verts": int(len(norm_pos)),
        "tris": tri_cnt,
        "boundsMin": bmin,
        "boundsMax": bmax,
    }


def _enforce_zero_border_alpha(rgba: np.ndarray) -> np.ndarray:
    out = rgba.copy()
    out[0, :, :] = 0
    out[-1, :, :] = 0
    out[:, 0, :] = 0
    out[:, -1, :] = 0
    return out


def _border_max_alpha(rgba: np.ndarray) -> int:
    return int(max(rgba[0, :, 3].max(), rgba[-1, :, 3].max(), rgba[:, 0, 3].max(), rgba[:, -1, 3].max()))


def _save_rgba_png(path: Path, rgba: np.ndarray) -> int:
    clean = _enforce_zero_border_alpha(rgba)
    bmax = _border_max_alpha(clean)
    if bmax != 0:
        raise RuntimeError(f"{path.name} borderMaxAlpha={bmax} != 0")
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(clean, mode="RGBA").save(path, format="PNG", optimize=True)
    return path.stat().st_size


def _bfs_mask(mask: np.ndarray, sy: int, sx: int) -> np.ndarray:
    out = np.zeros_like(mask, dtype=bool)
    if not mask[sy, sx]:
        return out
    q = deque([(sy, sx)])
    out[sy, sx] = True
    while q:
        y, x = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < mask.shape[0] and 0 <= nx < mask.shape[1] and mask[ny, nx] and not out[ny, nx]:
                out[ny, nx] = True
                q.append((ny, nx))
    return out


def build_taiji_scurve_halves(tex_dir: Path, results: dict[str, dict[str, Any]]) -> tuple[np.ndarray, np.ndarray]:
    taiji_full = Image.open(tex_dir / "tex_vd_tai_chi_yinyang.png").convert("RGBA").resize((256, 256), Image.Resampling.LANCZOS)
    tj_arr = np.asarray(taiji_full, dtype=np.float32)
    yy, xx = np.mgrid[0:256, 0:256]
    cx, cy = 127.5, 127.5
    px, py = xx - cx, yy - cy
    rr = np.hypot(px, py) / 127.5
    rad_mask = np.where(rr >= 0.975, 0.0, np.clip((0.975 - rr) / 0.045, 0.0, 1.0))

    # Extract authentic white calligraphy Yang fish connected component + closed brush slits + filled Yin eye hole
    lum = (0.299 * tj_arr[:, :, 0] + 0.587 * tj_arr[:, :, 1] + 0.114 * tj_arr[:, :, 2]) / 255.0
    bright = (lum > 0.55) & ((tj_arr[:, :, 3] / 255.0) > 0.5) & (rr < 0.79)
    yang_raw = _bfs_mask(bright, 140, 85)
    closed_im = Image.fromarray((yang_raw.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7))
    yang_filled = ~_bfs_mask(~(yang_raw | (np.asarray(closed_im) > 127)), 0, 0)

    # Blend inner painted S-curve (r <= 0.68) with analytical rotated Taiji S-curve (~32 deg CCW axis) in outer ring
    ang_12 = np.degrees(np.arctan2(px, -py))
    d_yin_lobe = np.hypot(xx - 144.0, yy - 86.0)
    d_yang_lobe = np.hypot(xx - 118.0, yy - 159.0)
    in_left_sector = (ang_12 <= -47.5) & (ang_12 >= -175.0)
    ana_outer = (in_left_sector & (d_yin_lobe >= 47.0)) | (d_yang_lobe <= 48.0) | ((xx < 115) & (yy > 135) & in_left_sector)
    in_yin_tail = (yy < 82) & (xx > 57) & (~yang_filled) & (ang_12 > -47.5)
    ana_outer = ana_outer & (~in_yin_tail)
    is_inner_scurve = (rr <= 0.68) & (xx > 58) & (yy < 191) & ~((xx < 115) & (yy > 135))
    raw_yang = np.where(is_inner_scurve, yang_filled, yang_filled | ana_outer)

    # Enforce single connected component per fish so zero isolated islands can ever appear
    yang_cc = _bfs_mask(raw_yang, 150, 90)
    yin_cc = _bfs_mask(~yang_cc, 100, 180)
    raw_clean = ~yin_cc

    smooth_bot = np.asarray(Image.fromarray((raw_clean.astype(np.uint8) * 255), mode="L").filter(ImageFilter.GaussianBlur(radius=5.0)), dtype=np.float32) / 255.0
    smooth_top = np.asarray(Image.fromarray((raw_clean.astype(np.uint8) * 255), mode="L").filter(ImageFilter.GaussianBlur(radius=2.6)), dtype=np.float32) / 255.0
    w_bot = np.clip((yy - 182.0) / 12.0, 0.0, 1.0)
    w_rim_bot = np.clip((rr - 0.68) / 0.08, 0.0, 1.0) * np.clip((yy - 140.0) / 25.0, 0.0, 1.0)
    w_b = np.maximum(w_bot, w_rim_bot)
    w_t = np.clip((66.0 - xx) / 10.0, 0.0, 1.0) * np.clip((86.0 - yy) / 10.0, 0.0, 1.0)
    level_raw = (1.0 - w_b) * ((1.0 - w_t) * raw_clean.astype(np.float32) + w_t * smooth_top) + w_b * smooth_bot
    level = np.maximum(yang_filled.astype(np.float32) * 0.55, level_raw)
    sharp = (level >= 0.5).astype(np.uint8) * 255

    # Gaussian anti-aliased sigma = 1.2px partition of unity: m_yang in [0, 1], m_yin = 1.0 - m_yang
    m_yang = np.asarray(Image.fromarray(sharp, mode="L").filter(ImageFilter.GaussianBlur(radius=1.2)), dtype=np.float32) / 255.0
    m_yin = 1.0 - m_yang

    base = tj_arr.copy()
    base[:, :, 3] *= rad_mask
    half_yang = base.copy()
    half_yang[:, :, 3] *= m_yang
    half_yin = base.copy()
    half_yin[:, :, 3] *= m_yin

    # Subtle 1.5px warm jade-gold S-seam highlight along half_yin inner edge
    seam_band = np.asarray(Image.fromarray(sharp, mode="L").filter(ImageFilter.GaussianBlur(radius=1.5)), dtype=np.float32) / 255.0
    seam_glow = np.clip(seam_band * m_yin * 2.2, 0.0, 1.0) * np.clip((0.88 - rr) / 0.08, 0.0, 1.0) * 0.56
    seam_col = np.array([242.0, 226.0, 164.0], dtype=np.float32)
    half_yin[:, :, :3] = half_yin[:, :, :3] * (1.0 - seam_glow[:, :, None]) + seam_col[None, None, :] * seam_glow[:, :, None]
    half_yin[:, :, 3] = np.maximum(half_yin[:, :, 3], seam_glow * 205.0 * rad_mask)

    p_yang = tex_dir / "tex_vd_taiji_half_yang.png"
    p_yin = tex_dir / "tex_vd_taiji_half_yin.png"
    yang_u8 = np.clip(half_yang, 0, 255).astype(np.uint8)
    yin_u8 = np.clip(half_yin, 0, 255).astype(np.uint8)
    sz_yang = _save_rgba_png(p_yang, yang_u8)
    sz_yin = _save_rgba_png(p_yin, yin_u8)
    results["tex_vd_taiji_half_yang"] = {"bytes": sz_yang, "size": (256, 256), "borderMaxAlpha": _border_max_alpha(np.asarray(Image.open(p_yang)))}
    results["tex_vd_taiji_half_yin"] = {"bytes": sz_yin, "size": (256, 256), "borderMaxAlpha": _border_max_alpha(np.asarray(Image.open(p_yin)))}
    return yang_u8, yin_u8


def build_vo_dang_vfx_textures() -> dict[str, dict[str, Any]]:
    print("\n[STAGE 4B] Building 5 native Vo Dang VFX textures (strictly borderMaxAlpha == 0)...")
    tex_dir = VFX_DIR / "textures"
    results: dict[str, dict[str, Any]] = {}

    # 1. tex_vd_bagua_8trigram.png (512x512 RGBA from bagua.png, inset 28px so 0 trigram clipping & borderMaxAlpha == 0)
    bagua_src = Image.open(READY_LIB_DIR / "vfx_staged" / "bagua.png").convert("RGBA")
    inner_sz = 452
    pad = (512 - inner_sz) // 2
    bagua_up = bagua_src.resize((inner_sz, inner_sz), Image.Resampling.LANCZOS)
    canvas_512 = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    canvas_512.paste(bagua_up, (pad, pad))
    bg_arr = np.asarray(canvas_512, dtype=np.float32)
    yy, xx = np.mgrid[0:512, 0:512]
    rr = np.hypot((xx - 255.5) / 255.5, (yy - 255.5) / 255.5)
    outer_fade = np.clip((0.975 - rr) / 0.065, 0.0, 1.0)
    # Enhance crisp luminous Daoist jade-gold core readability on additive decal
    lum = np.max(bg_arr[:, :, :3], axis=-1) / 255.0
    alpha_bg = (bg_arr[:, :, 3] / 255.0) * outer_fade
    core = np.power(np.clip(lum, 0.0, 1.0), 0.75)
    bg_out = np.zeros((512, 512, 4), dtype=np.uint8)
    bg_out[:, :, 0] = np.clip((0.88 * core + 0.12) * 255.0 * np.where(alpha_bg > 0.002, 1.0, 0.0), 0, 255).astype(np.uint8)
    bg_out[:, :, 1] = np.clip((0.96 * core + 0.04) * 255.0 * np.where(alpha_bg > 0.002, 1.0, 0.0), 0, 255).astype(np.uint8)
    bg_out[:, :, 2] = np.clip((0.84 * core + 0.10) * 255.0 * np.where(alpha_bg > 0.002, 1.0, 0.0), 0, 255).astype(np.uint8)
    bg_out[:, :, 3] = np.clip(alpha_bg * 255.0, 0, 255).astype(np.uint8)
    p_bagua = tex_dir / "tex_vd_bagua_8trigram.png"
    sz_bagua = _save_rgba_png(p_bagua, bg_out)
    results["tex_vd_bagua_8trigram"] = {"bytes": sz_bagua, "size": (512, 512), "borderMaxAlpha": _border_max_alpha(np.asarray(Image.open(p_bagua)))}

    # 2 & 3. tex_vd_taiji_half_yang.png & tex_vd_taiji_half_yin.png (256x256 RGBA smooth S-curve Yin/Yang fish split)
    build_taiji_scurve_halves(tex_dir, results)
    yy2, xx2 = np.mgrid[0:256, 0:256]
    rr2 = np.hypot((xx2 - 127.5) / 127.5, (yy2 - 127.5) / 127.5)

    # 4. tex_vd_di_hoa_lotus.png (256x256 RGBA blooming lotus mandala built from authentic lotus_group_co.png petals & golden pod)
    lotus_atlas = Image.open(READY_LIB_DIR / "vfx_staged" / "lotus_group_co.png").convert("RGBA")
    petal_outer = lotus_atlas.crop((60, 158, 116, 255)).resize((58, 102), Image.Resampling.LANCZOS)
    petal_inner = lotus_atlas.crop((118, 160, 170, 255)).resize((46, 82), Image.Resampling.LANCZOS)
    pod_gold = lotus_atlas.crop((59, 1, 111, 55)).resize((62, 62), Image.Resampling.LANCZOS)

    lotus_canvas = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    # Soft warm golden-pink Qi halo behind petals
    halo_arr = np.zeros((256, 256, 4), dtype=np.uint8)
    glow = np.power(np.clip(1.0 - rr2 / 0.88, 0.0, 1.0), 2.1)
    halo_arr[:, :, 0] = (255 * glow).astype(np.uint8)
    halo_arr[:, :, 1] = (214 * glow).astype(np.uint8)
    halo_arr[:, :, 2] = (176 * glow).astype(np.uint8)
    halo_arr[:, :, 3] = (118 * glow).astype(np.uint8)
    lotus_canvas = Image.alpha_composite(lotus_canvas, Image.fromarray(halo_arr, mode="RGBA"))

    def _place_radial_petals(base_img: Image.Image, petal_img: Image.Image, count: int, offset_deg: float, radius_px: float) -> Image.Image:
        acc_img = base_img
        pw, ph = petal_img.size
        for idx_p in range(count):
            ang_deg = offset_deg + idx_p * (360.0 / count)
            # Place petal on a 256x256 scratch with base near center pointing outward (-Y at 0 deg)
            layer = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
            px = 128 - pw // 2
            py = int(round(128 - radius_px - ph * 0.55))
            layer.paste(petal_img, (px, py), petal_img)
            rot_layer = layer.rotate(-ang_deg, resample=Image.Resampling.BICUBIC, center=(128, 128))
            acc_img = Image.alpha_composite(acc_img, rot_layer)
        return acc_img

    lotus_canvas = _place_radial_petals(lotus_canvas, petal_outer, 8, 0.0, 44.0)
    lotus_canvas = _place_radial_petals(lotus_canvas, petal_inner, 8, 22.5, 30.0)

    # Mask golden seed heart into a clean soft circle at center (128, 128)
    pod_arr = np.asarray(pod_gold, dtype=np.float32)
    py_g, px_g = np.mgrid[0:62, 0:62]
    pr_g = np.hypot((px_g - 30.5) / 30.5, (py_g - 30.5) / 30.5)
    pod_arr[:, :, 3] *= np.clip((0.95 - pr_g) / 0.22, 0.0, 1.0)
    pod_layer = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    pod_img = Image.fromarray(np.clip(pod_arr, 0, 255).astype(np.uint8), mode="RGBA")
    pod_layer.paste(pod_img, (128 - 31, 128 - 31), pod_img)
    lotus_canvas = Image.alpha_composite(lotus_canvas, pod_layer)

    lt_arr = np.asarray(lotus_canvas, dtype=np.float32)
    lt_radial = np.clip((0.95 - rr2) / 0.12, 0.0, 1.0)
    lt_arr[:, :, 3] *= lt_radial
    p_lotus = tex_dir / "tex_vd_di_hoa_lotus.png"
    sz_lotus = _save_rgba_png(p_lotus, np.clip(lt_arr, 0, 255).astype(np.uint8))
    results["tex_vd_di_hoa_lotus"] = {"bytes": sz_lotus, "size": (256, 256), "borderMaxAlpha": _border_max_alpha(np.asarray(Image.open(p_lotus)))}

    # 5. tex_vd_flying_sword_d.png (256x256 RGBA from ET_wp2001_A_D_alpha.png with borderMaxAlpha == 0)
    fsw_src = Image.open(READY_LIB_DIR / "vfx_staged" / "ET_wp2001_A_D_alpha.png").convert("RGBA").resize((256, 256), Image.Resampling.LANCZOS)
    fsw_arr = np.asarray(fsw_src, dtype=np.float32)
    # Feather 2px perimeter so 1px border has strictly 0 alpha while preserving full UV coverage inside [3..253]
    edge_dist = np.minimum(np.minimum(xx2, 255 - xx2), np.minimum(yy2, 255 - yy2)).astype(np.float32)
    edge_mask = np.clip(edge_dist / 2.0, 0.0, 1.0)
    fsw_arr[:, :, 3] *= edge_mask
    p_fsw = tex_dir / "tex_vd_flying_sword_d.png"
    sz_fsw = _save_rgba_png(p_fsw, np.clip(fsw_arr, 0, 255).astype(np.uint8))
    results["tex_vd_flying_sword_d"] = {"bytes": sz_fsw, "size": (256, 256), "borderMaxAlpha": _border_max_alpha(np.asarray(Image.open(p_fsw)))}

    for tid, info in results.items():
        print(f"  [OK] {tid:26s}: {info['size'][0]}x{info['size'][1]} RGBA, {info['bytes'] / 1024.0:5.1f} KB, borderMaxAlpha={info['borderMaxAlpha']}")
    return results


def build_palm_shock_cone_glb() -> dict[str, Any]:
    print("\n[STAGE 4A-HL] Building public/assets/ws3d/vfx/meshes/palm_shock_cone.glb...")
    src_gltf, src_bin = load_glb_parts(READY_LIB_DIR / "halac_vfx" / "effect_obj_01.glb")
    prim = src_gltf["meshes"][0]["primitives"][0]
    pos = read_glb_accessor(src_gltf, src_bin, prim["attributes"]["POSITION"]).astype(np.float64)
    nrm = read_glb_accessor(src_gltf, src_bin, prim["attributes"]["NORMAL"]).astype(np.float64)
    uv = read_glb_accessor(src_gltf, src_bin, prim["attributes"]["TEXCOORD_0"]).astype(np.float64)
    tris = read_glb_accessor(src_gltf, src_bin, prim["indices"]).reshape((-1, 3)).astype(np.uint16)

    # Rotate +90 deg around X: (x, y, z) -> (x, -z, y) so smooth dome cap at y=+1.163 maps to +Z (+0.59m)
    # and trailing wake at y=-0.017 maps to -Z (-0.59m), preserving right-handed det=+1 winding.
    rot_pos = np.stack([pos[:, 0], -pos[:, 2], pos[:, 1]], axis=-1).astype(np.float64)
    rot_nrm = np.stack([nrm[:, 0], -nrm[:, 2], nrm[:, 1]], axis=-1).astype(np.float64)
    nrm_len = np.linalg.norm(rot_nrm, axis=1, keepdims=True)
    rot_nrm = np.where(nrm_len > 1e-8, rot_nrm / nrm_len, np.array([[0.0, 0.0, 1.0]]))

    x_mid = 0.5 * float(rot_pos[:, 0].min() + rot_pos[:, 0].max())
    y_mid = 0.5 * float(rot_pos[:, 1].min() + rot_pos[:, 1].max())
    z_mid = 0.5 * float(rot_pos[:, 2].min() + rot_pos[:, 2].max())
    norm_pos = np.empty_like(rot_pos, dtype=np.float32)
    norm_pos[:, 0] = (rot_pos[:, 0] - x_mid).astype(np.float32)
    norm_pos[:, 1] = (rot_pos[:, 1] - y_mid).astype(np.float32)
    norm_pos[:, 2] = (rot_pos[:, 2] - z_mid).astype(np.float32)
    norm_nrm = rot_nrm.astype(np.float32)

    # Flip V (1 - v) for Three.js TextureLoader (flipY=true) and inset inside [2/256, 254/256]
    uv_flipped = np.stack([uv[:, 0], 1.0 - uv[:, 1]], axis=-1)
    norm_uv = np.clip(uv_flipped, 2.0 / 256.0, 254.0 / 256.0).astype(np.float32)

    bin_buf = bytearray()
    bvs: list[dict[str, Any]] = []

    def _add_bv(payload: bytes, target: int) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        off = len(bin_buf)
        bin_buf.extend(payload)
        bvs.append({"buffer": 0, "byteOffset": off, "byteLength": len(payload), "target": target})
        return len(bvs) - 1

    bv_pos = _add_bv(norm_pos.tobytes(), 34962)
    bv_nrm = _add_bv(norm_nrm.tobytes(), 34962)
    bv_uv = _add_bv(norm_uv.tobytes(), 34962)
    bv_idx = _add_bv(tris.tobytes(), 34963)

    bmin = [round(float(x), 4) for x in norm_pos.min(axis=0)]
    bmax = [round(float(x), 4) for x in norm_pos.max(axis=0)]
    gltf = {
        "asset": {"version": "2.0", "generator": "pack_vo_dang_all_3_kits_assets.py"},
        "scene": 0,
        "scenes": [{"name": "Scene", "nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "palm_shock_cone"}],
        "meshes": [
            {
                "name": "palm_shock_cone",
                "primitives": [
                    {
                        "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                        "indices": 3,
                        "material": 0,
                    }
                ],
            }
        ],
        "materials": [{"doubleSided": True, "name": "palm_shock_cone_mat"}],
        "accessors": [
            {
                "bufferView": bv_pos,
                "componentType": 5126,
                "count": int(len(norm_pos)),
                "type": "VEC3",
                "min": [float(x) for x in norm_pos.min(axis=0)],
                "max": [float(x) for x in norm_pos.max(axis=0)],
            },
            {"bufferView": bv_nrm, "componentType": 5126, "count": int(len(norm_nrm)), "type": "VEC3"},
            {"bufferView": bv_uv, "componentType": 5126, "count": int(len(norm_uv)), "type": "VEC2"},
            {"bufferView": bv_idx, "componentType": 5123, "count": int(tris.size), "type": "SCALAR"},
        ],
        "bufferViews": bvs,
        "buffers": [{"byteLength": len(bin_buf)}],
    }

    total_bytes = write_glb_parts(PALM_SHOCK_CONE_OUT_PATH, gltf, bin_buf)
    tri_cnt = int(len(tris))
    if total_bytes > MAX_PALM_SHOCK_CONE_BYTES or tri_cnt > MAX_PALM_SHOCK_CONE_TRIS:
        raise RuntimeError(f"palm_shock_cone.glb out of spec: {total_bytes}B, {tri_cnt} tris")
    print(
        f"  [OK] {PALM_SHOCK_CONE_OUT_PATH}: {total_bytes / 1024.0:.1f} KB, "
        f"{len(norm_pos)}v, {tri_cnt}t, bounds={bmin}..{bmax}"
    )
    return {
        "bytes": total_bytes,
        "verts": int(len(norm_pos)),
        "tris": tri_cnt,
        "boundsMin": bmin,
        "boundsMax": bmax,
    }


def build_halac_vfx_textures() -> dict[str, dict[str, Any]]:
    print("\n[STAGE 4B-ORIG6A] Building 3 authentic Co Long ORIG-6A Di Hoa VFX textures (strictly borderMaxAlpha == 0)...")
    tex_dir = VFX_DIR / "textures"
    orig6a_dir = READY_LIB_DIR / "vfx_orig6a"
    results: dict[str, dict[str, Any]] = {}

    # Remove retired floating cartoon Dragon & yellow Bagua billboard textures (replaced by pure HL-Q5 golden dust + ORIG-6A).
    for retired in ("tex_vd_du_long_dragon.png", "tex_vd_halac_bagua.png"):
        rp = tex_dir / retired
        if rp.exists():
            rp.unlink()

    yy, xx = np.mgrid[0:256, 0:256]
    rr = np.hypot((xx - 127.5) / 127.5, (yy - 127.5) / 127.5)
    edge_dist = np.minimum(np.minimum(xx, 255 - xx), np.minimum(yy, 255 - yy)).astype(np.float32)

    # 1. tex_vd_di_hoa_vortex.png (256x256 RGBA from Co Long wind_03.png ALPHA channel: concentric slate-ink & warm-gold spiral)
    src_v_raw = Image.open(orig6a_dir / "wind_03.png").convert("RGBA")
    outer_v = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    outer_v.paste(src_v_raw.resize((246, 246), Image.Resampling.LANCZOS), (5, 5))
    inner_v = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    inner_rot = src_v_raw.rotate(62.0, resample=Image.Resampling.BICUBIC).resize((164, 164), Image.Resampling.LANCZOS)
    inner_v.paste(inner_rot, (46, 46))
    a_outer = np.asarray(outer_v, dtype=np.float32)[:, :, 3] / 255.0
    a_inner = np.asarray(inner_v, dtype=np.float32)[:, :, 3] / 255.0
    # Concentric dark ink-slate ripple rings around the Hero matching ORIG-6A f08..f15
    ang_v = np.arctan2(yy - 127.5, xx - 127.5)
    spiral_ripples = np.power(0.5 + 0.5 * np.sin(rr * 24.0 - ang_v * 2.0), 1.8)
    slate_band = np.clip((rr - 0.16) / 0.18, 0.0, 1.0) * np.clip((0.96 - rr) / 0.18, 0.0, 1.0) * spiral_ripples * 0.56
    gold_arms = np.clip(np.maximum(a_outer * 1.15, a_inner * 1.25), 0.0, 1.0)
    radial_v = np.clip((0.97 - rr) / 0.10, 0.0, 1.0) * np.clip((edge_dist - 1.5) / 5.0, 0.0, 1.0)
    alpha_v = np.clip(np.maximum(slate_band, np.power(gold_arms, 0.72) * 0.98), 0.0, 1.0) * radial_v
    gold_mix = np.clip(np.power(gold_arms, 0.65) * 1.15, 0.0, 1.0)
    # Cool slate-ink outer ripples (#505d6e) -> luminous warm cream-gold spiral crests (#ffe599)
    r_v = 78.0 * (1.0 - gold_mix) + 255.0 * gold_mix
    g_v = 90.0 * (1.0 - gold_mix) + 226.0 * gold_mix
    b_v = 108.0 * (1.0 - gold_mix) + 144.0 * gold_mix
    vis_v = alpha_v > (0.5 / 255.0)
    rgba_v = np.zeros((256, 256, 4), dtype=np.uint8)
    rgba_v[:, :, 0] = np.where(vis_v, np.clip(r_v, 0, 255), 0).astype(np.uint8)
    rgba_v[:, :, 1] = np.where(vis_v, np.clip(g_v, 0, 255), 0).astype(np.uint8)
    rgba_v[:, :, 2] = np.where(vis_v, np.clip(b_v, 0, 255), 0).astype(np.uint8)
    rgba_v[:, :, 3] = np.clip(alpha_v * 255.0, 0, 255).astype(np.uint8)
    p_vortex = tex_dir / "tex_vd_di_hoa_vortex.png"
    sz_vortex = _save_rgba_png(p_vortex, rgba_v)
    results["tex_vd_di_hoa_vortex"] = {
        "bytes": sz_vortex,
        "size": (256, 256),
        "borderMaxAlpha": _border_max_alpha(np.asarray(Image.open(p_vortex))),
    }

    # 2. tex_vd_di_hoa_rays.png (256x256 RGBA vertical golden sunburst shafts oriented for vortex_pillar & cyclone_cone_shell)
    #    With Three.js flipY=true, PNG row 0 = v=1.0 (mesh y=0 ground base) and row 255 = v=0.0 (mesh y=max sky tips).
    src_fw = np.asarray(Image.open(tex_dir / "tex_vd_fluid_wave_lines.png").convert("RGBA"), dtype=np.float32)
    fw_flipped = src_fw[::-1, :, :]  # Now dense roots sit near row 0 (y=0 base), sharp tips point toward row 255 (sky)!
    fw_a = fw_flipped[:, :, 3] / 255.0
    # Boost fine vertical needle rays matching ORIG-6A f23..f31 tall luminous shafts
    y_norm = yy.astype(np.float32) / 255.0  # 0 at ground base -> 1 at sky top
    x_norm = xx.astype(np.float32) / 255.0
    needle = (
        np.power(np.maximum(0.0, np.sin(x_norm * np.pi * 18.0 + 0.4)), 6.0) * np.clip(1.0 - y_norm / 0.92, 0.0, 1.0)
        + np.power(np.maximum(0.0, np.sin(x_norm * np.pi * 30.0 + 1.9)), 8.0) * np.clip(1.0 - y_norm / 0.78, 0.0, 1.0) * 0.85
    )
    ray_mask = np.clip(np.maximum(fw_a * 1.15, needle * 0.92), 0.0, 1.0)
    # Smooth fade at very bottom (2px) and top sky tip (row 235..255) + 1px transparent border for borderMaxAlpha == 0
    v_env = np.clip((y_norm - 0.012) / 0.06, 0.0, 1.0) * np.clip((0.97 - y_norm) / 0.28, 0.0, 1.0)
    h_env = np.clip((np.minimum(xx, 255 - xx).astype(np.float32) - 1.0) / 3.0, 0.0, 1.0)
    alpha_r = np.clip(ray_mask * v_env * h_env, 0.0, 1.0)
    core_r = np.clip(np.power(ray_mask, 0.75) * (1.0 - 0.35 * y_norm), 0.0, 1.0)
    vis_r = alpha_r > (0.5 / 255.0)
    rgba_r = np.zeros((256, 256, 4), dtype=np.uint8)
    rgba_r[:, :, 0] = np.where(vis_r, np.clip(242.0 + 13.0 * core_r, 0, 255), 0).astype(np.uint8)
    rgba_r[:, :, 1] = np.where(vis_r, np.clip(192.0 + 54.0 * core_r, 0, 255), 0).astype(np.uint8)
    rgba_r[:, :, 2] = np.where(vis_r, np.clip(92.0 + 110.0 * core_r, 0, 255), 0).astype(np.uint8)
    rgba_r[:, :, 3] = np.clip(alpha_r * 255.0, 0, 255).astype(np.uint8)
    p_rays = tex_dir / "tex_vd_di_hoa_rays.png"
    sz_rays = _save_rgba_png(p_rays, rgba_r)
    results["tex_vd_di_hoa_rays"] = {
        "bytes": sz_rays,
        "size": (256, 256),
        "borderMaxAlpha": _border_max_alpha(np.asarray(Image.open(p_rays))),
    }

    # 3. tex_vd_di_hoa_cloud.png (256x256 RGBA dense cel-anime warm cream-gold billowing cloud from Co Long burst_smoke.png)
    src_bs = Image.open(orig6a_dir / "burst_smoke.png").convert("RGBA")
    # Crop cell (row=2, col=1) from 4x4 1024x1024 sheet (billowing cel-shaded ring cloud) + fill warm golden core
    cell = src_bs.crop((256, 512, 512, 768)).resize((236, 236), Image.Resampling.LANCZOS)
    canvas_c = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    canvas_c.paste(cell, (10, 10))
    c_arr = np.asarray(canvas_c, dtype=np.float32)
    c_a_raw = c_arr[:, :, 3] / 255.0
    c_lum = np.mean(c_arr[:, :, :3], axis=-1) / 255.0
    # Dense warm cream-gold billowing center matching ORIG-6A f23..f31 & HL-Q5 f32 smoke cloud
    core_puff = np.clip((0.72 - rr) / 0.42, 0.0, 1.0)
    cloud_a = np.clip(np.maximum(np.power(c_a_raw, 0.65) * 1.15, core_puff * 0.92), 0.0, 1.0)
    cloud_a *= np.clip((0.96 - rr) / 0.14, 0.0, 1.0) * np.clip((edge_dist - 1.5) / 5.0, 0.0, 1.0)
    shade = np.clip(0.55 + 0.45 * c_lum + 0.25 * core_puff, 0.0, 1.0)
    vis_c = cloud_a > (0.5 / 255.0)
    rgba_c = np.zeros((256, 256, 4), dtype=np.uint8)
    rgba_c[:, :, 0] = np.where(vis_c, np.clip(226.0 + 29.0 * shade, 0, 255), 0).astype(np.uint8)
    rgba_c[:, :, 1] = np.where(vis_c, np.clip(182.0 + 54.0 * shade, 0, 255), 0).astype(np.uint8)
    rgba_c[:, :, 2] = np.where(vis_c, np.clip(96.0 + 76.0 * shade, 0, 255), 0).astype(np.uint8)
    rgba_c[:, :, 3] = np.clip(cloud_a * 255.0, 0, 255).astype(np.uint8)
    p_cloud = tex_dir / "tex_vd_di_hoa_cloud.png"
    sz_cloud = _save_rgba_png(p_cloud, rgba_c)
    results["tex_vd_di_hoa_cloud"] = {
        "bytes": sz_cloud,
        "size": (256, 256),
        "borderMaxAlpha": _border_max_alpha(np.asarray(Image.open(p_cloud))),
    }

    for tid, info in results.items():
        print(f"  [OK] {tid:26s}: {info['size'][0]}x{info['size'][1]} RGBA, {info['bytes'] / 1024.0:5.1f} KB, borderMaxAlpha={info['borderMaxAlpha']}")
    return results


def _read_existing_glb_mesh_info(glb_path: Path) -> dict[str, Any]:
    gltf, bbuf = load_glb_parts(glb_path)
    prim = gltf["meshes"][0]["primitives"][0]
    pos = read_glb_accessor(gltf, bbuf, prim["attributes"]["POSITION"])
    idx = read_glb_accessor(gltf, bbuf, prim["indices"])
    return {
        "bytes": glb_path.stat().st_size,
        "verts": int(len(pos)),
        "tris": int(idx.size // 3),
        "boundsMin": [round(float(x), 4) for x in pos.min(axis=0)],
        "boundsMax": [round(float(x), 4) for x in pos.max(axis=0)],
    }


def update_vfx_manifests(
    fsw_info: dict[str, Any] | None = None,
    psc_info: dict[str, Any] | None = None,
) -> dict[str, Any]:
    print("\n[STAGE 4C] Updating public/assets/ws3d/vfx/manifest.json & vfx_slot_registry.json...")
    manifest = json.loads(VFX_MANIFEST_PATH.read_text(encoding="utf-8"))
    registry = json.loads(VFX_REGISTRY_PATH.read_text(encoding="utf-8"))

    if fsw_info is None:
        fsw_info = _read_existing_glb_mesh_info(FLYING_SWORD_OUT_PATH)
    if psc_info is None:
        psc_info = _read_existing_glb_mesh_info(PALM_SHOCK_CONE_OUT_PATH)

    new_meshes_manifest = [
        {
            "id": "flying_sword_dao",
            "file": "meshes/flying_sword_dao.glb",
            "verts": fsw_info["verts"],
            "tris": fsw_info["tris"],
            "boundsMin": fsw_info["boundsMin"],
            "boundsMax": fsw_info["boundsMax"],
            "role": "Authentic Co Long ET_wp2001a 3D Daoist flying sword mesh (hilt -Z, tip +Z, L=1.20m)",
        },
        {
            "id": "palm_shock_cone",
            "file": "meshes/palm_shock_cone.glb",
            "verts": psc_info["verts"],
            "tris": psc_info["tris"],
            "boundsMin": psc_info["boundsMin"],
            "boundsMax": psc_info["boundsMax"],
            "role": "Authentic Ha Lac effect_obj_01 parabolic palm-shock cone shell (+Z forward cap +0.59m, -Z trailing wake -0.59m, L=1.18m)",
        },
    ]
    new_mesh_ids = {m["id"] for m in new_meshes_manifest}
    meshes_list = [m for m in manifest["meshes"] if m["id"] not in new_mesh_ids]
    meshes_list.extend(new_meshes_manifest)
    manifest["meshes"] = meshes_list

    new_textures_manifest = [
        {
            "id": "tex_vd_bagua_8trigram",
            "file": "textures/tex_vd_bagua_8trigram.png",
            "category": "element_earth",
            "element": "earth",
            "width": 512,
            "height": 512,
            "rows": 1,
            "cols": 1,
            "frameCount": 1,
            "blendMode": "additive",
            "hdrBoost": 1.85,
            "role": "Crisp 512x512 Co Long 8-trigram Bagua array ground seal (border alpha=0)",
        },
        {
            "id": "tex_vd_taiji_half_yin",
            "file": "textures/tex_vd_taiji_half_yin.png",
            "category": "element_earth",
            "element": "earth",
            "width": 256,
            "height": 256,
            "rows": 1,
            "cols": 1,
            "frameCount": 1,
            "blendMode": "alpha",
            "hdrBoost": 1.4,
            "role": "Dark ink Yin fish (Am Ngu) + white Yang eye + right jade-brush arc sliced along smooth Taiji S-curve with subtle 1.5px jade-gold seam (border alpha=0)",
        },
        {
            "id": "tex_vd_taiji_half_yang",
            "file": "textures/tex_vd_taiji_half_yang.png",
            "category": "element_earth",
            "element": "earth",
            "width": 256,
            "height": 256,
            "rows": 1,
            "cols": 1,
            "frameCount": 1,
            "blendMode": "alpha",
            "hdrBoost": 1.4,
            "role": "White calligraphy Yang fish (Duong Ngu) + dark Yin eye + left jade-brush arc sliced along smooth Taiji S-curve (border alpha=0)",
        },
        {
            "id": "tex_vd_di_hoa_lotus",
            "file": "textures/tex_vd_di_hoa_lotus.png",
            "category": "element_earth",
            "element": "earth",
            "width": 256,
            "height": 256,
            "rows": 1,
            "cols": 1,
            "frameCount": 1,
            "blendMode": "alpha",
            "hdrBoost": 1.55,
            "role": "Blooming Di Hoa Tiep Ngoc pink-gold lotus seal from Co Long lotus_group_co (border alpha=0)",
        },
        {
            "id": "tex_vd_flying_sword_d",
            "file": "textures/tex_vd_flying_sword_d.png",
            "category": "element_earth",
            "element": "earth",
            "width": 256,
            "height": 256,
            "rows": 1,
            "cols": 1,
            "frameCount": 1,
            "blendMode": "alpha",
            "hdrBoost": 1.6,
            "role": "Authentic Co Long ET_wp2001_A_D_alpha diffuse UV texture for flying_sword_dao 3D mesh (border alpha=0)",
        },
        {
            "id": "tex_vd_di_hoa_vortex",
            "file": "textures/tex_vd_di_hoa_vortex.png",
            "category": "element_earth",
            "element": "earth",
            "width": 256,
            "height": 256,
            "rows": 1,
            "cols": 1,
            "frameCount": 1,
            "blendMode": "alpha",
            "hdrBoost": 1.45,
            "role": "Authentic Co Long wind_03 concentric ink-slate and golden swirl vortex for ORIG-6A Di Hoa Tiep Ngoc (border alpha=0)",
        },
        {
            "id": "tex_vd_di_hoa_rays",
            "file": "textures/tex_vd_di_hoa_rays.png",
            "category": "element_earth",
            "element": "earth",
            "width": 256,
            "height": 256,
            "rows": 1,
            "cols": 1,
            "frameCount": 1,
            "blendMode": "alpha",
            "hdrBoost": 1.65,
            "role": "Vertical radiant golden sunburst shafts oriented for vortex_pillar & cyclone_cone_shell in ORIG-6A Di Hoa burst (border alpha=0)",
        },
        {
            "id": "tex_vd_di_hoa_cloud",
            "file": "textures/tex_vd_di_hoa_cloud.png",
            "category": "element_earth",
            "element": "earth",
            "width": 256,
            "height": 256,
            "rows": 1,
            "cols": 1,
            "frameCount": 1,
            "blendMode": "alpha",
            "hdrBoost": 1.35,
            "role": "Authentic Co Long burst_smoke cel-shaded warm cream-gold billowing cloud for ORIG-6A & HL-Q5 burst (border alpha=0)",
        },
    ]
    retired_tex_ids = {"tex_vd_du_long_dragon", "tex_vd_halac_bagua"}
    new_ids = {t["id"] for t in new_textures_manifest} | retired_tex_ids
    tex_list = [t for t in manifest["textures"] if t["id"] not in new_ids]
    tex_list.extend(new_textures_manifest)
    manifest["textures"] = tex_list

    total_bytes = sum((VFX_DIR / m["file"]).stat().st_size for m in manifest["meshes"]) + sum(
        (VFX_DIR / t["file"]).stat().st_size for t in manifest["textures"]
    )
    if total_bytes >= MAX_VFX_PACK_BYTES:
        raise RuntimeError(f"VFX pack totalBytes {total_bytes} >= {MAX_VFX_PACK_BYTES}")

    manifest["meshCount"] = len(manifest["meshes"])
    manifest["textureCount"] = len(manifest["textures"])
    manifest["totalBytes"] = total_bytes
    VFX_MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    registry["meshes"]["flying_sword_dao"] = {
        "file": "meshes/flying_sword_dao.glb",
        "tris": fsw_info["tris"],
        "verts": fsw_info["verts"],
        "provenance": "native_colong",
        "sourceAsset": "ET_wp2001a",
        "replaceStatus": "native_colong",
    }
    registry["meshes"]["palm_shock_cone"] = {
        "file": "meshes/palm_shock_cone.glb",
        "tris": psc_info["tris"],
        "verts": psc_info["verts"],
        "provenance": "native_halac",
        "sourceAsset": "effect_obj_01",
        "replaceStatus": "native_halac",
    }
    for rid in retired_tex_ids:
        registry["textures"].pop(rid, None)
    source_map = {
        "tex_vd_bagua_8trigram": ("native_colong", "bagua"),
        "tex_vd_taiji_half_yin": ("native_colong", "Tai_Chi"),
        "tex_vd_taiji_half_yang": ("native_colong", "Tai_Chi"),
        "tex_vd_di_hoa_lotus": ("native_colong", "lotus_group_co"),
        "tex_vd_flying_sword_d": ("native_colong", "ET_wp2001_A_D_alpha"),
        "tex_vd_di_hoa_vortex": ("native_colong", "wind_03"),
        "tex_vd_di_hoa_rays": ("native_colong", "fluid_wave_lines_rays"),
        "tex_vd_di_hoa_cloud": ("native_colong", "burst_smoke"),
    }
    for t in new_textures_manifest:
        prov, src_asset = source_map[t["id"]]
        registry["textures"][t["id"]] = {
            "file": t["file"],
            "category": t["category"],
            "element": t["element"],
            "width": t["width"],
            "height": t["height"],
            "rows": t["rows"],
            "cols": t["cols"],
            "blendMode": t["blendMode"],
            "provenance": prov,
            "sourceAsset": src_asset,
            "replaceStatus": prov,
        }
    registry["meshCount"] = len(manifest["meshes"])
    registry["textureCount"] = len(manifest["textures"])
    registry["totalBytes"] = total_bytes
    VFX_REGISTRY_PATH.write_text(json.dumps(registry, indent=2) + "\n", encoding="utf-8")
    print(
        f"  [OK] VFX pack: meshCount={manifest['meshCount']}, textureCount={manifest['textureCount']}, "
        f"totalBytes={total_bytes} ({total_bytes / (1024 * 1024):.2f} MB < 7.50 MB)"
    )
    return {"meshCount": manifest["meshCount"], "textureCount": manifest["textureCount"], "totalBytes": total_bytes}


# ============================================================================
# STAGE 5: THREE.JS + PLAYWRIGHT RIG & VFX VISUAL PROOFS
# ============================================================================

PROOF_HTML = """<!doctype html>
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

const W = 360, H = 290;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const loader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
const loadGlb = (url) => new Promise((res, rej) => loader.load(url, res, undefined, rej));
const loadTex = (url) => new Promise((res, rej) => texLoader.load(url, res, undefined, rej));

const [baGltf, ddGltf, wp2005Gltf, kiemGltf, quyenGltf, flySwordGltf, flySwordTex] = await Promise.all([
  loadGlb('/public/assets/ws3d/actors/vo_mon_nam_ba026.glb'),
  loadGlb('/public/assets/ws3d/actors/vo_mon_nu_dd001.glb'),
  loadGlb('/public/assets/ws3d/weapons/wp2005a_sword.glb'),
  loadGlb('/public/assets/ws3d/actors/anims/hero_anim_vo_dang_kiem.glb'),
  loadGlb('/public/assets/ws3d/actors/anims/hero_anim_vo_dang_quyen.glb'),
  loadGlb('/public/assets/ws3d/vfx/meshes/flying_sword_dao.glb'),
  loadTex('/public/assets/ws3d/vfx/textures/tex_vd_flying_sword_d.png'),
]);
flySwordTex.colorSpace = THREE.SRGBColorSpace;

const clipMap = new Map();
for (const c of kiemGltf.animations) clipMap.set(c.name, c);
for (const c of quyenGltf.animations) clipMap.set(c.name, c);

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

window.__RENDER_RIG__ = (actorCode, clipName, timeSec, attachSword, camPos, camTarget) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x121926);
  scene.add(new THREE.HemisphereLight(0xdceaff, 0x263244, 1.45));
  const dir = new THREE.DirectionalLight(0xfff4dc, 2.25);
  dir.position.set(2.8, 4.6, 3.4);
  scene.add(dir);
  const rim = new THREE.DirectionalLight(0x7ec4ff, 1.15);
  rim.position.set(-2.8, 2.8, -2.6);
  scene.add(rim);

  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.2, 0.04, 48),
    new THREE.MeshStandardMaterial({ color: 0x1c2536, roughness: 0.88 })
  );
  floor.position.set(0, -0.02, 0);
  scene.add(floor);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.50, 0.54, 48),
    new THREE.MeshBasicMaterial({ color: 0x52e0c4, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.y = 0.004;
  scene.add(ring);

  const fwdTick = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.01, 0.45),
    new THREE.MeshBasicMaterial({ color: 0xf5ca5c })
  );
  fwdTick.position.set(0, 0.006, 0.76);
  scene.add(fwdTick);

  const srcGltf = actorCode === 'dd001' ? ddGltf : baGltf;
  const actor = SkeletonUtils.clone(srcGltf.scene);
  hideDefaultWeapon(actor);
  if (attachSword) {
    let handR = null;
    actor.traverse((n) => { if (n.name === 'ha_Hand_R') handR = n; });
    if (handR) {
      const sword = SkeletonUtils.clone(wp2005Gltf.scene);
      handR.add(sword);
    }
  }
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

window.__RENDER_MESH_PREVIEW__ = (mode) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f1622);
  scene.add(new THREE.HemisphereLight(0xe6f2ff, 0x223042, 1.7));
  const dir = new THREE.DirectionalLight(0xfff5e0, 2.5);
  dir.position.set(2.2, 3.5, 2.6);
  scene.add(dir);

  if (mode === 'wp2005a') {
    const wp = SkeletonUtils.clone(wp2005Gltf.scene);
    wp.rotation.z = Math.PI * 0.35;
    wp.position.set(0.15, 0.32, 0);
    scene.add(wp);
  } else {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ map: flySwordTex, transparent: true, side: THREE.DoubleSide });
    for (let i = -1; i <= 1; i++) {
      const sw = SkeletonUtils.clone(flySwordGltf.scene);
      sw.traverse((n) => { if (n.isMesh) n.material = mat; });
      sw.position.set(i * 0.32, Math.abs(i) * -0.06, 0);
      sw.rotation.y = i * 0.18;
      if (mode === 'flying_plunge') sw.rotation.x = Math.PI * 0.38;
      group.add(sw);
    }
    scene.add(group);
  }
  const cam = new THREE.PerspectiveCamera(38, W / H, 0.05, 30);
  cam.position.set(mode === 'wp2005a' ? 0.0 : 0.85, 0.72, 1.65);
  cam.lookAt(0, 0.0, 0);
  renderer.render(scene, cam);
  return renderer.domElement.toDataURL('image/png');
};

window.__READY__ = true;
</script>
</body>
</html>
"""


def _load_font(sz: int) -> Any:
    for fp in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ):
        if Path(fp).is_file():
            return ImageFont.truetype(fp, size=sz)
    return ImageFont.load_default()


def render_proof_sheets(rig_proof_out: Path, vfx_proof_out: Path) -> None:
    print("\n[STAGE 5] Rendering Three.js + Playwright rig & VFX proof sheets...")
    html_path = READY_LIB_DIR / "_vd_3kits_proof.html"
    html_path.write_text(PROOF_HTML, encoding="utf-8")

    class _QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, directory=str(REPO_ROOT), **kwargs)

        def do_GET(self) -> None:
            if self.path.split("?")[0] == "/__vd_3kits__.html":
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
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

    cam_fr = [-1.75, 1.48, 2.35]
    cam_fl = [1.75, 1.48, 2.35]
    cam_hi = [-1.95, 1.65, 2.55]
    tgt_mid = [0.0, 0.94, 0.18]
    tgt_hi = [0.0, 1.12, 0.15]

    rig_specs = [
        # Row 1: Sword Lac Anh (f07 raise & f21 slash) on ba026 & dd001 with wp2005a_sword.glb
        ("ba026", "attack_vd_lac_anh_022", 7.0 / 24.0, True, cam_fl, tgt_hi, "1. ba026 | lac_anh_022 f07 (Raise Sword)"),
        ("ba026", "attack_vd_lac_anh_022", 21.0 / 24.0, True, cam_fr, tgt_mid, "2. ba026 | lac_anh_022 f21 (Slash Peak)"),
        ("dd001", "attack_vd_lac_anh_022", 7.0 / 24.0, True, cam_fl, tgt_hi, "3. dd001 | lac_anh_022 f07 (Raise Sword)"),
        ("dd001", "attack_vd_lac_anh_022", 21.0 / 24.0, True, cam_fr, tgt_mid, "4. dd001 | lac_anh_022 f21 (Slash Peak)"),
        # Row 2: Vo Dang Quyen full-duration counters & skills on ba026
        ("ba026", "parry_vd_quyen_block", 8.0 / 24.0, False, cam_fr, tgt_mid, "5. ba026 | parry_vd_quyen_block f08/28"),
        ("ba026", "attack_vd_du_long_counter", 43.0 / 24.0, False, cam_fl, tgt_mid, "6. ba026 | du_long_counter f43/70 (Peak)"),
        ("ba026", "attack_vd_du_than_counter", 61.0 / 24.0, False, cam_fr, tgt_mid, "7. ba026 | du_than_counter f61/75 (Peak)"),
        ("ba026", "skill_vd_di_hoa_taunt", 33.0 / 24.0, False, cam_fl, tgt_mid, "8. ba026 | di_hoa_taunt f33/54 (Burst)"),
        # Row 3: Da Ty barrage + dd001 Quyen parity + Kiem Chi idle & Chi #1
        ("ba026", "skill_vd_da_ty_station", 4.0 / 24.0, False, cam_fl, tgt_mid, "9. ba026 | da_ty_station f04/36 (Flurry)"),
        ("dd001", "attack_vd_du_long_counter", 43.0 / 24.0, False, cam_fl, tgt_mid, "10. dd001 | du_long_counter f43/70"),
        ("ba026", "combat_idle_kiem_chi", 0.0, False, cam_fr, tgt_mid, "11. ba026 | combat_idle_kiem_chi f00"),
        ("ba026", "attack_vd_kiem_chi_1", 7.0 / 24.0, False, cam_fl, tgt_mid, "12. ba026 | kiem_chi_1 f07 (Chi #1)"),
        # Row 4: Kiem Chi #6, Spin Cast f22, Dap Hac Backleap on ba026 & dd001
        ("dd001", "attack_vd_kiem_chi_6", 7.0 / 24.0, False, cam_fl, tgt_hi, "13. dd001 | kiem_chi_6 f07 (Chi #6)"),
        ("ba026", "skill_vd_kc6_spin_cast", 22.0 / 24.0, False, cam_hi, tgt_hi, "14. ba026 | kc6_spin_cast f22 (Release)"),
        ("ba026", "skill_vd_dap_hac_backleap", 10.0 / 24.0, False, cam_fr, tgt_mid, "15. ba026 | dap_hac_backleap f10 (Glide)"),
        ("dd001", "skill_vd_dap_hac_backleap", 10.0 / 24.0, False, cam_fr, tgt_mid, "16. dd001 | dap_hac_backleap f10 (Glide)"),
    ]

    pw_js = READY_LIB_DIR / "_run_vd_3kits_pw.mjs"
    pw_out = READY_LIB_DIR / "_vd_3kits_b64.json"
    pkg_json = str(REPO_ROOT / "package.json")
    pw_js.write_text(
        f"""import fs from 'node:fs';
import {{ createRequire }} from 'node:module';
const require = createRequire({json.dumps(pkg_json)});
const {{ chromium }} = require('playwright');
const rigSpecs = {json.dumps(rig_specs)};
const browser = await chromium.launch({{
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
}});
try {{
  const page = await browser.newPage({{ viewport: {{ width: 400, height: 320 }} }});
  await page.goto('http://127.0.0.1:{port}/__vd_3kits__.html', {{ waitUntil: 'networkidle' }});
  await page.waitForFunction(() => window.__READY__ === true, null, {{ timeout: 25000 }});
  const rigPanels = [];
  for (const [actor, clip, t, sw, cp, ct, cap] of rigSpecs) {{
    const url = await page.evaluate(([a, c, ts, s, p, tg]) => window.__RENDER_RIG__(a, c, ts, s, p, tg), [actor, clip, t, sw, cp, ct]);
    rigPanels.push({{ caption: cap, dataUrl: url }});
  }}
  const meshPanels = {{
    wp2005a: await page.evaluate(() => window.__RENDER_MESH_PREVIEW__('wp2005a')),
    flyingHoriz: await page.evaluate(() => window.__RENDER_MESH_PREVIEW__('flying_horiz')),
    flyingPlunge: await page.evaluate(() => window.__RENDER_MESH_PREVIEW__('flying_plunge')),
  }};
  fs.writeFileSync({json.dumps(str(pw_out))}, JSON.stringify({{ rigPanels, meshPanels }}));
}} finally {{
  await browser.close();
}}
""",
        encoding="utf-8",
    )

    try:
        proc = subprocess.run(["node", str(pw_js)], cwd=str(REPO_ROOT), capture_output=True, text=True, check=False)
        if proc.returncode != 0:
            raise RuntimeError(f"Playwright proof failed:\n{proc.stderr}\n{proc.stdout}")
    finally:
        httpd.shutdown()
        httpd.server_close()

    data = json.loads(pw_out.read_text(encoding="utf-8"))
    for tmp_f in (html_path, pw_js, pw_out):
        tmp_f.unlink(missing_ok=True)

    # Compose 16-panel Rig Proof Sheet
    cols, rows = 4, 4
    pw, ph, pad, head_h, lbl_h = 360, 290, 8, 36, 22
    sw = pad * (cols + 1) + pw * cols
    sh = head_h + pad * (rows + 1) + (ph + lbl_h) * rows
    rig_sheet = Image.new("RGB", (sw, sh), (10, 14, 21))
    dr = ImageDraw.Draw(rig_sheet)
    f_head, f_lbl = _load_font(15), _load_font(11)
    dr.text((16, 9), "VO DANG 3-KIT RIG PROOF - wp2005a_sword + hero_anim_vo_dang_kiem (14) + hero_anim_vo_dang_quyen (6 full) on ba026 & dd001", font=f_head, fill=(248, 214, 104))
    for i, item in enumerate(data["rigPanels"]):
        r, c = divmod(i, cols)
        x = pad + c * (pw + pad)
        y = head_h + pad + r * (ph + lbl_h + pad)
        im_p = Image.open(io.BytesIO(base64.b64decode(item["dataUrl"].split(",", 1)[1]))).convert("RGB")
        rig_sheet.paste(im_p, (x, y))
        dr.rectangle([x - 1, y - 1, x + pw, y + ph], outline=(74, 94, 122), width=1)
        dr.text((x + 5, y + ph + 4), item["caption"], font=f_lbl, fill=(232, 240, 252))
    rig_sheet.save(rig_proof_out, format="PNG", optimize=True)
    print(f"  [OK] Wrote {rig_proof_out} ({rig_proof_out.stat().st_size / 1024.0:.1f} KB)")

    # Compose 8-panel VFX Mesh + Texture Proof Sheet (4x2)
    def _checker_bg(w: int, h: int, cell: int = 16) -> Image.Image:
        yy, xx = np.mgrid[0:h, 0:w]
        chk = ((xx // cell + yy // cell) % 2 == 0)
        rgb = np.where(chk[:, :, None], np.array([22, 30, 44], dtype=np.uint8), np.array([34, 46, 66], dtype=np.uint8))
        return Image.fromarray(rgb, mode="RGB")

    def _tex_card(img_rgba: Image.Image) -> Image.Image:
        bg = _checker_bg(pw, ph).convert("RGBA")
        fit = min(pw - 24, ph - 24)
        rs = img_rgba.resize((fit, fit), Image.Resampling.LANCZOS)
        bg.alpha_composite(rs, ((pw - fit) // 2, (ph - fit) // 2))
        return bg.convert("RGB")

    tex_dir = VFX_DIR / "textures"
    im_bagua = Image.open(tex_dir / "tex_vd_bagua_8trigram.png").convert("RGBA")
    im_yang = Image.open(tex_dir / "tex_vd_taiji_half_yang.png").convert("RGBA")
    im_yin = Image.open(tex_dir / "tex_vd_taiji_half_yin.png").convert("RGBA")
    im_lotus = Image.open(tex_dir / "tex_vd_di_hoa_lotus.png").convert("RGBA")
    im_fsw_d = Image.open(tex_dir / "tex_vd_flying_sword_d.png").convert("RGBA")

    # Combined (0,0) and Split (-X / +X) Taiji verification panels
    taiji_joined = Image.alpha_composite(im_yang, im_yin)
    taiji_split = Image.new("RGBA", (300, 256), (0, 0, 0, 0))
    taiji_split.alpha_composite(im_yang, (0, 0))
    taiji_split.alpha_composite(im_yin, (44, 0))
    bg_split = _checker_bg(pw, ph).convert("RGBA")
    bg_split.alpha_composite(taiji_split.resize((310, 264), Image.Resampling.LANCZOS), ((pw - 310) // 2, (ph - 264) // 2))

    vfx_cards = [
        ("1. wp2005a_sword.glb (ha_Hand_R calibrated)", Image.open(io.BytesIO(base64.b64decode(data["meshPanels"]["wp2005a"].split(",", 1)[1]))).convert("RGB")),
        ("2. flying_sword_dao.glb x3 + tex_vd_flying_sword_d", Image.open(io.BytesIO(base64.b64decode(data["meshPanels"]["flyingHoriz"].split(",", 1)[1]))).convert("RGB")),
        ("3. flying_sword_dao.glb Plunge Formation", Image.open(io.BytesIO(base64.b64decode(data["meshPanels"]["flyingPlunge"].split(",", 1)[1]))).convert("RGB")),
        ("4. tex_vd_bagua_8trigram (512, borderAlpha=0)", _tex_card(im_bagua)),
        ("5. Taiji Halves @ (0,0) Reconstructed", _tex_card(taiji_joined)),
        ("6. Taiji Halves Bisected (-X Yang / +X Yin)", bg_split.convert("RGB")),
        ("7. tex_vd_di_hoa_lotus (256, borderAlpha=0)", _tex_card(im_lotus)),
        ("8. tex_vd_flying_sword_d (256, borderAlpha=0)", _tex_card(im_fsw_d)),
    ]

    v_cols, v_rows = 4, 2
    v_sh = head_h + pad * (v_rows + 1) + (ph + lbl_h) * v_rows
    vfx_sheet = Image.new("RGB", (sw, v_sh), (10, 14, 21))
    vdr = ImageDraw.Draw(vfx_sheet)
    vdr.text((16, 9), "VO DANG 3-KIT WEAPON & NATIVE 3D VFX PROOF - flying_sword_dao.glb + 5 Border-Alpha-Zero PNGs", font=f_head, fill=(130, 238, 206))
    for i, (cap, card_im) in enumerate(vfx_cards):
        r, c = divmod(i, v_cols)
        x = pad + c * (pw + pad)
        y = head_h + pad + r * (ph + lbl_h + pad)
        vfx_sheet.paste(card_im, (x, y))
        vdr.rectangle([x - 1, y - 1, x + pw, y + ph], outline=(74, 94, 122), width=1)
        vdr.text((x + 5, y + ph + 4), cap, font=f_lbl, fill=(232, 240, 252))
    vfx_sheet.save(vfx_proof_out, format="PNG", optimize=True)
    print(f"  [OK] Wrote {vfx_proof_out} ({vfx_proof_out.stat().st_size / 1024.0:.1f} KB)")


QUYEN_ROOTMOTION_PROOF_HTML = """<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>html, body { margin: 0; padding: 0; background: #0e1520; overflow: hidden; }</style>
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

const W = 340, H = 260;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const loader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
const loadGlb = (url) => new Promise((res, rej) => loader.load(url, res, undefined, rej));
const loadTex = (url) => new Promise((res, rej) => texLoader.load(url, res, undefined, rej));

const [baGltf, dummyGltf, quyenGltf, coneGltf, dragonTex, hlBaguaTex, airflowTex] = await Promise.all([
  loadGlb('/public/assets/ws3d/actors/vo_mon_nam_ba026.glb'),
  loadGlb('/public/assets/ws3d/actors/mob_moc_nhan_za001.glb'),
  loadGlb('/public/assets/ws3d/actors/anims/hero_anim_vo_dang_quyen.glb'),
  loadGlb('/public/assets/ws3d/vfx/meshes/palm_shock_cone.glb'),
  loadTex('/public/assets/ws3d/vfx/textures/tex_vd_du_long_dragon.png'),
  loadTex('/public/assets/ws3d/vfx/textures/tex_vd_halac_bagua.png'),
  loadTex('/public/assets/ws3d/vfx/textures/tex_vd_airflow_ring.png'),
]);
dragonTex.colorSpace = THREE.SRGBColorSpace;
hlBaguaTex.colorSpace = THREE.SRGBColorSpace;
airflowTex.colorSpace = THREE.SRGBColorSpace;

const clipMap = new Map();
for (const c of quyenGltf.animations) clipMap.set(c.name, c);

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

window.__RENDER_QUYEN_STEP__ = (clipName, frameIdx, vfxMode, showOriginGhost) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x111826);
  scene.add(new THREE.HemisphereLight(0xe4f0ff, 0x243044, 1.55));
  const dir = new THREE.DirectionalLight(0xfff4dc, 2.35);
  dir.position.set(1.5, 5.2, 4.2);
  scene.add(dir);
  const backLight = new THREE.DirectionalLight(0x84c6ff, 1.25);
  backLight.position.set(3.8, 3.2, -3.5);
  scene.add(backLight);

  // Arena floor & 0.5m grid centered around midpoint (+1.25, 0, 0)
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(8.0, 6.0),
    new THREE.MeshStandardMaterial({ color: 0x1a2333, roughness: 0.9 })
  );
  floor.rotation.x = -Math.PI * 0.5;
  floor.position.set(1.25, -0.005, 0);
  scene.add(floor);

  const grid = new THREE.GridHelper(6.0, 12, 0x3b4f6b, 0x253349);
  grid.position.set(1.25, 0.001, 0);
  scene.add(grid);

  // Origin ring at (0, 0, 0) + East (+X) axis line to (+3.2, 0, 0)
  const origRing = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.42, 40),
    new THREE.MeshBasicMaterial({ color: 0x45e6c6, side: THREE.DoubleSide })
  );
  origRing.rotation.x = -Math.PI * 0.5;
  origRing.position.set(0, 0.004, 0);
  scene.add(origRing);

  const axisLine = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.006, 0.025),
    new THREE.MeshBasicMaterial({ color: 0x3c5878 })
  );
  axisLine.position.set(1.5, 0.003, 0);
  scene.add(axisLine);

  // Target Wooden Dummy + crimson/gold marker at (+1.72, 0, 0) facing West (-X toward Hero)
  const tgtX = 1.72;
  const tgtRing = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.49, 44),
    new THREE.MeshBasicMaterial({ color: 0xff6b57, side: THREE.DoubleSide })
  );
  tgtRing.rotation.x = -Math.PI * 0.5;
  tgtRing.position.set(tgtX, 0.005, 0);
  scene.add(tgtRing);

  const tgtBeacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 1.95, 12),
    new THREE.MeshBasicMaterial({ color: 0xff8f52, transparent: true, opacity: 0.55 })
  );
  tgtBeacon.position.set(tgtX, 0.975, 0);
  scene.add(tgtBeacon);

  const dummyPivot = new THREE.Group();
  dummyPivot.position.set(tgtX, 0, 0);
  dummyPivot.rotation.y = -Math.PI * 0.5;
  const dummyClone = SkeletonUtils.clone(dummyGltf.scene);
  dummyClone.traverse((n) => {
    if (n.isMesh && n.material) {
      const m = n.material.clone();
      m.transparent = true;
      m.opacity = 0.72;
      n.material = m;
    }
  });
  dummyPivot.add(dummyClone);
  scene.add(dummyPivot);

  // Optional golden BONG #1 afterimage at (0,0,0) during HL-Q6 flank dash
  if (showOriginGhost) {
    const ghostPivot = new THREE.Group();
    ghostPivot.position.set(0, 0, 0);
    ghostPivot.rotation.y = Math.PI * 0.5;
    const ghostActor = SkeletonUtils.clone(baGltf.scene);
    hideDefaultWeapon(ghostActor);
    const ghostMat = new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.42 });
    ghostActor.traverse((n) => { if (n.isMesh) n.material = ghostMat; });
    ghostPivot.add(ghostActor);
    const gMixer = new THREE.AnimationMixer(ghostActor);
    const gAct = gMixer.clipAction(clipMap.get(clipName));
    gAct.play();
    gMixer.setTime(2.0 / 24.0);
    ghostPivot.updateMatrixWorld(true);
    scene.add(ghostPivot);
  }

  // Hero ba026 at (0, 0, 0) with modelPivot.rotation.y = +Math.PI / 2 (facing East +X)
  const heroPivot = new THREE.Group();
  heroPivot.position.set(0, 0, 0);
  heroPivot.rotation.y = Math.PI * 0.5;
  const actor = SkeletonUtils.clone(baGltf.scene);
  hideDefaultWeapon(actor);
  heroPivot.add(actor);
  scene.add(heroPivot);

  const clip = clipMap.get(clipName);
  const mixer = new THREE.AnimationMixer(actor);
  const act = mixer.clipAction(clip);
  act.setLoop(THREE.LoopOnce, 1);
  act.clampWhenFinished = true;
  act.play();
  mixer.setTime(frameIdx / 24.0);
  heroPivot.updateMatrixWorld(true);

  // Live Pelvis world position indicator dot on floor
  let pelvNode = null, lHandNode = null, rHandNode = null;
  actor.traverse((n) => {
    if (n.name === 'Bip001_Pelvis' || n.name === 'Bip001 Pelvis') pelvNode = n;
    if (n.name === 'Bip001_L_Hand' || n.name === 'Bip001 L Hand') lHandNode = n;
    if (n.name === 'Bip001_R_Hand' || n.name === 'Bip001 R Hand') rHandNode = n;
  });
  const pelvW = new THREE.Vector3();
  const lhW = new THREE.Vector3();
  const rhW = new THREE.Vector3();
  if (pelvNode) pelvNode.getWorldPosition(pelvW);
  if (lHandNode) lHandNode.getWorldPosition(lhW);
  if (rHandNode) rHandNode.getWorldPosition(rhW);

  const heroFootDot = new THREE.Mesh(
    new THREE.RingGeometry(0.20, 0.26, 32),
    new THREE.MeshBasicMaterial({ color: 0xffdf5e, side: THREE.DoubleSide })
  );
  heroFootDot.rotation.x = -Math.PI * 0.5;
  heroFootDot.position.set(pelvW.x, 0.008, pelvW.z);
  scene.add(heroFootDot);

  // VFX overlays for HL-Q5 Dragon-Bagua totem & HL-Q6 palm_shock_cone
  const cam = new THREE.PerspectiveCamera(40, W / H, 0.05, 50);
  cam.position.set(1.25, 2.55, 3.85);
  cam.lookAt(1.30, 0.82, -0.05);

  if (vfxMode === 'du_long_totem') {
    const baguaCard = new THREE.Mesh(
      new THREE.PlaneGeometry(1.95, 1.95),
      new THREE.MeshBasicMaterial({ map: hlBaguaTex, color: 0xffd878, transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide })
    );
    baguaCard.position.set(tgtX, 1.08, 0.12);
    baguaCard.quaternion.copy(cam.quaternion);
    scene.add(baguaCard);

    const dragonCard = new THREE.Mesh(
      new THREE.PlaneGeometry(1.58, 1.58),
      new THREE.MeshBasicMaterial({ map: dragonTex, transparent: true, opacity: 0.96, depthWrite: false, side: THREE.DoubleSide })
    );
    dragonCard.position.set(tgtX, 1.10, 0.15);
    dragonCard.quaternion.copy(cam.quaternion);
    scene.add(dragonCard);
  } else if (vfxMode === 'palm_cone_small' || vfxMode === 'palm_cone_big') {
    const sc = vfxMode === 'palm_cone_big' ? 1.55 : 1.05;
    const cone = SkeletonUtils.clone(coneGltf.scene);
    const coneMat = new THREE.MeshBasicMaterial({
      map: airflowTex,
      color: 0xfff3be,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    cone.traverse((n) => { if (n.isMesh) n.material = coneMat; });
    cone.position.set(tgtX, 1.02, 0);
    // Reverse aim yaw (-PI/2): local +Z cap points toward -X_world (direction of back-strike through Target!)
    cone.rotation.y = -Math.PI * 0.5;
    cone.scale.set(sc, sc, sc * 1.12);
    scene.add(cone);
  }

  renderer.render(scene, cam);
  return {
    dataUrl: renderer.domElement.toDataURL('image/png'),
    pelvW: [+(pelvW.x.toFixed(3)), +(pelvW.y.toFixed(3)), +(pelvW.z.toFixed(3))],
    lhW: [+(lhW.x.toFixed(3)), +(lhW.y.toFixed(3)), +(lhW.z.toFixed(3))],
    rhW: [+(rhW.x.toFixed(3)), +(rhW.y.toFixed(3)), +(rhW.z.toFixed(3))],
  };
};

window.__RENDER_CONE_SHOWCASE__ = () => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f1724);
  scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x223044, 1.8));
  const cone1 = SkeletonUtils.clone(coneGltf.scene);
  const matSolid = new THREE.MeshBasicMaterial({ map: airflowTex, color: 0xfff2ba, transparent: true, opacity: 0.92, side: THREE.DoubleSide });
  cone1.traverse((n) => { if (n.isMesh) n.material = matSolid; });
  cone1.position.set(-0.32, 0.05, 0);
  cone1.rotation.y = Math.PI * 0.25;

  const cone2 = SkeletonUtils.clone(coneGltf.scene);
  const matWire = new THREE.MeshBasicMaterial({ color: 0x56f0d0, wireframe: true });
  cone2.traverse((n) => { if (n.isMesh) n.material = matWire; });
  cone2.position.set(0.45, 0.05, 0);
  cone2.rotation.y = Math.PI * 0.25;

  scene.add(cone1, cone2);
  const cam = new THREE.PerspectiveCamera(38, W / H, 0.05, 20);
  cam.position.set(0.05, 0.88, 2.05);
  cam.lookAt(0.05, 0.02, 0);
  renderer.render(scene, cam);
  return renderer.domElement.toDataURL('image/png');
};

window.__READY__ = true;
</script>
</body>
</html>
"""


def render_quyen_rootmotion_proof(proof_out: Path) -> dict[str, Any]:
    print(f"\n[STAGE 5-HL] Rendering 1:1 Quyen root-motion & Ha Lac VFX proof -> {proof_out}...")
    html_path = READY_LIB_DIR / "_quyen_rm_proof.html"
    html_path.write_text(QUYEN_ROOTMOTION_PROOF_HTML, encoding="utf-8")

    class _QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, directory=str(REPO_ROOT), **kwargs)

        def do_GET(self) -> None:
            if self.path.split("?")[0] == "/__quyen_rm__.html":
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
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

    step_specs = [
        # Row 1: 6 frames of attack_vd_du_long_counter (HL-Q5, 70f @ 24 FPS)
        ("attack_vd_du_long_counter", 0, "none", False, "HL-Q5 f00 | Origin (0.00, 0.00)"),
        ("attack_vd_du_long_counter", 12, "none", False, "HL-Q5 f12 | Back-L (-0.44, -0.36)"),
        ("attack_vd_du_long_counter", 21, "none", False, "HL-Q5 f21 | Crane Arc (-0.18, -0.58)"),
        ("attack_vd_du_long_counter", 29, "none", False, "HL-Q5 f29 | Coil In (+0.38, -0.22)"),
        ("attack_vd_du_long_counter", 43, "du_long_totem", False, "HL-Q5 f43 | Dragon Lunge (+1.08, 0) + Totem"),
        ("attack_vd_du_long_counter", 69, "none", False, "HL-Q5 f69 | Return Seam (0.00, 0.00)"),
        # Row 2: 6 frames of attack_vd_du_than_counter (HL-Q6, 75f @ 24 FPS)
        ("attack_vd_du_than_counter", 2, "none", False, "HL-Q6 f02 | Crouch @ Origin (0, 0)"),
        ("attack_vd_du_than_counter", 8, "none", True, "HL-Q6 f08 | Flank Dash (+1.35, +0.28)"),
        ("attack_vd_du_than_counter", 18, "palm_cone_small", True, "HL-Q6 f18 | Behind Strike #1 (+2.44, +0.18)"),
        ("attack_vd_du_than_counter", 25, "palm_cone_small", False, "HL-Q6 f25 | Behind Strike #2 (+2.44, -0.26)"),
        ("attack_vd_du_than_counter", 32, "none", False, "HL-Q6 f32 | Gather Qi (+2.98, -0.34)"),
        ("attack_vd_du_than_counter", 39, "palm_cone_big", False, "HL-Q6 f39 | Twin-Palm #3 (+2.46, 0) + Cone"),
        # Row 3 (first 2 panels): HL-Q6 flanking return & seam
        ("attack_vd_du_than_counter", 58, "none", False, "HL-Q6 f58 | 360 Spin Flank (+1.25, +0.46)"),
        ("attack_vd_du_than_counter", 74, "none", False, "HL-Q6 f74 | Return Seam (0.00, 0.00)"),
    ]

    pw_js = READY_LIB_DIR / "_run_quyen_rm_pw.mjs"
    pw_out = READY_LIB_DIR / "_quyen_rm_b64.json"
    pkg_json = str(REPO_ROOT / "package.json")
    pw_js.write_text(
        f"""import fs from 'node:fs';
import {{ createRequire }} from 'node:module';
const require = createRequire({json.dumps(pkg_json)});
const {{ chromium }} = require('playwright');
const specs = {json.dumps(step_specs)};
const browser = await chromium.launch({{
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
}});
try {{
  const page = await browser.newPage({{ viewport: {{ width: 380, height: 300 }} }});
  await page.goto('http://127.0.0.1:{port}/__quyen_rm__.html', {{ waitUntil: 'networkidle' }});
  await page.waitForFunction(() => window.__READY__ === true, null, {{ timeout: 25000 }});
  const panels = [];
  for (const [clip, f, vfx, gh, cap] of specs) {{
    const res = await page.evaluate(([c, fi, vm, sg]) => window.__RENDER_QUYEN_STEP__(c, fi, vm, sg), [clip, f, vfx, gh]);
    panels.push({{ caption: cap, clip, frame: f, ...res }});
  }}
  const coneUrl = await page.evaluate(() => window.__RENDER_CONE_SHOWCASE__());
  fs.writeFileSync({json.dumps(str(pw_out))}, JSON.stringify({{ panels, coneUrl }}));
}} finally {{
  await browser.close();
}}
""",
        encoding="utf-8",
    )

    try:
        proc = subprocess.run(["node", str(pw_js)], cwd=str(REPO_ROOT), capture_output=True, text=True, check=False)
        if proc.returncode != 0:
            raise RuntimeError(f"Playwright Quyen proof failed:\n{proc.stderr}\n{proc.stdout}")
    finally:
        httpd.shutdown()
        httpd.server_close()

    data = json.loads(pw_out.read_text(encoding="utf-8"))
    for tmp_f in (html_path, pw_js, pw_out):
        tmp_f.unlink(missing_ok=True)

    pw, ph, pad, head_h, lbl_h = 340, 260, 8, 36, 22
    cols, rows = 6, 3
    sw = pad * (cols + 1) + pw * cols
    sh = head_h + pad * (rows + 1) + (ph + lbl_h) * rows
    sheet = Image.new("RGB", (sw, sh), (10, 14, 21))
    dr = ImageDraw.Draw(sheet)
    f_head, f_lbl, f_tiny = _load_font(15), _load_font(11), _load_font(10)
    dr.text(
        (16, 9),
        "VO DANG QUYEN 1:1 3D ROOT-MOTION & HA LAC VFX PROOF - ba026 @ (0,0,0) East (+X) vs Dummy @ (+1.72,0,0) + Dragon Totem & Palm Cone",
        font=f_head,
        fill=(250, 216, 110),
    )

    # Build top-down XZ trajectory card (340x260)
    traj_im = Image.new("RGB", (pw, ph), (18, 25, 38))
    tdr = ImageDraw.Draw(traj_im)
    dl_curve = eval_c1_root_motion_curve(
        70,
        [(0, 0.0, 0.0), (2, 0.0, 0.0), (12, -0.44, -0.36), (21, -0.18, -0.58), (29, 0.38, -0.22), (41, 1.08, 0.0), (54, 1.02, 0.0), (66, 0.0, 0.0), (69, 0.0, 0.0)],
    )
    dt_curve = eval_c1_root_motion_curve(
        75,
        [(0, 0.0, 0.0), (3, 0.0, 0.0), (8, 1.35, 0.28), (14, 2.48, 0.20), (18, 2.44, 0.18), (25, 2.44, -0.26), (32, 2.98, -0.34), (38, 2.46, 0.0), (45, 2.42, 0.0), (58, 1.25, 0.46), (71, 0.0, 0.0), (74, 0.0, 0.0)],
    )

    def _to_px(fwd_m: float, right_m: float) -> tuple[int, int]:
        # fwd_m in [-0.7..+3.3] -> x_px, right_m in [-0.8..+0.8] -> y_px (+right = +Z_world = down on top-down XZ view)
        x_p = int(round(62 + fwd_m * 74.0))
        y_p = int(round(132 + right_m * 112.0))
        return x_p, y_p

    # Grid lines
    for gx in (-0.5, 0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0):
        px0, _ = _to_px(gx, 0.0)
        tdr.line([(px0, 16), (px0, ph - 16)], fill=(34, 46, 66), width=1)
    _, py0 = _to_px(0.0, 0.0)
    tdr.line([(12, py0), (pw - 12, py0)], fill=(52, 72, 98), width=1)

    dl_pts = [_to_px(float(dl_curve[k, 0]), float(dl_curve[k, 1])) for k in range(70)]
    dt_pts = [_to_px(float(dt_curve[k, 0]), float(dt_curve[k, 1])) for k in range(75)]
    tdr.line(dl_pts, fill=(78, 232, 206), width=2)
    tdr.line(dt_pts, fill=(255, 210, 96), width=2)

    ox, oy = _to_px(0.0, 0.0)
    tx, ty = _to_px(1.72, 0.0)
    tdr.ellipse([ox - 7, oy - 7, ox + 7, oy + 7], outline=(78, 232, 206), width=2)
    tdr.ellipse([tx - 9, ty - 9, tx + 9, ty + 9], outline=(255, 108, 86), width=2)
    tdr.text((10, 6), "Top-Down XZ: Cyan=HL-Q5 | Gold=HL-Q6", font=f_tiny, fill=(224, 236, 250))
    tdr.text((ox - 18, oy + 10), "Origin(0,0)", font=f_tiny, fill=(78, 232, 206))
    tdr.text((tx - 28, ty + 11), "Dummy(+1.72)", font=f_tiny, fill=(255, 128, 106))

    # Build checker cards for tex_vd_du_long_dragon & composited Dragon+Bagua
    yy, xx = np.mgrid[0:ph, 0:pw]
    chk = ((xx // 16 + yy // 16) % 2) == 0
    chk_rgb = np.where(chk[:, :, None], np.array([26, 36, 52], dtype=np.uint8), np.array([44, 58, 80], dtype=np.uint8))

    tex_dir = VFX_DIR / "textures"
    im_dragon = Image.open(tex_dir / "tex_vd_du_long_dragon.png").convert("RGBA")
    im_hl_bagua = Image.open(tex_dir / "tex_vd_halac_bagua.png").convert("RGBA")

    card_dragon = Image.fromarray(chk_rgb, "RGB").convert("RGBA")
    rs_d = im_dragon.resize((236, 236), Image.Resampling.LANCZOS)
    card_dragon.alpha_composite(rs_d, ((pw - 236) // 2, (ph - 236) // 2))

    card_totem = Image.new("RGBA", (pw, ph), (22, 28, 38, 255))
    rs_b = im_hl_bagua.resize((244, 244), Image.Resampling.LANCZOS)
    card_totem.alpha_composite(rs_b, ((pw - 244) // 2, (ph - 244) // 2))
    card_totem.alpha_composite(rs_d, ((pw - 236) // 2, (ph - 236) // 2))

    cone_im = Image.open(io.BytesIO(base64.b64decode(data["coneUrl"].split(",", 1)[1]))).convert("RGB")

    all_tiles: list[tuple[str, Image.Image]] = []
    for p in data["panels"]:
        im_p = Image.open(io.BytesIO(base64.b64decode(p["dataUrl"].split(",", 1)[1]))).convert("RGB")
        pdr = ImageDraw.Draw(im_p)
        pw_str = f"PelvW=({p['pelvW'][0]:+.2f},{p['pelvW'][2]:+.2f}) HandX=({p['lhW'][0]:+.2f},{p['rhW'][0]:+.2f})"
        pdr.rectangle([0, 0, pw, 18], fill=(10, 15, 24))
        pdr.text((5, 3), pw_str, font=f_tiny, fill=(186, 224, 255))
        all_tiles.append((p["caption"], im_p))

    all_tiles.extend(
        [
            ("C1 Root-Motion Trajectories (Top-Down XZ)", traj_im),
            ("palm_shock_cone.glb (50v/64t, +Z Cap & Wire)", cone_im),
            ("tex_vd_du_long_dragon.png (256, borderAlpha=0)", card_dragon.convert("RGB")),
            ("tex_vd_halac_bagua + Dragon Totem (effect_b0051)", card_totem.convert("RGB")),
        ]
    )

    for i, (cap, tile_im) in enumerate(all_tiles):
        r, c = divmod(i, cols)
        x = pad + c * (pw + pad)
        y = head_h + pad + r * (ph + lbl_h + pad)
        sheet.paste(tile_im, (x, y))
        dr.rectangle([x - 1, y - 1, x + pw, y + ph], outline=(74, 94, 122), width=1)
        dr.text((x + 4, y + ph + 4), cap, font=f_lbl, fill=(232, 240, 252))

    proof_out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(proof_out, format="PNG", optimize=True)
    print(f"  [OK] Wrote {proof_out} ({proof_out.stat().st_size / 1024.0:.1f} KB)")
    return {"panels": [{k: v for k, v in p.items() if k != "dataUrl"} for p in data["panels"]]}


def main() -> None:
    ap = argparse.ArgumentParser(description="Pack all 3 Vo Dang kits rigs, weapons, and native 3D VFX.")
    ap.add_argument("--skip-proof", action="store_true")
    ap.add_argument(
        "--only-quyen-halac",
        action="store_true",
        help="Rebuild only hero_anim_vo_dang_quyen.glb, palm_shock_cone.glb, Ha Lac VFX PNGs, and VFX manifests.",
    )
    ap.add_argument(
        "--quyen-proof-out",
        type=str,
        default="/tmp/quyen_rootmotion_1to1_proof.png",
        help="Output path for the 1:1 Quyen root-motion & Ha Lac VFX proof sheet.",
    )
    args = ap.parse_args()

    if args.only_quyen_halac:
        quyen_info = build_vo_dang_quyen_anim_pack()
        psc_info = build_palm_shock_cone_glb()
        hl_tex_info = build_halac_vfx_textures()
        vfx_pack_info = update_vfx_manifests(fsw_info=None, psc_info=psc_info)
        quyen_proof_info = None
        if not args.skip_proof:
            quyen_proof_info = render_quyen_rootmotion_proof(Path(args.quyen_proof_out))
        report = {
            "hero_anim_vo_dang_quyen": quyen_info,
            "palm_shock_cone": psc_info,
            "halac_vfx_textures": hl_tex_info,
            "vfx_pack": vfx_pack_info,
            "quyen_proof": quyen_proof_info,
        }
        (READY_LIB_DIR / "vo_dang_quyen_halac_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        print("\n=== VO DANG QUYEN ROOT-MOTION & HA LAC VFX ASSETS PACKED SUCCESSFULLY ===")
        return

    wp_info = build_wp2005a_sword_glb()
    kiem_info = build_vo_dang_kiem_anim_pack()
    quyen_info = build_vo_dang_quyen_anim_pack()
    fsw_info = build_flying_sword_dao_glb()
    psc_info = build_palm_shock_cone_glb()
    tex_info = build_vo_dang_vfx_textures()
    hl_tex_info = build_halac_vfx_textures()
    tex_info.update(hl_tex_info)
    vfx_pack_info = update_vfx_manifests(fsw_info=fsw_info, psc_info=psc_info)

    rig_proof_path = READY_LIB_DIR / "vo_dang_3kits_rig_proof.png"
    vfx_proof_path = READY_LIB_DIR / "vo_dang_3kits_vfx_proof.png"
    if not args.skip_proof:
        render_proof_sheets(rig_proof_path, vfx_proof_path)
        render_quyen_rootmotion_proof(Path(args.quyen_proof_out))

    report = {
        "wp2005a_sword": wp_info,
        "hero_anim_vo_dang_kiem": kiem_info,
        "hero_anim_vo_dang_quyen": quyen_info,
        "flying_sword_dao": fsw_info,
        "palm_shock_cone": psc_info,
        "vfx_textures": tex_info,
        "vfx_pack": vfx_pack_info,
    }
    (READY_LIB_DIR / "vo_dang_3kits_pack_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("\n=== ALL VO DANG 3-KIT ASSETS PACKED SUCCESSFULLY ===")


if __name__ == "__main__":
    main()
