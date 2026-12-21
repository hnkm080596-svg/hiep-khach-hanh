<script setup lang="ts">
// Floating horizontal Wuxia defeat banner docked away from the fallen 3D hero silhouette.
// Sole owner of data-testid="btn-respawn" to keep Playwright strict mode clean across E2E suites.
import { computed } from 'vue'
import { getActivePinia } from 'pinia'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import { useWorldHudStore } from '@/stores/worldHudStore'

const props = withDefaults(
  defineProps<{
    visible: boolean
    topDocked?: boolean
    currentZoneId: string
    convoyLocked?: boolean
    reasonKey?: string | null
  }>(),
  {
    topDocked: false,
    convoyLocked: false,
    reasonKey: null,
  },
)

const emit = defineEmits<{
  (e: 'respawn'): void
}>()

const { t, te } = useI18n()
const hudStore = getActivePinia() ? useWorldHudStore() : null

const effectiveSubtitle = computed(() => {
  const key = props.reasonKey ?? hudStore?.scriptedDefeatReasonKey ?? null
  if (key && te(key)) return t(key)
  return t('combat.defeatDock.subtitle')
})
</script>

<template>
  <div
    v-if="visible"
    class="world-player-defeat-backdrop"
    :class="{ 'world-player-defeat-backdrop--top': topDocked }"
    role="region"
    :aria-label="t('combat.defeatDock.title')"
    data-testid="world-player-defeat-dock"
  >
    <section class="world-player-defeat-card">
      <div class="world-player-defeat-card__info">
        <div class="world-player-defeat-card__header">
          <span class="world-player-defeat-card__badge">{{ t('combat.defeatDock.badge') }}</span>
          <h3 class="world-player-defeat-card__title">{{ t('combat.defeatDock.title') }}</h3>
        </div>
        <p class="world-player-defeat-card__desc" data-testid="world-player-defeat-reason">{{ effectiveSubtitle }}</p>
      </div>

      <div class="world-player-defeat-card__actions">
        <WuxiaActionButton
          :danger="true"
          :filter-art="false"
          class="world-player-defeat-card__btn"
          data-testid="btn-respawn"
          @click="emit('respawn')"
        >
          {{ t('combat.defeatDock.respawnBtn') }}
        </WuxiaActionButton>
      </div>
    </section>
  </div>
</template>

<style scoped>
.world-player-defeat-backdrop {
  position: absolute;
  left: 50%;
  bottom: 108px;
  transform: translateX(-50%);
  z-index: 64;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  pointer-events: none;
}

.world-player-defeat-backdrop--top {
  bottom: auto;
  top: 92px;
}

.world-player-defeat-card {
  width: min(620px, calc(100vw - 48px));
  padding: 14px 20px;
  border-radius: 12px;
  background: linear-gradient(180deg, rgba(251, 243, 228, 0.98) 0%, rgba(241, 223, 193, 0.98) 100%);
  border: 2px solid #c8963e;
  box-shadow:
    0 14px 34px rgba(0, 0, 0, 0.62),
    inset 0 0 0 1.5px rgba(139, 38, 29, 0.22);
  color: #2c1d10;
  text-align: left;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  pointer-events: auto;
}

.world-player-defeat-card__info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1;
}

.world-player-defeat-card__header {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.world-player-defeat-card__badge {
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(139, 38, 29, 0.14);
  border: 1px solid rgba(139, 38, 29, 0.38);
  color: #8b261d;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.1em;
}

.world-player-defeat-card__title {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
  color: #4a1812;
  letter-spacing: 0.02em;
}

.world-player-defeat-card__desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.4;
  color: #4e3824;
}

.world-player-defeat-card__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.world-player-defeat-card__btn {
  white-space: nowrap;
  font-size: 13px;
}
</style>
