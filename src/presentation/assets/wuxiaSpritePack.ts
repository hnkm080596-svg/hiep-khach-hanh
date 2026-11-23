// Canonical Level B (128x128) Wuxia sprite pack contract shared across game and MCS preview.
// Enforces: composite priority before modular layers, canonical 'rest' pose only,
// footPivot = { x: 0.5, y: 0.8582 }, and safe relative PNG path validation.

import {
  COMPASS_DIRECTIONS,
  type CompassDirection,
} from '../../core/foundation/spatial25d'

export { COMPASS_DIRECTIONS, type CompassDirection }

export const WUXIA_SPRITE_SCHEMA_VERSION = '1.0.0-wuxia-sprite' as const
export const WUXIA_SPRITE_PACK_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
export const WUXIA_LEVEL_B_CELL_SIZE = 128
export const WUXIA_HIDPI_CELL_SIZE = 256
export const WUXIA_LEVEL_B_FOOT_PIVOT = Object.freeze({ x: 0.5, y: 0.8582 })
export type WuxiaSpriteFilterMode = 'NEAREST' | 'LINEAR'

export const WUXIA_BASE_POSES = [
  'idle',
  'walk',
  'run',
  'attack',
  'hurt',
  'die',
  'rest',
] as const

export const WUXIA_FORBIDDEN_POSES = ['meditate'] as const

const SAFE_PATH_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/

// Screen-space angles in degrees (Y down, X right): east=0, south=90, west=180, north=-90.
const COMPASS_SCREEN_ANGLE_DEG: Readonly<Record<CompassDirection, number>> = {
  east: 0,
  'south-east': 45,
  south: 90,
  'south-west': 135,
  west: 180,
  'north-west': -135,
  north: -90,
  'north-east': -45,
}

const OCTANT_TO_COMPASS: Readonly<Record<number, CompassDirection>> = {
  0: 'east',
  1: 'south-east',
  2: 'south',
  3: 'south-west',
  4: 'west',
  [-4]: 'west',
  [-3]: 'north-west',
  [-2]: 'north',
  [-1]: 'north-east',
}

export interface WuxiaSpriteModularLayers {
  readonly body?: string
  readonly head?: string
  readonly weapon?: string
}

export interface WuxiaSpriteLayerPaths {
  readonly composite?: string
  readonly layers?: WuxiaSpriteModularLayers
}

export interface WuxiaSpriteActionDef {
  readonly fps: number
  readonly loop: boolean
  readonly frameCount: number
  readonly directions: Readonly<Partial<Record<CompassDirection, WuxiaSpriteLayerPaths>>>
}

export interface WuxiaSpritePackManifest {
  readonly schemaVersion: typeof WUXIA_SPRITE_SCHEMA_VERSION
  readonly packId: string
  readonly displayName: string
  readonly characterCode: string
  readonly cellSize: number
  readonly displayScale?: number
  readonly filterMode?: WuxiaSpriteFilterMode
  readonly footPivot: { readonly x: number; readonly y: number }
  readonly defaultAction: string
  readonly defaultDirection: CompassDirection
  readonly actions: Readonly<Record<string, WuxiaSpriteActionDef>>
}

export interface WuxiaSpritePackSummary {
  readonly packId: string
  readonly displayName: string
  readonly characterCode: string
  readonly cellSize: number
  readonly actions: readonly string[]
  readonly directions: readonly CompassDirection[]
}

export interface ResolvedSpriteLayerSources {
  readonly mode: 'composite' | 'layers'
  readonly paths: readonly string[]
}

