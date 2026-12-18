// Canvas-backed actor billboard HUD plates, contact shadows, and floating combat text.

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

export function paintFloatingTextCanvas(
  canvas: HTMLCanvasElement | null,
  texture: THREE.Texture,
  text: string,
  colorCss: string,
  fontPx: number,
): void {
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return
  const normalized = text.normalize('NFC')
  const maxTextW = Math.max(64, canvas.width - 12)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.font = `bold ${fontPx}px "PC Paper Serif", serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 6
  ctx.strokeStyle = 'rgba(10, 10, 12, 0.96)'
  ctx.strokeText(normalized, canvas.width * 0.5, canvas.height * 0.5, maxTextW)
  ctx.fillStyle = colorCss
  ctx.fillText(normalized, canvas.width * 0.5, canvas.height * 0.5, maxTextW)
  texture.needsUpdate = true
}

export function paintPlayerLabel(canvas: HTMLCanvasElement | null, texture: THREE.Texture, actor: WorldActorVisualState): void {
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return
  const normalizedName = actor.displayName.normalize('NFC')
  const maxTextW = Math.max(64, canvas.width - 12)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.font = 'bold 20px "PC Paper Serif", serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 4
  ctx.strokeStyle = 'rgba(9, 12, 11, 0.92)'
  ctx.strokeText(normalizedName, canvas.width * 0.5, canvas.height * 0.54, maxTextW)
  ctx.fillStyle = actor.element && actor.element !== 'physical' ? ELEMENT_CSS[actor.element] : '#f5e7c8'
  ctx.fillText(normalizedName, canvas.width * 0.5, canvas.height * 0.54, maxTextW)
  texture.needsUpdate = true
}

export function resolveEnemyTierBadge(tier: WorldActorVisualState['tier']): string {
  if (tier === 'boss') return '[Thủ Lĩnh] '
  if (tier === 'leader') return '[Đầu Mục] '
  if (tier === 'elite') return '[Tinh Anh] '
  return ''
}

function resolveTierStyle(tier: WorldActorVisualState['tier']): { readonly badge: string; readonly color: string; readonly barHex: string } {
  if (tier === 'boss') return { badge: resolveEnemyTierBadge(tier), color: '#ffb07a', barHex: '#c93e36' }
  if (tier === 'leader') return { badge: resolveEnemyTierBadge(tier), color: '#ffb886', barHex: '#cc4a3c' }
  if (tier === 'elite') return { badge: resolveEnemyTierBadge(tier), color: '#f5d27a', barHex: '#d9873b' }
  return { badge: '', color: '#ede5d2', barHex: '#b8463e' }
}

function paintEnemyBreakBar(
  ctx: CanvasRenderingContext2D,
  bx: number,
  barW: number,
  actor: WorldActorVisualState,
  elapsedSec: number,
): void {
  const maxBreak = actor.maxBreakGauge ?? 0
  if (maxBreak <= 0) return
  ctx.fillStyle = 'rgba(10, 12, 11, 0.88)'
  ctx.fillRect(bx - 2, 41, barW + 4, 6)
  if (actor.isBroken) {
    ctx.fillStyle = Math.sin(elapsedSec * 14) >= 0 ? '#ff4a4a' : '#ffae38'
    ctx.fillRect(bx, 42, barW, 4)
    return
  }
  const curBreak = actor.breakGauge ?? maxBreak
  const breakRatio = Math.max(0, Math.min(1, curBreak / maxBreak))
  ctx.fillStyle = '#f2e5b8'
  ctx.fillRect(bx, 42, Math.round(barW * breakRatio), 4)
}

export function resolveLocalizedEnemyLabel(
  actor: WorldActorVisualState,
  translate?: (key: string) => string,
): string {
  const raw = actor.displayName
  if (typeof translate !== 'function') return raw
  if (raw.includes('.')) {
    const tr = translate(raw)
    if (tr && tr !== raw) return tr
  }
  if (actor.nameKey && actor.nameKey.includes('.')) {
    const tr = translate(actor.nameKey)
    if (tr && tr !== actor.nameKey) return tr
  }
  return raw
}

export function paintEnemyHud(
  canvas: HTMLCanvasElement | null,
  texture: THREE.Texture,
  actor: WorldActorVisualState,
  elapsedSec = 0,
  resolvedDisplayName?: string,
): void {
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return
  const w = canvas.width
  ctx.clearRect(0, 0, w, canvas.height)

  const tier = resolveTierStyle(actor.tier)
  const title = `${tier.badge}${resolvedDisplayName ?? actor.displayName}`.normalize('NFC')
  const maxTextW = Math.max(64, w - 12)
  ctx.font = 'bold 17px "PC Paper Serif", serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.lineWidth = 4
  ctx.strokeStyle = 'rgba(10, 12, 11, 0.92)'
  ctx.strokeText(title, w * 0.5, 4, maxTextW)
  ctx.fillStyle = tier.color
  ctx.fillText(title, w * 0.5, 4, maxTextW)

  const maxBreak = actor.maxBreakGauge ?? 0
  const hasBreak = maxBreak > 0
  const breakDamaged = hasBreak && ((actor.breakGauge ?? maxBreak) < maxBreak || Boolean(actor.isBroken))
  const showBar =
    actor.isSelectedTarget || actor.hp < actor.maxHp || actor.ward > 0
    || actor.tier !== 'normal' || breakDamaged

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
    paintEnemyBreakBar(ctx, bx, barW, actor, elapsedSec)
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
  const normalizedLabel = label.normalize('NFC')
  const maxTextW = Math.max(64, canvas.width - 12)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const badge = role === 'merchant' ? '[T]' : role === 'breakthrough_gate' ? '[!]' : role === 'beggar_intel' ? '[?]' : '[i]'
  const badgeColor = role === 'merchant' ? '#f3d179' : role === 'breakthrough_gate' ? '#ffe18a' : role === 'beggar_intel' ? '#c4df8b' : '#9ee8bc'
  ctx.font = 'bold 16px "PC Paper Serif", serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 4
  ctx.strokeStyle = 'rgba(8, 12, 10, 0.92)'
  ctx.strokeText(badge, canvas.width * 0.5, 16, maxTextW)
  ctx.fillStyle = badgeColor
  ctx.fillText(badge, canvas.width * 0.5, 16, maxTextW)
  ctx.font = 'bold 18px "PC Paper Serif", serif'
  ctx.strokeText(normalizedLabel, canvas.width * 0.5, 40, maxTextW)
  ctx.fillStyle = role === 'breakthrough_gate' ? '#f6d882' : '#d9f0db'
  ctx.fillText(normalizedLabel, canvas.width * 0.5, 40, maxTextW)
  texture.needsUpdate = true
}

export interface CombatCalloutStyleSpec {
  readonly label: string
  readonly color: string
  readonly fontSize: number
  readonly yOffset: number
}

const CALLOUT_STYLES: Readonly<Record<string, CombatCalloutStyleSpec>> = {
  glancing: { label: 'Sượt', color: '#b8c2cc', fontSize: 24, yOffset: 3.15 },
  backstab: { label: 'Đánh Lưng', color: '#ffb84d', fontSize: 32, yOffset: 3.45 },
  posture_broken: { label: 'Vỡ Thế!', color: '#ff4d5a', fontSize: 36, yOffset: 3.7 },
  activity_callout: { label: '', color: '#ffe066', fontSize: 36, yOffset: 3.6 },
  climax_callout: { label: 'Tuyệt Kỹ!', color: '#ff3b4f', fontSize: 40, yOffset: 3.82 },
  iframe: { label: 'Lách Đòn', color: '#7ff4d6', fontSize: 28, yOffset: 3.35 },
  projectile_reflected: { label: 'Phản Đạn!', color: '#ffe066', fontSize: 36, yOffset: 3.65 },
  wrong_weapon: { label: 'Binh khí không phù hợp!', color: '#ff7a5c', fontSize: 24, yOffset: 3.5 },
  slot_locked: { label: 'Chưa trang bị chiêu thức ở ô này!', color: '#c9b896', fontSize: 24, yOffset: 3.5 },
}

const CALLOUT_KEY_ALIASES: Readonly<Record<string, string>> = {
  glancing: 'glancing', 'combat.callout.glancing': 'glancing',
  backstab: 'backstab', 'combat.callout.backstab': 'backstab',
  posture_broken: 'posture_broken', posture_break: 'posture_broken', 'combat.callout.postureBroken': 'posture_broken',
  activity_callout: 'activity_callout', climax_callout: 'climax_callout',
  iframe: 'iframe', dodged_iframe: 'iframe', 'combat.callout.iframe': 'iframe',
  projectile_reflected: 'projectile_reflected', 'combat.callout.projectileReflected': 'projectile_reflected',
  wrong_weapon: 'wrong_weapon', 'combat.callout.wrongWeapon': 'wrong_weapon',
  slot_locked: 'slot_locked', 'combat.callout.slotLocked': 'slot_locked',
}

const CALLOUT_LABEL_PATTERNS: ReadonlyArray<readonly [string, string]> = [
  ['Phản Đạn', 'projectile_reflected'],
  ['Vỡ Thế', 'posture_broken'],
  ['Đánh Lưng', 'backstab'],
  ['Sượt', 'glancing'],
  ['Binh khí', 'wrong_weapon'],
  ['Nhập phái', 'slot_locked'],
  ['lĩnh ngộ', 'slot_locked'],
  ['Lách Đòn', 'iframe'],
  ['Khinh Công', 'iframe'],
  ['Né', 'iframe'],
]

export function resolveCombatCalloutStyle(burstKind: string, labelText?: string): CombatCalloutStyleSpec | null {
  const byBurst = CALLOUT_KEY_ALIASES[burstKind]
  if (byBurst) return CALLOUT_STYLES[byBurst] ?? null
  const label = labelText ?? ''
  const byKey = CALLOUT_KEY_ALIASES[label]
  if (byKey) return CALLOUT_STYLES[byKey] ?? null
  const matched = CALLOUT_LABEL_PATTERNS.find(([needle]) => label.includes(needle))
  return matched ? (CALLOUT_STYLES[matched[1]] ?? null) : null
}
