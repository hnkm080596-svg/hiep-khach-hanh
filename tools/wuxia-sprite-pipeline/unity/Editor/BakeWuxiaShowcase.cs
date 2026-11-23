// Batch baker for Wuxia (Vo Hiep) modular 3-layer proof & selection catalogs:
// Part A: 20 Sit / Rest / Qi-Buff mid-clip settled poses (ba026 + dd001)
// Part B: 18 Static weapon GLBs across wp2..wp7
// Part C: Multi-slot modular animated GLBs on ba026 (idle, combat_run, sword/saber attacks)
//         with BODY, HEAD, HAIR_A, HAIR_B (ba001), HAT_C (hat05), WEAPON_A (wp2001a), WEAPON_B (wp3001a)
//         driven by PlayableGraph + 120 Hz Verlet cloth/hair physics.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

public static class BakeWuxiaShowcase
{
    private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    private static string ResolveOptionalPath(string cliFlag, string envVar)
    {
        var args = Environment.GetCommandLineArgs();
        for (int i = 0; i + 1 < args.Length; i++)
        {
            if (string.Equals(args[i], cliFlag, StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrWhiteSpace(args[i + 1]))
            {
                return Path.GetFullPath(args[i + 1].Trim());
            }
        }
        var envVal = Environment.GetEnvironmentVariable(envVar);
        if (!string.IsNullOrWhiteSpace(envVal))
            return Path.GetFullPath(envVal.Trim());
        return null;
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
    private static string GlbPoseDir => Path.Combine(OutRoot, "glb", "poses");
    private static string GlbWeaponDir => Path.Combine(OutRoot, "glb", "weapons");
    private static string GlbModDir => Path.Combine(OutRoot, "glb", "modular");
    private static string GlbMusicDir => Path.Combine(OutRoot, "glb", "music");
    private static string FlagPath => Path.Combine(RunsDir, "bake_wuxia_showcase.flag");
    private static string DonePath => Path.Combine(RunsDir, "bake_wuxia_showcase.done");

    private const float SampleFps = 24.0f;

    private static readonly (string code, string[] clips)[] PoseSpecs = new[]
    {
        ("ba026", new[]
        {
            "gl_m_stand_sitfoor01",
            "gl_m_stand_sitfoor02",
            "gl_m_stand_sitfoor03",
            "m_sit60_await00",
            "m_sit61_await00",
            "m_sit80_await00",
            "m_sit81_await00",
            "m_sit82_await00",
            "m_sit83_await00",
            "gl_skill_buff_001",
            "gl_skill_buff_002",
            "fight_curea_001",
        }),
        ("dd001", new[]
        {
            "f_sit60_await00",
            "f_sit61_await00",
            "f_sit80_await00",
            "f_sit81_await00",
            "f_sit82_await00",
            "f_sit83_await00",
            "gl_f_stand_sit01",
            "fight_cureb_001",
        }),
    };

    private static readonly (string name, string assetPath)[] WeaponSpecs = new[]
    {
        ("wp2001a", "assets/character/weapon/wp2/wp2001/prefab/wp2001a.prefab"),
        ("wp2002a", "assets/character/weapon/wp2/wp2002/prefab/wp2002a.prefab"),
        ("wp2003a", "assets/character/weapon/wp2/wp2003/prefab/wp2003a.prefab"),
        ("wp3001a", "assets/character/weapon/wp3/wp3001/prefab/wp3001a.prefab"),
        ("wp3002a", "assets/character/weapon/wp3/wp3002/prefab/wp3002a.prefab"),
        ("wp3003a", "assets/character/weapon/wp3/wp3003/prefab/wp3003a.prefab"),
        ("wp4001a", "assets/character/weapon/wp4/wp4001/prefab/wp4001a.prefab"),
        ("wp4002a", "assets/character/weapon/wp4/wp4002/prefab/wp4002a.prefab"),
        ("wp4003a", "assets/character/weapon/wp4/wp4003/prefab/wp4003a.prefab"),
        ("wp5001a", "assets/character/weapon/wp5/wp5001/prefab/wp5001a.prefab"),
        ("wp5002a", "assets/character/weapon/wp5/wp5002/prefab/wp5002a.prefab"),
        ("wp5003a", "assets/character/weapon/wp5/wp5003/prefab/wp5003a.prefab"),
        ("wp6002b", "assets/character/weapon/wp6/wp6002/prefab/wp6002b.prefab"),
        ("wp6003a", "assets/character/weapon/wp6/wp6002/prefab/wp6003a.prefab"),
        ("wp6004a", "assets/character/weapon/wp6/wp6002/prefab/wp6004a.prefab"),
        ("wp7001a", "assets/character/weapon/wp7/wp7001/prefab/wp7001a.prefab"),
        ("wp7002",  "assets/character/weapon/wp7/wp7002/prefab/wp7002.prefab"),
        ("wp7003",  "assets/character/weapon/wp7/wp7003/prefab/wp7003.prefab"),
    };

    private struct ModActionSpec
    {
        public string action;
        public int frameCount;
        public bool loop;
        public string[] candidates;
    }

    private static readonly ModActionSpec[] ModularActions = new[]
    {
        new ModActionSpec
        {
            action = "mod_combat_idle",
            frameCount = 16,
            loop = true,
            candidates = new[] { "fight_single_idle04", "fight_single_idle01" },
        },
        new ModActionSpec
        {
            action = "mod_combat_run",
            frameCount = 16,
            loop = true,
            candidates = new[] { "fight_single_run001", "fight_single_rum001" },
        },
        new ModActionSpec
        {
            action = "mod_atk_sword_slash",
            frameCount = 20,
            loop = false,
            candidates = new[] { "gl_skill_single_099" },
        },
        new ModActionSpec
        {
            action = "mod_atk_sword_thrust",
            frameCount = 18,
            loop = false,
            candidates = new[] { "gl_skill_single_098" },
        },
        new ModActionSpec
        {
            action = "mod_atk_saber_slash",
            frameCount = 18,
            loop = false,
            candidates = new[] { "gl_skill_single_100" },
        },
        new ModActionSpec
        {
            action = "mod_atk_saber_chop",
            frameCount = 18,
            loop = false,
            candidates = new[] { "gl_skill_single_101" },
        },
    };

    private static bool _started;
    private static bool _exiting;
    private static int _editWaitTicks;
    private static int _exitCode;

    public static void RunFromCli()
    {
        StartCliRun("play");
    }

    public static void RunModularOnlyFromCli()
    {
        StartCliRun("modular");
    }

    public static void RunMusicPreviewFromCli()
    {
        StartCliRun("music");
    }

    public static void RunWalkFlutePreviewFromCli()
    {
        StartCliRun("walk_flute");
    }

    private static void StartCliRun(string flagMode)
    {
        try
        {
            Directory.CreateDirectory(GlbPoseDir);
            Directory.CreateDirectory(GlbWeaponDir);
            Directory.CreateDirectory(GlbModDir);
            Directory.CreateDirectory(GlbMusicDir);
            if (File.Exists(DonePath)) File.Delete(DonePath);
            SessionState.EraseBool("bake_wuxia_showcase.exiting");
            SessionState.SetInt("bake_wuxia_showcase.exitCode", 0);
            _started = false;
            _exiting = false;
            _editWaitTicks = 0;

            File.WriteAllText(FlagPath, flagMode);
            Debug.Log("BAKE_WUXIA_START mode=" + flagMode + " entering Play Mode");
            EditorApplication.isPlaying = true;
        }
        catch (Exception e)
        {
            Debug.LogError("BAKE_WUXIA_START_FAIL " + e);
            try
            {
                var optRuns = ResolveOptionalPath("-wuxiaRunsDir", "WUXIA_RUNS_DIR");
                if (!string.IsNullOrEmpty(optRuns))
                    File.WriteAllText(Path.Combine(optRuns, "bake_wuxia_showcase.done"), "1");
            }
            catch { }
            EditorApplication.Exit(1);
        }
    }

    [InitializeOnLoad]
    public static class WuxiaWatcher
    {
        static WuxiaWatcher()
        {
            EditorApplication.update += Tick;
        }
    }

    private static void Tick()
    {
        if (!Application.isBatchMode) return;
        var optRuns = ResolveOptionalPath("-wuxiaRunsDir", "WUXIA_RUNS_DIR");
        if (string.IsNullOrEmpty(optRuns)) return;
        var flagPath = Path.Combine(optRuns, "bake_wuxia_showcase.flag");
        if (!File.Exists(flagPath)) return;

        if (SessionState.GetBool("bake_wuxia_showcase.exiting", false) || _exiting)
        {
            if (EditorApplication.isPlaying || EditorApplication.isPlayingOrWillChangePlaymode)
                return;
            _editWaitTicks++;
            if (_editWaitTicks < 2) return;
            var code = SessionState.GetInt("bake_wuxia_showcase.exitCode", _exitCode);
            try { if (File.Exists(FlagPath)) File.Delete(FlagPath); } catch { }
            SessionState.EraseBool("bake_wuxia_showcase.exiting");
            SessionState.EraseInt("bake_wuxia_showcase.exitCode");
            File.WriteAllText(DonePath, code.ToString(Inv));
            Debug.Log("BAKE_WUXIA_EXITNOW code=" + code);
            EditorApplication.Exit(code);
            return;
        }

        if (!EditorApplication.isPlaying || _started) return;
        _started = true;

        int exitCode = 0;
        try
        {
            string flagMode = File.ReadAllText(FlagPath).Trim();
            if (string.Equals(flagMode, "music", StringComparison.OrdinalIgnoreCase))
                ExecuteMusicPreviewBakes();
            else if (string.Equals(flagMode, "walk_flute", StringComparison.OrdinalIgnoreCase))
                ExecuteWalkFlutePreviewBakes();
            else
                ExecuteShowcaseBakes(string.Equals(flagMode, "modular", StringComparison.OrdinalIgnoreCase));
        }
        catch (Exception e)
        {
            exitCode = 1;
            Debug.LogError("BAKE_WUXIA_FATAL " + e);
        }

        _exitCode = exitCode;
        _exiting = true;
        SessionState.SetBool("bake_wuxia_showcase.exiting", true);
        SessionState.SetInt("bake_wuxia_showcase.exitCode", exitCode);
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
            return name != null
                && name.IndexOf("cloth_", StringComparison.OrdinalIgnoreCase) >= 0
                && !name.StartsWith("Magica", StringComparison.OrdinalIgnoreCase);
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
        string assetPath;
        if (batchMap.TryGetValue(code, out assetPath))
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
        Animator anim, AssetBundle charBundle, AssetBundle animBundle,
        string[] candidates, out string sourceLabel)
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

    // ---------- Modular Attachment Helpers ----------

    private static Dictionary<string, Transform> BuildBoneMap(Transform[] all)
    {
        var map = new Dictionary<string, Transform>(StringComparer.OrdinalIgnoreCase);
        foreach (var t in all)
        {
            if (!map.ContainsKey(t.name))
                map[t.name] = t;
        }
        return map;
    }

    private static void PrefixSubtreeNames(Transform rootT, string prefix)
    {
        rootT.name = prefix + rootT.name;
        for (int i = 0; i < rootT.childCount; i++)
            PrefixSubtreeNames(rootT.GetChild(i), prefix);
    }

    private static void AttachModularPartsToBa026(
        GameObject baRoot, AssetBundle charBundle, Dictionary<string, string> batchMap,
        List<string> notes)
    {
        // Step 1: Tag ba026's own visible slots cleanly.
        foreach (var r in baRoot.GetComponentsInChildren<Renderer>(true))
        {
            string nl = r.gameObject.name.ToLowerInvariant();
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

        var baTransforms = baRoot.GetComponentsInChildren<Transform>(true);
        var baBoneMap = BuildBoneMap(baTransforms);
        Transform baHead = FindNamedBone(baTransforms, "Bip001 Head");
        Transform baHandR = FindNamedBone(baTransforms, "ha_Hand_R") ?? FindNamedBone(baTransforms, "Bip001 R Hand");
        if (baHead == null) throw new InvalidOperationException("ba026 missing Bip001 Head");
        if (baHandR == null) throw new InvalidOperationException("ba026 missing ha_Hand_R");

        Renderer headMeasurer = null;
        foreach (var r in baRoot.GetComponentsInChildren<Renderer>(true))
        {
            if (r.gameObject.name.StartsWith("SLOT_HEAD_ba026_head", StringComparison.OrdinalIgnoreCase))
            {
                headMeasurer = r;
                break;
            }
        }
        if (headMeasurer != null)
            notes.Add("ba026_head_bounds_y=" + headMeasurer.bounds.min.y.ToString("0.000", Inv) + ".." + headMeasurer.bounds.max.y.ToString("0.000", Inv));
        notes.Add("ba026_head_bone_pos=" + baHead.position.ToString("F3"));

        // Step 2: Attach alternate hair from ba001 (SLOT_HAIR_B_ + cloth_hair_* bones mapped onto ba026 Head).
        var ba001Prefab = LoadCharPrefab(charBundle, batchMap, "ba001");
        var ba001Inst = UnityEngine.Object.Instantiate(ba001Prefab);
        ba001Inst.name = "temp_ba001";
        ba001Inst.transform.position = Vector3.zero;
        ba001Inst.transform.rotation = Quaternion.identity;
        ba001Inst.transform.localScale = Vector3.one;
        DisablePreviewPhysics(ba001Inst);

        var t001All = ba001Inst.GetComponentsInChildren<Transform>(true);
        Transform head001 = FindNamedBone(t001All, "Bip001 Head") ?? ba001Inst.transform;
        Matrix4x4 alignHead = baHead.localToWorldMatrix * head001.worldToLocalMatrix;

        // Gather hair SkinnedMeshRenderers BEFORE moving bones.
        var hairSmrs = new List<SkinnedMeshRenderer>();
        foreach (var smr in ba001Inst.GetComponentsInChildren<SkinnedMeshRenderer>(true))
        {
            string nl = smr.gameObject.name.ToLowerInvariant();
            if (nl.Contains("_lod")) continue;
            if (nl.Contains("hair") || nl.Contains("headdress"))
                hairSmrs.Add(smr);
        }

        // Capture each hair SMR's original mesh-to-world matrix while ba001 is intact at rest.
        var meshToBa026World = new Matrix4x4[hairSmrs.Count];
        var usedHairBones = new HashSet<Transform>();
        for (int s = 0; s < hairSmrs.Count; s++)
        {
            var smr = hairSmrs[s];
            Matrix4x4 m001Bind = Matrix4x4.identity;
            if (smr.bones != null && smr.sharedMesh != null && smr.sharedMesh.bindposes != null)
            {
                int jc = Mathf.Min(smr.bones.Length, smr.sharedMesh.bindposes.Length);
                for (int b = 0; b < jc; b++)
                {
                    if (smr.bones[b] != null)
                    {
                        m001Bind = smr.bones[b].localToWorldMatrix * smr.sharedMesh.bindposes[b];
                        break;
                    }
                }
                foreach (var bT in smr.bones)
                    if (bT != null) usedHairBones.Add(bT);
            }
            meshToBa026World[s] = alignHead * m001Bind;
        }

        // Move top-level ba001 cloth_* hair roots under their mapped ba026 parent bone.
        var transferredClothRoots = new List<Transform>();
        var transferredSet = new HashSet<Transform>();
        foreach (var t in t001All)
        {
            if (!ClothChainSim.IsClothBoneName(t.name)) continue;
            if (t.name.IndexOf("hair", StringComparison.OrdinalIgnoreCase) < 0 && !usedHairBones.Contains(t))
                continue;
            if (t.parent != null && ClothChainSim.IsClothBoneName(t.parent.name)) continue;

            Transform targetParent = baHead;
            if (t.parent != null && baBoneMap.TryGetValue(t.parent.name, out Transform mappedP))
                targetParent = mappedP;

            t.SetParent(targetParent, false);
            PrefixSubtreeNames(t, "ba001_");
            transferredClothRoots.Add(t);
            foreach (var childT in t.GetComponentsInChildren<Transform>(true))
                transferredSet.Add(childT);
        }

        // Remap hair SMRs onto ba026 skeleton + transferred ba001_cloth_* chains.
        int attachedHairCount = 0;
        for (int s = 0; s < hairSmrs.Count; s++)
        {
            var smr = hairSmrs[s];
            var srcMesh = smr.sharedMesh;
            if (srcMesh == null) continue;

            var clonedMesh = UnityEngine.Object.Instantiate(srcMesh);
            Matrix4x4 xf = meshToBa026World[s];
            Matrix4x4 nrmXf = xf.inverse.transpose;
            var verts = clonedMesh.vertices;
            var normals = clonedMesh.normals;
            for (int v = 0; v < verts.Length; v++)
                verts[v] = xf.MultiplyPoint3x4(verts[v]);
            if (normals != null && normals.Length == verts.Length)
            {
                for (int v = 0; v < normals.Length; v++)
                    normals[v] = nrmXf.MultiplyVector(normals[v]).normalized;
                clonedMesh.normals = normals;
            }
            clonedMesh.vertices = verts;

            if (xf.determinant < 0f)
            {
                for (int sub = 0; sub < clonedMesh.subMeshCount; sub++)
                    clonedMesh.SetTriangles(FlipWindings(clonedMesh.GetTriangles(sub)), sub);
            }

            var oldBones = smr.bones;
            var newBones = new Transform[oldBones.Length];
            var newBinds = new Matrix4x4[oldBones.Length];
            for (int b = 0; b < oldBones.Length; b++)
            {
                var ob = oldBones[b];
                Transform nb = baHead;
                if (ob != null)
                {
                    if (transferredSet.Contains(ob))
                        nb = ob;
                    else if (baBoneMap.TryGetValue(ob.name, out Transform mapped))
                        nb = mapped;
                }
                newBones[b] = nb;
                newBinds[b] = nb.worldToLocalMatrix;
            }
            clonedMesh.bindposes = newBinds;
            clonedMesh.RecalculateBounds();

            smr.sharedMesh = clonedMesh;
            smr.bones = newBones;
            smr.rootBone = baHead;

            smr.gameObject.transform.SetParent(baRoot.transform, false);
            smr.gameObject.transform.localPosition = Vector3.zero;
            smr.gameObject.transform.localRotation = Quaternion.identity;
            smr.gameObject.transform.localScale = Vector3.one;
            smr.gameObject.name = "SLOT_HAIR_B_" + smr.gameObject.name;
            attachedHairCount++;
        }

        UnityEngine.Object.DestroyImmediate(ba001Inst);
        notes.Add("hairB_meshes=" + attachedHairCount + ",hairB_cloth_roots=" + transferredClothRoots.Count);

        // Step 3: Attach modular hat (hat05 -> SLOT_HAT_C_) keeping world head height onto Bip001 Head.
        var hatPrefab = charBundle.LoadAsset<GameObject>("assets/character/npc/fbx/180_male/cloth/hat05.prefab");
        if (hatPrefab == null) throw new InvalidOperationException("Missing hat05.prefab");
        var hatInst = UnityEngine.Object.Instantiate(hatPrefab);
        hatInst.name = "SLOT_HAT_C_hat05";
        var hatRenderer = hatInst.GetComponentInChildren<Renderer>(true);
        if (hatRenderer != null && headMeasurer != null)
        {
            float targetY = headMeasurer.bounds.max.y - 0.04f;
            float hatCenterY = hatRenderer.bounds.center.y;
            float dy = targetY - hatCenterY;
            hatInst.transform.position = new Vector3(
                baHead.position.x - hatRenderer.bounds.center.x,
                Mathf.Clamp(dy, -0.06f, 0.06f),
                baHead.position.z - hatRenderer.bounds.center.z);
            notes.Add("hat05_world_bounds_y=" + hatRenderer.bounds.min.y.ToString("0.000", Inv) + ".." + hatRenderer.bounds.max.y.ToString("0.000", Inv));
        }
        hatInst.transform.SetParent(baHead, true);
        foreach (var r in hatInst.GetComponentsInChildren<Renderer>(true))
            r.gameObject.name = "SLOT_HAT_C_" + r.gameObject.name;

        // Step 4: Attach 2 weapons onto ha_Hand_R and align local +Z blade along ha_Hand_R +Z (out of thumb).
        AttachWeaponSlot(charBundle, "assets/character/weapon/wp2/wp2001/prefab/wp2001a.prefab", baHandR, "SLOT_WEAPON_A_", notes);
        AttachWeaponSlot(charBundle, "assets/character/weapon/wp3/wp3001/prefab/wp3001a.prefab", baHandR, "SLOT_WEAPON_B_", notes);
    }

    private static void AttachWeaponSlot(
        AssetBundle charBundle, string prefabPath, Transform handSocket, string slotPrefix, List<string> notes)
    {
        var wpPrefab = charBundle.LoadAsset<GameObject>(prefabPath);
        if (wpPrefab == null) throw new InvalidOperationException("Missing weapon prefab: " + prefabPath);
        var wpInst = UnityEngine.Object.Instantiate(wpPrefab, handSocket, false);
        wpInst.transform.localPosition = Vector3.zero;
        wpInst.transform.localRotation = Quaternion.identity;
        wpInst.transform.localScale = Vector3.one;
        wpInst.name = slotPrefix + wpPrefab.name;
        foreach (var r in wpInst.GetComponentsInChildren<Renderer>(true))
        {
            if (!r.gameObject.name.StartsWith(slotPrefix, StringComparison.Ordinal))
                r.gameObject.name = slotPrefix + r.gameObject.name;
        }
        notes.Add(slotPrefix + wpPrefab.name + "_lr=" + wpInst.transform.localRotation.eulerAngles.ToString("F1"));
    }

    // ---------- Pose Evaluation & Main Execution ----------

    private static void EvaluatePoseAt(
        PlayableGraph graph, AnimationClipPlayable playable, ClothChainSim sim,
        float tSample, Transform pelvisT, Transform bipRootT,
        ref bool pelvisInit, ref Vector3 pelvisPos0)
    {
        sim.RestoreClothBonesToRest();
        playable.SetTime(tSample);
        graph.Evaluate(0f);

        if (pelvisT != null && bipRootT != null)
        {
            if (!pelvisInit)
            {
                pelvisPos0 = pelvisT.position;
                pelvisInit = true;
            }
            var shift = new Vector3(
                pelvisT.position.x - pelvisPos0.x,
                0f,
                pelvisT.position.z - pelvisPos0.z);
            bipRootT.position -= shift;
        }
    }

    private static void BakeSingleSettledPose(
        GameObject root, Transform[] allTransforms, Vector3[] bindPos, Quaternion[] bindRot, Vector3[] bindScale,
        ClothChainSim sim, Animator anim, AnimationClip clip, string actionLabel, string outPath)
    {
        RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);
        Transform pelvisT = FindNamedBone(allTransforms, "Bip001 Pelvis");
        Transform bipRootT = FindNamedBone(allTransforms, "Bip001");
        if (bipRootT == null && pelvisT != null) bipRootT = pelvisT.parent;

        float len = Mathf.Max(clip.length, 0.05f);
        float tMid = Mathf.Clamp(len * 0.5f, 0f, clip.length);

        var graph = PlayableGraph.Create("Pose_" + actionLabel);
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        var playable = AnimationClipPlayable.Create(graph, clip);
        playable.SetApplyFootIK(false);
        playable.SetApplyPlayableIK(false);
        var output = AnimationPlayableOutput.Create(graph, "PoseOut", anim);
        output.SetSourcePlayable(playable);
        graph.Play();

        bool pelvisInit = false;
        Vector3 pelvisPos0 = Vector3.zero;
        EvaluatePoseAt(graph, playable, sim, tMid, pelvisT, bipRootT, ref pelvisInit, ref pelvisPos0);
        sim.SyncParticlesToCurrentTargets();
        for (int s = 0; s < 30; s++)
        {
            EvaluatePoseAt(graph, playable, sim, tMid, pelvisT, bipRootT, ref pelvisInit, ref pelvisPos0);
            sim.StepAndApply(1.0f / 120.0f, (float)s / 30.0f);
        }

        var framePos = new Vector3[1][];
        var frameRot = new Quaternion[1][];
        framePos[0] = new Vector3[allTransforms.Length];
        frameRot[0] = new Quaternion[allTransforms.Length];
        for (int i = 0; i < allTransforms.Length; i++)
        {
            framePos[0][i] = allTransforms[i].localPosition;
            frameRot[0][i] = allTransforms[i].localRotation;
        }

        graph.Destroy();
        RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);
        ExportAnimatedGlb(root, allTransforms, actionLabel, framePos, frameRot, outPath);
    }

    private static void ExecuteShowcaseBakes(bool modularOnly = false)
    {
        Directory.CreateDirectory(GlbPoseDir);
        Directory.CreateDirectory(GlbWeaponDir);
        Directory.CreateDirectory(GlbModDir);

        var batchMap = ParseBatchListMap(Path.Combine(RunsDir, "batch-list.json"));
        var charBundle = LoadOrReuseBundle(CharBundlePath, "character");
        AssetBundle animBundle = File.Exists(AnimBundlePath)
            ? LoadOrReuseBundle(AnimBundlePath, "animation")
            : null;

        var poseReport = new List<string>();
        var weaponReport = new List<string>();
        var modularReport = new List<string>();

        if (!modularOnly)
        {
            // -------- PART A: 20 Sit / Rest / Qi-Buff Poses --------
            foreach (var spec in PoseSpecs)
            {
                var prefab = LoadCharPrefab(charBundle, batchMap, spec.code);
                var root = UnityEngine.Object.Instantiate(prefab);
                root.name = spec.code;
                root.transform.position = Vector3.zero;
                root.transform.rotation = Quaternion.identity;
                root.transform.localScale = Vector3.one;
                DisablePreviewPhysics(root);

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
                var anim = root.GetComponentInChildren<Animator>(true);
                if (anim != null)
                {
                    anim.cullingMode = AnimatorCullingMode.AlwaysAnimate;
                    anim.applyRootMotion = false;
                    anim.enabled = true;
                }

                foreach (var clipStem in spec.clips)
                {
                    var clip = FindClipExactOrSub(anim, charBundle, animBundle, new[] { clipStem }, out string src);
                    if (clip == null)
                    {
                        Debug.LogWarning("POSE_MISSING " + spec.code + " " + clipStem);
                        poseReport.Add("{\"code\":" + Q(spec.code) + ",\"clip\":" + Q(clipStem) + ",\"ok\":false}");
                        continue;
                    }
                    string outP = Path.Combine(GlbPoseDir, spec.code + "_" + clipStem + ".glb");
                    BakeSingleSettledPose(root, allTransforms, bindPos, bindRot, bindScale, clothSim, anim, clip, clipStem, outP);
                    Debug.Log("POSE_BAKED " + outP + " src=" + src);
                    poseReport.Add("{\"code\":" + Q(spec.code) + ",\"clip\":" + Q(clipStem) + ",\"glb\":" + Q(outP) + ",\"ok\":true}");
                }

                UnityEngine.Object.DestroyImmediate(root);
                Resources.UnloadUnusedAssets();
            }

            // -------- PART B: 18 Weapon Showcase GLBs --------
            foreach (var wp in WeaponSpecs)
            {
                var wpPrefab = charBundle.LoadAsset<GameObject>(wp.assetPath);
                if (wpPrefab == null)
                {
                    Debug.LogWarning("WEAPON_MISSING " + wp.assetPath);
                    weaponReport.Add("{\"name\":" + Q(wp.name) + ",\"ok\":false}");
                    continue;
                }
                var wpInst = UnityEngine.Object.Instantiate(wpPrefab);
                wpInst.name = wp.name;
                wpInst.transform.position = Vector3.zero;
                var allT = wpInst.GetComponentsInChildren<Transform>(true);
                var fp = new[] { new Vector3[allT.Length] };
                var fr = new[] { new Quaternion[allT.Length] };
                for (int i = 0; i < allT.Length; i++)
                {
                    fp[0][i] = allT[i].localPosition;
                    fr[0][i] = allT[i].localRotation;
                }
                string outP = Path.Combine(GlbWeaponDir, wp.name + ".glb");
                ExportAnimatedGlb(wpInst, allT, "static", fp, fr, outP);
                UnityEngine.Object.DestroyImmediate(wpInst);
                Debug.Log("WEAPON_BAKED " + outP);
                weaponReport.Add("{\"name\":" + Q(wp.name) + ",\"glb\":" + Q(outP) + ",\"ok\":true}");
            }
        }

        // -------- PART C: Multi-Slot Modular Animated GLBs on ba026 --------
        {
            var baPrefab = LoadCharPrefab(charBundle, batchMap, "ba026");
            var root = UnityEngine.Object.Instantiate(baPrefab);
            root.name = "ba026_modular";
            root.transform.position = Vector3.zero;
            root.transform.rotation = Quaternion.identity;
            root.transform.localScale = Vector3.one;
            DisablePreviewPhysics(root);

            var attachNotes = new List<string>();
            AttachModularPartsToBa026(root, charBundle, batchMap, attachNotes);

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
            Debug.Log("MODULAR_CLOTH_DISCOVERY chains=" + clothSim.chains.Count + " bones=" + clothSim.totalClothBones);
            attachNotes.Add("clothChains=" + clothSim.chains.Count + ",clothBones=" + clothSim.totalClothBones);

            Transform headT = FindNamedBone(allTransforms, "Bip001 Head");
            Transform neckT = FindNamedBone(allTransforms, "Bip001 Neck");
            Transform pelvisT = FindNamedBone(allTransforms, "Bip001 Pelvis");
            Transform bipRootT = FindNamedBone(allTransforms, "Bip001");
            if (bipRootT == null && pelvisT != null) bipRootT = pelvisT.parent;
            float bindNeckHeadDist = (headT != null && neckT != null) ? Vector3.Distance(headT.position, neckT.position) : 0f;

            var anim = root.GetComponentInChildren<Animator>(true);
            if (anim != null)
            {
                anim.cullingMode = AnimatorCullingMode.AlwaysAnimate;
                anim.applyRootMotion = false;
                anim.enabled = true;
            }

            foreach (var act in ModularActions)
            {
                RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);
                var clip = FindClipExactOrSub(anim, charBundle, animBundle, act.candidates, out string src);
                if (clip == null)
                    throw new InvalidOperationException("Missing modular clip for " + act.action);

                float len = Mathf.Max(clip.length, 0.05f);
                int n = act.frameCount;
                var framePos = new Vector3[n][];
                var frameRot = new Quaternion[n][];
                float maxHeadDrift = 0f;
                float maxClothSwingDeg = 0f;

                var graph = PlayableGraph.Create("Mod_" + act.action);
                graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
                var playable = AnimationClipPlayable.Create(graph, clip);
                playable.SetApplyFootIK(false);
                playable.SetApplyPlayableIK(false);
                var output = AnimationPlayableOutput.Create(graph, "ModOut", anim);
                output.SetSourcePlayable(playable);
                graph.Play();

                bool pelvisInit = false;
                Vector3 pelvisPos0 = Vector3.zero;

                if (act.loop)
                {
                    int stepsPerFrame = Mathf.Max(4, Mathf.CeilToInt((len / n) * 120f));
                    int nSub = n * stepsPerFrame;
                    float dt = len / nSub;
                    EvaluatePoseAt(graph, playable, clothSim, 0f, pelvisT, bipRootT, ref pelvisInit, ref pelvisPos0);
                    clothSim.SyncParticlesToCurrentTargets();

                    for (int cycle = 0; cycle < 3; cycle++)
                    {
                        for (int sub = 0; sub < nSub; sub++)
                        {
                            float u = (float)sub / nSub;
                            float tSub = Mathf.Clamp(len * u, 0f, clip.length);
                            EvaluatePoseAt(graph, playable, clothSim, tSub, pelvisT, bipRootT, ref pelvisInit, ref pelvisPos0);
                            clothSim.StepAndApply(dt, u);

                            if (cycle == 2 && (sub % stepsPerFrame) == 0)
                            {
                                int k = sub / stepsPerFrame;
                                if (headT != null && neckT != null)
                                {
                                    float d = Mathf.Abs(Vector3.Distance(headT.position, neckT.position) - bindNeckHeadDist);
                                    if (d > maxHeadDrift) maxHeadDrift = d;
                                }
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
                                    if (clothSim.isClothTransform[i] && ang > maxClothSwingDeg) maxClothSwingDeg = ang;
                                }
                            }
                        }
                    }
                }
                else
                {
                    float u0 = 0.02f, u1 = 0.96f;
                    int stepsPerFrame = Mathf.Max(4, Mathf.CeilToInt((len * (u1 - u0) / Mathf.Max(1, n - 1)) * 120f));
                    int nSub = (n - 1) * stepsPerFrame;
                    float dt = (len * (u1 - u0)) / nSub;
                    float tStart = Mathf.Clamp(len * u0, 0f, clip.length);

                    EvaluatePoseAt(graph, playable, clothSim, tStart, pelvisT, bipRootT, ref pelvisInit, ref pelvisPos0);
                    clothSim.SyncParticlesToCurrentTargets();
                    for (int s = 0; s < 42; s++)
                    {
                        EvaluatePoseAt(graph, playable, clothSim, tStart, pelvisT, bipRootT, ref pelvisInit, ref pelvisPos0);
                        clothSim.StepAndApply(1.0f / 120.0f, (float)s / 42.0f);
                    }

                    for (int sub = 0; sub <= nSub; sub++)
                    {
                        float frac = (float)sub / nSub;
                        float u = u0 + (u1 - u0) * frac;
                        float tSub = Mathf.Clamp(len * u, 0f, clip.length);
                        EvaluatePoseAt(graph, playable, clothSim, tSub, pelvisT, bipRootT, ref pelvisInit, ref pelvisPos0);
                        clothSim.StepAndApply(dt, frac);

                        if ((sub % stepsPerFrame) == 0)
                        {
                            int k = sub / stepsPerFrame;
                            if (k < n)
                            {
                                if (headT != null && neckT != null)
                                {
                                    float d = Mathf.Abs(Vector3.Distance(headT.position, neckT.position) - bindNeckHeadDist);
                                    if (d > maxHeadDrift) maxHeadDrift = d;
                                }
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
                                    if (clothSim.isClothTransform[i] && ang > maxClothSwingDeg) maxClothSwingDeg = ang;
                                }
                            }
                        }
                    }
                }

                graph.Destroy();
                RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);

