<script setup lang="ts">
// Dismissible post-defeat telemetry breakdown projecting normalized [0..100] cause scores.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type {
  DefeatCauseCategory,
  DefeatRecommendationDrawer,
  DefeatTelemetryReport,
} from '@/core/world-combat/CombatDefeatTelemetry'
import { resolveZoneTitleKey } from './worldZoneTitles'

interface Props {
  report: DefeatTelemetryReport
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'openDrawer', drawerId: DefeatRecommendationDrawer): void
  (e: 'dismiss'): void
}>()

const { t, te } = useI18n()

const CAUSE_ORDER: readonly DefeatCauseCategory[] = [
  'telegraph_avoidance',
  'qi_management',
  'defensive_gear',
  'crowd_control',
]

const DRAWER_LABEL_KEY: Readonly<Record<DefeatRecommendationDrawer, string>> = {
  equipment: 'hud.m2.equipment',
  heart_methods: 'hud.m2.heartMethods',
  progression: 'hud.m2.progression',
}

const zoneLabel = computed(() => {
  const key = resolveZoneTitleKey(props.report.zoneId)
  return key && te(key) ? t(key) : props.report.zoneId
})

const topSkills = computed(() => props.report.skillBreakdown.slice(0, 3))

function formatCauseScore(cat: DefeatCauseCategory): number {
  const raw = props.report.scores[cat]
  return Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : 0
}

function resolveSkillSourceLabel(rawId: string, tier?: string): string {
  const isSpecialTier = tier === 'elite' || tier === 'boss'
  const candidateKeys = isSpecialTier
    ? [`enemies.${rawId}.eliteName`, `enemies.${rawId}.name`, `skills.${rawId}.name`]
    : [`enemies.${rawId}.name`, `skills.${rawId}.name`]
  for (const key of candidateKeys) {
    if (te(key)) return t(key)
  }
  if (rawId === 'other' && te('ux.defeatReport.otherSource')) {
    return t('ux.defeatReport.otherSource')
  }
  return te('ux.defeatReport.unknownSkill') ? t('ux.defeatReport.unknownSkill') : rawId
}

function formatSkillSource(sourceSkillId: string): string {
  const [rawId = '', tier] = sourceSkillId.split(':')
  const label = resolveSkillSourceLabel(rawId, tier)
  if (tier === 'boss' || tier === 'elite' || tier === 'normal') {
    const tierKey = `ux.defeatReport.tiers.${tier}`
    const tierText = te(tierKey) ? t(tierKey) : tier
    return `${label} (${tierText})`
  }
  return label
}
</script>

<template>
  <section class="defeat-card" data-testid="combat-defeat-telemetry-card">
    <header class="defeat-head">
      <div>
        <h3>{{ t('ux.defeatReport.title') }}</h3>
        <p class="defeat-sub">
          {{ t('ux.defeatReport.subtitle', { zone: zoneLabel, dmg: report.totalDamageTaken }) }}
        </p>
      </div>
      <button
        type="button"
        class="dismiss-btn"
        data-testid="btn-dismiss-defeat-report"
        @click="emit('dismiss')"
      >
        {{ t('ux.defeatReport.dismissBtn') }}
      </button>
    </header>

    <div class="score-list">
      <div
        v-for="cat in CAUSE_ORDER"
        :key="cat"
        class="score-row"
        :data-testid="`defeat-score-${cat}`"
      >
        <div class="score-top">
          <span>{{ t(`ux.defeatReport.causes.${cat}`) }}</span>
          <strong>{{ formatCauseScore(cat) }}/100</strong>
        </div>
        <div class="score-track">
          <div class="score-fill" :style="{ width: `${formatCauseScore(cat)}%` }"></div>
        </div>
      </div>
    </div>

    <div v-if="topSkills.length > 0" class="skills-box">
      <span class="skills-head">{{ t('ux.defeatReport.skillHeading') }}</span>
      <div v-for="sk in topSkills" :key="sk.sourceSkillId" class="skill-line">
        <span>{{ formatSkillSource(sk.sourceSkillId) }}</span>
        <span>{{ sk.totalDamage }} ({{ sk.hitCount }})</span>
      </div>
    </div>

    <footer class="defeat-actions">
      <button
        type="button"
        class="jump-btn primary"
        :data-testid="`btn-defeat-open-${report.recommendedDrawer}`"
        @click="emit('openDrawer', report.recommendedDrawer)"
      >
        {{ t('ux.defeatReport.openDrawerBtn', { drawer: t(DRAWER_LABEL_KEY[report.recommendedDrawer]) }) }}
      </button>
      <button
        v-if="report.secondaryDrawer && report.secondaryDrawer !== report.recommendedDrawer"
        type="button"
        class="jump-btn"
        :data-testid="`btn-defeat-open-secondary-${report.secondaryDrawer}`"
        @click="emit('openDrawer', report.secondaryDrawer)"
      >
        {{ t('ux.defeatReport.secondaryDrawerBtn', { drawer: t(DRAWER_LABEL_KEY[report.secondaryDrawer]) }) }}
      </button>
    </footer>
  </section>
</template>

<style scoped>
.defeat-card {
  position: absolute;
  left: 50%;
  top: 47%;
  transform: translate(-50%, -50%);
  width: min(440px, 90vw);
  z-index: 18;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid #8a4e40;
  background: rgba(20, 18, 17, 0.95);
  color: #efe5cf;
  display: flex;
  flex-direction: column;
  gap: 9px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65);
}
.defeat-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}
.defeat-head h3 {
  margin: 0;
  font-size: 14px;
  color: #f4a896;
}
.defeat-sub {
  margin: 2px 0 0;
  font-size: 11px;
  color: #c5b6a9;
}
.score-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.score-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 11px;
}
.score-top,
.skill-line,
.defeat-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}
.score-track {
  height: 5px;
  border-radius: 999px;
  background: #2b211f;
  overflow: hidden;
}
.score-fill {
  height: 100%;
  background: linear-gradient(90deg, #b86a3a, #e6c678);
}
.skills-box {
  padding: 6px 8px;
  border-radius: 5px;
  border: 1px solid #3f312d;
  background: #171211;
  font-size: 10.5px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.skills-head {
  color: #d6b262;
  font-weight: 600;
}
.defeat-actions {
  justify-content: flex-start;
  flex-wrap: wrap;
}
.jump-btn,
.dismiss-btn {
  padding: 4px 10px;
  border-radius: 4px;
  border: 1px solid #594b45;
  background: #241e1b;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
.jump-btn.primary {
  border-color: #d6b262;
  background: #302816;
  color: #f6dd9c;
}
</style>
