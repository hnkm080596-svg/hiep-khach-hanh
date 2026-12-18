// Single-Source-of-Truth NPC Merchant Pricing Authority (v3.2 #18).
// Guarantees displayed Merchant prices === exact checkout Silver deducted, including
// Thuong Gia origin (-10%), Karma alignment, Tu Hai Vi Gia talent, MartialSectKit hooks,
// and evil-sect free-trade tax exemption (town_hac_thuy & sect_ngu_doc).

import { getOriginPassiveModifiers } from '../../data/character/originsCatalog'
import { resolveJianghuProfile } from '../contracts/jianghu'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { computeKarmaAlignmentStatus } from '../stats/JianghuProfile'

const TAX_EXEMPT_EVIL_SECT_ZONE_IDS = ['town_hac_thuy', 'sect_ngu_doc'] as const

export function isZoneTaxPunishExempt(
  zoneId?: string | null,
  explicitTaxExempt?: boolean,
): boolean {
  if (explicitTaxExempt === true) return true
  if (!zoneId) return false
  return (TAX_EXEMPT_EVIL_SECT_ZONE_IDS as readonly string[]).includes(zoneId)
}

export interface ResolvedMerchantUnitCost {
  readonly baseSilver: number
  readonly finalPrice: number
  readonly discountRatio: number
  readonly surchargeRatio: number
  readonly effectiveMultiplier: number
  readonly zoneTaxExempt: boolean
  readonly originDiscountRatio: number
}

export function resolveFinalUnitCost(input: {
  readonly slices: SaveV1SlicesBundle
  readonly entryId: string
  readonly baseSilver: number
  readonly sectRegistry?: MartialSectRegistry
  readonly zoneTaxExempt?: boolean
}): ResolvedMerchantUnitCost {
  const safeBase = Math.max(1, Math.round(Number.isFinite(input.baseSilver) ? input.baseSilver : 1))
  const zoneTaxExempt = isZoneTaxPunishExempt(input.slices.world.currentZoneId, input.zoneTaxExempt)
  const selectedTalents = input.slices.progression?.selectedTalentIds ?? []
  const karmaDiscount = computeKarmaAlignmentStatus(
    resolveJianghuProfile(input.slices.player.jianghu).karma,
    input.slices.sect?.satKhi ?? 0,
  ).merchantDiscountFraction
  const originDiscountRatio =
    Math.round(Math.max(0, 1 - getOriginPassiveModifiers(input.slices.player.originId).merchantBuyPriceMultiplier) * 10_000) /
    10_000

  let discountRatio =
    (selectedTalents.includes('tu_hai_vi_gia') ? 0.1 : 0) +
    karmaDiscount +
    originDiscountRatio
  let surchargeRatio = 0

  const sectId = input.slices.sect?.activeSectId ?? input.slices.player.sectId
  const hook = input.sectRegistry?.get(sectId)?.ports.merchantPriceHook
  if (hook?.adjustMerchantPrice) {
    const sectState = sectId ? (input.slices.sect?.sectStateById[sectId] ?? {}) : {}
    const adjusted = hook.adjustMerchantPrice(input.entryId, 100, sectState)
    if (Number.isFinite(adjusted) && adjusted < 100) {
      discountRatio += (100 - adjusted) / 100
    } else if (Number.isFinite(adjusted) && adjusted > 100 && !zoneTaxExempt) {
      surchargeRatio = Math.min(0.5, (adjusted - 100) / 100)
    }
  }

  discountRatio = Math.max(0, Math.min(0.4, Number(discountRatio.toFixed(4))))
  surchargeRatio = Math.max(0, Math.min(0.5, Number(surchargeRatio.toFixed(4))))
  const rawMult = (1 - discountRatio) * (1 + surchargeRatio)
  const finalPrice = Math.max(1, Math.round(safeBase * rawMult))
  const effectiveMultiplier = Math.round(rawMult * 1000) / 1000

  return {
    baseSilver: safeBase,
    finalPrice,
    discountRatio,
    surchargeRatio,
    effectiveMultiplier,
    zoneTaxExempt,
    originDiscountRatio,
  }
}
