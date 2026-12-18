// Backward-tolerant pre-migration helpers for v3 Xinfa saves carrying legacy activeNodeIds,
// xinfaLevel, spellJingjieLevels, equippedPassiveIds, daCauQuyen, or archived starter scrolls/loose skills.

interface MigratableScrollDef {
  readonly manualCategory?: 'heart_method' | 'martial_skill'
  readonly nodes: readonly {
    readonly nodeId: string
    readonly unlocksSkillId?: string
  }[]
}

const ARCHIVED_STARTER_SCROLL_IDS: ReadonlySet<string> = new Set([
  'starter_tho_nap_thuat',
  'starter_huyen_nguyen_binh_quyet',
  'starter_kim_nhan_thanh_tam',
])

const LEGACY_SCROLL_ID_ALIASES: Readonly<Record<string, string>> = {
  thieu_lam_la_han_phuc_ma_cong: 'thieu_lam_thien_tong_van_thu',
}

const REMOVED_LEGACY_SCROLL_IDS: ReadonlySet<string> = new Set([
  'thieu_lam_dat_ma_tam_kinh',
  'vo_dang_chan_vo_that_tiet',
])

const LEGACY_BASIC_SKILL_MIGRATION_MAP: Readonly<Record<string, string>> = {
  skill_starter_thai_to_truong_quyen: 'skill_basic_quyen_phap',
  vo_mon_tam_bo_quyen: 'skill_basic_quyen_phap',
  skill_starter_khai_son_dao: 'skill_basic_dao_phap',
  skill_starter_luu_tinh_phi_trich: 'skill_basic_am_khi',
  skill_starter_ban_long_con: 'skill_basic_con_phap',
  skill_starter_nguong_nguyet_khuc: 'skill_basic_tieu_phap',
  skill_starter_tam_y_luc_hop_kiem: 'skill_basic_kiem_phap',
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val))
}

function isRemovedLegacySkillId(skillId: string): boolean {
  return (
    skillId.startsWith('skill_starter_') ||
    skillId.startsWith('skill_npc_') ||
    skillId.startsWith('vo_mon_')
  )
}

function readPositiveNumber(val: unknown): number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 0
}

function migrateLegacyJingjieIntoNodeLevels(
  rawJingjie: unknown,
  scrollDef: MigratableScrollDef | undefined,
  nodeLevels: Record<string, number>,
): void {
  if (!scrollDef || !isPlainRecord(rawJingjie)) return
  for (const [skillId, rawLv] of Object.entries(rawJingjie)) {
    const legacyJingjie = Math.floor(readPositiveNumber(rawLv))
    if (legacyJingjie <= 0) continue
    const skillNode = scrollDef.nodes.find((n) => n.unlocksSkillId === skillId)
    if (!skillNode) continue
    const curLv = Number(nodeLevels[skillNode.nodeId] ?? 0)
    nodeLevels[skillNode.nodeId] = Math.min(5, Math.max(curLv, 1 + legacyJingjie))
  }
}

function normalizeSingleLegacyScrollGraph(
  rawGraph: unknown,
  scrollDef?: MigratableScrollDef,
): unknown {
  if (!isPlainRecord(rawGraph)) return rawGraph
  const g = { ...rawGraph }
  const nodeLevels: Record<string, number> = isPlainRecord(g.nodeLevels)
    ? { ...(g.nodeLevels as Record<string, number>) }
    : {}
  if (Array.isArray(g.activeNodeIds)) {
    for (const nid of g.activeNodeIds) {
      if (typeof nid === 'string' && nid.length > 0) {
        nodeLevels[nid] = Math.max(1, Number(nodeLevels[nid] ?? 0))
      }
    }
  }
  migrateLegacyJingjieIntoNodeLevels(g.spellJingjieLevels, scrollDef, nodeLevels)
  delete g.activeNodeIds
  delete g.xinfaLevel
  g.nodeLevels = nodeLevels
  if (scrollDef && g.spellJingjieLevels !== undefined) {
    g.spellJingjieLevels = {}
  }
  return g
}

