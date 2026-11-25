"""Repeatable exporter for Thieu Lam #2 (Vi Da Phuc Ma Con) modular staff GLB
and shared bone-only Hero staff animation pack GLB (ba026 + dd001 compatible).

Strictly read-only against AssetBundles/character, AssetBundles/animation, and
base hero GLBs (public/assets/ws3d/actors/vo_mon_nam_ba026.glb & vo_mon_nu_dd001.glb).

Outputs:
  1. public/assets/ws3d/weapons/wp4002a_staff.glb (<= 500 KB)
     - Authentic wp4002a (Thien Co Kim Bong) mesh + 512x512 wp4002_D diffuse PNG,
       pre-aligned to ha_Hand_R identity frame matching Unity 6.3 preview 1:1.
  2. public/assets/ws3d/actors/anims/hero_anim_thieu_lam_con.glb (<= 1.2 MB)
     - Shared bone-only animation pack (8 clips, 24 FPS combat / 12 FPS idle,
       rotation-only child tracks + Bip001 Pelvis relative translation so it binds
       identically to both vo_mon_nam_ba026.glb and vo_mon_nu_dd001.glb):
       * combat_idle_staff
       * attack_vd_dinh_giang_1, attack_vd_dinh_giang_2, attack_vd_dinh_giang_3
       * skill_vd_hoanh_tao
       * skill_vd_lac_tinh (zero XZ drift, preserves natural +3.50m Y leap arc)
       * skill_vd_dat_ma_spin_stand_loop (pure propeller spin, 0 jump-slam frames)
       * skill_vd_dat_ma_spin_move_loop (true bone-spliced run legs + spin upper body,
         exact same 1.000s cycle & upper-body spin phase, 0 jump-slam frames)
  3. Proof contact sheet (scratch/vida_rig_splice_proof.png) verifying:
     - wp4002a identity mount on ha_Hand_R for both male ba026 & female dd001
     - All attack/skill poses + 4 stride phases of bone-spliced spin_move_loop.

Usage:
  python scripts/proto/pack_vi_da_staff_assets.py
"""

from __future__ import annotations

import argparse
import io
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
DEFAULT_WORK_DIR = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "_vi_da_rig_work"

ACTORS_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "actors"
WEAPON_OUT_PATH = REPO_ROOT / "public" / "assets" / "ws3d" / "weapons" / "wp4002a_staff.glb"
ANIM_PACK_OUT_PATH = ACTORS_DIR / "anims" / "hero_anim_thieu_lam_con.glb"
DEFAULT_PROOF_PATH = Path(
    os.environ.get(
        "VIDA_RIG_PROOF_OUT",
        r"C:\Users\hnkm0\.gemini\antigravity\brain\964573dc-73b5-4539-ba34-7efdb8856add\scratch\vida_rig_splice_proof.png",
    )
)

FPS = 24
MAX_WEAPON_BYTES = 500 * 1024
MAX_ANIM_PACK_BYTES = 1200 * 1024

