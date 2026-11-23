// Batch baker for Wave 1 (M1 Vertical Slice) Wuxia sprite packs:
// Bakes ba026 (3-layer Holdout slots + wp2001a), dd001 (+ wp2001a), bc003 (+ wp3001a socket),
// and za001 across all 7 canonical poses: idle, walk, run, attack, hurt, die, rest.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

public static class BakeWave1M1
{
    private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    private static string ResolveOptionalValue(string cliFlag, string envVar)
    {
        var args = Environment.GetCommandLineArgs();
        for (int i = 0; i + 1 < args.Length; i++)
        {
            if (string.Equals(args[i], cliFlag, StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrWhiteSpace(args[i + 1]))
            {
                return args[i + 1].Trim();
            }
        }
        var envVal = Environment.GetEnvironmentVariable(envVar);
        if (!string.IsNullOrWhiteSpace(envVal))
            return envVal.Trim();
        return null;
    }

    private static string ResolveOptionalPath(string cliFlag, string envVar)
    {
        var v = ResolveOptionalValue(cliFlag, envVar);
        return string.IsNullOrEmpty(v) ? null : Path.GetFullPath(v);
    }

    private static string RequirePath(string cliFlag, string envVar)
    {
        var resolved = ResolveOptionalPath(cliFlag, envVar);
        if (string.IsNullOrEmpty(resolved))
            throw new InvalidOperationException("Missing required path: pass " + cliFlag + " or set " + envVar);
        return resolved;
    }

    private static string RunsDir => RequirePath("-wuxiaRunsDir", "WUXIA_RUNS_DIR");
    private static string BundlesDir => RequirePath("-wuxiaBundlesDir", "WUXIA_BUNDLES_DIR");
    private static string OutRoot => RequirePath("-wuxiaOutRoot", "WUXIA_OUT_ROOT");
    private static string CharBundlePath => Path.Combine(BundlesDir, "character");
    private static string AnimBundlePath => Path.Combine(BundlesDir, "animation");
    private static bool IsHiFpsEnabled()
    {
        string raw = ResolveOptionalValue("-wuxiaHiFps", "WUXIA_HI_FPS");
        return string.Equals(raw, "1", StringComparison.OrdinalIgnoreCase)
            || string.Equals(raw, "true", StringComparison.OrdinalIgnoreCase);
    }

    private static void ResolveActionSampling(
        ActionSpec act, out int frameCount, out float uStart, out float uEnd)
    {
        frameCount = act.frameCount;
        uStart = act.uStart;
        uEnd = act.uEnd;
        if (!IsHiFpsEnabled()) return;
        switch (act.action)
        {
            case "idle": frameCount = 48; uStart = 0.00f; uEnd = 1.00f; break;
            case "walk": frameCount = 24; uStart = 0.00f; uEnd = 0.50f; break;
            case "run": frameCount = 20; uStart = 0.00f; uEnd = 0.50f; break;
            case "attack": frameCount = 24; uStart = 0.02f; uEnd = 0.96f; break;
            case "hurt": frameCount = 14; uStart = 0.02f; uEnd = 0.96f; break;
            case "die": frameCount = 22; uStart = 0.02f; uEnd = 0.96f; break;
            case "rest": frameCount = 24; uStart = 0.52f; uEnd = 0.64f; break;
        }
    }

    private static string GlbWave1Dir => Path.Combine(OutRoot, "glb", IsHiFpsEnabled() ? "wave1_hd30" : "wave1");
    private static string FlagPath => Path.Combine(RunsDir, "bake_wave1_m1.flag");
    private static string DonePath => Path.Combine(RunsDir, "bake_wave1_m1.done");

    private const float SampleFps = 24.0f;

    private struct ActionSpec
    {
        public string action;
        public int frameCount;
        public bool loop;
        public float uStart;
        public float uEnd;
        public bool pingPong;
        public string[] candidates;
    }

    private struct CharSpec
    {
        public string code;
        public bool modularTagging;
        public string weaponPrefabPath;
        public ActionSpec[] actions;
    }

    private static readonly CharSpec[] Wave1Specs = new[]
    {
        new CharSpec
        {
            code = "ba026",
            modularTagging = true,
            weaponPrefabPath = "assets/character/weapon/wp2/wp2001/prefab/wp2001a.prefab",
            actions = new[]
            {
                new ActionSpec { action = "idle",   frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "fight_single_idle04", "fight_empty_idle01" } },
                new ActionSpec { action = "walk",   frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "gl_m_walk001" } },
                new ActionSpec { action = "run",    frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "fight_single_run001", "gl_m_run001" } },
                new ActionSpec { action = "attack", frameCount = 10, loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "gl_skill_single_099" } },
                new ActionSpec { action = "hurt",   frameCount = 6,  loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "fight_single_hurt_l01", "fight_hurta1_l1" } },
                new ActionSpec { action = "die",    frameCount = 8,  loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "fight_diea1", "fight_single_die01" } },
                new ActionSpec { action = "rest",   frameCount = 6,  loop = true,  uStart = 0.45f, uEnd = 0.75f, pingPong = true,  candidates = new[] { "gl_m_stand_sitfoor03" } },
            },
        },
        new CharSpec
        {
            code = "dd001",
            modularTagging = false,
            weaponPrefabPath = "assets/character/weapon/wp2/wp2001/prefab/wp2001a.prefab",
            actions = new[]
            {
                new ActionSpec { action = "idle",   frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "f_single_idle04", "fight_single_idle04" } },
                new ActionSpec { action = "walk",   frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "gl_f_walk001", "f_single_move00" } },
                new ActionSpec { action = "run",    frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "gl_f_run001", "fight_single_run001" } },
                new ActionSpec { action = "attack", frameCount = 10, loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "gl_skill_single_099" } },
                new ActionSpec { action = "hurt",   frameCount = 6,  loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "fight_hurtb1_l1" } },
                new ActionSpec { action = "die",    frameCount = 8,  loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "fight_dieb1" } },
                new ActionSpec { action = "rest",   frameCount = 6,  loop = true,  uStart = 0.55f, uEnd = 0.90f, pingPong = true,  candidates = new[] { "gl_f_stand_sit01" } },
            },
        },
        new CharSpec
        {
            code = "bc003",
            modularTagging = false,
            weaponPrefabPath = "assets/character/weapon/wp3/wp3001/prefab/wp3001a.prefab",
            actions = new[]
            {
                new ActionSpec { action = "idle",   frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "fight_single_idle09" } },
                new ActionSpec { action = "walk",   frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "gl_m_walk001" } },
                new ActionSpec { action = "run",    frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "fight_single_run001" } },
                new ActionSpec { action = "attack", frameCount = 10, loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "gl_skill_single_100" } },
                new ActionSpec { action = "hurt",   frameCount = 6,  loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "fight_hurta1_r1" } },
                new ActionSpec { action = "die",    frameCount = 8,  loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "fight_diec1" } },
                new ActionSpec { action = "rest",   frameCount = 6,  loop = true,  uStart = 0.45f, uEnd = 0.75f, pingPong = true,  candidates = new[] { "gl_m_stand_sitfoor03" } },
            },
        },
        new CharSpec
        {
            code = "za001",
            modularTagging = false,
            weaponPrefabPath = null,
            actions = new[]
            {
                new ActionSpec { action = "idle",   frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "fight_empty_idle01", "fight_empty_idle04" } },
                new ActionSpec { action = "walk",   frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "gl_m_walk001" } },
                new ActionSpec { action = "run",    frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "fight_empty_run001", "fight_single_run001" } },
                new ActionSpec { action = "attack", frameCount = 10, loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "gl_skill_empty_002", "gl_skill_empty_001" } },
                new ActionSpec { action = "hurt",   frameCount = 6,  loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "fight_hurta1_l1", "fight_hurtb1_l1" } },
                new ActionSpec { action = "die",    frameCount = 8,  loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "fight_diea1", "fight_diec1" } },
                new ActionSpec { action = "rest",   frameCount = 6,  loop = true,  uStart = 0.25f, uEnd = 0.75f, pingPong = true,  candidates = new[] { "gl_m_stand_sit01", "gl_za001_bind01" } },
            },
        },
    };

    private static readonly CharSpec[] M2BossSpecs = new[]
    {
        new CharSpec
        {
            code = "bb025",
            modularTagging = false,
            weaponPrefabPath = "assets/character/weapon/wp2/wp2013/prefab/wp2013a.prefab",
            actions = new[]
            {
                new ActionSpec { action = "idle",   frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "fight_single_idle04", "fight_single_idle01" } },
                new ActionSpec { action = "walk",   frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "gl_m_walk001" } },
                new ActionSpec { action = "run",    frameCount = 8,  loop = true,  uStart = 0.00f, uEnd = 1.00f, pingPong = false, candidates = new[] { "fight_single_run001", "gl_m_run001" } },
                new ActionSpec { action = "attack", frameCount = 10, loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "gl_skill_single_010", "gl_skill_single_005", "gl_skill_single_099" } },
                new ActionSpec { action = "hurt",   frameCount = 6,  loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "fight_single_hurt_l01", "fight_hurta1_l1" } },
                new ActionSpec { action = "die",    frameCount = 8,  loop = false, uStart = 0.02f, uEnd = 0.96f, pingPong = false, candidates = new[] { "fight_diea1", "fight_single_die01" } },
                new ActionSpec { action = "rest",   frameCount = 6,  loop = true,  uStart = 0.45f, uEnd = 0.75f, pingPong = true,  candidates = new[] { "gl_m_stand_sitfoor03", "gl_m_stand_sit01" } },
            },
        },
    };

    private static bool _started;
    private static bool _exiting;
    private static int _editWaitTicks;
    private static int _exitCode;

    public static void RunFromCli()
    {
        try
        {
            Directory.CreateDirectory(GlbWave1Dir);
            if (File.Exists(DonePath)) File.Delete(DonePath);
            SessionState.EraseBool("bake_wave1_m1.exiting");
            SessionState.SetInt("bake_wave1_m1.exitCode", 0);
            _started = false;
            _exiting = false;
            _editWaitTicks = 0;

            File.WriteAllText(FlagPath, "wave1");
            Debug.Log("BAKE_WAVE1_START entering Play Mode");
            EditorApplication.isPlaying = true;
        }
        catch (Exception e)
        {
            Debug.LogError("BAKE_WAVE1_START_FAIL " + e);
            try
            {
                var optRuns = ResolveOptionalPath("-wuxiaRunsDir", "WUXIA_RUNS_DIR");
                if (!string.IsNullOrEmpty(optRuns))
                    File.WriteAllText(Path.Combine(optRuns, "bake_wave1_m1.done"), "1");
            }
            catch { }
            EditorApplication.Exit(1);
        }
    }

    [InitializeOnLoad]
    public static class Wave1Watcher
    {
        static Wave1Watcher()
        {
            EditorApplication.update += Tick;
        }
    }

    private static void Tick()
    {
        if (!Application.isBatchMode) return;
        var optRuns = ResolveOptionalPath("-wuxiaRunsDir", "WUXIA_RUNS_DIR");
        if (string.IsNullOrEmpty(optRuns)) return;
        var flagPath = Path.Combine(optRuns, "bake_wave1_m1.flag");
        if (!File.Exists(flagPath)) return;

        if (SessionState.GetBool("bake_wave1_m1.exiting", false) || _exiting)
        {
            if (EditorApplication.isPlaying || EditorApplication.isPlayingOrWillChangePlaymode)
                return;
            _editWaitTicks++;
            if (_editWaitTicks < 2) return;
            var code = SessionState.GetInt("bake_wave1_m1.exitCode", _exitCode);
            try { if (File.Exists(FlagPath)) File.Delete(FlagPath); } catch { }
            SessionState.EraseBool("bake_wave1_m1.exiting");
            SessionState.EraseInt("bake_wave1_m1.exitCode");
            File.WriteAllText(DonePath, code.ToString(Inv));
            Debug.Log("BAKE_WAVE1_EXITNOW code=" + code);
            EditorApplication.Exit(code);
            return;
        }

        if (!EditorApplication.isPlaying || _started) return;
        _started = true;

        int exitCode = 0;
        try
        {
            ExecuteWave1Bakes();
        }
        catch (Exception e)
        {
            exitCode = 1;
            Debug.LogError("BAKE_WAVE1_FATAL " + e);
        }

        _exitCode = exitCode;
        _exiting = true;
        SessionState.SetBool("bake_wave1_m1.exiting", true);
        SessionState.SetInt("bake_wave1_m1.exitCode", exitCode);
        EditorApplication.isPlaying = false;
    }

    // ---------- Secondary Hair & Cloth Physics Solver (120 Hz Verlet) ----------

    private struct BodyCapsuleDef
    {
        public Transform a;
        public Transform b;
        public Transform refNeck;
        public bool isHead;
        public float baseRadius;
        public Vector3 curA;
        public Vector3 curB;
    }

    private class ClothChain
    {
        public Transform[] bones;
        public Vector3[] restLocalPos;
        public Quaternion[] restLocalRot;
        public Vector3 tipLocalOffset;
        public float[] segLen;

        public Vector3[] targetPos;
        public Vector3[] curPos;
        public Vector3[] prevPos;
        public float[][] capEffRadius;

        public float damping;
        public float stiffness;
        public float gravity;
        public float windAmp;
        public float maxAngleDeg;
        public int chainIndex;
    }

    private class ClothChainSim
    {
        public readonly List<ClothChain> chains = new List<ClothChain>();
        public readonly List<BodyCapsuleDef> capsules = new List<BodyCapsuleDef>();
        public readonly bool[] isClothTransform;
        public int totalClothBones;

        public ClothChainSim(Transform[] allTransforms)
        {
            isClothTransform = new bool[allTransforms.Length];
            for (int i = 0; i < allTransforms.Length; i++)
            {
                if (IsClothBoneName(allTransforms[i].name))
                    isClothTransform[i] = true;
            }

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
            Transform lUpperArm = FindNamedBone(allTransforms, "Bip001 L UpperArm");
            Transform lForearm = FindNamedBone(allTransforms, "Bip001 L Forearm");
            Transform rUpperArm = FindNamedBone(allTransforms, "Bip001 R UpperArm");
            Transform rForearm = FindNamedBone(allTransforms, "Bip001 R Forearm");

            if (head != null)
                capsules.Add(new BodyCapsuleDef { a = head, b = head, refNeck = neck, isHead = true, baseRadius = 0.105f });
            if (pelvis != null && spine2 != null)
                capsules.Add(new BodyCapsuleDef { a = pelvis, b = spine2, baseRadius = 0.135f });
            if (lThigh != null && lCalf != null)
                capsules.Add(new BodyCapsuleDef { a = lThigh, b = lCalf, baseRadius = 0.088f });
            if (rThigh != null && rCalf != null)
                capsules.Add(new BodyCapsuleDef { a = rThigh, b = rCalf, baseRadius = 0.088f });
            if (lCalf != null && lFoot != null)
                capsules.Add(new BodyCapsuleDef { a = lCalf, b = lFoot, baseRadius = 0.068f });
            if (rCalf != null && rFoot != null)
                capsules.Add(new BodyCapsuleDef { a = rCalf, b = rFoot, baseRadius = 0.068f });
            if (lUpperArm != null && lForearm != null)
                capsules.Add(new BodyCapsuleDef { a = lUpperArm, b = lForearm, baseRadius = 0.055f });
            if (rUpperArm != null && rForearm != null)
                capsules.Add(new BodyCapsuleDef { a = rUpperArm, b = rForearm, baseRadius = 0.055f });

            UpdateCapsulePositions();

            var uniqueBones = new HashSet<Transform>();
            for (int i = 0; i < allTransforms.Length; i++)
            {
                var t = allTransforms[i];
                if (!IsClothBoneName(t.name)) continue;
                if (t.parent != null && IsClothBoneName(t.parent.name)) continue;

                var path = new List<Transform>();
                CollectLinearBranches(t, path, uniqueBones);
            }
            totalClothBones = uniqueBones.Count;
        }

        public static bool IsClothBoneName(string name)
        {
            if (name == null) return false;
            if (name.StartsWith("Magica", StringComparison.OrdinalIgnoreCase)) return false;
            return name.IndexOf("cloth_", StringComparison.OrdinalIgnoreCase) >= 0
                || name.IndexOf("skirt_", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private void CollectLinearBranches(Transform node, List<Transform> path, HashSet<Transform> uniqueBones)
        {
            path.Add(node);
            var kids = new List<Transform>();
            for (int c = 0; c < node.childCount; c++)
            {
                var ch = node.GetChild(c);
                if (IsClothBoneName(ch.name)) kids.Add(ch);
            }

            if (kids.Count == 0)
            {
                AddChain(path.ToArray(), uniqueBones);
            }
            else
            {
                for (int k = 0; k < kids.Count; k++)
                    CollectLinearBranches(kids[k], path, uniqueBones);
            }
            path.RemoveAt(path.Count - 1);
        }

        private void AddChain(Transform[] bones, HashSet<Transform> uniqueBones)
        {
            int m = bones.Length;
            if (m == 0) return;
            for (int i = 0; i < m; i++) uniqueBones.Add(bones[i]);

            var ch = new ClothChain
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
            };

            AssignPreset(bones[0].name, ch);

            for (int i = 0; i < m; i++)
            {
                ch.restLocalPos[i] = bones[i].localPosition;
                ch.restLocalRot[i] = bones[i].localRotation;
                ch.targetPos[i] = bones[i].position;
            }

            Vector3 lastDir;
            if (m >= 2)
                lastDir = ch.targetPos[m - 1] - ch.targetPos[m - 2];
            else if (bones[0].parent != null)
                lastDir = ch.targetPos[0] - bones[0].parent.position;
            else
                lastDir = Vector3.down;

            if (lastDir.sqrMagnitude < 1e-8f) lastDir = Vector3.down;
            else lastDir.Normalize();

            float tipLen = (m >= 2)
                ? Mathf.Max(0.03f, Vector3.Distance(ch.targetPos[m - 1], ch.targetPos[m - 2]) * 0.85f)
                : 0.06f;
            ch.tipLocalOffset = bones[m - 1].InverseTransformPoint(ch.targetPos[m - 1] + lastDir * tipLen);
            ch.targetPos[m] = ch.targetPos[m - 1] + lastDir * tipLen;

            for (int i = 0; i < m; i++)
                ch.segLen[i] = Mathf.Max(0.01f, Vector3.Distance(ch.targetPos[i], ch.targetPos[i + 1]));

            for (int j = 0; j <= m; j++)
            {
                ch.curPos[j] = ch.targetPos[j];
                ch.prevPos[j] = ch.targetPos[j];
                ch.capEffRadius[j] = new float[capsules.Count];
                for (int ci = 0; ci < capsules.Count; ci++)
                {
                    var cap = capsules[ci];
                    float d = DistancePointToSegment(ch.targetPos[j], cap.curA, cap.curB);
                    ch.capEffRadius[j][ci] = (d < 0.02f) ? 0f : Mathf.Min(cap.baseRadius, d * 0.94f);
                }
            }

            chains.Add(ch);
        }

        private static void AssignPreset(string rootBoneName, ClothChain ch)
        {
            string nl = rootBoneName.ToLowerInvariant();
            if (nl.Contains("hair_tf"))
            {
                ch.damping = 0.86f; ch.stiffness = 0.50f; ch.gravity = 3.0f; ch.windAmp = 0.45f; ch.maxAngleDeg = 12f;
            }
            else if (nl.Contains("hair"))
            {
                ch.damping = 0.90f; ch.stiffness = 0.22f; ch.gravity = 4.5f; ch.windAmp = 0.85f; ch.maxAngleDeg = 24f;
            }
            else if (nl.Contains("rope") || nl.Contains("scarf"))
            {
                ch.damping = 0.91f; ch.stiffness = 0.18f; ch.gravity = 5.0f; ch.windAmp = 1.05f; ch.maxAngleDeg = 24f;
            }
            else if (nl.Contains("cloak") || nl.Contains("_lh") || nl.Contains("_rh"))
            {
                ch.damping = 0.89f; ch.stiffness = 0.22f; ch.gravity = 4.8f; ch.windAmp = 0.95f; ch.maxAngleDeg = 22f;
            }
            else if (nl.Contains("spine2"))
            {
                ch.damping = 0.86f; ch.stiffness = 0.38f; ch.gravity = 4.0f; ch.windAmp = 0.55f; ch.maxAngleDeg = 15f;
            }
            else
            {
                ch.damping = 0.87f; ch.stiffness = 0.24f; ch.gravity = 5.8f; ch.windAmp = 0.80f; ch.maxAngleDeg = 22f;
            }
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
                    if (up.sqrMagnitude < 1e-6f) up = Vector3.up;
                    else up.Normalize();
                    cap.curA = hp;
                    cap.curB = hp + up * 0.14f;
                }
                else
                {
                    cap.curA = cap.a.position;
                    cap.curB = cap.b.position;
                }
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
                for (int i = 0; i < m; i++)
                    ch.targetPos[i] = ch.bones[i].position;
                ch.targetPos[m] = ch.bones[m - 1].TransformPoint(ch.tipLocalOffset);

                float dampStep = Mathf.Pow(ch.damping, dt * 60f);
                float stiffStep = 1f - Mathf.Pow(1f - ch.stiffness * 0.24f, dt * 60f);

                ch.curPos[0] = ch.targetPos[0];
                ch.prevPos[0] = ch.targetPos[0];

                for (int j = 1; j <= m; j++)
                {
                    Vector3 vel = (ch.curPos[j] - ch.prevPos[j]) * dampStep;
                    if (vel.magnitude > 0.10f) vel = vel.normalized * 0.10f;

                    float phase = 2.0f * Mathf.PI * uCycle - j * 0.35f + ch.chainIndex * 0.65f;
                    Vector3 windVec = (windDir * (0.65f + 0.55f * Mathf.Sin(phase))
                                       + windCross * (0.45f * Mathf.Cos(phase))) * ch.windAmp;
                    Vector3 accel = Vector3.down * (ch.gravity * 0.18f) + windVec * 0.90f;
                    Vector3 stepForce = accel * (dt * dt * 16.0f);

                    Vector3 next = ch.curPos[j] + vel + stepForce;
                    float effStiff = stiffStep * (1.0f - 0.50f * ((float)j / m));
                    next = Vector3.Lerp(next, ch.targetPos[j], effStiff);

                    ch.prevPos[j] = ch.curPos[j];
                    ch.curPos[j] = next;
                }

                for (int iter = 0; iter < 3; iter++)
                {
                    ch.curPos[0] = ch.targetPos[0];
                    for (int j = 1; j <= m; j++)
                    {
                        Vector3 restDir = ch.targetPos[j] - ch.targetPos[j - 1];
                        if (restDir.sqrMagnitude < 1e-8f) restDir = Vector3.down;
                        else restDir.Normalize();

                        Vector3 d1 = ch.curPos[j] - ch.curPos[j - 1];
                        float l1 = d1.magnitude;
                        ch.curPos[j] = ch.curPos[j - 1] + ((l1 > 1e-6f) ? (d1 / l1) : restDir) * ch.segLen[j - 1];

                        for (int ci = 0; ci < capsules.Count; ci++)
                        {
                            float effR = ch.capEffRadius[j][ci];
                            if (effR <= 0f) continue;
                            Vector3 q = ClosestPointOnSegment(ch.curPos[j], capsules[ci].curA, capsules[ci].curB);
                            Vector3 diff = ch.curPos[j] - q;
                            float d = diff.magnitude;
                            if (d < effR)
                                ch.curPos[j] = q + ((d > 1e-6f) ? (diff / d) : Vector3.up) * effR;
                        }

                        Vector3 d2 = ch.curPos[j] - ch.curPos[j - 1];
                        float l2 = d2.magnitude;
                        Vector3 curDir = (l2 > 1e-6f) ? (d2 / l2) : restDir;

                        Vector3 refDir = restDir;
                        if (j >= 2)
                        {
                            Vector3 prevRest = ch.targetPos[j - 1] - ch.targetPos[j - 2];
                            Vector3 prevCur = ch.curPos[j - 1] - ch.curPos[j - 2];
                            if (prevRest.sqrMagnitude > 1e-8f && prevCur.sqrMagnitude > 1e-8f)
                            {
                                prevRest.Normalize();
                                prevCur.Normalize();
                                refDir = Quaternion.FromToRotation(prevRest, prevCur) * restDir;
                            }
                        }

                        float ang = Vector3.Angle(refDir, curDir);
                        if (ang > ch.maxAngleDeg)
                        {
                            Vector3 axis = Vector3.Cross(refDir, curDir);
                            if (axis.sqrMagnitude < 1e-8f) axis = Vector3.right;
                            curDir = Quaternion.AngleAxis(ch.maxAngleDeg, axis.normalized) * refDir;
                        }
                        ch.curPos[j] = ch.curPos[j - 1] + curDir * ch.segLen[j - 1];
                    }
                }
            }

            var oriented = new HashSet<Transform>();
            for (int c = 0; c < chains.Count; c++)
            {
                var ch = chains[c];
                int m = ch.bones.Length;
                for (int i = 0; i < m; i++)
                {
                    var bone = ch.bones[i];
                    if (oriented.Contains(bone)) continue;
                    oriented.Add(bone);

                    bone.localPosition = ch.restLocalPos[i];
                    Vector3 curChildPos = (i + 1 < m) ? ch.bones[i + 1].position : bone.TransformPoint(ch.tipLocalOffset);
                    Vector3 curAxis = curChildPos - bone.position;
                    Vector3 simAxis = ch.curPos[i + 1] - bone.position;
                    if (curAxis.sqrMagnitude < 1e-8f || simAxis.sqrMagnitude < 1e-8f) continue;
                    curAxis.Normalize();
                    simAxis.Normalize();

                    float dot = Vector3.Dot(curAxis, simAxis);
                    if (dot < -0.999f)
                    {
                        Vector3 ortho = Vector3.Cross(curAxis, Vector3.right);
                        if (ortho.sqrMagnitude < 1e-6f) ortho = Vector3.Cross(curAxis, Vector3.up);
                        bone.rotation = Quaternion.AngleAxis(179.5f, ortho.normalized) * bone.rotation;
                    }
                    else
                    {
                        bone.rotation = Quaternion.FromToRotation(curAxis, simAxis) * bone.rotation;
                    }
                }
            }
        }

        private static Vector3 ClosestPointOnSegment(Vector3 p, Vector3 a, Vector3 b)
        {
            Vector3 ab = b - a;
            float len2 = ab.sqrMagnitude;
            if (len2 < 1e-8f) return a;
            float t = Mathf.Clamp01(Vector3.Dot(p - a, ab) / len2);
            return a + ab * t;
        }

        private static float DistancePointToSegment(Vector3 p, Vector3 a, Vector3 b)
        {
            return Vector3.Distance(p, ClosestPointOnSegment(p, a, b));
        }
    }

    // ---------- Bundle & Clip Lookup ----------

    private static AssetBundle LoadOrReuseBundle(string filePath, string hint)
    {
        foreach (var b in AssetBundle.GetAllLoadedAssetBundles())
        {
            if (b == null) continue;
            if (string.Equals(b.name, hint, StringComparison.OrdinalIgnoreCase))
                return b;
            if (!b.isStreamedSceneAssetBundle)
            {
                var names = b.GetAllAssetNames();
                if (names != null && names.Length > 0)
                {
                    if (hint == "character" && names[0].IndexOf("assets/character/", StringComparison.OrdinalIgnoreCase) >= 0)
                        return b;
                    if (hint == "animation" && names[0].IndexOf("assets/character/all_action/", StringComparison.OrdinalIgnoreCase) >= 0)
                        return b;
                }
            }
        }
        var loaded = AssetBundle.LoadFromFile(filePath);
        if (loaded == null) throw new InvalidOperationException("Cannot load bundle: " + filePath);
        return loaded;
    }

    private static Dictionary<string, string> ParseBatchListMap(string jsonPath)
    {
        var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (!File.Exists(jsonPath)) return map;
        var json = File.ReadAllText(jsonPath);
        int i = json.IndexOf("\"codes\"", StringComparison.Ordinal);
        if (i < 0) return map;
        while (true)
        {
            i = json.IndexOf("\"code\"", i + 1, StringComparison.Ordinal);
            if (i < 0) break;
            int c0 = json.IndexOf('"', json.IndexOf(':', i) + 1);
            int c1 = json.IndexOf('"', c0 + 1);
            var code = json.Substring(c0 + 1, c1 - c0 - 1);
            int ai = json.IndexOf("\"asset\"", c1, StringComparison.Ordinal);
            if (ai < 0) break;
            int a0 = json.IndexOf('"', json.IndexOf(':', ai) + 1);
            int a1 = json.IndexOf('"', a0 + 1);
            var asset = json.Substring(a0 + 1, a1 - a0 - 1);
            map[code] = asset;
            i = a1;
        }
        return map;
    }

    private static GameObject LoadCharPrefab(AssetBundle charBundle, Dictionary<string, string> batchMap, string code)
    {
        if (batchMap.TryGetValue(code, out string assetPath))
        {
            var pf = charBundle.LoadAsset<GameObject>(assetPath);
            if (pf != null) return pf;
        }
        var needle = "/" + code.ToLowerInvariant() + ".prefab";
        foreach (var name in charBundle.GetAllAssetNames())
        {
            if (name.EndsWith(needle, StringComparison.OrdinalIgnoreCase))
            {
                var pf = charBundle.LoadAsset<GameObject>(name);
                if (pf != null) return pf;
            }
        }
        throw new InvalidOperationException("Character prefab not found: " + code);
    }

    private static AnimationClip FindClipExactOrSub(
        AssetBundle charBundle, AssetBundle animBundle, string[] candidates, out string sourceLabel)
    {
        for (int pass = 0; pass < 2; pass++)
        {
            bool exact = (pass == 0);
            foreach (var cand in candidates)
            {
                var foundAnim = FindClipInBundle(animBundle, cand, exact, out string pAnim);
                if (foundAnim != null)
                {
                    sourceLabel = "animation_bundle:" + pAnim;
                    return foundAnim;
                }
                var foundChar = FindClipInBundle(charBundle, cand, exact, out string pChar);
                if (foundChar != null)
                {
                    sourceLabel = "character_bundle:" + pChar;
                    return foundChar;
                }
            }
        }
        sourceLabel = "missing";
        return null;
    }

    private static AnimationClip FindClipInBundle(
        AssetBundle bundle, string stemOrSub, bool exact, out string matchedPath)
    {
        matchedPath = null;
        if (bundle == null) return null;
        foreach (var n in bundle.GetAllAssetNames())
        {
            if (!n.EndsWith(".anim", StringComparison.OrdinalIgnoreCase)) continue;
            var stem = Path.GetFileNameWithoutExtension(n);
            if (stem.StartsWith("__preview__", StringComparison.OrdinalIgnoreCase)) continue;
            bool match = exact
                ? string.Equals(stem, stemOrSub, StringComparison.OrdinalIgnoreCase)
                : stem.IndexOf(stemOrSub, StringComparison.OrdinalIgnoreCase) >= 0;
            if (!match) continue;
            var c = bundle.LoadAsset<AnimationClip>(n);
            if (c != null)
            {
                matchedPath = n;
                return c;
            }
        }
        return null;
    }

    private static void TagModularRenderers(GameObject root)
    {
        foreach (var r in root.GetComponentsInChildren<Renderer>(true))
        {
            string nl = r.gameObject.name.ToLowerInvariant();
            if (nl.StartsWith("slot_weapon_", StringComparison.Ordinal))
                continue;
            if (nl.Contains("_lod") || nl.Contains("eyeshadow") || nl.Contains("eye_shadow"))
            {
                r.gameObject.name = "SKIP_" + r.gameObject.name;
                continue;
            }
            if (nl.Contains("hair") || nl.Contains("headdress"))
                r.gameObject.name = "SLOT_HAIR_A_" + r.gameObject.name;
            else if (nl.Contains("head") || nl.Contains("eye") || nl.Contains("oral") || nl.Contains("tongue") || nl.Contains("tooth"))
                r.gameObject.name = "SLOT_HEAD_" + r.gameObject.name;
            else
                r.gameObject.name = "SLOT_BODY_" + r.gameObject.name;
        }
    }

    private static void TagSkipsOnly(GameObject root)
    {
        foreach (var r in root.GetComponentsInChildren<Renderer>(true))
        {
            string nl = r.gameObject.name.ToLowerInvariant();
            if (nl.StartsWith("slot_weapon_", StringComparison.Ordinal))
                continue;
            if (nl.Contains("_lod") || nl.Contains("eyeshadow") || nl.Contains("eye_shadow"))
                r.gameObject.name = "SKIP_" + r.gameObject.name;
        }
    }

    private static void CreateEmptySocket(Transform parentSocket, string name)
    {
        if (parentSocket == null) return;
        var go = new GameObject(name);
        go.transform.SetParent(parentSocket, false);
        go.transform.localPosition = Vector3.zero;
        go.transform.localRotation = Quaternion.identity;
        go.transform.localScale = Vector3.one;
    }

    private static string AttachWeaponSlot(
        AssetBundle charBundle, string prefabPath, Transform handSocket, string slotPrefix)
    {
        var wpPrefab = charBundle.LoadAsset<GameObject>(prefabPath);
        if (wpPrefab == null) throw new InvalidOperationException("Missing weapon prefab: " + prefabPath);
        var wpInst = UnityEngine.Object.Instantiate(wpPrefab, handSocket, false);
        wpInst.transform.localPosition = Vector3.zero;
        wpInst.transform.localRotation = Quaternion.identity;
        wpInst.transform.localScale = Vector3.one;
        wpInst.name = slotPrefix + wpPrefab.name;

        int meshVerts = 0;
        foreach (var r in wpInst.GetComponentsInChildren<Renderer>(true))
        {
            if (!r.gameObject.name.StartsWith(slotPrefix, StringComparison.Ordinal))
                r.gameObject.name = slotPrefix + r.gameObject.name;
            var mf = r.GetComponent<MeshFilter>();
            if (mf != null && mf.sharedMesh != null)
                meshVerts += mf.sharedMesh.vertexCount;
        }
        return wpPrefab.name + "_verts=" + meshVerts.ToString(Inv);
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
            var shift = new Vector3(
                pelvisT.position.x - restPelvisXZ.x,
                0f,
                pelvisT.position.z - restPelvisXZ.y);
            bipRootT.position -= shift;
        }
    }

    private static void ExecuteWave1Bakes()
    {
        Directory.CreateDirectory(GlbWave1Dir);

        var batchMap = ParseBatchListMap(Path.Combine(RunsDir, "batch-list.json"));
        var charBundle = LoadOrReuseBundle(CharBundlePath, "character");
        AssetBundle animBundle = File.Exists(AnimBundlePath)
            ? LoadOrReuseBundle(AnimBundlePath, "animation")
            : null;

        var reportItems = new List<string>();
        string onlyCode = ResolveOptionalValue("-wuxiaOnly", "WUXIA_ONLY_CODE");

        var specsToRun = new List<CharSpec>(Wave1Specs);
        if (!string.IsNullOrEmpty(onlyCode))
            specsToRun.AddRange(M2BossSpecs);

        foreach (var charSpec in specsToRun)
        {
            if (!string.IsNullOrEmpty(onlyCode) &&
                !string.Equals(charSpec.code, onlyCode, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }
            var prefab = LoadCharPrefab(charBundle, batchMap, charSpec.code);
            var root = UnityEngine.Object.Instantiate(prefab);
            root.name = charSpec.code + "_wave1";
            root.transform.position = Vector3.zero;
            root.transform.rotation = Quaternion.identity;
            root.transform.localScale = Vector3.one;
            DisablePreviewPhysics(root);

            var initTransforms = root.GetComponentsInChildren<Transform>(true);
            string weaponNote = "none";
            if (!string.IsNullOrEmpty(charSpec.weaponPrefabPath))
            {
                Transform handR = FindNamedBone(initTransforms, "ha_Hand_R") ?? FindNamedBone(initTransforms, "Bip001 R Hand");
                if (handR == null)
                    throw new InvalidOperationException(charSpec.code + " missing ha_Hand_R");
                CreateEmptySocket(handR, "SLOT_WEAPON_A_SOCKET");
                weaponNote = AttachWeaponSlot(charBundle, charSpec.weaponPrefabPath, handR, "SLOT_WEAPON_A_");
            }

            if (charSpec.modularTagging)
                TagModularRenderers(root);
            else
                TagSkipsOnly(root);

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
            Transform bipRootT = FindNamedBone(allTransforms, "Bip001");
            if (bipRootT == null && pelvisT != null) bipRootT = pelvisT.parent;
            Vector2 restPelvisXZ = (pelvisT != null)
                ? new Vector2(pelvisT.position.x, pelvisT.position.z)
                : Vector2.zero;

            var anim = root.GetComponentInChildren<Animator>(true);
            if (anim != null)
            {
                anim.cullingMode = AnimatorCullingMode.AlwaysAnimate;
                anim.applyRootMotion = false;
                anim.enabled = true;
            }

            foreach (var act in charSpec.actions)
            {
                RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);
                var clip = FindClipExactOrSub(charBundle, animBundle, act.candidates, out string src);
                if (clip == null)
                    throw new InvalidOperationException("Missing clip for " + charSpec.code + "/" + act.action);

                float len = Mathf.Max(clip.length, 0.05f);
                ResolveActionSampling(act, out int n, out float u0, out float u1);
                var framePos = new Vector3[n][];
                var frameRot = new Quaternion[n][];
                float maxClothSwingDeg = 0f;

                var graph = PlayableGraph.Create("W1_" + charSpec.code + "_" + act.action);
                graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
                var playable = AnimationClipPlayable.Create(graph, clip);
                playable.SetApplyFootIK(false);
                playable.SetApplyPlayableIK(false);
                var output = AnimationPlayableOutput.Create(graph, "W1Out", anim);
                output.SetSourcePlayable(playable);
                graph.Play();

                float realSpanSec = len * Mathf.Max(0.05f, u1 - u0) * (act.pingPong ? 2f : 1f);

                if (act.loop && !act.pingPong)
                {
                    float span = Mathf.Max(0.05f, u1 - u0);
                    int stepsPerFrame = Mathf.Max(4, Mathf.CeilToInt((len * span / n) * 120f));
                    int nSub = n * stepsPerFrame;
                    float dt = (len * span) / nSub;

                    EvaluatePoseAt(graph, playable, clothSim, Mathf.Clamp(len * u0, 0f, clip.length), pelvisT, restPelvisXZ, bipRootT);
                    clothSim.SyncParticlesToCurrentTargets();

                    for (int cycle = 0; cycle < 3; cycle++)
                    {
                        for (int sub = 0; sub < nSub; sub++)
                        {
                            float frac = (float)sub / nSub;
                            float u = u0 + span * frac;
                            float tSub = Mathf.Clamp(len * u, 0f, clip.length);
                            EvaluatePoseAt(graph, playable, clothSim, tSub, pelvisT, restPelvisXZ, bipRootT);
                            clothSim.StepAndApply(dt, frac);

                            if (cycle == 2 && (sub % stepsPerFrame) == 0)
                            {
                                int k = sub / stepsPerFrame;
                                CaptureFrame(allTransforms, bindRot, clothSim, framePos, frameRot, k, ref maxClothSwingDeg);
                            }
                        }
                    }
                }
                else if (act.loop && act.pingPong)
                {
                    float span = Mathf.Max(0.05f, u1 - u0);
                    int stepsPerFrame = Mathf.Max(4, Mathf.CeilToInt((len * span * 2f / n) * 120f));
                    int nSub = n * stepsPerFrame;
                    float dt = (len * span * 2f) / nSub;

                    EvaluatePoseAt(graph, playable, clothSim, Mathf.Clamp(len * u0, 0f, clip.length), pelvisT, restPelvisXZ, bipRootT);
                    clothSim.SyncParticlesToCurrentTargets();
                    for (int s = 0; s < 36; s++)
                    {
                        EvaluatePoseAt(graph, playable, clothSim, Mathf.Clamp(len * u0, 0f, clip.length), pelvisT, restPelvisXZ, bipRootT);
                        clothSim.StepAndApply(1.0f / 120.0f, (float)s / 36.0f);
                    }

                    for (int cycle = 0; cycle < 2; cycle++)
                    {
                        for (int sub = 0; sub < nSub; sub++)
                        {
                            float frac = (float)sub / nSub;
                            float uWave = 0.5f - 0.5f * Mathf.Cos(2f * Mathf.PI * frac);
                            float u = u0 + span * uWave;
                            float tSub = Mathf.Clamp(len * u, 0f, clip.length);
                            EvaluatePoseAt(graph, playable, clothSim, tSub, pelvisT, restPelvisXZ, bipRootT);
                            clothSim.StepAndApply(dt, frac);

                            if (cycle == 1 && (sub % stepsPerFrame) == 0)
                            {
                                int k = sub / stepsPerFrame;
                                CaptureFrame(allTransforms, bindRot, clothSim, framePos, frameRot, k, ref maxClothSwingDeg);
                            }
                        }
                    }
                }
                else
                {
                    float span = Mathf.Max(0.05f, u1 - u0);
                    int stepsPerFrame = Mathf.Max(4, Mathf.CeilToInt((len * span / Mathf.Max(1, n - 1)) * 120f));
                    int nSub = (n - 1) * stepsPerFrame;
                    float dt = (len * span) / nSub;
                    float tStart = Mathf.Clamp(len * u0, 0f, clip.length);

                    EvaluatePoseAt(graph, playable, clothSim, tStart, pelvisT, restPelvisXZ, bipRootT);
                    clothSim.SyncParticlesToCurrentTargets();
                    for (int s = 0; s < 42; s++)
                    {
                        EvaluatePoseAt(graph, playable, clothSim, tStart, pelvisT, restPelvisXZ, bipRootT);
                        clothSim.StepAndApply(1.0f / 120.0f, (float)s / 42.0f);
                    }

                    for (int sub = 0; sub <= nSub; sub++)
                    {
                        float frac = (float)sub / nSub;
                        float u = u0 + span * frac;
                        float tSub = Mathf.Clamp(len * u, 0f, clip.length);
                        EvaluatePoseAt(graph, playable, clothSim, tSub, pelvisT, restPelvisXZ, bipRootT);
                        clothSim.StepAndApply(dt, frac);

                        if ((sub % stepsPerFrame) == 0)
                        {
                            int k = sub / stepsPerFrame;
                            if (k < n)
                                CaptureFrame(allTransforms, bindRot, clothSim, framePos, frameRot, k, ref maxClothSwingDeg);
                        }
                    }
                }

                graph.Destroy();
                RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);

                string outP = Path.Combine(GlbWave1Dir, charSpec.code + "_" + act.action + ".glb");
                ExportAnimatedGlb(root, allTransforms, act.action, framePos, frameRot, outP);
                Debug.Log("WAVE1_BAKED " + outP + " clip=" + clip.name + " clothChains=" + clothSim.chains.Count);

                reportItems.Add(
                    "{\"code\":" + Q(charSpec.code) +
                    ",\"action\":" + Q(act.action) +
                    ",\"clip\":" + Q(clip.name) +
                    ",\"source\":" + Q(src) +
                    ",\"frameCount\":" + n.ToString(Inv) +
                    ",\"clipLengthSec\":" + len.ToString("0.000", Inv) +
                    ",\"realSpanSec\":" + realSpanSec.ToString("0.000", Inv) +
                    ",\"loop\":" + (act.loop ? "true" : "false") +
                    ",\"modular\":" + (charSpec.modularTagging ? "true" : "false") +
                    ",\"weaponNote\":" + Q(weaponNote) +
                    ",\"clothChainCount\":" + clothSim.chains.Count.ToString(Inv) +
                    ",\"maxClothSwingDeg\":" + maxClothSwingDeg.ToString("0.00", Inv) +
                    ",\"glb\":" + Q(outP) +
                    ",\"ok\":true}");
            }

            UnityEngine.Object.DestroyImmediate(root);
            Resources.UnloadUnusedAssets();
        }

        try { if (animBundle != null) animBundle.Unload(false); } catch { }
        try { if (charBundle != null) charBundle.Unload(false); } catch { }

        string hdTag = IsHiFpsEnabled() ? "-hd30" : "";
        string repName = string.IsNullOrEmpty(onlyCode)
            ? ("bake-wave1" + hdTag + "-report.json")
            : ("bake-wave1" + hdTag + "-" + onlyCode.ToLowerInvariant() + "-report.json");
        string repPath = Path.Combine(OutRoot, repName);
        string reportJson = "{\n  \"wave1\": [\n    " + string.Join(",\n    ", reportItems.ToArray()) + "\n  ]\n}\n";
        File.WriteAllText(repPath, reportJson);
        Debug.Log("BAKE_WAVE1_REPORT written -> " + repPath);
    }

    private static void CaptureFrame(
        Transform[] allTransforms, Quaternion[] bindRot, ClothChainSim clothSim,
        Vector3[][] framePos, Quaternion[][] frameRot, int k, ref float maxClothSwingDeg)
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
            float ang = Quaternion.Angle(bindRot[i], q);
            if (clothSim.isClothTransform[i] && ang > maxClothSwingDeg)
                maxClothSwingDeg = ang;
        }
    }

    private static Transform FindNamedBone(Transform[] all, string target)
    {
        foreach (var t in all)
            if (string.Equals(t.name, target, StringComparison.OrdinalIgnoreCase))
                return t;
        foreach (var t in all)
            if (t.name.EndsWith("/" + target, StringComparison.OrdinalIgnoreCase))
                return t;
        return null;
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

    private static void DisablePreviewPhysics(GameObject root)
    {
        foreach (var rb in root.GetComponentsInChildren<Rigidbody>(true))
        {
            rb.useGravity = false;
            rb.isKinematic = true;
        }
    }

    // ---------- Animated glTF 2.0 Serializer ----------

    private static readonly List<byte> _bin = new List<byte>();
    private struct ViewInfo { public int offset, length; }
    private static readonly List<ViewInfo> _views = new List<ViewInfo>();
    private struct AccInfo { public int view, count, ctype; public string type; public float[] min, max; }
    private static readonly List<AccInfo> _accessors = new List<AccInfo>();
    private static readonly List<int> _textureBufferViews = new List<int>();
    private static readonly Dictionary<SkinnedMeshRenderer, int> _skinOfRenderer = new Dictionary<SkinnedMeshRenderer, int>();

    private static void ExportAnimatedGlb(
        GameObject root, Transform[] allTransforms, string animName,
        Vector3[][] framePos, Quaternion[][] frameRot, string outPath)
    {
        _bin.Clear();
        _views.Clear();
        _accessors.Clear();
        _textureBufferViews.Clear();
        _skinOfRenderer.Clear();

        var nodes = new List<JB>();
        var nodeOf = new Dictionary<Transform, int>();
        var isStaticNegativeScale = new bool[allTransforms.Length];

        int nFrames = framePos.Length;
        var animPosChanged = new bool[allTransforms.Length];
        var animRotChanged = new bool[allTransforms.Length];
        for (int i = 0; i < allTransforms.Length; i++)
        {
            if (allTransforms[i] == root.transform) continue;
            var p0 = allTransforms[i].localPosition;
            var r0 = allTransforms[i].localRotation;
            for (int k = 0; k < nFrames; k++)
            {
                if ((framePos[k][i] - p0).sqrMagnitude > 1e-8f) animPosChanged[i] = true;
                if (Quaternion.Angle(frameRot[k][i], r0) > 0.02f) animRotChanged[i] = true;
            }
        }

        for (int i = 0; i < allTransforms.Length; i++)
        {
            var t = allTransforms[i];
            var jb = new JB().Add("name", Q(t.name));
            var sc = t.localScale;
            bool negScale = sc.x < 0f || sc.y < 0f || sc.z < 0f;
            if (negScale && !animPosChanged[i] && !animRotChanged[i])
            {
                isStaticNegativeScale[i] = true;
                jb.AddRaw("matrix", MatArray(LocalGltf(t)));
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

        var skins = new List<JB>();
        var materials = new List<JB>();
        var meshes = new List<JB>();
        var matIdxOf = new Dictionary<Material, int>();
        int rootIdx = nodeOf[root.transform];

        foreach (var r in root.GetComponentsInChildren<Renderer>(true))
        {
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
                    mi = ExportMaterial(mat, materials);
                    matIdxOf[mat] = mi;
                }
                var prim = ExportPrimitive(mesh, s, mi, meshBindToRoot);
                if (prim != null) prims.Add(prim);
            }
            if (prims.Count == 0) continue;

            meshes.Add(new JB().Add("name", Q(mesh.name)).AddArray("primitives", prims));
            int meshIdx = meshes.Count - 1;

            if (skinned)
            {
                nodes.Add(new JB().Add("name", Q(r.name + "_skinmesh")).AddInt("mesh", meshIdx).AddInt("skin", skinIdx));
                nodes[rootIdx].Kids(nodes.Count - 1);
            }
            else
            {
                nodes[nodeOf[r.transform]].AddInt("mesh", meshIdx);
            }
        }

        var timeArr = new float[nFrames];
        for (int k = 0; k < nFrames; k++) timeArr[k] = k / SampleFps;
        int timeAcc = AddAccessor(
            AddView(ViewBytes(timeArr)), nFrames, "SCALAR", 5126,
            new[] { timeArr[0] }, new[] { timeArr[nFrames - 1] });

        var samplers = new List<JB>();
        var channels = new List<JB>();

        for (int i = 0; i < allTransforms.Length; i++)
        {
            if (isStaticNegativeScale[i]) continue;
            if (animPosChanged[i])
            {
                var posData = new float[nFrames * 3];
                for (int k = 0; k < nFrames; k++)
                {
                    var p = framePos[k][i];
                    posData[k * 3] = p.x;
                    posData[k * 3 + 1] = p.y;
                    posData[k * 3 + 2] = -p.z;
                }
                int outAcc = AddAccessor(AddView(ViewBytes(posData)), nFrames, "VEC3", 5126, null, null);
                samplers.Add(new JB().AddInt("input", timeAcc).Add("interpolation", Q("STEP")).AddInt("output", outAcc));
                channels.Add(new JB().AddInt("sampler", samplers.Count - 1)
                    .AddRaw("target", "{\"node\":" + i.ToString(Inv) + ",\"path\":\"translation\"}"));
            }
            if (animRotChanged[i])
            {
                var rotData = new float[nFrames * 4];
                float prevX = 0f, prevY = 0f, prevZ = 0f, prevW = 1f;
                for (int k = 0; k < nFrames; k++)
                {
                    var qg = GltfQuat(frameRot[k][i]);
                    if (k > 0 && (prevX * qg[0] + prevY * qg[1] + prevZ * qg[2] + prevW * qg[3]) < 0f)
                    {
                        qg[0] = -qg[0]; qg[1] = -qg[1]; qg[2] = -qg[2]; qg[3] = -qg[3];
                    }
                    prevX = qg[0]; prevY = qg[1]; prevZ = qg[2]; prevW = qg[3];
                    rotData[k * 4] = qg[0]; rotData[k * 4 + 1] = qg[1]; rotData[k * 4 + 2] = qg[2]; rotData[k * 4 + 3] = qg[3];
                }
                int outAcc = AddAccessor(AddView(ViewBytes(rotData)), nFrames, "VEC4", 5126, null, null);
                samplers.Add(new JB().AddInt("input", timeAcc).Add("interpolation", Q("STEP")).AddInt("output", outAcc));
                channels.Add(new JB().AddInt("sampler", samplers.Count - 1)
                    .AddRaw("target", "{\"node\":" + i.ToString(Inv) + ",\"path\":\"rotation\"}"));
            }
        }

        var animObj = new JB().Add("name", Q(animName)).AddArray("channels", channels).AddArray("samplers", samplers);

        var json = new StringBuilder();
        json.Append("{\"asset\":{\"version\":\"2.0\",\"generator\":\"BakeWave1M1\"},");
        json.Append("\"scene\":0,\"scenes\":[{\"nodes\":[").Append(rootIdx).Append("]}],");
        json.Append("\"nodes\":[").Append(Join(nodes)).Append("],");
        json.Append("\"materials\":[").Append(Join(materials)).Append("],");
        json.Append("\"meshes\":[").Append(Join(meshes)).Append("],");
        json.Append("\"skins\":[").Append(Join(skins)).Append("],");
        json.Append("\"animations\":[").Append(animObj.ToString()).Append("],");
        json.Append("\"accessors\":[").Append(JoinAcc()).Append("],");
        json.Append("\"bufferViews\":[").Append(JoinViews()).Append("],");
        json.Append("\"images\":[").Append(JoinImages()).Append("],");
        json.Append("\"samplers\":[{\"magFilter\":9729,\"minFilter\":9987,\"wrapS\":10497,\"wrapT\":10497}],");
        json.Append("\"textures\":[").Append(JoinTextures()).Append("],");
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

    private static int ExportMaterial(Material mat, List<JB> materials)
    {
        var jb = new JB().Add("name", Q(mat.name));
        var tex = mat.mainTexture as Texture2D;
        if (tex != null)
        {
            int texIdx = AddTexture(tex);
            if (texIdx >= 0)
                jb.AddRaw("pbrMetallicRoughness",
                    "{\"baseColorTexture\":{\"index\":" + texIdx +
                    "},\"metallicFactor\":0,\"roughnessFactor\":0.9}");
        }
        jb.AddRaw("doubleSided", "true");
        materials.Add(jb);
        return materials.Count - 1;
    }

    private static int GetOrCreateSkin(
        SkinnedMeshRenderer smr, Mesh mesh, Dictionary<Transform, int> nodeOf,
        List<JB> skins, int rootIdx, Matrix4x4 meshBindToRoot)
    {
        if (_skinOfRenderer.TryGetValue(smr, out int existing)) return existing;
        if (smr.bones == null || smr.bones.Length == 0 ||
            mesh.boneWeights == null || mesh.bindposes == null || mesh.bindposes.Length == 0)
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
        // Note: Unity Editor Play Mode still allows mesh.vertices/GetTriangles even when serialized isReadable == false.
        // Never add an `if (!mesh.isReadable) return null;` guard here.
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
            for (int i = 0; i < verts.Length; i++)
            {
                uv[i * 2] = uvs[i].x;
                uv[i * 2 + 1] = 1f - uvs[i].y;
            }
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
                wts[i * 4] = w.weight0; wts[i * 4 + 1] = w.weight1;
                wts[i * 4 + 2] = w.weight2; wts[i * 4 + 3] = w.weight3;
            }
            var jointBytes = new byte[joints.Length * 2];
            Buffer.BlockCopy(joints, 0, jointBytes, 0, jointBytes.Length);
            int jAcc = AddAccessor(AddView(jointBytes), verts.Length, "VEC4", 5123, null, null);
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

    private static int AddTexture(Texture2D tex)
    {
        var png = EncodeTexturePng(tex);
        if (png == null || png.Length == 0) return -1;
        _textureBufferViews.Add(AddView(png));
        return _textureBufferViews.Count - 1;
    }

    private static byte[] EncodeTexturePng(Texture2D tex)
    {
        try
        {
            var rt = RenderTexture.GetTemporary(tex.width, tex.height, 0, RenderTextureFormat.ARGB32);
            Graphics.Blit(tex, rt);
            RenderTexture.active = rt;
            var copy = new Texture2D(tex.width, tex.height, TextureFormat.RGBA32, false);
            copy.ReadPixels(new Rect(0, 0, tex.width, tex.height), 0, 0);
            copy.Apply();
            RenderTexture.active = null;
            RenderTexture.ReleaseTemporary(rt);
            var png = copy.EncodeToPNG();
            UnityEngine.Object.DestroyImmediate(copy);
            return png;
        }
        catch (Exception e)
        {
            Debug.Log("BAKE_WAVE1_TEX_FAIL " + tex.name + " " + e.Message);
            return null;
        }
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
        for (int i = 0; i + 2 < res.Length; i += 3)
        {
            int tmp = res[i + 1];
            res[i + 1] = res[i + 2];
            res[i + 2] = tmp;
        }
        return res;
    }

    private static Matrix4x4 LocalGltf(Transform t)
    {
        return ConvertMatrix(Matrix4x4.TRS(t.localPosition, t.localRotation, t.localScale));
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

    private static string JoinImages()
    {
        var parts = new List<string>();
        foreach (var v in _textureBufferViews) parts.Add("{\"bufferView\":" + v + ",\"mimeType\":\"image/png\"}");
        return string.Join(",", parts.ToArray());
    }

    private static string JoinTextures()
    {
        var parts = new List<string>();
        for (int i = 0; i < _textureBufferViews.Count; i++) parts.Add("{\"sampler\":0,\"source\":" + i + "}");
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
