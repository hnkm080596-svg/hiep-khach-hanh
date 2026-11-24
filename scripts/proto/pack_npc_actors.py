"""Repeatable batch packer for all 34 Co Long NPC 3D actors with idle + talk clips.

Strictly read-only against AssetBundles/character and AssetBundles/animation.
Orchestrates 3 deterministic stages in a single script:
  1. tex     : UnityPy extracts crisp 512px/256px diffuse textures + alpha-cutout flags.
  2. unity   : Unity batch PlayableGraph + ClothChainSim evaluates real Mecanim Humanoid
               peaceful standing idle + expressive talk clips onto each NPC prefab.
  3. blender : Blender 5.2 smart per-part decimation (3.8k-4.5k tris), rigid prop bone
               binding, 512px JPEG/PNG texture embedding, Y-up/+Z/minY=0 normalization,
               0-seam cyclic loop wrap, GLB verification, manifest.json update, and
               8-NPC idle vs talk visual proof sheet rendering.

Usage:
  python scripts/proto/pack_npc_actors.py --only A1,A14,B13
  python scripts/proto/pack_npc_actors.py
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import struct
import subprocess
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CATALOG_PATH = Path(
    os.environ.get(
        "NPC_CASTING_CATALOG",
        r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\npc_casting\npc_casting_catalog.json",
    )
)
PIPELINE_CONFIG_PATH = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "config.json"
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
DEFAULT_WORK_DIR = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "_npc_pack_work"
OUT_ACTORS_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "actors"
MANIFEST_PATH = OUT_ACTORS_DIR / "manifest.json"
DEFAULT_PROOF_PATH = Path(
    os.environ.get(
        "NPC_PROOF_OUT",
        r"C:\Users\hnkm0\.gemini\antigravity\brain\964573dc-73b5-4539-ba34-7efdb8856add\scratch\npc_glbs_idle_talk_proof.png",
    )
)

# Verified peaceful non-combat Humanoid Bip001 clips from AssetBundles/animation:
# - gl_m_standA01 (4.67s, loop) / gl_f_standA01 (6.00s, loop): OverridePlayer / OverrideFemale standing idle
# - m_stand00_talk02 (3.00s, loop) / f_stand00_talk02 (2.83s, loop): expressive standing conversation
CLIP_SPEC_BY_GENDER: dict[str, dict[str, dict[str, Any]]] = {
    "male": {
        "idle": {"candidates": ["gl_m_standA01", "m_stand00_await00"], "frames": 24},
        "talk": {"candidates": ["m_stand00_talk02", "m_stand00_talk00"], "frames": 24},
    },
    "female": {
        "idle": {"candidates": ["gl_f_standA01", "f_stand00_await00"], "frames": 28},
        "talk": {"candidates": ["f_stand00_talk02", "f_stand00_talk00"], "frames": 24},
    },
}

PROOF_SLOTS: tuple[tuple[str, str], ...] = (
    ("A1", "A1 Shaolin Abbot (bb022)"),
    ("A6", "A6 Zhang Sanfeng (bb046)"),
    ("A9", "A9 Qiao Feng (ba014)"),
    ("A14", "A14 Huang Rong (ea002)"),
    ("A16", "A16 Lan Fenghuang (da009)"),
    ("B1", "B1 Village Elder (bb018)"),
    ("B8", "B8 Inn Waiter (bc022)"),
    ("B13", "B13 Herbalist (bd076)"),
)

EXISTING_PROTECTED_PACKS: frozenset[str] = frozenset(
    {
        "vo_mon_nam_ba026",
        "vo_mon_nu_dd001",
        "mob_moc_nhan_za001",
        "mob_son_tac_bc003",
        "boss_tam_ma_tong_su",
    }
)

BLENDER_FPS = 24
FORBIDDEN_CLIP_TOKENS = ("meditate",)


def load_pipeline_cfg() -> dict[str, Any]:
    if PIPELINE_CONFIG_PATH.is_file():
        return json.loads(PIPELINE_CONFIG_PATH.read_text(encoding="utf-8"))
    return {}


def load_archetypes(catalog_path: Path, only_slots: set[str] | None) -> list[dict[str, Any]]:
    data = json.loads(catalog_path.read_text(encoding="utf-8"))
    items = list(data.get("archetypes", []))
    if not items:
        raise RuntimeError(f"No archetypes found in {catalog_path}")
    if only_slots:
        wanted = {s.strip().upper() for s in only_slots if s.strip()}
        items = [a for a in items if a["slot"].upper() in wanted or a["rawPrefabName"].upper() in wanted]
    return items


# ============================================================================
# STAGE 1: READ-ONLY UNITYPY TEXTURE & MATERIAL EXTRACTOR
# ============================================================================

def _should_skip_unity_go(name: str, all_active_names: set[str]) -> bool:
    nl = name.lower()
    skip_tokens = (
        "eye_shadow",
        "eyes_shadow",
        "eyeshadow",
        "oralcavity",
        "tongue",
        "tooth",
        "teeth",
        "shadow",
        "collider",
        "fx_",
        "_fx",
        "vfx",
        "eyelash",
    )
    if any(k in nl for k in skip_tokens):
        return True
    if "_lod" in nl:
        base_no_lod = nl.replace("_lod", "")
        if base_no_lod in all_active_names:
            return True
        prefix = nl.split("_lod")[0]
        suffix = nl.split("_lod")[-1]
        if any(other != nl and "_lod" not in other and other.startswith(prefix) and other.endswith(suffix) for other in all_active_names):
            return True
    return False


def _pick_albedo_tex(mat: Any) -> tuple[Any | None, tuple[float, float, float, float]]:
    tint = (1.0, 1.0, 1.0, 1.0)
    try:
        for cname, col in mat.m_SavedProperties.m_Colors:
            if cname in ("_Color", "_BaseColor", "_MainColor"):
                tint = (float(col.r), float(col.g), float(col.b), float(col.a))
                break
    except Exception:
        pass

    preferred = ("_MainTex", "_BaseMap", "_BaseColorMap", "_AlbedoMap", "_Albedo", "_Diffuse")
    tex_by_prop: dict[str, Any] = {}
    fallback = None
    try:
        for prop_name, tex_env in mat.m_SavedProperties.m_TexEnvs:
            if not tex_env.m_Texture.path_id:
                continue
            try:
                t = tex_env.m_Texture.read()
                tex_by_prop[prop_name] = t
                tn = getattr(t, "m_Name", "").lower()
                if fallback is None and not any(k in tn for k in ("_n", "_normal", "_rgb", "_mask", "_m", "ramp", "noise", "shadow", "lut")):
                    fallback = t
            except Exception:
                pass
    except Exception:
        pass

    for pk in preferred:
        if pk in tex_by_prop:
            return tex_by_prop[pk], tint
    for t in tex_by_prop.values():
        tn = getattr(t, "m_Name", "").lower()
        if tn.endswith(("_d", "_albedo", "_basecolor", "_diff", "_color")) or "_d_" in tn or "albedo" in tn or "basecolor" in tn:
            return t, tint
    return fallback, tint


def run_stage_textures(archetypes: list[dict[str, Any]], bundles_dir: Path, work_dir: Path) -> Path:
    import numpy as np
    from PIL import Image

    cfg = load_pipeline_cfg()
    unitypy_site = os.environ.get("WUXIA_UNITYPY_SITE_PACKAGES") or cfg.get("unitypy_site_packages", "")
    if unitypy_site and unitypy_site not in sys.path:
        sys.path.insert(0, unitypy_site)
    import UnityPy  # type: ignore

    tex_dir = work_dir / "tex_cache"
    tex_dir.mkdir(parents=True, exist_ok=True)
    index_path = work_dir / "npc_tex_index.json"
    existing_index: dict[str, Any] = {}
    if index_path.is_file():
        existing_index = json.loads(index_path.read_text(encoding="utf-8"))

    char_bundle_path = bundles_dir / "character"
    print(f"[STAGE 1] Loading {char_bundle_path} (read-only) for {len(archetypes)} NPC prefabs...")
    env = UnityPy.load(str(char_bundle_path))

    go_map: dict[str, Any] = {}
    for bo in env.objects:
        if bo.type.name != "AssetBundle":
            continue
        d = bo.read()
        items = d.m_Container.items() if isinstance(d.m_Container, dict) else d.m_Container
        for k, v in items:
            a = getattr(v, "asset", None)
            if a is not None and getattr(getattr(a, "type", None), "name", None) == "GameObject":
                go_map[k.lower()] = a

    saved_tex_by_key: dict[tuple[int, int, bool], Path] = {}

    for arch in archetypes:
        code = arch["rawPrefabName"]
        bpath = arch["bundlePath"].lower()
        ref = go_map.get(bpath)
        if ref is None:
            raise KeyError(f"Missing prefab {bpath} in character bundle")
        prefab_go = ref.read()

        renderers: list[tuple[str, Any]] = []

        def walk(tf_pptr: Any, active_chain: bool) -> None:
            tf = tf_pptr.read()
            go = tf.m_GameObject.read()
            is_act = active_chain and bool(getattr(go, "m_IsActive", True))
            gname = getattr(go, "m_Name", "") or ""
            if is_act:
                for cp in go.m_Component:
                    if cp.component.type.name in ("SkinnedMeshRenderer", "MeshRenderer"):
                        renderers.append((gname, cp.component))
            for ch in tf.m_Children:
                walk(ch, is_act)

        root_tf = next((cp.component for cp in prefab_go.m_Component if cp.component.type.name == "Transform"), None)
        if root_tf is None:
            raise RuntimeError(f"Prefab {code} missing root Transform")
        walk(root_tf, True)

        go_names_low = {g.lower() for g, _ in renderers}
        has_hair_cutout = any(
            "hair" in n and ("cutout" in n or n.endswith("_c") or "_c0" in n or "cut" in n) for n in go_names_low
        )

        mats_out: dict[str, dict[str, Any]] = {}
        for gname, comp_pptr in renderers:
            if _should_skip_unity_go(gname, go_names_low):
                continue
            gl = gname.lower()
            if has_hair_cutout and "hair" in gl and ("transparent" in gl or "transpant" in gl or gl.endswith("_t") or "_t0" in gl):
                continue
            comp = comp_pptr.read()
            if not getattr(comp, "m_Enabled", True):
                continue

            for mp in getattr(comp, "m_Materials", []) or []:
                if not mp or not mp.path_id:
                    continue
                mat = mp.read()
                mname = getattr(mat, "m_Name", "") or f"mat_{mp.path_id}"
                if mname in mats_out:
                    continue
                tex_obj, tint = _pick_albedo_tex(mat)
                ml = mname.lower()
                is_small = any(k in ml for k in ("eye", "eyebrow", "eyeblow", "mouth"))
                target_dim = 256 if is_small else 512

                has_alpha = False
                albedo_file: str | None = None
                if tex_obj is not None:
                    im_rgba = tex_obj.image.convert("RGBA")
                    if any(k in ml for k in ("cutout", "hair", "beard", "bread", "eyebrow", "eyeblow", "transpar", "transpant")):
                        has_alpha = True
                    elif any(k in ml for k in ("clotha", "cloth_a", "cloth_c", "ribbon", "lace", "veil", "feather")):
                        a_arr = np.asarray(im_rgba)[:, :, 3]
                        if float((a_arr >= 200).mean()) > 0.15 and float((a_arr <= 40).mean()) > 0.02:
                            has_alpha = True

                    tpid = tex_obj.object_reader.path_id if hasattr(tex_obj, "object_reader") else id(tex_obj)
                    # Deduplicate by (texture path_id, has_alpha) so hair/eyebrow sharing one sheet emit 1 image.
                    # Upgrade to 512px if any material using this texture is not a tiny eye/mouth slot.
                    cache_key = (tpid, has_alpha)
                    if cache_key not in saved_tex_by_key or (target_dim == 512 and saved_tex_by_key[cache_key].name.endswith("_256_a.png")):
                        w, h = im_rgba.size
                        if max(w, h) > target_dim:
                            sc = target_dim / float(max(w, h))
                            nw = max(32, int(round(w * sc)))
                            nh = max(32, int(round(h * sc)))
                            im_resized = im_rgba.resize((nw, nh), Image.Resampling.LANCZOS)
                        else:
                            im_resized = im_rgba
                        tsafe = re.sub(r"[^a-zA-Z0-9_-]", "_", getattr(tex_obj, "m_Name", "") or f"tex_{tpid}")
                        if has_alpha:
                            im_q = im_resized.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
                            out_p = tex_dir / f"{tsafe}_{tpid & 0xffff:04x}_{target_dim}_a.png"
                            im_q.save(out_p, format="PNG", optimize=True)
                        else:
                            out_p = tex_dir / f"{tsafe}_{tpid & 0xffff:04x}_{target_dim}.jpg"
                            im_resized.convert("RGB").save(out_p, format="JPEG", quality=76, optimize=True)
                        saved_tex_by_key[cache_key] = out_p
                    albedo_file = str(saved_tex_by_key[cache_key])

                mats_out[mname] = {
                    "albedo": albedo_file,
                    "alpha_clip": has_alpha,
                    "tint": list(tint),
                }

        existing_index[code] = mats_out
        missing_n = sum(1 for v in mats_out.values() if not v["albedo"])
        print(f"  [TEX] {arch['slot']:3s} {code:6s}: {len(mats_out)} mats (missing_albedo={missing_n})")

    index_path.write_text(json.dumps(existing_index, indent=2), encoding="utf-8")
    print(f"[STAGE 1] Wrote {index_path} ({len(existing_index)} characters)")
    return index_path


# ============================================================================
# STAGE 2: UNITY BATCH PLAYABLEGRAPH BAKER (IDLE + TALK MULTI-CLIP GLB)
# ============================================================================

UNITY_CS_TEMPLATE = r"""// Auto-generated by scripts/proto/pack_npc_actors.py (strictly read-only AssetBundles).
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

