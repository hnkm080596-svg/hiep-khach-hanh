"""Pure-Python idempotent R2D3 bank appender for Lục Binh combat clips.

Adds 5 dedicated hero combat clips to hero_male.rig2d.bin, hero_female.rig2d.bin,
and public/assets/ws3d/rig2d/manifest.json:
  - amkhi_throw_quick   (6f one-shot quick concealed-dagger flick)
  - amkhi_throw_fan     (7f one-shot sweeping fan throw)
  - amkhi_throw_barrage (8f one-shot two-hand rapid barrage)
  - flute_play_stand_loop (16f periodic standing flute performance)
  - flute_play_move_loop  (16f periodic upper-body flute + lower-body run_dual splice)
"""

from __future__ import annotations

import argparse
import json
import os
import struct
import sys
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PROTO_DIR = os.path.dirname(os.path.abspath(__file__))
if PROTO_DIR not in sys.path:
    sys.path.insert(0, PROTO_DIR)

from bake_colong_rig2d_v4 import (  # noqa: E402
    BANKS_DIR,
    BONES,
    DIRS_8,
    OUT_DIR,
    SLOTS,
    STEPPED_FPS,
    read_bank_binary_header,
    render_rig2d_pose_image,
    write_bank_binary,
    write_compact_json,
)

MANIFEST_PATH = os.path.join(OUT_DIR, "manifest.json")
TARGET_BANK_IDS = ("hero_male", "hero_female")
SYNTH_CLIP_IDS = (
    "amkhi_throw_quick",
    "amkhi_throw_fan",
    "amkhi_throw_barrage",
    "flute_play_stand_loop",
    "flute_play_move_loop",
)

# Bone indices: lower body = pelvis(0), thighs(11,14), calves(12,15), feet(13,16), skirts(17,18)
LOWER_BONES = {0, 11, 12, 13, 14, 15, 16, 17, 18}
UPPER_BONES = set(range(len(BONES))) - LOWER_BONES
LOWER_SLOTS = {2, 3, 4, 5, 6, 7, 8, 9, 10}
TORSO_BONE_IDX = BONES.index("torso")

# Curated frame indices from drill_weapon_amkhi (38f @ 10fps)
AMKHI_FRAME_INDICES: dict[str, tuple[int, ...]] = {
    "amkhi_throw_quick": (0, 4, 5, 6, 7, 36),
    "amkhi_throw_fan": tuple(range(21, 28)),
    "amkhi_throw_barrage": tuple(range(11, 19)),
}


def clamp_s16(val: float) -> int:
    return max(-32768, min(32767, int(round(val))))


def clamp_u8(val: float, lo: int = 0, hi: int = 255) -> int:
    return max(lo, min(hi, int(round(val))))


def interp_angle_s15(a: int, b: int, t: float) -> int:
    delta = b - a
    if delta > 32767:
        delta -= 65536
    elif delta < -32768:
        delta += 65536
    res = int(round(a + delta * t))
    if res > 32767:
        res -= 65536
    elif res < -32768:
        res += 65536
    return res


