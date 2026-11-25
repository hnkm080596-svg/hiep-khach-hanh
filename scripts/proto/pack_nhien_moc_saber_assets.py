"""Repeatable exporter for Thieu Lam #3 (Nhien Moc Tu Bi Dao) modular saber GLB
and shared bone-only Hero saber animation pack GLB (ba026 + dd001 compatible).

Strictly read-only against AssetBundles/character, AssetBundles/animation, and
base hero GLBs (public/assets/ws3d/actors/vo_mon_nam_ba026.glb & vo_mon_nu_dd001.glb).

Outputs:
  1. public/assets/ws3d/weapons/wp3001a_saber.glb (<= 500 KB)
     - Authentic Co Long wp3001a (Thieu Lam Cuu Hoan Gioi Dao, 2,696 tris, ~1.20m)
       with wp3018_D diffuse, wp3018_N normal, and ORM metallic-roughness maps,
       pre-aligned to ha_Hand_R identity frame (0, 0, 0) matching Unity 6.3 1:1.
  2. public/assets/ws3d/actors/anims/hero_anim_thieu_lam_dao.glb (<= 1.2 MB)
     - Shared bone-only animation pack (12 clips, 24 FPS combat / 12 FPS idle,
       rotation-only child tracks + Bip001 Pelvis relative translation so it binds
       identically to both vo_mon_nam_ba026.glb and vo_mon_nu_dd001.glb, 0 XZ drift):
       * combat_idle_saber
       * attack_nm_tu_bi_1, attack_nm_tu_bi_2, attack_nm_tu_bi_3
       * attack_nm_phach_tuyet_1, attack_nm_phach_tuyet_2, attack_nm_phach_tuyet_3
       * skill_nm_bat_phuong
       * skill_nm_khai_thien
       * skill_nm_nhat_thiem_dash
       * skill_nm_nhat_thiem_reappear
       * skill_nm_tu_bi_roar
  3. Proof contact sheet (scratch/nhien_moc_rig_proof.png) verifying wp3001a grip
     on ha_Hand_R across all 12 clips + dd001 female shared-pack compatibility.

Usage:
  python scripts/proto/pack_nhien_moc_saber_assets.py
"""

from __future__ import annotations

