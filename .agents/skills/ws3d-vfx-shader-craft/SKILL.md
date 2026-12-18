---
name: ws3d-vfx-shader-craft
description: WebGL2/Three.js VFX shader craft and HDR ribbon engineering rules for Hiep Khach Hanh's Ws3dPostPipeline (HalfFloatType HDR, UnrealBloomPass threshold 1.0, samples 0 no-MSAA, 23.09 deg telephoto camera). Use whenever authoring or refactoring 3D shaders, trails, electric arcs, spells, or wayfinding VFX in src/game/ws3d/.
---

# WS3D VFX Shader Craft (`Hiep Khach Hanh`)

Actionable WebGL2 / Three.js r187 VFX engineering standards adapted to HKH's rendering pipeline (`src/game/ws3d/ws3dPostPipeline.ts`, `src/game/ws3d/ws3dHostInput.ts`).

Distilled from:
- `majidmanzarpour/threejs-game-skills` (`skills/threejs-aaa-vfx-builder/` — `VfxGeometry.ts:320-447` `createLightningStrip` [`DynamicDrawUsage`, `Math.floor(t * 24)` stepped arcs, camera-facing `crossVectors`], `VfxShaders.ts:215-295` `createEnergyRibbonMaterial`; plus `skills/threejs-game-ui-designer/`)
- `CloudAI-X/threejs-skills` (`skills/threejs-postprocessing/SKILL.md`, `threejs-shaders`, `threejs-performance`)

---

## 0. HKH Pipeline Baseline (Fixed Engine Facts)

| Parameter | HKH Value | Source |
|---|---|---|
| HDR Target | `THREE.HalfFloatType`, **`samples: 0`** (no MSAA; WebGL2 `DepthTexture` attached) | `ws3dPostPipeline.ts` |
| Pass Order | `RenderPass` -> `UnrealBloomPass(halfRes, strength=0.50, radius=0.44, threshold=1.0)` -> `OpticalBokehDofPass` (WS grading + 24m fog) -> `OutputPass` (ACES + sRGB) | `ws3dPostPipeline.ts` |
| Telephoto Camera | `WS3D_CAMERA_FOV_DEG = 23.09`, elevation `20.6 deg`, nominal distance `32.6 m`, `focusY = 1.15 m` | `ws3dHostInput.ts` |

---

## 1. Tone Mapping & Color Space Contract (`toneMapped: false`)

- **ALWAYS** set `toneMapped: false` on HDR VFX `ShaderMaterial`s rendered into `Ws3dPostPipeline`.
- **NEVER** emit `#include <tonemapping_fragment>` or `#include <colorspace_fragment>` inside scene VFX fragment shaders.
- **Why:** `EffectComposer` renders the scene into linear `HalfFloatType`, runs `UnrealBloomPass` and `OpticalBokehDofPass` in linear HDR, and delegates ACES tone mapping + sRGB conversion once to `OutputPass`. Tone mapping inside a VFX shader clamps HDR below `1.0`, kills selective bloom, and double-curves colors.

```ts
const mat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  toneMapped: false,
  uniforms: { /* ... */ },
  vertexShader,
  fragmentShader,
})
```

---

## 2. Selective HDR Bloom Thresholding (`threshold = 1.0`)

`UnrealBloomPass` extracts pixels whose linear RGB exceeds `1.0`. Treat `1.0` as a strict visual design boundary:

- **Ethereal / Resting Glows (`0%` bloom):** Keep ambient ribbons, silk filaments, wind wisps, and idle auras strictly `< 1.0` linear RGB (typically `0.15 .. 0.55` additive energy).
- **Brief Electric / Impact Cores (`1.8 .. 2.4` HDR):** Push **only** the tight core (`exp(-edge * edge * 18.0)`) of fleeting electric flashes, blade tips, parry sparks, or hit peaks to `1.8 .. 2.4` linear HDR RGB.
- **Anti-pattern:** Driving wide halos (`exp(-edge * edge * 2.0)`) above `1.0` turns delicate ink/gold FX into bloated neon blobs under half-resolution bloom.

---

## 3. Anti-Aliased Screen-Consistent Hairlines on `samples: 0` Targets

With `samples: 0` (no MSAA) and a `23.09 deg` telephoto camera (`~54 px/m` at `720p`, `32.6m`):

1. **Camera-Facing Extrusion (never flat ground ribbons for hairlines):**
   Compute view vector `toCam = (sin(yaw)*cos(20.6 deg), sin(20.6 deg), cos(yaw)*cos(20.6 deg))` and extrude perpendicular to the 3D segment tangent:
   ```ts
   side.crossVectors(segTangent3D, toCam)
   if (side.lengthSq() > 1e-6) side.normalize()
   else side.set(-segTangent3D.z, 0, segTangent3D.x).normalize()
   ```