// Always prefer entry.composite (carries the 1px sel-out outline); fall back to stacking
// modular layers (body -> head -> weapon) only when composite is omitted.
export function resolveSpriteLayerSources(
  entry: WuxiaSpriteLayerPaths,
): ResolvedSpriteLayerSources {
  if (entry.composite) {
    return { mode: 'composite', paths: [entry.composite] }
  }
  const stacked: string[] = []
  if (entry.layers?.body) stacked.push(entry.layers.body)
  if (entry.layers?.head) stacked.push(entry.layers.head)
  if (entry.layers?.weapon) stacked.push(entry.layers.weapon)
  return { mode: 'layers', paths: stacked }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isCompassDirection(value: string): value is CompassDirection {
  return (COMPASS_DIRECTIONS as readonly string[]).includes(value)
}

export function isSafeRelativeAssetPath(relPath: string): boolean {
  if (typeof relPath !== 'string' || relPath.length === 0) return false
  if (relPath.startsWith('/') || relPath.includes('\\') || relPath.includes(':') || relPath.includes('\0')) {
    return false
  }
  if (!relPath.toLowerCase().endsWith('.png')) return false
  for (const seg of relPath.split('/')) {
    if (seg.length === 0 || seg === '.' || seg === '..' || !SAFE_PATH_SEGMENT_PATTERN.test(seg)) {
      return false
    }
  }
  return true
}

function assertOptionalSafeAssetPath(raw: unknown, fieldPath: string): string | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'string' || !isSafeRelativeAssetPath(raw)) {
    throw new Error(`Invalid relative PNG asset path at '${fieldPath}'`)
  }
  return raw
}

function validateDirectionEntry(raw: unknown, fieldPath: string): WuxiaSpriteLayerPaths {
  if (!isPlainRecord(raw)) {
    throw new Error(`Direction entry at '${fieldPath}' must be an object`)
  }
  const composite = assertOptionalSafeAssetPath(raw.composite, `${fieldPath}.composite`)
  let layers: WuxiaSpriteModularLayers | undefined
  if (raw.layers !== undefined && raw.layers !== null) {
    if (!isPlainRecord(raw.layers)) {
      throw new Error(`Layers entry at '${fieldPath}.layers' must be an object`)
    }
    const body = assertOptionalSafeAssetPath(raw.layers.body, `${fieldPath}.layers.body`)
    const head = assertOptionalSafeAssetPath(raw.layers.head, `${fieldPath}.layers.head`)
    const weapon = assertOptionalSafeAssetPath(raw.layers.weapon, `${fieldPath}.layers.weapon`)
    layers = {
      ...(body !== undefined ? { body } : {}),
      ...(head !== undefined ? { head } : {}),
      ...(weapon !== undefined ? { weapon } : {}),
    }
  }
  if (!composite && !layers?.body) {
    throw new Error(`Direction entry '${fieldPath}' must define 'composite' or 'layers.body'`)
  }
  return {
    ...(composite !== undefined ? { composite } : {}),
    ...(layers !== undefined ? { layers } : {}),
  }
}

function assertNonEmptyString(value: unknown, errorMessage: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(errorMessage)
  }
  return value.trim()
}

function assertIntInRange(value: unknown, min: number, max: number, errorMessage: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(errorMessage)
  }
  return value
}

function validateFootPivot(raw: unknown): { readonly x: number; readonly y: number } {
  if (!isPlainRecord(raw)) {
    throw new Error('Sprite manifest footPivot must be an object')
  }
  const px = raw.x
  const py = raw.y
  const validCoord = (v: unknown): v is number =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
  if (!validCoord(px) || !validCoord(py)) {
    throw new Error('Sprite manifest footPivot coordinates must lie within [0, 1]')
  }
  return { x: px, y: py }
}

