<script setup lang="ts">
// Combat Heart Method tab: Node Tree, 4-Skill box, Level up, and dynamic Shared Passive Pool.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type {
  CombatHeartMethodDef,
  ProgressionSlice,
  SharedPassiveDef,
} from '@/core/contracts/progression'
import { REALM_IDS, type RealmId } from '@/core/foundation/realm'
import { evaluateDaCauQuyenMastery } from '@/core/heart-method/DaCauQuyenMastery'
import { VO_MON_BASIC_KIT_ID } from '@/data/martial-arts/voMonBasicKit'

interface Props {
  progression: ProgressionSlice
  equippedCombatKitId: string
  playerRealmId: RealmId
  insightPool: number
  projectedCombatExp: number
  combatDefs: readonly CombatHeartMethodDef[]
  passiveDefs: readonly SharedPassiveDef[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'equipCombat', id: string): void
  (e: 'upgradeCombatLevel'): void
  (e: 'upgradeNode', techniqueId: string, nodeId: string): void
  (e: 'respecNodes', techniqueId: string): void
  (e: 'togglePassive', passiveId: string): void
}>()

const { t } = useI18n()

const passiveCap = computed(() => {
  const idx = Math.max(0, REALM_IDS.indexOf(props.playerRealmId))
  return 4 + idx
})

const equippedCombat = computed(() =>
  props.combatDefs.find((d) => d.id === props.equippedCombatKitId),
)

const daCauMastery = computed(() => {
  if (props.equippedCombatKitId !== VO_MON_BASIC_KIT_ID) return null
  const snap = evaluateDaCauQuyenMastery(props.progression.daCauQuyen)
  return snap.discovered ? snap : null
})

const combatRecord = computed(
  () =>
    props.progression.combatTechniqueProgress[props.equippedCombatKitId] ?? {
      level: 1,
      nodeLevels: {},
    },
)

const unlockedPassiveDefs = computed(() =>
  props.passiveDefs.filter((p) => props.progression.unlockedPassiveIds.includes(p.passiveId)),
)

const passiveById = computed(() => {
  const map = new Map<string, SharedPassiveDef>()
  for (const p of props.passiveDefs) map.set(p.passiveId, p)
  return map
})

function getNodeLevel(nodeId: string): number {
  return combatRecord.value.nodeLevels[nodeId] ?? 0
}
</script>

