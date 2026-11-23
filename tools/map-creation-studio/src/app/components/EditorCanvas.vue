<script setup lang="ts">
// Canvas rendering + pointer interaction for the authoring editor.
// Supports dynamic canvas dimensions, viewport pan/zoom/fit-to-scene, grid snap,
// visual backdrop preview (including fake-road diagnostic), static blockers,
// conditional connectors + draggable anchors, fast ImageData eroded-walk overlay,
// vertex insert (Alt+click edge) / delete (right-click vertex), and path testing.

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useEditorDoc, type EditorTool, type PolygonEntityKind } from '../../authoring/useEditorDoc'
import { unprojectPoint, projectPolygon, projectPoint } from '../../projection/projection'
import { pointInPolygon, distancePointToSegment, polygonCentroid } from '../../geometry/primitives'
import type { McsPoint } from '../../domain/sceneDocument'

const store = useEditorDoc()
const canvasRef = ref<HTMLCanvasElement | null>(null)
let ctx: CanvasRenderingContext2D | null = null
let erodedCache: { key: string; canvas: HTMLCanvasElement } | null = null
let imageCache: { src: string; img: HTMLImageElement; loaded: boolean; failed: boolean } | null = null
let raf = 0

const TIER_COLORS: Record<string, string> = { t0: '#3d6b4f', t1: '#4f5d8a', t2: '#7a5d3d' }

const canvasW = computed(() => store.doc.projection.canvas.width)
const canvasH = computed(() => store.doc.projection.canvas.height)

// Camera viewport pan & zoom (device/viewport space -> projected space, SPEC 3.1).
const zoom = ref(1)
const panX = ref(0)
const panY = ref(0)
const spacePanning = ref(false)
const panning = ref<{ startX: number; startY: number; origPanX: number; origPanY: number } | null>(null)

type DragHandle =
  | { readonly type: 'vertex'; readonly kind: PolygonEntityKind; readonly id: string; readonly index: number; readonly startProj: McsPoint; started: boolean; revision?: number; sceneId?: string }
  | { readonly type: 'connectorAnchor'; readonly connectorId: string; readonly which: 'entry' | 'exit'; readonly startProj: McsPoint; started: boolean; revision?: number; sceneId?: string }

const dragging = ref<DragHandle | null>(null)
const pathStart = ref<McsPoint | null>(null)

const activeKernel = computed(() => store.kernel)

function fitView(): void {
  zoom.value = 1
  panX.value = 0
  panY.value = 0
}

function backingPoint(event: PointerEvent | WheelEvent | MouseEvent): McsPoint {
  const rect = canvasRef.value!.getBoundingClientRect()
  return {
    x: ((event.clientX - rect.left) * canvasW.value) / Math.max(1, rect.width),
    y: ((event.clientY - rect.top) * canvasH.value) / Math.max(1, rect.height),
  }
}

function projectedPointFromEvent(event: PointerEvent | MouseEvent): McsPoint {
  const bp = backingPoint(event)
  return {
    x: (bp.x - panX.value) / zoom.value,
    y: (bp.y - panY.value) / zoom.value,
  }
}

function worldPoint(projectedPt: McsPoint): McsPoint {
  const raw = unprojectPoint(store.doc.projection, projectedPt, store.activeTierId)
  if (store.overlays.snapGrid) {
    return {
      x: Math.round(raw.x / 8) * 8,
      y: Math.round(raw.y / 8) * 8,
    }
  }
  return { x: Math.round(raw.x * 10) / 10, y: Math.round(raw.y * 10) / 10 }
}

// --- Overlays -----------------------------------------------------------------
function projectedRegionOuter(region: { outer: McsPoint[]; tierId: string }): McsPoint[] {
  return projectPolygon(store.doc.projection, region.outer, region.tierId)
}

