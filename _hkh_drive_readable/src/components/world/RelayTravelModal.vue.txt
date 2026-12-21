<script setup lang="ts">
// Unified 0-tab 16:9 Son Ha Do world map with automatic Sea/Land routing and anchored pin popover.
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import WuxiaPanel from '@/components/common/WuxiaPanel.vue'
import { useTooltip } from '@/composables/useTooltip'
import { isDungeonInstanceZoneId } from '@/core/world/dungeonInstanceZones'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import { getResolvedWorldZone } from '@/core/world/WorldZoneRegistry'
import { buildStandaloneModalHelpTooltip } from '@/ui/panelHelpTooltips'
import { wuxiaWorldMapUrl } from '@/ui/wuxiaChrome'
import {
  buildSonHaDoMapLayout,
  SON_HA_DO_VIEWBOX_H,
  SON_HA_DO_VIEWBOX_W,
  type SonHaDoMapNode,
} from './worldMapTravelLayout'
import { resolveZoneTitleKey } from './worldZoneTitles'

interface Props {
  travelZones: readonly WorldZoneDef[]
  unlockedRelayIds: readonly string[]
  unlockedZoneIds?: readonly string[]
  currentZoneId: string
  satKhi: number
  redNameRelayExempt: boolean
  convoyLocked?: boolean
  inCombat?: boolean
  // Preserved as optional no-op prop so legacy callers stay type-compatible (zero tabs rendered).
  mode?: 'relay' | 'boat'
  errorKey?: string | null
  storyFlags?: Readonly<Record<string, boolean>>
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'travel', relayId: string): void
  (e: 'teleportZone', zoneId: string): void
  (e: 'close'): void
}>()

const { t, te, locale } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function resolveText(preferredKey: string, fallbackKey: string, params?: Record<string, string | number>): string {
  if (te(preferredKey)) return params ? t(preferredKey, params) : t(preferredKey)
  if (te(fallbackKey)) return params ? t(fallbackKey, params) : t(fallbackKey)
  return fallbackKey
}

const worldMapArtUrl = wuxiaWorldMapUrl()
const travelHelpTooltip = computed(() => buildStandaloneModalHelpTooltip('relay_travel', tr))
const unlockedRelaySet = computed(() => new Set(props.unlockedRelayIds))

const layout = computed(() =>
  buildSonHaDoMapLayout({
    travelZones: props.travelZones,
    unlockedRelayIds: unlockedRelaySet.value,
    currentZoneId: props.currentZoneId,
    satKhi: props.satKhi,
    redNameRelayExempt: props.redNameRelayExempt,
    convoyLocked: Boolean(props.convoyLocked),
    inCombat: Boolean(props.inCombat),
    storyFlags: props.storyFlags,
  }),
)

const inDungeonInstance = computed(() => isDungeonInstanceZoneId(props.currentZoneId))
const dungeonLockText = computed(() => {
  if (te('relay.errors.in_dungeon_instance')) return t('relay.errors.in_dungeon_instance')
  return locale.value === 'en'
    ? 'Fast travel is disabled inside a Secret Realm — retreat first.'
    : '\u0110ang \u1edf trong B\u00ed C\u1ea3nh \u2014 h\u00e3y r\u00fat lui tr\u01b0\u1edbc khi d\u1ecbch chuy\u1ec3n.'
})
const currentNode = computed(() => layout.value.nodes.find((n) => n.isCurrent) ?? null)
const currentZoneDisplayTitle = computed(() => {
  if (currentNode.value) return formatZoneTitle(currentNode.value.zone)
  const resolved = getResolvedWorldZone(props.currentZoneId)
  if (resolved) return formatZoneTitle(resolved)
  const fallbackKey = resolveZoneTitleKey(props.currentZoneId)
  if (fallbackKey && te(fallbackKey)) return t(fallbackKey)
  return layout.value.nodes[0] ? formatZoneTitle(layout.value.nodes[0].zone) : props.currentZoneId
})
const selectedZoneId = ref<string | null>(null)
const selectedNode = computed(() =>
  selectedZoneId.value ? (layout.value.nodes.find((n) => n.zoneId === selectedZoneId.value) ?? null) : null,
)

