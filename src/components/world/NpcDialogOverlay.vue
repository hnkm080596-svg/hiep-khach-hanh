<script setup lang="ts">
// Wandering Sword-style lower-screen Wuxia NPC Dialogue Stage (5-Port Modular Shell).
// Ports: (1) Branching Dialogue, (2) Preference-Matched Gifting (0..100 Affinity),
// (3) 1-HP Friendly Spar, (4) Conditional Heart Method Impartation, (5) Specialist Service.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import WuxiaHelpButton from '@/components/common/WuxiaHelpButton.vue'
import { useTypewriterText } from '@/composables/useTypewriterText'
import type { RealmId } from '@/core/foundation/realm'
import type {
  ImpartHeartMethodScrollPort,
  NpcConditionUnmetReason,
  NpcDialogueChoice,
  NpcDialogueContext,
  NpcGiftCategory,
  NpcSparRequest,
} from '@/core/npc/NpcDialogueContracts'
import {
  buildNpcPortSummary,
  clampNpcAffinity,
  evaluateNpcGift,
  executeNpcImpartOffer,
  initiateNpcFriendlySpar,
  resolveDialogueNode,
  selectDialogueChoice,
} from '@/core/npc/NpcInteractionEngine'
import type { OriginId } from '@/data/character/originsCatalog'
import { NPC_GIFT_ITEM_CATALOG, resolveNpcDialogueProfile } from '@/data/npcs/npcDialogueRegistry'
import type { ActiveNpcDialogState } from '@/stores/worldHudStore'
import { buildStandaloneModalHelpTooltip } from '@/ui/panelHelpTooltips'
import { wuxiaIconUrl } from '@/ui/wuxiaChrome'

interface Props {
  dialog: ActiveNpcDialogState
  playerRealmId?: RealmId
  activeSectId?: string | null
  playerOriginId?: OriginId | null
  initialAffinity?: number
  congTuongScore?: number
  selfNeiLi?: number
  selfGenGu?: number
  grantedDialogueNodeIds?: readonly string[]
  completedPrologueStepIds?: readonly string[]
  ownedScrollIds?: readonly string[]
  inventoryMaterials?: Readonly<Record<string, number>>
  impartHeartMethodScroll?: ImpartHeartMethodScrollPort
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'close'): void
  (e: 'openProfession'): void
  (e: 'openService', kind: string): void
  (
    e: 'giftGiven',
    payload: { npcId: string; materialId: string; newAffinity: number; affinityDelta: number },
  ): void
  (
    e: 'dialogueAffinityDelta',
    payload: { npcId: string; nodeId: string; choiceId: string; affinityDelta: number; newAffinity: number },
  ): void
  (e: 'requestSpar', payload: NpcSparRequest): void
  (e: 'impartScroll', payload: { npcId: string; offerId: string; scrollId: string }): void
}>()

const { t, te } = useI18n()

const LEGACY_SERVICE_KINDS = new Set([
  'open_merchant',
  'enter_breakthrough_gate',
  'open_sect_recruitment',
  'open_sect_hall',
])

function tr(key: string, fallback: string, params?: Record<string, string | number>): string {
  if (te(key)) return params ? t(key, params) : t(key)
  return fallback
}

const trHelp = (key: string, params?: Record<string, string | number>): string =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const npcHelpTooltip = computed(() => buildStandaloneModalHelpTooltip('npc_dialog', trHelp))

const profile = computed(() =>
  resolveNpcDialogueProfile(props.dialog.npcId, {
    nameKey: props.dialog.nameKey,
    dialogKey: props.dialog.dialogKey,
    dialogKind: props.dialog.kind,
    ...(props.dialog.professionElement ? { professionElement: props.dialog.professionElement } : {}),
  }),
)

const localAffinity = ref<number>(clampNpcAffinity(props.initialAffinity ?? 0))
const activeNodeId = ref<string>(profile.value.entryNodeId)
const activeSubPanel = ref<'dialogue' | 'gift' | 'impart'>('dialogue')
const overrideText = ref<string | null>(null)
const locallyClaimedScrollIds = ref<string[]>([])
const consumedGiftsByMaterial = ref<Record<string, number>>({})
const localGrantedDialogueNodeIds = ref<string[]>([])

