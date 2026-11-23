<script setup lang="ts">
// Consumables pantry for 0-Stamina rations, Mind-Clearing Tea, and Fine Wine (with Xuat Gia alcohol warning).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import type { ProfessionEconomySlice } from '@/core/contracts/professionEconomy'
import type { M4ActionCommand } from '@/core/orchestration/SessionM4Actions'
import { PROFESSION_CONSUMABLES } from '@/data/professions/wuXingProfessionCatalog'

interface Props {
  equipment: EquipmentSlice
  economy: ProfessionEconomySlice
  m4NowMs: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M4ActionCommand): void }>()
const { t } = useI18n()

const activeBuffs = computed(() =>
  props.economy.activeConsumableBuffs.filter((b) => props.m4NowMs < b.expiresAtMs),
)
</script>

<template>
  <section class="card">
    <h3>{{ t('professions.consumablesTitle') }}</h3>
    <div v-if="activeBuffs.length > 0" class="pill-row">
      <span v-for="buff in activeBuffs" :key="buff.consumableId" class="buff-pill">
        {{ t(buff.nameKey) }} ({{ Math.max(0, Math.ceil((buff.expiresAtMs - m4NowMs) / 1000)) }}s)
      </span>
    </div>
    <div class="consumable-list">
      <article
        v-for="item in PROFESSION_CONSUMABLES"
        :key="item.consumableId"
        class="consumable-row"
      >
        <div>
          <strong>{{ t(item.nameKey) }}</strong>
          <span v-if="item.isAlcohol" class="alcohol-badge">{{ t('professions.alcoholTag') }}</span>
          <span class="meta">
            {{ t('professions.ownedQty', { qty: equipment.materials[item.consumableId] ?? 0 }) }}
            | +{{ item.insightGain }} {{ t('hud.insightLabel') }}
            | {{ item.durationSeconds }}s
          </span>
        </div>
        <button
          type="button"
          class="act-btn"
          :disabled="(equipment.materials[item.consumableId] ?? 0) < 1"
          :data-testid="`btn-consume-${item.consumableId}`"
          @click="emit('action', { kind: 'profession_consume', consumableId: item.consumableId })"
        >
          {{ t('professions.consumeBtn') }}
        </button>
      </article>
    </div>
  </section>
</template>

<style scoped>
.card {
  padding: 9px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.card h3 {
  margin: 0;
  font-size: 13px;
  color: #e6c678;
}
.pill-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: 11px;
}
.buff-pill {
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid #6b9664;
  background: #121a15;
  color: #cde8c7;
}
.alcohol-badge {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid #965743;
  background: #381d17;
  color: #f4b7a7;
  font-size: 10px;
}
.meta {
  font-size: 11px;
  color: #a9bdb0;
}
.consumable-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.consumable-row {
  padding: 7px;
  border: 1px solid #2b3a31;
  border-radius: 5px;
  background: #111814;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.act-btn {
  padding: 3px 8px;
  border: 1px solid #485e4f;
  border-radius: 4px;
  background: #1f2b24;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
.act-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
