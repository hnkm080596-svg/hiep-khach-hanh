<script setup lang="ts">
// Lower-center progression card (Item 6 & 17): Connected golden meridian track
// ("Canh Gioi Chieu Thuc") with prominent active-tier crest, 5 clickable So-Thu-Than-Quy-Vo nodes,
// crisp cast progress bar + Upgrade CTA, and 1 concise milestone preview line.
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import { useTooltip } from '@/composables/useTooltip'
import {
  buildTierMilestonesForSkill,
  type VoHocJingjieTierVm,
  type VoHocSkillItemVm,
} from './voHocViewModel'
import {
  buildSkillCastBarTooltip,
  buildSkillMasteryTierTooltip,
  formatV34TierBonusSummary,
  resolveMartialMasteryTierName,
} from './xinfaSynergyTooltip'

const props = defineProps<{
  skill: VoHocSkillItemVm | null
  jingjieTiers: readonly VoHocJingjieTierVm[]
}>()

const emit = defineEmits<{
  (e: 'upgradeBasicSkill', skillId: string): void
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()
const previewTierLevel = ref<1 | 2 | 3 | 4 | 5 | null>(null)

watch(
  () => [props.skill?.skillId, props.skill?.skillNodeLevel],
  () => {
    previewTierLevel.value = null
  },
)

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function trOr(key: string, fallback: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : fallback
}

const currentLevel = computed<0 | 1 | 2 | 3 | 4 | 5>(() => {
  if (!props.skill) return 0
  return Math.min(5, Math.max(0, Math.trunc(props.skill.skillNodeLevel ?? 1))) as 0 | 1 | 2 | 3 | 4 | 5
})

const displayedTier = computed<0 | 1 | 2 | 3 | 4 | 5>(() =>
  previewTierLevel.value ?? currentLevel.value,
)

const displayedTierTitle = computed(() => {
  const lv = displayedTier.value
  if (lv === 0) return trOr('v3.voHoc.masteryTierZero', 'Ch\u01b0a Luy\u1ec7n Chi\u00eau')
  return resolveMartialMasteryTierName(lv, tr)
})

const meridianFillPct = computed(() => {
  const lv = Math.max(1, currentLevel.value)
  return ((lv - 1) / 4) * 100
})

const castPct = computed(() => {
  if (!props.skill) return 0
  return props.skill.castProgressPct ?? props.skill.basicCastProgressPct
})

const isMaxTier = computed(() => Boolean(props.skill && props.skill.skillNodeLevel >= 5))

const canUpgradeBasic = computed(() =>
  Boolean(props.skill && props.skill.isBasicCastSkill && props.skill.canUpgradeBasicSkill),
)

const isBiKipReady = computed(() =>
  Boolean(props.skill && !props.skill.isBasicCastSkill && !isMaxTier.value && props.skill.castsMetForNextLevel),
)

function buildTierSummaryText(targetLevel: 1 | 2 | 3 | 4 | 5, skill: VoHocSkillItemVm): string {
  if (targetLevel === 1) {
    return trOr('v3.voHoc.tier1PreviewLine', 'B\u1eadc 1 (S\u01a1): Kh\u1edfi v\u1eadn chi\u00eau th\u1ee9c c\u0103n b\u1ea3n')
  }
  const tierEmblem = trOr(`v3.voHoc.masteryTierEmblems.lv${targetLevel}`, resolveMartialMasteryTierName(targetLevel, tr))
  const list = skill.tierMilestones ?? buildTierMilestonesForSkill(skill.skillId, skill.skillNodeLevel)
  const milestone = list.find((m) => m.level === targetLevel)
  const bonusSummary = milestone ? formatV34TierBonusSummary(milestone.bonus, tr).join(' \u00b7 ') : ''
  if (!bonusSummary) {
    return trOr('v3.voHoc.nextTierFallback', `B\u1eadc ${targetLevel} (${tierEmblem}): T\u0103ng uy l\u1ef1c chi\u00eau th\u1ee9c`, {
      level: targetLevel,
      tier: tierEmblem,
    })
  }
  return trOr('v3.voHoc.nextTierLine', `B\u1eadc ${targetLevel} (${tierEmblem}): ${bonusSummary}`, {
    level: targetLevel,
    tier: tierEmblem,
    bonus: bonusSummary,
  })
}

const nextTierSummaryLine = computed(() => {
  if (!props.skill) return ''
  if (previewTierLevel.value !== null) {
    return buildTierSummaryText(previewTierLevel.value, props.skill)
  }
  if (props.skill.skillNodeLevel >= 5) {
    return trOr('v3.voHoc.masteryMaxedNote', '\u0110\u00e3 \u0111\u1ea1t c\u1ef1c c\u1ea3nh V\u00f4 Chi\u00eau Th\u1eafng H\u1eefu Chi\u00eau.')
  }
  const nextLv = Math.min(5, Math.max(2, props.skill.skillNodeLevel + 1)) as 2 | 3 | 4 | 5
  return buildTierSummaryText(nextLv, props.skill)
})

function emblemUrl(level: 0 | 1 | 2 | 3 | 4 | 5): string {
  return `/assets/ui/wuxia-ui/icons/mastery-tiers/vohoc-tier-${level}.png`
}

function togglePreviewTier(level: 1 | 2 | 3 | 4 | 5): void {
  previewTierLevel.value = previewTierLevel.value === level ? null : level
}

function onHoverMasteryTier(event: MouseEvent | FocusEvent, tier: VoHocJingjieTierVm): void {
  if (!props.skill) return
  showTooltip(
    event.currentTarget as HTMLElement | null,
    buildSkillMasteryTierTooltip({
      skill: props.skill,
      tierLevel: tier.level,
      castThreshold: tier.castThreshold,
      tr,
    }),
  )
}

function onHoverCastBar(event: MouseEvent | FocusEvent): void {
  if (!props.skill) return
  showTooltip(event.currentTarget as HTMLElement | null, buildSkillCastBarTooltip(props.skill, tr))
}

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <WuxiaCard as="section" class="vh-prog-card" data-testid="vohoc-progression-card">
    <template v-if="skill">
      <div class="vh-meridian-hero">
        <div
          class="vh-active-crest"
          :class="{ 'is-previewing': previewTierLevel !== null }"
          data-testid="vohoc-active-tier-crest"
        >
          <img :src="emblemUrl(displayedTier)" :alt="displayedTierTitle" />
        </div>

        <div class="vh-meridian-right">
          <div class="vh-meridian-head">
            <span class="vh-meridian-caption">{{ trOr('v3.voHoc.skillTierPreviewTitle', 'C\u1ea3nh Gi\u1edbi Chi\u00eau Th\u1ee9c') }}</span>
            <strong class="vh-meridian-stage-name" data-testid="vohoc-active-tier-name">{{ displayedTierTitle }}</strong>
          </div>

          <div class="vh-meridian-track-wrap" data-testid="vohoc-tier-emblems">
            <div class="vh-meridian-rail" aria-hidden="true">
              <div class="vh-meridian-rail-fill" :style="{ width: `${meridianFillPct}%` }" />
            </div>

            <button
              v-for="tier in jingjieTiers"
              :key="tier.level"
              type="button"
              class="vh-emblem-btn"
              :class="{
                met: tier.met,
                'is-current': skill.skillNodeLevel === tier.level,
                'is-next': !tier.met && tier.level === skill.skillNodeLevel + 1,
                'is-previewed': previewTierLevel === tier.level,
              }"
              :data-testid="`vohoc-jingjie-tier-${tier.level}`"
              :aria-label="resolveMartialMasteryTierName(tier.level, tr)"
              :aria-pressed="previewTierLevel === tier.level"
              @click="togglePreviewTier(tier.level)"
              @mouseenter="onHoverMasteryTier($event, tier)"
              @focus="onHoverMasteryTier($event, tier)"
              @mouseleave="hideTooltip"
              @blur="hideTooltip"
            >
              <img :src="emblemUrl(tier.level)" :alt="resolveMartialMasteryTierName(tier.level, tr)" />
            </button>
          </div>
        </div>
      </div>

      <div class="vh-cast-row">
        <div
          class="vh-cast-track"
          role="progressbar"
          :aria-valuenow="castPct"
          aria-valuemin="0"
          aria-valuemax="100"
          tabindex="0"
          data-testid="vohoc-cast-progress-bar"
          @mouseenter="onHoverCastBar"
          @focus="onHoverCastBar"
          @mouseleave="hideTooltip"
          @blur="hideTooltip"
        >
          <div
            class="vh-cast-fill"
            :class="{
              'is-ready': canUpgradeBasic || isBiKipReady,
              'is-maxed': isMaxTier,
            }"
            :style="{ width: `${castPct}%` }"
          />
        </div>

        <WuxiaActionButton
          v-if="canUpgradeBasic"
          class="vh-upgrade-cta"
          :gold="true"
          :filter-art="true"
          data-testid="vohoc-upgrade-basic-btn"
          @click="emit('upgradeBasicSkill', skill.skillId)"
        >
          {{ trOr('v3.voHoc.upgradeBasicBtn', 'N\u00e2ng B\u1eadc') }}
        </WuxiaActionButton>

        <span
          v-else-if="isMaxTier"
          class="vh-status-pill is-maxed"
          data-testid="vohoc-cast-maxed-tag"
        >
          {{ trOr('v3.voHoc.tierMaxBadge', '\u0110\u1ec9nh Phong') }}
        </span>

        <span
          v-else-if="!skill.isBasicCastSkill && isBiKipReady"
          class="vh-status-pill is-ready"
          data-testid="vohoc-bikip-ready-tag"
        >
          {{ trOr('v3.voHoc.biKipReadyTamPhap', '\u0110\u1ee7 \u0111i\u1ec1u ki\u1ec7n \u00b7 T\u00e2m Ph\u00e1p') }}
        </span>

        <span
          v-else-if="!skill.isBasicCastSkill"
          class="vh-status-pill is-locked"
          data-testid="vohoc-bikip-locked-tag"
        >
          {{ trOr('v3.voHoc.biKipNeedCasts', 'Ch\u01b0a \u0111\u1ee7 l\u01b0\u1ee3t xu\u1ea5t chi\u00eau') }}
        </span>
      </div>

      <p
        class="vh-next-tier-line"
        :class="{ 'is-maxed': isMaxTier && previewTierLevel === null, 'is-previewing': previewTierLevel !== null }"
        :title="nextTierSummaryLine"
        data-testid="vohoc-next-tier-summary"
      >
        {{ nextTierSummaryLine }}
      </p>
    </template>

    <div v-else class="vh-prog-empty" data-testid="vohoc-progression-empty">
      {{ trOr('v3.voHoc.progressionEmptyHint', 'Ch\u1ecdn m\u1ed9t chi\u00eau th\u1ee9c \u0111\u1ec3 xem ti\u1ebfn \u0111\u1ed9 luy\u1ec7n chi\u00eau.') }}
    </div>
  </WuxiaCard>
