// @vitest-environment jsdom
// Unit tests for SkillBarHud.vue Wave 2A Lang Ba Vi Bo toggle-stance rim, badge,
// live MP cost tooltip, and suppression of false low_mp warnings while active.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import type { SkillSlotHudContract } from '@/core/combat/WeaponCastValidator'
import type { WorldSkillSlotHudState } from '@/core/contracts/worldRuntime'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '@/data/xinfa/v3MartialSkillsCatalog'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import SkillBarHud from './SkillBarHud.vue'

function mountHud(component: Component, props: Record<string, unknown>) {
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const app = createApp(component, props).use(i18n)
  app.mount(host)
  return {
    host,
    unmount() {
      app.unmount()
      host.remove()
    },
  }
}

const AUTO_SLOT: WorldSkillSlotHudState = {
  slotId: 'auto',
  keyLabel: '1',
  skillId: 'skill_basic_con_phap',
  nameKey: STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_basic_con_phap')!.nameKey,
  element: 'physical',
  mpCost: 3,
  cooldownSec: 0.92,
  remainingCooldownSec: 0,
  engageRangePx: 104,
  isReady: true,
  locked: false,
  isPassive: false,
}

function makeLangBaSlot(isToggleActive: boolean, mpCost: number): WorldSkillSlotHudState {
  return {
    slotId: 'agile',
    keyLabel: 'Space',
    skillId: 'skill_gh_lang_ba_vi_bo',
    nameKey: STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_lang_ba_vi_bo')!.nameKey,
    element: 'water',
    mpCost,
    cooldownSec: 0.25,
    remainingCooldownSec: 0,
    engageRangePx: 110,
    isReady: true,
    locked: false,
    isPassive: false,
    isToggleActive,
  }
}

