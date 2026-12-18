<script setup lang="ts">
// Bottom-Left 1:1 tutienidle Jianghu Chat & System Log card with temporary peek popover on notification (WorldChatLogCard.vue).
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import { useStageDensity } from '@/composables/gameUiFrame'
import { useUiNotificationStore, type UiChatChannel, type UiChatLogEntry } from '@/stores/uiNotificationStore'

type ChatTab = 'all' | UiChatChannel
type PeekState = 'hidden' | 'peeking' | 'fading'

const PEEK_HOLD_MS = 3200
const PEEK_FADE_MS = 900

const props = withDefaults(defineProps<{
  playerDisplayName?: string
  simElapsedSeconds?: number
  panelOpen?: boolean
  worldMode?: 'solo' | 'online_hub' | 'coop_instance'
}>(), {
  playerDisplayName: '',
  simElapsedSeconds: 0,
  panelOpen: false,
  worldMode: 'solo',
})

const { t, te } = useI18n()
const stageDensity = useStageDensity()
const notifications = useUiNotificationStore()

const activeTab = ref<ChatTab>('all')
const collapsed = ref(false)
const draft = ref('')
const listRef = ref<HTMLElement | null>(null)
const peekState = ref<PeekState>('hidden')
const peekHostReady = ref(false)
let holdTimer: ReturnType<typeof setTimeout> | undefined
let fadeTimer: ReturnType<typeof setTimeout> | undefined
let initializedHistoryCount = 0

function clearPeekTimers(): void {
  if (holdTimer !== undefined) { clearTimeout(holdTimer); holdTimer = undefined }
  if (fadeTimer !== undefined) { clearTimeout(fadeTimer); fadeTimer = undefined }
}

function dismissPeek(): void {
  clearPeekTimers()
  peekState.value = 'hidden'
}

function triggerPeek(): void {
  if (!props.panelOpen && !collapsed.value) return
  clearPeekTimers()
  peekHostReady.value = typeof document !== 'undefined' && Boolean(document.querySelector('#world-chat-peek-host'))
  peekState.value = 'peeking'
  holdTimer = setTimeout(() => {
    holdTimer = undefined
    if (!props.panelOpen && !collapsed.value) {
      peekState.value = 'hidden'
      return
    }
    peekState.value = 'fading'
    fadeTimer = setTimeout(() => {
      fadeTimer = undefined
      peekState.value = 'hidden'
    }, PEEK_FADE_MS)
  }, PEEK_HOLD_MS)
}

function toggleCollapsed(): void {
  collapsed.value = !collapsed.value
  if (!collapsed.value && !props.panelOpen) dismissPeek()
}

const visibleTabs = computed<readonly ChatTab[]>(() =>
  props.worldMode === 'solo' ? ['all', 'loot', 'system'] : ['all', 'jianghu', 'loot', 'system'],
)

watch(
  () => props.worldMode,
  (mode) => {
    if (mode === 'solo' && activeTab.value === 'jianghu') {
      activeTab.value = 'all'
    }
  },
)

const filteredEntries = computed(() => {
  if (activeTab.value === 'all') return notifications.history
  return notifications.history.filter((item) => item.channel === activeTab.value)
})

const peekEntry = computed<UiChatLogEntry | null>(() => {
  const list = notifications.history
  return list.length > 0 ? list[list.length - 1] ?? null : null
})

function formatClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds))
  const mm = String(Math.floor(sec / 60) % 60).padStart(2, '0')
  const ss = String(sec % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

function entryMessage(entry: UiChatLogEntry): string {
  if (entry.text) return entry.text
  if (entry.key && te(entry.key)) {
    return entry.params ? t(entry.key, entry.params) : t(entry.key)
  }
  return entry.key ?? ''
}

function channelTag(channel: UiChatChannel): string {
  return t(`hud.chat.tabs.${channel}`)
}

async function scrollToBottom(): Promise<void> {
  await nextTick()
  const el = listRef.value
  if (el) el.scrollTop = el.scrollHeight
}

function submitMessage(): void {
  const clean = draft.value.trim()
  if (!clean) return
  notifications.pushChatEntry({
    channel: 'jianghu',
    senderName: props.playerDisplayName.trim() || t('hud.chat.playerSender'),
    text: clean,
    simSeconds: props.simElapsedSeconds,
  })
  draft.value = ''
  if (activeTab.value !== 'all' && activeTab.value !== 'jianghu') {
    activeTab.value = 'all'
  }
  void scrollToBottom()
}

onMounted(() => {
  peekHostReady.value = typeof document !== 'undefined' && Boolean(document.querySelector('#world-chat-peek-host'))
  if (notifications.history.length === 0) {
    notifications.pushChatEntry({
      channel: 'system',
      key: 'hud.chat.welcomeMsg',
      simSeconds: props.simElapsedSeconds,
    })
  }
  initializedHistoryCount = notifications.history.length
  void scrollToBottom()
})

onBeforeUnmount(clearPeekTimers)

watch(
  () => [notifications.history.length, activeTab.value, collapsed.value],
  () => {
    if (!collapsed.value) void scrollToBottom()
  },
)

watch(
  () => {
    const last = notifications.history[notifications.history.length - 1]
    return last ? `${notifications.history.length}:${last.id}:${last.text ?? last.key ?? ''}` : ''
  },
  (nextSig, prevSig) => {
    if (!nextSig || nextSig === prevSig) return
    if (notifications.history.length <= initializedHistoryCount && prevSig === undefined) return
    initializedHistoryCount = notifications.history.length
    triggerPeek()
  },
)

watch(
  () => props.panelOpen,
  (isOpen) => {
    if (!isOpen && !collapsed.value) dismissPeek()
  },
)
</script>

<template>
  <WuxiaCard
    as="aside"
    class="world-chat-card"
    :class="{ 'is-collapsed': collapsed, 'is-four-tabs': visibleTabs.length > 3 }"
    :title="t('hud.chat.title')"
    :data-stage-density="stageDensity"
    data-df-ui
    data-testid="world-chat-card"
  >
    <div class="chat-toolbar">
      <div class="chat-tabs" role="tablist">
        <button
          v-for="tab in visibleTabs"
          :key="tab"
          type="button"
          role="tab"
          class="chat-tab"
          :class="{ 'is-active': activeTab === tab }"
          :aria-selected="activeTab === tab"
          :data-testid="`chat-tab-${tab}`"
          @click="activeTab = tab"
        >
          {{ t(`hud.chat.tabs.${tab}`) }}
        </button>
      </div>
      <div class="chat-toolbar-actions">
        <button
          type="button"
          class="chat-collapse-btn"
          :class="{ 'is-collapsed': collapsed }"
          :title="t(collapsed ? 'hud.chat.expand' : 'hud.chat.collapse')"
          :aria-expanded="!collapsed"
          data-testid="btn-toggle-chat-collapse"
          @click="toggleCollapsed"
        >
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M2.5 4.2L6 7.8L9.5 4.2" />
          </svg>
        </button>
      </div>
    </div>

    <div v-if="!collapsed" ref="listRef" class="chat-feed" role="log" aria-live="polite">
      <p v-if="filteredEntries.length === 0" class="chat-empty">
        {{ t('hud.chat.empty') }}
      </p>
      <div
        v-for="entry in filteredEntries"
        :key="entry.id"
        class="chat-line"
        :class="`is-${entry.channel}`"
      >
        <span class="chat-time">{{ formatClock(entry.simSeconds) }}</span>
        <span class="chat-tag">[{{ channelTag(entry.channel) }}]</span>
        <strong v-if="entry.senderName" class="chat-sender">{{ entry.senderName }}:</strong>
        <span class="chat-text">{{ entryMessage(entry) }}</span>
      </div>
    </div>

    <form v-if="!collapsed && worldMode !== 'solo'" class="chat-compose" @submit.prevent="submitMessage">
      <input
        v-model="draft"
        type="text"
        maxlength="160"
        class="chat-input"
        :placeholder="t('hud.chat.placeholder')"
        :aria-label="t('hud.chat.placeholder')"
        data-testid="world-chat-input"
        @keydown.stop
      >
      <button
        type="submit"
        class="chat-send-btn"
        :disabled="!draft.trim()"
        data-testid="world-chat-send"
      >
        {{ t('hud.chat.sendBtn') }}
      </button>
    </form>
  </WuxiaCard>

  <Teleport to="#world-chat-peek-host" :disabled="!peekHostReady">
    <WuxiaCard
      v-if="peekState !== 'hidden' && peekEntry"
      as="aside"
      class="world-chat-card world-chat-card--peek"
      :class="{ 'is-peeking': peekState === 'peeking', 'is-fading-out': peekState === 'fading' }"
      :title="t('hud.chat.title')"
      :data-stage-density="stageDensity"
      data-testid="world-chat-peek"
      role="status"
      aria-live="polite"
    >
      <div class="chat-feed chat-feed--peek">
        <div
          class="chat-line"
          :class="[`is-${peekEntry.channel}`, peekEntry.tone ? `is-tone-${peekEntry.tone}` : '']"
        >
          <span class="chat-time">{{ formatClock(peekEntry.simSeconds) }}</span>
          <span class="chat-tag">[{{ channelTag(peekEntry.channel) }}]</span>
          <strong v-if="peekEntry.senderName" class="chat-sender">{{ peekEntry.senderName }}:</strong>
          <span class="chat-text">{{ entryMessage(peekEntry) }}</span>
        </div>
      </div>
    </WuxiaCard>
  </Teleport>
</template>

<style scoped>
.world-chat-card.wx-card {
  position: absolute;
  left: 14px;
  bottom: 12px;
  width: 274px;
  height: 164px;
  padding: 28px 11px 8px;
  z-index: 15;
  display: flex;
  flex-direction: column;
  gap: 6px;
  pointer-events: auto;
}

.world-chat-card.wx-card.is-collapsed {
  width: 274px;
  height: 60px;
  padding: 28px 11px 8px;
}

.world-chat-card.wx-card[data-stage-density='compact'] {
  width: 256px;
  height: 146px;
  padding: 28px 10px 8px;
}

.world-chat-card.wx-card[data-stage-density='compact'] .chat-tabs {
  gap: 2px;
}

.world-chat-card.wx-card[data-stage-density='compact'] .chat-tab {
  padding: 2px 5px;
  font-size: 9.8px;
}

.world-chat-card.wx-card.is-four-tabs .chat-toolbar {
  gap: 3px;
}

.world-chat-card.wx-card.is-four-tabs .chat-tabs {
  gap: 2px;
}

.world-chat-card.wx-card.is-four-tabs .chat-tab {
  padding: 2px 4px;
  font-size: 9.4px;
  letter-spacing: -0.02em;
}

.world-chat-card.wx-card[data-stage-density='compact'].is-four-tabs .chat-tab,
.world-chat-card.wx-card[data-stage-density='tight'].is-four-tabs .chat-tab {
  padding: 2px 3px;
  font-size: 8.7px;
  letter-spacing: -0.03em;
}

.world-chat-card.wx-card[data-stage-density='tight'] {
  left: 10px;
  bottom: 10px;
  width: 256px;
  height: 146px;
  padding: 26px 10px 8px;
}

.world-chat-card.wx-card[data-stage-density='tight'] .chat-toolbar {
  gap: 3px;
}

.world-chat-card.wx-card[data-stage-density='tight'] .chat-tabs {
  gap: 2px;
  min-width: 0;
}

.world-chat-card.wx-card[data-stage-density='tight'] .chat-tab {
  padding: 2px 5px;
  font-size: 9.8px;
}

.world-chat-card.wx-card[data-stage-density='tight'] .chat-toolbar-actions {
  gap: 2px;
  flex-shrink: 0;
}

.world-chat-card.wx-card[data-stage-density='tight'] .chat-collapse-btn {
  width: 20px;
  height: 20px;
}

.world-chat-card.wx-card[data-stage-density='compact'].is-collapsed,
.world-chat-card.wx-card[data-stage-density='tight'].is-collapsed {
  width: 256px;
  height: 60px;
  padding: 28px 10px 8px;
}

.world-chat-card :deep(.wx-card-title) {
  font-size: 13px;
}

.world-chat-card :deep(.wx-card__title) {
  top: 9px;
}

.world-chat-card--peek.wx-card {
  height: auto;
  min-height: 0;
  padding: 32px 11px 10px;
  z-index: 16;
  pointer-events: none;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.72);
}

