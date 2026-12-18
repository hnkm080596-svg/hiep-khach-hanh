<script setup lang="ts">
// Left column (28%) of 1:1 Hiep Tich panel: Hiep Tich Identity + Unified Thien Phu (Origin + Active Heart Method Talents).
import { computed, onBeforeUnmount, onDeactivated } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import { useTooltip } from '@/composables/useTooltip'
import type { ProgressionSlice, TalentDef } from '@/core/contracts/progression'
import type { FiveBaseStats } from '@/core/contracts/stats'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { RealmId } from '@/core/foundation/realm'
import { createDefaultMartialSectRegistry } from '@/core/sect/defaultSectRegistry'
import { buildCombinedSharedPassivesMap } from '@/core/xinfa/V3SkillAndPassiveRegistry'
import { DEFAULT_ORIGIN_ID, getOriginById } from '@/data/character/originsCatalog'
import { formatStatNumber, formatStatSourceBreakdown, resolveCoreBreakdown } from './characterProgressionHelpers'

const props = defineProps<{
  playerName?: string
  playerRealmId: RealmId
  playerSectId: string | null
  equippedTitleId?: string | null
  baseStats: FiveBaseStats
  progression: ProgressionSlice
  talentDefs?: readonly TalentDef[]
  v3Contracts?: V3OwnerUiContractsBundle | null
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()

const combinedPassivesMap = buildCombinedSharedPassivesMap(createDefaultMartialSectRegistry())

const assembled = computed(() => props.v3Contracts?.unitStats.assembled ?? null)
const resolvedRealmId = computed<RealmId>(() => assembled.value?.realmId ?? props.playerRealmId)

const displayName = computed(() => {
  const clean = (props.playerName ?? '').trim()
  return clean.length > 0 ? clean : t('v3.char.defaultHeroName')
})

const sectLabel = computed(() => {
  if (!props.playerSectId) return t('v3.char.noSect')
  const key = `sects.${props.playerSectId}.name`
  return te(key) ? t(key) : props.playerSectId
})

const titleLabel = computed(() => {
  if (!props.equippedTitleId) return t('v3.char.noTitle')
  const key = `titles.${props.equippedTitleId}.name`
  return te(key) ? t(key) : props.equippedTitleId
})

const wuXingBreakdown = computed(() =>
  resolveCoreBreakdown('wuXing', assembled.value, props.baseStats, resolvedRealmId.value),
)
const fuYuanBreakdown = computed(() =>
  resolveCoreBreakdown('fuYuan', assembled.value, props.baseStats, resolvedRealmId.value),
)

interface UnifiedTalentRow {
  readonly id: string
  readonly sourceKind: 'origin' | 'xinfa'
  readonly badgeText: string
  readonly title: string
  readonly desc: string
  readonly tooltipExtra?: string
}

const resolvedOriginDef = computed(() => {
  const summary = props.v3Contracts?.unitStats.layer0Summary as { readonly originId?: string } | null | undefined
  return getOriginById(summary?.originId ?? DEFAULT_ORIGIN_ID)
})

const unifiedTalents = computed<readonly UnifiedTalentRow[]>(() => {
  const origin = resolvedOriginDef.value
  const originBadge = te('v3.char.talentOriginBadge') ? t('v3.char.talentOriginBadge') : '[Xuất Thân]'
  const xinfaBadge = te('v3.char.talentXinfaBadge') ? t('v3.char.talentXinfaBadge') : '[Tâm Pháp]'
  const rows: UnifiedTalentRow[] = [
    {
      id: `origin_${origin.id}`,
      sourceKind: 'origin',
      badgeText: originBadge,
      title: te(origin.passiveNameKey) ? t(origin.passiveNameKey) : origin.id,
      desc: te(origin.passiveDescKey) ? t(origin.passiveDescKey) : '',
      tooltipExtra: te(origin.nameKey) ? t(origin.nameKey) : origin.id,
    },
  ]

  const xf = props.v3Contracts?.xinfaAndSkillBar as { readonly autoActivePassiveIds?: unknown } | null | undefined
  const activeIds = Array.isArray(xf?.autoActivePassiveIds)
    ? xf.autoActivePassiveIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : []
  for (const passiveId of activeIds) {
    const def = combinedPassivesMap.get(passiveId)
    const name = def && te(def.nameKey) ? t(def.nameKey) : passiveId
    const desc = def?.descKey && te(def.descKey) ? t(def.descKey) : ''
    const mainOnlyNote = def?.mainOnly
      ? te('v3.xinfa.ui.mainRole')
        ? t('v3.xinfa.ui.mainRole')
        : 'CHỦ'
      : undefined
    rows.push({
      id: passiveId,
      sourceKind: 'xinfa',
      badgeText: xinfaBadge,
      title: name,
      desc,
      tooltipExtra: mainOnlyNote,
    })
  }
  return rows
})

function showAptitudeTooltip(event: MouseEvent | FocusEvent, kind: 'wuXing' | 'fuYuan'): void {
  const bd = kind === 'wuXing' ? wuXingBreakdown.value : fuYuanBreakdown.value
  const desc =
    kind === 'wuXing'
      ? t('v3.char.wuXingTooltip', {
          val: formatStatNumber(bd.finalTotal),
          insightPct: Math.round(bd.finalTotal * 0.5),
          discountPct: Math.min(20, Number((bd.finalTotal * 0.1).toFixed(1))),
        })
      : t('v3.char.fuYuanTooltip', {
          val: formatStatNumber(bd.finalTotal),
          luckPct: Number((bd.finalTotal * 0.5).toFixed(1)),
        })
  const breakdownLine = formatStatSourceBreakdown(bd, (k, p) => t(k, p))
  showTooltip(event.currentTarget as HTMLElement, {
    title: t(`v3.stats.${kind}`),
    badge: formatStatNumber(bd.finalTotal),
    description: `${desc}\n${breakdownLine}`,
  })
}

function showUnifiedTalentTooltip(event: MouseEvent | FocusEvent, row: UnifiedTalentRow): void {
  const badge = row.tooltipExtra ? `${row.badgeText} · ${row.tooltipExtra}` : row.badgeText
  showTooltip(event.currentTarget as HTMLElement, {
    title: row.title,
    badge,
    description: row.desc,
  })
}

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <section class="char-id-col">
    <WuxiaCard :title="t('v3.char.heroLedgerTitle')" class="char-id-card" data-testid="character-identity-card">
      <div class="char-id-card__body">
        <h2 class="char-id-card__name" data-testid="character-name">{{ displayName }}</h2>
        <span class="char-id-card__title-pill">{{ titleLabel }}</span>
        <p class="char-id-card__line" data-testid="character-realm-line">
          <span>{{ t(`realms.${resolvedRealmId}`) }}</span>
          <span> / </span>
          <span>{{ sectLabel }}</span>
        </p>

        <div class="char-id-card__aptitudes" data-testid="v3-wuxing-fuyuan">
          <button
            type="button"
            class="char-apt-chip"
            @mouseenter="showAptitudeTooltip($event, 'wuXing')"
            @mouseleave="hideTooltip"
            @focus="showAptitudeTooltip($event, 'wuXing')"
            @blur="hideTooltip"
          >
            <span>{{ t('v3.stats.wuXing') }}</span>
            <strong>{{ formatStatNumber(wuXingBreakdown.finalTotal) }}</strong>
          </button>
          <button
            type="button"
            class="char-apt-chip"
            @mouseenter="showAptitudeTooltip($event, 'fuYuan')"
            @mouseleave="hideTooltip"
            @focus="showAptitudeTooltip($event, 'fuYuan')"
            @blur="hideTooltip"
          >
            <span>{{ t('v3.stats.fuYuan') }}</span>
            <strong>{{ formatStatNumber(fuYuanBreakdown.finalTotal) }}</strong>
          </button>
        </div>
      </div>
    </WuxiaCard>

    <WuxiaCard :title="t('v3.char.talentsTitle')" class="char-talent-card" data-testid="character-unified-talents">
      <ul v-if="unifiedTalents.length > 0" class="char-talent-list">
        <li
          v-for="row in unifiedTalents"
          :key="row.id"
          class="char-talent-item"
          :class="`char-talent-item--${row.sourceKind}`"
          :data-testid="row.sourceKind === 'origin' ? 'char-talent-origin' : `char-talent-xinfa-${row.id}`"
          tabindex="0"
          @mouseenter="showUnifiedTalentTooltip($event, row)"
          @mouseleave="hideTooltip"
          @focus="showUnifiedTalentTooltip($event, row)"
          @blur="hideTooltip"
        >
          <div class="char-talent-head">
            <span class="char-talent-tag" :class="`char-talent-tag--${row.sourceKind}`">{{ row.badgeText }}</span>
            <strong>{{ row.title }}</strong>
          </div>
          <span v-if="row.desc" class="char-talent-desc">{{ row.desc }}</span>
        </li>
      </ul>
      <p v-else class="char-talent-empty">{{ t('v3.char.noTalentYet') }}</p>
    </WuxiaCard>
  </section>
</template>

<style scoped>
.char-id-col {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 14px;
  min-height: 0;
  text-align: center;
}

.char-id-card {
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.char-id-card__body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.char-id-card__name {
  margin: 0;
  font-size: 21px;
  line-height: 1.15;
  font-weight: 700;
  color: #f6e7c4;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.75);
}

.char-id-card__title-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 10px;
  border-radius: 3px;
  border: 1px dashed rgba(214, 173, 96, 0.55);
  background: rgba(34, 24, 14, 0.72);
  font-size: 11px;
  font-weight: 600;
  color: #e6cfa0;
}

.char-id-card__line {
  margin: 2px 0 0;
  font-size: 13px;
  color: #dfbc71;
}

.char-id-card__aptitudes {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin-top: 4px;
}

.char-apt-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(178, 138, 67, 0.48);
  background: rgba(20, 26, 20, 0.85);
  color: #e9d6ad;
  font-size: 11px;
  cursor: pointer;
}

