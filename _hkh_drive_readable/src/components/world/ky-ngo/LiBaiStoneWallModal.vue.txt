<script setup lang="ts">
// Wave 6G #9C Bespoke Dark Volcanic-Basalt Calligraphic Scroll Modal:
// Displays all 24 verses of Li Bai's Hiep Khach Hanh carved in ancient golden-ink strokes
// with 2 strictly neutral, equally-styled choices (ZERO spoiler badges, ZERO red/green tinting, ZERO numeric hints).

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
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
  <div
    v-if="open && activeStep"
    class="li-bai-wall-backdrop"
    data-testid="li-bai-stone-wall-modal"
    @click.self="handleRequestClose"
  >
    <section
      class="li-bai-wall-stele"
      role="dialog"
      aria-modal="true"
      :aria-label="tr('kyNgo.liBaiWall.title')"
    >
      <div class="li-bai-gold-veins" aria-hidden="true">
        <span class="vein-stroke vein-a" />
        <span class="vein-stroke vein-b" />
        <span class="vein-stroke vein-c" />
      </div>

      <header class="li-bai-head">
        <div class="li-bai-title-group">
          <span class="li-bai-seal">{{ tr('kyNgo.liBaiWall.seal') }}</span>
          <h2 class="li-bai-title">{{ tr('kyNgo.liBaiWall.title') }}</h2>
          <p class="li-bai-subtitle">{{ tr('kyNgo.liBaiWall.subtitle') }}</p>
        </div>
        <button
          type="button"
          class="li-bai-close"
          data-testid="li-bai-wall-close"
          :aria-label="tr('common.close')"
          @click="handleRequestClose"
        >
          &times;
        </button>
      </header>

      <div class="li-bai-verses-grid" data-testid="li-bai-verses-grid">
        <div class="li-bai-verse-col">
          <div
            v-for="row in leftColumnVerses"
            :key="row.num"
            class="li-bai-verse-row"
            data-testid="li-bai-verse"
          >
            <span class="li-bai-verse-num">{{ String(row.num).padStart(2, '0') }}</span>
            <span class="li-bai-verse-text">{{ row.text }}</span>
          </div>
        </div>
        <div class="li-bai-verse-divider" aria-hidden="true" />
        <div class="li-bai-verse-col">
          <div
            v-for="row in rightColumnVerses"
            :key="row.num"
            class="li-bai-verse-row"
            data-testid="li-bai-verse"
          >
            <span class="li-bai-verse-num">{{ String(row.num).padStart(2, '0') }}</span>
            <span class="li-bai-verse-text">{{ row.text }}</span>
          </div>
        </div>
      </div>

      <p class="li-bai-teaser" data-testid="li-bai-teaser">{{ tr(activeStep.teaserKey) }}</p>

      <div
        v-if="confirmLeaveOpen"
        class="li-bai-leave-confirm"
        data-testid="ky-ngo-leave-confirm"
      >
        <p class="li-bai-leave-warning">{{ tr('kyNgo.ui.confirmLeaveBody') }}</p>
        <div class="li-bai-leave-actions">
          <WuxiaButton
            variant="secondary"
            size="sm"
            data-testid="ky-ngo-stay-btn"
            @click="confirmLeaveOpen = false"
          >
            {{ tr('kyNgo.ui.stayBtn') }}
          </WuxiaButton>
          <WuxiaButton
            variant="secondary"
            size="sm"
            data-testid="ky-ngo-confirm-leave-btn"
            @click="handleConfirmLeave"
          >
            {{ tr('kyNgo.ui.confirmLeaveBtn') }}
          </WuxiaButton>
        </div>
      </div>

      <footer v-else class="li-bai-choices">
        <button
          v-for="choice in primaryChoices"
          :key="choice.choiceId"
          type="button"
          class="li-bai-choice-btn"
          :disabled="busy"
          :data-testid="`ky-ngo-choice-${choice.choiceId}`"
          @click="handleChoiceClick(choice)"
        >
          {{ tr(choice.labelKey) }}
        </button>
        <button
          v-if="leaveChoice"
          type="button"
          class="li-bai-choice-btn li-bai-choice-btn--leave"
          :disabled="busy"
          :data-testid="`ky-ngo-choice-${leaveChoice.choiceId}`"
          @click="handleChoiceClick(leaveChoice)"
        >
          {{ tr(leaveChoice.labelKey) }}
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.li-bai-wall-backdrop {
  position: absolute;
  inset: 0;
  z-index: 44;
  pointer-events: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: radial-gradient(circle at 50% 42%, rgba(18, 22, 28, 0.84) 0%, rgba(8, 10, 15, 0.92) 60%, rgba(5, 7, 10, 0.96) 100%);
}

