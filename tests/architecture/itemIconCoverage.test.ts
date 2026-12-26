// Architecture guard ensuring 100% of canonical equipment, blueprints, minerals, mounts,
// consumables, dishes, fish, herbs, ores, and forging materials resolve to
// existing 128x128 painted Song-Ming icons under public/assets/ui/wuxia-ui/icons/.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveStorageCellIconUrl } from '@/components/common/slotViewVisuals'
import {
  BASIC_BLUEPRINT_CATALOG,
  MASTERWORK_BLUEPRINT_CATALOG,
  PRECIOUS_MINERAL_CATALOG,
} from '@/data/equipment/blueprintsAndMineralsCatalog'
import { SOCKETABLE_COMBAT_SLOTS } from '@/core/contracts/equipment'
import {
  getConsumableMetaById,
  type StorageStackCell,
} from '@/core/equipment/InventoryBagCatalog'
import { MOUNT_BEAST_CATALOG } from '@/data/equipment/mountCatalog'
import { MOUNT_TIER_CATALOG } from '@/core/equipment/MountUpgradeSystem'
import { WEAPON_QUALIFICATION_KEYS } from '@/core/contracts/qualifications'
import { ALCHEMY_POISON_RECIPES } from '@/data/professions/alchemyPoisonRecipes'
import { REAL_HERBS_CATALOG } from '@/data/professions/realHerbsCatalog'
import {
  FARM_CROPS_CATALOG,
  ISLAND_FISH_CATALOG,
  WUXIA_VEGETARIAN_RECIPES,
  WUXIA_WINE_RECIPES,
} from '@/data/professions/wineFishSilkCatalog'
import {
  isMerchantManualEntry,
} from '@/components/equipment/merchantAppraisalHelpers'
import { STARTER_MERCHANT_CATALOG } from '@/data/shops/starterMerchantCatalog'
import {
  CANONICAL_EQUIPMENT_ICON_FAMILIES,
  CANONICAL_HERB_ICON_IDS,
  CANONICAL_MINERAL_ICON_IDS,
  CANONICAL_BEAST_MOUNT_ICON_IDS,
  CANONICAL_HORSE_TIER_ICON_IDS,
  CANONICAL_MOUNT_ICON_IDS,
  ITEM_ICON_RELATIVE_PATHS,
  resolveEquipmentItemIconUrl,
  resolveItemIconUrlById,
  resolveMountIconUrl,
} from '@/ui/wuxiaItemIcons'
import {
  resolveMaterialSlotVisual,
  resolveWeaponSlotArtUrl,
} from '@/ui/wuxiaRewardSlots'
import { hasSyncedBinaryAssets } from './helpers/binaryAssetsGuard'

const ROOT_DIR = process.cwd()
const PUBLIC_DIR = path.join(ROOT_DIR, 'public')
const ITEMS_DISK_ROOT = path.join(PUBLIC_DIR, 'assets/ui/wuxia-ui/icons/items')

const FORBIDDEN_GENERIC_URLS: ReadonlySet<string> = new Set([
  '/assets/ui/wuxia-ui/controls/resource-jade-v1.png',
  '/assets/ui/wuxia-ui/controls/resource-crystal-v1.png',
  '/assets/ui/wuxia-ui/controls/resource-essence-v1.png',
  '/assets/ui/wuxia-ui/icons/alchemy.png',
  '/assets/ui/wuxia-ui/icons/forge.png',
  '/assets/ui/wuxia-ui/icons/production.png',
  '/assets/ui/wuxia-ui/icons/inventory.png',
])

function readPngDimensions(absPath: string): { width: number; height: number } {
  const buf = fs.readFileSync(absPath)
  expect(buf.byteLength).toBeGreaterThan(256)
  expect(buf.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  }
}

