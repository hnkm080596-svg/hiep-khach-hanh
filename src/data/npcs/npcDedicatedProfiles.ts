// Dedicated 5-Port NPC profiles for un-aliased elders, village chiefs, frontier wardens,
// and the 5 Songshan Shaolin Masters (Huyen Tu, Huyen Tich, Huyen Kho, Kho Tue, Tao Dia Tang)
// with 1-HP friendly/quest sparConfig, preference-matched gifting, and sect-exclusive impartation.

import type { RealmId } from '../../core/foundation/realm'
import { resolveVoDangDedicatedNpcProfile } from './npcVoDangDedicatedProfiles'
import type {
  NpcDialogueProfile,
  NpcGiftCategory,
  NpcServiceKind,
  NpcSpeakerMood,
} from '../../core/npc/NpcDialogueContracts'

const TRUONG_THON_PROFILE: NpcDialogueProfile = {
  npcId: 'npc_truong_thon',
  nameKey: 'npc.thanh_phong_truong_thon.name',
  titleKey: 'npc.dialogue.fallback.title',
  realmId: 'postnatal',
  entryNodeId: 'truong_thon_root',
  dialogueNodes: [
    {
      nodeId: 'truong_thon_root',
      textKey: 'npc.thanh_phong_truong_thon.dialog',
      speakerMood: 'warm',
      choices: [
        {
          choiceId: 'ask_village_rumors',
          labelKey: 'npc.dialogue.fallback.choices.askRumors',
          nextNodeId: 'truong_thon_lore',
        },
      ],
    },
    {
      nodeId: 'truong_thon_lore',
      textKey: 'npc.dialogue.fallback.rumorsText',
      speakerMood: 'neutral',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'truong_thon_root',
        },
      ],
    },
  ],
  giftPreferences: {
    enabled: true,
    favoriteCategories: ['wines', 'herbs'],
    likedCategories: ['fish'],
    favoriteMaterialIds: ['cam_thao', 'ca_chep_thanh_giang'],
    reactions: {
      favoriteKey: 'npc.dialogue.fallback.gifts.favorite',
      likedKey: 'npc.dialogue.fallback.gifts.liked',
      neutralKey: 'npc.dialogue.fallback.gifts.neutral',
    },
  },
  sparConfig: null,
  impartOffers: [],
  serviceKind: null,
}

const GARRISON_WARDEN_PROFILE: NpcDialogueProfile = {
  npcId: 'npc_road_hiem_dia_garrison_warden',
  nameKey: 'npc.road_hiem_dia_garrison_warden.name',
  titleKey: 'npc.dialogue.fallback.title',
  realmId: 'innate',
  entryNodeId: 'warden_root',
  dialogueNodes: [
    {
      nodeId: 'warden_root',
      textKey: 'npc.road_hiem_dia_garrison_warden.dialog',
      speakerMood: 'stern',
      choices: [
        {
          choiceId: 'ask_frontier_rumors',
          labelKey: 'npc.dialogue.fallback.choices.askRumors',
          nextNodeId: 'warden_lore',
        },
      ],
    },
    {
      nodeId: 'warden_lore',
      textKey: 'npc.dialogue.fallback.rumorsText',
      speakerMood: 'neutral',
      choices: [
        {
          choiceId: 'back_to_root',
          labelKey: 'npc.dialogue.common.backChoice',
          nextNodeId: 'warden_root',
        },
      ],
    },
  ],
  giftPreferences: {
    enabled: true,
    favoriteCategories: ['wines', 'forging_ores'],
    likedCategories: ['herbs'],
    favoriteMaterialIds: ['ruou_do_khang', 'tinh_luyen_thiet'],
    reactions: {
      favoriteKey: 'npc.dialogue.fallback.gifts.favorite',
      likedKey: 'npc.dialogue.fallback.gifts.liked',
      neutralKey: 'npc.dialogue.fallback.gifts.neutral',
    },
  },
  sparConfig: {
    enabled: true,
    opponentId: 'spar_hiem_dia_warden',
    recommendedRealm: 'innate',
    stopAtHp: 1,
    minAffinity: 10,
    introKey: 'npc.dialogue.profiles.forge.spar.intro',
    victoryKey: 'npc.dialogue.profiles.forge.spar.victory',
    defeatKey: 'npc.dialogue.profiles.forge.spar.defeat',
  },
  impartOffers: [],
  serviceKind: null,
}

