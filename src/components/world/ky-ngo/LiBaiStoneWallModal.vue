<script setup lang="ts">
// Wave 6G #9C Bespoke Dark Volcanic-Basalt Calligraphic Scroll Modal:
// Displays all 24 verses of Li Bai's Hiep Khach Hanh carved in ancient golden-ink strokes
// with 2 strictly neutral, equally-styled choices (ZERO spoiler badges, ZERO red/green tinting, ZERO numeric hints).

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaMinigameShell from '@/components/common/WuxiaMinigameShell.vue'
import { getKyNgoStepDef } from '@/core/ky-ngo/KyNgoCatalog'
import type { KyNgoActiveSpawn, KyNgoChoiceSpec } from '@/core/ky-ngo/KyNgoContracts'

const VERSE_INDICES = Array.from({ length: 24 }, (_, idx) => idx + 1)

const props = defineProps<{
  readonly open: boolean
  readonly activeSpawn: KyNgoActiveSpawn | null
}>()

const emit = defineEmits<{
  (e: 'choose', choiceId: string): void
  (e: 'abort'): void
}>()

const { t, te } = useI18n()
const confirmLeaveOpen = ref(false)
const busy = ref(false)

function tr(key: string): string {
  return te(key) ? t(key) : key
}

const activeStep = computed(() =>
  props.activeSpawn ? (getKyNgoStepDef(props.activeSpawn.stepId) ?? null) : null,
)

const primaryChoices = computed(() =>
  (activeStep.value?.choices ?? []).filter((choice) => choice.kind !== 'leave'),
)

const leaveChoice = computed(() =>
  (activeStep.value?.choices ?? []).find((choice) => choice.kind === 'leave') ?? null,
)

const leftColumnVerses = computed(() =>
  VERSE_INDICES.slice(0, 12).map((num) => ({
    num,
    text: tr(`kyNgo.liBaiWall.verses.v${String(num).padStart(2, '0')}`),
  })),
)

const rightColumnVerses = computed(() =>
  VERSE_INDICES.slice(12, 24).map((num) => ({
    num,
    text: tr(`kyNgo.liBaiWall.verses.v${String(num).padStart(2, '0')}`),
  })),
)

watch(
  [() => props.open, () => props.activeSpawn?.spawnId] as const,
  () => {
    confirmLeaveOpen.value = false
    busy.value = false
  },
)

function handleChoiceClick(choice: KyNgoChoiceSpec): void {
  if (busy.value) return
  if (choice.kind === 'leave') {
    confirmLeaveOpen.value = true
    return
  }
  busy.value = true
  emit('choose', choice.choiceId)
}

function handleRequestClose(): void {
  confirmLeaveOpen.value = true
}

function handleConfirmLeave(): void {
  if (busy.value) return
  busy.value = true
  emit('abort')
}

function onKeyDown(ev: KeyboardEvent): void {
  if (!props.open || ev.key !== 'Escape') return
  ev.preventDefault()
  if (confirmLeaveOpen.value) {
    confirmLeaveOpen.value = false
    return
  }
  handleRequestClose()
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
})
</script>

<template>
  <WuxiaMinigameShell
    v-if="open && activeStep"
    variant="obsidian"
    backdrop-mode="standalone"
    :badge="tr('kyNgo.liBaiWall.seal')"
    :title="tr('kyNgo.liBaiWall.title')"
    :subtitle="tr('kyNgo.liBaiWall.subtitle')"
    :aria-label="tr('kyNgo.liBaiWall.title')"
    test-id="li-bai-stone-wall-modal"
    @backdrop-click="handleRequestClose"
  >
    <template #actions>
      <WuxiaActionButton :filter-art="false" :gold="false" data-testid="li-bai-wall-close" :aria-label="tr('common.close')" @click="handleRequestClose">
        {{ tr('common.close') }}
      </WuxiaActionButton>
    </template>

    <div class="li-bai-stage">
      <div class="li-bai-gold-veins" aria-hidden="true">
        <span class="vein-stroke vein-a" />
        <span class="vein-stroke vein-b" />
        <span class="vein-stroke vein-c" />
      </div>

      <div class="li-bai-verses-grid" data-testid="li-bai-verses-grid">
        <div class="li-bai-verse-col">
          <div v-for="row in leftColumnVerses" :key="row.num" class="li-bai-verse-row" data-testid="li-bai-verse">
            <span class="li-bai-verse-num">{{ String(row.num).padStart(2, '0') }}</span>
            <span class="li-bai-verse-text">{{ row.text }}</span>
          </div>
        </div>
        <div class="li-bai-verse-divider" aria-hidden="true" />
        <div class="li-bai-verse-col">
          <div v-for="row in rightColumnVerses" :key="row.num" class="li-bai-verse-row" data-testid="li-bai-verse">
            <span class="li-bai-verse-num">{{ String(row.num).padStart(2, '0') }}</span>
            <span class="li-bai-verse-text">{{ row.text }}</span>
          </div>
        </div>
      </div>

      <p class="li-bai-teaser" data-testid="li-bai-teaser">{{ tr(activeStep.teaserKey) }}</p>

      <div class="li-bai-bottom-dock">
        <div v-if="confirmLeaveOpen" class="li-bai-leave-confirm" data-testid="ky-ngo-leave-confirm">
          <p class="li-bai-leave-warning">{{ tr('kyNgo.ui.confirmLeaveBody') }}</p>
          <div class="li-bai-leave-actions">
            <WuxiaActionButton :filter-art="false" :gold="false" data-testid="ky-ngo-stay-btn" @click="confirmLeaveOpen = false">{{ tr('kyNgo.ui.stayBtn') }}</WuxiaActionButton>
            <WuxiaActionButton :filter-art="false" :gold="true" data-testid="ky-ngo-confirm-leave-btn" @click="handleConfirmLeave">{{ tr('kyNgo.ui.confirmLeaveBtn') }}</WuxiaActionButton>
          </div>
        </div>
        <footer v-else class="li-bai-choices">
          <button v-for="choice in primaryChoices" :key="choice.choiceId" type="button" class="li-bai-choice-btn" :disabled="busy" :data-testid="`ky-ngo-choice-${choice.choiceId}`" @click="handleChoiceClick(choice)">
            {{ tr(choice.labelKey) }}
          </button>
          <button v-if="leaveChoice" type="button" class="li-bai-choice-btn li-bai-choice-btn--leave" :disabled="busy" :data-testid="`ky-ngo-choice-${leaveChoice.choiceId}`" @click="handleChoiceClick(leaveChoice)">
            {{ tr(leaveChoice.labelKey) }}
          </button>
        </footer>
      </div>
    </div>
  </WuxiaMinigameShell>
