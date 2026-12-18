<script setup lang="ts">
// Rosewood Guqin Soundboard (That Huyen Cam An) 6-lane stage for Cam Dai rhythm pavilion.
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import {
  CAM_DAI_LANE_COUNT, CAM_DAI_LANE_DEFINITIONS,
  type CamDaiJudgement, type CamDaiLaneDefinition, type CamDaiSessionSnapshot, type CamDaiVisibleNote,
} from '@/core/homestead/CamDaiRhythmEngine'
import { wuxiaRuntimeUrl } from '@/ui/wuxiaChrome'

interface LaneBurstState { readonly seq: number; readonly judgement: 'perfect' | 'good' }
interface ChordBridgeView { readonly key: string; readonly leftCss: string; readonly rightCss: string; readonly topPct: number; readonly opacity: number }

const SPAWN_TOP_PCT = 8
const HIT_LINE_PCT = 80
const HIGHWAY_SPAN_PCT = HIT_LINE_PCT - SPAWN_TOP_PCT
const HUY_VI_PERCENTS: readonly number[] = [18, 31, 46, 61, 71]
const LEFT_LANES: readonly CamDaiLaneDefinition[] = CAM_DAI_LANE_DEFINITIONS.filter((l) => l.hand === 'left')
const RIGHT_LANES: readonly CamDaiLaneDefinition[] = CAM_DAI_LANE_DEFINITIONS.filter((l) => l.hand === 'right')
const RECEPTOR_ART_URL = wuxiaRuntimeUrl('dao-luan-node@2x')

const props = defineProps<{
  readonly phase: 'ready' | 'playing' | 'completed'
  readonly snapshot: CamDaiSessionSnapshot
  readonly judgeSeq: number
  readonly lastJudgementKey: string | null
}>()

