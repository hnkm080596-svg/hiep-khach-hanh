// @vitest-environment jsdom
// Tests for unified Style P1 word-only metallic-gold calligraphy projections & Tooltip resource rows.

import { createApp, nextTick, type Component } from 'vue'
import { describe, expect, it } from 'vitest'
import Tooltip from '@/components/common/Tooltip.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import { useTooltip } from '@/composables/useTooltip'
import {
  resolveLucCanProjection,
  resolvePianxiangProjection,
  resolveSkillSlotTagId,
  resolveStatKeyProjection,
  resolveWeaponProjection,
  tokenizeWuxiaProjectionText,
} from './wuxiaCalligraphyProjection'

function mountTestComp(component: Component, props?: Record<string, unknown>, attachToBody = false) {
  const host = document.createElement('div')
  if (attachToBody) document.body.appendChild(host)
  const app = createApp(component, props)
  app.mount(host)
  return {
    host,
    unmount: () => {
      app.unmount()
      if (attachToBody) host.remove()
    },
  }
}

describe('wuxiaCalligraphyProjection (Style P1 word-only gold projection)', () => {
  it('maps all 6 Luc Can, 5 Ngu Tinh, 6 Luc Binh, and 5 slot tags canonically', () => {
    expect(resolveLucCanProjection('tiLi').word).toBe('Lực')
    expect(resolveLucCanProjection('shenFa').word).toBe('Thân')
    expect(resolveLucCanProjection('genGu').word).toBe('Cốt')
    expect(resolveLucCanProjection('neiLi').word).toBe('Nội')
    expect(resolveLucCanProjection('zhiJue').word).toBe('Trực')
    expect(resolveLucCanProjection('jingJue').word).toBe('Cảnh')

    expect(resolvePianxiangProjection('yin').word).toBe('Âm')
    expect(resolvePianxiangProjection('rou').word).toBe('Nhu')
    expect(resolvePianxiangProjection('yang').word).toBe('Dương')
    expect(resolvePianxiangProjection('gang').word).toBe('Cương')
    expect(resolvePianxiangProjection('du').word).toBe('Độc')

    expect(resolveWeaponProjection('quyen').word).toBe('Quyền')
    expect(resolveWeaponProjection('kiem').word).toBe('Kiếm')
    expect(resolveWeaponProjection('dao').word).toBe('Đao')
    expect(resolveWeaponProjection('con').word).toBe('Côn')
    expect(resolveWeaponProjection('amluat').word).toBe('Cầm')
    expect(resolveWeaponProjection('amluat').fullLabel).toBe('Cầm Binh')
    expect(resolveWeaponProjection('amkhi').word).toBe('Ám')

    expect(resolveSkillSlotTagId('slot1')).toBe('vo')
    expect(resolveSkillSlotTagId('slot2')).toBe('tuyet')
    expect(resolveSkillSlotTagId('slot3')).toBe('than')
    expect(resolveSkillSlotTagId('slot4')).toBe('tran')
    expect(resolveSkillSlotTagId('slotQ')).toBe('phan')

    expect(resolveStatKeyProjection('genGu')?.word).toBe('Cốt')
    expect(resolveStatKeyProjection('pianxiang_gang')?.word).toBe('Cương')
    expect(resolveStatKeyProjection('weapon_kiem')?.word).toBe('Kiếm')
    expect(resolveStatKeyProjection('unknown_stat')).toBeNull()
  })

  it('tokenizes Vietnamese terms & explicit markers while protecting proper nouns and MP resource strings', () => {
    expect(tokenizeWuxiaProjectionText('')).toEqual([])

    const formula = tokenizeWuxiaProjectionText(
      'Ngoại Công theo Tý Lực + Kiếm Pháp + Cầm Binh · Đơn tính Nhu khắc Cương · Võ Kỹ · Tuyệt Kỹ · Phản Kỹ · Đang Vận',
    )
    const words = formula.filter((s) => s.type === 'word').map((s) => s.word)
    expect(words).toEqual(['Lực', 'Kiếm', 'Cầm', 'Nhu', 'Cương', 'Võ', 'Tuyệt', 'Phản', 'Vận'])

    // Proper nouns, Tieu Phap technique names, and MP resource phrases must never be broken apart.
    const guarded = tokenizeWuxiaProjectionText(
      [
        'Chủ Tâm Pháp Cửu Âm Chân Kinh tại Lạc Dương (Ngũ Độc Giáo, Âm Duy Mạch, Nội Lực Tối Đa +50, Thiếu Nội Lực)',
        'Gia tăng Nội Lực tối đa, Uy Lực Nội Công · Nội Lực 18 · 5.2s · hồi Nội Lực & Kháng 600s · giảm tiêu hao Nội Lực · Bào mòn Nội Lực · +10 Nội Lực / nhịp · tốn thêm Nội Lực',
        'Thái Cực Kiếm Pháp · Từ Bi Đao Pháp · Lạc Bộ Thân Pháp · Bích Hải Âm Luật · Tiêu Pháp Cơ Bản · Huyền Âm Tiêu Pháp · Thiết Bố Sam (72 Tuyệt Kỹ) · Ẩn Sĩ Độc Thư Quyết · Cáp Mô Độc Tủy · Chính Dương Phật Thủ · 13 Minh Ký Độc Lập',
      ].join(' | '),
    )
    expect(guarded.filter((s) => s.type === 'word')).toEqual([])

    // Real Luc Can Noi Luc stat contexts must still project cleanly as gold Noi.
    const noiStat = tokenizeWuxiaProjectionText(
      'Nội Lực +4 · Nội Công theo Nội Lực × 175% hệ Âm · Nội Lực Dưỡng Thành: 10 / 16 · Cần Nội Lực >= 30',
    )
    expect(noiStat.filter((s) => s.type === 'word').map((s) => s.word)).toEqual([
      'Nội',
      'Nội',
      'Âm',
      'Nội',
      'Nội',
    ])

    // Explicit markers support locale-independent projection; unknown markers remain plain text.
    const explicit = tokenizeWuxiaProjectionText('[[lc:tiLi]] + [[px:yang]] + [[wp:amluat]] + [[tag:phan]] + [[lc:nope]]')
    expect(explicit.filter((s) => s.type === 'word').map((s) => s.word)).toEqual(['Lực', 'Dương', 'Cầm', 'Phản'])
    expect(explicit.some((s) => s.type === 'text' && s.text.includes('[[lc:nope]]'))).toBe(true)
  })

  it('renders bare gold UTM Ong Do spans (zero circular images) in WuxiaRichText and resource rows in Tooltip', async () => {
    const richMounted = mountTestComp(WuxiaRichText, {
      text: 'Tý Lực +6 · Khắc Cương · Kiếm Pháp · Phản Kỹ',
    })
    const goldWords = [...richMounted.host.querySelectorAll('.wx-gold-word')]
    expect(goldWords.map((el) => el.textContent)).toEqual(['Lực', 'Cương', 'Kiếm', 'Phản'])
    expect(richMounted.host.querySelectorAll('img')).toHaveLength(0)
    richMounted.unmount()

    const tipMounted = mountTestComp(Tooltip, undefined, true)
    const anchor = document.createElement('button')
    document.body.appendChild(anchor)
    const { showTooltip, hideTooltip } = useTooltip()
    showTooltip(anchor, {
      title: 'Cương Kình Phá Trận',
      badge: 'Tuyệt Kỹ · Cương',
      description: 'Tăng Tý Lực +6 và Căn Cốt +4.',
      resourcesTitle: 'Nguyên Liệu Có / Cần',
      resources: [{ label: 'Tâm Đắc', have: 320, need: 200 }],
    })
    await nextTick()
    const tipEl = document.body.querySelector('[data-testid="wx-tooltip"]')
    expect(tipEl).not.toBeNull()
    expect([...(tipEl?.querySelectorAll('.wx-gold-word') ?? [])].map((el) => el.textContent)).toEqual([
      'Tuyệt',
      'Cương',
      'Lực',
      'Cốt',
    ])
    const resEl = tipEl?.querySelector('[data-testid="wx-tooltip-resources"]')
    expect(resEl?.textContent).toContain('Tâm Đắc')
    expect(resEl?.textContent).toContain('320 / 200')
    hideTooltip()
    await nextTick()
    tipMounted.unmount()
    anchor.remove()
  })

  it('guards P1-5 proper nouns, narrows Noi Luc +N stat bonuses, blocks generic Guantong Vo Ky, glues trailing punctuation, and honors literal tooltip lines', async () => {
    const guardedProper = tokenizeWuxiaProjectionText(
      [
        'Ngọc Tiêu Kiếm Pháp',
        'Âm luật hành Thủy',
        'Âm Dương Đồng Hiện',
        'Âm Dương Nhất Nộ',
        'Ngũ Hành Âm Dương Chưởng',
        'Âm Dương Vân Chưởng',
        'Miêu Cương Vạn Độc',
        'Tương Dương Hán Thủy',
        'Độc Hành Hiệp',
        'Độc Chướng Cân Bằng',
        'Thiết Bì Cương Giáp',
        'Thân Pháp Linh Cẩu',
        'Âm Thanh & Chuyển Động',
        'Tổng Âm Lượng · Âm lượng tổng',
        'Âm Dương Điều Hòa · Truyền Kỳ: Âm Dương Giao Cảm',
        'x2 tỉ lệ Kháng Trạng Thái / Trúng Độc',
        'Cần Độc Thuật >= 30 · Độc Thất · Độc Cô Kiếm Trủng · Vòng Sáng Độc Vụ · Mộc Độc · Ám Tiễn Tẩm Độc · Độc Sương',
        'Nhật Nhiệm: Tích Trữ Quân Nhu',
        'Quán Thông (Tương tác Võ Kỹ × Chủ Tâm Pháp):',
        'Quán Thông là tương tác ẩn giữa Võ Kỹ và Chủ Tâm Pháp đang vận hành.',
        '• Võ Kỹ hệ Thủy: +15% sát thương',
      ].join(' · '),
    )
    expect(guardedProper.filter((s) => s.type === 'word')).toEqual([])

    const cuuDuongPassive = tokenizeWuxiaProjectionText(
      '+4 Nội Lực · +120 Khí Huyết · +8% Hiệu quả hồi phục · +6 Dương.',
    )
    expect(cuuDuongPassive.filter((s) => s.type === 'word').map((s) => s.word)).toEqual(['Nội', 'Dương'])

    const mpStrings = tokenizeWuxiaProjectionText(
      [
        'Nội Lực 18',
        '+12 Nội Lực / nhịp',
        '+6% Nội Lực',
        'hồi Nội Lực',
        'Nội Lực tối đa',
        '15 Nội Lực',
        'Nội Lực +',
        'Nội Lực +50',
        'Nội Lực +120',
        '+50 Nội Lực',
        '+120 Nội Lực',
        'Nội Lực: 80 / 120',
        'Nội Lực: +40',
        'Nội Lực: +50 → +125',
        'Nội Lực: +5%',
        'Nội Lực: +',
        'Khí Huyết & Nội Lực',
      ].join(' · '),
    )
    expect(mpStrings.filter((s) => s.type === 'word')).toEqual([])
    expect(tokenizeWuxiaProjectionText('Nội Lực').filter((s) => s.type === 'word')).toEqual([])
    expect(tokenizeWuxiaProjectionText('Nội Lực +').filter((s) => s.type === 'word')).toEqual([])
    expect(tokenizeWuxiaProjectionText('Nội Lực +50').filter((s) => s.type === 'word')).toEqual([])
    expect(tokenizeWuxiaProjectionText('Nội Lực +120').filter((s) => s.type === 'word')).toEqual([])
    expect(tokenizeWuxiaProjectionText('Nội Lực: +50 → +125').filter((s) => s.type === 'word')).toEqual([])
    expect(tokenizeWuxiaProjectionText('Nội Lực: +4').filter((s) => s.type === 'word').map((s) => s.word)).toEqual([
      'Nội',
    ])
    expect(
      tokenizeWuxiaProjectionText('[[lc:neiLi]]: +4 → +10')
        .filter((s) => s.type === 'word')
        .map((s) => s.word),
    ).toEqual(['Nội'])
    expect(tokenizeWuxiaProjectionText('[[lc:neiLi]]').filter((s) => s.type === 'word').map((s) => s.word)).toEqual([
      'Nội',
    ])

    const richLiteral = mountTestComp(WuxiaRichText, { text: 'Nội Lực +4', literal: true })
    expect(richLiteral.host.querySelectorAll('.wx-gold-word')).toHaveLength(0)
    expect(richLiteral.host.textContent).toBe('Nội Lực +4')
    richLiteral.unmount()

    // WuxiaRichText glues leading ([ and trailing , . : ; ) ] ? ! punctuation inside nowrap span and marks inline D-bar.
    const rich2 = mountTestComp(WuxiaRichText, {
      text: 'Đao Pháp, Cầm: Đao Pháp. (Âm = Dương); [Độc]!',
    })
    const glued = [...rich2.host.querySelectorAll('.wx-gold-glue')].map((el) => el.textContent)
    expect(glued).toEqual(['Đao,', 'Đao.', '(Âm', 'Dương);', '[Độc]!'])
    const words = [...rich2.host.querySelectorAll('.wx-gold-word')]
    expect(words[0]?.classList.contains('wx-gold-word--dbar-inline')).toBe(false)
    expect(words[1]?.classList.contains('wx-gold-word--dbar-inline')).toBe(true)
    expect(words[4]?.classList.contains('wx-gold-word--dbar-inline')).toBe(true)
    rich2.unmount()

    // WuxiaRichText honors explicit precededByText prop for standalone nature/stat tokens following external prefixes (e.g., "| Doc").
    const richPrefixed = mountTestComp(WuxiaRichText, {
      text: 'Độc',
      precededByText: true,
    })
    expect(richPrefixed.host.querySelector('.wx-gold-word')?.classList.contains('wx-gold-word--dbar-inline')).toBe(true)
    richPrefixed.unmount()

    // Tooltip.vue respects literal: true in descriptionLines so proper names never get gold-projected.
    for (const stale of document.body.querySelectorAll('[data-testid="wx-tooltip"]')) stale.remove()
    const tipMounted2 = mountTestComp(Tooltip, undefined, true)
    const anchor = document.createElement('button')
    document.body.appendChild(anchor)
    const { showTooltip, hideTooltip } = useTooltip()
    showTooltip(anchor, {
      title: 'Test Node',
      descriptionLines: [
        { text: 'Nút Chiêu Thức' },
        { text: 'Thân Pháp Âm Dương Độc Long', literal: true },
        { text: 'Tý Lực +4' },
      ],
    })
    await nextTick()
    const tipEl = document.body.querySelector('[data-testid="wx-tooltip"]')
    expect([...(tipEl?.querySelectorAll('.wx-gold-word') ?? [])].map((el) => el.textContent)).toEqual(['Lực'])
    hideTooltip()
    await nextTick()
    tipMounted2.unmount()
    anchor.remove()
  })
})
