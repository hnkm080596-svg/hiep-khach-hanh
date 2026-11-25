"""Assemble lightweight (< 900 KB, disposal=1) authentic Co Long 1:1 preview GIFs
and a 4x4 16-skill contact sheet for Thieu Lam #2 (Vi Da Phuc Ma Con).

Reads frames strictly from:
  tools/wuxia-sprite-pipeline/work/_colong_skill_preview/frames_vi_da/
Outputs strictly to:
  C:\\Users\\hnkm0\\.gemini\\antigravity\\brain\\1f8d1254-7ab6-4fae-9122-49e60cef4872\\thieu_lam_vi_da_1to1\\
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(os.environ.get("CLOUD_REPO_ROOT", r"e:\HiepKhachHanh"))
WORK_DIR = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "_colong_skill_preview"
FRAMES_DIR = WORK_DIR / "frames_vi_da"
TRACKS_JSON = WORK_DIR / "shaolin_vi_da_selected_tracks.json"
OUT_DIR = Path(
    os.environ.get(
        "VI_DA_PREVIEW_OUT_DIR",
        r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\thieu_lam_vi_da_1to1",
    )
)

DUAL_W = 560
DUAL_H = 310
HEADER_H = 42
PANEL_W = 280
PANEL_H = DUAL_H - HEADER_H
SOLO_W = 460
SOLO_H = 324 + HEADER_H
MAX_GIF_BYTES = 890_000


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
    ]
    for fp in candidates:
        if Path(fp).is_file():
            return ImageFont.truetype(fp, size=size)
    return ImageFont.load_default()


def list_frames(tn: str) -> list[Path]:
    d = FRAMES_DIR / tn
    if not d.is_dir():
        raise FileNotFoundError(f"Missing rendered frames dir: {d}")
    fs = sorted(d.glob("f_*.png"))
    if not fs:
        raise FileNotFoundError(f"No frames in {d}")
    return fs


def fit_crop(img: Image.Image, tw: int, th: int) -> Image.Image:
    sw, sh = img.size
    sar = sw / sh
    dar = tw / th
    if sar > dar:
        nw = int(round(sh * dar))
        x0 = (sw - nw) // 2
        img = img.crop((x0, 0, x0 + nw, sh))
    else:
        nh = int(round(sw / dar))
        y0 = (sh - nh) // 2
        img = img.crop((0, y0, sw, y0 + nh))
    return img.resize((tw, th), Image.Resampling.LANCZOS)


def draw_dual_header(title: str, tag_a: str, desc_a: str, tag_b: str, desc_b: str) -> Image.Image:
    bar = Image.new("RGB", (DUAL_W, HEADER_H), (13, 18, 28))
    d = ImageDraw.Draw(bar)
    f_title = load_font(11, bold=True)
    f_pill = load_font(9, bold=True)
    f_sub = load_font(10, bold=False)

    d.rectangle([0, 0, DUAL_W - 1, 19], fill=(16, 22, 34))
    tb = d.textbbox((0, 0), title, font=f_title)
    d.text(((DUAL_W - (tb[2] - tb[0])) // 2, 2), title, font=f_title, fill=(248, 212, 98))
    d.line([(0, 19), (DUAL_W, 19)], fill=(54, 68, 92), width=1)

    d.rectangle([0, 20, PANEL_W - 1, 40], fill=(19, 25, 38))
    d.rectangle([PANEL_W + 1, 20, DUAL_W - 1, 40], fill=(17, 24, 36))

    d.rounded_rectangle([4, 22, 44, 38], radius=3, fill=(214, 152, 32))
    d.text((8, 24), tag_a, font=f_pill, fill=(14, 18, 26))
    d.text((49, 23), desc_a, font=f_sub, fill=(240, 244, 252))

    d.rounded_rectangle([PANEL_W + 5, 22, PANEL_W + 45, 38], radius=3, fill=(46, 178, 206))
    d.text((PANEL_W + 9, 24), tag_b, font=f_pill, fill=(10, 18, 26))
    d.text((PANEL_W + 50, 23), desc_b, font=f_sub, fill=(235, 244, 252))

    d.rectangle([PANEL_W - 1, 20, PANEL_W, 41], fill=(190, 148, 56))
    d.line([(0, 41), (DUAL_W, 41)], fill=(190, 148, 56), width=1)
    return bar


def draw_solo_header(title: str, tag: str, desc: str) -> Image.Image:
    bar = Image.new("RGB", (SOLO_W, HEADER_H), (13, 18, 28))
    d = ImageDraw.Draw(bar)
    f_title = load_font(11, bold=True)
    f_pill = load_font(9, bold=True)
    f_sub = load_font(10, bold=False)

    d.rectangle([0, 0, SOLO_W - 1, 19], fill=(16, 22, 34))
    tb = d.textbbox((0, 0), title, font=f_title)
    d.text(((SOLO_W - (tb[2] - tb[0])) // 2, 2), title, font=f_title, fill=(248, 212, 98))
    d.line([(0, 19), (SOLO_W, 19)], fill=(54, 68, 92), width=1)

    d.rounded_rectangle([6, 22, 52, 38], radius=3, fill=(214, 152, 32))
    d.text((11, 24), tag, font=f_pill, fill=(14, 18, 26))
    d.text((58, 23), desc, font=f_sub, fill=(240, 244, 252))
    d.line([(0, 41), (SOLO_W, 41)], fill=(190, 148, 56), width=1)
    return bar


def draw_badge(canvas: Image.Image, x0: int, text: str, accent: tuple[int, int, int], max_w: int = 266) -> None:
    d = ImageDraw.Draw(canvas)
    f_badge = load_font(9, bold=True)
    tb = d.textbbox((0, 0), text, font=f_badge)
    bw = min(max_w, (tb[2] - tb[0]) + 12)
    y0 = canvas.height - 19
    d.rounded_rectangle([x0 + 5, y0, x0 + 5 + bw, canvas.height - 4], radius=3, fill=(11, 15, 22), outline=accent, width=1)
    d.text((x0 + 11, y0 + 2), text, font=f_badge, fill=(242, 245, 250))


def sample_ranges(specs: list[tuple[str, int, int, int]]) -> list[tuple[Path, str]]:
    out: list[tuple[Path, str]] = []
    for tn, f0, f1, step in specs:
        fs = list_frames(tn)
        hi = min(len(fs), f1 if f1 > 0 else len(fs))
        for k in range(f0, hi, max(1, step)):
            out.append((fs[k], f"{tn} | {k / 24.0:.2f}s"))
    return out


def resample(seq: list[tuple[Path, str]], n: int) -> list[tuple[Path, str]]:
    if len(seq) <= 1 or len(seq) == n:
        return seq
    return [seq[int(round(i / max(1, n - 1) * (len(seq) - 1)))] for i in range(n)]


def save_gif_under_900kb(frames: list[Image.Image], out_path: Path, fps: int = 12) -> int:
    frame_ms = int(round(1000.0 / fps))
    durations = [frame_ms] * len(frames)
    if len(durations) > 1:
        durations[-1] = 380

    w, h = frames[0].size
    step = max(1, len(frames) // 10)
    sample = frames[::step][:10]
    strip = Image.new("RGB", (w, h * len(sample)))
    for i, fr in enumerate(sample):
        strip.paste(fr, (0, i * h))

    for n_colors in (128, 96, 72, 56, 44, 36, 28):
        pal = strip.quantize(colors=n_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        q_frames = [fr.quantize(palette=pal, dither=Image.Dither.NONE) for fr in frames]
        q_frames[0].save(
            out_path,
            save_all=True,
            append_images=q_frames[1:],
            duration=durations,
            loop=0,
            optimize=True,
            disposal=1,
        )
        sz = out_path.stat().st_size
        if sz <= MAX_GIF_BYTES:
            print(f"[GIF_OK] {out_path.name:34s}: {len(frames):2d}f @ {fps}fps, {n_colors:3d}c, disp=1, {sz / 1024:6.1f} KB")
            return sz
    sz = out_path.stat().st_size
    print(f"[GIF_WARN] {out_path.name}: {sz / 1024:.1f} KB (over 890 KB cap)")
    return sz


def build_dual(
    out_name: str,
    title: str,
    tag_a: str,
    desc_a: str,
    spec_a: list[tuple[str, int, int, int]],
    tag_b: str,
    desc_b: str,
    spec_b: list[tuple[str, int, int, int]],
    n_frames: int,
    fps: int = 11,
) -> None:
    header = draw_dual_header(title, tag_a, desc_a, tag_b, desc_b)
    sa = resample(sample_ranges(spec_a), n_frames)
    sb = resample(sample_ranges(spec_b), n_frames)
    frames: list[Image.Image] = []
    for (pa, la), (pb, lb) in zip(sa, sb):
        ia = fit_crop(Image.open(pa).convert("RGB"), PANEL_W, PANEL_H)
        ib = fit_crop(Image.open(pb).convert("RGB"), PANEL_W, PANEL_H)
        cv = Image.new("RGB", (DUAL_W, DUAL_H), (21, 26, 34))
        cv.paste(header, (0, 0))
        cv.paste(ia, (0, HEADER_H))
        cv.paste(ib, (PANEL_W, HEADER_H))
        d = ImageDraw.Draw(cv)
        d.rectangle([PANEL_W - 1, HEADER_H, PANEL_W, DUAL_H - 1], fill=(74, 86, 106))
        draw_badge(cv, 0, la, (214, 152, 32))
        draw_badge(cv, PANEL_W, lb, (46, 178, 206))
        frames.append(cv)
    save_gif_under_900kb(frames, OUT_DIR / out_name, fps=fps)


def build_solo(
    out_name: str,
    title: str,
    tag: str,
    desc: str,
    spec: list[tuple[str, int, int, int]],
    n_frames: int,
    fps: int = 11,
) -> None:
    header = draw_solo_header(title, tag, desc)
    seq = resample(sample_ranges(spec), n_frames)
    frames: list[Image.Image] = []
    for p, lbl in seq:
        im = fit_crop(Image.open(p).convert("RGB"), SOLO_W, SOLO_H - HEADER_H)
        cv = Image.new("RGB", (SOLO_W, SOLO_H), (21, 26, 34))
        cv.paste(header, (0, 0))
        cv.paste(im, (0, HEADER_H))
        draw_badge(cv, 0, lbl, (214, 152, 32), max_w=SOLO_W - 16)
        frames.append(cv)
    save_gif_under_900kb(frames, OUT_DIR / out_name, fps=fps)


def build_contact_sheet(peak_overrides: dict[str, int]) -> Path:
    data = json.loads(TRACKS_JSON.read_text(encoding="utf-8"))
    picks = data["selectedPicks"]
    cw, ch = 340, 240
    pad = 10
    head_h = 38
    cols, rows = 4, 4
    sw = pad * (cols + 1) + cw * cols
    sh = head_h + pad * (rows + 1) + (ch + 24) * rows
    sheet = Image.new("RGB", (sw, sh), (10, 14, 21))
    d = ImageDraw.Draw(sheet)
    f_head = load_font(16, bold=True)
    f_lbl = load_font(11, bold=True)

    title = "THIẾU LÂM #2 — VI ĐÀ PHỤC MA CÔN | 16 ỨNG VIÊN CỔ LONG 1:1 (wp4002a THIÊN CƠ KIM BỔNG)"
    tb = d.textbbox((0, 0), title, font=f_head)
    d.text(((sw - (tb[2] - tb[0])) // 2, 9), title, font=f_head, fill=(248, 212, 98))

    slot_tag_map = {
        "combat_stance": "[STANCE]",
        "slot1_auto": "[1 AUTO]",
        "slot2_special": "[2 SPEC]",
        "slot3_agile": "[3 AGILE]",
        "slot4_ultimate": "[4 ULT]",
    }

    for i, it in enumerate(picks[:16]):
        tn = it["timelineName"]
        fs = list_frames(tn)
        if tn in peak_overrides:
            k = peak_overrides[tn]
        else:
            hits = it.get("hitFrames24Fps") or []
            k = int(hits[-1]) if hits else len(fs) // 2
        k = max(0, min(len(fs) - 1, k))
        im = Image.open(fs[k]).convert("RGB").resize((cw, ch), Image.Resampling.LANCZOS)
        r = i // cols
        c = i % cols
        x = pad + c * (cw + pad)
        y = head_h + pad + r * (ch + 24 + pad)
        sheet.paste(im, (x, y))
        d.rectangle([x - 1, y - 1, x + cw, y + ch], outline=(78, 94, 120), width=1)
        stag = slot_tag_map.get(it.get("slot", ""), "")
        short_vn = (it.get("nameVn") or tn).split("—")[0].strip()
        label = f"{stag} {tn} ({k / 24.0:.2f}s) · {short_vn}"
        while len(label) > 12 and d.textbbox((0, 0), label, font=f_lbl)[2] > cw - 8:
            label = label[:-2].rstrip() + "…"
        d.text((x + 4, y + ch + 4), label, font=f_lbl, fill=(235, 242, 252))

    out_path = OUT_DIR / "vida_all16_contact_sheet.png"
    sheet.save(out_path, optimize=True)
    print(f"[SHEET_OK] {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")
    return out_path


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Stance vs Auto 006 (3-hit Dinh Giang Con)
    build_dual(
        "vida_00_stance_vs_auto006.gif",
        "THẾ THỦ CẦM CÔN & Ô [1A] VI ĐÀ TẢO ĐƯỜNG — CỔ LONG 1:1",
        "THẾ",
        "fight_both_idle001 (Thế Thủ Côn)",
        [("fight_both_idle001", 0, 58, 2)],
        "1A★",
        "006 Định Giang Côn (3 Nhịp, 12 VFX)",
        [("gl_skill_both_006", 0, 70, 2)],
        n_frames=26,
        fps=11,
    )
    # 2. Auto 012 (Hoi Ma Con) vs Auto 007 (Thu Phong Lac Nhat)
    build_dual(
        "vida_01_auto_012_vs_007.gif",
        "Ô [1] AUTO QUYẾT CÔN (1B vs 1C) — CỔ LONG 1:1",
        "1B",
        "012 Hồi Mã Côn (Nhanh 1.87s, 15 VFX)",
        [("gl_skill_both_012", 0, 48, 2)],
        "1C",
        "007 Thu Phong Lạc Nhật (Điểm Côn)",
        [("gl_skill_both_007", 0, 64, 2)],
        n_frames=24,
        fps=11,
    )
    # 3. Auto 001 Bonus (Chi Dong Da Tay 4-hit)
    build_solo(
        "vida_01b_auto_001_chidong.gif",
        "Ô [1D BONUS] CHỈ ĐÔNG ĐẢ TÂY (4 NHỊP CÔN) — CỔ LONG 1:1",
        "1D",
        "gl_skill_both_001 (3.20s · Liên Hoàn 4 Nhịp, 10 VFX)",
        [("gl_skill_both_001", 0, 78, 3)],
        n_frames=26,
        fps=11,
    )
    # 4. Special 009 (Hoanh Tao Lac Diep 360 Gold) vs 010 (Hoanh Tao Thien Quan)
    build_dual(
        "vida_02_special_009_vs_010.gif",
        "Ô [2] PHONG MA TOÀN TRƯỢNG (2A vs 2B) — CỔ LONG 1:1",
        "2A★",
        "009 Hoành Tảo Lạc Diệp (360° Kim)",
        [("gl_skill_both_009", 0, 60, 2)],
        "2B",
        "010 Hoành Tảo Thiên Quân (Song Hoàn)",
        [("gl_skill_both_010", 0, 84, 3)],
        n_frames=26,
        fps=11,
    )
    # 5. Special 011 (Dat Ma Truong Phap!) vs 013 (Phien Giang Lang)
    build_dual(
        "vida_02b_special_011_vs_013.gif",
        "Ô [2] ĐẠT MA TRƯỢNG PHÁP & PHIÊN GIANG LÃNG (2C vs 2D)",
        "2C★",
        "011 Đạt Ma Trượng Pháp (Chính Chủ TL)",
        [("gl_skill_both_011", 0, 104, 3)],
        "2D",
        "013 Phiên Giang Lãng (29 VFX Đa Tầng)",
        [("gl_skill_both_013", 0, 60, 2)],
        n_frames=28,
        fps=11,
    )
    # 6. Agile 008 (De Ho Quan Dinh vault) vs 014 (Ngan Con Xuyen Van dragon dash)
    build_dual(
        "vida_03_agile_008_vs_014.gif",
        "Ô [3] ĐẠT MA ĐỘ GIANG (3A vs 3B) — CỔ LONG 1:1",
        "3A★",
        "008 Đề Hồ Quán Đỉnh (Bật Nhảy Đập)",
        [("gl_skill_both_008", 0, 74, 3)],
        "3B",
        "014 Ngân Côn Xuyên Vân (Long Trùng)",
        [("gl_skill_both_014", 0, 48, 2)],
        n_frames=24,
        fps=11,
    )
    # 7. Agile 005 (Lac Tinh Ha Thach leap) vs BattleLongMove_both01 (pure Khinh Cong)
    build_dual(
        "vida_03b_agile_005_vs_move.gif",
        "Ô [3] THÂN PHÁP CẦM CÔN (3C vs 3D) — CỔ LONG 1:1",
        "3C",
        "005 Lạc Tỉnh Hạ Thạch (Phi Thân)",
        [("gl_skill_both_005", 0, 82, 3)],
        "3D",
        "BattleLongMove_both01 (Khinh Công 5m)",
        [("BattleLongMove_both01", 0, 48, 2)],
        n_frames=24,
        fps=11,
    )
    # 8. Ultimate 015 (Ngan Long Khieu Thien triple rings) vs 002 (Ne Long Phien Than gold cracks)
    # Sample continuously from f12..f106 so both Qi charge pillars/aura and climax eruptions show in full.
    build_dual(
        "vida_04_ult_015_vs_002.gif",
        "Ô [4] KIM CANG PHỤC MA KHUYÊN (4A vs 4B) — CỔ LONG 1:1",
        "4A★",
        "015 Ngân Long Khiếu Thiên (Tam Hoàn)",
        [("gl_skill_both_015", 12, 106, 3)],
        "4B★",
        "002 Nê Long Phiên Thân (Nứt Đất Kim)",
        [("gl_skill_both_002", 12, 108, 3)],
        n_frames=28,
        fps=11,
    )
    # 9. Ultimate 004 (Thien Dao Van Ac heavy smash)
    build_solo(
        "vida_04b_ult_004_thiendao.gif",
        "Ô [4C] THIÊN ĐAO VẠN ÁC (TRỌNG TRƯỢNG PHÁ ĐỊA) — CỔ LONG 1:1",
        "4C",
        "gl_skill_both_004 (3.63s · VFX_Stomp + Rock Line, 17 VFX)",
        [("gl_skill_both_004", 12, 84, 3)],
        n_frames=24,
        fps=11,
    )

    peak_overrides = {
        "fight_both_idle001": 12,
        "gl_skill_both_006": 41,
        "gl_skill_both_012": 16,
        "gl_skill_both_007": 34,
        "gl_skill_both_001": 52,
        "gl_skill_both_009": 32,
        "gl_skill_both_010": 52,
        "gl_skill_both_011": 74,
        "gl_skill_both_013": 32,
        "gl_skill_both_008": 46,
        "gl_skill_both_014": 18,
        "gl_skill_both_005": 48,
        "BattleLongMove_both01": 24,
        "gl_skill_both_015": 68,
        "gl_skill_both_002": 77,
        "gl_skill_both_004": 61,
    }
    build_contact_sheet(peak_overrides)


if __name__ == "__main__":
    main()