                string outP = Path.Combine(GlbModDir, "ba026_" + act.action + ".glb");
                ExportAnimatedGlb(root, allTransforms, act.action, framePos, frameRot, outP);
                Debug.Log("MODULAR_BAKED " + outP + " clip=" + clip.name + " clothSwingDeg=" + maxClothSwingDeg.ToString("0.00", Inv));

                modularReport.Add(
                    "{\"action\":" + Q(act.action) +
                    ",\"clip\":" + Q(clip.name) +
                    ",\"source\":" + Q(src) +
                    ",\"frameCount\":" + n.ToString(Inv) +
                    ",\"clothChainCount\":" + clothSim.chains.Count.ToString(Inv) +
                    ",\"clothBoneCount\":" + clothSim.totalClothBones.ToString(Inv) +
                    ",\"maxClothSwingDeg\":" + maxClothSwingDeg.ToString("0.00", Inv) +
                    ",\"maxHeadDriftM\":" + maxHeadDrift.ToString("0.0000", Inv) +
                    ",\"notes\":" + Q(string.Join("; ", attachNotes.ToArray())) +
                    ",\"glb\":" + Q(outP) +
                    ",\"ok\":true}");
            }

            UnityEngine.Object.DestroyImmediate(root);
            Resources.UnloadUnusedAssets();
        }

        try { if (animBundle != null) animBundle.Unload(false); } catch { }
        try { if (charBundle != null) charBundle.Unload(false); } catch { }

        string repPath = Path.Combine(OutRoot, modularOnly ? "bake-wuxia-modular-report.json" : "bake-wuxia-report.json");
        string reportJson = modularOnly
            ? "{\n  \"modular\": [\n    " + string.Join(",\n    ", modularReport.ToArray()) + "\n  ]\n}\n"
            : "{\n" +
              "  \"poses\": [\n    " + string.Join(",\n    ", poseReport.ToArray()) + "\n  ],\n" +
              "  \"weapons\": [\n    " + string.Join(",\n    ", weaponReport.ToArray()) + "\n  ],\n" +
              "  \"modular\": [\n    " + string.Join(",\n    ", modularReport.ToArray()) + "\n  ]\n" +
              "}\n";
        File.WriteAllText(repPath, reportJson);
        Debug.Log("BAKE_WUXIA_REPORT written -> " + repPath);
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

    private static void ExecuteMusicPreviewBakes()
    {
        Directory.CreateDirectory(GlbMusicDir);
        var batchMap = ParseBatchListMap(Path.Combine(RunsDir, "batch-list.json"));
        var charBundle = LoadOrReuseBundle(CharBundlePath, "character");
        AssetBundle animBundle = File.Exists(AnimBundlePath)
            ? LoadOrReuseBundle(AnimBundlePath, "animation")
            : null;

        var musicReport = new List<string>();
        string[] chars = new[] { "ba026", "dd001" };
        string[] clips = new[] { "gl_m_flute01", "gl_m_zither01" };
        const int nFrames = 28;
        const float u0 = 0.0f;
        const float u1 = 0.55f;

        foreach (var code in chars)
        {
            var prefab = LoadCharPrefab(charBundle, batchMap, code);
            var root = UnityEngine.Object.Instantiate(prefab);
            root.name = code + "_music";
            root.transform.position = Vector3.zero;
            root.transform.rotation = Quaternion.identity;
            root.transform.localScale = Vector3.one;
            DisablePreviewPhysics(root);

            var initTransforms = root.GetComponentsInChildren<Transform>(true);
            Transform handR = FindNamedBone(initTransforms, "ha_Hand_R") ?? FindNamedBone(initTransforms, "Bip001 R Hand");
            Transform handL = FindNamedBone(initTransforms, "ha_Hand_L") ?? FindNamedBone(initTransforms, "Bip001 L Hand");
            CreateEmptySocket(handR, "SLOT_FLUTE_R");
            CreateEmptySocket(handL, "SLOT_FLUTE_L");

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

            var anim = root.GetComponentInChildren<Animator>(true);
            if (anim != null)
            {
                anim.cullingMode = AnimatorCullingMode.AlwaysAnimate;
                anim.applyRootMotion = false;
                anim.enabled = true;
            }

            foreach (var clipName in clips)
            {
                RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);
                var clip = FindClipExactOrSub(anim, charBundle, animBundle, new[] { clipName }, out string src);
                if (clip == null)
                {
                    musicReport.Add("{\"code\":" + Q(code) + ",\"clip\":" + Q(clipName) + ",\"ok\":false}");
                    continue;
                }

                float len = Mathf.Max(clip.length, 0.05f);
                var framePos = new Vector3[nFrames][];
                var frameRot = new Quaternion[nFrames][];

                var graph = PlayableGraph.Create("Music_" + code + "_" + clipName);
                graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
                var playable = AnimationClipPlayable.Create(graph, clip);
                playable.SetApplyFootIK(false);
                playable.SetApplyPlayableIK(false);
                var output = AnimationPlayableOutput.Create(graph, "MusicOut", anim);
                output.SetSourcePlayable(playable);
                graph.Play();

                bool pelvisInit = false;
                Vector3 pelvisPos0 = Vector3.zero;
                int stepsPerFrame = Mathf.Max(4, Mathf.CeilToInt((len * (u1 - u0) / Mathf.Max(1, nFrames - 1)) * 120f));
                int nSub = (nFrames - 1) * stepsPerFrame;
                float dt = (len * (u1 - u0)) / nSub;
                float tStart = Mathf.Clamp(len * u0, 0f, clip.length);

                EvaluatePoseAt(graph, playable, clothSim, tStart, pelvisT, bipRootT, ref pelvisInit, ref pelvisPos0);
                clothSim.SyncParticlesToCurrentTargets();
                for (int s = 0; s < 42; s++)
                {
                    EvaluatePoseAt(graph, playable, clothSim, tStart, pelvisT, bipRootT, ref pelvisInit, ref pelvisPos0);
                    clothSim.StepAndApply(1.0f / 120.0f, (float)s / 42.0f);
                }

                for (int sub = 0; sub <= nSub; sub++)
                {
                    float frac = (float)sub / nSub;
                    float u = u0 + (u1 - u0) * frac;
                    float tSub = Mathf.Clamp(len * u, 0f, clip.length);
                    EvaluatePoseAt(graph, playable, clothSim, tSub, pelvisT, bipRootT, ref pelvisInit, ref pelvisPos0);
                    clothSim.StepAndApply(dt, frac);

                    if ((sub % stepsPerFrame) == 0)
                    {
                        int k = sub / stepsPerFrame;
                        if (k < nFrames)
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
                    }
                }

                graph.Destroy();
                RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);

                string outP = Path.Combine(GlbMusicDir, code + "_" + clipName + ".glb");
                ExportAnimatedGlb(root, allTransforms, clipName, framePos, frameRot, outP);
                Debug.Log("MUSIC_BAKED " + outP + " clip=" + clip.name);
                musicReport.Add(
                    "{\"code\":" + Q(code) +
                    ",\"clip\":" + Q(clipName) +
                    ",\"source\":" + Q(src) +
                    ",\"frameCount\":" + nFrames.ToString(Inv) +
                    ",\"glb\":" + Q(outP) +
                    ",\"ok\":true}");
            }

            UnityEngine.Object.DestroyImmediate(root);
            Resources.UnloadUnusedAssets();
        }

        try { if (animBundle != null) animBundle.Unload(false); } catch { }
        try { if (charBundle != null) charBundle.Unload(false); } catch { }

        string repPath = Path.Combine(OutRoot, "bake-wuxia-music-report.json");
        string reportJson = "{\n  \"music\": [\n    " + string.Join(",\n    ", musicReport.ToArray()) + "\n  ]\n}\n";
        File.WriteAllText(repPath, reportJson);
        Debug.Log("BAKE_WUXIA_MUSIC_REPORT written -> " + repPath);
    }

    private static void EvaluateBlendedWalkFlute(
        PlayableGraph graph, AnimationLayerMixerPlayable mixer,
        AnimationClipPlayable walkPlayable, AnimationClipPlayable flutePlayable,
        ClothChainSim clothSim, Transform[] allTransforms, Transform spine1, bool[] isUpperDescendant,
        Vector3[] upperPos, Quaternion[] upperRot, float tWalk, float tFlute,
        Transform pelvisT, Transform bipRootT, ref bool pelvisInit, ref Vector3 pelvisPos0)
    {
        // Pass 1: Evaluate upper-body flute pose & cache spine1 world rotation + local upper bone pose.
        clothSim.RestoreClothBonesToRest();
        mixer.SetInputWeight(0, 0f);
        mixer.SetInputWeight(1, 1f);
        flutePlayable.SetTime(tFlute);
        graph.Evaluate(0f);
        Quaternion spine1WorldUpper = spine1.rotation;
        for (int i = 0; i < allTransforms.Length; i++)
        {
            if (!isUpperDescendant[i]) continue;
            upperPos[i] = allTransforms[i].localPosition;
            upperRot[i] = allTransforms[i].localRotation;
        }

        // Pass 2: Evaluate lower-body walk cycle, recenter pelvis X/Z, then re-apply blended upper pose.
        clothSim.RestoreClothBonesToRest();
        mixer.SetInputWeight(0, 1f);
        mixer.SetInputWeight(1, 0f);
        walkPlayable.SetTime(tWalk);
        graph.Evaluate(0f);
        if (pelvisT != null && bipRootT != null)
        {
            if (!pelvisInit)
            {
                pelvisPos0 = pelvisT.position;
                pelvisInit = true;
            }
            var shift = new Vector3(
                pelvisT.position.x - pelvisPos0.x,
                0f,
                pelvisT.position.z - pelvisPos0.z);
            bipRootT.position -= shift;
        }

        spine1.rotation = Quaternion.Slerp(spine1WorldUpper, spine1.rotation, 0.20f);
        for (int i = 0; i < allTransforms.Length; i++)
        {
            if (!isUpperDescendant[i]) continue;
            allTransforms[i].localPosition = upperPos[i];
            allTransforms[i].localRotation = upperRot[i];
        }
    }

    private static void ExecuteWalkFlutePreviewBakes()
    {
        Directory.CreateDirectory(GlbMusicDir);
        var batchMap = ParseBatchListMap(Path.Combine(RunsDir, "batch-list.json"));
        var charBundle = LoadOrReuseBundle(CharBundlePath, "character");
        AssetBundle animBundle = File.Exists(AnimBundlePath)
            ? LoadOrReuseBundle(AnimBundlePath, "animation")
            : null;

        var reportEntries = new List<string>();
        var specs = new[]
        {
            ("ba026", new[] { "gl_m_walk001", "gl_m_run001" }),
            ("dd001", new[] { "gl_f_walk001", "gl_m_walk001" }),
        };
        const int nFrames = 24;

        foreach (var (code, walkCandidates) in specs)
        {
            var prefab = LoadCharPrefab(charBundle, batchMap, code);
            var root = UnityEngine.Object.Instantiate(prefab);
            root.name = code + "_walk_flute";
            root.transform.position = Vector3.zero;
            root.transform.rotation = Quaternion.identity;
            root.transform.localScale = Vector3.one;
            DisablePreviewPhysics(root);

            var initTransforms = root.GetComponentsInChildren<Transform>(true);
            Transform handR = FindNamedBone(initTransforms, "ha_Hand_R") ?? FindNamedBone(initTransforms, "Bip001 R Hand");
            CreateEmptySocket(handR, "SLOT_FLUTE_R");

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
            Transform spine1 = FindNamedBone(allTransforms, "Bip001 Spine1") ?? FindNamedBone(allTransforms, "Bip001 Spine");
            if (spine1 == null) throw new InvalidOperationException("Missing Bip001 Spine1 on " + code);

            var isUpperDescendant = new bool[allTransforms.Length];
            for (int i = 0; i < allTransforms.Length; i++)
            {
                var t = allTransforms[i];
                if (t != spine1 && t.IsChildOf(spine1) && !clothSim.isClothTransform[i])
                    isUpperDescendant[i] = true;
            }
            var upperPos = new Vector3[allTransforms.Length];
            var upperRot = new Quaternion[allTransforms.Length];

            Transform headT = FindNamedBone(allTransforms, "Bip001 Head");
            Transform neckT = FindNamedBone(allTransforms, "Bip001 Neck");
            Transform pelvisT = FindNamedBone(allTransforms, "Bip001 Pelvis");
            Transform bipRootT = FindNamedBone(allTransforms, "Bip001");
            if (bipRootT == null && pelvisT != null) bipRootT = pelvisT.parent;
            float bindNeckHeadDist = (headT != null && neckT != null) ? Vector3.Distance(headT.position, neckT.position) : 0f;

            var anim = root.GetComponentInChildren<Animator>(true);
            if (anim != null)
            {
                anim.cullingMode = AnimatorCullingMode.AlwaysAnimate;
                anim.applyRootMotion = false;
                anim.enabled = true;
            }

            var walkClip = FindClipExactOrSub(anim, charBundle, animBundle, walkCandidates, out string walkSrc);
            var fluteClip = FindClipExactOrSub(anim, charBundle, animBundle, new[] { "gl_m_flute01" }, out string fluteSrc);
            if (walkClip == null || fluteClip == null)
                throw new InvalidOperationException("Missing walk or flute clip for " + code);

            float walkLen = Mathf.Max(walkClip.length, 0.05f);
            float fluteLen = Mathf.Max(fluteClip.length, 0.05f);
            int stepsPerFrame = Mathf.Max(4, Mathf.CeilToInt((walkLen / nFrames) * 120f));
            int nSub = nFrames * stepsPerFrame;
            float dt = walkLen / nSub;

            var graph = PlayableGraph.Create("WalkFlute_" + code);
            graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
            var walkPlayable = AnimationClipPlayable.Create(graph, walkClip);
            walkPlayable.SetApplyFootIK(false);
            walkPlayable.SetApplyPlayableIK(false);
            var flutePlayable = AnimationClipPlayable.Create(graph, fluteClip);
            flutePlayable.SetApplyFootIK(false);
            flutePlayable.SetApplyPlayableIK(false);

            var mixer = AnimationLayerMixerPlayable.Create(graph, 2);
            graph.Connect(walkPlayable, 0, mixer, 0);
            graph.Connect(flutePlayable, 0, mixer, 1);
            var output = AnimationPlayableOutput.Create(graph, "WalkFluteOut", anim);
            output.SetSourcePlayable(mixer);
            graph.Play();

            bool pelvisInit = false;
            Vector3 pelvisPos0 = Vector3.zero;
            EvaluateBlendedWalkFlute(
                graph, mixer, walkPlayable, flutePlayable, clothSim, allTransforms,
                spine1, isUpperDescendant, upperPos, upperRot,
                0f, Mathf.Clamp(1.5f, 0f, fluteLen), pelvisT, bipRootT, ref pelvisInit, ref pelvisPos0);
            clothSim.SyncParticlesToCurrentTargets();

            var framePos = new Vector3[nFrames][];
            var frameRot = new Quaternion[nFrames][];
            float maxHeadDrift = 0f;
            float maxClothSwingDeg = 0f;

            for (int cycle = 0; cycle < 3; cycle++)
            {
                for (int sub = 0; sub < nSub; sub++)
                {
                    float u = (float)sub / nSub;
                    float tWalk = Mathf.Clamp(u * walkLen, 0f, walkClip.length);
                    float uPing = 0.5f - 0.5f * Mathf.Cos(2f * Mathf.PI * u);
                    float tFlute = Mathf.Clamp(1.5f + 2.5f * uPing, 0f, fluteClip.length);

                    EvaluateBlendedWalkFlute(
                        graph, mixer, walkPlayable, flutePlayable, clothSim, allTransforms,
                        spine1, isUpperDescendant, upperPos, upperRot,
                        tWalk, tFlute, pelvisT, bipRootT, ref pelvisInit, ref pelvisPos0);
                    clothSim.StepAndApply(dt, u);

                    if (cycle == 2 && (sub % stepsPerFrame) == 0)
                    {
                        int k = sub / stepsPerFrame;
                        if (headT != null && neckT != null)
                        {
                            float d = Mathf.Abs(Vector3.Distance(headT.position, neckT.position) - bindNeckHeadDist);
                            if (d > maxHeadDrift) maxHeadDrift = d;
                        }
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
                            if (clothSim.isClothTransform[i] && ang > maxClothSwingDeg) maxClothSwingDeg = ang;
                        }
                    }
                }
            }

            graph.Destroy();
            RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);

            string outP = Path.Combine(GlbMusicDir, code + "_walk_flute.glb");
            ExportAnimatedGlb(root, allTransforms, "walk_flute", framePos, frameRot, outP);
            Debug.Log("WALK_FLUTE_BAKED " + outP + " walk=" + walkClip.name + " flute=" + fluteClip.name + " clothSwingDeg=" + maxClothSwingDeg.ToString("0.00", Inv));

            reportEntries.Add(
                "{\"code\":" + Q(code) +
                ",\"action\":\"walk_flute\"" +
                ",\"walkClip\":" + Q(walkClip.name) +
                ",\"fluteClip\":" + Q(fluteClip.name) +
                ",\"frameCount\":" + nFrames.ToString(Inv) +
                ",\"maxClothSwingDeg\":" + maxClothSwingDeg.ToString("0.00", Inv) +
                ",\"maxHeadDriftM\":" + maxHeadDrift.ToString("0.0000", Inv) +
                ",\"glb\":" + Q(outP) +
                ",\"ok\":true}");

            UnityEngine.Object.DestroyImmediate(root);
            Resources.UnloadUnusedAssets();
        }

        try { if (animBundle != null) animBundle.Unload(false); } catch { }
        try { if (charBundle != null) charBundle.Unload(false); } catch { }

        string repPath = Path.Combine(OutRoot, "bake-wuxia-walk-flute-report.json");
        string reportJson = "{\n  \"walk_flute\": [\n    " + string.Join(",\n    ", reportEntries.ToArray()) + "\n  ]\n}\n";
        File.WriteAllText(repPath, reportJson);
        Debug.Log("BAKE_WUXIA_WALK_FLUTE_REPORT written -> " + repPath);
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
        json.Append("{\"asset\":{\"version\":\"2.0\",\"generator\":\"BakeWuxiaShowcase\"},");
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
        // Never add an `if (!mesh.isReadable) return null;` guard here or ba026/dd001 body meshes will silently vanish.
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
            Debug.Log("BAKE_WUXIA_TEX_FAIL " + tex.name + " " + e.Message);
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