describe('SkillBarHud.vue — Wave 2A Lang Ba Vi Bo toggle-stance HUD', () => {
  const mounted: Array<{ unmount: () => void }> = []
  afterEach(() => {
    while (mounted.length > 0) mounted.pop()?.unmount()
  })

  it('renders active toggle rim + badge, suppresses false low_mp warning when active, and displays live 0 / 3% maxMP cost', async () => {
    const lowMpContract: SkillSlotHudContract = {
      slotKey: 'slot3',
      skillId: 'skill_gh_lang_ba_vi_bo',
      castBlockReason: 'low_mp',
      requiredWeaponTypes: ['any'],
      pianxiangType: 'rou',
      effectiveMpCost: 9,
      offNaturePenalty: false,
      exchangePianxiangActive: false,
      penaltyBypassReason: null,
      isParrySkill: false,
    }

    // 1) Active stance: shows cyan toggle rim + active badge, hides false low_mp glint, tooltip shows 0 MP!
    const activeView = mountHud(SkillBarHud, {
      skillSlots: [AUTO_SLOT, AUTO_SLOT, makeLangBaSlot(true, 0)],
      skillBarContracts: [lowMpContract],
    })
    mounted.push(activeView)
    expect(activeView.host.querySelector('[data-testid="skill-agile-toggle-active"]')).not.toBeNull()
    expect(activeView.host.querySelector('[data-testid="skill-agile-toggle-badge"]')?.textContent?.trim()).toBe(
      viLocale.hud.combatV3.stanceActiveBadge,
    )
    expect(activeView.host.querySelector('[data-testid="skill-v3-badge-agile"]')).toBeNull()

    const agileBtn = activeView.host.querySelector('[data-testid="skill-slot-agile"]') as HTMLButtonElement
    agileBtn.dispatchEvent(new MouseEvent('mouseenter'))
    await nextTick()
    const tipTextActive = activeView.host.querySelector('[data-testid="skill-hover-tooltip"]')?.textContent ?? ''
    expect(tipTextActive).toContain('0')
    expect(tipTextActive).not.toContain('9')

    // 2) Inactive stance with 12 MP (3% of 400 maxMP): hides active rim/badge, shows low_mp badge if blocked, tooltip shows 12 MP (not static 9)!
    const inactiveView = mountHud(SkillBarHud, {
      skillSlots: [AUTO_SLOT, AUTO_SLOT, makeLangBaSlot(false, 12)],
      skillBarContracts: [lowMpContract],
    })
    mounted.push(inactiveView)
    expect(inactiveView.host.querySelector('[data-testid="skill-agile-toggle-active"]')).toBeNull()
    expect(inactiveView.host.querySelector('[data-testid="skill-agile-toggle-badge"]')).toBeNull()
    expect(inactiveView.host.querySelector('[data-testid="skill-v3-badge-agile"]')).not.toBeNull()

    const agileBtnOff = inactiveView.host.querySelector('[data-testid="skill-slot-agile"]') as HTMLButtonElement
    agileBtnOff.dispatchEvent(new MouseEvent('mouseenter'))
    await nextTick()
    const tipTextOff = inactiveView.host.querySelector('[data-testid="skill-hover-tooltip"]')?.textContent ?? ''
    expect(tipTextOff).toContain('12')

    // 3) Captions show Vo Ki / Than Phap, auto slot click emits toggleAutoAttack, false autoAttackEnabled hides hud-auto-aura,
    //    and bronze-groove twin-comet SVG overlay renders masked beam groups + obsidian empty well without conic radar.
    const toggleSpy = vi.fn()
    const captions = Array.from(activeView.host.querySelectorAll('.ds-key-caption')).map((el) => el.textContent?.trim())
    expect(captions).toEqual([viLocale.hud.combatV3.skillCaptionAuto, viLocale.hud.combatV3.skillCaptionAgile])

    expect(activeView.host.querySelector('.ds-auto-aura')).toBeNull()
    expect(activeView.host.querySelector('.ds-agile-aura')).toBeNull()
    const grooveSvg = activeView.host.querySelector('.ds-groove-fx-svg')
    expect(grooveSvg?.getAttribute('viewBox')).toBe('0 0 602 294')
    expect(activeView.host.querySelectorAll('#hkh-groove-mask-auto rect')).toHaveLength(5)
    expect(activeView.host.querySelectorAll('#hkh-groove-mask-agile rect')).toHaveLength(5)
    const autoBeam = activeView.host.querySelector('[data-testid="hud-auto-aura"]')
    expect(autoBeam?.getAttribute('mask')).toBe('url(#hkh-groove-mask-auto)')
    const activeAgileBeam = activeView.host.querySelector('[data-testid="skill-agile-toggle-active"]')
    expect(activeAgileBeam?.getAttribute('mask')).toBe('url(#hkh-groove-mask-agile)')

    const pausedAutoView = mountHud(SkillBarHud, {
      skillSlots: [
        AUTO_SLOT,
        AUTO_SLOT,
        {
          ...makeLangBaSlot(false, 0),
          isActive: true,
          isFusionActive: true,
        },
      ],
      autoAttackEnabled: false,
      onToggleAutoAttack: toggleSpy,
    })
    mounted.push(pausedAutoView)
    expect(pausedAutoView.host.querySelector('[data-testid="hud-auto-aura"]')).toBeNull()
    const agileAura = pausedAutoView.host.querySelector('[data-testid="skill-agile-toggle-active"]')
    expect(agileAura).not.toBeNull()
    expect(agileAura?.classList.contains('is-fusion')).toBe(true)
    ;(pausedAutoView.host.querySelector('[data-testid="skill-slot-auto"]') as HTMLButtonElement).click()
    expect(toggleSpy).toHaveBeenCalledTimes(1)

    // 4) Empty or missing (null) agile slot renders obsidian-lacquer infill well so 3D ground does not bleed through.
    const emptyAgileView = mountHud(SkillBarHud, {
      skillSlots: [
        AUTO_SLOT,
        AUTO_SLOT,
        { ...makeLangBaSlot(false, 0), skillId: 'empty_slot_agile', locked: true },
      ],
    })
    mounted.push(emptyAgileView)
    expect(emptyAgileView.host.querySelector('[data-testid="skill-agile-empty-well"]')).not.toBeNull()

    const nullAgileView = mountHud(SkillBarHud, {
      skillSlots: [AUTO_SLOT],
    })
    mounted.push(nullAgileView)
    expect(nullAgileView.host.querySelector('[data-testid="skill-agile-empty-well"]')).not.toBeNull()
  })

  it('displays fixedTiming + minAttackSpeed unlocked cycle cadence (0.57s at 1.0x AS, 0.82s at 1.85x AS) for Ngan Cau Thiet Hoach', async () => {
    const nganCauEntry = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vd_ngan_cau_thiet_hoach')!
    const nganCauSlot: WorldSkillSlotHudState = {
      ...AUTO_SLOT,
      skillId: 'vd_ngan_cau_thiet_hoach',
      nameKey: nganCauEntry.nameKey,
      element: 'fire',
      mpCost: nganCauEntry.mpCost,
    }

    const view100 = mountHud(SkillBarHud, { skillSlots: [nganCauSlot], attackSpeed: 1.0 })
    mounted.push(view100)
    ;(view100.host.querySelector('[data-testid="skill-slot-auto"]') as HTMLButtonElement).dispatchEvent(
      new MouseEvent('mouseenter'),
    )
    await nextTick()
    expect(view100.host.querySelector('[data-testid="skill-auto-cadence-meta"]')?.textContent ?? '').toContain('0.57')

    const view185 = mountHud(SkillBarHud, { skillSlots: [nganCauSlot], attackSpeed: 1.85 })
    mounted.push(view185)
    ;(view185.host.querySelector('[data-testid="skill-slot-auto"]') as HTMLButtonElement).dispatchEvent(
      new MouseEvent('mouseenter'),
    )
    await nextTick()
    const meta185 = view185.host.querySelector('[data-testid="skill-auto-cadence-meta"]')?.textContent ?? ''
    expect(meta185).toContain('0.82')
    expect(meta185).not.toContain('0.28')
  })
})
