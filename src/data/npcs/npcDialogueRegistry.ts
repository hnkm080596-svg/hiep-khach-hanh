// Declarative 5-Port NPC Dialogue Profile Registry & 5-Category Gift Catalog (v3.2).
// Covers canonical service NPCs (Merchant Guild, Forge Master, Mount Merchant, Escort Chief,
// Relay Station Master, Sect Gate Envoy) plus a clean fallback profile for parked world NPCs.

import type {
  NpcDialogueProfile,
  NpcGiftCatalogItem,
  NpcServiceKind,
} from '../../core/npc/NpcDialogueContracts'
import type { RealmId } from '../../core/foundation/realm'
import { resolveDedicatedNpcProfile } from './npcDedicatedProfiles'

export const NPC_GIFT_ITEM_CATALOG: readonly NpcGiftCatalogItem[] = [
  // Category 1: Wines (Tuu Phuong)
  { materialId: 'ruou_thieu_dao_tu', category: 'wines', nameKey: 'materials.ruou_thieu_dao_tu' },
  { materialId: 'ruou_nu_nhi_hong', category: 'wines', nameKey: 'materials.ruou_nu_nhi_hong' },
  { materialId: 'ruou_truc_diep_thanh', category: 'wines', nameKey: 'materials.ruou_truc_diep_thanh' },
  { materialId: 'ruou_do_khang', category: 'wines', nameKey: 'materials.ruou_do_khang' },
  { materialId: 'ruou_hau_nhi', category: 'wines', nameKey: 'materials.ruou_hau_nhi' },
  { materialId: 'ruou_tuy_sinh_mong_tu', category: 'wines', nameKey: 'materials.ruou_tuy_sinh_mong_tu' },
  // Category 2: Herbs (Vuon Duoc)
  { materialId: 'cam_thao', category: 'herbs', nameKey: 'materials.cam_thao' },
  { materialId: 'duong_quy', category: 'herbs', nameKey: 'materials.duong_quy' },
  { materialId: 'tam_that', category: 'herbs', nameKey: 'materials.tam_that' },
  { materialId: 'phuc_linh', category: 'herbs', nameKey: 'materials.phuc_linh' },
  { materialId: 'kim_ngan_hoa', category: 'herbs', nameKey: 'materials.kim_ngan_hoa' },
  { materialId: 'linh_chi', category: 'herbs', nameKey: 'materials.linh_chi' },
  // Category 3: Fish (Cau Ca)
  { materialId: 'ca_chep_thanh_giang', category: 'fish', nameKey: 'materials.ca_chep_thanh_giang' },
  { materialId: 'ca_tram_co', category: 'fish', nameKey: 'materials.ca_tram_co' },
  { materialId: 'ca_loc_hac_thuy', category: 'fish', nameKey: 'materials.ca_loc_hac_thuy' },
  { materialId: 'ngan_ngu_thai_ho', category: 'fish', nameKey: 'materials.ngan_ngu_thai_ho' },
  { materialId: 'ca_que_kim_tuyen', category: 'fish', nameKey: 'materials.ca_que_kim_tuyen' },
  // Category 4: Forging Ores (Khoang Thach)
  { materialId: 'quang_sat', category: 'forging_ores', nameKey: 'materials.quang_sat' },
  { materialId: 'tinh_luyen_thiet', category: 'forging_ores', nameKey: 'materials.tinh_luyen_thiet' },
  { materialId: 'doan_bao_thach', category: 'forging_ores', nameKey: 'materials.doan_bao_thach' },
  { materialId: 'huyen_thiet_tinh', category: 'forging_ores', nameKey: 'materials.huyen_thiet_tinh' },
  // Category 5: Silk (Nuoi Tam)
  { materialId: 'to_tam', category: 'silk', nameKey: 'materials.to_tam' },
  { materialId: 'lua_tuyet', category: 'silk', nameKey: 'materials.lua_tuyet' },
]

