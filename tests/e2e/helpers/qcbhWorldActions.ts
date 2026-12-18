// Shared QCBH Playwright world-interaction helpers: WASD movement, [G] auto-combat,
// ferry travel from Van Te Dao, island station / NPC proximity interaction, and WorldScene diagnostic reads.

import { expect, type Page } from '@playwright/test'

export interface WorldPoint2D {
  x: number
  y: number
}

export interface WorldSceneDiagSnapshot {
  playerPos: WorldPoint2D | null
  heroGroundY: number
  activeZoneId: string | null
  is3dCelActive: boolean
  isPlayerOccluded: boolean
  minOccludingAlpha: number
  enemies: Record<string, WorldPoint2D>
  textureKeys: string[]
  loadedCelPackIds: string[]
  hasWaterSurface: boolean
  placedDepthCount: number
  glowLightCount: number
}

const ALL_MOVE_KEYS = ['KeyW', 'KeyS', 'KeyA', 'KeyD'] as const

export async function readWorldSceneDiag(page: Page): Promise<WorldSceneDiagSnapshot> {
  return page.evaluate(() => {
    const win = window as Window & {
      __hkhPhaserGame?: {
        scene: {
          getScene: (key: string) => {
            activeRenderedZoneId?: string
            playerRenderer?: {
              container?: { x: number; y: number }
              getHeroGroundY?: () => number
              is3dCelActive?: () => boolean
            }
            enemyRenderer?: {
              nodes?: Map<string, { container: { x: number; y: number } }>
            }
            zoneBuilder?: {
              placedDepthCount?: number
              hasWaterSurface?: boolean
              glowLightCount?: number
              isPlayerOccluded?: () => boolean
              getMinOccludingAlpha?: () => number
            }
            textures?: {
              getTextureKeys?: () => string[]
            }
            getLoadedCelPackIds?: () => string[]
          } | null
        }
      }
    }
    const scene = win.__hkhPhaserGame?.scene.getScene('WorldScene')
    const enemies: Record<string, WorldPoint2D> = {}
    const nodes = scene?.enemyRenderer?.nodes
    if (nodes) {
      for (const [id, node] of nodes.entries()) {
        enemies[id] = { x: node.container.x, y: node.container.y }
      }
    }
    const playerContainer = scene?.playerRenderer?.container
    return {
      playerPos: playerContainer ? { x: playerContainer.x, y: playerContainer.y } : null,
      heroGroundY: scene?.playerRenderer?.getHeroGroundY?.() ?? 0,
      activeZoneId: scene?.activeRenderedZoneId ?? null,
      is3dCelActive: Boolean(scene?.playerRenderer?.is3dCelActive?.()),
      isPlayerOccluded: Boolean(scene?.zoneBuilder?.isPlayerOccluded?.()),
      minOccludingAlpha: scene?.zoneBuilder?.getMinOccludingAlpha?.() ?? 1,
      enemies,
      textureKeys: scene?.textures?.getTextureKeys?.() ?? [],
      loadedCelPackIds: scene?.getLoadedCelPackIds?.() ?? [],
      hasWaterSurface: Boolean(scene?.zoneBuilder?.hasWaterSurface),
      placedDepthCount: scene?.zoneBuilder?.placedDepthCount ?? 0,
      glowLightCount: scene?.zoneBuilder?.glowLightCount ?? 0,
    }
  })
}

export async function readWorldScenePlayerPos(page: Page): Promise<WorldPoint2D | null> {
  return (await readWorldSceneDiag(page)).playerPos
}

export async function blurFocusedWorldUi(page: Page): Promise<void> {
  await page.evaluate(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement) {
      active.blur()
    }
  })
}

async function releaseMoveKeys(page: Page, held: Set<string>): Promise<void> {
  for (const key of ALL_MOVE_KEYS) {
    if (held.has(key)) {
      await page.keyboard.up(key)
      held.delete(key)
    }
  }
}