function remapScrollIdList(
  rawList: unknown,
  starterScrollId: string,
  excludeId?: unknown,
  forDeckOnly = false,
  catalogById?: ReadonlyMap<string, MigratableScrollDef>,
): { readonly list: string[]; readonly hadArchived: boolean } {
  const list: string[] = []
  let hadArchived = false
  if (!Array.isArray(rawList)) return { list, hadArchived }
  for (const rawId of rawList) {
    if (typeof rawId !== 'string' || rawId.length === 0) continue
    if (REMOVED_LEGACY_SCROLL_IDS.has(rawId)) continue
    const isArchived = ARCHIVED_STARTER_SCROLL_IDS.has(rawId)
    if (isArchived) hadArchived = true
    const mapped = isArchived ? starterScrollId : (LEGACY_SCROLL_ID_ALIASES[rawId] ?? rawId)
    if (forDeckOnly && catalogById?.get(mapped)?.manualCategory === 'martial_skill') continue
    if (mapped !== excludeId && !list.includes(mapped)) list.push(mapped)
  }
  return { list, hadArchived }
}

function migrateLegacyDeck(
  obj: Record<string, unknown>,
  starterScrollId: string,
  catalogById?: ReadonlyMap<string, MigratableScrollDef>,
): boolean {
  if (!isPlainRecord(obj.xinfaDeck)) return false
  const deck = { ...obj.xinfaDeck }
  let hadArchived = false
  if (typeof deck.mainScrollId === 'string') {
    if (ARCHIVED_STARTER_SCROLL_IDS.has(deck.mainScrollId)) {
      deck.mainScrollId = starterScrollId
      hadArchived = true
    } else if (REMOVED_LEGACY_SCROLL_IDS.has(deck.mainScrollId)) {
      deck.mainScrollId = null
    } else if (LEGACY_SCROLL_ID_ALIASES[deck.mainScrollId]) {
      deck.mainScrollId = LEGACY_SCROLL_ID_ALIASES[deck.mainScrollId]
    }
    if (
      typeof deck.mainScrollId === 'string' &&
      catalogById?.get(deck.mainScrollId)?.manualCategory === 'martial_skill'
    ) {
      deck.mainScrollId = null
    }
  }
  if (Array.isArray(deck.subScrollIds)) {
    const subs = remapScrollIdList(deck.subScrollIds, starterScrollId, deck.mainScrollId, true, catalogById)
    deck.subScrollIds = subs.list.slice(0, 3)
    if (subs.hadArchived) hadArchived = true
  }
  obj.xinfaDeck = deck
  return hadArchived
}

function migrateLegacyGraphs(
  obj: Record<string, unknown>,
  starterScrollId: string,
  starterRootNodeId: string,
  hadArchivedFromOwnerOrDeck: boolean,
  catalogById?: ReadonlyMap<string, MigratableScrollDef>,
): void {
  if (!isPlainRecord(obj.scrollGraphsById)) return
  const nextGraphs: Record<string, unknown> = {}
  let hadArchived = hadArchivedFromOwnerOrDeck
  let archivedInsight = 0
  let archivedCombat = 0
  for (const [sid, rawGraph] of Object.entries(obj.scrollGraphsById)) {
    if (ARCHIVED_STARTER_SCROLL_IDS.has(sid)) {
      hadArchived = true
      if (isPlainRecord(rawGraph)) {
        archivedInsight += readPositiveNumber(rawGraph.netPaidInsight)
        archivedCombat += readPositiveNumber(rawGraph.netPaidCombatExp)
      }
      continue
    }
    if (REMOVED_LEGACY_SCROLL_IDS.has(sid)) continue
    const targetId = LEGACY_SCROLL_ID_ALIASES[sid] ?? sid
    nextGraphs[targetId] = normalizeSingleLegacyScrollGraph(rawGraph, catalogById?.get(targetId))
  }
  if (hadArchived && !nextGraphs[starterScrollId]) {
    nextGraphs[starterScrollId] = {
      nodeLevels: { [starterRootNodeId]: 1 },
      netPaidInsight: archivedInsight,
      netPaidCombatExp: archivedCombat,
      spellJingjieLevels: {},
    }
  }
  obj.scrollGraphsById = nextGraphs
}

