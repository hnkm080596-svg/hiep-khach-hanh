"""Build 4 self-contained interactive TrueColor Animated WebP HTML viewers (strictly <= 1.92 MB each)
for all 3 Vo Dang v4 Combat Skill Kits captured at the Moc Nhan Bat Tu Dojo:
  1. vo_dang_bo1_v4_dojo.html          (2 tabs: Lac Anh 2-Cast + DoubleSide 3D Taiji Yin/Yang Fish Split | Luu Van & Tu Phuong Quy Nhat)
  2. vo_dang_bo2_v4_dojo.html          (4 tabs: HL-Q5 Normal Parry | HL-Q6 Perfect Parry Open Courtyard 1784->1916->1784 | ORIG-6A + Yin-Yang | CL-R2 8-Station)
  3. vo_dang_bo3_kiem_chi_1to6_v4.html (Interactive 1..6 Hit selector: real wp2005a swords + piercing sword-qi + target-foot Bagua 1/8..6/8)
  4. vo_dang_bo3_w_e_r_v4.html         (3 tabs: [2-W] Pure 7-Star Big Dipper + 7 wp2005a | [3-E] Dap Hac 1810->1948 | [4-R] 8/8 Bagua -> 3.1x wp2005a Dai Kiem)
"""

from __future__ import annotations

import argparse
import base64
import glob
import html
import io
import json
import os
import sys
from dataclasses import dataclass
from typing import Sequence

from PIL import Image

REPO_ROOT = os.environ.get("CLOUD_REPO_ROOT", os.getcwd())
SCRATCH_DIR = os.environ.get("CLOUD_SCRATCH_DIR", os.path.join(REPO_ROOT, ".tmp_dojo"))
DEFAULT_RAW_DIR = os.environ.get("DOJO_RAW_DIR", os.path.join(SCRATCH_DIR, "vo_dang_all3_raw_v2"))
DEFAULT_OUT_DIR = (
    os.environ.get("DOJO_VIEWER_OUT_DIR")
    or os.environ.get("DOJO_OUT_DIR")
    or os.path.join(SCRATCH_DIR, "vo_dang_all3_live_v2")
)

# Strictly <= 1.92 MB decimal (1,920,000 bytes = 1.83 MiB), guaranteeing <= 1.95 MB in both decimal and binary units.
MAX_HTML_BYTES = 1_920_000
HARD_CAP_HTML_BYTES = 1_950_000
TARGET_FPS = 16

# Adaptive TrueColor 24-bit Animated WebP ladder: starts at 520x292 q=76..460x258 q=62, with safety rungs below.
QUALITY_LADDER: tuple[tuple[int, int, int, int], ...] = (
    (520, 292, 76, 1),
    (500, 281, 72, 1),
    (480, 270, 68, 1),
    (460, 258, 64, 1),
    (460, 258, 62, 1),
    (440, 248, 58, 1),
    (420, 236, 54, 1),
    (400, 225, 50, 1),
    (380, 214, 46, 1),
    (360, 202, 42, 1),
    (420, 236, 60, 2),
    (380, 214, 52, 2),
)


@dataclass(frozen=True)
class ClipTabSpec:
    tab_id: str
    button_label: str
    title: str
    caption: str
    folder: str


@dataclass(frozen=True)
class ViewerSpec:
    filename: str
    kit_badge: str
    header_title: str
    mode: str  # "tabs" | "hit_selector"
    tabs: tuple[ClipTabSpec, ...]


