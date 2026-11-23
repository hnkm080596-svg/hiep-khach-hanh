<script setup lang="ts">
// Inspector: document hashes, fail-closed Freeze/Change-Request gate, visual backdrop
// swap, connector & portal editors, live validation, compile report, and entities list.

import { computed, ref } from 'vue'
import { useEditorDoc, type PolygonEntityKind } from '../../authoring/useEditorDoc'
import type { VisualBackdropKind } from '../../domain/sceneDocument'

const store = useEditorDoc()
const changeReason = ref('Adjust geometry after G2 review')

const gateClass = computed(() => `gate gate-${store.doc.navigationStatus}`)
const hashes = computed(() => store.domainHashes())

const canFreeze = computed(
  () =>
    !store.isLocked &&
    store.validationIssues.length === 0 &&
    Boolean(store.compileState?.report.ok) &&
    !store.compileState?.stale,
)

const routeSummary = computed(() =>
  (store.compileState?.bundle?.requiredRoutes ?? []).map((route) => ({
    id: route.id,
    steps: route.kernelRoute.length,
    condition: route.worldCondition ?? null,
    ok: route.kernelRoute.length > 0 || !route.mustBeReachable,
  })),
)

const isomorphism = computed(() => store.compileState?.report.reachability?.isomorphic ?? null)

const selectedConnector = computed(() =>
  store.doc.connectors.find((c) => c.id === store.selectedConnectorId) ?? null,
)

const selectedPortal = computed(() =>
  store.doc.portals.find((p) => p.id === store.selectedPortalId) ?? null,
)

const entityList = computed(() => [
  ...store.doc.walkRegions.map((r) => ({ kind: 'region' as const, id: r.id, detail: r.tierId })),
  ...store.doc.walkHoles.map((h) => ({ kind: 'hole' as const, id: h.id, detail: h.regionId })),
  ...store.doc.staticBlockers.map((b) => ({ kind: 'blocker' as const, id: b.id, detail: b.tierId })),
  ...store.doc.connectors.map((c) => ({
    kind: 'connector' as const,
    id: c.id,
    detail: `${c.tierFrom}->${c.tierTo}${c.unlockFlag ? ' [cond]' : ''}`,
  })),
  ...store.doc.exclusionZones.map((e) => ({ kind: 'exclusion' as const, id: e.id, detail: e.kind })),
  ...store.doc.portals.map((p) => ({ kind: 'portal' as const, id: p.id, detail: `-> ${p.targetSceneId}` })),
])

function remove(kind: PolygonEntityKind, id: string): void {
  store.deleteEntity(kind, id)
}

function selectEntity(kind: PolygonEntityKind, id: string): void {
  store.selectedRegionId = kind === 'region' ? id : null
  store.selectedConnectorId = kind === 'connector' ? id : null
  store.selectedPortalId = kind === 'portal' ? id : null
}

function onCompile(): void {
  store.compile()
}

async function onFreezeNavigation(): Promise<void> {
  await store.freezeNavigation()
}

async function onRequestChange(): Promise<void> {
  await store.unlockWithChangeRequest(changeReason.value)
}

function markReviewed(): void {
  store.markReviewed()
}

function onBackdropChange(event: Event): void {
  const kind = (event.target as HTMLSelectElement).value as VisualBackdropKind
  store.setVisualBackdrop(kind)
}

function onPortalSceneChange(portalId: string, currentValue: string, event: Event): void {
  const input = event.target as HTMLInputElement
  const ok = store.updatePortal(portalId, { targetSceneId: input.value })
  if (!ok) input.value = currentValue
}

function onPortalCoordChange(
  portalId: string,
  axis: 'x' | 'y',
  currentValue: number,
  event: Event,
): void {
  const input = event.target as HTMLInputElement
  const trimmed = input.value.trim()
  const parsed = Number(trimmed)
  if (!trimmed || !Number.isFinite(parsed)) {
    input.value = String(currentValue)
    return
  }
  const ok =
    axis === 'x'
      ? store.updatePortal(portalId, { targetSpawnX: parsed })
      : store.updatePortal(portalId, { targetSpawnY: parsed })
  if (!ok) input.value = String(currentValue)
}
</script>

