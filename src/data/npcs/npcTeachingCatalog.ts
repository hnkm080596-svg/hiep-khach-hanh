// Static catalog for NPC Gifting, Heart Method Scroll Impartation (>=60 / >=90),
// and Personal Teaching Quest Chains (>=30).
// Strictly zero companion-follow mechanics and zero loose non-Xinfa skills;
// all NPC Truyen Thu offers impart canonical Heart Method scrolls only.

export type NpcGiftTier = 'normal' | 'favorite'

export interface NpcTeachingQuestDef {
  readonly questId: string
  readonly titleKey: string
  readonly descKey: string
  readonly requiredAffinity: 30
  readonly rewardScrollId: string
  readonly rewardInsight: number
}

export interface NpcSkillTeachingProfile {
  readonly npcId: string
  readonly nameKey: string
  readonly favoriteGiftKey: string
  readonly questChain: NpcTeachingQuestDef
  readonly directTeaching: {
    readonly requiredAffinity: 60
    readonly scrollId: string
    readonly nameKey: string
  }
  readonly masterLegacy: {
    readonly requiredAffinity: 90
    readonly scrollId: string
    readonly nameKey: string
  }
}

export const NPC_TEACHING_PROFILES: readonly NpcSkillTeachingProfile[] = [
  {
    npcId: 'npc_dao_hoa_hoang_dung',
    nameKey: 'npc.dao_hoa_hoang_dung.name',
    favoriteGiftKey: 'homestead.gifts.tra_long_tinh',
    questChain: {
      questId: 'npc_quest_hoang_dung_ky_mon',
      titleKey: 'homestead.npcQuests.npc_quest_hoang_dung_ky_mon.title',
      descKey: 'homestead.npcQuests.npc_quest_hoang_dung_ky_mon.desc',
      requiredAffinity: 30,
      rewardScrollId: 'giang_ho_huyen_am_tieu_phap',
      rewardInsight: 160,
    },
    directTeaching: {
      requiredAffinity: 60,
      scrollId: 'giang_ho_ngu_phong_kiem_quyet',
      nameKey: 'xinfa.scrolls.giang_ho_ngu_phong_kiem_quyet',
    },
    masterLegacy: {
      requiredAffinity: 90,
      scrollId: 'giang_ho_thien_nhan_quyet',
      nameKey: 'xinfa.scrolls.giang_ho_thien_nhan_quyet',
    },
  },
  {
    npcId: 'npc_dao_hoa_hoang_duoc_su',
    nameKey: 'npc.dao_hoa_hoang_duoc_su.name',
    favoriteGiftKey: 'homestead.gifts.co_cam_tuyen_pho',
    questChain: {
      questId: 'npc_quest_dong_ta_ngu_hanh_tran',
      titleKey: 'homestead.npcQuests.npc_quest_dong_ta_ngu_hanh_tran.title',
      descKey: 'homestead.npcQuests.npc_quest_dong_ta_ngu_hanh_tran.desc',
      requiredAffinity: 30,
      rewardScrollId: 'giang_ho_huyen_am_tieu_phap',
      rewardInsight: 220,
    },
    directTeaching: {
      requiredAffinity: 60,
      scrollId: 'giang_ho_ngu_phong_kiem_quyet',
      nameKey: 'xinfa.scrolls.giang_ho_ngu_phong_kiem_quyet',
    },
    masterLegacy: {
      requiredAffinity: 90,
      scrollId: 'giang_ho_huyen_am_tam_phap',
      nameKey: 'xinfa.scrolls.giang_ho_huyen_am_tam_phap',
    },
  },
  {
    npcId: 'npc_cai_bang_hong_that_cong',
    nameKey: 'npc.cai_bang_hong_that_cong.name',
    favoriteGiftKey: 'homestead.gifts.my_tuu_thuong_hang',
    questChain: {
      questId: 'npc_quest_bac_cai_am_thuc',
      titleKey: 'homestead.npcQuests.npc_quest_bac_cai_am_thuc.title',
      descKey: 'homestead.npcQuests.npc_quest_bac_cai_am_thuc.desc',
      requiredAffinity: 30,
      rewardScrollId: 'giang_ho_cuong_phong_dao_phap',
      rewardInsight: 200,
    },
    directTeaching: {
      requiredAffinity: 60,
      scrollId: 'giang_ho_kim_nhan_cong',
      nameKey: 'xinfa.scrolls.giang_ho_kim_nhan_cong',
    },
    masterLegacy: {
      requiredAffinity: 90,
      scrollId: 'giang_ho_thien_nhan_quyet',
      nameKey: 'xinfa.scrolls.giang_ho_thien_nhan_quyet',
    },
  },
  {
    npcId: 'npc_master_metal',
    nameKey: 'npc.master_metal.name',
    favoriteGiftKey: 'homestead.gifts.tinh_thiet_phoi',
    questChain: {
      questId: 'npc_quest_su_phu_kim_ren',
      titleKey: 'homestead.npcQuests.npc_quest_su_phu_kim_ren.title',
      descKey: 'homestead.npcQuests.npc_quest_su_phu_kim_ren.desc',
      requiredAffinity: 30,
      rewardScrollId: 'giang_ho_cuong_phong_dao_phap',
      rewardInsight: 150,
    },
    directTeaching: {
      requiredAffinity: 60,
      scrollId: 'giang_ho_ngu_phong_kiem_quyet',
      nameKey: 'xinfa.scrolls.giang_ho_ngu_phong_kiem_quyet',
    },
    masterLegacy: {
      requiredAffinity: 90,
      scrollId: 'giang_ho_thien_nhan_quyet',
      nameKey: 'xinfa.scrolls.giang_ho_thien_nhan_quyet',
    },
  },
  {
    npcId: 'npc_master_wood',
    nameKey: 'npc.master_wood.name',
    favoriteGiftKey: 'homestead.gifts.linh_chi_thien_nien',
    questChain: {
      questId: 'npc_quest_su_phu_moc_y',
      titleKey: 'homestead.npcQuests.npc_quest_su_phu_moc_y.title',
      descKey: 'homestead.npcQuests.npc_quest_su_phu_moc_y.desc',
      requiredAffinity: 30,
      rewardScrollId: 'giang_ho_truy_hon_doc_tieu',
      rewardInsight: 150,
    },
    directTeaching: {
      requiredAffinity: 60,
      scrollId: 'giang_ho_kim_nhan_cong',
      nameKey: 'xinfa.scrolls.giang_ho_kim_nhan_cong',
    },
    masterLegacy: {
      requiredAffinity: 90,
      scrollId: 'giang_ho_huyen_am_tam_phap',
      nameKey: 'xinfa.scrolls.giang_ho_huyen_am_tam_phap',
    },
  },
  {
    npcId: 'npc_master_water',
    nameKey: 'npc.master_water.name',
    favoriteGiftKey: 'homestead.gifts.han_ngoc_lo',
    questChain: {
      questId: 'npc_quest_su_phu_thuy_tuu',
      titleKey: 'homestead.npcQuests.npc_quest_su_phu_thuy_tuu.title',
      descKey: 'homestead.npcQuests.npc_quest_su_phu_thuy_tuu.desc',
      requiredAffinity: 30,
      rewardScrollId: 'giang_ho_huyen_am_tieu_phap',
      rewardInsight: 150,
    },
    directTeaching: {
      requiredAffinity: 60,
      scrollId: 'giang_ho_ngu_phong_kiem_quyet',
      nameKey: 'xinfa.scrolls.giang_ho_ngu_phong_kiem_quyet',
    },
    masterLegacy: {
      requiredAffinity: 90,
      scrollId: 'giang_ho_huyen_am_tam_phap',
      nameKey: 'xinfa.scrolls.giang_ho_huyen_am_tam_phap',
    },
  },
]

