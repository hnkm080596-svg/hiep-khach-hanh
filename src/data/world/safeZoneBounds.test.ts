// Unit tests validating safeZoneBounds across always-safe towns, open combat roads,
// mixed village/sect sanctuaries, and verifying every aggressive/boss spawn is outside safe bounds
// and uses only combat-capable GLB packs.

import { describe, expect, it } from 'vitest'
import { WorldMovementSystem } from '../../core/world/WorldMovementSystem'
import { getWorldZone, registerProductionZone } from '../../core/world/WorldZoneRegistry'
import { GOLDEN_WORLD_BOSSES } from '../dungeons/wuxiaDungeonsCatalog'
import { getWorldSpawnsForZone, WAVE1_ENEMY_TEMPLATES } from '../enemies/wave1Mobs'
import { GOLDEN_WORLD_BOSS_LOCATORS } from '../enemies/wave6WildernessSpawns'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES } from './giaHungTownCatalog'
import {
  isPositionInSafeRegion,
  isZoneAlwaysCombat,
  isZoneAlwaysSafe,
} from './safeZoneBounds'

const ALLOWED_COMBAT_GLB_PACKS = new Set([
  'mob_moc_nhan_za001',
  'mob_son_tac_bc003',
  'mob_dao_khach_giang_ho',
  'mob_thuong_khach_quan_dao',
  'mob_vo_tac_son_lam',
  'mob_cung_thu_luc_lam',
  'mob_am_khi_thu_giang_ho',
  'mob_doc_su_mieu_cuong',
  'mob_tinh_anh_thiet_huyet',
  'mob_tinh_anh_tat_phong',
  'mob_tinh_anh_doc_vu',
  'boss_tam_ma_tong_su',
  'boss_gold_metal',
  'boss_gold_wood',
  'boss_gold_water',
  'boss_gold_fire',
  'boss_gold_earth',
  'boss_ho_kinh_kim_cang',
  'boss_huyet_cot_ma_quan',
  'boss_xich_thiet_lo_chu',
  'boss_van_doc_duoc_vuong',
  'boss_tu_bao_trang_chu',
  'boss_vo_lam_loi_chu',
  'boss_tu_tuong_co_ton',
])