# Canonical 8 clips and exact frame timings (24 FPS combat, 12 FPS idle)
CLIP_TIMING_TABLE: tuple[dict[str, Any], ...] = (
    {
        "action": "combat_idle_staff",
        "source": "fight_both_idle001",
        "fps": 12,
        "frames": 37,
        "durationSec": 3.000,
        "loop": True,
    },
    {
        "action": "attack_vd_dinh_giang_1",
        "source": "gl_skill_both_006 [f12..f29]",
        "fps": 24,
        "frames": 18,
        "durationSec": round(17 / 24.0, 4),
        "contactFrame": 10,
        "chainStartFrame": 0,
        "chainFollowThroughFrame": 12,
        "loop": False,
    },
    {
        "action": "attack_vd_dinh_giang_2",
        "source": "gl_skill_both_006 [f24..f39]",
        "fps": 24,
        "frames": 16,
        "durationSec": round(15 / 24.0, 4),
        "contactFrame": 8,
        "chainStartFrame": 2,
        "chainFollowThroughFrame": 11,
        "loop": False,
    },
    {
        "action": "attack_vd_dinh_giang_3",
        "source": "gl_skill_both_006 [f33..f64]",
        "fps": 24,
        "frames": 32,
        "durationSec": round(31 / 24.0, 4),
        "contactFrame": 8,
        "chainStartFrame": 2,
        "chainFollowThroughFrame": 14,
        "loop": False,
    },
    {
        "action": "skill_vd_hoanh_tao",
        "source": "gl_skill_both_009 [f00..f56]",
        "fps": 24,
        "frames": 57,
        "durationSec": round(56 / 24.0, 4),
        "firstContactFrame": 12,
        "contactFrame": 32,
        "finalSweepFrame": 52,
        "loop": False,
    },
    {
        "action": "skill_vd_lac_tinh",
        "source": "skill_MA0507_b01 [f18..f34 -> f49..f62] + gl_skill_both_011 [f80..f90 -> f97..f104] (pole-vault -> grounded slam -> upright stance)",
        "fps": 24,
        "frames": 48,
        "durationSec": round(47 / 24.0, 4),
        "takeoffFrame": 18,
        "takeoffDelaySec": round(18 / 24.0, 4),
        "apexFrame": 24,
        "landFrame": 34,
        "landDelaySec": round(34 / 24.0, 4),
        "loop": False,
    },
    {
        "action": "skill_vd_dat_ma_spin_stand_loop",
        "source": "gl_skill_both_011 [f42..f58 + f50..f58, 0 slam frames]",
        "fps": 24,
        "frames": 25,
        "durationSec": 1.000,
        "loop": True,
    },
    {
        "action": "skill_vd_dat_ma_spin_move_loop",
        "source": "BONE-SPLICED (ba026 run lower body + 011 spin upper body, 0 slam frames)",
        "fps": 24,
        "frames": 25,
        "durationSec": 1.000,
        "loop": True,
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
# STAGE 1A: EXTRACT RAW WP4002A MESH + DIFFUSE PNG VIA UNITYPY (READ-ONLY)
# ============================================================================

def extract_raw_wp4002a_from_bundle(bundles_dir: Path, work_dir: Path) -> tuple[Path, Path]:
    up_path = resolve_unitypy_site_packages()
    if up_path and up_path not in sys.path:
        sys.path.insert(0, up_path)
    import UnityPy  # type: ignore
    from PIL import Image  # type: ignore

    work_dir.mkdir(parents=True, exist_ok=True)
    obj_out = work_dir / "raw_wp4002a.obj"
    tex_out = work_dir / "wp4002_D_512.png"

    print(f"[STAGE 1A] Extracting wp4002a mesh & wp4002_D diffuse from {bundles_dir / 'character'}...")
    env = UnityPy.load(str(bundles_dir / "character"))
    mesh_written = False
    tex_written = False

    for obj in env.objects:
        tname = obj.type.name
        if tname == "Mesh" and not mesh_written:
            d = obj.read()
            if (getattr(d, "m_Name", "") or "").lower() == "wp4002a":
                obj_txt = d.export()
                obj_out.write_text(obj_txt, encoding="utf-8")
                v_cnt = sum(1 for ln in obj_txt.splitlines() if ln.startswith("v "))
                f_cnt = sum(1 for ln in obj_txt.splitlines() if ln.startswith("f "))
                print(f"  [OK] Extracted wp4002a OBJ ({v_cnt} verts, {f_cnt} tris) -> {obj_out}")
                mesh_written = True
        elif tname == "Texture2D" and not tex_written:
            d = obj.read()
            if (getattr(d, "m_Name", "") or "").lower() == "wp4002_d":
                img = d.image.convert("RGBA")
                img_512 = img.resize((512, 512), Image.Resampling.LANCZOS)
                q_img = img_512.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
                q_img.save(tex_out, format="PNG", optimize=True)
                print(f"  [OK] Extracted wp4002_D 512x512 PNG ({tex_out.stat().st_size / 1024:.1f} KB) -> {tex_out}")
                tex_written = True
        if mesh_written and tex_written:
            break

    if not mesh_written:
        raise RuntimeError("Mesh 'wp4002a' not found in AssetBundles/character")
    if not tex_written:
        raise RuntimeError("Texture2D 'wp4002_D' not found in AssetBundles/character")
    return obj_out, tex_out


# ============================================================================
# STAGE 1B: UNITY 6.3 BATCH BAKER (7 SOURCE STAFF CLIPS + HA_HAND_R CALIB)
# ============================================================================

UNITY_CS_TEMPLATE = r"""// Auto-generated by scripts/proto/pack_vi_da_staff_assets.py (read-only AssetBundles).
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

public static class BakeViDaStaffAnims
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

    private static string WorkDir => Path.GetFullPath(ResolveArg("-vidaWorkDir", "VIDA_RIG_WORK_DIR"));
    private static string BundlesDir => Path.GetFullPath(ResolveArg("-wuxiaBundlesDir", "WUXIA_BUNDLES_DIR"));
    private static string FlagPath => Path.Combine(WorkDir, "bake_vida.flag");
    private static string DonePath => Path.Combine(WorkDir, "bake_vida.done");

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
            SessionState.EraseBool("bake_vida.exiting");
            SessionState.SetInt("bake_vida.exitCode", 0);
            _started = false; _exiting = false; _editWaitTicks = 0;
            File.WriteAllText(FlagPath, "vida");
            EditorApplication.isPlaying = true;
        }
        catch (Exception e)
        {
            Debug.LogError("BAKE_VIDA_START_FAIL " + e);
            try { File.WriteAllText(DonePath, "1"); } catch { }
            EditorApplication.Exit(1);
        }
    }

    [InitializeOnLoad]
    public static class ViDaWatcher
    {
        static ViDaWatcher() { EditorApplication.update += Tick; }
    }

    private static void Tick()
    {
        if (!Application.isBatchMode) return;
        string wd = ResolveArg("-vidaWorkDir", "VIDA_RIG_WORK_DIR");
        if (string.IsNullOrEmpty(wd)) return;
        string fp = Path.Combine(Path.GetFullPath(wd), "bake_vida.flag");
        if (!File.Exists(fp)) return;

        if (SessionState.GetBool("bake_vida.exiting", false) || _exiting)
        {
            if (EditorApplication.isPlaying || EditorApplication.isPlayingOrWillChangePlaymode) return;
            if (++_editWaitTicks < 2) return;
            int code = SessionState.GetInt("bake_vida.exitCode", _exitCode);
            try { if (File.Exists(fp)) File.Delete(fp); } catch { }
            SessionState.EraseBool("bake_vida.exiting");
            SessionState.EraseInt("bake_vida.exitCode");
            File.WriteAllText(DonePath, code.ToString(Inv));
            EditorApplication.Exit(code);
            return;
        }

        if (!EditorApplication.isPlaying || _started) return;
        _started = true;
        int exitCode = 0;
        try { Execute(); }
        catch (Exception e) { exitCode = 1; Debug.LogError("BAKE_VIDA_FATAL " + e); }

        _exitCode = exitCode;
        _exiting = true;
        SessionState.SetBool("bake_vida.exiting", true);
        SessionState.SetInt("bake_vida.exitCode", exitCode);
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
            action = "combat_idle_staff", frames = 37, sampleFps = 12f, isLoop = true, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "fight_both_idle001", timelineStart = 0.000f, clipOffset = 0.000f } },
        },
        new ClipReq {
            action = "attack_vd_dinh_giang_1", frames = 18, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_both_006", timelineStart = 0.000f, clipOffset = 12f / 24f } },
        },
        new ClipReq {
            action = "attack_vd_dinh_giang_2", frames = 16, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_both_006", timelineStart = 0.000f, clipOffset = 24f / 24f } },
        },
        new ClipReq {
            action = "attack_vd_dinh_giang_3", frames = 32, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_both_006", timelineStart = 0.000f, clipOffset = 33f / 24f } },
        },
        new ClipReq {
            action = "skill_vd_hoanh_tao", frames = 57, sampleFps = 24f, isLoop = false, blendSec = 0f,
            segments = new[] { new SegmentDef { clipStem = "gl_skill_both_009", timelineStart = 0.000f, clipOffset = 0.000f } },
        },
        // Upgraded LP-C pole-vault -> inverted handstand -> high forward leap -> FULL GROUND SLAM to y=0 -> upright recovery (48f = 1.958s)
        new ClipReq {
            action = "skill_vd_lac_tinh", frames = 48, sampleFps = 24f, isLoop = false, blendSec = 0.125f,
            segments = new[] {
                new SegmentDef { clipStem = "skill_MA0507_b01", timelineStart = 0.000f, clipOffset = 18f / 24f },
                new SegmentDef { clipStem = "skill_MA0507_b01", timelineStart = 16f / 24f, clipOffset = 49f / 24f },
                new SegmentDef { clipStem = "gl_skill_both_011", timelineStart = 29f / 24f, clipOffset = 80f / 24f },
                new SegmentDef { clipStem = "gl_skill_both_011", timelineStart = 39f / 24f, clipOffset = 97f / 24f },
            },
        },
        // Pure steady-state 360 propeller spin (3 full revolutions = 24 intervals = 1.000s, strictly f42..f58 + f50..f58, 0 slam frames!)
        new ClipReq {
            action = "skill_vd_dat_ma_spin_stand_loop", frames = 25, sampleFps = 24f, isLoop = true, blendSec = 0.08f,
            segments = new[] {
                new SegmentDef { clipStem = "gl_skill_both_011", timelineStart = 0.000f, clipOffset = 42f / 24f },
                new SegmentDef { clipStem = "gl_skill_both_011", timelineStart = 16f / 24f, clipOffset = 50f / 24f },
            },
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
                    loadedClips[seg.clipStem] = FindClip(animBundle, seg.clipStem);

        var prefab = charBundle.LoadAsset<GameObject>("assets/character/b/ba026/prefab/ba026.prefab");
        if (prefab == null) throw new InvalidOperationException("Missing ba026 prefab");
        var root = UnityEngine.Object.Instantiate(prefab);
        root.name = "ba026_vida_donor";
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

        // Write exact calibration JSON for ha_Hand_R and wp4002a child mesh offset
        var haR = FindNamedBone(allTransforms, "ha_Hand_R");
        var rHand = FindNamedBone(allTransforms, "Bip001 R Hand");
        var wpPf = charBundle.LoadAsset<GameObject>("assets/character/weapon/wp4/wp4002/prefab/wp4002a.prefab");
        var wpGo = UnityEngine.Object.Instantiate(wpPf);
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
        File.WriteAllText(Path.Combine(WorkDir, "wp4002a_calib.json"), calibSb.ToString(), Encoding.UTF8);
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
            Debug.Log("BAKE_VIDA_CLIP " + req.action + " (" + req.frames + "f @ " + req.sampleFps + "fps)");
        }

        RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);
        string outPath = Path.Combine(WorkDir, "raw_vi_da_anims.glb");
        ExportSkeletonClipsGlb(root, allTransforms, baked, outPath);
        Debug.Log("BAKE_VIDA_WRITTEN " + outPath);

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
        var graph = PlayableGraph.Create("ViDa_" + req.action);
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
                if (k < n)
                {
                    CaptureFrame(allTransforms, framePos, frameRot, k);
                    if (req.action == "skill_vd_lac_tinh" && pelvisT != null)
                    {
                        var lf = FindNamedBone(allTransforms, "Bip001 L Foot");
                        var rf = FindNamedBone(allTransforms, "Bip001 R Foot");
                        var hr = FindNamedBone(allTransforms, "ha_Hand_R");
                        float minFY = Mathf.Min(lf != null ? lf.position.y : 0f, rf != null ? rf.position.y : 0f);
                        Debug.Log(string.Format(Inv, "LAC_TINH_TRACE f{0:D2} t={1:F3}s pelvY={2:F3} minFootY={3:F3} haRY={4:F3}",
                            k, k / fps, pelvisT.position.y, minFY, hr != null ? hr.position.y : 0f));
                    }
                }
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

        float b = req.blendSec;
        if (active > 0 && b > 0.001f && (t - req.segments[active].timelineStart) < b)
        {
            float w = Mathf.Clamp01((t - req.segments[active].timelineStart) / b);
            int prev = active - 1;
            float tPrev = Mathf.Clamp((t - req.segments[prev].timelineStart) + req.segments[prev].clipOffset, 0f, clips[prev].length);
            float tCurr = Mathf.Clamp((t - req.segments[active].timelineStart) + req.segments[active].clipOffset, 0f, clips[active].length);
            playables[prev].SetTime(tPrev);
            playables[active].SetTime(tCurr);
            mixer.SetInputWeight(prev, 1f - w);
            mixer.SetInputWeight(active, w);
        }
        else
        {
            float rawT = (t - req.segments[active].timelineStart) + req.segments[active].clipOffset;
            float tCurr = (req.isLoop && segCount == 1 && clips[active].length > 0.01f)
                ? Mathf.Repeat(rawT, clips[active].length)
                : Mathf.Clamp(rawT, 0f, clips[active].length);
            playables[active].SetTime(tCurr);
            mixer.SetInputWeight(active, 1f);
        }

        graph.Evaluate(0f);

        // Zero horizontal XZ drift on Pelvis while preserving full natural Y leap height!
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
        json.Append("{\"asset\":{\"version\":\"2.0\",\"generator\":\"BakeViDaStaffAnims\"},\"scene\":0,\"scenes\":[{\"nodes\":[").Append(rootIdx).Append("]}],");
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
    (editor_dir / "BakeViDaStaffAnims.cs").write_text(UNITY_CS_TEMPLATE, encoding="ascii")

    log_path = work_dir / "bake_vida.log"
    done_path = work_dir / "bake_vida.done"
    if done_path.is_file():
        done_path.unlink()

    cmd = [
        str(unity_exe),
        "-batchmode",
        "-nographics",
        "-projectPath",
        str(unity_project),
        "-executeMethod",
        "BakeViDaStaffAnims.RunFromCli",
        "-wuxiaBundlesDir",
        str(bundles_dir),
        "-vidaWorkDir",
        str(work_dir),
        "-logFile",
        str(log_path),
    ]
    print(f"[STAGE 1B] Launching Unity 6.3 baker for 7 staff clips + wp4002a calibration...")
    proc = subprocess.run(cmd, check=False)
    done_code = done_path.read_text(encoding="utf-8").strip() if done_path.is_file() else "missing"
    print(f"[STAGE 1B] Unity exited rc={proc.returncode} done={done_code}")
    if proc.returncode != 0 or done_code != "0":
        tail = "\n".join(log_path.read_text(encoding="utf-8", errors="replace").splitlines()[-40:]) if log_path.is_file() else ""
        raise RuntimeError(f"Unity Vi Da bake failed (rc={proc.returncode}, done={done_code}):\n{tail}")


# ============================================================================
# GLB POST-PROCESSOR: BONE-ONLY SANITIZER & TIME-ACCESSOR DEDUPLICATOR
# ============================================================================

def _prune_anim_pack_glb_in_place(glb_path: Path) -> dict[str, Any]:
    """Post-process the Blender-exported shared hero staff anim pack GLB:
    1. Keep ONLY `.rotation` channels on skeleton bones + `.translation` ONLY on `Bip001 Pelvis`
       (never `Bip001.translation`, never child bone `.translation`, never `.scale`!)
       so the shared pack binds identically to both ba026 (male) and dd001 (female) with zero distortion.
    2. Strip any dummy meshes/materials/skins/images so the pack is 100% pure lightweight bone tracks.
    3. Deduplicate identical SCALAR float time-input accessors & compact buffers tightly.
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

    # Filter animation channels: rotation on any skeleton bone; translation ONLY on Bip001 Pelvis!
    # Also downsample slow combat_idle_staff (73f -> 37f @ 12fps, exact 3.000s preserved) for compact size.
    acc_data_overrides: dict[int, tuple[bytes, int]] = {}
    for anim in gltf.get("animations", []):
        kept_channels = []
        old_samplers = anim.get("samplers", [])
        new_samplers = []
        samp_remap: dict[int, int] = {}
        is_slow_idle = anim.get("name", "") == "combat_idle_staff"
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

    # Strip material/image/texture bloat (keep tiny 1-tri skeleton skin so both Three.js & Blender load as Armature)
    for k in ("materials", "textures", "images", "samplers"):
        gltf.pop(k, None)
    for m in gltf.get("meshes", []):
        for prim in m.get("primitives", []):
            prim.pop("material", None)

    # Rebuild compact deduplicated binary buffer & accessors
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
        for ch in anim["channels"]:
            if ch["target"]["path"] == "translation":
                t_bones.append(old_nodes[ch["target"]["node"]].get("name", ""))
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
        }
    return {"bytes": total_len, "kb": round(total_len / 1024.0, 1), "clips": clip_summary}


# ============================================================================
# STAGE 2: BLENDER 5.2 WORKER (WEAPON ALIGN + 8-CLIP BONE-SPLICED PACK + PROOF)
# ============================================================================

def _run_blender_worker(args: argparse.Namespace) -> None:
    import bpy  # type: ignore
    from mathutils import Euler, Matrix, Quaternion, Vector  # type: ignore

    work_dir = Path(args.work_dir)
    ba026_glb = ACTORS_DIR / "vo_mon_nam_ba026.glb"
    dd001_glb = ACTORS_DIR / "vo_mon_nu_dd001.glb"
    raw_anims_glb = work_dir / "raw_vi_da_anims.glb"
    raw_wp_obj = work_dir / "raw_wp4002a.obj"
    wp_tex_png = work_dir / "wp4002_D_512.png"
    calib_json = work_dir / "wp4002a_calib.json"
    weapon_out = Path(args.weapon_out)
    anim_pack_out = Path(args.anim_pack_out)
    proof_out = Path(args.proof_out)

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
        # glTF column-major 4x4 -> Blender row-major Matrix
        return Matrix((
            (arr[0], arr[4], arr[8], arr[12]),
            (arr[1], arr[5], arr[9], arr[13]),
            (arr[2], arr[6], arr[10], arr[14]),
            (arr[3], arr[7], arr[11], arr[15]),
        ))

    # Conversion between glTF Y-up (+X right, +Y up, +Z forward) and Blender Z-up (+X right, -Y forward, +Z up)
    # glTF (x, y, z) -> Blender (x, -z, y)
    M_GLTF_TO_BL = Matrix((
        (1.0, 0.0, 0.0, 0.0),
        (0.0, 0.0, -1.0, 0.0),
        (0.0, 1.0, 0.0, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    ))
    M_BL_TO_GLTF = M_GLTF_TO_BL.inverted()

    # ------------------------------------------------------------------------
    # STEP 2A: EXPORT public/assets/ws3d/weapons/wp4002a_staff.glb
    # ------------------------------------------------------------------------
    if not args.proof_only:
        print("\n[STAGE 2A] Building ha_Hand_R-calibrated public/assets/ws3d/weapons/wp4002a_staff.glb...")
        calib = json.loads(calib_json.read_text(encoding="utf-8-sig"))
        m_mesh_in_rhand_gltf = col_major_to_mat(calib["mMeshInRHandGltf"])

        # Measure exact glTF relationship between Bip001 R Hand and ha_Hand_R inside vo_mon_nam_ba026.glb
        # directly from the raw GLB JSON node transform (guaranteed 1:1 with Three.js GLTFLoader!).
        raw_ba = ba026_glb.read_bytes()
        jlen = struct.unpack_from("<I", raw_ba, 12)[0]
        ba_gltf = json.loads(raw_ba[20 : 20 + jlen].decode("utf-8"))
        ha_r_node = next(n for n in ba_gltf["nodes"] if n.get("name") == "ha_Hand_R")
        ht = ha_r_node.get("translation", [0.0, 0.0, 0.0])
        hr = ha_r_node.get("rotation", [0.0, 0.0, 0.0, 1.0])
        # glTF quat is (x, y, z, w); Blender Quaternion takes (w, x, y, z)
        m_glb_har_in_rhand_gltf = Matrix.Translation(Vector(ht)) @ Quaternion((hr[3], hr[0], hr[1], hr[2])).to_matrix().to_4x4()

        # Exact rigid transform of wp4002a mesh inside ba026.glb's ha_Hand_R node (glTF space)!
        m_mesh_in_glb_har_gltf = m_glb_har_in_rhand_gltf.inverted() @ m_mesh_in_rhand_gltf

        # UnityPy OBJ export flips X relative to Unity's left-handed coords: OBJ_v = (-u.x, u.y, u.z).
        # Meanwhile Unity -> glTF flips Z: glTF_v = (u.x, u.y, -u.z) = (-OBJ_v.x, OBJ_v.y, -OBJ_v.z) (180 deg around Y!).
        # Apply exact vertex transform directly into Blender Z-up coordinates!
        m_obj_to_gltf_local = Matrix((
            (-1.0, 0.0, 0.0, 0.0),
            (0.0, 1.0, 0.0, 0.0),
            (0.0, 0.0, -1.0, 0.0),
            (0.0, 0.0, 0.0, 1.0),
        ))
        m_final_gltf = m_mesh_in_glb_har_gltf @ m_obj_to_gltf_local
        m_final_bl = M_GLTF_TO_BL @ m_final_gltf

        bpy.ops.wm.read_factory_settings(use_empty=True)
        # Parse OBJ directly so we control exact winding, UVs, and vertex transform with zero importer surprises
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
                    # Both Unity->OBJ (-X) and Unity->glTF (-Z) reverse handedness once, so OBJ->glTF (-X,-Z) has det=+1 (same winding!)
                    faces_v.append((v_ids[0], v_ids[k], v_ids[k + 1]))
                    faces_vt.append((vt_ids[0], vt_ids[k], vt_ids[k + 1]))

        transformed_verts = [m_final_bl @ v for v in verts_raw]
        me = bpy.data.meshes.new("wp4002a_staff_mesh")
        me.from_pydata(transformed_verts, [], faces_v)
        me.update()
        # Attach UVs
        uv_layer = me.uv_layers.new(name="UVMap")
        for poly_i, poly in enumerate(me.polygons):
            ft = faces_vt[poly_i]
            for li, loop_idx in enumerate(poly.loop_indices):
                u, v = uvs_raw[ft[li]] if ft[li] < len(uvs_raw) else (0.0, 0.0)
                uv_layer.data[loop_idx].uv = (u, v)
        # Smooth shading + valid normals
        for p in me.polygons:
            p.use_smooth = True
        me.update()

        obj = bpy.data.objects.new("wp4002a_staff", me)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = (0.0, 0.0, 0.0)
        obj.rotation_euler = (0.0, 0.0, 0.0)
        obj.scale = (1.0, 1.0, 1.0)

        # Build clean PBR material with packed 512x512 wp4002_D diffuse PNG
        mat = bpy.data.materials.new(name="wp4002_staff_mat")
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        img = bpy.data.images.load(str(wp_tex_png))
        img.pack()
        tex_node.image = img
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.55
        bsdf.inputs["Metallic"].default_value = 0.15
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
            raise RuntimeError(f"wp4002a_staff.glb oversized: {wsz} > {MAX_WEAPON_BYTES}")

        # --------------------------------------------------------------------
        # STEP 2B: BUILD SHARED HERO STAFF ANIM PACK GLB + BONE-SPLICED LOOP
        # --------------------------------------------------------------------
        print("\n[STAGE 2B] Building shared bone-only hero_anim_thieu_lam_con.glb (8 clips + bone-spliced move loop)...")
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = FPS

        # Import ba026 base hero GLB to get exact canonical skeleton & native `run` clip!
        bpy.ops.import_scene.gltf(filepath=str(ba026_glb))
        hero_arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
        hero_arm.name = "HeroStaffAnimRig"

        # Grab ba026's native `run` action before we strip meshes
        run_action = next((a for a in bpy.data.actions if a.name.split(".")[0].lower() == "run"), None)
        if run_action is None:
            raise RuntimeError("Missing 'run' action in vo_mon_nam_ba026.glb")

        # Keep only the Armature & remove heavy meshes; add 1-triangle skinned carrier so GLB preserves full Armature skin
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
        # Clear NLA tracks on hero_arm
        if hero_arm.animation_data:
            for trk in list(hero_arm.animation_data.nla_tracks):
                hero_arm.animation_data.nla_tracks.remove(trk)

        # Import Unity donor Vi Da staff clips (7 clips)
        existing_objs = set(bpy.data.objects)
        existing_acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=str(raw_anims_glb))
        donor_objs = [o for o in bpy.data.objects if o not in existing_objs]
        donor_arm = next((o for o in donor_objs if o.type == "ARMATURE"), None)
        donor_acts = [a for a in bpy.data.actions if a not in existing_acts]
        if donor_arm is None:
            raise RuntimeError("Missing donor Armature in raw_vi_da_anims.glb")

        # Build exact bone list shared across ba026 & dd001 (plus ba026 cloth bones that gracefully ignore on dd001)
        hero_bones = list(hero_arm.pose.bones)
        hero_bone_names = [pb.name for pb in hero_bones]
        # Compute rest world matrices for hero_arm (in armature local space)
        for pb in hero_bones:
            pb.rotation_mode = "QUATERNION"
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
            pb.scale = (1.0, 1.0, 1.0)
        bpy.context.view_layer.update()

        def reset_pose(arm: Any) -> None:
            for pb in arm.pose.bones:
                pb.rotation_mode = "QUATERNION"
                pb.location = (0.0, 0.0, 0.0)
                pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
                pb.scale = (1.0, 1.0, 1.0)

        def create_action_with_keyframes(
            name: str,
            n_frames: int,
            step_frames: int,
            pelvis_locs: list[Vector],
            bone_quats: dict[str, list[Quaternion]],
        ) -> Any:
            act = bpy.data.actions.new(name=name)
            set_action(hero_arm, act)
            slot = get_slot(act)
            # Keyframe Pelvis location & all animated bone quaternions cleanly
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
            # Force LINEAR interpolation so glTF export matches exact sampled frames cleanly
            for fc in collect_fcurves(act, slot):
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
                fc.update()
            return act

        # Helper to sample a donor action onto hero_arm via exact pose-bone world-space retargeting
        # (guaranteed identical orientation even if donor Armature root differs from hero_arm root!)
        donor_act_map: dict[str, Any] = {}
        for a in donor_acts:
            base = a.name.split(".")[0].strip()
            a.name = f"__donor_{base}"
            donor_act_map[base] = a

        # Wait: ensure donor_arm faces same +Z as hero_arm (ba026.glb has ActorRoot rotated 180 deg Y;
        # hero_arm's world rotation matches +Z facing! Compare donor_arm vs hero_arm at rest!)
        reset_pose(hero_arm)
        reset_pose(donor_arm)
        bpy.context.view_layer.update()

        # Build bone-to-bone rest rotation delta between donor_arm and hero_arm (local pose space!)
        # Actually, because both donor_arm and hero_arm come from the exact same Unity ba026.prefab
        # imported through Blender's identical glTF importer, check bone rest-space delta!
        # Using pose-space transfer: on frame k, sample donor_arm's bone local delta `pb_d.rotation_quaternion`
        # adjusted by rest-frame conjugation `R_rel = M_hero_rest_inv @ M_donor_rest`:
        # `M_hero_pose_local = R_rel @ M_donor_pose_local @ R_rel_inv` -> 100% invariant to root rotation or bone roll!
        bone_rest_rel: dict[str, Matrix] = {}
        for pb_h in hero_bones:
            pb_d = donor_arm.pose.bones.get(pb_h.name)
            if pb_d is None:
                continue
            # Local rest matrix relative to parent bone (or armature root for top bone)
            b_h = hero_arm.data.bones[pb_h.name]
            b_d = donor_arm.data.bones[pb_d.name]
            m_h = (b_h.parent.matrix_local.inverted() @ b_h.matrix_local) if b_h.parent else b_h.matrix_local.copy()
            m_d = (b_d.parent.matrix_local.inverted() @ b_d.matrix_local) if b_d.parent else b_d.matrix_local.copy()
            # Rotation-only conjugation from donor bone local space -> hero bone local space
            r_h = m_h.to_3x3().normalized()
            r_d = m_d.to_3x3().normalized()
            bone_rest_rel[pb_h.name] = (r_h.inverted() @ r_d).to_4x4()

        # Also compute exact coordinate transform for Bip001 Pelvis translation delta (donor Pelvis local -> hero Pelvis local)
        b_h_pelv = hero_arm.data.bones["Bip001 Pelvis"]
        b_d_pelv = donor_arm.data.bones["Bip001 Pelvis"]
        m_h_pelv_world = hero_arm.matrix_world @ b_h_pelv.matrix_local
        m_d_pelv_world = donor_arm.matrix_world @ b_d_pelv.matrix_local
        # World-space vertical/3D offset in Unity (+Z forward) vs Hero (+Z forward):
        # Measure both arms' forward axis via L Foot -> L Toe0 in world space!
        def get_rig_forward_yaw(arm: Any) -> float:
            bf = arm.data.bones.get("Bip001 L Foot")
            bt = arm.data.bones.get("Bip001 L Toe0")
            if bf and bt:
                v = (arm.matrix_world @ bt.head_local) - (arm.matrix_world @ bf.head_local)
                return math.atan2(v.x, v.y)
            return 0.0

        yaw_hero = get_rig_forward_yaw(hero_arm)
        yaw_donor = get_rig_forward_yaw(donor_arm)
        yaw_delta = yaw_hero - yaw_donor
        # Snap to nearest 90 deg (expected 0 or 180 deg)
        yaw_snap = round(yaw_delta / (math.pi * 0.5)) * (math.pi * 0.5)
        m_align_world = Matrix.Rotation(yaw_snap, 4, "Z")
        print(f"  [CALIB] rig forward yaw hero={math.degrees(yaw_hero):.1f}deg donor={math.degrees(yaw_donor):.1f}deg snap={math.degrees(yaw_snap):.1f}deg")

        # Sample each of the 7 donor clips into clean bone_quats + pelvis_locs on hero_arm
        def sample_donor_clip_to_hero(act_name: str, n_frames: int, src_fps: int) -> tuple[list[Vector], dict[str, list[Quaternion]]]:
            d_act = donor_act_map[act_name]
            set_action(donor_arm, d_act)
            # Determine donor frame range from action fcurves
            fcs = collect_fcurves(d_act, get_slot(d_act))
            min_f = min((kp.co.x for fc in fcs for kp in fc.keyframe_points), default=0.0)
            max_f = max((kp.co.x for fc in fcs for kp in fc.keyframe_points), default=float(n_frames - 1))

            # Measure donor rest pelvis world Z (up in Blender)
            reset_pose(donor_arm)
            bpy.context.view_layer.update()
            donor_rest_pelv_w = donor_arm.matrix_world @ donor_arm.pose.bones["Bip001 Pelvis"].head

            # Re-bind donor action
            set_action(donor_arm, d_act)
            pelvis_locs: list[Vector] = []
            bone_quats: dict[str, list[Quaternion]] = {bn: [] for bn in hero_bone_names if bn in bone_rest_rel}

            inv_hero_pelv_basis = (hero_arm.matrix_world @ hero_arm.data.bones["Bip001 Pelvis"].matrix_local).to_3x3().inverted()
            scale_ratio = hero_arm.scale.z / max(1e-5, donor_arm.scale.z)

            for k in range(n_frames):
                u = k / max(1, n_frames - 1)
                f_sample = min_f + u * (max_f - min_f)
                bpy.context.scene.frame_set(int(math.floor(f_sample)), subframe=f_sample - math.floor(f_sample))
                bpy.context.view_layer.update()

                # Compute world-space pelvis displacement relative to donor rest pelvis,
                # ZERO horizontal XY (Blender XY = glTF XZ!), keep pure vertical Z (glTF Y leap height)!
                dp_w = (donor_arm.matrix_world @ donor_arm.pose.bones["Bip001 Pelvis"].head) - donor_rest_pelv_w
                dp_aligned = Vector((0.0, 0.0, dp_w.z * scale_ratio))
                pelvis_local_delta = inv_hero_pelv_basis @ dp_aligned
                pelvis_locs.append(pelvis_local_delta)

                for bn in bone_quats:
                    pb_d = donor_arm.pose.bones[bn]
                    # Compute donor bone world rotation aligned to hero world, and local pose rotation
                    q_d = pb_d.rotation_quaternion.copy()
                    if bn == "Bip001 Pelvis":
                        # Align pelvis world orientation directly via m_align_world so facing matches +Z 100%!
                        m_d_w = m_align_world @ (donor_arm.matrix_world @ pb_d.matrix)
                        b_h = hero_arm.data.bones[bn]
                        m_parent_w = (hero_arm.matrix_world @ b_h.parent.matrix_local) if b_h.parent else hero_arm.matrix_world.copy()
                        m_rest_local = (b_h.parent.matrix_local.inverted() @ b_h.matrix_local) if b_h.parent else b_h.matrix_local.copy()
                        m_target_local = m_parent_w.inverted() @ m_d_w
                        m_pose_delta = m_rest_local.inverted() @ m_target_local
                        q_h = m_pose_delta.to_quaternion().normalized()
                    else:
                        # Child bones: conjugate donor pose rotation through exact bone_rest_rel
                        rel = bone_rest_rel[bn]
                        m_pose = rel @ q_d.to_matrix().to_4x4() @ rel.inverted()
                        q_h = m_pose.to_quaternion().normalized()
                    if k > 0 and bone_quats[bn][-1].dot(q_h) < 0.0:
                        q_h = -q_h
                    bone_quats[bn].append(q_h)

            return pelvis_locs, bone_quats

        # Build all 7 direct clips first
        built_actions: list[Any] = []
        spin_stand_pelvis: list[Vector] = []
        spin_stand_quats: dict[str, list[Quaternion]] = {}

        for spec in CLIP_TIMING_TABLE:
            aname = spec["action"]
            if aname == "skill_vd_dat_ma_spin_move_loop":
                continue
            nf = int(spec["frames"])
            sfps = int(spec["fps"])
            step_f = max(1, FPS // sfps)  # 2 for 12fps idle, 1 for 24fps combat
            plocs, bquats = sample_donor_clip_to_hero(aname, nf, sfps)
            # Prune nearly static bone channels (< 0.35 deg across clip) to keep GLB compact!
            active_quats: dict[str, list[Quaternion]] = {}
            ident = Quaternion((1.0, 0.0, 0.0, 0.0))
            for bn, qs in bquats.items():
                if bn == "Bip001":
                    continue
                if any(q.rotation_difference(ident).angle > math.radians(0.35) for q in qs):
                    active_quats[bn] = qs
            if aname == "skill_vd_dat_ma_spin_stand_loop":
                spin_stand_pelvis = plocs
                spin_stand_quats = bquats
            act = create_action_with_keyframes(aname, nf, step_f, plocs, active_quats)
            built_actions.append(act)
            print(f"  [CLIP] {aname:34s} {nf:2d}f @ {sfps:2d}fps ({len(active_quats):3d} rot bones)")

        # --------------------------------------------------------------------
        # STEP 2C: TRUE BONE-SPLICED `skill_vd_dat_ma_spin_move_loop` (25f = 1.000s)
        #   - Lower body (Bip001 Pelvis + L/R Thigh/Calf/Foot/Toe0 + lower coat/skirt):
        #     sampled from ba026's native `run` loop resampled smoothly across 0..1.000s (25f)!
        #   - Upper body (Bip001 Spine -> Spine1 -> Spine2 -> Neck -> Head ->
        #     L/R Clavicle/UpperArm/Forearm/Hand/Fingers + upper cloth):
        #     taken from `skill_vd_dat_ma_spin_stand_loop` at IDENTICAL frame index k (0..24),
        #     with EXACT World-Space Spine Orientation Compensation on `Bip001 Spine`
        #     so torso + spinning staff stay 100% upright & phase-locked to stand_loop!
        # --------------------------------------------------------------------
        print("  [SPLICE] Constructing World-Space Spine-Compensated skill_vd_dat_ma_spin_move_loop (25f = 1.000s)...")
        UPPER_ROOT_NAME = "Bip001 Spine"

        def is_upper_body_bone(bname: str) -> bool:
            b = hero_arm.data.bones.get(bname)
            while b is not None:
                if b.name == UPPER_ROOT_NAME:
                    return True
                b = b.parent
            return False

        # 1. Sample hero_arm's native `run` clip across 25 frames (0..1.000s, 1 full run cycle)
        run_fcs = collect_fcurves(run_action, get_slot(run_action))
        run_min_f = min((kp.co.x for fc in run_fcs for kp in fc.keyframe_points), default=0.0)
        run_max_f = max((kp.co.x for fc in run_fcs for kp in fc.keyframe_points), default=20.0)

        # Measure hero rest pelvis height
        reset_pose(hero_arm)
        bpy.context.view_layer.update()
        hero_rest_pelv_w = hero_arm.matrix_world @ hero_arm.pose.bones["Bip001 Pelvis"].head
        inv_hero_pelv_basis = (hero_arm.matrix_world @ hero_arm.data.bones["Bip001 Pelvis"].matrix_local).to_3x3().inverted()

        n_spin = 25
        run_pelv_locs: list[Vector] = []
        run_pelv_world_mats: list[Matrix] = []
        run_bone_quats: dict[str, list[Quaternion]] = {bn: [] for bn in hero_bone_names}

        set_action(hero_arm, run_action)
        for k in range(n_spin):
            u = k / float(n_spin - 1)
            f_run = run_min_f + u * (run_max_f - run_min_f)
            bpy.context.scene.frame_set(int(math.floor(f_run)), subframe=f_run - math.floor(f_run))
            bpy.context.view_layer.update()

            # Capture full vertical stride bounce from run (zero horizontal XY drift)
            dp_w = (hero_arm.matrix_world @ hero_arm.pose.bones["Bip001 Pelvis"].head) - hero_rest_pelv_w
            run_pelv_locs.append(inv_hero_pelv_basis @ Vector((0.0, 0.0, dp_w.z)))
            run_pelv_world_mats.append((hero_arm.matrix_world @ hero_arm.pose.bones["Bip001 Pelvis"].matrix).copy())
            for bn in hero_bone_names:
                q = hero_arm.pose.bones[bn].rotation_quaternion.copy().normalized()
                if k > 0 and run_bone_quats[bn][-1].dot(q) < 0.0:
                    q = -q
                run_bone_quats[bn].append(q)

        # 2. Sample desired World-Space orientation of `Bip001 Spine` from `skill_vd_dat_ma_spin_stand_loop`
        stand_act = next(a for a in built_actions if a.name == "skill_vd_dat_ma_spin_stand_loop")
        set_action(hero_arm, stand_act)
        stand_spine_world_mats: list[Matrix] = []
        for k in range(n_spin):
            bpy.context.scene.frame_set(k)
            bpy.context.view_layer.update()
            stand_spine_world_mats.append((hero_arm.matrix_world @ hero_arm.pose.bones[UPPER_ROOT_NAME].matrix).copy())

        # 3. Assemble spliced tracks frame-by-frame with World-Space Spine Orientation Compensation!
        b_spine = hero_arm.data.bones[UPPER_ROOT_NAME]
        m_spine_rest_local = b_spine.parent.matrix_local.inverted() @ b_spine.matrix_local
        spliced_quats: dict[str, list[Quaternion]] = {}

        for bn in hero_bone_names:
            if bn == "Bip001":
                continue
            qs: list[Quaternion] = []
            upper = is_upper_body_bone(bn)
            for k in range(n_spin):
                if bn == UPPER_ROOT_NAME:
                    # Exact world-space compensation: Q_world(Pelvis_run) * Q_local(Spine_spliced) == Q_world(Spine_stand)
                    m_target_local = run_pelv_world_mats[k].inverted() @ stand_spine_world_mats[k]
                    m_pose_delta = m_spine_rest_local.inverted() @ m_target_local
                    q = m_pose_delta.to_quaternion().normalized()
                elif upper:
                    q = spin_stand_quats[bn][k].copy() if bn in spin_stand_quats else Quaternion((1.0, 0.0, 0.0, 0.0))
                else:
                    q = run_bone_quats[bn][k].copy()
                if k > 0 and qs[-1].dot(q) < 0.0:
                    q = -q
                qs.append(q)
            # Enforce exact cyclic closure frame[last] == frame[0]
            q0 = qs[0]
            if qs[-1].dot(q0) < 0.0:
                q0 = -q0
            qs[-1] = q0
            if any(q.rotation_difference(Quaternion((1.0, 0.0, 0.0, 0.0))).angle > math.radians(0.35) for q in qs):
                spliced_quats[bn] = qs

        # Enforce exact cyclic closure on pelvis location too
        run_pelv_locs[-1] = run_pelv_locs[0].copy()
        move_act = create_action_with_keyframes("skill_vd_dat_ma_spin_move_loop", n_spin, 1, run_pelv_locs, spliced_quats)
        built_actions.append(move_act)
        print(f"  [CLIP] {'skill_vd_dat_ma_spin_move_loop':34s} {n_spin:2d}f @ 24fps ({len(spliced_quats):3d} rot bones, World-Space Spine compensated)")

        # Remove donor objects & all extraneous actions so ONLY our 8 clean clips export into NLA
        for o in donor_objs:
            if o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
        keep_set = set(built_actions)
        for a in list(bpy.data.actions):
            if a not in keep_set:
                bpy.data.actions.remove(a, do_unlink=True)
        # Ensure exact canonical names (no .001 suffixes)
        for act in built_actions:
            act.name = act.name.split(".")[0].strip()

        # Push all 8 actions as NLA tracks on hero_arm for glTF export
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

        # Post-process GLB: strip non-Pelvis translations, scales, dummy meshes, and deduplicate time accessors!
        stats = _prune_anim_pack_glb_in_place(anim_pack_out)
        print(f"  [OK] Compacted shared anim pack: {stats['kb']} KB (cap {MAX_ANIM_PACK_BYTES / 1024:.0f} KB)")
        for cname, cinfo in stats["clips"].items():
            print(f"       - {cname:34s}: {cinfo['frames']:2d}f, {cinfo['durationSec']:.3f}s, ch={cinfo['channels']:3d}, tBones={cinfo['translationBones']}")
        if stats["bytes"] > MAX_ANIM_PACK_BYTES:
            raise RuntimeError(f"hero_anim_thieu_lam_con.glb oversized: {stats['bytes']} > {MAX_ANIM_PACK_BYTES}")

    # ------------------------------------------------------------------------
    # STEP 2D: LIVE RE-IMPORT & EEVEE VISUAL PROOF PANELS (BOTH BA026 & DD001!)
    #   Literally imports the final shipped GLBs:
    #     - public/assets/ws3d/actors/vo_mon_nam_ba026.glb (and vo_mon_nu_dd001.glb)
    #     - public/assets/ws3d/weapons/wp4002a_staff.glb mounted at IDENTITY on ha_Hand_R!
    #     - public/assets/ws3d/actors/anims/hero_anim_thieu_lam_con.glb
    #   Renders 12 PNG panels -> host Python stitches scratch/vida_rig_splice_proof.png!
    # ------------------------------------------------------------------------
    print("\n[STAGE 2D] Rendering live re-import proof panels (ba026 + dd001 + wp4002a at IDENTITY on ha_Hand_R)...")

    panel_dir = work_dir / "proof_panels"
    panel_dir.mkdir(parents=True, exist_ok=True)

    def setup_scene_and_render_panels(hero_glb: Path, hero_tag: str, panels: list[tuple[str, int, str, tuple[float, float, float], tuple[float, float, float]]]) -> list[tuple[Path, str]]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = bpy.context.scene
        sc.render.fps = FPS
        sc.render.engine = "BLENDER_EEVEE"
        sc.render.resolution_x = 420
        sc.render.resolution_y = 340
        sc.render.film_transparent = False
        sc.view_settings.view_transform = "Standard"

        # Clean studio world background
        world = bpy.data.worlds.new("ProofWorld")
        sc.world = world
        world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        bg.inputs["Color"].default_value = (0.075, 0.095, 0.135, 1.0)
        bg.inputs["Strength"].default_value = 1.0

        # Floor disc with subtle ring
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=2.6, depth=0.04, location=(0.0, 0.0, -0.02))
        floor = bpy.context.active_object
        fmat = bpy.data.materials.new("FloorMat")
        fmat.use_nodes = True
        fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.145, 0.19, 1.0)
        fmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.85
        floor.data.materials.append(fmat)

        # Warm key + cool rim lights
        bpy.ops.object.light_add(type="SUN", location=(3.0, -3.5, 5.0))
        sun = bpy.context.active_object
        sun.data.energy = 3.2
        sun.rotation_euler = (math.radians(48), math.radians(12), math.radians(32))
        bpy.ops.object.light_add(type="AREA", location=(-2.6, 2.8, 3.0))
        rim = bpy.context.active_object
        rim.data.energy = 160.0
        rim.data.color = (0.72, 0.86, 1.0)
        rim.rotation_euler = (math.radians(65), 0.0, math.radians(220))

        # 1. Import shipped Hero GLB
        bpy.ops.import_scene.gltf(filepath=str(hero_glb))
        arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
        # Hide sword submesh (matching equippedWeaponType === 'spear_staff')
        for o in bpy.data.objects:
            if o.name == "hero_weapon_sword":
                o.hide_render = True
                o.hide_viewport = True

        ha_r_obj = bpy.data.objects.get("ha_Hand_R")
        if ha_r_obj is None:
            raise RuntimeError(f"Missing ha_Hand_R socket in {hero_glb}")

        # 2. Import shipped wp4002a_staff.glb and mount at STRICT IDENTITY (0,0,0) under ha_Hand_R!
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(weapon_out))
        wp_objs = [o for o in bpy.data.objects if o not in before]
        wp_roots = [o for o in wp_objs if o.parent is None]
        for wr in wp_roots:
            wr.parent = ha_r_obj
            wr.matrix_parent_inverse = Matrix.Identity(4)
            wr.location = (0.0, 0.0, 0.0)
            wr.rotation_euler = (0.0, 0.0, 0.0)
            wr.scale = (1.0, 1.0, 1.0)

        # 3. Import shipped hero_anim_thieu_lam_con.glb (shared anim pack!) and bind its actions onto hero Armature!
        before_a = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=str(anim_pack_out))
        pack_objs = [o for o in bpy.data.objects if o not in before_a]
        pack_acts = {a.name.split(".")[0].strip(): a for a in bpy.data.actions if a not in before_acts}
        for o in pack_objs:
            bpy.data.objects.remove(o, do_unlink=True)

        # Camera
        cam_data = bpy.data.cameras.new("ProofCam")
        cam_data.lens = 42.0
        cam_obj = bpy.data.objects.new("ProofCam", cam_data)
        sc.collection.objects.link(cam_obj)
        sc.camera = cam_obj

        rendered: list[tuple[Path, str]] = []
        for idx, (clip_name, frame_k, caption, cam_pos, cam_tgt) in enumerate(panels):
            act = pack_acts.get(clip_name)
            if act is None:
                raise RuntimeError(f"Missing clip '{clip_name}' in re-imported {anim_pack_out}! Got: {sorted(pack_acts.keys())}")
            # Bind action cleanly onto hero Armature (note: bind slot to hero_arm ID!)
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
            direction = Vector(cam_tgt) - cam_obj.location
            cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

            out_png = panel_dir / f"{hero_tag}_{idx:02d}_{clip_name}_f{frame_k:02d}.png"
            sc.render.filepath = str(out_png)
            bpy.ops.render.render(write_still=True)
            rendered.append((out_png, caption))
        return rendered

    # Camera: hero faces Blender -Y (= glTF +Z); hero's right is -X, so front-right 3/4 view is (-X, -Y, +Z)!
    cam_std = (-2.15, -2.55, 1.65)
    tgt_std = (0.0, 0.0, 0.95)
    cam_side = (2.75, -1.20, 1.35)
    cam_side_r = (-2.85, -0.85, 1.35)
    cam_leap = (-4.05, -3.95, 3.65)
    tgt_leap = (0.0, 0.0, 2.75)

    ba_panels = setup_scene_and_render_panels(
        ba026_glb,
        "ba026",
        [
            ("combat_idle_staff", 0, "ba026 · combat_idle_staff (wp4002a IDENTITY)", cam_std, tgt_std),
            ("attack_vd_dinh_giang_1", 10, "ba026 · dinh_giang_1 f10 (Hit 1 Contact)", cam_std, tgt_std),
            ("attack_vd_dinh_giang_3", 8, "ba026 · dinh_giang_3 f08 (Hit 3 Thrust)", cam_std, tgt_std),
            ("skill_vd_hoanh_tao", 32, "ba026 · skill_vd_hoanh_tao f32 (360 Spin)", cam_std, tgt_std),
            ("skill_vd_lac_tinh", 14, "ba026 · LP-C f14 (180 Handstand Vault)", cam_side_r, (0.0, 0.0, 1.25)),
            ("skill_vd_lac_tinh", 34, "ba026 · LP-C f34 (GROUND SLAM Y=0!)", cam_side_r, (0.0, 0.0, 0.85)),
            ("skill_vd_dat_ma_spin_stand_loop", 6, "ba026 · spin_stand_loop f06 (0 slam!)", cam_std, tgt_std),
            ("skill_vd_dat_ma_spin_move_loop", 0, "SPLICE move_loop f00 (0% stride)", cam_side, tgt_std),
            ("skill_vd_dat_ma_spin_move_loop", 6, "SPLICE move_loop f06 (25% stride)", cam_side, tgt_std),
            ("skill_vd_dat_ma_spin_move_loop", 12, "SPLICE move_loop f12 (50% stride)", cam_side, tgt_std),
            ("skill_vd_dat_ma_spin_move_loop", 18, "SPLICE move_loop f18 (75% stride)", cam_side, tgt_std),
        ],
    )
    lpc_panels = setup_scene_and_render_panels(
        ba026_glb,
        "lpc_prog",
        [
            ("skill_vd_lac_tinh", 2, "1. Plant Staff f02 (0.08s)", cam_side_r, (0.0, 0.0, 1.0)),
            ("skill_vd_lac_tinh", 14, "2. 180 Handstand f14 (0.58s)", cam_side_r, (0.0, 0.0, 1.35)),
            ("skill_vd_lac_tinh", 19, "3. Pole-Vault Launch f19 (0.79s)", cam_leap, (0.0, 0.0, 1.85)),
            ("skill_vd_lac_tinh", 24, "4. High Soaring Apex f24 (1.00s)", cam_leap, tgt_leap),
            ("skill_vd_lac_tinh", 30, "5. Overhead Dive Plunge f30 (1.25s)", cam_leap, (0.0, 0.0, 1.65)),
            ("skill_vd_lac_tinh", 34, "6. GROUND SLAM f34 (1.42s, Side Y=0)", cam_side_r, (0.0, 0.0, 0.85)),
            ("skill_vd_lac_tinh", 34, "7. GROUND SLAM f34 (1.42s, 3/4 Y=0)", cam_std, (0.0, 0.0, 0.85)),
            ("skill_vd_lac_tinh", 47, "8. Clean Upright Recovery f47 (1.96s)", cam_std, tgt_std),
        ],
    )
    lpc_manifest = panel_dir / "lpc_prog_manifest.json"
    lpc_manifest.write_text(
        json.dumps([{"png": str(p), "caption": cap} for p, cap in lpc_panels], indent=2),
        encoding="utf-8",
    )
    dd_panels = setup_scene_and_render_panels(
        dd001_glb,
        "dd001",
        [
            ("combat_idle_staff", 0, "dd001 (Female) · combat_idle_staff (Shared Pack!)", cam_std, tgt_std),
        ],
    )

    all_panels = [ba_panels[0], dd_panels[0]] + ba_panels[1:]
    manifest_out = panel_dir / "proof_panels_manifest.json"
    manifest_out.write_text(
        json.dumps([{"png": str(p), "caption": cap} for p, cap in all_panels], indent=2),
        encoding="utf-8",
    )
    print(f"[PROOF_PANELS_OK] Rendered {len(all_panels)} panels -> {manifest_out}")