watch(
  () => props.dialog.npcId,
  () => {
    localAffinity.value = clampNpcAffinity(props.initialAffinity ?? 0)
    activeNodeId.value = profile.value.entryNodeId
    activeSubPanel.value = 'dialogue'
    overrideText.value = null
    consumedGiftsByMaterial.value = {}
    localGrantedDialogueNodeIds.value = []
  },
)

watch(
  () => props.initialAffinity,
  (nextAff) => {
    if (typeof nextAff === 'number') {
      localAffinity.value = clampNpcAffinity(nextAff)
    }
  },
)

watch(
  () => props.inventoryMaterials,
  () => {
    consumedGiftsByMaterial.value = {}
  },
)

const grantedDialogueNodeSet = computed(() => {
  const set = new Set<string>(props.grantedDialogueNodeIds ?? [])
  for (const id of localGrantedDialogueNodeIds.value) set.add(id)
  return set
})

const mergedOwnedScrollIds = computed<readonly string[]>(() => {
  const combined = new Set<string>(props.ownedScrollIds ?? [])
  for (const scrollId of locallyClaimedScrollIds.value) combined.add(scrollId)
  return [...combined]
})

const dialogueContext = computed<NpcDialogueContext>(() => ({
  playerRealmId: props.playerRealmId ?? 'postnatal',
  activeSectId: props.activeSectId ?? null,
  playerOriginId: props.playerOriginId ?? null,
  affinity: localAffinity.value,
  completedPrologueStepIds: props.completedPrologueStepIds ?? [],
  ownedScrollIds: mergedOwnedScrollIds.value,
  selfNeiLi: props.selfNeiLi,
  selfGenGu: props.selfGenGu,
  congTuongScore: props.congTuongScore,
}))

const resolvedNode = computed(() =>
  resolveDialogueNode(profile.value, dialogueContext.value, activeNodeId.value),
)

const portSummary = computed(() => buildNpcPortSummary(profile.value, dialogueContext.value))

const isProfessionDialog = computed(
  () => !props.dialog.blockedReason && props.dialog.kind === 'open_profession_master',
)

const resolvedServiceActionKind = computed<string | null>(() => {
  if (props.dialog.blockedReason || isProfessionDialog.value) return null
  if (LEGACY_SERVICE_KINDS.has(props.dialog.kind)) return props.dialog.kind
  return portSummary.value.serviceActionKind
})

const hasServiceAction = computed(() => resolvedServiceActionKind.value !== null)

const blockedBodyKey = computed(() => {
  if (props.dialog.blockedReason === 'sat_khi_locked') return 'npc.satKhiBlocked'
  if (props.dialog.blockedReason === 'sect_restricted') return 'npc.sectRestrictedBlocked'
  if (props.dialog.blockedReason === 'in_breakthrough_arena') return 'npc.inArenaBlocked'
  if (props.dialog.blockedReason === 'npc_parked') return 'npc.parkedServiceHint'
  return props.dialog.dialogKey
})

const speakerName = computed(() =>
  props.dialog.blockedReason
    ? tr('npc.blockedTitle', 'Blocked')
    : tr(props.dialog.nameKey, tr(profile.value.nameKey, props.dialog.npcId)),
)

const speakerTitle = computed(() => {
  if (props.dialog.blockedReason) return tr('npc.roleLabels.blocked', 'Town Law')
  const titleFallbackKey = `npc.roleLabels.${props.dialog.kind}`
  const fallback = te(titleFallbackKey) ? t(titleFallbackKey) : tr('npc.roleLabels.dialog', 'Jianghu')
  return tr(profile.value.titleKey, fallback)
})

const realmLabel = computed(() => tr(`realms.${profile.value.realmId}`, profile.value.realmId))

