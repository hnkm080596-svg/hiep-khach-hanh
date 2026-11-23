// Canvas-backed actor billboard HUD plates, contact shadows, floating text, and Natal Spirit Weapon orb.

import * as THREE from 'three'
import type { ElementOrPhysical } from '@/core/contracts/combat'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import type { WorldNpcPlacementDef } from '@/core/world/WorldMapContract'

const ELEMENT_CSS: Readonly<Record<ElementOrPhysical, string>> = {
  metal: '#d48a14',
  wood: '#2bb66e',
  water: '#3794ff',
  fire: '#ef4d3d',
  earth: '#c77c2c',
  physical: '#e8dfc8',
}

const ELEMENT_SHORT_LABEL: Readonly<Record<string, string>> = {
  metal: 'Kim',
  wood: 'Moc',
  water: 'Thuy',
  fire: 'Hoa',
  earth: 'Tho',
}

const SPIRIT_WEAPON_HEX: Readonly<Record<string, number>> = {
  sword: 0x8be4ff,
  blade: 0xf49d4b,
  staff: 0x76e0a8,
  fan: 0xa2f2d8,
  seal: 0xf6d36b,
}

export function getElementHexNumber(element?: ElementOrPhysical | null): number {
  if (!element) return 0x4b7f6e
  const map: Readonly<Record<ElementOrPhysical, number>> = {
    metal: 0xd48a14,
    wood: 0x1e8e4e,
    water: 0x1d6fd1,
    fire: 0xd93226,
    earth: 0xa85e1e,
    physical: 0x4b7f6e,
  }
  return map[element] ?? 0x4b7f6e
}

export function elementHexToCss(colorHex: number): string {
  return `#${colorHex.toString(16).padStart(6, '0')}`
}

export function createContactShadowTexture(): THREE.Texture {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30)
      grad.addColorStop(0, 'rgba(10, 12, 16, 0.54)')
      grad.addColorStop(0.6, 'rgba(12, 14, 20, 0.26)')
      grad.addColorStop(1, 'rgba(12, 14, 20, 0.0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, 64, 64)
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.needsUpdate = true
      return tex
    }
  }
  const tex = new THREE.DataTexture(new Uint8Array([14, 16, 20, 140]), 1, 1, THREE.RGBAFormat)
  tex.needsUpdate = true
  return tex
}

export function createBillboardLabelCanvas(width = 256, height = 72): {
  readonly canvas: HTMLCanvasElement | null
  readonly texture: THREE.Texture
} {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.generateMipmaps = false
    return { canvas, texture }
  }
  const texture = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat)
  texture.needsUpdate = true
  return { canvas: null, texture }
}