function filterArchivedLearningJobs(obj: Record<string, unknown>): void {
  if (!Array.isArray(obj.activeLearningJobs)) return
  obj.activeLearningJobs = obj.activeLearningJobs
    .filter((job) => {
      if (!isPlainRecord(job)) return false
      return (
        typeof job.scrollId === 'string' &&
        !ARCHIVED_STARTER_SCROLL_IDS.has(job.scrollId) &&
        !REMOVED_LEGACY_SCROLL_IDS.has(job.scrollId)
      )
    })
    .map((job) => {
      const rec = job as Record<string, unknown>
      const sid = String(rec.scrollId)
      const mapped = LEGACY_SCROLL_ID_ALIASES[sid]
      return mapped ? { ...rec, scrollId: mapped } : rec
    })
}

function migrateLearnedSkillIds(
  rawLearned: unknown,
  fallbackBasicSkillId: string,
  isBasicSkill: (id: string) => boolean,
): { readonly nextLearned: string[]; readonly detectedBasic: string | null } {
  const nextLearned: string[] = []
  let detectedBasic: string | null = null
  let hadLegacy = false
  if (!Array.isArray(rawLearned)) return { nextLearned, detectedBasic }
  for (const rawId of rawLearned) {
    if (typeof rawId !== 'string' || rawId.length === 0) continue
    const mapped = LEGACY_BASIC_SKILL_MIGRATION_MAP[rawId]
    if (mapped) {
      hadLegacy = true
      detectedBasic ??= mapped
      if (!nextLearned.includes(mapped)) nextLearned.push(mapped)
      continue
    }
    if (isRemovedLegacySkillId(rawId)) {
      hadLegacy = true
      continue
    }
    if (!nextLearned.includes(rawId)) nextLearned.push(rawId)
  }
  if (hadLegacy && !nextLearned.some(isBasicSkill)) {
    nextLearned.unshift(detectedBasic ?? fallbackBasicSkillId)
  }
  return { nextLearned, detectedBasic }
}

function migrateEquippedLoadout(
  obj: Record<string, unknown>,
  resolvedBasic: string,
): void {
  if (!isPlainRecord(obj.equippedSkillLoadout)) return
  const loadout = { ...obj.equippedSkillLoadout }
  for (const slotKey of ['slot1', 'slot3'] as const) {
    const rawId = loadout[slotKey]
    if (typeof rawId !== 'string') continue
    const mapped = LEGACY_BASIC_SKILL_MIGRATION_MAP[rawId]
    if (mapped) {
      loadout[slotKey] = slotKey === 'slot1' ? mapped : null
    } else if (isRemovedLegacySkillId(rawId)) {
      loadout[slotKey] = slotKey === 'slot1' ? resolvedBasic : null
    }
  }
  // v3.4 2-slot active collapse: clear retired slot2/slot4/slotQ.
  loadout.slot2 = null
  loadout.slot4 = null
  loadout.slotQ = null
  obj.equippedSkillLoadout = loadout
}

function ingestLegacyCastCountRecord(rawMap: unknown, merged: Record<string, number>): void {
  if (!isPlainRecord(rawMap)) return
  for (const [rawSkillId, rawCount] of Object.entries(rawMap)) {
    if (typeof rawSkillId !== 'string' || rawSkillId.length === 0) continue
    const safeCount = readPositiveNumber(rawCount) > 0 ? Math.floor(readPositiveNumber(rawCount)) : 0
    const mapped = LEGACY_BASIC_SKILL_MIGRATION_MAP[rawSkillId] ?? rawSkillId
    if (mapped === rawSkillId && isRemovedLegacySkillId(rawSkillId)) continue
    merged[mapped] = Math.max(merged[mapped] ?? 0, safeCount)
  }
}