public static class BakeNpcActors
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

    private static string WorkDir => Path.GetFullPath(ResolveArg("-npcWorkDir", "NPC_WORK_DIR"));
    private static string BundlesDir => Path.GetFullPath(ResolveArg("-wuxiaBundlesDir", "WUXIA_BUNDLES_DIR"));
    private static string FlagPath => Path.Combine(WorkDir, "bake_npc_actors.flag");
    private static string DonePath => Path.Combine(WorkDir, "bake_npc_actors.done");
    private static string JobsPath => Path.Combine(WorkDir, "unity_jobs.tsv");

    private static bool _started;
    private static bool _exiting;
    private static int _editWaitTicks;
    private static int _exitCode;

    public static void RunFromCli()
    {
        try
        {
            Directory.CreateDirectory(WorkDir);
            Directory.CreateDirectory(Path.Combine(WorkDir, "raw_glb"));
            if (File.Exists(DonePath)) File.Delete(DonePath);
            SessionState.EraseBool("bake_npc_actors.exiting");
            SessionState.SetInt("bake_npc_actors.exitCode", 0);
            _started = false;
            _exiting = false;
            _editWaitTicks = 0;
            File.WriteAllText(FlagPath, "npc");
            Debug.Log("BAKE_NPC_START entering Play Mode");
            EditorApplication.isPlaying = true;
        }
        catch (Exception e)
        {
            Debug.LogError("BAKE_NPC_START_FAIL " + e);
            try { File.WriteAllText(DonePath, "1"); } catch { }
            EditorApplication.Exit(1);
        }
    }

    [InitializeOnLoad]
    public static class NpcWatcher
    {
        static NpcWatcher() { EditorApplication.update += Tick; }
    }

    private static void Tick()
    {
        if (!Application.isBatchMode) return;
        string wd = ResolveArg("-npcWorkDir", "NPC_WORK_DIR");
        if (string.IsNullOrEmpty(wd)) return;
        string fp = Path.Combine(Path.GetFullPath(wd), "bake_npc_actors.flag");
        if (!File.Exists(fp)) return;

        if (SessionState.GetBool("bake_npc_actors.exiting", false) || _exiting)
        {
            if (EditorApplication.isPlaying || EditorApplication.isPlayingOrWillChangePlaymode) return;
            _editWaitTicks++;
            if (_editWaitTicks < 2) return;
            int code = SessionState.GetInt("bake_npc_actors.exitCode", _exitCode);
            try { if (File.Exists(fp)) File.Delete(fp); } catch { }
            SessionState.EraseBool("bake_npc_actors.exiting");
            SessionState.EraseInt("bake_npc_actors.exitCode");
            File.WriteAllText(DonePath, code.ToString(Inv));
            Debug.Log("BAKE_NPC_EXITNOW code=" + code);
            EditorApplication.Exit(code);
            return;
        }

        if (!EditorApplication.isPlaying || _started) return;
        _started = true;
        int exitCode = 0;
        try { ExecuteJobs(); }
        catch (Exception e) { exitCode = 1; Debug.LogError("BAKE_NPC_FATAL " + e); }

        _exitCode = exitCode;
        _exiting = true;
        SessionState.SetBool("bake_npc_actors.exiting", true);
        SessionState.SetInt("bake_npc_actors.exitCode", exitCode);
        EditorApplication.isPlaying = false;
    }

    private struct NpcJob
    {
        public string slot;
        public string code;
        public string bundlePath;
        public string idleClip;
        public int idleFrames;
        public string talkClip;
        public int talkFrames;
    }

    private class BakedClip
    {
        public string name;
        public float[] times;
        public Vector3[][] framePos;
        public Quaternion[][] frameRot;
    }

    private static List<NpcJob> ReadJobs()
    {
        var list = new List<NpcJob>();
        foreach (var raw in File.ReadAllLines(JobsPath))
        {
            var ln = raw.Trim();
            if (string.IsNullOrEmpty(ln) || ln.StartsWith("#")) continue;
            var p = ln.Split('\t');
            if (p.Length < 7) continue;
            list.Add(new NpcJob
            {
                slot = p[0],
                code = p[1],
                bundlePath = p[2],
                idleClip = p[3],
                idleFrames = int.Parse(p[4], Inv),
                talkClip = p[5],
                talkFrames = int.Parse(p[6], Inv),
            });
        }
        return list;
    }

    private static AssetBundle LoadOrReuseBundle(string path, string tag)
    {
        foreach (var b in AssetBundle.GetAllLoadedAssetBundles())
            if (b != null && string.Equals(b.name, tag, StringComparison.OrdinalIgnoreCase))
                return b;
        var loaded = AssetBundle.LoadFromFile(path);
        if (loaded == null) throw new InvalidOperationException("Failed to load bundle: " + path);
        return loaded;
    }

    private static Dictionary<string, string> BuildClipLookup(AssetBundle animBundle)
    {
        var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var n in animBundle.GetAllAssetNames())
        {
            if (!n.EndsWith(".anim", StringComparison.OrdinalIgnoreCase)) continue;
            var stem = Path.GetFileNameWithoutExtension(n);
            if (stem.StartsWith("__preview__", StringComparison.OrdinalIgnoreCase)) continue;
            if (!map.ContainsKey(stem)) map[stem] = n;
        }
        return map;
    }

    private static AnimationClip LoadClipCached(
        AssetBundle animBundle, Dictionary<string, string> lookup,
        Dictionary<string, AnimationClip> cache, string clipSpec)
    {
        foreach (var cand in clipSpec.Split(','))
        {
            var k = cand.Trim();
            if (string.IsNullOrEmpty(k)) continue;
            if (cache.TryGetValue(k, out var hit)) return hit;
            if (lookup.TryGetValue(k, out var assetPath))
            {
                var c = animBundle.LoadAsset<AnimationClip>(assetPath);
                if (c != null) { cache[k] = c; return c; }
            }
        }
        throw new InvalidOperationException("Missing AnimationClip for candidates: " + clipSpec);
    }

    private static void ExecuteJobs()
    {
        var jobs = ReadJobs();
        var charBundle = LoadOrReuseBundle(Path.Combine(BundlesDir, "character"), "character");
        var animBundle = LoadOrReuseBundle(Path.Combine(BundlesDir, "animation"), "animation");
        var clipLookup = BuildClipLookup(animBundle);
        var clipCache = new Dictionary<string, AnimationClip>(StringComparer.OrdinalIgnoreCase);
        string rawDir = Path.Combine(WorkDir, "raw_glb");
        Directory.CreateDirectory(rawDir);

        int idx = 0;
        foreach (var job in jobs)
        {
            idx++;
            var prefab = charBundle.LoadAsset<GameObject>(job.bundlePath);
            if (prefab == null) throw new InvalidOperationException("Missing prefab: " + job.bundlePath);

            var root = UnityEngine.Object.Instantiate(prefab);
            root.name = job.code + "_npc";
            root.transform.position = Vector3.zero;
            root.transform.rotation = Quaternion.identity;
            root.transform.localScale = Vector3.one;
            foreach (var rb in root.GetComponentsInChildren<Rigidbody>(true))
            {
                rb.useGravity = false;
                rb.isKinematic = true;
            }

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

            var clothSim = new ClothChainSim(allTransforms);
            Transform pelvisT = FindNamedBone(allTransforms, "Bip001 Pelvis");
            Transform bipRootT = FindNamedBone(allTransforms, "Bip001") ?? (pelvisT != null ? pelvisT.parent : null);
            Vector2 restPelvisXZ = (pelvisT != null) ? new Vector2(pelvisT.position.x, pelvisT.position.z) : Vector2.zero;

            var anim = root.GetComponentInChildren<Animator>(true);
            if (anim == null) throw new InvalidOperationException("Missing Animator on " + job.code);
            anim.cullingMode = AnimatorCullingMode.AlwaysAnimate;
            anim.applyRootMotion = false;
            anim.enabled = true;

            var idleClip = LoadClipCached(animBundle, clipLookup, clipCache, job.idleClip);
            var talkClip = LoadClipCached(animBundle, clipLookup, clipCache, job.talkClip);

            var bakedClips = new List<BakedClip>();
            bakedClips.Add(SampleLoopingClip("idle", idleClip, job.idleFrames, anim, allTransforms, bindPos, bindRot, bindScale, clothSim, pelvisT, restPelvisXZ, bipRootT));
            bakedClips.Add(SampleLoopingClip("talk", talkClip, job.talkFrames, anim, allTransforms, bindPos, bindRot, bindScale, clothSim, pelvisT, restPelvisXZ, bipRootT));

            RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);
            string outPath = Path.Combine(rawDir, job.code + "_raw.glb");
            ExportMultiClipGlb(root, allTransforms, bakedClips, outPath);
            Debug.Log("NPC_BAKED [" + idx + "/" + jobs.Count + "] " + job.slot + " " + job.code + " idle=" + idleClip.name + "(" + idleClip.length.ToString("0.00", Inv) + "s) talk=" + talkClip.name + "(" + talkClip.length.ToString("0.00", Inv) + "s) cloth=" + clothSim.chains.Count);

            UnityEngine.Object.DestroyImmediate(root);
            if (idx % 8 == 0) Resources.UnloadUnusedAssets();
        }

        try { animBundle.Unload(false); } catch { }
        try { charBundle.Unload(false); } catch { }
        Debug.Log("BAKE_NPC_ALL_DONE count=" + jobs.Count);
    }

    private static BakedClip SampleLoopingClip(
        string clipName, AnimationClip clip, int nSamples, Animator anim,
        Transform[] allTransforms, Vector3[] bindPos, Quaternion[] bindRot, Vector3[] bindScale,
        ClothChainSim clothSim, Transform pelvisT, Vector2 restPelvisXZ, Transform bipRootT)
    {
        RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);
        float len = Mathf.Max(clip.length, 0.25f);
        int n = Mathf.Max(12, nSamples);
        // Append closing frame k=n matching k=0 for exact 0-seam loop wrap
        var framePos = new Vector3[n + 1][];
        var frameRot = new Quaternion[n + 1][];
        var times = new float[n + 1];
        for (int k = 0; k <= n; k++) times[k] = (len * k) / n;

        var graph = PlayableGraph.Create("Npc_" + clipName);
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        var playable = AnimationClipPlayable.Create(graph, clip);
        playable.SetApplyFootIK(false);
        playable.SetApplyPlayableIK(false);
        var output = AnimationPlayableOutput.Create(graph, "NpcOut", anim);
        output.SetSourcePlayable(playable);
        graph.Play();

        int stepsPerFrame = Mathf.Max(3, Mathf.CeilToInt((len / n) * 90f));
        int nSub = n * stepsPerFrame;
        float dt = len / nSub;

        EvaluatePoseAt(graph, playable, clothSim, 0f, pelvisT, restPelvisXZ, bipRootT);
        clothSim.SyncParticlesToCurrentTargets();

        for (int cycle = 0; cycle < 2; cycle++)
        {
            for (int sub = 0; sub < nSub; sub++)
            {
                float frac = (float)sub / nSub;
                float tSub = Mathf.Clamp(len * frac, 0f, clip.length);
                EvaluatePoseAt(graph, playable, clothSim, tSub, pelvisT, restPelvisXZ, bipRootT);
                clothSim.StepAndApply(dt, frac);
                if (cycle == 1 && (sub % stepsPerFrame) == 0)
                {
                    int k = sub / stepsPerFrame;
                    CaptureFrame(allTransforms, framePos, frameRot, k);
                }
            }
        }

        // Exact cyclic closure on k = n (sign-aligned against k = n - 1)
        framePos[n] = new Vector3[allTransforms.Length];
        frameRot[n] = new Quaternion[allTransforms.Length];
        for (int i = 0; i < allTransforms.Length; i++)
        {
            framePos[n][i] = framePos[0][i];
            var q = frameRot[0][i];
            if (Quaternion.Dot(frameRot[n - 1][i], q) < 0f)
                q = new Quaternion(-q.x, -q.y, -q.z, -q.w);
            frameRot[n][i] = q;
        }

        graph.Destroy();
        return new BakedClip { name = clipName, times = times, framePos = framePos, frameRot = frameRot };
    }

    private static void EvaluatePoseAt(
        PlayableGraph graph, AnimationClipPlayable playable, ClothChainSim sim,
        float tSample, Transform pelvisT, Vector2 restPelvisXZ, Transform bipRootT)
    {
        sim.RestoreClothBonesToRest();
        playable.SetTime(tSample);
        graph.Evaluate(0f);
        if (pelvisT != null && bipRootT != null)
        {
            var shift = new Vector3(pelvisT.position.x - restPelvisXZ.x, 0f, pelvisT.position.z - restPelvisXZ.y);
            bipRootT.position -= shift;
        }
    }

    private static void CaptureFrame(Transform[] allTransforms, Vector3[][] framePos, Quaternion[][] frameRot, int k)
    {
        framePos[k] = new Vector3[allTransforms.Length];
        frameRot[k] = new Quaternion[allTransforms.Length];
        for (int i = 0; i < allTransforms.Length; i++)
        {
            framePos[k][i] = allTransforms[i].localPosition;
            var q = allTransforms[i].localRotation;
            if (k > 0 && Quaternion.Dot(frameRot[k - 1][i], q) < 0f)
                q = new Quaternion(-q.x, -q.y, -q.z, -q.w);
            frameRot[k][i] = q;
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
        foreach (var t in all)
            if (t.name.EndsWith("/" + target, StringComparison.OrdinalIgnoreCase)) return t;
        return null;
    }

    // ---------- Secondary Cloth Chain Sim (90 Hz Verlet) ----------

    private struct BodyCapsuleDef
    {
        public Transform a, b, refNeck;
        public bool isHead;
        public float baseRadius;
        public Vector3 curA, curB;
    }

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
            Transform head = FindNamedBone(allTransforms, "Bip001 Head");
            Transform neck = FindNamedBone(allTransforms, "Bip001 Neck");
            Transform pelvis = FindNamedBone(allTransforms, "Bip001 Pelvis");
            Transform spine2 = FindNamedBone(allTransforms, "Bip001 Spine2");
            Transform lThigh = FindNamedBone(allTransforms, "Bip001 L Thigh");
            Transform lCalf = FindNamedBone(allTransforms, "Bip001 L Calf");
            Transform lFoot = FindNamedBone(allTransforms, "Bip001 L Foot");
            Transform rThigh = FindNamedBone(allTransforms, "Bip001 R Thigh");
            Transform rCalf = FindNamedBone(allTransforms, "Bip001 R Calf");
            Transform rFoot = FindNamedBone(allTransforms, "Bip001 R Foot");
            if (head != null) capsules.Add(new BodyCapsuleDef { a = head, refNeck = neck, isHead = true, baseRadius = 0.115f });
            if (pelvis != null && spine2 != null) capsules.Add(new BodyCapsuleDef { a = pelvis, b = spine2, baseRadius = 0.145f });
            if (lThigh != null && lCalf != null) capsules.Add(new BodyCapsuleDef { a = lThigh, b = lCalf, baseRadius = 0.088f });
            if (rThigh != null && rCalf != null) capsules.Add(new BodyCapsuleDef { a = rThigh, b = rCalf, baseRadius = 0.088f });
            if (lCalf != null && lFoot != null) capsules.Add(new BodyCapsuleDef { a = lCalf, b = lFoot, baseRadius = 0.070f });
            if (rCalf != null && rFoot != null) capsules.Add(new BodyCapsuleDef { a = rCalf, b = rFoot, baseRadius = 0.070f });
            UpdateCapsulePositions();

            var set = new HashSet<Transform>();
            for (int i = 0; i < allTransforms.Length; i++)
                if (IsClothBoneName(allTransforms[i].name)) set.Add(allTransforms[i]);
            for (int i = 0; i < allTransforms.Length; i++)
            {
                var t = allTransforms[i];
                if (!set.Contains(t)) continue;
                if (t.parent != null && set.Contains(t.parent)) continue;
                BuildChainsFromRoot(t, set);
            }
        }

        private static bool IsClothBoneName(string name)
        {
            if (string.IsNullOrEmpty(name)) return false;
            string nl = name.ToLowerInvariant();
            if (nl.StartsWith("ha_") || nl.StartsWith("slot_")) return false;
            // Match secondary cloth/sleeve/hair chains even when prefixed with "Bip001 " (e.g. Bip001 L_hand_cloth).
            return nl.Contains("cloth") || nl.Contains("hair") || nl.Contains("skirt") || nl.Contains("sleeve")
                || nl.Contains("ribbon") || nl.Contains("robe") || nl.Contains("cloak") || nl.Contains("scarf")
                || nl.Contains("rope") || nl.Contains("tassel") || nl.Contains("beard") || nl.Contains("cape")
                || nl.Contains("pendant") || nl.Contains("wing");
        }

        private void BuildChainsFromRoot(Transform root, HashSet<Transform> set)
        {
            var cur = new List<Transform>();
            var t = root;
            while (t != null && set.Contains(t))
            {
                cur.Add(t);
                Transform next = null;
                for (int c = 0; c < t.childCount; c++)
                {
                    var ch = t.GetChild(c);
                    if (set.Contains(ch))
                    {
                        if (next == null) next = ch;
                        else BuildChainsFromRoot(ch, set);
                    }
                }
                t = next;
            }
            if (cur.Count < 2) return;
            var bones = cur.ToArray();
            int m = bones.Length;
            string rootL = bones[0].name.ToLowerInvariant();
            bool isSleeve = rootL.Contains("hand_cloth") || rootL.Contains("sleeve") || rootL.Contains("_lh") || rootL.Contains("_rh");
            var chObj = new ClothChain
            {
                bones = bones,
                restLocalPos = new Vector3[m],
                restLocalRot = new Quaternion[m],
                segLen = new float[m],
                targetPos = new Vector3[m + 1],
                curPos = new Vector3[m + 1],
                prevPos = new Vector3[m + 1],
                capEffRadius = new float[m + 1][],
                chainIndex = chains.Count,
                isSleeve = isSleeve,
                damping = isSleeve ? 0.84f : 0.88f,
                stiffness = isSleeve ? 0.02f : 0.14f,
                gravity = isSleeve ? 10.5f : 6.2f,
                windAmp = isSleeve ? 0.14f : 0.24f,
                maxAngleDeg = isSleeve ? 115f : 32f,
            };
            for (int i = 0; i < m; i++)
            {
                chObj.restLocalPos[i] = bones[i].localPosition;
                chObj.restLocalRot[i] = bones[i].localRotation;
                chObj.targetPos[i] = bones[i].position;
            }
            Vector3 lastDir = (chObj.targetPos[m - 1] - chObj.targetPos[m - 2]);
            float tipLen = Mathf.Clamp(lastDir.magnitude, 0.03f, 0.14f);
            lastDir = (lastDir.sqrMagnitude > 1e-8f) ? lastDir.normalized : Vector3.down;
            chObj.tipLocalOffset = bones[m - 1].InverseTransformPoint(chObj.targetPos[m - 1] + lastDir * tipLen);
            chObj.targetPos[m] = chObj.targetPos[m - 1] + lastDir * tipLen;
            for (int i = 0; i < m; i++) chObj.segLen[i] = Mathf.Max(0.01f, Vector3.Distance(chObj.targetPos[i], chObj.targetPos[i + 1]));
            for (int j = 0; j <= m; j++)
            {
                chObj.curPos[j] = chObj.targetPos[j];
                chObj.prevPos[j] = chObj.targetPos[j];
                chObj.capEffRadius[j] = new float[capsules.Count];
                for (int ci = 0; ci < capsules.Count; ci++)
                {
                    float d = DistancePointToSegment(chObj.targetPos[j], capsules[ci].curA, capsules[ci].curB);
                    chObj.capEffRadius[j][ci] = (d < 0.02f) ? 0f : Mathf.Min(capsules[ci].baseRadius, d * 0.94f);
                }
            }
            chains.Add(chObj);
        }

        public void RestoreClothBonesToRest()
        {
            for (int c = 0; c < chains.Count; c++)
            {
                var ch = chains[c];
                for (int i = 0; i < ch.bones.Length; i++)
                {
                    ch.bones[i].localPosition = ch.restLocalPos[i];
                    ch.bones[i].localRotation = ch.restLocalRot[i];
                }
            }
        }

        public void SyncParticlesToCurrentTargets()
        {
            for (int c = 0; c < chains.Count; c++)
            {
                var ch = chains[c];
                int m = ch.bones.Length;
                if (ch.isSleeve)
                {
                    // Initialize hanging sleeves straight downward from arm attach point instead of sideways T-pose
                    Vector3 p = ch.bones[0].position;
                    ch.targetPos[0] = p;
                    ch.curPos[0] = p;
                    ch.prevPos[0] = p;
                    for (int j = 1; j <= m; j++)
                    {
                        p += Vector3.down * ch.segLen[j - 1];
                        ch.targetPos[j] = p;
                        ch.curPos[j] = p;
                        ch.prevPos[j] = p;
                    }
                    continue;
                }
                for (int i = 0; i < m; i++)
                {
                    ch.targetPos[i] = ch.bones[i].position;
                    ch.curPos[i] = ch.targetPos[i];
                    ch.prevPos[i] = ch.targetPos[i];
                }
                ch.targetPos[m] = ch.bones[m - 1].TransformPoint(ch.tipLocalOffset);
                ch.curPos[m] = ch.targetPos[m];
                ch.prevPos[m] = ch.targetPos[m];
            }
        }

        private void UpdateCapsulePositions()
        {
            for (int ci = 0; ci < capsules.Count; ci++)
            {
                var cap = capsules[ci];
                if (cap.isHead)
                {
                    Vector3 hp = cap.a.position;
                    Vector3 up = (cap.refNeck != null) ? (hp - cap.refNeck.position) : Vector3.up;
                    up = (up.sqrMagnitude < 1e-6f) ? Vector3.up : up.normalized;
                    cap.curA = hp;
                    cap.curB = hp + up * 0.14f;
                }
                else { cap.curA = cap.a.position; cap.curB = cap.b.position; }
                capsules[ci] = cap;
            }
        }

        public void StepAndApply(float dt, float uCycle)
        {
            if (chains.Count == 0) return;
            UpdateCapsulePositions();
            Vector3 windDir = new Vector3(-0.75f, 0.12f, -0.65f).normalized;
            Vector3 windCross = Vector3.Cross(Vector3.up, windDir).normalized;
            for (int c = 0; c < chains.Count; c++)
            {
                var ch = chains[c];
                int m = ch.bones.Length;
                for (int i = 0; i < m; i++) ch.targetPos[i] = ch.bones[i].position;
                ch.targetPos[m] = ch.bones[m - 1].TransformPoint(ch.tipLocalOffset);
                float dampStep = Mathf.Pow(ch.damping, dt * 60f);
                float stiffStep = 1f - Mathf.Pow(1f - ch.stiffness * 0.24f, dt * 60f);
                ch.curPos[0] = ch.targetPos[0];
                ch.prevPos[0] = ch.targetPos[0];
                for (int j = 1; j <= m; j++)
                {
                    Vector3 vel = (ch.curPos[j] - ch.prevPos[j]) * dampStep;
                    if (vel.magnitude > 0.08f) vel = vel.normalized * 0.08f;
                    float phase = 2.0f * Mathf.PI * uCycle - j * 0.35f + ch.chainIndex * 0.65f;
                    Vector3 windVec = (windDir * (0.65f + 0.55f * Mathf.Sin(phase)) + windCross * (0.45f * Mathf.Cos(phase))) * ch.windAmp;
                    Vector3 accel = Vector3.down * (ch.gravity * 0.18f) + windVec * 0.70f;
                    Vector3 next = ch.curPos[j] + vel + accel * (dt * dt * 16.0f);
                    next = Vector3.Lerp(next, ch.targetPos[j], stiffStep * (1.0f - 0.50f * ((float)j / m)));
                    ch.prevPos[j] = ch.curPos[j];
                    ch.curPos[j] = next;
                }
                for (int iter = 0; iter < 4; iter++)
                {
                    ch.curPos[0] = ch.targetPos[0];
                    for (int j = 1; j <= m; j++)
                    {
                        Vector3 restDir = ch.isSleeve ? Vector3.down : (ch.targetPos[j] - ch.targetPos[j - 1]);
                        restDir = (restDir.sqrMagnitude < 1e-8f) ? Vector3.down : restDir.normalized;
                        Vector3 d1 = ch.curPos[j] - ch.curPos[j - 1];
                        ch.curPos[j] = ch.curPos[j - 1] + ((d1.magnitude > 1e-6f) ? d1.normalized : restDir) * ch.segLen[j - 1];
                        for (int ci = 0; ci < capsules.Count; ci++)
                        {
                            float effR = ch.capEffRadius[j][ci];
                            if (effR <= 0f) continue;
                            Vector3 q = ClosestPointOnSegment(ch.curPos[j], capsules[ci].curA, capsules[ci].curB);
                            Vector3 diff = ch.curPos[j] - q;
                            if (diff.magnitude < effR)
                                ch.curPos[j] = q + ((diff.magnitude > 1e-6f) ? diff.normalized : Vector3.up) * effR;
                        }
                    }
                }
                for (int i = 0; i < m; i++)
                {
                    // Read current world direction AFTER parent bone i-1 was already rotated!
                    Vector3 curBoneDir = (i + 1 < m)
                        ? (ch.bones[i + 1].position - ch.bones[i].position)
                        : (ch.bones[m - 1].TransformPoint(ch.tipLocalOffset) - ch.bones[m - 1].position);
                    Vector3 simDir = ch.curPos[i + 1] - ch.curPos[i];
                    if (curBoneDir.sqrMagnitude < 1e-8f || simDir.sqrMagnitude < 1e-8f) continue;
                    Quaternion delta = Quaternion.FromToRotation(curBoneDir.normalized, simDir.normalized);
                    delta.ToAngleAxis(out float ang, out Vector3 axis);
                    if (ang > 180f) ang -= 360f;
                    float lim = (i == 0) ? ch.maxAngleDeg : Mathf.Min(ch.maxAngleDeg, 55f);
                    if (Mathf.Abs(ang) > lim && axis.sqrMagnitude > 1e-6f)
                        delta = Quaternion.AngleAxis(Mathf.Sign(ang) * lim, axis.normalized);
                    ch.bones[i].rotation = delta * ch.bones[i].rotation;
                }
            }
        }

        private static Vector3 ClosestPointOnSegment(Vector3 p, Vector3 a, Vector3 b)
        {
            Vector3 ab = b - a;
            float sq = ab.sqrMagnitude;
            if (sq < 1e-8f) return a;
            return a + ab * Mathf.Clamp01(Vector3.Dot(p - a, ab) / sq);
        }

        private static float DistancePointToSegment(Vector3 p, Vector3 a, Vector3 b)
        {
            return Vector3.Distance(p, ClosestPointOnSegment(p, a, b));
        }
    }

    // ---------- Multi-Clip glTF 2.0 Serializer (Geometry + Skeleton + Animations) ----------

    private static readonly List<byte> _bin = new List<byte>();
    private struct ViewInfo { public int offset, length; }
    private static readonly List<ViewInfo> _views = new List<ViewInfo>();
    private struct AccInfo { public int view, count, ctype; public string type; public float[] min, max; }
    private static readonly List<AccInfo> _accessors = new List<AccInfo>();
    private static readonly Dictionary<SkinnedMeshRenderer, int> _skinOfRenderer = new Dictionary<SkinnedMeshRenderer, int>();

    private static bool ShouldSkipRenderer(Renderer r, HashSet<string> activeNames, bool hasHairCutout)
    {
        if (!r.gameObject.activeInHierarchy || !r.enabled) return true;
        string nl = r.gameObject.name.ToLowerInvariant();
        if (nl.Contains("eye_shadow") || nl.Contains("eyes_shadow") || nl.Contains("eyeshadow")
            || nl.Contains("oralcavity") || nl.Contains("tongue") || nl.Contains("tooth")
            || nl.Contains("teeth") || nl.Contains("shadow") || nl.Contains("collider")
            || nl.Contains("fx_") || nl.Contains("_fx") || nl.Contains("vfx") || nl.Contains("eyelash"))
            return true;
        if (nl.Contains("_lod"))
        {
            string baseNoLod = nl.Replace("_lod", "");
            if (activeNames.Contains(baseNoLod)) return true;
            int idx = nl.IndexOf("_lod", StringComparison.Ordinal);
            string pre = nl.Substring(0, idx);
            string suf = nl.Substring(idx + 4);
            foreach (var other in activeNames)
                if (other != nl && !other.Contains("_lod") && other.StartsWith(pre, StringComparison.Ordinal) && other.EndsWith(suf, StringComparison.Ordinal))
                    return true;
        }
        if (hasHairCutout && nl.Contains("hair") && (nl.Contains("transparent") || nl.Contains("transpant") || nl.EndsWith("_t") || nl.Contains("_t0")))
            return true;
        return false;
    }

    private static void ExportMultiClipGlb(
        GameObject root, Transform[] allTransforms, List<BakedClip> clips, string outPath)
    {
        _bin.Clear();
        _views.Clear();
        _accessors.Clear();
        _skinOfRenderer.Clear();

        var animPosChanged = new bool[allTransforms.Length];
        var animRotChanged = new bool[allTransforms.Length];
        foreach (var cl in clips)
        {
            int nf = cl.framePos.Length;
            for (int i = 0; i < allTransforms.Length; i++)
            {
                if (allTransforms[i] == root.transform) continue;
                var p0 = allTransforms[i].localPosition;
                var r0 = allTransforms[i].localRotation;
                for (int k = 0; k < nf; k++)
                {
                    if ((cl.framePos[k][i] - p0).sqrMagnitude > 1e-8f) animPosChanged[i] = true;
                    if (Quaternion.Angle(cl.frameRot[k][i], r0) > 0.02f) animRotChanged[i] = true;
                }
            }
        }

        var nodes = new List<JB>();
        var nodeOf = new Dictionary<Transform, int>();
        var isStaticNegativeScale = new bool[allTransforms.Length];
        for (int i = 0; i < allTransforms.Length; i++)
        {
            var t = allTransforms[i];
            var jb = new JB().Add("name", Q(t.name));
            var sc = t.localScale;
            bool negScale = sc.x < 0f || sc.y < 0f || sc.z < 0f;
            if (negScale && !animPosChanged[i] && !animRotChanged[i])
            {
                isStaticNegativeScale[i] = true;
                jb.AddRaw("matrix", MatArray(ConvertMatrix(Matrix4x4.TRS(t.localPosition, t.localRotation, sc))));
            }
            else
            {
                var p = t.localPosition;
                var q = t.localRotation;
                jb.AddRaw("translation", "[" + JoinF(new[] { p.x, p.y, -p.z }) + "]");
                jb.AddRaw("rotation", "[" + JoinF(GltfQuat(q)) + "]");
                jb.AddRaw("scale", "[" + JoinF(new[] { sc.x, sc.y, sc.z }) + "]");
            }
            nodes.Add(jb);
            nodeOf[t] = i;
        }
        for (int i = 0; i < allTransforms.Length; i++)
        {
            var t = allTransforms[i];
            if (t.parent != null && nodeOf.ContainsKey(t.parent))
                nodes[nodeOf[t.parent]].Kids(i);
        }

        var activeRenderers = new List<Renderer>();
        var activeNames = new HashSet<string>();
        bool hasHairCutout = false;
        foreach (var r in root.GetComponentsInChildren<Renderer>(true))
        {
            if (!r.gameObject.activeInHierarchy || !r.enabled) continue;
            string nl = r.gameObject.name.ToLowerInvariant();
            activeNames.Add(nl);
            if (nl.Contains("hair") && (nl.Contains("cutout") || nl.EndsWith("_c") || nl.Contains("_c0") || nl.Contains("cut")))
                hasHairCutout = true;
            activeRenderers.Add(r);
        }

        var skins = new List<JB>();
        var materials = new List<JB>();
        var meshes = new List<JB>();
        var matIdxOf = new Dictionary<Material, int>();
        int rootIdx = nodeOf[root.transform];

        foreach (var r in activeRenderers)
        {
            if (ShouldSkipRenderer(r, activeNames, hasHairCutout)) continue;
            Mesh mesh;
            var smr = r as SkinnedMeshRenderer;
            bool skinned = smr != null;
            if (skinned) mesh = smr.sharedMesh;
            else
            {
                var mf = r.GetComponent<MeshFilter>();
                if (mf == null || mf.sharedMesh == null) continue;
                mesh = mf.sharedMesh;
            }
            if (mesh == null) continue;

            Matrix4x4 meshBindToRoot = Matrix4x4.identity;
            if (skinned && smr.bones != null && mesh.bindposes != null)
            {
                int jc = Mathf.Min(smr.bones.Length, mesh.bindposes.Length);
                for (int b = 0; b < jc; b++)
                {
                    if (smr.bones[b] != null)
                    {
                        meshBindToRoot = smr.bones[b].localToWorldMatrix * mesh.bindposes[b];
                        break;
                    }
                }
            }

            int skinIdx = skinned ? GetOrCreateSkin(smr, mesh, nodeOf, skins, rootIdx, meshBindToRoot) : -1;
            var prims = new List<JB>();
            var mats = r.sharedMaterials;
            for (int s = 0; s < mesh.subMeshCount; s++)
            {
                Material mat = (mats != null && mats.Length > 0) ? mats[Mathf.Min(s, mats.Length - 1)] : null;
                int mi = -1;
                if (mat != null && !matIdxOf.TryGetValue(mat, out mi))
                {
                    mi = materials.Count;
                    materials.Add(new JB().Add("name", Q(mat.name)).AddRaw("doubleSided", "true"));
                    matIdxOf[mat] = mi;
                }
                var prim = ExportPrimitive(mesh, s, mi, meshBindToRoot);
                if (prim != null) prims.Add(prim);
            }
            if (prims.Count == 0) continue;

            meshes.Add(new JB().Add("name", Q(r.gameObject.name)).AddArray("primitives", prims));
            int meshIdx = meshes.Count - 1;
            if (skinned)
            {
                nodes.Add(new JB().Add("name", Q(r.gameObject.name + "_skinmesh")).AddInt("mesh", meshIdx).AddInt("skin", skinIdx));
                nodes[rootIdx].Kids(nodes.Count - 1);
            }
            else
            {
                nodes[nodeOf[r.transform]].AddInt("mesh", meshIdx);
            }
        }

        var animObjs = new List<JB>();
        foreach (var cl in clips)
        {
            int nFrames = cl.times.Length;
            int timeAcc = AddAccessor(AddView(ViewBytes(cl.times)), nFrames, "SCALAR", 5126, new[] { cl.times[0] }, new[] { cl.times[nFrames - 1] });
            var samplers = new List<JB>();
            var channels = new List<JB>();
            for (int i = 0; i < allTransforms.Length; i++)
            {
                if (isStaticNegativeScale[i]) continue;
                bool pChg = false, rChg = false;
                var p0 = allTransforms[i].localPosition;
                var r0 = allTransforms[i].localRotation;
                for (int k = 0; k < nFrames; k++)
                {
                    if ((cl.framePos[k][i] - p0).sqrMagnitude > 1e-6f) pChg = true;
                    if (Quaternion.Angle(cl.frameRot[k][i], r0) > 0.35f) rChg = true;
                }
                if (pChg)
                {
                    var posData = new float[nFrames * 3];
                    for (int k = 0; k < nFrames; k++)
                    {
                        var p = cl.framePos[k][i];
                        posData[k * 3] = p.x; posData[k * 3 + 1] = p.y; posData[k * 3 + 2] = -p.z;
                    }
                    int outAcc = AddAccessor(AddView(ViewBytes(posData)), nFrames, "VEC3", 5126, null, null);
                    samplers.Add(new JB().AddInt("input", timeAcc).Add("interpolation", Q("LINEAR")).AddInt("output", outAcc));
                    channels.Add(new JB().AddInt("sampler", samplers.Count - 1).AddRaw("target", "{\"node\":" + i.ToString(Inv) + ",\"path\":\"translation\"}"));
                }
                if (rChg)
                {
                    var rotData = new float[nFrames * 4];
                    float px = 0f, py = 0f, pz = 0f, pw = 1f;
                    for (int k = 0; k < nFrames; k++)
                    {
                        var qg = GltfQuat(cl.frameRot[k][i]);
                        if (k > 0 && (px * qg[0] + py * qg[1] + pz * qg[2] + pw * qg[3]) < 0f)
                        {
                            qg[0] = -qg[0]; qg[1] = -qg[1]; qg[2] = -qg[2]; qg[3] = -qg[3];
                        }
                        px = qg[0]; py = qg[1]; pz = qg[2]; pw = qg[3];
                        rotData[k * 4] = qg[0]; rotData[k * 4 + 1] = qg[1]; rotData[k * 4 + 2] = qg[2]; rotData[k * 4 + 3] = qg[3];
                    }
                    int outAcc = AddAccessor(AddView(ViewBytes(rotData)), nFrames, "VEC4", 5126, null, null);
                    samplers.Add(new JB().AddInt("input", timeAcc).Add("interpolation", Q("LINEAR")).AddInt("output", outAcc));
                    channels.Add(new JB().AddInt("sampler", samplers.Count - 1).AddRaw("target", "{\"node\":" + i.ToString(Inv) + ",\"path\":\"rotation\"}"));
                }
            }
            animObjs.Add(new JB().Add("name", Q(cl.name)).AddArray("channels", channels).AddArray("samplers", samplers));
        }

        var json = new StringBuilder();
        json.Append("{\"asset\":{\"version\":\"2.0\",\"generator\":\"BakeNpcActors\"},");
        json.Append("\"scene\":0,\"scenes\":[{\"nodes\":[").Append(rootIdx).Append("]}],");
        json.Append("\"nodes\":[").Append(Join(nodes)).Append("],");
        json.Append("\"materials\":[").Append(Join(materials)).Append("],");
        json.Append("\"meshes\":[").Append(Join(meshes)).Append("],");
        json.Append("\"skins\":[").Append(Join(skins)).Append("],");
        json.Append("\"animations\":[").Append(Join(animObjs)).Append("],");
        json.Append("\"accessors\":[").Append(JoinAcc()).Append("],");
        json.Append("\"bufferViews\":[").Append(JoinViews()).Append("],");
        json.Append("\"buffers\":[{\"byteLength\":").Append(_bin.Count).Append("}]}");

        var jsonPadded = Pad(Encoding.UTF8.GetBytes(json.ToString()), 0x20);
        var binArr = Pad(_bin.ToArray(), 0);
        using (var fs = new FileStream(outPath, FileMode.Create))
        {
            var w = new BinaryWriter(fs);
            int total = 12 + 8 + jsonPadded.Length + 8 + binArr.Length;
            w.Write(0x46546C67); w.Write(2); w.Write(total);
            w.Write(jsonPadded.Length); w.Write(0x4E4F534A); w.Write(jsonPadded);
            w.Write(binArr.Length); w.Write(0x004E4942); w.Write(binArr);
        }
    }

    private static float[] GltfQuat(Quaternion q)
    {
        float len = Mathf.Sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
        if (len < 1e-6f) return new[] { 0f, 0f, 0f, 1f };
        float inv = 1f / len;
        return new[] { -q.x * inv, -q.y * inv, q.z * inv, q.w * inv };
    }

    private static int GetOrCreateSkin(
        SkinnedMeshRenderer smr, Mesh mesh, Dictionary<Transform, int> nodeOf,
        List<JB> skins, int rootIdx, Matrix4x4 meshBindToRoot)
    {
        if (_skinOfRenderer.TryGetValue(smr, out int existing)) return existing;
        if (smr.bones == null || smr.bones.Length == 0 || mesh.boneWeights == null || mesh.bindposes == null || mesh.bindposes.Length == 0)
        {
            _skinOfRenderer[smr] = -1;
            return -1;
        }
        int jointCount = Mathf.Min(smr.bones.Length, mesh.bindposes.Length);
        var jointNodes = new List<int>();
        var ibms = new float[jointCount * 16];
        var meshBindInv = meshBindToRoot.inverse;
        for (int b = 0; b < jointCount; b++)
        {
            jointNodes.Add((smr.bones[b] != null && nodeOf.ContainsKey(smr.bones[b])) ? nodeOf[smr.bones[b]] : rootIdx);
            var m = ConvertMatrix(mesh.bindposes[b] * meshBindInv);
            for (int col = 0; col < 4; col++)
                for (int row = 0; row < 4; row++)
                    ibms[b * 16 + col * 4 + row] = m[row, col];
        }
        int ibmAcc = AddAccessor(AddView(ViewBytes(ibms)), jointCount, "MAT4", 5126, null, null);
        skins.Add(new JB().AddIntArray("joints", jointNodes).AddInt("inverseBindMatrices", ibmAcc));
        int idx = skins.Count - 1;
        _skinOfRenderer[smr] = idx;
        return idx;
    }

    private static JB ExportPrimitive(Mesh mesh, int submesh, int matIdx, Matrix4x4 meshBindToRoot)
    {
        var verts = mesh.vertices;
        if (verts.Length == 0) return null;
        var normals = mesh.normals;
        var uvs = mesh.uv;
        var tris = mesh.GetTriangles(submesh);
        if (tris.Length == 0) return null;

        var pos = new float[verts.Length * 3];
        var minP = new[] { float.MaxValue, float.MaxValue, float.MaxValue };
        var maxP = new[] { float.MinValue, float.MinValue, float.MinValue };
        for (int i = 0; i < verts.Length; i++)
        {
            var vp = meshBindToRoot.MultiplyPoint3x4(verts[i]);
            pos[i * 3] = vp.x; pos[i * 3 + 1] = vp.y; pos[i * 3 + 2] = -vp.z;
            for (int k = 0; k < 3; k++)
            {
                float val = pos[i * 3 + k];
                if (val < minP[k]) minP[k] = val;
                if (val > maxP[k]) maxP[k] = val;
            }
        }
        int posAcc = AddAccessor(AddView(ViewBytes(pos)), verts.Length, "VEC3", 5126, minP, maxP);
        var prim = new JB();
        var attrs = "{\"POSITION\":" + posAcc;

        if (normals != null && normals.Length == verts.Length)
        {
            var normalMat = meshBindToRoot.inverse.transpose;
            var nrm = new float[verts.Length * 3];
            for (int i = 0; i < verts.Length; i++)
            {
                var n = normalMat.MultiplyVector(normals[i]).normalized;
                var v = new Vector3(n.x, n.y, -n.z).normalized;
                nrm[i * 3] = v.x; nrm[i * 3 + 1] = v.y; nrm[i * 3 + 2] = v.z;
            }
            attrs += ",\"NORMAL\":" + AddAccessor(AddView(ViewBytes(nrm)), verts.Length, "VEC3", 5126, null, null);
        }
        if (uvs != null && uvs.Length == verts.Length)
        {
            var uv = new float[verts.Length * 2];
            for (int i = 0; i < verts.Length; i++) { uv[i * 2] = uvs[i].x; uv[i * 2 + 1] = 1f - uvs[i].y; }
            attrs += ",\"TEXCOORD_0\":" + AddAccessor(AddView(ViewBytes(uv)), verts.Length, "VEC2", 5126, null, null);
        }
        var bw = mesh.boneWeights;
        if (bw != null && bw.Length == verts.Length && mesh.bindposes != null && mesh.bindposes.Length > 0)
        {
            int jointCount = mesh.bindposes.Length;
            var joints = new ushort[verts.Length * 4];
            var wts = new float[verts.Length * 4];
            for (int i = 0; i < verts.Length; i++)
            {
                var w = bw[i];
                joints[i * 4] = (ushort)Mathf.Min(w.boneIndex0, jointCount - 1);
                joints[i * 4 + 1] = (ushort)Mathf.Min(w.boneIndex1, jointCount - 1);
                joints[i * 4 + 2] = (ushort)Mathf.Min(w.boneIndex2, jointCount - 1);
                joints[i * 4 + 3] = (ushort)Mathf.Min(w.boneIndex3, jointCount - 1);
                wts[i * 4] = w.weight0; wts[i * 4 + 1] = w.weight1; wts[i * 4 + 2] = w.weight2; wts[i * 4 + 3] = w.weight3;
            }
            var jbBytes = new byte[joints.Length * 2];
            Buffer.BlockCopy(joints, 0, jbBytes, 0, jbBytes.Length);
            int jAcc = AddAccessor(AddView(jbBytes), verts.Length, "VEC4", 5123, null, null);
            int wAcc = AddAccessor(AddView(ViewBytes(wts)), verts.Length, "VEC4", 5126, null, null);
            attrs += ",\"JOINTS_0\":" + jAcc + ",\"WEIGHTS_0\":" + wAcc;
        }
        attrs += "}";
        var flipped = (meshBindToRoot.determinant < 0f) ? tris : FlipWindings(tris);
        var triBytes = new byte[flipped.Length * 4];
        Buffer.BlockCopy(flipped, 0, triBytes, 0, triBytes.Length);
        prim.AddRaw("attributes", attrs);
        prim.AddInt("indices", AddAccessor(AddView(triBytes), flipped.Length, "SCALAR", 5125, null, null));
        prim.AddInt("mode", 4);
        if (matIdx >= 0) prim.AddInt("material", matIdx);
        return prim;
    }

    private static int AddView(byte[] bytes)
    {
        while (_bin.Count % 4 != 0) _bin.Add(0);
        _views.Add(new ViewInfo { offset = _bin.Count, length = bytes.Length });
        _bin.AddRange(bytes);
        return _views.Count - 1;
    }

    private static int AddAccessor(int view, int count, string type, int ctype, float[] min, float[] max)
    {
        _accessors.Add(new AccInfo { view = view, count = count, type = type, ctype = ctype, min = min, max = max });
        return _accessors.Count - 1;
    }

    private static byte[] ViewBytes(float[] data)
    {
        var bytes = new byte[data.Length * 4];
        Buffer.BlockCopy(data, 0, bytes, 0, bytes.Length);
        return bytes;
    }

    private static int[] FlipWindings(int[] tris)
    {
        var res = (int[])tris.Clone();
        for (int i = 0; i + 2 < res.Length; i += 3) { int t = res[i + 1]; res[i + 1] = res[i + 2]; res[i + 2] = t; }
        return res;
    }

    private static Matrix4x4 ConvertMatrix(Matrix4x4 m)
    {
        var r = m;
        for (int j = 0; j < 4; j++) r[2, j] = -r[2, j];
        for (int i = 0; i < 4; i++) r[i, 2] = -r[i, 2];
        return r;
    }

    private static string MatArray(Matrix4x4 m)
    {
        var sb = new StringBuilder("[");
        for (int col = 0; col < 4; col++)
            for (int row = 0; row < 4; row++)
                sb.Append(m[row, col].ToString("R", Inv)).Append((col == 3 && row == 3) ? "]" : ",");
        return sb.ToString();
    }

    private static byte[] Pad(byte[] src, byte fill)
    {
        if (src.Length % 4 == 0) return src;
        var grown = new byte[((src.Length / 4) + 1) * 4];
        Array.Copy(src, grown, src.Length);
        for (int i = src.Length; i < grown.Length; i++) grown[i] = fill;
        return grown;
    }

    private static string JoinViews()
    {
        var parts = new List<string>();
        foreach (var v in _views) parts.Add("{\"buffer\":0,\"byteOffset\":" + v.offset + ",\"byteLength\":" + v.length + "}");
        return string.Join(",", parts.ToArray());
    }

    private static string JoinAcc()
    {
        var parts = new List<string>();
        foreach (var a in _accessors)
        {
            var s = "{\"bufferView\":" + a.view + ",\"componentType\":" + a.ctype + ",\"count\":" + a.count + ",\"type\":" + Q(a.type);
            if (a.min != null) s += ",\"min\":[" + JoinF(a.min) + "],\"max\":[" + JoinF(a.max) + "]";
            parts.Add(s + "}");
        }
        return string.Join(",", parts.ToArray());
    }

    private static string JoinF(float[] v)
    {
        var parts = new List<string>();
        foreach (var x in v) parts.Add(x.ToString("R", Inv));
        return string.Join(",", parts.ToArray());
    }

    private static string Join(List<JB> items)
    {
        var parts = new List<string>();
        foreach (var i in items) parts.Add(i.ToString());
        return string.Join(",", parts.ToArray());
    }

    private class JB
    {
        private readonly StringBuilder _sb = new StringBuilder("{");
        private bool _first = true;
        private readonly List<int> _kids = new List<int>();
        public JB Add(string key, string rawValue) { Comma(); _sb.Append(Q(key)).Append(":").Append(rawValue); return this; }
        public JB AddRaw(string key, string rawValue) { return Add(key, rawValue); }
        public JB AddInt(string key, int v) { Comma(); _sb.Append(Q(key)).Append(":").Append(v.ToString(Inv)); return this; }
        public JB AddArray(string key, List<JB> items) { Comma(); _sb.Append(Q(key)).Append(":[").Append(Join(items)).Append("]"); return this; }
        public JB AddIntArray(string key, List<int> idx)
        {
            Comma(); _sb.Append(Q(key)).Append(":[");
            for (int i = 0; i < idx.Count; i++) _sb.Append(idx[i].ToString(Inv)).Append(i + 1 < idx.Count ? "," : "");
            _sb.Append("]"); return this;
        }
        public JB Kids(int idx) { _kids.Add(idx); return this; }
        private void Comma() { if (!_first) _sb.Append(","); _first = false; }
        public override string ToString()
        {
            var s = _sb.ToString();
            if (_kids.Count > 0)
            {
                if (!_first) s += ",";
                s += Q("children") + ":[";
                for (int i = 0; i < _kids.Count; i++) s += _kids[i].ToString(Inv) + (i + 1 < _kids.Count ? "," : "");
                s += "]";
            }
            return s + "}";
        }
    }

    private static string Q(string s)
    {
        if (s == null) return "\"\"";
        var sb = new StringBuilder("\"");
        foreach (var c in s)
        {
            if (c == '"') sb.Append("\\\"");
            else if (c == '\\') sb.Append("\\\\");
            else if (c < 32) sb.Append(' ');
            else sb.Append(c);
        }
        return sb.Append("\"").ToString();
    }
}
"""


def run_stage_unity(
    archetypes: list[dict[str, Any]],
    bundles_dir: Path,
    work_dir: Path,
    unity_exe: Path,
    unity_project: Path,
) -> None:
    work_dir.mkdir(parents=True, exist_ok=True)
    editor_dir = unity_project / "Assets" / "Editor"
    editor_dir.mkdir(parents=True, exist_ok=True)
    cs_path = editor_dir / "BakeNpcActors.cs"
    cs_path.write_text(UNITY_CS_TEMPLATE, encoding="ascii")

    job_lines = ["# slot\tcode\tbundlePath\tidleClip\tidleFrames\ttalkClip\ttalkFrames"]
    for a in archetypes:
        g = "female" if a.get("gender", "male").lower() == "female" else "male"
        g_spec = CLIP_SPEC_BY_GENDER[g]
        idle_c = ",".join(g_spec["idle"]["candidates"])
        talk_c = ",".join(g_spec["talk"]["candidates"])
        job_lines.append(
            f"{a['slot']}\t{a['rawPrefabName']}\t{a['bundlePath']}\t{idle_c}\t{g_spec['idle']['frames']}\t{talk_c}\t{g_spec['talk']['frames']}"
        )
    jobs_path = work_dir / "unity_jobs.tsv"
    jobs_path.write_text("\n".join(job_lines) + "\n", encoding="utf-8")

    log_path = work_dir / "bake_npc_actors.log"
    done_path = work_dir / "bake_npc_actors.done"
    if done_path.is_file():
        done_path.unlink()

    cmd = [
        str(unity_exe),
        "-batchmode",
        "-nographics",
        "-projectPath",
        str(unity_project),
        "-executeMethod",
        "BakeNpcActors.RunFromCli",
        "-wuxiaBundlesDir",
        str(bundles_dir),
        "-npcWorkDir",
        str(work_dir),
        "-logFile",
        str(log_path),
    ]
    print(f"[STAGE 2] Launching Unity batch baker for {len(archetypes)} NPCs -> {work_dir / 'raw_glb'}")
    proc = subprocess.run(cmd, check=False)
    done_code = done_path.read_text(encoding="utf-8").strip() if done_path.is_file() else "missing"
    print(f"[STAGE 2] Unity exited code={proc.returncode} done={done_code} log={log_path}")
    if proc.returncode != 0 or done_code != "0":
        tail = "\n".join(log_path.read_text(encoding="utf-8", errors="replace").splitlines()[-40:]) if log_path.is_file() else ""
        raise RuntimeError(f"Unity NPC bake failed (rc={proc.returncode}, done={done_code}):\n{tail}")


# ============================================================================
# STAGE 3: BLENDER 5.2 DECIMATION, TEXTURE PACKING, VERIFICATION & PROOF SHEET
# ============================================================================

def _inspect_glb_binary(glb_path: Path) -> dict[str, Any]:
    with glb_path.open("rb") as f:
        magic, _ver, total_len = struct.unpack("<4sII", f.read(12))
        if magic != b"glTF":
            raise ValueError(f"Invalid GLB magic in {glb_path}")
        chunk_len, _chunk_type = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(chunk_len).decode("utf-8"))

    anim_info: dict[str, float] = {}
    for anim in gltf.get("animations", []):
        max_t = 0.0
        for sampler in anim.get("samplers", []):
            acc = gltf["accessors"][sampler["input"]]
            if "max" in acc and acc["max"]:
                max_t = max(max_t, float(acc["max"][0]))
        anim_info[anim.get("name", "")] = round(max_t, 3)

    tri_count = 0
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            if "indices" in prim:
                tri_count += int(gltf["accessors"][prim["indices"]]["count"]) // 3
            else:
                pos_idx = prim.get("attributes", {}).get("POSITION")
                if pos_idx is not None:
                    tri_count += int(gltf["accessors"][pos_idx]["count"]) // 3

    mat_info = [(m.get("name"), m.get("alphaMode", "OPAQUE")) for m in gltf.get("materials", [])]
    images = [img.get("mimeType", "unknown") for img in gltf.get("images", [])]
    return {
        "bytes": total_len,
        "kb": round(total_len / 1024.0, 1),
        "meshCount": len(gltf.get("meshes", [])),
        "skinCount": len(gltf.get("skins", [])),
        "triCount": tri_count,
        "clips": anim_info,
        "materials": mat_info,
        "imagesCount": len(images),
        "imageMimes": sorted(set(images)),
    }


def _run_blender_worker(args: argparse.Namespace) -> None:
    import bpy  # type: ignore
    import numpy as np
    from mathutils import Euler, Vector  # type: ignore

    catalog_path = Path(args.catalog)
    work_dir = Path(args.work_dir)
    only_slots = set(args.only.split(",")) if args.only else None
    archetypes = load_archetypes(catalog_path, only_slots)
    tex_index: dict[str, dict[str, Any]] = json.loads((work_dir / "npc_tex_index.json").read_text(encoding="utf-8"))
    raw_dir = work_dir / "raw_glb"

    def count_tris(mesh_data: Any) -> int:
        return sum(max(0, len(p.vertices) - 2) for p in mesh_data.polygons)

    def classify_role(obj: Any) -> str:
        nl = obj.name.lower()
        if any(k in nl for k in ("eye", "mouth", "eyebrow", "eyeblow")):
            return "eye"
        if any(k in nl for k in ("head", "face")):
            return "head"
        if any(k in nl for k in ("hair", "beard", "bread", "hat", "decor", "bead", "basket", "bag")):
            return "detail"
        return "body"

    def allocate_budgets(meshes: list[Any], total_budget: int) -> dict[Any, int]:
        raw = {m: count_tris(m.data) for m in meshes}
        if sum(raw.values()) <= total_budget:
            return raw
        weights = {"eye": 1.6, "head": 1.45, "detail": 1.15, "body": 0.90}
        mins = {"eye": 120, "head": 450, "detail": 260, "body": 350}
        w_sum = sum(raw[m] * weights[classify_role(m)] for m in meshes)
        out: dict[Any, int] = {}
        for m in meshes:
            r = classify_role(m)
            share = total_budget * (raw[m] * weights[r]) / max(1.0, w_sum)
            out[m] = min(raw[m], max(mins[r], int(round(share))))
        cur = sum(out.values())
        if cur > total_budget:
            scale = total_budget / float(cur)
            for m in meshes:
                out[m] = min(raw[m], max(96, int(round(out[m] * scale))))
        return out

    def decimate_to_budget(obj: Any, target_tris: int, preserve_uv: bool = True) -> int:
        cur = count_tris(obj.data)
        if cur <= target_tris or cur < 64:
            return cur
        ratio = max(0.03, min(0.98, target_tris / float(cur)))
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new(name="NPC_Decimate", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        if preserve_uv:
            mod.delimit = {"UV"}
        # Move decimate before Armature modifier so rest-pose geometry decimates cleanly without spikes
        try:
            bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
        except Exception:
            pass
        bpy.ops.object.modifier_apply(modifier=mod.name)
        after = count_tris(obj.data)
        if after > int(target_tris * 1.12) and preserve_uv:
            ratio2 = max(0.03, min(0.95, target_tris / float(max(1, after))))
            mod2 = obj.modifiers.new(name="NPC_Decimate2", type="DECIMATE")
            mod2.decimate_type = "COLLAPSE"
            mod2.ratio = ratio2
            mod2.use_collapse_triangulate = True
            try:
                bpy.ops.object.modifier_move_to_index(modifier=mod2.name, index=0)
            except Exception:
                pass
            bpy.ops.object.modifier_apply(modifier=mod2.name)
            after = count_tris(obj.data)
        return after

    def find_ancestor_bone_name(obj: Any, arm: Any) -> str:
        bone_names = {b.name: b.name for b in arm.data.bones}
        bone_low = {b.name.lower(): b.name for b in arm.data.bones}
        cur = obj
        while cur is not None:
            if cur.parent_type == "BONE" and cur.parent_bone and cur.parent_bone in bone_names:
                return cur.parent_bone
            if cur.parent is not None:
                pnm = cur.parent.name
                if pnm in bone_names:
                    return pnm
                if pnm.lower() in bone_low:
                    return bone_low[pnm.lower()]
            cur = cur.parent
        for fallback in ("Bip001 Spine2", "Bip001 Head", "Bip001 Pelvis", "Bip001"):
            if fallback in bone_names:
                return fallback
        return arm.data.bones[0].name

    def bind_rigid_mesh_to_bone(mesh_obj: Any, arm: Any) -> None:
        bone_name = find_ancestor_bone_name(mesh_obj, arm)
        if bone_name in arm.data.bones:
            arm.data.bones[bone_name].use_deform = True
        mesh_obj.vertex_groups.clear()
        vg = mesh_obj.vertex_groups.new(name=bone_name)
        vg.add([v.index for v in mesh_obj.data.vertices], 1.0, "REPLACE")
        for mod in list(mesh_obj.modifiers):
            if mod.type == "ARMATURE":
                mesh_obj.modifiers.remove(mod)
        amod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
        amod.object = arm
        amod.use_vertex_groups = True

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

    def clean_loop_action(act: Any, slot: Any) -> tuple[float, float]:
        fcs = collect_fcurves(act, slot)
        f0, f1 = float(act.frame_range[0]), float(act.frame_range[1])
        for fc in fcs:
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
            # Remove horizontal root object drift
            if fc.data_path == "location" and fc.array_index in (0, 1) and len(fc.keyframe_points) >= 2:
                v0 = fc.keyframe_points[0].co.y
                v1 = fc.keyframe_points[-1].co.y
                drift = v1 - v0
                if abs(drift) > 1e-4:
                    span = max(1e-5, f1 - f0)
                    for kp in fc.keyframe_points:
                        kp.co.y -= drift * ((kp.co.x - f0) / span)
            fc.update()
        return f0, max(f0 + 1.0, f1)

    def bind_textures_to_unified(unified: Any, code: str) -> int:
        char_mats = tex_index.get(code, {})
        char_mats_low = {k.lower(): v for k, v in char_mats.items()}
        processed: dict[str, Any] = {}
        loaded_images: dict[str, Any] = {}
        missing_count = 0

        for slot in unified.material_slots:
            mat = slot.material
            if mat is None:
                continue
            canon = re.sub(r"\.\d{3}$", "", mat.name)
            canon = re.sub(r"\s*\(Instance\)$", "", canon, flags=re.IGNORECASE)
            if canon in processed:
                slot.material = processed[canon]
                continue

            info = char_mats.get(canon) or char_mats.get(mat.name) or char_mats_low.get(canon.lower())
            if info is None:
                # Fallback substring match on material name
                cl = canon.lower()
                for mk, mv in char_mats.items():
                    if mk.lower() in cl or cl in mk.lower():
                        info = mv
                        break

            is_cutout = bool((info or {}).get("alpha_clip", False)) or any(
                k in canon.lower() for k in ("hair", "cutout", "beard", "bread", "eyebrow", "eyeblow", "cloth_c")
            )
            albedo_path = (info or {}).get("albedo")
            tint = (info or {}).get("tint", [1.0, 1.0, 1.0, 1.0])

            clean_mat = bpy.data.materials.new(name=canon)
            nt = clean_mat.node_tree
            nt.nodes.clear()
            out_n = nt.nodes.new("ShaderNodeOutputMaterial")
            bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
            nt.links.new(bsdf.outputs["BSDF"], out_n.inputs["Surface"])
            bsdf.inputs["Metallic"].default_value = 0.0
            bsdf.inputs["Roughness"].default_value = 0.84

            if albedo_path and Path(albedo_path).is_file():
                if albedo_path not in loaded_images:
                    img = bpy.data.images.load(str(albedo_path), check_existing=False)
                    img.colorspace_settings.name = "sRGB"
                    img.pack()
                    loaded_images[albedo_path] = img
                tex_n = nt.nodes.new("ShaderNodeTexImage")
                tex_n.image = loaded_images[albedo_path]
                nt.links.new(tex_n.outputs["Color"], bsdf.inputs["Base Color"])
                if is_cutout:
                    gt = nt.nodes.new("ShaderNodeMath")
                    gt.operation = "GREATER_THAN"
                    gt.inputs[1].default_value = 0.42
                    nt.links.new(tex_n.outputs["Alpha"], gt.inputs[0])
                    nt.links.new(gt.outputs["Value"], bsdf.inputs["Alpha"])
            else:
                missing_count += 1
                bsdf.inputs["Base Color"].default_value = (tint[0], tint[1], tint[2], 1.0)

            if is_cutout:
                clean_mat.use_backface_culling = False
                if hasattr(clean_mat, "blend_method"):
                    clean_mat.blend_method = "CLIP"
                if hasattr(clean_mat, "alpha_threshold"):
                    clean_mat.alpha_threshold = 0.42
            else:
                clean_mat.use_backface_culling = True
                if hasattr(clean_mat, "blend_method"):
                    clean_mat.blend_method = "OPAQUE"

            processed[canon] = clean_mat
            slot.material = clean_mat
        return missing_count

    def measure_bbox(unified: Any, arm: Any, idle_act: Any, idle_slot: Any) -> tuple[Any, Any, float]:
        if not arm.animation_data:
            arm.animation_data_create()
        arm.animation_data.action = idle_act
        if idle_slot is not None and hasattr(arm.animation_data, "action_slot"):
            arm.animation_data.action_slot = idle_slot
        bpy.context.scene.frame_set(0)
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        eo = unified.evaluated_get(dg)
        me = eo.to_mesh()
        mins = Vector((1e9, 1e9, 1e9))
        maxs = Vector((-1e9, -1e9, -1e9))
        for v in me.vertices:
            co = eo.matrix_world @ v.co
            mins.x = min(mins.x, co.x); mins.y = min(mins.y, co.y); mins.z = min(mins.z, co.z)
            maxs.x = max(maxs.x, co.x); maxs.y = max(maxs.y, co.y); maxs.z = max(maxs.z, co.z)
        eo.to_mesh_clear()

        toe_diff_y = 0.0
        pb = arm.pose.bones
        foot = next((b for b in pb if "l foot" in b.name.lower() or "foot_l" in b.name.lower()), None)
        toe = next((b for b in pb if "l toe" in b.name.lower() or "toe_l" in b.name.lower()), None)
        if foot and toe:
            fp = arm.matrix_world @ foot.head
            tp = arm.matrix_world @ toe.head
            toe_diff_y = float(tp.y - fp.y)
        arm.animation_data.action = None
        return mins, maxs, toe_diff_y

    def verify_reimport(glb_path: Path) -> dict[str, Any]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(glb_path))
        arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
        meshes = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("Icosphere")]
        idle_act = bpy.data.actions.get("idle")
        if arm and arm.animation_data and idle_act:
            arm.animation_data.action = idle_act
            if hasattr(idle_act, "slots") and len(idle_act.slots) > 0:
                arm.animation_data.action_slot = idle_act.slots[0]
        bpy.context.scene.frame_set(0)
        bpy.context.view_layer.update()

        dg = bpy.context.evaluated_depsgraph_get()
        mins = Vector((1e9, 1e9, 1e9))
        maxs = Vector((-1e9, -1e9, -1e9))
        for m in meshes:
            eo = m.evaluated_get(dg)
            me = eo.to_mesh()
            for v in me.vertices:
                co = eo.matrix_world @ v.co
                mins.x = min(mins.x, co.x); mins.y = min(mins.y, co.y); mins.z = min(mins.z, co.z)
                maxs.x = max(maxs.x, co.x); maxs.y = max(maxs.y, co.y); maxs.z = max(maxs.z, co.z)
            eo.to_mesh_clear()

        facing_ok = True
        toe_diff_y = 0.0
        if arm:
            pb = arm.pose.bones
            foot = next((b for b in pb if "l foot" in b.name.lower() or "foot_l" in b.name.lower()), None)
            toe = next((b for b in pb if "l toe" in b.name.lower() or "toe_l" in b.name.lower()), None)
            if foot and toe:
                fp = arm.matrix_world @ foot.head
                tp = arm.matrix_world @ toe.head
                toe_diff_y = float(tp.y - fp.y)
                facing_ok = toe_diff_y < 0.0
        radius_m = round(0.5 * max(0.38, 0.5 * ((maxs.x - mins.x) + (maxs.y - mins.y))), 3)
        return {
            "minZ": round(float(mins.z), 4),
            "maxZ": round(float(maxs.z), 4),
            "heightM": round(float(maxs.z - mins.z), 3),
            "radiusM": radius_m,
            "facingPlusZ": facing_ok,
            "toeDiffY": round(toe_diff_y, 4),
        }

    if not args.proof_only:
        OUT_ACTORS_DIR.mkdir(parents=True, exist_ok=True)
        manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8")) if MANIFEST_PATH.is_file() else {
            "schemaVersion": "1.0.0-ws3d-actors",
            "packs": {},
        }

        for idx, arch in enumerate(archetypes, 1):
            slot = arch["slot"]
            pack_id = arch["archetypePackId"]
            code = arch["rawPrefabName"]
            target_tris = min(int(arch.get("targetCompactGlbTris", 3800)), 3850)
            max_tris = max(target_tris + 450, 4400)
            if pack_id in EXISTING_PROTECTED_PACKS:
                raise RuntimeError(f"Refusing to overwrite protected pack: {pack_id}")

            raw_glb = raw_dir / f"{code}_raw.glb"
            if not raw_glb.is_file():
                raise FileNotFoundError(f"Missing raw GLB from Unity stage: {raw_glb}")

            out_glb = OUT_ACTORS_DIR / f"{pack_id}.glb"
            print(f"\n[STAGE 3] [{idx}/{len(archetypes)}] Packing {slot} {pack_id} ({code}) -> {out_glb.name}")
            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.context.scene.render.fps = BLENDER_FPS
            bpy.ops.import_scene.gltf(filepath=str(raw_glb))

            arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
            if arm is None:
                raise RuntimeError(f"No Armature in {raw_glb}")

            # Collect idle and talk actions imported from raw multi-clip GLB
            actions_by_key: dict[str, tuple[Any, Any, float, float]] = {}
            for act in list(bpy.data.actions):
                al = act.name.lower()
                key = "idle" if al == "idle" or al.startswith("idle") else ("talk" if al == "talk" or al.startswith("talk") else None)
                if key is None or key in actions_by_key:
                    continue
                act.name = key
                act.use_fake_user = True
                slot_obj = act.slots[0] if (hasattr(act, "slots") and len(act.slots) > 0) else None
                af0, af1 = clean_loop_action(act, slot_obj)
                actions_by_key[key] = (act, slot_obj, af0, af1)

            if "idle" not in actions_by_key or "talk" not in actions_by_key:
                raise RuntimeError(f"{code}: expected idle & talk clips, got {list(actions_by_key.keys())}")

            # Drop Icosphere bone shapes
            for o in list(bpy.data.objects):
                if o.type == "MESH" and o.parent is None and o.name.lower().startswith("icosphere"):
                    bpy.data.objects.remove(o, do_unlink=True)

            kept_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
            if not kept_meshes:
                raise RuntimeError(f"{code}: no meshes found in {raw_glb}")

            prev_pose = arm.data.pose_position
            arm.data.pose_position = "REST"
            bpy.context.view_layer.update()

            # Bind any rigid MeshRenderer prop (e.g. bamboo herb basket, hat, beads) to its exact ancestor bone
            for m in kept_meshes:
                if not any(mod.type == "ARMATURE" for mod in m.modifiers):
                    bind_rigid_mesh_to_bone(m, arm)

            arm_world = arm.matrix_world.copy()
            arm.parent = None
            arm.matrix_world = arm_world

            for m in kept_meshes:
                mw = m.matrix_world.copy()
                m.parent = None
                m.matrix_world = mw
                arm_mods = [mod for mod in m.modifiers if mod.type == "ARMATURE"]
                if not arm_mods:
                    amod = m.modifiers.new(name="Armature", type="ARMATURE")
                    amod.object = arm
                else:
                    for am in arm_mods:
                        am.object = arm

            for o in list(bpy.data.objects):
                if o != arm and o not in kept_meshes:
                    bpy.data.objects.remove(o, do_unlink=True)

            raw_tris = sum(count_tris(m.data) for m in kept_meshes)
            budgets = allocate_budgets(kept_meshes, target_tris)
            for m in kept_meshes:
                decimate_to_budget(m, budgets[m], preserve_uv=True)

            bpy.ops.object.select_all(action="DESELECT")
            for m in kept_meshes:
                m.select_set(True)
            bpy.context.view_layer.objects.active = kept_meshes[0]
            if len(kept_meshes) > 1:
                bpy.ops.object.join()
            unified = bpy.context.view_layer.objects.active
            unified.name = f"{pack_id}_mesh"
            unified.data.name = f"{pack_id}_geo"

            for mod in list(unified.modifiers):
                unified.modifiers.remove(mod)
            amod = unified.modifiers.new(name="Armature", type="ARMATURE")
            amod.object = arm
            amod.use_vertex_groups = True

            joined_tris = count_tris(unified.data)
            if joined_tris > max_tris:
                joined_tris = decimate_to_budget(unified, target_tris, preserve_uv=False)
            unified.data.validate(verbose=False)

            bpy.ops.object.select_all(action="DESELECT")
            unified.select_set(True)
            bpy.context.view_layer.objects.active = unified
            bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
            bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)

            arm.data.pose_position = prev_pose
            bpy.context.view_layer.update()

            missing_mats = bind_textures_to_unified(unified, code)

            idle_act, idle_slot, _, _ = actions_by_key["idle"]
            mins, maxs, toe_diff_y = measure_bbox(unified, arm, idle_act, idle_slot)
            raw_h = max(0.2, float(maxs.z - mins.z))
            # Preserve natural Co Long NPC proportions (typical 1.65m-1.92m); only clamp extreme outliers
            target_h = max(1.62, min(1.94, raw_h))
            scale_f = target_h / raw_h
            rot_z = math.pi if toe_diff_y > 0.0 else 0.0
            cx = 0.5 * (float(mins.x) + float(maxs.x))
            cy = 0.5 * (float(mins.y) + float(maxs.y))
            offset_z = -float(mins.z) * scale_f
            # Keep ActorRoot horizontally centered after optional 180 deg Z turn
            off_x = (cx if rot_z > 1.0 else -cx) * scale_f
            off_y = (cy if rot_z > 1.0 else -cy) * scale_f

            actor_root = bpy.data.objects.new("ActorRoot", None)
            bpy.context.scene.collection.objects.link(actor_root)
            actor_root.rotation_mode = "XYZ"
            actor_root.rotation_euler = Euler((0.0, 0.0, rot_z), "XYZ")
            actor_root.scale = (scale_f, scale_f, scale_f)
            actor_root.location = (off_x, off_y, offset_z)

            arm.data.pose_position = "REST"
            bpy.context.view_layer.update()
            u_world = unified.matrix_world.copy()
            arm_inv = arm.matrix_world.inverted()
            unified.parent = arm
            unified.matrix_parent_inverse = arm_inv
            unified.matrix_world = u_world
            arm.parent = actor_root
            arm.data.pose_position = prev_pose
            bpy.context.view_layer.update()

            if not arm.animation_data:
                arm.animation_data_create()
            for trk in list(arm.animation_data.nla_tracks):
                arm.animation_data.nla_tracks.remove(trk)
            arm.animation_data.action = None

            for key in ("idle", "talk"):
                act_obj, act_slot, af0, af1 = actions_by_key[key]
                trk = arm.animation_data.nla_tracks.new()
                trk.name = key
                strip = trk.strips.new(key, int(round(af0)), act_obj)
                if act_slot is not None and hasattr(strip, "action_slot"):
                    strip.action_slot = act_slot
                strip.action_frame_start = af0
                strip.action_frame_end = af1
                strip.frame_start = af0
                strip.frame_end = af1
                trk.mute = False

            bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

            bpy.ops.export_scene.gltf(
                filepath=str(out_glb),
                export_format="GLB",
                export_yup=True,
                export_apply=False,
                export_texcoords=True,
                export_normals=True,
                export_tangents=False,
                export_materials="EXPORT",
                export_image_format="AUTO",
                export_skins=True,
                export_all_influences=False,
                export_animations=True,
                export_animation_mode="NLA_TRACKS",
                export_nla_strips=True,
                export_merge_animation="NLA_TRACK",
                export_anim_single_armature=True,
                export_frame_step=2,
                export_optimize_animation_size=True,
                export_reset_pose_bones=True,
                export_bake_animation=False,
            )

            info = _inspect_glb_binary(out_glb)
            reimp = verify_reimport(out_glb)
            print(
                f"  [OK] {out_glb.name}: {info['kb']} KB | tris={raw_tris}->{info['triCount']} "
                f"| imgs={info['imagesCount']}({','.join(info['imageMimes'])}) missingMats={missing_mats} "
                f"| H={reimp['heightM']}m minZ={reimp['minZ']}m facing+Z={reimp['facingPlusZ']} clips={info['clips']}"
            )

            if "idle" not in info["clips"] or "talk" not in info["clips"]:
                raise RuntimeError(f"{pack_id}: missing idle/talk clips ({info['clips']})")
            if any(bad in info["clips"] for bad in FORBIDDEN_CLIP_TOKENS):
                raise RuntimeError(f"{pack_id}: forbidden clip detected")
            if not reimp["facingPlusZ"]:
                raise RuntimeError(f"{pack_id}: facingPlusZ=False (toeDiffY={reimp['toeDiffY']})")
            if abs(reimp["minZ"]) > 0.04:
                raise RuntimeError(f"{pack_id}: minZ={reimp['minZ']} too far from 0.0")
            if info["imagesCount"] < 1:
                raise RuntimeError(f"{pack_id}: zero embedded textures")

            manifest["packs"][pack_id] = {
                "file": f"{pack_id}.glb",
                "heightM": reimp["heightM"],
                "radiusM": reimp["radiusM"],
                "triCount": info["triCount"],
                "clips": ["idle", "talk"],
                "outlineThickness": 0.01,
            }

        # Write updated manifest preserving all 5 existing packs untouched
        for prot in EXISTING_PROTECTED_PACKS:
            if prot not in manifest["packs"]:
                raise RuntimeError(f"Protected pack {prot} missing from manifest!")
        MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        print(f"\n[STAGE 3] Updated {MANIFEST_PATH} ({len(manifest['packs'])} total packs)")

    # Render 8-NPC idle vs talk verification proof sheet if requested
    if args.proof_out:
        proof_path = Path(args.proof_out)
        _render_idle_talk_proof_sheet(catalog_path, proof_path)


def _render_idle_talk_proof_sheet(catalog_path: Path, proof_path: Path) -> None:
    import bpy  # type: ignore
    from mathutils import Euler, Vector  # type: ignore

    data = json.loads(catalog_path.read_text(encoding="utf-8"))
    by_slot = {a["slot"]: a for a in data.get("archetypes", [])}
    pairs: list[tuple[str, Path]] = []
    for slot, label in PROOF_SLOTS:
        arch = by_slot.get(slot)
        if not arch:
            continue
        p = OUT_ACTORS_DIR / f"{arch['archetypePackId']}.glb"
        if p.is_file():
            pairs.append((label, p))
    if not pairs:
        print("[PROOF] No packed proof GLBs found yet; skipping proof render.")
        return

    print(f"\n[PROOF] Rendering {len(pairs)} NPCs (idle + talk mid-clip) -> {proof_path}")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 2048
    scene.render.resolution_y = 1280
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"

    # Neutral warm-grey studio world
    world = bpy.data.worlds.new("ProofWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.16, 0.17, 0.19, 1.0)
        bg.inputs[1].default_value = 1.0

    # Key + fill + rim lighting
    def add_sun(name: str, rot_deg: tuple[float, float, float], energy: float, color: tuple[float, float, float]) -> None:
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
        scene.collection.objects.link(lo)

    add_sun("KeySun", (52.0, 0.0, -32.0), 2.8, (1.0, 0.96, 0.88))
    add_sun("FillSun", (45.0, 0.0, 145.0), 1.0, (0.78, 0.88, 1.0))

    # Layout: 4 columns x 2 rows of pairs; each cell shows [idle | talk] side-by-side on ground pedestals
    cols = 4
    cell_w = 2.65
    row_h = 2.60
    pair_dx = 0.44

    # Ground baseline strips per row at z = 0.0
    floor_mat = bpy.data.materials.new("ProofFloor")
    bsdf = floor_mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.28, 0.27, 0.24, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.9

    for r_idx in range(2):
        rz = -r_idx * row_h
        bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, 0.0, rz))
        pl = bpy.context.active_object
        pl.scale = (cols * cell_w + 1.0, 1.6, 1.0)
        pl.data.materials.append(floor_mat)

    for idx, (label, glb_path) in enumerate(pairs):
        col = idx % cols
        row = idx // cols
        cx = (col - (cols - 1) * 0.5) * cell_w
        cz = -row * row_h

        for pose_i, (clip_key, frac, yaw_deg) in enumerate((("idle", 0.35, -14.0), ("talk", 0.45, 14.0))):
            before = set(bpy.data.objects)
            bpy.ops.import_scene.gltf(filepath=str(glb_path))
            added = [o for o in bpy.data.objects if o not in before]
            roots = [o for o in added if o.parent is None]
            arm = next((o for o in added if o.type == "ARMATURE"), None)

            holder = bpy.data.objects.new(f"Cell_{idx}_{clip_key}", None)
            scene.collection.objects.link(holder)
            px = cx + (-pair_dx if pose_i == 0 else pair_dx)
            holder.location = (px, 0.0, cz)
            holder.rotation_euler = Euler((0.0, 0.0, math.radians(yaw_deg)), "XYZ")
            for rt in roots:
                rt.parent = holder

            if arm and arm.animation_data:
                target_act = None
                for trk in list(arm.animation_data.nla_tracks):
                    for st in trk.strips:
                        if st.action and (trk.name.lower() == clip_key or st.action.name.lower().startswith(clip_key)):
                            target_act = st.action
                    arm.animation_data.nla_tracks.remove(trk)
                if target_act is None:
                    target_act = next((a for a in bpy.data.actions if a.name.lower().startswith(clip_key)), None)
                if target_act is not None:
                    arm.animation_data.action = target_act
                    if hasattr(target_act, "slots") and len(target_act.slots) > 0:
                        arm.animation_data.action_slot = target_act.slots[0]
                    f0, f1 = float(target_act.frame_range[0]), float(target_act.frame_range[1])
                    sample_f = int(round(f0 + (f1 - f0) * frac))
                    # Bake evaluated mid-clip pose onto mesh so every NPC shows its own mid-clip frame simultaneously
                    scene.frame_set(sample_f)
                    bpy.context.view_layer.update()
                    dg = bpy.context.evaluated_depsgraph_get()
                    for mo in [o for o in added if o.type == "MESH" and not o.name.startswith("Icosphere")]:
                        eo = mo.evaluated_get(dg)
                        baked_me = bpy.data.meshes.new_from_object(eo, preserve_all_data_layers=True, depsgraph=dg)
                        baked_obj = bpy.data.objects.new(f"Baked_{idx}_{clip_key}_{mo.name}", baked_me)
                        baked_obj.matrix_world = eo.matrix_world.copy()
                        scene.collection.objects.link(baked_obj)
                    for o in added:
                        bpy.data.objects.remove(o, do_unlink=True)
                    bpy.data.objects.remove(holder, do_unlink=True)

        # Clean 3D text label beneath each pair
        txt_data = bpy.data.curves.new(name=f"Lbl_{idx}", type="FONT")
        txt_data.body = f"{label}\n[LEFT: idle | RIGHT: talk]"
        txt_data.align_x = "CENTER"
        txt_data.size = 0.14
        txt_obj = bpy.data.objects.new(f"LblObj_{idx}", txt_data)
        txt_obj.location = (cx, -0.55, cz - 0.18)
        txt_obj.rotation_euler = Euler((math.radians(78.0), 0.0, 0.0), "XYZ")
        lbl_mat = bpy.data.materials.new(f"LblMat_{idx}")
        lb = lbl_mat.node_tree.nodes.get("Principled BSDF")
        if lb:
            lb.inputs["Base Color"].default_value = (0.95, 0.92, 0.80, 1.0)
            lb.inputs["Emission Color"].default_value = (0.95, 0.92, 0.80, 1.0)
            lb.inputs["Emission Strength"].default_value = 0.8
        txt_obj.data.materials.append(lbl_mat)
        scene.collection.objects.link(txt_obj)

    cam_data = bpy.data.cameras.new("ProofCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = cols * cell_w + 0.7
    cam_obj = bpy.data.objects.new("ProofCam", cam_data)
    center_z = -0.5 * row_h + 0.88
    cam_obj.location = (0.0, -14.0, center_z + 2.2)
    direction = Vector((0.0, 0.0, center_z)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    proof_path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(proof_path)
    bpy.ops.render.render(write_still=True)
    print(f"[PROOF] Saved {proof_path} ({proof_path.stat().st_size // 1024} KB)")


# ============================================================================
# CLI ORCHESTRATOR
# ============================================================================

def parse_args(argv: list[str]) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Pack all 34 Co Long NPC actors with idle + talk animations.")
    p.add_argument("--catalog", default=str(DEFAULT_CATALOG_PATH))
    p.add_argument("--bundles-dir", default=str(DEFAULT_BUNDLES_DIR))
    p.add_argument("--work-dir", default=str(DEFAULT_WORK_DIR))
    p.add_argument("--unity-exe", default=str(DEFAULT_UNITY_EXE))
    p.add_argument("--unity-project", default=str(DEFAULT_UNITY_PROJECT))
    p.add_argument("--blender-exe", default=str(DEFAULT_BLENDER_EXE))
    p.add_argument("--stage", choices=("all", "tex", "unity", "blender", "proof"), default="all")
    p.add_argument("--only", default="", help="Comma-separated slot or prefab codes (e.g. A1,A14,B13)")
    p.add_argument("--proof-out", default=str(DEFAULT_PROOF_PATH))
    p.add_argument("--blender-worker", action="store_true", help=argparse.SUPPRESS)
    p.add_argument("--proof-only", action="store_true", help=argparse.SUPPRESS)
    return p.parse_args(argv)


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    args = parse_args(argv)

    if args.blender_worker:
        _run_blender_worker(args)
        return

    catalog_path = Path(args.catalog)
    bundles_dir = Path(args.bundles_dir)
    work_dir = Path(args.work_dir)
    only_slots = set(args.only.split(",")) if args.only else None
    archetypes = load_archetypes(catalog_path, only_slots)
    print(f"[PACK_NPC_ACTORS] Selected {len(archetypes)} NPC archetypes (stage={args.stage})")

    if args.stage in ("all", "tex"):
        run_stage_textures(archetypes, bundles_dir, work_dir)

    if args.stage in ("all", "unity"):
        run_stage_unity(archetypes, bundles_dir, work_dir, Path(args.unity_exe), Path(args.unity_project))

    if args.stage in ("all", "blender", "proof"):
        cmd = [
            str(args.blender_exe),
            "-b",
            "-P",
            str(Path(__file__).resolve()),
            "--",
            "--blender-worker",
            "--catalog",
            str(catalog_path),
            "--work-dir",
            str(work_dir),
            "--proof-out",
            str(args.proof_out),
        ]
        if args.only:
            cmd.extend(["--only", args.only])
        if args.stage == "proof":
            cmd.append("--proof-only")
        print(f"[STAGE 3] Launching Blender 5.2 worker ({'proof-only' if args.stage == 'proof' else f'{len(archetypes)} NPCs'})...")
        proc = subprocess.run(cmd, check=False)
        if proc.returncode != 0:
            raise RuntimeError(f"Blender worker failed with exit code {proc.returncode}")

    print("[PACK_NPC_ACTORS] Complete.")


if __name__ == "__main__":
    main()
