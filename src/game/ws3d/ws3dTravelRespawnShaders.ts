// Pure WebGL2 HDR shaders and instanced quad buffer builders for Hero particle disintegration,
// particle convergence reform, and departure swirl (toneMapped: false, AdditiveBlending, depthWrite: false).

import * as THREE from 'three'

export interface InstancedParticleBuffers {
  readonly geometry: THREE.InstancedBufferGeometry
  readonly offsetArr: Float32Array
  readonly velArr: Float32Array | null
  readonly colorArr: Float32Array
  readonly paramsArr: Float32Array
  readonly offsetAttr: THREE.InstancedBufferAttribute
  readonly velAttr: THREE.InstancedBufferAttribute | null
  readonly colorAttr: THREE.InstancedBufferAttribute
  readonly paramsAttr: THREE.InstancedBufferAttribute
}

export const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

export const CONTOUR_RING_FRAG = /* glsl */ `
uniform float uTime, uOpacity, uHdr, uMode;
uniform vec3 uColorInner, uColorOuter;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);
  float mask = 0.0;
  float coreMix = 0.0;
  if (uMode < 0.5) {
    float qStep = floor(uTime * 24.0);
    float band = exp(-pow((r - 0.82) / 0.075, 2.0));
    float core = exp(-pow((r - 0.82) / 0.026, 2.0));
    float tick = 0.68 + 0.32 * step(0.15, sin(ang * 18.0 + qStep * 0.7));
    float innerHalo = smoothstep(0.86, 0.36, r) * 0.16;
    mask = clamp(band * tick * 0.96 + innerHalo, 0.0, 1.0);
    coreMix = clamp(core * 0.92 + 0.14, 0.0, 1.0);
  } else if (uMode < 1.5) {
    float wave = exp(-pow((r - 0.80) / 0.068, 2.0));
    float edge = exp(-pow((r - 0.82) / 0.024, 2.0));
    float wake = smoothstep(0.82, 0.42, r) * 0.22;
    mask = clamp(wave * 0.94 + wake, 0.0, 1.0);
    coreMix = clamp(edge * 0.9 + 0.12, 0.0, 1.0);
  } else if (uMode < 2.5) {
    float soft = exp(-r * r * 3.8) * 0.55;
    float rim = exp(-pow((r - 0.72) / 0.08, 2.0)) * 0.48;
    float shimmer = 0.84 + 0.16 * sin(ang * 6.0 - uTime * 4.5);
    mask = clamp((soft + rim) * shimmer, 0.0, 1.0) * smoothstep(1.0, 0.84, r);
    coreMix = clamp(rim * 0.65 + soft * 0.5, 0.0, 1.0);
  } else {
    float outerR = exp(-pow((r - 0.84) / 0.045, 2.0));
    float innerR = exp(-pow((r - 0.56) / 0.028, 2.0)) * 0.62;
    float dash = smoothstep(0.05, 0.32, sin(ang * 12.0));
    float spoke = smoothstep(0.76, 0.98, cos(ang * 8.0)) * smoothstep(0.54, 0.60, r) * smoothstep(0.88, 0.81, r) * 0.52;
    mask = clamp(outerR * (0.45 + 0.55 * dash) + innerR + spoke, 0.0, 1.0);
    coreMix = clamp(outerR * 0.8 + innerR * 0.4, 0.0, 1.0);
  }
  float alpha = mask * uOpacity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(mix(uColorOuter, uColorInner, coreMix) * uHdr, alpha);
}`

export const CORE_FLASH_VERT = /* glsl */ `
uniform float uSizeM;
uniform float uViewZBias;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 centerView = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  centerView.z += uViewZBias;
  centerView.xy += position.xy * uSizeM;
  gl_Position = projectionMatrix * centerView;
}`

export const CORE_FLASH_FRAG = /* glsl */ `
uniform float uOpacity, uHdr;
uniform vec3 uColorCore, uColorEdge;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.98) discard;
  float core = exp(-r * r * 18.0);
  float halo = exp(-r * r * 5.2) * 0.38;
  float hArm = exp(-abs(p.y) * 16.0) * smoothstep(0.90, 0.05, abs(p.x));
  float vArm = exp(-abs(p.x) * 16.0) * smoothstep(0.90, 0.05, abs(p.y));
  float crossStar = max(hArm, vArm) * 0.72;
  float edgeFade = smoothstep(0.96, 0.68, r);
  float mask = clamp(core + halo + crossStar, 0.0, 1.0) * edgeFade;
  float alpha = mask * uOpacity;
  if (alpha < 0.004) discard;
  vec3 col = mix(uColorEdge, uColorCore, clamp(core + crossStar * 0.45, 0.0, 1.0));
  gl_FragColor = vec4(col * uHdr, alpha);
}`