function validateActionEntry(actionName: string, rawAction: unknown): WuxiaSpriteActionDef {
  if ((WUXIA_FORBIDDEN_POSES as readonly string[]).includes(actionName)) {
    throw new Error(`Forbidden pose name '${actionName}': use 'rest' instead`)
  }
  if (!WUXIA_SPRITE_PACK_ID_PATTERN.test(actionName)) {
    throw new Error(`Invalid action key '${actionName}'`)
  }
  if (!isPlainRecord(rawAction)) throw new Error(`Action '${actionName}' must be an object`)
  const fps = assertIntInRange(rawAction.fps, 1, 120, `Invalid fps in action '${actionName}'`)
  if (typeof rawAction.loop !== 'boolean') {
    throw new Error(`Invalid loop boolean in action '${actionName}'`)
  }
  const frameCount = assertIntInRange(rawAction.frameCount, 1, 512, `Invalid frameCount in action '${actionName}'`)
  if (!isPlainRecord(rawAction.directions)) {
    throw new Error(`Action '${actionName}' must define directions`)
  }
  const dirEntries = Object.entries(rawAction.directions)
  if (dirEntries.length === 0) throw new Error(`Action '${actionName}' has zero directions`)
  const directionsOut: Partial<Record<CompassDirection, WuxiaSpriteLayerPaths>> = {}
  for (const [dirKey, rawDir] of dirEntries) {
    if (!isCompassDirection(dirKey)) {
      throw new Error(`Unsupported compass direction '${dirKey}' in action '${actionName}'`)
    }
    directionsOut[dirKey] = validateDirectionEntry(rawDir, `actions.${actionName}.directions.${dirKey}`)
  }
  return { fps, loop: rawAction.loop, frameCount, directions: directionsOut }
}

function validateActionsRecord(rawActions: unknown): Record<string, WuxiaSpriteActionDef> {
  if (!isPlainRecord(rawActions)) {
    throw new Error('Sprite manifest actions must be a non-empty object')
  }
  const actionEntries = Object.entries(rawActions)
  if (actionEntries.length === 0) {
    throw new Error('Sprite manifest actions cannot be empty')
  }
  const actionsOut: Record<string, WuxiaSpriteActionDef> = {}
  for (const [actionName, rawAction] of actionEntries) {
    actionsOut[actionName] = validateActionEntry(actionName, rawAction)
  }
  return actionsOut
}

function assertOptionalDisplayScale(raw: unknown): number | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0 || raw > 4) {
    throw new Error(`Invalid displayScale '${String(raw)}' (expected number in (0, 4])`)
  }
  return raw
}

function assertOptionalFilterMode(raw: unknown): WuxiaSpriteFilterMode | undefined {
  if (raw === undefined || raw === null) return undefined
  if (raw !== 'NEAREST' && raw !== 'LINEAR') {
    throw new Error(`Invalid filterMode '${String(raw)}' (expected 'NEAREST' or 'LINEAR')`)
  }
  return raw
}

export function resolveSpriteDisplayScale(
  manifest: Pick<WuxiaSpritePackManifest, 'cellSize' | 'displayScale'>,
): number {
  if (manifest.displayScale !== undefined) return manifest.displayScale
  return manifest.cellSize === WUXIA_HIDPI_CELL_SIZE
    ? WUXIA_LEVEL_B_CELL_SIZE / WUXIA_HIDPI_CELL_SIZE
    : 1
}

export function resolveSpriteFilterMode(
  manifest: Pick<WuxiaSpritePackManifest, 'filterMode'>,
): WuxiaSpriteFilterMode {
  return manifest.filterMode ?? 'NEAREST'
}

