<script setup lang="ts">
// Live 33-skill martial VFX tester subsection inside Ws3dLiveTunerOverlay.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '@/data/xinfa/v3MartialSkillsCatalog'
import {
  SKILL_PREVIEW_CATALOG,
  SKILL_PREVIEW_CATALOG_BY_ID,
  type SkillPreviewCatalogEntry,
  type SkillPreviewGroupId,
} from '@/game/ws3d/ws3dSkillPreviewCatalog'
import type { Ws3dLiveTunerOverrides } from '@/game/ws3d/ws3dLivingWorldTypes'
import type { SkillPreviewMode } from '@/game/ws3d/ws3dSkillPreviewDriver'
import Ws3dBossPreviewTunerSection from './Ws3dBossPreviewTunerSection.vue'

const props = defineProps<{
  readonly overrides: Ws3dLiveTunerOverrides
}>()

const emit = defineEmits<{
  (e: 'update:overrides', patch: Partial<Ws3dLiveTunerOverrides>): void
}>()

const { t, te } = useI18n()

type SkillOrBossTabId = SkillPreviewGroupId | 'boss'

const activeGroup = ref<SkillOrBossTabId>('basic_agile')

const GROUPS: readonly { readonly id: SkillOrBossTabId; readonly labelKey: string }[] = [
  { id: 'basic_agile', labelKey: 'settings.liveTuner.skillTabBasicAgile' },
  { id: 'giang_ho', labelKey: 'settings.liveTuner.skillTabGiangHo' },
  { id: 'thieu_lam', labelKey: 'settings.liveTuner.skillTabThieuLam' },
  { id: 'vo_dang', labelKey: 'settings.liveTuner.skillTabVoDang' },
  { id: 'boss', labelKey: 'settings.liveTuner.skillTabBoss' },
]

const groupSkills = computed<readonly SkillPreviewCatalogEntry[]>(() =>
  activeGroup.value === 'boss'
    ? []
    : SKILL_PREVIEW_CATALOG.filter((entry) => entry.group === activeGroup.value),
)

const climaxGroupSkills = computed<readonly SkillPreviewCatalogEntry[]>(() =>
  groupSkills.value.filter((entry) => entry.hasClimax),
)

const selectedSkillId = computed<string>(
  () => props.overrides.skillPreviewSkillId ?? SKILL_PREVIEW_CATALOG[0]?.skillId ?? 'skill_basic_dao_phap',
)

const selectedEntry = computed<SkillPreviewCatalogEntry | undefined>(
  () => SKILL_PREVIEW_CATALOG_BY_ID.get(selectedSkillId.value) ?? groupSkills.value[0],
)

const selectedSkillMeta = computed(() => STATIC_V3_MARTIAL_SKILLS_BY_ID.get(selectedSkillId.value) ?? null)

const selectedSkillDesc = computed<string>(() => {
  const key = `skills.${selectedSkillId.value}.desc`
  return te(key) ? t(key) : ''
})

const selectedTierLabel = computed<string>(() => {
  const tier = selectedSkillMeta.value?.skillTier ?? 'basic'
  const key = `settings.liveTuner.skillTier_${tier}`
  return te(key) ? t(key) : (selectedEntry.value?.badge ?? tier)
})

const selectedWeaponLabel = computed<string>(() => {
  const w = selectedSkillMeta.value?.requiredWeaponTypes[0] ?? 'any'
  const key = `settings.liveTuner.skillWeapon_${w}`
  return te(key) ? t(key) : w
})

const selectedMpLabel = computed<string>(() =>
  t('settings.liveTuner.skillMpLabel', { mp: selectedSkillMeta.value?.mpCost ?? 0 }),
)

const activePreviewMode = computed<SkillPreviewMode>(() => props.overrides.skillPreviewMode ?? 'auto')

function formatSkillName(skillId: string): string {
  const key = `skills.${skillId}.name`
  return te(key) ? t(key) : skillId
}

function triggerCast(skillId: string, mode: SkillPreviewMode): void {
  const nextSeq = (props.overrides.skillPreviewTriggerSeq ?? 0) + 1
  emit('update:overrides', {
    skillPreviewSkillId: skillId,
    skillPreviewMode: mode,
    skillPreviewTriggerSeq: nextSeq,
  })
}

function triggerResetOrigin(): void {
  const nextSeq = (props.overrides.skillPreviewResetOriginSeq ?? 0) + 1
  emit('update:overrides', { skillPreviewResetOriginSeq: nextSeq })
}

function selectGroup(groupId: SkillOrBossTabId): void {
  activeGroup.value = groupId
  if (groupId === 'boss') return
  const first = SKILL_PREVIEW_CATALOG.find((e) => e.group === groupId)
  if (first && first.group !== SKILL_PREVIEW_CATALOG_BY_ID.get(selectedSkillId.value)?.group) {
    emit('update:overrides', { skillPreviewSkillId: first.skillId })
  }
}
</script>

