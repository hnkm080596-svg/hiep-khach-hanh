// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import type { SkillSlotHudContract } from '@/core/combat/WeaponCastValidator'
import type { WorldActorVisualState, WorldSkillSlotHudState } from '@/core/contracts/worldRuntime'
import { RESOURCE_POOLS_MODULE_ID } from '@/core/economy/ResourcePoolsModule'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '@/data/maps/starterZoneManifest'
import { computeGuidingWindWaypoints, resolveBiomeWindPalette, Ws3dGuidingWindController } from '@/game/ws3d/ws3dGuidingWind'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import WorldBossBarHud from './WorldBossBarHud.vue'
import CombatConsumableQuickbar from './CombatConsumableQuickbar.vue'
import CombatVitalsHud from './CombatVitalsHud.vue'
import HudUtilityTray from './HudUtilityTray.vue'
import SkillBarHud from './SkillBarHud.vue'
import WorldChatLogCard from './WorldChatLogCard.vue'
import WorldCombatHudOverlay from './WorldCombatHudOverlay.vue'
import WorldHudHeader from './WorldHudHeader.vue'
import WorldLShapeDock from './WorldLShapeDock.vue'
import WorldTopLeftDock from './WorldTopLeftDock.vue'
import WorldZoneMinimap from './WorldZoneMinimap.vue'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'

function setNestedKey(target: Record<string, unknown>, dotPath: string, value: string): void {
  const parts = dotPath.split('.')
  let cur: Record<string, unknown> = target
  for (let i = 0; i < parts.length - 1; i += 1) {
    const seg = parts[i]!
    const existing = cur[seg]
    if (!existing || typeof existing !== 'object') cur[seg] = {}
    cur = cur[seg] as Record<string, unknown>
  }
  cur[parts[parts.length - 1]!] = value
}

function buildMergedMessages(): { vi: typeof viLocale; en: typeof en } {
  const viMsg = structuredClone(viLocale)
  const enMsg = structuredClone(en)
  const additions: Record<string, readonly [string, string]> = {
    'hud.worldMode.solo': ['Độc Hành', 'Solo'],
    'hud.layerTag': ['Tầng {layer}', 'Layer {layer}'],
    'hud.traDao.title': ['Trà Đạo Chuyển Khí (3 Nguồn 24g)', 'Tea Dao Qi Exchange (3x 24h Pools)'],
    'hud.traDao.subtitle': ['Phí chuyển 20% | Giới hạn 30%/ngày', '20% fee | 30%/day cap'],
    'hud.traDao.fromLabel': ['Nguồn xuất', 'Source Pool'],
    'hud.traDao.toLabel': ['Nguồn nhận', 'Target Pool'],
    'hud.traDao.convertPctBtn': ['Chuyển {pct}%', 'Transfer {pct}%'],
    'hud.traDao.dailyOut': ['Đã xuất: {pct}% / 30%', 'Out: {pct}% / 30%'],
    'hud.traDao.dailyIn': ['Đã nhập: {pct}% / 30%', 'In: {pct}% / 30%'],
    'hud.traDao.success': ['Chuyển khí thành công.', 'Qi transferred successfully.'],
    'hud.minimap.openMapHint': ['Mở Sơn Hà Đồ [M]', 'Open World Map [M]'],
    'hud.combatV3.basicGuardBadge': ['Hộ Thủ 0.15g', 'Basic Guard 0.15s'],
    'hud.combatV3.offNatureBadge': ['Nghịch Tướng x0.67', 'Off-Nature x0.67'],
    'hud.combatV3.exchangeBypassBadge': ['Đổi Tướng', 'Nature Swap'],
    'hud.combatV3.wrongWeaponBadge': ['Sai Binh Khí', 'Wrong Weapon'],
    'hud.combatV3.breakGaugeLabel': ['Thế Phá', 'Posture'],
    'hud.combatV3.postureBrokenLabel': ['Vỡ Thế!', 'Posture Broken!'],
    'hud.combatV3.windupLabel': ['Chuẩn bị ra chiêu', 'Winding up strike'],
    'hud.combatV3.interactPrefix': ['[E] Tương tác: {target}', '[E] Interact: {target}'],
    'hud.combatV3.cycleTargetBtn': ['Đổi [T]', 'Next [T]'],
    'hud.combatV3.pulseWindBtn': ['Kim Tuyến [F]', 'Thread [F]'],
  }
  for (const [k, [v, e]] of Object.entries(additions)) {
    setNestedKey(viMsg as unknown as Record<string, unknown>, k, v)
    setNestedKey(enMsg as unknown as Record<string, unknown>, k, e)
  }
  return { vi: viMsg, en: enMsg }
}

function mountReactive(component: Component, propsObj: Record<string, unknown>) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: buildMergedMessages(),
  })
  const host = document.createElement('div')
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(pinia).use(i18n)
  app.mount(host)
  return { host, state, unmount: () => app.unmount() }
}

