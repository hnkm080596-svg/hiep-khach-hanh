// Procedural 24x24 pixel-art interactive markers for portals, relay stations, and Wu Xing resource nodes.

import * as THREE from 'three'
import type { SharedResourceNodeDef } from '@/core/contracts/professionEconomy'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'

const ELEMENT_NODE_COLORS: Readonly<Record<string, number>> = {
  metal: 0xe6d294, wood: 0x52c872, water: 0x4bc4e8, fire: 0xff7b46, earth: 0xd99e56,
}

function paintMarkerPixel(buf: Uint8Array, x: number, y: number, r: number, g: number, b: number, a: number): void {
  if (x < 0 || x >= 24 || y < 0 || y >= 24) return
  const idx = (y * 24 + x) * 4
  buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b; buf[idx + 3] = a
}

function isInsideMarkerIcon(kind: 'portal' | 'relay' | 'resourceNode', x: number, y: number): boolean {
  const dx = Math.abs(x - 11.5)
  if (kind === 'portal') return (x >= 5 && x <= 18 && y >= 4 && y <= 20 && (dx >= 4 || y <= 8)) || (dx <= 2.5 && y >= 10 && y <= 17)
  if (kind === 'relay') return (x >= 7 && x <= 16 && y >= 7 && y <= 16) || (dx <= 1.2 && y >= 2 && y <= 21)
  return dx + Math.abs(y - 11.5) <= 6.8
}

function hasMarkerOutline(kind: 'portal' | 'relay' | 'resourceNode', x: number, y: number): boolean {
  return (
    isInsideMarkerIcon(kind, x - 1, y) ||
    isInsideMarkerIcon(kind, x + 1, y) ||
    isInsideMarkerIcon(kind, x, y - 1) ||
    isInsideMarkerIcon(kind, x, y + 1)
  )
}

function makePixelMarkerTexture(kind: 'portal' | 'relay' | 'resourceNode', hex: number): THREE.DataTexture {
  const buf = new Uint8Array(24 * 24 * 4)
  const col = new THREE.Color(hex)
  const r = Math.round(col.r * 255); const g = Math.round(col.g * 255); const b = Math.round(col.b * 255)
  for (let y = 0; y < 24; y += 1) {
    for (let x = 0; x < 24; x += 1) {
      if (isInsideMarkerIcon(kind, x, y)) {
        const bright = Math.abs(x - 11.5) + Math.abs(y - 11.5) < 3
        paintMarkerPixel(buf, x, y, bright ? 245 : r, bright ? 250 : g, bright ? 235 : b, 255)
      } else if (hasMarkerOutline(kind, x, y)) {
        paintMarkerPixel(buf, x, y, 27, 24, 36, 255)
      }
    }
  }
  const tex = new THREE.DataTexture(buf, 24, 24, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false; tex.needsUpdate = true
  return tex
}

export function buildZoneInteractiveMarkers(
  zoneGroup: THREE.Group,
  zoneDef: WorldZoneDef,
  resourceNodes: readonly SharedResourceNodeDef[],
  getGroundHeight: (wx: number, wz: number) => number,
  disposables: { dispose: () => void }[],
  coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER,
): THREE.Mesh[] {
  const interactive: THREE.Mesh[] = []
  const ringGeo = new THREE.RingGeometry(0.42, 0.58, 20)
  ringGeo.rotateX(-Math.PI / 2)
  const iconGeo = new THREE.PlaneGeometry(1, 1)
  disposables.push(ringGeo, iconGeo)

  const addMarker = (wx: number, wz: number, hex: number, kind: 'portal' | 'relay' | 'resourceNode', targetId: string, sizeM: number, posY: number): void => {
    const groundY = getGroundHeight(wx, wz)
    const tex = makePixelMarkerTexture(kind, hex)
    const rMat = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.56, side: THREE.DoubleSide, depthWrite: false })
    const iMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5, depthTest: false, depthWrite: false, side: THREE.DoubleSide })
    const ring = new THREE.Mesh(ringGeo, rMat)
    ring.position.set(wx, groundY + 0.025, wz)
    ring.renderOrder = 4
    const icon = new THREE.Mesh(iconGeo, iMat)
    icon.scale.set(sizeM, sizeM, 1)
    icon.position.set(wx, groundY + posY, wz)
    icon.renderOrder = 28
    icon.userData = { interactiveKind: kind, targetId }
    disposables.push(tex, rMat, iMat)
    zoneGroup.add(ring, icon)
    interactive.push(icon)
  }

  for (const portal of zoneDef.portals) {
    const pos = coordMapper.coreToWorldXZ(portal.x, portal.y)
    addMarker(pos.wx, pos.wz, 0x3ef0be, 'portal', portal.id, 0.68, 1.35)
  }
  for (const relay of zoneDef.relayStations) {
    const pos = coordMapper.coreToWorldXZ(relay.position.x, relay.position.y)
    addMarker(pos.wx, pos.wz, 0xf6c358, 'relay', relay.id, 0.6, 1.1)
  }
  for (const node of resourceNodes) {
    if (node.zoneId !== zoneDef.id) continue
    const pos = coordMapper.coreToWorldXZ(node.position.x, node.position.y)
    addMarker(pos.wx, pos.wz, ELEMENT_NODE_COLORS[node.element] ?? 0x77ddaa, 'resourceNode', node.nodeId, 0.62, 0.48)
  }
  return interactive
}