const MERCHANT_GUILD_PROFILE: NpcDialogueProfile = {
  npcId: 'npc_gia_hung_merchant',
  nameKey: 'npc.gia_hung_merchant.name',
  titleKey: 'npc.dialogue.profiles.merchant.title',
  realmId: 'postnatal',
  entryNodeId: 'merchant_root',
  dialogueNodes: [
    {
      nodeId: 'merchant_root',
      textKey: 'npc.dialogue.profiles.merchant.nodes.root',
      speakerMood: 'warm',
      choices: [
        {
          choiceId: 'ask_trade_routes',
          labelKey: 'npc.dialogue.profiles.merchant.choices.tradeRoutes',
          nextNodeId: 'merchant_routes',
        },
        {
          choiceId: 'origin_merchant_salute',
          labelKey: 'npc.dialogue.profiles.merchant.choices.originSalute',
          nextNodeId: 'merchant_origin_kin',
          condition: { requiredOriginId: 'thuong_gia' },
          affinityDelta: 6,
        },
        {
          choiceId: 'open_shop_service',
          labelKey: 'npc.dialogue.profiles.merchant.choices.openShop',
          nextNodeId: null,
          triggerPort: 'service',
        },
      ],
    },
    {
      nodeId: 'merchant_routes',
      textKey: 'npc.dialogue.profiles.merchant.nodes.routes',
      speakerMood: 'neutral',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'merchant_root',
        },
      ],
    },
    {
      nodeId: 'merchant_origin_kin',
      textKey: 'npc.dialogue.profiles.merchant.nodes.originKin',
      speakerMood: 'proud',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'merchant_root',
        },
      ],
    },
  ],
  giftPreferences: {
    enabled: true,
    favoriteCategories: ['silk', 'wines'],
    likedCategories: ['forging_ores'],
    favoriteMaterialIds: ['lua_tuyet', 'ruou_nu_nhi_hong'],
    reactions: {
      favoriteKey: 'npc.dialogue.profiles.merchant.gifts.favorite',
      likedKey: 'npc.dialogue.profiles.merchant.gifts.liked',
      neutralKey: 'npc.dialogue.profiles.merchant.gifts.neutral',
    },
  },
  sparConfig: null,
  impartOffers: [
    {
      offerId: 'merchant_impart_kim_nhan',
      scrollId: 'giang_ho_huyen_am_tieu_phap',
      titleKey: 'npc.dialogue.profiles.merchant.impart.huyenAmTitle',
      descKey: 'npc.dialogue.profiles.merchant.impart.huyenAmDesc',
      condition: { minAffinity: 40 },
    },
  ],
  serviceKind: 'merchant',
  serviceActionKind: 'open_merchant',
  serviceLabelKey: 'npc.dialogue.services.merchant',
}

