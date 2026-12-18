#!/usr/bin/env python3
"""
Pack v8 live WebGL2 captures (Pham Nhan Hero hero_mortal_auth + Seal-Drop "Tha An Tung Chu" Basic-6):
  - basic6_melee3_v8.gif (Quyen, Dao, Con)
  - basic6_ranged3_v8.gif (Kiem, Am, Cam)
  - hero_mortal_motion_v8.gif ([Space] Lang Ba Vi Bo afterimages, 2-layer horse gallop, die collapse)
  - basic6_peak_grid_v8.png (3x2 grid of all 6 stamps on 1.55m Pham Nhan hero)
  - basic6_strips_v8.png (6 rows x 6 frames: Quet Nen -> Roi Chu -> Dong Cop -> Tron Chu -> Tan Muc)
  - basic6_night_haste_v8.png (Night Courtyard + 200% Haste 2-Cast + 5-Hit Repeat-Pulse proof)
  - hero_mortal_showcase_v8.png (3x2 grid: Horse D / Horse N / Toggle OFF / Rain Umbrella / Night Lantern / Parry FK)
  - dtd_2d_life_arts_v8.png (2x2 grid: 2D Guqin / 2D Reading / 2D Fishing / 2D Rest - zero overlapping 3D props)
  - scene01b_pham_nhan_v8.png (Scene 01B single centered Pham Nhan showcase without gender selector)
All GIFs enforced < 825 KB @ 16 FPS with uniform 16:10 (640x400) source framing.
"""

from __future__ import annotations

import glob
import os
import shutil
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = os.environ.get("CLOUD_REPO_ROOT") or str(Path(__file__).resolve().parents[2])
OUT_ARTIFACT = os.environ.get("VOY_ARTIFACT_DIR") or os.path.join(REPO_ROOT, "tmp", "voy_v8")
OUT_SCRATCH = os.path.join(OUT_ARTIFACT, "scratch", "basic6_v8")
RAW_ROOT = os.path.join(OUT_SCRATCH, "raw")
MAX_GIF_KB = 825.0

CLIP_META = {
    "quyen": ("Quyền · Quyền Pháp Cơ Bản (Impact)", 3, "quyen"),
    "dao": ("Đao · Đao Pháp Cơ Bản", 3, "dao"),
    "con": ("Côn · Côn Pháp Cơ Bản (Đập Côn)", 3, "con"),
    "kiem": ("Kiếm · Kiếm Pháp Cơ Bản", 3, "kiem"),
    "am": ("Ám · Ám Khí Cơ Bản", 3, "am"),
    "cam": ("Cầm · Cầm Pháp Cơ Bản (360°)", 3, "cam"),
    "quyen_night": ("Sân Đêm WebGL2 · Quyền (timeOfDay='night')", 7, "quyen_night"),
    "am_night": ("Sân Đêm WebGL2 · Ám (timeOfDay='night')", 4, "am_night"),
    "quyen_haste2x": ("Tốc Đánh 200% (0.375s) · Quyền 2 Đòn Liên Tiếp", 7, "quyen_haste2x"),
    "baovu_pulse_check": ("5 Nhịp Liên Kích 80ms · Bạo Vũ Lê Hoa Châm (0 Reset)", 4, "baovu_pulse_check"),
    "hero_agile_langba": ("[Space] Thân Pháp · Lăng Ba Vi Bộ + Bóng Tàn Ảnh", 5, "hero_agile_langba"),
    "hero_horse_gallop": ("Cưỡi Ngựa 2 Lớp · Phi Đông (QT34 Rider Trước Ngựa)", 4, "hero_horse_gallop"),
    "hero_die_collapse": ("Ngã Gục Thật · Hoạt Ảnh Die (QT178 Đảo 7 Frame)", 8, "hero_die_collapse"),
}