.world-chat-card--peek.is-peeking {
  opacity: 1;
  transition: opacity 180ms ease;
}

.world-chat-card--peek.is-fading-out {
  opacity: 0;
  transition: opacity 900ms ease;
}

.chat-feed--peek {
  flex: none;
  overflow: hidden;
}

.chat-line.is-tone-error .chat-tag,
.chat-line.is-tone-error .chat-text {
  color: #ffb8a8;
}

.chat-line.is-tone-warning .chat-tag {
  color: #f3d078;
}

.chat-line.is-tone-success .chat-tag {
  color: #8eeab8;
}

.chat-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  flex: none;
}

.chat-toolbar-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.chat-tabs {
  display: flex;
  align-items: center;
  gap: 3px;
  min-width: 0;
}

.chat-tab {
  padding: 2px 6px;
  border: 1px solid rgba(201, 154, 74, 0.45);
  border-radius: 2px;
  background: rgba(19, 21, 18, 0.9);
  color: #e6d1a4;
  font-size: 10.5px;
  white-space: nowrap;
  cursor: pointer;
}

.chat-tab.is-active {
  border-color: #e8c35a;
  background: linear-gradient(180deg, #4b3818, #2c200f);
  color: #f9ebc6;
  font-weight: 700;
}

.chat-collapse-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid rgba(185, 153, 83, 0.45);
  border-radius: 2px;
  background: rgba(24, 34, 29, 0.88);
  color: #f3e4c4;
  font-size: 11px;
  cursor: pointer;
}

