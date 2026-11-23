<script setup lang="ts">
// Three-slot Heart Method shell: Cultivation (immutable), Combat (delegated), Profession (weekly).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  HEART_METHOD_SLOT_KINDS,
  type CombatHeartMethodDef,
  type CultivationHeartMethodDef,
  type HeartMethodSlotKind,
  type ProfessionHeartMethodDef,
  type ProgressionSlice,
  type SharedPassiveDef,
} from '@/core/contracts/progression'
import type { RealmId } from '@/core/foundation/realm'
import HeartMethodCombatTab from './HeartMethodCombatTab.vue'

interface Props {
  progression: ProgressionSlice
  equippedCombatKitId: string
  playerRealmId: RealmId
  playerSectId: string | null
  insightPool: number
  projectedCombatExp: number
  professionExp: number
  offlineMaxHours: number
  cultivationDefs: readonly CultivationHeartMethodDef[]
  combatDefs: readonly CombatHeartMethodDef[]
  professionDefs: readonly ProfessionHeartMethodDef[]
  passiveDefs: readonly SharedPassiveDef[]
  professionCooldownDaysLeft: number
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'equipCultivation', id: string): void
  (e: 'equipCombat', id: string): void
  (e: 'upgradeCombatLevel'): void
  (e: 'upgradeNode', slotKind: 'combat' | 'profession', techniqueId: string, nodeId: string): void
  (e: 'respecNodes', slotKind: 'combat' | 'profession', techniqueId: string): void
  (e: 'togglePassive', passiveId: string): void
  (e: 'equipProfession', id: string): void
  (e: 'learnProfession', id: string): void
}>()

const { t } = useI18n()
const activeTab = ref<HeartMethodSlotKind>('combat')

const equippedCultivation = computed(() =>
  props.cultivationDefs.find((d) => d.id === props.progression.equippedHeartMethods.cultivationId),
)
const equippedProfession = computed(() =>
  props.progression.equippedHeartMethods.professionId
    ? props.professionDefs.find((d) => d.id === props.progression.equippedHeartMethods.professionId)
    : undefined,
)
const professionRecord = computed(() => {
  const id = props.progression.equippedHeartMethods.professionId
  if (!id) return { level: 1, nodeLevels: {} }
  return props.progression.professionTechniqueProgress[id] ?? { level: 1, nodeLevels: {} }
})

function isSectLocked(sectExclusive: boolean, requiredSectId: string | null): boolean {
  return sectExclusive && requiredSectId !== null && requiredSectId !== props.playerSectId
}

function getProfNodeLevel(nodeId: string): number {
  return professionRecord.value.nodeLevels[nodeId] ?? 0
}
</script>

