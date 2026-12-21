// Single tunable configuration object for WWM Break Bar, posture stagger, and flute agile i-frame tuning.
// Kept as a zero-dependency leaf module so enemy AI, action rules, and hit hooks share identical constants
// without introducing circular dependencies.

export const COMBAT_BREAK_TUNING_CONFIG = {
  maxBreakGaugeByTier: { normal: 100, elite: 130, boss: 220 },
  breakDamageOnHit: 10,
  breakDamageOnWindupCounter: 20,
  breakRegenDelaySec: 6.0,
  breakRegenPerSec: 4,
  normalBreakStunSec: 1.8,
  bossBreakStunSec: 3.5,
  bossBreakVulnerabilityBonus: 0.35,
  breakArmorShred: 0.25,
  postureBreakArmorShredSec: 4.0,
  hiddenFluteAgileIFrameBonusSec: 0.06,
} as const