</template>

<style scoped>
.vh-prog-card.wx-card {
  width: 100%;
  flex: 1 1 auto;
  min-height: 0;
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 7px;
}

.vh-meridian-hero {
  flex: 0 0 auto;
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
}

.vh-active-crest {
  width: 52px;
  height: 52px;
  display: grid;
  place-items: center;
  background: transparent;
  filter: drop-shadow(0 2px 7px rgba(242, 198, 92, 0.45));
  transition: transform 160ms ease, filter 160ms ease;
}

.vh-active-crest.is-previewing {
  transform: scale(1.04);
  filter: drop-shadow(0 0 9px rgba(140, 240, 184, 0.72));
}

.vh-active-crest img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.vh-meridian-right {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.vh-meridian-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}

.vh-meridian-caption {
  font-size: 10px;
  font-weight: 600;
  color: #b7a47b;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.vh-meridian-stage-name {
  font-size: 11px;
  font-weight: 700;
  color: #f6dc9b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.vh-meridian-track-wrap {
  position: relative;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  align-items: center;
  justify-items: center;
  min-height: 32px;
}

.vh-meridian-rail {
  position: absolute;
  left: 10%;
  right: 10%;
  top: 50%;
  height: 2px;
  transform: translateY(-50%);
  border-radius: 999px;
  background: rgba(176, 138, 68, 0.28);
  overflow: hidden;
  pointer-events: none;
  z-index: 0;
}