export async function walkWithWasdToPoint(
  page: Page,
  wx: number,
  wy: number,
  options: {
    stopRadius?: number
    timeoutMs?: number
    abortOnZoneChange?: boolean
    abortOnDefeat?: boolean
  } = {},
): Promise<void> {
  const stopRadius = options.stopRadius ?? 36
  const timeoutMs = options.timeoutMs ?? 14_000
  const abortOnZoneChange = options.abortOnZoneChange ?? false
  const abortOnDefeat = options.abortOnDefeat ?? false

  await blurFocusedWorldUi(page)
  const initialDiag = await readWorldSceneDiag(page)
  const startZoneId = initialDiag.activeZoneId

  const held = new Set<string>()
  const deadline = Date.now() + timeoutMs
  let lastDist = Number.POSITIVE_INFINITY

  try {
    while (Date.now() < deadline) {
      if (abortOnDefeat) {
        const defeated = await page.evaluate(() =>
          Boolean(document.querySelector('[data-testid="combat-defeat-telemetry-card"], [data-testid="btn-respawn"]')),
        )
        if (defeated) {
          return
        }
      }
      const diag = await readWorldSceneDiag(page)
      if (abortOnZoneChange && startZoneId && diag.activeZoneId && diag.activeZoneId !== startZoneId) {
        return
      }
      const pos = diag.playerPos
      if (pos) {
        const dx = wx - pos.x
        const dy = wy - pos.y
        const dist = Math.hypot(dx, dy)
        lastDist = dist
        if (dist <= stopRadius) {
          return
        }

        const axisDeadband = Math.max(4, Math.min(12, stopRadius * 0.4))
        const desired = new Set<string>()
        if (Math.abs(dx) > axisDeadband) {
          desired.add(dx > 0 ? 'KeyD' : 'KeyA')
        }
        if (Math.abs(dy) > axisDeadband) {
          desired.add(dy > 0 ? 'KeyS' : 'KeyW')
        }
        if (desired.size === 0) {
          if (Math.abs(dx) >= Math.abs(dy)) {
            desired.add(dx >= 0 ? 'KeyD' : 'KeyA')
          } else {
            desired.add(dy >= 0 ? 'KeyS' : 'KeyW')
          }
        }

        for (const k of [...held]) {
          if (!desired.has(k)) {
            await page.keyboard.up(k)
            held.delete(k)
          }
        }
        for (const k of desired) {
          if (!held.has(k)) {
            await page.keyboard.down(k)
            held.add(k)
          }
        }
      }
      await page.waitForTimeout(30)
    }
  } finally {
    await releaseMoveKeys(page, held)
  }

  throw new Error(
    `walkWithWasdToPoint(${wx}, ${wy}, stopRadius=${stopRadius}) timed out after ${timeoutMs}ms (lastDist=${lastDist.toFixed(1)})`,
  )
}

export async function walkWaypointsWithWasd(
  page: Page,
  waypoints: ReadonlyArray<{ x: number; y: number; stopRadius?: number; timeoutMs?: number }>,
  options: { abortOnZoneChange?: boolean; abortOnDefeat?: boolean } = {},
): Promise<void> {
  const initialZone = (await readWorldSceneDiag(page)).activeZoneId
  for (const wp of waypoints) {
    if (options.abortOnDefeat) {
      const defeated = await page.evaluate(() =>
        Boolean(document.querySelector('[data-testid="combat-defeat-telemetry-card"], [data-testid="btn-respawn"]')),
      )
      if (defeated) {
        return
      }
    }
    if (options.abortOnZoneChange && initialZone) {
      const currentZone = (await readWorldSceneDiag(page)).activeZoneId
      if (currentZone && currentZone !== initialZone) {
        return
      }
    }
    await walkWithWasdToPoint(page, wp.x, wp.y, {
      stopRadius: wp.stopRadius ?? 32,
      timeoutMs: wp.timeoutMs ?? 12_000,
      abortOnZoneChange: options.abortOnZoneChange,
      abortOnDefeat: options.abortOnDefeat,
    })
  }
}

