<script setup lang="ts">
// 7-slot equipment manager, Cross-Tier Set resonances, 100-slot bag, and 10 Wu Xing Gems.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  EQUIPMENT_BAG_SOFT_CAP,
  EQUIPMENT_OVERFLOW_CAP,
  EQUIPMENT_SLOT_IDS,
  MAX_SLOT_ENHANCE_LEVEL,
  type EquipmentItemInstance,
  type EquipmentSetDef,
  type EquipmentSlice,
  type EquipmentSlotId,
  type WuXingGemDef,
} from '@/core/contracts/equipment'

interface Props {
  equipment: EquipmentSlice
  setDefs: readonly EquipmentSetDef[]
  gemDefs: readonly WuXingGemDef[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'enhanceSlot', slotId: EquipmentSlotId): void
  (e: 'unequipSlot', slotId: EquipmentSlotId): void
  (e: 'equipItem', instanceId: string): void
  (e: 'washItem', instanceId: string): void
  (e: 'refineItem', instanceId: string): void
  (e: 'dissolveItem', instanceId: string): void
  (e: 'socketSlotGem', slotId: EquipmentSlotId, gemId: string): void
  (e: 'unsocketSlotGem', slotId: EquipmentSlotId): void
}>()

const { t } = useI18n()
const selectedGemId = ref<string>('')

const gemDefById = computed(() => {
  const map = new Map<string, WuXingGemDef>()
  for (const gem of props.gemDefs) map.set(gem.gemId, gem)
  return map
})

const equippedSetCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const slotId of EQUIPMENT_SLOT_IDS) {
    const item = props.equipment.equipped[slotId]
    if (item?.setId) {
      counts.set(item.setId, (counts.get(item.setId) ?? 0) + 1)
    }
  }
  return counts
})

const activeSetRows = computed(() =>
  props.setDefs
    .map((def) => ({ def, count: equippedSetCounts.value.get(def.setId) ?? 0 }))
    .filter((entry) => entry.count > 0),
)

const availableGemsToSocket = computed(() =>
  props.gemDefs.filter((gem) => (props.equipment.ownedGems[gem.gemId] ?? 0) > 0),
)

function getEquippedItem(slotId: EquipmentSlotId): EquipmentItemInstance | undefined {
  return props.equipment.equipped[slotId]
}
</script>