<template>
  <aside class="inspector">
    <div class="group">
      <h3>Document &amp; Gate</h3>
      <p class="kv"><span>sceneId</span><code>{{ store.doc.sceneId }}</code></p>
      <p class="kv"><span>canvas</span><code>{{ store.doc.projection.canvas.width }}x{{ store.doc.projection.canvas.height }}</code></p>
      <p class="kv"><span>revision</span><code>{{ store.doc.revision }} ({{ store.persistedOnDisk ? 'disk' : 'session' }})</code></p>
      <p class="kv"><span>walkHash</span><code>{{ hashes.walk.slice(0, 12) }}...</code></p>
      <p class="kv"><span>artHash</span><code>{{ hashes.art.slice(0, 12) }}...</code></p>
      <p class="kv">
        <span>gate</span>
        <span :class="gateClass">{{ store.doc.navigationStatus }}</span>
      </p>
      <div v-if="!store.isLocked" class="row">
        <button type="button" class="action" @click="markReviewed">Mark reviewed</button>
        <button type="button" class="action lock" :disabled="!canFreeze" @click="onFreezeNavigation">
          Freeze navigation
        </button>
      </div>
      <div v-else class="change-box">
        <input v-model="changeReason" type="text" class="input" placeholder="Reason for change request" />
        <button type="button" class="action warn" @click="onRequestChange">Request change (unlock)</button>
      </div>
      <div class="row spaced">
        <label class="label-inline" for="backdrop-select">Art backdrop</label>
        <select
          id="backdrop-select"
          class="select-sm"
          :disabled="store.isLocked"
          :value="store.doc.visualBackdrop?.kind ?? 'none'"
          @change="onBackdropChange"
        >
          <option value="none">none</option>
          <option value="solid">solid slate</option>
          <option value="checker">checker</option>
          <option value="fakeRoadOverlay">fake road (anti-dual check)</option>
        </select>
      </div>
    </div>

    <div v-if="selectedConnector" class="group">
      <h3>Connector: {{ selectedConnector.id }}</h3>
      <label class="field">
        <span>From region</span>
        <select
          class="select-sm"
          :disabled="store.isLocked"
          :value="selectedConnector.fromRegionId"
          @change="store.updateConnector(selectedConnector.id, { fromRegionId: ($event.target as HTMLSelectElement).value })"
        >
          <option v-for="r in store.doc.walkRegions" :key="r.id" :value="r.id">{{ r.id }} ({{ r.tierId }})</option>
        </select>
      </label>
      <label class="field">
        <span>To region</span>
        <select
          class="select-sm"
          :disabled="store.isLocked"
          :value="selectedConnector.toRegionId"
          @change="store.updateConnector(selectedConnector.id, { toRegionId: ($event.target as HTMLSelectElement).value })"
        >
          <option v-for="r in store.doc.walkRegions" :key="r.id" :value="r.id">{{ r.id }} ({{ r.tierId }})</option>
        </select>
      </label>
      <label class="field">
        <span>Unlock flag (optional)</span>
        <input
          type="text"
          class="input"
          :disabled="store.isLocked"
          :value="selectedConnector.unlockFlag ?? ''"
          placeholder="e.g. flag_bridge_open"
          @change="store.updateConnector(selectedConnector.id, { unlockFlag: ($event.target as HTMLInputElement).value })"
        />
      </label>
      <label class="check-row">
        <input
          type="checkbox"
          :disabled="store.isLocked"
          :checked="selectedConnector.bidirectional"
          @change="store.updateConnector(selectedConnector.id, { bidirectional: !selectedConnector.bidirectional })"
        />
        bidirectional (required in R1)
      </label>
    </div>

    <div v-if="selectedPortal" class="group">
      <h3>Portal: {{ selectedPortal.id }}</h3>
      <label class="field">
        <span>Target scene</span>
        <input
          type="text"
          class="input"
          :disabled="store.isLocked"
          :value="selectedPortal.targetSceneId"
          @change="onPortalSceneChange(selectedPortal.id, selectedPortal.targetSceneId, $event)"
        />
      </label>
      <div class="row">
        <label class="field">
          <span>Target X</span>
          <input
            type="number"
            class="input"
            :disabled="store.isLocked"
            :value="selectedPortal.targetSpawn.x"
            @change="onPortalCoordChange(selectedPortal.id, 'x', selectedPortal.targetSpawn.x, $event)"
          />
        </label>
        <label class="field">
          <span>Target Y</span>
          <input
            type="number"
            class="input"
            :disabled="store.isLocked"
            :value="selectedPortal.targetSpawn.y"
            @change="onPortalCoordChange(selectedPortal.id, 'y', selectedPortal.targetSpawn.y, $event)"
          />
        </label>
      </div>
      <label class="field">
        <span>Required flag (optional)</span>
        <input
          type="text"
          class="input"
          :disabled="store.isLocked"
          :value="selectedPortal.requiredStoryFlag ?? ''"
          @change="store.updatePortal(selectedPortal.id, { requiredStoryFlag: ($event.target as HTMLInputElement).value })"
        />
      </label>
    </div>

    <div class="group">
      <h3>Validation (live)</h3>
      <p v-if="store.validationIssues.length === 0" class="ok">no issues</p>
      <ul class="issues">
        <li v-for="issue in store.validationIssues" :key="`${issue.subject}:${issue.message}`" class="issue">
          <strong>{{ issue.subject }}</strong> - {{ issue.message }}
        </li>
      </ul>
    </div>

    <div class="group">
      <h3>Compile</h3>
      <button type="button" class="action" @click="onCompile">Compile bundle</button>
      <p v-if="store.compileState" :class="store.compileState.report.ok ? 'ok' : 'issue'">
        {{ store.compileState.report.ok ? 'bundle ok' : `${store.compileState.report.errors.length} errors` }}
        <span v-if="store.compileState.stale"> (stale - doc edited)</span>
      </p>
      <ul class="issues">
        <li v-for="error in store.compileState?.report.errors ?? []" :key="`${error.code}:${error.subjectId}`" class="issue">
          <strong>{{ error.code }}</strong> {{ error.subjectId ?? '' }} - {{ error.message }}
        </li>
      </ul>
      <ul class="issues">
        <li v-for="warning in store.compileState?.report.warnings ?? []" :key="`${warning.code}:${warning.subjectId}`" class="warning">
          <strong>{{ warning.code }}</strong> {{ warning.subjectId ?? '' }} - {{ warning.message }}
        </li>
      </ul>
      <p v-if="isomorphism !== null" :class="isomorphism ? 'ok' : 'issue'">
        topology isomorphism: {{ isomorphism ? 'PASS' : 'FAIL' }}
      </p>
      <ul class="routes">
        <li v-for="route in routeSummary" :key="route.id">
          {{ route.id }}{{ route.condition ? ` [${route.condition}]` : '' }}: {{ route.steps }} wp {{ route.ok ? 'OK' : 'FAIL' }}
        </li>
      </ul>
    </div>

    <div v-if="store.localLedger.length > 0" class="group">
      <h3>Approval ledger ({{ store.localLedger.length }})</h3>
      <ul class="routes">
        <li v-for="entry in store.localLedger.slice(-4)" :key="entry.id">
          {{ entry.action }} r{{ entry.revision }} - {{ entry.reason }}
        </li>
      </ul>
    </div>

    <div class="group">
      <h3>Entities</h3>
      <ul class="entities">
        <li v-for="entity in entityList" :key="`${entity.kind}:${entity.id}`">
          <button type="button" class="entity-select" @click="selectEntity(entity.kind, entity.id)">
            <span class="kind">{{ entity.kind }}</span>
            <code>{{ entity.id }}</code>
            <span class="detail">{{ entity.detail }}</span>
          </button>
          <button type="button" class="del" :disabled="store.isLocked" @click="remove(entity.kind, entity.id)">del</button>
        </li>
      </ul>
    </div>
  </aside>