export async function travelFromVanTeDaoToThachKhe(page: Page): Promise<void> {
  const zoneEl = page.getByTestId('hud-zone')
  const curZone = (await zoneEl.innerText()).trim()
  if (curZone === 'Thạch Khê Thôn') {
    return
  }

  // Boat travel only connects Ferry Harbor zones (Van Te Dao -> Thuy Van Tran).
  // Inland Thach Khe Thon has no boat harbor, so sail to Thuy Van Tran pier then walk west on foot.
  if (curZone !== 'Thủy Vân Trấn') {
    await page.getByTestId('btn-open-relays').click()
    await expect(page.getByTestId('relay-travel-modal')).toBeVisible({ timeout: 10_000 })
    await expect(page.getByTestId('relay-harbor-mode-tabs')).toHaveCount(0)

    const inlandPin = page.getByTestId('map-node-zone-zone_starter_courtyard')
    await expect(inlandPin).toBeDisabled({ timeout: 5_000 })

    const thuyVanPin = page.getByTestId('map-node-zone-town_gia_hung')
    await expect(thuyVanPin).toBeEnabled({ timeout: 10_000 })
    await thuyVanPin.click()
    await expect(page.getByTestId('map-node-popover')).toBeVisible({ timeout: 5_000 })
    const confirmBtn = page.getByTestId('btn-confirm-map-travel')
    await expect(confirmBtn).toBeEnabled({ timeout: 5_000 })
    await confirmBtn.click()

    await expect(zoneEl).toHaveText('Thủy Vân Trấn', { timeout: 60_000 })
    await expect
      .poll(async () => (await readWorldSceneDiag(page)).activeZoneId, { timeout: 60_000 })
      .toBe('town_gia_hung')
    await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, { timeout: 60_000 })
  }

  // Walk north from South Ferry Pier (2208, 1460) onto main avenue (2208, 1204), then walk west to portal_gia_hung_to_thanh_phong (129, 1230).
  await walkWithWasdToPoint(page, 2208, 1204, {
    stopRadius: 42,
    timeoutMs: 18_000,
    abortOnZoneChange: true,
  })
  await walkWithWasdToPoint(page, 129, 1230, {
    stopRadius: 48,
    timeoutMs: 25_000,
    abortOnZoneChange: true,
  })

  await expect(zoneEl).toHaveText('Thạch Khê Thôn', { timeout: 60_000 })
  await expect
    .poll(async () => (await readWorldSceneDiag(page)).activeZoneId, { timeout: 60_000 })
    .toBe('zone_starter_courtyard')
  await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, { timeout: 60_000 })
}

export async function interactVanTeDaoSpotWithE(
  page: Page,
  spotPos: { readonly x: number; readonly y: number },
  expectedTestId: string,
): Promise<void> {
  await walkWithWasdToPoint(page, spotPos.x, spotPos.y, { stopRadius: 46, timeoutMs: 20_000 })
  await blurFocusedWorldUi(page)
  await page.keyboard.press('KeyE')
  await expect(page.getByTestId(expectedTestId)).toBeVisible({ timeout: 25_000 })
}

export async function openMerchantCommerceHallViaNpc(
  page: Page,
  npcTarget:
    | { readonly x: number; readonly y: number }
    | readonly { readonly x: number; readonly y: number; readonly stopRadius?: number; readonly timeoutMs?: number }[],
  tab: 'merchant' | 'consignment' | 'mount' = 'merchant',
): Promise<void> {
  if (Array.isArray(npcTarget)) {
    await walkWaypointsWithWasd(page, npcTarget)
  } else {
    const pt = npcTarget as { readonly x: number; readonly y: number }
    await walkWithWasdToPoint(page, pt.x, pt.y, { stopRadius: 65, timeoutMs: 25_000 })
  }
  await blurFocusedWorldUi(page)
  await page.keyboard.press('KeyE')
  const openServiceBtn = page.getByTestId('btn-npc-open-service')
  const dialogOverlay = page.getByTestId('npc-dialog-overlay')
  await expect(dialogOverlay.or(page.getByTestId('commerce-hall-panel'))).toBeVisible({ timeout: 10_000 })
  if (await dialogOverlay.isVisible()) {
    await expect(openServiceBtn).toBeVisible({ timeout: 5_000 })
    await openServiceBtn.click()
  }
  await expect(page.getByTestId('commerce-hall-panel')).toBeVisible({ timeout: 10_000 })
  if (tab !== 'merchant') {
    await page.getByTestId(`commerce-tab-${tab}`).click()
  }
}