.li-bai-wall-stele {
  position: relative;
  width: min(880px, 95vw);
  max-height: 94vh;
  overflow-y: auto;
  padding: 13px 22px 13px;
  border-radius: 6px;
  border: 2px solid #8a7346;
  box-shadow:
    0 0 0 1px rgba(212, 174, 96, 0.34) inset,
    0 20px 54px rgba(0, 0, 0, 0.82);
  background:
    linear-gradient(168deg, rgba(31, 36, 44, 0.98) 0%, rgba(18, 21, 27, 0.99) 55%, rgba(13, 15, 20, 0.99) 100%);
  color: #e8dcc0;
}

.li-bai-gold-veins {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  border-radius: 5px;
}

.vein-stroke {
  position: absolute;
  display: block;
  width: 3px;
  opacity: 0.85;
  background: linear-gradient(180deg, transparent 0%, rgba(226, 178, 76, 0.24) 45%, rgba(250, 218, 128, 0.36) 60%, transparent 100%);
}

.vein-a {
  left: 7%;
  top: 6%;
  height: 86%;
  transform: rotate(3deg);
}

.vein-b {
  left: 50%;
  top: 10%;
  height: 76%;
  opacity: 0.45;
}

.vein-c {
  right: 7%;
  top: 8%;
  height: 82%;
  transform: rotate(-3deg);
}

.li-bai-head {
  position: relative;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 7px;
  border-bottom: 1px solid rgba(176, 144, 84, 0.38);
}

.li-bai-title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.li-bai-seal {
  font-size: 11px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: #c8a45c;
}

.li-bai-title {
  margin: 0;
  font-family: 'UTM OngDoGia', 'PC Paper Serif', serif;
  font-size: 22px;
  font-weight: 400;
  letter-spacing: 0.04em;
  color: #f3d794;
  text-shadow: 0 2px 8px rgba(224, 170, 62, 0.32);
}

.li-bai-subtitle {
  margin: 0;
  font-size: 12px;
  color: #adb8c4;
}

.li-bai-close {
  border: 1px solid rgba(164, 138, 86, 0.48);
  border-radius: 4px;
  width: 28px;
  height: 28px;
  background: rgba(24, 28, 36, 0.85);
  color: #d8c7a0;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.li-bai-verses-grid {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1px 1fr;
  gap: 16px;
  margin-top: 8px;
  padding: 8px 14px;
  border-radius: 4px;
  border: 1px solid rgba(146, 120, 72, 0.34);
  background: rgba(11, 14, 19, 0.78);
}

.li-bai-verse-divider {
  background: linear-gradient(180deg, transparent, rgba(196, 158, 82, 0.45), transparent);
}

.li-bai-verse-col {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.li-bai-verse-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 1px 4px;
  border-bottom: 1px dotted rgba(138, 122, 88, 0.18);
}

.li-bai-verse-num {
  flex: 0 0 22px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: #9e8658;
}

.li-bai-verse-text {
  font-family: 'PC Paper Serif', serif;
  font-size: 13.5px;
  line-height: 1.28;
  letter-spacing: 0.02em;
  color: #f1dfae;
  text-shadow: 0 0 6px rgba(212, 166, 70, 0.24);
}

.li-bai-teaser {
  position: relative;
  margin: 8px 0 0;
  padding: 6px 10px;
  border-left: 2px solid rgba(198, 160, 84, 0.55);
  background: rgba(24, 29, 36, 0.65);
  font-size: 12.5px;
  line-height: 1.4;
  color: #d6ceb9;
}

.li-bai-choices {
  position: relative;
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* Strictly neutral, equally-styled choice buttons: zero spoiler coloring or danger hints. */
.li-bai-choice-btn {
  width: 100%;
  padding: 7px 12px;
  border-radius: 4px;
  border: 1px solid #7f6c47;
  background: linear-gradient(180deg, rgba(38, 43, 52, 0.94), rgba(24, 28, 35, 0.98));
  color: #efe3c4;
  font-family: 'PC Paper Serif', serif;
  font-size: 13.5px;
  text-align: left;
  cursor: pointer;
  transition: border-color 140ms ease, background 140ms ease;
}

.li-bai-choice-btn:hover:not(:disabled) {
  border-color: #c8a45c;
  background: linear-gradient(180deg, rgba(49, 54, 65, 0.96), rgba(31, 35, 44, 0.98));
}

.li-bai-choice-btn:disabled {
  opacity: 0.56;
  cursor: not-allowed;
}

.li-bai-choice-btn--leave {
  border-color: rgba(126, 114, 92, 0.55);
  color: #c2b89f;
}

.li-bai-leave-confirm {
  position: relative;
  margin-top: 12px;
  padding: 10px 14px;
  border-radius: 4px;
  border: 1px solid rgba(176, 144, 84, 0.5);
  background: rgba(26, 28, 34, 0.94);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.li-bai-leave-warning {
  margin: 0;
  font-size: 13px;
  color: #e6d7b4;
}

.li-bai-leave-actions {
  display: flex;
  gap: 8px;
}
</style>
