"""Strict per-atlas and per-tile pixel hygiene, UV 1:1, and faceless skin audit for Rig2D v4."""

from __future__ import annotations

import argparse
import json
import math
import os
import struct
import sys
from typing import Any

import numpy as np

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

from bake_colong_rig2d_v4 import (  # noqa: E402
    BUST_CAM_CENTER_Y,
    BUST_RES_PX,
    BUST_SPAN_M,
    OUT_DIR,
    RES_PX,
    SCHEMA_VERSION,
    SPAN_M,
    WEAPON_IDS,
    read_bank_binary_header,
    read_png_rgba_top_down,
)
from rig2d_pixel_hygiene import _binary_fill_holes_2d, _label_cc_2d  # noqa: E402

REQUIRED_DTD_CLIPS = [
    "art_y_thuat",
    "art_doc_thuat",
    "drill_nhan_nhi_cong",
    "art_cam_nghe",
    "art_ky_nghe",
    "drill_noi_cong",
    "rest",
    "drill_doc_sach",
    "art_cau_ca",
    "art_khai_khoang",
    "art_cong_tuong",
    "art_trong_duoc",
    "art_tuu_nghe",
    "drill_weapon_kiem",
    "drill_weapon_dao",
    "drill_weapon_con",
    "drill_weapon_quyen",
    "drill_weapon_amkhi",
    "drill_weapon_amluat",
]


def _audit_tile_metrics(tile_bu: np.ndarray, is_sheet_tile: bool, is_weapon: bool) -> dict[str, int]:
    """Measure pixel hygiene metrics on one tile in bottom-up RGBA uint8."""
    a = tile_bu[:, :, 3]
    non_bin = int(np.sum((a != 0) & (a != 255)))
    trans_nz = int(np.sum((a == 0) & ((tile_bu[:, :, 0] != 0) | (tile_bu[:, :, 1] != 0) | (tile_bu[:, :, 2] != 0))))

    alpha_full = a == 255
    if not np.any(alpha_full):
        return {
            "nonBinA": non_bin,
            "transNZ": trans_nz,
            "detachedIslands": 0,
            "interiorHoles": 0,
            "interiorInkDots": 0,
            "straySpikes": 0,
        }

    # Crop tightly around foreground alpha (+1px border) so hole-fill/CC run ~10x faster with identical semantics.
    ys_a, xs_a = np.nonzero(alpha_full)
    th, tw = alpha_full.shape
    y0c = max(0, int(ys_a.min()) - 1)
    y1c = min(th, int(ys_a.max()) + 2)
    x0c = max(0, int(xs_a.min()) - 1)
    x1c = min(tw, int(xs_a.max()) + 2)
    crop = tile_bu[y0c:y1c, x0c:x1c]
    alpha = crop[:, :, 3] == 255

    # Enclosed small transparent holes inside silhouette (strictly check up to 12px).
    filled = _binary_fill_holes_2d(alpha)
    enclosed = filled & (~alpha)
    holes = 0
    if np.any(enclosed):
        hlbl, hnum = _label_cc_2d(enclosed, eight_conn=False)
        hsizes = np.bincount(hlbl.ravel())
        for hid in range(1, hnum + 1):
            if hsizes[hid] <= 12:
                holes += int(hsizes[hid])

    # Small disconnected islands (1-6px on sheets, 1-4px on parts).
    lbl, num = _label_cc_2d(alpha, eight_conn=True)
    detached = 0
    if num > 1:
        sizes = np.bincount(lbl.ravel())
        max_sz = int(sizes[1:].max())
        min_keep = 7 if (is_sheet_tile and max_sz >= 24) else (5 if max_sz >= 10 else 1)
        if min_keep > 1:
            for cid in range(1, num + 1):
                if sizes[cid] < min_keep:
                    detached += 1

    # Strict exterior-only outline ink check.
    is_ink = alpha & (crop[:, :, 0] == 27) & (crop[:, :, 1] == 22) & (crop[:, :, 2] == 19)
    int_ink = 0
    if is_sheet_tile and np.any(is_ink):
        exterior = ~filled
        pad_ext = np.pad(exterior, 1, mode="constant", constant_values=True)
        has_ext_8 = (
            pad_ext[:-2, 1:-1]
            | pad_ext[2:, 1:-1]
            | pad_ext[1:-1, :-2]
            | pad_ext[1:-1, 2:]
            | pad_ext[:-2, :-2]
            | pad_ext[:-2, 2:]
            | pad_ext[2:, :-2]
            | pad_ext[2:, 2:]
        )
        int_ink = int(np.sum(is_ink & (~has_ext_8)))
    elif not is_sheet_tile:
        int_ink = int(np.sum(is_ink))

    # Vectorized isolated wrong-color interior spikes differing > threshold from all non-ink 4-neighbors (incl. weapons).
    stray = 0
    non_ink = alpha & (~is_ink)
    if np.any(non_ink):
        rgb = crop[:, :, :3].astype(np.float32)
        pad_rgb = np.pad(rgb, ((1, 1), (1, 1), (0, 0)), mode="constant", constant_values=0.0)
        pad_ni = np.pad(non_ink, 1, mode="constant", constant_values=False)
        ni_n, ni_s = pad_ni[:-2, 1:-1], pad_ni[2:, 1:-1]
        ni_w, ni_e = pad_ni[1:-1, :-2], pad_ni[1:-1, 2:]
        nb_cnt = ni_n.astype(np.int32) + ni_s.astype(np.int32) + ni_w.astype(np.int32) + ni_e.astype(np.int32)
        d_n = np.where(ni_n, np.linalg.norm(rgb - pad_rgb[:-2, 1:-1], axis=2), 1e6)
        d_s = np.where(ni_s, np.linalg.norm(rgb - pad_rgb[2:, 1:-1], axis=2), 1e6)
        d_w = np.where(ni_w, np.linalg.norm(rgb - pad_rgb[1:-1, :-2], axis=2), 1e6)
        d_e = np.where(ni_e, np.linalg.norm(rgb - pad_rgb[1:-1, 2:], axis=2), 1e6)
        min_d = np.minimum(np.minimum(d_n, d_s), np.minimum(d_w, d_e))
        thresh = 58.0 if is_weapon else 54.0
        stray = int(np.sum(non_ink & (nb_cnt >= 2) & (min_d > thresh)))

    return {
        "nonBinA": non_bin,
        "transNZ": trans_nz,
        "detachedIslands": detached,
        "interiorHoles": holes,
        "interiorInkDots": int_ink,
        "straySpikes": stray,
    }