<template>
  <section class="eq-panel" data-testid="equipment-panel">
    <header class="eq-header">
      <h2>{{ t('equipment.title') }}</h2>
      <span class="silver-pill">
        {{ t('equipment.silverLabel', { silver: Math.floor(equipment.silver) }) }}
      </span>
    </header>

    <div class="eq-grid">
      <article class="card">
        <h3>{{ t('equipment.slotsTitle') }}</h3>
        <div class="slot-list">
          <div v-for="slotId in EQUIPMENT_SLOT_IDS" :key="slotId" class="slot-row">
            <div class="slot-info">
              <strong>
                {{ t(`equipment.slots.${slotId}`) }}
                {{ t('equipment.enhanceLevel', { level: equipment.slotEnhanceLevels[slotId] }) }}
              </strong>
              <span v-if="getEquippedItem(slotId)" class="item-name">
                {{ t(getEquippedItem(slotId)!.nameKey) }}
              </span>
              <span v-if="getEquippedItem(slotId)?.socketedGemId" class="shield-pill">
                {{
                  t('equipment.socketedGemBadge', {
                    gem: gemDefById.get(getEquippedItem(slotId)!.socketedGemId!)
                      ? t(gemDefById.get(getEquippedItem(slotId)!.socketedGemId!)!.nameKey)
                      : getEquippedItem(slotId)!.socketedGemId,
                  })
                }}
              </span>
              <span v-if="slotId === 'mount'" class="meta">{{ t('equipment.mountNoGemHint') }}</span>
            </div>
            <div class="btn-group">
              <button
                type="button"
                class="action-btn"
                :disabled="equipment.slotEnhanceLevels[slotId] >= MAX_SLOT_ENHANCE_LEVEL"
                :data-testid="`btn-enhance-${slotId}`"
                @click="emit('enhanceSlot', slotId)"
              >
                {{ t('equipment.enhanceBtn') }}
              </button>
              <button
                v-if="getEquippedItem(slotId) && selectedGemId && slotId !== 'mount'"
                type="button"
                class="action-btn"
                :data-testid="`btn-socket-${slotId}`"
                @click="emit('socketSlotGem', slotId, selectedGemId)"
              >
                {{ t('equipment.socketGemBtn') }}
              </button>
              <button
                v-if="getEquippedItem(slotId)?.socketedGemId && slotId !== 'mount'"
                type="button"
                class="action-btn"
                :data-testid="`btn-unsocket-${slotId}`"
                @click="emit('unsocketSlotGem', slotId)"
              >
                {{ t('equipment.unsocketGemBtn') }}
              </button>
              <button
                v-if="getEquippedItem(slotId)"
                type="button"
                class="action-btn"
                @click="emit('unequipSlot', slotId)"
              >
                {{ t('equipment.unequipBtn') }}
              </button>
            </div>
          </div>
        </div>

        <div class="sets-box">
          <h3>{{ t('equipment.setsTitle') }}</h3>
          <div v-for="row in activeSetRows" :key="row.def.setId" class="set-row">
            <div class="row-between">
              <strong>{{ t(row.def.nameKey) }}</strong>
              <span>{{ t('equipment.setProgress', { count: row.count }) }}</span>
            </div>
            <div class="bonus-pills">
              <span
                v-for="bonus in row.def.bonuses"
                :key="bonus.effectId"
                class="bonus-pill"
                :class="{ 'is-active': row.count >= bonus.threshold }"
              >
                [{{ bonus.threshold }}] {{ t(bonus.descriptionKey) }}
                ({{ t('equipment.activeInSeconds', { cd: bonus.cooldownSec, dur: bonus.durationSec }) }})
              </span>
            </div>
          </div>
        </div>
      </article>

      <article class="card">
        <div class="row-between">
          <h3>
            {{
              t('equipment.bagTitle', {
                used: equipment.bag.length,
                soft: EQUIPMENT_BAG_SOFT_CAP,
              })
            }}
          </h3>
          <span v-if="equipment.overflowQueue.length > 0" class="meta">
            {{
              t('equipment.overflowTitle', {
                used: equipment.overflowQueue.length,
                cap: EQUIPMENT_OVERFLOW_CAP,
              })
            }}
          </span>
        </div>

        <div class="gem-selector" v-if="availableGemsToSocket.length > 0">
          <select v-model="selectedGemId" class="gem-select">
            <option value="">{{ t('equipment.gemsTitle') }}</option>
            <option v-for="gem in availableGemsToSocket" :key="gem.gemId" :value="gem.gemId">
              {{ t(gem.nameKey) }} ({{ equipment.ownedGems[gem.gemId] }})
            </option>
          </select>
        </div>

        <div class="bag-list">
          <div v-for="item in equipment.bag" :key="item.instanceId" class="bag-row">
            <div>
              <strong>{{ t(item.nameKey) }}</strong>
              <span class="meta">
                | {{ t(`equipment.slots.${item.slotId}`) }}
                | {{ t(`equipment.origins.${item.origin}`) }}
              </span>
              <span v-if="item.isSetPieceProtected" class="shield-pill">
                {{ t('equipment.setProtectedBadge') }}
              </span>
            </div>
            <div class="btn-group">
              <button type="button" class="action-btn" @click="emit('equipItem', item.instanceId)">
                {{ t('equipment.equipBtn') }}
              </button>
              <button type="button" class="action-btn" @click="emit('washItem', item.instanceId)">
                {{ t('equipment.washBtn') }}
              </button>
              <button type="button" class="action-btn" @click="emit('refineItem', item.instanceId)">
                {{ t('equipment.refineBtn') }}
              </button>
              <button
                type="button"
                class="action-btn"
                :disabled="item.isSetPieceProtected"
                @click="emit('dissolveItem', item.instanceId)"
              >
                {{ t('equipment.dissolveBtn') }}
              </button>
            </div>
          </div>
        </div>

        <div class="gems-box">
          <h3>{{ t('equipment.gemsTitle') }}</h3>
          <div class="gem-grid">
            <div v-for="gem in gemDefs" :key="gem.gemId" class="gem-card">
              <div class="row-between">
                <strong>{{ t(gem.nameKey) }}</strong>
                <span class="meta">{{ t('equipment.ownedCount', { count: equipment.ownedGems[gem.gemId] ?? 0 }) }}</span>
              </div>
              <p class="meta">{{ t('equipment.forgeEffectLabel') }} {{ t(gem.forgeEffect.descriptionKey) }}</p>
            </div>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.eq-panel {
  color: #efe5cf;
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.eq-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid #39483e;
  padding-bottom: 6px;
}
.eq-header h2,
.card h3 {
  margin: 0;
  font-size: 14px;
  color: #f0d285;
}
.eq-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.card {
  padding: 10px;
  border-radius: 6px;
  border: 1px solid #35443a;
  background: #18201b;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.slot-list,
.bag-list,
.gem-grid {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.slot-row,
.bag-row,
.set-row,
.gem-card {
  padding: 5px 8px;
  border-radius: 4px;
  border: 1px solid #2e3b33;
  background: #1d2621;
}
.slot-row,
.row-between {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}
.slot-info {
  display: flex;
  flex-direction: column;
}
.btn-group,
.bonus-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}
.action-btn {
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid #7f6b3e;
  background: #2b2416;
  color: #f6dd9c;
  cursor: pointer;
}
.action-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.silver-pill,
.shield-pill,
.bonus-pill {
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid #485b4f;
  background: #222e27;
  font-size: 11px;
}
.bonus-pill.is-active {
  border-color: #82e0aa;
  color: #a9f5cb;
}
.gem-select {
  width: 100%;
  padding: 4px 6px;
  background: #141b17;
  color: #efe5cf;
  border: 1px solid #45594c;
  border-radius: 4px;
}
.item-name {
  color: #a9f5cb;
  font-size: 11px;
}
.meta {
  margin: 0;
  font-size: 11px;
  color: #9cb0a1;
}
</style>
