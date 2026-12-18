// Pure 1:1 Co Long billboard shaders, constants, and VFX spawn recipes for Vo Mon Starter Fist (Tam Bo Quyen).
// Uses cel-shaded alpha for primary starbursts/rings (zero whiteout) plus crisp additive streaks.

export const STARTER_FIST_BILLBOARD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

export const STARTER_FIST_BILLBOARD_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uOpacity;
uniform vec2 uUvRepeat;
uniform vec2 uUvOffset;
uniform float uAdditive;
varying vec2 vUv;
void main() {
  vec4 tex = texture2D(uMap, vUv * uUvRepeat + uUvOffset);
  float mask = tex.a;
  float alpha = mask * uOpacity;
  if (alpha < 0.01) discard;
  vec3 rgb = tex.rgb * uColor * (uAdditive > 0.5 ? alpha : 1.0);
  gl_FragColor = vec4(rgb, uAdditive > 0.5 ? 1.0 : alpha);
}`

export const STARTER_FIST_PRESET_IDS = new Set([
  'colong_133_chinh_kich_l',
  'colong_133_chinh_kich_r',
  'colong_134_cau_quyen_r',
  'colong_134_cau_quyen_l',
  'colong_091_tan_phach_cast',
  'colong_091_tan_phach_hit2',
])

export const BASE_CLIP_BY_PRESET: Readonly<
  Record<string, { readonly clip: string; readonly sideSign: number; readonly defaultSec: number }>
> = {
  colong_133_chinh_kich_l: { clip: 'attack_dc_chinh_kich_l', sideSign: -1, defaultSec: 0.367 },
  colong_133_chinh_kich_r: { clip: 'attack_dc_chinh_kich_r', sideSign: 1, defaultSec: 0.367 },
  colong_134_cau_quyen_r: { clip: 'attack_dc_cau_quyen_r', sideSign: 1, defaultSec: 0.375 },
  colong_134_cau_quyen_l: { clip: 'attack_dc_cau_quyen_l', sideSign: -1, defaultSec: 0.375 },
  colong_091_tan_phach_cast: { clip: 'attack_dc_tan_phach_3', sideSign: 1, defaultSec: 0.667 },
}

export interface StarterFistBillboardSpec {
  readonly textureSlot: string
  readonly colorHex: number
  readonly hdrBoost: number
  readonly blendMode: 'additive' | 'alpha'
  readonly wx: number
  readonly wy: number
  readonly wz: number
  readonly scaleM: number
  readonly aspectW?: number
  readonly endScaleMult: number
  readonly opacity: number
  readonly ttlSec: number
  readonly rollRad?: number
  readonly spinRadPerSec?: number
  readonly cameraForwardBiasM?: number
  readonly vx?: number
  readonly vy?: number
  readonly vz?: number
  readonly gravity?: number
  readonly drag?: number
  readonly radialSpeedMps?: number
  readonly subUvRows?: number
  readonly subUvCols?: number
  readonly fixedRow?: number
  readonly startFrame?: number
  readonly frameCount?: number
}

export function resolveTargetChestPoint(
  heroWx: number,
  heroWz: number,
  endWx: number,
  endWz: number,
): { readonly wx: number; readonly wz: number } {
  const dx = heroWx - endWx
  const dz = heroWz - endWz
  const dist = Math.hypot(dx, dz)
  if (dist <= 0.45) {
    return { wx: endWx, wz: endWz }
  }
  const shift = 0.38 / dist
  return { wx: endWx + dx * shift, wz: endWz + dz * shift }
}

function buildShardBurst(
  wx: number, wy: number, wz: number, count: number, colors: readonly number[],
  gravity: number, ttlSec: number, speedBase: number, scaleBase: number,
): StarterFistBillboardSpec[] {
  const specs: StarterFistBillboardSpec[] = []
  for (let i = 0; i < count; i += 1) {
    const yaw = (i / count) * Math.PI * 2 + 0.35
    const horiz = (speedBase + (i % 3) * 0.65) * 0.85
    specs.push({
      textureSlot: 'tex_dc_flak_w', colorHex: colors[i % colors.length]!, hdrBoost: 1.0, blendMode: 'alpha',
      wx, wy: wy + ((i % 3) - 1) * 0.08, wz, scaleM: scaleBase + (i % 3) * 0.04, endScaleMult: 0.72,
      opacity: 0.96, ttlSec, rollRad: yaw, spinRadPerSec: (i % 2 === 0 ? 1 : -1) * (8 + (i % 3) * 2),
      cameraForwardBiasM: 0.36, vx: Math.cos(yaw) * horiz, vy: 1.6 + (i % 3) * 0.85, vz: Math.sin(yaw) * horiz,
      gravity, drag: 2.2,
    })
  }
  return specs
}

function buildRadialRays(
  wx: number, wy: number, wz: number, count: number, colors: readonly number[],
  aspectW: number, scaleBase: number, speedBase: number, ttlSec: number, rollOffset: number,
): StarterFistBillboardSpec[] {
  const specs: StarterFistBillboardSpec[] = []
  for (let i = 0; i < count; i += 1) {
    const angle = rollOffset + (i / count) * Math.PI * 2 + (i % 2 === 0 ? 0.12 : -0.14)
    specs.push({
      textureSlot: 'tex_dc_line_ray_w', colorHex: colors[i % colors.length]!, hdrBoost: 1.18, blendMode: 'additive',
      wx, wy, wz, scaleM: scaleBase + (i % 3) * 0.05, aspectW, endScaleMult: 0.82, opacity: 0.8,
      ttlSec, rollRad: angle, cameraForwardBiasM: 0.26, radialSpeedMps: speedBase + (i % 2) * 0.7, drag: 2.8,
    })
  }
  return specs
}

export function buildFootSmokeSpecs(
  heroWx: number, heroY: number, heroWz: number, rotRad: number,
  sideSign: number, scaleM: number, opacity: number,
): StarterFistBillboardSpec[] {
  const fwdX = Math.cos(rotRad)
  const fwdZ = Math.sin(rotRad)
  const sideX = -fwdZ
  const sideZ = fwdX
  return [
    { fwd: 0.45, side: 0.28 * sideSign, roll: 0.2, spin: 0.8 },
    { fwd: -0.25, side: -0.32 * sideSign, roll: -0.3, spin: -0.8 },
  ].map((off) => ({
    textureSlot: 'tex_fx_fog_dust_8x8', colorHex: 0xd8cbb8, hdrBoost: 1.05, blendMode: 'alpha',
    wx: heroWx + fwdX * off.fwd + sideX * off.side, wy: heroY + 0.18, wz: heroWz + fwdZ * off.fwd + sideZ * off.side,
    scaleM, endScaleMult: 1.55, opacity, ttlSec: 0.44, rollRad: off.roll, spinRadPerSec: off.spin,
    vy: 0.35, subUvRows: 8, subUvCols: 8, frameCount: 64,
  }))
}

export function buildChinhKich133PreSpecs(
  ix: number, endY: number, iz: number, rotRad: number, sideSign: number,
): StarterFistBillboardSpec[] {
  const chestY = endY + 1.18
  return [
    ...buildShardBurst(ix, chestY, iz, 7, [0x1c1917, 0x3b332c], -6.5, 0.34, 2.4, 0.22),
    ...buildRadialRays(ix, chestY, iz, 6, [0x32aee0, 0x1e96d4, 0x9ce4ff], 2.6, 0.28, 2.6, 0.22, rotRad * 0.25 + sideSign * 0.2),
    {
      textureSlot: 'tex_util_radial_glow', colorHex: 0xb8ebff, hdrBoost: 0.95, blendMode: 'additive',
      wx: ix, wy: chestY, wz: iz, scaleM: 0.52, endScaleMult: 1.18, opacity: 0.36, ttlSec: 0.16, cameraForwardBiasM: 0.24,
    },
  ]
}

export function buildChinhKich133StarburstSpecs(
  wx: number, endY: number, wz: number, sideSign: number,
): StarterFistBillboardSpec[] {
  const chestY = endY + 1.18
  return [
    {
      textureSlot: 'tex_hit_flashes_7x4', colorHex: 0xffd680, hdrBoost: 1.15, blendMode: 'alpha',
      wx, wy: chestY, wz, scaleM: 1.42, endScaleMult: 1.22, opacity: 0.92, ttlSec: 0.22,
      rollRad: sideSign * 0.25, cameraForwardBiasM: 0.3, subUvRows: 4, subUvCols: 7, fixedRow: sideSign < 0 ? 0 : 1,
    },
    {
      textureSlot: 'tex_vd_hit_shock_burst', colorHex: 0xffd590, hdrBoost: 1.05, blendMode: 'additive',
      wx, wy: chestY, wz, scaleM: 0.85, endScaleMult: 1.28, opacity: 0.48, ttlSec: 0.16,
      rollRad: -sideSign * 0.2, cameraForwardBiasM: 0.26,
    },
  ]
}

export function buildCauQuyen134PreSpecs(
  wx: number, endY: number, wz: number, rotRad: number,
): StarterFistBillboardSpec[] {
  const chestY = endY + 1.18
  return [
    ...buildRadialRays(wx, chestY, wz, 6, [0xd2e4f0, 0xffd28a], 2.7, 0.3, 2.8, 0.22, rotRad * 0.25),
    {
      textureSlot: 'tex_util_radial_glow', colorHex: 0xffebd2, hdrBoost: 0.95, blendMode: 'additive',
      wx, wy: chestY, wz, scaleM: 0.52, endScaleMult: 1.2, opacity: 0.36, ttlSec: 0.16, cameraForwardBiasM: 0.24,
    },
  ]
}

export function buildCauQuyen134StarburstSpecs(
  wx: number, endY: number, wz: number, rotRad: number, sideSign: number,
): StarterFistBillboardSpec[] {
  const chestY = endY + 1.18
  return [
    {
      textureSlot: 'tex_hit_flashes_7x4', colorHex: 0xffcc70, hdrBoost: 1.15, blendMode: 'alpha',
      wx, wy: chestY, wz, scaleM: 1.48, endScaleMult: 1.24, opacity: 0.92, ttlSec: 0.23,
      rollRad: sideSign * 0.22, cameraForwardBiasM: 0.3, subUvRows: 4, subUvCols: 7, fixedRow: sideSign > 0 ? 2 : 3,
    },
    {
      textureSlot: 'tex_vd_hit_shock_burst', colorHex: 0xffe2a8, hdrBoost: 1.05, blendMode: 'additive',
      wx, wy: chestY, wz, scaleM: 0.85, endScaleMult: 1.28, opacity: 0.48, ttlSec: 0.17, cameraForwardBiasM: 0.26,
    },
    {
      textureSlot: 'tex_fx_fog_dust_8x8', colorHex: 0xdfd5c8, hdrBoost: 1.05, blendMode: 'alpha',
      wx, wy: chestY + 0.05, wz, scaleM: 0.85, endScaleMult: 1.65, opacity: 0.62, ttlSec: 0.44,
      cameraForwardBiasM: 0.18, vx: Math.cos(rotRad) * 0.45, vy: 0.48, vz: Math.sin(rotRad) * 0.45,
      subUvRows: 8, subUvCols: 8, frameCount: 64,
    },
  ]
}

export function buildTanPhach091WindupSpecs(
  heroWx: number, heroY: number, heroWz: number, ttlSec: number,
): StarterFistBillboardSpec[] {
  return [
    {
      textureSlot: 'tex_dc_electric_absorb', colorHex: 0x2ee89c, hdrBoost: 1.22, blendMode: 'additive',
      wx: heroWx, wy: heroY + 0.95, wz: heroWz, scaleM: 1.05, endScaleMult: 0.82, opacity: 0.78, ttlSec,
      spinRadPerSec: 4.5, cameraForwardBiasM: 0.15, subUvRows: 4, subUvCols: 4, startFrame: 4, frameCount: 12,
    },
    {
      textureSlot: 'tex_dc_electric_absorb', colorHex: 0x2ee89c, hdrBoost: 1.22, blendMode: 'additive',
      wx: heroWx, wy: heroY + 0.95, wz: heroWz, scaleM: 0.98, endScaleMult: 0.82, opacity: 0.74, ttlSec,
      rollRad: 1.4, spinRadPerSec: -4.5, cameraForwardBiasM: 0.16, subUvRows: 4, subUvCols: 4, startFrame: 4, frameCount: 12,
    },
    {
      textureSlot: 'tex_kim_thunder_arc', colorHex: 0x22e894, hdrBoost: 1.25, blendMode: 'additive',
      wx: heroWx, wy: heroY + 0.85, wz: heroWz, scaleM: 0.92, aspectW: 1.6, endScaleMult: 1.08, opacity: 0.82,
      ttlSec: ttlSec * 0.92, rollRad: 0.45, spinRadPerSec: 3.2, cameraForwardBiasM: 0.18,
      subUvRows: 8, subUvCols: 8, frameCount: 58,
    },
    {
      textureSlot: 'tex_kim_thunder_arc', colorHex: 0x22e894, hdrBoost: 1.25, blendMode: 'additive',
      wx: heroWx, wy: heroY + 0.65, wz: heroWz, scaleM: 0.92, aspectW: 1.6, endScaleMult: 1.08, opacity: 0.8,
      ttlSec: ttlSec * 0.92, rollRad: -1.1, spinRadPerSec: -3.2, cameraForwardBiasM: 0.18,
      subUvRows: 8, subUvCols: 8, frameCount: 58,
    },
  ]
}

export function buildTanPhach091Hit1Specs(wx: number, endY: number, wz: number): StarterFistBillboardSpec[] {
  const chestY = endY + 1.18
  return [
    {
      textureSlot: 'tex_dc_shield_ring_w', colorHex: 0x9ce6ff, hdrBoost: 1.12, blendMode: 'alpha',
      wx, wy: chestY, wz, scaleM: 1.38, endScaleMult: 1.35, opacity: 0.8, ttlSec: 0.3,
      cameraForwardBiasM: 0.22, subUvRows: 8, subUvCols: 8, frameCount: 58,
    },
    {
      textureSlot: 'tex_dc_thunderball_w', colorHex: 0x2084ff, hdrBoost: 1.18, blendMode: 'additive',
      wx, wy: chestY, wz, scaleM: 0.98, endScaleMult: 1.24, opacity: 0.76, ttlSec: 0.34,
      spinRadPerSec: 5.5, cameraForwardBiasM: 0.28, subUvRows: 4, subUvCols: 4, frameCount: 16,
    },
    {
      textureSlot: 'tex_kim_thunder_arc', colorHex: 0x32b8ff, hdrBoost: 1.25, blendMode: 'additive',
      wx, wy: chestY, wz, scaleM: 1.0, aspectW: 1.7, endScaleMult: 1.18, opacity: 0.82, ttlSec: 0.28,
      rollRad: 0.55, cameraForwardBiasM: 0.29, subUvRows: 8, subUvCols: 8, frameCount: 58,
    },
    {
      textureSlot: 'tex_kim_thunder_arc', colorHex: 0x32b8ff, hdrBoost: 1.25, blendMode: 'additive',
      wx, wy: chestY, wz, scaleM: 1.0, aspectW: 1.7, endScaleMult: 1.18, opacity: 0.82, ttlSec: 0.28,
      rollRad: -1.05, cameraForwardBiasM: 0.29, subUvRows: 8, subUvCols: 8, frameCount: 58,
    },
    {
      textureSlot: 'tex_hit_flashes_7x4', colorHex: 0x5cc8ff, hdrBoost: 1.15, blendMode: 'alpha',
      wx, wy: chestY, wz, scaleM: 1.52, endScaleMult: 1.24, opacity: 0.92, ttlSec: 0.24,
      cameraForwardBiasM: 0.32, subUvRows: 4, subUvCols: 7, fixedRow: 0,
    },
    {
      textureSlot: 'tex_util_radial_glow', colorHex: 0x80c8ff, hdrBoost: 0.95, blendMode: 'additive',
      wx, wy: chestY, wz, scaleM: 0.78, endScaleMult: 1.18, opacity: 0.36, ttlSec: 0.18, cameraForwardBiasM: 0.24,
    },
    ...buildShardBurst(wx, chestY, wz, 5, [0x4e4032, 0x2b241e], -7.5, 0.38, 2.5, 0.24),
  ]
}

export function buildTanPhach091Hit2Specs(wx: number, endY: number, wz: number): StarterFistBillboardSpec[] {
  const chestY = endY + 1.18
  return [
    {
      textureSlot: 'tex_vd_hit_flashes_3x3', colorHex: 0x9be2ff, hdrBoost: 1.12, blendMode: 'alpha',
      wx, wy: chestY, wz, scaleM: 1.42, endScaleMult: 1.26, opacity: 0.78, ttlSec: 0.26,
      cameraForwardBiasM: 0.26, subUvRows: 3, subUvCols: 3, frameCount: 9,
    },
    {
      textureSlot: 'tex_fx_fog_dust_8x8', colorHex: 0xcddbe4, hdrBoost: 1.05, blendMode: 'alpha',
      wx, wy: chestY - 0.1, wz, scaleM: 1.05, endScaleMult: 1.6, opacity: 0.58, ttlSec: 0.45,
      cameraForwardBiasM: 0.18, vy: 0.45, subUvRows: 8, subUvCols: 8, frameCount: 64,
    },
    {
      textureSlot: 'tex_hit_flashes_7x4', colorHex: 0x62d0ff, hdrBoost: 1.15, blendMode: 'alpha',
      wx, wy: chestY, wz, scaleM: 1.68, endScaleMult: 1.28, opacity: 0.92, ttlSec: 0.26,
      cameraForwardBiasM: 0.34, subUvRows: 4, subUvCols: 7, fixedRow: 2,
    },
    {
      textureSlot: 'tex_vd_hit_shock_burst', colorHex: 0xa4d8ff, hdrBoost: 1.05, blendMode: 'additive',
      wx, wy: chestY, wz, scaleM: 1.08, endScaleMult: 1.26, opacity: 0.48, ttlSec: 0.2, cameraForwardBiasM: 0.27,
    },
    {
      textureSlot: 'tex_dc_shield_ring_w', colorHex: 0x6cd4ff, hdrBoost: 1.12, blendMode: 'alpha',
      wx, wy: chestY, wz, scaleM: 1.62, endScaleMult: 1.38, opacity: 0.8, ttlSec: 0.34,
      cameraForwardBiasM: 0.22, subUvRows: 8, subUvCols: 8, frameCount: 58,
    },
    {
      textureSlot: 'tex_dc_thunderball_w', colorHex: 0x1c7cff, hdrBoost: 1.18, blendMode: 'additive',
      wx, wy: chestY, wz, scaleM: 1.18, endScaleMult: 1.26, opacity: 0.76, ttlSec: 0.36,
      spinRadPerSec: -6.5, cameraForwardBiasM: 0.28, subUvRows: 4, subUvCols: 4, frameCount: 16,
    },
    ...buildRadialRays(wx, chestY, wz, 6, [0x2ca4ff, 0x8cd8ff], 2.8, 0.34, 3.4, 0.24, 0.15),
    ...buildShardBurst(wx, chestY, wz, 6, [0x4e4032, 0x2b241e], -7.5, 0.4, 2.8, 0.24),
  ]
}