2. **Screen-Consistent Half-Width:**
   Scale half-width from approximated camera distance (`camPos = heroWorld + toCam * 32.6`):
   ```ts
   const hw = Math.max(0.042, Math.min(0.11, camDist * 0.00135))
   ```
3. **Terrain Clearance for Tilted Strips:**
   Because camera-facing strips tilt vertically (`|side.y| <= 0.94`), clamp strip center height to `cy >= groundHeight + Math.max(0.12, hw * 1.35)` so the bottom edge never Z-fights or clips terrain/fences.
4. **Derivative Anti-Aliasing (`fwidth`):**
   WebGL2 provides `fwidth()` natively. Pair a tight Gaussian core with `fwidth(vUv.y)` smoothing so razor lines stay a crisp `~1.6-2.2 px` without scanline dropout:
   ```glsl
   float fw = clamp(fwidth(vUv.y) * 2.0, 0.02, 0.75);
   float coreGauss = exp(-edge * edge * 18.0);
   float aaCore = 1.0 - smoothstep(0.05, max(0.24, fw * 1.35), edge);
   float core = clamp(coreGauss * 0.55 + aaCore * 0.45, 0.0, 1.0);
   ```

---

## 4. 24fps Stepped Electric Micro-Arcs & Asymmetric Pulses

Distilled from `VfxGeometry.ts:320-447` (`createLightningStrip`) and `VfxShaders.ts:215-295` (`createEnergyRibbonMaterial`):

- **24fps Stepped Quantization:** Smooth continuous sine waves look like rubber noodles, not electricity. Quantize shader time via `float qStep = floor(uTime * 24.0);` to drive discrete micro-arc lateral jags (`+-0.22` UV inside the active spark head) and crisp crackle flicker (`0.75 + 0.55 * crackle`).
- **Asymmetric Wavefront -> Exponential Tail:** Real qi/electric surges have a sharp leading edge and a decaying wake:
  ```glsl
  float ahead = vDistM - uSparkDistM;
  float head = exp(-max(0.0, ahead) * 8.5);   // ~0.25m steep leading front
  float wake = exp(-max(0.0, -ahead) * 0.85); // ~1.8m exponential tail
  float sparkEnv = head * wake;
  ```
- **Zero-GC Dynamic Buffers:** Mark per-frame updated attributes (`position`, `aDistM`, `aLife`) with `attr.setUsage(THREE.DynamicDrawUsage)`. Reuse preallocated `Float32Array` buffers and scratch `THREE.Vector3` instances; never allocate in `update()`.

---

## 5. World-Meter Arc-Length Parameterization (`vDistM`, `remDistM`)

Never drive scrolling noise, spark velocity, or endpoint fades solely from stretched `0..1` `vUv.x` on variable-length trails:

- Write true cumulative world meters into `attribute float aDistM` -> `varying float vDistM`, alongside `uniform float uTotalLengthM`.
- Derive remaining distance `float remDistM = max(0.0, uTotalLengthM - vDistM);`.
- Author fades (`smoothstep(0.0, 0.18, vDistM) * smoothstep(0.0, 0.22, remDistM)`), noise frequencies (`cycles/m`), and travelling surge speeds (`m/s`) in meters so a 5m path and a 150m path read identically.
- For multi-segment wayfinding/ribbon paths, build the LUT with **centripetal Catmull-Rom (`alpha = 0.5`, `dt = sqrt(max(1e-4, chordDist))`)** and **chord-length-weighted sample distribution** so sharp corners next to long straightaways never overshoot into walls or starve terrain samples.

---

## 6. Visual Restraint, NaN-Safe GLSL & Performance Checklist

- **Zero Unrequested Clutter (`threejs-game-ui-designer`):** Never tack on unrequested floor rings, ground seals, vertical light pillars, cones, or blob mote clouds. One clean, purposeful mesh beats four noisy layers.
- **NaN-Safe GLSL & Math Guards:**
  - Guard every division: `max(denom, 1e-4)`.
  - Guard every `pow`: `pow(max(1e-4, x), p)`.
  - Guard every `normalize`/`cross`: check `lengthSq() > 1e-6` with explicit fallback.
  - Fade halo to `0.0` before quad boundary (`smoothstep(1.0, 0.82, edge)`) and `discard` sub-visible fragments (`< 0.004`) early.
- **Lifecycle & Verification (`threejs-performance`):**
  - Set `mesh.raycast = NOOP_RAYCAST` and `mesh.frustumCulled = false` on dynamic world-space strips.
  - Dispose every `BufferGeometry`, `ShaderMaterial`, and `DataTexture` in `dispose()`, remove `root` from parent, and delete dead exports so `knip` stays at `0`.