def read_full_bank(path: str) -> tuple[
    list[dict[str, Any]],
    list[tuple[tuple[int, int, int], tuple[int, int, int], tuple[int, int, int], tuple[int, int, int], int]],
    list[tuple[list[tuple[int, int, int, int, int]], list[int]]],
]:
    with open(path, "rb") as f:
        data = f.read()
    magic, ver, dcnt, bcnt, scnt, fps, ccnt, tframes, foff, fdoff = struct.unpack("<4sHBBBBHIII", data[:24])
    assert magic == b"R2D3" and ver == 3
    assert dcnt == len(DIRS_8) and bcnt == len(BONES) and scnt == len(SLOTS) and fps == STEPPED_FPS

    pos = 24
    clips_meta: list[dict[str, Any]] = []
    for _ in range(ccnt):
        ilen = data[pos]
        pos += 1
        cid = data[pos : pos + ilen].decode("ascii")
        pos += ilen
        flags, _, fcnt, dms, fidx = struct.unpack("<BBHII", data[pos : pos + 12])
        pos += 12
        clips_meta.append({
            "id": cid,
            "loop": bool(flags & 1),
            "frameCount": fcnt,
            "durationMs": dms,
            "firstFrameIdx": fidx,
        })

    frames_3d = []
    for fi in range(tframes):
        vals = struct.unpack_from("<12hBB", data, foff + fi * 26)
        frames_3d.append((
            (vals[0], vals[1], vals[2]),
            (vals[3], vals[4], vals[5]),
            (vals[6], vals[7], vals[8]),
            (vals[9], vals[10], vals[11]),
            vals[12],
        ))

    fd_stride = bcnt * 8 + scnt
    slot_fmt = f"<{scnt}B"
    frames_dir = []
    for fdi in range(tframes * dcnt):
        off = fdoff + fdi * fd_stride
        bposes = [struct.unpack_from("<3hBB", data, off + bi * 8) for bi in range(bcnt)]
        sorder = list(struct.unpack_from(slot_fmt, data, off + bcnt * 8))
        frames_dir.append((bposes, sorder))

    return clips_meta, frames_3d, frames_dir


def extract_clip_frames(
    clips_meta: list[dict[str, Any]],
    frames_3d: list[Any],
    frames_dir: list[Any],
    clip_id: str,
) -> tuple[dict[str, Any], list[Any], list[list[Any]]]:
    cm = next(c for c in clips_meta if c["id"] == clip_id)
    fidx, fcnt = cm["firstFrameIdx"], cm["frameCount"]
    dcnt = len(DIRS_8)
    c_f3d = [frames_3d[fidx + k] for k in range(fcnt)]
    c_fdir = [
        [frames_dir[(fidx + k) * dcnt + di] for di in range(dcnt)]
        for k in range(fcnt)
    ]
    return cm, c_f3d, c_fdir


def sample_periodic_frame(c_f3d: list[Any], c_fdir: list[list[Any]], f_pos: float) -> tuple[Any, list[Any]]:
    n = len(c_f3d) - 1
    assert n >= 1
    pos = f_pos % n
    i0 = int(pos) % len(c_f3d)
    i1 = (i0 + 1) % len(c_f3d)
    t = pos - int(pos)

    p30, hl0, hr0, tp0, fl0 = c_f3d[i0]
    p31, hl1, hr1, tp1, _ = c_f3d[i1]
    interp_vec = lambda v0, v1: (
        clamp_s16(v0[0] + (v1[0] - v0[0]) * t),
        clamp_s16(v0[1] + (v1[1] - v0[1]) * t),
        clamp_s16(v0[2] + (v1[2] - v0[2]) * t),
    )
    f3d = (interp_vec(p30, p31), interp_vec(hl0, hl1), interp_vec(hr0, hr1), interp_vec(tp0, tp1), fl0)

    dirs_out = []
    for di in range(len(DIRS_8)):
        bp0, so0 = c_fdir[i0][di]
        bp1, so1 = c_fdir[i1][di]
        bposes = []
        for bi in range(len(BONES)):
            x0, y0, r0, s0, d0 = bp0[bi]
            x1, y1, r1, s1, d1 = bp1[bi]
            bposes.append((
                clamp_s16(x0 + (x1 - x0) * t),
                clamp_s16(y0 + (y1 - y0) * t),
                interp_angle_s15(r0, r1, t),
                clamp_u8(s0 + (s1 - s0) * t, 1, 250),
                d0 if t < 0.5 else d1,
            ))
        dirs_out.append((bposes, list(so0 if t < 0.5 else so1)))
    return f3d, dirs_out