interface ShaolinMasterSpec {
  readonly npcId: string
  readonly shortKey: 'huyen_tu' | 'huyen_tich' | 'huyen_kho' | 'kho_tue' | 'tao_dia_tang'
  readonly realmId: RealmId
  readonly mood: NpcSpeakerMood
  readonly favoriteCategories: readonly NpcGiftCategory[]
  readonly likedCategories: readonly NpcGiftCategory[]
  readonly favoriteMaterialIds: readonly string[]
  readonly serviceKind: NpcServiceKind
  readonly serviceActionKind?: string
}

function buildShaolinMasterProfile(
  spec: ShaolinMasterSpec,
  sectGateTemplate: NpcDialogueProfile,
  nameKeyHint?: string,
): NpcDialogueProfile {
  const baseKey = `npc.dialogue.profiles.thieu_lam.${spec.shortKey}`
  const rootId = `${spec.shortKey}_root`
  const dharmaId = `${spec.shortKey}_dharma`
  return {
    npcId: spec.npcId,
    nameKey: nameKeyHint ?? `npc.thieu_lam_${spec.shortKey}.name`,
    titleKey: `${baseKey}.title`,
    realmId: spec.realmId,
    entryNodeId: rootId,
    dialogueNodes: [
      {
        nodeId: rootId,
        textKey: `npc.thieu_lam_${spec.shortKey}.dialog`,
        speakerMood: spec.mood,
        choices: [
          {
            choiceId: `ask_${spec.shortKey}_dharma`,
            labelKey: `${baseKey}.askDharma`,
            nextNodeId: dharmaId,
            affinityDelta: 2,
          },
          {
            choiceId: `request_${spec.shortKey}_spar`,
            labelKey: `${baseKey}.requestSpar`,
            nextNodeId: null,
            triggerPort: 'spar',
          },
          ...(spec.serviceKind
            ? [
                {
                  choiceId: `open_${spec.shortKey}_service`,
                  labelKey: 'npc.dialogue.services.sect_gate',
                  nextNodeId: null,
                  triggerPort: 'service' as const,
                },
              ]
            : []),
        ],
      },
      {
        nodeId: dharmaId,
        textKey: `${baseKey}.dharmaText`,
        speakerMood: 'warm',
        choices: [
          {
            choiceId: 'back_to_root',
            labelKey: 'npc.dialogue.common.backChoice',
            nextNodeId: rootId,
          },
        ],
      },
    ],
    giftPreferences: {
      enabled: true,
      favoriteCategories: spec.favoriteCategories,
      likedCategories: spec.likedCategories,
      favoriteMaterialIds: spec.favoriteMaterialIds,
      reactions: {
        favoriteKey: 'npc.dialogue.profiles.sect_gate.gifts.favorite',
        likedKey: 'npc.dialogue.profiles.sect_gate.gifts.liked',
        neutralKey: 'npc.dialogue.profiles.sect_gate.gifts.neutral',
      },
    },
    sparConfig: {
      enabled: true,
      opponentId: `spar_thieu_lam_${spec.shortKey}`,
      recommendedRealm: spec.realmId,
      stopAtHp: 1,
      introKey: `${baseKey}.sparIntro`,
      victoryKey: `${baseKey}.sparVictory`,
      defeatKey: `${baseKey}.sparDefeat`,
    },
    impartOffers:
      spec.shortKey === 'huyen_tu'
        ? sectGateTemplate.impartOffers.filter((o) => o.condition?.requiredSectId === 'thieu_lam')
        : [],
    serviceKind: spec.serviceKind,
    ...(spec.serviceActionKind
      ? {
          serviceActionKind: spec.serviceActionKind,
          serviceLabelKey: 'npc.dialogue.services.sect_gate',
        }
      : {}),
  }
}