function buildErodedOverlay(): HTMLCanvasElement | null {
  const kernel = activeKernel.value
  const bundle = store.compileState?.bundle
  if (!kernel || !bundle) return null
  const cacheKey = `${bundle.publishRevision}:${store.activeProfileId}:${store.activeConditionFlag ?? 'base'}`
  if (erodedCache && erodedCache.key === cacheKey) return erodedCache.canvas

  const grid = kernel.erodedActorGrid()
  const off = document.createElement('canvas')
  off.width = kernel.width
  off.height = kernel.height
  const offCtx = off.getContext('2d')!
  const imgData = offCtx.createImageData(kernel.width, kernel.height)
  const data = imgData.data
  for (let i = 0; i < grid.length; i += 1) {
    if (grid[i] === 1) {
      const p = i * 4
      data[p] = 126
      data[p + 1] = 231
      data[p + 2] = 135
      data[p + 3] = 108
    }
  }
  offCtx.putImageData(imgData, 0, 0)
  erodedCache = { key: cacheKey, canvas: off }
  return off
}

// --- Render -------------------------------------------------------------------
function drawBackdrop(c: CanvasRenderingContext2D, w: number, h: number): void {
  const backdrop = store.doc.visualBackdrop
  c.fillStyle = '#101418'
  c.fillRect(0, 0, w, h)
  if (!backdrop || backdrop.kind === 'none') return

  if (backdrop.kind === 'solid') {
    c.fillStyle = '#182026'
    c.fillRect(0, 0, w, h)
    return
  }
  if (backdrop.kind === 'checker') {
    c.fillStyle = '#151d24'
    const tile = 64
    for (let y = 0; y < h; y += tile) {
      for (let x = 0; x < w; x += tile) {
        if (((x / tile + y / tile) & 1) === 0) c.fillRect(x, y, tile, tile)
      }
    }
    return
  }
  if (backdrop.kind === 'fakeRoadOverlay') {
    c.fillStyle = '#1b241d'
    c.fillRect(0, 0, w, h)
    // Intentionally paint a stone-paved "tempting road" across non-walkable holes and gaps
    // so authors can verify visually that art NEVER grants walkability (I-03 / I-04).
    c.strokeStyle = '#c4a66a'
    c.lineWidth = 42
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(150, 110)
    c.lineTo(320, 472)
    c.lineTo(520, 560)
    c.stroke()
    c.fillStyle = 'rgba(255, 213, 79, 0.7)'
    c.font = '11px monospace'
    c.fillText('FAKE ROAD ART LAYER (non-authoritative)', 160, 250)
    return
  }
  if (backdrop.kind === 'imageDataUrl' && backdrop.imageDataUrl) {
    if (!imageCache || imageCache.src !== backdrop.imageDataUrl) {
      const img = new Image()
      const entry = { src: backdrop.imageDataUrl, img, loaded: false, failed: false }
      img.onload = () => { entry.loaded = true }
      img.onerror = () => { entry.failed = true }
      img.src = backdrop.imageDataUrl
      imageCache = entry
    }
    if (imageCache.loaded && !imageCache.failed) {
      c.drawImage(imageCache.img, 0, 0, w, h)
    }
  }
}

function drawPolygonPath(points: readonly McsPoint[]): void {
  if (!ctx || points.length === 0) return
  ctx.beginPath()
  ctx.moveTo(points[0]!.x, points[0]!.y)
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i]!.x, points[i]!.y)
  ctx.closePath()
}

function drawVertices(points: readonly McsPoint[], color: string): void {
  if (!ctx) return
  ctx.fillStyle = color
  for (const point of points) {
    ctx.fillRect(point.x - 3, point.y - 3, 6, 6)
  }
}