export function makeFloatingTextTexture(text: string, colorHex: string, scaleFontPx: number): THREE.Texture {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 64
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.font = `bold ${scaleFontPx}px Consolas, "Noto Serif", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineWidth = 6
      ctx.strokeStyle = 'rgba(10, 10, 12, 0.96)'
      ctx.strokeText(text, 128, 32)
      ctx.fillStyle = colorHex
      ctx.fillText(text, 128, 32)
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.needsUpdate = true
      return tex
    }
  }
  const tex = new THREE.DataTexture(new Uint8Array([255, 220, 120, 255]), 1, 1, THREE.RGBAFormat)
  tex.needsUpdate = true
  return tex
}

export function paintPlayerLabel(canvas: HTMLCanvasElement | null, texture: THREE.Texture, actor: WorldActorVisualState): void {
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.font = 'bold 20px "Noto Serif", Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 4
  ctx.strokeStyle = 'rgba(9, 12, 11, 0.92)'
  ctx.strokeText(actor.displayName, canvas.width * 0.5, canvas.height * 0.54)
  ctx.fillStyle = actor.element && actor.element !== 'physical' ? ELEMENT_CSS[actor.element] : '#f5e7c8'
  ctx.fillText(actor.displayName, canvas.width * 0.5, canvas.height * 0.54)
  texture.needsUpdate = true
}

function resolveTierStyle(tier: WorldActorVisualState['tier']): { readonly badge: string; readonly color: string; readonly barHex: string } {
  if (tier === 'boss') return { badge: '[BOSS] ', color: '#ff9b7b', barHex: '#c93e36' }
  if (tier === 'leader') return { badge: '[LDR] ', color: '#ffa87f', barHex: '#cc4a3c' }
  if (tier === 'elite') return { badge: '[ELITE] ', color: '#f5d27a', barHex: '#d9873b' }
  return { badge: '', color: '#ede5d2', barHex: '#b8463e' }
}

export function paintEnemyHud(canvas: HTMLCanvasElement | null, texture: THREE.Texture, actor: WorldActorVisualState): void {
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return
  const w = canvas.width
  ctx.clearRect(0, 0, w, canvas.height)

  const tier = resolveTierStyle(actor.tier)
  const title = `${tier.badge}${actor.displayName}`
  ctx.font = 'bold 17px "Noto Serif", Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.lineWidth = 4
  ctx.strokeStyle = 'rgba(10, 12, 11, 0.92)'
  ctx.strokeText(title, w * 0.5, 4)
  ctx.fillStyle = tier.color
  ctx.fillText(title, w * 0.5, 4)

  const showBar =
    actor.isSelectedTarget || actor.hp < actor.maxHp || actor.ward > 0 || actor.activeSeals.length > 0 || actor.tier !== 'normal'

  if (showBar) {
    const barW = 124
    const bx = (w - barW) * 0.5
    const hpRatio = actor.maxHp > 0 ? Math.max(0, Math.min(1, actor.hp / actor.maxHp)) : 0
    ctx.fillStyle = 'rgba(10, 12, 11, 0.88)'
    ctx.fillRect(bx - 2, 26, barW + 4, 14)
    ctx.fillStyle = tier.barHex
    ctx.fillRect(bx, 28, Math.round(barW * hpRatio), 10)
    if (actor.ward > 0 && actor.maxHp > 0) {
      ctx.fillStyle = '#78c7f2'
      ctx.fillRect(bx, 35, Math.round(barW * Math.max(0, Math.min(1, actor.ward / actor.maxHp))), 3)
    }
    ctx.strokeStyle = actor.isSelectedTarget ? '#e8c468' : '#312b23'
    ctx.lineWidth = 2
    ctx.strokeRect(bx - 1, 27, barW + 2, 12)
  }

  if (actor.activeSeals.length > 0) {
    const sealText = actor.activeSeals.map((s) => `${ELEMENT_SHORT_LABEL[s.element] ?? s.element}x${s.stacks}`).join(' ')
    ctx.font = 'bold 14px Consolas, monospace'
    ctx.strokeStyle = 'rgba(8, 10, 9, 0.95)'
    ctx.lineWidth = 3
    ctx.strokeText(sealText, w * 0.5, 45)
    ctx.fillStyle = '#e7d598'
    ctx.fillText(sealText, w * 0.5, 45)
  }
  texture.needsUpdate = true
}

export function paintNpcPlate(
  canvas: HTMLCanvasElement | null,
  texture: THREE.Texture,
  label: string,
  role: WorldNpcPlacementDef['role'],
): void {
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const badge = role === 'merchant' ? '[T]' : role === 'breakthrough_gate' ? '[!]' : role === 'beggar_intel' ? '[?]' : '[i]'
  const badgeColor = role === 'merchant' ? '#f3d179' : role === 'breakthrough_gate' ? '#ffe18a' : role === 'beggar_intel' ? '#c4df8b' : '#9ee8bc'
  ctx.font = 'bold 16px "Noto Serif", Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 4
  ctx.strokeStyle = 'rgba(8, 12, 10, 0.92)'
  ctx.strokeText(badge, canvas.width * 0.5, 16)
  ctx.fillStyle = badgeColor
  ctx.fillText(badge, canvas.width * 0.5, 16)
  ctx.font = 'bold 18px "Noto Serif", Georgia, serif'
  ctx.strokeText(label, canvas.width * 0.5, 40)
  ctx.fillStyle = role === 'breakthrough_gate' ? '#f6d882' : '#d9f0db'
  ctx.fillText(label, canvas.width * 0.5, 40)
  texture.needsUpdate = true
}

export function createSpiritOrbMesh(): {
  readonly group: THREE.Group
  readonly coreMat: THREE.MeshBasicMaterial
  readonly haloMat: THREE.MeshBasicMaterial
  readonly dispose: () => void
} {
  const group = new THREE.Group()
  const coreGeo = new THREE.OctahedronGeometry(0.14, 0)
  const haloGeo = new THREE.RingGeometry(0.18, 0.25, 16)
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x8be4ff, transparent: true, opacity: 0.92 })
  const haloMat = new THREE.MeshBasicMaterial({ color: 0x8be4ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })
  group.add(new THREE.Mesh(coreGeo, coreMat), new THREE.Mesh(haloGeo, haloMat))
  group.visible = false
  return {
    group,
    coreMat,
    haloMat,
    dispose() {
      coreGeo.dispose()
      haloGeo.dispose()
      coreMat.dispose()
      haloMat.dispose()
    },
  }
}

export function stepSpiritOrb(
  orb: ReturnType<typeof createSpiritOrbMesh>,
  actor: WorldActorVisualState,
  elapsedSec: number,
  yawAngle: number,
): void {
  const visual = actor.natalWeaponVisual
  if (!visual || visual.stage < 3 || !actor.alive) {
    orb.group.visible = false
    return
  }
  orb.group.visible = true
  const color = SPIRIT_WEAPON_HEX[visual.weaponType] ?? 0x8be4ff
  orb.coreMat.color.setHex(color)
  orb.haloMat.color.setHex(color)
  orb.haloMat.opacity = visual.stage >= 4 ? 0.44 : 0.28
  const angle = elapsedSec * (visual.stage >= 4 ? 2.5 : 1.85)
  orb.group.position.set(Math.cos(angle) * 0.72, 1.28 + Math.sin(elapsedSec * 3.4) * 0.08, Math.sin(angle) * 0.56)
  orb.group.rotation.set(0, yawAngle + elapsedSec * 1.4, Math.sin(elapsedSec * 2.2) * 0.14)
}
