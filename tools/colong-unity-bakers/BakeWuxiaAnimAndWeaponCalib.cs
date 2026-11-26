// Pass 1 Unity 6.3 baker for the Zero-GPU/Zero-Unity Wuxia Ready Library.
// Strictly read-only against Co Long and Ha Lac AssetBundles.
//
// Exports per game (-game colong | halac):
//   1. skeleton_ba026.json  - Exact ba026 bind-pose skeleton in glTF right-handed Y-up space.
//   2. _tmp_wbin/chunk_*.wbin - Chunked 24 FPS quantized int16 bone rotations + float32 Pelvis/Foot Y tracks.
//   3. anims_index.json     - Full searchable clip catalog (root travel, foot grounding, active bones, chunk offset).
//   4. weapons_calib.json   - Exact ha_Hand_R / R Hand calibration matrices & material/texture inventory for all weapons.
//
// CLI invocation (Unity 6000.3.27f1, -batchmode, NO -nographics):
//   Unity.exe -batchmode -projectPath <unity-scratch> -executeMethod BakeWuxiaAnimAndWeaponCalib.RunFromCli
//     -game colong -colongBundlesDir <colong> -sourceBundlesDir <src> -outDir <out> [-chunkSize 200] [-maxClips 0]
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

public static class BakeWuxiaAnimAndWeaponCalib
{
    private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;
    private const float SampleFps = 24f;
    private const uint WbinVersion = 1u;