function render(): void {
  if (!ctx) return
  const doc = store.doc
  const w = canvasW.value
  const h = canvasH.value

  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#090c10'
  ctx.fillRect(0, 0, w, h)

  ctx.setTransform(zoom.value, 0, 0, zoom.value, panX.value, panY.value)
  drawBackdrop(ctx, w, h)

  if (store.overlays.grid) {
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'
    ctx.lineWidth = 1 / zoom.value
    for (let x = 0; x <= w; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke()
    }
    for (let y = 0; y <= h; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke()
    }
  }

  // Runtime 24px margin guide.
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'
  ctx.lineWidth = 1 / zoom.value
  ctx.strokeRect(24, 24, Math.max(0, w - 48), Math.max(0, h - 48))

  // Inactive tiers first (ghosted), active tier on top.
  const orderedTiers = [...doc.tiers].sort((a, b) => (a.id === store.activeTierId ? 1 : 0) - (b.id === store.activeTierId ? 1 : 0))
  for (const tier of orderedTiers) {
    const ghosted = tier.id !== store.activeTierId
    const alpha = ghosted ? 0.32 : 1
    ctx.globalAlpha = alpha

    if (store.overlays.walk) {
      for (const region of doc.walkRegions.filter((r) => r.tierId === tier.id)) {
        const proj = projectedRegionOuter(region)
        ctx.fillStyle = TIER_COLORS[tier.id] ?? '#3d6b4f'
        ctx.globalAlpha = ghosted ? 0.18 : 0.45
        drawPolygonPath(proj)
        ctx.fill()
        ctx.globalAlpha = alpha
        ctx.strokeStyle = region.id === store.selectedRegionId ? '#ffd54f' : 'rgba(255,255,255,0.58)'
        ctx.lineWidth = (region.id === store.selectedRegionId ? 2.5 : 1.5) / zoom.value
        drawPolygonPath(proj)
        ctx.stroke()
        if (!ghosted) drawVertices(proj, '#d7ffd9')
      }
    }

    if (store.overlays.holes) {
      for (const hole of doc.walkHoles) {
        const host = doc.walkRegions.find((r) => r.id === hole.regionId)
        if (!host || host.tierId !== tier.id) continue
        const proj = projectPolygon(doc.projection, hole.poly, host.tierId)
        ctx.fillStyle = 'rgba(183, 28, 28, 0.68)'
        drawPolygonPath(proj)
        ctx.fill()
        if (!ghosted) drawVertices(proj, '#ffb0b0')
      }
    }

    if (store.overlays.blockers) {
      for (const blocker of doc.staticBlockers.filter((b) => b.tierId === tier.id)) {
        const proj = projectPolygon(doc.projection, blocker.poly, blocker.tierId)
        ctx.fillStyle = 'rgba(142, 36, 170, 0.55)'
        drawPolygonPath(proj)
        ctx.fill()
        ctx.strokeStyle = '#ce93d8'
        ctx.lineWidth = 1.5 / zoom.value
        ctx.stroke()
        if (!ghosted) drawVertices(proj, '#f3e5f5')
      }
    }

    if (store.overlays.connectors) {
      for (const connector of doc.connectors) {
        if (connector.tierFrom !== tier.id) continue
        const proj = projectPolygon(doc.projection, connector.corridorPoly, connector.tierFrom)
        const isCond = Boolean(connector.unlockFlag)
        ctx.fillStyle = isCond ? 'rgba(255, 213, 79, 0.38)' : 'rgba(255, 167, 38, 0.52)'
        drawPolygonPath(proj)
        ctx.fill()
        if (isCond) ctx.setLineDash([6, 4])
        ctx.strokeStyle = connector.id === store.selectedConnectorId ? '#ffffff' : isCond ? '#ffd54f' : '#ffa738'
        ctx.lineWidth = (connector.id === store.selectedConnectorId ? 2.5 : 1.5) / zoom.value
        ctx.stroke()
        ctx.setLineDash([])
        if (isCond) {
          const mid = polygonCentroid(proj)
          ctx.fillStyle = '#ffd54f'
          ctx.font = '10px monospace'
          ctx.fillText(`[? ${connector.unlockFlag}]`, mid.x - 40, mid.y)
        }
        const entry = projectPoint(doc.projection, { point: connector.entryAnchor, tierId: connector.tierFrom })
        const exit = projectPoint(doc.projection, { point: connector.exitAnchor, tierId: connector.tierTo })
        ctx.fillStyle = '#ffd54f'
        ctx.beginPath(); ctx.arc(entry.x, entry.y, 4.5, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = '#4dd0e1'
        ctx.beginPath(); ctx.arc(exit.x, exit.y, 4.5, 0, Math.PI * 2); ctx.fill()
        if (!ghosted) drawVertices(proj, '#ffe0b2')
      }
    }

    if (store.overlays.exclusions) {
      for (const exclusion of doc.exclusionZones.filter((e) => e.tierId === tier.id)) {
        const proj = projectPolygon(doc.projection, exclusion.poly, exclusion.tierId)
        ctx.setLineDash([6, 4])
        ctx.strokeStyle = '#7ec8ff'
        ctx.lineWidth = 1.5 / zoom.value
        drawPolygonPath(proj)
        ctx.stroke()
        ctx.setLineDash([])
        if (!ghosted) drawVertices(proj, '#b3e5fc')
      }
    }

    for (const spawn of doc.spawns.filter((s) => s.tierId === tier.id)) {
      const projected = projectPoint(doc.projection, { point: spawn.point, tierId: spawn.tierId })
      ctx.fillStyle = '#69f0ae'
      ctx.beginPath(); ctx.arc(projected.x, projected.y, 6, 0, Math.PI * 2); ctx.fill()
      ctx.strokeStyle = '#1b5e20'
      ctx.lineWidth = 1.5 / zoom.value
      ctx.stroke()
    }

    for (const portal of doc.portals.filter((p) => p.tierId === tier.id)) {
      const proj = projectPolygon(doc.projection, portal.poly, portal.tierId)
      ctx.strokeStyle = portal.id === store.selectedPortalId ? '#ffffff' : '#ffab6b'
      ctx.lineWidth = (portal.id === store.selectedPortalId ? 2.5 : 2) / zoom.value
      drawPolygonPath(proj)
      ctx.stroke()
      const c = polygonCentroid(proj)
      ctx.fillStyle = '#ffab6b'
      ctx.font = '10px monospace'
      ctx.fillText(portal.requiredStoryFlag ? `${portal.id} [flag]` : portal.id, c.x - 24, c.y + 3)
      if (!ghosted) drawVertices(proj, '#ffd180')
    }
  }
  ctx.globalAlpha = 1

  // Effective walk overlay (kernel erosion preview).
  if (store.overlays.effective) {
    const overlay = buildErodedOverlay()
    if (overlay) {
      ctx.globalAlpha = store.compileState?.stale ? 0.55 : 0.9
      ctx.drawImage(overlay, 0, 0)
      ctx.globalAlpha = 1
    }
  }

  // Draft polygon.
  if (store.draftPolygon.length > 0) {
    const projDraft = store.draftPolygon.map((p) =>
      projectPoint(doc.projection, { point: p, tierId: store.activeTierId }),
    )
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.5 / zoom.value
    ctx.setLineDash([4, 3])
    drawPolygonPath(projDraft)
    ctx.stroke()
    ctx.setLineDash([])
    drawVertices(projDraft, '#ffffff')
  }

  // Path test.
  if (store.pathTest) {
    const route = store.pathTest.route
    if (route.length > 1) {
      ctx.strokeStyle = '#4dd0e1'
      ctx.lineWidth = 2.5 / zoom.value
      ctx.beginPath()
      ctx.moveTo(route[0]!.x, route[0]!.y)
      for (const point of route.slice(1)) ctx.lineTo(point.x, point.y)
      ctx.stroke()
    }
  }
  if (pathStart.value) {
    ctx.fillStyle = '#4dd0e1'
    ctx.beginPath(); ctx.arc(pathStart.value.x, pathStart.value.y, 5, 0, Math.PI * 2); ctx.fill()
  }

  // HUD overlay in screen space (zoom/pan independent).
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.font = '12px monospace'
  if (store.pathTest) {
    ctx.fillStyle = store.pathTest.ok ? '#4dd0e1' : '#ef5350'
    ctx.fillText(store.pathTest.ok ? `route: ${store.pathTest.reason}` : `blocked: ${store.pathTest.reason}`, 14, 20)
  }
  if (store.overlays.effective && (!store.compileState?.bundle || store.compileState.stale)) {
    ctx.fillStyle = '#ffca28'
    ctx.fillText(
      store.compileState?.bundle ? 'effective walk: STALE (recompile to refresh)' : 'effective walk: compile needed',
      14,
      h - 14,
    )
  }
  if (store.isLocked) {
    ctx.fillStyle = 'rgba(255, 202, 40, 0.92)'
    ctx.fillText('LOCKED (G2) - Request Change to unlock edits', w - 340, 20)
  }
  ctx.fillStyle = '#9fb3a6'
  ctx.fillText(
    `tool: ${store.tool} | tier: ${store.activeTierId} | profile: ${store.activeProfileId}${store.activeConditionFlag ? ` | flag: ${store.activeConditionFlag}` : ''} | zoom: ${Math.round(zoom.value * 100)}%`,
    14,
    h - 32,
  )
}

function loop(): void {
  render()
  raf = requestAnimationFrame(loop)
}

function syncCanvasDimensions(): void {
  const canvas = canvasRef.value
  if (!canvas) return
  if (canvas.width !== canvasW.value || canvas.height !== canvasH.value) {
    canvas.width = canvasW.value
    canvas.height = canvasH.value
    erodedCache = null
  }
}

onMounted(() => {
  const canvas = canvasRef.value!
  canvas.width = canvasW.value
  canvas.height = canvasH.value
  ctx = canvas.getContext('2d')
  window.addEventListener('keydown', onWindowKeydown)
  window.addEventListener('keyup', onWindowKeyup)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('blur', onWindowBlur)
  raf = requestAnimationFrame(loop)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onWindowKeydown)
  window.removeEventListener('keyup', onWindowKeyup)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('blur', onWindowBlur)
  ctx = null
  erodedCache = null
  imageCache = null
})