function assertValidIconUrl(url: string | null | undefined, context: string): string {
  expect(url, `Missing icon URL for ${context}`).toBeTruthy()
  const resolved = url as string
  expect(FORBIDDEN_GENERIC_URLS.has(resolved), `Generic placeholder used for ${context}: ${resolved}`).toBe(false)
  expect(
    resolved.startsWith('/assets/ui/wuxia-ui/icons/items/') ||
      resolved.startsWith('/assets/ui/wuxia-ui/icons/herbs/'),
    `Unexpected icon root for ${context}: ${resolved}`,
  ).toBe(true)

  const absPath = path.join(PUBLIC_DIR, resolved.replace(/^\//, ''))
  if (hasSyncedBinaryAssets()) {
    expect(fs.existsSync(absPath), `Icon file missing on disk for ${context}: ${absPath}`).toBe(true)
    const dims = readPngDimensions(absPath)
    expect(dims, `Unexpected dimensions for ${context}: ${absPath}`).toEqual({ width: 128, height: 128 })
  }
  return absPath
}

function collectFilesRecursive(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...collectFilesRecursive(full))
    } else if (entry.isFile() && entry.name.endsWith('.png')) {
      out.push(full)
    }
  }
  return out
}

describe('Wave 4 Song-Ming item icon coverage & disk parity', () => {
  it('resolves all canonical weapon families, armor slots, and named templates across tiers 0..3', () => {
    const resolvedDiskFiles = new Set<string>()
    for (const wk of WEAPON_QUALIFICATION_KEYS) {
      for (let tier = 0; tier <= 3; tier += 1) {
        const url = resolveEquipmentItemIconUrl('weapon', wk, `crafted_${wk}_t${tier}`, tier)
        resolvedDiskFiles.add(assertValidIconUrl(url, `weapon ${wk} t${tier}`))
        expect(resolveWeaponSlotArtUrl('weapon', wk, undefined, tier)).toBe(url)
      }
    }
    for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
      if (slotId === 'weapon') continue
      for (let tier = 0; tier <= 3; tier += 1) {
        const url = resolveEquipmentItemIconUrl(slotId, undefined, `crafted_${slotId}_t${tier}`, tier)
        resolvedDiskFiles.add(assertValidIconUrl(url, `slot ${slotId} t${tier}`))
      }
    }
    const cuuHoanUrl = resolveEquipmentItemIconUrl('weapon', 'saber', 'cuu_hoan_gioi_dao_t0', 0)
    expect(cuuHoanUrl).toContain('/equipment/cuu_hoan_gioi_dao_t0.png')
    resolvedDiskFiles.add(assertValidIconUrl(cuuHoanUrl, 'cuu_hoan_gioi_dao_t0'))
    expect(resolvedDiskFiles.size).toBe(CANONICAL_EQUIPMENT_ICON_FAMILIES.length * 4 + 1)
  })

  it('resolves all 7 Precious Minerals, 24 Blueprints, 12 Masterwork items, and 10 linear mount tiers and 10 beasts to 128x128 PNGs', () => {
    expect(PRECIOUS_MINERAL_CATALOG).toHaveLength(CANONICAL_MINERAL_ICON_IDS.length)
    for (const m of PRECIOUS_MINERAL_CATALOG) {
      const url = resolveItemIconUrlById(m.mineralId)
      expect(url).toContain('/assets/ui/wuxia-ui/icons/items/gems/')
      assertValidIconUrl(url, `mineral ${m.mineralId}`)
    }
    for (const bp of [...BASIC_BLUEPRINT_CATALOG, ...MASTERWORK_BLUEPRINT_CATALOG]) {
      assertValidIconUrl(resolveItemIconUrlById(bp.blueprintId), `blueprint ${bp.blueprintId}`)
      if (bp.bespokeTemplateId) {
        assertValidIconUrl(resolveItemIconUrlById(bp.bespokeTemplateId), `masterwork item ${bp.bespokeTemplateId}`)
      }
    }

    const mountUrls = new Set<string>()
    expect(MOUNT_TIER_CATALOG).toHaveLength(CANONICAL_HORSE_TIER_ICON_IDS.length)
    for (const mount of MOUNT_TIER_CATALOG) {
      const byId = resolveMountIconUrl(mount.mountId, mount.tier)
      const byTier = resolveMountIconUrl(mount.tier)
      expect(byId).toBe(byTier)
      assertValidIconUrl(byId, `mount ${mount.mountId}`)
      mountUrls.add(byId)
    }
    expect(mountUrls.size).toBe(10)
    expect(MOUNT_BEAST_CATALOG).toHaveLength(10)
    expect(new Set(MOUNT_BEAST_CATALOG.map((m) => m.mountId))).toEqual(new Set(CANONICAL_BEAST_MOUNT_ICON_IDS))
    for (const beast of MOUNT_BEAST_CATALOG) {
      const url = resolveMountIconUrl(beast.mountId)
      expect(url).toBe(`/assets/ui/wuxia-ui/icons/items/mounts/${beast.mountId}.png`)
      assertValidIconUrl(url, beast.mountId)
      mountUrls.add(url)
    }
    expect(mountUrls.size).toBe(20)
    expect(resolveMountIconUrl('courier_steed_t0')).toBe(
      '/assets/ui/wuxia-ui/icons/items/mounts/tuan_ma_thuong.png',
    )
  })

  it('resolves every wine, dish, fish, alchemy recipe, herb, crop, ore, forging stone & merchant non-manual entry', () => {
    const canonicalIds: string[] = [
      ...Object.keys(ITEM_ICON_RELATIVE_PATHS),
      ...WUXIA_WINE_RECIPES.map((r) => r.outputItemId),
      ...WUXIA_VEGETARIAN_RECIPES.map((r) => r.outputItemId),
      ...ISLAND_FISH_CATALOG.map((f) => f.id),
      ...ALCHEMY_POISON_RECIPES.map((r) => r.outputItemId),
      ...FARM_CROPS_CATALOG.map((c) => c.id),
      ...FARM_CROPS_CATALOG.map((c) => c.seedId),
      ...REAL_HERBS_CATALOG.map((h) => h.id),
    ]

    for (const id of canonicalIds) {
      const url = resolveItemIconUrlById(id)
      assertValidIconUrl(url, `canonical item ${id}`)
      const rewardVisual = resolveMaterialSlotVisual(id)
      assertValidIconUrl(rewardVisual.icon, `reward material ${id}`)

      const dummyCell = {
        stackKey: `${id}:0`,
        itemId: id,
        stackIndex: 0,
        qty: 1,
        totalOwned: 1,
        meta: {
          itemId: id,
          category: 'other',
          quality: 'common',
          nameKey: `materials.${id}`,
          descKey: 'd',
          sourceKey: 's',
          canConsume: false,
          isGem: false,
        },
      } as unknown as StorageStackCell
      expect(resolveStorageCellIconUrl(dummyCell)).toBe(url)
    }

    for (const recipe of ALCHEMY_POISON_RECIPES) {
      assertValidIconUrl(recipe.iconPath, `alchemy recipe ${recipe.id}`)
    }
    for (const crop of FARM_CROPS_CATALOG) {
      assertValidIconUrl(crop.iconPath, `farm crop ${crop.id}`)
    }
    expect(REAL_HERBS_CATALOG).toHaveLength(CANONICAL_HERB_ICON_IDS.length)

    for (const entry of STARTER_MERCHANT_CATALOG) {
      if (isMerchantManualEntry(entry)) {
        expect(entry.iconPath).toContain('/xinfa/books/')
        expect(resolveItemIconUrlById(entry.materialId ?? entry.templateId)).toBe(entry.iconPath)
        continue
      }
      if (entry.entryKind === 'material') {
        assertValidIconUrl(
          resolveItemIconUrlById(entry.materialId ?? entry.templateId),
          `merchant material ${entry.entryId}`,
        )
      } else {
        assertValidIconUrl(
          resolveEquipmentItemIconUrl(
            entry.slotId ?? 'weapon',
            entry.weaponType,
            entry.templateId,
            entry.tierIndex,
          ),
          `merchant equipment ${entry.entryId}`,
        )
      }
    }
  })

  it('keeps 100% disk parity for all active equipment/mount/material/consumable PNGs without orphan unmapped folders', () => {
    const mappedDiskFiles = new Set<string>()
    for (const family of CANONICAL_EQUIPMENT_ICON_FAMILIES) {
      for (let t = 0; t <= 3; t += 1) {
        mappedDiskFiles.add(
          path.normalize(path.join(ITEMS_DISK_ROOT, 'equipment', `${family}_t${t}.png`)),
        )
      }
    }
    mappedDiskFiles.add(
      path.normalize(path.join(ITEMS_DISK_ROOT, 'equipment', 'cuu_hoan_gioi_dao_t0.png')),
    )
    for (const mountId of CANONICAL_MOUNT_ICON_IDS) {
      mappedDiskFiles.add(path.normalize(path.join(ITEMS_DISK_ROOT, 'mounts', `${mountId}.png`)))
    }
    for (const rel of Object.values(ITEM_ICON_RELATIVE_PATHS)) {
      if (rel.startsWith('gems/')) continue
      mappedDiskFiles.add(path.normalize(path.join(ITEMS_DISK_ROOT, `${rel}.png`)))
    }

    expect(mappedDiskFiles.size).toBe(134)
    if (!hasSyncedBinaryAssets()) return

    const diskFiles = collectFilesRecursive(ITEMS_DISK_ROOT)
      .map((p) => path.normalize(p))
      .filter((p) => !p.includes(`${path.sep}gems${path.sep}`))

    expect(diskFiles.length).toBe(134)
    for (const file of diskFiles) {
      expect(mappedDiskFiles.has(file), `Orphan unmapped icon on disk: ${file}`).toBe(true)
    }
  })

  it('disambiguates weapon families without unanchored substring collisions and covers consumable defs', () => {
    const cases: ReadonlyArray<{ readonly tpl: string; readonly expectedFamily: string }> = [
      { tpl: 'starter_am_khi_t0', expectedFamily: 'dual_dagger' },
      { tpl: 'starter_am_luat_t0', expectedFamily: 'hidden_flute' },
      { tpl: 'am_luat_dich_t1', expectedFamily: 'hidden_flute' },
      { tpl: 'ho_uyen_t1', expectedFamily: 'fist' },
      { tpl: 'trien_thu_t2', expectedFamily: 'fist' },
      { tpl: 'falcon_blade_t1', expectedFamily: 'saber' },
      { tpl: 'dao_t1', expectedFamily: 'saber' },
      { tpl: 'condor_kiem_t2', expectedFamily: 'sword' },
      { tpl: 'con_phap_t2', expectedFamily: 'spear_staff' },
      { tpl: 'thien_co_kim_bong_t0', expectedFamily: 'spear_staff' },
    ]
    for (const { tpl, expectedFamily } of cases) {
      const tierMatch = tpl.match(/_t(\d)$/)
      const tier = tierMatch ? Number(tierMatch[1]) : 0
      const expected = `/assets/ui/wuxia-ui/icons/items/equipment/${expectedFamily}_t${tier}.png`
      expect(resolveEquipmentItemIconUrl('weapon', undefined, tpl, tier), tpl).toBe(expected)
      expect(resolveWeaponSlotArtUrl('weapon', undefined, tpl, tier), tpl).toBe(expected)
    }

    const consumableIds = [
      ...ALCHEMY_POISON_RECIPES.map((r) => r.outputItemId),
      ...WUXIA_WINE_RECIPES.map((w) => w.outputItemId),
      ...WUXIA_VEGETARIAN_RECIPES.map((d) => d.outputItemId),
      ...ISLAND_FISH_CATALOG.map((f) => f.id),
      'luong_kho_chien_tieu',
      'my_tuu_ngo_dao',
      'tra_long_tinh',
      'thong_mach_dan',
      'bound_cuu_hoa_ngoc_lo_hoan',
    ]
    for (const id of consumableIds) {
      const meta = getConsumableMetaById(id)
      expect(meta, `missing consumable meta for ${id}`).not.toBeNull()
      expect(resolveItemIconUrlById(id), `missing painted icon for ${id}`).toContain('/icons/items/')
    }
  })
})
