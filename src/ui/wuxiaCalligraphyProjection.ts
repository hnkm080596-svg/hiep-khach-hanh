// Pure unified word-only UTM Ong Do metallic-gold calligraphy projection helpers (Style P1).
// Projects Luc Can, Ngu Tinh, Luc Binh, and Skill Role words identically with zero circular discs.

import type { PianxiangId } from '@/core/pianxiang/pianxiang'
import type { WeaponMasteryKey } from '@/core/stats/CompactRealmCaps'
import type { SkillSlotKey } from '@/core/xinfa/XinfaContracts'
import type { WuxiaLucCanStatKey, WuxiaSkillTagId } from './wuxiaChrome'

export type WuxiaProjectionKind = 'luccan' | 'pianxiang' | 'weapon' | 'skillTag'

export interface WuxiaProjectionToken {
  readonly kind: WuxiaProjectionKind
  readonly key: string
  readonly word: string
  readonly fullLabel: string
}

export type WuxiaProjectionSegment =
  | { readonly type: 'text'; readonly text: string }
  | ({ readonly type: 'word' } & WuxiaProjectionToken)

const LUC_CAN_WORDS: Readonly<Record<WuxiaLucCanStatKey, { readonly word: string; readonly full: string }>> = {
  tiLi: { word: 'Lực', full: 'Tý Lực' },
  shenFa: { word: 'Thân', full: 'Thân Pháp' },
  genGu: { word: 'Cốt', full: 'Căn Cốt' },
  neiLi: { word: 'Nội', full: 'Nội Lực' },
  zhiJue: { word: 'Trực', full: 'Trực Giác' },
  jingJue: { word: 'Cảnh', full: 'Cảnh Giác' },
}

const PIANXIANG_WORDS: Readonly<Record<PianxiangId, { readonly word: string; readonly full: string }>> = {
  yin: { word: 'Âm', full: 'Âm' },
  rou: { word: 'Nhu', full: 'Nhu' },
  yang: { word: 'Dương', full: 'Dương' },
  gang: { word: 'Cương', full: 'Cương' },
  du: { word: 'Độc', full: 'Độc' },
}

const WEAPON_WORDS: Readonly<Record<WeaponMasteryKey, { readonly word: string; readonly full: string }>> = {
  quyen: { word: 'Quyền', full: 'Quyền Cước' },
  kiem: { word: 'Kiếm', full: 'Kiếm Pháp' },
  dao: { word: 'Đao', full: 'Đao Pháp' },
  con: { word: 'Côn', full: 'Côn Pháp' },
  amluat: { word: 'Cầm', full: 'Cầm Binh' },
  amkhi: { word: 'Ám', full: 'Ám Khí' },
}

const SKILL_TAG_WORDS: Readonly<Record<WuxiaSkillTagId, { readonly word: string; readonly full: string }>> = {
  vo: { word: 'Võ', full: 'Võ Kỹ' },
  tuyet: { word: 'Tuyệt', full: 'Tuyệt Kỹ' },
  than: { word: 'Thân', full: 'Thân Pháp' },
  tran: { word: 'Trấn', full: 'Trấn Phái Kỹ' },
  phan: { word: 'Phản', full: 'Phản Kỹ' },
  van: { word: 'Vận', full: 'Đang Vận' },
}

const SLOT_KEY_TO_TAG: Readonly<Record<SkillSlotKey, WuxiaSkillTagId>> = {
  slot1: 'vo',
  slot2: 'tuyet',
  slot3: 'than',
  slot4: 'tran',
  slotQ: 'phan',
}

export function resolveSkillSlotTagId(slotRole: SkillSlotKey): WuxiaSkillTagId {
  return SLOT_KEY_TO_TAG[slotRole]
}

export function resolveLucCanProjection(statKey: WuxiaLucCanStatKey): WuxiaProjectionToken {
  const entry = LUC_CAN_WORDS[statKey]
  return { kind: 'luccan', key: statKey, word: entry.word, fullLabel: entry.full }
}

export function resolvePianxiangProjection(nature: PianxiangId): WuxiaProjectionToken {
  const entry = PIANXIANG_WORDS[nature]
  return { kind: 'pianxiang', key: nature, word: entry.word, fullLabel: entry.full }
}

export function resolveWeaponProjection(weapon: WeaponMasteryKey): WuxiaProjectionToken {
  const entry = WEAPON_WORDS[weapon]
  return { kind: 'weapon', key: weapon, word: entry.word, fullLabel: entry.full }
}

function resolveSkillTagProjection(tag: WuxiaSkillTagId): WuxiaProjectionToken {
  const entry = SKILL_TAG_WORDS[tag]
  return { kind: 'skillTag', key: tag, word: entry.word, fullLabel: entry.full }
}