watch([canvasW, canvasH], syncCanvasDimensions)
watch(() => store.overlays.effective, () => { erodedCache = null })
watch([() => store.tool, () => store.doc.sceneId], () => { pathStart.value = null })
watch([() => store.doc.sceneId, () => store.doc.revision, () => store.isLocked], () => {
  const handle = dragging.value
  if (
    handle?.started &&
    (store.doc.revision !== handle.revision || store.doc.sceneId !== handle.sceneId || store.isLocked)
  ) {
    dragging.value = null
  }
})

function isInteractiveControl(target: HTMLElement | null): boolean {
  if (!target) return false
  if (target.tagName === 'BUTTON' || target.tagName === 'A') return true
  if (target.tagName === 'INPUT') {
    const type = (target as HTMLInputElement).type.toLowerCase()
    return type === 'checkbox' || type === 'radio' || type === 'button' || type === 'file'
  }
  return false
}

function onWindowKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  if (target) {
    if (target.tagName === 'SELECT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return
    if (target.tagName === 'INPUT') {
      const type = (target as HTMLInputElement).type.toLowerCase()
      if (type !== 'checkbox' && type !== 'radio' && type !== 'button') return
    }
  }
  if (event.code === 'Space' && !isInteractiveControl(target)) {
    event.preventDefault()
    spacePanning.value = true
  }
  if (event.key === '0' && !event.ctrlKey && !event.metaKey) fitView()
}