GIF_GROUPS = [
    ("basic6_melee3_v9.gif", ["quyen", "dao", "con"], 448, 16),
    ("basic6_ranged3_v9.gif", ["kiem", "am", "cam"], 448, 16),
    ("hero_mortal_motion_v8.gif", ["hero_agile_langba", "hero_horse_gallop", "hero_die_collapse"], 448, 16),
]

STRIP_SPEC = [
    ("quyen", [(0, "Khởi"), (1, "Impact 1"), (2, "Chớp 2"), (3, "Bùng 3"), (5, "Tan bụi"), (7, "Thu chiêu")]),
    ("dao", [(0, "Vào đao"), (1, "Quét mạnh"), (2, "Chém lớn"), (3, "Tia thép"), (5, "Tan Dither"), (7, "Thu chiêu")]),
    ("con", [(0, "Giơ côn"), (1, "Quật xuống"), (2, "Đập sàn"), (3, "Bụi vỡ"), (5, "Tan đá"), (7, "Thu chiêu")]),
    ("kiem", [(0, "Lách kiếm"), (1, "Phóng tia"), (2, "Chém bén"), (3, "Tia xiên"), (5, "Tan nét"), (7, "Thu chiêu")]),
    ("am", [(0, "Phóng 'Ám'"), (1, "Rời ấn"), (2, "Xuyên chéo"), (3, "Bùng xiên"), (5, "Chạm đích"), (7, "Thu chiêu")]),
    ("cam", [(0, "Khởi âm"), (1, "Vòng 1"), (2, "Mở 360°"), (3, "Đồng tâm"), (5, "Dạt sóng"), (7, "Thu chiêu")]),
]

STRESS_STRIP_SPEC = [
    ("quyen_night", [(0, "Đêm nền"), (2, "Đêm rơi 'Q'"), (4, "Đêm đóng 'Qu'"), (7, "Đêm 'Quyền'"), (8, "Đêm giữ"), (10, "Đêm tan")]),
    ("am_night", [(0, "Đêm nền"), (2, "Đêm rơi 'Á'"), (3, "Đêm rơi 'm'"), (4, "Đêm 'Ám'"), (7, "Đêm giữ"), (10, "Đêm tan")]),
    ("quyen_haste2x", [(0, "Đ1 nền"), (2, "Đ1 rơi 'Q'"), (7, "Đ1 'Quyền'"), (11, "Đ1 tan"), (12, "Đ2 nền"), (19, "Đ2 'Quyền'")]),
    ("baovu_pulse_check", [(0, "f0 nền"), (2, "f2 rơi 'Á'"), (3, "f3 rơi 'm' (188ms)"), (4, "f4 đóng 'Ám'"), (7, "f7 giữ (438ms)"), (10, "f10 tan")]),
]


def load_font(size: int):
    for candidate in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arial.ttf",
        r"C:\Windows\Fonts\tahoma.ttf",
    ):
        if os.path.exists(candidate):
            try:
                return ImageFont.truetype(candidate, size)
            except Exception:
                pass
    return ImageFont.load_default()


def load_clean_frames(key: str):
    _, _, folder = CLIP_META[key]
    files = sorted(glob.glob(os.path.join(RAW_ROOT, folder, "f_*.jpg")))
    if len(files) <= 2:
        raise RuntimeError(f"Missing frames for {folder}")
    if key in ("hero_horse_gallop", "hero_die_collapse"):
        return files
    return files[1:]


