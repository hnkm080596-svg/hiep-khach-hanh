<script setup lang="ts">
// Shared & Contested world resource node harvesting (0 Stamina, bound to Profession Heart Method).
import { useI18n } from 'vue-i18n'
import type { SharedResourceNodeDef } from '@/core/contracts/professionEconomy'
import type { M4ActionCommand, M4UiSnapshot } from '@/core/orchestration/SessionM4Actions'

interface Props {
  m4Snapshot: M4UiSnapshot
  m4NowMs: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M4ActionCommand): void }>()
const { t, te } = useI18n()

function matName(matId: string): string {
  const key = `materials.${matId}`
  return te(key) ? t(key) : matId
}

function getCooldownSecondsLeft(node: SharedResourceNodeDef): number {
  if (node.availability !== 'contested') return 0
  const readyAt = props.m4Snapshot.professionEconomy.contestedNodeReadyAtMs[node.nodeId] ?? 0
  return props.m4NowMs >= readyAt ? 0 : Math.ceil((readyAt - props.m4NowMs) / 1000)
}
</script>

<template>
  <section class="card">
    <div class="row-between">
      <h3>{{ t('professions.nodesTabTitle') }}</h3>
      <span class="zero-stamina-pill">{{ t('professions.zeroStaminaBadge') }}</span>
    </div>
    <p class="hint">{{ t('professions.nodesHint') }}</p>

    <p v-if="m4Snapshot.zoneResourceNodes.length === 0" class="hint">
      {{ t('professions.noNodesInZone') }}
    </p>

    <div class="node-list">
      <article v-for="node in m4Snapshot.zoneResourceNodes" :key="node.nodeId" class="node-row">
        <div class="node-info">
          <div class="title-line">
            <strong>{{ t(node.nameKey) }}</strong>
            <span class="badge">
              {{
                node.availability === 'contested'
                  ? t('professions.nodeContestedBadge', { cd: node.cooldownSeconds })
                  : t('professions.nodeUnlimitedBadge')
              }}
            </span>
            <span class="badge">{{ t(`professions.elements.${node.element}`) }}</span>
          </div>
          <div class="meta-line">
            <span>({{ node.position.x }}, {{ node.position.y }}) | r={{ node.interactRadiusPx }}px</span>
            <span v-for="(qty, matId) in node.rewardMaterials" :key="matId" class="reward-chip">
              {{ matName(String(matId)) }} x{{ qty }}
            </span>
          </div>
          <span v-if="getCooldownSecondsLeft(node) > 0" class="cd-text">
            {{ t('professions.nodeCooldownLeft', { sec: getCooldownSecondsLeft(node) }) }}
          </span>
        </div>
        <button
          type="button"
          class="act-btn"
          :data-testid="`btn-harvest-node-${node.nodeId}`"
          @click="emit('action', { kind: 'world_harvest_node', nodeId: node.nodeId })"
        >
          {{ t('professions.harvestNodeBtn') }}
        </button>
      </article>
    </div>
  </section>
</template>

<style scoped>
.card {
  padding: 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card h3 {
  margin: 0;
  font-size: 13px;
  color: #e6c678;
}
.row-between,
.node-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.hint {
  margin: 0;
  font-size: 11px;
  color: #a9bdb0;
}
.node-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.node-row {
  padding: 8px;
  border: 1px solid #2b3a31;
  border-radius: 5px;
  background: #111814;
}
.node-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.title-line,
.meta-line {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: 11px;
}
.badge,
.reward-chip,
.zero-stamina-pill {
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid #485e4f;
  background: #18231d;
  font-size: 11px;
}
.zero-stamina-pill {
  border-color: #6b9664;
  color: #cde8c7;
}
.cd-text {
  color: #f4b7a7;
  font-size: 11px;
}
.act-btn {
  padding: 4px 10px;
  border: 1px solid #4c6455;
  border-radius: 4px;
  background: #213027;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
</style>