VIEWER_SPECS: tuple[ViewerSpec, ...] = (
    ViewerSpec(
        filename="vo_dang_bo1_v4_dojo.html",
        kit_badge="Võ Đang Bộ #1 · Thái Cực Vô Chiêu (wp2001a)",
        header_title="Thái Cực Kiếm Pháp — Lạc Anh 2 Đòn Liên Tiếp & Tứ Phương Quy Nhất",
        mode="tabs",
        tabs=(
            ClipTabSpec(
                tab_id="lac_anh_2casts",
                button_label="[1] Lạc Anh 2 Đòn + Thái Cực 3D 2 Mặt",
                title="[1] Nhiễu Chỉ Nhu Kiếm — Thái Cực 3D 2 Mặt (DoubleSide) & Tách Đôi Âm Ngư · Dương Ngư",
                caption="f07 dựng kiếm mở Thái Cực 3D 2 mặt (DoubleSide) hướng thẳng Nhân Vật <-> Mộc Nhân -> f21 bổ dọc chẻ đôi thành trọn vẹn 2 nửa Âm Ngư & Dương Ngư cong chữ S xoay tách sang hai bên ở cả 2 đòn liên tiếp.",
                folder="vd1_v2_lac_anh_2casts",
            ),
            ClipTabSpec(
                tab_id="luu_van_tu_phuong",
                button_label="[2/3/4] Lưu Vân & Tứ Phương Quy Nhất",
                title="[2-W] Lưu Vân Hộ Thân Khí · [3-E] Lưu Vân Đạp Mây · [4-R] Tứ Phương Quy Nhất",
                caption="Dải mây hộ thể quanh thân + lướt kiếm xuyên bóng điểm phá 4 phương Sơ Hở -> kích nổ đại trận Thái Cực Quy Nhất.",
                folder="vd1_v2_luu_van_tu_phuong",
            ),
        ),
    ),
    ViewerSpec(
        filename="vo_dang_bo2_v8_dojo.html",
        kit_badge="Võ Đang Bộ #2 · Lưỡng Nghi Hóa Kình (Chuẩn 1.50s · Nội Suy 60 FPS · Bóng Mờ Nhân Vật)",
        header_title="Thái Cực Quyền & Bát Quái Chưởng — Trọn Bộ Phản Kích 1.50s · Mượt 60 FPS & Bóng Mờ Nhân Vật",
        mode="tabs",
        tabs=(
            ClipTabSpec(
                tab_id="normal_parry_du_long",
                button_label="[1-Thường] Bát Quái Du Long (1.50s · Bóng Mờ)",
                title="[1-Thường] Hóa Kình Thường -> Du Long Chưởng (Trọn 70f / 1.50s · Bất Tử Toàn Chiêu · Nội Suy 60 FPS)",
                caption="Hoàn thành trọn vẹn 70 frame trong đúng 1.50s (nội suy nhân vật 60 FPS, bất tử 1.52s + khóa hồi chiêu chống cắt ngang): lướt vòng cung kèm bóng mờ nhân vật bán trong suốt -> chưởng bùng khói bụi khí kình hoàng kim đúng nhịp f43 (0.935s) rồi thu thế về chỗ cũ.",
                folder="vd2_v2_normal_parry_du_long",
            ),
            ClipTabSpec(
                tab_id="perfect_parry_du_than",
                button_label="[1-Hoàn Hảo] Bát Quái Du Thân (1.48s · Bóng Mờ)",
                title="[1-Hoàn Hảo] Tuyệt Hóa Kình -> Du Thân Chưởng (Trọn 75f / 1.48s · Sau Lưng 100% · Bất Tử Toàn Chiêu)",
                caption="Hoàn thành trọn vẹn 75 frame trong đúng 1.48s (nội suy nhân vật 60 FPS, bất tử 1.50s + chống cắt ngang): lưu bóng mờ nhân vật trầm tấn bán trong suốt phía trước -> lách sau lưng +1.56m tung 3 nhịp chưởng khớp mili-giây (0.36s / 0.57s / 0.78s) rồi xoay về chính diện.",
                folder="vd2_v2_perfect_parry_du_than",
            ),
            ClipTabSpec(
                tab_id="di_hoa_orig6a",
                button_label="[2-W] Di Hoa ORIG-6A (Xoáy Vàng + Tia Quang Dựng)",
                title="[2-W] Di Hoa Khiêu Khích (ORIG-6A gl_skill_buff_014 1:1) & [3-E] Ấn Âm Dương",
                caption="Xoáy vòng khí mực-kim sắc rộng 6m quanh thân tụ kình hai tay -> bùng đám mây khí vàng đậm kèm cột tia quang hoàng kim phóng thẳng lên trời + hoa lửa vàng bay lên (1:1 mẫu ORIG-6A).",
                folder="vd2_v2_di_hoa_orig6a",
            ),
            ClipTabSpec(
                tab_id="bagua_8quai_da_ty",
                button_label="[4-R] Bát Quái 8 Quẻ Đa Tý Quyền",
                title="[4-R] Bát Quái Lục Thập Tứ Chưởng (CL-R2 Đa Tý Quyền 8 Phương Quẻ Vị)",
                caption="Mở đại trận Bát Quái, thân pháp biến ảo quanh đủ 8 phương quẻ vị tung mưa quyền tàn ảnh kim sắc liên hoàn.",
                folder="vd2_v2_bagua_8quai_da_ty",
            ),
        ),
    ),
    ViewerSpec(
        filename="vo_dang_bo3_kiem_chi_1to6_v4.html",
        kit_badge="Võ Đang Bộ #3A · Chân Võ Thất Tiệt (Phi Kiếm wp2005a · Kiếm Chỉ 1..6)",
        header_title="[1] Lăng Không Lục Kiếm Chỉ — Bộ Chọn 1..6 Phi Kiếm Chân Võ wp2005a & Xuyên Kiếm Khí",
        mode="hit_selector",
        tabs=(
            ClipTabSpec(
                tab_id="kc1_hit1",
                button_label="1 Hit",
                title="1 Phi Kiếm Chân Võ wp2005a -> Phóng 1 Đòn Xuyên Kiếm Khí (Bát Quái Mục Tiêu 1/8)",
                caption="Ngưỡng MP Bậc 1: 1 thanh Chân Võ Kiếm wp2005a thật sau lưng phóng ở f07 (1 -> 0 kiếm), đâm xuyên kiếm khí thẳng mục tiêu (0 vòng xoáy thừa) & thắp sáng Bát Quái dưới chân 1/8.",
                folder="vd3_v2_kc1_hit1",
            ),
            ClipTabSpec(
                tab_id="kc1_hit2",
                button_label="2 Hits",
                title="2 Phi Kiếm Chân Võ wp2005a -> Phóng Liên Hoàn 2 Đòn Xuyên Kiếm Khí (Bát Quái 1/8 -> 2/8)",
                caption="Ngưỡng MP Bậc 2: 2 thanh phi kiếm wp2005a thật rời lưng theo nhịp kiếm chỉ (2 -> 1 -> 0), tia xuyên kiếm khí gọn sắc (0 vòng xoáy thừa) & tích Bát Quái dưới chân mục tiêu 1/8 -> 2/8.",
                folder="vd3_v2_kc1_hit2",
            ),
            ClipTabSpec(
                tab_id="kc1_hit3",
                button_label="3 Hits",
                title="3 Phi Kiếm Chân Võ wp2005a -> Phóng Liên Hoàn 3 Đòn Xuyên Kiếm Khí (Bát Quái 1/8 -> 3/8)",
                caption="Ngưỡng MP Bậc 3: 3 thanh phi kiếm wp2005a đếm ngược 3 -> 2 -> 1 -> 0 theo từng nhịp f07, hiệu ứng xuyên kiếm khí định hướng (0 vòng xoáy thừa) & thắp sáng Bát Quái dưới chân 1/8 -> 3/8.",
                folder="vd3_v2_kc1_hit3",
            ),
            ClipTabSpec(
                tab_id="kc1_hit4",
                button_label="4 Hits",
                title="4 Phi Kiếm Chân Võ wp2005a -> Phóng Liên Hoàn 4 Đòn Xuyên Kiếm Khí (Bát Quái 1/8 -> 4/8)",
                caption="Ngưỡng MP Bậc 4: 4 thanh Chân Võ Kiếm wp2005a xuất kích liên tiếp 4 -> 0 với tia xuyên kiếm khí sắc gọn (0 vòng xoáy thừa), thắp sáng Bát Quái dưới chân Mộc Nhân 1/8 -> 4/8.",
                folder="vd3_v2_kc1_hit4",
            ),
            ClipTabSpec(
                tab_id="kc1_hit5",
                button_label="5 Hits",
                title="5 Phi Kiếm Chân Võ wp2005a -> Phóng Liên Hoàn 5 Đòn Xuyên Kiếm Khí (Bát Quái 1/8 -> 5/8)",
                caption="Ngưỡng MP Bậc 5: 5 thanh phi kiếm wp2005a thật xuất kích tuần tự 5 -> 0, đâm xuyên kiếm khí chuẩn hướng (0 vòng xoáy thừa) & tích Bát Quái dưới chân mục tiêu 1/8 -> 5/8.",
                folder="vd3_v2_kc1_hit5",
            ),
            ClipTabSpec(
                tab_id="kc1_hit6",
                button_label="6 Hits",
                title="6 Phi Kiếm wp2005a Tối Đa -> Lục Kiếm Tề Phát Xuyên Kiếm Khí (Bát Quái 1/8 -> 6/8)",
                caption="Ngưỡng MP Tối Đa (Bậc 6): đủ 6 thanh Chân Võ Kiếm wp2005a thật xếp cánh sau lưng phóng trọn 6 nhịp xuyên kiếm khí (0 vòng xoáy thừa) & thắp sáng Bát Quái dưới chân mục tiêu 1/8 -> 6/8.",
                folder="vd3_v2_kc1_hit6",
            ),
        ),
    ),
    ViewerSpec(
        filename="vo_dang_bo3_w_e_r_v4.html",
        kit_badge="Võ Đang Bộ #3B · Chân Võ Thất Tiệt (Chiêu W · E · R Độc Lập)",
        header_title="Chân Võ Thất Tiệt — Thất Tinh Kiếm Ngục (W) · Đạp Hạc (E) · Bắc Đẩu Đại Kiếm (R)",
        mode="tabs",
        tabs=(
            ClipTabSpec(
                tab_id="w_that_tinh",
                button_label="[2-W] Thất Tinh Bắc Đẩu (7 Sao + 7 Kiếm wp2005a)",
                title="[2-W] Thất Tinh Bắc Đẩu Trận — 100% Chòm Sao Bắc Đẩu 7 Sao & 7 Thần Kiếm wp2005a (#1 -> #7)",
                caption="Xoay người kết ấn KC-6 mở 100% Chòm Sao Bắc Đẩu 7 Sao thuần khiết (không lẫn Bát Quái) -> 7 thanh thần kiếm wp2005a lần lượt giáng xuống cắm đúng 7 ngôi sao (#1 -> #7 trong 2.66s) & gây sát thương duy trì.",
                folder="vd3_v2_w_that_tinh_prison",
            ),
            ClipTabSpec(
                tab_id="e_dap_hac",
                button_label="[3-E] Đạp Hạc Trích Tinh (x: 1810 -> 1948)",
                title="[3-E] Đạp Hạc Trích Tinh — Khinh Công Bật Lùi x: 1810 -> 1948 (~138px) Đạp 2 Tầng Gió",
                caption="Đứng hướng Tây nhìn Mộc Nhân rồi tung khinh công bậc cao lùi xa từ x: 1810 -> 1948 (~138px) về hướng Đông trên khoảng sân thoáng rộng, đạp 2 vòng gợn khí giữa không trung.",
                folder="vd3_v2_e_dap_hac_backleap",
            ),
            ClipTabSpec(
                tab_id="r_dai_kiem",
                button_label="[4-R] Bát Quái 8/8 -> Đại Kiếm wp2005a 3.1x",
                title="[4-R] Chân Võ Bát Quái Tượng — Đủ 8/8 Quẻ Dưới Chân Mục Tiêu Giáng Bắc Đẩu Đại Kiếm wp2005a 3.1x",
                caption="Bát Quái dưới chân mục tiêu tích từ 5/8 -> 6/8 -> 7/8 -> 8/8 -> ngay đòn thứ 8 giáng thanh Bắc Đẩu Đại Kiếm wp2005a khổng lồ (3.1x) từ thiên không & hồi lập tức +45% Nội Lực tối đa.",
                folder="vd3_v2_r_target_bagua_8hit_dai_kiem",
            ),
        ),
    ),
)


