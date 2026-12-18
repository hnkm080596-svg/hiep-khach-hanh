<script setup lang="ts">
// Boss Telegraph, Elemental Burst, Pixel Projectile, Dissolve & Boss Bar F9 preview subsection.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BOSS_PREVIEW_PRESET_LIST } from '@/game/ws3d/ws3dBossPreviewDriver'
import type { Ws3dBossPreviewPresetId, Ws3dLiveTunerOverrides } from '@/game/ws3d/ws3dLivingWorldTypes'

const props = defineProps<{
  readonly overrides: Ws3dLiveTunerOverrides
}>()

const emit = defineEmits<{
  (e: 'update:overrides', patch: Partial<Ws3dLiveTunerOverrides>): void
}>()

const { t } = useI18n()

const selectedPresetId = computed<Ws3dBossPreviewPresetId | null>(
  () => props.overrides.bossPreviewPresetId ?? null,
)

function triggerBossPreset(presetId: Ws3dBossPreviewPresetId): void {
  const nextSeq = (props.overrides.bossPreviewTriggerSeq ?? 0) + 1
  emit('update:overrides', {
    bossPreviewPresetId: presetId,
    bossPreviewTriggerSeq: nextSeq,
  })
}

function clearBossPreview(): void {
  emit('update:overrides', {
    bossPreviewPresetId: null,
    bossPreviewTriggerSeq: 0,
  })
}
</script>

<template>
  <div class="ws3d-boss-tuner" data-testid="live-tuner-boss-section">
    <div class="ws3d-boss-tuner__head">
      <span class="ws3d-boss-tuner__label">{{ t('settings.liveTuner.bossPreviewTitle') }}</span>
      <button
        type="button"
        class="ws3d-boss-tuner__clear"
        data-testid="live-tuner-boss-clear"
        @click="clearBossPreview"
      >
        {{ t('settings.liveTuner.bossPreviewClearBtn') }}
      </button>
    </div>

    <div class="ws3d-boss-tuner__grid">
      <button
        v-for="presetId in BOSS_PREVIEW_PRESET_LIST"
        :key="presetId"
        type="button"
        class="ws3d-boss-tuner__chip"
        :class="{
          'is-active': selectedPresetId === presetId,
          'is-crimson':
            presetId === 'circle_aoe' ||
            presetId === 'poison_ground_zone' ||
            presetId === 'expanding_ring' ||
            presetId === 'phase2_baokhi',
        }"
        :data-testid="`live-tuner-boss-${presetId}`"
        @click="triggerBossPreset(presetId)"
      >
        {{ t(`settings.liveTuner.bossPreviewPresets.${presetId}`) }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.ws3d-boss-tuner {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ws3d-boss-tuner__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.ws3d-boss-tuner__label {
  font-size: 10px;
  font-weight: 700;
  color: #f3c878;
}

.ws3d-boss-tuner__clear {
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid rgba(188, 134, 86, 0.55);
  background: rgba(46, 28, 22, 0.9);
  color: #f4d9c0;
  font-size: 9.5px;
  font-weight: 600;
  cursor: pointer;
}

.ws3d-boss-tuner__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 3px;
  max-height: 164px;
  overflow-y: auto;
  padding-right: 2px;
}

.ws3d-boss-tuner__chip {
  padding: 4px 5px;
  border-radius: 5px;
  border: 1px solid rgba(212, 162, 68, 0.58);
  background: rgba(44, 34, 20, 0.94);
  color: #f6e1b2;
  font-size: 9.5px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ws3d-boss-tuner__chip.is-crimson {
  border-color: rgba(218, 62, 108, 0.65);
  background: rgba(52, 18, 30, 0.94);
  color: #ffd0de;
}

.ws3d-boss-tuner__chip.is-active {
  border-color: #7ee3b8;
  background: rgba(24, 68, 52, 0.96);
  color: #ecfff7;
}
</style>