const SAMPLE_SLOTS: readonly WorldSkillSlotHudState[] = [
  { slotId: 'auto', keyLabel: 'LMB/1', skillId: 'vo_mon_tam_bo_quyen', nameKey: 'skills.vo_mon_tam_bo_quyen.name', element: 'physical', mpCost: 0, cooldownSec: 0, remainingCooldownSec: 0, engageRangePx: 86, isReady: true, locked: false },
  { slotId: 'special', keyLabel: 'RMB/2', skillId: 'vo_mon_liem_hoa_chuong', nameKey: 'skills.vo_mon_liem_hoa_chuong.name', element: 'fire', mpCost: 12, cooldownSec: 5, remainingCooldownSec: 1.5, engageRangePx: 140, isReady: false, locked: false },
  { slotId: 'agile', keyLabel: 'Space/3', skillId: 'vo_mon_lac_bo_than_phap', nameKey: 'skills.vo_mon_lac_bo_than_phap.name', element: 'wood', mpCost: 8, cooldownSec: 4, remainingCooldownSec: 0, engageRangePx: 200, isReady: true, locked: false },
  { slotId: 'ultimate', keyLabel: 'R/4', skillId: 'vo_mon_cuu_cung_chan_dia', nameKey: 'skills.vo_mon_cuu_cung_chan_dia.name', element: 'earth', mpCost: 25, cooldownSec: 12, remainingCooldownSec: 0, engageRangePx: 180, isReady: true, locked: true },
]

const SAMPLE_V3_SKILLS: readonly SkillSlotHudContract[] = [
  { slotKey: 'slot1', skillId: 'vo_dang_thai_cuc_kiem', castBlockReason: null, requiredWeaponTypes: ['kiem'], pianxiangType: 'rou', effectiveMpCost: 22, offNaturePenalty: true, exchangePianxiangActive: false, penaltyBypassReason: null, isParrySkill: false },
  { slotKey: 'slot2', skillId: null, castBlockReason: null, requiredWeaponTypes: ['any'], pianxiangType: 'gang', effectiveMpCost: 0, offNaturePenalty: false, exchangePianxiangActive: false, penaltyBypassReason: null, isParrySkill: false },
  { slotKey: 'slot3', skillId: 'giang_ho_kim_nhan_cong', castBlockReason: 'wrong_weapon', requiredWeaponTypes: ['kiem'], pianxiangType: 'yin', effectiveMpCost: 10, offNaturePenalty: false, exchangePianxiangActive: false, penaltyBypassReason: null, isParrySkill: false },
  { slotKey: 'slot4', skillId: null, castBlockReason: null, requiredWeaponTypes: ['any'], pianxiangType: 'gang', effectiveMpCost: 0, offNaturePenalty: false, exchangePianxiangActive: false, penaltyBypassReason: null, isParrySkill: false },
]

const SAMPLE_TARGET: WorldActorVisualState = {
  id: 'enemy_boss_1',
  kind: 'enemy',
  templateId: 'boss_tam_ma_tong_su',
  spritePackId: 'boss_tam_ma_tong_su',
  displayName: 'Tâm Ma Thủ Lĩnh',
  x: 1950,
  y: 1180,
  facing: 'south',
  pose: 'attack',
  hp: 420,
  maxHp: 500,
  mp: 100,
  maxMp: 100,
  ward: 40,
  earthArmor: 0,
  alive: true,
  moveSpeedPxPerSec: 105,
  isMoving: false,
  isResting: false,
  isSelectedTarget: true,
  tier: 'boss',
  element: 'fire',
  hitFlashRemainingMs: 0,
  activeSeals: [{ element: 'fire', stacks: 2, remainingSec: 4 }],
  breakGauge: 60,
  maxBreakGauge: 100,
  isBroken: false,
}