const FORGE_MASTER_PROFILE: NpcDialogueProfile = {
  npcId: 'npc_master_metal',
  nameKey: 'npc.master_metal.name',
  titleKey: 'npc.dialogue.profiles.forge.title',
  realmId: 'innate',
  entryNodeId: 'forge_root',
  dialogueNodes: [
    {
      nodeId: 'forge_root',
      textKey: 'npc.dialogue.profiles.forge.nodes.root',
      speakerMood: 'stern',
      choices: [
        {
          choiceId: 'ask_forging_craft',
          labelKey: 'npc.dialogue.profiles.forge.choices.forgingCraft',
          nextNodeId: 'forge_craft_lore',
        },
        {
          choiceId: 'innate_tempering_talk',
          labelKey: 'npc.dialogue.profiles.forge.choices.innateTempering',
          nextNodeId: 'forge_innate_secret',
          condition: { minCongTuong: 30 },
          affinityDelta: 5,
        },
        {
          choiceId: 'open_forge_service',
          labelKey: 'npc.dialogue.profiles.forge.choices.openForge',
          nextNodeId: null,
          triggerPort: 'service',
        },
      ],
    },
    {
      nodeId: 'forge_craft_lore',
      textKey: 'npc.dialogue.profiles.forge.nodes.craftLore',
      speakerMood: 'neutral',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'forge_root',
        },
      ],
    },
    {
      nodeId: 'forge_innate_secret',
      textKey: 'npc.dialogue.profiles.forge.nodes.innateSecret',
      speakerMood: 'proud',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'forge_root',
        },
      ],
    },
  ],
  giftPreferences: {
    enabled: true,
    favoriteCategories: ['forging_ores', 'wines'],
    likedCategories: ['silk'],
    favoriteMaterialIds: ['tinh_luyen_thiet', 'ruou_thieu_dao_tu'],
    reactions: {
      favoriteKey: 'npc.dialogue.profiles.forge.gifts.favorite',
      likedKey: 'npc.dialogue.profiles.forge.gifts.liked',
      neutralKey: 'npc.dialogue.profiles.forge.gifts.neutral',
    },
  },
  sparConfig: {
    enabled: true,
    opponentId: 'spar_forge_master',
    recommendedRealm: 'postnatal',
    stopAtHp: 1,
    minAffinity: 10,
    introKey: 'npc.dialogue.profiles.forge.spar.intro',
    victoryKey: 'npc.dialogue.profiles.forge.spar.victory',
    defeatKey: 'npc.dialogue.profiles.forge.spar.defeat',
  },
  impartOffers: [
    {
      offerId: 'forge_impart_huyen_nguyen',
      scrollId: 'giang_ho_cuong_phong_dao_phap',
      titleKey: 'npc.dialogue.profiles.forge.impart.cuongPhongTitle',
      descKey: 'npc.dialogue.profiles.forge.impart.cuongPhongDesc',
      condition: { minAffinity: 30, requiredPrologueStep: 'PROLOGUE_04' },
    },
  ],
  serviceKind: 'forge',
  serviceActionKind: 'open_profession_master',
  serviceLabelKey: 'npc.dialogue.services.forge',
}

const MOUNT_MERCHANT_PROFILE: NpcDialogueProfile = {
  npcId: 'npc_ma_phu',
  nameKey: 'npc.dialogue.profiles.mount_merchant.name',
  titleKey: 'npc.dialogue.profiles.mount_merchant.title',
  realmId: 'postnatal',
  entryNodeId: 'mount_root',
  dialogueNodes: [
    {
      nodeId: 'mount_root',
      textKey: 'npc.dialogue.profiles.mount_merchant.nodes.root',
      speakerMood: 'warm',
      choices: [
        {
          choiceId: 'ask_steeds',
          labelKey: 'npc.dialogue.profiles.mount_merchant.choices.askSteeds',
          nextNodeId: 'mount_steeds_lore',
        },
        {
          choiceId: 'origin_du_hiep_chat',
          labelKey: 'npc.dialogue.profiles.mount_merchant.choices.duHiepChat',
          nextNodeId: 'mount_du_hiep',
          condition: { requiredOriginId: 'du_hiep' },
          affinityDelta: 6,
        },
        {
          choiceId: 'open_mount_service',
          labelKey: 'npc.dialogue.profiles.mount_merchant.choices.openMount',
          nextNodeId: null,
          triggerPort: 'service',
        },
      ],
    },
    {
      nodeId: 'mount_steeds_lore',
      textKey: 'npc.dialogue.profiles.mount_merchant.nodes.steedsLore',
      speakerMood: 'neutral',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'mount_root',
        },
      ],
    },
    {
      nodeId: 'mount_du_hiep',
      textKey: 'npc.dialogue.profiles.mount_merchant.nodes.duHiep',
      speakerMood: 'warm',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'mount_root',
        },
      ],
    },
  ],
  giftPreferences: {
    enabled: true,
    favoriteCategories: ['herbs', 'wines'],
    likedCategories: ['fish'],
    favoriteMaterialIds: ['cam_thao', 'ruou_truc_diep_thanh'],
    reactions: {
      favoriteKey: 'npc.dialogue.profiles.mount_merchant.gifts.favorite',
      likedKey: 'npc.dialogue.profiles.mount_merchant.gifts.liked',
      neutralKey: 'npc.dialogue.profiles.mount_merchant.gifts.neutral',
    },
  },
  sparConfig: null,
  impartOffers: [],
  serviceKind: 'mount_merchant',
  serviceActionKind: 'open_mount_merchant',
  serviceLabelKey: 'npc.dialogue.services.mount_merchant',
}