const PROFILES_BY_ID = new Map(NPC_TEACHING_PROFILES.map((item) => [item.npcId, item]))
const TEACHING_ALIAS_MAP: Readonly<Record<string, string>> = {
  npc_lac_duong_master_metal: 'npc_master_metal',
  npc_lac_duong_master_wood: 'npc_master_wood',
  npc_lac_duong_master_water: 'npc_master_water',
}

export function resolveNpcTeachingProfile(npcId: string): NpcSkillTeachingProfile {
  const canonicalId = TEACHING_ALIAS_MAP[npcId] ?? npcId
  const matched = PROFILES_BY_ID.get(canonicalId)
  if (matched) return canonicalId === npcId ? matched : { ...matched, npcId }
  return {
    npcId,
    nameKey: 'homestead.npcGenericName',
    favoriteGiftKey: 'homestead.gifts.tra_long_tinh',
    questChain: {
      questId: `npc_quest_${npcId}`,
      titleKey: 'homestead.npcGenericQuestTitle',
      descKey: 'homestead.npcGenericQuestDesc',
      requiredAffinity: 30,
      rewardScrollId: 'giang_ho_ngu_phong_kiem_quyet',
      rewardInsight: 140,
    },
    directTeaching: {
      requiredAffinity: 60,
      scrollId: 'giang_ho_cuong_phong_dao_phap',
      nameKey: 'xinfa.scrolls.giang_ho_cuong_phong_dao_phap',
    },
    masterLegacy: {
      requiredAffinity: 90,
      scrollId: 'giang_ho_huyen_am_tieu_phap',
      nameKey: 'xinfa.scrolls.giang_ho_huyen_am_tieu_phap',
    },
  }
}
