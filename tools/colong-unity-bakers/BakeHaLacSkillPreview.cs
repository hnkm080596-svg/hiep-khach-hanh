// Authentic Ha Lac Quan Hiep Truyen 1:1 Unity 6.3 Skill Preview Renderer (versioned in tools/colong-unity-bakers).
// Mounts Co Long ba026 hero (matching Heluo Bip001/ha_Hand_R rig) + matched Ha Lac weapon + Ha Lac
// action_* clips + Ha Lac config/effect/*.json Type:101 / GroundConditionEffectNode / GhostTrailEventNode
// events + effects/effects2 VFX prefabs. Remaps all 50 Ha Lac shaders to BiRP with ZERO magenta fallback,
// applies smart pullback auto-zoom camera, and captures 16 FPS JPG/PNG frames.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

public static class BakeHaLacSkillPreview
{
    private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    private static string ResolveArg(string flag, string envVar, string fallback = null)
    {
        var args = Environment.GetCommandLineArgs();
        for (int i = 0; i + 1 < args.Length; i++)
        {
            if (string.Equals(args[i], flag, StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(args[i + 1]))
                return args[i + 1].Trim();
        }
        var ev = Environment.GetEnvironmentVariable(envVar);
        return string.IsNullOrWhiteSpace(ev) ? fallback : ev.Trim();
    }

    private static int ResolveIntArg(string flag, string envVar, int fallback, int minVal, int maxVal)
    {
        string raw = ResolveArg(flag, envVar, null);
        if (!string.IsNullOrWhiteSpace(raw) && int.TryParse(raw, NumberStyles.Integer, Inv, out int val))
            return Mathf.Clamp(val, minVal, maxVal);
        return fallback;
    }

    private static bool ResolveBoolArg(string flag, string envVar, bool fallback)
    {
        string raw = ResolveArg(flag, envVar, null);
        if (string.IsNullOrWhiteSpace(raw)) return fallback;
        string rl = raw.ToLowerInvariant();
        if (rl == "1" || rl == "true" || rl == "yes" || rl == "on") return true;
        if (rl == "0" || rl == "false" || rl == "no" || rl == "off") return false;
        return fallback;
    }

    private static string WorkDir => Path.GetFullPath(ResolveArg("-halacWorkDir", "HALAC_PREVIEW_WORK_DIR", @"e:\HiepKhachHanh\tools\wuxia-sprite-pipeline\work\_halac_skill_preview"));
    private static string HaLacBundlesDir => Path.GetFullPath(ResolveArg("-halacBundlesDir", "HALAC_BUNDLES_DIR", @"C:\Users\hnkm0\Downloads\Ha Lac Quan Hiep Truyen\Ha Lac Quan Hiep Truyen\AssetBundles"));
    private static string CoLongBundlesDir => Path.GetFullPath(ResolveArg("-colongBundlesDir", "WUXIA_BUNDLES_DIR", @"E:\AS555\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\AssetBundles"));
    private static string TracksJsonPath => Path.GetFullPath(ResolveArg("-tracksJson", "HALAC_TRACKS_JSON", Path.Combine(WorkDir, "halac_preview_queue.json")));
    private static string OnlyFilter => ResolveArg("-onlySkills", "HALAC_ONLY_SKILLS", "");
    private static string FramesSubdir => ResolveArg("-framesSubdir", "HALAC_FRAMES_SUBDIR", "frames");
    private static int CaptureFpsArg => ResolveIntArg("-captureFps", "HALAC_CAPTURE_FPS", 16, 4, 60);
    private static string ImageFormatArg => ResolveArg("-imageFormat", "HALAC_IMAGE_FORMAT", "jpg");
    private static int JpegQualityArg => ResolveIntArg("-jpegQuality", "HALAC_JPEG_QUALITY", 90, 50, 100);
    private static int FrameWArg => ResolveIntArg("-frameWidth", "HALAC_FRAME_WIDTH", 540, 256, 1280);
    private static int FrameHArg => ResolveIntArg("-frameHeight", "HALAC_FRAME_HEIGHT", 380, 192, 960);
    private static bool AutoWeaponArg => ResolveBoolArg("-autoWeapon", "HALAC_AUTO_WEAPON", true);
    private static bool SmartCameraArg => ResolveBoolArg("-smartCamera", "HALAC_SMART_CAMERA", true);

    private static string FlagPath => Path.Combine(WorkDir, "halac_preview_render.flag");
    private static string DonePath => Path.Combine(WorkDir, "halac_preview_render.done");

    private static bool _started;
    private static bool _exiting;
    private static int _editWaitTicks;
    private static int _exitCode;
    private static HaLacPreviewSession _session;

    public static void RunFromCli()
    {
        try
        {
            Directory.CreateDirectory(WorkDir);
            if (File.Exists(DonePath)) File.Delete(DonePath);
            SessionState.EraseBool("halac_prev.exiting");
            SessionState.SetInt("halac_prev.exitCode", 0);
            _started = false;
            _exiting = false;
            _editWaitTicks = 0;
            _session = null;
            File.WriteAllText(FlagPath, "run");
            EditorApplication.isPlaying = true;
        }
        catch (Exception e)
        {
            Debug.LogError("HALAC_PREV_START_FAIL " + e);
            try { File.WriteAllText(DonePath, "1"); } catch { }
            EditorApplication.Exit(1);
        }
    }

    [InitializeOnLoad]
    public static class HaLacPreviewWatcher
    {
        static HaLacPreviewWatcher() { EditorApplication.update += Tick; }
    }

    private static void Tick()
    {
        if (!Application.isBatchMode) return;
        string wd = WorkDir;
        if (string.IsNullOrEmpty(wd)) return;
        string fp = Path.Combine(wd, "halac_preview_render.flag");
        if (!File.Exists(fp)) return;

        if (SessionState.GetBool("halac_prev.exiting", false) || _exiting)
        {
            if (EditorApplication.isPlaying || EditorApplication.isPlayingOrWillChangePlaymode) return;
            _editWaitTicks++;
            if (_editWaitTicks < 2) return;
            int code = SessionState.GetInt("halac_prev.exitCode", _exitCode);
            try { if (File.Exists(fp)) File.Delete(fp); } catch { }
            SessionState.EraseBool("halac_prev.exiting");
            SessionState.EraseInt("halac_prev.exitCode");
            File.WriteAllText(DonePath, code.ToString(Inv));
            EditorApplication.Exit(code);
            return;
        }

        if (!EditorApplication.isPlaying) return;

        if (!_started)
        {
            _started = true;
            var cfg = new RenderConfig
            {
                captureFps = CaptureFpsArg,
                useJpg = !string.Equals(ImageFormatArg, "png", StringComparison.OrdinalIgnoreCase),
                jpegQuality = JpegQualityArg,
                frameW = FrameWArg,
                frameH = FrameHArg,
                autoWeapon = AutoWeaponArg,
                smartCamera = SmartCameraArg,
            };
            _session = new HaLacPreviewSession(HaLacBundlesDir, CoLongBundlesDir, TracksJsonPath, WorkDir, FramesSubdir, OnlyFilter, cfg);
            if (!_session.Init())
            {
                _session.Dispose();
                _session = null;
                FinishRun(1);
            }
            return;
        }

        if (_session != null)
        {
            try
            {
                bool keepGoing = _session.TickOneFrame();
                if (!keepGoing)
                {
                    int rc = _session.ExitCode;
                    _session.Dispose();
                    _session = null;
                    FinishRun(rc);
                }
            }
            catch (Exception e)
            {
                Debug.LogError("HALAC_PREV_TICK_FAIL " + e);
                try { _session.Dispose(); } catch { }
                _session = null;
                FinishRun(1);
            }
        }
    }

    private static void FinishRun(int exitCode)
    {
        _exitCode = exitCode;
        _exiting = true;
        SessionState.SetBool("halac_prev.exiting", true);
        SessionState.SetInt("halac_prev.exitCode", exitCode);
        EditorApplication.isPlaying = false;
    }

    private class RenderConfig
    {
        public int captureFps;
        public bool useJpg;
        public int jpegQuality;
        public int frameW;
        public int frameH;
        public bool autoWeapon;
        public bool smartCamera;
    }

    // -------------------------------------------------------------------------
    // Normalized Ha Lac Queue Manifest Schema (produced from timelines_catalog.json)
    // -------------------------------------------------------------------------
    [Serializable]
    public class HaLacManifest
    {
        public HaLacSkillPick[] skills;
        public HaLacSkillPick[] timelines;
        public HaLacSkillPick[] selectedPicks;
    }

    [Serializable]
    public class HaLacSkillPick
    {
        public string skillId;
        public string description;
        public string group;
        public string clipName;
        public string weaponFamily;
        public string weaponBundleR;
        public string weaponPrefabR;
        public string weaponBoneR;
        public string weaponBundleL;
        public string weaponPrefabL;
        public string weaponBoneL;
        public float duration;
        public float dummyZ;
        public bool hideDummy;
        public float[] camPos;
        public float[] camTarget;
        public float camFov;
        public float[] hitTimes;
        public HaLacVfxEvent[] vfxEvents;
        public HaLacGhostTrailEvent[] ghostTrails;
    }

    [Serializable]
    public class HaLacVfxEvent
    {
        public string prefabName;
        public string bundleHint;
        public string containerPath;
        public float time;
        public float timeout;
        public string relativePath;
        public string attachPointPath;
        public int parentAttachPoint;
        public int targetAttachPoint;
        public float[] position;
        public float[] rotation;
        public float[] scale;
        public bool ignoreParent;
        public bool ignoreParentRotation;
        public bool isOnTarget;
        public bool isEmitter;
        public bool isEmitForward;
        public bool isEmitReverse;
    }

    [Serializable]
    public class HaLacGhostTrailEvent
    {
        public float time;
        public float duration;
        public float intervalTime;
        public float lifeTime;
        public float fadeTime;
        public string materialPath;
    }

    // -------------------------------------------------------------------------
    // Ha Lac Preview Session
    // -------------------------------------------------------------------------
    private class HaLacPreviewSession
    {
        public int ExitCode { get; private set; }
        private readonly string _hlBundlesDir;
        private readonly string _clBundlesDir;
        private readonly string _tracksJson;
        private readonly string _workDir;
        private readonly string _framesSubdir;
        private readonly HashSet<string> _onlySet;
        private readonly RenderConfig _cfg;

        private AssetBundle _colongCharBundle;
        private AssetBundle _colongAnimBundle;
        private AssetBundle _fxBundle1;
        private AssetBundle _fxBundle2;
        private readonly List<AssetBundle> _depBundles = new List<AssetBundle>();
        private readonly List<AssetBundle> _animBundles = new List<AssetBundle>();
        private readonly Dictionary<string, AssetBundle> _weaponBundles = new Dictionary<string, AssetBundle>(StringComparer.OrdinalIgnoreCase);

        private struct BundleAssetRef { public AssetBundle bundle; public string path; }
        private readonly Dictionary<string, BundleAssetRef> _animLookup = new Dictionary<string, BundleAssetRef>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, BundleAssetRef> _fxLookup = new Dictionary<string, BundleAssetRef>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, BundleAssetRef> _matLookup = new Dictionary<string, BundleAssetRef>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, float> _prefabRadiusCache = new Dictionary<string, float>(StringComparer.OrdinalIgnoreCase);

        private Camera _cam;
        private RenderTexture _rt;
        private Texture2D _readTex;
        private string _framesRoot;

        private readonly List<HaLacSkillPick> _queue = new List<HaLacSkillPick>();
        private int _queueIdx;
        private int _skillsCompleted;

        // Per-skill live state
        private HaLacSkillPick _curPick;
        private string _curOutDir;
        private GameObject _hero;
        private GameObject _dummy;
        private GameObject _fxRoot;
        private GameObject _ghostRoot;
        private ClothChainSim _heroCloth;
        private Transform _heroPelvis;
        private SkinnedMeshRenderer[] _heroSkinnedMeshes;
        private SimpleClipDriver _heroDriver;
        private SimpleClipDriver _dummyDriver;
        private AnimationClip _hurtClip;
        private AnimationClip _idleClip;

        private readonly List<HaLacVfxEvent> _vfxEvents = new List<HaLacVfxEvent>();
        private bool[] _vfxSpawned;
        private readonly List<ActiveVfx> _activeFx = new List<ActiveVfx>();

        private readonly List<HaLacGhostTrailEvent> _ghostEvents = new List<HaLacGhostTrailEvent>();
        private float[] _ghostNextSpawnT;
        private readonly List<ActiveGhost> _activeGhosts = new List<ActiveGhost>();

        private int _frameIdx;
        private int _totalFrames;
        private int _pinkCount;
        private int _spawnedCount;
        private int _ghostSpawnedCount;
        private int _maxParticles;
        private string _activeWeaponLabel;

        // Smart pullback camera state
        private Vector3 _camTarget;
        private Vector3 _camViewDir;
        private float _camDistance;
        private float _camMinDistance;
        private float _camMaxDistance;
        private bool _hasExplicitCam;

        public HaLacPreviewSession(
            string hlBundlesDir,
            string clBundlesDir,
            string tracksJson,
            string workDir,
            string framesSubdir,
            string onlyFilter,
            RenderConfig cfg)
        {
            _hlBundlesDir = hlBundlesDir;
            _clBundlesDir = clBundlesDir;
            _tracksJson = tracksJson;
            _workDir = workDir;
            _framesSubdir = string.IsNullOrWhiteSpace(framesSubdir) ? "frames" : framesSubdir.Trim();
            _cfg = cfg;
            _onlySet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (!string.IsNullOrWhiteSpace(onlyFilter))
            {
                foreach (var part in onlyFilter.Split(new[] { ',', ';', ' ' }, StringSplitOptions.RemoveEmptyEntries))
                    _onlySet.Add(part.Trim());
            }
        }

        public bool Init()
        {
            try
            {
                QualitySettings.vSyncCount = 0;
                Application.targetFrameRate = -1;
                Time.captureFramerate = _cfg.captureFps;

                SetupStudioScene();
                LoadBundles();

                string raw = File.ReadAllText(_tracksJson);
                var manifest = JsonUtility.FromJson<HaLacManifest>(raw);
                HaLacSkillPick[] arr = null;
                if (manifest != null)
                {
                    if (manifest.skills != null && manifest.skills.Length > 0) arr = manifest.skills;
                    else if (manifest.timelines != null && manifest.timelines.Length > 0) arr = manifest.timelines;
                    else if (manifest.selectedPicks != null && manifest.selectedPicks.Length > 0) arr = manifest.selectedPicks;
                }
                if (arr == null || arr.Length == 0)
                    throw new InvalidOperationException("No skills/timelines parsed from " + _tracksJson);

                foreach (var pick in arr)
                {
                    if (pick == null || string.IsNullOrEmpty(pick.skillId)) continue;
                    if (_onlySet.Count > 0 && !_onlySet.Contains(pick.skillId)) continue;
                    _queue.Add(pick);
                }

                _framesRoot = Path.Combine(_workDir, _framesSubdir);
                Directory.CreateDirectory(_framesRoot);
                Debug.Log("HALAC_QUEUE_READY count=" + _queue.Count
                    + " fps=" + _cfg.captureFps
                    + " fmt=" + (_cfg.useJpg ? "jpg" : "png")
                    + " size=" + _cfg.frameW + "x" + _cfg.frameH
                    + " framesRoot=" + _framesRoot);
                return true;
            }
            catch (Exception e)
            {
                Debug.LogError("HALAC_PREV_INIT_FAIL " + e);
                ExitCode = 1;
                return false;
            }
        }

        public bool TickOneFrame()
        {
            if (_curPick == null)
            {
                if (_queueIdx >= _queue.Count) return false;
                BeginSkill(_queue[_queueIdx++]);
            }

            if (_frameIdx >= _totalFrames)
            {
                EndCurrentSkill();
                return _queueIdx < _queue.Count;
            }

            StepSimulationFrame(_frameIdx);
            if (_cfg.smartCamera && !_hasExplicitCam)
            {
                EnsureLiveContentInFrustum();
            }
            CaptureFrame(_frameIdx);
            _frameIdx++;

            if (_frameIdx >= _totalFrames)
            {
                EndCurrentSkill();
                return _queueIdx < _queue.Count;
            }
            return true;
        }

        public void Dispose()
        {
            EndCurrentSkill();
            try
            {
                if (_cam != null) _cam.targetTexture = null;
                if (_rt != null) { _rt.Release(); UnityEngine.Object.DestroyImmediate(_rt); }
                if (_readTex != null) UnityEngine.Object.DestroyImmediate(_readTex);
                foreach (var kv in _weaponBundles) if (kv.Value != null) kv.Value.Unload(false);
                foreach (var b in _animBundles) if (b != null) b.Unload(false);
                if (_fxBundle2 != null) _fxBundle2.Unload(false);
                if (_fxBundle1 != null) _fxBundle1.Unload(false);
                foreach (var b in _depBundles) if (b != null) b.Unload(false);
                if (_colongAnimBundle != null) _colongAnimBundle.Unload(false);
                if (_colongCharBundle != null) _colongCharBundle.Unload(false);
            }
            catch { }
            Time.captureFramerate = 0;
        }

        private void SetupStudioScene()
        {
            foreach (var c in UnityEngine.Object.FindObjectsByType<Camera>(FindObjectsSortMode.None))
                c.gameObject.SetActive(false);
            foreach (var l in UnityEngine.Object.FindObjectsByType<Light>(FindObjectsSortMode.None))
                l.gameObject.SetActive(false);

            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.24f, 0.28f, 0.35f, 1f);
            RenderSettings.fog = false;

            var floor = GameObject.CreatePrimitive(PrimitiveType.Plane);
            floor.name = "ArenaFloor";
            floor.transform.position = Vector3.zero;
            floor.transform.localScale = new Vector3(4.0f, 1f, 4.0f);
            var floorShader = Shader.Find("CoLongPreview/ArenaFloor") ?? Shader.Find("Standard");
            var floorMat = new Material(floorShader);
            if (floorMat.HasProperty("_MaxRadius")) floorMat.SetFloat("_MaxRadius", 16.0f);
            floor.GetComponent<Renderer>().sharedMaterial = floorMat;

            CreateDirLight("StudioKey", new Vector3(45f, -38f, 0f), new Color(1.0f, 0.96f, 0.90f), 1.35f);
            CreateDirLight("StudioFill", new Vector3(28f, 130f, 0f), new Color(0.65f, 0.80f, 1.0f), 0.55f);
            CreateDirLight("StudioRim", new Vector3(22f, 200f, 0f), new Color(0.85f, 0.90f, 1.0f), 0.70f);

            var camObj = new GameObject("PreviewCamera");
            _cam = camObj.AddComponent<Camera>();
            _cam.clearFlags = CameraClearFlags.SolidColor;
            _cam.backgroundColor = new Color(0.082f, 0.102f, 0.133f, 1f);
            _cam.fieldOfView = 45f;
            _cam.nearClipPlane = 0.1f;
            _cam.farClipPlane = 160f;
            _cam.allowHDR = false;
            _cam.allowMSAA = true;

            _rt = new RenderTexture(_cfg.frameW, _cfg.frameH, 24, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB);
            _rt.antiAliasing = 4;
            _rt.Create();
            _cam.targetTexture = _rt;
            _readTex = new Texture2D(_cfg.frameW, _cfg.frameH, TextureFormat.RGB24, false);
        }

        private static void CreateDirLight(string name, Vector3 euler, Color color, float intensity)
        {
            var go = new GameObject(name);
            var l = go.AddComponent<Light>();
            l.type = LightType.Directional;
            l.color = color;
            l.intensity = intensity;
            l.shadows = LightShadows.None;
            go.transform.rotation = Quaternion.Euler(euler);
        }

        private void LoadBundles()
        {
            // 1. Co Long ba026 hero rig (identical Heluo Bip001/ha_Hand_R hierarchy as Ha Lac).
            _colongCharBundle = LoadBundleRequired(Path.Combine(_clBundlesDir, "character"), "colong_character");
            string clAnimPath = Path.Combine(_clBundlesDir, "animation");
            if (File.Exists(clAnimPath))
                _colongAnimBundle = TryLoadBundle(clAnimPath, "colong_animation");

            // 2. Ha Lac dependency bundles first so cross-bundle textures/materials resolve automatically.
            string[] depNames = { "common_dependency", "dependency", "weapon_dependencies", "accessories_dependencies", "character_dependencies" };
            foreach (var dn in depNames)
            {
                var b = TryLoadBundle(Path.Combine(_hlBundlesDir, dn), "hl_" + dn);
                if (b != null) _depBundles.Add(b);
            }

            // 3. Ha Lac effects + effects2 bundles.
            _fxBundle1 = LoadBundleRequired(Path.Combine(_hlBundlesDir, "effects"), "hl_effects");
            _fxBundle2 = TryLoadBundle(Path.Combine(_hlBundlesDir, "effects2"), "hl_effects2");
            IndexFxBundle(_fxBundle1);
            IndexFxBundle(_fxBundle2);

            // 4. Ha Lac humanoid animation bundles (skip action_al animals).
            string[] animBundleNames = { "action_sk", "action_wu", "action_ml", "action_m_", "action_w_", "action_ol", "action_k_", "action_wl" };
            foreach (var ab in animBundleNames)
            {
                var b = TryLoadBundle(Path.Combine(_hlBundlesDir, ab), "hl_" + ab);
                if (b == null) continue;
                _animBundles.Add(b);
                foreach (var n in b.GetAllAssetNames())
                {
                    if (!n.EndsWith(".anim", StringComparison.OrdinalIgnoreCase)) continue;
                    var r = new BundleAssetRef { bundle = b, path = n };
                    _animLookup[n] = r;
                    string stem = Path.GetFileNameWithoutExtension(n);
                    if (!_animLookup.ContainsKey(stem)) _animLookup[stem] = r;
                }
            }

            _idleClip = LoadHaLacClip("wuxia_m_idle101")
                ?? LoadHaLacClip("ml_idle006")
                ?? LoadHaLacClip("old_m_idle110")
                ?? (_colongAnimBundle != null ? _colongAnimBundle.LoadAsset<AnimationClip>("assets/character/all_action/animation/fight_single_idle01.anim") : null);
            _hurtClip = LoadHaLacClip("wuxia_m_idle102@hurt01")
                ?? LoadHaLacClip("m_hurt_a01")
                ?? _idleClip;

            Debug.Log("HALAC_BUNDLES_READY anims=" + _animLookup.Count
                + " fx=" + _fxLookup.Count
                + " mats=" + _matLookup.Count
                + " deps=" + _depBundles.Count);
        }

        private void IndexFxBundle(AssetBundle b)
        {
            if (b == null) return;
            foreach (var n in b.GetAllAssetNames())
            {
                if (n.EndsWith(".prefab", StringComparison.OrdinalIgnoreCase))
                {
                    var r = new BundleAssetRef { bundle = b, path = n };
                    _fxLookup[n] = r;
                    string stem = Path.GetFileNameWithoutExtension(n);
                    if (!_fxLookup.ContainsKey(stem)) _fxLookup[stem] = r;
                    // Also index relative Effect_Prefab/... path without extension (matching Ha Lac JSON prefabName).
                    int idx = n.IndexOf("effect_prefab/", StringComparison.OrdinalIgnoreCase);
                    if (idx >= 0)
                    {
                        string rel = n.Substring(idx);
                        string relNoExt = rel.Substring(0, rel.Length - ".prefab".Length);
                        if (!_fxLookup.ContainsKey(rel)) _fxLookup[rel] = r;
                        if (!_fxLookup.ContainsKey(relNoExt)) _fxLookup[relNoExt] = r;
                    }
                }
                else if (n.EndsWith(".mat", StringComparison.OrdinalIgnoreCase))
                {
                    var r = new BundleAssetRef { bundle = b, path = n };
                    _matLookup[n] = r;
                    string stem = Path.GetFileNameWithoutExtension(n);
                    if (!_matLookup.ContainsKey(stem)) _matLookup[stem] = r;
                    int idx = n.IndexOf("fxghosttrial_materials/", StringComparison.OrdinalIgnoreCase);
                    if (idx >= 0)
                    {
                        string rel = n.Substring(idx);
                        string relNoExt = rel.Substring(0, rel.Length - ".mat".Length);
                        if (!_matLookup.ContainsKey(relNoExt)) _matLookup[relNoExt] = r;
                    }
                }
            }
        }

        private static AssetBundle LoadBundleRequired(string path, string logTag)
        {
            var b = TryLoadBundle(path, logTag);
            if (b == null) throw new InvalidOperationException("Failed to load required bundle (" + logTag + "): " + path);
            return b;
        }

        private static AssetBundle TryLoadBundle(string path, string logTag)
        {
            if (!File.Exists(path)) return null;
            string fname = Path.GetFileName(path);
            foreach (var existing in AssetBundle.GetAllLoadedAssetBundles())
            {
                if (existing != null && string.Equals(existing.name, fname, StringComparison.OrdinalIgnoreCase))
                {
                    // Avoid colliding Co Long's "effects" with Ha Lac's "effects" if both share short names.
                    if (string.Equals(logTag, "hl_" + fname, StringComparison.OrdinalIgnoreCase))
                        return existing;
                }
            }
            var loaded = AssetBundle.LoadFromFile(path);
            if (loaded == null) Debug.LogWarning("HALAC_BUNDLE_LOAD_NULL " + logTag + " path=" + path);
            return loaded;
        }

        private AnimationClip LoadHaLacClip(string clipName)
        {
            if (string.IsNullOrWhiteSpace(clipName)) return null;
            string key = clipName.Trim();
            if (_animLookup.TryGetValue(key, out var r1))
                return r1.bundle.LoadAsset<AnimationClip>(r1.path);
            string stem = Path.GetFileNameWithoutExtension(key);
            if (!string.IsNullOrEmpty(stem) && _animLookup.TryGetValue(stem, out var r2))
                return r2.bundle.LoadAsset<AnimationClip>(r2.path);
            return null;
        }

        private GameObject LoadHaLacVfxPrefab(string containerPath, string prefabName)
        {
            if (!string.IsNullOrWhiteSpace(containerPath) && _fxLookup.TryGetValue(containerPath.Trim(), out var r0))
                return r0.bundle.LoadAsset<GameObject>(r0.path);
            if (!string.IsNullOrWhiteSpace(prefabName))
            {
                string norm = prefabName.Trim().Replace('\\', '/');
                if (_fxLookup.TryGetValue(norm, out var r1))
                    return r1.bundle.LoadAsset<GameObject>(r1.path);
                string stem = Path.GetFileNameWithoutExtension(norm);
                if (!string.IsNullOrEmpty(stem) && _fxLookup.TryGetValue(stem, out var r2))
                    return r2.bundle.LoadAsset<GameObject>(r2.path);
            }
            return null;
        }

        private Material LoadHaLacGhostMaterial(string materialPath)
        {
            if (string.IsNullOrWhiteSpace(materialPath)) return null;
            string norm = materialPath.Trim().Replace('\\', '/');
            if (_matLookup.TryGetValue(norm, out var r1))
                return r1.bundle.LoadAsset<Material>(r1.path);
            string stem = Path.GetFileNameWithoutExtension(norm);
            if (!string.IsNullOrEmpty(stem) && _matLookup.TryGetValue(stem, out var r2))
                return r2.bundle.LoadAsset<Material>(r2.path);
            return null;
        }

        private class ActiveVfx
        {
            public HaLacVfxEvent spec;
            public GameObject go;
            public Transform followTarget;
            public Vector3 emitStartWorld;
            public Vector3 emitEndWorld;
            public float emitDur;
            public PlayableDirector[] directors;
            public Animator[] freeAnimators;
            public Animation[] legacyAnims;
            public ParticleSystem[] particles;
            public Renderer[] renderers;
            public bool[] psStarted;
            public bool ended;
        }

        private class ActiveGhost
        {
            public GameObject go;
            public List<Mesh> meshes;
            public Material mat;
            public Color baseColor;
            public float spawnTime;
            public float lifeTime;
            public float fadeTime;
        }

        private void BeginSkill(HaLacSkillPick pick)
        {
            _curPick = pick;
            _curOutDir = Path.Combine(_framesRoot, SanitizeFilename(pick.skillId));
            Directory.CreateDirectory(_curOutDir);
            foreach (var old in Directory.GetFiles(_curOutDir, "f_*.png")) File.Delete(old);
            foreach (var old in Directory.GetFiles(_curOutDir, "f_*.jpg")) File.Delete(old);

            Debug.Log("HALAC_SKILL_START " + pick.skillId + " (clip=" + (pick.clipName ?? "") + ", dur=" + pick.duration.ToString("F2", Inv) + "s)");

            var prefab = _colongCharBundle.LoadAsset<GameObject>("assets/character/b/ba026/prefab/ba026.prefab");
            if (prefab == null) throw new InvalidOperationException("Missing ba026 prefab from Co Long character bundle");

            _hero = UnityEngine.Object.Instantiate(prefab);
            _hero.name = "Hero_ba026_HaLac";
            _hero.transform.position = Vector3.zero;
            _hero.transform.rotation = Quaternion.identity;
            _hero.transform.localScale = Vector3.one;
            DisablePhysics(_hero);
            FixCharacterHierarchy(_hero, isDummy: false);
            AttachHaLacWeapons(_hero.transform, pick);

            var heroTransforms = _hero.GetComponentsInChildren<Transform>(true);
            _heroCloth = new ClothChainSim(heroTransforms);
            _heroPelvis = FindNamedBone(heroTransforms, "Bip001 Pelvis");
            _heroSkinnedMeshes = _hero.GetComponentsInChildren<SkinnedMeshRenderer>(true);
            var heroAnim = _hero.GetComponentInChildren<Animator>(true);
            heroAnim.runtimeAnimatorController = null;
            heroAnim.cullingMode = AnimatorCullingMode.AlwaysAnimate;
            heroAnim.applyRootMotion = false;
            heroAnim.enabled = true;

            _dummy = UnityEngine.Object.Instantiate(prefab);
            _dummy.name = "TargetDummy";
            float dz = (pick.dummyZ > 0.1f) ? pick.dummyZ : 2.5f;
            _dummy.transform.position = new Vector3(0f, 0f, dz);
            _dummy.transform.rotation = Quaternion.Euler(0f, 180f, 0f);
            _dummy.transform.localScale = Vector3.one;
            DisablePhysics(_dummy);
            FixCharacterHierarchy(_dummy, isDummy: true);
            if (pick.hideDummy) _dummy.SetActive(false);
            var dummyAnim = _dummy.GetComponentInChildren<Animator>(true);
            dummyAnim.runtimeAnimatorController = null;
            dummyAnim.cullingMode = AnimatorCullingMode.AlwaysAnimate;
            dummyAnim.applyRootMotion = false;
            dummyAnim.enabled = true;

            AnimationClip mainClip = LoadHaLacClip(pick.clipName);
            if (mainClip == null)
            {
                // Standalone effects2 skills (e.g. effect_rong*, lucmach_*, thaicuc) use a clean palm cast clip.
                mainClip = LoadHaLacClip("skill_wp0a001") ?? _idleClip;
            }

            _heroDriver = new SimpleClipDriver(heroAnim, mainClip, _idleClip, "HLHero_" + pick.skillId);
            _dummyDriver = new SimpleClipDriver(dummyAnim, _idleClip, _idleClip, "HLDummy_" + pick.skillId);

            _vfxEvents.Clear();
            if (pick.vfxEvents != null)
            {
                foreach (var ev in pick.vfxEvents)
                {
                    if (ev != null && (!string.IsNullOrWhiteSpace(ev.prefabName) || !string.IsNullOrWhiteSpace(ev.containerPath)))
                        _vfxEvents.Add(ev);
                }
            }
            _vfxSpawned = new bool[_vfxEvents.Count];
            _activeFx.Clear();

            _ghostEvents.Clear();
            if (pick.ghostTrails != null)
            {
                foreach (var ge in pick.ghostTrails)
                {
                    if (ge != null && ge.duration > 0.01f) _ghostEvents.Add(ge);
                }
            }
            _ghostNextSpawnT = new float[_ghostEvents.Count];
            for (int i = 0; i < _ghostEvents.Count; i++) _ghostNextSpawnT[i] = _ghostEvents[i].time;
            _activeGhosts.Clear();

            _fxRoot = new GameObject("HaLacVfxRoot_" + pick.skillId);
            _ghostRoot = new GameObject("HaLacGhostRoot_" + pick.skillId);

            float clipDur = (mainClip != null) ? mainClip.length : 1.5f;
            float maxEventEnd = clipDur;
            foreach (var ev in _vfxEvents)
            {
                float tout = (ev.timeout > 0.05f) ? Mathf.Min(ev.timeout, 3.2f) : 1.2f;
                maxEventEnd = Mathf.Max(maxEventEnd, ev.time + Mathf.Min(tout, 1.8f));
            }
            float baseDur = (pick.duration > 0.25f) ? Mathf.Max(pick.duration, clipDur) : maxEventEnd;
            float totalDur = Mathf.Clamp(baseDur + 0.25f, 1.1f, 9.5f);
            _totalFrames = Mathf.Max(12, Mathf.CeilToInt(totalDur * _cfg.captureFps));

            ConfigureCameraForSkill(pick, totalDur);

            _hero.transform.position = Vector3.zero;
            _heroCloth.RestoreClothBonesToRest();
            _heroDriver.EvaluateAt(0f);
            _heroCloth.SyncParticlesToCurrentTargets();
            for (int s = 0; s < 20; s++)
            {
                _heroCloth.RestoreClothBonesToRest();
                _heroDriver.EvaluateAt(0f);
                _heroCloth.StepAndApply(1f / 120f, s / 20f);
            }
            _dummyDriver.EvaluateAt(0f);

            _frameIdx = 0;
            _pinkCount = 0;
            _spawnedCount = 0;
            _ghostSpawnedCount = 0;
            _maxParticles = 0;
        }

        private void StepSimulationFrame(int f)
        {
            float dt = 1f / _cfg.captureFps;
            float t = f * dt;

            _heroCloth.RestoreClothBonesToRest();
            _heroDriver.EvaluateAt(t);
            _heroCloth.StepAndApply(dt, (float)f / Mathf.Max(1, _totalFrames));

            // Play dummy hurt reaction on hit timestamps when available.
            EvaluateDummyReaction(t);

            // Spawn scheduled Ha Lac VFX events.
            for (int i = 0; i < _vfxEvents.Count; i++)
            {
                if (_vfxSpawned[i]) continue;
                var ev = _vfxEvents[i];
                if (t + 0.0001f < ev.time) continue;
                _vfxSpawned[i] = true;
                var inst = SpawnHaLacVfx(ev, ref _pinkCount);
                if (inst != null)
                {
                    _activeFx.Add(inst);
                    _spawnedCount++;
                }
            }

            // Step active VFX instances (including flying isEmitter projectiles).
            int frameParticles = 0;
            for (int ai = 0; ai < _activeFx.Count; ai++)
            {
                var inst = _activeFx[ai];
                if (inst.ended || inst.go == null) continue;

                float elapsed = t - inst.spec.time;
                float tLocal = Mathf.Max(0f, elapsed);
                float maxLife = (inst.spec.timeout > 0.05f) ? inst.spec.timeout + 0.25f : 3.5f;

                if (elapsed > maxLife)
                {
                    inst.go.SetActive(false);
                    inst.ended = true;
                    continue;
                }

                if (inst.spec.isEmitter)
                {
                    float u = Mathf.Clamp01(elapsed / Mathf.Max(0.12f, inst.emitDur));
                    Vector3 pos = Vector3.Lerp(inst.emitStartWorld, inst.emitEndWorld, u);
                    inst.go.transform.position = pos;
                    Vector3 dir = inst.emitEndWorld - inst.emitStartWorld;
                    if (inst.spec.isEmitReverse) dir = -dir;
                    if (dir.sqrMagnitude > 1e-5f)
                        inst.go.transform.rotation = Quaternion.LookRotation(dir.normalized, Vector3.up);
                }
                else if (!inst.spec.ignoreParent && inst.spec.ignoreParentRotation && inst.followTarget != null)
                {
                    Vector3 lpos = ToVec3(inst.spec.position, Vector3.zero);
                    Vector3 lrot = ToVec3(inst.spec.rotation, Vector3.zero);
                    inst.go.transform.position = inst.followTarget.position + lpos;
                    inst.go.transform.rotation = Quaternion.Euler(lrot);
                }

                bool hasDirector = inst.directors != null && inst.directors.Length > 0;
                if (hasDirector)
                {
                    for (int di = 0; di < inst.directors.Length; di++)
                    {
                        var d = inst.directors[di];
                        if (d == null || d.playableAsset == null) continue;
                        d.time = tLocal;
                        d.Evaluate();
                    }
                }

                if (inst.freeAnimators != null)
                {
                    for (int mi = 0; mi < inst.freeAnimators.Length; mi++)
                    {
                        var a = inst.freeAnimators[mi];
                        if (a == null || !a.gameObject.activeInHierarchy) continue;
                        a.Update(dt);
                    }
                }

                if (inst.legacyAnims != null)
                {
                    for (int li = 0; li < inst.legacyAnims.Length; li++)
                    {
                        var la = inst.legacyAnims[li];
                        if (la == null || !la.gameObject.activeInHierarchy) continue;
                        foreach (AnimationState st in la)
                        {
                            st.enabled = true;
                            st.weight = 1f;
                            st.time = tLocal;
                        }
                        la.Sample();
                    }
                }

                if (inst.particles != null)
                {
                    for (int pi = 0; pi < inst.particles.Length; pi++)
                    {
                        var ps = inst.particles[pi];
                        if (ps == null) continue;
                        if (!ps.gameObject.activeInHierarchy)
                        {
                            inst.psStarted[pi] = false;
                            continue;
                        }
                        if (hasDirector && ps.time > 0.0005f && !inst.psStarted[pi])
                        {
                            frameParticles += ps.particleCount;
                            continue;
                        }
                        bool isFirst = !inst.psStarted[pi];
                        float stepDt = isFirst ? Mathf.Max(0.004f, dt) : dt;
                        ps.Simulate(stepDt, false, isFirst, true);
                        inst.psStarted[pi] = true;
                        frameParticles += ps.particleCount;
                    }
                }
            }
            if (frameParticles > _maxParticles) _maxParticles = frameParticles;

            // Step Ha Lac GhostTrailEventNode afterimages.
            StepGhostTrails(t);
        }

        private void EvaluateDummyReaction(float t)
        {
            if (_curPick.hitTimes != null && _curPick.hitTimes.Length > 0 && _hurtClip != null)
            {
                float activeStart = -1f;
                for (int i = 0; i < _curPick.hitTimes.Length; i++)
                {
                    float ht = _curPick.hitTimes[i];
                    if (t >= ht && t <= ht + Mathf.Min(0.65f, _hurtClip.length))
                        activeStart = ht;
                }
                if (activeStart >= 0f)
                {
                    _dummyDriver.EvaluateClip(_hurtClip, t - activeStart);
                    return;
                }
            }
            _dummyDriver.EvaluateAt(t);
        }

        private void StepGhostTrails(float t)
        {
            for (int gi = 0; gi < _ghostEvents.Count; gi++)
            {
                var ge = _ghostEvents[gi];
                if (t >= ge.time - 0.0001f && t <= ge.time + ge.duration + 0.0001f && t >= _ghostNextSpawnT[gi] - 0.0001f)
                {
                    float interval = Mathf.Max(0.08f, ge.intervalTime);
                    _ghostNextSpawnT[gi] = t + interval;
                    SpawnGhostSnapshot(ge, t);
                }
            }

            for (int i = _activeGhosts.Count - 1; i >= 0; i--)
            {
                var ag = _activeGhosts[i];
                float age = t - ag.spawnTime;
                float totalLife = Mathf.Max(0.15f, ag.lifeTime + ag.fadeTime);
                if (age >= totalLife)
                {
                    DestroyGhost(ag);
                    _activeGhosts.RemoveAt(i);
                    continue;
                }
                float alphaMul = (age <= ag.lifeTime)
                    ? 1f
                    : Mathf.Clamp01(1f - (age - ag.lifeTime) / Mathf.Max(0.05f, ag.fadeTime));
                Color c = ag.baseColor;
                c.a *= alphaMul;
                if (ag.mat != null && ag.mat.HasProperty("_TintColor"))
                    ag.mat.SetColor("_TintColor", c);
            }
        }

        private void SpawnGhostSnapshot(HaLacGhostTrailEvent ge, float t)
        {
            if (_heroSkinnedMeshes == null || _heroSkinnedMeshes.Length == 0) return;

            var shAdd = Shader.Find("Legacy Shaders/Particles/Additive");
            var ghostMat = new Material(shAdd);
            ghostMat.SetTexture("_MainTex", Texture2D.whiteTexture);

            Color ghostCol = new Color(0.28f, 0.52f, 0.85f, 0.30f);
            var srcMat = LoadHaLacGhostMaterial(ge.materialPath);
            if (srcMat != null)
            {
                Color picked = PickRimOrTintColor(srcMat, ghostCol);
                ghostCol = CompressHdr(new Color(picked.r * 0.48f, picked.g * 0.48f, picked.b * 0.48f, 0.30f));
            }
            ghostMat.SetColor("_TintColor", ghostCol);

            var root = new GameObject("Ghost_" + _ghostSpawnedCount);
            root.transform.SetParent(_ghostRoot.transform, false);
            var bakedMeshes = new List<Mesh>();

            foreach (var smr in _heroSkinnedMeshes)
            {
                if (smr == null || !smr.enabled || !smr.gameObject.activeInHierarchy) continue;
                var mesh = new Mesh();
                smr.BakeMesh(mesh, true);
                bakedMeshes.Add(mesh);

                var part = new GameObject(smr.name + "_Ghost");
                part.transform.SetParent(root.transform, false);
                part.transform.position = smr.transform.position;
                part.transform.rotation = smr.transform.rotation;
                part.transform.localScale = Vector3.one;
                var mf = part.AddComponent<MeshFilter>();
                mf.sharedMesh = mesh;
                var mr = part.AddComponent<MeshRenderer>();
                mr.sharedMaterial = ghostMat;
            }

            _activeGhosts.Add(new ActiveGhost
            {
                go = root,
                meshes = bakedMeshes,
                mat = ghostMat,
                baseColor = ghostCol,
                spawnTime = t,
                lifeTime = Mathf.Max(0.08f, ge.lifeTime),
                fadeTime = Mathf.Max(0.10f, ge.fadeTime),
            });
            _ghostSpawnedCount++;
        }

        private static void DestroyGhost(ActiveGhost ag)
        {
            if (ag == null) return;
            if (ag.go != null) UnityEngine.Object.DestroyImmediate(ag.go);
            if (ag.meshes != null)
            {
                foreach (var m in ag.meshes) if (m != null) UnityEngine.Object.DestroyImmediate(m);
            }
            if (ag.mat != null) UnityEngine.Object.DestroyImmediate(ag.mat);
        }

        private void CaptureFrame(int f)
        {
            _cam.Render();
            RenderTexture.active = _rt;
            _readTex.ReadPixels(new Rect(0, 0, _cfg.frameW, _cfg.frameH), 0, 0);
            _readTex.Apply(false);
            RenderTexture.active = null;

            string ext = _cfg.useJpg ? ".jpg" : ".png";
            byte[] bytes = _cfg.useJpg
                ? _readTex.EncodeToJPG(_cfg.jpegQuality)
                : _readTex.EncodeToPNG();
            File.WriteAllBytes(Path.Combine(_curOutDir, "f_" + f.ToString("D3", Inv) + ext), bytes);
        }

        private void EndCurrentSkill()
        {
            if (_curPick != null)
            {
                Debug.Log("HALAC_SKILL_STATS " + _curPick.skillId
                    + " frames=" + _totalFrames
                    + " weapon=" + (_activeWeaponLabel ?? "none")
                    + " camDist=" + _camDistance.ToString("F2", Inv)
                    + " vfxSpawned=" + _spawnedCount + "/" + _vfxEvents.Count
                    + " ghosts=" + _ghostSpawnedCount
                    + " maxParticles=" + _maxParticles
                    + " pinkFallback=" + _pinkCount);
                Debug.Log("HALAC_SKILL_DONE " + _curPick.skillId);
                _skillsCompleted++;
            }
            foreach (var ag in _activeGhosts) DestroyGhost(ag);
            _activeGhosts.Clear();
            if (_heroDriver != null) { _heroDriver.Dispose(); _heroDriver = null; }
            if (_dummyDriver != null) { _dummyDriver.Dispose(); _dummyDriver = null; }
            if (_ghostRoot != null) { UnityEngine.Object.DestroyImmediate(_ghostRoot); _ghostRoot = null; }
            if (_fxRoot != null) { UnityEngine.Object.DestroyImmediate(_fxRoot); _fxRoot = null; }
            if (_hero != null) { UnityEngine.Object.DestroyImmediate(_hero); _hero = null; }
            if (_dummy != null) { UnityEngine.Object.DestroyImmediate(_dummy); _dummy = null; }
            _activeFx.Clear();
            _curPick = null;

            if (_skillsCompleted > 0 && (_skillsCompleted % 25) == 0)
            {
                Resources.UnloadUnusedAssets();
                GC.Collect();
            }
        }

        // ---------------------------------------------------------------------
        // Ha Lac Weapon Auto-Mounting (ac3a/ac3b/ac3c/wpt100* bundles)
        // ---------------------------------------------------------------------
        private void AttachHaLacWeapons(Transform heroRoot, HaLacSkillPick pick)
        {
            _activeWeaponLabel = "barehand";

            // 1. Per-skill explicit weapon override from manifest.
            if (!string.IsNullOrWhiteSpace(pick.weaponBundleR) || !string.IsNullOrWhiteSpace(pick.weaponBundleL))
            {
                if (!string.IsNullOrWhiteSpace(pick.weaponBundleR))
                    AttachHaLacWeaponBundle(heroRoot, pick.weaponBundleR, pick.weaponPrefabR, string.IsNullOrWhiteSpace(pick.weaponBoneR) ? "ha_Hand_R" : pick.weaponBoneR, "WeaponR");
                if (!string.IsNullOrWhiteSpace(pick.weaponBundleL))
                    AttachHaLacWeaponBundle(heroRoot, pick.weaponBundleL, pick.weaponPrefabL, string.IsNullOrWhiteSpace(pick.weaponBoneL) ? "ha_Hand_L" : pick.weaponBoneL, "WeaponL");
                _activeWeaponLabel = !string.IsNullOrWhiteSpace(pick.weaponBundleR) ? pick.weaponBundleR : pick.weaponBundleL;
                return;
            }

            if (!_cfg.autoWeapon) return;

            string id = (pick.skillId ?? "").ToLowerInvariant();
            string wf = (pick.weaponFamily ?? "").ToLowerInvariant();
            string desc = pick.description ?? "";

            bool isBladeDesc = desc.Contains("\u5200") || wf == "blade" || wf == "saber";
            bool isStaffDesc = desc.Contains("\u68CD") || desc.Contains("\u68D2") || wf == "staff";

            if (wf == "sword" || id.StartsWith("skill_wp1"))
            {
                string wb = isBladeDesc ? "ac3a0025" : "ac3a0022";
                if (AttachHaLacWeaponBundle(heroRoot, wb, null, "ha_Hand_R", "WeaponR"))
                    _activeWeaponLabel = wb;
            }
            else if (wf == "dual" || id.StartsWith("skill_wp2"))
            {
                bool isBladeSword = desc.Contains("\u5200\u528D") || desc.Contains("\u5200\u5251");
                string wbR = isBladeDesc && !isBladeSword ? "ac3a0025" : "ac3a0022";
                string wbL = (isBladeDesc || isBladeSword) ? "ac3a0025" : "ac3a0022";
                bool okR = AttachHaLacWeaponBundle(heroRoot, wbR, null, "ha_Hand_R", "WeaponR");
                bool okL = AttachHaLacWeaponBundle(heroRoot, wbL, null, "ha_Hand_L", "WeaponL");
                if (okR || okL) _activeWeaponLabel = wbR + "+" + wbL;
            }
            else if (wf == "spear" || wf == "staff" || id.StartsWith("skill_wp3"))
            {
                string wb = isStaffDesc ? "ac3c0030" : "ac3c0028";
                if (AttachHaLacWeaponBundle(heroRoot, wb, null, "ha_Hand_R", "WeaponR"))
                    _activeWeaponLabel = wb;
            }
            else if (wf == "bow" || id.StartsWith("skill_wp4"))
            {
                if (AttachHaLacWeaponBundle(heroRoot, "ac3b0031", null, "ha_Hand_L", "WeaponL"))
                    _activeWeaponLabel = "ac3b0031";
            }
        }

        private bool AttachHaLacWeaponBundle(Transform heroRoot, string bundleName, string prefabHint, string boneName, string tag)
        {
            if (string.IsNullOrWhiteSpace(bundleName)) return false;
            string bn = bundleName.Trim();
            if (!_weaponBundles.TryGetValue(bn, out var bundle) || bundle == null)
            {
                string bp = Path.Combine(_hlBundlesDir, bn);
                if (!File.Exists(bp))
                {
                    Debug.LogWarning("HALAC_WEAPON_BUNDLE_MISSING " + bn);
                    return false;
                }
                bundle = AssetBundle.LoadFromFile(bp);
                if (bundle == null) return false;
                _weaponBundles[bn] = bundle;
            }

            string targetPrefab = null;
            foreach (var n in bundle.GetAllAssetNames())
            {
                if (!n.EndsWith(".prefab", StringComparison.OrdinalIgnoreCase)) continue;
                if (string.IsNullOrWhiteSpace(prefabHint))
                {
                    targetPrefab = n;
                    break;
                }
                if (n.IndexOf(prefabHint.Trim(), StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    targetPrefab = n;
                    break;
                }
            }
            if (string.IsNullOrEmpty(targetPrefab)) return false;

            var wpPrefab = bundle.LoadAsset<GameObject>(targetPrefab);
            if (wpPrefab == null) return false;

            Transform sock = FindBoneByPathOrLeaf(heroRoot, boneName);
            if (sock == heroRoot) sock = FindBoneByPathOrLeaf(heroRoot, "Bip001 R Hand");
            var inst = UnityEngine.Object.Instantiate(wpPrefab);
            inst.name = "Attached_HL_" + tag;
            inst.transform.SetParent(sock, false);
            inst.transform.localPosition = Vector3.zero;
            inst.transform.localRotation = Quaternion.identity;
            inst.transform.localScale = Vector3.one;
            DisablePhysics(inst);
            FixHaLacWeaponHierarchy(inst, ref _pinkCount);
            return true;
        }

        private static void FixHaLacWeaponHierarchy(GameObject root, ref int pinkCount)
        {
            var shChar = Shader.Find("CoLongPreview/CharacterLit") ?? Shader.Find("Standard");
            foreach (var r in root.GetComponentsInChildren<Renderer>(true))
            {
                if (r is ParticleSystemRenderer || r is TrailRenderer || r is LineRenderer) continue;
                var mats = r.sharedMaterials;
                var outMats = new Material[mats.Length];
                for (int i = 0; i < mats.Length; i++)
                {
                    var src = mats[i];
                    var dst = new Material(shChar);
                    if (src != null)
                    {
                        var tex = PickTex(src, out var sc, out var of, "_MainTex", "_BaseMap", "_Albedo", "_Diffuse") ?? src.mainTexture;
                        if (tex != null)
                        {
                            dst.SetTexture("_MainTex", tex);
                            dst.SetTextureScale("_MainTex", sc);
                            dst.SetTextureOffset("_MainTex", of);
                        }
                        Color col = src.HasProperty("_Color") ? src.GetColor("_Color") : Color.white;
                        if (col.maxColorComponent < 0.05f) col = Color.white;
                        dst.SetColor("_Color", new Color(col.r, col.g, col.b, 1f));
                        if (dst.HasProperty("_Cutoff")) dst.SetFloat("_Cutoff", 0f);
                    }
                    outMats[i] = dst;
                }
                r.sharedMaterials = outMats;
            }
            bool hasFx = root.GetComponentInChildren<ParticleSystem>(true) != null
                || root.GetComponentInChildren<TrailRenderer>(true) != null
                || root.GetComponentInChildren<LineRenderer>(true) != null;
            if (hasFx) pinkCount += FixHaLacVfxHierarchy(root, skipOpaqueWeaponMeshes: true);
        }

        // ---------------------------------------------------------------------
        // Smart Pullback Camera (Kinematic + VFX Pre-Pass + Runtime Frustum Guard)
        // ---------------------------------------------------------------------
        private void ConfigureCameraForSkill(HaLacSkillPick pick, float totalDur)
        {
            _hasExplicitCam = pick.camPos != null && pick.camPos.Length >= 3 && pick.camTarget != null && pick.camTarget.Length >= 3;
            if (_hasExplicitCam)
            {
                Vector3 cp = new Vector3(pick.camPos[0], pick.camPos[1], pick.camPos[2]);
                Vector3 ct = new Vector3(pick.camTarget[0], pick.camTarget[1], pick.camTarget[2]);
                _camTarget = ct;
                Vector3 delta = cp - ct;
                _camDistance = Mathf.Max(2.5f, delta.magnitude);
                _camViewDir = delta.normalized;
                _camMinDistance = _camDistance;
                _camMaxDistance = 24.0f;
                _cam.fieldOfView = (pick.camFov > 10f) ? pick.camFov : 45f;
                ApplyCameraTransform();
                return;
            }

            Bounds skillBounds = new Bounds(new Vector3(0f, 1.0f, 1.0f), new Vector3(1.8f, 2.0f, 2.6f));
            if (_dummy != null && _dummy.activeSelf)
            {
                skillBounds.Encapsulate(_dummy.transform.position + new Vector3(-0.6f, 0.0f, -0.6f));
                skillBounds.Encapsulate(_dummy.transform.position + new Vector3(0.6f, 2.0f, 0.6f));
            }

            int preSamples = 12;
            for (int si = 0; si <= preSamples; si++)
            {
                float t = (totalDur * si) / preSamples;
                _heroDriver.EvaluateAt(t);
                Vector3 hp = (_heroPelvis != null) ? _heroPelvis.position : Vector3.up;
                skillBounds.Encapsulate(hp + new Vector3(-0.9f, -1.0f, -0.9f));
                skillBounds.Encapsulate(hp + new Vector3(0.9f, 1.4f, 0.9f));
            }

            for (int i = 0; i < _vfxEvents.Count; i++)
            {
                var ev = _vfxEvents[i];
                Vector3 basePos = ev.isOnTarget && _dummy != null ? _dummy.transform.position : Vector3.zero;
                Vector3 lp = ToVec3(ev.position, Vector3.zero);
                Vector3 worldPos = basePos + new Vector3(
                    Mathf.Clamp(lp.x, -3.2f, 3.2f),
                    Mathf.Clamp(lp.y, 0.0f, 3.8f),
                    Mathf.Clamp(lp.z, -1.5f, 6.2f));
                float estR = Mathf.Clamp(EstimatePrefabRadius(ev), 0.55f, 1.9f);
                skillBounds.Encapsulate(worldPos - Vector3.one * estR);
                skillBounds.Encapsulate(worldPos + Vector3.one * estR);
            }

            Vector3 bMin = skillBounds.min;
            Vector3 bMax = skillBounds.max;
            bMin.y = Mathf.Max(0f, bMin.y);
            bMax.y = Mathf.Clamp(bMax.y, 2.2f, 5.4f);
            skillBounds.SetMinMax(bMin, bMax);

            _cam.fieldOfView = 46f;
            _camTarget = new Vector3(
                Mathf.Clamp(skillBounds.center.x, -1.5f, 1.5f),
                Mathf.Clamp(skillBounds.center.y, 1.05f, 2.3f),
                Mathf.Clamp(skillBounds.center.z, 0.6f, 3.4f));
            _camViewDir = new Vector3(0.76f, 0.48f, 0.44f).normalized;

            float vFovRad = _cam.fieldOfView * Mathf.Deg2Rad;
            float aspect = (float)_cfg.frameW / Mathf.Max(1, _cfg.frameH);
            float hFovRad = 2f * Mathf.Atan(Mathf.Tan(vFovRad * 0.5f) * aspect);
            float minHalfFov = Mathf.Min(vFovRad, hFovRad) * 0.5f;

            float radius = Mathf.Clamp(skillBounds.extents.magnitude, 2.2f, 4.5f);
            float neededDist = (radius / Mathf.Max(0.22f, Mathf.Sin(minHalfFov))) * 0.92f;

            _camMinDistance = 7.6f;
            _camMaxDistance = 13.0f;
            _camDistance = Mathf.Clamp(neededDist, _camMinDistance, _camMaxDistance);
            ApplyCameraTransform();
        }

        private float EstimatePrefabRadius(HaLacVfxEvent ev)
        {
            string key = !string.IsNullOrEmpty(ev.containerPath) ? ev.containerPath : (ev.prefabName ?? "");
            if (string.IsNullOrEmpty(key)) return 1.3f;
            if (_prefabRadiusCache.TryGetValue(key, out float cached)) return cached;

            float radius = 1.35f;
            var prefab = LoadHaLacVfxPrefab(ev.containerPath, ev.prefabName);
            if (prefab != null)
            {
                foreach (var ps in prefab.GetComponentsInChildren<ParticleSystem>(true))
                {
                    if (ps == null) continue;
                    var sh = ps.shape;
                    if (sh.enabled) radius = Mathf.Max(radius, Mathf.Min(4.5f, sh.radius + sh.scale.magnitude * 0.5f));
                    float sz = ps.main.startSizeMultiplier;
                    if (sz > 0.1f && sz < 10f) radius = Mathf.Max(radius, sz * 0.55f);
                }
                foreach (var mf in prefab.GetComponentsInChildren<MeshFilter>(true))
                {
                    if (mf == null || mf.sharedMesh == null) continue;
                    float mr = mf.sharedMesh.bounds.extents.magnitude;
                    if (mr > 0.1f && mr < 8f) radius = Mathf.Max(radius, mr);
                }
            }
            radius = Mathf.Clamp(radius, 0.8f, 4.8f);
            _prefabRadiusCache[key] = radius;
            return radius;
        }

        private void EnsureLiveContentInFrustum()
        {
            if (_cam == null || _hero == null) return;

            Bounds live = new Bounds(_hero.transform.position + Vector3.up * 1.0f, new Vector3(1.2f, 2.0f, 1.2f));
            if (_heroPelvis != null)
            {
                live.Encapsulate(_heroPelvis.position + new Vector3(-0.75f, -0.95f, -0.75f));
                live.Encapsulate(_heroPelvis.position + new Vector3(0.75f, 1.25f, 0.75f));
            }
            if (_dummy != null && _dummy.activeSelf)
            {
                live.Encapsulate(_dummy.transform.position + new Vector3(-0.55f, 0.0f, -0.55f));
                live.Encapsulate(_dummy.transform.position + new Vector3(0.55f, 1.9f, 0.55f));
            }

            for (int i = 0; i < _activeFx.Count; i++)
            {
                var inst = _activeFx[i];
                if (inst == null || inst.ended || inst.go == null || !inst.go.activeInHierarchy || inst.renderers == null) continue;
                for (int ri = 0; ri < inst.renderers.Length; ri++)
                {
                    var r = inst.renderers[ri];
                    if (r == null || !r.enabled || !r.gameObject.activeInHierarchy) continue;
                    Bounds rb = r.bounds;
                    if (rb.size.sqrMagnitude < 0.001f || rb.extents.magnitude > 4.5f) continue;
                    if (Vector3.Distance(rb.center, _camTarget) > 7.0f) continue;
                    live.Encapsulate(rb);
                }
            }

            float worstMargin = 0f;
            Vector3 c = live.center;
            Vector3 e = live.extents;
            for (int ix = -1; ix <= 1; ix += 2)
            {
                for (int iy = -1; iy <= 1; iy += 2)
                {
                    for (int iz = -1; iz <= 1; iz += 2)
                    {
                        Vector3 pt = new Vector3(c.x + ix * e.x, Mathf.Max(0f, c.y + iy * e.y), c.z + iz * e.z);
                        Vector3 vp = _cam.WorldToViewportPoint(pt);
                        if (vp.z <= 0.25f)
                        {
                            worstMargin = Mathf.Max(worstMargin, 0.35f);
                        }
                        else
                        {
                            if (vp.x < 0.05f) worstMargin = Mathf.Max(worstMargin, 0.05f - vp.x);
                            if (vp.x > 0.95f) worstMargin = Mathf.Max(worstMargin, vp.x - 0.95f);
                            if (vp.y < 0.05f) worstMargin = Mathf.Max(worstMargin, 0.05f - vp.y);
                            if (vp.y > 0.95f) worstMargin = Mathf.Max(worstMargin, vp.y - 0.95f);
                        }
                    }
                }
            }

            if (worstMargin > 0.005f && _camDistance < _camMaxDistance)
            {
                float step = Mathf.Clamp(_camDistance * (0.20f + worstMargin * 1.4f), 0.35f, 3.2f);
                _camDistance = Mathf.Min(_camMaxDistance, _camDistance + step);
                _camTarget = Vector3.Lerp(_camTarget, new Vector3(
                    Mathf.Clamp(live.center.x, -2.5f, 2.5f),
                    Mathf.Clamp(live.center.y, 1.0f, 3.8f),
                    Mathf.Clamp(live.center.z, 0.3f, 5.5f)), 0.25f);
                ApplyCameraTransform();
            }
        }

        private void ApplyCameraTransform()
        {
            _cam.transform.position = _camTarget + _camViewDir * _camDistance;
            _cam.transform.LookAt(_camTarget);
        }

        private ActiveVfx SpawnHaLacVfx(HaLacVfxEvent ev, ref int pinkCount)
        {
            var prefab = LoadHaLacVfxPrefab(ev.containerPath, ev.prefabName);
            if (prefab == null)
            {
                Debug.LogWarning("HALAC_VFX_MISSING " + ev.prefabName + " (" + ev.containerPath + ")");
                return null;
            }

            Transform actorRoot = (ev.isOnTarget && _dummy != null) ? _dummy.transform : _hero.transform;
            Transform parentSocket = actorRoot;
            if (!string.IsNullOrEmpty(ev.relativePath))
            {
                var found = FindBoneByPathOrLeaf(actorRoot, ev.relativePath);
                if (found != null) parentSocket = found;
            }

            var go = UnityEngine.Object.Instantiate(prefab);
            go.name = "HLFX_" + Path.GetFileNameWithoutExtension(ev.prefabName ?? "vfx");

            Vector3 lpos = ToVec3(ev.position, Vector3.zero);
            Vector3 leuler = ToVec3(ev.rotation, Vector3.zero);
            Quaternion lrot = Quaternion.Euler(leuler);
            Vector3 lscl = ToVec3(ev.scale, Vector3.one);
            if (lscl.sqrMagnitude < 1e-5f) lscl = Vector3.one;

            Vector3 emitStart = Vector3.zero;
            Vector3 emitEnd = Vector3.zero;
            float emitDur = Mathf.Max(0.18f, ev.timeout > 0.05f ? ev.timeout : 0.45f);

            Vector3 nativeScale = go.transform.localScale;
            Vector3 finalScale = Vector3.Scale(nativeScale, lscl);

            if (ev.isEmitter)
            {
                // Projectile flies from caster socket to target socket.
                Transform srcSock = !string.IsNullOrEmpty(ev.relativePath)
                    ? FindBoneByPathOrLeaf(_hero.transform, ev.relativePath)
                    : _hero.transform;
                Transform dstSock = (_dummy != null && !string.IsNullOrEmpty(ev.attachPointPath))
                    ? FindBoneByPathOrLeaf(_dummy.transform, ev.attachPointPath)
                    : (_dummy != null ? _dummy.transform : _hero.transform);

                emitStart = srcSock.position + lpos;
                if (srcSock == _hero.transform && lpos.y < 0.2f) emitStart += Vector3.up * 1.15f;
                emitEnd = dstSock.position;
                if (dstSock == _dummy.transform) emitEnd += Vector3.up * 1.15f;

                go.transform.SetParent(_fxRoot.transform, false);
                go.transform.position = emitStart;
                Vector3 d = emitEnd - emitStart;
                if (ev.isEmitReverse) d = -d;
                go.transform.rotation = (d.sqrMagnitude > 1e-5f) ? Quaternion.LookRotation(d.normalized, Vector3.up) : lrot;
                go.transform.localScale = finalScale;
            }
            else if (ev.ignoreParent)
            {
                go.transform.SetParent(_fxRoot.transform, false);
                go.transform.position = ev.ignoreParentRotation
                    ? (parentSocket.position + lpos)
                    : parentSocket.TransformPoint(lpos);
                go.transform.rotation = ev.ignoreParentRotation ? lrot : (parentSocket.rotation * lrot);
                go.transform.localScale = finalScale;
            }
            else if (ev.ignoreParentRotation)
            {
                go.transform.SetParent(_fxRoot.transform, false);
                go.transform.position = parentSocket.position + lpos;
                go.transform.rotation = lrot;
                go.transform.localScale = finalScale;
            }
            else
            {
                go.transform.SetParent(parentSocket, false);
                go.transform.localPosition = lpos;
                go.transform.localRotation = lrot;
                go.transform.localScale = finalScale;
            }

            foreach (var smr in go.GetComponentsInChildren<SkinnedMeshRenderer>(true))
            {
                if (smr != null) smr.updateWhenOffscreen = true;
            }

            DisablePhysics(go);
            pinkCount += FixHaLacVfxHierarchy(go, skipOpaqueWeaponMeshes: false);

            var directors = go.GetComponentsInChildren<PlayableDirector>(true);
            var directorControlled = new HashSet<Transform>();
            foreach (var d in directors)
            {
                if (d == null) continue;
                d.playOnAwake = false;
                d.timeUpdateMode = DirectorUpdateMode.Manual;
                if (d.playableAsset != null)
                {
                    d.Play();
                    d.time = 0.0;
                    d.Evaluate();
                }
                foreach (var t in d.GetComponentsInChildren<Transform>(true)) directorControlled.Add(t);
            }

            var freeAnims = new List<Animator>();
            foreach (var a in go.GetComponentsInChildren<Animator>(true))
            {
                if (a == null || directorControlled.Contains(a.transform)) continue;
                a.cullingMode = AnimatorCullingMode.AlwaysAnimate;
                a.speed = 1f;
                a.Rebind();
                a.Update(0f);
                a.enabled = false;
                freeAnims.Add(a);
            }

            var legacyAnims = go.GetComponentsInChildren<Animation>(true);
            foreach (var la in legacyAnims)
            {
                if (la == null) continue;
                la.playAutomatically = false;
                la.Stop();
            }

            var particles = go.GetComponentsInChildren<ParticleSystem>(true);
            foreach (var ps in particles)
            {
                if (ps == null) continue;
                var main = ps.main;
                main.playOnAwake = false;
                ps.Stop(false, ParticleSystemStopBehavior.StopEmittingAndClear);
                ps.Pause(false);
            }

            var renderers = go.GetComponentsInChildren<Renderer>(true);

            return new ActiveVfx
            {
                spec = ev,
                go = go,
                followTarget = parentSocket,
                emitStartWorld = emitStart,
                emitEndWorld = emitEnd,
                emitDur = emitDur,
                directors = directors,
                freeAnimators = freeAnims.ToArray(),
                legacyAnims = legacyAnims,
                particles = particles,
                renderers = renderers,
                psStarted = new bool[particles.Length],
                ended = false,
            };
        }
    }

    // -------------------------------------------------------------------------
    // Simple PlayableGraph Animation Driver
    // -------------------------------------------------------------------------
    private class SimpleClipDriver
    {
        private readonly Animator _anim;
        private readonly AnimationClip _mainClip;
        private readonly AnimationClip _fallback;
        private readonly string _tag;
        private PlayableGraph _graph;
        private AnimationClipPlayable _playable;
        private AnimationClip _currentClip;

        public SimpleClipDriver(Animator anim, AnimationClip mainClip, AnimationClip fallback, string tag)
        {
            _anim = anim;
            _mainClip = mainClip;
            _fallback = fallback;
            _tag = tag;
        }

        public void EvaluateAt(float t)
        {
            var clip = _mainClip ?? _fallback;
            if (clip == null) return;
            float sampleT = clip.isLooping && clip.length > 0.01f
                ? Mathf.Repeat(t, clip.length)
                : Mathf.Clamp(t, 0f, clip.length);
            EvaluateClip(clip, sampleT);
        }

        public void EvaluateClip(AnimationClip clip, float sampleT)
        {
            if (clip == null) return;
            sampleT = Mathf.Clamp(sampleT, 0f, Mathf.Max(0.001f, clip.length));
            if (_currentClip != clip || !_graph.IsValid())
            {
                if (_graph.IsValid()) _graph.Destroy();
                _graph = PlayableGraph.Create(_tag + "_" + clip.name);
                _graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
                _playable = AnimationClipPlayable.Create(_graph, clip);
                _playable.SetApplyFootIK(false);
                _playable.SetApplyPlayableIK(false);
                var outp = AnimationPlayableOutput.Create(_graph, "Out", _anim);
                outp.SetSourcePlayable(_playable);
                _graph.Play();
                _currentClip = clip;
            }
            _playable.SetTime(sampleT);
            _graph.Evaluate(0f);
        }

        public void Dispose()
        {
            if (_graph.IsValid()) _graph.Destroy();
        }
    }

    // -------------------------------------------------------------------------
    // Character Material Fixer (ba026 Hero & Dark Silhouette Training Dummy)
    // -------------------------------------------------------------------------
    private static void FixCharacterHierarchy(GameObject root, bool isDummy)
    {
        var shChar = Shader.Find("CoLongPreview/CharacterLit") ?? Shader.Find("Standard");
        foreach (var r in root.GetComponentsInChildren<Renderer>(true))
        {
            var mats = r.sharedMaterials;
            var outMats = new Material[mats.Length];
            for (int i = 0; i < mats.Length; i++)
            {
                var src = mats[i];
                var dst = new Material(shChar);
                if (isDummy)
                {
                    dst.SetTexture("_MainTex", Texture2D.whiteTexture);
                    dst.SetColor("_Color", new Color(0.20f, 0.24f, 0.30f, 1f));
                    if (dst.HasProperty("_RimColor")) dst.SetColor("_RimColor", new Color(0.45f, 0.56f, 0.72f, 1f));
                    if (dst.HasProperty("_RimStrength")) dst.SetFloat("_RimStrength", 0.38f);
                    if (dst.HasProperty("_Cutoff")) dst.SetFloat("_Cutoff", 0f);
                }
                else if (src != null)
                {
                    var tex = PickTex(src, out var sc, out var of, "_MainTex", "_BaseMap", "_Albedo", "_Diffuse") ?? src.mainTexture;
                    if (tex != null)
                    {
                        dst.SetTexture("_MainTex", tex);
                        dst.SetTextureScale("_MainTex", sc);
                        dst.SetTextureOffset("_MainTex", of);
                    }
                    dst.SetColor("_Color", Color.white);
                    string mn = (src.name + "_" + r.name).ToLowerInvariant();
                    bool needsCutout = mn.Contains("hair") || mn.Contains("lash") || mn.Contains("brow") || mn.Contains("alpha") || mn.Contains("transparent");
                    if (dst.HasProperty("_Cutoff")) dst.SetFloat("_Cutoff", needsCutout ? 0.35f : 0f);
                }
                outMats[i] = dst;
            }
            r.sharedMaterials = outMats;
        }
    }

    // -------------------------------------------------------------------------
    // Comprehensive 50-Shader Ha Lac VFX Shader Remapper (ZERO Magenta!)
    // Covers: KriptoFX/RFX1|RFX4|ME, edge_rim_ver5, Shader Forge/daoguang_rongjie,
    // AboutVFX/GhostTrail, MysticArsenal/*, MagicalFX/Rim, KY/*, Xffect/*,
    // Sonic Ether/*, Dissolve/*, Aubergine/*, Effects/*, Legacy Shaders/*, Sprites/*
    // -------------------------------------------------------------------------
    private static Color CompressHdr(Color c, float softKnee = 1.25f, float maxOut = 1.80f)
    {
        float peak = Mathf.Max(c.r, Mathf.Max(c.g, c.b));
        if (peak > softKnee)
        {
            float target = softKnee + (maxOut - softKnee) * (1f - 1f / (1f + (peak - softKnee) * 0.25f));
            float k = target / peak;
            c = new Color(c.r * k, c.g * k, c.b * k, Mathf.Clamp01(c.a));
        }
        else
        {
            c.a = Mathf.Clamp01(c.a);
        }
        return c;
    }

    private static Texture PickTex(Material m, out Vector2 scale, out Vector2 offset, params string[] props)
    {
        foreach (var p in props)
        {
            if (m.HasProperty(p))
            {
                var t = m.GetTexture(p);
                if (t != null)
                {
                    scale = m.GetTextureScale(p);
                    offset = m.GetTextureOffset(p);
                    return t;
                }
            }
        }
        scale = Vector2.one;
        offset = Vector2.zero;
        return null;
    }

    private static Color PickRimOrTintColor(Material m, Color fallback)
    {
        if (m == null) return fallback;
        if (m.HasProperty("_RimColor"))
        {
            Color rc = m.GetColor("_RimColor");
            if (rc.maxColorComponent > 0.03f) return rc;
        }
        if (m.HasProperty("_Color"))
        {
            Color c = m.GetColor("_Color");
            if (c.maxColorComponent > 0.03f) return c;
        }
        if (m.HasProperty("_TintColor"))
        {
            Color tc = m.GetColor("_TintColor");
            if (tc.maxColorComponent > 0.03f) return tc;
        }
        return fallback;
    }

    private static bool IsBrokenShader(Shader s)
    {
        return s == null || !s.isSupported
            || s.name.IndexOf("Error", StringComparison.OrdinalIgnoreCase) >= 0
            || s.name.IndexOf("InternalError", StringComparison.OrdinalIgnoreCase) >= 0;
    }

    private static Material RemapSingleHaLacMaterial(
        Material src,
        bool isParticleOrTrail,
        Shader shAdd,
        Shader shAlpha,
        Shader shMul,
        Shader shStd,
        Shader shChar,
        out bool hideMat,
        ref int pinkFallback)
    {
        hideMat = false;
        if (src == null) return null;
        string sname = src.shader != null ? src.shader.name : "";
        string sl = sname.ToLowerInvariant();

        // 1. Hide pure screen-space GrabPass / refraction / displacement shaders (no visible color texture).
        bool isPureDistort =
            sl == "kriptofx/rfx4/distortionparticles" ||
            sl.StartsWith("xffect/displacement", StringComparison.Ordinal) ||
            sl == "mysticarsenal/refraction" ||
            sl == "ky/distortion" ||
            sl.Contains("decal/depthmask");
        if (isPureDistort) { hideMat = true; return src; }

        if ((sl == "kriptofx/rfx4/distortionparticlesadditive" || sl.StartsWith("effects/distortion/", StringComparison.Ordinal)) &&
            (!src.HasProperty("_MainTex") || src.GetTexture("_MainTex") == null))
        {
            hideMat = true;
            return src;
        }

        var dst = new Material(src);

        // 2. Sprites/Default (e.g. thaicuc ink-and-water Taiji): keep dark ink _Color untouched.
        if (sname == "Sprites/Default")
        {
            var liveSprite = Shader.Find("Sprites/Default");
            if (!IsBrokenShader(liveSprite))
            {
                dst.shader = liveSprite;
                return dst;
            }
            dst.shader = shAlpha;
            var stex = PickTex(src, out var ssc, out var sof, "_MainTex");
            if (stex != null) { dst.SetTexture("_MainTex", stex); dst.SetTextureScale("_MainTex", ssc); dst.SetTextureOffset("_MainTex", sof); }
            Color sc = src.HasProperty("_Color") ? src.GetColor("_Color") : Color.white;
            dst.SetColor("_TintColor", new Color(sc.r * 0.5f, sc.g * 0.5f, sc.b * 0.5f, Mathf.Clamp01(sc.a)));
            return dst;
        }

        // 3. Built-in Legacy / Standard / Particles shaders: re-bind cleanly to live Unity 6.3 shaders.
        bool isBuiltin =
            sname.StartsWith("Legacy Shaders/", StringComparison.Ordinal) ||
            sname == "Standard" ||
            sname.StartsWith("Particles/Standard", StringComparison.Ordinal) ||
            sname == "Unlit/Transparent";
        if (isBuiltin)
        {
            var live = Shader.Find(sname);
            if (!IsBrokenShader(live))
            {
                dst.shader = live;
            }
            else if (sl.Contains("multiply"))
            {
                dst.shader = shMul;
            }
            else if (sl.Contains("alpha"))
            {
                dst.shader = shAlpha;
            }
            else if (sl.Contains("specular") || sl.Contains("diffuse") || sl.Contains("bumped"))
            {
                dst.shader = shStd;
            }
            else
            {
                dst.shader = shAdd;
            }
            if (dst.HasProperty("_TintColor")) dst.SetColor("_TintColor", CompressHdr(dst.GetColor("_TintColor")));
            if (dst.HasProperty("_Color")) dst.SetColor("_Color", CompressHdr(dst.GetColor("_Color")));
            if (IsBrokenShader(dst.shader)) { dst.shader = shAdd; pinkFallback++; }
            return dst;
        }

        // 4. Ha Lac edge_rim_ver5 (read _RimColor first; never use its stale purple _TintColor!).
        if (sl.Contains("edge_rim"))
        {
            Color rim = src.HasProperty("_RimColor") ? src.GetColor("_RimColor")
                : (src.HasProperty("_Color") ? src.GetColor("_Color") : new Color(0.95f, 0.75f, 0.35f, 1f));
            bool translucent = isParticleOrTrail || src.renderQueue >= 2900 || src.name.ToLowerInvariant().Contains("ghost");
            if (translucent)
            {
                dst.shader = shAdd;
                dst.SetTexture("_MainTex", Texture2D.whiteTexture);
                dst.SetColor("_TintColor", CompressHdr(new Color(rim.r * 0.52f, rim.g * 0.52f, rim.b * 0.52f, 0.36f)));
            }
            else
            {
                dst.shader = shChar;
                dst.SetTexture("_MainTex", Texture2D.whiteTexture);
                Color baseCol = src.HasProperty("_Color") ? src.GetColor("_Color") : Color.white;
                dst.SetColor("_Color", new Color(baseCol.r * rim.r * 0.72f + 0.12f, baseCol.g * rim.g * 0.72f + 0.12f, baseCol.b * rim.b * 0.72f + 0.12f, 1f));
                if (dst.HasProperty("_RimColor")) dst.SetColor("_RimColor", CompressHdr(rim * 1.25f));
                if (dst.HasProperty("_RimStrength")) dst.SetFloat("_RimStrength", 0.75f);
                if (dst.HasProperty("_Cutoff")) dst.SetFloat("_Cutoff", 0f);
            }
            return dst;
        }

        // 5. AboutVFX/GhostTrail and MysticArsenal/MysticRimLighting
        if (sl.Contains("ghosttrail") || sl.Contains("mysticrimlighting"))
        {
            dst.shader = shAdd;
            Color rim = PickRimOrTintColor(src, new Color(0.55f, 0.78f, 1.0f, 1.0f));
            dst.SetTexture("_MainTex", Texture2D.whiteTexture);
            dst.SetColor("_TintColor", CompressHdr(new Color(rim.r * 0.48f, rim.g * 0.48f, rim.b * 0.48f, 0.34f)));
            return dst;
        }

        // 6. Shader Forge/daoguang_rongjie (authentic Wuxia sword/blade slash dissolve: _Diffuse + _3_color).
        if (sl.Contains("daoguang_rongjie"))
        {
            dst.shader = shAdd;
            var dtex = PickTex(src, out var dsc, out var dof, "_Diffuse", "_MainTex", "_Noise");
            if (dtex != null)
            {
                dst.SetTexture("_MainTex", dtex);
                dst.SetTextureScale("_MainTex", dsc);
                dst.SetTextureOffset("_MainTex", dof);
            }
            Color c3 = src.HasProperty("_3_color") ? src.GetColor("_3_color") : Color.white;
            Color dc = src.HasProperty("_DiffuseColor") ? src.GetColor("_DiffuseColor") : Color.white;
            Color comb = new Color(c3.r * dc.r * 0.65f, c3.g * dc.g * 0.65f, c3.b * dc.b * 0.65f, Mathf.Clamp01(c3.a * dc.a));
            dst.SetColor("_TintColor", CompressHdr(comb));
            return dst;
        }

        // 7. Lit 3D VFX Props (MagicalFX/Rim, CutoutBorder, Baloon dragon meshes, SpeedTree, Npc_TwoSide, Dissolve props).
        bool isLitProp =
            sl == "magicalfx/rim" ||
            sl.Contains("kriptofx/rfx4/cutoutborder") ||
            sl.Contains("aubergine/object/basefx/baloon") ||
            sl.Contains("nature/speedtree") ||
            sl.Contains("npc/npc_twoside") ||
            (sl.Contains("dissolve") && !isParticleOrTrail);
        if (isLitProp)
        {
            if (sl.Contains("baloon"))
            {
                // Golden 3D dragon / sculpted energy body in effects2.
                dst.shader = shChar;
                Color bc = src.HasProperty("_Color") ? src.GetColor("_Color") : new Color(0.97f, 0.90f, 0.55f, 1f);
                dst.SetTexture("_MainTex", Texture2D.whiteTexture);
                dst.SetColor("_Color", new Color(bc.r, bc.g, bc.b, 1f));
                if (dst.HasProperty("_RimColor")) dst.SetColor("_RimColor", CompressHdr(bc * 1.35f));
                if (dst.HasProperty("_RimStrength")) dst.SetFloat("_RimStrength", 0.65f);
                if (dst.HasProperty("_Cutoff")) dst.SetFloat("_Cutoff", 0f);
                return dst;
            }

            dst.shader = shStd;
            var mainTex = PickTex(src, out var sc, out var of, "_MainTex", "_BaseMap", "_Diffuse", "_Albedo");
            var bumpTex = PickTex(src, out _, out _, "_BumpMap", "_Normal");
            if (mainTex != null) { dst.SetTexture("_MainTex", mainTex); dst.SetTextureScale("_MainTex", sc); dst.SetTextureOffset("_MainTex", of); }
            if (bumpTex != null) { dst.SetTexture("_BumpMap", bumpTex); dst.EnableKeyword("_NORMALMAP"); }
            Color col = src.HasProperty("_Color") ? src.GetColor("_Color") : Color.white;
            dst.SetColor("_Color", col);

            Color emCol = Color.black;
            if (src.HasProperty("_BorderColor")) emCol = src.GetColor("_BorderColor") * 0.55f;
            else if (src.HasProperty("_RimColor")) emCol = src.GetColor("_RimColor") * 0.55f;
            else if (src.HasProperty("_EmissionColor")) emCol = src.GetColor("_EmissionColor") * 0.65f;
            if (emCol.maxColorComponent > 0.04f)
            {
                dst.EnableKeyword("_EMISSION");
                dst.SetColor("_EmissionColor", CompressHdr(emCol));
            }
            if (sl.Contains("speedtree") || (src.HasProperty("_Mode") && Mathf.Approximately(src.GetFloat("_Mode"), 1f)))
            {
                dst.SetFloat("_Mode", 1f);
                dst.EnableKeyword("_ALPHATEST_ON");
                dst.SetFloat("_Cutoff", src.HasProperty("_Cutoff") ? Mathf.Clamp(src.GetFloat("_Cutoff"), 0.2f, 0.65f) : 0.4f);
                dst.renderQueue = 2450;
            }
            return dst;
        }

        // 8. Water splash / water particles without albedo map -> soft translucent cyan spray.
        if (sl.Contains("watersplash") || sl.Contains("waterparticles"))
        {
            dst.shader = shAlpha;
            var wtex = PickTex(src, out var wsc, out var wof, "_MainTex", "_BumpMap");
            if (wtex != null && src.HasProperty("_MainTex") && src.GetTexture("_MainTex") != null)
            {
                dst.SetTexture("_MainTex", wtex);
                dst.SetTextureScale("_MainTex", wsc);
                dst.SetTextureOffset("_MainTex", wof);
            }
            else
            {
                dst.SetTexture("_MainTex", Texture2D.whiteTexture);
            }
            Color wc = src.HasProperty("_Color") ? src.GetColor("_Color") : new Color(0.65f, 0.85f, 1.0f, 0.45f);
            dst.SetColor("_TintColor", CompressHdr(new Color(wc.r * 0.48f, wc.g * 0.52f, wc.b * 0.58f, Mathf.Clamp(wc.a * 0.55f, 0.22f, 0.65f))));
            return dst;
        }

        // 9. All Remaining Ha Lac Particle / Decal / Lightning / Glow / KY / KriptoFX / MysticArsenal / Sonic Ether Shaders.
        var tex = PickTex(src, out var tsc, out var tof,
            "_MainTex", "_baseTex", "_Diffuse", "_MainTexture", "_BaseMap", "_Mask", "_maskTex", "_CutOut", "_Noise", "_noiseTex");

        bool hasDstMode = src.HasProperty("DstMode");
        float dstModeVal = hasDstMode ? src.GetFloat("DstMode") : -1f;
        bool hasDstBlend = src.HasProperty("_DstBlend");
        float dstBlendVal = hasDstBlend ? src.GetFloat("_DstBlend") : -1f;

        bool isExplicitAlpha =
            sl.StartsWith("ky/ab", StringComparison.Ordinal) ||
            sl.Contains("decal/blended") ||
            sl.Contains("decal/distortmask") ||
            sl.Contains("particlescutout") ||
            (hasDstMode && Mathf.Approximately(dstModeVal, 10f));

        bool useAdd = !isExplicitAlpha && (
            src.IsKeywordEnabled("BlendAdd") ||
            (hasDstMode && Mathf.Approximately(dstModeVal, 1f)) ||
            (hasDstBlend && Mathf.Approximately(dstBlendVal, 1f)) ||
            sl.StartsWith("ky/add", StringComparison.Ordinal) ||
            sl.Contains("additive") ||
            sl.Contains("lightning") ||
            sl.Contains("glowcutout") ||
            sl.Contains("glowadditive") ||
            sl.Contains("mystichsv") ||
            sl.Contains("worldmaskice") ||
            sl.Contains("decal/ice") ||
            sl.Contains("sonic ether"));

        bool useMul =
            src.IsKeywordEnabled("BlendMul") ||
            (src.HasProperty("SrcMode") && Mathf.Approximately(src.GetFloat("SrcMode"), 2f));

        dst.shader = useMul ? shMul : (useAdd ? shAdd : shAlpha);
        if (tex != null)
        {
            dst.SetTexture("_MainTex", tex);
            dst.SetTextureScale("_MainTex", tsc);
            dst.SetTextureOffset("_MainTex", tof);
        }

        // Color extraction tuned specifically for KY lowercase _color, KriptoFX _TintColor/_BorderColor, and MysticHSV.
        Color tint;
        if (sl.StartsWith("ky/", StringComparison.Ordinal) && src.HasProperty("_color"))
        {
            Color kc = src.GetColor("_color");
            tint = new Color(kc.r * 0.55f, kc.g * 0.55f, kc.b * 0.55f, Mathf.Clamp01(kc.a));
        }
        else if (sl.Contains("glowcutout") && src.HasProperty("_EmissionColor"))
        {
            Color ec = src.GetColor("_EmissionColor");
            if (ec.maxColorComponent < 0.04f && src.HasProperty("_Color")) ec = src.GetColor("_Color");
            tint = new Color(ec.r * 0.55f, ec.g * 0.55f, ec.b * 0.55f, Mathf.Clamp01(ec.a));
        }
        else if (sl.Contains("glowadditive") && src.HasProperty("_CoreColor"))
        {
            Color cc = src.GetColor("_CoreColor");
            tint = new Color(cc.r * 0.55f, cc.g * 0.55f, cc.b * 0.55f, Mathf.Clamp01(cc.a));
        }
        else if (src.HasProperty("_TintColor"))
        {
            tint = src.GetColor("_TintColor");
        }
        else if (src.HasProperty("_BorderColor") && src.GetColor("_BorderColor").maxColorComponent > 0.05f)
        {
            Color bc = src.GetColor("_BorderColor");
            tint = new Color(bc.r * 0.5f, bc.g * 0.5f, bc.b * 0.5f, Mathf.Clamp01(bc.a));
        }
        else if (src.HasProperty("_Color"))
        {
            Color c = src.GetColor("_Color");
            tint = new Color(c.r * 0.5f, c.g * 0.5f, c.b * 0.5f, Mathf.Clamp01(c.a));
        }
        else
        {
            tint = new Color(0.5f, 0.5f, 0.5f, 0.5f);
        }

        dst.SetColor("_TintColor", CompressHdr(tint));

        // Fail-closed zero-magenta guard.
        if (IsBrokenShader(dst.shader))
        {
            dst.shader = shAdd;
            pinkFallback++;
        }
        return dst;
    }

    private static int FixHaLacVfxHierarchy(GameObject root, bool skipOpaqueWeaponMeshes)
    {
        var shAdd = Shader.Find("Legacy Shaders/Particles/Additive");
        var shAlpha = Shader.Find("Legacy Shaders/Particles/Alpha Blended");
        var shMul = Shader.Find("Legacy Shaders/Particles/Multiply");
        var shStd = Shader.Find("Standard");
        var shChar = Shader.Find("CoLongPreview/CharacterLit") ?? shStd;
        int pinkFallback = 0;

        foreach (var b in root.GetComponentsInChildren<Behaviour>(true))
        {
            if (b != null && string.Equals(b.GetType().Name, "Projector", StringComparison.Ordinal))
                b.enabled = false;
        }
        foreach (var aud in root.GetComponentsInChildren<AudioSource>(true))
        {
            if (aud != null) aud.enabled = false;
        }
        foreach (var l in root.GetComponentsInChildren<Light>(true))
        {
            if (l != null) l.shadows = LightShadows.None;
        }

        foreach (var r in root.GetComponentsInChildren<Renderer>(true))
        {
            bool isFxRend = (r is ParticleSystemRenderer) || (r is TrailRenderer) || (r is LineRenderer);
            if (skipOpaqueWeaponMeshes && !isFxRend) continue;

            var mats = r.sharedMaterials;
            bool allHidden = mats.Length > 0;
            var outMats = new Material[mats.Length];

            for (int i = 0; i < mats.Length; i++)
            {
                var fixedMat = RemapSingleHaLacMaterial(
                    mats[i], isFxRend, shAdd, shAlpha, shMul, shStd, shChar, out bool hide, ref pinkFallback);
                outMats[i] = fixedMat;
                if (!hide && fixedMat != null) allHidden = false;
            }

            if (allHidden) r.enabled = false;
            else r.sharedMaterials = outMats;

            if (r is ParticleSystemRenderer psr && psr.trailMaterial != null)
            {
                var tm = RemapSingleHaLacMaterial(
                    psr.trailMaterial, true, shAdd, shAlpha, shMul, shStd, shChar, out bool hideTrail, ref pinkFallback);
                if (hideTrail) psr.trailMaterial = null;
                else if (tm != null) psr.trailMaterial = tm;
            }
        }
        return pinkFallback;
    }

    // -------------------------------------------------------------------------
    // Helpers (Bone socket lookup, Sanitize, ClothChainSim)
    // -------------------------------------------------------------------------
    private static string SanitizeFilename(string raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return "unnamed";
        var chars = raw.Trim().ToCharArray();
        for (int i = 0; i < chars.Length; i++)
        {
            char c = chars[i];
            if (c == '/' || c == '\\' || c == ':' || c == '*' || c == '?' || c == '"' || c == '<' || c == '>' || c == '|')
                chars[i] = '_';
        }
        return new string(chars);
    }

    private static void DisablePhysics(GameObject go)
    {
        foreach (var rb in go.GetComponentsInChildren<Rigidbody>(true)) { rb.useGravity = false; rb.isKinematic = true; }
        foreach (var col in go.GetComponentsInChildren<Collider>(true)) col.enabled = false;
    }

    private static Transform FindBoneByPathOrLeaf(Transform root, string path)
    {
        if (string.IsNullOrEmpty(path)) return root;
        string clean = path.Trim();
        if (clean.StartsWith("(Clone)/", StringComparison.OrdinalIgnoreCase))
            clean = clean.Substring("(Clone)/".Length);
        var direct = root.Find(clean);
        if (direct != null) return direct;
        string leaf = clean.Contains("/") ? clean.Substring(clean.LastIndexOf('/') + 1) : clean;
        foreach (var t in root.GetComponentsInChildren<Transform>(true))
            if (string.Equals(t.name, leaf, StringComparison.OrdinalIgnoreCase)) return t;
        return root;
    }

    private static Transform FindNamedBone(Transform[] all, string target)
    {
        foreach (var t in all)
            if (string.Equals(t.name, target, StringComparison.OrdinalIgnoreCase)) return t;
        return null;
    }

    private static Vector3 ToVec3(float[] arr, Vector3 fallback)
    {
        if (arr == null || arr.Length < 3) return fallback;
        return new Vector3(arr[0], arr[1], arr[2]);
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
                gravity = isSleeve ? 10.0f : 5.8f, windAmp = 0.25f, maxAngleDeg = isSleeve ? 110f : 28f,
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
}
