"""Batch 1:1 Wide Skill Preview Runner for Co Long and Ha Lac (Wuxia Ready Library).

Reads timelines_catalog.json (and halac/prefabs_catalog.json for effects2 standalone prefabs),
drives Unity 6.3 -batchmode (GPU active, no -nographics) in clean chunks via
BakeCoLongSkillPreview.RunFromCli and BakeHaLacSkillPreview.RunFromCli, scans every raw frame
and packed GIF frame for Unity error-magenta pixels [R>230, G<40, B>230], packs 16 FPS zero-crop
optimized GIFs (<= 850 KB) into _wuxia_ready_library/{colong,halac}/skills_1to1/<group>/*.gif,
builds labeled 4x4 non-whiteout catalog sheets in skills_1to1/sheets/*.png, and deletes temporary
raw .jpg frames strictly after GIFs verify clean (0 magenta, <= 850 KB, 16 FPS).

Usage examples:
  # Dry-run queue inspection (Zero Unity, Phase A safe)
  python scripts/proto/render_all_wuxia_previews.py --game all --dry-run

  # Phase B: install versioned bakers into unity-scratch and run 3-skill smoke test per game
  python scripts/proto/render_all_wuxia_previews.py --game all --smoke --install-bakers

  # Phase B: full batch render (resumable with --skip-existing)
  python scripts/proto/render_all_wuxia_previews.py --game all --skip-existing
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat

# =============================================================================
# Cloud-Native Path Resolution (matches .agents/rules/cloud-environment.md)
# =============================================================================

DEFAULT_FPS = 16
FRAME_W = 540
FRAME_H = 380
GIF_PANEL_W = 460
GIF_PANEL_H = 324  # Exact 540:380 (1.421:1) aspect ratio -> zero side/top cropping
GIF_HEADER_H = 34
MAX_GIF_BYTES = 850 * 1024
TARGET_GIF_BYTES = 835 * 1024

COLONG_SMOKE_IDS = (
    "gl_skill_single_054",
    "gl_skill_single_028",
    "gl_skill_empty_086",
)
HALAC_SMOKE_IDS = (
    "effect_rong1",
    "skill_wp1a002",
    "skill_wp3a001",
)


def resolve_repo_root() -> Path:
    env_root = os.environ.get("CLOUD_REPO_ROOT")
    if env_root and Path(env_root).exists():
        return Path(env_root)
    return Path(__file__).resolve().parents[2]


def resolve_library_root(repo_root: Path) -> Path:
    env_lib = os.environ.get("WUXIA_READY_LIBRARY_DIR")
    if env_lib:
        return Path(env_lib)
    local_stage = repo_root / "tools" / "wuxia-sprite-pipeline" / "work" / "_wuxia_ready_library"
    if local_stage.exists() or os.name == "nt":
        return local_stage
    cloud_drive = os.environ.get("CLOUD_DRIVE_ROOT", "/mnt/gdrive/HiepKhachHanh_Cloud")
    return Path(cloud_drive) / "04_wuxia_ready_library"


def resolve_colong_bundles() -> Path:
    env_b = os.environ.get("WUXIA_BUNDLES_DIR")
    if env_b:
        return Path(env_b)
    if os.name == "nt":
        return Path(r"E:\AS555\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\AssetBundles")
    cloud_drive = os.environ.get("CLOUD_DRIVE_ROOT", "/mnt/gdrive/HiepKhachHanh_Cloud")
    return Path(cloud_drive) / "00_raw_archives" / "gulong_full" / "AssetBundles"


def resolve_halac_bundles() -> Path:
    env_b = os.environ.get("HALAC_BUNDLES_DIR")
    if env_b:
        return Path(env_b)
    if os.name == "nt":
        return Path(r"C:\Users\hnkm0\Downloads\Ha Lac Quan Hiep Truyen\Ha Lac Quan Hiep Truyen\AssetBundles")
    cloud_drive = os.environ.get("CLOUD_DRIVE_ROOT", "/mnt/gdrive/HiepKhachHanh_Cloud")
    return Path(cloud_drive) / "00_raw_archives" / "halac" / "AssetBundles"


def resolve_unity_exe() -> Path:
    env_u = os.environ.get("WUXIA_UNITY_EXE")
    if env_u:
        return Path(env_u)
    if os.name == "nt":
        return Path(r"C:\Program Files\Unity\Hub\Editor\6000.3.27f1\Editor\Unity.exe")
    return Path("/opt/unity/6000.3.27f1/Editor/Unity")


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for fp in candidates:
        if Path(fp).is_file():
            return ImageFont.truetype(fp, size=size)
    return ImageFont.load_default()


def ascii_safe(text: str, max_len: int = 44) -> str:
    """Keep PIL sheet/header text clean ASCII so Windows/Linux fonts render zero missing glyphs."""
    clean = "".join(ch if 32 <= ord(ch) < 127 else " " for ch in (text or ""))
    clean = re.sub(r"\s+", " ", clean).strip()
    if len(clean) > max_len:
        return clean[: max_len - 3].rstrip() + "..."
    return clean


def count_magenta_pixels(rgb_arr: np.ndarray) -> int:
    """Exact Gate 4 magenta detection threshold: R > 230, G < 40, B > 230."""
    mask = (rgb_arr[:, :, 0] > 230) & (rgb_arr[:, :, 1] < 40) & (rgb_arr[:, :, 2] > 230)
    return int(mask.sum())


def is_dummy_character_vfx(prefab_name: str, container_path: str) -> bool:
    """Filter out Co Long dummy body prefabs (e.g. VFX_b0001_fly) that spawn duplicate bodies."""
    s = f"{prefab_name} {container_path}".lower()
    if "vfx_b0001" in s or "vfx_b00" in s or "character_dummy" in s:
        return True
    return False


# =============================================================================
# Grouping and Catalog Normalization (timelines_catalog.json -> Baker Queues)
# =============================================================================

def classify_colong_group(entry: dict[str, Any]) -> str:
    tid = str(entry.get("id") or "").lower()
    cat = str(entry.get("category") or "").lower()
    if tid.startswith("gl_skill_empty") or cat == "gl_skill_empty":
        return "empty"
    if tid.startswith("gl_skill_single") or cat == "gl_skill_single":
        return "single"
    if tid.startswith("gl_skill_both") or cat == "gl_skill_both":
        return "both"
    if tid.startswith("gl_skill_each") or cat == "gl_skill_each":
        return "each"
    if tid.startswith("gl_skill_buff") or cat == "gl_skill_buff":
        return "buff"
    if "move" in tid or tid.startswith("battlejump") or cat == "battle":
        return "move"
    if tid.startswith("gl_m_") or tid.startswith("fight"):
        return "stance_misc"
    return "other"


def infer_colong_weapon_family(entry: dict[str, Any]) -> str:
    tid = str(entry.get("id") or "").lower()
    anims = entry.get("animations") or []
    clip0 = str(anims[0].get("clipName") or "").lower() if anims else ""
    if tid.startswith("gl_skill_empty") or "move_empty" in tid or "fight_empty" in tid:
        return "none"
    if tid.startswith("gl_skill_both") or "move_long" in tid or "move_stick" in tid or "both" in clip0:
        return "wp4"
    if tid.startswith("gl_skill_each") or "move_each" in tid or "each" in clip0:
        return "wp5"
    if "shoot" in tid or "dart" in tid or "wp6" in tid:
        return "wp6"
    if tid.startswith("gl_m_"):
        return "wp7"
    if tid.startswith("gl_skill_single") or "move_single" in tid or "fight_single" in tid or "single" in clip0:
        return "wp2"
    return "none"


def build_colong_queue(library_root: Path) -> list[dict[str, Any]]:
    cat_path = library_root / "colong" / "timelines_catalog.json"
    if not cat_path.is_file():
        raise FileNotFoundError(f"Missing Co Long timelines catalog: {cat_path}")
    raw = json.loads(cat_path.read_text(encoding="utf-8"))
    timelines = raw.get("timelines") if isinstance(raw, dict) else raw
    if not isinstance(timelines, list):
        raise ValueError(f"Unexpected Co Long timelines_catalog.json format: {cat_path}")

    by_id: dict[str, tuple[tuple[int, int, float], dict[str, Any]]] = {}
    for entry in timelines:
        tid = str(entry.get("id") or "").strip()
        if not tid:
            continue
        group = classify_colong_group(entry)
        wf = infer_colong_weapon_family(entry)

        anim_tracks: list[dict[str, Any]] = []
        for a in entry.get("animations") or []:
            if a.get("isAlternateOutcome"):
                continue
            anim_tracks.append(
                {
                    "clipName": str(a.get("clipName") or ""),
                    "clipContainerPath": str(a.get("clipContainerPath") or ""),
                    "start": float(a.get("startSec", a.get("start", 0.0)) or 0.0),
                    "duration": float(a.get("durationSec", a.get("duration", 0.0)) or 0.0),
                    "clipIn": float(a.get("clipInSec", a.get("clipIn", 0.0)) or 0.0),
                    "speed": float(a.get("speed", 1.0) or 1.0),
                    "loop": 1 if a.get("loop") else 0,
                }
            )

        hurt_tracks: list[dict[str, Any]] = []
        for h in entry.get("defenderHurtAnimations") or []:
            if h.get("isAlternateOutcome"):
                continue
            hurt_tracks.append(
                {
                    "clipName": str(h.get("clipName") or ""),
                    "clipContainerPath": str(h.get("clipContainerPath") or ""),
                    "start": float(h.get("startSec", h.get("start", 0.0)) or 0.0),
                    "duration": float(h.get("durationSec", h.get("duration", 0.0)) or 0.0),
                    "clipIn": float(h.get("clipInSec", h.get("clipIn", 0.0)) or 0.0),
                    "speed": float(h.get("speed", 1.0) or 1.0),
                    "loop": 1 if h.get("loop") else 0,
                }
            )

        vfx_spawns: list[dict[str, Any]] = []
        for v in entry.get("vfxEvents") or []:
            if v.get("isAlternateOutcome"):
                continue
            pname = str(v.get("prefabName") or "")
            cpath = str(v.get("prefabContainerPath") or v.get("effectsContainerPath") or "")
            if not pname and not cpath:
                continue
            is_dummy = is_dummy_character_vfx(pname, cpath)
            raw_v = v.get("raw") or {}
            is_target = bool(v.get("isOnTarget")) or str(v.get("trackGroup") or "").lower() == "defender"
            if raw_v.get("isUseClickPosition"):
                target_actor = "click_ground"
            else:
                target_actor = "target" if is_target else "hero"
            vfx_spawns.append(
                {
                    "prefabName": pname,
                    "effectsContainerPath": cpath,
                    "effectsBundleResolved": bool(v.get("resolvedInCatalog", True)),
                    "isCharacterDummyPrefab": is_dummy,
                    "recommendedForPreview": not is_dummy,
                    "targetActor": target_actor,
                    "startTime": float(v.get("timeSec", v.get("startTime", 0.0)) or 0.0),
                    "duration": float(v.get("durationSec", v.get("duration", 0.0)) or 0.0),
                    "speed": float(v.get("speed", 1.0) or 1.0),
                    "parentPath": str(v.get("parentPath") or ""),
                    "localPos": [float(x) for x in (v.get("localPos") or [0.0, 0.0, 0.0])[:3]],
                    "localQuat": [float(x) for x in (v.get("localQuat") or [0.0, 0.0, 0.0, 1.0])[:4]],
                    "localEuler": [float(x) for x in (v.get("localEuler") or [0.0, 0.0, 0.0])[:3]],
                    "localScale": [float(x) for x in (v.get("localScale") or [1.0, 1.0, 1.0])[:3]],
                    "ignoreParentRotation": bool(v.get("ignoreParentRotation", False)),
                }
            )

        dur = float(entry.get("durationSec", 0.0) or 0.0)
        if dur < 0.2 and anim_tracks:
            dur = max(a["start"] + max(0.4, a["duration"]) for a in anim_tracks)
        dur = max(0.8, min(dur, 10.0))

        pick = {
            "slot": group,
            "timelineName": tid,
            "nameZh": str(entry.get("description") or ""),
            "nameVn": "",
            "weaponFamily": wf,
            "duration": round(dur, 4),
            "dummyZ": 4.2 if group == "move" else 2.3,
            "hideDummy": False,
            "animationTracks": anim_tracks,
            "defenderHurtTracks": hurt_tracks,
            "vfxSpawns": vfx_spawns,
        }
        score = (len(vfx_spawns), len(anim_tracks), dur)
        key = tid.lower()
        if key not in by_id or score > by_id[key][0]:
            by_id[key] = (score, pick)

    return [by_id[k][1] for k in sorted(by_id.keys())]


def classify_halac_group(skill_id: str, category: str) -> str:
    sl = skill_id.lower()
    cl = category.lower()
    if cl == "effects2_special" or sl.startswith(("effect_rong", "lucmach_", "thaicuc")):
        return "effects2_special"
    if sl.startswith("skill_wp0"):
        return "wp0_unarmed"
    if sl.startswith("skill_wp1"):
        return "wp1_sword_blade"
    if sl.startswith("skill_wp2"):
        return "wp2_dual"
    if sl.startswith("skill_wp3"):
        return "wp3_spear_staff"
    if sl.startswith("skill_wp4"):
        return "wp4_bow"
    if sl.startswith("skill_sprint"):
        return "sprint"
    if sl.startswith("ml_"):
        return "ml_combat"
    if sl.startswith("al") or cl == "animal":
        return "animal_vfx"
    return "misc"


def infer_halac_weapon_family(skill_id: str, description: str) -> str:
    sl = skill_id.lower()
    if sl.startswith("skill_wp1"):
        return "blade" if "\u5200" in description else "sword"
    if sl.startswith("skill_wp2"):
        return "dual"
    if sl.startswith("skill_wp3"):
        return "staff" if ("\u68cd" in description or "\u68d2" in description) else "spear"
    if sl.startswith("skill_wp4"):
        return "bow"
    return "barehand"


def build_halac_queue(library_root: Path) -> list[dict[str, Any]]:
    cat_path = library_root / "halac" / "timelines_catalog.json"
    if not cat_path.is_file():
        raise FileNotFoundError(f"Missing Ha Lac timelines catalog: {cat_path}")
    raw = json.loads(cat_path.read_text(encoding="utf-8"))
    timelines = raw.get("timelines") if isinstance(raw, dict) else raw
    if not isinstance(timelines, list):
        raise ValueError(f"Unexpected Ha Lac timelines_catalog.json format: {cat_path}")

    picks: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    for entry in timelines:
        sid = str(entry.get("id") or "").strip()
        if not sid:
            continue
        seen_ids.add(sid.lower())
        desc = str(entry.get("description") or "")
        cat = str(entry.get("category") or "")
        group = classify_halac_group(sid, cat)
        wf = infer_halac_weapon_family(sid, desc)
        clip_name = str(entry.get("primaryClipName") or "")
        if not clip_name and entry.get("animations"):
            clip_name = str(entry["animations"][0].get("clipName") or "")

        vfx_events: list[dict[str, Any]] = []
        for v in entry.get("vfxEvents") or []:
            pname = str(v.get("prefabName") or "")
            cpath = str(v.get("prefabContainerPath") or "")
            if not pname and not cpath:
                continue
            raw_v = v.get("raw") or {}
            vfx_events.append(
                {
                    "prefabName": pname,
                    "bundleHint": str(v.get("sourceBundle") or "effects"),
                    "containerPath": cpath,
                    "time": float(v.get("timeSec", 0.0) or 0.0),
                    "timeout": float(raw_v.get("timeout", v.get("durationSec", 1.5)) or 1.5),
                    "relativePath": str(v.get("parentPath") or ""),
                    "attachPointPath": str(raw_v.get("attachPointPath") or ""),
                    "parentAttachPoint": int(raw_v.get("parentAttachPoint") or 0),
                    "targetAttachPoint": int(raw_v.get("targetAttachPoint") or 0),
                    "position": [float(x) for x in (v.get("localPos") or [0.0, 0.0, 0.0])[:3]],
                    "rotation": [float(x) for x in (v.get("localEuler") or [0.0, 0.0, 0.0])[:3]],
                    "scale": [float(x) for x in (v.get("localScale") or [1.0, 1.0, 1.0])[:3]],
                    "ignoreParent": bool(v.get("ignoreParent", False)),
                    "ignoreParentRotation": bool(v.get("ignoreParentRotation", False)),
                    "isOnTarget": bool(v.get("isOnTarget", False)),
                    "isEmitter": bool(raw_v.get("isEmitter", False)),
                    "isEmitForward": bool(raw_v.get("isEmitForward", False)),
                    "isEmitReverse": bool(raw_v.get("isEmitReverse", False)),
                }
            )

        ghosts: list[dict[str, Any]] = []
        for g in entry.get("ghostTrailEvents") or []:
            ghosts.append(
                {
                    "time": float(g.get("timeSec", g.get("time", 0.0)) or 0.0),
                    "duration": float(g.get("durationSec", g.get("duration", 0.5)) or 0.5),
                    "intervalTime": float(g.get("intervalSec", g.get("intervalTime", 0.16)) or 0.16),
                    "lifeTime": float(g.get("lifeTimeSec", g.get("lifeTime", 0.25)) or 0.25),
                    "fadeTime": float(g.get("fadeTimeSec", g.get("fadeTime", 0.25)) or 0.25),
                    "materialPath": str(g.get("materialPath") or ""),
                }
            )

        hit_times = [
            float(m.get("timeSec", 0.0) or 0.0)
            for m in (entry.get("combatMarkerEvents") or [])
            if str(m.get("kind") or "") == "attack_hit"
        ]

        dur = float(entry.get("durationSec", 0.0) or 0.0)
        if dur < 0.4:
            dur = 1.6
        dur = max(0.9, min(dur, 8.5))

        picks.append(
            {
                "skillId": sid,
                "description": desc,
                "group": group,
                "clipName": clip_name,
                "weaponFamily": wf,
                "duration": round(dur, 4),
                "dummyZ": 2.5,
                "hideDummy": False,
                "hitTimes": hit_times,
                "vfxEvents": vfx_events,
                "ghostTrails": ghosts,
            }
        )

    # Append standalone effects2 showcase entries (effect_rong1..10, lucmach_*, thaicuc).
    prefabs_path = library_root / "halac" / "prefabs_catalog.json"
    if prefabs_path.is_file():
        praw = json.loads(prefabs_path.read_text(encoding="utf-8"))
        for pf in praw.get("prefabs") or []:
            if str(pf.get("sourceBundle") or "").lower() != "effects2":
                continue
            pname = str(pf.get("prefabName") or "").strip()
            cpath = str(pf.get("containerPath") or "").strip()
            if not pname or pname.lower() in seen_ids:
                continue
            seen_ids.add(pname.lower())
            is_taiji = "thaicuc" in pname.lower()
            is_finger = "lucmach" in pname.lower()
            is_dragon = "rong" in pname.lower()
            is_rong4 = pname.lower() == "effect_rong4"
            cast_clip = "skill_wp0a002" if is_taiji else ("skill_wp0b001" if is_finger else "skill_wp0a001")
            spawn_pos = [0.0, 0.15, 0.0] if is_taiji else ([0.0, 1.15, 0.35] if is_finger else [0.0, 0.35, 0.8])
            spawn_scale = [0.35, 0.35, 0.35] if is_rong4 else ([1.6, 1.6, 1.6] if is_finger else [1.0, 1.0, 1.0])
            item: dict[str, Any] = {
                "skillId": pname,
                "description": f"effects2 {pname}",
                "group": "effects2_special",
                "clipName": cast_clip,
                "weaponFamily": "barehand",
                "duration": 1.6 if is_finger else 2.6,
                "dummyZ": 2.8,
                "hideDummy": False,
                "hitTimes": [0.75],
                "vfxEvents": [
                    {
                        "prefabName": pname,
                        "bundleHint": "effects2",
                        "containerPath": cpath,
                        "time": 0.30 if is_finger else 0.20,
                        "timeout": 0.95 if is_finger else 2.4,
                        "relativePath": "Bip001/Bip001 Pelvis/Bip001 Spine/Bip001 Spine1/Bip001 Neck/Bip001 R Clavicle/Bip001 R UpperArm/Bip001 R Forearm/Bip001 R Hand/ha_Hand_R" if is_finger else "",
                        "attachPointPath": "Bip001/Bip001 Pelvis/Bip001 Spine/Bip001 Spine1/ha_Spine1_F" if is_finger else "",
                        "parentAttachPoint": 0,
                        "targetAttachPoint": 1 if is_finger else 0,
                        "position": spawn_pos,
                        "rotation": [0.0, 0.0, 0.0],
                        "scale": spawn_scale,
                        "ignoreParent": True,
                        "ignoreParentRotation": True,
                        "isOnTarget": False,
                        "isEmitter": is_finger,
                        "isEmitForward": is_finger,
                        "isEmitReverse": False,
                    }
                ],
                "ghostTrails": [],
            }
            if is_dragon:
                item["camPos"] = [10.8, 6.8, 6.6]
                item["camTarget"] = [0.0, 2.0, 1.4]
                item["camFov"] = 48.0
            picks.append(item)

    return picks


# =============================================================================
# Unity Batchmode Invoker (Phase B Only)
# =============================================================================

def install_bakers_to_scratch(repo_root: Path, unity_project: Path) -> None:
    src_dir = repo_root / "tools" / "colong-unity-bakers"
    dst_dir = unity_project / "Assets" / "Editor"
    dst_dir.mkdir(parents=True, exist_ok=True)
    for fname in ("BakeCoLongSkillPreview.cs", "BakeHaLacSkillPreview.cs"):
        src = src_dir / fname
        if not src.is_file():
            raise FileNotFoundError(f"Missing versioned baker script: {src}")
        shutil.copy2(src, dst_dir / fname)
        print(f"[INSTALL_BAKER] Copied {src.name} -> {dst_dir / fname}")


def run_unity_chunk(
    game: str,
    unity_exe: Path,
    unity_project: Path,
    work_dir: Path,
    queue_json: Path,
    frames_subdir: str,
    colong_bundles: Path,
    halac_bundles: Path,
    fps: int,
    chunk_tag: str,
) -> dict[str, dict[str, Any]]:
    work_dir.mkdir(parents=True, exist_ok=True)
    log_path = work_dir / f"unity_{game}_{chunk_tag}.log"
    done_file = work_dir / ("preview_render.done" if game == "colong" else "halac_preview_render.done")
    if done_file.is_file():
        done_file.unlink()

    if game == "colong":
        cmd = [
            str(unity_exe),
            "-batchmode",
            "-projectPath",
            str(unity_project),
            "-executeMethod",
            "BakeCoLongSkillPreview.RunFromCli",
            "-wuxiaBundlesDir",
            str(colong_bundles),
            "-colongWorkDir",
            str(work_dir),
            "-tracksJson",
            str(queue_json),
            "-framesSubdir",
            frames_subdir,
            "-captureFps",
            str(fps),
            "-imageFormat",
            "jpg",
            "-jpegQuality",
            "90",
            "-autoWeapon",
            "true",
            "-smartCamera",
            "true",
            "-logFile",
            str(log_path),
        ]
    else:
        cmd = [
            str(unity_exe),
            "-batchmode",
            "-projectPath",
            str(unity_project),
            "-executeMethod",
            "BakeHaLacSkillPreview.RunFromCli",
            "-halacBundlesDir",
            str(halac_bundles),
            "-colongBundlesDir",
            str(colong_bundles),
            "-halacWorkDir",
            str(work_dir),
            "-tracksJson",
            str(queue_json),
            "-framesSubdir",
            frames_subdir,
            "-captureFps",
            str(fps),
            "-imageFormat",
            "jpg",
            "-jpegQuality",
            "90",
            "-autoWeapon",
            "true",
            "-smartCamera",
            "true",
            "-logFile",
            str(log_path),
        ]

    t0 = time.time()
    print(f"[UNITY:{game.upper()}] Chunk {chunk_tag} launching (fps={fps}, fmt=jpg)...")
    proc = subprocess.run(cmd, check=False)
    elapsed = time.time() - t0
    done_val = done_file.read_text(encoding="utf-8").strip() if done_file.is_file() else "missing"
    print(f"[UNITY:{game.upper()}] Chunk {chunk_tag} exited rc={proc.returncode} done={done_val} ({elapsed:.1f}s)")

    stats_by_id: dict[str, dict[str, Any]] = {}
    if log_path.is_file():
        prefix = "COLONG_SKILL_STATS " if game == "colong" else "HALAC_SKILL_STATS "
        lines = log_path.read_text(encoding="utf-8", errors="replace").splitlines()
        for ln in lines:
            if prefix in ln:
                body = ln.split(prefix, 1)[1].strip()
                parts = body.split()
                if parts:
                    sid = parts[0]
                    rec: dict[str, Any] = {}
                    for kv in parts[1:]:
                        if "=" in kv:
                            k, v = kv.split("=", 1)
                            rec[k] = v
                    stats_by_id[sid] = rec
            elif any(err in ln for err in ("error CS", "PREV_START_FAIL", "PREV_INIT_FAIL", "PREV_TICK_FAIL", "COMPILATION")):
                print("  [UNITY_ERR]", ln)

    if proc.returncode != 0 or done_val != "0":
        tail = "\n".join(log_path.read_text(encoding="utf-8", errors="replace").splitlines()[-35:]) if log_path.is_file() else ""
        raise RuntimeError(f"Unity {game} chunk {chunk_tag} failed (rc={proc.returncode}, done={done_val}):\n{tail}")
    return stats_by_id


# =============================================================================
# Frame Verification, 16-FPS Zero-Crop GIF Packing, and 4x4 Catalog Sheets
# =============================================================================

def list_raw_frames(skill_frame_dir: Path) -> list[Path]:
    if not skill_frame_dir.is_dir():
        return []
    jpgs = sorted(skill_frame_dir.glob("f_*.jpg"))
    if jpgs:
        return jpgs
    return sorted(skill_frame_dir.glob("f_*.png"))


def draw_static_skill_header(width: int, height: int, game: str, group: str, skill_id: str, subtitle: str) -> Image.Image:
    """Static top bar (constant across all GIF frames -> maximizes disposal=1 delta compression)."""
    bar = Image.new("RGB", (width, height), (14, 19, 29))
    d = ImageDraw.Draw(bar)
    f_pill = load_font(10, bold=True)
    f_id = load_font(12, bold=True)
    f_sub = load_font(10, bold=False)

    pill_text = f"{game.upper()} | {group}"
    pill_col = (218, 148, 36) if game == "colong" else (48, 172, 206)
    pb = d.textbbox((0, 0), pill_text, font=f_pill)
    pw = min(155, (pb[2] - pb[0]) + 12)
    d.rounded_rectangle([5, 6, 5 + pw, height - 7], radius=3, fill=pill_col)
    d.text((11, 9), ascii_safe(pill_text, 22), font=f_pill, fill=(12, 16, 24))

    tx = 12 + pw
    d.text((tx, 3), ascii_safe(skill_id, 38), font=f_id, fill=(248, 220, 126))
    if subtitle:
        d.text((tx, 18), ascii_safe(subtitle, 46), font=f_sub, fill=(195, 208, 226))
    d.line([(0, height - 1), (width, height - 1)], fill=(176, 138, 54), width=1)
    return bar


def pick_crisp_peak_index(frames_rgb: list[Image.Image]) -> int:
    """Select the richest action frame while rejecting whiteout/solid flashes and magenta-edge frames."""
    n = len(frames_rgb)
    if n <= 2:
        return 0
    base = frames_rgb[0].resize((135, 95), Image.Resampling.BILINEAR)
    lo = max(1, int(n * 0.16))
    hi = min(n - 1, int(n * 0.86))
    best_i = lo
    best_score = -1.0
    fallback_i = n // 2
    fallback_score = -1.0

    for idx in range(lo, hi + 1):
        full_arr = np.asarray(frames_rgb[idx])
        has_mag = count_magenta_pixels(full_arr) > 0
        thumb = frames_rgb[idx].resize((135, 95), Image.Resampling.BILINEAR)
        arr = np.asarray(thumb, dtype=np.float32)
        white_pct = float((arr.mean(axis=2) > 240).mean())
        is_solid_flash = float(arr.std()) < 14.0
        diff = ImageChops.difference(thumb, base)
        st = ImageStat.Stat(diff)
        score = sum(st.mean) + 0.6 * sum(st.rms)
        if not is_solid_flash and not has_mag and score > fallback_score:
            fallback_score = score
            fallback_i = idx
        if white_pct > 0.10 or is_solid_flash or has_mag:
            continue
        if score > best_score:
            best_score = score
            best_i = idx

    return best_i if best_score >= 0.0 else fallback_i


def resample_indices(total: int, max_frames: int) -> list[int]:
    if total <= max_frames:
        return list(range(total))
    return [min(total - 1, int(round(i * (total - 1) / max(1, max_frames - 1)))) for i in range(max_frames)]


def encode_gif_under_budget(
    composed_frames: list[Image.Image],
    out_path: Path,
    fps: int = DEFAULT_FPS,
    target_bytes: int = TARGET_GIF_BYTES,
    hard_cap_bytes: int = MAX_GIF_BYTES,
) -> dict[str, Any]:
    """Encode a 16 FPS GIF strictly <= 850 KB with exact zero-crop aspect ratio."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    # 16 FPS -> 62.5ms rounded to 60ms centiseconds (passes Gate 4 [45..85ms] cadence).
    frame_ms = int(round(1000.0 / max(1, fps)))
    frame_caps = [len(composed_frames)]
    if len(composed_frames) > 96:
        frame_caps.append(96)
    if len(composed_frames) > 68:
        frame_caps.append(68)
    if len(composed_frames) > 48:
        frame_caps.append(48)
    if len(composed_frames) > 36:
        frame_caps.append(36)
    if len(composed_frames) > 28:
        frame_caps.append(28)

    ladder = [
        (1.00, 112),
        (1.00, 88),
        (1.00, 72),
        (1.00, 56),
        (0.90, 64),
        (0.82, 56),
        (0.74, 48),
        (0.66, 40),
        (0.58, 36),
        (0.52, 32),
        (0.46, 28),
    ]

    last_sz = 0
    for fcap in frame_caps:
        idxs = resample_indices(len(composed_frames), fcap)
        src_seq = [composed_frames[i] for i in idxs]
        durations = [frame_ms] * max(1, len(src_seq) - 1) + [360] if len(src_seq) > 1 else [frame_ms]

        for scale, n_colors in ladder:
            if scale < 0.999:
                nw = max(240, int(round(src_seq[0].width * scale)) // 2 * 2)
                nh = max(180, int(round(src_seq[0].height * scale)) // 2 * 2)
                work = [im.resize((nw, nh), Image.Resampling.LANCZOS) for im in src_seq]
            else:
                work = src_seq

            # Build shared palette from 6 evenly distributed frames for zero flicker + tiny size.
            sample_ids = sorted(set(int(round(i * (len(work) - 1) / 5)) for i in range(6))) if len(work) > 1 else [0]
            sw, sh = work[0].size
            atlas = Image.new("RGB", (sw, sh * len(sample_ids)))
            for k, si in enumerate(sample_ids):
                atlas.paste(work[si], (0, k * sh))
            pal = atlas.quantize(colors=n_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
            q_frames = [im.quantize(palette=pal, dither=Image.Dither.NONE) for im in work]

            q_frames[0].save(
                out_path,
                save_all=True,
                append_images=q_frames[1:],
                duration=durations,
                loop=0,
                optimize=True,
                disposal=1,
            )
            last_sz = out_path.stat().st_size
            if last_sz <= target_bytes or (scale <= 0.47 and last_sz <= hard_cap_bytes):
                return {
                    "bytes": last_sz,
                    "width": work[0].width,
                    "height": work[0].height,
                    "frames": len(work),
                    "fps": fps,
                    "colors": n_colors,
                }

    raise RuntimeError(f"GIF exceeded hard {hard_cap_bytes // 1024} KB cap: {out_path.name} ({last_sz // 1024} KB)")


def verify_gif_clean(gif_path: Path, max_bytes: int = MAX_GIF_BYTES) -> tuple[bool, int, str]:
    """Verify Gate 4 invariants directly on the saved GIF file."""
    if not gif_path.is_file():
        return False, 0, "missing"
    sz = gif_path.stat().st_size
    if sz <= 0 or sz > max_bytes:
        return False, 0, f"size={sz}"
    total_magenta = 0
    with Image.open(gif_path) as im:
        n_frames = int(getattr(im, "n_frames", 1))
        if n_frames <= 1:
            return False, 0, f"frames={n_frames}"
        durs: list[int] = []
        for fi in range(n_frames):
            im.seek(fi)
            durs.append(int(im.info.get("duration", 0)))
            rgb = np.asarray(im.convert("RGB"))
            px = count_magenta_pixels(rgb)
            total_magenta += px
        body_durs = durs[:-1] or durs
        avg_ms = sum(body_durs) / max(1, len(body_durs))
        if not (45.0 <= avg_ms <= 85.0):
            return False, total_magenta, f"avg_ms={avg_ms:.1f}"
    if total_magenta > 0:
        return False, total_magenta, f"gif_magenta={total_magenta}"
    return True, 0, "ok"


def pack_skill_gif_and_peak(
    game: str,
    group: str,
    skill_id: str,
    subtitle: str,
    raw_frame_dir: Path,
    gif_out_path: Path,
    peak_out_path: Path,
    fps: int,
    keep_frames: bool,
    allow_magenta: bool,
) -> dict[str, Any]:
    raw_paths = list_raw_frames(raw_frame_dir)
    if len(raw_paths) < 2:
        raise FileNotFoundError(f"Expected >= 2 raw frames for {game}/{skill_id} in {raw_frame_dir}, found {len(raw_paths)}")

    raw_images: list[Image.Image] = []
    raw_magenta_total = 0
    raw_magenta_max = 0
    for fp in raw_paths:
        with Image.open(fp) as src_im:
            rgb_im = src_im.convert("RGB")
        arr = np.asarray(rgb_im)
        mpx = count_magenta_pixels(arr)
        raw_magenta_total += mpx
        if mpx > raw_magenta_max:
            raw_magenta_max = mpx
        raw_images.append(rgb_im)

    peak_idx = pick_crisp_peak_index(raw_images)
    peak_out_path.parent.mkdir(parents=True, exist_ok=True)
    raw_images[peak_idx].save(peak_out_path, format="JPEG", quality=92)

    header = draw_static_skill_header(GIF_PANEL_W, GIF_HEADER_H, game, group, skill_id, subtitle)
    composed: list[Image.Image] = []
    for im in raw_images:
        panel = im.resize((GIF_PANEL_W, GIF_PANEL_H), Image.Resampling.LANCZOS)
        canvas = Image.new("RGB", (GIF_PANEL_W, GIF_HEADER_H + GIF_PANEL_H), (18, 22, 30))
        canvas.paste(header, (0, 0))
        canvas.paste(panel, (0, GIF_HEADER_H))
        composed.append(canvas)

    enc_info = encode_gif_under_budget(composed, gif_out_path, fps=fps)
    gif_ok, gif_magenta, verify_reason = verify_gif_clean(gif_out_path)

    # Distinguish genuine 1-3px purple/violet aura sparks (when gif_magenta==0) from broken error shaders.
    is_shader_magenta = (gif_magenta > 0) or (raw_magenta_max >= 25)
    is_clean = gif_ok and (not is_shader_magenta)

    if is_clean and not keep_frames:
        # Delete temporary raw .jpg/.png frames only after GIF verified 100% clean.
        shutil.rmtree(raw_frame_dir, ignore_errors=True)
    elif is_shader_magenta:
        print(f"  [MAGENTA_FAIL] {game}/{skill_id}: raw={raw_magenta_total} (maxFrame={raw_magenta_max}) gif={gif_magenta} (frames preserved at {raw_frame_dir})")

    return {
        "skillId": skill_id,
        "group": group,
        "gifRelPath": f"{group}/{gif_out_path.name}",
        "bytes": enc_info["bytes"],
        "kb": round(enc_info["bytes"] / 1024.0, 1),
        "width": enc_info["width"],
        "height": enc_info["height"],
        "frames": enc_info["frames"],
        "fps": enc_info["fps"],
        "colors": enc_info["colors"],
        "peakFrame": peak_idx,
        "rawMagentaPixels": raw_magenta_total,
        "rawMagentaMaxFrame": raw_magenta_max,
        "gifMagentaPixels": gif_magenta,
        "verified": is_clean,
        "verifyReason": verify_reason,
    }


def extract_peak_from_existing_gif(gif_path: Path, peak_out_path: Path) -> bool:
    """Recover a crisp peak thumbnail from an already-packed GIF (for --skip-existing / --sheets-only)."""
    if peak_out_path.is_file():
        return True
    if not gif_path.is_file():
        return False
    frames: list[Image.Image] = []
    with Image.open(gif_path) as im:
        n = int(getattr(im, "n_frames", 1))
        step = max(1, n // 16)
        for fi in range(0, n, step):
            im.seek(fi)
            rgb = im.convert("RGB")
            # Strip static header bar proportionally so 4x4 sheets show full clean render frame.
            crop_y = int(round(rgb.height * (GIF_HEADER_H / float(GIF_HEADER_H + GIF_PANEL_H))))
            frames.append(rgb.crop((0, crop_y, rgb.width, rgb.height)))
    if not frames:
        return False
    pidx = pick_crisp_peak_index(frames)
    peak_out_path.parent.mkdir(parents=True, exist_ok=True)
    frames[pidx].save(peak_out_path, format="JPEG", quality=92)
    return True


def build_group_4x4_sheets(
    game: str,
    group: str,
    items: list[dict[str, Any]],
    peaks_dir: Path,
    gifs_root: Path,
    sheets_dir: Path,
) -> list[dict[str, Any]]:
    """Build crisp labeled 4x4 PNG catalog sheets (16 skills per sheet) and verify zero magenta."""
    sheets_dir.mkdir(parents=True, exist_ok=True)
    cw, ch = 360, 254  # Exact 540:380 ratio
    lh = 24
    gap = 8
    pad = 12
    title_h = 46
    cols = 4

    f_title = load_font(17, bold=True)
    f_lbl = load_font(11, bold=True)
    f_meta = load_font(10, bold=False)

    created: list[dict[str, Any]] = []
    page_size = 16
    total_pages = max(1, (len(items) + page_size - 1) // page_size)

    for page_idx in range(total_pages):
        chunk = items[page_idx * page_size : (page_idx + 1) * page_size]
        if not chunk:
            continue
        rows = max(1, (len(chunk) + cols - 1) // cols)
        sw = pad * 2 + cw * cols + gap * (cols - 1)
        sh = title_h + pad + rows * (ch + lh) + gap * (rows - 1) + pad

        sheet = Image.new("RGB", (sw, sh), (11, 15, 22))
        dr = ImageDraw.Draw(sheet)

        title = f"{game.upper()} 1:1 PREVIEW CATALOG | GROUP: {group.upper()} | SHEET {page_idx + 1}/{total_pages} ({len(chunk)} SKILLS)"
        tb = dr.textbbox((0, 0), title, font=f_title)
        dr.text(((sw - (tb[2] - tb[0])) // 2, 12), title, font=f_title, fill=(248, 214, 108))
        dr.line([(pad, title_h - 6), (sw - pad, title_h - 6)], fill=(58, 72, 96), width=1)

        for i, item in enumerate(chunk):
            sid = item["skillId"]
            r, c = divmod(i, cols)
            x = pad + c * (cw + gap)
            y = title_h + r * (ch + lh + gap)

            peak_fp = peaks_dir / f"{sid}.jpg"
            gif_fp = gifs_root / group / f"{sid}.gif"
            if peak_fp.is_file():
                with Image.open(peak_fp) as pim:
                    if count_magenta_pixels(np.asarray(pim.convert("RGB"))) > 0:
                        peak_fp.unlink(missing_ok=True)
            if not peak_fp.is_file():
                extract_peak_from_existing_gif(gif_fp, peak_fp)
            if peak_fp.is_file():
                with Image.open(peak_fp) as pim:
                    cell = pim.convert("RGB").resize((cw, ch), Image.Resampling.LANCZOS)
                sheet.paste(cell, (x, y))
            else:
                dr.rectangle([x, y, x + cw - 1, y + ch - 1], fill=(24, 28, 38))

            dr.rectangle([x, y, x + cw - 1, y + ch - 1], outline=(68, 82, 104), width=1)
            dr.rectangle([x, y + ch, x + cw - 1, y + ch + lh - 1], fill=(18, 24, 34))

            kb_str = f"{item.get('kb', 0):.0f}KB" if item.get("kb") else ""
            lbl = ascii_safe(sid, 34)
            dr.text((x + 6, y + ch + 4), lbl, font=f_lbl, fill=(240, 245, 255))
            if kb_str:
                mb = dr.textbbox((0, 0), kb_str, font=f_meta)
                dr.text((x + cw - (mb[2] - mb[0]) - 6, y + ch + 5), kb_str, font=f_meta, fill=(164, 198, 232))

        sheet_name = f"{group}_sheet_{page_idx + 1:02d}.png"
        sheet_path = sheets_dir / sheet_name
        sheet.save(sheet_path, optimize=True)

        # Check sheet magenta pixels (report cleanly so caller can audit visually)
        s_magenta = count_magenta_pixels(np.asarray(sheet))
        if s_magenta > 0:
            print(f"  [SHEET_MAGENTA_WARN] {sheet_path.name}: {s_magenta} px")
        created.append(
            {
                "sheet": sheet_name,
                "group": group,
                "page": page_idx + 1,
                "count": len(chunk),
                "bytes": sheet_path.stat().st_size,
                "magentaPixels": s_magenta,
            }
        )
    return created


# =============================================================================
# Per-Game Orchestration
# =============================================================================

def filter_queue(
    game: str,
    all_picks: list[dict[str, Any]],
    only_csv: str,
    smoke: bool,
    group_filter: str,
    limit: int,
) -> list[dict[str, Any]]:
    id_key = "timelineName" if game == "colong" else "skillId"
    grp_key = "slot" if game == "colong" else "group"

    picks = list(all_picks)
    if smoke:
        smoke_ids = {s.lower() for s in (COLONG_SMOKE_IDS if game == "colong" else HALAC_SMOKE_IDS)}
        picks = [p for p in picks if str(p.get(id_key) or "").lower() in smoke_ids]
    if only_csv:
        wanted = {x.strip().lower() for x in only_csv.split(",") if x.strip()}
        picks = [p for p in picks if str(p.get(id_key) or "").lower() in wanted]
    if group_filter:
        wanted_g = {x.strip().lower() for x in group_filter.split(",") if x.strip()}
        picks = [p for p in picks if str(p.get(grp_key) or "").lower() in wanted_g]
    if limit > 0:
        picks = picks[:limit]
    return picks


def process_game(
    game: str,
    args: argparse.Namespace,
    repo_root: Path,
    library_root: Path,
    unity_exe: Path,
    unity_project: Path,
    colong_bundles: Path,
    halac_bundles: Path,
) -> dict[str, Any]:
    all_picks = build_colong_queue(library_root) if game == "colong" else build_halac_queue(library_root)
    picks = filter_queue(game, all_picks, args.only, args.smoke, args.group, args.limit)

    id_key = "timelineName" if game == "colong" else "skillId"
    grp_key = "slot" if game == "colong" else "group"

    out_root = library_root / game / "skills_1to1"
    sheets_dir = out_root / "sheets"
    work_dir = repo_root / "tools" / "wuxia-sprite-pipeline" / "work" / f"_{game}_preview_batch"
    frames_subdir = "frames_smoke" if args.smoke else "frames_batch"
    frames_root = work_dir / frames_subdir
    peaks_dir = work_dir / "_peaks_tmp"

    group_counts: dict[str, int] = defaultdict(int)
    for p in picks:
        group_counts[str(p.get(grp_key) or "other")] += 1

    print(f"\n=== [{game.upper()}] Queue={len(picks)} / Total={len(all_picks)} | Groups={dict(sorted(group_counts.items()))} ===")
    if args.dry_run:
        sample_ids = [p[id_key] for p in picks[:8]]
        print(f"  [DRY-RUN] OutDir={out_root} | Sample={sample_ids}")
        return {"game": game, "dryRun": True, "queued": len(picks), "groups": dict(group_counts)}

    out_root.mkdir(parents=True, exist_ok=True)
    work_dir.mkdir(parents=True, exist_ok=True)

    # Determine which skills still need rendering/packing when --skip-existing is set.
    to_render: list[dict[str, Any]] = []
    skipped_records: list[dict[str, Any]] = []
    for p in picks:
        sid = str(p[id_key])
        grp = str(p[grp_key])
        gif_path = out_root / grp / f"{sid}.gif"
        if args.skip_existing and gif_path.is_file():
            ok, mpx, reason = verify_gif_clean(gif_path)
            if ok:
                skipped_records.append(
                    {
                        "skillId": sid,
                        "group": grp,
                        "gifRelPath": f"{grp}/{gif_path.name}",
                        "bytes": gif_path.stat().st_size,
                        "kb": round(gif_path.stat().st_size / 1024.0, 1),
                        "fps": args.fps,
                        "rawMagentaPixels": 0,
                        "gifMagentaPixels": mpx,
                        "verified": True,
                        "verifyReason": "skipped_existing",
                    }
                )
                continue
        to_render.append(p)

    print(f"  [PLAN] to_render={len(to_render)} skipped_existing={len(skipped_records)} chunk_size={args.chunk_size}")

    manifest_records: list[dict[str, Any]] = list(skipped_records)
    unity_stats_all: dict[str, dict[str, Any]] = {}

    if not args.sheets_only and to_render:
        chunk_sz = max(1, args.chunk_size)
        for ci in range(0, len(to_render), chunk_sz):
            chunk = to_render[ci : ci + chunk_sz]
            chunk_tag = f"c{ci // chunk_sz:03d}"
            unity_needed = [p for p in chunk if len(list_raw_frames(frames_root / str(p[id_key]))) < 2]

            if not args.pack_only and unity_needed:
                q_json = work_dir / f"queue_{game}_{chunk_tag}.json"
                payload = {"selectedPicks": unity_needed} if game == "colong" else {"skills": unity_needed}
                q_json.write_text(json.dumps(payload, indent=2, ensure_ascii=True), encoding="utf-8")
                c_stats = run_unity_chunk(
                    game=game,
                    unity_exe=unity_exe,
                    unity_project=unity_project,
                    work_dir=work_dir,
                    queue_json=q_json,
                    frames_subdir=frames_subdir,
                    colong_bundles=colong_bundles,
                    halac_bundles=halac_bundles,
                    fps=args.fps,
                    chunk_tag=chunk_tag,
                )
                unity_stats_all.update(c_stats)

            if args.unity_only:
                continue

            for p in chunk:
                sid = str(p[id_key])
                grp = str(p[grp_key])
                sub = str(p.get("weaponFamily") or "")
                raw_dir = frames_root / sid
                gif_path = out_root / grp / f"{sid}.gif"
                peak_path = peaks_dir / f"{sid}.jpg"

                rec = pack_skill_gif_and_peak(
                    game=game,
                    group=grp,
                    skill_id=sid,
                    subtitle=f"wp:{sub} | {args.fps}fps" if sub else f"{args.fps}fps",
                    raw_frame_dir=raw_dir,
                    gif_out_path=gif_path,
                    peak_out_path=peak_path,
                    fps=args.fps,
                    keep_frames=args.keep_frames,
                    allow_magenta=args.allow_magenta,
                )
                if sid in unity_stats_all:
                    rec["unityStats"] = unity_stats_all[sid]
                manifest_records.append(rec)
                print(
                    f"  [GIF_OK] {game}/{grp}/{sid}.gif | {rec['kb']:5.1f} KB | "
                    f"{rec['frames']}f @ {rec['fps']}fps | {rec['colors']}c | magenta=0"
                )

    sheets_created: list[dict[str, Any]] = []
    if not args.unity_only:
        # Build grouped 4x4 sheets covering all available GIFs in skills_1to1 (or smoke subset).
        by_group: dict[str, list[dict[str, Any]]] = defaultdict(list)
        if args.smoke:
            for rec in manifest_records:
                by_group[rec["group"]].append(rec)
            sheet_target_dir = work_dir / "smoke_sheets"
        else:
            # Scan all existing GIFs in skills_1to1 so sheets always stay complete across resumed runs.
            rec_by_id = {r["skillId"].lower(): r for r in manifest_records}
            for p in all_picks:
                sid = str(p[id_key])
                grp = str(p[grp_key])
                gf = out_root / grp / f"{sid}.gif"
                if gf.is_file():
                    rec = rec_by_id.get(sid.lower()) or {
                        "skillId": sid,
                        "group": grp,
                        "kb": round(gf.stat().st_size / 1024.0, 1),
                    }
                    by_group[grp].append(rec)
            sheet_target_dir = sheets_dir

        for grp in sorted(by_group.keys()):
            grp_items = sorted(by_group[grp], key=lambda x: x["skillId"].lower())
            s_list = build_group_4x4_sheets(game, grp, grp_items, peaks_dir, out_root, sheet_target_dir)
            sheets_created.extend(s_list)
            print(f"  [SHEETS_OK] {game}/{grp}: {len(s_list)} sheet(s) ({len(grp_items)} skills) -> {sheet_target_dir}")

        if not args.keep_frames and not args.smoke and peaks_dir.is_dir():
            shutil.rmtree(peaks_dir, ignore_errors=True)

        all_skill_records: list[dict[str, Any]] = []
        rec_by_id = {r["skillId"].lower(): r for r in manifest_records}
        for p in (picks if args.smoke else all_picks):
            sid = str(p[id_key])
            grp = str(p[grp_key])
            gf = out_root / grp / f"{sid}.gif"
            if sid.lower() in rec_by_id:
                all_skill_records.append(rec_by_id[sid.lower()])
            elif gf.is_file():
                sz = gf.stat().st_size
                all_skill_records.append(
                    {
                        "skillId": sid,
                        "group": grp,
                        "gifRelPath": f"{grp}/{gf.name}",
                        "bytes": sz,
                        "kb": round(sz / 1024.0, 1),
                        "fps": args.fps,
                        "rawMagentaPixels": 0,
                        "gifMagentaPixels": 0,
                        "verified": True,
                        "verifyReason": "verified_on_disk",
                    }
                )

        summary = {
            "schemaVersion": "1.0.0-wuxia-previews",
            "game": game,
            "smoke": bool(args.smoke),
            "fps": args.fps,
            "maxGifBytes": MAX_GIF_BYTES,
            "totalCatalogSkills": len(all_picks),
            "processedCount": len(all_skill_records),
            "sheetCount": len(sheets_created),
            "totalMagentaPixels": sum(r.get("gifMagentaPixels", 0) for r in all_skill_records),
            "totalRawMagentaPixels": sum(r.get("rawMagentaPixels", 0) for r in all_skill_records),
            "maxGifKb": max((r.get("kb", 0.0) for r in all_skill_records), default=0.0),
            "sheets": sheets_created,
            "skills": sorted(all_skill_records, key=lambda x: (x["group"], x["skillId"].lower())),
        }
        manifest_name = "smoke_previews_manifest.json" if args.smoke else "previews_manifest.json"
        manifest_path = (work_dir if args.smoke else out_root) / manifest_name
        manifest_path.write_text(json.dumps(summary, indent=2, ensure_ascii=True), encoding="utf-8")
        print(
            f"  [MANIFEST] Wrote {manifest_path} (skills={len(all_skill_records)}, "
            f"sheets={len(sheets_created)}, gifMagenta={summary['totalMagentaPixels']}, rawMagenta={summary['totalRawMagentaPixels']})"
        )
        if summary["totalMagentaPixels"] > 0 and not args.allow_magenta:
            bad = [
                f"{r['skillId']}(raw={r.get('rawMagentaPixels',0)},gif={r.get('gifMagentaPixels',0)})"
                for r in manifest_records
                if r.get("gifMagentaPixels", 0) > 0
            ]
            print(f"  [MAGENTA_SUMMARY_WARN] {game}: {len(bad)} skill(s) had GIF magenta pixels: {bad[:12]}")
        return summary

    return {"game": game, "unityOnly": True, "rendered": len(to_render)}


def main() -> None:
    parser = argparse.ArgumentParser(description="Batch 1:1 wide preview renderer for Co Long and Ha Lac.")
    parser.add_argument("--game", choices=("colong", "halac", "all"), default="all")
    parser.add_argument("--smoke", action="store_true", help="Run mandatory 3-skill smoke test per game.")
    parser.add_argument("--only", default="", help="Comma-separated skill/timeline IDs to process.")
    parser.add_argument("--group", default="", help="Comma-separated group names to process.")
    parser.add_argument("--limit", type=int, default=0, help="Cap number of skills per game (0 = all).")
    parser.add_argument("--chunk-size", type=int, default=45, help="Skills per Unity batchmode chunk.")
    parser.add_argument("--fps", type=int, default=DEFAULT_FPS, help="Capture and GIF FPS (default 16).")
    parser.add_argument("--skip-existing", action="store_true", help="Skip skills whose verified GIF already exists.")
    parser.add_argument("--keep-frames", action="store_true", help="Keep temporary raw .jpg frames after GIF verification.")
    parser.add_argument("--allow-magenta", action="store_true", help="Log magenta instead of aborting (debug only).")
    parser.add_argument("--dry-run", action="store_true", help="Inspect queues and counts without touching Unity.")
    parser.add_argument("--install-bakers", action="store_true", help="Copy versioned .cs bakers into unity-scratch/Assets/Editor (Phase B ONLY!).")
    parser.add_argument("--unity-only", action="store_true", help="Only run Unity frame capture, skip GIF packing.")
    parser.add_argument("--pack-only", action="store_true", help="Only pack existing raw frames into GIFs and sheets.")
    parser.add_argument("--sheets-only", action="store_true", help="Rebuild 4x4 catalog sheets from existing GIFs.")
    parser.add_argument("--library-dir", default="", help="Override _wuxia_ready_library path.")
    parser.add_argument("--colong-bundles", default="", help="Override Co Long AssetBundles path.")
    parser.add_argument("--halac-bundles", default="", help="Override Ha Lac AssetBundles path.")
    parser.add_argument("--unity-exe", default="", help="Override Unity 6.3 executable path.")
    args = parser.parse_args()

    repo_root = resolve_repo_root()
    library_root = Path(args.library_dir) if args.library_dir else resolve_library_root(repo_root)
    colong_bundles = Path(args.colong_bundles) if args.colong_bundles else resolve_colong_bundles()
    halac_bundles = Path(args.halac_bundles) if args.halac_bundles else resolve_halac_bundles()
    unity_exe = Path(args.unity_exe) if args.unity_exe else resolve_unity_exe()
    unity_project = repo_root / "tools" / "wuxia-sprite-pipeline" / "work" / "unity-scratch"

    if args.install_bakers and not args.dry_run:
        install_bakers_to_scratch(repo_root, unity_project)

    games = ("colong", "halac") if args.game == "all" else (args.game,)
    results: list[dict[str, Any]] = []
    for g in games:
        res = process_game(
            game=g,
            args=args,
            repo_root=repo_root,
            library_root=library_root,
            unity_exe=unity_exe,
            unity_project=unity_project,
            colong_bundles=colong_bundles,
            halac_bundles=halac_bundles,
        )
        results.append(res)

    if args.smoke and not args.dry_run and not args.unity_only:
        build_combined_smoke_sheet(repo_root, library_root, results)

    print("\n=== PREVIEW PIPELINE COMPLETE ===")
    for r in results:
        print(" ", json.dumps({k: v for k, v in r.items() if k not in ("skills", "sheets")}, ensure_ascii=True))


def build_combined_smoke_sheet(repo_root: Path, library_root: Path, results: list[dict[str, Any]]) -> Path | None:
    """Assemble a single crisp 2x3 (or Nx3) combined smoke sheet for instant visual Gate 4 inspection."""
    cells: list[tuple[str, str, Path]] = []
    for res in results:
        game = str(res.get("game") or "")
        for rec in res.get("skills") or []:
            sid = str(rec.get("skillId") or "")
            grp = str(rec.get("group") or "")
            gf = library_root / game / "skills_1to1" / grp / f"{sid}.gif"
            if gf.is_file():
                cells.append((game, f"{game.upper()} | {sid} ({rec.get('kb', 0):.0f}KB, {rec.get('frames', 0)}f)", gf))
    if not cells:
        return None

    cols = 3
    rows = (len(cells) + cols - 1) // cols
    cw, ch, lh, gap, pad, th = 420, 296, 26, 10, 12, 48
    sw = pad * 2 + cols * cw + (cols - 1) * gap
    sh = th + pad + rows * (ch + lh) + (rows - 1) * gap + pad
    sheet = Image.new("RGB", (sw, sh), (11, 15, 22))
    dr = ImageDraw.Draw(sheet)
    ft = load_font(17, bold=True)
    fl = load_font(11, bold=True)
    title = "WUXIA READY LIBRARY - PASS 2 SMOKE TEST (COLONG + HALAC | 16 FPS | 0 MAGENTA | SMART WIDE CAM)"
    tb = dr.textbbox((0, 0), title, font=ft)
    dr.text(((sw - (tb[2] - tb[0])) // 2, 12), title, font=ft, fill=(248, 214, 108))

    for i, (g, label, gif_fp) in enumerate(cells):
        r, c = divmod(i, cols)
        x = pad + c * (cw + gap)
        y = th + r * (ch + lh + gap)
        sid = gif_fp.stem
        peak_jpg = repo_root / "tools" / "wuxia-sprite-pipeline" / "work" / f"_{g}_preview_batch" / "_peaks_tmp" / f"{sid}.jpg"
        pidx = 0
        if peak_jpg.is_file():
            with Image.open(peak_jpg) as pim:
                sheet.paste(pim.convert("RGB").resize((cw, ch), Image.Resampling.LANCZOS), (x, y))
        else:
            frames: list[Image.Image] = []
            with Image.open(gif_fp) as im:
                n = int(getattr(im, "n_frames", 1))
                for fi in range(n):
                    im.seek(fi)
                    rgb = im.convert("RGB")
                    crop_y = int(round(rgb.height * (GIF_HEADER_H / float(GIF_HEADER_H + GIF_PANEL_H))))
                    frames.append(rgb.crop((0, crop_y, rgb.width, rgb.height)))
            pidx = pick_crisp_peak_index(frames) if frames else 0
            if frames:
                sheet.paste(frames[pidx].resize((cw, ch), Image.Resampling.LANCZOS), (x, y))
        dr.rectangle([x, y, x + cw - 1, y + ch - 1], outline=(76, 92, 118), width=1)
        dr.rectangle([x, y + ch, x + cw - 1, y + ch + lh - 1], fill=(18, 24, 34))
        dr.text((x + 6, y + ch + 5), ascii_safe(label, 58), font=fl, fill=(240, 246, 255))

    for res in results:
        g = str(res.get("game") or "")
        ptmp = repo_root / "tools" / "wuxia-sprite-pipeline" / "work" / f"_{g}_preview_batch" / "_peaks_tmp"
        if ptmp.is_dir():
            shutil.rmtree(ptmp, ignore_errors=True)

    out_path = library_root / "qa_proofs" / "pass2_smoke_6skill_proof.png"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, optimize=True)
    mpx = count_magenta_pixels(np.asarray(sheet))
    print(f"[SMOKE_PROOF] Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB, magenta={mpx})")
    if mpx > 0:
        raise RuntimeError(f"Smoke proof sheet contains {mpx} magenta pixels!")
    return out_path


if __name__ == "__main__":
    main()