def load_trimmed_rgb_frames(raw_root: str, folder: str) -> list[Image.Image]:
    files = sorted(glob.glob(os.path.join(raw_root, folder, "f_*.jpg")))
    if len(files) > 2:
        files = files[1:]
    imgs: list[Image.Image] = []
    for path in files:
        with Image.open(path) as raw_im:
            imgs.append(raw_im.convert("RGB"))
    return imgs


def encode_animated_webp_b64(
    frames: Sequence[Image.Image],
    width: int,
    height: int,
    quality: int,
    step: int,
) -> tuple[str, int, int, int]:
    sampled = list(frames[::step])
    src_w, src_h = sampled[0].size
    fit_h = max(120, int(round(src_h * width / max(1, src_w))))
    # Keep exact 16:9-like height cap while preserving aspect ratio cleanly (no stretching).
    target_w, target_h = width, fit_h if abs(fit_h - height) <= 36 else height
    resized = [im.resize((target_w, target_h), Image.Resampling.LANCZOS) for im in sampled]
    frame_ms = int(round(1000.0 / max(8.0, TARGET_FPS / step)))

    buf = io.BytesIO()
    resized[0].save(
        buf,
        format="WEBP",
        save_all=True,
        append_images=resized[1:],
        duration=frame_ms,
        loop=0,
        quality=quality,
        method=3,
    )
    raw_bytes = buf.getvalue()
    b64_str = base64.b64encode(raw_bytes).decode("ascii")
    return b64_str, len(resized), frame_ms, len(raw_bytes)


