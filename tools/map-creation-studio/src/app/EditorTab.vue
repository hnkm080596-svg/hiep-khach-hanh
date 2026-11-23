<script setup lang="ts">
// Editor tab composition: palette + canvas + inspector (thin composition surface).
import EditorCanvas from './components/EditorCanvas.vue'
import ToolPalette from './components/ToolPalette.vue'
import InspectorPanel from './components/InspectorPanel.vue'
import { useEditorDoc } from '../authoring/useEditorDoc'

const store = useEditorDoc()

function closeDraft(): void {
  store.closeDraftPolygon()
}
function cancelDraft(): void {
  store.cancelDraft()
}
</script>

<template>
  <div class="editor-tab">
    <ToolPalette />
    <div class="canvas-col">
      <EditorCanvas />
      <div class="draft-bar">
        <span>draft vertices: {{ store.draftPolygon.length }}</span>
        <button type="button" class="action" :disabled="store.draftPolygon.length < 3 || store.isLocked" @click="closeDraft">
          Close polygon (Enter)
        </button>
        <button type="button" class="action" @click="cancelDraft">Cancel (Esc)</button>
        <span class="hint">Alt+click edge: +vtx | R-click vtx: del | Wheel: zoom | Space+drag: pan | 0: fit</span>
      </div>
    </div>
    <InspectorPanel />
  </div>
</template>

<style scoped>
.editor-tab {
  flex: 1;
  display: flex;
  min-height: 0;
}
.canvas-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.draft-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  background: #121820;
  border-top: 1px solid #2c3640;
  color: #9fb3a6;
  font-size: 12px;
}
.action {
  padding: 6px 12px;
  background: #1a2330;
  color: #cfe3d8;
  border: 1px solid #2c3640;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
  min-height: 30px;
}
.action:disabled {
  opacity: 0.4;
  cursor: default;
}
.hint {
  margin-left: auto;
  color: #7e93a5;
  font-size: 11px;
}
.action:focus-visible {
  outline: 2px solid #4dd0e1;
  outline-offset: 1px;
}
</style>
