---
name: hd2d-combat-vfx-director
description: Permanent HD-2D Wuxia combat animation & VFX quality gate for Hiep Khach Hanh (`rng-vfx` + `pixelfx` + hero-density pixel baking). Use for ALL combat skill VFX, Overhead Vo Y spirit weapons, slashes, impacts, and agile afterimages.
---

# HD-2D Combat VFX & Vo Y Animation Director (`Hiep Khach Hanh`)

Combine **`rng-vfx`** (composition, silhouette, weight, contrast, erosion, stepped timing) and **`pixelfx`** (zero-image procedural two-buffer pixel art with custom Wuxia ramps) with HKH's Rig2D hero pixel standard (`31.36 px/m`).

## Non-Negotiable Visual Laws

1. **Zero Programmer-Art GLSL Clipart:** NEVER hand-code GLSL SDF fingers/hands/tubes (`sdCapsule2d`), untextured smooth plastic 3D weapon prisms, or parametric bottle silhouettes.
2. **Real Asset / Pixel-Baked Vo Y Sprites (`12-16 FPS` Stepped):**
   - Overhead `[1] Auto` **Vo Y** spirit weapons MUST be crisp pixel-art flipbooks (`NearestFilter`, quantized Wuxia ramp, `1px` dark sumi-ink `#141b26` sel-out outline) baked from real Co Long 3D weapon GLBs (`wp2005a_sword`, `wp3001a_saber`, `wp4002a_staff`, etc.) or pixel-snapped sprite sheets, NOT smooth GLSL meshes.
   - Choreograph every Vo Y sprite with **anticipation wind-up -> snapped cleave with pixel smear fan + cross-glint -> 1-frame impact hold -> ordered ink/ember tail dissolve** (zero uniform fade-out, zero linear cosine wobbles).
3. **Strict Spatial & Hierarchy Separation:**
   - **Overhead Vo Y** anchors centered above the hero's head (`X = heroWx, Y = heroY + 2.15m, Z = heroWz`). Never stack an extra slash ring mesh around the overhead weapon.
   - **Hero nameplate** sits high and clear (`labelOffsetY = 3.10m`) so overhead Vo Y never clips name text.
   - **Hero hand weapon** is hidden/sheathed during calm `[1] Auto` Vo Y stances so hand weapons never fight the overhead spirit weapon.
   - **Forward combat slashes/impacts/ripples** fire in front of the hero toward the target using `NearestFilter` WebP flipbooks in `public/assets/hd2d/fx/` (registered in `fx-manifest.json`), NOT opaque solid-alpha curved sheets (`NormalBlending` alpha floor forbidden) and NOT `public/assets/ws3d/vfx/` (near its `7.5 MB` budget cap).
4. **Real Pixel-Art Afterimages (Zero Floating Capsules):**
   - Agile dash mirages (`Lang Ba Vi Bo`, etc.) MUST spawn real modular Rig2D afterimages via `Ws3dRig2dAfterimagePool` grounded cleanly at `wy = groundHeightFn(wx, wz)` (never double-lifted by geometry + spawn Y offsets).
5. **Mandatory Self-Critique + Live 16 FPS GIF Gate Before User Review:**
   - Inspect both zoomed **contact sheets** of raw flipbooks AND live captured **16 FPS WebGL2 GIFs + sequential frame-strips** via `read_file` before reporting completion.
   - Keep `ws3dSkillPreviewDriver.ts` aim/dash/kite facing true (no backwards moonwalks or locked yaw angles).