export function resolveStatKeyProjection(statKey: string): WuxiaProjectionToken | null {
  if (statKey in LUC_CAN_WORDS) {
    return resolveLucCanProjection(statKey as WuxiaLucCanStatKey)
  }
  if (statKey.startsWith('pianxiang_')) {
    const px = statKey.slice('pianxiang_'.length)
    if (px in PIANXIANG_WORDS) return resolvePianxiangProjection(px as PianxiangId)
  }
  if (statKey.startsWith('weapon_')) {
    const wp = statKey.slice('weapon_'.length)
    if (wp in WEAPON_WORDS) return resolveWeaponProjection(wp as WeaponMasteryKey)
  }
  if (statKey in PIANXIANG_WORDS) {
    return resolvePianxiangProjection(statKey as PianxiangId)
  }
  if (statKey in WEAPON_WORDS) {
    return resolveWeaponProjection(statKey as WeaponMasteryKey)
  }
  return null
}

function resolveExplicitMarker(rawKind: string, rawKey: string): WuxiaProjectionToken | null {
  if (rawKind === 'lc' && rawKey in LUC_CAN_WORDS) {
    return resolveLucCanProjection(rawKey as WuxiaLucCanStatKey)
  }
  if (rawKind === 'px' && rawKey in PIANXIANG_WORDS) {
    return resolvePianxiangProjection(rawKey as PianxiangId)
  }
  if (rawKind === 'wp' && rawKey in WEAPON_WORDS) {
    return resolveWeaponProjection(rawKey as WeaponMasteryKey)
  }
  if (rawKind === 'tag' && rawKey in SKILL_TAG_WORDS) {
    return resolveSkillTagProjection(rawKey as WuxiaSkillTagId)
  }
  return null
}

const PHRASE_MAP: Readonly<Record<string, WuxiaProjectionToken>> = {
  'Tý Lực': resolveLucCanProjection('tiLi'),
  'Tỷ Lực': resolveLucCanProjection('tiLi'),
  'Căn Cốt': resolveLucCanProjection('genGu'),
  'Trực Giác': resolveLucCanProjection('zhiJue'),
  'Cảnh Giác': resolveLucCanProjection('jingJue'),
  'Thân Pháp': resolveLucCanProjection('shenFa'),
  'Nội Lực': resolveLucCanProjection('neiLi'),
  'Quyền Cước': resolveWeaponProjection('quyen'),
  'Kiếm Pháp': resolveWeaponProjection('kiem'),
  'Đao Pháp': resolveWeaponProjection('dao'),
  'Côn Pháp': resolveWeaponProjection('con'),
  'Cầm Binh': resolveWeaponProjection('amluat'),
  'Ám Khí': resolveWeaponProjection('amkhi'),
  'Võ Kỹ': resolveSkillTagProjection('vo'),
  'Tuyệt Kỹ': resolveSkillTagProjection('tuyet'),
  'Trấn Phái Kỹ': resolveSkillTagProjection('tran'),
  'Trấn Kỹ': resolveSkillTagProjection('tran'),
  'Phản Kỹ': resolveSkillTagProjection('phan'),
  'Đang Vận': resolveSkillTagProjection('van'),
  'Âm': resolvePianxiangProjection('yin'),
  'Nhu': resolvePianxiangProjection('rou'),
  'Dương': resolvePianxiangProjection('yang'),
  'Cương': resolvePianxiangProjection('gang'),
  'Độc': resolvePianxiangProjection('du'),
}