</template>

<style scoped>
.li-bai-stage { position: relative; flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; gap: 10px; overflow: hidden; }
.li-bai-gold-veins { position: absolute; inset: 0; pointer-events: none; overflow: hidden; border-radius: 5px; }
.vein-stroke { position: absolute; display: block; width: 3px; opacity: 0.82; background: linear-gradient(180deg, transparent 0%, rgba(226, 178, 76, 0.22) 45%, rgba(250, 218, 128, 0.34) 60%, transparent 100%); }
.vein-a { left: 7%; top: 4%; height: 88%; transform: rotate(3deg); }
.vein-b { left: 50%; top: 8%; height: 76%; opacity: 0.42; }
.vein-c { right: 7%; top: 6%; height: 84%; transform: rotate(-3deg); }
.li-bai-verses-grid { position: relative; flex: 1 1 0; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: 1fr 1px 1fr; gap: 22px; padding: 12px 22px; border-radius: 5px; border: 1px solid rgba(207, 158, 66, 0.36); background: rgba(9, 12, 16, 0.82); }
.li-bai-verse-divider { background: linear-gradient(180deg, transparent, rgba(207, 158, 66, 0.48), transparent); }
.li-bai-verse-col { display: flex; flex-direction: column; justify-content: space-between; gap: 2px; }
.li-bai-verse-row { display: flex; align-items: baseline; gap: 12px; padding: 2px 6px; border-bottom: 1px dotted rgba(138, 122, 88, 0.18); }
.li-bai-verse-num { flex: 0 0 24px; font-size: 11.5px; font-variant-numeric: tabular-nums; color: #b59862; }
.li-bai-verse-text { font-family: 'PC Paper Serif', serif; font-size: 14px; line-height: 1.32; letter-spacing: 0.025em; color: #f4e2b2; text-shadow: 0 0 6px rgba(212, 166, 70, 0.24); }
.li-bai-teaser { flex-shrink: 0; position: relative; margin: 0; padding: 7px 14px; border-left: 2px solid rgba(207, 158, 66, 0.62); background: rgba(20, 26, 32, 0.72); font-size: 13px; line-height: 1.42; color: #dfd6c0; }
.li-bai-bottom-dock { flex-shrink: 0; min-height: 108px; display: flex; flex-direction: column; justify-content: center; }
.li-bai-choices { position: relative; display: flex; flex-direction: column; gap: 7px; }
/* Strictly neutral, equally-styled choice buttons: zero spoiler coloring or danger hints. */
.li-bai-choice-btn { width: 100%; padding: 8px 16px; border-radius: 4px; border: 1px solid rgba(207, 158, 66, 0.48); background: linear-gradient(180deg, rgba(32, 38, 46, 0.94), rgba(18, 22, 28, 0.98)); color: #f0e4c6; font-family: 'PC Paper Serif', serif; font-size: 14px; text-align: left; cursor: pointer; transition: border-color 140ms ease, background 140ms ease; }
.li-bai-choice-btn:hover:not(:disabled) { border-color: #e4b65a; background: linear-gradient(180deg, rgba(44, 50, 60, 0.96), rgba(26, 30, 38, 0.98)); }
.li-bai-choice-btn:disabled { opacity: 0.56; cursor: not-allowed; }
.li-bai-choice-btn--leave { border-color: rgba(138, 124, 98, 0.48); color: #c8be9f; }
.li-bai-leave-confirm { position: relative; padding: 12px 16px; border-radius: 5px; border: 1px solid rgba(207, 158, 66, 0.55); background: rgba(18, 22, 28, 0.95); display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.li-bai-leave-warning { margin: 0; font-size: 13px; color: #ece0bf; }
.li-bai-leave-actions { display: flex; gap: 8px; flex-shrink: 0; }
</style>