const fullDialogText = computed(() => {
  if (props.dialog.blockedReason) return tr(blockedBodyKey.value, props.dialog.dialogKey)
  if (overrideText.value !== null) return overrideText.value
  const key = 'npc.dialogue.voices.' + props.dialog.npcId
  if (activeNodeId.value === profile.value.entryNodeId && te(key)) return t(key)
  const rumorKey = 'npc.dialogue.rumorsVoices.' + props.dialog.npcId
  if ((activeNodeId.value === 'fallback_rumors' || activeNodeId.value === 'truong_thon_lore') && te(rumorKey)) return t(rumorKey)
  if (props.dialog.npcId === 'npc_hac_thuy_black_market_merchant' && activeNodeId.value === 'merchant_routes') return t('npc.dialogue.marketRoad')
  const nodeKey = resolvedNode.value.node.textKey
  return tr(nodeKey, tr(props.dialog.dialogKey, nodeKey))
})

const { displayedText, isTyping, finishNow } = useTypewriterText(fullDialogText, { charsPerSec: 56 })

const speakerIconUrl = computed(() => {
  if (props.dialog.kind === 'open_merchant' || profile.value.serviceKind === 'merchant') {
    return wuxiaIconUrl('vendor')
  }
  if (props.dialog.kind === 'open_profession_master' || profile.value.serviceKind === 'forge') {
    return wuxiaIconUrl('production')
  }
  if (
    props.dialog.kind === 'open_sect_recruitment' ||
    props.dialog.kind === 'open_sect_hall' ||
    profile.value.serviceKind === 'sect_gate'
  ) {
    return wuxiaIconUrl('sect')
  }
  return wuxiaIconUrl('character')
})

const ownedGiftItems = computed(() => {
  const bag = props.inventoryMaterials ?? {}
  return NPC_GIFT_ITEM_CATALOG.map((entry) => {
    const owned = Math.max(0, Math.floor(bag[entry.materialId] ?? 0) - (consumedGiftsByMaterial.value[entry.materialId] ?? 0))
    return { ...entry, owned }
  }).filter((entry) => entry.owned > 0)
})

const serviceBtnLabel = computed(() => {
  if (portSummary.value.serviceLabelKey) {
    return tr(portSummary.value.serviceLabelKey, tr('npc.openServiceBtn', 'Service'))
  }
  return tr('npc.openServiceBtn', 'Service')
})

function formatGiftCategory(cat: NpcGiftCategory): string {
  return tr(`npc.dialogue.giftCategories.${cat}`, cat)
}

function formatUnmetReason(reason: NpcConditionUnmetReason): string {
  return tr(`npc.dialogue.unmet.${reason}`, reason)
}

const serviceNote = computed(() => {
  if (props.dialog.blockedReason || overrideText.value) return ''
  const localKey = 'npc.dialogue.notes.' + props.dialog.npcId + '_' + activeNodeId.value
  if (te(localKey)) return t(localKey)
  const key = 'npc.dialogue.notes.' + activeNodeId.value
  return te(key) ? t(key) : ''
})

function choiceHint(choice: NpcDialogueChoice): string {
  const c = choice.condition
  if (c?.requiredOriginId) return t('onboarding.creation.origins.' + c.requiredOriginId + '.name')
  if (c?.minAffinity) return t('npc.dialogue.needAffinity', { n: c.minAffinity })
  if (c?.minCongTuong) return t('npc.dialogue.needCraft', { n: c.minCongTuong })
  if (c?.requiredPrologueStep) return t('prologue.steps.' + c.requiredPrologueStep + '.name')
  return ''
}

function triggerServicePort(): void {
  if (isProfessionDialog.value) {
    emit('openProfession')
    return
  }
  if (resolvedServiceActionKind.value) {
    emit('openService', resolvedServiceActionKind.value)
  }
}