.vh-meridian-rail-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #bf8526 0%, #f5cf70 65%, #fff0b8 100%);
  box-shadow: 0 0 6px rgba(245, 207, 112, 0.72);
  transition: width 220ms ease;
}

.vh-emblem-btn {
  position: relative;
  z-index: 1;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  display: grid;
  place-items: center;
  cursor: pointer;
  opacity: 0.45;
  filter: grayscale(0.68);
  transition: transform 140ms ease, filter 160ms ease, opacity 160ms ease;
}

.vh-emblem-btn img { width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
.vh-emblem-btn.is-next { opacity: 0.78; filter: grayscale(0.24); }
.vh-emblem-btn.met { opacity: 1; filter: drop-shadow(0 0 4px rgba(242, 198, 92, 0.56)); }
.vh-emblem-btn.is-current { opacity: 1; transform: scale(1.12); filter: drop-shadow(0 0 7px rgba(255, 224, 128, 0.92)); }
.vh-emblem-btn.is-previewed { opacity: 1; transform: scale(1.14); filter: drop-shadow(0 0 7px rgba(140, 240, 184, 0.95)); }
.vh-emblem-btn:hover, .vh-emblem-btn:focus-visible { outline: none; opacity: 1; transform: translateY(-1px) scale(1.15); filter: drop-shadow(0 0 6px rgba(255, 227, 159, 0.9)); }

.vh-cast-row { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; min-height: 24px; }
.vh-cast-track { flex: 1 1 auto; min-width: 0; height: 7px; border-radius: 999px; border: 1px solid rgba(182, 144, 74, 0.48); background: rgba(10, 13, 12, 0.94); overflow: hidden; cursor: help; }
.vh-cast-track:focus-visible { outline: 2px solid #f0c45a; outline-offset: 2px; }
.vh-cast-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #9a6d22 0%, #e5b756 68%, #fae29c 100%); box-shadow: 0 0 6px rgba(245, 205, 113, 0.45); transition: width 200ms ease; }
.vh-cast-fill.is-ready { background: linear-gradient(90deg, #2d8a64 0%, #6ee7b7 58%, #fde047 100%); box-shadow: 0 0 8px rgba(110, 231, 183, 0.55); }
.vh-cast-fill.is-maxed { background: linear-gradient(90deg, #3f9f74 0%, #a7f3d0 50%, #fde68a 100%); }

.vh-upgrade-cta.wx-action-btn.filter-art { flex: 0 0 auto; min-height: 24px; padding: 2px 10px; font-size: 11px; }
.vh-status-pill { flex: 0 0 auto; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; white-space: nowrap; border: 1px solid; }
.vh-status-pill.is-maxed { border-color: rgba(114, 214, 158, 0.72); background: rgba(24, 66, 46, 0.65); color: #a7f3d0; }
.vh-status-pill.is-ready { border-color: rgba(232, 195, 90, 0.72); background: rgba(68, 49, 18, 0.76); color: #ffe39c; }
.vh-status-pill.is-locked { border-color: rgba(154, 134, 96, 0.34); background: rgba(22, 24, 22, 0.85); color: #9f947c; }

.vh-next-tier-line { flex: 0 0 auto; margin: 0; font-size: 10.2px; line-height: 1.25; color: #d9c89f; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vh-next-tier-line.is-maxed { color: #96eab9; font-weight: 600; }
.vh-next-tier-line.is-previewing { color: #bdf8d6; }
.vh-prog-empty { margin: auto; padding: 12px; text-align: center; font-size: 12px; color: #a99b7b; }
</style>