import argparse
import json
import math
import os
import struct
import subprocess
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
CONFIG_PATH = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "config.json"
DEFAULT_BUNDLES_DIR = Path(
    os.environ.get("WUXIA_BUNDLES_DIR", r"E:\AS555\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\AssetBundles")
)
DEFAULT_UNITY_EXE = Path(
    os.environ.get("WUXIA_UNITY_EXE", r"C:\Program Files\Unity\Hub\Editor\6000.3.27f1\Editor\Unity.exe")
)
DEFAULT_BLENDER_EXE = Path(
    os.environ.get("WUXIA_BLENDER_EXE", r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe")
)
DEFAULT_UNITY_PROJECT = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "unity-scratch"
DEFAULT_WORK_DIR = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "_nhien_moc_rig_work"

ACTORS_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "actors"
WEAPON_OUT_PATH = REPO_ROOT / "public" / "assets" / "ws3d" / "weapons" / "wp3001a_saber.glb"
ANIM_PACK_OUT_PATH = ACTORS_DIR / "anims" / "hero_anim_thieu_lam_dao.glb"
DEFAULT_PROOF_PATH = Path(
    os.environ.get(
        "NHIEN_MOC_RIG_PROOF_OUT",
        r"C:\Users\hnkm0\.gemini\antigravity\brain\964573dc-73b5-4539-ba34-7efdb8856add\scratch\nhien_moc_rig_proof.png",
    )
)
DEFAULT_PROGRESSION_PROOF_PATH = Path(
    os.environ.get(
        "NHIEN_MOC_PROGRESSION_PROOF_OUT",
        r"C:\Users\hnkm0\.gemini\antigravity\brain\964573dc-73b5-4539-ba34-7efdb8856add\scratch\nhien_moc_fix_4x6_proof.png",
    )
)
DEFAULT_RECOVERY_PROOF_PATH = Path(
    os.environ.get(
        "NHIEN_MOC_RECOVERY_PROOF_OUT",
        r"C:\Users\hnkm0\.gemini\antigravity\brain\964573dc-73b5-4539-ba34-7efdb8856add\scratch\nhien_moc_tu_bi_3_recovery_proof.png",
    )
)
DEFAULT_ROAR_PROOF_PATH = Path(
    os.environ.get(
        "NHIEN_MOC_ROAR_PROOF_OUT",
        r"C:\Users\hnkm0\.gemini\antigravity\brain\964573dc-73b5-4539-ba34-7efdb8856add\nhien_moc_roar_054_proof.png",
    )
)

FPS = 24
MAX_WEAPON_BYTES = 500 * 1024
MAX_ANIM_PACK_BYTES = 1200 * 1024
GROUND_TARGET_FOOT_Z = 0.155
GROUND_MAX_PELVIS_UP_M = 0.015
IDLE_RECOVERY_BLEND_START: dict[str, int] = {
    "attack_nm_tu_bi_3": 17,
    "skill_nm_tu_bi_roar": 40,
}

# Exact 12 canonical clips and frame timings (24 FPS combat, 12 FPS idle)
CLIP_TIMING_TABLE: tuple[dict[str, Any], ...] = (
    {
        "action": "combat_idle_saber",
        "source": "fight_single_idle04",
        "fps": 12,
        "frames": 37,
        "durationSec": 3.000,
        "loop": True,
    },
    {
        "action": "attack_nm_tu_bi_1",
        "source": "gl_skill_single_100 [f02..f25]",
        "fps": 24,
        "frames": 24,
        "durationSec": round(23 / 24.0, 4),
        "contactFrame": 7,
        "chainStartFrame": 0,
        "chainFollowThroughFrame": 15,
        "loop": False,
    },
    {
        "action": "attack_nm_tu_bi_2",
        "source": "gl_skill_single_101 [f02..f25]",
        "fps": 24,
        "frames": 24,
        "durationSec": round(23 / 24.0, 4),
        "contactFrame": 7,
        "chainStartFrame": 1,
        "chainFollowThroughFrame": 15,
        "loop": False,
    },
    {
        "action": "attack_nm_tu_bi_3",
        "source": "gl_skill_single_015 [f02..f29]",
        "fps": 24,
        "frames": 28,
        "durationSec": round(27 / 24.0, 4),
        "contactFrame": 8,
        "chainStartFrame": 1,
        "chainFollowThroughFrame": 20,
        "loop": False,
    },
    {
        "action": "attack_nm_phach_tuyet_1",
        "source": "gl_skill_single_012 [f12..f33]",
        "fps": 24,
        "frames": 22,
        "durationSec": round(21 / 24.0, 4),
        "contactFrame": 7,
        "chainStartFrame": 0,
        "chainFollowThroughFrame": 13,
        "loop": False,
    },
    {
        "action": "attack_nm_phach_tuyet_2",
        "source": "gl_skill_single_012 [f24..f45]",
        "fps": 24,
        "frames": 22,
        "durationSec": round(21 / 24.0, 4),
        "contactFrame": 7,
        "chainStartFrame": 1,
        "chainFollowThroughFrame": 16,
        "loop": False,
    },
    {
        "action": "attack_nm_phach_tuyet_3",
        "source": "gl_skill_single_012 [f41..f68]",
        "fps": 24,
        "frames": 28,
        "durationSec": round(27 / 24.0, 4),
        "contactFrame": 10,
        "chainStartFrame": 1,
        "chainFollowThroughFrame": 16,
        "loop": False,
    },
    {
        "action": "skill_nm_bat_phuong",
        "source": "gl_skill_single_093 (anim gl_skill_single_011 [f04..f36])",
        "fps": 24,
        "frames": 33,
        "durationSec": round(32 / 24.0, 4),
        "contactFrame": 16,
        "loop": False,
    },
    {
        "action": "skill_nm_khai_thien",
        "source": "gl_skill_single_094 (anim gl_skill_single_039 [f00..f57])",
        "fps": 24,
        "frames": 58,
        "durationSec": round(57 / 24.0, 4),
        "contactFrame": 39,
        "loop": False,
    },
    {
        "action": "skill_nm_nhat_thiem_dash",
        "source": "skill_MA0303_c01 [anim 0.417s..1.125s, preview f04..f21]",
        "fps": 24,
        "frames": 18,
        "durationSec": round(17 / 24.0, 4),
        "contactFrame": 4,
        "loop": False,
    },
    {
        "action": "skill_nm_nhat_thiem_reappear",
        "source": "gl_skill_single_093 (anim gl_skill_single_011 [f14..f35])",
        "fps": 24,
        "frames": 22,
        "durationSec": round(21 / 24.0, 4),
        "contactFrame": 6,
        "loop": False,
    },
    {
        "action": "skill_nm_tu_bi_roar",
        "source": "gl_skill_single_054 [f00..f49]",
        "fps": 24,
        "frames": 50,
        "durationSec": round(49 / 24.0, 4),
        "contactFrame": 24,
        "loop": False,
    },
)


def resolve_unitypy_site_packages() -> str:
    env_p = os.environ.get("UNITYPY_SITE_PACKAGES", "").strip()
    if env_p:
        return env_p
    if CONFIG_PATH.is_file():
        cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        up = str(cfg.get("unitypy_site_packages", "")).strip()
        if up:
            return up
    return ""


# ============================================================================
# STAGE 1A: EXTRACT WP3001A HIGH-POLY MESH + DIFFUSE/NORMAL/ORM VIA UNITYPY
# ============================================================================

def extract_raw_wp3001a_from_bundle(bundles_dir: Path, work_dir: Path) -> tuple[Path, Path, Path, Path]:
    up_path = resolve_unitypy_site_packages()
    if up_path and up_path not in sys.path:
        sys.path.insert(0, up_path)
    import numpy as np  # type: ignore
    import UnityPy  # type: ignore
    from PIL import Image  # type: ignore

    work_dir.mkdir(parents=True, exist_ok=True)
    obj_out = work_dir / "raw_wp3001a.obj"
    tex_d_out = work_dir / "wp3001a_D.png"
    tex_n_out = work_dir / "wp3001a_N.png"
    tex_orm_out = work_dir / "wp3001a_ORM.png"

    print(f"[STAGE 1A] Extracting wp3001a (2,696 tris) + wp3018 D/N/ORM textures from {bundles_dir / 'character'}...")
    env = UnityPy.load(str(bundles_dir / "character"))
    pf = env.container["assets/character/weapon/wp3/wp3001/prefab/wp3001a.prefab"].read()

    # Walk wp3001a prefab to follow exact MeshFilter and Material PPtrs (avoiding duplicate low-poly mesh!)
    target_mesh = None
    target_mat = None

    def walk(go: Any) -> None:
        nonlocal target_mesh, target_mat
        tr = None
        for cp in go.m_Components:
            c = cp.read()
            cn = type(c).__name__
            if cn == "Transform":
                tr = c
            elif cn == "MeshFilter" and c.m_Mesh.path_id and target_mesh is None:
                target_mesh = c.m_Mesh.read()
            elif cn in ("MeshRenderer", "SkinnedMeshRenderer") and target_mat is None:
                if cn == "SkinnedMeshRenderer" and c.m_Mesh.path_id and target_mesh is None:
                    target_mesh = c.m_Mesh.read()
                for mp in c.m_Materials:
                    if mp.path_id:
                        target_mat = mp.read()
                        break
        if tr is not None:
            for chp in tr.m_Children:
                walk(chp.read().m_GameObject.read())

    walk(pf)
    if target_mesh is None or target_mat is None:
        raise RuntimeError("Failed to locate wp3001a MeshFilter/Material inside wp3001a.prefab")

    obj_txt = target_mesh.export()
    obj_out.write_text(obj_txt, encoding="utf-8")
    v_cnt = sum(1 for ln in obj_txt.splitlines() if ln.startswith("v "))
    f_cnt = sum(1 for ln in obj_txt.splitlines() if ln.startswith("f "))
    print(f"  [OK] Extracted wp3001a OBJ ({v_cnt} verts, {f_cnt} tris) -> {obj_out}")

    te = target_mat.m_SavedProperties.m_TexEnvs
    pairs = te.items() if isinstance(te, dict) else te
    tex_map: dict[str, Any] = {}
    for tk, tv in pairs:
        if tv.m_Texture.path_id:
            tex_map[tk] = tv.m_Texture.read()

    # Diffuse (512x512 crisp 256-color indexed RGBA PNG)
    img_d = tex_map["_MainTex"].image.convert("RGBA").resize((512, 512), Image.Resampling.LANCZOS)
    img_d_q = img_d.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    img_d_q.save(tex_d_out, format="PNG", optimize=True)
    print(f"  [OK] Diffuse {tex_map['_MainTex'].m_Name} -> {tex_d_out} ({tex_d_out.stat().st_size / 1024:.1f} KB)")

    # Normal (256x256 RGB PNG reconstructed cleanly from Unity DXT5nm/normal encoding if needed)
    if "_BumpMap" in tex_map:
        raw_n = tex_map["_BumpMap"].image.convert("RGBA").resize((256, 256), Image.Resampling.LANCZOS)
        arr_n = np.asarray(raw_n, dtype=np.float32) / 255.0
        # Detect DXT5nm (alpha holds X, G holds Y, R ~= 1.0) vs standard tangent RGB normal
        if float(arr_n[:, :, 0].mean()) > 0.92 and float(arr_n[:, :, 3].std()) > 0.02:
            nx = arr_n[:, :, 3] * 2.0 - 1.0
            ny = arr_n[:, :, 1] * 2.0 - 1.0
            nz = np.sqrt(np.clip(1.0 - nx * nx - ny * ny, 0.0, 1.0))
            out_n = np.stack([(nx * 0.5 + 0.5), (ny * 0.5 + 0.5), (nz * 0.5 + 0.5)], axis=-1)
            img_n = Image.fromarray((np.clip(out_n, 0.0, 1.0) * 255.0).astype(np.uint8), mode="RGB")
        else:
            img_n = raw_n.convert("RGB")
        img_n.save(tex_n_out, format="PNG", optimize=True)
        print(f"  [OK] Normal  {tex_map['_BumpMap'].m_Name} -> {tex_n_out} ({tex_n_out.stat().st_size / 1024:.1f} KB)")
    else:
        Image.new("RGB", (4, 4), (128, 128, 255)).save(tex_n_out, format="PNG", optimize=True)

    # MetallicGloss / ORM (256x256 glTF standard: R=AO, G=Roughness, B=Metallic)
    if "_MetallicGlossMap" in tex_map:
        raw_m = tex_map["_MetallicGlossMap"].image.convert("RGBA").resize((256, 256), Image.Resampling.LANCZOS)
        am = np.asarray(raw_m, dtype=np.uint8)
        # Unity StandardRoughness / MetallicGlossMap: R=metallic, G=roughness (or A=smoothness if RGB uniform)
        metallic = am[:, :, 0]
        if float(am[:, :, 1].std()) > 4.0:
            roughness = am[:, :, 1]
        else:
            roughness = 255 - am[:, :, 3]
        ao = np.full_like(metallic, 255)
        orm = np.stack([ao, roughness, metallic], axis=-1)
        Image.fromarray(orm, mode="RGB").save(tex_orm_out, format="PNG", optimize=True)
        print(f"  [OK] ORM     {tex_map['_MetallicGlossMap'].m_Name} -> {tex_orm_out} ({tex_orm_out.stat().st_size / 1024:.1f} KB)")
    else:
        Image.new("RGB", (4, 4), (255, 110, 180)).save(tex_orm_out, format="PNG", optimize=True)

    return obj_out, tex_d_out, tex_n_out, tex_orm_out


# ============================================================================
# STAGE 1B: UNITY 6.3 BATCH BAKER (12 SABER CLIPS + HA_HAND_R CALIBRATION)
# ============================================================================

UNITY_CS_TEMPLATE = r"""// Auto-generated by scripts/proto/pack_nhien_moc_saber_assets.py (read-only AssetBundles).
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

public static class BakeNhienMocSaberAnims
{
    private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    private static string ResolveArg(string flag, string envVar)
    {
        var args = Environment.GetCommandLineArgs();
        for (int i = 0; i + 1 < args.Length; i++)
            if (string.Equals(args[i], flag, StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(args[i + 1]))
                return args[i + 1].Trim();
        var ev = Environment.GetEnvironmentVariable(envVar);
        return string.IsNullOrWhiteSpace(ev) ? null : ev.Trim();
    }

    private static string WorkDir => Path.GetFullPath(ResolveArg("-nmWorkDir", "NHIEN_MOC_RIG_WORK_DIR"));
    private static string BundlesDir => Path.GetFullPath(ResolveArg("-wuxiaBundlesDir", "WUXIA_BUNDLES_DIR"));
    private static string FlagPath => Path.Combine(WorkDir, "bake_nm.flag");
    private static string DonePath => Path.Combine(WorkDir, "bake_nm.done");

    private static bool _started;
    private static bool _exiting;
    private static int _editWaitTicks;
    private static int _exitCode;

    public static void RunFromCli()
    {
        try
        {
            Directory.CreateDirectory(WorkDir);
            if (File.Exists(DonePath)) File.Delete(DonePath);
            SessionState.EraseBool("bake_nm.exiting");
            SessionState.SetInt("bake_nm.exitCode", 0);
            _started = false; _exiting = false; _editWaitTicks = 0;
            File.WriteAllText(FlagPath, "nm");
            EditorApplication.isPlaying = true;
        }
        catch (Exception e)
        {
            Debug.LogError("BAKE_NM_START_FAIL " + e);
            try { File.WriteAllText(DonePath, "1"); } catch { }
            EditorApplication.Exit(1);
        }
    }

    [InitializeOnLoad]
    public static class NmWatcher
    {
        static NmWatcher() { EditorApplication.update += Tick; }
    }

    private static void Tick()
    {
        if (!Application.isBatchMode) return;
        string wd = ResolveArg("-nmWorkDir", "NHIEN_MOC_RIG_WORK_DIR");
        if (string.IsNullOrEmpty(wd)) return;
        string fp = Path.Combine(Path.GetFullPath(wd), "bake_nm.flag");
        if (!File.Exists(fp)) return;

        if (SessionState.GetBool("bake_nm.exiting", false) || _exiting)
        {
            if (EditorApplication.isPlaying || EditorApplication.isPlayingOrWillChangePlaymode) return;
            if (++_editWaitTicks < 2) return;
            int code = SessionState.GetInt("bake_nm.exitCode", _exitCode);
            try { if (File.Exists(fp)) File.Delete(fp); } catch { }
            SessionState.EraseBool("bake_nm.exiting");
            SessionState.EraseInt("bake_nm.exitCode");
            File.WriteAllText(DonePath, code.ToString(Inv));
            EditorApplication.Exit(code);
            return;
        }

        if (!EditorApplication.isPlaying || _started) return;
        _started = true;
        int exitCode = 0;
        try { Execute(); }
        catch (Exception e) { exitCode = 1; Debug.LogError("BAKE_NM_FATAL " + e); }

        _exitCode = exitCode;
        _exiting = true;
        SessionState.SetBool("bake_nm.exiting", true);
        SessionState.SetInt("bake_nm.exitCode", exitCode);
        EditorApplication.isPlaying = false;
    }

    private struct SegmentDef
    {
        public string clipStem;
        public float timelineStart;
        public float clipOffset;
    }

    private struct ClipReq
    {
        public string action;
        public int frames;
        public float sampleFps;
        public bool isLoop;
        public float blendSec;
        public SegmentDef[] segments;
    }

    private class BakedClip
    {
        public string name;
        public float[] times;
        public Vector3[][] framePos;
        public Quaternion[][] frameRot;
    }

    private static readonly ClipReq[] ClipReqs = new[]
    {
        new ClipReq {
            action = "combat_idle_saber", frames = 37, sampleFps = 12f, isLoop = true, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "fight_single_idle04", timelineStart = 0.000f, clipOffset = 0.000f } },
        },
        new ClipReq {
            action = "attack_nm_tu_bi_1", frames = 24, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_single_100", timelineStart = 0.000f, clipOffset = 2f / 24f } },
        },
        new ClipReq {
            action = "attack_nm_tu_bi_2", frames = 24, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_single_101", timelineStart = 0.000f, clipOffset = 2f / 24f } },
        },
        new ClipReq {
            action = "attack_nm_tu_bi_3", frames = 28, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_single_015", timelineStart = 0.000f, clipOffset = 2f / 24f } },
        },
        new ClipReq {
            action = "attack_nm_phach_tuyet_1", frames = 22, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_single_012", timelineStart = 0.000f, clipOffset = 12f / 24f } },
        },
        new ClipReq {
            action = "attack_nm_phach_tuyet_2", frames = 22, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_single_012", timelineStart = 0.000f, clipOffset = 24f / 24f } },
        },
        new ClipReq {
            action = "attack_nm_phach_tuyet_3", frames = 28, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_single_012", timelineStart = 0.000f, clipOffset = 41f / 24f } },
        },
        new ClipReq {
            action = "skill_nm_bat_phuong", frames = 33, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_single_011", timelineStart = 0.000f, clipOffset = 4f / 24f } },
        },
        new ClipReq {
            action = "skill_nm_khai_thien", frames = 58, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_single_039", timelineStart = 0.000f, clipOffset = 0.000f } },
        },
        // MA0303_c01 preview had clipIn=0.25s; preview f04..f21 corresponds to anim 0.417s..1.125s (18f)
        new ClipReq {
            action = "skill_nm_nhat_thiem_dash", frames = 18, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "skill_MA0303_c01", timelineStart = 0.000f, clipOffset = 0.250f + 4f / 24f } },
        },
        // Crisp horizontal cleave + grounded recovery sliced from gl_skill_single_093 (gl_skill_single_011 f14..f35, contact f6)
        new ClipReq {
            action = "skill_nm_nhat_thiem_reappear", frames = 22, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_single_011", timelineStart = 0.000f, clipOffset = 14f / 24f } },
        },
        new ClipReq {
            action = "skill_nm_tu_bi_roar", frames = 50, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_single_054", timelineStart = 0.000f, clipOffset = 0.000f } },
        },
    };

    private static AssetBundle LoadOrReuseBundle(string path, string tag)
    {
        foreach (var b in AssetBundle.GetAllLoadedAssetBundles())
            if (b != null && string.Equals(b.name, tag, StringComparison.OrdinalIgnoreCase))
                return b;
        var loaded = AssetBundle.LoadFromFile(path);
        if (loaded == null) throw new InvalidOperationException("Failed to load bundle: " + path);
        return loaded;
    }

    private static AnimationClip FindClip(AssetBundle animBundle, string stem)
    {
        foreach (var n in animBundle.GetAllAssetNames())
        {
            if (!n.EndsWith(".anim", StringComparison.OrdinalIgnoreCase)) continue;
            if (string.Equals(Path.GetFileNameWithoutExtension(n), stem, StringComparison.OrdinalIgnoreCase))
            {
                var c = animBundle.LoadAsset<AnimationClip>(n);
                if (c != null) return c;
            }
        }
        throw new InvalidOperationException("Missing AnimationClip: " + stem);
    }

    private static void Execute()
    {
        var charBundle = LoadOrReuseBundle(Path.Combine(BundlesDir, "character"), "character");
        var animBundle = LoadOrReuseBundle(Path.Combine(BundlesDir, "animation"), "animation");
        var loadedClips = new Dictionary<string, AnimationClip>(StringComparer.OrdinalIgnoreCase);
        foreach (var req in ClipReqs)
            foreach (var seg in req.segments)
                if (!loadedClips.ContainsKey(seg.clipStem))
                {
                    var c = FindClip(animBundle, seg.clipStem);
                    loadedClips[seg.clipStem] = c;
                    Debug.Log(string.Format(Inv, "NM_SRC_CLIP {0} len={1:F4}s ({2}f@24fps)", seg.clipStem, c.length, Mathf.RoundToInt(c.length * 24f)));
                }

        var prefab = charBundle.LoadAsset<GameObject>("assets/character/b/ba026/prefab/ba026.prefab");
        if (prefab == null) throw new InvalidOperationException("Missing ba026 prefab");
        var root = UnityEngine.Object.Instantiate(prefab);
        root.name = "ba026_nm_donor";
        root.transform.position = Vector3.zero;
        root.transform.rotation = Quaternion.identity;
        root.transform.localScale = Vector3.one;
        foreach (var rb in root.GetComponentsInChildren<Rigidbody>(true)) { rb.useGravity = false; rb.isKinematic = true; }

        var allTransforms = root.GetComponentsInChildren<Transform>(true);
        var bindPos = new Vector3[allTransforms.Length];
        var bindRot = new Quaternion[allTransforms.Length];
        var bindScale = new Vector3[allTransforms.Length];
        for (int i = 0; i < allTransforms.Length; i++)
        {
            bindPos[i] = allTransforms[i].localPosition;
            bindRot[i] = allTransforms[i].localRotation;
            bindScale[i] = allTransforms[i].localScale;
        }

        // Exact calibration matching BakeCoLongSkillPreview.AttachSingleWeapon:
        // inst.transform.SetParent(ha_Hand_R, false); inst.localPosition=0; inst.localRotation=identity; inst.localScale=1!
        var haR = FindNamedBone(allTransforms, "ha_Hand_R");
        var rHand = FindNamedBone(allTransforms, "Bip001 R Hand");
        var wpPf = charBundle.LoadAsset<GameObject>("assets/character/weapon/wp3/wp3001/prefab/wp3001a.prefab");
        var wpGo = UnityEngine.Object.Instantiate(wpPf);
        wpGo.transform.position = Vector3.zero;
        wpGo.transform.rotation = Quaternion.identity;
        wpGo.transform.localScale = Vector3.one;
        Transform wpMeshT = null;
        foreach (var t in wpGo.GetComponentsInChildren<Transform>(true))
            if (t.GetComponent<MeshFilter>() != null) { wpMeshT = t; break; }
        Matrix4x4 mMeshInWpRoot = (wpMeshT != null) ? (wpGo.transform.worldToLocalMatrix * wpMeshT.localToWorldMatrix) : Matrix4x4.identity;
        Matrix4x4 mHaRInRHand = (haR != null && rHand != null) ? (rHand.worldToLocalMatrix * haR.localToWorldMatrix) : Matrix4x4.identity;
        Matrix4x4 mMeshInRHandGltf = ConvertMatrix(mHaRInRHand * mMeshInWpRoot);
        var calibSb = new StringBuilder();
        calibSb.Append("{");
        calibSb.Append("\"mMeshInRHandGltf\":").Append(MatArray(mMeshInRHandGltf)).Append(",");
        calibSb.Append("\"mHaRInRHandGltf\":").Append(MatArray(ConvertMatrix(mHaRInRHand))).Append(",");
        calibSb.Append("\"mMeshInWpRootGltf\":").Append(MatArray(ConvertMatrix(mMeshInWpRoot)));
        calibSb.Append("}");
        File.WriteAllText(Path.Combine(WorkDir, "wp3001a_calib.json"), calibSb.ToString(), new UTF8Encoding(false));
        UnityEngine.Object.DestroyImmediate(wpGo);

        var clothSim = new ClothChainSim(allTransforms);
        Transform pelvisT = FindNamedBone(allTransforms, "Bip001 Pelvis");
        Transform bipRootT = FindNamedBone(allTransforms, "Bip001") ?? (pelvisT != null ? pelvisT.parent : null);
        Vector2 restPelvisXZ = (pelvisT != null) ? new Vector2(pelvisT.position.x, pelvisT.position.z) : Vector2.zero;

        var anim = root.GetComponentInChildren<Animator>(true);
        anim.runtimeAnimatorController = null;
        anim.cullingMode = AnimatorCullingMode.AlwaysAnimate;
        anim.applyRootMotion = false;
        anim.enabled = true;

        var baked = new List<BakedClip>();
        foreach (var req in ClipReqs)
        {
            baked.Add(SampleClip(
                req, loadedClips, anim, allTransforms, bindPos, bindRot, bindScale,
                clothSim, pelvisT, restPelvisXZ, bipRootT));
            Debug.Log("BAKE_NM_CLIP " + req.action + " (" + req.frames + "f @ " + req.sampleFps + "fps)");
        }

        RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);
        string outPath = Path.Combine(WorkDir, "raw_nhien_moc_anims.glb");
        ExportSkeletonClipsGlb(root, allTransforms, baked, outPath);
        Debug.Log("BAKE_NM_WRITTEN " + outPath);

        UnityEngine.Object.DestroyImmediate(root);
        try { animBundle.Unload(false); } catch { }
        try { charBundle.Unload(false); } catch { }
    }

    private static BakedClip SampleClip(
        ClipReq req, Dictionary<string, AnimationClip> clipMap, Animator anim,
        Transform[] allTransforms, Vector3[] bindPos, Quaternion[] bindRot, Vector3[] bindScale,
        ClothChainSim clothSim, Transform pelvisT, Vector2 restPelvisXZ, Transform bipRootT)
    {
        RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);
        int n = Mathf.Max(6, req.frames);
        float fps = (req.sampleFps > 1f) ? req.sampleFps : 24f;
        var times = new float[n];
        var framePos = new Vector3[n][];
        var frameRot = new Quaternion[n][];
        for (int k = 0; k < n; k++) times[k] = k / fps;

        int segCount = req.segments.Length;
        var graph = PlayableGraph.Create("Nm_" + req.action);
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        var mixer = AnimationMixerPlayable.Create(graph, segCount);
        var playables = new AnimationClipPlayable[segCount];
        var clips = new AnimationClip[segCount];
        for (int s = 0; s < segCount; s++)
        {
            clips[s] = clipMap[req.segments[s].clipStem];
            playables[s] = AnimationClipPlayable.Create(graph, clips[s]);
            playables[s].SetApplyFootIK(false);
            playables[s].SetApplyPlayableIK(false);
            graph.Connect(playables[s], 0, mixer, s);
        }
        var output = AnimationPlayableOutput.Create(graph, "Out", anim);
        output.SetSourcePlayable(mixer);
        graph.Play();

        EvaluateAt(graph, mixer, playables, clips, req, clothSim, 0f, pelvisT, restPelvisXZ, bipRootT);
        clothSim.SyncParticlesToCurrentTargets();
        for (int s = 0; s < 24; s++)
        {
            EvaluateAt(graph, mixer, playables, clips, req, clothSim, 0f, pelvisT, restPelvisXZ, bipRootT);
            clothSim.StepAndApply(1.0f / 120.0f, s / 24.0f);
        }

        int subPerFrame = 4;
        float dt = (1.0f / fps) / subPerFrame;
        int totalSub = (n - 1) * subPerFrame;
        if (req.isLoop)
        {
            for (int sub = 0; sub <= totalSub; sub++)
            {
                EvaluateAt(graph, mixer, playables, clips, req, clothSim, sub * dt, pelvisT, restPelvisXZ, bipRootT);
                clothSim.StepAndApply(dt, (float)sub / Mathf.Max(1, totalSub));
            }
        }
        for (int sub = 0; sub <= totalSub; sub++)
        {
            EvaluateAt(graph, mixer, playables, clips, req, clothSim, sub * dt, pelvisT, restPelvisXZ, bipRootT);
            if (sub > 0) clothSim.StepAndApply(dt, (float)sub / Mathf.Max(1, totalSub));
            if ((sub % subPerFrame) == 0)
            {
                int k = sub / subPerFrame;
                if (k < n) CaptureFrame(allTransforms, framePos, frameRot, k);
            }
        }
        if (req.isLoop && n >= 4)
        {
            for (int i = 0; i < allTransforms.Length; i++)
            {
                for (int b = 1; b <= 3; b++)
                {
                    int idx = n - b;
                    float w = (b == 1) ? 1.0f : (b == 2 ? 0.55f : 0.22f);
                    framePos[idx][i] = Vector3.Lerp(framePos[idx][i], framePos[0][i], w);
                    Quaternion tq = frameRot[0][i];
                    if (Quaternion.Dot(frameRot[idx][i], tq) < 0f) tq = new Quaternion(-tq.x, -tq.y, -tq.z, -tq.w);
                    frameRot[idx][i] = Quaternion.Slerp(frameRot[idx][i], tq, w);
                }
            }
        }
        graph.Destroy();
        return new BakedClip { name = req.action, times = times, framePos = framePos, frameRot = frameRot };
    }

    private static void EvaluateAt(
        PlayableGraph graph, AnimationMixerPlayable mixer, AnimationClipPlayable[] playables,
        AnimationClip[] clips, ClipReq req, ClothChainSim sim, float t,
        Transform pelvisT, Vector2 restPelvisXZ, Transform bipRootT)
    {
        sim.RestoreClothBonesToRest();
        int segCount = req.segments.Length;
        int active = 0;
        for (int s = 0; s < segCount; s++)
            if (t >= req.segments[s].timelineStart - 0.0001f) active = s;

        for (int s = 0; s < segCount; s++) mixer.SetInputWeight(s, 0f);
        float rawT = (t - req.segments[active].timelineStart) + req.segments[active].clipOffset;
        float tCurr = (req.isLoop && segCount == 1 && clips[active].length > 0.01f)
            ? Mathf.Repeat(rawT, clips[active].length)
            : Mathf.Clamp(rawT, 0f, clips[active].length);
        playables[active].SetTime(tCurr);
        mixer.SetInputWeight(active, 1f);
        graph.Evaluate(0f);

        // Zero horizontal XZ drift on Pelvis while preserving vertical Y motion!
        if (pelvisT != null && bipRootT != null)
        {
            var shift = new Vector3(pelvisT.position.x - restPelvisXZ.x, 0f, pelvisT.position.z - restPelvisXZ.y);
            bipRootT.position -= shift;
        }
    }

    private static void CaptureFrame(Transform[] all, Vector3[][] fp, Quaternion[][] fr, int k)
    {
        fp[k] = new Vector3[all.Length];
        fr[k] = new Quaternion[all.Length];
        for (int i = 0; i < all.Length; i++)
        {
            fp[k][i] = all[i].localPosition;
            var q = all[i].localRotation;
            if (k > 0 && Quaternion.Dot(fr[k - 1][i], q) < 0f) q = new Quaternion(-q.x, -q.y, -q.z, -q.w);
            fr[k][i] = q;
        }
    }

    private static void RestoreTransforms(Transform[] all, Vector3[] pos, Quaternion[] rot, Vector3[] scl)
    {
        for (int i = 0; i < all.Length; i++)
        {
            all[i].localPosition = pos[i];
            all[i].localRotation = rot[i];
            all[i].localScale = scl[i];
        }
    }

    private static Transform FindNamedBone(Transform[] all, string target)
    {
        foreach (var t in all)
            if (string.Equals(t.name, target, StringComparison.OrdinalIgnoreCase)) return t;
        return null;
    }

    private struct BodyCapsuleDef { public Transform a, b, refNeck; public bool isHead; public float baseRadius; public Vector3 curA, curB; }
    private class ClothChain
    {
        public Transform[] bones;
        public Vector3[] restLocalPos, targetPos, curPos, prevPos;
        public Quaternion[] restLocalRot;
        public Vector3 tipLocalOffset;
        public float[] segLen;
        public float[][] capEffRadius;
        public float damping, stiffness, gravity, windAmp, maxAngleDeg;
        public bool isSleeve;
        public int chainIndex;
    }
    private class ClothChainSim
    {
        public readonly List<ClothChain> chains = new List<ClothChain>();
        public readonly List<BodyCapsuleDef> capsules = new List<BodyCapsuleDef>();
        public ClothChainSim(Transform[] allTransforms)
        {
            Transform head = FindNamedBone(allTransforms, "Bip001 Head"), neck = FindNamedBone(allTransforms, "Bip001 Neck");
            Transform pelvis = FindNamedBone(allTransforms, "Bip001 Pelvis"), spine2 = FindNamedBone(allTransforms, "Bip001 Spine2");
            Transform lThigh = FindNamedBone(allTransforms, "Bip001 L Thigh"), lCalf = FindNamedBone(allTransforms, "Bip001 L Calf"), lFoot = FindNamedBone(allTransforms, "Bip001 L Foot");
            Transform rThigh = FindNamedBone(allTransforms, "Bip001 R Thigh"), rCalf = FindNamedBone(allTransforms, "Bip001 R Calf"), rFoot = FindNamedBone(allTransforms, "Bip001 R Foot");
            if (head != null) capsules.Add(new BodyCapsuleDef { a = head, refNeck = neck, isHead = true, baseRadius = 0.115f });
            if (pelvis != null && spine2 != null) capsules.Add(new BodyCapsuleDef { a = pelvis, b = spine2, baseRadius = 0.145f });
            if (lThigh != null && lCalf != null) capsules.Add(new BodyCapsuleDef { a = lThigh, b = lCalf, baseRadius = 0.088f });
            if (rThigh != null && rCalf != null) capsules.Add(new BodyCapsuleDef { a = rThigh, b = rCalf, baseRadius = 0.088f });
            if (lCalf != null && lFoot != null) capsules.Add(new BodyCapsuleDef { a = lCalf, b = lFoot, baseRadius = 0.070f });
            if (rCalf != null && rFoot != null) capsules.Add(new BodyCapsuleDef { a = rCalf, b = rFoot, baseRadius = 0.070f });
            UpdateCapsulePositions();
            var set = new HashSet<Transform>();
            for (int i = 0; i < allTransforms.Length; i++) if (IsClothBoneName(allTransforms[i].name)) set.Add(allTransforms[i]);
            for (int i = 0; i < allTransforms.Length; i++)
            {
                var t = allTransforms[i];
                if (!set.Contains(t) || (t.parent != null && set.Contains(t.parent))) continue;
                BuildChainsFromRoot(t, set);
            }
        }
        private static bool IsClothBoneName(string name)
        {
            if (string.IsNullOrEmpty(name)) return false;
            string nl = name.ToLowerInvariant();
            if (nl.StartsWith("ha_") || nl.StartsWith("slot_")) return false;
            return nl.Contains("cloth") || nl.Contains("hair") || nl.Contains("skirt") || nl.Contains("sleeve") || nl.Contains("ribbon") || nl.Contains("robe") || nl.Contains("cloak") || nl.Contains("scarf") || nl.Contains("rope") || nl.Contains("tassel");
        }
        private void BuildChainsFromRoot(Transform root, HashSet<Transform> set)
        {
            var cur = new List<Transform>(); var t = root;
            while (t != null && set.Contains(t))
            {
                cur.Add(t); Transform next = null;
                for (int c = 0; c < t.childCount; c++) { var ch = t.GetChild(c); if (set.Contains(ch)) { if (next == null) next = ch; else BuildChainsFromRoot(ch, set); } }
                t = next;
            }
            if (cur.Count < 2) return;
            var bones = cur.ToArray(); int m = bones.Length;
            string rl = bones[0].name.ToLowerInvariant();
            bool isSleeve = rl.Contains("hand_cloth") || rl.Contains("sleeve") || rl.Contains("_lh") || rl.Contains("_rh");
            var chObj = new ClothChain
            {
                bones = bones, restLocalPos = new Vector3[m], restLocalRot = new Quaternion[m], segLen = new float[m],
                targetPos = new Vector3[m + 1], curPos = new Vector3[m + 1], prevPos = new Vector3[m + 1], capEffRadius = new float[m + 1][],
                chainIndex = chains.Count, isSleeve = isSleeve, damping = 0.86f, stiffness = isSleeve ? 0.04f : 0.22f,
                gravity = isSleeve ? 10.0f : 5.8f, windAmp = 0.28f, maxAngleDeg = isSleeve ? 110f : 28f,
            };
            for (int i = 0; i < m; i++) { chObj.restLocalPos[i] = bones[i].localPosition; chObj.restLocalRot[i] = bones[i].localRotation; chObj.targetPos[i] = bones[i].position; }
            Vector3 ld = chObj.targetPos[m - 1] - chObj.targetPos[m - 2];
            float tl = Mathf.Clamp(ld.magnitude, 0.03f, 0.14f);
            ld = (ld.sqrMagnitude > 1e-8f) ? ld.normalized : Vector3.down;
            chObj.tipLocalOffset = bones[m - 1].InverseTransformPoint(chObj.targetPos[m - 1] + ld * tl);
            chObj.targetPos[m] = chObj.targetPos[m - 1] + ld * tl;
            for (int i = 0; i < m; i++) chObj.segLen[i] = Mathf.Max(0.01f, Vector3.Distance(chObj.targetPos[i], chObj.targetPos[i + 1]));
            for (int j = 0; j <= m; j++)
            {
                chObj.curPos[j] = chObj.targetPos[j]; chObj.prevPos[j] = chObj.targetPos[j];
                chObj.capEffRadius[j] = new float[capsules.Count];
                for (int ci = 0; ci < capsules.Count; ci++)
                {
                    float d = Vector3.Distance(chObj.targetPos[j], ClosestPointOnSegment(chObj.targetPos[j], capsules[ci].curA, capsules[ci].curB));
                    chObj.capEffRadius[j][ci] = (d < 0.02f) ? 0f : Mathf.Min(capsules[ci].baseRadius, d * 0.94f);
                }
            }
            chains.Add(chObj);
        }
        public void RestoreClothBonesToRest() { foreach (var ch in chains) for (int i = 0; i < ch.bones.Length; i++) { ch.bones[i].localPosition = ch.restLocalPos[i]; ch.bones[i].localRotation = ch.restLocalRot[i]; } }
        public void SyncParticlesToCurrentTargets()
        {
            foreach (var ch in chains)
            {
                int m = ch.bones.Length;
                if (ch.isSleeve)
                {
                    Vector3 p = ch.bones[0].position; ch.targetPos[0] = p; ch.curPos[0] = p; ch.prevPos[0] = p;
                    for (int j = 1; j <= m; j++) { p += Vector3.down * ch.segLen[j - 1]; ch.targetPos[j] = p; ch.curPos[j] = p; ch.prevPos[j] = p; }
                    continue;
                }
                for (int i = 0; i < m; i++) { ch.targetPos[i] = ch.bones[i].position; ch.curPos[i] = ch.targetPos[i]; ch.prevPos[i] = ch.targetPos[i]; }
                ch.targetPos[m] = ch.bones[m - 1].TransformPoint(ch.tipLocalOffset); ch.curPos[m] = ch.targetPos[m]; ch.prevPos[m] = ch.targetPos[m];
            }
        }
        private void UpdateCapsulePositions()
        {
            for (int ci = 0; ci < capsules.Count; ci++)
            {
                var cap = capsules[ci];
                if (cap.isHead) { Vector3 hp = cap.a.position; Vector3 up = (cap.refNeck != null) ? (hp - cap.refNeck.position) : Vector3.up; up = (up.sqrMagnitude < 1e-6f) ? Vector3.up : up.normalized; cap.curA = hp; cap.curB = hp + up * 0.14f; }
                else { cap.curA = cap.a.position; cap.curB = cap.b.position; }
                capsules[ci] = cap;
            }
        }
        public void StepAndApply(float dt, float uCycle)
        {
            if (chains.Count == 0) return;
            UpdateCapsulePositions();
            Vector3 wd = new Vector3(-0.75f, 0.12f, -0.65f).normalized, wc = Vector3.Cross(Vector3.up, wd).normalized;
            foreach (var ch in chains)
            {
                int m = ch.bones.Length;
                for (int i = 0; i < m; i++) ch.targetPos[i] = ch.bones[i].position;
                ch.targetPos[m] = ch.bones[m - 1].TransformPoint(ch.tipLocalOffset);
                float damp = Mathf.Pow(ch.damping, dt * 60f), stiff = 1f - Mathf.Pow(1f - ch.stiffness * 0.24f, dt * 60f);
                ch.curPos[0] = ch.targetPos[0]; ch.prevPos[0] = ch.targetPos[0];
                for (int j = 1; j <= m; j++)
                {
                    Vector3 vel = (ch.curPos[j] - ch.prevPos[j]) * damp;
                    if (vel.magnitude > 0.12f) vel = vel.normalized * 0.12f;
                    float ph = 2f * Mathf.PI * uCycle - j * 0.35f + ch.chainIndex * 0.65f;
                    Vector3 wv = (wd * (0.65f + 0.55f * Mathf.Sin(ph)) + wc * (0.45f * Mathf.Cos(ph))) * ch.windAmp;
                    Vector3 next = ch.curPos[j] + vel + (Vector3.down * (ch.gravity * 0.18f) + wv * 0.7f) * (dt * dt * 16f);
                    next = Vector3.Lerp(next, ch.targetPos[j], stiff * (1f - 0.5f * ((float)j / m)));
                    ch.prevPos[j] = ch.curPos[j]; ch.curPos[j] = next;
                }
                for (int it = 0; it < 3; it++)
                {
                    ch.curPos[0] = ch.targetPos[0];
                    for (int j = 1; j <= m; j++)
                    {
                        Vector3 rd = ch.isSleeve ? Vector3.down : (ch.targetPos[j] - ch.targetPos[j - 1]);
                        rd = (rd.sqrMagnitude < 1e-8f) ? Vector3.down : rd.normalized;
                        Vector3 d1 = ch.curPos[j] - ch.curPos[j - 1];
                        ch.curPos[j] = ch.curPos[j - 1] + ((d1.magnitude > 1e-6f) ? d1.normalized : rd) * ch.segLen[j - 1];
                        for (int ci = 0; ci < capsules.Count; ci++)
                        {
                            float er = ch.capEffRadius[j][ci]; if (er <= 0f) continue;
                            Vector3 q = ClosestPointOnSegment(ch.curPos[j], capsules[ci].curA, capsules[ci].curB);
                            Vector3 df = ch.curPos[j] - q;
                            if (df.magnitude < er) ch.curPos[j] = q + ((df.magnitude > 1e-6f) ? df.normalized : Vector3.up) * er;
                        }
                    }
                }
                for (int i = 0; i < m; i++)
                {
                    Vector3 cd = (i + 1 < m) ? (ch.bones[i + 1].position - ch.bones[i].position) : (ch.bones[m - 1].TransformPoint(ch.tipLocalOffset) - ch.bones[m - 1].position);
                    Vector3 sd = ch.curPos[i + 1] - ch.curPos[i];
                    if (cd.sqrMagnitude < 1e-8f || sd.sqrMagnitude < 1e-8f) continue;
                    Quaternion delta = Quaternion.FromToRotation(cd.normalized, sd.normalized);
                    delta.ToAngleAxis(out float ang, out Vector3 axis);
                    if (ang > 180f) ang -= 360f;
                    float lim = (i == 0) ? ch.maxAngleDeg : Mathf.Min(ch.maxAngleDeg, 55f);
                    if (Mathf.Abs(ang) > lim && axis.sqrMagnitude > 1e-6f) delta = Quaternion.AngleAxis(Mathf.Sign(ang) * lim, axis.normalized);
                    ch.bones[i].rotation = delta * ch.bones[i].rotation;
                }
            }
        }
        private static Vector3 ClosestPointOnSegment(Vector3 p, Vector3 a, Vector3 b)
        {
            Vector3 ab = b - a; float sq = ab.sqrMagnitude; return (sq < 1e-8f) ? a : a + ab * Mathf.Clamp01(Vector3.Dot(p - a, ab) / sq);
        }
    }

    private static readonly List<byte> _bin = new List<byte>();
    private struct ViewInfo { public int offset, length; }
    private static readonly List<ViewInfo> _views = new List<ViewInfo>();
    private struct AccInfo { public int view, count, ctype; public string type; public float[] min, max; }
    private static readonly List<AccInfo> _accessors = new List<AccInfo>();

    private static void ExportSkeletonClipsGlb(GameObject root, Transform[] allTransforms, List<BakedClip> clips, string outPath)
    {
        _bin.Clear(); _views.Clear(); _accessors.Clear();
        var animPosChanged = new bool[allTransforms.Length];
        var animRotChanged = new bool[allTransforms.Length];
        foreach (var cl in clips)
        {
            int nf = cl.framePos.Length;
            for (int i = 0; i < allTransforms.Length; i++)
            {
                if (allTransforms[i] == root.transform) continue;
                var p0 = allTransforms[i].localPosition; var r0 = allTransforms[i].localRotation;
                for (int k = 0; k < nf; k++)
                {
                    if ((cl.framePos[k][i] - p0).sqrMagnitude > 2e-6f) animPosChanged[i] = true;
                    if (Quaternion.Angle(cl.frameRot[k][i], r0) > 0.45f) animRotChanged[i] = true;
                }
            }
        }
        var nodes = new List<JB>(); var nodeOf = new Dictionary<Transform, int>();
        var isStaticNeg = new bool[allTransforms.Length];
        for (int i = 0; i < allTransforms.Length; i++)
        {
            var t = allTransforms[i]; var jb = new JB().Add("name", Q(t.name)); var sc = t.localScale;
            bool neg = sc.x < 0f || sc.y < 0f || sc.z < 0f;
            if (neg && !animPosChanged[i] && !animRotChanged[i])
            {
                isStaticNeg[i] = true;
                jb.AddRaw("matrix", MatArray(ConvertMatrix(Matrix4x4.TRS(t.localPosition, t.localRotation, sc))));
            }
            else
            {
                var p = t.localPosition; var q = t.localRotation;
                jb.AddRaw("translation", "[" + JoinF(new[] { p.x, p.y, -p.z }) + "]");
                jb.AddRaw("rotation", "[" + JoinF(GltfQuat(q)) + "]");
                jb.AddRaw("scale", "[" + JoinF(new[] { sc.x, sc.y, sc.z }) + "]");
            }
            nodes.Add(jb); nodeOf[t] = i;
        }
        for (int i = 0; i < allTransforms.Length; i++) if (allTransforms[i].parent != null && nodeOf.ContainsKey(allTransforms[i].parent)) nodes[nodeOf[allTransforms[i].parent]].Kids(i);
        int rootIdx = nodeOf[root.transform];
        var jointNodes = new List<int>(); var ibms = new List<float>();
        for (int i = 0; i < allTransforms.Length; i++)
        {
            if (allTransforms[i] == root.transform) continue;
            jointNodes.Add(i); var m = ConvertMatrix(allTransforms[i].worldToLocalMatrix);
            for (int col = 0; col < 4; col++) for (int row = 0; row < 4; row++) ibms.Add(m[row, col]);
        }
        int ibmAcc = AddAccessor(AddView(ViewBytes(ibms.ToArray())), jointNodes.Count, "MAT4", 5126, null, null);
        var skins = new List<JB> { new JB().AddIntArray("joints", jointNodes).AddInt("inverseBindMatrices", ibmAcc) };
        int posAcc = AddAccessor(AddView(ViewBytes(new[] { 0f, 0f, 0f, 0.01f, 0f, 0f, 0f, 0.01f, 0f })), 3, "VEC3", 5126, new[] { 0f, 0f, 0f }, new[] { 0.01f, 0.01f, 0f });
        int jAcc = AddAccessor(AddView(new byte[3 * 4 * 2]), 3, "VEC4", 5123, null, null);
        int wAcc = AddAccessor(AddView(ViewBytes(new[] { 1f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 1f, 0f, 0f, 0f })), 3, "VEC4", 5126, null, null);
        var tb = new byte[12]; Buffer.BlockCopy(new[] { 0, 1, 2 }, 0, tb, 0, 12);
        int idxAcc = AddAccessor(AddView(tb), 3, "SCALAR", 5125, null, null);
        var meshes = new List<JB> { new JB().Add("name", Q("donor_dummy")).AddArray("primitives", new List<JB> { new JB().AddRaw("attributes", "{\"POSITION\":" + posAcc + ",\"JOINTS_0\":" + jAcc + ",\"WEIGHTS_0\":" + wAcc + "}").AddInt("indices", idxAcc).AddInt("mode", 4) }) };
        nodes.Add(new JB().Add("name", Q("donor_dummy_mesh")).AddInt("mesh", 0).AddInt("skin", 0));
        nodes[rootIdx].Kids(nodes.Count - 1);

        var animObjs = new List<JB>();
        foreach (var cl in clips)
        {
            int nf = cl.times.Length;
            int tAcc = AddAccessor(AddView(ViewBytes(cl.times)), nf, "SCALAR", 5126, new[] { cl.times[0] }, new[] { cl.times[nf - 1] });
            var samplers = new List<JB>(); var channels = new List<JB>();
            for (int i = 0; i < allTransforms.Length; i++)
            {
                if (isStaticNeg[i]) continue;
                bool pc = false, rc = false;
                var p0 = allTransforms[i].localPosition; var r0 = allTransforms[i].localRotation;
                for (int k = 0; k < nf; k++) { if ((cl.framePos[k][i] - p0).sqrMagnitude > 2e-6f) pc = true; if (Quaternion.Angle(cl.frameRot[k][i], r0) > 0.45f) rc = true; }
                if (pc)
                {
                    var pd = new float[nf * 3];
                    for (int k = 0; k < nf; k++) { var p = cl.framePos[k][i]; pd[k * 3] = p.x; pd[k * 3 + 1] = p.y; pd[k * 3 + 2] = -p.z; }
                    samplers.Add(new JB().AddInt("input", tAcc).Add("interpolation", Q("LINEAR")).AddInt("output", AddAccessor(AddView(ViewBytes(pd)), nf, "VEC3", 5126, null, null)));
                    channels.Add(new JB().AddInt("sampler", samplers.Count - 1).AddRaw("target", "{\"node\":" + i.ToString(Inv) + ",\"path\":\"translation\"}"));
                }
                if (rc)
                {
                    var rd = new float[nf * 4]; float px = 0, py = 0, pz = 0, pw = 1;
                    for (int k = 0; k < nf; k++)
                    {
                        var qg = GltfQuat(cl.frameRot[k][i]);
                        if (k > 0 && (px * qg[0] + py * qg[1] + pz * qg[2] + pw * qg[3]) < 0f) { qg[0] = -qg[0]; qg[1] = -qg[1]; qg[2] = -qg[2]; qg[3] = -qg[3]; }
                        px = qg[0]; py = qg[1]; pz = qg[2]; pw = qg[3];
                        rd[k * 4] = qg[0]; rd[k * 4 + 1] = qg[1]; rd[k * 4 + 2] = qg[2]; rd[k * 4 + 3] = qg[3];
                    }
                    samplers.Add(new JB().AddInt("input", tAcc).Add("interpolation", Q("LINEAR")).AddInt("output", AddAccessor(AddView(ViewBytes(rd)), nf, "VEC4", 5126, null, null)));
                    channels.Add(new JB().AddInt("sampler", samplers.Count - 1).AddRaw("target", "{\"node\":" + i.ToString(Inv) + ",\"path\":\"rotation\"}"));
                }
            }
            animObjs.Add(new JB().Add("name", Q(cl.name)).AddArray("channels", channels).AddArray("samplers", samplers));
        }

        var json = new StringBuilder();
        json.Append("{\"asset\":{\"version\":\"2.0\",\"generator\":\"BakeNhienMocSaberAnims\"},\"scene\":0,\"scenes\":[{\"nodes\":[").Append(rootIdx).Append("]}],");
        json.Append("\"nodes\":[").Append(Join(nodes)).Append("],\"meshes\":[").Append(Join(meshes)).Append("],\"skins\":[").Append(Join(skins)).Append("],");
        json.Append("\"animations\":[").Append(Join(animObjs)).Append("],\"accessors\":[").Append(JoinAcc()).Append("],\"bufferViews\":[").Append(JoinViews()).Append("],\"buffers\":[{\"byteLength\":").Append(_bin.Count).Append("}]}");
        var jp = Pad(Encoding.UTF8.GetBytes(json.ToString()), 0x20); var ba = Pad(_bin.ToArray(), 0);
        using (var fs = new FileStream(outPath, FileMode.Create))
        {
            var w = new BinaryWriter(fs); int total = 12 + 8 + jp.Length + 8 + ba.Length;
            w.Write(0x46546C67); w.Write(2); w.Write(total);
            w.Write(jp.Length); w.Write(0x4E4F534A); w.Write(jp);
            w.Write(ba.Length); w.Write(0x004E4942); w.Write(ba);
        }
    }

    private static float[] GltfQuat(Quaternion q) { float l = Mathf.Sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w); if (l < 1e-6f) return new[] { 0f, 0f, 0f, 1f }; float iv = 1f / l; return new[] { -q.x * iv, -q.y * iv, q.z * iv, q.w * iv }; }
    private static int AddView(byte[] b) { while (_bin.Count % 4 != 0) _bin.Add(0); _views.Add(new ViewInfo { offset = _bin.Count, length = b.Length }); _bin.AddRange(b); return _views.Count - 1; }
    private static int AddAccessor(int v, int c, string t, int ct, float[] mn, float[] mx) { _accessors.Add(new AccInfo { view = v, count = c, type = t, ctype = ct, min = mn, max = mx }); return _accessors.Count - 1; }
    private static byte[] ViewBytes(float[] d) { var b = new byte[d.Length * 4]; Buffer.BlockCopy(d, 0, b, 0, b.Length); return b; }
    private static Matrix4x4 ConvertMatrix(Matrix4x4 m) { var r = m; for (int j = 0; j < 4; j++) r[2, j] = -r[2, j]; for (int i = 0; i < 4; i++) r[i, 2] = -r[i, 2]; return r; }
    private static string MatArray(Matrix4x4 m) { var sb = new StringBuilder("["); for (int c = 0; c < 4; c++) for (int r = 0; r < 4; r++) sb.Append(m[r, c].ToString("R", Inv)).Append((c == 3 && r == 3) ? "]" : ","); return sb.ToString(); }
    private static byte[] Pad(byte[] s, byte f) { if (s.Length % 4 == 0) return s; var g = new byte[((s.Length / 4) + 1) * 4]; Array.Copy(s, g, s.Length); for (int i = s.Length; i < g.Length; i++) g[i] = f; return g; }
    private static string JoinViews() { var p = new List<string>(); foreach (var v in _views) p.Add("{\"buffer\":0,\"byteOffset\":" + v.offset + ",\"byteLength\":" + v.length + "}"); return string.Join(",", p.ToArray()); }
    private static string JoinAcc() { var p = new List<string>(); foreach (var a in _accessors) { var s = "{\"bufferView\":" + a.view + ",\"componentType\":" + a.ctype + ",\"count\":" + a.count + ",\"type\":" + Q(a.type); if (a.min != null) s += ",\"min\":[" + JoinF(a.min) + "],\"max\":[" + JoinF(a.max) + "]"; p.Add(s + "}"); } return string.Join(",", p.ToArray()); }
    private static string JoinF(float[] v) { var p = new List<string>(); foreach (var x in v) p.Add(x.ToString("R", Inv)); return string.Join(",", p.ToArray()); }
    private static string Join(List<JB> items) { var p = new List<string>(); foreach (var i in items) p.Add(i.ToString()); return string.Join(",", p.ToArray()); }
    private class JB
    {
        private readonly StringBuilder _sb = new StringBuilder("{"); private bool _first = true; private readonly List<int> _kids = new List<int>();
        public JB Add(string k, string rv) { if (!_first) _sb.Append(","); _first = false; _sb.Append(Q(k)).Append(":").Append(rv); return this; }
        public JB AddRaw(string k, string rv) => Add(k, rv);
        public JB AddInt(string k, int v) => Add(k, v.ToString(Inv));
        public JB AddArray(string k, List<JB> items) => Add(k, "[" + Join(items) + "]");
        public JB AddIntArray(string k, List<int> idx) { var sb = new StringBuilder("["); for (int i = 0; i < idx.Count; i++) sb.Append(idx[i].ToString(Inv)).Append(i + 1 < idx.Count ? "," : ""); return Add(k, sb.Append("]").ToString()); }
        public JB Kids(int i) { _kids.Add(i); return this; }
        public override string ToString() { var s = _sb.ToString(); if (_kids.Count > 0) { if (!_first) s += ","; s += Q("children") + ":["; for (int i = 0; i < _kids.Count; i++) s += _kids[i].ToString(Inv) + (i + 1 < _kids.Count ? "," : ""); s += "]"; } return s + "}"; }
    }
    private static string Q(string s) { if (s == null) return "\"\""; var sb = new StringBuilder("\""); foreach (var c in s) { if (c == '"') sb.Append("\\\""); else if (c == '\\') sb.Append("\\\\"); else if (c < 32) sb.Append(' '); else sb.Append(c); } return sb.Append("\"").ToString(); }
}
"""


def run_stage_unity(bundles_dir: Path, work_dir: Path, unity_exe: Path, unity_project: Path) -> None:
    work_dir.mkdir(parents=True, exist_ok=True)
    editor_dir = unity_project / "Assets" / "Editor"
    editor_dir.mkdir(parents=True, exist_ok=True)
    (editor_dir / "BakeNhienMocSaberAnims.cs").write_text(UNITY_CS_TEMPLATE, encoding="ascii")

    log_path = work_dir / "bake_nm.log"
    done_path = work_dir / "bake_nm.done"
    if done_path.is_file():
        done_path.unlink()

    cmd = [
        str(unity_exe),
        "-batchmode",
        "-nographics",
        "-projectPath",
        str(unity_project),
        "-executeMethod",
        "BakeNhienMocSaberAnims.RunFromCli",
        "-wuxiaBundlesDir",
        str(bundles_dir),
        "-nmWorkDir",
        str(work_dir),
        "-logFile",
        str(log_path),
    ]
    print("[STAGE 1B] Launching Unity 6.3 baker for 12 Nhiem Moc saber clips + wp3001a calibration...")
    proc = subprocess.run(cmd, check=False)
    done_code = done_path.read_text(encoding="utf-8").strip() if done_path.is_file() else "missing"
    print(f"[STAGE 1B] Unity exited rc={proc.returncode} done={done_code}")
    if proc.returncode != 0 or done_code != "0":
        tail = "\n".join(log_path.read_text(encoding="utf-8", errors="replace").splitlines()[-40:]) if log_path.is_file() else ""
        raise RuntimeError(f"Unity Nhien Moc bake failed (rc={proc.returncode}, done={done_code}):\n{tail}")


# ============================================================================
# GLB POST-PROCESSOR: BONE-ONLY SANITIZER + SMART BUDGET COMPACTOR (<= 1.2 MB)
# ============================================================================

def _prune_anim_pack_glb_in_place(glb_path: Path) -> dict[str, Any]:
    """Post-process the Blender-exported 12-clip shared hero saber anim pack GLB:
    1. Keep ONLY `.rotation` channels on core humanoid + common cloth bones
       (skipping ba026-only coat/scarf/hair_TF micro-chains and static <0.6deg finger channels
       so ALL 12 clips fit cleanly under <= 1.2 MB at full 24 FPS!).
    2. Keep `.translation` ONLY on `Bip001 Pelvis` (0 child translation, 0 scale -> 100% male/female parity).
    3. Subsample slow `combat_idle_saber` back to 12 FPS (37f, exact 3.000s preserved).
    4. Deduplicate identical time-input accessors & compact buffers tightly.
    """
    raw = glb_path.read_bytes()
    magic, ver, _total = struct.unpack_from("<4sII", raw, 0)
    if magic != b"glTF":
        raise ValueError(f"Invalid GLB magic: {glb_path}")
    json_len, _jtype = struct.unpack_from("<II", raw, 12)
    gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))
    bin_off = 20 + json_len
    bin_len, _btype = struct.unpack_from("<II", raw, bin_off)
    old_bin = raw[bin_off + 8 : bin_off + 8 + bin_len]

    old_nodes = gltf.get("nodes", [])
    old_bvs = gltf.get("bufferViews", [])
    old_accs = gltf.get("accessors", [])

    def read_bv(bv_idx: int) -> bytes:
        bv = old_bvs[bv_idx]
        off = bv.get("byteOffset", 0)
        return old_bin[off : off + bv["byteLength"]]

    def read_acc_floats(acc_idx: int) -> list[float]:
        acc = old_accs[acc_idx]
        comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[acc["type"]]
        raw_b = read_bv(acc["bufferView"])
        bo = acc.get("byteOffset", 0)
        return list(struct.unpack_from(f"<{acc['count'] * comps}f", raw_b, bo))

    def is_secondary_cloth_or_finger(bname: str) -> bool:
        bl = bname.lower()
        if "cloth_coat_" in bl or "cloth_scarf_" in bl or "cloth_rope_" in bl or "cloth_hair_tf" in bl:
            return True
        if "finger" in bl:
            return True
        return False

    def is_quat_nearly_constant(acc_idx: int, thresh_deg: float) -> bool:
        vals = read_acc_floats(acc_idx)
        n = len(vals) // 4
        if n <= 1:
            return True
        x0, y0, z0, w0 = vals[0], vals[1], vals[2], vals[3]
        cos_thresh = math.cos(math.radians(thresh_deg) * 0.5)
        for k in range(1, n):
            d = abs(x0 * vals[k * 4] + y0 * vals[k * 4 + 1] + z0 * vals[k * 4 + 2] + w0 * vals[k * 4 + 3])
            if d < cos_thresh:
                return False
        return True

    acc_data_overrides: dict[int, tuple[bytes, int]] = {}
    for anim in gltf.get("animations", []):
        kept_channels = []
        old_samplers = anim.get("samplers", [])
        new_samplers = []
        samp_remap: dict[int, int] = {}
        is_slow_idle = anim.get("name", "") == "combat_idle_saber"
        for ch in anim.get("channels", []):
            tgt = ch.get("target", {})
            n_idx = tgt.get("node")
            path = tgt.get("path", "")
            if n_idx is None or n_idx >= len(old_nodes):
                continue
            bname = old_nodes[n_idx].get("name", "")
            if path == "scale":
                continue
            if path == "translation" and bname != "Bip001 Pelvis":
                continue
            if path not in ("rotation", "translation"):
                continue
            old_si = ch["sampler"]
            out_ai = old_samplers[old_si]["output"]
            # Keep every core humanoid bone at full precision; skip ba026-only secondary cloth tails & constant fingers
            if path == "rotation":
                if is_secondary_cloth_or_finger(bname):
                    # Keep subtle finger grip pose only if bone actually articulates > 3 deg; drop ba026-only coat chains
                    if "cloth_coat_" in bname.lower() or "cloth_scarf_" in bname.lower() or "cloth_rope_" in bname.lower() or "cloth_hair_tf" in bname.lower():
                        continue
                    if is_quat_nearly_constant(out_ai, 3.0):
                        continue
            if old_si not in samp_remap:
                samp_remap[old_si] = len(new_samplers)
                s_copy = dict(old_samplers[old_si])
                if is_slow_idle:
                    in_a = old_accs[s_copy["input"]]
                    out_a = old_accs[s_copy["output"]]
                    cnt = int(in_a["count"])
                    if cnt > 40 and out_a["count"] == cnt:
                        idxs = list(range(0, cnt, 2))
                        if idxs[-1] != cnt - 1:
                            idxs.append(cnt - 1)
                        for ai in (s_copy["input"], s_copy["output"]):
                            if ai not in acc_data_overrides:
                                acc = old_accs[ai]
                                comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[acc["type"]]
                                csize = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[acc["componentType"]]
                                es = comps * csize
                                raw_b = read_bv(acc["bufferView"])
                                bo = acc.get("byteOffset", 0)
                                slim = b"".join(raw_b[bo + k * es : bo + (k + 1) * es] for k in idxs)
                                acc_data_overrides[ai] = (slim, len(idxs))
                new_samplers.append(s_copy)
            kept_channels.append({"sampler": samp_remap[old_si], "target": {"node": n_idx, "path": path}})
        anim["channels"] = kept_channels
        anim["samplers"] = new_samplers

    for k in ("materials", "textures", "images", "samplers"):
        gltf.pop(k, None)
    for m in gltf.get("meshes", []):
        for prim in m.get("primitives", []):
            prim.pop("material", None)

    used_accs: set[int] = set()
    for m in gltf.get("meshes", []):
        for prim in m.get("primitives", []):
            if "indices" in prim:
                used_accs.add(prim["indices"])
            for v in prim.get("attributes", {}).values():
                used_accs.add(v)
    for sk in gltf.get("skins", []):
        if "inverseBindMatrices" in sk:
            used_accs.add(sk["inverseBindMatrices"])
    for anim in gltf.get("animations", []):
        for s in anim.get("samplers", []):
            used_accs.add(s["input"])
            used_accs.add(s["output"])

    new_bin = bytearray()
    new_bvs: list[dict[str, Any]] = []
    dedup_bv: dict[bytes, int] = {}

    def add_bv(data: bytes) -> int:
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

    acc_remap: dict[int, int] = {}
    new_accs: list[dict[str, Any]] = []
    dedup_time_acc: dict[tuple[int, int], int] = {}

    def get_acc_bytes(acc: dict[str, Any]) -> bytes:
        bv_data = read_bv(acc["bufferView"])
        bo = acc.get("byteOffset", 0)
        comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[acc["type"]]
        csize = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[acc["componentType"]]
        return bv_data[bo : bo + acc["count"] * comps * csize]

    for old_i in sorted(used_accs):
        acc = dict(old_accs[old_i])
        if old_i in acc_data_overrides:
            payload, new_cnt = acc_data_overrides[old_i]
            acc["count"] = new_cnt
        else:
            payload = get_acc_bytes(acc)
        bv_i = add_bv(payload)
        acc["bufferView"] = bv_i
        acc.pop("byteOffset", None)
        if acc["type"] == "SCALAR" and acc["componentType"] == 5126:
            tkey = (bv_i, acc["count"])
            if tkey in dedup_time_acc:
                acc_remap[old_i] = dedup_time_acc[tkey]
                continue
            acc_remap[old_i] = len(new_accs)
            dedup_time_acc[tkey] = acc_remap[old_i]
            new_accs.append(acc)
        else:
            acc_remap[old_i] = len(new_accs)
            new_accs.append(acc)

    for m in gltf.get("meshes", []):
        for prim in m.get("primitives", []):
            if "indices" in prim:
                prim["indices"] = acc_remap[prim["indices"]]
            for k in list(prim.get("attributes", {}).keys()):
                prim["attributes"][k] = acc_remap[prim["attributes"][k]]
    for sk in gltf.get("skins", []):
        if "inverseBindMatrices" in sk:
            sk["inverseBindMatrices"] = acc_remap[sk["inverseBindMatrices"]]
    for anim in gltf.get("animations", []):
        for s in anim.get("samplers", []):
            s["input"] = acc_remap[s["input"]]
            s["output"] = acc_remap[s["output"]]

    gltf["accessors"] = new_accs
    gltf["bufferViews"] = new_bvs
    gltf["buffers"] = [{"byteLength": len(new_bin)}]

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    while len(new_bin) % 4 != 0:
        new_bin.append(0)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(new_bin)
    with glb_path.open("wb") as f:
        f.write(struct.pack("<4sII", b"glTF", ver, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(new_bin), 0x004E4942))
        f.write(new_bin)

    clip_summary = {}
    for anim in gltf.get("animations", []):
        max_t = 0.0
        cnt = 0
        t_bones = []
        pelvis_min_z = None
        pelvis_max_z = None
        for ch in anim["channels"]:
            if ch["target"]["path"] == "translation":
                bname = old_nodes[ch["target"]["node"]].get("name", "")
                t_bones.append(bname)
                if bname == "Bip001 Pelvis":
                    out_acc = new_accs[anim["samplers"][ch["sampler"]]["output"]]
                    bv = new_bvs[out_acc["bufferView"]]
                    vals = struct.unpack_from(f"<{out_acc['count'] * 3}f", new_bin, bv["byteOffset"])
                    zs = vals[2::3]
                    pelvis_min_z = round(min(zs), 4)
                    pelvis_max_z = round(max(zs), 4)
        for s in anim["samplers"]:
            a = new_accs[s["input"]]
            cnt = max(cnt, int(a["count"]))
            if a.get("max"):
                max_t = max(max_t, float(a["max"][0]))
        clip_summary[anim["name"]] = {
            "channels": len(anim["channels"]),
            "frames": cnt,
            "durationSec": round(max_t, 4),
            "translationBones": sorted(set(t_bones)),
            "pelvisMinZ": pelvis_min_z,
            "pelvisMaxZ": pelvis_max_z,
        }
    return {"bytes": total_len, "kb": round(total_len / 1024.0, 1), "clips": clip_summary}