def stitch_proof_sheet(work_dir: Path, proof_out: Path) -> None:
    from PIL import Image, ImageDraw, ImageFont  # type: ignore

    manifest_path = work_dir / "proof_panels" / "proof_panels_manifest.json"
    items = json.loads(manifest_path.read_text(encoding="utf-8"))
    cols, rows = 4, 3
    pw, ph = 420, 340
    pad = 8
    head_h = 36
    lbl_h = 22
    sw = pad * (cols + 1) + pw * cols
    sh = head_h + pad * (rows + 1) + (ph + lbl_h) * rows
    sheet = Image.new("RGB", (sw, sh), (10, 14, 21))
    d = ImageDraw.Draw(sheet)

    def _font(sz: int, bold: bool = False) -> Any:
        for fp in (r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\arial.ttf"):
            if Path(fp).is_file():
                return ImageFont.truetype(fp, size=sz)
        return ImageFont.load_default()

    f_head = _font(15, bold=True)
    f_lbl = _font(11, bold=True)
    title = "VI DA PHUC MA CON RIG PROOF — wp4002a_staff.glb (IDENTITY on ha_Hand_R) + Shared 8-Clip Anim Pack & Bone-Spliced Spin-Move"
    tb = d.textbbox((0, 0), title, font=f_head)
    d.text(((sw - (tb[2] - tb[0])) // 2, 8), title, font=f_head, fill=(248, 212, 98))

    for i, it in enumerate(items[:12]):
        r, c = i // cols, i % cols
        x = pad + c * (pw + pad)
        y = head_h + pad + r * (ph + lbl_h + pad)
        im = Image.open(it["png"]).convert("RGB")
        sheet.paste(im, (x, y))
        d.rectangle([x - 1, y - 1, x + pw, y + ph], outline=(78, 94, 120), width=1)
        d.text((x + 6, y + ph + 4), it["caption"], font=f_lbl, fill=(235, 242, 252))

    proof_out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(proof_out, optimize=True)
    print(f"[PROOF_OK] Wrote {proof_out} ({proof_out.stat().st_size / 1024:.1f} KB)")

    lpc_manifest = work_dir / "proof_panels" / "lpc_prog_manifest.json"
    if lpc_manifest.is_file():
        litems = json.loads(lpc_manifest.read_text(encoding="utf-8"))
        lcols, lrows = 4, 2
        lsw = pad * (lcols + 1) + pw * lcols
        lsh = head_h + pad * (lrows + 1) + (ph + lbl_h) * lrows
        lsheet = Image.new("RGB", (lsw, lsh), (10, 14, 21))
        ld = ImageDraw.Draw(lsheet)
        ltitle = "VI DA [3] LP-C GROUNDED POLE-VAULT SLAM (skill_MA0507_b01 -> 011 GROUND SLAM Y=0, 48f @ 24fps)"
        ltb = ld.textbbox((0, 0), ltitle, font=f_head)
        ld.text(((lsw - (ltb[2] - ltb[0])) // 2, 8), ltitle, font=f_head, fill=(248, 212, 98))
        for i, it in enumerate(litems[:8]):
            r, c = i // lcols, i % lcols
            x = pad + c * (pw + pad)
            y = head_h + pad + r * (ph + lbl_h + pad)
            lsheet.paste(Image.open(it["png"]).convert("RGB"), (x, y))
            ld.rectangle([x - 1, y - 1, x + pw, y + ph], outline=(78, 94, 120), width=1)
            ld.text((x + 6, y + ph + 4), it["caption"], font=f_lbl, fill=(235, 242, 252))
        lpc_out = proof_out.parent / "vida_lpc_ground_slam_proof.png"
        lsheet.save(lpc_out, optimize=True)
        print(f"[LPC_PROOF_OK] Wrote {lpc_out} ({lpc_out.stat().st_size / 1024:.1f} KB)")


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
        "--proof-out",
        str(args.proof_out),
    ]
    if args.proof_only:
        cmd.append("--proof-only")
    print(f"[STAGE 2] Launching Blender 5.2 worker...")
    proc = subprocess.run(cmd, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"Blender worker failed with rc={proc.returncode}")


def parse_args(argv: list[str]) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Pack Vi Da Phuc Ma Con modular staff GLB + shared hero anim pack GLB.")
    p.add_argument("--bundles-dir", type=Path, default=DEFAULT_BUNDLES_DIR)
    p.add_argument("--unity-exe", type=Path, default=DEFAULT_UNITY_EXE)
    p.add_argument("--blender-exe", type=Path, default=DEFAULT_BLENDER_EXE)
    p.add_argument("--unity-project", type=Path, default=DEFAULT_UNITY_PROJECT)
    p.add_argument("--work-dir", type=Path, default=DEFAULT_WORK_DIR)
    p.add_argument("--weapon-out", type=Path, default=WEAPON_OUT_PATH)
    p.add_argument("--anim-pack-out", type=Path, default=ANIM_PACK_OUT_PATH)
    p.add_argument("--proof-out", type=Path, default=DEFAULT_PROOF_PATH)
    p.add_argument("--skip-unity", action="store_true")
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
        extract_raw_wp4002a_from_bundle(args.bundles_dir, args.work_dir)
        run_stage_unity(args.bundles_dir, args.work_dir, args.unity_exe, args.unity_project)

    run_stage_blender(args)
    stitch_proof_sheet(args.work_dir, args.proof_out)

    # Final verification summary
    print("\n=== FINAL VERIFICATION ===")
    for label, fp, cap in (
        ("wp4002a_staff.glb", args.weapon_out, MAX_WEAPON_BYTES),
        ("hero_anim_thieu_lam_con.glb", args.anim_pack_out, MAX_ANIM_PACK_BYTES),
    ):
        sz = fp.stat().st_size
        magic = fp.read_bytes()[:4]
        assert magic == b"glTF", f"Invalid GLB magic in {fp}"
        assert sz <= cap, f"Oversized {label}: {sz} > {cap}"
        print(f"  [PASS] {label:32s}: {sz / 1024:6.1f} KB <= {cap / 1024:.0f} KB  ({fp})")
    print(f"  [PASS] Proof sheet: {args.proof_out} ({args.proof_out.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
