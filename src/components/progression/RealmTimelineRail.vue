<script setup lang="ts">
// Horizontal 4-Major-Realm golden milestone rail (v3.1.1): Hau Thien -> Tien Thien -> Tong Su -> Dai Tong Su.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { LIVE_REALM_IDS, type RealmId } from '@/core/foundation/realm'
import { wuxiaRealmArtUrl } from '@/ui/wuxiaChrome'

const props = defineProps<{
  currentRealmId: RealmId
  selectedRealmId: RealmId
}>()

const emit = defineEmits<{
  (e: 'select', realmId: RealmId): void
}>()

const { t } = useI18n()
const SPACING = 148
const WIDEN = 56

const currentIdx = computed(() => {
  const idx = (LIVE_REALM_IDS as readonly string[]).indexOf(props.currentRealmId)
  return idx >= 0 ? idx : 0
})

const selectedIdx = computed(() => {
  const idx = (LIVE_REALM_IDS as readonly string[]).indexOf(props.selectedRealmId)
  return idx >= 0 ? idx : currentIdx.value
})

const realms = computed(() =>
  LIVE_REALM_IDS.map((realmId, idx) => {
    const shift = idx < selectedIdx.value ? -WIDEN : idx > selectedIdx.value ? WIDEN : 0
    return {
      realmId,
      idx,
      left: idx * SPACING + shift,
      locked: idx > currentIdx.value,
      status:
        idx < currentIdx.value
          ? t('realm.nodes.unlocked')
          : idx === currentIdx.value
            ? t('realm.nodes.current')
            : t('realm.nodes.locked'),
    }
  }),
)

const trackX = computed(() => `calc(50% - ${selectedIdx.value * SPACING}px)`)
const focusX = computed(() => `${selectedIdx.value * SPACING}px`)
const landscapeArt = (idx: number) => wuxiaRealmArtUrl(`landscape-${(idx % 3) + 1}-v1.png`)
</script>

<template>
  <div
    class="realm-track"
    :style="{ transform: `translateX(${trackX})`, '--focus-x': focusX }"
    role="listbox"
    aria-orientation="horizontal"
    :aria-label="t('hud.m2.realm')"
  >
    <slot />
    <span class="realm-rail-pulse" :key="`pulse-${selectedRealmId}`" aria-hidden="true" />
    <button
      v-for="row in realms"
      :key="row.realmId"
      type="button"
      class="realm-milestone"
      :class="{ locked: row.locked, hidden: row.realmId === selectedRealmId }"
      :style="{ left: `${row.left}px` }"
      :data-testid="`realm-major-node-${row.realmId}`"
      :aria-selected="row.realmId === selectedRealmId"
      role="option"
      @click="emit('select', row.realmId)"
    >
      <img :src="landscapeArt(row.idx)" alt="" />
      <b>{{ t(`realms.${row.realmId}`) }}</b>
      <span>{{ row.status }}</span>
    </button>
  </div>
</template>

<style scoped>
.realm-track {
  position: absolute;
  left: 0;
  top: 124px;
  width: 100%;
  height: 150px;
  transition: transform 640ms cubic-bezier(0.25, 0.7, 0.2, 1);
  will-change: transform;
}

.realm-track::before {
  content: '';
  position: absolute;
  left: -4000px;
  right: -4000px;
  top: 48px;
  height: 4px;
  background: linear-gradient(#d4b264, #79532d, #dfc689);
}

.realm-rail-pulse {
  position: absolute;
  left: var(--focus-x, 50%);
  top: 50px;
  width: 16px;
  height: 16px;
  margin-left: -8px;
  margin-top: -8px;
  border-radius: 50%;
  background: radial-gradient(circle, #fff3c9 0%, #e8c96f 45%, transparent 72%);
  box-shadow: 0 0 22px 9px #f0d98aa8;
  opacity: 0;
  pointer-events: none;
  animation: realm-rail-pop 850ms ease-out 380ms forwards;
}

@keyframes realm-rail-pop {
  0% { opacity: 0; transform: scale(0.2); }
  35% { opacity: 1; transform: scale(2.4); }
  100% { opacity: 0; transform: scale(4); }
}

.realm-milestone {
  position: absolute;
  width: 122px;
  margin-left: -61px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  border: 0;
  background: none;
  padding: 0;
  font: inherit;
  color: #392c1d;
  cursor: pointer;
  transition: opacity 280ms, filter 450ms;
}

.realm-milestone img {
  width: 100px;
  height: 100px;
  object-fit: contain;
}

.realm-milestone b {
  font-size: 18px;
  font-weight: 700;
}

.realm-milestone span {
  font-size: 12.5px;
  background: #24241c;
  color: #ebd6a6;
  border: 1px solid #a48142;
  padding: 2px 12px;
  white-space: nowrap;
}

.realm-milestone.locked img {
  filter: grayscale(1);
  opacity: 0.7;
}

.realm-milestone.hidden {
  opacity: 0;
  pointer-events: none;
  visibility: hidden;
}

@media (prefers-reduced-motion: reduce) {
  .realm-track, .realm-milestone, .realm-rail-pulse { transition: none; animation: none; }
}
</style>
