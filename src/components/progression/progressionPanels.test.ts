// @vitest-environment jsdom
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { ALL_XINFA_SCROLLS, computeDagNodeLayout, DAG_VIEW_H, DAG_VIEW_W } from './tamPhapViewModel'
import {
  buildTamPhapConditionLines,
  buildTamPhapNodeTooltipDesc,
  buildTamPhapNodeTooltipLines,
  resolveTamPhapNodeVisual,
} from './tamPhapTreeVisuals'
import {
  buildNodeMasteryTierTooltip,
  buildScrollSynergyTooltip,
  buildSkillGuantongTooltip,
  buildVoHocSkillTooltip,
} from './xinfaSynergyTooltip'
import { useTooltip } from '@/composables/useTooltip'
import en from '@/locales/en.json'
import vi from '@/locales/vi.json'
import { resolveV3MartialSkill } from '@/core/xinfa/V3SkillAndPassiveRegistry'
import {
  BASIC_SKILL_CAST_THRESHOLDS,
  resolveBasicSkillNextCastThreshold,
  resolveSkillDisplayNameKey,
  STARTER_XINFA_SCROLL_ID,
} from '@/core/xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '@/core/xinfa/XinfaModule'
import WuxiaHelpButton from '@/components/common/WuxiaHelpButton.vue'
import WuxiaModal from '@/components/common/WuxiaModal.vue'
import WuxiaPanel from '@/components/common/WuxiaPanel.vue'
import Tooltip from '@/components/common/Tooltip.vue'
import {
  buildDrawerHelpTooltip,
  buildIslandStationHelpTooltip,
  buildStandaloneModalHelpTooltip,
} from '@/ui/panelHelpTooltips'
import CharacterProgressionPanel from './CharacterProgressionPanel.vue'
import HeartMethodPanel from './HeartMethodPanel.vue'
import RealmBreakthroughPanel from './RealmBreakthroughPanel.vue'
import SixArtsDetailSection from './SixArtsDetailSection.vue'
import TamPhapNodeInspector from './TamPhapNodeInspector.vue'
import TamPhapResonanceCard from './TamPhapResonanceCard.vue'
import TamPhapSkillTreeTab from './TamPhapSkillTreeTab.vue'
import TamPhapTreeNode from './TamPhapTreeNode.vue'
import VoHocSkillInspector from './VoHocSkillInspector.vue'
import VoHocSkillProgressionCard from './VoHocSkillProgressionCard.vue'
import { tokenizeWuxiaProjectionText } from '@/ui/wuxiaCalligraphyProjection'
import { resolveSkillCornerTags, VO_HOC_SLOT_METAS, type VoHocSkillItemVm } from './voHocViewModel'

function mountPanel(component: Component, props: Record<string, unknown>, locale: 'vi' | 'en' = 'vi') {
  const i18n = createI18n({ legacy: false, locale, fallbackLocale: 'en', messages: { vi, en } })
  const host = document.createElement('div')
  const app = createApp(component, props).use(i18n)
  app.mount(host)
  return { host, unmount: () => app.unmount() }
}

function makeSampleProgression(): ProgressionSlice {
  return {
    equippedHeartMethods: { cultivationId: 'hm_cult_base', professionId: null },
    ownedCultivationHeartMethodIds: ['hm_cult_base'],
    ownedCombatHeartMethodIds: ['vo_mon_basic_kit'],
    ownedProfessionHeartMethodIds: [],
    combatTechniqueProgress: { vo_mon_basic_kit: { level: 1, nodeLevels: {} } },
    professionTechniqueProgress: {},
    unlockedPassiveIds: [],
    equippedPassiveIds: [],
    lastProfessionSwitchWeekBucket: -1,
    completedHiddenBodyRealms: [],
    bodyChapters: {
      refinementTier: 2,
      unlockedMeridianIds: ['m1'],
      nineTurnsSteps: 3,
      fiveOrgansProgress: { heart: 1 },
      quanTheEnabled: false,
      quanTheProgress: 0,
      hiddenExtremeProgress: {},
    },
    nguCanTrainingDaily: { utcDayBucket: 1, successesToday: 1 },
    selectedTalentIds: [],
    pendingBreakthroughTalentChoices: [],
    ordinaryAptitudeStarterSeedRolled: true,
    breakthroughHistory: {},
  }
}