function onWindowKeyup(event: KeyboardEvent): void {
  if (event.code === 'Space') spacePanning.value = false
}

function onWindowBlur(): void {
  spacePanning.value = false
  onPointerUp()
}

// --- Hit testing & pointer interaction ----------------------------------------
function collectEditablePolygonsOnActiveTier() {
  const doc = store.doc
  const ov = store.overlays
  const items: { kind: PolygonEntityKind; id: string; tierId: string; poly: McsPoint[] }[] = []
  if (ov.walk) {
    for (const r of doc.walkRegions) {
      if (r.tierId === store.activeTierId) items.push({ kind: 'region', id: r.id, tierId: r.tierId, poly: r.outer })
    }
  }
  if (ov.holes) {
    for (const h of doc.walkHoles) {
      const host = doc.walkRegions.find((r) => r.id === h.regionId)
      if (host && host.tierId === store.activeTierId) items.push({ kind: 'hole', id: h.id, tierId: host.tierId, poly: h.poly })
    }
  }
  if (ov.blockers) {
    for (const b of doc.staticBlockers) {
      if (b.tierId === store.activeTierId) items.push({ kind: 'blocker', id: b.id, tierId: b.tierId, poly: b.poly })
    }
  }
  if (ov.connectors) {
    for (const c of doc.connectors) {
      if (c.tierFrom === store.activeTierId) items.push({ kind: 'connector', id: c.id, tierId: c.tierFrom, poly: c.corridorPoly })
    }
  }
  if (ov.exclusions) {
    for (const e of doc.exclusionZones) {
      if (e.tierId === store.activeTierId) items.push({ kind: 'exclusion', id: e.id, tierId: e.tierId, poly: e.poly })
    }
  }
  for (const p of doc.portals) {
    if (p.tierId === store.activeTierId) items.push({ kind: 'portal', id: p.id, tierId: p.tierId, poly: p.poly })
  }
  return items
}

