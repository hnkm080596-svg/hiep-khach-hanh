// Authentic Co Long 1:1 Unity 6.3 Skill Preview Renderer (versioned in tools/colong-unity-bakers).
// Drives ba026 + dark training dummy via PlayableGraph, auto-mounts matched wp2..wp7 weapon families,
// applies smart pullback auto-zoom camera for dash/jump/AoE VFX (zero clipping), remaps all shaders
// to supported BiRP shaders (zero pink fallback), and captures 16 FPS JPG/PNG frames.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

public static class BakeCoLongSkillPreview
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

    private static string WorkDir => Path.GetFullPath(ResolveArg("-colongWorkDir", "COLONG_PREVIEW_WORK_DIR", @"e:\HiepKhachHanh\tools\wuxia-sprite-pipeline\work\_colong_skill_preview"));
    private static string BundlesDir => Path.GetFullPath(ResolveArg("-wuxiaBundlesDir", "WUXIA_BUNDLES_DIR", @"E:\AS555\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\AssetBundles"));
    private static string TracksJsonPath => Path.GetFullPath(ResolveArg("-tracksJson", "COLONG_TRACKS_JSON", Path.Combine(WorkDir, "colong_preview_queue.json")));
    private static string OnlyFilter => ResolveArg("-onlySkills", "COLONG_ONLY_SKILLS", "");
    private static string FramesSubdir => ResolveArg("-framesSubdir", "COLONG_FRAMES_SUBDIR", "frames");
    private static int CaptureFpsArg => ResolveIntArg("-captureFps", "COLONG_CAPTURE_FPS", 16, 4, 60);
    private static string ImageFormatArg => ResolveArg("-imageFormat", "COLONG_IMAGE_FORMAT", "jpg");
    private static int JpegQualityArg => ResolveIntArg("-jpegQuality", "COLONG_JPEG_QUALITY", 90, 50, 100);
    private static int FrameWArg => ResolveIntArg("-frameWidth", "COLONG_FRAME_WIDTH", 540, 256, 1280);
    private static int FrameHArg => ResolveIntArg("-frameHeight", "COLONG_FRAME_HEIGHT", 380, 192, 960);
    private static bool AutoWeaponArg => ResolveBoolArg("-autoWeapon", "COLONG_AUTO_WEAPON", true);
    private static bool SmartCameraArg => ResolveBoolArg("-smartCamera", "COLONG_SMART_CAMERA", true);

    private static string WeaponBundleName => ResolveArg("-weaponBundle", "COLONG_WEAPON_BUNDLE", "character");
    private static string WeaponPrefabArg => ResolveArg("-weaponPrefab", "COLONG_WEAPON_PREFAB", "");
    private static string WeaponBoneArg => ResolveArg("-weaponBone", "COLONG_WEAPON_BONE", "ha_Hand_R");
    private static string WeaponPosArg => ResolveArg("-weaponPos", "COLONG_WEAPON_POS", "0,0,0");
    private static string WeaponEulerArg => ResolveArg("-weaponEuler", "COLONG_WEAPON_EULER", "0,0,0");
    private static string WeaponScaleArg => ResolveArg("-weaponScale", "COLONG_WEAPON_SCALE", "1,1,1");
    private static string WeaponPrefabLArg => ResolveArg("-weaponPrefabL", "COLONG_WEAPON_PREFAB_L", "");
    private static string WeaponBoneLArg => ResolveArg("-weaponBoneL", "COLONG_WEAPON_BONE_L", "ha_Hand_L");
    private static string FlagPath => Path.Combine(WorkDir, "preview_render.flag");
    private static string DonePath => Path.Combine(WorkDir, "preview_render.done");

    private static bool _started;
    private static bool _exiting;
    private static int _editWaitTicks;
    private static int _exitCode;
    private static CoLongPreviewSession _session;

    public static void RunFromCli()
    {
        try
        {
            Directory.CreateDirectory(WorkDir);
            if (File.Exists(DonePath)) File.Delete(DonePath);
            SessionState.EraseBool("colong_prev.exiting");
            SessionState.SetInt("colong_prev.exitCode", 0);
            _started = false;
            _exiting = false;
            _editWaitTicks = 0;
            _session = null;
            File.WriteAllText(FlagPath, "run");
            EditorApplication.isPlaying = true;
        }
        catch (Exception e)
        {
            Debug.LogError("COLONG_PREV_START_FAIL " + e);
            try { File.WriteAllText(DonePath, "1"); } catch { }
            EditorApplication.Exit(1);
        }
    }

    [InitializeOnLoad]
    public static class PreviewWatcher
    {
        static PreviewWatcher() { EditorApplication.update += Tick; }
    }

    private static void Tick()
    {
        if (!Application.isBatchMode) return;
        string wd = WorkDir;
        if (string.IsNullOrEmpty(wd)) return;
        string fp = Path.Combine(wd, "preview_render.flag");
        if (!File.Exists(fp)) return;

        if (SessionState.GetBool("colong_prev.exiting", false) || _exiting)
        {
            if (EditorApplication.isPlaying || EditorApplication.isPlayingOrWillChangePlaymode) return;
            _editWaitTicks++;
            if (_editWaitTicks < 2) return;
            int code = SessionState.GetInt("colong_prev.exitCode", _exitCode);
            try { if (File.Exists(fp)) File.Delete(fp); } catch { }
            SessionState.EraseBool("colong_prev.exiting");
            SessionState.EraseInt("colong_prev.exitCode");
            File.WriteAllText(DonePath, code.ToString(Inv));
            EditorApplication.Exit(code);
            return;
        }

        if (!EditorApplication.isPlaying) return;

        if (!_started)
        {
            _started = true;
            var wpCfg = new WeaponConfig
            {
                bundleName = WeaponBundleName,
                prefabR = WeaponPrefabArg,
                boneR = WeaponBoneArg,
                posR = ParseVec3Arg(WeaponPosArg, Vector3.zero),
                eulerR = ParseVec3Arg(WeaponEulerArg, Vector3.zero),
                scaleR = ParseVec3Arg(WeaponScaleArg, Vector3.one),
                prefabL = WeaponPrefabLArg,
                boneL = WeaponBoneLArg,
                autoWeapon = AutoWeaponArg,
            };
            var renderCfg = new RenderConfig
            {
                captureFps = CaptureFpsArg,
                useJpg = !string.Equals(ImageFormatArg, "png", StringComparison.OrdinalIgnoreCase),
                jpegQuality = JpegQualityArg,
                frameW = FrameWArg,
                frameH = FrameHArg,
                smartCamera = SmartCameraArg,
            };
            _session = new CoLongPreviewSession(BundlesDir, TracksJsonPath, WorkDir, FramesSubdir, OnlyFilter, wpCfg, renderCfg);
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
                Debug.LogError("COLONG_PREV_TICK_FAIL " + e);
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
        SessionState.SetBool("colong_prev.exiting", true);
        SessionState.SetInt("colong_prev.exitCode", exitCode);
        EditorApplication.isPlaying = false;
    }

    private class WeaponConfig
    {
        public string bundleName;
        public string prefabR;
        public string boneR;
        public Vector3 posR;
        public Vector3 eulerR;
        public Vector3 scaleR;
        public string prefabL;
        public string boneL;
        public bool autoWeapon;
    }

    private class RenderConfig
    {
        public int captureFps;
        public bool useJpg;
        public int jpegQuality;
        public int frameW;
        public int frameH;
        public bool smartCamera;
    }

    private static Vector3 ParseVec3Arg(string raw, Vector3 fallback)
    {
        if (string.IsNullOrWhiteSpace(raw)) return fallback;
        var parts = raw.Split(new[] { ',', ';', ' ' }, StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length < 3) return fallback;
        if (float.TryParse(parts[0], NumberStyles.Float, Inv, out float x) &&
            float.TryParse(parts[1], NumberStyles.Float, Inv, out float y) &&
            float.TryParse(parts[2], NumberStyles.Float, Inv, out float z))
            return new Vector3(x, y, z);
        return fallback;
    }

    // -------------------------------------------------------------------------
    // JSON Schema (supports legacy selectedPicks and normalized timelines queue)
    // -------------------------------------------------------------------------
    [Serializable]
    public class TrackManifest
    {
        public TrackPick[] selectedShaolinPicks;
        public TrackPick[] selectedPicks;
        public TrackPick[] timelines;
    }

    [Serializable]
    public class TrackPick
    {
        public string slot;
        public string timelineName;
        public string nameZh;
        public string nameVn;
        public string weaponFamily;
        public string weaponPrefabR;
        public string weaponPrefabL;
        public string weaponBoneR;
        public string weaponBoneL;
        public float duration;
        public float rootTravelM;
        public float rootDashZ;
        public float rootDashStartSec;
        public float rootDashDurSec;
        public float dummyZ;
        public bool hideDummy;
        public float[] camPos;
        public float[] camTarget;
        public float camFov;
        public int[] hitFrames24Fps;
        public AnimTrack[] animationTracks;
        public AnimTrack[] defenderHurtTracks;
        public VfxSpawn[] vfxSpawns;
    }

    [Serializable]
    public class AnimTrack
    {
        public string clipName;
        public string clipContainerPath;
        public float start;
        public float duration;
        public float clipIn;
        public float speed;
        public int loop;
    }

    [Serializable]
    public class VfxComponents
    {
        public bool found;
        public int particleSystemCount;
        public bool hasAnimator;
        public bool hasPlayableDirector;
        public bool hasTrailRenderer;
        public bool hasMeshRenderer;
    }

    [Serializable]
    public class VfxSpawn
    {
        public string prefabName;
        public string effectsContainerPath;
        public bool effectsBundleResolved;
        public bool isCharacterDummyPrefab;
        public bool recommendedForPreview;
        public string targetActor;
        public float startTime;
        public float duration;
        public float speed;
        public string parentPath;
        public float[] localPos;
        public float[] localQuat;
        public float[] localEuler;
        public float[] localScale;
        public bool ignoreParentRotation;
        public VfxComponents components;
    }

    // -------------------------------------------------------------------------
    // Pure C# Frame-Stepping Session (1 Unity Play Mode frame per update tick)
    // -------------------------------------------------------------------------
    private class CoLongPreviewSession
    {
        public int ExitCode { get; private set; }
        private readonly string _bundlesDir;
        private readonly string _tracksJson;
        private readonly string _workDir;
        private readonly string _framesSubdir;
        private readonly HashSet<string> _onlySet;
        private readonly WeaponConfig _weaponCfg;
        private readonly RenderConfig _renderCfg;

        private AssetBundle _charBundle;
        private AssetBundle _animBundle;
        private AssetBundle _fxBundle;
        private AssetBundle _weaponBundle;
        private readonly Dictionary<string, string> _animPathLookup = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, string> _fxPathLookup = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, string> _weaponPathLookup = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, float> _prefabRadiusCache = new Dictionary<string, float>(StringComparer.OrdinalIgnoreCase);

        private Camera _cam;
        private RenderTexture _rt;
        private Texture2D _readTex;
        private string _framesRoot;

        private readonly List<TrackPick> _queue = new List<TrackPick>();
        private int _queueIdx;
        private int _skillsCompleted;

        // Per-skill live state
        private TrackPick _curPick;
        private string _curOutDir;
        private GameObject _hero;
        private GameObject _dummy;
        private GameObject _fxRoot;
        private ClothChainSim _heroCloth;
        private TimelineAnimDriver _heroPlayer;
        private TimelineAnimDriver _dummyPlayer;
        private readonly List<VfxSpawn> _spawns = new List<VfxSpawn>();
        private bool[] _spawnedFlags;
        private readonly List<ActiveVfxInstance> _activeFx = new List<ActiveVfxInstance>();
        private int _frameIdx;
        private int _totalFrames;
        private int _pinkCount;
        private int _spawnedCount;
        private int _maxParticles;
        private float _maxPelvisTravel;
        private Transform _heroPelvis;
        private string _activeWeaponLabel;

        // Smart pullback camera state (monotonic pull-out only to avoid zoom jitter)
        private Vector3 _camTarget;
        private Vector3 _camViewDir;
        private float _camDistance;
        private float _camMinDistance;
        private float _camMaxDistance;
        private bool _hasExplicitCam;

        public CoLongPreviewSession(
            string bundlesDir,
            string tracksJson,
            string workDir,
            string framesSubdir,
            string onlyFilter,
            WeaponConfig weaponCfg,
            RenderConfig renderCfg)
        {
            _bundlesDir = bundlesDir;
            _tracksJson = tracksJson;
            _workDir = workDir;
            _framesSubdir = string.IsNullOrWhiteSpace(framesSubdir) ? "frames" : framesSubdir.Trim();
            _weaponCfg = weaponCfg;
            _renderCfg = renderCfg;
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
                Time.captureFramerate = _renderCfg.captureFps;

                SetupStudioScene();
                LoadBundles();

                string raw = File.ReadAllText(_tracksJson);
                var manifest = JsonUtility.FromJson<TrackManifest>(raw);
                TrackPick[] pickArr = null;
                if (manifest != null)
                {
                    if (manifest.selectedPicks != null && manifest.selectedPicks.Length > 0) pickArr = manifest.selectedPicks;
                    else if (manifest.timelines != null && manifest.timelines.Length > 0) pickArr = manifest.timelines;
                    else if (manifest.selectedShaolinPicks != null && manifest.selectedShaolinPicks.Length > 0) pickArr = manifest.selectedShaolinPicks;
                }
                if (pickArr == null || pickArr.Length == 0)
                    throw new InvalidOperationException("No selectedPicks/timelines parsed from " + _tracksJson);

                foreach (var pick in pickArr)
                {
                    if (pick == null || string.IsNullOrEmpty(pick.timelineName)) continue;
                    if (_onlySet.Count > 0 && !_onlySet.Contains(pick.timelineName)) continue;
                    _queue.Add(pick);
                }
                _framesRoot = Path.Combine(_workDir, _framesSubdir);
                Directory.CreateDirectory(_framesRoot);
                Debug.Log("COLONG_QUEUE_READY count=" + _queue.Count
                    + " fps=" + _renderCfg.captureFps
                    + " fmt=" + (_renderCfg.useJpg ? "jpg" : "png")
                    + " size=" + _renderCfg.frameW + "x" + _renderCfg.frameH
                    + " framesRoot=" + _framesRoot);
                return true;
            }
            catch (Exception e)
            {
                Debug.LogError("COLONG_PREV_INIT_FAIL " + e);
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
            if (_renderCfg.smartCamera && !_hasExplicitCam)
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
                if (_weaponBundle != null && _weaponBundle != _charBundle && _weaponBundle != _fxBundle && _weaponBundle != _animBundle)
                    _weaponBundle.Unload(false);
                if (_fxBundle != null) _fxBundle.Unload(false);
                if (_animBundle != null) _animBundle.Unload(false);
                if (_charBundle != null) _charBundle.Unload(false);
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
            _cam.fieldOfView = 44f;
            _cam.nearClipPlane = 0.1f;
            _cam.farClipPlane = 160f;
            _cam.allowHDR = false;
            _cam.allowMSAA = true;

            _rt = new RenderTexture(_renderCfg.frameW, _renderCfg.frameH, 24, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB);
            _rt.antiAliasing = 4;
            _rt.Create();
            _cam.targetTexture = _rt;
            _readTex = new Texture2D(_renderCfg.frameW, _renderCfg.frameH, TextureFormat.RGB24, false);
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
            _charBundle = LoadBundle(Path.Combine(_bundlesDir, "character"), "character");
            _animBundle = LoadBundle(Path.Combine(_bundlesDir, "animation"), "animation");
            _fxBundle = LoadBundle(Path.Combine(_bundlesDir, "effects"), "effects");

            foreach (var n in _animBundle.GetAllAssetNames())
            {
                if (!n.EndsWith(".anim", StringComparison.OrdinalIgnoreCase)) continue;
                _animPathLookup[n] = n;
                string stem = Path.GetFileNameWithoutExtension(n);
                if (!_animPathLookup.ContainsKey(stem)) _animPathLookup[stem] = n;
            }
            foreach (var n in _fxBundle.GetAllAssetNames())
            {
                if (!n.EndsWith(".prefab", StringComparison.OrdinalIgnoreCase)) continue;
                _fxPathLookup[n] = n;
                string stem = Path.GetFileNameWithoutExtension(n);
                if (!_fxPathLookup.ContainsKey(stem)) _fxPathLookup[stem] = n;
            }

            // Always index character bundle weapons so per-skill auto-weapon mounting works without CLI overrides.
            string wbName = (_weaponCfg != null && !string.IsNullOrWhiteSpace(_weaponCfg.bundleName))
                ? _weaponCfg.bundleName.Trim()
                : "character";
            if (string.Equals(wbName, "character", StringComparison.OrdinalIgnoreCase)) _weaponBundle = _charBundle;
            else if (string.Equals(wbName, "effects", StringComparison.OrdinalIgnoreCase)) _weaponBundle = _fxBundle;
            else _weaponBundle = LoadBundle(Path.Combine(_bundlesDir, wbName), wbName);

            IndexWeaponBundle(_charBundle);
            if (_weaponBundle != null && _weaponBundle != _charBundle)
                IndexWeaponBundle(_weaponBundle);

            Debug.Log("COLONG_BUNDLES_READY anims=" + _animPathLookup.Count + " fx=" + _fxPathLookup.Count + " wp=" + _weaponPathLookup.Count);
        }

        private void IndexWeaponBundle(AssetBundle b)
        {
            if (b == null) return;
            foreach (var n in b.GetAllAssetNames())
            {
                if (!n.EndsWith(".prefab", StringComparison.OrdinalIgnoreCase)) continue;
                if (n.IndexOf("/weapon/", StringComparison.OrdinalIgnoreCase) < 0 &&
                    n.IndexOf("/wp", StringComparison.OrdinalIgnoreCase) < 0)
                    continue;
                _weaponPathLookup[n] = n;
                string stem = Path.GetFileNameWithoutExtension(n);
                if (!_weaponPathLookup.ContainsKey(stem)) _weaponPathLookup[stem] = n;
            }
        }

        private static AssetBundle LoadBundle(string path, string tag)
        {
            foreach (var b in AssetBundle.GetAllLoadedAssetBundles())
                if (b != null && string.Equals(b.name, tag, StringComparison.OrdinalIgnoreCase)) return b;
            var loaded = AssetBundle.LoadFromFile(path);
            if (loaded == null) throw new InvalidOperationException("Failed to load bundle: " + path);
            return loaded;
        }

        private AnimationClip LoadClip(string containerPath, string clipName)
        {
            if (!string.IsNullOrEmpty(containerPath) && _animPathLookup.TryGetValue(containerPath, out var p1))
                return _animBundle.LoadAsset<AnimationClip>(p1);
            if (!string.IsNullOrEmpty(clipName) && _animPathLookup.TryGetValue(clipName, out var p2))
                return _animBundle.LoadAsset<AnimationClip>(p2);
            return null;
        }

        private GameObject LoadVfxPrefab(string containerPath, string prefabName)
        {
            if (!string.IsNullOrEmpty(containerPath) && _fxPathLookup.TryGetValue(containerPath, out var p1))
                return _fxBundle.LoadAsset<GameObject>(p1);
            if (!string.IsNullOrEmpty(prefabName) && _fxPathLookup.TryGetValue(prefabName, out var p2))
                return _fxBundle.LoadAsset<GameObject>(p2);
            return null;
        }

        private class ActiveVfxInstance
        {
            public VfxSpawn spec;
            public GameObject go;
            public Transform followTarget;
            public PlayableDirector[] directors;
            public Animator[] freeAnimators;
            public Animation[] legacyAnims;
            public ParticleSystem[] particles;
            public Renderer[] renderers;
            public bool[] psStarted;
            public bool ended;
        }

        private void BeginSkill(TrackPick pick)
        {
            _curPick = pick;
            _curOutDir = Path.Combine(_framesRoot, SanitizeFilename(pick.timelineName));
            Directory.CreateDirectory(_curOutDir);
            foreach (var old in Directory.GetFiles(_curOutDir, "f_*.png")) File.Delete(old);
            foreach (var old in Directory.GetFiles(_curOutDir, "f_*.jpg")) File.Delete(old);

            Debug.Log("COLONG_SKILL_START " + pick.timelineName + " (" + (pick.slot ?? "") + ", dur=" + pick.duration.ToString("F2", Inv) + "s)");

            var prefab = _charBundle.LoadAsset<GameObject>("assets/character/b/ba026/prefab/ba026.prefab");
            if (prefab == null) throw new InvalidOperationException("Missing ba026 prefab");

            _hero = UnityEngine.Object.Instantiate(prefab);
            _hero.name = "Hero_ba026";
            _hero.transform.position = Vector3.zero;
            _hero.transform.rotation = Quaternion.identity;
            _hero.transform.localScale = Vector3.one;
            DisablePhysics(_hero);
            FixCharacterHierarchy(_hero, isDummy: false);
            AttachWeaponsForSkill(_hero.transform, pick);

            var heroTransforms = _hero.GetComponentsInChildren<Transform>(true);
            _heroCloth = new ClothChainSim(heroTransforms);
            _heroPelvis = FindNamedBone(heroTransforms, "Bip001 Pelvis");
            var heroAnim = _hero.GetComponentInChildren<Animator>(true);
            heroAnim.runtimeAnimatorController = null;
            heroAnim.cullingMode = AnimatorCullingMode.AlwaysAnimate;
            heroAnim.applyRootMotion = false;
            heroAnim.enabled = true;

            _dummy = UnityEngine.Object.Instantiate(prefab);
            _dummy.name = "TargetDummy";
            string lowerName = pick.timelineName.ToLowerInvariant();
            bool isPureMove = lowerName.Contains("move_empty") || lowerName.Contains("move_long") || lowerName.Contains("move_stick") || lowerName.Contains("move_single");
            float dz = (pick.dummyZ > 0.1f) ? pick.dummyZ : (isPureMove ? 4.4f : 2.3f);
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

            var heroTracks = PrepareClips(pick.animationTracks);
            var dummyTracks = PrepareClips(pick.defenderHurtTracks);
            var fallbackIdle = LoadClip(null, "fight_single_idle01") ?? LoadClip(null, "stand");

            _heroPlayer = new TimelineAnimDriver(heroAnim, heroTracks, fallbackIdle, "Hero_" + pick.timelineName);
            _dummyPlayer = new TimelineAnimDriver(dummyAnim, dummyTracks, fallbackIdle, "Dummy_" + pick.timelineName);

            _spawns.Clear();
            if (pick.vfxSpawns != null)
            {
                foreach (var sp in pick.vfxSpawns)
                {
                    if (sp == null || sp.isCharacterDummyPrefab) continue;
                    // Support both pre-annotated manifests and raw timeline catalogs where recommendedForPreview defaults to true.
                    bool hasPath = !string.IsNullOrEmpty(sp.effectsContainerPath) || !string.IsNullOrEmpty(sp.prefabName);
                    if (!hasPath) continue;
                    if (sp.components != null && sp.components.found && !sp.recommendedForPreview) continue;
                    _spawns.Add(sp);
                }
            }
            _spawnedFlags = new bool[_spawns.Count];
            _activeFx.Clear();
            _fxRoot = new GameObject("SkillVfxRoot_" + pick.timelineName);

            float inferredDur = pick.duration;
            if (inferredDur < 0.1f)
            {
                foreach (var tr in heroTracks) inferredDur = Mathf.Max(inferredDur, tr.start + tr.duration);
                foreach (var sp in _spawns) inferredDur = Mathf.Max(inferredDur, sp.startTime + Mathf.Min(sp.duration > 0.05f ? sp.duration : 1.0f, 3.0f));
            }
            float totalDur = Mathf.Clamp(Mathf.Max(0.8f, inferredDur) + 0.25f, 1.0f, 12.0f);
            _totalFrames = Mathf.Max(8, Mathf.CeilToInt(totalDur * _renderCfg.captureFps));

            // Configure smart wide pullback camera using fast zero-render kinematic + VFX pre-pass.
            ConfigureCameraForSkill(pick, totalDur);

            // Reset Hero & Cloth cleanly to t = 0 after camera pre-pass.
            _hero.transform.position = Vector3.zero;
            _heroCloth.RestoreClothBonesToRest();
            _heroPlayer.EvaluateAt(0f);
            _heroCloth.SyncParticlesToCurrentTargets();
            for (int s = 0; s < 20; s++)
            {
                _heroCloth.RestoreClothBonesToRest();
                _heroPlayer.EvaluateAt(0f);
                _heroCloth.StepAndApply(1f / 120f, s / 20f);
            }
            _dummyPlayer.EvaluateAt(0f);

            _frameIdx = 0;
            _pinkCount = 0;
            _spawnedCount = 0;
            _maxParticles = 0;
            _maxPelvisTravel = 0f;
        }

        private void ApplyHeroDashRoot(float t)
        {
            string lowerCur = _curPick.timelineName.ToLowerInvariant();
            if (_curPick.rootDashZ > 0.05f && _curPick.rootDashDurSec > 0.05f)
            {
                float u = Mathf.Clamp01((t - _curPick.rootDashStartSec) / _curPick.rootDashDurSec);
                float smoothU = u * u * (3f - 2f * u);
                _hero.transform.position = new Vector3(0f, 0f, _curPick.rootDashZ * smoothU);
            }
            else if (lowerCur == "battlemediummove_empty01")
            {
                float u = Mathf.Clamp01((t - 0.38f) / 0.80f);
                float smoothU = u * u * (3f - 2f * u);
                _hero.transform.position = new Vector3(0f, 0f, 3.0f * smoothU);
            }
            else if (lowerCur == "gl_skill_buff_006")
            {
                float u = Mathf.Clamp01((t - 0.33f) / 0.44f);
                float smoothU = u * u * (3f - 2f * u);
                _hero.transform.position = new Vector3(0f, 0f, 1.35f * smoothU);
            }
            else
            {
                _hero.transform.position = Vector3.zero;
            }
        }

        private void StepSimulationFrame(int f)
        {
            float dt = 1f / _renderCfg.captureFps;
            float t = f * dt;

            ApplyHeroDashRoot(t);

            _heroCloth.RestoreClothBonesToRest();
            _heroPlayer.EvaluateAt(t);
            _heroCloth.StepAndApply(dt, (float)f / Mathf.Max(1, _totalFrames));
            _dummyPlayer.EvaluateAt(t);

            if (_heroPelvis != null)
            {
                float tr = new Vector2(_heroPelvis.position.x, _heroPelvis.position.z).magnitude;
                if (tr > _maxPelvisTravel) _maxPelvisTravel = tr;
            }

            for (int si = 0; si < _spawns.Count; si++)
            {
                if (_spawnedFlags[si]) continue;
                var sp = _spawns[si];
                if (t + 0.0001f < sp.startTime) continue;
                _spawnedFlags[si] = true;

                var inst = SpawnVfx(sp, _hero.transform, _dummy.transform, _fxRoot.transform, ref _pinkCount);
                if (inst != null)
                {
                    _activeFx.Add(inst);
                    _spawnedCount++;
                }
            }

            int frameParticles = 0;
            for (int ai = 0; ai < _activeFx.Count; ai++)
            {
                var inst = _activeFx[ai];
                if (inst.ended || inst.go == null) continue;

                float elapsed = t - inst.spec.startTime;
                float spd = (inst.spec.speed > 0.01f) ? inst.spec.speed : 1f;
                float tLocal = Mathf.Max(0f, elapsed * spd);

                if (inst.spec.ignoreParentRotation && inst.followTarget != null)
                {
                    Vector3 lpos = ToVec3(inst.spec.localPos, Vector3.zero);
                    Quaternion lrot = ToQuat(inst.spec.localQuat, inst.spec.localEuler);
                    inst.go.transform.position = inst.followTarget.position + lpos;
                    inst.go.transform.rotation = lrot;
                }

                if (inst.spec.duration > 0.01f && elapsed > inst.spec.duration + 0.25f)
                {
                    inst.go.SetActive(false);
                    inst.ended = true;
                    continue;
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
                        a.Update(dt * spd);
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
                        float stepDt = isFirst ? Mathf.Max(0.004f, dt * spd) : (dt * spd);
                        ps.Simulate(stepDt, false, isFirst, true);
                        inst.psStarted[pi] = true;
                        frameParticles += ps.particleCount;
                    }
                }
            }
            if (frameParticles > _maxParticles) _maxParticles = frameParticles;
        }

        private void CaptureFrame(int f)
        {
            _cam.Render();
            RenderTexture.active = _rt;
            _readTex.ReadPixels(new Rect(0, 0, _renderCfg.frameW, _renderCfg.frameH), 0, 0);
            _readTex.Apply(false);
            RenderTexture.active = null;

            string ext = _renderCfg.useJpg ? ".jpg" : ".png";
            byte[] bytes = _renderCfg.useJpg
                ? _readTex.EncodeToJPG(_renderCfg.jpegQuality)
                : _readTex.EncodeToPNG();
            File.WriteAllBytes(Path.Combine(_curOutDir, "f_" + f.ToString("D3", Inv) + ext), bytes);
        }

        private void EndCurrentSkill()
        {
            if (_curPick != null)
            {
                Debug.Log("COLONG_SKILL_STATS " + _curPick.timelineName
                    + " frames=" + _totalFrames
                    + " weapon=" + (_activeWeaponLabel ?? "none")
                    + " camDist=" + _camDistance.ToString("F2", Inv)
                    + " vfxSpawned=" + _spawnedCount + "/" + _spawns.Count
                    + " maxParticles=" + _maxParticles
                    + " maxPelvisTravel=" + _maxPelvisTravel.ToString("F2", Inv)
                    + " pinkFallback=" + _pinkCount);
                Debug.Log("COLONG_SKILL_DONE " + _curPick.timelineName);
                _skillsCompleted++;
            }
            if (_heroPlayer != null) { _heroPlayer.Dispose(); _heroPlayer = null; }
            if (_dummyPlayer != null) { _dummyPlayer.Dispose(); _dummyPlayer = null; }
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
        // Per-Skill Auto Weapon Family Mounting (wp2/wp3/wp4/wp5/wp6/wp7)
        // ---------------------------------------------------------------------
        private void AttachWeaponsForSkill(Transform heroRoot, TrackPick pick)
        {
            _activeWeaponLabel = "none";

            // 1. CLI explicit override takes priority when set.
            if (_weaponCfg != null && (!string.IsNullOrWhiteSpace(_weaponCfg.prefabR) || !string.IsNullOrWhiteSpace(_weaponCfg.prefabL)))
            {
                if (!string.IsNullOrWhiteSpace(_weaponCfg.prefabR))
                    AttachSingleWeapon(heroRoot, _weaponCfg.prefabR, _weaponCfg.boneR, _weaponCfg.posR, _weaponCfg.eulerR, _weaponCfg.scaleR, "WeaponR");
                if (!string.IsNullOrWhiteSpace(_weaponCfg.prefabL))
                    AttachSingleWeapon(heroRoot, _weaponCfg.prefabL, _weaponCfg.boneL, Vector3.zero, Vector3.zero, Vector3.one, "WeaponL");
                _activeWeaponLabel = (!string.IsNullOrWhiteSpace(_weaponCfg.prefabR) ? _weaponCfg.prefabR : _weaponCfg.prefabL);
                return;
            }

            // 2. Per-pick explicit weapon fields in manifest.
            if (!string.IsNullOrWhiteSpace(pick.weaponPrefabR) || !string.IsNullOrWhiteSpace(pick.weaponPrefabL))
            {
                if (!string.IsNullOrWhiteSpace(pick.weaponPrefabR))
                    AttachSingleWeapon(heroRoot, pick.weaponPrefabR, string.IsNullOrWhiteSpace(pick.weaponBoneR) ? "ha_Hand_R" : pick.weaponBoneR, Vector3.zero, Vector3.zero, Vector3.one, "WeaponR");
                if (!string.IsNullOrWhiteSpace(pick.weaponPrefabL))
                    AttachSingleWeapon(heroRoot, pick.weaponPrefabL, string.IsNullOrWhiteSpace(pick.weaponBoneL) ? "ha_Hand_L" : pick.weaponBoneL, Vector3.zero, Vector3.zero, Vector3.one, "WeaponL");
                _activeWeaponLabel = (!string.IsNullOrWhiteSpace(pick.weaponPrefabR) ? pick.weaponPrefabR : pick.weaponPrefabL);
                return;
            }

            // 3. Auto-detect matched weapon family when -autoWeapon is enabled.
            if (_weaponCfg == null || !_weaponCfg.autoWeapon) return;

            string fam = DetectWeaponFamily(pick);
            switch (fam)
            {
                case "wp2":
                    AttachSingleWeapon(heroRoot, "wp2001a", "ha_Hand_R", Vector3.zero, Vector3.zero, Vector3.one, "WeaponR");
                    _activeWeaponLabel = "wp2001a";
                    break;
                case "wp3":
                    AttachSingleWeapon(heroRoot, "wp3001a", "ha_Hand_R", Vector3.zero, Vector3.zero, Vector3.one, "WeaponR");
                    _activeWeaponLabel = "wp3001a";
                    break;
                case "wp4":
                    AttachSingleWeapon(heroRoot, "wp4002a", "ha_Hand_R", Vector3.zero, Vector3.zero, Vector3.one, "WeaponR");
                    _activeWeaponLabel = "wp4002a";
                    break;
                case "wp5":
                    AttachSingleWeapon(heroRoot, "wp5001a", "ha_Hand_R", Vector3.zero, Vector3.zero, Vector3.one, "WeaponR");
                    AttachSingleWeapon(heroRoot, "wp5001b", "ha_Hand_L", Vector3.zero, Vector3.zero, Vector3.one, "WeaponL");
                    _activeWeaponLabel = "wp5001a+b";
                    break;
                case "wp6":
                    AttachSingleWeapon(heroRoot, "wp6003a", "ha_Hand_R", Vector3.zero, Vector3.zero, Vector3.one, "WeaponR");
                    _activeWeaponLabel = "wp6003a";
                    break;
                case "wp7":
                    AttachSingleWeapon(heroRoot, "wp7001a", "ha_Hand_R", Vector3.zero, Vector3.zero, Vector3.one, "WeaponR");
                    _activeWeaponLabel = "wp7001a";
                    break;
                default:
                    _activeWeaponLabel = "barehand";
                    break;
            }
        }

        private static string DetectWeaponFamily(TrackPick pick)
        {
            string wf = (pick.weaponFamily ?? "").Trim().ToLowerInvariant();
            if (wf == "wp2" || wf == "sword") return "wp2";
            if (wf == "wp3" || wf == "blade" || wf == "saber" || wf == "dao") return "wp3";
            if (wf == "wp4" || wf == "spear" || wf == "staff" || wf == "polearm" || wf == "both" || wf == "long" || wf == "stick") return "wp4";
            if (wf == "wp5" || wf == "dual" || wf == "dagger" || wf == "each") return "wp5";
            if (wf == "wp6" || wf == "dart" || wf == "hidden" || wf == "shoot") return "wp6";
            if (wf == "wp7" || wf == "prop" || wf == "music" || wf == "fan") return "wp7";
            if (wf == "wp1" || wf == "empty" || wf == "barehand" || wf == "fist" || wf == "none") return "none";

            string tn = (pick.timelineName ?? "").ToLowerInvariant();
            string clip0 = (pick.animationTracks != null && pick.animationTracks.Length > 0 && pick.animationTracks[0] != null)
                ? (pick.animationTracks[0].clipName ?? "").ToLowerInvariant()
                : "";
            string combined = tn + " " + clip0 + " " + (pick.nameVn ?? "").ToLowerInvariant();

            if (tn.Contains("_empty_") || tn.Contains("move_empty") || tn.Contains("fight_empty")) return "none";
            if (tn.Contains("_both_") || tn.Contains("move_long") || tn.Contains("move_stick") || tn.Contains("fight_long") || tn.Contains("fight_stick")) return "wp4";
            if (tn.Contains("_each_") || tn.Contains("move_each") || tn.Contains("fight_each")) return "wp5";
            if (tn.Contains("shoot") || tn.Contains("dart") || tn.Contains("wp6")) return "wp6";
            if (tn.StartsWith("gl_m_") || tn.Contains("_wp7")) return "wp7";
            if (tn.Contains("_single_") || tn.Contains("move_single") || tn.Contains("fight_single"))
            {
                if (combined.Contains("blade") || combined.Contains("saber") || combined.Contains("dao")) return "wp3";
                return "wp2";
            }
            if (tn.Contains("_buff_"))
            {
                if (clip0.Contains("both") || clip0.Contains("long") || clip0.Contains("stick")) return "wp4";
                if (clip0.Contains("each")) return "wp5";
                if (clip0.Contains("single")) return "wp2";
                return "none";
            }
            return "none";
        }

        private void AttachSingleWeapon(
            Transform heroRoot, string prefabKey, string boneName, Vector3 lpos, Vector3 leuler, Vector3 lscl, string tag)
        {
            string resolved = null;
            if (_weaponPathLookup.TryGetValue(prefabKey, out var exact)) resolved = exact;
            else
            {
                string stem = Path.GetFileNameWithoutExtension(prefabKey);
                if (!string.IsNullOrEmpty(stem) && _weaponPathLookup.TryGetValue(stem, out var byStem)) resolved = byStem;
            }
            if (string.IsNullOrEmpty(resolved))
            {
                Debug.LogWarning("COLONG_WEAPON_MISSING " + prefabKey);
                return;
            }
            var wpPrefab = (_weaponBundle != null ? _weaponBundle.LoadAsset<GameObject>(resolved) : null)
                ?? _charBundle.LoadAsset<GameObject>(resolved);
            if (wpPrefab == null)
            {
                Debug.LogWarning("COLONG_WEAPON_LOAD_NULL " + resolved);
                return;
            }
            Transform sock = FindBoneByPathOrLeaf(heroRoot, string.IsNullOrWhiteSpace(boneName) ? "ha_Hand_R" : boneName);
            if (sock == heroRoot) sock = FindBoneByPathOrLeaf(heroRoot, "Bip001 R Hand");
            var inst = UnityEngine.Object.Instantiate(wpPrefab);
            inst.name = "Attached_" + tag;
            inst.transform.SetParent(sock, false);
            inst.transform.localPosition = lpos;
            inst.transform.localRotation = Quaternion.Euler(leuler);
            inst.transform.localScale = lscl;
            DisablePhysics(inst);
            FixWeaponHierarchy(inst, ref _pinkCount);
            Debug.Log("COLONG_WEAPON_ATTACHED tag=" + tag + " prefab=" + resolved + " bone=" + sock.name);
        }

        private static void FixWeaponHierarchy(GameObject root, ref int pinkCount)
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
            if (hasFx) pinkCount += FixCoLongVfxHierarchy(root, skipOpaqueWeaponMeshes: true);
        }

        // ---------------------------------------------------------------------
        // Smart Pullback Camera (Zero-Render Kinematic + VFX Pre-Pass + Runtime Guard)
        // ---------------------------------------------------------------------
        private void ConfigureCameraForSkill(TrackPick pick, float totalDur)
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
                _camMaxDistance = 22.0f;
                _cam.fieldOfView = (pick.camFov > 10f) ? pick.camFov : 44f;
                ApplyCameraTransform();
                return;
            }

            // Compute tight world-space bounds across hero motion, dummy, and scheduled VFX spawns.
            Bounds skillBounds = new Bounds(new Vector3(0f, 1.0f, 0.8f), new Vector3(1.6f, 2.0f, 2.2f));
            if (_dummy != null && _dummy.activeSelf)
            {
                skillBounds.Encapsulate(_dummy.transform.position + new Vector3(-0.6f, 0.0f, -0.6f));
                skillBounds.Encapsulate(_dummy.transform.position + new Vector3(0.6f, 2.0f, 0.6f));
            }

            // Sample hero skeleton trajectory across 12 evenly spaced timestamps (no render, <1 ms).
            int preSamples = 12;
            for (int si = 0; si <= preSamples; si++)
            {
                float t = (totalDur * si) / preSamples;
                ApplyHeroDashRoot(t);
                _heroPlayer.EvaluateAt(t);
                Vector3 hp = (_heroPelvis != null) ? _heroPelvis.position : (_hero.transform.position + Vector3.up);
                skillBounds.Encapsulate(hp + new Vector3(-0.9f, -1.0f, -0.9f));
                skillBounds.Encapsulate(hp + new Vector3(0.9f, 1.4f, 0.9f));
            }

            // Encapsulate primary VFX spawn centers (ignoring huge outer dust domes so camera stays crisp).
            for (int i = 0; i < _spawns.Count; i++)
            {
                var sp = _spawns[i];
                Vector3 basePos = (sp.targetActor == "target" || sp.targetActor == "click_ground")
                    ? (_dummy != null ? _dummy.transform.position : new Vector3(0f, 0f, 2.3f))
                    : Vector3.zero;
                Vector3 lp = ToVec3(sp.localPos, Vector3.zero);
                Vector3 worldPos = basePos + new Vector3(
                    Mathf.Clamp(lp.x, -3.2f, 3.2f),
                    Mathf.Clamp(lp.y, 0.0f, 3.8f),
                    Mathf.Clamp(lp.z, -1.5f, 6.0f));
                float estR = Mathf.Clamp(EstimatePrefabRadius(sp), 0.5f, 1.85f);
                skillBounds.Encapsulate(worldPos - Vector3.one * estR);
                skillBounds.Encapsulate(worldPos + Vector3.one * estR);
            }

            // Clamp floor Y >= 0 so underground particles do not pull camera below arena horizon.
            Vector3 bMin = skillBounds.min;
            Vector3 bMax = skillBounds.max;
            bMin.y = Mathf.Max(0f, bMin.y);
            bMax.y = Mathf.Clamp(bMax.y, 2.1f, 5.2f);
            skillBounds.SetMinMax(bMin, bMax);

            _cam.fieldOfView = 45f;
            _camTarget = new Vector3(
                Mathf.Clamp(skillBounds.center.x, -1.4f, 1.4f),
                Mathf.Clamp(skillBounds.center.y, 1.05f, 2.2f),
                Mathf.Clamp(skillBounds.center.z, 0.6f, 3.2f));
            // Proven 3/4 front-right martial view direction showing hero face, weapon, dummy, and full VFX depth.
            _camViewDir = new Vector3(0.76f, 0.48f, 0.44f).normalized;

            float vFovRad = _cam.fieldOfView * Mathf.Deg2Rad;
            float aspect = (float)_renderCfg.frameW / Mathf.Max(1, _renderCfg.frameH);
            float hFovRad = 2f * Mathf.Atan(Mathf.Tan(vFovRad * 0.5f) * aspect);
            float minHalfFov = Mathf.Min(vFovRad, hFovRad) * 0.5f;

            float radius = Mathf.Clamp(skillBounds.extents.magnitude, 2.1f, 4.4f);
            float neededDist = (radius / Mathf.Max(0.22f, Mathf.Sin(minHalfFov))) * 0.92f;

            // Keep hero crisp and readable while preventing edge clipping on dash/jump/AoE skills.
            _camMinDistance = 7.4f;
            _camMaxDistance = 12.6f;
            _camDistance = Mathf.Clamp(neededDist, _camMinDistance, _camMaxDistance);
            ApplyCameraTransform();
        }

        private float EstimatePrefabRadius(VfxSpawn sp)
        {
            string key = !string.IsNullOrEmpty(sp.effectsContainerPath) ? sp.effectsContainerPath : (sp.prefabName ?? "");
            if (string.IsNullOrEmpty(key)) return 1.2f;
            if (_prefabRadiusCache.TryGetValue(key, out float cached)) return cached;

            float radius = 1.25f;
            var prefab = LoadVfxPrefab(sp.effectsContainerPath, sp.prefabName);
            if (prefab != null)
            {
                foreach (var ps in prefab.GetComponentsInChildren<ParticleSystem>(true))
                {
                    if (ps == null) continue;
                    var sh = ps.shape;
                    if (sh.enabled) radius = Mathf.Max(radius, Mathf.Min(4.0f, sh.radius + sh.scale.magnitude * 0.5f));
                    float sz = ps.main.startSizeMultiplier;
                    if (sz > 0.1f && sz < 8f) radius = Mathf.Max(radius, sz * 0.55f);
                }
                foreach (var mf in prefab.GetComponentsInChildren<MeshFilter>(true))
                {
                    if (mf == null || mf.sharedMesh == null) continue;
                    float mr = mf.sharedMesh.bounds.extents.magnitude;
                    if (mr > 0.1f && mr < 7f) radius = Mathf.Max(radius, mr);
                }
            }
            radius = Mathf.Clamp(radius, 0.8f, 4.0f);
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

            // Include compact active VFX renderers (ignore giant outer ambient fog/dome bounds).
            for (int i = 0; i < _activeFx.Count; i++)
            {
                var inst = _activeFx[i];
                if (inst == null || inst.ended || inst.go == null || !inst.go.activeInHierarchy || inst.renderers == null) continue;
                for (int ri = 0; ri < inst.renderers.Length; ri++)
                {
                    var r = inst.renderers[ri];
                    if (r == null || !r.enabled || !r.gameObject.activeInHierarchy) continue;
                    Bounds rb = r.bounds;
                    if (rb.size.sqrMagnitude < 0.001f || rb.extents.magnitude > 4.2f) continue;
                    if (Vector3.Distance(rb.center, _camTarget) > 6.5f) continue;
                    live.Encapsulate(rb);
                }
            }

            // Check if any of the 8 live AABB corners fall outside safe [0.05..0.95] viewport margin.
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
                float step = Mathf.Clamp(_camDistance * (0.20f + worstMargin * 1.4f), 0.35f, 3.0f);
                _camDistance = Mathf.Min(_camMaxDistance, _camDistance + step);
                _camTarget = Vector3.Lerp(_camTarget, new Vector3(
                    Mathf.Clamp(live.center.x, -2.5f, 2.5f),
                    Mathf.Clamp(live.center.y, 1.0f, 3.5f),
                    Mathf.Clamp(live.center.z, 0.3f, 5.0f)), 0.25f);
                ApplyCameraTransform();
            }
        }

        private void ApplyCameraTransform()
        {
            _cam.transform.position = _camTarget + _camViewDir * _camDistance;
            _cam.transform.LookAt(_camTarget);
        }

        private ActiveVfxInstance SpawnVfx(VfxSpawn sp, Transform heroRoot, Transform dummyRoot, Transform fxContainer, ref int pinkCount)
        {
            var prefab = LoadVfxPrefab(sp.effectsContainerPath, sp.prefabName);
            if (prefab == null)
            {
                Debug.LogWarning("COLONG_VFX_MISSING " + sp.prefabName + " (" + sp.effectsContainerPath + ")");
                return null;
            }

            Transform actorRoot = (sp.targetActor == "target" || sp.targetActor == "click_ground") ? dummyRoot : heroRoot;
            Transform parentSocket = actorRoot;
            if (!string.IsNullOrEmpty(sp.parentPath))
            {
                var found = FindBoneByPathOrLeaf(actorRoot, sp.parentPath);
                if (found != null) parentSocket = found;
            }

            var go = UnityEngine.Object.Instantiate(prefab);
            go.name = "FX_" + sp.prefabName;

            Vector3 lpos = ToVec3(sp.localPos, Vector3.zero);
            Quaternion lrot = ToQuat(sp.localQuat, sp.localEuler);
            Vector3 lscl = ToVec3(sp.localScale, Vector3.one);

            Vector3 nativeScale = go.transform.localScale;
            if (sp.ignoreParentRotation)
            {
                go.transform.SetParent(fxContainer, false);
                go.transform.position = parentSocket.position + lpos;
                go.transform.rotation = lrot;
                go.transform.localScale = Vector3.Scale(nativeScale, lscl);
            }
            else
            {
                go.transform.SetParent(parentSocket, false);
                go.transform.localPosition = lpos;
                go.transform.localRotation = lrot;
                go.transform.localScale = Vector3.Scale(nativeScale, lscl);
            }

            foreach (var smr in go.GetComponentsInChildren<SkinnedMeshRenderer>(true))
            {
                if (smr != null) smr.updateWhenOffscreen = true;
            }

            DisablePhysics(go);
            pinkCount += FixCoLongVfxHierarchy(go, skipOpaqueWeaponMeshes: false);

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

            return new ActiveVfxInstance
            {
                spec = sp,
                go = go,
                followTarget = parentSocket,
                directors = directors,
                freeAnimators = freeAnims.ToArray(),
                legacyAnims = legacyAnims,
                particles = particles,
                renderers = renderers,
                psStarted = new bool[particles.Length],
                ended = false,
            };
        }

        private List<LoadedAnimTrack> PrepareClips(AnimTrack[] tracks)
        {
            var list = new List<LoadedAnimTrack>();
            if (tracks == null) return list;
            foreach (var tr in tracks)
            {
                if (tr == null) continue;
                var clip = LoadClip(tr.clipContainerPath, tr.clipName);
                if (clip == null) continue;
                list.Add(new LoadedAnimTrack
                {
                    clip = clip,
                    start = tr.start,
                    duration = tr.duration > 0.01f ? tr.duration : clip.length,
                    clipIn = tr.clipIn,
                    speed = tr.speed > 0.01f ? tr.speed : 1f,
                    loop = tr.loop != 0 || clip.isLooping,
                });
            }
            list.Sort((a, b) => a.start.CompareTo(b.start));
            return list;
        }
    }

    private class LoadedAnimTrack
    {
        public AnimationClip clip;
        public float start;
        public float duration;
        public float clipIn;
        public float speed;
        public bool loop;
    }

    private class TimelineAnimDriver
    {
        private readonly Animator _anim;
        private readonly List<LoadedAnimTrack> _tracks;
        private readonly AnimationClip _fallback;
        private readonly string _tag;
        private PlayableGraph _graph;
        private AnimationClipPlayable _playable;
        private AnimationClip _currentClip;

        public TimelineAnimDriver(Animator anim, List<LoadedAnimTrack> tracks, AnimationClip fallback, string tag)
        {
            _anim = anim;
            _tracks = tracks;
            _fallback = fallback;
            _tag = tag;
        }

        public void EvaluateAt(float t)
        {
            LoadedAnimTrack active = null;
            for (int i = 0; i < _tracks.Count; i++)
            {
                var tr = _tracks[i];
                if (t >= tr.start - 0.0001f && t <= tr.start + tr.duration + 0.0001f)
                {
                    active = tr;
                }
            }

            AnimationClip clip = null;
            float sampleT = 0f;
            if (active != null)
            {
                clip = active.clip;
                float local = (t - active.start) * active.speed + active.clipIn;
                if (active.loop && clip.length > 0.01f) sampleT = Mathf.Repeat(local, clip.length);
                else sampleT = Mathf.Clamp(local, 0f, clip.length);
            }
            else if (_tracks.Count > 0 && t > _tracks[_tracks.Count - 1].start)
            {
                var last = _tracks[_tracks.Count - 1];
                clip = last.clip;
                sampleT = Mathf.Clamp((last.duration * last.speed) + last.clipIn, 0f, clip.length);
            }
            else if (_fallback != null)
            {
                clip = _fallback;
                sampleT = clip.length > 0.01f ? Mathf.Repeat(t, clip.length) : 0f;
            }

            if (clip == null) return;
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
    // Zero-Pink Co Long VFX Shader Remapper (Built-in Render Pipeline)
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

    private static bool IsBrokenShader(Shader s)
    {
        return s == null || !s.isSupported
            || s.name.IndexOf("Error", StringComparison.OrdinalIgnoreCase) >= 0
            || s.name.IndexOf("InternalError", StringComparison.OrdinalIgnoreCase) >= 0;
    }

    private static Material RemapSingleVfxMaterial(
        Material src, Shader shAdd, Shader shAlpha, Shader shMul, Shader shStd, out bool hideMat, ref int pinkFallback)
    {
        hideMat = false;
        if (src == null) return null;
        string sname = src.shader != null ? src.shader.name : "";
        string sl = sname.ToLowerInvariant();

        // 1. Hide pure GrabPass / DepthMask / Screen-Space distortion layers.
        bool isPureDistort =
            sl == "kriptofx/rfx4/distortionparticles" ||
            sl.Contains("gaph custom shader/distortion") ||
            sl.Contains("xffect/displacement") ||
            sl.Contains("decal/depthmask") ||
            sl.Contains("rouge_stealth") ||
            sl.Contains("refraction") ||
            sl.Contains("radiablur") ||
            sl == "ky/distortion";
        if (isPureDistort) { hideMat = true; return src; }

        if (sl == "kriptofx/rfx4/distortionparticlesadditive" &&
            (!src.HasProperty("_MainTex") || src.GetTexture("_MainTex") == null))
        {
            hideMat = true;
            return src;
        }

        var dst = new Material(src);

        // 2. Native Unity built-in shaders: re-bind cleanly + HDR-compress tint.
        bool isBuiltin =
            sname.StartsWith("Legacy Shaders/", StringComparison.Ordinal) ||
            sname == "Standard" ||
            sname.StartsWith("Particles/Standard", StringComparison.Ordinal) ||
            sname == "Unlit/Transparent" ||
            sname == "Sprites/Default";
        if (isBuiltin)
        {
            var live = Shader.Find(sname);
            if (!IsBrokenShader(live))
            {
                dst.shader = live;
            }
            else
            {
                // Remap unsupported legacy built-in variants cleanly without magenta error.
                dst.shader = sl.Contains("multiply") ? shMul : (sl.Contains("alpha") ? shAlpha : shAdd);
            }
            if (dst.HasProperty("_TintColor")) dst.SetColor("_TintColor", CompressHdr(dst.GetColor("_TintColor")));
            if (dst.HasProperty("_Color")) dst.SetColor("_Color", CompressHdr(dst.GetColor("_Color")));
            if (IsBrokenShader(dst.shader)) { dst.shader = shAdd; pinkFallback++; }
            return dst;
        }

        // 3. Afterimage Ghost Trails ("Invisibility" / GhostTrail / Rim aura)
        if (sl == "invisibility" || sl.Contains("ghosttrail") || sl.Contains("edge_rim"))
        {
            dst.shader = shAdd;
            Color rim = src.HasProperty("_RimColor") ? src.GetColor("_RimColor")
                : (src.HasProperty("_Color") ? src.GetColor("_Color") : new Color(0.7f, 0.8f, 1f, 1f));
            dst.SetTexture("_MainTex", Texture2D.whiteTexture);
            dst.SetColor("_TintColor", CompressHdr(new Color(rim.r * 0.45f, rim.g * 0.45f, rim.b * 0.45f, 0.30f)));
            return dst;
        }

        // 4. Lit 3D Props (Rocks, Debris, Bells, Weapons, Lotus, Trees)
        bool isLitProp =
            sl.Contains("heluo/standardwithdithering") ||
            sl.Contains("standardroughness") ||
            sl.Contains("dissolve/dissolve_co") ||
            sl.Contains("dissolveburn") ||
            sl.Contains("boxophobic/") ||
            sl.Contains("character/hair") ||
            sl.Contains("nature/speedtree");
        if (isLitProp)
        {
            dst.shader = shStd;
            var mainTex = PickTex(src, out var sc, out var of, "_MainTex", "_MainAlbedoTex", "_Albedo", "_BaseMap");
            var bumpTex = PickTex(src, out _, out _, "_BumpMap", "_Normal", "_MainNormalTex");
            if (mainTex != null) { dst.SetTexture("_MainTex", mainTex); dst.SetTextureScale("_MainTex", sc); dst.SetTextureOffset("_MainTex", of); }
            if (bumpTex != null) { dst.SetTexture("_BumpMap", bumpTex); dst.EnableKeyword("_NORMALMAP"); }
            Color col = src.HasProperty("_Color") ? src.GetColor("_Color")
                      : (src.HasProperty("_MainColor") ? src.GetColor("_MainColor") : Color.white);
            dst.SetColor("_Color", col);
            if (sl.Contains("cutoff") || sl.Contains("alphatest") || sl.Contains("treeleaf"))
            {
                dst.SetFloat("_Mode", 1f);
                dst.EnableKeyword("_ALPHATEST_ON");
                dst.SetFloat("_Cutoff", src.HasProperty("_Cutoff") ? Mathf.Max(0.25f, src.GetFloat("_Cutoff")) : 0.45f);
                dst.renderQueue = 2450;
            }
            if (src.HasProperty("_EmissiveColor"))
            {
                float ei = src.HasProperty("_EmissiveInten") ? src.GetFloat("_EmissiveInten") : 0.3f;
                Color ec = src.GetColor("_EmissiveColor") * Mathf.Clamp(ei, 0f, 1.5f);
                if (ec.maxColorComponent > 0.05f) { dst.EnableKeyword("_EMISSION"); dst.SetColor("_EmissionColor", CompressHdr(ec)); }
            }
            if (IsBrokenShader(dst.shader)) { dst.shader = shAdd; pinkFallback++; }
            return dst;
        }

        // 5. Glass / Ice / Water 3D Shards
        if (sl.Contains("simpleglass") || sl.Contains("watersurface") || sl.Contains("liquidbottle"))
        {
            dst.shader = shStd;
            var mainTex = PickTex(src, out var sc, out var of, "_MainTex");
            if (mainTex != null) { dst.SetTexture("_MainTex", mainTex); dst.SetTextureScale("_MainTex", sc); dst.SetTextureOffset("_MainTex", of); }
            Color mc = src.HasProperty("_MainColor") ? src.GetColor("_MainColor") : new Color(0.75f, 0.92f, 1f, 0.55f);
            mc.a = Mathf.Clamp(mc.a * 0.6f, 0.35f, 0.72f);
            dst.SetColor("_Color", mc);
            dst.SetFloat("_Mode", 3f);
            dst.SetInt("_SrcBlend", (int)UnityEngine.Rendering.BlendMode.One);
            dst.SetInt("_DstBlend", (int)UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha);
            dst.SetInt("_ZWrite", 0);
            dst.EnableKeyword("_ALPHAPREMULTIPLY_ON");
            dst.SetFloat("_Glossiness", 0.85f);
            dst.renderQueue = 3000;
            if (src.HasProperty("_RimColor")) { dst.EnableKeyword("_EMISSION"); dst.SetColor("_EmissionColor", CompressHdr(src.GetColor("_RimColor") * 0.4f)); }
            return dst;
        }

        // 6. All Particle / Slash / Shockwave / Trail / Blood / Decal VFX Shaders
        var tex = PickTex(src, out var tsc, out var tof,
            "_MainTex", "_MainTexture", "_Main_Tex", "_BaseMap", "_Diffuse", "_baseTex", "_FireTexture", "_EmissionTex", "_ShadowTex", "_Noise", "_Mask");

        bool useAdd =
            src.IsKeywordEnabled("BlendAdd") ||
            (src.HasProperty("DstMode") && Mathf.Approximately(src.GetFloat("DstMode"), 1f)) ||
            (src.HasProperty("_DstBlend") && Mathf.Approximately(src.GetFloat("_DstBlend"), 1f)) ||
            sl.Contains("additive") ||
            sl.Contains("add_centerglow") ||
            sl.Contains("lightning") ||
            sl.Contains("glowadditive") ||
            sl.Contains("swordslash") ||
            sl.Contains("shockwave") ||
            sl.Contains("hovl/particles/scroll") ||
            sl.Contains("daoguang_rongjie") ||
            sl.Contains("suiboli") ||
            sl.Contains("curveparticle") ||
            sl.Contains("worldmask") ||
            sl.Contains("distortmask");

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

        Color tint;
        if (sl.Contains("daoguang_rongjie") && src.HasProperty("_3_color"))
        {
            Color c3 = src.GetColor("_3_color");
            tint = new Color(c3.r * 0.55f, c3.g * 0.55f, c3.b * 0.55f, Mathf.Clamp01(c3.a));
        }
        else if (sl.Contains("fxville blood"))
        {
            Color bc = src.HasProperty("_BaseColor") ? src.GetColor("_BaseColor") : Color.white;
            tint = new Color(bc.r * 0.5f, bc.g * 0.5f, bc.b * 0.5f, bc.a);
        }
        else if (src.HasProperty("_TintColor"))
        {
            tint = src.GetColor("_TintColor");
        }
        else if (src.HasProperty("_Maincolor"))
        {
            Color mc = src.GetColor("_Maincolor");
            tint = new Color(mc.r * 0.5f, mc.g * 0.5f, mc.b * 0.5f, mc.a);
        }
        else if (src.HasProperty("_DiffuseColor"))
        {
            Color dc = src.GetColor("_DiffuseColor");
            tint = new Color(dc.r * 0.5f, dc.g * 0.5f, dc.b * 0.5f, dc.a);
        }
        else if (src.HasProperty("_Color"))
        {
            Color c = src.GetColor("_Color");
            tint = new Color(c.r * 0.5f, c.g * 0.5f, c.b * 0.5f, c.a);
        }
        else
        {
            tint = new Color(0.5f, 0.5f, 0.5f, 0.5f);
        }

        if (useAdd && src.HasProperty("_Emission"))
        {
            float em = src.GetFloat("_Emission");
            if (em > 1.2f)
            {
                float boost = Mathf.Clamp(Mathf.Log(em + 1f, 3f), 1.0f, 1.8f);
                tint = new Color(tint.r * boost, tint.g * boost, tint.b * boost, tint.a);
            }
        }
        dst.SetColor("_TintColor", CompressHdr(tint));

        // Fail-closed guard: never permit an unsupported/error shader.
        if (IsBrokenShader(dst.shader))
        {
            dst.shader = shAdd;
            pinkFallback++;
        }
        return dst;
    }

    private static int FixCoLongVfxHierarchy(GameObject root, bool skipOpaqueWeaponMeshes)
    {
        var shAdd = Shader.Find("Legacy Shaders/Particles/Additive");
        var shAlpha = Shader.Find("Legacy Shaders/Particles/Alpha Blended");
        var shMul = Shader.Find("Legacy Shaders/Particles/Multiply");
        var shStd = Shader.Find("Standard");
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
            if (skipOpaqueWeaponMeshes && !(r is ParticleSystemRenderer) && !(r is TrailRenderer) && !(r is LineRenderer))
                continue;
            var mats = r.sharedMaterials;
            bool allHidden = mats.Length > 0;
            var outMats = new Material[mats.Length];

            for (int i = 0; i < mats.Length; i++)
            {
                var fixedMat = RemapSingleVfxMaterial(mats[i], shAdd, shAlpha, shMul, shStd, out bool hide, ref pinkFallback);
                outMats[i] = fixedMat;
                if (!hide && fixedMat != null) allHidden = false;
            }

            if (allHidden) r.enabled = false;
            else r.sharedMaterials = outMats;

            if (r is ParticleSystemRenderer psr && psr.trailMaterial != null)
            {
                var tm = RemapSingleVfxMaterial(psr.trailMaterial, shAdd, shAlpha, shMul, shStd, out bool hideTrail, ref pinkFallback);
                if (hideTrail) psr.trailMaterial = null;
                else if (tm != null) psr.trailMaterial = tm;
            }
        }
        return pinkFallback;
    }

    // -------------------------------------------------------------------------
    // Helpers (Bone socket lookup, Vector/Quat parsing, ClothChainSim)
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
        var direct = root.Find(path);
        if (direct != null) return direct;
        string leaf = path.Contains("/") ? path.Substring(path.LastIndexOf('/') + 1) : path;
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

    private static Quaternion ToQuat(float[] quat, float[] euler)
    {
        if (quat != null && quat.Length >= 4)
        {
            var q = new Quaternion(quat[0], quat[1], quat[2], quat[3]);
            if (q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w > 1e-6f) return Quaternion.Normalize(q);
        }
        if (euler != null && euler.Length >= 3) return Quaternion.Euler(euler[0], euler[1], euler[2]);
        return Quaternion.identity;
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