describe('Data: safeZoneBounds and outer combat spawn isolation', () => {
  it('marks homestead and major towns always safe, and open highways always unsafe', () => {
    for (const safeZoneId of ['tieu_vien_gia_vien', 'town_gia_hung', 'town_lac_duong', 'city_lac_duong', 'town_hac_thuy', 'vo_luong_son']) {
      expect(isZoneAlwaysSafe(safeZoneId)).toBe(true)
      expect(isPositionInSafeRegion(safeZoneId, { x: 100, y: 100 })).toBe(true)
      expect(isPositionInSafeRegion(safeZoneId, { x: 3500, y: 1500 })).toBe(true)
    }

    for (const roadId of ['road_so_cap_giang_nam', 'road_hiem_dia_tay_nam']) {
      expect(isZoneAlwaysCombat(roadId)).toBe(true)
      expect(isPositionInSafeRegion(roadId, { x: 2000, y: 1000 })).toBe(false)
    }
  })

  it('protects safeSpawn, NPCs, relays, and portals inside mixed sanctuaries while leaving outer combat zones unsafe', () => {
    const mixedZoneIds = new Set([
      'zone_starter_courtyard',
      'foot_thieu_lam',
      'foot_vo_dang',
      'sect_tung_son_thieu_lam',
      'sect_vo_dang',
      'sect_cai_bang',
      'sect_dao_hoa_dao',
      'sect_ngu_doc',
      'dong_phu_vo_luong_son',
      'dao_hiep_khach',
    ])

    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      if (!mixedZoneIds.has(entry.id)) continue
      const zone = entry.zoneDef
      expect(isPositionInSafeRegion(zone.id, zone.safeSpawn), `${zone.id} safeSpawn must be safe`).toBe(true)
      for (const npc of zone.npcPlacements ?? []) {
        expect(isPositionInSafeRegion(zone.id, npc.position), `${zone.id} npc ${npc.npcId} must be safe`).toBe(true)
      }
      for (const relay of zone.relayStations) {
        expect(isPositionInSafeRegion(zone.id, relay.position), `${zone.id} relay ${relay.id} must be safe`).toBe(true)
      }
      for (const portal of zone.portals) {
        expect(isPositionInSafeRegion(zone.id, { x: portal.x, y: portal.y }), `${zone.id} portal ${portal.id} must be safe`).toBe(true)
      }
    }
  })

  it('keeps ALL aggressive/boss spawns and patrol waypoints strictly outside safeZoneBounds and on combat GLB packs only', () => {
    for (const tpl of Object.values(WAVE1_ENEMY_TEMPLATES)) {
      expect(ALLOWED_COMBAT_GLB_PACKS.has(tpl.spritePackId), `Forbidden GLB pack ${tpl.spritePackId} on ${tpl.templateId}`).toBe(true)
      expect(tpl.spritePackId.startsWith('npc_')).toBe(false)
    }

    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      const spawns = getWorldSpawnsForZone(entry.id)
      for (const spawn of spawns) {
        expect(ALLOWED_COMBAT_GLB_PACKS.has(spawn.spritePackId), `Forbidden GLB pack ${spawn.spritePackId} on ${spawn.spawnId}`).toBe(true)
        expect(WAVE1_ENEMY_TEMPLATES[spawn.templateId], `Missing template ${spawn.templateId}`).toBeDefined()
        if (spawn.isImmortalDummy || spawn.behaviorType === 'passive') continue
        for (const pt of [spawn.position, ...(spawn.patrolWaypoints ?? [])]) {
          expect(
            isPositionInSafeRegion(entry.id, pt),
            `${entry.id} combat spawn ${spawn.spawnId} point (${pt.x},${pt.y}) leaked inside safe sanctuary`,
          ).toBe(false)
        }
      }
    }

    // All 5 Golden World Boss locators must sit in 5 distinct, open, non-locked zones outside safeZoneBounds and on walkable ground.
    const zonesById = new Map(DEFAULT_PRODUCTION_ZONE_ENTRIES.map((e) => [e.id, e.zoneDef] as const))
    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      if (!getWorldZone(entry.id)) registerProductionZone(entry.zoneDef, entry.groundManifest)
    }
    const movement = new WorldMovementSystem()
    const bossIds = Object.keys(GOLDEN_WORLD_BOSS_LOCATORS)
    expect(bossIds).toHaveLength(5)
    expect(GOLDEN_WORLD_BOSSES).toHaveLength(5)
    const distinctZones = new Set<string>()
    for (const boss of GOLDEN_WORLD_BOSSES) {
      const loc = GOLDEN_WORLD_BOSS_LOCATORS[boss.bossId]
      expect(loc).toBeDefined()
      expect(boss.zoneId).toBe(loc!.zoneId)
      const zoneDef = zonesById.get(loc!.zoneId)
      expect(zoneDef).toBeDefined()
      expect(zoneDef?.unlockStoryFlag).toBeUndefined()
      distinctZones.add(loc!.zoneId)

      const spawnSpec = getWorldSpawnsForZone(loc!.zoneId).find((s) => s.spawnId === loc!.spawnId)
      expect(spawnSpec, `Missing spawnSpec for ${boss.bossId} in ${loc!.zoneId}`).toBeDefined()
      for (const pt of [loc!.position, ...(spawnSpec?.patrolWaypoints ?? [])]) {
        expect(isPositionInSafeRegion(loc!.zoneId, pt), `${loc!.bossId} point (${pt.x},${pt.y}) leaked inside safe bounds`).toBe(false)
        expect(movement.isPointBlocked(loc!.zoneId, pt.x, pt.y), `${loc!.bossId} point (${pt.x},${pt.y}) is blocked`).toBe(false)
      }
    }
    expect(distinctZones.size).toBe(5)
  })
})