function findDragHandle(projectedPt: McsPoint): DragHandle | null {
  const doc = store.doc
  const hitRadius = 9 / zoom.value
  let bestHandle: DragHandle | null = null
  let bestDist = hitRadius

  if (store.overlays.connectors) {
    for (const connector of doc.connectors) {
      if (connector.tierFrom === store.activeTierId) {
        const entry = projectPoint(doc.projection, { point: connector.entryAnchor, tierId: connector.tierFrom })
        const d = Math.hypot(entry.x - projectedPt.x, entry.y - projectedPt.y)
        if (d < bestDist) {
          bestDist = d
          bestHandle = { type: 'connectorAnchor', connectorId: connector.id, which: 'entry', startProj: projectedPt, started: false }
        }
      }
      if (connector.tierTo === store.activeTierId) {
        const exit = projectPoint(doc.projection, { point: connector.exitAnchor, tierId: connector.tierTo })
        const d = Math.hypot(exit.x - projectedPt.x, exit.y - projectedPt.y)
        if (d < bestDist) {
          bestDist = d
          bestHandle = { type: 'connectorAnchor', connectorId: connector.id, which: 'exit', startProj: projectedPt, started: false }
        }
      }
    }
  }
  if (bestHandle) return bestHandle

  for (const item of collectEditablePolygonsOnActiveTier()) {
    const projected = projectPolygon(doc.projection, item.poly, item.tierId)
    for (let index = 0; index < projected.length; index += 1) {
      const pt = projected[index]!
      const d = Math.hypot(pt.x - projectedPt.x, pt.y - projectedPt.y)
      if (d < bestDist) {
        bestDist = d
        bestHandle = { type: 'vertex', kind: item.kind, id: item.id, index, startProj: projectedPt, started: false }
      }
    }
  }
  return bestHandle
}

function findEdgeHit(projectedPt: McsPoint): { kind: PolygonEntityKind; id: string; edgeIndex: number } | null {
  const doc = store.doc
  let best: { kind: PolygonEntityKind; id: string; edgeIndex: number } | null = null
  let bestDist = 7 / zoom.value
  for (const item of collectEditablePolygonsOnActiveTier()) {
    const projected = projectPolygon(doc.projection, item.poly, item.tierId)
    for (let i = 0; i < projected.length; i += 1) {
      const a = projected[i]!
      const b = projected[(i + 1) % projected.length]!
      const d = distancePointToSegment(projectedPt, a, b)
      if (d < bestDist) {
        bestDist = d
        best = { kind: item.kind, id: item.id, edgeIndex: i }
      }
    }
  }
  return best
}

function selectEntityAt(projectedPt: McsPoint): void {
  const doc = store.doc
  for (const c of doc.connectors.filter((item) => item.tierFrom === store.activeTierId)) {
    const proj = projectPolygon(doc.projection, c.corridorPoly, c.tierFrom)
    if (pointInPolygon(projectedPt.x, projectedPt.y, proj)) {
      store.selectedConnectorId = c.id
      store.selectedPortalId = null
      store.selectedRegionId = null
      return
    }
  }
  for (const p of doc.portals.filter((item) => item.tierId === store.activeTierId)) {
    const proj = projectPolygon(doc.projection, p.poly, p.tierId)
    if (pointInPolygon(projectedPt.x, projectedPt.y, proj)) {
      store.selectedPortalId = p.id
      store.selectedConnectorId = null
      store.selectedRegionId = null
      return
    }
  }
  for (const region of doc.walkRegions.filter((r) => r.tierId === store.activeTierId)) {
    if (pointInPolygon(projectedPt.x, projectedPt.y, projectedRegionOuter(region))) {
      store.selectedRegionId = region.id
      store.selectedConnectorId = null
      store.selectedPortalId = null
      return
    }
  }
  store.selectedRegionId = null
  store.selectedConnectorId = null
  store.selectedPortalId = null
}

