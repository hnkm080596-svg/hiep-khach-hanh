<script setup lang="ts">
// Shard selection (40-50 towns vs 15-20 wilderness/roads), Wuxia Peer Inspect cards,
// and <= 30-message World/Shard/Sect chat box.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { resolveZoneTitleKey } from '@/components/world/worldZoneTitles'
import type { RemotePlayerInspectCard } from '@/core/contracts/multiplayer'
import type { M7ActionCommand, M7UiSnapshot } from '@/core/orchestration/SessionM7Actions'

interface Props {
  m7Snapshot: M7UiSnapshot
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M7ActionCommand): void }>()
const { t, te } = useI18n()

const selectedPeerId = ref<string | null>(null)
const chatChannel = ref<'world' | 'shard' | 'sect'>('world')
const chatDraft = ref<string>('')

const inspectedPeer = computed<RemotePlayerInspectCard | null>(() => {
  if (!selectedPeerId.value) return null
  return props.m7Snapshot.nearbyPeers.find((p) => p.peerId === selectedPeerId.value) ?? null
})

function formatZoneName(zoneId: string): string {
  const key = resolveZoneTitleKey(zoneId)
  return key && te(key) ? t(key) : zoneId
}

function formatCombatKit(kitId: string): string {
  const key = `heartMethods.${kitId}.name`
  return te(key) ? t(key) : kitId
}

function formatOutfit(outfitId: string): string {
  const key = `cosmetics.outfits.${outfitId}.name`
  return te(key) ? t(key) : outfitId
}

function formatTitle(titleId: string | null): string {
  if (!titleId) return t('jianghu.achievements.noTitleEquipped')
  const key = `titles.${titleId}.name`
  return te(key) ? t(key) : titleId
}

function submitChat(): void {
  const trimmed = chatDraft.value.trim()
  if (!trimmed) return
  emit('action', {
    kind: 'post_chat',
    senderName: t('multiplayer.chat.defaultSenderName'),
    channel: chatChannel.value,
    text: trimmed,
  })
  chatDraft.value = ''
}
</script>

