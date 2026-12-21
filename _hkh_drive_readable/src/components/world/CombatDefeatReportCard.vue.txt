<script setup lang="ts">
// Dismissible post-defeat telemetry breakdown inside WuxiaCard 9-slice projecting normalized [0..100] cause scores.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import type {
  DefeatCauseCategory,
  DefeatTelemetryReport,
} from '@/core/world-combat/CombatDefeatTelemetry'
import { resolveZoneTitleKey } from './worldZoneTitles'

interface Props {
  report: DefeatTelemetryReport
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'dismiss'): void
}>()

const { t, te } = useI18n()

const CAUSE_ORDER: readonly DefeatCauseCategory[] = [
  'telegraph_avoidance',
  'qi_management',
  'defensive_gear',
  'crowd_control',
]

const zoneLabel = computed(() => {
  const key = resolveZoneTitleKey(props.report.zoneId)
  return key && te(key) ? t(key) : props.report.zoneId
})

const topSkills = computed(() => props.report.skillBreakdown.slice(0, 3))

function formatCauseScore(cat: DefeatCauseCategory): number {
  const raw = props.report.scores[cat]
  return Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : 0
}

function resolveEntityOrSkillLabel(rawId: string, tier?: string): string | null {
  const isSpecialTier = tier === 'elite' || tier === 'boss'
  const candidateKeys = isSpecialTier
    ? [
        `enemies.${rawId}.eliteName`,
        `enemies.${rawId}.name`,
        `worldBosses.${rawId}.name`,
        `enemySkills.${rawId}.name`,
        `skills.${rawId}.name`,
      ]
    : [
        `enemies.${rawId}.name`,
        `worldBosses.${rawId}.name`,
        `enemySkills.${rawId}.name`,
        `skills.${rawId}.name`,
      ]
  for (const key of candidateKeys) {
    if (te(key)) return t(key)
  }
  return null
}

function resolveSkillSourceLabel(rawId: string, tier?: string): string {
  const directLabel = resolveEntityOrSkillLabel(rawId, tier)
  if (directLabel) return directLabel
  if (rawId === 'enemy_ranged_bolt' && te('enemies.hostile_projectile.name')) {
    return t('enemies.hostile_projectile.name')
  }
  if (rawId.endsWith('_ranged_shot')) {
    const baseId = rawId.slice(0, -'_ranged_shot'.length)
    const baseLabel = resolveEntityOrSkillLabel(baseId, tier)
    if (baseLabel) {
      return te('enemies.hostile_projectile.name')
        ? `${baseLabel} · ${t('enemies.hostile_projectile.name')}`
        : baseLabel
    }
  }
  if (rawId === 'other' && te('ux.defeatReport.otherSource')) {
    return t('ux.defeatReport.otherSource')
  }
  return te('ux.defeatReport.unknownSkill') ? t('ux.defeatReport.unknownSkill') : rawId
}

function formatSkillSource(sourceSkillId: string): string {
  const [rawId = '', suffix] = sourceSkillId.split(':')
  const label = resolveSkillSourceLabel(rawId, suffix)
  if (suffix === 'boss' || suffix === 'elite' || suffix === 'normal') {
    const tierKey = `ux.defeatReport.tiers.${suffix}`
    const tierText = te(tierKey) ? t(tierKey) : suffix
    return `${label} (${tierText})`
  }
  if (suffix?.startsWith('aura_')) {
    const auraKey = `auras.${suffix.slice('aura_'.length)}.name`
    if (te(auraKey)) return `${label} · ${t(auraKey)}`
  }
  if (suffix === 'phase2_shockwave' && te('enemySkills.boss_phase2_shockwave.name')) {
    return `${label} · ${t('enemySkills.boss_phase2_shockwave.name')}`
  }
  return label
}
</script>

<template>
  <WuxiaCard as="section" class="defeat-card" data-testid="combat-defeat-telemetry-card">
    <header class="defeat-head">
      <div>
        <h3>{{ t('ux.defeatReport.title') }}</h3>
        <p class="defeat-sub">
          {{ t('ux.defeatReport.subtitle', { zone: zoneLabel, dmg: report.totalDamageTaken }) }}
        </p>
      </div>
      <WuxiaButton
        variant="secondary"
        size="sm"
        data-testid="btn-dismiss-defeat-report"
        @click="emit('dismiss')"
      >
        {{ t('ux.defeatReport.dismissBtn') }}
      </WuxiaButton>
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
          <div class="score-fill" :style="{ width: `${formatCauseScore(cat)}%` }" />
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
  </WuxiaCard>
</template>

<style scoped>
.defeat-card.wx-card {
  position: absolute;
  right: 20px;
  bottom: 96px;
  width: min(360px, 90%);
  z-index: 18;
  padding: 16px 18px;
  color: #efe5cf;
  display: flex;
  flex-direction: column;
  gap: 10px;
  pointer-events: auto;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.72);
}
.defeat-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}
.defeat-head h3 {
  margin: 0;
  font-size: 18px;
  color: #f6b5a2;
  line-height: 1.2;
}
.defeat-sub {
  margin: 3px 0 0;
  font-size: 12px;
  color: #cbbba6;
}
.score-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.score-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12.5px;
}
.score-top,
.skill-line {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.score-track {
  height: 6px;
  border-radius: 999px;
  background: #2b211f;
  overflow: hidden;
}
.score-fill {
  height: 100%;
  background: linear-gradient(90deg, #b86a3a, #e6c678);
}
.skills-box {
  padding: 8px 10px;
  border-radius: 5px;
  border: 1px solid rgba(178, 138, 67, 0.35);
  background: rgba(16, 14, 13, 0.85);
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.skills-head {
  color: #e2be6c;
  font-weight: 700;
}
</style>