<template>
  <div class="hm-combat-grid">
    <div v-if="equippedCombat" class="hm-col">
      <div class="row-between">
        <strong>{{ t(equippedCombat.nameKey) }}</strong>
        <button
          type="button"
          class="action-btn"
          data-testid="btn-respec-combat"
          @click="emit('respecNodes', equippedCombat.id)"
        >
          {{ t('heartMethods.respecNodes') }}
        </button>
      </div>

      <div class="node-list">
        <div
          v-for="node in equippedCombat.nodes"
          :key="node.nodeId"
          class="node-card"
          :class="node.kind"
        >
          <div class="row-between">
            <span>{{ t(node.nameKey) }}</span>
            <span class="node-kind-pill">{{
              node.kind === 'direct_enhancement'
                ? t('heartMethods.directNode')
                : t('heartMethods.passiveNode')
            }}</span>
          </div>
          <p class="desc">{{ t(node.descriptionKey) }}</p>
          <div class="row-between">
            <span>{{ getNodeLevel(node.nodeId) }} / {{ node.maxLevel }}</span>
            <button
              type="button"
              class="action-btn"
              :disabled="getNodeLevel(node.nodeId) >= node.maxLevel"
              @click="emit('upgradeNode', equippedCombat.id, node.nodeId)"
            >
              {{ t('heartMethods.upgradeNode') }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="equippedCombat" class="hm-col">
      <div class="hm-card">
        <div class="row-between">
          <span>{{ t('heartMethods.levelLabel', { level: combatRecord.level, max: equippedCombat.maxLevel }) }}</span>
          <button
            type="button"
            class="action-btn"
            :disabled="combatRecord.level >= equippedCombat.maxLevel"
            @click="emit('upgradeCombatLevel')"
          >
            {{ t('heartMethods.upgradeLevel') }}
          </button>
        </div>
        <div class="stat-line">
          <span>{{ t('hud.combatExpLabel') }}: {{ Math.floor(projectedCombatExp) }}</span>
          <span>{{ t('hud.insightLabel') }}: {{ Math.floor(insightPool) }}</span>
        </div>
      </div>

      <div v-if="daCauMastery" class="hm-card" data-testid="da-cau-mastery-card">
        <div class="row-between">
          <strong>{{ t('heartMethods.daCau.title', { tier: daCauMastery.tier }) }}</strong>
          <span>{{ t('heartMethods.daCau.stances', { count: daCauMastery.unlockedStageCount }) }}</span>
        </div>
        <div class="stat-line">
          <span>{{ t('heartMethods.daCau.punches', { count: daCauMastery.punchCount.toLocaleString() }) }}</span>
          <span>{{ t('heartMethods.daCau.linearBonus', { bonus: daCauMastery.linearFlatBonusDamage.toFixed(2) }) }}</span>
        </div>
        <p class="desc">
          {{
            t('heartMethods.daCau.evolution', {
              phys: Math.round((1 - daCauMastery.primordialRatio) * 100),
              trueDmg: Math.round(daCauMastery.primordialRatio * 100),
              pierce: Math.round(daCauMastery.armorPierceBonus * 100),
            })
          }}
        </p>
        <p class="desc">
          {{
            daCauMastery.nextTierPunches !== null
              ? t('heartMethods.daCau.nextTier', { next: daCauMastery.nextTierPunches.toLocaleString() })
              : t('heartMethods.daCau.maxTier')
          }}
        </p>
        <p v-if="daCauMastery.thaiHuyenQuestHookUnlocked" class="desc" data-testid="da-cau-thai-huyen-hook">
          {{ t('heartMethods.daCau.thaiHuyenHook') }}
        </p>
      </div>

      <div class="hm-card">
        <span class="sub-title">{{ t('heartMethods.activeSkillsBox') }}</span>
        <div class="pill-wrap">
          <span v-for="s in equippedCombat.skills" :key="s.skillId" class="pill">
            {{ t(s.nameKey) }} ({{ t(`elements.${s.element}`) }})
          </span>
        </div>
      </div>

      <div class="hm-card">
        <span class="sub-title">
          {{ t('heartMethods.passiveTray', { used: progression.equippedPassiveIds.length, cap: passiveCap }) }}
        </span>
        <p class="desc">{{ t('heartMethods.passiveSlotHint') }}</p>
        <div class="pill-wrap">
          <button
            v-for="pid in progression.equippedPassiveIds"
            :key="pid"
            type="button"
            class="pill-btn is-equipped"
            @click="emit('togglePassive', pid)"
          >
            {{ passiveById.get(pid) ? t(passiveById.get(pid)!.nameKey) : pid }}
          </button>
        </div>
        <span class="sub-title">{{ t('heartMethods.passivePoolTitle') }}</span>
        <div class="pill-wrap">
          <button
            v-for="p in unlockedPassiveDefs"
            :key="p.passiveId"
            type="button"
            class="pill-btn"
            :class="{ 'is-equipped': progression.equippedPassiveIds.includes(p.passiveId) }"
            @click="emit('togglePassive', p.passiveId)"
          >
            {{ t(p.nameKey) }}
          </button>
        </div>
      </div>

      <div class="hm-list">
        <article v-for="kit in combatDefs" :key="kit.id" class="hm-row">
          <span>{{ t(kit.nameKey) }} ({{ t(`heartMethods.archetypes.${kit.archetype}`) }})</span>
          <button
            type="button"
            class="action-btn"
            :disabled="kit.id === equippedCombatKitId"
            @click="emit('equipCombat', kit.id)"
          >
            {{
              kit.id === equippedCombatKitId
                ? t('heartMethods.equipped')
                : t('heartMethods.equip')
            }}
          </button>
        </article>
      </div>
    </div>
  </div>
</template>

<style scoped>
.hm-combat-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.hm-col, .hm-list, .node-list { display: flex; flex-direction: column; gap: 8px; }
.hm-card, .hm-row, .node-card { padding: 8px 10px; border-radius: 6px; border: 1px solid #35443a; background: #18201b; }
.node-card.direct_enhancement { border-color: #699c74; }
.node-card.passive_unlock { border-color: #6b88b8; }
.row-between { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.stat-line { display: flex; justify-content: space-between; margin-top: 4px; color: #b7c4ba; }
.pill-wrap { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
.pill, .pill-btn, .node-kind-pill { padding: 2px 7px; border-radius: 4px; border: 1px solid #45594c; background: #202b24; color: #e9dec8; font-size: 11px; }
.pill-btn { cursor: pointer; }
.pill-btn.is-equipped { border-color: #8fd19e; background: #224432; }
.action-btn { padding: 3px 9px; border-radius: 4px; border: 1px solid #8a7342; background: #2b2416; color: #f6dd9c; cursor: pointer; }
.action-btn:disabled { opacity: 0.45; cursor: default; }
.desc { margin: 4px 0; color: #9eb0a3; font-size: 11px; }
.sub-title { display: block; margin-top: 6px; font-weight: 600; color: #dfbe74; }
</style>