const ESCORT_AGENCY_PROFILE: NpcDialogueProfile = {
  npcId: 'npc_lac_duong_escort',
  nameKey: 'npc.lac_duong_escort.name',
  titleKey: 'npc.dialogue.profiles.escort_agency.title',
  realmId: 'innate',
  entryNodeId: 'escort_root',
  dialogueNodes: [
    {
      nodeId: 'escort_root',
      textKey: 'npc.dialogue.profiles.escort_agency.nodes.root',
      speakerMood: 'stern',
      choices: [
        {
          choiceId: 'ask_escort_rules',
          labelKey: 'npc.dialogue.profiles.escort_agency.choices.escortRules',
          nextNodeId: 'escort_rules_lore',
        },
        {
          choiceId: 'open_escort_service',
          labelKey: 'npc.dialogue.profiles.escort_agency.choices.openEscort',
          nextNodeId: null,
          triggerPort: 'service',
        },
      ],
    },
    {
      nodeId: 'escort_rules_lore',
      textKey: 'npc.dialogue.profiles.escort_agency.nodes.rulesLore',
      speakerMood: 'neutral',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'escort_root',
        },
      ],
    },
  ],
  giftPreferences: {
    enabled: true,
    favoriteCategories: ['wines', 'fish'],
    likedCategories: ['forging_ores'],
    favoriteMaterialIds: ['ruou_do_khang', 'ca_loc_hac_thuy'],
    reactions: {
      favoriteKey: 'npc.dialogue.profiles.escort_agency.gifts.favorite',
      likedKey: 'npc.dialogue.profiles.escort_agency.gifts.liked',
      neutralKey: 'npc.dialogue.profiles.escort_agency.gifts.neutral',
    },
  },
  sparConfig: {
    enabled: true,
    opponentId: 'spar_escort_chief',
    recommendedRealm: 'innate',
    stopAtHp: 1,
    introKey: 'npc.dialogue.profiles.escort_agency.spar.intro',
    victoryKey: 'npc.dialogue.profiles.escort_agency.spar.victory',
    defeatKey: 'npc.dialogue.profiles.escort_agency.spar.defeat',
  },
  impartOffers: [
    {
      offerId: 'escort_impart_huyen_nguyen',
      scrollId: 'giang_ho_ngu_phong_kiem_quyet',
      titleKey: 'npc.dialogue.profiles.escort_agency.impart.nguPhongTitle',
      descKey: 'npc.dialogue.profiles.escort_agency.impart.nguPhongDesc',
      condition: { minAffinity: 50 },
    },
  ],
  serviceKind: 'escort_agency',
  serviceActionKind: 'open_escort_agency',
  serviceLabelKey: 'npc.dialogue.services.escort_agency',
}