describe('M2 progression Vue panels', () => {
  it('mounts HeartMethodPanel with 2 pure tabs (Van Hanh | Tam Phap) and renders 2-decimal Ngu Can stats in CharacterProgressionPanel', () => {
    const prog = makeSampleProgression()
    const mountedA = mountPanel(HeartMethodPanel, {
      progression: prog,
      playerRealmId: 'innate',
      playerSectId: null,
    })
    expect(mountedA.host.querySelector('[data-testid="tp-tab-van-hanh"]')).not.toBeNull()
    expect(mountedA.host.querySelector('[data-testid="tp-tab-tam-phap"]')).not.toBeNull()
    expect(mountedA.host.querySelector('[data-testid="hm-tab-profession"]')).toBeNull()
    const coordinatorForBadge = new SessionCoordinator()
    coordinatorForBadge.bootOrRestore()
    const mountedWithV3 = mountPanel(HeartMethodPanel, {
      progression: prog,
      v3Contracts: coordinatorForBadge.exportV3UiContracts(),
      playerRealmId: 'innate',
      playerSectId: null,
    })
    expect(mountedWithV3.host.querySelector('[data-testid="tp-chuthien-rates-badge"]')).toBeNull()
    const chuThienClock = mountedWithV3.host.querySelector('[data-testid="tp-permanent-chuthien"]') as HTMLElement
    expect(chuThienClock).not.toBeNull()
    expect(chuThienClock.querySelector('.tp-ct-ring-inner')).toBeNull()
    const clockText = chuThienClock.textContent?.trim() ?? ''
    expect(clockText).toMatch(/^\d+(?:\.\d{2})?$/)
    expect(clockText).not.toContain('/s')
    expect(clockText).not.toContain('+')
    chuThienClock.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.descriptionLines?.map((l) => l.text).join('\n')).not.toContain(
      vi.v3.xinfa.ui.chuThienWeightHint,
    )
    chuThienClock.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    // Empty circle slot hover shows concise live state without 2-way tutorial prose.
    const emptySubSlot = mountedWithV3.host.querySelector('[data-testid="tp-slot-sub-0"] button') as HTMLButtonElement | null
    if (emptySubSlot) {
      emptySubSlot.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
      expect(useTooltip().content.value?.description).not.toContain(vi.v3.xinfa.ui.hintVanHanhTwoWay)
      emptySubSlot.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    }
    // Wave 36: Heart Method Codex and Van Hanh circle slots wire unique Ong Do book covers per scrollId.
    const coBanTileImg = mountedWithV3.host.querySelector(
      `[data-testid="tp-tile-${STARTER_XINFA_SCROLL_ID}"] img`,
    )
    expect(coBanTileImg?.getAttribute('src')).toBe(`/assets/ui/wuxia-ui/xinfa/books/${STARTER_XINFA_SCROLL_ID}.png`)
    const mainSlotImg = mountedWithV3.host.querySelector('[data-testid="tp-slot-main"] .tp-circle-slot__icon')
    expect(mainSlotImg?.getAttribute('src')).toBe(`/assets/ui/wuxia-ui/xinfa/books/${STARTER_XINFA_SCROLL_ID}.png`)
    mountedWithV3.unmount()
    mountedA.unmount()

    const mountedB = mountPanel(CharacterProgressionPanel, {
      baseStats: { strength: 12.34, dexterity: 10.5, intelligence: 10, attunement: 11.25, vitality: 10.05 },
      effectiveStatCap: 300,
      progression: prog,
      talentDefs: [],
    })
    // Wave 36: 3-layer Luc Can Hexagon Radar Chart keeps "Luc Can" card header and replaces bar rows with 6 seal+value buttons.
    const radar = mountedB.host.querySelector('[data-testid="luccan-hexagon-chart"]') as HTMLElement
    expect(radar).not.toBeNull()
    expect(mountedB.host.querySelectorAll('.character-stat-row')).toHaveLength(0)
    expect(mountedB.host.querySelector('.char-core-card .wx-card__title')?.textContent).toContain(vi.v3.char.coreTitle)
    expect(radar.querySelector('[data-testid="luccan-hex-max-poly"]')).not.toBeNull()
    expect(radar.querySelector('[data-testid="luccan-hex-current-poly"]')).not.toBeNull()
    expect(radar.querySelector('[data-testid="luccan-hex-base-poly"]')).not.toBeNull()
    expect(radar.querySelector('[data-testid="luccan-hex-legend"]')).toBeNull()
    expect(radar.textContent).not.toContain(vi.v3.stats.tiLi)
    expect(radar.textContent).not.toContain(vi.v3.stats.shenFa)
    expect(radar.textContent).not.toContain(vi.v3.stats.genGu)
    expect(radar.textContent).not.toContain(vi.v3.stats.neiLi)

    expect(mountedB.host.querySelector('[data-testid="stat-val-tiLi"]')?.textContent?.trim()).toBe('12.3')
    expect(mountedB.host.querySelector('[data-testid="stat-val-genGu"]')?.textContent?.trim()).toBe('10.1')
    expect(mountedB.host.querySelectorAll('[data-testid^="luccan-seal-"]')).toHaveLength(6)
    expect(mountedB.host.querySelector('[data-testid="luccan-seal-tiLi"]')?.getAttribute('src')).toMatch(
      /\/wuxia-seals\/luccan-tili(-active)?\.png\?v=\d+$/,
    )
    // Hovering HTML <button> vertex anchors useTooltip cleanly.
    const tiLiBtn = mountedB.host.querySelector('[data-testid="stat-tiLi"]') as HTMLButtonElement
    expect(tiLiBtn.tagName).toBe('BUTTON')
    tiLiBtn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.title).toBe(vi.v3.stats.tiLi)
    tiLiBtn.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(useTooltip().content.value).toBeNull()

    expect(mountedB.host.querySelector('[data-testid="character-detail-scroll"]')).not.toBeNull()
    expect(mountedB.host.querySelector('[data-testid="character-detail-scroll"]')?.textContent).not.toContain(
      'Uy Lực Tâm Pháp',
    )
    // Unified Thien Phu renders Origin talent + active Heart Method Talents without legacy roll-starter-talent button.
    expect(mountedB.host.querySelector('[data-testid="btn-roll-starter-talent"]')).toBeNull()
    expect(mountedB.host.querySelector('[data-testid="char-talent-origin"]')).not.toBeNull()
    mountedB.unmount()

    // Zero-floor 3-layer hexagon: 0/60 base collapses cleanly to chart center (183.0,116.0) and unlit seals stay dim.
    const mountedZero = mountPanel(CharacterProgressionPanel, {
      baseStats: { strength: 0, dexterity: 0, intelligence: 0, attunement: 0, vitality: 0 },
      effectiveStatCap: 300,
      progression: prog,
      talentDefs: [],
    })
    const zeroBasePts = (
      mountedZero.host.querySelector('[data-testid="luccan-hex-base-poly"]')?.getAttribute('points') ?? ''
    ).split(/\s+/)
    expect(new Set(zeroBasePts)).toEqual(new Set(['183.0,116.0']))
    expect(mountedZero.host.querySelector('[data-testid="luccan-seal-tiLi"]')?.getAttribute('src')).toMatch(
      /\/wuxia-seals\/luccan-tili-dim\.png\?v=\d+$/,
    )
    mountedZero.unmount()

    const mountedUnified = mountPanel(CharacterProgressionPanel, {
      baseStats: { strength: 10, dexterity: 10, intelligence: 10, attunement: 10, vitality: 10 },
      effectiveStatCap: 300,
      progression: prog,
      v3Contracts: {
        unitStats: { layer0Summary: { originId: 'thu_sinh' }, assembled: null, bodyAndMeridians: null },
        xinfaAndSkillBar: { autoActivePassiveIds: ['psv_co_ban'] },
      },
    })
    expect(mountedUnified.host.querySelector('[data-testid="char-talent-origin"]')).not.toBeNull()
    expect(
      mountedUnified.host.querySelector('[data-testid="char-talent-xinfa-psv_co_ban"]'),
    ).not.toBeNull()
    mountedUnified.unmount()
  })

  it('renders Cast-Count Basic Skill progress UI (100/300/900/2700 -> Cao Cap), 5-Tier Xinfa mastery, and clean RealmBreakthroughPanel', async () => {
    const basicDef = resolveV3MartialSkill('skill_basic_quyen_phap')!
    const makeBasicCastVm = (casts: number, level: 1 | 2 | 3 | 4 | 5): VoHocSkillItemVm => {
      const nextThreshold = resolveBasicSkillNextCastThreshold(casts)
      return {
        skillId: basicDef.skillId,
        nameKey: resolveSkillDisplayNameKey(basicDef.skillId, level),
        descKey: basicDef.descKey,
        iconName: 'fist_basic',
        sourceKind: 'basic_origin',
        slotRole: 'slot1',
        skillTier: 'vo',
        typeTagId: 'vo',
        slotMeta: VO_HOC_SLOT_METAS[0]!,
        requiredWeaponTypes: ['quyen'],
        weaponQualification: 'fist',
        pianxiangType: 'gang',
        damageType: 'external',
        powerMultiplier: 1.0,
        mpCost: 3,
        cooldownSec: 0,
        effectiveAttackIntervalSec: 0.7,
        spellGroupId: null,
        spellGroupIds: [],
        ownerScrollId: '',
        ownerScrollNameKey: null,
        ownerScrollNodeUnlocked: true,
        skillNodeLevel: level,
        masteryTierNameKey: `v3.xinfa.ui.masteryTiers.lv${level}`,
        damageMultiplier: 1 + (level - 1) * 0.25,
        isBasicCastSkill: true,
        basicCastCount: casts,
        basicNextCastThreshold: nextThreshold,
        basicCastProgressPct: nextThreshold === null ? 100 : Math.min(100, Math.round((casts / nextThreshold) * 100)),
        isLearned: true,
        isStarterFallback: false,
        equippedInSlot: 'slot1',
        matchesHeldWeapon: true,
        offNaturePenalty: false,
        guantongBypass: false,
        exchangeBypass: false,
        sectExclusiveAffiliation: null,
        sectLocked: false,
        compatibleWithSelectedSlot: true,
      }
    }
    const basicTiers = (curLv: number) =>
      ([1, 2, 3, 4, 5] as const).map((lv) => ({
        level: lv,
        nameKey: `v3.voHoc.masteryTiers.lv${lv}`,
        pctText: `${(1 + (lv - 1) * 0.25).toFixed(2)}x`,
        castThreshold: BASIC_SKILL_CAST_THRESHOLDS[lv - 1],
        met: curLv >= lv,
      }))

    const mBasicLv1 = mountPanel(VoHocSkillInspector, {
      skill: makeBasicCastVm(42, 1),
      heldWeapon: 'quyen' as const,
      mainPianxiang: 'gang' as const,
      selectedSlotKey: 'slot1' as const,
      jingjieTiers: basicTiers(1),
    })
    expect(mBasicLv1.host.querySelector('[data-testid="vohoc-insp-name"]')?.textContent).toBe('Quyền Pháp Cơ Bản')
    expect(mBasicLv1.host.querySelector('[data-testid="vohoc-insp-type-row"]')).not.toBeNull()
    expect(mBasicLv1.host.querySelector('[data-testid="vohoc-insp-mp-row"]')).not.toBeNull()
    expect(mBasicLv1.host.querySelector('.insp-nature-pill')).toBeNull()
    expect(mBasicLv1.host.textContent).not.toContain('Thuận hệ')
    expect(mBasicLv1.host.textContent).not.toContain('Nghịch hệ')
    expect(mBasicLv1.host.textContent).not.toContain('Tốc Đánh')
    expect(mBasicLv1.host.querySelector('[data-testid="vohoc-insp-desc"]')?.textContent).not.toContain('Cao Cấp')
    expect(mBasicLv1.host.querySelector('[data-testid="vohoc-insp-advanced-desc"]')).toBeNull()
    expect(mBasicLv1.host.querySelector('[data-testid="vohoc-formula-card"]')?.classList.contains('is-on-nature')).toBe(
      true,
    )
    expect(mBasicLv1.host.querySelector('[data-testid="vohoc-formula-card"]')?.classList.contains('is-off-nature')).toBe(
      false,
    )
    expect(mBasicLv1.host.querySelector('[data-testid="vohoc-basic-cast-section"]')).toBeNull()
    mBasicLv1.unmount()

    const progCardUpgrades: string[] = []
    const mProgCardLv1 = mountPanel(VoHocSkillProgressionCard, {
      skill: { ...makeBasicCastVm(100, 1), castCount: 100, nextCastThreshold: 300, canUpgradeBasicSkill: true },
      jingjieTiers: basicTiers(1),
      onUpgradeBasicSkill: (sid: string) => progCardUpgrades.push(sid),
    })
    expect(mProgCardLv1.host.querySelector('[data-testid="vohoc-progression-card"]')).not.toBeNull()
    expect(mProgCardLv1.host.querySelector('[data-testid="vohoc-active-tier-crest"]')).not.toBeNull()
    expect(mProgCardLv1.host.querySelector('.vh-meridian-rail-fill')).not.toBeNull()
    expect(mProgCardLv1.host.querySelector('[data-testid="vohoc-cast-progress-bar"]')).not.toBeNull()
    expect(mProgCardLv1.host.querySelectorAll('[data-testid^="vohoc-jingjie-tier-"]')).toHaveLength(5)
    const basicTier3 = mProgCardLv1.host.querySelector('[data-testid="vohoc-jingjie-tier-3"]') as HTMLButtonElement
    basicTier3.click()
    await nextTick()
    expect(
      (mProgCardLv1.host.querySelector('[data-testid="vohoc-active-tier-crest"] img') as HTMLImageElement | null)?.getAttribute('src'),
    ).toContain('vohoc-tier-3.png')
    expect(mProgCardLv1.host.querySelector('[data-testid="vohoc-next-tier-summary"]')?.textContent).toContain(
      vi.v3.voHoc.masteryTierEmblems.lv3,
    )
    basicTier3.click()
    await nextTick()
    expect(
      (mProgCardLv1.host.querySelector('[data-testid="vohoc-active-tier-crest"] img') as HTMLImageElement | null)?.getAttribute('src'),
    ).toContain('vohoc-tier-1.png')
    const basicTier2 = mProgCardLv1.host.querySelector('[data-testid="vohoc-jingjie-tier-2"]') as HTMLElement
    basicTier2.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.title).toBe(vi.v3.voHoc.masteryTiers.lv2)
    const basicTier2TipText = (useTooltip().content.value?.descriptionLines ?? []).map((l) => l.text).join('\n')
    expect(basicTier2TipText).toContain(vi.v3.voHoc.masteryTierLore.t2)
    expect(basicTier2TipText).toContain(vi.v3.voHoc.powerRatioShort)
    expect(basicTier2TipText).not.toContain('1.25x')
    basicTier2.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(useTooltip().content.value).toBeNull()
    expect(mProgCardLv1.host.querySelector('[data-testid="vohoc-tier-milestones"]')).toBeNull()
    expect(mProgCardLv1.host.querySelector('[data-testid="vohoc-next-tier-summary"]')?.textContent).toContain(
      vi.v3.voHoc.masteryTierEmblems.lv2,
    )
    ;(mProgCardLv1.host.querySelector('[data-testid="vohoc-upgrade-basic-btn"]') as HTMLButtonElement).click()
    expect(progCardUpgrades).toEqual(['skill_basic_quyen_phap'])
    mProgCardLv1.unmount()

    const mBasicLv5 = mountPanel(VoHocSkillInspector, {
      skill: makeBasicCastVm(2700, 5),
      heldWeapon: 'quyen' as const,
      mainPianxiang: 'yang' as const,
      selectedSlotKey: 'slot1' as const,
      jingjieTiers: basicTiers(5),
    })
    expect(mBasicLv5.host.querySelector('[data-testid="vohoc-insp-name"]')?.textContent).toBe('Quyền Pháp Cao Cấp')
    expect(mBasicLv5.host.querySelector('.insp-nature-pill')).toBeNull()
    expect(mBasicLv5.host.textContent).not.toContain('Thuận hệ')
    expect(mBasicLv5.host.textContent).not.toContain('Nghịch hệ')
    expect(mBasicLv5.host.textContent).not.toContain('Tốc Đánh')
    expect(mBasicLv5.host.querySelector('[data-testid="vohoc-insp-desc"]')?.textContent).not.toContain('Cao Cấp')
    expect(mBasicLv5.host.querySelector('[data-testid="vohoc-insp-advanced-desc"]')?.textContent).toContain('Đạt Cao Cấp')
    expect(mBasicLv5.host.querySelector('[data-testid="vohoc-formula-card"]')?.classList.contains('is-off-nature')).toBe(
      true,
    )
    expect(mBasicLv5.host.querySelector('[data-testid="vohoc-formula-card"]')?.classList.contains('is-on-nature')).toBe(
      false,
    )
    mBasicLv5.unmount()

    // Verify all 6 skill_basic_* entries hide Cao Cap text at Lv 1..4 and reveal advancedDesc strictly at Lv 5,
    // plus reactive is-on-nature / is-off-nature toggle and clean mobility card with 0 nature pills.
    const allBasicIds = [
      'skill_basic_quyen_phap',
      'skill_basic_dao_phap',
      'skill_basic_am_khi',
      'skill_basic_con_phap',
      'skill_basic_tieu_phap',
      'skill_basic_kiem_phap',
    ] as const
    for (const sid of allBasicIds) {
      const sDef = resolveV3MartialSkill(sid)!
      for (const lv of [1, 2, 3, 4, 5] as const) {
        const mountedBasic = mountPanel(VoHocSkillInspector, {
          skill: {
            ...makeBasicCastVm(lv >= 5 ? 2700 : 0, lv),
            skillId: sDef.skillId,
            nameKey: resolveSkillDisplayNameKey(sDef.skillId, lv),
            descKey: sDef.descKey,
            pianxiangType: sDef.pianxiangType,
            damageType: sDef.damageType,
            requiredWeaponTypes: sDef.requiredWeaponTypes,
            weaponQualification: sDef.weaponQualification,
          },
          heldWeapon: 'quyen' as const,
          mainPianxiang: sDef.pianxiangType,
          selectedSlotKey: 'slot1' as const,
          jingjieTiers: basicTiers(lv),
        })
        expect(mountedBasic.host.querySelector('.insp-nature-pill')).toBeNull()
        expect(mountedBasic.host.textContent).not.toContain('Thuận hệ')
        expect(mountedBasic.host.textContent).not.toContain('Nghịch hệ')
        expect(mountedBasic.host.textContent).not.toContain('Tốc Đánh')
        expect(mountedBasic.host.querySelector('[data-testid="vohoc-insp-desc"]')?.textContent).not.toContain('Cao Cấp')
        if (lv < 5) {
          expect(mountedBasic.host.querySelector('[data-testid="vohoc-insp-advanced-desc"]')).toBeNull()
        } else {
          expect(mountedBasic.host.querySelector('[data-testid="vohoc-insp-advanced-desc"]')?.textContent).toContain(
            'Đạt Cao Cấp',
          )
        }
        mountedBasic.unmount()
      }
    }

    const mobilityDef = resolveV3MartialSkill('skill_gh_lang_ba_vi_bo')!
    const mMobility = mountPanel(VoHocSkillInspector, {
      skill: {
        ...makeBasicCastVm(0, 1),
        skillId: mobilityDef.skillId,
        nameKey: mobilityDef.nameKey,
        descKey: mobilityDef.descKey,
        slotRole: 'slot3',
        skillTier: 'than',
        pianxiangType: mobilityDef.pianxiangType,
        damageType: mobilityDef.damageType,
        requiredWeaponTypes: mobilityDef.requiredWeaponTypes,
        weaponQualification: mobilityDef.weaponQualification,
        effectiveAttackIntervalSec: null,
        isBasicCastSkill: false,
      },
      heldWeapon: 'quyen' as const,
      mainPianxiang: 'yang' as const,
      selectedSlotKey: 'slot3' as const,
      jingjieTiers: basicTiers(1),
    })
    expect(mMobility.host.querySelector('[data-testid="vohoc-mobility-card"]')).not.toBeNull()
    expect(mMobility.host.querySelector('.insp-nature-pill')).toBeNull()
    expect(mMobility.host.textContent).not.toContain('Thuận hệ')
    expect(mMobility.host.textContent).not.toContain('Nghịch hệ')
    expect(mMobility.host.textContent).not.toContain('Tốc Đánh')
    expect(mMobility.host.textContent).not.toContain('px')
    expect(mMobility.host.textContent).not.toContain('i-frame')
    expect(mMobility.host.textContent).toContain('trượng')
    expect(mMobility.host.textContent).toContain(vi.v3.voHoc.evadeWindowLabel)
    mMobility.unmount()

    const reactiveNatureInsp = mountReactivePanel(VoHocSkillInspector, {
      skill: makeBasicCastVm(42, 2),
      heldWeapon: 'quyen' as const,
      mainPianxiang: 'gang' as 'gang' | 'yin',
      selectedSlotKey: 'slot1' as const,
      jingjieTiers: basicTiers(2),
    })
    const reactiveCard = reactiveNatureInsp.host.querySelector('[data-testid="vohoc-formula-card"]') as HTMLElement
    expect(reactiveCard.classList.contains('is-on-nature')).toBe(true)
    expect(reactiveCard.classList.contains('is-off-nature')).toBe(false)
    reactiveNatureInsp.state.mainPianxiang = 'yin'
    await nextTick()
    expect(reactiveCard.classList.contains('is-off-nature')).toBe(true)
    expect(reactiveCard.classList.contains('is-on-nature')).toBe(false)
    reactiveNatureInsp.unmount()

    const mProgCardLv0 = mountPanel(VoHocSkillProgressionCard, {
      skill: { ...makeBasicCastVm(0, 1), skillNodeLevel: 0 },
      jingjieTiers: basicTiers(0),
    })
    expect(
      (mProgCardLv0.host.querySelector('[data-testid="vohoc-active-tier-crest"] img') as HTMLImageElement | null)?.getAttribute('src'),
    ).toContain('vohoc-tier-0.png')
    mProgCardLv0.unmount()

    const mProgCardLv5 = mountPanel(VoHocSkillProgressionCard, {
      skill: { ...makeBasicCastVm(2700, 5), castCount: 2700, nextCastThreshold: null, canUpgradeBasicSkill: false },
      jingjieTiers: basicTiers(5),
    })
    expect(mProgCardLv5.host.querySelector('[data-testid="vohoc-cast-maxed-tag"]')?.textContent?.trim()).toBe(
      vi.v3.voHoc.tierMaxBadge,
    )
    mProgCardLv5.unmount()

    const xinfaDef = resolveV3MartialSkill('la_han_phuc_ho_quyen')!
    const mXinfa = mountPanel(VoHocSkillInspector, {
      skill: {
        ...makeBasicCastVm(0, 1),
        skillId: xinfaDef.skillId,
        nameKey: xinfaDef.nameKey,
        descKey: xinfaDef.descKey,
        sourceKind: 'xinfa_v3' as const,
        ownerScrollId: 'bk_tl_la_han_quyen',
        ownerScrollNameKey: 'xinfa.scrolls.bk_tl_la_han_quyen',
        isBasicCastSkill: false,
        basicCastCount: 0,
        basicNextCastThreshold: null,
        basicCastProgressPct: 0,
      },
      heldWeapon: 'quyen' as const,
      mainPianxiang: 'yang' as const,
      selectedSlotKey: 'slot1' as const,
      jingjieTiers: basicTiers(1),
    })
    expect(mXinfa.host.querySelector('[data-testid="vohoc-dacau-mastery"]')).toBeNull()
    expect(mXinfa.host.querySelector('[data-testid="vohoc-formula-card"]')).not.toBeNull()
    mXinfa.unmount()

    const prog = makeSampleProgression()
    const mRealm = mountPanel(RealmBreakthroughPanel, {
      progression: prog,
      playerRealmId: 'postnatal',
    })
    expect(mRealm.host.textContent).not.toContain('Nội Tại Chung')
    expect(mRealm.host.querySelectorAll('[data-testid^="realm-luccan-seal-"]')).toHaveLength(6)
    expect(mRealm.host.querySelector('[data-testid="btn-open-breakthrough-req"]')).toBeNull()
    expect(mRealm.host.querySelector('[data-testid="realm-appraisal-commentary"]')).not.toBeNull()
    expect(mRealm.host.querySelector('[data-testid="realm-milestone-history"]')).not.toBeNull()
    mRealm.unmount()
  })
})