def _count_skin_shades(rgba_bu: np.ndarray) -> int:
    """Count distinct warm skin-tone RGB shades on a head/face region."""
    a = rgba_bu[:, :, 3] == 255
    if not np.any(a):
        return 0
    vis = rgba_bu[a][:, :3]
    r = vis[:, 0].astype(np.int32)
    g = vis[:, 1].astype(np.int32)
    b = vis[:, 2].astype(np.int32)
    skin = vis[(r > 110) & (r > g) & (g > b) & ((r - b) >= 18) & (g >= 65)]
    if len(skin) == 0:
        return 0
    packed = (skin[:, 0].astype(np.uint32) << 16) | (skin[:, 1].astype(np.uint32) << 8) | skin[:, 2].astype(np.uint32)
    return int(np.unique(packed).size)


def _check_uv_ratio_1_to_1(
    label: str,
    uv: list[float],
    atlas_w: int,
    atlas_h: int,
    world_w: float,
    world_h: float,
    res_px: int,
    span_m: float,
) -> float:
    u0, v0, u1, v1 = uv
    px_w_f = (u1 - u0) * atlas_w
    px_h_f = (v1 - v0) * atlas_h
    if abs(px_w_f - round(px_w_f)) > 0.05 or abs(px_h_f - round(px_h_f)) > 0.05:
        raise AssertionError(f"Non-integer UV tile rect on {label}: {px_w_f:.3f}x{px_h_f:.3f}px")
    exp_w = (round(px_w_f) / res_px) * span_m
    exp_h = (round(px_h_f) / res_px) * span_m
    rw = world_w / max(exp_w, 1e-6)
    rh = world_h / max(exp_h, 1e-6)
    if abs(rw - 1.0) > 0.012 or abs(rh - 1.0) > 0.012:
        raise AssertionError(
            f"UV/bindBounds stretch on {label}: world={world_w:.4f}x{world_h:.4f} vs exp={exp_w:.4f}x{exp_h:.4f} (ratio={rw:.4f}/{rh:.4f})"
        )
    return max(abs(rw - 1.0), abs(rh - 1.0))


