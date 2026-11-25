"""Authentic Co Long 1:1 Unity 6.3 Skill Preview Renderer & GIF Assembler.

Reusable pipeline for all 5 sects / 19 Heart Methods (0 edits to src/** or public/**).
Steps:
  1. Invokes Unity 6.3 -batchmode (GPU active, no -nographics) -> BakeCoLongSkillPreview.RunFromCli
     which plays exact TimelineAsset AnimationClips + AssetBundles/effects prefabs on bare-handed ba026
     + dark training dummy at (0, 0, 2.2) with @vfx-auditor's BiRP shader remapper.
  2. Builds either a 2-skill visual quality gate sheet (--stage gate) or final slot-grouped
     animated preview GIFs (< 1.5 MB each, 12-14 FPS) + 12-skill keyframe proof sheet (--stage assemble).
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(os.environ.get("CLOUD_REPO_ROOT", r"e:\HiepKhachHanh"))
BUNDLES_DIR = Path(
    os.environ.get(
        "WUXIA_BUNDLES_DIR",
        r"E:\AS555\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\AssetBundles",
    )
)
UNITY_EXE = Path(
    os.environ.get(
        "WUXIA_UNITY_EXE",
        r"C:\Program Files\Unity\Hub\Editor\6000.3.27f1\Editor\Unity.exe",
    )
)
UNITY_PROJECT = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "unity-scratch"
WORK_DIR = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "_colong_skill_preview"
TRACKS_JSON = Path(os.environ.get("COLONG_TRACKS_JSON", str(WORK_DIR / "shaolin_selected_tracks.json")))
FRAMES_DIR = WORK_DIR / "frames"
SCRATCH_OUT = Path(
    os.environ.get(
        "COLONG_PREVIEW_OUT_DIR",
        r"C:\Users\hnkm0\.gemini\antigravity\brain\964573dc-73b5-4539-ba34-7efdb8856add\scratch",
    )
)

GIF_W = 640
GIF_H = 340
HEADER_H = 44
PANEL_W = 320
PANEL_H = GIF_H - HEADER_H
MAX_GIF_BYTES = 1_450_000


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
    ]
    for fp in candidates:
        if Path(fp).is_file():
            return ImageFont.truetype(fp, size=size)
    return ImageFont.load_default()


def run_unity_render(
    only_skills: str = "",
    tracks_json: Path | None = None,
    frames_subdir: str = "frames",
    weapon_bundle: str = "character",
    weapon_prefab: str = "",
    weapon_bone: str = "ha_Hand_R",
    weapon_pos: str = "0,0,0",
    weapon_euler: str = "0,0,0",
    weapon_scale: str = "1,1,1",
    weapon_prefab_l: str = "",
    weapon_bone_l: str = "ha_Hand_L",
) -> None:
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    tj = tracks_json or TRACKS_JSON
    log_path = WORK_DIR / ("preview_gate.log" if only_skills else f"preview_{frames_subdir}.log")
    done_path = WORK_DIR / "preview_render.done"
    if done_path.is_file():
        done_path.unlink()

    cmd = [
        str(UNITY_EXE),
        "-batchmode",
        "-projectPath",
        str(UNITY_PROJECT),
        "-executeMethod",
        "BakeCoLongSkillPreview.RunFromCli",
        "-wuxiaBundlesDir",
        str(BUNDLES_DIR),
        "-colongWorkDir",
        str(WORK_DIR),
        "-tracksJson",
        str(tj),
        "-framesSubdir",
        frames_subdir,
        "-logFile",
        str(log_path),
    ]
    if only_skills:
        cmd.extend(["-onlySkills", only_skills])
    if weapon_prefab:
        cmd.extend([
            "-weaponBundle", weapon_bundle,
            "-weaponPrefab", weapon_prefab,
            "-weaponBone", weapon_bone,
            "-weaponPos", weapon_pos,
            "-weaponEuler", weapon_euler,
            "-weaponScale", weapon_scale,
        ])
    if weapon_prefab_l:
        cmd.extend(["-weaponPrefabL", weapon_prefab_l, "-weaponBoneL", weapon_bone_l])

    print(f"[UNITY] Launching Unity 6.3 GPU batchmode (only='{only_skills or 'ALL'}', weapon='{weapon_prefab or 'bare-handed'}')...")
    proc = subprocess.run(cmd, check=False)
    done_val = done_path.read_text(encoding="utf-8").strip() if done_path.is_file() else "missing"
    print(f"[UNITY] Exited rc={proc.returncode} done={done_val}")

    if log_path.is_file():
        lines = log_path.read_text(encoding="utf-8", errors="replace").splitlines()
        for ln in lines:
            if any(k in ln for k in ("COLONG_", "error CS", "Shader error", "Exception", "COMPILATION")):
                print("  ", ln)

    if proc.returncode != 0 or done_val != "0":
        tail = "\n".join(log_path.read_text(encoding="utf-8", errors="replace").splitlines()[-40:]) if log_path.is_file() else ""
        raise RuntimeError(f"Unity preview render failed (rc={proc.returncode}, done={done_val}):\n{tail}")


def list_skill_frames(timeline_name: str, frames_root: Path | None = None) -> list[Path]:
    d = (frames_root or FRAMES_DIR) / timeline_name
    if not d.is_dir():
        return []
    return sorted(d.glob("f_*.png"))


def fit_panel(img: Image.Image, target_w: int, target_h: int) -> Image.Image:
    """Center-crops and resizes a 540x380 render cleanly into target_w x target_h."""
    src_w, src_h = img.size
    src_ar = src_w / src_h
    dst_ar = target_w / target_h
    if src_ar > dst_ar:
        new_w = int(round(src_h * dst_ar))
        x0 = (src_w - new_w) // 2
        img = img.crop((x0, 0, x0 + new_w, src_h))
    else:
        new_h = int(round(src_w / dst_ar))
        y0 = (src_h - new_h) // 2
        img = img.crop((0, y0, src_w, y0 + new_h))
    return img.resize((target_w, target_h), Image.Resampling.LANCZOS)


def build_gate_sheet() -> Path:
    """Builds an 8-panel visual quality gate sheet for gl_skill_empty_086 and gl_skill_empty_025."""
    SCRATCH_OUT.mkdir(parents=True, exist_ok=True)
    rows = [
        ("gl_skill_empty_086", "CHÍNH DƯƠNG PHẬT THỦ (086)", [22, 36, 126, 134]),
        ("gl_skill_empty_025", "THIẾT SƠN KHÁO (025)", [6, 10, 12, 20]),
    ]
    cell_w, cell_h = 360, 254
    pad = 10
    head_h = 34
    sheet_w = pad * 5 + cell_w * 4
    sheet_h = head_h + pad * 3 + (cell_h + 24) * 2
    sheet = Image.new("RGB", (sheet_w, sheet_h), (12, 16, 24))
    draw = ImageDraw.Draw(sheet)
    f_head = load_font(15, bold=True)
    f_lbl = load_font(12, bold=True)

    title = "VISUAL QUALITY GATE — AUTHENTIC CO LONG UNITY 6.3 RENDER (086 + 025)"
    tb = draw.textbbox((0, 0), title, font=f_head)
    draw.text(((sheet_w - (tb[2] - tb[0])) // 2, 8), title, font=f_head, fill=(248, 212, 98))

    for r_idx, (tn, label, picks) in enumerate(rows):
        frames = list_skill_frames(tn)
        if not frames:
            raise FileNotFoundError(f"No rendered frames for {tn}")
        y_top = head_h + pad + r_idx * (cell_h + 24 + pad)
        for c_idx, f_num in enumerate(picks):
            idx = min(len(frames) - 1, max(0, f_num))
            im = Image.open(frames[idx]).convert("RGB").resize((cell_w, cell_h), Image.Resampling.LANCZOS)
            x_left = pad + c_idx * (cell_w + pad)
            sheet.paste(im, (x_left, y_top))
            draw.rectangle([x_left - 1, y_top - 1, x_left + cell_w, y_top + cell_h], outline=(76, 92, 118), width=1)
            cap = f"{label} | f={idx:03d} ({idx / 24.0:.2f}s)"
            draw.text((x_left + 4, y_top + cell_h + 4), cap, font=f_lbl, fill=(230, 238, 248))

    out_path = SCRATCH_OUT / "colong_gate_086_025_proof.png"
    sheet.save(out_path, optimize=True)
    print(f"[GATE_SHEET] Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")
    return out_path


def draw_dual_header(title: str, tag_a: str, desc_a: str, tag_b: str, desc_b: str) -> Image.Image:
    bar = Image.new("RGB", (GIF_W, HEADER_H), (13, 18, 28))
    d = ImageDraw.Draw(bar)
    f_title = load_font(12, bold=True)
    f_pill = load_font(10, bold=True)
    f_sub = load_font(11, bold=False)

    d.rectangle([0, 0, GIF_W - 1, 20], fill=(16, 22, 34))
    tb = d.textbbox((0, 0), title, font=f_title)
    d.text(((GIF_W - (tb[2] - tb[0])) // 2, 2), title, font=f_title, fill=(248, 212, 98))
    d.line([(0, 20), (GIF_W, 20)], fill=(54, 68, 92), width=1)

    d.rectangle([0, 21, 319, 42], fill=(19, 25, 38))
    d.rectangle([321, 21, GIF_W - 1, 42], fill=(17, 24, 36))

    d.rounded_rectangle([5, 23, 52, 39], radius=3, fill=(214, 152, 32))
    d.text((10, 24), tag_a, font=f_pill, fill=(14, 18, 26))
    d.text((57, 24), desc_a, font=f_sub, fill=(240, 244, 252))

    d.rounded_rectangle([326, 23, 373, 39], radius=3, fill=(46, 178, 206))
    d.text((331, 24), tag_b, font=f_pill, fill=(10, 18, 26))
    d.text((378, 24), desc_b, font=f_sub, fill=(235, 244, 252))

    d.rectangle([319, 21, 320, 43], fill=(190, 148, 56))
    d.line([(0, 43), (GIF_W, 43)], fill=(190, 148, 56), width=1)
    return bar


def draw_single_header(title: str, tag: str, desc: str, width: int) -> Image.Image:
    bar = Image.new("RGB", (width, HEADER_H), (13, 18, 28))
    d = ImageDraw.Draw(bar)
    f_title = load_font(12, bold=True)
    f_pill = load_font(10, bold=True)
    f_sub = load_font(11, bold=False)

    d.rectangle([0, 0, width - 1, 20], fill=(16, 22, 34))
    tb = d.textbbox((0, 0), title, font=f_title)
    d.text(((width - (tb[2] - tb[0])) // 2, 2), title, font=f_title, fill=(248, 212, 98))
    d.line([(0, 20), (width, 20)], fill=(54, 68, 92), width=1)

    d.rounded_rectangle([8, 23, 62, 39], radius=3, fill=(214, 152, 32))
    d.text((14, 24), tag, font=f_pill, fill=(14, 18, 26))
    d.text((68, 24), desc, font=f_sub, fill=(240, 244, 252))
    d.line([(0, 43), (width, 43)], fill=(190, 148, 56), width=1)
    return bar


def draw_live_badge(canvas: Image.Image, x0: int, text: str, accent: tuple[int, int, int]) -> None:
    d = ImageDraw.Draw(canvas)
    f_badge = load_font(10, bold=True)
    tb = d.textbbox((0, 0), text, font=f_badge)
    bw = min(306, (tb[2] - tb[0]) + 14)
    y0 = canvas.height - 20
    d.rounded_rectangle([x0 + 6, y0, x0 + 6 + bw, canvas.height - 4], radius=3, fill=(11, 15, 22), outline=accent, width=1)
    d.text((x0 + 13, y0 + 2), text, font=f_badge, fill=(242, 245, 250))


def sample_sequence(entries: list[tuple[str, int, int, int]]) -> list[tuple[Path, str]]:
    """Builds a frame path + live label sequence from (timelineName, fStart, fEndExcl, step) tuples."""
    seq: list[tuple[Path, str]] = []
    for tn, f0, f1, step in entries:
        frames = list_skill_frames(tn)
        if not frames:
            raise FileNotFoundError(f"Missing rendered frames for {tn}")
        hi = min(len(frames), f1 if f1 > 0 else len(frames))
        for idx in range(f0, hi, max(1, step)):
            seq.append((frames[idx], f"{tn} | {idx / 24.0:.2f}s"))
    return seq


def resample_list(seq: list[tuple[Path, str]], target_len: int) -> list[tuple[Path, str]]:
    if len(seq) == target_len or len(seq) == 0:
        return seq
    out: list[tuple[Path, str]] = []
    for i in range(target_len):
        u = i / max(1, target_len - 1)
        idx = int(round(u * (len(seq) - 1)))
        out.append(seq[idx])
    return out


def save_optimized_gif(
    frames: list[Image.Image],
    out_path: Path,
    fps: int = 12,
    max_bytes: int = MAX_GIF_BYTES,
    disposal: int = 1,
    end_hold_ms: int = 350,
) -> int:
    frame_ms = int(round(1000.0 / fps))
    durations = [frame_ms] * len(frames)
    if len(durations) > 1 and end_hold_ms > 0:
        durations[-1] = end_hold_ms

    w, h = frames[0].size
    step = max(1, len(frames) // 10)
    sample = frames[::step][:10]
    strip = Image.new("RGB", (w, h * len(sample)))
    for i, fr in enumerate(sample):
        strip.paste(fr, (0, i * h))

    for n_colors in (128, 96, 72, 56, 44, 36):
        pal = strip.quantize(colors=n_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        q_frames = [fr.quantize(palette=pal, dither=Image.Dither.NONE) for fr in frames]
        q_frames[0].save(
            out_path,
            save_all=True,
            append_images=q_frames[1:],
            duration=durations,
            loop=0,
            optimize=True,
            disposal=disposal,
        )
        sz = out_path.stat().st_size
        if sz <= max_bytes:
            print(f"[GIF_OK] {out_path.name}: {len(frames)}f @ {fps}fps, {n_colors}c, disp={disposal}, {sz / 1024:.1f} KB")
            return sz
    sz = out_path.stat().st_size
    print(f"[GIF_WARN] {out_path.name}: {sz / 1024:.1f} KB (over {max_bytes / 1024:.0f} KB cap)")
    return sz


def build_dual_gif(
    out_name: str,
    title: str,
    tag_a: str,
    desc_a: str,
    seq_a_spec: list[tuple[str, int, int, int]],
    tag_b: str,
    desc_b: str,
    seq_b_spec: list[tuple[str, int, int, int]],
    n_frames: int,
    fps: int = 12,
) -> Path:
    header = draw_dual_header(title, tag_a, desc_a, tag_b, desc_b)
    seq_a = resample_list(sample_sequence(seq_a_spec), n_frames)
    seq_b = resample_list(sample_sequence(seq_b_spec), n_frames)

    composed: list[Image.Image] = []
    for (pa, la), (pb, lb) in zip(seq_a, seq_b):
        im_a = fit_panel(Image.open(pa).convert("RGB"), PANEL_W, PANEL_H)
        im_b = fit_panel(Image.open(pb).convert("RGB"), PANEL_W, PANEL_H)
        canvas = Image.new("RGB", (GIF_W, GIF_H), (21, 26, 34))
        canvas.paste(header, (0, 0))
        canvas.paste(im_a, (0, HEADER_H))
        canvas.paste(im_b, (PANEL_W, HEADER_H))
        d = ImageDraw.Draw(canvas)
        d.rectangle([319, HEADER_H, 320, GIF_H - 1], fill=(78, 88, 106))
        draw_live_badge(canvas, 0, la, (214, 152, 32))
        draw_live_badge(canvas, PANEL_W, lb, (46, 178, 206))
        composed.append(canvas)

    out_path = SCRATCH_OUT / out_name
    save_optimized_gif(composed, out_path, fps=fps)
    return out_path


def build_solo_gif(
    out_name: str,
    title: str,
    tag: str,
    desc: str,
    seq_spec: list[tuple[str, int, int, int]],
    fps: int = 12,
) -> Path:
    w, h = 540, 380 + HEADER_H
    header = draw_single_header(title, tag, desc, w)
    seq = sample_sequence(seq_spec)
    composed: list[Image.Image] = []
    for p, lbl in seq:
        im = Image.open(p).convert("RGB").resize((540, 380), Image.Resampling.LANCZOS)
        canvas = Image.new("RGB", (w, h), (21, 26, 34))
        canvas.paste(header, (0, 0))
        canvas.paste(im, (0, HEADER_H))
        draw_live_badge(canvas, 0, lbl, (214, 152, 32))
        composed.append(canvas)

    out_path = SCRATCH_OUT / out_name
    save_optimized_gif(composed, out_path, fps=fps)
    return out_path


def build_all12_proof_sheet() -> Path:
    """Builds a high-res 4x3 keyframe proof sheet covering all 12 authentic Co Long Shaolin skills."""
    picks: list[tuple[str, str, int]] = [
        ("gl_skill_empty_100", "[1] La Hán Phục Hổ Quyền (100)", 38),
        ("gl_skill_empty_133", "[1] Kim Cang Chính Kích (133)", 10),
        ("gl_skill_empty_134", "[1] Kim Cang Câu Quyền (134)", 10),
        ("gl_skill_empty_114", "[2] Đại Thủ Ấn (114 · Hand_02_b)", 21),
        ("gl_skill_empty_097", "[2] Chu Sa Phật Chưởng (097 · Vạn Tự)", 38),
        ("gl_skill_empty_025", "[2] Thiết Sơn Kháo (025)", 11),
        ("gl_skill_buff_017", "[3] Thiết Bố Sam (buff_017)", 18),
        ("gl_skill_buff_008", "[3] Vạn Phật Kim Sơn (buff_008)", 23),
        ("gl_skill_empty_039", "[3] Thiên Lạc Kim Bằng (039 · Crater)", 55),
        ("gl_skill_empty_086", "[4] Chính Dương Phật Thủ (086 · Giant Palm)", 131),
        ("gl_skill_buff_018", "[4] Bồ Tát Hạ Phàm (buff_018)", 45),
        ("gl_skill_buff_011", "[4B] Hung Thần Tuế Phá / Sonar (buff_011)", 24),
    ]
    cw, ch = 360, 254
    pad = 10
    head_h = 36
    cols, rows = 3, 4
    sw = pad * (cols + 1) + cw * cols
    sh = head_h + pad * (rows + 1) + (ch + 24) * rows
    sheet = Image.new("RGB", (sw, sh), (10, 14, 21))
    d = ImageDraw.Draw(sheet)
    f_head = load_font(16, bold=True)
    f_lbl = load_font(12, bold=True)

    title = "THIẾU LÂM — 12 CHIÊU THỨC CỔ LONG 1:1 (REAL UNITY VFX + ANIMATION SYNC)"
    tb = d.textbbox((0, 0), title, font=f_head)
    d.text(((sw - (tb[2] - tb[0])) // 2, 8), title, font=f_head, fill=(248, 212, 98))

    for i, (tn, lbl, fnum) in enumerate(picks):
        frames = list_skill_frames(tn)
        if not frames:
            continue
        idx = min(len(frames) - 1, fnum)
        im = Image.open(frames[idx]).convert("RGB").resize((cw, ch), Image.Resampling.LANCZOS)
        r = i // cols
        c = i % cols
        x = pad + c * (cw + pad)
        y = head_h + pad + r * (ch + 24 + pad)
        sheet.paste(im, (x, y))
        d.rectangle([x - 1, y - 1, x + cw, y + ch], outline=(78, 94, 120), width=1)
        d.text((x + 4, y + ch + 4), f"{lbl} @ {idx / 24.0:.2f}s", font=f_lbl, fill=(235, 242, 252))

    out_path = SCRATCH_OUT / "colong_tl_all12_proof_sheet.png"
    sheet.save(out_path, optimize=True)
    print(f"[SHEET_OK] {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")
    return out_path


def assemble_all_gifs() -> None:
    SCRATCH_OUT.mkdir(parents=True, exist_ok=True)
    # 1. Slot 1 Auto Fist: 100 (La Han Phuc Ho Quyen) vs 133 -> 134 fast combo
    build_dual_gif(
        "colong_tl_slot1_auto.gif",
        "SLOT [1] QUYỀN CƠ BẢN — CỔ LONG 1:1 (THỰC TẾ UNITY VFX)",
        "OPT-1A",
        "100 La Hán Phục Hổ Quyền (16 VFX)",
        [("gl_skill_empty_100", 0, 66, 2)],
        "OPT-1B",
        "133 Chính Kích → 134 Câu Quyền",
        [("gl_skill_empty_133", 0, 28, 2), ("gl_skill_empty_134", 0, 30, 2)],
        n_frames=32,
        fps=12,
    )
    # 2. Slot 2 Special Buddha Palm: 114 (Dai Thu An) vs 097 (Chu Sa Phat Chuong)
    build_dual_gif(
        "colong_tl_slot2_special.gif",
        "SLOT [2] PHẬT CHƯỞNG ĐẶC KỸ — CỔ LONG 1:1 (3D PALM VFX)",
        "OPT-2A",
        "114 Đại Thủ Ấn (3D Hand_02_b)",
        [("gl_skill_empty_114", 0, 44, 2)],
        "OPT-2B",
        "097 Chu Sa Chưởng (Hand_02 + Vạn Tự)",
        [("gl_skill_empty_097", 0, 62, 2)],
        n_frames=30,
        fps=12,
    )
    # 3. Slot 2B / 3 Bonus Melee Slams: 025 (Thiet Son Khao) vs 039 (Thien Lac Kim Bang)
    build_dual_gif(
        "colong_tl_slot2b_025_vs_039.gif",
        "LỰA CHỌN THÊM [2]/[3] — HÚC VAI & ĐẠP ĐẤT CỔ LONG 1:1",
        "OPT-A",
        "025 Thiết Sơn Kháo (Húc Vai)",
        [("gl_skill_empty_025", 0, 48, 2)],
        "OPT-B",
        "039 Thiên Lạc Kim Bằng (Giáng Chấn)",
        [("gl_skill_empty_039", 0, 77, 2)],
        n_frames=30,
        fps=12,
    )
    # 4. Slot 3 Agile / Ward: buff_017 (Thiet Bo Sam) vs buff_008 (Van Phat Kim Son)
    build_dual_gif(
        "colong_tl_slot3_agile.gif",
        "SLOT [3] HỘ THỂ / THÂN PHÁP — CỔ LONG 1:1",
        "OPT-3A",
        "buff_017 Thiết Bố Sam (Pháp Trận Kim)",
        [("gl_skill_buff_017", 0, 40, 2)],
        "OPT-3B",
        "buff_008 Vạn Phật Kim Sơn (Thiên Cân)",
        [("gl_skill_buff_008", 0, 38, 2)],
        n_frames=24,
        fps=12,
    )
    # 5. Slot 4 Ultimate: 086 (Chinh Duong Phat Thu, trim static middle 086b hold) vs buff_018 (Bo Tat Ha Pham)
    build_dual_gif(
        "colong_tl_slot4_ultimate.gif",
        "SLOT [4] TUYỆT KỸ — CỔ LONG 1:1 (CHÍNH DƯƠNG PHẬT THỦ / BỒ TÁT)",
        "OPT-4A",
        "086 Chính Dương Phật Thủ (3D Palm)",
        [("gl_skill_empty_086", 0, 74, 3), ("gl_skill_empty_086", 116, 168, 2)],
        "OPT-4B",
        "buff_018 Bồ Tát Hạ Phàm (Kim Quang)",
        [("gl_skill_buff_018", 0, 78, 2)],
        n_frames=38,
        fps=12,
    )
    # 6. Slot 4B Bonus: buff_011 (Su Tu Hong / Hung Than Tue Pha)
    build_solo_gif(
        "colong_tl_slot4b_su_tu_hong.gif",
        "SLOT [4B] SƯ TỬ HỐNG / HUNG THẦN TUẾ PHÁ — CỔ LONG 1:1",
        "OPT-4C",
        "gl_skill_buff_011 (2.00s · Sóng Âm Tỏa Tròn)",
        [("gl_skill_buff_011", 0, 52, 2)],
        fps=12,
    )
    build_all12_proof_sheet()


def assemble_thanphap_and_086_vantu() -> None:
    """Assembles the 2 Thân Pháp side-by-side GIFs, solo 086 Chữ Vạn GIF, and 4-panel proof PNG."""
    SCRATCH_OUT.mkdir(parents=True, exist_ok=True)
    # 1. Than Phap A: battlemediummove_empty01 (Khinh Cong Trung Bo) vs gl_skill_empty_102 (Manh Ho Phoc Tho)
    build_dual_gif(
        "colong_tl_slot3_thanphap_a.gif",
        "SLOT [3] THÂN PHÁP / KHINH CÔNG (NHÓM A) — CỔ LONG 1:1",
        "TP-3A",
        "battlemediummove_empty01 (Khinh Công 3m)",
        [("battlemediummove_empty01", 0, 44, 1)],
        "TP-3B",
        "102 Mãnh Hổ Phốc Thố (19 VFX Cát Vàng)",
        [("gl_skill_empty_102", 0, 56, 2)],
        n_frames=28,
        fps=12,
    )
    # 2. Than Phap B: gl_skill_buff_006 (Xung Trang) vs gl_skill_buff_013 (Dap Hoa Xoay Gio)
    build_dual_gif(
        "colong_tl_slot3_thanphap_b.gif",
        "SLOT [3] THÂN PHÁP / KHINH CÔNG (NHÓM B) — CỔ LONG 1:1",
        "TP-3C",
        "buff_006 Xung Tràng (Lao Húc 11 VFX)",
        [("gl_skill_buff_006", 0, 44, 1)],
        "TP-3D",
        "buff_013 Đạp Hỏa Xoáy Gió (16 VFX Khe Nứt)",
        [("gl_skill_buff_013", 0, 54, 2)],
        n_frames=28,
        fps=12,
    )
    # 3. Solo 086 Chinh Duong Phat Thu with unmistakable slow-paced Chu Van (swastika_y f=18..42) -> Giant Palms (f=118..162)
    f086 = list_skill_frames("gl_skill_empty_086")
    if not f086:
        raise FileNotFoundError("Missing frames for gl_skill_empty_086")
    w, h = 540, 380 + HEADER_H
    header = draw_single_header(
        "SLOT [4] CHÍNH DƯƠNG PHẬT THỦ (086) — CHỮ VẠN (卍) + PHẬT CHƯỞNG 3D",
        "086 · 1:1",
        "swastika_y (0.92s) → Tụ Khí → Song Chưởng 3D + Nứt Đất",
        w,
    )
    seq_086: list[tuple[int, str]] = []
    # Smooth 1:1 pace through swastika_y appearance (f=16..40, step 1 -> ~2.0s clear visibility @ 12fps!)
    for idx in range(16, 41, 1):
        tag = "086a · CHỮ VẠN (swastika_y 卍)" if 21 <= idx <= 35 else "086a · Tụ Khí Kim Quang"
        seq_086.append((idx, f"{tag} | {idx / 24.0:.2f}s"))
    # Straight into explosive 086c Giant Moving 3D Buddha Palms + Golden Ground Cracks!
    for idx in range(118, min(len(f086), 164), 2):
        tag = "086c · SONG PHẬT CHƯỞNG 3D" if idx <= 133 else "086c · NỨT ĐẤT KIM QUANG"
        seq_086.append((idx, f"{tag} | {idx / 24.0:.2f}s"))

    composed_086: list[Image.Image] = []
    for idx, lbl in seq_086:
        im = Image.open(f086[min(len(f086) - 1, idx)]).convert("RGB").resize((540, 380), Image.Resampling.LANCZOS)
        canvas = Image.new("RGB", (w, h), (21, 26, 34))
        canvas.paste(header, (0, 0))
        canvas.paste(im, (0, HEADER_H))
        draw_live_badge(canvas, 0, lbl, (214, 152, 32))
        composed_086.append(canvas)
    save_optimized_gif(composed_086, SCRATCH_OUT / "colong_tl_086_vantu_clear.gif", fps=12)

    # 4. Crisp 4-panel Than Phap proof PNG (2x2 grid)
    picks = [
        ("battlemediummove_empty01", "TP-3A · Khinh Công Trung Bộ (battlemediummove_empty01)", 18),
        ("gl_skill_empty_102", "TP-3B · Mãnh Hổ Phốc Thố (gl_skill_empty_102 · 19 VFX)", 31),
        ("gl_skill_buff_006", "TP-3C · Xung Tràng Lao Húc (gl_skill_buff_006 · 11 VFX)", 22),
        ("gl_skill_buff_013", "TP-3D · Đạp Hỏa Xoáy Gió (gl_skill_buff_013 · 16 VFX)", 26),
    ]
    cw, ch = 460, 324
    pad = 12
    head_h = 36
    sw = pad * 3 + cw * 2
    sh = head_h + pad * 3 + (ch + 24) * 2
    sheet = Image.new("RGB", (sw, sh), (10, 14, 21))
    d = ImageDraw.Draw(sheet)
    f_head = load_font(16, bold=True)
    f_lbl = load_font(12, bold=True)

    title = "THIẾU LÂM SLOT [3] — 4 CHIÊU THÂN PHÁP / KHINH CÔNG THỰC TẾ CỔ LONG 1:1"
    tb = d.textbbox((0, 0), title, font=f_head)
    d.text(((sw - (tb[2] - tb[0])) // 2, 8), title, font=f_head, fill=(248, 212, 98))

    for i, (tn, lbl, fnum) in enumerate(picks):
        fs = list_skill_frames(tn)
        idx = min(len(fs) - 1, fnum)
        im = Image.open(fs[idx]).convert("RGB").resize((cw, ch), Image.Resampling.LANCZOS)
        r = i // 2
        c = i % 2
        x = pad + c * (cw + pad)
        y = head_h + pad + r * (ch + 24 + pad)
        sheet.paste(im, (x, y))
        d.rectangle([x - 1, y - 1, x + cw, y + ch], outline=(78, 94, 120), width=1)
        d.text((x + 4, y + ch + 4), f"{lbl} @ {idx / 24.0:.2f}s", font=f_lbl, fill=(235, 242, 252))

    proof_path = SCRATCH_OUT / "colong_tl_thanphap_proof.png"
    sheet.save(proof_path, optimize=True)
    print(f"[THANPHAP_PROOF] {proof_path} ({proof_path.stat().st_size / 1024:.1f} KB)")


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--stage", choices=("gate", "unity", "assemble", "thanphap", "all"), required=True)
    p.add_argument("--only", default="", help="Comma-separated timeline names for Unity render")
    p.add_argument("--tracks-json", default="", help="Override path to tracks JSON")
    p.add_argument("--frames-subdir", default="frames", help="Subdirectory under work dir for frames")
    p.add_argument("--weapon-bundle", default="character")
    p.add_argument("--weapon-prefab", default="")
    p.add_argument("--weapon-bone", default="ha_Hand_R")
    p.add_argument("--weapon-pos", default="0,0,0")
    p.add_argument("--weapon-euler", default="0,0,0")
    p.add_argument("--weapon-scale", default="1,1,1")
    p.add_argument("--weapon-prefab-l", default="")
    p.add_argument("--weapon-bone-l", default="ha_Hand_L")
    args = p.parse_args()

    tj = Path(args.tracks_json) if args.tracks_json else None
    unity_kw = dict(
        tracks_json=tj,
        frames_subdir=args.frames_subdir,
        weapon_bundle=args.weapon_bundle,
        weapon_prefab=args.weapon_prefab,
        weapon_bone=args.weapon_bone,
        weapon_pos=args.weapon_pos,
        weapon_euler=args.weapon_euler,
        weapon_scale=args.weapon_scale,
        weapon_prefab_l=args.weapon_prefab_l,
        weapon_bone_l=args.weapon_bone_l,
    )

    if args.stage == "gate":
        run_unity_render("gl_skill_empty_086,gl_skill_empty_025", **unity_kw)
        build_gate_sheet()
    elif args.stage == "unity":
        run_unity_render(args.only, **unity_kw)
    elif args.stage == "assemble":
        assemble_all_gifs()
    elif args.stage == "thanphap":
        assemble_thanphap_and_086_vantu()
    elif args.stage == "all":
        run_unity_render(args.only, **unity_kw)
        assemble_all_gifs()


if __name__ == "__main__":
    main()