const emit = defineEmits<{
  (e: 'pressLane', laneIndex: number): void
  (e: 'releaseLane', laneIndex: number): void
  (e: 'start'): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const flashLanes = ref<boolean[]>(Array.from({ length: CAM_DAI_LANE_COUNT }, () => false))
const laneBursts = ref<Array<LaneBurstState | null>>(Array.from({ length: CAM_DAI_LANE_COUNT }, () => null))
const flashTimers: Array<ReturnType<typeof setTimeout> | null> = Array.from({ length: CAM_DAI_LANE_COUNT }, () => null)
const burstTimers: Array<ReturnType<typeof setTimeout> | null> = Array.from({ length: CAM_DAI_LANE_COUNT }, () => null)
let burstSeq = 0

function flashLane(laneIndex: number): void {
  flashLanes.value[laneIndex] = true
  if (flashTimers[laneIndex]) clearTimeout(flashTimers[laneIndex]!)
  flashTimers[laneIndex] = setTimeout(() => { flashLanes.value[laneIndex] = false; flashTimers[laneIndex] = null }, 145)
}

function burstLane(laneIndex: number, judgement: CamDaiJudgement): void {
  if (judgement !== 'perfect' && judgement !== 'good') return
  laneBursts.value[laneIndex] = { seq: ++burstSeq, judgement }
  if (burstTimers[laneIndex]) clearTimeout(burstTimers[laneIndex]!)
  burstTimers[laneIndex] = setTimeout(() => { laneBursts.value[laneIndex] = null; burstTimers[laneIndex] = null }, 270)
}

function clearEffects(): void {
  for (let i = 0; i < CAM_DAI_LANE_COUNT; i += 1) {
    if (flashTimers[i]) clearTimeout(flashTimers[i]!)
    if (burstTimers[i]) clearTimeout(burstTimers[i]!)
    flashTimers[i] = null; burstTimers[i] = null; flashLanes.value[i] = false; laneBursts.value[i] = null
  }
}

defineExpose({ flashLane, burstLane, clearEffects })
onBeforeUnmount(clearEffects)

const notesByLane = computed<CamDaiVisibleNote[][]>(() => {
  const buckets: CamDaiVisibleNote[][] = Array.from({ length: CAM_DAI_LANE_COUNT }, () => [])
  for (const note of props.snapshot.visibleNotes) buckets[note.lane]?.push(note)
  return buckets
})

const noteTopPct = (approach01: number): number => SPAWN_TOP_PCT + approach01 * HIGHWAY_SPAN_PCT
const holdRibbonTopPct = (note: CamDaiVisibleNote): number => noteTopPct(note.tailApproach01 ?? note.approach01)
const holdRibbonHeightPct = (note: CamDaiVisibleNote): number => Math.max(0, noteTopPct(note.approach01) - holdRibbonTopPct(note))

function noteOpacity(approach01: number): number {
  if (approach01 <= 1) return 1
  return Math.max(0.16, Number((1 - ((approach01 - 1) / 0.12) * 0.84).toFixed(3)))
}

function laneSpanCss(laneIndex: number, side: 'left' | 'right'): string {
  const factor = (side === 'left' ? 2 * laneIndex + 1 : 11 - 2 * laneIndex) / 12
  const needsDividerOffset = (side === 'left' && laneIndex >= 3) || (side === 'right' && laneIndex < 3)
  return needsDividerOffset ? `calc(14px + (100% - 14px) * ${factor})` : `calc((100% - 14px) * ${factor})`
}

function buildBridgeFromGroup(hitTimeMs: number, notes: readonly CamDaiVisibleNote[]): ChordBridgeView | null {
  if (notes.length < 2) return null
  let minLane = notes[0]!.lane
  let maxLane = notes[0]!.lane
  let sumApproach = 0
  for (const n of notes) {
    if (n.lane < minLane) minLane = n.lane
    if (n.lane > maxLane) maxLane = n.lane
    sumApproach += n.approach01
  }
  if (minLane === maxLane) return null
  const approach01 = sumApproach / notes.length
  return {
    key: `chord-${hitTimeMs}-${minLane}-${maxLane}`,
    leftCss: laneSpanCss(minLane, 'left'),
    rightCss: laneSpanCss(maxLane, 'right'),
    topPct: noteTopPct(approach01),
    opacity: noteOpacity(approach01),
  }
}

const chordBridges = computed<ChordBridgeView[]>(() => {
  const byTime = new Map<number, CamDaiVisibleNote[]>()
  for (const note of props.snapshot.visibleNotes) {
    const group = byTime.get(note.hitTimeMs)
    if (group) group.push(note)
    else byTime.set(note.hitTimeMs, [note])
  }
  const bridges: ChordBridgeView[] = []
  for (const [hitTimeMs, group] of byTime.entries()) {
    const bridge = buildBridgeFromGroup(hitTimeMs, group)
    if (bridge) bridges.push(bridge)
  }
  return bridges
})
</script>

<template>
  <div
    class="cam-stage"
    :class="{ 'is-ready': phase === 'ready' }"
    :style="{ '--cam-receptor-art': `url('${RECEPTOR_ART_URL}')` }"
    data-testid="cam-dai-stage"
  >
    <div class="cam-apron" aria-hidden="true" />
    <div class="cam-bridge-bar" aria-hidden="true">
      <span class="cam-hand-label is-left">{{ tr('homestead.minigame.camDai.leftHand') }}</span>
      <span class="cam-bridge-crest" />
      <span class="cam-hand-label is-right">{{ tr('homestead.minigame.camDai.rightHand') }}</span>
    </div>
    <div class="cam-hit-bar" aria-hidden="true" />
    <div class="cam-chord-layer" aria-hidden="true">
      <span
        v-for="bridge in chordBridges"
        :key="bridge.key"
        class="cam-chord-bridge"
        data-testid="cam-dai-chord-bridge"
        :style="{ left: bridge.leftCss, right: bridge.rightCss, top: `${bridge.topPct.toFixed(2)}%`, opacity: bridge.opacity }"
      />
    </div>
    <div
      v-if="phase === 'playing' && lastJudgementKey"
      :key="`judge-${judgeSeq}-${snapshot.judgedCount}`"
      class="cam-judge-banner"
      :class="`is-${snapshot.lastJudgement?.judgement}`"
      data-testid="cam-dai-judge-banner"
    >
      {{ tr(lastJudgementKey) }}
    </div>

    <template v-for="groupIndex in 2" :key="`hand-group-${groupIndex}`">
      <div
        v-for="lane in groupIndex === 1 ? LEFT_LANES : RIGHT_LANES"
        :key="lane.id"
        class="cam-lane"
        :class="[
          `is-hand-${lane.hand}`,
          {
            'is-pressed': snapshot.pressedLanes[lane.laneIndex] || flashLanes[lane.laneIndex],
            'is-inactive-lane': !snapshot.activeLanes.includes(lane.laneIndex),
          },
        ]"
      >
        <div class="cam-lane-beam" aria-hidden="true" />
        <div class="cam-string-line" aria-hidden="true" />
        <div class="cam-notes-layer">
          <template v-for="note in notesByLane[lane.laneIndex]" :key="note.id">
            <div
              v-if="!note.isHold"
              class="cam-note cam-note--tap"
              :class="[`is-hand-${lane.hand}`, { 'is-chord': note.isChord, 'is-fallthrough': note.approach01 > 1 }]"
              data-testid="cam-dai-falling-note"
              :style="{ top: `${noteTopPct(note.approach01).toFixed(2)}%`, opacity: noteOpacity(note.approach01) }"
            >
              <span class="cam-note-wake" aria-hidden="true" />
              <span class="cam-note-pearl" aria-hidden="true" />
            </div>
            <div
              v-else
              class="cam-note-hold-wrap cam-note--hold"
              :class="[`is-hand-${lane.hand}`, { 'is-chord': note.isChord, 'is-holding': note.state === 'holding' }]"
              data-testid="cam-dai-hold-note"
            >
              <span
                class="cam-hold-ribbon"
                :class="{ 'is-empty': holdRibbonHeightPct(note) <= 0.05 }"
                :style="{ top: `${holdRibbonTopPct(note).toFixed(2)}%`, height: `${holdRibbonHeightPct(note).toFixed(2)}%`, opacity: noteOpacity(note.approach01) }"
              />
              <span
                class="cam-note cam-hold-head"
                :style="{ top: `${noteTopPct(note.approach01).toFixed(2)}%`, opacity: noteOpacity(note.approach01) }"
              >
                <span class="cam-note-pearl" aria-hidden="true" />
              </span>
            </div>
          </template>
        </div>
        <span
          v-if="laneBursts[lane.laneIndex]"
          :key="`burst-${laneBursts[lane.laneIndex]?.seq}`"
          class="cam-hit-burst"
          :class="`is-${laneBursts[lane.laneIndex]?.judgement}`"
          data-testid="cam-dai-hit-burst"
          aria-hidden="true"
        />
        <button
          type="button"
          class="cam-hit-pad"
          :class="`is-hand-${lane.hand}`"
          :data-testid="`cam-dai-lane-${lane.laneIndex}`"
          @pointerdown.prevent="emit('pressLane', lane.laneIndex)"
          @pointerup.prevent="emit('releaseLane', lane.laneIndex)"
          @pointercancel="emit('releaseLane', lane.laneIndex)"
          @pointerleave="snapshot.pressedLanes[lane.laneIndex] && emit('releaseLane', lane.laneIndex)"
        >
          <span class="cam-pad-key">{{ lane.keyLabel }}</span>
          <span class="cam-pad-name">{{ tr(lane.nameKey) }}</span>
        </button>
      </div>
      <div v-if="groupIndex === 1" class="cam-highway-divider" aria-hidden="true">
        <span v-for="pct in HUY_VI_PERCENTS" :key="`huy-${pct}`" class="cam-huy-vi-stud" :style="{ top: `${pct}%` }" />
        <span class="cam-divider-gem" />
      </div>
    </template>

    <div v-if="phase === 'ready'" class="cam-ready-banner" data-testid="cam-dai-ready-view">
      <div class="cam-ready-actions">
        <WuxiaActionButton :filter-art="false" :gold="true" data-testid="btn-cam-dai-start" @click="emit('start')">
          {{ tr('homestead.minigame.camDai.startBtn') }}
        </WuxiaActionButton>
      </div>
      <span class="cam-start-hint">
        {{
          snapshot.difficultyTier === 'beginner'
            ? tr('homestead.minigame.camDai.beginnerHint')
            : tr('homestead.minigame.camDai.startHint')
        }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.cam-stage {
  position: relative; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) 14px repeat(3, minmax(0, 1fr));
  flex: 1 1 0; min-height: 260px; height: 100%; border-radius: 6px; overflow: hidden;
  border: 1.5px solid rgba(212, 175, 94, 0.56);
  box-shadow: inset 0 12px 26px rgba(0, 0, 0, 0.58), inset 0 -18px 28px rgba(0, 0, 0, 0.52), 0 8px 24px rgba(0, 0, 0, 0.48);
  background:
    repeating-linear-gradient(90deg, rgba(196, 138, 78, 0.035) 0 2px, transparent 2px 13px),
    repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.09) 0 1px, transparent 1px 7px),
    radial-gradient(ellipse at 25% 80%, rgba(232, 195, 90, 0.14), transparent 50%),
    radial-gradient(ellipse at 75% 80%, rgba(125, 196, 174, 0.13), transparent 50%),
    linear-gradient(180deg, #16100c 0%, #211711 54%, #130d0a 100%);
}
.cam-apron { position: absolute; left: 0; right: 0; top: 80%; bottom: 0; z-index: 1; pointer-events: none; background: linear-gradient(180deg, rgba(10, 7, 5, 0.34), rgba(8, 5, 4, 0.72)); }
.cam-bridge-bar { position: absolute; top: 0; left: 0; right: 0; height: 26px; z-index: 7; pointer-events: none; display: grid; grid-template-columns: 1fr 14px 1fr; align-items: center; background: linear-gradient(180deg, #2d2015 0%, #1c130c 68%, #3c2b18 100%); border-bottom: 1.5px solid rgba(226, 186, 102, 0.62); box-shadow: 0 3px 10px rgba(0, 0, 0, 0.62), inset 0 -1px 0 rgba(255, 240, 192, 0.28); }
.cam-bridge-crest { justify-self: center; width: 6px; height: 6px; transform: rotate(45deg); background: linear-gradient(135deg, #fff2c6, #c69132); box-shadow: 0 0 6px rgba(232, 195, 90, 0.7); }
.cam-hand-label { font-family: var(--hk-font-display); font-size: 11.5px; letter-spacing: 0.08em; text-align: center; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.92); }
.cam-hand-label.is-left { color: #f1d283; }
.cam-hand-label.is-right { color: #9bd8c4; }
.cam-hit-bar { position: absolute; left: 6px; right: 6px; top: 80%; height: 2.5px; z-index: 3; pointer-events: none; transform: translateY(-50%); background: linear-gradient(90deg, rgba(232, 195, 90, 0.16) 0%, #e8c35a 22%, #fff2c6 49%, #dcf7ee 51%, #7dc4ae 78%, rgba(125, 196, 174, 0.16) 100%); box-shadow: 0 0 12px rgba(232, 195, 90, 0.55), 0 0 10px rgba(125, 196, 174, 0.42); }
.cam-chord-layer { position: absolute; inset: 0; z-index: 5; pointer-events: none; }
.cam-chord-bridge { position: absolute; height: 1.5px; transform: translateY(-50%); background: linear-gradient(90deg, rgba(255, 242, 198, 0.92), #e8c35a 32%, #fff8dc 50%, #9ad9c5 70%, rgba(220, 247, 238, 0.92)); box-shadow: 0 0 7px rgba(246, 215, 128, 0.72); }
.cam-highway-divider { position: relative; z-index: 3; display: flex; justify-content: center; background: linear-gradient(180deg, rgba(16, 11, 8, 0.65), rgba(28, 20, 14, 0.48) 54%, rgba(12, 8, 6, 0.72)); }
.cam-highway-divider::before { content: ''; position: absolute; top: 26px; bottom: 4px; left: 50%; width: 1.5px; transform: translateX(-50%); background: linear-gradient(180deg, rgba(232, 195, 90, 0.28), rgba(232, 195, 90, 0.62) 55%, rgba(125, 196, 174, 0.65) 80%, rgba(232, 195, 90, 0.22)); }
.cam-huy-vi-stud { position: absolute; left: 50%; width: 5px; height: 5px; border-radius: 50%; transform: translate(-50%, -50%); background: radial-gradient(circle at 35% 32%, #ffffff 0%, #e4f4ee 48%, #c9b796 86%, #75644a 100%); box-shadow: 0 0 5px rgba(235, 248, 242, 0.68); }
.cam-divider-gem { position: absolute; top: 80%; left: 50%; width: 10px; height: 10px; transform: translate(-50%, -50%) rotate(45deg); background: linear-gradient(135deg, #fff5cf, #9ddac6 58%, #d6a444); border: 1px solid #fff3c8; box-shadow: 0 0 10px rgba(232, 195, 90, 0.72), 0 0 8px rgba(125, 196, 174, 0.68); }
.cam-judge-banner { position: absolute; left: 50%; top: 34%; transform: translate(-50%, -50%); z-index: 8; pointer-events: none; white-space: nowrap; font-family: var(--hk-font-display); font-size: 28px; font-weight: 400; letter-spacing: 0.06em; background: transparent; border: 0; padding: 0; animation: camJudgeRise 280ms ease-out forwards; }
.cam-judge-banner.is-perfect { color: #ffe694; text-shadow: 0 0 18px rgba(255, 224, 120, 0.9), 0 2px 6px rgba(0, 0, 0, 0.92); }
.cam-judge-banner.is-good { color: #9be4cb; text-shadow: 0 0 16px rgba(125, 196, 174, 0.85), 0 2px 6px rgba(0, 0, 0, 0.92); }
.cam-judge-banner.is-miss { color: #e98672; text-shadow: 0 0 14px rgba(210, 86, 66, 0.78), 0 2px 6px rgba(0, 0, 0, 0.92); }
@keyframes camJudgeRise { 0% { opacity: 0; transform: translate(-50%, -35%) scale(0.88); } 100% { opacity: 1; transform: translate(-50%, -50%) scale(1); } }
.cam-lane { position: relative; border-right: 1px solid rgba(216, 178, 108, 0.08); transition: opacity 160ms ease, filter 160ms ease; }
.cam-lane.is-inactive-lane { opacity: 0.32; filter: saturate(0.45); }
.cam-lane.is-hand-right { border-right-color: rgba(125, 196, 174, 0.08); }
.cam-lane-beam { position: absolute; inset: 26px 4px 20% 4px; z-index: 2; pointer-events: none; opacity: 0; transition: opacity 90ms ease; }
.cam-lane.is-hand-left .cam-lane-beam { background: linear-gradient(180deg, transparent 6%, rgba(232, 195, 90, 0.13) 56%, rgba(255, 232, 152, 0.36) 100%); }
.cam-lane.is-hand-right .cam-lane-beam { background: linear-gradient(180deg, transparent 6%, rgba(125, 196, 174, 0.13) 56%, rgba(220, 247, 238, 0.34) 100%); }
.cam-lane.is-pressed .cam-lane-beam { opacity: 1; }
.cam-string-line { position: absolute; top: 26px; bottom: 0; left: 50%; width: 1.5px; z-index: 2; transform: translateX(-50%); pointer-events: none; background: linear-gradient(180deg, rgba(232, 195, 90, 0.24), rgba(232, 195, 90, 0.7) 78%, rgba(255, 242, 198, 0.45) 82%, rgba(232, 195, 90, 0.16)); }
.cam-lane.is-hand-right .cam-string-line { background: linear-gradient(180deg, rgba(125, 196, 174, 0.24), rgba(125, 196, 174, 0.68) 78%, rgba(220, 247, 238, 0.45) 82%, rgba(125, 196, 174, 0.16)); }
.cam-lane.is-pressed .cam-string-line { width: 2.5px; background: #fff2c6; box-shadow: 0 0 11px rgba(232, 195, 90, 0.9); }
.cam-lane.is-hand-right.is-pressed .cam-string-line { background: #dcf7ee; box-shadow: 0 0 11px rgba(125, 196, 174, 0.88); }
.cam-notes-layer { position: absolute; inset: 0; z-index: 6; pointer-events: none; }
.cam-note { position: absolute; left: 50%; width: 34px; height: 34px; aspect-ratio: 1; transform: translate(-50%, -50%); display: grid; place-items: center; }
.cam-note-wake { position: absolute; bottom: 72%; left: 50%; width: 4px; height: 24px; transform: translateX(-50%); border-radius: 2px 2px 0 0; background: linear-gradient(180deg, transparent, rgba(232, 195, 90, 0.64)); }
.cam-note.is-hand-right .cam-note-wake { background: linear-gradient(180deg, transparent, rgba(125, 196, 174, 0.64)); }
.cam-note-pearl { position: relative; width: 100%; height: 100%; border-radius: 50%; box-sizing: border-box; border: 1.5px solid #fff2c6; background: radial-gradient(circle at 38% 34%, #fff9e3 0%, #f1cf74 36%, #c69132 72%, #5e3b0d 100%); box-shadow: 0 0 12px rgba(232, 195, 90, 0.78), inset 0 0 6px rgba(255, 248, 220, 0.85); }
.cam-note-pearl::after { content: ''; position: absolute; width: 10px; height: 10px; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(45deg); border-radius: 2px; background: rgba(255, 252, 238, 0.94); box-shadow: 0 0 6px rgba(255, 248, 214, 0.9); }
.cam-note.is-hand-right .cam-note-pearl, .cam-note--hold.is-hand-right .cam-note-pearl { border-color: #dcf7ee; background: radial-gradient(circle at 38% 34%, #f4fffb 0%, #9ed9c5 38%, #4d9a83 74%, #1c473b 100%); box-shadow: 0 0 12px rgba(125, 196, 174, 0.75), inset 0 0 6px rgba(230, 255, 246, 0.82); }
.cam-note.is-chord .cam-note-pearl, .cam-note--hold.is-chord .cam-note-pearl { border-color: #fff9e0; box-shadow: 0 0 16px rgba(255, 232, 148, 0.95), 0 0 0 2px rgba(255, 244, 196, 0.45); }
.cam-note-hold-wrap { position: absolute; inset: 0; pointer-events: none; }
.cam-hold-ribbon { position: absolute; left: 50%; width: 10px; transform: translateX(-50%); border-radius: 5px; box-sizing: border-box; border: 1px solid rgba(255, 242, 198, 0.78); background: linear-gradient(180deg, rgba(255, 242, 198, 0.34), rgba(232, 195, 90, 0.92) 72%, rgba(255, 246, 212, 0.95)); box-shadow: 0 0 10px rgba(232, 195, 90, 0.56); }
.cam-hold-ribbon::before { content: ''; position: absolute; top: -4px; left: 50%; width: 8px; height: 8px; transform: translateX(-50%) rotate(45deg); border-radius: 1.5px; background: #fff5d2; border: 1px solid #e8c35a; box-shadow: 0 0 6px rgba(255, 234, 162, 0.85); }
.cam-note--hold.is-hand-right .cam-hold-ribbon { border-color: rgba(220, 247, 238, 0.78); background: linear-gradient(180deg, rgba(220, 247, 238, 0.34), rgba(125, 196, 174, 0.9) 72%, rgba(226, 250, 242, 0.95)); box-shadow: 0 0 10px rgba(125, 196, 174, 0.54); }
.cam-note--hold.is-hand-right .cam-hold-ribbon::before { background: #eafbf4; border-color: #7dc4ae; box-shadow: 0 0 6px rgba(154, 224, 200, 0.85); }
.cam-hold-ribbon.is-empty { opacity: 0 !important; border-width: 0; }
.cam-hold-ribbon.is-empty::before { display: none; }
.cam-note--hold.is-holding .cam-hold-ribbon, .cam-note--hold.is-holding .cam-note-pearl { border-color: #ffffff; box-shadow: 0 0 18px rgba(255, 240, 178, 0.95), 0 0 14px rgba(158, 232, 208, 0.85); }
.cam-hit-burst { position: absolute; top: 80%; left: 50%; width: 56px; height: 56px; z-index: 7; pointer-events: none; border-radius: 50%; transform: translate(-50%, -50%); animation: camBurst 260ms ease-out forwards; }
.cam-hit-burst.is-perfect { border: 2px solid #ffe792; background: radial-gradient(circle, rgba(255, 242, 186, 0.62), transparent 70%); box-shadow: 0 0 18px rgba(255, 224, 118, 0.95); }
.cam-hit-burst.is-good { border: 2px solid #96dec6; background: radial-gradient(circle, rgba(180, 242, 220, 0.56), transparent 70%); box-shadow: 0 0 16px rgba(125, 196, 174, 0.9); }
@keyframes camBurst { 0% { opacity: 1; transform: translate(-50%, -50%) scale(0.75); } 100% { opacity: 0; transform: translate(-50%, -50%) scale(1.48); } }
.cam-hit-pad { position: absolute; top: 80%; left: 50%; transform: translate(-50%, -50%); z-index: 4; display: flex; align-items: center; justify-content: center; width: 50px; height: 50px; aspect-ratio: 1; padding: 0; border: 0; border-radius: 50%; overflow: visible; cursor: pointer; background-color: rgba(16, 12, 9, 0.78); background-image: var(--cam-receptor-art); background-size: contain; background-repeat: no-repeat; background-position: center; color: #fae3a4; box-shadow: 0 0 6px rgba(232, 195, 90, 0.42); transition: transform 70ms ease, box-shadow 70ms ease, background-color 70ms ease; }
.cam-hit-pad.is-hand-right { color: #ccefe3; box-shadow: 0 0 6px rgba(125, 196, 174, 0.42); }
.cam-lane.is-pressed .cam-hit-pad { transform: translate(-50%, -50%) scale(0.94); background-color: rgba(68, 49, 18, 0.88); color: #fff8dc; filter: brightness(1.24); box-shadow: 0 0 12px rgba(255, 232, 148, 0.92); }
.cam-lane.is-hand-right.is-pressed .cam-hit-pad { background-color: rgba(24, 58, 48, 0.88); color: #f0fff9; filter: brightness(1.22); box-shadow: 0 0 12px rgba(144, 224, 198, 0.9); }
.cam-pad-key { font-family: var(--hk-font-display); font-size: 18px; font-weight: 400; line-height: 1; text-shadow: 0 1px 4px rgba(0, 0, 0, 0.95); }
.cam-pad-name { position: absolute; top: calc(100% + 5px); left: 50%; transform: translateX(-50%); white-space: nowrap; font-size: 11px; font-weight: 600; letter-spacing: 0.03em; color: #d6c096; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95); pointer-events: none; }
.cam-hit-pad.is-hand-right .cam-pad-name { color: #b4d8cb; }
.cam-ready-banner { position: absolute; top: 46%; left: 50%; transform: translate(-50%, -50%); z-index: 9; width: min(560px, 90%); padding: 13px 18px; border-radius: 6px; border: 1.5px solid rgba(226, 188, 102, 0.62); background: linear-gradient(165deg, rgba(24, 18, 13, 0.95), rgba(14, 10, 8, 0.96)); box-shadow: 0 12px 30px rgba(0, 0, 0, 0.68), inset 0 0 0 1px rgba(255, 236, 182, 0.14); display: flex; flex-direction: column; align-items: center; text-align: center; gap: 7px; }
.cam-ready-actions { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; }
.cam-start-hint { font-size: 10.5px; color: #9ad8c3; letter-spacing: 0.04em; }
</style>
