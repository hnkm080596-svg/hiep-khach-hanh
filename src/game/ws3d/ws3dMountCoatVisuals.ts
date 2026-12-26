// Per-tier Song-Ming Wuxia coat color palette for Warhorses (Tiers 1..10)
// and active species resolver for redrawn Jianghu Beast mounts (mount_beasts_wuxia).

import { resolveActiveMountCompanionDef } from '@/data/equipment/mountCatalog'

export const BEAST_MOUNT_SHEET_PACK_ID = 'mount_beasts_wuxia' as const

export interface MountCoatVisualSpec {
  readonly coatHex: number
  readonly coatStrength: number
}

export interface HeroMountVisualConfig {
  readonly beastSpeciesId: string | null
  readonly coatHex: number
  readonly coatStrength: number
}

const MOUNT_TIER_COATS: Readonly<Record<number, MountCoatVisualSpec>> = {
  1: { coatHex: 0xd48e54, coatStrength: 0.95 }, // Tuan Ma: Warm Golden-Bay
  2: { coatHex: 0xe8c068, coatStrength: 0.95 }, // Hoang Phieu Ma: Shining Palomino
  3: { coatHex: 0xf0f4f8, coatStrength: 0.85 }, // Bach Ngoc Cau: Celadon Pearl-White
  4: { coatHex: 0x3e4250, coatStrength: 0.95 }, // O Truy Tuan Ma: Charcoal Ink-Black
  5: { coatHex: 0xcf452d, coatStrength: 0.95 }, // Xich Tho Truy Phong: Flame Crimson
  6: { coatHex: 0x2f3546, coatStrength: 0.95 }, // Tuyet Anh Hac Ma: Midnight Steel
  7: { coatHex: 0xb83824, coatStrength: 0.95 }, // Han Huyet Bao Ma: Blood-Amber
  8: { coatHex: 0xf6f9ff, coatStrength: 0.92 }, // Da Chieu Ngoc Su Tu: Moonlit Frost
  9: { coatHex: 0x9db4d4, coatStrength: 0.92 }, // Thien Ly Truy Van: Cloud Indigo-Silver
  10: { coatHex: 0xf7ead0, coatStrength: 0.92 }, // Dich Lo Tuyet Anh: Imperial Ivory
}

const UNMOUNTED_COAT: MountCoatVisualSpec = { coatHex: 0xffffff, coatStrength: 0 }

export function resolveMountTierCoatVisual(mountTier: number | undefined | null): MountCoatVisualSpec {
  if (typeof mountTier !== 'number' || !Number.isFinite(mountTier) || mountTier < 1) {
    return UNMOUNTED_COAT
  }
  const tier = Math.max(1, Math.min(10, Math.floor(mountTier)))
  return MOUNT_TIER_COATS[tier] ?? UNMOUNTED_COAT
}

export function resolveHeroMountVisualConfig(
  mountTier: number | undefined | null,
  mountId?: string | null,
): HeroMountVisualConfig {
  if (typeof mountTier !== 'number' || !Number.isFinite(mountTier) || mountTier < 1) {
    return { beastSpeciesId: null, coatHex: 0xffffff, coatStrength: 0 }
  }
  const active = resolveActiveMountCompanionDef(mountTier, mountId)
  if (active?.speciesKind === 'beast') {
    return {
      beastSpeciesId: active.mountId,
      coatHex: 0xffffff,
      coatStrength: 0,
    }
  }
  const coatTier = active ? active.unlockTier : mountTier
  const coat = resolveMountTierCoatVisual(coatTier)
  return {
    beastSpeciesId: null,
    coatHex: coat.coatHex,
    coatStrength: coat.coatStrength,
  }
}
