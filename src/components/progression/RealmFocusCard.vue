<script setup lang="ts">
// Centered Major Realm focus card riding the 4-realm golden rail (Phuong An 2: organic milestone seal, zero breakthrough gate).
import { computed, onBeforeUnmount, onDeactivated } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTooltip } from '@/composables/useTooltip'
import { LIVE_REALM_IDS, type RealmId } from '@/core/foundation/realm'
import type { WuxiaBuildFocus } from '@/core/stats/SelfCultivatedStats'
import {
  wuxiaLucCanSealUrl,
  wuxiaRealmArtUrl,
  type WuxiaLucCanStatKey,
  type WuxiaSealVisualState,
} from '@/ui/wuxiaChrome'

const LUC_CAN_ORDER: readonly WuxiaLucCanStatKey[] = [
  'tiLi',
  'shenFa',
  'genGu',
  'neiLi',
  'zhiJue',
  'jingJue',
]

const props = withDefaults(
  defineProps<{
    focusedRealmId: RealmId
    currentRealmId: RealmId
    buildFocus?: WuxiaBuildFocus
    lucCanValues?: Readonly<Record<WuxiaLucCanStatKey, number>>
  }>(),
  {
    buildFocus: 'balanced',
    lucCanValues: undefined,
  },
)

const { t } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()
const meditationUrl = wuxiaRealmArtUrl('meditation-v1.png')
const frameUrl = wuxiaRealmArtUrl('active-card-frame-v1.svg')

const currentIdx = computed(() => Math.max(0, (LIVE_REALM_IDS as readonly string[]).indexOf(props.currentRealmId)))
const focusedIdx = computed(() => Math.max(0, (LIVE_REALM_IDS as readonly string[]).indexOf(props.focusedRealmId)))
const isCurrent = computed(() => props.focusedRealmId === props.currentRealmId)
const isAchieved = computed(() => focusedIdx.value <= currentIdx.value)
const isLocked = computed(() => focusedIdx.value > currentIdx.value)

const sealBadgeText = computed(() => {
  if (isCurrent.value) return t('realm.focus.currentSeal')
  if (isAchieved.value) return t('realm.focus.achievedSeal')
  return t('realm.focus.horizonSeal')
})

const SEAL_THRESHOLDS_BY_REALM: Readonly<Record<string, { readonly normal: number; readonly active: number }>> = {
  postnatal: { normal: 15, active: 30 },
  innate: { normal: 15, active: 30 },
  grandmaster: { normal: 30, active: 75 },
  great_grandmaster: { normal: 75, active: 135 },
}

const lucCanSeals = computed(() => {
  const thresholds = SEAL_THRESHOLDS_BY_REALM[props.focusedRealmId] ?? { normal: 30, active: 75 }
  return LUC_CAN_ORDER.map((key) => {
    const val = Math.floor(props.lucCanValues?.[key] ?? 0)
    const state: WuxiaSealVisualState =
      val >= thresholds.active ? 'active' : val >= thresholds.normal ? 'normal' : 'dim'
    return {
      key,
      val,
      state,
      icon: wuxiaLucCanSealUrl(key, state),
    }
  })
})