.chat-collapse-btn.is-collapsed svg {
  transform: rotate(180deg);
}

.chat-collapse-btn:hover {
  border-color: #e8c35a;
}

.chat-feed {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 5px 7px;
  border-radius: 3px;
  background: rgba(8, 12, 10, 0.68);
  border: 1px solid rgba(122, 98, 52, 0.25);
  font-size: 11.5px;
  line-height: 1.4;
}

.chat-feed::-webkit-scrollbar {
  display: none;
}

.chat-empty {
  margin: auto 0;
  text-align: center;
  color: #8c826e;
  font-style: italic;
}

.chat-line {
  color: #e8dec6;
  word-break: break-word;
}

.chat-time {
  color: #8a8270;
  font-size: 10.5px;
  margin-right: 4px;
}

.chat-tag {
  font-weight: 700;
  margin-right: 4px;
  color: #d4ae62;
}

.chat-line.is-loot .chat-tag {
  color: #7ee8b4;
}

.chat-line.is-jianghu .chat-tag {
  color: #f4d68c;
}

.chat-sender {
  color: #ffe4a1;
  margin-right: 4px;
}

.chat-compose {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}

.chat-input {
  flex: 1 1 auto;
  min-width: 0;
  height: 27px;
  padding: 0 8px;
  border: 1px solid rgba(185, 153, 83, 0.45);
  border-radius: 2px;
  background: rgba(9, 14, 11, 0.88);
  color: #f4ead2;
  font-size: 11.5px;
  outline: none;
}

.chat-input:focus {
  border-color: #e8c35a;
}

.chat-send-btn {
  height: 27px;
  padding: 0 11px;
  border: 1px solid rgba(185, 153, 83, 0.65);
  border-radius: 2px;
  background: linear-gradient(180deg, #523e1d, #2d210f);
  color: #f7e3b2;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}

.chat-send-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
</style>
