<script setup lang="ts">
// Tool palette: authoring tools, tier/profile/condition selectors, overlays,
// history, fixtures, and local project persistence controls.
import { computed, ref } from 'vue'
import { useEditorDoc, type EditorTool } from '../../authoring/useEditorDoc'

const store = useEditorDoc()
const fileInputRef = ref<HTMLInputElement | null>(null)
const selectedSavedId = ref('')

const TOOLS: readonly { id: EditorTool; label: string; hint: string }[] = [
  { id: 'select', label: 'Select / Edit', hint: 'V' },
  { id: 'drawWalk', label: 'Draw Walk', hint: 'W' },
  { id: 'drawHole', label: 'Draw Hole', hint: 'H' },
  { id: 'drawBlocker', label: 'Draw Blocker', hint: 'B' },
  { id: 'drawExclusion', label: 'Draw Exclusion', hint: 'X' },
  { id: 'drawConnector', label: 'Draw Connector', hint: 'C' },
  { id: 'placeSpawn', label: 'Place Spawn', hint: 'S' },
  { id: 'placePortal', label: 'Place Portal', hint: 'P' },
  { id: 'pathTest', label: 'Path Test', hint: 'T' },
]

const selectedRegionLabel = computed(() => {
  if (!store.selectedRegionId) return 'none (click a walk region for hole targeting)'
  const region = store.doc.walkRegions.find((r) => r.id === store.selectedRegionId)
  return region ? `${region.id} (tier ${region.tierId})` : 'none'
})

const regionOptions = computed(() =>
  store.doc.walkRegions.map((region) => ({ id: region.id, label: `${region.id} (${region.tierId})` })),
)

const conditionFlagOptions = computed(() => store.availableConditionFlags)

function selectRegion(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  store.selectedRegionId = value || null
}

function selectCondition(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  store.activeConditionFlag = value || null
}

function selectSavedProject(event: Event): void {
  selectedSavedId.value = (event.target as HTMLSelectElement).value
}

async function loadSelectedProject(): Promise<void> {
  if (!selectedSavedId.value) return
  await store.loadProjectFromDisk(selectedSavedId.value)
}

function downloadExport(): void {
  const json = store.exportProjectJson()
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${store.doc.sceneId}.scene.json`
  link.click()
  URL.revokeObjectURL(url)
}

function triggerImport(): void {
  fileInputRef.value?.click()
}

async function onImportFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const text = await file.text()
  store.importProjectJson(text)
  input.value = ''
}
</script>

<template>
  <aside class="palette">
    <div class="group">
      <h3>Tools</h3>
      <button
        v-for="t in TOOLS"
        :key="t.id"
        class="tool"
        :class="{ active: store.tool === t.id }"
        type="button"
        @click="store.tool = t.id"
      >
        {{ t.label }} <kbd>{{ t.hint }}</kbd>
      </button>
    </div>

    <div class="group">
      <h3>Active tier</h3>
      <div class="tier-row">
        <button
          v-for="tier in store.doc.tiers"
          :key="tier.id"
          type="button"
          class="tool tier"
          :class="{ active: store.activeTierId === tier.id }"
          @click="store.activeTierId = tier.id"
        >
          {{ tier.id }} ({{ tier.elevationUnits }}u)
        </button>
      </div>
    </div>

    <div class="group">
      <h3>Actor profile &amp; condition</h3>
      <select v-model="store.activeProfileId" class="select">
        <option v-for="prof in store.doc.actorProfiles" :key="prof.id" :value="prof.id">
          {{ prof.id }} ({{ prof.footRadiusX }}x{{ prof.footRadiusY }})
        </option>
      </select>
      <select class="select spaced" :value="store.activeConditionFlag ?? ''" @change="selectCondition">
        <option value="">Base state (flags off)</option>
        <option v-for="flag in conditionFlagOptions" :key="flag" :value="flag">
          flag: {{ flag }}
        </option>
      </select>
    </div>

    <div class="group">
      <h3>Overlays</h3>
      <label v-for="(value, key) in store.overlays" :key="key" class="check">
        <input type="checkbox" :checked="value" @change="store.overlays[key] = !store.overlays[key]" />
        {{ key }}
      </label>
    </div>

    <div class="group">
      <h3>Hole target region</h3>
      <select class="select" :value="store.selectedRegionId ?? ''" @change="selectRegion">
        <option value="">auto (polygon under draft)</option>
        <option v-for="option in regionOptions" :key="option.id" :value="option.id">{{ option.label }}</option>
      </select>
      <p class="muted">selected: {{ selectedRegionLabel }}</p>
    </div>

    <div class="group">
      <h3>History</h3>
      <div class="tier-row">
        <button type="button" class="tool" :disabled="!store.canUndo || store.isLocked" @click="store.undo">Undo</button>
        <button type="button" class="tool" :disabled="!store.canRedo || store.isLocked" @click="store.redo">Redo</button>
      </div>
    </div>

    <div class="group">
      <h3>Project &amp; Fixtures</h3>
      <button type="button" class="tool" :disabled="store.isLocked" @click="store.saveProjectToDisk">
        Save draft to disk
      </button>
      <div v-if="store.savedProjects.length > 0" class="tier-row">
        <select class="select" :value="selectedSavedId" @change="selectSavedProject">
          <option value="">Select saved project...</option>
          <option v-for="proj in store.savedProjects" :key="proj.sceneId" :value="proj.sceneId">
            {{ proj.sceneId }} (r{{ proj.revision }} · {{ proj.navigationStatus }})
          </option>
        </select>
        <button type="button" class="tool" :disabled="!selectedSavedId" @click="loadSelectedProject">Load</button>
      </div>
      <div class="tier-row">
        <button type="button" class="tool tier" @click="downloadExport">Export JSON</button>
        <button type="button" class="tool tier" @click="triggerImport">Import</button>
      </div>
      <input ref="fileInputRef" type="file" accept=".json,application/json" hidden @change="onImportFile" />
      <button type="button" class="tool spaced" @click="store.loadSyntheticFixture">Load spike (zone 1)</button>
      <button type="button" class="tool" @click="store.loadSyntheticAnnex">Load annex (zone 2)</button>
      <button type="button" class="tool" @click="() => store.createBlankDocument()">New blank canvas</button>
    </div>
  </aside>
</template>

<style scoped>
.palette {
  width: 224px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
  background: #121820;
  border-right: 1px solid #2c3640;
  overflow-y: auto;
}
.group h3 {
  margin: 0 0 6px;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: #7e93a5;
}
.tool {
  display: flex;
  justify-content: space-between;
  width: 100%;
  padding: 6px 9px;
  margin-bottom: 4px;
  background: #1a2330;
  color: #cfe3d8;
  border: 1px solid #2c3640;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
  min-height: 30px;
}
.tool.active {
  background: #274b38;
  border-color: #69f0ae;
  color: #eafff2;
}
.tool:disabled {
  opacity: 0.4;
  cursor: default;
}
.tool:focus-visible,
.select:focus-visible {
  outline: 2px solid #4dd0e1;
  outline-offset: 1px;
}
kbd {
  color: #7e93a5;
  font-size: 10px;
}
.tier-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.tier {
  width: auto;
  flex: 1;
}
.check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #cfe3d8;
  margin-bottom: 4px;
}
.select {
  width: 100%;
  padding: 6px;
  background: #1a2330;
  color: #cfe3d8;
  border: 1px solid #2c3640;
  border-radius: 4px;
  font-size: 12px;
}
.spaced {
  margin-top: 6px;
}
.muted {
  color: #7e93a5;
  font-size: 11px;
  margin: 6px 0 0;
}
</style>