export const PIXEL_MOTE_VERT = /* glsl */ `
attribute vec3 aOffset;
attribute vec3 aVel;
attribute vec3 aColor;
attribute vec4 aParams;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
varying float vStretch;
void main() {
  vUv = uv;
  vColor = aColor;
  vAlpha = aParams.y;
  vStretch = aParams.z;
  float sizeM = aParams.x;
  if (vAlpha <= 0.004 || sizeM <= 1e-4) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 centerView = modelViewMatrix * vec4(aOffset, 1.0);
  centerView.z += aParams.w;
  if (vStretch > 0.05) {
    vec3 velView = (modelViewMatrix * vec4(aVel, 0.0)).xyz;
    vec2 vs = velView.xy;
    float vl = length(vs);
    vec2 dir = vl > 1e-4 ? (vs / vl) : vec2(0.0, 1.0);
    vec2 perp = vec2(-dir.y, dir.x);
    float lenM = sizeM * (1.0 + vStretch);
    centerView.xy += perp * (position.x * sizeM) + dir * (position.y * lenM);
  } else {
    centerView.xy += position.xy * sizeM;
  }
  gl_Position = projectionMatrix * centerView;
}`

export const PIXEL_MOTE_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
varying float vStretch;
void main() {
  if (vAlpha <= 0.004) discard;
  vec2 p = (vUv - 0.5) * 2.0;
  float mask = 0.0;
  float coreBoost = 0.0;
  if (vStretch > 0.05) {
    float ax = abs(p.x);
    if (ax > 0.90 || abs(p.y) > 0.94) discard;
    float headBox = max(ax / 0.44, abs(p.y - 0.42) / 0.34);
    float head = 1.0 - smoothstep(0.62, 0.98, headBox);
    float tailX = 1.0 - smoothstep(0.16, 0.34, ax);
    float tailStep = p.y < 0.28 && p.y > -0.84 ? (p.y > -0.24 ? 0.58 : 0.28) : 0.0;
    float tail = tailX * tailStep * smoothstep(-0.88, -0.52, p.y);
    vec2 gp = vec2(p.x * 1.6, (p.y - 0.36) * 1.25);
    float glow = exp(-dot(gp, gp) * 5.6) * 0.32;
    mask = clamp(max(head, tail) + glow, 0.0, 1.0) * smoothstep(0.90, 0.68, ax) * smoothstep(0.94, 0.74, abs(p.y));
    coreBoost = head;
  } else {
    float box = max(abs(p.x), abs(p.y));
    if (box > 0.94) discard;
    float squareCore = 1.0 - smoothstep(0.36, 0.54, box);
    float halo = exp(-dot(p, p) * 6.8) * 0.34;
    mask = clamp(squareCore + halo, 0.0, 1.0) * smoothstep(0.94, 0.72, box);
    coreBoost = squareCore;
  }
  float alpha = mask * vAlpha;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(vColor * (0.64 + 0.44 * coreBoost), alpha);
}`

export const STREAK_VERT = /* glsl */ `
attribute vec3 aOffset;
attribute vec3 aVel;
attribute vec3 aColor;
attribute vec4 aParams;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vUv = uv;
  vColor = aColor;
  vAlpha = aParams.z;
  float widthM = aParams.x;
  float lengthM = aParams.y;
  if (vAlpha <= 0.004 || widthM <= 1e-4 || lengthM <= 1e-4) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 centerView = modelViewMatrix * vec4(aOffset, 1.0);
  centerView.z += aParams.w;
  vec3 velView = (modelViewMatrix * vec4(aVel, 0.0)).xyz;
  vec2 vs = velView.xy;
  float vl = length(vs);
  vec2 dir = vl > 1e-4 ? (vs / vl) : vec2(0.0, 1.0);
  vec2 perp = vec2(-dir.y, dir.x);
  centerView.xy += perp * (position.x * widthM) + dir * (position.y * lengthM);
  gl_Position = projectionMatrix * centerView;
}`

export const STREAK_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
void main() {
  if (vAlpha <= 0.004) discard;
  float px = abs((vUv.x - 0.5) * 2.0);
  if (px > 0.96) discard;
  float head = smoothstep(1.0, 0.76, vUv.y);
  float tail = pow(max(1e-4, vUv.y), 1.35);
  float coreX = exp(-pow(px / 0.34, 2.0));
  float mask = coreX * head * tail * smoothstep(0.96, 0.70, px);
  float alpha = mask * vAlpha;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(vColor * (0.75 + 0.55 * smoothstep(0.55, 0.92, vUv.y)), alpha);
}`