def render_viewer_html(
    spec: ViewerSpec,
    encoded_tabs: Sequence[dict[str, object]],
    width: int,
    height: int,
    quality: int,
) -> str:
    payload_json = json.dumps(encoded_tabs, ensure_ascii=False, separators=(",", ":"))
    is_hit_selector = spec.mode == "hit_selector"
    initial_title = html.escape(str(encoded_tabs[0]["title"]))
    initial_caption = html.escape(str(encoded_tabs[0]["caption"]))
    initial_meta = html.escape(str(encoded_tabs[0]["metaLabel"]))

    buttons_html_parts: list[str] = []
    for idx, tab in enumerate(encoded_tabs):
        label = html.escape(str(tab["buttonLabel"]))
        active_cls = "is-active" if idx == 0 else ""
        if is_hit_selector:
            buttons_html_parts.append(
                f'<button type="button" class="v2-btn v2-hit-btn {active_cls}" data-idx="{idx}" '
                f'onclick="selectClip({idx})">{label}</button>'
            )
        else:
            buttons_html_parts.append(
                f'<button type="button" class="v2-btn {active_cls}" data-idx="{idx}" '
                f'onclick="selectClip({idx})">{label}</button>'
            )
    buttons_html = "\n          ".join(buttons_html_parts)

    return f"""<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{html.escape(spec.header_title)}</title>
  <script src="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js"></script>
  <style>
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      padding: 0;
      background: transparent;
      color: var(--foreground, #e6edf3);
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 13px;
      line-height: 1.38;
    }}
    .v2-wrap {{
      padding: 4px 2px 2px 2px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }}
    .v2-top {{
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding-bottom: 5px;
      border-bottom: 1px solid var(--card-border, rgba(148, 163, 184, 0.24));
    }}
    .v2-badge {{
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.02em;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--card, rgba(30, 41, 59, 0.65));
      border: 1px solid var(--card-border, rgba(212, 175, 55, 0.38));
      color: var(--foreground, #f8fafc);
    }}
    .v2-controls {{
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
    }}
    .v2-btn {{
      cursor: pointer;
      font-size: 11.5px;
      font-weight: 500;
      padding: 3.5px 8px;
      border-radius: 6px;
      border: 1px solid var(--card-border, rgba(148, 163, 184, 0.3));
      background: var(--card, rgba(15, 23, 42, 0.55));
      color: var(--muted-foreground, #cbd5e1);
      transition: all 0.14s ease;
    }}
    .v2-btn:hover {{
      color: var(--foreground, #ffffff);
      border-color: var(--primary, #eab308);
    }}
    .v2-btn.is-active {{
      background: var(--primary, #ca8a04);
      color: var(--primary-foreground, #ffffff);
      border-color: var(--primary, #ca8a04);
      font-weight: 600;
    }}
    .v2-hit-btn {{
      min-width: 56px;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }}
    .v2-replay-btn {{
      cursor: pointer;
      font-size: 11.5px;
      font-weight: 600;
      padding: 3.5px 9px;
      border-radius: 6px;
      border: 1px solid var(--card-border, rgba(148, 163, 184, 0.38));
      background: var(--secondary, rgba(51, 65, 85, 0.65));
      color: var(--secondary-foreground, #f8fafc);
      margin-left: auto;
    }}
    .v2-replay-btn:hover {{
      border-color: var(--primary, #eab308);
    }}
    .v2-stage {{
      position: relative;
      width: 100%;
      max-width: {max(560, width + 40)}px;
      margin: 0 auto;
      border-radius: 8px;
      overflow: hidden;
      background: #0b0f17;
      border: 1px solid var(--card-border, rgba(148, 163, 184, 0.28));
    }}
    .v2-stage img {{
      display: block;
      width: 100%;
      max-height: 272px;
      object-fit: contain;
      margin: 0 auto;
    }}
    .v2-progress-track {{
      width: 100%;
      height: 3px;
      background: rgba(148, 163, 184, 0.18);
    }}
    .v2-progress-bar {{
      height: 100%;
      width: 0%;
      background: var(--primary, #eab308);
    }}
    .v2-meta {{
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding-top: 2px;
    }}
    .v2-meta-row {{
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }}
    .v2-title {{
      font-size: 12.5px;
      font-weight: 600;
      color: var(--foreground, #f8fafc);
    }}
    .v2-tech {{
      font-size: 11px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: var(--muted-foreground, #94a3b8);
      white-space: nowrap;
    }}
    .v2-caption {{
      font-size: 12px;
      color: var(--muted-foreground, #94a3b8);
    }}
  </style>
</head>
<body class="bg-transparent text-[var(--foreground)] antialiased p-0 m-0">
  <div class="v2-wrap">
    <div class="v2-top">
      <span class="v2-badge">{html.escape(spec.kit_badge)}</span>
      <span class="v2-tech" id="v2-spec-readout">{initial_meta} · TrueColor WebP q={quality}</span>
    </div>

    <div class="v2-controls" role="tablist">
      {buttons_html}
      <button type="button" class="v2-replay-btn" onclick="replayCurrent()" title="Phát lại từ Frame 0 (Phím R)">&#8635; Phát lại (Frame 0)</button>
    </div>

    <div class="v2-stage">
      <div id="v2-img-mount">
        <img id="v2-player-img" alt="{initial_title}" width="{width}" height="{height}" />
      </div>
      <div class="v2-progress-track"><div id="v2-progress-bar" class="v2-progress-bar"></div></div>
    </div>

    <div class="v2-meta">
      <div class="v2-meta-row">
        <div id="v2-clip-title" class="v2-title">{initial_title}</div>
      </div>
      <div id="v2-clip-caption" class="v2-caption">{initial_caption}</div>
    </div>
  </div>

  <script>
    const CLIPS = {payload_json};
    let activeIdx = 0;
    let replayNonce = 1;
    let animStartMs = performance.now();
    let rafHandle = 0;

    function buildFreshFrameZeroUri(dataUri) {{
      const commaIdx = dataUri.indexOf(',');
      if (commaIdx < 0) return dataUri;
      const rawB64 = dataUri.slice(commaIdx + 1);
      replayNonce += 1;
      return 'data:image/webp;r=' + replayNonce + ';base64,' + rawB64;
    }}

    function mountClipFromFrameZero(idx) {{
      const clip = CLIPS[idx];
      if (!clip) return;
      activeIdx = idx;
      const mount = document.getElementById('v2-img-mount');
      const freshImg = document.createElement('img');
      freshImg.id = 'v2-player-img';
      freshImg.alt = clip.title;
      freshImg.width = clip.width;
      freshImg.height = clip.height;
      const paramUri = buildFreshFrameZeroUri(clip.dataUri);
      freshImg.onerror = function () {{
        freshImg.onerror = null;
        freshImg.src = clip.dataUri;
      }};
      freshImg.src = paramUri;
      mount.replaceChildren(freshImg);

      document.getElementById('v2-clip-title').textContent = clip.title;
      document.getElementById('v2-clip-caption').textContent = clip.caption;
      document.getElementById('v2-spec-readout').textContent = clip.metaLabel + ' · TrueColor WebP q={quality}';

      const btns = document.querySelectorAll('.v2-btn');
      btns.forEach((b, bIdx) => {{
        if (bIdx === idx) b.classList.add('is-active');
        else b.classList.remove('is-active');
      }});
      animStartMs = performance.now();
    }}

    function selectClip(idx) {{
      mountClipFromFrameZero(idx);
    }}

    function replayCurrent() {{
      mountClipFromFrameZero(activeIdx);
    }}

    function tickProgress(nowMs) {{
      const clip = CLIPS[activeIdx];
      const bar = document.getElementById('v2-progress-bar');
      if (clip && bar && clip.totalDurationMs > 0) {{
        const pct = (((nowMs - animStartMs) % clip.totalDurationMs) / clip.totalDurationMs) * 100;
        bar.style.width = pct.toFixed(1) + '%';
      }}
      rafHandle = requestAnimationFrame(tickProgress);
    }}

    window.addEventListener('keydown', (ev) => {{
      if (ev.key === 'r' || ev.key === 'R') {{
        replayCurrent();
        return;
      }}
      const num = Number.parseInt(ev.key, 10);
      if (num >= 1 && num <= CLIPS.length) {{
        selectClip(num - 1);
      }} else if (ev.key === 'ArrowRight') {{
        selectClip((activeIdx + 1) % CLIPS.length);
      }} else if (ev.key === 'ArrowLeft') {{
        selectClip((activeIdx - 1 + CLIPS.length) % CLIPS.length);
      }}
    }});

    selectClip(0);
    rafHandle = requestAnimationFrame(tickProgress);
  </script>
</body>
</html>
"""