function handleSelectChoice(choiceId: string): void {
  const currentNodeId = resolvedNode.value.node.nodeId
  const outcome = selectDialogueChoice({
    profile: profile.value,
    ctx: dialogueContext.value,
    currentNodeId,
    choiceId,
  })
  if (!outcome.ok) return
  const rewardNodeKey = outcome.nextNodeId ?? `${currentNodeId}:${choiceId}`
  if (outcome.affinityDelta !== 0 && !grantedDialogueNodeSet.value.has(rewardNodeKey)) {
    localGrantedDialogueNodeIds.value = [...localGrantedDialogueNodeIds.value, rewardNodeKey]
    localAffinity.value = outcome.newAffinity
    emit('dialogueAffinityDelta', {
      npcId: profile.value.npcId,
      nodeId: rewardNodeKey,
      choiceId,
      affinityDelta: outcome.affinityDelta,
      newAffinity: outcome.newAffinity,
    })
  }
  overrideText.value = null
  if (outcome.triggerPort === 'service') {
    triggerServicePort()
    return
  }
  if (outcome.triggerPort === 'gift') {
    activeSubPanel.value = 'gift'
    return
  }
  if (outcome.triggerPort === 'impart') {
    activeSubPanel.value = 'impart'
    return
  }
  if (outcome.triggerPort === 'spar') {
    handleInitiateSpar()
    return
  }
  if (outcome.nextNodeId) {
    activeNodeId.value = outcome.nextNodeId
    activeSubPanel.value = 'dialogue'
  }
}

function handleTalkPort(): void {
  activeSubPanel.value = 'dialogue'
  overrideText.value = null
  activeNodeId.value = profile.value.entryNodeId
}

function handleGiveGift(materialId: string): void {
  const outcome = evaluateNpcGift({
    profile: profile.value,
    materialId,
    currentAffinity: localAffinity.value,
    giftCatalog: NPC_GIFT_ITEM_CATALOG,
  })
  if (!outcome.ok) return
  localAffinity.value = outcome.newAffinity
  consumedGiftsByMaterial.value = {
    ...consumedGiftsByMaterial.value,
    [materialId]: (consumedGiftsByMaterial.value[materialId] ?? 0) + 1,
  }
  if (outcome.reactionKey) {
    overrideText.value = tr(outcome.reactionKey, outcome.reactionKey)
  }
  emit('giftGiven', {
    npcId: profile.value.npcId,
    materialId,
    newAffinity: outcome.newAffinity,
    affinityDelta: outcome.affinityDelta,
  })
}

function handleInitiateSpar(): void {
  const outcome = initiateNpcFriendlySpar(profile.value, dialogueContext.value)
  if (!outcome.ok) {
    overrideText.value = tr(
      'npc.dialogue.ports.sparAffinityLocked',
      'Affinity too low for a friendly spar.',
      { affinity: outcome.requiredAffinity ?? 0 },
    )
    return
  }
  overrideText.value = tr(outcome.introKey, 'Ready to spar (stops at 1 HP).')
  emit('requestSpar', outcome.request)
}

function handleImpartOffer(offerId: string): void {
  const port: ImpartHeartMethodScrollPort =
    props.impartHeartMethodScroll ?? (() => ({ ok: false, reason: 'impart_port_unavailable' }))
  const outcome = executeNpcImpartOffer({
    profile: profile.value,
    offerId,
    ctx: dialogueContext.value,
    impartHeartMethodScroll: port,
  })
  if (!outcome.ok || !outcome.scrollId) {
    overrideText.value = tr(
      'npc.dialogue.ports.impartUnavailable',
      'Requirements not yet met.',
    )
    return
  }
  if (!locallyClaimedScrollIds.value.includes(outcome.scrollId)) {
    locallyClaimedScrollIds.value = [...locallyClaimedScrollIds.value, outcome.scrollId]
  }
  overrideText.value = tr('npc.dialogue.ports.impartSuccess', 'Heart Method scroll imparted.')
  emit('impartScroll', {
    npcId: profile.value.npcId,
    offerId,
    scrollId: outcome.scrollId,
  })
}
</script>

