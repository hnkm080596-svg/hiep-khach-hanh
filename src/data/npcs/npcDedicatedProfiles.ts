// Dedicated 5-Port NPC profiles for un-aliased elders, village chiefs, and frontier wardens
// so each preserves its own dialogue, gifting, spar, and sect-exclusive impartation identity.

import type { NpcDialogueProfile } from '../../core/npc/NpcDialogueContracts'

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
  if (npcId === 'npc_thieu_lam_huyen_tu') {
    return {
      ...sectGateTemplate,
      npcId,
      nameKey: nameKeyHint ?? 'npc.thieu_lam_huyen_tu.name',
      impartOffers: sectGateTemplate.impartOffers.filter((o) => o.condition?.requiredSectId === 'thieu_lam'),
      serviceKind: 'sect_gate',
      serviceActionKind: 'open_sect_recruitment',
    }
  }
  if (npcId === 'npc_vo_dang_truong_mon') {
    return {
      ...sectGateTemplate,
      npcId,
      nameKey: nameKeyHint ?? 'npc.vo_dang_truong_mon.name',
      impartOffers: sectGateTemplate.impartOffers.filter((o) => o.condition?.requiredSectId === 'vo_dang'),
      serviceKind: 'sect_gate',
      serviceActionKind: 'open_sect_hall',
    }
  }
  return null
}