def build_single_viewer(spec: ViewerSpec, raw_root: str, out_dir: str) -> tuple[bool, int]:
    frames_by_tab: list[list[Image.Image]] = []
    for tab in spec.tabs:
        frames = load_trimmed_rgb_frames(raw_root, tab.folder)
        if not frames:
            print(f"[SKIP VIEWER] {spec.filename}: missing frames in {os.path.join(raw_root, tab.folder)}")
            return False, 0
        frames_by_tab.append(frames)

    def encode_rung(rung_idx: int) -> tuple[bytes, str]:
        w, h, q, step = QUALITY_LADDER[rung_idx]
        encoded_tabs: list[dict[str, object]] = []
        raw_webp_sum = 0
        actual_w, actual_h = w, h
        for tab, frames in zip(spec.tabs, frames_by_tab):
            b64_str, n_frames, frame_ms, webp_bytes = encode_animated_webp_b64(frames, w, h, q, step)
            raw_webp_sum += webp_bytes
            src_w, src_h = frames[0].size
            fit_h = max(120, int(round(src_h * w / max(1, src_w))))
            actual_w, actual_h = w, (fit_h if abs(fit_h - h) <= 36 else h)
            eff_fps = int(round(1000.0 / max(1, frame_ms)))
            total_ms = n_frames * frame_ms
            encoded_tabs.append(
                {
                    "id": tab.tab_id,
                    "buttonLabel": tab.button_label,
                    "title": tab.title,
                    "caption": tab.caption,
                    "width": actual_w,
                    "height": actual_h,
                    "frames": n_frames,
                    "fps": eff_fps,
                    "totalDurationMs": total_ms,
                    "metaLabel": f"{n_frames}f @ {eff_fps} FPS ({total_ms / 1000.0:.2f}s) · {actual_w}x{actual_h}",
                    "dataUri": f"data:image/webp;base64,{b64_str}",
                }
            )
        html_bytes = render_viewer_html(spec, encoded_tabs, actual_w, actual_h, q).encode("utf-8")
        desc = (
            f"{len(html_bytes) / (1024 * 1024):.3f} MiB ({len(html_bytes) / 1_000_000:.3f} MB, "
            f"rawWebP={raw_webp_sum / 1024.0:.1f} KB, {actual_w}x{actual_h}, q={q}, step={step})"
        )
        return html_bytes, desc

    cache: dict[int, tuple[bytes, str]] = {}

    def probe(idx: int) -> tuple[bytes, str]:
        if idx not in cache:
            cache[idx] = encode_rung(idx)
        return cache[idx]

    chosen_html_bytes, chosen_desc = probe(0)
    if len(chosen_html_bytes) > MAX_HTML_BYTES:
        lo, hi = 1, len(QUALITY_LADDER) - 1
        best_idx = hi
        while lo <= hi:
            mid = (lo + hi) // 2
            cand_bytes, _ = probe(mid)
            if len(cand_bytes) <= MAX_HTML_BYTES:
                best_idx = mid
                hi = mid - 1
            else:
                lo = mid + 1
        chosen_html_bytes, chosen_desc = probe(best_idx)

    if len(chosen_html_bytes) > HARD_CAP_HTML_BYTES:
        raise RuntimeError(
            f"{spec.filename} exceeded 1.95 MB hard cap: {len(chosen_html_bytes)} bytes ({chosen_desc})"
        )

    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, spec.filename)
    with open(out_path, "wb") as f:
        f.write(chosen_html_bytes)
    print(f"[BUILT VIEWER] {out_path} -> {chosen_desc}")
    return True, len(chosen_html_bytes)


def parse_args(argv: Sequence[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build <= 1.95 MB TrueColor Animated WebP HTML viewers for Vo Dang v2")
    parser.add_argument("--raw-dir", default=DEFAULT_RAW_DIR, help="Directory containing per-clip f_*.jpg folders")
    parser.add_argument("--out-dir", default=DEFAULT_OUT_DIR, help="Output directory for self-contained .html viewers")
    parser.add_argument(
        "--only",
        default=None,
        help="Optional substring or viewer filename filter (e.g. bo1, bo2, kiem_chi, w_e_r)",
    )
    return parser.parse_args(argv)


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv if argv is not None else sys.argv[1:])
    built_any = False

    for spec in VIEWER_SPECS:
        if args.only and args.only not in spec.filename:
            continue
        ok, _ = build_single_viewer(spec, args.raw_dir, args.out_dir)
        if ok:
            built_any = True

    if not built_any:
        print(f"[ERROR] No viewers could be built from raw_dir={args.raw_dir}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
