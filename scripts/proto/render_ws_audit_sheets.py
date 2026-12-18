"""Render 9 zoomed 4x Nearest contact inspection sheets across every Rig2D v4 baked asset."""

from __future__ import annotations

import json
import os
import sys
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

from bake_colong_rig2d_v4 import (  # noqa: E402
    DIR_INDEX,
    DIRS_8,
    OUT_DIR,
    read_png_rgba_top_down,
    render_rig2d_pose_image,
    render_weapon_preview_tile,
)

AUDIT_OUT_DIR = r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\rig2d_ws_audit"


def tight_crop_td(rgba_td: np.ndarray, pad: int = 4, min_w: int = 36, min_h: int = 48) -> np.ndarray:
    """Tightly crop top-down RGBA around foreground pixels while keeping floor margin readable."""
    h, w, _ = rgba_td.shape
    ys, xs = np.nonzero(rgba_td[:, :, 3] > 0)
    if len(xs) == 0:
        return rgba_td[:min_h, :min_w].copy()
    x0 = max(0, int(xs.min()) - pad)
    x1 = min(w, int(xs.max()) + 1 + pad)
    y0 = max(0, int(ys.min()) - pad)
    y1 = min(h, int(ys.max()) + 1 + pad)
    cw, ch = x1 - x0, y1 - y0
    if cw < min_w:
        extra = min_w - cw
        x0 = max(0, x0 - extra // 2)
        x1 = min(w, x0 + min_w)
    if ch < min_h:
        extra = min_h - ch
        y0 = max(0, y0 - extra // 2)
        y1 = min(h, y0 + min_h)
    return np.ascontiguousarray(rgba_td[y0:y1, x0:x1])


def crop_part_tile_td(doc: dict[str, Any], tex_bu: np.ndarray, slot: str, dname: str, pose_key: str | None = None) -> np.ndarray:
    p = doc["parts"][slot]
    ang = p["poseOverrides"][pose_key][dname] if pose_key else p["angles"][dname]
    u0, v0, u1, v1 = ang["uv"]
    th, tw, _ = tex_bu.shape
    tx0, tx1 = int(round(u0 * tw)), int(round(u1 * tw))
    ty0, ty1 = int(round(v0 * th)), int(round(v1 * th))
    tile_bu = tex_bu[ty0:ty1, tx0:tx1]
    return np.ascontiguousarray(tile_bu[::-1])


def pack_grid_4x(cells: list[tuple[str, np.ndarray]], out_path: str, cols: int, scale: int = 4) -> None:
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    if not cells:
        return
    cw = max(120, max(im.shape[1] * scale + 16 for _, im in cells))
    ch = max(140, max(im.shape[0] * scale + 28 for _, im in cells))
    rows = (len(cells) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * cw, rows * ch), (46, 52, 58, 255))
    draw = ImageDraw.Draw(sheet)
    for idx, (label, arr_td) in enumerate(cells):
        r, c = idx // cols, idx % cols
        ox, oy = c * cw, r * ch
        draw.rectangle([ox + 2, oy + 2, ox + cw - 3, oy + ch - 3], outline=(74, 82, 92, 255), width=1)
        im = Image.fromarray(arr_td, "RGBA")
        im_z = im.resize((im.width * scale, im.height * scale), Image.Resampling.NEAREST)
        px = ox + (cw - im_z.width) // 2
        py = oy + 22 + ((ch - 26) - im_z.height) // 2
        sheet.paste(im_z, (px, py), im_z)
        draw.text((ox + 8, oy + 5), label[:34], fill=(238, 240, 244, 255))
    sheet.save(out_path)
    print(f"[SHEET 4x] Wrote {out_path} ({sheet.width}x{sheet.height}, {len(cells)} cells)")


def pack_rows_4x(
    rows_spec: list[tuple[str, list[tuple[str, np.ndarray]]]],
    out_path: str,
    scale: int = 4,
) -> None:
    """Pack named item rows (e.g. 1 outfit or sheet per row across directions) cleanly at 4x Nearest."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    if not rows_spec:
        return
    max_cols = max(len(items) for _, items in rows_spec)
    all_imgs = [im for _, items in rows_spec for _, im in items]
    cell_w = max(96, max(im.shape[1] * scale + 14 for im in all_imgs))
    cell_h = max(116, max(im.shape[0] * scale + 26 for im in all_imgs))
    label_w = 240
    total_w = label_w + max_cols * cell_w
    total_h = len(rows_spec) * cell_h
    canvas = Image.new("RGBA", (total_w, total_h), (44, 49, 56, 255))
    draw = ImageDraw.Draw(canvas)

    for r_idx, (row_title, items) in enumerate(rows_spec):
        ry = r_idx * cell_h
        bg = (40, 45, 52, 255) if r_idx % 2 == 0 else (50, 56, 64, 255)
        draw.rectangle([0, ry, total_w - 1, ry + cell_h - 1], fill=bg)
        draw.line([0, ry + cell_h - 1, total_w, ry + cell_h - 1], fill=(78, 86, 98, 255), width=1)
        draw.text((10, ry + cell_h // 2 - 8), row_title, fill=(246, 224, 172, 255))
        for c_idx, (sub_lbl, arr_td) in enumerate(items):
            ox = label_w + c_idx * cell_w
            im = Image.fromarray(arr_td, "RGBA")
            im_z = im.resize((im.width * scale, im.height * scale), Image.Resampling.NEAREST)
            px = ox + (cell_w - im_z.width) // 2
            py = ry + 20 + ((cell_h - 24) - im_z.height) // 2
            canvas.paste(im_z, (px, py), im_z)
            draw.text((ox + 6, ry + 4), sub_lbl, fill=(215, 222, 232, 255))
    canvas.save(out_path)
    print(f"[ROW SHEET 4x] Wrote {out_path} ({canvas.width}x{canvas.height}, {len(rows_spec)} rows)")


def render_all_9_sheets(out_dir: str = AUDIT_OUT_DIR) -> None:
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(OUT_DIR, "manifest.json"), "r", encoding="utf-8") as f:
        manifest = json.load(f)

    def load_part_and_tex(rel: str) -> tuple[dict[str, Any], np.ndarray]:
        with open(os.path.join(OUT_DIR, rel), "r", encoding="utf-8") as f:
            doc = json.load(f)
        tex_bu = np.ascontiguousarray(read_png_rgba_top_down(os.path.join(OUT_DIR, doc["atlas"]["image"]))[::-1])
        return doc, tex_bu

    # 01: Hero base parts across 8 dirs (both male & female base idle + zoomed head/torso tiles).
    rows_01: list[tuple[str, list[tuple[str, np.ndarray]]]] = []
    for aid, label in (("vo_mon_nam_ba026", "Hero Male (ba026)"), ("vo_mon_nu_dd001", "Hero Female (dd001)")):
        doc, tex_bu = load_part_and_tex(manifest["actors"][aid]["part"])
        idle_clip = "idle_relaxed_01" if aid == "vo_mon_nam_ba026" else "idle_relaxed_07"
        comp_items = [
            (d, tight_crop_td(render_rig2d_pose_image(aid, idle_clip, d, 0), pad=3, min_w=48, min_h=68))
            for d in DIRS_8
        ]
        rows_01.append((f"{label}\n8-dir Base", comp_items))
        head_items = [(f"head {d}", crop_part_tile_td(doc, tex_bu, "head", d)) for d in DIRS_8 if "head" in doc["parts"]]
        rows_01.append((f"{label}\nhead tiles", head_items))
        torso_items = [(f"torso {d}", crop_part_tile_td(doc, tex_bu, "torso", d)) for d in DIRS_8 if "torso" in doc["parts"]]
        rows_01.append((f"{label}\ntorso tiles", torso_items))
    pack_rows_4x(rows_01, os.path.join(out_dir, "01_hero_base_parts_4x.png"), scale=4)

    # 02: All 10 modular hair atlases (raw hair_front + hair_back S/E/N + composited hero S/N).
    hair_ids = sorted(k for k, v in manifest["modular"].items() if v["slot"] == "hair")
    rows_02: list[tuple[str, list[tuple[str, np.ndarray]]]] = []
    for hid in hair_ids:
        hmeta = manifest["modular"][hid]
        hdoc, htex_bu = load_part_and_tex(hmeta["part"])
        aid = "vo_mon_nu_dd001" if hmeta["gender"] == "female" else "vo_mon_nam_ba026"
        items: list[tuple[str, np.ndarray]] = [
            ("comp S", tight_crop_td(render_rig2d_pose_image(aid, "idle", "south", 0, hid, None), pad=3, min_w=48, min_h=68)),
            ("comp N", tight_crop_td(render_rig2d_pose_image(aid, "idle", "north", 0, hid, None), pad=3, min_w=48, min_h=68)),
        ]
        for sl in ("hair_front", "hair_back"):
            if sl in hdoc["parts"]:
                for d in ("south", "east", "north"):
                    if d in hdoc["parts"][sl]["angles"]:
                        items.append((f"{sl.replace('hair_','')} {d[0].upper()}", crop_part_tile_td(hdoc, htex_bu, sl, d)))
        rows_02.append((f"{hid}\n({hmeta['gender']})", items))
    pack_rows_4x(rows_02, os.path.join(out_dir, "02_all_10_hairs_4x.png"), scale=4)

    # 03 & 04: All 18 modular outfits (outfits 1..9 and 10..18).
    outfit_ids = sorted(k for k, v in manifest["modular"].items() if v["slot"] == "outfit")

    def build_outfit_rows(oids: list[str]) -> list[tuple[str, list[tuple[str, np.ndarray]]]]:
        out_rows: list[tuple[str, list[tuple[str, np.ndarray]]]] = []
        for oid in oids:
            ometa = manifest["modular"][oid]
            odoc, otex_bu = load_part_and_tex(ometa["part"])
            aid = "vo_mon_nu_dd001" if ometa["gender"] == "female" else "vo_mon_nam_ba026"
            items = [
                ("idle S", tight_crop_td(render_rig2d_pose_image(aid, "idle", "south", 0, None, oid), pad=3, min_w=48, min_h=68)),
                ("idle E", tight_crop_td(render_rig2d_pose_image(aid, "idle", "east", 0, None, oid), pad=3, min_w=48, min_h=68)),
                ("idle N", tight_crop_td(render_rig2d_pose_image(aid, "idle", "north", 0, None, oid), pad=3, min_w=48, min_h=68)),
                ("lotus SE", tight_crop_td(render_rig2d_pose_image(aid, "drill_noi_cong", "south-east", 0, None, oid), pad=3, min_w=48, min_h=68)),
            ]
            for sl in ("torso", "skirt_back", "outfit_hood"):
                if sl in odoc["parts"] and "south" in odoc["parts"][sl]["angles"]:
                    items.append((f"tile {sl}", crop_part_tile_td(odoc, otex_bu, sl, "south")))
            out_rows.append((f"{oid}\n({ometa['gender']})", items))
        return out_rows

    pack_rows_4x(build_outfit_rows(outfit_ids[:9]), os.path.join(out_dir, "03_all_18_outfits_a_4x.png"), scale=4)
    pack_rows_4x(build_outfit_rows(outfit_ids[9:]), os.path.join(out_dir, "04_all_18_outfits_b_4x.png"), scale=4)

    # 05: All 12 weapons across 8 dirs (5 combat + 7 tools).
    rows_05: list[tuple[str, list[tuple[str, np.ndarray]]]] = []
    for wid in sorted(manifest["weapons"].keys()):
        items = [(d, render_weapon_preview_tile(wid, d)) for d in ("south", "south-east", "east", "north-east", "north", "west")]
        rows_05.append((wid, items))
    pack_rows_4x(rows_05, os.path.join(out_dir, "05_all_12_weapons_4x.png"), scale=4)

    # 06, 07, 08: All 37 NPC/Mob/Boss whole-body sheets (S, E, N at 4x Nearest).
    sheet_ids = sorted(k for k, v in manifest["actors"].items() if v["kind"] == "sheet")

    def build_sheet_rows(sids: list[str]) -> list[tuple[str, list[tuple[str, np.ndarray]]]]:
        srows: list[tuple[str, list[tuple[str, np.ndarray]]]] = []
        for sid in sids:
            items: list[tuple[str, np.ndarray]] = []
            for d in ("south", "east", "north"):
                im_td = tight_crop_td(render_rig2d_pose_image(sid, "idle", d, 0), pad=3, min_w=48, min_h=64)
                items.append((f"idle {d}", im_td))
            with open(os.path.join(OUT_DIR, manifest["actors"][sid]["sheet"]), "r", encoding="utf-8") as f:
                sdoc = json.load(f)
            if "attack" in sdoc["clips"]:
                items.append(("attack SE", tight_crop_td(render_rig2d_pose_image(sid, "attack", "south-east", 0.4), pad=3, min_w=48, min_h=64)))
            elif "talk" in sdoc["clips"]:
                items.append(("talk S", tight_crop_td(render_rig2d_pose_image(sid, "talk", "south", 0.4), pad=3, min_w=48, min_h=64)))
            elif "hurt_colong_b1" in sdoc["clips"]:
                items.append(("hurt_b1 SE", tight_crop_td(render_rig2d_pose_image(sid, "hurt_colong_b1", "south-east", 0.4), pad=3, min_w=48, min_h=64)))
            srows.append((sid, items))
        return srows

    pack_rows_4x(build_sheet_rows(sheet_ids[:13]), os.path.join(out_dir, "06_all_37_sheets_a_4x.png"), scale=4)
    pack_rows_4x(build_sheet_rows(sheet_ids[13:26]), os.path.join(out_dir, "07_all_37_sheets_b_4x.png"), scale=4)
    pack_rows_4x(build_sheet_rows(sheet_ids[26:]), os.path.join(out_dir, "08_all_37_sheets_c_4x.png"), scale=4)

    # 09: Hero stress poses + DTD stations + lotus ba007 + Creation 176px parity.
    def box96(arr_td: np.ndarray) -> np.ndarray:
        return tight_crop_td(arr_td, pad=6, min_w=64, min_h=76)

    cells_09: list[tuple[str, np.ndarray]] = [
        ("idle M (ba010+ba007) S", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "idle", "south", 0, "hair_ba010", "outfit_ba007"))),
        ("idle M (ba004) E", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "idle", "east", 0, "hair_ba010", "outfit_ba004"))),
        ("idle F (dd001+da004) S", box96(render_rig2d_pose_image("vo_mon_nu_dd001", "idle", "south", 0, "hair_da004", "outfit_da004"))),
        ("idle F (dd001+da004) E", box96(render_rig2d_pose_image("vo_mon_nu_dd001", "idle", "east", 0, "hair_da004", "outfit_da004"))),
        ("run M (ba010+ba007) E", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "run", "east", 0.35, "hair_ba010", "outfit_ba007"))),
        ("art_y_thuat [N] ba007", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "art_y_thuat", "north", 0.5, "hair_ba010", "outfit_ba007"))),
        ("art_doc_thuat [N] ba007", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "art_doc_thuat", "north", 0.5, "hair_ba010", "outfit_ba007"))),
        ("drill_nhan_nhi_cong [S]", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "drill_nhan_nhi_cong", "south", 0.5, "hair_ba010", "outfit_ba020"))),
        ("art_cam_nghe [S] flute", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "art_cam_nghe", "south", 0.4, "hair_ba018", "outfit_ba018", "wp_flute"))),
        ("art_ky_nghe [E]", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "art_ky_nghe", "east", 0.5, "hair_ba018", "outfit_ba018"))),
        ("rest_enter [S] (0.5)", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "rest_enter", "south", 0.5, "hair_ba007", "outfit_ba007"))),
        ("rest [S] ba007", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "rest", "south", 0.0, "hair_ba007", "outfit_ba007"))),
        ("lotus ba007 [SE]", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "drill_noi_cong", "south-east", 0.0, "hair_ba007", "outfit_ba007"))),
        ("drill_doc_sach [S] book", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "drill_doc_sach", "south", 0.5, "hair_ba018", "outfit_ba018", None, False, "wp_open_book"))),
        ("art_cong_tuong [S] tools", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "art_cong_tuong", "south", 0.0, "hair_ba018", "outfit_ba018", "wp_hammer", False, "wp_blade_blank"))),
        ("drill_weapon_kiem [S] .2", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "drill_weapon_kiem", "south", 0.2, "hair_ba018", "outfit_ba018", "wp2001a_sword"))),
        ("drill_weapon_kiem [S] .4", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "drill_weapon_kiem", "south", 0.4, "hair_ba018", "outfit_ba018", "wp2001a_sword"))),
        ("die prone F [E]", box96(render_rig2d_pose_image("vo_mon_nu_dd001", "die", "east", 1.0, "hair_da004", "outfit_da004"))),
        ("bust 176 M (ba020)", box96(render_rig2d_pose_image("vo_mon_nam_ba026", "idle_relaxed_01", "south", 0, "hair_ba007", "outfit_ba020", None, True))),
        ("bust 176 F (da004)", box96(render_rig2d_pose_image("vo_mon_nu_dd001", "idle_relaxed_07", "south", 0, "hair_da004", "outfit_da004", None, True))),
    ]
    pack_grid_4x(cells_09, os.path.join(out_dir, "09_hero_poses_stress_4x.png"), cols=5, scale=4)


if __name__ == "__main__":
    render_all_9_sheets()
