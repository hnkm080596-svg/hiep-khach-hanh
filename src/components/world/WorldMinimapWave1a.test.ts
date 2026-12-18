// @vitest-environment jsdom
import { createPinia } from 'pinia'
import { createApp, h, nextTick, type Plugin } from 'vue'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { DU_TIEN_DAO_ZONE_DEF } from '@/data/maps/duTienDaoZoneManifest'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { CANONICAL_MINIMAP_ZONE_IDS, wuxiaZoneMinimapUrl } from '@/ui/wuxiaChrome'
import WorldTopLeftDock from './WorldTopLeftDock.vue'
import WorldZoneMinimap from './WorldZoneMinimap.vue'

function mountWithI18n(
  renderFn: () => ReturnType<typeof h>,
  i18n: Plugin,
  host: HTMLElement,
) {
  const pinia = createPinia()
  const app = createApp({ render: renderFn }).use(pinia).use(i18n)
  app.mount(host)
  return { app, pinia }
}

describe('Wave 1A full-bleed Song-Ming minimap and header utility controls', () => {
  it('resolves baked minimap WebP URLs for all 17 canonical zones with null fallback for synthetic zones', () => {
    expect(CANONICAL_MINIMAP_ZONE_IDS.size).toBe(17)
    for (const zoneId of CANONICAL_MINIMAP_ZONE_IDS) {
      expect(wuxiaZoneMinimapUrl(zoneId)).toBe(`/assets/ws3d/minimaps/${zoneId}.webp`)
    }
    expect(wuxiaZoneMinimapUrl('synthetic_test_zone')).toBeNull()
  })

  it('renders WorldTopLeftDock with full-bleed map (zero vertical pillar frame/footer/btn-save-now) and header mute/settings buttons', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'vi',
      fallbackLocale: 'en',
      messages: { vi: viLocale, en },
    })
    const onOpenMap = vi.fn()
    const onToggleMute = vi.fn()
    const onOpenSettings = vi.fn()

    const host = document.createElement('div')
    document.body.appendChild(host)
    const { app, pinia } = mountWithI18n(
      () =>
        h(WorldTopLeftDock, {
          zone: DU_TIEN_DAO_ZONE_DEF,
          playerPos: DU_TIEN_DAO_ZONE_DEF.safeSpawn,
          playerFacing: 'east',
          enemies: [
            {
              id: 'enemy_1',
              kind: 'enemy',
              templateId: 'mob_bandit',
              spritePackId: 'mob_bandit',
              displayName: 'Sơn Tặc',
              x: 2300,
              y: 1400,
              facing: 'south',
              aimAngleRad: 0,
              pose: 'idle',
              hp: 100,
              maxHp: 100,
              mp: 0,
              maxMp: 0,
              ward: 0,
              earthArmor: 0,
              alive: true,
              hitFlashRemainingMs: 0,
              moveSpeedPxPerSec: 160,
              currentMoveSpeedPxPerSec: 0,
              attackSpeed: 1,
              isMoving: false,
              isResting: false,
              isSelectedTarget: false,
              activeSeals: [],
              equippedWeaponType: 'sword',
              inCombat: false,
              activeAnimSeq: 0,
            },
          ],
          boats: [{ id: 'boat_1', x: 757, y: 1787 }],
          guidingWaypoints: [DU_TIEN_DAO_ZONE_DEF.safeSpawn, { x: 1026, y: 1717 }],
          simTickCount: 42,
          simElapsedSeconds: 12.5,
          audioMuted: false,
          onOpenMap,
          onToggleMute,
          onOpenSettings,
        }),
      i18n,
      host,
    )
    await nextTick()

    const requiredTestIds = [
      'world-top-left-dock',
      'world-zone-minimap',
      'minimap-header-bar',
      'btn-open-relays',
      'minimap-zone-title',
      'hud-zone',
      'minimap-svg',
      'minimap-guide-route',
      'minimap-boat-dot',
      'minimap-enemy-dot',
      'minimap-player-arrow',
      'world-mini-control-bar',
      'hud-sim-clock',
      'btn-toggle-mute',
      'btn-toggle-bgm-play',
      'btn-open-settings',
    ]
    for (const id of requiredTestIds) {
      expect(host.querySelector(`[data-testid="${id}"]`), `Missing testid ${id}`).not.toBeNull()
    }
    expect(host.querySelector('[data-testid="btn-save-now"]')).toBeNull()
    expect(host.querySelector('[data-testid="world-zone-minimap"]')?.textContent).not.toContain('Lưu')
    expect(host.querySelector('[data-testid="world-zone-minimap"]')?.textContent).not.toContain('[M]')
    expect(host.querySelector('.mm-hotkey')).toBeNull()
    expect(host.querySelector('[data-testid="btn-return-title"]')).toBeNull()
    expect(host.querySelector('.mini-status-dot')).toBeNull()
    expect(host.querySelector('[data-testid="hud-bottleneck-advisor"]')).toBeNull()

    // Ornate Song-Ming minimap frame restored without the dark vertical side pillars, with utility footer strip.
    expect(host.querySelector('img.mm-frame-overlay')?.getAttribute('src')).toContain('minimap-unified-frame')
    expect(host.querySelector('.mm-footer-slot')).not.toBeNull()
    expect(host.querySelector('.mm-radar-box')).toBeNull()
    expect(host.querySelector('.advisor-pill')).toBeNull()
    expect(host.innerHTML).not.toContain('character-card-nine-slice-v2')

    // Mute (left), Play/Pause BGM (center), and Settings (right) live neatly inside the bottom minimap utility footer bar.
    const footerBar = host.querySelector('[data-testid="world-mini-control-bar"]')!
    expect(footerBar.classList.contains('mm-footer-slot')).toBe(true)
    const footerButtons = [...footerBar.querySelectorAll('button')].map((b) => b.getAttribute('data-testid'))
    expect(footerButtons).toEqual(['btn-toggle-mute', 'btn-toggle-bgm-play', 'btn-open-settings'])

    const settingsStore = useAuthSettingsStore(pinia)
    expect(settingsStore.bgmMuted).toBe(false)
    ;(host.querySelector('[data-testid="btn-toggle-bgm-play"]') as HTMLButtonElement).click()
    await nextTick()
    expect(settingsStore.bgmMuted).toBe(true)
    ;(host.querySelector('[data-testid="btn-toggle-bgm-play"]') as HTMLButtonElement).click()
    await nextTick()
    expect(settingsStore.bgmMuted).toBe(false)

    const svgEl = host.querySelector('[data-testid="minimap-svg"]')!
    expect(svgEl.getAttribute('preserveAspectRatio')).toBe('xMidYMid slice')

    const mapImg = svgEl.querySelector('image')
    expect(mapImg?.getAttribute('href')).toBe('/assets/ws3d/minimaps/tieu_vien_gia_vien.webp')

    ;(host.querySelector('[data-testid="btn-open-relays"]') as HTMLButtonElement).click()
    ;(host.querySelector('[data-testid="btn-toggle-mute"]') as HTMLButtonElement).click()
    ;(host.querySelector('[data-testid="btn-open-settings"]') as HTMLButtonElement).click()
    expect(onOpenMap).toHaveBeenCalledTimes(1)
    expect(onToggleMute).toHaveBeenCalledTimes(1)
    expect(onOpenSettings).toHaveBeenCalledTimes(1)

    app.unmount()
    host.remove()
  })

  it('frames full-bleed sliced viewBox cleanly with player visible across all 17 canonical zone aspect ratios (1.473..2.509)', async () => {
    const coord = new SessionCoordinator()
    coord.bootOrRestore()
    const i18n = createI18n({
      legacy: false,
      locale: 'vi',
      fallbackLocale: 'en',
      messages: { vi: viLocale, en },
    })

    for (const zoneId of CANONICAL_MINIMAP_ZONE_IDS) {
      const zone = coord.getResolvedWorldZone(zoneId)
      expect(zone, `Missing resolved zone ${zoneId}`).toBeDefined()
      const corners = [
        { x: 40, y: 40 },
        { x: zone!.width - 40, y: zone!.height - 40 },
        zone!.safeSpawn,
      ]
      for (const pos of corners) {
        const host = document.createElement('div')
        const { app } = mountWithI18n(() => h(WorldZoneMinimap, { zone: zone!, playerPos: pos }), i18n, host)
        await nextTick()

        const svg = host.querySelector('[data-testid="minimap-svg"]')!
        expect(svg.getAttribute('preserveAspectRatio')).toBe('xMidYMid slice')
        const [vx, vy, vw, vh] = (svg.getAttribute('viewBox') ?? '')
          .split(/\s+/)
          .map((n) => Number(n))
        expect(vx).toBeGreaterThanOrEqual(0)
        expect(vy).toBeGreaterThanOrEqual(0)
        expect(vx! + vw!).toBeLessThanOrEqual(zone!.width)
        expect(vy! + vh!).toBeLessThanOrEqual(zone!.height)
        expect(vw! / vh!).toBeCloseTo(494 / 247, 1)
        if (zone!.width >= 2000) {
          expect(vw!).toBeLessThanOrEqual(zone!.width * 0.75)
        }
        expect(Math.round(pos.x)).toBeGreaterThanOrEqual(vx!)
        expect(Math.round(pos.x)).toBeLessThanOrEqual(vx! + vw!)
        expect(Math.round(pos.y)).toBeGreaterThanOrEqual(vy!)
        expect(Math.round(pos.y)).toBeLessThanOrEqual(vy! + vh!)
        const arrowTransform = host.querySelector('[data-testid="minimap-player-arrow"]')?.getAttribute('transform') ?? ''
        expect(arrowTransform).toContain(`translate(${Math.round(pos.x)}, ${Math.round(pos.y)})`)
        app.unmount()
      }
    }
  })
})