<template>
  <section class="ws3d-skill-tuner" data-testid="live-tuner-skill-section">
    <div class="ws3d-skill-tuner__head">
      <span class="ws3d-skill-tuner__label">{{ t('settings.liveTuner.skillSection') }}</span>
    </div>

    <div class="ws3d-skill-tuner__tabs">
      <button
        v-for="g in GROUPS"
        :key="g.id"
        type="button"
        class="ws3d-skill-tuner__tab"
        :class="{ 'is-active': activeGroup === g.id }"
        :data-testid="`live-tuner-skill-tab-${g.id}`"
        @click="selectGroup(g.id)"
      >
        {{ t(g.labelKey) }}
      </button>
    </div>

    <Ws3dBossPreviewTunerSection
      v-if="activeGroup === 'boss'"
      :overrides="overrides"
      @update:overrides="(patch) => emit('update:overrides', patch)"
    />

    <template v-else>
      <div class="ws3d-skill-tuner__grid">
        <button
          v-for="entry in groupSkills"
          :key="entry.skillId"
          type="button"
          class="ws3d-skill-tuner__chip"
          :class="{ 'is-active': selectedSkillId === entry.skillId }"
          :data-testid="`live-tuner-skill-${entry.skillId}`"
          @click="triggerCast(entry.skillId, 'auto')"
        >
          <span class="ws3d-skill-tuner__badge">{{ entry.badge }}</span>
          <span class="ws3d-skill-tuner__name">{{ formatSkillName(entry.skillId) }}</span>
        </button>
      </div>

      <div class="ws3d-skill-tuner__actions" data-testid="live-tuner-skill-split-row">
        <button
          type="button"
          class="ws3d-skill-tuner__action-btn"
          :class="{ 'is-primary': activePreviewMode === 'auto' }"
          data-testid="live-tuner-skill-cast-auto"
          @click="triggerCast(selectedSkillId, 'auto')"
        >
          {{ t('settings.liveTuner.skillModeFullBtn') }}
        </button>
        <button
          type="button"
          class="ws3d-skill-tuner__action-btn"
          :class="{ 'is-primary': activePreviewMode === 'skill_only' }"
          data-testid="live-tuner-skill-cast-skill-only"
          @click="triggerCast(selectedSkillId, 'skill_only')"
        >
          {{ t('settings.liveTuner.skillModeSkillOnlyBtn') }}
        </button>
        <button
          type="button"
          class="ws3d-skill-tuner__action-btn"
          :class="{ 'is-primary': activePreviewMode === 'impact_only' }"
          data-testid="live-tuner-skill-cast-impact-only"
          @click="triggerCast(selectedSkillId, 'impact_only')"
        >
          {{ t('settings.liveTuner.skillModeImpactOnlyBtn') }}
        </button>
      </div>

      <div class="ws3d-skill-tuner__actions">
        <button
          type="button"
          class="ws3d-skill-tuner__action-btn"
          :class="{ 'is-primary': activePreviewMode === 'climax' }"
          :disabled="!selectedEntry?.hasClimax"
          data-testid="live-tuner-skill-cast-climax"
          @click="triggerCast(selectedSkillId, 'climax')"
        >
          {{ t('settings.liveTuner.skillCastClimaxBtn') }}
        </button>
        <button
          type="button"
          class="ws3d-skill-tuner__action-btn"
          :class="{ 'is-primary': activePreviewMode === 'kite' }"
          :disabled="!selectedEntry?.hasKite"
          data-testid="live-tuner-skill-cast-kite"
          @click="triggerCast(selectedSkillId, 'kite')"
        >
          {{ t('settings.liveTuner.skillCastKiteBtn') }}
        </button>
        <button
          type="button"
          class="ws3d-skill-tuner__action-btn"
          data-testid="live-tuner-skill-reset-origin"
          @click="triggerResetOrigin"
        >
          {{ t('settings.liveTuner.skillResetOriginBtn') }}
        </button>
      </div>

      <div class="ws3d-skill-tuner__desc-card" data-testid="live-tuner-skill-desc">
        <div class="ws3d-skill-tuner__desc-head">
          <span class="ws3d-skill-tuner__desc-title">{{ formatSkillName(selectedSkillId) }}</span>
          <span class="ws3d-skill-tuner__desc-meta">
            {{ t('settings.liveTuner.skillMetaLine', { tier: selectedTierLabel, weapon: selectedWeaponLabel, mp: selectedMpLabel }) }}
          </span>
        </div>
        <p v-if="selectedSkillDesc" class="ws3d-skill-tuner__desc-body">
          {{ selectedSkillDesc }}
        </p>
      </div>

      <div v-if="climaxGroupSkills.length > 0" class="ws3d-skill-tuner__climax-bar" data-testid="live-tuner-climax-bar">
        <span class="ws3d-skill-tuner__climax-label">{{ t('settings.liveTuner.skillClimaxQuickLabel') }}</span>
        <div class="ws3d-skill-tuner__climax-grid">
          <button
            v-for="entry in climaxGroupSkills"
            :key="entry.skillId"
            type="button"
            class="ws3d-skill-tuner__climax-chip"
            :class="{ 'is-active': selectedSkillId === entry.skillId }"
            :data-testid="`live-tuner-climax-${entry.skillId}`"
            @click="triggerCast(entry.skillId, 'climax')"
          >
            {{ formatSkillName(entry.skillId) }}
          </button>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.ws3d-skill-tuner {
  display: flex; flex-direction: column; gap: 4px;
  padding-bottom: 6px; border-bottom: 1px dashed rgba(182, 145, 76, 0.34);
}
.ws3d-skill-tuner__head { display: flex; align-items: center; justify-content: space-between; }
.ws3d-skill-tuner__label { font-size: 10.5px; font-weight: 700; color: #dec183; letter-spacing: 0.02em; }
.ws3d-skill-tuner__tabs,
.ws3d-skill-tuner__actions { display: flex; flex-wrap: wrap; gap: 4px; }
.ws3d-skill-tuner__tab,
.ws3d-skill-tuner__chip,
.ws3d-skill-tuner__action-btn {
  padding: 3px 7px; border-radius: 5px; border: 1px solid rgba(164, 134, 80, 0.55);
  background: rgba(38, 33, 24, 0.94); color: #e6d5b2; font-size: 10px; font-weight: 600; cursor: pointer;
}
.ws3d-skill-tuner__tab { padding: 2px 6px; font-size: 9.5px; }
.ws3d-skill-tuner__tab.is-active,
.ws3d-skill-tuner__chip.is-active {
  border-color: #7ee3b8; background: rgba(25, 68, 52, 0.96); color: #e8fff5;
}
.ws3d-skill-tuner__grid {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px;
  max-height: 156px; overflow-y: auto; padding-right: 2px;
  scrollbar-width: thin; scrollbar-color: rgba(212, 166, 74, 0.65) rgba(20, 17, 12, 0.45);
}
.ws3d-skill-tuner__chip {
  display: flex; align-items: center; gap: 4px; text-align: left; padding: 3px 5px; min-width: 0;
}
.ws3d-skill-tuner__badge { color: #e8c474; font-size: 9px; flex-shrink: 0; }
.ws3d-skill-tuner__name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ws3d-skill-tuner__action-btn { flex: 1; text-align: center; }
.ws3d-skill-tuner__action-btn.is-primary {
  border-color: rgba(235, 186, 92, 0.85); background: rgba(74, 52, 22, 0.95); color: #ffe7a8;
}
.ws3d-skill-tuner__action-btn:disabled { opacity: 0.36; cursor: not-allowed; }
.ws3d-skill-tuner__desc-card {
  display: flex; flex-direction: column; gap: 3px;
  padding: 5px 7px; border-radius: 5px;
  border: 1px solid rgba(206, 164, 86, 0.45);
  background: rgba(24, 20, 14, 0.92);
}
.ws3d-skill-tuner__desc-head {
  display: flex; align-items: baseline; justify-content: space-between; gap: 6px; flex-wrap: wrap;
}
.ws3d-skill-tuner__desc-title { font-size: 10.5px; font-weight: 700; color: #f6d584; }
.ws3d-skill-tuner__desc-meta { font-size: 9px; color: #b8d8c6; }
.ws3d-skill-tuner__desc-body {
  margin: 0; font-size: 9.5px; line-height: 1.38; color: #e4d8be;
}
.ws3d-skill-tuner__climax-bar {
  display: flex; flex-direction: column; gap: 3px;
  padding-top: 4px; border-top: 1px dotted rgba(212, 166, 74, 0.32);
}
.ws3d-skill-tuner__climax-label { font-size: 9.5px; font-weight: 700; color: #f4cc74; }
.ws3d-skill-tuner__climax-grid { display: flex; flex-wrap: wrap; gap: 3px; }
.ws3d-skill-tuner__climax-chip {
  padding: 2px 6px; border-radius: 4px; border: 1px solid rgba(226, 168, 68, 0.65);
  background: rgba(64, 42, 18, 0.92); color: #ffe7a8; font-size: 9.5px; font-weight: 600; cursor: pointer;
}
.ws3d-skill-tuner__climax-chip.is-active { border-color: #ffe28a; background: rgba(98, 62, 22, 0.96); }
</style>