def build_flute_move_loop(
    stand_f3d: list[Any],
    stand_fdir: list[list[Any]],
    run_f3d: list[Any],
    run_fdir: list[list[Any]],
) -> tuple[list[Any], list[list[Any]]]:
    fcnt = len(run_f3d)
    assert len(stand_f3d) == fcnt
    out_3d = []
    out_dir = []
    for k in range(fcnt):
        r_pel, _, _, _, r_flags = run_f3d[k]
        f_pel, f_hl, f_hr, f_tp, _ = stand_f3d[k]
        dx3d = r_pel[0] - f_pel[0]
        dy3d = r_pel[1] - f_pel[1]
        dz3d = r_pel[2] - f_pel[2]
        shift = lambda v: (clamp_s16(v[0] + dx3d), clamp_s16(v[1] + dy3d), clamp_s16(v[2] + dz3d))
        out_3d.append((r_pel, shift(f_hl), shift(f_hr), shift(f_tp), r_flags))

        k_dirs = []
        for di in range(len(DIRS_8)):
            r_bp, r_so = run_fdir[k][di]
            f_bp, f_so = stand_fdir[k][di]
            dx_mm = r_bp[TORSO_BONE_IDX][0] - f_bp[TORSO_BONE_IDX][0]
            dy_mm = r_bp[TORSO_BONE_IDX][1] - f_bp[TORSO_BONE_IDX][1]
            bposes = []
            for bi in range(len(BONES)):
                if bi in LOWER_BONES:
                    bposes.append(r_bp[bi])
                else:
                    fx, fy, fr, fsx, fd = f_bp[bi]
                    bposes.append((clamp_s16(fx + dx_mm), clamp_s16(fy + dy_mm), fr, fsx, fd))

            run_lower_seq = [si for si in r_so if si in LOWER_SLOTS]
            li = 0
            sorder = []
            for si in f_so:
                if si in LOWER_SLOTS and li < len(run_lower_seq):
                    sorder.append(run_lower_seq[li])
                    li += 1
                else:
                    sorder.append(si)
            k_dirs.append((bposes, sorder))
        out_dir.append(k_dirs)
    return out_3d, out_dir


def update_bank(bank_id: str) -> dict[str, Any]:
    bank_path = os.path.join(BANKS_DIR, f"{bank_id}.rig2d.bin")
    raw_meta, raw_3d, raw_dir = read_full_bank(bank_path)

    # Strip previous synthetic clips for clean idempotent rebuilds.
    kept_clips: list[tuple[dict[str, Any], list[Any], list[list[Any]]]] = []
    for cm in sorted(raw_meta, key=lambda c: c["firstFrameIdx"]):
        if cm["id"] in SYNTH_CLIP_IDS:
            continue
        kept_clips.append(extract_clip_frames(raw_meta, raw_3d, raw_dir, cm["id"]))

    by_id = {cm["id"]: (f3d, fdir) for cm, f3d, fdir in kept_clips}
    amkhi_3d, amkhi_dir = by_id["drill_weapon_amkhi"]
    amluat_3d, amluat_dir = by_id["drill_weapon_amluat"]
    run_3d, run_dir = by_id["run_dual"]
    run_fcnt = len(run_3d)

    for cname, frame_indices in AMKHI_FRAME_INDICES.items():
        c_3d = [amkhi_3d[i] for i in frame_indices]
        c_dir = [amkhi_dir[i] for i in frame_indices]
        kept_clips.append(({
            "id": cname,
            "loop": False,
            "frameCount": len(c_3d),
            "durationMs": len(c_3d) * 100,
            "firstFrameIdx": 0,
        }, c_3d, c_dir))

    stand_3d: list[Any] = []
    stand_dir: list[list[Any]] = []
    src_span = float(len(amluat_3d) - 1)
    for k in range(run_fcnt):
        f3, fdir = sample_periodic_frame(amluat_3d, amluat_dir, (k / float(run_fcnt)) * src_span)
        stand_3d.append(f3)
        stand_dir.append(fdir)

    kept_clips.append(({
        "id": "flute_play_stand_loop",
        "loop": True,
        "frameCount": run_fcnt,
        "durationMs": run_fcnt * 100,
        "firstFrameIdx": 0,
    }, stand_3d, stand_dir))

    move_3d, move_dir = build_flute_move_loop(stand_3d, stand_dir, run_3d, run_dir)
    kept_clips.append(({
        "id": "flute_play_move_loop",
        "loop": True,
        "frameCount": run_fcnt,
        "durationMs": run_fcnt * 100,
        "firstFrameIdx": 0,
    }, move_3d, move_dir))

    out_meta: list[dict[str, Any]] = []
    out_3d: list[Any] = []
    out_dir: list[Any] = []
    for cm, c_3d, c_dir in kept_clips:
        first_idx = len(out_3d)
        out_meta.append({
            "id": cm["id"],
            "loop": cm["loop"],
            "frameCount": len(c_3d),
            "durationMs": len(c_3d) * 100,
            "firstFrameIdx": first_idx,
        })
        out_3d.extend(c_3d)
        for frame_dirs in c_dir:
            out_dir.extend(frame_dirs)

    write_bank_binary(bank_path, out_meta, out_3d, out_dir)
    hdr = read_bank_binary_header(bank_path)
    print(f"[R2D3] {bank_id}: {hdr['clipCount']} clips, {hdr['totalFrames']} frames, {hdr['bytes']} bytes")
    return hdr


