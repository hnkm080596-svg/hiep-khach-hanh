<script setup lang="ts">
// Bottom Wuxia action bar projecting 4 active skill slots, rest toggle, auto-combat, save, and audio controls.
import { useI18n } from 'vue-i18n'
import type { SkillSlotId } from '@/core/contracts/combat'
import type { WorldSkillSlotHudState } from '@/core/contracts/worldRuntime'

interface Props {
  skillSlots: readonly WorldSkillSlotHudState[]
  isResting: boolean
  autoCombatEnabled: boolean
  savedVisible: boolean
  audioMuted: boolean
  collisionDebugVisible: boolean
}

defineProps<Props>()

const emit = defineEmits<{
  (e: 'castSkill', slotId: SkillSlotId): void
  (e: 'toggleRest'): void
  (e: 'toggleAutoCombat'): void
  (e: 'saveNow'): void
  (e: 'toggleMute'): void
  (e: 'toggleCollisionDebug'): void
}>()

const { t } = useI18n()
</script>

<template>
  <footer class="skillbar-overlay" data-testid="hud-skill-bar">
    <div class="skillbar-panel">
      <div class="skill-slots">
        <button
          v-for="slot in skillSlots"
          :key="slot.slotId"
          type="button"
          class="skill-btn"
          :class="{ 'is-cooling': !slot.isReady && !slot.isPassive, 'is-locked': Boolean(slot.locked), 'is-passive': Boolean(slot.isPassive) }"
          :disabled="Boolean(slot.locked || slot.isPassive)"
          :data-locked="slot.locked ? 'true' : 'false'"
          :data-passive="slot.isPassive ? 'true' : 'false'"
          :data-testid="`skill-slot-${slot.slotId}`"
          @click="emit('castSkill', slot.slotId)"
        >
          <span class="skill-key">[{{ slot.keyLabel }}]</span>
          <span class="skill-name">{{ slot.locked ? t('hud.skillSlotLockedHint') : t(slot.nameKey) }}</span>
          <span class="skill-meta">
            <template v-if="slot.locked">
              <span>{{ t('combat.callout.slotLocked') }}</span>
            </template>
            <template v-else-if="slot.isPassive">
              <span class="passive-pill">{{ t('hud.skillSlotPassiveBadge') }}</span>
              <span>{{ t(`elements.${slot.element}`) }}</span>
            </template>
            <template v-else>
              <span>{{ t(`elements.${slot.element}`) }}</span>
              <span v-if="slot.mpCost > 0">
                {{ t('hud.mpCost', { cost: slot.mpCost }) }}
              </span>
            </template>
          </span>
          <span v-if="!slot.locked && !slot.isPassive && slot.remainingCooldownSec > 0.05" class="skill-cd">
            {{ t('hud.cooldownSec', { sec: slot.remainingCooldownSec.toFixed(1) }) }}
          </span>
        </button>
      </div>

      <div class="utility-actions">
        <button
          type="button"
          class="util-btn"
          :class="{ 'is-active': isResting }"
          data-testid="btn-toggle-rest"
          @click="emit('toggleRest')"
        >
          {{ t('hud.restToggle') }}
        </button>
        <button
          type="button"
          class="util-btn"
          :class="{ 'is-active': autoCombatEnabled }"
          data-testid="btn-toggle-auto"
          @click="emit('toggleAutoCombat')"
        >
          {{ t('hud.autoCombat') }}
        </button>
        <button
          type="button"
          class="util-btn"
          data-testid="btn-save-now"
          @click="emit('saveNow')"
        >
          {{ savedVisible ? t('hud.savedConfirm') : t('hud.saveNow') }}
        </button>
        <button
          type="button"
          class="util-btn"
          data-testid="btn-toggle-mute"
          @click="emit('toggleMute')"
        >
          {{ audioMuted ? t('hud.audioUnmute') : t('hud.audioMute') }}
        </button>
        <button
          type="button"
          class="util-btn"
          :class="{ 'is-active': collisionDebugVisible }"
          data-testid="btn-toggle-collision"
          @click="emit('toggleCollisionDebug')"
        >
          {{ t('hud.collisionDebug') }}
        </button>
      </div>

      <p class="controls-hint">{{ t('hud.controlsHint') }}</p>
    </div>
  </footer>
</template>

<style scoped>
.skillbar-overlay {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  pointer-events: none;
  z-index: 10;
}

.skillbar-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid #3c4b41;
  background: rgba(16, 22, 19, 0.9);
  pointer-events: auto;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
}

.skill-slots {
  display: flex;
  gap: 8px;
}

.skill-btn {
  position: relative;
  min-width: 126px;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid #526758;
  background: #1c2620;
  color: #efe5cf;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.skill-btn:hover {
  border-color: #d8b263;
}

.skill-btn.is-cooling {
  opacity: 0.68;
}

.skill-btn.is-locked {
  opacity: 0.45;
  border-style: dashed;
  border-color: #6b6456;
  cursor: not-allowed;
}

.skill-btn.is-passive {
  border-color: #d8a63c;
  background: linear-gradient(180deg, #2b2314 0%, #1c1914 100%);
  cursor: default;
}

.passive-pill {
  padding: 0 5px;
  border-radius: 3px;
  background: rgba(216, 166, 60, 0.22);
  color: #ffd875;
  font-weight: 700;
}

.skill-key {
  font-size: 10px;
  color: #d8b263;
  font-weight: 700;
}

.skill-name {
  font-size: 12px;
  font-weight: 600;
}

.skill-meta {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: #9cb0a1;
}

.skill-cd {
  position: absolute;
  top: 5px;
  right: 8px;
  font-size: 11px;
  font-weight: 700;
  color: #ffca7a;
}

.utility-actions {
  display: flex;
  gap: 6px;
}

.util-btn {
  padding: 4px 10px;
  border-radius: 4px;
  border: 1px solid #44564b;
  background: #19221d;
  color: #d9d0bb;
  font-size: 11px;
  cursor: pointer;
}

.util-btn.is-active {
  border-color: #8ad6a9;
  background: #214031;
  color: #aff5cd;
}

.controls-hint {
  margin: 0;
  font-size: 10px;
  color: #8c9c90;
}
</style>