<template>
  <div class="shard-tab">
    <section class="card">
      <div class="row-between">
        <h3>{{ t('multiplayer.shard.listTitle') }}</h3>
        <span class="meta">
          {{ formatZoneName(m7Snapshot.currentZoneId) }} | {{ t(`multiplayer.regions.${m7Snapshot.regionCategory}`) }}
        </span>
      </div>
      <div class="chip-row">
        <button
          v-for="shard in m7Snapshot.shards"
          :key="shard.shardId"
          type="button"
          class="chip-btn"
          :class="{ 'is-active': m7Snapshot.preferredShardId === shard.shardId }"
          :data-testid="`btn-select-shard-${shard.shardId}`"
          @click="emit('action', { kind: 'join_shard', shardId: shard.shardId })"
        >
          {{ shard.shardId }} ({{ shard.activePlayers }}/{{ shard.maxPlayers }})
        </button>
      </div>
    </section>

    <section class="card">
      <h3>{{ t('multiplayer.shard.peersTitle') }}</h3>
      <div class="chip-row">
        <button
          v-for="peer in m7Snapshot.nearbyPeers"
          :key="peer.peerId"
          type="button"
          class="chip-btn"
          :class="{ 'is-active': inspectedPeer?.peerId === peer.peerId }"
          :data-testid="`btn-inspect-peer-${peer.peerId}`"
          @click="selectedPeerId = selectedPeerId === peer.peerId ? null : peer.peerId"
        >
          {{ peer.displayName }} ({{ t(`multiplayer.stances.${peer.stance}`) }})
        </button>
      </div>

      <article v-if="inspectedPeer" class="inspect-box" data-testid="peer-inspect-card">
        <div class="row-between">
          <strong>{{ inspectedPeer.displayName }}</strong>
          <span class="pill">{{ t(`realms.${inspectedPeer.realmId}`) }}</span>
        </div>
        <div class="kv-grid">
          <span>{{ t('multiplayer.inspect.sectLabel') }}: <strong>{{ inspectedPeer.martialSectId ? t(`sects.${inspectedPeer.martialSectId}.name`) : t('sect.sectless') }}</strong></span>
          <span>{{ t('multiplayer.inspect.kitLabel') }}: <strong>{{ formatCombatKit(inspectedPeer.equippedCombatKitId) }}</strong></span>
          <span>{{ t('multiplayer.inspect.outfitLabel') }}: <strong>{{ formatOutfit(inspectedPeer.equippedOutfitId) }}</strong></span>
          <span>{{ t('multiplayer.inspect.titleLabel') }}: <strong>{{ formatTitle(inspectedPeer.equippedTitleId) }}</strong></span>
          <span>{{ t('multiplayer.inspect.stanceLabel') }}: <strong>{{ t(`multiplayer.stances.${inspectedPeer.stance}`) }}</strong></span>
          <span>{{ t('multiplayer.inspect.zoneLabel') }}: <strong>{{ formatZoneName(inspectedPeer.zoneId) }}</strong></span>
        </div>
      </article>
    </section>

    <section class="card">
      <h3>{{ t('multiplayer.chat.title') }}</h3>
      <div class="chat-log" data-testid="world-chat-list">
        <p v-if="m7Snapshot.worldChatHistory.length === 0" class="meta">
          {{ t('multiplayer.chat.emptyHint') }}
        </p>
        <div v-for="msg in m7Snapshot.worldChatHistory" :key="msg.messageId" class="chat-line">
          <span class="chan-pill">{{ t(`multiplayer.chat.channels.${msg.channel}`) }}</span>
          <strong>{{ msg.senderName }}:</strong>
          <span>{{ msg.text }}</span>
        </div>
      </div>
      <form class="chat-form" @submit.prevent="submitChat">
        <select v-model="chatChannel" class="chan-select" data-testid="select-chat-channel">
          <option value="world">{{ t('multiplayer.chat.channels.world') }}</option>
          <option value="shard">{{ t('multiplayer.chat.channels.shard') }}</option>
          <option value="sect">{{ t('multiplayer.chat.channels.sect') }}</option>
        </select>
        <input
          v-model="chatDraft"
          type="text"
          maxlength="240"
          class="chat-input"
          :placeholder="t('multiplayer.chat.placeholder')"
          data-testid="input-world-chat"
        />
        <button
          type="button"
          class="act-btn primary"
          data-testid="btn-send-world-chat"
          @click="submitChat"
        >
          {{ t('multiplayer.chat.sendBtn') }}
        </button>
      </form>
    </section>
  </div>
</template>

<style scoped>
.shard-tab {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card,
.inspect-box {
  padding: 9px 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.inspect-box {
  background: #121915;
  border-color: #6b5b34;
}
.row-between,
.chip-row,
.chat-form {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.chip-row {
  justify-content: flex-start;
}
.kv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 4px 10px;
  font-size: 11px;
  color: #c5d6cb;
}
.chat-log {
  max-height: 135px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px;
  border: 1px solid #28362e;
  border-radius: 4px;
  background: #101613;
}
.chat-line {
  font-size: 11.5px;
  color: #e6dac3;
  display: flex;
  gap: 5px;
  align-items: baseline;
  flex-wrap: wrap;
}
.card h3 {
  margin: 0;
  font-size: 13px;
  color: #e6c678;
}
.meta {
  margin: 0;
  font-size: 11px;
  color: #b7cabd;
}
.pill,
.chan-pill {
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 10px;
  border: 1px solid #485e4f;
  background: #131a16;
  color: #d7e4da;
}
.chan-select,
.chat-input {
  padding: 4px 7px;
  border: 1px solid #485e4f;
  border-radius: 4px;
  background: #18211c;
  color: #efe5cf;
  font-size: 11px;
}
.chat-input {
  flex: 1;
  min-width: 160px;
}
.chip-btn,
.act-btn {
  padding: 4px 8px;
  border: 1px solid #485e4f;
  border-radius: 4px;
  background: #1f2b24;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
.chip-btn.is-active,
.act-btn.primary {
  border-color: #d6b262;
  color: #f4d68c;
  background: #302816;
}
</style>