watch(
  () => [props.currentZoneId, props.convoyLocked, props.inCombat] as const,
  () => {
    selectedZoneId.value = null
  },
)

onUnmounted(() => {
  hideTooltip()
})

function formatZoneTitle(zone: WorldZoneDef | undefined): string {
  if (!zone) return ''
  const key = resolveZoneTitleKey(zone.id)
  return key && te(key) ? t(key) : zone.name
}

function resolveRouteLabel(node: SonHaDoMapNode): string {
  if (node.routeKind === 'current') return t('relay.currentZoneBadge')
  if (node.routeKind === 'sea' || node.routeSubkind === 'no_harbor') {
    return resolveText('relay.map.routeSea', 'relay.harborBadge')
  }
  if (node.routeSubkind === 'foot_relay') return resolveText('relay.map.routeFootRelay', 'relay.viaFootRelayBadge')
  return resolveText('relay.map.routeLand', 'relay.travelBtn')
}

function resolveDisabledReasonText(node: SonHaDoMapNode): string {
  if (!node.disabledReasonKey) return ''
  if (node.disabledReasonKey === 'relay.errors.in_dungeon_instance' && !te(node.disabledReasonKey)) {
    return dungeonLockText.value
  }
  if (te(node.disabledReasonKey)) return t(node.disabledReasonKey)
  return node.disabledReasonKey
}

function resolveNodeStationName(node: SonHaDoMapNode): string {
  if (!node.targetRelayLabel) return ''
  return node.targetRelayLabel.includes('.') ? tr(node.targetRelayLabel) : node.targetRelayLabel
}

function resolvePinTooltipTitle(node: SonHaDoMapNode): string {
  const title = formatZoneTitle(node.zone)
  if (!node.isDisabled) {
    return `${title} · ${resolveRouteLabel(node)}`
  }
  const reason = resolveDisabledReasonText(node)
  return reason ? `${title} — ${reason}` : title
}

function handleNodeMouseEnter(ev: MouseEvent | FocusEvent, node: SonHaDoMapNode): void {
  const target = ev.currentTarget as HTMLElement | null
  if (!target) return
  const reason = resolveDisabledReasonText(node)
  showTooltip(target, {
    title: formatZoneTitle(node.zone),
    badge: resolveRouteLabel(node),
    description: node.isDisabled ? reason : resolveNodeStationName(node),
  })
}

function handleNodeClick(node: SonHaDoMapNode): void {
  if (node.isDisabled) return
  selectedZoneId.value = selectedZoneId.value === node.zoneId ? null : node.zoneId
}

function commitNodeTravel(node: SonHaDoMapNode): void {
  if (!node.canTravel) return
  if (node.actionType === 'boat') {
    emit('teleportZone', node.zoneId)
    return
  }
  if (node.actionType === 'relay' && node.targetRelayId) {
    emit('travel', node.targetRelayId)
  }
}

function clearSelection(): void {
  selectedZoneId.value = null
}

function resolveStationText(label: string): string {
  return label.includes('.') ? tr(label) : label
}

const panelTitle = computed(() => resolveText('relay.map.panelTitle', 'v3.map.jianghuMapTitle'))
const departLabel = computed(() => resolveText('relay.map.departBtn', 'relay.travelBtn'))
const legendCurrentLabel = computed(() => resolveText('relay.map.legendCurrent', 'relay.currentZoneBadge'))
const legendSeaLabel = computed(() => resolveText('relay.map.legendSea', 'relay.harborBadge'))
const legendLandLabel = computed(() => resolveText('relay.map.legendLand', 'relay.title'))
const legendLockedLabel = computed(() => resolveText('relay.map.legendLocked', 'relay.lockedBadge'))
</script>