function sanitizeBasicSkillLevelsMap(rawLevels: unknown, isBasicSkill: (id: string) => boolean): Record<string, number> | undefined {
  if (!isPlainRecord(rawLevels)) return undefined
  const cleanLevels: Record<string, number> = {}
  for (const [rawId, rawLv] of Object.entries(rawLevels)) {
    const mapped = LEGACY_BASIC_SKILL_MIGRATION_MAP[rawId] ?? rawId
    if (!isBasicSkill(mapped)) continue
    if (typeof rawLv === 'number' && Number.isFinite(rawLv)) {
      cleanLevels[mapped] = Math.min(5, Math.max(1, Math.trunc(rawLv)))
    }
  }
  return cleanLevels
}

function migrateSkillCastCounts(
  obj: Record<string, unknown>,
  isBasicSkill: (id: string) => boolean,
): void {
  const merged: Record<string, number> = {}
  ingestLegacyCastCountRecord(obj.basicSkillCastCountsById, merged)
  ingestLegacyCastCountRecord(obj.skillCastCountsById, merged)
  if (Object.keys(merged).length > 0 || obj.skillCastCountsById !== undefined || obj.basicSkillCastCountsById !== undefined) {
    obj.skillCastCountsById = merged
    const basicOnly: Record<string, number> = {}
    for (const [sid, count] of Object.entries(merged)) {
      if (isBasicSkill(sid)) basicOnly[sid] = count
    }
    obj.basicSkillCastCountsById = basicOnly
  }
  const cleanLevels = sanitizeBasicSkillLevelsMap(obj.basicSkillLevelsById, isBasicSkill)
  if (cleanLevels !== undefined) obj.basicSkillLevelsById = cleanLevels
}

export function runLegacyXinfaMigration(input: {
  readonly raw: unknown
  readonly starterScrollId: string
  readonly starterRootNodeId: string
  readonly fallbackBasicSkillId: string
  readonly isBasicSkill: (id: string) => boolean
  readonly catalogById?: ReadonlyMap<string, MigratableScrollDef>
}): unknown {
  if (!isPlainRecord(input.raw)) return input.raw
  const obj = { ...input.raw }
  delete obj.equippedPassiveIds
  delete obj.daCauQuyen

  let hadArchived = false
  if (Array.isArray(obj.ownedScrollIds)) {
    const owned = remapScrollIdList(obj.ownedScrollIds, input.starterScrollId)
    obj.ownedScrollIds = owned.list
    hadArchived = owned.hadArchived
  }
  if (migrateLegacyDeck(obj, input.starterScrollId, input.catalogById)) hadArchived = true
  migrateLegacyGraphs(obj, input.starterScrollId, input.starterRootNodeId, hadArchived, input.catalogById)
  filterArchivedLearningJobs(obj)

  let detectedBasic: string | null = null
  if (Array.isArray(obj.learnedSkillIds)) {
    const res = migrateLearnedSkillIds(obj.learnedSkillIds, input.fallbackBasicSkillId, input.isBasicSkill)
    obj.learnedSkillIds = res.nextLearned
    detectedBasic = res.detectedBasic
  }
  migrateEquippedLoadout(obj, detectedBasic ?? input.fallbackBasicSkillId)
  migrateSkillCastCounts(obj, input.isBasicSkill)

  if (Array.isArray(obj.unlockedPassiveIds)) {
    obj.unlockedPassiveIds = obj.unlockedPassiveIds.filter(
      (pid) => typeof pid === 'string' && pid.length > 0 && !pid.startsWith('passive_starter_'),
    )
  }
  return obj
}