</template>

<style scoped>
.inspector {
  width: 316px;
  padding: 12px;
  background: #121820;
  border-left: 1px solid #2c3640;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.group h3 {
  margin: 0 0 6px;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: #7e93a5;
}
.kv {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: #cfe3d8;
  margin: 3px 0;
}
.kv span {
  color: #7e93a5;
}
code {
  font-size: 11px;
}
.gate {
  padding: 1px 8px;
  border-radius: 10px;
  font-size: 11px;
  border: 1px solid;
}
.gate-draft { color: #ffca28; border-color: #ffca28; }
.gate-reviewed { color: #7ec8ff; border-color: #7ec8ff; }
.gate-approved { color: #69f0ae; border-color: #69f0ae; }
.gate-locked { color: #e0e0e0; background: #37474f; border-color: #90a4ae; }
.row {
  display: flex;
  gap: 6px;
  align-items: center;
}
.spaced {
  margin-top: 8px;
}
.change-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.action {
  flex: 1;
  padding: 6px 8px;
  background: #1a2330;
  color: #cfe3d8;
  border: 1px solid #2c3640;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
  min-height: 30px;
}
.action.lock {
  border-color: #ffca28;
  color: #ffca28;
}
.action.warn {
  border-color: #7ec8ff;
  color: #7ec8ff;
}
.action:disabled,
.del:disabled {
  opacity: 0.4;
  cursor: default;
}
.input,
.select-sm {
  width: 100%;
  padding: 5px 6px;
  background: #1a2330;
  color: #cfe3d8;
  border: 1px solid #2c3640;
  border-radius: 4px;
  font-size: 11px;
}
.label-inline {
  font-size: 11px;
  color: #7e93a5;
  white-space: nowrap;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-bottom: 6px;
  font-size: 11px;
  color: #7e93a5;
}
.check-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #cfe3d8;
}
.issues, .routes, .entities {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
  font-size: 11px;
}
.issue { color: #ef9a9a; margin-bottom: 4px; }
.warning { color: #ffcc80; margin-bottom: 4px; }
.ok { color: #69f0ae; font-size: 12px; }
.routes { color: #cfe3d8; }
.entities li {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #cfe3d8;
  margin-bottom: 4px;
}
.entity-select {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  color: inherit;
  font: inherit;
  padding: 2px 0;
  text-align: left;
  cursor: pointer;
}
.kind {
  color: #7e93a5;
  width: 62px;
}
.detail {
  color: #7e93a5;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.del {
  margin-left: auto;
  background: transparent;
  color: #ef9a9a;
  border: 1px solid #4a2c2c;
  border-radius: 3px;
  font-size: 10px;
  padding: 2px 6px;
  cursor: pointer;
}
</style>