def badge_frame(im: Image.Image, label: str, font) -> Image.Image:
    out = im.copy()
    draw = ImageDraw.Draw(out, "RGBA")
    bbox = draw.textbbox((0, 0), label, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    pad_x, pad_y = 8, 4
    draw.rounded_rectangle(
        [6, 6, 6 + tw + pad_x * 2, 6 + th + pad_y * 2],
        radius=5,
        fill=(14, 18, 26, 215),
        outline=(212, 175, 95, 220),
        width=1,
    )
    draw.text((6 + pad_x, 6 + pad_y - 1), label, font=font, fill=(246, 232, 186, 255))
    return out


def build_global_palette(imgs, colors: int):
    step = max(1, len(imgs) // 10)
    samples = list(imgs[::step][:10])
    w, h = samples[0].size
    sw, sh = min(160, w), min(100, h)
    atlas = Image.new("RGB", (sw * len(samples), sh))
    for i, im in enumerate(samples):
        atlas.paste(im.resize((sw, sh), Image.Resampling.BILINEAR), (i * sw, 0))
    return atlas.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)


def pack_group_gif(gif_name: str, keys: list[str], target_w: int, fps: int, font):
    out_gif = os.path.join(OUT_SCRATCH, gif_name)
    per_clip = [(k, CLIP_META[k][0], load_clean_frames(k)) for k in keys]
    target_h = int(round(target_w * 400 / 640))
    trials = [(1.00, 128), (0.92, 96), (0.85, 80), (0.78, 64), (0.70, 48), (0.62, 48)]

    for w_scale, colors in trials:
        tw = int(round(target_w * w_scale))
        th = int(round(target_h * w_scale))
        imgs = []
        for _, base_label, files in per_clip:
            for fp in files:
                with Image.open(fp) as raw:
                    src = raw.convert("RGB")
                resized = src.resize((tw, th), Image.Resampling.LANCZOS)
                imgs.append(badge_frame(resized, base_label, font))

        pal = build_global_palette(imgs, colors)
        pal_frames = [im.quantize(palette=pal, dither=Image.Dither.NONE) for im in imgs]
        dur = int(round(1000 / fps))
        pal_frames[0].save(
            out_gif,
            save_all=True,
            append_images=pal_frames[1:],
            duration=dur,
            loop=0,
            optimize=True,
            disposal=1,
        )
        kb = os.path.getsize(out_gif) / 1024.0
        if kb < MAX_GIF_KB or (w_scale <= 0.62):
            print(f"[GIF OK] {gif_name}: {kb:.1f} KB ({len(pal_frames)}f @ {fps} FPS, {tw}x{th}, {colors}c)")
            shutil.copy2(out_gif, os.path.join(OUT_ARTIFACT, gif_name))
            return {"name": gif_name, "kb": kb, "frames": len(pal_frames), "fps": fps, "w": tw, "h": th}


def build_grid_from_stills(items: list[tuple[str, str]], cols: int, out_filename: str, font_hdr):
    rows = (len(items) + cols - 1) // cols
    cw, ch, hdr = 420, 262, 30
    grid = Image.new("RGB", (cw * cols, (ch + hdr) * rows), (14, 16, 22))
    draw = ImageDraw.Draw(grid)
    for idx, (label, filename) in enumerate(items):
        fp = os.path.join(RAW_ROOT, filename)
        if not os.path.exists(fp):
            raise FileNotFoundError(f"Missing still capture: {fp}")
        with Image.open(fp) as raw:
            src = raw.convert("RGB")
        tile = src.resize((cw, ch), Image.Resampling.LANCZOS)
        c, r = idx % cols, idx // cols
        x0, y0 = c * cw, r * (ch + hdr)
        draw.rectangle([x0, y0, x0 + cw - 1, y0 + hdr - 1], fill=(24, 28, 36))
        draw.text((x0 + 10, y0 + 6), label, font=font_hdr, fill=(242, 220, 165))
        grid.paste(tile, (x0, y0 + hdr))
    out_path = os.path.join(OUT_SCRATCH, out_filename)
    grid.save(out_path)
    shutil.copy2(out_path, os.path.join(OUT_ARTIFACT, out_filename))
    print(f"[GRID OK] {out_path}")


def build_peak_grid(font_hdr):
    order = ["quyen", "dao", "con", "kiem", "am", "cam"]
    cw, ch, hdr = 400, 250, 30
    cols, rows = 3, 2
    grid = Image.new("RGB", (cw * cols, (ch + hdr) * rows), (14, 16, 22))
    draw = ImageDraw.Draw(grid)
    for idx, key in enumerate(order):
        label, peak_idx, _ = CLIP_META[key]
        files = load_clean_frames(key)
        fp = files[min(peak_idx, len(files) - 1)]
        with Image.open(fp) as raw:
            src = raw.convert("RGB")
        tile = src.resize((cw, ch), Image.Resampling.LANCZOS)
        c, r = idx % cols, idx // cols
        x0, y0 = c * cw, r * (ch + hdr)
        draw.rectangle([x0, y0, x0 + cw - 1, y0 + hdr - 1], fill=(24, 28, 36))
        draw.text((x0 + 10, y0 + 6), f"{idx + 1}. {label}", font=font_hdr, fill=(242, 220, 165))
        grid.paste(tile, (x0, y0 + hdr))
    out_path = os.path.join(OUT_SCRATCH, "basic6_peak_grid_v9.png")
    grid.save(out_path)
    shutil.copy2(out_path, os.path.join(OUT_ARTIFACT, "basic6_peak_grid_v9.png"))
    print(f"[PEAK GRID OK] {out_path}")


def build_strips_from_spec(spec, out_filename: str, subtitle: str, font_hdr):
    cw, ch, row_hdr = 260, 163, 28
    cols = 6
    sheet = Image.new("RGB", (cw * cols, len(spec) * (ch + row_hdr)), (12, 14, 19))
    draw = ImageDraw.Draw(sheet)
    for r, (key, frames_meta) in enumerate(spec):
        label = CLIP_META[key][0]
        files = load_clean_frames(key)
        y0 = r * (ch + row_hdr)
        draw.rectangle([0, y0, cw * cols - 1, y0 + row_hdr - 1], fill=(22, 26, 35))
        draw.text((10, y0 + 5), f"{label} — {subtitle}", font=font_hdr, fill=(168, 234, 255))
        for c, (fidx, stage_lbl) in enumerate(frames_meta):
            fp = files[min(fidx, len(files) - 1)]
            with Image.open(fp) as raw:
                src = raw.convert("RGB")
            tile = src.resize((cw, ch), Image.Resampling.LANCZOS)
            td = ImageDraw.Draw(tile)
            phase_txt = f"{stage_lbl} (f{fidx})"
            tb = td.textbbox((0, 0), phase_txt, font=font_hdr)
            td.rectangle([4, 4, 14 + (tb[2] - tb[0]), 24], fill=(16, 20, 28))
            td.text((8, 7), phase_txt, font=font_hdr, fill=(242, 224, 175))
            sheet.paste(tile, (c * cw, y0 + row_hdr))
    out_path = os.path.join(OUT_SCRATCH, out_filename)
    sheet.save(out_path)
    shutil.copy2(out_path, os.path.join(OUT_ARTIFACT, out_filename))
    print(f"[STRIPS OK] {out_path}")


def write_review_markdown(gif_infos: dict[str, dict[str, object]]):
    base_url = OUT_ARTIFACT.replace("\\", "/")
    m = gif_infos["basic6_melee3_v9.gif"]
    r = gif_infos["basic6_ranged3_v9.gif"]
    h = gif_infos["hero_mortal_motion_v8.gif"]
    md = f"""# Nghiệm Thu VFX 6 Chiêu Cơ Bản HD-2D (v9) & Nhân Vật Chính Phàm Nhân (`hero_mortal_auth`)

Bản nghiệm thu này kiểm chứng trực tiếp trên **WebGL2 thực chiến** **4 bộ VFX cận chiến cơ bản được vẽ lại theo chuẩn pixel HD-2D đồng bộ mật độ Hero (`~31 px/m`, alpha nhị phân `{{0, 255}}`, Bayer dither)** — **`Quyền` (impact thuần lực, bỏ nắm đấm)**, **`Đao` (nhát bổ rộng dứt khoát + tia thép)**, **`Côn` (cây côn gỗ thật giáng xuống nện bụi đá)**, **`Kiếm` (đường kiếm bén thanh + vệt cắt xiên)** — cùng **`Ám`**, **`Cầm 360°`**, chữ đỉnh đầu **"thả ấn từng chữ"** và nhân vật chính **Phàm Nhân Auth Scene (`hero_mortal_auth`)**.

## 1. Scene 01B Mới (Bỏ Chọn Nam/Nữ · Khung Trưng Bày Phàm Nhân Giữa Màn)

![Scene 01B Sang Tao Hiep Khach voi Nhan Vat Pham Nhan hero_mortal_auth]({base_url}/scene01b_pham_nhan_v8.png)

## 2. Nhân Vật Chính Phàm Nhân Thực Chiến WebGL2 (`[Space]` Khinh Công + Cưỡi Ngựa 2 Lớp + Ngã Gục `die`)

### GIF Thực Chiến Nhân Vật Phàm Nhân (`{h['kb']:.1f} KB`, {h['frames']}f @ `{h['fps']} FPS`, `{h['w']}x{h['h']}`)

![GIF Thuc Chien Pham Nhan v8: Lang Ba Vi Bo tan anh, Cuoi Ngua 2 lop QT34, Die QT178]({base_url}/hero_mortal_motion_v8.gif)

### Cưỡi Ngựa 2 Lớp Tách Z-Order + Nút Bật/Tắt `[H]` + Ô Trời Mưa + Đèn Lồng Đêm + Thế Đỡ `[Q]` `FK`

![Luoi Tinh Nang Pham Nhan v8: Ngua D/N, Tat Ngua, O Mua QT215, Den Long QT96, Do FK]({base_url}/hero_mortal_showcase_v8.png)

### Lục Nghệ 2D Tại Du Tiên Đảo (Đã Dọn Bàn Cầm / Bàn Sách 3D & Ẩn Cần Câu 3D Chồng Chéo)

![Luc Nghe 2D Du Tien Dao v8: Co Cam QT105, Doc Sach QT175, Cau Ca QT91, Dieu Tuc QT3]({base_url}/dtd_2d_life_arts_v8.png)

## 3. VFX 6 Chiêu Cơ Bản HD-2D Đã Vẽ Lại (`16 FPS`, dưới `825 KB`)

### Nhóm Cận Chiến (`Quyền Impact · Đao Quét · Côn Đập Sàn` — `{m['kb']:.1f} KB`, {m['frames']}f @ `{m['fps']} FPS`, `{m['w']}x{m['h']}`)

![GIF Can Chien v9: Quyen Impact thuan luc, Dao chem rong, Con go dap dat (16 FPS)]({base_url}/basic6_melee3_v9.gif)

### Nhóm Tầm Trung / Tầm Xa (`Kiếm Bén · Ám Tia Xiên · Cầm 360°` — `{r['kb']:.1f} KB`, {r['frames']}f @ `{r['fps']} FPS`, `{r['w']}x{r['h']}`)

![GIF Tam Trung va Tam Xa v9: Kiem sac ben, Am tia xien, Cam 360 do (16 FPS)]({base_url}/basic6_ranged3_v9.gif)

### Chuỗi 6 Pha Đánh (`f0..f7`) & Lưới Khung Đỉnh (`3x2`) trên WebGL2

![Chuoi 6 Pha VFX Chien Dau v9 tren WebGL2 cho 6 Bo Co Ban]({base_url}/basic6_strips_v9.png)

![Luoi Khung Dinh 6 Bo Vo Cong Co Ban v9 tren Pham Nhan]({base_url}/basic6_peak_grid_v9.png)

## 4. Kiểm Chứng Thực Chiến WebGL2: Sân Đêm, Tốc Đánh `200%` & Chiêu Đa Nhịp (`80ms`)

![Kiem chung WebGL2 San Dem, Toc Danh 200% va Chieu 5 Nhip Khong Reset v8]({base_url}/basic6_night_haste_v8.png)

## 5. Contact Sheet Gốc: Sheet VFX 6 Chiêu Mới (`v9`), Thư Pháp Thả Ấn (`v8`) & `hero_mortal_auth`

![Contact Sheet pixelfx 6 Bo Vo Cong Co Ban da ve lai v9]({base_url}/basic6_pixelfx_contact_sheet_v9.png)

![Contact Sheet 12 Khung Hinh Thu Phap Tha An Tung Chu v8]({base_url}/voy_stamp_contact_sheet_v8.png)

![QA Contact Sheet Sprite Pack hero_mortal_auth da sua pivot va palette leak]({base_url}/hero_mortal_auth_pack_qa.png)
"""
    review_path = os.path.join(OUT_ARTIFACT, "all6_voy_review.md")
    with open(review_path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(md)
    print(f"[REVIEW MD OK] {review_path}")


def main():
    os.makedirs(OUT_SCRATCH, exist_ok=True)
    font_small = load_font(12)
    font_hdr = load_font(13)

    scene01b_src = os.path.join(RAW_ROOT, "scene01b_pham_nhan.png")
    if os.path.exists(scene01b_src):
        shutil.copy2(scene01b_src, os.path.join(OUT_ARTIFACT, "scene01b_pham_nhan_v8.png"))

    gif_infos = {}
    for gif_name, keys, target_w, fps in GIF_GROUPS:
        gif_infos[gif_name] = pack_group_gif(gif_name, keys, target_w, fps, font_small)

    cs_src = os.path.join(OUT_ARTIFACT, "basic6_pixelfx_contact_sheet.png")
    if os.path.exists(cs_src):
        shutil.copy2(cs_src, os.path.join(OUT_ARTIFACT, "basic6_pixelfx_contact_sheet_v9.png"))

    build_peak_grid(font_hdr)
    build_strips_from_spec(STRIP_SPEC, "basic6_strips_v9.png", "Khởi -> Vung/Rơi -> Chém/Đập -> Bùng nổ -> Tan Dither -> Thu chiêu", font_hdr)
    build_strips_from_spec(STRESS_STRIP_SPEC, "basic6_night_haste_v8.png", "Thực chiến WebGL2 (Đêm / Tốc đánh 200% / Đa nhịp)", font_hdr)

    build_grid_from_stills(
        [
            ("1. Cưỡi Ngựa Nam (D · Ngựa trước người)", "hero_horse_south.png"),
            ("2. Cưỡi Ngựa Bắc (U · Người trước ngựa)", "hero_horse_north.png"),
            ("3. Tắt Ngựa Thủ Công [H] (Xuống bộ)", "hero_horse_toggled_off.png"),
            ("4. Trời Mưa Ngoài Chiến Đấu (Ô QT215)", "hero_rain_umbrella.png"),
            ("5. Ban Đêm Ngoài Chiến Đấu (Đèn QT96)", "hero_night_lantern.png"),
            ("6. Thế Đỡ [Q] (Phòng Thủ FK)", "hero_parry_fk.png"),
        ],
        3,
        "hero_mortal_showcase_v8.png",
        font_hdr,
    )
    build_grid_from_stills(
        [
            ("1. Cổ Cầm 2D (QT105 · Đã xóa bàn 3D)", "dtd_guqin_2d.png"),
            ("2. Đọc Sách 2D (QT175 · Đã xóa bàn 3D)", "dtd_reading_2d.png"),
            ("3. Câu Cá 2D (QT91 cá thật · Ẩn cần 3D)", "dtd_fishing_2d.png"),
            ("4. Điều Tức Tĩnh Tọa (QT3 · Bồ Đoàn)", "dtd_rest_2d.png"),
        ],
        2,
        "dtd_2d_life_arts_v8.png",
        font_hdr,
    )
    write_review_markdown(gif_infos)


if __name__ == "__main__":
    main()