const PROPER_NOUN_GUARDS: Readonly<Record<string, { readonly before?: RegExp; readonly after?: RegExp }>> = {
  'Nội Lực': {
    before:
      /(?:tiêu|hao|tiêu\s+hao|thiếu|hồi|hồi\s+thêm|bào\s+mòn|tốn|tốn\s+thêm|đốt|tổng|máu\s*[&+]\s*|khí\s*huyết\s*[&/+]\s*|tỷ\s+lệ|dựa\s+theo|\+(?:[1-9]\d|\d{3,})(?:\.\d+)?%?|\+\d+(?:\.\d+)?%|(?<![+\d.])\d+(?:\.\d+)?%?)\s+$/iu,
    after:
      /^\s*(?:tối\s+đa|nền|hiện\s+tại|còn\s+lại|địch|bản\s+thân|mỗi|khi|\/|%|\d|:\s*(?:\d+(?:\.\d+)?\s*\/|\+(?:\d+(?:\.\d+)?%|[1-9]\d|\d{3,}|(?!\d)))|\+(?:\d+(?:\.\d+)?%|[1-9]\d|\d{3,}|(?!\d)))/iu,
  },
  'Kiếm Pháp': {
    before: /(?:Thái Cực|Độc Cô|Tịch Tà|Hoa Sơn|Toàn Chân|Ngọc Nữ|Lục Mạch|Ngọc Tiêu|Nhiễu Nhu Chỉ|Chân Võ Thất Tiệt)\s+$/u,
  },
  'Đao Pháp': {
    before: /(?:Từ Bi|Hồ Gia|Huyết|Cuồng Phong|Phá Giới|Phục Ma)\s+$/u,
  },
  'Thân Pháp': {
    before: /(?:Lạc Bộ|Huyền Băng|Lăng Ba|Kỳ Môn|Quỷ Ảnh)\s+$/u,
    after: /^\s+Linh Cẩu/u,
  },
  'Võ Kỹ': {
    before: /(?:Tương\s+tác|giữa|•|hồi\s+chiêu)\s+$/iu,
    after: /^\s*(?:×|và\s+Chủ)/iu,
  },
  'Tuyệt Kỹ': {
    before: /\b72\s+$/u,
  },
  'Âm': {
    before: /(?:Cửu|Thái|Thiếu|Cực|Truyền|Huyền|Thái Cực|Triều|Song)\s+$/u,
    after:
      /^\s+(?:Duy|Kiểu|Luật|Chân|Công|Kinh|Bộ|Khí|Tông|Hòa|Vân|Đồng|Nhất|Thanh|Lượng|Dương\s+(?:Đồng|Nhất|Chưởng|Vân|Giao|Điều))/iu,
  },
  'Dương': {
    before: /(?:Cửu|Thái|Thiếu|Thuần|Lạc|Chí|Liệt|Triều|Chính|Viêm|Huyền|Thái Cực|Tương)\s+$/u,
    after: /^\s+(?:Duy|Kiểu|Thần|Công|Kinh|Chỉ|Chưởng|Kiếm|Hòa|Phật|Phá|Đồng|Nhất|Vân|Giao|Điều)/u,
  },
  'Cương': {
    before: /(?:Thiên|Kim|Thái|Chí|Bát|Đại|Phương|Thành|Độn|Miêu)\s+$/u,
    after: /^\s+(?:Kiếm|Quyền|Chưởng|Khí|Trận|Phá|Kình|Bất|Cân|Phục|Giáp)/u,
  },
  'Nhu': {
    before: /(?:Thái|Vân|Thanh|Quân|Nhiễu)\s+$/u,
    after: /^\s+(?:Vân|Bộ|Kiếm|Chỉ)/u,
  },
  'Độc': {
    before: /(?:Ngũ|Thiên|Vạn|Hàn|Huyết|Bách|Vô Ảnh|Xích Yết|Lan|Dĩ|Công|Cáp Mô|Hàm|Dẫn|Ẩn Sĩ|Kháng|Trúng|Mộc|Tẩm)\s+$/u,
    after: /^\s+(?:Giáo|Kinh|Chưởng|Công|Bộ|Khí|Tông|Môn|Thư|Châm|Trảo|Tủy|Lập|Quyền|Nhãn|Hành|Chướng|Thuật|Thất|Cô|Vụ|Tính|Sương)/u,
  },
}

const PROJECTION_REGEX =
  /\[\[(lc|px|wp|tag):([a-zA-Z]+)\]\]|(?<![\p{L}\p{N}])(Tý Lực|Tỷ Lực|Căn Cốt|Trực Giác|Cảnh Giác|Thân Pháp|Nội Lực|Quyền Cước|Kiếm Pháp|Đao Pháp|Côn Pháp|Cầm Binh|Ám Khí|Võ Kỹ|Tuyệt Kỹ|Trấn Phái Kỹ|Trấn Kỹ|Phản Kỹ|Đang Vận|Dương|Cương|Nhu|Âm|Độc)(?![\p{L}\p{N}])/gu

function isGuardedByProperNoun(matched: string, fullText: string, index: number): boolean {
  const endIdx = index + matched.length
  if (matched === 'Nội Lực' && fullText.slice(0, index).trim().length === 0 && fullText.slice(endIdx).trim().length === 0) {
    return true
  }
  const guard = PROPER_NOUN_GUARDS[matched]
  if (!guard) return false
  if (guard.before && guard.before.test(fullText.slice(Math.max(0, index - 24), index))) {
    return true
  }
  if (guard.after && guard.after.test(fullText.slice(endIdx, endIdx + 24))) {
    return true
  }
  return false
}

export function tokenizeWuxiaProjectionText(text: string): readonly WuxiaProjectionSegment[] {
  if (!text) return []
  const segments: WuxiaProjectionSegment[] = []
  let cursor = 0

  PROJECTION_REGEX.lastIndex = 0
  let match = PROJECTION_REGEX.exec(text)
  while (match !== null) {
    const start = match.index
    const raw = match[0]
    let token: WuxiaProjectionToken | null = null

    if (match[1] && match[2]) {
      token = resolveExplicitMarker(match[1], match[2])
    } else if (match[3] && !isGuardedByProperNoun(match[3], text, start)) {
      token = PHRASE_MAP[match[3]] ?? null
    }

    if (token) {
      if (start > cursor) {
        segments.push({ type: 'text', text: text.slice(cursor, start) })
      }
      segments.push({ type: 'word', ...token })
      cursor = start + raw.length
    }
    match = PROJECTION_REGEX.exec(text)
  }

  if (cursor < text.length) {
    segments.push({ type: 'text', text: text.slice(cursor) })
  }
  return segments
}