<template>
  <div class="npc-dialog-backdrop" data-testid="npc-dialog-overlay" @click.self="emit('close')">
    <article class="ws-stage-frame" data-testid="npc-ws-stage">
      <div class="ws-stage-inner">
        <aside class="ws-portrait-col" aria-hidden="true">
          <div class="ws-portrait-seal">
            <img :src="speakerIconUrl" alt="" />
          </div>
          <span v-if="!dialog.blockedReason" class="ws-realm-pill" data-testid="npc-realm-badge">
            {{ realmLabel }}
          </span>
        </aside>

        <div class="ws-stage-body">
          <header class="ws-header">
            <div class="ws-identity">
              <h3 class="ws-speaker-name" data-testid="npc-speaker-name">{{ speakerName }}</h3>
              <span class="ws-title-pill" data-testid="npc-speaker-title">{{ speakerTitle }}</span>
            </div>

            <div class="ws-header-right">
              <div v-if="!dialog.blockedReason" class="ws-affinity-box" data-testid="npc-affinity-bar">
                <span class="ws-affinity-label">
                  {{ tr('npc.dialogue.affinityLabel', 'Affinity', { value: localAffinity }) }}
                </span>
                <div class="ws-affinity-track">
                  <span class="ws-affinity-fill" :style="{ transform: `scaleX(${Math.max(0, Math.min(1, localAffinity / 100))})` }" />
                </div>
                <span class="ws-affinity-num" data-testid="npc-affinity-value">{{ localAffinity }}/100</span>
              </div>

              <WuxiaHelpButton :tooltip="npcHelpTooltip" variant="dark" test-id="npc-dialog-help-btn" />
              <WuxiaButton variant="secondary" size="sm" data-testid="btn-close-npc-dialog" @click="emit('close')">
                {{ tr('npc.closeBtn', 'Close') }}
              </WuxiaButton>
            </div>
          </header>

          <div
            class="ws-parchment-well"
            :class="{ 'is-typing': isTyping }"
            data-testid="npc-dialog-body-box"
            @click="finishNow"
          >
            <p class="ws-dialog-text">
              <span>{{ displayedText }}</span><span v-if="isTyping" class="ws-typewriter-caret" aria-hidden="true" />
            </p>
          </div>

          <small v-if="serviceNote" class="service-note" data-testid="npc-service-note">{{ serviceNote }}</small>
          <!-- Port 1: Branching Story Dialogue Choices -->
          <div
            v-if="!dialog.blockedReason && activeSubPanel === 'dialogue' && resolvedNode.choices.length > 0"
            class="ws-choice-list"
            data-testid="npc-dialogue-choices"
          >
            <button
              v-for="entry in resolvedNode.choices"
              :key="entry.choice.choiceId"
              type="button"
              class="ws-choice-btn"
              :class="{ 'is-locked': !entry.available }"
              :title="!entry.available ? choiceHint(entry.choice) : undefined"
              :disabled="!entry.available"
              :data-testid="`btn-npc-choice-${entry.choice.choiceId}`"
              @click="handleSelectChoice(entry.choice.choiceId)"
            >
              <span class="ws-choice-bullet" aria-hidden="true">&gt;</span>
              <span class="ws-choice-label">{{ tr(entry.choice.labelKey, entry.choice.choiceId) }}</span>
              <span v-if="!entry.available && entry.unmetReasons[0]" class="ws-choice-lock">
                {{ formatUnmetReason(entry.unmetReasons[0]) }}
              </span>
            </button>
          </div>

          <!-- Port 2: Preference-Matched Gifting Drawer (0..100 Affinity) -->
          <section
            v-if="!dialog.blockedReason && activeSubPanel === 'gift'"
            class="ws-subpanel"
            data-testid="npc-port-gift-panel"
          >
            <div class="ws-subpanel-head">
              <strong class="ws-subpanel-title">{{ tr('npc.dialogue.ports.giftTitle', 'Gift Preferences') }}</strong>
              <div class="ws-pref-tags">
                <span
                  v-for="cat in profile.giftPreferences.favoriteCategories"
                  :key="`fav-${cat}`"
                  class="ws-pref-pill is-fav"
                >
                  {{ formatGiftCategory(cat) }}
                </span>
                <span
                  v-for="cat in profile.giftPreferences.likedCategories"
                  :key="`like-${cat}`"
                  class="ws-pref-pill is-like"
                >
                  {{ formatGiftCategory(cat) }}
                </span>
              </div>
            </div>

            <div v-if="ownedGiftItems.length > 0" class="ws-gift-grid">
              <button
                v-for="item in ownedGiftItems"
                :key="item.materialId"
                type="button"
                class="ws-gift-item-btn"
                :data-testid="`btn-npc-send-gift-${item.materialId}`"
                @click="handleGiveGift(item.materialId)"
              >
                <span class="ws-gift-name">{{ tr(item.nameKey, item.materialId) }}</span>
                <span class="ws-gift-meta">x{{ item.owned }} &middot; {{ formatGiftCategory(item.category) }}</span>
              </button>
            </div>
            <p v-else class="ws-empty-note" data-testid="npc-gift-empty-note">
              {{ tr('npc.dialogue.ports.noOwnedGifts', 'No matching gifts in inventory.') }}
            </p>
          </section>

          <!-- Port 4: Conditional Heart Method / Skill Impartation Drawer -->
          <section
            v-if="!dialog.blockedReason && activeSubPanel === 'impart'"
            class="ws-subpanel"
            data-testid="npc-port-impart-panel"
          >
            <strong class="ws-subpanel-title">{{ tr('npc.dialogue.ports.impartTitle', 'Martial Impartation') }}</strong>
            <div class="ws-impart-list">
              <div
                v-for="entry in portSummary.impartOffers"
                :key="entry.offer.offerId"
                class="ws-impart-row"
                :data-testid="`npc-impart-offer-${entry.offer.offerId}`"
              >
                <div class="ws-impart-info">
                  <strong class="ws-impart-name">{{ tr(entry.offer.titleKey, entry.offer.scrollId) }}</strong>
                  <p class="ws-impart-desc">{{ tr(entry.offer.descKey, entry.offer.scrollId) }}</p>
                </div>
                <span v-if="entry.alreadyOwned" class="ws-impart-badge is-owned">
                  {{ tr('npc.dialogue.ports.alreadyOwnedBadge', 'Learned') }}
                </span>
                <WuxiaActionButton
                  v-else
                  :filter-art="false"
                  :gold="entry.eligible"
                  :disabled="!entry.eligible"
                  :data-testid="`btn-npc-impart-${entry.offer.offerId}`"
                  @click="handleImpartOffer(entry.offer.offerId)"
                >
                  {{
                    entry.eligible
                      ? tr('npc.dialogue.ports.impartClaimBtn', 'Receive Scroll')
                      : formatUnmetReason(entry.unmetReasons[0] ?? 'affinity_too_low')
                  }}
                </WuxiaActionButton>
              </div>
            </div>
          </section>

          <!-- 5-Port Action Bar -->
          <footer v-if="!dialog.blockedReason" class="ws-port-bar" data-testid="npc-port-actions">
            <WuxiaButton
              variant="secondary"
              size="sm"
              data-testid="btn-npc-port-talk"
              @click="handleTalkPort"
            >
              {{ tr('npc.dialogue.ports.talkBtn', 'Talk') }}
            </WuxiaButton>

            <WuxiaButton
              v-if="portSummary.canGift"
              variant="secondary"
              size="sm"
              data-testid="btn-npc-port-gift"
              @click="activeSubPanel = activeSubPanel === 'gift' ? 'dialogue' : 'gift'"
            >
              {{ tr('npc.dialogue.ports.giftBtn', 'Gift') }}
            </WuxiaButton>

            <WuxiaButton
              v-if="portSummary.hasSpar"
              variant="secondary"
              size="sm"
              data-testid="btn-npc-port-spar"
              @click="handleInitiateSpar"
            >
              {{ tr('npc.dialogue.ports.sparBtn', 'Spar 1HP') }}
            </WuxiaButton>

            <WuxiaButton
              v-if="portSummary.hasImpartOffers"
              variant="secondary"
              size="sm"
              data-testid="btn-npc-port-impart"
              @click="activeSubPanel = activeSubPanel === 'impart' ? 'dialogue' : 'impart'"
            >
              {{ tr('npc.dialogue.ports.impartBtn', 'Impart') }}
            </WuxiaButton>

            <div class="ws-port-spacer" />

            <WuxiaActionButton
              v-if="isProfessionDialog"
              :filter-art="false"
              :gold="true"
              data-testid="btn-npc-open-profession"
              @click="emit('openProfession')"
            >
              {{ tr('npc.openProfessionBtn', 'Craft') }}
            </WuxiaActionButton>
            <WuxiaActionButton
              v-else-if="hasServiceAction"
              :filter-art="false"
              :gold="true"
              data-testid="btn-npc-open-service"
              @click="triggerServicePort"
            >
              {{ serviceBtnLabel }}
            </WuxiaActionButton>
          </footer>
        </div>
      </div>
    </article>
  </div>