describe('Wave 2 HUD, Minimap, Resource Pools, and A* Guiding Wind', () => {
  it('renders WorldCombatHudOverlay with Dark Souls diamond, V3 contracts, Ghost HP drain, Boss breakGauge/windup, and [E] interact', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const castSpy = vi.fn()
    const toggleAutoAttackSpy = vi.fn()
    const interactSpy = vi.fn()
    const overlay = mountReactive(WorldCombatHudOverlay, {
      playerDisplayName: 'Hiệp Khách',
      hp: 400,
      maxHp: 500,
      mp: 120,
      maxMp: 150,
      ward: 35,
      alive: true,
      isInCombat: true,
      isResting: false,
      combatExp: 42,
      insightPool: 18,
      stamina: 90,
      staminaMax: 100,
      chuThienRemainderSeconds: 15,
      selectedTarget: { ...SAMPLE_TARGET },
      skillSlots: SAMPLE_SLOTS,
      skillBarContracts: SAMPLE_V3_SKILLS,
      autoCombatEnabled: false,
      savedVisible: false,
      audioMuted: false,
      collisionDebugVisible: false,
      nearestInteractable: { kind: 'npc', id: 'npc_truong_thon', label: 'Trưởng Thôn' },
      canPulseGuidingWind: true,
      onCastSkill: castSpy,
      onToggleAutoAttack: toggleAutoAttackSpy,
      onInteract: interactSpy,
    })

    for (const id of [
      'hud-skill-bar', 'world-combat-ds-cluster', 'skill-slot-auto',
      'skill-slot-agile',
      'btn-toggle-rest', 'btn-toggle-auto', 'vitals-chuthien-filament',
      'hud-combat-vitals', 'player-battle-stamina-bar', 'hud-target-frame', 'target-break-gauge', 'target-windup-bar',
      'world-interact-prompt',
    ]) {
      expect(overlay.host.querySelector(`[data-testid="${id}"]`), `Missing ${id}`).not.toBeNull()
    }
    expect(overlay.host.querySelector('[data-testid="btn-pulse-guiding-wind"]')).toBeNull()
    expect(overlay.host.querySelector('[data-testid="player-earth-armor-pill"]')).toBeNull()
    expect(overlay.host.querySelector('[data-testid="vitals-combat-exp"]')).toBeNull()
    expect(overlay.host.querySelector('[data-testid="skill-slot-parry"]')).toBeNull()
    expect(overlay.host.querySelector('[data-testid="skill-slot-special"]')).toBeNull()
    expect(overlay.host.querySelector('[data-testid="skill-slot-ultimate"]')).toBeNull()

    const topLeft = mountReactive(WorldTopLeftDock, {
      zone: STARTER_ZONE_DEF,
      groundManifest: STARTER_ZONE_GROUND_MANIFEST,
      playerPos: { x: 1850, y: 1120 },
      simTickCount: 4,
      simElapsedSeconds: 0.25,
      audioMuted: false,
      savedVisible: false,
    })
    for (const id of ['btn-open-relays', 'btn-toggle-mute', 'btn-open-settings', 'hud-sim-clock', 'hud-zone']) {
      expect(topLeft.host.querySelector(`[data-testid="${id}"]`), `Missing top-left ${id}`).not.toBeNull()
    }
    expect(topLeft.host.querySelector('[data-testid="btn-save-now"]')).toBeNull()
    expect(topLeft.host.textContent).not.toContain('Lưu')
    expect(topLeft.host.querySelector('[data-testid="btn-return-title"]')).toBeNull()
    topLeft.unmount()

    const chatBox = mountReactive(WorldChatLogCard, { playerDisplayName: 'Hiệp Khách', worldMode: 'solo' })
    const chatCardEl = chatBox.host.querySelector('[data-testid="world-chat-card"]')
    expect(chatCardEl?.classList.contains('is-collapsed')).toBe(false)
    expect(chatCardEl?.classList.contains('is-four-tabs')).toBe(false)
    expect(chatBox.host.querySelector('[data-testid="btn-toggle-chat-expand"]')).toBeNull()
    const collapseBtn = chatBox.host.querySelector('[data-testid="btn-toggle-chat-collapse"]') as HTMLButtonElement | null
    expect(collapseBtn).not.toBeNull()
    collapseBtn?.click()
    await nextTick()
    expect(chatCardEl?.classList.contains('is-collapsed')).toBe(true)
    expect(chatBox.host.querySelector('[data-testid="chat-tab-jianghu"]')).toBeNull()
    expect(chatBox.host.querySelector('[data-testid="world-chat-input"]')).toBeNull()
    chatBox.state.worldMode = 'online_hub'
    await nextTick()
    expect(chatCardEl?.classList.contains('is-four-tabs')).toBe(true)
    expect(chatBox.host.querySelector('[data-testid="chat-tab-jianghu"]')).not.toBeNull()
    collapseBtn?.click()
    await nextTick()
    expect(chatCardEl?.classList.contains('is-collapsed')).toBe(false)
    expect(chatBox.host.querySelector('[data-testid="world-chat-input"]')).not.toBeNull()
    chatBox.unmount()

    expect(overlay.host.querySelector('[data-testid="skill-v3-badge-auto"]')?.textContent).toContain('x0.67')
    expect(overlay.host.querySelector('[data-testid="skill-v3-badge-agile"]')?.textContent).toContain('Sai Binh Khí')

    // Dropping player & target HP spawns ghost drain bars
    overlay.state.hp = 250
    overlay.state.selectedTarget = { ...SAMPLE_TARGET, hp: 280 }
    await nextTick()
    expect(overlay.host.querySelector('[data-testid="player-hp-ghost"]')).not.toBeNull()
    expect(overlay.host.querySelector('[data-testid="target-hp-ghost"]')).not.toBeNull()

    ;(overlay.host.querySelector('[data-testid="skill-slot-auto"]') as HTMLButtonElement).click()
    expect(toggleAutoAttackSpy).toHaveBeenCalledTimes(1)
    ;(overlay.host.querySelector('[data-testid="skill-slot-agile"]') as HTMLButtonElement).click()
    expect(castSpy).toHaveBeenCalledWith('agile')
    ;(overlay.host.querySelector('[data-testid="world-interact-prompt"]') as HTMLButtonElement).click()
    expect(interactSpy).toHaveBeenCalledTimes(1)

    overlay.unmount()
    expect(warnSpy.mock.calls.filter((c) => String(c[0] ?? '').includes('[intlify]'))).toEqual([])
    warnSpy.mockRestore()
  })

  it('renders WorldHudHeader 3-pool Tra Dao popover and WorldM2Toolbar 6-icon QCBH dock cleanly', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const coord = new SessionCoordinator()
    coord.bootOrRestore()
    const v3 = coord.exportV3UiContracts('solo')

    const header = mountReactive(WorldHudHeader, {
      activeRealmId: 'postnatal',
      activeSectId: null,
      currentZoneId: 'zone_starter_courtyard',
      simTickCount: 5,
      simElapsedSeconds: 0.4,
      phaserReady: true,
      v3Contracts: v3,
      onConvertPool: (payload: { fromPool: string; toPool: string; requestedOutPct: number }) => {
        coord.dispatchKernelCommand({ moduleId: RESOURCE_POOLS_MODULE_ID, action: 'convert_pool_pct', payload })
        header.state.v3Contracts = coord.exportV3UiContracts('solo')
      },
    })

    expect(header.host.querySelector('[data-testid="hud-pool-activity"]')?.textContent).toContain('240/240')
    expect(header.host.querySelector('[data-testid="hud-pool-spirit"]')?.textContent).toContain('240/240')
    expect(header.host.querySelector('[data-testid="hud-pool-stamina"]')?.textContent).toContain('480/480')
    expect(header.host.querySelector('[data-testid="hud-mood-pill"]')).toBeNull()
    expect(header.host.textContent).not.toContain('|')

    ;(header.host.querySelector('[data-testid="btn-open-tra-dao-popover"]') as HTMLButtonElement).click()
    await nextTick()
    expect(header.host.querySelector('[data-testid="world-resource-pool-popover"]')).not.toBeNull()
    expect(header.host.querySelector('[data-testid="popover-mood-pill"]')?.textContent).toContain('85/100')

    // Select target combatStamina (since spirit is already 240/240 full) and convert 10%
    ;(header.host.querySelector('[data-testid="btn-tra-dao-to-combatStamina"]') as HTMLButtonElement).click()
    await nextTick()
    coord.dispatchKernelCommand({ moduleId: RESOURCE_POOLS_MODULE_ID, action: 'spend_pool', payload: { poolKey: 'combatStamina', amount: 120 } })
    header.state.v3Contracts = coord.exportV3UiContracts('solo')
    await nextTick()
    ;(header.host.querySelector('[data-testid="btn-tra-dao-convert-10"]') as HTMLButtonElement).click()
    await nextTick()
    expect(header.host.querySelector('[data-testid="hud-pool-activity"]')?.textContent).toContain('216/240')
    header.unmount()

    const toolbar = mountReactive(WorldLShapeDock, {
      collapsed: true,
      activeDrawer: 'progression',
      badges: { progression: true, dungeon_bestiary: 2 },
    })
    expect(toolbar.host.querySelectorAll('.wuxia-dock-btn')).toHaveLength(9)
    expect(toolbar.host.querySelector('[data-testid="dock-master-label"]')?.textContent).toContain('Mục Lục [Tab]')
    expect(toolbar.host.querySelector('[data-testid="btn-dock-settings"]')).toBeNull()
    expect(toolbar.host.querySelector('[data-testid="home-dock-master-toggle"]')?.getAttribute('aria-expanded')).toBe('false')
    expect(toolbar.host.querySelector('[data-testid="btn-drawer-natal_weapon"]')).toBeNull()
    expect(toolbar.host.querySelector('[data-testid="btn-drawer-multiplayer_hub"]')).toBeNull()
    expect(toolbar.host.querySelector('[data-testid="btn-drawer-profession_market"]')).toBeNull()
    expect(toolbar.host.querySelector('[data-testid="btn-drawer-merchant"]')).toBeNull()
    expect(toolbar.host.querySelector('[data-testid="badge-drawer-progression"]')?.textContent).toContain('!')
    expect(toolbar.host.querySelector('[data-testid="badge-drawer-dungeon_bestiary"]')?.textContent).toContain('2')
    toolbar.unmount()

    expect(warnSpy.mock.calls.filter((c) => String(c[0] ?? '').includes('[intlify]'))).toEqual([])
    warnSpy.mockRestore()
  })

  it('renders WorldZoneMinimap markers & route and computes A* obstacle-avoiding Guiding Wind waypoints', () => {
    const openMapSpy = vi.fn()
    const minimap = mountReactive(WorldZoneMinimap, {
      zone: STARTER_ZONE_DEF,
      groundManifest: STARTER_ZONE_GROUND_MANIFEST,
      playerPos: { x: 1850, y: 1120 },
      playerFacing: 'east',
      enemies: [{ ...SAMPLE_TARGET, x: 2560, y: 1200 }],
      boats: [{ id: 'boat_1', x: 1400, y: 1500 }],
      guidingWaypoints: [{ x: 1850, y: 1120 }, { x: 1900, y: 1350 }, { x: 1910, y: 1594 }],
      guidingTarget: { x: 1910, y: 1594 },
      onOpenMap: openMapSpy,
    })

    expect(minimap.host.querySelector('[data-testid="minimap-svg"]')).not.toBeNull()
    expect(minimap.host.querySelector('[data-testid="minimap-player-arrow"]')).not.toBeNull()
    expect(minimap.host.querySelector('[data-testid="minimap-guide-route"]')).not.toBeNull()
    expect(minimap.host.querySelector('[data-testid="minimap-boat-dot"]')).not.toBeNull()
    expect(minimap.host.querySelector('[data-testid="minimap-enemy-dot"]')).not.toBeNull()
    ;(minimap.host.querySelector('[data-testid="btn-open-relays"]') as HTMLButtonElement).click()
    expect(openMapSpy).toHaveBeenCalledTimes(1)
    minimap.unmount()

    // Synthetic zone with central wall collider forcing A* detour
    const walledZone: WorldZoneDef = {
      ...STARTER_ZONE_DEF,
      id: 'test_walled_zone',
      width: 1000,
      height: 800,
      colliders: [{ id: 'wall_center', x: 420, y: 180, width: 160, height: 460 }],
      portals: [],
      relayStations: [],
    }
    const waypoints = computeGuidingWindWaypoints({
      startCore: { x: 200, y: 400 },
      goalCore: { x: 800, y: 400 },
      zoneDef: walledZone,
      cellSizePx: 60,
    })
    expect(waypoints.length).toBeGreaterThanOrEqual(3)
    const detoursAroundWall = waypoints.some((pt) => pt.y < 180 || pt.y > 640)
    expect(detoursAroundWall).toBe(true)

    const peachPalette = resolveBiomeWindPalette('sect_dao_hoa_dao')
    expect(peachPalette.particleA).toBe(0xff8cb6)
    expect(peachPalette.particleA).not.toBe(resolveBiomeWindPalette('sect_ngu_doc').particleA)
    const windCtrl = new Ws3dGuidingWindController()
    windCtrl.setNavigationContext({
      zoneDef: walledZone,
      heightfield: null,
      coordMapper: { pxPerMeterX: 46, pxPerMeterZ: 28.52, coreToWorldXZ: (x, y) => ({ wx: x / 46, wz: y / 28.52 }), worldXZToCore: (wx, wz) => ({ x: wx * 46, y: wz * 28.52 }) },
      groundHeightFn: () => 0,
    })
    windCtrl.setTarget({ x: 800, y: 400 })
    windCtrl.update(0.25, 200, 400)
    expect(windCtrl.getStats().active).toBe(true)
    expect(windCtrl.getStats().waypointCount).toBeGreaterThanOrEqual(3)
    expect(windCtrl.triggerPulse(4.5)).toBe(true)
    expect(windCtrl.getStats().pulsing).toBe(true)

    // Verify 1-mesh Kim Tuyen Dan Lo full-span golden filament (zero destination seal/beacon/motes).
    const threadMesh = windCtrl.root.getObjectByName('WS3D_KimTuyenThread') as {
      visible?: boolean
      material?: { uniforms?: { uSparkDistM?: { value: number } } }
      geometry?: {
        getAttribute?: (k: string) => {
          count: number
          getX: (i: number) => number
          getY: (i: number) => number
          getZ: (i: number) => number
        }
      }
    }
    expect(threadMesh?.visible).toBe(true)
    expect(windCtrl.root.getObjectByName('WS3D_KimTuyenSeal')).toBeUndefined()
    expect(windCtrl.root.getObjectByName('WS3D_KimTuyenBeacon')).toBeUndefined()
    expect(windCtrl.root.getObjectByName('WS3D_KimTuyenMotes')).toBeUndefined()
    expect(windCtrl.root.children).toHaveLength(1)

    const posAttr = threadMesh?.geometry?.getAttribute?.('position')
    const distAttr = threadMesh?.geometry?.getAttribute?.('aDistM')
    const lifeAttr = threadMesh?.geometry?.getAttribute?.('aLife')
    expect(posAttr).toBeDefined()
    expect(distAttr).toBeDefined()
    expect(lifeAttr).toBeDefined()
    expect(posAttr?.count).toBe(402)
    let minY = Infinity
    let maxY = -Infinity
    for (let i = 0; i < (posAttr?.count ?? 0); i += 1) {
      const vx = posAttr!.getX(i)
      const vy = posAttr!.getY(i)
      const vz = posAttr!.getZ(i)
      expect(Number.isFinite(vx) && Number.isFinite(vy) && Number.isFinite(vz)).toBe(true)
      if (vy < minY) minY = vy
      if (vy > maxY) maxY = vy
    }
    const startCenterY = (posAttr!.getY(0) + posAttr!.getY(1)) * 0.5
    const endCenterX = (posAttr!.getX(posAttr!.count - 2) + posAttr!.getX(posAttr!.count - 1)) * 0.5
    const endCenterZ = (posAttr!.getZ(posAttr!.count - 2) + posAttr!.getZ(posAttr!.count - 1)) * 0.5
    expect(startCenterY).toBeGreaterThan(0.3)
    expect(startCenterY).toBeLessThan(0.6)
    expect(minY).toBeGreaterThanOrEqual(0.05)
    expect(maxY).toBeLessThan(0.6)
    expect(distAttr!.getX(distAttr!.count - 1)).toBeGreaterThan(15.0)
    expect(Math.hypot(endCenterX - 800 / 46, endCenterZ - 400 / 28.52)).toBeLessThan(0.35)

    // Verify flat open path spans full hero-to-destination along +X, fires periodic electric sparks while pulsing settles false after 7.5s, and smoothly tapers near arrival.
    const flatWind = new Ws3dGuidingWindController()
    flatWind.setNavigationContext({
      zoneDef: { ...walledZone, colliders: [] },
      heightfield: null,
      coordMapper: { pxPerMeterX: 46, pxPerMeterZ: 28.52, coreToWorldXZ: (x, y) => ({ wx: x / 46, wz: y / 28.52 }), worldXZToCore: (wx, wz) => ({ x: wx * 46, y: wz * 28.52 }) },
      groundHeightFn: () => 0,
    })
    flatWind.setTarget({ x: 900, y: 400 })
    const flatMesh = flatWind.root.getObjectByName('WS3D_KimTuyenThread') as typeof threadMesh
    let sawLull = false
    let prevPeriodicSpark = -10
    let sawPeriodicSparkAdvance = false
    for (let step = 0; step < 30; step += 1) {
      flatWind.update(0.25, 200, 400)
      const curSpark = flatMesh.material?.uniforms?.uSparkDistM?.value ?? -10
      if (curSpark < 0) {
        sawLull = true
      } else if (sawLull && prevPeriodicSpark >= 0 && curSpark > prevPeriodicSpark) {
        sawPeriodicSparkAdvance = true
      }
      if (sawLull) prevPeriodicSpark = curSpark
    }
    expect(flatWind.getStats().pulsing).toBe(false)
    expect(sawLull).toBe(true)
    expect(sawPeriodicSparkAdvance).toBe(true)
    const flatPos = flatMesh.geometry!.getAttribute!('position')
    const flatLife = flatMesh.geometry!.getAttribute!('aLife')
    const heroX = 200 / 46
    const heroZ = 400 / 28.52
    let maxLatDeviation = 0
    for (let i = 0; i < flatPos.count; i += 2) {
      expect(flatPos.getX(i)).toBeGreaterThanOrEqual(heroX - 0.5)
      maxLatDeviation = Math.max(maxLatDeviation, Math.abs(flatPos.getZ(i) - heroZ))
    }
    const flatEndX = (flatPos.getX(flatPos.count - 2) + flatPos.getX(flatPos.count - 1)) * 0.5
    expect(flatEndX - heroX).toBeGreaterThan(14.5)
    expect(maxLatDeviation).toBeLessThan(0.8)

    // Triggering [F] launches an immediate electric-gold spark (uSparkDistM advancing monotonically in meters).
    flatWind.triggerPulse(1.2)
    flatWind.update(0.1, 200, 400)
    const sparkEarly = flatMesh.material?.uniforms?.uSparkDistM?.value ?? -10
    flatWind.update(0.2, 200, 400)
    const sparkLate = flatMesh.material?.uniforms?.uSparkDistM?.value ?? -10
    expect(sparkEarly).toBeGreaterThan(0)
    expect(sparkLate).toBeGreaterThan(sparkEarly)

    // Approaching target (< 3.6m -> ~0.98m) smoothly tapers filament life rather than snapping at full opacity.
    flatWind.update(0.016, 855, 400)
    let maxNearLife = 0
    for (let i = 0; i < flatLife.count; i += 1) {
      maxNearLife = Math.max(maxNearLife, flatLife.getX(i))
    }
    expect(maxNearLife).toBeGreaterThan(0)
    expect(maxNearLife).toBeLessThan(0.25)

    flatWind.dispose()
    windCtrl.dispose()
  })

  it('updates SkillBarHud key badges across control schemes, keeps [Q] retired, and dims low-stamina [1] slot', async () => {
    const overlay = mountReactive(WorldCombatHudOverlay, {
      playerDisplayName: 'Hiệp Khách',
      hp: 800,
      maxHp: 1000,
      mp: 150,
      maxMp: 200,
      battleStamina: 80,
      maxBattleStamina: 80,
      autoStaminaCost: 6,
      controlScheme: 'mouse_keyboard' as const,
      ward: 0,
      alive: true,
      isInCombat: true,
      isResting: false,
      combatExp: 0,
      insightPool: 0,
      chuThienRemainderSeconds: 0,
      selectedTarget: null,
      skillSlots: SAMPLE_SLOTS,
      skillBarContracts: SAMPLE_V3_SKILLS,
      autoCombatEnabled: false,
    })

    expect(overlay.host.querySelector('.parry-diamond-wrap')).toBeNull()
    expect(overlay.host.querySelector('[data-testid="skill-slot-parry"]')).toBeNull()
    expect(overlay.host.querySelectorAll('.ds-cell.is-low-stamina')).toHaveLength(0)

    overlay.state.controlScheme = 'keyboard_only'
    overlay.state.battleStamina = 4
    await nextTick()

    expect(overlay.host.querySelector('[data-testid="hud-skill-bar"]')?.textContent).toContain('1 / U')
    expect(overlay.host.querySelector('[data-testid="hud-skill-bar"]')?.textContent).toContain(viLocale.hud.combatV3.skillCaptionAuto)
    expect(overlay.host.querySelector('[data-testid="hud-skill-bar"]')?.textContent).toContain(viLocale.hud.combatV3.skillCaptionAgile)
    expect(overlay.host.querySelector('[data-testid="hud-skill-bar"]')?.textContent).not.toContain('Q/L')
    expect(overlay.host.querySelectorAll('.ds-cell.is-low-stamina')).toHaveLength(1)

    overlay.unmount()
  })

  it('renders simultaneous debuffs, active buff strip, Chu Thien filament, keycaps Z/G/H, empty Than Phap text, Boss Ngu Tinh seal, and 4-slot consumables', async () => {
    const vitals = mountReactive(CombatVitalsHud, {
      playerDisplayName: 'Hiệp Khách',
      hp: 800,
      maxHp: 1000,
      mp: 150,
      maxMp: 200,
      ward: 50,
      alive: true,
      isInCombat: true,
      isResting: false,
      autoCombatEnabled: false,
      mountTier: 1,
      mountRideEnabled: true,
      chuThienRemainderSeconds: 720,
      nowMs: 10_000,
      poisonedRemainingSec: 4.2,
      internalInjuryRemainingSec: 6.8,
      activeConsumableBuffs: [
        {
          consumableId: 'ruou_hau_nhi',
          nameKey: 'materials.ruou_hau_nhi',
          isAlcohol: true,
          expiresAtMs: 1_810_000,
          insightBonusMultiplier: 1.25,
          statModifiers: [],
        },
      ],
      activeSongBuffId: 'thanh_tam_pho',
      activeSongExpiresAtMs: 310_000,
      activeXinfaPassiveIds: ['psv_co_ban'],
    })

    // Simultaneous Poisoned + Internal Injury debuff chips
    expect(vitals.host.querySelector('[data-testid="player-poisoned-chip"]')?.textContent).toContain('Trúng Độc')
    expect(vitals.host.querySelector('[data-testid="player-internal-injury-chip"]')?.textContent).toContain('Nội Thương')

    // Active Buff Strip (Wine + Cam Dai Song + Xinfa)
    expect(vitals.host.querySelector('[data-testid="buff-chip-wine-ruou_hau_nhi"]')).not.toBeNull()
    expect(vitals.host.querySelector('[data-testid="buff-chip-song-thanh_tam_pho"]')).not.toBeNull()
    expect(vitals.host.querySelector('[data-testid="buff-chip-xinfa-active"]')).not.toBeNull()

    // Keycaps Z, G, H on bottom utility tray & Chu Thien filament on Top-Left vitals
    const utilityTray = mountReactive(HudUtilityTray, {
      isResting: false,
      isCultivatingChuThien: false,
      autoCombatEnabled: false,
      mountTier: 1,
      mountRideEnabled: true,
    })
    expect(utilityTray.host.querySelector('[data-testid="btn-toggle-rest"]')?.textContent).toContain('Z')
    expect(utilityTray.host.querySelector('[data-testid="btn-toggle-auto"]')?.textContent).toContain('G')
    expect(utilityTray.host.querySelector('[data-testid="btn-toggle-mount"]')?.textContent).toContain('H')
    utilityTray.unmount()
    expect(vitals.host.querySelector('[data-testid="vitals-chuthien-filament"]')?.getAttribute('title')).toContain('720 / 1440')
    expect(vitals.host.querySelector('[data-testid="player-earth-armor-pill"]')).toBeNull()
    expect(vitals.host.querySelector('[data-testid="vitals-combat-exp"]')).toBeNull()
    vitals.unmount()

    // Empty [Space] agile slot shows "Chưa học Thân Pháp" (both locked and empty_slot_agile runtime state)
    const emptyAgileSlots: WorldSkillSlotHudState[] = [
      SAMPLE_SLOTS[0]!,
      { ...SAMPLE_SLOTS[2]!, locked: true, skillId: '', nameKey: 'hud.skillSlotLockedHint' },
    ]
    const skillBar = mountReactive(SkillBarHud, {
      skillSlots: emptyAgileSlots,
      skillBarContracts: [],
    })
    const agileBtn = skillBar.host.querySelector('[data-testid="skill-slot-agile"]') as HTMLButtonElement
    expect(agileBtn.getAttribute('title')).toContain('Chưa học Thân Pháp')
    expect(agileBtn.dataset.locked).toBe('true')
    skillBar.state.skillSlots = [
      SAMPLE_SLOTS[0]!,
      { ...SAMPLE_SLOTS[2]!, locked: false, skillId: 'empty_slot_agile', nameKey: 'hud.skillSlotLockedHint' },
    ]
    await nextTick()
    expect(agileBtn.getAttribute('title')).toContain('Chưa học Thân Pháp')
    expect(agileBtn.dataset.locked).toBe('true')
    expect(agileBtn.disabled).toBe(true)
    skillBar.unmount()

    // 4-slot Consumable Quickbar starts empty (unassigned), opens picker on click, and renders assigned pills + wine cooldown
    const eq = createDefaultEquipmentSlice(0)
    eq.materials.kim_sang_duoc = 2
    eq.materials.tieu_hoan_dan = 3
    eq.materials.thanh_tam_tra = 2
    eq.materials.ruou_hau_nhi = 4
    eq.materials.ruou_thieu_dao_tu = 5
    const usedIds: string[] = []
    const wineNowMs = 1_000_000
    const quickbar = mountReactive(CombatConsumableQuickbar, {
      equipment: eq,
      nowMs: wineNowMs,
      economy: {
        professionLevels: { metal: 1, wood: 1, water: 1, fire: 1, earth: 1 },
        professionExpByElement: { metal: 0, wood: 0, water: 0, fire: 0, earth: 0 },
        activeJobs: [],
        activeConsumableBuffs: [
          {
            consumableId: 'ruou_hau_nhi',
            nameKey: 'materials.ruou_hau_nhi',
            isAlcohol: true,
            expiresAtMs: wineNowMs - 15_000 + 1_800_000,
            insightBonusMultiplier: 1.25,
            statModifiers: [],
          },
        ],
        dailyConvoyCount: 0,
        dailyConvoyUtcDayBucket: 0,
        contestedNodeReadyAtMs: {},
        silverLedger: { totalSilverEarned: 0, totalSilverSpent: 0, totalMarketTaxPaid: 0, lifetimeMarketEarned: 0, lastResetUtcDayBucket: 0 },
        consignmentListings: [],
        marketMail: [],
        bonusConsignmentSlots: 0,
      },
      onUseConsumable: (id: string) => usedIds.push(id),
    })
    const emptySlots = quickbar.host.querySelectorAll('.consumable-slot.is-empty')
    expect(emptySlots).toHaveLength(4)
    ;(emptySlots[0] as HTMLButtonElement).click()
    await nextTick()
    expect(quickbar.host.querySelector('[data-testid="quickbar-picker-popover"]')).not.toBeNull()
    ;(quickbar.host.querySelector('[data-testid="btn-quickbar-close-picker"]') as HTMLButtonElement).click()
    await nextTick()

    quickbar.state.equipment = {
      ...eq,
      quickbarSlotItemIds: ['kim_sang_duoc', 'tieu_hoan_dan', 'thanh_tam_tra', 'ruou_hau_nhi'],
    }
    await nextTick()
    const slots = quickbar.host.querySelectorAll('.consumable-slot')
    expect(slots).toHaveLength(4)
    expect(quickbar.host.textContent).toContain('4')
    expect(quickbar.host.textContent).toContain('45s')
    ;(slots[0] as HTMLButtonElement).click()
    expect(usedIds).toEqual(['kim_sang_duoc'])
    quickbar.unmount()

    // Boss V3 3-Slice displays Ngu Tinh (Pianxiang) diamond seal + 3-slice HP/Qi bars + ghost HP drain + Aura medallions
    const bossBar = mountReactive(WorldBossBarHud, {
      boss: { ...SAMPLE_TARGET, tier: 'boss', element: 'wood', displayName: 'Độc Long Vương', maxBreakGauge: 200, breakGauge: 180 },
      isSelectedTarget: true,
    })
    expect(bossBar.host.querySelector('[data-testid="boss-pianxiang-seal"]')?.textContent).toContain('Độc')
    expect(bossBar.host.querySelector('img.boss-v3__seal-art')?.getAttribute('src')).toBe('/assets/ui/wuxia-ui/hud-v3/boss-nature-seal@2x.png')
    expect(bossBar.host.querySelector('.boss-v3__hp img.hx-bar__cap--left')?.getAttribute('src')).toBe('/assets/ui/wuxia-ui/hud-v3/bar-std-cap-left@2x.png')
    expect(bossBar.host.querySelector('.boss-v3__qi img.hx-bar__cap--left')?.getAttribute('src')).toBe('/assets/ui/wuxia-ui/hud-v3/bar-thin-cap-left@2x.png')
    bossBar.state.boss = { ...SAMPLE_TARGET, tier: 'boss', element: 'wood', displayName: 'Độc Long Vương', hp: 200, maxHp: 500 }
    await nextTick()
    expect(bossBar.host.querySelector('[data-testid="target-hp-ghost"]')).not.toBeNull()
    bossBar.unmount()
  })
})