const RELAY_STATION_PROFILE: NpcDialogueProfile = {
  npcId: 'npc_tram_dich',
  nameKey: 'npc.dialogue.profiles.relay_station.name',
  titleKey: 'npc.dialogue.profiles.relay_station.title',
  realmId: 'postnatal',
  entryNodeId: 'relay_root',
  dialogueNodes: [
    {
      nodeId: 'relay_root',
      textKey: 'npc.dialogue.profiles.relay_station.nodes.root',
      speakerMood: 'neutral',
      choices: [
        {
          choiceId: 'ask_ferry_and_relay',
          labelKey: 'npc.dialogue.profiles.relay_station.choices.askFerry',
          nextNodeId: 'relay_network_lore',
        },
        {
          choiceId: 'prologue_arrival_note',
          labelKey: 'npc.dialogue.profiles.relay_station.choices.prologueArrival',
          nextNodeId: 'relay_prologue_greeting',
          condition: { requiredPrologueStep: 'PROLOGUE_03' },
        },
        {
          choiceId: 'open_relay_service',
          labelKey: 'npc.dialogue.profiles.relay_station.choices.openRelay',
          nextNodeId: null,
          triggerPort: 'service',
        },
      ],
    },
    {
      nodeId: 'relay_network_lore',
      textKey: 'npc.dialogue.profiles.relay_station.nodes.networkLore',
      speakerMood: 'neutral',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'relay_root',
        },
      ],
    },
    {
      nodeId: 'relay_prologue_greeting',
      textKey: 'npc.dialogue.profiles.relay_station.nodes.prologueGreeting',
      speakerMood: 'warm',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'relay_root',
        },
      ],
    },
  ],
  giftPreferences: {
    enabled: true,
    favoriteCategories: ['fish', 'herbs'],
    likedCategories: ['wines'],
    favoriteMaterialIds: ['ca_chep_thanh_giang', 'duong_quy'],
    reactions: {
      favoriteKey: 'npc.dialogue.profiles.relay_station.gifts.favorite',
      likedKey: 'npc.dialogue.profiles.relay_station.gifts.liked',
      neutralKey: 'npc.dialogue.profiles.relay_station.gifts.neutral',
    },
  },
  sparConfig: null,
  impartOffers: [],
  serviceKind: 'relay_station',
  serviceActionKind: 'open_relay_station',
  serviceLabelKey: 'npc.dialogue.services.relay_station',
}

const SECT_GATE_ENVOY_PROFILE: NpcDialogueProfile = {
  npcId: 'npc_gia_hung_thieu_lam_envoy',
  nameKey: 'npc.thieu_lam_envoy.name',
  titleKey: 'npc.dialogue.profiles.sect_gate.title',
  realmId: 'grandmaster',
  entryNodeId: 'sect_gate_root',
  dialogueNodes: [
    {
      nodeId: 'sect_gate_root',
      textKey: 'npc.dialogue.profiles.sect_gate.nodes.root',
      speakerMood: 'mysterious',
      choices: [
        {
          choiceId: 'ask_sect_path',
          labelKey: 'npc.dialogue.profiles.sect_gate.choices.askSectPath',
          nextNodeId: 'sect_gate_path',
        },
        {
          choiceId: 'origin_phat_dao_resonance',
          labelKey: 'npc.dialogue.profiles.sect_gate.choices.phatDaoResonance',
          nextNodeId: 'sect_gate_phat_dao',
          condition: { requiredOriginId: 'phat_dao_duyen' },
          affinityDelta: 8,
        },
        {
          choiceId: 'affinity_inner_counsel',
          labelKey: 'npc.dialogue.profiles.sect_gate.choices.innerCounsel',
          nextNodeId: 'sect_gate_inner',
          condition: { minAffinity: 25 },
        },
        {
          choiceId: 'open_sect_service',
          labelKey: 'npc.dialogue.profiles.sect_gate.choices.openSectGate',
          nextNodeId: null,
          triggerPort: 'service',
        },
      ],
    },
    {
      nodeId: 'sect_gate_path',
      textKey: 'npc.dialogue.profiles.sect_gate.nodes.pathLore',
      speakerMood: 'neutral',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'sect_gate_root',
        },
      ],
    },
    {
      nodeId: 'sect_gate_phat_dao',
      textKey: 'npc.dialogue.profiles.sect_gate.nodes.phatDao',
      speakerMood: 'warm',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'sect_gate_root',
        },
      ],
    },
    {
      nodeId: 'sect_gate_inner',
      textKey: 'npc.dialogue.profiles.sect_gate.nodes.innerCounsel',
      speakerMood: 'mysterious',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'sect_gate_root',
        },
      ],
    },
  ],
  giftPreferences: {
    enabled: true,
    favoriteCategories: ['herbs', 'silk'],
    likedCategories: ['forging_ores'],
    favoriteMaterialIds: ['tam_that', 'to_tam'],
    reactions: {
      favoriteKey: 'npc.dialogue.profiles.sect_gate.gifts.favorite',
      likedKey: 'npc.dialogue.profiles.sect_gate.gifts.liked',
      neutralKey: 'npc.dialogue.profiles.sect_gate.gifts.neutral',
    },
  },
  sparConfig: {
    enabled: true,
    opponentId: 'spar_sect_gate_envoy',
    recommendedRealm: 'postnatal',
    stopAtHp: 1,
    introKey: 'npc.dialogue.profiles.sect_gate.spar.intro',
    victoryKey: 'npc.dialogue.profiles.sect_gate.spar.victory',
    defeatKey: 'npc.dialogue.profiles.sect_gate.spar.defeat',
  },
  impartOffers: [
    {
      offerId: 'sect_gate_impart_tho_nap',
      scrollId: 'thieu_lam_thien_tong_van_thu',
      titleKey: 'npc.dialogue.profiles.sect_gate.impart.thienTongTitle',
      descKey: 'npc.dialogue.profiles.sect_gate.impart.thienTongDesc',
      condition: { minAffinity: 20, requiredSectId: 'thieu_lam' },
    },
    {
      offerId: 'sect_gate_impart_kim_nhan',
      scrollId: 'vo_dang_noi_dan_tam_phap',
      titleKey: 'npc.dialogue.profiles.sect_gate.impart.thieuDuongTitle',
      descKey: 'npc.dialogue.profiles.sect_gate.impart.thieuDuongDesc',
      condition: { minAffinity: 60, minSelfNeiLi: 45, requiredSectId: 'vo_dang' },
    },
  ],
  serviceKind: 'sect_gate',
  serviceActionKind: 'open_sect_recruitment',
  serviceLabelKey: 'npc.dialogue.services.sect_gate',
}