.char-apt-chip strong {
  color: #f3ce78;
}

.char-talent-card {
  display: flex;
  flex-direction: column;
  min-height: 0;
  text-align: left;
}

.char-talent-list {
  flex: 1 1 auto;
  min-height: 0;
  margin: 0;
  padding: 0 2px;
  list-style: none;
  overflow-y: auto;
  scrollbar-width: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.char-talent-list::-webkit-scrollbar {
  display: none;
}

.char-talent-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 6px 8px;
  border-radius: 4px;
  border: 1px solid rgba(178, 138, 67, 0.34);
  background: rgba(18, 25, 19, 0.78);
  cursor: default;
}

.char-talent-item--origin {
  border-color: rgba(214, 173, 96, 0.56);
  background: rgba(34, 27, 15, 0.82);
}

.char-talent-item--xinfa {
  border-color: rgba(105, 196, 144, 0.42);
  background: rgba(16, 28, 22, 0.78);
}

.char-talent-head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.char-talent-tag {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 3px;
  line-height: 1.2;
}

.char-talent-tag--origin {
  background: rgba(156, 91, 22, 0.55);
  border: 1px solid rgba(245, 205, 109, 0.65);
  color: #ffe8a8;
}

.char-talent-tag--xinfa {
  background: rgba(24, 66, 46, 0.62);
  border: 1px solid rgba(105, 196, 144, 0.6);
  color: #9af0c0;
}

.char-talent-head strong {
  font-size: 12.5px;
  color: #f2d58f;
}

.char-talent-desc {
  font-size: 11px;
  color: #cbbba0;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.char-talent-empty {
  margin: auto 0;
  text-align: center;
  font-size: 12px;
  font-style: italic;
  color: #9e8d6d;
}
</style>
