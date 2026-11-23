<script setup lang="ts">
// Read-only HUD projecting player vitals, progression pools, and active enemy target.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'

interface Props {
  playerDisplayName: string
  hp: number
  maxHp: number
  mp: number
  maxMp: number
  ward: number
  earthArmor: number
  alive: boolean
  isInCombat: boolean
  isResting: boolean
  combatExp: number
  insightPool: number
  stamina: number
  staminaMax: number
  chuThienRemainderSeconds: number
  selectedTarget: WorldActorVisualState | null
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'respawn'): void }>()
const { t } = useI18n()

function pct(value: number, max: number): string {
  if (max <= 0) return '0%'
  const clamped = Math.max(0, Math.min(100, (value / max) * 100))
  return `${clamped.toFixed(1)}%`
}

const hpWidth = computed(() => pct(props.hp, props.maxHp))
const mpWidth = computed(() => pct(props.mp, props.maxMp))
const staminaWidth = computed(() => pct(props.stamina, props.staminaMax))
const chuThienWidth = computed(() => pct(props.chuThienRemainderSeconds, 60))
const targetHpWidth = computed(() =>
  props.selectedTarget ? pct(props.selectedTarget.hp, props.selectedTarget.maxHp) : '0%',
)
</script>

<template>
  <aside class="vitals-overlay" data-testid="hud-combat-vitals">
    <section class="vitals-card player-card">
      <header class="card-head">
        <span class="actor-name">{{ playerDisplayName || t('app.title') }}</span>
        <span v-if="!alive" class="badge badge-danger">{{ t('hud.fallen') }}</span>
        <span v-else-if="isResting" class="badge badge-rest">{{ t('hud.resting') }}</span>
        <span v-else-if="isInCombat" class="badge badge-combat">{{ t('hud.inCombat') }}</span>
      </header>

      <div class="bar-row">
        <div class="bar-label">
          <span>{{ t('hud.hpLabel') }}</span>
          <span>{{ Math.ceil(hp) }} / {{ Math.ceil(maxHp) }}</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill hp-fill" :style="{ width: hpWidth }"></div>
        </div>
      </div>

      <div class="bar-row">
        <div class="bar-label">
          <span>{{ t('hud.mpLabel') }}</span>
          <span>{{ Math.floor(mp) }} / {{ Math.floor(maxMp) }}</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill mp-fill" :style="{ width: mpWidth }"></div>
        </div>
      </div>

      <div class="bar-row">
        <div class="bar-label">
          <span>{{ t('hud.staminaLabel') }}</span>
          <span>{{ Math.floor(stamina) }} / {{ Math.floor(staminaMax) }}</span>
        </div>
        <div class="bar-track bar-thin">
          <div class="bar-fill stamina-fill" :style="{ width: staminaWidth }"></div>
        </div>
      </div>

      <div class="metrics-grid">
        <span v-if="ward > 0" class="metric-pill">
          {{ t('hud.wardLabel') }}: {{ Math.ceil(ward) }}
        </span>
        <span v-if="earthArmor > 0" class="metric-pill">
          {{ t('hud.earthArmorLabel') }}: {{ Math.ceil(earthArmor) }}
        </span>
        <span class="metric-pill">
          {{ t('hud.insightLabel') }}: {{ Math.floor(insightPool) }}
        </span>
        <span class="metric-pill">
          {{ t('hud.combatExpLabel') }}: {{ Math.floor(combatExp) }}
        </span>
      </div>

      <div class="bar-row">
        <div class="bar-label">
          <span>{{ t('hud.chuThienLabel') }}</span>
          <span>{{ Math.floor(chuThienRemainderSeconds) }} / 60</span>
        </div>
        <div class="bar-track bar-thin">
          <div class="bar-fill cycle-fill" :style="{ width: chuThienWidth }"></div>
        </div>
      </div>

      <button
        v-if="!alive"
        type="button"
        class="respawn-btn"
        data-testid="btn-respawn"
        @click="emit('respawn')"
      >
        {{ t('hud.respawnAction') }}
      </button>
    </section>

    <section v-if="selectedTarget" class="vitals-card target-card" data-testid="hud-target-frame">
      <header class="card-head">
        <span class="actor-name">{{ selectedTarget.displayName }}</span>
        <span v-if="!selectedTarget.alive" class="badge badge-danger">
          {{ t('hud.targetFallen') }}
        </span>
      </header>
      <div class="bar-row">
        <div class="bar-label">
          <span>{{ t('hud.targetTitle') }}</span>
          <span>{{ Math.ceil(selectedTarget.hp) }} / {{ Math.ceil(selectedTarget.maxHp) }}</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill enemy-fill" :style="{ width: targetHpWidth }"></div>
        </div>
      </div>
      <div v-if="selectedTarget.activeSeals.length > 0" class="seals-row">
        <span class="seals-heading">{{ t('hud.sealsLabel') }}:</span>
        <span
          v-for="seal in selectedTarget.activeSeals"
          :key="seal.element"
          class="seal-badge"
          :data-element="seal.element"
        >
          {{ t(`elements.${seal.element}`) }} x{{ seal.stacks }}
        </span>
      </div>
    </section>
  </aside>
</template>

<style scoped>
.vitals-overlay {
  position: absolute;
  top: 12px;
  left: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
  z-index: 10;
}

.vitals-card {
  width: 248px;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid #39483e;
  background: rgba(18, 24, 21, 0.88);
  color: #e9dec8;
  font-size: 12px;
  pointer-events: auto;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.actor-name {
  font-weight: 600;
  color: #f0d48a;
}

.badge {
  padding: 1px 6px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 600;
}

.badge-combat {
  background: #612622;
  color: #ffb8ad;
}

.badge-rest {
  background: #224b3a;
  color: #9df0c6;
}

.badge-danger {
  background: #5b1d1d;
  color: #ffc2c2;
}

.bar-row {
  margin-bottom: 5px;
}

.bar-label {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: #b7c2b9;
  margin-bottom: 2px;
}

.bar-track {
  height: 7px;
  border-radius: 4px;
  background: #0d1210;
  overflow: hidden;
  border: 1px solid #2a342e;
}

.bar-thin {
  height: 5px;
}

.bar-fill {
  height: 100%;
  transition: width 0.08s linear;
}

.hp-fill {
  background: linear-gradient(90deg, #b83a34, #df5c52);
}

.mp-fill {
  background: linear-gradient(90deg, #2d6fa8, #57a9e6);
}

.stamina-fill {
  background: linear-gradient(90deg, #3b8059, #69c78f);
}

.cycle-fill {
  background: linear-gradient(90deg, #a68236, #e5bf69);
}

.enemy-fill {
  background: linear-gradient(90deg, #9f2d2d, #e05348);
}

.metrics-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 6px 0;
}

.metric-pill {
  padding: 2px 6px;
  border-radius: 3px;
  background: #1a231e;
  border: 1px solid #324037;
  font-size: 11px;
}

.seals-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
}

.seals-heading {
  font-size: 11px;
  color: #b7c2b9;
}

.seal-badge {
  padding: 1px 5px;
  border-radius: 3px;
  background: #27322c;
  border: 1px solid #6b8473;
  font-size: 10px;
  color: #f4d88c;
}

.respawn-btn {
  margin-top: 6px;
  width: 100%;
  padding: 5px 8px;
  border-radius: 4px;
  border: 1px solid #b58d46;
  background: #352915;
  color: #f6dd9c;
  cursor: pointer;
  font-weight: 600;
}
</style>