function onHoverRoot(event: MouseEvent | FocusEvent, root: (typeof lucCanSeals.value)[number]): void {
  const statName = t(`v3.stats.${root.key}`)
  showTooltip(event.currentTarget as HTMLElement | null, {
    title: statName,
    badge: t(`realm.focus.rootStateBadge.${root.state}`),
    description: t(`realm.focus.rootStateDesc.${root.state}`, { stat: statName }),
  })
}

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <section
    class="realm-active-card"
    :class="{ 'realm-locked-view': isLocked }"
    :style="{ '--realm-card-frame': `url('${frameUrl}')` }"
    :aria-label="t(`realms.${focusedRealmId}`)"
    data-testid="realm-focus-card"
  >
    <h2>{{ t(`realms.${focusedRealmId}`) }}</h2>
    <p class="realm-stage-tag" data-testid="realm-seal-badge">
      {{ sealBadgeText }}
    </p>
    <div class="realm-meditation-wrap">
      <img class="realm-meditation" :src="meditationUrl" alt="" />
    </div>

    <div class="realm-seal-body">
      <p class="realm-verse">{{ t(`realm.focus.verses.${focusedRealmId}`) }}</p>
      <div v-if="isCurrent" class="realm-focus-badge" data-testid="realm-build-focus-tag">
        {{ t(`realm.appraisal.focusTags.${buildFocus}`) }}
      </div>
      <div class="realm-luccan-strip" data-testid="realm-luccan-seals">
        <button
          v-for="root in lucCanSeals"
          :key="root.key"
          type="button"
          class="realm-luccan-btn"
          :data-seal-state="root.state"
          :data-testid="`realm-luccan-seal-${root.key}`"
          :aria-label="`${t(`v3.stats.${root.key}`)} - ${t(`realm.focus.rootStateBadge.${root.state}`)}`"
          @mouseenter="onHoverRoot($event, root)"
          @focus="onHoverRoot($event, root)"
          @mouseleave="hideTooltip"
          @blur="hideTooltip"
        >
          <img :src="root.icon" :alt="t(`v3.stats.${root.key}`)" />
        </button>
      </div>
      <p class="realm-status-sub">
        {{ isLocked ? t('realm.focus.unclaimedHint') : t('realm.focus.inscribedHint') }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.realm-active-card {
  position: absolute;
  left: var(--focus-x, 50%);
  top: -116px;
  transform: translateX(-50%);
  width: 256px;
  height: 332px;
  padding: 12px 14px;
  background: #f4e7ce;
  border: 18px solid transparent;
  border-image-source: var(--realm-card-frame);
  border-image-slice: 24;
  border-image-width: 18px;
  border-image-repeat: stretch;
  box-shadow: 0 4px 12px rgba(83, 53, 22, 0.28);
  display: flex;
  flex-direction: column;
  gap: 6px;
  z-index: 2;
  animation: realm-morph 240ms cubic-bezier(0.25, 0.7, 0.2, 1) both;
  pointer-events: none;
  box-sizing: border-box;
}

.realm-active-card > * {
  pointer-events: auto;
  position: relative;
  z-index: 1;
}

.realm-active-card > .realm-meditation-wrap {
  position: absolute;
  inset: -11px;
  z-index: 0;
  margin: 0;
  pointer-events: none;
  overflow: hidden;
}

@keyframes realm-morph {
  from { opacity: 0; transform: translateX(-50%) scale(0.95); }
  to { opacity: 1; transform: translateX(-50%) scale(1); }
}

.realm-active-card h2 {
  font-size: 26px;
  text-align: center;
  margin: 0;
  font-weight: 800;
  color: #241708;
  text-shadow: 0 0 3px #f4e7ce, 0 0 8px #f4e7ce;
}

.realm-stage-tag {
  text-align: center;
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: #5b3f19;
  text-shadow: 0 0 3px #f4e7ce, 0 0 8px #f4e7ce;
}

.realm-meditation {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 26%;
  opacity: 0.58;
}

.realm-seal-body {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 8px 9px;
  border-radius: 5px;
  background: rgba(244, 231, 206, 0.88);
  border: 1px solid rgba(154, 118, 56, 0.45);
  text-align: center;
}

.realm-verse {
  margin: 0;
  font-size: 12px;
  line-height: 1.38;
  font-style: italic;
  color: #3c2912;
}

.realm-focus-badge {
  padding: 2px 10px;
  border-radius: 999px;
  background: linear-gradient(180deg, rgba(164, 120, 44, 0.2), rgba(122, 82, 24, 0.26));
  border: 1px solid rgba(132, 92, 34, 0.55);
  font-size: 11.5px;
  font-weight: 700;
  color: #5d3812;
}

.realm-luccan-strip {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 4px;
  width: 100%;
  margin-top: 2px;
  justify-items: center;
}

.realm-luccan-btn {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
  transition: transform 140ms ease;
}

.realm-luccan-btn img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
}

.realm-luccan-btn:hover,
.realm-luccan-btn:focus-visible {
  outline: none;
  transform: scale(1.1);
}

.realm-status-sub {
  margin: 1px 0 0;
  font-size: 11px;
  font-weight: 600;
  color: #5f4522;
}

.realm-locked-view .realm-meditation {
  filter: grayscale(0.8);
  opacity: 0.42;
}

@media (prefers-reduced-motion: reduce) {
  .realm-active-card { animation: none; }
}
</style>