function onPointerDown(event: PointerEvent): void {
  if (event.button === 1 || (event.button === 0 && spacePanning.value)) {
    const bp = backingPoint(event)
    panning.value = { startX: bp.x, startY: bp.y, origPanX: panX.value, origPanY: panY.value }
    return
  }
  if (event.button !== 0) return

  const proj = projectedPointFromEvent(event)
  const world = worldPoint(proj)
  const t = store.tool as EditorTool

  if (t === 'select') {
    if (event.altKey) {
      const edgeHit = findEdgeHit(proj)
      if (edgeHit) store.insertVertexOnEdge(edgeHit, world)
      return
    }
    const handle = findDragHandle(proj)
    if (handle) {
      if (store.isLocked) {
        if (handle.type === 'vertex') store.beginVertexDrag(handle)
        else store.beginConnectorAnchorDrag(handle.connectorId)
        return
      }
      dragging.value = handle
    } else {
      selectEntityAt(proj)
    }
    return
  }
  if (
    t === 'drawWalk' ||
    t === 'drawHole' ||
    t === 'drawBlocker' ||
    t === 'drawExclusion' ||
    t === 'drawConnector'
  ) {
    if (event.detail > 1) return
    store.addDraftVertex(world)
    return
  }
  if (t === 'placeSpawn') {
    store.placeSpawn(world)
    return
  }
  if (t === 'placePortal') {
    store.placePortal(world)
    return
  }
  if (t === 'pathTest') {
    if (!pathStart.value) {
      pathStart.value = proj
      return
    }
    store.runPathTest(pathStart.value, proj)
    pathStart.value = null
  }
}

function onPointerMove(event: PointerEvent): void {
  if (panning.value) {
    const bp = backingPoint(event)
    panX.value = panning.value.origPanX + (bp.x - panning.value.startX)
    panY.value = panning.value.origPanY + (bp.y - panning.value.startY)
    return
  }
  const handle = dragging.value
  if (!handle) return
  if (
    handle.started &&
    (store.doc.revision !== handle.revision || store.doc.sceneId !== handle.sceneId || store.isLocked)
  ) {
    dragging.value = null
    return
  }
  const proj = projectedPointFromEvent(event)
  if (!handle.started) {
    if (Math.hypot(proj.x - handle.startProj.x, proj.y - handle.startProj.y) < 1) return
    const ok =
      handle.type === 'vertex'
        ? store.beginVertexDrag(handle)
        : store.beginConnectorAnchorDrag(handle.connectorId)
    if (!ok) {
      dragging.value = null
      return
    }
    handle.started = true
    handle.revision = store.doc.revision
    handle.sceneId = store.doc.sceneId
  }
  if (handle.type === 'vertex') {
    store.moveVertex(handle, worldPoint(proj))
  } else {
    const conn = store.doc.connectors.find((c) => c.id === handle.connectorId)
    if (conn) {
      const tier = handle.which === 'entry' ? conn.tierFrom : conn.tierTo
      const wPt = unprojectPoint(store.doc.projection, proj, tier)
      store.moveConnectorAnchor(conn.id, handle.which, {
        x: Math.round(wPt.x * 10) / 10,
        y: Math.round(wPt.y * 10) / 10,
      })
    }
  }
}

function onPointerUp(): void {
  dragging.value = null
  panning.value = null
}

function onDoubleClick(): void {
  if (store.tool !== 'select' && store.draftPolygon.length >= 3) {
    store.closeDraftPolygon()
  }
}

function onContextMenu(event: MouseEvent): void {
  if (store.tool !== 'select') return
  const proj = projectedPointFromEvent(event)
  const handle = findDragHandle(proj)
  if (handle?.type === 'vertex') {
    store.deleteVertex(handle)
  }
}

function onWheel(event: WheelEvent): void {
  const bp = backingPoint(event)
  const beforeProjX = (bp.x - panX.value) / zoom.value
  const beforeProjY = (bp.y - panY.value) / zoom.value
  const factor = event.deltaY < 0 ? 1.12 : 0.89
  const nextZoom = Math.max(0.4, Math.min(4, zoom.value * factor))
  zoom.value = nextZoom
  panX.value = bp.x - beforeProjX * nextZoom
  panY.value = bp.y - beforeProjY * nextZoom
}

defineExpose({ onPointerDown, onPointerMove, onPointerUp, onDoubleClick, fitView, zoom })
</script>

<template>
  <div class="canvas-wrap">
    <canvas
      ref="canvasRef"
      class="editor-canvas"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @dblclick="onDoubleClick"
      @contextmenu.prevent="onContextMenu"
      @wheel.prevent="onWheel"
    />
  </div>
</template>

<style scoped>
.canvas-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #0b0e12;
  min-width: 0;
  overflow: auto;
}
.editor-canvas {
  max-width: 100%;
  border: 1px solid #2c3640;
  border-radius: 4px;
  cursor: crosshair;
  touch-action: none;
}
</style>