<template>
  <div class="relay-backdrop" data-testid="relay-travel-modal" @click.self="emit('close')" @keydown.esc="clearSelection">
    <WuxiaPanel
      variant="paper"
      class="relay-card"
      :title="panelTitle"
      :help-tooltip="travelHelpTooltip"
      help-test-id="travel-help-btn"
    >
      <template #actions>
        <WuxiaButton variant="secondary" size="sm" data-testid="btn-close-relay-modal" @click="emit('close')">
          {{ t('relay.closeBtn') }}
        </WuxiaButton>
      </template>

      <div class="son-ha-do-shell">
        <div v-if="inDungeonInstance || convoyLocked || inCombat || errorKey" class="son-ha-do-alerts">
          <p v-if="inDungeonInstance" class="warn-banner" data-testid="relay-dungeon-lock-banner">
            {{ dungeonLockText }}
          </p>
          <p v-else-if="convoyLocked" class="warn-banner" data-testid="relay-convoy-lock-banner">
            {{ t('relay.errors.convoy_blocks_fast_travel') }}
          </p>
          <p v-else-if="inCombat" class="warn-banner" data-testid="relay-combat-lock-banner">
            {{ t('relay.errors.locked_in_combat') }}
          </p>
          <p v-if="errorKey" class="warn-banner" data-testid="relay-error-banner">{{ tr(errorKey) }}</p>
        </div>

        <div class="son-ha-do-viewport">
          <div class="son-ha-do-canvas">
            <img
              :src="worldMapArtUrl"
              :alt="panelTitle"
              class="son-ha-do-artwork"
              draggable="false"
              @click="clearSelection"
            />
            <svg
              class="son-ha-do-svg"
              :viewBox="`0 0 ${SON_HA_DO_VIEWBOX_W} ${SON_HA_DO_VIEWBOX_H}`"
              preserveAspectRatio="none"
              role="img"
              :aria-label="panelTitle"
              data-testid="boat-world-map-svg"
              @click="clearSelection"
            >
              <line
                v-for="edge in layout.landEdges"
                :key="edge.key"
                :x1="edge.x1"
                :y1="edge.y1"
                :x2="edge.x2"
                :y2="edge.y2"
                class="map-land-edge"
              />
              <path
                v-for="arc in layout.seaArcs"
                :key="arc.key"
                :d="arc.d"
                class="map-sea-arc"
                :class="{ 'is-active': arc.active }"
              />
            </svg>

            <div class="son-ha-do-pins">
              <span
                v-for="node in layout.nodes"
                :key="node.zoneId"
                class="map-pin-slot"
                :class="{
                  'is-current': node.isCurrent,
                  'is-selected': selectedZoneId === node.zoneId,
                  'is-disabled': node.isDisabled,
                }"
                :style="{ left: `${node.xPct}%`, top: `${node.yPct}%` }"
                :tabindex="node.isDisabled ? 0 : -1"
                :title="resolvePinTooltipTitle(node)"
                :data-testid="`map-pin-slot-${node.zoneId}`"
                @mouseenter="handleNodeMouseEnter($event, node)"
                @mouseleave="hideTooltip"
                @focus="handleNodeMouseEnter($event, node)"
                @blur="hideTooltip"
              >
                <button
                  type="button"
                  class="map-pin"
                  :class="[
                    `is-label-${node.labelPlacement}`,
                    {
                      'is-current': node.isCurrent,
                      'is-sea': node.routeKind === 'sea' && !node.isDisabled,
                      'is-land': node.routeKind === 'land' && !node.isDisabled,
                      'is-selected': selectedZoneId === node.zoneId,
                      'is-harbor': node.isHarbor,
                      'is-disabled': node.isDisabled,
                    },
                  ]"
                  :disabled="node.isDisabled"
                  :title="resolvePinTooltipTitle(node)"
                  :aria-label="resolvePinTooltipTitle(node)"
                  :data-harbor="node.isHarbor ? 'true' : 'false'"
                  :data-route-kind="node.routeKind"
                  :data-zone-pin="node.zoneId"
                  :data-testid="`map-node-zone-${node.zoneId}`"
                  @focus="handleNodeMouseEnter($event, node)"
                  @blur="hideTooltip"
                  @click.stop="handleNodeClick(node)"
                >
                  <span class="map-pin-medallion" aria-hidden="true">
                    <span class="map-pin-core" />
                  </span>
                  <span class="map-pin-name">{{ formatZoneTitle(node.zone) }}</span>
                  <span v-if="node.isCurrent" class="map-pin-here-tag">{{ t('relay.currentZoneBadge') }}</span>
                </button>
              </span>
            </div>

            <div
              v-if="selectedNode"
              class="map-popover"
              :class="`is-side-${selectedNode.popoverSide}`"
              :style="{ left: `${selectedNode.popoverLeftPct}%`, top: `${selectedNode.popoverTopPct}%` }"
              data-testid="map-node-popover"
              @click.stop
            >
              <div class="map-popover-head">
                <strong class="map-popover-title">{{ formatZoneTitle(selectedNode.zone) }}</strong>
                <button
                  type="button"
                  class="map-popover-close"
                  data-testid="btn-close-map-popover"
                  aria-label="Close"
                  @click="clearSelection"
                >
                  x
                </button>
              </div>
              <div class="map-popover-meta">
                <span class="route-pill" :class="selectedNode.routeKind === 'sea' ? 'is-sea' : 'is-land'">
                  {{ resolveRouteLabel(selectedNode) }}
                </span>
              </div>
              <p v-if="selectedNode.targetRelayLabel" class="map-popover-station">
                {{ resolveNodeStationName(selectedNode) }}
              </p>
              <WuxiaActionButton
                :filter-art="false"
                size="sm"
                class="map-popover-confirm"
                :disabled="!selectedNode.canTravel"
                data-testid="btn-confirm-map-travel"
                @click="commitNodeTravel(selectedNode)"
              >
                {{ departLabel }}
              </WuxiaActionButton>
            </div>
          </div>
        </div>

        <footer class="son-ha-do-statusbar" data-testid="son-ha-do-statusbar">
          <div class="statusbar-left">
            <span v-if="currentNode || inDungeonInstance" class="status-chip is-gold">
              {{ t('relay.currentZoneBadge') }}: {{ currentZoneDisplayTitle }}
            </span>
            <span class="status-chip">
              {{ tr('v3.map.unlockedRelaysCount', { count: unlockedRelayIds.length }) }}
            </span>
            <span v-if="redNameRelayExempt" class="status-chip is-gold">
              {{ tr('v3.map.relayExemptBadge') }}
            </span>
            <span v-else-if="satKhi > 0" class="status-chip is-crimson">
              {{ tr('v3.map.satKhiWarning', { count: satKhi }) }}
            </span>
          </div>
          <div class="statusbar-legend">
            <span class="legend-item"><i class="legend-dot is-current" />{{ legendCurrentLabel }}</span>
            <span class="legend-item"><i class="legend-dot is-sea" />{{ legendSeaLabel }}</span>
            <span class="legend-item"><i class="legend-dot is-land" />{{ legendLandLabel }}</span>
            <span class="legend-item"><i class="legend-dot is-locked" />{{ legendLockedLabel }}</span>
          </div>
        </footer>

        <!-- Accessible semantic route list preserving legacy test hooks without visual clutter. -->
        <div class="sr-only">
          <div v-for="node in layout.nodes" :key="`sr-${node.zoneId}`" :data-zone-card="node.zoneId" class="zone-card">
            <span>{{ formatZoneTitle(node.zone) }}</span>
            <button
              v-if="node.isHarbor"
              type="button"
              :disabled="node.routeKind !== 'sea' || !node.canTravel"
              :data-testid="`btn-boat-teleport-${node.zoneId}`"
              @click="node.routeKind === 'sea' && node.canTravel && emit('teleportZone', node.zoneId)"
            >
              {{ t('relay.boatTeleportBtn') }}
            </button>
            <div v-for="station in node.relayStations" :key="`sr-r-${station.relayId}`">
              <span>{{ resolveStationText(station.label) }}</span>
              <button
                type="button"
                :disabled="!station.canTravel"
                :data-testid="`btn-travel-relay-${station.relayId}`"
                @click="station.canTravel && emit('travel', station.relayId)"
              >
                {{ t('relay.travelBtn') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </WuxiaPanel>
  </div>
</template>

<style scoped>
.relay-backdrop { position: fixed; inset: 0; z-index: 40; display: flex; align-items: center; justify-content: center; padding: 10px; background: var(--wx-modal-backdrop-bg, rgba(7, 10, 9, 0.86)); pointer-events: auto; }
.relay-card { width: min(1140px, calc(100% - 16px)); height: min(760px, calc(100% - 16px)); box-shadow: 0 22px 52px rgba(0, 0, 0, 0.68); }
.son-ha-do-shell { display: flex; flex-direction: column; gap: 8px; flex: 1 1 auto; min-height: 0; height: 100%; font-family: var(--hk-font-ui); }
.son-ha-do-alerts { display: flex; flex-wrap: wrap; gap: 6px; flex-shrink: 0; }
.warn-banner { margin: 0; padding: 5px 10px; border-radius: 5px; border: 1px solid #9e3525; background: rgba(181, 68, 50, 0.16); color: #7e2114; font-size: 12px; font-weight: 700; }
.son-ha-do-viewport { flex: 1 1 auto; min-height: 0; width: 100%; display: flex; align-items: stretch; justify-content: stretch; }
.son-ha-do-canvas { position: relative; width: 100%; height: 100%; min-height: 0; border-radius: 8px; overflow: hidden; border: 2px solid #8c6731; box-shadow: inset 0 0 26px rgba(48, 32, 14, 0.35), 0 6px 18px rgba(0, 0, 0, 0.25); background: #e6d5b2; }
.son-ha-do-artwork { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: fill; user-select: none; }
.son-ha-do-svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.map-land-edge { stroke: rgba(74, 52, 26, 0.56); stroke-width: 2.2; stroke-dasharray: 6 5; stroke-linecap: round; }
.map-sea-arc { fill: none; stroke: rgba(31, 128, 142, 0.48); stroke-width: 2.4; stroke-dasharray: 7 5; stroke-linecap: round; }
.map-sea-arc.is-active { stroke: rgba(25, 148, 164, 0.85); stroke-width: 3; }
.son-ha-do-pins { position: absolute; inset: 0; pointer-events: none; }
.map-pin-slot { position: absolute; transform: translate(-50%, -50%); width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; pointer-events: auto; z-index: 2; }
.map-pin-slot.is-disabled { cursor: not-allowed; }
.map-pin-slot.is-current, .map-pin-slot.is-selected { z-index: 4; }
.map-pin { position: relative; display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; background: transparent; cursor: pointer; pointer-events: auto; color: #2b1e10; }
.map-pin:disabled { cursor: not-allowed; pointer-events: none; }
.map-pin-medallion { width: 18px; height: 18px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; border: 2px solid #24180b; background: rgba(247, 237, 214, 0.92); box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45); transition: transform 0.14s ease, box-shadow 0.14s ease; }
.map-pin-core { width: 10px; height: 10px; border-radius: 50%; background: #8f8474; }
.map-pin.is-sea .map-pin-core { background: #1b8c9d; }
.map-pin.is-sea .map-pin-medallion { border-color: #104e58; box-shadow: 0 0 0 3px rgba(27, 140, 157, 0.28), 0 2px 6px rgba(0, 0, 0, 0.45); }
.map-pin.is-land .map-pin-core { background: #b96e25; }
.map-pin.is-land .map-pin-medallion { border-color: #5a2b0d; box-shadow: 0 0 0 3px rgba(185, 110, 37, 0.26), 0 2px 6px rgba(0, 0, 0, 0.45); }
.map-pin.is-current .map-pin-core { background: #e2a72e; }
.map-pin.is-current .map-pin-medallion { width: 21px; height: 21px; border-color: #6a4709; box-shadow: 0 0 0 4px rgba(226, 167, 46, 0.42), 0 3px 8px rgba(0, 0, 0, 0.5); }
.map-pin.is-selected .map-pin-medallion { transform: scale(1.18); box-shadow: 0 0 0 4px rgba(246, 209, 107, 0.55), 0 3px 10px rgba(0, 0, 0, 0.55); }
.map-pin.is-disabled:not(.is-current) { opacity: 0.64; }
.map-pin.is-disabled:not(.is-current) .map-pin-core { background: #6c665d; }
.map-pin:not(:disabled):hover .map-pin-medallion { transform: scale(1.15); }
.map-pin-name { position: absolute; white-space: nowrap; padding: 1px 6px; border-radius: 4px; border: 1px solid rgba(112, 82, 42, 0.55); background: rgba(247, 237, 212, 0.92); color: #24190c; font-size: 11px; font-weight: 700; line-height: 1.3; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28); pointer-events: none; }
.map-pin.is-current .map-pin-name { border-color: #9e7426; background: rgba(255, 244, 211, 0.96); color: #5b3d06; }
.map-pin.is-label-above .map-pin-name { bottom: 22px; left: 50%; transform: translateX(-50%); }
.map-pin.is-label-below .map-pin-name { top: 22px; left: 50%; transform: translateX(-50%); }
.map-pin.is-label-left .map-pin-name { right: 23px; top: 50%; transform: translateY(-50%); }
.map-pin.is-label-right .map-pin-name { left: 23px; top: 50%; transform: translateY(-50%); }
.map-pin-here-tag { position: absolute; top: -19px; left: 50%; transform: translateX(-50%); padding: 1px 6px; border-radius: 999px; border: 1px solid #8a6213; background: linear-gradient(180deg, #f7df94 0%, #d49e34 100%); color: #281a04; font-size: 9.5px; font-weight: 800; white-space: nowrap; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35); }
.map-pin.is-label-above .map-pin-here-tag { top: 22px; }
.map-popover { position: absolute; z-index: 6; min-width: 196px; max-width: 240px; padding: 10px 12px; border-radius: 7px; border: 1.5px solid #9b7334; background: rgba(24, 19, 13, 0.94); color: #f4e6c8; box-shadow: 0 12px 28px rgba(0, 0, 0, 0.62); display: flex; flex-direction: column; gap: 7px; }
.map-popover.is-side-left { transform: translate(-100%, -50%); }
.map-popover.is-side-right { transform: translate(0, -50%); }
.map-popover-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.map-popover-title { font-size: 13.5px; color: #f6dc8d; line-height: 1.25; }
.map-popover-close { border: 1px solid rgba(178, 138, 67, 0.4); background: rgba(48, 37, 24, 0.8); color: #e6d4ad; border-radius: 4px; width: 20px; height: 20px; line-height: 1; cursor: pointer; font-size: 11px; }
.map-popover-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.route-pill { padding: 2px 7px; border-radius: 999px; font-size: 11px; font-weight: 700; white-space: nowrap; }
.route-pill.is-sea { border: 1px solid #3c9eb5; background: rgba(31, 123, 142, 0.24); color: #9be5f5; }
.route-pill.is-land { border: 1px solid #c9863c; background: rgba(185, 110, 37, 0.24); color: #f6c989; }
.map-popover-station { margin: 0; font-size: 11.5px; color: #d6c6a7; }
.map-popover-confirm { width: 100%; min-height: 30px; font-size: 12.5px; }
.son-ha-do-statusbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding: 4px 56px 2px 165px; border-top: 1px solid rgba(140, 103, 49, 0.35); flex-shrink: 0; }
.statusbar-left, .statusbar-legend { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.status-chip { padding: 3px 9px; border-radius: 999px; border: 1px solid #b28a43; background: rgba(244, 231, 204, 0.92); color: #302519; font-size: 11.5px; font-weight: 700; }
.status-chip.is-gold { border-color: #9e7426; color: #6c4b11; background: rgba(232, 195, 90, 0.25); }
.status-chip.is-crimson { border-color: #993728; color: #7e2114; background: rgba(181, 68, 50, 0.16); }
.legend-item { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 700; color: #3d2c19; }
.legend-dot { width: 9px; height: 9px; border-radius: 50%; border: 1px solid #24180b; display: inline-block; }
.legend-dot.is-current { background: #e2a72e; }
.legend-dot.is-sea { background: #1b8c9d; }
.legend-dot.is-land { background: #b96e25; }
.legend-dot.is-locked { background: #6c665d; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
</style>