function mountReactivePanel<T extends Record<string, unknown>>(component: Component, initialProps: T) {
  const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi, en } })
  const state = reactive(initialProps)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const app = createApp({ render: () => h(component as never, state) }).use(i18n)
  app.mount(host)
  return {
    host,
    state,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}

function mountReactiveTreeTab(initialProps: {
  v3Contracts: ReturnType<SessionCoordinator['exportV3UiContracts']>
  activeSectId: string | null
  nowMs: number
}) {
  const emitted: V3KernelAction[] = []
  const mounted = mountReactivePanel(TamPhapSkillTreeTab, {
    ...initialProps,
    onV3Action: (cmd: V3KernelAction) => emitted.push(cmd),
  })
  return { ...mounted, emitted }
}

describe('Tam Phap skill tree SkillPaperTree artstyle + V3 contracts', () => {
  it('computes non-overlapping DAG layout, node frame kinds, condition lines, and safe pan clamping', () => {
    const emptyLayout = computeDagNodeLayout([])
    expect(emptyLayout.positionedNodes).toHaveLength(0)
    expect(emptyLayout.edges).toHaveLength(0)

    expect(ALL_XINFA_SCROLLS).toHaveLength(42)
    expect(ALL_XINFA_SCROLLS.filter((s) => s.manualCategory === 'heart_method')).toHaveLength(15)
    expect(ALL_XINFA_SCROLLS.filter((s) => s.manualCategory === 'martial_skill')).toHaveLength(27)
    const starterScroll = ALL_XINFA_SCROLLS.find((s) => s.scrollId === STARTER_XINFA_SCROLL_ID)!
    const layout = computeDagNodeLayout(starterScroll.nodes)
    expect(layout.positionedNodes).toHaveLength(9)
    expect(layout.edges.length).toBeGreaterThanOrEqual(8)

    const rootPlaced = layout.positionedNodes.find((p) => p.node.nodeId === 'cbnc_root')!
    const attrPlaced = layout.positionedNodes.find((p) => p.node.nodeId === 'cbnc_luyen_hinh')!
    const passivePlaced = layout.positionedNodes.find((p) => p.node.nodeId === 'cbnc_psv_co_ban')!

    const edge = layout.edges.find((e) => e.fromNodeId === 'cbnc_root' && e.toNodeId === 'cbnc_luyen_hinh')!
    expect(edge.fromX).toBe(rootPlaced.xPx)
    expect(edge.fromY).toBe(rootPlaced.yPx)
    expect(edge.toX).toBe(attrPlaced.xPx)
    expect(edge.toY).toBe(attrPlaced.yPx)

    const laHanManual = ALL_XINFA_SCROLLS.find((s) => s.scrollId === 'bk_tl_la_han_quyen')!
    const laHanLayout = computeDagNodeLayout(laHanManual.nodes)
    const skillPlaced = laHanLayout.positionedNodes.find((p) => p.node.nodeId === 'bktllhq_skill')!

    const vRoot = resolveTamPhapNodeVisual(rootPlaced.node, starterScroll, rootPlaced.depth)
    const vAttr = resolveTamPhapNodeVisual(attrPlaced.node, starterScroll, attrPlaced.depth)
    const vPassive = resolveTamPhapNodeVisual(passivePlaced.node, starterScroll, passivePlaced.depth)
    const vSkill = resolveTamPhapNodeVisual(skillPlaced.node, laHanManual, skillPlaced.depth)
    expect(vRoot.frameKind).toBe('parent')
    expect(vRoot.iconUrl).toBe(`/assets/ui/wuxia-ui/xinfa/books/${STARTER_XINFA_SCROLL_ID}.png`)
    expect(vAttr.frameKind).toBe('sub')
    expect(vPassive.frameKind).toBe('passive')
    expect(vSkill.frameKind).toBe('main')
    for (const v of [vRoot, vAttr, vPassive, vSkill]) {
      expect(v.iconUrl).toMatch(/^\/assets\/ui\/wuxia-/)
    }

    // Verify condensed Guantong & Aoyi synergy tooltips without heartWeiLi or verbose conceptual intros.
    const voDang = ALL_XINFA_SCROLLS.find((s) => s.scrollId === 'vo_dang_thai_cuc_than_cong')!
    const synergyI18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi, en } })
    const trVi = (k: string, p?: Record<string, string | number>) =>
      p ? synergyI18n.global.t(k, p) : synergyI18n.global.t(k)
    const voDangTip = buildScrollSynergyTooltip(voDang, trVi)
    expect(voDangTip.description).not.toContain('Uy Lực Tâm Pháp')
    expect(voDangTip.description).not.toContain('Tương tác Võ Kỹ × Chủ Tâm Pháp')
    expect(voDangTip.description).not.toContain('Tương tác Tâm Pháp × Tâm Pháp')
    expect(voDangTip.description).toContain('Kiếm Pháp')
    expect(voDangTip.description).toContain('Lưỡng Nghi Thái Cực')
    const coBanTip = buildScrollSynergyTooltip(starterScroll, trVi)
    expect(coBanTip.description).not.toContain('Uy Lực Tâm Pháp')
    expect(coBanTip.description).toContain('Âm +1.6')
    expect(coBanTip.description).toContain('Dương +1.6')
    const martialManualTip = buildScrollSynergyTooltip(laHanManual, trVi)
    expect(martialManualTip.description).not.toContain(vi.v3.xinfa.ui.synergyTip.martialSkillManualHint)
    expect(martialManualTip.description).toContain('La Hán Phục Hổ Quyền')
    const sampleSkillTip = buildSkillGuantongTooltip(
      { spellGroupId: 'kiem', pianxiangType: 'rou' },
      trVi,
    )
    expect(sampleSkillTip.title).toContain('Quán Thông')
    expect(sampleSkillTip.description).toContain('Thái Cực Thần Công')
    expect(sampleSkillTip.description).not.toContain('tương tác ẩn giữa Võ Kỹ')

    const tcPassiveNode = voDang.nodes.find((n) => n.nodeId === 'vdtc_psv_suc_the')!
    const tr = (k: string) => k
    const unmetLines = buildTamPhapConditionLines({
      node: tcPassiveNode,
      scroll: voDang,
      nodeLevels: {},
      ctx: {
        layer0BaseStats: { tiLi: 0, shenFa: 0, genGu: 0, neiLi: 0, zhiJue: 0, jingJue: 0, wuXing: 5, fuYuan: 5 },
        layer0WeaponMasteries: { quyen: 0, kiem: 0, dao: 0, con: 0, amkhi: 0, amluat: 0 },
        sixArts: {},
      },
      tr,
    })
    expect(unmetLines.map((l) => [l.key, l.met])).toEqual([
      ['prereq-vdtc_suc_the', false],
      ['prereq-vdtc_ta_luc', false],
    ])

    const metLines = buildTamPhapConditionLines({
      node: tcPassiveNode,
      scroll: voDang,
      nodeLevels: { vdtc_root: 1, vdtc_suc_the: 1, vdtc_hu_thuc: 1, vdtc_ta_luc: 1 },
      ctx: {
        layer0BaseStats: { tiLi: 10, shenFa: 10, genGu: 10, neiLi: 30, zhiJue: 10, jingJue: 10, wuXing: 10, fuYuan: 10 },
        layer0WeaponMasteries: { quyen: 0, kiem: 0, dao: 0, con: 0, amkhi: 0, amluat: 0 },
        sixArts: {},
      },
      tr,
    })
    expect(metLines.every((l) => l.met)).toBe(true)
    expect(DAG_VIEW_W).toBe(520)
    expect(DAG_VIEW_H).toBe(430)

    const attrTooltip = buildTamPhapNodeTooltipDesc({
      node: attrPlaced.node,
      currentLevel: 1,
      tr: (k) => (k === 'v3.xinfa.ui.nodeGroups.stat' ? 'Node Chỉ Số' : k === 'v3.xinfa.ui.statRows.tiLi' ? 'Tỷ Lực' : k === 'v3.xinfa.ui.statRows.genGu' ? 'Căn Cốt' : k),
      te: () => true,
    })
    expect(attrTooltip).toContain('Tỷ Lực +2')
    expect(attrTooltip).toContain('Căn Cốt +2')
  })

  it('renders ornate SkillPaperTree chrome, multi-level DAG nodes, timed learning rings, and V3 action emissions', async () => {
    let wallMs = 1_000_000
    let monoMs = 0
    const timeAuthority = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session = new SessionCoordinator({ timeAuthority })
    session.bootOrRestore(wallMs)
    const learnTimed = (scrollId: string, nodeId: string) => {
      const started = session.dispatchV3Action({ kind: 'xinfa_v3.start_node_learning', scrollId, nodeId })
      expect(started.ok, `start_node_learning failed for ${scrollId}/${nodeId}: ${started.reason}`).toBe(true)
      const endsAtMs = (started.data?.job as { endsAtMs: number }).endsAtMs
      const dt = Math.max(1_000, endsAtMs - timeAuthority.now() + 1_000)
      wallMs += dt
      monoMs += dt
      session.stepFrame(1_000)
    }
    const seed = session.getDetachedSlices()
    seed.player.insightCurrent = 12_000
    seed.player.totalInsightGained = 12_000
    seed.player.combatExp = 12_000
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seed }, wallMs)
    session.dispatchV3Action({ kind: 'xinfa_v3.start_node_learning', scrollId: STARTER_XINFA_SCROLL_ID, nodeId: 'cbnc_luyen_hinh' })

    const mounted = mountReactiveTreeTab({
      v3Contracts: session.exportV3UiContracts(),
      activeSectId: null,
      nowMs: wallMs + 5_000,
    })

    // Stage renders inside WuxiaCard dark lacquer frame with wuxia-ui PNG frames.
    const stage = mounted.host.querySelector('[data-testid="tp-tree-stage"]')
    expect(stage?.classList.contains('wx-card')).toBe(true)
    const frameImgs = [...mounted.host.querySelectorAll('.skill-node-frame')].map((el) => el.getAttribute('src') ?? '')
    expect(frameImgs).toContain('/assets/ui/wuxia-ui/controls/skill-node-parent-v1.png')
    expect(frameImgs).toContain('/assets/ui/wuxia-ui/controls/skill-node-sub-v1.png')
    expect(frameImgs).toContain('/assets/ui/wuxia-ui/controls/skill-node-passive-v1.png')

    // Edge states & comet flow: cbnc_root -> cbnc_luyen_hinh is actively learning.
    const learningEdge = mounted.host.querySelector('.skill-edge.edge--learning')
    expect(learningEdge).not.toBeNull()
    expect(learningEdge?.querySelector('.edge-flow')).not.toBeNull()

    // Watch auto-selected active learning node cbnc_luyen_hinh: ring + clean "Huy Linh Ngo" label (no "Hoan 100%").
    const learningNode = mounted.host.querySelector('[data-testid="tp-node-cbnc_luyen_hinh"]') as HTMLButtonElement
    expect(learningNode.classList.contains('skill-node--learning')).toBe(true)
    expect(learningNode.classList.contains('selected')).toBe(true)
    const cancelLearnBtn = mounted.host.querySelector('[data-testid="btn-cancel-node-learning"]') as HTMLButtonElement
    expect(cancelLearnBtn.textContent?.trim()).toBe('Hủy Lĩnh Ngộ')
    expect(cancelLearnBtn.textContent).not.toContain('Hoàn 100%')
    cancelLearnBtn.click()
    expect(mounted.emitted.at(-1)).toEqual({
      kind: 'xinfa_v3.cancel_node_learning',
      scrollId: STARTER_XINFA_SCROLL_ID,
      nodeId: 'cbnc_luyen_hinh',
    })

    // Click locked child cbnc_psv_co_ban -> padlock overlay & unmet prerequisite condition line in inspector.
    const lockedNode = mounted.host.querySelector('[data-testid="tp-node-cbnc_psv_co_ban"]') as HTMLButtonElement
    expect(lockedNode.querySelector('.skill-node-lock')).not.toBeNull()
    lockedNode.click()
    await nextTick()
    const condItems = [...mounted.host.querySelectorAll('.detail-conditions li')]
    expect(condItems.length).toBeGreaterThan(0)
    expect(condItems.every((li) => !li.classList.contains('is-met'))).toBe(true)

    // Complete timed study for prerequisites -> cbnc_psv_co_ban becomes startable!
    session.dispatchV3Action({ kind: 'xinfa_v3.cancel_node_learning', scrollId: STARTER_XINFA_SCROLL_ID, nodeId: 'cbnc_luyen_hinh' })
    learnTimed(STARTER_XINFA_SCROLL_ID, 'cbnc_luyen_hinh')
    learnTimed(STARTER_XINFA_SCROLL_ID, 'cbnc_khinh_than')
    learnTimed(STARTER_XINFA_SCROLL_ID, 'cbnc_duong_huyet')
    learnTimed(STARTER_XINFA_SCROLL_ID, 'cbnc_linh_giac')
    mounted.state.v3Contracts = session.exportV3UiContracts()
    mounted.state.nowMs = wallMs
    await nextTick()

    const availPassive = mounted.host.querySelector('[data-testid="tp-node-cbnc_psv_co_ban"]') as HTMLButtonElement
    expect(availPassive.querySelector('.skill-node-can')).not.toBeNull()
    availPassive.click()
    await nextTick()
    ;(mounted.host.querySelector('[data-testid="btn-start-node-learning"]') as HTMLButtonElement).click()
    expect(mounted.emitted.at(-1)).toEqual({
      kind: 'xinfa_v3.start_node_learning',
      scrollId: STARTER_XINFA_SCROLL_ID,
      nodeId: 'cbnc_psv_co_ban',
    })

    // Acquire skill-bearing Martial Manual (bk_tl_la_han_quyen), learn root + skill Lv 1:
    // 5 Mastery Tiers render, tp-jingjie-card is gone, Root-level cap warning & dual resource rows show!
    expect(
      session.dispatchKernelCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'acquire_scroll',
        payload: { scrollId: 'bk_tl_la_han_quyen' },
      }).ok,
    ).toBe(true)
    learnTimed('bk_tl_la_han_quyen', 'bktllhq_root')
    learnTimed('bk_tl_la_han_quyen', 'bktllhq_skill')
    mounted.state.v3Contracts = session.exportV3UiContracts()
    mounted.state.nowMs = wallMs
    await nextTick()
    ;(mounted.host.querySelector('[data-testid="tp-tile-bk_tl_la_han_quyen"]') as HTMLElement).click()
    await nextTick()

    const learnedSkill = mounted.host.querySelector('[data-testid="tp-node-bktllhq_skill"]') as HTMLButtonElement
    learnedSkill.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="tp-jingjie-card"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-upgrade-spell-jingjie"]')).toBeNull()
    const medalEl = mounted.host.querySelector('[data-testid="tp-mastery-medal"]') as HTMLElement
    expect(medalEl).not.toBeNull()
    expect(medalEl.querySelector('img')?.getAttribute('src')).toBe('/assets/ui/wuxia-ui/icons/mastery-tiers/vohoc-tier-1.png')
    expect(medalEl.querySelector('img')?.getAttribute('alt')).toBe(vi.v3.voHoc.masteryTiers.lv1)
    expect(medalEl.textContent?.trim()).toBe('')
    medalEl.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.title).toBe(vi.v3.voHoc.skillTierPreviewTitle)
    const tipText = (useTooltip().content.value?.descriptionLines ?? []).map((l) => l.text).join('\n')
    expect(tipText).toContain(vi.v3.voHoc.masteryTiers.lv2)
    expect(tipText).not.toContain('1.25x')
    medalEl.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(useTooltip().content.value).toBeNull()
    expect(mounted.host.querySelector('[data-testid="tp-insight-readiness-bar"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="tp-root-cap-warning"]')).not.toBeNull()
    const studyNeedLine = mounted.host.querySelector('[data-testid="tp-study-need-line"]')
    expect(studyNeedLine?.textContent).toContain('Cần:')
    expect(studyNeedLine?.textContent).not.toContain('Nguyên Liệu Có / Cần')
    expect(studyNeedLine?.textContent).not.toContain('/')
    expect(mounted.host.querySelector('[data-testid="tp-study-resource-row"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="tp-study-combatexp-row"]')).not.toBeNull()
    expect(mounted.host.querySelectorAll('.skill-effect.met').length).toBeGreaterThan(0)

    // Upgrade Root to Lv 2 via timed learning, assert cast-gate blocks Lv 2 skill without casts, then seed 100 casts -> bktllhq_skill is startable!
    learnTimed('bk_tl_la_han_quyen', 'bktllhq_root')
    mounted.state.v3Contracts = session.exportV3UiContracts()
    mounted.state.nowMs = wallMs
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="tp-root-cap-warning"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="tp-cast-gate-warning"]')).not.toBeNull()
    expect((mounted.host.querySelector('[data-testid="btn-start-node-learning"]') as HTMLButtonElement).disabled).toBe(true)

    const castSeeded = session.getDetachedSlices()
    castSeeded.xinfaV3!.skillCastCountsById = {
      ...(castSeeded.xinfaV3!.skillCastCountsById ?? {}),
      la_han_phuc_ho_quyen: 100,
    }
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: castSeeded }, wallMs)
    mounted.state.v3Contracts = session.exportV3UiContracts()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="tp-cast-gate-warning"]')).toBeNull()
    ;(mounted.host.querySelector('[data-testid="btn-start-node-learning"]') as HTMLButtonElement).click()
    expect(mounted.emitted.at(-1)).toEqual({
      kind: 'xinfa_v3.start_node_learning',
      scrollId: 'bk_tl_la_han_quyen',
      nodeId: 'bktllhq_skill',
    })

    // Bottom-right lotus Tan Cong icon button opens ConfirmModal before emitting reset command.
    const tanCongBtn = mounted.host.querySelector('[data-testid="btn-v3-tan-cong"]') as HTMLButtonElement
    tanCongBtn.click()
    await nextTick()
    const confirmTanCongBtn = mounted.host.querySelector('[data-testid="wx-confirm-accept"]') as HTMLButtonElement
    expect(confirmTanCongBtn).not.toBeNull()
    confirmTanCongBtn.click()
    await nextTick()
    expect(mounted.emitted.at(-1)).toEqual({
      kind: 'xinfa_v3.tan_cong_scroll',
      scrollId: 'bk_tl_la_han_quyen',
    })

    mounted.unmount()
  })

  it('triggers burst completion animation on status transition to learned and supports hover tooltips safely', async () => {
    const mounted = mountReactivePanel(TamPhapTreeNode, {
      nodeId: 'vm_n1_skill',
      status: 'learning' as 'learned' | 'learning' | 'available' | 'locked',
      selected: false,
      canStartNow: false,
      frameKind: 'parent' as const,
      iconUrl: '/assets/ui/wuxia-skills/fist_basic.png',
      label: 'Test Node',
      subText: '50%',
      tooltipTitle: 'Test Node',
      tooltipDesc: 'Desc',
      learningProgress: { progressPct: 50, remainingSec: 12 } as { readonly progressPct: number; readonly remainingSec: number } | null,
    })

    const btn = mounted.host.querySelector('[data-testid="tp-node-vm_n1_skill"]') as HTMLButtonElement
    btn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.title).toBe('Test Node')
    btn.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(useTooltip().content.value).toBeNull()
    expect(btn.querySelector('.skill-node-burst')).toBeNull()

    mounted.state.status = 'learned'
    mounted.state.learningProgress = null
    await nextTick()
    expect(btn.classList.contains('bursting')).toBe(true)
    expect(btn.querySelector('.skill-node-burst')).not.toBeNull()
    btn.querySelector('.skill-node-burst')!.dispatchEvent(new Event('animationend'))
    await nextTick()
    expect(btn.classList.contains('bursting')).toBe(false)

    // Hovering right before unmount must clear global tooltip state instead of leaking it.
    btn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.title).toBe('Test Node')
    mounted.unmount()
    expect(useTooltip().content.value).toBeNull()
  })

  it('keeps Tam Phap DAG fixed-viewport (zero pan/zoom) with 5 Ngu Tinh toggle filters, owned-only library, and clean Noi Thi inspector', async () => {
    const session = new SessionCoordinator()
    session.bootOrRestore(1_000_000)
    // Default unseeded session shows owned scrolls only (starter co_ban_noi_cong).
    const unseededMounted = mountReactiveTreeTab({
      v3Contracts: session.exportV3UiContracts(),
      activeSectId: null,
      nowMs: 1_000_000,
    })
    expect(unseededMounted.host.querySelectorAll('[data-testid^="tp-tile-"]')).toHaveLength(1)
    expect(unseededMounted.host.querySelector('[data-testid="tp-category-filter"]')).not.toBeNull()
    unseededMounted.unmount()

    for (const s of ALL_XINFA_SCROLLS) {
      session.dispatchKernelCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'acquire_scroll',
        payload: { scrollId: s.scrollId },
      })
    }
    const mounted = mountReactiveTreeTab({
      v3Contracts: session.exportV3UiContracts(),
      activeSectId: null,
      nowMs: 1_000_000,
    })

    const viewport = mounted.host.querySelector('.tp-tree-viewport') as HTMLElement
    const graphEl = mounted.host.querySelector('.tp-tree-graph') as HTMLElement
    expect(graphEl.style.transform).toBe('')
    viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true }))
    await nextTick()
    expect(graphEl.style.transform).toBe('')

    // 5 Ngu Tinh icon toggles filter codex cleanly without dropdown/sort controls.
    const toggles = mounted.host.querySelectorAll('[data-testid^="tp-nature-filter-"]')
    expect(toggles).toHaveLength(5)
    expect(mounted.host.querySelector('[data-testid="tp-sort-toggle"]')).toBeNull()

    const yinToggle = mounted.host.querySelector('[data-testid="tp-nature-filter-yin"]') as HTMLButtonElement
    yinToggle.click()
    await nextTick()
    expect(yinToggle.classList.contains('is-active')).toBe(true)
    const filteredCount = mounted.host.querySelectorAll('[data-testid^="tp-tile-"]').length
    expect(filteredCount).toBeGreaterThan(0)
    expect(filteredCount).toBeLessThan(ALL_XINFA_SCROLLS.length)
    yinToggle.click()
    await nextTick()
    expect(mounted.host.querySelectorAll('[data-testid^="tp-tile-"]').length).toBe(ALL_XINFA_SCROLLS.length)

    // Inspector titled Noi Thi with zero Tang / mm:ss / slot-cap clutter.
    const inspectorText = mounted.host.querySelector('[data-testid="tp-node-inspector"]')?.textContent ?? ''
    expect(inspectorText).toContain(vi.v3.char.detailsTitle)
    expect(inspectorText).not.toMatch(/Tầng\s*\d+\/10/i)
    expect(inspectorText).not.toMatch(/\d{2}:\d{2}/)

    mounted.unmount()
  })

  it('fixes P1/P2 regressions: standalone Jingjie UX, literal node names, multi-tag parry support, en locale consistency, resonance rounding, and Breakthrough dialog focus/close cleanup', async () => {
    // 1. tamPhapTreeVisuals marks skill/passive proper names literal: true.
    const laHanManual = ALL_XINFA_SCROLLS.find((s) => s.scrollId === 'bk_tl_la_han_quyen')!
    const skillNode = laHanManual.nodes.find((n) => n.unlocksSkillId) ?? laHanManual.nodes[1]!
    const rootLines = buildTamPhapNodeTooltipLines({
      node: skillNode,
      tr: (k) => k,
      te: () => true,
    })
    expect(rootLines.some((l) => l.literal === true)).toBe(true)

    // Tree node tooltips & mastery tier tooltips mark maxMp literal and force [[lc:neiLi]] even when >= 10.
    const bacMinh = ALL_XINFA_SCROLLS.find((s) => s.scrollId === 'giang_ho_bac_minh_than_cong')!
    const bacMinhRoot = bacMinh.nodes.find((n) => n.isRoot)!
    const statRowTr = (k: string) =>
      k === 'v3.xinfa.ui.statRows.maxMp' || k === 'v3.xinfa.ui.statRows.neiLi' ? 'Nội Lực' : k
    const treeStatLines = buildTamPhapNodeTooltipLines({
      node: bacMinhRoot,
      currentLevel: 5,
      tr: statRowTr,
      te: () => true,
    })
    expect(treeStatLines.some((l) => l.text === 'Nội Lực +184' && l.literal === true)).toBe(true)
    expect(treeStatLines.some((l) => l.text === '[[lc:neiLi]] +12.8' && !l.literal)).toBe(true)
    const tierTip = buildNodeMasteryTierTooltip({
      scroll: bacMinh,
      node: bacMinhRoot,
      tierLevel: 5,
      currentLevel: 1,
      tr: statRowTr,
      te: () => true,
    })
    expect(tierTip.descriptionLines?.some((l) => l.text.startsWith('Nội Lực: ') && l.literal === true)).toBe(true)
    expect(tierTip.descriptionLines?.some((l) => l.text.startsWith('[[lc:neiLi]]: ') && !l.literal)).toBe(true)

    // 2. resolveSkillCornerTags supports Vo/Tuyet/Tran/Than tiers cleanly (no parry tag).
    expect(resolveSkillCornerTags('slot1', { skillTier: 'tran' })).toEqual({
      typeTagId: 'tran',
    })
    expect(resolveSkillCornerTags('slot1', { skillTier: 'tuyet' })).toEqual({
      typeTagId: 'tuyet',
    })
    expect(resolveSkillCornerTags('slot3', { skillTier: 'vo' })).toEqual({
      typeTagId: 'vo',
    })
    expect(resolveSkillCornerTags('slot3')).toEqual({
      typeTagId: 'than',
    })

    // 3. Standalone basic cast skill (ownerScrollId === '') hides dead-end Xinfa Jingjie hint & hides redundant own-role CTA when already equipped in its own slot.
    const basicAmKhiDef = resolveV3MartialSkill('skill_basic_am_khi')!
    const standaloneVm: VoHocSkillItemVm = {
      skillId: basicAmKhiDef.skillId,
      nameKey: basicAmKhiDef.nameKey,
      descKey: basicAmKhiDef.descKey,
      iconName: 'music_wave',
      sourceKind: 'basic_origin',
      slotRole: 'slot1',
      skillTier: 'vo',
      typeTagId: 'vo',
      slotMeta: VO_HOC_SLOT_METAS[0]!,
      requiredWeaponTypes: ['amkhi'],
      weaponQualification: 'dual_dagger',
      pianxiangType: 'yin',
      damageType: 'internal',
      powerMultiplier: 1.0,
      mpCost: 3,
      cooldownSec: 0,
      effectiveAttackIntervalSec: 0.7,
      spellGroupId: null,
      spellGroupIds: [],
      ownerScrollId: '',
      ownerScrollNameKey: null,
      ownerScrollNodeUnlocked: true,
      skillNodeLevel: 1,
      masteryTierNameKey: 'v3.xinfa.ui.masteryTiers.lv1',
      damageMultiplier: 1.0,
      isBasicCastSkill: true,
      basicCastCount: 25,
      basicNextCastThreshold: 100,
      basicCastProgressPct: 25,
      isLearned: true,
      isStarterFallback: false,
      equippedInSlot: 'slot1',
      matchesHeldWeapon: true,
      offNaturePenalty: false,
      guantongBypass: false,
      exchangeBypass: false,
      sectExclusiveAffiliation: null,
      sectLocked: false,
      compatibleWithSelectedSlot: false,
    }
    const standaloneInsp = mountPanel(VoHocSkillInspector, {
      skill: standaloneVm,
      heldWeapon: 'amkhi',
      mainPianxiang: 'yin',
      selectedSlotKey: 'slot2',
      jingjieTiers: [],
    })
    expect(standaloneInsp.host.querySelector('[data-testid="vohoc-jingjie-section"]')).toBeNull()
    expect(standaloneInsp.host.querySelector('[data-testid="vohoc-formula-card"]')).not.toBeNull()
    expect(standaloneInsp.host.querySelector('[data-testid="vohoc-insp-mp-row"]')).not.toBeNull()
    expect(standaloneInsp.host.querySelector('[data-testid="vohoc-formula-expr"]')?.textContent).toContain('Dựa trên: Nội công')
    expect(standaloneInsp.host.textContent).not.toContain('Nền kình')
    expect(standaloneInsp.host.textContent).not.toContain('Cộng thêm')
    expect(
      [...standaloneInsp.host.querySelectorAll('[data-testid="vohoc-insp-type-row"] .wx-gold-word')].map((el) => el.textContent),
    ).toContain('Âm')
    standaloneInsp.unmount()
    const standaloneProg = mountPanel(VoHocSkillProgressionCard, {
      skill: standaloneVm,
      jingjieTiers: [],
    })
    expect(standaloneProg.host.querySelector('[data-testid="vohoc-cast-progress-bar"]')).not.toBeNull()
    standaloneProg.unmount()

    const viI18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi, en } })
    const trVi = (k: string, p?: Record<string, string | number>) => (p ? viI18n.global.t(k, p) : viI18n.global.t(k))
    const standaloneTip = buildVoHocSkillTooltip(standaloneVm, trVi)
    expect(standaloneTip.description).not.toContain(vi.v3.voHoc.jingjieUpgradeInXinfaNote)
    expect(standaloneTip.description).toContain('25 / 100')

    // 4. English locale avoids hardcoded Vietnamese calligraphy words in VoHocSkillInspector & TamPhapResonanceCard.
    const enMounted = mountPanel(
      VoHocSkillInspector,
      {
        skill: standaloneVm,
        heldWeapon: 'amkhi',
        mainPianxiang: 'yin',
        selectedSlotKey: 'slot1',
        jingjieTiers: [],
      },
      'en',
    )
    expect(enMounted.host.querySelectorAll('.wx-gold-word')).toHaveLength(0)
    expect(enMounted.host.textContent).toContain('Scales with:')
    expect(enMounted.host.textContent).toContain('Yin')
    expect(enMounted.host.querySelector('.insp-nature-pill')).toBeNull()
    expect(enMounted.host.textContent).not.toContain('Atk Speed')
    expect(enMounted.host.querySelector('[data-testid="vohoc-insp-desc"]')?.textContent).not.toContain('Cao Cap')
    expect(enMounted.host.querySelector('[data-testid="vohoc-insp-advanced-desc"]')).toBeNull()
    enMounted.unmount()

    const enLv5Mounted = mountPanel(
      VoHocSkillInspector,
      {
        skill: { ...standaloneVm, skillNodeLevel: 5 },
        heldWeapon: 'amkhi',
        mainPianxiang: 'yin',
        selectedSlotKey: 'slot1',
        jingjieTiers: [],
      },
      'en',
    )
    expect(enLv5Mounted.host.querySelector('[data-testid="vohoc-insp-advanced-desc"]')?.textContent).toContain('At Cao Cap')
    enLv5Mounted.unmount()

    // 5. TamPhapResonanceCard rounds fractional pointsToNextTier (11.67 -> 12) and projects harmony natures in vi.
    const resMounted = mountPanel(TamPhapResonanceCard, {
      resonance: {
        monoByNature: {
          yin: { nature: 'yin', value: 18.33, activeTier: 0, nextTier: 30, pointsToNextTier: 11.67, damageBonusPct: 0, damageTakenReductionPct: 0, regenHpPerTurn: 0, regenMpPerTurn: 0, critRateBonus: 0, poisonBonusDamage: 0 },
          rou: { nature: 'rou', value: 0, activeTier: 0, nextTier: 30, pointsToNextTier: 30, damageBonusPct: 0, damageTakenReductionPct: 0, regenHpPerTurn: 0, regenMpPerTurn: 0, critRateBonus: 0, poisonBonusDamage: 0 },
          yang: { nature: 'yang', value: 0, activeTier: 0, nextTier: 30, pointsToNextTier: 30, damageBonusPct: 0, damageTakenReductionPct: 0, regenHpPerTurn: 0, regenMpPerTurn: 0, critRateBonus: 0, poisonBonusDamage: 0 },
          gang: { nature: 'gang', value: 0, activeTier: 0, nextTier: 30, pointsToNextTier: 30, damageBonusPct: 0, damageTakenReductionPct: 0, regenHpPerTurn: 0, regenMpPerTurn: 0, critRateBonus: 0, poisonBonusDamage: 0 },
          du: { nature: 'du', value: 0, activeTier: 0, nextTier: 30, pointsToNextTier: 30, damageBonusPct: 0, damageTakenReductionPct: 0, regenHpPerTurn: 0, regenMpPerTurn: 0, critRateBonus: 0, poisonBonusDamage: 0 },
        },
        harmonies: [{ id: 'can_khon', active: false }],
      },
    })
    expect(resMounted.host.textContent).toContain('12')
    expect(resMounted.host.textContent).not.toContain('11.67')
    expect([...resMounted.host.querySelectorAll('.syn-tag .wx-gold-word')].map((el) => el.textContent)).toContain('Âm')
    const firstChip = resMounted.host.querySelector('.nat-chip') as HTMLElement
    firstChip.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.description).not.toContain('30/70/130/150')
    expect(useTooltip().content.value?.description).toContain('18.3')
    firstChip.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    resMounted.unmount()

    // 6. Reactive RealmBreakthroughPanel syncs selected realm & milestone history when playerRealmId promotes organically.
    useTooltip().hideTooltip()
    const reactiveRealm = mountReactivePanel(RealmBreakthroughPanel, {
      playerRealmId: 'postnatal',
    })
    await nextTick()
    expect(reactiveRealm.host.querySelector('[data-testid="realm-history-innate"]')).toBeNull()
    reactiveRealm.state.playerRealmId = 'innate'
    await nextTick()
    expect(reactiveRealm.host.querySelector('[data-testid="realm-history-innate"]')).not.toBeNull()
    expect(reactiveRealm.host.querySelector('[data-testid="btn-open-breakthrough-req"]')).toBeNull()
    reactiveRealm.unmount()
  })

  it('builds panelHelp tooltips and supports WuxiaHelpButton hover, click toggle, and WuxiaPanel/WuxiaModal forwarding', async () => {
    const echoTr = (k: string) => k
    const drawerTip = buildDrawerHelpTooltip('heart_methods', echoTr)
    expect(drawerTip.title).toBe('panelHelp.drawers.heart_methods.title')
    expect(drawerTip.description).toBe('panelHelp.drawers.heart_methods.body')
    expect(drawerTip.maxWidthPx).toBe(460)

    expect(buildIslandStationHelpTooltip('art_trong_duoc', echoTr).title).toBe(
      'panelHelp.stations.herb_garden.title',
    )
    expect(buildIslandStationHelpTooltip('art_cam_nghe', echoTr).title).toBe(
      'panelHelp.stations.cam_dai.title',
    )
    expect(buildIslandStationHelpTooltip('drill_ti_li', echoTr).title).toBe(
      'panelHelp.stations.drill.title',
    )
    expect(buildIslandStationHelpTooltip('unknown_spot', echoTr).title).toBe(
      'panelHelp.stations.default.title',
    )
    expect(buildStandaloneModalHelpTooltip('cam_dai', echoTr).title).toBe(
      'panelHelp.modals.cam_dai.title',
    )

    useTooltip().hideTooltip()
    const btnMounted = mountPanel(WuxiaHelpButton, {
      tooltip: drawerTip,
      variant: 'paper',
      testId: 'test-help-btn',
    })
    const btn = btnMounted.host.querySelector('[data-testid="test-help-btn"]') as HTMLButtonElement
    expect(btn.textContent?.trim()).toBe('?')
    // Hover opens transiently and mouseleave closes when unpinned.
    btn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.maxWidthPx).toBe(460)
    btn.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(useTooltip().content.value).toBeNull()

    // Hover + first click pins open (stays open on mouseleave), second click closes.
    btn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    btn.click()
    await nextTick()
    expect(useTooltip().content.value?.title).toBe(drawerTip.title)
    btn.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    await nextTick()
    expect(useTooltip().content.value?.title).toBe(drawerTip.title)
    btn.click()
    await nextTick()
    expect(useTooltip().content.value).toBeNull()

    // Pinned tooltip closes on outside pointerdown, and unmounting cleans up cleanly.
    btn.click()
    await nextTick()
    expect(useTooltip().content.value?.title).toBe(drawerTip.title)
    window.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await nextTick()
    expect(useTooltip().content.value).toBeNull()

    btn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.maxWidthPx).toBe(460)
    btnMounted.unmount()
    expect(useTooltip().content.value).toBeNull()

    const panelMounted = mountPanel(WuxiaPanel, {
      title: 'Panel',
      variant: 'paper',
      helpTooltip: drawerTip,
      helpTestId: 'panel-help-btn',
    })
    expect(panelMounted.host.querySelector('[data-testid="panel-help-btn"]')?.textContent?.trim()).toBe('?')
    panelMounted.unmount()

    const modalMounted = mountPanel(WuxiaModal, {
      open: true,
      title: 'Modal',
      helpTooltip: drawerTip,
      helpTestId: 'modal-help-btn',
    })
    expect(modalMounted.host.querySelector('[data-testid="modal-help-btn"]')?.textContent?.trim()).toBe('?')
    modalMounted.unmount()

    // Item 5 & Proper Noun Guard checks: all 6 Luc Binh project into gold calligraphy; "Song Am" stays guarded.
    const progTokens = tokenizeWuxiaProjectionText(vi.panelHelp.drawers.progression.body).filter(
      (s): s is Extract<typeof s, { type: 'word' }> => s.type === 'word' && s.kind === 'weapon',
    )
    expect(new Set(progTokens.map((t) => t.key))).toEqual(new Set(['quyen', 'kiem', 'dao', 'con', 'amluat', 'amkhi']))
    const songAmTokens = tokenizeWuxiaProjectionText(vi.panelHelp.modals.cam_dai.body).filter(
      (s): s is Extract<typeof s, { type: 'word' }> => s.type === 'word' && s.kind === 'pianxiang',
    )
    expect(songAmTokens).toHaveLength(0)

    // Item 14 & Item 22 checks: Chu Thien orbit emblem + 2-way Van Hanh Equip/Unequip CTA buttons inside HeartMethodPanel.
    const hmSession = new SessionCoordinator()
    hmSession.bootOrRestore(1_000_000)
    // Also acquire + root-learn a 2nd Heart Method so Sub Slot (slotIndex: 0) 2-way Van Hanh is exercised end-to-end.
    hmSession.dispatchKernelCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'acquire_scroll',
      payload: { scrollId: 'thieu_lam_thien_tong_van_thu' },
    })
    const hmSeed = hmSession.getDetachedSlices()
    hmSeed.xinfaV3!.scrollGraphsById.thieu_lam_thien_tong_van_thu = {
      nodeLevels: { tltt_root: 1 },
      netPaidInsight: 0,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }
    hmSession.restoreAndSettle({ version: 3, savedAtMs: 1_000_000, slices: hmSeed }, 1_000_000)
    const hmSlices = hmSession.getDetachedSlices()
    const hmActions: V3KernelAction[] = []
    const hmMounted = mountReactivePanel(HeartMethodPanel, {
      progression: hmSlices.progression,
      playerRealmId: 'innate',
      playerSectId: null,
      v3Contracts: hmSession.exportV3UiContracts(),
      onV3Action: (cmd: V3KernelAction) => {
        hmActions.push(cmd)
        hmSession.dispatchV3Action(cmd)
        hmMounted.state.v3Contracts = hmSession.exportV3UiContracts()
      },
    })
    expect(hmMounted.host.querySelector('[data-testid="tp-permanent-chuthien"]')).not.toBeNull()
    ;(hmMounted.host.querySelector('[data-testid="tp-slot-main"] button') as HTMLButtonElement).click()
    await nextTick()
    const unequipMainBtn = hmMounted.host.querySelector('[data-testid="tp-cta-unequip-main"]') as HTMLButtonElement | null
    expect(unequipMainBtn).not.toBeNull()
    unequipMainBtn!.click()
    await nextTick()
    expect(hmActions.at(-1)).toEqual({ kind: 'xinfa_v3.equip_main_scroll', scrollId: null })
    ;(hmMounted.host.querySelector(`[data-testid="tp-tile-${STARTER_XINFA_SCROLL_ID}"]`) as HTMLElement).click()
    await nextTick()
    const equipMainBtn = hmMounted.host.querySelector('[data-testid="tp-cta-equip-main"]') as HTMLButtonElement | null
    expect(equipMainBtn).not.toBeNull()
    equipMainBtn!.click()
    await nextTick()
    expect(hmActions.at(-1)).toEqual({ kind: 'xinfa_v3.equip_main_scroll', scrollId: STARTER_XINFA_SCROLL_ID })
    ;(hmMounted.host.querySelector('[data-testid="tp-tile-thieu_lam_thien_tong_van_thu"]') as HTMLElement).click()
    await nextTick()
    const equipSub0Btn = hmMounted.host.querySelector('[data-testid="tp-cta-equip-sub-0"]') as HTMLButtonElement | null
    expect(equipSub0Btn).not.toBeNull()
    equipSub0Btn!.click()
    await nextTick()
    expect(hmActions.at(-1)).toEqual({
      kind: 'xinfa_v3.equip_sub_scroll',
      scrollId: 'thieu_lam_thien_tong_van_thu',
      slotIndex: 0,
    })
    // Selecting main slot shows Thao CTA; switching nature filter or Tam Phap tab clears selection cleanly.
    ;(hmMounted.host.querySelector('[data-testid="tp-slot-main"] button') as HTMLButtonElement).click()
    await nextTick()
    expect(hmMounted.host.querySelector('[data-testid="tp-cta-unequip-main"]')).not.toBeNull()
    ;(hmMounted.host.querySelector('[data-testid="tp-nature-filter-yin"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hmMounted.host.querySelector('[data-testid="tp-cta-unequip-main"]')).toBeNull()

    ;(hmMounted.host.querySelector('[data-testid="tp-slot-main"] button') as HTMLButtonElement).click()
    await nextTick()
    expect(hmMounted.host.querySelector('[data-testid="tp-cta-unequip-main"]')).not.toBeNull()
    ;(hmMounted.host.querySelector('[data-testid="tp-tab-tam-phap"]') as HTMLButtonElement).click()
    await nextTick()
    ;(hmMounted.host.querySelector('[data-testid="tp-tab-van-hanh"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hmMounted.host.querySelector('[data-testid="tp-cta-unequip-main"]')).toBeNull()
    hmMounted.unmount()
  })

  it('renders SixArtsDetailSection cleanly, borderless "Can:" resource tooltips/rows in Tam Phap, and "Huy Linh Ngo" on dual-currency cancel', async () => {
    const session = new SessionCoordinator()
    session.bootOrRestore(1_000_000)
    const sixMounted = mountReactivePanel(SixArtsDetailSection, {
      v3Contracts: session.exportV3UiContracts(),
    })
    expect(sixMounted.host.querySelector('[data-testid="char-six-arts-section"]')).not.toBeNull()
    expect(sixMounted.host.querySelectorAll('.six-art-row')).toHaveLength(6)
    const congTuongText = sixMounted.host.querySelector('[data-testid="char-six-art-val-cong_tuong"]')?.textContent ?? ''
    expect(congTuongText).toContain('Bậc 1/10 · Nhập Môn')
    expect(congTuongText).not.toContain('/ 200')
    expect(congTuongText).not.toContain('Cấp')
    expect(congTuongText).not.toContain('KN')
    sixMounted.unmount()

    const tipHost = mountPanel(Tooltip, {})
    document.body.appendChild(tipHost.host)
    const laHanManual = ALL_XINFA_SCROLLS.find((s) => s.scrollId === 'bk_tl_la_han_quyen')!
    const skillNode = laHanManual.nodes.find((n) => n.nodeId === 'bktllhq_skill')!

    const inspMounted = mountReactivePanel(TamPhapNodeInspector, {
      scroll: laHanManual,
      selectedNode: skillNode,
      currentLevel: 0,
      rootLevel: 1,
      nodeStatus: 'available' as const,
      activeJob: null as { scrollId: string; nodeId: string; startedAtMs: number; endsAtMs: number; paidInsight: number; paidCombatExp?: number } | null,
      wuXing: 10,
      wuXingDiscountRate: 0,
      insightCurrent: 9999,
      combatExpCurrent: 0,
      startBlockedReason: null as string | null,
      nowMs: 1_000_000,
    })

    // Borderless inline "Can:" line shows met/lack colors without have/need slash, outer card frame, or header box.
    const needLine = inspMounted.host.querySelector('[data-testid="tp-study-need-line"]')
    expect(needLine?.textContent).toContain('Cần:')
    expect(needLine?.textContent).not.toContain('/')
    expect(needLine?.closest('.learning-timer-card')).toBeNull()
    expect(inspMounted.host.querySelector('[data-testid="tp-study-resource-row"]')?.classList.contains('is-met')).toBe(true)
    expect(inspMounted.host.querySelector('[data-testid="tp-study-combatexp-row"]')?.classList.contains('is-lack')).toBe(true)

    // Hovering start wrapper uses borderless inline "Can:" Tooltip without "Nguyen Lieu Co / Can" box.
    const startWrap = inspMounted.host.querySelector('.start-btn-wrap') as HTMLElement
    startWrap.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    await nextTick()
    const tipRes = document.body.querySelector('[data-testid="wx-tooltip-resources"]')
    expect(tipRes?.textContent).toContain('Cần:')
    expect(tipRes?.textContent).not.toContain('Nguyên Liệu Có / Cần')
    expect(tipRes?.textContent).not.toContain('/')
    expect(tipRes?.querySelector('.wx-tooltip__res-title')).toBeNull()
    expect(tipRes?.querySelector('.wx-tooltip__res-row')).toBeNull()
    startWrap.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    await nextTick()

    // English "Need:" prefix also triggers borderless inline mode in Tooltip.vue cleanly.
    useTooltip().showTooltip(startWrap, {
      title: 'English Cost Check',
      resourcesTitle: 'Need:',
      resources: [{ label: 'Insight', have: 50, need: 300 }],
    })
    await nextTick()
    const enTipRes = document.body.querySelector('[data-testid="wx-tooltip-resources"]')
    expect(enTipRes?.textContent).toContain('Need:')
    expect(enTipRes?.textContent).toContain('300 Insight')
    expect(enTipRes?.textContent).not.toContain('/')
    expect(enTipRes?.querySelector('.wx-tooltip__res-title')).toBeNull()
    expect(enTipRes?.querySelector('.wx-tooltip__res-chip.is-lack')).not.toBeNull()
    useTooltip().hideTooltip()
    await nextTick()

    // Dual-currency active job still displays clean "Huy Linh Ngo" without refund breakdown text.
    inspMounted.state.nodeStatus = 'learning' as never
    inspMounted.state.activeJob = {
      scrollId: 'bk_tl_la_han_quyen',
      nodeId: 'bktllhq_skill',
      startedAtMs: 1_000_000,
      endsAtMs: 1_060_000,
      paidInsight: 150,
      paidCombatExp: 45,
    }
    await nextTick()
    const cancelBtn = inspMounted.host.querySelector('[data-testid="btn-cancel-node-learning"]') as HTMLButtonElement
    expect(cancelBtn.textContent?.trim()).toBe('Hủy Lĩnh Ngộ')
    expect(cancelBtn.textContent).not.toContain('Hoàn 100%')

    useTooltip().hideTooltip()
    inspMounted.unmount()
    tipHost.unmount()
    tipHost.host.remove()
  })
})