export const STAR_VERT = /* glsl */ `
attribute vec3 aOffset;
attribute vec3 aColor;
attribute vec4 aParams;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vUv = uv;
  vColor = aColor;
  vAlpha = aParams.y;
  float sizeM = aParams.x;
  if (vAlpha <= 0.004 || sizeM <= 1e-4) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 centerView = modelViewMatrix * vec4(aOffset, 1.0);
  centerView.z += aParams.w;
  float c = cos(aParams.z);
  float s = sin(aParams.z);
  vec2 rotPos = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * sizeM;
  centerView.xy += rotPos;
  gl_Position = projectionMatrix * centerView;
}`

export const STAR_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
void main() {
  if (vAlpha <= 0.004) discard;
  vec2 p = (vUv - 0.5) * 2.0;
  float ax = abs(p.x);
  float ay = abs(p.y);
  if (ax > 0.94 || ay > 0.94) discard;
  float hArm = (1.0 - smoothstep(0.06, 0.17, ay)) * smoothstep(0.92, 0.06, ax);
  float vArm = (1.0 - smoothstep(0.06, 0.17, ax)) * smoothstep(0.92, 0.06, ay);
  float diamond = 1.0 - smoothstep(0.14, 0.30, ax + ay);
  float mask = clamp(max(max(hArm, vArm) * 0.82, diamond), 0.0, 1.0);
  float alpha = mask * vAlpha;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(mix(vColor * 0.78, vec3(1.18, 1.24, 1.28), diamond * 0.62), alpha);
}`

export function createAdditiveShaderMat(
  vertexShader: string,
  fragmentShader: string,
  uniforms: Record<string, THREE.IUniform> = {},
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
}

export function createInstancedQuadBuffers(maxCount: number, withVel: boolean): InstancedParticleBuffers {
  const base = new THREE.PlaneGeometry(1, 1)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setIndex(base.getIndex())
  geometry.setAttribute('position', base.getAttribute('position'))
  geometry.setAttribute('uv', base.getAttribute('uv'))
  base.dispose()

  const offsetArr = new Float32Array(maxCount * 3)
  const velArr = withVel ? new Float32Array(maxCount * 3) : null
  const colorArr = new Float32Array(maxCount * 3)
  const paramsArr = new Float32Array(maxCount * 4)

  const offsetAttr = new THREE.InstancedBufferAttribute(offsetArr, 3)
  offsetAttr.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('aOffset', offsetAttr)

  let velAttr: THREE.InstancedBufferAttribute | null = null
  if (velArr) {
    velAttr = new THREE.InstancedBufferAttribute(velArr, 3)
    velAttr.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aVel', velAttr)
  }

  const colorAttr = new THREE.InstancedBufferAttribute(colorArr, 3)
  colorAttr.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('aColor', colorAttr)

  const paramsAttr = new THREE.InstancedBufferAttribute(paramsArr, 4)
  paramsAttr.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('aParams', paramsAttr)
  geometry.instanceCount = 1

  return { geometry, offsetArr, velArr, colorArr, paramsArr, offsetAttr, velAttr, colorAttr, paramsAttr }
}

export function commitInstancedMesh(
  mesh: THREE.Mesh,
  buf: InstancedParticleBuffers,
  written: number,
): void {
  mesh.visible = written > 0
  if (written <= 0) {
    buf.geometry.instanceCount = 1
    buf.paramsArr[1] = 0
    buf.paramsArr[2] = 0
    buf.paramsAttr.needsUpdate = true
    return
  }
  buf.geometry.instanceCount = written
  buf.offsetAttr.needsUpdate = true
  if (buf.velAttr) buf.velAttr.needsUpdate = true
  buf.colorAttr.needsUpdate = true
  buf.paramsAttr.needsUpdate = true
}