    private static string ResolveArg(string flag, string envVar, string fallback = "")
    {
        var args = Environment.GetCommandLineArgs();
        for (int i = 0; i + 1 < args.Length; i++)
            if (string.Equals(args[i], flag, StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(args[i + 1]))
                return args[i + 1].Trim();
        var ev = Environment.GetEnvironmentVariable(envVar);
        return string.IsNullOrWhiteSpace(ev) ? fallback : ev.Trim();
    }

    private static bool HasFlag(string flag)
    {
        foreach (var a in Environment.GetCommandLineArgs())
            if (string.Equals(a, flag, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    private static int ResolveIntArg(string flag, string envVar, int fallback)
    {
        string raw = ResolveArg(flag, envVar, "");
        return int.TryParse(raw, NumberStyles.Integer, Inv, out int val) ? val : fallback;
    }

    private static string OutDir => Path.GetFullPath(ResolveArg("-outDir", "WUXIA_OUT_DIR", ""));
    private static string GameId => ResolveArg("-game", "WUXIA_GAME", "colong").ToLowerInvariant();
    private static string ColongBundlesDir => Path.GetFullPath(ResolveArg("-colongBundlesDir", "WUXIA_COLONG_BUNDLES_DIR", ""));
    private static string SourceBundlesDir => Path.GetFullPath(ResolveArg("-sourceBundlesDir", "WUXIA_SOURCE_BUNDLES_DIR", ""));
    private static string FlagPath => Path.Combine(OutDir, "pass1_bake.flag");
    private static string DonePath => Path.Combine(OutDir, "pass1_bake.done");

    private static bool _started;
    private static bool _exiting;
    private static int _editWaitTicks;
    private static int _exitCode;

    public static void RunFromCli()
    {
        try
        {
            Directory.CreateDirectory(OutDir);
            if (File.Exists(DonePath)) File.Delete(DonePath);
            SessionState.EraseBool("bake_wlib.exiting");
            SessionState.SetInt("bake_wlib.exitCode", 0);
            _started = false;
            _exiting = false;
            _editWaitTicks = 0;
            File.WriteAllText(FlagPath, GameId);
            EditorApplication.isPlaying = true;
        }
        catch (Exception e)
        {
            Debug.LogError("BAKE_WLIB_START_FAIL " + e);
            try { File.WriteAllText(DonePath, "1"); } catch { }
            EditorApplication.Exit(1);
        }
    }

    [InitializeOnLoad]
    public static class WlibWatcher
    {
        static WlibWatcher() { EditorApplication.update += Tick; }
    }

    private static void Tick()
    {
        if (!Application.isBatchMode) return;
        string od = ResolveArg("-outDir", "WUXIA_OUT_DIR", "");
        if (string.IsNullOrEmpty(od)) return;
        string fp = Path.Combine(Path.GetFullPath(od), "pass1_bake.flag");
        if (!File.Exists(fp)) return;

        if (SessionState.GetBool("bake_wlib.exiting", false) || _exiting)
        {
            if (EditorApplication.isPlaying || EditorApplication.isPlayingOrWillChangePlaymode) return;
            if (++_editWaitTicks < 2) return;
            int code = SessionState.GetInt("bake_wlib.exitCode", _exitCode);
            try { if (File.Exists(fp)) File.Delete(fp); } catch { }
            SessionState.EraseBool("bake_wlib.exiting");
            SessionState.EraseInt("bake_wlib.exitCode");
            File.WriteAllText(Path.Combine(Path.GetFullPath(od), "pass1_bake.done"), code.ToString(Inv));
            EditorApplication.Exit(code);
            return;
        }

        if (!EditorApplication.isPlaying || _started) return;
        _started = true;
        int exitCode = 0;
        try { Execute(); }
        catch (Exception e)
        {
            exitCode = 1;
            Debug.LogError("BAKE_WLIB_FATAL " + e);
        }

        _exitCode = exitCode;
        _exiting = true;
        SessionState.SetBool("bake_wlib.exiting", true);
        SessionState.SetInt("bake_wlib.exitCode", exitCode);
        EditorApplication.isPlaying = false;
    }

    private static readonly List<AssetBundle> _loadedBundles = new List<AssetBundle>();
    private static readonly Dictionary<string, AssetBundle> _bundleByPath = new Dictionary<string, AssetBundle>(StringComparer.OrdinalIgnoreCase);

    private static AssetBundle LoadBundleCached(string fullPath)
    {
        if (!File.Exists(fullPath)) return null;
        string norm = Path.GetFullPath(fullPath);
        if (_bundleByPath.TryGetValue(norm, out var existing) && existing != null) return existing;
        var b = AssetBundle.LoadFromFile(norm);
        if (b != null)
        {
            _bundleByPath[norm] = b;
            _loadedBundles.Add(b);
        }
        return b;
    }

    private static void UnloadAllBundles()
    {
        for (int i = _loadedBundles.Count - 1; i >= 0; i--)
        {
            try { if (_loadedBundles[i] != null) _loadedBundles[i].Unload(false); } catch { }
        }
        _loadedBundles.Clear();
        _bundleByPath.Clear();
    }

    private static void Execute()
    {
        string game = GameId;
        string outDir = OutDir;
        string clDir = ColongBundlesDir;
        string srcDir = SourceBundlesDir;
        int chunkSize = Mathf.Max(20, ResolveIntArg("-chunkSize", "WUXIA_CHUNK_SIZE", 200));
        int maxClips = Mathf.Max(0, ResolveIntArg("-maxClips", "WUXIA_MAX_CLIPS", 0));
        bool skipWeapons = HasFlag("-skipWeapons");
        bool skipAnims = HasFlag("-skipAnims");

        Directory.CreateDirectory(outDir);
        Debug.Log(string.Format(Inv, "WLIB_START game={0} src={1} out={2} chunk={3} maxClips={4}", game, srcDir, outDir, chunkSize, maxClips));

        // Always load Co Long ba026.prefab as canonical donor skeleton
        var clCharBundle = LoadBundleCached(Path.Combine(clDir, "character"));
        if (clCharBundle == null) throw new InvalidOperationException("Failed to load Co Long character bundle: " + clDir);
        var baPrefab = clCharBundle.LoadAsset<GameObject>("assets/character/b/ba026/prefab/ba026.prefab");
        if (baPrefab == null) throw new InvalidOperationException("Missing ba026.prefab in Co Long character bundle");

        var root = UnityEngine.Object.Instantiate(baPrefab);
        root.name = "ba026_wlib_donor";
        root.transform.position = Vector3.zero;
        root.transform.rotation = Quaternion.identity;
        root.transform.localScale = Vector3.one;
        foreach (var rb in root.GetComponentsInChildren<Rigidbody>(true)) { rb.useGravity = false; rb.isKinematic = true; }

        var allTransforms = root.GetComponentsInChildren<Transform>(true);
        var bindPos = new Vector3[allTransforms.Length];
        var bindRot = new Quaternion[allTransforms.Length];
        var bindScale = new Vector3[allTransforms.Length];
        var boneIndexOf = new Dictionary<Transform, int>(allTransforms.Length);
        for (int i = 0; i < allTransforms.Length; i++)
        {
            bindPos[i] = allTransforms[i].localPosition;
            bindRot[i] = allTransforms[i].localRotation;
            bindScale[i] = allTransforms[i].localScale;
            boneIndexOf[allTransforms[i]] = i;
        }

        Transform haR = FindNamedBone(allTransforms, "ha_Hand_R");
        Transform rHand = FindNamedBone(allTransforms, "Bip001 R Hand");
        Transform pelvisT = FindNamedBone(allTransforms, "Bip001 Pelvis");
        Transform bipRootT = FindNamedBone(allTransforms, "Bip001") ?? (pelvisT != null ? pelvisT.parent : null);
        Transform lFootT = FindNamedBone(allTransforms, "Bip001 L Foot");
        Transform rFootT = FindNamedBone(allTransforms, "Bip001 R Foot");
        int bipRootIdx = (bipRootT != null && boneIndexOf.ContainsKey(bipRootT)) ? boneIndexOf[bipRootT] : -1;
        int pelvisIdx = (pelvisT != null && boneIndexOf.ContainsKey(pelvisT)) ? boneIndexOf[pelvisT] : -1;
        int lFootIdx = (lFootT != null && boneIndexOf.ContainsKey(lFootT)) ? boneIndexOf[lFootT] : -1;
        int rFootIdx = (rFootT != null && boneIndexOf.ContainsKey(rFootT)) ? boneIndexOf[rFootT] : -1;
        int haRIdx = (haR != null && boneIndexOf.ContainsKey(haR)) ? boneIndexOf[haR] : -1;
        int rHandIdx = (rHand != null && boneIndexOf.ContainsKey(rHand)) ? boneIndexOf[rHand] : -1;

        Matrix4x4 mHaRInRHand = (haR != null && rHand != null) ? (rHand.worldToLocalMatrix * haR.localToWorldMatrix) : Matrix4x4.identity;
        Vector3 restPelvisW = (pelvisT != null) ? pelvisT.position : Vector3.zero;
        float restMinFootY = (lFootT != null && rFootT != null) ? Mathf.Min(lFootT.position.y, rFootT.position.y) : 0.14f;

        WriteSkeletonJson(
            Path.Combine(outDir, "skeleton_ba026.json"),
            allTransforms, boneIndexOf,
            pelvisIdx, bipRootIdx, lFootIdx, rFootIdx, rHandIdx, haRIdx,
            restPelvisW.y, restMinFootY);

        if (!skipWeapons)
        {
            ExportWeaponsCalib(game, clCharBundle, srcDir, mHaRInRHand, Path.Combine(outDir, "weapons_calib.json"));
        }

        if (!skipAnims)
        {
            var anim = root.GetComponentInChildren<Animator>(true);
            anim.runtimeAnimatorController = null;
            anim.cullingMode = AnimatorCullingMode.AlwaysAnimate;
            anim.applyRootMotion = false;
            anim.enabled = true;

            var clothSim = new ClothChainSim(allTransforms);
            BakeAllAnimations(
                game, srcDir, outDir, chunkSize, maxClips,
                anim, allTransforms, bindPos, bindRot, bindScale,
                clothSim, pelvisT, bipRootT, lFootT, rFootT,
                pelvisIdx, bipRootIdx, restPelvisW);
        }

        UnityEngine.Object.DestroyImmediate(root);
        UnloadAllBundles();
        Debug.Log("WLIB_COMPLETE game=" + game);
    }

    // ========================================================================
    // SKELETON JSON EXPORT
    // ========================================================================

    private static void WriteSkeletonJson(
        string outPath, Transform[] allTransforms, Dictionary<Transform, int> boneIndexOf,
        int pelvisIdx, int bipRootIdx, int lFootIdx, int rFootIdx, int rHandIdx, int haRIdx,
        float restPelvisY, float restMinFootY)
    {
        var sb = new StringBuilder(65536);
        sb.Append("{\"version\":1,\"boneCount\":").Append(allTransforms.Length);
        sb.Append(",\"pelvisIdx\":").Append(pelvisIdx);
        sb.Append(",\"bipRootIdx\":").Append(bipRootIdx);
        sb.Append(",\"lFootIdx\":").Append(lFootIdx);
        sb.Append(",\"rFootIdx\":").Append(rFootIdx);
        sb.Append(",\"rHandIdx\":").Append(rHandIdx);
        sb.Append(",\"haHandRIdx\":").Append(haRIdx);
        sb.Append(",\"restPelvisY\":").Append(restPelvisY.ToString("R", Inv));
        sb.Append(",\"restMinFootY\":").Append(restMinFootY.ToString("R", Inv));
        sb.Append(",\"bones\":[");
        for (int i = 0; i < allTransforms.Length; i++)
        {
            if (i > 0) sb.Append(",");
            var t = allTransforms[i];
            int pIdx = (t.parent != null && boneIndexOf.ContainsKey(t.parent)) ? boneIndexOf[t.parent] : -1;
            var lp = t.localPosition;
            var lq = GltfQuat(t.localRotation);
            var ls = t.localScale;
            var wp = t.position;
            var wq = GltfQuat(t.rotation);
            sb.Append("{\"idx\":").Append(i);
            sb.Append(",\"name\":").Append(Q(t.name));
            sb.Append(",\"parent\":").Append(pIdx);
            sb.Append(",\"localPosGltf\":[").Append(JoinF(new[] { lp.x, lp.y, -lp.z })).Append("]");
            sb.Append(",\"localRotGltf\":[").Append(JoinF(lq)).Append("]");
            sb.Append(",\"localScale\":[").Append(JoinF(new[] { ls.x, ls.y, ls.z })).Append("]");
            sb.Append(",\"worldPosGltf\":[").Append(JoinF(new[] { wp.x, wp.y, -wp.z })).Append("]");
            sb.Append(",\"worldRotGltf\":[").Append(JoinF(wq)).Append("]}");
        }
        sb.Append("]}");
        File.WriteAllText(outPath, sb.ToString(), new UTF8Encoding(false));
        Debug.Log("WLIB_SKELETON " + outPath + " bones=" + allTransforms.Length);
    }

    // ========================================================================
    // WEAPONS CALIBRATION EXPORT (CO LONG ~213 + HA LAC ~114)
    // ========================================================================

    private struct WeaponEntry
    {
        public string weaponId;
        public string family;
        public string prefabPath;
        public string sourceBundle;
        public string[] depBundles;
        public GameObject prefab;
    }

    private static void ExportWeaponsCalib(
        string game, AssetBundle clCharBundle, string srcDir, Matrix4x4 mHaRInRHand, string outPath)
    {
        var entries = new List<WeaponEntry>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        if (game == "colong")
        {
            var names = clCharBundle.GetAllAssetNames();
            Array.Sort(names, StringComparer.OrdinalIgnoreCase);
            foreach (var assetPath in names)
            {
                if (!assetPath.EndsWith(".prefab", StringComparison.OrdinalIgnoreCase)) continue;
                if (assetPath.IndexOf("/weapon/", StringComparison.OrdinalIgnoreCase) < 0) continue;
                string stem = Path.GetFileNameWithoutExtension(assetPath);
                if (string.IsNullOrEmpty(stem) || seen.Contains(stem)) continue;
                var pf = clCharBundle.LoadAsset<GameObject>(assetPath);
                if (pf == null) continue;
                seen.Add(stem);
                string fam = InferCoLongFamily(assetPath, stem);
                entries.Add(new WeaponEntry
                {
                    weaponId = stem,
                    family = fam,
                    prefabPath = assetPath,
                    sourceBundle = "character",
                    depBundles = new string[0],
                    prefab = pf,
                });
            }
        }
        else
        {
            // Ha Lac: pre-load shared accessory & weapon dependency bundles so all materials/textures resolve cleanly
            string[] sharedDeps = new[]
            {
                "accessories_dependencies", "weapon_dependencies",
                "accessories_000", "accessories_001", "accessories_002", "accessories_003",
                "accessories_004", "accessories_005", "accessories_006", "accessories_007",
                "accessories_008", "accessories_009", "accessories_010",
            };
            var loadedDepNames = new List<string>();
            foreach (var d in sharedDeps)
            {
                if (LoadBundleCached(Path.Combine(srcDir, d)) != null) loadedDepNames.Add(d);
            }

            // Priority 1: grouped weapon_wp0000 & weapon_wpt1000..1011 bundles (contain full PBR Alloy materials/textures)
            var groupFiles = new List<string>();
            var singleFiles = new List<string>();
            foreach (var f in Directory.GetFiles(srcDir))
            {
                string fn = Path.GetFileName(f);
                if (fn.Contains(".")) continue;
                if (fn.StartsWith("weapon_wp", StringComparison.OrdinalIgnoreCase)) groupFiles.Add(f);
                else if (fn.StartsWith("wpt", StringComparison.OrdinalIgnoreCase)) singleFiles.Add(f);
            }
            groupFiles.Sort(StringComparer.OrdinalIgnoreCase);
            singleFiles.Sort(StringComparer.OrdinalIgnoreCase);

            var allWpFiles = new List<string>(groupFiles.Count + singleFiles.Count);
            allWpFiles.AddRange(groupFiles);
            allWpFiles.AddRange(singleFiles);

            foreach (var f in allWpFiles)
            {
                string bname = Path.GetFileName(f);
                var b = LoadBundleCached(f);
                if (b == null) continue;
                var names = b.GetAllAssetNames();
                Array.Sort(names, StringComparer.OrdinalIgnoreCase);
                foreach (var assetPath in names)
                {
                    if (!assetPath.EndsWith(".prefab", StringComparison.OrdinalIgnoreCase)) continue;
                    string stem = Path.GetFileNameWithoutExtension(assetPath);
                    if (string.IsNullOrEmpty(stem) || seen.Contains(stem)) continue;
                    var pf = b.LoadAsset<GameObject>(assetPath);
                    if (pf == null) continue;
                    seen.Add(stem);
                    entries.Add(new WeaponEntry
                    {
                        weaponId = stem,
                        family = InferHaLacFamily(stem),
                        prefabPath = assetPath,
                        sourceBundle = bname,
                        depBundles = loadedDepNames.ToArray(),
                        prefab = pf,
                    });
                }
            }
        }

        Matrix4x4 mHaRInRHandGltf = ConvertMatrix(mHaRInRHand);
        var sb = new StringBuilder(131072);
        sb.Append("{\"game\":").Append(Q(game));
        sb.Append(",\"mHaRInRHandGltf\":").Append(MatArray(mHaRInRHandGltf));
        sb.Append(",\"weapons\":[");
        int exportedCount = 0;

        for (int idx = 0; idx < entries.Count; idx++)
        {
            var e = entries[idx];
            GameObject wpGo = null;
            try
            {
                wpGo = UnityEngine.Object.Instantiate(e.prefab);
                // Exact identity mount convention matching BakeCoLongSkillPreview.AttachSingleWeapon & BakeNhienMocSaberAnims
                wpGo.transform.position = Vector3.zero;
                wpGo.transform.rotation = Quaternion.identity;
                wpGo.transform.localScale = Vector3.one;

                // Locate primary high-poly mesh (prefer highest vertex count if LODs exist)
                Transform bestMeshT = null;
                Mesh bestMesh = null;
                Material bestMat = null;
                bool isSkinned = false;
                int meshChildCount = 0;

                foreach (var t in wpGo.GetComponentsInChildren<Transform>(true))
                {
                    Mesh candMesh = null;
                    Material candMat = null;
                    bool candSkinned = false;
                    var mf = t.GetComponent<MeshFilter>();
                    var mr = t.GetComponent<MeshRenderer>();
                    var smr = t.GetComponent<SkinnedMeshRenderer>();
                    if (mf != null && mf.sharedMesh != null)
                    {
                        candMesh = mf.sharedMesh;
                        if (mr != null && mr.sharedMaterials != null && mr.sharedMaterials.Length > 0)
                            candMat = mr.sharedMaterials[0];
                    }
                    else if (smr != null && smr.sharedMesh != null)
                    {
                        candMesh = smr.sharedMesh;
                        candSkinned = true;
                        if (smr.sharedMaterials != null && smr.sharedMaterials.Length > 0)
                            candMat = smr.sharedMaterials[0];
                    }
                    if (candMesh != null)
                    {
                        meshChildCount++;
                        if (bestMesh == null || candMesh.vertexCount > bestMesh.vertexCount)
                        {
                            bestMesh = candMesh;
                            bestMeshT = t;
                            bestMat = candMat;
                            isSkinned = candSkinned;
                        }
                    }
                }

                if (bestMesh == null || bestMeshT == null)
                {
                    UnityEngine.Object.DestroyImmediate(wpGo);
                    continue;
                }

                Matrix4x4 mMeshInWpRoot = wpGo.transform.worldToLocalMatrix * bestMeshT.localToWorldMatrix;
                Matrix4x4 mMeshInWpRootGltf = ConvertMatrix(mMeshInWpRoot);
                Matrix4x4 mMeshInRHandGltf = ConvertMatrix(mHaRInRHand * mMeshInWpRoot);

                // Compute weapon bounds in ha_Hand_R (wpRoot) glTF space for tip/guard blade-arc calibration!
                Bounds lb = bestMesh.bounds;
                Vector3 c = lb.center;
                Vector3 ex = lb.extents;
                Vector3 bMin = new Vector3(float.MaxValue, float.MaxValue, float.MaxValue);
                Vector3 bMax = new Vector3(float.MinValue, float.MinValue, float.MinValue);
                for (int sx = -1; sx <= 1; sx += 2)
                for (int sy = -1; sy <= 1; sy += 2)
                for (int sz = -1; sz <= 1; sz += 2)
                {
                    Vector3 cornerUnity = mMeshInWpRoot.MultiplyPoint3x4(new Vector3(c.x + sx * ex.x, c.y + sy * ex.y, c.z + sz * ex.z));
                    Vector3 cg = new Vector3(cornerUnity.x, cornerUnity.y, -cornerUnity.z);
                    bMin = Vector3.Min(bMin, cg);
                    bMax = Vector3.Max(bMax, cg);
                }
                Vector3 span = bMax - bMin;
                int domAx = (span.x >= span.y && span.x >= span.z) ? 0 : ((span.y >= span.z) ? 1 : 2);
                float maxLen = Mathf.Max(span.x, Mathf.Max(span.y, span.z));
                float loVal = bMin[domAx];
                float hiVal = bMax[domAx];
                float tipSign = (Mathf.Abs(hiVal) >= Mathf.Abs(loVal)) ? 1f : -1f;
                Vector3 midOther = (bMin + bMax) * 0.5f;
                Vector3 guardPos = midOther;
                guardPos[domAx] = Mathf.Clamp(0.08f * tipSign, loVal, hiVal);
                Vector3 tipPos = midOther;
                tipPos[domAx] = (tipSign > 0f) ? hiVal : loVal;

                string matName = (bestMat != null) ? bestMat.name : "";
                string shaderName = (bestMat != null && bestMat.shader != null) ? bestMat.shader.name : "";
                string diffTex = "";
                string normTex = "";
                string ormTex = "";
                if (bestMat != null)
                {
                    diffTex = FirstTexName(bestMat, new[] { "_MainTex", "_BaseMap", "_BaseColorMap", "_ColorMap", "_Diffuse" });
                    normTex = FirstTexName(bestMat, new[] { "_BumpMap", "_NormalMap", "_DetailNormalMap" });
                    ormTex = FirstTexName(bestMat, new[] { "_MetallicGlossMap", "_SpecGlossMap", "_SpecTex", "_MaskMap", "_OcclusionMap", "_RoughnessMap" });
                    // Fallback scan of all shader texture properties if custom shader uses unusual names
                    if (string.IsNullOrEmpty(diffTex))
                    {
                        try
                        {
                            foreach (var prop in bestMat.GetTexturePropertyNames())
                            {
                                var tx = bestMat.GetTexture(prop);
                                if (tx == null) continue;
                                string pl = prop.ToLowerInvariant();
                                string tl = tx.name.ToLowerInvariant();
                                if (string.IsNullOrEmpty(normTex) && (pl.Contains("bump") || pl.Contains("norm") || tl.Contains("normal") || tl.EndsWith("_n")))
                                    normTex = tx.name;
                                else if (string.IsNullOrEmpty(ormTex) && (pl.Contains("metal") || pl.Contains("spec") || pl.Contains("rough") || tl.Contains("alloy") || tl.EndsWith("_rgb")))
                                    ormTex = tx.name;
                                else if (string.IsNullOrEmpty(diffTex))
                                    diffTex = tx.name;
                            }
                        }
                        catch { }
                    }
                }

                string relMeshPath = GetRelativePath(wpGo.transform, bestMeshT);
                int triCount = (int)(bestMesh.GetIndexCount(0) / 3);
                for (int sm = 1; sm < bestMesh.subMeshCount; sm++) triCount += (int)(bestMesh.GetIndexCount(sm) / 3);

                if (exportedCount > 0) sb.Append(",");
                exportedCount++;
                sb.Append("{\"weaponId\":").Append(Q(e.weaponId));
                sb.Append(",\"family\":").Append(Q(e.family));
                sb.Append(",\"prefabPath\":").Append(Q(e.prefabPath));
                sb.Append(",\"sourceBundle\":").Append(Q(e.sourceBundle));
                sb.Append(",\"meshName\":").Append(Q(bestMesh.name));
                sb.Append(",\"meshChildPath\":").Append(Q(relMeshPath));
                sb.Append(",\"isSkinned\":").Append(isSkinned ? "true" : "false");
                sb.Append(",\"meshChildCount\":").Append(meshChildCount);
                sb.Append(",\"vertexCount\":").Append(bestMesh.vertexCount);
                sb.Append(",\"triCount\":").Append(triCount);
                sb.Append(",\"submeshCount\":").Append(bestMesh.subMeshCount);
                sb.Append(",\"materialName\":").Append(Q(matName));
                sb.Append(",\"shaderName\":").Append(Q(shaderName));
                sb.Append(",\"diffuseTex\":").Append(Q(diffTex));
                sb.Append(",\"normalTex\":").Append(Q(normTex));
                sb.Append(",\"ormTex\":").Append(Q(ormTex));
                sb.Append(",\"mMeshInWpRootGltf\":").Append(MatArray(mMeshInWpRootGltf));
                sb.Append(",\"mMeshInRHandGltf\":").Append(MatArray(mMeshInRHandGltf));
                sb.Append(",\"mHaRInRHandGltf\":").Append(MatArray(mHaRInRHandGltf));
                sb.Append(",\"boundsMinHaRGltf\":[").Append(JoinF(new[] { bMin.x, bMin.y, bMin.z })).Append("]");
                sb.Append(",\"boundsMaxHaRGltf\":[").Append(JoinF(new[] { bMax.x, bMax.y, bMax.z })).Append("]");
                sb.Append(",\"weaponLengthM\":").Append(maxLen.ToString("F4", Inv));
                sb.Append(",\"guardPosHaRGltf\":[").Append(JoinF(new[] { guardPos.x, guardPos.y, guardPos.z })).Append("]");
                sb.Append(",\"tipPosHaRGltf\":[").Append(JoinF(new[] { tipPos.x, tipPos.y, tipPos.z })).Append("]}");
            }
            catch (Exception ex)
            {
                Debug.LogWarning("WLIB_WP_SKIP " + e.weaponId + ": " + ex.Message);
            }
            finally
            {
                if (wpGo != null) UnityEngine.Object.DestroyImmediate(wpGo);
            }
        }
        sb.Append("],\"weaponCount\":").Append(exportedCount).Append("}");
        File.WriteAllText(outPath, sb.ToString(), new UTF8Encoding(false));
        Debug.Log("WLIB_WEAPONS_DONE game=" + game + " count=" + exportedCount + " -> " + outPath);
    }

    private static string FirstTexName(Material mat, string[] props)
    {
        foreach (var p in props)
        {
            if (!mat.HasProperty(p)) continue;
            var tx = mat.GetTexture(p);
            if (tx != null && !string.IsNullOrEmpty(tx.name)) return tx.name;
        }
        return "";
    }

    private static string GetRelativePath(Transform root, Transform child)
    {
        var stack = new List<string>();
        var cur = child;
        while (cur != null && cur != root) { stack.Add(cur.name); cur = cur.parent; }
        stack.Reverse();
        return string.Join("/", stack.ToArray());
    }

    private static string InferCoLongFamily(string assetPath, string stem)
    {
        string al = assetPath.ToLowerInvariant();
        if (al.Contains("/wp2/")) return "sword_wp2";
        if (al.Contains("/wp3/")) return "saber_wp3";
        if (al.Contains("/wp4/")) return "staff_spear_wp4";
        if (al.Contains("/wp5/")) return "dual_wp5";
        if (al.Contains("/wp6/")) return "fist_glove_wp6";
        if (al.Contains("/wp7/")) return "exotic_wp7";
        return "other";
    }

    private static string InferHaLacFamily(string stem)
    {
        string sl = stem.ToLowerInvariant();
        if (sl.StartsWith("wpt")) return "halac_wpt";
        if (sl.StartsWith("wp0")) return "halac_wp0";
        return "halac_other";
    }

    // ========================================================================
    // MASS 24 FPS HUMANOID ANIMATION BAKER -> CHUNKED .WBIN + ANIMS_INDEX.JSON
    // ========================================================================

    private struct ClipSourceItem
    {
        public string clipName;
        public string assetPath;
        public string sourceBundle;
        public string category;
    }

    private static bool IsNonHumanoidName(string assetPath, string stem)
    {
        string al = assetPath.ToLowerInvariant();
        string sl = stem.ToLowerInvariant();
        if (al.Contains("camera_animation") || al.Contains("/camera/")) return true;
        if (sl.StartsWith("__preview__") || sl.StartsWith("al20") || sl.StartsWith("tl_dragon")) return true;
        if (sl.Contains("facial") || sl.Contains("_mouth_") || sl.Contains("_blink") || sl.Contains("_eyebrow") || sl.Contains("_face_")) return true;
        if (sl.StartsWith("face_") || sl.StartsWith("eye_") || sl.StartsWith("mouth_")) return true;
        if (sl.StartsWith("horse_") || sl.Contains("_horse") || sl.StartsWith("animal_") || sl.StartsWith("pet_")) return true;
        if (sl.Contains("wolf") || sl.Contains("bear") || sl.Contains("deer") || sl.Contains("tiger") || sl.Contains("boar")) return true;
        if (sl.Contains("snake") || sl.Contains("eagle") || sl.Contains("chicken") || sl.Contains("duck") || sl.Contains("crocodile")) return true;
        if (sl.Contains("monkey") || sl.Contains("panda") || sl.Contains("rabbit") || sl.Contains("frog")) return true;
        return false;
    }

    private static string ClassifyClipCategory(string game, string stem)
    {
        string sl = stem.ToLowerInvariant();
        if (sl.StartsWith("gl_skill_") || sl.StartsWith("skill_")) return "skill";
        if (sl.StartsWith("fight_")) return "fight";
        if (sl.StartsWith("wuxia_")) return "wuxia";
        if (sl.StartsWith("ml_")) return "ml_combat";
        if (sl.StartsWith("old_")) return "old_action";
        if (sl.StartsWith("m_") || sl.StartsWith("w_") || sl.StartsWith("k_")) return "emote_social";
        if (sl.Contains("idle") || sl.Contains("stand")) return "idle";
        if (sl.Contains("run") || sl.Contains("walk") || sl.Contains("jump") || sl.Contains("sprint")) return "locomotion";
        return game + "_misc";
    }

    private static bool IsHumanoidBipClip(AnimationClip clip)
    {
        if (clip == null || clip.length < 0.04f || clip.empty) return false;
        if (clip.isHumanMotion) return true;
        var bindings = AnimationUtility.GetCurveBindings(clip);
        int bipHits = 0;
        for (int i = 0; i < bindings.Length; i++)
        {
            string p = bindings[i].path;
            if (!string.IsNullOrEmpty(p) && p.IndexOf("Bip001", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                if (++bipHits >= 4) return true;
            }
        }
        return false;
    }

    private static void BakeAllAnimations(
        string game, string srcDir, string outDir, int chunkSize, int maxClips,
        Animator anim, Transform[] allTransforms, Vector3[] bindPos, Quaternion[] bindRot, Vector3[] bindScale,
        ClothChainSim clothSim, Transform pelvisT, Transform bipRootT, Transform lFootT, Transform rFootT,
        int pelvisIdx, int bipRootIdx, Vector3 restPelvisW)
    {
        var animBundle = LoadBundleCached(Path.Combine(srcDir, "animation"));
        if (animBundle == null) throw new InvalidOperationException("Failed to load animation bundle in " + srcDir);

        var allNames = animBundle.GetAllAssetNames();
        Array.Sort(allNames, StringComparer.OrdinalIgnoreCase);

        var candidates = new List<ClipSourceItem>();
        var seenNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        int skippedByName = 0;

        foreach (var assetPath in allNames)
        {
            if (!assetPath.EndsWith(".anim", StringComparison.OrdinalIgnoreCase)) continue;
            string stem = Path.GetFileNameWithoutExtension(assetPath);
            if (string.IsNullOrEmpty(stem)) continue;
            if (IsNonHumanoidName(assetPath, stem)) { skippedByName++; continue; }
            string uniqueName = stem;
            if (seenNames.Contains(uniqueName))
            {
                // Disambiguate rare duplicate stems in subdirs (e.g. default/)
                string parentDir = Path.GetFileName(Path.GetDirectoryName(assetPath) ?? "dup");
                uniqueName = parentDir + "__" + stem;
                if (seenNames.Contains(uniqueName)) continue;
            }
            seenNames.Add(uniqueName);
            candidates.Add(new ClipSourceItem
            {
                clipName = uniqueName,
                assetPath = assetPath,
                sourceBundle = "animation",
                category = ClassifyClipCategory(game, stem),
            });
        }

        string wbinDir = Path.Combine(outDir, "_tmp_wbin");
        Directory.CreateDirectory(wbinDir);
        foreach (var oldF in Directory.GetFiles(wbinDir, "*.wbin"))
        {
            try { File.Delete(oldF); } catch { }
        }

        int numBones = allTransforms.Length;
        var bindRotGltf = new float[numBones][];
        for (int i = 0; i < numBones; i++) bindRotGltf[i] = GltfQuat(bindRot[i]);

        var indexSb = new StringBuilder(512 * 1024);
        indexSb.Append("{\"version\":1,\"game\":").Append(Q(game));
        indexSb.Append(",\"fps\":24,\"skeletonFile\":\"skeleton_ba026.json\"");
        indexSb.Append(",\"boneCount\":").Append(numBones);

        var clipMetaEntries = new List<string>();
        var chunkNames = new List<string>();

        int bakedTotal = 0;
        int skippedNonHumanoid = skippedByName;
        int chunkIdx = 0;
        int clipsInCurChunk = 0;
        MemoryStream chunkMem = new MemoryStream(16 * 1024 * 1024);
        BinaryWriter chunkWriter = new BinaryWriter(chunkMem, new UTF8Encoding(false), true);

        Action FlushChunk = () =>
        {
            if (clipsInCurChunk == 0) return;
            string cname = string.Format(Inv, "chunk_{0:D3}", chunkIdx);
            string cpath = Path.Combine(wbinDir, cname + ".wbin");
            using (var fs = new FileStream(cpath, FileMode.Create, FileAccess.Write))
            using (var bw = new BinaryWriter(fs, new UTF8Encoding(false)))
            {
                bw.Write((byte)'W'); bw.Write((byte)'B'); bw.Write((byte)'I'); bw.Write((byte)'N');
                bw.Write(WbinVersion);
                bw.Write((uint)numBones);
                bw.Write((uint)clipsInCurChunk);
                chunkWriter.Flush();
                byte[] payload = chunkMem.ToArray();
                bw.Write(payload);
            }
            chunkNames.Add(cname);
            Debug.Log(string.Format(Inv, "WLIB_CHUNK {0} clips={1} totalBaked={2}", cname, clipsInCurChunk, bakedTotal));
            chunkIdx++;
            clipsInCurChunk = 0;
            chunkMem.SetLength(0);
        };

        var activeList = new List<ushort>(numBones);
        float activeCosThresh = Mathf.Cos(0.25f * 0.5f * Mathf.Deg2Rad);

        for (int ci = 0; ci < candidates.Count; ci++)
        {
            if (maxClips > 0 && bakedTotal >= maxClips) break;
            var item = candidates[ci];
            AnimationClip clip = null;
            try
            {
                clip = animBundle.LoadAsset<AnimationClip>(item.assetPath);
            }
            catch
            {
                skippedNonHumanoid++;
                continue;
            }
            if (!IsHumanoidBipClip(clip))
            {
                skippedNonHumanoid++;
                continue;
            }

            try
            {
                int nFrames = Mathf.Clamp(Mathf.RoundToInt(clip.length * SampleFps) + 1, 2, 1200);
                float[] pelvisWorldY = new float[nFrames];
                float[] minFootWorldY = new float[nFrames];
                short[] pelvisWorldRotQ = new short[nFrames * 4];
                Quaternion[][] frameLocalRots = new Quaternion[nFrames][];

                RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);
                var graph = PlayableGraph.Create("Wlib_" + ci);
                graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
                var playable = AnimationClipPlayable.Create(graph, clip);
                playable.SetApplyFootIK(false);
                playable.SetApplyPlayableIK(false);
                var output = AnimationPlayableOutput.Create(graph, "Out", anim);
                output.SetSourcePlayable(playable);
                graph.Play();

                // Settle cloth chains at t=0
                clothSim.RestoreClothBonesToRest();
                playable.SetTime(0f);
                graph.Evaluate(0f);
                Vector3 rawPelvStart = (pelvisT != null) ? pelvisT.position : Vector3.zero;
                ZeroPelvisXZ(pelvisT, bipRootT, restPelvisW);
                clothSim.SyncParticlesToCurrentTargets();
                for (int s = 0; s < 8; s++)
                {
                    clothSim.StepAndApply(1.0f / 60.0f, s / 8.0f);
                }

                float rootTravelM = 0f;
                Vector3 prevRawPelv = rawPelvStart;
                Vector3 rawPelvEnd = rawPelvStart;
                float rawPelvMinY = float.MaxValue;
                float rawPelvMaxY = float.MinValue;
                float prevPwx = 0f, prevPwy = 0f, prevPwz = 0f, prevPww = 1f;

                float frameDt = 1.0f / SampleFps;
                for (int k = 0; k < nFrames; k++)
                {
                    float tSec = Mathf.Min(k * frameDt, clip.length);
                    clothSim.RestoreClothBonesToRest();
                    playable.SetTime(tSec);
                    graph.Evaluate(0f);

                    Vector3 curRawPelv = (pelvisT != null) ? pelvisT.position : Vector3.zero;
                    if (k > 0) rootTravelM += Vector3.Distance(curRawPelv, prevRawPelv);
                    prevRawPelv = curRawPelv;
                    rawPelvEnd = curRawPelv;

                    ZeroPelvisXZ(pelvisT, bipRootT, restPelvisW);
                    float uC = (float)k / Mathf.Max(1, nFrames - 1);
                    clothSim.StepAndApply(frameDt * 0.5f, uC);
                    clothSim.StepAndApply(frameDt * 0.5f, uC);

                    float py = (pelvisT != null) ? pelvisT.position.y : restPelvisW.y;
                    pelvisWorldY[k] = py;
                    if (py < rawPelvMinY) rawPelvMinY = py;
                    if (py > rawPelvMaxY) rawPelvMaxY = py;
                    minFootWorldY[k] = (lFootT != null && rFootT != null) ? Mathf.Min(lFootT.position.y, rFootT.position.y) : 0.14f;

                    float[] pwq = GltfQuat((pelvisT != null) ? pelvisT.rotation : Quaternion.identity);
                    if (k > 0 && (prevPwx * pwq[0] + prevPwy * pwq[1] + prevPwz * pwq[2] + prevPww * pwq[3]) < 0f)
                    {
                        pwq[0] = -pwq[0]; pwq[1] = -pwq[1]; pwq[2] = -pwq[2]; pwq[3] = -pwq[3];
                    }
                    prevPwx = pwq[0]; prevPwy = pwq[1]; prevPwz = pwq[2]; prevPww = pwq[3];
                    pelvisWorldRotQ[k * 4 + 0] = QuantI16(pwq[0]);
                    pelvisWorldRotQ[k * 4 + 1] = QuantI16(pwq[1]);
                    pelvisWorldRotQ[k * 4 + 2] = QuantI16(pwq[2]);
                    pelvisWorldRotQ[k * 4 + 3] = QuantI16(pwq[3]);

                    var fr = new Quaternion[numBones];
                    for (int bi = 0; bi < numBones; bi++)
                    {
                        var q = allTransforms[bi].localRotation;
                        if (k > 0 && Quaternion.Dot(frameLocalRots[k - 1][bi], q) < 0f)
                            q = new Quaternion(-q.x, -q.y, -q.z, -q.w);
                        fr[bi] = q;
                    }
                    frameLocalRots[k] = fr;
                }
                graph.Destroy();

                // Identify active bones (skip root=0 and Bip001=bipRootIdx; always include Bip001 Pelvis)
                activeList.Clear();
                for (int bi = 1; bi < numBones; bi++)
                {
                    if (bi == bipRootIdx) continue;
                    bool active = (bi == pelvisIdx);
                    if (!active)
                    {
                        var br = bindRot[bi];
                        for (int k = 0; k < nFrames; k++)
                        {
                            if (Mathf.Abs(Quaternion.Dot(frameLocalRots[k][bi], br)) < activeCosThresh)
                            {
                                active = true;
                                break;
                            }
                        }
                    }
                    if (active) activeList.Add((ushort)bi);
                }

                // Write clip record to chunk buffer
                byte[] nameBytes = Encoding.UTF8.GetBytes(item.clipName);
                chunkWriter.Write((ushort)nameBytes.Length);
                chunkWriter.Write(nameBytes);
                chunkWriter.Write((uint)nFrames);
                chunkWriter.Write(SampleFps);
                chunkWriter.Write((nFrames - 1) / SampleFps);
                for (int k = 0; k < nFrames; k++) chunkWriter.Write(pelvisWorldY[k]);
                for (int k = 0; k < nFrames; k++) chunkWriter.Write(minFootWorldY[k]);
                for (int k = 0; k < nFrames * 4; k++) chunkWriter.Write(pelvisWorldRotQ[k]);
                chunkWriter.Write((ushort)activeList.Count);
                for (int ai = 0; ai < activeList.Count; ai++) chunkWriter.Write(activeList[ai]);

                for (int ai = 0; ai < activeList.Count; ai++)
                {
                    int bi = activeList[ai];
                    float px = 0f, py2 = 0f, pz = 0f, pw = 1f;
                    for (int k = 0; k < nFrames; k++)
                    {
                        float[] gq = GltfQuat(frameLocalRots[k][bi]);
                        if (k > 0 && (px * gq[0] + py2 * gq[1] + pz * gq[2] + pw * gq[3]) < 0f)
                        {
                            gq[0] = -gq[0]; gq[1] = -gq[1]; gq[2] = -gq[2]; gq[3] = -gq[3];
                        }
                        px = gq[0]; py2 = gq[1]; pz = gq[2]; pw = gq[3];
                        chunkWriter.Write(QuantI16(gq[0]));
                        chunkWriter.Write(QuantI16(gq[1]));
                        chunkWriter.Write(QuantI16(gq[2]));
                        chunkWriter.Write(QuantI16(gq[3]));
                    }
                }

                // Compute summary stats for anims_index.json
                var sortedFoot = (float[])minFootWorldY.Clone();
                Array.Sort(sortedFoot);
                float footP10 = sortedFoot[Mathf.Clamp((int)(sortedFoot.Length * 0.10f), 0, sortedFoot.Length - 1)];
                float footMin = sortedFoot[0];
                float footMax = sortedFoot[sortedFoot.Length - 1];
                Vector3 rootDeltaUnity = rawPelvEnd - rawPelvStart;
                bool isLoop = clip.isLooping || item.clipName.IndexOf("idle", StringComparison.OrdinalIgnoreCase) >= 0 ||
                              item.clipName.IndexOf("loop", StringComparison.OrdinalIgnoreCase) >= 0 ||
                              item.clipName.IndexOf("run", StringComparison.OrdinalIgnoreCase) >= 0 ||
                              item.clipName.IndexOf("walk", StringComparison.OrdinalIgnoreCase) >= 0;

                string chunkTag = string.Format(Inv, "chunk_{0:D3}", chunkIdx);
                var msb = new StringBuilder(384);
                msb.Append(Q(item.clipName)).Append(":{");
                msb.Append("\"chunk\":").Append(Q(chunkTag));
                msb.Append(",\"clipIdx\":").Append(clipsInCurChunk);
                msb.Append(",\"frames\":").Append(nFrames);
                msb.Append(",\"durationSec\":").Append(((nFrames - 1) / SampleFps).ToString("F4", Inv));
                msb.Append(",\"rawLengthSec\":").Append(clip.length.ToString("F4", Inv));
                msb.Append(",\"activeBoneCount\":").Append(activeList.Count);
                msb.Append(",\"isLoopCandidate\":").Append(isLoop ? "true" : "false");
                msb.Append(",\"rootTravelM\":").Append(rootTravelM.ToString("F3", Inv));
                msb.Append(",\"rootDeltaGltf\":[").Append(JoinF(new[] { rootDeltaUnity.x, rootDeltaUnity.y, -rootDeltaUnity.z })).Append("]");
                msb.Append(",\"rawPelvisMinY\":").Append(rawPelvMinY.ToString("F4", Inv));
                msb.Append(",\"rawPelvisMaxY\":").Append(rawPelvMaxY.ToString("F4", Inv));
                msb.Append(",\"minFootYP10\":").Append(footP10.ToString("F4", Inv));
                msb.Append(",\"minFootYMin\":").Append(footMin.ToString("F4", Inv));
                msb.Append(",\"minFootYMax\":").Append(footMax.ToString("F4", Inv));
                msb.Append(",\"category\":").Append(Q(item.category));
                msb.Append(",\"sourceBundle\":").Append(Q(item.sourceBundle));
                msb.Append(",\"assetPath\":").Append(Q(item.assetPath));
                msb.Append("}");
                clipMetaEntries.Add(msb.ToString());

                bakedTotal++;
                clipsInCurChunk++;
                if (clipsInCurChunk >= chunkSize)
                {
                    FlushChunk();
                }
            }
            catch (Exception ex)
            {
                Debug.LogWarning("WLIB_CLIP_FAIL " + item.clipName + ": " + ex.Message);
            }
        }

        FlushChunk();
        chunkWriter.Dispose();
        chunkMem.Dispose();
        RestoreTransforms(allTransforms, bindPos, bindRot, bindScale);

        indexSb.Append(",\"totalClips\":").Append(bakedTotal);
        indexSb.Append(",\"skippedNonHumanoid\":").Append(skippedNonHumanoid);
        indexSb.Append(",\"chunks\":[");
        for (int i = 0; i < chunkNames.Count; i++)
        {
            if (i > 0) indexSb.Append(",");
            indexSb.Append(Q(chunkNames[i]));
        }
        indexSb.Append("],\"clips\":{");
        for (int i = 0; i < clipMetaEntries.Count; i++)
        {
            if (i > 0) indexSb.Append(",");
            indexSb.Append(clipMetaEntries[i]);
        }
        indexSb.Append("}}");
        string indexPath = Path.Combine(outDir, "anims_index.json");
        File.WriteAllText(indexPath, indexSb.ToString(), new UTF8Encoding(false));
        Debug.Log(string.Format(Inv, "WLIB_ANIMS_DONE game={0} baked={1} skipped={2} chunks={3} -> {4}", game, bakedTotal, skippedNonHumanoid, chunkNames.Count, indexPath));
    }

    private static void ZeroPelvisXZ(Transform pelvisT, Transform bipRootT, Vector3 restPelvisW)
    {
        if (pelvisT == null || bipRootT == null) return;
        var shift = new Vector3(pelvisT.position.x - restPelvisW.x, 0f, pelvisT.position.z - restPelvisW.z);
        bipRootT.position -= shift;
    }

    private static short QuantI16(float v)
    {
        int q = Mathf.RoundToInt(Mathf.Clamp(v, -1f, 1f) * 32767f);
        if (q < -32767) q = -32767;
        if (q > 32767) q = 32767;
        return (short)q;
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

    // ========================================================================
    // CLOTH CHAIN PHYSICS SIMULATOR (MATCHING BAKE_NHIEN_MOC_SABER_ANIMS)
    // ========================================================================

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
            var cur = new List<Transform>();
            var t = root;
            while (t != null && set.Contains(t))
            {
                cur.Add(t);
                Transform next = null;
                for (int c = 0; c < t.childCount; c++)
                {
                    var ch = t.GetChild(c);
                    if (set.Contains(ch)) { if (next == null) next = ch; else BuildChainsFromRoot(ch, set); }
                }
                t = next;
            }
            if (cur.Count < 2) return;
            var bones = cur.ToArray();
            int m = bones.Length;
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
                chObj.curPos[j] = chObj.targetPos[j];
                chObj.prevPos[j] = chObj.targetPos[j];
                chObj.capEffRadius[j] = new float[capsules.Count];
                for (int ci = 0; ci < capsules.Count; ci++)
                {
                    float d = Vector3.Distance(chObj.targetPos[j], ClosestPointOnSegment(chObj.targetPos[j], capsules[ci].curA, capsules[ci].curB));
                    chObj.capEffRadius[j][ci] = (d < 0.02f) ? 0f : Mathf.Min(capsules[ci].baseRadius, d * 0.94f);
                }
            }
            chains.Add(chObj);
        }

        public void RestoreClothBonesToRest()
        {
            foreach (var ch in chains)
                for (int i = 0; i < ch.bones.Length; i++)
                {
                    ch.bones[i].localPosition = ch.restLocalPos[i];
                    ch.bones[i].localRotation = ch.restLocalRot[i];
                }
        }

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
            Vector3 ab = b - a;
            float sq = ab.sqrMagnitude;
            return (sq < 1e-8f) ? a : a + ab * Mathf.Clamp01(Vector3.Dot(p - a, ab) / sq);
        }
    }

    // ========================================================================
    // MATH & JSON HELPERS
    // ========================================================================

    private static float[] GltfQuat(Quaternion q)
    {
        float l = Mathf.Sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
        if (l < 1e-6f) return new[] { 0f, 0f, 0f, 1f };
        float iv = 1f / l;
        return new[] { -q.x * iv, -q.y * iv, q.z * iv, q.w * iv };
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
        for (int c = 0; c < 4; c++)
            for (int r = 0; r < 4; r++)
                sb.Append(m[r, c].ToString("R", Inv)).Append((c == 3 && r == 3) ? "]" : ",");
        return sb.ToString();
    }

    private static string JoinF(float[] v)
    {
        var p = new List<string>(v.Length);
        foreach (var x in v) p.Add(x.ToString("R", Inv));
        return string.Join(",", p.ToArray());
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