def run_audit(stage1_only: bool = False) -> dict[str, Any]:
    with open(os.path.join(OUT_DIR, "manifest.json"), "r", encoding="utf-8") as f:
        manifest = json.load(f)

    assert manifest["schemaVersion"] == SCHEMA_VERSION
    assert manifest["resPx"] == RES_PX, f"Expected resPx={RES_PX}, got {manifest['resPx']}"
    assert abs(float(manifest["spanM"]) - SPAN_M) < 1e-4
    assert int(manifest["bustResPx"]) == BUST_RES_PX, f"Expected bustResPx={BUST_RES_PX}, got {manifest['bustResPx']}"
    assert abs(float(manifest["bustSpanM"]) - BUST_SPAN_M) < 1e-4
    assert abs(float(manifest["bustCamCenterY"]) - BUST_CAM_CENTER_Y) < 1e-4

    if not stage1_only:
        assert len(manifest["actors"]) == 39, f"Expected 39 actors, got {len(manifest['actors'])}"
        assert len(manifest["modular"]) == 28, f"Expected 28 modular, got {len(manifest['modular'])}"
        assert len(manifest["weapons"]) == len(WEAPON_IDS), f"Expected {len(WEAPON_IDS)} weapons"
        assert len(manifest["busts"]) == 22, f"Expected 22 busts"
        assert len(manifest["banks"]) == 2, f"Expected 2 banks"

    # Check DTD clips & 12 weapons parity.
    hero_clips = set(manifest["clipSets"]["hero"])
    for req in REQUIRED_DTD_CLIPS:
        assert req in hero_clips, f"Missing required DTD clip {req!r} in manifest clipSets.hero"
    if not stage1_only:
        for wid in WEAPON_IDS:
            assert wid in manifest["weapons"], f"Missing weapon {wid!r} in manifest"
    totals = {
        "atlases": 0,
        "tiles": 0,
        "nonBinA": 0,
        "transNZ": 0,
        "detachedIslands": 0,
        "interiorHoles": 0,
        "interiorInkDots": 0,
        "straySpikes": 0,
        "maxSkinShadesHead": 0,
        "maxUvStretchErr": 0.0,
        "maxPaletteColors": 0,
    }
    atlas_cache: dict[str, np.ndarray] = {}
    failing_items: list[str] = []

    for bid, bmeta in manifest["banks"].items():
        bank_path = os.path.join(OUT_DIR, bmeta["file"])
        hdr = read_bank_binary_header(bank_path)
        for req in REQUIRED_DTD_CLIPS:
            assert req in hdr["clips"], f"Missing required DTD clip {req!r} in binary bank {bid}"
        # Verify weapon_L tip parity on art_cong_tuong south (blade blank/book must angle down-right, never inverted backward).
        if "art_cong_tuong" in hdr["clips"]:
            with open(bank_path, "rb") as bf:
                raw_b = bf.read()
            _, _, dcnt, bcnt, scnt, _, _, _, _, fdoff = struct.unpack("<4sHBBBBHIII", raw_b[:24])
            fd_stride = bcnt * 8 + scnt
            f0 = int(hdr["clips"]["art_cong_tuong"]["firstFrameIdx"])
            off = fdoff + (f0 * dcnt + 0) * fd_stride + 20 * 8
            _, _, rot_s15, _, _ = struct.unpack("<3hBB", raw_b[off : off + 8])
            rot_rad = (rot_s15 / 32767.0) * math.pi
            if not (math.sin(rot_rad) < -0.25):
                failing_items.append(f"bank/{bid} art_cong_tuong weapon_L inverted: sin(rot)={math.sin(rot_rad):.3f}")

    def get_atlas_bu(rel: str) -> np.ndarray:
        if rel not in atlas_cache:
            arr_td = read_png_rgba_top_down(os.path.join(OUT_DIR, rel))
            a = arr_td[:, :, 3]
            non_bin = int(np.sum((a != 0) & (a != 255)))
            trans_nz = int(np.sum((a == 0) & ((arr_td[:, :, 0] != 0) | (arr_td[:, :, 1] != 0) | (arr_td[:, :, 2] != 0))))
            totals["nonBinA"] += non_bin
            totals["transNZ"] += trans_nz
            vis = arr_td[a == 255][:, :3]
            assert len(vis) > 0, f"Empty atlas {rel}"
            assert not np.any((vis[:, 0] == 0) & (vis[:, 1] == 0) & (vis[:, 2] == 0)), f"Pure black in {rel}"
            packed = (vis[:, 0].astype(np.uint32) << 16) | (vis[:, 1].astype(np.uint32) << 8) | vis[:, 2].astype(np.uint32)
            ucols = int(np.unique(packed).size)
            totals["maxPaletteColors"] = max(totals["maxPaletteColors"], ucols)
            if ucols > 64:
                failing_items.append(f"{rel} exceeded 64 colors: {ucols}")
            totals["atlases"] += 1
            atlas_cache[rel] = np.ascontiguousarray(arr_td[::-1])
        return atlas_cache[rel]

    def inspect_part_doc(label: str, doc: dict[str, Any], is_weapon: bool = False) -> None:
        tex = get_atlas_bu(doc["atlas"]["image"])
        aw, ah = int(doc["atlas"]["width"]), int(doc["atlas"]["height"])
        assert tex.shape[1] == aw and tex.shape[0] == ah
        res_px = int(doc.get("resPx", RES_PX))
        span_m = float(doc.get("spanM", SPAN_M))

        def check_angles(angles: dict[str, Any], slot_name: str, ptag: str) -> None:
            for dname, aent in angles.items():
                u0, v0, u1, v1 = aent["uv"]
                if "bindBounds" in aent:
                    x0, y0, x1, y1 = aent["bindBounds"]
                    err = _check_uv_ratio_1_to_1(f"{label}.{ptag}{slot_name}[{dname}]", [u0, v0, u1, v1], aw, ah, x1 - x0, y1 - y0, res_px, span_m)
                    totals["maxUvStretchErr"] = max(totals["maxUvStretchErr"], err)
                tx0, tx1 = int(round(u0 * aw)), int(round(u1 * aw))
                ty0, ty1 = int(round(v0 * ah)), int(round(v1 * ah))
                tile = tex[ty0:ty1, tx0:tx1]
                m = _audit_tile_metrics(tile, is_sheet_tile=False, is_weapon=is_weapon)
                totals["tiles"] += 1
                for k in ("nonBinA", "transNZ", "detachedIslands", "interiorHoles", "interiorInkDots", "straySpikes"):
                    totals[k] += m[k]
                if any(m[k] > 0 for k in ("nonBinA", "transNZ", "detachedIslands", "interiorHoles", "interiorInkDots", "straySpikes")):
                    failing_items.append(f"{label}.{ptag}{slot_name}[{dname}]: {m}")
                if slot_name == "head" and ptag == "":
                    shades = _count_skin_shades(tile)
                    totals["maxSkinShadesHead"] = max(totals["maxSkinShadesHead"], shades)
                    if shades > 6:
                        failing_items.append(f"{label}.head[{dname}] skinShades={shades} > 6")

        for sname, part in doc["parts"].items():
            check_angles(part["angles"], sname, "")
            for ptag, pangles in part.get("poseOverrides", {}).items():
                check_angles(pangles, sname, f"{ptag}__")
        if label.startswith("modular/outfit_"):
            for sk_name in ("torso_skirt", "skirt_back"):
                if sk_name in doc["parts"] and "south" in doc["parts"][sk_name]["angles"]:
                    bx0, by0, bx1, by1 = doc["parts"][sk_name]["angles"]["south"]["bindBounds"]
                    if by1 > 0.30 or (by1 - by0) > 1.25:
                        failing_items.append(
                            f"{label}.{sk_name}[south] upper-cloth leak: y=[{by0:.3f},{by1:.3f}] h={by1 - by0:.3f}"
                        )
            if "torso" in doc["parts"] and "south" in doc["parts"]["torso"]["angles"]:
                tx0, _, tx1, _ = doc["parts"]["torso"]["angles"]["south"]["bindBounds"]
                if (tx1 - tx0) < 0.36:
                    failing_items.append(f"{label}.torso[south] missing shoulder/chest width={tx1 - tx0:.3f} < 0.36")

    for aid, meta in manifest["actors"].items():
        if meta["kind"] == "actor":
            with open(os.path.join(OUT_DIR, meta["part"]), "r", encoding="utf-8") as f:
                inspect_part_doc(f"actor/{aid}", json.load(f))
        else:
            with open(os.path.join(OUT_DIR, meta["sheet"]), "r", encoding="utf-8") as f:
                sdoc = json.load(f)
            res_px = int(sdoc["resPx"])
            span_m = float(sdoc["spanM"])
            page_texs = [get_atlas_bu(p["image"]) for p in sdoc["pages"]]
            page_dims = [(int(p["width"]), int(p["height"])) for p in sdoc["pages"]]
            checked_rects: set[tuple[int, int, int, int, int]] = set()
            for fi, fdir in enumerate(sdoc["framesDir"]):
                pidx, u0, v0, u1, v1, wm, hm, _, _ = fdir
                if wm == 0.0 or hm == 0.0:
                    continue
                aw, ah = page_dims[pidx]
                err = _check_uv_ratio_1_to_1(f"sheet/{aid}[{fi}]", [u0, v0, u1, v1], aw, ah, wm, hm, res_px, span_m)
                totals["maxUvStretchErr"] = max(totals["maxUvStretchErr"], err)
                tx0, tx1 = int(round(u0 * aw)), int(round(u1 * aw))
                ty0, ty1 = int(round(v0 * ah)), int(round(v1 * ah))
                key = (pidx, tx0, ty0, tx1, ty1)
                if key in checked_rects:
                    continue
                checked_rects.add(key)
                tile = page_texs[pidx][ty0:ty1, tx0:tx1]
                m = _audit_tile_metrics(tile, is_sheet_tile=True, is_weapon=False)
                totals["tiles"] += 1
                for k in ("nonBinA", "transNZ", "detachedIslands", "interiorHoles", "interiorInkDots", "straySpikes"):
                    totals[k] += m[k]
                if any(m[k] > 0 for k in ("nonBinA", "transNZ", "detachedIslands", "interiorHoles", "interiorInkDots", "straySpikes")):
                    failing_items.append(f"sheet/{aid}[f={fi},p={pidx}]: {m}")
            # Check south idle & talk head crop faceless compactness on human sheets (catch 1-3px eye/brow/lip CCs in skin).
            if not aid.startswith("mob_moc_nhan"):
                for cname in ("idle", "talk"):
                    if cname not in sdoc["clips"]:
                        continue
                    f0 = int(sdoc["clips"][cname]["firstFrameIdx"])
                    pidx, u0, v0, u1, v1, wm, hm, _, _ = sdoc["framesDir"][f0 * 8 + 0]
                    if wm <= 0:
                        continue
                    aw, ah = page_dims[pidx]
                    tile = page_texs[pidx][int(round(v0 * ah)):int(round(v1 * ah)), int(round(u0 * aw)):int(round(u1 * aw))]
                    ys_sil, xs_sil = np.nonzero(tile[:, :, 3] == 255)
                    if len(ys_sil) == 0:
                        continue
                    y_lo, y_hi = int(ys_sil.min()), int(ys_sil.max())
                    x_lo, x_hi = int(xs_sil.min()), int(xs_sil.max())
                    sil_h = max(1, y_hi - y_lo + 1)
                    sil_w = max(1, x_hi - x_lo + 1)
                    face_crop = tile[
                        y_lo + int(sil_h * 0.75) : y_lo + int(sil_h * 0.94) + 1,
                        x_lo + int(sil_w * 0.34) : x_lo + int(sil_w * 0.66) + 1,
                    ]
                    fa = face_crop[:, :, 3] == 255
                    if not np.any(fa):
                        continue
                    r_f = face_crop[:, :, 0].astype(np.int32)
                    g_f = face_crop[:, :, 1].astype(np.int32)
                    b_f = face_crop[:, :, 2].astype(np.int32)
                    is_ink_f = (r_f == 27) & (g_f == 22) & (b_f == 19)
                    dark_mask = fa & (~is_ink_f) & (np.maximum(np.maximum(r_f, g_f), b_f) < 55)
                    warm_skin = fa & (r_f > 130) & (r_f > g_f) & (g_f > b_f) & ((r_f - b_f) >= 22)
                    if np.any(dark_mask) and np.any(warm_skin):
                        dlbl, dnum = _label_cc_2d(dark_mask, eight_conn=True)
                        dsizes = np.bincount(dlbl.ravel())
                        f_h, f_w = face_crop.shape[:2]
                        for did in range(1, dnum + 1):
                            if 1 <= dsizes[did] <= 3:
                                cy_list, cx_list = np.nonzero(dlbl == did)
                                skin_nbs = 0
                                tot_nbs = 0
                                comp_pts = set(zip(cy_list.tolist(), cx_list.tolist()))
                                for cy, cx in comp_pts:
                                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                                        ny, nx = cy + dy, cx + dx
                                        if 0 <= ny < f_h and 0 <= nx < f_w and (ny, nx) not in comp_pts:
                                            tot_nbs += 1
                                            if warm_skin[ny, nx]:
                                                skin_nbs += 1
                                if tot_nbs >= 3 and skin_nbs / float(tot_nbs) >= 0.60:
                                    failing_items.append(
                                        f"sheet/{aid} {cname} dark face CC size={int(dsizes[did])} in skin at ({int(cx_list[0])},{int(cy_list[0])})"
                                    )
            # Check bd035 & ba016 idle north head crown keeps hair/topknot instead of pink face paint.
            if aid in ("npc_cai_bang_de_tu_bd035", "npc_cai_bang_lao_tien_boi_ba016") and "idle" in sdoc["clips"]:
                f0 = int(sdoc["clips"]["idle"]["firstFrameIdx"])
                pidx, u0, v0, u1, v1, wm, hm, _, _ = sdoc["framesDir"][f0 * 8 + 4]
                if wm > 0:
                    aw, ah = page_dims[pidx]
                    tile = page_texs[pidx][int(round(v0 * ah)):int(round(v1 * ah)), int(round(u0 * aw)):int(round(u1 * aw))]
                    ys_v, _ = np.nonzero(tile[:, :, 3] == 255)
                    if len(ys_v) > 0:
                        y_hi = int(ys_v.max())
                        y_lo = int(ys_v.min())
                        y_crown = y_lo + int((y_hi - y_lo) * 0.78)
                        crown = tile[y_crown : y_hi + 1]
                        is_ink_c = (crown[:, :, 3] == 255) & (crown[:, :, 0] == 27) & (crown[:, :, 1] == 22) & (crown[:, :, 2] == 19)
                        vis_c = crown[(crown[:, :, 3] == 255) & (~is_ink_c)]
                        if len(vis_c) > 0:
                            r_c = vis_c[:, 0].astype(np.int32)
                            g_c = vis_c[:, 1].astype(np.int32)
                            b_c = vis_c[:, 2].astype(np.int32)
                            skin_frac = float(np.mean((r_c > 165) & (g_c > 105) & (b_c < 145) & ((r_c - b_c) >= 35)))
                            if skin_frac > 0.45:
                                failing_items.append(f"sheet/{aid} north head crown over-skinned frac={skin_frac:.2f}")

    for pid, meta in manifest["modular"].items():
        with open(os.path.join(OUT_DIR, meta["part"]), "r", encoding="utf-8") as f:
            inspect_part_doc(f"modular/{pid}", json.load(f))

    for wid, meta in manifest["weapons"].items():
        with open(os.path.join(OUT_DIR, meta["part"]), "r", encoding="utf-8") as f:
            inspect_part_doc(f"weapon/{wid}", json.load(f), is_weapon=True)

    for bid, meta in manifest["busts"].items():
        with open(os.path.join(OUT_DIR, meta["part"]), "r", encoding="utf-8") as f:
            inspect_part_doc(f"bust/{bid}", json.load(f))

    print(
        f"[PIXEL HYGIENE AUDIT] atlases={totals['atlases']} tiles={totals['tiles']} | "
        f"nonBinA={totals['nonBinA']} transNZ={totals['transNZ']} "
        f"detachedIslands={totals['detachedIslands']} interiorHoles={totals['interiorHoles']} "
        f"interiorInkDots={totals['interiorInkDots']} straySpikes={totals['straySpikes']} | "
        f"maxSkinShadesHead={totals['maxSkinShadesHead']} maxUvErr={totals['maxUvStretchErr']:.5f} "
        f"maxPalColors={totals['maxPaletteColors']}"
    )
    if failing_items:
        for msg in failing_items[:30]:
            print(f"  [FAIL] {msg}")
        raise AssertionError(f"{len(failing_items)} hygiene assertions failed")
    print("[PIXEL HYGIENE AUDIT] ALL CHECKS PASSED (0 defects)")
    return totals


def main() -> None:
    p = argparse.ArgumentParser(description="Audit all Rig2D v4 atlases for pixel hygiene and faceless 1:1 quality.")
    p.add_argument("--stage1", action="store_true", help="Allow partial manifest counts for Stage 1 smoke check")
    args = p.parse_args()
    run_audit(stage1_only=args.stage1)


if __name__ == "__main__":
    main()
