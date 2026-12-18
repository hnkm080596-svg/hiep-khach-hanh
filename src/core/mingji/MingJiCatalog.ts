// Standalone 13 Ming Ji ("Nhat Sinh Nhat Tu") Silent Playstyle Telemetry Catalog (v3.2 Law 5).
// Strictly zero Layer-6 combat stats and zero hidden craft/offline/pity bonuses.

export const MING_JI_WORD_IDS = [
  'chien',
  'kiem',
  'the',
  'tam',
  'tinh',
  'khi',
  'dan',
  'tuu',
  'cam',
  'thao',
  'hiep',
  'tieu',
  'duyen',
] as const

export type MingJiWordId = (typeof MING_JI_WORD_IDS)[number]

type MingJiCategory = 'martial' | 'six_arts_homestead' | 'jianghu'

interface MingJiWordDef {
  readonly wordId: MingJiWordId
  readonly category: MingJiCategory
  readonly nameKey: string
  readonly unlockThreshold: number
  // Retained as optional empty shape for architecture test compatibility; strictly unused in v3.2 silent telemetry.
  readonly mainFlatStats?: Readonly<Partial<Record<string, number>>>
  readonly mainPctStats?: Readonly<Partial<Record<string, number>>>
  readonly mainUtilityBonuses?: Readonly<Partial<Record<string, number>>>
}

export const MING_JI_UNLOCK_THRESHOLD = 100

export const MING_JI_CATALOG_13: readonly MingJiWordDef[] = [
  { wordId: 'chien', category: 'martial', nameKey: 'mingji.word.chien', unlockThreshold: MING_JI_UNLOCK_THRESHOLD },
  { wordId: 'kiem', category: 'martial', nameKey: 'mingji.word.kiem', unlockThreshold: MING_JI_UNLOCK_THRESHOLD },
  { wordId: 'the', category: 'martial', nameKey: 'mingji.word.the', unlockThreshold: MING_JI_UNLOCK_THRESHOLD },
  { wordId: 'tam', category: 'martial', nameKey: 'mingji.word.tam', unlockThreshold: MING_JI_UNLOCK_THRESHOLD },
  { wordId: 'tinh', category: 'martial', nameKey: 'mingji.word.tinh', unlockThreshold: MING_JI_UNLOCK_THRESHOLD },
  { wordId: 'khi', category: 'six_arts_homestead', nameKey: 'mingji.word.khi', unlockThreshold: MING_JI_UNLOCK_THRESHOLD },
  { wordId: 'dan', category: 'six_arts_homestead', nameKey: 'mingji.word.dan', unlockThreshold: MING_JI_UNLOCK_THRESHOLD },
  { wordId: 'tuu', category: 'six_arts_homestead', nameKey: 'mingji.word.tuu', unlockThreshold: MING_JI_UNLOCK_THRESHOLD },
  { wordId: 'cam', category: 'six_arts_homestead', nameKey: 'mingji.word.cam', unlockThreshold: MING_JI_UNLOCK_THRESHOLD },
  { wordId: 'thao', category: 'six_arts_homestead', nameKey: 'mingji.word.thao', unlockThreshold: MING_JI_UNLOCK_THRESHOLD },
  { wordId: 'hiep', category: 'jianghu', nameKey: 'mingji.word.hiep', unlockThreshold: MING_JI_UNLOCK_THRESHOLD },
  { wordId: 'tieu', category: 'jianghu', nameKey: 'mingji.word.tieu', unlockThreshold: MING_JI_UNLOCK_THRESHOLD },
  { wordId: 'duyen', category: 'jianghu', nameKey: 'mingji.word.duyen', unlockThreshold: MING_JI_UNLOCK_THRESHOLD },
]

export const MING_JI_BY_ID: ReadonlyMap<MingJiWordId, MingJiWordDef> = new Map(
  MING_JI_CATALOG_13.map((entry) => [entry.wordId, entry]),
)