export const NPC_DIALOGUE_PROFILES: readonly NpcDialogueProfile[] = [
  MERCHANT_GUILD_PROFILE,
  FORGE_MASTER_PROFILE,
  MOUNT_MERCHANT_PROFILE,
  ESCORT_AGENCY_PROFILE,
  RELAY_STATION_PROFILE,
  SECT_GATE_ENVOY_PROFILE,
]

const PROFILE_ALIAS_TO_CANONICAL_ID: Readonly<Record<string, string>> = {
  npc_lac_duong_merchant: 'npc_gia_hung_merchant',
  npc_thuong_nhan: 'npc_gia_hung_merchant',
  npc_hac_thuy_black_market_merchant: 'npc_gia_hung_merchant',
  npc_thuong_hoi: 'npc_gia_hung_merchant',
  npc_lac_duong_master_metal: 'npc_master_metal',
  npc_hac_thuy_smithy: 'npc_master_metal',
  npc_lo_ren: 'npc_master_metal',
  npc_town_ma_phu: 'npc_ma_phu',
  npc_gia_hung_ma_phu: 'npc_ma_phu',
  npc_lac_duong_ma_phu: 'npc_ma_phu',
  npc_hac_thuy_ma_phu: 'npc_ma_phu',
  npc_hac_thuy_convoy_master: 'npc_lac_duong_escort',
  npc_tong_tieu_dau: 'npc_lac_duong_escort',
  npc_son_mon_tiep_dan: 'npc_gia_hung_thieu_lam_envoy',
}

const PROFILES_BY_ID: ReadonlyMap<string, NpcDialogueProfile> = new Map(
  NPC_DIALOGUE_PROFILES.map((profile) => [profile.npcId, profile]),
)

const DIALOG_KIND_TO_SERVICE: Readonly<Record<string, { readonly kind: NpcServiceKind; readonly labelKey: string }>> = {
  open_merchant: { kind: 'merchant', labelKey: 'npc.dialogue.services.merchant' },
  open_profession_master: { kind: 'forge', labelKey: 'npc.dialogue.services.forge' },
  open_mount_merchant: { kind: 'mount_merchant', labelKey: 'npc.dialogue.services.mount_merchant' },
  open_escort_agency: { kind: 'escort_agency', labelKey: 'npc.dialogue.services.escort_agency' },
  open_relay_station: { kind: 'relay_station', labelKey: 'npc.dialogue.services.relay_station' },
  open_sect_recruitment: { kind: 'sect_gate', labelKey: 'npc.dialogue.services.sect_gate' },
  open_sect_hall: { kind: 'sect_gate', labelKey: 'npc.dialogue.services.sect_gate' },
}

