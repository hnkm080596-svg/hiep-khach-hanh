<script setup lang="ts">
// Studio shell: header (identity, gate badge, notice banner, hash) and tab switching.
// Thin composition surface per vue-best-practices; feature logic lives in tabs/store.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import EditorTab from './EditorTab.vue'
import RuntimeTab from './RuntimeTab.vue'
import { useEditorDoc, type EditorTool } from '../authoring/useEditorDoc'

const store = useEditorDoc()
const activeTab = ref<'editor' | 'runtime'>('editor')

const TOOL_HOTKEYS: Readonly<Record<string, EditorTool>> = {
  v: 'select',
  w: 'drawWalk',
  h: 'drawHole',
  b: 'drawBlocker',
  x: 'drawExclusion',
  c: 'drawConnector',
  s: 'placeSpawn',
  p: 'placePortal',
  t: 'pathTest',
}

const walkHashPreview = computed(() => `${store.domainHashes().walk.slice(0, 12)}...`)

function isTextEntryTarget(target: HTMLElement | null): boolean {
  if (!target) return false
  if (target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true
  if (target.tagName === 'INPUT') {
    const type = (target as HTMLInputElement).type.toLowerCase()
    return type !== 'checkbox' && type !== 'radio' && type !== 'button'
  }
  return target.isContentEditable
}

function onKeydown(event: KeyboardEvent): void {
  if (activeTab.value !== 'editor') return
  if (isTextEntryTarget(event.target as HTMLElement | null)) return
  if (event.ctrlKey && !event.shiftKey && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    store.undo()
    return
  }
  if ((event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'z') || (event.ctrlKey && event.key.toLowerCase() === 'y')) {
    event.preventDefault()
    store.redo()
    return
  }
  if (event.key === 'Enter') {
    const target = event.target as HTMLElement | null
    if (target && typeof target.closest === 'function' && target.closest('button, a')) return
    if (store.draftPolygon.length >= 3) {
      store.closeDraftPolygon()
    }
    return
  }
  if (event.key === 'Escape') {
    store.cancelDraft()
    return
  }
  const tool = TOOL_HOTKEYS[event.key.toLowerCase()]
  if (tool && !event.ctrlKey && !event.metaKey) store.tool = tool
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  void store.refreshProjectList()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="studio">
    <header class="header">
      <h1>Map Creation Studio <span class="sub">R1 · {{ store.doc.sceneId }}</span></h1>
      <div class="status">
        <span v-if="store.lastNotice" class="notice" :class="`notice-${store.lastNotice.kind}`">
          {{ store.lastNotice.text }}
        </span>
        <span class="gate" :class="`gate-${store.doc.navigationStatus}`">{{ store.doc.navigationStatus }}</span>
        <span class="kv">rev {{ store.doc.revision }}</span>
        <span class="kv">walk {{ walkHashPreview }}</span>
        <nav class="tabs" aria-label="Studio tabs">
          <button
            type="button"
            class="tab"
            :class="{ active: activeTab === 'editor' }"
            @click="activeTab = 'editor'"
          >
            Editor
          </button>
          <button
            type="button"
            class="tab"
            :class="{ active: activeTab === 'runtime' }"
            @click="activeTab = 'runtime'"
          >
            Runtime preview
          </button>
        </nav>
      </div>
    </header>
    <EditorTab v-if="activeTab === 'editor'" />
    <RuntimeTab v-else />
  </div>
</template>

<style scoped>
.studio {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: #0b0e12;
  color: #cfe3d8;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
}
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-bottom: 1px solid #2c3640;
  background: #121820;
}
.header h1 {
  font-size: 15px;
  margin: 0;
}
.sub {
  color: #7e93a5;
  font-size: 11px;
  margin-left: 8px;
}
.status {
  display: flex;
  align-items: center;
  gap: 10px;
}
.notice {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid;
  max-width: 340px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.notice-ok { color: #69f0ae; border-color: #2e5d43; background: #14261c; }
.notice-info { color: #7ec8ff; border-color: #2c4a66; background: #13202e; }
.notice-error { color: #ef9a9a; border-color: #6b2d2d; background: #291616; }
.kv {
  color: #7e93a5;
  font-size: 12px;
}
.gate {
  padding: 1px 10px;
  border-radius: 10px;
  font-size: 11px;
  border: 1px solid;
}
.gate-draft { color: #ffca28; border-color: #ffca28; }
.gate-reviewed { color: #7ec8ff; border-color: #7ec8ff; }
.gate-approved { color: #69f0ae; border-color: #69f0ae; }
.gate-locked { color: #e0e0e0; background: #37474f; border-color: #90a4ae; }
.tabs {
  display: flex;
  gap: 6px;
}
.tab {
  padding: 7px 14px;
  background: #1a2330;
  color: #cfe3d8;
  border: 1px solid #2c3640;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
  min-height: 32px;
}
.tab.active {
  background: #274b38;
  border-color: #69f0ae;
}
.tab:focus-visible {
  outline: 2px solid #4dd0e1;
  outline-offset: 1px;
}
</style>