const SHAOLIN_MASTERS: Readonly<Record<string, ShaolinMasterSpec>> = {
  npc_thieu_lam_huyen_tu: {
    npcId: 'npc_thieu_lam_huyen_tu',
    shortKey: 'huyen_tu',
    realmId: 'grandmaster',
    mood: 'warm',
    favoriteCategories: ['herbs', 'silk'],
    likedCategories: ['forging_ores'],
    favoriteMaterialIds: ['tam_that', 'to_tam'],
    serviceKind: 'sect_gate',
    serviceActionKind: 'open_sect_recruitment',
  },
  npc_thieu_lam_huyen_tich: {
    npcId: 'npc_thieu_lam_huyen_tich',
    shortKey: 'huyen_tich',
    realmId: 'postnatal',
    mood: 'stern',
    favoriteCategories: ['herbs'],
    likedCategories: ['silk'],
    favoriteMaterialIds: ['cam_thao', 'kim_ngan_hoa'],
    serviceKind: 'sect_gate',
    serviceActionKind: 'open_sect_hall',
  },
  npc_thieu_lam_huyen_kho: {
    npcId: 'npc_thieu_lam_huyen_kho',
    shortKey: 'huyen_kho',
    realmId: 'innate',
    mood: 'stern',
    favoriteCategories: ['forging_ores', 'herbs'],
    likedCategories: ['silk'],
    favoriteMaterialIds: ['tinh_luyen_thiet', 'doan_bao_thach'],
    serviceKind: null,
  },
  npc_thieu_lam_kho_tue: {
    npcId: 'npc_thieu_lam_kho_tue',
    shortKey: 'kho_tue',
    realmId: 'postnatal',
    mood: 'proud',
    favoriteCategories: ['herbs', 'forging_ores'],
    likedCategories: ['silk'],
    favoriteMaterialIds: ['duong_quy', 'quang_sat'],
    serviceKind: null,
  },
  npc_thieu_lam_tao_dia_tang: {
    npcId: 'npc_thieu_lam_tao_dia_tang',
    shortKey: 'tao_dia_tang',
    realmId: 'grandmaster',
    mood: 'mysterious',
    favoriteCategories: ['herbs', 'silk'],
    likedCategories: ['forging_ores'],
    favoriteMaterialIds: ['linh_chi', 'tam_that'],
    serviceKind: null,
  },
}

export function resolveDedicatedNpcProfile(
  npcId: string,
  sectGateTemplate: NpcDialogueProfile,
  nameKeyHint?: string,
): NpcDialogueProfile | null {
  if (npcId === 'npc_truong_thon') {
    return nameKeyHint ? { ...TRUONG_THON_PROFILE, nameKey: nameKeyHint } : TRUONG_THON_PROFILE
  }
  if (npcId === 'npc_road_hiem_dia_garrison_warden') {
    return nameKeyHint ? { ...GARRISON_WARDEN_PROFILE, nameKey: nameKeyHint } : GARRISON_WARDEN_PROFILE
  }
  if (npcId === 'npc_gia_hung_thieu_lam_envoy') {
    return {
      ...sectGateTemplate,
      npcId,
      nameKey: nameKeyHint ?? sectGateTemplate.nameKey,
      impartOffers: sectGateTemplate.impartOffers.filter((o) => o.condition?.requiredSectId === 'thieu_lam'),
    }
  }
  const shaolinSpec = SHAOLIN_MASTERS[npcId]
  if (shaolinSpec) {
    return buildShaolinMasterProfile(shaolinSpec, sectGateTemplate, nameKeyHint)
  }
  const voDangProfile = resolveVoDangDedicatedNpcProfile(npcId, sectGateTemplate, nameKeyHint)
  if (voDangProfile) return voDangProfile
  return null
}