<template>
  <section class="hm-panel" data-testid="heart-method-panel">
    <header class="hm-header">
      <h2>{{ t('heartMethods.panelTitle') }}</h2>
      <div class="hm-tabs" role="tablist">
        <button
          v-for="tab in HEART_METHOD_SLOT_KINDS"
          :key="tab"
          type="button"
          class="hm-tab"
          :class="{ 'is-active': activeTab === tab }"
          :data-testid="`hm-tab-${tab}`"
          @click="activeTab = tab"
        >
          {{ t(`heartMethods.${tab}Tab`) }}
        </button>
      </div>
    </header>

    <div v-if="activeTab === 'cultivation'" class="hm-body">
      <article v-if="equippedCultivation" class="hm-card">
        <div class="row-between">
          <strong>{{ t(equippedCultivation.nameKey) }}</strong>
          <span class="badge">{{ t('heartMethods.immutableBadge') }}</span>
        </div>
        <p class="desc">{{ t(equippedCultivation.descriptionKey) }}</p>
        <div class="stat-line">
          <span>{{ t('heartMethods.insightRate', { rate: equippedCultivation.insightPerSecond.toFixed(2) }) }}</span>
          <span>{{ t('heartMethods.offlinePreview', { hours: offlineMaxHours }) }}</span>
        </div>
        <span class="sub-title">{{ t('heartMethods.majorCycleBonus') }}</span>
        <div class="pill-wrap">
          <span class="pill">{{ t('stats.strength') }} +{{ equippedCultivation.nguCanBonusPerMajorChuThien.strength.toFixed(2) }}</span>
          <span class="pill">{{ t('stats.dexterity') }} +{{ equippedCultivation.nguCanBonusPerMajorChuThien.dexterity.toFixed(2) }}</span>
          <span class="pill">{{ t('stats.intelligence') }} +{{ equippedCultivation.nguCanBonusPerMajorChuThien.intelligence.toFixed(2) }}</span>
          <span class="pill">{{ t('stats.attunement') }} +{{ equippedCultivation.nguCanBonusPerMajorChuThien.attunement.toFixed(2) }}</span>
          <span class="pill">{{ t('stats.vitality') }} +{{ equippedCultivation.nguCanBonusPerMajorChuThien.vitality.toFixed(2) }}</span>
        </div>
      </article>

      <div class="hm-list">
        <article v-for="item in cultivationDefs" :key="item.id" class="hm-row">
          <div>
            <strong>{{ t(item.nameKey) }}</strong>
            <span class="meta">{{ t(`heartMethods.rarities.${item.rarity}`) }}</span>
          </div>
          <button
            type="button"
            class="action-btn"
            :disabled="
              item.id === progression.equippedHeartMethods.cultivationId ||
              isSectLocked(item.sectExclusive, item.requiredSectId)
            "
            @click="emit('equipCultivation', item.id)"
          >
            {{
              item.id === progression.equippedHeartMethods.cultivationId
                ? t('heartMethods.equipped')
                : isSectLocked(item.sectExclusive, item.requiredSectId)
                  ? t('heartMethods.sectLocked')
                  : t('heartMethods.equip')
            }}
          </button>
        </article>
      </div>
    </div>

    <HeartMethodCombatTab
      v-else-if="activeTab === 'combat'"
      :progression="progression"
      :equipped-combat-kit-id="equippedCombatKitId"
      :player-realm-id="playerRealmId"
      :insight-pool="insightPool"
      :projected-combat-exp="projectedCombatExp"
      :combat-defs="combatDefs"
      :passive-defs="passiveDefs"
      @equip-combat="(id) => emit('equipCombat', id)"
      @upgrade-combat-level="emit('upgradeCombatLevel')"
      @upgrade-node="(techId, nodeId) => emit('upgradeNode', 'combat', techId, nodeId)"
      @respec-nodes="(techId) => emit('respecNodes', 'combat', techId)"
      @toggle-passive="(pid) => emit('togglePassive', pid)"
    />

    <div v-else class="hm-body">
      <article v-if="equippedProfession" class="hm-card">
        <div class="row-between">
          <strong>{{ t(equippedProfession.nameKey) }}</strong>
          <span class="meta">
            {{
              professionCooldownDaysLeft > 0
                ? t('heartMethods.weeklyCooldown', { days: professionCooldownDaysLeft })
                : t('heartMethods.readyToSwitch')
            }}
          </span>
        </div>
        <p class="desc">{{ t(equippedProfession.descriptionKey) }}</p>
        <div class="stat-line">
          <span>{{ t('heartMethods.levelLabel', { level: professionRecord.level, max: equippedProfession.maxLevel }) }}</span>
          <span>{{ Math.floor(professionExp) }}</span>
        </div>
        <div class="node-list">
          <div v-for="node in equippedProfession.nodes" :key="node.nodeId" class="node-card">
            <div class="row-between">
              <span>{{ t(node.nameKey) }}</span>
              <button
                type="button"
                class="action-btn"
                :disabled="getProfNodeLevel(node.nodeId) >= node.maxLevel"
                @click="emit('upgradeNode', 'profession', equippedProfession.id, node.nodeId)"
              >
                {{ getProfNodeLevel(node.nodeId) }} / {{ node.maxLevel }}
              </button>
            </div>
          </div>
        </div>
      </article>
      <p v-else class="desc">{{ t('heartMethods.noProfession') }}</p>

      <div class="hm-list">
        <article v-for="prof in professionDefs" :key="prof.id" class="hm-row">
          <span>{{ t(prof.nameKey) }} ({{ t(`elements.${prof.element}`) }})</span>
          <button
            v-if="!progression.ownedProfessionHeartMethodIds.includes(prof.id)"
            type="button"
            class="action-btn"
            :data-testid="`btn-learn-profession-${prof.id}`"
            @click="emit('learnProfession', prof.id)"
          >
            {{ t('heartMethods.learnProfession') }}
          </button>
          <button
            v-else
            type="button"
            class="action-btn"
            :data-testid="`btn-equip-profession-${prof.id}`"
            :disabled="
              prof.id === progression.equippedHeartMethods.professionId ||
              (progression.equippedHeartMethods.professionId !== null &&
                professionCooldownDaysLeft > 0)
            "
            @click="emit('equipProfession', prof.id)"
          >
            {{
              prof.id === progression.equippedHeartMethods.professionId
                ? t('heartMethods.equipped')
                : t('heartMethods.equip')
            }}
          </button>
        </article>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hm-panel { color: #efe5cf; font-size: 12px; display: flex; flex-direction: column; gap: 10px; }
.hm-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #39483e; padding-bottom: 8px; }
.hm-header h2 { margin: 0; font-size: 15px; color: #f0d285; }
.hm-tabs { display: flex; gap: 6px; }
.hm-tab { padding: 4px 10px; border-radius: 4px; border: 1px solid #44574a; background: #1a231e; color: #d9d0bb; cursor: pointer; }
.hm-tab.is-active { border-color: #d4b062; background: #352b17; color: #fae3a2; }
.hm-body, .hm-list, .node-list { display: flex; flex-direction: column; gap: 8px; }
.hm-card, .hm-row, .node-card { padding: 8px 10px; border-radius: 6px; border: 1px solid #35443a; background: #18201b; }
.row-between { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.stat-line { display: flex; justify-content: space-between; margin-top: 4px; color: #b7c4ba; }
.pill-wrap { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
.pill, .badge { padding: 2px 7px; border-radius: 4px; border: 1px solid #45594c; background: #202b24; color: #e9dec8; font-size: 11px; }
.action-btn { padding: 3px 9px; border-radius: 4px; border: 1px solid #8a7342; background: #2b2416; color: #f6dd9c; cursor: pointer; }
.action-btn:disabled { opacity: 0.45; cursor: default; }
.desc { margin: 4px 0; color: #9eb0a3; font-size: 11px; }
.sub-title { display: block; margin-top: 6px; font-weight: 600; color: #dfbe74; }
.meta { color: #9cb0a1; font-size: 11px; }
</style>
