import { WUXIA_VEGETARIAN_RECIPES_BY_ID } from '../../data/professions/wineFishSilkCatalog'
import { consumeDocThatDistillResult } from '../homestead/DocThatDistillEngine'
import { consumeTuuPhuongDistillResult } from '../homestead/TuuPhuongDistillEngine'
import { consumeLoDanAlchemyResult } from '../homestead/LoDanAlchemyEngine'
import { DU_TIEN_DAO_ZONE_DEF } from '../../data/maps/duTienDaoZoneManifest'
import { getFishingDockById } from '../../data/world/fishingDockCatalog'
import { ALCHEMY_POISON_RECIPES_BY_ID } from '../../data/professions/alchemyPoisonRecipes'
import { consumeVuonDuocMatch2Result } from '../homestead/VuonDuocMatch2Engine'
import { consumeCanhNongSickleResult } from '../homestead/CanhNongSickleEngine'
import { consumeKhaiKhoangMatch3Result } from '../homestead/KhaiKhoangMatch3Engine'
import { consumeCauCaFishingResult } from '../homestead/CauCaFishingEngine'
import { consumeWorldWoodcutResult } from '../homestead/WorldWoodcutEngine'
import { consumeKyBanGomokuResult } from '../homestead/KyBanGomokuEngine'
import { consumeCamDaiRhythmResult } from '../homestead/CamDaiRhythmEngine'
import type { KernelCommand } from '../kernel/GameModule'
import type { GameKernel } from '../kernel/GameKernel'
import type { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'

type Point = { readonly x: number; readonly y: number }
const standing = new WeakMap<GameKernel, Point & { treeId: string; zoneId: string }>()
// Scene trees are generated at runtime. Only the live scene adapter registers a standing tree.
export function registerStandingTree(
  kernel: GameKernel,
  zoneId: string,
  tree: { treeId: string; coreX: number; coreY: number },
) {
  standing.set(kernel, { zoneId, treeId: tree.treeId, x: tree.coreX, y: tree.coreY })
}

const stations = new Map([
  ['complete_garden_match2', 'art_trong_duoc'],
  ['complete_mining_match3', 'art_khai_khoang'],
  ['complete_farm_harvest', 'art_canh_nong'],
  ['play_cam_dai', 'art_cam_nghe'],
  ['play_ky_ban', 'art_ky_nghe'],
  ['catch_island_fish', 'art_cau_ca'],
  ['brew_island_wine', 'art_tuu_nghe'],
])

function atStation(cmd: KernelCommand, zoneId: string, pos: Point): boolean {
  const near = (p: Point, radius: number) => Math.hypot(pos.x - p.x, pos.y - p.y) <= radius
  if (cmd.action === 'catch_island_fish' && cmd.payload?.dockId) {
    const dock = getFishingDockById(String(cmd.payload.dockId))
    return (
      !!dock && dock.zoneId === zoneId && near(dock.position, Math.max(108, dock.interactRadiusPx))
    )
  }
  const recipe =
    cmd.action === 'craft_alchemy_poison'
      ? ALCHEMY_POISON_RECIPES_BY_ID.get(String(cmd.payload?.recipeId))
      : null
  const id = recipe ? 'art_' + recipe.profession : stations.get(cmd.action)
  const spot = DU_TIEN_DAO_ZONE_DEF.islandSpots?.find((s) => s.spotId === id)
  return (
    zoneId === DU_TIEN_DAO_ZONE_DEF.id &&
    !!spot &&
    near(spot.position, Math.max(104, Math.min(180, spot.interactRadiusPx) + 4))
  )
}

function resultFor(cmd: KernelCommand): Record<string, unknown> | undefined {
  const receipt = cmd.payload?.receipt
  switch (cmd.action) {
    case 'complete_garden_match2': {
      const result = consumeVuonDuocMatch2Result(receipt)
      return result?.status === 'won' && result.grade ? { ...result } : undefined
    }
    case 'complete_farm_harvest': {
      const result = consumeCanhNongSickleResult(receipt)
      return result?.status === 'completed' && result.grade ? { ...result } : undefined
    }
    case 'complete_mining_match3': {
      const result = consumeKhaiKhoangMatch3Result(receipt)
      return result?.status === 'completed' && result.grade ? { ...result } : undefined
    }
    case 'catch_island_fish': {
      const result = consumeCauCaFishingResult(receipt)
      return result?.status === 'won' && result.grade
        ? { dockId: cmd.payload?.dockId, minigameGrade: result.grade }
        : undefined
    }
    case 'play_ky_ban': {
      const result = consumeKyBanGomokuResult(receipt)
      return result && result.movesCount > 0
        ? { ...result.reward, movesCount: result.movesCount, steleId: 'tran_lung_ky_cuc' }
        : undefined
    }
    case 'play_cam_dai': {
      const result = consumeCamDaiRhythmResult(receipt)
      return result
        ? { ...result.reward, trackId: result.trackId, songBuffId: 'thanh_tam_pho_thien_khuc' }
        : undefined
    }
    default:
      return undefined
  }
}

export function validateActivityCommand(
  kernel: GameKernel,
  runtime: WorldCombatRuntime,
  zoneId: string,
  cmd: KernelCommand,
): KernelCommand | null {
  if (cmd.moduleId !== 'six_arts_homestead_v3') return cmd
  const tree = cmd.action === 'chop_world_tree'
  const craft = cmd.action === 'craft_alchemy_poison' || cmd.action === 'brew_island_wine'
  if (!tree && !craft && !stations.has(cmd.action)) return cmd
  const pos = runtime.getPlayerWorldPosition()
  if (!pos || runtime.isPlayerDefeated()) return null
  if (tree) {
    const live = standing.get(kernel)
    standing.delete(kernel)
    const result = consumeWorldWoodcutResult(cmd.payload?.receipt)
    if (
      !live ||
      live.zoneId !== zoneId ||
      live.treeId !== cmd.payload?.treeId ||
      result?.treeId !== live.treeId ||
      result.status !== 'completed' ||
      Math.hypot(pos.x - live.x, pos.y - live.y) > 132
    )
      return null
    return { ...cmd, payload: { treeId: live.treeId, minigameGrade: result.estimatedGrade } }
  }
  if (!atStation(cmd, zoneId, pos)) return null
  if (craft) return verifiedRecipe(cmd)
  const payload = resultFor(cmd)
  return payload ? { ...cmd, payload } : null
}

function verifiedRecipe(cmd: KernelCommand): KernelCommand | null {
  const { recipeId, batchCount, receipt } = cmd.payload ?? {}
  if (batchCount !== undefined && (typeof batchCount !== 'number' || ![1, 3, 5].includes(batchCount))) return null
  if (cmd.action === 'brew_island_wine' && WUXIA_VEGETARIAN_RECIPES_BY_ID.has(String(recipeId))) {
    // The kitchen has no distillery minigame. Always use its fixed quality.
    return { ...cmd, payload: { recipeId, batchCount, minigameGrade: 'good' } }
  }
  const profession = ALCHEMY_POISON_RECIPES_BY_ID.get(String(recipeId))?.profession
  const result =
    cmd.action === 'brew_island_wine'
      ? consumeTuuPhuongDistillResult(receipt)
      : profession === 'doc_thuat'
        ? consumeDocThatDistillResult(receipt)
        : consumeLoDanAlchemyResult(receipt)
  if (!result?.grade || result.status !== 'won') return null
  return { ...cmd, payload: { recipeId, batchCount, minigameGrade: result.grade } }
}
