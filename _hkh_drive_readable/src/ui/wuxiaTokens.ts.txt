// Semantic design tokens for Wuxia Huyen Kim Son Thuy chrome & PC Paper surfaces.
// Mirrored 1:1 in src/assets/wuxia-tokens.css and verified by wuxiaUiFoundation.test.ts.

export const WUXIA_UI_TOKENS = {
  // Surfaces: Huyen - dark lacquer / dark jade
  surfaceBase: '#0B0F0D',
  surfaceRaised: '#131B17',
  surfaceOverlay: '#1B2621',

  // Borders: muted frame / active gold / ceremonial gold
  borderMuted: '#2A352F',
  borderActive: '#7A6234',
  borderCeremony: '#E8C35A',

  // Text: ivory / warm parchment tones
  textPrimary: '#EDE6D6',
  textSecondary: '#B8AE97',
  textMuted: '#7A7260',

  // Semantic accents
  jade: '#3FA68B',
  jadeSoft: '#67C4AB',
  jadeDeep: '#1F6B58',
  goldMuted: '#7A6234',
  gold: '#C99A4A',
  goldBright: '#E8C35A',
  goldRadiant: '#F4D98B',
  cinnabar: '#B54432',
  cinnabarBright: '#D4654F',
  cinnabarDeep: '#7E2E21',
  ink: '#5B6266',
  ivory: '#EDE6D6',

  // Elevation & glow
  shadowLow: 'rgba(0,0,0,0.40)',
  shadowHigh: 'rgba(0,0,0,0.55)',
  glowJade: 'rgba(63,166,139,0.35)',
  glowGold: 'rgba(232,195,90,0.35)',

  // Spacing scale (px)
  space1: 2,
  space2: 4,
  space3: 8,
  space4: 12,
  space5: 16,
  space6: 24,
  space7: 32,
  space8: 48,

  // Radii (px)
  radiusSm: 4,
  radiusMd: 8,
  radiusLg: 12,
  radiusPill: 999,

  // Motion
  motionMicro: '150ms',
  motionPanel: '280ms',
  motionScene: '450ms',
  motionBreath: '2400ms',
  easeStandard: 'cubic-bezier(0.22, 0.61, 0.21, 1)',

  // Density modes (px)
  densityCompactPadY: 6,
  densityCompactPadX: 10,
  densityCompactHeight: 28,
  densityStandardPadY: 8,
  densityStandardPadX: 14,
  densityStandardHeight: 36,
  densityCeremonialPadY: 14,
  densityCeremonialPadX: 22,
  densityCeremonialHeight: 48,

  // Typography
  fontDisplay: "'PC Paper Serif', serif",
  fontUi: "'PC Paper Serif', serif",
  fontMono: "ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Consolas, monospace",
} as const

export type WuxiaTokenKey = keyof typeof WUXIA_UI_TOKENS

function toKebabCase(key: string): string {
  return key
    .replace(/([a-z])([0-9])/g, '$1-$2')
    .replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
}

export function wuxiaVar(key: WuxiaTokenKey): string {
  return `var(--hk-${toKebabCase(key)})`
}