def update_manifest(headers: dict[str, dict[str, Any]]) -> None:
    with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    hero_set: list[str] = [c for c in manifest["clipSets"]["hero"] if c not in SYNTH_CLIP_IDS]
    hero_set.extend(SYNTH_CLIP_IDS)
    manifest["clipSets"]["hero"] = hero_set

    for bid, hdr in headers.items():
        manifest["banks"][bid]["frameCount"] = hdr["totalFrames"]
        manifest["banks"][bid]["clipCount"] = hdr["clipCount"]
        manifest["banks"][bid]["bytes"] = hdr["bytes"]

    write_compact_json(MANIFEST_PATH, manifest)
    print(f"[MANIFEST] hero clipSet={len(hero_set)} clips updated cleanly.")


def render_preview_sheet(out_path: str) -> None:
    rows: list[tuple[str, list[tuple[str, str, int, str | None]]]] = [
        ("amkhi_quick", [("amkhi_throw_quick", "east", f, None) for f in (0, 2, 4, 5)]),
        ("amkhi_fan", [("amkhi_throw_fan", "east", f, None) for f in (0, 2, 4, 6)]),
        ("amkhi_barrage", [("amkhi_throw_barrage", "east", f, None) for f in (0, 2, 4, 6)]),
        ("flute_stand", [("flute_play_stand_loop", d, 2, "wp_flute") for d in ("south", "east", "north", "west")]),
        ("flute_move_E", [("flute_play_move_loop", "east", f, "wp_flute") for f in (0, 4, 8, 12)]),
        ("flute_move_dirs", [("flute_play_move_loop", d, 4, "wp_flute") for d in ("south", "east", "north", "west")]),
    ]
    cell = 176
    label_h = 22
    cols = 4
    w = cols * cell
    h = len(rows) * (cell + label_h)
    sheet = Image.new("RGBA", (w, h), (38, 44, 52, 255))
    draw = ImageDraw.Draw(sheet)

    for ri, (rname, specs) in enumerate(rows):
        y0 = ri * (cell + label_h)
        for ci, (cid, dname, fidx, wpid) in enumerate(specs):
            x0 = ci * cell
            img_arr = render_rig2d_pose_image(
                "vo_mon_nam_ba026",
                cid,
                dname,
                fidx,
                hair_id="hair_ba007",
                outfit_id="outfit_ba020",
                weapon_r_id=wpid,
            )
            tile = Image.fromarray(img_arr, mode="RGBA")
            sheet.alpha_composite(tile, (x0, y0 + label_h))
            draw.text((x0 + 6, y0 + 4), f"{rname} f{fidx} ({dname[0].upper()})", fill=(235, 240, 245, 255))

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    sheet.save(out_path)
    print(f"[PROOF] Wrote {out_path} ({w}x{h})")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview-sheet", type=str, default="")
    args = parser.parse_args()

    headers = {bid: update_bank(bid) for bid in TARGET_BANK_IDS}
    update_manifest(headers)
    if args.preview_sheet:
        render_preview_sheet(args.preview_sheet)


if __name__ == "__main__":
    main()