export function validateWuxiaSpritePackManifest(raw: unknown): WuxiaSpritePackManifest {
  if (!isPlainRecord(raw)) throw new Error('Sprite pack manifest must be a JSON object')
  if (raw.schemaVersion !== WUXIA_SPRITE_SCHEMA_VERSION) {
    throw new Error(`Unsupported sprite schemaVersion '${String(raw.schemaVersion)}'`)
  }
  if (typeof raw.packId !== 'string' || !WUXIA_SPRITE_PACK_ID_PATTERN.test(raw.packId)) {
    throw new Error(`Invalid sprite packId '${String(raw.packId)}'`)
  }
  const displayName = assertNonEmptyString(raw.displayName, 'Sprite manifest displayName must be a non-empty string')
  const characterCode = assertNonEmptyString(raw.characterCode, 'Sprite manifest characterCode must be a non-empty string')
  const cellSize = assertIntInRange(raw.cellSize, 16, 1024, `Invalid cellSize '${String(raw.cellSize)}' (expected integer 16..1024)`)
  const displayScale = assertOptionalDisplayScale(raw.displayScale)
  const filterMode = assertOptionalFilterMode(raw.filterMode)
  const footPivot = validateFootPivot(raw.footPivot)
  if (typeof raw.defaultDirection !== 'string' || !isCompassDirection(raw.defaultDirection)) {
    throw new Error(`Invalid defaultDirection '${String(raw.defaultDirection)}'`)
  }
  const actions = validateActionsRecord(raw.actions)
  if (typeof raw.defaultAction !== 'string' || !Object.prototype.hasOwnProperty.call(actions, raw.defaultAction)) {
    throw new Error(`defaultAction '${String(raw.defaultAction)}' must exist in actions`)
  }

  return {
    schemaVersion: WUXIA_SPRITE_SCHEMA_VERSION,
    packId: raw.packId,
    displayName,
    characterCode,
    cellSize,
    ...(displayScale !== undefined ? { displayScale } : {}),
    ...(filterMode !== undefined ? { filterMode } : {}),
    footPivot,
    defaultAction: raw.defaultAction,
    defaultDirection: raw.defaultDirection,
    actions,
  }
}

export function summarizeSpritePack(manifest: WuxiaSpritePackManifest): WuxiaSpritePackSummary {
  const dirSet = new Set<CompassDirection>()
  const actions = Object.keys(manifest.actions)
  for (const act of Object.values(manifest.actions)) {
    for (const dirKey of Object.keys(act.directions)) {
      if (isCompassDirection(dirKey)) dirSet.add(dirKey)
    }
  }
  return {
    packId: manifest.packId,
    displayName: manifest.displayName,
    characterCode: manifest.characterCode,
    cellSize: manifest.cellSize,
    actions,
    directions: COMPASS_DIRECTIONS.filter((d) => dirSet.has(d)),
  }
}

// Map screen-space movement vector (+X right, +Y down) to one of 8 compass directions.
export function velocityToCompassDirection(
  dx: number,
  dy: number,
  fallback: CompassDirection = 'south-east',
): CompassDirection {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return fallback
  if (dx * dx + dy * dy < 1e-6) return fallback
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI
  const octant = Math.round(angleDeg / 45)
  return OCTANT_TO_COMPASS[octant] ?? fallback
}

// Resolve exact direction or nearest available angular direction when a pack omits some angles.
export function resolveDirectionEntry(
  actionDef: WuxiaSpriteActionDef,
  desired: CompassDirection,
): { readonly direction: CompassDirection; readonly entry: WuxiaSpriteLayerPaths } | null {
  const exact = actionDef.directions[desired]
  if (exact) return { direction: desired, entry: exact }

  const targetAngle = COMPASS_SCREEN_ANGLE_DEG[desired]
  let bestDir: CompassDirection | null = null
  let bestEntry: WuxiaSpriteLayerPaths | null = null
  let bestDiff = Number.POSITIVE_INFINITY

  for (const candidate of COMPASS_DIRECTIONS) {
    const entry = actionDef.directions[candidate]
    if (!entry) continue
    const rawDiff = Math.abs(targetAngle - COMPASS_SCREEN_ANGLE_DEG[candidate])
    const wrappedDiff = Math.min(rawDiff, 360 - rawDiff)
    if (wrappedDiff < bestDiff) {
      bestDiff = wrappedDiff
      bestDir = candidate
      bestEntry = entry
    }
  }
  return bestDir && bestEntry ? { direction: bestDir, entry: bestEntry } : null
}

// Resolve first matching action key in priority order, falling back to defaultAction.
export function resolveActionKey(
  manifest: WuxiaSpritePackManifest,
  preferred: readonly string[],
): string | null {
  for (const key of preferred) {
    if (Object.prototype.hasOwnProperty.call(manifest.actions, key)) return key
  }
  if (Object.prototype.hasOwnProperty.call(manifest.actions, manifest.defaultAction)) {
    return manifest.defaultAction
  }
  const first = Object.keys(manifest.actions)[0]
  return first ?? null
}