</template>

<style scoped>
.npc-dialog-backdrop { position: absolute; inset: 0; z-index: 35; display: flex; align-items: flex-end; justify-content: center; padding: 18px 24px 28px; background: linear-gradient(180deg, rgba(6, 9, 8, 0.14) 0%, rgba(6, 9, 8, 0.62) 100%); pointer-events: auto; }
.ws-stage-frame { width: min(880px, 96%); border-radius: 8px; border: 2px solid #b58d46; background: radial-gradient(ellipse at top right, rgba(196, 154, 72, 0.14), transparent 56%), linear-gradient(180deg, #1a1814 0%, #101210 100%); box-shadow: 0 22px 54px rgba(0, 0, 0, 0.8), inset 0 0 0 1px rgba(244, 214, 148, 0.18); padding: 16px 18px 14px; color: #f2e5cb; }
.ws-stage-inner { display: grid; grid-template-columns: 88px minmax(0, 1fr); gap: 16px; align-items: start; }
.ws-portrait-col { display: flex; flex-direction: column; align-items: center; gap: 8px; }
.ws-portrait-seal { width: 78px; height: 78px; border-radius: 50%; border: 2px solid #d4a64a; background: radial-gradient(circle at 36% 32%, #312516, #111512); box-shadow: 0 0 18px rgba(212, 166, 74, 0.28), inset 0 0 12px rgba(0, 0, 0, 0.72); display: grid; place-items: center; }
.ws-portrait-seal img { width: 50px; height: 50px; object-fit: contain; }
.ws-realm-pill { padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(196, 154, 72, 0.58); background: rgba(26, 22, 16, 0.94); font-size: 11px; font-weight: 700; color: #f4d68c; text-align: center; white-space: nowrap; }
.ws-stage-body { min-width: 0; display: flex; flex-direction: column; gap: 10px; }
.ws-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding-bottom: 6px; border-bottom: 1px solid rgba(181, 141, 70, 0.34); }
.ws-identity, .ws-header-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ws-speaker-name { margin: 0; font-size: 18px; font-weight: 800; color: #fae3a8; letter-spacing: 0.02em; }
.ws-title-pill { padding: 2px 9px; border-radius: 999px; border: 1px solid rgba(178, 138, 67, 0.52); background: rgba(34, 28, 18, 0.92); font-size: 11.5px; font-weight: 700; color: #e2cfa4; }
.ws-affinity-box { display: flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px; border: 1px solid rgba(181, 141, 70, 0.36); background: rgba(14, 17, 15, 0.88); }
.ws-affinity-label, .ws-affinity-num { font-size: 11px; color: #dccaa4; font-variant-numeric: tabular-nums; }
.ws-affinity-track { width: 68px; height: 6px; border-radius: 999px; background: rgba(255, 255, 255, 0.1); overflow: hidden; }
.ws-affinity-fill { display: block; width: 100%; height: 100%; background: linear-gradient(90deg, #b8683a, #e8be59); transform-origin: left center; transition: transform 180ms ease; }
.ws-parchment-well { padding: 11px 14px; border-radius: 6px; border: 1px solid rgba(196, 154, 72, 0.34); background: linear-gradient(180deg, rgba(44, 37, 26, 0.84) 0%, rgba(24, 21, 16, 0.92) 100%); box-shadow: inset 0 1px 10px rgba(0, 0, 0, 0.45); }
.ws-parchment-well.is-typing { cursor: pointer; }
.ws-dialog-text { margin: 0; font-size: 14.5px; line-height: 1.58; color: #f8ecd2; }
.ws-typewriter-caret { display: inline-block; width: 2px; height: 14px; margin-left: 3px; vertical-align: -2px; background: #f5cd6d; animation: wx-caret-blink 0.8s steps(2) infinite; }
@keyframes wx-caret-blink { 50% { opacity: 0; } }
.ws-choice-list, .ws-impart-list { display: flex; flex-direction: column; gap: 5px; }
.ws-choice-btn { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; padding: 7px 11px; border-radius: 5px; border: 1px solid rgba(181, 141, 70, 0.38); background: rgba(22, 27, 23, 0.88); color: #f5e6c4; font-size: 13px; cursor: pointer; }
.ws-choice-btn:hover:not(:disabled) { border-color: #ebc266; background: rgba(62, 47, 20, 0.9); }
.ws-choice-btn.is-locked { opacity: 0.56; cursor: not-allowed; }
.ws-choice-bullet { color: #e6ba58; font-weight: 800; }
.ws-choice-label, .ws-impart-info { flex: 1 1 auto; min-width: 0; }
.ws-choice-lock { font-size: 11px; color: #e89b88; }
.ws-subpanel { padding: 10px 12px; border-radius: 6px; border: 1px solid rgba(181, 141, 70, 0.32); background: rgba(14, 18, 15, 0.9); display: flex; flex-direction: column; gap: 8px; }
.ws-subpanel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.ws-subpanel-title { font-size: 12.5px; color: #f5d88f; }
.ws-pref-tags { display: flex; gap: 5px; flex-wrap: wrap; }
.ws-pref-pill { padding: 2px 7px; border-radius: 999px; font-size: 10.5px; font-weight: 700; }
.ws-pref-pill.is-fav { border: 1px solid #e6ba58; background: rgba(230, 186, 88, 0.18); color: #ffe4a1; }
.ws-pref-pill.is-like { border: 1px solid rgba(90, 178, 146, 0.65); background: rgba(63, 166, 139, 0.14); color: #9be8cf; }
.ws-gift-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 6px; }
.ws-gift-item-btn { text-align: left; padding: 6px 9px; border-radius: 5px; border: 1px solid rgba(181, 141, 70, 0.36); background: rgba(28, 32, 27, 0.9); color: #f3e4c4; display: flex; flex-direction: column; gap: 2px; cursor: pointer; }
.ws-gift-item-btn:hover { border-color: #f0c45a; background: rgba(64, 49, 22, 0.85); }
.ws-gift-name { font-size: 12px; font-weight: 700; }
.ws-gift-meta, .ws-empty-note { margin: 0; font-size: 11px; color: #bfb093; }
.ws-impart-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 10px; border-radius: 5px; border: 1px solid rgba(181, 141, 70, 0.28); background: rgba(22, 26, 22, 0.88); }
.ws-impart-name { font-size: 12.5px; color: #fce29e; }
.ws-impart-desc { margin: 2px 0 0; font-size: 11.5px; color: #cbbba0; }
.ws-impart-badge.is-owned { padding: 3px 9px; border-radius: 999px; border: 1px solid #3fa68b; color: #7ce2c5; font-size: 11px; font-weight: 700; }
.ws-port-bar { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; padding-top: 4px; border-top: 1px solid rgba(181, 141, 70, 0.24); }
.ws-port-spacer { flex: 1 1 auto; }
.service-note { display:block; color:#f4ddab; background:#27241f; padding:4px 10px; font-size:13px }
</style>
