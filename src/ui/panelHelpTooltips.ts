// Pure presentation helpers building corner (?) mechanics guide tooltip payloads
// for all 11 primary M2 drawers, Du Tien Dao island stations, and standalone modals.

import type { WuxiaTooltipPayload } from '@/composables/useTooltip'
import type { M2DrawerId } from '@/stores/worldHudStore'

type TranslateFn = (key: string, params?: Record<string, string | number>) => string

export type PanelHelpModalId =
  | 'cam_dai'
  | 'ky_ban'
  | 'escort_agency'
  | 'relay_travel'
  | 'boat_travel'
  | 'resource_pools'
  | 'npc_dialog'
  | 'character_creation'
  | 'mount_merchant'
  | 'settings'
  | 'offline_report'

type IslandStationHelpGroup =
  | 'herb_garden'
  | 'medicine'
  | 'poison'
  | 'brewing'
  | 'fishing'
  | 'mining'
  | 'farming'
  | 'cam_dai'
  | 'ky_ban'
  | 'drill'
  | 'default'

const HELP_TOOLTIP_MAX_WIDTH_PX = 460

const STATION_SPOT_GROUP_MAP: Readonly<Record<string, IslandStationHelpGroup>> = {
  art_trong_duoc: 'herb_garden',
  art_y_thuat: 'medicine',
  art_doc_thuat: 'poison',
  art_tuu_nghe: 'brewing',
  art_cau_ca: 'fishing',
  art_khai_khoang: 'mining',
  art_canh_nong: 'farming',
  art_cam_nghe: 'cam_dai',
  art_cam_ky_tra: 'cam_dai',
  art_ky_nghe: 'ky_ban',
}

function resolveIslandStationHelpGroup(spotId: string): IslandStationHelpGroup {
  const direct = STATION_SPOT_GROUP_MAP[spotId]
  if (direct) return direct
  if (spotId.startsWith('drill_')) return 'drill'
  return 'default'
}

function buildPanelHelpPayload(prefix: string, tr: TranslateFn): WuxiaTooltipPayload {
  const badgeKey = `${prefix}.badge`
  const badgeVal = tr(badgeKey)
  return {
    title: tr(`${prefix}.title`),
    badge: badgeVal && badgeVal !== badgeKey ? badgeVal : undefined,
    description: tr(`${prefix}.body`),
    maxWidthPx: HELP_TOOLTIP_MAX_WIDTH_PX,
  }
}

export function buildDrawerHelpTooltip(drawerId: M2DrawerId, tr: TranslateFn): WuxiaTooltipPayload {
  return buildPanelHelpPayload(`panelHelp.drawers.${drawerId}`, tr)
}

export function buildIslandStationHelpTooltip(spotId: string, tr: TranslateFn): WuxiaTooltipPayload {
  const group = resolveIslandStationHelpGroup(spotId)
  return buildPanelHelpPayload(`panelHelp.stations.${group}`, tr)
}

export function buildStandaloneModalHelpTooltip(
  modalId: PanelHelpModalId,
  tr: TranslateFn,
): WuxiaTooltipPayload {
  return buildPanelHelpPayload(`panelHelp.modals.${modalId}`, tr)
}