# ============================================================================
# STAGE 2: BLENDER 5.2 WORKER (WP3001A ALIGN + 12-CLIP PACK + PROOF SHEET)
# ============================================================================

def _run_blender_worker(args: argparse.Namespace) -> None:
    import bpy  # type: ignore
    from mathutils import Matrix, Quaternion, Vector  # type: ignore

    work_dir = Path(args.work_dir)
    ba026_glb = ACTORS_DIR / "vo_mon_nam_ba026.glb"
    dd001_glb = ACTORS_DIR / "vo_mon_nu_dd001.glb"
    raw_anims_glb = work_dir / "raw_nhien_moc_anims.glb"
    raw_wp_obj = work_dir / "raw_wp3001a.obj"
    tex_d_png = work_dir / "wp3001a_D.png"
    tex_n_png = work_dir / "wp3001a_N.png"
    tex_orm_png = work_dir / "wp3001a_ORM.png"
    calib_json = work_dir / "wp3001a_calib.json"
    weapon_out = Path(args.weapon_out)
    anim_pack_out = Path(args.anim_pack_out)

    def get_slot(act: Any) -> Any:
        if hasattr(act, "slots") and len(act.slots) > 0:
            return act.slots[0]
        return None

    def collect_fcurves(act: Any, slot: Any) -> list[Any]:
        fcs: list[Any] = []
        if hasattr(act, "layers") and act.layers:
            for layer in act.layers:
                for strip in layer.strips:
                    if slot is not None:
                        cb = strip.channelbag(slot)
                        if cb:
                            fcs.extend(cb.fcurves)
        elif hasattr(act, "fcurves"):
            fcs.extend(act.fcurves)
        return fcs

    def set_action(arm: Any, act: Any) -> None:
        if not arm.animation_data:
            arm.animation_data_create()
        arm.animation_data.action = act
        sl = get_slot(act)
        if sl is not None and hasattr(arm.animation_data, "action_slot"):
            arm.animation_data.action_slot = sl

    def col_major_to_mat(arr: list[float]) -> Matrix:
        return Matrix((
            (arr[0], arr[4], arr[8], arr[12]),
            (arr[1], arr[5], arr[9], arr[13]),
            (arr[2], arr[6], arr[10], arr[14]),
            (arr[3], arr[7], arr[11], arr[15]),
        ))

    M_GLTF_TO_BL = Matrix((
        (1.0, 0.0, 0.0, 0.0),
        (0.0, 0.0, -1.0, 0.0),
        (0.0, 1.0, 0.0, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    ))
    M_BL_TO_GLTF = M_GLTF_TO_BL.inverted()

    # ------------------------------------------------------------------------
    # STEP 2A: EXPORT public/assets/ws3d/weapons/wp3001a_saber.glb + BLADE BBOX
    # ------------------------------------------------------------------------
    if not args.proof_only and not args.anim_only:
        print("\n[STAGE 2A] Building ha_Hand_R-calibrated public/assets/ws3d/weapons/wp3001a_saber.glb...")
        calib = json.loads(calib_json.read_text(encoding="utf-8-sig"))
        m_mesh_in_rhand_gltf = col_major_to_mat(calib["mMeshInRHandGltf"])

        raw_ba = ba026_glb.read_bytes()
        jlen = struct.unpack_from("<I", raw_ba, 12)[0]
        ba_gltf = json.loads(raw_ba[20 : 20 + jlen].decode("utf-8"))
        ha_r_node = next(n for n in ba_gltf["nodes"] if n.get("name") == "ha_Hand_R")
        ht = ha_r_node.get("translation", [0.0, 0.0, 0.0])
        hr = ha_r_node.get("rotation", [0.0, 0.0, 0.0, 1.0])
        m_glb_har_in_rhand_gltf = Matrix.Translation(Vector(ht)) @ Quaternion((hr[3], hr[0], hr[1], hr[2])).to_matrix().to_4x4()
        m_mesh_in_glb_har_gltf = m_glb_har_in_rhand_gltf.inverted() @ m_mesh_in_rhand_gltf

        m_obj_to_gltf_local = Matrix((
            (-1.0, 0.0, 0.0, 0.0),
            (0.0, 1.0, 0.0, 0.0),
            (0.0, 0.0, -1.0, 0.0),
            (0.0, 0.0, 0.0, 1.0),
        ))
        m_final_gltf = m_mesh_in_glb_har_gltf @ m_obj_to_gltf_local
        m_final_bl = M_GLTF_TO_BL @ m_final_gltf

        bpy.ops.wm.read_factory_settings(use_empty=True)
        verts_raw: list[Vector] = []
        uvs_raw: list[tuple[float, float]] = []
        faces_v: list[tuple[int, int, int]] = []
        faces_vt: list[tuple[int, int, int]] = []
        for ln in raw_wp_obj.read_text(encoding="utf-8").splitlines():
            if ln.startswith("v "):
                _, sx, sy, sz = ln.split()[:4]
                verts_raw.append(Vector((float(sx), float(sy), float(sz))))
            elif ln.startswith("vt "):
                parts = ln.split()
                uvs_raw.append((float(parts[1]), float(parts[2])))
            elif ln.startswith("f "):
                toks = ln.split()[1:]
                v_ids = []
                vt_ids = []
                for tk in toks:
                    sp = tk.split("/")
                    v_ids.append(int(sp[0]) - 1)
                    vt_ids.append(int(sp[1]) - 1 if len(sp) > 1 and sp[1] else 0)
                for k in range(1, len(v_ids) - 1):
                    faces_v.append((v_ids[0], v_ids[k], v_ids[k + 1]))
                    faces_vt.append((vt_ids[0], vt_ids[k], vt_ids[k + 1]))

        # Compute exact glTF-space full weapon bbox + blade-portion bbox (from guard to tip!)
        gltf_verts = [m_final_gltf @ v for v in verts_raw]
        xs = [v.x for v in gltf_verts]
        ys = [v.y for v in gltf_verts]
        zs = [v.z for v in gltf_verts]
        full_bbox = {
            "minX": round(min(xs), 4), "maxX": round(max(xs), 4),
            "minY": round(min(ys), 4), "maxY": round(max(ys), 4),
            "minZ": round(min(zs), 4), "maxZ": round(max(zs), 4),
            "sizeX": round(max(xs) - min(xs), 4),
            "sizeY": round(max(ys) - min(ys), 4),
            "sizeZ": round(max(zs) - min(zs), 4),
        }
        # Find dominant length axis (hilt -> tip) in glTF space; hand grip sits near origin (0,0,0)
        # In raw OBJ space, hilt grip is near (0,0,0) and blade extends along the long axis (+ or -).
        # Compute blade vertices where distance along dominant axis is beyond guard (> 12% past grip toward tip)
        raw_xs = [v.x for v in verts_raw]
        raw_ys = [v.y for v in verts_raw]
        raw_zs = [v.z for v in verts_raw]
        spans = [(max(raw_xs) - min(raw_xs), 0), (max(raw_ys) - min(raw_ys), 1), (max(raw_zs) - min(raw_zs), 2)]
        dom_span, dom_ax = max(spans)
        dom_vals = [v[dom_ax] for v in verts_raw]
        # Tip end is whichever extreme is farther from grip origin 0
        tip_sign = 1.0 if abs(max(dom_vals)) >= abs(min(dom_vals)) else -1.0
        guard_cut = 0.08 * tip_sign  # ~8cm forward from palm center = tsuba/guard
        blade_verts = [gv for rv, gv in zip(verts_raw, gltf_verts) if (rv[dom_ax] * tip_sign) >= abs(guard_cut)]
        if not blade_verts:
            blade_verts = gltf_verts
        bxs = [v.x for v in blade_verts]
        bys = [v.y for v in blade_verts]
        bzs = [v.z for v in blade_verts]
        # Compute hilt guard point and tip point in glTF ha_Hand_R local space
        guard_raw = Vector((0.0, 0.0, 0.0))
        guard_raw[dom_ax] = guard_cut
        tip_raw = Vector((0.0, 0.0, 0.0))
        tip_raw[dom_ax] = max(dom_vals) if tip_sign > 0 else min(dom_vals)
        guard_gltf = m_final_gltf @ guard_raw
        tip_gltf = m_final_gltf @ tip_raw
        blade_dir = (tip_gltf - guard_gltf).normalized()
        blade_bbox = {
            "minX": round(min(bxs), 4), "maxX": round(max(bxs), 4),
            "minY": round(min(bys), 4), "maxY": round(max(bys), 4),
            "minZ": round(min(bzs), 4), "maxZ": round(max(bzs), 4),
            "bladeLengthM": round((tip_gltf - guard_gltf).length, 4),
            "guardPos": [round(guard_gltf.x, 4), round(guard_gltf.y, 4), round(guard_gltf.z, 4)],
            "tipPos": [round(tip_gltf.x, 4), round(tip_gltf.y, 4), round(tip_gltf.z, 4)],
            "bladeAxis": [round(blade_dir.x, 4), round(blade_dir.y, 4), round(blade_dir.z, 4)],
        }
        bbox_info = {"fullWeaponBbox": full_bbox, "bladePortionBbox": blade_bbox}
        (work_dir / "wp3001a_bbox.json").write_text(json.dumps(bbox_info, indent=2), encoding="utf-8")
        print(f"  [BBOX] Full weapon:  {full_bbox}")
        print(f"  [BBOX] Blade portion: {blade_bbox}")

        transformed_verts = [m_final_bl @ v for v in verts_raw]
        me = bpy.data.meshes.new("wp3001a_saber_mesh")
        me.from_pydata(transformed_verts, [], faces_v)
        me.update()
        uv_layer = me.uv_layers.new(name="UVMap")
        for poly_i, poly in enumerate(me.polygons):
            ft = faces_vt[poly_i]
            for li, loop_idx in enumerate(poly.loop_indices):
                u, v = uvs_raw[ft[li]] if ft[li] < len(uvs_raw) else (0.0, 0.0)
                uv_layer.data[loop_idx].uv = (u, v)
        for p in me.polygons:
            p.use_smooth = True
        me.update()

        obj = bpy.data.objects.new("wp3001a_saber", me)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = (0.0, 0.0, 0.0)
        obj.rotation_euler = (0.0, 0.0, 0.0)
        obj.scale = (1.0, 1.0, 1.0)

        # Build full PBR material with Diffuse + Normal + ORM textures packed into GLB
        mat = bpy.data.materials.new(name="wp3001_saber_mat")
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")

        tex_d = nt.nodes.new("ShaderNodeTexImage")
        img_d = bpy.data.images.load(str(tex_d_png))
        img_d.pack()
        tex_d.image = img_d
        nt.links.new(tex_d.outputs["Color"], bsdf.inputs["Base Color"])

        tex_n = nt.nodes.new("ShaderNodeTexImage")
        img_n = bpy.data.images.load(str(tex_n_png))
        img_n.colorspace_settings.name = "Non-Color"
        img_n.pack()
        tex_n.image = img_n
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

        tex_orm = nt.nodes.new("ShaderNodeTexImage")
        img_orm = bpy.data.images.load(str(tex_orm_png))
        img_orm.colorspace_settings.name = "Non-Color"
        img_orm.pack()
        tex_orm.image = img_orm
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tex_orm.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

        me.materials.append(mat)

        weapon_out.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.export_scene.gltf(
            filepath=str(weapon_out),
            export_format="GLB",
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
            export_image_format="AUTO",
            export_yup=True,
        )
        wsz = weapon_out.stat().st_size
        print(f"  [OK] Exported {weapon_out} ({wsz / 1024:.1f} KB, tris={len(me.polygons)})")
        if wsz > MAX_WEAPON_BYTES:
            raise RuntimeError(f"wp3001a_saber.glb oversized: {wsz} > {MAX_WEAPON_BYTES}")

    # ------------------------------------------------------------------------
    # STEP 2B: BUILD SHARED 12-CLIP HERO SABER ANIM PACK GLB
    # ------------------------------------------------------------------------
    if not args.proof_only:
        print("\n[STAGE 2B] Building shared bone-only hero_anim_thieu_lam_dao.glb (12 clips)...")
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = FPS

        bpy.ops.import_scene.gltf(filepath=str(ba026_glb))
        hero_arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
        hero_arm.name = "HeroSaberAnimRig"

        for o in list(bpy.data.objects):
            if o != hero_arm:
                bpy.data.objects.remove(o, do_unlink=True)
        carrier_me = bpy.data.meshes.new("anim_pack_skin_carrier")
        carrier_me.from_pydata([(0.0, 0.0, 0.0), (0.001, 0.0, 0.0), (0.0, 0.001, 0.0)], [], [(0, 1, 2)])
        carrier_obj = bpy.data.objects.new("anim_pack_skin_carrier", carrier_me)
        bpy.context.scene.collection.objects.link(carrier_obj)
        carrier_obj.parent = hero_arm
        vg = carrier_obj.vertex_groups.new(name="Bip001 Pelvis")
        vg.add([0, 1, 2], 1.0, "REPLACE")
        amod = carrier_obj.modifiers.new(name="Armature", type="ARMATURE")
        amod.object = hero_arm

        if hero_arm.animation_data:
            for trk in list(hero_arm.animation_data.nla_tracks):
                hero_arm.animation_data.nla_tracks.remove(trk)

        existing_objs = set(bpy.data.objects)
        existing_acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=str(raw_anims_glb))
        donor_objs = [o for o in bpy.data.objects if o not in existing_objs]
        donor_arm = next((o for o in donor_objs if o.type == "ARMATURE"), None)
        donor_acts = [a for a in bpy.data.actions if a not in existing_acts]
        if donor_arm is None:
            raise RuntimeError("Missing donor Armature in raw_nhien_moc_anims.glb")

        donor_act_map: dict[str, Any] = {}
        for a in donor_acts:
            base = a.name.split(".")[0].strip()
            a.name = f"__donor_{base}"
            donor_act_map[base] = a

        hero_bones = list(hero_arm.pose.bones)
        hero_bone_names = [pb.name for pb in hero_bones]

        def reset_pose(arm: Any) -> None:
            for pb in arm.pose.bones:
                pb.rotation_mode = "QUATERNION"
                pb.location = (0.0, 0.0, 0.0)
                pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
                pb.scale = (1.0, 1.0, 1.0)

        reset_pose(hero_arm)
        reset_pose(donor_arm)
        bpy.context.view_layer.update()

        bone_rest_rel: dict[str, Matrix] = {}
        for pb_h in hero_bones:
            pb_d = donor_arm.pose.bones.get(pb_h.name)
            if pb_d is None:
                continue
            b_h = hero_arm.data.bones[pb_h.name]
            b_d = donor_arm.data.bones[pb_d.name]
            m_h = (b_h.parent.matrix_local.inverted() @ b_h.matrix_local) if b_h.parent else b_h.matrix_local.copy()
            m_d = (b_d.parent.matrix_local.inverted() @ b_d.matrix_local) if b_d.parent else b_d.matrix_local.copy()
            bone_rest_rel[pb_h.name] = (m_h.to_3x3().normalized().inverted() @ m_d.to_3x3().normalized()).to_4x4()

        def get_rig_forward_yaw(arm: Any) -> float:
            bf = arm.data.bones.get("Bip001 L Foot")
            bt = arm.data.bones.get("Bip001 L Toe0")
            if bf and bt:
                v = (arm.matrix_world @ bt.head_local) - (arm.matrix_world @ bf.head_local)
                return math.atan2(v.x, v.y)
            return 0.0

        yaw_hero = get_rig_forward_yaw(hero_arm)
        yaw_donor = get_rig_forward_yaw(donor_arm)
        yaw_snap = round((yaw_hero - yaw_donor) / (math.pi * 0.5)) * (math.pi * 0.5)
        m_align_world = Matrix.Rotation(yaw_snap, 4, "Z")
        print(f"  [CALIB] rig forward yaw hero={math.degrees(yaw_hero):.1f}deg donor={math.degrees(yaw_donor):.1f}deg snap={math.degrees(yaw_snap):.1f}deg")

        def create_action_with_keyframes(
            name: str, n_frames: int, step_frames: int, pelvis_locs: list[Vector], bone_quats: dict[str, list[Quaternion]],
        ) -> Any:
            act = bpy.data.actions.new(name=name)
            set_action(hero_arm, act)
            slot = get_slot(act)
            pb_pelvis = hero_arm.pose.bones.get("Bip001 Pelvis")
            for k in range(n_frames):
                fr = k * step_frames
                if pb_pelvis is not None:
                    pb_pelvis.location = pelvis_locs[k]
                    pb_pelvis.keyframe_insert(data_path="location", frame=fr)
                for bn, qs in bone_quats.items():
                    pb = hero_arm.pose.bones.get(bn)
                    if pb is None:
                        continue
                    pb.rotation_mode = "QUATERNION"
                    pb.rotation_quaternion = qs[k]
                    pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)
            for fc in collect_fcurves(act, slot):
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
                fc.update()
            return act

        def sample_donor_clip_to_hero(act_name: str, n_frames: int) -> tuple[list[Vector], dict[str, list[Quaternion]]]:
            d_act = donor_act_map[act_name]
            set_action(donor_arm, d_act)
            fcs = collect_fcurves(d_act, get_slot(d_act))
            min_f = min((kp.co.x for fc in fcs for kp in fc.keyframe_points), default=0.0)
            max_f = max((kp.co.x for fc in fcs for kp in fc.keyframe_points), default=float(n_frames - 1))

            reset_pose(donor_arm)
            bpy.context.view_layer.update()
            donor_rest_pelv_w = donor_arm.matrix_world @ donor_arm.pose.bones["Bip001 Pelvis"].head

            set_action(donor_arm, d_act)
            raw_dp_zs: list[float] = []
            bone_quats: dict[str, list[Quaternion]] = {bn: [] for bn in hero_bone_names if bn in bone_rest_rel}
            inv_hero_pelv_basis = (hero_arm.matrix_world @ hero_arm.data.bones["Bip001 Pelvis"].matrix_local).to_3x3().inverted()
            scale_ratio = hero_arm.scale.z / max(1e-5, donor_arm.scale.z)

            for k in range(n_frames):
                u = k / max(1, n_frames - 1)
                f_sample = min_f + u * (max_f - min_f)
                bpy.context.scene.frame_set(int(math.floor(f_sample)), subframe=f_sample - math.floor(f_sample))
                bpy.context.view_layer.update()

                dp_w = (donor_arm.matrix_world @ donor_arm.pose.bones["Bip001 Pelvis"].head) - donor_rest_pelv_w
                raw_dp_zs.append(dp_w.z * scale_ratio)

                for bn in bone_quats:
                    pb_d = donor_arm.pose.bones[bn]
                    q_d = pb_d.rotation_quaternion.copy()
                    if bn == "Bip001 Pelvis":
                        m_d_w = m_align_world @ (donor_arm.matrix_world @ pb_d.matrix)
                        b_h = hero_arm.data.bones[bn]
                        m_parent_w = (hero_arm.matrix_world @ b_h.parent.matrix_local) if b_h.parent else hero_arm.matrix_world.copy()
                        m_rest_local = (b_h.parent.matrix_local.inverted() @ b_h.matrix_local) if b_h.parent else b_h.matrix_local.copy()
                        m_pose_delta = m_rest_local.inverted() @ (m_parent_w.inverted() @ m_d_w)
                        q_h = m_pose_delta.to_quaternion().normalized()
                    else:
                        rel = bone_rest_rel[bn]
                        q_h = (rel @ q_d.to_matrix().to_4x4() @ rel.inverted()).to_quaternion().normalized()
                    if k > 0 and bone_quats[bn][-1].dot(q_h) < 0.0:
                        q_h = -q_h
                    bone_quats[bn].append(q_h)

            # Ground-foot anchoring on hero_arm:
            # Remove per-clip donor floor bias (+13..43cm floating on gl_skill_single_*) so
            # boots stay firmly planted at y = 0.00 and GLB Bip001 Pelvis.z >= -0.02.
            if hero_arm.animation_data:
                hero_arm.animation_data.action = None
            reset_pose(hero_arm)
            pb_h_pelvis = hero_arm.pose.bones.get("Bip001 Pelvis")
            pb_h_lf = hero_arm.pose.bones.get("Bip001 L Foot")
            pb_h_rf = hero_arm.pose.bones.get("Bip001 R Foot")
            foot_zs: list[float] = []
            for k in range(n_frames):
                if pb_h_pelvis is not None:
                    pb_h_pelvis.location = inv_hero_pelv_basis @ Vector((0.0, 0.0, raw_dp_zs[k]))
                for bn, qs in bone_quats.items():
                    if bn == "Bip001":
                        continue
                    pb = hero_arm.pose.bones.get(bn)
                    if pb is not None:
                        pb.rotation_mode = "QUATERNION"
                        pb.rotation_quaternion = qs[k]
                bpy.context.view_layer.update()
                if pb_h_lf is not None and pb_h_rf is not None:
                    lf_z = (hero_arm.matrix_world @ pb_h_lf.head).z
                    rf_z = (hero_arm.matrix_world @ pb_h_rf.head).z
                    foot_zs.append(min(lf_z, rf_z))
            reset_pose(hero_arm)

            floor_shift = 0.0
            if foot_zs:
                sfz = sorted(foot_zs)
                p10_foot_z = sfz[max(0, int(len(sfz) * 0.10))]
                floor_shift = max(0.0, p10_foot_z - GROUND_TARGET_FOOT_Z)

            pelvis_locs: list[Vector] = []
            max_dz = -99.0
            min_dz = 99.0
            for raw_dz in raw_dp_zs:
                dz = raw_dz - floor_shift
                if dz > GROUND_MAX_PELVIS_UP_M:
                    dz = GROUND_MAX_PELVIS_UP_M
                max_dz = max(max_dz, dz)
                min_dz = min(min_dz, dz)
                pelvis_locs.append(inv_hero_pelv_basis @ Vector((0.0, 0.0, dz)))
            min_f_after = (min(foot_zs) - floor_shift) if foot_zs else 0.0
            print(
                f"  [GROUND] {act_name:28s} shift=-{floor_shift:.3f}m "
                f"minFootZ={min_f_after:.3f}m dpUp=[{min_dz:+.3f},{max_dz:+.3f}]"
            )
            return pelvis_locs, bone_quats

        built_actions: list[Any] = []
        ident = Quaternion((1.0, 0.0, 0.0, 0.0))
        idle_pelvis_loc0: Vector | None = None
        idle_bone_quats0: dict[str, Quaternion] | None = None
        inv_hero_pelv_basis_blend = (hero_arm.matrix_world @ hero_arm.data.bones["Bip001 Pelvis"].matrix_local).to_3x3().inverted()
        hero_pelv_basis_blend = (hero_arm.matrix_world @ hero_arm.data.bones["Bip001 Pelvis"].matrix_local).to_3x3()

        for spec in CLIP_TIMING_TABLE:
            aname = spec["action"]
            nf = int(spec["frames"])
            sfps = int(spec["fps"])
            step_f = max(1, FPS // sfps)
            plocs, bquats = sample_donor_clip_to_hero(aname, nf)

            if aname == "combat_idle_saber":
                idle_pelvis_loc0 = plocs[0].copy()
                idle_bone_quats0 = {bn: qs[0].copy() for bn, qs in bquats.items()}
            elif aname in IDLE_RECOVERY_BLEND_START and idle_pelvis_loc0 is not None and idle_bone_quats0 is not None:
                # Keep main strike/roar motion intact, then smoothly SLERP-blend the final frames
                # straight back into combat_idle_saber f00 (zero pop + grounded feet on y = 0).
                b_start = min(IDLE_RECOVERY_BLEND_START[aname], nf - 2)
                span = max(1, (nf - 1) - b_start)
                anchor_pelv = plocs[b_start].copy()
                anchor_quats = {bn: qs[b_start].copy() for bn, qs in bquats.items()}
                pb_h_pelvis = hero_arm.pose.bones.get("Bip001 Pelvis")
                pb_h_lf = hero_arm.pose.bones.get("Bip001 L Foot")
                pb_h_rf = hero_arm.pose.bones.get("Bip001 R Foot")
                if hero_arm.animation_data:
                    hero_arm.animation_data.action = None
                reset_pose(hero_arm)
                for k in range(b_start + 1, nf):
                    u = (k - b_start) / float(span)
                    w = 1.0 if k == nf - 1 else (u * u * (3.0 - 2.0 * u))
                    for bn, qs in bquats.items():
                        q_tgt = idle_bone_quats0.get(bn, ident)
                        q_a = anchor_quats[bn]
                        q_b = -q_tgt if q_a.dot(q_tgt) < 0.0 else q_tgt
                        q_blend = q_a.slerp(q_b, w).normalized()
                        if k > 0 and qs[k - 1].dot(q_blend) < 0.0:
                            q_blend = -q_blend
                        qs[k] = q_blend
                    p_lerp = anchor_pelv.lerp(idle_pelvis_loc0, w)
                    # Ground-verify intermediate recovery frames f18..f26 so boots never sink or hover
                    if k < nf - 1 and pb_h_pelvis is not None and pb_h_lf is not None and pb_h_rf is not None:
                        pb_h_pelvis.location = p_lerp
                        for bn, qs in bquats.items():
                            if bn == "Bip001":
                                continue
                            pb = hero_arm.pose.bones.get(bn)
                            if pb is not None:
                                pb.rotation_mode = "QUATERNION"
                                pb.rotation_quaternion = qs[k]
                        bpy.context.view_layer.update()
                        fz = min(
                            (hero_arm.matrix_world @ pb_h_lf.head).z,
                            (hero_arm.matrix_world @ pb_h_rf.head).z,
                        )
                        dz_world = (hero_pelv_basis_blend @ p_lerp).z
                        corr = (GROUND_TARGET_FOOT_Z - fz) * math.sin(math.pi * w)
                        dz_corr = min(GROUND_MAX_PELVIS_UP_M, dz_world + corr)
                        p_lerp = inv_hero_pelv_basis_blend @ Vector((0.0, 0.0, dz_corr))
                    plocs[k] = p_lerp
                reset_pose(hero_arm)
                print(
                    f"  [BLEND] {aname:28s} f{b_start + 1:02d}..f{nf - 1:02d} smoothstep SLERP -> combat_idle_saber f00"
                )

            active_quats: dict[str, list[Quaternion]] = {}
            for bn, qs in bquats.items():
                if bn == "Bip001":
                    continue
                if any(q.rotation_difference(ident).angle > math.radians(0.4) for q in qs):
                    active_quats[bn] = qs
            act = create_action_with_keyframes(aname, nf, step_f, plocs, active_quats)
            built_actions.append(act)
            print(f"  [CLIP] {aname:30s} {nf:2d}f @ {sfps:2d}fps ({len(active_quats):3d} rot bones)")

        for o in donor_objs:
            if o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
        keep_set = set(built_actions)
        for a in list(bpy.data.actions):
            if a not in keep_set:
                bpy.data.actions.remove(a, do_unlink=True)
        for act in built_actions:
            act.name = act.name.split(".")[0].strip()

        reset_pose(hero_arm)
        if not hero_arm.animation_data:
            hero_arm.animation_data_create()
        hero_arm.animation_data.action = None
        for trk in list(hero_arm.animation_data.nla_tracks):
            hero_arm.animation_data.nla_tracks.remove(trk)
        for act in built_actions:
            trk = hero_arm.animation_data.nla_tracks.new()
            trk.name = act.name
            fcs = collect_fcurves(act, get_slot(act))
            end_f = max((kp.co.x for fc in fcs for kp in fc.keyframe_points), default=1.0)
            st = trk.strips.new(act.name, 0, act)
            st.action_frame_start = 0.0
            st.action_frame_end = end_f
            st.frame_end = end_f

        anim_pack_out.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.export_scene.gltf(
            filepath=str(anim_pack_out),
            export_format="GLB",
            export_animations=True,
            export_animation_mode="NLA_TRACKS",
            export_nla_strips=True,
            export_nla_strips_merged_animation_name="",
            export_optimize_animation_size=True,
            export_bake_animation=False,
            export_yup=True,
        )
        print(f"  [RAW] Exported raw anim pack {anim_pack_out} ({anim_pack_out.stat().st_size / 1024:.1f} KB)")

        stats = _prune_anim_pack_glb_in_place(anim_pack_out)
        print(f"  [OK] Compacted shared saber anim pack: {stats['kb']} KB (cap {MAX_ANIM_PACK_BYTES / 1024:.0f} KB)")
        for cname, cinfo in stats["clips"].items():
            pmin = cinfo.get("pelvisMinZ")
            pmax = cinfo.get("pelvisMaxZ")
            pstr = f"pelvisZ=[{pmin:+.3f},{pmax:+.3f}]" if pmin is not None else "pelvisZ=none"
            print(
                f"       - {cname:30s}: {cinfo['frames']:2d}f, {cinfo['durationSec']:.3f}s, "
                f"ch={cinfo['channels']:3d}, {pstr}, tBones={cinfo['translationBones']}"
            )
            if pmin is not None and pmin < -0.02:
                raise RuntimeError(f"Clip '{cname}' violates Bip001 Pelvis minZ >= -0.02: got {pmin:+.4f}")
        if stats["bytes"] > MAX_ANIM_PACK_BYTES:
            raise RuntimeError(f"hero_anim_thieu_lam_dao.glb oversized: {stats['bytes']} > {MAX_ANIM_PACK_BYTES}")

    # ------------------------------------------------------------------------
    # STEP 2C: LIVE RE-IMPORT & EEVEE VISUAL PROOF PANELS (16-PANEL + 4x6 FIX STRIP)
    # ------------------------------------------------------------------------
    print("\n[STAGE 2C] Rendering live re-import proof panels (ba026 + dd001 + 4x6 progression strip)...")
    panel_dir = work_dir / "proof_panels"
    panel_dir.mkdir(parents=True, exist_ok=True)

    def render_panels(
        hero_glb: Path,
        tag: str,
        panels: list[tuple[str, int, str, tuple[float, float, float], tuple[float, float, float]]],
        res: tuple[int, int] = (380, 310),
    ) -> list[tuple[Path, str]]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = bpy.context.scene
        sc.render.fps = FPS
        sc.render.engine = "BLENDER_EEVEE"
        sc.render.resolution_x = res[0]
        sc.render.resolution_y = res[1]
        sc.render.film_transparent = False
        sc.view_settings.view_transform = "Standard"

        world = bpy.data.worlds.new("ProofWorld")
        sc.world = world
        world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        bg.inputs["Color"].default_value = (0.075, 0.095, 0.135, 1.0)
        bg.inputs["Strength"].default_value = 1.0

        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=2.6, depth=0.04, location=(0.0, 0.0, -0.02))
        floor = bpy.context.active_object
        fmat = bpy.data.materials.new("FloorMat")
        fmat.use_nodes = True
        fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.145, 0.19, 1.0)
        fmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.85
        floor.data.materials.append(fmat)

        # Ground reference ring at y = 0 (radius 0.56m) to verify zero floating and zero backward slide
        bpy.ops.mesh.primitive_torus_add(
            major_segments=48,
            minor_segments=12,
            major_radius=0.56,
            minor_radius=0.015,
            location=(0.0, 0.0, 0.008),
        )
        ring = bpy.context.active_object
        rmat = bpy.data.materials.new("RingMat")
        rmat.use_nodes = True
        rbsdf = rmat.node_tree.nodes["Principled BSDF"]
        rbsdf.inputs["Base Color"].default_value = (0.95, 0.78, 0.25, 1.0)
        if "Emission Color" in rbsdf.inputs:
            rbsdf.inputs["Emission Color"].default_value = (0.95, 0.78, 0.25, 1.0)
            rbsdf.inputs["Emission Strength"].default_value = 0.7
        ring.data.materials.append(rmat)

        bpy.ops.object.light_add(type="SUN", location=(3.0, -3.5, 5.0))
        sun = bpy.context.active_object
        sun.data.energy = 3.2
        sun.rotation_euler = (math.radians(48), math.radians(12), math.radians(32))
        bpy.ops.object.light_add(type="AREA", location=(-2.6, 2.8, 3.0))
        rim = bpy.context.active_object
        rim.data.energy = 160.0
        rim.data.color = (0.72, 0.86, 1.0)
        rim.rotation_euler = (math.radians(65), 0.0, math.radians(220))

        bpy.ops.import_scene.gltf(filepath=str(hero_glb))
        arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
        for o in bpy.data.objects:
            if o.name == "hero_weapon_sword":
                o.hide_render = True
                o.hide_viewport = True

        ha_r_obj = bpy.data.objects.get("ha_Hand_R")
        if ha_r_obj is None:
            raise RuntimeError(f"Missing ha_Hand_R in {hero_glb}")

        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(weapon_out))
        wp_objs = [o for o in bpy.data.objects if o not in before]
        for wr in [o for o in wp_objs if o.parent is None]:
            wr.parent = ha_r_obj
            wr.matrix_parent_inverse = Matrix.Identity(4)
            wr.location = (0.0, 0.0, 0.0)
            wr.rotation_euler = (0.0, 0.0, 0.0)
            wr.scale = (1.0, 1.0, 1.0)

        before_a = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=str(anim_pack_out))
        pack_objs = [o for o in bpy.data.objects if o not in before_a]
        pack_acts = {a.name.split(".")[0].strip(): a for a in bpy.data.actions if a not in before_acts}
        for o in pack_objs:
            bpy.data.objects.remove(o, do_unlink=True)

        cam_data = bpy.data.cameras.new("ProofCam")
        cam_data.lens = 42.0
        cam_obj = bpy.data.objects.new("ProofCam", cam_data)
        sc.collection.objects.link(cam_obj)
        sc.camera = cam_obj

        rendered: list[tuple[Path, str]] = []
        for idx, (clip_name, frame_k, caption, cam_pos, cam_tgt) in enumerate(panels):
            act = pack_acts.get(clip_name)
            if act is None:
                raise RuntimeError(f"Missing clip '{clip_name}' in re-imported {anim_pack_out}")
            if not arm.animation_data:
                arm.animation_data_create()
            for trk in list(arm.animation_data.nla_tracks):
                arm.animation_data.nla_tracks.remove(trk)
            arm.animation_data.action = act
            sl = get_slot(act)
            if sl is not None and hasattr(arm.animation_data, "action_slot"):
                arm.animation_data.action_slot = sl

            sc.frame_set(frame_k)
            bpy.context.view_layer.update()
            cam_obj.location = Vector(cam_pos)
            cam_obj.rotation_euler = (Vector(cam_tgt) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
            out_png = panel_dir / f"{tag}_{idx:02d}_{clip_name}_f{frame_k:02d}.png"
            sc.render.filepath = str(out_png)
            bpy.ops.render.render(write_still=True)
            rendered.append((out_png, caption))
        return rendered

    cam_fr = (-2.15, -2.55, 1.55)
    cam_fl = (2.15, -2.55, 1.55)
    cam_iso = (-2.55, -2.45, 2.05)
    cam_side = (-2.95, -1.35, 1.65)
    tgt_mid = (0.0, 0.0, 0.90)

    ba_panels = render_panels(
        ba026_glb,
        "ba026",
        [
            ("combat_idle_saber", 0, "1. combat_idle_saber f00 (ba026)", cam_fr, tgt_mid),
            ("attack_nm_tu_bi_1", 7, "2. tu_bi_1 f07 (100 Slash)", cam_fr, tgt_mid),
            ("attack_nm_tu_bi_2", 7, "3. tu_bi_2 f07 (101 Cleave)", cam_fr, tgt_mid),
            ("attack_nm_tu_bi_3", 8, "4. tu_bi_3 f08 (015 Wide Sweep)", cam_fl, tgt_mid),
            ("attack_nm_phach_tuyet_1", 7, "5. phach_tuyet_1 f07 (012 Flurry 1)", cam_fr, tgt_mid),
            ("attack_nm_phach_tuyet_2", 7, "6. phach_tuyet_2 f07 (012 Flurry 2)", cam_fr, tgt_mid),
            ("attack_nm_phach_tuyet_3", 10, "7. phach_tuyet_3 f10 (012 Flurry 3)", cam_fl, tgt_mid),
            ("skill_nm_bat_phuong", 16, "8. bat_phuong f16 (093 Blade Wave)", cam_iso, tgt_mid),
            ("skill_nm_khai_thien", 39, "9. khai_thien f39 (094 Sky Cleave)", cam_iso, tgt_mid),
            ("skill_nm_nhat_thiem_dash", 4, "10. nhat_thiem_dash f04 (KC-2A)", cam_iso, (0.0, 0.0, 1.0)),
            ("skill_nm_nhat_thiem_reappear", 6, "11. nhat_thiem_reappear f06 (093)", cam_iso, tgt_mid),
            ("skill_nm_tu_bi_roar", 24, "12. tu_bi_roar f24 (054 Roar)", cam_fr, tgt_mid),
        ],
    )
    dd_panels = render_panels(
        dd001_glb,
        "dd001",
        [
            ("combat_idle_saber", 0, "13. dd001 Female | combat_idle_saber", cam_fr, tgt_mid),
            ("skill_nm_bat_phuong", 16, "14. dd001 Female | bat_phuong f16", cam_iso, tgt_mid),
            ("skill_nm_khai_thien", 39, "15. dd001 Female | khai_thien f39", cam_iso, tgt_mid),
            ("skill_nm_tu_bi_roar", 24, "16. dd001 Female | tu_bi_roar f24", cam_fr, tgt_mid),
        ],
    )

    all_panels = ba_panels + dd_panels
    manifest_out = panel_dir / "proof_panels_manifest.json"
    manifest_out.write_text(
        json.dumps([{"png": str(p), "caption": cap} for p, cap in all_panels], indent=2),
        encoding="utf-8",
    )
    print(f"[PROOF_PANELS_OK] Rendered {len(all_panels)} panels -> {manifest_out}")

    # 4-row x 6-frame progression strip proving clean front sweeps + zero backward slide on W
    prog_panels = render_panels(
        ba026_glb,
        "prog",
        [
            # Row 1: attack_nm_tu_bi_1 (24f, contact f07)
            ("attack_nm_tu_bi_1", 0, "tu_bi_1 f00 (Start)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_1", 4, "tu_bi_1 f04 (Launch)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_1", 6, "tu_bi_1 f06 (Peak Front)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_1", 7, "tu_bi_1 f07 (Contact)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_1", 11, "tu_bi_1 f11 (Follow)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_1", 15, "tu_bi_1 f15 (Chain)", cam_iso, tgt_mid),
            # Row 2: attack_nm_tu_bi_2 (24f, contact f07)
            ("attack_nm_tu_bi_2", 0, "tu_bi_2 f00 (Start)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_2", 4, "tu_bi_2 f04 (Coil High)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_2", 6, "tu_bi_2 f06 (Launch)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_2", 7, "tu_bi_2 f07 (Contact)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_2", 11, "tu_bi_2 f11 (Follow)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_2", 15, "tu_bi_2 f15 (Chain)", cam_iso, tgt_mid),
            # Row 3: attack_nm_tu_bi_3 (28f, contact f08, recovery blended -> combat_idle_saber)
            ("attack_nm_tu_bi_3", 0, "tu_bi_3 f00 (Start)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_3", 4, "tu_bi_3 f04 (Coil Low)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_3", 6, "tu_bi_3 f06 (Launch)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_3", 8, "tu_bi_3 f08 (Contact)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_3", 14, "tu_bi_3 f14 (Finish)", cam_iso, tgt_mid),
            ("attack_nm_tu_bi_3", 27, "tu_bi_3 f27 (Idle Guard)", cam_iso, tgt_mid),
            # Row 4: W Special (bat_phuong charge f00/f06 + reappear cleave f00/f06/f12/f19)
            ("skill_nm_bat_phuong", 0, "W1 bat_phuong f00", cam_side, tgt_mid),
            ("skill_nm_bat_phuong", 6, "W1 bat_phuong f06", cam_side, tgt_mid),
            ("skill_nm_nhat_thiem_reappear", 0, "W2 reappear f00", cam_side, tgt_mid),
            ("skill_nm_nhat_thiem_reappear", 6, "W2 reappear f06 (Hit)", cam_side, tgt_mid),
            ("skill_nm_nhat_thiem_reappear", 12, "W2 reappear f12", cam_side, tgt_mid),
            ("skill_nm_nhat_thiem_reappear", 19, "W2 reappear f19 (End)", cam_side, tgt_mid),
        ],
        res=(300, 260),
    )
    prog_manifest = panel_dir / "progression_panels_manifest.json"
    prog_manifest.write_text(
        json.dumps([{"png": str(p), "caption": cap} for p, cap in prog_panels], indent=2),
        encoding="utf-8",
    )
    print(f"[PROG_PANELS_OK] Rendered {len(prog_panels)} progression panels -> {prog_manifest}")

    # Dedicated 6-frame attack_nm_tu_bi_3 recovery strip (f04, f08, f14, f19, f23, f27)
    rec_panels = render_panels(
        ba026_glb,
        "rec3",
        [
            ("attack_nm_tu_bi_3", 4, "tu_bi_3 f04 (Coil Low)", cam_fr, tgt_mid),
            ("attack_nm_tu_bi_3", 8, "tu_bi_3 f08 (Wide Cleave)", cam_fr, tgt_mid),
            ("attack_nm_tu_bi_3", 14, "tu_bi_3 f14 (Finish Hold)", cam_fr, tgt_mid),
            ("attack_nm_tu_bi_3", 19, "tu_bi_3 f19 (Blend 15%)", cam_fr, tgt_mid),
            ("attack_nm_tu_bi_3", 23, "tu_bi_3 f23 (Blend 65%)", cam_fr, tgt_mid),
            ("attack_nm_tu_bi_3", 27, "tu_bi_3 f27 (= combat_idle_saber)", cam_fr, tgt_mid),
        ],
        res=(320, 280),
    )
    rec_manifest = panel_dir / "recovery_panels_manifest.json"
    rec_manifest.write_text(
        json.dumps([{"png": str(p), "caption": cap} for p, cap in rec_panels], indent=2),
        encoding="utf-8",
    )
    print(f"[REC_PANELS_OK] Rendered {len(rec_panels)} recovery panels -> {rec_manifest}")

    # Dedicated 1x4 roar verification strip (gl_skill_single_054: start -> gather -> peak roar -> idle)
    roar_panels = render_panels(
        ba026_glb,
        "roar054",
        [
            ("skill_nm_tu_bi_roar", 0, "1. Start (f00)", cam_fr, tgt_mid),
            ("skill_nm_tu_bi_roar", 14, "2. Gather Qi (f14)", cam_fr, tgt_mid),
            ("skill_nm_tu_bi_roar", 24, "3. Peak Roar (f24)", cam_fr, tgt_mid),
            ("skill_nm_tu_bi_roar", 49, "4. Return Idle (f49 = 0B)", cam_fr, tgt_mid),
        ],
        res=(380, 320),
    )
    roar_manifest = panel_dir / "roar054_panels_manifest.json"
    roar_manifest.write_text(
        json.dumps([{"png": str(p), "caption": cap} for p, cap in roar_panels], indent=2),
        encoding="utf-8",
    )
    print(f"[ROAR_PANELS_OK] Rendered {len(roar_panels)} roar054 panels -> {roar_manifest}")


def _load_pil_font(sz: int, bold: bool = False) -> Any:
    from PIL import ImageFont  # type: ignore

    for fp in (r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\arial.ttf"):
        if Path(fp).is_file():
            return ImageFont.truetype(fp, size=sz)
    return ImageFont.load_default()


def stitch_proof_sheet(work_dir: Path, proof_out: Path) -> None:
    from PIL import Image, ImageDraw  # type: ignore

    items = json.loads((work_dir / "proof_panels" / "proof_panels_manifest.json").read_text(encoding="utf-8"))
    cols, rows = 4, 4
    pw, ph = 380, 310
    pad = 8
    head_h = 36
    lbl_h = 22
    sw = pad * (cols + 1) + pw * cols
    sh = head_h + pad * (rows + 1) + (ph + lbl_h) * rows
    sheet = Image.new("RGB", (sw, sh), (10, 14, 21))
    d = ImageDraw.Draw(sheet)

    f_head = _load_pil_font(15, bold=True)
    f_lbl = _load_pil_font(11, bold=True)
    title = "NHIEN MOC TU BI DAO RIG PROOF - wp3001a_saber.glb (IDENTITY on ha_Hand_R) + Shared 12-Clip Anim Pack (ba026 & dd001)"
    tb = d.textbbox((0, 0), title, font=f_head)
    d.text(((sw - (tb[2] - tb[0])) // 2, 8), title, font=f_head, fill=(248, 212, 98))

    for i, it in enumerate(items[:16]):
        r, c = i // cols, i % cols
        x = pad + c * (pw + pad)
        y = head_h + pad + r * (ph + lbl_h + pad)
        sheet.paste(Image.open(it["png"]).convert("RGB"), (x, y))
        d.rectangle([x - 1, y - 1, x + pw, y + ph], outline=(78, 94, 120), width=1)
        d.text((x + 6, y + ph + 4), it["caption"], font=f_lbl, fill=(235, 242, 252))

    proof_out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(proof_out, optimize=True)
    print(f"[PROOF_OK] Wrote {proof_out} ({proof_out.stat().st_size / 1024:.1f} KB)")


def stitch_progression_sheet(work_dir: Path, prog_out: Path) -> None:
    from PIL import Image, ImageDraw  # type: ignore

    items = json.loads((work_dir / "proof_panels" / "progression_panels_manifest.json").read_text(encoding="utf-8"))
    cols, rows = 6, 4
    pw, ph = 300, 260
    pad = 8
    head_h = 36
    lbl_h = 22
    sw = pad * (cols + 1) + pw * cols
    sh = head_h + pad * (rows + 1) + (ph + lbl_h) * rows
    sheet = Image.new("RGB", (sw, sh), (10, 14, 21))
    d = ImageDraw.Draw(sheet)

    f_head = _load_pil_font(15, bold=True)
    f_lbl = _load_pil_font(11, bold=True)
    title = "NHIEN MOC #706/#718 PROGRESSION (4x6): Auto 1B (tu_bi_1/2/3 -> combat_idle_saber) + Grounded W (bat_phuong -> reappear)"
    tb = d.textbbox((0, 0), title, font=f_head)
    d.text(((sw - (tb[2] - tb[0])) // 2, 8), title, font=f_head, fill=(248, 212, 98))

    for i, it in enumerate(items[:24]):
        r, c = i // cols, i % cols
        x = pad + c * (pw + pad)
        y = head_h + pad + r * (ph + lbl_h + pad)
        sheet.paste(Image.open(it["png"]).convert("RGB"), (x, y))
        d.rectangle([x - 1, y - 1, x + pw, y + ph], outline=(78, 94, 120), width=1)
        d.text((x + 6, y + ph + 4), it["caption"], font=f_lbl, fill=(235, 242, 252))

    prog_out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(prog_out, optimize=True)
    print(f"[PROG_PROOF_OK] Wrote {prog_out} ({prog_out.stat().st_size / 1024:.1f} KB)")


def stitch_recovery_sheet(work_dir: Path, rec_out: Path) -> None:
    from PIL import Image, ImageDraw  # type: ignore

    items = json.loads((work_dir / "proof_panels" / "recovery_panels_manifest.json").read_text(encoding="utf-8"))
    cols, rows = 6, 1
    pw, ph = 320, 280
    pad = 8
    head_h = 36
    lbl_h = 22
    sw = pad * (cols + 1) + pw * cols
    sh = head_h + pad * (rows + 1) + (ph + lbl_h) * rows
    sheet = Image.new("RGB", (sw, sh), (10, 14, 21))
    d = ImageDraw.Draw(sheet)

    f_head = _load_pil_font(15, bold=True)
    f_lbl = _load_pil_font(11, bold=True)
    title = "ATTACK_NM_TU_BI_3 RECOVERY PROOF (f04..f27): Wide Finishing Cleave (f00..f17) -> Smooth SLERP into combat_idle_saber (f18..f27)"
    tb = d.textbbox((0, 0), title, font=f_head)
    d.text(((sw - (tb[2] - tb[0])) // 2, 8), title, font=f_head, fill=(248, 212, 98))

    for i, it in enumerate(items[:6]):
        x = pad + i * (pw + pad)
        y = head_h + pad
        sheet.paste(Image.open(it["png"]).convert("RGB"), (x, y))
        d.rectangle([x - 1, y - 1, x + pw, y + ph], outline=(78, 94, 120), width=1)
        d.text((x + 6, y + ph + 4), it["caption"], font=f_lbl, fill=(235, 242, 252))

    rec_out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(rec_out, optimize=True)
    print(f"[REC_PROOF_OK] Wrote {rec_out} ({rec_out.stat().st_size / 1024:.1f} KB)")


def stitch_roar_sheet(work_dir: Path, roar_out: Path) -> None:
    from PIL import Image, ImageDraw  # type: ignore

    items = json.loads((work_dir / "proof_panels" / "roar054_panels_manifest.json").read_text(encoding="utf-8"))
    cols, rows = 4, 1
    pw, ph = 380, 320
    pad = 8
    head_h = 36
    lbl_h = 22
    sw = pad * (cols + 1) + pw * cols
    sh = head_h + pad * (rows + 1) + (ph + lbl_h) * rows
    sheet = Image.new("RGB", (sw, sh), (10, 14, 21))
    d = ImageDraw.Draw(sheet)

    f_head = _load_pil_font(15, bold=True)
    f_lbl = _load_pil_font(11, bold=True)
    title = "SKILL_NM_TU_BI_ROAR (gl_skill_single_054, 50f @ 24fps): Start -> Gather -> Peak Roar -> Return to combat_idle_saber"
    tb = d.textbbox((0, 0), title, font=f_head)
    d.text(((sw - (tb[2] - tb[0])) // 2, 8), title, font=f_head, fill=(248, 212, 98))

    for i, it in enumerate(items[:4]):
        x = pad + i * (pw + pad)
        y = head_h + pad
        sheet.paste(Image.open(it["png"]).convert("RGB"), (x, y))
        d.rectangle([x - 1, y - 1, x + pw, y + ph], outline=(78, 94, 120), width=1)
        d.text((x + 6, y + ph + 4), it["caption"], font=f_lbl, fill=(235, 242, 252))

    roar_out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(roar_out, optimize=True)
    print(f"[ROAR_PROOF_OK] Wrote {roar_out} ({roar_out.stat().st_size / 1024:.1f} KB)")


def run_stage_blender(args: argparse.Namespace) -> None:
    cmd = [
        str(args.blender_exe),
        "-b",
        "--factory-startup",
        "--python-exit-code",
        "1",
        "-P",
        str(Path(__file__).resolve()),
        "--",
        "--blender-worker",
        "--work-dir",
        str(args.work_dir),
        "--weapon-out",
        str(args.weapon_out),
        "--anim-pack-out",
        str(args.anim_pack_out),
    ]
    if args.proof_only:
        cmd.append("--proof-only")
    if args.anim_only:
        cmd.append("--anim-only")
    print("[STAGE 2] Launching Blender 5.2 worker...")
    proc = subprocess.run(cmd, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"Blender worker failed with rc={proc.returncode}")


def parse_args(argv: list[str]) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Pack Nhien Moc Tu Bi Dao modular saber GLB + 12-clip shared anim pack.")
    p.add_argument("--bundles-dir", type=Path, default=DEFAULT_BUNDLES_DIR)
    p.add_argument("--unity-exe", type=Path, default=DEFAULT_UNITY_EXE)
    p.add_argument("--blender-exe", type=Path, default=DEFAULT_BLENDER_EXE)
    p.add_argument("--unity-project", type=Path, default=DEFAULT_UNITY_PROJECT)
    p.add_argument("--work-dir", type=Path, default=DEFAULT_WORK_DIR)
    p.add_argument("--weapon-out", type=Path, default=WEAPON_OUT_PATH)
    p.add_argument("--anim-pack-out", type=Path, default=ANIM_PACK_OUT_PATH)
    p.add_argument("--proof-out", type=Path, default=DEFAULT_PROOF_PATH)
    p.add_argument("--progression-proof-out", type=Path, default=DEFAULT_PROGRESSION_PROOF_PATH)
    p.add_argument("--recovery-proof-out", type=Path, default=DEFAULT_RECOVERY_PROOF_PATH)
    p.add_argument("--roar-proof-out", type=Path, default=DEFAULT_ROAR_PROOF_PATH)
    p.add_argument("--skip-unity", action="store_true")
    p.add_argument("--anim-only", action="store_true")
    p.add_argument("--proof-only", action="store_true")
    p.add_argument("--blender-worker", action="store_true")
    return p.parse_args(argv)


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    args = parse_args(argv)
    if args.blender_worker:
        _run_blender_worker(args)
        return

    if not args.proof_only and not args.skip_unity:
        if not args.anim_only:
            extract_raw_wp3001a_from_bundle(args.bundles_dir, args.work_dir)
        run_stage_unity(args.bundles_dir, args.work_dir, args.unity_exe, args.unity_project)

    run_stage_blender(args)
    stitch_proof_sheet(args.work_dir, args.proof_out)
    stitch_progression_sheet(args.work_dir, args.progression_proof_out)
    stitch_recovery_sheet(args.work_dir, args.recovery_proof_out)
    stitch_roar_sheet(args.work_dir, args.roar_proof_out)

    print("\n=== FINAL VERIFICATION ===")
    for label, fp, cap in (
        ("wp3001a_saber.glb", args.weapon_out, MAX_WEAPON_BYTES),
        ("hero_anim_thieu_lam_dao.glb", args.anim_pack_out, MAX_ANIM_PACK_BYTES),
    ):
        sz = fp.stat().st_size
        magic = fp.read_bytes()[:4]
        assert magic == b"glTF", f"Invalid GLB magic in {fp}"
        assert sz <= cap, f"Oversized {label}: {sz} > {cap}"
        print(f"  [PASS] {label:32s}: {sz / 1024:6.1f} KB <= {cap / 1024:.0f} KB  ({fp})")
    bbox_p = args.work_dir / "wp3001a_bbox.json"
    if bbox_p.is_file():
        print("  [BBOX]", bbox_p.read_text(encoding="utf-8"))
    print(f"  [PASS] Proof sheet: {args.proof_out} ({args.proof_out.stat().st_size / 1024:.1f} KB)")
    print(f"  [PASS] Progression: {args.progression_proof_out} ({args.progression_proof_out.stat().st_size / 1024:.1f} KB)")
    print(f"  [PASS] Recovery:    {args.recovery_proof_out} ({args.recovery_proof_out.stat().st_size / 1024:.1f} KB)")
    print(f"  [PASS] Roar 054:    {args.roar_proof_out} ({args.roar_proof_out.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