export async function sailFromVanTeDaoToThuyVan(page: Page): Promise<void> {
  const zoneEl = page.getByTestId('hud-zone')
  if ((await zoneEl.innerText()).trim() === 'Thủy Vân Trấn') return
  await page.getByTestId('btn-open-relays').click()
  await expect(page.getByTestId('relay-travel-modal')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('relay-harbor-mode-tabs')).toHaveCount(0)
  const thuyVanPin = page.getByTestId('map-node-zone-town_gia_hung')
  await expect(thuyVanPin).toBeEnabled({ timeout: 15_000 })
  await thuyVanPin.click()
  await expect(page.getByTestId('map-node-popover')).toBeVisible({ timeout: 5_000 })
  const confirmBtn = page.getByTestId('btn-confirm-map-travel')
  await expect(confirmBtn).toBeEnabled({ timeout: 5_000 })
  await confirmBtn.click()
  await expect(zoneEl).toHaveText('Thủy Vân Trấn', { timeout: 60_000 })
  await expect
    .poll(async () => (await readWorldSceneDiag(page)).activeZoneId, { timeout: 60_000 })
    .toBe('town_gia_hung')
  await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, { timeout: 60_000 })
}

export async function travelRelayFromMainland(
  page: Page,
  _relayId: string,
  expectedZoneTitle: string,
  expectedZoneId: string,
): Promise<void> {
  await page.getByTestId('btn-open-relays').click()
  await expect(page.getByTestId('relay-travel-modal')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('relay-harbor-mode-tabs')).toHaveCount(0)
  const destPin = page.getByTestId(`map-node-zone-${expectedZoneId}`)
  await expect(destPin).toBeEnabled({ timeout: 10_000 })
  await destPin.click()
  await expect(page.getByTestId('map-node-popover')).toBeVisible({ timeout: 5_000 })
  const confirmBtn = page.getByTestId('btn-confirm-map-travel')
  await expect(confirmBtn).toBeEnabled({ timeout: 5_000 })
  await confirmBtn.click()
  await expect(page.getByTestId('hud-zone')).toHaveText(expectedZoneTitle, { timeout: 60_000 })
  await expect
    .poll(async () => (await readWorldSceneDiag(page)).activeZoneId, { timeout: 60_000 })
    .toBe(expectedZoneId)
  await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, { timeout: 60_000 })
}

export async function installMutedAudioInitScript(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'hiep_khach_hanh.audio_prefs.v1',
      JSON.stringify({
        enabled: false,
        masterVolume: 0.8,
        musicVolume: 0.6,
        ambientVolume: 0.65,
        sfxVolume: 0.75,
        uiVolume: 0.75,
        reducedMotion: false,
        dofEnabled: true,
      }),
    )
  })
}

export async function toggleAutoCombatWithKeyG(page: Page, desiredActive: boolean): Promise<void> {
  const btn = page.getByTestId('btn-toggle-auto')
  await expect(btn).toBeVisible({ timeout: 10_000 })
  const isActive = await btn.evaluate(
    (el) => el.classList.contains('is-active') || el.classList.contains('is-active-gold'),
  )
  if (isActive === desiredActive) return

  await blurFocusedWorldUi(page)
  await page.keyboard.press('KeyG')
  if (desiredActive) {
    await expect(btn).toHaveClass(/is-active(?:-gold)?/, { timeout: 5_000 })
  } else {
    await expect(btn).not.toHaveClass(/is-active(?:-gold)?/, { timeout: 5_000 })
  }
}