export interface ResolveNpcProfileFallbackHints {
  readonly nameKey?: string
  readonly dialogKey?: string
  readonly dialogKind?: string
  readonly professionElement?: string
  readonly realmId?: RealmId
}

function createFallbackNpcDialogueProfile(
  npcId: string,
  hints?: ResolveNpcProfileFallbackHints,
): NpcDialogueProfile {
  const effectiveDialogKind =
    hints?.dialogKind === 'open_profession_master' && hints?.professionElement === 'earth'
      ? 'open_escort_agency'
      : hints?.dialogKind === 'open_profession_master' &&
          hints?.professionElement !== undefined &&
          hints.professionElement !== 'metal'
        ? 'open_merchant'
        : hints?.dialogKind
  const mappedService = effectiveDialogKind ? DIALOG_KIND_TO_SERVICE[effectiveDialogKind] : undefined
  return {
    npcId,
    nameKey: hints?.nameKey ?? 'npc.dialogue.fallback.name',
    titleKey: 'npc.dialogue.fallback.title',
    realmId: hints?.realmId ?? 'postnatal',
    isFallback: true,
    entryNodeId: 'fallback_root',
    dialogueNodes: [
      {
        nodeId: 'fallback_root',
        textKey: hints?.dialogKey ?? 'npc.dialogue.fallback.rootText',
        speakerMood: 'neutral',
        choices: [
          {
            choiceId: 'fallback_ask_rumors',
            labelKey: 'npc.dialogue.fallback.choices.askRumors',
            nextNodeId: 'fallback_rumors',
          },
          ...(mappedService
            ? [
                {
                  choiceId: 'fallback_open_service',
                  labelKey: mappedService.labelKey,
                  nextNodeId: null,
                  triggerPort: 'service' as const,
                },
              ]
            : []),
        ],
      },
      {
        nodeId: 'fallback_rumors',
        textKey: 'npc.dialogue.fallback.rumorsText',
        speakerMood: 'warm',
        choices: [
          {
            choiceId: 'back_to_root',
            labelKey: 'npc.dialogue.common.backChoice',
            nextNodeId: 'fallback_root',
          },
        ],
      },
    ],
    giftPreferences: {
      enabled: true,
      favoriteCategories: ['wines', 'herbs'],
      likedCategories: ['fish', 'silk'],
      reactions: {
        favoriteKey: 'npc.dialogue.fallback.gifts.favorite',
        likedKey: 'npc.dialogue.fallback.gifts.liked',
        neutralKey: 'npc.dialogue.fallback.gifts.neutral',
      },
    },
    sparConfig: null,
    impartOffers: [],
    serviceKind: mappedService?.kind ?? null,
    ...(mappedService && hints?.dialogKind
      ? { serviceActionKind: hints.dialogKind, serviceLabelKey: mappedService.labelKey }
      : {}),
  }
}

export function resolveNpcDialogueProfile(
  npcId: string,
  hints?: ResolveNpcProfileFallbackHints,
): NpcDialogueProfile {
  const dedicated = resolveDedicatedNpcProfile(npcId, SECT_GATE_ENVOY_PROFILE, hints?.nameKey)
  if (dedicated) return dedicated
  const canonicalId = PROFILE_ALIAS_TO_CANONICAL_ID[npcId] ?? npcId
  const matched = PROFILES_BY_ID.get(canonicalId)
  if (matched) {
    if (canonicalId === npcId && !hints?.nameKey) return matched
    return {
      ...matched,
      npcId,
      nameKey: hints?.nameKey ?? matched.nameKey,
    }
  }
  return createFallbackNpcDialogueProfile(npcId, hints)
}
