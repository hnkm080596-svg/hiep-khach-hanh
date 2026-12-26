// Dedicated 5-Port NPC profiles for the 4 Wudang Grandmasters
// (Tong Vien Kieu / Truong Mon, Thai Su Phu Truong Tam Phong, Du Lien Chau, Truong Tung Khe)
// with 1-HP friendly/quest sparConfig, preference-matched gifting, and sect-exclusive impartation.

import type { RealmId } from '../../core/foundation/realm'
import type {
  NpcDialogueProfile,
  NpcGiftCategory,
  NpcServiceKind,
  NpcSpeakerMood,
} from '../../core/npc/NpcDialogueContracts'

interface VoDangMasterSpec {
  readonly npcId: string
  readonly shortKey: 'truong_mon' | 'truong_tam_phong' | 'du_lien_chau' | 'truong_tung_khe'
  readonly realmId: RealmId
  readonly mood: NpcSpeakerMood
  readonly favoriteCategories: readonly NpcGiftCategory[]
  readonly likedCategories: readonly NpcGiftCategory[]
  readonly favoriteMaterialIds: readonly string[]
  readonly serviceKind: NpcServiceKind
  readonly serviceActionKind?: string
}

function buildVoDangMasterProfile(
  spec: VoDangMasterSpec,
  sectGateTemplate: NpcDialogueProfile,
  nameKeyHint?: string,
): NpcDialogueProfile {
  const baseKey = `npc.dialogue.profiles.vo_dang.${spec.shortKey}`
  const rootId = `vd_${spec.shortKey}_root`
  const taoId = `vd_${spec.shortKey}_tao`
  return {
    npcId: spec.npcId,
    nameKey: nameKeyHint ?? `npc.vo_dang_${spec.shortKey}.name`,
    titleKey: `${baseKey}.title`,
    realmId: spec.realmId,
    entryNodeId: rootId,
    dialogueNodes: [
      {
        nodeId: rootId,
        textKey: `npc.vo_dang_${spec.shortKey}.dialog`,
        speakerMood: spec.mood,
        choices: [
          {
            choiceId: `ask_vd_${spec.shortKey}_tao`,
            labelKey: `${baseKey}.askTao`,
            nextNodeId: taoId,
            affinityDelta: 2,
          },
          {
            choiceId: `request_vd_${spec.shortKey}_spar`,
            labelKey: `${baseKey}.requestSpar`,
            nextNodeId: null,
            triggerPort: 'spar',
          },
          ...(spec.serviceKind
            ? [
                {
                  choiceId: `open_vd_${spec.shortKey}_service`,
                  labelKey: 'npc.dialogue.services.sect_gate',
                  nextNodeId: null,
                  triggerPort: 'service' as const,
                },
              ]
            : []),
        ],
      },
      {
        nodeId: taoId,
        textKey: `${baseKey}.taoText`,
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
      opponentId: `spar_vo_dang_${spec.shortKey}`,
      recommendedRealm: spec.realmId,
      stopAtHp: 1,
      introKey: `${baseKey}.sparIntro`,
      victoryKey: `${baseKey}.sparVictory`,
      defeatKey: `${baseKey}.sparDefeat`,
    },
    impartOffers:
      spec.shortKey === 'truong_mon'
        ? sectGateTemplate.impartOffers.filter((o) => o.condition?.requiredSectId === 'vo_dang')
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

const VO_DANG_MASTERS: Readonly<Record<string, VoDangMasterSpec>> = {
  npc_vo_dang_truong_mon: {
    npcId: 'npc_vo_dang_truong_mon',
    shortKey: 'truong_mon',
    realmId: 'grandmaster',
    mood: 'warm',
    favoriteCategories: ['herbs', 'silk'],
    likedCategories: ['forging_ores'],
    favoriteMaterialIds: ['tam_that', 'to_tam'],
    serviceKind: 'sect_gate',
    serviceActionKind: 'open_sect_recruitment',
  },
  npc_vo_dang_truong_tam_phong: {
    npcId: 'npc_vo_dang_truong_tam_phong',
    shortKey: 'truong_tam_phong',
    realmId: 'great_grandmaster',
    mood: 'mysterious',
    favoriteCategories: ['herbs', 'silk'],
    likedCategories: ['forging_ores'],
    favoriteMaterialIds: ['linh_chi', 'tam_that'],
    serviceKind: null,
  },
  npc_vo_dang_du_lien_chau: {
    npcId: 'npc_vo_dang_du_lien_chau',
    shortKey: 'du_lien_chau',
    realmId: 'innate',
    mood: 'stern',
    favoriteCategories: ['forging_ores', 'herbs'],
    likedCategories: ['silk'],
    favoriteMaterialIds: ['tinh_luyen_thiet', 'doan_bao_thach'],
    serviceKind: 'sect_gate',
    serviceActionKind: 'open_sect_hall',
  },
  npc_vo_dang_truong_tung_khe: {
    npcId: 'npc_vo_dang_truong_tung_khe',
    shortKey: 'truong_tung_khe',
    realmId: 'postnatal',
    mood: 'warm',
    favoriteCategories: ['herbs', 'silk'],
    likedCategories: ['forging_ores'],
    favoriteMaterialIds: ['cam_thao', 'duong_quy'],
    serviceKind: null,
  },
}

export function resolveVoDangDedicatedNpcProfile(
  npcId: string,
  sectGateTemplate: NpcDialogueProfile,
  nameKeyHint?: string,
): NpcDialogueProfile | null {
  const spec = VO_DANG_MASTERS[npcId]
  return spec ? buildVoDangMasterProfile(spec, sectGateTemplate, nameKeyHint) : null
}
